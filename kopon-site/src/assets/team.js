// /stats/team/: compare Liverpool with any Premier League or Champions League club
const $ = (id) => document.getElementById(id);
const sel = $('cmp-team'), table = $('cmpt-table');
let D = null;
try { D = JSON.parse($('cmpt-data').textContent); } catch { D = null; }
const show = (m, v) => {
  if (v == null || !Number.isFinite(v)) return '–';
  if (m.unit === 'pct') return `${v.toFixed(0)}%`;
  if (m.key === 'ppda' || m.key === 'xgShot' || m.key === 'ppg' || /xg/i.test(m.key)) return v.toFixed(2);
  return v.toFixed(1);
};
function draw() {
  const [lg, id] = sel.value.split(':');
  const t = D?.[lg]?.[id];
  if (!t) return;
  $('cmpt-name').textContent = t.n;
  for (const m of D.metrics) {
    const td = table.querySelector(`tr[data-k="${m.key}"] .cmp-other`);
    if (!td) continue;
    const v = t.v[m.key], u = D.us[m.key];
    td.textContent = show(m, v);
    const better = v == null || u == null || Math.abs(v - u) < 1e-9 ? 0 : (m.dir > 0 ? v > u : v < u) ? 1 : -1;
    td.className = `cmp-other${better > 0 ? ' cmp-up' : better < 0 ? ' cmp-down' : ''}`;
    td.title = better > 0 ? 'Better than Liverpool' : better < 0 ? 'Worse than Liverpool' : '';
  }
  $('cmpt-note').textContent = `The last column is ${t.n} in the ${lg === 'pl' ? 'Premier League' : 'Champions League'} (${t.P} matches). Green: better than Liverpool's Premier League numbers; red: worse.`;
  try { const u = new URL(location.href); u.searchParams.set('vs', sel.value); history.replaceState(null, '', u); } catch { /* fine */ }
}
if (D && sel) {
  const want = new URL(location.href).searchParams.get('vs');
  if (want && [...sel.options].some((o) => o.value === want)) sel.value = want;
  sel.addEventListener('change', draw);
  draw();
}
