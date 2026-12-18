import { Plus, Trash2, X } from 'lucide-react';
import { BrowserSessionSummary } from '../shared/mcp-protocol-types';

interface SessionSidebarProps {
  sessions: BrowserSessionSummary[];
  selectedSessionId: string;
  selectedTabId: string;
  maxTabsPerSession: number;
  sandboxUrls: string[];
  busy: boolean;
  onSelectSession: (sessionId: string, activeTabId: string) => void;
  onSelectTab: (tabId: string) => void;
  onCreateSession: () => void;
  onCloseSession: (sessionId: string) => void;
  onNewTab: (sessionId: string) => void;
  onCloseTab: (sessionId: string, tabId: string) => void;
  onQuickNavigate: (url: string) => void;
}

export function SessionSidebar({
  sessions,
  selectedSessionId,
  selectedTabId,
  maxTabsPerSession,
  sandboxUrls,
  busy,
  onSelectSession,
  onSelectTab,
  onCreateSession,
  onCloseSession,
  onNewTab,
  onCloseTab,
  onQuickNavigate,
}: SessionSidebarProps) {
  const activeSession = sessions.find((s) => s.sessionId === selectedSessionId);

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-slate-100">Chromium Contexts</h2>
          <p className="mt-0.5 text-xs text-slate-400">
            {sessions.length === 0
              ? 'Launch an isolated Chromium context to begin.'
              : `${sessions.length} active · max ${maxTabsPerSession} tabs per context`}
          </p>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={onCreateSession}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-100 transition-colors hover:bg-slate-700 disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" />
          Add Context
        </button>
      </div>

      {sessions.length > 0 && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-800 pt-4">
          {sessions.map((s) => {
            const isSelected = s.sessionId === selectedSessionId;
            return (
              <div
                key={s.sessionId}
                className={`inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 transition-colors ${
                  isSelected
                    ? 'border-sky-500/60 bg-sky-500/10 text-sky-200'
                    : 'border-slate-800 bg-slate-950 text-slate-300 hover:border-slate-700'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectSession(s.sessionId, s.activeTabId)}
                  className="font-mono text-xs font-medium whitespace-nowrap"
                >
                  {s.sessionId}
                </button>
                <span className="font-mono text-[11px] tabular-nums text-slate-400">
                  {s.tabs.length}/{maxTabsPerSession}
                </span>
                <button
                  type="button"
                  aria-label={`Close ${s.sessionId}`}
                  onClick={() => onCloseSession(s.sessionId)}
                  className="rounded p-0.5 text-slate-400 transition-colors hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {activeSession && (
        <div className="mt-4 border-t border-slate-800 pt-4">
          <div className="mb-2.5 flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">Open Pages</span>
            <button
              type="button"
              disabled={busy || activeSession.tabs.length >= maxTabsPerSession}
              onClick={() => onNewTab(activeSession.sessionId)}
              className="inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap text-sky-400 transition-colors hover:text-sky-300 disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              New Tab
            </button>
          </div>
          <div className="divide-y divide-slate-800/80 border-y border-slate-800">
            {activeSession.tabs.map((tab) => {
              const isTabActive = tab.tabId === selectedTabId;
              return (
                <div
                  key={tab.tabId}
                  className={`flex items-center justify-between gap-3 px-2 py-2.5 transition-colors ${
                    isTabActive ? 'bg-slate-800/50' : 'hover:bg-slate-800/30'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectTab(tab.tabId)}
                    className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
                  >
                    <span className={`truncate text-xs font-medium ${isTabActive ? 'text-sky-300' : 'text-slate-200'}`}>
                      {tab.title}
                    </span>
                    <span className="truncate font-mono text-[11px] text-slate-400">{tab.url}</span>
                  </button>
                  {activeSession.tabs.length > 1 && (
                    <button
                      type="button"
                      aria-label={`Close tab ${tab.tabId}`}
                      onClick={() => onCloseTab(activeSession.sessionId, tab.tabId)}
                      className="rounded p-1 text-slate-400 transition-colors hover:text-rose-400"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-slate-800 pt-3 text-xs">
        <span className="text-slate-400">Local targets:</span>
        {sandboxUrls.map((url) => (
          <button
            key={url}
            type="button"
            disabled={busy || !activeSession}
            onClick={() => onQuickNavigate(url)}
            className="font-mono text-xs text-sky-400 underline-offset-4 transition-colors hover:text-sky-300 hover:underline disabled:opacity-40"
          >
            {url}
          </button>
        ))}
      </div>
    </section>
  );
}
