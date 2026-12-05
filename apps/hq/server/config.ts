// Where Hazri HQ's settings come from:
// - `pnpm hq`: apps/hq/.env.local, the live Supabase project (the secret key stays in that file).
// - `pnpm hq:local` (mode "stack"): the local Supabase stack in Docker, keys from `supabase status`.
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadEnv } from 'vite';
import type { HqConfig } from './api.ts';

export const HQ_PORT = 5485;
// The local test copy runs on its own port, so a test can never reach a live HQ open on this PC.
export const HQ_STACK_PORT = 5486;
const repoRoot = fileURLToPath(new URL('../../..', import.meta.url));

function localStack(): HqConfig {
  let out: string;
  try {
    out = execSync('pnpm exec supabase status -o env', {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    throw new Error('Hazri HQ: the local database isn’t running. Start Docker, then pnpm db:start.');
  }
  const value = (name: string) => new RegExp(`^${name}="([^"]*)"`, 'm').exec(out)?.[1] ?? '';
  return {
    url: value('API_URL'),
    secretKey: value('SECRET_KEY') || value('SERVICE_ROLE_KEY'),
    appUrl: 'http://localhost:5490',
    label: 'Local test database',
    port: HQ_STACK_PORT,
  };
}

export function hqConfig(mode: string, appDir: string): HqConfig {
  if (mode === 'stack') return localStack();
  const env = loadEnv(mode, appDir, 'HQ_');
  // The example's placeholder ("sb_secret_...") counts as missing.
  const missing = ['HQ_SUPABASE_URL', 'HQ_SUPABASE_SECRET_KEY', 'HQ_APP_URL'].filter(
    (k) => !env[k] || env[k].endsWith('...'),
  );
  if (missing.length > 0) {
    throw new Error(
      `Hazri HQ: ${missing.join(', ')} missing. Copy apps/hq/.env.example to apps/hq/.env.local and fill it in.`,
    );
  }
  const url = env.HQ_SUPABASE_URL ?? '';
  return {
    url,
    secretKey: env.HQ_SUPABASE_SECRET_KEY ?? '',
    appUrl: env.HQ_APP_URL ?? '',
    label: `Live database · ${new URL(url).hostname.split('.')[0] ?? ''}`,
    port: HQ_PORT,
  };
}
