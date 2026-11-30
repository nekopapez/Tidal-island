// The opening movie: the plane flies into a cursed storm, crashes on the island,
// everyone is turned to stone... except you.
import * as THREE from 'three';
import { terrainHeight, coastRadius } from '../shared.js';
import { part, mat } from './models.js';

const $ = (s) => document.querySelector(s);

// Story beats: [start second, caption]
const CAPTIONS = [
  [0.5, '✈️ Flight 712 · Somewhere over the Pacific Ocean'],
  [5.5, 'A strange storm appears out of nowhere...'],
  [9.5, '...and a green light rises from an island below.'],
  [13, '⚠️ MAYDAY! MAYDAY! We\'re going down!'],
  [20.5, ''],
  [23, 'When the dust settles, the island is silent.'],
  [27.5, 'The island\'s curse turned every passenger to stone.'],
  [32, 'Everyone...'],
  [34.5, '...except YOU.'],
  [38.5, 'Collect 🪵 wood and 🧱 stone to wake them up, and find the castaways hiding in the jungle.'],
  [43, '⏳ The rescue boat comes in 12 days. Survive tsunamis, earthquakes, tornadoes... and the monsters.'],
];
export const INTRO_LENGTH = 49;

function makeFlyingPlane() {
  const g = new THREE.Group();
  const white = '#eef2f5', blue = '#2b6cb0';
  const body = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 14, 12), mat(white));
  body.rotation.x = Math.PI / 2; g.add(body);
  const stripe = new THREE.Mesh(new THREE.CylinderGeometry(1.63, 1.63, 14, 12, 1, true, Math.PI * 0.35, Math.PI * 0.3), mat(blue, { side: THREE.DoubleSide }));
  stripe.rotation.x = Math.PI / 2; g.add(stripe);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(1.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat(white));
  nose.rotation.x = Math.PI / 2; nose.position.z = 7; g.add(nose);
  g.add(part(0.05, 0.5, 1.2, '#1c3d5a', 0, 0.9, 7.2));                 // cockpit window
  for (let k = 0; k < 6; k++) { g.add(part(0.05, 0.4, 0.5, '#7cc4f2', 1.6, 0.4, 4 - k * 1.6)); g.add(part(0.05, 0.4, 0.5, '#7cc4f2', -1.6, 0.4, 4 - k * 1.6)); }
  g.add(part(16, 0.3, 2.6, white, 0, -0.3, 0.5));                      // wings
  g.add(part(5, 0.25, 1.4, white, 0, 0.3, -6.3));                      // tail wings
  g.add(part(0.3, 3, 2, blue, 0, 1.8, -6.2));                          // tail fin
  const engL = part(0.9, 0.9, 2.2, '#9aa3ab', -4.5, -0.9, 1.0), engR = part(0.9, 0.9, 2.2, '#9aa3ab', 4.5, -0.9, 1.0);
  g.add(engL, engR);
  g.userData.engines = [engL, engR];
  g.traverse(o => { o.castShadow = true; });
  return g;
}

function makeCurseBeam() {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(3, 9, 160, 16, 1, true),
    new THREE.MeshBasicMaterial({ color: '#4dff88', transparent: true, opacity: 0.25, side: THREE.DoubleSide, depthWrite: false, fog: false }));
  beam.position.y = 80; g.add(beam);
  const orb = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 12), new THREE.MeshBasicMaterial({ color: '#8dffb0', transparent: true, opacity: 0.6, fog: false }));
  orb.position.y = 8; g.add(orb);
  const light = new THREE.PointLight('#4dff88', 0, 250, 1); light.position.y = 20; g.add(light);
  g.userData = { beam, orb, light };
  return g;
}

// ---------- tiny synth sound effects (no files needed) ----------
export class Sound {
  constructor() {
    try { this.ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { this.ctx = null; }
    if (!this.ctx) return;
    this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination);
    const n = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, n, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  engineStart() {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.value = 70; f.type = 'lowpass'; f.frequency.value = 400; g.gain.value = 0.08;
    o.connect(f).connect(g).connect(this.master); o.start();
    this.engine = { o, g };
  }
  engineSputter(t) { if (this.engine) { this.engine.o.frequency.value = 55 + Math.sin(t * 23) * 25 + Math.random() * 15; this.engine.g.gain.value = 0.05 + Math.random() * 0.06; } }
  engineDive(k) { if (this.engine) { this.engine.o.frequency.value = 70 + k * 160; this.engine.g.gain.value = 0.08 + k * 0.05; } }
  engineStop() { if (this.engine) { try { this.engine.o.stop(); } catch { } this.engine = null; } }
  noise(dur, vol, freq) {
    if (!this.ctx) return;
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noiseBuf; f.type = 'lowpass'; f.frequency.value = freq;
    g.gain.setValueAtTime(vol, this.ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + dur);
    s.connect(f).connect(g).connect(this.master); s.start(); s.stop(this.ctx.currentTime + dur);
  }
  thunder() { this.noise(2.2, 0.7, 300); }
  crash() { this.noise(3.5, 1.2, 600); setTimeout(() => this.noise(2.5, 0.6, 200), 250); }
  chime() {
    if (!this.ctx) return;
    [523, 659, 784, 1047].forEach((fq, k) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + k * 0.15;
      o.type = 'triangle'; o.frequency.value = fq; g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.15, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.2);
      o.connect(g).connect(this.master); o.start(t); o.stop(t + 1.3);
    });
  }
  stop() { this.engineStop(); try { this.ctx?.close(); } catch { } }
}

export class Intro {
  constructor({ scene, camera, world, seed, crash, base, me, wreck, onDone }) {
    Object.assign(this, { scene, camera, world, seed, crash, base, me, wreck, onDone });
    this.t = 0; this.done = false; this.capIdx = -1; this.flash = 0;
    const a = crash.angle, R = coastRadius(a, seed);
    const at = (ang, r, y) => new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r);
    this.C = new THREE.Vector3(crash.x, terrainHeight(crash.x, crash.z, seed) + 1.2, crash.z);
    this.path = new THREE.CatmullRomCurve3([
      at(a + 1.15, R + 340, 75), at(a + 0.8, R + 250, 72), at(a + 0.45, R + 160, 66),
      at(a + 0.18, R + 80, 45), at(a + 0.04, R + 25, 16), this.C.clone(),
    ]);
    this.plane = makeFlyingPlane(); scene.add(this.plane);
    this.beam = makeCurseBeam(); this.beam.position.set(0, terrainHeight(0, 0, seed), 0); scene.add(this.beam);
    if (wreck) wreck.visible = false;
    this.sound = new Sound(); this.sound.engineStart();
    $('#cinema').hidden = false; $('#game').classList.add('cinema');
    $('#skipIntro').onclick = (e) => { e.stopPropagation(); this.finish(); };
    this.keyHandler = (e) => { if (e.key === 'Escape' || e.key === ' ' || e.key === 'Enter') { e.preventDefault(); this.finish(); } };
    addEventListener('keydown', this.keyHandler);
    $('#cineTitle').classList.remove('show'); $('#cineFade').style.opacity = 0;
  }

  caption(text) {
    const c = $('#cineCap');
    c.classList.remove('show');
    setTimeout(() => { c.textContent = text; if (text) c.classList.add('show'); }, 250);
  }

  // u = 0..1 along the flight path; plane faces where it's going
  placePlane(u, roll = 0) {
    const p = this.path.getPointAt(Math.min(1, u));
    const ahead = this.path.getPointAt(Math.min(1, u + 0.01));
    this.plane.position.copy(p);
    if (ahead.distanceTo(p) > 0.01) this.plane.lookAt(ahead);
    this.plane.rotateZ(roll);
    return p;
  }

  update(dt) {
    if (this.done) return;
    this.t += dt;
    const t = this.t, cam = this.camera, P = this.world.particles;
    while (this.capIdx + 1 < CAPTIONS.length && t >= CAPTIONS[this.capIdx + 1][0]) this.caption(CAPTIONS[++this.capIdx][1]);
    const sky = this.world;
    // ---- 0-20s: the flight ----
    if (t < 20.3) {
      let u;
      if (t < 12) u = t / 12 * 0.5; else u = 0.5 + Math.pow((t - 12) / 8.3, 1.6) * 0.5;
      const wobble = t > 12 ? Math.sin(t * 9) * 0.25 : Math.sin(t * 0.8) * 0.05;
      const p = this.placePlane(u, wobble);
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(this.plane.quaternion);
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.plane.quaternion);
      // storm: darker sky + lightning
      if (t > 5.5) {
        const k = Math.min(1, (t - 5.5) / 3);
        sky.scene.background.lerp(new THREE.Color('#2a3244'), k * 0.9);
        sky.scene.fog.color.copy(sky.scene.background);
        sky.hemi.intensity = 0.9 - k * 0.5;
        if (Math.random() < dt * 0.6 && t < 19) { this.flash = 1; this.sound.thunder(); }
      }
      if (this.flash > 0) { sky.scene.background.lerp(new THREE.Color('#b9c6ff'), this.flash * 0.7); sky.hemi.intensity = 0.4 + this.flash * 1.6; this.flash -= dt * 7; }
      // the cursed green light
      const bd = this.beam.userData, bk = t < 9.5 ? 0 : Math.min(1, (t - 9.5) / 1.5);
      bd.beam.material.opacity = 0.3 * bk * (0.8 + Math.sin(t * 8) * 0.2); bd.orb.material.opacity = 0.7 * bk; bd.light.intensity = 6 * bk;
      bd.beam.scale.set(1 + Math.sin(t * 3) * 0.1, 1, 1 + Math.sin(t * 3) * 0.1);
      // engine trouble
      if (t > 12) {
        this.sound.engineSputter(t);
        for (const e of this.plane.userData.engines) {
          const w = e.getWorldPosition(new THREE.Vector3());
          P.burst(w.x, w.y, w.z, Math.random() < 0.3 ? '#ff8c2a' : '#444', 2, 2, 1.2, 0.3);
        }
        if (t > 15) this.sound.engineDive((t - 15) / 5);
      }
      // camera shots
      if (t < 5.5) { // side view
        cam.position.copy(p).addScaledVector(right, 26).addScaledVector(fwd, 6).add(new THREE.Vector3(0, 4, 0));
        cam.lookAt(p);
      } else if (t < 12) { // behind the plane, looking at the glowing island
        cam.position.copy(p).addScaledVector(fwd, -32).add(new THREE.Vector3(0, 9, 0));
        cam.lookAt(new THREE.Vector3(0, 10, 0).lerp(p, Math.max(0, 1 - (t - 5.5) / 3)));
      } else if (t < 17) { // close chase
        cam.position.copy(p).addScaledVector(fwd, -17).addScaledVector(right, 5).add(new THREE.Vector3(0, 5, 0));
        cam.lookAt(p);
        cam.position.x += (Math.random() - 0.5) * 0.4; cam.position.y += (Math.random() - 0.5) * 0.4;
      } else { // from the beach, watching it come in
        const inland = new THREE.Vector3(-this.C.x, 0, -this.C.z).normalize();
        cam.position.copy(this.C).addScaledVector(inland, 38).add(new THREE.Vector3(0, 10, 0));
        cam.lookAt(p);
      }
      return;
    }
    // ---- 20.3s: CRASH ----
    if (!this.crashed) {
      this.crashed = true;
      this.sound.engineStop(); this.sound.crash();
      this.plane.visible = false;
      if (this.wreck) this.wreck.visible = true;
      const c = this.C;
      P.burst(c.x, c.y + 2, c.z, '#ffffff', 80, 14, 1.6);
      P.burst(c.x, c.y + 2, c.z, '#ff9a3c', 50, 10, 1.2);
      P.burst(c.x, c.y + 1, c.z, '#74c0fc', 60, 12, 1.4, 1.4);
      P.burst(c.x, c.y + 1, c.z, '#e3c98a', 40, 9, 1.4);
      $('#cineFade').style.background = '#fff'; $('#cineFade').style.opacity = 1;
      setTimeout(() => { $('#cineFade').style.background = '#000'; }, 350);
    }
    const inland = new THREE.Vector3(-this.C.x, 0, -this.C.z).normalize();
    if (t < 23) { // black, smoke
      $('#cineFade').style.opacity = Math.min(1, 0.6 + (t - 20.3) * 0.4);
      cam.position.copy(this.C).addScaledVector(inland, 38).add(new THREE.Vector3(0, 10, 0));
      cam.position.x += (Math.random() - 0.5) * 1.5 * (23 - t); cam.lookAt(this.C);
      return;
    }
    // calm sky again
    this.beam.visible = false;
    $('#cineFade').style.opacity = Math.max(0, 1 - (t - 23) / 1.5);
    if (t < 34.5) { // slow orbit over the stone passengers by the wreck
      const a = this.crash.angle + Math.PI + (t - 23) * 0.12;
      const c = this.C.clone().addScaledVector(inland, 6);
      cam.position.set(c.x + Math.cos(a) * 16, c.y + 7 + (t - 23) * 0.15, c.z + Math.sin(a) * 16);
      cam.lookAt(c);
      if (Math.random() < dt * 2) P.burst(c.x + (Math.random() - 0.5) * 14, c.y + 1, c.z + (Math.random() - 0.5) * 14, '#4dff88', 4, 1.5, 1.2, 0.6);
      this.me.visible = false;
      return;
    }
    // ---- you wake up ----
    const me = this.me; me.visible = true;
    // wake up a little to the side of camp, with the camera looking away from the stash sign
    if (!this.wake) {
      const bx = this.base.x, bz = this.base.z, a = Math.atan2(bz, bx) + Math.PI / 2;
      let wx = bx + Math.cos(a) * 9, wz = bz + Math.sin(a) * 9;
      if (terrainHeight(wx, wz, this.seed) < 0.3) { wx = bx - Math.cos(a) * 9; wz = bz - Math.sin(a) * 9; }
      const ox = wx - bx, oz = wz - bz, ol = Math.hypot(ox, oz) || 1;
      this.wake = { x: wx, z: wz, dx: ox / ol, dz: oz / ol };
    }
    const W = this.wake, sx = W.x, sz = W.z, sy = terrainHeight(sx, sz, this.seed);
    me.position.set(sx, sy, sz);
    const standK = Math.min(1, Math.max(0, (t - 36.5) / 1.2));
    me.rotation.set(-Math.PI / 2 * (1 - standK), Math.atan2(W.dx, W.dz), 0);
    me.position.y += 0.3 * (1 - standK);
    if (t > 36.5 && !this.woke) { this.woke = true; P.burst(sx, sy + 1.5, sz, '#ffe066', 30, 4, 1.2, 1.4); this.sound.chime(); }
    const look = new THREE.Vector3(sx, sy + 1.2, sz);
    const k = Math.min(1, (t - 34.5) / 4);
    const close = new THREE.Vector3(sx + W.dx * 3.2, sy + 3.2, sz + W.dz * 3.2);
    const far = new THREE.Vector3(sx + W.dx * 14, sy + 8, sz + W.dz * 14);
    cam.position.copy(close.lerp(far, t > 38.5 ? Math.min(1, (t - 38.5) / 6) : 0));
    cam.lookAt(look);
    void k;
    if (t > 44.5 && !this.titled) { this.titled = true; $('#cineTitle').classList.add('show'); this.caption(''); }
    if (t >= INTRO_LENGTH) this.finish();
  }

  finish() {
    if (this.done) return;
    this.done = true;
    this.sound.stop();
    removeEventListener('keydown', this.keyHandler);
    this.scene.remove(this.plane); this.scene.remove(this.beam);
    if (this.wreck) this.wreck.visible = true;
    this.me.visible = true;
    $('#cinema').hidden = true; $('#game').classList.remove('cinema');
    $('#cineTitle').classList.remove('show'); $('#cineCap').classList.remove('show');
    this.onDone?.();
  }
}
