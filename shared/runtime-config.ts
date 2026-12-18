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
}

function readPositiveInt(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export function loadRuntimeConfig(): RuntimeConfig {
  const apiKey = process.env.LILY_API_KEY?.trim() || null;
  return {
    port: readPositiveInt('PORT', 3000),
    host: process.env.HOST?.trim() || '0.0.0.0',
    apiKey,
    maxTabsPerSession: readPositiveInt('MAX_TABS_PER_SESSION', 3),
    sessionIdleTimeoutMs: readPositiveInt('SESSION_IDLE_TIMEOUT_MS', 300_000),
    navigationTimeoutMs: readPositiveInt('NAVIGATION_TIMEOUT_MS', 30_000),
    maxConcurrentTasks: readPositiveInt('MAX_CONCURRENT_TASKS', 1),
    maxSessions: readPositiveInt('MAX_SESSIONS', 10),
    allowLocalSandbox: process.env.ALLOW_LOCAL_SANDBOX !== 'false',
  };
}
