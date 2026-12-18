import { ShieldCheck } from 'lucide-react';
import { McpToolName } from '../shared/mcp-protocol-types';
import { getToolDocumentation } from '../shared/tool-docs-registry';

interface ToolDescriptionPageProps {
  toolName: McpToolName;
}

export function ToolDescriptionPage({ toolName }: ToolDescriptionPageProps) {
  const doc = getToolDocumentation(toolName);

  if (!doc) {
    return (
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-6 text-sm text-slate-300">
        Tool documentation unavailable for {toolName}.
      </section>
    );
  }

  return (
    <article className="mx-auto flex max-w-4xl flex-col gap-6">
      <section className="rounded-xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="border-b border-slate-800 pb-5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span>{doc.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono text-sky-400">{doc.name}</span>
          </div>
          <h1 className="mt-1.5 text-xl font-bold tracking-tight text-slate-50 sm:text-2xl">
            {doc.title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">{doc.summary}</p>
        </div>

        <div className="mt-6">
          <h2 className="text-sm font-semibold text-slate-100">Parameters</h2>
          {doc.parameters.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">This tool accepts no parameters.</p>
          ) : (
            <div className="mt-3 divide-y divide-slate-800/80 border-y border-slate-800">
              {doc.parameters.map((param) => (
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
                  <p className="text-xs leading-relaxed text-slate-300 sm:col-span-7">
                    {param.description}
                  </p>
                </div>
              ))}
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
