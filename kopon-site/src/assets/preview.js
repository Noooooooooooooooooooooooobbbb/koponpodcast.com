// Match preview pages: "The fans' XI so far" in the Pick Your Team box, from the same
// totals the line-up picker shows (/api/fans).
import { fansXI, formationSlots, pitchPos, PITCH_LINES } from './fans-core.js';
import { face, esc } from './fans-ui.js';

const box = document.getElementById('fans-xi');
const dataEl = document.getElementById('pick-data');
if (box && dataEl) {
  let D = null;
  try { D = JSON.parse(dataEl.textContent); } catch { D = null; }
  const count = document.getElementById('pick-count');
  const show = (agg) => {
    const X = fansXI(agg);
    if (!X) { box.innerHTML = '<p class="fine">No picks yet. Be the first!</p>'; if (count) count.textContent = ''; return; }
    const slots = formationSlots(X.formation);
    const spots = X.xi.map((id, i) => {
      const p = D.squad[id];
      if (!p) return '';
      return `<li class="spot spot-ro" style="${pitchPos(slots[i])}">${face(p, { size: 'sm', team: 'us' })}${p.num ? `<span class="spot-num" aria-hidden="true">${esc(p.num)}</span>` : ''}<span class="spot-name">${esc(p.short || p.name)}</span><span class="spot-pct" aria-hidden="true">${esc(X.pct[id] ?? '')}%</span></li>`;
    }).join('');
    const names = X.xi.map((id) => D.squad[id]?.name).filter(Boolean);
    box.innerHTML = `<p class="lv-form">${esc(X.formation)}</p><div class="pitch pitch-mini" role="img" aria-label="${esc(`The fans' XI so far, ${X.formation}: ${names.join(', ')}`)}">${PITCH_LINES}<ol class="spots" aria-hidden="true">${spots}</ol></div><p class="fine">The percentage is how many fans picked that player.</p>`;
    if (count) count.textContent = `${agg.n.toLocaleString('en-GB')} ${agg.n === 1 ? 'fan has' : 'fans have'} picked a team so far.`;
  };
  if (D) {
    fetch(`/api/fans?kind=lineup&match=${encodeURIComponent(D.match)}`, { headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((j) => show(j.agg))
      .catch(() => { box.innerHTML = '<p class="fine">The fans’ picks couldn’t be loaded just now.</p>'; });
  }
}
