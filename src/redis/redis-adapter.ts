import Redis, { type RedisOptions } from "ioredis";

import { withTimeout } from "../utils/async";
import type {
  RedisAdapter,
  RedisConnectionConfig,
  RedisKeyInfo,
  RedisValue,
  ScanKeysOptions,
  ScanKeysResult,
} from "./types";

export class IORedisAdapter implements RedisAdapter {
  private readonly client: Redis;

  constructor(private readonly config: RedisConnectionConfig) {
    const options: RedisOptions = {
      username: config.username,
      password: config.password,
      db: config.db,
      lazyConnect: true,
      enableReadyCheck: true,
      maxRetriesPerRequest: 1,
      retryStrategy: () => null,
      commandTimeout: config.commandTimeoutMs,
    };

    if (config.tls) {
      options.tls = {};
    }

    this.client = config.url
      ? new Redis(config.url, options)
      : new Redis({
          ...options,
          host: config.host,
          port: config.port,
        });

    // ioredis emits connection errors. The UI surfaces command/connect failures,
    // so this listener prevents unhandled error events from crashing the TUI.
    this.client.on("error", () => undefined);
  }

  get status(): string {
    return this.client.status;
  }

  async connect(): Promise<void> {
    if (this.client.status !== "ready") {
      try {
        await this.command(this.client.connect(), "Redis connect");
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);

        if (!message.includes("Redis is already connecting")) {
          throw error;
        }
      }
    }

    await this.ping();
  }

  async disconnect(): Promise<void> {
    this.client.disconnect(false);
  }

  async ping(): Promise<string> {
    return await this.command(this.client.ping(), "Redis ping");
  }

  async getRawInfo(section?: string): Promise<string> {
    return await this.command(
      section ? this.client.info(section) : this.client.info(),
      "Redis INFO",
    );
  }

  async scanKeys(options: ScanKeysOptions): Promise<ScanKeysResult> {
    const scanArgs = buildScanArgs(options);

    try {
      const [cursor, keys] = (await this.command(
        this.client.call("SCAN", ...scanArgs),
        "Redis SCAN",
      )) as [string, string[]];

      return {
        cursor,
        keys: keys.map((name) => ({ name })),
      };
    } catch (error) {
      // Some older Redis versions do not support SCAN TYPE. Fall back to the
      // same scan without type filtering instead of failing the whole screen.
      if (options.type && options.type !== "all") {
        const fallbackArgs = buildScanArgs({ ...options, type: "all" });
        const [cursor, keys] = (await this.command(
          this.client.call("SCAN", ...fallbackArgs),
          "Redis SCAN fallback",
        )) as [string, string[]];

        return {
          cursor,
          keys: keys.map((name) => ({ name })),
        };
      }

      throw error;
    }
  }

  async getKeyInfo(key: string): Promise<RedisKeyInfo> {
    const pipeline = this.client.pipeline();
    pipeline.type(key);
    pipeline.ttl(key);
    pipeline.call("MEMORY", "USAGE", key);
    pipeline.call("OBJECT", "ENCODING", key);

    const results = await this.command(pipeline.exec(), "Redis key metadata");

    return {
      key,
      type: resultAt<string>(results, 0) ?? "none",
      ttlSeconds: Number(resultAt<number>(results, 1) ?? -2),
      memoryBytes: maybeNumber(resultAt(results, 2)),
      encoding: maybeString(resultAt(results, 3)),
    };
  }

  async getValue(key: string): Promise<RedisValue> {
    const type = await this.command(this.client.type(key), "Redis TYPE");

    switch (type) {
      case "string": {
        const [value, length] = await Promise.all([
          this.command(this.client.get(key), "Redis GET"),
          this.command(this.client.strlen(key), "Redis STRLEN"),
        ]);

        return { type, value, length };
      }
      case "hash": {
        const [length, scan] = await Promise.all([
          this.command(this.client.hlen(key), "Redis HLEN"),
          this.command(
            this.client.hscan(key, "0", "COUNT", 100),
            "Redis HSCAN",
          ),
        ]);
        const [, rawFields] = scan;

        return {
          type,
          fields: pairs(rawFields).map(([field, value]) => ({ field, value })),
          cursor: scan[0],
          length,
        };
      }
      case "list": {
        const length = await this.command(this.client.llen(key), "Redis LLEN");
        const end = Math.max(Math.min(length - 1, 99), 0);
        const items =
          length > 0
            ? await this.command(
                this.client.lrange(key, 0, end),
                "Redis LRANGE",
              )
            : [];

        return { type, items, start: 0, end, length };
      }
      case "set": {
        const [length, scan] = await Promise.all([
          this.command(this.client.scard(key), "Redis SCARD"),
          this.command(
            this.client.sscan(key, "0", "COUNT", 100),
            "Redis SSCAN",
          ),
        ]);

        return {
          type,
          members: scan[1],
          cursor: scan[0],
          length,
        };
      }
      case "zset": {
        const [length, scan] = await Promise.all([
          this.command(this.client.zcard(key), "Redis ZCARD"),
          this.command(
            this.client.zscan(key, "0", "COUNT", 100),
            "Redis ZSCAN",
          ),
        ]);

        return {
          type,
          members: pairs(scan[1]).map(([member, score]) => ({
            member,
            score: Number(score),
          })),
          cursor: scan[0],
          length,
        };
      }
      case "stream": {
        const [length, entries] = await Promise.all([
          this.command(this.client.call("XLEN", key), "Redis XLEN"),
          this.command(
            this.client.call("XRANGE", key, "-", "+", "COUNT", "100"),
            "Redis XRANGE",
          ),
        ]);

        return {
          type,
          entries: normalizeStreamEntries(entries),
          length: Number(length),
        };
      }
      case "none":
        return { type, message: "Key does not exist." };
      default:
        return {
          type: "unsupported",
          redisType: type,
          message: `Preview for Redis type '${type}' is not implemented yet. Use the CLI screen for raw commands.`,
        };
    }
  }

  async deleteKey(key: string): Promise<number> {
    return await this.command(this.client.del(key), "Redis DEL");
  }

  async renameKey(oldKey: string, newKey: string): Promise<string> {
    return await this.command(
      this.client.rename(oldKey, newKey),
      "Redis RENAME",
    );
  }

  async setStringValue(key: string, value: string): Promise<string> {
    return await this.command(this.client.set(key, value), "Redis SET");
  }

  async hsetField(key: string, field: string, value: string): Promise<number> {
    return await this.command(
      this.client.hset(key, field, value),
      "Redis HSET",
    );
  }

  async rpushValue(key: string, value: string): Promise<number> {
    return await this.command(this.client.rpush(key, value), "Redis RPUSH");
  }

  async lsetItem(key: string, index: number, value: string): Promise<string> {
    return await this.command(
      this.client.lset(key, index, value),
      "Redis LSET",
    );
  }

  async saddMember(key: string, member: string): Promise<number> {
    return await this.command(this.client.sadd(key, member), "Redis SADD");
  }

  async sremMember(key: string, member: string): Promise<number> {
    return await this.command(this.client.srem(key, member), "Redis SREM");
  }

  async zaddMember(
    key: string,
    score: number,
    member: string,
  ): Promise<number> {
    return await this.command(
      this.client.zadd(key, score, member),
      "Redis ZADD",
    );
  }

  async expireKey(key: string, seconds: number): Promise<number> {
    return await this.command(this.client.expire(key, seconds), "Redis EXPIRE");
  }

  async persistKey(key: string): Promise<number> {
    return await this.command(this.client.persist(key), "Redis PERSIST");
  }

  async runCommand(command: string[]): Promise<unknown> {
    if (command.length === 0) {
      throw new Error("Command cannot be empty");
    }

    const [name, ...args] = command;
    return await this.command(this.client.call(name, ...args), `Redis ${name}`);
  }

  private async command<T>(promise: Promise<T>, label: string): Promise<T> {
    return await withTimeout(promise, this.config.commandTimeoutMs, label);
  }
}

function buildScanArgs(options: ScanKeysOptions): Array<string | number> {
  const args: Array<string | number> = [
    options.cursor,
    "MATCH",
    options.pattern || "*",
    "COUNT",
    options.count,
  ];

  if (options.type && options.type !== "all") {
    args.push("TYPE", options.type);
  }

  return args;
}

function resultAt<T>(
  results: Array<[Error | null, unknown]> | null,
  index: number,
): T | undefined {
  const result = results?.[index];
  if (!result || result[0]) return undefined;
  return result[1] as T;
}

function maybeNumber(value: unknown): number | undefined {
  if (value === undefined || value === null) return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function maybeString(value: unknown): string | undefined {
  if (value === undefined || value === null) return undefined;
  return String(value);
}

function pairs(values: string[]): Array<[string, string]> {
  const output: Array<[string, string]> = [];

  for (let index = 0; index < values.length; index += 2) {
    output.push([values[index] ?? "", values[index + 1] ?? ""]);
  }

  return output;
}

function normalizeStreamEntries(value: unknown): Array<{
  id: string;
  fields: Array<{ field: string; value: string }>;
}> {
  if (!Array.isArray(value)) return [];

  return value.map((entry) => {
    const [id, rawFields] = Array.isArray(entry) ? entry : ["", []];

    return {
      id: String(id),
      fields: pairs(Array.isArray(rawFields) ? rawFields.map(String) : []).map(
        ([field, fieldValue]) => ({ field, value: fieldValue }),
      ),
    };
  });
}
