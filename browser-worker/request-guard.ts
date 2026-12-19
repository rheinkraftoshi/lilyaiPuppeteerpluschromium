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

export interface PageGuard {
  /** Returns (and clears) the reason the last top-level navigation was blocked, if any. */
  takeBlocked(): string | null;
  reset(): void;
}

export interface GuardOptions {
  allowLocalSandbox: boolean;
  /** Called for blocked sub-resource requests (top-level blocks surface as thrown errors instead). */
  onSubresourceBlocked?: () => void;
}

const DNS_CACHE_TTL_MS = 60_000;
const dnsCache = new Map<string, { publicOnly: boolean; at: number }>();

async function hostResolvesPublicOnly(hostname: string): Promise<boolean> {
  const bare = hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(bare)) return !isPrivateAddress(bare);

  const cached = dnsCache.get(bare);
  if (cached && Date.now() - cached.at < DNS_CACHE_TTL_MS) return cached.publicOnly;

  let publicOnly = true;
  try {
    const addresses = await dns.lookup(bare, { all: true, verbatim: true });
    publicOnly = addresses.every((a) => !isPrivateAddress(a.address));
  } catch {
    // Unresolvable names simply fail inside Chromium; nothing to leak.
    publicOnly = true;
  }
  dnsCache.set(bare, { publicOnly, at: Date.now() });
  return publicOnly;
}

/**
 * Intercepts every request the page makes (top-level navigations, redirect hops, sub-resources)
 * and applies the SSRF policy. Also serves the built-in sandbox:// pages from memory.
 *
 * Known limits: WebSocket/WebRTC traffic is not routed through request interception, and a DNS
 * answer can change between this lookup and Chromium's own lookup (DNS rebinding).
 */
export async function installRequestGuard(page: Page, options: GuardOptions): Promise<PageGuard> {
  let blockedReason: string | null = null;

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

  // Defence in depth next to --block-new-web-contents.
  page.on('popup', (popup) => {
    void popup?.close().catch(() => undefined);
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
  };
}
