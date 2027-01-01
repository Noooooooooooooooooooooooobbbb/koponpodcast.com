// The Stats page (/stats/) and a preview page per upcoming match (/stats/<slug>/).
// Everything that came from an API is escaped with esc().
import { scoutPreviewSection } from './scout-templates.mjs';
import { esc, jsonForScript, slugify } from '../lib/text.mjs';
import { clubKey } from './assets/club-key.js';
import { layout, commentsBlock } from './templates.mjs';
import { featureLinks } from './feature-templates.mjs';
import { lastXISection, pickTeamSection } from './match-templates.mjs';
import { articleCards } from './article-templates.mjs';

// ---- formatting ----------------------------------------------------------------------
const UK = (opts) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...opts });
// A missing or unreadable date from an API shows as blank instead of stopping the build
const safe = (opts) => (d) => { const t = new Date(d); return d && Number.isFinite(t.getTime()) ? UK(opts).format(t) : ''; };
const fmtDay = safe({ weekday: 'short', day: 'numeric', month: 'short' });
const fmtTime = safe({ hour: '2-digit', minute: '2-digit' });
const fmtDate = safe({ day: 'numeric', month: 'short', year: 'numeric' });
const fmtUpdated = safe({ hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' });
const when = (m) => [fmtDay(m.date), m.tbc ? 'time TBC' : fmtTime(m.date)].filter(Boolean).join(' · ');
export const compName = (c) => String(c || '').replace(/^English\s+/i, '').replace(/^UEFA\s+/i, '').replace(/^Spanish\s+/i, '').trim() || 'Match';
export const ordinal = (n) => { n = +n; if (!n) return '–'; const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const num = (v, dp = 0) => (v == null || !Number.isFinite(+v) ? '–' : (+v).toFixed(dp));

// Values in the team rankings
export function fmtMetric(v, unit) {
  if (v == null || !Number.isFinite(v)) return '–';
  if (unit === 'pct') return `${v.toFixed(1)}%`;
  if (unit === 'tot') return `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v).toFixed(1)}`;
  if (unit === 'num') return v.toFixed(2);
  return v >= 100 ? String(Math.round(v)) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
}

const crest = (url, size = 24) => (url ? `<img class="crest" src="${esc(url)}" alt="" width="${size}" height="${size}" loading="lazy" decoding="async" onerror="this.style.visibility='hidden'">` : `<span class="crest crest-blank" style="width:${size}px;height:${size}px" aria-hidden="true"></span>`);
const WORD = { W: 'Win', D: 'Draw', L: 'Loss' };
const badge = (r, title = '') => (WORD[r] ? `<span class="res res-${r.toLowerCase()}"${title ? ` title="${esc(title)}"` : ''}><span aria-hidden="true">${r}</span><span class="visually-hidden">${WORD[r]}${title ? ` (${esc(title)})` : ''}</span></span>` : '');

// ---- pieces --------------------------------------------------------------------------
function nextCards(ctx) {
  const list = ctx.stats.next || [];
  if (!list.length) return '<p class="stats-empty">No upcoming fixtures are listed right now.</p>';
  return `<ol class="fixtures">${list.map((m) => `<li class="fixture"><a href="/stats/${esc(m.slug)}/">
<span class="fx-comp">${esc(compName(m.comp))}</span>
<span class="fx-opp">${crest(m.opp.logo, 40)}<span><span class="fx-ha">${m.isHome ? 'Home' : 'Away'}${m.isHome ? ' v' : ' at'}</span><strong>${esc(m.opp.shortName || m.opp.name)}</strong></span></span>
<span class="fx-when"><time datetime="${esc(m.tbc ? String(m.date).slice(0, 10) : m.date)}">${esc(when(m))}</time></span>
${oppLine(ctx, m)}<span class="fx-go"><span class="fx-go-long">Statistical </span>preview →</span>
</a></li>`).join('')}</ol>
<p class="fine">Kick-off times are UK time. TBC means the time hasn't been fixed yet (usually waiting on TV picks).</p>`;
}

// the opponent in brief, from its scouting report: recent form and league position
function oppLine(ctx, m) {
  const S = ctx.stats.scouts?.[String(m.id)];
  const bits = [];
  if (S?.form?.games?.length) bits.push(`<span class="fx-last" aria-hidden="true">Last ${S.form.games.length}</span><span class="fx-form" aria-label="Their last ${S.form.games.length}: ${S.form.games.map((g) => ({ W: 'won', D: 'drew', L: 'lost' }[g.r])).join(', ')}">${S.form.games.map((g) => `<span class="res res-${g.r.toLowerCase()}" aria-hidden="true">${g.r}</span>`).join('')}</span>`);
  const row = (ctx.stats.tables?.pl?.rows || []).find((r) => String(r.id) === String(m.opp.id) || sameTeam(r, m.opp));
  if (row) bits.push(`<span class="fx-pos"><span data-live-pos="${esc(clubKey(row.full || row.name))}">${esc(ordinal(row.pos ?? row.rank))}</span> in the Premier League</span>`);
  if (S?.traits?.strengths?.[0]) bits.push(`<span class="fx-trait">Strength: ${esc(S.traits.strengths[0].label.toLowerCase())}</span>`);
  return bits.length ? `<span class="fx-opp-stats">${bits.join('')}</span>` : '';
}
function xgOf(ctx, r) {
  const rep = (ctx.stats.reports || []).find((x) => x.slug === r.report);
  const T = rep?.totals;
  return T?.home?.shots ? ` · xG ${Number(T.home.xg).toFixed(1)}–${Number(T.away.xg).toFixed(1)}` : '';
}

function resultsList(ctx) {
  const list = ctx.stats.results || [];
  if (!list.length) return '<p class="stats-empty">No results yet this season.</p>';
  const us = ctx.stats.team;
  return `<ul class="results">${list.map((r) => {
    const [h, a, hs, as] = r.home ? [us, r.opp, r.gf, r.ga] : [r.opp, us, r.ga, r.gf];
    const inner = `${badge(r.r)}<span class="rs-teams"><span class="rs-team${r.home ? ' us' : ''}">${esc(h.shortName || h.name)}</span><span class="rs-score">${esc(num(hs))}–${esc(num(as))}</span><span class="rs-team${r.home ? '' : ' us'}">${esc(a.shortName || a.name)}</span></span><span class="rs-meta">${esc(compName(r.comp))} · <time datetime="${esc(r.date)}">${esc(fmtDay(r.date))}</time>${r.report ? `${xgOf(ctx, r)}<span class="rs-go"> · Team and player stats →</span>` : ''}</span>`;
    return r.report ? `<li class="result has-link"><a href="/stats/matches/${esc(r.report)}/">${inner}</a></li>` : `<li class="result">${inner}</li>`;
  }).join('')}</ul>`;
}

function seasonTiles(ctx) {
  const s = ctx.stats.season, l = ctx.stats.seasonLeague;
  if (!s || !s.P) return '';
  const tile = (label, v, sub) => `<div class="tile"><span class="tile-v">${esc(v)}</span><span class="tile-l">${esc(label)}</span>${sub != null ? `<span class="tile-s">${esc(sub)}</span>` : ''}</div>`;
  const lg = l && l.P ? l : null;
  return `<section class="block" aria-labelledby="season-h">
<div class="section-head"><h2 id="season-h">Season so far</h2></div>
<p class="fine">All competitions${lg ? '; Premier League only underneath' : ''}.</p>
<div class="tiles">
${tile('Played', s.P, lg ? `PL ${lg.P}` : null)}${tile('Won', s.W, lg ? `PL ${lg.W}` : null)}${tile('Drawn', s.D, lg ? `PL ${lg.D}` : null)}${tile('Lost', s.L, lg ? `PL ${lg.L}` : null)}
${tile('Goals for', s.GF, lg ? `PL ${lg.GF}` : null)}${tile('Goals against', s.GA, lg ? `PL ${lg.GA}` : null)}${tile('Clean sheets', s.cs, lg ? `PL ${lg.cs}` : null)}${tile('Points per game', s.ppg.toFixed(2), lg ? `PL ${lg.ppg.toFixed(2)}` : null)}
</div>
</section>`;
}

const ZONES = {
  pl: (pos, n) => (pos <= 4 ? 'z-ucl' : pos > n - 3 ? 'z-down' : ''),
  ucl: (pos) => (pos <= 8 ? 'z-ko' : pos <= 24 ? 'z-po' : 'z-out'),
};
const LEGENDS = {
  pl: '<span class="key z-ucl">Champions League places</span><span class="key z-down">Relegation</span>',
  ucl: '<span class="key z-ko">Round of 16</span><span class="key z-po">Play-offs</span><span class="key z-out">Out</span>',
};

export function leagueTable(ctx, key, { collapse = 0, highlight = [], id = '', size = 0, link = null } = {}) {
  const t = ctx.stats.tables?.[key];
  if (!t || !t.rows?.length) return '';
  const usRow = t.rows.find((r) => isUsRow(ctx, r));
  const shown = (r) => !collapse || r.pos <= collapse || r === usRow || highlight.some((h) => h === r);
  // the whole Premier League table refreshes itself from /api/table (live-table.js)
  const live = key === 'pl' && !collapse && !highlight.length;
  return `<div class="table-wrap" data-allow-scroll><table class="league${collapse ? ' collapsible' : ''}"${id ? ` id="${esc(id)}"` : ''}${live ? ' data-live-table="pl"' : ''}>
<caption class="visually-hidden">${esc(t.name)} table</caption>
<thead><tr><th scope="col" class="c-pos"><abbr title="Position">#</abbr></th><th scope="col" class="c-team">Club</th><th scope="col"><abbr title="Played">P</abbr></th><th scope="col" class="hide-sm"><abbr title="Won">W</abbr></th><th scope="col" class="hide-sm"><abbr title="Drawn">D</abbr></th><th scope="col" class="hide-sm"><abbr title="Lost">L</abbr></th><th scope="col" class="hide-sm"><abbr title="Goals for">GF</abbr></th><th scope="col" class="hide-sm"><abbr title="Goals against">GA</abbr></th><th scope="col"><abbr title="Goal difference">GD</abbr></th><th scope="col"><abbr title="Points">Pts</abbr></th>${t.rows.some((r) => r.form) ? '<th scope="col" class="c-form hide-sm">Form</th>' : ''}</tr></thead>
<tbody>${t.rows.map((r) => `<tr class="${[ZONES[key]?.(r.pos, size || t.rows.length), r === usRow || highlight.includes(r) ? 'us' : '', shown(r) ? '' : 'more'].filter(Boolean).join(' ')}"${live ? ` data-club="${esc(clubKey(r.full || r.name))}"` : ''}><td class="c-pos">${esc(r.pos)}</td><th scope="row" class="c-team">${crest(r.logo, 20)}<span>${link && link(r) ? `<a href="${esc(link(r))}">${esc(r.name)}</a>` : esc(r.name)}</span></th><td>${esc(r.P)}</td><td class="hide-sm">${esc(r.W)}</td><td class="hide-sm">${esc(r.D)}</td><td class="hide-sm">${esc(r.L)}</td><td class="hide-sm">${esc(r.GF)}</td><td class="hide-sm">${esc(r.GA)}</td><td>${r.GD > 0 ? '+' : ''}${esc(r.GD)}</td><td class="c-pts">${esc(r.Pts)}</td>${t.rows.some((x) => x.form) ? `<td class="c-form hide-sm">${[...String(r.form || '')].reverse().map((c) => badge(c)).join('')}</td>` : ''}</tr>`).join('')}</tbody>
</table></div>
<p class="legend">${LEGENDS[key] || ''}<span class="src"${live ? ' data-live-src' : ''}>Source: ${esc(t.source)}${t.matchday ? ` · matchday ${esc(t.matchday)}` : ''}</span></p>${live ? '<p class="live-table-note" data-live-note hidden></p>' : ''}
${collapse && t.rows.length > collapse + 1 ? `<button type="button" class="btn btn-small table-toggle" data-table="${esc(id)}" aria-controls="${esc(id)}" aria-expanded="false" hidden>Show all ${t.rows.length} teams</button>` : ''}`;
}
// the same club under any of its names (table rows from one source, fixtures from another)
const sameTeam = (r, t) => !!t && [r.full, r.name].some((a) => a && [t.name, t.displayName, t.shortName].some((b) => b && clubKey(a) === clubKey(b)));
const isUsRow = (ctx, r) => {
  const us = ctx.stats.team;
  return r && (String(r.id) === String(us.id) || [r.name, r.full].some((n) => n && n.replace(/\s+FC$/i, '').toLowerCase() === String(us.name).toLowerCase()));
};

function rankRows(ctx) {
  const R = ctx.stats.ranks;
  const me = R?.teams?.find((t) => String(t.id) === String(ctx.stats.team.id));
  if (!me) return '';
  const n = R.teams.length;
  const groups = [...new Set(R.metrics.map((m) => m.group))];
  const avg = {}, lo = {}, hi = {};
  for (const m of R.metrics) {
    const vals = R.teams.map((t) => t.v[m.key]).filter((v) => v != null && Number.isFinite(v));
    avg[m.key] = vals.reduce((a, b) => a + b, 0) / (vals.length || 1);
    lo[m.key] = Math.min(0, ...vals); hi[m.key] = Math.max(...vals);
  }
  const w = (k, v) => (v == null || hi[k] === lo[k] ? 0 : Math.max(2, Math.round(((v - lo[k]) / (hi[k] - lo[k])) * 100)));
  const tier = (r) => (!r ? '' : r <= Math.ceil(n / 5) ? 'r-top' : r > n - Math.ceil(n / 5) ? 'r-low' : 'r-mid');
  const others = R.teams.filter((t) => t !== me).sort((a, b) => a.name.localeCompare(b.name));
  return `<section class="block" aria-labelledby="ranks-h">
<div class="section-head"><h2 id="ranks-h">How we compare</h2></div>
<p class="fine">${esc(ctx.stats.team.name)} against the rest of the Premier League, per game, from ${esc(R.counted)} matches. Rank is out of ${n}; a longer bar is a bigger number.</p>
<div class="compare-pick"><label for="cmp">Compare with</label><select id="cmp" class="select"><option value="">League average</option>${others.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></div>
<div class="rank-groups">${groups.map((g) => `<div class="rank-group"><h3>${esc(g)}</h3><dl class="ranks">${R.metrics.filter((m) => m.group === g).map((m) => `<div class="rank" data-k="${esc(m.key)}"><dt>${esc(m.label)}</dt><dd>
<span class="bar-row us"><span class="bar-name">${esc(me.short || 'LIV')}</span><span class="bar"><span style="width:${w(m.key, me.v[m.key])}%"></span></span><span class="bar-v">${esc(fmtMetric(me.v[m.key], m.unit))}</span><span class="bar-r ${tier(me.rank[m.key])}">${esc(ordinal(me.rank[m.key]))}</span></span>
<span class="bar-row them"><span class="bar-name" data-cmp-name>Avg</span><span class="bar"><span data-cmp-bar style="width:${w(m.key, avg[m.key])}%"></span></span><span class="bar-v" data-cmp-v>${esc(fmtMetric(avg[m.key], m.unit))}</span><span class="bar-r" data-cmp-r></span></span>
</dd></div>`).join('')}</dl></div>`).join('')}</div>
<script type="application/json" id="ranks-data">${jsonForScript({ n, teams: R.teams.map((t) => ({ id: t.id, short: t.short, v: t.v, rank: t.rank })), metrics: R.metrics.map((m) => ({ key: m.key, unit: m.unit })), avg, lo, hi })}</script>
<p class="fine">xG (expected goals) is Kop On's own estimate of how likely each shot was to go in, worked out from where it was taken. Big chances are shots worth at least 0.3 xG. PPDA is opposition passes allowed per defensive action: lower means a more intense press.</p>
</section>`;
}

// [key, heading, title, per-90 allowed, decimals]
const PLAYER_COLS = [
  ['apps', 'Apps', 'Appearances (starts in brackets)'], ['mins', 'Mins', 'Minutes played'],
  ['goals', 'G', 'Goals', true], ['xg', 'xG', 'Expected goals: the chance quality of his shots', true], ['assists', 'A', 'Assists', true], ['xa', 'xA', 'Expected assists: the chance quality of the shots he set up', true],
  ['shots', 'Sh', 'Shots', true], ['shotsOn', 'SoT', 'Shots on target', true], ['bc', 'BC', 'Big chances: shots worth 0.3 xG or more', true],
  ['keyPasses', 'KP', 'Key passes (passes that led to a shot)', true], ['passPct', 'Pass%', 'Pass accuracy'], ['dribbles', 'Drb', 'Successful dribbles', true],
  ['tackles', 'Tkl', 'Tackles', true], ['ints', 'Int', 'Interceptions', true], ['duelsWonPct', 'Duel%', 'Duels won'], ['yellow', 'YC', 'Yellow cards'], ['red', 'RC', 'Red cards'], ['rating', 'Rating', 'Average match rating (out of 10)'],
];
const POS = { Goalkeeper: 'GK', Defender: 'DEF', Midfielder: 'MID', Attacker: 'FWD' };
const POS_ORDER = { GK: 1, DEF: 2, MID: 3, FWD: 4 };

function playersSection(ctx) {
  // names link to the player's deep-stats page, where there is one
  const fold = (x) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
  const pro = (ctx.stats?.pro?.players || []).filter((x) => x.slug);
  const bySlugName = new Map(pro.map((x) => [fold(x.name), x.slug]));
  const profileOf = (name) => { const f = fold(name); if (bySlugName.has(f)) return bySlugName.get(f); const w = f.split(' '); const hit = pro.find((x) => { const k = fold(x.name).split(' '); return k[k.length - 1] === w[w.length - 1] && k[0][0] === w[0][0]; }); return hit?.slug || ''; };
  const ps = (ctx.stats.players || []).filter((p) => p.mins > 0);
  if (!ps.length) return '';
  const regular = ps.filter((p) => p.mins >= 270);
  const lead = (label, key, fmt = (v) => v, pool = ps, ok = (v) => v > 0) => {
    const best = [...pool].sort((a, b) => (b[key] ?? -1) - (a[key] ?? -1))[0];
    return best && ok(best[key]) ? `<div class="leader"><span class="ld-l">${esc(label)}</span><span class="ld-v">${esc(fmt(best[key]))}</span><span class="ld-n">${esc(best.name)}</span></div>` : '';
  };
  const cols = PLAYER_COLS.filter(([k]) => ps.some((p) => p[k] != null));
  const espn = ctx.stats.playersSource === 'ESPN';
  const comps0 = espn ? (ctx.stats.playerComps || []).filter((c) => c.players?.length) : [], comps = comps0.length > 1 ? comps0 : [];
  const per90 = (p, k) => (p.mins ? (p[k] / p.mins) * 90 : 0);
  const cell = (p, [k, , , p90]) => {
    let v = p[k], txt = v == null ? '–' : String(v);
    if (k === 'apps') txt = `${p.apps} (${p.starts})`;
    if (k === 'passPct' || k === 'duelsWonPct') txt = v == null ? '–' : `${v}%`;
    if (k === 'rating') txt = v == null ? '–' : v.toFixed(2);
    if ((k === 'xg' || k === 'xa') && v != null) txt = v.toFixed(1);
    if (k === 'mins') txt = v.toLocaleString('en-GB');
    return `<td data-v="${esc(v ?? -1)}"${p90 ? ` data-p90="${esc(per90(p, k).toFixed(2))}" data-tot="${esc(txt)}"` : ''}>${esc(txt)}</td>`;
  };
  return `<section class="block" id="player-stats" aria-labelledby="players-h">
<div class="section-head"><h2 id="players-h">Player stats</h2></div>
<p class="fine players-comp" id="players-comp" aria-live="polite">This season, all competitions.</p>
<div class="leaders">
${lead('Goals', 'goals')}${espn ? lead('Chance quality (xG)', 'xg', (v) => v.toFixed(1)) : ''}${lead('Assists', 'assists')}${lead('Key passes', 'keyPasses')}${espn ? lead('Shots on target', 'shotsOn') : ''}${lead('Dribbles', 'dribbles')}${lead('Tackles', 'tackles')}${espn ? lead('Saves', 'saves') : ''}${lead(espn ? 'Kop On rating' : 'Best rating', 'rating', (v) => v.toFixed(2), regular.length ? regular : ps, (v) => v != null)}
</div>
<div class="player-tools">
<div class="chips" role="group" aria-label="Show players by position"><button type="button" class="chip" data-pos="" aria-pressed="true">All</button>${Object.entries(POS).filter(([p]) => ps.some((x) => x.pos === p)).map(([p, s]) => `<button type="button" class="chip" data-pos="${esc(p)}" aria-pressed="false">${esc(s)}</button>`).join('')}</div>
${comps.length ? `<div class="chips" role="group" aria-label="Competition"><button type="button" class="chip" data-comp="" aria-pressed="true">All competitions</button>${comps.map((c, i) => `<button type="button" class="chip" data-comp="${i + 1}" aria-pressed="false">${esc(c.name)}</button>`).join('')}</div>` : ''}
<div class="chips" role="group" aria-label="Numbers shown"><button type="button" class="chip" data-mode="tot" aria-pressed="true">Totals</button><button type="button" class="chip" data-mode="p90" aria-pressed="false">Per 90 mins</button></div>
</div>
<div class="table-wrap" data-allow-scroll><table class="players" id="players-table">
<caption class="visually-hidden">Player stats this season. Select a column heading to sort.</caption>
<thead><tr><th scope="col" class="c-player" aria-sort="none"><button type="button" class="sort" data-sort="name">Player</button></th><th scope="col" aria-sort="none"><button type="button" class="sort" data-sort="pos" title="Position: goalkeepers, defenders, midfielders, forwards">Pos</button></th>${cols.map(([k, h, t]) => `<th scope="col" aria-sort="${k === 'mins' ? 'descending' : 'none'}"><button type="button" class="sort" data-sort="${esc(k)}" title="${esc(t)}">${esc(h)}</button></th>`).join('')}</tr></thead>
<tbody>${[[0, ps], ...comps.map((c, i) => [i + 1, c.players.filter((p) => p.mins > 0)])].map(([ci, list]) => list.map((p) => `<tr data-pos="${esc(p.pos)}" data-mins="${esc(p.mins)}"${comps.length ? ` data-comp="${ci || ''}"` : ''}${ci ? ' hidden' : ''}><th scope="row" class="c-player" data-v="${esc(p.name)}">${profileOf(p.name) ? `<a href="/stats/players/${esc(profileOf(p.name))}/#wheel">${esc(p.name)}</a>` : esc(p.name)}</th><td data-v="${esc(POS_ORDER[POS[p.pos]] || 9)}">${esc(POS[p.pos] || p.pos || '–')}</td>${cols.map((c) => cell(p, c)).join('')}</tr>`).join('')).join('')}</tbody>
</table></div>
<p class="fine p90-note" hidden>Per 90 minutes: players with fewer than 270 minutes are listed last when sorting, so short cameos don't top the table.</p>
<p class="fine player-key">${cols.filter(([k, h]) => h.length <= 6 && h.toLowerCase() !== k).map(([, h, t]) => `<span><b>${esc(h)}</b> ${esc(t.toLowerCase())}</span>`).join(' · ')}.</p>
<p class="fine">${espn ? 'Worked out from ESPN line-ups, match stats and commentary. Minutes are estimated from substitution times. xG, xA, big chances and key passes are Kop On\'s own estimates from where each shot was taken and who set it up, and the rating is Kop On\'s own (goals, assists, shots, saves, clean sheets, results and cards).' : 'Source: API-Football.'}</p>
</section>`;
}

function scorersList(ctx) {
  const s = ctx.stats.scorers || [];
  if (!s.length) return '';
  const us = ctx.stats.team.name.toLowerCase();
  return `<section class="block" aria-labelledby="scorers-h">
<div class="section-head"><h2 id="scorers-h">Premier League top scorers</h2></div>
<ol class="scorers">${s.map((p) => `<li class="${String(p.team).toLowerCase().startsWith(us) ? 'us' : ''}">${crest(p.logo, 20)}<span class="sc-name">${esc(p.name)}<span class="sc-team">${esc(p.team)}</span></span><span class="sc-g"><strong>${esc(p.goals)}</strong> goals${p.assists ? `<span class="sc-a">${esc(p.assists)} assists</span>` : ''}</span></li>`).join('')}</ol>
</section>`;
}

const SOURCE_LINKS = { ESPN: 'https://www.espn.co.uk/football/', 'football-data.org': 'https://www.football-data.org/', 'API-Football': 'https://www.api-football.com/', 'Premier League': 'https://www.premierleague.com/tables' };
function sourcesNote(ctx) {
  const used = new Set(['ESPN']);
  for (const s of ctx.stats.sources || []) if (s.ok) for (const k of Object.keys(SOURCE_LINKS)) if (s.name.includes(k) || s.detail?.includes?.(k)) used.add(k);
  if (Object.values(ctx.stats.tables || {}).some((t) => t.source === 'football-data.org')) used.add('football-data.org');
  if (ctx.stats.tables?.pl?.source === 'Premier League') used.add('Premier League');
  return `<p class="sources-note">Updated ${esc(fmtUpdated(ctx.stats.updated))} UK time${ctx.stats.stale ? ' (the latest update failed, so these are the last good numbers)' : ''}. Data: ${[...used].map((k) => `<a href="${SOURCE_LINKS[k]}" rel="noopener">${esc(k)}</a>`).join(', ')}.</p>`;
}

// ---- pages --------------------------------------------------------------------------
export function statsPage(ctx) {
  const st = ctx.stats;
  const nav = st ? statsNav(ctx) : '';
  const head = `<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / Stats</p>
<h1 class="page-title">Stats</h1>
${nav}
</div>`;
  if (!st) {
    return layout(ctx, { path: '/stats/', active: '/stats/', title: 'Stats', description: 'Liverpool FC fixtures, results, tables and stats.', jsonLd: [pageLd(ctx, 'Stats', '/stats/')] }, `${head}<div class="wrap stats">${featureLinks(ctx.features)}<p class="stats-empty">The stats are having a breather and will be back after the next update.</p></div>`);
  }
  // the season's sections sit under "Season stats", so their headings step down a level
  const sub = (html) => html.replace(/<h2(\s)/g, '<h3$1').replace(/<\/h2>/g, '</h3>');
  const P = st.pro;
  const more = (links) => `<p class="st-more">${links.map(([h, t]) => `<a class="btn btn-ghost btn-sm" href="${h}">${esc(t)} →</a>`).join(' ')}</p>`;
  const content = `${head}
<div class="wrap stats">
<section class="st-sec" id="season" aria-labelledby="season-sec-h"><h2 class="st-h" id="season-sec-h">Season stats</h2>
<div class="st-grp"><h3 class="st-gh">Team</h3>
${sub(seasonTiles(ctx))}
${st.tables?.pl ? `<section class="block" aria-labelledby="pl-h"><div class="section-head"><h4 id="pl-h">Premier League table</h4></div>${leagueTable(ctx, 'pl', { id: 'pl-table' })}</section>` : ''}
${st.tables?.ucl ? `<section class="block" aria-labelledby="ucl-h"><div class="section-head"><h4 id="ucl-h">Champions League table</h4></div>${leagueTable(ctx, 'ucl', { collapse: 8, id: 'ucl-table' })}</section>` : ''}
${sub(rankRows(ctx))}
${P ? more([['/stats/team/', 'Team dashboard: xG, shot maps and the expected table']]) : ''}
</div>
<div class="st-grp"><h3 class="st-gh">Players</h3>
${sub(playersSection(ctx))}
${sub(scorersList(ctx))}
${P ? more([['/stats/players/', 'Every Premier League player'], ['/stats/compare/', 'Compare two players']]) : ''}
</div>
</section>
<section class="st-sec" id="previous" aria-labelledby="results-h"><h2 class="st-h" id="results-h">Previous matches</h2>
<p class="fine">Tap a match for its team and player stats, shot map, chance quality and momentum.</p>
${resultsList(ctx)}
</section>
<section class="st-sec" id="next" aria-labelledby="next-h"><h2 class="st-h" id="next-h">Next matches</h2>
<p class="fine">Tap a match for a statistical preview of the opposition: form, strengths and weaknesses, style of play and their top five players.</p>
${nextCards(ctx)}
</section>
${seriesSections(ctx)}
${featureLinks(ctx.features)}
${sourcesNote(ctx)}
</div>`;
  return layout(ctx, { path: '/stats/', active: '/stats/', title: 'Stats', description: `${st.team.name} season stats, previous matches with team and player stats, and statistical previews of the next opponents.`, stats: true, jsonLd: [pageLd(ctx, 'Liverpool FC stats', '/stats/')] }, content);
}

// the three sections at the top of the Stats page, each with a line of what's in it
/** Regular article series with at least one published article: [slug, { name, blurb }, articles newest first] */
function seriesOf(ctx) {
  return Object.entries(ctx.config?.articles?.series || {})
    .map(([slug, ser]) => [slug, ser, (ctx.articles || []).filter((a) => a.series === slug).sort((a, b) => String(b.date).localeCompare(String(a.date)))])
    .filter(([, , list]) => list.length);
}
function seriesSections(ctx) {
  return seriesOf(ctx).map(([slug, ser, list]) => `<section class="st-sec" id="${esc(slug)}" aria-labelledby="${esc(slug)}-h"><h2 class="st-h" id="${esc(slug)}-h">${esc(ser.name)}</h2>
<p class="fine">${esc(ser.blurb)}</p>
${articleCards(list.slice(0, 6))}
${list.length > 6 ? `<details class="mg-table"><summary>Earlier in the series (${list.length - 6})</summary><ul class="art-older">${list.slice(6).map((a) => `<li><a href="/articles/${esc(a.slug)}/">${esc(a.title)}</a> <span class="muted">${esc(a.date)}</span></li>`).join('')}</ul></details>` : ''}
</section>`).join('\n');
}

function statsNav(ctx) {
  const st = ctx.stats, us = st.team;
  const lg = st.seasonLeague, plRow = (st.tables?.pl?.rows || []).find((r) => String(r.id) === String(us.id) || sameTeam(r, us));
  const seasonLine = [plRow?.pos ? `<span data-live-pos="${esc(clubKey(plRow.full || plRow.name))}">${esc(ordinal(plRow.pos))}</span> in the Premier League` : '', lg?.P ? esc(`${lg.pts} points from ${lg.P} games`) : ''].filter(Boolean).join(' · ');
  const last = st.results?.[0];
  const lastLine = last ? `Last: ${last.home ? `${us.shortName || us.name} ${last.gf}–${last.ga} ${last.opp.shortName || last.opp.name}` : `${last.opp.shortName || last.opp.name} ${last.ga}–${last.gf} ${us.shortName || us.name}`}` : '';
  const nx = st.next?.[0];
  const nextLine = nx ? `Next: ${nx.opp.shortName || nx.opp.name} (${nx.isHome ? 'H' : 'A'}), ${when(nx)}` : '';
  const squad = (ctx.stats?.players || []).filter((p) => p.mins > 0).length;
  const cards = [['#season', 'Season stats', seasonLine || 'Team and player stats', true], ...(squad ? [['#player-stats', 'Player stats', `${squad} players this season. Tap one for his stats wheel`]] : []), ...(ctx.stats?.pro?.clubSlugs ? [['/stats/premier-league/', 'Premier League stats', 'The table, every club and every player']] : []), ['#previous', 'Previous matches', lastLine || 'Results with team and player stats'], ['#next', 'Next matches', nextLine || 'Statistical previews']];
  for (const [slug, ser, list] of seriesOf(ctx)) cards.push([`#${slug}`, ser.name, `Latest: ${list[0].title}`]);
  return `<nav class="st-nav" aria-label="Stats sections">${cards.map(([h, t, d, html]) => `<a href="${h}"><b>${esc(t)}</b><span>${html ? d : esc(d)}</span></a>`).join('')}</nav>`;
}

const pageLd = (ctx, name, path) => ({ '@context': 'https://schema.org', '@type': 'WebPage', name, url: ctx.config.siteUrl + path, isPartOf: { '@id': `${ctx.config.siteUrl}/#podcast` } });

function formRow(list) {
  if (!list?.length) return '<p class="fine">No recent matches found.</p>';
  return `<ol class="form-list">${list.map((f) => `<li>${badge(f.r)}<span class="fl-score">${esc(f.gs?.[0])}–${esc(f.gs?.[1])}</span><span class="fl-opp">${f.at === 'H' ? 'v' : 'at'} ${esc(f.opp)}</span><span class="fl-meta">${esc(compName(f.comp))} · ${esc(fmtDay(f.date))}</span></li>`).join('')}</ol>`;
}

const CREDIT = { 'Fantasy Premier League': 'the Premier League (official Fantasy Premier League data)', ESPN: 'ESPN', 'API-Football': 'API-Football' };
function newsCredit(p) {
  const used = p.newsSources ? [...new Set([...(p.newsSources.home || []), ...(p.newsSources.away || [])])] : ['ESPN', ...(p.afInjuries ? ['API-Football'] : [])];
  const order = Object.keys(CREDIT);
  const names = used.sort((a, b) => order.indexOf(a) - order.indexOf(b)).map((u) => CREDIT[u] || u);
  const list = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0] || 'ESPN';
  return `Injury and suspension news from ${esc(list)}, refreshed every few hours and on matchday; check the club's own news before kick-off.`;
}

function newsList(list) {
  if (!list?.length) return '<p class="fine">No injuries or suspensions reported.</p>';
  const label = (o) => (o.why === 'Doubtful' && o.chance != null ? `${o.chance}% chance` : o.why);
  return `<ul class="out-list">${list.map((o) => `<li><span class="out-name">${esc(o.name)}</span><span class="out-why why-${esc(slugify(o.why))}">${esc(label(o))}</span>${o.detail && o.detail.toLowerCase() !== o.why.toLowerCase() ? `<span class="out-detail">${esc(o.detail)}${o.since ? ` <span class="out-since">(news from ${esc(o.since)})</span>` : ''}</span>` : ''}</li>`).join('')}</ul>`;
}

function seasonCompare(p) {
  const H = p.seasons?.home, A = p.seasons?.away;
  if (!H?.P || !A?.P) return '';
  const rows = [['Played', H.P, A.P], ['Won', H.W, A.W], ['Drawn', H.D, A.D], ['Lost', H.L, A.L], ['Goals for', H.GF, A.GF], ['Goals against', H.GA, A.GA], ['Clean sheets', H.cs, A.cs], ['Failed to score', H.fts, A.fts], ['Points per game', +H.ppg.toFixed(2), +A.ppg.toFixed(2)]];
  return `<section class="block" aria-labelledby="season-h"><h2 class="h2" id="season-h">Season so far</h2><p class="fine">All competitions.</p>
<table class="duel"><thead><tr><th scope="col">${esc(p.home.shortName || p.home.name)}</th><th scope="col"><span class="visually-hidden">Stat</span></th><th scope="col">${esc(p.away.shortName || p.away.name)}</th></tr></thead><tbody>
${rows.map(([l, h, a]) => { const t = (+h || 0) + (+a || 0) || 1; return `<tr><td class="d-h"><span class="d-v">${esc(h)}</span><span class="d-bar"><span style="width:${Math.round((h / t) * 100)}%"></span></span></td><th scope="row">${esc(l)}</th><td class="d-a"><span class="d-bar"><span style="width:${Math.round((a / t) * 100)}%"></span></span><span class="d-v">${esc(a)}</span></td></tr>`; }).join('')}
</tbody></table></section>`;
}

const KEY_METRICS = ['goals', 'xg', 'shots', 'big', 'conceded', 'xga', 'poss', 'passPct', 'ppda'];
function leagueCompare(ctx, p) {
  const R = ctx.stats.ranks;
  if (p.tableKey !== 'pl' || !R) return '';
  const th = R.teams.find((t) => String(t.id) === String(p.home.id)), ta = R.teams.find((t) => String(t.id) === String(p.away.id));
  if (!th || !ta) return '';
  const ms = R.metrics.filter((m) => KEY_METRICS.includes(m.key));
  return `<section class="block" aria-labelledby="nums-h"><h2 class="h2" id="nums-h">Premier League numbers</h2><p class="fine">Per game this season, with each side's rank out of ${R.teams.length}.</p>
<table class="duel duel-ranks"><thead><tr><th scope="col">${esc(p.home.shortName || p.home.name)}</th><th scope="col"><span class="visually-hidden">Stat</span></th><th scope="col">${esc(p.away.shortName || p.away.name)}</th></tr></thead><tbody>
${ms.map((m) => { const better = (a, b) => (a == null || b == null ? false : m.dir > 0 ? a > b : a < b); return `<tr><td class="d-h${better(th.v[m.key], ta.v[m.key]) ? ' better' : ''}"><span class="d-v">${esc(fmtMetric(th.v[m.key], m.unit))}</span> <span class="d-rank">${esc(ordinal(th.rank[m.key]))}</span></td><th scope="row">${esc(m.label)}</th><td class="d-a${better(ta.v[m.key], th.v[m.key]) ? ' better' : ''}"><span class="d-rank">${esc(ordinal(ta.rank[m.key]))}</span> <span class="d-v">${esc(fmtMetric(ta.v[m.key], m.unit))}</span></td></tr>`; }).join('')}
</tbody></table></section>`;
}

function h2hList(p) {
  if (!p.h2h?.length) return '';
  const hn = p.home.shortName || p.home.name, an = p.away.shortName || p.away.name;
  return `<section class="block" aria-labelledby="h2h-h"><h2 class="h2" id="h2h-h">Recent meetings</h2>
<ul class="results">${p.h2h.map((g) => `<li class="result">${badge(g.r, g.r === 'W' ? `${hn} won` : g.r === 'L' ? `${an} won` : 'Draw')}<span class="rs-teams"><span class="rs-team">${esc(hn)}</span><span class="rs-score">${esc(g.gs[0])}–${esc(g.gs[1])}</span><span class="rs-team">${esc(an)}</span></span><span class="rs-meta">${esc(compName(g.comp))} · <time datetime="${esc(g.date)}">${esc(fmtDate(g.date))}</time></span></li>`).join('')}</ul>
<p class="fine">Results shown from ${esc(hn)}'s point of view, whoever was at home.</p></section>`;
}

function tableSnippet(ctx, p) {
  const t = ctx.stats.tables?.[p.tableKey];
  const rh = p.tableRows?.home, ra = p.tableRows?.away;
  if (!t || !rh || !ra) return '';
  const rows = t.rows.filter((r) => r.pos === rh.pos || r.pos === ra.pos);
  if (rows.length < 2) return '';
  return `<section class="block" aria-labelledby="tbl-h"><h2 class="h2" id="tbl-h">In the ${esc(t.name)} table</h2>
${leagueTable({ ...ctx, stats: { ...ctx.stats, tables: { [p.tableKey]: { ...t, rows } } } }, p.tableKey, { highlight: rows, size: t.rows.length })}
<p class="fine"><a href="/stats/#${p.tableKey}-h">Full table →</a></p></section>`;
}

export function previewPage(ctx, p) {
  const { config } = ctx;
  const hn = p.home.shortName || p.home.name, an = p.away.shortName || p.away.name;
  const title = `${hn} v ${an}`;
  const path = `/stats/${p.slug}/`;
  const desc = `${title} preview (${compName(p.comp)}, ${fmtDay(p.date)}): form, team news, last line-ups, head to head, stats and talking points.`;
  const pick = pickTeamSection(ctx, p);
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/stats/">Stats</a> / Preview</p>
<p class="kicker">${esc(compName(p.comp))} preview</p>
<div class="sb">
<h1 class="page-title sb-row"><span class="sb-team">${crest(p.home.logo, 80)}<span class="sb-name">${esc(hn)}</span></span><span class="sb-mid"><span class="sb-score sb-v">v</span></span><span class="sb-team">${crest(p.away.logo, 80)}<span class="sb-name">${esc(an)}</span></span></h1>
</div>
<p class="match-meta sb-meta"><time datetime="${esc(p.tbc ? String(p.date).slice(0, 10) : p.date)}">${esc(p.tbc ? `${fmtDay(p.date)}, kick-off time to be confirmed` : `${fmtDay(p.date)}, ${fmtTime(p.date)} UK time`)}</time>${p.venue ? ` · ${esc(p.venue)}` : ''}</p>
</div>
<div class="wrap preview">
${ctx.stats?.next?.[0]?.id === p.id ? `<p class="fz-band fz-inline"><span class="kicker">Live</span><a href="/live/">Follow this match live: score, action and stats →</a></p>` : ''}
${p.points?.length ? `<section class="block first" aria-labelledby="tp-h"><h2 class="h2" id="tp-h">Talking points</h2><ul class="points">${p.points.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></section>` : ''}
${p.error ? '<p class="stats-empty">Some of the numbers for this match could not be fetched; they will appear after the next update.</p>' : ''}
<section class="block" aria-labelledby="form-h"><h2 class="h2" id="form-h">Form</h2><p class="fine">Last five matches, most recent first, all competitions.</p>
<div class="two"><div><h3 class="h3">${esc(hn)}</h3>${formRow(p.form?.home)}</div><div><h3 class="h3">${esc(an)}</h3>${formRow(p.form?.away)}</div></div></section>
<section class="block" aria-labelledby="news-h"><h2 class="h2" id="news-h">Team news</h2>
<div class="two"><div><h3 class="h3">${esc(hn)}</h3>${newsList(p.out?.home)}</div><div><h3 class="h3">${esc(an)}</h3>${newsList(p.out?.away)}</div></div>
<p class="fine">${newsCredit(p)}</p></section>
${pick}
${lastXISection(ctx, p)}
${scoutPreviewSection(ctx.stats?.scouts?.[String(p.id)])}
${seasonCompare(p)}
${leagueCompare(ctx, p)}
${tableSnippet(ctx, p)}
${h2hList(p)}
<section class="block discussion" id="comments" aria-labelledby="disc-h"><h2 class="h2" id="disc-h">Match thread</h2>
${commentsBlock(ctx.comments, { pageId: `match-${p.id}`, url: config.siteUrl + path, title: `${title}: match thread` })}</section>
<p class="sources-note"><a href="/stats/">← All stats and fixtures</a></p>
</div>`;
  const ld = {
    '@context': 'https://schema.org', '@type': 'SportsEvent', name: title, startDate: p.tbc ? String(p.date).slice(0, 10) : p.date, url: config.siteUrl + path, sport: 'Football',
    eventStatus: 'https://schema.org/EventScheduled', eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    homeTeam: { '@type': 'SportsTeam', name: p.home.name }, awayTeam: { '@type': 'SportsTeam', name: p.away.name },
    competitor: [{ '@type': 'SportsTeam', name: p.home.name }, { '@type': 'SportsTeam', name: p.away.name }],
    ...(p.venue ? { location: { '@type': 'Place', name: p.venue, address: p.venue } } : {}),
  };
  return layout(ctx, { path, active: '/stats/', title: `${title} preview`, description: desc, stats: true, preview: !!pick, jsonLd: [ld] }, content);
}
