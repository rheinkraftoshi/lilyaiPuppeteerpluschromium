import * as cheerio from 'cheerio';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { fetchValidatedPage } from './page-fetcher.js';
import { renderTabScreenshot } from './screenshot-renderer.js';
import { SessionStore } from './session-store.js';

export async function handleClick(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string; selector: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const $ = cheerio.load(tab.html);
  const element = $(args.selector).first();
  if (element.length === 0) {
    throw new Error(`Element matching "${args.selector}" was not found.`);
  }

  const tagName = element.prop('tagName')?.toLowerCase() ?? 'unknown';
  const href = element.attr('href');
  const formAction = element.closest('form').attr('action');
  tab.lastInteraction = `click:${args.selector}`;
  tab.updatedAt = Date.now();

  const navHref = href || (tagName === 'button' && element.attr('type') === 'submit' ? formAction : undefined);
  if (navHref && !navHref.startsWith('#')) {
    const resolved = navHref.startsWith('sandbox://') ? navHref : new URL(navHref, tab.url).toString();
    const page = await fetchValidatedPage(resolved, config.navigationTimeoutMs, config.allowLocalSandbox);
    tab.history = tab.history.slice(0, tab.historyIndex + 1);
    tab.history.push(page.finalUrl);
    tab.historyIndex = tab.history.length - 1;
    tab.url = page.finalUrl;
    tab.title = page.title;
    tab.html = page.html;
    tab.scrollY = 0;
    return { sessionId: args.sessionId, tabId: tab.tabId, clicked: args.selector, navigatedTo: tab.url, title: tab.title };
  }

  return { sessionId: args.sessionId, tabId: tab.tabId, clicked: args.selector, tagName, text: element.text().trim() };
}

export function handleType(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; selector: string; text: string; clearFirst?: boolean },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const $ = cheerio.load(tab.html);
  const element = $(args.selector).first();
  if (element.length === 0) {
    throw new Error(`Input element "${args.selector}" was not found.`);
  }

  const prev = args.clearFirst ? '' : (tab.inputValues[args.selector] ?? element.attr('value') ?? '');
  const nextVal = `${prev}${args.text}`;
  tab.inputValues[args.selector] = nextVal;
  element.attr('value', nextVal);
  tab.html = $.html();
  tab.lastInteraction = `type:${args.selector}`;
  tab.updatedAt = Date.now();

  return { sessionId: args.sessionId, tabId: tab.tabId, selector: args.selector, valueLength: nextVal.length };
}

export function handleScroll(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; direction: 'up' | 'down' | 'top' | 'bottom'; amount?: number },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const delta = args.amount ?? 400;
  if (args.direction === 'top') tab.scrollY = 0;
  else if (args.direction === 'bottom') tab.scrollY = 2400;
  else if (args.direction === 'up') tab.scrollY = Math.max(0, tab.scrollY - delta);
  else tab.scrollY += delta;

  tab.lastInteraction = `scroll:${args.direction}`;
  tab.updatedAt = Date.now();
  return { sessionId: args.sessionId, tabId: tab.tabId, scrollY: tab.scrollY };
}

export function handleSelect(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; selector: string; value: string },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const $ = cheerio.load(tab.html);
  const selectEl = $(args.selector).first();
  if (selectEl.length === 0) {
    throw new Error(`Select element "${args.selector}" was not found.`);
  }

  const matchingOption = selectEl.find(`option[value="${args.value}"]`);
  if (matchingOption.length === 0) {
    throw new Error(`Option value "${args.value}" does not exist in "${args.selector}".`);
  }

  selectEl.find('option').removeAttr('selected');
  matchingOption.attr('selected', 'selected');
  tab.selectedValues[args.selector] = args.value;
  tab.html = $.html();
  tab.lastInteraction = `select:${args.selector}=${args.value}`;
  tab.updatedAt = Date.now();

  return { sessionId: args.sessionId, tabId: tab.tabId, selector: args.selector, selectedValue: args.value };
}

export function handlePressKey(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; key: string },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  tab.lastInteraction = `key:${args.key}`;
  tab.updatedAt = Date.now();
  return { sessionId: args.sessionId, tabId: tab.tabId, key: args.key, dispatched: true };
}

export function handleGetText(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; selector?: string },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const $ = cheerio.load(tab.html);
  $('script, style, noscript').remove();
  const raw = args.selector ? $(args.selector).text() : $('body').text();
  const text = raw.replace(/\s+/g, ' ').trim();
  return { sessionId: args.sessionId, tabId: tab.tabId, url: tab.url, text };
}

export function handleGetDom(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; selector?: string; maxLength?: number },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const $ = cheerio.load(tab.html);
  const dom = args.selector ? ($(args.selector).first().html() ?? '') : $.html();
  const limit = args.maxLength ?? 20000;
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    url: tab.url,
    truncated: dom.length > limit,
    dom: dom.slice(0, limit),
  };
}

export function handleGetUrl(
  store: SessionStore,
  args: { sessionId: string; tabId?: string },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  return { sessionId: args.sessionId, tabId: tab.tabId, url: tab.url, title: tab.title };
}

export function handleScreenshot(
  store: SessionStore,
  args: { sessionId: string; tabId?: string; fullPage?: boolean },
): { data: Record<string, unknown>; screenshotDataUri: string } {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const screenshotDataUri = renderTabScreenshot(tab, Boolean(args.fullPage));
  return {
    data: {
      sessionId: args.sessionId,
      tabId: tab.tabId,
      url: tab.url,
      title: tab.title,
      format: 'image/svg+xml',
      fullPage: Boolean(args.fullPage),
    },
    screenshotDataUri,
  };
}
