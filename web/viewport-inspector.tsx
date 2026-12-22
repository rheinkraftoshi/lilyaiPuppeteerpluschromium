import { AlertCircle, ArrowLeft, ArrowRight, Camera, Download, FileText, Globe, Monitor, RotateCw } from 'lucide-react';
import { FormEvent, useEffect, useState } from 'react';

interface ViewportInspectorProps {
  currentUrl: string;
  currentTitle: string;
  screenshotDataUri: string | null;
  attachmentDataUri?: string | null;
  attachmentName?: string | null;
  chromiumUnavailable?: boolean;
  lastResult: unknown;
  lastError: string | null;
  hasActiveSession: boolean;
  busy: boolean;
  onNavigateUrl: (url: string) => void;
  onBack: () => void;
  onForward: () => void;
  onRefresh: () => void;
  onCaptureScreenshot: () => void;
}

export function ViewportInspector({
  currentUrl,
  currentTitle,
  screenshotDataUri,
  attachmentDataUri,
  attachmentName,
  chromiumUnavailable,
  lastResult,
  lastError,
  hasActiveSession,
  busy,
  onNavigateUrl,
  onBack,
  onForward,
  onRefresh,
  onCaptureScreenshot,
}: ViewportInspectorProps) {
  const safePdfUri =
    attachmentDataUri && attachmentDataUri.startsWith('data:application/pdf;base64,')
      ? attachmentDataUri
      : null;
  const [addressInput, setAddressInput] = useState(currentUrl || 'sandbox://welcome');

  useEffect(() => {
    if (currentUrl) setAddressInput(currentUrl);
  }, [currentUrl]);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!hasActiveSession || !addressInput.trim()) return;
    onNavigateUrl(addressInput.trim());
  };

  return (
    <section className="flex flex-col gap-4 rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-100">Chromium Viewport</h2>
          <p className="mt-0.5 truncate text-xs text-slate-400">
            {currentTitle || 'Puppeteer CDP headless browser context'}
          </p>
        </div>
        <button
          type="button"
          disabled={busy || !hasActiveSession}
          onClick={onCaptureScreenshot}
          className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-medium whitespace-nowrap text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-40"
        >
          <Camera className="h-3.5 w-3.5 text-sky-400" />
          Capture Snapshot
        </button>
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 border-y border-slate-800 py-3">
        <button
          type="button"
          aria-label="Navigate back"
          disabled={busy || !hasActiveSession}
          onClick={onBack}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Navigate forward"
          disabled={busy || !hasActiveSession}
          onClick={onForward}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-40"
        >
          <ArrowRight className="h-4 w-4" />
        </button>
        <button
          type="button"
          aria-label="Refresh page"
          disabled={busy || !hasActiveSession}
          onClick={onRefresh}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-300 transition-colors hover:bg-slate-800 disabled:opacity-40"
        >
          <RotateCw className="h-4 w-4" />
        </button>
        <div className="relative flex-1">
          <Globe className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
          <input
            type="text"
            value={addressInput}
            onChange={(e) => setAddressInput(e.target.value)}
            disabled={!hasActiveSession}
            placeholder="https://example.com or sandbox://welcome"
            aria-label="Browser address bar"
            className="h-9 w-full rounded-lg border border-slate-800 bg-slate-950 pr-3 pl-8 font-mono text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none disabled:opacity-40"
          />
        </div>
        <button
          type="submit"
          disabled={busy || !hasActiveSession}
          className="h-9 shrink-0 rounded-lg bg-sky-600 px-4 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-sky-500 disabled:opacity-40"
        >
          Go
        </button>
      </form>

      <div className="overflow-hidden rounded-lg border border-slate-800 bg-slate-950">
        {screenshotDataUri ? (
          <img
            src={screenshotDataUri}
            alt="Chromium browser viewport snapshot"
            referrerPolicy="no-referrer"
            className="w-full object-contain"
          />
        ) : (
          <div className="flex h-56 flex-col items-center justify-center gap-2 px-6 text-center text-xs text-slate-400">
            <Monitor className="h-5 w-5 text-slate-500" />
            <span>
              {chromiumUnavailable
                ? 'Chromium binary is not installed in this environment. Live viewport captures are unavailable.'
                : 'Launch or select a Chromium session to inspect the live viewport.'}
            </span>
          </div>
        )}
      </div>

      {safePdfUri && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-950 px-3.5 py-2.5 text-xs">
          <div className="flex min-w-0 items-center gap-2 text-slate-200">
            <FileText className="h-4 w-4 shrink-0 text-sky-400" />
            <span className="truncate font-mono">{attachmentName || 'page.pdf'}</span>
          </div>
          <a
            href={safePdfUri}
            download={attachmentName || 'page.pdf'}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 font-medium text-slate-100 transition-colors hover:bg-slate-700"
          >
            <Download className="h-3.5 w-3.5" />
            Download PDF
          </a>
        </div>
      )}

      {lastError && (
        <div className="flex items-start gap-2.5 rounded-lg border border-rose-800/70 bg-rose-950/40 p-3 text-xs text-rose-200">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
          <span>{lastError}</span>
        </div>
      )}

      <div className="flex flex-col gap-2">
        <span className="text-xs font-medium text-slate-300">MCP Execution Output</span>
        <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-slate-950 p-3.5 font-mono text-xs leading-relaxed text-slate-200">
          {lastResult ? JSON.stringify(lastResult, null, 2) : 'No output yet. Execute a tool or navigate to inspect the response.'}
        </pre>
      </div>
    </section>
  );
}
