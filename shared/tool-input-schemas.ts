import { z } from 'zod';
import { McpToolDescriptor, McpToolName } from './mcp-protocol-types.js';
import { listAllToolDocumentation, ToolDocumentation } from './tool-docs-registry.js';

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

function toJsonSchemaProperty(rawType: string, description: string): Record<string, unknown> {
  if (rawType.includes('|')) {
    return {
      type: 'string',
      enum: rawType.split('|').map((s) => s.trim()),
      description,
    };
  }
  return { type: rawType, description };
}

function buildInputSchema(doc: ToolDocumentation): Record<string, unknown> {
  const properties: Record<string, unknown> = {};
  const required: string[] = [];

  for (const param of doc.parameters) {
    properties[param.name] = toJsonSchemaProperty(param.type, param.description);
    if (param.required) required.push(param.name);
  }

  return {
    type: 'object',
    properties,
    ...(required.length > 0 ? { required } : {}),
    additionalProperties: false,
  };
}

export const mcpToolCatalog: McpToolDescriptor[] = listAllToolDocumentation().map((doc) => ({
  name: doc.name,
  category: doc.category,
  description: doc.summary,
  inputSchema: buildInputSchema(doc),
}));
