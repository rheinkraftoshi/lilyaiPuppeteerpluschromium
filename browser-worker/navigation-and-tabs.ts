import crypto from 'node:crypto';
import { BrowserTabState } from '../shared/mcp-protocol-types.js';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { fetchValidatedPage } from './page-fetcher.js';
import { resolveSandboxPage } from './sandbox-pages.js';
import { SessionStore } from './session-store.js';

export async function handleCreateSession(
  store: SessionStore,
  config: RuntimeConfig,
  args: { initialUrl?: string },
): Promise<Record<string, unknown>> {
  const initialPage = args.initialUrl
    ? await fetchValidatedPage(args.initialUrl, config.navigationTimeoutMs, config.allowLocalSandbox)
    : undefined;

  const session = store.createSession(
    initialPage ? { url: initialPage.finalUrl, title: initialPage.title, html: initialPage.html } : undefined,
  );
  const tab = session.tabs.get(session.activeTabId)!;
  return {
    sessionId: session.sessionId,
    activeTabId: session.activeTabId,
    url: tab.url,
    title: tab.title,
    summary: store.summarizeSession(session),
  };
}

export function handleCloseSession(store: SessionStore, args: { sessionId: string }): Record<string, unknown> {
  const closed = store.closeSession(args.sessionId);
  if (!closed) {
    throw new Error(`Session "${args.sessionId}" not found.`);
  }
  return { sessionId: args.sessionId, closed: true };
}

export function handleGetSessionStatus(store: SessionStore, args: { sessionId: string }): Record<string, unknown> {
  const session = store.getSession(args.sessionId);
  return { ...store.summarizeSession(session), status: 'active' };
}

export async function handleNewTab(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; url?: string },
): Promise<Record<string, unknown>> {
  const session = store.getSession(args.sessionId);
  if (session.tabs.size >= config.maxTabsPerSession) {
    throw new Error(`Maximum tabs per session (${config.maxTabsPerSession}) reached.`);
  }

  const page = args.url
    ? await fetchValidatedPage(args.url, config.navigationTimeoutMs, config.allowLocalSandbox)
    : resolveSandboxPage('sandbox://welcome')!;

  const finalUrl = 'finalUrl' in page ? page.finalUrl : page.url;
  const tabId = `tab_${crypto.randomUUID().slice(0, 6)}`;
  const tab: BrowserTabState = {
    tabId,
    url: finalUrl,
    title: page.title,
    html: page.html,
    history: [finalUrl],
    historyIndex: 0,
    scrollY: 0,
    inputValues: {},
    selectedValues: {},
    lastInteraction: null,
    updatedAt: Date.now(),
  };

  session.tabs.set(tabId, tab);
  session.activeTabId = tabId;
  return { sessionId: session.sessionId, tabId, url: tab.url, title: tab.title, tabCount: session.tabs.size };
}

export function handleCloseTab(store: SessionStore, args: { sessionId: string; tabId: string }): Record<string, unknown> {
  const session = store.getSession(args.sessionId);
  if (!session.tabs.has(args.tabId)) {
    throw new Error(`Tab "${args.tabId}" not found in session "${args.sessionId}".`);
  }
  if (session.tabs.size <= 1) {
    throw new Error('Cannot close the last remaining tab in a session. Close the session instead.');
  }
  session.tabs.delete(args.tabId);
  if (session.activeTabId === args.tabId) {
    session.activeTabId = Array.from(session.tabs.keys())[0];
  }
  return { sessionId: session.sessionId, closedTabId: args.tabId, activeTabId: session.activeTabId };
}

export function handleListTabs(store: SessionStore, args: { sessionId: string }): Record<string, unknown> {
  const summary = store.summarizeSession(store.getSession(args.sessionId));
  return { sessionId: summary.sessionId, activeTabId: summary.activeTabId, tabs: summary.tabs };
}

export async function handleNavigate(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string; url: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const page = await fetchValidatedPage(args.url, config.navigationTimeoutMs, config.allowLocalSandbox);

  tab.history = tab.history.slice(0, tab.historyIndex + 1);
  tab.history.push(page.finalUrl);
  tab.historyIndex = tab.history.length - 1;
  tab.url = page.finalUrl;
  tab.title = page.title;
  tab.html = page.html;
  tab.scrollY = 0;
  tab.inputValues = {};
  tab.selectedValues = {};
  tab.lastInteraction = `navigate:${page.finalUrl}`;
  tab.updatedAt = Date.now();

  return { sessionId: args.sessionId, tabId: tab.tabId, url: tab.url, title: tab.title, statusCode: page.statusCode };
}

export async function handleHistoryMove(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string },
  delta: -1 | 0 | 1,
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const nextIndex = tab.historyIndex + delta;
  if (nextIndex < 0 || nextIndex >= tab.history.length) {
    throw new Error(delta < 0 ? 'No previous history entry.' : 'No forward history entry.');
  }

  const targetUrl = tab.history[nextIndex];
  const page = await fetchValidatedPage(targetUrl, config.navigationTimeoutMs, config.allowLocalSandbox);
  tab.historyIndex = nextIndex;
  tab.url = page.finalUrl;
  tab.title = page.title;
  tab.html = page.html;
  tab.scrollY = 0;
  tab.lastInteraction = delta === 0 ? 'refresh' : delta < 0 ? 'back' : 'forward';
  tab.updatedAt = Date.now();

  return { sessionId: args.sessionId, tabId: tab.tabId, url: tab.url, title: tab.title };
}
