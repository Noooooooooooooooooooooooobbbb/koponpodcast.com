// A small, safe Markdown reader for Kop On! articles (no packages needed).
// Supports: ## and ### headings, paragraphs, **bold**, *italic*, [links](https://…),
// > quotes (with an optional "— credit" last line), - and 1. lists, --- dividers and
// | tables | like | this | (a header row, then a |---|---:| row; a colon on the right aligns right).
// Everything else is shown as plain text: raw HTML is never passed through.
import { esc } from './text.mjs';

const safeUrl = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(u) || /^\/[^\s"'<>]*$/.test(u) ? u : null);

// **bold**, *italic*, [text](url) inside a line (escaped first, so nothing can inject HTML)
export function inline(text) {
  let s = esc(text);
  // links: [text](https://…) — only https or site-relative addresses
  s = s.replace(/\[([^\]]{1,300})\]\(([^)\s]{1,600})\)/g, (m, label, url) => {
    const raw = url.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    const ok = safeUrl(raw);
    if (!ok) return label;
    const ext = /^https:/i.test(ok);
    return `<a href="${esc(ok)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>`;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[^*\w])\*([^*\s][^*]*?)\*(?!\w)/g, '$1<em>$2</em>');
  return s;
}

export function markdown(src) {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [], list = null, quote = null;
  const flushPara = () => { if (para.length) { out.push(`<p>${inline(para.join(' '))}</p>`); para = []; } };
  const flushList = () => { if (list) { out.push(`<${list.tag}>${list.items.map((i) => `<li>${inline(i)}</li>`).join('')}</${list.tag}>`); list = null; } };
  const flushQuote = () => {
    if (!quote) return;
    const ls = quote.filter((l, i, a) => l || (i > 0 && i < a.length - 1));
    const last = ls[ls.length - 1] || '';
    const credit = /^(—|--|-)\s+/.test(last) ? last.replace(/^(—|--|-)\s+/, '') : null;
    const body = (credit ? ls.slice(0, -1) : ls).join(' ').trim();
    out.push(`<blockquote>${body ? `<p>${inline(body)}</p>` : ''}${credit ? `<footer>${inline(credit)}</footer>` : ''}</blockquote>`);
    quote = null;
  };
  const flushAll = () => { flushPara(); flushList(); flushQuote(); };
  const cellsOf = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const isRule = (l) => /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/.test(l);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].replace(/\s+$/, '');
    let m;
    if (!line.trim()) { flushAll(); continue; }
    // a table: a | header | row, then a |---|---| row, then | body | rows |
    if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && isRule(lines[i + 1])) {
      flushAll();
      const head = cellsOf(line), align = cellsOf(lines[i + 1]).map((c) => (/:$/.test(c) ? ' class="num"' : ''));
      const body = [];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) body.push(cellsOf(lines[i++]));
      i--;
      out.push(`<div class="table-wrap art-table" data-allow-scroll><table><thead><tr>${head.map((c, k) => `<th scope="col"${align[k] || ''}>${inline(c)}</th>`).join('')}</tr></thead><tbody>${body.map((r) => `<tr>${head.map((_, k) => `<td${align[k] || ''}>${inline(r[k] ?? '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);
      continue;
    }
    if ((m = line.match(/^>\s?(.*)$/))) { flushPara(); flushList(); (quote ||= []).push(m[1].trim()); continue; }
    if (quote) flushQuote();
    if ((m = line.match(/^(#{2,3})\s+(.+)$/))) { flushAll(); const lvl = m[1].length; out.push(`<h${lvl}>${inline(m[2].trim())}</h${lvl}>`); continue; }
    if (/^\s*(---|\*\*\*)\s*$/.test(line)) { flushAll(); out.push('<hr>'); continue; }
    if ((m = line.match(/^\s*[-*]\s+(.+)$/))) { flushPara(); if (list?.tag !== 'ul') { flushList(); list = { tag: 'ul', items: [] }; } list.items.push(m[1]); continue; }
    if ((m = line.match(/^\s*\d{1,2}[.)]\s+(.+)$/))) { flushPara(); if (list?.tag !== 'ol') { flushList(); list = { tag: 'ol', items: [] }; } list.items.push(m[1]); continue; }
    if (list) flushList();
    para.push(line.trim());
  }
  flushAll();
  return out.join('\n');
}

// Plain text (for word counts and descriptions)
export const plainText = (src) => String(src || '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#>*_`]/g, '').replace(/\s+/g, ' ').trim();
