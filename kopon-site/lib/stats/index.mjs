// Builds everything the Stats pages show. Each source is optional: if one
// fails, its section is left out and the rest of the site still builds.
import { fetchLiveTable, overlayTable } from '../live-table.mjs';
import { slugify } from '../text.mjs';
import * as E from './espn.mjs';
import { fdGet, fdTable, fdScorers, apiFootball, playerSeason, afInjuries } from './sources.mjs';
import { buildFans } from '../fans/build.mjs';

export { clubNorm, sameClub, findRow } from './clubs.mjs';
import { sameClub, findRow } from './clubs.mjs';
import { fetchFpl, fplOut } from './fpl.mjs';
import { buildPro } from './pro-build.mjs';
import { buildScout } from './scout.mjs';
import { plFixtureFor, addOptaCodes, usePlFormation, applyStartShape, optaBigChances, useOptaBig } from '../live.mjs';
import { readFileSync } from 'node:fs';
import { competition } from './teams.mjs';
import { liveSummary } from '../live.mjs';
import { matchTotals, shotList, momentum } from '../match.mjs';
import { playerLines, flappyRating } from './espn.mjs';
import { lineupFor, orderForFormation, surname } from '../fans/build.mjs';

const REPORT_V = 3; // bump when the match report's shape changes, so old ones are rebuilt

// A finished match, as its match page needs it (kept between builds: finished matches don't change)
export function matchReport(sum, ev, teamId) {
  const s = liveSummary(sum, ev);
  // the schedule says it's finished even if the match page has no status: trust the schedule
  if (s.state === 'pre' && ev.done && ev.hs != null && ev.as != null && !s.postponed) {
    s.state = 'post';
    if (s.home.score == null) { s.home.score = ev.home.id === s.home.id ? ev.hs : ev.as; s.away.score = ev.home.id === s.home.id ? ev.as : ev.hs; }
    s.shots = shotList(sum, s.home, s.away); s.momentum = momentum(sum, s.home, s.away);
  }
  if (s.state !== 'post' || s.postponed || s.home.score == null) return null;
  const ours = s.home.id === String(teamId) ? 'home' : s.away.id === String(teamId) ? 'away' : 'home';
  const opp = ours === 'home' ? s.away : s.home;
  const gf = s[ours].score, ga = opp.score;
  return {
    v: REPORT_V, id: s.id || String(ev.id), date: ev.date, comp: s.comp, venue: s.venue, detail: s.detail, pens: s.pens,
    home: s.home, away: s.away, ours, r: gf > ga ? 'W' : gf < ga ? 'L' : s.pens ? (s.pens[ours === 'home' ? 0 : 1] > s.pens[ours === 'home' ? 1 : 0] ? 'W' : 'L') : 'D',
    events: s.events, stats: s.stats, lineups: s.lineups, shots: s.shots, momentum: s.momentum, totals: matchTotals(s.shots || []),
    players: { home: teamPlayers(sum, s.home.id, s.home.score, s.away.score), away: teamPlayers(sum, s.away.id, s.away.score, s.home.score) },
    attendance: sum?.gameInfo?.attendance || null, referee: (sum?.gameInfo?.officials || []).find((o) => /referee/i.test(o.position?.displayName || o.position?.name || '') || o.order === 1)?.displayName || '',
  };
}

// Each player's numbers in one match, with Kop On's automatic rating (starters first)
function teamPlayers(sum, teamId, gf, ga) {
  const lines = playerLines(sum, teamId);
  if (!lines?.length) return null;
  return lines.map((x) => ({ ...x, rt: Math.round(flappyRating(x, +gf || 0, +ga || 0) * 10) / 10 }))
    .sort((a, b) => b.st - a.st || (a.st ? 0 : (a.on ?? 99) - (b.on ?? 99)));
}

// A team's line-up in their last finished match before `before` (kept between builds)
export async function lastLineup(espn, team, fixtures, before, cache = {}) {
  const e = (fixtures?.past || []).find((x) => x.done && Date.parse(x.date) < before);
  if (!e) return null;
  const key = `${e.id}:${team.id}`;
  if (key in cache) return cache[key] || null; // false: ESPN had no line-up for that match
  const sum = await E.summary(espn, e).catch(() => null);
  if (!sum) return null; // try again next build
  const lu = lineupFor(sum, team.id);
  if (!lu) { cache[key] = false; return null; }
  const home = e.home.id === String(team.id), opp = home ? e.away : e.home, gf = home ? e.hs : e.as, ga = home ? e.as : e.hs;
  const out = {
    formation: lu.formation || '',
    xi: orderForFormation(lu.xi, lu.formation || '4-3-3').map((p) => ({ name: p.name, short: surname(p.name), num: p.num, pos: p.pos })),
    subsOn: lu.subs.filter((p) => p.cameOn).map((p) => p.name),
    basedOn: { id: e.id, opp: opp.shortName || opp.name, date: e.date, comp: e.league, gs: [gf, ga], r: gf > ga ? 'W' : gf < ga ? 'L' : 'D', at: home ? 'H' : 'A' },
  };
  cache[key] = out;
  return out;
}

const tableKey = (league) => (/premier league/i.test(league) ? 'pl' : /champions league/i.test(league) ? 'ucl' : null);

export async function buildStats({ fetchImpl, env = {}, config, now = new Date(), cache = {}, log = () => {}, signal = null, ownPhotos = {} }) {
  const sc = config.stats || {};
  const espn = E.espnClient(fetchImpl, { signal });
  const sources = [];
  const note = (name, ok, detail = '') => sources.push({ name, ok, detail });
  const team = { id: String(sc.espnTeamId || '364'), name: sc.teamName || 'Liverpool' };
  const data = { updated: now.toISOString(), team, next: [], previews: [], results: [], season: null, seasonLeague: null, tables: {}, scorers: [], ranks: null, players: [], playersSource: null, sources, nextKickoff: null, inPlay: null, lastMatch: null, afUsage: null };

  // 0. Every club's colours (ESPN's), for the match stats; kept from earlier builds if ESPN is down
  data.colours = { ...(cache.colours || {}) };
  await Promise.all(['eng.1', 'uefa.champions', 'eng.2'].map(async (lg) => {
    try {
      const j = await espn.get(`https://site.api.espn.com/apis/site/v2/sports/soccer/${lg}/teams`);
      for (const x of j?.sports?.[0]?.leagues?.[0]?.teams || []) {
        const t = x.team || {}, hex = (v) => (/^[0-9a-f]{6}$/i.test(String(v || '')) ? `#${String(v).toLowerCase()}` : '');
        if (t.id && hex(t.color)) data.colours[String(t.id)] = { color: hex(t.color), alt: hex(t.alternateColor) };
      }
    } catch { /* the colours from before, or the defaults */ }
  }));
  cache.colours = data.colours;

  // 1. Liverpool's fixtures and results (everything else hangs off these)
  let mine;
  try {
    mine = await E.teamFixtures(espn, team.id, now);
    const t = mine.team;
    if (t) { team.logo = t.logos?.[0]?.href || t.logo || ''; team.name = t.displayName || team.name; }
    data.results = mine.past.slice(0, sc.resultsCount || 8).map((e) => {
      const home = e.home.id === team.id, gf = home ? e.hs : e.as, ga = home ? e.as : e.hs, opp = home ? e.away : e.home;
      return { id: e.id, date: e.date, comp: e.league, home, gf, ga, r: gf > ga ? 'W' : gf < ga ? 'L' : 'D', opp };
    });
    data.inPlay = mine.live?.[0]?.date || null; // a match still going (e.g. extra time) when this build ran
    data.lastMatch = mine.past?.[0]?.id || null; // the latest finished match this build has
    data.season = E.teamSeason(mine, team.id, now);
    data.seasonLeague = E.teamSeason(mine, team.id, now, mine.past.find((e) => /premier league/i.test(e.league))?.league || 'Premier League');
    note('ESPN fixtures & results', true);
  } catch (err) {
    note('ESPN fixtures & results', false, err.message);
    log(`  stats: ESPN fixtures unavailable (${err.message})`);
  }

  // 2. Tables: football-data.org if there's a key, ESPN otherwise
  const fdKey = env.FOOTBALL_DATA_KEY;
  for (const [key, code, slug, label] of [['pl', 'PL', 'eng.1', 'Premier League'], ['ucl', 'CL', 'uefa.champions', 'Champions League']]) {
    try {
      if (!fdKey) throw new Error('no key');
      const t = fdTable(await fdGet(fetchImpl, fdKey, `competitions/${code}/standings`));
      data.tables[key] = { name: label, rows: t.rows, matchday: t.matchday, source: 'football-data.org' };
    } catch (err) {
      try {
        data.tables[key] = { name: label, rows: await E.espnStandings(espn, slug), source: 'ESPN' };
        if (fdKey) note(`${label} table (football-data.org)`, false, `${err.message}; used ESPN instead`);
      } catch (err2) {
        note(`${label} table`, false, err2.message);
      }
    }
  }
  // the Premier League's own table, the most up to date (ESPN's and football-data.org's can lag a match)
  if (data.tables.pl) {
    try {
      const live = await fetchLiveTable(fetchImpl, { now: now.getTime() });
      const rows = overlayTable(data.tables.pl.rows, live);
      if (rows) { data.tables.pl = { ...data.tables.pl, rows, source: 'Premier League', played: live.played }; note('Premier League table (Premier League)', true); }
      else note('Premier League table (Premier League)', false, "clubs didn't line up; kept " + data.tables.pl.source);
    } catch (err) { note('Premier League table (Premier League)', false, `${err.message}; kept ${data.tables.pl.source}`); }
    data.tables.pl.played ??= data.tables.pl.rows.reduce((n, r) => n + (Number(r.P) || 0), 0);
  }
  if (data.tables.pl || data.tables.ucl) note('League tables', true, data.tables.pl?.source || data.tables.ucl?.source);
  if (fdKey) {
    try { data.scorers = fdScorers(await fdGet(fetchImpl, fdKey, 'competitions/PL/scorers?limit=10')); note('Top scorers (football-data.org)', true); } catch (err) { note('Top scorers (football-data.org)', false, err.message); }
  }

  // 3. League-wide team numbers and ranks (ESPN match stats; remembered between builds)
  cache.teamstats ||= {};
  try {
    cache.teamstats.pl ||= {};
    data.ranks = await E.leagueTeamStats(espn, 'eng.1', cache.teamstats.pl, { now });
    note('Premier League team stats (ESPN)', true, `${data.ranks.counted} of ${data.ranks.matches} matches`);
  } catch (err) {
    note('Premier League team stats (ESPN)', false, err.message);
  }
  let uclRanks = null;
  // 3b. The same for the Champions League, so the team page can compare with both competitions
  data.compare = null;
  try {
    cache.teamstats.ucl ||= {};
    const ucl = await E.leagueTeamStats(espn, 'uefa.champions', cache.teamstats.ucl, { now });
    uclRanks = ucl;
    data.compare = {
      pl: data.ranks ? competition(data.ranks, cache.teamstats.pl?.ev, { name: 'Premier League', short: 'PL' }) : null,
      ucl: competition(ucl, cache.teamstats.ucl.ev, { name: 'Champions League', short: 'UCL' }),
      us: String(team.id),
    };
    note('Champions League team stats (ESPN)', true, `${ucl.counted} of ${ucl.matches} matches`);
  } catch (err) {
    if (data.ranks) data.compare = { pl: competition(data.ranks, cache.teamstats.pl?.ev, { name: 'Premier League', short: 'PL' }), ucl: null, us: String(team.id) };
    note('Champions League team stats (ESPN)', false, err.message);
  }

  // 4. Player stats and injuries (API-Football, 100 requests a day on the free plan)
  const afKey = env.API_FOOTBALL_KEY;
  const af = afKey ? apiFootball(fetchImpl, afKey, cache, now, log, signal) : null;
  const afTeam = sc.apiFootballTeamId || 40;
  if (af) {
    try {
      const season = E.seasonOf(now);
      const first = await af.get('players', { team: afTeam, season, page: 1 }, 20);
      const pages = [first];
      const total = Math.min(4, first.paging?.total || 1);
      for (let p = 2; p <= total; p++) pages.push(await af.get('players', { team: afTeam, season, page: p }, 20));
      data.players = playerSeason(pages);
      note('Player stats (API-Football)', data.players.length > 0, data.players.length ? '' : 'no players returned');
    } catch (err) {
      note('Player stats (API-Football)', false, err.message);
    }
  }

  // 4b. No player stats from API-Football: work them out from ESPN's line-ups instead
  data.playersSource = data.players.length ? 'API-Football' : null;
  // (always worked out: the player pages use it for each competition and the shot maps)
  if (mine) {
    try {
      cache.players ||= {};
      const r = await E.espnPlayerSeason(espn, mine, team.id, now, cache.players);
      data.playerComps = r.comps;
      if (!data.players.length) { data.players = r.players; if (r.players.length) data.playersSource = 'ESPN'; }
      note('Player stats (ESPN line-ups)', r.players.length > 0, `${r.counted} of ${r.matches} matches`);
    } catch (err) {
      note('Player stats (ESPN line-ups)', false, err.message);
    }
  }

  // 4c. A page for each recent result: shot map, chance quality, momentum, stats and line-ups
  data.reports = [];
  if (mine) {
    if (cache.reports?.v !== REPORT_V) cache.reports = { v: REPORT_V, ev: {} };
    const R = cache.reports.ev;
    const recent = mine.past.slice(0, sc.resultsCount || 8);
    const keep = new Set(recent.map((e) => e.id));
    for (const id of Object.keys(R)) if (!keep.has(id)) delete R[id];
    const fresh = {};
    await Promise.all(recent.filter((e) => !R[e.id]).map(async (e) => {
      try {
        const rep = matchReport(await E.summary(espn, e), e, team.id);
        if (!rep) return;
        // ESPN keeps tidying a match for a while after full time: only remember it once it's a few hours old
        if (now.getTime() - Date.parse(e.date) > 6 * 3600000) R[e.id] = rep; else fresh[e.id] = rep;
      } catch { /* the page appears after a later build */ }
    }));
    const used = new Set();
    for (const e of recent) {
      const rep = R[e.id] || fresh[e.id];
      if (!rep) continue;
      const opp = rep.ours === 'home' ? rep.away : rep.home;
      let slug = `${String(e.date).slice(0, 10)}-${slugify(opp.short || opp.name)}`;
      while (used.has(slug)) slug += '-2';
      used.add(slug);
      data.reports.push({ ...rep, slug });
      const res = data.results.find((x) => x.id === e.id);
      if (res) res.report = slug;
    }
    // each Premier League match's Opta number and every player's Opta code (from the Premier League's
    // own data), so tapping a player opens his full match stats; looked up once per match
    let coded = 0;
    for (const rep of data.reports) {
      const keep = R[rep.id];
      // (plShape: the starting positions have been taken from the Premier League too)
      if ((rep.optaMatch && (rep.plShape || keep?.plShapeTried)) || (!rep.optaMatch && keep?.optaTried && keep?.plShapeTried) || !/premier league/i.test(rep.comp || '')) { if (rep.optaMatch) coded++; continue; }
      try {
        const fix = await plFixtureFor({ fetchImpl, ev: { id: rep.id, date: rep.date, league: rep.comp }, home: rep.home, away: rep.away, signal, now });
        const om = String(fix?.altIds?.opta || '').replace(/^g/, '');
        if (/^\d+$/.test(om)) {
          rep.optaMatch = om; addOptaCodes(rep.lineups, fix, { ...rep.home, ha: 'home' }, { ...rep.away, ha: 'away' }); coded++;
          // the starting positions from the Premier League (ESPN's, after the match, are the shape at the end)
          usePlFormation(rep.lineups, fix, { ...rep.home, ha: 'home' }, { ...rep.away, ha: 'away' });
          rep.plShape = true;
          if (keep) { keep.optaMatch = om; keep.lineups = rep.lineups; keep.plShape = true; }
        }
      } catch { /* tried; the pop-up still shows ESPN's numbers */ }
      if (keep) { keep.optaTried = true; keep.plShapeTried = true; }
    }
    // starting positions: recorded by the live centre before the first substitution (ESPN and the Premier League
    // only show the shape at the end of the match afterwards); a few older ones are written down by hand
    let manual = {};
    try { manual = JSON.parse(readFileSync(new URL('../../content/start-lineups.json', import.meta.url), 'utf8')); } catch { /* none */ }
    // Opta's big chances for Premier League matches (kept with the match once it's a day old)
    for (const rep of data.reports) {
      const keep = R[rep.id];
      let big = keep?.optaBig || null;
      if (!big && rep.optaMatch && !keep?.optaBigTried) { try { big = await optaBigChances(fetchImpl, rep.optaMatch, { signal }); } catch { /* Kop On's count stands */ } }
      if (keep && now.getTime() - Date.parse(rep.date) > 24 * 3600000) { keep.optaBigTried = true; if (big) keep.optaBig = big; }
      if (big) useOptaBig(rep, big);
    }
    let started = 0;
    for (const rep of data.reports) {
      const keep = R[rep.id];
      let shape = manual[rep.id] || keep?.start || null;
      // asked once per match (kept with the match), and again on each build in its first day
      if (!shape && !keep?.startTried && config.siteUrl && fetchImpl && now.getTime() - Date.parse(rep.date) < 120 * 86400000) {
        try {
          const r = await fetchImpl(`${String(config.siteUrl).replace(/\/+$/, '')}/api/live?start=${encodeURIComponent(rep.id)}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
          if (r.ok) { const j = await r.json(); if (String(j?.id) === String(rep.id) && j.home?.xi?.length === 11 && j.away?.xi?.length === 11) shape = j; }
        } catch { /* ESPN's and the Premier League's positions stand */ }
      }
      if (keep && now.getTime() - Date.parse(rep.date) > 24 * 3600000) { keep.startTried = true; if (shape && !manual[rep.id]) keep.start = shape; }
      if (shape) { applyStartShape(rep.lineups, shape); started++; }
    }
    if (recent.length) note('Match pages (ESPN)', data.reports.length > 0, `${data.reports.length} of ${recent.length} recent matches${coded ? `; full player stats for ${coded}` : ''}${started ? `; starting positions for ${started}` : ''}`);
  }

  // 5. The next five matches, each with a preview
  let nextOpp = null; // the next opponent, for the fan zone's scouting report (step 8)
  const opps = []; // every upcoming opponent, for a scouting report on each preview (step 8)
  if (mine) {
    let afFixtures = [];
    if (af) {
      try { afFixtures = (await af.get('fixtures', { team: afTeam, next: sc.nextCount || 5 }, 6)).response || []; } catch (err) { note('Fixture injuries (API-Football)', false, err.message); }
    }
    const upcoming = mine.upcoming.slice(0, sc.nextCount || 5);
    // only a confirmed kick-off time is used to time the matchday rebuilds
    data.nextKickoff = upcoming[0] && !upcoming[0].tbc ? upcoming[0].date : null;
    // team news for Premier League clubs: the Premier League's own Fantasy Premier League data
    const fp = await fetchFpl(fetchImpl, { cache, now, signal });
    if (fp.fpl) note('Team news (Fantasy Premier League)', true, `${fp.fpl.list.length} players injured, doubtful or suspended${fp.fresh ? '' : ` (from the last update: ${fp.error})`}`);
    else note('Team news (Fantasy Premier League)', false, `${fp.error}; used ESPN and API-Football instead`);
    data.fplNews = fp.fpl ? fp.fpl.t : null;
    const usedSlugs = new Set();
    for (const ev of upcoming) {
      const isHome = ev.home.id === team.id;
      const opp = isHome ? ev.away : ev.home;
      let slug = `${String(ev.date).slice(0, 10)}-${slugify(opp.shortName || opp.name)}`;
      while (usedSlugs.has(slug)) slug += '-2';
      usedSlugs.add(slug);
      const card = { id: ev.id, slug, date: ev.date, tbc: !!ev.tbc, comp: ev.league, venue: ev.venue, home: ev.home, away: ev.away, isHome, opp };
      data.next.push(card);
      try {
        const [oppFix, sum] = await Promise.all([E.teamFixtures(espn, opp.id, now).catch(() => ({ past: [], upcoming: [] })), E.summary(espn, ev).catch(() => ({}))]);
        const fixOf = { [team.id]: mine, [opp.id]: oppFix };
        if (ev === upcoming[0]) nextOpp = { ev, opp, oppFix, side: isHome ? 'away' : 'home' };
        opps.push({ ev, opp, oppFix, side: isHome ? 'away' : 'home' });
        const before = Date.parse(ev.date);
        const form = { home: E.formFrom(fixOf[ev.home.id], ev.home.id, before), away: E.formFrom(fixOf[ev.away.id], ev.away.id, before) };
        const h2h = E.headToHead(sum, ev.home.id);
        const out = { home: await E.unavailable(espn, ev.home, ev, sum), away: await E.unavailable(espn, ev.away, ev, sum) };
        // API-Football's injury list for this fixture (covers Europe too)
        const afFx = afFixtures.find((f) => Math.abs(Date.parse(f.fixture?.date) - before) < 36 * 3600000 && [f.teams?.home?.name, f.teams?.away?.name].some((n) => sameClub(n, opp.name) || sameClub(n, opp.shortName)));
        let usedAf = false;
        if (af && afFx) {
          try {
            const list = afInjuries(await af.get('injuries', { fixture: afFx.fixture.id }, 6));
            usedAf = true;
            for (const inj of list) {
              const side = sameClub(inj.team, team.name) ? (isHome ? 'home' : 'away') : (isHome ? 'away' : 'home');
              if (!out[side].some((o) => E.sameName(o.name, inj.name))) out[side].push({ name: inj.name, why: inj.why, detail: inj.detail });
              else { const o = out[side].find((x) => E.sameName(x.name, inj.name)); if (!o.detail) o.detail = inj.detail; }
            }
          } catch (err) { /* injuries are a bonus */ }
        }
        // FPL's list replaces the others for Premier League clubs (it's kept up to date by the Premier League;
        // ESPN's often isn't). In other competitions a ban from ESPN / API-Football still counts.
        const newsSrc = { home: [], away: [] };
        for (const side of ['home', 'away']) {
          const club = ev[side];
          const known = fp.fpl && fplOut(fp.fpl, club) ? await E.rosterNames(espn, club, ev).catch(() => []) : [];
          const list = fp.fpl ? fplOut(fp.fpl, club, { league: ev.league, known }) : null;
          if (!list) { newsSrc[side] = ['ESPN', ...(usedAf ? ['API-Football'] : [])]; continue; }
          const pl = /premier league/i.test(ev.league || '');
          const bans = pl ? [] : out[side].filter((o) => o.why === 'Suspended' && !list.some((x) => E.sameName(x.name, o.name)));
          out[side] = [...list, ...bans];
          newsSrc[side] = ['Fantasy Premier League', ...(bans.length ? ['ESPN'] : [])];
        }
        // each side's line-up last time out
        cache.lastxi ||= {};
        const lastXI = {};
        for (const side of ['home', 'away']) lastXI[side] = await lastLineup(espn, ev[side], fixOf[ev[side].id], before, cache.lastxi).catch(() => null);
        const tk = tableKey(ev.league);
        const table = tk && data.tables[tk] ? data.tables[tk].rows : [];
        const seasons = { home: E.teamSeason(fixOf[ev.home.id], ev.home.id, now), away: E.teamSeason(fixOf[ev.away.id], ev.away.id, now) };
        const ranks = tk === 'pl' ? data.ranks : null;
        const tableRows = { home: table.length ? findRow(table, ev.home) : null, away: table.length ? findRow(table, ev.away) : null };
        const points = E.talkingPoints({ ev, form, h2h, table, rows: tableRows, out, ranks });
        data.previews.push({ ...card, afInjuries: usedAf, newsSources: newsSrc, form, h2h, out, seasons, tableKey: tk, tableRows, points, lastXI, venue: sum.gameInfo?.venue?.fullName || ev.venue || '' });
      } catch (err) {
        data.previews.push({ ...card, error: err.message, form: { home: [], away: [] }, h2h: [], out: { home: [], away: [] }, seasons: null, points: [] });
      }
    }
    if (upcoming.length) note('Match previews', true, `${upcoming.length} matches`);
    // forget line-ups no coming match needs any more (keyed "<match id>:<team id>")
    const teamsNow = new Set(data.previews.flatMap((p) => [String(p.home.id), String(p.away.id)]));
    const lastIds = new Set(data.previews.flatMap((p) => ['home', 'away'].map((s) => p.lastXI?.[s]?.basedOn?.id)).filter(Boolean));
    for (const k of Object.keys(cache.lastxi || {})) { const [mid, tid] = k.split(':'); if (!teamsNow.has(tid) || (cache.lastxi[k] && !lastIds.has(mid))) delete cache.lastxi[k]; }
  }

  // 6. The fan zone: squad, faces, predicted line-ups and matches to rate
  data.fans = null;
  if (mine && config.fans?.enabled !== false) {
    try {
      data.fans = await buildFans({ espn, fetchImpl, data, mine, cache, config, now, log, ownPhotos });
      note('Fan zone (squad, line-ups, faces)', true, `${data.fans.squad.length} players, ${data.fans.rate.length} matches to rate${data.fans.lineup?.oppXI ? `, ${data.fans.lineup.opp.shortName} predicted XI` : ''}`);
    } catch (err) {
      note('Fan zone (squad, line-ups, faces)', false, err.message);
    }
  }

  // 7. The deep stats: every Premier League player and shot (Opta numbers via FPL, shots from ESPN)
  data.pro = null;
  if (data.ranks?.events?.length && cache.fplPro?.players?.length && Date.parse(cache.fplPro.t) > now.getTime() - 3 * 86400000) {
    try {
      data.pro = await buildPro({ espn, api: E.API, fetchImpl, fpl: cache.fplPro, events: data.ranks.events, team, cache, now });
      note('Deep stats (Opta via FPL, ESPN shots)', true, `${data.pro.players.length} players, ${data.pro.shotMatches} matches with shots, ${Math.round(data.pro.matchedShare * 100)}% of shots matched to players, roles from ${data.pro.roleMatches || 0} line-ups${data.pro.rolesError ? ` (line-ups not updated: ${data.pro.rolesError})` : ''}${data.pro.logsFailed ? `, ${data.pro.logsFailed} match logs missing` : ''}`);
    } catch (err) {
      note('Deep stats (Opta via FPL, ESPN shots)', false, err.message);
    }
  }

  // 8. A scouting report on every upcoming opponent: the next one for the fan zone, and each on its
  // match preview. Finished matches are remembered, so later builds fetch very little.
  data.scout = null; data.scouts = {};
  if (opps.length) {
    // each opponent remembers its own recent matches (a report prunes its memory to its last five)
    cache.scout = { by: cache.scout?.by || {} };
    const want = new Set(opps.map((o) => String(o.opp.id)));
    for (const id of Object.keys(cache.scout.by)) if (!want.has(id)) delete cache.scout.by[id];
    const done = await Promise.all(opps.map(async (o) => {
      try {
        const p0 = data.previews.find((p) => String(p.id) === String(o.ev.id));
        const mem = (cache.scout.by[String(o.opp.id)] ||= {});
        const S = await buildScout({ espn, ev: o.ev, opp: o.opp, oppFix: o.oppFix, ranks: data.ranks, uclRanks, pro: data.pro, out: p0?.out?.[o.side] || [], cache: mem, now });
        if (p0) S.previewSlug = p0.slug;
        data.scouts[String(o.ev.id)] = S;
        return S;
      } catch (err) { return { error: err.message, opp: o.opp }; }
    }));
    const first = done[0];
    if (nextOpp && first && !first.error) data.scout = first;
    const ok = done.filter((x) => !x.error);
    note('Opponent scouting reports', ok.length > 0, `${ok.map((x) => x.opp.short).join(', ')}${done.length > ok.length ? `; failed: ${done.filter((x) => x.error).map((x) => `${x.opp?.shortDisplayName || x.opp?.name || '?'} (${x.error})`).join(', ')}` : ''}`);
  }

  if (af) data.afUsage = af.usage();
  data.espnRequests = espn.stats.requests;
  return { data, cache };
}
