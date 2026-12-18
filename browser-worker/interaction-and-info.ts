import type { KeyInput } from 'puppeteer-core';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { runWithNavigationWait } from './page-navigation.js';
import { SessionStore, currentTabUrl, refreshTab } from './session-store.js';

const MAX_TEXT_CHARS = 100_000;

function actionTimeout(config: RuntimeConfig): number {
  return Math.min(config.navigationTimeoutMs, 10_000);
}

/**
 * Selectors are CSS by default. Puppeteer's selector prefixes also work,
 * e.g. `text/Sign in`, `xpath//button[1]`, `aria/Submit`.
 */
async function requireElement(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string; selector: string },
  label: string,
) {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const handle = await tab.page
    .waitForSelector(args.selector, { timeout: actionTimeout(config) })
    .catch(() => null);
  if (!handle) {
    throw new Error(`${label} matching "${args.selector}" was not found.`);
  }
  return { tab, handle };
}

export async function handleClick(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string; selector: string },
): Promise<Record<string, unknown>> {
  const { tab, handle } = await requireElement(store, config, args, 'Element');
  const info = await handle.evaluate((el) => ({
    tagName: el.tagName.toLowerCase(),
    text: (el.textContent ?? '').trim().slice(0, 200),
  }));

  const { navigated } = await runWithNavigationWait(tab, config, () => handle.click());
  await refreshTab(tab, `click:${args.selector}`);

  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    clicked: args.selector,
    tagName: info.tagName,
    text: info.text,
    navigated,
    ...(navigated ? { navigatedTo: currentTabUrl(tab) } : {}),
    url: currentTabUrl(tab),
    title: tab.title,
  };
}

export async function handleType(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string; selector: string; text: string; clearFirst?: boolean },
): Promise<Record<string, unknown>> {
  const { tab, handle } = await requireElement(store, config, args, 'Input element');

  await handle.evaluate((el, clear) => {
    const input = el as HTMLInputElement;
    input.focus();
    if (clear) {
      if (typeof input.select === 'function') input.select();
    } else if (typeof input.setSelectionRange === 'function') {
      try {
        input.setSelectionRange(input.value.length, input.value.length);
      } catch {
        // Some input types (email, number) do not support selection ranges.
      }
    }
  }, Boolean(args.clearFirst));
  if (args.clearFirst) await tab.page.keyboard.press('Backspace');
  await tab.page.keyboard.type(args.text);

  const valueLength = await handle.evaluate((el) => ((el as HTMLInputElement).value ?? '').length);
  await refreshTab(tab, `type:${args.selector}`);
  return { sessionId: args.sessionId, tabId: tab.tabId, selector: args.selector, valueLength };
}

export async function handleScroll(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; direction: 'up' | 'down' | 'top' | 'bottom'; amount?: number },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const delta = args.amount ?? 400;
  await tab.page.evaluate(
    (direction, amount) => {
      if (direction === 'top') window.scrollTo(0, 0);
      else if (direction === 'bottom') window.scrollTo(0, document.documentElement.scrollHeight);
      else window.scrollBy(0, direction === 'up' ? -amount : amount);
    },
    args.direction,
    delta,
  );
  await refreshTab(tab, `scroll:${args.direction}`);
  return { sessionId: args.sessionId, tabId: tab.tabId, scrollY: tab.scrollY };
}

export async function handleSelect(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string; selector: string; value: string },
): Promise<Record<string, unknown>> {
  const { tab } = await requireElement(store, config, args, 'Select element');
  const selected = await tab.page.select(args.selector, args.value);
  if (selected.length === 0) {
    throw new Error(`Option value "${args.value}" does not exist in "${args.selector}".`);
  }
  await refreshTab(tab, `select:${args.selector}=${args.value}`);
  return { sessionId: args.sessionId, tabId: tab.tabId, selector: args.selector, selectedValue: args.value };
}

export async function handlePressKey(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string; key: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  let navigated = false;
  try {
    ({ navigated } = await runWithNavigationWait(tab, config, () => tab.page.keyboard.press(args.key as KeyInput)));
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unknown key')) {
      throw new Error(`"${args.key}" is not a valid key name (examples: Enter, Tab, Escape, ArrowDown, a).`);
    }
    throw err;
  }
  await refreshTab(tab, `key:${args.key}`);
  return { sessionId: args.sessionId, tabId: tab.tabId, key: args.key, dispatched: true, navigated, url: currentTabUrl(tab) };
}

export async function handleGetText(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; selector?: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const handle = await tab.page.$(args.selector ?? 'body');
  if (!handle) {
    throw new Error(`Element matching "${args.selector}" was not found.`);
  }
  const raw = await handle.evaluate((el) => (el as HTMLElement).innerText ?? el.textContent ?? '');
  const text = raw.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    url: currentTabUrl(tab),
    truncated: text.length > MAX_TEXT_CHARS,
    text: text.slice(0, MAX_TEXT_CHARS),
  };
}

export async function handleGetDom(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; selector?: string; maxLength?: number },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  let dom: string;
  if (args.selector) {
    const handle = await tab.page.$(args.selector);
    if (!handle) throw new Error(`Element matching "${args.selector}" was not found.`);
    dom = await handle.evaluate((el) => el.outerHTML);
  } else {
    dom = await tab.page.evaluate(() => document.documentElement.outerHTML);
  }
  const limit = args.maxLength ?? 20000;
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    url: currentTabUrl(tab),
    truncated: dom.length > limit,
    dom: dom.slice(0, limit),
  };
}

export async function handleGetUrl(
  store: SessionStore,
  args: { sessionId: string; tabId?: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  await refreshTab(tab);
  return { sessionId: args.sessionId, tabId: tab.tabId, url: currentTabUrl(tab), title: tab.title };
}

export async function handleScreenshot(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; fullPage?: boolean },
): Promise<{ data: Record<string, unknown>; screenshotDataUri: string }> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const base64 = await tab.page.screenshot({ type: 'png', fullPage: Boolean(args.fullPage), encoding: 'base64' });
  await refreshTab(tab);
  return {
    data: {
      sessionId: args.sessionId,
      tabId: tab.tabId,
      url: currentTabUrl(tab),
      title: tab.title,
      format: 'image/png',
      fullPage: Boolean(args.fullPage),
    },
    screenshotDataUri: `data:image/png;base64,${base64}`,
  };
}
