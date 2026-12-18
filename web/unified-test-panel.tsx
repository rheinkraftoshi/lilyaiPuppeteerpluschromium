import { CheckCircle2, FlaskConical, Play, XCircle } from 'lucide-react';
import { useState } from 'react';
import { BrowserSessionSummary, McpToolDescriptor, McpToolName } from '../shared/mcp-protocol-types';
import { McpConnectionCard } from './mcp-connection-card';
import { SessionSidebar } from './session-sidebar';
import { runUnifiedVerificationSuite, UnifiedTestStepResult } from './unified-test-runner';
import { ViewportInspector } from './viewport-inspector';

interface UnifiedTestPanelProps {
  tools: McpToolDescriptor[];
  sessions: BrowserSessionSummary[];
  selectedSessionId: string;
  selectedTabId: string;
  maxTabsPerSession: number;
  sandboxUrls: string[];
  apiKey: string;
  authRequired: boolean;
  busy: boolean;
  currentUrl: string;
  currentTitle: string;
  screenshotDataUri: string | null;
  lastResult: unknown;
  lastError: string | null;
  onChangeApiKey: (value: string) => void;
  onSelectSession: (sessionId: string, activeTabId: string) => void;
  onSelectTab: (tabId: string) => void;
  onRunTool: (tool: McpToolName, args: Record<string, unknown>) => Promise<void>;
  onScreenshotUpdate: (uri: string) => void;
  onSyncOverview: () => Promise<void>;
}

export function UnifiedTestPanel({
  tools,
  sessions,
  selectedSessionId,
  selectedTabId,
  maxTabsPerSession,
  sandboxUrls,
  apiKey,
  authRequired,
  busy,
  currentUrl,
  currentTitle,
  screenshotDataUri,
  lastResult,
  lastError,
  onChangeApiKey,
  onSelectSession,
  onSelectTab,
  onRunTool,
  onScreenshotUpdate,
  onSyncOverview,
}: UnifiedTestPanelProps) {
  const [suiteSteps, setSuiteSteps] = useState<UnifiedTestStepResult[]>([]);
  const [suiteRunning, setSuiteRunning] = useState(false);

  const handleRunSuite = async () => {
    setSuiteRunning(true);
    setSuiteSteps([]);
    try {
      const outcome = await runUnifiedVerificationSuite(apiKey, (progress) => setSuiteSteps(progress));
      if (outcome.lastScreenshot) onScreenshotUpdate(outcome.lastScreenshot);
      await onSyncOverview();
    } finally {
      setSuiteRunning(false);
    }
  };

  const passedCount = suiteSteps.filter((s) => s.passed).length;

  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <FlaskConical className="h-3.5 w-3.5 text-sky-400" />
              <span>Unified MCP Test Suite</span>
              <span aria-hidden="true">·</span>
              <span>{tools.length} tools covered</span>
            </div>
            <h1 className="mt-1 text-lg font-bold text-slate-50">Unified Puppeteer &amp; Chromium Test</h1>
          </div>

          <button
            type="button"
            disabled={suiteRunning || busy}
            onClick={handleRunSuite}
            className="inline-flex items-center gap-2 rounded-lg bg-sky-600 px-4 py-2 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-sky-500 disabled:opacity-50"
          >
            <Play className="h-3.5 w-3.5" />
            {suiteRunning ? 'Running Suite...' : 'Run Unified Test'}
          </button>
        </div>

        {authRequired && (
          <div className="mt-4 flex flex-col gap-1.5">
            <label htmlFor="unified-api-key" className="text-xs font-medium text-amber-300">
              Gateway API Key
            </label>
            <input
              id="unified-api-key"
              type="password"
              value={apiKey}
              onChange={(e) => onChangeApiKey(e.target.value)}
              placeholder="Bearer / x-api-key"
              className="max-w-md rounded-lg border border-slate-800 bg-slate-950 px-3 py-2 font-mono text-xs text-slate-100 focus:border-sky-500 focus:outline-none"
            />
          </div>
        )}

        {suiteSteps.length === 0 ? (
          <p className="mt-4 text-xs text-slate-400">
            Run the unified test to verify health, MCP Streamable HTTP tools/list, Chromium context creation, page navigation, form input, snapshot capture, SSRF blocking, and cleanup.
          </p>
        ) : (
          <div className="mt-4">
            <div className="mb-2 text-xs font-medium tabular-nums text-slate-300">
              {passedCount}/{suiteSteps.length} checks passed
            </div>
            <div className="divide-y divide-slate-800 border-y border-slate-800">
              {suiteSteps.map((step) => (
                <div key={step.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    {step.passed ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                    ) : (
                      <XCircle className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span className="font-medium text-slate-100">{step.label}</span>
                  </div>
                  <div className="flex items-center gap-3 font-mono text-[11px] tabular-nums text-slate-400">
                    <span>{step.detail}</span>
                    <span>{step.durationMs}ms</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
        <div className="flex flex-col gap-6 lg:col-span-5">
          <SessionSidebar
            sessions={sessions}
            selectedSessionId={selectedSessionId}
            selectedTabId={selectedTabId}
            maxTabsPerSession={maxTabsPerSession}
            sandboxUrls={sandboxUrls}
            busy={busy || suiteRunning}
            onSelectSession={onSelectSession}
            onSelectTab={onSelectTab}
            onCreateSession={() => onRunTool('browser_create_session', { initialUrl: 'sandbox://welcome' })}
            onCloseSession={(sid) => onRunTool('browser_close_session', { sessionId: sid })}
            onNewTab={(sid) => onRunTool('browser_new_tab', { sessionId: sid, url: 'sandbox://form-test' })}
            onCloseTab={(sid, tid) => onRunTool('browser_close_tab', { sessionId: sid, tabId: tid })}
            onQuickNavigate={(url) => onRunTool('browser_navigate', { sessionId: selectedSessionId, tabId: selectedTabId, url })}
          />
          <McpConnectionCard authRequired={authRequired} />
        </div>

        <div className="lg:col-span-7">
          <ViewportInspector
            currentUrl={currentUrl}
            currentTitle={currentTitle}
            screenshotDataUri={screenshotDataUri}
            lastResult={lastResult}
            lastError={lastError}
            hasActiveSession={Boolean(selectedSessionId)}
            busy={busy || suiteRunning}
            onNavigateUrl={(url) => onRunTool('browser_navigate', { sessionId: selectedSessionId, tabId: selectedTabId, url })}
            onBack={() => onRunTool('browser_back', { sessionId: selectedSessionId, tabId: selectedTabId })}
            onForward={() => onRunTool('browser_forward', { sessionId: selectedSessionId, tabId: selectedTabId })}
            onRefresh={() => onRunTool('browser_refresh', { sessionId: selectedSessionId, tabId: selectedTabId })}
            onCaptureScreenshot={() =>
              onRunTool('browser_screenshot', { sessionId: selectedSessionId, tabId: selectedTabId, fullPage: false })
            }
          />
        </div>
      </div>
    </div>
  );
}
