import crypto from 'node:crypto';
import { BrowserSessionSummary, BrowserTabState } from '../shared/mcp-protocol-types.js';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { resolveSandboxPage } from './sandbox-pages.js';

export interface InternalSession {
  sessionId: string;
  createdAt: number;
  lastActivityAt: number;
  activeTabId: string;
  tabs: Map<string, BrowserTabState>;
}

export class SessionStore {
  private readonly sessions = new Map<string, InternalSession>();
  private readonly waitQueue: Array<() => void> = [];
  private activeTasks = 0;

  constructor(private readonly config: RuntimeConfig) {}

  createSession(initialPage?: { url: string; title: string; html: string }): InternalSession {
    this.cleanupExpiredSessions();
    if (this.sessions.size >= this.config.maxSessions) {
      throw new Error(`Maximum concurrent sessions (${this.config.maxSessions}) reached.`);
    }

    const sessionId = `sess_${crypto.randomUUID().slice(0, 8)}`;
    const tabId = `tab_${crypto.randomUUID().slice(0, 6)}`;
    const fallback = resolveSandboxPage('sandbox://welcome')!;
    const seed = initialPage ?? fallback;
    const now = Date.now();

    const tab: BrowserTabState = {
      tabId,
      url: seed.url,
      title: seed.title,
      html: seed.html,
      history: [seed.url],
      historyIndex: 0,
      scrollY: 0,
      inputValues: {},
      selectedValues: {},
      lastInteraction: null,
      updatedAt: now,
    };

    const session: InternalSession = {
      sessionId,
      createdAt: now,
      lastActivityAt: now,
      activeTabId: tabId,
      tabs: new Map([[tabId, tab]]),
    };

    this.sessions.set(sessionId, session);
    return session;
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

  closeSession(sessionId: string): boolean {
    return this.sessions.delete(sessionId);
  }

  getTab(sessionId: string, tabId?: string): { session: InternalSession; tab: BrowserTabState } {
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
        url: t.url,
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
        removed += 1;
      }
    }
    return removed;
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
