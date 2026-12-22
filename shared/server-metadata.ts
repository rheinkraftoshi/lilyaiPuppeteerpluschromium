import { McpToolName } from './mcp-protocol-types.js';
import { RuntimeConfig } from './runtime-config.js';

export const SERVER_NAME = 'lilyai-puppeteer-chromium-mcp';
export const SERVER_VERSION = '1.2.0';
export const MCP_PROTOCOL_VERSION = '2025-03-26';

export interface ToolGateDefinition {
  flag: 'allowUploads' | 'allowEvaluate' | 'allowCookieAccess';
  env: 'ALLOW_UPLOADS' | 'ALLOW_EVALUATE' | 'ALLOW_COOKIE_ACCESS';
}

/** Single source of truth for optional tools gated by runtime environment variables. */
export const GATED_TOOLS: Partial<Record<McpToolName, ToolGateDefinition>> = {
  browser_upload_file: { flag: 'allowUploads', env: 'ALLOW_UPLOADS' },
  browser_evaluate: { flag: 'allowEvaluate', env: 'ALLOW_EVALUATE' },
  browser_get_cookies: { flag: 'allowCookieAccess', env: 'ALLOW_COOKIE_ACCESS' },
  browser_set_cookies: { flag: 'allowCookieAccess', env: 'ALLOW_COOKIE_ACCESS' },
  browser_clear_cookies: { flag: 'allowCookieAccess', env: 'ALLOW_COOKIE_ACCESS' },
  browser_get_storage: { flag: 'allowCookieAccess', env: 'ALLOW_COOKIE_ACCESS' },
  browser_set_storage: { flag: 'allowCookieAccess', env: 'ALLOW_COOKIE_ACCESS' },
};

export function getToolGate(tool: McpToolName): ToolGateDefinition | null {
  return GATED_TOOLS[tool] ?? null;
}

export function isToolEnabledByConfig(tool: McpToolName, config: RuntimeConfig): boolean {
  const gate = GATED_TOOLS[tool];
  return !gate || Boolean(config[gate.flag]);
}
