import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Redis from 'ioredis';

const logger = new Logger('RedisProvider');

export const RedisProvider = {
  provide: 'REDIS',
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => {
    const redisUrl =
      configService.get<string>('REDIS_URL') || 'redis://localhost:6379';

    const client = new Redis(redisUrl);

    client.on('error', (error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      logger.error(`Erro na conexão com o Redis: ${message}`);
    });

    return client;
  },
};
