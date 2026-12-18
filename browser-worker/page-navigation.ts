import { validateNavigationTarget } from '../shared/ssrf-url-validator.js';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { SsrfBlockedError } from './request-guard.js';
import { toPublicSandboxUrl } from './sandbox-pages.js';
import type { InternalTab } from './session-store.js';

/** Time to wait after a click/keypress to see whether it started a navigation. */
const NAVIGATION_PROBE_MS = 600;

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Validates the target, then loads it in the real browser. Redirect hops are re-checked by the request guard. */
export async function gotoValidated(
  tab: InternalTab,
  rawUrl: string,
  config: RuntimeConfig,
): Promise<{ statusCode: number | null }> {
  const check = validateNavigationTarget(rawUrl, config.allowLocalSandbox);
  if (!check.allowed || !check.normalizedUrl) {
    throw new SsrfBlockedError(check.reason || 'Navigation target blocked.');
  }

  tab.guard.reset();
  try {
    const response = await tab.page.goto(toPublicSandboxUrl(check.normalizedUrl), {
      waitUntil: 'load',
      timeout: config.navigationTimeoutMs,
    });
    return { statusCode: response?.status() ?? null };
  } catch (err) {
    const blocked = tab.guard.takeBlocked();
    if (blocked) throw new SsrfBlockedError(blocked);
    throw new Error(`Navigation to ${check.normalizedUrl} failed: ${errorMessage(err)}`);
  }
}

/** Runs a click/keypress and, if it triggers a top-level navigation, waits for that page to load. */
export async function runWithNavigationWait(
  tab: InternalTab,
  config: RuntimeConfig,
  action: () => Promise<void>,
): Promise<{ navigated: boolean }> {
  const page = tab.page;
  let navigationStarted = false;
  const onNavigated = (frame: unknown) => {
    if (frame === page.mainFrame()) navigationStarted = true;
  };

  tab.guard.reset();
  page.on('framenavigated', onNavigated);
  const loaded = page
    .waitForNavigation({ waitUntil: 'load', timeout: config.navigationTimeoutMs })
    .then(() => true)
    .catch(() => false);

  try {
    await action();
    await sleep(NAVIGATION_PROBE_MS);
    const navigated = navigationStarted ? await loaded : false;

    const blocked = tab.guard.takeBlocked();
    if (blocked) throw new SsrfBlockedError(blocked);
    return { navigated };
  } finally {
    page.off('framenavigated', onNavigated);
  }
}
