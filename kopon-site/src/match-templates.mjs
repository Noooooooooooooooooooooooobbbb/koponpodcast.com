// Match pages (/stats/matches/<slug>/) for recent results, and the line-up pieces of the
// match previews: both teams' last XI, and Pick Your Team with the fans' XI so far.
// Everything from an API is escaped.
import { esc, jsonForScript } from '../lib/text.mjs';
import { layout } from './templates.mjs';
import { compName } from './stats-templates.mjs';
import { face } from './assets/fans-ui.js';
import { formationSlots, pitchPos, PITCH_LINES } from './assets/fans-core.js';
import { feedHtml, withHalfTimeScore } from './assets/live-core.js';
import { matchGraphics } from './assets/match-graphics.js';

const UK = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...opts });
const safe = (opts) => (d) => { const t = new Date(d); return d && Number.isFinite(t.getTime()) ? UK(opts).format(t) : ''; };
const fmtDay = safe({ weekday: 'short', day: 'numeric', month: 'short' });
const fmtLong = safe({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const crest = (url, size = 24) => (url && /^https:\/\//.test(url) ? `<img class="crest" src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">` : `<span class="crest crest-blank" style="width:${size}px;height:${size}px" aria-hidden="true"></span>`);
const PARTICLES = /^(van|von|de|da|di|del|der|dos|le|la|el|al|ten|ter|mac|mc)$/i;
const shortName = (name) => { const w = String(name || '').trim().split(/\s+/); return w.length > 2 && PARTICLES.test(w[w.length - 2]) ? w.slice(-2).join(' ') : w[w.length - 1] || ''; };
export const reportPath = (r) => `/stats/matches/${r.slug}/`;

// Liverpool's squad photos (from the fan zone), found by name
export function photoFinder(ctx) {
  const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const squad = (ctx.stats?.fans?.squad || []).filter((p) => p.photo);
  const exact = new Map(squad.map((p) => [fold(p.name), p]));
  return (name) => {
    const f = fold(name);
    if (exact.has(f)) return exact.get(f).photo;
    const w = f.split(' '), last = w[w.length - 1];
    const hit = squad.find((p) => { const k = fold(p.name).split(' '); return k[k.length - 1] === last && k[0][0] === w[0]?.[0]; });
    return hit?.photo || '';
  };
}

/** A starting XI on a small pitch. `team` is 'us' or 'opp' (for the face colours). */
export function xiPitch(lu, { team = 'us', label = '', photo = () => '' } = {}) {
  if (!lu?.xi?.length) return '';
  const said = (p) => [p.goals?.length ? `${p.goals.length} goal${p.goals.length > 1 ? 's' : ''}` : '', p.red ? 'sent off' : p.yellow ? 'booked' : '', p.off ? `substituted ${p.off}` : ''].filter(Boolean).join(', ');
  const listText = `<p class="visually-hidden">${esc(label)}: ${esc(lu.xi.map((p) => `${p.name}${said(p) ? ` (${said(p)})` : ''}`).join('; '))}.</p>`;
  if (lu.xi.length !== 11) return `<ol class="xi-list">${lu.xi.map((p) => `<li>${esc(p.num ? `${p.num} ` : '')}${esc(p.name)}</li>`).join('')}</ol>`;
  const slots = formationSlots(lu.formation || '4-3-3');
  const marks = (p) => {
    const b = [];
    for (let i = 0; i < (p.goals || []).length; i++) b.push('<span class="lv-m-goal">⚽</span>');
    if (p.red) b.push('<span class="lv-card lv-card-r"></span>'); else if (p.yellow) b.push('<span class="lv-card lv-card-y"></span>');
    if (p.off) b.push(`<span class="lv-m-off">↓${esc(String(p.off).replace(/'$/, ''))}</span>`);
    return b.length ? `<span class="lv-marks" aria-hidden="true">${b.join('')}</span>` : '';
  };
  return `<div class="pitch pitch-mini" role="img" aria-label="${esc(label)}">${PITCH_LINES}<ol class="spots" aria-hidden="true">${lu.xi.map((p, i) => `<li class="spot spot-ro${p.off ? ' lv-was' : ''}" style="${pitchPos(slots[i] || { x: 0.5, y: 0.5 })}">${face({ name: p.name, photo: team === 'us' ? photo(p.name) : '' }, { size: 'sm', team })}${p.num ? `<span class="spot-num">${esc(p.num)}</span>` : ''}<span class="spot-name">${esc(p.short || shortName(p.name))}</span>${marks(p)}</li>`).join('')}</ol></div>${listText}`;
}

// ---- match previews ---------------------------------------------------------------------
/** Both teams' line-ups from their last match */
export function lastXISection(ctx, p) {
  const L = p.lastXI;
  if (!L?.home && !L?.away) return '';
  const usId = String(ctx.stats?.team?.id || '364');
  const photo = photoFinder(ctx);
  const one = (side) => {
    const x = L[side], t = p[side], name = t.shortName || t.name;
    if (!x) return `<div><h3 class="h3">${esc(name)}</h3><p class="fine">Not available.</p></div>`;
    const b = x.basedOn, res = { W: 'won', L: 'lost', D: 'drew' }[b.r] || '';
    return `<div><h3 class="h3">${esc(name)} <span class="muted">${esc(x.formation)}</span></h3>
<p class="fine xi-based">${esc(res ? `${res[0].toUpperCase()}${res.slice(1)} ${b.gs[0]}–${b.gs[1]}` : '')} ${b.at === 'H' ? 'v' : 'at'} ${esc(b.opp)}, ${esc(compName(b.comp))}, ${esc(fmtDay(b.date))}</p>
${xiPitch(x, { team: String(t.id) === usId ? 'us' : 'opp', label: `${name} starting line-up v ${b.opp}`, photo })}
${x.subsOn?.length ? `<p class="fine">Came on: ${esc(x.subsOn.join(', '))}.</p>` : ''}</div>`;
  };
  return `<section class="block" aria-labelledby="xi-h"><h2 class="h2" id="xi-h">Last time out: the line-ups</h2><p class="fine">How each side started their last match.</p>
<div class="two">${one('home')}${one('away')}</div></section>`;
}

/** Pick Your Team: a link to the picker, and the fans' XI so far (filled in by preview.js) */
export function pickTeamSection(ctx, p) {
  const L = ctx.stats?.fans?.lineup;
  if (!L || L.matchId !== p.id) return '';
  const squad = Object.fromEntries((ctx.stats.fans.squad || []).map((s) => [s.id, { name: s.name, short: s.short, num: s.num, photo: s.photo || '' }]));
  return `<section class="block pick-team" id="pick-team" aria-labelledby="pick-h"><h2 class="h2" id="pick-h">Pick your team</h2>
<div class="pick-row">
<div class="pick-cta"><p>Who should start ${L.isHome ? 'against' : 'at'} ${esc(L.opp.shortName)}? Choose your formation and your eleven, then see how your team compares with everyone else's.</p>
<p><a class="btn" href="/fans/lineup/">Pick your XI →</a></p>
<p class="fine" id="pick-count" aria-live="polite"></p></div>
<div class="pick-fans"><h3 class="h3">The fans' XI so far</h3><div id="fans-xi"><p class="fine">Loading the fans' picks…</p></div></div>
</div>
<script type="application/json" id="pick-data">${jsonForScript({ match: L.matchId, squad })}</script>
</section>`;
}

// ---- match pages ------------------------------------------------------------------------------
function keyNumbers(r) {
  const T = r.totals || {}, S = Object.fromEntries((r.stats || []).map((s) => [s.key, s]));
  const rows = [];
  const add = (label, h, a, unit = '', fmt = (v) => v) => { if (h != null && a != null) rows.push([label, h, a, unit, fmt]); };
  add('Possession', S.possessionPct?.home, S.possessionPct?.away, '%');
  if (T.home?.shots) add('Chance quality (xG)', T.home.xg, T.away.xg, '', (v) => (+v).toFixed(2));
  add('Shots', S.totalShots?.home, S.totalShots?.away);
  add('Shots on target', S.shotsOnTarget?.home, S.shotsOnTarget?.away);
  if (T.home?.shots) add('Big chances', T.home.big, T.away.big);
  for (const k of ['wonCorners', 'passPct', 'totalPasses', 'totalTackles', 'saves', 'foulsCommitted', 'offsides', 'yellowCards', 'redCards']) if (S[k]) add(S[k].label, S[k].home, S[k].away, S[k].unit);
  if (!rows.length) return '';
  return `<table class="duel${r.ours === 'away' ? ' us-away' : ''}"><thead><tr><th scope="col">${esc(r.home.short)}</th><th scope="col"><span class="visually-hidden">Stat</span></th><th scope="col">${esc(r.away.short)}</th></tr></thead><tbody>${rows.map(([l, h, a, unit, fmt]) => {
    const pct = l === 'Possession', t = (+h || 0) + (+a || 0) || 1, hw = pct ? h : (h / t) * 100, aw = pct ? a : (a / t) * 100;
    return `<tr><td class="d-h"><span class="d-v">${esc(fmt(h))}${esc(unit)}</span><span class="d-bar"><span style="width:${Math.round(hw)}%"></span></span></td><th scope="row">${esc(l)}</th><td class="d-a"><span class="d-bar"><span style="width:${Math.round(aw)}%"></span></span><span class="d-v">${esc(fmt(a))}${esc(unit)}</span></td></tr>`;
  }).join('')}</tbody></table>`;
}

const goalsFor = (r, side) => (r.events || []).filter((e) => ['goal', 'pen-goal', 'own-goal'].includes(e.kind) && (e.for || e.team) === side);
function scorerLine(r, side) {
  const g = goalsFor(r, side);
  return g.length ? `<ul class="lv-scorers">${g.map((e) => `<li>${esc(shortName(e.player))} ${esc(e.min)}${e.kind === 'pen-goal' ? ' (pen)' : e.kind === 'own-goal' ? ' (og)' : ''}</li>`).join('')}</ul>` : '';
}

function subsList(lu) {
  const on = (lu?.subs || []).filter((p) => p.on);
  return on.length ? `<p class="fine">Substitutes used: ${on.map((p) => `${esc(p.name)} (${esc(p.on)}${p.goals?.length ? `, ${p.goals.length} goal${p.goals.length > 1 ? 's' : ''}` : ''})`).join(', ')}.</p>` : '';
}

export function matchPage(ctx, r) {
  const { config } = ctx;
  const path = reportPath(r);
  const hn = r.home.short || r.home.name, an = r.away.short || r.away.name;
  const score = `${r.home.score}–${r.away.score}`;
  const title = `${hn} ${score} ${an}`;
  const verdict = { W: 'win', L: 'defeat', D: 'draw' }[r.r] || 'result';
  const xgLine = r.totals?.home?.shots ? ` Chance quality (xG): ${r.home.short} ${(+r.totals.home.xg).toFixed(2)}, ${r.away.short} ${(+r.totals.away.xg).toFixed(2)}.` : '';
  const desc = `${title} (${compName(r.comp)}, ${fmtDay(r.date)}): shot map, chance quality, momentum, stats and line-ups.${xgLine}`;
  const m = withHalfTimeScore({ ...r, events: (r.events || []).map((e) => ({ ...e })), state: 'post' });
  // the key moments, in order (feedHtml lists newest first, so it gets them reversed)
  const moments = feedHtml({ ...m, events: [...m.events].reverse() }, { ours: r.ours });
  const photo = photoFinder(ctx);
  const rate = (ctx.stats?.fans?.rate || []).find((x) => String(x.matchId) === String(r.id));
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Match</p>
<p class="kicker">${esc(compName(r.comp))} · ${esc(fmtLong(r.date))}</p>
<h1 class="page-title match-title"><span class="mt-team">${crest(r.home.logo, 56)}<span>${esc(hn)}</span></span><span class="mt-v mt-score">${esc(score)}</span><span class="mt-team">${crest(r.away.logo, 56)}<span>${esc(an)}</span></span></h1>
<div class="two mt-scorers"><div>${scorerLine(r, 'home')}</div><div class="mt-right">${scorerLine(r, 'away')}</div></div>
<p class="match-meta">${[r.pens ? `${r.pens[0]}–${r.pens[1]} on penalties` : '', /aet|extra/i.test(r.detail || '') ? 'After extra time' : '', r.venue, r.referee ? `Referee: ${r.referee}` : '', r.attendance ? `Attendance: ${(+r.attendance).toLocaleString('en-GB')}` : ''].filter(Boolean).map(esc).join(' · ')}</p>
</div>
<div class="wrap preview">
${rate ? `<p class="fz-band fz-inline"><span class="kicker">Fan zone</span><a href="/fans/ratings/${esc(rate.slug)}/">Rate the players from this ${esc(verdict)} →</a></p>` : ''}
<section class="block first" aria-labelledby="nums-h"><h2 class="h2" id="nums-h">Key numbers</h2>${keyNumbers(r)}</section>
${(r.shots?.length || r.momentum) ? `<section class="block" aria-labelledby="g-h"><h2 class="h2" id="g-h">Match graphics</h2>${matchGraphics({ home: r.home, away: r.away }, { ours: r.ours, shots: r.shots || [], momentum: r.momentum })}</section>` : ''}
<section class="block" aria-labelledby="mo-h"><h2 class="h2" id="mo-h">Key moments</h2>${moments}</section>
${r.lineups?.home || r.lineups?.away ? `<section class="block" aria-labelledby="lu-h"><h2 class="h2" id="lu-h">Line-ups</h2><div class="two">${['home', 'away'].map((s) => { const lu = r.lineups[s], t = r[s]; return `<div><h3 class="h3">${esc(t.short)} <span class="muted">${esc(lu?.formation || '')}</span></h3>${lu ? `${xiPitch(lu, { team: s === r.ours ? 'us' : 'opp', label: `${t.short} starting line-up`, photo })}${subsList(lu)}` : '<p class="fine">Not available.</p>'}</div>`; }).join('')}</div></section>` : ''}
<p class="sources-note">Match data from ESPN. Chance quality, momentum and the descriptions are Kop On's own. <a href="/stats/">← All stats and fixtures</a></p>
</div>`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'SportsEvent', name: `${r.home.name} v ${r.away.name}`, startDate: r.date, url: config.siteUrl + path, sport: 'Football',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode', homeTeam: { '@type': 'SportsTeam', name: r.home.name }, awayTeam: { '@type': 'SportsTeam', name: r.away.name },
    competitor: [{ '@type': 'SportsTeam', name: r.home.name }, { '@type': 'SportsTeam', name: r.away.name }],
    ...(r.venue ? { location: { '@type': 'Place', name: r.venue, address: r.venue } } : {}),
  };
  return layout(ctx, { path, active: '/stats/', title: `${title}: shot map and stats`, crumbTitle: title, description: desc, stats: true, jsonLd: [ld] }, content);
}
