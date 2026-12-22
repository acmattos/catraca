export const DEMO_PARTNER_API_KEY = 'catraca-demo-partner-key';

export interface Config {
  databaseUrl: string;
  port: number;
  partnerApiKey: string;
  nodeEnv: string;
  /** Factor applied to the simulated gateway delays. Always 1 outside tests. */
  gatewayDelayScale: number;
}

export class ConfigError extends Error {
  override name = 'ConfigError';
}

export function loadConfig(env: NodeJS.ProcessEnv): Config {
  const nodeEnv = env.NODE_ENV ?? 'production';
  return {
    databaseUrl: parseDatabaseUrl(env.DATABASE_URL),
    port: parsePort(env.PORT),
    partnerApiKey: parsePartnerApiKey(env.PARTNER_API_KEY),
    nodeEnv,
    gatewayDelayScale: parseDelayScale(env.GATEWAY_TEST_DELAY_SCALE, nodeEnv),
  };
}

function parseDatabaseUrl(value: string | undefined): string {
  if (!value) throw new ConfigError('DATABASE_URL is required');
  if (!/^postgres(ql)?:\/\//.test(value)) {
    // The value may carry a password, so it is not echoed.
    throw new ConfigError('DATABASE_URL must be a postgres:// URL');
  }
  return value;
}

function parsePort(value: string | undefined): number {
  if (value === undefined) return 3000;
  const port = Number(value);
  if (!/^\d+$/.test(value) || port < 1 || port > 65535) {
    throw new ConfigError('PORT must be an integer between 1 and 65535');
  }
  return port;
}

function parsePartnerApiKey(value: string | undefined): string {
  if (value === undefined) return DEMO_PARTNER_API_KEY;
  if (value === '') throw new ConfigError('PARTNER_API_KEY must not be empty');
  return value;
}

function parseDelayScale(value: string | undefined, nodeEnv: string): number {
  if (value === undefined) return 1;
  if (nodeEnv !== 'test') {
    throw new ConfigError('GATEWAY_TEST_DELAY_SCALE is only allowed with NODE_ENV=test');
  }
  const scale = Number(value);
  if (!(scale > 0 && scale <= 1)) {
    throw new ConfigError('GATEWAY_TEST_DELAY_SCALE must be a number in (0, 1]');
  }
  return scale;
}
