import { validateEnv } from './env.validation';

describe('validateEnv', () => {
  const validEnv = {
    DATABASE_URL: 'postgresql://postgres:secret@localhost:5432/db_saas_erp',
    JWT_SECRET: '12345678901234567890123456789012',
  };

  it('parses valid environment variables with defaults', () => {
    const result = validateEnv(validEnv);
    expect(result.PORT).toBe(3000);
    expect(result.NODE_ENV).toBe('development');
    expect(result.JWT_EXPIRES_IN).toBe('15m');
  });

  it('throws when JWT_SECRET is shorter than 32 chars', () => {
    expect(() =>
      validateEnv({
        ...validEnv,
        JWT_SECRET: 'short',
      }),
    ).toThrow(/JWT_SECRET/);
  });

  it('throws when DATABASE_URL is missing or invalid', () => {
    expect(() =>
      validateEnv({
        JWT_SECRET: validEnv.JWT_SECRET,
        DATABASE_URL: 'mysql://localhost/test',
      }),
    ).toThrow(/DATABASE_URL/);
  });
});
