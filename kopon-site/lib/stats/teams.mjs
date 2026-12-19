// Every team's numbers per match in a competition, and the competition's average, for the team page's
// "how Liverpool compare" table (Premier League and Champions League).
// Built from leagueTeamStats (ESPN match stats and shots, kept between builds).

const ROUND = { pct: 1, num: 2, tot: 1, pg: 2 };

/** Points per match from the remembered matches (each is [team, team] with goals) */
function pointsOf(ev) {
  const P = new Map();
  for (const m of Object.values(ev || {})) {
    if (!Array.isArray(m) || m.length !== 2 || m[0].goals == null || m[1].goals == null) continue;
    for (const [me, op] of [[m[0], m[1]], [m[1], m[0]]]) {
      const p = P.get(me.id) || { P: 0, pts: 0 };
      p.P++; p.pts += me.goals > op.goals ? 3 : me.goals === op.goals ? 1 : 0;
      P.set(me.id, p);
    }
  }
  return P;
}

/** A competition's teams (values per match) and its average team */
export function competition(ranks, ev, { name, short } = {}) {
  if (!ranks?.teams?.length) return null;
  const pts = pointsOf(ev);
  const metrics = [{ key: 'ppg', label: 'Points per match', dir: 1, unit: 'num', group: 'Results' }, ...ranks.metrics.filter((m) => m.key !== 'finish')];
  const teams = ranks.teams.map((t) => {
    const p = pts.get(t.id);
    const v = { ...t.v };
    delete v.finish;
    if (p?.P) v.ppg = p.pts / p.P;
    for (const k of Object.keys(v)) if (v[k] != null) v[k] = Math.round(v[k] * 100) / 100;
    return { id: String(t.id), name: t.name, short: t.short, logo: t.logo, P: t.P, v };
  }).sort((a, b) => a.name.localeCompare(b.name));
  const avg = {};
  for (const m of metrics) {
    const vals = teams.map((t) => t.v[m.key]).filter((x) => x != null && Number.isFinite(x));
    if (vals.length) avg[m.key] = Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 100) / 100;
  }
  return { name, short, matches: ranks.counted, teams, avg, metrics };
}

/** How a value reads */
export function showValue(m, v) {
  if (v == null || !Number.isFinite(v)) return '–';
  if (m.unit === 'pct') return `${v.toFixed(ROUND.pct === 1 ? 0 : 1)}%`;
  if (m.key === 'ppda' || m.key === 'xgShot' || m.key === 'ppg' || /xg/i.test(m.key)) return v.toFixed(2);
  return v.toFixed(1);
}
