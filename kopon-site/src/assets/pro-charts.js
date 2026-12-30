// The deep stats' drawings (SVG), shared by the build and the browser:
//   pizzaSvg     — a player's percentiles against everyone in his position, one slice per measure
//   radarSvg     — two players' percentiles overlaid
//   halfPitchSvg — a season's shots on half a pitch, sized by chance quality
//   matchBarsSvg — xG and xA match by match, with goals and assists marked
//   trendSvg     — a team's xG for and against, match by match
//   timeBarsSvg  — goals for and against in each 15 minutes
import { esc } from './fans-ui.js';
import { measure, valueOf, fmt, GROUP } from './pro-core.js';

const r1 = (v) => Math.round(v * 10) / 10;
const GCLS = { att: 'pz-att', cre: 'pz-cre', def: 'pz-def' };

/** The pizza: one slice per measure, as long as his percentile */
export function pizzaSvg(p, pct, keys, { label = '', top = null } = {}) {
  const N = keys.length, R = 150, R0 = 26, C = 0;
  const ang = (i) => (-Math.PI / 2) + (i * 2 * Math.PI) / N;
  const pt = (a, r) => [r1(C + Math.cos(a) * r), r1(C + Math.sin(a) * r)];
  const arc = (a0, a1, r0, r) => {
    const [x0, y0] = pt(a0, r0), [x1, y1] = pt(a0, r), [x2, y2] = pt(a1, r), [x3, y3] = pt(a1, r0);
    const big = a1 - a0 > Math.PI ? 1 : 0;
    return `M${x0} ${y0}L${x1} ${y1}A${r} ${r} 0 ${big} 1 ${x2} ${y2}L${x3} ${y3}A${r0} ${r0} 0 ${big} 0 ${x0} ${y0}Z`;
  };
  const gap = 0.025;
  let slices = '', labels = '';
  keys.forEach((k, i) => {
    const m = measure(k), q = pct[k];
    const a0 = ang(i) + gap, a1 = ang(i + 1) - gap, mid = (a0 + a1) / 2;
    const r = q == null ? R0 : R0 + ((R - R0) * Math.max(q, 2)) / 100;
    const v = valueOf(k, p);
    const title = `${m[1]}: ${fmt(k, v)}${m[4] ? ' per 90 minutes' : ''}. ${q == null ? 'No percentile' : `Better than ${q}% of ${label || 'players in his position'}`}.`;
    slices += `<g class="pz-slice ${GCLS[m[6]]}" tabindex="0"${top ? ` role="button" data-k="${k}" data-v="${v == null ? '' : v}"` : ''}><title>${esc(title)}</title><path class="pz-bg" d="${arc(a0, a1, R0, R)}"/><path class="pz-fill" d="${arc(a0, a1, R0, r)}"/>${q != null ? (() => { const [x, y] = pt(mid, Math.max(r - 13, R0 + 12)); return `<text class="pz-q" x="${x}" y="${y + 4}" text-anchor="middle">${q}</text>`; })() : ''}</g>`;
    // the measure's name and value outside the circle
    const [lx, ly] = pt(mid, R + 16);
    const cos = Math.cos(mid), anchor = Math.abs(cos) < 0.25 ? 'middle' : cos > 0 ? 'start' : 'end';
    const dy = Math.sin(mid) > 0.6 ? 10 : Math.sin(mid) < -0.6 ? -10 : 0;
    labels += `<text class="pz-label" x="${lx}" y="${r1(ly + dy)}" text-anchor="${anchor}"${top ? ` role="button" tabindex="0" data-k="${k}" data-v="${v == null ? '' : v}"` : ''}>${esc(m[2])}<tspan class="pz-val" x="${lx}" dy="14">${esc(fmt(k, v))}</tspan></text>`;
  });
  const rings = [25, 50, 75].map((q) => `<circle class="pz-ring" cx="0" cy="0" r="${r1(R0 + ((R - R0) * q) / 100)}"/>`).join('');
  const summary = keys.map((k) => `${measure(k)[1]} ${pct[k] ?? '–'}`).join(', ');
  return `<figure class="pz"${top ? ` data-top-group="${esc(top.group)}" data-top-pid="${esc(top.pid ?? '')}" data-top-side="${esc(top.side || '')}"` : ''}><svg viewBox="-290 -212 580 432" role="img" aria-label="${esc(`Percentiles against ${label}: ${summary}`)}">${rings}${slices}${labels}<circle class="pz-hole" cx="0" cy="0" r="${R0 - 2}"/></svg>
<figcaption class="mg-key">${['att', 'cre', 'def'].filter((g) => keys.some((k) => measure(k)?.[6] === g)).map((g) => `<span><i class="k-dot pz-${g}"></i>${GROUP[g]}</span>`).join('')}${top ? '<span class="muted">Tap a slice or a measure for the top three.</span>' : ''}<span class="muted">Slice length = percentile (the number in each slice). Values are per 90 minutes.</span></figcaption></figure>`;
}

/** Two players' percentiles on one radar */
export function radarSvg(keys, a, b, { nameA = 'A', nameB = 'B' } = {}) {
  const N = keys.length, R = 140;
  const ang = (i) => (-Math.PI / 2) + (i * 2 * Math.PI) / N;
  const pt = (i, q) => [r1(Math.cos(ang(i)) * (R * Math.max(0, q ?? 0)) / 100), r1(Math.sin(ang(i)) * (R * Math.max(0, q ?? 0)) / 100)];
  const grid = [25, 50, 75, 100].map((q) => `<polygon class="rd-grid" points="${keys.map((_, i) => pt(i, q).join(',')).join(' ')}"/>`).join('');
  const spokes = keys.map((_, i) => { const [x, y] = pt(i, 100); return `<line class="rd-grid" x1="0" y1="0" x2="${x}" y2="${y}"/>`; }).join('');
  const poly = (P, cls, who) => `<polygon class="rd-poly ${cls}" points="${keys.map((k, i) => pt(i, P[k]).join(',')).join(' ')}"/>${keys.map((k, i) => { const [x, y] = pt(i, P[k]); return `<circle class="rd-dot ${cls}" cx="${x}" cy="${y}" r="3.5" tabindex="0"><title>${esc(`${who}: ${measure(k)[1]}, ${P[k] ?? 'no'} percentile`)}</title></circle>`; }).join('')}`;
  const labels = keys.map((k, i) => {
    const a0 = ang(i), x = r1(Math.cos(a0) * (R + 14)), y = r1(Math.sin(a0) * (R + 14));
    const anchor = Math.abs(Math.cos(a0)) < 0.25 ? 'middle' : Math.cos(a0) > 0 ? 'start' : 'end';
    return `<text class="pz-label" x="${x}" y="${r1(y + (Math.sin(a0) > 0.6 ? 10 : Math.sin(a0) < -0.6 ? -4 : 4))}" text-anchor="${anchor}">${esc(measure(k)[2])}</text>`;
  }).join('');
  return `<figure class="rd"><svg viewBox="-250 -180 500 360" role="img" aria-label="${esc(`Percentiles: ${nameA} in red, ${nameB} in blue`)}">${grid}${spokes}${poly(b, 'rd-b', nameB)}${poly(a, 'rd-a', nameA)}${labels}</svg>
<figcaption class="mg-key"><span><i class="k-dot rd-a"></i>${esc(nameA)}</span><span><i class="k-dot rd-b"></i>${esc(nameB)}</span><span class="muted">Each point is a percentile against his own position (outer ring = 100).</span></figcaption></figure>`;
}

const OUTWORD = { g: 'Goal', s: 'Saved', m: 'Missed', b: 'Blocked', p: 'Hit the woodwork' };
const HALF = `<rect class="mg-grass" x="0" y="0" width="68" height="52.5"/>
<g class="mg-lines" fill="none"><rect x="0.3" y="0.3" width="67.4" height="52"/><rect x="13.85" y="0.3" width="40.3" height="16.5"/><rect x="24.85" y="0.3" width="18.3" height="5.5"/><path d="M26.7 16.8a9.15 9.15 0 0 0 14.6 0"/><path d="M24.85 52.5a9.15 9.15 0 0 1 18.3 0"/><circle cx="34" cy="11" r="0.35" fill="rgba(255,255,255,.5)"/></g>
<rect class="mg-goalbar" x="30.34" y="-1.2" width="7.32" height="1.2"/>`;
/**
 * A season's shots on half a pitch (goal at the top). Each shot: [x, y, xG, outcome, header, penalty, minute, match].
 * `info(shot)` can add words to each shot's description (who it was against).
 */
export function halfPitchSvg(shots, { cls = 'mg-us', label = 'Shots', info = () => '', who = () => '' } = {}) {
  const placed = (shots || []).filter((s) => s[0] != null && s[1] != null).sort((a, b) => (a[3] === 'g') - (b[3] === 'g'));
  const marks = placed.map((s) => {
    const [x, y, xg, o, head, pen, min] = s;
    const X = r1(((100 - y) / 100) * 68), Y = r1(Math.min(52, Math.max(0.5, ((100 - x) / 100) * 105)));
    const r = r1(0.8 + Math.sqrt(xg) * 3.4);
    const t = `<title>${esc(`${who(s) ? `${who(s)}: ` : ''}${OUTWORD[o] || o}${pen ? ' (penalty)' : head ? ' (header)' : ''}, xG ${(+xg).toFixed(2)}${min != null ? `, ${Math.floor(min)}'` : ''}${info(s) ? `, ${info(s)}` : ''}`)}</title>`;
    const o2 = { g: 'goal', s: 'saved', m: 'missed', b: 'blocked', p: 'post' }[o] || 'missed';
    // tap or press Enter on a shot for who took it and when (shot-tip.js)
    const d = esc(JSON.stringify({ who: who(s) || '', min: min != null ? `${Math.floor(min)}'` : '', what: `${OUTWORD[o] || o}${pen ? ' (penalty)' : head ? ' (header)' : ''}`, xg: (+xg).toFixed(2), extra: info(s) || '' }));
    return `<g class="mg-shot ${cls} mg-${o2}" data-shot="${d}" tabindex="0" role="button">${t}<circle cx="${X}" cy="${Y}" r="${o === 'g' ? r1(r + 0.5) : r}"/>${o === 'g' ? `<circle class="mg-dot" cx="${X}" cy="${Y}" r="0.6"/>` : ''}<circle class="mg-hit" cx="${X}" cy="${Y}" r="${r1(Math.max(r + 0.5, 2.4))}"/></g>`;
  }).join('');
  const goals = placed.filter((s) => s[3] === 'g').length;
  return `<figure class="mg hp"><svg viewBox="-1 -2 70 55.5" role="img" aria-label="${esc(`${label}: ${placed.length} shots, ${goals} goals`)}">${HALF}${marks}</svg>
<figcaption class="mg-key"><span><i class="k-goal"></i>Goal</span><span><i class="k-on"></i>Saved</span><span><i class="k-off"></i>Missed</span><span><i class="k-blk"></i>Blocked</span><span class="muted">Bigger circle = better chance</span></figcaption></figure>`;
}

/** xG and xA match by match (stacked), with goals and assists marked above */
export function matchBarsSvg(games, { name = '' } = {}) {
  if (!games?.length) return '';
  const W = 640, H = 200, L = 30, R = 8, T = 30, B = 34;
  const top = Math.max(1, Math.ceil(Math.max(...games.map((g) => g.xg + g.xa)) * 2) / 2);
  const bw = (W - L - R) / games.length;
  const Y = (v) => r1(T + (1 - v / top) * (H - T - B));
  const grid = [];
  for (let v = 0; v <= top + 1e-9; v += top > 2 ? 1 : 0.5) grid.push(`<line class="mg-gl" x1="${L}" x2="${W - R}" y1="${Y(v)}" y2="${Y(v)}"/><text class="mg-tick" x="${L - 5}" y="${Y(v) + 3}" text-anchor="end">${v % 1 ? v.toFixed(1) : v}</text>`);
  const bars = games.map((g, i) => {
    const x = r1(L + i * bw + 2), w = r1(Math.max(2, bw - 4));
    const yx = Y(g.xg), ya = Y(g.xg + g.xa);
    const title = `${g.label}: ${g.m}' played, xG ${g.xg.toFixed(2)}, xA ${g.xa.toFixed(2)}, ${g.g} goal${g.g === 1 ? '' : 's'}, ${g.a} assist${g.a === 1 ? '' : 's'}`;
    const marks = [];
    for (let k = 0; k < g.g; k++) marks.push(`<circle class="mb-g" cx="${r1(x + w / 2)}" cy="${r1(ya - 8 - k * 9)}" r="3.6"/>`);
    for (let k = 0; k < g.a; k++) marks.push(`<rect class="mb-a" x="${r1(x + w / 2 - 3.2)}" y="${r1(ya - 11 - (g.g + k) * 9)}" width="6.4" height="6.4" rx="1"/>`);
    return `<g class="mb" tabindex="0"><title>${esc(title)}</title><rect class="mg-hit" x="${r1(L + i * bw)}" y="${T - 28}" width="${r1(bw)}" height="${H - B - T + 28}"/>${g.m ? '' : `<text class="mg-tick" x="${r1(x + w / 2)}" y="${Y(0) - 4}" text-anchor="middle">–</text>`}${g.xg > 0 ? `<rect class="mb-xg" x="${x}" y="${yx}" width="${w}" height="${r1(Y(0) - yx)}" rx="1.5"/>` : ''}${g.xa > 0 ? `<rect class="mb-xa" x="${x}" y="${ya}" width="${w}" height="${r1(yx - ya - (g.xg > 0 ? 1.5 : 0))}" rx="1.5"/>` : ''}${marks.join('')}<text class="mg-tick" x="${r1(x + w / 2)}" y="${H - B + 13}" text-anchor="middle">${esc(g.opp)}</text><text class="mg-tick mb-ha" x="${r1(x + w / 2)}" y="${H - B + 25}" text-anchor="middle">${g.home ? 'H' : 'A'}</text></g>`;
  }).join('');
  return `<figure class="mg mb-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${name} match by match: xG and xA in each Premier League match`)}">${grid.join('')}<line class="mg-axis" x1="${L}" x2="${W - R}" y1="${Y(0)}" y2="${Y(0)}"/>${bars}</svg>
<figcaption class="mg-key"><span><i class="k-dot mb-xg"></i>xG</span><span><i class="k-dot mb-xa"></i>xA (stacked on top)</span><span><i class="k-dot mb-g"></i>Goal</span><span><i class="k-sq mb-a"></i>Assist</span></figcaption></figure>`;
}

/** A team's xG for (up) and against (down), match by match, with the goals marked */
export function trendSvg(games, { us = 'Liverpool', cls = ['tr-for', 'tr-ag'] } = {}) {
  if (!games?.length) return '';
  const W = 640, H = 230, L = 30, R = 8, T = 14, B = 32;
  const top = Math.max(2, Math.ceil(Math.max(...games.flatMap((g) => [g.xgf, g.xga, g.gf, g.ga]))));
  const mid = T + (H - T - B) / 2, half = (H - T - B) / 2 - 2;
  const bw = (W - L - R) / games.length;
  const Yu = (v) => r1(mid - (v / top) * half), Yd = (v) => r1(mid + (v / top) * half);
  const grid = [];
  for (let v = 1; v <= top; v++) grid.push(`<line class="mg-gl" x1="${L}" x2="${W - R}" y1="${Yu(v)}" y2="${Yu(v)}"/><line class="mg-gl" x1="${L}" x2="${W - R}" y1="${Yd(v)}" y2="${Yd(v)}"/><text class="mg-tick" x="${L - 5}" y="${Yu(v) + 3}" text-anchor="end">${v}</text><text class="mg-tick" x="${L - 5}" y="${Yd(v) + 3}" text-anchor="end">${v}</text>`);
  const bars = games.map((g, i) => {
    const x = r1(L + i * bw + 2), w = r1(Math.max(2, bw - 4)), cx = r1(x + w / 2);
    const res = g.gf > g.ga ? 'W' : g.gf < g.ga ? 'L' : 'D';
    const title = `${g.home ? 'v' : 'at'} ${g.opp} (${res} ${g.gf}–${g.ga}): xG ${g.xgf.toFixed(2)} for, ${g.xga.toFixed(2)} against.${g.win != null ? ` Chance of winning from the shots: ${Math.round(g.win * 100)}%` : ''}`;
    const dots = (n, Y, cls) => Array.from({ length: n }, (_, k) => `<circle class="${cls}" cx="${cx}" cy="${Y(k + 0.5)}" r="3"/>`).join('');
    return `<g class="mb" tabindex="0"><title>${esc(title)}</title><rect class="mg-hit" x="${r1(L + i * bw)}" y="${T}" width="${r1(bw)}" height="${H - T - B}"/><rect class="tr-for" x="${x}" y="${Yu(g.xgf)}" width="${w}" height="${r1(mid - 1 - Yu(g.xgf))}" rx="1.5"/><rect class="tr-ag" x="${x}" y="${r1(mid + 1)}" width="${w}" height="${r1(Yd(g.xga) - mid - 1)}" rx="1.5"/>${dots(g.gf, Yu, 'tr-gf')}${dots(g.ga, Yd, 'tr-ga')}<text class="mg-tick" x="${cx}" y="${H - B + 14}" text-anchor="middle">${esc(g.oppAbbr || g.opp.slice(0, 3).toUpperCase())}</text><text class="mg-tick tr-res tr-${res}" x="${cx}" y="${H - B + 26}" text-anchor="middle">${res}</text></g>`;
  }).join('');
  return `<figure class="mg tr-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(`${us} xG for and against in each Premier League match`)}">${grid.join('')}<line class="mg-axis" x1="${L}" x2="${W - R}" y1="${mid}" y2="${mid}"/>${bars}</svg>
<figcaption class="mg-key"><span><i class="k-dot tr-for"></i>xG for (above)</span><span><i class="k-dot tr-ag"></i>xG against (below)</span><span><i class="k-gdot"></i>Goals scored and conceded (one dot each)</span></figcaption></figure>`;
}

/** Goals for (up) and against (down) in each 15 minutes, against the league average */
export function timeBarsSvg(gf, ga, { avgF = null, avgA = null } = {}) {
  const LABELS = ["0–15'", "15–30'", "30–45'", "45–60'", "60–75'", "75–90'", "90'+"];
  const W = 640, H = 200, L = 8, R = 8, T = 16, B = 26;
  const top = Math.max(3, ...gf, ...ga, ...(avgF || []), ...(avgA || []));
  const mid = T + (H - T - B) / 2, half = (H - T - B) / 2 - 12;
  const bw = (W - L - R) / 7;
  const bars = LABELS.map((lab, i) => {
    const x = r1(L + i * bw + bw * 0.22), w = r1(bw * 0.56), cx = r1(x + w / 2);
    const hu = r1((gf[i] / top) * half), hd = r1((ga[i] / top) * half);
    const av = avgF ? `<line class="tb-avg" x1="${x - 4}" x2="${r1(x + w + 4)}" y1="${r1(mid - 1 - (avgF[i] / top) * half)}" y2="${r1(mid - 1 - (avgF[i] / top) * half)}"/><line class="tb-avg" x1="${x - 4}" x2="${r1(x + w + 4)}" y1="${r1(mid + 1 + (avgA[i] / top) * half)}" y2="${r1(mid + 1 + (avgA[i] / top) * half)}"/>` : '';
    return `<g class="mb" tabindex="0"><title>${esc(`${lab}: ${gf[i]} scored, ${ga[i]} conceded${avgF ? ` (league average ${avgF[i].toFixed(1)} and ${avgA[i].toFixed(1)})` : ''}`)}</title><rect class="mg-hit" x="${r1(L + i * bw)}" y="${T}" width="${r1(bw)}" height="${H - T - B}"/>${hu ? `<rect class="tr-for" x="${x}" y="${r1(mid - 1 - hu)}" width="${w}" height="${hu}" rx="2"/>` : ''}${hd ? `<rect class="tr-ag" x="${x}" y="${r1(mid + 1)}" width="${w}" height="${hd}" rx="2"/>` : ''}${av}<text class="mg-end" x="${cx}" y="${r1(mid - 7 - Math.max(hu, avgF ? (avgF[i] / top) * half : 0))}" text-anchor="middle">${gf[i]}</text><text class="mg-end" x="${cx}" y="${r1(mid + 16 + Math.max(hd, avgA ? (avgA[i] / top) * half : 0))}" text-anchor="middle">${ga[i]}</text><text class="mg-tick" x="${cx}" y="${H - 6}" text-anchor="middle">${lab}</text></g>`;
  }).join('');
  return `<figure class="mg tb-chart"><svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Goals scored and conceded in each 15 minutes of matches">${`<line class="mg-axis" x1="${L}" x2="${W - R}" y1="${mid}" y2="${mid}"/>`}${bars}</svg>
<figcaption class="mg-key"><span><i class="k-dot tr-for"></i>Scored (above)</span><span><i class="k-dot tr-ag"></i>Conceded (below)</span>${avgF ? '<span><i class="k-line tb-avg"></i>League average</span>' : ''}</figcaption></figure>`;
}

// ---- season heatmap ------------------------------------------------------------------------------------------------
const FULL = `<rect class="mg-grass" x="0" y="0" width="105" height="68"/>
<g class="mg-lines" fill="none"><rect x="0.3" y="0.3" width="104.4" height="67.4"/><line x1="52.5" y1="0.3" x2="52.5" y2="67.7"/><circle cx="52.5" cy="34" r="9.15"/><rect x="0.3" y="13.85" width="16.5" height="40.3"/><rect x="88.2" y="13.85" width="16.5" height="40.3"/><rect x="0.3" y="24.85" width="5.5" height="18.3"/><rect x="99.2" y="24.85" width="5.5" height="18.3"/><path d="M16.8 26.7a9.15 9.15 0 0 1 0 14.6"/><path d="M88.2 26.7a9.15 9.15 0 0 0 0 14.6"/></g>`;
const THIRD = ['Defensive third', 'Middle third', 'Attacking third'];
const LANE = ['Right', 'Centre', 'Left'];
/** Where his moments fall: [third][lane] counts and shares (thirds from his own goal, lanes as he faces the other goal) */
export function heatZones(spots) {
  const z = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (const [x, y] of spots || []) z[Math.min(2, Math.floor(x / (100 / 3)))][Math.min(2, Math.floor(y / (100 / 3)))]++;
  const n = (spots || []).length;
  return { z, n, third: z.map((r) => r[0] + r[1] + r[2]), lane: [0, 1, 2].map((j) => z[0][j] + z[1][j] + z[2][j]) };
}
/**
 * A season heatmap on a whole pitch, attacking left to right (his left wing at the top).
 * spots: [[x, y, kind], …] with x 0–100 from his own goal and y 0–100 from right to left.
 */
export function heatmapSvg(spots, { label = 'Heatmap', id = 'hm' } = {}) {
  const list = (spots || []).filter((s) => s[0] != null && s[1] != null);
  const C = 3.5, NX = 42, NY = 28, cw = 105 / NX, ch = 68 / NY, sig = 7;
  const grid = Array.from({ length: NX * NY }, () => 0);
  // each moment spreads a little warmth around it, so a season builds into areas, not dots
  for (const [x, y] of list) {
    const X = (x / 100) * 105, Y = ((100 - y) / 100) * 68;
    for (let i = 0; i < NX; i++) {
      const dx = (i + 0.5) * cw - X; if (Math.abs(dx) > sig * C) continue;
      for (let j = 0; j < NY; j++) { const dy = (j + 0.5) * ch - Y; if (Math.abs(dy) > sig * C) continue; grid[j * NX + i] += Math.exp(-(dx * dx + dy * dy) / (2 * sig * sig)); }
    }
  }
  const top = Math.max(...grid, 1e-9);
  const cells = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const v = grid[j * NX + i] / top;
    if (v < 0.08) continue;
    const step = v >= 0.8 ? 5 : v >= 0.6 ? 4 : v >= 0.4 ? 3 : v >= 0.22 ? 2 : 1;
    cells.push(`<rect class="hm-${step}" x="${r1(i * cw)}" y="${r1(j * ch)}" width="${r1(cw + 0.05)}" height="${r1(ch + 0.05)}"/>`);
  }
  const Z = heatZones(list);
  const pc = (v) => (Z.n ? Math.round((v / Z.n) * 100) : 0);
  // zones you can hover for the numbers (lanes as the screen shows them: left wing on top)
  const hits = [];
  for (let t = 0; t < 3; t++) for (let l = 0; l < 3; l++) {
    const yTop = (2 - l) * (68 / 3);
    hits.push(`<rect class="hm-zone" x="${r1(t * 35)}" y="${r1(yTop)}" width="35" height="${r1(68 / 3)}" tabindex="0"><title>${esc(`${THIRD[t]}, ${LANE[l].toLowerCase()}: ${Z.z[t][l]} of ${Z.n} (${pc(Z.z[t][l])}%)`)}</title></rect>`);
  }
  return `<figure class="mg hm"><svg viewBox="-1 -6 107 80.5" role="img" aria-label="${esc(`${label}: ${Z.n} moments. ${THIRD.map((t, i) => `${t} ${pc(Z.third[i])}%`).join(', ')}.`)}">
<defs><filter id="${id}-blur" x="-5%" y="-5%" width="110%" height="110%"><feGaussianBlur stdDeviation="2.2"/></filter><clipPath id="${id}-clip"><rect x="0" y="0" width="105" height="68"/></clipPath></defs>
${FULL}<g clip-path="url(#${id}-clip)"><g filter="url(#${id}-blur)">${cells.join('')}</g></g>
<g class="mg-lines hm-over" fill="none"><line x1="52.5" y1="0.3" x2="52.5" y2="67.7"/><rect x="0.3" y="13.85" width="16.5" height="40.3"/><rect x="88.2" y="13.85" width="16.5" height="40.3"/></g>
<text class="hm-t" x="0" y="-2">Left wing</text><text class="hm-t" x="105" y="-2" text-anchor="end">Attacking →</text><text class="hm-t" x="0" y="72.6">Right wing</text>
${hits.join('')}</svg>
<figcaption class="mg-key hm-key"><span>Less</span><i class="hm-sw hm-1"></i><i class="hm-sw hm-2"></i><i class="hm-sw hm-3"></i><i class="hm-sw hm-4"></i><i class="hm-sw hm-5"></i><span>More</span></figcaption></figure>`;
}
