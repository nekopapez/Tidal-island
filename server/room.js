// One island = one Room. The server runs the whole simulation; browsers just draw it.
import {
  CELL, DAYS_PER_WAVE, WAVES_TO_WIN, NIGHT_START, BASE_CARRY, WAGON_CARRY, BASE_POUCH, POUCH_SLOTS,
  STASH_RANGE, CART_CARRY, BACKPACK_SLOTS, FIELD_RADIUS, FIELD_HP, MAX_PASSENGERS, CASTAWAYS, RECRUIT_COST, TENT_RADIUS, TENT_BEDS, SPEEDS, ITEMS, RECIPES, BUILDABLES, SCRAP_RETURN, REVIVE_COST, NODE_TYPES,
  MONSTERS, ISLAND_LIMIT, GAME_DAYS, PLAYER_HP, NPC_HP, BOSS_DAY, NIGHT_MONSTERS, DISASTERS, ROLE_COST, DISASTER_EVERY, CAR_RAM_DAMAGE, UPGRADES, MAX_UPGRADE, upgradeCost, upgradeBoost, monsterDay, waveStats, mulberry32, terrainHeight, isBeach, coastRadius, riverAt, isRiver, cellKey, toCell, cellCenter, cellBase,
} from '../public/shared.js';

const TICK = 0.1;
const MAX_BLOCK_LEVEL = 7;
const BEDROCK = 'bedrock';

function dist2(ax, az, bx, bz) { const dx = ax - bx, dz = az - bz; return dx * dx + dz * dz; }
function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
function rint(rng, a, b) { return a + Math.floor(rng() * (b - a + 1)); }

export class Room {
  constructor(code, opts = {}, net = {}) {
    this.code = code;
    this.net = net; // { broadcast(event, data), sendTo(id, event, data) }
    this.seed = opts.seed ?? Math.floor(Math.random() * 1e9);
    this.speed = SPEEDS[opts.speed] ? opts.speed : 'normal';
    this.daySeconds = opts.daySeconds || SPEEDS[this.speed].daySeconds;
    this.rng = mulberry32(this.seed ^ 0x5eed);
    this.time = 0;
    this.wavesSurvived = 0;
    this.wavesFaced = 0;
    this.wave = null;
    this.waveDir = null;
    this.nextId = 1;
    this.players = new Map();     // socket id -> player
    this.saved = {};              // player key -> saved player state (for reconnects)
    this.nodes = new Map();
    this.blocks = new Map();      // cellKey -> block
    this.placed = new Map();      // campfires, torches, crates
    this.pickups = new Map();
    this.chests = new Map();
    this.monsters = new Map();
    this.passengers = [];
    this.stash = {};
    this.escaped = [];
    this.spawnTimer = 0;
    this.lastActive = Date.now();
    this.events = [];
    if (opts.state) this.load(opts.state); else this.generate();
    if (!this.schedule) this.schedule = this.makeSchedule(1, GAME_DAYS);
    this.tsunamis ??= 0; this.disastersSurvived ??= 0; this.rescued ??= false;
    this.upgrades ??= Object.fromEntries(Object.keys(UPGRADES).map(k => [k, 1]));
  }

  id(prefix) { return prefix + (this.nextId++).toString(36); }
  broadcast(ev, data) { this.net.broadcast?.(ev, data); }
  sendTo(id, ev, data) { this.net.sendTo?.(id, ev, data); }
  msg(text, kind = 'info', to = null) {
    if (to) this.sendTo(to, 'msg', { text, kind }); else this.broadcast('msg', { text, kind });
  }
  fx(type, x, y, z, extra = {}) { this.broadcast('fx', { type, x, y, z, ...extra }); }

  get day() { return Math.floor(this.time / this.daySeconds) + 1; }
  get dayFrac() { return (this.time / this.daySeconds) % 1; }
  get isNight() { return this.dayFrac >= NIGHT_START; }
  get nextWaveTime() { const d = this.nextDisaster(); return d ? (d.day - 1 + 0.3) * this.daySeconds : Infinity; }
  // A few random disaster days (never two days in a row); the last day always has one.
  makeSchedule(fromDay, toDay) {
    const types = Object.keys(DISASTERS), list = [];
    for (let d = Math.ceil(fromDay / DISASTER_EVERY) * DISASTER_EVERY || DISASTER_EVERY; d <= toDay; d += DISASTER_EVERY) if (d >= fromDay) list.push(d);
    let last = this.lastDisasterType || null;
    return list.map(day => {
      let type = types[Math.floor(this.rng() * types.length)];
      if (type === last) type = types[(types.indexOf(type) + 1) % types.length];
      last = type; this.lastDisasterType = type;
      const dirs = [['NORTH', 0, 1], ['SOUTH', 0, -1], ['EAST', -1, 0], ['WEST', 1, 0]];
      const dd = dirs[Math.floor(this.rng() * 4)];
      return { day, type, dir: { name: dd[0], vx: dd[1], vz: dd[2] }, done: false };
    });
  }
  nextDisaster() { return this.schedule?.find(d => !d.done) || null; }
  ground(x, z) { return terrainHeight(x, z, this.seed); }

  // ---------------------------------------------------------------- world generation
  generate() {
    const rng = this.rng, seed = this.seed;
    const crashAngle = rng() * Math.PI * 2;
    const R = coastRadius(crashAngle, seed);
    this.crash = {
      angle: crashAngle,
      x: Math.cos(crashAngle) * R * 0.945, z: Math.sin(crashAngle) * R * 0.945,
    };
    this.base = { x: Math.cos(crashAngle) * R * 0.855, z: Math.sin(crashAngle) * R * 0.855 };
    this.spawn = { x: this.base.x - Math.cos(crashAngle) * 4, z: this.base.z - Math.sin(crashAngle) * 4 };

    // Caves (domes of unbreakable rock with ores inside)
    this.caves = [];
    for (let c = 0; c < 6; c++) {
      let x, z, tries = 0;
      do {
        const a = crashAngle + Math.PI * (0.55 + c * 0.45) + (rng() - 0.5) * 0.4;
        const r = 80 + rng() * 160;
        x = Math.cos(a) * r; z = Math.sin(a) * r; tries++;
      } while (tries < 120 && (this.caves.some(cv => dist2(cv.x, cv.z, x, z) < 65 * 65) || riverAt(x, z, this.seed).d < 16));
      const entrance = Math.atan2(-z, -x) + (rng() - 0.5); // roughly faces island center
      void c;
      this.caves.push({ x, z, entrance });
      this.buildCave(x, z, entrance);
    }

    const blocked = (x, z, pad = 0) => {
      if (dist2(x, z, this.base.x, this.base.z) < (16 + pad) ** 2) return true;
      if (dist2(x, z, this.crash.x, this.crash.z) < 14 ** 2) return true;
      for (const cv of this.caves) if (dist2(x, z, cv.x, cv.z) < (13 + pad) ** 2) return true;
      return false;
    };
    const randomLand = (beach) => {
      for (let t = 0; t < 60; t++) {
        const a = rng() * Math.PI * 2;
        const R2 = coastRadius(a, seed);
        const r = beach ? R2 * (0.915 + rng() * 0.075) : Math.sqrt(rng()) * R2 * 0.885;
        const x = Math.cos(a) * r, z = Math.sin(a) * r;
        if (!blocked(x, z) && this.ground(x, z) > 0.2 && riverAt(x, z, seed).d > riverAt(x, z, seed).w + 2) return { x, z };
      }
      return null;
    };
    const addNode = (type, p) => {
      if (!p) return;
      const id = this.id('n');
      this.nodes.set(id, { id, type, x: p.x, z: p.z, hp: NODE_TYPES[type].hp, alive: true, respawnAt: 0 });
    };
    for (let i = 0; i < 980; i++) addNode('small_tree', randomLand(false));
    for (let i = 0; i < 580; i++) addNode('big_tree', randomLand(false));
    for (let i = 0; i < 230; i++) addNode('palm', randomLand(true));
    for (let i = 0; i < 420; i++) addNode('bush', randomLand(false));
    for (let i = 0; i < 660; i++) addNode('leaf_bush', randomLand(false));
    // pine forest up on the mountain and hills
    for (let i = 0, t = 0; i < 290 && t < 6000; t++) {
      const q = randomLand(false);
      if (q && this.ground(q.x, q.z) > 5.5) { addNode('pine', q); i++; }
    }
    for (let i = 0; i < 250; i++) addNode('rock', randomLand(rng() < 0.4));
    for (let i = 0; i < 230; i++) addNode('boulder', randomLand(false));
    // a few starter resources close to camp
    for (let i = 0; i < 14; i++) {
      const a = rng() * Math.PI * 2, r = 18 + rng() * 14;
      const p = { x: this.base.x + Math.cos(a) * r, z: this.base.z + Math.sin(a) * r };
      if (this.ground(p.x, p.z) > 0.2 && !blocked(p.x, p.z, -6) && riverAt(p.x, p.z, this.seed).d > 4) addNode(['small_tree', 'leaf_bush', 'rock', 'palm', 'bush', 'leaf_bush'][i % 6], p);
    }
    // ores inside caves
    for (const cv of this.caves) {
      for (let k = 0; k < 7; k++) {
        const a = rng() * Math.PI * 2, r = 1.5 + rng() * 4.5;
        addNode(k < 4 ? 'coal_ore' : 'iron_ore', { x: cv.x + Math.cos(a) * r, z: cv.z + Math.sin(a) * r });
      }
    }

    // Stone passengers around the crash site
    for (let k = 0; k < MAX_PASSENGERS; k++) {
      const a = crashAngle + Math.PI + (rng() - 0.5) * 2.8;
      const r = 6 + rng() * 30;
      let x = this.crash.x + Math.cos(a) * r, z = this.crash.z + Math.sin(a) * r;
      if (this.ground(x, z) < 0.2) { x = this.base.x + (rng() - 0.5) * 16; z = this.base.z + (rng() - 0.5) * 16; }
      this.passengers.push({ id: 'p' + k, x, z, hx: x, hz: z, ry: rng() * 6.28, state: 'stone', role: null, hp: NPC_HP, owner: null });
    }

    // Friendly castaways living alone in the jungle
    const NAMES = ['Sam', 'Maya', 'Leo', 'Ava', 'Kai', 'Zoe', 'Finn', 'Lily', 'Max', 'Ruby', 'Theo', 'Nia'];
    for (let k = 0; k < CASTAWAYS; k++) {
      let p = null;
      for (let t = 0; t < 40 && !p; t++) { const q = randomLand(false); if (q && dist2(q.x, q.z, this.base.x, this.base.z) > 45 * 45) p = q; }
      if (!p) continue;
      this.passengers.push({ id: 'c' + k, kind: 'castaway', name: NAMES[k % NAMES.length], x: p.x + 2, z: p.z, hx: p.x, hz: p.z, ry: 0, state: 'castaway', role: null, hp: NPC_HP, owner: null });
    }
    for (let k = 0; k < 42; k++) this.spawnChest(false);
    this.randomLand = randomLand;
  }

  buildCave(cx, cz, entrance) {
    const ci = toCell(cx), cj = toCell(cz);
    const R = 4;
    for (let di = -5; di <= 5; di++) for (let dj = -5; dj <= 5; dj++) {
      const d = Math.hypot(di, dj);
      const ang = Math.atan2(dj, di);
      let da = Math.abs(ang - entrance) % (Math.PI * 2); if (da > Math.PI) da = Math.PI * 2 - da;
      const i = ci + di, j = cj + dj;
      if (d >= R - 0.5 && d < R + 0.7) {
        for (let l = 0; l < 3; l++) {
          if (da < 0.42 && l < 2) continue; // entrance
          this.blocks.set(cellKey(i, j, l), { i, j, l, type: BEDROCK, hp: -1 });
        }
      }
      if (d < R + 0.7) this.blocks.set(cellKey(i, j, 3), { i, j, l: 3, type: BEDROCK, hp: -1 });
    }
  }

  spawnChest(washed) {
    const rng = this.rng;
    let p = null;
    for (let t = 0; t < 40 && !p; t++) {
      const a = rng() * Math.PI * 2, R = coastRadius(a, this.seed);
      const r = washed ? R * (0.93 + rng() * 0.05) : Math.sqrt(rng()) * R * 0.86;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      if (this.ground(x, z) > 0.1 && !this.blockAt(toCell(x), toCell(z), 0) && !isRiver(x, z, this.seed)) p = { x, z };
    }
    if (!p) return;
    const loot = {};
    const table = washed
      ? [['iron', 6, 12], ['stone', 8, 16], ['wood', 8, 16], ['bottle_fresh', 1, 2], ['cooked_tuna', 1, 1], ['coal', 3, 5], ['bandage', 1, 3]]
      : [['bottle_empty', 1, 1], ['bottle_fresh', 1, 2], ['berries', 3, 6], ['cooked_crab', 1, 2], ['coal', 2, 4],
        ['iron', 3, 6], ['rocks', 3, 5], ['bandage', 1, 2], ['leaves', 4, 6], ['coconut', 1, 2]];
    const n = washed ? 3 : 2 + Math.floor(rng() * 2);
    for (let k = 0; k < n; k++) {
      const [item, a, b] = table[Math.floor(rng() * table.length)];
      loot[item] = (loot[item] || 0) + rint(rng, a, b);
    }
    if (!washed && rng() < 0.12) loot.fishing_rod = 1;
    const id = this.id('c');
    const chest = { id, x: p.x, z: p.z, washed, loot };
    this.chests.set(id, chest);
    this.broadcast('chest', { id, x: p.x, z: p.z, washed });
  }

  // ---------------------------------------------------------------- serialization
  serialize() {
    return {
      v: 1, code: this.code, seed: this.seed, speed: this.speed, daySeconds: this.daySeconds, time: this.time,
      wavesSurvived: this.wavesSurvived, wavesFaced: this.wavesFaced, nextId: this.nextId, crash: this.crash,
      base: this.base, spawn: this.spawn, caves: this.caves,
      nodes: [...this.nodes.values()], blocks: [...this.blocks.values()], placed: [...this.placed.values()],
      chests: [...this.chests.values()], passengers: this.passengers, stash: this.stash,
      saved: { ...this.saved, ...Object.fromEntries([...this.players.values()].map(p => [p.key, this.savePlayer(p)])) },
      escaped: this.escaped, nextStormAt: this.nextStormAt, schedule: this.schedule, upgrades: this.upgrades, tsunamis: this.tsunamis, disastersSurvived: this.disastersSurvived, rescued: this.rescued, nightType: this.nightType, bossSpawned: this.bossSpawned,
    };
  }
  load(s) {
    Object.assign(this, {
      seed: s.seed, speed: s.speed, daySeconds: s.daySeconds, time: s.time, wavesSurvived: s.wavesSurvived,
      wavesFaced: s.wavesFaced, nextId: s.nextId, crash: s.crash, base: s.base, spawn: s.spawn, caves: s.caves,
      stash: s.stash || {}, saved: s.saved || {}, escaped: s.escaped || [], nextStormAt: s.nextStormAt, schedule: s.schedule, upgrades: s.upgrades, tsunamis: s.tsunamis, disastersSurvived: s.disastersSurvived, rescued: s.rescued, nightType: s.nightType, bossSpawned: s.bossSpawned,
    });
    this.rng = mulberry32((this.seed ^ 0x5eed) + this.nextId);
    for (const n of s.nodes) this.nodes.set(n.id, n);
    for (const b of s.blocks) this.blocks.set(cellKey(b.i, b.j, b.l), b);
    for (const p of s.placed) this.placed.set(p.id, p);
    for (const c of s.chests) this.chests.set(c.id, c);
    this.passengers = s.passengers.map(p => ({ ...p, task: null, carry: null }));
  }

  // ---------------------------------------------------------------- players
  savePlayer(p) {
    return { name: p.name, look: p.look, inv: p.inv, tools: p.tools, hp: p.hp, food: p.food, water: p.water,
      x: p.x, y: p.y, z: p.z, selected: p.selected, survived: p.survived, escaped: p.escaped };
  }
  addPlayer(id, { name, look, key }) {
    const s = this.saved[key];
    const p = {
      id, key, name, look,
      x: this.spawn.x + (Math.random() - 0.5) * 4, z: this.spawn.z + (Math.random() - 0.5) * 4, y: 0, ry: 0, anim: 0,
      hp: PLAYER_HP, food: 100, water: 100, inv: {}, tools: ['axe'], selected: 'axe', survived: 0, escaped: false,
      down: false, respawnAt: 0, lastHit: 0, cooking: null, fishing: null, joinedAt: Date.now(),
    };
    if (s) Object.assign(p, { inv: s.inv, tools: s.tools, hp: Math.min(PLAYER_HP, Math.max(PLAYER_HP * 0.5, s.hp)), food: Math.max(40, s.food),
      water: Math.max(40, s.water), x: s.x, y: s.y, z: s.z, selected: s.selected, survived: s.survived || 0, escaped: !!s.escaped });
    if (this.rescued && !p.tools.includes('speedboat')) p.tools.push('speedboat');
    p.y = this.ground(p.x, p.z) + 0.1;
    this.players.set(id, p);
    this.msg(`${name} ${s ? 'is back on' : 'washed up on'} the island!`, 'join');
    this.broadcast('player_join', this.publicPlayer(p));
    return p;
  }
  removePlayer(id) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.driving) this.parkCar(p);
    this.saved[p.key] = this.savePlayer(p);
    this.players.delete(id);
    this.broadcast('player_leave', { id });
    this.msg(`${p.name} left the island.`, 'join');
    this.lastActive = Date.now();
  }
  publicPlayer(p) {
    return { id: p.id, name: p.name, look: p.look, x: p.x, y: p.y, z: p.z, ry: p.ry, hp: p.hp, sel: p.selected, down: p.down };
  }
  privateState(p) {
    return { inv: p.inv, tools: p.tools, selected: p.selected, hp: p.hp, maxHp: PLAYER_HP, food: p.food, water: p.water,
      carry: this.carried(p), carryMax: this.carryMax(p), pouch: this.pouchCount(p), pouchMax: this.pouchMax(p),
      cooking: p.cooking ? { item: p.cooking.item, left: p.cooking.until - this.time, total: p.cooking.total } : null,
      fishing: p.fishing ? p.fishing.state : null, survived: p.survived, escaped: p.escaped, down: p.down, exposed: !!p.exposed, driving: p.driving || null };
  }
  sync(p) { this.sendTo(p.id, 'me', this.privateState(p)); }

  initPayload(p) {
    return {
      you: p.id, code: this.code, seed: this.seed, speed: this.speed, daySeconds: this.daySeconds,
      crash: this.crash, base: this.base, caves: this.caves,
      nodes: [...this.nodes.values()].map(n => ({ id: n.id, type: n.type, x: n.x, z: n.z, alive: n.alive })),
      blocks: [...this.blocks.values()],
      placed: [...this.placed.values()],
      pickups: [...this.pickups.values()],
      chests: [...this.chests.values()].map(c => ({ id: c.id, x: c.x, z: c.z, washed: c.washed })),
      passengers: this.passengers.map(n => this.publicNpc(n)),
      players: [...this.players.values()].map(q => this.publicPlayer(q)),
      stash: this.stash, me: this.privateState(p), clock: this.clock(), escaped: this.escaped,
    };
  }
  publicNpc(n) { return { id: n.id, x: n.x, z: n.z, ry: n.ry, state: n.state, role: n.role, hp: n.hp, carrying: !!n.carry, kind: n.kind || 'passenger', name: n.name, hx: n.hx, hz: n.hz }; }

  // ---------------------------------------------------------------- inventory helpers
  carried(p) { return (p.inv.wood || 0) + (p.inv.stone || 0) + (p.inv.iron || 0); }
  carryMax(p) { return p.tools.includes('cart') ? CART_CARRY : p.tools.includes('wagon') ? WAGON_CARRY : BASE_CARRY; }
  pouchCount(p) { let n = 0; for (const k in p.inv) if (ITEMS[k]?.kind === 'small') n += p.inv[k]; return n; }
  pouchMax(p) { return p.tools.includes('backpack') ? BACKPACK_SLOTS : p.tools.includes('pouch') ? POUCH_SLOTS : BASE_POUCH; }
  // Give items to a player; returns how many did not fit
  give(p, item, amount) {
    const def = ITEMS[item];
    if (!def || amount <= 0) return 0;
    if (def.kind === 'tool') { if (!p.tools.includes(item)) p.tools.push(item); return 0; }
    const room = def.kind === 'heavy' ? this.carryMax(p) - this.carried(p) : this.pouchMax(p) - this.pouchCount(p);
    const n = Math.max(0, Math.min(room, amount));
    if (n > 0) p.inv[item] = (p.inv[item] || 0) + n;
    return amount - n;
  }
  take(p, item, n = 1) {
    if ((p.inv[item] || 0) < n) return false;
    p.inv[item] -= n; if (p.inv[item] <= 0) delete p.inv[item];
    return true;
  }
  stashSpots() {
    const spots = [{ x: this.base.x, z: this.base.z }];
    for (const pl of this.placed.values()) if (pl.type === 'crate') spots.push(pl);
    return spots;
  }
  nearStash(x, z, range = STASH_RANGE) { return this.stashSpots().some(s => dist2(s.x, s.z, x, z) < range * range); }
  canPay(p, cost) {
    const useStash = this.nearStash(p.x, p.z);
    for (const k in cost) {
      const have = (p.inv[k] || 0) + (useStash ? (this.stash[k] || 0) : 0);
      if (have < cost[k]) return false;
    }
    return true;
  }
  pay(p, cost) {
    if (!this.canPay(p, cost)) return false;
    let stashChanged = false;
    for (const k in cost) {
      let need = cost[k];
      const fromInv = Math.min(need, p.inv[k] || 0);
      if (fromInv) { this.take(p, k, fromInv); need -= fromInv; }
      if (need > 0) { this.stash[k] -= need; if (this.stash[k] <= 0) delete this.stash[k]; stashChanged = true; }
    }
    if (stashChanged) this.broadcast('stash', this.stash);
    return true;
  }
  dropPickup(item, amount, x, z, spread = 1.2) {
    if (amount <= 0) return;
    const id = this.id('k');
    const pk = { id, item, amount, x: x + (Math.random() - 0.5) * spread, z: z + (Math.random() - 0.5) * spread, expires: this.time + 600 };
    pk.y = this.surfaceY(pk.x, pk.z);
    this.pickups.set(id, pk);
    this.broadcast('pickup', pk);
  }
  surfaceY(x, z) {
    const i = toCell(x), j = toCell(z);
    let top = this.ground(x, z);
    for (let l = 0; l <= MAX_BLOCK_LEVEL; l++) if (this.blockAt(i, j, l) && this.blocks.get(cellKey(i, j, l)).type !== BEDROCK) top = Math.max(top, cellBase(i, j, this.seed) + (l + 1) * CELL);
    return top;
  }
  blockAt(i, j, l) { return this.blocks.has(cellKey(i, j, l)); }

  // ---------------------------------------------------------------- player actions
  handle(id, type, d = {}) {
    const p = this.players.get(id);
    if (!p) return;
    if (p.down && type !== 'move') return;
    switch (type) {
      case 'move': return this.onMove(p, d);
      case 'select': if (p.tools.includes(d.item) || (p.inv[d.item] > 0) || BUILDABLES[d.item]) { p.selected = d.item; this.sync(p); } return;
      case 'hit': return this.onHit(p, d);
      case 'use': return this.onUse(p, d);
      case 'craft': return this.onCraft(p, d);
      case 'build': return this.onBuild(p, d);
      case 'demolish': return this.onDemolish(p, d);
      case 'interact': return this.onInteract(p, d);
      case 'stash': return this.onStash(p, d);
      case 'upgrade': {
        const k = d.kind;
        if (!UPGRADES[k]) return;
        const lvl = this.upgrades[k] || 1;
        if (lvl >= MAX_UPGRADE) return this.msg(`${UPGRADES[k].name} are already max level!`, 'info', p.id);
        const cost = upgradeCost(k, lvl);
        if (!this.pay(p, cost)) return this.msg(`Upgrading ${UPGRADES[k].name} needs ${costText(cost)} (your bag + stash).`, 'warn', p.id);
        this.upgrades[k] = lvl + 1;
        // stronger defenses also get more health
        for (const pl of this.placed.values()) if (pl.type === k) { pl.hp += 25; this.broadcast('placed', pl); }
        this.msg(`⬆️ ${p.name} upgraded ${UPGRADES[k].icon} ${UPGRADES[k].name} to level ${lvl + 1}!`, 'good');
        this.sync(p);
        return;
      }
      case 'chat': {
        const text = String(d.text || '').replace(/[<>]/g, '').slice(0, 80).trim();
        if (text) this.broadcast('chat', { id: p.id, name: p.name, text });
        return;
      }
      case 'debug': {
        if (process.env.ALLOW_DEBUG !== '1') return;
        if (d.skip) this.time += Number(d.skip) || 0;
        if (d.give) for (const k in d.give) this.give(p, k, d.give[k]);
        if (d.stash) { for (const k in d.stash) this.stash[k] = (this.stash[k] || 0) + d.stash[k]; this.broadcast('stash', this.stash); }
        if (d.waves != null) { this.wavesSurvived = d.waves; this.wavesFaced = d.waves; }
        if (d.spawn) this.spawnMonster(d.spawn, !!d.boss, d.at);
        if (d.storm) { this.storm = null; this.nextStormAt = this.time + 1; }
        if (d.disaster && DISASTERS[d.disaster] && !this.activeDisaster && !this.wave) {
          const dir = { name: 'NORTH', vx: 0, vz: 1 };
          this.activeDisaster = d.disaster; this.broadcast('banner', { kind: 'disaster', type: d.disaster });
          if (d.disaster === 'tsunami') { this.waveDir = dir; this.startWave(); } else if (d.disaster === 'earthquake') this.startQuake(); else this.startTornado(dir);
        }
        if (d.nightType) this.nightType = d.nightType;
        if (d.clear) for (const m of [...this.monsters.values()]) this.killMonster(m, null, true);
        if (d.nospawn != null) this.noSpawn = !!d.nospawn;
        this.sync(p);
        return;
      }
      case 'look': {
        if (d.look && typeof d.look === 'object') { p.look = sanitizeLook(d.look); this.broadcast('player_look', { id: p.id, look: p.look }); }
        return;
      }
    }
  }

  onMove(p, d) {
    if (p.down) return;
    const px = p.x, pz = p.z, pt = p.moveT ?? this.time;
    const x = Number(d.x), y = Number(d.y), z = Number(d.z);
    if (![x, y, z].every(Number.isFinite)) return;
    const lim = ISLAND_LIMIT;
    const r = Math.hypot(x, z);
    const k = r > lim ? lim / r : 1;
    p.x = x * k; p.z = z * k; p.y = clamp(y, -10, 60); p.ry = Number(d.ry) || 0; p.anim = d.anim | 0;
    if (p.driving) this.driveCar(p, px, pz, Math.max(0.05, this.time - pt));
    p.moveT = this.time;
    if (p.cooking && !this.nearPlaced(p, 'campfire', 5)) { p.cooking = null; this.msg('You walked away from the fire.', 'warn', p.id); this.sync(p); }
  }

  // Ram monsters with your car!
  driveCar(p, px, pz, dt) {
    const car = this.placed.get(p.driving);
    if (!car) { p.driving = null; return; }
    car.x = p.x; car.z = p.z; car.y = p.y; car.ry = p.ry;
    const speed = Math.hypot(p.x - px, p.z - pz) / dt;
    if (speed < 5) return;
    const vx = (p.x - px) / (speed * dt), vz = (p.z - pz) / (speed * dt);
    for (const m of [...this.monsters.values()]) {
      if (MONSTERS[m.type].flying || MONSTERS[m.type].water) continue;
      if (dist2(m.x, m.z, p.x, p.z) > 3.2 * 3.2 || (m.ramT || 0) > this.time) continue;
      m.ramT = this.time + 0.6;
      m.x += vx * 4; m.z += vz * 4; // knocked flying
      this.damageMonster(m, CAR_RAM_DAMAGE, p);
    }
  }
  parkCar(p) {
    const car = this.placed.get(p.driving);
    p.driving = null;
    if (!car) return;
    car.driver = null; car.x = p.x; car.z = p.z; car.y = this.surfaceY(p.x, p.z); car.ry = p.ry;
    this.broadcast('placed', car);
  }

  weaponDamage(p) {
    const t = ITEMS[p.selected];
    return t && t.kind === 'tool' && t.damage ? t.damage : 3;
  }

  onHit(p, d) {
    const now = this.time;
    if (now - p.lastHit < 0.33) return;
    p.lastHit = now;
    if (d.kind === 'node') {
      const n = this.nodes.get(d.id);
      if (!n || !n.alive || dist2(p.x, p.z, n.x, n.z) > 5.5 * 5.5) return;
      const def = NODE_TYPES[n.type];
      const tool = ITEMS[p.selected];
      if (def.tool === 'chop' && !tool?.chop) return this.msg('You need your Axe selected to chop trees.', 'warn', p.id);
      if (def.tool === 'mine' && !tool?.mine) return this.msg(p.tools.some(t => ITEMS[t]?.mine) ? 'Select your Pickaxe to mine this.' : 'You need a Pickaxe to mine this. Craft one!', 'warn', p.id);
      n.hp -= def.tool === 'any' ? 99 : 10 * (def.tool === 'chop' ? tool.chop : tool.mine);
      this.fx('chip', n.x, this.ground(n.x, n.z) + 1.5, n.z, { node: n.type });
      if (n.hp <= 0) this.harvestNode(n, p);
      else this.broadcast('node', { id: n.id, alive: true, shake: true });
    } else if (d.kind === 'monster') {
      const m = this.monsters.get(d.id);
      if (!m || dist2(p.x, p.z, m.x, m.z) > 6 * 6) return;
      this.damageMonster(m, this.weaponDamage(p), p);
    } else if (d.kind === 'chest') {
      this.onInteract(p, { kind: 'chest', id: d.id });
    }
  }

  harvestNode(n, p) {
    const def = NODE_TYPES[n.type];
    n.alive = false; n.respawnAt = this.time + def.respawn * (this.daySeconds / 300 * 0.5 + 0.5);
    this.broadcast('node', { id: n.id, alive: false });
    const got = [];
    for (const item in def.drops) {
      const amt = def.drops[item];
      const left = p ? this.give(p, item, amt) : amt;
      if (amt - left > 0) got.push(`+${amt - left}${ITEMS[item].kind === 'heavy' ? ' kg' : ''} ${ITEMS[item].name}`);
      if (left > 0) this.dropPickup(item, left, n.x, n.z, 2);
    }
    if (p) {
      if (got.length) this.sendTo(p.id, 'gain', got);
      const over = Object.keys(def.drops).some(k => ITEMS[k].kind === 'heavy') && this.carried(p) >= this.carryMax(p);
      if (over) this.msg(p.tools.includes('wagon') ? 'Your wagon is full! Drop it off at the stash.' : 'Your hands are full! Drop wood at the stash 📦 or craft a Wagon.', 'warn', p.id);
      this.sync(p);
    }
  }

  damageMonster(m, dmg, by) {
    m.hp -= dmg;
    m.hitAt = this.time;
    if (by && by.id) m.target = { kind: 'player', id: by.id };
    this.fx('hit', m.x, m.y + 1.2, m.z, { dmg: Math.round(dmg) });
    if (m.hp <= 0) this.killMonster(m, by);
  }
  killMonster(m, by, silent = false) {
    this.monsters.delete(m.id);
    this.fx('poof', m.x, m.y + 1, m.z, { big: m.boss || m.type === 'dragon' });
    if (silent) return;
    const def = MONSTERS[m.type];
    const drops = def.drops;
    for (const k in drops) {
      if (by && by.inv) { const left = this.give(by, k, drops[k]); if (left) this.dropPickup(k, left, m.x, m.z); }
      else this.dropPickup(k, drops[k], m.x, m.z);
    }
    if (by && by.inv) { this.sendTo(by.id, 'gain', Object.keys(drops).map(k => `+${drops[k]} ${ITEMS[k].name}`)); this.sync(by); }
    if (m.boss) { this.msg(`🏆 ${by?.name || 'Your team'} DEFEATED THE NIGHTMARE KING!`, 'good'); this.broadcast('banner', { kind: 'bossdead' }); }
  }

  onUse(p) {
    const item = p.selected, def = ITEMS[item];
    if (!def) return;
    if (item === 'speedboat') return this.onInteract(p, { kind: 'escape' });
    if (item === 'bottle_salt') return this.msg('Yuck, salty! Boil it at a campfire first (stand by the fire and press E).', 'warn', p.id);
    if (item === 'bottle_empty') return this.onInteract(p, { kind: 'fill' });
    if (item === 'fishing_rod') return this.onInteract(p, { kind: 'fish' });
    if (def.kind !== 'small' || !(def.food || def.water || def.heal)) return;
    if (!this.take(p, item)) return;
    if (def.food) p.food = Math.min(100, p.food + def.food);
    if (def.water) p.water = Math.min(100, p.water + def.water);
    if (def.heal) p.hp = Math.min(PLAYER_HP, p.hp + def.heal);
    if (item === 'bottle_fresh') this.give(p, 'bottle_empty', 1);
    this.sendTo(p.id, 'gain', [`${def.icon} ${def.name}${def.food ? ` +${def.food} food` : ''}${def.water ? ` +${def.water} water` : ''}${def.heal ? ` +${def.heal} health` : ''}`]);
    if (!p.inv[item] && p.selected === item) p.selected = item === 'bottle_fresh' ? 'bottle_empty' : 'axe';
    this.sync(p);
  }

  onCraft(p, d) {
    const r = RECIPES.find(x => x.id === d.id);
    if (!r) return;
    const def = ITEMS[r.out];
    if (def.kind === 'tool' && p.tools.includes(r.out)) return this.msg(`You already have a ${def.name}.`, 'warn', p.id);
    if (def.kind === 'small' && this.pouchCount(p) >= this.pouchMax(p)) return this.msg('Your pouch is full.', 'warn', p.id);
    if (!this.pay(p, r.cost)) return this.msg(`Not enough materials for ${def.name}.`, 'warn', p.id);
    this.give(p, r.out, 1);
    if (def.kind === 'tool' && !def.passive) p.selected = r.out;
    this.sendTo(p.id, 'gain', [`Crafted ${def.icon} ${def.name}!`]);
    this.sync(p);
  }

  onBuild(p, d) {
    const def = BUILDABLES[d.type];
    if (!def) return;
    if (this.wave) return this.msg("You can't build while the wave is hitting!", 'warn', p.id);
    if (def.block) {
      const i = d.i | 0, j = d.j | 0, l = d.l | 0;
      if (l < 0 || l > MAX_BLOCK_LEVEL) return;
      const cx = cellCenter(i), cz = cellCenter(j);
      if (dist2(p.x, p.z, cx, cz) > 10 * 10) return this.msg('Too far away to build there.', 'warn', p.id);
      if (this.blockAt(i, j, l)) return;
      if (l > 0 && !this.supported(i, j, l)) return this.msg('Blocks need something under them or right next to them.', 'warn', p.id);
      if (this.ground(cx, cz) < -0.6) return this.msg("You can't build in deep water.", 'warn', p.id);
      if (!this.pay(p, def.cost)) return this.msg(`Not enough materials for a ${def.name}. Needs ${costText(def.cost)}.`, 'warn', p.id);
      const b = { i, j, l, type: d.type, hp: def.hp, by: p.name };
      this.blocks.set(cellKey(i, j, l), b);
      this.broadcast('block', b);
    } else {
      const x = Number(d.x), z = Number(d.z);
      if (!Number.isFinite(x) || !Number.isFinite(z) || dist2(p.x, p.z, x, z) > 10 * 10) return;
      if (this.ground(x, z) < 0) return this.msg('That needs dry land.', 'warn', p.id);
      if (!this.pay(p, def.cost)) return this.msg(`Not enough materials for a ${def.name}. Needs ${costText(def.cost)}.`, 'warn', p.id);
      const id = this.id('b');
      const pl = { id, type: d.type, x, z, y: this.surfaceY(x, z), hp: def.hp };
      if (d.type === 'campfire') pl.field = FIELD_HP;
      this.placed.set(id, pl);
      this.broadcast('placed', pl);
    }
    this.sync(p);
  }

  onDemolish(p, d) {
    if (this.wave) return;
    if (d.key) {
      const b = this.blocks.get(d.key);
      if (!b || b.type === BEDROCK || dist2(p.x, p.z, cellCenter(b.i), cellCenter(b.j)) > 10 * 10) return;
      if (this.blockAt(b.i, b.j, b.l + 1) && this.blocks.get(cellKey(b.i, b.j, b.l + 1)).type !== BEDROCK) return this.msg('Remove the blocks on top first.', 'warn', p.id);
      this.blocks.delete(d.key);
      this.broadcast('block', { key: d.key, removed: true });
      this.refund(BUILDABLES[b.type].cost, b.hp / BUILDABLES[b.type].hp);
    } else if (d.id) {
      const pl = this.placed.get(d.id);
      if (!pl || pl.driver || dist2(p.x, p.z, pl.x, pl.z) > 10 * 10) return;
      this.placed.delete(d.id);
      this.broadcast('placed', { id: d.id, removed: true });
      this.refund(BUILDABLES[pl.type].cost, 1);
    }
  }
  refund(cost, frac) {
    for (const k in cost) { const n = Math.floor(cost[k] * Math.max(0.25, frac)); if (n) this.stash[k] = (this.stash[k] || 0) + n; }
    this.broadcast('stash', this.stash);
  }

  nearPlaced(p, type, r) {
    for (const pl of this.placed.values()) if (pl.type === type && dist2(pl.x, pl.z, p.x, p.z) < r * r) return pl;
    return null;
  }
  nearWater(p) {
    for (let a = 0; a < 12; a++) {
      const ang = a / 12 * Math.PI * 2;
      for (const r of [1.5, 3, 4.5]) if (this.ground(p.x + Math.cos(ang) * r, p.z + Math.sin(ang) * r) < -0.15) return true;
    }
    return false;
  }

  nearRiver(p) {
    for (const r of [0, 1.5, 3]) for (let a = 0; a < 8; a++) {
      const ang = a / 8 * Math.PI * 2;
      if (isRiver(p.x + Math.cos(ang) * r, p.z + Math.sin(ang) * r, this.seed)) return true;
    }
    return false;
  }

  onInteract(p, d) {
    switch (d.kind) {
      case 'drive': {
        const car = this.placed.get(d.id);
        if (!car || car.type !== 'car' || car.driver || dist2(p.x, p.z, car.x, car.z) > 6 * 6) return;
        if (p.driving) this.parkCar(p);
        car.driver = p.id; p.driving = car.id;
        this.broadcast('placed', car);
        this.sync(p);
        return;
      }
      case 'park': { if (p.driving) { this.parkCar(p); this.sync(p); } return; }
      case 'drink': {
        if (!this.nearRiver(p)) return this.msg('Find a stream to drink from.', 'warn', p.id);
        if (this.time - (p.lastDrink || -9) < 0.8) return;
        p.lastDrink = this.time;
        p.water = Math.min(100, p.water + 20);
        this.sendTo(p.id, 'gain', ['💧 Fresh stream water +20']);
        this.fx('splash', p.x, p.y, p.z);
        this.sync(p);
        return;
      }
      case 'chest': {
        const c = this.chests.get(d.id);
        if (!c || dist2(p.x, p.z, c.x, c.z) > 5 * 5) return;
        this.chests.delete(c.id);
        this.broadcast('chest', { id: c.id, removed: true });
        const got = [];
        for (const k in c.loot) {
          const left = this.give(p, k, c.loot[k]);
          got.push(`${ITEMS[k].icon} +${c.loot[k]} ${ITEMS[k].name}`);
          if (left) this.dropPickup(k, left, c.x, c.z);
        }
        this.sendTo(p.id, 'gain', got);
        this.fx('sparkle', c.x, this.ground(c.x, c.z) + 1, c.z);
        this.sync(p);
        if (!c.washed) setTimeout(() => this.spawnChest(false), 1000 * Math.min(180, this.daySeconds * 0.6));
        return;
      }
      case 'revive': {
        const n = this.passengers.find(x => x.id === d.id);
        if (!n || n.state !== 'stone' || dist2(p.x, p.z, n.x, n.z) > 6 * 6) return;
        if (n.role && n.downUntil) return this.msg(`${n.role === 'soldier' ? 'This soldier' : 'This worker'} is resting. They'll wake up soon.`, 'warn', p.id);
        const role = ROLE_COST[d.role] ? d.role : 'worker';
        if (!this.pay(p, ROLE_COST[role])) return this.msg(`To wake a passenger up as a ${roleName(role)} you need ${costText(ROLE_COST[role])} (your bag + stash).`, 'warn', p.id);
        n.state = 'awake'; n.role = role; n.hp = NPC_HP; n.owner = p.name; n.task = null;
        this.fx('sparkle', n.x, this.ground(n.x, n.z) + 1, n.z, { big: true });
        this.msg(`✨ ${p.name} woke up a passenger as a ${roleName(role)}!`, 'good');
        this.sync(p);
        return;
      }
      case 'recruit': {
        const n = this.passengers.find(x => x.id === d.id);
        if (!n || n.state !== 'castaway' || dist2(p.x, p.z, n.x, n.z) > 7 * 7) return;
        const role = ROLE_COST[d.role] ? d.role : 'worker';
        if (!this.pay(p, ROLE_COST[role])) return this.msg(`${n.name} will join you as a ${roleName(role)} for ${costText(ROLE_COST[role])}.`, 'warn', p.id);
        n.state = 'awake'; n.role = role; n.hp = NPC_HP; n.owner = p.name; n.task = null;
        this.fx('sparkle', n.x, this.ground(n.x, n.z) + 1, n.z, { big: true });
        this.msg(`🤝 ${n.name} the castaway joined ${p.name} as a ${roleName(role)}!`, 'good');
        this.sync(p);
        return;
      }
      case 'role': {
        const n = this.passengers.find(x => x.id === d.id);
        if (!n || n.state !== 'awake' || dist2(p.x, p.z, n.x, n.z) > 6 * 6) return;
        n.role = { worker: 'soldier', soldier: 'archer', archer: 'worker' }[n.role] || 'worker'; n.task = null;
        if (n.carry) { this.depositNpc(n); }
        this.msg(`${n.name || 'Passenger'} is now a ${roleName(n.role)}.`, 'info', p.id);
        return;
      }
      case 'fill': {
        if (!p.inv.bottle_empty) return this.msg('You need an empty bottle. Craft one from a coconut!', 'warn', p.id);
        if (this.nearRiver(p)) {
          this.take(p, 'bottle_empty'); p.inv.bottle_fresh = (p.inv.bottle_fresh || 0) + 1;
          if (p.selected === 'bottle_empty' && !p.inv.bottle_empty) p.selected = 'bottle_fresh';
          this.sendTo(p.id, 'gain', ['💧 Filled with FRESH stream water! No boiling needed.']);
          this.fx('splash', p.x, p.y, p.z); this.sync(p);
          return;
        }
        if (!this.nearWater(p)) return this.msg('Walk to the ocean or a stream to fill your bottle.', 'warn', p.id);
        this.take(p, 'bottle_empty'); p.inv.bottle_salt = (p.inv.bottle_salt || 0) + 1;
        if (p.selected === 'bottle_empty' && !p.inv.bottle_empty) p.selected = 'bottle_salt';
        this.sendTo(p.id, 'gain', ['🌊 Filled with salt water. Boil it at a campfire!']);
        this.fx('splash', p.x, p.y, p.z);
        this.sync(p);
        return;
      }
      case 'feed_fire': {
        const f = this.nearPlaced(p, 'campfire', 5);
        if (!f) return;
        if (f.field >= FIELD_HP) return this.msg('This force field is already at full power.', 'info', p.id);
        if (!this.pay(p, { wood: 2 })) return this.msg('Feed the fire 2 kg of wood to power up its force field.', 'warn', p.id);
        f.field = Math.min(FIELD_HP, f.field + 30);
        this.broadcast('placed', f);
        this.sendTo(p.id, 'gain', [`🔥 Force field powered up: ${f.field}/${FIELD_HP}`]);
        this.sync(p);
        return;
      }
      case 'repair': {
        const b = this.blocks.get(d.key);
        if (!b || b.type === BEDROCK || !p.tools.includes('hammer')) return;
        if (dist2(p.x, p.z, cellCenter(b.i), cellCenter(b.j)) > 7 * 7) return this.msg('Get closer to repair that.', 'warn', p.id);
        const def = BUILDABLES[b.type];
        if (b.hp >= def.hp) return this.msg(`That ${def.name} is already as good as new.`, 'info', p.id);
        const mat = Object.keys(def.cost)[0];
        if (!this.pay(p, { [mat]: 1 })) return this.msg(`You need 1 ${ITEMS[mat].name} to repair this.`, 'warn', p.id);
        b.hp = Math.min(def.hp, b.hp + def.hp * 0.4);
        this.broadcast('block', b);
        this.fx('sparkle', cellCenter(b.i), cellBase(b.i, b.j, this.seed) + b.l * CELL + 1, cellCenter(b.j));
        this.sync(p);
        return;
      }
      case 'cook': {
        const item = d.item || p.selected;
        const def = ITEMS[item];
        if (!this.nearPlaced(p, 'campfire', 5)) return this.msg('Stand next to a campfire to cook.', 'warn', p.id);
        if (!def?.cooksTo || !p.inv[item]) {
          const any = Object.keys(p.inv).find(k => ITEMS[k]?.cooksTo);
          if (!any) return this.msg('Nothing to cook. Try raw fish, crab, or salt water.', 'warn', p.id);
          return this.onInteract(p, { kind: 'cook', item: any });
        }
        if (p.cooking) return;
        p.cooking = { item, until: this.time + def.cookTime, total: def.cookTime };
        this.sync(p);
        return;
      }
      case 'fish': {
        if (!p.tools.includes('fishing_rod')) return this.msg('Craft a Fishing Rod first.', 'warn', p.id);
        if (p.fishing) {
          if (p.fishing.state === 'bite') {
            const r = Math.random();
            const fish = p.fishing.river ? (r < 0.45 ? 'salmon' : 'sardine') : r < 0.08 ? 'golden_tuna' : r < 0.4 ? 'salmon' : 'sardine';
            p.fishing = null;
            const left = this.give(p, fish, 1);
            if (left) { this.dropPickup(fish, 1, p.x, p.z); this.msg('Pouch full, the fish flopped on the ground!', 'warn', p.id); }
            this.sendTo(p.id, 'gain', [`${ITEMS[fish].icon} You caught a ${ITEMS[fish].name}!`]);
            this.fx('splash', p.x, p.y, p.z, { fish });
          } else {
            p.fishing = null;
            this.msg('Too early! The fish swam away.', 'warn', p.id);
          }
          this.sync(p);
          return;
        }
        const river = !this.nearWater(p) && this.nearRiver(p);
        if (!river && !this.nearWater(p)) return this.msg('Stand at the edge of the ocean or a stream to fish.', 'warn', p.id);
        p.fishing = { state: 'wait', biteAt: this.time + 2.5 + Math.random() * 5, river };
        this.sync(p);
        return;
      }
      case 'escape': {
        if (!p.tools.includes('speedboat')) return;
        if (!this.nearWater(p)) return this.msg('Take your speedboat to the edge of the water!', 'warn', p.id);
        if (p.escaped) return;
        p.escaped = true;
        this.escaped.push({ name: p.name, day: this.day, at: Date.now() });
        this.msg(`🚤🏆 ${p.name} ESCAPED THE ISLAND! VICTORY!`, 'good');
        this.sendTo(p.id, 'victory', { day: this.day, waves: this.disastersSurvived, survived: p.survived,
          revived: this.passengers.filter(n => n.role).length, blocks: [...this.blocks.values()].filter(b => b.type !== BEDROCK).length });
        this.sync(p);
        return;
      }
    }
  }

  onStash(p, d) {
    if (!this.nearStash(p.x, p.z, 6)) return this.msg('Walk up to a stash crate 📦 first.', 'warn', p.id);
    if (d.action === 'deposit') {
      let moved = 0;
      for (const k of Object.keys(p.inv)) {
        const def = ITEMS[k];
        if (!def) continue;
        const keepFood = d.keepFood && (def.food || def.water || def.heal || k.startsWith('bottle'));
        if (keepFood) continue;
        this.stash[k] = (this.stash[k] || 0) + p.inv[k]; moved += p.inv[k]; delete p.inv[k];
      }
      if (moved) this.sendTo(p.id, 'gain', [`📦 Stored ${moved} things in the team stash`]);
    } else if (d.action === 'withdraw') {
      const k = d.item, want = Math.max(1, Math.min(d.amount | 0 || 1, this.stash[k] || 0));
      if (!this.stash[k]) return;
      const left = this.give(p, k, want);
      const got = want - left;
      if (!got) return this.msg(ITEMS[k].kind === 'heavy' ? 'Your hands are full.' : 'Your pouch is full.', 'warn', p.id);
      this.stash[k] -= got; if (this.stash[k] <= 0) delete this.stash[k];
    }
    this.broadcast('stash', this.stash);
    this.sync(p);
  }

  // ---------------------------------------------------------------- simulation
  tick(dt = TICK) {
    if (this.players.size === 0) return; // island is frozen while nobody is playing
    this.lastActive = Date.now();
    const prevDay = this.day, wasNight = this.isNight;
    this.time += dt;
    if (this.day !== prevDay) this.onNewDay();
    if (!wasNight && this.isNight) this.onNightfall();
    if (wasNight && !this.isNight) this.onDawn();

    this.updatePlayers(dt);
    this.updateRespawns();
    this.updateSpawning(dt);
    this.updateMonsters(dt);
    this.updateNpcs(dt);
    this.updateStorm(dt);
    this.updateDefenses(dt);
    this.updateDisasters(dt);
    if (this.wave) this.updateWave(dt);
    this.snapshot();
  }

  clock() {
    return {
      time: this.time, day: this.day, frac: this.dayFrac, daySeconds: this.daySeconds, nextWave: this.nextWaveTime,
      gameDays: GAME_DAYS, daysLeft: Math.max(0, GAME_DAYS - this.day + 1), rescued: this.rescued, night: this.nightType || null,
      // upcoming disasters: the type is only shown the day before
      upgrades: this.upgrades,
      sched: this.schedule.map(d => ({ day: d.day, done: d.done, type: d.done || d.day - this.day <= 1 ? d.type : null })),
      quake: this.quake ? { left: Math.round(this.quake.end - this.time) } : null,
      tornado: this.tornado ? { x: +this.tornado.x.toFixed(1), z: +this.tornado.z.toFixed(1) } : null,
      active: this.activeDisaster || null,
      waveNum: this.tsunamis + 1, survived: this.disastersSurvived, dir: this.waveDir, wave: this.wave
        ? { s: this.wave.s, vx: this.wave.vx, vz: this.wave.vz, height: this.wave.height, s0: this.wave.s0, s1: this.wave.s1 } : null,
      win: WAVES_TO_WIN,
      storm: this.storm ? { phase: this.storm.phase, left: Math.round((this.storm.phase === 'warning' ? this.storm.start : this.storm.end) - this.time) } : null,
    };
  }

  snapshot() {
    this.broadcast('snap', {
      c: this.clock(),
      p: [...this.players.values()].map(p => [p.id, +p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2), +p.ry.toFixed(2), p.anim, Math.round(p.hp), p.selected, p.down ? 1 : 0, p.cooking ? 1 : 0, p.fishing ? 1 : 0, p.driving ? 1 : 0]),
      m: [...this.monsters.values()].map(m => [m.id, m.type, +m.x.toFixed(2), +m.y.toFixed(2), +m.z.toFixed(2), +m.ry.toFixed(2), Math.round(m.hp), m.maxHp, m.attackAt > this.time - 0.4 ? 1 : 0, m.boss ? 1 : 0, m.size || 1]),
      n: this.passengers.filter(n => n.state !== 'stone' || n.moved).map(n => [n.id, +n.x.toFixed(2), +n.z.toFixed(2), +n.ry.toFixed(2), n.state, n.role, Math.round(n.hp), n.carry ? 1 : 0, n.busy ? 1 : 0, this.npcMaxHp(n)]),
    });
  }

  onNewDay() {
    const daysLeft = Math.max(0, GAME_DAYS - this.day + 1);
    const today = this.schedule.find(d => d.day === this.day && !d.done);
    const tomorrow = this.schedule.find(d => d.day === this.day + 1 && !d.done);
    this.broadcast('banner', { kind: 'day', day: this.day, daysLeft, today: today?.type, tomorrow: tomorrow?.type, dir: (today || tomorrow)?.dir?.name, rescued: this.rescued });
    if (today) this.msg(`${DISASTERS[today.type].icon} TODAY: a ${DISASTERS[today.type].name}${today.type === 'tsunami' ? ` from the ${today.dir.name}` : ''} is coming soon! ${DISASTERS[today.type].tip}`, 'danger');
    if (tomorrow) {
      this.msg(`⚠️ TOMORROW: ${DISASTERS[tomorrow.type].icon} ${DISASTERS[tomorrow.type].name}${tomorrow.type === 'tsunami' ? ` from the ${tomorrow.dir.name}` : ''}! ${DISASTERS[tomorrow.type].tip}`, 'danger');
      if (tomorrow.type === 'tsunami') this.waveDir = tomorrow.dir;
    }
    if (!this.rescued) this.msg(`☀️ Day ${this.day} · ${daysLeft} day${daysLeft === 1 ? '' : 's'} left until the rescue boat!`, 'info');
    // after the rescue the island keeps going: more disasters every few days
    if (!this.nextDisaster()) this.schedule.push(...this.makeSchedule(this.day + 1, this.day + DISASTER_EVERY));
  }
  onNightfall() {
    if (this.day === BOSS_DAY && !this.bossSpawned) {
      this.nightType = 'boss';
      this.bossSpawned = true;
      this.msg('👹 THE NIGHTMARE KING HAS AWOKEN! Defend your camp with everything you have!', 'danger');
      this.broadcast('banner', { kind: 'night', day: this.day, monster: 'boss' });
      const players = [...this.players.values()].filter(p => !p.down && !p.escaped);
      const anchor = players[0];
      const at = anchor ? this.randomPointNear(anchor.x, anchor.z, 40, 60, 'land') : null;
      this.spawnMonster('boss', true, at);
      return;
    }
    // one kind of monster each night (never the same two nights in a row)
    const choices = NIGHT_MONSTERS.filter(t => t !== this.nightType && (t !== 'dragon' || this.day >= 3));
    this.nightType = choices[Math.floor(this.rng() * choices.length)];
    const def = MONSTERS[this.nightType];
    this.msg(`🌙 Night ${this.day}: ${def.icon} ${def.name.toUpperCase()}S are coming tonight!`, 'warn');
    this.broadcast('banner', { kind: 'night', day: this.day, monster: this.nightType });
  }
  // ------------------------------------------------ campfire force fields
  fieldAt(x, z) {
    for (const pl of this.placed.values()) if (pl.type === 'campfire' && pl.field > 0 && dist2(pl.x, pl.z, x, z) < FIELD_RADIUS * FIELD_RADIUS) return pl;
    return null;
  }
  damageField(f, dmg) {
    f.field = Math.max(0, f.field - dmg);
    this.broadcast('placed', { ...f, fieldHit: true });
    if (f.field <= 0) {
      this.msg('💥 A campfire force field broke! It comes back at sunrise (or feed the fire wood to fix it).', 'danger');
      this.fx('poof', f.x, f.y + 3, f.z, { big: true });
    }
  }
  restoreFields() {
    for (const pl of this.placed.values()) if (pl.type === 'campfire' && pl.field < FIELD_HP) { pl.field = FIELD_HP; this.broadcast('placed', pl); }
  }

  onDawn() {
    this.restoreFields();
    let n = 0;
    for (const m of [...this.monsters.values()]) {
      if (NIGHT_MONSTERS.includes(m.type)) { this.killMonster(m, null, true); n++; }
    }
    if (n) this.msg('☀️ The sun rises and the night monsters crumble to dust!', 'good');
  }

  updatePlayers(dt) {
    const foodRate = 100 / Math.max(1.3 * this.daySeconds, 420);
    const waterRate = 100 / Math.max(1.0 * this.daySeconds, 330);
    for (const p of this.players.values()) {
      if (p.down) {
        if (this.time >= p.respawnAt) this.respawnPlayer(p);
        continue;
      }
      if (p.escaped) continue;
      p.food = Math.max(0, p.food - foodRate * dt);
      p.water = Math.max(0, p.water - waterRate * dt);
      if (p.food <= 0 || p.water <= 0) this.hurtPlayer(p, 0.25 * dt, 'hunger', true);
      else if (p.food > 40 && p.water > 40 && p.hp < PLAYER_HP && !p.exposed) p.hp = Math.min(PLAYER_HP, p.hp + 0.12 * dt);
      if (p.cooking && this.time >= p.cooking.until) {
        const it = p.cooking.item; p.cooking = null;
        if (this.take(p, it)) {
          const out = ITEMS[it].cooksTo;
          p.inv[out] = (p.inv[out] || 0) + 1;
          if (p.selected === it && !p.inv[it]) p.selected = out;
          this.sendTo(p.id, 'gain', [`🔥 ${ITEMS[out].icon} ${ITEMS[out].name} is ready!`]);
        }
        this.sync(p);
      }
      if (p.fishing) {
        if (p.fishing.state === 'wait' && this.time >= p.fishing.biteAt) {
          p.fishing.state = 'bite'; p.fishing.until = this.time + 3;
          this.sendTo(p.id, 'bite', {}); this.sync(p);
        } else if (p.fishing.state === 'bite' && this.time > p.fishing.until) {
          p.fishing = null; this.msg('The fish got away! Click faster when you see the splash.', 'warn', p.id); this.sync(p);
        }
      }
      // auto pick up items you walk over
      for (const pk of this.pickups.values()) {
        if (dist2(pk.x, pk.z, p.x, p.z) < 2.2 * 2.2 && Math.abs(pk.y - p.y) < 3) {
          const left = this.give(p, pk.item, pk.amount);
          if (left === pk.amount) continue;
          this.sendTo(p.id, 'gain', [`${ITEMS[pk.item].icon} +${pk.amount - left}${ITEMS[pk.item].kind === 'heavy' ? ' kg' : ''} ${ITEMS[pk.item].name}`]);
          if (left > 0) { pk.amount = left; this.broadcast('pickup', pk); }
          else { this.pickups.delete(pk.id); this.broadcast('pickup', { id: pk.id, removed: true }); }
          this.sync(p);
        }
      }
      // periodic sync of the stat bars
      if (Math.floor(this.time * 2) !== Math.floor((this.time - dt) * 2)) this.sync(p);
    }
    for (const pk of [...this.pickups.values()]) if (this.time > pk.expires) { this.pickups.delete(pk.id); this.broadcast('pickup', { id: pk.id, removed: true }); }
  }

  hurtPlayer(p, dmg, src, quiet = false) {
    if (p.down || p.escaped) return;
    const armor = Math.max(0, ...p.tools.map(t => ITEMS[t]?.armor || 0));
    if (src !== 'wave') dmg *= 1 - armor;
    p.hp -= dmg;
    if (!quiet) this.sendTo(p.id, 'hurt', { dmg: Math.round(dmg), src });
    if (p.hp <= 0) this.knockOut(p, src);
  }
  knockOut(p, why) {
    if (p.driving) this.parkCar(p);
    p.hp = 0; p.down = true; p.respawnAt = this.time + 5; p.cooking = null; p.fishing = null;
    for (const k of ['wood', 'stone', 'iron']) if (p.inv[k]) { this.dropPickup(k, p.inv[k], p.x, p.z, 2); delete p.inv[k]; }
    const reason = why === 'tornado' ? 'got caught in the tornado' : why === 'quake' ? 'was hit by falling rocks' : why === 'lightning' ? 'was struck by lightning' : why === 'storm' ? 'got too cold in the storm' : why === 'wave' ? 'was swept away by the wave' : why === 'hunger' ? 'fainted from hunger' : why ? `was knocked out by a ${MONSTERS[why]?.name || why}` : 'fainted';
    this.msg(`💫 ${p.name} ${reason}!`, 'warn');
    this.sendTo(p.id, 'down', { why: reason });
    this.sync(p);
  }
  respawnPlayer(p) {
    p.down = false; p.hp = Math.round(PLAYER_HP * 0.7); p.food = Math.max(p.food, 45); p.water = Math.max(p.water, 45);
    p.x = this.spawn.x + (Math.random() - 0.5) * 4; p.z = this.spawn.z + (Math.random() - 0.5) * 4;
    p.y = this.ground(p.x, p.z) + 0.5;
    this.sendTo(p.id, 'teleport', { x: p.x, y: p.y, z: p.z });
    this.sync(p);
  }

  updateRespawns() {
    for (const n of this.nodes.values()) {
      if (!n.alive && this.time >= n.respawnAt) {
        const blockedHere = this.blockAt(toCell(n.x), toCell(n.z), 0) && this.blocks.get(cellKey(toCell(n.x), toCell(n.z), 0)).type !== BEDROCK;
        if (blockedHere) { n.respawnAt = this.time + 60; continue; }
        n.alive = true; n.hp = NODE_TYPES[n.type].hp;
        this.broadcast('node', { id: n.id, alive: true });
      }
    }
    for (const n of this.passengers) {
      if (n.downUntil && this.time >= n.downUntil && n.state === 'stone') {
        n.downUntil = 0; n.state = 'awake'; n.hp = NPC_HP; n.task = null;
        this.fx('sparkle', n.x, this.ground(n.x, n.z) + 1, n.z);
      }
    }
  }

  // ------------------------------------------------ monsters
  randomPointNear(cx, cz, rMin, rMax, want) {
    for (let t = 0; t < 30; t++) {
      const a = this.rng() * Math.PI * 2, r = rMin + this.rng() * (rMax - rMin);
      const x = cx + Math.cos(a) * r, z = cz + Math.sin(a) * r;
      const h = this.ground(x, z);
      const ok = want === 'water' ? (h < -1.2 && h > -6.5) : want === 'beach' ? isBeach(x, z, this.seed)
        : want === 'forest' ? (h > 0.9 && !isBeach(x, z, this.seed) && !this.nearPeople(x, z, 35)) : h > 0.4;
      if (ok) {
        if (want !== 'water' && this.blockAt(toCell(x), toCell(z), 0)) continue;
        if (this.fieldAt(x, z)) continue;
        return { x, z };
      }
    }
    return null;
  }
  // Is (x,z) close to a player, the camp, or a passenger?
  nearPeople(x, z, r) {
    const r2 = r * r;
    if (dist2(x, z, this.base.x, this.base.z) < r2 || dist2(x, z, this.crash.x, this.crash.z) < r2) return true;
    for (const p of this.players.values()) if (dist2(x, z, p.x, p.z) < r2) return true;
    for (const n of this.passengers) if (dist2(x, z, n.x, n.z) < (r * 0.6) ** 2) return true;
    return false;
  }
  spawnMonster(type, boss = false, at = null) {
    const players = [...this.players.values()].filter(p => !p.escaped);
    if (!players.length) return;
    const anchor = players[Math.floor(this.rng() * players.length)];
    let p = at;
    if (!p) {
      if (type === 'serpent') {
        const a = boss ? this.crash.angle : this.rng() * Math.PI * 2;
        const R = coastRadius(a, this.seed) + 6 + this.rng() * 6;
        p = this.ground(Math.cos(a) * R, Math.sin(a) * R) < -1 ? { x: Math.cos(a) * R, z: Math.sin(a) * R } : null;
      } else if (type === 'crab') p = this.randomPointNear(anchor.x, anchor.z, 40, 80, 'forest');
      else p = this.randomPointNear(anchor.x, anchor.z, 32, 60, 'land');
    }
    if (!p) return;
    const def = MONSTERS[type];
    boss = !!def.boss;
    const grow = boss ? { hp: 1, dmg: 0, size: 1 } : monsterDay(this.day);
    const maxHp = Math.round(def.hp * grow.hp);
    const id = this.id('m');
    const m = { id, type, x: p.x, z: p.z, y: 0, ry: 0, hp: maxHp, maxHp, boss, dmg: def.damage + grow.dmg, size: +grow.size.toFixed(2), target: null, retarget: 0, attackAt: -9, wander: null, hitAt: -9, night: this.isNight };
    m.y = type === 'serpent' ? 0 : this.ground(m.x, m.z) + (def.flying ? 7 : 0);
    this.monsters.set(id, m);
    if (type === 'dragon') this.msg('🐉 A dragon is circling the island!', 'danger');
    return m;
  }
  updateSpawning(dt) {
    this.spawnTimer -= dt;
    if (this.spawnTimer > 0) return;
    this.spawnTimer = 3;
    if (this.noSpawn) return;
    const nPlayers = [...this.players.values()].filter(p => !p.escaped && !p.down).length;
    if (!nPlayers) return;
    const count = (t) => { let n = 0; for (const m of this.monsters.values()) if (t.includes(m.type)) n++; return n; };
    // only ONE kind of monster each night, and not too many of them
    if (this.isNight && !this.wave && this.nightType && this.nightType !== 'boss') {
      const cap = Math.min(10, 2 + Math.floor(this.day / 3) + nPlayers);
      if (count([this.nightType]) < (this.nightType === 'dragon' ? Math.ceil(cap / 2) : cap)) this.spawnMonster(this.nightType);
    }
    if (count(['crab']) < 2 + nPlayers && this.rng() < 0.3) this.spawnMonster('crab');
    if (count(['serpent']) < 1 && this.rng() < 0.1) this.spawnMonster('serpent');
  }

  findTarget(m, range) {
    let best = null, bd = range * range;
    for (const p of this.players.values()) {
      if (p.down || p.escaped) continue;
      const d = dist2(p.x, p.z, m.x, m.z);
      if (d < bd) { bd = d; best = { kind: 'player', id: p.id }; }
    }
    for (const n of this.passengers) {
      if (n.state !== 'awake') continue;
      const d = dist2(n.x, n.z, m.x, m.z) * 1.3;
      if (d < bd) { bd = d; best = { kind: 'npc', id: n.id }; }
    }
    for (const pl of this.placed.values()) {
      if (!BUILDABLES[pl.type]?.defense) continue;
      const d = dist2(pl.x, pl.z, m.x, m.z) * 1.15;
      if (d < bd) { bd = d; best = { kind: 'placed', id: pl.id }; }
    }
    return best;
  }
  resolveTarget(t) {
    if (!t) return null;
    if (t.kind === 'placed') { const pl = this.placed.get(t.id); return pl ? { x: pl.x, z: pl.z, placedId: pl.id } : null; }
    if (t.kind === 'player') { const p = this.players.get(t.id); return p && !p.down && !p.escaped ? p : null; }
    if (t.kind === 'npc') { const n = this.passengers.find(x => x.id === t.id); return n && n.state === 'awake' ? n : null; }
    if (t.kind === 'block') return this.blocks.get(t.key) ? { x: cellCenter(this.blocks.get(t.key).i), z: cellCenter(this.blocks.get(t.key).j), block: t.key } : null;
    return null;
  }
  nearestPlayerBlock(m, range) {
    let best = null, bd = range * range;
    for (const [key, b] of this.blocks) {
      if (b.type === BEDROCK || b.l > 1) continue;
      const d = dist2(cellCenter(b.i), cellCenter(b.j), m.x, m.z);
      if (d < bd) { bd = d; best = key; }
    }
    return best;
  }
  // Is there a solid wall in front of a walker at this point?
  wallAt(x, z, y) {
    const i = toCell(x), j = toCell(z);
    for (let l = 0; l < 3; l++) {
      const b = this.blocks.get(cellKey(i, j, l));
      if (!b) continue;
      const base = cellBase(i, j, this.seed) + l * CELL;
      if (base < y + 1.4 && base + CELL > y + 0.3) return cellKey(i, j, l);
    }
    return null;
  }
  damageBlock(key, dmg, cause) {
    const b = this.blocks.get(key);
    if (!b || b.type === BEDROCK) return false;
    b.hp -= dmg;
    if (b.hp <= 0) { this.breakBlock(key, cause); return true; }
    this.broadcast('block', { ...b, hit: true });
    return false;
  }
  breakBlock(key, cause, fall = true) {
    const b = this.blocks.get(key);
    if (!b) return;
    this.blocks.delete(key);
    const x = cellCenter(b.i), z = cellCenter(b.j);
    const y = cellBase(b.i, b.j, this.seed) + b.l * CELL + 1;
    this.broadcast('block', { key, removed: true, cause, type: b.type, x, y, z });
    const cost = BUILDABLES[b.type].cost;
    // Broken blocks turn into scraps on the ground (pushed along by the wave)
    for (const k in cost) {
      const n = Math.max(1, Math.floor(cost[k] * SCRAP_RETURN));
      const off = cause === 'wave' && this.wave ? 3 : 0;
      this.dropPickup(k, n, x + (this.wave?.vx || 0) * off, z + (this.wave?.vz || 0) * off, 2);
    }
    if (fall) this.settleAround(b.i, b.j);
  }
  supported(i, j, l) {
    if (l === 0 || this.blockAt(i, j, l - 1)) return true;
    return this.blockAt(i + 1, j, l) || this.blockAt(i - 1, j, l) || this.blockAt(i, j + 1, l) || this.blockAt(i, j - 1, l);
  }
  // after something breaks, blocks with no support (nothing under or beside them) fall down
  settleAround(i, j) {
    for (const [a, b] of [[i, j], [i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]]) this.collapseColumn(a, b);
  }
  collapseColumn(i, j) {
    for (let l = 1; l <= MAX_BLOCK_LEVEL; l++) {
      const k = cellKey(i, j, l), b = this.blocks.get(k);
      if (!b || b.type === BEDROCK || this.supported(i, j, l)) continue;
      let to = l;
      while (to > 0 && !this.blockAt(i, j, to - 1) && !(to < l && this.supported(i, j, to))) to--;
      if (to === l) continue;
      this.blocks.delete(k); b.l = to; this.blocks.set(cellKey(i, j, to), b);
      this.broadcast('block', { key: k, removed: true, cause: 'fall' });
      this.broadcast('block', b);
    }
  }
  oldCollapseColumn(i, j) {
    let floor = 0;
    for (let l = 0; l <= MAX_BLOCK_LEVEL; l++) {
      const k = cellKey(i, j, l);
      const b = this.blocks.get(k);
      if (!b) continue;
      if (b.type === BEDROCK) { floor = l + 1; continue; }
      if (l !== floor) {
        this.blocks.delete(k);
        b.l = floor;
        this.blocks.set(cellKey(i, j, floor), b);
        this.broadcast('block', { key: k, removed: true, cause: 'fall' });
        this.broadcast('block', b);
      }
      floor++;
    }
  }

  updateMonsters(dt) {
    for (const m of [...this.monsters.values()]) {
      const def = MONSTERS[m.type];
      m.retarget -= dt;
      if (m.retarget <= 0) {
        m.retarget = 1 + Math.random() * 0.5;
        const aggro = m.type === 'crab' ? 9 : m.type === 'serpent' ? 16 : m.type === 'dragon' ? 60 : 45;
        let t = this.findTarget(m, aggro);
        if (def.wrecker && (!t || Math.random() < 0.6)) {
          const key = this.nearestPlayerBlock(m, 40);
          if (key) t = { kind: 'block', key };
        }
        if (!t && m.target && this.resolveTarget(m.target) && m.hitAt > this.time - 6) t = m.target;
        m.target = t;
      }
      const tgt = this.resolveTarget(m.target);
      let tx, tz;
      if (tgt) { tx = tgt.x; tz = tgt.z; m.wander = null; }
      else {
        if (!m.wander || dist2(m.x, m.z, m.wander.x, m.wander.z) < 4) {
          m.wander = m.type === 'serpent' ? this.randomPointNear(m.x, m.z, 5, 20, 'water') : m.type === 'crab' ? (this.randomPointNear(m.x, m.z, 4, 15, 'forest') || this.randomPointNear(m.x, m.z, 4, 15, 'land')) : this.randomPointNear(m.x, m.z, 5, 25, 'land');
          if (!m.wander) m.wander = { x: m.x, z: m.z };
        }
        tx = m.wander.x; tz = m.wander.z;
      }
      const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
      const range = tgt?.block ? 1.9 + (def.boss ? 2 : 0) : tgt?.placedId ? 2.2 + (def.boss ? 2 : 0) : def.range;
      const speed = def.speed * (tgt ? 1 : 0.45) * (m.boss ? 1.2 : 1);
      if (d > 0.01) m.ry = Math.atan2(dx, dz);
      const shield = !def.water && tgt ? this.fieldAt(tx, tz) : null;
      const outside = shield && dist2(shield.x, shield.z, m.x, m.z) >= FIELD_RADIUS * FIELD_RADIUS;
      if (tgt && d < range && outside) {
        // can't reach through the force field: hit the field instead
        if (this.time - m.attackAt > 1.2) { m.attackAt = this.time; this.damageField(shield, 1); }
      } else if (tgt && d < range) {
        // attack
        if (this.time - m.attackAt > (m.boss ? 1.6 : 1.2)) {
          m.attackAt = this.time;
          if (tgt.block) this.damageBlock(tgt.block, def.blockDamage, 'monster');
          else if (tgt.placedId) this.damagePlaced(this.placed.get(tgt.placedId), m.dmg ?? def.damage, 'monster');
          else if (m.target.kind === 'player') this.hurtPlayer(tgt, (m.dmg ?? def.damage) * (tgt.driving ? 0.5 : 1), m.type);
          else this.hurtNpc(tgt, m.dmg ?? def.damage);
        }
      } else if (d > 0.3) {
        const step = Math.min(d, speed * dt);
        const nx = m.x + dx / d * step, nz = m.z + dz / d * step;
        const f = def.water ? null : this.fieldAt(nx, nz);
        if (f && !this.fieldAt(m.x, m.z)) {
          // bumped into a force field: smash at it (1 damage a hit) or wander off
          if (tgt) { if (this.time - m.attackAt > 1.2) { m.attackAt = this.time; this.damageField(f, 1); } }
          else m.wander = null;
        } else if (f && this.fieldAt(m.x, m.z) === f && dist2(f.x, f.z, m.x, m.z) < (FIELD_RADIUS - 0.5) ** 2) {
          // somehow inside (field came back on top of it): get pushed out
          const ox = m.x - f.x, oz = m.z - f.z, ol = Math.hypot(ox, oz) || 1;
          m.x += ox / ol * speed * dt * 1.5; m.z += oz / ol * speed * dt * 1.5;
        } else if (def.water) {
          if (this.ground(nx, nz) < -1.0) { m.x = nx; m.z = nz; }
          else if (tgt && d < def.range + 4) { /* lunge distance handled by range */ }
          else m.wander = null;
        } else if (def.flying) {
          m.x = nx; m.z = nz;
        } else {
          const wall = this.wallAt(nx, nz, m.y);
          if (wall) {
            const b = this.blocks.get(wall);
            if (b.type === BEDROCK) {
              // slide around rock
              const side = (m.id.charCodeAt(1) % 2 ? 1 : -1);
              const ax = m.x + (-dz / d) * side * step, az = m.z + (dx / d) * side * step;
              if (!this.wallAt(ax, az, m.y)) { m.x = ax; m.z = az; } else m.wander = null;
            } else if (tgt) {
              // smash through your wall!
              if (this.time - m.attackAt > 1.2) { m.attackAt = this.time; this.damageBlock(wall, def.blockDamage, 'monster'); }
            } else m.wander = null;
          } else if (this.ground(nx, nz) > -0.8 || m.type === 'crab') { m.x = nx; m.z = nz; }
          else m.wander = null;
        }
      }
      if (def.flying) {
        const g = Math.max(this.ground(m.x, m.z), 0);
        const want = tgt && d < 8 ? (tgt.y ?? g) + 1.5 : g + 7 + Math.sin(this.time + m.x) * 1.5;
        m.y += (want - m.y) * Math.min(1, dt * 2);
      } else if (def.water) m.y = 0;
      else m.y = this.surfaceWalk(m.x, m.z, m.y);
    }
  }
  surfaceWalk(x, z, y) {
    // stand on ground or on low blocks you can step on
    const g = Math.max(this.ground(x, z), m_SEA());
    return g;
  }

  hurtNpc(n, dmg) {
    n.hp -= dmg;
    if (n.hp <= 0) {
      n.hp = 0; n.state = 'stone'; n.downUntil = this.time + Math.min(this.daySeconds * 0.5, 150); n.task = null;
      if (n.carry) { for (const k in n.carry) this.dropPickup(k, n.carry[k], n.x, n.z); n.carry = null; }
      this.fx('poof', n.x, this.ground(n.x, n.z) + 1, n.z);
      this.msg(`🗿 ${n.name || 'A ' + n.role} was knocked out and is resting for a while.`, 'warn');
    }
  }

  // ------------------------------------------------ workers & soldiers
  shelterCenter() {
    let sx = 0, sz = 0, n = 0;
    for (const b of this.blocks.values()) if (b.type !== BEDROCK) { sx += cellCenter(b.i); sz += cellCenter(b.j); n++; }
    return n ? { x: sx / n, z: sz / n } : this.base;
  }
  depositNpc(n) {
    if (!n.carry) return;
    for (const k in n.carry) this.stash[k] = (this.stash[k] || 0) + n.carry[k];
    n.carry = null;
    this.broadcast('stash', this.stash);
  }
  updateNpcs(dt) {
    if (!this._centerT || this.time > this._centerT) { this._center = this.shelterCenter(); this._centerT = this.time + 5; }
    const sheltering = this.storm != null;
    if (sheltering && (!this._spotsT || this.time > this._spotsT)) { this._spots = this.shelterSpots(); this._spotsT = this.time + 3; }
    for (const n of this.passengers) {
      if (n.state === 'castaway') {
        if (!n.wander || Math.random() < dt * 0.05) { const a = Math.random() * 6.28, r = Math.random() * 6; n.wander = { x: n.hx + Math.cos(a) * r, z: n.hz + Math.sin(a) * r }; }
        this.walk(n, n.wander.x, n.wander.z, 1.2, dt); n.moved = true;
        continue;
      }
      if (n.state !== 'awake') continue;
      n.busy = false;
      // run for cover when a storm comes
      if (sheltering && this._spots?.length) {
        if (!n.bed || !this._spots.includes(n.bed)) {
          const taken = new Set(this.passengers.map(o => o !== n && o.bed).filter(Boolean));
          let best = null, bd = Infinity;
          for (const sp of this._spots) { if (taken.has(sp)) continue; const d = dist2(sp.x, sp.z, n.x, n.z); if (d < bd) { bd = d; best = sp; } }
          n.bed = best;
        }
        if (n.bed && dist2(n.bed.x, n.bed.z, n.x, n.z) < 150 * 150) {
          if (!this.walk(n, n.bed.x, n.bed.z, 4.8, dt)) { n.moved = true; continue; }
          const tent = n.bed.tent && this.placed.get(n.bed.tent);
          if (tent) n.ry = Math.atan2(tent.x - n.x, tent.z - n.z);
          n.moved = true; continue;
        }
      }
      if (!sheltering) n.bed = null;
      if (sheltering && this.covered(n.x, n.z, this.ground(n.x, n.z))) { n.moved = true; continue; }
      if (n.hp < this.npcMaxHp(n) && !this.storm) n.hp = Math.min(this.npcMaxHp(n), n.hp + dt * 0.15);
      if (n.role === 'worker') this.workerAI(n, dt);
      else if (n.role === 'archer') this.archerAI(n, dt);
      else this.soldierAI(n, dt);
      n.moved = true;
    }
  }
  walk(n, tx, tz, speed, dt) {
    const dx = tx - n.x, dz = tz - n.z, d = Math.hypot(dx, dz);
    if (d < 0.2) return true;
    n.ry = Math.atan2(dx, dz);
    const step = Math.min(d, speed * dt);
    n.x += dx / d * step; n.z += dz / d * step;
    return d - step < 0.2;
  }
  workerAI(n, dt) {
    const t = n.task;
    if (!t) {
      if (n.carry) { n.task = { kind: 'deliver' }; return; }
      // find something to gather near the base
      let best = null, bd = Infinity;
      for (const node of this.nodes.values()) {
        if (!node.alive || NODE_TYPES[node.type].tool === 'mine') continue;
        if (this.passengers.some(o => o !== n && o.task?.node === node.id)) continue;
        if (dist2(node.x, node.z, this.base.x, this.base.z) > 70 * 70) continue;
        const d = dist2(node.x, node.z, n.x, n.z);
        if (d < bd) { bd = d; best = node; }
      }
      if (best) n.task = { kind: 'gather', node: best.id, timer: 0 };
      else this.walk(n, this.base.x + 3, this.base.z + 3, 2, dt);
      return;
    }
    if (t.kind === 'gather') {
      const node = this.nodes.get(t.node);
      if (!node || !node.alive) { n.task = null; return; }
      const dx = node.x - n.x, dz = node.z - n.z;
      const wb = upgradeBoost(this.upgrades.worker);
      if (dx * dx + dz * dz > 2.3 * 2.3) { this.walk(n, node.x - Math.sign(dx) * 1.2, node.z - Math.sign(dz) * 1.2, 3.2 * wb, dt); return; }
      n.busy = true; n.ry = Math.atan2(dx, dz);
      t.timer += dt * wb;
      if (t.timer > 4) {
        const def = NODE_TYPES[node.type];
        node.alive = false; node.respawnAt = this.time + def.respawn * (this.daySeconds / 300 * 0.5 + 0.5);
        this.broadcast('node', { id: node.id, alive: false });
        n.carry = { ...def.drops };
        n.task = { kind: 'deliver' };
      }
      return;
    }
    if (t.kind === 'deliver') {
      let best = this.base, bd = Infinity;
      for (const s of this.stashSpots()) { const d = dist2(s.x, s.z, n.x, n.z); if (d < bd) { bd = d; best = s; } }
      if (this.walk(n, best.x + 1.5, best.z + 1.5, 3.2 * upgradeBoost(this.upgrades.worker), dt)) { this.depositNpc(n); n.task = null; }
    }
  }
  soldierAI(n, dt) {
    const home = this._center || this.base;
    let foe = null, fd = 26 * 26;
    for (const m of this.monsters.values()) {
      if (m.type === 'serpent' && this.ground(m.x, m.z) < -1) continue;
      const d = Math.min(dist2(m.x, m.z, n.x, n.z), dist2(m.x, m.z, home.x, home.z));
      if (d < fd) { fd = d; foe = m; }
    }
    if (foe) {
      const d = Math.hypot(foe.x - n.x, foe.z - n.z);
      const sb = upgradeBoost(this.upgrades.soldier);
      if (d > 2.2) this.walk(n, foe.x, foe.z, 4.6 * (1 + (sb - 1) * 0.3), dt);
      else {
        n.busy = true; n.ry = Math.atan2(foe.x - n.x, foe.z - n.z);
        n.atk = (n.atk || 0) - dt;
        if (n.atk <= 0) { n.atk = 0.9 / (1 + (sb - 1) * 0.3); this.damageMonster(foe, 10 * sb, null); }
      }
      return;
    }
    // patrol around the shelter
    const idx = parseInt(n.id.slice(1)) || 0;
    const a = this.time * 0.05 + idx * 1.1;
    const px = home.x + Math.cos(a) * 9, pz = home.z + Math.sin(a) * 9;
    if (this.ground(px, pz) > 0) this.walk(n, px, pz, 2.2, dt);
  }

  npcMaxHp(n) { return NPC_HP + (n.role === 'soldier' ? 5 * ((this.upgrades?.soldier || 1) - 1) : 0); }
  // archers stay back near the shelter and shoot arrows
  archerAI(n, dt) {
    const home = this._center || this.base;
    const ab = upgradeBoost(this.upgrades.archer), range = 20 + 2 * (this.upgrades.archer - 1);
    let foe = null, fd = range * range;
    for (const m of this.monsters.values()) { const d = dist2(m.x, m.z, n.x, n.z); if (d < fd) { fd = d; foe = m; } }
    if (foe) {
      n.busy = true; n.ry = Math.atan2(foe.x - n.x, foe.z - n.z);
      n.atk = (n.atk || 0) - dt;
      if (n.atk <= 0) {
        n.atk = 1.2 / (1 + (ab - 1) * 0.4);
        this.broadcast('shot', { kind: 'arrow', x: n.x, y: this.ground(n.x, n.z) + 1.6, z: n.z, tx: foe.x, ty: foe.y + 1.2, tz: foe.z });
        this.damageMonster(foe, 5 * ab, null);
      }
      return;
    }
    const idx = parseInt(n.id.slice(1)) || 0;
    const a = idx * 2.4;
    const px = home.x + Math.cos(a) * 5, pz = home.z + Math.sin(a) * 5;
    if (this.ground(px, pz) > 0) this.walk(n, px, pz, 2.2, dt);
  }

  // ------------------------------------------------ storms
  // Is there a roof (any block) somewhere above this spot?
  covered(x, z, y) {
    for (const pl of this.placed.values()) if (pl.type === 'tent' && dist2(pl.x, pl.z, x, z) < TENT_RADIUS * TENT_RADIUS) return true;
    const i = toCell(x), j = toCell(z);
    const L = Math.max(0, Math.floor((y - cellBase(i, j, this.seed) + 0.2) / CELL));
    for (let l = L + 1; l <= L + 6; l++) if (this.blocks.has(cellKey(i, j, l))) return true;
    return false;
  }
  // Spots under a roof where helpers can wait out a storm
  shelterSpots() {
    const spots = [], seen = new Set();
    // tents first: each one has beds in a little circle inside it
    for (const pl of this.placed.values()) {
      if (pl.type !== 'tent') continue;
      for (let k = 0; k < TENT_BEDS; k++) { const a = k / TENT_BEDS * Math.PI * 2; spots.push({ x: pl.x + Math.cos(a) * 1.3, z: pl.z + Math.sin(a) * 1.3, tent: pl.id }); }
    }
    for (const b of this.blocks.values()) {
      if (b.l < 1) continue;
      const ck = b.i + ',' + b.j;
      if (seen.has(ck) || this.blockAt(b.i, b.j, 0)) continue;
      seen.add(ck);
      spots.push({ x: cellCenter(b.i), z: cellCenter(b.j) });
    }
    return spots;
  }
  updateStorm(dt) {
    if (this.nextStormAt == null) this.nextStormAt = this.daySeconds * (1.1 + this.rng() * 0.6);
    const warnTime = Math.min(25, this.daySeconds * 0.2);
    if (!this.storm && this.time >= this.nextStormAt - warnTime && this.schedule.some(d => d.day === Math.floor(this.nextStormAt / this.daySeconds) + 1)) this.nextStormAt += this.daySeconds;
    if (!this.storm && this.time >= this.nextStormAt - warnTime) {
      const dur = Math.max(35, this.daySeconds * 0.3);
      this.storm = { phase: 'warning', start: this.nextStormAt, end: this.nextStormAt + dur, strikeAt: this.nextStormAt + 2 };
      this.msg('⛈️ A big STORM is coming! Get into a ⛺ tent or under a 🛖 roof. Your helpers will head to your tents!', 'danger');
      const helpers = this.passengers.filter(n => n.state === 'awake').length;
      const beds = this.shelterSpots().length;
      if (helpers && !beds) this.msg(`⚠️ Your ${helpers} helper${helpers > 1 ? 's have' : ' has'} no shelter! Build a ⛺ Tent (10 leaves, 6 wood) fast or they'll get hurt!`, 'danger');
      else if (helpers > beds) this.msg(`⚠️ Only ${beds} of your ${helpers} helpers fit in your shelters. Build another ⛺ Tent!`, 'warn');
      this.broadcast('banner', { kind: 'storm' });
    }
    const st = this.storm;
    if (!st) return;
    if (st.phase === 'warning' && this.time >= st.start) { st.phase = 'raging'; this.msg('🌧️⚡ The storm is here! Stay under a roof!', 'danger'); }
    if (st.phase !== 'raging') return;
    // cold rain hurts anyone left outside
    const exposed = [];
    for (const p of this.players.values()) {
      if (p.down || p.escaped) continue;
      p.exposed = !this.covered(p.x, p.z, p.y);
      if (p.exposed) { exposed.push(p); this.hurtPlayer(p, 0.12 * dt, 'storm', true); }
    }
    for (const n of this.passengers) {
      if (n.state !== 'awake') continue;
      if (!this.covered(n.x, n.z, this.ground(n.x, n.z))) { exposed.push(n); this.hurtNpc(n, 0.12 * dt); }
    }
    // lightning
    if (this.time >= st.strikeAt) {
      st.strikeAt = this.time + 3 + Math.random() * 3.5;
      const players = [...this.players.values()].filter(p => !p.down && !p.escaped);
      let x, z;
      if (exposed.length && Math.random() < 0.45) { const t = exposed[Math.floor(Math.random() * exposed.length)]; x = t.x + (Math.random() - 0.5) * 3; z = t.z + (Math.random() - 0.5) * 3; }
      else if (players.length) { const t = players[Math.floor(Math.random() * players.length)]; const a = Math.random() * 6.28, r = 8 + Math.random() * 30; x = t.x + Math.cos(a) * r; z = t.z + Math.sin(a) * r; }
      else return;
      let y = this.surfaceY(x, z);
      // lightning loves tall trees: it knocks them down into firewood
      for (const n of this.nodes.values()) {
        if (n.alive && (n.type === 'big_tree' || n.type === 'palm') && dist2(n.x, n.z, x, z) < 4 * 4) { x = n.x; z = n.z; y = this.ground(x, z) + 8; this.harvestNode(n, null); break; }
      }
      this.broadcast('lightning', { x, y, z });
      for (const p of players) if (dist2(p.x, p.z, x, z) < 3 * 3 && !this.covered(p.x, p.z, p.y)) this.hurtPlayer(p, 5, 'lightning');
      for (const n of this.passengers) if (n.state === 'awake' && dist2(n.x, n.z, x, z) < 3 * 3 && !this.covered(n.x, n.z, this.ground(n.x, n.z))) this.hurtNpc(n, 5);
    }
    if (this.time >= st.end) {
      this.storm = null;
      for (const p of this.players.values()) p.exposed = false;
      this.nextStormAt = this.time + this.daySeconds * (1.2 + this.rng() * 0.9);
      this.msg('🌤️ The storm has passed.', 'good');
    }
  }

  // ------------------------------------------------ disasters
  updateDisasters(dt) {
    // the rescue boat comes at the end of day 12
    if (!this.rescued && this.time >= GAME_DAYS * this.daySeconds) {
      this.rescued = true;
      for (const p of this.players.values()) if (!p.tools.includes('speedboat')) { p.tools.push('speedboat'); p.selected = 'speedboat'; this.sync(p); }
      this.msg(`🚤 YOU SURVIVED ${GAME_DAYS} DAYS! The rescue SPEEDBOAT is here: take it to the water to escape!`, 'good');
      this.broadcast('banner', { kind: 'rescue' });
    }
    const d = this.nextDisaster();
    if (d && !this.activeDisaster && !this.wave && this.time >= (d.day - 1 + 0.3) * this.daySeconds) {
      d.done = true;
      this.activeDisaster = d.type;
      this.broadcast('banner', { kind: 'disaster', type: d.type });
      for (const p of this.players.values()) if (!p.down) { p.cooking = null; p.fishing = null; }
      if (d.type === 'tsunami') { this.waveDir = d.dir; this.startWave(); }
      else if (d.type === 'earthquake') this.startQuake();
      else this.startTornado(d.dir);
    }
    if (this.quake) this.updateQuake(dt);
    if (this.tornado) this.updateTornado(dt);
  }
  finishDisaster(type) {
    this.activeDisaster = null;
    const ok = [...this.players.values()].some(p => !p.down && !p.escaped);
    if (ok) this.disastersSurvived++;
    this.broadcast('wave_result', { ok, type, survived: this.disastersSurvived });
    this.msg(ok ? `🎉 You survived the ${DISASTERS[type].name}! (${this.disastersSurvived} disaster${this.disastersSurvived > 1 ? 's' : ''} survived)` : `😵 The ${DISASTERS[type].name} knocked everyone out... rebuild and keep going!`, ok ? 'good' : 'danger');
  }

  startQuake() {
    this.quake = { end: this.time + 16, rockAt: this.time + 1 };
    this.msg('🌋 EARTHQUAKE! The whole island is shaking!', 'danger');
    // the ground cracks open and stone spills out
    for (const p of this.players.values()) for (let k = 0; k < 3; k++) {
      const a = Math.random() * 6.28, r = 6 + Math.random() * 14;
      if (this.ground(p.x + Math.cos(a) * r, p.z + Math.sin(a) * r) > 0.3) this.dropPickup('stone', 3 + Math.floor(Math.random() * 4), p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 1);
    }
  }
  updateQuake(dt) {
    const q = this.quake;
    for (const [key, b] of [...this.blocks]) {
      if (b.type === BEDROCK || Math.random() > dt * 0.55) continue;
      this.damageBlock(key, (8 + Math.random() * 16) * (1 + b.l * 0.5), 'quake');
    }
    for (const pl of [...this.placed.values()]) if (Math.random() < dt * 0.3) this.damagePlaced(pl, 6, 'quake');
    if (this.time >= q.rockAt) {
      q.rockAt = this.time + 1.5;
      for (const p of this.players.values()) if (!p.down && !p.escaped && Math.random() < 0.3) { this.hurtPlayer(p, 2, 'quake'); this.fx('poof', p.x, p.y + 2.5, p.z); }
    }
    if (this.time >= q.end) { this.quake = null; this.finishDisaster('earthquake'); }
  }

  startTornado(dir) {
    const a = Math.atan2(-dir.vz, -dir.vx); // starts on the side it was announced from
    const R = coastRadius(a, this.seed) + 10;
    const home = this.shelterCenter();
    this.tornado = { x: Math.cos(a) * R, z: Math.sin(a) * R, end: this.time + 45, tx: home.x, tz: home.z, passed: false, hitT: 0 };
    this.msg(`🌪️ A TORNADO is touching down on the ${dir.name} side and heading inland!`, 'danger');
  }
  updateTornado(dt) {
    const t = this.tornado, R = 9;
    // drift toward the camp, wobbling, then keep going out the other side
    const dx = t.tx - t.x, dz = t.tz - t.z, d = Math.hypot(dx, dz);
    if (!t.passed && d < 6) { t.passed = true; t.vx = dx / (d || 1); t.vz = dz / (d || 1); }
    let vx = t.passed ? t.vx : dx / (d || 1), vz = t.passed ? t.vz : dz / (d || 1);
    const wob = Math.sin(this.time * 0.7) * 0.6;
    const sp = 6.5;
    t.x += (vx * Math.cos(wob) - vz * Math.sin(wob)) * sp * dt;
    t.z += (vx * Math.sin(wob) + vz * Math.cos(wob)) * sp * dt;
    // rip things up
    for (const [key, b] of [...this.blocks]) {
      if (b.type === BEDROCK) continue;
      if (dist2(cellCenter(b.i), cellCenter(b.j), t.x, t.z) < R * R && Math.random() < dt * 3) this.damageBlock(key, 12 * (1 + Math.random()), 'tornado');
    }
    for (const pl of [...this.placed.values()]) if (dist2(pl.x, pl.z, t.x, t.z) < R * R) this.damagePlaced(pl, 25 * dt, 'tornado');
    for (const n of this.nodes.values()) if (n.alive && dist2(n.x, n.z, t.x, t.z) < 6 * 6 && Math.random() < dt * 1.5) this.harvestNode(n, null);
    for (const m of [...this.monsters.values()]) if (dist2(m.x, m.z, t.x, t.z) < 6 * 6 && !MONSTERS[m.type].boss) this.killMonster(m, null, true);
    for (const pk of [...this.pickups.values()]) if (dist2(pk.x, pk.z, t.x, t.z) < 8 * 8 && Math.random() < dt * 2) { this.pickups.delete(pk.id); this.broadcast('pickup', { id: pk.id, removed: true }); }
    for (const p of this.players.values()) if (!p.down && !p.escaped && dist2(p.x, p.z, t.x, t.z) < R * R && !this.covered(p.x, p.z, p.y)) this.hurtPlayer(p, 2.2 * dt, 'tornado', true);
    for (const n of this.passengers) if (n.state === 'awake' && dist2(n.x, n.z, t.x, t.z) < R * R && !this.covered(n.x, n.z, this.ground(n.x, n.z))) this.hurtNpc(n, 2.2 * dt);
    const out = Math.hypot(t.x, t.z) > coastRadius(Math.atan2(t.z, t.x), this.seed) + 25;
    if (this.time >= t.end || (t.passed && out)) { this.tornado = null; this.finishDisaster('tornado'); }
  }

  damagePlaced(pl, dmg, cause) {
    if (!this.placed.has(pl.id)) return;
    const before = pl.hp;
    pl.hp -= dmg;
    if (pl.hp <= 0) {
      this.placed.delete(pl.id);
      this.broadcast('placed', { id: pl.id, removed: true });
      this.fx('poof', pl.x, pl.y + 1, pl.z, { big: true });
      const cost = BUILDABLES[pl.type].cost;
      for (const k in cost) this.dropPickup(k, Math.max(1, Math.floor(cost[k] * SCRAP_RETURN)), pl.x, pl.z, 2);
      if (BUILDABLES[pl.type].defense) this.msg(`💥 A ${BUILDABLES[pl.type].name} was destroyed${cause === 'monster' ? ' by monsters' : ''}!`, 'warn');
    } else if (Math.floor(before / 10) !== Math.floor(pl.hp / 10)) this.broadcast('placed', { ...pl, hit: true });
  }

  // turrets and lasers shoot the closest monster
  updateDefenses(dt) {
    for (const pl of this.placed.values()) {
      const def = BUILDABLES[pl.type]?.defense;
      if (!def) continue;
      pl.cd = (pl.cd || 0) - dt;
      if (pl.cd > 0) continue;
      const lvl = this.upgrades[pl.type] || 1, boost = upgradeBoost(lvl), range = def.range + 2 * (lvl - 1);
      let best = null, bd = range * range;
      for (const m of this.monsters.values()) { const d = dist2(m.x, m.z, pl.x, pl.z); if (d < bd) { bd = d; best = m; } }
      if (!best) continue;
      pl.cd = def.rate / (1 + (lvl - 1) * 0.15);
      this.broadcast('shot', { kind: pl.type === 'arrow_turret' ? 'arrow' : pl.type, x: pl.x, y: pl.y + 2.6, z: pl.z, tx: best.x, ty: best.y + 1.2, tz: best.z });
      this.damageMonster(best, def.damage * boost, null);
    }
  }

  // ------------------------------------------------ tidal wave
  startWave() {
    this.tsunamis = (this.tsunamis || 0) + 1;
    const n = this.tsunamis;
    const st = { height: Math.min(8, 3 + n), force: 300 + 180 * (n - 1) }; // gigantic, and bigger every time
    const dir = this.waveDir || { name: 'NORTH', vx: 0, vz: 1 };
    const span = ISLAND_LIMIT + 20;
    this.wave = {
      n, force: st.force, height: st.height, vx: dir.vx, vz: dir.vz, s0: -span, s1: span, s: -span,
      speed: (2 * span) / 28, lanes: new Map(), cells: null, ci: 0, done: new Set(), swept: new Set(), safe: new Set(),
    };
    // Group player blocks into cells ordered along the wave path
    const cells = new Map();
    for (const [key, b] of this.blocks) {
      if (b.type === BEDROCK) continue; // caves flood: rock doesn't stop the water
      const ck = b.i + ',' + b.j;
      if (!cells.has(ck)) cells.set(ck, { i: b.i, j: b.j, p: this.waveP(cellCenter(b.i), cellCenter(b.j)) });
    }
    this.wave.cells = [...cells.values()].sort((a, b) => a.p - b.p);
    this.msg(`🌊🌊 TSUNAMI! A ${st.height * 2}-meter wave is coming from the ${dir.name}! Get behind your walls!`, 'danger');
    for (const p of this.players.values()) if (!p.down) { p.cooking = null; p.fishing = null; }
  }
  waveP(x, z) { return x * this.wave.vx + z * this.wave.vz; }
  waveLane(x, z) { return this.wave.vx !== 0 ? toCell(z) : toCell(x); }
  laneForces(lane) {
    let f = this.wave.lanes.get(lane);
    if (!f) { f = new Array(this.wave.height).fill(this.wave.force); this.wave.lanes.set(lane, f); }
    return f;
  }
  updateWave(dt) {
    const w = this.wave;
    const prev = w.s;
    w.s += w.speed * dt;
    // 1) blocks absorb the wave, cell by cell
    while (w.ci < w.cells.length && w.cells[w.ci].p <= w.s) {
      const c = w.cells[w.ci++];
      const lane = w.vx !== 0 ? c.j : c.i;
      const f = this.laneForces(lane);
      for (let l = 0; l < w.height; l++) {
        const key = cellKey(c.i, c.j, l);
        const b = this.blocks.get(key);
        if (!b || f[l] <= 0) continue;
        const hp = b.hp;
        if (hp > f[l]) { b.hp -= f[l]; f[l] = 0; this.broadcast('block', { ...b, hit: true }); }
        else { f[l] -= hp; this.breakBlock(key, 'wave', false); }
      }
      this.settleAround(c.i, c.j);
      // water spills over the top of short walls
      for (let l = w.height - 2; l >= 0; l--) f[l] = Math.max(f[l], f[l + 1] * 0.6);
    }
    // 2) people and monsters caught by the water
    const check = (x, z, y, i, j) => {
      const f = this.laneForces(w.vx !== 0 ? j : i);
      const lvl = Math.max(0, Math.floor((y - cellBase(i, j, this.seed) + 0.2) / CELL));
      if (lvl >= w.height) return false; // standing high above the water
      return f[lvl] > 0;
    };
    for (const p of this.players.values()) {
      if (p.down || p.escaped || w.done.has(p.id)) continue;
      const pp = this.waveP(p.x, p.z);
      if (pp > w.s) continue;
      w.done.add(p.id);
      if (check(p.x, p.z, p.y, toCell(p.x), toCell(p.z))) {
        w.swept.add(p.id);
        p.hp = Math.max(1, p.hp - 30);
        this.knockOut(p, 'wave');
      } else {
        w.safe.add(p.id);
        this.sendTo(p.id, 'gain', ['🛡️ Your shelter protected you from the wave!']);
      }
    }
    for (const n of this.passengers) {
      if (n.state !== 'awake' || w.done.has(n.id)) continue;
      if (this.waveP(n.x, n.z) > w.s) continue;
      w.done.add(n.id);
      if (check(n.x, n.z, this.ground(n.x, n.z), toCell(n.x), toCell(n.z))) this.hurtNpc(n, 999);
    }
    for (const m of [...this.monsters.values()]) {
      if (MONSTERS[m.type].flying || MONSTERS[m.type].water) continue;
      const mp = this.waveP(m.x, m.z);
      if (mp > prev && mp <= w.s && check(m.x, m.z, m.y, toCell(m.x), toCell(m.z))) this.killMonster(m, null, true);
    }
    for (const pk of [...this.pickups.values()]) {
      const pp = this.waveP(pk.x, pk.z);
      if (pp > prev && pp <= w.s && check(pk.x, pk.z, pk.y, toCell(pk.x), toCell(pk.z)) && Math.random() < 0.5) {
        this.pickups.delete(pk.id); this.broadcast('pickup', { id: pk.id, removed: true });
      }
    }
    if (w.s >= w.s1) this.endWave();
  }
  endWave() {
    const w = this.wave;
    this.wave = null;
    this.wavesFaced++;
    this.waveDir = null;
    for (const id of w.safe) { const p = this.players.get(id); if (p) p.survived++; }
    if (w.safe.size) this.wavesSurvived++;
    // things wash up on the beach
    for (let k = 0; k < 5; k++) this.spawnChest(true);
    for (let k = 0; k < 10; k++) {
      const a = this.rng() * Math.PI * 2, R = coastRadius(a, this.seed) * 0.95;
      this.dropPickup(this.rng() < 0.75 ? 'wood' : 'stone', 3 + Math.floor(this.rng() * 5), Math.cos(a) * R, Math.sin(a) * R, 1);
    }
    this.finishDisaster('tsunami');
  }
}

function m_SEA() { return -0.6; }
export function roleName(r) { return r === 'soldier' ? '🛡️ Soldier' : r === 'archer' ? '🏹 Archer' : '🪓 Worker'; }

export function costText(cost) {
  return Object.entries(cost).map(([k, v]) => `${v}${ITEMS[k].kind === 'heavy' ? ' kg' : ''} ${ITEMS[k].name}`).join(', ');
}

const COLOR = /^#[0-9a-fA-F]{6}$/;
export function sanitizeLook(l = {}) {
  const pick = (v, d) => (typeof v === 'string' && COLOR.test(v) ? v : d);
  return {
    skin: pick(l.skin, '#e0ac69'), hair: pick(l.hair, '#5a3a1a'), shirt: pick(l.shirt, '#7a5a3a'),
    pants: pick(l.pants, '#5c4630'), hairStyle: ['short', 'long', 'spiky', 'cap', 'bald', 'bun'].includes(l.hairStyle) ? l.hairStyle : 'short',
    face: ['smile', 'grin', 'cool', 'surprised'].includes(l.face) ? l.face : 'smile',
  };
}
