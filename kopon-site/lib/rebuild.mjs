// Decides whether the scheduled checker should trigger a new Netlify build.
// `live` is the /site-status.json published with the current deploy (null if
// missing); `feed` describes the podcast feed as it is right now.
//
// Builds cost build minutes, so retries are throttled: a brand-new episode
// triggers straight away (checks in its first 45 minutes: at most 3), while
// everything else (edits, daily refresh, retrying after a failed build) only
// happens in the first 15 minutes of every 3rd hour. Worst case if builds
// keep failing: 8 a day, plus up to 3 extra on the day an episode comes out.
export function decideRebuild(live, feed, { now = new Date(), maxAgeHours = 24, match = null, table = null } = {}) {
  if (!feed || !feed.count) return { rebuild: false, reason: 'Feed returned no episodes; leaving the site alone' };
  const slot = now.getUTCHours() % 3 === 0 && now.getUTCMinutes() < 15;
  const gated = (reason) => (slot ? { rebuild: true, reason } : { rebuild: false, reason: `${reason} (waiting for the next 3-hourly slot)` });

  if (!live || !live.signature) return gated('No build status found on the live site');
  if (live.signature !== feed.signature) {
    if (live.latestGuid !== feed.latestGuid) {
      const age = feed.latestDate ? now.getTime() - Date.parse(feed.latestDate) : NaN;
      // Only for genuinely fresh episodes (not future-dated ones, which would loop)
      if (age >= 0 && age < 45 * 60000) return { rebuild: true, reason: `New episode: ${feed.latestTitle}` };
      return gated(`Feed has a newer episode than the site: ${feed.latestTitle}`);
    }
    return gated('Episode details changed in the feed');
  }
  if (Array.isArray(feed.shortsIds) && Array.isArray(live.shortsFeedIds) && feed.shortsIds.join() !== live.shortsFeedIds.join()) {
    return gated('New YouTube Shorts');
  }
  const builtAt = Date.parse(live.builtAt || '');
  // the match has just finished (the live centre says so) and the live site doesn't have it yet: rebuild straight
  // away for the first 45 minutes after the final whistle, then in the 3-hourly slots
  if (match?.state === 'post' && match.id && String(match.id) !== String(live.lastMatch || '')) {
    const fw = Date.parse(match.finalWhistle || '');
    const fresh = Number.isFinite(builtAt) && Number.isFinite(fw) ? builtAt < fw || now.getTime() - builtAt >= 15 * 60000 : true;
    if (fresh && (!Number.isFinite(fw) || now.getTime() - fw < 45 * 60000)) return { rebuild: true, reason: 'Match finished: adding it to the stats' };
    if (fresh) return gated('Match finished: adding it to the stats');
  }
  // Stats: refresh soon after a match ends (results, table, next preview), and
  // on the day before / day of a match (team news). `nextKickoff` is the first
  // upcoming match when the live site was built.
  // A match was still going when the site last built (extra time, penalties, a late kick-off):
  // build again 45 minutes later, for up to 4 hours after its kick-off
  const inPlay = Date.parse(live.inPlay || '');
  if (Number.isFinite(inPlay) && Number.isFinite(builtAt) && now.getTime() - builtAt >= 45 * 60000) {
    if (now.getTime() - inPlay < 4 * 3600000) return { rebuild: true, reason: 'Match was still going at the last build: updating the stats' };
    if (builtAt < inPlay + 4 * 3600000) return gated('Match was still going at the last build: updating the stats');
  }
  const ko = Date.parse(live.nextKickoff || '');
  if (Number.isFinite(ko) && Number.isFinite(builtAt)) {
    const sinceKo = now.getTime() - ko;
    if (builtAt < ko + 2 * 3600000 && sinceKo >= 2.25 * 3600000) {
      // first 45 minutes after the final whistle: straight away (3 checks at most), then throttled
      if (sinceKo < 3 * 3600000) return { rebuild: true, reason: 'Match finished: updating the stats' };
      return gated('Match finished: updating the stats');
    }
    if (sinceKo < 0 && -sinceKo < 26 * 3600000 && now.getTime() - builtAt > 6 * 3600000) return gated('Matchday: refreshing team news');
  }
  // Another Premier League match has finished (the Premier League's table has more games played than the
  // live site's): rebuild, so the table, club pages and previews catch up. Waits until no league match is
  // being played (unless that takes 3 hours), and at least 10 minutes after the last build (an hour if that
  // build couldn't get the Premier League's own table, so a lagging source can't cause a build every 15 minutes)
  const built = Number(live.plPlayed);
  if (table && Number.isFinite(table.played) && live.plPlayed != null && Number.isFinite(built) && table.played > built) {
    const since = Number.isFinite(builtAt) ? now.getTime() - builtAt : Infinity;
    const wait = live.plSource === 'Premier League' ? 10 * 60000 : 60 * 60000;
    if (since >= wait && (!table.live || since >= 3 * 3600000)) return { rebuild: true, reason: 'Premier League match finished: updating the table' };
  }
  // Slots are 3 h apart, so allow 3 h early to keep the refresh roughly every maxAgeHours
  if (maxAgeHours && (!Number.isFinite(builtAt) || now.getTime() - builtAt > Math.max(1, maxAgeHours - 3) * 3600000)) {
    return gated(`Daily refresh (last build ${live.builtAt || 'unknown'})`);
  }
  return { rebuild: false, reason: 'Site is up to date' };
}

// The whole scheduled check, with every outside dependency injectable for tests.
export async function runScheduledCheck({ feedUrl, siteUrl, hookUrl, fetchImpl = globalThis.fetch, parseFeed, shortsUrl = '', parseShorts = null, now = new Date(), maxAgeHours = 24, log = console.log, afterLive = null }) {
  if (!hookUrl) {
    log('BUILD_HOOK_URL is not set, so automatic rebuilds are off. See README: "Turn on automatic rebuilds".');
    // still tell search engines about the build that's live
    if (afterLive) {
      try {
        const res = await fetchImpl(`${siteUrl.replace(/\/+$/, '')}/site-status.json?t=${now.getTime()}`, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(10000) });
        if (res.ok) await afterLive(await res.json());
      } catch { /* next time */ }
    }
    return { rebuild: false, reason: 'No build hook configured' };
  }
  const get = async (url, as) => {
    const res = await fetchImpl(url, { headers: { 'User-Agent': 'KopOnRebuildCheck/2.0', 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
    return as === 'json' ? res.json() : res.text();
  };

  let feed;
  try {
    const { episodes, signature } = parseFeed(await get(feedUrl, 'text'));
    feed = { count: episodes.length, signature, latestGuid: episodes[0]?.guid, latestTitle: episodes[0]?.title, latestDate: episodes[0]?.date?.toISOString?.() };
  } catch (err) {
    log(`Could not read the podcast feed (${err.message}); will try again next time.`);
    return { rebuild: false, reason: 'Feed unavailable' };
  }

  // New YouTube Shorts (optional; ignored if YouTube can't be reached)
  if (shortsUrl && parseShorts) {
    try { feed.shortsIds = parseShorts(await get(shortsUrl, 'text')).map((s) => s.id); } catch (err) { log(`YouTube Shorts feed unavailable (${err.message})`); }
  }

  let live = null;
  try {
    const res = await fetchImpl(`${siteUrl.replace(/\/+$/, '')}/site-status.json?t=${now.getTime()}`, { headers: { 'Cache-Control': 'no-cache' }, signal: AbortSignal.timeout(10000) });
    if (res.status === 404) live = null; // site predates this system: build it
    else if (!res.ok) throw new Error(`HTTP ${res.status}`);
    else live = await res.json();
  } catch (err) {
    // Can't see the live site right now; don't guess (could loop builds)
    log(`Could not read site-status.json from ${siteUrl} (${err.message}); will try again next time.`);
    return { rebuild: false, reason: 'Live site status unavailable' };
  }

  // e.g. tell search engines about the pages in the build that's live (once per build)
  if (afterLive && live) { try { await afterLive(live); } catch (err) { log(`After-check step failed: ${err.message}`); } }

  // around a match (from kick-off to 5 hours after), ask the live centre whether it has finished
  let match = null;
  const ko = Date.parse(live?.nextKickoff || live?.inPlay || '');
  if (Number.isFinite(ko) && now.getTime() >= ko && now.getTime() - ko < 5 * 3600000) {
    try {
      const res = await fetchImpl(`${siteUrl.replace(/\/+$/, '')}/api/live`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      if (res.ok) { const m = await res.json(); match = { state: m.state, id: m.id, finalWhistle: m.finalWhistle }; }
    } catch (err) { log(`Live centre unavailable (${err.message})`); }
  }
  // the Premier League table as it stands (shared by the CDN, so this is cheap)
  let table = null;
  if (live?.plPlayed != null) {
    try {
      const res = await fetchImpl(`${siteUrl.replace(/\/+$/, '')}/api/table`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(10000) });
      if (res.ok) { const t = await res.json(); if (Number.isFinite(t.played)) table = { played: t.played, live: !!t.live }; }
    } catch (err) { log(`Live table unavailable (${err.message})`); }
  }
  const decision = decideRebuild(live, feed, { now, maxAgeHours, match, table });
  log(decision.reason);
  if (decision.rebuild) {
    try {
      const res = await fetchImpl(`${hookUrl}${hookUrl.includes('?') ? '&' : '?'}trigger_title=${encodeURIComponent(decision.reason.slice(0, 80))}`, { method: 'POST', signal: AbortSignal.timeout(10000) });
      log(res.ok ? 'Rebuild triggered.' : `Build hook returned HTTP ${res.status}`);
      decision.triggered = res.ok;
    } catch (err) {
      log(`Could not reach the build hook: ${err.message}`);
      decision.triggered = false;
    }
  }
  return decision;
}
