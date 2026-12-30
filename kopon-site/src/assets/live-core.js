// The live match centre's rules, shared by the page, the LIVE strip and the tests:
// how each moment is described (in our own words), and how often to check for news.
import { esc } from './fans-ui.js';

const nameOf = (m, side) => (side === 'home' ? m.home : side === 'away' ? m.away : null);
const teamName = (m, side) => nameOf(m, side)?.short || nameOf(m, side)?.name || '';
const scoreLine = (m, sc) => (sc ? `${teamName(m, 'home')} ${sc[0]}–${sc[1]} ${teamName(m, 'away')}` : '');

/** One moment of the match as text: { title, text } (plain text; escape before use in HTML) */
export function describe(e, m) {
  // an own goal is listed under the side that benefits: the player is from the other side
  const other = (s) => (s === 'home' ? 'away' : s === 'away' ? 'home' : null);
  const side = e.kind === 'own-goal' ? (e.for ? other(e.for) : other(e.team)) : e.team;
  const t = teamName(m, side);
  const who = (p) => (p ? `${p}${t ? ` (${t})` : ''}` : t);
  const pensLine = () => {
    if (!m.pens) return '';
    const [h, a] = m.pens, win = h > a ? 'home' : a > h ? 'away' : null;
    return win ? ` ${teamName(m, win)} win ${Math.max(h, a)}–${Math.min(h, a)} on penalties.` : '';
  };
  switch (e.kind) {
    case 'goal': return { title: 'GOAL!', text: `${who(e.player)}${e.assist ? `, set up by ${e.assist}` : ''}.${e.score ? ` ${scoreLine(m, e.score)}` : ''}` };
    case 'pen-goal': return { title: 'GOAL! Penalty', text: `${who(e.player)} scores from the spot.${e.score ? ` ${scoreLine(m, e.score)}` : ''}` };
    case 'own-goal': return { title: 'Own goal', text: `${who(e.player)} puts it into his own net.${e.score ? ` ${scoreLine(m, e.score)}` : ''}` };
    case 'pen-miss': return { title: 'Penalty missed', text: `${who(e.player)} fails to score from the spot.` };
    case 'yellow': return { title: 'Yellow card', text: who(e.player) };
    case 'second-yellow': return { title: 'Sent off', text: `${who(e.player)}: second yellow card.` };
    case 'red': return { title: 'Red card', text: `${who(e.player)} is sent off.` };
    case 'sub': return { title: `Substitution${t ? `, ${t}` : ''}`, text: `${e.on || '?'} comes on for ${e.off || '?'}.` };
    case 'var': return { title: 'VAR', text: e.note ? `${e.note[0].toUpperCase()}${e.note.slice(1)}.` : 'Check under way.' };
    case 'kickoff': return { title: 'Kick-off', text: "We're under way." };
    case 'ht': return { title: 'Half-time', text: e.score ? scoreLine(m, e.score) : 'The players head in at the break.' };
    case '2h': return { title: 'Second half', text: 'The second half is under way.' };
    case 'et': return { title: 'Extra time', text: 'Extra time is under way.' };
    case 'et-ht': return { title: 'Extra-time break', text: e.score ? scoreLine(m, e.score) : 'A short break before the second half of extra time.' };
    case 'et-2h': return { title: 'Extra time', text: 'The second half of extra time is under way.' };
    case 'shootout': return { title: 'Penalties', text: "It's going to a penalty shoot-out." };
    case 'end-90': return e.final ? { title: 'Full time', text: scoreLine(m, e.score || [m.home.score ?? 0, m.away.score ?? 0]) } : { title: 'End of normal time', text: e.score ? scoreLine(m, e.score) : '' };
    case 'end-et': return e.final ? { title: 'Full time, after extra time', text: scoreLine(m, e.score || [m.home.score ?? 0, m.away.score ?? 0]) } : { title: 'End of extra time', text: e.score ? scoreLine(m, e.score) : '' };
    case 'so-goal': return { title: 'Shoot-out', text: `${who(e.player)} scores.` };
    case 'so-miss': return { title: 'Shoot-out', text: `${who(e.player)} misses.` };
    case 'end': return { title: m.pens ? 'Full time, after penalties' : 'Full time', text: `${scoreLine(m, e.score || [m.home.score ?? 0, m.away.score ?? 0])}.${pensLine()}`.replace(/\.\./, '.') };
    default: return { title: '', text: '' };
  }
}

const PHASES = ['ht', 'et-ht', 'end-90', 'end-et', 'end'];
const ENDS = ['end-90', 'end-et', 'end'];
// The score at each break and whistle, worked out from the goals before it, and which whistle
// was the final one (normal time, extra time or after penalties)
export function withHalfTimeScore(m) {
  let last = [0, 0];
  const goalsKnown = (m.events || []).some((e) => e.score) || !(m.events || []).some((e) => ['goal', 'pen-goal', 'own-goal'].includes(e.kind));
  for (const e of m.events || []) {
    if (['goal', 'pen-goal', 'own-goal'].includes(e.kind) && e.score) last = e.score;
    if (PHASES.includes(e.kind)) { delete e.final; if (goalsKnown) e.score = last; }
  }
  if (m.state === 'post') { const lastEnd = [...(m.events || [])].reverse().find((e) => ENDS.includes(e.kind)); if (lastEnd) lastEnd.final = true; }
  return m;
}

export const ICON = { goal: '⚽', 'pen-goal': '⚽', 'own-goal': '⚽', 'pen-miss': '✕', yellow: '', 'second-yellow': '', red: '', sub: '⇄', var: 'VAR', kickoff: '▶', ht: 'HT', '2h': '▶', et: 'ET', shootout: 'P', 'so-goal': '●', 'so-miss': '○', 'et-ht': 'ET', 'et-2h': 'ET', 'end-90': 'FT', 'end-et': 'FT', end: 'FT' };

/** The action feed, newest first, as HTML. `ours` is the Liverpool side ('home'/'away'). */
export function feedHtml(m, { ours = 'home', fresh = new Set() } = {}) {
  const list = [...(m.events || [])].reverse();
  if (!list.length) return `<p class="fine">${m.state === 'pre' ? 'The action will appear here from kick-off.' : 'Nothing to report yet.'}</p>`;
  return `<ol class="lv-feed">${list.map((e) => {
    const d = describe(e, m);
    if (!d.title) return '';
    const mark = ['yellow', 'second-yellow', 'red'].includes(e.kind) ? `<span class="lv-card lv-card-${e.kind === 'yellow' ? 'y' : 'r'}" aria-hidden="true"></span>` : `<span class="lv-ico" aria-hidden="true">${esc(ICON[e.kind] || '•')}</span>`;
    const big = ['goal', 'pen-goal', 'own-goal'].includes(e.kind);
    const usSide = e.kind === 'own-goal' ? e.for : e.team;
    return `<li class="lv-ev lv-${esc(e.kind)}${big ? ' lv-big' : ''}${usSide && usSide === ours ? ' lv-ours' : ''}${fresh.has(e.id) ? ' is-new' : ''}" data-id="${esc(e.id)}"><span class="lv-min">${esc(e.min || '')}</span>${mark}<div class="lv-txt"><strong>${esc(d.title)}</strong> ${esc(d.text)}</div></li>`;
  }).join('')}</ol>`;
}

/** Seconds until the next check, by what's happening */
export function pollSeconds(state) {
  return state === 'in' ? 30 : state === 'pre' ? 60 : state === 'post' ? 120 : state === 'error' ? 45 : 300;
}

// Kick-off times the site knew about when it was built: "2026-11-08T17:30Z" or "d:2026-11-04" (time not fixed yet)
export function parseKickoffs(text) {
  return String(text || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => (s.startsWith('d:') ? { day: s.slice(2) } : { t: Date.parse(s) })).filter((k) => k.day || Number.isFinite(k.t));
}

/** Is a match on (or close) right now, so the LIVE strip should check? */
export function inMatchWindow(kickoffs, now = Date.now()) {
  const ukDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));
  // up to 5 h after kick-off; /api/live itself stops showing the match 2 h after the final whistle
  return kickoffs.some((k) => (k.t ? now >= k.t - 75 * 60000 && now <= k.t + 5 * 3600000 : k.day === ukDay));
}

// "57'", "HT", "FT", or the kick-off time
export function clockLabel(m) {
  if (m.state === 'in') {
    if (m.etBreak) return 'ET HT';
    return m.halftime || /^HT$/i.test(m.detail) ? 'HT' : (m.detail || m.clock || 'LIVE').replace(/'\+(\d+)'/, "+$1'");
  }
  if (m.state === 'post') {
    if (m.postponed) return m.detail || 'Off';
    if (/pen/i.test(m.detail || '') || m.pens) return 'Pens';
    if (/aet|extra/i.test(m.detail || '')) return 'AET';
    return 'FT';
  }
  return '';
}
// The clock in words, for the scoreboard
export function clockWords(m) {
  const c = clockLabel(m);
  return { HT: 'Half-time', 'ET HT': 'Extra-time break', FT: 'Full time', AET: 'After extra time', Pens: 'After penalties' }[c] || c;
}

// ---- team colours for the live stats -------------------------------------------------------
// Each club's own colour (from ESPN), made light enough to read on the page's dark background
// (at least 4.5:1 contrast), and never two near-identical colours: if both clubs play in red,
// the away side uses its second colour, or a neutral blue.
const BG = [11, 11, 15]; // --bg
const rgbOf = (h) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(h || '')); if (!m) return null; const n = parseInt(m[1], 16); return [n >> 16 & 255, n >> 8 & 255, n & 255]; };
const lum = ([r, g, b]) => { const f = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
export const contrast = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const toHex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
export function readable(hex, fallback = '#9aa3b5') {
  let c = rgbOf(hex) || rgbOf(fallback);
  for (let i = 0; i < 20 && contrast(c, BG) < 4.5; i++) c = c.map((v) => v + (255 - v) * 0.15);
  return toHex(c);
}
const apart = (a, b) => { const x = rgbOf(a), y = rgbOf(b); return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]); };
export function teamInks(home = {}, away = {}) {
  const h = readable(home.color || '#ff4d61');
  let a = readable(away.color || '#3d95f5');
  if (apart(h, a) < 110) a = away.alt && apart(h, readable(away.alt)) >= 110 ? readable(away.alt) : (apart(h, '#7fb2ff') >= 110 ? '#7fb2ff' : '#d8d8e0');
  return { home: h, away: a };
}


// ---- the match stats rows, shared by the live centre and the match pages ----------------------
// Which side's number is better: more (1), fewer (-1), or neither (0)
export const STAT_DIR = {
  possessionPct: 1, xg: 1, totalShots: 1, shotsOnTarget: 1, big: 1, box: 1, blockedShots: 0, wonCorners: 1, totalPasses: 1, passPct: 1,
  crosses: 1, longBalls: 0, totalTackles: 1, interceptions: 1, totalClearance: 0, saves: 0, foulsCommitted: -1, offsides: -1, yellowCards: -1, redCards: -1,
};
export function betterOf(key, h, a) {
  const d = STAT_DIR[key] || 0, x = +h, y = +a;
  if (!d || !Number.isFinite(x) || !Number.isFinite(y) || x === y) return '';
  return (d > 0 ? x > y : x < y) ? 'home' : 'away';
}
/** m: { home, away (each { short, color, alt }), stats: [{ key, label, unit, home, away, homeOf?, awayOf?, dp?, better? }] } */
const NOTE_OWN = "The better side in each is in its club colour. xG, big chances (a shot worth 0.3 xG or more) and shots in the box are Kop On's own, from ESPN's commentary.";
const NOTE_OPTA = "The better side in each is in its club colour. Big chances are Opta's (from the Premier League's match data, the same as in each player's numbers). xG and shots in the box are Kop On's own, from ESPN's commentary.";
export function statsRowsHtml(m, { note = (m?.stats || []).some((r) => r.key === 'big' && r.opta) ? NOTE_OPTA : NOTE_OWN } = {}) {
  const ink = teamInks(m.home, m.away);
  const show = (r, s) => { const v = r[s], of = r[`${s}Of`]; const t = r.dp ? Number(v).toFixed(r.dp) : String(v); return of != null ? `${esc(t)}<small>/${esc(of)}</small>` : `${esc(t)}${esc(r.unit || '')}`; };
  const rows = m.stats.map((r) => {
    const better = r.better ?? betterOf(r.key, r.home, r.away);
    const h = +r.home || 0, a = +r.away || 0, t = h + a;
    const hw = r.key === 'possessionPct' ? h : t ? (h / t) * 100 : 50;
    const said = `${r.label}: ${m.home.short} ${show(r, 'home').replace(/<[^>]+>/g, '')}, ${m.away.short} ${show(r, 'away').replace(/<[^>]+>/g, '')}${better ? ` (better: ${(better === 'home' ? m.home : m.away).short})` : ''}`;
    return `<li class="ms-row" aria-label="${esc(said)}"><span class="ms-v ms-h${better === 'home' ? ' ms-best' : ''}" aria-hidden="true">${show(r, 'home')}</span><span class="ms-l" aria-hidden="true">${esc(r.label)}</span><span class="ms-v ms-a${better === 'away' ? ' ms-best' : ''}" aria-hidden="true">${show(r, 'away')}</span>${t ? `<span class="ms-bar" aria-hidden="true"><i style="width:${hw.toFixed(1)}%"></i><i style="width:${(100 - hw).toFixed(1)}%"></i></span>` : '<span class="ms-bar ms-none" aria-hidden="true"></span>'}</li>`;
  }).join('');
  return `<div class="ms" style="--ms-h:${ink.home};--ms-a:${ink.away}"><div class="ms-top"><span>${esc(m.home.short)}</span><span>${esc(m.away.short)}</span></div><ul class="ms-list">${rows}</ul>
${note ? `<p class="fine ms-note">${esc(note)}</p>` : ''}</div>`;
}
