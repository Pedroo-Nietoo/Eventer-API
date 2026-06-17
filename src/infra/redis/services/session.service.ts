import { Injectable, Inject } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class SessionService {
  private readonly ACCESS_TTL = 900; // 15 minutos
  private readonly REFRESH_TTL = 86400; // 24 horas

  constructor(@Inject('REDIS') private readonly redis: Redis) {}

  async invalidatePreviousSession(userId: string): Promise<void> {
    const userAccessKey = `auth:user:${userId}:access`;
    const userRefreshKey = `auth:user:${userId}:refresh`;

    const oldAccess = await this.redis.get(userAccessKey);
    const oldRefresh = await this.redis.get(userRefreshKey);

    const pipeline = this.redis.multi();

    if (oldAccess) pipeline.del(`auth:token:${oldAccess}`);
    if (oldRefresh) pipeline.del(`auth:refresh:${oldRefresh}`);

    pipeline.del(userAccessKey, userRefreshKey);

    await pipeline.exec();
  }

  async createSession(
    userId: string,
    accessToken: string,
    refreshToken: string,
    payload: string,
  ) {
    const pipeline = this.redis.multi();

    pipeline.set(`auth:token:${accessToken}`, payload, 'EX', this.ACCESS_TTL);
    pipeline.set(
      `auth:refresh:${refreshToken}`,
      userId,
      'EX',
      this.REFRESH_TTL,
    );

    pipeline.set(
      `auth:user:${userId}:access`,
      accessToken,
      'EX',
      this.ACCESS_TTL,
    );
    pipeline.set(
      `auth:user:${userId}:refresh`,
      refreshToken,
      'EX',
      this.REFRESH_TTL,
    );

    await pipeline.exec();
  }

  async getSession(token: string): Promise<string | null> {
    const key = `auth:token:${token}`;
    const result = await this.redis
      .multi()
      .get(key)
      .expire(key, this.ACCESS_TTL)
      .exec();

    if (!result) return null;

    const [[getErr, data]] = result as [Error | null, string | null][];
    if (getErr || !data) return null;

    return data;
  }

  async validateRefreshToken(refreshToken: string): Promise<string | null> {
    return await this.redis.get(`auth:refresh:${refreshToken}`);
  }

  async deleteSession(token: string): Promise<boolean> {
    const deleted = await this.redis.del(`auth:token:${token}`);
    return deleted > 0;
  }
}
