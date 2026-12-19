// The fan zone's preview of the next match: the opponent's form, style and most dangerous players.
import { esc } from '../lib/text.mjs';
import { face } from './assets/fans-ui.js';
import { trendSvg } from './assets/pro-charts.js';
import { POS_PLURAL, fmt, measure } from './assets/pro-core.js';
import { compName } from './stats-templates.mjs';

const UK = (o) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', ...o });
const when = (d) => { const t = new Date(d); return Number.isFinite(t.getTime()) ? UK({ weekday: 'long', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' }).format(t).replace(':00', '') : ''; };
const day = (d) => { const t = new Date(d); return Number.isFinite(t.getTime()) ? UK({ day: 'numeric', month: 'short' }).format(t) : ''; };
const ord = (n) => `${n}${['th', 'st', 'nd', 'rd'][(n % 100 > 10 && n % 100 < 14) ? 0 : n % 10 < 4 ? n % 10 : 0]}`;
const POSN = { GK: 'Goalkeeper', DEF: 'Defender', MID: 'Midfielder', FWD: 'Forward', Goalkeeper: 'Goalkeeper', Defender: 'Defender', Midfielder: 'Midfielder', Attacker: 'Forward' };
const lowerFirst = (t) => (/^x[A-Z]/.test(t) || /^[A-Z]{2}/.test(t) ? t : t.charAt(0).toLowerCase() + t.slice(1));
const plural = (n, w) => `${n} ${n === 1 ? w : /(ch|sh|s|x)$/.test(w) ? `${w}es` : `${w}s`}`;

export function scoutSection(ctx) {
  const S = ctx.stats?.scout;
  if (!S || Date.parse(S.kickoff) < (ctx.builtAt?.getTime?.() ?? Date.now()) - 3 * 3600000) return '';
  const o = S.opp.short;
  const f = S.form;
  // form: oldest first, so the chart reads left to right
  const games = f.games.slice().reverse().map((g) => ({ opp: g.opp, oppAbbr: g.oppAbbr || g.opp.slice(0, 3).toUpperCase(), home: g.at === 'H', gf: g.gf, ga: g.ga, xgf: g.xgf, xga: g.xga }));
  const formRow = f.games.map((g) => `<li><span class="res res-${g.r.toLowerCase()}" aria-hidden="true">${g.r}</span><span class="sc-m"><b>${g.at === 'H' ? 'v' : 'at'} ${esc(g.opp)} ${g.gf}–${g.ga}</b><small>${esc(compName(g.comp))} · ${esc(day(g.date))} · xG ${g.xgf.toFixed(1)}–${g.xga.toFixed(1)}</small></span></li>`).join('');
  const formWords = f.games.length ? `${plural(f.W, 'win')}, ${plural(f.D, 'draw')} and ${f.L === 1 ? '1 defeat' : `${f.L} defeats`} in their last ${f.games.length}: ${f.GF} scored, ${f.GA} conceded (xG ${f.xgf.toFixed(1)} for, ${f.xga.toFixed(1)} against)${f.cs ? `, ${plural(f.cs, 'clean sheet')}` : ''}${f.blanks ? `, ${f.blanks === 1 ? 'one match' : `${f.blanks} matches`} without scoring` : ''}.` : '';
  const scorers = f.scorers.length ? `<p class="fine">Their scorers in those matches: ${f.scorers.map((s) => `${esc(s.name)}${s.n > 1 ? ` (${s.n})` : ''}`).join(', ')}.</p>` : '';

  // style
  const st = S.style;
  const styleRows = (st?.rows || []).map((r) => `<tr><th scope="row">${r.note ? `<abbr title="${esc(r.note)}">${esc(r.label)}</abbr>` : esc(r.label)}</th><td>${esc(r.value)}</td>${st.from === 'league' ? `<td><span class="rank-bar" aria-hidden="true"><span style="width:${Math.round(((r.of - r.rank + 1) / r.of) * 100)}%"></span></span>${esc(ord(r.rank))}</td>` : ''}</tr>`).join('');
  const styleBlock = st ? `<div class="sc-style"><h3 class="h3">How they play</h3>
${st.tags.length ? `<ul class="sc-tags">${st.tags.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>` : ''}
<div class="table-wrap" data-allow-scroll><table class="players sc-table"><thead><tr><th scope="col">Per match</th><th scope="col">${esc(o)}</th>${st.from === 'league' ? '<th scope="col">Rank (of 20)</th>' : ''}</tr></thead><tbody>${styleRows}</tbody></table></div>
<p class="fine">${st.from === 'league' ? `Against every Premier League club this season (${plural(st.matches, 'match')}): 1st is the most, except xG against and pressing, where 1st is the best.` : `From their last ${plural(st.matches, 'match')}.`}</p></div>` : '';

  // the five most dangerous players
  const P = S.performers;
  const cards = (P?.list || []).map((p, i) => {
    const nums = P.from === 'pro'
      ? [['Goals', p.g], ['Assists', p.a], ['xG', p.xg.toFixed(1)], ['xA', p.xa.toFixed(1)], ['Shots', p.sh], ['Key passes', p.kp]]
      : [['Goals', p.g], ['Assists', p.a], ['xG', p.xg.toFixed(1)], ['xA', p.xa.toFixed(1)], ['Shots', p.sh], ['On target', p.sot]];
    const best = (p.best || []).map((b) => `<li>Top ${Math.max(1, 100 - b.q)}% of Premier League ${esc(POS_PLURAL[p.pos] || 'players')} for ${esc(lowerFirst(b.label))} (${esc(fmt(b.k, b.v))}${measure(b.k)[4] ? ' per 90' : ''})</li>`).join('');
    return `<li class="sc-p"><div class="sc-ph">${face({ name: p.name }, { size: 'md', team: 'opp' })}<div><span class="sc-rank">${i + 1}</span><b>${esc(p.name)}</b><small>${esc(POSN[p.pos] || p.pos || '')} · ${p.mins} min${P.from === 'games' ? ` in ${plural(p.apps, 'match')}` : ''}${p.small ? ' (small sample)' : ''}</small>${p.out ? `<span class="sc-out">${esc(p.out)}</span>` : ''}</div></div>
<dl class="sc-nums">${nums.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>${best ? `<ul class="sc-best">${best}</ul>` : ''}</li>`;
  }).join('');
  const perfNote = P?.from === 'pro' ? `Premier League season, Opta numbers via Fantasy Premier League (to gameweek ${esc(P.gw)}). Ranked by goals, assists, xG and xA per 90 minutes.` : `What they did in their last ${plural(P?.matches || 0, 'match')} (from ESPN). Ranked by goals, assists and chances.`;

  return `<section class="fz-card fz-scout" id="scout" aria-labelledby="sc-h">
<span class="kicker">Next match preview · ${esc(compName(S.comp))} · ${esc(when(S.kickoff))}</span>
<h2 class="fz-title" id="sc-h">${S.home === 'H' ? `Liverpool v ${esc(o)}` : `${esc(o)} v Liverpool`}: know the opposition</h2>
${f.games.length ? `<div class="sc-form"><h3 class="h3">Form: last ${f.games.length}</h3><p class="sc-lede">${esc(formWords)}</p>
<ol class="sc-results">${formRow}</ol>
${trendSvg(games, { us: o })}${scorers}</div>` : ''}
${styleBlock}
${cards ? `<div class="sc-players"><h3 class="h3">Their top five</h3><ol class="sc-list">${cards}</ol><p class="fine">${perfNote}</p></div>` : ''}
<p class="sc-links"><a class="btn" href="/fans/lineup/">Pick your XI →</a>${S.previewSlug ? ` <a class="btn btn-ghost" href="/stats/${esc(S.previewSlug)}/">Full match preview →</a>` : ''}</p>
</section>`;
}
