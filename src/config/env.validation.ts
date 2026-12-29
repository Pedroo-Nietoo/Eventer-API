const REQUIRED_ENV_VARS = [
  'JWT_SECRET',
  'DB_HOST',
  'DB_PORT',
  'DB_USER',
  'DB_NAME',
  'REDIS_URL',
] as const;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isPositiveInteger(value: string): boolean {
  if (!/^\d+$/.test(value)) {
    return false;
  }

  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0;
}

/**
 * Validates required environment variables at application boot.
 * External service requirements are relaxed when NODE_ENV is 'test'
 * so unit and E2E suites can run without a complete .env file.
 */
export function validateEnv(
  config: Record<string, unknown>,
): Record<string, unknown> {
  const errors: string[] = [];
  const isTestEnv = config.NODE_ENV === 'test';

  if (!isTestEnv) {
    for (const key of REQUIRED_ENV_VARS) {
      if (!isNonEmptyString(config[key])) {
        errors.push(`${key} is required and must be a non-empty string`);
      }
    }
  }

  const dbPort = config.DB_PORT;
  if (isNonEmptyString(dbPort)) {
    const trimmedPort = dbPort.trim();
    const parsedPort = Number(trimmedPort);
    if (!/^\d+$/.test(trimmedPort) || parsedPort < 1 || parsedPort > 65535) {
      errors.push('DB_PORT must be a valid integer between 1 and 65535');
    }
  }

  const dbSync = config.DB_SYNC;
  if (isNonEmptyString(dbSync)) {
    const normalizedSync = dbSync.trim();
    if (normalizedSync !== 'true' && normalizedSync !== 'false') {
      errors.push("DB_SYNC must be either 'true' or 'false'");
    }
  }

  const cacheTtl = config.CACHE_TTL;
  if (isNonEmptyString(cacheTtl)) {
    if (!isPositiveInteger(cacheTtl.trim())) {
      errors.push('CACHE_TTL must be a positive integer');
    }
  }

  if (errors.length > 0) {
    throw new Error(`Environment validation failed:\n- ${errors.join('\n- ')}`);
  }

  return config;
}
