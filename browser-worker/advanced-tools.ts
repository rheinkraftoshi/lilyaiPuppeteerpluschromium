import { KnownDevices } from 'puppeteer-core';
import type { ElementHandle } from 'puppeteer-core';
import { RuntimeConfig } from '../shared/runtime-config.js';
import { ElementTarget, describeTarget, requireElement, requireTargetOnTab } from './element-targeting.js';
import { linksFn, markdownFn, setValueFn, snapshotFn, storageGetFn, storageSetFn } from './in-page-scripts.js';
import { runWithNavigationWait } from './page-navigation.js';
import { SANDBOX_HOST, fromPublicSandboxUrl } from './sandbox-pages.js';
import type { BlockableResourceType } from './request-guard.js';
import { SessionStore, currentTabUrl, refreshTab } from './session-store.js';
import { sanitizeFileName, stageUpload } from './upload-storage.js';

type TabArgs = { sessionId: string; tabId?: string };

const MAX_PDF_BYTES = 8 * 1024 * 1024;
const DIRECT_VALUE_INPUT_TYPES = new Set(['date', 'time', 'datetime-local', 'month', 'week', 'color', 'range']);

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Sandbox pages live under a reserved host in the browser; show callers the sandbox:// form. */
function unmapSandbox(text: string): string {
  return text.replaceAll(`https://${SANDBOX_HOST}/`, 'sandbox://');
}

// ---------------------------------------------------------------------------------------------
// Page understanding
// ---------------------------------------------------------------------------------------------

export async function handleSnapshot(
  store: SessionStore,
  args: TabArgs & { maxElements?: number },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const maxElements = args.maxElements ?? 150;
  const result = await tab.page.evaluate(snapshotFn, { max: maxElements });
  let totalInteractive = result.total;
  const elements: Array<Record<string, unknown>> = result.elements.map(({ rect: _rect, href, ...rest }) => ({
    ...rest,
    ...(href ? { href: fromPublicSandboxUrl(href) } : {}),
  }));

  const frames: Array<{ index: number; name: string; url: string; accessible: boolean; interactiveCount: number }> = [];
  const mainFrame = tab.page.mainFrame();
  for (const [index, frame] of tab.page.frames().entries()) {
    if (frame === mainFrame) continue;
    const rawUrl = frame.url();
    if (!rawUrl || rawUrl === 'about:blank') continue;
    const publicUrl = fromPublicSandboxUrl(rawUrl);
    const remaining = Math.max(0, maxElements - elements.length);
    if (remaining === 0) {
      frames.push({ index, name: frame.name(), url: publicUrl, accessible: true, interactiveCount: 0 });
      continue;
    }
    const frameResult = await frame.evaluate(snapshotFn, { max: remaining, startIndex: elements.length }).catch(() => null);
    if (!frameResult) {
      frames.push({ index, name: frame.name(), url: publicUrl, accessible: false, interactiveCount: 0 });
      continue;
    }
    totalInteractive += frameResult.total;
    const frameElements = frameResult.elements.map(({ rect: _rect, href, ...rest }) => ({
      ...rest,
      frame: publicUrl,
      ...(href ? { href: fromPublicSandboxUrl(href) } : {}),
    }));
    elements.push(...frameElements);
    frames.push({ index, name: frame.name(), url: publicUrl, accessible: true, interactiveCount: frameResult.total });
  }

  await refreshTab(tab, 'snapshot');
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    url: currentTabUrl(tab),
    title: tab.title,
    viewport: result.viewport,
    totalInteractive,
    truncated: totalInteractive > elements.length,
    elements,
    ...(frames.length > 0 ? { frames } : {}),
    usage:
      'Pass "ref" (for example "e3") instead of "selector" to browser_click, browser_type, browser_select, browser_fill_form, browser_hover, browser_drag, browser_upload_file, browser_wait_for and browser_screenshot. Refs are valid until the next snapshot or navigation. Open shadow roots and accessible child iframes are included; cross-origin sandboxed iframes may be inaccessible.',
  };
}

export async function handleGetLinks(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & ElementTarget & { maxLinks?: number; sameOriginOnly?: boolean },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const root =
    args.selector || args.ref
      ? (await requireElement(store, config, args, 'Container')).handle
      : await tab.page.$('html');
  if (!root) throw new Error('The page has no document to read links from.');

  const result = await root.evaluate(linksFn, {
    max: args.maxLinks ?? 100,
    sameOriginOnly: Boolean(args.sameOriginOnly),
  });
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    url: currentTabUrl(tab),
    total: result.total,
    truncated: result.total > result.links.length,
    links: result.links.map((l) => ({ ...l, href: fromPublicSandboxUrl(l.href) })),
  };
}

export async function handleExtractMarkdown(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & ElementTarget & { maxLength?: number; includeLinks?: boolean; mainContentOnly?: boolean },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const root =
    args.selector || args.ref
      ? (await requireElement(store, config, args, 'Container')).handle
      : await tab.page.$('body');
  if (!root) throw new Error('The page has no body to extract content from.');

  const result = await root.evaluate(markdownFn, {
    maxLength: args.maxLength ?? 20_000,
    includeLinks: args.includeLinks ?? true,
    mainOnly: args.mainContentOnly ?? true,
  });
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    url: currentTabUrl(tab),
    title: tab.title,
    length: result.length,
    truncated: result.truncated,
    markdown: unmapSandbox(result.markdown),
  };
}

// ---------------------------------------------------------------------------------------------
// Waiting
// ---------------------------------------------------------------------------------------------

export async function handleWaitFor(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs &
    ElementTarget & {
      state?: 'visible' | 'hidden' | 'attached';
      text?: string;
      textGone?: string;
      urlContains?: string;
      networkIdle?: boolean;
      timeoutMs?: number;
    },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const timeout = args.timeoutMs ?? 10_000;
  const started = Date.now();
  const remaining = () => Math.max(250, timeout - (Date.now() - started));
  const satisfied: string[] = [];
  let waitingFor = '';

  try {
    if (args.selector || args.ref) {
      const state = args.state ?? 'visible';
      waitingFor = `${describeTarget(args)} to be ${state}`;
      const selector = args.ref ? `[data-lily-ref="${args.ref}"]` : (args.selector as string);
      await tab.page.waitForSelector(selector, {
        visible: state === 'visible',
        hidden: state === 'hidden',
        timeout: remaining(),
      });
      satisfied.push(waitingFor);
    }
    if (args.text) {
      waitingFor = `text "${args.text.slice(0, 60)}" to appear`;
      await tab.page.waitForFunction((t) => (document.body?.innerText ?? '').includes(t), { timeout: remaining() }, args.text);
      satisfied.push(waitingFor);
    }
    if (args.textGone) {
      waitingFor = `text "${args.textGone.slice(0, 60)}" to disappear`;
      await tab.page.waitForFunction((t) => !(document.body?.innerText ?? '').includes(t), { timeout: remaining() }, args.textGone);
      satisfied.push(waitingFor);
    }
    if (args.urlContains) {
      waitingFor = `URL to contain "${args.urlContains.slice(0, 80)}"`;
      const needle = args.urlContains.startsWith('sandbox://')
        ? `https://${SANDBOX_HOST}/${args.urlContains.slice('sandbox://'.length)}`
        : args.urlContains;
      await tab.page.waitForFunction((n) => location.href.includes(n), { timeout: remaining() }, needle);
      satisfied.push(waitingFor);
    }
    if (args.networkIdle) {
      waitingFor = 'the network to go idle';
      await tab.page.waitForNetworkIdle({ idleTime: 500, timeout: remaining() });
      satisfied.push(waitingFor);
    }
  } catch (err) {
    if (err instanceof Error && err.name === 'TimeoutError') {
      throw new Error(`Timed out after ${timeout}ms waiting for ${waitingFor}.`);
    }
    throw err;
  }

  await refreshTab(tab, 'wait_for');
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    waitedMs: Date.now() - started,
    satisfied,
    url: currentTabUrl(tab),
    title: tab.title,
  };
}

// ---------------------------------------------------------------------------------------------
// Forms and pointer interaction
// ---------------------------------------------------------------------------------------------

export interface FormField extends ElementTarget {
  value: string | boolean;
}

export async function handleFillForm(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & { fields: FormField[]; submit?: boolean },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const filled: Array<Record<string, unknown>> = [];

  for (const [index, field] of args.fields.entries()) {
    try {
      const handle = await requireTargetOnTab(tab, config, field, 'Field');
      const info = await handle.evaluate((el) => {
        const e = el as HTMLInputElement;
        return {
          tag: e.tagName.toLowerCase(),
          type: (e.getAttribute('type') || '').toLowerCase(),
          editable: e.isContentEditable === true,
        };
      });

      let kind: string;
      if (info.tag === 'select') {
        kind = 'select';
        const picked = await (handle as ElementHandle<HTMLSelectElement>).select(String(field.value));
        if (picked.length === 0) throw new Error(`option value "${String(field.value)}" does not exist`);
      } else if (info.tag === 'input' && (info.type === 'checkbox' || info.type === 'radio')) {
        kind = info.type;
        const want = field.value === true || field.value === 'true';
        if (info.type === 'radio' && !want) throw new Error('a radio button cannot be unchecked; select another option instead');
        const current = await handle.evaluate((el) => (el as HTMLInputElement).checked);
        if (current !== want) await handle.click();
      } else if (info.tag === 'input' && info.type === 'file') {
        throw new Error('file inputs need browser_upload_file');
      } else if (info.tag === 'input' && DIRECT_VALUE_INPUT_TYPES.has(info.type)) {
        kind = info.type;
        await handle.evaluate(setValueFn, String(field.value));
      } else if (info.tag === 'input' || info.tag === 'textarea' || info.editable) {
        kind = 'text';
        await handle.evaluate((el) => {
          const e = el as HTMLInputElement;
          e.focus();
          if (typeof e.select === 'function') e.select();
          else if (e.isContentEditable) document.execCommand('selectAll');
        });
        await tab.page.keyboard.press('Backspace');
        await tab.page.keyboard.type(String(field.value));
      } else {
        throw new Error(`<${info.tag}> is not a fillable form control`);
      }
      // Values are never echoed back (they may be passwords); only their length is reported.
      filled.push({ index, target: describeTarget(field), kind, ...(typeof field.value === 'string' ? { valueLength: field.value.length } : { checked: field.value }) });
    } catch (err) {
      throw new Error(
        `Field ${index + 1} (${describeTarget(field)}) failed: ${message(err)}. ${filled.length} earlier field(s) were already filled.`,
      );
    }
  }

  let navigated = false;
  let dialogPending = false;
  if (args.submit) {
    ({ navigated, dialogPending } = await runWithNavigationWait(tab, config, () => tab.page.keyboard.press('Enter')));
  }
  await refreshTab(tab, 'fill_form');
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    filled,
    submitted: Boolean(args.submit),
    navigated,
    ...(dialogPending ? { dialog: tab.events.pendingDialogInfo(), dialogNote: 'A JavaScript dialog is open. Call browser_handle_dialog.' } : {}),
    url: currentTabUrl(tab),
    title: tab.title,
  };
}

export async function handleHover(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & ElementTarget,
): Promise<Record<string, unknown>> {
  const { tab, handle } = await requireElement(store, config, args, 'Element');
  await handle.hover();
  await sleep(150); // let hover-driven menus and tooltips render
  await refreshTab(tab, `hover:${describeTarget(args)}`);
  return { sessionId: args.sessionId, tabId: tab.tabId, hovered: describeTarget(args) };
}

export async function handleDrag(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & { fromSelector?: string; fromRef?: string; toSelector?: string; toRef?: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const from = { selector: args.fromSelector, ref: args.fromRef };
  const to = { selector: args.toSelector, ref: args.toRef };
  const source = await requireTargetOnTab(tab, config, from, 'Drag source');
  const target = await requireTargetOnTab(tab, config, to, 'Drag target');

  await source.scrollIntoView();
  const a = await source.boundingBox();
  const b = await target.boundingBox();
  if (!a || !b) throw new Error('Drag source or target is not visible.');
  const viewport = await tab.page.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
  const tx = b.x + b.width / 2;
  const ty = b.y + b.height / 2;
  if (tx < 0 || ty < 0 || tx > viewport.w || ty > viewport.h) {
    throw new Error('Drag target is outside the viewport. Scroll so both elements are visible, then retry.');
  }

  const mouse = tab.page.mouse;
  await mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await mouse.down();
  await mouse.move(tx, ty, { steps: 12 });
  await mouse.up();
  await sleep(150);
  await refreshTab(tab, 'drag');
  return { sessionId: args.sessionId, tabId: tab.tabId, from: describeTarget(from), to: describeTarget(to) };
}

export async function handleUploadFile(
  store: SessionStore,
  config: RuntimeConfig,
  args: TabArgs & ElementTarget & { fileName: string; contentBase64: string },
): Promise<Record<string, unknown>> {
  const payload = args.contentBase64.replace(/^data:[^,]*,/, '').replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(payload)) throw new Error('contentBase64 is not valid base64.');
  const bytes = Buffer.from(payload, 'base64');
  if (bytes.length === 0) throw new Error('The file content is empty.');
  if (bytes.length > config.maxUploadBytes) {
    throw new Error(`File is ${bytes.length} bytes; the limit is ${config.maxUploadBytes} bytes.`);
  }

  const { tab, handle } = await requireElement(store, config, args, 'File input');
  const isFileInput = await handle.evaluate((el) => el.tagName === 'INPUT' && (el as HTMLInputElement).type === 'file');
  if (!isFileInput) throw new Error(`${describeTarget(args)} is not an <input type="file">.`);

  const filePath = await stageUpload(args.sessionId, args.fileName, bytes);
  await (handle as ElementHandle<HTMLInputElement>).uploadFile(filePath);
  const fileCount = await handle.evaluate((el) => (el as HTMLInputElement).files?.length ?? 0);
  await refreshTab(tab, 'upload');
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    fileName: sanitizeFileName(args.fileName),
    sizeBytes: bytes.length,
    filesOnInput: fileCount,
  };
}

export async function handleHandleDialog(
  store: SessionStore,
  args: TabArgs & { action: 'accept' | 'dismiss'; promptText?: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const record = await tab.events.resolveDialog(args.action, args.promptText);
  await sleep(250); // the action that opened the dialog can now finish
  await refreshTab(tab, `dialog:${args.action}`);
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    handled: { type: record.type, message: record.message, resolution: record.resolution },
    url: currentTabUrl(tab),
    title: tab.title,
  };
}

// ---------------------------------------------------------------------------------------------
// Diagnostics
// ---------------------------------------------------------------------------------------------

export function handleConsoleLogs(
  store: SessionStore,
  args: TabArgs & { level?: 'all' | 'log' | 'info' | 'debug' | 'warn' | 'error'; limit?: number; clear?: boolean },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const level = args.level ?? 'all';
  const matching = tab.events.consoleEntries.filter((e) =>
    level === 'all' ? true : level === 'error' ? e.type === 'error' || e.type === 'pageerror' : e.type === level,
  );
  const limit = args.limit ?? 100;
  const entries = matching.slice(-limit).map((e) => ({ time: new Date(e.time).toISOString(), type: e.type, text: unmapSandbox(e.text) }));
  const dialogs = tab.events.dialogs.map((d) => ({
    type: d.type,
    message: d.message,
    resolution: d.resolution,
    openedAt: new Date(d.openedAt).toISOString(),
  }));
  if (args.clear) {
    tab.events.consoleEntries.length = 0;
    tab.events.dialogs.length = 0;
  }
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    total: matching.length,
    returned: entries.length,
    entries,
    dialogs,
    cleared: Boolean(args.clear),
  };
}

export function handleNetworkLog(
  store: SessionStore,
  args: TabArgs & { failedOnly?: boolean; urlContains?: string; limit?: number; clear?: boolean },
): Record<string, unknown> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const needle = args.urlContains?.toLowerCase();
  const matching = tab.events.networkEntries.filter(
    (e) => (!args.failedOnly || e.status === 0 || e.status >= 400) && (!needle || e.url.toLowerCase().includes(needle)),
  );
  const limit = args.limit ?? 100;
  const entries = matching.slice(-limit).map((e) => ({ ...e, time: new Date(e.time).toISOString() }));
  if (args.clear) tab.events.networkEntries.length = 0;
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    total: matching.length,
    returned: entries.length,
    entries,
    note: 'URLs are redacted: query values and fragments are removed, and headers and bodies are never recorded.',
    cleared: Boolean(args.clear),
  };
}

// ---------------------------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------------------------

export async function handlePdf(
  store: SessionStore,
  args: TabArgs & { format?: 'A4' | 'Letter' | 'Legal' | 'A3'; landscape?: boolean; printBackground?: boolean },
): Promise<{ data: Record<string, unknown>; attachmentDataUri: string; attachmentName: string }> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const bytes = await tab.page.pdf({
    format: args.format ?? 'A4',
    landscape: Boolean(args.landscape),
    printBackground: args.printBackground ?? true,
    timeout: 30_000,
  });
  if (bytes.length > MAX_PDF_BYTES) {
    throw new Error(`The PDF is ${bytes.length} bytes, above the ${MAX_PDF_BYTES} byte limit. Print a smaller page or element.`);
  }
  await refreshTab(tab);
  const attachmentName = 'page.pdf';
  return {
    data: {
      sessionId: args.sessionId,
      tabId: tab.tabId,
      url: currentTabUrl(tab),
      title: tab.title,
      format: 'application/pdf',
      sizeBytes: bytes.length,
      fileName: attachmentName,
    },
    attachmentDataUri: `data:application/pdf;base64,${Buffer.from(bytes).toString('base64')}`,
    attachmentName,
  };
}

// ---------------------------------------------------------------------------------------------
// Advanced (gated by configuration flags in the dispatcher)
// ---------------------------------------------------------------------------------------------

export async function handleEvaluate(
  store: SessionStore,
  args: TabArgs & { expression: string; timeoutMs?: number; maxResultLength?: number },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const timeoutMs = args.timeoutMs ?? 10_000;
  const client = await tab.page.createCDPSession();
  const marker = Symbol('timeout');
  let timer: NodeJS.Timeout | undefined;

  try {
    // A string is evaluated as an expression in the page; promises are awaited and the value must be JSON-serialisable.
    const run = tab.page.evaluate(args.expression);
    run.catch(() => undefined);
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(marker), timeoutMs);
    });

    let value: unknown;
    try {
      value = await Promise.race([run, timeout]);
    } catch (err) {
      if (err === marker) {
        await client.send('Runtime.terminateExecution').catch(() => undefined);
        throw new Error(`The script ran longer than ${timeoutMs}ms and was terminated.`);
      }
      throw new Error(message(err).replace(/^Evaluation failed: /, ''));
    }

    const json = JSON.stringify(value ?? null);
    const limit = args.maxResultLength ?? 20_000;
    const truncated = json.length > limit;
    await refreshTab(tab, 'evaluate');
    return {
      sessionId: args.sessionId,
      tabId: tab.tabId,
      url: currentTabUrl(tab),
      truncated,
      result: truncated ? json.slice(0, limit) : (value ?? null),
    };
  } finally {
    if (timer) clearTimeout(timer);
    await client.detach().catch(() => undefined);
  }
}

export async function handleGetCookies(store: SessionStore, args: TabArgs): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const cookies = await tab.page.cookies();
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    url: currentTabUrl(tab),
    count: cookies.length,
    cookies: cookies.map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path,
      expires: c.expires,
      httpOnly: c.httpOnly,
      secure: c.secure,
      sameSite: c.sameSite,
    })),
  };
}

export interface CookieInput {
  name: string;
  value: string;
  domain?: string;
  path?: string;
  secure?: boolean;
  httpOnly?: boolean;
  sameSite?: 'Strict' | 'Lax' | 'None';
  expires?: number;
}

export async function handleSetCookies(
  store: SessionStore,
  args: TabArgs & { cookies: CookieInput[] },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const pageUrl = tab.page.url();
  const needsUrl = args.cookies.some((c) => !c.domain);
  if (needsUrl && !/^https?:/i.test(pageUrl)) {
    throw new Error('Cookies without a "domain" need the tab to be on an http(s) page. Navigate first or pass "domain".');
  }
  await tab.page.setCookie(...args.cookies.map((c) => ({ ...c, ...(c.domain ? {} : { url: pageUrl }) })));
  return { sessionId: args.sessionId, tabId: tab.tabId, set: args.cookies.length, names: args.cookies.map((c) => c.name) };
}

export async function handleClearCookies(
  store: SessionStore,
  args: TabArgs & { names?: string[] },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const cookies = await tab.page.cookies();
  const doomed = args.names?.length ? cookies.filter((c) => args.names?.includes(c.name)) : cookies;
  if (doomed.length > 0) {
    await tab.page.deleteCookie(...doomed.map((c) => ({ name: c.name, domain: c.domain, path: c.path })));
  }
  return { sessionId: args.sessionId, tabId: tab.tabId, removed: doomed.length };
}

export async function handleGetStorage(
  store: SessionStore,
  args: TabArgs & { area?: 'local' | 'session'; key?: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const area = args.area ?? 'local';
  try {
    const result = await tab.page.evaluate(storageGetFn, { area, key: args.key, max: 100 });
    return { sessionId: args.sessionId, tabId: tab.tabId, area, url: currentTabUrl(tab), ...result };
  } catch (err) {
    throw new Error(`Web storage is not available on this page: ${message(err)}`);
  }
}

export async function handleSetStorage(
  store: SessionStore,
  args: TabArgs & { area?: 'local' | 'session'; key: string; value?: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const area = args.area ?? 'local';
  try {
    await tab.page.evaluate(storageSetFn, { area, key: args.key, value: args.value });
  } catch (err) {
    throw new Error(`Web storage is not available on this page: ${message(err)}`);
  }
  return { sessionId: args.sessionId, tabId: tab.tabId, area, key: args.key, removed: args.value === undefined };
}

export async function handleSetViewport(
  store: SessionStore,
  args: TabArgs & { width: number; height: number; deviceScaleFactor?: number; isMobile?: boolean; hasTouch?: boolean },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  await tab.page.setViewport({
    width: args.width,
    height: args.height,
    deviceScaleFactor: args.deviceScaleFactor ?? 1,
    isMobile: Boolean(args.isMobile),
    hasTouch: Boolean(args.hasTouch),
  });
  await refreshTab(tab, 'set_viewport');
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    viewport: { width: args.width, height: args.height, deviceScaleFactor: args.deviceScaleFactor ?? 1, isMobile: Boolean(args.isMobile), hasTouch: Boolean(args.hasTouch) },
  };
}

export async function handleEmulate(
  store: SessionStore,
  args: TabArgs & {
    device?: string;
    userAgent?: string;
    timezoneId?: string;
    colorScheme?: 'light' | 'dark';
    locale?: string;
    blockResources?: BlockableResourceType[];
  },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  const applied: string[] = [];

  if (args.device) {
    const descriptor = (KnownDevices as Record<string, unknown>)[args.device];
    if (!descriptor) {
      const examples = Object.keys(KnownDevices).slice(0, 10).join(', ');
      throw new Error(`Unknown device "${args.device}". Names are case-sensitive, for example: ${examples}.`);
    }
    await tab.page.emulate(descriptor as Parameters<typeof tab.page.emulate>[0]);
    applied.push(`device=${args.device}`);
  }
  if (args.userAgent) {
    await tab.page.setUserAgent(args.userAgent);
    applied.push('userAgent');
  }
  if (args.timezoneId) {
    try {
      await tab.page.emulateTimezone(args.timezoneId);
    } catch {
      throw new Error(`"${args.timezoneId}" is not a valid IANA time zone (for example Europe/Berlin).`);
    }
    applied.push(`timezoneId=${args.timezoneId}`);
  }
  if (args.colorScheme) {
    await tab.page.emulateMediaFeatures([{ name: 'prefers-color-scheme', value: args.colorScheme }]);
    applied.push(`colorScheme=${args.colorScheme}`);
  }
  if (args.locale) {
    const primary = args.locale;
    const base = primary.includes('-') ? primary.split('-')[0] : null;
    const langs = base ? [primary, base] : [primary];
    const acceptLang = base ? `${primary},${base};q=0.9` : primary;
    await tab.page.setExtraHTTPHeaders({ 'Accept-Language': acceptLang });
    await tab.page.evaluateOnNewDocument(
      (loc: string, list: string[]) => {
        try {
          Object.defineProperty(navigator, 'language', { get: () => loc, configurable: true });
          Object.defineProperty(navigator, 'languages', { get: () => list, configurable: true });
        } catch {
          // Ignore if non-configurable in the page context.
        }
      },
      primary,
      langs,
    );
    applied.push(`locale=${primary}`);
  }
  if (args.blockResources) {
    tab.guard.setBlockedResources(args.blockResources);
    applied.push(`blockResources=${args.blockResources.length > 0 ? args.blockResources.join(',') : 'none'}`);
  }
  await refreshTab(tab, 'emulate');
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    applied,
    ...(args.locale ? { note: 'navigator.language and navigator.languages take effect on the next navigation or reload; Accept-Language applies immediately.' } : {}),
  };
}
