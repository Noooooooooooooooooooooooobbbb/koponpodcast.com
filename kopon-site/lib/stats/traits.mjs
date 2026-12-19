// Strengths, weaknesses and style of play for one team, worked out from how it compares with every
// other team in its competition this season (Kop On's own numbers from ESPN's match data, plus
// Fantasy Premier League's starts for how settled the side is).
//
// A strength or weakness needs the team to stand well apart from the rest, both by rank and by how far
// it is from the average (a z-score), so a close cluster never produces a label:
//   Very strong / Very weak: in the top (bottom) 15% and at least 1.3 standard deviations from the average
//   Strong / Weak:           in the top (bottom) 30% and at least 0.75 standard deviations away
import { sameClub } from './clubs.mjs';

const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
const f1 = (v) => v.toFixed(1), f2 = (v) => v.toFixed(2);
const signed = (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// [key, label, attack or defence, higher is better (1) or worse (-1), how the number reads,
//  { strong: may be a strength, weak: may be a weakness, need(team): enough to go on }]
export const TRAITS = [
  ['xg', 'Creating scoring chances', 'att', 1, (t) => `${f2(t.v.xg)} xG a match`],
  ['finish', 'Finishing their chances', 'att', 1, (t) => `${signed(t.v.finish)} goals against their xG`],
  ['shCnt', 'Counter-attacks', 'att', 1, (t) => `${count(Math.round(t.x.tot.shCnt), 'shot')} on the break`, { need: (t) => t.x.tot.shCnt >= 3 }],
  ['xgSp', 'Set pieces', 'att', 1, (t) => `${f2(t.v.xgSp)} xG a match from set pieces`],
  ['crs', 'Creating chances from crosses', 'att', 1, (t) => `${f1(t.x.crs)} shots a match from crosses`],
  ['thru', 'Creating chances with through balls', 'att', 1, (t) => `${count(Math.round(t.x.tot.thru), 'shot')} from through balls`, { weak: false, need: (t) => t.x.tot.thru >= 3 }],
  ['xgHd', 'Attacking in the air', 'att', 1, (t) => `${f2(t.x.xgHd)} xG a match from headers`],
  ['trailPts', 'Coming from behind', 'att', 1, (t) => `${count(t.s.trailPts, 'point')} won from losing positions`, { need: (t) => t.s.trailed >= 3 }],
  ['xga', 'Keeping chances down', 'def', -1, (t) => `${f2(t.v.xga)} xG against a match`],
  ['xgSpA', 'Defending set pieces', 'def', -1, (t) => `${f2(t.v.xgSpA)} xG against a match from set pieces`],
  ['shCntA', 'Defending counter-attacks', 'def', -1, (t) => `${count(Math.round(t.x.tot.shCntA), 'shot')} faced on the break`],
  ['crsA', 'Defending crosses', 'def', -1, (t) => `${f1(t.x.crsA)} shots a match faced from crosses`],
  ['xgHdA', 'Defending in the air', 'def', -1, (t) => `${f2(t.x.xgHdA)} xG a match against from headers`],
  ['gOutA', 'Defending long shots', 'def', -1, (t) => `${count(Math.round(t.x.tot.gOutA), 'goal')} conceded from outside the box`, { strong: false, need: (t) => t.x.tot.gOutA >= 3 }],
  ['stop', 'Keeping shots out', 'def', -1, (t) => `${count(Math.round(t.x.tot.gA), 'goal')} conceded from ${f1(t.x.tot.xgA)} xG`],
  ['leadDrop', 'Protecting a lead', 'def', -1, (t) => `${count(t.s.leadDrop, 'point')} dropped from winning positions`, { need: (t) => t.s.led >= 3 }],
  ['yellows', 'Discipline', 'def', -1, (t) => `${f1(t.v.yellows)} yellow cards a match`],
];

// each team's value for a trait (per match, so teams with a game in hand compare fairly)
function valueOf(k, t) {
  const v = t.v || {}, x = t.x, s = t.s;
  switch (k) {
    case 'finish': return v.finish != null && t.P ? v.finish / t.P : null;
    case 'stop': return x ? x.gA - x.xgA : null;
    case 'trailPts': case 'leadDrop': return s && s.P ? s[k] / s.P : null;
    case 'xg': case 'xga': case 'xgSp': case 'xgSpA': case 'yellows': return v[k] ?? null;
    default: return x && x[k] != null ? x[k] : null;
  }
}

function spread(vals) {
  const m = vals.reduce((a, b) => a + b, 0) / vals.length;
  const sd = Math.sqrt(vals.reduce((a, b) => a + (b - m) ** 2, 0) / vals.length);
  return { m, sd };
}

/**
 * The report for team `team` ({ id, name }), from `ranks` (leagueTeamStats: every team's numbers),
 * with `seasons` (teamSeasons, for leads and comebacks) and `pro` (Fantasy Premier League starts) when
 * the competition is the Premier League. Returns null if the team isn't in `ranks`.
 */
export function traitsFor({ ranks, team, seasons = null, pro = null, league = 'Premier League' }) {
  const teams = (ranks?.teams || []).map((t) => ({ ...t, s: seasons?.find((s) => String(s.id) === String(t.id)) || null }));
  const me = teams.find((t) => String(t.id) === String(team.id)) || teams.find((t) => sameClub(t.name, team.name));
  if (!me) return null;
  const n = teams.length;
  const out = { league, of: n, matches: me.P, strengths: [], weaknesses: [], style: [] };

  for (const [k, label, kind, dir, show, opt = {}] of TRAITS) {
    const have = teams.map((t) => ({ t, v: valueOf(k, t) })).filter((a) => a.v != null && Number.isFinite(a.v));
    const mine = have.find((a) => a.t === me);
    if (!mine || have.length < Math.min(10, n)) continue;
    if (opt.need && !opt.need(me)) continue;
    const { m, sd } = spread(have.map((a) => a.v));
    if (!(sd > 0)) continue;
    const z = (dir * (mine.v - m)) / sd;
    const rank = 1 + have.filter((a) => dir * (a.v - mine.v) > 1e-9).length; // 1 = best
    const N = have.length;
    let level = '';
    if (z >= 1.3 && rank <= Math.ceil(N * 0.15)) level = 'Very strong';
    else if (z >= 0.75 && rank <= Math.ceil(N * 0.3)) level = 'Strong';
    else if (z <= -1.3 && rank > N - Math.ceil(N * 0.15)) level = 'Very weak';
    else if (z <= -0.75 && rank > N - Math.ceil(N * 0.3)) level = 'Weak';
    if (!level) continue;
    const good = /strong/i.test(level);
    if ((good && opt.strong === false) || (!good && opt.weak === false)) continue;
    const row = { k, label, kind, level, z: Math.round(z * 100) / 100, rank, of: N, detail: show(me) };
    (good ? out.strengths : out.weaknesses).push(row);
  }
  out.strengths.sort((a, b) => b.z - a.z); out.weaknesses.sort((a, b) => a.z - b.z);
  out.strengths = out.strengths.slice(0, 4); out.weaknesses = out.weaknesses.slice(0, 4);
  out.style = styleOf(me, teams, pro);
  return out;
}

// ---- style of play: what they do, not how well -------------------------------------------
// [label, value(team), top: 'high' or 'low' end of the competition, why(team, rank)]
const STYLE = [
  ['Keep the ball', (t) => t.v.poss, 'high', (t) => `${Math.round(t.v.poss)}% possession`, 'most possession'],
  ['Happy without the ball', (t) => t.v.poss, 'low', (t) => `${Math.round(t.v.poss)}% possession`, 'least possession'],
  ['Press high', (t) => t.v.ppda, 'low', (t) => `let opponents make ${f1(t.v.ppda)} passes per defensive action`, 'most pressing'],
  ['Sit deep', (t) => t.v.ppda, 'high', (t) => `let opponents make ${f1(t.v.ppda)} passes per defensive action`, 'least pressing'],
  ['Play long balls', (t) => t.v.longBalls, 'high', (t) => `${f1(t.v.longBalls)} long balls a match`, 'most'],
  ['Play it short', (t) => t.v.longBalls, 'low', (t) => `${f1(t.v.longBalls)} long balls a match`, 'fewest'],
  ['Patient, accurate passing', (t) => t.v.passPct, 'high', (t) => `${Math.round(t.v.passPct)}% of passes find a teammate`, 'most accurate'],
  ['Cross a lot', (t) => t.v.crosses, 'high', (t) => `${f1(t.v.crosses)} crosses a match`, 'most'],
  ['Take a lot of shots', (t) => t.v.shots, 'high', (t) => `${f1(t.v.shots)} shots a match`, 'most'],
  ['Take few shots', (t) => t.v.shots, 'low', (t) => `${f1(t.v.shots)} shots a match`, 'fewest'],
  ['Shoot from distance', (t) => (t.v.boxPct != null ? 100 - t.v.boxPct : null), 'high', (t) => `${Math.round(100 - t.v.boxPct)}% of shots from outside the box`, 'most'],
  ['Work the ball into the box', (t) => t.v.boxPct, 'high', (t) => `${Math.round(t.v.boxPct)}% of shots from inside the box`, 'most'],
  ['Aggressive', (t) => (t.v.fouls ?? 0) + 3 * (t.v.yellows ?? 0), 'high', (t) => `${f1(t.v.fouls)} fouls and ${f1(t.v.yellows)} yellow cards a match`, 'most fouls and cards'],
  ['Win lots of corners', (t) => t.v.corners, 'high', (t) => `${f1(t.v.corners)} corners a match`, 'most'],
  ['Consistent first eleven', (t) => t.xi, 'high', (t) => `the same core: ${Math.round(t.xi * 100)}% of starts go to their 11 most-used players`, 'most settled'],
  ['Rotate the side', (t) => t.xi, 'low', (t) => `only ${Math.round(t.xi * 100)}% of starts go to their 11 most-used players`, 'most rotated'],
  ['Dangerous late on', (t) => (t.s && t.s.GF >= 8 ? (t.s.gfBy[5] + t.s.gfBy[6]) / t.s.GF : null), 'high', (t) => `${t.s.gfBy[5] + t.s.gfBy[6]} of their ${t.s.GF} goals after the 75th minute`, 'most late goals'],
  ['Fast starters', (t) => (t.s && t.s.GF >= 8 ? t.s.gfBy[0] / t.s.GF : null), 'high', (t) => `${t.s.gfBy[0]} of their ${t.s.GF} goals in the first 15 minutes`, 'most early goals'],
];

// how much of each team's starts went to its 11 most-used starters (Fantasy Premier League)
function settled(teams, pro) {
  if (!pro?.players?.length || !pro?.teams?.length) return;
  for (const t of teams) {
    const ft = pro.teams.find((f) => sameClub(f.name, t.name) || sameClub(f.short, t.short));
    const P = t.s?.P || t.P;
    if (!ft || !P) continue;
    const starts = pro.players.filter((p) => p.team === ft.id).map((p) => p.starts || 0).sort((a, b) => b - a);
    const top = starts.slice(0, 11).reduce((a, b) => a + b, 0);
    if (top) t.xi = Math.min(1, top / (11 * P));
  }
}

function styleOf(me, teams, pro) {
  settled(teams, pro);
  const n = teams.length, edge = Math.max(3, Math.round(n * 0.2));
  const picks = [];
  for (const [label, val, end, why, word] of STYLE) {
    const have = teams.map((t) => ({ t, v: val(t) })).filter((a) => a.v != null && Number.isFinite(a.v));
    const mine = have.find((a) => a.t === me);
    if (!mine || have.length < Math.min(10, n)) continue;
    const above = have.filter((a) => (end === 'high' ? a.v > mine.v : a.v < mine.v)).length;
    if (above >= edge) continue;
    const { m, sd } = spread(have.map((a) => a.v));
    const z = sd > 0 ? Math.abs(mine.v - m) / sd : 0;
    if (z < 0.6) continue;
    picks.push({ label, why: `${cap(why(me))} (${above ? `${ord(above + 1)} ${word}` : `the ${word}`} in the league)`, z });
  }
  // home and away
  const s = me.s;
  if (s && s.home.P >= 3 && s.away.P >= 3) {
    const h = s.home.pts / s.home.P, a = s.away.pts / s.away.P;
    if (h - a >= 1) picks.push({ label: 'Much better at home', why: `${f1(h)} points a match at home, ${f1(a)} away`, z: h - a });
    else if (a - h >= 0.7) picks.push({ label: 'Better away from home', why: `${f1(a)} points a match away, ${f1(h)} at home`, z: a - h });
  }
  // a team can't both press high and sit deep: the stronger reading wins
  const seen = new Set();
  return picks.sort((x, y) => y.z - x.z).filter((p) => { const g = GROUP[p.label] || p.label; if (seen.has(g)) return false; seen.add(g); return true; }).slice(0, 6).map(({ label, why }) => ({ label, why }));
}
const GROUP = { 'Keep the ball': 'poss', 'Happy without the ball': 'poss', 'Press high': 'press', 'Sit deep': 'press', 'Play long balls': 'long', 'Play it short': 'long', 'Take a lot of shots': 'shots', 'Take few shots': 'shots', 'Shoot from distance': 'box', 'Work the ball into the box': 'box', 'Consistent first eleven': 'xi', 'Rotate the side': 'xi' };
