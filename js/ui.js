// HUD, hotbar, guide, toasts and every dialog.
import { CROPS, MARKET_SEEDS, STAGES, ITEMS, PARCEL_ITEMS, NEIGHBORS, PLACES, GRID, PARCEL, coin, fmtDur, clamp } from './data.js';
import * as St from './state.js';
const { G } = St;
const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export const UI = { tool: 0, seed: null, carry: null, place: null };
G.ui = UI;

// ---------- sound ----------
let AC = null;
export function ensureAudio() { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {} }
function tone(f, d, o = {}) {
  if (!AC || G.state.muted) return; const t0 = AC.currentTime + (o.at || 0), os = AC.createOscillator(), g = AC.createGain();
  os.type = o.type || 'triangle'; os.frequency.setValueAtTime(f, t0); if (o.to) os.frequency.exponentialRampToValueAtTime(o.to, t0 + d);
  g.gain.setValueAtTime(o.v || .05, t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + d); os.connect(g).connect(AC.destination); os.start(t0); os.stop(t0 + d + .03);
}
const SFX = {
  tap: () => tone(700, .05, { v: .03 }), water: () => { for (let i = 0; i < 7; i++) tone(1300 - i * 100, .06, { at: i * .06, v: .03 }); },
  feed: () => tone(300, .14, { to: 620, v: .05 }), love: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .14, { at: i * .11, v: .04 })),
  coin: () => { tone(988, .08, { type: 'square', v: .03 }); tone(1319, .2, { at: .08, type: 'square', v: .03 }); },
  bell: () => { tone(784, .4, { type: 'sine', v: .09 }); tone(622, .6, { type: 'sine', v: .09, at: .38 }); },
  plant: () => tone(220, .16, { to: 110, v: .07 }), grow: () => [523, 659, 784].forEach((f, i) => tone(f, .1, { at: i * .07, v: .03 })),
  error: () => tone(160, .15, { type: 'sawtooth', v: .03 }), snip: () => { tone(1800, .03, { v: .03 }); tone(1500, .03, { at: .07, v: .03 }); },
  spray: () => tone(2200, .25, { to: 700, type: 'sawtooth', v: .012 }), box: () => tone(400, .12, { to: 900, v: .05 }), pick: () => tone(440, .1, { to: 660, v: .05 }),
  buy: () => { tone(660, .08, { v: .04 }); tone(880, .12, { at: .08, v: .04 }); },
};
UI.sfx = k => { try { SFX[k] && SFX[k](); } catch (e) {} };

// ---------- toasts ----------
UI.toast = (msg, o = {}) => {
  const box = $('#toasts'); while (box.children.length > 2) box.firstChild.remove();
  const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg;
  if (o.go) { const b = document.createElement('button'); b.textContent = o.goLabel || 'Go'; b.onclick = () => { UI.travel(o.go); d.remove(); }; d.appendChild(b); }
  box.appendChild(d); setTimeout(() => d.remove(), o.ms || 3600);
};

// ---------- hotbar ----------
export const TOOLS = [
  { id: 'hand', emoji: '✋', name: 'Hand', tip: 'Tap a plant to look after it, or pick what’s ripe.' },
  { id: 'can', emoji: '🚿', name: 'Watering can', tip: 'Tap plants to water them.' },
  { id: 'feed', emoji: '🟤', name: 'Plant food', tip: 'Tap plants to feed them.' },
  { id: 'sing', emoji: '🎵', name: 'Sing', tip: 'Tap plants to cheer them up.' },
  { id: 'shears', emoji: '✂️', name: 'Shears', tip: 'Trim overgrown plants and cut ripe ones.' },
  { id: 'spray', emoji: '🧴', name: 'Bug spray', tip: 'Tap plants with bugs.' },
  { id: 'seeds', emoji: '🌱', name: 'Seeds', tip: 'Tap empty pots or beds to sow. Tap this slot again to switch seed.' },
  { id: 'bag', emoji: '🎒', name: 'Bag', tip: '' },
];
export function renderHotbar() {
  const S = G.state, hb = $('#hotbar');
  hb.innerHTML = TOOLS.map((t, i) => {
    let em = t.emoji, sub = '';
    if (t.id === 'seeds') { if (UI.seed && !S.seeds[UI.seed]) UI.seed = null; if (!UI.seed) UI.seed = Object.keys(S.seeds)[0] || null; if (UI.seed) { em = CROPS[UI.seed].emoji; sub = S.seeds[UI.seed]; } }
    if (t.id === 'can' && S.can2) em = '💦';
    return `<button class="slot${UI.tool === i ? ' on' : ''}" data-i="${i}" aria-label="${t.name}"><span class="em">${em}</span>${sub !== '' ? `<b>${sub}</b>` : ''}<i>${i + 1}</i></button>`;
  }).join('');
}
export function selectTool(i) {
  const t = TOOLS[i]; UI.sfx('tap');
  if (t.id === 'bag') { openBag(); return; }
  if (t.id === 'seeds' && UI.tool === i) { openSeedPick(); return; }
  if (t.id === 'seeds' && !Object.keys(G.state.seeds).length) { UI.toast('No seeds. Buy some at the market or order on the computer.'); }
  UI.tool = i; UI.place = null; renderHotbar(); G.main.updateHeld();
  if (t.tip) UI.toast(`${t.emoji} ${t.name}: ${t.tip}`, { ms: 2200 });
}
$('#hotbar').addEventListener('click', e => { const b = e.target.closest('.slot'); if (b) { ensureAudio(); selectTool(+b.dataset.i); } });

// ---------- HUD + guide ----------
let lastGuide = '';
export function updateHUD() {
  const S = G.state, p = St.dayPAt(Date.now()), n = St.nightness(p);
  $('#c-coins').textContent = coin(S.coins);
  $('#c-rep').textContent = '⭐ ' + S.rep;
  $('#c-goods').textContent = `🧺 ${St.goodsCount()}/${St.storageCap()}`;
  const d = new Date(); $('#c-time').textContent = `${n > .6 ? '🌙' : n > .25 ? '🌇' : '☀️'} ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
  const g = guide(); const el = $('#guide');
  if (g) { el.hidden = false; if (g.txt !== lastGuide) { el.querySelector('span').textContent = g.txt; lastGuide = g.txt; } el.dataset.go = g.go || ''; } else el.hidden = true;
  const bn = $('#banner');
  if (UI.carry) { bn.hidden = false; bn.querySelector('span').textContent = `Carrying ${UI.carry.plant.name}. Tap an empty pot or bed.`; }
  else if (UI.place) { bn.hidden = false; bn.querySelector('span').textContent = `Placing ${ITEMS[UI.place].emoji} ${ITEMS[UI.place].name}. Tap ${ITEMS[UI.place].kind === 'parcel' ? 'a plot of your land' : 'a spot on your land'}.`; }
  else bn.hidden = true;
}
$('#banner button').onclick = () => { if (UI.carry) G.main.cancelCarry(); UI.place = null; G.main.updateHeld(); updateHUD(); };
$('#guide').onclick = () => { const go = $('#guide').dataset.go; if (go) UI.travel(go); };
function guide() {
  const S = G.state, plants = Object.entries(S.plants), alive = plants.filter(([, p]) => !p.dead);
  if (UI.carry || UI.place || UI.isOpen()) return null;
  if (S.packages.length) return { txt: '📦 A seed delivery is on the porch. Tap the box.', go: 'porch' };
  if (!plants.length && Object.keys(S.seeds).length) return { txt: 'Tap a pot on the window sill to sow your first seed 🌱', go: 'desk' };
  const ready = alive.find(([, p]) => p.harvestReady); const th = alive.find(([, p]) => p.water < 20); const cap = alive.find(([k, p]) => St.isCapped(p, k));
  if (th) return { txt: `💧 ${th[1].name} is thirsty. Pick the 🚿 can and tap it.`, go: placeOf(th[0]) };
  if (ready) return { txt: `🧺 ${ready[1].name} the ${CROPS[ready[1].sp].name.toLowerCase()} is ready. Tap it with ✋ to harvest.`, go: placeOf(ready[0]) };
  if (cap) return { txt: `↔️ ${cap[1].name} needs more room. Tap it, then Move.`, go: placeOf(cap[0]) };
  if (St.goodsCount() > 0 && !S.stats.earned) return { txt: '🏪 Sell your harvest at the market, or online from the computer.', go: 'market' };
  if (!plants.length && !Object.keys(S.seeds).length) return { txt: '🌱 Out of seeds. Buy some at the market or order on the computer.', go: 'market' };
  if (St.parcelCount() < 3 && S.coins >= St.nextLandPrice()) return { txt: `🗺️ You can afford more land (${coin(St.nextLandPrice())}). Tap a FOR SALE sign.`, go: 'farm' };
  return null;
}
function placeOf(key) { return key.startsWith('pot:') ? (St.loc(key).zone === 'porch' ? 'porch' : 'desk') : 'farm'; }

// ---------- sheet (dialogs) ----------
const sheet = $('#sheet'); let cur = null;
function open(title, build, o = {}) { cur = { title, build, o }; sheet.classList.toggle('wide', !!o.wide); render(); sheet.hidden = false; G.main && G.main.setUIOpen(true); }
function render() {
  if (!cur) return; const html = cur.build();
  sheet.innerHTML = `<div class="sh-head"><h2>${cur.title}</h2><button class="x" data-a="close" aria-label="Close">✕</button></div><div class="sh-body">${html}</div>`;
  if (cur.o.after) cur.o.after();
}
export function closeSheet() { sheet.hidden = true; cur = null; G.main && G.main.setUIOpen(false); }
UI.refresh = () => { if (cur && !sheet.hidden) { const sc = sheet.querySelector('.sh-body')?.scrollTop || 0; render(); const b = sheet.querySelector('.sh-body'); if (b) b.scrollTop = sc; } };
UI.isOpen = () => !sheet.hidden;
let H = {};
sheet.addEventListener('click', e => {
  const b = e.target.closest('[data-a]'); if (!b) return; ensureAudio();
  const a = b.dataset.a; if (a === 'close') { UI.sfx('tap'); closeSheet(); return; }
  if (H[a]) H[a](b.dataset, b);
});
sheet.addEventListener('input', e => { const t = e.target; if (t.dataset.in && H[t.dataset.in]) H[t.dataset.in](t); });
const bar = (v, c) => `<div class="bar"><i style="width:${clamp(v, 0, 100)}%;background:${c}"></i></div>`;
const seedCost = (sp, mult) => Math.round(CROPS[sp].seed * mult);

// ---------- care card ----------
export function openCare(key) {
  H = {
    act: d => { G.main.act(key, d.k); UI.refresh(); },
    move: () => { closeSheet(); G.main.startCarry(key); },
    compost: () => { delete G.state.plants[key]; G.state.coins += 1; G.world.dirty = true; UI.toast('🍂 Back to the soil. +🪙1'); closeSheet(); },
  };
  open('🌿 Plant', () => {
    const S = G.state, p = S.plants[key]; if (!p) { setTimeout(closeSheet); return ''; }
    const sp = CROPS[p.sp], L = St.loc(key), n = St.nightness(St.dayPAt(Date.now())), r = St.growRate(p, key, n);
    const left = p.stage === 5 ? (p.harvestReady ? 0 : (1 - p.harvestT) / (.8 * (p.overgrown ? .5 : 1))) : 1 - p.prog;
    const eta = p.dead ? '' : St.isCapped(p, key) ? 'needs more room' : p.harvestReady ? 'ready now' : r > 0 ? '~' + fmtDur(left / r) : 'paused';
    const msgs = [];
    if (p.dead) msgs.push('This plant has withered. Compost it to free the spot.');
    else {
      if (p.water < 20) msgs.push('Thirsty! 💧'); if (p.water > 105) msgs.push('Soil is soggy. Hold off watering.'); if (p.food < 15) msgs.push('Hungry for plant food.');
      if (p.joy < 20) msgs.push('Feeling lonely. Sing to it 🎵'); if (p.pests) msgs.push('Bugs! Spray them 🐛'); if (p.overgrown) msgs.push('Overgrown. Give it a trim ✂️');
      if (St.isCapped(p, key)) msgs.push(L.zone === 'indoor' ? 'Root-bound! Move it to the porch stand or a farm bed.' : 'Root-bound! Move it to a farm bed.');
      if (p.harvestReady) msgs.push(sp.regrow ? 'Ripe! Harvest it and it will fruit again.' : 'Ripe! Harvesting clears the bed.');
    }
    const acts = p.dead ? `<button class="btn" data-a="compost">🍂 Compost</button>` :
      `<button class="btn" data-a="act" data-k="water">🚿 Water</button><button class="btn" data-a="act" data-k="feed">🟤 Feed</button><button class="btn" data-a="act" data-k="sing">🎵 Sing</button>`
      + (p.pests ? `<button class="btn" data-a="act" data-k="spray">🧴 Spray</button>` : '') + (p.overgrown ? `<button class="btn" data-a="act" data-k="trim">✂️ Trim</button>` : '')
      + (p.harvestReady ? `<button class="btn hot" data-a="act" data-k="harvest">🧺 Harvest</button>` : '') + `<button class="btn" data-a="move">↔️ Move</button>`;
    return `<div class="care-top"><div class="big">${sp.emoji}</div><div><b class="nm">${esc(p.name)}</b><div class="mut">${sp.name} · ${p.dead ? 'Withered' : STAGES[p.stage]} · age ${fmtDur((Date.now() - (p.born || Date.now())) / 1000)}</div><div class="mut">📍 ${L.label} · ${St.lightNote(p, key)}</div></div></div>
      <div class="row"><span class="lbl">${p.stage === 5 ? 'Next harvest' : 'Next stage'}</span>${bar((p.stage === 5 ? (p.harvestReady ? 1 : p.harvestT) : p.prog) * 100, 'var(--mint)')}<span class="eta">${eta}</span></div>
      <div class="stats"><div><span>💧 Water</span>${bar(p.water, p.water > 105 ? '#4a7ad0' : 'var(--sky2)')}</div><div><span>🟤 Food</span>${bar(p.food, 'var(--wood)')}</div><div><span>💖 Joy</span>${bar(p.joy, '#f28fb0')}</div><div><span>❤️ Health</span>${bar(p.health, 'var(--tomato)')}</div></div>
      ${msgs.length ? `<p class="note">${msgs.join(' ')}</p>` : ''}<div class="acts">${acts}</div>`;
  });
}

// ---------- sowing ----------
export function openSow(key) {
  H = { sow: d => { closeSheet(); G.main.sowAt(key, d.sp); }, go: () => { closeSheet(); UI.travel('market'); } };
  open('🌱 Sow a seed', () => {
    const S = G.state, L = St.loc(key), ks = Object.keys(S.seeds);
    const zoneNote = L.zone === 'indoor' ? 'Indoor pots are a nursery: seedlings grow 30% faster here, then need moving out.' : L.zone === 'porch' ? 'Porch pots hold plants up to the young stage.' : 'Farm beds hold a plant for its whole life.';
    if (!ks.length) return `<p>You have no seeds.</p><p class="mut">Buy them at the Seeds & Starts stall at the market, or order online from the computer at your desk.</p><div class="acts"><button class="btn hot" data-a="go">🏪 Go to the market</button></div>`;
    return `<p class="mut">📍 ${L.label}. ${zoneNote}</p><div class="list">${ks.map(k => { const c = CROPS[k]; return `<button class="item" data-a="sow" data-sp="${k}"><span class="em">${c.emoji}</span><span class="t"><b>${c.name}</b><small>${c.light === 3 ? 'Full sun' : c.light === 2 ? 'Soft light' : 'Shade'} · ${c.regrow ? 'harvest again and again' : 'one harvest'} · ~${Math.round(c.stageT * 4.3 / 24 * 10) / 10} days to harvest</small></span><span class="n">×${S.seeds[k]}</span></button>`; }).join('')}</div>`;
  });
}
function openSeedPick() {
  H = { pick: d => { UI.seed = d.sp; UI.tool = 6; closeSheet(); renderHotbar(); G.main.updateHeld(); } };
  open('🌱 Pick a seed', () => {
    const S = G.state, ks = Object.keys(S.seeds);
    if (!ks.length) return '<p>No seeds yet. Buy them at the market or on the computer.</p>';
    return `<div class="list">${ks.map(k => `<button class="item${UI.seed === k ? ' sel' : ''}" data-a="pick" data-sp="${k}"><span class="em">${CROPS[k].emoji}</span><span class="t"><b>${CROPS[k].name}</b></span><span class="n">×${S.seeds[k]}</span></button>`).join('')}</div>`;
  });
}

// ---------- the computer: FarmNet ----------
let netTab = 'shop', listSp = null, listQty = 1, listMult = 1.1;
export function openComputer() {
  H = {
    tab: d => { netTab = d.t; UI.refresh(); },
    order: d => { const r = St.orderSeeds(d.sp, +d.q); if (!r) { UI.sfx('error'); UI.toast('Not enough coins.'); return; } UI.sfx('buy'); UI.toast(`📦 ${d.q} ${CROPS[d.sp].name} seeds arrive on the porch in ~${fmtDur(r.eta)}.`); UI.refresh(); },
    lsp: d => { listSp = d.sp; listQty = Math.min(listQty, G.state.goods[d.sp] || 1); UI.refresh(); },
    lqty: t => { listQty = +t.value; t.closest('.lister').querySelector('[data-o=q]').textContent = listQty; },
    lmult: t => { listMult = +t.value / 100; updLister(t.closest('.lister')); },
    list: () => { if (!listSp) return; const price = Math.round(St.priceToday(listSp) * listMult * 10) / 10; if (St.addListing(listSp, listQty, price)) { UI.sfx('buy'); UI.toast(`📮 Listed ${listQty} ${CROPS[listSp].name.toLowerCase()} at 🪙${price} each.`); listSp = null; } UI.refresh(); },
    unlist: d => { St.cancelListing(+d.id); UI.refresh(); },
    visit: d => { closeSheet(); UI.travel(d.id); },
  };
  open('🖥️ FarmNet', () => {
    const S = G.state, tabs = [['shop', '🛒 Seeds'], ['sell', '📮 Sell online'], ['nb', '🏡 Neighbors'], ['stats', '📊 Farm']];
    let body = '';
    if (netTab === 'shop') {
      body = `<p class="mut">Delivered to your porch in about 2 minutes. Online prices are 20% above the market.</p>`
        + (S.orders.length ? `<p class="note">🚚 On the way: ${S.orders.map(o => `${o.qty} ${CROPS[o.sp].emoji} in ${fmtDur(o.at - S.clock)}`).join(', ')}</p>` : '')
        + `<div class="list">${MARKET_SEEDS.map(k => { const c = CROPS[k]; return `<div class="item"><span class="em">${c.emoji}</span><span class="t"><b>${c.name}</b><small>${c.regrow ? 'Keeps fruiting' : 'One harvest'} · sells ~🪙${c.price} each</small></span><span class="buys"><button class="btn sm" data-a="order" data-sp="${k}" data-q="1" ${S.coins < seedCost(k, 1.2) ? 'disabled' : ''}>1 · 🪙${seedCost(k, 1.2)}</button><button class="btn sm" data-a="order" data-sp="${k}" data-q="5" ${S.coins < seedCost(k, 6) ? 'disabled' : ''}>5 · 🪙${seedCost(k, 6)}</button></span></div>`; }).join('')}</div>`;
    } else if (netTab === 'sell') {
      const goods = Object.keys(S.goods);
      if (listSp && !S.goods[listSp]) listSp = null;
      body = `<p class="mut">List your harvest for buyers around the valley. Cheaper listings sell faster. FarmNet keeps 5%.</p>`
        + (goods.length ? `<div class="chips">${goods.map(k => `<button class="chipb${listSp === k ? ' on' : ''}" data-a="lsp" data-sp="${k}">${CROPS[k].emoji} ${S.goods[k]}</button>`).join('')}</div>` : '<p class="note">Your barn is empty. Harvest something first.</p>')
        + (listSp ? `<div class="lister" data-sp="${listSp}"><div class="row"><span class="lbl">Amount</span><input type="range" id="lq" min="1" max="${S.goods[listSp]}" value="${Math.min(listQty, S.goods[listSp])}" data-in="lqty"><b data-o="q">${Math.min(listQty, S.goods[listSp])}</b></div>
            <div class="row"><span class="lbl">Price</span><input type="range" id="lm" min="60" max="200" value="${Math.round(listMult * 100)}" data-in="lmult"><b data-o="p"></b></div><p class="mut" data-o="odds"></p>
            <button class="btn hot" data-a="list">📮 List it</button></div>` : '')
        + `<h3>Your listings</h3>` + (S.listings.length ? `<div class="list">${S.listings.map(l => `<div class="item"><span class="em">${CROPS[l.sp].emoji}</span><span class="t"><b>${l.qty} × 🪙${l.price}</b><small>today’s market price 🪙${St.priceToday(l.sp)}</small></span><button class="btn sm" data-a="unlist" data-id="${l.id}">Take down</button></div>`).join('')}</div>` : '<p class="mut">Nothing listed.</p>')
        + (S.sold.length ? `<h3>Recent sales</h3><div class="log">${S.sold.slice(0, 8).map(s => `<div>${esc(s.who)} bought ${s.n} ${CROPS[s.sp].emoji} · +🪙${s.pay}</div>`).join('')}</div>` : '');
    } else if (netTab === 'nb') {
      body = `<p class="mut">Your neighbors post requests on the market board. Helping them earns ⭐ reputation, which unlocks their special seeds.</p><div class="list">${NEIGHBORS.map(n => { const ex = Object.entries(CROPS).find(([, c]) => c.from === n.id); return `<div class="item"><span class="em">${PLACES[n.id].emoji}</span><span class="t"><b>${n.farm}</b><small>${n.bio} Special seed: ${ex[1].emoji} ${ex[1].name} (needs ⭐${ex[1].rep}).</small></span><button class="btn sm" data-a="visit" data-id="${n.id}">Visit</button></div>`; }).join('')}</div>`;
    } else {
      const plants = Object.values(S.plants), hands = Object.values(S.parcels).filter(e => e.farmhand).length;
      body = `<div class="statgrid"><div><b>${coin(S.stats.earned)}</b><span>earned</span></div><div><b>${S.stats.harvested}</b><span>harvested</span></div><div><b>${St.parcelCount()}/100</b><span>plots of land</span></div><div><b>${(St.parcelCount() / 100).toFixed(2)} ha</b><span>farm size</span></div><div><b>${plants.filter(p => !p.dead).length}</b><span>plants growing</span></div><div><b>${hands}</b><span>farmhands</span></div><div><b>⭐ ${S.rep}</b><span>reputation</span></div><div><b>${S.stats.sales}</b><span>sold online</span></div></div>`;
    }
    return `<div class="tabs">${tabs.map(([t, l]) => `<button class="tab${netTab === t ? ' on' : ''}" data-a="tab" data-t="${t}">${l}</button>`).join('')}</div>${body}`;
  }, { wide: true, after: () => { const l = sheet.querySelector('.lister'); if (l) updLister(l); } });
}
function updLister(el) {
  const sp = el.dataset.sp, price = Math.round(St.priceToday(sp) * listMult * 10) / 10, ratio = listMult;
  const perHour = .9 * (G.state.van ? 2 : 1) * Math.pow(clamp(1.7 - ratio, .03, 1.2), 2.2);
  el.querySelector('[data-o=p]').textContent = `🪙${price}`;
  el.querySelector('[data-o=odds]').textContent = `${Math.round(listMult * 100)}% of today’s price · about ${perHour >= 1 ? perHour.toFixed(1) + ' buyers an hour' : 'one buyer every ' + fmtDur(3600 / Math.max(.01, perHour))} (1–4 each)`;
}

// ---------- market stalls ----------
export function openStall(id) {
  if (id === 'seeds') {
    H = { buy: d => { if (!St.buySeeds(d.sp, +d.q)) { UI.sfx('error'); UI.toast('Not enough coins.'); return; } UI.sfx('buy'); UI.toast(`🌱 +${d.q} ${CROPS[d.sp].name} seeds`); renderHotbar(); UI.refresh(); } };
    open('🌱 Seeds & Starts', () => `<p class="mut">Market prices, straight into your bag. 🪙${G.state.coins.toLocaleString()} to spend.</p><div class="list">${MARKET_SEEDS.map(k => { const c = CROPS[k]; return `<div class="item"><span class="em">${c.emoji}</span><span class="t"><b>${c.name}</b><small>${c.light === 3 ? '☀️ sun' : c.light === 2 ? '⛅ soft light' : '🌑 shade'} · ${c.regrow ? 'keeps fruiting' : 'one harvest'} · ${c.yield[0]}–${c.yield[1]} per harvest · you have ${G.state.seeds[k] || 0}</small></span><span class="buys">${[1, 5, 10].map(q => `<button class="btn sm" data-a="buy" data-sp="${k}" data-q="${q}" ${G.state.coins < c.seed * q ? 'disabled' : ''}>${q} · 🪙${c.seed * q}</button>`).join('')}</span></div>`; }).join('')}</div>`, { wide: true });
  }
  if (id === 'buyer') {
    H = {
      sell: d => { const n = d.q === 'all' ? G.state.goods[d.sp] : +d.q; const got = St.sellAtMarket(d.sp, n); if (got) { UI.sfx('coin'); UI.toast(`🧺 Sold ${n} ${CROPS[d.sp].name.toLowerCase()} for 🪙${got}`); } UI.refresh(); },
      all: () => { let t = 0; for (const k of Object.keys(G.state.goods)) t += St.sellAtMarket(k, G.state.goods[k]); if (t) { UI.sfx('coin'); UI.toast(`🧺 Sold everything for 🪙${t}`); } UI.refresh(); },
    };
    open('🧺 Produce Buyer', () => {
      const S = G.state, hot = St.hotItem(), ks = Object.keys(S.goods);
      const total = ks.reduce((a, k) => a + Math.round(St.priceToday(k) * S.goods[k]), 0);
      return `<p class="note">🔥 Hot today: ${CROPS[hot].emoji} ${CROPS[hot].name} pays 50% more. Prices change every day.</p>`
        + (ks.length ? `<div class="list">${ks.map(k => `<div class="item"><span class="em">${CROPS[k].emoji}</span><span class="t"><b>${CROPS[k].name} ×${S.goods[k]}</b><small>🪙${St.priceToday(k)} each today (usually ~🪙${CROPS[k].price})</small></span><span class="buys"><button class="btn sm" data-a="sell" data-sp="${k}" data-q="1">Sell 1</button><button class="btn sm" data-a="sell" data-sp="${k}" data-q="all">All · 🪙${Math.round(St.priceToday(k) * S.goods[k])}</button></span></div>`).join('')}</div><div class="acts"><button class="btn hot" data-a="all">Sell everything · 🪙${total}</button></div>` : '<p>Your barn is empty. Bring your harvest here to sell it.</p>')
        + `<h3>Today’s prices</h3><div class="prices">${Object.keys(CROPS).map(k => `<span>${CROPS[k].emoji} 🪙${St.priceToday(k)}</span>`).join('')}</div>`;
    }, { wide: true });
  }
  if (id === 'hardware') {
    H = { buy: d => { if (!St.buyItem(d.k)) { UI.sfx('error'); UI.toast('Not enough coins.'); return; } UI.sfx('buy'); const it = ITEMS[d.k]; UI.toast(it.kind === 'upgrade' ? `${it.emoji} ${it.name} is yours!` : `${it.emoji} ${it.name} is in your bag 🎒. Open the bag to place it.`); renderHotbar(); UI.refresh(); } };
    open('🛠️ Hardware', () => { const S = G.state; return `<p class="mut">🪙${S.coins.toLocaleString()} to spend. Items go in your bag 🎒 until you place them.</p><div class="list">${Object.entries(ITEMS).map(([k, it]) => {
      const owned = k === 'can2' ? S.can2 : k === 'van' ? S.van : false;
      const have = k === 'barn' ? `extensions: ${S.barn}` : it.kind === 'upgrade' ? (owned ? 'owned' : '') : `in bag: ${S.items[k] || 0}`;
      return `<div class="item"><span class="em">${it.emoji}</span><span class="t"><b>${it.name}</b><small>${it.desc} ${have ? '· ' + have : ''}</small></span><button class="btn sm" data-a="buy" data-k="${k}" ${owned || S.coins < it.price ? 'disabled' : ''}>${owned ? 'Owned' : '🪙' + it.price}</button></div>`; }).join('')}</div>`; }, { wide: true });
  }
  if (id === 'land') openMap(true);
}

// ---------- community board ----------
export function openBoard() {
  H = { fill: d => { const pay = St.fillRequest(d.id); if (!pay) { UI.sfx('error'); return; } UI.sfx('coin'); UI.toast(`🤝 Delivered! +🪙${pay} and more ⭐ reputation`); UI.refresh(); } };
  open('📌 Community Board', () => { const S = G.state; return `<p class="mut">Neighbors post what they need each morning. They pay above market price and you earn ⭐ reputation. ⭐ ${S.rep} so far.</p><div class="list">${S.requests.map(q => { const nb = NEIGHBORS.find(n => n.id === q.nb), c = CROPS[q.sp], have = S.goods[q.sp] || 0, pay = Math.round(c.price * q.qty * q.mult);
    return `<div class="item${q.done ? ' done' : ''}"><span class="em">${c.emoji}</span><span class="t"><b>${nb.name} wants ${q.qty} ${c.name.toLowerCase()}</b><small>Pays 🪙${pay} (${q.mult}× market) · +⭐${q.rep} · you have ${have}</small></span>${q.done ? '<span class="n">✅</span>' : `<button class="btn sm" data-a="fill" data-id="${q.id}" ${have < q.qty ? 'disabled' : ''}>Deliver</button>`}</div>`; }).join('')}</div><p class="mut">New requests arrive tomorrow.</p>`; });
}

// ---------- neighbor farm stands ----------
export function openNeighbor(id) {
  const nb = NEIGHBORS.find(n => n.id === id), ex = Object.keys(CROPS).find(k => CROPS[k].from === id);
  H = {
    seed: d => { if (!St.buySeeds(d.sp, +d.q)) { UI.sfx('error'); UI.toast('Not enough coins.'); return; } UI.sfx('buy'); UI.toast(`🌱 +${d.q} ${CROPS[d.sp].name} seeds from ${nb.name}`); renderHotbar(); UI.refresh(); },
    sell: d => { const S = G.state, n = S.goods[d.sp] || 0; if (!n) return; const pay = Math.round(St.priceToday(d.sp) * 1.1 * n); S.goods[d.sp] = 0; delete S.goods[d.sp]; S.coins += pay; S.stats.earned += pay; UI.sfx('coin'); UI.toast(`${nb.name}: "Lovely, thank you!" +🪙${pay}`); UI.refresh(); },
  };
  open(`${PLACES[id].emoji} ${nb.farm}`, () => {
    const S = G.state, unlocked = S.rep >= CROPS[ex].rep, c = CROPS[ex];
    return `<p class="mut">${nb.bio}</p>
      <h3>${nb.name}’s special seed</h3><div class="list"><div class="item"><span class="em">${c.emoji}</span><span class="t"><b>${c.name}</b><small>${unlocked ? `Only grown here · ${c.yield[0]}–${c.yield[1]} per harvest · keeps fruiting` : `${nb.name} shares these with friends. Needs ⭐${c.rep} reputation (you have ⭐${S.rep}). Help neighbors on the market board.`}</small></span>${unlocked ? `<span class="buys">${[1, 5].map(q => `<button class="btn sm" data-a="seed" data-sp="${ex}" data-q="${q}" ${S.coins < c.seed * q ? 'disabled' : ''}>${q} · 🪙${c.seed * q}</button>`).join('')}</span>` : '<span class="n">🔒</span>'}</div></div>
      <h3>${nb.name} buys</h3><p class="mut">10% above today’s market price, for the crops ${nb.name} grows.</p>
      <div class="list">${nb.crops.map(k => `<div class="item"><span class="em">${CROPS[k].emoji}</span><span class="t"><b>${CROPS[k].name}</b><small>🪙${Math.round(St.priceToday(k) * 1.1 * 10) / 10} each · you have ${S.goods[k] || 0}</small></span><button class="btn sm" data-a="sell" data-sp="${k}" ${S.goods[k] ? '' : 'disabled'}>Sell all</button></div>`).join('')}</div>`;
  });
}

// ---------- bag ----------
export function openBag() {
  H = {
    seed: d => { UI.seed = d.sp; UI.tool = 6; closeSheet(); renderHotbar(); G.main.updateHeld(); },
    place: d => { UI.place = d.k; UI.tool = 0; closeSheet(); renderHotbar(); G.main.updateHeld(); updateHUD(); if (ITEMS[d.k].kind === 'parcel') UI.travel('farm'); },
  };
  open('🎒 Bag & Barn', () => {
    const S = G.state, goods = Object.keys(S.goods), seeds = Object.keys(S.seeds), items = Object.keys(S.items);
    return `<h3>🛖 Barn ${St.goodsCount()}/${St.storageCap()}</h3>${goods.length ? `<div class="prices">${goods.map(k => `<span>${CROPS[k].emoji} ${S.goods[k]}</span>`).join('')}</div>` : '<p class="mut">Empty. Harvested crops are stored here.</p>'}
      <h3>🌱 Seeds</h3>${seeds.length ? `<div class="chips">${seeds.map(k => `<button class="chipb" data-a="seed" data-sp="${k}">${CROPS[k].emoji} ${CROPS[k].name} ×${S.seeds[k]}</button>`).join('')}</div>` : '<p class="mut">None.</p>'}
      <h3>🧰 Items to place</h3>${items.length ? `<div class="list">${items.map(k => `<div class="item"><span class="em">${ITEMS[k].emoji}</span><span class="t"><b>${ITEMS[k].name} ×${S.items[k]}</b><small>${ITEMS[k].desc}</small></span><button class="btn sm" data-a="place" data-k="${k}">Place</button></div>`).join('')}</div>` : '<p class="mut">Buy sprinklers, beehives, farmhands and decorations at the Hardware stall.</p>'}
      <h3>⚙️ Upgrades</h3><p class="mut">${[S.can2 && '💦 Big watering can', S.van && '🚐 Delivery van', S.barn && `🛖 Barn ×${S.barn}`].filter(Boolean).join(' · ') || 'None yet.'}</p>`;
  });
}
export function openEquip(k, parcel) {
  H = { rm: () => { St.uninstall(k, parcel); UI.toast(`${ITEMS[k].emoji} Back in your bag.`); closeSheet(); } };
  open(`${ITEMS[k].emoji} ${ITEMS[k].name}`, () => `<p>${ITEMS[k].desc}</p><div class="acts"><button class="btn" data-a="rm">Pick up</button></div>`);
}
export function openDeco(i) {
  const d = G.state.decos[i]; if (!d) return;
  H = { rm: () => { G.state.decos.splice(i, 1); G.state.items[d.k] = (G.state.items[d.k] || 0) + 1; G.world.dirty = true; UI.toast('Back in your bag 🎒'); closeSheet(); } };
  open(`${ITEMS[d.k].emoji} ${ITEMS[d.k].name}`, () => `<p>${ITEMS[d.k].desc}</p><div class="acts"><button class="btn" data-a="rm">Pick up</button></div>`);
}
export function openBuyLand(px, pz) {
  H = { buy: () => { const p = St.buyParcel(px, pz); if (!p) { UI.sfx('error'); UI.toast('Not enough coins.'); return; } UI.sfx('coin'); UI.toast(`🗺️ Bought a new plot of land for 🪙${p}! 25 more beds to fill.`); closeSheet(); } };
  open('🗺️ Land for sale', () => { const price = St.nextLandPrice(), S = G.state; return `<p>A 10 × 10 m plot of land with 25 garden beds, next to your farm.</p><p class="mut">You own ${St.parcelCount()} of 100 plots (${(St.parcelCount() / 100).toFixed(2)} of 1 hectare). Each plot costs a bit more than the last.</p><div class="acts"><button class="btn hot" data-a="buy" ${S.coins < price ? 'disabled' : ''}>Buy for ${coin(price)}</button></div>${S.coins < price ? `<p class="note">You need ${coin(price - S.coins)} more.</p>` : ''}`; });
}
export function openMail() {
  open('📬 Mailbox', () => { const S = G.state; return S.sold.length ? `<div class="log">${S.sold.slice(0, 15).map(s => `<div>📬 ${esc(s.who)} bought ${s.n} ${CROPS[s.sp].emoji} ${CROPS[s.sp].name.toLowerCase()} · +🪙${s.pay}</div>`).join('')}</div>` : '<p>No letters yet. List some of your harvest online from the computer and buyers will write.</p>'; });
}

// ---------- map + travel ----------
export function openMap(landOffice) {
  H = { go: d => { closeSheet(); UI.travel(d.p); } };
  open(landOffice ? '🗺️ Land & Hiring' : '🗺️ Valley map', () => {
    const S = G.state;
    return (landOffice ? `<p class="mut">Tap a yellow plot to buy it. Next plot: ${coin(St.nextLandPrice())}. Farmhands, sprinklers and greenhouses are at the Hardware stall.</p>` : '')
      + `<canvas id="mapcv" width="640" height="460"></canvas><p class="mut">🟩 yours · 🟨 for sale · tap a yellow plot to buy it</p>
      <div class="travel">${Object.entries(PLACES).map(([k, p]) => `<button class="btn sm" data-a="go" data-p="${k}">${p.emoji} ${p.label}</button>`).join('')}</div>`;
  }, { wide: true, after: drawMap });
}
function drawMap() {
  const cv = $('#mapcv'); if (!cv) return; const q = cv.getContext('2d'), S = G.state;
  const X0 = -130, X1 = 250, Z0 = -60, Z1 = 110, sx = cv.width / (X1 - X0), sz = cv.height / (Z1 - Z0), s = Math.min(sx, sz);
  const T = (x, z) => [(x - X0) * s, (z - Z0) * s];
  q.fillStyle = '#a3c07f'; q.fillRect(0, 0, cv.width, cv.height);
  q.fillStyle = '#d9cfbe'; { const [a, b] = T(X0, -11); q.fillRect(a, b, cv.width, 6 * s); }
  for (let px = 0; px < GRID; px++) for (let pz = 0; pz < GRID; pz++) {
    const [a, b] = T(px * PARCEL, pz * PARCEL); q.fillStyle = St.ownsParcel(px, pz) ? '#5aa877' : St.canBuyParcel(px, pz) ? '#f0c04f' : '#b9cf9a';
    q.fillRect(a + 1, b + 1, PARCEL * s - 2, PARCEL * s - 2);
    const eq = S.parcels[px + ',' + pz]; if (eq && eq.greenhouse) { q.strokeStyle = '#fff'; q.lineWidth = 2; q.strokeRect(a + 3, b + 3, PARCEL * s - 6, PARCEL * s - 6); }
  }
  const lab = (t, x, z, c = '#2b1f17') => { const [a, b] = T(x, z); q.fillStyle = c; q.font = '700 13px Nunito, sans-serif'; q.textAlign = 'center'; q.fillText(t, a, b); };
  q.fillStyle = '#c86a5a'; { const [a, b] = T(-22, 2); q.fillRect(a, b, 10 * s, 7 * s); } lab('🏠 Home', -17, 14);
  q.fillStyle = '#e3d6bf'; { const [a, b] = T(136, -48); q.fillRect(a, b, 52 * s, 36 * s); } lab('🏪 Market', 162, -26);
  for (const n of NEIGHBORS) { q.fillStyle = '#c4b89f'; const [a, b] = T(n.x - 11, n.z - 6); q.fillRect(a, b, 22 * s, 12 * s); lab(PLACES[n.id].emoji + ' ' + n.name, n.x, n.z + (n.north ? -8 : 12)); }
  lab('Your farm · 1 ha', 50, 106, '#2b1f17');
  const P = G.main.player; { const [a, b] = T(P.x, P.z); q.fillStyle = '#dc5a3f'; q.beginPath(); q.arc(a, b, 6, 0, 7); q.fill(); q.strokeStyle = '#fff'; q.lineWidth = 2; q.stroke(); }
  cv.onclick = e => {
    const r = cv.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * cv.width / s + X0, z = (e.clientY - r.top) / r.height * cv.height / s + Z0;
    const px = Math.floor(x / PARCEL), pz = Math.floor(z / PARCEL);
    if (St.canBuyParcel(px, pz)) openBuyLand(px, pz);
  };
}
UI.travel = place => { G.main.travel(place); };

// ---------- menu ----------
export function openMenu() {
  let armed = false;
  H = {
    snd: () => { G.state.muted = !G.state.muted; UI.refresh(); }, help: () => openHelp(),
    reset: (d, b) => { if (!armed) { armed = true; b.textContent = 'Tap again to erase your farm'; return; } localStorage.removeItem('deskgarden.v3'); location.reload(); },
    sens: t => { G.main.sens = +t.value / 100; try { localStorage.setItem('dg.sens', t.value); } catch (e) {} },
  };
  open('☰ Menu', () => `<div class="acts col"><button class="btn" data-a="help">📖 How to play</button><button class="btn" data-a="snd">${G.state.muted ? '🔇 Sound off' : '🔊 Sound on'}</button>
    <div class="row"><span class="lbl">Look speed</span><input type="range" id="sens" min="40" max="200" value="${Math.round(G.main.sens * 100)}" data-in="sens"></div>
    <a class="btn" href="legacy-2d.html">🖼️ Classic 2D desk</a><button class="btn danger" data-a="reset">Start over</button></div>`);
}
export function openHelp() {
  open('📖 How to play', () => `<div class="help">
    <p><b>Move:</b> drag the left side of the screen to walk. Drag anywhere else to look around. Tap the ground to walk there. On a computer use W A S D and drag the mouse.</p>
    <p><b>Use things:</b> tap them. Pick a tool in the hotbar first: ✋ hand, 🚿 water, 🟤 food, 🎵 sing, ✂️ shears, 🧴 bug spray, 🌱 seeds. Tap 🎒 for your bag.</p>
    <p><b>Grow:</b> sow seeds in the indoor pots (a nursery), move seedlings to the porch stand, then to farm beds. Or sow straight into farm beds. Plants grow in real time over a day or two and need water a couple of times a day.</p>
    <p><b>Sell:</b> take your harvest to the Produce Buyer at the market (prices change daily), list it online from the computer, or deliver neighbor requests on the market board for extra pay and ⭐ reputation.</p>
    <p><b>Grow your farm:</b> buy more land up to a full hectare (100 plots). Sprinklers, compost spreaders, beehives, scarecrows, greenhouses and farmhands keep big farms running while you’re away.</p>
    <p><b>Visit:</b> walk the road or use the 🗺️ map to visit Mabel, Rosa and Kenji. Their stands sell special seeds once they trust you.</p></div>`);
}

UI.open = { care: openCare, sow: openSow, computer: openComputer, stall: openStall, board: openBoard, neighbor: openNeighbor, bag: openBag, equip: openEquip, deco: openDeco, buyLand: openBuyLand, mail: openMail, map: openMap, menu: openMenu, help: openHelp };
$('#b-map').onclick = () => { ensureAudio(); UI.sfx('tap'); openMap(false); };
$('#b-bag').onclick = () => { ensureAudio(); UI.sfx('tap'); openBag(); };
$('#b-menu').onclick = () => { ensureAudio(); UI.sfx('tap'); openMenu(); };
