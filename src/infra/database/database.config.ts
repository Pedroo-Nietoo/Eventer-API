import { TypeOrmModuleAsyncOptions } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { dataSourceOptions } from './data-source.config';

export const databaseConfig: TypeOrmModuleAsyncOptions = {
  imports: [ConfigModule],
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => ({
    ...dataSourceOptions,
    entities: [],
    // Explicit string comparison because 'false' is truthy in JavaScript.
    synchronize: configService.get<string>('DB_SYNC') === 'true',
    autoLoadEntities: true,
  }),
};
