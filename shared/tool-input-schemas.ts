import { z } from 'zod';
import { McpToolDescriptor, McpToolName } from './mcp-protocol-types.js';

const sessionRef = z.object({
  sessionId: z.string().min(1).max(100),
  tabId: z.string().min(1).max(100).optional(),
});

export const toolInputSchemas: Record<McpToolName, z.ZodTypeAny> = {
  browser_navigate: sessionRef.extend({
    url: z.string().min(1).max(2048),
  }),
  browser_back: sessionRef,
  browser_forward: sessionRef,
  browser_refresh: sessionRef,
  browser_click: sessionRef.extend({
    selector: z.string().min(1).max(300),
  }),
  browser_type: sessionRef.extend({
    selector: z.string().min(1).max(300),
    text: z.string().max(10000),
    clearFirst: z.boolean().optional(),
  }),
  browser_scroll: sessionRef.extend({
    direction: z.enum(['up', 'down', 'top', 'bottom']).default('down'),
    amount: z.number().int().min(0).max(20000).optional(),
  }),
  browser_select: sessionRef.extend({
    selector: z.string().min(1).max(300),
    value: z.string().max(500),
  }),
  browser_press_key: sessionRef.extend({
    key: z.string().min(1).max(40),
  }),
  browser_get_text: sessionRef.extend({
    selector: z.string().min(1).max(300).optional(),
  }),
  browser_get_dom: sessionRef.extend({
    selector: z.string().min(1).max(300).optional(),
    maxLength: z.number().int().min(100).max(100000).optional(),
  }),
  browser_get_url: sessionRef,
  browser_screenshot: sessionRef.extend({
    fullPage: z.boolean().optional(),
  }),
  browser_new_tab: z.object({
    sessionId: z.string().min(1).max(100),
    url: z.string().min(1).max(2048).optional(),
  }),
  browser_close_tab: z.object({
    sessionId: z.string().min(1).max(100),
    tabId: z.string().min(1).max(100),
  }),
  browser_list_tabs: z.object({
    sessionId: z.string().min(1).max(100),
  }),
  browser_create_session: z.object({
    initialUrl: z.string().min(1).max(2048).optional(),
  }),
  browser_close_session: z.object({
    sessionId: z.string().min(1).max(100),
  }),
  browser_get_session_status: z.object({
    sessionId: z.string().min(1).max(100),
  }),
};

export const mcpToolCatalog: McpToolDescriptor[] = [
  { name: 'browser_create_session', category: 'Session Management', description: 'Create an isolated browser session with an initial tab.', inputSchema: { type: 'object', properties: { initialUrl: { type: 'string' } } } },
  { name: 'browser_close_session', category: 'Session Management', description: 'Close an active browser session and release all tabs.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' } } } },
  { name: 'browser_get_session_status', category: 'Session Management', description: 'Retrieve session metadata, idle time, and active tabs.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' } } } },
  { name: 'browser_navigate', category: 'Navigation', description: 'Navigate the active or specified tab to a validated URL.', inputSchema: { type: 'object', required: ['sessionId', 'url'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, url: { type: 'string' } } } },
  { name: 'browser_back', category: 'Navigation', description: 'Navigate backward in the tab history stack.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' } } } },
  { name: 'browser_forward', category: 'Navigation', description: 'Navigate forward in the tab history stack.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' } } } },
  { name: 'browser_refresh', category: 'Navigation', description: 'Reload the current URL in the active or specified tab.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' } } } },
  { name: 'browser_click', category: 'Interaction', description: 'Click an element matching a CSS selector and follow links/actions.', inputSchema: { type: 'object', required: ['sessionId', 'selector'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, selector: { type: 'string' } } } },
  { name: 'browser_type', category: 'Interaction', description: 'Type text into an input or textarea element.', inputSchema: { type: 'object', required: ['sessionId', 'selector', 'text'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, selector: { type: 'string' }, text: { type: 'string' }, clearFirst: { type: 'boolean' } } } },
  { name: 'browser_scroll', category: 'Interaction', description: 'Scroll the page viewport up, down, top, or bottom.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, direction: { type: 'string', enum: ['up', 'down', 'top', 'bottom'] }, amount: { type: 'number' } } } },
  { name: 'browser_select', category: 'Interaction', description: 'Select an option value in a <select> element.', inputSchema: { type: 'object', required: ['sessionId', 'selector', 'value'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, selector: { type: 'string' }, value: { type: 'string' } } } },
  { name: 'browser_press_key', category: 'Interaction', description: 'Dispatch a keyboard key event (e.g., Enter, Escape, Tab).', inputSchema: { type: 'object', required: ['sessionId', 'key'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, key: { type: 'string' } } } },
  { name: 'browser_get_text', category: 'Information', description: 'Extract readable text content from the page or selector.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, selector: { type: 'string' } } } },
  { name: 'browser_get_dom', category: 'Information', description: 'Extract serialized HTML DOM from the page or selector.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, selector: { type: 'string' }, maxLength: { type: 'number' } } } },
  { name: 'browser_get_url', category: 'Information', description: 'Return the current URL and title of the tab.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' } } } },
  { name: 'browser_screenshot', category: 'Information', description: 'Capture a visual viewport snapshot of the current page.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' }, fullPage: { type: 'boolean' } } } },
  { name: 'browser_new_tab', category: 'Tab Management', description: 'Open a new tab within the session (subject to max tab limit).', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' }, url: { type: 'string' } } } },
  { name: 'browser_close_tab', category: 'Tab Management', description: 'Close a tab in the session.', inputSchema: { type: 'object', required: ['sessionId', 'tabId'], properties: { sessionId: { type: 'string' }, tabId: { type: 'string' } } } },
  { name: 'browser_list_tabs', category: 'Tab Management', description: 'List all open tabs in the session.', inputSchema: { type: 'object', required: ['sessionId'], properties: { sessionId: { type: 'string' } } } },
];
