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
  /** Origins allowed to call /mcp from a browser. ['*'] allows all (default). Non-browser clients are unaffected. */
  allowedOrigins: string[];
  /** How long a tool call may wait for an execution slot before failing. */
  taskQueueTimeoutMs: number;
  /** Max console/network entries kept per tab. */
  logBufferSize: number;
  /** Enables browser_upload_file. */
  allowUploads: boolean;
  maxUploadBytes: number;
  /** Enables browser_evaluate (runs arbitrary JavaScript in the page). Off by default. */
  allowEvaluate: boolean;
  /** Enables cookie and web-storage tools (can expose credentials). Off by default. */
  allowCookieAccess: boolean;
  /** Optional default BCP-47 locale passed to Chromium via --lang (e.g. "en-US", "ar", "zh-CN"). */
  defaultLocale: string | null;
  /** When true, aborts heavy media/image/tracker requests by default to save RAM on 512 MB hosts. */
  blockHeavyResources: boolean;
  /** When true, validated target="_blank"/popup links open inside a new guarded tab (within maxTabsPerSession). */
  allowPopupsAsTabs: boolean;
  /** When true, blocks in-page WebSocket creation to prevent unguarded egress. */
  blockWebSockets: boolean;
  /** Optional self-hosted SearXNG base URL for browser_search (defaults to DuckDuckGo HTML). */
  searchEndpointUrl: string | null;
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
    allowedOrigins: (process.env.ALLOWED_ORIGINS ?? '*')
      .split(',')
      .map((o) => o.trim())
      .filter(Boolean),
    taskQueueTimeoutMs: readPositiveInt('TASK_QUEUE_TIMEOUT_MS', 45_000),
    logBufferSize: readPositiveInt('LOG_BUFFER_SIZE', 200),
    allowUploads: readBool('ALLOW_UPLOADS', true),
    maxUploadBytes: readPositiveInt('MAX_UPLOAD_BYTES', 5 * 1024 * 1024),
    allowEvaluate: readBool('ALLOW_EVALUATE', false),
    allowCookieAccess: readBool('ALLOW_COOKIE_ACCESS', false),
    defaultLocale: process.env.DEFAULT_LOCALE?.trim() || null,
    blockHeavyResources: readBool('BLOCK_HEAVY_RESOURCES', false),
    allowPopupsAsTabs: process.env.ALLOW_POPUPS_AS_TABS !== 'false',
    blockWebSockets: process.env.BLOCK_WEBSOCKETS !== 'false',
    searchEndpointUrl: process.env.SEARCH_ENDPOINT_URL?.trim() || null,
  };
}
