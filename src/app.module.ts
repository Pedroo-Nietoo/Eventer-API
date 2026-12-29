import { Module } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { UsersModule } from '@users/users.module';
import { AuthModule } from '@auth/auth.module';
import { EventsModule } from '@events/events.module';
import { TicketsModule } from '@tickets/tickets.module';
import { TicketTypeModule } from '@ticket-types/ticket-type.module';
import { databaseConfig } from '@infra/database/database.config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { OrdersModule } from '@orders/orders.module';
import { ScheduleModule } from '@nestjs/schedule';
import { RedisModule } from '@infra/redis/redis.module';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import { StorageModule } from '@infra/aws/s3/storage.module';
import { WinstonModule } from 'nest-winston';
import { loggerConfigAsync } from '@config/logger.config';
import { validateEnv } from '@config/env.validation';
import { HealthModule } from './modules/health/health.module';
import { AppController } from './modules/app/app.controller';
import { BullModule } from '@nestjs/bullmq';
import { BullBoardModule } from '@bull-board/nestjs';
import { ExpressAdapter } from '@bull-board/express';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        ttl: 60000,
        limit: 10,
      },
    ]),
    WinstonModule.forRootAsync(loggerConfigAsync),
    TypeOrmModule.forRootAsync(databaseConfig),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const redisUrl =
          configService.get<string>('REDIS_URL') || 'redis://localhost:6379';
        const url = new URL(redisUrl);

        return {
          connection: {
            host: url.hostname,
            port: url.port ? Number(url.port) : 6379,
            username: url.username || undefined,
            password: url.password || undefined,
            tls: url.protocol === 'rediss:' ? {} : undefined,
          },
        };
      },
    }),

    BullBoardModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (configService: ConfigService) => {
        const nodeEnv = configService.get<string>('NODE_ENV');
        const user = configService.get<string>('BULL_BOARD_USER');
        const pass = configService.get<string>('BULL_BOARD_PASS');

        const safeEqual = (a: string, b: string): boolean => {
          const hashA = createHash('sha256').update(a).digest();
          const hashB = createHash('sha256').update(b).digest();
          return timingSafeEqual(hashA, hashB);
        };

        const middleware = (
          req: Request,
          res: Response,
          next: NextFunction,
        ): void => {
          if (user && pass) {
            const authHeader = req.headers.authorization;
            if (!authHeader?.startsWith('Basic ')) {
              res.setHeader('WWW-Authenticate', 'Basic realm="Bull Board"');
              res.status(401).send('Authentication required');
              return;
            }

            const decoded = Buffer.from(authHeader.slice(6), 'base64').toString(
              'utf8',
            );
            const separatorIndex = decoded.indexOf(':');
            if (separatorIndex === -1) {
              res.setHeader('WWW-Authenticate', 'Basic realm="Bull Board"');
              res.status(401).send('Invalid credentials');
              return;
            }

            const providedUser = decoded.slice(0, separatorIndex);
            const providedPass = decoded.slice(separatorIndex + 1);
            const userMatches = safeEqual(providedUser, user);
            const passMatches = safeEqual(providedPass, pass);

            if (!userMatches || !passMatches) {
              res.setHeader('WWW-Authenticate', 'Basic realm="Bull Board"');
              res.status(401).send('Invalid credentials');
              return;
            }

            next();
            return;
          }

          if (nodeEnv === 'development' || nodeEnv === 'test') {
            next();
            return;
          }

          res.status(404).send('Not Found');
        };

        return {
          route: '/queues',
          adapter: ExpressAdapter,
          middleware,
        };
      },
    }),
    UsersModule,
    AuthModule,
    EventsModule,
    TicketsModule,
    TicketTypeModule,
    OrdersModule,
    HealthModule,
    RedisModule,
    StorageModule,
  ],
  providers: [
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },
  ],
  controllers: [AppController],
})
export class AppModule {}
