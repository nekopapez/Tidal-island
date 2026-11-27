import test from 'node:test';
import assert from 'node:assert/strict';
import { Room } from '../server/room.js';
import { cellBase, cellCenter, toCell, cellKey, waveStats } from '../public/shared.js';

function mkRoom(opts = {}) {
  const sent = [];
  const room = new Room('TEST', { seed: 12345, speed: 'turbo', ...opts }, {
    broadcast: (ev, d) => sent.push(['*', ev, d]),
    sendTo: (id, ev, d) => sent.push([id, ev, d]),
  });
  return { room, sent };
}
function run(room, seconds) { for (let t = 0; t < seconds; t += 0.1) room.tick(0.1); }

test('world generates with resources, caves, passengers', () => {
  const { room } = mkRoom();
  assert.ok(room.nodes.size > 400);
  assert.equal(room.passengers.filter(n => n.state === 'stone').length, 18);
  assert.equal(room.passengers.filter(n => n.kind === 'castaway').length, 8);
  assert.equal(room.caves.length, 3);
  assert.ok([...room.blocks.values()].every(b => b.type === 'bedrock'));
});

test('chopping a tree gives wood and leaves, carry limit spills to ground', () => {
  const { room } = mkRoom();
  const p = room.addPlayer('a', { name: 'Grayson', look: {}, key: 'k1' });
  const tree = [...room.nodes.values()].find(n => n.type === 'big_tree');
  p.x = tree.x + 1; p.z = tree.z;
  for (let k = 0; k < 6; k++) { room.time += 1; room.handle('a', 'hit', { kind: 'node', id: tree.id }); }
  assert.equal(tree.alive, false);
  assert.equal(p.inv.wood, 20);
  assert.equal(p.inv.leaves, 5);
  p.inv.wood = 98;
  const tree2 = [...room.nodes.values()].find(n => n.type === 'small_tree' && n.alive);
  p.x = tree2.x + 1; p.z = tree2.z;
  for (let k = 0; k < 2; k++) { room.time += 1; room.handle('a', 'hit', { kind: 'node', id: tree2.id }); }
  assert.equal(p.inv.wood, 100, 'hands are full at 100 kg');
  assert.ok([...room.pickups.values()].some(pk => pk.item === 'wood' && pk.amount === 3));
});

test('mining requires a pickaxe; crafting uses the stash', () => {
  const { room } = mkRoom();
  const p = room.addPlayer('a', { name: 'G', look: {}, key: 'k1' });
  const boulder = [...room.nodes.values()].find(n => n.type === 'boulder');
  p.x = boulder.x + 1; p.z = boulder.z;
  room.time += 1; room.handle('a', 'hit', { kind: 'node', id: boulder.id });
  assert.equal(boulder.hp, 40);
  p.x = room.base.x; p.z = room.base.z;
  room.stash = { wood: 10, rocks: 5 };
  room.handle('a', 'craft', { id: 'pickaxe' });
  assert.ok(p.tools.includes('pickaxe'));
  assert.deepEqual(room.stash, { wood: 5, rocks: 2 });
});

test('reviving a passenger turns them into a worker who gathers to the stash', () => {
  const { room } = mkRoom();
  const p = room.addPlayer('a', { name: 'G', look: {}, key: 'k1' });
  const n = room.passengers[0];
  p.x = n.x; p.z = n.z;
  room.stash = { wood: 20, leaves: 8, rocks: 3, coconut: 1 };
  // stash must be in range
  if (!room.nearStash(p.x, p.z)) { n.x = room.base.x; n.z = room.base.z; p.x = n.x; p.z = n.z; }
  room.handle('a', 'interact', { kind: 'revive', id: n.id, role: 'worker' });
  assert.equal(n.state, 'awake');
  assert.equal(n.role, 'worker');
  const before = Object.values(room.stash).reduce((a, b) => a + b, 0);
  room.time = 1; // daytime
  for (let k = 0; k < 600; k++) room.updateNpcs(0.1);
  const after = Object.values(room.stash).reduce((a, b) => a + b, 0);
  assert.ok(after > before, 'worker delivered resources');
});

function wall(room, p, dir, height, type, width = 7) {
  // build a U-shaped shelter facing the wave on the player's lane
  const ci = toCell(p.x), cj = toCell(p.z);
  for (let o = -Math.floor(width / 2); o <= Math.floor(width / 2); o++) for (let l = 0; l < height; l++) {
    const i = dir.vx !== 0 ? ci - 2 * dir.vx : ci + o;
    const j = dir.vz !== 0 ? cj - 2 * dir.vz : cj + o;
    room.blocks.set(cellKey(i, j, l), { i, j, l, type, hp: { wood_block: 100, stone_block: 250, iron_block: 500 }[type] });
  }
}

test('tidal wave: no shelter = swept away, strong wall = survived', () => {
  const { room } = mkRoom();
  const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
  const b = room.addPlayer('b', { name: 'B', look: {}, key: 'kb' });
  b.x = a.x + 30; b.z = a.z + 30;
  for (const p of [a, b]) p.y = room.ground(p.x, p.z);
  room.waveDir = { name: 'NORTH', vx: 0, vz: 1 };
  wall(room, a, room.waveDir, 1, 'wood_block');
  room.time = room.nextWaveTime - 0.05;
  room.tick(0.1);
  assert.ok(room.wave);
  for (let k = 0; k < 400 && room.wave; k++) { a.food = b.food = a.water = b.water = 100; room.tick(0.1); }
  assert.equal(room.wave, null);
  assert.equal(room.wavesSurvived, 1);
  assert.equal(a.survived, 1);
  assert.equal(b.survived, 0);
  assert.ok(b.down || b.hp > 0);
});

test('wave 4 smashes a single wood wall and drops scraps', () => {
  const { room } = mkRoom();
  const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
  a.y = room.ground(a.x, a.z);
  room.wavesSurvived = 3; room.wavesFaced = 3;
  room.waveDir = { name: 'EAST', vx: -1, vz: 0 };
  wall(room, a, room.waveDir, 3, 'wood_block');
  room.time = room.nextWaveTime - 0.05;
  for (let k = 0; k < 400; k++) { a.food = a.water = 100; room.tick(0.1); if (!room.wave && k > 5) break; }
  assert.equal(room.wavesSurvived, 3, 'failed wave 4 with flimsy wood');
  assert.ok([...room.pickups.values()].some(pk => pk.item === 'wood'));
});

test('surviving 5 waves gives a speedboat and escaping wins', () => {
  const { room, sent } = mkRoom();
  const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
  room.wavesSurvived = 4; room.wavesFaced = 4;
  a.y = room.ground(a.x, a.z);
  room.waveDir = { name: 'SOUTH', vx: 0, vz: -1 };
  wall(room, a, room.waveDir, 3, 'iron_block');
  wall(room, { x: a.x, z: a.z + 2 * -1 * -1 }, room.waveDir, 3, 'iron_block');
  room.time = room.nextWaveTime - 0.05;
  for (let k = 0; k < 400; k++) { a.food = a.water = a.hp = 100; room.tick(0.1); if (!room.wave && k > 5) break; }
  assert.equal(room.wavesSurvived, 5);
  assert.ok(a.tools.includes('speedboat'));
  // walk to the water
  const ang = room.crash.angle;
  for (let r = 120; r < 230; r += 1) { a.x = Math.cos(ang) * r; a.z = Math.sin(ang) * r; if (room.nearWater(a)) break; }
  room.handle('a', 'interact', { kind: 'escape' });
  assert.ok(a.escaped);
  assert.ok(sent.some(s => s[1] === 'victory'));
});

test('monsters spawn at night and attack walls in their way', () => {
  const { room } = mkRoom({ speed: 'normal' });
  const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
  room.time = room.daySeconds * 0.8 + room.daySeconds; // night of day 2
  run(room, 20);
  assert.ok([...room.monsters.values()].some(m => ['zombie', 'gremlin'].includes(m.type)));
  // dawn clears them
  room.time = room.daySeconds * 3 - 0.5;
  run(room, 1);
  assert.ok(![...room.monsters.values()].some(m => ['zombie', 'gremlin'].includes(m.type)));
});

test('cooking and water boiling at a campfire', () => {
  const { room } = mkRoom();
  const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
  a.inv = { wood: 5, rocks: 4, bottle_salt: 1 };
  room.handle('a', 'build', { type: 'campfire', x: a.x + 1, z: a.z });
  assert.equal(room.placed.size, 1);
  room.handle('a', 'interact', { kind: 'cook', item: 'bottle_salt' });
  assert.ok(a.cooking);
  run(room, 10.5);
  assert.equal(a.inv.bottle_fresh, 1);
  a.selected = 'bottle_fresh'; a.water = 20;
  room.handle('a', 'use', {});
  assert.equal(a.water, 65);
  assert.equal(a.inv.bottle_empty, 1);
});

test('save and load round trip', () => {
  const { room } = mkRoom();
  const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
  a.inv.wood = 7;
  run(room, 2);
  const s = JSON.parse(JSON.stringify(room.serialize()));
  const r2 = new Room('TEST', { state: s });
  assert.equal(r2.nodes.size, room.nodes.size);
  assert.equal(r2.saved.ka.inv.wood, 7);
  assert.ok(waveStats(5).force > waveStats(1).force);
  assert.ok(Number.isFinite(cellBase(1, 1, 5)) && cellCenter(0) === 1);
});

test('castaways join you when you bring them food', () => {
  const { room } = mkRoom();
  const p = room.addPlayer('a', { name: 'G', look: {}, key: 'k1' });
  const c = room.passengers.find(n => n.kind === 'castaway');
  p.x = c.x + 1; p.z = c.z;
  room.handle('a', 'interact', { kind: 'recruit', id: c.id, role: 'soldier' });
  assert.equal(c.state, 'castaway', 'no food yet');
  p.inv = { berries: 4, coconut: 1 };
  room.handle('a', 'interact', { kind: 'recruit', id: c.id, role: 'soldier' });
  assert.equal(c.state, 'awake');
  assert.equal(c.role, 'soldier');
});

test('roofs can hang over the side of a wall, and fall if the wall breaks', () => {
  const { room } = mkRoom();
  const p = room.addPlayer('a', { name: 'G', look: {}, key: 'k1' });
  room.stash = { stone: 100, leaves: 100, wood: 100 };
  p.x = room.base.x; p.z = room.base.z;
  const i = toCell(p.x) + 2, j = toCell(p.z);
  room.handle('a', 'build', { type: 'stone_block', i, j, l: 0 });
  room.handle('a', 'build', { type: 'stone_block', i, j, l: 1 });
  room.handle('a', 'build', { type: 'thatch_roof', i: i - 1, j, l: 1 });
  room.handle('a', 'build', { type: 'thatch_roof', i: i - 3, j, l: 1 });
  assert.ok(room.blocks.has(cellKey(i - 1, j, 1)), 'roof attached to wall');
  assert.ok(!room.blocks.has(cellKey(i - 3, j, 1)), 'floating roof rejected');
  assert.ok(room.covered(cellCenter(i - 1), cellCenter(j), cellBase(i - 1, j, room.seed)));
  room.breakBlock(cellKey(i, j, 1), 'monster');
  assert.ok(!room.blocks.has(cellKey(i - 1, j, 1)), 'roof fell when its wall broke');
});

test('storms hurt people outside but not under a roof', () => {
  const { room } = mkRoom({ speed: 'normal' });
  const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
  const b = room.addPlayer('b', { name: 'B', look: {}, key: 'kb' });
  room.noSpawn = true;
  for (const p of [a, b]) p.y = room.ground(p.x, p.z);
  b.x = a.x + 40; b.y = room.ground(b.x, b.z);
  const i = toCell(a.x), j = toCell(a.z);
  room.blocks.set(cellKey(i, j, 2), { i, j, l: 2, type: 'thatch_roof', hp: 60 });
  room.nextStormAt = room.time + 1;
  for (let k = 0; k < 200; k++) { a.x = cellCenter(i); a.z = cellCenter(j); a.food = b.food = a.water = b.water = 100; room.tick(0.1); }
  assert.ok(room.storm, 'storm is raging');
  assert.ok(a.hp >= 99, 'sheltered player is fine: ' + a.hp);
  assert.ok(b.hp < 99 || b.down, 'exposed player got hurt: ' + b.hp);
});

test('helpers walk to the tent in a storm; without a tent they get hurt', () => {
  for (const withTent of [true, false]) {
    const { room } = mkRoom({ speed: 'normal' });
    const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
    room.noSpawn = true;
    const helpers = room.passengers.filter(n => n.state === 'stone').slice(0, 3);
    for (const n of helpers) { n.state = 'awake'; n.role = 'worker'; n.hp = 60; }
    if (withTent) { a.inv = { leaves: 10, wood: 6 }; room.handle('a', 'build', { type: 'tent', x: a.x + 3, z: a.z }); }
    room.nextStormAt = room.time + 3;
    let minHp = 60, snap = null;
    for (let k = 0; k < 600; k++) {
      a.food = a.water = a.hp = 100; room.tick(0.1);
      for (const n of helpers) minHp = Math.min(minHp, n.hp);
      if (!snap && room.storm?.phase === 'raging' && room.time > room.storm.start + 10) snap = helpers.map(n => ({ x: n.x, z: n.z }));
    }
    if (withTent) {
      const tent = [...room.placed.values()].find(p => p.type === 'tent');
      assert.ok(tent, 'tent built');
      for (const n of snap) assert.ok(Math.hypot(n.x - tent.x, n.z - tent.z) < 3.2, 'helper is in the tent during the storm');
      assert.ok(minHp > 45, 'helpers stayed mostly safe: ' + minHp);
    } else {
      assert.ok(minHp < 45, 'helpers got hurt without shelter: ' + minHp);
    }
  }
});

test('campfire force field keeps monsters out until 100 hits break it', () => {
  const { room } = mkRoom({ speed: 'normal' });
  const a = room.addPlayer('a', { name: 'A', look: {}, key: 'ka' });
  room.noSpawn = true;
  a.y = room.ground(a.x, a.z);
  a.inv = { wood: 5, rocks: 4 };
  room.handle('a', 'build', { type: 'campfire', x: a.x + 1, z: a.z });
  const fire = [...room.placed.values()].find(p => p.type === 'campfire');
  assert.equal(fire.field, 100);
  const z = room.spawnMonster('zombie', false, { x: a.x + 20, z: a.z });
  z.hp = 99999;
  let closest = 99;
  for (let k = 0; k < 600; k++) { a.hp = a.food = a.water = 100; room.updateMonsters(0.1); room.time += 0.1; closest = Math.min(closest, Math.hypot(z.x - fire.x, z.z - fire.z)); }
  assert.ok(closest > 7.5, 'zombie stayed outside the field: ' + closest.toFixed(2));
  assert.ok(fire.field < 100 && fire.field > 0, 'zombie chipped the field 1 at a time: ' + fire.field);
  assert.equal(a.hp, 100);
  fire.field = 1;
  for (let k = 0; k < 40; k++) { room.updateMonsters(0.1); room.time += 0.1; }
  assert.equal(fire.field, 0, 'field broke');
  room.restoreFields();
  assert.equal(fire.field, 100, 'back at sunrise');
});

test('new crafting recipes, armor and faster tools work', () => {
  const { room } = mkRoom();
  const p = room.addPlayer('a', { name: 'G', look: {}, key: 'k1' });
  p.x = room.base.x; p.z = room.base.z;
  room.stash = { wood: 100, iron: 50, coal: 10, leaves: 50, stone: 20 };
  room.handle('a', 'craft', { id: 'iron_axe' });
  room.handle('a', 'craft', { id: 'iron_armor' });
  room.handle('a', 'craft', { id: 'backpack' });
  assert.ok(['iron_axe', 'iron_armor', 'backpack'].every(t => p.tools.includes(t)));
  assert.equal(room.pouchMax(p), 200);
  p.hp = 100; room.hurtPlayer(p, 20, 'zombie');
  assert.equal(p.hp, 90, 'iron armor blocks half');
  const tree = [...room.nodes.values()].find(n => n.type === 'big_tree' && n.alive);
  p.x = tree.x + 1; p.z = tree.z; p.selected = 'iron_axe';
  for (let k = 0; k < 2; k++) { room.time += 1; room.handle('a', 'hit', { kind: 'node', id: tree.id }); }
  assert.equal(tree.alive, false, 'iron axe fells a big tree in 2 hits');
});
