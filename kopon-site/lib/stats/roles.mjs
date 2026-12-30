// Each Premier League player's specialist role (full back, winger, striker, …), from where he lined up in the
// Premier League's own line-ups this season. Each line-up comes with the formation, row by row from the goalkeeper
// forwards, so a player on the edge of a back four is a full back, on the edge of a front three a winger, and so on.
// His role is the one he has started in most. Line-ups are kept between builds, so each match is only fetched once.
const PL = 'https://footballapi.pulselive.com/football';
const HEADERS = { Origin: 'https://www.premierleague.com', Referer: 'https://www.premierleague.com/', Accept: 'application/json' };

/** The role of each slot in one formation: rows is [[gk], [defenders…], …, [attackers…]] of player ids */
export function slotRoles(rows) {
  const out = new Map();
  if (!Array.isArray(rows) || rows.length < 3) return out;
  const n = rows.length;
  const set = (row, edge, middle) => row.forEach((id, i) => out.set(String(id), row.length >= 3 && (i === 0 || i === row.length - 1) ? edge : middle));
  for (const id of rows[0]) out.set(String(id), 'GK');
  const back = rows[1];
  // a back four or five has full backs (or wing-backs) on the ends; a back three is all centre backs
  if (back.length >= 4) set(back, 'FB', 'CB'); else back.forEach((id) => out.set(String(id), 'CB'));
  let wingBacks = back.length === 3;
  for (let i = 2; i < n - 1; i++) {
    const row = rows[i], ahead = i === n - 2 && n > 4; // the row just behind the strikers, when there are two or more midfield rows
    if (row.length >= 4) { set(row, wingBacks ? 'FB' : 'W', ahead && row.length === 4 ? 'CM' : ahead ? 'AM' : 'CM'); wingBacks = false; }
    else if (ahead) set(row, 'W', 'AM');
    else row.forEach((id) => out.set(String(id), 'CM'));
  }
  set(rows[n - 1], 'W', 'ST');
  return out;
}

/** Which side each wide player was on: every row is listed from right to left, so the first of three or more is on
 *  the right and the last on the left */
export function slotSides(rows) {
  const out = new Map();
  if (!Array.isArray(rows) || rows.length < 3) return out;
  for (const row of rows.slice(1)) if (row.length >= 3) { out.set(String(row[0]), 'R'); out.set(String(row[row.length - 1]), 'L'); }
  return out;
}

/** A role from the Premier League's own position wording, for a player who hasn't started a league game */
export function roleFromWords(s) {
  const t = String(s || '').toLowerCase();
  if (/goalkeeper/.test(t)) return 'GK';
  if (/full back|wing back|wing-back/.test(t)) return 'FB';
  if (/central defender|centre back|center back/.test(t)) return 'CB';
  if (/winger|wide midfielder/.test(t)) return 'W';
  if (/attacking midfielder/.test(t)) return 'AM';
  if (/defensive midfielder|central midfielder/.test(t)) return 'CM';
  if (/striker|centre forward|center forward/.test(t)) return 'ST';
  return null;
}

const optaCode = (p) => { const m = /^p?(\d+)$/.exec(String(p?.altIds?.opta || '')); return m ? Number(m[1]) : null; };

/** One match's line-ups, slimmed to [opta code, role or position words, started?] */
export function slimLineups(fx) {
  const out = [];
  for (const tl of fx?.teamLists || []) {
    const slots = slotRoles(tl.formation?.players), sides = slotSides(tl.formation?.players);
    for (const p of tl.lineup || []) { const c = optaCode(p); if (c) out.push([c, slots.get(String(p.id)) || roleFromWords(p.info?.positionInfo) || '', 1, sides.get(String(p.id)) || '']); }
    for (const p of tl.substitutes || []) { const c = optaCode(p); if (c) out.push([c, roleFromWords(p.info?.positionInfo) || '', 0]); }
  }
  return out;
}

async function getJson(fetchImpl, url, ms = 20000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { const r = await fetchImpl(url, { headers: HEADERS, signal: ctrl.signal }); if (!r.ok) throw new Error(`HTTP ${r.status}`); return await r.json(); } finally { clearTimeout(t); }
}

/** The finished Premier League matches of this season with their line-ups (fetching only the new ones) */
export async function fetchLineups(fetchImpl, cache = {}, { maxNew = 400, pages = 12 } = {}) {
  const cs = await getJson(fetchImpl, `${PL}/competitions/1/compseasons?page=0&pageSize=1`);
  const season = cs?.content?.[0]?.id;
  if (!season) throw new Error('no Premier League season');
  if (cache.v !== 2 || cache.season !== season) { cache.v = 2; cache.season = season; cache.fx = {}; }
  const ids = [];
  for (let page = 0; page < pages; page++) {
    const j = await getJson(fetchImpl, `${PL}/fixtures?comps=1&compSeasons=${season}&page=${page}&pageSize=40&sort=desc&statuses=C&altIds=true`, 30000);
    for (const m of j?.content || []) if (m?.id) ids.push(Math.round(m.id));
    if (!j?.content?.length || page + 1 >= (j.pageInfo?.numPages || 0)) break;
  }
  const todo = ids.filter((id) => !cache.fx[id]).slice(0, maxNew);
  for (let i = 0; i < todo.length; i += 8) {
    await Promise.all(todo.slice(i, i + 8).map(async (id) => {
      try { const l = slimLineups(await getJson(fetchImpl, `${PL}/fixtures/${id}?altIds=true`)); if (l.length) cache.fx[id] = l; } catch { /* next build */ }
    }));
  }
  return cache;
}

/** Each player's role (by opta code) from the kept line-ups: the role he has started in most */
export function rolesFrom(cache) {
  const starts = new Map(), words = new Map();
  for (const list of Object.values(cache?.fx || {})) {
    for (const [code, role, st] of list) {
      if (!role) continue;
      if (st) { const m = starts.get(code) || {}; m[role] = (m[role] || 0) + 1; starts.set(code, m); }
      else if (!words.has(code)) words.set(code, role);
    }
  }
  const out = new Map();
  for (const [code, m] of starts) out.set(code, Object.entries(m).sort((a, b) => b[1] - a[1])[0][0]);
  for (const [code, r] of words) if (!out.has(code)) out.set(code, r);
  return out;
}

/** Each wide player's usual side (by opta code), 'L' or 'R', from his starts in his main role (two-thirds of them on one side) */
export function sidesFrom(cache, roles) {
  const n = new Map();
  for (const list of Object.values(cache?.fx || {})) {
    for (const [code, role, st, side] of list) {
      if (!st || !side || role !== roles.get(code)) continue;
      const m = n.get(code) || { L: 0, R: 0 }; m[side]++; n.set(code, m);
    }
  }
  const out = new Map();
  for (const [code, m] of n) { const t = m.L + m.R; if (m.L >= t * 2 / 3) out.set(code, 'L'); else if (m.R >= t * 2 / 3) out.set(code, 'R'); }
  return out;
}

/** A role that fits his Fantasy Premier League position (a goalkeeper is always a goalkeeper, and nobody else is) */
export function fitRole(role, pos) {
  if (pos === 'GK') return 'GK';
  if (!role || role === 'GK') return null;
  return role;
}
