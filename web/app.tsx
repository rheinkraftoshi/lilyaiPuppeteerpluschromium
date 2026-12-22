import { useCallback, useEffect, useState } from 'react';
import { McpToolName } from '../shared/mcp-protocol-types';
import { ToolDescriptionPage } from './tool-description-page';
import { ActivePageView, ToolMenuDrawer } from './tool-menu-drawer';
import { TopHeader } from './top-header';
import { UnifiedTestPanel } from './unified-test-panel';
import { executeWorkerTool, fetchOverview, OverviewResponse } from './workbench-api';

export function App() {
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeView, setActiveView] = useState<ActivePageView>('tool-doc');
  const [selectedTool, setSelectedTool] = useState<McpToolName>('browser_navigate');
  const [selectedSessionId, setSelectedSessionId] = useState('');
  const [selectedTabId, setSelectedTabId] = useState('');
  // Keep API key in memory only so it is never persisted in browser storage.
  const [apiKey, setApiKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastResult, setLastResult] = useState<unknown>(null);
  const [screenshotDataUri, setScreenshotDataUri] = useState<string | null>(null);
  const [attachmentDataUri, setAttachmentDataUri] = useState<string | null>(null);
  const [attachmentName, setAttachmentName] = useState<string | null>(null);

  const syncOverview = useCallback(async (preferredSessionId?: string, preferredTabId?: string): Promise<void> => {
    const data = await fetchOverview();
    setOverview(data);
    const targetSession =
      data.sessions.find((s) => s.sessionId === (preferredSessionId ?? selectedSessionId)) ?? data.sessions[0];
    if (targetSession) {
      const nextTab =
        targetSession.tabs.find((t) => t.tabId === (preferredTabId ?? selectedTabId))?.tabId ??
        targetSession.activeTabId;
      setSelectedSessionId(targetSession.sessionId);
      setSelectedTabId(nextTab);
    } else {
      setSelectedSessionId('');
      setSelectedTabId('');
    }
  }, [selectedSessionId, selectedTabId]);

  useEffect(() => {
    syncOverview().catch((err) => setLastError(err instanceof Error ? err.message : 'Failed to load overview'));
  }, [syncOverview]);

  const runTool = useCallback(async (tool: McpToolName, args: Record<string, unknown>) => {
    setBusy(true);
    setLastError(null);
    try {
      const res = await executeWorkerTool(tool, args, apiKey);
      setLastResult(res);
      if (!res.ok) setLastError(res.error ?? 'Tool execution failed');
      if (res.screenshotDataUri) setScreenshotDataUri(res.screenshotDataUri);
      if (res.attachmentDataUri) {
        setAttachmentDataUri(res.attachmentDataUri);
        setAttachmentName(res.attachmentName ?? null);
      }
      await syncOverview(res.sessionId, res.tabId);
      const skipAutoShot =
        !res.ok ||
        overview?.chromium.state === 'failed' ||
        tool === 'browser_close_session' ||
        tool === 'browser_screenshot' ||
        tool === 'browser_pdf' ||
        Boolean(res.attachmentDataUri);
      if (!skipAutoShot && (res.sessionId || selectedSessionId)) {
        const snap = await executeWorkerTool(
          'browser_screenshot',
          { sessionId: res.sessionId ?? selectedSessionId, tabId: res.tabId ?? selectedTabId },
          apiKey,
        );
        if (snap.screenshotDataUri) setScreenshotDataUri(snap.screenshotDataUri);
      }
    } catch (err) {
      setLastError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  }, [apiKey, overview?.chromium.state, selectedSessionId, selectedTabId, syncOverview]);

  const activeSession = overview?.sessions.find((s) => s.sessionId === selectedSessionId);
  const activeTab = activeSession?.tabs.find((t) => t.tabId === selectedTabId);
  const selectedToolMeta = overview?.tools.find((t) => t.name === selectedTool);

  return (
    <div className="flex min-h-screen flex-col bg-slate-950 text-slate-100">
      <TopHeader
        menuOpen={menuOpen}
        metrics={overview?.metrics ?? null}
        chromium={overview?.chromium ?? null}
        chromiumRssMb={overview?.chromiumRssMb ?? null}
        onToggleMenu={() => setMenuOpen((prev) => !prev)}
      />

      <ToolMenuDrawer
        open={menuOpen}
        tools={overview?.tools ?? []}
        activeView={activeView}
        selectedTool={selectedTool}
        onSelectTool={(tool) => {
          setSelectedTool(tool);
          setActiveView('tool-doc');
        }}
        onSelectUnifiedTest={() => setActiveView('unified-test')}
        onClose={() => setMenuOpen(false)}
      />

      <main className="flex-1 p-4 sm:p-6">
        {activeView === 'tool-doc' ? (
          <ToolDescriptionPage toolName={selectedTool} toolMeta={selectedToolMeta} />
        ) : (
          <UnifiedTestPanel
            overview={overview}
            tools={overview?.tools ?? []}
            sessions={overview?.sessions ?? []}
            selectedSessionId={selectedSessionId}
            selectedTabId={selectedTabId}
            maxTabsPerSession={overview?.limits.maxTabsPerSession ?? 3}
            sandboxUrls={overview?.sandboxUrls ?? []}
            apiKey={apiKey}
            authRequired={overview?.authRequired ?? false}
            busy={busy}
            currentUrl={activeTab?.url ?? ''}
            currentTitle={activeTab?.title ?? ''}
            screenshotDataUri={screenshotDataUri}
            attachmentDataUri={attachmentDataUri}
            attachmentName={attachmentName}
            lastResult={lastResult}
            lastError={lastError}
            onChangeApiKey={setApiKey}
            onSelectSession={(sid, tid) => {
              setSelectedSessionId(sid);
              setSelectedTabId(tid);
            }}
            onSelectTab={(tid) => setSelectedTabId(tid)}
            onRunTool={runTool}
            onScreenshotUpdate={setScreenshotDataUri}
            onSyncOverview={() => syncOverview()}
          />
        )}
      </main>
    </div>
  );
}
