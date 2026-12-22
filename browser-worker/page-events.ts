import type { Dialog, Page } from 'puppeteer-core';
import { fromPublicSandboxUrl } from './sandbox-pages.js';

/** An unhandled JavaScript dialog blocks the whole page, so it is resolved automatically after this long. */
const DIALOG_AUTO_RESOLVE_MS = 15_000;

export interface ConsoleEntry {
  time: number;
  type: string;
  text: string;
}

export interface NetworkEntry {
  time: number;
  method: string;
  url: string;
  status: number;
  resourceType: string;
  fromCache?: boolean;
  failure?: string;
}

export interface DialogInfo {
  type: string;
  message: string;
  defaultValue: string;
}

export interface DialogRecord extends DialogInfo {
  openedAt: number;
  resolution: 'pending' | 'accepted' | 'dismissed' | 'auto-accepted' | 'auto-dismissed';
}

/** Drops credentials, the fragment and query values: tokens often travel in query strings. */
export function redactUrl(raw: string): string {
  try {
    const u = new URL(raw);
    const keys = [...u.searchParams.keys()].map((k) => k.slice(0, 40));
    const query = keys.length > 0 ? `?${keys.map((k) => `${k}=…`).join('&')}` : '';
    return fromPublicSandboxUrl(`${u.origin}${u.pathname}${query}`).slice(0, 300);
  } catch {
    return raw.slice(0, 300);
  }
}

export class TabEvents {
  readonly consoleEntries: ConsoleEntry[] = [];
  readonly networkEntries: NetworkEntry[] = [];
  readonly dialogs: DialogRecord[] = [];

  private pending: { dialog: Dialog; record: DialogRecord; timer: NodeJS.Timeout } | null = null;
  private readonly dialogWaiters = new Set<() => void>();

  constructor(private readonly size: number) {}

  pushConsole(entry: ConsoleEntry): void {
    this.consoleEntries.push(entry);
    if (this.consoleEntries.length > this.size) this.consoleEntries.shift();
  }

  pushNetwork(entry: NetworkEntry): void {
    this.networkEntries.push(entry);
    if (this.networkEntries.length > this.size) this.networkEntries.shift();
  }

  get hasPendingDialog(): boolean {
    return this.pending !== null;
  }

  pendingDialogInfo(): DialogInfo | null {
    if (!this.pending) return null;
    const { type, message, defaultValue } = this.pending.record;
    return { type, message, defaultValue };
  }

  /** Called by the page 'dialog' listener. */
  onDialog(dialog: Dialog): void {
    if (this.pending) {
      void dialog.dismiss().catch(() => undefined);
      return;
    }
    const record: DialogRecord = {
      type: dialog.type(),
      message: dialog.message().slice(0, 500),
      defaultValue: dialog.defaultValue().slice(0, 200),
      openedAt: Date.now(),
      resolution: 'pending',
    };
    this.dialogs.push(record);
    if (this.dialogs.length > 20) this.dialogs.shift();

    // alert and beforeunload only inform; confirm and prompt default to "cancel".
    const acceptByDefault = record.type === 'alert' || record.type === 'beforeunload';
    const timer = setTimeout(() => {
      void this.resolveDialog(acceptByDefault ? 'accept' : 'dismiss', undefined, true).catch(() => undefined);
    }, DIALOG_AUTO_RESOLVE_MS);
    timer.unref();

    this.pending = { dialog, record, timer };
    for (const wake of [...this.dialogWaiters]) wake();
  }

  async resolveDialog(action: 'accept' | 'dismiss', promptText?: string, auto = false): Promise<DialogRecord> {
    const current = this.pending;
    if (!current) throw new Error('No JavaScript dialog is currently open on this tab.');
    clearTimeout(current.timer);
    this.pending = null;
    try {
      if (action === 'accept') await current.dialog.accept(promptText);
      else await current.dialog.dismiss();
    } catch (err) {
      // The dialog may already have been closed by navigation; the page is unblocked either way.
      current.record.resolution = action === 'accept' ? 'accepted' : 'dismissed';
      throw err;
    }
    current.record.resolution = auto
      ? action === 'accept'
        ? 'auto-accepted'
        : 'auto-dismissed'
      : action === 'accept'
        ? 'accepted'
        : 'dismissed';
    return current.record;
  }

  /** Resolves when a dialog opens (immediately if one is already open). Call cancel() when done. */
  waitForDialog(): { promise: Promise<void>; cancel: () => void } {
    if (this.pending) return { promise: Promise.resolve(), cancel: () => undefined };
    let wake: () => void = () => undefined;
    const promise = new Promise<void>((resolve) => {
      wake = resolve;
      this.dialogWaiters.add(wake);
    });
    return { promise, cancel: () => void this.dialogWaiters.delete(wake) };
  }

  dispose(): void {
    if (this.pending) clearTimeout(this.pending.timer);
    this.pending = null;
    this.dialogWaiters.clear();
  }
}

export function attachTabEvents(page: Page, bufferSize: number): TabEvents {
  const events = new TabEvents(bufferSize);

  page.on('console', (msg) => {
    const rawType: string = msg.type();
    const type = rawType === 'warning' ? 'warn' : rawType;
    events.pushConsole({ time: Date.now(), type, text: msg.text().slice(0, 500) });
  });

  page.on('pageerror', (err) => {
    const message = err instanceof Error ? err.message : String(err);
    events.pushConsole({ time: Date.now(), type: 'pageerror', text: message.slice(0, 500) });
  });

  page.on('response', (res) => {
    const req = res.request();
    if (/^(data|blob|about):/i.test(res.url())) return;
    events.pushNetwork({
      time: Date.now(),
      method: req.method(),
      url: redactUrl(res.url()),
      status: res.status(),
      resourceType: req.resourceType(),
      fromCache: res.fromCache() || undefined,
    });
  });

  page.on('requestfailed', (req) => {
    if (/^(data|blob|about):/i.test(req.url())) return;
    events.pushNetwork({
      time: Date.now(),
      method: req.method(),
      url: redactUrl(req.url()),
      status: 0,
      resourceType: req.resourceType(),
      failure: req.failure()?.errorText ?? 'failed',
    });
  });

  page.on('dialog', (dialog) => events.onDialog(dialog));

  return events;
}
