import crypto from 'node:crypto';
import type { BrowserContext, Page } from 'puppeteer-core';
import { BrowserSessionSummary } from '../shared/mcp-protocol-types.js';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { ChromiumManager } from './chromium-manager.js';
import { attachTabEvents, TabEvents } from './page-events.js';
import { gotoValidated } from './page-navigation.js';
import { PageGuard, installRequestGuard } from './request-guard.js';
import { fromPublicSandboxUrl } from './sandbox-pages.js';
import { removeUploadDir } from './upload-storage.js';

export interface InternalTab {
  tabId: string;
  page: Page;
  guard: PageGuard;
  /** Console, network and dialog state for this tab. */
  events: TabEvents;
  /** Cached so session summaries stay synchronous; refreshed after every tool action. */
  title: string;
  scrollY: number;
  lastInteraction: string | null;
  lastOpenedTabId: string | null;
  updatedAt: number;
}

export interface InternalSession {
  sessionId: string;
  createdAt: number;
  lastActivityAt: number;
  activeTabId: string;
  /** One incognito browser context per session: cookies and storage are never shared. */
  context: BrowserContext;
  tabs: Map<string, InternalTab>;
}

export interface SessionStoreCallbacks {
  onSubresourceBlocked?: () => void;
}

export function currentTabUrl(tab: InternalTab): string {
  return fromPublicSandboxUrl(tab.page.url());
}

export async function refreshTab(tab: InternalTab, interaction?: string): Promise<void> {
  // A pending JavaScript dialog freezes page scripts: reading title/scroll would hang until it closes.
  if (tab.events.hasPendingDialog) {
    if (interaction) tab.lastInteraction = interaction;
    tab.updatedAt = Date.now();
    return;
  }
  try {
    tab.title = await tab.page.title();
    tab.scrollY = Math.round(await tab.page.evaluate(() => window.scrollY));
  } catch {
    // Page may be mid-navigation or closed; keep the previous cached values.
  }
  if (interaction) tab.lastInteraction = interaction;
  tab.updatedAt = Date.now();
}

export class SessionStore {
  private readonly sessions = new Map<string, InternalSession>();
  private readonly waitQueue: Array<() => void> = [];
  private activeTasks = 0;

  constructor(
    private readonly config: RuntimeConfig,
    public readonly chromium: ChromiumManager,
    private readonly callbacks: SessionStoreCallbacks = {},
  ) {
    // If Chromium dies, every browser context died with it: drop the sessions so callers get a
    // clear "not found" error and can create a new one (Chromium relaunches on demand).
    chromium.onDisconnected(() => this.invalidateAll());
  }

  async createSession(initialUrl?: string): Promise<InternalSession> {
    this.cleanupExpiredSessions();
    if (this.sessions.size >= this.config.maxSessions) {
      throw new Error(`Maximum concurrent sessions (${this.config.maxSessions}) reached.`);
    }
    await this.enforceMemoryLimit();

    const browser = await this.chromium.getBrowser();
    const context = await browser.createBrowserContext();
    const now = Date.now();
    const session: InternalSession = {
      sessionId: `sess_${crypto.randomUUID().slice(0, 8)}`,
      createdAt: now,
      lastActivityAt: now,
      activeTabId: '',
      context,
      tabs: new Map(),
    };

    try {
      const tab = await this.openTab(session, initialUrl);
      session.activeTabId = tab.tabId;
    } catch (err) {
      await context.close().catch(() => undefined);
      throw err;
    }

    this.sessions.set(session.sessionId, session);
    return session;
  }

  /** Opens a tab in the session. Without a URL it shows the built-in sandbox welcome page. */
  async openTab(session: InternalSession, url?: string): Promise<InternalTab> {
    const page = await session.context.newPage();
    let tab: InternalTab | undefined;
    try {
      page.setDefaultTimeout(this.config.navigationTimeoutMs);
      page.setDefaultNavigationTimeout(this.config.navigationTimeoutMs);
      const guard = await installRequestGuard(page, {
        allowLocalSandbox: this.config.allowLocalSandbox,
        blockHeavyResources: this.config.blockHeavyResources,
        blockWebSockets: this.config.blockWebSockets,
        allowPopupsAsTabs: this.config.allowPopupsAsTabs,
        onSubresourceBlocked: this.callbacks.onSubresourceBlocked,
        onPopupUrl: (popupUrl) => {
          if (!tab || session.tabs.size >= this.config.maxTabsPerSession) return;
          void this.openTab(session, popupUrl)
            .then((opened) => {
              if (tab) tab.lastOpenedTabId = opened.tabId;
            })
            .catch(() => undefined);
        },
      });

      const events = attachTabEvents(page, this.config.logBufferSize);
      tab = {
        tabId: `tab_${crypto.randomUUID().slice(0, 6)}`,
        page,
        guard,
        events,
        title: '',
        scrollY: 0,
        lastInteraction: null,
        lastOpenedTabId: null,
        updatedAt: Date.now(),
      };

      const target = url ?? (this.config.allowLocalSandbox ? 'sandbox://welcome' : undefined);
      if (target) await gotoValidated(tab, target, this.config);
      await refreshTab(tab, target ? `navigate:${target}` : undefined);

      session.tabs.set(tab.tabId, tab);
      session.activeTabId = tab.tabId;
      return tab;
    } catch (err) {
      tab?.events.dispose();
      await page.close().catch(() => undefined);
      throw err;
    }
  }

  getSession(sessionId: string): InternalSession {
    this.cleanupExpiredSessions();
    const session = this.sessions.get(sessionId);
    if (!session) {
      throw new Error(`Session "${sessionId}" not found or expired.`);
    }
    session.lastActivityAt = Date.now();
    return session;
  }

  async closeSession(sessionId: string): Promise<boolean> {
    const session = this.sessions.get(sessionId);
    if (!session) return false;
    this.sessions.delete(sessionId);
    await this.disposeSession(session);
    return true;
  }

  getTab(sessionId: string, tabId?: string): { session: InternalSession; tab: InternalTab } {
    const session = this.getSession(sessionId);
    const resolvedId = tabId ?? session.activeTabId;
    const tab = session.tabs.get(resolvedId);
    if (!tab) {
      throw new Error(`Tab "${resolvedId}" not found in session "${sessionId}".`);
    }
    session.activeTabId = resolvedId;
    return { session, tab };
  }

  summarizeSession(session: InternalSession): BrowserSessionSummary {
    return {
      sessionId: session.sessionId,
      createdAt: session.createdAt,
      lastActivityAt: session.lastActivityAt,
      activeTabId: session.activeTabId,
      tabs: Array.from(session.tabs.values()).map((t) => ({
        tabId: t.tabId,
        url: currentTabUrl(t),
        title: t.title,
        scrollY: t.scrollY,
        updatedAt: t.updatedAt,
      })),
    };
  }

  listSessionSummaries(): BrowserSessionSummary[] {
    this.cleanupExpiredSessions();
    return Array.from(this.sessions.values()).map((s) => this.summarizeSession(s));
  }

  cleanupExpiredSessions(): number {
    const now = Date.now();
    let removed = 0;
    for (const [id, session] of this.sessions.entries()) {
      if (now - session.lastActivityAt > this.config.sessionIdleTimeoutMs) {
        this.sessions.delete(id);
        void this.disposeSession(session);
        removed += 1;
      }
    }
    return removed;
  }

  private invalidateAll(): void {
    for (const session of this.sessions.values()) {
      this.disposeTabEvents(session);
      void removeUploadDir(session.sessionId);
    }
    this.sessions.clear();
  }

  private disposeTabEvents(session: InternalSession): void {
    for (const tab of session.tabs.values()) tab.events.dispose();
  }

  private async disposeSession(session: InternalSession): Promise<void> {
    this.disposeTabEvents(session);
    await session.context.close().catch(() => undefined);
    await removeUploadDir(session.sessionId);
  }

  /** Memory safeguard: refuse new sessions while Chromium is over budget; recycle it when idle. */
  private async enforceMemoryLimit(): Promise<void> {
    const limit = this.config.chromiumMaxRssMb;
    if (limit <= 0) return;
    const rss = await this.chromium.measureRssMb();
    if (rss === null || rss <= limit) return;

    if (this.sessions.size === 0) {
      await this.chromium.close(); // relaunched lazily by the next getBrowser()
      return;
    }
    throw new Error(
      `Chromium memory (${rss} MB) is above the configured limit (${limit} MB). Close a session and retry.`,
    );
  }

  async shutdown(): Promise<void> {
    const sessions = Array.from(this.sessions.values());
    this.sessions.clear();
    await Promise.all(sessions.map((s) => this.disposeSession(s)));
    await this.chromium.close();
  }

  async acquireTaskSlot(queueTimeoutMs = 15_000): Promise<void> {
    if (this.activeTasks < this.config.maxConcurrentTasks) {
      this.activeTasks += 1;
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        const idx = this.waitQueue.indexOf(grant);
        if (idx >= 0) this.waitQueue.splice(idx, 1);
        reject(new Error(`Task queue timed out after ${queueTimeoutMs}ms waiting for an execution slot.`));
      }, queueTimeoutMs);

      const grant = () => {
        clearTimeout(timer);
        this.activeTasks += 1;
        resolve();
      };

      this.waitQueue.push(grant);
    });
  }

  releaseTaskSlot(): void {
    this.activeTasks = Math.max(0, this.activeTasks - 1);
    const next = this.waitQueue.shift();
    if (next) next();
  }

  getStats(): { activeSessions: number; activeTabs: number; activeTasks: number } {
    this.cleanupExpiredSessions();
    let activeTabs = 0;
    for (const s of this.sessions.values()) {
      activeTabs += s.tabs.size;
    }
    return { activeSessions: this.sessions.size, activeTabs, activeTasks: this.activeTasks };
  }
}
