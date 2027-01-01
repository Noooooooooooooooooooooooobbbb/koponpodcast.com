// Keeps the Premier League table (and "5th in the Premier League" lines) up to date from
// /api/table: once when the page opens, then every minute while matches are being played
// and the page is on screen. If anything doesn't line up, the built-in table stays as it is.
import { clubKey } from './club-key.js';

const ORD = (n) => { const s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); };
const WORD = { W: 'Won', D: 'Drawn', L: 'Lost' };
const badge = (r) => `<span class="res res-${r.toLowerCase()}"><span aria-hidden="true">${r}</span><span class="visually-hidden">${WORD[r]}</span></span>`;
const ukTime = (iso) => { try { return new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' }); } catch { return ''; } };

export function applyTable(table, data, doc = document) {
  const body = table.tBodies[0];
  const trs = [...body.rows];
  if (!data?.rows?.length || trs.length !== data.rows.length) return false;
  const byKey = new Map(trs.map((tr) => [tr.dataset.club, tr]));
  const order = data.rows.map((r) => byKey.get(r.key));
  if (order.some((tr) => !tr) || new Set(order).size !== trs.length) return false;
  // the zone colours (Champions League places, relegation) belong to the position, not the club
  const ZONE = /^z-/;
  const zones = trs.map((tr) => [...tr.classList].filter((c) => ZONE.test(c)));
  const playing = new Set(data.playing || []);
  data.rows.forEach((r, i) => {
    const tr = order[i];
    const cells = tr.cells; // #, club, P, W, D, L, GF, GA, GD, Pts, (form)
    const set = (j, v) => { if (cells[j] && cells[j].textContent !== String(v)) cells[j].textContent = String(v); };
    set(0, r.pos); set(2, r.P); set(3, r.W); set(4, r.D); set(5, r.L); set(6, r.GF); set(7, r.GA); set(8, `${r.GD > 0 ? '+' : ''}${r.GD}`); set(9, r.Pts);
    if (cells[10] && cells[10].classList.contains('c-form') && r.form) cells[10].innerHTML = [...r.form].reverse().map(badge).join('');
    [...tr.classList].filter((c) => ZONE.test(c)).forEach((c) => tr.classList.remove(c));
    zones[i].forEach((c) => tr.classList.add(c));
    const on = playing.has(r.key);
    tr.classList.toggle('playing', on);
    const name = cells[1]?.querySelector('span');
    let dot = cells[1]?.querySelector('.lt-live');
    if (on && !dot && name) { dot = doc.createElement('span'); dot.className = 'lt-live'; dot.textContent = 'Live'; dot.title = 'Playing now'; name.after(dot); }
    if (!on && dot) dot.remove();
    body.appendChild(tr);
  });
  return true;
}

export function note(data) {
  if (!data) return '';
  if (data.live) {
    const g = (data.games || []).map((x) => `${x.home} ${x.hs}–${x.as} ${x.away}`).join(', ');
    return `Live table: updating as the goals go in${g ? ` (${g})` : ''}.`;
  }
  const t = ukTime(data.updated);
  return t ? `Up to date at ${t} UK time, from the Premier League.` : '';
}

export function applyPositions(data, doc = document) {
  const pos = new Map((data?.rows || []).map((r) => [r.key, r.pos]));
  doc.querySelectorAll('[data-live-pos]').forEach((el) => {
    const p = pos.get(el.dataset.livePos) || pos.get(clubKey(el.dataset.livePos));
    if (p && el.textContent !== ORD(p)) el.textContent = ORD(p);
  });
}

async function refresh() {
  let data = null;
  try {
    const r = await fetch('/api/table', { headers: { Accept: 'application/json' } });
    if (r.ok) data = await r.json();
  } catch { /* keep the built-in table */ }
  if (!data?.rows) return null;
  document.querySelectorAll('table[data-live-table="pl"]').forEach((table) => {
    if (!applyTable(table, data)) return;
    const wrap = table.closest('.table-wrap');
    let p = wrap?.nextElementSibling;
    while (p && !p.matches('[data-live-note]')) p = p.nextElementSibling;
    const src = wrap?.parentElement?.querySelector('[data-live-src]');
    if (src) src.textContent = 'Source: Premier League';
    if (p) { p.textContent = note(data); p.hidden = !p.textContent; p.classList.toggle('on', !!data.live); }
  });
  applyPositions(data);
  return data;
}

let timer = null;
async function tick() {
  clearTimeout(timer);
  const data = await refresh();
  // every minute while matches are on, every 10 minutes otherwise (only while the page is on screen)
  timer = setTimeout(() => { if (document.visibilityState === 'visible') tick(); else waiting = true; }, data?.live ? 60000 : 600000);
}
let waiting = false;
if (typeof document !== 'undefined' && !window.__noLiveTable) {
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && waiting) { waiting = false; tick(); } });
  tick();
}
