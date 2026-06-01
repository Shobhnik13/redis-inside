import type { RedisAdapter } from "../redis/types";

export interface ServerInfo {
  redisVersion: string;
  redisMode: string;
  role: string;
  uptimeSeconds: number;
  connectedClients: number;
  usedMemoryBytes: number;
  usedMemoryHuman: string;
  opsPerSecond: number;
  hitRatePercent?: number;
  totalKeys: number;
}

export class MetricsService {
  constructor(private readonly redis: RedisAdapter) {}

  async getServerInfo(): Promise<ServerInfo> {
    const raw = await this.redis.getRawInfo();
    return parseServerInfo(raw);
  }
}

export function parseServerInfo(raw: string): ServerInfo {
  const values = parseInfoMap(raw);
  const keyspaceLines = raw
    .split(/\r?\n/)
    .filter((line) => /^db\d+:/.test(line));

  const hits = numberValue(values.keyspace_hits);
  const misses = numberValue(values.keyspace_misses);
  const totalLookups = hits + misses;

  return {
    redisVersion: values.redis_version ?? "unknown",
    redisMode: values.redis_mode ?? "standalone",
    role: values.role ?? "unknown",
    uptimeSeconds: numberValue(values.uptime_in_seconds),
    connectedClients: numberValue(values.connected_clients),
    usedMemoryBytes: numberValue(values.used_memory),
    usedMemoryHuman: values.used_memory_human ?? "unknown",
    opsPerSecond: numberValue(values.instantaneous_ops_per_sec),
    hitRatePercent:
      totalLookups > 0 ? Number(((hits / totalLookups) * 100).toFixed(2)) : undefined,
    totalKeys: keyspaceLines.reduce((total, line) => total + parseDbKeys(line), 0),
  };
}

function parseInfoMap(raw: string): Record<string, string> {
  const output: Record<string, string> = {};

  for (const line of raw.split(/\r?\n/)) {
    if (!line || line.startsWith("#")) continue;

    const separatorIndex = line.indexOf(":");
    if (separatorIndex === -1) continue;

    output[line.slice(0, separatorIndex)] = line.slice(separatorIndex + 1);
  }

  return output;
}

function parseDbKeys(line: string): number {
  const match = line.match(/keys=(\d+)/);
  return match ? Number(match[1]) : 0;
}

function numberValue(value: string | undefined): number {
  if (!value) return 0;
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}
