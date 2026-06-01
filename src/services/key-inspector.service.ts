import type {
  RedisAdapter,
  RedisKeyInfo,
  RedisValue,
} from "../redis/types";

export interface KeyInspection {
  info: RedisKeyInfo;
  value: RedisValue;
}

export class KeyInspectorService {
  constructor(private readonly redis: RedisAdapter) {}

  async inspect(key: string): Promise<KeyInspection> {
    const [info, value] = await Promise.all([
      this.redis.getKeyInfo(key),
      this.redis.getValue(key),
    ]);

    return { info, value };
  }
}
