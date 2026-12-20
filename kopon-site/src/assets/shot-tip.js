// Tap (or press Enter on) a shot on any shot map to see who took it, in which minute, what happened
// and how good the chance was. Tap it again, tap elsewhere or press Escape to close.
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
let tip = null, picked = null;

function close({ focus = false } = {}) {
  tip?.remove();
  const g = picked;
  picked?.classList.remove('is-picked');
  tip = null; picked = null;
  if (focus && g?.isConnected) g.focus({ preventScroll: true });
}

const parse = (g) => { try { return JSON.parse(g.getAttribute('data-shot') || 'null'); } catch { return null; } };
// a shot's centre, its drawn size and its (bigger) tap area, in the chart's own units
const geo = (g) => { const h = g.querySelector('.mg-hit'), c = g.querySelector('circle:not(.mg-hit):not(.mg-dot)') || h; return h ? { x: +h.getAttribute('cx'), y: +h.getAttribute('cy'), rh: +h.getAttribute('r') || 0, rv: +(c?.getAttribute('r') || 0) } : null; };
const minOf = (d) => parseInt(String(d?.min || '').replace(/\D.*$/, ''), 10) || 0;
const block = (d, withTeam) => `<p class="st-who"><b>${esc(d.who || 'Shot')}</b>${d.min ? ` <span class="st-min">${esc(d.min)}</span>` : ''}</p>${withTeam && d.team ? `<p class="st-sub">${esc(d.team)}</p>` : ''}`
  + `<p class="st-what">${esc(d.what)} · xG ${esc(d.xg)}</p>${d.by ? `<p class="st-sub">Set up by ${esc(d.by)}</p>` : ''}${d.extra ? `<p class="st-sub">${esc(d.extra)}</p>` : ''}`;

function show(g, at = null) {
  if (picked === g && tip?.isConnected) { close(); return; }
  close();
  const fig = g.closest('figure'), svg = g.ownerSVGElement, me = geo(g);
  if (!fig || !svg || !me || !parse(g)) return;
  // where the finger landed, in the chart's units (the shot's centre when using the keyboard)
  let P = { x: me.x, y: me.y };
  if (at && svg.getScreenCTM) { const m = svg.getScreenCTM()?.inverse(); if (m) { const q = new DOMPoint(at.x, at.y).matrixTransform(m); P = { x: q.x, y: q.y }; } }
  const all = [...fig.querySelectorAll('.mg-shot[data-shot]')].map((x) => ({ x, g: geo(x) })).filter((o) => o.g);
  const dist = (o) => Math.hypot(o.g.x - P.x, o.g.y - P.y);
  // the shots drawn under the finger; if none, the nearest one it could have meant
  let pick = all.filter((o) => dist(o) <= o.g.rv + 0.4);
  if (!pick.length) { const near = all.filter((o) => dist(o) <= o.g.rh).sort((a, b) => dist(a) - dist(b)); pick = near.length ? [near[0]] : [{ x: g, g: me }]; }
  // and any taken from exactly the same spot (they sit on top of each other)
  const same = all.filter((o) => pick.some((p) => Math.hypot(o.g.x - p.g.x, o.g.y - p.g.y) < 0.3));
  // nearest the finger first; shots from the same spot in minute order
  const chosen = [...new Map([...pick, ...same].map((o) => [o.x, o])).values()]
    .sort((a, b) => Math.round(dist(a) * 10) - Math.round(dist(b) * 10) || minOf(parse(a.x)) - minOf(parse(b.x)));
  const list = chosen.map((o) => parse(o.x)).filter(Boolean);
  g = chosen[0]?.x || g;
  picked = g; g.classList.add('is-picked');
  tip = document.createElement('div');
  tip.className = 'shot-tip';
  tip.setAttribute('role', 'status');
  tip.innerHTML = (list.length > 1 ? `<p class="st-n">${list.length} shots here</p><div class="st-list">${list.slice(0, 8).map((d) => `<div class="st-one">${block(d, true)}</div>`).join('')}${list.length > 8 ? `<p class="st-sub">and ${list.length - 8} more</p>` : ''}</div>` : block(list[0], true))
    + '<button type="button" class="st-x" aria-label="Close">×</button>';
  fig.appendChild(tip);
  // next to the shot, kept inside the chart; below it if there's no room above
  const fr = fig.getBoundingClientRect(), r = g.getBoundingClientRect();
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  const left = Math.min(Math.max(0, r.left + r.width / 2 - fr.left - tw / 2), Math.max(0, fr.width - tw));
  let top = r.top - fr.top - th - 8;
  if (top < 0) top = r.bottom - fr.top + 8;
  tip.style.left = `${Math.round(left)}px`;
  tip.style.top = `${Math.round(top)}px`;
}

document.addEventListener('click', (e) => {
  if (e.target.closest?.('.st-x')) { close({ focus: true }); return; }
  if (e.target.closest?.('.shot-tip')) return;
  const g = e.target.closest?.('.mg-shot[data-shot]');
  if (g) { show(g, e.detail === 0 ? null : { x: e.clientX, y: e.clientY }); return; }
  if (tip) close();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && tip) { close({ focus: true }); return; }
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const g = e.target.closest?.('.mg-shot[data-shot]');
  if (g) { e.preventDefault(); show(g); }
});
