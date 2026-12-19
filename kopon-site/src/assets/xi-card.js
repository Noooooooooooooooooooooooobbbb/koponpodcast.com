// Draws a fan's XI as a picture (1080 × 1350, the shape Instagram and WhatsApp show best):
// the Kop On! badge and the fixture at the top, the team on a pitch with faces, shirt
// numbers, flags and the captain's armband, and the site's address at the bottom.
// Photos and flags are fetched through the site's own address (Netlify's Image CDN),
// because a picture can only be saved if every image in it comes from the same site.
import { formationSlots, pitchDepth, PITCH as SITE_PITCH } from './fans-core.js';

const W = 1080, H = 1350;
const PITCH = { x: 40, y: 196, w: 1000, h: 1060 };
const GOLD = '#ffb347', RED = '#c8102e', BG = '#0b0b0f';
const DISPLAY = '"Anton", Impact, "Arial Narrow Bold", sans-serif';
const SANS = '"Inter", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif';

// the address to draw an image from: our own photos as they are, others through the Image CDN
export function viaSite(url, size) {
  const u = String(url || '');
  if (/^\/(photos|assets)\//.test(u)) return u;
  if (!/^https:\/\//.test(u)) return '';
  return `/.netlify/images?url=${encodeURIComponent(u)}&w=${size}&h=${size}&fit=cover&q=85`;
}

export function loadImage(src, ms = 5000) {
  return new Promise((resolve) => {
    if (!src) return resolve(null);
    const img = new Image();
    const t = setTimeout(() => { img.src = ''; resolve(null); }, ms);
    img.onload = () => { clearTimeout(t); resolve(img.naturalWidth ? img : null); };
    img.onerror = () => { clearTimeout(t); resolve(null); };
    img.src = src;
  });
}

export function initials(name) {
  return String(name || '?').replace(/[^\p{L}\s.'-]/gu, '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(-2).join('').toUpperCase() || '?';
}

export function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
}

// a font size that makes `text` fit in `max` pixels (never smaller than `min`)
export function fit(c, text, font, size, max, min = 14) {
  let s = size;
  for (; s > min; s -= 1) { c.font = font(s); if (c.measureText(text).width <= max) break; }
  c.font = font(s);
  return s;
}

function drawPitch(c) {
  const { x, y, w, h } = PITCH;
  c.save();
  roundRect(c, x, y, w, h, 34); c.clip();
  for (let i = 0; i < 12; i++) { c.fillStyle = i % 2 ? '#1a6d3d' : '#1f7a45'; c.fillRect(x, y + (h * i) / 12, w, h / 12 + 1); }
  c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 4;
  const L = x + w * 0.04, R = x + w * 0.96, B = y + h * 0.96, half = y + h * 0.125;
  c.beginPath(); c.moveTo(L, y - 10); c.lineTo(L, B); c.lineTo(R, B); c.lineTo(R, y - 10); c.stroke(); // touchlines and goal line
  c.beginPath(); c.moveTo(x, half); c.lineTo(x + w, half); c.stroke(); // halfway line
  c.beginPath(); c.arc(x + w / 2, half, w * 0.124, 0, Math.PI * 2); c.stroke(); // centre circle
  const bw = (R - L) * 0.593, bh = (B - half) * 0.31, sw = (R - L) * 0.27, sh = (B - half) * 0.104;
  c.strokeRect(x + w / 2 - bw / 2, B - bh, bw, bh); // penalty area
  c.strokeRect(x + w / 2 - sw / 2, B - sh, sw, sh); // six-yard box
  const spotY = B - bh * 0.66;
  c.beginPath(); c.arc(x + w / 2, spotY, w * 0.1, Math.PI * 1.2, Math.PI * 1.8); c.stroke(); // the D
  c.fillStyle = 'rgba(255,255,255,.7)';
  for (const sy of [half, spotY]) { c.beginPath(); c.arc(x + w / 2, sy, 5, 0, Math.PI * 2); c.fill(); }
  c.restore();
}

// where a position sits on the picture's pitch
export function spotXY(s) {
  const { x, y, w, h } = PITCH;
  // rows spaced exactly as on the website's pitch: 0 = furthest forward, 1 = keeper
  const top = (SITE_PITCH.goal - pitchDepth(s) * SITE_PITCH.m) / 100;
  const front = (SITE_PITCH.goal - SITE_PITCH.front * SITE_PITCH.m) / 100, keeper = (SITE_PITCH.goal - SITE_PITCH.keeper * SITE_PITCH.m) / 100;
  const depth = Math.max(0, Math.min(1, (top - front) / (keeper - front)));
  return { cx: x + w / 2 + (s.x - 0.5) * w * 0.86, cy: y + 84 + depth * (h - 226) };
}

function drawPlayer(c, s, p, img, flag, captain) {
  // four rows in front of the keeper (4-2-3-1 and so on): slightly smaller faces so the rows never touch
  const { cx, cy } = spotXY(s), r = (s.rows || 0) >= 4 ? 50 : 62, k = r / 62;
  // face: a photo in a circle with a white ring, or the player's initials
  c.save();
  c.shadowColor = 'rgba(0,0,0,.45)'; c.shadowBlur = 18; c.shadowOffsetY = 6;
  c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, cy, r + 5, 0, Math.PI * 2); c.fill();
  c.restore();
  c.save();
  c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.clip();
  if (img) {
    c.fillStyle = '#1b1b24'; c.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    const ik = Math.max((2 * r) / img.naturalWidth, (2 * r) / img.naturalHeight);
    const iw = img.naturalWidth * ik, ih = img.naturalHeight * ik;
    c.drawImage(img, cx - iw / 2, cy - ih / 2, iw, ih);
  } else {
    c.fillStyle = RED; c.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    c.fillStyle = '#fff'; c.font = `800 ${Math.round(44 * k)}px ${SANS}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(initials(p.name), cx, cy + 2);
  }
  c.restore();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  // flag, top right
  if (flag) {
    const fw = 50 * k, fh = 34 * k, fx = cx + r * 0.42, fy = cy - r - 2;
    c.save(); roundRect(c, fx - 3, fy - 3, fw + 6, fh + 6, 8); c.fillStyle = '#fff'; c.fill();
    roundRect(c, fx, fy, fw, fh, 5); c.clip();
    const fk = Math.max(fw / flag.naturalWidth, fh / flag.naturalHeight);
    c.drawImage(flag, fx + fw / 2 - (flag.naturalWidth * fk) / 2, fy + fh / 2 - (flag.naturalHeight * fk) / 2, flag.naturalWidth * fk, flag.naturalHeight * fk);
    c.restore();
  }
  // captain's armband, top left
  if (captain) {
    const ax = cx - r * 0.82, ay = cy - r * 0.78;
    c.fillStyle = '#fff'; c.beginPath(); c.arc(ax, ay, 23 * k, 0, Math.PI * 2); c.fill();
    c.fillStyle = GOLD; c.beginPath(); c.arc(ax, ay, 19 * k, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#111'; c.font = `900 ${Math.round(22 * k)}px ${SANS}`; c.fillText('C', ax, ay + 1);
  }
  // shirt number, bottom left
  if (p.num) {
    const nx = cx - r * 0.78, ny = cy + r * 0.62, t = String(p.num);
    c.font = `900 ${Math.round(24 * k)}px ${SANS}`;
    const nw = Math.max(46 * k, c.measureText(t).width + 22 * k);
    roundRect(c, nx - nw / 2 - 3, ny - 20 * k, nw + 6, 40 * k, 20 * k); c.fillStyle = BG; c.fill();
    roundRect(c, nx - nw / 2, ny - 17 * k, nw, 34 * k, 17 * k); c.fillStyle = GOLD; c.fill();
    c.fillStyle = '#111'; c.fillText(t, nx, ny + 1);
  }
  // name
  const name = String(p.short || p.name || '').toUpperCase();
  const room = Math.min(250, Math.max(120, (s.gap ?? 0.5) * PITCH.w * 0.86 - 14));
  const size = fit(c, name, (z) => `800 ${z}px ${SANS}`, k < 1 ? 24 : 27, room - 28, 15);
  const tw = Math.min(room - 28, c.measureText(name).width), ph = size + 16, py = cy + r + 12;
  roundRect(c, cx - tw / 2 - 14, py, tw + 28, ph, ph / 2);
  c.fillStyle = 'rgba(11,11,15,.9)'; c.fill();
  c.strokeStyle = 'rgba(255,255,255,.2)'; c.lineWidth = 2; c.stroke();
  c.fillStyle = '#fff'; c.fillText(name, cx, py + ph / 2 + 1, room - 28);
}

/**
 * Draws the picture and returns it as a PNG Blob.
 * vote: { formation, xi: [ids], captain }; byId: Map of players; opts: { team, opp, isHome, comp, logo }
 */
export async function xiCard(vote, byId, opts = {}) {
  const S = formationSlots(vote.formation);
  const players = vote.xi.map((id) => byId.get(id) || null);
  try { await Promise.all([document.fonts?.load(`400 84px ${DISPLAY}`), document.fonts?.load(`800 27px ${SANS}`), document.fonts?.load(`600 32px ${SANS}`)]); } catch { /* system fonts will do */ }
  const [logo, faces, flags] = await Promise.all([
    loadImage(opts.logo || ''),
    Promise.all(players.map((p) => loadImage(p && viaSite(p.photo, 256)))),
    Promise.all(players.map((p) => loadImage(p && viaSite(p.flag, 100)))),
  ]);

  const draw = (useImages) => {
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    c.fillStyle = BG; c.fillRect(0, 0, W, H);
    // header
    let tx = 40;
    if (useImages && logo) { c.save(); roundRect(c, 40, 38, 120, 120, 24); c.clip(); c.drawImage(logo, 40, 38, 120, 120); c.restore(); tx = 186; }
    c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    c.fillStyle = '#fff'; c.font = `400 84px ${DISPLAY}`; c.fillText('MY XI', tx, 112);
    const team = opts.team || 'Liverpool';
    const fixture = opts.opp ? (opts.isHome === false ? `${opts.opp} v ${team}` : `${team} v ${opts.opp}`) : team;
    c.fillStyle = '#c6c6d4'; fit(c, `${fixture} · ${vote.formation}`, (z) => `600 ${z}px ${SANS}`, 34, W - tx - 40, 20);
    c.fillText(`${fixture} · ${vote.formation}`, tx, 160);
    drawPitch(c);
    S.forEach((s, i) => { if (players[i]) drawPlayer(c, s, players[i], useImages ? faces[i] : null, useImages ? flags[i] : null, vote.captain && vote.captain === vote.xi[i]); });
    // footer
    c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillStyle = GOLD; c.font = `700 32px ${SANS}`; c.fillText('Pick yours at koponpodcast.com', W / 2, H - 46);
    return cv;
  };
  const toBlob = (cv) => new Promise((resolve, reject) => {
    try { cv.toBlob((b) => (b ? resolve(b) : reject(new Error('no picture'))), 'image/png'); } catch (err) { reject(err); }
  });
  // if any image somehow can't go in the picture (the browser refuses to save it), draw initials instead
  const full = draw(true);
  try { return await toBlob(full); } catch { return toBlob(draw(false)); }
}
