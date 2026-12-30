// /stats/clubs/: every Premier League club, and a page for each one: its season in numbers (ranked against the other
// clubs), shot maps, when the goals come, and its whole squad, where every player opens his pop-up and stats wheel.
import { esc } from '../lib/text.mjs';
import { layout } from './templates.mjs';
import { proNav, seasonParts, ordinal } from './pro-templates.mjs';
import { tapContext } from './match-templates.mjs';
import { MIN_MINUTES, groupName, groupOf } from './assets/pro-core.js';

const ROLE_SHORT = { GK: 'GK', CB: 'CB', FB: 'FB', CM: 'CM', AM: 'AM', W: 'W', ST: 'ST', DEF: 'DEF', MID: 'MID', FWD: 'FWD' };
import { showValue } from '../lib/stats/teams.mjs';

export const clubPath = (P, t) => `/stats/clubs/${P.clubSlugs?.[t.id]}/`;
const n2 = (v) => (Number(v) || 0).toFixed(2);
const per90 = (v, mins) => (mins > 0 ? ((Number(v) || 0) * 90) / mins : 0);

/** How the club compares: each per-match number, its rank among the 20 clubs, and the league average */
function compareSection(ctx, s, name) {
  const pl = ctx.stats?.compare?.pl;
  const me = pl?.teams.find((t) => t.id === String(s.id));
  if (!me) return '';
  let group = '';
  const rows = pl.metrics.map((m) => {
    const head = m.group !== group ? `<tr class="cmp-group"><th scope="rowgroup" colspan="4">${esc(m.group)}</th></tr>` : '';
    group = m.group;
    const v = me.v[m.key], avg = pl.avg[m.key];
    const list = pl.teams.map((t) => t.v[m.key]).filter((x) => x != null);
    const rank = v == null ? null : list.filter((x) => (m.dir > 0 ? x > v + 1e-9 : m.dir < 0 ? x < v - 1e-9 : false)).length + 1;
    const better = v == null || avg == null || !m.dir || Math.abs(v - avg) < 1e-9 ? 0 : (m.dir > 0 ? v > avg : v < avg) ? 1 : -1;
    const ar = better > 0 ? ' <span class="cmp-ar cmp-up" aria-label="better than the Premier League average">▲</span>' : better < 0 ? ' <span class="cmp-ar cmp-down" aria-label="worse than the Premier League average">▼</span>' : '';
    return `${head}<tr><th scope="row">${esc(m.label)}</th><td class="cmp-us">${esc(showValue(m, v))}${ar}</td><td>${rank && m.dir ? esc(ordinal(rank)) : '–'}</td><td>${esc(showValue(m, avg))}</td></tr>`;
  }).join('');
  return `<section class="block first" aria-labelledby="ccmp-h"><h2 class="h2" id="ccmp-h">How ${esc(name)} compare</h2>
<p class="fine">Premier League numbers per match, ranked against all ${pl.teams.length} clubs (1st is best; for things like fouls and shots against, fewest is best). ▲ and ▼ show better or worse than the average club.</p>
<div class="table-wrap" data-allow-scroll><table class="players cmpt-table"><thead><tr><th scope="col">Per match</th><th scope="col">${esc(name)}</th><th scope="col">Rank</th><th scope="col">PL average</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

/** The club's whole squad this season: tap a name for his pop-up (stats wheel, season, Compare) */
function squadSection(ctx, s, name) {
  const P = ctx.stats.pro;
  const list = s.fpl ? P.players.filter((p) => p.team === s.fpl && p.mins > 0).sort((a, b) => b.mins - a.mins) : [];
  if (!list.length) return `<section class="block" aria-labelledby="sq-h" id="squad"><h2 class="h2" id="sq-h">The squad</h2><p class="fine">${esc(name)}'s squad isn't available just now. It comes from the Premier League's Fantasy Premier League data, which should be back after the next update.</p></section>`;
  const fplTeam = (P.teams || []).find((t) => t.id === s.fpl);
  const isUs = s.fpl === P.lfcTeam;
  const tap = tapContext({ club: name, abbr: fplTeam?.short || '', team: isUs ? 'us' : 'opp', pl: true });
  const rows = list.map((p) => {
    const d = esc(JSON.stringify({ name: p.name, opta: p.code ?? '' }));
    const few = p.mins < MIN_MINUTES;
    return `<tr${few ? ' class="few"' : ''}><th scope="row"><button type="button" class="pl-link" data-pl="${d}">${esc(p.name)}</button>${isUs && p.slug ? ` <a class="pl-page" href="/stats/players/${esc(p.slug)}/#wheel" aria-label="${esc(p.name)}'s full page">→</a>` : ''}</th><td><span class="lbl-l">${esc(groupName(p))}</span><abbr class="lbl-s" title="${esc(groupName(p))}">${esc(ROLE_SHORT[groupOf(p)] || p.pos)}</abbr></td><td>${p.mins}</td><td>${p.starts ?? ''}</td><td>${p.g}</td><td>${p.a}</td><td>${n2(p.xg)}</td><td>${n2(p.xa)}</td><td>${p.sh}</td><td>${p.kp}</td><td>${n2(per90((p.xg || 0) + (p.xa || 0), p.mins))}</td></tr>`;
  }).join('');
  return `<section class="block" aria-labelledby="sq-h" id="squad"><h2 class="h2" id="sq-h">The squad</h2>
<p class="fine">Every ${esc(name)} player who has played in the Premier League this season, most minutes first. <strong>Tap a name</strong> for his stats wheel (against every Premier League player in his role), his season and Compare. Players under ${MIN_MINUTES} minutes are greyed out: too few for a fair percentile.</p>
<div class="table-wrap" data-allow-scroll data-pl-ctx="${tap}"><table class="players squad-table"><thead><tr><th scope="col">Player</th><th scope="col">Role</th><th scope="col"><abbr title="Minutes">Mins</abbr></th><th scope="col"><abbr title="Starts">St</abbr></th><th scope="col"><abbr title="Goals">G</abbr></th><th scope="col"><abbr title="Assists">A</abbr></th><th scope="col">xG</th><th scope="col">xA</th><th scope="col"><abbr title="Shots">Sh</abbr></th><th scope="col"><abbr title="Key passes">KP</abbr></th><th scope="col"><abbr title="xG plus xA per 90 minutes">xG+xA /90</abbr></th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
}

export function clubPage(ctx, s) {
  const P = ctx.stats.pro;
  const name = s.short || s.name;
  const C = P.clubShots?.[s.id] || { for: [], against: [] };
  const X = seasonParts(ctx, s, { name, forShots: C.for, againstShots: C.against });
  const isUs = String(s.id) === String(P.lfcEspn);
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / <a href="/stats/clubs/">Clubs</a> / ${esc(name)}</p>
${proNav('/stats/clubs/')}
<h1 class="page-title">${esc(s.name)} in numbers</h1>
<p class="lede">${esc(s.name)}'s Premier League season: ${s.pts} points from ${s.P} matches (${s.W} won, ${s.D} drawn, ${s.L} lost), ${s.GF} scored and ${s.GA} conceded.${isUs ? ' There is more on <a href="/stats/team/">Liverpool\'s team page</a>.' : ''}</p>
${X.tiles}
<p class="pro-jump"><a href="#squad">Jump to the squad ↓</a></p>
</div>
<div class="wrap preview">
${compareSection(ctx, s, name)}
${X.trend}
${X.shots}
${X.timing}
${X.state}
${X.homeAway}
${squadSection(ctx, s, name)}
<p class="sources-note">Premier League only. Results, goals and team numbers from ESPN; xG for each shot is Kop On's own estimate from ESPN's match commentary, so it won't match Opta's exactly. Players' goals, assists, xG and xA are Opta's numbers from the Premier League's official Fantasy Premier League data; shots and key passes are from the match commentary. Updated after each match.</p>
</div>`;
  return layout(ctx, { path: clubPath(P, s), active: '/stats/', title: `${s.name} stats ${seasonName(P)}`, description: `${s.name}'s Premier League season in numbers: ${s.pts} points from ${s.P}, ${(s.xgf / Math.max(1, s.P)).toFixed(2)} xG per match and ${(s.xga / Math.max(1, s.P)).toFixed(2)} against, shot maps and every player's stats.`, stats: true }, content);
}

const seasonName = (P) => { const d = new Date(P.updated || Date.now()); const y = d.getUTCMonth() >= 6 ? d.getUTCFullYear() : d.getUTCFullYear() - 1; return `${y}/${String(y + 1).slice(2)}`; };

/** Every Premier League club, in table order, each linking to its page */
export function clubsPage(ctx) {
  const P = ctx.stats.pro;
  const S = P.seasons || [];
  if (!S.length) return '';
  const rows = S.map((t) => `<tr${String(t.id) === String(P.lfcEspn) ? ' class="us"' : ''}><td>${t.pos}</td><th scope="row"><a href="${esc(clubPath(P, t))}">${esc(t.name)}</a></th><td>${t.P}</td><td>${t.W}</td><td>${t.D}</td><td>${t.L}</td><td>${t.GF}–${t.GA}</td><td><b>${t.pts}</b></td><td>${(t.xgf / Math.max(1, t.P)).toFixed(2)}</td><td>${(t.xga / Math.max(1, t.P)).toFixed(2)}</td><td>${t.xpts.toFixed(1)}</td></tr>`).join('');
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Clubs</p>
${proNav('/stats/clubs/')}
<h1 class="page-title">Premier League clubs</h1>
<p class="lede">Every Premier League club's season in numbers. Pick a club for how it compares with the rest, its shot maps, when its goals come and its whole squad, with every player's stats wheel.</p>
</div>
<div class="wrap preview">
<section class="block first" aria-labelledby="cl-h"><h2 class="h2" id="cl-h">Pick a club</h2>
<div class="table-wrap" data-allow-scroll><table class="players clubs-table"><thead><tr><th scope="col">#</th><th scope="col">Club</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col">Goals</th><th scope="col">Pts</th><th scope="col"><abbr title="xG per match">xG</abbr></th><th scope="col"><abbr title="xG against per match">xGA</abbr></th><th scope="col"><abbr title="Expected points">xPts</abbr></th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="fine">xG and xG against are per match (Kop On's estimate from ESPN's match commentary). Expected points: each match played out from its shots.</p></section>
</div>`;
  return layout(ctx, { path: '/stats/clubs/', active: '/stats/', title: 'Premier League club stats', description: 'Every Premier League club in numbers: points, xG for and against, expected points, shot maps and every player in each squad with his stats wheel.', stats: true }, content);
}
