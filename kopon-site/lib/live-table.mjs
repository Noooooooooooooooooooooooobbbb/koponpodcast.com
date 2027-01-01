// The Premier League table straight from the Premier League, updated as goals go in.
// Used by /api/table (the page refreshes its table from it, live during matches) and by
// the site build (so the built table is as current as the build), plus the 15-minute
// checker (it rebuilds the site when another Premier League match has finished).
import { clubKey } from '../src/assets/club-key.js';

const API = 'https://footballapi.pulselive.com/football';
const HEADERS = { Origin: 'https://www.premierleague.com', Referer: 'https://www.premierleague.com/', Accept: 'application/json' };
let seasonMemo = null; // { id, t }

async function get(fetchImpl, path, signal) {
  const r = await fetchImpl(`${API}/${path}`, { headers: HEADERS, signal: signal || AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`Premier League said ${r.status}`);
  return r.json();
}

async function seasonId(fetchImpl, now, signal) {
  if (seasonMemo && now - seasonMemo.t < 6 * 3600000) return seasonMemo.id;
  const j = await get(fetchImpl, 'competitions/1/compseasons?page=0&pageSize=1', signal);
  const id = j.content?.[0]?.id;
  if (!id) throw new Error('no Premier League season');
  seasonMemo = { id, t: now };
  return id;
}

// W/D/L from the team's point of view, oldest first
export function formOf(entry) {
  const me = entry.team?.id;
  return (entry.form || []).filter((f) => f.status === 'C' || !f.status).map((f) => {
    if (f.outcome === 'D') return 'D';
    const home = f.teams?.[0]?.team?.id === me;
    return (f.outcome === 'H') === home ? 'W' : 'L';
  }).slice(-5).join('');
}

export function shapeTable(standings, liveFixtures = []) {
  const entries = standings?.tables?.[0]?.entries || [];
  const rows = entries.map((e) => ({
    key: clubKey(e.team?.name), name: e.team?.shortName || e.team?.name || '', opta: e.team?.altIds?.opta || '',
    pos: e.position, P: e.overall?.played ?? 0, W: e.overall?.won ?? 0, D: e.overall?.drawn ?? 0, L: e.overall?.lost ?? 0,
    GF: e.overall?.goalsFor ?? 0, GA: e.overall?.goalsAgainst ?? 0, GD: e.overall?.goalsDifference ?? 0, Pts: e.overall?.points ?? 0, form: formOf(e),
  })).sort((a, b) => a.pos - b.pos);
  const playing = [];
  const games = [];
  for (const f of liveFixtures) {
    const [h, a] = f.teams || [];
    if (!h || !a) continue;
    playing.push(clubKey(h.team?.name), clubKey(a.team?.name));
    games.push({ home: h.team?.shortName || h.team?.name, away: a.team?.shortName || a.team?.name, hs: h.score ?? 0, as: a.score ?? 0, clock: f.clock?.label || '' });
  }
  return { rows, live: games.length > 0, playing, games, played: rows.reduce((n, r) => n + r.P, 0) };
}

export async function fetchLiveTable(fetchImpl = globalThis.fetch, { now = Date.now(), signal = null } = {}) {
  const id = await seasonId(fetchImpl, now, signal);
  const [st, lv] = await Promise.all([
    get(fetchImpl, `standings?compSeasons=${id}&altIds=true&detail=2&live=true`, signal),
    get(fetchImpl, `fixtures?comps=1&compSeasons=${id}&statuses=L&pageSize=20`, signal).catch(() => ({ content: [] })),
  ]);
  const t = shapeTable(st, lv.content || []);
  if (t.rows.length < 10) throw new Error('the Premier League table was empty');
  return { updated: new Date(now).toISOString(), source: 'Premier League', ...t };
}

// Put the Premier League's numbers (and order) onto the rows the site already has (which carry
// ESPN's ids, names and badges). Only when every club lines up; otherwise leave them alone.
export function overlayTable(rows, table) {
  if (!rows?.length || !table?.rows?.length || rows.length !== table.rows.length) return null;
  const byKey = new Map(table.rows.map((r) => [r.key, r]));
  const out = [];
  for (const r of rows) {
    const t = byKey.get(clubKey(r.full)) || byKey.get(clubKey(r.name));
    if (!t) return null;
    out.push({ ...r, pos: t.pos, P: t.P, W: t.W, D: t.D, L: t.L, GF: t.GF, GA: t.GA, GD: t.GD, Pts: t.Pts, form: t.form || r.form || '' });
  }
  if (new Set(out.map((r) => r.pos)).size !== out.length) return null;
  return out.sort((a, b) => a.pos - b.pos);
}
