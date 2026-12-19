// GET /api/player-match?m=<match>&p=<player> — one player's numbers in one Premier League
// match (both are Opta numbers), grouped for the live centre's player pop-up.
// Netlify's CDN shares each answer for 30 seconds, so a popular player during a match is
// fetched from the Premier League about twice a minute however many people tap him.
import { playerMatch } from '../../lib/playermatch.mjs';

export async function handlePlayerMatch(req, { fetchImpl = globalThis.fetch } = {}) {
  const u = new URL(req.url);
  let data, status = 200;
  try {
    data = await playerMatch({ fetchImpl, m: u.searchParams.get('m'), p: u.searchParams.get('p'), signal: AbortSignal.timeout(8000) });
    if (data.error) status = data.status || 400;
  } catch {
    data = { error: 'The Premier League’s numbers can’t be reached just now.' }; status = 502;
  }
  const s = status === 200 ? 30 : status === 404 ? 30 : 10;
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': `public, durable, s-maxage=${s}, stale-while-revalidate=${s}`,
    },
  });
}

export default async (req) => handlePlayerMatch(req);
export const config = { path: '/api/player-match' };
