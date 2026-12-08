// POST /api/articles — the Publish button on draft preview pages (see lib/article-publish.mjs)
import { handleArticles } from '../../lib/article-publish.mjs';
import { openStore } from '../../lib/fans/store.mjs';
import { overLimit, connectionOf } from '../../lib/fans/api.mjs';
import siteConfig from '../../site.config.mjs';
import { createHash } from 'node:crypto';

const ENV_KEYS = ['EDITOR_PASSWORD', 'GITHUB_TOKEN', 'GITHUB_REPO', 'GITHUB_FILE', 'GITHUB_BRANCH', 'GITHUB_ARTICLES_DIR', 'FANS_SALT', 'KOPON_STORE_DIR'];
const env = () => Object.fromEntries(ENV_KEYS.map((k) => [k, globalThis.Netlify?.env?.get?.(k) ?? process.env[k]]));

export default async (req, context) => {
  const e = env();
  // at most 40 tries an hour from one connection (shared with the editor), so the password can't be guessed by brute force
  if (req.method === 'POST') {
    try {
      const store = await openStore('kopon-fans', e);
      const conn = createHash('sha256').update(`${e.FANS_SALT || ''}|editor|${connectionOf(req, context)}`).digest('hex').slice(0, 32);
      if (await overLimit(store, `edtries/${conn}`, 40, 3600000, Date.now())) {
        return new Response(JSON.stringify({ error: 'Too many attempts. Try again in an hour.' }), { status: 429, headers: { 'Content-Type': 'application/json' } });
      }
    } catch { /* storage unavailable: carry on (the password is still checked) */ }
  }
  return handleArticles(req, { env: e, siteUrl: siteConfig.siteUrl });
};

export const config = { path: '/api/articles' };
