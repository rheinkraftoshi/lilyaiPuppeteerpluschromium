import { FlaskConical, Search, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { McpToolDescriptor, McpToolName } from '../shared/mcp-protocol-types';

export type ActivePageView = 'tool-doc' | 'unified-test';

interface ToolMenuDrawerProps {
  open: boolean;
  tools: McpToolDescriptor[];
  activeView: ActivePageView;
  selectedTool: McpToolName;
  onSelectTool: (tool: McpToolName) => void;
  onSelectUnifiedTest: () => void;
  onClose: () => void;
}

const CATEGORIES: McpToolDescriptor['category'][] = [
  'Navigation',
  'Interaction',
  'Forms',
  'Information',
  'Page Content',
  'Diagnostics',
  'Advanced',
  'Tab Management',
  'Session Management',
];

export function ToolMenuDrawer({
  open,
  tools,
  activeView,
  selectedTool,
  onSelectTool,
  onSelectUnifiedTest,
  onClose,
}: ToolMenuDrawerProps) {
  const [query, setQuery] = useState('');

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tools;
    return tools.filter(
      (t) =>
        t.name.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.description.toLowerCase().includes(q),
    );
  }, [tools, query]);

  const enabledCount = useMemo(() => tools.filter((t) => t.enabled !== false).length, [tools]);

  if (!open) return null;

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 top-14 z-30 bg-slate-950/60 backdrop-blur-[1px]"
        aria-hidden="true"
      />
      <aside
        aria-label="Puppeteer and Chromium MCP Tool Menu"
        className="fixed top-14 bottom-0 left-0 z-40 flex w-80 max-w-[85vw] flex-col border-r border-slate-800 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-baseline gap-2">
            <h2 className="text-sm font-semibold text-slate-100">Puppeteer MCP Tools</h2>
            <span className="font-mono text-xs tabular-nums text-slate-400">
              {enabledCount}/{tools.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tool menu"
            className="rounded p-1.5 text-slate-400 transition-colors hover:bg-slate-800 hover:text-slate-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-slate-800 p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${tools.length} MCP tools...`}
              aria-label="Search MCP tools"
              className="w-full rounded-lg border border-slate-800 bg-slate-950 py-2 pr-3 pl-8 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
            />
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-3">
          {filteredTools.length === 0 ? (
            <p className="px-2 py-4 text-xs text-slate-400">No tools match "{query}".</p>
          ) : (
            <div className="flex flex-col gap-5">
              {CATEGORIES.map((category) => {
                const items = filteredTools.filter((t) => t.category === category);
                if (items.length === 0) return null;
                return (
                  <div key={category}>
                    <div className="mb-1.5 px-2 text-xs font-medium text-slate-400">{category}</div>
                    <div className="flex flex-col gap-0.5">
                      {items.map((tool) => {
                        const active = activeView === 'tool-doc' && tool.name === selectedTool;
                        const disabled = tool.enabled === false;
                        return (
                          <button
                            key={tool.name}
                            type="button"
                            onClick={() => {
                              onSelectTool(tool.name);
                              onClose();
                            }}
                            className={`flex w-full flex-col rounded-lg px-2.5 py-2 text-left transition-colors ${
                              active
                                ? 'bg-sky-500/15 text-sky-300'
                                : disabled
                                  ? 'text-slate-500 hover:bg-slate-800/50 hover:text-slate-300'
                                  : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                            }`}
                          >
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="truncate font-mono text-xs font-medium">{tool.name}</span>
                              {disabled && (
                                <span className="shrink-0 font-mono text-[10px] text-amber-400/90">
                                  off
                                </span>
                              )}
                            </div>
                            <span className="mt-0.5 line-clamp-1 text-[11px] text-slate-400">
                              {disabled && tool.gateEnv
                                ? `Disabled · set ${tool.gateEnv}=true`
                                : tool.description}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </nav>

        <div className="border-t border-slate-800 bg-slate-950/60 p-3">
          <button
            type="button"
            onClick={() => {
              onSelectUnifiedTest();
              onClose();
            }}
            className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors ${
              activeView === 'unified-test'
                ? 'bg-sky-600 text-white'
                : 'border border-slate-800 bg-slate-900 text-slate-100 hover:border-slate-700 hover:bg-slate-800'
            }`}
          >
            <FlaskConical className="h-4 w-4 shrink-0" />
            <span>Unified Test</span>
          </button>
        </div>
      </aside>
    </>
  );
}
