// GET /api/trends — today's Liverpool news, top r/LiverpoolFC posts, popular Bluesky posts and
// trending YouTube videos, for the nightly article. Netlify's CDN keeps one copy for 30 minutes.
// Optional keys (Netlify → Environment variables): REDDIT_CLIENT_ID, REDDIT_CLIENT_SECRET, YOUTUBE_API_KEY.
import { gatherTrends } from '../../lib/trends.mjs';
import siteConfig from '../../site.config.mjs';

const env = (k) => globalThis.Netlify?.env?.get?.(k) ?? process.env[k];

export async function handleTrends(req, { fetchImpl = globalThis.fetch, now = Date.now(), envs = {} } = {}) {
  const data = await gatherTrends({ fetchImpl, env: envs, config: siteConfig, now });
  // only keep a copy for 30 minutes when at least two sources actually returned something
  const okCount = Object.values(data.sources).filter((s) => s.ok && s.count > 0).length;
  return new Response(JSON.stringify(data, null, 1), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': okCount >= 2 ? 'public, durable, s-maxage=1800, stale-while-revalidate=600' : 'public, s-maxage=120',
      'X-Robots-Tag': 'noindex',
    },
  });
}

export default async (req) => handleTrends(req, {
  now: env('KOPON_NOW') ? Date.parse(env('KOPON_NOW')) : Date.now(),
  envs: { REDDIT_CLIENT_ID: env('REDDIT_CLIENT_ID'), REDDIT_CLIENT_SECRET: env('REDDIT_CLIENT_SECRET'), YOUTUBE_API_KEY: env('YOUTUBE_API_KEY') },
});

export const config = { path: '/api/trends' };
