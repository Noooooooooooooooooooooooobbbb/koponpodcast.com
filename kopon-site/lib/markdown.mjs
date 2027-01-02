// A small, safe Markdown reader for Kop On! articles (no packages needed).
// Supports: ## and ### headings, paragraphs, **bold**, *italic*, [links](https://…),
// > quotes (with an optional "— credit" last line), - and 1. lists, --- dividers and
// | tables | like | this | (a header row, then a |---|---:| row; a colon on the right aligns right).
// A predicted XI written as its own paragraph, goalkeeper first, then each line from right to left,
// lines split by semicolons ("Alisson; Szoboszlai, Araújo, Jacquet, Tsimikas; Nyoni, Mac Allister;
// Frimpong, Wirtz, Barcola; Isak."), optionally starting "Predicted XI:", becomes a line-up graphic
// when the page passes an `xi` drawer (see xiLine below).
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

// "Alisson; Szoboszlai, Araújo, Jacquet, Tsimikas; …" → { formation: '4-2-3-1', rows: [['Alisson'], [...], …] }, or null
export function xiLine(text) {
  let t = String(text || '').trim().replace(/^\*\*?([^*]{1,40}?)\*\*?\s*/, (m, lead) => (/^(predicted xi|predicted line-?up|our xi)\b/i.test(lead) ? `${lead.replace(/:\s*$/, '')}: ` : m));
  t = t.replace(/^(predicted xi|predicted line-?up|our xi)\s*(\([^)]*\))?\s*:\s*/i, '').replace(/[.\s]+$/, '');
  if (!t.includes(';')) return null;
  const rows = t.split(';').map((g) => g.split(',').map((n) => n.trim()).filter(Boolean));
  const ok = (n) => /^[\p{L}][\p{L}'’.\- ]{1,29}$/u.test(n) && n.split(' ').length <= 4;
  if (rows.length < 3 || rows.length > 5 || rows[0].length !== 1 || rows.some((r) => !r.length || r.length > 6) || !rows.flat().every(ok)) return null;
  if (rows.flat().length !== 11) return null;
  return { formation: rows.slice(1).map((r) => r.length).join('-'), rows };
}

export function markdown(src, { xi = null } = {}) {
  const lines = String(src || '').replace(/\r\n?/g, '\n').split('\n');
  const out = [];
  let para = [], list = null, quote = null;
  const flushPara = () => {
    if (!para.length) return;
    const text = para.join(' '), team = xi ? xiLine(text) : null;
    const drawn = team ? xi(team, text) : '';
    out.push(drawn || `<p>${inline(text)}</p>`);
    para = [];
  };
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
