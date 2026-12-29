import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleOptions } from '@nestjs/typeorm';
import { databaseConfig } from './database.config';

describe('databaseConfig', () => {
  const buildOptions = (dbSync?: string): TypeOrmModuleOptions => {
    const configService = {
      get: jest.fn((key: string) => (key === 'DB_SYNC' ? dbSync : undefined)),
    } as unknown as ConfigService;

    const factory = databaseConfig.useFactory as (
      cs: ConfigService,
    ) => TypeOrmModuleOptions;

    return factory(configService);
  };

  it('deve habilitar synchronize apenas quando DB_SYNC === "true"', () => {
    expect(buildOptions('true').synchronize).toBe(true);
  });

  it.each([
    ['false'],
    ['FALSE'],
    ['TRUE'],
    ['1'],
    [''],
    [undefined],
  ])(
    'deve desabilitar synchronize quando DB_SYNC=%p',
    (value: string | undefined) => {
      expect(buildOptions(value).synchronize).toBe(false);
    },
  );
});
