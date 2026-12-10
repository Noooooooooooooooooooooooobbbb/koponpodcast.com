#!/usr/bin/env node
// Kop On! articles, from the command line:
//   node scripts/article.mjs new "Headline here" [--date 2026-12-04]   → a new draft file, with its private preview address
//   node scripts/article.mjs check                                     → checks every article (exit code 1 if any has problems)
//   node scripts/article.mjs list                                      → drafts (with preview links) and published articles
//   node scripts/article.mjs publish <slug>                            → makes a draft live
//   node scripts/article.mjs unpublish <slug>                          → back to a draft
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import { loadArticles, parseArticle, articlePath, previewPath, nextByline } from '../lib/articles.mjs';
import { slugify } from '../lib/text.mjs';
import config from '../site.config.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = process.env.KOPON_ARTICLES_DIR || join(ROOT, 'content/articles');
const [cmd, ...args] = process.argv.slice(2);
const site = config.siteUrl;
const ukToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date());

async function findFile(slug) {
  const files = existsSync(DIR) ? (await readdir(DIR)).filter((f) => f.endsWith('.md') && f.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, '') === slug) : [];
  if (!files.length) throw new Error(`no article with the address /articles/${slug}/`);
  return join(DIR, files[0]);
}

async function setStatus(slug, status) {
  const file = await findFile(slug);
  const text = await readFile(file, 'utf8');
  const next = text.replace(/^(---\n[\s\S]*?\n)status:\s*\w+/m, `$1status: ${status}`);
  if (next === text && !new RegExp(`^status: ${status}$`, 'm').test(text)) throw new Error('could not find the status line');
  await writeFile(file, next);
  return parseArticle(next, file.split('/').pop());
}

try {
  if (cmd === 'new') {
    const di = args.indexOf('--date');
    const date = di >= 0 ? args[di + 1] : ukToday();
    const title = args.filter((_, i) => di < 0 || (i !== di && i !== di + 1)).join(' ').trim();
    if (!title) throw new Error('give the headline: node scripts/article.mjs new "Headline here"');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('date must look like 2026-12-04');
    let slug = slugify(title).slice(0, 70).replace(/-+$/, '');
    await mkdir(DIR, { recursive: true });
    const names = (await readdir(DIR)).filter((f) => f.endsWith('.md'));
    const taken = new Set(names.map((f) => f.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, '')));
    const existing = [];
    for (const f of names) { try { existing.push(parseArticle(await readFile(join(DIR, f), 'utf8'), f)); } catch { /* unreadable: skip */ } }
    const author = nextByline(existing, config.articles?.bylines);
    for (let n = 2; taken.has(slug); n++) slug = `${slugify(title).slice(0, 66)}-${n}`;
    const preview = randomBytes(8).toString('hex');
    const file = join(DIR, `${date}-${slug}.md`);
    await writeFile(file, `---\ntitle: ${title.replace(/\n/g, ' ')}\ndate: ${date}\nsummary: \n${author ? `author: ${author}\n` : ''}status: draft\npreview: ${preview}\nsources:\n  - Source name | https://\n---\n\nWrite the article here.\n`);
    console.log(JSON.stringify({ file, slug, author, preview: `${site}/articles/preview/${preview}/`, live: `${site}/articles/${slug}/` }, null, 2));
  } else if (cmd === 'check' || cmd === 'list') {
    const { published, drafts, problems } = await loadArticles(DIR);
    for (const a of drafts) console.log(`DRAFT      ${a.date}  ${a.title}\n           preview: ${site}${previewPath(a)}`);
    for (const a of published) console.log(`PUBLISHED  ${a.date}  ${a.title}\n           ${site}${articlePath(a)}`);
    for (const p of problems) console.log(`PROBLEM    ${p.file}\n           - ${p.problems.join('\n           - ')}`);
    if (!drafts.length && !published.length && !problems.length) console.log('No articles yet.');
    if (cmd === 'check' && problems.length) process.exit(1);
  } else if (cmd === 'publish' || cmd === 'unpublish') {
    const a = await setStatus(args[0], cmd === 'publish' ? 'published' : 'draft');
    console.log(cmd === 'publish' ? `Published: ${site}${articlePath(a)} (live after the next build)` : `Back to draft: ${site}${previewPath(a)}`);
  } else {
    console.log('Use: new "Headline" | check | list | publish <slug> | unpublish <slug>');
    process.exit(cmd ? 1 : 0);
  }
} catch (err) { console.error(`Error: ${err.message}`); process.exit(1); }
