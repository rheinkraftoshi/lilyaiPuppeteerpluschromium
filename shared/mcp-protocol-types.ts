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
  | 'browser_get_session_status'
  | 'browser_snapshot'
  | 'browser_wait_for'
  | 'browser_fill_form'
  | 'browser_hover'
  | 'browser_drag'
  | 'browser_upload_file'
  | 'browser_handle_dialog'
  | 'browser_get_links'
  | 'browser_extract_markdown'
  | 'browser_get_console_logs'
  | 'browser_get_network_log'
  | 'browser_pdf'
  | 'browser_evaluate'
  | 'browser_get_cookies'
  | 'browser_set_cookies'
  | 'browser_clear_cookies'
  | 'browser_get_storage'
  | 'browser_set_storage'
  | 'browser_set_viewport'
  | 'browser_emulate'
  | 'browser_get_metadata'
  | 'browser_search';

export interface McpToolDescriptor {
  name: McpToolName;
  category:
    | 'Navigation'
    | 'Interaction'
    | 'Forms'
    | 'Information'
    | 'Page Content'
    | 'Diagnostics'
    | 'Advanced'
    | 'Tab Management'
    | 'Session Management';
  description: string;
  inputSchema: Record<string, unknown>;
  /** Populated by /api/overview so the workbench can show live gate state. */
  enabled?: boolean;
  gateEnv?: string | null;
}

export interface ServerMetadata {
  name: string;
  version: string;
  protocolVersion: string;
}

export interface ChromiumStatusSnapshot {
  state: 'idle' | 'starting' | 'running' | 'failed';
  version: string | null;
  launches: number;
  lastError: string | null;
}

export interface ServerLimitsSnapshot {
  maxTabsPerSession: number;
  sessionIdleTimeoutMs: number;
  navigationTimeoutMs: number;
  maxConcurrentTasks: number;
  maxSessions: number;
  taskQueueTimeoutMs: number;
  logBufferSize: number;
  allowLocalSandbox: boolean;
  allowUploads: boolean;
  maxUploadBytes: number;
  allowEvaluate: boolean;
  allowCookieAccess: boolean;
  chromiumMaxRssMb: number;
  allowedOrigins: string[];
  defaultLocale: string | null;
  blockHeavyResources: boolean;
  allowPopupsAsTabs: boolean;
  blockWebSockets: boolean;
  searchProvider: 'searxng' | 'duckduckgo';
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
  /** Total resident memory of Chromium and its child processes (null until measured). */
  chromiumRssMb: number | null;
  chromium: ChromiumStatusSnapshot;
  workerStatus: 'healthy' | 'degraded';
}

export interface ToolExecutionResult {
  ok: boolean;
  tool: McpToolName;
  sessionId?: string;
  tabId?: string;
  data?: Record<string, unknown>;
  screenshotDataUri?: string;
  /** Non-image binary output (for example a PDF) as a data URI. */
  attachmentDataUri?: string;
  attachmentName?: string;
  error?: string;
  durationMs: number;
}
