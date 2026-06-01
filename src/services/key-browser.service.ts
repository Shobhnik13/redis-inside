import type {
  RedisAdapter,
  RedisKeyType,
  ScanKeysResult,
} from "../redis/types";

export class KeyBrowserService {
  constructor(private readonly redis: RedisAdapter) {}

  async scanNextPage(params: {
    cursor: string;
    pattern: string;
    count?: number;
    type?: RedisKeyType | "all";
  }): Promise<ScanKeysResult> {
    return await this.redis.scanKeys({
      cursor: params.cursor,
      pattern: params.pattern || "*",
      count: params.count ?? 100,
      type: params.type ?? "all",
    });
  }
}
