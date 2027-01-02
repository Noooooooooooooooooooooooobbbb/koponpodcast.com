import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { markdown, inline, plainText } from '../lib/markdown.mjs';
import { parseArticle, checkArticle, loadArticles, nextByline } from '../lib/articles.mjs';
import { redditPosts, blueskyPosts, youtubeFromFeed, gatherTrends } from '../lib/trends.mjs';
import { handleTrends } from '../netlify/functions/trends.mjs';
import config from '../site.config.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const FIX = join(here, 'fixtures/articles');

// ---- Markdown ------------------------------------------------------------------------------------
test('markdown: headings, emphasis, lists, quotes, dividers', () => {
  const h = markdown('## Big\n\n### Small\n\nSome **bold** and *italic* text\nacross lines.\n\n- one\n- two\n\n1. first\n2. second\n\n> Quote line\n> — @fan on [Bluesky](https://bsky.app/x)\n\n---\n\nEnd.');
  assert.match(h, /<h2>Big<\/h2>/);
  assert.match(h, /<h3>Small<\/h3>/);
  assert.match(h, /<p>Some <strong>bold<\/strong> and <em>italic<\/em> text across lines\.<\/p>/);
  assert.match(h, /<ul><li>one<\/li><li>two<\/li><\/ul>/);
  assert.match(h, /<ol><li>first<\/li><li>second<\/li><\/ol>/);
  assert.match(h, /<blockquote><p>Quote line<\/p><footer>@fan on <a href="https:\/\/bsky.app\/x" target="_blank" rel="noopener noreferrer">Bluesky<\/a><\/footer><\/blockquote>/);
  assert.match(h, /<hr>/);
});

test('markdown: tables, with numbers right-aligned and links and bold allowed', () => {
  const h = markdown('Before.\n\n| Player | Club | Shots |\n|---|---|---:|\n| **Isak** | [Liverpool](/stats/) | 24 |\n| García | Fulham | 24 |\n\nAfter.');
  assert.match(h, /<p>Before\.<\/p>\n<div class="table-wrap art-table" data-allow-scroll><table><thead><tr><th scope="col">Player<\/th><th scope="col">Club<\/th><th scope="col" class="num">Shots<\/th><\/tr><\/thead>/);
  assert.match(h, /<tbody><tr><td><strong>Isak<\/strong><\/td><td><a href="\/stats\/">Liverpool<\/a><\/td><td class="num">24<\/td><\/tr><tr><td>García<\/td><td>Fulham<\/td><td class="num">24<\/td><\/tr><\/tbody><\/table><\/div>\n<p>After\.<\/p>/);
  // not a table without its |---| line, and nothing unsafe gets through a cell
  assert.doesNotMatch(markdown('| just | pipes |\n| more | pipes |'), /<table/);
  assert.doesNotMatch(markdown('| a | b |\n|---|---|\n| <script>x</script> | [bad](javascript:alert(1)) |'), /<script|javascript:/);
  // a short row gets empty cells, a long one is cut to the header
  assert.match(markdown('| a | b |\n|---|---|\n| 1 |\n| 1 | 2 | 3 |'), /<tr><td>1<\/td><td><\/td><\/tr><tr><td>1<\/td><td>2<\/td><\/tr>/);
});

test('articles: a series line is read and checked', () => {
  const base = '---\ntitle: T\ndate: 2026-12-27\nsummary: S\nstatus: draft\npreview: 0123456789abcdef\n';
  assert.equal(parseArticle(`${base}series: How-They-Compare\n---\nBody`, '2026-12-27-t.md').series, 'how-they-compare');
  assert.equal(parseArticle(`${base}---\nBody`, '2026-12-27-t.md').series, '');
  assert.ok(checkArticle(parseArticle(`${base}series: not a name!\n---\nBody`, '2026-12-27-t.md')).some((x) => /series/.test(x)));
  assert.ok(config.articles.series['how-they-compare'].name, 'the series is set up in site.config.mjs');
});

test('markdown: never lets HTML or unsafe links through', () => {
  const h = markdown('<script>alert(1)</script>\n\n[x](javascript:alert(1)) [y](http://plain.example) [z](/stats/) <img src=x onerror=alert(1)>\n\n# not a heading');
  assert.doesNotMatch(h, /<script|<img|javascript:|href="http:/);
  assert.match(h, /&lt;script&gt;/);
  assert.match(h, /<a href="\/stats\/">z<\/a>/, 'site links open in the same tab');
  assert.match(h, /<p># not a heading<\/p>/);
  assert.equal(inline('[a "b"](https://e.com/?q="x")'), 'a &quot;b&quot;', 'quotes in an address make it unsafe');
  assert.equal(inline('a & b'), 'a &amp; b');
  assert.equal(inline('5*3 and 2*4'), '5*3 and 2*4', 'lone stars stay stars');
  assert.equal(plainText('## Hi [there](https://x.com) **you**'), 'Hi there you');
});

// ---- Articles ------------------------------------------------------------------------------------
const words = (n) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');
const good = (over = {}) => ({ slug: 'a-b', fileDate: '2026-12-04', title: 'T', date: '2026-12-04', summary: 'S', status: 'draft', preview: 'abcdef0123456789', image: '', sources: [{ name: 'A', url: 'https://a.com' }, { name: 'B', url: 'https://b.com' }], body: words(300), ...over });

test('articles: a good article passes, and each rule catches its problem', () => {
  assert.deepEqual(checkArticle(good()), []);
  const cases = [
    [{ slug: '' }, /file name/], [{ title: 'x'.repeat(111) }, /title/], [{ date: '4 Dec' }, /date must/], [{ date: '2026-12-05' }, /must match/],
    [{ summary: 'x'.repeat(156) }, /summary/], [{ summary: '' }, /summary/], [{ status: 'live' }, /status/], [{ preview: 'ABC' }, /preview/],
    [{ image: 'http://x.com/a.jpg' }, /image/], [{ body: words(100) }, /too short/], [{ body: words(2100) }, /too long/],
    [{ sources: [{ name: 'A', url: 'https://a.com' }] }, /two sources/], [{ sources: [{ name: 'A', url: 'https://a.com' }, { name: 'B', url: 'http://b.com' }] }, /https address/],
    [{ body: `${words(300)} <b>x</b>` }, /no HTML/], [{ body: `# Title\n\n${words(300)}` }, /## or ###/], [{ body: `${words(300)} [a](www.x.com)` }, /must start with/],
  ];
  for (const [over, re] of cases) assert.match(checkArticle(good(over)).join(' | '), re, JSON.stringify(over).slice(0, 60));
});

test('articles: front matter is read, including sources and quoted values', () => {
  const a = parseArticle('---\ntitle: "Quoted: title"\ndate: 2026-12-04\nsummary: Hi | there\nstatus: Published\npreview: abcdef0123456789\nsources:\n  - BBC Sport | https://bbc.co.uk/x\n  - Echo | https://e.co.uk\n---\n\nBody **here**.\n', '2026-12-04-quoted-title.md');
  assert.equal(a.title, 'Quoted: title');
  assert.equal(a.slug, 'quoted-title');
  assert.equal(a.status, 'published');
  assert.equal(a.summary, 'Hi | there');
  assert.deepEqual(a.sources, [{ name: 'BBC Sport', url: 'https://bbc.co.uk/x' }, { name: 'Echo', url: 'https://e.co.uk' }]);
  assert.equal(a.body, 'Body **here**.');
  assert.throws(() => parseArticle('no front matter', 'x.md'), /must start/);
  assert.equal(parseArticle('---\r\ntitle: Windows\r\n---\r\nBody', 'x.md').title, 'Windows', 'Windows line endings');
});

test('articles: bylines are read, checked and take turns', () => {
  const a = parseArticle('---\ntitle: T\ndate: 2026-12-04\nsummary: S\nauthor: Jean-Claude Van Daaaaaaaamn, Staff Writer\nstatus: draft\npreview: abcdef0123456789\n---\n\nBody.\n', '2026-12-04-t.md');
  assert.equal(a.author, 'Jean-Claude Van Daaaaaaaamn, Staff Writer');
  assert.equal(parseArticle('---\ntitle: T\n---\nB', '2026-12-04-t.md').author, '', 'the byline is optional');
  assert.match(checkArticle(good({ author: 'x'.repeat(81) })).join(' | '), /author/);
  const list = ['A, Staff Writer', 'B, Staff Writer', 'C, Staff Writer'];
  assert.equal(nextByline([], list), 'A, Staff Writer', 'starts at the top of the list');
  assert.equal(nextByline([], []), '');
  const made = [];
  const picks = [];
  for (let i = 0; i < 7; i++) { const p = nextByline(made, list); picks.push(p[0]); made.push({ author: p, date: `2026-12-1${i}`, file: `2026-12-1${i}-x.md` }); }
  assert.equal(picks.join(''), 'ABCABCA', 'each name takes its turn and none repeats back to back');
  assert.equal(nextByline([{ author: 'B, Staff Writer', date: '2026-12-01' }, { author: 'Someone Else', date: '2026-12-09' }, { author: 'A, Staff Writer', date: '2026-12-02' }], list), 'C, Staff Writer', 'never-used names go first; unknown names are ignored');
  assert.equal(nextByline([{ author: 'A, Staff Writer', date: '2026-12-05' }, { author: 'B, Staff Writer', date: '2026-12-01' }, { author: 'C, Staff Writer', date: '2026-12-03' }], list), 'B, Staff Writer', 'the one used longest ago is next');
  assert.ok(config.articles.bylines.length >= 2 && config.articles.bylines.every((b) => b.length <= 80), 'the site has a list of bylines');
});

test('articles: the fixture folder loads into published, drafts and problems', async () => {
  const { published, drafts, problems } = await loadArticles(FIX);
  assert.deepEqual(published.map((a) => a.slug), ['liverpools-midfield-is-finally-clicking']);
  assert.deepEqual(drafts.map((a) => a.slug), ['team-news-and-what-it-means']);
  assert.deepEqual(problems.map((p) => p.file), ['2026-10-21-broken-article.md']);
  assert.deepEqual(await loadArticles(join(FIX, 'missing')), { published: [], drafts: [], problems: [] });
});

test('articles: the command line makes, checks, publishes and unpublishes', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'kopon-art-'));
  const run = (...a) => execFileSync(process.execPath, [join(here, '../scripts/article.mjs'), ...a], { env: { ...process.env, KOPON_ARTICLES_DIR: dir }, encoding: 'utf8' });
  const made = JSON.parse(run('new', 'Salah’s 300th goal: what it means', '--date', '2026-12-04'));
  assert.equal(made.slug, 'salah-s-300th-goal-what-it-means');
  assert.match(made.preview, /^https:\/\/koponpodcast\.com\/articles\/preview\/[a-f0-9]{16}\/$/);
  assert.equal(made.author, config.articles.bylines[0], 'a new article gets a byline');
  assert.match(await readFile(made.file, 'utf8'), new RegExp(`\\nauthor: ${made.author}\\n`));
  // the template itself isn't valid until it's written
  assert.throws(() => run('check'), /Command failed/);
  const again = JSON.parse(run('new', 'Salah’s 300th goal: what it means', '--date', '2026-12-04'));
  assert.equal(again.slug, 'salah-s-300th-goal-what-it-means-2', 'a second article with the same headline gets its own address');
  assert.notEqual(again.preview, made.preview);
  assert.equal(again.author, config.articles.bylines[1], 'the next article gets the next byline');
  const nodate = JSON.parse(run('new', 'No date given here'));
  assert.equal(nodate.slug, 'no-date-given-here', 'the whole headline is kept when no --date is given');
  await (await import('node:fs/promises')).unlink(nodate.file);
  // fill the first one in properly, delete the second
  const text = (await readFile(made.file, 'utf8')).replace('summary: ', 'summary: A fine summary.').replace('  - Source name | https://', '  - BBC | https://bbc.co.uk/sport\n  - Echo | https://liverpoolecho.co.uk').replace('Write the article here.', words(300));
  await writeFile(made.file, text);
  const { unlink } = await import('node:fs/promises'); await unlink(again.file);
  assert.match(run('check'), /DRAFT/);
  assert.match(run('publish', made.slug), /Published: https:\/\/koponpodcast\.com\/articles\/salah-s-300th-goal-what-it-means\//);
  assert.match(await readFile(made.file, 'utf8'), /\nstatus: published\n/);
  assert.match(run('list'), /PUBLISHED/);
  assert.match(run('unpublish', made.slug), /Back to draft/);
  assert.throws(() => run('publish', 'nope'), /Command failed/);
  assert.throws(() => run('new', 'X', '--date', 'tomorrow'), /Command failed/);
  assert.equal((await readdir(dir)).length, 1);
});

let draft0;
test('articles: the built site has the article, the hidden draft, and keeps the broken one out', async () => {
  const out = await mkdtemp(join(tmpdir(), 'kopon-site-'));
  execFileSync(process.execPath, [join(here, 'build-fixture-site.mjs'), '--out', out, '--no-stats'], { encoding: 'utf8', stdio: 'pipe' });
  const page = await readFile(join(out, 'articles/liverpools-midfield-is-finally-clicking/index.html'), 'utf8');
  assert.match(page, /<h1 class="page-title" id="art-h">Liverpool&#39;s midfield is finally clicking<\/h1>|<h1 class="page-title" id="art-h">Liverpool's midfield is finally clicking<\/h1>/);
  assert.match(page, /"@type":"NewsArticle"/);
  assert.match(page, /<p class="art-meta"><span>By Engo Claudius, Staff Writer<\/span>/, 'the byline is shown');
  assert.match(page, /<meta name="author" content="Engo Claudius">/);
  assert.doesNotMatch(page, /<meta name="author" content="Owen Thomas">/, 'articles are not credited to Owen');
  assert.match(draft0 = await readFile(join(out, 'articles/preview/fedcba9876543210/index.html'), 'utf8'), /<span>By Kop On!<\/span>/, 'no author line: By Kop On!');
  assert.doesNotMatch(page, /noindex/);
  assert.match(page, /<blockquote>/);
  const draft = await readFile(join(out, 'articles/preview/fedcba9876543210/index.html'), 'utf8');
  assert.match(draft, /Draft: not published/);
  assert.match(draft, /<meta name="robots" content="noindex/);
  assert.doesNotMatch(draft, /NewsArticle/);
  assert.match(draft, /Team news &amp; what it means/);
  await assert.rejects(readFile(join(out, 'articles/team-news-and-what-it-means/index.html')), 'a draft has no public address');
  await assert.rejects(readFile(join(out, 'articles/broken-article/index.html')));
  const sitemap = await readFile(join(out, 'sitemap.xml'), 'utf8');
  assert.match(sitemap, /\/articles\/liverpools-midfield-is-finally-clicking\//);
  assert.doesNotMatch(sitemap, /articles\/preview|team-news-and-what/);
  assert.match(await readFile(join(out, 'robots.txt'), 'utf8'), /Disallow: \/articles\/preview\//);
  const list = await readFile(join(out, 'articles/index.html'), 'utf8');
  assert.match(list, /midfield is finally clicking/);
  assert.doesNotMatch(list, /Team news/);
  const home = await readFile(join(out, 'index.html'), 'utf8');
  assert.match(home, /Latest from Kop On!/);
  assert.doesNotMatch(home, /fedcba9876543210/);
  assert.match(await readFile(join(out, 'news/index.html'), 'utf8'), /Kop On! articles/);
  // share buttons: on the published article (with its public address), never on a private draft
  assert.match(page, /<div class="share" data-share data-url="https:\/\/koponpodcast\.com\/articles\/liverpools-midfield-is-finally-clicking\/"/);
  assert.match(page, /<script src="\/assets\/share\.js\?v=[a-f0-9]+" defer><\/script>/);
  for (const name of ['WhatsApp', 'X', 'Facebook', 'Bluesky', 'Reddit', 'Email']) assert.match(page, new RegExp(`class="share-link"[^>]*>${name}</a>`), `${name} share link`);
  assert.match(page, /href="https:\/\/wa\.me\/\?text=[^"]*https%3A%2F%2Fkoponpodcast\.com%2Farticles%2Fliverpools-midfield-is-finally-clicking%2F"/);
  assert.doesNotMatch(draft, /data-share|share\.js|share-jump/, 'a draft has no share buttons');
  // the promise, at the bottom of every page (not in the header)
  for (const html of [page, home, draft]) { assert.doesNotMatch(html, /promise-tag/); assert.match(html, /<p class="promise">No ads, no bulls\*\*t\.<\/p>/); }
  // every public page can be shared: a header button and a share block at the bottom
  assert.match(home, /share\.js/); assert.match(home, /class="hdr-share" data-share-now data-url="https:\/\/koponpodcast\.com\/home\/"/);
  assert.match(home, /<div class="wrap page-share"><div class="share" data-share data-url="https:\/\/koponpodcast\.com\/home\/"[^>]*>\s*<p class="share-h">Share this page<\/p>/);
  assert.equal((page.match(/data-share /g) || []).length, 1, 'an article keeps its own share block, not a second one');
  assert.doesNotMatch(draft, /data-share-now/, 'a private draft has no header share button either');
  const ed = await readFile(join(out, 'editor/index.html'), 'utf8');
  assert.doesNotMatch(ed, /data-share/, 'nor the editor');
  for (const f of ['index.html', 'articles/index.html', 'sitemap.xml']) assert.doesNotMatch(await readFile(join(out, f), 'utf8'), /fedcba9876543210/, `${f} must not reveal the draft`);
  // the Publish button: only on the draft's private page
  assert.match(draft, /<form id="art-publish" class="art-publish" data-file="2026-10-23-team-news-and-what-it-means\.md" data-preview="fedcba9876543210" hidden>/);
  assert.match(draft, /<script src="\/assets\/publish\.js\?v=[a-f0-9]+" defer><\/script>/);
  for (const f of ['articles/liverpools-midfield-is-finally-clicking/index.html', 'index.html', 'articles/index.html']) {
    const html = await readFile(join(out, f), 'utf8');
    assert.doesNotMatch(html, /art-publish|publish\.js/, `${f} must not have the Publish button`);
  }
  assert.match(await readFile(join(out, 'assets/publish.js'), 'utf8'), /\/api\/articles/);
});

test('articles: the Publish button publishes a draft through GitHub, safely', async () => {
  const { handleArticles, withStatus, articlesDir } = await import('../lib/article-publish.mjs');
  const name = '2026-10-23-team-news-and-what-it-means.md';
  const draftText = await readFile(join(FIX, name), 'utf8');
  assert.match(draftText, /\nstatus: draft\n/);
  assert.equal(articlesDir({}), 'kopon-site/content/articles');
  assert.equal(articlesDir({ GITHUB_FILE: 'content/top-stories.mjs' }), 'content/articles');
  assert.equal(articlesDir({ GITHUB_ARTICLES_DIR: '/x/y/' }), 'x/y');
  assert.match(withStatus(draftText, 'published'), /\nstatus: published\n/);
  assert.equal(withStatus(draftText.replace(/\nstatus: draft\n/, '\n'), 'published'), null);
  assert.equal(withStatus('no front matter\nstatus: draft\n', 'published'), null, 'only the status line in the --- block is changed');

  let files, puts, shaN;
  const reset = (text = draftText) => { files = new Map([[name, { text, sha: 's0' }]]); puts = []; shaN = 0; };
  const gh = async (url, init = {}) => {
    const m = url.match(/^https:\/\/api\.github\.com\/repos\/owen\/kopon\/contents\/kopon-site\/content\/articles\/([^?]+)(\?ref=main)?$/);
    assert.ok(m, `unexpected address ${url}`);
    assert.equal(init.headers.Authorization, 'Bearer tok');
    const f = files.get(decodeURIComponent(m[1]));
    if (!init.method || init.method === 'GET') return f ? new Response(JSON.stringify({ content: Buffer.from(f.text).toString('base64'), sha: f.sha })) : new Response('{}', { status: 404 });
    const body = JSON.parse(init.body);
    puts.push(body);
    if (!f || body.sha !== f.sha) return new Response('{}', { status: 409 });
    const sha = 's' + (++shaN);
    files.set(decodeURIComponent(m[1]), { text: Buffer.from(body.content, 'base64').toString('utf8'), sha });
    return new Response(JSON.stringify({ content: { sha } }));
  };
  const env = { EDITOR_PASSWORD: 'correct horse', GITHUB_TOKEN: 'tok', GITHUB_REPO: 'owen/kopon' };
  const deps = { env, fetchImpl: gh, siteUrl: 'https://koponpodcast.com', delay: async () => {} };
  const post = (body) => new Request('https://x/api/articles', { method: 'POST', body: JSON.stringify(body) });
  const ok = { action: 'publish', password: 'correct horse', file: name, preview: 'fedcba9876543210' };

  reset();
  let r = await handleArticles(new Request('https://x/api/articles'), deps);
  assert.equal(r.status, 405);
  r = await handleArticles(post({ ...ok, password: 'wrong one' }), deps);
  assert.equal(r.status, 401);
  r = await handleArticles(post(ok), { ...deps, env: { GITHUB_TOKEN: 'tok', GITHUB_REPO: 'owen/kopon' } });
  assert.equal(r.status, 503, 'switched off without a password');
  r = await handleArticles(post(ok), { ...deps, env: { EDITOR_PASSWORD: 'correct horse' } });
  assert.equal(r.status, 503, 'clear message when GitHub is not set up');
  r = await handleArticles(new Request('https://x/api/articles', { method: 'POST', body: 'not json' }), deps);
  assert.equal(r.status, 400);
  r = await handleArticles(post({ ...ok, action: 'delete' }), deps);
  assert.equal(r.status, 400);
  for (const bad of [{ file: '../../netlify.toml' }, { file: '2026-10-23-x.md/../../y.md' }, { file: 'top-stories.mjs' }, { preview: 'FEDCBA9876543210' }, { preview: '' }]) {
    r = await handleArticles(post({ ...ok, ...bad }), deps);
    assert.equal(r.status, 400, `rejects ${JSON.stringify(bad)}`);
  }
  r = await handleArticles(post({ ...ok, preview: '0000000000000000' }), deps);
  assert.equal(r.status, 403, 'the preview code must match the article');
  r = await handleArticles(post({ ...ok, file: '2026-10-24-gone.md' }), deps);
  assert.equal(r.status, 404);
  assert.equal(puts.length, 0, 'nothing written by any of the refused requests');

  r = await handleArticles(post(ok), deps);
  let j = await r.json();
  assert.equal(r.status, 200, JSON.stringify(j));
  assert.equal(j.live, 'https://koponpodcast.com/articles/team-news-and-what-it-means/');
  assert.equal(puts.length, 1);
  assert.equal(puts[0].sha, 's0'); assert.equal(puts[0].branch, 'main');
  assert.match(puts[0].message, /^Publish article: Team news & what it means/);
  const after = files.get(name).text;
  assert.equal(after, draftText.replace('\nstatus: draft\n', '\nstatus: published\n'), 'only the status line changes');
  assert.deepEqual(checkArticle(parseArticle(after, name)), []);

  r = await handleArticles(post(ok), deps);
  j = await r.json();
  assert.equal(r.status, 200); assert.equal(j.already, true);
  assert.equal(puts.length, 1, 'pressing it twice does not write again');

  reset(draftText.replace(/summary: .*/, 'summary: ' + 'x'.repeat(200)));
  r = await handleArticles(post(ok), deps);
  assert.equal(r.status, 422, 'an article with problems is never published');
  assert.match((await r.json()).error, /summary/);
  assert.equal(puts.length, 0);

  reset();
  const racing = async (url, init = {}) => { if (init.method === 'PUT') files.set(name, { ...files.get(name), sha: 'changed' }); return gh(url, init); };
  r = await handleArticles(post(ok), { ...deps, fetchImpl: racing });
  assert.equal(r.status, 409, 'changed elsewhere in the meantime');

  r = await handleArticles(post(ok), { ...deps, fetchImpl: async () => new Response('{}', { status: 401 }) });
  assert.equal(r.status, 502);
  assert.match((await r.json()).error, /GITHUB_TOKEN/);
  r = await handleArticles(post(ok), { ...deps, fetchImpl: async () => { throw Object.assign(new Error('slow'), { name: 'TimeoutError' }); } });
  assert.equal(r.status, 502);
  assert.match((await r.json()).error, /took too long/);
});

// ---- Trends --------------------------------------------------------------------------------------
const NOW = Date.parse('2026-12-04T20:00:00Z');
const H = 3600;

test('trends: Reddit posts are filtered and ranked', () => {
  const kids = [
    { title: 'Match thread', score: 900, stickied: true, created_utc: NOW / 1000 - H },
    { title: 'Old', score: 5000, created_utc: NOW / 1000 - 50 * H },
    { title: 'NSFW', score: 4000, over_18: true, created_utc: NOW / 1000 - H },
    { title: 'Second', score: 300, created_utc: NOW / 1000 - 2 * H, permalink: '/r/LiverpoolFC/comments/2/', is_self: true, selftext: 'text', author: 'b', num_comments: 9 },
    { title: 'First', score: 800, created_utc: NOW / 1000 - 3 * H, permalink: '/r/LiverpoolFC/comments/1/', url: 'https://bbc.co.uk/x', author: 'a', link_flair_text: 'News' },
  ].map((data) => ({ data }));
  const p = redditPosts({ data: { children: kids } }, NOW);
  assert.deepEqual(p.map((x) => x.title), ['First', 'Second']);
  assert.equal(p[0].url, 'https://www.reddit.com/r/LiverpoolFC/comments/1/');
  assert.equal(p[0].link, 'https://bbc.co.uk/x');
  assert.equal(p[0].author, 'u/a');
  assert.equal(p[1].link, '');
});

test('trends: Bluesky posts are de-duplicated, on-topic and safe', () => {
  const post = (uri, text, likes, extra = {}) => ({ uri: `at://did:x/app.bsky.feed.post/${uri}`, author: { handle: 'fan.bsky.social', displayName: 'Fan' }, record: { text, createdAt: new Date(NOW - H * 1000).toISOString() }, likeCount: likes, repostCount: 0, ...extra });
  const p = blueskyPosts([[post('a', 'Up the Reds, Liverpool!', 10), post('b', 'Nothing to do with football', 999)], [post('a', 'Up the Reds, Liverpool!', 10), post('c', 'LFC win', 3, { repostCount: 10 }), post('d', 'Anfield rocking', 50, { labels: [{ val: 'porn' }] }), post('e', 'liverpool yesterday', 99, { record: { text: 'liverpool', createdAt: '2026-11-01T00:00:00Z' } })]], NOW);
  assert.deepEqual(p.map((x) => x.text), ['LFC win', 'Up the Reds, Liverpool!']);
  assert.equal(p[1].url, 'https://bsky.app/profile/fan.bsky.social/post/a');
});

test('trends: YouTube feed entries in the last two days, with views', () => {
  const entry = (id, title, when, views) => `<entry><yt:videoId>${id}</yt:videoId><title>${title}</title><published>${when}</published><media:statistics views="${views}"/></entry>`;
  const xml = `<feed>${entry('v1', 'Highlights &amp; reaction', '2026-12-04T10:00:00Z', 1200)}${entry('v2', 'Old one', '2026-11-20T10:00:00Z', 9999)}</feed>`;
  assert.deepEqual(youtubeFromFeed(xml, 'Liverpool FC', NOW), [{ title: 'Highlights & reaction', channel: 'Liverpool FC', views: 1200, url: 'https://www.youtube.com/watch?v=v1', created: '2026-12-04T10:00:00.000Z' }]);
});

const fakeNet = ({ reddit = 'ok', youtubeKey = false } = {}) => async (url, init = {}) => {
  const j = (o, s = 200) => new Response(JSON.stringify(o), { status: s });
  if (url.includes('access_token')) return init.headers?.Authorization === 'Basic aWQ6c2VjcmV0' ? j({ access_token: 'tok' }) : j({ error: 'nope' }, 401);
  if (url.includes('oauth.reddit.com')) { assert.equal(init.headers.Authorization, 'Bearer tok'); return j({ data: { children: [{ data: { title: 'OAuth post', score: 10, created_utc: NOW / 1000 - H, permalink: '/r/LiverpoolFC/comments/9/' } }] } }); }
  if (url.includes('reddit.com')) return reddit === 'ok' ? j({ data: { children: [] } }) : j({}, 403);
  if (url.includes('api.bsky.app')) return j({ posts: [{ uri: 'at://d/app.bsky.feed.post/z', author: { handle: 'f.bsky.social' }, record: { text: 'Liverpool!', createdAt: new Date(NOW - 1000).toISOString() }, likeCount: 1 }] });
  if (url.includes('googleapis.com/youtube/v3/search')) return j({ items: [{ id: { videoId: 'k1' } }, { id: { videoId: 'k2' } }] });
  if (url.includes('googleapis.com/youtube/v3/videos')) return j({ items: [{ id: 'k1', snippet: { title: 'Key video: Liverpool reaction', channelTitle: 'Ch', publishedAt: '2026-12-04T09:00:00Z' }, statistics: { viewCount: '77' } }, { id: 'k2', snippet: { title: 'Chelsea 2-1 Crystal Palace | HIGHLIGHTS', channelTitle: 'Chelsea Football Club', publishedAt: '2026-12-04T09:00:00Z' }, statistics: { viewCount: '999999' } }] });
  if (url.includes('youtube.com/feeds')) return new Response('<feed><entry><yt:videoId>f1</yt:videoId><title>Feed video</title><published>2026-12-04T10:00:00Z</published><media:statistics views="5"/></entry></feed>');
  return new Response('<rss><channel></channel></rss>', { status: 200 });
};

test('trends: each source reports how it got on, and one failing never stops the rest', async () => {
  const t = await gatherTrends({ fetchImpl: fakeNet({ reddit: 'blocked' }), config, now: NOW });
  assert.deepEqual(t.sources.reddit, { ok: false, error: 'HTTP 403' });
  assert.equal(t.sources.bluesky.ok, true);
  assert.equal(t.sources.youtube.via, 'channel feeds');
  assert.ok(Array.isArray(t.news.top) && Array.isArray(t.news.items));
  assert.equal(t.generated, '2026-12-04T20:00:00.000Z');
  const k = await gatherTrends({ fetchImpl: fakeNet(), config, now: NOW, env: { REDDIT_CLIENT_ID: 'id', REDDIT_CLIENT_SECRET: 'secret', YOUTUBE_API_KEY: 'yk' } });
  assert.equal(k.sources.reddit.via, 'Reddit API');
  assert.deepEqual(k.reddit.map((p) => p.title), ['OAuth post']);
  assert.deepEqual(k.youtube.map((v) => [v.title, v.views]), [['Key video: Liverpool reaction', 77]], 'other clubs\' videos are left out');
  const bad = await gatherTrends({ fetchImpl: fakeNet(), config, now: NOW, env: { REDDIT_CLIENT_ID: 'id', REDDIT_CLIENT_SECRET: 'wrong' } });
  assert.equal(bad.sources.reddit.ok, false);
});

test('trends: the /api/trends address is cached briefly when sources fail', async () => {
  const r = await handleTrends(new Request('https://x/api/trends'), { fetchImpl: fakeNet({ reddit: 'blocked' }), now: NOW });
  assert.equal(r.headers.get('X-Robots-Tag'), 'noindex');
  assert.match(r.headers.get('Netlify-CDN-Cache-Control'), /s-maxage=1800/);
  const body = await r.json();
  assert.equal(body.sources.reddit.ok, false);
  const down = await handleTrends(new Request('https://x/api/trends'), { fetchImpl: async () => new Response('down', { status: 503 }), now: NOW });
  assert.match(down.headers.get('Netlify-CDN-Cache-Control'), /s-maxage=120/);
});

// ---- a predicted XI drawn as a line-up graphic -------------------------------------------
import { xiLine } from '../lib/markdown.mjs';
import { xiGraphic, findInSquad } from '../src/article-templates.mjs';

const COV = 'Alisson; Szoboszlai, Araújo, Jacquet, Tsimikas; Nyoni, Mac Allister; Frimpong, Wirtz, Barcola; Isak.';
const SQUAD = [
  ['Alisson Becker', 'Becker', '1'], ['Dominik Szoboszlai', 'Szoboszlai', '8'], ['Ronald Araujo', 'Araujo', '33'], ['Jérémy Jacquet', 'Jacquet', '5'], ['Kostas Tsimikas', 'Tsimikas', '21'],
  ['Trey Nyoni', 'Nyoni', '42'], ['Alexis Mac Allister', 'Mac Allister', '10'], ['Jeremie Frimpong', 'Frimpong', '30'], ['Florian Wirtz', 'Wirtz', '7'], ['Bradley Barcola', 'Barcola', '29'],
  ['Alexander Isak', 'Isak', '9'], ['Alexis Example', 'Example', '99'], ['Curtis Jones', 'Jones', '17'],
].map(([name, short, num]) => ({ id: name.toLowerCase().replace(/ /g, '-'), name, short, num, photo: `https://images.fotmob.com/image_resources/playerimages/${num}.png`, flag: 'https://a.espncdn.com/i/teamlogos/countries/500/fra.png' }));

test('a predicted XI line is recognised, with its formation from the lines', () => {
  assert.deepEqual(xiLine(COV), { formation: '4-2-3-1', rows: [['Alisson'], ['Szoboszlai', 'Araújo', 'Jacquet', 'Tsimikas'], ['Nyoni', 'Mac Allister'], ['Frimpong', 'Wirtz', 'Barcola'], ['Isak']] });
  assert.equal(xiLine(`Predicted XI: ${COV}`).formation, '4-2-3-1');
  assert.equal(xiLine(`**Predicted XI:** ${COV}`).formation, '4-2-3-1');
  assert.equal(xiLine('Alisson; Frimpong, Araújo, Jacquet, Tsimikas; Szoboszlai, Mac Allister, Wirtz; Ngumoha, Isak, Muñoz.').formation, '4-3-3');
  // ordinary sentences with semicolons, or the wrong number of players, stay as text
  assert.equal(xiLine('He started well; then he tired, and we lost; a shame.'), null);
  assert.equal(xiLine('Alisson; Szoboszlai, Araújo, Jacquet; Isak.'), null);
  assert.equal(xiLine('Alisson, Becker; Szoboszlai, Araújo, Jacquet, Tsimikas; Nyoni, Mac Allister; Frimpong, Wirtz; Isak.'), null);
});

test('players are found in the squad by surname, full name or the short name on the shirt', () => {
  assert.equal(findInSquad(SQUAD, 'Araújo').num, '33');
  assert.equal(findInSquad(SQUAD, 'Mac Allister').name, 'Alexis Mac Allister');
  assert.equal(findInSquad(SQUAD, 'Alisson').name, 'Alisson Becker');
  assert.equal(findInSquad(SQUAD, 'Jacquet').name, 'Jérémy Jacquet');
  assert.equal(findInSquad(SQUAD, 'Alexis'), null, 'two Alexises: no guess');
  assert.equal(findInSquad(SQUAD, 'Nobody'), null);
});

test('the article draws the XI on the Pick your XI pitch, tappable, with an invitation to pick your own', () => {
  const ctx = { builtAt: new Date('2027-01-02T10:00:00Z'), stats: { team: { name: 'Liverpool' }, fans: { squad: SQUAD, lineup: { kickoff: '2027-01-02T15:00Z', closes: '2027-01-02T15:00Z', isHome: true, opp: { shortName: 'Coventry' } } } } };
  const body = `Some words.\n\n*Our guess.*\n\n${COV}\n\nMore words.`;
  const html = markdown(body, { xi: (t, text) => xiGraphic(ctx, t, text) });
  assert.match(html, /<figure class="art-xi">/);
  assert.equal((html.match(/class="spot lv-tap"/g) || []).length, 11);
  assert.match(html, /class="pitch pitch-tap art-xi-pitch"/);
  assert.match(html, /<span class="spot-name" aria-hidden="true">Becker<\/span>/);
  assert.match(html, /<span class="spot-num" aria-hidden="true">33<\/span>/);
  assert.match(html, /RB: Dominik Szoboszlai, number 8/);
  assert.match(html, /LW: Bradley Barcola, number 29/);
  assert.match(html, /ST: Alexander Isak, number 9/);
  assert.match(html, /href="\/fans\/lineup\/">Pick your XI v Coventry<\/a>/);
  assert.match(html, /<p class="visually-hidden">Alisson; Szoboszlai/, 'the list is still there for screen readers');
  assert.match(html, /<p>Some words.<\/p>/);
  assert.match(html, /<p>More words.<\/p>/);
  // after kick-off: the invitation is for the next match
  const later = xiGraphic({ ...ctx, builtAt: new Date('2027-01-02T17:00:00Z') }, xiLine(COV), COV);
  assert.match(later, /Pick your XI<\/a>/);
  assert.doesNotMatch(later, /v Coventry/);
  // a player not in the squad still gets his place, with initials
  const odd = xiGraphic(ctx, xiLine(COV.replace('Isak', 'Someone New')), COV);
  assert.match(odd, /ST: Someone New/);
  // without the drawer (e.g. the plain-text word count) it stays a paragraph
  assert.match(markdown(COV), /^<p>Alisson; Szoboszlai/);
});
