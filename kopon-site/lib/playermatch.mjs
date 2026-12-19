// One player's numbers in one Premier League match, from the Premier League's own match data
// (Opta's, about 275 figures per player), grouped for the live centre's player pop-up:
// attack, passing, defending, running with the ball, and goalkeeping for keepers.
// The Premier League doesn't publish running data (distance, sprints, speed), so "running"
// here means running with the ball: dribbles, carries into the final third and the box.

const SDP = 'https://sdp-prem-prod.premier-league-prod.pulselive.com/api/v1';
export const ID_RE = /^\d{1,10}$/;

// [label, value key, out of (key), what it means, show even when 0?]
const GROUPS = [
  ['attack', 'Attack', [
    ['Goals', 'goals', null, 'Goals scored', true],
    ['Shots on target', 'ontargetScoringAtt', 'totalScoringAtt', 'Shots on target, out of all his shots', true],
    ['Shots in the box', 'attemptsIbox', null, 'Shots from inside the penalty area', true],
    ['Big chances missed', 'bigChanceMissed', null, 'Chances a player would be expected to score, missed', true],
    ['Touches in their box', 'touchesInOppBox', null, "Touches in the opposition's penalty area", true],
    ['Hit the woodwork', 'hitWoodwork', null, 'Shots that hit the post or bar', false],
    ['Penalties won', 'penaltyWon', null, 'Penalties won', false],
    ['Offsides', 'totalOffside', null, 'Times caught offside', false],
  ]],
  ['passing', 'Passing and creating', [
    ['Passes completed', 'accuratePass', 'totalPass', 'Passes completed, out of all his passes', true],
    ['Key passes', 'totalAttAssist', null, 'Passes that led to a shot', true],
    ['Assists', 'goalAssist', null, 'Passes that led to a goal', true],
    ['Expected assists (xA)', 'expectedAssists', null, "Opta's measure of how likely his passes were to become assists", true],
    ['Big chances created', 'bigChanceCreated', null, 'Passes that set up a big chance', true],
    ['Final-third passes completed', 'successfulFinalThirdPasses', 'totalFinalThirdPasses', "Passes completed into or within the attacking third", true],
    ['Crosses completed', 'accurateCross', 'totalCross', 'Crosses that found a teammate, out of all his crosses', false],
    ['Long balls completed', 'accurateLongBalls', 'totalLongBalls', 'Long passes completed, out of all his long passes', false],
    ['Through balls completed', 'accurateThroughBall', 'totalThroughBall', 'Passes played through the defence', false],
    ['Corners taken', 'cornerTaken', null, 'Corners taken', false],
  ]],
  ['defence', 'Defending', [
    ['Tackles won', 'wonTackle', 'totalTackle', 'Tackles won, out of all his tackles', true],
    ['Interceptions', 'interception', null, 'Passes cut out', true],
    ['Clearances', 'totalClearance', null, 'Clearances', true],
    ['Ball recoveries', 'ballRecovery', null, 'Loose balls won back', true],
    ['Duels won', 'duelWon', ['duelWon', 'duelLost'], 'Ground and aerial duels won, out of all his duels', true],
    ['Aerial duels won', 'aerialWon', ['aerialWon', 'aerialLost'], 'Headers won, out of all his aerial duels', true],
    ['Blocks', 'outfielderBlock', null, 'Shots blocked', false],
    ['Ball won in attacking third', 'possWonAtt3rd', null, 'Times he won the ball back high up the pitch', false],
    ['Dribbled past', 'challengeLost', null, 'Times an opponent dribbled past him', false],
    ['Fouls', 'fouls', null, 'Fouls committed', true],
    ['Errors leading to a shot', 'errorLeadToShot', null, 'Mistakes that gave the opponents a shot', false],
  ]],
  ['running', 'Running with the ball', [
    ['Touches', 'touches', null, 'Every time he touched the ball', true],
    ['Dribbles completed', 'wonContest', 'totalContest', 'Take-ons that beat an opponent, out of all his take-ons', true],
    ['Into the final third', 'finalThirdEntries', null, 'Times he moved the ball into the attacking third', true],
    ['Into the box', 'penAreaEntries', null, 'Times he moved the ball into the penalty area', true],
    ['Fouls won', 'wasFouled', null, 'Times he was fouled', true],
    ['Dispossessed', 'dispossessed', null, 'Times he was tackled and lost the ball', true],
    ['Possession lost', 'possLostAll', null, 'Times he gave the ball away, by any means', true],
  ]],
  ['keeping', 'Goalkeeping', [
    ['Saves', 'saves', null, 'Saves', true],
    ['Goals conceded', 'goalsConceded', null, 'Goals conceded while he was on the pitch', true],
    ['xG on target faced', 'expectedGoalsOnTargetConceded', null, "Opta's measure of how likely the shots on target he faced were to go in", true],
    ['Crosses claimed', 'goodHighClaim', null, 'Crosses caught or punched clear', true],
    ['Punches', 'punches', null, 'Punches', false],
    ['Sweeping clearances', 'accurateKeeperSweeper', 'totalKeeperSweeper', 'Times he came off his line to clear', false],
    ['Goal kicks completed', 'accurateGoalKicks', 'goalKicks', 'Goal kicks that found a teammate', false],
  ]],
];

const num = (v) => (v == null || v === '' || !Number.isFinite(+v) ? null : +v);

/** The Premier League's stats for one player → { mins, keeper, groups: [{ key, title, items: [{ label, v, of, pct, hint, dp }] }] } */
export function groupStats(stats, { position = '' } = {}) {
  const s = stats || {};
  const keeper = /goal/i.test(position) || (num(s.saves) || 0) > 0 || (num(s.goodHighClaim) || 0) > 0;
  const groups = [];
  for (const [key, title, items] of GROUPS) {
    if (key === 'keeping' && !keeper) continue;
    const out = [];
    for (const [label, k, of, hint, always] of items) {
      const v = num(s[k]);
      if (v == null) continue;
      const total = Array.isArray(of) ? of.reduce((a, x) => a + (num(s[x]) || 0), 0) : of ? num(s[of]) : null;
      if (!always && !v && !total) continue;
      const dp = k === 'expectedAssists' || k === 'expectedGoalsOnTargetConceded' ? 2 : 0;
      out.push({ label, v: dp ? Math.round(v * 100) / 100 : v, ...(total != null ? { of: total, pct: total ? Math.round((100 * v) / total) : null } : {}), hint, dp });
    }
    if (out.length) groups.push({ key, title, items: out });
  }
  // keepers first see their goalkeeping
  if (keeper) groups.sort((a, b) => (a.key === 'keeping' ? -1 : b.key === 'keeping' ? 1 : 0));
  return { mins: num(s.minsPlayed), keeper, groups };
}

/** Fetch and group one player's match stats (m: the match's Opta number, p: the player's Opta code) */
export async function playerMatch({ fetchImpl = globalThis.fetch, m, p, signal = null }) {
  if (!ID_RE.test(String(m)) || !ID_RE.test(String(p))) return { error: 'bad request', status: 400 };
  const r = await fetchImpl(`${SDP}/matches/${m}/players/${p}/stats`, { headers: { accept: 'application/json' }, signal });
  if (r.status === 400 || r.status === 404) return { error: 'no stats for this player yet', status: 404 };
  if (!r.ok) throw new Error(`Premier League data: HTTP ${r.status}`);
  const j = await r.json();
  const meta = j?.playerMetadata || {};
  return { ...groupStats(j?.stats, { position: meta.position || meta.positionInfo || '' }), player: meta.name?.display || meta.knownName || meta.name || '' };
}
