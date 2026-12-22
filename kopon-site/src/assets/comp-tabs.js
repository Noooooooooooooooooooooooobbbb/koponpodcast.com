// A player's page: choose the Premier League, Champions League or cups. The choice goes in the
// address (?comp=cl), so a link opens on the same competition.
(() => {
  const bar = document.querySelector('[data-comp-tabs]');
  if (!bar) return;
  const tabs = [...bar.querySelectorAll('[role="tab"]')];
  const usable = tabs.filter((t) => t.getAttribute('aria-disabled') !== 'true');
  const home = (tabs.find((t) => t.getAttribute('aria-selected') === 'true') || usable[0])?.dataset.comp;
  const show = (key, { focus = false, remember = true } = {}) => {
    const tab = usable.find((t) => t.dataset.comp === key);
    if (!tab) return;
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
      const panel = document.getElementById(t.getAttribute('aria-controls'));
      if (panel) panel.hidden = !on;
    }
    if (focus) tab.focus();
    if (remember) {
      try { const u = new URL(location.href); if (key === home && !u.searchParams.has('comp')) return; u.searchParams.set('comp', key); history.replaceState(null, '', u); } catch { /* fine */ }
    }
  };
  bar.addEventListener('click', (e) => {
    const t = e.target.closest('[role="tab"]');
    if (!t || t.getAttribute('aria-disabled') === 'true') return;
    show(t.dataset.comp);
  });
  bar.addEventListener('keydown', (e) => {
    const i = usable.indexOf(document.activeElement);
    if (i < 0) return;
    const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : e.key === 'Home' ? 0 : e.key === 'End' ? usable.length - 1 : null;
    if (n == null) return;
    e.preventDefault();
    show(usable[(n + usable.length) % usable.length].dataset.comp, { focus: true });
  });
  const want = new URLSearchParams(location.search).get('comp');
  if (want) show(want, { remember: false });
})();
