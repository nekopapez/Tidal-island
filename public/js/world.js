// The island: terrain, ocean, sky, trees and rocks, building blocks, the tidal wave, particles.
import * as THREE from 'three';
import { mergeStatic, prepGeometry, vcMaterial, materialKey, bakeGroup } from './batch.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ISLAND_R, terrainHeight, isBeach, coastRadius, CELL, cellCenter, cellBase, cellKey, toCell, NIGHT_START, mulberry32, riverPaths, riverAt, baseHeight, pondList } from '../shared.js';
import { mat, part, BLOCK_MATS, box } from './models.js';

export class World {
  constructor(scene, seed, opts = {}) {
    this.scene = scene;
    this.fast = !!opts.fast;
    this.ultra = !!opts.ultra;
    this.seed = seed;
    this.h = (x, z) => terrainHeight(x, z, seed);
    this.buildLights();
    this.buildTerrain();
    this.buildClouds();
    this.buildOcean();
    this.buildRivers();
    this.buildWave();
    this.particles = new Particles(scene);
    this.nodes = new Map();
    this.nodeSets = {};
    this.blocks = new Map();
    this.blockMeshes = {};
    this.blocksDirty = true;
    this.shakes = new Map();
    this.seaLevel = 0;
    this.buildGroundCover();
  }

  buildGroundCover() {
    const rng = mulberry32(this.seed ^ 0x9a55);
    this.coverChunks = [];
    const CH = 100; // chunk size: grass far from the camera is skipped
    const place = (geo, material, n, ok, scale, cast = false) => {
      if (this.fast) n = Math.round(n * 0.35);
      const chunks = new Map();
      const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), col = new THREE.Color();
      let k = 0;
      for (let t = 0; t < n * 4 && k < n; t++) {
        const x = (rng() - 0.5) * 860, z = (rng() - 0.5) * 860, y = this.h(x, z);
        if (!ok(x, z, y)) continue;
        const s = scale[0] + rng() * (scale[1] - scale[0]);
        q.setFromEuler(new THREE.Euler((rng() - 0.5) * 0.3, rng() * 6.28, (rng() - 0.5) * 0.3));
        m4.compose(new THREE.Vector3(x, y - 0.05, z), q, new THREE.Vector3(s, s * (0.8 + rng() * 0.5), s));
        const key = Math.floor(x / CH) + ',' + Math.floor(z / CH);
        if (!chunks.has(key)) chunks.set(key, { list: [], cx: (Math.floor(x / CH) + 0.5) * CH, cz: (Math.floor(z / CH) + 0.5) * CH });
        chunks.get(key).list.push([m4.clone(), col.setHSL(0, 0, 0.8 + rng() * 0.35).clone()]);
        k++;
      }
      for (const c of chunks.values()) {
        const im = new THREE.InstancedMesh(geo, material, c.list.length);
        c.list.forEach(([m, cc], i) => { im.setMatrixAt(i, m); im.setColorAt(i, cc); });
        im.castShadow = cast; im.receiveShadow = true; im.computeBoundingSphere();
        im.userData.cx = c.cx; im.userData.cz = c.cz;
        this.scene.add(im); this.coverChunks.push(im);
      }
    };
    const dry = (x, z) => { const r = riverAt(x, z, this.seed); return r.d > r.w + 1.4; };
    const jungle = (x, z, y) => y > 0.95 && y < 11 && !isBeach(x, z, this.seed) && dry(x, z);
    place(GEO.grass(), swayMat('#55893a', { flatShading: true, side: THREE.DoubleSide }, 'grass', 0.22), 22000, jungle, [0.7, 1.4]);
    place(GEO.grass(), swayMat('#8aa64c', { flatShading: true, side: THREE.DoubleSide }, 'grass', 0.22), 7500, jungle, [0.5, 1.0]);
    place(GEO.fern(), swayMat('#3d8b3d', { flatShading: true, side: THREE.DoubleSide }, 'grass', 0.22), 4000, jungle, [0.7, 1.3]);
    for (const c of ['#ffd43b', '#f06595', '#ffffff', '#845ef7', '#ff922b']) place(GEO.flower(), mat(c, { flatShading: true }), 500, jungle, [0.8, 1.3]);
    place(GEO.grass(), swayMat('#b9b06a', { flatShading: true, side: THREE.DoubleSide }, 'grass', 0.22), 2300, (x, z, y) => y > 0.15 && isBeach(x, z, this.seed), [0.5, 0.9]);
    place(GEO.rock(0.18), mat('#b8b2a2', { flatShading: true }), 1400, (x, z, y) => y > -0.2 && isBeach(x, z, this.seed), [0.6, 1.4]);
  }

  // ---------- sky + lights ----------
  buildLights() {
    const s = this.scene;
    s.background = new THREE.Color('#87ceeb');
    s.fog = new THREE.Fog('#9fd3ee', 120, 520);
    this.hemi = new THREE.HemisphereLight('#cfe9ff', '#8a9a62', 0.9);
    s.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff4d6', 1.6);
    this.sun.castShadow = true;
    const ultra = !!this.ultra;
    this.sun.shadow.mapSize.set(ultra ? 4096 : 2048, ultra ? 4096 : 2048);
    const c = this.sun.shadow.camera, sr = ultra ? 70 : 50; c.left = -sr; c.right = sr; c.top = sr; c.bottom = -sr; c.near = 1; c.far = 260;
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05; this.sun.shadow.radius = 3; this.sun.shadow.blurSamples = 12;
    s.add(this.sun); s.add(this.sun.target);
    // A fixed set of point lights shared by every campfire, torch, lightning bolt and boss.
    // Adding/removing lights forces every shader to be rebuilt (a big stutter), so the count never changes.
    this.lightPool = [];
    for (let k = 0; k < 6; k++) { const l = new THREE.PointLight('#ff9a3c', 0, 18, 1.4); this.scene.add(l); this.lightPool.push(l); }
    this.lightReq = [];
    this.playerLight = new THREE.PointLight('#ffd9a0', 0, 14, 1.5);
    s.add(this.playerLight);
    // sun + moon discs
    this.skyU = { top: { value: new THREE.Color('#3f8fdc') }, horizon: { value: new THREE.Color('#bfe3f5') }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunColor: { value: new THREE.Color('#fff1c4') }, glow: { value: 1 } };
    this.skyDome = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 16), new THREE.ShaderMaterial({
      uniforms: this.skyU, side: THREE.BackSide, depthWrite: false, fog: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunColor; uniform float glow; varying vec3 vDir;
        void main(){ float h = max(vDir.y, 0.0); vec3 c = mix(horizon, top, pow(h, 0.5));
          float s = max(dot(normalize(vDir), normalize(sunDir)), 0.0);
          c += sunColor * (pow(s, 90.0) * 0.9 + pow(s, 8.0) * 0.3) * glow;
          if (vDir.y < 0.0) c = horizon;
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }));
    this.skyDome.renderOrder = -10; this.skyDome.frustumCulled = false;
    s.add(this.skyDome);
    this.sunDisc = new THREE.Mesh(new THREE.CircleGeometry(12, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff3b0').multiplyScalar(3), fog: false }));
    this.moonDisc = new THREE.Mesh(new THREE.CircleGeometry(8, 20), new THREE.MeshBasicMaterial({ color: '#e8eefc', fog: false }));
    s.add(this.sunDisc, this.moonDisc);
    // stars
    const g = new THREE.BufferGeometry(); const pts = [];
    for (let k = 0; k < 600; k++) { const v = new THREE.Vector3().randomDirection(); if (v.y < 0.05) v.y = -v.y + 0.05; v.multiplyScalar(400); pts.push(v.x, v.y, v.z); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#fff', size: 1.6, sizeAttenuation: false, transparent: true, fog: false }));
    s.add(this.stars);
  }

  updateSky(frac, focus, dt) {
    // frac 0 = sunrise, 0.68 = dusk, 1 = next sunrise
    const dayT = frac < NIGHT_START ? frac / NIGHT_START : -1;
    let light; // 0..1 brightness
    if (frac < 0.06) light = 0.35 + frac / 0.06 * 0.65;
    else if (frac < NIGHT_START - 0.06) light = 1;
    else if (frac < NIGHT_START + 0.04) light = 1 - (frac - (NIGHT_START - 0.06)) / 0.1 * 0.8;
    else if (frac > 0.97) light = 0.2 + (frac - 0.97) / 0.03 * 0.15;
    else light = 0.2;
    const sunAng = dayT >= 0 ? dayT * Math.PI : Math.PI + (frac - NIGHT_START) / (1 - NIGHT_START) * Math.PI;
    const dir = new THREE.Vector3(Math.cos(sunAng), Math.sin(sunAng) * 0.9 + 0.1, 0.35).normalize();
    const night = dayT < 0;
    this.sun.position.copy(focus).addScaledVector(night ? dir.clone().setY(Math.abs(dir.y)) : dir, 140);
    this.sun.target.position.copy(focus);
    this.sun.intensity = night ? 0.35 : 0.5 + 1.2 * light;
    this.sun.color.set(night ? '#9fb4ff' : light < 0.8 ? '#ffb070' : '#fff4d6');
    this.hemi.intensity = 0.35 + 0.65 * light;
    const sky = new THREE.Color('#0b1430').lerp(new THREE.Color(light < 0.8 && !night ? '#ff9e6b' : '#87ceeb'), light);
    if (light > 0.95) sky.set('#a9d8f0');
    this.scene.background.copy(sky); this.scene.fog.color.copy(sky);
    // gradient sky dome with a glowing sun (orange at sunrise/sunset)
    const dusk = !night && light < 0.95;
    this.skyU.top.value.set('#060b1c').lerp(new THREE.Color(dusk ? '#4a6fb0' : '#2f7fd6'), light);
    this.skyU.horizon.value.set('#172341').lerp(new THREE.Color(dusk ? '#ffad6b' : '#cde9f7'), light);
    this.skyU.sunDir.value.copy(dir);
    this.skyU.sunColor.value.set(dusk ? '#ffb070' : '#fff1c4');
    this.skyU.glow.value = night ? 0 : 1;
    this.skyDome.position.copy(focus);
    this.scene.background.copy(this.skyU.horizon.value); this.scene.fog.color.copy(this.skyU.horizon.value);
    this.stars.material.opacity = night ? 1 - light : 0;
    this.sunDisc.visible = !night; this.moonDisc.visible = night;
    const disc = night ? this.moonDisc : this.sunDisc;
    disc.position.copy(focus).addScaledVector(night ? dir.clone().setY(Math.abs(dir.y)) : dir, 380);
    disc.lookAt(focus);
    this.playerLight.intensity = night ? 1.6 : 0;
    this.playerLight.position.copy(focus).add(new THREE.Vector3(0, 3, 0));
    this.isNight = night;
    this.lightLevel = night ? 0.25 : light;
    this.moonDir = dir.clone().setY(Math.abs(dir.y)).normalize();
  }

  // ---------- terrain ----------
  buildTerrain() {
    const size = 900, seg = 400;
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) pos.setY(k, this.h(pos.getX(k), pos.getZ(k)));
    g.computeVertexNormals();
    const nrm = g.attributes.normal;
    const colors = [];
    const c = new THREE.Color(), tmp = new THREE.Color();
    const C = (h) => tmp.set(h);
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), z = pos.getZ(k), y = pos.getY(k), ny = nrm.getY(k);
      const n = noise(x * 0.09, z * 0.09), n2 = noise(x * 0.31 + 5, z * 0.31);
      const rv = riverAt(x, z, this.seed);
      if (y < -0.2) {                                   // sea floor: pale sand fading into deep blue-green
        c.set('#e6d7a3').lerp(C('#6fa79a'), Math.min(1, -y / 5));
      } else if (rv.d < rv.w + 0.8 && rv.wl > 0.05) {   // pebbly stream bed
        c.set('#7f7a62').lerp(C('#9a8f6e'), n2);
      } else if (rv.d < rv.w + 2.6 && rv.wl > 0.05) {   // muddy banks
        c.set('#6e5a3c').lerp(C('#4f7a32'), Math.min(1, (rv.d - rv.w - 0.8) / 1.8));
      } else if (isBeach(x, z, this.seed) || y < 1.0) { // dry sand, darker wet sand at the water
        c.set('#f2e0a8').lerp(C('#e3cc8c'), n);
        if (y < 0.25) c.lerp(C('#c9b27a'), 0.6);
      } else {                                          // jungle grass, rock on steep slopes and the peak
        c.set('#4f9a35').lerp(C('#2f7a2a'), n * 0.8).lerp(C('#7aa83f'), n2 * 0.35);
        if (y > 7) c.lerp(C('#8a9a5a'), Math.min(1, (y - 7) / 4));
        const steep = Math.min(1, Math.max(0, (0.9 - ny) / 0.2));
        if (steep > 0) c.lerp(C('#857a68').lerp(new THREE.Color('#6d6458'), n2), steep);
        if (y > 11) c.lerp(C('#8c8478'), Math.min(1, (y - 11) / 2));
      }
      colors.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const grain = (() => {
      const cv = document.createElement('canvas'); cv.width = cv.height = 128; const x = cv.getContext('2d');
      x.fillStyle = '#ececec'; x.fillRect(0, 0, 128, 128);
      for (let k = 0; k < 1600; k++) { const v = 200 + Math.floor(Math.random() * 55); x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(Math.random() * 128, Math.random() * 128, 1 + Math.random() * 3, 1 + Math.random() * 3); }
      const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(170, 170); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
    })();
    // per-pixel detail: patchy colour so the ground never looks like one flat paint, sand ripples,
    // little bumps that catch the sun, darker wet sand at the waterline and soaked ground in the rain
    this.terrainU = { uSea: { value: 0 }, uWet: { value: 0 }, uTime: { value: 0 } };
    const tm = new THREE.MeshLambertMaterial({ vertexColors: true, map: grain });
    tm.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.terrainU);
      sh.vertexShader = 'varying vec3 vTW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vTW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = `varying vec3 vTW; uniform float uSea; uniform float uWet; uniform float uTime;
        float tHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float tNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(tHash(i), tHash(i+vec2(1,0)), f.x), mix(tHash(i+vec2(0,1)), tHash(i+vec2(1,1)), f.x), f.y); }
        float tFbm(vec2 p){ return tNoise(p) * 0.5 + tNoise(p * 2.03 + 7.1) * 0.25 + tNoise(p * 4.1 + 3.3) * 0.125 + tNoise(p * 8.3 + 1.7) * 0.0625; }
      ` + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec3 base = diffuseColor.rgb;
          float sandy = smoothstep(0.08, 0.2, base.r - base.g * 0.75) * step(base.b, base.g);
          float macro = tFbm(vTW.xz * 0.035);
          float detail = tFbm(vTW.xz * 0.9);
          diffuseColor.rgb *= 0.82 + macro * 0.3;
          diffuseColor.rgb *= 0.9 + detail * 0.2;
          // dry yellow patches and dark rich soil in the grass
          float grassy = smoothstep(0.02, 0.12, base.g - base.r);
          float gl = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(gl) * vec3(0.95, 1.08, 0.62), grassy * 0.28);
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.25, 1.12, 0.7), grassy * smoothstep(0.55, 0.8, tFbm(vTW.xz * 0.08 + 11.0)) * 0.6);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.16, 0.11, 0.06), grassy * smoothstep(0.7, 0.92, tFbm(vTW.xz * 0.21 + 3.0)) * 0.45);
          // sand ripples
          float rip = sin(vTW.x * 2.4 + vTW.z * 0.9 + tNoise(vTW.xz * 0.4) * 5.0) * 0.5 + 0.5;
          diffuseColor.rgb *= 1.0 - sandy * rip * 0.07;
          // wet sand where the waves reach, puddly ground in the rain
          float lap = sin(uTime * 0.9) * 0.25;
          float wetLine = 1.0 - smoothstep(uSea + 0.15 + lap, uSea + 0.9 + lap, vTW.y);
          float wet = max(wetLine * (0.55 + 0.45 * sandy), uWet * 0.7);
          diffuseColor.rgb *= 1.0 - wet * 0.38;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.92, 0.97, 1.05), wet * 0.5);`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          {
            float e = 0.35;
            float h0 = tFbm(vTW.xz * 1.4), hx = tFbm((vTW.xz + vec2(e, 0.0)) * 1.4), hz = tFbm((vTW.xz + vec2(0.0, e)) * 1.4);
            float bump = 0.55 + uWet * -0.3;
            vec3 bw = normalize(vec3(-(hx - h0) / e * bump, 1.0, -(hz - h0) / e * bump));
            vec3 bv = normalize((viewMatrix * vec4(bw, 0.0)).xyz);
            vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
            normal = normalize(normal + (bv - up));
          }`);
    };
    tm.customProgramCacheKey = () => 'terrain-v3';
    this.terrain = new THREE.Mesh(g, tm);
    this.terrain.receiveShadow = true;
    this.scene.add(this.terrain);
    // deep sea floor beyond the terrain patch
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000), mat('#3f7f8c'));
    floor.rotation.x = -Math.PI / 2; floor.position.y = -7.2; this.scene.add(floor);
  }

  // drifting clouds
  buildClouds() {
    const rng = mulberry32(this.seed ^ 0xc10d);
    const cm = new THREE.MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.92, emissive: '#555', fog: false });
    this.clouds = [];
    for (let k = 0; k < 36; k++) {
      const cl = new THREE.Group();
      const n = 4 + Math.floor(rng() * 5);
      for (let i = 0; i < n; i++) {
        const b = new THREE.Mesh(GEO.blob(1), cm);
        b.position.set((i - n / 2) * 7 + rng() * 4, rng() * 3, (rng() - 0.5) * 8);
        b.scale.set(7 + rng() * 6, 4 + rng() * 3, 6 + rng() * 5);
        cl.add(b);
      }
      const a = rng() * Math.PI * 2, r = 80 + rng() * 720;
      bakeGroup(cl);
      cl.position.set(Math.cos(a) * r, 70 + rng() * 40, Math.sin(a) * r);
      this.scene.add(cl); this.clouds.push(cl);
    }
  }

  buildOcean() {
    // bake the island's height into a texture so the water knows how deep it is everywhere
    const HN = 384, HS = 900;
    const hd = new Uint8Array(HN * HN * 4);
    for (let j = 0; j < HN; j++) for (let i = 0; i < HN; i++) {
      const x = (i + 0.5) / HN * HS - HS / 2, z = (j + 0.5) / HN * HS - HS / 2;
      const v = Math.max(0, Math.min(255, Math.round((this.h(x, z) + 8) / 24 * 255)));
      const o = (j * HN + i) * 4; hd[o] = v; hd[o + 1] = v; hd[o + 2] = v; hd[o + 3] = 255;
    }
    const htex = new THREE.DataTexture(hd, HN, HN, THREE.RGBAFormat);
    htex.magFilter = THREE.LinearFilter; htex.minFilter = THREE.LinearFilter; htex.needsUpdate = true;
    const g = new THREE.PlaneGeometry(2000, 2000, 160, 160);
    g.rotateX(-Math.PI / 2);
    this.oceanUniforms = {
      uTime: { value: 0 }, uHeight: { value: htex }, uRough: { value: 0 }, uLight: { value: 1 },
      uSkyTop: { value: new THREE.Color('#2f7fd6') }, uSkyHor: { value: new THREE.Color('#cde9f7') },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color('#fff1c4') }, uDay: { value: 1 },
    };
    const m = new THREE.MeshPhongMaterial({ color: '#ffffff', transparent: true, opacity: 0.85, shininess: 220, specular: '#ffffff' });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.oceanUniforms);
      sh.vertexShader = 'uniform float uTime;\nuniform float uRough;\nvarying vec3 vWorldP;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = modelMatrix * vec4(position, 1.0);
         float amp = 1.0 + uRough * 2.2;
         float shoreK = smoothstep(${(ISLAND_R * 0.9).toFixed(1)}, ${(ISLAND_R * 1.15).toFixed(1)}, length(wp.xz)) * 0.7 + 0.3;
         transformed.y += (sin(wp.x * 0.15 + uTime * 1.3) * 0.18 + cos(wp.z * 0.12 + uTime * 1.1) * 0.18 + sin(wp.x * 0.5 + wp.z * 0.4 + uTime * 2.2) * 0.05) * amp * shoreK;
         vWorldP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.fragmentShader = `varying vec3 vWorldP;
        uniform float uTime; uniform float uRough; uniform float uLight; uniform float uDay;
        uniform sampler2D uHeight; uniform vec3 uSkyTop; uniform vec3 uSkyHor; uniform vec3 uSunDir; uniform vec3 uSunCol;
        float oHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float oNoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(oHash(i), oHash(i+vec2(1,0)), f.x), mix(oHash(i+vec2(0,1)), oHash(i+vec2(1,1)), f.x), f.y); }
        vec2 waveSlope(vec2 p, float t, float k){
          vec2 d = vec2(0.0);
          d += vec2(0.8,0.6)   * cos(dot(p, vec2(0.8,0.6))   * 0.9 + t*1.5) * 0.10;
          d += vec2(-0.5,0.85) * cos(dot(p, vec2(-0.5,0.85)) * 1.7 + t*2.1) * 0.08;
          d += vec2(0.95,-0.3) * cos(dot(p, vec2(0.95,-0.3)) * 2.9 + t*2.7) * 0.06;
          d += vec2(-0.7,-0.7) * cos(dot(p, vec2(-0.7,-0.7)) * 4.6 + t*3.4) * 0.045;
          d += vec2(0.2,0.98)  * cos(dot(p, vec2(0.2,0.98))  * 7.3 + t*4.3) * 0.03;
          d += vec2(-0.9,0.4)  * cos(dot(p, vec2(-0.9,0.4))  * 11.0 + t*5.1) * 0.02;
          // irregular chop so the sparkles don't line up in a grid
          vec2 q1 = p * 0.55 + vec2(t * 0.35, -t * 0.22), q2 = p * 1.9 - vec2(t * 0.6, t * 0.45);
          float e = 0.15;
          float a0 = oNoise(q1), b0 = oNoise(q2);
          d += vec2(oNoise(q1 + vec2(e, 0.0)) - a0, oNoise(q1 + vec2(0.0, e)) - a0) / e * 0.09;
          d += vec2(oNoise(q2 + vec2(e, 0.0)) - b0, oNoise(q2 + vec2(0.0, e)) - b0) / e * 0.05;
          return d * k;
        }
        float seaDepth(vec2 xz, float y){
          vec2 huv = xz / ${HS.toFixed(1)} + 0.5;
          float th = (huv.x < 0.0 || huv.x > 1.0 || huv.y < 0.0 || huv.y > 1.0) ? -8.0 : texture2D(uHeight, huv).r * 24.0 - 8.0;
          return y - th;
        }
      ` + sh.fragmentShader
        .replace('vec4 diffuseColor = vec4( diffuse, opacity );',
        `float depth = max(0.0, seaDepth(vWorldP.xz, vWorldP.y));
         float od = length(vWorldP.xz);
         float farK = smoothstep(${(ISLAND_R * 1.05).toFixed(1)}, ${(ISLAND_R * 1.6).toFixed(1)}, od);
         depth = max(depth, farK * 12.0);
         vec3 shallow = vec3(0.30, 0.80, 0.72), mid = vec3(0.04, 0.46, 0.58), deep = vec3(0.01, 0.12, 0.30);
         vec3 oc = mix(shallow, mid, smoothstep(0.0, 2.2, depth));
         oc = mix(oc, deep, smoothstep(2.2, 8.0, depth));
         oc = mix(oc, oc * vec3(0.7, 0.8, 0.85), uRough * 0.6);
         vec4 diffuseColor = vec4(oc, mix(0.45, 0.93, smoothstep(0.0, 4.5, depth)));`)
        .replace('#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
         vec2 sl = waveSlope(vWorldP.xz, uTime, (1.0 + uRough * 1.5) * mix(0.35, 1.0, smoothstep(0.0, 3.0, depth)));
         vec3 wN = normalize(vec3(-sl.x, 1.0, -sl.y));
         normal = normalize((viewMatrix * vec4(wN, 0.0)).xyz);`)
        .replace('#include <opaque_fragment>',
        `vec3 V = normalize(cameraPosition - vWorldP);
         float fres = 0.02 + 0.98 * pow(1.0 - max(dot(wN, V), 0.0), 5.0);
         vec3 R = reflect(-V, wN); R.y = abs(R.y);
         vec3 skyR = mix(uSkyHor, uSkyTop, pow(R.y, 0.55));
         float sd = max(dot(R, normalize(uSunDir)), 0.0);
         vec3 glint = uSunCol * (pow(sd, 900.0) * 14.0 + pow(sd, 120.0) * 0.6) * uDay;
         outgoingLight = mix(outgoingLight, skyR, clamp(fres * 0.85, 0.0, 1.0)) + glint;
         diffuseColor.a = clamp(diffuseColor.a + fres * 0.35, 0.0, 1.0);
         // white foam where waves break on the sand, and the odd whitecap out at sea
         float n1 = oNoise(vWorldP.xz * 0.35 + vec2(uTime * 0.25, -uTime * 0.18));
         float n2 = oNoise(vWorldP.xz * 1.3 - vec2(uTime * 0.4, uTime * 0.3));
         float band = sin(depth * 7.0 - uTime * 1.8 + n1 * 4.0) * 0.5 + 0.5;
         float foam = smoothstep(0.9, 0.0, depth) * smoothstep(0.45, 0.95, band * 0.7 + n2 * 0.5);
         foam += smoothstep(0.22, 0.0, depth) * 0.9;
         float caps = smoothstep(0.82, 0.98, oNoise(vWorldP.xz * 0.06 + uTime * 0.05) * 0.6 + n2 * 0.55) * smoothstep(3.0, 9.0, depth) * (0.25 + uRough * 0.9);
         foam = clamp(foam + caps, 0.0, 1.0);
         outgoingLight = mix(outgoingLight, vec3(0.92, 0.96, 1.0) * (0.25 + 0.75 * uLight), foam * 0.85);
         diffuseColor.a = max(diffuseColor.a, foam * 0.95);
         #include <opaque_fragment>`);
    };
    m.customProgramCacheKey = () => 'ocean-v3';
    this.ocean = new THREE.Mesh(g, m);
    this.ocean.receiveShadow = true;
    this.scene.add(this.ocean);
    // foam ring at the shoreline
    const pts = [];
    for (let k = 0; k <= 200; k++) { const a = k / 200 * Math.PI * 2; const R = coastRadius(a, this.seed); pts.push(new THREE.Vector3(Math.cos(a) * R, 0.06, Math.sin(a) * R)); }
    // a ribbon of foam that laps back and forth on the beach
    const fpos = [], fuv = [], fidx = [];
    const steps = 360;
    for (let k = 0; k <= steps; k++) {
      const a = k / steps * Math.PI * 2, R = coastRadius(a, this.seed);
      const c = Math.cos(a), sn = Math.sin(a);
      fpos.push(c * (R - 2.2), 0.07, sn * (R - 2.2), c * (R + 2.2), 0.07, sn * (R + 2.2));
      fuv.push(k / 6, 0, k / 6, 1);
      if (k) { const o = (k - 1) * 2; fidx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); }
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.Float32BufferAttribute(fpos, 3)); fg.setAttribute('uv', new THREE.Float32BufferAttribute(fuv, 2)); fg.setIndex(fidx);
    const ftex = (() => {
      const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const x = cv.getContext('2d');
      for (let k = 0; k < 220; k++) { x.fillStyle = `rgba(255,255,255,${0.25 + Math.random() * 0.6})`; const yy = 20 + Math.random() * 26; x.fillRect(Math.random() * 128, yy, 4 + Math.random() * 18, 1 + Math.random() * 3); }
      const g2 = x.createLinearGradient(0, 0, 0, 64); g2.addColorStop(0, 'rgba(0,0,0,1)'); g2.addColorStop(0.35, 'rgba(0,0,0,0)'); g2.addColorStop(0.7, 'rgba(0,0,0,0)'); g2.addColorStop(1, 'rgba(0,0,0,1)');
      x.globalCompositeOperation = 'destination-out'; x.fillStyle = g2; x.fillRect(0, 0, 128, 64);
      const t = new THREE.CanvasTexture(cv); t.wrapS = THREE.RepeatWrapping; return t;
    })();
    this.foamTex = ftex;
    this.foam = new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ map: ftex, transparent: true, opacity: 0.85, depthWrite: false }));
    this.foam.renderOrder = 2; this.foam.visible = false;
    this.scene.add(this.foam);
  }

  // ---------- streams ----------
  buildRivers() {
    const tex = (() => {
      const c = document.createElement('canvas'); c.width = 64; c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#3f9fd8'; g.fillRect(0, 0, 64, 128);
      for (let k = 0; k < 26; k++) { g.fillStyle = `rgba(255,255,255,${0.15 + Math.random() * 0.3})`; g.fillRect(Math.random() * 60, Math.random() * 128, 2 + Math.random() * 8, 2 + Math.random() * 10); }
      const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
    })();
    this.riverTex = tex;
    const m = new THREE.MeshLambertMaterial({ map: tex, color: '#9fd6ff', transparent: true, opacity: 0.85, depthWrite: false });
    this.deco = [];
    this.buildPonds(m);
    this.buildBirds();
    for (const { pts } of riverPaths(this.seed)) {
      const pos = [], uv = [], idx = [];
      let dist = 0;
      pts.forEach((p, k) => {
        const a = pts[Math.max(0, k - 1)], b = pts[Math.min(pts.length - 1, k + 1)];
        let dx = b.x - a.x, dz = b.z - a.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const w = p.w + (p.w < 0.6 ? 0.55 : 1.05), y = Math.max(p.wl, -0.05);
        if (k) dist += Math.hypot(p.x - pts[k - 1].x, p.z - pts[k - 1].z);
        pos.push(p.x - dz * w, y, p.z + dx * w, p.x + dz * w, y, p.z - dx * w);
        uv.push(0, dist / 6, 1, dist / 6);
        if (k) { const o = (k - 1) * 2; idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.renderOrder = 1;
      this.scene.add(mesh);
      // a few stepping stones and reeds along the banks
      const rng = mulberry32(Math.round(pts[0].x * 100));
      pts.forEach((p, k) => {
        if (k % 9 === 4) {
          const st = new THREE.Mesh(GEO.rock(0.45), mat('#8f8f88', { flatShading: true }));
          if (p.w < 0.8) return;
          st.position.set(p.x, p.wl - 0.1, p.z); st.scale.set(1.3, 0.6, 1.1); st.castShadow = true; this.deco.push(st);
        }
        if (k % 3 === 0 && baseHeight(p.x, p.z, this.seed) > 0.8) {
          const side = rng() < 0.5 ? -1 : 1, b = pts[Math.min(pts.length - 1, k + 1)];
          let dx = b.x - p.x, dz = b.z - p.z; const l = Math.hypot(dx, dz) || 1;
          const off = (p.w + 1.6) * side, rx = p.x - dz / l * off, rz = p.z + dx / l * off;
          const reed = new THREE.Mesh(GEO.grass(), mat('#6f9a3a', { flatShading: true, side: THREE.DoubleSide }));
          reed.position.set(rx, this.h(rx, rz) - 0.1, rz); reed.scale.set(1.4, 2.2, 1.4); this.deco.push(reed);
        }
      });
    }
    this.decoMeshes = mergeStatic(this.scene, this.deco); this.deco = null;
  }

  buildPonds(m) {
    for (const p of pondList(this.seed)) {
      const disc = new THREE.Mesh(new THREE.CircleGeometry(p.r + 1.2, 28), m);
      disc.rotation.x = -Math.PI / 2; disc.position.set(p.x, p.wl, p.z); disc.renderOrder = 1;
      this.scene.add(disc);
      // lily pads and cattails
      const rng = mulberry32(Math.round(p.x * 31 + p.z));
      for (let k = 0; k < 5; k++) {
        const a = rng() * 6.28, r = rng() * p.r * 0.7;
        const pad = new THREE.Mesh(new THREE.CircleGeometry(0.45 + rng() * 0.3, 8, 0.3, 5.6), mat('#3f9b3a', { side: THREE.DoubleSide }));
        pad.rotation.x = -Math.PI / 2; pad.position.set(p.x + Math.cos(a) * r, p.wl + 0.03, p.z + Math.sin(a) * r); this.deco.push(pad);
        if (k < 2) { const fl = new THREE.Mesh(GEO.flower(), mat('#ffc9de', { flatShading: true })); fl.position.set(pad.position.x, p.wl - 0.35, pad.position.z); this.deco.push(fl); }
      }
      for (let k = 0; k < 9; k++) {
        const a = rng() * 6.28, r = p.r + 0.6 + rng() * 0.8;
        const reed = new THREE.Mesh(GEO.grass(), mat('#6f9a3a', { flatShading: true, side: THREE.DoubleSide }));
        const rx = p.x + Math.cos(a) * r, rz = p.z + Math.sin(a) * r;
        reed.position.set(rx, this.h(rx, rz) - 0.1, rz); reed.scale.set(1.5, 2.6, 1.5); this.deco.push(reed);
      }
    }
  }

  // birds circling over the island
  buildBirds() {
    const rng = mulberry32(this.seed ^ 0xb1d);
    const wingGeo = new THREE.BufferGeometry();
    wingGeo.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.3, -1.1, 0.2, -0.2, 0, 0, -0.3, 0, 0, 0.3, 1.1, 0.2, -0.2, 0, 0, -0.3], 3));
    wingGeo.computeVertexNormals();
    const bm = new THREE.MeshBasicMaterial({ color: '#2b2b2b', side: THREE.DoubleSide });
    this.birds = [];
    for (let f = 0; f < 4; f++) {
      const cx = (rng() - 0.5) * 460, cz = (rng() - 0.5) * 460, rad = 30 + rng() * 70, h = 35 + rng() * 25, sp = 0.15 + rng() * 0.1;
      for (let k = 0; k < 5; k++) {
        const b = new THREE.Mesh(wingGeo, bm); b.scale.setScalar(0.9 + rng() * 0.4);
        this.scene.add(b);
        this.birds.push({ b, cx, cz, rad: rad + k * 2.5, h: h + rng() * 4, sp, ph: k * 0.12 + rng() * 0.05 });
      }
    }
    this.updateBirds = (dt, t) => {
      for (const o of this.birds) {
        const a = t * o.sp + o.ph;
        o.b.position.set(o.cx + Math.cos(a) * o.rad, o.h + Math.sin(t * 0.7 + o.ph * 9) * 2, o.cz + Math.sin(a) * o.rad);
        o.b.rotation.set(0, -a, 0);
        o.b.scale.y = 0.5 + Math.abs(Math.sin(t * 7 + o.ph * 20)) * 0.9;
        o.b.visible = !this.isNight;
      }
    };
  }

  // ---------- the tidal wave ----------
  buildWave() {
    const g = new THREE.Group();
    const water = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, 40, 4, 1), new THREE.MeshPhongMaterial({ color: '#1667b8', transparent: true, opacity: 0.85, flatShading: true, shininess: 60 }));
    const foam = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: '#f2fbff' }));
    const front = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshPhongMaterial({ color: '#3a9be0', transparent: true, opacity: 0.7 }));
    g.add(water, foam, front);
    g.visible = false;
    this.waveMesh = g; this.waveParts = { water, foam, front };
    this.scene.add(g);
  }
  updateWave(w, dt, t) {
    const g = this.waveMesh;
    if (!w) { g.visible = false; this.waveS = null; return; }
    if (this.waveS == null || Math.abs(this.waveS - w.s) > 8) this.waveS = w.s;
    const speed = (w.s1 - w.s0) / 28;
    this.waveS += speed * dt;
    this.waveS += (w.s - this.waveS) * Math.min(1, dt * 3);
    g.visible = true;
    const H = w.height * CELL + 14;  // towering front
    const F = w.height * CELL + 3.5; // flood water behind it
    const width = 1200;
    const { water, foam, front } = this.waveParts;
    water.scale.set(width, F + 3, 30); water.position.set(0, (F + 3) / 2 - 3, -17);
    front.scale.set(width, H + 3, 5); front.position.set(0, (H + 3) / 2 - 3, 0);
    foam.scale.set(width, 1.4, 6.5); foam.position.set(0, H + Math.sin(t * 6) * 0.25, 1.2);
    g.position.set(w.vx * this.waveS, 0, w.vz * this.waveS);
    g.rotation.y = Math.atan2(w.vx, w.vz);
    // spray particles along the front
    if (Math.random() < 0.8) {
      const side = (Math.random() - 0.5) * 400;
      const px = g.position.x + Math.cos(g.rotation.y) * side, pz = g.position.z - Math.sin(g.rotation.y) * side;
      this.particles.burst(px, H, pz, '#ffffff', 4, 5, 0.6);
    }
  }

  // ---------- resource nodes (instanced) ----------
  nodeParts(type) {
    const P = (geo, color, x, y, z, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) => ({
      geo, mat: typeof color !== 'string' ? color : geo.userData?.sway ? swayMat(color, { flatShading: !geo.userData?.soft }, 'leaf', geo.userData.sway)
        : mat(color, { flatShading: geo.userData?.soft ? false : true }),
      local: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz)),
      tint: typeof color === 'string' && /^#[2-5]/.test(color) === false,
    });
    const G = GEO;
    const bark = '#6b4a2f', barkDark = '#5a3d26';
    switch (type) {
      case 'small_tree': return [
        P(G.trunk(0.16, 0.3, 3.4), bark, 0, 1.7, 0),
        P(G.cyl(0.06, 0.1, 1.2), bark, 0.35, 2.6, 0, 0, 0, -0.9),
        P(G.blob(1.35), '#3a823a', 0, 3.9, 0, 0.3, 0.2, 0.1),
        P(G.blob(1.05), '#469444', 0.75, 3.4, 0.35, 0.5),
        P(G.blob(0.95), '#367c36', -0.6, 4.4, -0.3, 0.2, 1.1),
        P(G.cards(1.55, 18, 11), leafCardMat('#7fb85a'), 0.05, 4.1, 0.05),
      ];
      case 'big_tree': return [
        P(G.trunk(0.45, 0.85, 7.5), barkDark, 0, 3.75, 0),
        P(G.cyl(0.25, 0.5, 1.6), barkDark, 0.75, 0.5, 0, 0, 0, -1.1),
        P(G.cyl(0.25, 0.5, 1.6), barkDark, -0.55, 0.5, 0.55, 0.9, 0, 0.7),
        P(G.cyl(0.25, 0.45, 1.5), barkDark, -0.2, 0.5, -0.75, -1.0, 0, 0),
        P(G.cyl(0.14, 0.25, 3.2), barkDark, 1.3, 6.2, 0, 0, 0, -0.9),
        P(G.cyl(0.14, 0.25, 3.0), barkDark, -1.1, 6.6, 0.5, 0.4, 0, 0.9),
        P(G.blob(2.6), '#2f7a35', 0, 8.6, 0, 0.2),
        P(G.blob(2.1), '#3b8c3d', 2.3, 7.6, 0.6, 0.7, 0.4),
        P(G.blob(2.0), '#2a6e31', -2.1, 7.9, 0.9, 0.3, 1.2),
        P(G.blob(1.9), '#358541', 0.4, 7.5, -2.1, 1.1),
        P(G.blob(1.7), '#44994a', 0.2, 10.4, 0.3, 0.6, 0.8),
        P(G.cards(2.9, 22, 21), leafCardMat('#6aa64e'), 0, 8.5, 0),
        P(G.cards(2.2, 14, 22), leafCardMat('#7cb35a'), 2.2, 7.6, 0.6),
        P(G.cards(2.1, 14, 23), leafCardMat('#669e4a'), -2.0, 7.9, 0.9),
      ];
      case 'palm': {
        const parts = [];
        // curved, ringed trunk
        let x = 0, y = 0;
        for (let k = 0; k < 6; k++) {
          const tilt = 0.06 + k * 0.045, h = 1.15;
          const cx = x + Math.sin(tilt) * h / 2, cy = y + Math.cos(tilt) * h / 2;
          parts.push(P(G.trunk(0.2, 0.26, h), k % 2 ? '#a07a4f' : '#8c6a44', cx, cy, 0, 0, 0, -tilt));
          x += Math.sin(tilt) * h; y += Math.cos(tilt) * h;
        }
        // drooping fronds: an upward part and a hanging tip
        for (let k = 0; k < 8; k++) {
          const a = k / 8 * Math.PI * 2 + 0.2;
          const c = Math.cos(a), s2 = Math.sin(a);
          parts.push(P(G.frond(), k % 2 ? '#3f9e44' : '#4caf50', x + c * 1.0, y + 0.25, s2 * 1.0, 0, -a, 0.25));
          parts.push(P(G.frond(), k % 2 ? '#36893b' : '#43a047', x + c * 2.6, y - 0.35, s2 * 2.6, 0, -a, -0.55, 0.85, 1, 0.9));
        }
        parts.push(P(G.ball(0.26), '#5d3e1e', x + 0.25, y - 0.35, 0.2), P(G.ball(0.26), '#6b4a26', x - 0.15, y - 0.4, 0.3), P(G.ball(0.25), '#5d3e1e', x + 0.05, y - 0.38, -0.3));
        return parts;
      }
      case 'pine': return [
        P(G.trunk(0.22, 0.42, 7), '#5b3d24', 0, 3.5, 0),
        P(G.cone(2.6, 3.4), '#1f5c34', 0, 3.6, 0),
        P(G.cone(2.1, 3.0), '#24683b', 0, 5.4, 0),
        P(G.cone(1.6, 2.6), '#2a7442', 0, 7.0, 0),
        P(G.cone(1.0, 2.0), '#317d49', 0, 8.5, 0),
      ];
      case 'bush': return [
        P(G.blob(0.85), '#2f7d32', 0, 0.6, 0, 0.3),
        P(G.blob(0.7), '#388e3c', 0.6, 0.5, 0.3, 0.8),
        P(G.blob(0.65), '#2e7031', -0.55, 0.55, -0.2, 1.2),
        P(G.blob(0.55), '#43a047', 0.1, 1.15, -0.1, 0.5),
        P(G.cards(0.95, 12, 31), leafCardMat('#79b55a'), 0, 0.75, 0),
        ...[[0.6, 0.9, 0.55], [-0.5, 0.95, 0.5], [0.2, 1.4, 0.4], [0.85, 0.6, -0.2], [-0.75, 0.7, -0.45], [-0.1, 0.8, 0.85], [0.4, 1.1, -0.6], [-0.3, 1.3, -0.3]]
          .map(([bx, by, bz], k) => P(G.ball(0.13), k % 3 === 0 ? '#c92a2a' : '#3b5bdb', bx, by, bz)),
      ];
      case 'leaf_bush': {
        const parts = [P(G.blob(0.55), '#4caf50', 0, 0.45, 0, 0.4)];
        for (let k = 0; k < 9; k++) {
          const a = k / 9 * Math.PI * 2;
          parts.push(P(G.leaf(), k % 2 ? '#5cb85c' : '#66bb6a', Math.cos(a) * 0.55, 0.45, Math.sin(a) * 0.55, 0, -a, 0.55 + (k % 3) * 0.12));
        }
        for (let k = 0; k < 4; k++) {
          const a = k / 4 * Math.PI * 2 + 0.4;
          parts.push(P(G.leaf(), '#7cc576', Math.cos(a) * 0.3, 0.8, Math.sin(a) * 0.3, 0, -a, 1.05, 0.7, 1, 0.7));
        }
        return parts;
      }
      case 'rock': return [P(G.rock(0.45), '#8d8d88', 0, 0.22, 0, 0.3, 0.4, 0, 1.2, 0.7, 1), P(G.rock(0.3), '#9e9e98', 0.6, 0.15, 0.3, 0.8, 1), P(G.rock(0.28), '#7c7c77', -0.45, 0.12, -0.35, 0.2, 2)];
      case 'boulder': return [
        P(G.rock(1.55), '#85857f', 0, 1.0, 0, 0.2, 0.5, 0.1, 1.1, 0.8, 1),
        P(G.rock(0.85), '#93938d', 1.25, 0.5, 0.6, 0.6, 1.2),
        P(G.rock(0.6), '#7a7a74', -1.1, 0.35, -0.7, 1.1),
        P(G.blob(0.9), '#5a8f3c', 0.1, 1.95, 0.1, 0, 0, 0, 1.3, 0.35, 1.1),
      ];
      case 'coal_ore': return [P(G.rock(1.15), '#55534f', 0, 0.8, 0, 0.4, 0.2), P(G.box(0.38), '#111', 0.7, 1.0, 0.55, 0.5, 0.3), P(G.box(0.3), '#1a1a1a', -0.6, 1.3, 0.45, 0.2, 0.8), P(G.box(0.32), '#111', 0.1, 1.7, -0.6, 0.9, 0.4), P(G.box(0.26), '#161616', -0.3, 0.6, -0.85, 0.3)];
      case 'iron_ore': return [P(G.rock(1.25), '#6c6a66', 0, 0.85, 0, 0.3, 0.7), P(G.box(0.36), '#e0a77a', 0.72, 1.0, 0.55, 0.4, 0.2), P(G.box(0.3), '#d89060', -0.6, 1.4, 0.45, 0.8), P(G.box(0.32), '#e8b48a', 0.1, 1.8, -0.6, 0.3, 0.9), P(G.box(0.26), '#cf8a5a', -0.4, 0.6, -0.9, 0.6)];
    }
    return [];
  }
  // Every tree/rock kind is baked into a couple of merged shapes (one per material type),
  // drawn with instancing per 120 m patch of the island. Close patches get the full-detail
  // shape, far patches a simpler one, and patches past the fog aren't drawn at all.
  nodeKinds(type) {
    this.kindCache ||= {};
    if (this.kindCache[type]) return this.kindCache[type];
    const kinds = new Map(), farParts = [];
    const parts = this.nodeParts(type);
    const sizes = parts.map((p) => {
      if (!p.geo.boundingSphere) p.geo.computeBoundingSphere();
      const sc = new THREE.Vector3().setFromMatrixScale(p.local);
      return p.geo.boundingSphere.radius * Math.max(sc.x, sc.y, sc.z);
    });
    const biggest = Math.max(...sizes);
    parts.forEach((p, i) => {
      const key = materialKey(p.mat);
      if (!kinds.has(key)) kinds.set(key, { mat: vcMaterial(p.mat), geos: [] });
      const g = prepGeometry(p.geo, p.local, p.mat.color);
      kinds.get(key).geos.push(g);
      // the far-away version keeps only the big shapes, all in one plain material
      if (p.mat.customProgramCacheKey?.() !== 'leafcard' && sizes[i] >= Math.min(0.42, biggest * 0.45)) farParts.push(g);
    });
    const out = { near: [...kinds.values()].map(k => ({ mat: k.mat, geo: mergeGeometries(k.geos, false) })),
      far: farParts.length ? mergeGeometries(farParts, false) : null, farMat: FAR_MAT() };
    this.kindCache[type] = out;
    return out;
  }
  setNodes(list) {
    const CH = 120;
    this.nodeChunks ||= [];
    const byType = {};
    for (const n of list) (byType[n.type] ||= []).push(n);
    const col = new THREE.Color();
    for (const type in byType) {
      const kinds = this.nodeKinds(type);
      const chunks = new Map();
      for (const n of byType[type]) {
        const key = Math.floor(n.x / CH) + ',' + Math.floor(n.z / CH);
        if (!chunks.has(key)) chunks.set(key, { cx: (Math.floor(n.x / CH) + 0.5) * CH, cz: (Math.floor(n.z / CH) + 0.5) * CH, list: [], near: [], far: [], same: [], all: [] });
        chunks.get(key).list.push(n);
      }
      for (const ch of chunks.values()) {
        const cnt = ch.list.length;
        const sphere = new THREE.Sphere(new THREE.Vector3(ch.cx, 6, ch.cz), CH * 0.72 + 14);
        const make = (geo, mat, cast) => {
          const im = new THREE.InstancedMesh(geo, mat, cnt);
          im.castShadow = cast; im.receiveShadow = true; im.boundingSphere = sphere.clone();
          ch.list.forEach((n, i) => {
            const r = hashRand(n.x * 3.1 + n.z * 1.7);
            im.setColorAt(i, col.setScalar(0.86 + r * 0.24));
          });
          this.scene.add(im); ch.all.push(im);
          return im;
        };
        for (const k of kinds.near) ch.near.push(make(k.geo, k.mat, true));
        if (kinds.far) ch.far.push(make(kinds.far, kinds.farMat, false));
        ch.list.forEach((n, idx) => {
          n.idx = idx; n.chunk = ch;
          const r = hashRand(n.x * 13.1 + n.z * 7.7);
          n.base = new THREE.Matrix4().compose(new THREE.Vector3(n.x, this.h(n.x, n.z) - 0.05, n.z),
            new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r * 6.28, 0)), new THREE.Vector3().setScalar(0.85 + r * 0.3));
          this.nodes.set(n.id, n);
          this.writeNode(n);
        });
        this.nodeChunks.push(ch);
      }
    }
    this.nodeVisT = 0;
  }
  // show the detailed trees close by, simple ones further out, nothing past the fog
  updateNodeLod(force = false) {
    if (!this.camPos || !this.nodeChunks) return;
    const q = this.quality || { near: 125, far: 470 };
    for (const ch of this.nodeChunks) {
      const d = Math.hypot(ch.cx - this.camPos.x, ch.cz - this.camPos.z) - 120 * 0.71;
      const near = d < q.near, far = d < q.far;
      for (const m of ch.near) m.visible = near;
      for (const m of ch.far) m.visible = !near && far;
      for (const m of ch.same) m.visible = far;
    }
  }
  writeNode(n, extra = null) {
    const m4 = this._wm || (this._wm = new THREE.Matrix4());
    if (!n.alive) m4.makeScale(0, 0, 0);
    else if (extra) m4.multiplyMatrices(n.base, extra);
    else m4.copy(n.base);
    for (const im of n.chunk.all) { im.setMatrixAt(n.idx, m4); im.instanceMatrix.needsUpdate = true; }
  }
  setNodeAlive(id, alive, shake) {
    const n = this.nodes.get(id);
    if (!n) return;
    if (n.alive !== alive) {
      n.alive = alive; this.writeNode(n);
      if (!alive) this.particles.burst(n.x, this.h(n.x, n.z) + 1.5, n.z, n.type.includes('ore') || n.type.includes('rock') || n.type === 'boulder' ? '#8d8d88' : '#3fa34d', 14, 5);
    }
    if (shake) this.shakes.set(id, 0.35);
  }
  updateShakes(dt) {
    for (const [id, t] of this.shakes) {
      const n = this.nodes.get(id);
      const left = t - dt;
      if (!n || left <= 0) { this.shakes.delete(id); if (n) this.writeNode(n); continue; }
      this.shakes.set(id, left);
      this.writeNode(n, new THREE.Matrix4().makeRotationZ(Math.sin(left * 50) * 0.06));
    }
  }

  // ---------- building blocks (instanced) ----------
  setBlock(b) { this.blocks.set(cellKey(b.i, b.j, b.l), b); this.blocksDirty = true; }
  removeBlock(key) { this.blocks.delete(key); this.blocksDirty = true; }
  blockY(b) { return cellBase(b.i, b.j, this.seed) + b.l * CELL; }
  rebuildBlocks() {
    if (!this.blocksDirty) return;
    this.blocksDirty = false;
    const groups = {};
    for (const [key, b] of this.blocks) (groups[b.type] ||= []).push([key, b]);
    const m4 = new THREE.Matrix4(); const col = new THREE.Color();
    const maxHp = { wood_block: 100, stone_block: 250, iron_block: 500, thatch_roof: 60 };
    for (const type of ['wood_block', 'stone_block', 'iron_block', 'thatch_roof', 'bedrock']) {
      const arr = groups[type] || [];
      let im = this.blockMeshes[type];
      if (!im || im.instanceMatrix.count < arr.length) {
        if (im) { this.scene.remove(im); im.dispose(); }
        im = new THREE.InstancedMesh(type === 'thatch_roof' ? box(CELL * 1.08, 0.45, CELL * 1.08) : box(CELL, CELL, CELL), BLOCK_MATS[type], Math.max(64, arr.length * 2));
        im.castShadow = true; im.receiveShadow = true; im.userData.blockType = type;
        im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(im.instanceMatrix.count * 3).fill(1), 3);
        this.blockMeshes[type] = im; this.scene.add(im);
      }
      im.userData.keys = [];
      arr.forEach(([key, b], k) => {
        m4.makeTranslation(cellCenter(b.i), this.blockY(b) + (type === 'thatch_roof' ? CELL - 0.22 : CELL / 2), cellCenter(b.j));
        im.setMatrixAt(k, m4);
        const frac = maxHp[type] ? Math.max(0, b.hp / maxHp[type]) : 1;
        col.setRGB(1, 1, 1).lerp(new THREE.Color('#6b4a3a'), (1 - frac) * 0.7);
        im.setColorAt(k, col);
        im.userData.keys[k] = key;
      });
      im.count = arr.length;
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.computeBoundingSphere();
      im.computeBoundingBox?.();
    }
  }
  blockMeshList() { return Object.values(this.blockMeshes); }

  // Top surface you can stand on at (x,z) for something whose feet are at y
  standHeight(x, z, feetY) {
    let top = Math.max(this.h(x, z), -1.0);
    const i = toCell(x), j = toCell(z);
    for (let l = 0; l < 10; l++) {
      const b = this.blocks.get(cellKey(i, j, l));
      if (!b) continue;
      const y0 = this.blockY(b), y1 = y0 + CELL;
      if (y1 <= feetY + 0.6) top = Math.max(top, y1);
    }
    return top;
  }
  // Is this point inside a building block or cave rock?
  pointInBlock(x, y, z) {
    const i = toCell(x), j = toCell(z);
    const l = Math.floor((y - cellBase(i, j, this.seed)) / CELL);
    return l >= 0 && this.blocks.has(cellKey(i, j, l));
  }
  // Does a body (radius r, feet y, height hgt) at (x,z) hit a block?
  collides(x, z, feetY, r = 0.35, hgt = 1.7) {
    const i0 = toCell(x - r), i1 = toCell(x + r), j0 = toCell(z - r), j1 = toCell(z + r);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      for (let l = 0; l < 10; l++) {
        const b = this.blocks.get(cellKey(i, j, l));
        if (!b) continue;
        const y0 = this.blockY(b), y1 = y0 + CELL;
        if (y1 > feetY + 0.6 && y0 < feetY + hgt) return true;
      }
    }
    return false;
  }

  // ---------- tornado ----------
  updateTornado(tw, dt, t) {
    if (!this.twister) {
      const g = new THREE.Group();
      const m1 = new THREE.MeshLambertMaterial({ color: '#8a8478', transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false });
      const m2 = new THREE.MeshLambertMaterial({ color: '#6f6a60', transparent: true, opacity: 0.45, side: THREE.DoubleSide, depthWrite: false });
      this.twParts = [];
      for (let k = 0; k < 9; k++) {
        const y = k * 4.2, r0 = 1.2 + k * 1.15, r1 = 1.6 + (k + 1) * 1.15;
        const c = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, 4.4, 14, 1, true), k % 2 ? m1 : m2);
        c.position.y = y + 2.2; g.add(c); this.twParts.push(c);
      }
      g.visible = false; this.scene.add(g); this.twister = g; this.twPos = null;
    }
    const g = this.twister;
    if (!tw) { g.visible = false; this.twPos = null; return; }
    if (!this.twPos) this.twPos = new THREE.Vector3(tw.x, 0, tw.z);
    this.twPos.x += (tw.x - this.twPos.x) * Math.min(1, dt * 3); this.twPos.z += (tw.z - this.twPos.z) * Math.min(1, dt * 3);
    g.visible = true;
    g.position.set(this.twPos.x, Math.max(this.h(this.twPos.x, this.twPos.z), 0) - 0.5, this.twPos.z);
    this.twParts.forEach((c, k) => { c.rotation.y = t * (4 - k * 0.25); c.position.x = Math.sin(t * 1.3 + k * 0.6) * k * 0.25; });
    // dirt, leaves and sticks spinning around the bottom
    for (let k = 0; k < 4; k++) {
      const a = Math.random() * 6.28, r = 2 + Math.random() * 6;
      this.particles.burst(g.position.x + Math.cos(a) * r, g.position.y + Math.random() * 10, g.position.z + Math.sin(a) * r, ['#6b4a2a', '#4f8f3a', '#8d8d88'][k % 3], 1, 6, 1.2, 1.6);
    }
  }

  // ---------- fireflies at night ----------
  updateFireflies(dt, t, focus) {
    if (!this.flies) {
      const n = 70, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      this.flies = new THREE.Points(g, new THREE.PointsMaterial({ color: '#d8ff6b', size: 0.35, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
      this.flies.frustumCulled = false;
      this.flyData = Array.from({ length: n }, () => ({ x: (Math.random() - 0.5) * 50, z: (Math.random() - 0.5) * 50, y: 0.5 + Math.random() * 2.5, p: Math.random() * 6.28 }));
      this.scene.add(this.flies);
    }
    const on = this.isNight && !(this.stormLevel > 0.3);
    this.flies.material.opacity += ((on ? 0.9 : 0) - this.flies.material.opacity) * Math.min(1, dt * 0.7);
    if (this.flies.material.opacity < 0.02) return;
    const pos = this.flies.geometry.attributes.position.array;
    this.flyData.forEach((f, i) => {
      f.x += Math.sin(t * 0.6 + f.p) * dt * 0.6; f.z += Math.cos(t * 0.5 + f.p * 1.3) * dt * 0.6;
      if (Math.abs(f.x) > 25) f.x *= -0.9; if (Math.abs(f.z) > 25) f.z *= -0.9;
      const x = focus.x + f.x, z = focus.z + f.z;
      const blink = Math.sin(t * 2.5 + f.p * 7) > -0.2 ? 1 : 0;
      pos[i * 3] = x; pos[i * 3 + 1] = (blink ? this.h(x, z) + f.y + Math.sin(t + f.p) * 0.3 : -50); pos[i * 3 + 2] = z;
    });
    this.flies.geometry.attributes.position.needsUpdate = true;
  }

  // ---------- storms ----------
  buildRain() {
    const n = this.fast ? 1200 : 3000;
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 6);
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.rain = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#b8cce0', transparent: true, opacity: 0.55 }));
    this.rain.frustumCulled = false; this.rain.visible = false;
    this.rainDrops = Array.from({ length: n }, () => ({ x: (Math.random() - 0.5) * 70, y: Math.random() * 40, z: (Math.random() - 0.5) * 70 }));
    this.scene.add(this.rain);
  }
  setStorm(level, focus, dt) {
    if (!this.rain) this.buildRain();
    this.stormLevel = (this.stormLevel || 0) + ((level || 0) - (this.stormLevel || 0)) * Math.min(1, dt * 0.8);
    const k = this.stormLevel;
    if (k > 0.02) {
      this.scene.background.lerp(new THREE.Color('#3a4250'), k * 0.75);
      this.skyU.top.value.lerp(new THREE.Color('#2c323d'), k * 0.85); this.skyU.horizon.value.lerp(new THREE.Color('#4a525e'), k * 0.85); this.skyU.glow.value *= 1 - k;
      this.scene.fog.color.copy(this.scene.background);
      const ff = Math.min(520, (this.quality?.far ?? 470) + 50);
      this.scene.fog.far = ff - k * (ff - 140); this.scene.fog.near = ff * 0.23 - k * ff * 0.19;
      this.hemi.intensity *= 1 - k * 0.45; this.sun.intensity *= 1 - k * 0.7;
    } else { const ff = Math.min(520, (this.quality?.far ?? 470) + 50); this.scene.fog.far = ff; this.scene.fog.near = ff * 0.23; }
    this.rain.visible = k > 0.15;
    if (this.rain.visible) {
      const pos = this.rain.geometry.attributes.position.array;
      this.rainDrops.forEach((d, i) => {
        d.y -= dt * 38; d.x -= dt * 6;
        if (d.y < -2) { d.y = 30 + Math.random() * 10; d.x = (Math.random() - 0.5) * 70; d.z = (Math.random() - 0.5) * 70; }
        const x = focus.x + d.x, y = focus.y + d.y, z = focus.z + d.z;
        pos.set([x, y, z, x + 0.25, y + 1.3, z], i * 6);
      });
      this.rain.geometry.attributes.position.needsUpdate = true;
      this.rain.material.opacity = 0.55 * k;
    }
    if (this.flash > 0) { this.skyU.top.value.lerp(new THREE.Color('#dfe6ff'), this.flash * 0.6); this.skyU.horizon.value.lerp(new THREE.Color('#e8eeff'), this.flash * 0.6); this.scene.background.lerp(new THREE.Color('#e8eeff'), this.flash * 0.6); this.hemi.intensity += this.flash * 2; this.flash -= dt * 4; }
  }
  lightning(x, y, z) {
    const pts = [];
    let px = x + (Math.random() - 0.5) * 6, pz = z + (Math.random() - 0.5) * 6;
    for (let h = 90; h > y; h -= 6 + Math.random() * 6) { pts.push(new THREE.Vector3(px, h, pz)); px += (Math.random() - 0.5) * 5; pz += (Math.random() - 0.5) * 5; }
    pts.push(new THREE.Vector3(x, y, z));
    const bolt = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: '#f4f7ff', fog: false }));
    const glow = { x, y: y + 4, z, color: '#cfe0ff', intensity: 40, distance: 60, until: performance.now() + 220 };
    (this.flashes ||= []).push(glow);
    this.scene.add(bolt);
    this.flash = 1;
    this.particles.burst(x, y + 0.5, z, '#fff3b0', 30, 8, 0.7, 1.5);
    this.particles.burst(x, y + 0.5, z, '#9ec5ff', 20, 6, 0.6);
    setTimeout(() => { this.scene.remove(bolt); bolt.geometry.dispose(); }, 220);
  }

  // ask for a light this frame: {x, y, z, color, intensity, distance}; the closest ones win the pool
  light(req) { this.lightReq.push(req); }
  assignLights() {
    const now = performance.now();
    if (this.flashes) { this.flashes = this.flashes.filter(f => f.until > now); for (const f of this.flashes) this.lightReq.push({ ...f, pri: -1e9 }); }
    const c = this.camPos || { x: 0, z: 0 };
    for (const r of this.lightReq) r.d = r.pri ?? ((r.x - c.x) ** 2 + (r.z - c.z) ** 2);
    this.lightReq.sort((a, b) => a.d - b.d);
    this.lightPool.forEach((l, k) => {
      const r = this.lightReq[k];
      if (!r) { l.intensity = 0; return; }
      l.position.set(r.x, r.y, r.z); l.color.set(r.color); l.intensity = r.intensity; l.distance = r.distance;
    });
    this.lightReq.length = 0;
  }

  update(dt, t) {
    this.oceanUniforms.uTime.value = t;
    this.assignLights();
    const ou = this.oceanUniforms;
    ou.uSkyTop.value.copy(this.skyU.top.value); ou.uSkyHor.value.copy(this.skyU.horizon.value);
    ou.uSunDir.value.copy(this.isNight ? this.moonDir || this.skyU.sunDir.value : this.skyU.sunDir.value);
    if (this.isNight) ou.uSunCol.value.set('#9fb4ff'); else ou.uSunCol.value.copy(this.skyU.sunColor.value);
    ou.uDay.value = this.isNight ? 0.25 * (1 - (this.stormLevel || 0)) : this.skyU.glow.value;
    ou.uLight.value = this.lightLevel ?? 1; ou.uRough.value = this.stormLevel || 0;
    this.terrainU.uSea.value = this.ocean.position.y; this.terrainU.uTime.value = t;
    this.terrainU.uWet.value += (Math.min(1, (this.stormLevel || 0) * 1.3) - this.terrainU.uWet.value) * Math.min(1, dt * ((this.stormLevel || 0) > 0.2 ? 0.15 : 0.03));
    if (this.riverTex) this.riverTex.offset.y = -t * 0.35;
    this.lodT = (this.lodT || 0) - dt;
    if (this.camPos && this.lodT <= 0) {
      this.lodT = 0.2;
      const cr = this.quality?.cover ?? (this.fast ? 130 : 190);
      for (const im of this.coverChunks) im.visible = Math.hypot(im.userData.cx - this.camPos.x, im.userData.cz - this.camPos.z) < cr;
      for (const m of this.decoMeshes || []) m.visible = m.geometry.boundingSphere.center.distanceTo(this.camPos) - m.geometry.boundingSphere.radius < (this.quality?.far ?? 470);
      this.updateNodeLod();
    }
    this.updateBirds?.(dt, t);
    for (const cl of this.clouds) { cl.position.x += dt * 1.6; if (cl.position.x > 850) cl.position.x = -850; }
    this.ocean.position.y += (this.seaLevel - this.ocean.position.y) * Math.min(1, dt * 0.5);
    this.foam.position.y = this.ocean.position.y;
    this.foam.material.opacity = 0.6 + Math.sin(t * 0.9) * 0.25;
    this.foam.scale.setScalar(1 + Math.sin(t * 0.9) * 0.006);
    this.foamTex.offset.x = t * 0.02;
    WIND.value = t * (1 + (this.stormLevel || 0) * 1.8);
    this.updateShakes(dt);
    this.rebuildBlocks();
    this.particles.update(dt);
  }
}

// ---------- wind: leaves and grass sway ----------
export const WIND = { value: 0 };
const swayCache = new Map();
function swayMat(color, opts = {}, mode = 'leaf', strength = 0.09) {
  const key = color + mode + strength + JSON.stringify(opts);
  if (swayCache.has(key)) return swayCache.get(key);
  const m = new THREE.MeshLambertMaterial({ color, ...opts });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp0 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp0 = instanceMatrix * wp0;
      #endif
      float sw = sin(uWind * 1.6 + wp0.x * 0.21 + wp0.z * 0.17) + 0.45 * sin(uWind * 2.9 + wp0.x * 0.6 + wp0.y);
      float k = ${mode === 'grass' ? 'max(0.0, transformed.y) * 0.45' : '1.0'};
      transformed.x += sw * ${strength.toFixed(3)} * k;
      transformed.z += cos(uWind * 1.3 + wp0.z * 0.23) * ${(strength * 0.6).toFixed(3)} * k;`);
  };
  m.customProgramCacheKey = () => 'sway-' + mode + strength;
  swayCache.set(key, m);
  return m;
}

let farMat = null;
const FAR_MAT = () => farMat || (farMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
let leafTex = null;
function leafTexture() {
  if (leafTex) return leafTex;
  const S = 128, cv = document.createElement('canvas'); cv.width = cv.height = S; const x = cv.getContext('2d');
  const rnd = mulberry32(4242);
  for (let k = 0; k < 70; k++) {
    const px = S / 2 + (rnd() - 0.5) * S * 0.8, py = S / 2 + (rnd() - 0.5) * S * 0.8;
    if (Math.hypot(px - S / 2, py - S / 2) > S * 0.44) continue;
    const l = 150 + Math.floor(rnd() * 105);
    x.save(); x.translate(px, py); x.rotate(rnd() * 6.28);
    x.fillStyle = `rgb(${Math.floor(l * 0.82)},${l},${Math.floor(l * 0.7)})`;
    x.beginPath(); x.ellipse(0, 0, 4 + rnd() * 3, 10 + rnd() * 6, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = 'rgba(40,60,20,0.35)'; x.lineWidth = 1; x.beginPath(); x.moveTo(0, -9); x.lineTo(0, 9); x.stroke();
    x.restore();
  }
  leafTex = new THREE.CanvasTexture(cv); leafTex.colorSpace = THREE.SRGBColorSpace; leafTex.anisotropy = 4;
  return leafTex;
}
const leafCache = new Map();
function leafCardMat(color) {
  if (leafCache.has(color)) return leafCache.get(color);
  const m = new THREE.MeshLambertMaterial({ color, map: leafTexture(), alphaTest: 0.5, side: THREE.DoubleSide, emissive: '#16240e' });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vec4 wp0 = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp0 = instanceMatrix * wp0;
      #endif
      float sw = sin(uWind * 1.6 + wp0.x * 0.21 + wp0.z * 0.17) + 0.6 * sin(uWind * 4.1 + wp0.x * 1.3 + wp0.y * 1.7);
      transformed.x += sw * 0.08; transformed.z += cos(uWind * 1.3 + wp0.z * 0.23 + wp0.y) * 0.06;`);
  };
  m.customProgramCacheKey = () => 'leafcard';
  leafCache.set(color, m);
  return m;
}

// Shared low-poly shapes (made once, reused by every tree)
const geoCache = new Map();
const cached = (key, make) => { if (!geoCache.has(key)) geoCache.set(key, make()); return geoCache.get(key); };
function lumpy(geo, amt, seed, soft = true) {
  geo.userData.soft = soft;
  const pos = geo.attributes.position, v = new THREE.Vector3();
  const r = mulberry32(seed);
  const seen = new Map();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const key = v.x.toFixed(3) + v.y.toFixed(3) + v.z.toFixed(3);
    if (!seen.has(key)) seen.set(key, 1 + (r() - 0.5) * amt);
    v.multiplyScalar(seen.get(key));
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}
const GEO = {
  trunk: (r0, r1, h) => cached(`t${r0}${r1}${h}`, () => { const g = new THREE.CylinderGeometry(r0, r1, h, 8, 1); g.userData.soft = true; return g; }),
  cyl: (r0, r1, h) => cached(`c${r0}${r1}${h}`, () => new THREE.CylinderGeometry(r0, r1, h, 5)),
  blob: (r) => cached(`b${r}`, () => { const g = lumpy(new THREE.IcosahedronGeometry(r, 1), 0.24, Math.round(r * 100)); g.userData.sway = 0.07; return g; }),
  cone: (r, h) => cached(`k${r}${h}`, () => { const g = lumpy(new THREE.ConeGeometry(r, h, 9, 2), 0.12, Math.round(r * 50)); g.userData.sway = 0.05; return g; }),
  ball: (r) => cached(`o${r}`, () => new THREE.IcosahedronGeometry(r, 0)),
  rock: (r) => cached(`r${r}`, () => lumpy(new THREE.DodecahedronGeometry(r, 0), 0.3, Math.round(r * 77), false)),
  box: (s) => cached(`x${s}`, () => new THREE.BoxGeometry(s, s, s)),
  // a palm frond: long tapered flat leaf
  frond: () => cached('frond', () => { const g = new THREE.ConeGeometry(0.45, 2.6, 4, 1); g.rotateZ(-Math.PI / 2); g.scale(1, 0.12, 1); g.userData.sway = 0.12; return g; }),
  // a single wide leaf for leafy bushes
  leaf: () => cached('leaf', () => { const g = new THREE.SphereGeometry(0.5, 5, 2); g.scale(1.3, 0.08, 0.45); g.translate(0.55, 0, 0); g.userData.sway = 0.06; return g; }),
  grass: () => cached('grass', () => {
    const g = new THREE.BufferGeometry(), v = [];
    for (let k = 0; k < 4; k++) { const a = k / 4 * Math.PI * 2 + 0.3, c = Math.cos(a) * 0.12, s = Math.sin(a) * 0.12, lean = 0.15;
      v.push(-s, 0, c, s, 0, -c, Math.cos(a) * lean, 0.55 + (k % 2) * 0.2, Math.sin(a) * lean); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  }),
  fern: () => cached('fern', () => {
    const g = new THREE.BufferGeometry(), v = [];
    for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
      v.push(-s * 0.12, 0.05, c * 0.12, s * 0.12, 0.05, -c * 0.12, c * 0.9, 0.45, s * 0.9);
      v.push(-s * 0.12 + c * 0.45, 0.32, c * 0.12 + s * 0.45, s * 0.12 + c * 0.45, 0.32, -c * 0.12 + s * 0.45, c * 1.2, 0.2, s * 1.2); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g;
  }),
  cards: (r, n, seed) => cached(`cards${r}${n}${seed}`, () => {
    const rng = mulberry32(seed * 977);
    const pos = [], nrm = [], uv = [], idx = [];
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), c = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      c.set(rng() * 2 - 1, rng() * 1.6 - 0.5, rng() * 2 - 1).normalize();
      const cx = c.x * r * 0.78, cy = c.y * r * 0.62, cz = c.z * r * 0.78;
      const sz = r * (0.75 + rng() * 0.45);
      e.set((rng() - 0.5) * 1.6, rng() * 6.28, (rng() - 0.5) * 1.6); q.setFromEuler(e);
      const o = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        v.set(a * sz / 2, b * sz / 2, 0).applyQuaternion(q);
        pos.push(cx + v.x, cy + v.y, cz + v.z);
        const nn = new THREE.Vector3(cx + v.x, (cy + v.y) * 0.8 + r * 0.35, cz + v.z).normalize();
        nrm.push(nn.x, nn.y, nn.z);
        uv.push((a + 1) / 2, (b + 1) / 2);
      }
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    return g;
  }),
  flower: () => cached('flower', () => { const g = new THREE.IcosahedronGeometry(0.13, 0); g.translate(0, 0.45, 0); return g; }),
};

function noise(x, z) { return (Math.sin(x * 1.7 + Math.sin(z * 1.3)) * Math.cos(z * 1.9 + Math.sin(x * 0.7)) + 1) / 2; }

function hashRand(v) { const s = Math.sin(v) * 43758.5453; return s - Math.floor(s); }

// Simple cube particles (no blood, just poofs, chips, sparkles and spray)
class Particles {
  constructor(scene) {
    this.scene = scene;
    this.max = 500;
    this.mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.18, 0.18, 0.18), new THREE.MeshBasicMaterial({ color: '#fff' }), this.max);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.max * 3), 3);
    this.mesh.frustumCulled = false;
    this.items = [];
    scene.add(this.mesh);
    this.m4 = new THREE.Matrix4(); this.c = new THREE.Color();
  }
  burst(x, y, z, color, n = 10, speed = 4, life = 0.8, up = 1) {
    for (let k = 0; k < n && this.items.length < this.max; k++) {
      this.items.push({ x, y, z, vx: (Math.random() - 0.5) * speed, vy: (Math.random() * 0.8 + 0.4) * speed * up, vz: (Math.random() - 0.5) * speed,
        life: life * (0.6 + Math.random() * 0.6), t: 0, color: new THREE.Color(color), s: 0.6 + Math.random() * 0.9 });
    }
  }
  update(dt) {
    let k = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const p = this.items[i]; p.t += dt;
      if (p.t > p.life) { this.items.splice(i, 1); continue; }
      p.vy -= 12 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    }
    for (const p of this.items) {
      const s = p.s * (1 - p.t / p.life);
      this.m4.makeScale(s, s, s).setPosition(p.x, p.y, p.z);
      this.mesh.setMatrixAt(k, this.m4); this.mesh.setColorAt(k, p.color); k++;
    }
    this.mesh.count = k;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor.needsUpdate = true;
  }
}
