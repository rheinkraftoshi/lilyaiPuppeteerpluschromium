export type McpToolName =
  | 'browser_navigate'
  | 'browser_back'
  | 'browser_forward'
  | 'browser_refresh'
  | 'browser_click'
  | 'browser_type'
  | 'browser_scroll'
  | 'browser_select'
  | 'browser_press_key'
  | 'browser_get_text'
  | 'browser_get_dom'
  | 'browser_get_url'
  | 'browser_screenshot'
  | 'browser_new_tab'
  | 'browser_close_tab'
  | 'browser_list_tabs'
  | 'browser_create_session'
  | 'browser_close_session'
  | 'browser_get_session_status';

export interface McpToolDescriptor {
  name: McpToolName;
  category: 'Navigation' | 'Interaction' | 'Information' | 'Tab Management' | 'Session Management';
  description: string;
  inputSchema: Record<string, unknown>;
}

export interface JsonRpcRequest {
  jsonrpc: '2.0';
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
    data?: unknown;
  };
}

export interface BrowserTabState {
  tabId: string;
  url: string;
  title: string;
  html: string;
  history: string[];
  historyIndex: number;
  scrollY: number;
  inputValues: Record<string, string>;
  selectedValues: Record<string, string>;
  lastInteraction: string | null;
  updatedAt: number;
}

export interface BrowserSessionSummary {
  sessionId: string;
  createdAt: number;
  lastActivityAt: number;
  activeTabId: string;
  tabs: Array<{
    tabId: string;
    url: string;
    title: string;
    scrollY: number;
    updatedAt: number;
  }>;
}

export interface GatewayMetricsSnapshot {
  uptimeSeconds: number;
  totalRequests: number;
  toolCallsTotal: number;
  toolCallsFailed: number;
  authFailures: number;
  ssrfBlockedCount: number;
  activeSessions: number;
  activeTabs: number;
  activeTasks: number;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  workerStatus: 'healthy' | 'degraded';
}

export interface ToolExecutionResult {
  ok: boolean;
  tool: McpToolName;
  sessionId?: string;
  tabId?: string;
  data?: Record<string, unknown>;
  screenshotDataUri?: string;
  error?: string;
  durationMs: number;
}
