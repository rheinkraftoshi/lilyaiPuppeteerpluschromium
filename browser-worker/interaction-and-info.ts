import type { KeyInput } from 'puppeteer-core';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { ElementTarget, describeTarget, requireElement, resolveSelector } from './element-targeting.js';
import { annotateFn, removeAnnotationsFn, snapshotFn } from './in-page-scripts.js';
import { runWithNavigationWait } from './page-navigation.js';
import { SessionStore, currentTabUrl, refreshTab } from './session-store.js';

const MAX_TEXT_CHARS = 100_000;

type TabArgs = { sessionId: string; tabId?: string };

export async function handleClick(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & ElementTarget,
): Promise<Record<string, unknown>> {
  const { tab, handle } = await requireElement(store, config, args, 'Element');
  const info = await handle.evaluate((el) => ({
    tagName: el.tagName.toLowerCase(),
    text: (el.textContent ?? '').trim().slice(0, 200),
  }));

  const { navigated, dialogPending } = await runWithNavigationWait(tab, config, () => handle.click());
  await refreshTab(tab, `click:${describeTarget(args)}`);

  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    clicked: describeTarget(args),
    tagName: info.tagName,
    text: info.text,
    navigated,
    ...(navigated ? { navigatedTo: currentTabUrl(tab) } : {}),
    ...(dialogPending ? { dialog: tab.events.pendingDialogInfo(), dialogNote: 'A JavaScript dialog is open. Call browser_handle_dialog.' } : {}),
    url: currentTabUrl(tab),
    title: tab.title,
  };
}

export async function handleType(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & ElementTarget & { text: string; clearFirst?: boolean },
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
  await refreshTab(tab, `type:${describeTarget(args)}`);
  return { sessionId: args.sessionId, tabId: tab.tabId, target: describeTarget(args), valueLength };
}

export async function handleScroll(
  store: SessionStore,
  args: TabArgs & { direction: 'up' | 'down' | 'top' | 'bottom'; amount?: number },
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
  args: TabArgs & ElementTarget & { value: string },
): Promise<Record<string, unknown>> {
  const { tab, handle } = await requireElement(store, config, args, 'Select element');
  const selected = await (handle as import('puppeteer-core').ElementHandle<HTMLSelectElement>).select(args.value);
  if (selected.length === 0) {
    throw new Error(`Option value "${args.value}" does not exist in ${describeTarget(args)}.`);
  }
  await refreshTab(tab, `select:${describeTarget(args)}=${args.value}`);
  return { sessionId: args.sessionId, tabId: tab.tabId, target: describeTarget(args), selectedValue: args.value };
}

export async function handlePressKey(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & { key: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  let navigated = false;
  let dialogPending = false;
  try {
    ({ navigated, dialogPending } = await runWithNavigationWait(tab, config, () =>
      tab.page.keyboard.press(args.key as KeyInput),
    ));
  } catch (err) {
    if (err instanceof Error && err.message.startsWith('Unknown key')) {
      throw new Error(`"${args.key}" is not a valid key name (examples: Enter, Tab, Escape, ArrowDown, a).`);
    }
    throw err;
  }
  await refreshTab(tab, `key:${args.key}`);
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    key: args.key,
    dispatched: true,
    navigated,
    ...(dialogPending ? { dialog: tab.events.pendingDialogInfo(), dialogNote: 'A JavaScript dialog is open. Call browser_handle_dialog.' } : {}),
    url: currentTabUrl(tab),
  };
}

export async function handleGetText(
  store: SessionStore,
  args: TabArgs & { selector?: string; ref?: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const selector = args.selector || args.ref ? resolveSelector(args) : 'body';
  const handle = await tab.page.$(selector);
  if (!handle) {
    throw new Error(`Element matching "${selector}" was not found.`);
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
  args: TabArgs & { selector?: string; ref?: string; maxLength?: number },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  let dom: string;
  if (args.selector || args.ref) {
    const selector = resolveSelector(args);
    const handle = await tab.page.$(selector);
    if (!handle) throw new Error(`Element matching "${selector}" was not found.`);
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

export async function handleGetUrl(store: SessionStore, args: TabArgs): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  await refreshTab(tab);
  return { sessionId: args.sessionId, tabId: tab.tabId, url: currentTabUrl(tab), title: tab.title };
}

export async function handleScreenshot(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & { fullPage?: boolean; selector?: string; ref?: string; annotate?: boolean },
): Promise<{ data: Record<string, unknown>; screenshotDataUri: string }> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const base = { sessionId: args.sessionId, tabId: tab.tabId };

  if (args.selector || args.ref) {
    if (args.annotate) throw new Error('"annotate" cannot be combined with an element screenshot.');
    const { handle } = await requireElement(store, config, args, 'Element');
    await handle.scrollIntoView();
    const base64 = await handle.screenshot({ type: 'png', encoding: 'base64' });
    await refreshTab(tab);
    return {
      data: { ...base, url: currentTabUrl(tab), title: tab.title, format: 'image/png', element: describeTarget(args) },
      screenshotDataUri: `data:image/png;base64,${base64}`,
    };
  }

  if (args.annotate) {
    // Label interactive elements with refs, draw their ids on top of the viewport, capture, then clean up.
    const snapshot = await tab.page.evaluate(snapshotFn, { max: 150 });
    const visible = snapshot.elements.filter((e) => e.inViewport);
    await tab.page.evaluate(annotateFn, {
      items: visible.map((e) => ({ ref: e.ref, x: e.rect.x, y: e.rect.y, w: e.rect.w, h: e.rect.h })),
    });
    try {
      const base64 = await tab.page.screenshot({ type: 'png', encoding: 'base64' });
      await refreshTab(tab);
      return {
        data: {
          ...base,
          url: currentTabUrl(tab),
          title: tab.title,
          format: 'image/png',
          fullPage: false,
          annotated: true,
          annotatedElements: visible.map((e) => ({ ref: e.ref, role: e.role, name: e.name })),
          note: 'Refs are valid for browser_click, browser_type and the other ref-based tools until the next snapshot or navigation.',
        },
        screenshotDataUri: `data:image/png;base64,${base64}`,
      };
    } finally {
      await tab.page.evaluate(removeAnnotationsFn).catch(() => undefined);
    }
  }

  const base64 = await tab.page.screenshot({ type: 'png', fullPage: Boolean(args.fullPage), encoding: 'base64' });
  await refreshTab(tab);
  return {
    data: { ...base, url: currentTabUrl(tab), title: tab.title, format: 'image/png', fullPage: Boolean(args.fullPage) },
    screenshotDataUri: `data:image/png;base64,${base64}`,
  };
}
