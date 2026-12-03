// Game data: crops, items, neighbors, places. All times are real hours.
export const HOUR = 3600;

// kind decides the 3D model; stageT = hours per growth stage; price = market price per unit of harvest
export const CROPS = {
  lettuce:    { name: 'Lettuce',    emoji: '🥬', seed: 3,  price: 7,  stageT: 3,   light: 3, thirst: 1,   yield: [1, 2], regrow: false, kind: 'leafy',     color: '#7cc05a', crop: '#a6d86a' },
  carrot:     { name: 'Carrot',     emoji: '🥕', seed: 5,  price: 5,  stageT: 4.5, light: 3, thirst: .8,  yield: [2, 4], regrow: false, kind: 'root',      color: '#6aa84f', crop: '#f08a2c' },
  wheat:      { name: 'Wheat',      emoji: '🌾', seed: 4,  price: 4,  stageT: 5,   light: 3, thirst: .6,  yield: [3, 5], regrow: false, kind: 'grain',     color: '#8db85a', crop: '#e8c25a' },
  strawberry: { name: 'Strawberry', emoji: '🍓', seed: 12, price: 4,  stageT: 6,   light: 3, thirst: 1,   yield: [3, 5], regrow: true,  kind: 'bush',      color: '#5f9e48', crop: '#e0402e' },
  tomato:     { name: 'Tomato',     emoji: '🍅', seed: 10, price: 5,  stageT: 8,   light: 3, thirst: 1,   yield: [3, 6], regrow: true,  kind: 'vine',      color: '#5f9e48', crop: '#e0402e' },
  corn:       { name: 'Corn',       emoji: '🌽', seed: 8,  price: 9,  stageT: 7,   light: 3, thirst: .9,  yield: [2, 3], regrow: false, kind: 'tall',      color: '#6aa84f', crop: '#f2d23a' },
  pumpkin:    { name: 'Pumpkin',    emoji: '🎃', seed: 15, price: 38, stageT: 11,  light: 3, thirst: 1.1, yield: [1, 2], regrow: false, kind: 'pumpkin',   color: '#5f9e48', crop: '#ee8a2a' },
  sunflower:  { name: 'Sunflower',  emoji: '🌻', seed: 8,  price: 12, stageT: 7,   light: 3, thirst: .8,  yield: [1, 2], regrow: false, kind: 'sunflower', color: '#6aa84f', crop: '#ffd23f' },
  rose:       { name: 'Rose',       emoji: '🌹', seed: 20, price: 14, stageT: 12,  light: 2, thirst: .8,  yield: [2, 3], regrow: true,  kind: 'flower',    color: '#4f8a42', crop: '#d93a4e' },
  lavender:   { name: 'Lavender',   emoji: '💜', seed: 14, price: 9,  stageT: 9,   light: 3, thirst: .4,  yield: [2, 4], regrow: true,  kind: 'flower',    color: '#7a9a6a', crop: '#9b7ad8' },
  monstera:   { name: 'Monstera',   emoji: '🪴', seed: 25, price: 45, stageT: 14,  light: 2, thirst: .6,  yield: [1, 1], regrow: true,  kind: 'monstera',  color: '#3f8f52', crop: '#3f8f52', house: true },
  fern:       { name: 'Fern',       emoji: '🌿', seed: 10, price: 16, stageT: 8,   light: 1, thirst: 1.1, yield: [1, 2], regrow: true,  kind: 'fern',      color: '#62a84e', crop: '#62a84e', house: true },
  cactus:     { name: 'Cactus',     emoji: '🌵', seed: 8,  price: 18, stageT: 12,  light: 3, thirst: .25, yield: [1, 1], regrow: true,  kind: 'cactus',    color: '#5e9a5a', crop: '#ff7aa8', house: true },
  blueberry:  { name: 'Blueberry',  emoji: '🫐', seed: 30, price: 6,  stageT: 10,  light: 3, thirst: .9,  yield: [5, 8], regrow: true,  kind: 'bush',      color: '#4f8a52', crop: '#4a5ad8', from: 'mabel', rep: 10 },
  chili:      { name: 'Chili',      emoji: '🌶️', seed: 12, price: 6,  stageT: 7,   light: 3, thirst: .7,  yield: [4, 6], regrow: true,  kind: 'vine',      color: '#4f8a42', crop: '#d8301e', from: 'kenji', rep: 5 },
  tulip:      { name: 'Tulip',      emoji: '🌷', seed: 16, price: 15, stageT: 6,   light: 3, thirst: .7,  yield: [1, 2], regrow: false, kind: 'flower',    color: '#5f9e48', crop: '#f06aa0', from: 'rosa', rep: 5 },
};
export const MARKET_SEEDS = Object.keys(CROPS).filter(k => !CROPS[k].from);
export const STAGES = ['Seed', 'Sprout', 'Seedling', 'Young plant', 'Mature', 'Ready'];

// Where a plant can live. Indoor pots are a nursery (faster early growth) but cap at seedling.
export const POTS = [
  { id: 'sill1', zone: 'indoor', light: 3, label: 'Window sill' },
  { id: 'sill2', zone: 'indoor', light: 3, label: 'Window sill' },
  { id: 'desk',  zone: 'indoor', light: 2, label: 'Desk' },
  { id: 'shelf', zone: 'indoor', light: 1, label: 'Wall shelf' },
  { id: 'porch1', zone: 'porch', light: 3, label: 'Porch stand' },
  { id: 'porch2', zone: 'porch', light: 3, label: 'Porch stand' },
  { id: 'porch3', zone: 'porch', light: 2, label: 'Porch stand, low' },
  { id: 'porch4', zone: 'porch', light: 2, label: 'Porch stand, low' },
];
export const ZONE_MAX = { indoor: 2, porch: 3, field: 5 };
export const POT_COLORS = ['#f2ead8', '#c8643c', '#8fae95', '#e8b04a', '#7f8fd0'];

// Things to buy. parcel = installed on one plot of land; deco = placed anywhere you own; upgrade = one-off
export const ITEMS = {
  can2:       { name: 'Big Watering Can', emoji: '🚿', price: 120, kind: 'upgrade', desc: 'Waters a 3×3 patch of beds with one tap.' },
  sprinkler:  { name: 'Sprinkler',        emoji: '💦', price: 180, kind: 'parcel',  desc: 'Keeps every bed on one plot of land watered.' },
  composter:  { name: 'Compost Spreader', emoji: '🪣', price: 160, kind: 'parcel',  desc: 'Keeps every bed on one plot of land fed.' },
  scarecrow:  { name: 'Scarecrow',        emoji: '🧍', price: 90,  kind: 'parcel',  desc: 'Keeps bugs off one plot of land.' },
  beehive:    { name: 'Beehive',          emoji: '🐝', price: 220, kind: 'parcel',  desc: 'Happy plants and +15% growth on one plot of land.' },
  farmhand:   { name: 'Farmhand',         emoji: '🧑‍🌾', price: 300, kind: 'parcel', wage: 40, desc: 'Harvests ripe crops on one plot of land and replants from your seeds. Paid 🪙40 a day.' },
  greenhouse: { name: 'Greenhouse',       emoji: '🏠', price: 900, kind: 'parcel',  desc: 'Perfect light for every plant, no slowdown at night, +10% growth.' },
  barn:       { name: 'Barn Extension',   emoji: '🛖', price: 400, kind: 'upgrade', desc: '+300 storage for harvested goods. Can be bought again.' },
  van:        { name: 'Delivery Van',     emoji: '🚐', price: 650, kind: 'upgrade', desc: 'Online buyers order twice as often.' },
  lantern:    { name: 'Lantern',          emoji: '🏮', price: 25,  kind: 'deco',    desc: 'Glows at night.' },
  bench:      { name: 'Bench',            emoji: '🪑', price: 40,  kind: 'deco',    desc: 'Somewhere to admire the view.' },
  gnome:      { name: 'Garden Gnome',     emoji: '🧙', price: 35,  kind: 'deco',    desc: 'Watches over the beds.' },
  tub:        { name: 'Flower Tub',       emoji: '💐', price: 20,  kind: 'deco',    desc: 'A splash of color.' },
  birdbath:   { name: 'Bird Bath',        emoji: '🐦', price: 60,  kind: 'deco',    desc: 'Birds visit in the morning.' },
};
export const PARCEL_ITEMS = Object.keys(ITEMS).filter(k => ITEMS[k].kind === 'parcel');

// The land: a 10×10 grid of 10 m plots = 1 hectare. Each plot of land holds 5×5 beds.
export const PARCEL = 10, GRID = 10, BEDS = 5, BED_PITCH = 2;
export const landPrice = owned => Math.round((300 + 60 * Math.pow(owned, 1.4)) / 10) * 10;

// Places in the world (meters; x east, z south)
export const PLACES = {
  desk:   { x: -17.7, z: 5.0, yaw: 0, label: 'Desk', emoji: '🖥️' },
  porch:  { x: -8.0, z: 5.4, yaw: Math.PI / 2, label: 'Porch', emoji: '🚪' },
  farm:   { x: 5, z: -2.5, yaw: Math.PI, label: 'Farm', emoji: '🌱' },
  market: { x: 157, z: -21, yaw: 0, label: 'Market', emoji: '🏪' },
  mabel:  { x: -110, z: -7, yaw: 0, label: "Mabel's Orchard", emoji: '🫐' },
  rosa:   { x: -70, z: -9, yaw: Math.PI, label: "Rosa's Flowers", emoji: '🌷' },
  kenji:  { x: 232, z: -9, yaw: Math.PI, label: "Kenji's Greens", emoji: '🌶️' },
};

export const NEIGHBORS = [
  { id: 'mabel', name: 'Mabel', farm: "Mabel's Orchard", x: -110, z: -34, north: true, crops: ['blueberry', 'strawberry', 'pumpkin', 'corn'], color: '#c86a5a', bio: 'Grows berries and bakes pies for the whole valley.' },
  { id: 'rosa',  name: 'Rosa',  farm: "Rosa's Flower Farm", x: -70, z: 16, crops: ['tulip', 'rose', 'lavender', 'sunflower'], color: '#d77fae', bio: 'Supplies flowers to every wedding in town.' },
  { id: 'kenji', name: 'Kenji', farm: "Kenji's Greens", x: 232, z: 16, crops: ['chili', 'lettuce', 'tomato', 'carrot'], color: '#5aa877', bio: 'Runs a salad bar and is always short on greens.' },
];
export const BUYERS = ['Ana', 'Ben', 'Chloe', 'Dev', 'Eli', 'Fatima', 'Gus', 'Hana', 'Ivo', 'Jade', 'Kai', 'Lena', 'Milo', 'Noor', 'Omar', 'Pia', 'Quinn', 'Ravi', 'Sol', 'Tess'];
export const NAMES = ['Pip', 'Sprig', 'Mochi', 'Bean', 'Clover', 'Juniper', 'Sunny', 'Olive', 'Pickle', 'Twig', 'Moss', 'Peaches', 'Kiwi', 'Basil', 'Biscuit', 'Nori', 'Tofu', 'Maple', 'Fig', 'Pebble', 'Dumpling', 'Sage'];

// small deterministic helpers
export function hash(n) { n |= 0; n = Math.imul(n ^ 61 ^ (n >>> 16), 9); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); n ^= n >>> 15; return (n >>> 0) / 4294967296; }
export function hashStr(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; }
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = Math.imul(s ^ (s >>> 15), 1 | s); s ^= s + Math.imul(s ^ (s >>> 7), 61 | s); return ((s ^ (s >>> 14)) >>> 0) / 4294967296; }; }
export const dayKey = (ms = Date.now()) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export function fmtDur(sec) { sec = Math.max(0, Math.round(sec)); const d = Math.floor(sec / 86400), h = Math.floor(sec % 86400 / 3600), m = Math.floor(sec % 3600 / 60); return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : m ? `${m}m` : `${sec}s`; }
export const coin = n => '🪙' + Math.round(n).toLocaleString();
