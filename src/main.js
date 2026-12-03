import * as THREE from 'three';
import data from './data/campus.json';
import { World } from './world/world.js';
import { Daylight } from './world/sky.js';
import { Player } from './player.js';
import { setAniso } from './world/textures.js';
import { updateVegetation } from './world/vegetation.js';
import { HOSTELS } from './data/places.js';
import { randomLook } from './world/avatar.js';
import { rng, hashStr } from './world/geo.js';
import { UI } from './ui.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const SHOT = params.has('shot');

const loadFill = $('load-fill'), loadMsg = $('load-msg');
const step = async (pct, msg) => { loadFill.style.width = pct + '%'; if (msg) loadMsg.textContent = msg; await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); };

const canvas = $('world');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT });
} catch (e) {
  loadMsg.textContent = 'This browser can’t start WebGL, so the campus can’t load here. Try Chrome or Safari on a newer device.';
  throw e;
}
const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer: coarse)').matches;
const quality = params.get('q') ? +params.get('q') : mobile ? 0.6 : 1;
renderer.setPixelRatio(Math.min(devicePixelRatio, quality < 1 ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.3, 12000);
camera.position.set(-300, 120, 600);

await step(10, 'Scanning your ID at the Main Gate…');
await document.fonts?.ready;
await step(25, 'Laying the Nobel laureate roads…');
const world = new World(data, scene, { quality });
await step(60, 'Filling the Sintex tanks on every roof…');
const sky = new Daylight(scene, renderer);

// ---- player identity
const PROGRAMMES = [
  ['BCE', 'B.Tech Computer Science & Engg.'], ['BCI', 'B.Tech CSE (IoT)'], ['BAI', 'B.Tech CSE (AI & ML)'], ['BDS', 'B.Tech CSE (Data Science)'],
  ['BIT', 'B.Tech Information Technology'], ['BEC', 'B.Tech Electronics & Comm.'], ['BEE', 'B.Tech Electrical & Electronics'], ['BEI', 'B.Tech Electronics & Instr.'],
  ['BME', 'B.Tech Mechanical Engg.'], ['BCL', 'B.Tech Civil Engg.'], ['BCH', 'B.Tech Chemical Engg.'], ['BBT', 'B.Tech Biotechnology'], ['MIS', 'M.Tech (Int.) Software Engg.'],
];
const saved = JSON.parse(localStorage.getItem('vit.id') || 'null');
const me = saved || { name: '', year: 25, prog: 'BCE', hostel: '', look: 'm', num: 1000 + Math.floor(Math.random() * 4999) };
const regOf = (m) => `${m.year}${m.prog}${String(m.num).padStart(4, '0')}`;
const lookOf = (m) => { const r = rng(hashStr(regOf(m) + m.name)); const f = m.look === 'f' ? true : m.look === 'm' ? false : r() < 0.5; return randomLook(r, f); };

const extras = [];
const player = new Player(scene, camera, world, lookOf(me), regOf(me));
const ui = new UI({ world, player, scene, camera, renderer, sky, data, me, regOf, lookOf, PROGRAMMES, HOSTELS, extras });

// time of day: follows IST unless the player picks a time
const istNow = () => { const d = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
ui.timeOverride = params.get('t') ? +params.get('t') : null;
ui.hours = () => (ui.state === 'welcome' && ui.timeOverride == null ? 17.35 : ui.timeOverride ?? istNow());

// optional extra layers, each in its own module so they can grow independently
const LAYERS = import.meta.glob(['./world/landmarks.js', './world/props.js', './world/life.js', './world/vehicles.js', './gameplay.js', './audio.js', './world/details.js']);
const LABELS = { landmarks: 'Switching on the TT fountain…', props: 'Painting kerbs black and yellow…', life: 'Waking up the hostels…', vehicles: 'Charging the battery cars…', gameplay: 'Publishing the FFCS timetable…', audio: 'Tuning the koels…', details: 'Sweeping the corridors…' };
for (const [path, load] of Object.entries(LAYERS)) {
  const k = path.match(/(\w+)\.js$/)[1];
  await step(66 + extras.length * 7, LABELS[k]);
  try {
    const m = await load();
    extras.push(await m.default({ scene, world, data, quality, camera, renderer, ui, player, sky, me, regOf }));
  } catch (e) { console.error(path, e); }
}


await step(96, 'Almost there — the lift at SJT is on the 9th floor…');

addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
});

let last = performance.now();
let elapsed = 0;
function frame() {
  const now = performance.now(); const dt = Math.min(0.05, (now - last) / 1000); last = now;
  elapsed += dt;
  const h = ui.hours();
  if (ui.state === 'play') player.update(dt);
  else ui.updateIntro(dt, elapsed);
  const focus = ui.state === 'play' ? player.pos : ui.introFocus;
  sky.update(h, focus);
  const night = sky.night;
  for (const m of world.facadeMats) m.emissiveIntensity = night * 0.62;
  for (const m of scene.userData.signMats || []) m.emissiveIntensity = night * 0.6;
  for (const m of world.waterMats) { m.normalMap.offset.x = elapsed * 0.01; m.normalMap.offset.y = elapsed * 0.006; }
  updateVegetation(elapsed);
  for (const e of extras) e?.update?.(dt, { elapsed, night, player, hours: h, camera });
  ui.update(dt, elapsed);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
await step(100, 'Welcome to VIT.');
$('loading').classList.add('done');
ui.showWelcome();
frame();
window.__vit = { world, player, ui, scene, camera, sky, renderer };
