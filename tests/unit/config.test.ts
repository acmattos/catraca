import { describe, expect, test } from 'vitest';
import { ConfigError, DEMO_PARTNER_API_KEY, loadConfig } from '../../src/config.js';

const base = { DATABASE_URL: 'postgres://user:secret@db:5432/catraca_test' };

describe('loadConfig', () => {
  test('uses production defaults', () => {
    expect(loadConfig(base)).toEqual({
      databaseUrl: base.DATABASE_URL,
      port: 3000,
      partnerApiKey: DEMO_PARTNER_API_KEY,
      nodeEnv: 'production',
      gatewayDelayScale: 1,
    });
  });

  test.each([
    ['missing DATABASE_URL', {}],
    ['non-postgres DATABASE_URL', { DATABASE_URL: 'mysql://db/x' }],
    ['empty PARTNER_API_KEY', { ...base, PARTNER_API_KEY: '' }],
    ['invalid PORT', { ...base, PORT: '70000' }],
  ])('refuses %s', (_name, env) => {
    expect(() => loadConfig(env)).toThrow(ConfigError);
  });

  test('does not echo the database URL', () => {
    expect(() => loadConfig({ DATABASE_URL: 'mysql://user:secret@db/x' })).toThrow(
      /^DATABASE_URL must be a postgres:\/\/ URL$/,
    );
  });

  test.each([undefined, 'production', 'development'])(
    'refuses GATEWAY_TEST_DELAY_SCALE with NODE_ENV=%s',
    (nodeEnv) => {
      for (const scale of ['0.1', '1', '']) {
        expect(() =>
          loadConfig({ ...base, NODE_ENV: nodeEnv, GATEWAY_TEST_DELAY_SCALE: scale }),
        ).toThrow(/only allowed with NODE_ENV=test/);
      }
    },
  );

  test('accepts a scale in (0, 1] under NODE_ENV=test', () => {
    const env = { ...base, NODE_ENV: 'test' };
    expect(loadConfig({ ...env, GATEWAY_TEST_DELAY_SCALE: '0.1' }).gatewayDelayScale).toBe(0.1);
    expect(loadConfig({ ...env, GATEWAY_TEST_DELAY_SCALE: '1' }).gatewayDelayScale).toBe(1);
    expect(loadConfig(env).gatewayDelayScale).toBe(1);
    for (const scale of ['0', '1.1', '-1', 'abc', '']) {
      expect(() => loadConfig({ ...env, GATEWAY_TEST_DELAY_SCALE: scale })).toThrow(/in \(0, 1\]/);
    }
  });
});
