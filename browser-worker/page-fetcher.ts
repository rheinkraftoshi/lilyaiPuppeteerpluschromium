import * as cheerio from 'cheerio';
import { validateNavigationTarget } from '../shared/ssrf-url-validator.js';
import { resolveSandboxPage } from './sandbox-pages.js';

export interface FetchedPageResult {
  finalUrl: string;
  title: string;
  html: string;
  statusCode: number;
}

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

export async function fetchValidatedPage(
  targetUrl: string,
  timeoutMs: number,
  allowLocalSandbox: boolean,
): Promise<FetchedPageResult> {
  const initialCheck = validateNavigationTarget(targetUrl, allowLocalSandbox);
  if (!initialCheck.allowed || !initialCheck.normalizedUrl) {
    throw new SsrfBlockedError(initialCheck.reason || 'Navigation target blocked.');
  }

  let currentUrl = initialCheck.normalizedUrl;
  if (currentUrl.startsWith('sandbox://')) {
    const page = resolveSandboxPage(currentUrl);
    if (!page) {
      throw new Error(`Unknown sandbox page "${currentUrl}".`);
    }
    return { finalUrl: page.url, title: page.title, html: page.html, statusCode: 200 };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    let redirects = 0;
    while (redirects <= 5) {
      const check = validateNavigationTarget(currentUrl, false);
      if (!check.allowed || !check.normalizedUrl) {
        throw new SsrfBlockedError(check.reason || 'Redirect target blocked.');
      }

      const response = await fetch(check.normalizedUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'user-agent': 'LilyAi-Browser-MCP/1.0 (+https://lilyai.local)',
          accept: 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error(`Redirect (${response.status}) missing Location header.`);
        }
        currentUrl = new URL(location, check.normalizedUrl).toString();
        redirects += 1;
        continue;
      }

      if (!response.ok) {
        throw new Error(`HTTP ${response.status} ${response.statusText} while fetching ${check.normalizedUrl}`);
      }

      const rawText = await response.text();
      const contentType = response.headers.get('content-type') || '';
      const html = contentType.includes('html')
        ? rawText
        : `<!doctype html><html><head><title>${escapeHtml(check.normalizedUrl)}</title></head><body><pre>${escapeHtml(rawText.slice(0, 50000))}</pre></body></html>`;

      const $ = cheerio.load(html);
      const title = $('title').first().text().trim() || check.normalizedUrl;

      return {
        finalUrl: check.normalizedUrl,
        title,
        html,
        statusCode: response.status,
      };
    }

    throw new Error('Exceeded maximum redirect hops (5).');
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Navigation timed out after ${timeoutMs}ms.`);
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
