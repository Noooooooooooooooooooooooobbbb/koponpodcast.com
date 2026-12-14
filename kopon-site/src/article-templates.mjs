// Kop On! articles: the article page, the list at /articles/, and the strip on the home and News pages
import { esc } from '../lib/text.mjs';
import { markdown } from '../lib/markdown.mjs';
import { articlePath, previewPath, readingMinutes } from '../lib/articles.mjs';
import { layout } from './templates.mjs';

const fmtDate = (iso) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));
// Share buttons: the native share sheet on phones (share.js), plus plain links that work everywhere
const SHARE_ICON = '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" d="M12 3v12M7 8l5-5 5 5M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>';
export function shareLinks(url, title) {
  const u = encodeURIComponent(url), t = encodeURIComponent(title), both = encodeURIComponent(`${title} ${url}`);
  return [
    ['WhatsApp', `https://wa.me/?text=${both}`],
    ['X', `https://x.com/intent/tweet?text=${t}&url=${u}`],
    ['Facebook', `https://www.facebook.com/sharer/sharer.php?u=${u}`],
    ['Bluesky', `https://bsky.app/intent/compose?text=${both}`],
    ['Reddit', `https://www.reddit.com/submit?url=${u}&title=${t}`],
    ['Email', `mailto:?subject=${t}&body=${u}`],
  ];
}
export function shareBlock(url, title, { heading = 'Share this article' } = {}) {
  return `<div class="share" data-share data-url="${esc(url)}" data-title="${esc(title)}">
<p class="share-h">${esc(heading)}</p>
<div class="share-row"><button type="button" class="btn btn-primary share-btn" hidden>${SHARE_ICON}<span>Share</span></button>
<button type="button" class="btn share-copy" hidden>Copy link</button>
${shareLinks(url, title).map(([name, href]) => `<a class="share-link" href="${esc(href)}" rel="noopener noreferrer"${href.startsWith('mailto:') ? '' : ' target="_blank"'}>${name}</a>`).join('\n')}</div>
<p class="share-status" role="status" aria-live="polite"></p>
</div>`;
}

const shortDate = (iso) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T12:00:00Z`));

export function articlePage(ctx, a, { draft = false, more = [] } = {}) {
  const path = draft ? previewPath(a) : articlePath(a);
  const shareUrl = ctx.config.siteUrl + articlePath(a);
  const others = more.filter((x) => x.slug !== a.slug).slice(0, 3);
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
<h1 class="page-title" id="art-h">${esc(a.title)}</h1>
<p class="lede">${esc(a.summary)}</p>
<p class="art-meta"><span>By ${esc(a.author || 'Kop On!')}</span> · <time datetime="${esc(a.date)}">${esc(fmtDate(a.date))}</time> · ${readingMinutes(a)} min read</p>
${draft ? '' : `<p class="share-top"><a class="share-jump" href="#share">${SHARE_ICON}<span>Share</span></a></p>`}
</header>
<div class="notes art-body">
${markdown(a.body)}
</div>
${draft ? '' : `<section id="share" class="art-share" aria-label="Share this article">${shareBlock(shareUrl, a.title)}</section>`}
<footer class="art-foot">
<h2 class="h3">Sources</h2>
<ul class="art-sources">${a.sources.map((s) => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)}</a></li>`).join('')}</ul>
<p class="fine">Written by Kop On! from the day's news and what Liverpool fans were talking about. Quotes from fans are credited to their public posts. Spotted a mistake? Tell us in the comments on the latest episode.</p>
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
