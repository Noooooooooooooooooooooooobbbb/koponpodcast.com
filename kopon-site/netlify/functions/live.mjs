// GET /api/live — Liverpool's live match (or the next one) as JSON.
// Netlify's CDN keeps one shared copy for a few seconds, so however many people are
// watching, ESPN is asked only about three times a minute during a match.
import { liveNow, startShape, applyStartShape } from '../../lib/live.mjs';
import manualStarts from '../../content/start-lineups.json' with { type: 'json' };
import { openStore } from '../../lib/fans/store.mjs';
import siteConfig from '../../site.config.mjs';

const env = (k) => globalThis.Netlify?.env?.get?.(k) ?? process.env[k];

// how long everyone can share one answer (seconds)
export function cacheSeconds(data) {
  if (data.state === 'in') return 20;
  if (data.state === 'pre') return 60;
  if (data.state === 'post') return 120;
  if (data.state === 'error') return 30;
  return 300;
}

const saved = new Set(); // matches whose starting positions are already recorded (while the function stays warm)

/** Record a match's starting positions, once (a failure never stops the live centre) */
async function recordStart(data, store) {
  const shape = startShape(data);
  if (!shape || saved.has(shape.id)) return;
  try {
    const s = store || await openStore('match-starts');
    if (!(await s.get(shape.id, { type: 'json' }))) await s.setJSON(shape.id, shape);
    saved.add(shape.id);
  } catch { /* next request */ }
}

export async function handleLive(req, { fetchImpl = globalThis.fetch, now = new Date(), teamId = String(siteConfig.stats?.espnTeamId || '364'), store = null } = {}) {
  // ?start=<match>: the recorded starting positions (for the build's match pages)
  const start = new URL(req.url).searchParams.get('start');
  if (start) {
    let shape = null;
    try { shape = /^\d+$/.test(start) ? await (store || await openStore('match-starts')).get(start, { type: 'json' }) : null; } catch { /* none */ }
    return new Response(JSON.stringify(shape || { none: true }), { status: shape ? 200 : 404, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=0, must-revalidate', 'Netlify-CDN-Cache-Control': `public, s-maxage=${shape ? 86400 : 60}` } });
  }
  let data;
  try {
    data = await liveNow({ fetchImpl, teamId, now, signal: AbortSignal.timeout(9000) });
  } catch (err) {
    data = { state: 'error', message: 'Live updates are paused for a moment.', updated: now.toISOString() };
  }
  if (data.state === 'pre' || data.state === 'in') await recordStart(data, store);
  // after the final whistle, show the line-ups in their starting positions (ESPN's are the shape at the end)
  if (data.state === 'post' && data.lineups) {
    let shape = manualStarts[String(data.id)] || null;
    if (!shape) { try { shape = await (store || await openStore('match-starts')).get(String(data.id), { type: 'json' }); } catch { /* none */ } }
    if (shape) applyStartShape(data.lineups, shape);
  }
  const s = cacheSeconds(data);
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      // browsers always ask again (the page has its own timing); Netlify's CDN shares one copy for everyone
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${s}, stale-while-revalidate=${s}`,
    },
  });
}

export default async (req) => {
  // KOPON_NOW: a fixed "now", only ever set by the local preview and tests
  const now = env('KOPON_NOW') ? new Date(env('KOPON_NOW')) : new Date();
  return handleLive(req, { now });
};

export const config = { path: '/api/live' };
