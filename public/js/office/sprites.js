// Procedural pixel art: every character and piece of furniture is drawn in code (no image assets).
// Shared by the Phaser office and the DOM (avatars in the sidebar).

export const CHAR_W = 16;
export const CHAR_H = 24;

// Frame layout of a character sheet (one row).
export const FRAMES = {
  idle: [0, 1], walkDown: [2, 3, 4, 5], walkUp: [6, 7, 8, 9], walkSide: [10, 11, 12, 13],
  type: [14, 15], sit: [16], wave: [17, 18],
};
export const FRAME_COUNT = 19;

// Looks for each staff member (by agent code). Unknown agents get a generated look.
export const LOOKS = {
  scout:      { skin: '#e8b48a', hair: '#2b1a12', style: 'ponytail', shirt: '#2fa39a', pants: '#2d3a5a', shoes: '#1d1d24' },
  sales:      { skin: '#c98b5e', hair: '#1a1210', style: 'short',    shirt: '#e2574c', pants: '#2b2f3a', shoes: '#3b2416', beard: true },
  pm:         { skin: '#d9a273', hair: '#5a3fa0', style: 'hijab',    shirt: '#f2f0e9', pants: '#4a4f6a', shoes: '#2a2230' },
  backend:    { skin: '#b97a50', hair: '#0f0f12', style: 'curly',    shirt: '#3d6fd8', pants: '#24262e', shoes: '#111', glasses: true },
  frontend:   { skin: '#f0c39d', hair: '#7b3f1f', style: 'bob',      shirt: '#f2a93b', pants: '#3a4660', shoes: '#f4f4f4' },
  automation: { skin: '#cf956a', hair: '#2a1b12', style: 'spiky',    shirt: '#6cbf4a', pants: '#3a3127', shoes: '#222' },
  design:     { skin: '#e9b993', hair: '#c0392b', style: 'long',     shirt: '#9b59b6', pants: '#2c2c3a', shoes: '#c94f7c' },
  qa:         { skin: '#a8714a', hair: '#3a3a3a', style: 'bald',     shirt: '#7f8c8d', pants: '#2f3542', shoes: '#000', glasses: true, beard: true },
};

const OUTLINE = 'rgba(20,16,28,0.85)';

function shade(hex, amt) {
  const n = parseInt(hex.replace('#', '').padEnd(6, hex.slice(-1)), 16);
  const c = (v) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  const r = c((n >> 16) & 255), g = c((n >> 8) & 255), b = c(n & 255);
  return `rgb(${r},${g},${b})`;
}

export function lookFor(code) {
  if (LOOKS[code]) return LOOKS[code];
  let h = 0;
  for (const ch of String(code)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const pick = (arr) => arr[(h = (h * 1103515245 + 12345) >>> 0) % arr.length];
  return { skin: pick(['#e8b48a', '#c98b5e', '#a8714a', '#f0c39d']), hair: pick(['#1a1210', '#5a3a22', '#c08a3e']),
    style: pick(['short', 'curly', 'bob', 'spiky']), shirt: pick(['#3d6fd8', '#e2574c', '#2fa39a', '#f2a93b']),
    pants: '#2b2f3a', shoes: '#1d1d24' };
}

// ---- tiny pixel buffer --------------------------------------------------------
class Grid {
  constructor(w, h) { this.w = w; this.h = h; this.px = new Array(w * h).fill(null); }
  set(x, y, c) { if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px[y * this.w + x] = c; }
  get(x, y) { return x >= 0 && y >= 0 && x < this.w && y < this.h ? this.px[y * this.w + x] : null; }
  rect(x, y, w, h, c) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.set(x + i, y + j, c); }
  outline(color = OUTLINE) {
    const add = [];
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      if (this.get(x, y)) continue;
      if (this.get(x - 1, y) || this.get(x + 1, y) || this.get(x, y - 1) || this.get(x, y + 1)) add.push([x, y]);
    }
    for (const [x, y] of add) this.set(x, y, color);
  }
  paint(ctx, ox, oy, flip = false) {
    for (let y = 0; y < this.h; y++) for (let x = 0; x < this.w; x++) {
      const c = this.get(x, y);
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(ox + (flip ? this.w - 1 - x : x), oy + y, 1, 1);
    }
  }
}

// ---- characters ---------------------------------------------------------------
function drawHead(g, L, view, by) {
  const skin = L.skin, skinD = shade(skin, -0.12), hair = L.hair, hairL = shade(hair, 0.12);
  const top = 2 + by;
  if (view === 'side') {
    g.rect(5, top, 7, 8, skin);
    g.rect(5, top + 7, 7, 1, skinD);
    g.set(10, top + 4, '#1b1420'); // eye
    g.set(11, top + 6, skinD);
  } else {
    g.rect(4, top, 8, 8, skin);
    g.rect(4, top + 7, 8, 1, skinD);
    if (view === 'front') {
      g.set(6, top + 4, '#1b1420'); g.set(9, top + 4, '#1b1420');
      g.set(5, top + 5, shade(skin, -0.05)); g.set(10, top + 5, shade(skin, -0.05));
      g.rect(7, top + 6, 2, 1, shade(skin, -0.25));
      if (L.glasses) { g.rect(5, top + 4, 2, 1, '#2b2b35'); g.rect(8, top + 4, 2, 1, '#2b2b35'); g.set(7, top + 4, '#2b2b35'); g.set(6, top + 4, '#9fd3ff'); g.set(9, top + 4, '#9fd3ff'); }
      if (L.beard) { g.rect(4, top + 6, 1, 2, shade(hair, 0.05)); g.rect(11, top + 6, 1, 2, shade(hair, 0.05)); g.rect(5, top + 7, 6, 1, shade(hair, 0.05)); }
    }
  }
  // hair
  const s = L.style;
  if (s === 'hijab') {
    const hj = hair, hjD = shade(hair, -0.15);
    if (view === 'front') {
      g.rect(3, top - 1, 10, 3, hj); g.rect(3, top + 2, 1, 8, hj); g.rect(12, top + 2, 1, 8, hj);
      g.rect(4, top + 8, 8, 2, hjD); g.rect(4, top + 2, 1, 1, hj); g.rect(11, top + 2, 1, 1, hj);
      g.rect(5, top - 1, 4, 1, shade(hair, 0.15));
    } else if (view === 'back') {
      g.rect(3, top - 1, 10, 11, hj); g.rect(5, top - 1, 5, 1, shade(hair, 0.15)); g.rect(4, top + 8, 8, 2, hjD);
    } else {
      g.rect(4, top - 1, 8, 3, hj); g.rect(4, top + 2, 3, 8, hj); g.rect(7, top + 8, 4, 2, hjD);
    }
    return;
  }
  if (s === 'bald') {
    if (view !== 'side') { g.rect(4, top + 2, 1, 3, hair); g.rect(11, top + 2, 1, 3, hair); }
    if (view === 'back') g.rect(4, top + 3, 8, 3, hair);
    g.set(view === 'side' ? 7 : 6, top, shade(L.skin, 0.12));
    return;
  }
  if (view === 'front') {
    g.rect(4, top - 1, 8, 3, hair); g.rect(3, top, 1, 4, hair); g.rect(12, top, 1, 4, hair); g.rect(5, top - 1, 3, 1, hairL);
    if (s === 'spiky') { g.set(5, top - 2, hair); g.set(8, top - 2, hair); g.set(10, top - 2, hair); }
    if (s === 'curly') { g.rect(3, top - 1, 10, 2, hair); g.set(4, top - 2, hair); g.set(7, top - 2, hair); g.set(10, top - 2, hair); g.set(3, top + 4, hair); g.set(12, top + 4, hair); }
    if (s === 'bob') { g.rect(3, top + 2, 1, 6, hair); g.rect(12, top + 2, 1, 6, hair); g.rect(4, top + 2, 2, 1, hair); }
    if (s === 'long') { g.rect(3, top + 2, 1, 10, hair); g.rect(12, top + 2, 1, 10, hair); g.rect(4, top + 2, 3, 1, hair); }
    if (s === 'ponytail') { g.rect(4, top + 2, 2, 1, hair); }
  } else if (view === 'back') {
    g.rect(3, top - 1, 10, 7, hair); g.rect(5, top - 1, 4, 1, hairL);
    if (s === 'long') g.rect(3, top + 6, 10, 6, hair);
    if (s === 'bob') g.rect(3, top + 6, 10, 2, hair);
    if (s === 'ponytail') { g.rect(7, top + 6, 2, 5, hair); g.rect(7, top + 6, 2, 1, '#e2574c'); }
    if (s === 'curly' || s === 'spiky') { g.set(4, top - 2, hair); g.set(8, top - 2, hair); g.set(11, top - 2, hair); }
  } else {
    g.rect(5, top - 1, 7, 3, hair); g.rect(4, top, 3, 5, hair); g.rect(6, top - 1, 3, 1, hairL);
    if (s === 'long') g.rect(4, top + 5, 3, 7, hair);
    if (s === 'bob') g.rect(4, top + 5, 3, 3, hair);
    if (s === 'ponytail') { g.rect(2, top + 3, 2, 5, hair); g.set(4, top + 3, '#e2574c'); }
    if (s === 'spiky' || s === 'curly') { g.set(6, top - 2, hair); g.set(9, top - 2, hair); }
  }
}

function drawBody(g, L, view, opts) {
  const { by = 0, legs = 'stand', arms = 'down', armSwing = 0 } = opts;
  const shirt = L.shirt, shirtD = shade(shirt, -0.15), skin = L.skin, pants = L.pants, shoes = L.shoes;
  const t = 11 + by;
  if (view === 'side') {
    g.rect(7, t - 1, 2, 1, shade(skin, -0.12));
    g.rect(6, t, 5, 7, shirt); g.rect(6, t + 6, 5, 1, shirtD);
    // arm swinging
    g.rect(8 + armSwing, t + 1, 2, 5, shirtD); g.rect(8 + armSwing, t + 6, 2, 1, skin);
    if (legs === 'stand') { g.rect(7, t + 7, 3, 4, pants); g.rect(7, t + 11, 4, 1, shoes); }
    else if (legs === 'a') { g.rect(5, t + 7, 3, 4, pants); g.rect(5, t + 11, 3, 1, shoes); g.rect(9, t + 7, 3, 3, shade(pants, -0.1)); g.rect(10, t + 10, 3, 1, shoes); }
    else { g.rect(9, t + 7, 3, 4, pants); g.rect(9, t + 11, 3, 1, shoes); g.rect(5, t + 7, 3, 3, shade(pants, -0.1)); g.rect(4, t + 10, 3, 1, shoes); }
    return;
  }
  g.rect(7, t - 1, 2, 1, shade(skin, -0.12));
  g.rect(4, t, 8, 7, shirt); g.rect(4, t + 6, 8, 1, shirtD);
  if (view === 'front') { g.set(7, t, shade(shirt, 0.2)); g.set(8, t, shade(shirt, 0.2)); g.set(7, t + 1, shirtD); }
  // arms
  if (arms === 'down') {
    g.rect(3, t + 1 + Math.max(0, armSwing), 1, 5, shirtD); g.set(3, t + 6 + Math.max(0, armSwing), skin);
    g.rect(12, t + 1 + Math.max(0, -armSwing), 1, 5, shirtD); g.set(12, t + 6 + Math.max(0, -armSwing), skin);
  } else if (arms === 'type1' || arms === 'type2') {
    g.rect(3, t + 1, 1, 4, shirtD); g.rect(12, t + 1, 1, 4, shirtD);
    const l = arms === 'type1' ? 0 : 1, r = arms === 'type1' ? 1 : 0;
    g.rect(4, t + 5 + l, 2, 1, shirtD); g.set(6, t + 5 + l, skin);
    g.rect(10, t + 5 + r, 2, 1, shirtD); g.set(9, t + 5 + r, skin);
  } else if (arms === 'wave1' || arms === 'wave2') {
    g.rect(3, t + 1, 1, 5, shirtD); g.set(3, t + 6, skin);
    const up = arms === 'wave1' ? 0 : 1;
    g.rect(12, t - 3 + up, 1, 4, shirtD); g.rect(12 + (up ? 0 : 1), t - 5 + up, 1, 2, skin);
  }
  if (legs === 'none') return;
  if (legs === 'stand') { g.rect(5, t + 7, 3, 4, pants); g.rect(8, t + 7, 3, 4, shade(pants, -0.08)); g.rect(5, t + 11, 3, 1, shoes); g.rect(8, t + 11, 3, 1, shoes); }
  else if (legs === 'a') { g.rect(5, t + 7, 3, 4, pants); g.rect(5, t + 11, 3, 1, shoes); g.rect(8, t + 7, 3, 3, shade(pants, -0.08)); g.rect(8, t + 10, 3, 1, shoes); }
  else if (legs === 'b') { g.rect(5, t + 7, 3, 3, pants); g.rect(5, t + 10, 3, 1, shoes); g.rect(8, t + 7, 3, 4, shade(pants, -0.08)); g.rect(8, t + 11, 3, 1, shoes); }
}

function charFrame(L, f) {
  const g = new Grid(CHAR_W, CHAR_H);
  const P = {
    0: ['front', { legs: 'stand' }, 0], 1: ['front', { legs: 'stand', blink: true }, 0],
    2: ['front', { legs: 'a', armSwing: 1 }, 0], 3: ['front', { legs: 'stand' }, -1], 4: ['front', { legs: 'b', armSwing: -1 }, 0], 5: ['front', { legs: 'stand' }, -1],
    6: ['back', { legs: 'a', armSwing: -1 }, 0], 7: ['back', { legs: 'stand' }, -1], 8: ['back', { legs: 'b', armSwing: 1 }, 0], 9: ['back', { legs: 'stand' }, -1],
    10: ['side', { legs: 'a', armSwing: -2 }, 0], 11: ['side', { legs: 'stand', armSwing: 0 }, -1], 12: ['side', { legs: 'b', armSwing: 1 }, 0], 13: ['side', { legs: 'stand', armSwing: 0 }, -1],
    14: ['front', { legs: 'none', arms: 'type1' }, 1], 15: ['front', { legs: 'none', arms: 'type2' }, 1], 16: ['front', { legs: 'none' }, 1],
    17: ['front', { legs: 'stand', arms: 'wave1' }, 0], 18: ['front', { legs: 'stand', arms: 'wave2' }, 0],
  }[f];
  const [view, opts, by] = P;
  drawBody(g, L, view, { ...opts, by });
  drawHead(g, L, view, by);
  if (opts.blink) { const top = 2 + by; g.set(6, top + 4, L.skin); g.set(9, top + 4, L.skin); g.rect(6, top + 4, 1, 1, shade(L.skin, -0.3)); g.rect(9, top + 4, 1, 1, shade(L.skin, -0.3)); }
  g.outline();
  return g;
}

/** Draw a full character sheet (FRAME_COUNT frames in a row) into a canvas context. */
export function drawCharacterSheet(ctx, look) {
  for (let f = 0; f < FRAME_COUNT; f++) charFrame(look, f).paint(ctx, f * CHAR_W, 0);
}

/** Small avatar canvas for the DOM (front idle frame, scaled). */
export function avatarCanvas(code, scale = 3) {
  const c = document.createElement('canvas');
  c.width = CHAR_W * scale; c.height = 14 * scale;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const tmp = document.createElement('canvas');
  tmp.width = CHAR_W; tmp.height = CHAR_H;
  charFrame(lookFor(code), 0).paint(tmp.getContext('2d'), 0, 0);
  ctx.drawImage(tmp, 0, 0, CHAR_W, 14, 0, 0, CHAR_W * scale, 14 * scale);
  c.className = 'avatar';
  return c;
}

// ---- furniture & props (each returns {w,h,draw(ctx)}) -------------------------
const px = (ctx, x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(x, y, w, h); };

export const PROPS = {
  desk: { w: 30, h: 16, draw(ctx) {
    px(ctx, 0, 3, 30, 9, '#8a5a3b'); px(ctx, 0, 3, 30, 2, '#a8734d'); px(ctx, 0, 11, 30, 1, '#5e3b27');
    px(ctx, 1, 12, 2, 4, '#5e3b27'); px(ctx, 27, 12, 2, 4, '#5e3b27'); px(ctx, 3, 12, 24, 3, '#6f4630');
    // monitor (back side, facing the person behind the desk)
    px(ctx, 9, 0, 12, 6, '#2a2d38'); px(ctx, 10, 1, 10, 4, '#363a48'); px(ctx, 14, 6, 2, 1, '#2a2d38');
    px(ctx, 22, 5, 4, 3, '#e8e2d0'); px(ctx, 23, 4, 2, 1, '#d34b3f'); // mug
    px(ctx, 3, 6, 5, 3, '#f4f1e6'); px(ctx, 4, 7, 3, 1, '#c9c3b0'); // papers
  } },
  monitorLed: { w: 1, h: 1, draw(ctx) { px(ctx, 0, 0, 1, 1, '#4cff8a'); } },
  chair: { w: 12, h: 12, draw(ctx) {
    px(ctx, 1, 0, 10, 7, '#2d3142'); px(ctx, 2, 1, 8, 5, '#3c4257'); px(ctx, 0, 7, 12, 3, '#2d3142'); px(ctx, 5, 10, 2, 2, '#1c1f2a');
  } },
  plant: { w: 12, h: 18, draw(ctx) {
    px(ctx, 3, 12, 6, 6, '#b5653a'); px(ctx, 3, 12, 6, 1, '#d07c4b'); px(ctx, 4, 17, 4, 1, '#8a4a2a');
    const leaf = '#3f9a4a', leafD = '#2c7238', leafL = '#62c06a';
    px(ctx, 5, 2, 2, 10, leafD); px(ctx, 2, 4, 3, 2, leaf); px(ctx, 7, 3, 3, 2, leaf); px(ctx, 1, 7, 4, 2, leafD);
    px(ctx, 7, 6, 4, 2, leaf); px(ctx, 3, 9, 3, 2, leafL); px(ctx, 6, 9, 4, 2, leafD); px(ctx, 4, 0, 2, 3, leafL);
  } },
  coffee: { w: 16, h: 22, draw(ctx) {
    px(ctx, 0, 8, 16, 14, '#6b4a33'); px(ctx, 0, 8, 16, 2, '#86603f');
    px(ctx, 3, 0, 10, 10, '#3a3d48'); px(ctx, 4, 1, 8, 3, '#59606f'); px(ctx, 5, 2, 2, 1, '#ff6a4d'); px(ctx, 8, 2, 2, 1, '#4cff8a');
    px(ctx, 6, 5, 4, 1, '#1f2128'); px(ctx, 6, 7, 4, 2, '#e8e2d0');
    px(ctx, 2, 13, 12, 1, '#5a3c28'); px(ctx, 2, 17, 12, 1, '#5a3c28');
  } },
  cooler: { w: 10, h: 22, draw(ctx) {
    px(ctx, 1, 0, 8, 9, '#9fd7ff'); px(ctx, 2, 1, 3, 7, '#c9ecff'); px(ctx, 1, 9, 8, 13, '#e9edf2'); px(ctx, 1, 9, 8, 1, '#c6ccd6');
    px(ctx, 3, 12, 2, 1, '#3a7bd5'); px(ctx, 6, 12, 2, 1, '#d53a3a'); px(ctx, 2, 20, 6, 2, '#b8bfca');
  } },
  couch: { w: 40, h: 18, draw(ctx) {
    const c = '#3f6e8c', cD = '#2f556d', cL = '#5a8db0';
    px(ctx, 0, 2, 40, 10, cD); px(ctx, 2, 0, 36, 6, c); px(ctx, 3, 1, 34, 1, cL);
    px(ctx, 0, 6, 5, 10, c); px(ctx, 35, 6, 5, 10, c); px(ctx, 5, 7, 15, 7, cL); px(ctx, 20, 7, 15, 7, cL);
    px(ctx, 19, 7, 1, 7, cD); px(ctx, 0, 15, 40, 1, '#24445a'); px(ctx, 2, 16, 2, 2, '#2a2a2a'); px(ctx, 36, 16, 2, 2, '#2a2a2a');
    px(ctx, 8, 4, 6, 4, '#f2a93b'); // cushion
  } },
  rug: { w: 60, h: 30, draw(ctx) {
    px(ctx, 0, 0, 60, 30, '#7a3b4a'); px(ctx, 2, 2, 56, 26, '#9b4d5e'); px(ctx, 5, 5, 50, 20, '#7a3b4a'); px(ctx, 7, 7, 46, 16, '#b86a5a');
    for (let i = 0; i < 60; i += 4) { px(ctx, i, 0, 2, 1, '#e8d5b0'); px(ctx, i, 29, 2, 1, '#e8d5b0'); }
  } },
  coffeeTable: { w: 22, h: 10, draw(ctx) { px(ctx, 0, 0, 22, 6, '#8a5a3b'); px(ctx, 0, 0, 22, 1, '#a8734d'); px(ctx, 1, 6, 2, 4, '#5e3b27'); px(ctx, 19, 6, 2, 4, '#5e3b27'); px(ctx, 8, 1, 5, 3, '#e8e2d0'); px(ctx, 15, 2, 3, 2, '#3f9a4a'); } },
  whiteboard: { w: 40, h: 22, draw(ctx) {
    px(ctx, 0, 0, 40, 20, '#9aa3b0'); px(ctx, 1, 1, 38, 18, '#f7f9fb'); px(ctx, 0, 19, 40, 2, '#7b8390'); px(ctx, 6, 19, 6, 1, '#d34b3f'); px(ctx, 14, 19, 6, 1, '#3a7bd5');
    px(ctx, 4, 4, 10, 6, '#ffe28a'); px(ctx, 16, 4, 10, 6, '#a8e6a1'); px(ctx, 28, 4, 8, 6, '#9fd7ff');
    px(ctx, 4, 13, 14, 1, '#3a7bd5'); px(ctx, 4, 15, 9, 1, '#3a7bd5'); px(ctx, 22, 13, 12, 1, '#d34b3f'); px(ctx, 22, 15, 8, 1, '#2b2b35');
  } },
  window: { w: 34, h: 24, draw(ctx) { px(ctx, 0, 0, 34, 24, '#e9e4d6'); ctx.clearRect(2, 2, 30, 20); px(ctx, 16, 2, 2, 20, '#e9e4d6'); px(ctx, 2, 11, 30, 2, '#e9e4d6'); px(ctx, 0, 22, 34, 2, '#cfc8b5'); } },
  shelf: { w: 26, h: 30, draw(ctx) {
    px(ctx, 0, 0, 26, 30, '#6b4a33'); px(ctx, 2, 2, 22, 26, '#4a3223');
    const books = ['#d34b3f', '#3a7bd5', '#f2a93b', '#2fa39a', '#9b59b6', '#e8e2d0'];
    for (let r = 0; r < 3; r++) { px(ctx, 2, 9 + r * 9, 22, 1, '#6b4a33'); let x = 3; let i = r * 2; while (x < 22) { const w = 2 + (i % 2); px(ctx, x, 3 + r * 9 + (i % 3 === 0 ? 1 : 0), w, 6 - (i % 3 === 0 ? 1 : 0), books[i % books.length]); x += w + 1; i++; } }
  } },
  door: { w: 22, h: 34, draw(ctx) {
    px(ctx, 0, 0, 22, 34, '#5e3b27'); px(ctx, 2, 2, 18, 32, '#8fb8d8'); px(ctx, 3, 3, 16, 30, '#a9cde6'); px(ctx, 10, 3, 2, 30, '#8fb8d8');
    px(ctx, 16, 17, 2, 3, '#e8c45a'); px(ctx, 4, 8, 14, 5, '#2a2d38'); px(ctx, 5, 9, 12, 3, '#f2a93b');
  } },
  meetingTable: { w: 46, h: 22, draw(ctx) {
    px(ctx, 0, 2, 46, 14, '#5e3b27'); px(ctx, 1, 0, 44, 14, '#8a5a3b'); px(ctx, 2, 1, 42, 2, '#a8734d');
    px(ctx, 3, 14, 3, 8, '#4a2e1f'); px(ctx, 40, 14, 3, 8, '#4a2e1f'); px(ctx, 10, 5, 8, 5, '#f4f1e6'); px(ctx, 26, 4, 10, 6, '#2a2d38'); px(ctx, 27, 5, 8, 4, '#5cc8ff');
  } },
  lamp: { w: 10, h: 26, draw(ctx) { px(ctx, 1, 0, 8, 6, '#f2d98a'); px(ctx, 2, 1, 6, 4, '#fff1b8'); px(ctx, 4, 6, 2, 18, '#3a3d48'); px(ctx, 2, 24, 6, 2, '#2a2d38'); } },
  printer: { w: 18, h: 16, draw(ctx) { px(ctx, 0, 4, 18, 12, '#6b4a33'); px(ctx, 2, 0, 14, 8, '#d8dce3'); px(ctx, 3, 1, 12, 2, '#b8bfca'); px(ctx, 4, 6, 10, 1, '#2a2d38'); px(ctx, 13, 3, 2, 1, '#4cff8a'); } },
  cat: { w: 14, h: 10, frames: 2, draw(ctx, f = 0) {
    const c = '#f0a04b', d = '#c97b2e';
    px(ctx, 2, 4, 9, 4, c); px(ctx, 3, 5, 7, 1, d); px(ctx, 9, 1, 5, 5, c); px(ctx, 9, 0, 1, 1, c); px(ctx, 13, 0, 1, 1, c);
    px(ctx, 10, 3, 1, 1, '#1b1420'); px(ctx, 12, 3, 1, 1, '#1b1420'); px(ctx, 11, 4, 1, 1, '#d76d77');
    px(ctx, 0, 2 + f, 2, 1, c); px(ctx, 1, 3, 1, 1, c);
    px(ctx, 3, 8, 1, 2 - f, d); px(ctx, 9, 8, 1, 1 + f, d); px(ctx, 5, 8, 1, 1 + f, d); px(ctx, 7, 8, 1, 2 - f, d);
  } },
  catSleep: { w: 14, h: 8, draw(ctx) { const c = '#f0a04b', d = '#c97b2e'; px(ctx, 1, 2, 12, 6, c); px(ctx, 2, 3, 10, 1, d); px(ctx, 9, 1, 4, 4, c); px(ctx, 10, 3, 2, 1, '#1b1420'); px(ctx, 0, 5, 3, 2, d); } },
  bubbleBang: { w: 9, h: 13, draw(ctx) {
    px(ctx, 1, 0, 7, 11, '#d63031'); px(ctx, 0, 1, 9, 9, '#d63031'); px(ctx, 4, 2, 1, 5, '#fff'); px(ctx, 4, 8, 1, 1, '#fff'); px(ctx, 3, 11, 3, 1, '#d63031'); px(ctx, 4, 12, 1, 1, '#d63031');
  } },
  steam: { w: 3, h: 3, draw(ctx) { px(ctx, 1, 0, 1, 1, '#fff'); px(ctx, 0, 1, 3, 1, '#fff'); px(ctx, 1, 2, 1, 1, '#fff'); } },
  spark: { w: 2, h: 2, draw(ctx) { px(ctx, 0, 0, 2, 2, '#fff'); } },
};
