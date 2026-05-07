import { HttpException, HttpStatus, Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

const WINDOW_SECONDS = 60;

@Injectable()
export class RedisRateLimitService implements OnModuleDestroy {
  private readonly redis: Redis | null;
  private readonly prefix: string;

  constructor(private readonly config: ConfigService) {
    const url = this.config.get<string>('REDIS_URL');
    this.prefix = this.config.get<string>('REDIS_KEY_PREFIX') ?? 'gateway';
    this.redis = url
      ? new Redis(url, {
          lazyConnect: true,
          maxRetriesPerRequest: 1,
          enableReadyCheck: true,
        })
      : null;
  }

  async onModuleDestroy() {
    if (this.redis) await this.redis.quit().catch(() => undefined);
  }

  async consumeApiKeyLimits(input: {
    apiKeyId: string;
    rpmLimit?: number | null;
    tpmLimit?: number | null;
    estimatedTokens: number;
  }) {
    if (!input.rpmLimit && !input.tpmLimit) return;
    if (!this.redis) throw new ServiceUnavailableException('Redis rate limiter is not configured');

    try {
      if (this.redis.status === 'wait') await this.redis.connect();
      const windowId = Math.floor(Date.now() / (WINDOW_SECONDS * 1000));
      const ttlMs = WINDOW_SECONDS * 1000;

      if (input.rpmLimit && input.rpmLimit > 0) {
        const key = this.key('rpm', input.apiKeyId, windowId);
        const count = await this.incrementWindow(key, 1, ttlMs);
        if (count > input.rpmLimit) {
          throw new HttpException('API key RPM limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
        }
      }

      if (input.tpmLimit && input.tpmLimit > 0) {
        const key = this.key('tpm', input.apiKeyId, windowId);
        const tokens = await this.incrementWindow(key, Math.max(0, Math.ceil(input.estimatedTokens)), ttlMs);
        if (tokens > input.tpmLimit) {
          throw new HttpException('API key TPM limit exceeded', HttpStatus.TOO_MANY_REQUESTS);
        }
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException('Redis rate limiter is unavailable');
    }
  }

  private async incrementWindow(key: string, amount: number, ttlMs: number) {
    const pipeline = this.redis!.pipeline();
    pipeline.incrby(key, amount);
    pipeline.pttl(key);
    const results = await pipeline.exec();
    const count = Number(results?.[0]?.[1] ?? 0);
    const ttl = Number(results?.[1]?.[1] ?? -1);
    if (ttl < 0) await this.redis!.pexpire(key, ttlMs);
    return count;
  }

  private key(kind: 'rpm' | 'tpm', apiKeyId: string, windowId: number) {
    return `${this.prefix}:rate:${kind}:${apiKeyId}:${windowId}`;
  }
}
