// Shared game rules and world math, used by both the server and the browser.

export const CELL = 2;               // size of one building block (world units)
export const ISLAND_R = 290;         // average island radius
export const ISLAND_LIMIT = 340;     // how far out players can swim
export const BEACH_T = 0.9;          // fraction of the radius where the beach starts
export const GAME_NAME = '12 Days Left';
export const GAME_DAYS = 12;        // survive 12 days and the rescue speedboat comes
export const DAYS_PER_WAVE = GAME_DAYS; // (old name, kept for the day tracker)
export const WAVES_TO_WIN = 99;     // (no longer used to win)
export const PLAYER_HP = 20;        // people have 20 health
export const DISASTER_EVERY = 7;    // a big disaster every 7 days (tsunami, tornado or earthquake)
export const CAR_RAM_DAMAGE = 12;
// Team upgrades (levels 1-5). Each level makes that whole group better.
export const UPGRADES = {
  worker: { name: 'Workers', icon: '🪓', desc: 'Walk and gather faster' },
  soldier: { name: 'Soldiers', icon: '🛡️', desc: 'Hit harder, more health, faster' },
  archer: { name: 'Archers', icon: '🏹', desc: 'Stronger, faster arrows' },
  turret: { name: 'Turrets', icon: '🗼', desc: 'More damage, range and health' },
  laser: { name: 'Lasers', icon: '🔆', desc: 'More damage, range and health' },
  arrow_turret: { name: 'Bow Turrets', icon: '🏹', desc: 'More damage, range and health' },
};
export const MAX_UPGRADE = 5;
export function upgradeCost(kind, level) { // cost to go from `level` to level+1
  const iron = kind === 'laser' ? 3 * level : level - 1;
  return { wood: 10 * level, stone: 5 * level, ...(iron ? { iron } : {}) };
}
export function upgradeBoost(level) { return 1 + 0.35 * ((level || 1) - 1); } // x1.0, x1.35, x1.7, x2.05, x2.4
// monsters get stronger and bigger every day
export function monsterDay(day) { return { hp: 1 + 0.2 * (day - 1), dmg: Math.floor((day - 1) / 4), size: 1 + 0.06 * (day - 1) }; }
export const NPC_HP = 20;
export const BOSS_DAY = 10;         // the Nightmare King comes on night 10
export const NIGHT_MONSTERS = ['zombie', 'gremlin', 'dragon', 'clown']; // one kind each night
// Disasters: a few random days each game (warned the day before)
export const DISASTERS = {
  tsunami: { name: 'TSUNAMI', icon: '🌊', tip: 'Build tall, strong walls on the side it comes from and stand behind them!' },
  earthquake: { name: 'EARTHQUAKE', icon: '🌋', tip: 'Walls crack and shake! Stone and iron walls hold up best. Keep a Repair Hammer handy.' },
  tornado: { name: 'TORNADO', icon: '🌪️', tip: 'A twister tears across the island! Hide under a roof or in a tent and stay away from its path.' },
};
// What it costs to wake up a stone passenger or hire a castaway, by job
export const ROLE_COST = {
  worker: { wood: 5, stone: 2 },
  soldier: { wood: 5, stone: 2 },
  archer: { coconut: 2, stone: 1, wood: 5 },
};
export const NIGHT_START = 0.68;     // fraction of the day when night begins
export const BASE_CARRY = 100;       // kg you can carry by hand
export const WAGON_CARRY = 250;      // kg with a wagon
export const CART_CARRY = 500;       // kg with a big cart
export const BASE_POUCH = 40;        // small items (leaves, rocks, food...) without a pouch
export const POUCH_SLOTS = 100;      // with a pouch
export const BACKPACK_SLOTS = 200;   // with a backpack
export const FIELD_RADIUS = 8;       // campfire force field size
export const FIELD_HP = 100;         // force field health; every monster hit takes 1
export const STASH_RANGE = 30;       // crafting/building can use the team stash within this range
export const MAX_PASSENGERS = 30;   // stone passengers around the crash
export const CASTAWAYS = 20;         // friendly castaways all over the island
export const RECRUIT_COST = { wood: 5, stone: 2 };
export const TENT_RADIUS = 3.2;      // how close you must be to a tent to stay dry
export const TENT_BEDS = 6;          // helpers that fit in one tent

export const SPEEDS = {
  normal: { label: 'Normal (2½ min days, wave every ~17 min)', daySeconds: 150 },
  relaxed: { label: 'Relaxed (4 min days)', daySeconds: 240 },
  fast: { label: 'Fast (1½ min days, wave every ~10 min)', daySeconds: 90 },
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
  cooked_tuna: { name: 'Golden Tuna Steak', kind: 'small', icon: '🥩', food: 60, heal: 6 },
  bottle_empty: { name: 'Empty Bottle', kind: 'small', icon: '🫙' },
  bottle_salt: { name: 'Salt Water', kind: 'small', icon: '🌊', cooksTo: 'bottle_fresh', cookTime: 10 },
  bottle_fresh: { name: 'Fresh Water', kind: 'small', icon: '💧', water: 45 },
  bandage: { name: 'Leaf Bandage', kind: 'small', icon: '🩹', heal: 7 },
  fruit_salad: { name: 'Fruit Salad', kind: 'small', icon: '🥗', food: 45, water: 10 },
  herbal_medicine: { name: 'Herbal Medicine', kind: 'small', icon: '🧪', heal: 12 },
  fish_stew: { name: 'Fish Stew', kind: 'small', icon: '🍲', food: 70, water: 20 },
  energy_bar: { name: 'Jungle Energy Bar', kind: 'small', icon: '🍫', food: 30, heal: 3 },
  axe: { name: 'Axe', kind: 'tool', icon: '🪓', damage: 9, chop: 1 },
  stone_axe: { name: 'Stone Axe', kind: 'tool', icon: '🪓', damage: 12, chop: 1.8 },
  iron_axe: { name: 'Iron Axe', kind: 'tool', icon: '🪓', damage: 18, chop: 3 },
  pickaxe: { name: 'Pickaxe', kind: 'tool', icon: '⛏️', damage: 7, mine: 1 },
  iron_pickaxe: { name: 'Iron Pickaxe', kind: 'tool', icon: '⛏️', damage: 12, mine: 2.5 },
  spear: { name: 'Spear', kind: 'tool', icon: '🔱', damage: 13 },
  hammer: { name: 'Repair Hammer', kind: 'tool', icon: '🔨', damage: 5 },
  leaf_armor: { name: 'Leaf Armor', kind: 'tool', icon: '🥬', passive: true, armor: 0.15 },
  wood_armor: { name: 'Wooden Armor', kind: 'tool', icon: '🛡️', passive: true, armor: 0.3 },
  iron_armor: { name: 'Iron Armor', kind: 'tool', icon: '🦺', passive: true, armor: 0.5 },
  shoes: { name: 'Running Shoes', kind: 'tool', icon: '👟', passive: true },
  lantern: { name: 'Lantern', kind: 'tool', icon: '🏮', passive: true },
  backpack: { name: 'Backpack', kind: 'tool', icon: '🎒', passive: true },
  cart: { name: 'Big Cart', kind: 'tool', icon: '🛻', passive: true },
  stone_sword: { name: 'Stone Sword', kind: 'tool', icon: '🗡️', damage: 16 },
  iron_sword: { name: 'Iron Sword', kind: 'tool', icon: '⚔️', damage: 28 },
  fishing_rod: { name: 'Fishing Rod', kind: 'tool', icon: '🎣', damage: 2 },
  pouch: { name: 'Pouch', kind: 'tool', icon: '👝', passive: true },
  wagon: { name: 'Wagon', kind: 'tool', icon: '🛒', passive: true },
  speedboat: { name: 'Speedboat', kind: 'tool', icon: '🚤' },
};

// ---------- Crafting (tools and items) ----------
export const RECIPE_TABS = { tools: '🪓 Tools', fight: '⚔️ Fight', gear: '🎒 Gear', food: '🍲 Food & Medicine' };
export const RECIPES = [
  // tools
  { id: 'pickaxe', cat: 'tools', out: 'pickaxe', cost: { wood: 5, rocks: 3 }, desc: 'Mine big stones, coal and iron' },
  { id: 'stone_axe', cat: 'tools', out: 'stone_axe', cost: { wood: 6, stone: 6 }, desc: 'Chops trees almost twice as fast' },
  { id: 'iron_axe', cat: 'tools', out: 'iron_axe', cost: { wood: 6, iron: 8 }, desc: 'Chops trees 3x faster' },
  { id: 'iron_pickaxe', cat: 'tools', out: 'iron_pickaxe', cost: { wood: 6, iron: 10, coal: 2 }, desc: 'Mines 2.5x faster' },
  { id: 'hammer', cat: 'tools', out: 'hammer', cost: { wood: 4, stone: 4 }, desc: 'Click a damaged wall to repair it' },
  { id: 'fishing_rod', cat: 'tools', out: 'fishing_rod', cost: { wood: 3, leaves: 4 }, desc: 'Catch fish in the ocean or streams' },
  { id: 'bottle', cat: 'tools', out: 'bottle_empty', cost: { coconut: 1, wood: 1 }, desc: 'Fill with water (boil ocean water first)' },
  // fighting
  { id: 'spear', cat: 'fight', out: 'spear', cost: { wood: 4, rocks: 2 }, desc: 'Cheap weapon (13 damage)' },
  { id: 'stone_sword', cat: 'fight', out: 'stone_sword', cost: { wood: 3, stone: 8 }, desc: 'Fight monsters (16 damage)' },
  { id: 'iron_sword', cat: 'fight', out: 'iron_sword', cost: { wood: 3, iron: 8, coal: 2 }, desc: 'Fight monsters (28 damage)' },
  { id: 'leaf_armor', cat: 'fight', out: 'leaf_armor', cost: { leaves: 20 }, desc: 'Take 15% less damage' },
  { id: 'wood_armor', cat: 'fight', out: 'wood_armor', cost: { wood: 25, leaves: 6 }, desc: 'Take 30% less damage' },
  { id: 'iron_armor', cat: 'fight', out: 'iron_armor', cost: { iron: 20, coal: 4 }, desc: 'Take 50% less damage' },
  // gear
  { id: 'pouch', cat: 'gear', out: 'pouch', cost: { leaves: 8 }, desc: 'Carry 100 small items instead of 40' },
  { id: 'backpack', cat: 'gear', out: 'backpack', cost: { leaves: 20, wood: 10 }, desc: 'Carry 200 small items' },
  { id: 'wagon', cat: 'gear', out: 'wagon', cost: { wood: 15, rocks: 4 }, desc: 'Carry 250 kg instead of 100 kg' },
  { id: 'cart', cat: 'gear', out: 'cart', cost: { wood: 40, iron: 10 }, desc: 'Carry 500 kg' },
  { id: 'shoes', cat: 'gear', out: 'shoes', cost: { leaves: 10, rocks: 2 }, desc: 'Run 25% faster' },
  { id: 'lantern', cat: 'gear', out: 'lantern', cost: { iron: 3, coal: 3 }, desc: 'Bright light around you at night' },
  // food & medicine
  { id: 'bandage', cat: 'food', out: 'bandage', cost: { leaves: 4 }, desc: 'Heals 35 health' },
  { id: 'herbal_medicine', cat: 'food', out: 'herbal_medicine', cost: { leaves: 6, berries: 2 }, desc: 'Heals 60 health' },
  { id: 'fruit_salad', cat: 'food', out: 'fruit_salad', cost: { berries: 3, coconut: 1 }, desc: '+45 food, +10 water' },
  { id: 'energy_bar', cat: 'food', out: 'energy_bar', cost: { berries: 4, leaves: 2 }, desc: '+30 food, +10 health' },
  { id: 'fish_stew', cat: 'food', out: 'fish_stew', cost: { cooked_sardine: 2, leaves: 2 }, desc: '+70 food, +20 water' },
];

// ---------- Building (placed in the world) ----------
export const BUILDABLES = {
  wood_block: { name: 'Wood Wall', icon: '🟫', cost: { wood: 4 }, hp: 100, block: true },
  stone_block: { name: 'Stone Wall', icon: '⬜', cost: { stone: 6 }, hp: 250, block: true },
  iron_block: { name: 'Iron Wall', icon: '🔳', cost: { iron: 5 }, hp: 500, block: true },
  campfire: { name: 'Campfire + Force Field', icon: '🔥', cost: { wood: 5, rocks: 4 }, hp: 60 },
  torch: { name: 'Torch', icon: '🕯️', cost: { wood: 1, coal: 1 }, hp: 20 },
  tent: { name: 'Tent', icon: '⛺', cost: { leaves: 10, wood: 6 }, hp: 80, shelter: true },
  thatch_roof: { name: 'Roof', icon: '🛖', cost: { leaves: 6, wood: 2 }, hp: 60, block: true, roof: true },
  crate: { name: 'Stash Crate', icon: '📦', cost: { wood: 10 }, hp: 120 },
  turret: { name: 'Turret', icon: '🗼', cost: { wood: 10, stone: 6, iron: 2 }, hp: 100, defense: { damage: 5, range: 16, rate: 1.0 } },
  laser: { name: 'Laser', icon: '🔆', cost: { wood: 10, stone: 6, iron: 2 }, hp: 100, defense: { damage: 10, range: 16, rate: 1.0 } },
  arrow_turret: { name: 'Bow Turret', icon: '🏹', cost: { wood: 12, stone: 3 }, hp: 100, defense: { damage: 4, range: 22, rate: 0.7 } },
  car: { name: 'Monster Car', icon: '🚙', cost: { wood: 20, stone: 4, iron: 6 }, hp: 100, vehicle: true },
};
// When a block breaks it drops roughly half its materials back as scraps.
export const SCRAP_RETURN = 0.5;

export const REVIVE_COST = { wood: 5, stone: 2 }; // worker/soldier (see ROLE_COST for archers)

// ---------- Resource nodes ----------
export const NODE_TYPES = {
  small_tree: { name: 'Small Tree', hp: 20, tool: 'chop', drops: { wood: 5, leaves: 2 }, respawn: 240 },
  big_tree: { name: 'Big Tree', hp: 55, tool: 'chop', drops: { wood: 20, leaves: 5 }, respawn: 300 },
  palm: { name: 'Palm Tree', hp: 25, tool: 'chop', drops: { wood: 8, leaves: 3, coconut: 2 }, respawn: 240 },
  bush: { name: 'Berry Bush', hp: 1, tool: 'any', drops: { berries: 3 }, respawn: 120 },
  pine: { name: 'Pine Tree', hp: 40, tool: 'chop', drops: { wood: 14, leaves: 3 }, respawn: 300 },
  leaf_bush: { name: 'Leafy Bush', hp: 1, tool: 'any', drops: { leaves: 4 }, respawn: 90 },
  rock: { name: 'Loose Rocks', hp: 1, tool: 'any', drops: { rocks: 3 }, respawn: 150 },
  boulder: { name: 'Big Stone', hp: 40, tool: 'mine', drops: { stone: 12 }, respawn: 300 },
  coal_ore: { name: 'Coal', hp: 30, tool: 'mine', drops: { coal: 3 }, respawn: 240 },
  iron_ore: { name: 'Iron', hp: 55, tool: 'mine', drops: { iron: 8 }, respawn: 300 },
};

// ---------- Monsters ----------
export const MONSTERS = {
  // every monster has 10 health and does 5 damage (except the boss!)
  zombie: { name: 'Zombie', icon: '🧟', hp: 10, speed: 2.6, damage: 5, blockDamage: 5, range: 1.8, drops: { berries: 2 } },
  gremlin: { name: 'Gremlin', icon: '👺', hp: 10, speed: 5.0, damage: 5, blockDamage: 5, range: 1.5, drops: { coal: 1 }, wrecker: true },
  dragon: { name: 'Dragon', icon: '🐉', hp: 10, speed: 6.0, damage: 5, blockDamage: 5, range: 3.5, drops: { iron: 6 }, flying: true },
  clown: { name: 'Evil Clown', icon: '🤡', hp: 10, speed: 4.2, damage: 5, blockDamage: 5, range: 1.8, drops: { berries: 3, coconut: 1 } },
  crab: { name: 'Rock Crab', icon: '🦀', hp: 10, speed: 3.0, damage: 5, blockDamage: 5, range: 1.6, drops: { raw_crab: 1 } },
  serpent: { name: 'Sea Serpent', icon: '🐍', hp: 10, speed: 4.0, damage: 5, blockDamage: 0, range: 6, drops: { salmon: 2 }, water: true },
  boss: { name: 'The Nightmare King', icon: '👹', hp: 300, speed: 3.2, damage: 10, blockDamage: 40, range: 4.5, drops: { iron: 40, golden_tuna: 3 }, boss: true },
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
  return ISLAND_R + 13 * Math.sin(3 * theta + s) + 7 * Math.sin(7 * theta + s * 2) + 4 * Math.sin(11 * theta + s * 3) + 2 * Math.sin(17 * theta + s * 5);
}

export const SEA_LEVEL = 0;

// ---------- Rivers ----------
// Streams run from the mountain down to the sea, with teeny creeks feeding into them.
const riverCache = new Map();
const RG = 2, RMIN = -370, RN = 370; // distance grid: 2-unit cells covering the island
export function riverPaths(seed) { return riverData(seed).paths; }
function riverData(seed) {
  let data = riverCache.get(seed);
  if (data) return data;
  const rng = mulberry32(seed ^ 0x51ee);
  const crashAngle = mulberry32(seed ^ 0x5eed)() * Math.PI * 2; // same as the server's crash site
  const paths = [], ponds = [];
  // water always flows downhill: each point's water level is never higher than the one before
  const finish = (pts, startLevel = Infinity) => {
    let wl = startLevel;
    for (const p of pts) { wl = Math.min(wl - 0.004, baseHeight(p.x, p.z, seed) - 0.45); p.wl = wl; }
    return pts;
  };
  for (const off of [1.0, 1.85, 2.7, 3.55, 4.4, 5.25]) {
    const a = crashAngle + off + (rng() - 0.5) * 0.3;
    const R = coastRadius(a, seed);
    const r0 = R * (0.12 + rng() * 0.08), rEnd = R + 12;
    const ph = rng() * 6.28, amp = 6 + rng() * 6, freq = 5 + rng() * 3;
    const pts = [];
    for (let r = r0; r <= rEnd; r += 1.5) {
      const s2 = (r - r0) / (rEnd - r0);
      const lateral = amp * Math.sin(s2 * freq + ph) * (0.4 + s2 * 0.6);
      const th = a + lateral / r;
      pts.push({ x: Math.cos(th) * r, z: Math.sin(th) * r, w: 0.7 + s2 * 1.1, s: s2 });
    }
    finish(pts);
    paths.push({ pts, main: true });
    // teeny creeks that trickle into this stream
    const nCreeks = 3 + Math.floor(rng() * 2);
    for (let c = 0; c < nCreeks; c++) {
      const j = Math.floor(pts.length * (0.25 + rng() * 0.45));
      const J = pts[j], N = pts[Math.min(pts.length - 1, j + 1)];
      const side = rng() < 0.5 ? -1 : 1;
      let dx = N.x - J.x, dz = N.z - J.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
      // creek heads off sideways and a bit upstream, wiggling as it goes
      let hx = -dz * side * 0.8 - dx * 0.6, hz = dx * side * 0.8 - dz * 0.6;
      const len = 22 + rng() * 26, cpts = [];
      let x = J.x, z = J.z;
      const cph = rng() * 6.28;
      for (let t = 0; t <= len; t += 1.2) {
        const turn = Math.sin(t * 0.18 + cph) * 0.08;
        const nx = hx * Math.cos(turn) - hz * Math.sin(turn), nz = hx * Math.sin(turn) + hz * Math.cos(turn);
        hx = nx; hz = nz;
        cpts.push({ x, z, w: 0.3 + 0.18 * (1 - t / len), s: t / len });
        x += hx * 1.2; z += hz * 1.2;
      }
      cpts.reverse(); // flows from its spring down to the stream
      finish(cpts);
      const meet = J.wl;
      for (const p of cpts) p.wl = Math.max(p.wl, meet); // never dips below the stream it joins
      if (baseHeight(cpts[0].x, cpts[0].z, seed) > 1.2) {
        paths.push({ pts: cpts, main: false });
        if (rng() < 0.4) ponds.push({ x: cpts[0].x, z: cpts[0].z, r: 4 + rng() * 3, wl: cpts[0].wl + 0.05 });
      }
    }
  }
  // distance from every grid cell to the closest stream
  const dist = new Float32Array(RN * RN).fill(99), width = new Float32Array(RN * RN).fill(1), level = new Float32Array(RN * RN).fill(-5);
  for (const { pts } of paths) {
    for (let k = 0; k < pts.length - 1; k++) {
      const A = pts[k], B = pts[k + 1];
      const i0 = Math.max(0, Math.floor((Math.min(A.x, B.x) - 8 - RMIN) / RG)), i1 = Math.min(RN - 1, Math.ceil((Math.max(A.x, B.x) + 8 - RMIN) / RG));
      const j0 = Math.max(0, Math.floor((Math.min(A.z, B.z) - 8 - RMIN) / RG)), j1 = Math.min(RN - 1, Math.ceil((Math.max(A.z, B.z) + 8 - RMIN) / RG));
      const dx = B.x - A.x, dz = B.z - A.z, L2 = dx * dx + dz * dz || 1;
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const px = RMIN + i * RG, pz = RMIN + j * RG;
        let t = ((px - A.x) * dx + (pz - A.z) * dz) / L2; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = Math.hypot(px - (A.x + dx * t), pz - (A.z + dz * t));
        const idx = i * RN + j;
        if (d < dist[idx]) { dist[idx] = d; width[idx] = A.w + (B.w - A.w) * t; level[idx] = A.wl + (B.wl - A.wl) * t; }
      }
    }
  }
  data = { paths, dist, width, level, ponds };
  riverCache.set(seed, data);
  return data;
}
// { d: distance to the middle of the nearest stream, w: its half-width, wl: its water level }
export function riverAt(x, z, seed) {
  const D = riverData(seed);
  const fx = (x - RMIN) / RG, fz = (z - RMIN) / RG;
  const i = Math.floor(fx), j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= RN - 1 || j >= RN - 1) return { d: 99, w: 1, wl: -5 };
  const u = fx - i, v = fz - j, a = i * RN + j;
  const lerp2 = (arr) => arr[a] * (1 - u) * (1 - v) + arr[a + RN] * u * (1 - v) + arr[a + 1] * (1 - u) * v + arr[a + RN + 1] * u * v;
  const near = (u < 0.5 ? 0 : RN) + (v < 0.5 ? 0 : 1);
  return { d: lerp2(D.dist), w: lerp2(D.width), wl: D.level[a + near] };
}
// a few rolling hills around the island
const hillCache = new Map();
function hillList(seed) {
  let h = hillCache.get(seed);
  if (!h) {
    const rng = mulberry32(seed ^ 0x4111);
    h = [];
    for (let k = 0; k < 5; k++) { const a = rng() * Math.PI * 2, r = ISLAND_R * (0.38 + rng() * 0.3); h.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, s: ISLAND_R * (0.07 + rng() * 0.05), h: 4 + rng() * 4 }); }
    hillCache.set(seed, h);
  }
  return h;
}
function hills(x, z, seed) {
  let v = 0;
  for (const h of hillList(seed)) { const d2 = (x - h.x) ** 2 + (z - h.z) ** 2; if (d2 < 9 * h.s * h.s) v += h.h * Math.exp(-d2 / (h.s * h.s)); }
  return v;
}
// small ponds where creeks begin
export function pondList(seed) { return riverData(seed).ponds; }
function pondAt(x, z, seed) {
  for (const p of riverData(seed).ponds) { const d = Math.hypot(x - p.x, z - p.z); if (d < p.r + 3) return { p, d }; }
  return null;
}
// standing in stream or pond water (fresh water!)
export function isRiver(x, z, seed) {
  const pd = pondAt(x, z, seed);
  if (pd && pd.d < pd.p.r - 0.3) return true;
  const r = riverAt(x, z, seed);
  return r.d < r.w + 0.5 && r.wl > 0.05;
}
export function riverWaterY(x, z, seed) { return riverAt(x, z, seed).wl; }

// Ground height at (x, z), with stream valleys carved into it.
export function terrainHeight(x, z, seed) {
  let h = baseHeight(x, z, seed);
  if (h < -0.5) return h;
  const pd = pondAt(x, z, seed);
  if (pd) {
    let k = 1 - Math.max(0, pd.d - pd.p.r * 0.4) / (pd.p.r * 0.6 + 3); k = Math.max(0, Math.min(1, k)); k = k * k * (3 - 2 * k);
    h = h + (Math.min(h, pd.p.wl - 1.0) - h) * k;
  }
  const r = riverAt(x, z, seed);
  const reach = r.w * 0.6 + 1.6 + r.w;
  if (r.d > r.w * 0.5 + reach) return h;
  let k = 1 - Math.max(0, r.d - r.w * 0.5) / reach;
  k = k * k * (3 - 2 * k);
  const bed = r.wl - (0.3 + r.w * 0.28);
  return h + (Math.min(h, bed) - h) * k;
}

// Ground height before the streams are carved. Beach ring around the edge, jungle hills in the middle.
export function baseHeight(x, z, seed) {
  const r = Math.hypot(x, z);
  const R = coastRadius(Math.atan2(z, x), seed);
  const t = r / R;
  if (t > 1) return Math.max(-7, -0.4 - (t - 1) * 40);
  if (t > BEACH_T) {
    const k = (t - BEACH_T) / (1 - BEACH_T); // 0 at jungle edge, 1 at water line
    return 1.1 * (1 - k) - 0.4 * k;
  }
  const n = noise2(x * 0.016, z * 0.016, seed) * 3.4 + noise2(x * 0.055, z * 0.055, seed + 7) * 1.0 + noise2(x * 0.19, z * 0.19, seed + 13) * 0.25;
  const mountain = 13 * Math.exp(-((r / (R * 0.24)) ** 2)) + 3 * Math.exp(-((r / (R * 0.5)) ** 2)) + hills(x, z, seed);
  const edge = Math.min(1, (BEACH_T - t) / 0.07); // blend into beach
  return 1.1 + (n + mountain) * edge;
}

export function isBeach(x, z, seed) {
  const t = Math.hypot(x, z) / coastRadius(Math.atan2(z, x), seed);
  return t > BEACH_T && t <= 1;
}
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
