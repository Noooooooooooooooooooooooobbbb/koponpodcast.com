// Every Premier League player's date of birth, from the Premier League's own squad lists (one per club, keyed by the
// Opta player id the rest of the stats use). Kept between builds and fetched again once a week, or sooner (at most
// daily) when someone who has played isn't in it yet.
const SDP = 'https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v2/competitions/8/seasons';
const PLAYER = 'https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v1/players';
const HEADERS = { Accept: 'application/json', Origin: 'https://www.premierleague.com', Referer: 'https://www.premierleague.com/' };
const DAY = 86400000;

/** The season the Premier League files this date under (2026 for 2026/27) */
export const plSeason = (now = new Date()) => (now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1);

/** Dates of birth by Opta player code, from each club's squad list */
export async function fetchBirths(fetchImpl, clubCodes, cache = {}, { now = new Date(), want = [] } = {}) {
  const have = cache.dob || {};
  const age = now.getTime() - Date.parse(cache.at || 0);
  const missing = want.filter((c) => c && !have[c]);
  if (Object.keys(have).length && (age < 7 * DAY) && !(missing.length && age > DAY)) return cache;
  const dob = { ...have };
  let ok = 0;
  const season = plSeason(now);
  await Promise.all(clubCodes.filter(Boolean).map(async (club) => {
    try {
      const r = await fetchImpl(`${SDP}/${season}/teams/${club}/squad`, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
      if (!r.ok) return;
      const j = await r.json();
      for (const p of j?.players || []) if (/^\d+$/.test(String(p?.id || '')) && /^\d{4}-\d{2}-\d{2}$/.test(p?.dates?.birth || '')) dob[String(p.id)] = p.dates.birth;
      ok++;
    } catch { /* that club next time */ }
  }));
  // players no longer in a squad list (moved on during the season): their own record, a few at a time
  for (const code of want.filter((c) => /^\d+$/.test(String(c)) && !dob[c]).slice(0, 40)) {
    try {
      const r = await fetchImpl(`${PLAYER}/${code}`, { headers: HEADERS, signal: AbortSignal.timeout(10000) });
      if (!r.ok) continue;
      const j = await r.json();
      const b = (Array.isArray(j) ? j : [j]).map((x) => x?.dates?.birth).find((d) => /^\d{4}-\d{2}-\d{2}$/.test(d || ''));
      if (b) { dob[String(code)] = b; ok++; }
    } catch { /* next time */ }
  }
  if (ok) { cache.dob = dob; cache.at = now.toISOString(); }
  return cache;
}

export { ageOn, longDate } from '../../src/assets/pro-core.js';
