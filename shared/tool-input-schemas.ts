import { z } from 'zod';
import { McpToolDescriptor, McpToolName } from './mcp-protocol-types.js';
import { listAllToolDocumentation, ToolDocumentation } from './tool-docs-registry.js';

const sessionRef = z.object({
  sessionId: z.string().min(1).max(100),
  tabId: z.string().min(1).max(100).optional(),
});

/** Elements can be addressed with a CSS/Puppeteer selector or with a ref from browser_snapshot. */
const targetFields = {
  selector: z.string().min(1).max(300).optional(),
  ref: z.string().regex(/^e\d{1,5}$/, 'ref looks like "e12" and comes from browser_snapshot').optional(),
};
const hasTarget = (o: { selector?: string; ref?: string }) => Boolean(o.selector || o.ref);
const targetMessage = { message: 'Provide either "selector" or "ref".' };
const targeted = sessionRef.extend(targetFields);

const cookieInput = z.object({
  name: z.string().min(1).max(200),
  value: z.string().max(4096),
  domain: z.string().min(1).max(253).optional(),
  path: z.string().min(1).max(200).optional(),
  secure: z.boolean().optional(),
  httpOnly: z.boolean().optional(),
  sameSite: z.enum(['Strict', 'Lax', 'None']).optional(),
  expires: z.number().optional(),
});

export const toolInputSchemas: Record<McpToolName, z.ZodTypeAny> = {
  browser_navigate: sessionRef.extend({
    url: z.string().min(1).max(2048),
  }),
  browser_back: sessionRef,
  browser_forward: sessionRef,
  browser_refresh: sessionRef,
  browser_click: targeted.refine(hasTarget, targetMessage),
  browser_type: targeted
    .extend({
      text: z.string().max(10000),
      clearFirst: z.boolean().optional(),
    })
    .refine(hasTarget, targetMessage),
  browser_scroll: sessionRef.extend({
    direction: z.enum(['up', 'down', 'top', 'bottom']).default('down'),
    amount: z.number().int().min(0).max(20000).optional(),
  }),
  browser_select: targeted.extend({ value: z.string().max(500) }).refine(hasTarget, targetMessage),
  browser_press_key: sessionRef.extend({
    key: z.string().min(1).max(40),
  }),
  browser_get_text: targeted,
  browser_get_dom: targeted.extend({
    maxLength: z.number().int().min(100).max(100000).optional(),
  }),
  browser_get_url: sessionRef,
  browser_screenshot: targeted.extend({
    fullPage: z.boolean().optional(),
    annotate: z.boolean().optional(),
    format: z.enum(['png', 'jpeg', 'webp']).optional(),
    quality: z.number().int().min(1).max(100).optional(),
    maxWidth: z.number().int().min(200).max(3840).optional(),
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

  // --- page understanding ---
  browser_snapshot: sessionRef.extend({
    maxElements: z.number().int().min(1).max(500).optional(),
  }),
  browser_get_links: targeted.extend({
    maxLinks: z.number().int().min(1).max(500).optional(),
    sameOriginOnly: z.boolean().optional(),
  }),
  browser_extract_markdown: targeted.extend({
    maxLength: z.number().int().min(500).max(100000).optional(),
    includeLinks: z.boolean().optional(),
    mainContentOnly: z.boolean().optional(),
  }),
  browser_get_metadata: sessionRef,
  browser_search: z.object({
    query: z.string().min(1).max(300),
    maxResults: z.number().int().min(1).max(20).optional(),
    region: z.string().min(2).max(16).optional(),
    safeSearch: z.enum(['off', 'moderate', 'strict']).optional(),
  }),

  // --- waiting ---
  browser_wait_for: targeted
    .extend({
      state: z.enum(['visible', 'hidden', 'attached']).optional(),
      text: z.string().min(1).max(500).optional(),
      textGone: z.string().min(1).max(500).optional(),
      urlContains: z.string().min(1).max(500).optional(),
      networkIdle: z.boolean().optional(),
      timeoutMs: z.number().int().min(100).max(30000).optional(),
    })
    .refine(
      (o) => Boolean(o.selector || o.ref || o.text || o.textGone || o.urlContains || o.networkIdle),
      { message: 'Provide at least one condition: selector/ref, text, textGone, urlContains or networkIdle.' },
    ),

  // --- forms and pointer ---
  browser_fill_form: sessionRef.extend({
    fields: z
      .array(
        z
          .object({
            ...targetFields,
            value: z.union([z.string().max(10000), z.boolean()]),
          })
          .refine(hasTarget, targetMessage),
      )
      .min(1)
      .max(25),
    submit: z.boolean().optional(),
  }),
  browser_hover: targeted.refine(hasTarget, targetMessage),
  browser_drag: sessionRef
    .extend({
      fromSelector: z.string().min(1).max(300).optional(),
      fromRef: z.string().regex(/^e\d{1,5}$/).optional(),
      toSelector: z.string().min(1).max(300).optional(),
      toRef: z.string().regex(/^e\d{1,5}$/).optional(),
    })
    .refine((o) => Boolean(o.fromSelector || o.fromRef) && Boolean(o.toSelector || o.toRef), {
      message: 'Provide a source (fromSelector or fromRef) and a target (toSelector or toRef).',
    }),
  browser_upload_file: targeted
    .extend({
      fileName: z.string().min(1).max(200),
      contentBase64: z.string().min(1).max(12_000_000),
    })
    .refine(hasTarget, targetMessage),
  browser_handle_dialog: sessionRef.extend({
    action: z.enum(['accept', 'dismiss']),
    promptText: z.string().max(2000).optional(),
  }),

  // --- diagnostics ---
  browser_get_console_logs: sessionRef.extend({
    level: z.enum(['all', 'log', 'info', 'debug', 'warn', 'error']).optional(),
    limit: z.number().int().min(1).max(500).optional(),
    clear: z.boolean().optional(),
  }),
  browser_get_network_log: sessionRef.extend({
    failedOnly: z.boolean().optional(),
    urlContains: z.string().min(1).max(200).optional(),
    limit: z.number().int().min(1).max(500).optional(),
    clear: z.boolean().optional(),
  }),

  // --- output ---
  browser_pdf: sessionRef.extend({
    format: z.enum(['A4', 'Letter', 'Legal', 'A3']).optional(),
    landscape: z.boolean().optional(),
    printBackground: z.boolean().optional(),
  }),

  // --- advanced (feature-gated on the server) ---
  browser_evaluate: sessionRef.extend({
    expression: z.string().min(1).max(10000),
    timeoutMs: z.number().int().min(100).max(30000).optional(),
    maxResultLength: z.number().int().min(100).max(100000).optional(),
  }),
  browser_get_cookies: sessionRef,
  browser_set_cookies: sessionRef.extend({ cookies: z.array(cookieInput).min(1).max(50) }),
  browser_clear_cookies: sessionRef.extend({ names: z.array(z.string().min(1).max(200)).max(50).optional() }),
  browser_get_storage: sessionRef.extend({
    area: z.enum(['local', 'session']).optional(),
    key: z.string().min(1).max(500).optional(),
  }),
  browser_set_storage: sessionRef.extend({
    area: z.enum(['local', 'session']).optional(),
    key: z.string().min(1).max(500),
    value: z.string().max(100000).optional(),
  }),
  browser_set_viewport: sessionRef.extend({
    width: z.number().int().min(200).max(3840),
    height: z.number().int().min(200).max(2160),
    deviceScaleFactor: z.number().min(1).max(3).optional(),
    isMobile: z.boolean().optional(),
    hasTouch: z.boolean().optional(),
  }),
  browser_emulate: sessionRef
    .extend({
      device: z.string().min(1).max(60).optional(),
      userAgent: z
        .string()
        .min(1)
        .max(300)
        .refine((s) => !/[\x00-\x1f]/.test(s), { message: 'userAgent must not contain control characters.' })
        .optional(),
      timezoneId: z.string().min(1).max(60).optional(),
      colorScheme: z.enum(['light', 'dark']).optional(),
      locale: z
        .string()
        .min(2)
        .max(32)
        .regex(/^[a-zA-Z]{2,3}(-[a-zA-Z0-9]{2,8})*$/, 'locale must be a BCP-47 tag such as en-US, ar-SA, or zh-CN.')
        .optional(),
      blockResources: z.array(z.enum(['image', 'media', 'font', 'stylesheet'])).max(4).optional(),
    })
    .refine((o) => Boolean(o.device || o.userAgent || o.timezoneId || o.colorScheme || o.locale || o.blockResources !== undefined), {
      message: 'Provide at least one of device, userAgent, timezoneId, colorScheme, locale, or blockResources.',
    }),
};

const NESTED_FIELD_DESCRIPTIONS: Record<string, Record<string, string>> = {
  browser_fill_form: {
    selector: 'CSS or Puppeteer selector for the form field. Provide selector or ref.',
    ref: 'browser_snapshot ref, for example e4.',
    value: 'Text to enter, option value to select, or true/false for a checkbox.',
  },
  browser_set_cookies: {
    name: 'Cookie name.',
    value: 'Cookie value.',
    domain: 'Optional cookie domain.',
    path: 'Optional cookie path.',
    secure: 'Send cookie over HTTPS only.',
    httpOnly: 'Hide cookie from page JavaScript.',
    sameSite: 'SameSite policy.',
    expires: 'Expiry as Unix time in seconds.',
  },
};

function enrichNestedDescriptions(toolName: McpToolName, propertyName: string, propSchema: Record<string, unknown>): void {
  const nested = NESTED_FIELD_DESCRIPTIONS[toolName];
  if (!nested) return;
  if (propertyName !== 'fields' && propertyName !== 'cookies') return;
  const items = propSchema.items;
  if (!items || typeof items !== 'object' || Array.isArray(items)) return;
  const itemObj = items as Record<string, unknown>;
  itemObj.additionalProperties = false;
  const itemProps = itemObj.properties;
  if (!itemProps || typeof itemProps !== 'object' || Array.isArray(itemProps)) return;
  for (const [key, desc] of Object.entries(nested)) {
    const field = (itemProps as Record<string, unknown>)[key];
    if (field && typeof field === 'object' && !Array.isArray(field)) {
      (field as Record<string, unknown>).description = desc;
    }
  }
}

function buildInputSchema(doc: ToolDocumentation): Record<string, unknown> {
  const zodSchema = toolInputSchemas[doc.name];
  const generated = z.toJSONSchema(zodSchema, {
    io: 'input',
    unrepresentable: 'any',
  }) as Record<string, unknown>;

  const { $schema: _ignored, ...rest } = generated;
  const rawProps = rest.properties;
  const properties: Record<string, unknown> =
    rawProps && typeof rawProps === 'object' && !Array.isArray(rawProps)
      ? { ...(rawProps as Record<string, unknown>) }
      : {};

  for (const param of doc.parameters) {
    const existing = properties[param.name];
    if (existing && typeof existing === 'object' && !Array.isArray(existing)) {
      const propObj = { ...(existing as Record<string, unknown>), description: param.description };
      enrichNestedDescriptions(doc.name, param.name, propObj);
      properties[param.name] = propObj;
    }
  }

  return {
    ...rest,
    type: 'object',
    properties,
    additionalProperties: false,
  };
}

export const mcpToolCatalog: McpToolDescriptor[] = listAllToolDocumentation().map((doc) => ({
  name: doc.name,
  category: doc.category,
  description: doc.summary,
  inputSchema: buildInputSchema(doc),
}));
