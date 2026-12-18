import {
  BrowserSessionSummary,
  GatewayMetricsSnapshot,
  McpToolDescriptor,
  McpToolName,
  ToolExecutionResult,
} from '../shared/mcp-protocol-types';

export interface OverviewResponse {
  metrics: GatewayMetricsSnapshot;
  sessions: BrowserSessionSummary[];
  tools: McpToolDescriptor[];
  sandboxUrls: string[];
  authRequired: boolean;
  limits: {
    maxTabsPerSession: number;
    sessionIdleTimeoutMs: number;
    navigationTimeoutMs: number;
    maxConcurrentTasks: number;
    maxSessions: number;
  };
}

export async function fetchOverview(): Promise<OverviewResponse> {
  const res = await fetch('/api/overview');
  if (!res.ok) {
    throw new Error(`Failed to fetch overview (${res.status})`);
  }
  return res.json();
}

export async function executeWorkerTool(
  tool: McpToolName,
  args: Record<string, unknown>,
  apiKey?: string,
): Promise<ToolExecutionResult> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (apiKey?.trim()) {
    headers['x-api-key'] = apiKey.trim();
  }
  const res = await fetch('/api/tools/execute', {
    method: 'POST',
    headers,
    body: JSON.stringify({ tool, arguments: args }),
  });
  return res.json();
}

export async function sendMcpRpc(
  method: string,
  params: Record<string, unknown>,
  apiKey?: string,
): Promise<unknown> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (apiKey?.trim()) {
    headers['x-api-key'] = apiKey.trim();
  }
  const res = await fetch('/mcp', {
    method: 'POST',
    headers,
    body: JSON.stringify({ jsonrpc: '2.0', id: Date.now(), method, params }),
  });
  return res.json();
}
