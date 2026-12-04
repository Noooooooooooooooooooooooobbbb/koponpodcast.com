// What Liverpool fans and the media are talking about today, gathered for the nightly article.
//   news     — the site's own news feeds (last 24 hours) and today's top stories
//   reddit   — top posts of the day on r/LiverpoolFC (needs free Reddit app keys: REDDIT_CLIENT_ID / REDDIT_CLIENT_SECRET;
//              without them Reddit's public feed is tried, which Reddit often refuses for servers)
//   bluesky  — the most-liked Liverpool posts of the last day (free, no key)
//   youtube  — the most-watched Liverpool videos of the last two days (YOUTUBE_API_KEY for a proper search;
//              without it, the latest videos and view counts from the channels in site.config.mjs)
// Each source is optional: one failing never stops the others.
import { fetchAllNews, newsOptions } from './news.mjs';

const UA = 'web:koponpodcast.com:2.0 (Liverpool FC podcast site; contact via koponpodcast.com)';
const DAY = 86400000;
// Liverpool posts and videos only (a search for "Liverpool FC" also finds other clubs' highlights)
export const isLiverpool = (text) => /liverpool|\blfc\b|anfield|\bkop\b|ynwa|iraola/i.test(String(text || ''));
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

async function getJson(fetchImpl, url, init = {}) {
  const r = await fetchImpl(url, { ...init, headers: { 'User-Agent': UA, Accept: 'application/json', ...(init.headers || {}) }, signal: AbortSignal.timeout(init.timeoutMs || 9000) });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return r.json();
}

// ---- Reddit ---------------------------------------------------------------------------------------
export function redditPosts(j, now = Date.now()) {
  return (j?.data?.children || []).map((c) => c.data).filter((d) => d && !d.stickied && !d.over_18 && now - d.created_utc * 1000 < 1.5 * DAY).map((d) => ({
    title: clip(d.title, 300), score: d.score || 0, comments: d.num_comments || 0, author: d.author ? `u/${d.author}` : '', flair: d.link_flair_text || '',
    url: `https://www.reddit.com${d.permalink}`, link: d.is_self ? '' : d.url_overridden_by_dest || d.url || '', text: clip(d.selftext, 500), created: new Date(d.created_utc * 1000).toISOString(),
  })).sort((a, b) => b.score - a.score).slice(0, 15);
}
async function reddit(fetchImpl, env, now) {
  const sub = 'LiverpoolFC';
  if (env.REDDIT_CLIENT_ID && env.REDDIT_CLIENT_SECRET) {
    const tok = await getJson(fetchImpl, 'https://www.reddit.com/api/v1/access_token', {
      method: 'POST', body: 'grant_type=client_credentials',
      headers: { Authorization: `Basic ${Buffer.from(`${env.REDDIT_CLIENT_ID}:${env.REDDIT_CLIENT_SECRET}`).toString('base64')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    });
    if (!tok?.access_token) throw new Error('Reddit refused the app keys');
    return { via: 'Reddit API', posts: redditPosts(await getJson(fetchImpl, `https://oauth.reddit.com/r/${sub}/top?t=day&limit=40&raw_json=1`, { headers: { Authorization: `Bearer ${tok.access_token}` } }), now) };
  }
  return { via: 'public feed', posts: redditPosts(await getJson(fetchImpl, `https://www.reddit.com/r/${sub}/top.json?t=day&limit=40&raw_json=1`), now) };
}

// ---- Bluesky -------------------------------------------------------------------------------------
export function blueskyPosts(lists, now = Date.now()) {
  const seen = new Set(), out = [];
  for (const p of lists.flat()) {
    if (!p?.uri || seen.has(p.uri)) continue;
    seen.add(p.uri);
    const text = p.record?.text || '';
    const when = Date.parse(p.record?.createdAt || p.indexedAt || '');
    if (!text || !(now - when < 1.5 * DAY)) continue;
    if (!isLiverpool(text)) continue;
    if (p.labels?.some((l) => /porn|sexual|nudity|graphic/i.test(l.val))) continue;
    const rkey = String(p.uri).split('/').pop();
    out.push({ author: `@${p.author?.handle}`, name: p.author?.displayName || '', text: clip(text, 400), likes: p.likeCount || 0, reposts: p.repostCount || 0, replies: p.replyCount || 0, url: `https://bsky.app/profile/${p.author?.handle}/post/${rkey}`, created: new Date(when).toISOString() });
  }
  return out.sort((a, b) => (b.likes + 2 * b.reposts) - (a.likes + 2 * a.reposts)).slice(0, 15);
}
async function bluesky(fetchImpl, now) {
  const since = new Date(now - DAY).toISOString();
  const lists = await Promise.all(['Liverpool FC', 'LFC', 'Anfield', 'Iraola'].map((q) =>
    getJson(fetchImpl, `https://api.bsky.app/xrpc/app.bsky.feed.searchPosts?q=${encodeURIComponent(q)}&sort=top&since=${encodeURIComponent(since)}&limit=40`).then((j) => j.posts || []).catch(() => [])));
  return { via: 'Bluesky search', posts: blueskyPosts(lists, now) };
}

// ---- YouTube ---------------------------------------------------------------------------------------
export function youtubeFromFeed(xml, channel, now = Date.now()) {
  const out = [];
  for (const e of String(xml).split('<entry>').slice(1)) {
    const g = (re) => (e.match(re) || [])[1] || '';
    const id = g(/<yt:videoId>([^<]+)</), title = g(/<title>([^<]*)</), when = Date.parse(g(/<published>([^<]+)</));
    const views = +g(/<media:statistics views="(\d+)"/) || 0;
    if (!id || !(now - when < 2 * DAY)) continue;
    out.push({ title: clip(title.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'), 200), channel, views, url: `https://www.youtube.com/watch?v=${id}`, created: new Date(when).toISOString() });
  }
  return out;
}
async function youtube(fetchImpl, env, channels, now) {
  if (env.YOUTUBE_API_KEY) {
    const after = new Date(now - 2 * DAY).toISOString();
    const s = await getJson(fetchImpl, `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&order=viewCount&maxResults=30&relevanceLanguage=en&publishedAfter=${encodeURIComponent(after)}&q=${encodeURIComponent('Liverpool FC')}&key=${encodeURIComponent(env.YOUTUBE_API_KEY)}`);
    const ids = (s.items || []).map((i) => i.id?.videoId).filter(Boolean);
    const v = ids.length ? await getJson(fetchImpl, `https://www.googleapis.com/youtube/v3/videos?part=statistics,snippet&id=${ids.join(',')}&key=${encodeURIComponent(env.YOUTUBE_API_KEY)}`) : { items: [] };
    return { via: 'YouTube search', videos: (v.items || []).map((i) => ({ title: clip(i.snippet?.title, 200), channel: i.snippet?.channelTitle || '', views: +i.statistics?.viewCount || 0, url: `https://www.youtube.com/watch?v=${i.id}`, created: i.snippet?.publishedAt || '' })).filter((v) => isLiverpool(`${v.title} ${v.channel}`)).sort((a, b) => b.views - a.views).slice(0, 15) };
  }
  const lists = await Promise.all(channels.map((c) => fetchImpl(`https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(c.id)}`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(9000) })
    .then((r) => (r.ok ? r.text() : '')).then((x) => youtubeFromFeed(x, c.name, now)).catch(() => [])));
  return { via: 'channel feeds', videos: lists.flat().sort((a, b) => b.views - a.views).slice(0, 15) };
}

/** Everything, with how each source got on */
export async function gatherTrends({ fetchImpl = globalThis.fetch, env = {}, config, now = Date.now() } = {}) {
  const sources = {};
  const run = async (name, fn) => {
    try { const r = await fn(); sources[name] = { ok: true, via: r.via || '', count: (r.posts || r.videos || r.items || []).length }; return r; } catch (err) { sources[name] = { ok: false, error: String(err.message || err).slice(0, 120) }; return null; }
  };
  const [news, red, bsky, yt] = await Promise.all([
    run('news', async () => {
      const n = await fetchAllNews(config.news.sources, newsOptions(config, { fetch: fetchImpl, now: new Date(now).toISOString() }));
      const items = (n.items || []).filter((i) => i.date && now - Date.parse(i.date) < DAY).slice(0, 40).map((i) => ({ title: i.title, source: i.source, url: i.url, date: i.date }));
      return { via: `${(n.sources || []).filter((s) => s.count > 0).length} feeds`, items, top: (n.top || []).map((t) => ({ title: t.headline || t.title || '', summary: clip(t.summary, 400), url: t.url, source: t.source, date: t.date, coveredBy: (t.sources || []).map((s) => ({ name: s.name, url: s.url })) })) };
    }),
    run('reddit', () => reddit(fetchImpl, env, now)),
    run('bluesky', () => bluesky(fetchImpl, now)),
    run('youtube', () => youtube(fetchImpl, env, config.trends?.youtubeChannels || [], now)),
  ]);
  return {
    generated: new Date(now).toISOString(), sources,
    news: { top: news?.top || [], items: news?.items || [] },
    reddit: red?.posts || [], bluesky: bsky?.posts || [], youtube: yt?.videos || [],
  };
}
