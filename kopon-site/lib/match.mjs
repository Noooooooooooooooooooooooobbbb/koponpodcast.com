// Match graphics data from ESPN's commentary (facts only: where each shot was taken, by whom,
// what happened, and when). Used by the live match centre and the match pages.
//
//   shotList(sum, home, away) → every shot: side, minute, where on the pitch, outcome, chance quality
//   momentum(sum, home, away) → who was on top, five minutes at a time
//   matchTotals(shots)        → shots, on target, chance quality (xG) and big chances per side
//
// Chance quality (xG) is Kop On's own estimate from where the shot was taken and how
// (lib/stats/espn.mjs shotXg). It is not Opta's or anyone else's xG.
import { shotXg } from './stats/espn.mjs';

const SHOT_TYPES = new Set(['shot-on-target', 'shot-off-target', 'shot-blocked', 'goal']);
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\b(fc|afc|cf)\b/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

// Which side a commentary line belongs to: ESPN's team name on the play, else "(Team)" in the text
export function sideOfPlay(c, home, away) {
  const names = { home: [home.name, home.short, home.abbr].map(fold).filter(Boolean), away: [away.name, away.short, away.abbr].map(fold).filter(Boolean) };
  const match = (n) => { const f = fold(n); if (!f) return null; const h = names.home.includes(f), a = names.away.includes(f); return h && !a ? 'home' : a && !h ? 'away' : null; };
  const t = c?.play?.team?.displayName || c?.play?.team?.name;
  const byTeam = t && match(t);
  if (byTeam) return byTeam;
  const inText = String(c?.text || '').match(/^[^()]*\(([^)]+)\)/);
  return inText ? match(inText[1]) : null;
}

const minuteOf = (c) => {
  const d = String(c?.time?.displayValue || c?.play?.clock?.displayValue || '');
  const m = d.match(/^(\d+)'(?:\+(\d+)')?/);
  return m ? { label: m[2] ? `${m[1]}+${m[2]}'` : `${m[1]}'`, n: +m[1] + (m[2] ? Math.min(+m[2], 9) / 10 : 0) } : null;
};
const coord = (v) => { const n = parseFloat(v); return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null; };

export function shotOutcome(type, text) {
  if (type === 'goal' || /^Goal!/.test(text)) return 'goal';
  if (/hits the (?:left |right )?(?:post|bar|crossbar)|hits the woodwork/i.test(text)) return 'post';
  if (type === 'shot-on-target' || /saved/i.test(text)) return 'saved';
  if (type === 'shot-blocked' || /blocked/i.test(text)) return 'blocked';
  return 'missed';
}

/** Every shot in the match, in order */
export function shotList(sum, home, away, { withText = false } = {}) {
  const out = [];
  for (const c of sum?.commentary || []) {
    const text = String(c.text || c.play?.text || '');
    const type = c.play?.type?.type || '';
    const isShot = SHOT_TYPES.has(type) || /^(Attempt (missed|saved|blocked)|Goal!|Penalty (saved|missed))/.test(text);
    if (!isShot || /own goal/i.test(text)) continue;
    const side = sideOfPlay(c, home, away);
    const min = minuteOf(c);
    if (!side || !min) continue;
    const ps = (c.play?.participants || []).map((p) => p.athlete?.displayName).filter(Boolean);
    const player = ps[0] || (text.match(/\.\s([^.()]+?)\s\(/) || [])[1] || '';
    const assist = (text.match(/Assisted by ([^.]+?)(?: with| following|\.|$)/) || [])[1] || (ps[1] && /Assisted by/.test(text) ? ps[1] : '');
    const pen = /penalty/i.test(text) && !/following a|won a penalty|draws a foul in the penalty area/i.test(text);
    out.push({
      side, min: min.label, n: min.n, t: Number.isFinite(+c.time?.value) ? +c.time.value : min.n * 60,
      o: shotOutcome(type, text), x: coord(c.play?.fieldPositionX), y: coord(c.play?.fieldPositionY),
      player, assist: assist.trim(), xg: Math.round(shotXg(text) * 100) / 100, head: /header/i.test(text), pen,
      ...(withText ? { text } : {}),
    });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Shots, on target, goals from shots, chance quality and big chances per side */
export function matchTotals(shots) {
  const one = (side) => {
    const s = shots.filter((x) => x.side === side);
    return {
      shots: s.length, onTarget: s.filter((x) => x.o === 'goal' || x.o === 'saved').length, goals: s.filter((x) => x.o === 'goal').length,
      xg: Math.round(s.reduce((a, x) => a + x.xg, 0) * 100) / 100, big: s.filter((x) => x.xg >= 0.3).length,
      box: s.filter((x) => x.x != null && x.x >= 83 && x.y >= 21 && x.y <= 79).length,
    };
  };
  return { home: one('home'), away: one('away') };
}

/**
 * Who was on top, five minutes at a time: shots (weighted by chance quality), corners,
 * offsides (a sign of attacking) and fouls suffered near the other goal. Returns
 * { step: 5, buckets: [[home, away], …] } with each pair scaled 0–1 against the busiest spell.
 */
export function momentum(sum, home, away, { step = 5 } = {}) {
  const raw = [];
  let last = 0;
  for (const c of sum?.commentary || []) {
    const type = c.play?.type?.type || '';
    const min = minuteOf(c);
    if (!min) continue;
    const text = String(c.text || '');
    let side = sideOfPlay(c, home, away);
    let w = 0;
    if (SHOT_TYPES.has(type) || /^(Attempt|Goal!|Penalty (saved|missed))/.test(text)) w = 0.05 + shotXg(text);
    else if (type === 'corner-awarded') w = 0.05;
    else if (type === 'offside') w = 0.02;
    else if (type === 'foul' || type === 'handball') {
      // a foul deep in the fouling side's own half: the other side was attacking
      const x = coord(c.play?.fieldPositionX);
      if (x != null && x <= 33 && side) { side = side === 'home' ? 'away' : 'home'; w = 0.03; }
    }
    if (!w || !side) continue;
    const m = Math.floor(min.n);
    last = Math.max(last, m);
    raw.push([m, side, w]);
  }
  if (!raw.length) return null;
  const n = Math.max(Math.ceil(Math.max(90, last + 1) / step), 1);
  const b = Array.from({ length: n }, () => [0, 0]);
  for (const [m, side, w] of raw) b[Math.min(n - 1, Math.floor(m / step))][side === 'home' ? 0 : 1] += w;
  // a little smoothing, so one shot doesn't look like a whole spell of pressure
  const sm = b.map((_, i) => [0, 1].map((k) => (b[i][k] * 2 + (b[i - 1]?.[k] ?? b[i][k]) + (b[i + 1]?.[k] ?? b[i][k])) / 4));
  const top = Math.max(...sm.flat(), 0.0001);
  return { step, buckets: sm.map(([h, a]) => [Math.round((h / top) * 100) / 100, Math.round((a / top) * 100) / 100]) };
}
