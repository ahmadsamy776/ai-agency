// Office floor plan in "units" (1 unit = 1 art pixel, drawn at SCALE screen pixels).
export const SCALE = 3;
export const WORLD = { w: 352, h: 224, wallH: 46 };

export const WALKWAYS = [60, 110, 158, 205];
export const AISLES = [10, 200, 342];

const deskX = [28, 72, 116, 160];
const rowSeat = [78, 128];

/** Desk + seat per agent code (seat = where the feet are while sitting). */
export const DESKS = {
  scout: { x: deskX[0], row: 0 }, sales: { x: deskX[1], row: 0 }, pm: { x: deskX[2], row: 0 }, backend: { x: deskX[3], row: 0 },
  frontend: { x: deskX[0], row: 1 }, automation: { x: deskX[1], row: 1 }, design: { x: deskX[2], row: 1 }, qa: { x: deskX[3], row: 1 },
};
export function seatOf(code, index = 0) {
  const d = DESKS[code] ?? { x: deskX[index % 4], row: Math.floor(index / 4) % 2 };
  return { x: d.x, y: rowSeat[d.row], face: 'down', desk: { x: d.x, y: rowSeat[d.row] - 8 } };
}

// Places staff go when idle. face = direction they look when they arrive.
export const SPOTS = {
  coffee: [{ x: 290, y: 64, face: 'up' }],
  cooler: [{ x: 317, y: 64, face: 'up' }],
  couch: [{ x: 266, y: 196, face: 'down', sit: true }, { x: 286, y: 196, face: 'down', sit: true }],
  window: [{ x: 26, y: 62, face: 'up' }, { x: 66, y: 62, face: 'up' }, { x: 106, y: 62, face: 'up' }],
  plant: [{ x: 222, y: 150, face: 'right' }],
  shelf: [{ x: 331, y: 62, face: 'up' }],
  printer: [{ x: 228, y: 112, face: 'right' }],
  meeting: [{ x: 44, y: 166, face: 'down' }, { x: 66, y: 166, face: 'down' }, { x: 44, y: 205, face: 'up' }, { x: 66, y: 205, face: 'up' }],
  whiteboard: [{ x: 200, y: 60, face: 'up' }],
};

// Where staff queue when they need the owner (outside the owner's door).
export const DOOR = { x: 236, y: 12 };
export function queueSpot(i) { return { x: 248 - i * 13, y: 62, face: 'up' }; }

/** Path along walkways and aisles from a to b (both in units). */
export function pathBetween(a, b) {
  const near = (y) => WALKWAYS.reduce((best, w) => (Math.abs(w - y) < Math.abs(best - y) ? w : best), WALKWAYS[0]);
  const aw = near(a.y), bw = near(b.y);
  const pts = [];
  if (a.y !== aw) pts.push({ x: a.x, y: aw });
  if (aw === bw) {
    pts.push({ x: b.x, y: aw });
  } else {
    const ax = AISLES.reduce((best, x) => (Math.abs(a.x - x) + Math.abs(b.x - x) < Math.abs(a.x - best) + Math.abs(b.x - best) ? x : best), AISLES[0]);
    pts.push({ x: ax, y: aw }, { x: ax, y: bw }, { x: b.x, y: bw });
  }
  if (b.y !== bw) pts.push({ x: b.x, y: b.y });
  // drop zero-length steps
  const out = [];
  let prev = a;
  for (const p of pts) { if (p.x !== prev.x || p.y !== prev.y) out.push(p); prev = p; }
  return out;
}
