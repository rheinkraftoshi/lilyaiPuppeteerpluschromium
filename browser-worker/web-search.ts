import { RuntimeConfig } from '../shared/runtime-config.js';
import { validateNavigationTarget } from '../shared/ssrf-url-validator.js';

export interface SearchResultItem {
  title: string;
  url: string;
  snippet: string;
  displayUrl: string;
}

export interface WebSearchArgs {
  query: string;
  maxResults?: number;
  region?: string;
  safeSearch?: 'off' | 'moderate' | 'strict';
}

const MAX_RESPONSE_BYTES = 1_500_000;
const SEARCH_TIMEOUT_MS = 12_000;
const USER_AGENT = 'LilyAi-Browser-MCP/1.2 (+https://github.com/rheinkraftoshi/lilyaiPuppeteerpluschromium)';

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&#(\d+);/g, (m, n) => {
      const cp = Number(n);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    })
    .replace(/&#x([0-9a-f]+);/gi, (m, h) => {
      const cp = Number.parseInt(h, 16);
      return cp >= 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : m;
    });
}

function stripTags(html: string): string {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function unwrapDuckDuckGoUrl(rawHref: string): string | null {
  const decoded = decodeHtmlEntities(rawHref.trim());
  const normalized = decoded.startsWith('//') ? `https:${decoded}` : decoded;
  try {
    const parsed = new URL(normalized, 'https://html.duckduckgo.com');
    const uddg = parsed.searchParams.get('uddg');
    const candidate = uddg ? decodeURIComponent(uddg) : parsed.href;
    const check = validateNavigationTarget(candidate, false);
    return check.allowed && check.normalizedUrl ? check.normalizedUrl : null;
  } catch {
    return null;
  }
}

export function parseDuckDuckGoHtml(html: string, maxResults: number): SearchResultItem[] {
  const results: SearchResultItem[] = [];
  const seen = new Set<string>();
  const blockRegex = /<div[^>]*class="[^"]*result__body[^"]*"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/gi;

  let blockMatch: RegExpExecArray | null;
  while (results.length < maxResults && (blockMatch = blockRegex.exec(html)) !== null) {
    const block = blockMatch[1];
    const linkMatch = /<a[^>]*class="[^"]*result__a[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i.exec(block);
    if (!linkMatch) continue;
    const url = unwrapDuckDuckGoUrl(linkMatch[1]);
    if (!url || seen.has(url)) continue;
    seen.add(url);

    const snippetMatch = /<(?:a|div)[^>]*class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/(?:a|div)>/i.exec(block);
    const title = stripTags(linkMatch[2]).slice(0, 200);
    const snippet = snippetMatch ? stripTags(snippetMatch[1]).slice(0, 400) : '';
    let displayUrl = url;
    try {
      const u = new URL(url);
      displayUrl = `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 120);
    } catch {
      // Keep original URL string
    }
    if (title) results.push({ title, url, snippet, displayUrl });
  }
  return results;
}

async function fetchTextLimited(url: string, headers: Record<string, string>): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SEARCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { headers, signal: controller.signal, redirect: 'follow' });
    if (!res.ok) throw new Error(`Search endpoint returned HTTP ${res.status}.`);
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_RESPONSE_BYTES) throw new Error('Search response exceeded size limit.');
    return new TextDecoder('utf-8').decode(buf);
  } finally {
    clearTimeout(timer);
  }
}

async function searchViaSearxng(baseUrl: string, args: WebSearchArgs, maxResults: number): Promise<SearchResultItem[]> {
  let endpoint: URL;
  try {
    endpoint = new URL('/search', baseUrl);
  } catch {
    throw new Error('SEARCH_ENDPOINT_URL is not a valid HTTP(S) URL.');
  }
  if (endpoint.protocol !== 'http:' && endpoint.protocol !== 'https:') {
    throw new Error('SEARCH_ENDPOINT_URL must use http:// or https://.');
  }
  endpoint.searchParams.set('q', args.query);
  endpoint.searchParams.set('format', 'json');
  if (args.region) endpoint.searchParams.set('language', args.region);
  const safeMap = { off: '0', moderate: '1', strict: '2' };
  endpoint.searchParams.set('safesearch', safeMap[args.safeSearch ?? 'moderate']);

  const body = await fetchTextLimited(endpoint.toString(), { Accept: 'application/json', 'User-Agent': USER_AGENT });
  const parsed = JSON.parse(body) as { results?: Array<{ title?: string; url?: string; content?: string }> };
  const out: SearchResultItem[] = [];
  for (const item of parsed.results ?? []) {
    if (out.length >= maxResults) break;
    const rawUrl = typeof item.url === 'string' ? item.url : '';
    const check = validateNavigationTarget(rawUrl, false);
    if (!check.allowed || !check.normalizedUrl) continue;
    const u = new URL(check.normalizedUrl);
    out.push({
      title: String(item.title ?? '').trim().slice(0, 200),
      url: check.normalizedUrl,
      snippet: String(item.content ?? '').trim().slice(0, 400),
      displayUrl: `${u.hostname}${u.pathname === '/' ? '' : u.pathname}`.slice(0, 120),
    });
  }
  return out;
}

export async function handleSearch(config: RuntimeConfig, args: WebSearchArgs): Promise<Record<string, unknown>> {
  const maxResults = args.maxResults ?? 8;
  const safeSearch = args.safeSearch ?? 'moderate';

  if (config.searchEndpointUrl) {
    const results = await searchViaSearxng(config.searchEndpointUrl, args, maxResults);
    return { provider: 'searxng', query: args.query, region: args.region ?? null, count: results.length, results };
  }

  const kpMap = { off: '-2', moderate: '-1', strict: '1' };
  const ddgUrl = new URL('https://html.duckduckgo.com/html/');
  ddgUrl.searchParams.set('q', args.query);
  ddgUrl.searchParams.set('kp', kpMap[safeSearch]);
  if (args.region) ddgUrl.searchParams.set('kl', args.region);

  const html = await fetchTextLimited(ddgUrl.toString(), {
    Accept: 'text/html',
    'Accept-Language': args.region ? `${args.region},en;q=0.7` : 'en-US,en;q=0.8',
    'User-Agent': USER_AGENT,
  });
  const results = parseDuckDuckGoHtml(html, maxResults);
  return {
    provider: 'duckduckgo',
    query: args.query,
    region: args.region ?? null,
    count: results.length,
    results,
  };
}
