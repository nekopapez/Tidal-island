// Extra realism: a film-like finish (glow, colour grading, vignette) and the little living
// details of an island: butterflies, falling leaves, drifting pollen, jumping fish,
// footprints in the sand and smoke from campfires.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { isBeach, isRiver, riverAt } from '../shared.js';

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null }, uWarm: { value: 1 }, uNight: { value: 0 }, uStorm: { value: 0 },
    uSat: { value: 1.0 }, uContrast: { value: 1.04 }, uVig: { value: 0.42 }, uTime: { value: 0 },
    uSun: { value: new THREE.Vector2(0.5, 0.5) }, uSunVis: { value: 0 }, uSunCol: { value: new THREE.Color('#fff1c4') },
  },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float uWarm; uniform float uNight; uniform float uStorm;
    uniform float uSat; uniform float uContrast; uniform float uVig; uniform float uTime;
    uniform vec2 uSun; uniform float uSunVis; uniform vec3 uSunCol; varying vec2 vUv;
    float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
    void main(){
      vec3 col = texture2D(tDiffuse, vUv).rgb;
      // sun shafts: march toward the sun and gather bright sky peeking through leaves and clouds
      if (uSunVis > 0.01) {
        vec2 dir = (uSun - vUv) / 28.0; vec2 p = vUv; float acc = 0.0, w = 1.0;
        for (int i = 0; i < 28; i++) { p += dir; vec3 s = texture2D(tDiffuse, p).rgb; acc += smoothstep(0.75, 1.4, luma(s)) * w; w *= 0.95; }
        float fall = 1.0 - smoothstep(0.0, 0.75, distance(vUv * vec2(1.6, 1.0), uSun * vec2(1.6, 1.0)));
        col += uSunCol * acc / 28.0 * 0.55 * uSunVis * fall;
      }
      float l = luma(col);
      col = mix(vec3(l), col, uSat * (1.0 - uStorm * 0.35));
      col = max((col - 0.22) * uContrast + 0.22, 0.0);
      col += vec3(0.006, 0.008, 0.01) * (1.0 - smoothstep(0.0, 0.08, l)); // lift crushed shadows a touch, like real air
      // warm sunlit highlights, cool shadows; blue moonlight at night; grey in storms
      col *= mix(vec3(1.0), mix(vec3(0.96, 0.99, 1.06), vec3(1.06, 1.01, 0.92), smoothstep(0.05, 0.7, l)), uWarm);
      col = mix(col, col * vec3(0.78, 0.9, 1.22), uNight);
      vec2 d = vUv - 0.5; col *= 1.0 - dot(d, d) * uVig * 1.8;
      col += (fract(sin(dot(vUv * (uTime + 1.0), vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.01;
      gl_FragColor = vec4(col, 1.0);
    }`,
};

export class PostFX {
  constructor(renderer, scene, camera) {
    this.renderer = renderer; this.camera = camera;
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(renderer, rt);
    this.composer.addPass(new RenderPass(scene, camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.32, 0.55, 1.0);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.composer.addPass(new OutputPass());
  }
  setSize(w, h) { this.composer.setPixelRatio(this.renderer.getPixelRatio()); this.composer.setSize(w, h); }
  render(world, t) {
    const u = this.grade.uniforms;
    u.uTime.value = t % 100;
    const night = world.isNight ? 1 : 0;
    u.uNight.value += (night * 0.55 - u.uNight.value) * 0.05;
    u.uStorm.value = world.stormLevel || 0;
    u.uWarm.value = (1 - u.uStorm.value) * (1 - night);
    this.bloom.strength = 0.28 + night * 0.25;
    // project the sun onto the screen for the light shafts
    const sp = world.sunDisc.position.clone().project(this.camera);
    const facing = sp.z < 1 && world.sunDisc.visible;
    u.uSun.value.set(sp.x * 0.5 + 0.5, sp.y * 0.5 + 0.5);
    const onScreen = facing ? Math.max(0, 1 - Math.max(Math.abs(sp.x), Math.abs(sp.y)) / 1.6) : 0;
    u.uSunVis.value += (onScreen * (1 - u.uStorm.value) - u.uSunVis.value) * 0.1;
    u.uSunCol.value.copy(world.skyU.sunColor.value);
    this.composer.render();
  }
}

// ---------------------------------------------------------------- textures
function softDot(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 64) {
  const c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d');
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(1, outer); x.fillStyle = g; x.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}
function footTex() {
  const c = document.createElement('canvas'); c.width = 32; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = 'rgba(60,42,20,0.8)';
  x.beginPath(); x.ellipse(16, 40, 9, 17, 0, 0, Math.PI * 2); x.fill();
  x.beginPath(); x.ellipse(16, 12, 8, 9, 0, 0, Math.PI * 2); x.fill();
  const t = new THREE.CanvasTexture(c); return t;
}

// ---------------------------------------------------------------- living island
export class Life {
  constructor(scene, world, seed, { fast = false } = {}) {
    this.scene = scene; this.world = world; this.seed = seed; this.fast = fast;
    this.t = 0;
    this.buildButterflies();
    this.buildLeaves();
    this.buildPollen();
    this.buildFootprints();
    this.buildSmoke();
    this.buildFish();
  }

  // ---- butterflies: two flapping wings each, wandering over the grass by day
  buildButterflies() {
    const n = this.fast ? 8 : 18;
    const wingGeo = new THREE.PlaneGeometry(0.32, 0.26); wingGeo.translate(0.16, 0, 0);
    const colors = ['#ff922b', '#fab005', '#74c0fc', '#f783ac', '#ffffff', '#b197fc'];
    this.flutter = [];
    for (let k = 0; k < n; k++) {
      const m = new THREE.MeshLambertMaterial({ color: colors[k % colors.length], side: THREE.DoubleSide, emissive: colors[k % colors.length], emissiveIntensity: 0.15 });
      const g = new THREE.Group();
      const L = new THREE.Mesh(wingGeo, m), R = new THREE.Mesh(wingGeo, m); R.scale.x = -1;
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.04, 0.22), new THREE.MeshLambertMaterial({ color: '#222' }));
      g.add(L, R, body); g.visible = false;
      this.scene.add(g);
      this.flutter.push({ g, L, R, x: 0, z: 0, y: 1, h: Math.random() * 6.28, p: Math.random() * 10, live: false });
    }
  }
  updateButterflies(dt, focus, day) {
    const w = this.world;
    for (const b of this.flutter) {
      if (!b.live) {
        if (!day || Math.random() > dt * 2) { b.g.visible = false; continue; }
        const a = Math.random() * 6.28, r = 8 + Math.random() * 22;
        b.x = focus.x + Math.cos(a) * r; b.z = focus.z + Math.sin(a) * r;
        const gy = w.h(b.x, b.z);
        if (gy < 1 || isBeach(b.x, b.z, this.seed)) continue;
        b.live = true; b.y = 0.6 + Math.random() * 1.5;
      }
      b.p += dt;
      b.h += (Math.sin(b.p * 0.7) + Math.sin(b.p * 1.9) * 0.6) * dt * 1.6;
      const sp = 1.4;
      b.x += Math.sin(b.h) * sp * dt; b.z += Math.cos(b.h) * sp * dt;
      const gy = w.h(b.x, b.z);
      b.y += (Math.sin(b.p * 2.3) * 0.6 + (1.3 - b.y) * 0.5) * dt;
      b.g.position.set(b.x, gy + b.y + Math.sin(b.p * 9) * 0.06, b.z);
      b.g.rotation.y = b.h;
      const flap = Math.sin(b.p * 22) * 1.1;
      b.L.rotation.z = flap; b.R.rotation.z = -flap;
      b.g.visible = true;
      if (!day || Math.hypot(b.x - focus.x, b.z - focus.z) > 40) b.live = false;
    }
  }

  // ---- leaves drifting down from the trees around you
  buildLeaves() {
    const n = this.fast ? 60 : 160;
    const geo = new THREE.PlaneGeometry(0.22, 0.14);
    this.leafMesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: '#ffffff', side: THREE.DoubleSide }), n);
    this.leafMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    this.leafMesh.frustumCulled = false; this.leafMesh.count = 0;
    this.scene.add(this.leafMesh);
    this.leaves = [];
    this.leafMax = n;
    this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); this.v = new THREE.Vector3(); this.s = new THREE.Vector3(1, 1, 1);
    this.leafColors = ['#5f9f3a', '#7fb24a', '#c9a227', '#b5651d', '#8fbf4a'].map((c) => new THREE.Color(c));
  }
  nearbyTrees(focus) {
    // refresh the list of trees near the player a few times a second
    if (this.treeT > 0 && this.treeFocus && Math.hypot(focus.x - this.treeFocus.x, focus.z - this.treeFocus.z) < 6) return this.trees;
    this.treeT = 1; this.treeFocus = focus.clone();
    const out = [];
    for (const n of this.world.nodes.values()) {
      const nd = n.data || n;
      if (!nd || nd.alive === false) continue;
      const tp = nd.type;
      if (tp !== 'small_tree' && tp !== 'big_tree' && tp !== 'palm' && tp !== 'pine') continue;
      if (Math.abs(nd.x - focus.x) > 40 || Math.abs(nd.z - focus.z) > 40) continue;
      out.push(nd);
    }
    this.trees = out;
    return out;
  }
  updateLeaves(dt, focus, wind) {
    this.treeT = (this.treeT || 0) - dt;
    const trees = this.nearbyTrees(focus);
    const rate = (this.fast ? 4 : 10) * (1 + wind * 3);
    if (trees.length && this.leaves.length < this.leafMax && Math.random() < dt * rate) {
      const tr = trees[Math.floor(Math.random() * trees.length)];
      const big = tr.type === 'big_tree' ? 1 : 0;
      const top = tr.type === 'big_tree' ? 8.5 : tr.type === 'pine' ? 6 : tr.type === 'palm' ? 7 : 4.2;
      const s = tr.s || 1;
      this.leaves.push({ x: tr.x + (Math.random() - 0.5) * (2 + big * 3) * s, y: this.world.h(tr.x, tr.z) + top * s * (0.8 + Math.random() * 0.25), z: tr.z + (Math.random() - 0.5) * (2 + big * 3) * s,
        rx: Math.random() * 6, ry: Math.random() * 6, rz: Math.random() * 6, ph: Math.random() * 6.28, t: 0, landed: 0,
        c: this.leafColors[Math.floor(Math.random() * this.leafColors.length)] });
    }
    let k = 0;
    for (let i = this.leaves.length - 1; i >= 0; i--) {
      const l = this.leaves[i];
      l.t += dt;
      const gy = this.world.h(l.x, l.z) + 0.05;
      if (l.y > gy) {
        l.y -= dt * 0.9; l.ph += dt * 2.2;
        l.x += (Math.sin(l.ph) * 0.9 + 0.6 + wind * 2.5) * dt; l.z += Math.cos(l.ph * 0.8) * 0.6 * dt;
        l.rx += dt * 2.6; l.rz += dt * 1.7;
      } else { l.y = gy; l.rx = -Math.PI / 2; l.rz = 0; l.landed += dt; }
      if (l.landed > 8 || l.t > 40) { this.leaves.splice(i, 1); continue; }
    }
    for (const l of this.leaves) {
      const fade = l.landed > 6 ? 1 - (l.landed - 6) / 2 : 1;
      this.e.set(l.rx, l.ry, l.rz); this.q.setFromEuler(this.e); this.s.setScalar(Math.max(0.01, fade));
      this.m4.compose(this.v.set(l.x, l.y, l.z), this.q, this.s);
      this.leafMesh.setMatrixAt(k, this.m4); this.leafMesh.setColorAt(k, l.c); k++;
    }
    this.leafMesh.count = k;
    this.leafMesh.instanceMatrix.needsUpdate = true; if (k) this.leafMesh.instanceColor.needsUpdate = true;
  }

  // ---- specks of pollen and dust glinting in the sunlight
  buildPollen() {
    const n = this.fast ? 120 : 320;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    this.pollen = new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff6d8', size: 0.09, map: softDot(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.pollen.frustumCulled = false;
    this.pollenData = Array.from({ length: n }, () => ({ x: (Math.random() - 0.5) * 36, y: Math.random() * 6, z: (Math.random() - 0.5) * 36, p: Math.random() * 6.28 }));
    this.scene.add(this.pollen);
  }
  updatePollen(dt, focus, day, wind) {
    const m = this.pollen.material;
    m.opacity += ((day ? 0.75 : 0) - m.opacity) * Math.min(1, dt);
    if (m.opacity < 0.02) return;
    const pos = this.pollen.geometry.attributes.position.array;
    this.pf = (this.pf || 0) + 1;
    this.pollenData.forEach((d, i) => {
      d.p += dt;
      d.x += (Math.sin(d.p * 0.4) * 0.25 + wind * 1.2) * dt; d.y += Math.sin(d.p * 0.7) * 0.12 * dt; d.z += Math.cos(d.p * 0.5) * 0.25 * dt;
      if (d.x > 18) d.x -= 36; if (d.x < -18) d.x += 36; if (d.z > 18) d.z -= 36; if (d.z < -18) d.z += 36;
      const x = focus.x + d.x, z = focus.z + d.z;
      if (d.gy === undefined || (i + this.pf) % 6 === 0) d.gy = this.world.h(x, z);
      pos[i * 3] = x; pos[i * 3 + 1] = d.gy + 0.3 + d.y; pos[i * 3 + 2] = z;
    });
    this.pollen.geometry.attributes.position.needsUpdate = true;
  }

  // ---- footprints that you (and your friends) leave in the sand
  buildFootprints() {
    const n = 220;
    const geo = new THREE.PlaneGeometry(0.34, 0.6); geo.rotateX(-Math.PI / 2);
    this.footMesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ map: footTex(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }), n);
    this.footMesh.frustumCulled = false; this.footMesh.count = 0; this.footMesh.renderOrder = 1;
    this.footMesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3);
    this.scene.add(this.footMesh);
    this.feet = []; this.footMax = n; this.walkers = new Map();
  }
  step(id, x, z, heading) {
    // called every frame for anyone walking; drops a print every ~0.7 m on sand
    const w = this.walkers.get(id) || { x, z, side: 1 };
    const d = Math.hypot(x - w.x, z - w.z);
    if (d > 3) { w.x = x; w.z = z; }
    else if (d > 0.7) {
      w.x = x; w.z = z; w.side = -w.side;
      if (isBeach(x, z, this.seed) && this.world.h(x, z) > this.world.ocean.position.y + 0.05 && !isRiver(x, z, this.seed)) {
        const ox = Math.cos(heading) * 0.2 * w.side, oz = -Math.sin(heading) * 0.2 * w.side;
        this.feet.push({ x: x + ox, z: z + oz, y: this.world.h(x + ox, z + oz), a: heading, t: 0 });
        if (this.feet.length > this.footMax) this.feet.shift();
      }
    }
    this.walkers.set(id, w);
  }
  updateFootprints(dt) {
    const sea = this.world.ocean.position.y;
    let k = 0;
    const c = new THREE.Color();
    for (let i = this.feet.length - 1; i >= 0; i--) {
      const f = this.feet[i]; f.t += dt;
      if (f.t > 45 || f.y < sea + 0.25) this.feet.splice(i, 1); // the tide washes them away
    }
    for (const f of this.feet) {
      const fade = f.t > 35 ? 1 - (f.t - 35) / 10 : 1;
      this.q.setFromAxisAngle(this.v.set(0, 1, 0), f.a + Math.PI); this.s.set(1, 1, 1);
      this.m4.compose(this.v.set(f.x, f.y + 0.1, f.z), this.q, this.s);
      this.footMesh.setMatrixAt(k, this.m4); this.footMesh.setColorAt(k, c.setScalar(Math.max(0, fade))); k++;
    }
    this.footMesh.count = k;
    this.footMesh.instanceMatrix.needsUpdate = true; if (k) this.footMesh.instanceColor.needsUpdate = true;
    this.footMesh.material.opacity = 1;
  }

  // ---- campfire smoke: soft grey puffs that rise, swell and drift with the wind
  buildSmoke() {
    this.smokeTex = softDot('rgba(255,255,255,0.75)', 'rgba(255,255,255,0)');
    this.puffs = [];
    this.pool = [];
    for (let k = 0; k < (this.fast ? 40 : 90); k++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.smokeTex, color: '#9a9a9a', transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false; this.scene.add(s); this.pool.push(s);
    }
  }
  updateSmoke(dt, fires, wind, focus) {
    for (const f of fires) {
      if (Math.hypot(f.x - focus.x, f.z - focus.z) > 120) continue;
      f.smokeT = (f.smokeT || Math.random() * 0.3) - dt;
      if (f.smokeT <= 0 && this.pool.length) {
        f.smokeT = 0.22 + Math.random() * 0.15;
        const s = this.pool.pop(); s.visible = true;
        this.puffs.push({ s, x: f.x + (Math.random() - 0.5) * 0.3, y: f.y + 1.0, z: f.z + (Math.random() - 0.5) * 0.3, t: 0, life: 5 + Math.random() * 2, r: Math.random() * 6 });
      }
    }
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i]; p.t += dt;
      if (p.t > p.life) { p.s.visible = false; this.pool.push(p.s); this.puffs.splice(i, 1); continue; }
      const k = p.t / p.life;
      p.y += dt * (1.6 - k * 0.8); p.x += dt * (0.4 + wind * 2.2) + Math.sin(p.t * 1.3 + p.r) * dt * 0.3; p.z += Math.cos(p.t + p.r) * dt * 0.25;
      p.s.position.set(p.x, p.y, p.z);
      const sc = 0.6 + k * 3.2; p.s.scale.set(sc, sc, 1);
      p.s.material.opacity = Math.min(1, p.t * 3) * (1 - k) * 0.5;
      p.s.material.rotation = p.r + p.t * 0.2;
      p.s.material.color.setScalar(this.world.isNight ? 0.25 : 0.62);
    }
  }

  // ---- now and then a fish leaps out of the water near the shore
  buildFish() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshPhongMaterial({ color: '#8fb3c9', shininess: 90, specular: '#ffffff' }));
    body.scale.set(0.45, 0.6, 1.6);
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.3, 4), body.material); tail.rotation.x = -Math.PI / 2; tail.position.z = -0.45; tail.scale.set(0.3, 1, 1);
    g.add(body, tail); g.visible = false;
    this.scene.add(g);
    this.fish = { g, t: -1 };
  }
  updateFish(dt, focus) {
    const f = this.fish, w = this.world, sea = w.ocean.position.y;
    if (f.t < 0) {
      if (Math.random() > dt * 0.25) return;
      const a = Math.random() * 6.28, r = 12 + Math.random() * 40;
      const x = focus.x + Math.cos(a) * r, z = focus.z + Math.sin(a) * r;
      const rv = riverAt(x, z, this.seed);
      const inSea = w.h(x, z) < sea - 1.2;
      const inPond = rv.wl > 0.05 && rv.d < rv.w * 0.6 && rv.w > 1.2;
      if (!inSea && !inPond) return;
      const wl = inSea ? sea : rv.wl;
      f.t = 0; f.x = x; f.z = z; f.wl = wl; f.dir = Math.random() * 6.28; f.len = 0.9 + Math.random() * 0.4;
      w.particles.burst(x, wl + 0.1, z, '#dff4ff', 8, 2.5, 0.5, 1.3);
    }
    f.t += dt;
    const k = f.t / f.len;
    if (k >= 1) { f.g.visible = false; f.t = -1; w.particles.burst(f.x + Math.sin(f.dir) * 1.6, f.wl + 0.1, f.z + Math.cos(f.dir) * 1.6, '#dff4ff', 10, 2.8, 0.55, 1.3); return; }
    f.g.visible = true;
    const along = (k - 0.5) * 3.2;
    f.g.position.set(f.x + Math.sin(f.dir) * (along + 1.6) * 0.5, f.wl + Math.sin(k * Math.PI) * 1.1, f.z + Math.cos(f.dir) * (along + 1.6) * 0.5);
    f.g.rotation.set(-Math.cos(k * Math.PI) * 0.9, f.dir, 0, 'YXZ');
  }

  update(dt, focus, { fires = [], walkers = [] } = {}) {
    this.t += dt;
    const w = this.world;
    const day = !w.isNight && (w.stormLevel || 0) < 0.3;
    const wind = Math.min(1, (w.stormLevel || 0) * 1.2) * 0.8 + 0.08;
    for (const p of walkers) if (p.moving) this.step(p.id, p.x, p.z, p.heading);
    this.updateButterflies(dt, focus, day);
    this.updateLeaves(dt, focus, wind);
    this.updatePollen(dt, focus, day, wind);
    this.updateFootprints(dt);
    this.updateSmoke(dt, fires, wind, focus);
    this.updateFish(dt, focus);
  }
}
