// One name for each club, whatever the source calls it ("AFC Bournemouth", "Bournemouth",
// "Brighton & Hove Albion FC"): used to line up the Premier League's live table with the
// table built into the page. Shared by the site build, /api/table and the page script.
export function clubKey(name) {
  return String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/&/g, ' and ').replace(/^\s*afc\s+/, '').replace(/\s+a?fc\s*$/, '').replace(/[^a-z]/g, '');
}
