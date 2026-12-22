/**
 * Scripts that run inside the page.
 *
 * They are kept as plain JavaScript source strings and turned into real functions with
 * `new Function`, so Function.prototype.toString() returns exactly this source. That matters:
 * Puppeteer serialises a function by calling toString(), and tsx/esbuild would otherwise inject
 * `__name(...)` helpers into named inner functions, which do not exist inside the page.
 */
function compile<T extends (...args: any[]) => any>(source: string): T {
  return new Function(`return (${source});`)() as T;
}

export const REF_ATTR = 'data-lily-ref';

export interface SnapshotElement {
  ref: string;
  role: string;
  tag: string;
  name: string;
  type?: string;
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  href?: string;
  inViewport: boolean;
  inShadow?: boolean;
  frame?: string;
  rect: { x: number; y: number; w: number; h: number };
}

export interface SnapshotResult {
  elements: SnapshotElement[];
  total: number;
  viewport: { width: number; height: number; scrollY: number; scrollHeight: number };
}

/** Labels visible interactive elements (including open shadow roots) with data-lily-ref="eN" and describes them. */
export const snapshotFn = compile<(args: { max: number; prefix?: string; startIndex?: number }) => SnapshotResult>(`(args) => {
  const ATTR = '${REF_ATTR}';
  const selector = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, ' +
    '[role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="tab"], [role="menuitem"], ' +
    '[role="option"], [role="switch"], [role="combobox"], [role="textbox"], [contenteditable=""], ' +
    '[contenteditable="true"], [onclick], [tabindex]:not([tabindex="-1"])';
  const clean = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const prefix = args.prefix || 'e';
  const startIndex = args.startIndex || 0;
  const elements = [];
  const seen = new Set();
  let total = 0;

  function clearRefs(root) {
    if (!root || !root.querySelectorAll) return;
    root.querySelectorAll('[' + ATTR + ']').forEach((el) => el.removeAttribute(ATTR));
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.shadowRoot) clearRefs(el.shadowRoot);
    }
  }
  clearRefs(document);

  function collect(root, inShadow) {
    if (!root || !root.querySelectorAll) return;
    for (const el of Array.from(root.querySelectorAll(selector))) {
      if (seen.has(el)) continue;
      seen.add(el);
      const rect = el.getBoundingClientRect();
      const style = window.getComputedStyle(el);
      if (rect.width <= 0 || rect.height <= 0 || style.visibility === 'hidden' || style.display === 'none') continue;
      total += 1;
      if (elements.length >= args.max) continue;

      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute('type') || '').toLowerCase();
      let role = el.getAttribute('role');
      if (!role) {
        if (tag === 'a') role = 'link';
        else if (tag === 'button' || tag === 'summary') role = 'button';
        else if (tag === 'input' && ['button', 'submit', 'reset', 'image'].includes(type)) role = 'button';
        else if (tag === 'input' && type === 'checkbox') role = 'checkbox';
        else if (tag === 'input' && type === 'radio') role = 'radio';
        else if (tag === 'input' && type === 'range') role = 'slider';
        else if (tag === 'input' && type === 'file') role = 'file-input';
        else if (tag === 'input' || tag === 'textarea') role = 'textbox';
        else if (tag === 'select') role = 'combobox';
        else role = 'generic';
      }

      let name = clean(el.getAttribute('aria-label'));
      if (!name && el.getAttribute('aria-labelledby')) {
        name = clean(el.getAttribute('aria-labelledby').split(/\\s+/).map((id) => {
          const n = root.getElementById ? root.getElementById(id) : document.getElementById(id);
          return n ? n.textContent : '';
        }).join(' '));
      }
      if (!name && el.labels && el.labels.length) {
        name = clean(Array.from(el.labels).map((l) => l.textContent).join(' '));
      }
      if (!name && tag === 'input' && ['button', 'submit', 'reset'].includes(type)) name = clean(el.value);
      if (!name) name = clean(el.innerText || el.textContent);
      if (!name) {
        const img = el.querySelector('img');
        name = clean(el.getAttribute('placeholder') || el.getAttribute('title') || el.getAttribute('alt') || (img && img.getAttribute('alt')));
      }
      if (!name && tag === 'input') name = clean(el.getAttribute('name'));

      const ref = prefix + (startIndex + elements.length + 1);
      el.setAttribute(ATTR, ref);

      const item = {
        ref,
        role,
        tag,
        name: name.slice(0, 100),
        inViewport: rect.bottom > 0 && rect.right > 0 && rect.top < vh && rect.left < vw,
        rect: { x: Math.round(rect.x), y: Math.round(rect.y), w: Math.round(rect.width), h: Math.round(rect.height) },
      };
      if (inShadow) item.inShadow = true;
      if (type) item.type = type;
      if (el.disabled) item.disabled = true;
      if (tag === 'a' && /^https?:/i.test(el.href)) item.href = el.href.slice(0, 300);
      if (tag === 'input' && (type === 'checkbox' || type === 'radio')) item.checked = Boolean(el.checked);
      else if (tag === 'select') {
        const opt = el.options[el.selectedIndex];
        if (opt) item.value = clean(opt.textContent).slice(0, 100);
      } else if ((tag === 'input' || tag === 'textarea') && type !== 'password' && type !== 'file') {
        if (el.value) item.value = String(el.value).slice(0, 100);
      } else if (type === 'password' && el.value) {
        item.value = '[hidden]';
      }
      elements.push(item);
    }
    for (const el of Array.from(root.querySelectorAll('*'))) {
      if (el.shadowRoot) collect(el.shadowRoot, true);
    }
  }
  collect(document, false);

  return {
    elements,
    total,
    viewport: { width: vw, height: vh, scrollY: Math.round(window.scrollY), scrollHeight: document.documentElement.scrollHeight },
  };
}`);

/** Draws labelled boxes over the given elements (viewport coordinates); returns how many were drawn. */
export const annotateFn = compile<(args: { items: Array<{ ref: string; x: number; y: number; w: number; h: number }> }) => number>(`(args) => {
  const old = document.getElementById('__lily_annotations');
  if (old) old.remove();
  const root = document.createElement('div');
  root.id = '__lily_annotations';
  root.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;z-index:2147483647;pointer-events:none;';
  for (const it of args.items) {
    const box = document.createElement('div');
    box.style.cssText = 'position:absolute;box-sizing:border-box;border:2px solid #e11d48;left:' + it.x + 'px;top:' + it.y + 'px;width:' + it.w + 'px;height:' + it.h + 'px;';
    const tag = document.createElement('span');
    tag.textContent = it.ref;
    tag.style.cssText = 'position:absolute;left:-2px;top:-16px;background:#e11d48;color:#fff;font:bold 11px/14px monospace;padding:0 3px;';
    box.appendChild(tag);
    root.appendChild(box);
  }
  document.documentElement.appendChild(root);
  return args.items.length;
}`);

export const removeAnnotationsFn = compile<() => void>(`() => {
  const el = document.getElementById('__lily_annotations');
  if (el) el.remove();
}`);

export interface LinkItem {
  text: string;
  href: string;
  external: boolean;
}

export const linksFn = compile<(root: Element, args: { max: number; sameOriginOnly: boolean }) => { links: LinkItem[]; total: number }>(`(root, args) => {
  const origin = location.origin;
  const seen = new Set();
  const links = [];
  let total = 0;
  for (const a of Array.from(root.querySelectorAll('a[href]'))) {
    let href;
    try { href = new URL(a.getAttribute('href'), document.baseURI).href; } catch (e) { continue; }
    if (!/^https?:/i.test(href)) continue;
    const style = window.getComputedStyle(a);
    if (style.display === 'none' || style.visibility === 'hidden') continue;
    const external = new URL(href).origin !== origin;
    if (args.sameOriginOnly && external) continue;
    const text = (a.innerText || a.getAttribute('aria-label') || a.getAttribute('title') || '').replace(/\\s+/g, ' ').trim().slice(0, 120);
    const key = href + '|' + text;
    if (seen.has(key)) continue;
    seen.add(key);
    total += 1;
    if (links.length < args.max) links.push({ text, href: href.slice(0, 500), external });
  }
  return { links, total };
}`);

export const markdownFn = compile<(root: Element, args: { maxLength: number; includeLinks: boolean; mainOnly: boolean }) => { markdown: string; truncated: boolean; length: number }>(`(root, args) => {
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT', 'EMBED', 'HEAD', 'SELECT', 'OPTION', 'INPUT', 'TEXTAREA']);
  const NOISE = new Set(['NAV', 'FOOTER', 'ASIDE']);
  let start = root;
  if (args.mainOnly && root === document.body) {
    start = document.querySelector('main, article, [role="main"]') || root;
    if (start === root) {
      let best = root;
      let bestScore = 0;
      for (const candidate of Array.from(document.querySelectorAll('section, div'))) {
        if (NOISE.has(candidate.tagName.toUpperCase())) continue;
        const pCount = candidate.querySelectorAll(':scope > p').length;
        if (pCount === 0) continue;
        const textLen = (candidate.innerText || '').trim().length;
        const linkLen = Array.from(candidate.querySelectorAll('a')).reduce((sum, a) => sum + (a.innerText || '').length, 0);
        const score = textLen - linkLen * 0.8 + pCount * 40;
        if (score > bestScore) { bestScore = score; best = candidate; }
      }
      if (bestScore >= 180) start = best;
    }
  }
  const collapse = (s) => s.replace(/\\s+/g, ' ');

  function walk(node, depth) {
    if (node.nodeType === 3) return collapse(node.nodeValue || '');
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toUpperCase();
    if (SKIP.has(tag)) return '';
    if (node.getAttribute('aria-hidden') === 'true') return '';
    if (args.mainOnly && NOISE.has(tag) && node !== start) return '';
    const style = window.getComputedStyle(node);
    if (style.display === 'none' || style.visibility === 'hidden') return '';
    const kids = () => Array.from(node.childNodes).map((c) => walk(c, depth)).join('');

    if (/^H[1-6]$/.test(tag)) return '\\n\\n' + '#'.repeat(Number(tag[1])) + ' ' + kids().trim() + '\\n\\n';
    switch (tag) {
      case 'P': return '\\n\\n' + kids().trim() + '\\n\\n';
      case 'BR': return '\\n';
      case 'HR': return '\\n\\n---\\n\\n';
      case 'DIV': case 'SECTION': case 'ARTICLE': case 'MAIN': case 'HEADER': case 'FORM': case 'FIGURE': case 'FIGCAPTION': case 'DETAILS': case 'SUMMARY':
        return '\\n' + kids() + '\\n';
      case 'STRONG': case 'B': { const t = kids().trim(); return t ? '**' + t + '**' : ''; }
      case 'EM': case 'I': { const t = kids().trim(); return t ? '*' + t + '*' : ''; }
      case 'CODE': { const t = node.textContent || ''; return t ? '\`' + t.trim() + '\`' : ''; }
      case 'PRE': return '\\n\\n\`\`\`\\n' + (node.innerText || node.textContent || '').replace(/\\s+$/, '') + '\\n\`\`\`\\n\\n';
      case 'BLOCKQUOTE': return '\\n\\n' + kids().trim().split('\\n').map((l) => '> ' + l).join('\\n') + '\\n\\n';
      case 'A': {
        const t = kids().trim();
        const href = node.href || '';
        return args.includeLinks && t && /^https?:/i.test(href) ? '[' + t + '](' + href + ')' : t;
      }
      case 'IMG': return node.alt ? '[image: ' + node.alt + ']' : '';
      case 'UL': case 'OL': {
        const ordered = tag === 'OL';
        const items = Array.from(node.children).filter((c) => c.tagName === 'LI').map((li, i) => {
          const body = Array.from(li.childNodes).map((c) => walk(c, depth + 1)).join('').trim();
          return '  '.repeat(depth) + (ordered ? (i + 1) + '. ' : '- ') + body;
        });
        return '\\n' + items.join('\\n') + '\\n';
      }
      case 'TABLE': {
        const rows = Array.from(node.querySelectorAll('tr')).map((tr) =>
          Array.from(tr.children).map((c) => walk(c, 0).replace(/\\|/g, '\\\\|').replace(/\\s+/g, ' ').trim()).join(' | '));
        if (!rows.length) return '';
        const cols = rows[0].split(' | ').length;
        return '\\n\\n| ' + rows[0] + ' |\\n|' + ' --- |'.repeat(cols) + '\\n' + rows.slice(1).map((r) => '| ' + r + ' |').join('\\n') + '\\n\\n';
      }
      default: return kids();
    }
  }

  let markdown = walk(start, 0).replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();
  const length = markdown.length;
  const truncated = length > args.maxLength;
  if (truncated) markdown = markdown.slice(0, args.maxLength);
  return { markdown, truncated, length };
}`);

export const storageGetFn = compile<(args: { area: 'local' | 'session'; key?: string; max: number }) => Record<string, unknown>>(`(args) => {
  const store = args.area === 'local' ? window.localStorage : window.sessionStorage;
  if (args.key) return { key: args.key, value: store.getItem(args.key) };
  const entries = {};
  for (let i = 0; i < store.length && i < args.max; i++) {
    const k = store.key(i);
    entries[k] = String(store.getItem(k)).slice(0, 2000);
  }
  return { entries, count: store.length };
}`);

export const storageSetFn = compile<(args: { area: 'local' | 'session'; key: string; value?: string }) => boolean>(`(args) => {
  const store = args.area === 'local' ? window.localStorage : window.sessionStorage;
  if (args.value === undefined || args.value === null) store.removeItem(args.key);
  else store.setItem(args.key, args.value);
  return true;
}`);

/** Sets a value through the native setter and fires input/change (for date, color and range inputs). */
export const setValueFn = compile<(el: Element, value: string) => void>(`(el, value) => {
  const proto = Object.getPrototypeOf(el);
  const desc = Object.getOwnPropertyDescriptor(proto, 'value');
  if (desc && desc.set) desc.set.call(el, value); else el.value = value;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
}`);
