import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface RuntimeConfig {
  port: number;
  host: string;
  apiKey: string | null;
  maxTabsPerSession: number;
  sessionIdleTimeoutMs: number;
  navigationTimeoutMs: number;
  maxConcurrentTasks: number;
  maxSessions: number;
  allowLocalSandbox: boolean;
  /** Absolute path to the Chromium/Chrome binary. null = auto-detect common locations. */
  chromiumExecutablePath: string | null;
  /** Adds --no-sandbox. Usually required inside Docker on Render (no user namespaces). */
  chromiumNoSandbox: boolean;
  /** Extra Chromium command-line flags (space separated in CHROMIUM_EXTRA_ARGS). */
  chromiumExtraArgs: string[];
  /** Refuse new sessions (and restart when idle) above this total Chromium RSS. 0 disables the check. */
  chromiumMaxRssMb: number;
}

function readPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function readNonNegativeInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

function readBool(name: string, fallback: boolean): boolean {
  const raw = process.env[name]?.trim().toLowerCase();
  if (!raw) return fallback;
  return raw === 'true' || raw === '1' || raw === 'yes';
}

function resolveOrProvisionApiKey(): string {
  const envKey = process.env.LILY_API_KEY?.trim();
  if (envKey) return envKey;

  const keyFile = path.resolve(process.cwd(), '.runtime-api-key');
  try {
    if (fs.existsSync(keyFile)) {
      const existing = fs.readFileSync(keyFile, 'utf-8').trim();
      if (existing.length >= 16) return existing;
    }
  } catch {
    // Fall through to generate a fresh runtime key
  }

  const generated = `lilypuppeteerandchromium${crypto.randomBytes(12).toString('hex')}`;
  try {
    fs.writeFileSync(keyFile, `${generated}\n`, { mode: 0o600 });
  } catch {
    // Ephemeral read-only filesystem fallback: keep generated key in memory
  }
  return generated;
}

export function loadRuntimeConfig(): RuntimeConfig {
  return {
    port: readPositiveInt('PORT', 3000),
    host: process.env.HOST?.trim() || '0.0.0.0',
    apiKey: resolveOrProvisionApiKey(),
    maxTabsPerSession: readPositiveInt('MAX_TABS_PER_SESSION', 3),
    sessionIdleTimeoutMs: readPositiveInt('SESSION_IDLE_TIMEOUT_MS', 300_000),
    navigationTimeoutMs: readPositiveInt('NAVIGATION_TIMEOUT_MS', 30_000),
    maxConcurrentTasks: readPositiveInt('MAX_CONCURRENT_TASKS', 1),
    maxSessions: readPositiveInt('MAX_SESSIONS', 10),
    allowLocalSandbox: process.env.ALLOW_LOCAL_SANDBOX !== 'false',
    chromiumExecutablePath:
      process.env.PUPPETEER_EXECUTABLE_PATH?.trim() || process.env.CHROMIUM_PATH?.trim() || null,
    chromiumNoSandbox: readBool('CHROMIUM_NO_SANDBOX', false),
    chromiumExtraArgs: (process.env.CHROMIUM_EXTRA_ARGS ?? '')
      .split(/\s+/)
      .map((a) => a.trim())
      .filter(Boolean),
    chromiumMaxRssMb: readNonNegativeInt('CHROMIUM_MAX_RSS_MB', 0),
  };
}
