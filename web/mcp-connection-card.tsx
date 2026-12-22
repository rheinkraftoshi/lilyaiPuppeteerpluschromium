import { Check, Copy, Link2 } from 'lucide-react';
import { useState } from 'react';

import { ServerMetadata } from '../shared/mcp-protocol-types';

interface McpConnectionCardProps {
  authRequired: boolean;
  server?: ServerMetadata;
  enabledToolsCount?: number;
  totalToolsCount?: number;
  corsMode?: 'wildcard' | 'restricted';
}

export function McpConnectionCard({
  authRequired,
  server,
  enabledToolsCount,
  totalToolsCount,
  corsMode,
}: McpConnectionCardProps) {
  const [copiedField, setCopiedField] = useState<'url' | 'config' | null>(null);
  const mcpUrl = typeof window !== 'undefined' ? `${window.location.origin}/mcp` : 'http://localhost:3000/mcp';
  const serverKey = server?.name ?? 'lilyai-puppeteer-chromium-mcp';
  const protocolVersion = server?.protocolVersion ?? '2025-03-26';

  const sampleConfig = JSON.stringify(
    {
      mcpServers: {
        [serverKey]: {
          transport: 'streamable-http',
          url: mcpUrl,
          headers: {
            Authorization: 'Bearer <YOUR_LILY_API_KEY>',
          },
        },
      },
    },
    null,
    2,
  );

  const copyText = async (value: string, field: 'url' | 'config') => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 1500);
    } catch {
      // Clipboard unavailable in insecure context
    }
  };

  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <Link2 className="h-3.5 w-3.5 text-sky-400" />
            <span>Streamable HTTP · MCP {protocolVersion}</span>
            {server?.version && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-mono">v{server.version}</span>
              </>
            )}
          </div>
          <h2 className="mt-1 text-sm font-semibold text-slate-100">Remote MCP Connection</h2>
        </div>
        <div className="flex flex-col items-end gap-0.5 text-right text-xs text-slate-400 tabular-nums">
          <span>{authRequired ? 'Bearer / x-api-key required' : 'Open local mode'}</span>
          {(enabledToolsCount !== undefined || corsMode) && (
            <span className="font-mono text-[11px] text-slate-500">
              {enabledToolsCount !== undefined && totalToolsCount !== undefined
                ? `${enabledToolsCount}/${totalToolsCount} tools`
                : null}
              {enabledToolsCount !== undefined && corsMode ? ' · ' : null}
              {corsMode ? `CORS ${corsMode}` : null}
            </span>
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950 px-3 py-2.5">
          <code className="min-w-0 flex-1 truncate font-mono text-xs text-sky-300">{mcpUrl}</code>
          <button
            type="button"
            onClick={() => copyText(mcpUrl, 'url')}
            className="inline-flex shrink-0 items-center gap-1.5 rounded border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-medium text-slate-200 transition-colors hover:bg-slate-700"
          >
            {copiedField === 'url' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
            {copiedField === 'url' ? 'Copied' : 'Copy URL'}
          </button>
        </div>

        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-300">Client Configuration</span>
            <button
              type="button"
              onClick={() => copyText(sampleConfig, 'config')}
              className="inline-flex items-center gap-1 text-xs text-sky-400 transition-colors hover:text-sky-300"
            >
              {copiedField === 'config' ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
              {copiedField === 'config' ? 'Copied JSON' : 'Copy JSON'}
            </button>
          </div>
          <pre className="overflow-x-auto rounded-lg border border-slate-800 bg-slate-950 p-3 font-mono text-[11px] leading-relaxed text-slate-200">
            {sampleConfig}
          </pre>
        </div>
      </div>
    </section>
  );
}
