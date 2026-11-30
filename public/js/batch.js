// Speed helpers: glue many small meshes into a few big ones so the graphics card
// gets a handful of draw calls instead of thousands.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const KEEP = ['position', 'normal', 'uv'];

// copy a geometry into world/local space with a baked colour, ready for merging
export function prepGeometry(geo, matrix, color) {
  let g = geo.clone();
  for (const k of Object.keys(g.attributes)) if (!KEEP.includes(k)) g.deleteAttribute(k);
  g.morphAttributes = {}; g.clearGroups();
  if (!g.attributes.normal) g.computeVertexNormals();
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  g.applyMatrix4(matrix);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  const r = color ? color.r : 1, gg = color ? color.g : 1, b = color ? color.b : 1;
  for (let i = 0; i < n; i++) { a[i * 3] = r; a[i * 3 + 1] = gg; a[i * 3 + 2] = b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  // keep shapes indexed: shared corners are only shaded once, which is a lot cheaper
  if (!g.index) g = mergeVertices(g, 1e-5);
  if (matrix.determinant() < 0) {
    const ix = g.index.array;
    for (let t = 0; t + 2 < ix.length; t += 3) { const tmp = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = tmp; }
  }
  return g;
}

// same look as the original material, but white and coloured per vertex
const vcCache = new Map();
export function materialKey(m) {
  return [m.type, m.transparent, m.opacity, m.side, m.flatShading, m.alphaTest, m.map?.uuid, m.emissive?.getHexString(),
    m.emissiveIntensity, m.depthWrite, m.fog, m.toneMapped, m.wireframe, m.customProgramCacheKey?.()].join('|');
}
export function vcMaterial(m) {
  const key = materialKey(m);
  if (vcCache.has(key)) return vcCache.get(key);
  const c = m.clone();
  if (c.color) c.color.set('#ffffff');
  c.vertexColors = true;
  if (m.onBeforeCompile) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; }
  vcCache.set(key, c);
  return c;
}

// Turn a model made of lots of little boxes into one mesh per material kind.
// Only for things that don't move their parts (statues, chests, huts, the wreck).
export function bakeGroup(root) {
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert();
  const buckets = new Map(), done = [];
  const m4 = new THREE.Matrix4();
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || Array.isArray(o.material) || o.userData.noBake || !o.visible) return;
    let hidden = false; for (let p = o.parent; p && p !== root; p = p.parent) if (!p.visible) hidden = true;
    if (hidden) return;
    const key = materialKey(o.material);
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [], cast: false, recv: false });
    const b = buckets.get(key);
    m4.multiplyMatrices(inv, o.matrixWorld);
    b.geos.push(prepGeometry(o.geometry, m4, o.material.color));
    b.cast ||= o.castShadow; b.recv ||= o.receiveShadow;
    done.push(o);
  });
  if (done.length < 3) return root;
  for (const o of done) o.parent.remove(o);
  for (const b of buckets.values()) {
    const geo = mergeGeometries(b.geos, false);
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, vcMaterial(b.mat));
    mesh.castShadow = b.cast; mesh.receiveShadow = true;
    root.add(mesh);
  }
  return root;
}

// Merge loose decoration meshes (reeds, stones, lily pads) into a few big meshes,
// one per material per patch of the map so far-away patches can still be skipped.
export function mergeStatic(scene, meshes, chunk = 140) {
  const buckets = new Map();
  for (const o of meshes) {
    o.updateMatrixWorld(true);
    const ck = Math.floor(o.position.x / chunk) + ',' + Math.floor(o.position.z / chunk);
    const key = materialKey(o.material) + '#' + ck + '#' + o.castShadow + '#' + o.renderOrder;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [], cast: o.castShadow, order: o.renderOrder });
    buckets.get(key).geos.push(prepGeometry(o.geometry, o.matrixWorld, o.material.color));
  }
  const out = [];
  for (const b of buckets.values()) {
    const geo = mergeGeometries(b.geos, false);
    if (!geo) continue;
    geo.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo, vcMaterial(b.mat));
    mesh.castShadow = b.cast; mesh.receiveShadow = true; mesh.renderOrder = b.order;
    scene.add(mesh); out.push(mesh);
  }
  return out;
}
