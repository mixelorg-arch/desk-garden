// Save data, the real-time plant simulation and the economy.
import { CROPS, POTS, ZONE_MAX, ITEMS, NEIGHBORS, BUYERS, NAMES, HOUR, PARCEL, GRID, BEDS, BED_PITCH, POT_COLORS, landPrice, hash, hashStr, dayKey, clamp, fmtDur } from './data.js';

// Shared hub so modules can reach each other without import cycles.
export const G = { state: null, ui: null, world: null };
const say = (msg, o) => G.ui && G.ui.toast(msg, o);
const dirty = () => { if (G.world) G.world.dirty = true; };

const SAVE = 'deskgarden.v3';
export function freshState() {
  return {
    v: 3, coins: 60, rep: 0, clock: 0, savedAt: Date.now(), lastDay: null, nextId: 1, muted: false,
    seeds: { lettuce: 6, carrot: 4, sunflower: 1 }, goods: {}, items: {}, barn: 0, van: false, can2: false,
    parcels: { '0,0': {} }, plants: {}, decos: [], orders: [], packages: [], listings: [], requests: [], sold: [],
    stats: { earned: 0, harvested: 0, sales: 0 }, player: null, tut: 0,
  };
}
export function load() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SAVE) || 'null'); } catch (e) {}
  if (!s || s.v !== 3) { s = freshState(); migrateV1(s); }
  G.state = Object.assign(freshState(), s);
  return G.state;
}
export function save() { try { G.state.savedAt = Date.now(); localStorage.setItem(SAVE, JSON.stringify(G.state)); } catch (e) {} }

// Bring plants and coins over from the 2D version.
function migrateV1(s) {
  let o = null;
  try { o = JSON.parse(localStorage.getItem('deskgarden.v1') || 'null'); } catch (e) {}
  if (!o || !Array.isArray(o.plants)) return;
  s.coins += o.coins || 0;
  for (const [k, n] of Object.entries(o.inv || {})) if (CROPS[k]) s.seeds[k] = (s.seeds[k] || 0) + n;
  const small = ['sill1', 'sill2', 'desk', 'shelf'], mid = ['porch1', 'porch2', 'porch3', 'porch4'];
  let fi = 0;
  for (const p of o.plants) {
    if (!CROPS[p.sp]) continue;
    const tier = { shelf: 0, sillL: 0, sillR: 0, deskR: 0, deskL: 0, hang: 1, standT: 1, standB: 1, floor: 1 }[p.slot] ?? 2;
    let key = tier === 0 && small.length ? 'pot:' + small.shift() : tier === 1 && mid.length ? 'pot:' + mid.shift() : null;
    if (!key) { key = `f:0,0,${fi % BEDS},${Math.floor(fi / BEDS)}`; fi++; }
    s.plants[key] = { id: s.nextId++, sp: p.sp, name: p.name, stage: p.stage, prog: p.prog, water: p.water, food: p.food, joy: p.joy, health: p.health,
      pests: !!p.pests, overgrown: !!p.overgrown, harvestT: p.harvestT || 0, harvestReady: !!p.harvestReady, dead: !!p.dead, born: p.born || Date.now(), pot: p.pot || 0 };
  }
}

// ---------- locations ----------
export const POT = Object.fromEntries(POTS.map(p => [p.id, p]));
export const fieldKey = (px, pz, i, j) => `f:${px},${pz},${i},${j}`;
export function loc(key) {
  if (key.startsWith('pot:')) { const p = POT[key.slice(4)]; return { zone: p.zone, light: p.light, label: p.label, pot: p }; }
  const [px, pz, i, j] = key.slice(2).split(',').map(Number);
  const eq = G.state.parcels[px + ',' + pz] || {};
  return { zone: 'field', light: 3, label: eq.greenhouse ? 'Greenhouse bed' : 'Farm bed', px, pz, i, j, parcel: px + ',' + pz, eq };
}
export function bedPos(px, pz, i, j) { return { x: px * PARCEL + 1 + i * BED_PITCH, z: pz * PARCEL + 1 + j * BED_PITCH }; }
export const ownsParcel = (px, pz) => !!G.state.parcels[px + ',' + pz];
export const parcelCount = () => Object.keys(G.state.parcels).length;
export function canBuyParcel(px, pz) {
  if (px < 0 || pz < 0 || px >= GRID || pz >= GRID || ownsParcel(px, pz)) return false;
  return ownsParcel(px - 1, pz) || ownsParcel(px + 1, pz) || ownsParcel(px, pz - 1) || ownsParcel(px, pz + 1);
}
export const nextLandPrice = () => landPrice(parcelCount());

// ---------- plants ----------
export const zoneMax = key => ZONE_MAX[loc(key).zone];
export const isCapped = (p, key) => !p.dead && p.stage < 5 && p.stage >= zoneMax(key) && p.prog >= 1;
export const canLiveAt = (p, key) => p.stage <= zoneMax(key);
function lightFor(p, L) { return L.eq && L.eq.greenhouse ? CROPS[p.sp].light : L.light; }
export function lightNote(p, key) {
  const d = lightFor(p, loc(key)) - CROPS[p.sp].light;
  return d === 0 ? '☀️ Perfect light' : d > 0 ? (d > 1 ? '🔆 Far too bright' : '🔆 A bit bright') : (d < -1 ? '🌑 Far too dark' : '⛅ A bit dim');
}
export function growRate(p, key, n) {
  if (p.dead || p.water <= 8 || p.food <= 4) return 0;
  const sp = CROPS[p.sp], L = loc(key), eq = L.eq || {}, ld = Math.abs(lightFor(p, L) - sp.light);
  const night = eq.greenhouse ? 1 : 1 - .45 * n;
  return (1 / (sp.stageT * HOUR)) * [1.25, .8, .45][ld] * night * (.6 + .4 * p.joy / 100) * (.4 + .6 * p.health / 100)
    * (p.pests ? .5 : 1) * (p.water > 105 ? .6 : 1) * (p.stage < 2 ? 1.5 : 1) * (L.zone === 'indoor' ? 1.3 : 1)
    * (eq.beehive ? 1.15 : 1) * (eq.greenhouse ? 1.1 : 1);
}
const RATE = { food: 100 / (40 * HOUR), joy: 100 / (24 * HOUR), thirst: 100 / (20 * HOUR), dry: 100 / (10 * HOUR), soggy: 100 / (48 * HOUR),
  starve: 100 / (36 * HOUR), bugs: 100 / (30 * HOUR), badLight: 100 / (96 * HOUR), heal: 100 / (8 * HOUR) };

// off: false while playing, or {floor, log} while replaying time away
function simPlant(key, p, dt, off, n) {
  if (p.dead) return;
  const sp = CROPS[p.sp], L = loc(key), eq = L.eq || {};
  p.water = Math.max(0, p.water - sp.thirst * RATE.thirst * dt);
  p.food = Math.max(0, p.food - RATE.food * dt);
  p.joy = Math.max(0, p.joy - RATE.joy * dt);
  if (eq.sprinkler && p.water < 55) p.water = 80;
  if (eq.composter && p.food < 40) p.food = 85;
  if (eq.beehive && p.joy < 75) p.joy = 80;
  if (eq.scarecrow) p.pests = false;
  const ld = Math.abs(lightFor(p, L) - sp.light); let dh = 0;
  if (p.water <= 0) dh -= RATE.dry; else if (p.water > 105) dh -= RATE.soggy;
  if (p.food <= 0) dh -= RATE.starve; if (p.pests) dh -= RATE.bugs; if (ld >= 2) dh -= RATE.badLight;
  if (dh === 0 && p.water > 20 && p.food > 8) dh = RATE.heal;
  const rate = growRate(p, key, n);
  p.health = clamp(p.health + dh * dt, off ? off.floor : 0, 100);
  if (p.health <= 0) { p.dead = true; dirty(); if (off) off.log.dead.push(p.name); else say(`🥀 ${p.name} the ${sp.name.toLowerCase()} has withered. Tap it to compost.`); return; }
  if (rate > 0) {
    const max = zoneMax(key);
    if (p.stage < max) {
      p.prog += rate * dt;
      if (p.prog >= 1) { p.prog = 0; p.stage++; dirty(); if (off) off.log.grew.push(p.name); else say(`🌱 ${p.name} grew into a ${['seed', 'sprout', 'seedling', 'young plant', 'mature plant', 'ripe plant'][p.stage]}!`); }
    } else if (p.stage < 5) {
      const was = p.prog >= 1; p.prog = Math.min(1, p.prog + rate * dt);
      if (!was && p.prog >= 1) { dirty(); if (off) off.log.cap.push(p.name); else say(`↔️ ${p.name} is root-bound. Move it somewhere bigger.`); }
    } else if (!p.harvestReady) {
      p.harvestT += rate * dt * .8 * (p.overgrown ? .5 : 1);
      if (p.harvestT >= 1) { p.harvestReady = true; p.harvestT = 0; dirty(); if (off) off.log.hv.push(p.name); }
    }
  }
  if (p.stage >= 2 && !p.pests && !eq.scarecrow && Math.random() < dt / (40 * HOUR)) { p.pests = true; if (off) off.log.bugs.push(p.name); }
  if (p.stage >= 4 && !p.overgrown && Math.random() < dt / (30 * HOUR)) p.overgrown = true;
  // farmhand: harvest when ripe, compost the dead, replant annuals from your seed stock
  if (eq.farmhand && p.harvestReady) { const r = harvest(key, true); if (r && off) off.log.hand += r.qty; }
}

export function newPlant(sp, key) {
  const S = G.state, used = new Set(Object.values(S.plants).map(p => p.name)), free = NAMES.filter(n => !used.has(n));
  const name = free.length ? free[Math.floor(Math.random() * free.length)] : NAMES[Math.floor(Math.random() * NAMES.length)] + ' ' + (S.nextId % 100);
  return { id: S.nextId++, sp, name, stage: 0, prog: 0, water: 40, food: 70, joy: 60, health: 100, pests: false, overgrown: false, harvestT: 0, harvestReady: false, dead: false, born: Date.now(), pot: Math.floor(Math.random() * POT_COLORS.length) };
}
export function sow(sp, key) {
  const S = G.state;
  if (!S.seeds[sp] || S.plants[key]) return false;
  S.seeds[sp]--; if (!S.seeds[sp]) delete S.seeds[sp];
  S.plants[key] = newPlant(sp, key); dirty(); return S.plants[key];
}
export const goodsCount = () => Object.values(G.state.goods).reduce((a, b) => a + b, 0);
export const storageCap = () => 200 + 300 * G.state.barn;
export function harvest(key, byHand) {
  const S = G.state, p = S.plants[key]; if (!p || !p.harvestReady) return null;
  const sp = CROPS[p.sp];
  let qty = sp.yield[0] + Math.floor(Math.random() * (sp.yield[1] - sp.yield[0] + 1));
  const room = storageCap() - goodsCount();
  if (room <= 0) { if (!byHand) say('🛖 The barn is full. Sell some goods or extend the barn.'); return null; }
  qty = Math.min(qty, room);
  S.goods[p.sp] = (S.goods[p.sp] || 0) + qty; S.stats.harvested += qty;
  let seed = Math.random() < (sp.regrow ? .2 : .6);
  if (seed) S.seeds[p.sp] = (S.seeds[p.sp] || 0) + 1;
  if (sp.regrow) { p.harvestReady = false; p.harvestT = 0; }
  else {
    delete S.plants[key];
    if (byHand && loc(key).eq && loc(key).eq.farmhand && S.seeds[p.sp]) sow(p.sp, key);
  }
  dirty(); return { qty, seed, sp: p.sp };
}
export function movePlant(from, to) {
  const S = G.state, p = S.plants[from];
  if (!p || S.plants[to] || !canLiveAt(p, to)) return false;
  delete S.plants[from]; S.plants[to] = p; dirty(); return true;
}

// ---------- market ----------
const today = () => dayKey();
export function hotItem(day = today()) { const ks = Object.keys(CROPS); return ks[hashStr('hot' + day) % ks.length]; }
export function priceToday(sp, day = today()) {
  const base = CROPS[sp].price * (.78 + .44 * hash(hashStr(day + sp)));
  return Math.max(1, Math.round(base * (hotItem(day) === sp ? 1.5 : 1) * 10) / 10);
}
export function sellAtMarket(sp, qty) {
  const S = G.state; qty = Math.min(qty, S.goods[sp] || 0); if (qty <= 0) return 0;
  const total = Math.round(priceToday(sp) * qty);
  S.goods[sp] -= qty; if (!S.goods[sp]) delete S.goods[sp];
  S.coins += total; S.stats.earned += total; return total;
}
export function buySeeds(sp, qty, markup = 1) {
  const S = G.state, cost = Math.round(CROPS[sp].seed * qty * markup);
  if (S.coins < cost) return false; S.coins -= cost; S.seeds[sp] = (S.seeds[sp] || 0) + qty; return cost;
}
export function buyItem(k) {
  const S = G.state, it = ITEMS[k]; if (S.coins < it.price) return false;
  if (k === 'can2' && S.can2) return false; if (k === 'van' && S.van) return false;
  S.coins -= it.price;
  if (k === 'can2') S.can2 = true; else if (k === 'van') S.van = true; else if (k === 'barn') S.barn++;
  else S.items[k] = (S.items[k] || 0) + 1;
  dirty(); return true;
}
export function install(k, parcel) {
  const S = G.state, eq = S.parcels[parcel];
  if (!eq || eq[k] || !S.items[k]) return false;
  eq[k] = true; S.items[k]--; if (!S.items[k]) delete S.items[k]; dirty(); return true;
}
export function uninstall(k, parcel) { const eq = G.state.parcels[parcel]; if (!eq || !eq[k]) return false; delete eq[k]; G.state.items[k] = (G.state.items[k] || 0) + 1; dirty(); return true; }
export function placeDeco(k, x, z, ry) { const S = G.state; if (!S.items[k]) return false; S.items[k]--; if (!S.items[k]) delete S.items[k]; S.decos.push({ k, x, z, ry }); dirty(); return true; }
export function buyParcel(px, pz) {
  const S = G.state, price = nextLandPrice();
  if (!canBuyParcel(px, pz) || S.coins < price) return false;
  S.coins -= price; S.parcels[px + ',' + pz] = {}; dirty(); return price;
}

// ---------- online selling ----------
export function addListing(sp, qty, price) {
  const S = G.state; qty = Math.min(qty, S.goods[sp] || 0); if (qty <= 0) return false;
  S.goods[sp] -= qty; if (!S.goods[sp]) delete S.goods[sp];
  S.listings.push({ id: S.nextId++, sp, qty, price, at: Date.now() }); return true;
}
export function cancelListing(id) {
  const S = G.state, i = S.listings.findIndex(l => l.id === id); if (i < 0) return;
  const l = S.listings[i]; S.goods[l.sp] = (S.goods[l.sp] || 0) + l.qty; S.listings.splice(i, 1);
}
function simListings(dt, off) {
  const S = G.state;
  for (let i = S.listings.length - 1; i >= 0; i--) {
    const l = S.listings[i], ratio = l.price / priceToday(l.sp);
    const perHour = .9 * (S.van ? 2 : 1) * Math.pow(clamp(1.7 - ratio, .03, 1.2), 2.2);
    const e = perHour * dt / HOUR; let n = Math.floor(e) + (Math.random() < e % 1 ? 1 : 0);
    if (!n) continue; let units = 0; for (let k = 0; k < n; k++) units += 1 + Math.floor(Math.random() * 4); n = Math.min(units, l.qty);
    const pay = Math.round(n * l.price * .95);
    l.qty -= n; S.coins += pay; S.stats.earned += pay; S.stats.sales += n;
    const who = BUYERS[Math.floor(Math.random() * BUYERS.length)];
    S.sold.unshift({ who, sp: l.sp, n, pay, at: Date.now() }); S.sold.length = Math.min(S.sold.length, 30);
    if (off) off.log.online += pay; else say(`📬 ${who} bought ${n} ${CROPS[l.sp].name.toLowerCase()} online. +🪙${pay}`);
    if (!l.qty) S.listings.splice(i, 1);
  }
}

// ---------- community requests ----------
function genRequests(day) {
  const S = G.state, r = (k) => hash(hashStr(day + k)), scale = 1 + parcelCount() * .25, out = [];
  for (let i = 0; i < 3; i++) {
    const nb = NEIGHBORS[Math.floor(r('n' + i) * NEIGHBORS.length)];
    const pool = Object.keys(CROPS).filter(k => !CROPS[k].from || CROPS[k].from === nb.id);
    const sp = pool[Math.floor(r('s' + i) * pool.length)];
    const qty = Math.max(2, Math.round((3 + r('q' + i) * 9) * scale / Math.max(1, CROPS[sp].price / 8)));
    out.push({ id: day + ':' + i, nb: nb.id, sp, qty, mult: Math.round((1.3 + r('m' + i) * .6) * 10) / 10, rep: 1 + Math.floor(r('r' + i) * 3), done: false });
  }
  S.requests = out;
}
export function fillRequest(id) {
  const S = G.state, q = S.requests.find(x => x.id === id);
  if (!q || q.done || (S.goods[q.sp] || 0) < q.qty) return false;
  const pay = Math.round(CROPS[q.sp].price * q.qty * q.mult);
  S.goods[q.sp] -= q.qty; if (!S.goods[q.sp]) delete S.goods[q.sp];
  S.coins += pay; S.stats.earned += pay; S.rep += q.rep; q.done = true; return pay;
}

// ---------- seed deliveries ----------
export function orderSeeds(sp, qty) {
  const S = G.state, cost = Math.round(CROPS[sp].seed * qty * 1.2);
  if (S.coins < cost) return false; S.coins -= cost;
  const last = S.orders.reduce((m, o) => Math.max(m, o.at), S.clock);
  const at = Math.max(S.clock + 120, last + 45);
  S.orders.push({ sp, qty, at, from: S.clock }); return { cost, eta: at - S.clock };
}
export function openPackage() {
  const S = G.state, o = S.packages.shift(); if (!o) return null;
  S.seeds[o.sp] = (S.seeds[o.sp] || 0) + o.qty; dirty(); return o;
}

// ---------- day / night (follows the device clock) ----------
const HK = [[7, 0], [17.5, .36], [19, .48], [20.5, .58], [29, .88], [30, .95], [31, 1]];
export function dayPAt(ms) {
  const d = new Date(ms); let h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; if (h < 7) h += 24;
  for (let i = 0; i < HK.length - 1; i++) { const a = HK[i], b = HK[i + 1]; if (h >= a[0] && h <= b[0]) return a[1] + (b[1] - a[1]) * (h - a[0]) / (b[0] - a[0]); }
  return 0;
}
const KF = [[0, 'day'], [.36, 'day'], [.48, 'sunset'], [.58, 'night'], [.88, 'night'], [.95, 'dawn'], [1, 'day']];
export function phaseMix(p) { for (let i = 0; i < KF.length - 1; i++) { const a = KF[i], b = KF[i + 1]; if (p >= a[0] && p <= b[0]) return [a[1], b[1], (p - a[0]) / ((b[0] - a[0]) || 1)]; } return ['day', 'day', 0]; }
export function pval(map, p) { const [a, b, t] = phaseMix(p); return map[a] + (map[b] - map[a]) * t; }
export const nightness = p => pval({ day: 0, sunset: .3, night: 1, dawn: .35 }, p);

// ---------- the tick ----------
export function simulate(dt, off, ms) {
  const S = G.state, n = nightness(dayPAt(ms || Date.now()));
  for (const [key, p] of Object.entries(S.plants)) simPlant(key, p, dt, off, n);
  for (let i = S.orders.length - 1; i >= 0; i--) {
    const o = S.orders[i];
    if (S.clock >= o.at) { S.orders.splice(i, 1); S.packages.push({ sp: o.sp, qty: o.qty }); dirty(); if (off) off.log.box++; else { G.ui && G.ui.sfx('bell'); say('🔔 Ding-dong! A seed delivery is on the porch.', { go: 'porch', goLabel: 'Go' }); } }
  }
  simListings(dt, off);
  newDay(off, ms);
}
function newDay(off, ms) {
  const S = G.state, d = dayKey(ms || Date.now());
  if (S.lastDay === d) return;
  const first = !S.lastDay; S.lastDay = d;
  genRequests(d);
  if (first) return;
  let wages = 0; for (const eq of Object.values(S.parcels)) if (eq.farmhand) wages += ITEMS.farmhand.wage;
  S.coins = Math.max(0, S.coins - wages);
  S.coins += 10;
  if (off) { off.log.wages += wages; off.log.days++; }
  else say(`☀️ New day! Visit bonus +🪙10${wages ? ` · farmhands paid 🪙${wages}` : ''} · fresh requests on the board.`);
}
// Replay time away in steps (up to two weeks). Plants can't wither during the first 2 days away.
export function catchUp(sec) {
  const S = G.state; sec = Math.floor(clamp(sec, 0, 14 * 24 * HOUR)); if (sec < 5) return null;
  const log = { grew: [], cap: [], hv: [], dead: [], bugs: [], box: 0, online: 0, hand: 0, wages: 0, days: 0 };
  const off = { floor: sec < 48 * HOUR ? 8 : 0, log }, t0 = Date.now() - sec * 1000, step = sec > 2 * 86400 ? 300 : 60;
  let done = 0;
  while (done < sec) { const st = Math.min(step, sec - done); S.clock += st; done += st; simulate(st, off, t0 + done * 1000); }
  if (sec < 10 * 60) return null;
  const uniq = a => { const u = [...new Set(a)]; return u.length > 4 ? u.slice(0, 4).join(', ') + ` +${u.length - 4} more` : u.join(', '); }, parts = [];
  if (log.grew.length) parts.push(`🌱 ${uniq(log.grew)} grew`);
  if (log.hv.length) parts.push(`🧺 ${uniq(log.hv)} ready to harvest`);
  if (log.hand) parts.push(`🧑‍🌾 farmhands picked ${log.hand}`);
  if (log.online) parts.push(`📬 online sales +🪙${log.online}`);
  if (log.cap.length) parts.push(`↔️ ${uniq(log.cap)} need more room`);
  if (log.bugs.length) parts.push(`🐛 bugs on ${uniq(log.bugs)}`);
  if (log.box) parts.push(`📦 ${log.box} deliver${log.box > 1 ? 'ies' : 'y'} on the porch`);
  if (log.dead.length) parts.push(`🥀 ${uniq(log.dead)} withered`);
  if (log.days) parts.push(`☀️ ${log.days} new day${log.days > 1 ? 's' : ''} (+🪙${log.days * 10}${log.wages ? `, wages −🪙${log.wages}` : ''})`);
  const thirsty = Object.values(S.plants).filter(p => !p.dead && p.water < 20).map(p => p.name);
  if (thirsty.length) parts.push(`💧 ${uniq(thirsty)} thirsty`);
  return `Away ${fmtDur(sec)}. ` + (parts.length ? parts.join(' · ') : 'All quiet on the farm.');
}
