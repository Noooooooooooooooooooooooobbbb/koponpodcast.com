// The deep stats' measures and percentiles, shared by the build (player pages) and the browser
// (leaderboards and the compare page). A player object has season totals: mins, g, xg, sh, a, xa, kp, …

export const MIN_MINUTES = 450; // to count in the percentiles (five full matches)
export const GROUP = { att: 'Attacking', cre: 'Creating', def: 'Defending' };
// [key, label, short label, value, per 90?, higher is better?, group, decimals, what it means]
export const MEASURES = [
  ['g', 'Goals', 'Goals', (p) => p.g, true, true, 'att', 2, 'Goals scored (not counting own goals)'],
  ['xg', 'xG', 'xG', (p) => p.xg, true, true, 'att', 2, 'Expected goals: how many goals his shots were worth (Opta)'],
  ['sh', 'Shots', 'Shots', (p) => p.sh, true, true, 'att', 2, 'Shots, from the match commentary'],
  ['xgsh', 'xG per shot', 'xG/shot', (p) => (p.sh ? p.xg / p.sh : null), false, true, 'att', 2, 'How good his average chance is'],
  ['thr', 'Threat', 'Threat', (p) => p.thr, true, true, 'att', 1, "The Premier League's measure of how dangerous his positions and shots are"],
  ['a', 'Assists', 'Assists', (p) => p.a, true, true, 'cre', 2, 'Assists'],
  ['xa', 'xA', 'xA', (p) => p.xa, true, true, 'cre', 2, 'Expected assists: how many goals the chances he made were worth (Opta)'],
  ['kp', 'Key passes', 'Key passes', (p) => p.kp, true, true, 'cre', 2, 'Passes that led to a shot, from the match commentary'],
  ['cre', 'Creativity', 'Creativity', (p) => p.cre, true, true, 'cre', 1, "The Premier League's measure of the chances he creates"],
  ['tk', 'Tackles', 'Tackles', (p) => p.tk, true, true, 'def', 2, 'Tackles (Opta)'],
  ['rec', 'Recoveries', 'Recoveries', (p) => p.rec, true, true, 'def', 2, 'Times he won the ball back when it was loose (Opta)'],
  ['cbi', 'Clearances, blocks and interceptions', 'Clear/block/int', (p) => p.cbi, true, true, 'def', 2, 'Clearances, blocked shots and interceptions (Opta)'],
  ['dc', 'Defensive actions', 'Def. actions', (p) => p.dc, true, true, 'def', 2, 'All his defensive actions added up (Opta)'],
  ['xgc', 'xG conceded', 'xG against', (p) => p.xgc, true, false, 'def', 2, "The xG of the chances his team gave away while he was on the pitch (lower is better)"],
  ['cs', 'Clean sheets', 'Clean sheets', (p) => p.cs, true, true, 'def', 2, 'Clean sheets (60+ minutes played)'],
  ['sv', 'Saves', 'Saves', (p) => p.sv, true, true, 'def', 2, 'Saves'],
  ['svp', 'Save percentage', 'Save %', (p) => (p.sv + p.gc ? (p.sv / (p.sv + p.gc)) * 100 : null), false, true, 'def', 0, 'Shots on target he saved'],
  ['gp', 'Goals prevented', 'Goals prevented', (p) => p.xgc - p.gc, true, true, 'def', 2, 'Goals his team was expected to concede (xG against) minus the goals they did: above 0 means he kept out more than expected'],
  // the All comps wheel: worked out from ESPN's match commentary the same way in every competition
  ['ecg', 'Goals', 'Goals', (p) => p.kg, true, true, 'att', 2, 'Goals, from the match commentary'],
  ['ecxg', 'xG', 'xG', (p) => p.kxg, true, true, 'att', 2, "Expected goals: Kop On's estimate of how many goals his shots were worth"],
  ['eca', 'Assists', 'Assists', (p) => p.ka, true, true, 'cre', 2, 'Assists, from the match commentary'],
  ['ecxa', 'xA', 'xA', (p) => p.kxa, true, true, 'cre', 2, "Expected assists: Kop On's estimate of how many goals the chances he made were worth"],
];
/** The All comps wheel's measures: the same source for his cup and European games as for every Premier League player */
export const ALL_COMPS_KEYS = ['ecg', 'ecxg', 'sh', 'eca', 'ecxa', 'kp'];
export const BY_POS = {
  FWD: ['g', 'xg', 'sh', 'xgsh', 'thr', 'a', 'xa', 'kp', 'rec', 'tk'],
  MID: ['g', 'xg', 'sh', 'a', 'xa', 'kp', 'cre', 'tk', 'rec', 'cbi', 'dc'],
  DEF: ['xg', 'xa', 'kp', 'cre', 'tk', 'cbi', 'rec', 'dc', 'xgc', 'cs'],
  GK: ['sv', 'svp', 'gp', 'cs', 'xgc', 'rec'],
};
export const POS_NAME = { GK: 'goalkeeper', DEF: 'defender', MID: 'midfielder', FWD: 'forward' };
export const POS_PLURAL = { GK: 'goalkeepers', DEF: 'defenders', MID: 'midfielders', FWD: 'forwards' };
// Specialist roles, from where he has started most in the Premier League this season: [name, plural, measures].
// A player with no role yet (no league line-ups) is compared with his whole Fantasy Premier League position instead.
export const ROLES = {
  GK: ['goalkeeper', 'goalkeepers', BY_POS.GK],
  CB: ['centre back', 'centre backs', BY_POS.DEF],
  FB: ['full back', 'full backs and wing-backs', BY_POS.DEF],
  CM: ['central midfielder', 'central and defensive midfielders', BY_POS.MID],
  AM: ['attacking midfielder', 'attacking midfielders', BY_POS.MID],
  W: ['winger', 'wingers and wide midfielders', BY_POS.MID],
  ST: ['striker', 'strikers', BY_POS.FWD],
};
/** The group he's compared with: his specialist role, else his position */
export const groupOf = (p) => (p?.role && ROLES[p.role] ? p.role : p?.pos || 'MID');
export const keysFor = (p) => (ROLES[groupOf(p)] || [])[2] || BY_POS[p?.pos] || BY_POS.MID;
export const groupName = (p) => (ROLES[groupOf(p)] || [])[0] || POS_NAME[p?.pos] || 'player';
export const groupPlural = (p) => (ROLES[groupOf(p)] || [])[1] || POS_PLURAL[p?.pos] || 'players';
export const measure = (k) => MEASURES.find((m) => m[0] === k);
/** The natural player to compare him with: someone in the same role (on the same side, for full backs and wingers),
 *  from another club, with the most minutes */
export function counterpartOf(a, players) {
  const g = groupOf(a);
  const others = players.filter((p) => p.id !== a.id && groupOf(p) === g);
  const rank = (p) => (a.side && p.side === a.side ? 4 : 0) + (p.team !== a.team ? 2 : 0) + (p.mins >= MIN_MINUTES ? 1 : 0);
  return others.sort((x, y) => rank(y) - rank(x) || y.mins - x.mins)[0] || players.find((p) => p.id !== a.id) || null;
}

/** The value shown for a measure: per 90 minutes where that's how it's compared */
export function valueOf(k, p, { per90 = true } = {}) {
  const m = measure(k);
  if (!m || !p) return null;
  const v = m[3](p);
  if (v == null || !Number.isFinite(v)) return null;
  return m[4] && per90 ? (p.mins ? (v * 90) / p.mins : null) : v;
}
export function fmt(k, v) {
  if (v == null || !Number.isFinite(v)) return '–';
  const m = measure(k);
  const d = m ? m[7] : 2;
  return k === 'svp' ? `${Math.round(v)}%` : v.toFixed(d);
}

/** Percentiles (0–100) for chosen measures against every player in a group (a role, or a position) with enough minutes */
export function percentilesAgainst(players, group, keys) {
  const pool = players.filter((p) => groupOf(p) === group && p.mins >= MIN_MINUTES);
  const sorted = Object.fromEntries(keys.map((k) => [k, pool.map((p) => valueOf(k, p)).filter((v) => v != null).sort((a, b) => a - b)]));
  return {
    size: pool.length,
    of(p) {
      const out = {};
      for (const k of keys) {
        const arr = sorted[k], v = valueOf(k, p);
        if (!arr?.length || v == null) { out[k] = null; continue; }
        let below = 0, same = 0;
        for (const x of arr) { if (x < v - 1e-9) below++; else if (Math.abs(x - v) <= 1e-9) same++; }
        const q = ((below + same / 2) / arr.length) * 100;
        out[k] = Math.max(0, Math.min(100, Math.round(measure(k)[5] ? q : 100 - q)));
      }
      return out;
    },
  };
}

// How a percentile reads in words
export function pctWords(q) {
  if (q == null) return '';
  if (q >= 90) return 'elite';
  if (q >= 70) return 'very good';
  if (q >= 40) return 'average';
  if (q >= 20) return 'below average';
  return 'poor';
}

export const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ø/g, 'o').replace(/ß/g, 'ss').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();

// ---- dates of birth -------------------------------------------------------------------------------------
/** Age in whole years on a given day */
export function ageOn(dob, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || ''));
  if (!m) return null;
  const [y, mo, d] = [+m[1], +m[2], +m[3]];
  let a = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < mo || (now.getUTCMonth() + 1 === mo && now.getUTCDate() < d)) a--;
  return a >= 14 && a <= 50 ? a : null;
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
/** "3 May 2003" */
export function longDate(dob) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || ''));
  return m ? `${+m[3]} ${MONTH_NAMES[+m[2] - 1]} ${m[1]}` : '';
}
