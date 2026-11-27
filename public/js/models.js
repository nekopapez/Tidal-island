// Blocky, Roblox-style 3D models built from boxes.
import * as THREE from 'three';

const matCache = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshLambertMaterial({ color, ...opts }));
  return matCache.get(key);
}
const geoCache = new Map();
export function box(w, h, d) {
  const key = w + ',' + h + ',' + d;
  if (!geoCache.has(key)) geoCache.set(key, new THREE.BoxGeometry(w, h, d));
  return geoCache.get(key);
}
export function part(w, h, d, color, x = 0, y = 0, z = 0, opts) {
  const m = new THREE.Mesh(box(w, h, d), typeof color === 'object' ? color : mat(color, opts));
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
}

// ---------- canvas helpers ----------
export function textSprite(text, { size = 28, color = '#fff', bg = 'rgba(0,0,0,0.45)', scale = 0.012, bold = true } = {}) {
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d');
  ctx.font = `${bold ? 'bold ' : ''}${size}px "Trebuchet MS", system-ui, sans-serif`;
  const w = Math.ceil(ctx.measureText(text).width) + 20, h = size + 16;
  c.width = w; c.height = h;
  ctx.font = `${bold ? 'bold ' : ''}${size}px "Trebuchet MS", system-ui, sans-serif`;
  if (bg) { ctx.fillStyle = bg; roundRect(ctx, 0, 0, w, h, 10); ctx.fill(); }
  ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(0,0,0,0.6)';
  if (!bg) ctx.strokeText(text, w / 2, h / 2 + 1);
  ctx.fillText(text, w / 2, h / 2 + 1);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(w * scale, h * scale, 1);
  s.renderOrder = 10;
  return s;
}
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
const emojiTex = new Map();
export function emojiTexture(e) {
  if (emojiTex.has(e)) return emojiTex.get(e);
  const c = document.createElement('canvas'); c.width = c.height = 96;
  const ctx = c.getContext('2d');
  ctx.font = '72px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(e, 48, 54);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  emojiTex.set(e, t);
  return t;
}
export function emojiSprite(e, size = 0.9) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(e), transparent: true }));
  s.scale.set(size, size, 1);
  return s;
}

// Procedural textures for building blocks
function canvasTex(draw, size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter;
  return t;
}
export const BLOCK_MATS = {
  wood_block: new THREE.MeshLambertMaterial({ map: canvasTex((g, s) => {
    g.fillStyle = '#a0703c'; g.fillRect(0, 0, s, s);
    for (let y = 0; y < 4; y++) {
      g.fillStyle = y % 2 ? '#8f6232' : '#ab7a45'; g.fillRect(0, y * 16 + 1, s, 14);
      g.fillStyle = '#6b4520'; g.fillRect(0, y * 16, s, 2);
      g.fillRect((y * 23) % 64, y * 16, 2, 16);
    }
    g.strokeStyle = '#5a3a18'; g.lineWidth = 3; g.strokeRect(1, 1, s - 2, s - 2);
  }) }),
  stone_block: new THREE.MeshLambertMaterial({ map: canvasTex((g, s) => {
    g.fillStyle = '#9a9a96'; g.fillRect(0, 0, s, s);
    const bricks = [[0, 0, 30, 20], [32, 0, 32, 20], [0, 22, 18, 20], [20, 22, 30, 20], [52, 22, 12, 20], [0, 44, 34, 20], [36, 44, 28, 20]];
    for (const [x, y, w, h] of bricks) { g.fillStyle = `hsl(60,3%,${55 + Math.random() * 12}%)`; g.fillRect(x + 1, y + 1, w - 2, h - 2); }
    g.strokeStyle = '#555'; g.lineWidth = 3; g.strokeRect(1, 1, s - 2, s - 2);
  }) }),
  iron_block: new THREE.MeshLambertMaterial({ map: canvasTex((g, s) => {
    const gr = g.createLinearGradient(0, 0, s, s); gr.addColorStop(0, '#d8dde3'); gr.addColorStop(1, '#8c949e');
    g.fillStyle = gr; g.fillRect(0, 0, s, s);
    g.strokeStyle = '#5c636c'; g.lineWidth = 4; g.strokeRect(2, 2, s - 4, s - 4);
    g.fillStyle = '#4b525a';
    for (const [x, y] of [[8, 8], [56, 8], [8, 56], [56, 56], [32, 8], [32, 56], [8, 32], [56, 32]]) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill(); }
    g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(14, 14, 36, 4);
  }) }),
  thatch_roof: new THREE.MeshLambertMaterial({ map: canvasTex((g, s) => {
    g.fillStyle = '#c9a54e'; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 90; k++) { g.strokeStyle = `hsl(${40 + Math.random() * 12},${45 + Math.random() * 20}%,${35 + Math.random() * 25}%)`; g.lineWidth = 1 + Math.random() * 2;
      const x = Math.random() * s; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + (Math.random() - 0.5) * 8, s); g.stroke(); }
    g.fillStyle = 'rgba(80,60,20,0.35)'; for (let y = 0; y < s; y += 16) g.fillRect(0, y, s, 3);
  }) }),
  bedrock: new THREE.MeshLambertMaterial({ map: canvasTex((g, s) => {
    g.fillStyle = '#4a4744'; g.fillRect(0, 0, s, s);
    for (let k = 0; k < 40; k++) { g.fillStyle = `hsl(30,5%,${18 + Math.random() * 20}%)`; g.fillRect(Math.random() * s, Math.random() * s, 6 + Math.random() * 10, 4 + Math.random() * 8); }
  }) }),
};
export const CRATE_MAT = BLOCK_MATS.wood_block;

// ---------- characters ----------
// Returns a Group with .parts for animation. Feet at y=0, ~2 units tall.
export function makeCharacter(look, { statue = false, role = null } = {}) {
  const L = look || {};
  const stone = '#8d8f8a';
  const skin = statue ? stone : (L.skin || '#e0ac69');
  const hair = statue ? '#7b7d79' : (L.hair || '#5a3a1a');
  const shirt = statue ? '#9a9c97' : (L.shirt || '#7a5a3a');
  const pants = statue ? '#858782' : (L.pants || '#5c4630');
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const torso = part(1.0, 1.0, 0.5, shirt, 0, 1.5, 0); body.add(torso);
  // torn bits on the crash clothes
  if (!statue) {
    torso.add(part(0.25, 0.18, 0.52, shadeHex(shirt, -0.25), -0.28, -0.4, 0));
    torso.add(part(0.2, 0.14, 0.52, shadeHex(shirt, -0.25), 0.3, 0.2, 0));
  }
  const head = new THREE.Group(); head.position.set(0, 2.32, 0); body.add(head);
  head.add(part(0.72, 0.72, 0.72, skin, 0, 0, 0));
  // face
  if (!statue) {
    const eye = mat('#1b1b1b');
    head.add(part(0.1, 0.13, 0.02, eye, -0.15, 0.06, 0.37));
    head.add(part(0.1, 0.13, 0.02, eye, 0.15, 0.06, 0.37));
    const face = L.face || 'smile';
    if (face === 'cool') head.add(part(0.55, 0.14, 0.03, '#111', 0, 0.07, 0.38));
    if (face === 'surprised') head.add(part(0.14, 0.14, 0.02, '#5a2020', 0, -0.17, 0.37));
    else if (face === 'grin') head.add(part(0.36, 0.1, 0.02, '#fff', 0, -0.15, 0.37));
    else head.add(part(0.3, 0.06, 0.02, '#5a2020', 0, -0.16, 0.37));
  }
  // hair
  const hs = statue ? 'short' : (L.hairStyle || 'short');
  if (hs === 'short') { head.add(part(0.76, 0.2, 0.76, hair, 0, 0.36, 0)); head.add(part(0.76, 0.4, 0.15, hair, 0, 0.15, -0.32)); }
  if (hs === 'long') { head.add(part(0.78, 0.22, 0.78, hair, 0, 0.36, 0)); head.add(part(0.8, 0.9, 0.2, hair, 0, -0.1, -0.34)); }
  if (hs === 'spiky') for (let k = -1; k <= 1; k++) { head.add(part(0.22, 0.35, 0.22, hair, k * 0.24, 0.48, 0)); head.add(part(0.76, 0.16, 0.76, hair, 0, 0.36, 0)); }
  if (hs === 'cap') { head.add(part(0.78, 0.22, 0.78, hair, 0, 0.38, 0)); head.add(part(0.7, 0.06, 0.4, hair, 0, 0.3, 0.5)); }
  if (hs === 'bun') { head.add(part(0.76, 0.2, 0.76, hair, 0, 0.36, 0)); head.add(part(0.34, 0.34, 0.34, hair, 0, 0.55, -0.2)); }
  if (role === 'soldier' && !statue) head.add(part(0.78, 0.14, 0.78, '#c0392b', 0, 0.18, 0));
  // limbs (pivot at shoulder / hip)
  const limb = (x, y, color, len = 1.0, w = 0.48) => {
    const pivot = new THREE.Group(); pivot.position.set(x, y, 0);
    const m = part(w, len, 0.5, color, 0, -len / 2, 0); pivot.add(m);
    body.add(pivot); return pivot;
  };
  const armL = limb(-0.75, 2.0, skin), armR = limb(0.75, 2.0, skin);
  // sleeves
  armL.add(part(0.5, 0.35, 0.52, shirt, 0, -0.15, 0)); armR.add(part(0.5, 0.35, 0.52, shirt, 0, -0.15, 0));
  const legL = limb(-0.25, 1.0, pants), legR = limb(0.25, 1.0, pants);
  legL.add(part(0.5, 0.12, 0.55, '#3a2a1a', 0, -0.95, 0.02)); legR.add(part(0.5, 0.12, 0.55, '#3a2a1a', 0, -0.95, 0.02));
  const hand = new THREE.Group(); hand.position.set(0, -0.95, 0.05); armR.add(hand);
  g.userData.parts = { body, head, armL, armR, legL, legR, hand, torso };
  g.userData.walk = 0;
  g.scale.setScalar(0.78);
  return g;
}
function shadeHex(hex, amt) {
  const c = new THREE.Color(hex); c.offsetHSL(0, 0, amt); return '#' + c.getHexString();
}

export function animateCharacter(g, dt, { moving = false, speed = 1, swing = 0, jump = false, arms = null } = {}) {
  const p = g.userData.parts;
  if (moving) g.userData.walk += dt * 9 * speed; else g.userData.walk *= 0.8;
  const a = Math.sin(g.userData.walk) * (moving ? 0.8 : 0);
  p.legL.rotation.x = a; p.legR.rotation.x = -a;
  p.armL.rotation.x = -a * 0.8;
  if (arms === 'zombie') { p.armL.rotation.x = -1.5 + Math.sin(g.userData.walk * 0.5) * 0.1; p.armR.rotation.x = -1.5 - Math.sin(g.userData.walk * 0.5) * 0.1; }
  else if (swing > 0) p.armR.rotation.x = -2.4 + (1 - swing) * 2.8;
  else if (arms === 'hold') p.armR.rotation.x = -0.6;
  else p.armR.rotation.x = a * 0.8;
  if (jump) { p.legL.rotation.x = 0.5; p.legR.rotation.x = -0.3; }
}

// ---------- held items ----------
export function makeHeld(item) {
  const g = new THREE.Group();
  const wood = '#8b5a2b';
  if (item === 'stone_axe' || item === 'iron_axe') { g.add(part(0.12, 1.2, 0.12, wood, 0, 0.3, 0)); g.add(part(0.12, 0.45, 0.55, item === 'iron_axe' ? '#dfe6ee' : '#8d8d88', 0, 0.8, 0.2)); }
  else if (item === 'iron_pickaxe') { g.add(part(0.12, 1.2, 0.12, wood, 0, 0.3, 0)); g.add(part(0.12, 0.18, 1.1, '#dfe6ee', 0, 0.88, 0)); }
  else if (item === 'spear') { g.add(part(0.09, 2.2, 0.09, wood, 0, 0.6, 0)); const tip = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.4, 4), mat('#8d8d88')); tip.position.y = 1.85; g.add(tip); }
  else if (item === 'hammer') { g.add(part(0.12, 0.9, 0.12, wood, 0, 0.25, 0)); g.add(part(0.25, 0.25, 0.6, '#6c6a66', 0, 0.7, 0)); }
  else if (item === 'axe') { g.add(part(0.12, 1.1, 0.12, wood, 0, 0.3, 0)); g.add(part(0.08, 0.4, 0.45, '#b8bcc2', 0, 0.75, 0.18)); }
  else if (item === 'pickaxe') { g.add(part(0.12, 1.1, 0.12, wood, 0, 0.3, 0)); g.add(part(0.1, 0.16, 1.0, '#8d939b', 0, 0.82, 0)); }
  else if (item === 'stone_sword') { g.add(part(0.1, 0.3, 0.1, wood, 0, 0, 0)); g.add(part(0.4, 0.08, 0.1, '#555', 0, 0.15, 0)); g.add(part(0.18, 1.0, 0.08, '#9c9c96', 0, 0.7, 0)); }
  else if (item === 'iron_sword') { g.add(part(0.1, 0.3, 0.1, '#333', 0, 0, 0)); g.add(part(0.45, 0.08, 0.1, '#d4af37', 0, 0.15, 0)); g.add(part(0.18, 1.2, 0.06, '#dfe6ee', 0, 0.8, 0)); }
  else if (item === 'fishing_rod') { const r = part(0.07, 2.2, 0.07, wood, 0, 0.9, 0); r.rotation.x = 0.5; g.add(r); }
  else if (item === 'speedboat') { g.add(emojiSprite('🚤', 0.8)); }
  else if (item === 'pouch' || item === 'wagon') { /* passive */ }
  else if (item) {
    const icon = HELD_ICONS[item];
    if (icon) { const s = emojiSprite(icon, 0.6); s.position.y = 0.2; g.add(s); }
  }
  g.rotation.x = Math.PI / 2; // point forward when arm hangs down
  return g;
}
export const HELD_ICONS = {};

// ---------- monsters ----------
export function makeMonster(type, boss = false) {
  const g = new THREE.Group();
  let anim = {};
  if (type === 'zombie') {
    const z = makeCharacter({ skin: '#7fb069', hair: '#2e3b23', shirt: '#4a5d7a', pants: '#3b3b46', hairStyle: 'short', face: 'surprised' });
    z.userData.parts.head.add(part(0.12, 0.08, 0.02, '#ffef5a', -0.15, 0.06, 0.38), part(0.12, 0.08, 0.02, '#ffef5a', 0.15, 0.06, 0.38));
    g.add(z); anim = { char: z, arms: 'zombie' };
  } else if (type === 'gremlin') {
    const body = new THREE.Group(); g.add(body);
    body.add(part(0.8, 0.7, 0.6, '#6b4c9a', 0, 0.8, 0));
    const head = new THREE.Group(); head.position.y = 1.45; body.add(head);
    head.add(part(0.9, 0.7, 0.75, '#7fae4f', 0, 0, 0));
    head.add(part(0.6, 0.12, 0.12, '#7fae4f', -0.65, 0.15, 0).rotateZ(0.4), part(0.6, 0.12, 0.12, '#7fae4f', 0.65, 0.15, 0).rotateZ(-0.4));
    head.add(part(0.18, 0.18, 0.02, '#ffd400', -0.2, 0.08, 0.39), part(0.18, 0.18, 0.02, '#ffd400', 0.2, 0.08, 0.39));
    head.add(part(0.4, 0.08, 0.02, '#fff', 0, -0.18, 0.39));
    const legL = part(0.25, 0.5, 0.25, '#4f3775', -0.2, 0.25, 0), legR = part(0.25, 0.5, 0.25, '#4f3775', 0.2, 0.25, 0);
    const armL = part(0.2, 0.6, 0.2, '#7fae4f', -0.55, 0.8, 0), armR = part(0.2, 0.6, 0.2, '#7fae4f', 0.55, 0.8, 0);
    body.add(legL, legR, armL, armR);
    anim = { body, legL, legR, armL, armR, hop: true };
  } else if (type === 'dragon') {
    const s = new THREE.Group(); g.add(s); s.scale.setScalar(1.6);
    const red = '#b5302b', belly = '#f0b44c';
    s.add(part(1.4, 1.1, 2.6, red, 0, 0, 0));
    s.add(part(1.0, 0.4, 2.0, belly, 0, -0.5, 0));
    const neck = part(0.6, 0.6, 1.2, red, 0, 0.5, 1.6); neck.rotation.x = -0.5; s.add(neck);
    const head = new THREE.Group(); head.position.set(0, 1.0, 2.3); s.add(head);
    head.add(part(0.9, 0.7, 1.1, red, 0, 0, 0), part(0.7, 0.3, 0.6, red, 0, -0.2, 0.7));
    head.add(part(0.15, 0.15, 0.05, '#ffe600', -0.3, 0.15, 0.55), part(0.15, 0.15, 0.05, '#ffe600', 0.3, 0.15, 0.55));
    head.add(part(0.12, 0.5, 0.12, '#eee', -0.3, 0.5, -0.3).rotateX(-0.6), part(0.12, 0.5, 0.12, '#eee', 0.3, 0.5, -0.3).rotateX(-0.6));
    const tail = part(0.5, 0.5, 2.2, red, 0, -0.1, -2.2); s.add(tail);
    const wingL = new THREE.Group(), wingR = new THREE.Group();
    wingL.position.set(-0.7, 0.4, 0.2); wingR.position.set(0.7, 0.4, 0.2);
    wingL.add(part(3.0, 0.08, 1.8, '#7a1f1c', -1.5, 0, 0)); wingR.add(part(3.0, 0.08, 1.8, '#7a1f1c', 1.5, 0, 0));
    s.add(wingL, wingR);
    for (const x of [-0.5, 0.5]) for (const z of [-0.8, 0.8]) s.add(part(0.3, 0.6, 0.3, red, x, -0.8, z));
    anim = { wingL, wingR, head, fly: true };
  } else if (type === 'crab') {
    const s = new THREE.Group(); g.add(s);
    s.add(part(1.2, 0.45, 0.9, '#8a7f74', 0, 0.45, 0));
    s.add(part(1.0, 0.15, 0.7, '#6f655b', 0, 0.75, 0));
    const clawL = new THREE.Group(), clawR = new THREE.Group();
    clawL.position.set(-0.7, 0.5, 0.5); clawR.position.set(0.7, 0.5, 0.5);
    clawL.add(part(0.4, 0.35, 0.5, '#a5482f', 0, 0, 0.25)); clawR.add(part(0.4, 0.35, 0.5, '#a5482f', 0, 0, 0.25));
    s.add(clawL, clawR);
    for (let k = 0; k < 3; k++) { s.add(part(0.5, 0.1, 0.1, '#6f655b', -0.75, 0.25, -0.3 + k * 0.25)); s.add(part(0.5, 0.1, 0.1, '#6f655b', 0.75, 0.25, -0.3 + k * 0.25)); }
    s.add(part(0.08, 0.3, 0.08, '#333', -0.2, 0.9, 0.35), part(0.08, 0.3, 0.08, '#333', 0.2, 0.9, 0.35));
    anim = { clawL, clawR, scuttle: s };
  } else if (type === 'serpent') {
    const s = new THREE.Group(); g.add(s);
    const segs = [];
    const n = 9;
    for (let k = 0; k < n; k++) {
      const seg = new THREE.Group();
      const w = 1.0 - k * 0.06;
      seg.add(part(w, w, 1.1, boss ? '#1f7a6a' : '#2e9c7a', 0, 0, 0));
      seg.add(part(w * 0.8, w * 0.25, 1.1, '#f2d16b', 0, -w * 0.45, 0));
      if (k % 2 === 0) seg.add(part(0.1, 0.45, 0.6, '#16594c', 0, w * 0.6, 0));
      s.add(seg); segs.push(seg);
    }
    const head = segs[0];
    head.add(part(1.2, 0.9, 1.4, boss ? '#1f7a6a' : '#2e9c7a', 0, 0.2, 0.8));
    head.add(part(0.18, 0.18, 0.05, '#ff4d4d', -0.35, 0.45, 1.5), part(0.18, 0.18, 0.05, '#ff4d4d', 0.35, 0.45, 1.5));
    head.add(part(0.9, 0.15, 0.6, '#16594c', 0, 0.75, 0.4));
    if (boss) {
      const crown = new THREE.Group(); crown.position.set(0, 0.95, 0.6);
      crown.add(part(1.0, 0.2, 0.9, '#f5c518'));
      for (const x of [-0.4, 0, 0.4]) crown.add(part(0.18, 0.4, 0.18, '#f5c518', x, 0.25, 0));
      head.add(crown);
      s.scale.setScalar(2.2);
    } else s.scale.setScalar(1.3);
    anim = { segs, serpent: true };
  }
  g.userData.anim = anim;
  g.userData.type = type;
  return g;
}

export function animateMonster(g, dt, t, moving, attacking) {
  const a = g.userData.anim;
  if (a.char) animateCharacter(a.char, dt, { moving, arms: 'zombie', speed: 0.7 });
  if (a.hop) {
    const s = moving ? Math.abs(Math.sin(t * 14)) * 0.25 : 0;
    a.body.position.y = s;
    a.legL.rotation.x = Math.sin(t * 14) * 0.7; a.legR.rotation.x = -Math.sin(t * 14) * 0.7;
    a.armL.rotation.x = attacking ? -2 : Math.sin(t * 14) * 0.6; a.armR.rotation.x = attacking ? -2 : -Math.sin(t * 14) * 0.6;
  }
  if (a.fly) {
    const f = Math.sin(t * 6) * 0.6;
    a.wingL.rotation.z = f; a.wingR.rotation.z = -f;
    a.head.rotation.x = attacking ? -0.4 : 0;
  }
  if (a.scuttle) {
    a.scuttle.position.x = moving ? Math.sin(t * 25) * 0.05 : 0;
    const c = attacking ? Math.sin(t * 20) * 0.5 : Math.sin(t * 3) * 0.15;
    a.clawL.rotation.y = c; a.clawR.rotation.y = -c;
  }
  if (a.serpent) {
    a.segs.forEach((seg, k) => {
      const ph = t * 3 - k * 0.7;
      seg.position.set(Math.sin(ph) * 0.5, Math.max(-1.2, 1.6 - k * 0.45 + Math.sin(ph) * 0.4) + (attacking && k < 3 ? 0.6 : 0), -k * 0.95);
    });
  }
}

// ---------- props ----------
export function makeChest(washed) {
  const g = new THREE.Group();
  if (washed) {
    g.add(part(1.2, 1.0, 1.0, '#a07a4a', 0, 0.5, 0));
    g.add(part(1.25, 0.12, 1.05, '#6b4a25', 0, 0.2, 0), part(1.25, 0.12, 1.05, '#6b4a25', 0, 0.8, 0));
    g.add(part(0.2, 0.4, 0.2, '#2f7d3a', 0.5, 1.1, 0.3));
  } else {
    g.add(part(1.3, 0.75, 0.9, '#8b5a2b', 0, 0.38, 0));
    g.add(part(1.34, 0.35, 0.94, '#7a4a20', 0, 0.92, 0));
    g.add(part(1.36, 0.12, 0.96, '#e0b030', 0, 0.75, 0));
    g.add(part(0.2, 0.25, 0.05, '#e0b030', 0, 0.62, 0.48));
  }
  return g;
}
export function makeCampfire() {
  const g = new THREE.Group();
  for (let k = 0; k < 4; k++) { const l = part(0.25, 0.25, 1.4, '#6b4423', 0, 0.15, 0); l.rotation.y = k * Math.PI / 4; g.add(l); }
  for (let k = 0; k < 8; k++) { const a = k / 8 * Math.PI * 2; g.add(part(0.35, 0.3, 0.35, '#7d7d7d', Math.cos(a) * 0.9, 0.15, Math.sin(a) * 0.9)); }
  const flame = new THREE.Group(); flame.position.y = 0.4;
  flame.add(new THREE.Mesh(new THREE.ConeGeometry(0.45, 1.1, 5), new THREE.MeshBasicMaterial({ color: '#ff7a1a' })));
  const inner = new THREE.Mesh(new THREE.ConeGeometry(0.25, 0.7, 5), new THREE.MeshBasicMaterial({ color: '#ffe066' })); inner.position.y = -0.1;
  flame.add(inner);
  flame.children[0].position.y = 0.2;
  g.add(flame);
  g.userData.flame = flame;
  return g;
}
export function makeTorch() {
  const g = new THREE.Group();
  g.add(part(0.15, 1.6, 0.15, '#6b4423', 0, 0.8, 0));
  g.add(part(0.25, 0.25, 0.25, '#222', 0, 1.65, 0));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.5, 5), new THREE.MeshBasicMaterial({ color: '#ffb020' }));
  flame.position.y = 2.0; g.add(flame);
  g.userData.flame = flame;
  return g;
}
export function makeCrate() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(box(1.6, 1.3, 1.2), CRATE_MAT); m.position.y = 0.65; m.castShadow = true; g.add(m);
  const s = emojiSprite('📦', 0.9); s.position.y = 2.0; g.add(s);
  return g;
}
export function makeStashChest() {
  const g = new THREE.Group();
  const m = new THREE.Mesh(box(2.6, 1.5, 1.6), CRATE_MAT); m.position.y = 0.75; m.castShadow = true; g.add(m);
  g.add(part(2.7, 0.15, 1.7, '#e0b030', 0, 1.5, 0));
  const label = textSprite('📦 Team Stash', { size: 26 }); label.position.y = 2.6; g.add(label);
  return g;
}

// a tent your helpers sleep in during storms
export function makeTent() {
  const g = new THREE.Group();
  const cloth = new THREE.MeshLambertMaterial({ color: '#d9822b', side: THREE.DoubleSide, flatShading: true });
  const shape = new THREE.Shape(); shape.moveTo(-2.4, 0); shape.lineTo(0, 2.6); shape.lineTo(2.4, 0); shape.lineTo(-2.4, 0);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 4.4, bevelEnabled: false }), cloth);
  body.position.z = -2.2; body.castShadow = true; g.add(body);
  // dark doorway + stripes + poles
  const door = new THREE.Mesh(new THREE.ShapeGeometry((() => { const d = new THREE.Shape(); d.moveTo(-0.9, 0); d.lineTo(0, 1.9); d.lineTo(0.9, 0); return d; })()), mat('#3a2412', { side: THREE.DoubleSide }));
  door.position.set(0, 0.02, 2.22); g.add(door);
  g.add(part(0.12, 2.9, 0.12, '#6b4423', 0, 1.35, 2.3), part(0.12, 2.9, 0.12, '#6b4423', 0, 1.35, -2.3));
  g.add(part(0.06, 0.06, 4.8, '#6b4423', 0, 2.62, 0));
  for (const z of [-1.2, 0, 1.2]) { const st = part(0.05, 2.0, 0.08, '#f4f1e6', -1.2, 1.3, z); st.rotation.z = 0.73; g.add(st); }
  for (const [x, z] of [[-2.6, 2.4], [2.6, 2.4], [-2.6, -2.4], [2.6, -2.4]]) g.add(part(0.12, 0.4, 0.12, '#8b5a2b', x, 0.2, z));
  const label = textSprite('⛺ Tent', { size: 24 }); label.position.y = 3.6; g.add(label);
  return g;
}

// a castaway's little lean-to camp
export function makeLeanTo() {
  const g = new THREE.Group();
  const stick = '#7a5230', leaf = '#4f8f3a';
  for (const x of [-1.2, 1.2]) { const p1 = part(0.15, 2.4, 0.15, stick, x, 1.1, 0.6); p1.rotation.x = -0.45; g.add(p1); }
  g.add(part(2.8, 0.12, 0.12, stick, 0, 2.15, 0.1));
  const roof = part(3.0, 0.1, 2.4, leaf, 0, 1.2, -0.35); roof.rotation.x = -0.95; g.add(roof);
  for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; g.add(part(0.3, 0.25, 0.3, '#7d7d7d', 0.0 + Math.cos(a) * 0.55, 0.12, 2.0 + Math.sin(a) * 0.55)); }
  g.add(part(0.9, 0.12, 0.12, '#5a3a1a', 0, 0.15, 2.0), part(0.12, 0.12, 0.9, '#5a3a1a', 0, 0.15, 2.0));
  const sign = textSprite('🏝️ Castaway camp', { size: 24 }); sign.position.y = 3.2; g.add(sign);
  return g;
}

export function makePlaneWreck() {
  const g = new THREE.Group();
  const white = '#e8ecef', blue = '#2b6cb0';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 14, 10, 1, true), mat(white, { side: THREE.DoubleSide }));
  body.rotation.z = Math.PI / 2; body.position.set(0, 1.8, 0); body.castShadow = true; g.add(body);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(2.23, 2.23, 14, 10, 1, true, 0, 0.6), mat(blue, { side: THREE.DoubleSide }));
  stripe.rotation.z = Math.PI / 2; stripe.position.copy(body.position); g.add(stripe);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(2.2, 10, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(white));
  nose.rotation.z = -Math.PI / 2; nose.position.set(7, 1.8, 0); g.add(nose);
  for (let k = 0; k < 5; k++) g.add(part(0.05, 0.6, 0.6, '#5fb0e6', 5 - k * 2.4, 2.4, 2.18));
  const wing = part(4, 0.3, 11, white, -1, 1.0, 5.5); wing.rotation.y = 0.2; wing.rotation.z = 0.15; g.add(wing);
  const wing2 = part(3, 0.3, 6, white, 2, 0.4, -7); wing2.rotation.y = -0.6; wing2.rotation.x = 0.3; g.add(wing2);
  const tail = part(2.5, 3.5, 0.3, blue, -10, 3, 1); tail.rotation.z = 0.5; g.add(tail);
  for (let k = 0; k < 6; k++) { const d = part(0.6 + Math.random(), 0.2, 0.5 + Math.random(), '#9aa3ab', -4 + Math.random() * 10, 0.1, -4 + Math.random() * 9); d.rotation.y = Math.random() * 3; g.add(d); }
  g.rotation.z = 0.05;
  return g;
}
