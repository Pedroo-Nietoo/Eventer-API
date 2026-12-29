import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const validConfig: Record<string, unknown> = {
    NODE_ENV: 'production',
    JWT_SECRET: 'super-secret-jwt-key',
    DB_HOST: 'localhost',
    DB_PORT: '5432',
    DB_USER: 'postgres',
    DB_NAME: 'eventer',
    REDIS_URL: 'redis://localhost:6379',
  };

  it('returns config when all required variables are valid', () => {
    expect(validateEnv(validConfig)).toBe(validConfig);
  });

  it('accepts valid optional DB_SYNC and CACHE_TTL values', () => {
    const config = {
      ...validConfig,
      DB_SYNC: 'false',
      CACHE_TTL: '300',
    };

    expect(validateEnv(config)).toBe(config);
    expect(validateEnv({ ...config, DB_SYNC: 'true' })).toBeDefined();
  });

  it.each([
    'JWT_SECRET',
    'DB_HOST',
    'DB_PORT',
    'DB_USER',
    'DB_NAME',
    'REDIS_URL',
  ])('throws when %s is missing in non-test environments', (missingKey) => {
    const config = { ...validConfig };
    delete config[missingKey];

    expect(() => validateEnv(config)).toThrow(missingKey);
  });

  it('throws when required variables are empty or whitespace', () => {
    expect(() => validateEnv({ ...validConfig, JWT_SECRET: '   ' })).toThrow(
      'JWT_SECRET',
    );
    expect(() => validateEnv({ ...validConfig, REDIS_URL: '' })).toThrow(
      'REDIS_URL',
    );
  });

  it('validates required variables when NODE_ENV is omitted', () => {
    const config = { ...validConfig };
    delete config.NODE_ENV;
    delete config.JWT_SECRET;

    expect(() => validateEnv(config)).toThrow('JWT_SECRET');
  });

  it.each(['abc', '0', '65536', '54.32', '-1'])(
    'throws when DB_PORT is invalid (%s)',
    (invalidPort) => {
      expect(() =>
        validateEnv({ ...validConfig, DB_PORT: invalidPort }),
      ).toThrow('DB_PORT');
    },
  );

  it.each(['yes', '1', '0', 'TRUE', 'False'])(
    'throws when DB_SYNC is invalid (%s)',
    (invalidSync) => {
      expect(() =>
        validateEnv({ ...validConfig, DB_SYNC: invalidSync }),
      ).toThrow('DB_SYNC');
    },
  );

  it.each(['0', '-10', '30.5', 'abc'])(
    'throws when CACHE_TTL is invalid (%s)',
    (invalidTtl) => {
      expect(() =>
        validateEnv({ ...validConfig, CACHE_TTL: invalidTtl }),
      ).toThrow('CACHE_TTL');
    },
  );

  it('relaxes required external env vars when NODE_ENV is test', () => {
    const config = { NODE_ENV: 'test' };
    expect(validateEnv(config)).toBe(config);
  });

  it('still validates format of optional fields if provided in test env', () => {
    expect(() => validateEnv({ NODE_ENV: 'test', DB_PORT: 'invalid' })).toThrow(
      'DB_PORT',
    );
    expect(() => validateEnv({ NODE_ENV: 'test', DB_SYNC: 'maybe' })).toThrow(
      'DB_SYNC',
    );
    expect(() => validateEnv({ NODE_ENV: 'test', CACHE_TTL: '0' })).toThrow(
      'CACHE_TTL',
    );
  });
});
