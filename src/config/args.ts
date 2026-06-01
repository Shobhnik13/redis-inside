import type { RedisConnectionConfig } from "../redis/types";

export interface CliParseResult {
  config: RedisConnectionConfig;
  showHelp: boolean;
}

const DEFAULT_TIMEOUT_MS = 5_000;

export function parseCliArgs(args: string[]): CliParseResult {
  const config: RedisConnectionConfig = {
    name: "local",
    host: "localhost",
    port: 6379,
    db: 0,
    tls: false,
    password: process.env.REDIS_INSIDE_PASSWORD,
    commandTimeoutMs: DEFAULT_TIMEOUT_MS,
  };

  let showHelp = false;

  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];

    if (arg === "--help" || arg === "-h") {
      showHelp = true;
      continue;
    }

    if (arg === "--tls") {
      config.tls = true;
      continue;
    }

    const next = args[index + 1];

    switch (arg) {
      case "--name":
        config.name = requireValue(arg, next);
        index += 1;
        break;
      case "--url":
        config.url = requireValue(arg, next);
        index += 1;
        break;
      case "--host":
        config.host = requireValue(arg, next);
        index += 1;
        break;
      case "--port":
        config.port = parseInteger(arg, requireValue(arg, next));
        index += 1;
        break;
      case "--username":
        config.username = requireValue(arg, next);
        index += 1;
        break;
      case "--password":
        config.password = requireValue(arg, next);
        index += 1;
        break;
      case "--db":
        config.db = parseInteger(arg, requireValue(arg, next));
        index += 1;
        break;
      case "--timeout":
        config.commandTimeoutMs = parseInteger(arg, requireValue(arg, next));
        index += 1;
        break;
      default:
        throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return { config, showHelp };
}

export function getUsage(): string {
  return `redis-inside - RedisInsight-inspired terminal UI

Usage:
  redis-inside [options]
  bun run dev -- [options]

Options:
  --name <name>          Connection display name, default: local
  --url <url>            Prefill Redis URL, for example redis://localhost:6379/0
  --host <host>          Redis host used to build the prefilled URL, default: localhost
  --port <port>          Redis port, default: 6379
  --username <username>  Redis ACL username
  --password <password>  Redis password. Prefer REDIS_INSIDE_PASSWORD for secrets.
  --db <number>          Redis database number, default: 0
  --tls                  Enable TLS
  --timeout <ms>         Redis command timeout, default: ${DEFAULT_TIMEOUT_MS}
  --help, -h             Show this help message

Examples:
  bun run dev
  bun run dev -- --url redis://localhost:6379/0
  REDIS_INSIDE_PASSWORD=secret bun run dev -- --host redis.example.com --tls
`;
}

function requireValue(flag: string, value: string | undefined): string {
  if (!value || value.startsWith("--")) {
    throw new Error(`${flag} requires a value`);
  }

  return value;
}

function parseInteger(flag: string, value: string): number {
  const parsed = Number.parseInt(value, 10);

  if (!Number.isInteger(parsed)) {
    throw new Error(`${flag} must be an integer`);
  }

  return parsed;
}
