import { Injectable, Inject, Logger } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class CacheService {
  private readonly logger = new Logger(CacheService.name);

  constructor(@Inject('REDIS') private readonly redis: Redis) {}

  async get<T>(key: string): Promise<T | null> {
    const data = await this.redis.get(key);
    return data ? (JSON.parse(data) as T) : null;
  }

  async set(key: string, value: any, ttlInSeconds: number): Promise<void> {
    await this.redis.set(key, JSON.stringify(value), 'EX', ttlInSeconds);
  }

  async del(key: string | string[]): Promise<void> {
    const keys = Array.isArray(key) ? key : [key];
    if (keys.length > 0) {
      await this.redis.del(...keys);
    }
  }

  async delByPattern(pattern: string): Promise<void> {
    const stream = this.redis.scanStream({ match: pattern, count: 100 });
    const pendingDeletions: Promise<void>[] = [];

    stream.on('data', (keys: string[]) => {
      if (keys.length > 0) {
        const deletion = this.redis.del(...keys).then(
          () => undefined,
          (error: unknown) => {
            this.logger.error(
              `Erro ao deletar chaves do padrão "${pattern}" no Redis`,
              error,
            );
          },
        );
        pendingDeletions.push(deletion);
      }
    });

    await new Promise<void>((resolve, reject) => {
      stream.on('end', resolve);
      stream.on('error', reject);
    });

    await Promise.all(pendingDeletions);
  }
}
