// Boot, first-person controls, tap-to-act and the game loop.
import { CROPS, ITEMS, PLACES, PARCEL, GRID, clamp } from './data.js';
import * as St from './state.js';
import { W, buildWorld, syncPlants, syncLand, syncPackages, setHeld, updateSky, render, resize, pickAt, plantWorldPos } from './world.js';
import { UI, TOOLS, renderHotbar, selectTool, updateHUD, ensureAudio, closeSheet } from './ui.js';
const { G } = St;
const $ = s => document.querySelector(s);

const EYE = 1.6, REACH = 3.4, SPEED = 5.2, RAD = .3;
const P = { x: 0, z: 0, yaw: 0, pitch: -.15 };
const M = { player: P, sens: 1, uiOpen: false };
G.main = M;
window.DG = { G, St, P, M };
try { M.sens = (+localStorage.getItem('dg.sens') || 100) / 100; } catch (e) {}

// ---------- movement ----------
function blocked(x, z) {
  for (const c of W.colliders) if (x > c[0] - RAD && x < c[2] + RAD && z > c[1] - RAD && z < c[3] + RAD) return true;
  return false;
}
function moveBy(dx, dz) {
  let moved = false;
  if (!blocked(P.x + dx, P.z)) { P.x += dx; moved = true; }
  if (!blocked(P.x, P.z + dz)) { P.z += dz; moved = true; }
  P.x = clamp(P.x, -150, 270); P.z = clamp(P.z, -75, 115);
  return moved;
}
// teleport to a place with a quick fade
M.travel = place => {
  const p = PLACES[place]; if (!p) return; closeSheet(); auto = null;
  const f = $('#fade'); f.classList.add('on');
  setTimeout(() => { P.x = p.x; P.z = p.z; P.yaw = p.yaw; P.pitch = -.18; f.classList.remove('on'); }, 260);
};

// ---------- input ----------
const keys = new Set();
const stick = { id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
const look = new Map(); // pointerId -> {x, y, sx, sy, t, moved}
let auto = null; // {x, z, then, t}
const cv = $('#cv');
const stickEl = $('#stick'), knob = $('#stick i');
M.setUIOpen = v => { M.uiOpen = v; if (v) { keys.clear(); stopStick(); look.clear(); } };
function stopStick() { stick.id = null; stick.dx = stick.dy = 0; stickEl.hidden = true; }
cv.addEventListener('pointerdown', e => {
  ensureAudio(); if (M.uiOpen) return;
  cv.setPointerCapture(e.pointerId);
  const r = cv.getBoundingClientRect(), lx = e.clientX - r.left, ly = e.clientY - r.top;
  if (e.pointerType !== 'mouse' && stick.id === null && lx < r.width * .45 && ly > r.height * .4) {
    stick.id = e.pointerId; stick.ox = e.clientX; stick.oy = e.clientY; stick.dx = stick.dy = 0; auto = null;
    stickEl.hidden = false; stickEl.style.left = e.clientX + 'px'; stickEl.style.top = e.clientY + 'px'; knob.style.transform = '';
    return;
  }
  look.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false });
});
cv.addEventListener('pointermove', e => {
  if (e.pointerId === stick.id) {
    let dx = e.clientX - stick.ox, dy = e.clientY - stick.oy; const d = Math.hypot(dx, dy), m = 46;
    if (d > m) { dx *= m / d; dy *= m / d; }
    stick.dx = dx / m; stick.dy = dy / m; knob.style.transform = `translate(${dx}px,${dy}px)`; return;
  }
  const l = look.get(e.pointerId); if (!l) return;
  const dx = e.clientX - l.x, dy = e.clientY - l.y; l.x = e.clientX; l.y = e.clientY;
  if (Math.hypot(e.clientX - l.sx, e.clientY - l.sy) > 9) l.moved = true;
  if (!l.moved) return;
  const k = (e.pointerType === 'mouse' ? .0042 : .0065) * M.sens;
  P.yaw -= dx * k; P.pitch = clamp(P.pitch - dy * k, -1.35, 1.25);
});
function endPointer(e) {
  if (e.pointerId === stick.id) { stopStick(); return; }
  const l = look.get(e.pointerId); if (!l) return; look.delete(e.pointerId);
  if (!l.moved && performance.now() - l.t < 450 && !M.uiOpen) {
    const r = cv.getBoundingClientRect();
    tap((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  }
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', e => { if (e.pointerId === stick.id) stopStick(); look.delete(e.pointerId); });
cv.addEventListener('contextmenu', e => e.preventDefault());
addEventListener('keydown', e => {
  if (M.uiOpen) { if (e.key === 'Escape') closeSheet(); return; }
  if (e.target.tagName === 'INPUT') return;
  const k = e.key.toLowerCase(); keys.add(k);
  if (k >= '1' && k <= '8') selectTool(+k - 1);
  if (k === 'm') UI.open.map(false);
  if (k === 'escape') { if (UI.carry) M.cancelCarry(); UI.place = null; M.updateHeld(); }
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

// ---------- held item ----------
M.updateHeld = () => {
  if (UI.carry) setHeld('carry', UI.carry.plant);
  else if (UI.place) setHeld('place');
  else { const t = TOOLS[UI.tool].id; setHeld(t === 'seeds' ? 'seeds' : t, UI.seed); }
};
let swing = 0;

// ---------- carrying plants ----------
M.startCarry = key => {
  const S = G.state, p = S.plants[key]; if (!p) return;
  if (p.dead) { UI.toast('Compost withered plants instead.'); return; }
  delete S.plants[key]; UI.carry = { from: key, plant: p }; UI.place = null; W.dirty = true; UI.sfx('pick');
  UI.toast(`🪴 Picked up ${p.name}. Tap an empty pot or farm bed. Plants up to ${p.stage >= 3 ? 'this size need a farm bed' : 'seedling size fit indoor pots'}.`, { ms: 4200 });
  M.updateHeld(); updateHUD();
};
M.cancelCarry = () => {
  if (!UI.carry) return; const S = G.state;
  if (!S.plants[UI.carry.from]) S.plants[UI.carry.from] = UI.carry.plant;
  else { // spot got taken; find any free bed
    const k = Object.keys(S.parcels).flatMap(pk => { const [px, pz] = pk.split(',').map(Number); const a = []; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) a.push(St.fieldKey(px, pz, i, j)); return a; }).find(k => !S.plants[k]);
    if (k) S.plants[k] = UI.carry.plant;
  }
  UI.carry = null; W.dirty = true; M.updateHeld(); updateHUD();
};
function dropAt(key) {
  const S = G.state, p = UI.carry.plant;
  if (S.plants[key]) { UI.sfx('error'); UI.toast('That spot is taken.'); return; }
  if (!St.canLiveAt(p, key)) { UI.sfx('error'); UI.toast(St.loc(key).zone === 'indoor' ? `${p.name} is too big for an indoor pot.` : `${p.name} is too big for the porch. Use a farm bed.`); return; }
  S.plants[key] = p; if (p.prog >= 1 && p.stage < 5) p.prog = .999; UI.carry = null; W.dirty = true; UI.sfx('plant');
  UI.toast(`🪴 ${p.name} settled in: ${St.loc(key).label}. ${St.lightNote(p, key)}.`); M.updateHeld(); updateHUD();
}

// ---------- care ----------
M.act = (key, k) => {
  const S = G.state, p = S.plants[key]; if (!p) return false;
  if (p.dead) { UI.open.care(key); return false; }
  const fx = msg => { UI.toast(msg, { ms: 1800 }); swing = 1; };
  if (k === 'water') {
    const near = [key];
    if (S.can2 && !key.startsWith('pot:')) { const a = plantWorldPos(key); for (const [k2, q] of Object.entries(S.plants)) if (k2 !== key && !q.dead && !k2.startsWith('pot:') && plantWorldPos(k2).distanceTo(a) < 2.9) near.push(k2); }
    for (const k2 of near) { const q = S.plants[k2]; q.water = Math.min(125, q.water + 38); }
    UI.sfx('water'); fx(`💧 Watered ${p.name}${near.length > 1 ? ` and ${near.length - 1} more` : ''}${p.water > 105 ? '. That’s plenty!' : ''}`);
  } else if (k === 'feed') { p.food = Math.min(100, p.food + 40); UI.sfx('feed'); fx(`🟤 ${p.name} had a snack.`); }
  else if (k === 'sing') { p.joy = Math.min(100, p.joy + 35); UI.sfx('love'); fx(`🎵 ${p.name} loved that song.`); }
  else if (k === 'spray') { if (!p.pests) { UI.toast('No bugs here.'); return false; } p.pests = false; UI.sfx('spray'); fx(`🧴 Bugs gone from ${p.name}.`); }
  else if (k === 'trim') { if (!p.overgrown) { UI.toast('Nothing to trim.'); return false; } p.overgrown = false; UI.sfx('snip'); fx(`✂️ ${p.name} looks tidy.`); }
  else if (k === 'harvest') {
    const r = St.harvest(key, true);
    if (!r) { UI.sfx('error'); if (St.goodsCount() >= St.storageCap()) UI.toast('🛖 Barn is full. Sell some goods first.'); return false; }
    UI.sfx('coin'); fx(`🧺 +${r.qty} ${CROPS[r.sp].emoji} ${CROPS[r.sp].name.toLowerCase()}${r.seed ? ' and a seed 🌱' : ''}`);
  }
  W.dirty = true; renderHotbar(); return true;
};
M.sowAt = (key, sp) => {
  const S = G.state;
  if (!sp || !S.seeds[sp]) { UI.open.sow(key); return; }
  const p = St.sow(sp, key); if (!p) return;
  UI.sfx('plant'); UI.seed = sp; swing = 1;
  UI.toast(`🌱 Sowed ${CROPS[sp].name.toLowerCase()}. Say hi to ${p.name}! Water it with 🚿.`); renderHotbar();
};

// ---------- tapping the world ----------
const REACHABLE = new Set(['plant', 'bed', 'pot', 'package', 'computer', 'stall', 'board', 'nstand', 'barn', 'mailbox', 'equip', 'deco', 'parcel']);
function tap(nx, ny) {
  const h = pickAt(nx, ny); if (!h) return;
  if (h.type === 'ground') {
    if (UI.place && placeAt(h.point)) return;
    if (h.dist > 1.5) auto = { x: h.point.x, z: h.point.z, then: null, t: 0 };
    return;
  }
  if (REACHABLE.has(h.type) && h.dist > REACH) { auto = { x: h.point.x, z: h.point.z, then: () => use(h), t: 0 }; UI.sfx('tap'); return; }
  use(h);
}
function parcelAt(x, z) { const px = Math.floor(x / PARCEL), pz = Math.floor(z / PARCEL); return px >= 0 && pz >= 0 && px < GRID && pz < GRID && St.ownsParcel(px, pz) ? px + ',' + pz : null; }
function placeAt(pt) {
  const k = UI.place, it = ITEMS[k], pk = parcelAt(pt.x, pt.z);
  if (it.kind === 'parcel') {
    if (!pk) { UI.sfx('error'); UI.toast('Tap a plot of land you own.'); return true; }
    if (G.state.parcels[pk][k]) { UI.sfx('error'); UI.toast(`This plot already has a ${it.name.toLowerCase()}.`); return true; }
    St.install(k, pk); UI.sfx('plant'); UI.toast(`${it.emoji} ${it.name} set up. It works on all 25 beds of this plot.`);
  } else {
    const home = pt.x > -40 && pt.x < 0 && pt.z > -2 && pt.z < 16;
    if (!pk && !home) { UI.sfx('error'); UI.toast('Place it on your land or around your house.'); return true; }
    St.placeDeco(k, pt.x, pt.z, P.yaw + Math.PI); UI.sfx('plant'); UI.toast(`${it.emoji} Placed! Tap it to pick it back up.`);
  }
  if (!G.state.items[k]) UI.place = null;
  M.updateHeld(); updateHUD(); return true;
}
function use(h) {
  const S = G.state, tool = TOOLS[UI.tool].id;
  if ((h.type === 'bed' || h.type === 'pot') && S.plants[h.key]) h = { ...h, type: 'plant' };
  if (UI.place && (h.type === 'bed' || h.type === 'plant' || h.type === 'equip')) { placeAt(h.point); return; }
  switch (h.type) {
    case 'plant': {
      if (UI.carry) { UI.sfx('error'); UI.toast('That spot is taken.'); return; }
      const p = S.plants[h.key]; if (!p) return;
      if (p.dead || tool === 'hand' || tool === 'seeds' || tool === 'bag') { if (tool === 'hand' && p.harvestReady) M.act(h.key, 'harvest'); else UI.open.care(h.key); return; }
      if (tool === 'can') M.act(h.key, 'water'); else if (tool === 'feed') M.act(h.key, 'feed'); else if (tool === 'sing') M.act(h.key, 'sing');
      else if (tool === 'spray') M.act(h.key, 'spray');
      else if (tool === 'shears') { if (p.overgrown) M.act(h.key, 'trim'); else if (p.harvestReady) M.act(h.key, 'harvest'); else UI.toast('Nothing to cut yet.'); }
      return;
    }
    case 'bed': case 'pot':
      if (UI.carry) { dropAt(h.key); return; }
      if (tool === 'seeds' && UI.seed && S.seeds[UI.seed]) M.sowAt(h.key, UI.seed); else UI.open.sow(h.key);
      return;
    case 'package': { const o = St.openPackage(); if (o) { UI.sfx('box'); UI.toast(`📦 ${o.qty} ${CROPS[o.sp].emoji} ${CROPS[o.sp].name} seeds added to your bag.`); renderHotbar(); } return; }
    case 'computer': UI.open.computer(); return;
    case 'stall': UI.open.stall(h.id); return;
    case 'board': UI.open.board(); return;
    case 'nstand': UI.open.neighbor(h.id); return;
    case 'barn': UI.open.bag(); return;
    case 'mailbox': UI.open.mail(); return;
    case 'equip': UI.open.equip(h.k, h.parcel); return;
    case 'deco': UI.open.deco(h.i); return;
    case 'parcel': if (St.canBuyParcel(h.px, h.pz)) UI.open.buyLand(h.px, h.pz); else UI.toast('Buy the land next to it first. Plots must touch your farm.'); return;
  }
}

// ---------- loop ----------
let last = performance.now(), acc = 0, hudT = 0, saveT = 0, refT = 0, lastWall = Date.now();
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  const wall = Date.now(), gap = (wall - lastWall) / 1000; lastWall = wall;
  const S = G.state;
  if (gap > 3) { const msg = St.catchUp(gap); if (msg) UI.toast(msg, { ms: 7000 }); W.dirty = true; }
  else { acc += gap; while (acc >= .25) { acc -= .25; S.clock += .25; St.simulate(.25); } }

  // walking
  let fx = 0, fz = 0;
  if (!M.uiOpen) {
    let f = 0, s = 0;
    if (keys.has('w') || keys.has('arrowup')) f += 1; if (keys.has('s') || keys.has('arrowdown')) f -= 1;
    if (keys.has('d')) s += 1; if (keys.has('a')) s -= 1;
    if (keys.has('arrowleft')) P.yaw += 2.2 * dt; if (keys.has('arrowright')) P.yaw -= 2.2 * dt;
    if (stick.id !== null) { f -= stick.dy; s += stick.dx; }
    const m = Math.hypot(f, s); if (m > 1) { f /= m; s /= m; }
    if (f || s) { auto = null; fx = (-Math.sin(P.yaw) * f + Math.cos(P.yaw) * s); fz = (-Math.cos(P.yaw) * f - Math.sin(P.yaw) * s); }
    const sp = SPEED * (keys.has('shift') ? 1.8 : 1);
    if (fx || fz) moveBy(fx * sp * dt, fz * sp * dt);
    if (auto) {
      const dx = auto.x - P.x, dz = auto.z - P.z, d = Math.hypot(dx, dz), stopAt = auto.then ? REACH - .6 : .4;
      auto.t += dt;
      if (d <= stopAt) { const t = auto.then; auto = null; if (t) t(); }
      else if (auto.t > 25) auto = null;
      else {
        const want = Math.atan2(-dx, -dz); let da = ((want - P.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;
        P.yaw += da * Math.min(1, dt * 6);
        const st = Math.min(d - stopAt + .01, SPEED * 1.3 * dt);
        if (!moveBy(dx / d * st, dz / d * st)) { auto.side = auto.side || (Math.random() < .5 ? 1 : -1); if (!moveBy(-dz / d * st * auto.side, dx / d * st * auto.side)) auto = null; }
        fx = 1;
      }
    }
  }
  const cam = W.camera, walking = !!(fx || fz);
  const bob = walking ? Math.sin(now / 130) * .035 : 0;
  cam.position.set(P.x, EYE + bob, P.z); cam.rotation.set(P.pitch, P.yaw, 0);
  swing = Math.max(0, swing - dt * 3);
  const hx = Math.min(.32, .6 * Math.tan(cam.fov * Math.PI / 360) * cam.aspect * .72);
  W.hand.position.set(hx + (walking ? Math.sin(now / 260) * .012 : 0), -.3 + bob * .4 + Math.sin(now / 900) * .006, -.6 + swing * .12);
  W.hand.rotation.set(-swing * .9, 0, swing * .3);

  if (W.dirty) { W.dirty = false; syncPlants(); syncLand(); syncPackages(); renderHotbar(); }
  updateSky(wall, P.x, P.z);
  render();

  hudT -= dt; if (hudT <= 0) { hudT = .5; updateHUD(); }
  refT -= dt; if (refT <= 0) { refT = 1.5; const a = document.activeElement; if (UI.isOpen() && !(a && a.tagName === 'INPUT')) UI.refresh(); }
  saveT -= dt; if (saveT <= 0) { saveT = 5; persist(); }
}
function persist() { const S = G.state; if (!S) return; S.player = { x: P.x, z: P.z, yaw: P.yaw, pitch: P.pitch }; St.save(); }
addEventListener('pagehide', persist);
document.addEventListener('visibilitychange', () => { if (document.hidden) persist(); else lastWall = Date.now() - 0; });

function fit() { const w = innerWidth, h = innerHeight; resize(w, h); }
addEventListener('resize', fit);

// ---------- boot ----------
async function boot() {
  const S = St.load();
  const away = (Date.now() - (S.savedAt || Date.now())) / 1000;
  try { await Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 2500))]); } catch (e) {}
  await buildWorld(cv);
  const sp = S.player && isFinite(S.player.x) ? S.player : PLACES.desk;
  Object.assign(P, { x: sp.x, z: sp.z, yaw: sp.yaw || 0, pitch: sp.pitch ?? -.15 });
  if (blocked(P.x, P.z)) Object.assign(P, { x: PLACES.desk.x, z: PLACES.desk.z, yaw: 0 });
  fit(); renderHotbar(); M.updateHeld();
  const msg = St.catchUp(away); St.simulate(0);
  W.dirty = true; lastWall = Date.now();
  $('#loading').classList.add('done'); setTimeout(() => $('#loading').remove(), 600);
  if (msg) UI.toast(msg, { ms: 8000 });
  else if (!S.tut) { S.tut = 1; setTimeout(() => UI.open.help(), 400); }
  requestAnimationFrame(t => { last = t; frame(t); });
}
boot().catch(err => { console.error(err); const l = $('#loading'); if (l) l.querySelector('p').textContent = 'Could not start: ' + err.message; });
