// Match graphics, drawn as SVG: a shot map, a chance-quality (xG) race and a momentum chart.
// Shared by the live match centre (in the browser) and the match pages (at build time).
// `m` is { home: {short, name, abbr}, away: {...} }; `ours` is Liverpool's side ('home'/'away'),
// which is always drawn in red, whoever is at home.
import { esc } from './fans-ui.js';

const OUTCOME = { goal: 'Goal', saved: 'Saved', missed: 'Missed', blocked: 'Blocked', post: 'Hit the woodwork' };
const nm = (m, side) => m?.[side]?.short || m?.[side]?.name || (side === 'home' ? 'Home' : 'Away');
const abbr = (m, side) => m?.[side]?.abbr || nm(m, side).slice(0, 3).toUpperCase();
const cls = (side, ours) => (side === ours ? 'mg-us' : 'mg-them');
const r1 = (v) => Math.round(v * 10) / 10;
const fmtXg = (v) => (Math.round(v * 100) / 100).toFixed(2);

// Where a shot goes on a 105 × 68 pitch: home attack the right-hand goal, away the left
export function shotPoint(s) {
  if (s.x == null || s.y == null) return null;
  return s.side === 'home' ? [r1((s.x / 100) * 105), r1(((100 - s.y) / 100) * 68)] : [r1(((100 - s.x) / 100) * 105), r1((s.y / 100) * 68)];
}
const shotLabel = (s, m) => `${s.min} ${s.player || nm(m, s.side)} (${nm(m, s.side)}): ${OUTCOME[s.o] || s.o}${s.pen ? ', penalty' : s.head ? ', header' : ''}. Chance quality ${fmtXg(s.xg)}${s.assist ? `. Set up by ${s.assist}` : ''}`;

const PITCH = `<rect class="mg-grass" x="0" y="0" width="105" height="68" rx="1"/>
<g class="mg-lines" fill="none"><rect x="0.3" y="0.3" width="104.4" height="67.4"/><line x1="52.5" y1="0.3" x2="52.5" y2="67.7"/><circle cx="52.5" cy="34" r="9.15"/>
<rect x="0.3" y="13.85" width="16.5" height="40.3"/><rect x="0.3" y="24.85" width="5.5" height="18.3"/><rect x="88.2" y="13.85" width="16.5" height="40.3"/><rect x="99.2" y="24.85" width="5.5" height="18.3"/>
<path d="M16.8 26.7a9.15 9.15 0 0 1 0 14.6M88.2 26.7a9.15 9.15 0 0 0 0 14.6"/></g>
<g class="mg-goal"><rect x="-1.4" y="30.34" width="1.4" height="7.32"/><rect x="105" y="30.34" width="1.4" height="7.32"/></g>`;

/** The shot map: every shot where it was taken, sized by chance quality */
export function shotMapSvg(m, shots, { ours = 'home' } = {}) {
  const placed = (shots || []).map((s) => [s, shotPoint(s)]).filter(([, p]) => p);
  // goals on top, so they're never hidden under a miss
  placed.sort(([a], [b]) => (a.o === 'goal') - (b.o === 'goal'));
  const marks = placed.map(([s, [x, y]]) => {
    const r = r1(0.9 + Math.sqrt(s.xg) * 3.2);
    const c = `mg-shot ${cls(s.side, ours)} mg-${s.o}`;
    const t = `<title>${esc(shotLabel(s, m))}</title>`;
    // tap or press Enter on a shot for who took it and when (shot-tip.js)
    const d = `data-shot="${esc(JSON.stringify({ who: s.player || nm(m, s.side), team: s.player ? nm(m, s.side) : '', min: s.min || '', what: `${OUTCOME[s.o] || s.o}${s.pen ? ' (penalty)' : s.head ? ' (header)' : ''}`, xg: fmtXg(s.xg), by: s.assist || '' }))}" tabindex="0" role="button"`;
    const hit = `<circle class="mg-hit" cx="${x}" cy="${y}" r="${r1(Math.max(r + 0.6, 2.8))}"/>`;
    if (s.o === 'goal') return `<g class="${c}" ${d}>${t}<circle cx="${x}" cy="${y}" r="${r1(r + 0.6)}"/><circle class="mg-dot" cx="${x}" cy="${y}" r="0.7"/>${hit}</g>`;
    if (s.o === 'blocked') return `<g class="${c}" ${d}>${t}<circle cx="${x}" cy="${y}" r="${r}"/><path d="M${r1(x - r * 0.6)} ${r1(y - r * 0.6)}l${r1(r * 1.2)} ${r1(r * 1.2)}m0 ${r1(-r * 1.2)}l${r1(-r * 1.2)} ${r1(r * 1.2)}"/>${hit}</g>`;
    return `<g class="${c}" ${d}>${t}<circle cx="${x}" cy="${y}" r="${r}"/>${hit}</g>`;
  }).join('');
  const label = `Shot map: ${nm(m, 'home')} shooting right, ${nm(m, 'away')} shooting left. ${placed.length} shots shown.`;
  return `<figure class="mg mg-map"><svg viewBox="-2 -1 109 70" role="img" aria-label="${esc(label)}" preserveAspectRatio="xMidYMid meet">${PITCH}
<text class="mg-side" x="3" y="66">← ${esc(abbr(m, 'away'))}</text><text class="mg-side" x="102" y="66" text-anchor="end">${esc(abbr(m, 'home'))} →</text>${marks}</svg>
<figcaption class="mg-key"><span><i class="k-dot ${cls('home', ours)}"></i>${esc(nm(m, 'home'))}</span><span><i class="k-dot ${cls('away', ours)}"></i>${esc(nm(m, 'away'))}</span><span><i class="k-goal"></i>Goal</span><span><i class="k-on"></i>Saved</span><span><i class="k-off"></i>Missed</span><span><i class="k-blk"></i>Blocked</span><span class="muted">Bigger circle = better chance</span></figcaption></figure>`;
}

/** Running total of chance quality (xG) through the match, with the goals marked */
export function xgRaceSvg(m, shots, { ours = 'home', end = 90 } = {}) {
  const list = shots || [];
  const last = Math.max(end, ...list.map((s) => Math.ceil(s.n || 0)));
  const W = 360, H = 170, L = 30, R = 64, T = 10, B = 22;
  const tot = { home: 0, away: 0 };
  const pts = { home: [[0, 0]], away: [[0, 0]] }, goals = [];
  for (const s of list) {
    const before = tot[s.side];
    tot[s.side] += s.xg;
    pts[s.side].push([s.n, before], [s.n, tot[s.side]]);
    if (s.o === 'goal') goals.push([s, tot[s.side]]);
  }
  pts.home.push([last, tot.home]); pts.away.push([last, tot.away]);
  const top = Math.max(1, Math.ceil(Math.max(tot.home, tot.away) * 2) / 2);
  const X = (n) => r1(L + (Math.min(n, last) / last) * (W - L - R)), Y = (v) => r1(T + (1 - v / top) * (H - T - B));
  const grid = [];
  for (let v = 0; v <= top + 1e-9; v += top > 3 ? 1 : 0.5) grid.push(`<line class="mg-gl" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="mg-tick" x="${L - 5}" y="${Y(v) + 3}" text-anchor="end">${v % 1 ? v.toFixed(1) : v}</text>`);
  const ticks = [0, 45, 90, ...(last > 100 ? [105, 120] : [])].filter((t) => t <= last).map((t) => `<text class="mg-tick" x="${X(t)}" y="${H - 6}" text-anchor="middle">${t ? `${t}'` : 'KO'}</text>`).join('');
  const line = (side) => `<polyline class="mg-line ${cls(side, ours)}" points="${pts[side].map(([n, v]) => `${X(n)},${Y(v)}`).join(' ')}"/>`;
  const dots = goals.map(([s, v]) => `<g class="mg-gdot ${cls(s.side, ours)}" tabindex="0"><title>${esc(`${s.min} Goal: ${s.player || nm(m, s.side)} (${nm(m, s.side)}). ${nm(m, s.side)} chance quality so far: ${fmtXg(v)}`)}</title><circle cx="${X(s.n)}" cy="${Y(v)}" r="4.5"/></g>`).join('');
  // the two end labels never sit on top of each other
  let yh = Y(tot.home), ya = Y(tot.away);
  if (Math.abs(yh - ya) < 13) { const mid = (yh + ya) / 2, up = tot.home >= tot.away ? 'h' : 'a'; yh = up === 'h' ? mid - 6.5 : mid + 6.5; ya = up === 'a' ? mid - 6.5 : mid + 6.5; }
  const endLabel = (side, y) => `<text class="mg-end" x="${W - R + 6}" y="${r1(y + 4)}">${esc(abbr(m, side))} ${fmtXg(tot[side])}</text>`;
  const label = `Chance quality (xG) through the match: ${nm(m, 'home')} ${fmtXg(tot.home)}, ${nm(m, 'away')} ${fmtXg(tot.away)}.`;
  return `<figure class="mg mg-race"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${grid.join('')}<line class="mg-axis" x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}"/>${ticks}${line('away')}${line('home')}${dots}${endLabel('home', yh)}${endLabel('away', ya)}</svg>
<figcaption class="mg-key"><span><i class="k-line ${cls('home', ours)}"></i>${esc(nm(m, 'home'))}</span><span><i class="k-line ${cls('away', ours)}"></i>${esc(nm(m, 'away'))}</span><span><i class="k-gdot"></i>Goal</span></figcaption></figure>`;
}

/** Momentum: who was on top, five minutes at a time (home above the line, away below) */
export function momentumSvg(m, mo, { ours = 'home', goals = [] } = {}) {
  if (!mo?.buckets?.length) return '';
  const n = mo.buckets.length, step = mo.step || 5;
  const W = 360, H = 150, L = 8, R = 8, T = 18, B = 22, mid = T + (H - T - B) / 2, half = (H - T - B) / 2 - 2;
  const bw = (W - L - R) / n;
  const bars = mo.buckets.map(([h, a], i) => {
    const x = r1(L + i * bw + 1), w = r1(Math.max(1, bw - 2));
    const span = `${i * step}–${(i + 1) * step}'`;
    const hh = r1(h * half), ah = r1(a * half);
    return `<g class="mg-mo" tabindex="0"><title>${esc(`${span}: ${nm(m, 'home')} ${Math.round(h * 100)}, ${nm(m, 'away')} ${Math.round(a * 100)}`)}</title><rect class="mg-hit" x="${x}" y="${T}" width="${w}" height="${H - T - B}"/>${hh > 0 ? `<rect class="${cls('home', ours)}" x="${x}" y="${r1(mid - 1 - hh)}" width="${w}" height="${hh}" rx="1.5"/>` : ''}${ah > 0 ? `<rect class="${cls('away', ours)}" x="${x}" y="${r1(mid + 1)}" width="${w}" height="${ah}" rx="1.5"/>` : ''}</g>`;
  }).join('');
  const X = (min) => r1(L + (min / (n * step)) * (W - L - R));
  const ticks = [0, 45, 90, ...(n * step > 100 ? [105, 120] : [])].filter((t) => t <= n * step).map((t) => `<text class="mg-tick" x="${X(t)}" y="${H - 6}" text-anchor="middle">${t ? `${t}'` : 'KO'}</text>`).join('');
  const ht = n * step >= 50 ? `<line class="mg-ht" x1="${X(45)}" x2="${X(45)}" y1="${T}" y2="${H - B}"/>` : '';
  const g = goals.map((s) => { const y = s.side === 'home' ? T - 8 : H - B + 1; return `<g class="mg-goalmark ${cls(s.side, ours)}" tabindex="0"><title>${esc(`${s.min} Goal: ${s.player || nm(m, s.side)} (${nm(m, s.side)})`)}</title><circle cx="${X(Math.min(s.n, n * step - 0.5))}" cy="${y + 4}" r="3.6"/></g>`; }).join('');
  const label = `Momentum by five-minute spell: ${nm(m, 'home')} above the line, ${nm(m, 'away')} below.`;
  return `<figure class="mg mg-mom"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">${ht}<line class="mg-axis" x1="${L}" x2="${W - R}" y1="${mid}" y2="${mid}"/>${bars}${g}${ticks}</svg>
<figcaption class="mg-key"><span><i class="k-dot ${cls('home', ours)}"></i>${esc(nm(m, 'home'))} (above)</span><span><i class="k-dot ${cls('away', ours)}"></i>${esc(nm(m, 'away'))} (below)</span><span><i class="k-gdot"></i>Goal</span></figcaption></figure>`;
}

/** Every shot as a table (the same facts as the shot map, for anyone who can't see it) */
export function shotTable(m, shots) {
  if (!shots?.length) return '';
  return `<details class="mg-table"><summary>All ${shots.length} shots</summary><div class="table-wrap" data-allow-scroll><table class="players"><thead><tr><th scope="col">Min</th><th scope="col">Player</th><th scope="col">Team</th><th scope="col">What happened</th><th scope="col"><abbr title="Chance quality (expected goals)">xG</abbr></th></tr></thead><tbody>${shots.map((s) => `<tr${s.o === 'goal' ? ' class="us"' : ''}><td>${esc(s.min)}</td><th scope="row">${esc(s.player || '–')}${s.assist ? `<span class="muted"> (from ${esc(s.assist)})</span>` : ''}</th><td>${esc(nm(m, s.side))}</td><td>${esc(OUTCOME[s.o] || s.o)}${s.pen ? ' (penalty)' : s.head ? ' (header)' : ''}</td><td>${fmtXg(s.xg)}</td></tr>`).join('')}</tbody></table></div></details>`;
}

/** The three graphics together, with headings (h3) */
export function matchGraphics(m, { ours = 'home', shots = [], momentum = null } = {}) {
  if (!shots.length && !momentum) return '';
  const goals = shots.filter((s) => s.o === 'goal');
  return `<div class="mg-grid">
${shots.some((s) => s.x != null) ? `<div class="mg-cell mg-wide"><h3 class="h3">Shot map</h3>${shotMapSvg(m, shots, { ours })}</div>` : ''}
${shots.length ? `<div class="mg-cell"><h3 class="h3">Chance quality (xG)</h3>${xgRaceSvg(m, shots, { ours })}</div>` : ''}
${momentum ? `<div class="mg-cell"><h3 class="h3">Momentum</h3>${momentumSvg(m, momentum, { ours, goals })}</div>` : ''}
</div>${shotTable(m, shots)}
<p class="fine mg-note">Chance quality (xG) is Kop On's own estimate of how likely each shot was to go in, from where and how it was taken: 1.00 is a certain goal. Momentum counts shots (weighted by chance quality), corners and pressure near goal in each five-minute spell. Both are worked out from ESPN's match commentary.</p>`;
}
