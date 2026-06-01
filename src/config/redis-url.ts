import type { RedisConnectionConfig } from "../redis/types";

export const DEFAULT_REDIS_URL = "redis://localhost:6379/0";

export function configToRedisUrl(config: RedisConnectionConfig): string {
  if (config.url) return config.url;

  const scheme = config.tls ? "rediss" : "redis";
  const auth = config.username ? `${encodeURIComponent(config.username)}@` : "";

  return `${scheme}://${auth}${config.host}:${config.port}/${config.db}`;
}

export function configFromRedisUrl(
  input: string,
  baseConfig: RedisConnectionConfig,
): RedisConnectionConfig {
  const normalizedUrl = normalizeRedisUrl(input);
  const parsed = new URL(normalizedUrl);

  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
    throw new Error("Redis URL must start with redis:// or rediss://");
  }

  const db = parseRedisDb(parsed.pathname, baseConfig.db);
  const port = parsed.port ? Number.parseInt(parsed.port, 10) : 6379;

  if (!Number.isInteger(port) || port <= 0) {
    throw new Error("Redis URL port must be a positive integer");
  }

  return {
    ...baseConfig,
    url: normalizedUrl,
    host: parsed.hostname || baseConfig.host || "localhost",
    port,
    username: parsed.username
      ? decodeURIComponent(parsed.username)
      : baseConfig.username,
    password: parsed.password
      ? decodeURIComponent(parsed.password)
      : baseConfig.password,
    db,
    tls: parsed.protocol === "rediss:",
  };
}

export function maskRedisUrl(input: string): string {
  try {
    const parsed = new URL(normalizeRedisUrl(input));

    if (parsed.password) {
      parsed.password = "***";
    }

    return parsed.toString();
  } catch {
    return input.replace(/(redis(?:s)?:\/\/[^:\s/]+:)[^@\s/]+@/i, "$1***@");
  }
}

export function normalizeRedisUrl(input: string): string {
  const trimmed = input.trim();

  if (!trimmed) {
    return DEFAULT_REDIS_URL;
  }

  if (trimmed.includes("://")) {
    return trimmed;
  }

  return `redis://${trimmed}`;
}

function parseRedisDb(pathname: string, fallback: number): number {
  const path = pathname.replace(/^\/+/, "");

  if (!path) return fallback;

  const firstSegment = path.split("/")[0] ?? "";
  const db = Number.parseInt(firstSegment, 10);

  if (!Number.isInteger(db) || db < 0) {
    throw new Error("Redis URL database must be a non-negative integer");
  }

  return db;
}
