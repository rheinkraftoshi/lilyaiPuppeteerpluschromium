import type { ElementHandle } from 'puppeteer-core';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { REF_ATTR } from './in-page-scripts.js';
import type { InternalTab, SessionStore } from './session-store.js';

export interface ElementTarget {
  selector?: string;
  ref?: string;
}

/** A ref (from browser_snapshot) wins over a selector. Refs are validated as /^e\d+$/ by the schema. */
export function resolveSelector(target: ElementTarget, label = 'Element'): string {
  if (target.ref) return `[${REF_ATTR}="${target.ref}"]`;
  if (target.selector) return target.selector;
  throw new Error(`${label}: provide either "selector" or "ref".`);
}

export function describeTarget(target: ElementTarget): string {
  return target.ref ? `ref "${target.ref}"` : `"${target.selector}"`;
}

export function actionTimeout(config: RuntimeConfig): number {
  return Math.min(config.navigationTimeoutMs, 10_000);
}

/**
 * Selectors are CSS by default. Puppeteer's selector prefixes also work,
 * e.g. `text/Sign in`, `xpath//button[1]`, `aria/Submit`.
 */
export async function requireTargetOnTab(
  tab: InternalTab,
  config: RuntimeConfig,
  target: ElementTarget,
  label: string,
): Promise<ElementHandle<Element>> {
  const selector = resolveSelector(target, label);
  const timeout = actionTimeout(config);
  let handle = await tab.page.waitForSelector(selector, { timeout: target.ref ? Math.min(timeout, 2_000) : timeout }).catch(() => null);

  if (!handle && target.ref) {
    handle = await tab.page.$(`pierce/${selector}`).catch(() => null);
    if (!handle) {
      for (const frame of tab.page.frames()) {
        if (frame === tab.page.mainFrame()) continue;
        handle = await frame.$(selector).catch(() => null);
        if (!handle) handle = await frame.$(`pierce/${selector}`).catch(() => null);
        if (handle) break;
      }
    }
  }

  if (!handle) {
    if (target.ref) {
      throw new Error(
        `${label} with ref "${target.ref}" was not found. Refs reset on every browser_snapshot and page change; take a fresh snapshot.`,
      );
    }
    throw new Error(`${label} matching "${target.selector}" was not found.`);
  }
  return handle;
}

export async function requireElement(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string } & ElementTarget,
  label: string,
): Promise<{ tab: InternalTab; handle: ElementHandle<Element> }> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const handle = await requireTargetOnTab(tab, config, args, label);
  return { tab, handle };
}
