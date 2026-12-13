// Drawing only: battle state and UI state in, pixels out. Everything is
// vector shapes on one canvas — terrain tiles with hand-drawn detail, a
// distinct silhouette per unit class, translucent range overlays that never
// hide the board, the turn-order ribbon, and the damage-forecast panel.
import { BOARD, CLASSES, FONT, PALETTE, PANEL, STATUS, TERRAIN, VIEW } from './config.js';
import { tileHash } from './random.js';
import { hasStatus, livingUnits, terrainAt } from './state.js';

export const tileCenter = (x, y) => ({
  x: BOARD.x + x * BOARD.tile + BOARD.tile / 2,
  y: BOARD.y + y * BOARD.tile + BOARD.tile / 2,
});

export function screenToTile(px, py) {
  const x = Math.floor((px - BOARD.x) / BOARD.tile);
  const y = Math.floor((py - BOARD.y) / BOARD.tile);
  return x >= 0 && y >= 0 && x < BOARD.cols && y < BOARD.rows ? { x, y } : null;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panelBox(ctx, x, y, w, h, fill = PALETTE.panel) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 3;
  roundRect(ctx, x, y, w, h, 12); ctx.fillStyle = fill; ctx.fill();
  ctx.restore();
  roundRect(ctx, x, y, w, h, 12);
  ctx.strokeStyle = PALETTE.panelEdge; ctx.lineWidth = 1.5; ctx.stroke();
}

function text(ctx, str, x, y, font, color, align = 'left') {
  ctx.font = font; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}

function wrapText(ctx, str, x, y, maxWidth, lineHeight, font, color, align = 'left') {
  ctx.font = font;
  const words = str.split(' ');
  let line = '', cy = y;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      text(ctx, line, x, cy, font, color, align); line = word; cy += lineHeight;
    } else line = trial;
  }
  if (line) text(ctx, line, x, cy, font, color, align);
  return cy + lineHeight;
}

/** Night sky, stars, moon, drifting cloudsea and far floating islands. */
function drawBackdrop(ctx, time) {
  const grad = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, PALETTE.skyTop); grad.addColorStop(0.55, PALETTE.skyMid); grad.addColorStop(1, PALETTE.skyLow);
  ctx.fillStyle = grad; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  for (let i = 0; i < 130; i += 1) {
    const sx = tileHash(i, 3, 7) * VIEW.width, sy = tileHash(i, 9, 7) * 460;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(time * 0.7 + i));
    ctx.fillStyle = `rgba(255,244,214,${0.25 + tw * 0.55})`;
    ctx.fillRect(sx, sy, i % 9 === 0 ? 2.4 : 1.4, i % 9 === 0 ? 2.4 : 1.4);
  }
  // Moon with a warm halo, top right.
  const moon = ctx.createRadialGradient(1176, 84, 8, 1176, 84, 120);
  moon.addColorStop(0, 'rgba(255,233,168,0.5)'); moon.addColorStop(1, 'rgba(255,233,168,0)');
  ctx.fillStyle = moon; ctx.fillRect(1040, 0, 240, 220);
  ctx.fillStyle = '#f7ead0'; ctx.beginPath(); ctx.arc(1176, 84, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(210,190,160,0.5)';
  ctx.beginPath(); ctx.arc(1166, 76, 6, 0, Math.PI * 2); ctx.arc(1186, 94, 4, 0, Math.PI * 2); ctx.fill();
  // Far islands: dark silhouettes with one lit window each.
  for (const [ix, iy, s] of [[90, 150, 1], [1120, 300, 0.8], [1010, 560, 1.15], [150, 600, 0.7]]) {
    ctx.fillStyle = 'rgba(16,20,43,0.75)';
    ctx.beginPath();
    ctx.moveTo(ix - 70 * s, iy); ctx.lineTo(ix + 70 * s, iy); ctx.lineTo(ix + 18 * s, iy + 52 * s);
    ctx.lineTo(ix - 26 * s, iy + 52 * s); ctx.closePath(); ctx.fill();
    ctx.fillRect(ix - 5 * s, iy - 34 * s, 10 * s, 34 * s);
    ctx.fillStyle = 'rgba(255,201,102,0.9)'; ctx.fillRect(ix - 2.5 * s, iy - 28 * s, 5 * s, 6 * s);
  }
  // Cloudsea banks along the bottom, slowly drifting.
  ctx.fillStyle = 'rgba(190,200,240,0.13)';
  for (let i = 0; i < 9; i += 1) {
    const cx = ((tileHash(i, 21, 3) * 1500 + time * (4 + i)) % 1500) - 110;
    const cy = 648 + tileHash(i, 22, 3) * 56;
    ctx.beginPath(); ctx.ellipse(cx, cy, 130, 24, 0, 0, Math.PI * 2); ctx.fill();
  }
}

const TILE_COLORS = {
  plain: ['#3d6b4f', '#356045'], forest: ['#2c5a43', '#264f3b'], hill: ['#7a7f5e', '#6d7254'],
  water: ['#274b8f', '#22437f'], vent: ['#4a3436', '#423032'], wall: ['#565d78', '#4c5269'],
  shrine: ['#5e5a45', '#544f3e'], bridge: ['#8a6a45', '#7d6040'],
};

function drawTerrainTile(ctx, kind, x, y, time) {
  const px = BOARD.x + x * BOARD.tile, py = BOARD.y + y * BOARD.tile, s = BOARD.tile;
  const [a, b] = TILE_COLORS[kind];
  ctx.fillStyle = (x + y) % 2 ? a : b;
  ctx.fillRect(px, py, s, s);
  const h1 = tileHash(x, y, 1), h2 = tileHash(x, y, 2), h3 = tileHash(x, y, 3);
  if (kind === 'plain' || kind === 'shrine') {
    ctx.strokeStyle = 'rgba(160,230,170,0.35)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 4; i += 1) {
      const gx = px + 8 + tileHash(x, y, 10 + i) * (s - 16), gy = py + 12 + tileHash(x, y, 20 + i) * (s - 18);
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 2, gy - 6); ctx.moveTo(gx + 3, gy); ctx.lineTo(gx + 5, gy - 7); ctx.stroke();
    }
    if (h1 > 0.72) { ctx.fillStyle = '#ffd97a'; ctx.beginPath(); ctx.arc(px + 12 + h2 * 40, py + 12 + h3 * 40, 2.2, 0, Math.PI * 2); ctx.fill(); }
  } else if (kind === 'forest') {
    for (const [ox, oy, sc] of [[18, 40, 1], [42, 34, 0.85], [30, 50, 0.7]]) {
      ctx.fillStyle = '#4a3520'; ctx.fillRect(px + ox - 2, py + oy - 6, 4, 10);
      ctx.fillStyle = '#1e4d36';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 34 * sc); ctx.lineTo(px + ox + 13 * sc, py + oy - 4); ctx.lineTo(px + ox - 13 * sc, py + oy - 4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#2c6b4a';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 34 * sc); ctx.lineTo(px + ox + 8 * sc, py + oy - 12); ctx.lineTo(px + ox - 8 * sc, py + oy - 12); ctx.closePath(); ctx.fill();
    }
    // Lantern fruit glow dots.
    ctx.fillStyle = 'rgba(255,201,102,0.95)';
    ctx.beginPath(); ctx.arc(px + 14 + h1 * 34, py + 18 + h2 * 18, 2.4, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'hill') {
    ctx.strokeStyle = 'rgba(240,230,190,0.55)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    for (const [oy, w] of [[22, 16], [36, 24], [50, 32]]) {
      ctx.beginPath(); ctx.moveTo(px + 32 - w / 2, py + oy); ctx.lineTo(px + 32, py + oy - 9); ctx.lineTo(px + 32 + w / 2, py + oy); ctx.stroke();
    }
  } else if (kind === 'water') {
    ctx.strokeStyle = 'rgba(170,220,255,0.5)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i += 1) {
      const wy = py + 14 + i * 18, off = Math.sin(time * 1.6 + x + i * 2) * 4;
      ctx.beginPath(); ctx.arc(px + 16 + off, wy, 7, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
      ctx.beginPath(); ctx.arc(px + 44 - off, wy + 4, 7, Math.PI * 0.15, Math.PI * 0.85); ctx.stroke();
    }
  } else if (kind === 'vent') {
    const glow = 0.65 + 0.35 * Math.sin(time * 3 + x * 2 + y);
    ctx.fillStyle = `rgba(255,${Math.round(90 + glow * 60)},40,${0.55 + glow * 0.35})`;
    ctx.beginPath(); ctx.ellipse(px + 32, py + 36, 17, 9, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffd97a'; ctx.beginPath(); ctx.ellipse(px + 32, py + 36, 8, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(20,12,12,0.8)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.moveTo(px + 8, py + 14); ctx.lineTo(px + 24, py + 30); ctx.lineTo(px + 16, py + 48);
    ctx.moveTo(px + 54, py + 12); ctx.lineTo(px + 42, py + 30); ctx.lineTo(px + 52, py + 52); ctx.stroke();
  } else if (kind === 'wall') {
    ctx.fillStyle = '#6a7194'; ctx.fillRect(px + 4, py + 10, s - 8, s - 16);
    ctx.fillStyle = '#7d84a8'; ctx.fillRect(px + 4, py + 10, s - 8, 10);
    ctx.strokeStyle = 'rgba(24,28,52,0.65)'; ctx.lineWidth = 2;
    ctx.strokeRect(px + 4, py + 10, s - 8, s - 16);
    ctx.beginPath();
    ctx.moveTo(px + 4, py + 30); ctx.lineTo(px + s - 4, py + 30);
    ctx.moveTo(px + 4, py + 46); ctx.lineTo(px + s - 4, py + 46);
    ctx.moveTo(px + 22, py + 20); ctx.lineTo(px + 22, py + 30);
    ctx.moveTo(px + 42, py + 30); ctx.lineTo(px + 42, py + 46);
    ctx.moveTo(px + 26, py + 46); ctx.lineTo(px + 26, py + s - 6);
    ctx.stroke();
    ctx.fillStyle = '#454c6e';
    for (const ox of [10, 28, 46]) ctx.fillRect(px + ox, py + 2, 10, 10);
  } else if (kind === 'shrine') {
    const pulse = 0.6 + 0.4 * Math.sin(time * 2.4 + x);
    const halo = ctx.createRadialGradient(px + 32, py + 30, 4, px + 32, py + 30, 34);
    halo.addColorStop(0, `rgba(255,201,102,${0.4 * pulse})`); halo.addColorStop(1, 'rgba(255,201,102,0)');
    ctx.fillStyle = halo; ctx.fillRect(px, py, s, s);
    ctx.fillStyle = '#8d8570'; ctx.fillRect(px + 27, py + 30, 10, 24);
    ctx.fillStyle = '#6e6755'; ctx.fillRect(px + 20, py + 52, 24, 6);
    ctx.fillStyle = '#3a2f1a'; ctx.fillRect(px + 23, py + 12, 18, 20);
    ctx.fillStyle = '#ffc966'; ctx.fillRect(px + 26, py + 15, 12, 14);
    ctx.fillStyle = '#fff3c4'; ctx.fillRect(px + 29, py + 18, 6, 8);
    ctx.fillStyle = '#3a2f1a';
    ctx.beginPath(); ctx.moveTo(px + 20, py + 13); ctx.lineTo(px + 32, py + 4); ctx.lineTo(px + 44, py + 13); ctx.closePath(); ctx.fill();
  } else if (kind === 'bridge') {
    ctx.fillStyle = '#5d7fb8'; ctx.fillRect(px, py, s, s);
    ctx.fillStyle = a;
    for (let i = 0; i < 4; i += 1) ctx.fillRect(px + 2, py + 6 + i * 15, s - 4, 11);
    ctx.strokeStyle = 'rgba(60,40,20,0.8)'; ctx.lineWidth = 2;
    for (let i = 0; i < 4; i += 1) ctx.strokeRect(px + 2, py + 6 + i * 15, s - 4, 11);
    ctx.strokeStyle = '#d8c9a0'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px + 3, py + 2); ctx.lineTo(px + 3, py + s - 2);
    ctx.moveTo(px + s - 3, py + 2); ctx.lineTo(px + s - 3, py + s - 2); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(10,14,34,0.35)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
}

/** One unit, drawn as a chibi figure whose gear names its class at a glance. */
export function drawUnitFigure(ctx, unit, cx, cy, scale = 1, time = 0, opts = {}) {
  const def = unit.def || CLASSES[unit.classKey];
  const foe = def.side === 'foe';
  const bob = opts.still ? 0 : Math.sin(time * 2.6 + (unit.bobSeed || 0)) * 1.6;
  const big = def.boss ? 1.55 : def.silhouette === 'bulk-fists' || def.silhouette === 'tower-shield-horns' ? 1.18 : 1;
  const s = scale * big;
  ctx.save();
  ctx.translate(cx, cy + bob * scale);
  ctx.scale((unit.facing || 1) * s, s);
  if (opts.dim) ctx.globalAlpha = 0.55;
  // Ground shadow + team ring.
  ctx.fillStyle = 'rgba(6,8,20,0.4)';
  ctx.beginPath(); ctx.ellipse(0, 24 - bob, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = foe ? PALETTE.foe : PALETTE.ally; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(0, 24 - bob, 18, 6.5, 0, 0, Math.PI * 2); ctx.stroke();
  const body = def.color, trim = def.trim;
  const skin = foe ? '#3a2b3d' : '#f2c79b';
  // Wings behind the body for flyers.
  if (def.silhouette === 'wings-daggers' || def.silhouette === 'bat-wings') {
    const flap = Math.sin(time * 9 + (unit.bobSeed || 0)) * 5;
    ctx.fillStyle = foe ? '#2c3468' : 'rgba(230,168,255,0.85)';
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(dir * 6, -6); ctx.lineTo(dir * 30, -20 - flap); ctx.lineTo(dir * 24, -4);
      ctx.lineTo(dir * 30, 2 - flap * 0.5); ctx.lineTo(dir * 8, 8); ctx.closePath(); ctx.fill();
    }
  }
  if (def.boss) {
    // The Drowned Bell: a great bronze bell with a clapper mouth and one eye.
    const grad = ctx.createLinearGradient(-20, -34, 20, 24);
    grad.addColorStop(0, '#e8c87a'); grad.addColorStop(0.55, '#c39a45'); grad.addColorStop(1, '#8a6a2c');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(-7, -36); ctx.quadraticCurveTo(-20, -30, -21, -6);
    ctx.quadraticCurveTo(-22, 12, -27, 20); ctx.lineTo(27, 20);
    ctx.quadraticCurveTo(22, 12, 21, -6); ctx.quadraticCurveTo(20, -30, 7, -36);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#5e4718'; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.fillStyle = '#5e4718'; ctx.fillRect(-27, 15, 54, 5);
    ctx.beginPath(); ctx.arc(0, 26, 7, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(94,71,24,0.7)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, -8, 15, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.fillStyle = '#ff5d5d'; ctx.beginPath(); ctx.arc(0, -16, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(0, -16, 1.8, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a6a2c'; ctx.fillRect(-4, -44, 8, 9);
    ctx.restore();
    return;
  }
  // Cloak / body trapezoid.
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-11, 22); ctx.lineTo(-8, -8); ctx.quadraticCurveTo(0, -14, 8, -8);
  ctx.lineTo(11, 22); ctx.quadraticCurveTo(0, 26, -11, 22); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(10,14,34,0.55)'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = trim; ctx.fillRect(-8, 8, 16, 3.4); // belt / sash
  // Head.
  ctx.fillStyle = skin;
  ctx.beginPath(); ctx.arc(0, -17, 8.6, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(10,14,34,0.4)'; ctx.lineWidth = 1.2; ctx.stroke();
  // Eyes: wardens look forward, the Ashen glow.
  ctx.fillStyle = foe ? '#ff6a5d' : '#1c2138';
  ctx.beginPath(); ctx.arc(3.4, -17, foe ? 1.9 : 1.5, 0, Math.PI * 2); ctx.fill();
  if (foe) { ctx.fillStyle = 'rgba(255,106,93,0.35)'; ctx.beginPath(); ctx.arc(3.4, -17, 4, 0, Math.PI * 2); ctx.fill(); }

  const kind = def.silhouette;
  ctx.lineCap = 'round';
  if (kind === 'plume-sword-shield') {
    ctx.fillStyle = '#dfe9ff'; ctx.beginPath(); ctx.arc(0, -20, 9, Math.PI, 0); ctx.fill(); // helm
    ctx.strokeStyle = PALETTE.ember; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-2, -28); ctx.quadraticCurveTo(-12, -34, -15, -24); ctx.stroke(); // plume
    ctx.strokeStyle = '#eef4ff'; ctx.lineWidth = 3.4; // sword
    ctx.beginPath(); ctx.moveTo(12, 2); ctx.lineTo(24, -14); ctx.stroke();
    ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(9, 0); ctx.lineTo(15, 5); ctx.stroke();
    ctx.fillStyle = '#2470c9'; // shield
    ctx.beginPath(); ctx.moveTo(-20, -6); ctx.lineTo(-9, -9); ctx.lineTo(-9, 8); ctx.quadraticCurveTo(-14, 16, -20, 10); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = PALETTE.goldBright; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = PALETTE.goldBright; ctx.beginPath(); ctx.arc(-14.5, 0, 3, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'hood-bow') {
    ctx.fillStyle = '#2c6b4a';
    ctx.beginPath(); ctx.moveTo(-10, -12); ctx.quadraticCurveTo(-11, -28, 1, -29); ctx.quadraticCurveTo(11, -26, 9, -13);
    ctx.quadraticCurveTo(0, -20, -10, -12); ctx.fill(); // hood
    ctx.strokeStyle = '#8a5a2e'; ctx.lineWidth = 3.2; // bow
    ctx.beginPath(); ctx.arc(13, -2, 17, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(243,229,195,0.9)'; ctx.lineWidth = 1.3;
    const bx = 13 + Math.cos(1.25) * 17, by = Math.sin(1.25) * 17;
    ctx.beginPath(); ctx.moveTo(bx, -2 - by); ctx.lineTo(bx, -2 + by); ctx.stroke();
    ctx.strokeStyle = '#d8c9a0'; ctx.lineWidth = 2; // arrow
    ctx.beginPath(); ctx.moveTo(2, -2); ctx.lineTo(26, -2); ctx.stroke();
    ctx.fillStyle = PALETTE.gold; ctx.beginPath(); ctx.arc(-11, 4, 3.4, 0, Math.PI * 2); ctx.fill(); // lantern
  } else if (kind === 'tall-hat-staff') {
    ctx.fillStyle = '#7a3b1e'; // tall hat
    ctx.beginPath(); ctx.moveTo(-10, -21); ctx.lineTo(3, -46); ctx.quadraticCurveTo(9, -40, 7, -21); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#5e2c14'; ctx.fillRect(-13, -23, 26, 4.4);
    ctx.fillStyle = PALETTE.goldBright; ctx.beginPath(); ctx.arc(3, -45, 2.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#6e4520'; ctx.lineWidth = 3.4; // staff
    ctx.beginPath(); ctx.moveTo(14, 20); ctx.lineTo(17, -26); ctx.stroke();
    const glow = ctx.createRadialGradient(17, -30, 1, 17, -30, 15);
    glow.addColorStop(0, 'rgba(255,190,90,0.95)'); glow.addColorStop(1, 'rgba(255,122,60,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(17, -30, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffb37a'; ctx.beginPath(); ctx.arc(17, -30, 4.6, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'halo-lantern') {
    ctx.strokeStyle = PALETTE.goldBright; ctx.lineWidth = 2.6; // halo
    ctx.beginPath(); ctx.ellipse(0, -30, 9, 3.2, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#e8fff8'; // veil
    ctx.beginPath(); ctx.moveTo(-9, -20); ctx.quadraticCurveTo(0, -30, 9, -20); ctx.lineTo(11, 4); ctx.lineTo(6, 2); ctx.lineTo(6, -14);
    ctx.quadraticCurveTo(0, -19, -6, -14); ctx.lineTo(-6, 2); ctx.lineTo(-11, 4); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#3a2f1a'; ctx.lineWidth = 2.4; // lantern pole
    ctx.beginPath(); ctx.moveTo(13, 18); ctx.lineTo(15, -14); ctx.stroke();
    ctx.fillStyle = '#3a2f1a'; ctx.fillRect(9, -26, 13, 14);
    ctx.fillStyle = '#a8ffe0'; ctx.fillRect(11.5, -23.5, 8, 9);
    ctx.fillStyle = '#ffffff'; ctx.fillRect(14, -22, 3, 6);
  } else if (kind === 'tower-shield-horns') {
    ctx.strokeStyle = '#e8e2d0'; ctx.lineWidth = 4; // horns
    ctx.beginPath(); ctx.moveTo(-7, -24); ctx.quadraticCurveTo(-17, -28, -18, -18); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(7, -24); ctx.quadraticCurveTo(17, -28, 18, -18); ctx.stroke();
    ctx.fillStyle = '#39406e'; ctx.beginPath(); ctx.arc(0, -20, 9.4, Math.PI, 0); ctx.fill();
    ctx.fillStyle = '#8fa3e8'; // tower shield
    roundRect(ctx, -6, -12, 26, 36, 5); ctx.fill();
    ctx.strokeStyle = '#dfe9ff'; ctx.lineWidth = 2.6; ctx.stroke();
    ctx.strokeStyle = 'rgba(36,48,110,0.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(7, -12); ctx.lineTo(7, 24); ctx.moveTo(-6, 4); ctx.lineTo(20, 4); ctx.stroke();
    ctx.fillStyle = PALETTE.goldBright; ctx.beginPath(); ctx.arc(7, 4, 4, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'wings-daggers') {
    ctx.fillStyle = '#5e2c7a'; // cap + scarf
    ctx.beginPath(); ctx.arc(0, -20, 9, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = '#e6a8ff'; ctx.lineWidth = 4.4;
    ctx.beginPath(); ctx.moveTo(-4, -11); ctx.quadraticCurveTo(-18, -6, -20, 4); ctx.stroke();
    ctx.strokeStyle = '#eef4ff'; ctx.lineWidth = 2.8; // daggers
    ctx.beginPath(); ctx.moveTo(11, 4); ctx.lineTo(22, -4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-11, 6); ctx.lineTo(-20, 12); ctx.stroke();
  } else if (kind === 'horns-claws') {
    ctx.strokeStyle = '#2b1214'; ctx.lineWidth = 4; // horns
    ctx.beginPath(); ctx.moveTo(-6, -24); ctx.quadraticCurveTo(-14, -34, -10, -38); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, -24); ctx.quadraticCurveTo(14, -34, 10, -38); ctx.stroke();
    ctx.strokeStyle = '#ffb37a'; ctx.lineWidth = 2.6; // claws
    for (const dir of [-1, 1]) for (let i = 0; i < 3; i += 1) {
      ctx.beginPath(); ctx.moveTo(dir * 12, 6 + i * 3); ctx.lineTo(dir * 21, 2 + i * 4); ctx.stroke();
    }
    ctx.fillStyle = '#ffd97a'; ctx.beginPath(); ctx.arc(0, -4, 3.6, 0, Math.PI * 2); ctx.fill(); // ember heart
  } else if (kind === 'bulk-fists') {
    ctx.fillStyle = body; // huge shoulders and fists
    ctx.beginPath(); ctx.arc(-15, -8, 10, 0, Math.PI * 2); ctx.arc(15, -8, 10, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#8a3030';
    ctx.beginPath(); ctx.arc(-19, 12, 8.6, 0, Math.PI * 2); ctx.arc(19, 12, 8.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = 'rgba(255,150,80,0.9)'; ctx.lineWidth = 2; // magma cracks
    ctx.beginPath(); ctx.moveTo(-6, -2); ctx.lineTo(-2, 6); ctx.lineTo(-7, 14);
    ctx.moveTo(6, 0); ctx.lineTo(3, 9); ctx.stroke();
    ctx.fillStyle = '#2b1214'; ctx.fillRect(-8, -27, 16, 5); // brow ridge
  } else if (kind === 'hood-orb') {
    ctx.fillStyle = '#3d2260';
    ctx.beginPath(); ctx.moveTo(-11, -10); ctx.quadraticCurveTo(-12, -30, 2, -31); ctx.quadraticCurveTo(12, -28, 10, -11);
    ctx.quadraticCurveTo(0, -19, -11, -10); ctx.fill();
    const glow = ctx.createRadialGradient(16, -6, 1, 16, -6, 14);
    glow.addColorStop(0, 'rgba(190,130,255,0.95)'); glow.addColorStop(1, 'rgba(140,80,220,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(16, -6, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#d8b8ff'; ctx.beginPath(); ctx.arc(16, -6, 4.6, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#a8e063'; ctx.lineWidth = 2.2; // venom vial
    ctx.beginPath(); ctx.moveTo(-13, 2); ctx.lineTo(-13, 12); ctx.stroke();
    ctx.fillStyle = '#a8e063'; ctx.beginPath(); ctx.arc(-13, 13, 3, 0, Math.PI * 2); ctx.fill();
  } else if (kind === 'bat-wings') {
    ctx.fillStyle = '#232a52'; // ears
    ctx.beginPath(); ctx.moveTo(-8, -22); ctx.lineTo(-11, -34); ctx.lineTo(-2, -26); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(8, -22); ctx.lineTo(11, -34); ctx.lineTo(2, -26); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffffff'; // fangs
    ctx.beginPath(); ctx.moveTo(2, -11); ctx.lineTo(4.4, -11); ctx.lineTo(3.2, -6); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(6, -11); ctx.lineTo(8.4, -11); ctx.lineTo(7.2, -6); ctx.closePath(); ctx.fill();
  } else if (kind === 'cracked-statue') {
    ctx.fillStyle = '#7d859c'; // stone helm with crest
    ctx.beginPath(); ctx.arc(0, -19, 10, Math.PI, 0); ctx.fill();
    ctx.fillRect(-10, -20, 20, 4);
    ctx.strokeStyle = PALETTE.ember; ctx.lineWidth = 2.2; // glowing cracks
    ctx.beginPath(); ctx.moveTo(-5, -8); ctx.lineTo(-1, 2); ctx.lineTo(-6, 12);
    ctx.moveTo(6, -4); ctx.lineTo(3, 6); ctx.lineTo(8, 16); ctx.stroke();
    ctx.strokeStyle = '#c9d2e8'; ctx.lineWidth = 4; // greatsword
    ctx.beginPath(); ctx.moveTo(13, 14); ctx.lineTo(22, -18); ctx.stroke();
    ctx.strokeStyle = '#5e4718'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(9, 10); ctx.lineTo(17, 16); ctx.stroke();
  }
  if (unit.flash > 0) {
    ctx.globalAlpha = Math.min(0.75, unit.flash);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(0, -4, 17, 27, 0, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = opts.dim ? 0.55 : 1;
  }
  ctx.restore();
}

function drawUnitOverlays(ctx, unit, cx, cy, view) {
  const w = 46, x = cx - w / 2, y = cy - 52;
  ctx.fillStyle = 'rgba(8,10,24,0.78)';
  roundRect(ctx, x - 1.5, y - 1.5, w + 3, 9, 4); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = unit.side === 'ally' ? PALETTE.good : PALETTE.foe;
  if (frac > 0) { roundRect(ctx, x, y, Math.max(4, w * frac), 6, 3); ctx.fill(); }
  if (unit.shield > 0) {
    ctx.fillStyle = PALETTE.ally;
    roundRect(ctx, x, y, Math.min(w, unit.shield * 2.2), 2.6, 1.3); ctx.fill();
  }
  text(ctx, unit.hp + '', cx, y + 3, '800 10px "Segoe UI", sans-serif', '#ffffff', 'center');
  // Status pips under the bar.
  const active = Object.keys(STATUS).filter((k) => k !== 'shield' && hasStatus(unit, k));
  if (unit.shield > 0) active.push('shield');
  active.forEach((status, i) => {
    const px = cx - (active.length - 1) * 11 + i * 22;
    ctx.fillStyle = STATUS[status].color;
    roundRect(ctx, px - 10, y + 10, 20, 11, 5); ctx.fill();
    text(ctx, STATUS[status].label.slice(0, 3), px, y + 16, '800 8px "Segoe UI", sans-serif', '#141830', 'center');
  });
  if (view.battle?.active === unit) {
    const bounce = Math.sin(view.time * 5) * 3;
    ctx.fillStyle = PALETTE.goldBright;
    ctx.beginPath();
    ctx.moveTo(cx - 9, y - 16 + bounce); ctx.lineTo(cx + 9, y - 16 + bounce); ctx.lineTo(cx, y - 5 + bounce);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(255,217,122,0.85)'; ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(cx, cy + 25, 24, 8.5, 0, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawBoard(ctx, view) {
  const battle = view.battle;
  // Island underside: a rocky keel below the board.
  ctx.fillStyle = 'rgba(24,20,48,0.9)';
  ctx.beginPath();
  ctx.moveTo(BOARD.x + 30, BOARD.y + BOARD.rows * BOARD.tile);
  ctx.lineTo(BOARD.x + BOARD.cols * BOARD.tile - 30, BOARD.y + BOARD.rows * BOARD.tile);
  ctx.lineTo(BOARD.x + BOARD.cols * BOARD.tile / 2 + 60, BOARD.y + BOARD.rows * BOARD.tile + 26);
  ctx.lineTo(BOARD.x + BOARD.cols * BOARD.tile / 2 - 90, BOARD.y + BOARD.rows * BOARD.tile + 22);
  ctx.closePath(); ctx.fill();
  for (let y = 0; y < BOARD.rows; y += 1) for (let x = 0; x < BOARD.cols; x += 1) {
    drawTerrainTile(ctx, battle.terrain[y][x], x, y, view.time);
  }
  const tileRect = (x, y, fill, edge, width = 2) => {
    const px = BOARD.x + x * BOARD.tile, py = BOARD.y + y * BOARD.tile;
    if (fill) { ctx.fillStyle = fill; ctx.fillRect(px + 1, py + 1, BOARD.tile - 2, BOARD.tile - 2); }
    if (edge) { ctx.strokeStyle = edge; ctx.lineWidth = width; ctx.strokeRect(px + 2, py + 2, BOARD.tile - 4, BOARD.tile - 4); }
  };
  if (view.dangerTiles) {
    for (const k of view.dangerTiles) {
      const [x, y] = k.split(',').map(Number);
      tileRect(x, y, 'rgba(255,60,60,0.16)', null);
    }
  }
  if (view.moveTiles) {
    for (const tile of view.moveTiles.values()) {
      if (battle.active && tile.x === battle.active.x && tile.y === battle.active.y) continue;
      tileRect(tile.x, tile.y, PALETTE.moveFill, PALETTE.moveEdge, 1.6);
      const c = tileCenter(tile.x, tile.y);
      ctx.fillStyle = 'rgba(220,244,255,0.95)';
      ctx.beginPath(); ctx.arc(c.x, c.y + 20, 3.6, 0, Math.PI * 2); ctx.fill();
      text(ctx, tile.cost + '', c.x + 22, c.y - 20, '800 11px "Segoe UI", sans-serif', 'rgba(220,244,255,0.9)', 'center');
    }
  }
  if (view.attackTiles) {
    for (const tile of view.attackTiles) tileRect(tile.x, tile.y, null, 'rgba(255,93,93,0.75)', 2.4);
  }
  if (view.healTiles) {
    for (const tile of view.healTiles) tileRect(tile.x, tile.y, PALETTE.healFill, 'rgba(140,255,190,0.8)', 2.4);
  }
  if (view.aoeTiles) {
    for (const tile of view.aoeTiles) tileRect(tile.x, tile.y, PALETTE.aoeFill, PALETTE.aoeEdge, 2.6);
  }
  if (view.pathPreview?.length > 1) {
    ctx.strokeStyle = PALETTE.cursor; ctx.lineWidth = 3.4; ctx.lineCap = 'round'; ctx.setLineDash([1, 9]);
    ctx.beginPath();
    view.pathPreview.forEach((tile, i) => {
      const c = tileCenter(tile.x, tile.y);
      if (i === 0) ctx.moveTo(c.x, c.y); else ctx.lineTo(c.x, c.y);
    });
    ctx.stroke(); ctx.setLineDash([]);
  }
  if (view.cursor) tileRect(view.cursor.x, view.cursor.y, null, PALETTE.cursor, 3);
  if (view.hoverTile && (!view.cursor || view.hoverTile.x !== view.cursor.x || view.hoverTile.y !== view.cursor.y)) {
    tileRect(view.hoverTile.x, view.hoverTile.y, 'rgba(255,255,255,0.13)', 'rgba(255,255,255,0.65)', 2);
  }
  // Board frame.
  ctx.strokeStyle = PALETTE.gold; ctx.lineWidth = 3;
  ctx.strokeRect(BOARD.x - 2, BOARD.y - 2, BOARD.cols * BOARD.tile + 4, BOARD.rows * BOARD.tile + 4);
  ctx.strokeStyle = 'rgba(16,20,43,0.9)'; ctx.lineWidth = 1.4;
  ctx.strokeRect(BOARD.x - 5, BOARD.y - 5, BOARD.cols * BOARD.tile + 10, BOARD.rows * BOARD.tile + 10);
  // Units, back row first so front units overlap correctly.
  const units = livingUnits(battle).slice().sort((a, b) => a.drawY - b.drawY);
  for (const unit of units) {
    const cx = BOARD.x + unit.drawX * BOARD.tile + BOARD.tile / 2;
    const cy = BOARD.y + unit.drawY * BOARD.tile + BOARD.tile / 2 + 4;
    drawUnitFigure(ctx, unit, cx, cy, 1, view.time, { dim: unit.doneRound && battle.active !== unit });
  }
  for (const unit of units) {
    const cx = BOARD.x + unit.drawX * BOARD.tile + BOARD.tile / 2;
    const cy = BOARD.y + unit.drawY * BOARD.tile + BOARD.tile / 2 + 4;
    drawUnitOverlays(ctx, unit, cx, cy, view);
  }
  // Particles and floating combat text.
  for (const p of view.particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const floater of view.floaters) {
    ctx.globalAlpha = Math.min(1, floater.life * 1.6);
    ctx.font = '800 19px "Segoe UI", sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,12,28,0.85)';
    ctx.strokeText(floater.text, floater.x, floater.y);
    ctx.fillStyle = floater.color;
    ctx.fillText(floater.text, floater.x, floater.y);
  }
  ctx.globalAlpha = 1;
}

function drawTurnOrder(ctx, view) {
  const battle = view.battle;
  panelBox(ctx, 16, 58, 768, 46, 'rgba(20,26,56,0.92)');
  text(ctx, 'TURN ORDER', 28, 81, FONT.tiny, PALETTE.parchmentDim);
  const upcoming = battle.order.slice(battle.turnIndex).filter((u) => u.alive);
  const wrapped = battle.order.slice(0, battle.turnIndex).filter((u) => u.alive);
  const chips = [...upcoming, ...wrapped].slice(0, 12);
  chips.forEach((unit, i) => {
    const x = 104 + i * 56, y = 62, w = 50, h = 38;
    const isNow = i === 0 && battle.active === unit;
    roundRect(ctx, x, y, w, h, 8);
    ctx.fillStyle = isNow ? 'rgba(242,182,79,0.28)' : 'rgba(36,45,92,0.9)';
    ctx.fill();
    ctx.strokeStyle = isNow ? PALETTE.goldBright : unit.side === 'ally' ? PALETTE.allyDeep : PALETTE.foeDeep;
    ctx.lineWidth = isNow ? 2.6 : 1.6; ctx.stroke();
    drawUnitFigure(ctx, { ...unit, flash: 0 }, x + w / 2, y + 23, 0.5, view.time, { still: true });
    text(ctx, unit.def.short, x + w / 2, y + h - 5, '800 8.5px "Segoe UI", sans-serif',
      unit.side === 'ally' ? '#a8dcff' : '#ffb0b0', 'center');
    if (isNow) {
      ctx.fillStyle = PALETTE.gold;
      roundRect(ctx, x + w / 2 - 15, y + 2, 30, 12, 6); ctx.fill();
      text(ctx, 'NOW', x + w / 2, y + 8.5, '800 9px "Segoe UI", sans-serif', '#3a2a08', 'center');
    }
  });
  if (battle.active?.side === 'foe') {
    text(ctx, 'Enemy acting...', 772, 81, FONT.small, PALETTE.bad, 'right');
  }
}

function drawUnitCard(ctx, view, x, y, w) {
  const unit = view.inspected || view.battle.active;
  panelBox(ctx, x, y, w, 128);
  if (!unit) { text(ctx, 'No unit selected', x + 16, y + 24, FONT.body, PALETTE.parchmentDim); return; }
  drawUnitFigure(ctx, { ...unit, flash: 0 }, x + 46, y + 62, 1.15, view.time, { still: true });
  const tx = x + 96;
  text(ctx, unit.name, tx, y + 24, FONT.heading, unit.side === 'ally' ? '#a8dcff' : '#ffb0b0');
  const terrain = TERRAIN[terrainAt(view.battle, unit.x, unit.y)];
  text(ctx, terrain.name + (terrain.cover ? '  ·  cover -' + terrain.cover + '% to be hit' : '') +
    (terrain.height ? '  ·  high ground' : ''), tx, y + 46, FONT.small, PALETTE.parchmentDim);
  // HP bar with numbers.
  const barW = w - 116;
  ctx.fillStyle = 'rgba(8,10,24,0.8)'; roundRect(ctx, tx, y + 58, barW, 14, 7); ctx.fill();
  const frac = Math.max(0, unit.hp / unit.maxHp);
  ctx.fillStyle = unit.side === 'ally' ? PALETTE.good : PALETTE.foe;
  if (frac > 0) { roundRect(ctx, tx, y + 58, Math.max(8, barW * frac), 14, 7); ctx.fill(); }
  text(ctx, 'HP ' + unit.hp + ' / ' + unit.maxHp + (unit.shield ? '  (+' + unit.shield + ' shield)' : ''),
    tx + barW / 2, y + 65, '800 12px "Segoe UI", sans-serif', '#ffffff', 'center');
  const stats = 'MOVE ' + unit.def.move + '   RANGE ' + unit.def.range[0] + '-' + unit.def.range[1] +
    '   DMG ' + unit.def.damage + '   ARMOR ' + unit.def.armor + '   CRIT ' + unit.def.crit + '%';
  text(ctx, stats, tx, y + 88, '700 13px "Segoe UI", sans-serif', PALETTE.parchment);
  const ability = unit.def.ability;
  text(ctx, '★ ' + ability.name + (unit.cooldown > 0 ? '  (ready in ' + unit.cooldown + ')' : '  (ready)'),
    tx, y + 108, FONT.small, unit.cooldown > 0 ? PALETTE.parchmentDim : PALETTE.goldBright);
  const statuses = Object.keys(STATUS).filter((k) => k !== 'shield' && hasStatus(unit, k));
  if (statuses.length) {
    text(ctx, statuses.map((k) => STATUS[k].label).join(' · '), x + w - 14, y + 24, FONT.tiny, PALETTE.warn, 'right');
  }
}

function drawForecast(ctx, view, x, y, w) {
  panelBox(ctx, x, y, w, 150, 'rgba(46,32,58,0.96)');
  const { preview, previewTarget, previewAttacker, previewAbility } = view;
  text(ctx, 'DAMAGE FORECAST', x + 16, y + 20, FONT.tiny, PALETTE.goldBright);
  if (!preview || !previewTarget) {
    wrapText(ctx, view.forecastHint || 'Hover an enemy in range to preview the shot before you commit.',
      x + 16, y + 48, w - 32, 20, FONT.small, PALETTE.parchmentDim);
    return;
  }
  text(ctx, (previewAbility ? previewAbility.name : 'Attack') + ' → ' + previewTarget.name,
    x + 16, y + 44, FONT.body, PALETTE.parchment);
  text(ctx, preview.hit + '%', x + 16, y + 84, '800 40px Georgia, serif',
    preview.hit >= 75 ? PALETTE.good : preview.hit >= 50 ? PALETTE.warn : PALETTE.bad);
  text(ctx, 'to hit', x + 104, y + 92, FONT.small, PALETTE.parchmentDim);
  text(ctx, preview.damage + ' dmg', x + 176, y + 84, '800 30px Georgia, serif', PALETTE.parchment);
  text(ctx, 'crit ' + preview.crit + '%', x + 300, y + 92, FONT.small, PALETTE.parchmentDim);
  if (preview.kill) text(ctx, '☠ LETHAL', x + w - 16, y + 84, '800 18px "Segoe UI", sans-serif', PALETTE.bad, 'right');
  let ly = y + 112;
  for (const [label, value] of preview.lines.slice(0, 3)) {
    text(ctx, label, x + 16, ly, FONT.tiny, PALETTE.parchmentDim);
    text(ctx, value, x + 190, ly, FONT.tiny, PALETTE.parchment);
    ly += 15;
  }
  const targetHp = previewTarget.hp + previewTarget.shield;
  text(ctx, 'Target HP ' + targetHp + ' → ' + Math.max(0, targetHp - preview.damage),
    x + w - 16, y + 128, FONT.small, PALETTE.warn, 'right');
}

function drawPanel(ctx, view) {
  const battle = view.battle;
  const x = PANEL.x, w = PANEL.width;
  panelBox(ctx, x, 58, w, 46, 'rgba(20,26,56,0.92)');
  text(ctx, 'OBJECTIVE', x + 16, 74, FONT.tiny, PALETTE.parchmentDim);
  text(ctx, battle.mission.objective, x + 16, 93, FONT.body, PALETTE.goldBright);
  const foes = livingUnits(battle, 'foe').length, allies = livingUnits(battle, 'ally').length;
  text(ctx, 'Wardens ' + allies + '  ·  Ashen ' + foes, x + w - 16, 83, FONT.small, PALETTE.parchment, 'right');
  drawUnitCard(ctx, view, x, 112, w);
  drawForecast(ctx, view, x, 248, w);
  // Combat log.
  panelBox(ctx, x, 584, w, 104, 'rgba(16,20,43,0.92)');
  text(ctx, 'BATTLE LOG', x + 16, 600, FONT.tiny, PALETTE.parchmentDim);
  const lines = battle.log.slice(-4);
  lines.forEach((entry, i) => {
    const color = entry.tone === 'good' ? PALETTE.good : entry.tone === 'bad' ? PALETTE.bad
      : entry.tone === 'gold' ? PALETTE.goldBright : entry.tone === 'warn' ? PALETTE.warn : PALETTE.parchmentDim;
    const clipped = entry.text.length > 62 ? entry.text.slice(0, 61) + '…' : entry.text;
    text(ctx, clipped, x + 16, 620 + i * 17, FONT.small, color);
  });
}

function drawButtons(ctx, view) {
  for (const button of view.buttons) {
    const hover = view.hoverButton === button.id;
    roundRect(ctx, button.x, button.y, button.w, button.h, 10);
    ctx.fillStyle = button.disabled ? 'rgba(36,45,92,0.55)'
      : button.accent ? (hover ? '#ffc966' : PALETTE.gold)
      : hover ? '#33418a' : PALETTE.panelSoft;
    ctx.fill();
    ctx.strokeStyle = button.accent ? PALETTE.goldBright : PALETTE.panelEdge;
    ctx.lineWidth = hover && !button.disabled ? 2.4 : 1.5; ctx.stroke();
    const color = button.disabled ? 'rgba(201,185,143,0.5)' : button.accent ? '#3a2a08' : PALETTE.parchment;
    if (button.sub) {
      text(ctx, button.label, button.x + button.w / 2, button.y + button.h / 2 - 9, FONT.body, color, 'center');
      text(ctx, button.sub, button.x + button.w / 2, button.y + button.h / 2 + 11, FONT.tiny,
        button.accent ? '#6e5212' : PALETTE.parchmentDim, 'center');
    } else {
      text(ctx, button.label, button.x + button.w / 2, button.y + button.h / 2, FONT.body, color, 'center');
    }
    if (button.key) {
      text(ctx, button.key, button.x + 10, button.y + 11, FONT.tiny,
        button.accent ? '#6e5212' : PALETTE.parchmentDim);
    }
  }
}

function drawTopBar(ctx, view) {
  panelBox(ctx, 16, 10, 1248, 42, 'rgba(16,20,43,0.92)');
  text(ctx, 'EMBERLIGHT WARDENS', 30, 31, '700 19px Georgia, serif', PALETTE.goldBright);
  if (view.battle) {
    text(ctx, view.battle.mission.name, 330, 31, FONT.body, PALETTE.parchment);
    text(ctx, 'Round ' + view.battle.round, 700, 31, FONT.body, PALETTE.parchment);
    const active = view.battle.active;
    if (active && view.battle.phase === 'battle') {
      text(ctx, active.side === 'ally' ? 'Your move: ' + active.name : active.name + ' acts',
        800, 31, FONT.body, active.side === 'ally' ? '#a8dcff' : '#ffb0b0');
    }
  }
}

function drawBanner(ctx, view) {
  if (!view.banner) return;
  const alpha = Math.min(1, view.banner.life * 2);
  ctx.save(); ctx.globalAlpha = alpha;
  panelBox(ctx, 240, 300, 560, 84, 'rgba(16,20,43,0.94)');
  text(ctx, view.banner.title, 520, 330, '700 30px Georgia, serif', PALETTE.goldBright, 'center');
  if (view.banner.sub) text(ctx, view.banner.sub, 520, 360, FONT.body, PALETTE.parchment, 'center');
  ctx.restore();
}

function drawHelp(ctx, view) {
  ctx.fillStyle = 'rgba(8,10,24,0.72)'; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panelBox(ctx, 290, 70, 700, 580, 'rgba(20,26,56,0.98)');
  text(ctx, 'How to play', 640, 112, FONT.title, PALETTE.goldBright, 'center');
  const lines = [
    ['Turn order', 'Units act one at a time, fastest first — see the ribbon. On your activation: move once, take one action (attack, ability, or wait), in either order.'],
    ['Move & range', 'Blue tiles are where the active warden can move; red outlines are strike range. Hover any enemy for a damage forecast before you commit.'],
    ['Terrain', 'Lanternwood gives cover (-20% to be hit). High crags grant +10% hit and +2 damage. Ash vents burn. Shrines heal. Walls block sight. Only flyers cross the cloudsea.'],
    ['Abilities', 'Every class has a signature ability on cooldown — stun, burn, area nova, heal+shield, guard taunt, gale dash. Keys 1 attack, 2 ability, 3 wait.'],
    ['Keys', 'Space ends the activation. Tab inspects the next warden. Arrows move the cursor, Enter confirms. D toggles the enemy danger zone. Esc cancels. M mutes. H closes this help.'],
    ['Winning', 'Rout the Ashen host (or silence the Drowned Bell). Finish under par with everyone standing for three stars.'],
  ];
  let y = 156;
  for (const [head, body] of lines) {
    text(ctx, head, 330, y, FONT.body, PALETTE.goldBright);
    y = wrapText(ctx, body, 330, y + 24, 620, 21, FONT.small, PALETTE.parchment) + 14;
  }
}

function drawEndOverlay(ctx, view) {
  const battle = view.battle;
  const victory = battle.phase === 'victory';
  ctx.fillStyle = 'rgba(8,10,24,0.62)'; ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  panelBox(ctx, 340, 150, 600, 400, 'rgba(20,26,56,0.98)');
  text(ctx, victory ? 'VICTORY' : 'THE LANTERNS FALL', 640, 212, FONT.big,
    victory ? PALETTE.goldBright : PALETTE.bad, 'center');
  text(ctx, victory ? battle.mission.short + ' is safe once more.' : 'The Ashen host takes the island... this time.',
    640, 256, FONT.body, PALETTE.parchment, 'center');
  if (victory) {
    const stars = view.stars || 1;
    for (let i = 0; i < 3; i += 1) {
      text(ctx, i < stars ? '★' : '☆', 640 + (i - 1) * 76, 312, '800 58px Georgia, serif',
        i < stars ? PALETTE.gold : 'rgba(201,185,143,0.4)', 'center');
    }
  }
  const stats = [
    ['Rounds', battle.round + '  (par ' + battle.mission.par + ')'],
    ['Ashen defeated', battle.kills + ''],
    ['Wardens standing', livingUnits(battle, 'ally').length + ' / ' + battle.mission.allies.length],
    ['Damage dealt', battle.damageDealt + ''],
  ];
  stats.forEach(([label, value], i) => {
    const y = (victory ? 366 : 330) + i * 32;
    text(ctx, label, 480, y, FONT.body, PALETTE.parchmentDim);
    text(ctx, value, 800, y, FONT.body, PALETTE.parchment, 'right');
  });
}

function drawTitle(ctx, view) {
  // Great lighthouse on the right, beam sweeping the sky.
  const beamAngle = Math.sin(view.time * 0.35) * 0.5 - 0.25;
  ctx.save();
  ctx.translate(1005, 196);
  ctx.rotate(beamAngle);
  const beam = ctx.createLinearGradient(0, 0, -620, 0);
  beam.addColorStop(0, 'rgba(255,220,140,0.34)'); beam.addColorStop(1, 'rgba(255,220,140,0)');
  ctx.fillStyle = beam;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-620, -86); ctx.lineTo(-620, 86); ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = 'rgba(16,20,43,0.92)';
  ctx.beginPath(); ctx.moveTo(920, 640); ctx.lineTo(1090, 640); ctx.lineTo(1040, 716); ctx.lineTo(960, 716); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#e8ddc4';
  ctx.beginPath(); ctx.moveTo(978, 640); ctx.lineTo(986, 250); ctx.lineTo(1024, 250); ctx.lineTo(1032, 640); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.emberDeep;
  for (const [y1, y2] of [[300, 352], [420, 472], [540, 592]]) {
    const t1 = (y1 - 250) / 390, t2 = (y2 - 250) / 390;
    ctx.beginPath();
    ctx.moveTo(986 - 8 * t1, y1); ctx.lineTo(1024 + 8 * t1, y1);
    ctx.lineTo(1024 + 8 * t2, y2); ctx.lineTo(986 - 8 * t2, y2); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#2b2140'; ctx.fillRect(976, 214, 58, 38);
  ctx.fillStyle = '#ffd97a'; ctx.fillRect(986, 220, 38, 26);
  ctx.fillStyle = '#fff3c4'; ctx.fillRect(996, 224, 18, 18);
  ctx.fillStyle = '#2b2140';
  ctx.beginPath(); ctx.moveTo(968, 216); ctx.lineTo(1005, 178); ctx.lineTo(1042, 216); ctx.closePath(); ctx.fill();
  ctx.fillStyle = PALETTE.goldBright; ctx.beginPath(); ctx.arc(1005, 172, 5, 0, Math.PI * 2); ctx.fill();

  text(ctx, 'EMBERLIGHT', 120, 150, '800 84px Georgia, serif', PALETTE.goldBright);
  text(ctx, 'WARDENS', 120, 232, '800 84px Georgia, serif', PALETTE.parchment);
  text(ctx, 'Turn-based tactics on the floating isles', 124, 286, 'italic 600 22px Georgia, serif', '#a8dcff');
  wrapText(ctx, 'Six wardens. Three islands. One drowned bell tolling for the Ashen host. ' +
    'Out-position, out-forecast and out-last them — every shot previewed, every tile a decision.',
    124, 330, 560, 26, FONT.body, PALETTE.parchmentDim);
  // Roster silhouettes along the bottom.
  const roster = ['captain', 'archer', 'mage', 'mender', 'bulwark', 'scout'];
  roster.forEach((cls, i) => {
    const cx = 170 + i * 104;
    drawUnitFigure(ctx, { classKey: cls, def: CLASSES[cls], facing: 1, bobSeed: i * 2, flash: 0 }, cx, 612, 1.05, view.time);
    text(ctx, CLASSES[cls].name.replace('Warden ', '').replace('Lantern ', '').replace('Ember ', '').replace('Tide ', '').replace('Sky ', ''),
      cx, 662, FONT.tiny, PALETTE.parchmentDim, 'center');
  });
  text(ctx, 'Mouse + keyboard · Space ends activation · H for help', 124, 694, FONT.small, PALETTE.parchmentDim);
}

function drawCampaign(ctx, view) {
  text(ctx, 'The Campaign', 640, 74, FONT.title, PALETTE.goldBright, 'center');
  text(ctx, 'Three islands between the Ashen host and the great lighthouse.', 640, 108, FONT.body, PALETTE.parchmentDim, 'center');
  // Winding path between mission nodes.
  ctx.strokeStyle = 'rgba(242,182,79,0.55)'; ctx.lineWidth = 3; ctx.setLineDash([2, 10]); ctx.lineCap = 'round';
  ctx.beginPath();
  view.campaignCards.forEach((card, i) => {
    const cx = card.x + card.w / 2, cy = card.y + 70;
    if (i === 0) ctx.moveTo(cx, cy); else ctx.quadraticCurveTo(cx - 90, cy - 90, cx, cy);
  });
  ctx.stroke(); ctx.setLineDash([]);
  for (const card of view.campaignCards) {
    const hover = view.hoverButton === card.id;
    panelBox(ctx, card.x, card.y, card.w, card.h, hover && !card.locked ? 'rgba(42,52,110,0.97)' : 'rgba(20,26,56,0.95)');
    if (hover && !card.locked) {
      roundRect(ctx, card.x, card.y, card.w, card.h, 12);
      ctx.strokeStyle = PALETTE.goldBright; ctx.lineWidth = 2.4; ctx.stroke();
    }
    // Mini island diorama: terrain strip + the mission's boss/foes.
    const rows = card.mission.rows;
    for (let y = 0; y < 9; y += 1) for (let x = 0; x < 12; x += 1) {
      const glyph = rows[y][x];
      const kind = { '.': 'plain', f: 'forest', h: 'hill', '~': 'water', v: 'vent', '#': 'wall', s: 'shrine', '=': 'bridge' }[glyph] || 'plain';
      ctx.fillStyle = TILE_COLORS[kind][(x + y) % 2];
      ctx.fillRect(card.x + 18 + x * 21, card.y + 18 + y * 15, 20, 14);
    }
    for (const [cls, fx, fy] of card.mission.foes.slice(0, 6)) {
      ctx.fillStyle = PALETTE.foe;
      ctx.beginPath(); ctx.arc(card.x + 28 + fx * 21, card.y + 25 + fy * 15, cls === 'bell' ? 6 : 3.6, 0, Math.PI * 2); ctx.fill();
    }
    for (const [, ax, ay] of card.mission.allies) {
      ctx.fillStyle = PALETTE.ally;
      ctx.beginPath(); ctx.arc(card.x + 28 + ax * 21, card.y + 25 + ay * 15, 3.6, 0, Math.PI * 2); ctx.fill();
    }
    text(ctx, card.mission.name, card.x + 18, card.y + 178, FONT.body, card.locked ? PALETTE.parchmentDim : PALETTE.goldBright);
    wrapText(ctx, card.mission.objective + ' · par ' + card.mission.par + ' rounds · ' +
      card.mission.allies.length + ' wardens vs ' + card.mission.foes.length + ' Ashen',
      card.x + 18, card.y + 204, card.w - 36, 19, FONT.small, PALETTE.parchmentDim);
    if (card.locked) {
      text(ctx, '🔒 Win the previous island to unlock', card.x + 18, card.y + card.h - 24, FONT.small, PALETTE.parchmentDim);
    } else if (card.stars) {
      text(ctx, '★'.repeat(card.stars) + '☆'.repeat(3 - card.stars), card.x + 18, card.y + card.h - 24,
        '800 22px Georgia, serif', PALETTE.gold);
    } else {
      text(ctx, '▶ Play this mission', card.x + 18, card.y + card.h - 24, FONT.small, PALETTE.good);
    }
  }
  text(ctx, 'Skirmish islands are seeded — the same seed always raises the same shore.',
    640, 688, FONT.small, PALETTE.parchmentDim, 'center');
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  function resize() {
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * ratio);
    canvas.height = Math.round(window.innerHeight * ratio);
  }
  window.addEventListener('resize', resize);
  resize();

  function draw(view) {
    const scale = Math.min(canvas.width / VIEW.width, canvas.height / VIEW.height);
    const ox = (canvas.width - VIEW.width * scale) / 2;
    const oy = (canvas.height - VIEW.height * scale) / 2;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0d1128'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(scale, 0, 0, scale, ox, oy);
    if (view.shake > 0) {
      ctx.translate((Math.random() - 0.5) * view.shake, (Math.random() - 0.5) * view.shake);
    }
    drawBackdrop(ctx, view.time);
    if (view.screen === 'title') drawTitle(ctx, view);
    else if (view.screen === 'campaign') drawCampaign(ctx, view);
    else if (view.battle) {
      drawBoard(ctx, view);
      drawTurnOrder(ctx, view);
      drawPanel(ctx, view);
      drawTopBar(ctx, view);
      drawBanner(ctx, view);
      if (view.battle.phase !== 'battle') drawEndOverlay(ctx, view);
    }
    if (view.helpOpen) drawHelp(ctx, view);
    drawButtons(ctx, view);
    view.toLogical = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      const px = (clientX - rect.left) * (canvas.width / rect.width);
      const py = (clientY - rect.top) * (canvas.height / rect.height);
      return { x: (px - ox) / scale, y: (py - oy) / scale };
    };
  }
  return { draw };
}
