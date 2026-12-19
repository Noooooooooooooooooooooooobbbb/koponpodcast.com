// A fan's player ratings as a picture (1080 × 1350, like the XI picture): the Kop On! badge
// and the match at the top, the player of the match, every player rated with a face and a
// coloured mark, the team average, and the site's address at the bottom.
// Photos come through the site's own address (see viaSite), so the picture can be saved.
import { viaSite, loadImage, initials, roundRect, fit } from './xi-card.js';
import { ratingColor } from './fans-core.js';

const W = 1080, H = 1350;
const GOLD = '#ffb347', BG = '#0b0b0f', PANEL = '#15151c', MUTED = '#a7a7b6';
const DISPLAY = '"Anton", Impact, "Arial Narrow Bold", sans-serif';
const SANS = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

const mark = (v) => (Number.isInteger(+v) ? String(+v) : (+v).toFixed(1));

/** The rated players in the order they appear on the page (starters first), with their marks */
export function ratedList(vote, players) {
  return players.filter((p) => vote?.r && vote.r[p.id] != null).map((p) => ({ p, v: +vote.r[p.id] }));
}

/** The share caption: the match, every mark, the player of the match */
export function ratingsText(vote, players, { title = '', team = 'Liverpool' } = {}) {
  const list = ratedList(vote, players);
  const motm = players.find((p) => p.id === vote?.motm);
  const avg = list.length ? list.reduce((a, x) => a + x.v, 0) / list.length : null;
  return `My ${team} player ratings${title ? ` for ${title}` : ''}:\n${list.map(({ p, v }) => `${p.short || p.name} ${mark(v)}`).join(', ')}${motm ? `\n★ Player of the match: ${motm.short || motm.name}` : ''}${avg != null ? `\nTeam average: ${avg.toFixed(1)}` : ''}\n\nRate them yourself on Kop On!`;
}

function faceAt(c, img, p, cx, cy, r) {
  c.save(); c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.closePath();
  c.fillStyle = '#c8102e'; c.fill(); c.clip();
  if (img) {
    const k = Math.max((2 * r) / img.naturalWidth, (2 * r) / img.naturalHeight);
    c.drawImage(img, cx - (img.naturalWidth * k) / 2, cy - r, img.naturalWidth * k, img.naturalHeight * k);
  } else {
    c.fillStyle = '#fff'; c.font = `800 ${Math.round(r * 0.8)}px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(initials(p.name), cx, cy + 1);
  }
  c.restore();
}

function chipAt(c, v, x, y, w, h) {
  roundRect(c, x, y, w, h, h / 2); c.fillStyle = ratingColor(v); c.fill();
  c.fillStyle = '#fff'; c.font = `900 ${Math.round(h * 0.56)}px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillText(mark(v), x + w / 2, y + h / 2 + 1);
}

/**
 * Draws the picture and returns it as a PNG Blob.
 * vote: { r: { id: mark }, motm }; players: the match's players (page order);
 * opts: { title: "Liverpool 2-1 Spurs", comp, logo }
 */
export async function ratingsCard(vote, players, opts = {}) {
  const list = ratedList(vote, players);
  const motm = players.find((p) => p.id === vote?.motm) || null;
  try { await Promise.all([document.fonts?.load(`400 84px ${DISPLAY}`), document.fonts?.load(`800 30px ${SANS}`), document.fonts?.load(`600 32px ${SANS}`)]); } catch { /* system fonts will do */ }
  const [logo, motmImg, faces] = await Promise.all([
    loadImage(opts.logo || ''),
    loadImage(motm ? viaSite(motm.photo, 256) : ''),
    Promise.all(list.map(({ p }) => loadImage(viaSite(p.photo, 128)))),
  ]);

  const draw = (useImages) => {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    c.fillStyle = BG; c.fillRect(0, 0, W, H);
    // header
    let tx = 40;
    if (useImages && logo) { c.save(); roundRect(c, 40, 38, 120, 120, 24); c.clip(); c.drawImage(logo, 40, 38, 120, 120); c.restore(); tx = 186; }
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#fff'; c.font = `400 84px ${DISPLAY}`; c.fillText('MY RATINGS', tx, 112);
    const sub = [opts.title, opts.comp].filter(Boolean).join(' · ');
    c.fillStyle = '#c6c6d4'; fit(c, sub, (z) => `600 ${z}px ${SANS}`, 34, W - tx - 40, 20); c.fillText(sub, tx, 160);

    let y = 196;
    // player of the match
    if (motm) {
      roundRect(c, 40, y, W - 80, 150, 24); c.fillStyle = PANEL; c.fill();
      c.strokeStyle = GOLD; c.lineWidth = 3; c.stroke();
      faceAt(c, useImages ? motmImg : null, motm, 125, y + 75, 56);
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = GOLD; c.font = `800 26px ${SANS}`; c.fillText('★ PLAYER OF THE MATCH', 205, y + 62);
      c.fillStyle = '#fff'; fit(c, motm.name, (z) => `400 ${z}px ${DISPLAY}`, 54, W - 80 - 205 - 150, 30); c.fillText(motm.name.toUpperCase(), 205, y + 118);
      if (vote.r[motm.id] != null) chipAt(c, vote.r[motm.id], W - 80 - 110, y + 45, 110, 60);
      y += 150 + 26;
    }
    // every rated player: one column for up to 14, two columns above that
    const footer = 200;
    const cols = list.length > 14 ? 2 : 1;
    const per = Math.ceil(list.length / cols) || 1;
    const rowH = Math.min(cols === 1 ? 84 : 70, Math.floor((H - footer - y) / per));
    // a short list sits in the middle of the space rather than at the top
    y += Math.max(0, Math.floor((H - footer - y - per * rowH) / 2));
    const colW = (W - 80 - (cols - 1) * 24) / cols;
    const r = Math.max(14, Math.min(26, rowH * 0.38));
    list.forEach(({ p, v }, i) => {
      const col = Math.floor(i / per), row = i % per;
      const x = 40 + col * (colW + 24), yy = y + row * rowH;
      if (row % 2 === 0) { roundRect(c, x, yy + 2, colW, rowH - 4, 12); c.fillStyle = 'rgba(255,255,255,0.035)'; c.fill(); }
      faceAt(c, useImages ? faces[i] : null, p, x + 14 + r, yy + rowH / 2, r);
      const chipW = Math.round(rowH * 1.25), chipH = Math.round(rowH * 0.62);
      c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillStyle = '#fff';
      const nx = x + 14 + 2 * r + 16, room = colW - (nx - x) - chipW - 22;
      const label = `${p.num ? `${p.num}  ` : ''}${cols === 2 ? (p.short || p.name) : p.name}`;
      fit(c, label, (z) => `700 ${z}px ${SANS}`, Math.round(rowH * 0.42), room, 16);
      c.fillText(label, nx, yy + rowH / 2 + 1, room);
      if (p.id === vote.motm) { c.fillStyle = GOLD; c.font = `900 ${Math.round(rowH * 0.42)}px ${SANS}`; c.textAlign = 'right'; c.fillText('★', x + colW - chipW - 24, yy + rowH / 2 + 1); }
      chipAt(c, v, x + colW - chipW - 10, yy + (rowH - chipH) / 2, chipW, chipH);
    });
    // team average and the address
    const avg = list.length ? list.reduce((a, x) => a + x.v, 0) / list.length : null;
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (avg != null) {
      c.fillStyle = MUTED; c.font = `700 30px ${SANS}`; c.fillText('MY TEAM AVERAGE', W / 2 - 70, H - 128);
      chipAt(c, Math.round(avg * 10) / 10, W / 2 + 120, H - 158, 120, 60);
    }
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = GOLD; c.font = `700 32px ${SANS}`; c.fillText('Rate them yourself at koponpodcast.com', W / 2, H - 46);
    return cv;
  };
  const toBlob = (cv) => new Promise((resolve, reject) => {
    try { cv.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'); } catch (err) { reject(err); }
  });
  const full = draw(true);
  try { return await toBlob(full); } catch { return toBlob(draw(false)); }
}
