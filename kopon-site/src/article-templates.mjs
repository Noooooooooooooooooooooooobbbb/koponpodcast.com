// Kop On! articles: the article page, the list at /articles/, and the strip on the home and News pages
import { esc } from '../lib/text.mjs';
import { markdown } from '../lib/markdown.mjs';
import { articlePath, previewPath, readingMinutes } from '../lib/articles.mjs';
import { layout } from './templates.mjs';
import { face } from './assets/fans-ui.js';
import { formationSlots, pitchPos, PITCH_LINES } from './assets/fans-core.js';
import { tapData, tapContext } from './match-templates.mjs';

const fmtDate = (iso) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
export { shareLinks, shareBlock } from './share-templates.mjs';
import { shareBlock, SHARE_ICON } from './share-templates.mjs';

const shortDate = (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

// A predicted XI in an article, drawn on the same pitch as Pick your XI (faces, flags, shirt numbers,
// names), with each player tappable for his pop-up, and an invitation to pick your own.
const foldName = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
export function findInSquad(squad, name) {
  const n = foldName(name);
  if (!n) return null;
  const hits = (test) => squad.filter((p) => test(foldName(p.name), foldName(p.short)));
  for (const test of [(f) => f === n, (f, s) => s === n, (f) => f.endsWith(` ${n}`), (f) => f.startsWith(`${n} `), (f) => f.split(' ').includes(n)]) {
    const h = hits(test);
    if (h.length === 1) return h[0];
  }
  return null;
}

export function xiGraphic(ctx, team, text) {
  const F = ctx.stats?.fans, squad = F?.squad || [], club = ctx.stats?.team?.name || 'Liverpool';
  const slots = formationSlots(team.formation);
  const names = team.rows.flat();
  if (slots.length !== 11 || names.length !== 11) return '';
  const spots = names.map((nm, i) => {
    const p = findInSquad(squad, nm) || { name: nm };
    const short = p.short || nm;
    return `<li class="spot lv-tap" style="${pitchPos(slots[i])}" data-pl="${tapData({ name: p.name, num: p.num || '', opta: p.opta || '' }, { photo: p.photo || '', withMatch: false })}" tabindex="0" role="button" aria-label="${esc(slots[i].role)}: ${esc(p.name)}${p.num ? `, number ${esc(p.num)}` : ''}. Tap for his stats"><span class="spot-btn">${face(p, { size: 'lg' })}${p.flag ? `<img class="spot-flag" src="${esc(p.flag)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}${p.num ? `<span class="spot-num" aria-hidden="true">${esc(p.num)}</span>` : ''}<span class="spot-name" aria-hidden="true">${esc(short)}</span></span></li>`;
  }).join('');
  const L = F?.lineup, open = L && Date.parse(L.closes || L.kickoff) > (ctx.builtAt ? new Date(ctx.builtAt).getTime() : Date.now());
  const vs = L ? `${L.isHome ? 'v' : 'at'} ${L.opp.shortName}` : '';
  return `<figure class="art-xi">
<figcaption class="art-xi-head"><span class="kicker">Kop On!’s predicted XI</span><span class="art-xi-form">${esc(team.formation)}</span></figcaption>
<div class="pitch pitch-tap art-xi-pitch" aria-label="Kop On!’s predicted ${esc(club)} line-up (${esc(team.formation)}): tap a player for his stats" data-pl-ctx="${tapContext({ club, abbr: 'LIV', team: 'us', pl: null })}">${PITCH_LINES}<ol class="spots">${spots}</ol></div>
<p class="visually-hidden">${esc(text)}</p>
<div class="art-xi-cta"><p><strong>Would you pick the same side?</strong> ${open ? `Choose your own XI ${esc(vs)} and see how it compares with every other fan’s.` : 'Choose your own XI for the next match and see how it compares with every other fan’s.'}</p><a class="btn btn-primary" href="/fans/lineup/">Pick your XI${open ? ` ${esc(vs)}` : ''}</a></div>
</figure>`;
}

export function articlePage(ctx, a, { draft = false, more = [] } = {}) {
  const path = draft ? previewPath(a) : articlePath(a);
  const shareUrl = ctx.config.siteUrl + articlePath(a);
  const others = more.filter((x) => x.slug !== a.slug).slice(0, 3);
  const ser = a.series ? ctx.config.articles?.series?.[a.series] : null;
  const content = `
${draft ? `<div class="draft-banner" role="note"><div class="wrap"><strong>Draft: not published.</strong> Only people with this link can see it, and search engines are told to ignore it. It goes live at koponpodcast.com${esc(articlePath(a))} once approved.
<form id="art-publish" class="art-publish" data-file="${esc(a.file)}" data-preview="${esc(a.preview)}" hidden>
<label class="art-publish-pw">Editor password <input class="ed-input" type="password" autocomplete="current-password" required></label>
<button class="btn btn-primary" type="submit">Publish</button>
<p id="art-publish-status" class="art-publish-status" role="status" aria-live="polite"></p>
</form></div></div>` : ''}
<article class="wrap article" aria-labelledby="art-h">
<header class="page-head art-head">
<p class="crumbs"><a href="/home/">Home</a> / <a href="/articles/">Articles</a></p>
${ser ? `<p class="kicker art-series"><a href="/stats/#${esc(a.series)}">${esc(ser.name)}</a></p>` : ''}
<h1 class="page-title" id="art-h">${esc(a.title)}</h1>
<p class="lede">${esc(a.summary)}</p>
<p class="art-meta"><span>By ${esc(a.author || 'Kop On!')}</span> · <time datetime="${esc(a.date)}">${esc(fmtDate(a.date))}</time> · ${readingMinutes(a)} min read</p>
${draft ? '' : `<p class="share-top"><a class="share-jump" href="#share">${SHARE_ICON}<span>Share</span></a></p>`}
</header>
<div class="notes art-body">
${markdown(a.body, { xi: (team, text) => xiGraphic(ctx, team, text) })}
</div>
${draft ? '' : `<section id="share" class="art-share" aria-label="Share this article">${shareBlock(shareUrl, a.title)}</section>`}
<footer class="art-foot">
<h2 class="h3">Sources</h2>
<ul class="art-sources">${a.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a></li>`).join('')}</ul>
<p class="fine">${ser ? `Part of <a href="/stats/#${esc(a.series)}">${esc(ser.name)}</a>. ${esc(ser.blurb)} Spotted a mistake? Tell us in the comments on the latest episode.</p>` : `Written by Kop On! from the day's news and what Liverpool fans were talking about. Quotes from fans are credited to their public posts. Spotted a mistake? Tell us in the comments on the latest episode.</p>`}
</footer>
${others.length ? `<section class="block" aria-labelledby="more-h"><div class="section-head"><h2 id="more-h">More from Kop On!</h2></div>${articleCards(others)}</section>` : ''}
<p style="margin-top:32px"><a href="/articles/">← All articles</a></p>
</article>`;
  const url = ctx.config.siteUrl + path;
  const jsonLd = draft ? [] : [{
    '@context': 'https://schema.org', '@type': 'NewsArticle', headline: a.title, description: a.summary, datePublished: a.date, url, mainEntityOfPage: url,
    author: { '@type': 'Organization', '@id': `${ctx.config.siteUrl}/#org`, name: 'Kop On!' }, publisher: { '@id': `${ctx.config.siteUrl}/#org` },
    ...(a.image ? { image: a.image } : {}), about: { '@type': 'SportsTeam', name: 'Liverpool FC' },
  }];
  return layout(ctx, { path, active: '/news/', title: a.title, crumbTitle: a.title, description: a.summary, image: a.image || undefined, published: a.date, ogType: 'article', jsonLd, noindex: draft, publish: draft, author: (a.author || 'Kop On!').replace(/,.*$/, '') }, content);
}

export function articleCards(list) {
  return `<div class="rooms art-cards">${list.map((a) => `<article class="room"><a href="${articlePath(a)}"><h3>${esc(a.title)}</h3><p>${esc(a.summary)}</p><span class="go"><time datetime="${esc(a.date)}">${esc(shortDate(a.date))}</time> · ${readingMinutes(a)} min read →</span></a></article>`).join('')}</div>`;
}

export function articlesIndex(ctx, list) {
  const content = `
<div class="wrap page-head">
<p class="crumbs"><a href="/home/">Home</a> / Articles</p>
<h1 class="page-title">Kop On! articles</h1>
<p class="lede">Our take on the biggest Liverpool stories, written each evening from the day's news and what fans are talking about.</p>
</div>
<div class="wrap">${list.length ? articleCards(list) : '<p class="fine">The first article is on its way.</p>'}</div>`;
  return layout(ctx, { path: '/articles/', active: '/news/', title: 'Liverpool articles', description: 'Kop On! articles on the biggest Liverpool FC stories, written from the day\'s news and what fans are talking about.' }, content);
}

// The latest articles, for the home and News pages
export function articlesBand(list, { heading = 'Latest from Kop On!', n = 3 } = {}) {
  if (!list?.length) return '';
  return `<section class="wrap block art-band" aria-labelledby="art-band-h"><div class="section-head"><h2 id="art-band-h">${esc(heading)}</h2><a class="more" href="/articles/">All articles →</a></div>${articleCards(list.slice(0, n))}</section>`;
}
