import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { McpToolDescriptor, McpToolName } from '../shared/mcp-protocol-types';
import { getToolDocumentation } from '../shared/tool-docs-registry';

interface ToolDescriptionPageProps {
  toolName: McpToolName;
  toolMeta?: McpToolDescriptor;
}

function summarizeConstraints(schema: Record<string, unknown> | undefined): string[] {
  if (!schema) return [];
  const items: string[] = [];
  if (Array.isArray(schema.enum)) items.push(`enum: ${schema.enum.map(String).join(' | ')}`);
  if (schema.default !== undefined) items.push(`default: ${String(schema.default)}`);
  if (typeof schema.minLength === 'number') items.push(`minLen: ${schema.minLength}`);
  if (typeof schema.maxLength === 'number') items.push(`maxLen: ${schema.maxLength}`);
  if (typeof schema.minimum === 'number') items.push(`min: ${schema.minimum}`);
  if (typeof schema.maximum === 'number') items.push(`max: ${schema.maximum}`);
  if (typeof schema.minItems === 'number') items.push(`minItems: ${schema.minItems}`);
  if (typeof schema.maxItems === 'number') items.push(`maxItems: ${schema.maxItems}`);
  if (typeof schema.pattern === 'string') items.push(`pattern: ${schema.pattern}`);
  return items;
}

export function ToolDescriptionPage({ toolName, toolMeta }: ToolDescriptionPageProps) {
  const doc = getToolDocumentation(toolName);

  if (!doc) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-300">
        Tool documentation unavailable for {toolName}.
      </section>
    );
  }

  const schemaProps =
    toolMeta?.inputSchema?.properties && typeof toolMeta.inputSchema.properties === 'object'
      ? (toolMeta.inputSchema.properties as Record<string, Record<string, unknown>>)
      : undefined;
  const isDisabled = toolMeta?.enabled === false;
  const gateEnv = toolMeta?.gateEnv ?? null;

  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="border-b border-slate-800 pb-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{doc.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-sky-400">{doc.name}</span>
            {gateEnv && (
              <>
                <span aria-hidden="true">·</span>
                <span className={`font-mono ${isDisabled ? 'text-amber-300' : 'text-emerald-400'}`}>
                  {isDisabled ? `disabled (${gateEnv}=false)` : `enabled (${gateEnv}=true)`}
                </span>
              </>
            )}
          </div>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-50 sm:text-2xl">
            {doc.title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">{doc.summary}</p>
        </div>

        {isDisabled && gateEnv && (
          <div className="mt-5 flex items-start gap-2.5 rounded-lg border border-amber-700/50 bg-amber-950/30 p-3.5 text-xs text-amber-200">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>
              This tool is currently disabled on the server, hidden from MCP <code className="font-mono">tools/list</code>, and refused on execution. Set{' '}
              <code className="font-mono text-amber-100">{gateEnv}=true</code> to enable it.
            </span>
          </div>
        )}

        <div className="mt-6">
          <h2 className="text-sm font-semibold text-slate-100">Parameters</h2>
          {doc.parameters.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">This tool accepts no parameters.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-800/80 border-y border-slate-800">
              {doc.parameters.map((param) => {
                const constraints = summarizeConstraints(schemaProps?.[param.name]);
                return (
                  <div
                    key={param.name}
                    className="flex flex-col gap-1.5 py-3 sm:grid sm:grid-cols-12 sm:items-baseline sm:gap-4"
                  >
                    <div className="flex flex-wrap items-baseline gap-2 sm:col-span-5">
                      <span className="font-mono text-xs font-medium text-sky-300">{param.name}</span>
                      <span aria-hidden="true" className="text-xs text-slate-600">·</span>
                      <span className="font-mono text-[11px] text-slate-400">{param.type}</span>
                      <span aria-hidden="true" className="text-xs text-slate-600">·</span>
                      <span className="text-[11px] text-slate-400">
                        {param.required ? 'Required' : 'Optional'}
                      </span>
                    </div>
                    <div className="flex flex-col gap-1 sm:col-span-7">
                      <p className="text-xs leading-relaxed text-slate-300">{param.description}</p>
                      {constraints.length > 0 && (
                        <p className="font-mono text-[11px] text-slate-400">
                          {constraints.join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="mt-6">
          <h2 className="text-sm font-semibold text-slate-100">Structured Output Fields</h2>
          <div className="mt-3 divide-y divide-slate-800/80 border-y border-slate-800">
            {doc.returns.map((ret) => (
              <div
                key={ret.field}
                className="flex flex-col gap-1.5 py-3 sm:grid sm:grid-cols-12 sm:items-baseline sm:gap-4"
              >
                <div className="flex flex-wrap items-baseline gap-2 sm:col-span-5">
                  <span className="font-mono text-xs font-medium text-emerald-300">{ret.field}</span>
                  <span aria-hidden="true" className="text-xs text-slate-600">·</span>
                  <span className="font-mono text-[11px] text-slate-400">{ret.type}</span>
                </div>
                <p className="text-xs leading-relaxed text-slate-300 sm:col-span-7">{ret.description}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="mt-6">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            <h2>Safeguards &amp; Behavior</h2>
          </div>
          <ul className="mt-2.5 list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-300">
            {doc.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      </section>
    </article>
  );
}
