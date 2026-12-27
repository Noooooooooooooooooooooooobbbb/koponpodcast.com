// Kop On! articles: one Markdown file each in content/articles/, named YYYY-MM-DD-slug.md.
//
//   ---
//   title: Iraola's first 100 days in numbers
//   date: 2026-12-04
//   summary: One or two sentences for search results and the article lists (up to 155 characters).
//   author: Claude Hankerman, Staff Writer   ← the byline, shown as "By …" (optional: "Kop On!" if left out)
//   status: draft            ← "draft" (only at its private preview address) or "published"
//   series: how-they-compare ← optional: a regular series from site.config.mjs (articles.series)
//   preview: 3f9c2a7b1d4e6f80 ← the private preview code (16 letters/numbers), set when the draft is made
//   sources:
//     - BBC Sport | https://www.bbc.co.uk/sport/football/...
//     - r/LiverpoolFC | https://www.reddit.com/r/LiverpoolFC/comments/...
//   ---
//   The article, in Markdown.
//
// Drafts are built at /articles/preview/<preview>/ (not listed anywhere, hidden from search engines)
// and go live at /articles/<slug>/ once their status is changed to "published".
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { plainText } from './markdown.mjs';

const FILE = /^(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/;

export function parseArticle(text, file = '') {
  const m = String(text).replace(/\r\n?/g, '\n').match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!m) throw new Error(`${file}: must start with a --- block (title, date, summary, status)`);
  const meta = {}; let key = null;
  for (const line of m[1].split('\n')) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = line.match(/^\s+-\s+(.+)$/);
    if (item && key) { (meta[key] = Array.isArray(meta[key]) ? meta[key] : []).push(item[1].trim()); continue; }
    const kv = line.match(/^([a-z_]+):\s*(.*)$/i);
    if (!kv) throw new Error(`${file}: can't read the line "${line.trim()}"`);
    key = kv[1].toLowerCase();
    meta[key] = kv[2].trim().replace(/^"(.*)"$/, '$1');
  }
  const fm = file.match(FILE);
  const sources = (Array.isArray(meta.sources) ? meta.sources : []).map((s) => {
    const [name, url] = s.split(/\s+\|\s+/);
    return { name: (name || '').trim(), url: (url || '').trim() };
  });
  return {
    file, slug: fm ? fm[2] : '', fileDate: fm ? fm[1] : '',
    title: meta.title || '', date: meta.date || '', summary: meta.summary || '',
    author: meta.author || '', status: (meta.status || 'draft').toLowerCase(), preview: meta.preview || '', image: meta.image || '', series: (meta.series || '').toLowerCase(),
    sources, body: m[2].trim(),
  };
}

/** Problems that stop an article being built (an empty list means it's fine) */
export function checkArticle(a) {
  const p = [];
  if (!a.slug) p.push('the file name must be YYYY-MM-DD-words-like-this.md');
  if (!a.title || a.title.length > 110) p.push('a title of up to 110 characters is needed');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date) || !Number.isFinite(Date.parse(`${a.date}T12:00:00Z`))) p.push('date must look like 2026-12-04');
  else if (a.fileDate && a.fileDate !== a.date) p.push(`the date (${a.date}) and the file name (${a.fileDate}) must match`);
  if (!a.summary || a.summary.length > 155) p.push(`summary needed, up to 155 characters (it is ${a.summary.length})`);
  if (a.author && a.author.length > 80) p.push('the author line can be up to 80 characters');
  if (!['draft', 'published'].includes(a.status)) p.push('status must be draft or published');
  if (a.series && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(a.series)) p.push('series must be a name like how-they-compare');
  if (!/^[a-f0-9]{16}$/.test(a.preview)) p.push('preview must be 16 letters a–f and numbers 0–9');
  if (a.image && !/^https:\/\/[^\s"'<>]+$/.test(a.image)) p.push('image must be an https address');
  const words = plainText(a.body).split(' ').filter(Boolean).length;
  if (words < 250) p.push(`too short: ${words} words (at least 250)`);
  if (words > 2000) p.push(`too long: ${words} words (at most 2000)`);
  if (a.sources.length < 2) p.push('list at least two sources');
  for (const s of a.sources) if (!s.name || !/^https:\/\/[^\s"'<>]+$/.test(s.url)) p.push(`source "${s.name || '?'}" needs a name and an https address, like: Name | https://…`);
  if (/<\/?[a-z][^>]*>/i.test(a.body)) p.push('no HTML in the article: use Markdown');
  if (/^#\s/m.test(a.body)) p.push('use ## or ### for headings (the title is the page heading)');
  for (const [, url] of a.body.matchAll(/\]\(([^)]+)\)/g)) if (!/^https:\/\//.test(url) && !/^\//.test(url)) p.push(`link "${url}" must start with https:// or /`);
  return p;
}

export async function loadArticles(dir) {
  let files = [];
  try { files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort(); } catch { return { published: [], drafts: [], problems: [] }; }
  const all = [], problems = [];
  for (const f of files) {
    try {
      const a = parseArticle(await readFile(join(dir, f), 'utf8'), f);
      const p = checkArticle(a);
      if (p.length) problems.push({ file: f, problems: p }); else all.push(a);
    } catch (err) { problems.push({ file: f, problems: [err.message] }); }
  }
  const seen = new Set();
  for (const a of all) { if (seen.has(a.slug)) problems.push({ file: a.file, problems: [`another article already uses the address /articles/${a.slug}/`] }); seen.add(a.slug); }
  const ok = all.filter((a) => !problems.some((x) => x.file === a.file));
  const newest = (x, y) => y.date.localeCompare(x.date) || y.file.localeCompare(x.file);
  return { published: ok.filter((a) => a.status === 'published').sort(newest), drafts: ok.filter((a) => a.status === 'draft').sort(newest), problems };
}

export const articlePath = (a) => `/articles/${a.slug}/`;
export const previewPath = (a) => `/articles/preview/${a.preview}/`;
export const readingMinutes = (a) => Math.max(1, Math.round(plainText(a.body).split(' ').length / 220));

/**
 * The byline for a new article: the one from the list used longest ago (never used counts as
 * longest ago; ties go in list order), so the names take turns.
 * @param {{ author?: string, date?: string, file?: string }[]} existing  articles already made
 * @param {string[]} bylines
 */
export function nextByline(existing, bylines) {
  const names = (bylines || []).map((b) => String(b).trim()).filter(Boolean);
  if (!names.length) return '';
  const last = new Map();
  for (const a of existing || []) {
    const key = `${a.date || ''}|${a.file || ''}`;
    if (names.includes(a.author) && !(last.get(a.author) > key)) last.set(a.author, key);
  }
  return names.reduce((best, n) => ((last.get(n) || '') < (last.get(best) || '') ? n : best), names[0]);
}
