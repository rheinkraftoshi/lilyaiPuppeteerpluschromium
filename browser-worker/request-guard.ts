import dns from 'node:dns/promises';
import net from 'node:net';
import type { HTTPRequest, Page } from 'puppeteer-core';
import { isPrivateAddress, validateNavigationTarget } from '../shared/ssrf-url-validator.js';
import { SANDBOX_HOST, resolveSandboxByPath, rewriteSandboxHtml } from './sandbox-pages.js';

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

export type BlockableResourceType = 'image' | 'media' | 'font' | 'stylesheet';

export interface PageGuard {
  /** Returns (and clears) the reason the last top-level navigation was blocked, if any. */
  takeBlocked(): string | null;
  reset(): void;
  setBlockedResources(types: BlockableResourceType[]): void;
}

export interface GuardOptions {
  allowLocalSandbox: boolean;
  blockHeavyResources?: boolean;
  blockWebSockets?: boolean;
  allowPopupsAsTabs?: boolean;
  /** Called when a popup/target="_blank" opens so the session can safely re-open it as a guarded tab. */
  onPopupUrl?: (url: string) => void;
  /** Called for blocked sub-resource requests (top-level blocks surface as thrown errors instead). */
  onSubresourceBlocked?: () => void;
}

const DNS_CACHE_TTL_MS = 60_000;
const DNS_BLOCK_TTL_MS = 300_000;
const dnsCache = new Map<string, { publicOnly: boolean; at: number; ttl: number }>();

const TRACKER_HOST_SUFFIXES = [
  'doubleclick.net',
  'googlesyndication.com',
  'google-analytics.com',
  'googletagmanager.com',
  'connect.facebook.net',
  'scorecardresearch.com',
  'taboola.com',
  'outbrain.com',
];

function isTrackerHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return TRACKER_HOST_SUFFIXES.some((suffix) => lower === suffix || lower.endsWith(`.${suffix}`));
}

async function hostResolvesPublicOnly(hostname: string): Promise<boolean> {
  const bare = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) return !isPrivateAddress(bare);

  const cached = dnsCache.get(bare);
  if (cached && Date.now() - cached.at < cached.ttl) return cached.publicOnly;

  let publicOnly = true;
  try {
    const addresses = await dns.lookup(bare, { all: true, verbatim: true });
    publicOnly = addresses.every((a) => !isPrivateAddress(a.address));
  } catch {
    // Unresolvable names simply fail inside Chromium; nothing to leak.
    publicOnly = true;
  }
  dnsCache.set(bare, { publicOnly, at: Date.now(), ttl: publicOnly ? DNS_CACHE_TTL_MS : DNS_BLOCK_TTL_MS });
  return publicOnly;
}

/**
 * Intercepts every request the page makes (top-level navigations, redirect hops, sub-resources)
 * and applies SSRF policy, optional heavy-resource/tracker blocking, WebSocket guards, and
 * post-connect remoteAddress verification against DNS rebinding.
 */
export async function installRequestGuard(page: Page, options: GuardOptions): Promise<PageGuard> {
  let blockedReason: string | null = null;
  const blockedResources = new Set<string>(options.blockHeavyResources ? ['image', 'media'] : []);

  if (options.blockWebSockets !== false) {
    await page.evaluateOnNewDocument(() => {
      const BlockedWebSocket = function () {
        throw new DOMException('WebSocket connections are disabled by server egress policy.', 'SecurityError');
      };
      Object.defineProperty(globalThis, 'WebSocket', {
        value: BlockedWebSocket,
        writable: false,
        configurable: false,
      });
    });
  }

  await page.setRequestInterception(true);

  const decide = async (request: HTTPRequest): Promise<void> => {
    const rawUrl = request.url();
    const isTopLevel = request.isNavigationRequest() && request.frame() === page.mainFrame();

    const block = async (reason: string) => {
      if (isTopLevel) blockedReason = reason;
      else options.onSubresourceBlocked?.();
      await request.abort('blockedbyclient');
    };

    if (/^(data|blob|about):/i.test(rawUrl)) {
      await request.continue();
      return;
    }

    let parsed: URL;
    try {
      parsed = new URL(rawUrl);
    } catch {
      await block('Invalid URL.');
      return;
    }

    if (parsed.hostname.toLowerCase() === SANDBOX_HOST) {
      const sandbox = options.allowLocalSandbox ? resolveSandboxByPath(parsed.pathname) : null;
      if (!sandbox) {
        await request.respond({ status: 404, contentType: 'text/plain', body: 'Sandbox page not found.' });
        return;
      }
      await request.respond({
        status: 200,
        contentType: 'text/html; charset=utf-8',
        body: rewriteSandboxHtml(sandbox.html),
      });
      return;
    }

    const check = validateNavigationTarget(rawUrl, false);
    if (!check.allowed) {
      await block(check.reason ?? 'Request blocked by SSRF policy.');
      return;
    }

    if (!isTopLevel && (blockedResources.has(request.resourceType()) || (options.blockHeavyResources && isTrackerHost(parsed.hostname)))) {
      await request.abort('blockedbyclient');
      return;
    }

    if (!(await hostResolvesPublicOnly(parsed.hostname))) {
      await block(`Hostname "${parsed.hostname}" resolves to a private or reserved address.`);
      return;
    }

    await request.continue();
  };

  page.on('request', (request) => {
    if (request.isInterceptResolutionHandled()) return;
    decide(request).catch(() => {
      // The request may already be gone (page closed or navigated away); nothing to do.
    });
  });

  // Active DNS-rebinding check: verify the actual connected remote IP after Chromium resolves DNS.
  page.on('response', (response) => {
    const rawUrl = response.url();
    if (/^(data|blob|about):/i.test(rawUrl)) return;
    const remoteIp = response.remoteAddress()?.ip;
    if (!remoteIp) return;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.hostname.toLowerCase() === SANDBOX_HOST) return;
      if (isPrivateAddress(remoteIp)) {
        dnsCache.set(parsed.hostname.toLowerCase(), { publicOnly: false, at: Date.now(), ttl: DNS_BLOCK_TTL_MS });
        const reason = `DNS rebinding detected: "${parsed.hostname}" connected to private address ${remoteIp}.`;
        if (response.request().isNavigationRequest() && response.frame() === page.mainFrame()) {
          blockedReason = reason;
          void page.goto('about:blank').catch(() => undefined);
        } else {
          options.onSubresourceBlocked?.();
        }
      }
    } catch {
      // Ignore malformed response URLs.
    }
  });

  // Never leave an unguarded popup running: close it immediately and optionally re-open as a guarded tab.
  page.on('popup', (popup) => {
    if (!popup) return;
    const popupUrl = popup.url();
    void popup.close().catch(() => undefined);
    if (!options.allowPopupsAsTabs || !options.onPopupUrl || !popupUrl) return;
    if (popupUrl === 'about:blank') return;
    const check = validateNavigationTarget(popupUrl, options.allowLocalSandbox);
    if (check.allowed && check.normalizedUrl) {
      options.onPopupUrl(check.normalizedUrl);
    }
  });

  return {
    takeBlocked() {
      const reason = blockedReason;
      blockedReason = null;
      return reason;
    },
    reset() {
      blockedReason = null;
    },
    setBlockedResources(types: BlockableResourceType[]) {
      blockedResources.clear();
      for (const t of types) blockedResources.add(t);
    },
  };
}
