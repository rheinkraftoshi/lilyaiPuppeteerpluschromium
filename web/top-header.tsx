import { Menu } from 'lucide-react';
import { ChromiumStatusSnapshot, GatewayMetricsSnapshot } from '../shared/mcp-protocol-types';

interface TopHeaderProps {
  menuOpen: boolean;
  metrics: GatewayMetricsSnapshot | null;
  chromium: ChromiumStatusSnapshot | null;
  chromiumRssMb: number | null;
  onToggleMenu: () => void;
}

function formatChromiumLabel(chromium: ChromiumStatusSnapshot, rssMb: number | null): string {
  const stateLabel = chromium.state === 'failed' ? 'unavailable' : chromium.state;
  return rssMb !== null ? `Chromium ${stateLabel} (${rssMb} MB)` : `Chromium ${stateLabel}`;
}

export function TopHeader({ menuOpen, metrics, chromium, chromiumRssMb, onToggleMenu }: TopHeaderProps) {
  const chromiumTone =
    chromium?.state === 'running'
      ? 'text-emerald-400'
      : chromium?.state === 'failed'
        ? 'text-amber-300'
        : 'text-slate-400';

  return (
    <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-slate-800 bg-slate-900 px-3 sm:px-6">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <button
          type="button"
          onClick={onToggleMenu}
          aria-label="Toggle tool menu"
          aria-expanded={menuOpen}
          className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-slate-800 bg-slate-950 text-slate-200 transition-colors hover:border-slate-700 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-sky-500"
        >
          <Menu className="h-5 w-5" />
        </button>
        <span className="truncate text-sm font-bold tracking-tight text-slate-50 sm:text-base">
          Lily Puppeteer &amp; Chromium MCP
        </span>
      </div>

      {metrics && (
        <div className="hidden shrink-0 items-center gap-2 text-xs text-slate-400 md:flex tabular-nums">
          {chromium && (
            <>
              <span className={chromiumTone}>{formatChromiumLabel(chromium, chromiumRssMb)}</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>Sessions {metrics.activeSessions}</span>
          <span aria-hidden="true">·</span>
          <span>Tabs {metrics.activeTabs}</span>
          <span aria-hidden="true">·</span>
          <span>SSRF Blocked {metrics.ssrfBlockedCount}</span>
          <span aria-hidden="true">·</span>
          <span>{metrics.memoryRssMb} MB</span>
        </div>
      )}
    </header>
  );
}
