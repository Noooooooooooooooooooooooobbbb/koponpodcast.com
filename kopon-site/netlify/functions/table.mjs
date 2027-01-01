// GET /api/table: the Premier League table as it stands, with live scores during matches.
// Netlify's CDN shares one copy between everyone (30 seconds while matches are on, 2 minutes
// otherwise), so the Premier League is asked a couple of times a minute at most.
import { fetchLiveTable } from '../../lib/live-table.mjs';

export async function handleTable(req, { fetchImpl = globalThis.fetch, now = Date.now() } = {}) {
  let data, status = 200;
  try { data = await fetchLiveTable(fetchImpl, { now, signal: AbortSignal.timeout(9000) }); } catch { data = { error: 'The Premier League table can’t be reached just now.' }; status = 502; }
  const s = status !== 200 ? 15 : data.live ? 30 : 120;
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${s}, stale-while-revalidate=${s}`,
    },
  });
}

export default async (req) => handleTable(req);
export const config = { path: '/api/table' };
