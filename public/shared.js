// Shared game rules and world math, used by both the server and the browser.

export const CELL = 2;               // size of one building block (world units)
export const ISLAND_R = 112;         // average island radius
export const DAYS_PER_WAVE = 12;
export const WAVES_TO_WIN = 5;
export const NIGHT_START = 0.68;     // fraction of the day when night begins
export const BASE_CARRY = 20;        // kg you can carry by hand
export const WAGON_CARRY = 140;      // kg with a wagon
export const BASE_POUCH = 10;        // small items without a pouch
export const POUCH_SLOTS = 40;       // small items with a pouch
export const STASH_RANGE = 30;       // crafting/building can use the team stash within this range
export const MAX_PASSENGERS = 12;

export const SPEEDS = {
  relaxed: { label: 'Relaxed (8 min days)', daySeconds: 480 },
  normal: { label: 'Normal (5 min days)', daySeconds: 300 },
  fast: { label: 'Fast (2 min days)', daySeconds: 120 },
  turbo: { label: 'Turbo (40 sec days)', daySeconds: 40 },
};

// ---------- Items ----------
// kind: heavy (kg, uses carry weight), small (goes in your pouch), tool (kept on your toolbelt)
export const ITEMS = {
  wood: { name: 'Wood', kind: 'heavy', icon: '🪵' },
  stone: { name: 'Stone', kind: 'heavy', icon: '🧱' },
  iron: { name: 'Iron', kind: 'heavy', icon: '🔩' },
  leaves: { name: 'Leaves', kind: 'small', icon: '🍃' },
  rocks: { name: 'Rocks', kind: 'small', icon: '🪨' },
  coal: { name: 'Coal', kind: 'small', icon: '⚫' },
  coconut: { name: 'Coconut', kind: 'small', icon: '🥥', food: 10, water: 15 },
  berries: { name: 'Berries', kind: 'small', icon: '🫐', food: 8 },
  raw_crab: { name: 'Raw Crab', kind: 'small', icon: '🦀', food: 4, cooksTo: 'cooked_crab', cookTime: 5 },
  cooked_crab: { name: 'Cooked Crab', kind: 'small', icon: '🍖', food: 28 },
  sardine: { name: 'Sardine', kind: 'small', icon: '🐟', food: 4, cooksTo: 'cooked_sardine', cookTime: 4 },
  cooked_sardine: { name: 'Grilled Sardine', kind: 'small', icon: '🍢', food: 15 },
  salmon: { name: 'Salmon', kind: 'small', icon: '🐠', food: 6, cooksTo: 'cooked_salmon', cookTime: 6 },
  cooked_salmon: { name: 'Grilled Salmon', kind: 'small', icon: '🍣', food: 32 },
  golden_tuna: { name: 'Golden Tuna', kind: 'small', icon: '🐡', food: 8, cooksTo: 'cooked_tuna', cookTime: 8 },
  cooked_tuna: { name: 'Golden Tuna Steak', kind: 'small', icon: '🥩', food: 60, heal: 30 },
  bottle_empty: { name: 'Empty Bottle', kind: 'small', icon: '🫙' },
  bottle_salt: { name: 'Salt Water', kind: 'small', icon: '🌊', cooksTo: 'bottle_fresh', cookTime: 10 },
  bottle_fresh: { name: 'Fresh Water', kind: 'small', icon: '💧', water: 45 },
  bandage: { name: 'Leaf Bandage', kind: 'small', icon: '🩹', heal: 35 },
  axe: { name: 'Axe', kind: 'tool', icon: '🪓', damage: 9, chop: 1 },
  pickaxe: { name: 'Pickaxe', kind: 'tool', icon: '⛏️', damage: 7, mine: 1 },
  stone_sword: { name: 'Stone Sword', kind: 'tool', icon: '🗡️', damage: 16 },
  iron_sword: { name: 'Iron Sword', kind: 'tool', icon: '⚔️', damage: 28 },
  fishing_rod: { name: 'Fishing Rod', kind: 'tool', icon: '🎣', damage: 2 },
  pouch: { name: 'Pouch', kind: 'tool', icon: '👝', passive: true },
  wagon: { name: 'Wagon', kind: 'tool', icon: '🛒', passive: true },
  speedboat: { name: 'Speedboat', kind: 'tool', icon: '🚤' },
};

// ---------- Crafting (tools and items) ----------
export const RECIPES = [
  { id: 'pickaxe', out: 'pickaxe', cost: { wood: 5, rocks: 3 }, desc: 'Mine boulders, coal and iron' },
  { id: 'pouch', out: 'pouch', cost: { leaves: 8 }, desc: 'Carry 40 small items instead of 10' },
  { id: 'wagon', out: 'wagon', cost: { wood: 15, rocks: 4 }, desc: 'Carry 140 kg instead of 20 kg' },
  { id: 'bottle', out: 'bottle_empty', cost: { coconut: 1, wood: 1 }, desc: 'Fill it in the ocean, boil it at a campfire' },
  { id: 'fishing_rod', out: 'fishing_rod', cost: { wood: 3, leaves: 4 }, desc: 'Catch fish from the shore' },
  { id: 'stone_sword', out: 'stone_sword', cost: { wood: 3, stone: 8 }, desc: 'Fight monsters (16 damage)' },
  { id: 'iron_sword', out: 'iron_sword', cost: { wood: 3, iron: 8, coal: 2 }, desc: 'Fight monsters (28 damage)' },
  { id: 'bandage', out: 'bandage', cost: { leaves: 4 }, desc: 'Heals 35 health' },
];

// ---------- Building (placed in the world) ----------
export const BUILDABLES = {
  wood_block: { name: 'Wood Wall', icon: '🟫', cost: { wood: 4 }, hp: 100, block: true },
  stone_block: { name: 'Stone Wall', icon: '⬜', cost: { stone: 6 }, hp: 250, block: true },
  iron_block: { name: 'Iron Wall', icon: '🔳', cost: { iron: 5 }, hp: 500, block: true },
  campfire: { name: 'Campfire', icon: '🔥', cost: { wood: 5, rocks: 4 }, hp: 60 },
  torch: { name: 'Torch', icon: '🕯️', cost: { wood: 1, coal: 1 }, hp: 20 },
  crate: { name: 'Stash Crate', icon: '📦', cost: { wood: 10 }, hp: 120 },
};
// When a block breaks it drops roughly half its materials back as scraps.
export const SCRAP_RETURN = 0.5;

export const REVIVE_COST = { wood: 20, leaves: 8, rocks: 3, coconut: 1 };

// ---------- Resource nodes ----------
export const NODE_TYPES = {
  small_tree: { name: 'Small Tree', hp: 20, tool: 'chop', drops: { wood: 5, leaves: 2 }, respawn: 240 },
  big_tree: { name: 'Big Tree', hp: 55, tool: 'chop', drops: { wood: 20, leaves: 5 }, respawn: 300 },
  palm: { name: 'Palm Tree', hp: 25, tool: 'chop', drops: { wood: 8, leaves: 3, coconut: 2 }, respawn: 240 },
  bush: { name: 'Berry Bush', hp: 1, tool: 'any', drops: { berries: 3 }, respawn: 120 },
  leaf_bush: { name: 'Leafy Bush', hp: 1, tool: 'any', drops: { leaves: 4 }, respawn: 90 },
  rock: { name: 'Loose Rocks', hp: 1, tool: 'any', drops: { rocks: 3 }, respawn: 150 },
  boulder: { name: 'Big Stone', hp: 40, tool: 'mine', drops: { stone: 12 }, respawn: 300 },
  coal_ore: { name: 'Coal', hp: 30, tool: 'mine', drops: { coal: 3 }, respawn: 240 },
  iron_ore: { name: 'Iron', hp: 55, tool: 'mine', drops: { iron: 8 }, respawn: 300 },
};

// ---------- Monsters ----------
export const MONSTERS = {
  zombie: { name: 'Zombie', hp: 45, speed: 2.6, damage: 8, blockDamage: 10, range: 1.8, drops: { berries: 2 } },
  gremlin: { name: 'Gremlin', hp: 22, speed: 5.0, damage: 4, blockDamage: 22, range: 1.5, drops: { coal: 1 }, wrecker: true },
  dragon: { name: 'Dragon', hp: 160, speed: 6.0, damage: 14, blockDamage: 30, range: 3.5, drops: { iron: 6 }, flying: true },
  crab: { name: 'Rock Crab', hp: 26, speed: 3.0, damage: 4, blockDamage: 5, range: 1.6, drops: { raw_crab: 1 } },
  serpent: { name: 'Sea Serpent', hp: 130, speed: 4.0, damage: 12, blockDamage: 0, range: 6, drops: { salmon: 2 }, water: true },
};

// Tidal wave strength per wave number (1-based). Force is damage per layer, height in blocks.
export function waveStats(n) {
  const table = [null, { force: 80, height: 1 }, { force: 180, height: 2 }, { force: 300, height: 2 },
    { force: 450, height: 3 }, { force: 650, height: 3 }];
  return table[Math.min(n, 5)] || { force: 650 + (n - 5) * 150, height: 3 };
}

// ---------- Random + noise ----------
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function smooth(t) { return t * t * (3 - 2 * t); }
export function noise2(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  const u = smooth(xf), v = smooth(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

// Island coastline radius at angle theta
export function coastRadius(theta, seed) {
  const s = (seed % 1000) / 159;
  return ISLAND_R + 9 * Math.sin(3 * theta + s) + 5 * Math.sin(7 * theta + s * 2) + 3 * Math.sin(11 * theta + s * 3);
}

export const SEA_LEVEL = 0;

// ---------- Rivers ----------
// A few small streams run from the middle of the island down to the sea.
const riverCache = new Map();
const RG = 2, RMIN = -170, RN = 170; // distance grid: 2-unit cells covering the island
export function riverPaths(seed) {
  return riverData(seed).paths;
}
function riverData(seed) {
  let data = riverCache.get(seed);
  if (data) return data;
  const rng = mulberry32(seed ^ 0x51ee);
  const crashAngle = mulberry32(seed ^ 0x5eed)() * Math.PI * 2; // same as the server's crash site
  const paths = [];
  for (const off of [1.75, 3.15, 4.55]) {
    const a = crashAngle + off + (rng() - 0.5) * 0.35;
    const r0 = 16 + rng() * 16, R = coastRadius(a, seed) + 10;
    const ph = rng() * 6.28, amp = 4 + rng() * 4, freq = 5 + rng() * 3;
    const pts = [];
    const len = R - r0;
    for (let r = r0; r <= R; r += 1.5) {
      const s = (r - r0) / len;
      const lateral = amp * Math.sin(s * freq + ph) * (0.4 + s * 0.6);
      const th = a + lateral / r;
      pts.push({ x: Math.cos(th) * r, z: Math.sin(th) * r, w: 0.75 + s * 1.05, s });
    }
    paths.push({ pts });
  }
  // distance from every grid cell to the closest stream
  const dist = new Float32Array(RN * RN).fill(99), width = new Float32Array(RN * RN).fill(1);
  for (const { pts } of paths) {
    for (let k = 0; k < pts.length - 1; k++) {
      const A = pts[k], B = pts[k + 1];
      const i0 = Math.max(0, Math.floor((Math.min(A.x, B.x) - 8 - RMIN) / RG)), i1 = Math.min(RN - 1, Math.ceil((Math.max(A.x, B.x) + 8 - RMIN) / RG));
      const j0 = Math.max(0, Math.floor((Math.min(A.z, B.z) - 8 - RMIN) / RG)), j1 = Math.min(RN - 1, Math.ceil((Math.max(A.z, B.z) + 8 - RMIN) / RG));
      const dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const px = RMIN + i * RG, pz = RMIN + j * RG;
        let t = ((px - A.x) * dx + (pz - A.z) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(px - (A.x + dx * t), pz - (A.z + dz * t));
        const idx = i * RN + j;
        if (d < dist[idx]) { dist[idx] = d; width[idx] = A.w + (B.w - A.w) * t; }
      }
    }
  }
  data = { paths, dist, width };
  riverCache.set(seed, data);
  return data;
}
// { d: distance to the middle of the nearest stream, w: half-width of that stream }
export function riverAt(x, z, seed) {
  const D = riverData(seed);
  const fx = (x - RMIN) / RG, fz = (z - RMIN) / RG;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= RN - 1 || j >= RN - 1) return { d: 99, w: 1 };
  const u = fx - i, v = fz - j, a = i * RN + j;
  const lerp2 = (arr) => arr[a] * (1 - u) * (1 - v) + arr[a + RN] * u * (1 - v) + arr[a + 1] * (1 - u) * v + arr[a + RN + 1] * u * v;
  return { d: lerp2(D.dist), w: lerp2(D.width) };
}
// standing in stream water (fresh water!)
export function isRiver(x, z, seed) {
  const r = riverAt(x, z, seed);
  return r.d < r.w + 0.6 && baseHeight(x, z, seed) > 0.1;
}

// Ground height at (x, z), with the streams carved into it.
export function terrainHeight(x, z, seed) {
  const h = baseHeight(x, z, seed);
  if (h < -0.5) return h;
  const r = riverAt(x, z, seed);
  const reach = r.w * 0.5 + 2.2;
  if (r.d > r.w * 0.5 + reach) return h;
  let k = 1 - Math.max(0, r.d - r.w * 0.5) / reach;
  k = k * k * (3 - 2 * k);
  return h - k * 1.15;
}

// Ground height before the streams are carved. Beach ring around the edge, jungle hills in the middle.
export function baseHeight(x, z, seed) {
  const r = Math.hypot(x, z);
  const R = coastRadius(Math.atan2(z, x), seed);
  const t = r / R;
  if (t > 1) return Math.max(-7, -0.4 - (t - 1) * 40);
  if (t > 0.84) {
    const k = (t - 0.84) / 0.16; // 0 at jungle edge, 1 at water line
    return 1.1 * (1 - k) - 0.4 * k;
  }
  const n = noise2(x * 0.025, z * 0.025, seed) * 2.6 + noise2(x * 0.08, z * 0.08, seed + 7) * 0.6;
  const edge = Math.min(1, (0.84 - t) / 0.08); // blend into beach
  return 1.1 + n * edge;
}

export function isBeach(x, z, seed) {
  const t = Math.hypot(x, z) / coastRadius(Math.atan2(z, x), seed);
  return t > 0.84 && t <= 1;
}
export function riverWaterY(x, z, seed) { return baseHeight(x, z, seed) - 0.45; }
export function isLand(x, z, seed) {
  return terrainHeight(x, z, seed) > SEA_LEVEL + 0.05;
}

// ---------- Block grid helpers ----------
export function cellKey(i, j, l) { return i + ',' + j + ',' + l; }
export function toCell(v) { return Math.floor(v / CELL); }
export function cellCenter(i) { return i * CELL + CELL / 2; }
// Base height of a column of blocks (so walls sit nicely on the ground)
export function cellBase(i, j, seed) {
  const x = cellCenter(i), z = cellCenter(j);
  return Math.round((terrainHeight(x, z, seed) - 0.35) * 4) / 4;
}

export function dayLabel(day) { return 'Day ' + day; }
