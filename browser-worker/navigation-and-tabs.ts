import { RuntimeConfig } from '../shared/runtime-config.js';
import { gotoValidated } from './page-navigation.js';
import { SessionStore, currentTabUrl, refreshTab } from './session-store.js';

export async function handleCreateSession(
  store: SessionStore,
  _config: RuntimeConfig,
  args: { initialUrl?: string },
): Promise<Record<string, unknown>> {
  const session = await store.createSession(args.initialUrl);
  const tab = session.tabs.get(session.activeTabId)!;
  return {
    sessionId: session.sessionId,
    activeTabId: session.activeTabId,
    url: currentTabUrl(tab),
    title: tab.title,
    summary: store.summarizeSession(session),
  };
}

export async function handleCloseSession(
  store: SessionStore,
  args: { sessionId: string },
): Promise<Record<string, unknown>> {
  const closed = await store.closeSession(args.sessionId);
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

  const tab = await store.openTab(session, args.url);
  return {
    sessionId: session.sessionId,
    tabId: tab.tabId,
    url: currentTabUrl(tab),
    title: tab.title,
    tabCount: session.tabs.size,
  };
}

export async function handleCloseTab(
  store: SessionStore,
  args: { sessionId: string; tabId: string },
): Promise<Record<string, unknown>> {
  const session = store.getSession(args.sessionId);
  const tab = session.tabs.get(args.tabId);
  if (!tab) {
    throw new Error(`Tab "${args.tabId}" not found in session "${args.sessionId}".`);
  }
  if (session.tabs.size <= 1) {
    throw new Error('Cannot close the last remaining tab in a session. Close the session instead.');
  }
  session.tabs.delete(args.tabId);
  await tab.page.close().catch(() => undefined);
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
  const { statusCode } = await gotoValidated(tab, args.url, config);
  await refreshTab(tab, `navigate:${args.url}`);
  return { sessionId: args.sessionId, tabId: tab.tabId, url: currentTabUrl(tab), title: tab.title, statusCode };
}

export async function handleHistoryMove(
  store: SessionStore,
  config: RuntimeConfig,
  args: { sessionId: string; tabId?: string },
  delta: -1 | 0 | 1,
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const options = { waitUntil: 'load' as const, timeout: config.navigationTimeoutMs };

  try {
    const response =
      delta < 0 ? await tab.page.goBack(options) : delta > 0 ? await tab.page.goForward(options) : await tab.page.reload(options);
    if (delta !== 0 && response === null) {
      throw new Error(delta < 0 ? 'No previous history entry.' : 'No forward history entry.');
    }
  } catch (err) {
    const blocked = tab.guard.takeBlocked();
    if (blocked) throw new Error(`Navigation blocked: ${blocked}`);
    throw err;
  }

  await refreshTab(tab, delta === 0 ? 'refresh' : delta < 0 ? 'back' : 'forward');
  return { sessionId: args.sessionId, tabId: tab.tabId, url: currentTabUrl(tab), title: tab.title };
}
