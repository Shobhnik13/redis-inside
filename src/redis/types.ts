export type RedisKeyType =
  | "string"
  | "list"
  | "set"
  | "zset"
  | "hash"
  | "stream"
  | "none"
  | "module"
  | string;

export interface RedisConnectionConfig {
  name: string;
  url?: string;
  host: string;
  port: number;
  username?: string;
  password?: string;
  db: number;
  tls: boolean;
  commandTimeoutMs: number;
}

export interface ScanKeysOptions {
  cursor: string;
  pattern: string;
  count: number;
  type?: RedisKeyType | "all";
}

export interface RedisKeySummary {
  name: string;
}

export interface ScanKeysResult {
  cursor: string;
  keys: RedisKeySummary[];
}

export interface RedisKeyInfo {
  key: string;
  type: RedisKeyType;
  ttlSeconds: number;
  memoryBytes?: number;
  encoding?: string;
}

export type RedisValue =
  | {
      type: "string";
      value: string | null;
      length: number;
    }
  | {
      type: "hash";
      fields: Array<{ field: string; value: string }>;
      cursor: string;
      length: number;
    }
  | {
      type: "list";
      items: string[];
      start: number;
      end: number;
      length: number;
    }
  | {
      type: "set";
      members: string[];
      cursor: string;
      length: number;
    }
  | {
      type: "zset";
      members: Array<{ member: string; score: number }>;
      cursor: string;
      length: number;
    }
  | {
      type: "stream";
      entries: Array<{
        id: string;
        fields: Array<{ field: string; value: string }>;
      }>;
      length: number;
    }
  | {
      type: "none";
      message: string;
    }
  | {
      type: "unsupported";
      redisType: RedisKeyType;
      message: string;
    };

export interface RedisAdapter {
  readonly status: string;

  connect(): Promise<void>;
  disconnect(): Promise<void>;
  ping(): Promise<string>;
  getRawInfo(section?: string): Promise<string>;
  scanKeys(options: ScanKeysOptions): Promise<ScanKeysResult>;
  getKeyInfo(key: string): Promise<RedisKeyInfo>;
  getValue(key: string): Promise<RedisValue>;
  deleteKey(key: string): Promise<number>;
  renameKey(oldKey: string, newKey: string): Promise<string>;
  setStringValue(key: string, value: string): Promise<string>;
  hsetField(key: string, field: string, value: string): Promise<number>;
  rpushValue(key: string, value: string): Promise<number>;
  lsetItem(key: string, index: number, value: string): Promise<string>;
  saddMember(key: string, member: string): Promise<number>;
  sremMember(key: string, member: string): Promise<number>;
  zaddMember(key: string, score: number, member: string): Promise<number>;
  expireKey(key: string, seconds: number): Promise<number>;
  persistKey(key: string): Promise<number>;
  runCommand(command: string[]): Promise<unknown>;
}
