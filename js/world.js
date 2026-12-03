// The 3D world: cozy toon look in the style of Pour Decisions.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CROPS, POTS, POT_COLORS, ITEMS, NEIGHBORS, PARCEL, GRID, BEDS, BED_PITCH, hash, hashStr, rng, coin } from './data.js';
import { G, loc, bedPos, ownsParcel, canBuyParcel, nextLandPrice, isCapped, dayPAt, phaseMix, nightness, fieldKey } from './state.js';

export const W = { dirty: true, picks: [], colliders: [] };
G.world = W;
const V3 = THREE.Vector3;

// ---------- materials ----------
let gradTex;
function grad() {
  if (!gradTex) { gradTex = new THREE.DataTexture(new Uint8Array([110, 110, 110, 255, 175, 175, 175, 255, 230, 230, 230, 255, 255, 255, 255, 255]), 4, 1, THREE.RGBAFormat); gradTex.minFilter = gradTex.magFilter = THREE.NearestFilter; gradTex.needsUpdate = true; }
  return gradTex;
}
const toon = (color, o = {}) => new THREE.MeshToonMaterial({ color, gradientMap: grad(), ...o });
let VC; const vcMat = () => VC || (VC = toon('#ffffff', { vertexColors: true }));
const basic = (color, o = {}) => new THREE.MeshBasicMaterial({ color, ...o });

// ---------- geometry batching (one draw call per area) ----------
const GEO = {
  box: (x, y, z) => new THREE.BoxGeometry(x, y, z),
  cyl: (rt, rb, h, s = 8) => new THREE.CylinderGeometry(rt, rb, h, s),
  sph: (r, w = 8, h = 6) => new THREE.SphereGeometry(r, w, h),
  ico: (r, d = 0) => new THREE.IcosahedronGeometry(r, d),
  cone: (r, h, s = 7) => new THREE.ConeGeometry(r, h, s),
};
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _c = new THREE.Color();
class Batch {
  constructor() { this.parts = []; }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    this.parts.push({ geo, color, m: new THREE.Matrix4().compose(new V3(x, y, z), _q.clone().setFromEuler(_e.set(rx, ry, rz)), new V3(sx, sy, sz)) }); return this;
  }
  box(w, h, d, color, x, y, z, ry = 0) { return this.add(GEO.box(w, h, d), color, x, y, z, 0, ry, 0); }
  // box given by its minimum corner on the ground plane, handy for walls
  slab(x0, y0, z0, x1, y1, z1, color) { return this.add(GEO.box(x1 - x0, y1 - y0, z1 - z0), color, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); }
  geometry() {
    const geos = this.parts.map(p => {
      let g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      g.applyMatrix4(p.m);
      _c.set(p.color); const n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
    });
    const m = mergeGeometries(geos, false); geos.forEach(g => g.dispose()); return m;
  }
  mesh(mat) { const m = new THREE.Mesh(this.geometry(), mat || vcMat()); m.matrixAutoUpdate = false; m.updateMatrix(); return m; }
}
function shade(hex, amt) { const c = new THREE.Color(hex); const hsl = {}; c.getHSL(hsl); c.setHSL(hsl.h, hsl.s, Math.max(0, Math.min(1, hsl.l + amt))); return '#' + c.getHexString(); }
function leaf(B, x, y, z, len, yaw, tilt, color, width = .45) {
  const cx = Math.cos(yaw) * Math.cos(tilt) * len / 2, cy = Math.sin(tilt) * len / 2, cz = -Math.sin(yaw) * Math.cos(tilt) * len / 2;
  B.add(GEO.sph(len / 2, 7, 4), color, x + cx, y + cy, z + cz, 0, yaw, tilt, 1, .22, width);
}

// ---------- text on canvas ----------
export function textTex(w, h, bg, fg, lines, o = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const q = c.getContext('2d');
  q.fillStyle = bg; if (o.round) { q.beginPath(); q.roundRect(0, 0, w, h, o.round); q.fill(); } else q.fillRect(0, 0, w, h);
  if (o.border) { q.strokeStyle = o.border; q.lineWidth = 10; q.strokeRect(5, 5, w - 10, h - 10); }
  q.fillStyle = fg; q.textAlign = 'center'; q.textBaseline = 'middle';
  for (const [t, size, y, font] of lines) { q.font = `800 ${size}px ${font || '"Baloo 2", ui-rounded, system-ui, sans-serif'}`; q.fillText(t, w / 2, y); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
function stripeTex(a, b) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 8; const q = c.getContext('2d');
  for (let i = 0; i < 8; i++) { q.fillStyle = i % 2 ? b : a; q.fillRect(i * 8, 0, 8, 8); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; return t;
}
function sign(w, h, tex, x, y, z, ry = 0, parent) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), toon('#ffffff', { map: tex, side: THREE.DoubleSide }));
  m.position.set(x, y, z); m.rotation.y = ry; (parent || W.scene).add(m); return m;
}

// ---------- picking and collisions ----------
const pickMat = new THREE.MeshBasicMaterial({ visible: false });
function pickBox(w, h, d, x, y, z, data, parent, ry = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), pickMat); m.position.set(x, y, z); m.rotation.y = ry; m.userData.pick = data;
  (parent || W.pickGroup).add(m); return m;
}
function collide(x0, z0, x1, z1) { W.colliders.push([Math.min(x0, x1), Math.min(z0, z1), Math.max(x0, x1), Math.max(z0, z1)]); }
function collideLocal(group, x0, z0, x1, z1) {
  group.updateMatrixWorld(true);
  const a = new V3(x0, 0, z0).applyMatrix4(group.matrixWorld), b = new V3(x1, 0, z1).applyMatrix4(group.matrixWorld);
  collide(a.x, a.z, b.x, b.z);
}
function person(B, x, z, shirt, skin = '#f0c8a0', hair = '#4a2e1e', ry = 0) {
  B.add(GEO.cyl(.2, .24, .85, 10), shirt, x, .9, z);
  B.add(GEO.cyl(.11, .11, .8, 8), '#3a4a6a', x - .09, .4, z); B.add(GEO.cyl(.11, .11, .8, 8), '#3a4a6a', x + .09, .4, z);
  B.add(GEO.sph(.19, 12, 10), skin, x, 1.5, z);
  B.add(GEO.sph(.2, 12, 8), hair, x, 1.56, z - .02 * Math.cos(ry), 0, 0, 0, 1, .7, 1);
  B.add(GEO.cyl(.06, .06, .6, 6), shirt, x - .26, 1.0, z, 0, 0, .15); B.add(GEO.cyl(.06, .06, .6, 6), shirt, x + .26, 1.0, z, 0, 0, -.15);
}
function treeAt(B, x, z, s = 1, kind = 0) {
  B.add(GEO.cyl(.12 * s, .2 * s, 2 * s, 7), '#7a5a42', x, s, z);
  const g = ['#6f9e4f', '#5f8f45', '#7fae5a'], r = rng(Math.floor(x * 31 + z * 17));
  if (kind === 1) { for (let i = 0; i < 3; i++) B.add(GEO.cone((1.3 - i * .3) * s, 1.4 * s, 7), g[i], x, (2 + i * .7) * s, z); return; }
  for (let i = 0; i < 5; i++) B.add(GEO.ico((.8 + r() * .5) * s, 0), g[i % 3], x + (r() - .5) * 1.2 * s, (2.3 + r() * 1.1) * s, z + (r() - .5) * 1.2 * s);
}

// ---------- plant models ----------
const KH = { leafy: .4, root: .45, grain: 1.1, bush: .6, vine: 1.4, tall: 2.3, pumpkin: .5, sunflower: 2.1, flower: .8, monstera: 1.1, fern: .8, cactus: .8 };
const SH = [.04, .1, .22, .45, .75, .85];
export const plantHeight = (sp, stage) => SH[stage] * KH[CROPS[sp].kind] + .05;
function plantBatch(sp, stage, ready) {
  const d = CROPS[sp], k = d.kind, H = SH[stage] * KH[k], B = new Batch(), lf = d.color, dk = shade(lf, -.12), r = rng(hashStr(sp + stage));
  if (stage === 0) { B.add(GEO.sph(.07, 8, 5), '#5a3e2c', 0, 0, 0, 0, 0, 0, 1, .35, 1); B.add(GEO.sph(.018), '#d9b26b', 0, .025, 0); return B; }
  if (stage === 1) { B.add(GEO.cyl(.007, .009, .09, 5), lf, 0, .045, 0); leaf(B, 0, .09, 0, .06, 0, .3, lf, .6); leaf(B, 0, .09, 0, .06, Math.PI, .3, lf, .6); return B; }
  const fruit = ready ? d.crop : (sp === 'blueberry' ? '#9fb6c8' : '#9fcf5a');
  switch (k) {
    case 'leafy': { const n = 4 + stage * 3; for (let i = 0; i < n; i++) leaf(B, 0, .01, 0, .07 + stage * .03 * (.7 + .3 * r()), i * 2.4, .95 - i / n * .65, i % 2 ? lf : shade(lf, .1), .75); if (stage >= 4) B.add(GEO.sph(.05 + stage * .012, 9, 7), d.crop, 0, .06, 0, 0, 0, 0, 1, .8, 1); break; }
    case 'root': { const n = 3 + stage * 2; for (let i = 0; i < n; i++) leaf(B, 0, 0, 0, H * (.8 + .4 * r()), i * 2.4, 1.05 + .3 * r(), i % 2 ? lf : dk, .25); if (stage >= 4) B.add(GEO.cyl(.035, .02, .05, 8), d.crop, 0, .015, 0); break; }
    case 'grain': { const n = 6 + stage * 3, ripe = stage >= 5; for (let i = 0; i < n; i++) { const x = (r() - .5) * .3, z = (r() - .5) * .3, h = H * (.8 + .3 * r()), c = ripe ? '#d9b45a' : lf; B.add(GEO.cyl(.006, .008, h, 4), c, x, h / 2, z); if (stage >= 4) B.add(GEO.cyl(.016, .01, h * .2, 5), ripe ? d.crop : '#a8c86a', x, h, z); } break; }
    case 'bush': { const n = stage * 3; for (let i = 0; i < n; i++) B.add(GEO.ico(.05 + stage * .015, 0), i % 2 ? lf : dk, (r() - .5) * H * 1.1, H * (.3 + .5 * r()), (r() - .5) * H * 1.1);
      if (stage === 4) for (let i = 0; i < 4; i++) B.add(GEO.sph(.018), '#ffffff', (r() - .5) * H, H * .85, (r() - .5) * H);
      if (stage === 5) for (let i = 0; i < (ready ? 9 : 4); i++) B.add(GEO.sph(sp === 'blueberry' ? .02 : .026), fruit, (r() - .5) * H * 1.1, H * (.35 + .5 * r()), (r() - .5) * H * 1.1); break; }
    case 'vine': { B.add(GEO.cyl(.01, .01, H * 1.05, 5), '#9a7048', .07, H * .52, 0); B.add(GEO.cyl(.01, .014, H, 5), d.color, 0, H / 2, 0);
      for (let y = .08, i = 0; y < H; y += .1, i++) B.add(GEO.ico(.05 + stage * .012, 0), i % 2 ? lf : dk, (i % 2 ? 1 : -1) * .07, y, (r() - .5) * .08);
      if (stage === 4) for (let i = 0; i < 4; i++) B.add(GEO.sph(.016), '#f2d23a', (r() - .5) * .2, H * (.3 + .6 * r()), (r() - .5) * .2);
      if (stage === 5) for (let i = 0; i < (ready ? 7 : 3); i++) { const x = (r() - .5) * .24, y = H * (.25 + .65 * r()), z = (r() - .5) * .2; if (sp === 'chili') B.add(GEO.cone(.018, .09, 6), fruit, x, y, z, Math.PI, 0, .3); else B.add(GEO.sph(.035, 8, 6), fruit, x, y, z); } break; }
    case 'tall': { B.add(GEO.cyl(.018, .028, H, 6), lf, 0, H / 2, 0); for (let i = 0; i < stage + 2; i++) leaf(B, 0, H * (.15 + i * .12), 0, H * .45, i * 2.1, .3, i % 2 ? lf : dk, .14);
      if (stage >= 4) for (let i = 0; i < 4; i++) B.add(GEO.cone(.012, .16, 4), '#d8c88a', 0, H + .05, 0, (r() - .5) * .8, 0, (r() - .5) * .8);
      if (stage === 5) for (const [a, h] of [[0, .5], [2.6, .62]]) { B.add(GEO.cyl(.035, .028, .2, 7), ready ? d.crop : '#d8e0a0', Math.cos(a) * .06, H * h, Math.sin(a) * .06, 0, -a, .35); B.add(GEO.cone(.04, .14, 6), lf, Math.cos(a) * .07, H * h - .08, Math.sin(a) * .07, 0, -a, .35); } break; }
    case 'pumpkin': { const n = stage * 2; for (let i = 0; i < n; i++) leaf(B, 0, .02, 0, .14 + stage * .05, i * 2.4, .12, i % 2 ? lf : dk, .85);
      if (stage === 4) B.add(GEO.cone(.04, .07, 6), '#f2c23a', .08, .1, 0, Math.PI, 0, 0);
      if (stage === 5) { B.add(GEO.sph(.17, 12, 9), fruit, .12, .12, .06, 0, 0, 0, 1, .72, 1); B.add(GEO.cyl(.015, .02, .07, 5), '#7a5a3a', .12, .25, .06); } break; }
    case 'sunflower': { B.add(GEO.cyl(.014, .026, H, 6), lf, 0, H / 2, 0); for (let y = .2, i = 0; y < H - .1; y += .22, i++) leaf(B, 0, y, 0, .16 + stage * .02, i * 2.4, .1, i % 2 ? lf : dk, .7);
      if (stage === 4) B.add(GEO.sph(.06, 8, 6), dk, 0, H, 0);
      if (stage === 5) { B.add(GEO.cyl(.17, .17, .03, 14), d.crop, 0, H + .02, .03, 1.2, 0, 0); B.add(GEO.cyl(.085, .085, .04, 12), ready ? '#5a2e14' : '#7a5a2a', 0, H + .03, .05, 1.2, 0, 0); } break; }
    case 'flower': { const n = 1 + stage; for (let i = 0; i < n; i++) { const x = (r() - .5) * .22, z = (r() - .5) * .22, h = H * (.75 + .35 * r()); B.add(GEO.cyl(.006, .008, h, 4), dk, x, h / 2, z); leaf(B, x, h * .4, z, .07, r() * 6, .4, lf, .4);
        if (stage === 4) B.add(GEO.sph(.022, 6, 5), shade(d.crop, -.15), x, h, z, 0, 0, 0, .8, 1.3, .8);
        if (stage === 5 && (ready || i % 2 === 0)) { if (sp === 'lavender') B.add(GEO.cyl(.014, .01, .12, 5), d.crop, x, h + .04, z); else if (sp === 'tulip') B.add(GEO.cone(.04, .07, 6), d.crop, x, h + .03, z, Math.PI, 0, 0); else B.add(GEO.ico(.04, 1), d.crop, x, h + .02, z); } } break; }
    case 'monstera': { const n = [0, 0, 2, 3, 5, 7][stage]; for (let i = 0; i < n; i++) { const a = i * 2.4, t = .9 + r() * .5, L = H * (.6 + .4 * r()), ex = Math.cos(a) * L * .45, ez = Math.sin(a) * L * .45, ey = L * Math.sin(t) * .9;
        B.add(GEO.cyl(.007, .009, L, 4), '#4a7a3e', ex / 2, ey / 2, ez / 2, 0, -a, Math.PI / 2 - t); B.add(GEO.sph(.05 + stage * .03, 9, 5), i % 2 ? lf : dk, ex, ey, ez, 0, -a, -.5, 1, .18, .8); } break; }
    case 'fern': { const n = [0, 0, 4, 6, 8, 10][stage]; for (let i = 0; i < n; i++) { const a = i * 2.4; for (let s = 1; s <= 6; s++) { const f = s / 6, rr = H * f * .8, y = H * Math.sin(f * 2.2) * .7; B.add(GEO.sph(.03 * (1.2 - f * .6), 6, 4), s % 2 ? lf : dk, Math.cos(a) * rr, y, Math.sin(a) * rr, 0, -a, 0, 1.4, .25, .7); } } break; }
    case 'cactus': { const w = .03 + stage * .012; B.add(GEO.cyl(w, w, H, 9), lf, 0, H / 2, 0); B.add(GEO.sph(w, 9, 6), lf, 0, H, 0);
      if (stage >= 4) { B.add(GEO.cyl(w * .6, w * .6, H * .35, 7), lf, -w * 1.6, H * .62, 0); B.add(GEO.cyl(w * .6, w * .6, w * 1.4, 7), lf, -w * .9, H * .45, 0, 0, 0, Math.PI / 2); }
      if (stage === 5) B.add(GEO.ico(w * .7, 1), ready ? d.crop : '#ffd1e0', 0, H + w * .8, 0); break; }
  }
  return B;
}

// ---------- plant instancing ----------
const geoCache = new Map(), inst = new Map();
function plantGeo(sp, stage, ready) { const k = sp + '|' + stage + '|' + (ready ? 1 : 0); if (!geoCache.has(k)) geoCache.set(k, plantBatch(sp, stage, ready).geometry()); return geoCache.get(k); }
const _m = new THREE.Matrix4(), _p = new V3(), _s = new V3(), _y = new V3(0, 1, 0);
const TINT = { ok: new THREE.Color('#ffffff'), wilt: new THREE.Color('#e0c878'), dead: new THREE.Color('#8a6a44') };
const POTPOS = {}; // soil-top position of each pot
export function plantWorldPos(key) {
  if (key.startsWith('pot:')) { const p = POTPOS[key.slice(4)]; return new V3(p.x, p.y, p.z); }
  const L = loc(key), b = bedPos(L.px, L.pz, L.i, L.j); return new V3(b.x, .14, b.z);
}
export function syncPlants() {
  const S = G.state, groups = new Map();
  const push = (sp, stage, ready, pos, ry, tint, sy, ref) => {
    const k = sp + '|' + stage + '|' + (ready ? 1 : 0); if (!groups.has(k)) groups.set(k, { sp, stage, ready, list: [] });
    groups.get(k).list.push({ pos, ry, tint, sy, ref });
  };
  for (const [key, p] of Object.entries(S.plants)) {
    if (W.carry && W.carry.key === key) continue;
    const wilt = p.dead ? 1 : Math.max(p.water < 15 ? (15 - p.water) / 15 : 0, p.health < 50 ? (50 - p.health) / 50 : 0);
    const tint = p.dead ? TINT.dead : TINT.ok.clone().lerp(TINT.wilt, wilt * .8);
    push(p.sp, p.stage, p.stage === 5 && p.harvestReady, plantWorldPos(key), (p.id * 2.39) % 6.28, tint, p.dead ? .6 : 1 - wilt * .15, key);
  }
  for (const s of W.staticPlants) push(s.sp, s.stage, true, s.pos, s.ry, TINT.ok, 1, null);
  for (const [k, e] of inst) if (!groups.has(k)) { e.mesh.count = 0; e.refs = []; }
  for (const [k, g] of groups) {
    let e = inst.get(k);
    if (!e || e.cap < g.list.length) {
      if (e) { W.plantGroup.remove(e.mesh); e.mesh.dispose(); }
      const cap = Math.max(8, 1 << Math.ceil(Math.log2(g.list.length)));
      const mesh = new THREE.InstancedMesh(plantGeo(g.sp, g.stage, g.ready), vcMat(), cap);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.setColorAt(0, TINT.ok);
      W.plantGroup.add(mesh); e = { mesh, cap, refs: [] }; inst.set(k, e);
    }
    g.list.forEach((it, i) => {
      _m.compose(it.pos, _q.setFromAxisAngle(_y, it.ry), _s.set(1, it.sy, 1)); e.mesh.setMatrixAt(i, _m); e.mesh.setColorAt(i, it.tint);
    });
    e.mesh.count = g.list.length; e.refs = g.list.map(it => it.ref);
    e.mesh.instanceMatrix.needsUpdate = true; if (e.mesh.instanceColor) e.mesh.instanceColor.needsUpdate = true; e.mesh.computeBoundingSphere();
  }
  W.plantInst = inst;
  syncSoil();
}

// ---------- farm land ----------
let soil, soilKeys = [], fenceGroup, landGroup, equipGroup, decoGroup, tufts, saleTex, saleTexPrice = -1;
const SOIL = { empty: new THREE.Color('#8a6448'), wet: new THREE.Color('#5a3e2c'), dry: new THREE.Color('#b08a60') };
function syncSoil() {
  const S = G.state; let n = 0; soilKeys = [];
  for (const pk of Object.keys(S.parcels)) {
    const [px, pz] = pk.split(',').map(Number);
    for (let i = 0; i < BEDS; i++) for (let j = 0; j < BEDS; j++) {
      const b = bedPos(px, pz, i, j), key = fieldKey(px, pz, i, j), p = S.plants[key];
      _m.compose(_p.set(b.x, .06, b.z), _q.identity(), _s.set(1, 1, 1)); soil.setMatrixAt(n, _m);
      soil.setColorAt(n, !p ? SOIL.empty : p.water < 20 ? SOIL.dry : SOIL.wet); soilKeys.push(key); n++;
    }
  }
  soil.count = n; soil.instanceMatrix.needsUpdate = true; if (soil.instanceColor) soil.instanceColor.needsUpdate = true; soil.computeBoundingSphere();
}
export function syncLand() {
  const S = G.state;
  // fence along the edge of what you own
  fenceGroup.clear(); const FB = new Batch(); const wood = '#c9a877';
  for (const pk of Object.keys(S.parcels)) {
    const [px, pz] = pk.split(',').map(Number), x0 = px * PARCEL, z0 = pz * PARCEL;
    const edges = [[!ownsParcel(px, pz - 1), x0, z0, x0 + PARCEL, z0], [!ownsParcel(px, pz + 1), x0, z0 + PARCEL, x0 + PARCEL, z0 + PARCEL], [!ownsParcel(px - 1, pz), x0, z0, x0, z0 + PARCEL], [!ownsParcel(px + 1, pz), x0 + PARCEL, z0, x0 + PARCEL, z0 + PARCEL]];
    for (const [on, ax, az, bx, bz] of edges) {
      if (!on) continue; const horiz = az === bz;
      for (let t = 0; t <= PARCEL; t += 2.5) FB.box(.09, .75, .09, wood, horiz ? ax + t : ax, .37, horiz ? az : az + t);
      for (const y of [.35, .62]) FB.add(GEO.box(horiz ? PARCEL : .05, .07, horiz ? .05 : PARCEL), wood, (ax + bx) / 2, y, (az + bz) / 2);
    }
  }
  if (FB.parts.length) fenceGroup.add(FB.mesh());
  // "for sale" signs on every plot of land you can buy next
  const price = nextLandPrice();
  if (price !== saleTexPrice) { saleTex = textTex(256, 160, '#fffaf0', '#2b1f17', [['FOR SALE', 46, 46], [coin(price), 44, 100, '"Baloo 2", "Apple Color Emoji", sans-serif'], ['tap to buy', 24, 140]], { border: '#a46c3a' }); saleTexPrice = price; }
  landGroup.clear();
  const LB = new Batch();
  for (let px = 0; px < GRID; px++) for (let pz = 0; pz < GRID; pz++) {
    if (!canBuyParcel(px, pz)) continue;
    const cx = px * PARCEL + 5, cz = pz * PARCEL + 5;
    LB.box(.12, 1.4, .12, '#a46c3a', cx, .7, cz);
    const s = sign(1.3, .8, saleTex, cx, 1.55, cz + .08, 0, landGroup); s.userData.pick = { type: 'parcel', px, pz };
    const s2 = sign(1.3, .8, saleTex, cx, 1.55, cz - .08, Math.PI, landGroup); s2.userData.pick = { type: 'parcel', px, pz };
    pickBox(10, .2, 10, cx, .05, cz, { type: 'parcel', px, pz }, landGroup);
  }
  if (LB.parts.length) landGroup.add(LB.mesh());
  // meadow tufts only where you don't own the land
  let n = 0; const r = rng(99);
  for (let i = 0; i < 2600; i++) {
    const x = -2 + r() * 104, z = -2 + r() * 104, px = Math.floor(x / PARCEL), pz = Math.floor(z / PARCEL);
    if (px >= 0 && pz >= 0 && px < GRID && pz < GRID && ownsParcel(px, pz)) continue;
    _m.compose(_p.set(x, .12, z), _q.setFromAxisAngle(_y, r() * 6), _s.setScalar(.6 + r() * .8)); tufts.setMatrixAt(n++, _m);
  }
  tufts.count = n; tufts.instanceMatrix.needsUpdate = true; tufts.computeBoundingSphere();
  syncEquip();
}
function syncEquip() {
  const S = G.state; equipGroup.clear(); const B = new Batch();
  for (const [pk, eq] of Object.entries(S.parcels)) {
    const [px, pz] = pk.split(',').map(Number), x0 = px * PARCEL, z0 = pz * PARCEL;
    const spot = { sprinkler: [4, 4], composter: [6, 4], beehive: [4, 6], scarecrow: [6, 6], farmhand: [2, 2] };
    for (const k of Object.keys(eq)) {
      if (!eq[k]) continue;
      if (k === 'greenhouse') {
        const glass = new THREE.Mesh(new THREE.BoxGeometry(9.9, 3, 9.9), new THREE.MeshToonMaterial({ color: '#dff2f6', transparent: true, opacity: .22, depthWrite: false, gradientMap: grad() }));
        glass.position.set(x0 + 5, 1.5, z0 + 5); equipGroup.add(glass);
        for (const [a, b] of [[0, 0], [10, 0], [0, 10], [10, 10]]) B.box(.1, 3.1, .1, '#f2f2ee', x0 + a, 1.55, z0 + b);
        for (const z of [0, 5, 10]) B.add(GEO.box(10, .08, .08), '#f2f2ee', x0 + 5, 3.05, z0 + z);
        continue;
      }
      const [ox, oz] = spot[k] || [5, 5], x = x0 + ox, z = z0 + oz;
      if (k === 'sprinkler') { B.add(GEO.cyl(.03, .03, .5, 6), '#8d9aa8', x, .25, z); B.add(GEO.cyl(.08, .05, .08, 8), '#5aa0d8', x, .52, z); }
      if (k === 'composter') { B.add(GEO.cyl(.22, .2, .45, 10), '#6a4a32', x, .23, z); B.add(GEO.cyl(.23, .23, .05, 10), '#3a2a1e', x, .47, z); }
      if (k === 'beehive') { B.box(.4, .12, .4, '#e8b04a', x, .2, z); B.box(.36, .12, .36, '#f2c860', x, .32, z); B.box(.4, .12, .4, '#e8b04a', x, .44, z); B.add(GEO.cone(.32, .15, 4), '#a46c3a', x, .58, z, 0, Math.PI / 4, 0); B.box(.04, .2, .04, '#7a5a42', x, .07, z); }
      if (k === 'scarecrow') { B.add(GEO.cyl(.03, .03, 1.6, 5), '#7a5a42', x, .8, z); B.add(GEO.box(1, .05, .05), '#7a5a42', x, 1.25, z); B.add(GEO.cyl(.16, .2, .6, 8), '#5a7ab8', x, 1.2, z); B.add(GEO.sph(.15), '#e8d6a8', x, 1.62, z); B.add(GEO.cone(.25, .2, 9), '#d8b84a', x, 1.78, z); }
      if (k === 'farmhand') person(B, x, z, '#c8643c', '#d9a878', '#5a3a2a');
      pickBox(.6, 1.2, .6, x, .6, z, { type: 'equip', k, parcel: pk }, equipGroup);
    }
  }
  if (B.parts.length) equipGroup.add(B.mesh());
  syncDecos();
}
function syncDecos() {
  decoGroup.clear(); const B = new Batch(); W.lanterns = [];
  for (const [i, d] of G.state.decos.entries()) {
    const { x, z, k } = d;
    if (k === 'lantern') { B.add(GEO.cyl(.04, .05, 1.3, 6), '#3a3436', x, .65, z); B.box(.2, .26, .2, '#3a3436', x, 1.38, z); W.lanterns.push([x, z]); }
    if (k === 'bench') { B.box(1.4, .06, .45, '#b8784a', x, .45, z, d.ry); B.box(1.4, .4, .06, '#b8784a', x - Math.sin(d.ry) * .2, .7, z - Math.cos(d.ry) * .2, d.ry); for (const s of [-.6, .6]) B.box(.08, .45, .4, '#5a3a24', x + Math.cos(d.ry) * s, .22, z - Math.sin(d.ry) * s, d.ry); }
    if (k === 'gnome') { B.add(GEO.cyl(.1, .14, .25, 8), '#4a7ad0', x, .13, z); B.add(GEO.sph(.08), '#f0c8a0', x, .3, z); B.add(GEO.cone(.1, .25, 8), '#d93a3a', x, .45, z); B.add(GEO.cone(.08, .14, 8), '#ffffff', x, .24, z + .06, Math.PI); }
    if (k === 'tub') { B.add(GEO.cyl(.3, .24, .35, 10), '#a86a40', x, .18, z); for (let j = 0; j < 7; j++) B.add(GEO.ico(.07, 0), ['#f28fb0', '#ffd23f', '#ffffff', '#b48ef0'][j % 4], x + Math.cos(j) * .17, .42, z + Math.sin(j) * .17); }
    if (k === 'birdbath') { B.add(GEO.cyl(.08, .12, .8, 8), '#cfc6b6', x, .4, z); B.add(GEO.cyl(.4, .2, .12, 12), '#cfc6b6', x, .85, z); B.add(GEO.cyl(.34, .34, .02, 12), '#8fd4f8', x, .9, z); }
    pickBox(.8, 1, .8, x, .5, z, { type: 'deco', i }, decoGroup);
  }
  if (B.parts.length) decoGroup.add(B.mesh());
  if (W.lanternMesh) W.lanternMesh.count = 0;
  if (W.lanterns.length) {
    if (!W.lanternMesh || W.lanternMesh.userData.cap < W.lanterns.length) {
      if (W.lanternMesh) W.scene.remove(W.lanternMesh);
      W.lanternMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(.14, .18, .14), W.glowMat, 64); W.lanternMesh.userData.cap = 64; W.scene.add(W.lanternMesh);
    }
    W.lanterns.forEach(([x, z], i) => { _m.makeTranslation(x, 1.38, z); W.lanternMesh.setMatrixAt(i, _m); });
    W.lanternMesh.count = Math.min(64, W.lanterns.length); W.lanternMesh.instanceMatrix.needsUpdate = true; W.lanternMesh.computeBoundingSphere();
  }
}
export function syncPackages() {
  W.pkgGroup.clear(); const B = new Batch();
  G.state.packages.forEach((o, i) => { const x = -10.9 + (i % 3) * .5, z = 7.3 - Math.floor(i / 3) * .5, y = .15 + .15; B.box(.42, .3, .34, '#c9965a', x, y, z); B.box(.08, .31, .35, '#e8d6a8', x, y, z); pickBox(.5, .5, .45, x, y, z, { type: 'package' }, W.pkgGroup); });
  if (B.parts.length) W.pkgGroup.add(B.mesh());
}

// ---------- building the world ----------
export async function buildWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(72, 1, .05, 700);
  camera.rotation.order = 'YXZ'; scene.add(camera);
  Object.assign(W, { renderer, scene, camera });
  W.hemi = new THREE.HemisphereLight('#fff6e6', '#8a9a6a', 1.5); scene.add(W.hemi);
  W.sun = new THREE.DirectionalLight('#fff1d8', 1.8); scene.add(W.sun); scene.add(W.sun.target);
  W.lamp = new THREE.PointLight('#ffcf8a', 0, 9, 1.6); W.lamp.position.set(-17.5, 2.2, 5); scene.add(W.lamp);
  W.porchLamp = new THREE.PointLight('#ffcf8a', 0, 10, 1.6); W.porchLamp.position.set(-11.4, 2.3, 5.6); scene.add(W.porchLamp);
  W.glowMat = basic('#ffd27a'); W.windowMat = basic('#3a3020');
  W.pickGroup = new THREE.Group(); scene.add(W.pickGroup);
  W.plantGroup = new THREE.Group(); scene.add(W.plantGroup);
  fenceGroup = new THREE.Group(); landGroup = new THREE.Group(); equipGroup = new THREE.Group(); decoGroup = new THREE.Group(); W.pkgGroup = new THREE.Group();
  scene.add(fenceGroup, landGroup, equipGroup, decoGroup, W.pkgGroup);
  W.staticPlants = [];

  // ground, road and paths
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 640), toon('#a3c07f')); ground.rotation.x = -Math.PI / 2; ground.position.set(60, 0, 20); ground.userData.pick = { type: 'ground' }; scene.add(ground); W.ground = ground;
  const flat = (w, d, color, x, z, y = .01) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), toon(color)); m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.userData.pick = { type: 'ground' }; scene.add(m); return m; };
  flat(640, 6, '#d9cfbe', 60, -8); flat(640, .25, '#c4b89f', 60, -11.1, .012); flat(640, .25, '#c4b89f', 60, -4.9, .012);
  flat(1.6, 9, '#dccdae', -8, -.5); flat(10, 1.6, '#dccdae', -4.5, 5.6, .011); flat(104, 2, '#dccdae', 50, -2, .011);
  tufts = new THREE.InstancedMesh(new THREE.ConeGeometry(.08, .25, 4), toon('#8fb26a'), 2600); scene.add(tufts);

  // ----- the house -----
  const H = new Batch(), wall = '#efe2c8', trim = '#a46c3a', wd = '#c48a55', wd2 = '#8f5a34';
  const x0 = -22, x1 = -12, z0 = 2, z1 = 9, top = 2.8, t = .15;
  H.slab(x0, -.05, z0, x1, .03, z1, '#b8814f');                                          // floor
  for (let x = x0 + .5; x < x1; x += .5) H.slab(x, .03, z0, x + .015, .032, z1, '#a8733f');
  H.slab(x0, 0, z0 - t, -19, top, z0, wall); H.slab(-16.5, 0, z0 - t, x1, top, z0, wall); // north wall with window
  H.slab(-19, 0, z0 - t, -16.5, 1.12, z0, wall); H.slab(-19, 2.25, z0 - t, -16.5, top, z0, wall);
  H.slab(x0, 0, z1, x1, top, z1 + t, wall);                                                  // south
  H.slab(x0 - t, 0, z0 - t, x0, top, z1 + t, wall);                                          // west
  H.slab(x1, 0, z0 - t, x1 + t, top, 5, wall); H.slab(x1, 0, 6.3, x1 + t, top, z1 + t, wall); H.slab(x1, 2.15, 5, x1 + t, top, 6.3, wall); // east with door
  H.slab(x0, top, z0 - t, x1, top + .06, z1 + t, '#f6ead0');                                // ceiling
  H.slab(-19.1, 1.1, z0 - .2, -16.4, 1.15, z0 + .35, wd);                                    // sill
  for (const [a, b, c, d] of [[-19.1, 1.12, -19, 2.3], [-16.5, 1.12, -16.4, 2.3], [-17.8, 1.12, -17.7, 2.25], [-19.1, 2.22, -16.4, 2.32], [-19.1, 1.67, -16.4, 1.72]]) H.slab(a, b, z0 - .1, c, d, z0 + .02, trim);
  H.slab(x1 - .05, 0, 4.9, x1 + .2, 2.2, 5, trim); H.slab(x1 - .05, 0, 6.3, x1 + .2, 2.2, 6.4, trim); H.slab(x1 - .05, 2.15, 4.9, x1 + .2, 2.25, 6.4, trim);
  // roof
  H.add(GEO.box(10.9, .16, 4.4), '#b8574a', -17, top + 1.05, 3.55, -.55, 0, 0); H.add(GEO.box(10.9, .16, 4.4), '#b8574a', -17, top + 1.05, 7.45, .55, 0, 0);
  const gable = new THREE.Shape([new THREE.Vector2(-3.7, 0), new THREE.Vector2(3.7, 0), new THREE.Vector2(0, 2.1)]);
  for (const gx of [x0 - t, x1]) H.add(new THREE.ExtrudeGeometry(gable, { depth: t, bevelEnabled: false }), wall, gx + (gx === x1 ? t : 0), top, 5.5, 0, Math.PI / 2, 0);
  H.slab(-15, top, 6.5, -14.4, top + 2.4, 7.1, '#a0503f');                                    // chimney
  // desk under the window (the Desk Garden view)
  H.slab(-19.3, .72, 2.15, -16.2, .77, 3.05, wd); for (const lx of [-19.2, -16.35]) H.slab(lx, 0, 2.2, lx + .08, .72, 3, wd2);
  H.slab(-18.5, .77, 2.3, -17.0, .79, 2.6, '#7a8068'); H.slab(-17.85, .79, 2.4, -17.65, 1.0, 2.5, '#6c735f');
  H.slab(-18.22, .98, 2.32, -17.28, 1.5, 2.42, '#5d6352');                                    // monitor bezel
  H.slab(-18.3, .77, 2.75, -17.3, .8, 2.95, '#e8dccb'); H.slab(-17.15, .77, 2.8, -17.0, .8, 2.95, '#efe6d8');
  H.add(GEO.cyl(.02, .02, .45, 6), '#3a3436', -19.0, 1.0, 2.35, 0, 0, .3); H.add(GEO.cone(.12, .14, 10), '#3a3436', -18.9, 1.22, 2.45, Math.PI);
  H.add(GEO.cyl(.24, .24, .06, 12), '#2f2b37', -17.75, .5, 3.6); H.add(GEO.cyl(.03, .03, .45, 6), '#2f2b37', -17.75, .25, 3.6); H.slab(-18, .55, 3.82, -17.5, .78, 3.88, '#2f2b37');
  // bed, rug, bookshelf, wall shelf with a pot, pictures
  H.slab(-21.9, 0, 6.6, -19.9, .45, 8.9, wd2); H.slab(-21.85, .45, 6.65, -19.95, .6, 8.85, '#f2ead8'); H.slab(-21.85, .6, 6.7, -19.95, .63, 7.9, '#7f8fd0'); H.slab(-21.7, .6, 8.2, -20.2, .72, 8.75, '#ffffff');
  H.slab(-19, .03, 4.6, -15.6, .045, 7.4, '#c86a5a'); H.slab(-18.7, .045, 4.9, -15.9, .05, 7.1, '#e8b04a');
  H.slab(-13.2, 0, 8.4, -12.2, 2, 8.95, wd2); for (let y = .4; y < 2; y += .5) { H.slab(-13.15, y, 8.45, -12.25, y + .03, 8.9, wd); for (let b = 0; b < 6; b++) H.slab(-13.1 + b * .14, y + .03, 8.5, -13.0 + b * .14, y + .35 - (b % 3) * .05, 8.85, ['#5c7a64', '#b5603f', '#d8b46a', '#6f86c8'][b % 4]); }
  H.slab(-21.98, 1.5, 4.2, -21.6, 1.53, 5.0, wd); H.slab(-21.98, 1.42, 4.3, -21.9, 1.5, 4.4, wd2);
  H.slab(-21.98, 1.6, 6.2, -21.95, 2.1, 6.8, '#efe4d0'); H.slab(-21.97, 1.65, 6.25, -21.94, 2.05, 6.75, '#e8866a');
  H.slab(-15, 1.4, z0, -14, 2.1, z0 + .03, '#efe4d0'); H.slab(-14.95, 1.45, z0 + .01, -14.05, 2.05, z0 + .04, '#5a58a8');
  H.add(GEO.sph(.15, 10, 8), '#fff2c0', -17, top - .15, 5.5);
  // porch with the plant stand
  H.slab(-12, 0, 3, -8.8, .15, 8.2, '#c48a55'); for (let z = 3.25; z < 8.2; z += .25) H.slab(-12, .15, z, -8.8, .155, z + .01, '#a8733f');
  for (const [px, pz] of [[-8.9, 3.05], [-8.9, 8.1]]) H.slab(px - .06, 0, pz - .06, px + .06, 2.5, pz + .06, wd2);
  H.add(GEO.box(3.6, .1, 5.6), '#b8574a', -10.4, 2.5, 5.6, 0, 0, -.12);
  for (const y of [.5, .95]) H.slab(-10.9, y - .04, 3.2, -9.3, y, 3.65, wd); for (const sx of [-10.85, -9.4]) H.slab(sx, .15, 3.2, sx + .06, 1.0, 3.65, wd2);
  H.add(GEO.sph(.1, 8, 6), '#fff2c0', -11.6, 2.2, 5.6);
  // pots: indoor nursery and porch stand
  const POTDEF = { sill1: [-18.78, 1.15, 2.2], sill2: [-16.72, 1.15, 2.2], desk: [-16.5, .79, 2.85], shelf: [-21.78, 1.53, 4.6], porch1: [-10.55, .95, 3.42], porch2: [-9.65, .95, 3.42], porch3: [-10.55, .5, 3.42], porch4: [-9.65, .5, 3.42] };
  POTS.forEach((pt, i) => {
    const [x, y, z] = POTDEF[pt.id], big = pt.zone === 'porch', h = big ? .2 : .13, r = big ? .14 : .09, c = POT_COLORS[i % POT_COLORS.length];
    H.add(GEO.cyl(r, r * .75, h, 12), c, x, y + h / 2, z); H.add(GEO.cyl(r * 1.08, r * 1.08, .025, 12), shade(c, .08), x, y + h, z); H.add(GEO.cyl(r * .92, r * .92, .01, 12), '#4a3022', x, y + h - .01, z);
    if (i === 0 || i === 4) { H.add(GEO.sph(.012), '#3a2a2a', x - .04, y + h * .6, z + r * .9); H.add(GEO.sph(.012), '#3a2a2a', x + .04, y + h * .6, z + r * .9); }
    POTPOS[pt.id] = { x, y: y + h - .01, z };
    pickBox(r * 2.6, .5, r * 2.6, x, y + .22, z, { type: 'pot', key: 'pot:' + pt.id });
  });
  scene.add(H.mesh());
  // monitor screen shows FarmNet; tap it to open
  const screen = sign(.86, .44, textTex(300, 154, '#5a58a8', '#fffaf0', [['🌱 FarmNet', 58, 62, '"Baloo 2", "Apple Color Emoji", sans-serif'], ['shop · sell · friends', 26, 118]]), -17.75, 1.24, 2.43, 0);
  screen.material = new THREE.MeshBasicMaterial({ map: screen.material.map }); screen.userData.pick = { type: 'computer' }; W.picks.push(screen);
  pickBox(1.0, .7, .3, -17.75, 1.24, 2.5, { type: 'computer' });
  // window panes (so you can't see the roof underside) and colliders
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.1), new THREE.MeshBasicMaterial({ color: '#cfe6ec', transparent: true, opacity: .12, depthWrite: false })); pane.position.set(-17.75, 1.69, z0 - .06); scene.add(pane);
  collide(x0 - .2, z0 - .2, x1 + .2, z0 + .05); collide(x0 - .2, z1 - .05, x1 + .2, z1 + .2); collide(x0 - .2, z0, x0 + .05, z1); collide(x1 - .05, z0, x1 + .2, 4.95); collide(x1 - .05, 6.35, x1 + .2, z1);
  collide(-19.3, 2.1, -16.2, 3.05); collide(-21.95, 6.6, -19.9, 8.95); collide(-13.2, 8.35, -12.2, 9); collide(-10.95, 3.15, -9.25, 3.7);

  // ----- barn (storage) -----
  const BN = new Batch(); const bx = -31, bz = 6;
  BN.slab(bx - 4, 0, bz - 3, bx + 4, 3.2, bz + 3, '#b8483a'); BN.add(GEO.box(8.6, .2, 3.8), '#6a3d34', bx, 4.0, bz - 1.55, -.62, 0, 0); BN.add(GEO.box(8.6, .2, 3.8), '#6a3d34', bx, 4.0, bz + 1.55, .62, 0, 0);
  const bg = new THREE.Shape([new THREE.Vector2(-3, 0), new THREE.Vector2(3, 0), new THREE.Vector2(0, 1.9)]);
  for (const gx of [bx - 4, bx + 4]) BN.add(new THREE.ExtrudeGeometry(bg, { depth: .05, bevelEnabled: false }), '#b8483a', gx + (gx > bx ? 0 : -.05) + .05, 3.2, bz, 0, Math.PI / 2, 0);
  BN.slab(bx + 4, 0, bz - 1.2, bx + 4.05, 2.4, bz + 1.2, '#f2ead8'); BN.slab(bx + 4.02, .1, bz - 1.1, bx + 4.06, 2.3, bz + 1.1, '#8f3a2e');
  for (const s of [-1, 1]) BN.add(GEO.box(.05, .08, 2.9), '#f2ead8', bx + 4.06, 1.2, bz, s * .66, 0, 0);
  scene.add(BN.mesh()); collide(bx - 4, bz - 3, bx + 4, bz + 3);
  sign(2, .6, textTex(400, 120, '#f2ead8', '#8f3a2e', [['BARN', 70, 64]]), bx + 4.08, 2.9, bz, Math.PI / 2);
  pickBox(.6, 2.4, 2.4, bx + 4.2, 1.2, bz, { type: 'barn' });
  // mailbox
  const MB = new Batch(); MB.add(GEO.cyl(.05, .05, 1.1, 6), '#7a5a42', -6.6, .55, -3.6); MB.box(.3, .26, .5, '#5aa877', -6.6, 1.2, -3.6); MB.box(.04, .18, .04, '#dc5a3f', -6.42, 1.38, -3.45); scene.add(MB.mesh());
  pickBox(.6, 1.6, .7, -6.6, .8, -3.6, { type: 'mailbox' });

  // ----- farm land -----
  soil = new THREE.InstancedMesh(new THREE.BoxGeometry(1.6, .12, 1.6), toon('#ffffff'), GRID * GRID * BEDS * BEDS);
  soil.setColorAt(0, SOIL.empty); soil.userData.soil = true; scene.add(soil); W.soil = soil;
  sign(2.2, .7, textTex(440, 140, '#fffaf0', '#2b1f17', [['YOUR FARM', 64, 72]], { border: '#a46c3a' }), 2.5, 1.5, -1.2, Math.PI);
  const FS = new Batch(); FS.box(.1, 1.5, .1, '#a46c3a', 1.5, .75, -1.25); FS.box(.1, 1.5, .1, '#a46c3a', 3.5, .75, -1.25); scene.add(FS.mesh());

  // ----- market square -----
  buildMarket();
  // ----- neighbors -----
  for (const nb of NEIGHBORS) buildNeighbor(nb);
  // ----- trees and hills -----
  const TB = new Batch(), r = rng(7);
  const blocked = (x, z) => (x > -4 && x < 104 && z > -4 && z < 104) || (z > -14 && z < -2) || (x > -40 && x < -2 && z > -4 && z < 16) || (x > 128 && x < 196 && z < -2 && z > -56) || NEIGHBORS.some(n => Math.abs(x - n.x) < 22 && Math.abs(z - n.z) < 22);
  for (let i = 0; i < 260; i++) {
    const x = -220 + r() * 560, z = -140 + r() * 320; if (blocked(x, z)) continue;
    const s = .8 + r() * .7; treeAt(TB, x, z, s, r() < .3 ? 1 : 0); collide(x - .3, z - .3, x + .3, z + .3);
  }
  for (const [x, z] of [[-5, 12], [-26, -2], [-38, 16], [-4, 18]]) { treeAt(TB, x, z, 1.1); collide(x - .3, z - .3, x + .3, z + .3); }
  scene.add(TB.mesh());
  const HB = new Batch();
  for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2, R = 300 + (i % 3) * 30; HB.add(GEO.sph(70 + (i % 4) * 20, 12, 8), ['#9fb88e', '#8fae84', '#a9c39a'][i % 3], 60 + Math.cos(a) * R, -30, 20 + Math.sin(a) * R, 0, 0, 0, 1.4, .8, 1); }
  scene.add(HB.mesh());
  // stars
  const sg = new THREE.BufferGeometry(), sp = [], sr = rng(3);
  for (let i = 0; i < 500; i++) { const a = sr() * Math.PI * 2, e = .15 + sr() * 1.3; sp.push(Math.cos(a) * Math.cos(e) * 500, Math.sin(e) * 500, Math.sin(a) * Math.cos(e) * 500); }
  sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  W.stars = new THREE.Points(sg, new THREE.PointsMaterial({ color: '#fff8e0', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false })); scene.add(W.stars);
  W.sunDisc = new THREE.Mesh(new THREE.SphereGeometry(14, 16, 12), new THREE.MeshBasicMaterial({ color: '#ffe39a', fog: false })); scene.add(W.sunDisc);
  // the thing in your hand
  W.hand = new THREE.Group(); W.hand.position.set(.32, -.3, -.6); camera.add(W.hand);
  syncLand(); syncPackages(); syncPlants();
  return W;
}

function stallMesh(name, awnA, awnB, emoji) {
  const g = new THREE.Group(), B = new Batch(), wd = '#c48a55', wd2 = '#8f5a34';
  B.slab(-1.6, 0, -.5, 1.6, 1.0, .5, wd); B.slab(-1.65, 1.0, -.55, 1.65, 1.06, .55, '#e9d6b6');
  for (const x of [-1.55, 1.55]) { B.slab(x - .06, 0, -1.6, x + .06, 2.6, -1.48, wd2); B.slab(x - .06, 0, .44, x + .06, 2.3, .56, wd2); }
  B.slab(-1.6, 0, -1.6, 1.6, 2.1, -1.5, '#e9dcc2');
  person(B, 0, -1.0, awnA);
  for (let i = 0; i < 6; i++) B.add(GEO.ico(.11, 0), ['#e0402e', '#f2d23a', '#7cc05a', '#ee8a2a', '#9b7ad8', '#f08a2c'][i], -1.2 + i * .48, 1.15, 0);
  g.add(B.mesh());
  const aw = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.4), toon('#ffffff', { map: stripeTex(awnA, awnB), side: THREE.DoubleSide })); aw.position.set(0, 2.45, -.5); aw.rotation.x = -Math.PI / 2 + .35; g.add(aw);
  sign(2.6, .55, textTex(520, 110, '#fffaf0', '#2b1f17', [[`${emoji} ${name}`, 58, 58, '"Baloo 2", "Apple Color Emoji", sans-serif']], { border: awnA }), 0, 2.95, .2, 0, g);
  return g;
}
function buildMarket() {
  const S = W.scene, cx = 162, cz = -30;
  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(52, 36), toon('#e3d6bf')); plaza.rotation.x = -Math.PI / 2; plaza.position.set(cx, .012, cz); plaza.userData.pick = { type: 'ground' }; S.add(plaza);
  const B = new Batch();
  for (let x = cx - 25; x <= cx + 25; x += 2) B.slab(x, .013, cz - 18, x + .04, .016, cz + 18, '#d2c3a8');
  B.add(GEO.cyl(2.2, 2.4, .6, 20), '#cfc6b6', cx, .3, cz); B.add(GEO.cyl(1.9, 1.9, .05, 20), '#8fd4f8', cx, .58, cz); B.add(GEO.cyl(.25, .35, 1.6, 10), '#cfc6b6', cx, 1, cz); B.add(GEO.sph(.35, 10, 8), '#8fd4f8', cx, 1.9, cz);
  for (const [x, z] of [[cx - 22, cz - 14], [cx + 22, cz - 14], [cx - 22, cz + 12], [cx + 22, cz + 12], [cx - 8, cz + 14], [cx + 8, cz + 14]]) { B.add(GEO.cyl(.06, .08, 3, 6), '#3a3436', x, 1.5, z); B.box(.3, .4, .3, '#3a3436', x, 3.1, z); }
  for (const [x, z] of [[cx - 26, cz - 6], [cx + 26, cz - 6], [cx - 26, cz + 8], [cx + 26, cz + 8]]) treeAt(B, x, z, 1.2);
  S.add(B.mesh()); collide(cx - 2.4, cz - 2.4, cx + 2.4, cz + 2.4);
  W.marketLamps = [[cx - 22, cz - 14], [cx + 22, cz - 14], [cx - 22, cz + 12], [cx + 22, cz + 12], [cx - 8, cz + 14], [cx + 8, cz + 14]];
  const stalls = [
    { id: 'seeds', name: 'Seeds & Starts', a: '#5aa877', b: '#f6ead0', e: '🌱', x: cx - 14, z: cz - 10, ry: 0 },
    { id: 'buyer', name: 'Produce Buyer', a: '#dc5a3f', b: '#f6ead0', e: '🧺', x: cx, z: cz - 12, ry: 0 },
    { id: 'hardware', name: 'Hardware', a: '#4f8ad8', b: '#f6ead0', e: '🛠️', x: cx + 14, z: cz - 10, ry: 0 },
    { id: 'land', name: 'Land & Hiring', a: '#e8b04a', b: '#3a2e25', e: '🗺️', x: cx + 18, z: cz + 4, ry: -Math.PI / 2 },
  ];
  for (const s of stalls) {
    const g = stallMesh(s.name, s.a, s.b, s.e); g.position.set(s.x, 0, s.z); g.rotation.y = s.ry; S.add(g);
    pickBox(3.4, 2.4, 2.2, 0, 1.2, -.3, { type: 'stall', id: s.id }, g); W.picks.push(g);
    collideLocal(g, -1.7, -1.7, 1.7, .6);
  }
  // community board
  const bb = new Batch(), bxx = cx - 18, bzz = cz + 4;
  for (const z of [-1.2, 1.2]) bb.box(.12, 2.4, .12, '#8f5a34', bxx, 1.2, bzz + z); bb.slab(bxx - .06, 1.0, bzz - 1.3, bxx + .06, 2.2, bzz + 1.3, '#c48a55');
  for (let i = 0; i < 5; i++) bb.slab(bxx + .06, 1.15 + (i % 2) * .5, bzz - 1.1 + i * .42, bxx + .08, 1.55 + (i % 2) * .5, bzz - .8 + i * .42, ['#fffaf0', '#fff2b0', '#e8f4e0'][i % 3]);
  S.add(bb.mesh()); collide(bxx - .3, bzz - 1.4, bxx + .3, bzz + 1.4);
  sign(2.6, .5, textTex(520, 100, '#3a2e25', '#f0c04f', [['📌 Community Board', 52, 52, '"Baloo 2", "Apple Color Emoji", sans-serif']]), bxx + .12, 2.5, bzz, Math.PI / 2);
  pickBox(.8, 2.4, 2.8, bxx + .3, 1.2, bzz, { type: 'board' });
  sign(4, .8, textTex(600, 120, '#fffaf0', '#2b1f17', [['VALLEY MARKET', 72, 64]], { border: '#dc5a3f' }), cx, 3.4, cz + 17.5, Math.PI);
  const ar = new Batch(); for (const x of [-2.2, 2.2]) ar.box(.18, 3.4, .18, '#8f5a34', cx + x, 1.7, cz + 17.5); S.add(ar.mesh());
}
function buildNeighbor(nb) {
  const S = W.scene, B = new Batch(), dir = nb.north ? -1 : 1, hx = nb.x + 8, hz = nb.z + dir * 10, r = rng(hashStr(nb.id));
  // house
  B.slab(hx - 3, 0, hz - 2.5, hx + 3, 2.6, hz + 2.5, nb.color === '#5aa877' ? '#e8e0cc' : '#f2e6d0');
  B.add(GEO.box(6.6, .15, 3.2), shade(nb.color, -.15), hx, 3.3, hz - 1.25, -.62, 0, 0); B.add(GEO.box(6.6, .15, 3.2), shade(nb.color, -.15), hx, 3.3, hz + 1.25, .62, 0, 0);
  const gs = new THREE.Shape([new THREE.Vector2(-2.5, 0), new THREE.Vector2(2.5, 0), new THREE.Vector2(0, 1.6)]);
  for (const gx of [hx - 3, hx + 3]) B.add(new THREE.ExtrudeGeometry(gs, { depth: .05, bevelEnabled: false }), '#f2e6d0', gx + (gx > hx ? .05 : 0), 2.6, hz, 0, Math.PI / 2, 0);
  B.slab(hx - .5, 0, hz - dir * 2.52 - .02, hx + .5, 2, hz - dir * 2.52 + .02, '#8f5a34');
  for (const s of [-1.8, 1.8]) B.slab(hx + s - .4, 1.1, hz - dir * 2.52 - .02, hx + s + .4, 1.8, hz - dir * 2.52 + .02, '#cfe6ec');
  collide(hx - 3, hz - 2.5, hx + 3, hz + 2.5);
  // field
  const fx = nb.x - 10, fz = nb.z - 5;
  for (let i = 0; i < 6; i++) for (let j = 0; j < 6; j++) {
    const x = fx + i * 2, z = fz + j * 2; B.slab(x - .75, 0, z - .75, x + .75, .12, z + .75, '#5a3e2c');
    const sp = nb.crops[(i + j) % nb.crops.length]; W.staticPlants.push({ sp, stage: 3 + Math.floor(r() * 3), pos: new V3(x, .12, z), ry: r() * 6 });
  }
  treeAt(B, hx + 6, hz, 1.2); treeAt(B, nb.x - 14, nb.z + dir * 8, 1);
  // farm stand at the road
  const sx = nb.x, sz = nb.north ? -13.5 : -2.5;
  B.slab(sx - 1.2, 0, sz - .4, sx + 1.2, .95, sz + .4, '#c48a55'); for (const x of [-1.15, 1.15]) B.slab(sx + x - .05, 0, sz - .05, sx + x + .05, 2.2, sz + .05, '#8f5a34');
  B.add(GEO.box(2.8, .08, 1.3), nb.color, sx, 2.2, sz, dir * .2, 0, 0);
  for (let i = 0; i < 4; i++) B.add(GEO.ico(.1, 0), CROPS[nb.crops[i % nb.crops.length]].crop, sx - .7 + i * .45, 1.05, sz);
  person(B, sx, sz + dir * .9, nb.color);
  S.add(B.mesh()); collide(sx - 1.2, sz - .4, sx + 1.2, sz + .4);
  sign(2.6, .5, textTex(520, 100, '#fffaf0', '#2b1f17', [[nb.farm, 54, 52]], { border: nb.color }), sx, 2.65, sz - dir * .1, nb.north ? 0 : Math.PI);
  pickBox(2.6, 2.2, 1.6, sx, 1.1, sz, { type: 'nstand', id: nb.id });
}

// ---------- held item ----------
const HELD = {};
export function setHeld(kind, sp) {
  const h = W.hand; h.clear();
  const B = new Batch();
  if (kind === 'can') { B.add(GEO.cyl(.07, .08, .14, 12), '#7fa8c8', 0, 0, 0); B.add(GEO.cyl(.012, .016, .16, 6), '#5a7a96', -.08, .04, 0, 0, 0, .9); B.add(GEO.cyl(.01, .01, .1, 6), '#5a7a96', .03, .09, 0, Math.PI / 2, 0, 0); }
  else if (kind === 'feed') { B.add(GEO.box(.12, .16, .07), '#c9965a', 0, 0, 0); B.add(GEO.box(.08, .05, .072), '#8fd16a', 0, .02, 0); }
  else if (kind === 'sing') { B.add(GEO.cyl(.012, .012, .12, 6), '#2b1f17', .02, .05, 0); B.add(GEO.sph(.03, 8, 6), '#2b1f17', 0, -.01, 0, 0, 0, 0, 1.2, .8, .8); }
  else if (kind === 'shears') { B.add(GEO.box(.02, .14, .01), '#c9d2dc', -.01, .06, 0, 0, 0, .2); B.add(GEO.box(.02, .14, .01), '#c9d2dc', .01, .06, 0, 0, 0, -.2); B.add(GEO.cyl(.03, .03, .015, 10), '#dc5a3f', -.03, -.03, 0, Math.PI / 2); B.add(GEO.cyl(.03, .03, .015, 10), '#dc5a3f', .03, -.03, 0, Math.PI / 2); }
  else if (kind === 'spray') { B.add(GEO.cyl(.04, .045, .15, 10), '#9fd6e6', 0, 0, 0); B.add(GEO.box(.05, .05, .04), '#ffffff', 0, .1, 0); }
  else if (kind === 'seeds' && sp) { B.add(GEO.box(.11, .15, .015), '#f6ead0', 0, 0, 0); B.add(GEO.ico(.03, 0), CROPS[sp].crop, 0, .01, .01); }
  else if (kind === 'place') { B.add(GEO.box(.13, .13, .13), '#c9965a', 0, 0, 0); }
  if (B.parts.length) { const m = B.mesh(); m.renderOrder = 10; h.add(m); }
  if (kind === 'carry' && sp) { const g = plantGeo(sp.sp, sp.stage, sp.stage === 5 && sp.harvestReady); const m = new THREE.Mesh(g, vcMat()); const s = .35 / Math.max(.2, plantHeight(sp.sp, sp.stage)); m.scale.setScalar(Math.min(1, s)); m.position.set(-.05, -.12, -.1); h.add(m); const pot = new THREE.Mesh(GEO.cyl(.08, .06, .1, 12), toon(POT_COLORS[sp.pot || 0])); pot.position.set(-.05, -.17, -.1); h.add(pot); }
}

// ---------- sky ----------
const SKYC = { day: '#bfe0ee', sunset: '#f0a88a', night: '#2c3062', dawn: '#f3c8b8' }, FOGC = { day: '#dcebe0', sunset: '#e8b49a', night: '#3a3d6a', dawn: '#ecd2c0' };
const _a = new THREE.Color(), _b = new THREE.Color();
const pcol = (map, p) => { const [a, b, t] = phaseMix(p); return _a.set(map[a]).clone().lerp(_b.set(map[b]), t); };
export function updateSky(ms, px, pz) {
  const p = dayPAt(ms), n = nightness(p);
  const bgc = pcol(SKYC, p); W.scene.background = bgc;
  if (!W.scene.fog) W.scene.fog = new THREE.Fog(bgc, 60, 300);
  W.scene.fog.color.copy(pcol(FOGC, p));
  W.hemi.intensity = 1.5 - n * .55; W.hemi.color.set(n > .5 ? '#aab4ee' : '#fff6e6');
  const u = ((p + .08) % 1) / .64, up = u >= 0 && u <= 1 ? Math.sin(Math.PI * u) : 0;
  W.sun.intensity = Math.max(.15, 1.9 * up); W.sun.color.set(up < .4 ? '#ffb27a' : '#fff1d8');
  const a = (u - .5) * Math.PI; W.sun.position.set(px + Math.sin(a) * 80, 20 + up * 90, pz - 40); W.sun.target.position.set(px, 0, pz);
  W.sunDisc.position.set(px + Math.sin(a) * 400, -20 + up * 260, pz - 300); W.sunDisc.visible = up > .02;
  W.stars.material.opacity = Math.max(0, n - .4) * 1.6; W.stars.position.set(px, 0, pz);
  W.lamp.intensity = n * 6; W.porchLamp.intensity = n * 5;
  W.glowMat.color.set(n > .3 ? '#ffd27a' : '#c9b48a');
}
export function render() { W.renderer.render(W.scene, W.camera); }
export function resize(w, h) { W.renderer.setSize(w, h, false); W.camera.aspect = w / h; W.camera.fov = w < h ? 78 : 66; W.camera.updateProjectionMatrix(); }

// ---------- picking ----------
const ray = new THREE.Raycaster();
export function pickAt(nx, ny) {
  ray.setFromCamera({ x: nx, y: ny }, W.camera); ray.far = 60;
  const targets = [W.pickGroup, W.plantGroup, soil, landGroup, equipGroup, decoGroup, W.pkgGroup, ...W.picks, W.ground];
  const hits = ray.intersectObjects(targets, true);
  for (const h of hits) {
    const o = h.object;
    if (o.isInstancedMesh && o === soil) return { type: 'bed', key: soilKeys[h.instanceId], point: h.point, dist: h.distance };
    if (o.isInstancedMesh && o.parent === W.plantGroup) {
      for (const e of inst.values()) if (e.mesh === o) { const ref = e.refs[h.instanceId]; if (ref) return { type: 'plant', key: ref, point: h.point, dist: h.distance }; }
      continue;
    }
    let u = o; while (u && !u.userData.pick) u = u.parent;
    if (u) return { ...u.userData.pick, point: h.point, dist: h.distance };
  }
  return null;
}
