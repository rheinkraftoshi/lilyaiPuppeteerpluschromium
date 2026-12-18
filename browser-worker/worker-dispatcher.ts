import { McpToolName, ToolExecutionResult } from '../shared/mcp-protocol-types.js';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { toolInputSchemas } from '../shared/tool-input-schemas.js';
import {
  handleClick,
  handleGetDom,
  handleGetText,
  handleGetUrl,
  handlePressKey,
  handleScreenshot,
  handleScroll,
  handleSelect,
  handleType,
} from './interaction-and-info.js';
import {
  handleCloseSession,
  handleCloseTab,
  handleCreateSession,
  handleGetSessionStatus,
  handleHistoryMove,
  handleListTabs,
  handleNavigate,
  handleNewTab,
} from './navigation-and-tabs.js';
import { SsrfBlockedError } from './request-guard.js';
import { SessionStore } from './session-store.js';

export interface WorkerDispatchCallbacks {
  onSsrfBlocked?: () => void;
  onToolError?: () => void;
}

export class BrowserWorkerDispatcher {
  constructor(
    public readonly store: SessionStore,
    private readonly config: RuntimeConfig,
    private readonly callbacks: WorkerDispatchCallbacks = {},
  ) {}

  async executeTool(tool: McpToolName, rawArgs: unknown): Promise<ToolExecutionResult> {
    const started = Date.now();
    const schema = toolInputSchemas[tool];
    if (!schema) {
      return { ok: false, tool, error: `Unknown tool "${tool}".`, durationMs: Date.now() - started };
    }

    const parsed = schema.safeParse(rawArgs ?? {});
    if (!parsed.success) {
      this.callbacks.onToolError?.();
      const message = parsed.error.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ');
      return { ok: false, tool, error: `Validation error: ${message}`, durationMs: Date.now() - started };
    }

    const args = parsed.data as Record<string, any>;
    await this.store.acquireTaskSlot();
    try {
      const outcome = await this.routeTool(tool, args);
      return {
        ok: true,
        tool,
        sessionId: (outcome.data.sessionId as string | undefined) ?? args.sessionId,
        tabId: (outcome.data.tabId as string | undefined) ?? args.tabId,
        data: outcome.data,
        screenshotDataUri: outcome.screenshotDataUri,
        durationMs: Date.now() - started,
      };
    } catch (err) {
      if (err instanceof SsrfBlockedError) {
        this.callbacks.onSsrfBlocked?.();
      }
      this.callbacks.onToolError?.();
      return {
        ok: false,
        tool,
        sessionId: args.sessionId,
        tabId: args.tabId,
        error: err instanceof Error ? err.message : 'Unexpected worker error.',
        durationMs: Date.now() - started,
      };
    } finally {
      this.store.releaseTaskSlot();
    }
  }

  private async routeTool(
    tool: McpToolName,
    args: any,
  ): Promise<{ data: Record<string, unknown>; screenshotDataUri?: string }> {
    switch (tool) {
      case 'browser_create_session':
        return { data: await handleCreateSession(this.store, this.config, args) };
      case 'browser_close_session':
        return { data: await handleCloseSession(this.store, args) };
      case 'browser_get_session_status':
        return { data: handleGetSessionStatus(this.store, args) };
      case 'browser_new_tab':
        return { data: await handleNewTab(this.store, this.config, args) };
      case 'browser_close_tab':
        return { data: await handleCloseTab(this.store, args) };
      case 'browser_list_tabs':
        return { data: handleListTabs(this.store, args) };
      case 'browser_navigate':
        return { data: await handleNavigate(this.store, this.config, args) };
      case 'browser_back':
        return { data: await handleHistoryMove(this.store, this.config, args, -1) };
      case 'browser_forward':
        return { data: await handleHistoryMove(this.store, this.config, args, 1) };
      case 'browser_refresh':
        return { data: await handleHistoryMove(this.store, this.config, args, 0) };
      case 'browser_click':
        return { data: await handleClick(this.store, this.config, args) };
      case 'browser_type':
        return { data: await handleType(this.store, this.config, args) };
      case 'browser_scroll':
        return { data: await handleScroll(this.store, args) };
      case 'browser_select':
        return { data: await handleSelect(this.store, this.config, args) };
      case 'browser_press_key':
        return { data: await handlePressKey(this.store, this.config, args) };
      case 'browser_get_text':
        return { data: await handleGetText(this.store, args) };
      case 'browser_get_dom':
        return { data: await handleGetDom(this.store, args) };
      case 'browser_get_url':
        return { data: await handleGetUrl(this.store, args) };
      case 'browser_screenshot':
        return await handleScreenshot(this.store, args);
    }
  }
}
