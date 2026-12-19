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

/**
 * Runs a click/keypress and, if it triggers a top-level navigation, waits for that page to load.
 * If the action opens a JavaScript dialog, the page is blocked until the dialog is handled, so we
 * return early with `dialogPending: true`; the caller should use browser_handle_dialog next.
 */
export async function runWithNavigationWait(
  tab: InternalTab,
  config: RuntimeConfig,
  action: () => Promise<void>,
): Promise<{ navigated: boolean; dialogPending: boolean }> {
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

  const dialogWait = tab.events.waitForDialog();
  try {
    const actionPromise = action().then(() => 'done' as const);
    // If we stop waiting because a dialog opened, the action settles later; never leave it unhandled.
    actionPromise.catch(() => undefined);

    const first = await Promise.race([actionPromise, dialogWait.promise.then(() => 'dialog' as const)]);
    if (first === 'dialog') return { navigated: false, dialogPending: true };

    await sleep(NAVIGATION_PROBE_MS);
    if (tab.events.hasPendingDialog) return { navigated: false, dialogPending: true };
    const navigated = navigationStarted ? await loaded : false;

    const blocked = tab.guard.takeBlocked();
    if (blocked) throw new SsrfBlockedError(blocked);
    return { navigated, dialogPending: false };
  } finally {
    dialogWait.cancel();
    page.off('framenavigated', onNavigated);
  }
}
