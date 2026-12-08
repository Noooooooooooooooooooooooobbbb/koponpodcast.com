// The "Publish" button on a draft's private preview page (POST /api/articles).
// It changes the article's "status: draft" line to "status: published" in the
// GitHub repository, which makes Netlify rebuild the site with the article live.
// It uses the same Netlify settings as the top-stories editor (see lib/editor.mjs):
//   EDITOR_PASSWORD, GITHUB_TOKEN, GITHUB_REPO, and optionally GITHUB_BRANCH and
//   GITHUB_ARTICLES_DIR (default: the folder of GITHUB_FILE + "/articles",
//   which is "kopon-site/content/articles").
// The request must give the article's file name AND its private preview code, so
// only someone who has the preview link and the editor password can publish it.
import { passwordOk } from './editor.mjs';
import { parseArticle, checkArticle, articlePath } from './articles.mjs';

const FILE = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*\.md$/;
const PREVIEW = /^[a-f0-9]{16}$/;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

/** The article text with its status line changed (null if there is no status line in the --- block) */
export function withStatus(text, status) {
  const src = String(text);
  const re = /^(---\r?\n[\s\S]*?\r?\n)status:[^\S\r\n]*\w+/;
  return re.test(src) ? src.replace(re, `$1status: ${status}`) : null;
}

export function articlesDir(env) {
  if (env.GITHUB_ARTICLES_DIR) return String(env.GITHUB_ARTICLES_DIR).replace(/^\/+|\/+$/g, '');
  const file = String(env.GITHUB_FILE || 'kopon-site/content/top-stories.mjs').replace(/^\/+/, '');
  const dir = file.includes('/') ? file.slice(0, file.lastIndexOf('/')) : '';
  return dir ? `${dir}/articles` : 'articles';
}

/**
 * @param {Request} req
 * @param {{ env: object, fetchImpl?: Function, siteUrl?: string, delay?: (ms) => Promise<void> }} deps
 */
export async function handleArticles(req, { env, fetchImpl = globalThis.fetch, siteUrl = '', delay = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  if (req.method !== 'POST') return json(405, { error: 'Use POST' });
  if (!env.EDITOR_PASSWORD || String(env.EDITOR_PASSWORD).length < 8) return json(503, { error: 'Publishing is not switched on yet: add EDITOR_PASSWORD (8+ characters) in Netlify.' });
  let body;
  try { body = await req.json(); } catch { return json(400, { error: 'Bad request' }); }
  if (!passwordOk(body?.password, env.EDITOR_PASSWORD)) { await delay(800); return json(401, { error: 'Wrong password' }); }
  if (body.action !== 'publish') return json(400, { error: 'Unknown action' });
  const file = String(body.file || ''), preview = String(body.preview || '');
  if (!FILE.test(file) || !PREVIEW.test(preview)) return json(400, { error: 'This page is not a draft article.' });

  const repo = String(env.GITHUB_REPO || '').trim().replace(/^https:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/+$/, '');
  if (!env.GITHUB_TOKEN || !/^[\w.-]+\/[\w.-]+$/.test(repo)) return json(503, { error: 'Publishing is not set up yet: add GITHUB_TOKEN and GITHUB_REPO in Netlify.' });
  const branch = env.GITHUB_BRANCH || 'main';
  const url = `https://api.github.com/repos/${repo}/contents/${[...articlesDir(env).split('/'), file].filter(Boolean).map(encodeURIComponent).join('/')}`;
  const headers = { Authorization: `Bearer ${env.GITHUB_TOKEN}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'KopOnEditor/1.0' };
  const ghError = (status) => `GitHub said ${status}${[401, 403, 404].includes(status) ? ' (check GITHUB_TOKEN, GITHUB_REPO and the token\'s permissions)' : ''}`;

  try {
    const res = await fetchImpl(`${url}?ref=${encodeURIComponent(branch)}`, { headers, signal: AbortSignal.timeout(10000) });
    if (res.status === 404) return json(404, { error: 'This draft is no longer on the site (it may have been renamed or deleted).' });
    if (!res.ok) return json(502, { error: ghError(res.status) });
    const meta = await res.json();
    const text = Buffer.from(meta.content || '', 'base64').toString('utf8');
    let a;
    try { a = parseArticle(text, file); } catch (err) { return json(422, { error: `The article file can't be read: ${err.message}` }); }
    if (a.preview !== preview) return json(403, { error: 'This preview link does not match the article.' });
    const live = `${siteUrl}${articlePath(a)}`;
    if (a.status === 'published') return json(200, { ok: true, already: true, live, title: a.title });
    const next = withStatus(text, 'published');
    if (!next) return json(422, { error: 'Could not find the status line in the article.' });
    const problems = checkArticle(parseArticle(next, file));
    if (problems.length) return json(422, { error: `The article needs fixing before it can go live: ${problems.join('; ')}` });

    const put = await fetchImpl(url, {
      method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(15000),
      body: JSON.stringify({ message: `Publish article: ${a.title} (from the Publish button)`, content: Buffer.from(next, 'utf8').toString('base64'), sha: meta.sha, branch }),
    });
    if (put.status === 409 || put.status === 422) return json(409, { error: 'The article was changed somewhere else in the meantime. Reload the page and try again.' });
    if (!put.ok) return json(502, { error: ghError(put.status) });
    return json(200, { ok: true, live, title: a.title });
  } catch (err) {
    return json(502, { error: err?.name === 'TimeoutError' ? 'GitHub took too long to answer. Try again in a minute.' : (err?.message || 'Something went wrong') });
  }
}
