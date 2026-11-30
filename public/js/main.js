import * as THREE from 'three';
import { ITEMS, BUILDABLES, MONSTERS, NODE_TYPES, SPEEDS, REVIVE_COST, RECRUIT_COST, DAYS_PER_WAVE, ROLE_COST, DISASTERS, GAME_DAYS, PLAYER_HP, FIELD_RADIUS, FIELD_HP, CELL, toCell, cellCenter, cellBase, cellKey, terrainHeight, isRiver, ISLAND_LIMIT, coastRadius, riverAt } from '../shared.js';
import { World } from './world.js';
import { PostFX, Life } from './fx.js';
import { bakeGroup } from './batch.js';
import {
  makeCharacter, animateCharacter, makeHeld, makeMonster, animateMonster, makeChest, makeCampfire, makeTorch, makeCrate,
  makeStashChest, makePlaneWreck, makeLeanTo, makeTent, makeTurret, makeCar, textSprite, emojiSprite, mat, BLOCK_MATS, box,
} from './models.js';
import * as UI from './ui.js';
import { Intro, Sound } from './intro.js';
import { Ambience } from './audio.js';

const $ = (s) => document.querySelector(s);
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window && navigator.maxTouchPoints > 0;

// ============================================================ LOBBY
const PALETTE = {
  skin: ['#ffdbac', '#f1c27d', '#e0ac69', '#c68642', '#8d5524', '#5c3a1e'],
  hair: ['#5a3a1a', '#2b1b0e', '#0f0f0f', '#d9b26f', '#b5552b', '#e8e8e8', '#4263eb', '#e64980', '#2f9e44'],
  shirt: ['#7a5a3a', '#c92a2a', '#1971c2', '#2f9e44', '#f08c00', '#7048e8', '#212529', '#f8f9fa', '#e64980', '#15aabf', '#ffd43b', '#5c4630'],
  pants: ['#5c4630', '#343a40', '#1864ab', '#2b8a3e', '#862e9c', '#c92a2a', '#495057', '#e8e8e8', '#7a5a3a'],
  hairStyle: ['short', 'long', 'spiky', 'cap', 'bun', 'bald'],
  face: ['smile', 'grin', 'cool', 'surprised'],
};
const CRASH_LOOK = { skin: '#e0ac69', hair: '#5a3a1a', hairStyle: 'short', shirt: '#7a5a3a', pants: '#5c4630', face: 'smile' };
const store = {
  get(k, d) { try { const v = localStorage.getItem('ti_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('ti_' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};
let look = { ...CRASH_LOOK, ...store.get('look', {}) };
let playerKey = store.get('key', null);
if (!playerKey) { playerKey = Math.random().toString(36).slice(2) + Date.now().toString(36); store.set('key', playerKey); }

function setupLobby() {
  $('#name').value = store.get('name', '');
  $('#room').value = new URLSearchParams(location.search).get('island') || store.get('room', 'MAIN');
  $('#speed').innerHTML = Object.entries(SPEEDS).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('');
  $('#speed').value = store.get('speed', 'normal');
  $('#gfx').value = store.get('gfx', isTouch ? 'fast' : 'ultra');
  const renderPickers = () => {
    document.querySelectorAll('.picker').forEach(p => {
      const k = p.dataset.k;
      p.querySelectorAll('.sw,.opt').forEach(e => e.remove());
      for (const v of PALETTE[k]) {
        const b = document.createElement('button');
        if (p.classList.contains('opts')) { b.className = 'opt' + (look[k] === v ? ' on' : ''); b.textContent = v; }
        else { b.className = 'sw' + (look[k] === v ? ' on' : ''); b.style.background = v; }
        b.onclick = () => { look[k] = v; store.set('look', look); renderPickers(); rebuildPreview(); };
        p.appendChild(b);
      }
    });
  };
  renderPickers();
  $('#resetLook').onclick = () => { look = { ...CRASH_LOOK }; store.set('look', look); renderPickers(); rebuildPreview(); };
  // 3D preview
  const pv = $('#preview');
  const pr = new THREE.WebGLRenderer({ canvas: pv, antialias: true, alpha: true });
  pr.setPixelRatio(Math.min(2, devicePixelRatio));
  const ps = new THREE.Scene();
  ps.add(new THREE.HemisphereLight('#fff', '#886', 1.4));
  const dl = new THREE.DirectionalLight('#fff', 1.4); dl.position.set(3, 5, 4); ps.add(dl);
  const pc = new THREE.PerspectiveCamera(35, pv.width / pv.height, 0.1, 50); pc.position.set(0, 1.4, 6.2); pc.lookAt(0, 1.05, 0);
  let model = null;
  function rebuildPreview() { if (model) ps.remove(model); model = makeCharacter(look); ps.add(model); }
  rebuildPreview();
  let pt = 0;
  const loop = () => {
    if ($('#lobby').hidden) return;
    pt += 0.016; model.rotation.y = Math.sin(pt * 0.8) * 0.7;
    animateCharacter(model, 0.016, { moving: false });
    pr.render(ps, pc); requestAnimationFrame(loop);
  };
  loop();
  const loadRooms = () => fetch('/api/rooms').then(r => r.json()).then(d => {
    const el = $('#roomList');
    el.innerHTML = d.rooms.length ? d.rooms.map(r => `<div class="room"><span>🏝️ <b>${UI.esc(r.code)}</b> · ${r.players} player${r.players > 1 ? 's' : ''} · Day ${r.day} · 🌊 ${r.survived}/5</span><button data-c="${UI.esc(r.code)}">Join</button></div>`).join('')
      : '<p class="hint">No islands online yet. Be the first!</p>';
    el.querySelectorAll('button').forEach(b => b.onclick = () => { $('#room').value = b.dataset.c; play(); });
  }).catch(() => {});
  loadRooms(); const rt = setInterval(() => { if ($('#lobby').hidden) clearInterval(rt); else loadRooms(); }, 5000);
  $('#play').onclick = play;
  $('#name').onkeydown = $('#room').onkeydown = (e) => { if (e.key === 'Enter') play(); };
}

function play() {
  const name = $('#name').value.trim() || 'Survivor' + Math.floor(Math.random() * 100);
  const room = ($('#room').value.trim() || 'MAIN').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'MAIN';
  store.set('name', name); store.set('room', room); store.set('speed', $('#speed').value); store.set('gfx', $('#gfx').value);
  $('#play').disabled = true; $('#play').textContent = 'Flying to the island... ✈️';
  try { G.audioCtx = new (window.AudioContext || window.webkitAudioContext)(); G.audioCtx.resume(); } catch { }
  startGame({ name, room, speed: $('#speed').value });
}

// ============================================================ GAME
const G = {
  touch: isTouch, players: new Map(), monsters: new Map(), npcs: new Map(), placed: new Map(), pickups: new Map(), chests: new Map(),
  stash: {}, me: null, clock: null, panel: null, buildMode: false, buildType: 'wood_block', cam: { yaw: 0, pitch: 0.42, dist: 13 },
};
window.G = G; // handy for debugging

let socket, renderer, scene, camera, world, lastFrame = performance.now();
const keys = new Set();
let L = null; // local player physics
let lastSent = 0, lastSentPos = '';
let meModel = null, meHeld = null, meHeldItem = null;
const floaters = [];
let shake = 0;

function startGame(opts) {
  socket = io({ transports: ['websocket', 'polling'] });
  G.send = (ev, d) => socket.emit(ev, d); G.socket = socket;
  socket.on('connect', () => {
    if (G.joined) { location.reload(); return; } // server restarted: rejoin cleanly
    socket.emit('join', { room: opts.room, name: opts.name, look, key: playerKey, speed: opts.speed }, (init) => { G.joined = true; onInit(init); });
  });
  socket.on('connect_error', () => { $('#play').textContent = '⏳ Waking up the server...'; });
  socket.on('disconnect', () => { if (G.joined) UI.log('Connection lost... reconnecting', 'warn'); });
}

function onInit(d) {
  $('#lobby').hidden = true; $('#game').hidden = false;
  if (isTouch) { document.body.classList.add('touch'); $('#touch').hidden = false; $('#crosshair').style.display = 'block'; }
  Object.assign(G, { you: d.you, seed: d.seed, base: d.base, crash: d.crash, caves: d.caves, stash: d.stash, me: d.me, clock: d.clock, code: d.code });
  $('#roomTag').textContent = `Island: ${d.code} · ${SPEEDS[d.speed]?.label || ''}`;
  history.replaceState(null, '', '?island=' + d.code);
  // three.js
  renderer = new THREE.WebGLRenderer({ canvas: $('#c'), antialias: !isTouch });
  const gfx = store.get('gfx', isTouch ? 'fast' : 'ultra');
  const fast = gfx === 'fast', ultra = gfx === 'ultra';
  G.renderer = renderer;
  gov.best = ultra ? 0 : fast ? 4 : 2; gov.level = gov.best;
  G.allowPost = ultra;
  renderer.setPixelRatio(Math.min(QUALITY[gov.level].pr, devicePixelRatio));
  renderer.shadowMap.enabled = !fast; renderer.shadowMap.type = ultra ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // shadows are redrawn every other frame (see draw)
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.15;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(60, 1, 0.1, 2400);
  world = new World(scene, d.seed, { fast, ultra });
  G.world = world;
  G.life = new Life(scene, world, d.seed, { fast });
  applyQuality(gov.level, true); addEventListener('resize', onResize);
  // build every shader up front (monsters, defenses, cars...) so nothing stutters the first time it appears
  try {
    const warm = new THREE.Group(); warm.position.set(0, -500, 0);
    for (const t of Object.keys(MONSTERS)) { try { warm.add(makeMonster(t, t === 'boss')); } catch { /* skip */ } }
    for (const mk of [makeCampfire, makeTorch, makeCrate, makeTent, makeCar, () => bakeGroup(makeTent()), () => bakeGroup(makeCrate()), () => { const c = makeCampfire(); c.userData.flame.traverse(o => { o.userData.noBake = true; }); return bakeGroup(c); }, () => makeTurret(false), () => makeTurret(true), () => makeTurret('arrow'), () => makeCharacter({}, {}), () => makeChest(false)]) { try { warm.add(mk()); } catch { /* skip */ } }
    scene.add(warm);
    const done = () => scene.remove(warm);
    if (renderer.compileAsync) renderer.compileAsync(scene, camera).then(done, done); else { renderer.compile(scene, camera); done(); }
  } catch (e) { console.warn('warmup skipped', e); }
  world.setNodes(d.nodes);
  for (const b of d.blocks) world.setBlock(b);
  // camp
  const stash = bakeGroup(makeStashChest()); stash.position.set(d.base.x, terrainHeight(d.base.x, d.base.z, d.seed), d.base.z);
  stash.rotation.y = Math.atan2(-d.base.x, -d.base.z); scene.add(stash);
  const plane = bakeGroup(makePlaneWreck()); plane.position.set(d.crash.x, terrainHeight(d.crash.x, d.crash.z, d.seed) - 0.5, d.crash.z);
  plane.rotation.y = -d.crash.angle + 0.5; scene.add(plane); G.wreck = plane;
  for (const c of d.caves) { const s = textSprite('⛏️ Cave', { size: 30 }); s.position.set(c.x, terrainHeight(c.x, c.z, d.seed) + 10, c.z); scene.add(s); }
  for (const p of d.placed) addPlaced(p);
  for (const p of d.pickups) addPickup(p);
  for (const c of d.chests) addChest(c);
  for (const n of d.passengers) {
    updateNpc(n.id, n);
    if (n.kind === 'castaway') { const camp = bakeGroup(makeLeanTo()); (G.camps ||= []).push(camp); camp.position.set(n.hx, terrainHeight(n.hx, n.hz, d.seed), n.hz); camp.rotation.y = Math.atan2(-n.hx, -n.hz); scene.add(camp); }
  }
  for (const p of d.players) if (p.id !== d.you) addPlayer(p);
  const meP = d.players.find(p => p.id === d.you);
  L = { x: meP.x, y: meP.y, z: meP.z, vy: 0, ry: 0, onGround: true, swing: 0, moving: false, sprint: false };
  G.L = L;
  G.cam.yaw = Math.atan2(L.x - d.base.x, L.z - d.base.z) + Math.PI;
  meModel = makeCharacter(look); meModel.rotation.order = 'YXZ'; scene.add(meModel);
  meModel.add(nameTag(store.get('name', 'You'), '#ffe066'));
  UI.initUI(G);
  bindNetwork();
  bindInput();
  UI.renderStats(G.me); UI.renderHotbar(G.me); UI.renderClock(G.clock);
  setupGhost();
  try { if (G.audioCtx) G.ambience = new Ambience(G.audioCtx); } catch { }
  const mute = $('#dkMute');
  const showMute = () => { mute.textContent = G.ambience?.muted ? '🔇' : '🔊'; };
  showMute();
  mute.onclick = (e) => { e.stopPropagation(); G.ambience?.setMuted(!G.ambience.muted); showMute(); };
  G.spawnPoint = { x: L.x, z: L.z };
  G.playIntro = () => {
    UI.closePanel(); UI.hideOverlay();
    G.cinematic = new Intro({ scene, camera, world, seed: G.seed, crash: G.crash, base: G.base, me: meModel, wreck: G.wreck,
      onDone: () => { G.cinematic = null; store.set('introSeen', true); showWelcomeHelp(); } });
  };
  if (!store.get('introSeen', false)) G.playIntro(); else showWelcomeHelp();
  UI.log(`Welcome to island ${d.code}! Press H any time for help.`, 'good');
  requestAnimationFrame(frame);
}

function showWelcomeHelp() {
  if (!store.get('seenHelp', false)) {
    store.set('seenHelp', true);
    UI.overlay(`<h1>⏳ 12 DAYS LEFT</h1><p>Your plane went down on a cursed island and the other passengers were turned to <b>stone</b>.<br>The rescue boat comes in <b>12 days</b>. Can you survive until then?</p>${UI.helpHtml()}`, [{ label: "Let's survive! 🪓" }]);
  }
}

// ------------------------------------------------------------ smoothness governor
// Watches the frame rate and quietly turns detail down (or back up) so the game stays smooth.
const QUALITY = [
  { name: 'ultra', post: true, pr: 1.75, shadows: 'soft', near: 140, far: 480, cover: 190 },
  { name: 'ultra-', post: true, pr: 1.25, shadows: 'soft', near: 125, far: 470, cover: 180 },
  { name: 'fancy', post: false, pr: 1.25, shadows: 'pcf', near: 120, far: 440, cover: 160 },
  { name: 'fancy-', post: false, pr: 1.0, shadows: 'pcf', near: 100, far: 380, cover: 130 },
  { name: 'fast', post: false, pr: 1.0, shadows: 'off', near: 80, far: 320, cover: 110 },
  { name: 'fast-', post: false, pr: 0.8, shadows: 'off', near: 60, far: 260, cover: 80 },
  { name: 'potato', post: false, pr: 0.65, shadows: 'off', near: 45, far: 200, cover: 55 },
];
const gov = { level: 0, best: 0, frames: 0, time: 0, goodFor: 0, lockUntil: 0 };
function applyQuality(level, first = false) {
  level = Math.max(0, Math.min(QUALITY.length - 1, level));
  const old = QUALITY[gov.level], q = QUALITY[level];
  gov.level = level;
  renderer.setPixelRatio(Math.min(q.pr, devicePixelRatio));
  if (q.post && !G.post && G.allowPost) { try { G.post = new PostFX(renderer, scene, camera); } catch (e) { console.warn('post fx off', e); G.allowPost = false; } }
  G.postOn = q.post && !!G.post;
  const shadowsOn = q.shadows !== 'off';
  const type = q.shadows === 'soft' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  if (first || renderer.shadowMap.enabled !== shadowsOn || (shadowsOn && renderer.shadowMap.type !== type)) {
    renderer.shadowMap.enabled = shadowsOn; renderer.shadowMap.type = type;
    if (world) {
      const sz = q.shadows === 'soft' && level === 0 ? 4096 : 2048;
      if (world.sun.shadow.mapSize.x !== sz) { world.sun.shadow.mapSize.set(sz, sz); world.sun.shadow.map?.dispose(); world.sun.shadow.map = null; }
      if (!first) scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
    }
  }
  if (world) { world.quality = { near: q.near, far: q.far, cover: q.cover }; world.lodT = 0; }
  onResize();
  if (!first && old !== q) console.info('graphics →', q.name);
}
function governQuality(rawDt) {
  if (document.hidden || rawDt > 2 || G.cinematic || G.govOff) return;
  gov.frames++; gov.time += rawDt;
  if (gov.time < 1.5) return;
  const fps = gov.frames / gov.time; gov.frames = 0; gov.time = 0;
  G.fps = Math.round(fps);
  const now = performance.now();
  if (!gov.startAt) gov.startAt = now;
  if (now - gov.startAt < 4000) return; // ignore the first moments while shaders warm up
  gov.strikes = fps < 48 ? (gov.strikes || 0) + 1 : 0;
  if ((gov.strikes >= 2 || fps < 25) && gov.level < QUALITY.length - 1) { applyQuality(gov.level + 1); gov.strikes = 0; gov.goodFor = 0; gov.lockUntil = now + 45000; }
  else if (fps > 58) {
    gov.goodFor += 1.5;
    if (gov.goodFor > 8 && gov.level > gov.best && now > gov.lockUntil) { applyQuality(gov.level - 1); gov.goodFor = 0; gov.lockUntil = now + 4000; }
  } else gov.goodFor = 0;
}

function onResize() {
  renderer.setSize(innerWidth, innerHeight);
  G.post?.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
}

// ------------------------------------------------------------ entities
function rideCar(model, on) {
  if (on && !model.userData.car) { const c = makeCar(); c.scale.setScalar(1 / model.scale.x); c.position.y = -0.55 / model.scale.x; model.add(c); model.userData.car = c; }
  if (model.userData.car) model.userData.car.visible = on;
  model.userData.parts.legL.visible = model.userData.parts.legR.visible = !on;
}
function nameTag(text, color = '#fff') { const s = textSprite(text, { size: 30, color, bg: 'rgba(0,0,0,0.35)', scale: 0.014 }); s.position.y = 3.6; return s; }
function hpBar(w = 1.6) {
  const g = new THREE.Group();
  const bg = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.2), new THREE.MeshBasicMaterial({ color: '#222', depthTest: false }));
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(w, 0.2), new THREE.MeshBasicMaterial({ color: '#e03131', depthTest: false }));
  fg.position.z = 0.001; g.add(bg, fg); g.renderOrder = 11; bg.renderOrder = 11; fg.renderOrder = 12;
  g.userData = { fg, w };
  g.set = (f) => { f = Math.max(0, Math.min(1, f)); fg.scale.x = Math.max(0.001, f); fg.position.x = -(1 - f) * w / 2; fg.material.color.set(f > 0.5 ? '#40c057' : f > 0.25 ? '#fab005' : '#e03131'); };
  return g;
}
function setHeld(model, item, cur) {
  const hand = model.userData.parts.hand;
  if (cur === item) return item;
  hand.clear();
  if (item) hand.add(makeHeld(item));
  return item;
}
function addPlayer(p) {
  const m = makeCharacter(p.look); m.rotation.order = 'YXZ';
  m.add(nameTag(p.name));
  scene.add(m);
  G.players.set(p.id, { id: p.id, name: p.name, look: p.look, model: m, x: p.x, y: p.y, z: p.z, ry: p.ry, tx: p.x, ty: p.y, tz: p.z, tr: p.ry, anim: 0, held: null });
}
function removePlayer(id) { const p = G.players.get(id); if (p) { scene.remove(p.model); G.players.delete(id); } }

function npcLook(id) {
  const r = (k) => { const s = Math.sin((parseInt(id.slice(1)) + 1) * 97.13 + k * 13.7) * 10000; return s - Math.floor(s); };
  const pick = (arr, k) => arr[Math.floor(r(k) * arr.length)];
  return { skin: pick(PALETTE.skin, 1), hair: pick(PALETTE.hair.slice(0, 6), 2), hairStyle: pick(['short', 'long', 'bun', 'cap', 'bald'], 3), shirt: pick(PALETTE.shirt, 4), pants: pick(PALETTE.pants, 5), face: pick(PALETTE.face, 6) };
}
function updateNpc(id, d) {
  let n = G.npcs.get(id);
  if (!n) { n = { id, x: d.x, z: d.z, ry: d.ry, tx: d.x, tz: d.z, tr: d.ry, kind: d.kind || (id[0] === 'c' ? 'castaway' : 'passenger'), name: d.name }; G.npcs.set(id, n); }
  n.tx = d.x; n.tz = d.z; n.tr = d.ry; n.hp = d.hp; n.busy = d.busy; n.carrying = d.carrying; n.maxHp = d.maxHp || 20;
  const key = d.state + ':' + d.role;
  if (n.key !== key) {
    if (n.model) { scene.remove(n.model); world.particles.burst(n.x, terrainHeight(n.x, n.z, G.seed) + 1.5, n.z, '#ffe066', 20, 5); }
    n.state = d.state; n.role = d.role; n.key = key;
    n.model = makeCharacter(npcLook(id), { statue: d.state === 'stone', role: d.role });
    if (d.state === 'stone') bakeGroup(n.model);
    n.model.rotation.order = 'YXZ';
    if (d.state === 'awake') { n.bar = hpBar(1.6); n.bar.position.y = 4.4; n.model.add(n.bar); } else n.bar = null;
    if (d.state === 'castaway') n.model.add(nameTag(`🏝️ ${n.name || 'Castaway'}`, '#ffe066'));
    else if (d.state !== 'stone') {
      setHeld(n.model, d.role === 'soldier' ? 'stone_sword' : d.role === 'archer' ? 'bow' : 'axe');
      n.model.add(nameTag((n.name ? n.name + ' · ' : '') + ROLE_LABEL[d.role || 'worker'], { soldier: '#a5d8ff', archer: '#ffd8a8', worker: '#b2f2bb' }[d.role || 'worker']));
    }
    n.model.position.set(n.x, terrainHeight(n.x, n.z, G.seed), n.z);
    n.model.rotation.y = n.ry;
    scene.add(n.model);
  }
}

const ROLE_LABEL = { worker: '🪓 Worker', soldier: '🛡️ Soldier', archer: '🏹 Archer' };
function addMonster(id, type, boss) {
  const model = makeMonster(type, boss);
  const bar = hpBar(type === 'dragon' || boss ? 3 : 1.6);
  bar.position.y = type === 'boss' ? 15 : type === 'dragon' ? 4.5 : type === 'serpent' ? 5 : type === 'crab' ? 1.8 : 3.1;
  bar.visible = false;
  model.add(bar);
  if (type === 'boss') { bar.scale.setScalar(2); const t = textSprite('👹 THE NIGHTMARE KING', { size: 34, color: '#ff8787' }); t.position.y = bar.position.y + 1.4; t.scale.multiplyScalar(1.6); model.add(t); }
  scene.add(model);
  const m = { id, type, model, bar, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, tr: 0, ry: 0, new: true, boss };
  G.monsters.set(id, m);
  return m;
}

const fieldGeo = new THREE.SphereGeometry(FIELD_RADIUS, 32, 14, 0, Math.PI * 2, 0, Math.PI / 2);
function addPlaced(p) {
  const old = G.placed.get(p.id);
  if (old && old.model.userData.hpBar) { old.data = p; return; }
  if (old && p.type === 'car') { old.data = p; old.model.position.set(p.x, p.y, p.z); old.model.rotation.y = p.ry || 0; old.model.visible = !p.driver; return; }
  if (old && p.type === 'campfire' && old.model.userData.dome) {
    // just a force-field update: keep the model, change the dome
    old.data = p;
    if (p.fieldHit) { old.model.userData.hitT = 0.12; world.particles.burst(p.x + (Math.random() - 0.5) * 10, p.y + 3, p.z + (Math.random() - 0.5) * 10, '#9ff3ff', 6, 3, 0.4); }
    return;
  }
  if (old) scene.remove(old.model);
  const model = p.type === 'campfire' ? makeCampfire() : p.type === 'torch' ? makeTorch() : p.type === 'tent' ? makeTent()
    : p.type === 'turret' || p.type === 'laser' || p.type === 'arrow_turret' ? makeTurret(p.type === 'arrow_turret' ? 'arrow' : p.type === 'laser')
    : p.type === 'car' ? makeCar() : makeCrate();
  if (p.type === 'campfire' || p.type === 'torch') model.userData.flame?.traverse(o => { o.userData.noBake = true; });
  if (p.type === 'campfire' || p.type === 'torch' || p.type === 'tent' || p.type === 'crate') bakeGroup(model);
  if (p.type === 'car') { model.rotation.y = p.ry || 0; model.visible = !p.driver; }
  if (BUILDABLES[p.type]?.defense) { const bar = hpBar(2.2); bar.position.y = 3.9; bar.visible = false; model.add(bar); model.userData.hpBar = bar; model.userData.maxHp = BUILDABLES[p.type].hp; }
  model.position.set(p.x, p.y, p.z);
  if (p.type === 'tent') model.rotation.y = Math.atan2(G.base.x - p.x, G.base.z - p.z);
  if (p.type === 'campfire' || p.type === 'torch') {
    model.userData.light = { color: p.type === 'campfire' ? '#ff9a3c' : '#ffc46b', distance: p.type === 'campfire' ? 18 : 12, dy: p.type === 'campfire' ? 1.2 : 2.2 };
  }
  if (p.type === 'campfire') {
    const dome = new THREE.Mesh(fieldGeo, new THREE.MeshBasicMaterial({ color: '#7be3ff', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }));
    const rim = new THREE.Mesh(new THREE.RingGeometry(FIELD_RADIUS - 0.15, FIELD_RADIUS, 48), new THREE.MeshBasicMaterial({ color: '#b5f5ff', transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false }));
    rim.rotation.x = -Math.PI / 2; rim.position.y = 0.15;
    const bar = hpBar(2.4); bar.position.y = 3.2; bar.visible = false;
    model.add(dome, rim, bar);
    Object.assign(model.userData, { dome, rim, bar, hitT: 0 });
  }
  model.traverse(o => { o.userData.placedId = p.id; });
  scene.add(model);
  G.placed.set(p.id, { data: p, model });
}
function addPickup(p) {
  const old = G.pickups.get(p.id);
  if (old) { old.data = p; old.label.visible = p.amount > 1; return; }
  const g = new THREE.Group();
  const s = emojiSprite(ITEMS[p.item]?.icon || '❓', ITEMS[p.item]?.kind === 'heavy' ? 1.0 : 0.8); s.position.y = 0.6; g.add(s);
  const label = textSprite(`${p.amount}`, { size: 22, scale: 0.012 }); label.position.set(0.45, 1.0, 0); label.visible = p.amount > 1; g.add(label);
  g.position.set(p.x, p.y, p.z); scene.add(g);
  G.pickups.set(p.id, { data: p, model: g, label, t: Math.random() * 6 });
}
function addChest(c) {
  const m = bakeGroup(makeChest(c.washed));
  m.position.set(c.x, terrainHeight(c.x, c.z, G.seed), c.z);
  m.rotation.y = Math.random() * 6;
  scene.add(m);
  G.chests.set(c.id, { data: c, model: m });
}

function floatText(text, x, y, z, color = '#fff') {
  const s = textSprite(text, { size: 34, color, bg: null, scale: 0.02 });
  s.position.set(x + (Math.random() - 0.5), y, z + (Math.random() - 0.5)); scene.add(s);
  floaters.push({ s, t: 0 });
}

// ------------------------------------------------------------ network
function bindNetwork() {
  socket.on('snap', onSnap);
  socket.on('me', (d) => { G.me = d; UI.renderStats(d); UI.renderHotbar(d); if (G.panel) UI.refreshPanel(); if (G.buildMode) UI.renderBuildBar(); });
  socket.on('stash', (s) => { G.stash = s; if (G.panel) UI.refreshPanel(); if (G.buildMode) UI.renderBuildBar(); });
  socket.on('msg', (m) => { UI.log(m.text, m.kind); if (m.kind === 'danger' && m.text.includes('IS HERE')) UI.bigMsg('🌊 TIDAL WAVE! 🌊', 3500, '#a5d8ff'); });
  socket.on('chat', (c) => {
    UI.log(`${c.name}: ${c.text}`, 'chat');
    const p = c.id === G.you ? { model: meModel } : G.players.get(c.id);
    if (p) { const s = textSprite(c.text, { size: 26, bg: 'rgba(255,255,255,0.9)', color: '#222' }); s.position.y = 4.4; p.model.add(s); setTimeout(() => p.model.remove(s), 5000); }
  });
  socket.on('gain', (lines) => UI.gain(lines));
  socket.on('lightning', (l) => {
    world.lightning(l.x, l.y, l.z);
    const d = dist(l.x, l.z);
    if (d < 60) shake = Math.max(shake, 0.5 * (1 - d / 60));
    try { (G.sfx ||= new Sound()); setTimeout(() => G.sfx.thunder(), Math.min(1500, d * 8)); } catch { }
  });
  socket.on('shot', (sh) => {
    const from = new THREE.Vector3(sh.x, sh.y, sh.z), to = new THREE.Vector3(sh.tx, sh.ty, sh.tz);
    if (sh.kind === 'laser') {
      const beam = new THREE.Line(new THREE.BufferGeometry().setFromPoints([from, to]), new THREE.LineBasicMaterial({ color: '#ff3b3b' }));
      scene.add(beam); world.particles.burst(to.x, to.y, to.z, '#ff8787', 8, 3, 0.3);
      setTimeout(() => scene.remove(beam), 160);
    } else {
      // turret bolt or arrow flies to the target
      const m = new THREE.Mesh(sh.kind === 'arrow' ? new THREE.BoxGeometry(0.06, 0.06, 0.9) : new THREE.SphereGeometry(0.18, 6, 4),
        new THREE.MeshBasicMaterial({ color: sh.kind === 'arrow' ? '#8b5a2b' : '#ffb020' }));
      m.position.copy(from); m.lookAt(to); scene.add(m);
      floaters.push({ shot: m, from, to, t: 0, dur: sh.kind === 'arrow' ? 0.3 : 0.18 });
    }
  });
  socket.on('banner', (b) => {
    if (G.cinematic) return;
    if (b.kind === 'storm') return UI.dayBanner('⛈️ STORM!', 'Lightning and freezing rain are coming. Everyone into the tents ⛺!', 'danger');
    if (b.kind === 'rescue') return UI.dayBanner('🚤 RESCUE!', `You survived ${GAME_DAYS} days! Take the speedboat to the water!`, 'day');
    if (b.kind === 'bossdead') return UI.dayBanner('🏆 VICTORY!', 'The Nightmare King has been defeated!', 'day');
    if (b.kind === 'disaster') { const D = DISASTERS[b.type]; shake = Math.max(shake, 0.6); return UI.dayBanner(`${D.icon} ${D.name}!`, D.tip, 'danger'); }
    if (b.kind === 'day') {
      const sub = b.today ? `${DISASTERS[b.today].icon} ${DISASTERS[b.today].name} TODAY${b.today === 'tsunami' ? ' from the ' + b.dir : ''}!`
        : b.tomorrow ? `⚠️ Tomorrow: ${DISASTERS[b.tomorrow].icon} ${DISASTERS[b.tomorrow].name}${b.tomorrow === 'tsunami' ? ' from the ' + b.dir : ''}!`
        : b.day === GAME_DAYS - 2 ? '👹 Something terrible wakes up on night 10...' : 'Gather, build, and get ready.';
      return UI.dayBanner(b.rescued ? `DAY ${b.day}` : b.daysLeft === 1 ? 'LAST DAY!' : `${b.daysLeft} DAYS LEFT`, sub, b.today || b.tomorrow ? 'danger' : 'day');
    }
    if (b.monster === 'boss') return UI.dayBanner('👹 NIGHT 10', 'THE NIGHTMARE KING IS COMING...', 'danger');
    const M = MONSTERS[b.monster];
    UI.dayBanner(`NIGHT ${b.day}`, M ? `${M.icon} Tonight: ${M.name.toUpperCase()}S!` : '🌙 Stay close to your shelter', 'night');
  });
  socket.on('node', (n) => world.setNodeAlive(n.id, n.alive, n.shake));
  socket.on('block', (b) => {
    if (b.removed) {
      const old = world.blocks.get(b.key);
      world.removeBlock(b.key);
      if (b.cause && b.cause !== 'fall' && b.x != null) {
        const color = { wood_block: '#a0703c', stone_block: '#9a9a96', iron_block: '#c9d1d9' }[b.type] || '#888';
        world.particles.burst(b.x, b.y, b.z, color, 26, 7, 1.0);
        if (dist(b.x, b.z) < 40) shake = Math.max(shake, 0.25);
      }
      void old;
    } else {
      world.setBlock(b);
      if (b.hit) world.particles.burst(cellCenter(b.i), world.blockY(b) + 1.5, cellCenter(b.j), G.clock?.wave ? '#a5d8ff' : '#ddd', G.clock?.wave ? 18 : 5, G.clock?.wave ? 6 : 3, 0.6);
    }
  });
  socket.on('placed', (p) => { if (p.removed) { const o = G.placed.get(p.id); if (o) { scene.remove(o.model); G.placed.delete(p.id); } } else addPlaced(p); });
  socket.on('pickup', (p) => { if (p.removed) { const o = G.pickups.get(p.id); if (o) { scene.remove(o.model); G.pickups.delete(p.id); } } else addPickup(p); });
  socket.on('chest', (c) => { if (c.removed) { const o = G.chests.get(c.id); if (o) { scene.remove(o.model); G.chests.delete(c.id); } } else addChest(c); });
  socket.on('fx', (f) => {
    const P = world.particles;
    if (f.type === 'chip') P.burst(f.x, f.y, f.z, /bush/.test(f.node) ? '#4caf50' : /tree|palm/.test(f.node) ? '#8b5a2b' : '#777', 6, 4, 0.5);
    else if (f.type === 'hit') { P.burst(f.x, f.y, f.z, '#ffffff', 8, 4, 0.4); floatText(`-${f.dmg}`, f.x, f.y + 1, f.z, '#ffd43b'); }
    else if (f.type === 'poof') P.burst(f.x, f.y, f.z, '#e9ecef', f.big ? 60 : 24, f.big ? 9 : 5, 1.1);
    else if (f.type === 'sparkle') P.burst(f.x, f.y, f.z, '#ffe066', f.big ? 40 : 18, 4, 1.2, 1.4);
    else if (f.type === 'splash') P.burst(f.x, f.y + 0.5, f.z, '#74c0fc', 18, 4, 0.8, 1.3);
  });
  socket.on('player_join', (p) => { if (p.id !== G.you && !G.players.has(p.id)) addPlayer(p); });
  socket.on('player_leave', (p) => removePlayer(p.id));
  socket.on('player_look', (p) => {
    const o = G.players.get(p.id); if (!o) return;
    scene.remove(o.model); o.look = p.look; o.model = makeCharacter(p.look); o.model.add(nameTag(o.name)); o.held = null; scene.add(o.model);
  });
  socket.on('hurt', (h) => { const v = $('#vignette'); v.classList.add('hit'); setTimeout(() => v.classList.remove('hit'), 180); shake = Math.max(shake, 0.15); });
  socket.on('down', (d) => { UI.bigMsg('💫 You ' + d.why.replace(/^was /, 'were ') + '!', 4500, '#ffd8a8'); });
  socket.on('teleport', (p) => { L.x = p.x; L.y = p.y; L.z = p.z; L.vy = 0; UI.bigMsg('🏕️ You woke up at camp', 2000); });
  socket.on('bite', () => { UI.bigMsg('❗ BITE! CLICK! ❗', 1500, '#ffd43b'); const f = facing(); world.particles.burst(L.x + f.x * 4, 0.3, L.z + f.z * 4, '#a5d8ff', 20, 4, 0.8, 1.5); });
  socket.on('wave_result', (r) => r.ok ? UI.bigMsg(`🎉 You survived the ${DISASTERS[r.type]?.name || 'disaster'}! 🎉`, 4000, '#8ce99a') : UI.bigMsg('😵 Everyone got knocked out! Rebuild!', 4000, '#ffa8a8'));
  socket.on('victory', (v) => {
    UI.overlay(`<h1>🏆 YOU ESCAPED! 🚤</h1><p>You survived <b>${GAME_DAYS} days</b> and <b>${v.waves} disasters</b>, and escaped the island on day <b>${v.day}</b>!</p>
      <p>🗿 Passengers saved: <b>${v.revived}</b> · 🧱 Walls built: <b>${v.blocks}</b> · 🛡️ Tsunamis you sheltered from: <b>${v.survived}</b></p><p>VICTORY! Thanks for playing Tidal Island!</p>`,
      [{ label: '🏝️ Keep exploring the island' }, { label: '🏠 Main menu', fn: () => { location.href = '/'; } }]);
  });
}

function onSnap(s) {
  G.clock = s.c;
  const seen = new Set();
  for (const a of s.p) {
    const [id, x, y, z, ry, anim, hp, sel, down, cooking, fishing, driving] = a;
    if (id === G.you) { G.meDown = !!down; G.meSel = sel; continue; }
    let p = G.players.get(id);
    if (!p) continue;
    Object.assign(p, { tx: x, ty: y, tz: z, tr: ry, anim, hp, sel, down: !!down, cooking, fishing, driving: !!driving });
  }
  for (const a of s.m) {
    const [id, type, x, y, z, ry, hp, maxHp, atk, boss, size] = a;
    seen.add(id);
    let m = G.monsters.get(id) || addMonster(id, type, !!boss);
    if (m.new) { m.x = x; m.y = y; m.z = z; m.new = false; }
    Object.assign(m, { tx: x, ty: y, tz: z, tr: ry, hp, maxHp, atk });
    if (size && m.size !== size) { m.size = size; m.model.scale.setScalar(size); }
  }
  for (const [id, m] of G.monsters) if (!seen.has(id)) { scene.remove(m.model); G.monsters.delete(id); }
  for (const a of s.n) {
    const [id, x, z, ry, state, role, hp, carrying, busy, maxHp] = a;
    updateNpc(id, { x, z, ry, state, role, hp, carrying, busy, maxHp });
  }
  UI.renderClock(s.c);
  const up = JSON.stringify(s.c.upgrades); if (up !== G.lastUp) { G.lastUp = up; if (G.panel === 'upgrades') UI.refreshPanel(); }
  world.seaLevel = s.c.dir && !s.c.wave ? -1.8 : 0;
}

// ------------------------------------------------------------ input
const mouse = { x: 0, y: 0, rdown: false, rx: 0, ry: 0, moved: 0, ldown: false };
function bindInput() {
  const cv = $('#c');
  addEventListener('keydown', (e) => {
    if (document.activeElement === $('#chatIn')) {
      if (e.key === 'Enter') { const t = $('#chatIn').value.trim(); if (t) G.send('chat', { text: t }); $('#chatIn').value = ''; $('#chatBox').hidden = true; $('#chatIn').blur(); }
      if (e.key === 'Escape') { $('#chatBox').hidden = true; $('#chatIn').blur(); }
      return;
    }
    if (document.activeElement?.tagName === 'INPUT') return;
    const k = e.key.toLowerCase();
    keys.add(k);
    if (k === 'enter') { $('#chatBox').hidden = false; setTimeout(() => $('#chatIn').focus(), 10); e.preventDefault(); }
    else if (k === 'e') interact('primary');
    else if (k === 'r') interact('alt');
    else if (k === 't') interact('archer');
    else if (k === 'c') UI.togglePanel('craft');
    else if (k === 'i' || k === 'tab') { UI.togglePanel('bag'); e.preventDefault(); }
    else if (k === 'h') UI.togglePanel('help');
    else if (k === 'u') UI.togglePanel('upgrades');
    else if (k === 'b') G.toggleBuild();
    else if (k === 'x' && G.buildMode) demolish();
    else if (k === 'escape') { if (G.buildMode) G.toggleBuild(); UI.closePanel(); UI.hideOverlay(); }
    else if (k === 'f') useSelected();
    else if (k === '=' || k === '+') zoom(0.8);
    else if (k === '-' || k === '_') zoom(1.25);
    else if (/^[0-9]$/.test(k)) {
      const n = k === '0' ? 9 : +k - 1;
      if (G.buildMode) { const b = Object.keys(BUILDABLES)[n]; if (b) UI.pickBuild(b); }
      else { const items = UI.hotbarItems(G.me); if (items[n]) G.select(items[n]); }
    }
    if (k === ' ') e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('mousedown', (e) => {
    if (e.button === 2) { mouse.rdown = true; mouse.moved = 0; mouse.rx = e.clientX; mouse.ry = e.clientY; }
    if (e.button === 0) { mouse.ldown = true; primaryAction(); }
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 2) { if (mouse.rdown && mouse.moved < 6 && G.buildMode) demolish(); mouse.rdown = false; }
    if (e.button === 0) mouse.ldown = false;
  });
  addEventListener('mousemove', (e) => {
    mouse.x = e.clientX; mouse.y = e.clientY;
    if (mouse.rdown) {
      const dx = e.clientX - mouse.rx, dy = e.clientY - mouse.ry;
      mouse.moved += Math.abs(dx) + Math.abs(dy);
      G.cam.yaw -= dx * 0.006; G.cam.pitch = Math.max(0.05, Math.min(1.35, G.cam.pitch + dy * 0.005));
      mouse.rx = e.clientX; mouse.ry = e.clientY;
    }
  });
  cv.addEventListener('wheel', (e) => { zoom(e.deltaY > 0 ? 1.1 : 0.9); e.preventDefault(); }, { passive: false });
  $('#zoomIn').onclick = (e) => { e.stopPropagation(); zoom(0.75); };
  $('#zoomOut').onclick = (e) => { e.stopPropagation(); zoom(1.33); };
  for (const id of ['#zoomBtns']) for (const ev of ['mousedown', 'pointerdown', 'touchstart']) $(id).addEventListener(ev, e => e.stopPropagation(), { passive: true });
  if (isTouch) bindTouch();
}

const touchState = { stickId: null, sx: 0, sy: 0, ix: 0, iy: 0, camId: null, cx: 0, cy: 0, pinch: null };
function bindTouch() {
  const stick = $('#stick'), knob = stick.querySelector('i');
  stick.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; touchState.stickId = t.identifier; const r = stick.getBoundingClientRect(); touchState.sx = r.left + r.width / 2; touchState.sy = r.top + r.height / 2; e.preventDefault(); }, { passive: false });
  addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (t.identifier === touchState.stickId) {
        let dx = t.clientX - touchState.sx, dy = t.clientY - touchState.sy; const d = Math.hypot(dx, dy), m = 55;
        if (d > m) { dx *= m / d; dy *= m / d; }
        touchState.ix = dx / m; touchState.iy = dy / m;
        knob.style.transform = `translate(${dx}px,${dy}px)`;
      } else if (t.identifier === touchState.camId) {
        G.cam.yaw -= (t.clientX - touchState.cx) * 0.008; G.cam.pitch = Math.max(0.05, Math.min(1.35, G.cam.pitch + (t.clientY - touchState.cy) * 0.006));
        touchState.cx = t.clientX; touchState.cy = t.clientY;
      }
    }
  }, { passive: true });
  const end = (e) => { for (const t of e.changedTouches) { if (t.identifier === touchState.stickId) { touchState.stickId = null; touchState.ix = touchState.iy = 0; knob.style.transform = ''; } if (t.identifier === touchState.camId) touchState.camId = null; } };
  addEventListener('touchend', end); addEventListener('touchcancel', end);
  $('#c').addEventListener('touchstart', (e) => {
    const t = e.changedTouches[0];
    if (e.targetTouches.length >= 2) { const [a, b] = e.targetTouches; touchState.pinch = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); touchState.camId = null; return; }
    if (touchState.camId == null) { touchState.camId = t.identifier; touchState.cx = t.clientX; touchState.cy = t.clientY; }
  }, { passive: true });
  $('#c').addEventListener('touchmove', (e) => {
    if (e.targetTouches.length >= 2 && touchState.pinch) {
      const [a, b] = e.targetTouches; const d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      zoom(touchState.pinch / d); touchState.pinch = d;
    }
  }, { passive: true });
  $('#c').addEventListener('touchend', (e) => { if (e.targetTouches.length < 2) touchState.pinch = null; }, { passive: true });
  let holdT = 0;
  $('#tAct').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); mouse.ldown = true; primaryAction(); holdT = setTimeout(() => { if (G.buildMode) demolish(); }, 650); }, { passive: false });
  $('#tAct').addEventListener('touchend', () => { mouse.ldown = false; clearTimeout(holdT); });
  $('#tJump').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); keys.add(' '); setTimeout(() => keys.delete(' '), 150); }, { passive: false });
  $('#tUse').addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); interact('primary'); }, { passive: false });
}

function zoom(f) { G.cam.dist = Math.max(2.5, Math.min(45, G.cam.dist * f)); }
G.select = (item) => { G.send('select', { item }); if (G.me) { G.me.selected = item; UI.renderHotbar(G.me); } };
G.toggleBuild = () => {
  G.buildMode = !G.buildMode;
  G.buildPicking = G.buildMode; // open the menu first, it shrinks once you pick
  UI.renderBuildBar();
  ghost.visible = false;
  if (!isTouch) $('#crosshair').style.display = 'none';
  document.querySelectorAll('#sideBtns button').forEach(b => b.classList.toggle('on', b.dataset.panel === 'build' && G.buildMode || b.dataset.panel === G.panel));
  if (G.buildMode) UI.closePanel(), G.updateGhostModel();
};

// ------------------------------------------------------------ targeting
function facing() { return { x: -Math.sin(G.cam.yaw), z: -Math.cos(G.cam.yaw) }; }
function dist(x, z) { return Math.hypot(x - L.x, z - L.z); }
function findTarget() {
  const f = facing();
  const fx = Math.sin(L.ry), fz = Math.cos(L.ry);
  let best = null, bs = Infinity;
  const consider = (kind, obj, x, z, reach, extra = {}) => {
    const d = dist(x, z);
    if (d > reach) return;
    const dx = (x - L.x) / (d || 1), dz = (z - L.z) / (d || 1);
    const look = Math.max(dx * f.x + dz * f.z, dx * fx + dz * fz);
    const score = d + (1 - look) * 2.2 + (extra.bias || 0);
    if (score < bs) { bs = score; best = { kind, obj, x, z, d, ...extra }; }
  };
  for (const n of world.nodes.values()) {
    if (!n.alive || Math.abs(n.x - L.x) > 6 || Math.abs(n.z - L.z) > 6) continue;
    consider('node', n, n.x, n.z, n.type === 'big_tree' || n.type === 'pine' ? 3.6 : n.type === 'boulder' ? 3.4 : 2.9);
  }
  for (const m of G.monsters.values()) {
    if (m.type === 'dragon' && m.y - L.y > 5) continue;
    consider('monster', m, m.x, m.z, m.type === 'serpent' ? (m.boss ? 9 : 6.5) : m.type === 'dragon' ? 5 : 3.6, { bias: -1.5 });
  }
  for (const c of G.chests.values()) consider('chest', c, c.data.x, c.data.z, 3.4, { bias: -0.5 });
  for (const n of G.npcs.values()) consider('npc', n, n.x, n.z, n.state === 'castaway' ? 4.2 : 3.4, { bias: n.state === 'castaway' ? -1.2 : 0.3 });
  for (const p of G.placed.values()) if (p.data.type !== 'torch') consider(p.data.type, p, p.data.x, p.data.z, 3.6, { bias: 0.4 });
  consider('stash', null, G.base.x, G.base.z, 4.2, { bias: 0.2 });
  return best;
}
function nearWater() {
  for (let a = 0; a < 12; a++) {
    const ang = a / 12 * Math.PI * 2;
    for (const r of [1.5, 3, 4.5]) if (terrainHeight(L.x + Math.cos(ang) * r, L.z + Math.sin(ang) * r, G.seed) < -0.15) return true;
  }
  return false;
}
function nearRiver() {
  for (const r of [0, 1.5, 3]) for (let a = 0; a < 8; a++) { const ang = a / 8 * Math.PI * 2; if (isRiver(L.x + Math.cos(ang) * r, L.z + Math.sin(ang) * r, G.seed)) return true; }
  return false;
}
function nearCampfire() { for (const p of G.placed.values()) if (p.data.type === 'campfire' && dist(p.data.x, p.data.z) < 4.5) return p; return null; }

function primaryAction() {
  if (!G.me || G.meDown) return;
  if (G.buildMode) return placeBuild();
  const sel = G.me.selected;
  const def = ITEMS[sel];
  const t = G.target;
  if (sel === 'fishing_rod' && (G.me.fishing || nearWater() || nearRiver()) && !(t && t.kind === 'monster')) { G.send('interact', { kind: 'fish' }); L.swing = 1; return; }
  if (def && def.kind === 'small') return useSelected();
  if (sel === 'speedboat') return G.send('use', {});
  if (sel === 'hammer') { L.swing = 1; const key = aimedBlock(); if (key) G.send('interact', { kind: 'repair', key }); else UI.log('Aim at one of your walls to repair it 🔨', 'warn'); return; }
  L.swing = 1;
  if (t && (t.kind === 'node' || t.kind === 'monster')) {
    L.ry = Math.atan2(t.x - L.x, t.z - L.z);
    G.send('hit', { kind: t.kind, id: t.obj.id });
  } else if (t && t.kind === 'chest') G.send('interact', { kind: 'chest', id: t.obj.data.id });
}
// which wall is under the mouse / crosshair (for the repair hammer)
function aimedBlock() {
  const ndc = isTouch ? new THREE.Vector2(0, 0) : new THREE.Vector2(mouse.x / innerWidth * 2 - 1, -(mouse.y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const h = ray.intersectObjects(world.blockMeshList(), false)[0];
  if (!h) return null;
  const key = h.object.userData.keys[h.instanceId];
  const b = world.blocks.get(key);
  return b && b.type !== 'bedrock' && dist(cellCenter(b.i), cellCenter(b.j)) < 7.5 ? key : null;
}
function useSelected() {
  const sel = G.me?.selected; const def = ITEMS[sel];
  if (!def) return;
  if (def.cooksTo && nearCampfire()) return G.send('interact', { kind: 'cook', item: sel });
  G.send('use', {});
}
function interact(which) {
  if (!G.me || G.meDown) return;
  if (G.me.driving) return G.send('interact', { kind: 'park' });
  const t = G.target;
  if (t) {
    if (t.kind === 'chest') return G.send('interact', { kind: 'chest', id: t.obj.data.id });
    if (t.kind === 'npc') {
      const role = which === 'archer' ? 'archer' : which === 'alt' ? 'soldier' : 'worker';
      if (t.obj.state === 'castaway') return G.send('interact', { kind: 'recruit', id: t.obj.id, role });
      if (t.obj.state === 'stone') return G.send('interact', { kind: 'revive', id: t.obj.id, role });
      return G.send('interact', { kind: 'role', id: t.obj.id });
    }
    if (t.kind === 'stash' || t.kind === 'crate') return UI.openPanel('stash');
    if (t.kind === 'car') return G.send('interact', { kind: 'drive', id: t.obj.data.id });
    if (BUILDABLES[t.kind]?.defense) return UI.openPanel('upgrades');
    if (t.kind === 'campfire' && Object.keys(G.me.inv).some(k => ITEMS[k]?.cooksTo)) return G.send('interact', { kind: 'cook', item: G.me.selected });
    if (t.kind === 'campfire' && (t.obj.data.field ?? FIELD_HP) < FIELD_HP) return G.send('interact', { kind: 'feed_fire' });
  }
  if (nearRiver()) {
    if (G.me.inv.bottle_empty) return G.send('interact', { kind: 'fill' });
    return G.send('interact', { kind: 'drink' });
  }
  if (nearWater()) {
    if (G.me.tools.includes('speedboat') && !G.me.escaped) return G.send('interact', { kind: 'escape' });
    if (G.me.inv.bottle_empty) return G.send('interact', { kind: 'fill' });
    if (G.me.tools.includes('fishing_rod')) { G.select('fishing_rod'); return G.send('interact', { kind: 'fish' }); }
  }
  if (t && t.kind === 'node') { L.swing = 1; G.send('hit', { kind: 'node', id: t.obj.id }); }
}

function updatePrompt() {
  if (G.me?.driving) { const pr = $('#prompt'); const h = `🚙 Driving! Ram into monsters · ${isTouch ? 'Tap <kbd>E</kbd>' : '<kbd>E</kbd>'} to get out`; if (pr.dataset.h !== h) { pr.dataset.h = h; pr.innerHTML = h; pr.style.display = 'block'; } $('#target').style.display = 'none'; G.target = null; return; }
  const t = G.target = G.buildMode ? null : findTarget();
  const pr = $('#prompt'), tg = $('#target');
  let html = '', tgt = '';
  const sel = G.me?.selected;
  if (t) {
    if (t.kind === 'node') {
      const def = NODE_TYPES[t.obj.type];
      const tool = def.tool === 'chop' ? '🪓' : def.tool === 'mine' ? '⛏️' : '✋';
      tgt = `${tool} ${def.name}`;
      const ok = def.tool === 'any' || (def.tool === 'chop' && sel === 'axe') || (def.tool === 'mine' && sel === 'pickaxe');
      html = ok ? `${isTouch ? 'Tap 👊' : '<kbd>Click</kbd>'} to ${def.tool === 'any' ? 'pick' : def.tool === 'chop' ? 'chop' : 'mine'} ${def.name}`
        : `Select your ${def.tool === 'chop' ? '🪓 Axe' : '⛏️ Pickaxe'} to ${def.tool === 'chop' ? 'chop' : 'mine'} this`;
    } else if (t.kind === 'monster') { tgt = `⚔️ ${MONSTERS[t.obj.type].name}${t.obj.boss ? ' KING' : ''}`; html = `${isTouch ? 'Tap 👊' : '<kbd>Click</kbd>'} to attack!`; }
    else if (t.kind === 'chest') html = `<kbd>E</kbd> Open ${t.obj.data.washed ? 'washed-up crate' : 'treasure chest'}`;
    else if (t.kind === 'npc') {
      if (t.obj.state === 'castaway' || t.obj.state === 'stone') {
        const verb = t.obj.state === 'castaway' ? 'Hire' : 'Wake up';
        const btn = (id, key, role, cls) => { const ok = UI.canAfford(ROLE_COST[role]); return `<button class="btn ${cls}" id="${id}" ${ok ? '' : 'disabled'}>${isTouch ? '' : `<kbd>${key}</kbd>`} ${ROLE_LABEL[role]}<br><small>${UI.costText(ROLE_COST[role])}</small></button>`; };
        html = (t.obj.state === 'castaway' ? `🏝️ <b>${t.obj.name}</b>: "Please, let me help you survive!"` : '🗿 Stone passenger') + ` · ${verb} as:<br>`
          + btn('rvW', 'E', 'worker', '') + btn('rvS', 'R', 'soldier', 'alt') + btn('rvA', 'T', 'archer', 'arch');
      } else {
        const next = { worker: 'soldier', soldier: 'archer', archer: 'worker' }[t.obj.role] || 'soldier';
        html = `${ROLE_LABEL[t.obj.role] || ROLE_LABEL.worker} · <kbd>E</kbd> switch to ${ROLE_LABEL[next]}`;
      }
    } else if (t.kind === 'stash' || t.kind === 'crate') html = '<kbd>E</kbd> Open the 📦 Team Stash';
    else if (t.kind === 'car') html = t.obj.data.driver ? '🚙 Someone is driving this car' : '<kbd>E</kbd> Drive the 🚙 Monster Car (ram monsters!)';
    else if (BUILDABLES[t.kind]?.defense) html = `${BUILDABLES[t.kind].icon} ${BUILDABLES[t.kind].name} · level ${G.clock?.upgrades?.[t.kind] || 1} · ${Math.round(t.obj.data.hp)} health · <kbd>E</kbd> Upgrade`;
    else if (t.kind === 'campfire') {
      const fld = t.obj.data.field ?? FIELD_HP;
      html = Object.keys(G.me?.inv || {}).some(k => ITEMS[k]?.cooksTo) ? '<kbd>E</kbd> Cook food / boil water 🔥' : fld < FIELD_HP ? `🛡️ Force field ${fld}/${FIELD_HP} · <kbd>E</kbd> Feed the fire 2 kg wood (+30)` : `🔥 Campfire · 🛡️ Force field ${fld}/${FIELD_HP} keeps monsters out`;
    }
  } else if (G.me && !G.buildMode && nearRiver()) {
    html = G.me.inv.bottle_empty ? '<kbd>E</kbd> Fill bottle with fresh stream water 💧' : '<kbd>E</kbd> Drink from the stream 💧';
    if (G.me.tools.includes('fishing_rod') && sel === 'fishing_rod') html += ` · ${isTouch ? 'Tap 👊' : '<kbd>Click</kbd>'} to fish 🎣`;
  } else if (G.me && nearWater() && !G.buildMode) {
    if (G.me.tools.includes('speedboat') && !G.me.escaped) html = '<kbd>E</kbd> 🚤 Escape the island!';
    else if (G.me.inv.bottle_empty) html = '<kbd>E</kbd> Fill bottle with ocean water 🌊';
    else if (G.me.tools.includes('fishing_rod')) html = sel === 'fishing_rod' ? `${isTouch ? 'Tap 👊' : '<kbd>Click</kbd>'} to cast your line 🎣` : '<kbd>E</kbd> Go fishing 🎣';
  }
  if (!html && sel === 'hammer' && !G.buildMode) {
    const key = aimedBlock(), b = key && world.blocks.get(key);
    if (b) { const max = BUILDABLES[b.type].hp; html = b.hp < max ? `🔨 ${isTouch ? 'Tap 👊' : '<kbd>Click</kbd>'} to repair ${BUILDABLES[b.type].name} (${Math.round(b.hp)}/${max})` : `🔨 ${BUILDABLES[b.type].name} is at full health`; }
    else html = `🔨 Aim at a wall to repair it`;
  }
  if (isTouch) html = html.replace(/<kbd>(E|R|T|Click)<\/kbd>/g, (m, k) => k === 'E' ? '<kbd>E</kbd>' : '');
  if (pr.dataset.h !== html) {
    pr.dataset.h = html; pr.innerHTML = html; pr.style.display = html ? 'block' : 'none';
    const w = $('#rvW'), s = $('#rvS');
    if (w) w.onclick = (e) => { e.stopPropagation(); interact('primary'); };
    if (s) s.onclick = (e) => { e.stopPropagation(); interact('alt'); };
    const ar = $('#rvA'); if (ar) ar.onclick = (e) => { e.stopPropagation(); interact('archer'); };
  }
  tg.style.display = tgt ? 'block' : 'none'; tg.textContent = tgt;
}

// ------------------------------------------------------------ building
let ghost, ghostOk = false, ghostTarget = null;
const ray = new THREE.Raycaster();
function setupGhost() {
  ghost = new THREE.Mesh(box(CELL * 1.01, CELL * 1.01, CELL * 1.01), new THREE.MeshBasicMaterial({ color: '#69db7c', transparent: true, opacity: 0.45, depthWrite: false }));
  ghost.visible = false; scene.add(ghost);
  G.updateGhostModel = () => {
    const b = BUILDABLES[G.buildType];
    ghost.scale.set(1, 1, 1);
    if (!b.block) ghost.scale.set(G.buildType === 'tent' ? 2.4 : 0.6, G.buildType === 'torch' ? 1 : G.buildType === 'tent' ? 1.3 : 0.5, G.buildType === 'tent' ? 2.2 : 0.6);
  };
}
function updateGhost() {
  if (!G.buildMode || G.buildPicking) { ghost.visible = false; ghostTarget = null; return; }
  const ndc = isTouch ? new THREE.Vector2(0, 0) : new THREE.Vector2(mouse.x / innerWidth * 2 - 1, -(mouse.y / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hits = ray.intersectObjects(world.blockMeshList(), false).filter(h => h.distance < 60);
  // march along the ray to find the ground
  let groundHit = null;
  const o = ray.ray.origin, d = ray.ray.direction;
  for (let t = 0.5; t < 60; t += 0.4) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    if (y < Math.max(terrainHeight(x, z, G.seed), -0.6)) { groundHit = { t, point: new THREE.Vector3(x, y, z) }; break; }
  }
  const def = BUILDABLES[G.buildType];
  let i, j, l, point = null;
  const bh = hits[0];
  if (bh && (!groundHit || bh.distance < groundHit.t)) {
    const key = bh.object.userData.keys[bh.instanceId];
    const b = world.blocks.get(key);
    ghostTarget = b && b.type !== 'bedrock' ? key : null;
    const n = bh.face.normal;
    if (!b) return;
    if (n.y > 0.5) { i = b.i; j = b.j; l = b.l + 1; }
    else if (n.y < -0.5) { i = b.i; j = b.j; l = b.l - 1; }
    else { i = b.i + Math.round(n.x); j = b.j + Math.round(n.z); l = b.l; while (l > 0 && !world.blocks.has(cellKey(i, j, l - 1))) l--; }
    point = new THREE.Vector3(cellCenter(i), world.blockY({ i, j, l }) + (def.block ? 0 : 0), cellCenter(j));
    if (!def.block) point.y = world.blockY({ i: b.i, j: b.j, l: b.l + 1 });
  } else if (groundHit) {
    ghostTarget = null;
    point = groundHit.point;
    i = toCell(point.x); j = toCell(point.z); l = 0;
    while (world.blocks.has(cellKey(i, j, l)) && l < 8) l++;
  } else { ghost.visible = false; return; }
  if (def.block) {
    ghost.position.set(cellCenter(i), world.blockY({ i, j, l }) + CELL / 2, cellCenter(j));
    G.ghostCell = { i, j, l };
    ghostOk = l >= 0 && !world.blocks.has(cellKey(i, j, l)) && dist(cellCenter(i), cellCenter(j)) < 9.5 && UI.canAfford(def.cost) && !(Math.abs(cellCenter(i) - L.x) < 1.3 && Math.abs(cellCenter(j) - L.z) < 1.3 && world.blockY({ i, j, l }) < L.y + 1.8 && world.blockY({ i, j, l }) + CELL > L.y);
  } else {
    ghost.position.set(point.x, point.y + 0.5, point.z);
    G.ghostPoint = { x: point.x, z: point.z };
    ghostOk = dist(point.x, point.z) < 9.5 && UI.canAfford(def.cost) && terrainHeight(point.x, point.z, G.seed) > 0;
  }
  ghost.material.color.set(ghostOk ? '#69db7c' : '#ff6b6b');
  ghost.visible = true;
}
function placeBuild() {
  if (G.buildPicking) return;
  const def = BUILDABLES[G.buildType];
  if (!ghost.visible) return;
  if (!ghostOk) {
    if (!UI.canAfford(def.cost)) UI.log(`Not enough materials for a ${def.name}. Stand near the 📦 stash to use stored materials.`, 'warn');
    return;
  }
  L.swing = 1;
  if (def.block) G.send('build', { type: G.buildType, ...G.ghostCell });
  else G.send('build', { type: G.buildType, ...G.ghostPoint });
}
function demolish() {
  if (ghostTarget) { G.send('demolish', { key: ghostTarget }); return; }
  // remove placed things near the ghost
  if (!ghost.visible) return;
  let best = null, bd = 2.5;
  for (const p of G.placed.values()) { const d = Math.hypot(p.data.x - ghost.position.x, p.data.z - ghost.position.z); if (d < bd) { bd = d; best = p; } }
  if (best) G.send('demolish', { id: best.data.id });
}

// ------------------------------------------------------------ local player movement
function updateLocal(dt) {
  if (G.meDown) { L.moving = false; return; }
  let ix = 0, iz = 0;
  if (keys.has('w') || keys.has('arrowup')) iz += 1;
  if (keys.has('s') || keys.has('arrowdown')) iz -= 1;
  if (keys.has('a') || keys.has('arrowleft')) ix -= 1;
  if (keys.has('d') || keys.has('arrowright')) ix += 1;
  if (touchState.stickId != null) { ix = touchState.ix; iz = -touchState.iy; }
  const focusOn = document.activeElement === $('#chatIn');
  if (focusOn) ix = iz = 0;
  const f = facing();
  const rx = -f.z, rz = f.x; // right vector
  let mx = f.x * iz + rx * ix, mz = f.z * iz + rz * ix;
  const ml = Math.hypot(mx, mz);
  L.moving = ml > 0.1;
  const inWater = terrainHeight(L.x, L.z, G.seed) < -0.7 || isRiver(L.x, L.z, G.seed);
  L.sprint = keys.has('shift');
  const driving = !!G.me?.driving;
  const speed = driving ? (inWater ? 5 : L.sprint ? 22 : 16) * Math.min(1, ml) : (inWater ? 3.6 : L.sprint ? 9 : 6) * Math.min(1, ml) * (G.me?.tools.includes('shoes') ? 1.25 : 1);
  if (L.moving) {
    mx /= ml; mz /= ml;
    const want = Math.atan2(mx, mz);
    let dr = want - L.ry; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2;
    L.ry += dr * Math.min(1, dt * (driving ? 5 : 12));
    const nx = L.x + mx * speed * dt, nz = L.z + mz * speed * dt;
    if (!blocked(nx, L.z)) L.x = nx;
    if (!blocked(L.x, nz)) L.z = nz;
    const r = Math.hypot(L.x, L.z); if (r > ISLAND_LIMIT - 3) { L.x *= (ISLAND_LIMIT - 3) / r; L.z *= (ISLAND_LIMIT - 3) / r; }
  }
  // gravity + jumping
  const ground = world.standHeight(L.x, L.z, L.y);
  if ((keys.has(' ')) && L.onGround && !focusOn && !G.me?.driving) { L.vy = inWater ? 6 : 10.6; L.onGround = false; }
  L.vy -= 28 * dt;
  L.y += L.vy * dt;
  if (L.y <= ground) { L.y = ground; L.vy = 0; L.onGround = true; } else if (L.y - ground > 0.05) L.onGround = false;
  // head bump
  if (L.vy > 0 && world.collides(L.x, L.z, L.y + 0.3, 0.3, 1.7)) L.vy = 0;
  L.swing = Math.max(0, L.swing - dt * 3.2);
}
function blocked(x, z) {
  if (world.collides(x, z, L.y, G.me?.driving ? 1.0 : 0.35)) return true;
  // tree trunks + boulders
  for (const n of world.nodes.values()) {
    if (!n.alive || Math.abs(n.x - x) > 2 || Math.abs(n.z - z) > 2) continue;
    const r = n.type === 'pine' ? 0.6 : n.type === 'big_tree' ? 0.9 : n.type === 'boulder' ? 1.4 : n.type.includes('ore') ? 1.0 : n.type === 'small_tree' || n.type === 'palm' ? 0.5 : 0;
    if (r && Math.hypot(n.x - x, n.z - z) < r + 0.3 && Math.hypot(n.x - L.x, n.z - L.z) >= r + 0.29) return true;
  }
  return false;
}

// ------------------------------------------------------------ main loop
let elapsed = 0, mapT = 0, lastNear = 0, cullT = 0;
function frame() {
  requestAnimationFrame(frame);
  const tnow = performance.now(); const rawDt = (tnow - lastFrame) / 1000; const dt = Math.min(0.05, rawDt); lastFrame = tnow;
  governQuality(rawDt);
  elapsed += dt;
  if (!G.cinematic) updateLocal(dt);
  // send position
  const now = performance.now();
  if (now - lastSent > 66) {
    const anim = (L.moving ? 1 : 0) | (L.swing > 0 ? 2 : 0) | (!L.onGround ? 4 : 0);
    const key = `${L.x.toFixed(2)},${L.y.toFixed(2)},${L.z.toFixed(2)},${L.ry.toFixed(2)},${anim}`;
    if (key !== lastSentPos) { G.send('move', { x: L.x, y: L.y, z: L.z, ry: L.ry, anim }); lastSentPos = key; }
    lastSent = now;
  }
  // my model
  if (!G.cinematic) {
  meModel.position.set(L.x, L.y, L.z);
  meModel.rotation.set(G.meDown ? -Math.PI / 2 : 0, L.ry, 0);
  if (G.meDown) meModel.position.y += 0.4;
  meHeldItem = setHeld(meModel, G.me?.selected, meHeldItem);
  rideCar(meModel, !!G.me?.driving);
  if (G.me?.driving) meModel.position.y += 0.55;
  animateCharacter(meModel, dt, { moving: L.moving, speed: L.sprint ? 1.4 : 1, swing: L.swing, jump: !L.onGround, arms: G.me?.selected === 'fishing_rod' ? 'hold' : null });
  }
  // remote players
  const k = Math.min(1, dt * 12);
  for (const p of G.players.values()) {
    p.x += (p.tx - p.x) * k; p.y += (p.ty - p.y) * k; p.z += (p.tz - p.z) * k;
    let dr = p.tr - p.ry; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2; p.ry += dr * k;
    p.model.position.set(p.x, p.y + (p.down ? 0.4 : 0), p.z); p.model.rotation.set(p.down ? -Math.PI / 2 : 0, p.ry, 0);
    p.held = setHeld(p.model, p.sel, p.held);
    rideCar(p.model, !!p.driving);
    if (p.driving) p.model.position.y += 0.55;
    if (p.anim & 2) p.swingT = 1; p.swingT = Math.max(0, (p.swingT || 0) - dt * 3.2);
    animateCharacter(p.model, dt, { moving: !!(p.anim & 1), swing: p.swingT, jump: !!(p.anim & 4) });
  }
  // monsters
  for (const m of G.monsters.values()) {
    const ox = m.x, oz = m.z;
    m.x += (m.tx - m.x) * k; m.y += (m.ty - m.y) * k; m.z += (m.tz - m.z) * k;
    let dr = m.tr - m.ry; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2; m.ry += dr * k;
    m.model.position.set(m.x, m.type === 'serpent' ? world.ocean.position.y - 0.4 : m.y, m.z); m.model.rotation.y = m.ry;
    const au = m.model.userData.aura; if (au) world.light({ x: m.x, y: m.y + au.dy, z: m.z, color: au.color, intensity: au.intensity, distance: au.distance, pri: -1e8 });
    animateMonster(m.model, dt, elapsed + m.id.length, Math.hypot(m.x - ox, m.z - oz) > 0.01, !!m.atk);
    m.bar.visible = m.hp < m.maxHp;
    if (m.bar.visible) { m.bar.set(m.hp / m.maxHp); m.bar.quaternion.copy(camera.quaternion).premultiply(m.model.quaternion.clone().invert()); }
  }
  // passengers
  for (const n of G.npcs.values()) {
    const ox = n.x, oz = n.z;
    n.x += (n.tx - n.x) * k; n.z += (n.tz - n.z) * k;
    let dr = n.tr - n.ry; while (dr > Math.PI) dr -= Math.PI * 2; while (dr < -Math.PI) dr += Math.PI * 2; n.ry += dr * k;
    const lying = n.state === 'stone';
    n.model.position.set(n.x, Math.max(terrainHeight(n.x, n.z, G.seed), -1) + (lying ? 0.3 : 0), n.z);
    n.model.rotation.set(lying ? -Math.PI / 2 : 0, n.ry, 0);
    if (n.bar) { n.bar.set(n.hp / (n.maxHp || 20)); n.bar.quaternion.copy(camera.quaternion).premultiply(n.model.quaternion.clone().invert()); }
    if (n.state !== 'stone') {
      if (n.busy) n.swingT = (n.swingT || 0) <= 0 ? 1 : n.swingT - dt * 2.5; else n.swingT = 0;
      animateCharacter(n.model, dt, { moving: Math.hypot(n.x - ox, n.z - oz) > 0.005, swing: Math.max(0, n.swingT) });
    }
  }
  // things far away (past the fog) aren't drawn at all
  cullT -= dt;
  if (cullT <= 0) {
    cullT = 0.25;
    const R = (world.quality?.far ?? 470) * 0.55 + 40, R2 = R * R, cx = camera.position.x, cz = camera.position.z;
    const near = (o) => { const dx = o.position.x - cx, dz = o.position.z - cz; return dx * dx + dz * dz < R2; };
    for (const n of G.npcs.values()) if (n.model) n.model.visible = near(n.model);
    for (const c of G.chests.values()) c.model.visible = near(c.model);
    for (const c of G.camps || []) c.visible = near(c);
    for (const p of G.pickups.values()) p.model.visible = near(p.model);
    for (const p of G.placed.values()) if (p.data.type !== 'car') p.model.visible = near(p.model);
  }
  // pickups bob
  for (const p of G.pickups.values()) { p.t += dt; p.model.position.y = p.data.y + Math.sin(p.t * 3) * 0.15; }
  // fire flicker + nearest lights only
  for (const p of G.placed.values()) {
    const fl = p.model.userData.flame;
    if (fl) {
      const fk = 0.85 + Math.sin(elapsed * 17 + p.data.x) * 0.12 + Math.random() * 0.06;
      fl.scale.setScalar(fk);
      const lt = p.model.userData.light;
      if (lt && dist(p.data.x, p.data.z) < 70) world.light({ x: p.data.x, y: p.data.y + lt.dy, z: p.data.z, color: lt.color, distance: lt.distance, intensity: (world.isNight ? 2.2 : 0.6) * (0.9 + (fk - 0.85) * 0.8) });
    }
  }
  for (const p of G.placed.values()) {
    const u = p.model.userData;
    if (u.hpBar) {
      const f = p.data.hp / u.maxHp; u.hpBar.visible = f < 1; if (u.hpBar.visible) { u.hpBar.set(f); u.hpBar.quaternion.copy(camera.quaternion); }
      let near = null, nd = 18 * 18;
      for (const m of G.monsters.values()) { const d2 = (m.x - p.data.x) ** 2 + (m.z - p.data.z) ** 2; if (d2 < nd) { nd = d2; near = m; } }
      if (near && u.head) u.head.rotation.y += (Math.atan2(near.x - p.data.x, near.z - p.data.z) - u.head.rotation.y) * Math.min(1, dt * 8);
      continue;
    }
    if (!u.dome) continue;
    const f = (p.data.field ?? FIELD_HP) / FIELD_HP, up = f > 0;
    u.hitT = Math.max(0, (u.hitT || 0) - dt);
    u.dome.visible = u.rim.visible = up;
    const pulse = 0.5 + Math.sin(elapsed * 2.2) * 0.5;
    u.dome.material.opacity = (world.isNight ? 0.2 : 0.09) + pulse * 0.04 + u.hitT * 0.8;
    u.dome.material.color.set(u.hitT > 0.06 ? '#e3fbff' : f > 0.5 ? '#7be3ff' : f > 0.25 ? '#ffd43b' : '#ff6b6b');
    u.dome.scale.setScalar(1 + u.hitT * 0.06);
    u.bar.visible = up && f < 1; if (u.bar.visible) { u.bar.set(f); u.bar.quaternion.copy(camera.quaternion); }
  }
  // floating numbers
  for (let i = floaters.length - 1; i >= 0; i--) {
    const f = floaters[i];
    if (f.shot) { f.t += dt; f.shot.position.lerpVectors(f.from, f.to, Math.min(1, f.t / f.dur)); if (f.t >= f.dur) { scene.remove(f.shot); floaters.splice(i, 1); } continue; } f.t += dt; f.s.position.y += dt * 1.5; f.s.material.opacity = 1 - f.t;
    if (f.t > 1) { scene.remove(f.s); floaters.splice(i, 1); }
  }
  // world
  const c = G.clock;
  if (c) {
    const frac = G.fracOverride != null ? G.fracOverride : (c.frac + 0) % 1;
    world.updateSky(frac, new THREE.Vector3(L.x, L.y, L.z), dt);
    world.camPos = camera.position;
    if (G.me?.tools.includes('lantern') && world.isNight) { world.playerLight.intensity = 4; world.playerLight.distance = 30; } else world.playerLight.distance = 14;
    world.updateWave(c.wave, dt, elapsed);
    world.updateTornado(c.tornado, dt, elapsed);
    if (c.quake) { shake = Math.max(shake, 0.35); if (Math.random() < dt * 6) world.particles.burst(L.x + (Math.random() - 0.5) * 30, L.y + 0.2, L.z + (Math.random() - 0.5) * 30, '#a08c6a', 8, 3, 0.8); }
    if (c.tornado && !G.cinematic && !G.meDown) {
      // the twister pulls you around if you get close
      const dx = L.x - c.tornado.x, dz = L.z - c.tornado.z, d = Math.hypot(dx, dz);
      if (d < 18) {
        const k = (1 - d / 18) * 9 * dt;
        L.x += (-dz / d) * k - dx / d * k * 0.35; L.z += (dx / d) * k - dz / d * k * 0.35;
        shake = Math.max(shake, 0.3 * (1 - d / 18));
      }
    }
    world.setStorm(c.storm ? (c.storm.phase === 'raging' ? 1 : 0.35) : 0, new THREE.Vector3(L.x, L.y, L.z), dt);
    if (c.wave && world.waveS != null) {
      const p = L.x * c.wave.vx + L.z * c.wave.vz;
      const d = Math.abs(p - world.waveS);
      if (d < 25) shake = Math.max(shake, 0.4 * (1 - d / 25));
    }
  }
  world.update(dt, elapsed);
  world.updateFireflies(dt, elapsed, new THREE.Vector3(L.x, L.y, L.z));
  if (G.life) {
    const fires = [], walkers = [{ id: 'me', x: L.x, z: L.z, heading: L.ry, moving: L.moving && L.onGround && !G.me?.driving }];
    for (const p of G.placed.values()) if (p.data.type === 'campfire') fires.push(p.data);
    for (const p of G.players.values()) walkers.push({ id: p.id, x: p.x, z: p.z, heading: p.ry, moving: !!(p.anim & 1) && !p.driving });
    G.life.update(dt, new THREE.Vector3(L.x, L.y, L.z), { fires, walkers });
  }
  if (G.ambience && c) {
    const r = Math.hypot(L.x, L.z), cr = coastRadius(Math.atan2(L.z, L.x), G.seed);
    const rv = riverAt(L.x, L.z, G.seed);
    G.ambience.update(dt, { coast: Math.max(0, Math.min(1, 1 - (cr - r) / 45)), river: rv.wl > 0 ? Math.max(0, Math.min(1, 1 - (rv.d - rv.w) / 14)) : 0,
      night: world.isNight, storm: c.storm ? (c.storm.phase === 'raging' ? 1 : 0.4) : 0,
      quake: c.quake ? 1 : 0, tornado: c.tornado ? Math.max(0, 1 - Math.hypot(L.x - c.tornado.x, L.z - c.tornado.z) / 90) : 0 });
  }
  // splashes when you walk through water
  if (!G.cinematic && L.moving && (isRiver(L.x, L.z, G.seed) || terrainHeight(L.x, L.z, G.seed) < -0.25)) {
    G.splashT = (G.splashT || 0) - dt;
    if (G.splashT <= 0) { G.splashT = 0.28; world.particles.burst(L.x, Math.max(L.y, world.ocean.position.y) + 0.2, L.z, '#cfeeff', 6, 2.5, 0.45, 1.2); G.ambience?.splash(); }
  }
  if (G.cinematic) { G.cinematic.update(dt); draw(); return; }
  // camera
  const cam = G.cam;
  const target = new THREE.Vector3(L.x, L.y + 2.2, L.z);
  const dir = new THREE.Vector3(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
  let camDist = cam.dist;
  for (let t = 0.6; t < cam.dist; t += 0.25) {
    const px = target.x + dir.x * t, py = target.y + dir.y * t, pz = target.z + dir.z * t;
    if (world.pointInBlock(px, py, pz)) { camDist = Math.max(1.0, t - 0.45); break; }
  }
  // snap in when a wall gets in the way, ease back out when it's clear
  if (G.camDist == null || camDist < G.camDist) G.camDist = camDist;
  else G.camDist += (camDist - G.camDist) * Math.min(1, dt * 6);
  camera.position.copy(target).addScaledVector(dir, G.camDist);
  meModel.visible = G.camDist > 1.4;
  const gy = Math.max(terrainHeight(camera.position.x, camera.position.z, G.seed), world.ocean.position.y) + 0.6;
  if (camera.position.y < gy) camera.position.y = gy;
  if (shake > 0) { camera.position.x += (Math.random() - 0.5) * shake; camera.position.y += (Math.random() - 0.5) * shake; shake = Math.max(0, shake - dt * 0.8); }
  camera.lookAt(target);
  updateGhost();
  if (now - lastNear > 120) { updatePrompt(); lastNear = now; }
  UI.tickProgress();
  mapT += dt; if (mapT > 0.25) { mapT = 0; UI.drawMinimap(); }
  const tu = performance.now();
  draw();
  if (G.prof) { G.prof.upd += tu - tnow; G.prof.draw += performance.now() - tu; G.prof.n++; }
}

let shadowFrame = 0;
function draw() {
  if (renderer.shadowMap.enabled && (shadowFrame++ % 2 === 0 || G.cinematic)) renderer.shadowMap.needsUpdate = true;
  if (G.post && G.postOn) {
    try { G.post.render(world, performance.now() / 1000); return; }
    catch (e) { console.warn('post fx failed, falling back', e); G.post = null; }
  }
  renderer.render(scene, camera);
}

setupLobby();
