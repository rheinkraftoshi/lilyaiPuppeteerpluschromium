import { SessionStore, currentTabUrl, refreshTab } from './session-store.js';

export interface PageMetadataPayload {
  canonicalUrl: string | null;
  title: string;
  description: string | null;
  language: string | null;
  direction: 'ltr' | 'rtl';
  charset: string | null;
  favicon: string | null;
  og: Record<string, string>;
  twitter: Record<string, string>;
  wordCount: number;
  readingTimeMinutes: number;
  excerpt: string | null;
  headings: Array<{ level: number; text: string }>;
}

/** Plain JS function string so tsx/esbuild never injects __name helpers inside Chromium. */
const extractMetadataFn: () => PageMetadataPayload = new Function(`return (() => {
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const meta = (selector) => {
    const el = document.querySelector(selector);
    return el ? clean(el.getAttribute('content')) : '';
  };
  const absUrl = (raw) => {
    if (!raw) return null;
    try {
      const resolved = new URL(raw, document.baseURI).href;
      return /^https?:/i.test(resolved) ? resolved.slice(0, 500) : null;
    } catch { return null; }
  };

  const og = {};
  for (const key of ['title', 'description', 'image', 'type', 'site_name', 'url']) {
    const val = meta('meta[property="og:' + key + '"]');
    if (val) og[key === 'site_name' ? 'siteName' : key] = val.slice(0, 400);
  }
  const twitter = {};
  for (const key of ['card', 'title', 'description', 'image']) {
    const val = meta('meta[name="twitter:' + key + '"]') || meta('meta[property="twitter:' + key + '"]');
    if (val) twitter[key] = val.slice(0, 400);
  }

  const canonicalEl = document.querySelector('link[rel="canonical"]');
  const iconEl = document.querySelector('link[rel="icon"], link[rel="shortcut icon"]');
  const bodyText = clean(document.body ? (document.body.innerText || document.body.textContent) : '');
  const words = bodyText ? bodyText.split(' ').length : 0;

  let excerpt = '';
  const root = document.querySelector('main, article, [role="main"]') || document.body;
  if (root) {
    for (const p of Array.from(root.querySelectorAll('p'))) {
      const text = clean(p.innerText || p.textContent);
      if (text.length >= 40) { excerpt = text.slice(0, 400); break; }
    }
  }
  if (!excerpt && bodyText) excerpt = bodyText.slice(0, 400);

  const headings = [];
  for (const h of Array.from(document.querySelectorAll('h1, h2')).slice(0, 12)) {
    const text = clean(h.innerText || h.textContent);
    if (text) headings.push({ level: Number(h.tagName[1]), text: text.slice(0, 140) });
  }

  const dirAttr = (document.documentElement.getAttribute('dir') || '').toLowerCase();
  const computedDir = document.body ? window.getComputedStyle(document.body).direction : 'ltr';
  const direction = dirAttr === 'rtl' || computedDir === 'rtl' ? 'rtl' : 'ltr';

  return {
    canonicalUrl: absUrl(canonicalEl ? canonicalEl.getAttribute('href') : ''),
    title: clean(document.title).slice(0, 300),
    description: meta('meta[name="description"]').slice(0, 500) || og.description || null,
    language: clean(document.documentElement.getAttribute('lang')).slice(0, 32) || null,
    direction,
    charset: document.characterSet || null,
    favicon: absUrl(iconEl ? iconEl.getAttribute('href') : ''),
    og,
    twitter,
    wordCount: words,
    readingTimeMinutes: words > 0 ? Math.max(1, Math.ceil(words / 220)) : 0,
    excerpt: excerpt || null,
    headings,
  };
});`)() as () => PageMetadataPayload;

export async function handleGetMetadata(
  store: SessionStore,
  args: { sessionId: string; tabId?: string },
): Promise<Record<string, unknown>> {
  const { tab } = store.getTab(args.sessionId, args.tabId);
  await refreshTab(tab);
  const metadata = await tab.page.evaluate(extractMetadataFn);
  return {
    sessionId: args.sessionId,
    tabId: tab.tabId,
    url: currentTabUrl(tab),
    ...metadata,
  };
}
