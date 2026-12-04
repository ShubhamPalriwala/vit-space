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

// anything that goes wrong before the welcome screen shows up gets a readable message and a retry button,
// instead of a loading bar that never finishes
let booted = false;
let failed = false;
const fail = (msg, err) => {
  if (booted || failed) return; // the first, most specific message wins
  failed = true;
  if (err) console.error(err);
  const l = $('loading');
  l.classList.add('failed');
  $('load-err-msg').textContent = msg;
  $('load-error').hidden = false;
};
addEventListener('error', (e) => fail('Something broke while building the campus. A reload usually fixes it.', e.error || e.message));
addEventListener('unhandledrejection', (e) => fail('Something broke while building the campus. A reload usually fixes it.', e.reason));

const canvas = $('world');
const hasWebGL = (() => { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch { return false; } })();
let renderer;
try {
  if (!hasWebGL) throw new Error('WebGL unavailable');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: SHOT });
} catch (e) {
  fail('This browser can’t start WebGL, so the campus can’t be drawn here. Turn on hardware acceleration, or try a recent Chrome, Edge, Firefox or Safari.');
  document.querySelector('#load-error .text-button')?.remove();
  throw e;
}
const mobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || matchMedia('(pointer: coarse)').matches;
// graphics quality: ?q= in the URL wins, then the Settings choice, then a guess from the device
const storedQ = +localStorage.getItem('vit.q') || null;
const qParam = parseFloat(params.get('q'));
const quality = Math.min(1, Math.max(0.3, Number.isFinite(qParam) ? qParam : storedQ ?? (mobile ? 0.6 : 1)));
const qualitySource = params.get('q') ? 'url' : storedQ ? 'saved' : 'auto';
renderer.setPixelRatio(Math.min(devicePixelRatio, quality <= 0.5 ? 1 : quality < 1 ? 1.5 : 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = quality > 0.5;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.outputColorSpace = THREE.SRGBColorSpace;
setAniso(Math.min(8, renderer.capabilities.getMaxAnisotropy()));
canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); window.__vit?.ui?.toast('Graphics paused', 'The GPU reset. Reload the page if the campus stays frozen.'); });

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
let saved = null;
try { saved = JSON.parse(localStorage.getItem('vit.id') || 'null'); } catch { /* a corrupt save just means a fresh ID card */ }
const me = saved || { name: '', year: 25, prog: 'BCE', hostel: '', look: 'm', num: 1000 + Math.floor(Math.random() * 4999) };
const regOf = (m) => `${m.year}${m.prog}${String(m.num).padStart(4, '0')}`;
const lookOf = (m) => { const r = rng(hashStr(regOf(m) + m.name)); const f = m.look === 'f' ? true : m.look === 'm' ? false : r() < 0.5; return randomLook(r, f); };

const extras = [];
const player = new Player(scene, camera, world, lookOf(me), regOf(me));
const ui = new UI({ world, player, scene, camera, renderer, sky, data, me, regOf, lookOf, PROGRAMMES, HOSTELS, extras, quality, qualitySource, mobile });

// time of day: follows IST unless the player picks a time
const istNow = () => { const d = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60000); return d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600; };
ui.timeOverride = params.get('t') ? +params.get('t') : null;
ui.hours = () => ui.timeOverride ?? istNow();

// optional extra layers, each in its own module so they can grow independently
const LAYERS = import.meta.glob(['./world/landmarks.js', './world/props.js', './world/life.js', './world/vehicles.js', './gameplay.js', './audio.js', './world/details.js', './world/railway.js']);
const LABELS = { landmarks: 'Switching on the TT fountain…', props: 'Painting kerbs black and yellow…', life: 'Waking up the hostels…', vehicles: 'Fuelling the campus shuttles…', gameplay: 'Publishing the FFCS timetable…', audio: 'Tuning the koels…', details: 'Sweeping the corridors…', railway: 'Clearing the Katpadi line…' };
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
  for (const m of world.waterMats) {
    m.normalMap.offset.x = elapsed * 0.01; m.normalMap.offset.y = elapsed * 0.006;
    // give water its own env map so its reflection strength isn't capped by scene.environmentIntensity
    if (m.envMap !== scene.environment) { m.envMap = scene.environment; m.needsUpdate = true; }
    // the midday sky is very bright: keep reflections strong at dawn/dusk, gentler at noon
    m.envMapIntensity = (m.transparent ? 0.5 : 1) * THREE.MathUtils.lerp(0.9, 0.2, THREE.MathUtils.smoothstep(sky.sunDir.y, 0.1, 0.6));
  }
  updateVegetation(elapsed);
  for (const e of extras) e?.update?.(dt, { elapsed, night, player, hours: h, camera });
  ui.update(dt, elapsed);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}
await step(100, 'Welcome to VIT.');
$('loading').classList.add('done');
setTimeout(() => ($('loading').hidden = true), 700); // out of the tab order once it has faded
booted = true;
// no sign-in screen: drop straight onto campus
ui.start(false);
frame();
window.__vit = Object.assign(window.__vit || {}, { world, player, ui, scene, camera, sky, renderer, THREE });
