// Finding a line-up player in /data/players.json (every Premier League player who has played this
// season). The Premier League's line-ups carry each player's Opta code, which is Fantasy Premier
// League's player code, so that's an exact match; ESPN's line-ups only have a name, so then it's the
// name, at his club if we can tell which one.
export const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function findPlayer(D, { opta = '', name = '', abbr = '' } = {}) {
  const list = D?.players || [];
  if (opta) { const p = list.find((x) => x.code != null && String(x.code) === String(opta)); if (p) return p; }
  const f = fold(name);
  if (!f) return null;
  const club = abbr ? Object.entries(D.teams || {}).find(([, s]) => String(s).toUpperCase() === String(abbr).toUpperCase())?.[0] : null;
  const atClub = club ? list.filter((p) => String(p.team) === String(club)) : [];
  const names = (p) => [p.name, p.web].map(fold);
  const exact = (pool) => pool.filter((p) => names(p).includes(f));
  // same surname and first initial ("Alisson Becker" ~ "Alisson Ramses Becker")
  const w = f.split(' '), last = w[w.length - 1];
  // or his surname anywhere in the name, or as his short name ("Dominic Solanke" ~ "Dominic Solanke-Mitchell")
  const close = (pool) => pool.filter((p) => { const k = fold(p.name).split(' '); return (k.includes(last) || fold(p.web) === last) && k[0][0] === w[0][0]; });
  for (const pool of [atClub, list]) {
    if (!pool.length) continue;
    const e = exact(pool); if (e.length === 1 || (e.length && pool === atClub)) return e[0];
    const c = close(pool); if (c.length === 1 || (c.length && pool === atClub)) return c.sort((a, b) => b.mins - a.mins)[0];
  }
  // a one-word name ("Alisson") at his club
  if (atClub.length && w.length === 1) { const one = atClub.filter((p) => fold(p.name).split(' ').includes(f) || fold(p.web) === f); if (one.length === 1) return one[0]; }
  return null;
}

/** players.json → { gw, lfc, teams, players: [objects] } */
export const unpack = (j) => ({ ...j, players: (j.rows || []).map((row) => Object.fromEntries(j.keys.map((k, i) => [k, row[i]]))) });
