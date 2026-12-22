import {
  BrowserSessionSummary,
  ChromiumStatusSnapshot,
  GatewayMetricsSnapshot,
  McpToolDescriptor,
  McpToolName,
  ServerLimitsSnapshot,
  ServerMetadata,
  ToolExecutionResult,
} from '../shared/mcp-protocol-types';

export interface OverviewResponse {
  server: ServerMetadata;
  metrics: GatewayMetricsSnapshot;
  chromium: ChromiumStatusSnapshot;
  chromiumRssMb: number | null;
  sessions: BrowserSessionSummary[];
  tools: McpToolDescriptor[];
  enabledToolsCount: number;
  totalToolsCount: number;
  sandboxUrls: string[];
  authRequired: boolean;
  corsMode: 'wildcard' | 'restricted';
  mcpEndpointPath: string;
  limits: ServerLimitsSnapshot;
}

export interface HealthResponse {
  status: string;
  service: string;
  version: string;
  protocolVersion: string;
  worker: string;
  chromium: ChromiumStatusSnapshot;
  chromiumRssMb: number | null;
  uptimeSeconds: number;
  authMode: 'api-key-enforced' | 'open-local';
  corsMode: 'wildcard' | 'restricted';
  enabledToolsCount: number;
  totalToolsCount: number;
  mcpEndpoint: string;
  limits: ServerLimitsSnapshot;
}

export async function fetchOverview(): Promise<OverviewResponse> {
  const res = await fetch('/api/overview');
  if (!res.ok) {
    throw new Error(`Failed to fetch overview (${res.status})`);
  }
  return res.json();
}

export async function fetchHealth(): Promise<HealthResponse> {
  const res = await fetch('/health');
  if (!res.ok) {
    throw new Error(`Failed to fetch health (${res.status})`);
  }
  return res.json();
}

export async function fetchMcpMetadata(apiKey?: string): Promise<Record<string, unknown>> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey?.trim()) {
    headers['x-api-key'] = apiKey.trim();
  }
  const res = await fetch('/mcp', { headers });
  if (!res.ok) {
    throw new Error(`GET /mcp returned HTTP ${res.status}`);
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
