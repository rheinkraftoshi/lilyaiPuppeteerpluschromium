import * as cheerio from 'cheerio';
import { BrowserTabState } from '../shared/mcp-protocol-types.js';

function escapeXml(input: string): string {
  return input
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function wrapLines(text: string, maxChars: number, maxLines: number): string[] {
  const words = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    if ((current + ' ' + word).trim().length > maxChars) {
      if (current) lines.push(current);
      current = word;
      if (lines.length >= maxLines) break;
    } else {
      current = (current + ' ' + word).trim();
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  return lines;
}

export function renderTabScreenshot(tab: BrowserTabState, fullPage = false): string {
  const $ = cheerio.load(tab.html);
  $('script, style, noscript').remove();

  const heading = $('h1, h2').first().text().trim() || tab.title;
  const bodyText = $('body').text().replace(/\s+/g, ' ').trim();
  const maxLines = fullPage ? 16 : 10;
  const textLines = wrapLines(bodyText || '(Empty document)', 74, maxLines);

  const formSummary = Object.entries(tab.inputValues)
    .slice(0, 3)
    .map(([k, v]) => `${k}: "${v}"`)
    .join(' | ');

  const height = fullPage ? 520 : 380;
  const lineElements = textLines
    .map(
      (line, idx) =>
        `<text x="36" y="${152 + idx * 21}" fill="#CBD5E1" font-family="monospace" font-size="12">${escapeXml(line)}</text>`,
    )
    .join('');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="${height}" viewBox="0 0 800 ${height}">
  <rect width="800" height="${height}" rx="10" fill="#0F172A"/>
  <rect x="0" y="0" width="800" height="44" rx="10" fill="#1E293B"/>
  <circle cx="24" cy="22" r="6" fill="#EF4444"/>
  <circle cx="44" cy="22" r="6" fill="#F59E0B"/>
  <circle cx="64" cy="22" r="6" fill="#10B981"/>
  <rect x="92" y="10" width="684" height="24" rx="6" fill="#0F172A" stroke="#334155"/>
  <text x="104" y="26" fill="#94A3B8" font-family="monospace" font-size="11">${escapeXml(tab.url.slice(0, 78))}</text>
  <text x="36" y="84" fill="#F8FAFC" font-family="sans-serif" font-size="20" font-weight="700">${escapeXml(heading.slice(0, 56))}</text>
  <text x="36" y="108" fill="#38BDF8" font-family="monospace" font-size="11">scrollY=${tab.scrollY}px | tab=${escapeXml(tab.tabId)}${tab.lastInteraction ? ` | last=${escapeXml(tab.lastInteraction.slice(0, 32))}` : ''}</text>
  <line x1="36" y1="122" x2="764" y2="122" stroke="#334155" stroke-width="1"/>
  ${lineElements}
  ${formSummary ? `<text x="36" y="${height - 22}" fill="#A7F3D0" font-family="monospace" font-size="11">Inputs: ${escapeXml(formSummary.slice(0, 80))}</text>` : ''}
</svg>`;

  return `data:image/svg+xml;base64,${Buffer.from(svg, 'utf-8').toString('base64')}`;
}
