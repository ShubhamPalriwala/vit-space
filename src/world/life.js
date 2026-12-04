// Campus life: students walking the Nobel-laureate roads (with VIT ID cards and reg tags) on the campus's real daily
// rhythm (SJT lift and TT xerox queues, Foodys evenings, couples by SMV and the courts after 7, the 8:45 PM dash for the
// 9 PM in-time, an empty academic side after 8), the anna/akka staff at their posts, campus dogs and the Darling puppies,
// the SJT lift cat, bonnet macaques at the court water-tank tap and on hostel parapets, and crows. No pigeons — Vellore has none.
//
// Everything that moves is drawn with "GPU-rigged" instancing: one merged low-poly model per species, one
// InstancedMesh, and the limb swing / sitting / flapping is done in the vertex shader from a per-instance
// (phase, amplitude, pose) attribute. ~150 students therefore cost one draw call (+1 for shadows).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Grid, rng, hashStr, pointInPoly } from './geo.js';
import { randomLook } from './avatar.js';

/* ================================================================== rigged instancing (shared with vehicles.js) */

const RIG_HEAD = /* glsl */ `
attribute vec3 aRig;            // slot, limb, optional-part
attribute vec3 iC0; attribute vec3 iC1; attribute vec3 iC2; attribute vec3 iC3; attribute vec3 iC4;
attribute vec4 iAnim;           // phase, amplitude, pose, spare
attribute vec4 iFlags;          // optional parts on/off
uniform vec3 uFixed[NFIX];
varying vec3 vCol; varying float vLamp;
mat3 rX(float a) { float c = cos(a), s = sin(a); return mat3(1., 0., 0., 0., c, s, 0., -s, c); }
mat3 rY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
mat3 rZ(float a) { float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }
void rot(inout vec3 p, inout vec3 n, vec3 piv, mat3 R) { p = R * (p - piv) + piv; n = R * n; }
float optOn() { float o = aRig.z; if (o < 0.5) return 1.; return o < 1.5 ? iFlags.x : o < 2.5 ? iFlags.y : o < 3.5 ? iFlags.z : iFlags.w; }
vec3 rigCol() {
  float s = aRig.x;
  if (s < 0.5) return iC0; if (s < 1.5) return iC1; if (s < 2.5) return iC2; if (s < 3.5) return iC3; if (s < 4.5) return iC4;
  return uFixed[int(s - 4.5)];
}
`;

/** Bake a primitive into a rig part: transform it, keep only position/normal, tag every vertex with (slot, limb, opt). */
export function rigPart(geo, slot = 0, limb = 0, opt = 0, { at = [0, 0, 0], rot = null, scale = null } = {}) {
  let g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (scale) g.scale(scale[0], scale[1], scale[2]);
  if (rot) g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rot[0], rot[1], rot[2], rot[3] || 'XYZ')));
  g.translate(at[0], at[1], at[2]);
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = slot; a[i * 3 + 1] = limb; a[i * 3 + 2] = opt; }
  g.setAttribute('aRig', new THREE.BufferAttribute(a, 3));
  return g;
}
export const rigMerge = (parts) => mergeGeometries(parts, false);

/**
 * Material pair for a rigged species. `rig` is GLSL defining `void rigApply(inout vec3 p, inout vec3 n)`.
 * Colour slots 0–4 come from per-instance colours, 5+ from `fixed`; slots ≥ 12 glow at night (lamps).
 */
export function rigMaterials(key, rig, fixed = ['#000'], { rough = 0.85, metal = 0 } = {}) {
  const uniforms = { uFixed: { value: fixed.map((c) => new THREE.Color(c)) }, uNight: { value: 0 }, uGlow: { value: 0 } };
  const head = RIG_HEAD.replace('NFIX', String(Math.max(1, fixed.length))) + rig;
  const mat = new THREE.MeshStandardMaterial({ roughness: rough, metalness: metal });
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + head)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 rigPos = position; rigApply(rigPos, objectNormal); if (optOn() < 0.5) rigPos = vec3(0., -60., 0.);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = rigPos; vCol = rigCol(); vLamp = aRig.x > 11.5 ? 1. : 0.;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCol; varying float vLamp; uniform float uNight; uniform float uGlow;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vCol;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vCol * (vLamp * (0.08 + uNight * 2.2) + uGlow);');
  };
  mat.customProgramCacheKey = () => 'rig-' + key;
  const depth = new THREE.MeshDepthMaterial();
  depth.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + head)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 rigN = vec3(0., 1., 0.); rigApply(transformed, rigN); if (optOn() < 0.5) transformed = vec3(0., -60., 0.);');
  };
  depth.customProgramCacheKey = () => 'rigd-' + key;
  return { mat, depth, uniforms };
}

const _c = new THREE.Color();
/** An InstancedMesh of a rigged model with per-instance colours, flags and animation state. */
export class RigCrowd {
  constructor(geo, mats, count, { shadow = true } = {}) {
    this.n = count;
    const g = new THREE.BufferGeometry();
    for (const k of Object.keys(geo.attributes)) g.setAttribute(k, geo.attributes[k]);
    for (const k of ['iC0', 'iC1', 'iC2', 'iC3', 'iC4']) g.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(count * 3).fill(1), 3));
    this.anim = new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4);
    this.anim.setUsage(THREE.DynamicDrawUsage);
    this.flags = new THREE.InstancedBufferAttribute(new Float32Array(count * 4).fill(1), 4);
    g.setAttribute('iAnim', this.anim); g.setAttribute('iFlags', this.flags);
    this.geo = g;
    this.mesh = new THREE.InstancedMesh(g, mats.mat, count);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = shadow;
    this.mesh.receiveShadow = false;
    if (shadow) this.mesh.customDepthMaterial = mats.depth;
    this.M = this.mesh.instanceMatrix.array;
    for (let i = 0; i < count; i++) this.hide(i);
  }
  color(i, slot, c) { _c.set(c); const a = this.geo.attributes['iC' + slot]; a.setXYZ(i, _c.r, _c.g, _c.b); a.needsUpdate = true; }
  flag(i, x, y, z, w) { this.flags.setXYZW(i, x, y, z, w); this.flags.needsUpdate = true; }
  place(i, x, y, z, h, s = 1) {
    const c = Math.cos(h) * s, sn = Math.sin(h) * s, o = i * 16, M = this.M;
    M[o] = c; M[o + 1] = 0; M[o + 2] = -sn; M[o + 3] = 0;
    M[o + 4] = 0; M[o + 5] = s; M[o + 6] = 0; M[o + 7] = 0;
    M[o + 8] = sn; M[o + 9] = 0; M[o + 10] = c; M[o + 11] = 0;
    M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
  }
  hide(i) { this.M.fill(0, i * 16, i * 16 + 16); }
  pose(i, ph, amp, pose, w = 0) { const a = this.anim.array, o = i * 4; a[o] = ph; a[o + 1] = amp; a[o + 2] = pose; a[o + 3] = w; }
  commit() { this.mesh.instanceMatrix.needsUpdate = true; this.anim.needsUpdate = true; }
}

/* ================================================================== students */

// limbs: 1 L thigh, 2 R thigh, 3 L shin, 4 R shin, 5 L arm, 6 R arm. pose: 0 walk/stand, 1 sit on ground, 2 sit on a seat.
const STUDENT_RIG = /* glsl */ `
void rigApply(inout vec3 p, inout vec3 n) {
  float ph = iAnim.x, amp = iAnim.y, pose = iAnim.z;
  float gnd = (pose > 0.5 && pose < 1.5) ? 1. : 0.;
  float seat = pose > 1.5 ? 1. : 0.;
  float sit = gnd + seat;
  float L = aRig.y, s = sin(ph);
  if (L > 0.5 && L < 4.5) {
    float side = (L < 1.5 || (L > 2.5 && L < 3.5)) ? -1. : 1.;
    float sw = side < 0. ? s : -s;
    if (L > 2.5) {
      float knee = max(0., sin(ph + (side < 0. ? 0. : 3.14159) - 1.3)) * 0.85 * amp;
      knee = mix(knee, 1.55 * seat + 0.25 * gnd, sit);
      rot(p, n, vec3(0., 0.5, 0.), rX(knee));
    }
    float hip = mix(sw * 0.55 * amp, gnd > 0.5 ? -1.45 : -1.5, sit);
    rot(p, n, vec3(0., 0.92, 0.), rX(hip));
  } else if (L > 4.5) {
    float side = L < 5.5 ? -1. : 1.;
    float a = mix((side < 0. ? -s : s) * 0.5 * amp, -0.55, sit);
    rot(p, n, vec3(side * 0.25, 1.48, 0.), rX(a) * rZ(side * (0.06 + 0.1 * gnd)));
  }
  p.y += abs(cos(ph)) * 0.035 * amp - gnd * 0.76 - seat * 0.45;
}`;
const STUDENT_FIXED = ['#2b2b2b', '#f5f5f2', '#1f4aa8', '#111111', '#e0a400']; // shoe, card, lanyard, specs, card stripe

let studentGeo = null;
function buildStudentGeo() {
  if (studentGeo) return studentGeo;
  const P = [];
  const cap = (r, l, cs = 3, rs = 7) => new THREE.CapsuleGeometry(r, l, cs, rs);
  // torso, kurti, head
  P.push(rigPart(cap(0.19, 0.38, 2, 8), 1, 0, 0, { at: [0, 1.24, 0], scale: [1, 1, 0.72] }));
  P.push(rigPart(new THREE.CylinderGeometry(0.2, 0.26, 0.34, 9), 1, 0, 1, { at: [0, 0.93, 0], scale: [1, 1, 0.75] }));
  P.push(rigPart(new THREE.CylinderGeometry(0.055, 0.06, 0.1, 6), 0, 0, 0, { at: [0, 1.64, 0] }));
  P.push(rigPart(new THREE.SphereGeometry(0.115, 9, 7), 0, 0, 0, { at: [0, 1.77, 0], scale: [0.92, 1.08, 1] }));
  P.push(rigPart(new THREE.SphereGeometry(0.123, 9, 5, 0, Math.PI * 2, 0, Math.PI * 0.56), 3, 0, 0, { at: [0, 1.79, -0.008], scale: [0.95, 1.05, 1.05] }));
  P.push(rigPart(cap(0.06, 0.22, 2, 6), 3, 0, 2, { at: [0, 1.66, -0.11] }));
  P.push(rigPart(new THREE.TorusGeometry(0.075, 0.009, 3, 8), 8, 0, 3, { at: [0, 1.78, 0.103], scale: [1.2, 0.5, 1] }));
  // arms
  for (const s of [-1, 1]) {
    const limb = s < 0 ? 5 : 6;
    P.push(rigPart(cap(0.055, 0.26, 2, 5), 1, limb, 0, { at: [s * 0.25, 1.31, 0] }));
    P.push(rigPart(cap(0.045, 0.24, 2, 5), 0, limb, 0, { at: [s * 0.25, 1.05, 0.01] }));
  }
  // legs
  for (const s of [-1, 1]) {
    P.push(rigPart(cap(0.075, 0.36, 2, 5), 2, s < 0 ? 1 : 2, 0, { at: [s * 0.1, 0.7, 0] }));
    P.push(rigPart(cap(0.06, 0.36, 2, 5), 2, s < 0 ? 3 : 4, 0, { at: [s * 0.1, 0.3, 0] }));
    P.push(rigPart(new THREE.BoxGeometry(0.1, 0.07, 0.24), 5, s < 0 ? 3 : 4, 0, { at: [s * 0.1, 0.04, 0.04] }));
  }
  // backpack, lanyard + ID card
  P.push(rigPart(new THREE.BoxGeometry(0.3, 0.38, 0.14), 4, 0, 4, { at: [0, 1.28, -0.2] }));
  P.push(rigPart(new THREE.TorusGeometry(0.13, 0.009, 3, 6, Math.PI), 7, 0, 0, { at: [0, 1.48, 0.1], rot: [0.35, 0, Math.PI] }));
  P.push(rigPart(new THREE.BoxGeometry(0.085, 0.115, 0.008), 6, 0, 0, { at: [0, 1.28, 0.145] }));
  P.push(rigPart(new THREE.BoxGeometry(0.086, 0.025, 0.01), 7, 0, 0, { at: [0, 1.325, 0.146] }));
  P.push(rigPart(new THREE.BoxGeometry(0.086, 0.012, 0.01), 9, 0, 0, { at: [0, 1.227, 0.146] }));
  studentGeo = rigMerge(P);
  return studentGeo;
}

/** A crowd of instanced students (used by life.js, and by vehicles.js for shuttle passengers and auto drivers). */
export function makeStudentCrowd(count, key = 'student') {
  const mats = rigMaterials(key, STUDENT_RIG, STUDENT_FIXED, { rough: 0.85 });
  const crowd = new RigCrowd(buildStudentGeo(), mats, count);
  crowd.mats = mats;
  return crowd;
}
export function applyLook(crowd, i, look) {
  crowd.color(i, 0, look.skin); crowd.color(i, 1, look.shirt); crowd.color(i, 2, look.pants);
  crowd.color(i, 3, look.hair); crowd.color(i, 4, look.bag || '#333');
  crowd.flag(i, look.female && look.shirt !== look.pants ? 1 : 0, look.long ? 1 : 0, look.specs ? 1 : 0, look.bag ? 1 : 0);
}

/* ---------- identities */
const MALE = ['Aarav', 'Arjun', 'Karthik', 'Rahul', 'Vikram', 'Harish', 'Rohan', 'Ishaan', 'Nikhil', 'Varun', 'Aditya', 'Deepak', 'Gautam', 'Manoj', 'Pranav', 'Abhishek', 'Arnav', 'Sourav', 'Debanjan', 'Faizan', 'Imran', 'Joel', 'Vishnu', 'Arun', 'Gokul', 'Akhil', 'Anirudh', 'Chaitanya', 'Dhruv', 'Farhan', 'Kunal', 'Mihir', 'Parth', 'Rakesh', 'Sahil', 'Tejas', 'Uday', 'Yash', 'Siddharth', 'Raghav', 'Sameer', 'Tenzin', 'Jeevan', 'Thejas', 'Rizwan', 'Harpreet', 'Sai Charan', 'Naveen', 'Ashwin', 'Surya', 'Praveen', 'Vignesh', 'Bharath', 'Kishore', 'Rohit', 'Ankit', 'Aman', 'Kabir', 'Nihal', 'Omkar', 'Pratik', 'Rishabh', 'Lalit', 'Abhinav', 'Manish', 'Sudeep', 'Allen', 'Adarsh'];
const FEMALE = ['Aditi', 'Ananya', 'Priya', 'Divya', 'Sneha', 'Lakshmi', 'Meera', 'Pooja', 'Kavya', 'Shreya', 'Tanvi', 'Anjali', 'Swathi', 'Keerthana', 'Riya', 'Simran', 'Ayesha', 'Zoya', 'Sana', 'Ann', 'Nivetha', 'Sanjana', 'Bhavya', 'Esha', 'Gayathri', 'Jahnavi', 'Lavanya', 'Nandini', 'Vaishnavi', 'Aishwarya', 'Neha', 'Pallavi', 'Arpita', 'Bidisha', 'Nilanjana', 'Sreeja', 'Athira', 'Anagha', 'Harini', 'Deepika', 'Ishita', 'Khushi', 'Mansi', 'Nikita', 'Ritika', 'Sakshi', 'Trisha', 'Yamini', 'Pavithra', 'Sowmya', 'Rhea', 'Fathima', 'Mehak', 'Dolma', 'Shruti', 'Varsha'];
const PROGS = [['BCE', 30], ['BCI', 6], ['BAI', 8], ['BDS', 6], ['BIT', 6], ['BEC', 10], ['BEE', 5], ['BEI', 3], ['BME', 7], ['BCL', 3], ['BCH', 2], ['BBT', 3], ['MIS', 3]];
const BATCH = [[26, 28], [25, 27], [24, 22], [23, 18], [22, 4], [21, 1]];
const pickW = (r, list) => { let t = 0; for (const x of list) t += x[1]; let u = r() * t; for (const x of list) if ((u -= x[1]) < 0) return x[0]; return list[0][0]; };
const usedRegs = new Set();
export function makeReg(r) {
  for (;;) {
    const prog = pickW(r, PROGS);
    const yr = prog === 'MIS' ? 22 + Math.floor(r() * 5) : pickW(r, BATCH);
    const num = r() < 0.85 ? 1000 + Math.floor(r() * 4000) : 1 + Math.floor(r() * 999);
    const reg = `${yr}${prog}${String(num).padStart(4, '0')}`;
    if (!usedRegs.has(reg)) { usedRegs.add(reg); return reg; }
  }
}

// what students say when you press E — slang and culture from r/Vit (anna/akka, da/pa/dei, FFCS, CAT/FAT/DA, debarred…)
const HI = [
  'CAT-1 is next week da, have you even opened the syllabus?', 'Hi FFCS, bye life. Got the 8 a.m. theory slot. Again.', 'FFCS server crashed at 9:00:01. Classic.',
  '75% or debarred, machan. I’m at 74.6.', 'Proxy for me in L31? Kidding. Mostly.', 'DA due at 11:59 tonight. As always.',
  'He’s a 9-pointer, attendance doesn’t apply. Must be nice.', 'OD form signed? Club event counts as attendance, right?', 'M-block puff sold out AGAIN. ₹22 of pure heartbreak.',
  'Q block shawarma over everything. Fight me.', 'OFW queue was forty minutes. Worth it.', 'Domino’s said thirty minutes. It’s been an hour. Pizza’s not even round.',
  'Took the SJT lift. Stopped at every floor. 8th floor by 8:10.', 'Took the SJT stairs instead. My legs have left the chat.', 'TT xerox queue before CAT is its own exam.',
  'No printing after 7:30, pa. Should’ve come earlier.', 'Wi-Fi gets cut at 12:30 anyway. Sleep, da.', '“24/7 Wi-Fi”, said the brochure. Hotspot gang.',
  'Shuttle was packed, I rode the footboard.', 'Shuttle anna remembers everyone who owes him twenty rupees.', 'Chota Dhobi gave me someone else’s sock again.',
  'Darling Sunday biryani — sweet or not? Discuss.', 'Mess food was actually decent today!', 'Nescafé special maggi after lab?',
  'Amul protein lassi is sold out by ten. Who are these people?', 'Foodys at 7? Someone’s birthday, obviously.', 'Dei, you’re in my lab batch, right?',
  'Outing approved by the proctor on VTOP. Chennai this weekend!', 'Riviera proshow tickets went up again.', 'Club recruitment stalls in the SMV lane — come, yaar.',
  'Slow walkers on the way to PRP, I swear.', 'PRP to GDN in ten minutes? In this heat? No.', 'Sunscreen or you’re dead. Vellore sun is personal.',
  'Monkey took my Lays packet near the courts. Respect, honestly.', 'Did you see the cat in the SJT lift? It rides to the 8th floor.', 'Saturday is a working day? Again?',
  'Room counselling at Anna Audi tomorrow. NCGPA, be kind.', 'Semback is a myth. Right? Right??', 'Yellow-tag invigilator was strict today, pa.',
  'Bro, which slot did you get for DSA?', 'Auto anna wanted ₹300 to Katpadi. Walked.', 'Laundry: wash 31 of 44. Rationing now.',
];
const HI_RUSH = ['In-time in ten minutes, RUN.', 'It’s not curfew, it’s CARE FOR U. Walk faster.', 'Face scan by nine or my name goes in the register.', 'Last shuttle’s gone, we’re sprinting.'];
const HI_MORN = ['8 a.m. slot. SJT lift queue. Pray for me.', 'Breakfast? Skipped. Attendance > food.', 'Is the lift even working today?'];
const HI_NIGHT = ['Night canteen? F block chilli parotta.', 'Wi-Fi goes at 12:30, download everything now.', 'Warden’s doing rounds, go in da.', 'Proodle paid night mess or Maggi in the room?'];
const HI_EVE = ['Birthday at Foodys, cake on the face incoming.', 'Match screening at Foodys tonight!', 'Lassi first, then library?'];
const WORK = {
  guard: { day: ['ID card, please. Every time.', '“Shorts not allowed this side, thambi.”', 'Parcel? Main Gate counter, sir.', 'No Rapido inside campus, sir.'], night: ['Phweeet! In-time, in-time! Hostel-ku po.', 'It’s past nine, pa. Hostel.', 'ID card? At this hour?'] },
  mess: { day: ['Sambar more? Rasam more?', 'Token first, then plate.', 'Sunday biryani — come early.', 'Non-veg counter, that side.'] },
  akka: { day: ['Puppies already ate. You eat also, ma.', 'Don’t give them chips, okay?', 'That one is the naughty one.'] },
  dhobi: { day: ['Token number? Bag colour?', 'Folded, not ironed, pa.', '44 washes a year. Count properly.', 'Collect day after tomorrow.'] },
};

/* ---------- where people hang out, by time of day: [name, x, z, radius, day, evening, night, type]
   type: aca = academic side (common areas close ~8 PM), food = Foodys (closes 9 PM), lib = library (night pass till
   12:30), gate, mh / lh = men's / ladies' hostels (everyone heads home for the 9 PM in-time) */
const HOT = [
  ['TT', -74, 175, 70, 1, 0.5, 0.02, 'aca'], ['TT food court', -130, 205, 35, 0.6, 0.6, 0.05, 'aca'], ['SJT', 396, 128, 70, 1, 0.4, 0.02, 'aca'],
  ['MB', -468, 335, 55, 0.7, 0.12, 0.01, 'aca'], ['SMV', -267, 348, 45, 0.6, 0.3, 0.02, 'aca'], ['Library', -363, 250, 40, 0.45, 0.35, 0.25, 'lib'],
  ['Foodys', -202, 345, 40, 0.5, 1.6, 0.1, 'food'], ['Greenos', -192, 275, 30, 0.3, 0.5, 0.03, 'aca'], ['PRP', 640, 110, 70, 0.55, 0.12, 0.01, 'aca'],
  ['GDN', -572, 250, 45, 0.45, 0.08, 0.01, 'aca'], ['Main Gate', -463, 365, 45, 0.3, 0.35, 0.05, 'gate'], ['SJT Foodys', 450, 110, 30, 0.5, 0.8, 0.05, 'food'],
  ['MH west', -230, -80, 90, 0.12, 0.9, 0.55, 'mh'], ['MH centre', -90, -120, 80, 0.12, 0.8, 0.5, 'mh'], ['MH east', 330, -150, 90, 0.1, 0.8, 0.5, 'mh'],
  ['MH mess', 440, -200, 60, 0.1, 0.75, 0.3, 'mh'], ['LH south', -190, 410, 60, 0.1, 0.7, 0.4, 'lh'], ['LH TT', 160, 95, 70, 0.15, 0.6, 0.35, 'lh'],
  ['Food Park', -239, -30, 35, 0.15, 0.7, 0.35, 'mh'], ['Enzo', -144, -62, 30, 0.1, 0.55, 0.45, 'mh'], ['Chillout', 484, -170, 35, 0.1, 0.6, 0.3, 'mh'],
  ['MH courts', -300, 16, 40, 0.05, 0.55, 0.05, 'mh'], ['OFW', -356, -81, 30, 0.15, 0.8, 0.4, 'mh'], ['M block', 430, -103, 30, 0.1, 0.7, 0.35, 'mh'],
];
const smooth = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
const RUSH = (h) => h >= 20.6 && h < 21.08; // the 8:45 PM dash for the 9 PM in-time
function phaseOf(h) {
  const day = smooth(6.5, 8, h) * (1 - smooth(17, 18.5, h));
  const eve = smooth(16.5, 18, h) * (1 - smooth(22, 23.6, h));
  return { day, eve, night: Math.max(0, 1 - day - eve), act: (0.1 + 0.9 * Math.min(1, day + eve)) * (1 - 0.45 * smooth(21, 21.6, h)) };
}
function gateOf(type, h) {
  if (type === 'aca') return smooth(6.8, 7.6, h) * (1 - smooth(19.5, 20.2, h));
  if (type === 'food') return smooth(6.5, 7.5, h) * (1 - smooth(20.6, 21.05, h));
  if (type === 'lib') return h < 0.5 || h >= 7.5 ? 1 : 0;
  if (type === 'gate') return 1 - 0.9 * smooth(20.5, 21, h);
  return RUSH(h) ? 3 : 1;
}
// the railway splits campus: men's hostels north, academic blocks + ladies' hostels south (approximate line, x → z)
const RAIL = [[-900, 150], [-612, 112], [-202, 65], [299, 2], [850, -145], [1300, -270]];
const railZ = (x) => { for (let i = 1; i < RAIL.length; i++) if (x <= RAIL[i][0] || i === RAIL.length - 1) { const a = RAIL[i - 1], b = RAIL[i]; return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]); } return 0; };

/* ================================================================== dogs & birds */

// Dog (faces +z). limbs 1 FL, 2 FR, 3 BL, 4 BR, 5 tail, 6 head. pose 1 = lying down.
const DOG_RIG = /* glsl */ `
void rigApply(inout vec3 p, inout vec3 n) {
  float ph = iAnim.x, amp = iAnim.y, lie = iAnim.z, wag = iAnim.w;
  float L = aRig.y, s = sin(ph);
  if (L > 0.5 && L < 4.5) {
    float front = L < 2.5 ? 1. : 0.;
    float sg = (L < 1.5 || L > 3.5) ? 1. : -1.;
    float a = mix(s * sg * 0.6 * amp, front > 0.5 ? -1.45 : -1.35, lie);
    rot(p, n, vec3(0., 0.4, front > 0.5 ? 0.2 : -0.2), rX(a));
  } else if (L > 4.5 && L < 5.5) {
    float w = sin(ph * 2.7) * (0.25 + 0.55 * wag);
    rot(p, n, vec3(0., 0.53, -0.27), rY(w) * rX(mix(0., -0.9, lie)));
  } else if (L > 5.5) {
    rot(p, n, vec3(0., 0.6, 0.24), rX(mix(sin(ph * 2.) * 0.05 * amp, 0.4, lie * (1. - wag))));
  }
  p.y += abs(cos(ph)) * 0.025 * amp - lie * 0.29;
}`;
function buildDogGeo() {
  const P = [];
  P.push(rigPart(new THREE.CapsuleGeometry(0.13, 0.4, 3, 7), 0, 0, 0, { at: [0, 0.47, 0], rot: [Math.PI / 2, 0, 0], scale: [0.85, 1, 1] }));
  P.push(rigPart(new THREE.SphereGeometry(0.115, 7, 5), 1, 0, 0, { at: [0, 0.44, 0.17], scale: [0.9, 1, 1.1] }));
  P.push(rigPart(new THREE.CylinderGeometry(0.065, 0.08, 0.2, 6), 0, 6, 0, { at: [0, 0.62, 0.29], rot: [-0.6, 0, 0] }));
  P.push(rigPart(new THREE.BoxGeometry(0.17, 0.16, 0.19), 0, 6, 0, { at: [0, 0.71, 0.36] }));
  P.push(rigPart(new THREE.BoxGeometry(0.1, 0.085, 0.14), 1, 6, 0, { at: [0, 0.665, 0.5] }));
  P.push(rigPart(new THREE.BoxGeometry(0.045, 0.035, 0.03), 5, 6, 0, { at: [0, 0.69, 0.57] }));
  for (const s of [-1, 1]) P.push(rigPart(new THREE.ConeGeometry(0.04, 0.1, 4), 0, 6, 0, { at: [s * 0.06, 0.83, 0.33] }));
  const legs = [[-0.075, 0.2, 1], [0.075, 0.2, 2], [-0.075, -0.2, 3], [0.075, -0.2, 4]];
  for (const [x, z, L] of legs) {
    P.push(rigPart(new THREE.CylinderGeometry(0.035, 0.03, 0.38, 5), 0, L, 0, { at: [x, 0.21, z] }));
    P.push(rigPart(new THREE.BoxGeometry(0.06, 0.04, 0.08), 1, L, 0, { at: [x, 0.02, z + 0.015] }));
  }
  P.push(rigPart(new THREE.CylinderGeometry(0.018, 0.03, 0.32, 5), 0, 5, 0, { at: [0, 0.62, -0.38], rot: [-0.75, 0, 0] }));
  P.push(rigPart(new THREE.TorusGeometry(0.075, 0.018, 4, 10), 2, 6, 0, { at: [0, 0.6, 0.27], rot: [Math.PI / 2 - 0.6, 0, 0] })); // collar (red on some dogs)
  return rigMerge(P);
}

// Bird (faces +z). limbs 1 L wing, 2 R wing, 3 head/neck. pose 1 = flying. amp = pecking.
const birdRig = (wy, hp) => /* glsl */ `
void rigApply(inout vec3 p, inout vec3 n) {
  float ph = iAnim.x, amp = iAnim.y, fly = iAnim.z;
  float L = aRig.y;
  if (L > 0.5 && L < 2.5) {
    float side = L < 1.5 ? 1. : -1.;
    float a = mix(1.35, sin(ph) * 0.75 + 0.1, fly);
    rot(p, n, vec3(-side * 0.04, ${wy}, 0.), rZ(side * a));
  } else if (L > 2.5) {
    float peck = max(0., sin(ph * 0.7)) * amp * (1. - fly);
    rot(p, n, vec3(${hp}), rX(peck * 1.1));
  }
}`;
function buildCrowGeo() {
  const P = [];
  P.push(rigPart(new THREE.SphereGeometry(0.1, 7, 5), 0, 0, 0, { at: [0, 0.17, 0], scale: [0.75, 0.8, 1.55] }));
  P.push(rigPart(new THREE.BoxGeometry(0.09, 0.02, 0.16), 0, 0, 0, { at: [0, 0.17, -0.2], rot: [0.2, 0, 0] }));
  P.push(rigPart(new THREE.SphereGeometry(0.06, 6, 5), 1, 3, 0, { at: [0, 0.26, 0.14] }));
  P.push(rigPart(new THREE.ConeGeometry(0.022, 0.08, 4), 5, 3, 0, { at: [0, 0.255, 0.22], rot: [Math.PI / 2, 0, 0] }));
  for (const s of [-1, 1]) {
    P.push(rigPart(new THREE.BoxGeometry(0.26, 0.018, 0.15), 0, s < 0 ? 1 : 2, 0, { at: [s * 0.17, 0.2, 0] }));
    P.push(rigPart(new THREE.CylinderGeometry(0.008, 0.008, 0.09, 3), 5, 0, 0, { at: [s * 0.03, 0.045, 0] }));
  }
  return rigMerge(P);
}
// Bonnet macaque (faces +z). limbs 1 L arm, 2 R arm, 3 L leg, 4 R leg, 5 head, 6 tail. iAnim: phase, walk amp, sit, drink.
const MONKEY_RIG = /* glsl */ `
void rigApply(inout vec3 p, inout vec3 n) {
  float ph = iAnim.x, amp = iAnim.y, sit = iAnim.z, drink = iAnim.w;
  float L = aRig.y, s = sin(ph);
  if (L > 0.5 && L < 4.5) {
    float front = L < 2.5 ? 1. : 0.;
    float sg = (L < 1.5 || L > 3.5) ? 1. : -1.;
    float a = s * sg * 0.6 * amp * (1. - sit) + sit * (front > 0.5 ? 1.0 - drink * 0.6 : -1.5);
    rot(p, n, vec3(0., 0.3, front > 0.5 ? 0.14 : -0.12), rX(a));
  } else if (L > 4.5 && L < 5.5) {
    rot(p, n, vec3(0., 0.42, 0.2), rX(sit * 1.0 + drink * (0.55 + 0.25 * max(0., sin(ph * 1.7)))));
  } else if (L > 5.5) {
    rot(p, n, vec3(0., 0.36, -0.22), rX(sin(ph * 0.6) * 0.15 + sit * 0.9) * rZ(sin(ph * 0.45) * 0.3));
  }
  if (L < 2.5 || L > 4.5) rot(p, n, vec3(0., 0.3, -0.12), rX(-1.05 * sit));
  p.y += abs(cos(ph)) * 0.02 * amp - sit * 0.21;
}`;
function buildMonkeyGeo() {
  const P = [];
  P.push(rigPart(new THREE.CapsuleGeometry(0.1, 0.24, 3, 7), 0, 0, 0, { at: [0, 0.34, 0.01], rot: [Math.PI / 2, 0, 0], scale: [0.9, 1, 1] }));
  P.push(rigPart(new THREE.SphereGeometry(0.085, 8, 6), 0, 5, 0, { at: [0, 0.46, 0.22] }));
  P.push(rigPart(new THREE.SphereGeometry(0.055, 7, 5), 1, 5, 0, { at: [0, 0.445, 0.275], scale: [1, 0.9, 0.7] }));
  for (const s of [-1, 1]) P.push(rigPart(new THREE.SphereGeometry(0.025, 5, 4), 1, 5, 0, { at: [s * 0.08, 0.47, 0.21] }));
  P.push(rigPart(new THREE.SphereGeometry(0.06, 6, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), 2, 5, 0, { at: [0, 0.5, 0.21], scale: [1, 0.5, 1.1] })); // the bonnet
  for (const [x, z, L] of [[-0.07, 0.14, 1], [0.07, 0.14, 2], [-0.07, -0.12, 3], [0.07, -0.12, 4]]) {
    P.push(rigPart(new THREE.CylinderGeometry(0.028, 0.022, 0.3, 5), 0, L, 0, { at: [x, 0.16, z] }));
    P.push(rigPart(new THREE.BoxGeometry(0.05, 0.03, 0.07), 1, L, 0, { at: [x, 0.015, z + 0.015] }));
  }
  P.push(rigPart(new THREE.CylinderGeometry(0.012, 0.022, 0.48, 5), 0, 6, 0, { at: [0, 0.36 + 0.17, -0.22 - 0.17], rot: [-0.8, 0, 0] }));
  return rigMerge(P);
}

/* ================================================================== the layer */

export default async function life(ctx) {
  const { scene, world, data, camera, ui, player, me, regOf } = ctx;
  const quality = Math.min(1, Math.max(0.3, +ctx.quality || 1));
  const R = rng(20260303);
  const placeBy = (re) => world.places.find((q) => re.test(q.name));
  // a spot just outside a place's main door (falls back to the nearest free point to the place)
  const doorOf = (p, out = 1.6) => {
    const en = p?.b?.entrance;
    if (en) { const [x, z] = world.collide(en.mx + en.nx * out, en.mz + en.nz * out, 0.4); return [x, z, Math.atan2(en.nx, en.nz)]; }
    if (!p) return null;
    const [x, z] = world.collide(p.x + 1.5, p.z + 1.5, 0.5);
    return [x, z, R() * 6.28];
  };

  /* ---------- walk graph from campus roads (nodes snap where polylines share points) */
  const LAT = { footway: [0.25, 0.75], path: [0.2, 0.55], steps: [0.2, 0.6], track: [0.6, 1.2], pedestrian: [0.6, 1.9], service: [2.0, 2.35], residential: [2.7, 3.1], unclassified: [2.7, 3.1] };
  const nx = [], nz = [], adj = [], key = new Map();
  const edges = [];
  const nodeId = (x, z) => {
    const k = Math.round(x) + ',' + Math.round(z);
    let i = key.get(k);
    if (i == null) { i = nx.length; nx.push(x); nz.push(z); adj.push([]); key.set(k, i); }
    return i;
  };
  for (const rd of data.roads) {
    const lat = LAT[rd.type];
    if (!lat) continue;
    let prev = null;
    for (const q of rd.pts) {
      const i = nodeId(q[0], q[1]);
      if (prev != null && prev !== i) {
        const dx = nx[i] - nx[prev], dz = nz[i] - nz[prev], len = Math.hypot(dx, dz);
        if (len > 0.3) {
          const e = edges.length;
          edges.push({ a: prev, b: i, len, ux: dx / len, uz: dz / len, lat });
          adj[prev].push(e); adj[i].push(e);
        }
      }
      prev = i;
    }
  }
  const nodeGrid = new Grid(40);
  for (let i = 0; i < nx.length; i++) if (adj[i].length) nodeGrid.insertBox(i, nx[i], nz[i], nx[i], nz[i]);
  const hotNodes = HOT.map(([, x, z, r]) => {
    const out = [];
    for (const i of nodeGrid.query(x, z, r)) if (Math.hypot(nx[i] - x, nz[i] - z) < r) out.push(i);
    if (!out.length) for (const i of nodeGrid.query(x, z, r * 2.5)) out.push(i);
    return out;
  });

  /* ---------- people */
  const N = Math.max(60, Math.round(190 * quality));
  const crowd = makeStudentCrowd(N, 'student');
  scene.add(crowd.mesh);
  // Only students near the camera are drawn: they're packed into the first instance slots each frame and
  // mesh.count trims the rest, so far-away walkers cost nothing in the main or shadow pass (they keep simulating).
  const DRAW2 = (quality < 1 ? 220 : 300) ** 2;
  const slotOwner = new Int32Array(N).fill(-1);
  const S = [];
  for (let i = 0; i < N; i++) {
    const r = rng(hashStr('student' + i));
    const look = randomLook(r);
    applyLook(crowd, i, look); slotOwner[i] = i;
    const names = look.female ? FEMALE : MALE;
    S.push({
      i, look, reg: makeReg(r), name: names[Math.floor(r() * names.length)], home: look.female ? 'lh' : 'mh',
      kind: 'walk', x: 0, z: 0, h: r() * 6.28, ph: r() * 10, amp: 0, pose: 0, win: null,
      e: 0, dir: 0, s: 0, v: 1.05 + r() * 0.5, lat: 0, latK: r(), goal: 0, idle: 0, talk: 0,
      local: r() < 0.38, on: false, rank: r(), tx: 0, tz: 0,
    });
  }
  const recast = (st, female, seed) => { // a fixed-role person: new look and a matching name
    const r = rng(hashStr(seed));
    st.look = randomLook(r, female);
    st.name = (female ? FEMALE : MALE)[Math.floor(r() * (female ? FEMALE : MALE).length)];
    st.home = female ? 'lh' : 'mh';
  };
  let si = 0;
  const RESERVE = 70; // always keep this many free walkers
  const ALLDAY = [[7, 20.4]];
  const inWin = (win, h) => win.some(([a, b]) => (a <= b ? h >= a && h < b : h >= a || h < b));

  // sitting groups on lawns, standing chats at entrances, the Foodys evening crowd, the M-block puff crowd
  const GROUPS = [
    ['sit', -192, 268, 4, ALLDAY], ['sit', -150, 162, 4, ALLDAY], ['sit', -392, 382, 4, ALLDAY], ['sit', -84, 100, 3, ALLDAY], ['sit', -120, 112, 3, ALLDAY], ['sit', 330, 240, 4, ALLDAY],
    ['stand', -95, 186, 3, [[7.5, 20]]], ['stand', -205, 342, 3, [[7.5, 21]]], ['stand', 382, 140, 3, [[7.5, 20]]], ['stand', -455, 340, 2, [[7.5, 21]]],
    ['stand', -196, 330, 4, [[17, 21]]], ['stand', -214, 353, 3, [[17.5, 21]]], ['sit', -186, 340, 4, [[18, 21]]], // Foodys after class
    ['stand', 438, -96, 5, [[16, 19.5]]], // the M-block puff counter
  ];
  // couples: SMV, the TT and Anna Audi basketball courts, the dark side of Foodys — after 7 PM, until the in-time dash
  const COUPLES = [['pair', -262, 342], ['pair', -219, 330], ['pairsit', -178, 182], ['pairsit', -418, 228], ['pair', -300, 360]];
  const nGroups = quality < 0.8 ? 8 : GROUPS.length;
  const take = () => (si < N - RESERVE ? S[si++] : null);
  for (let g = 0; g < nGroups; g++) {
    const [kind, gx0, gz0, n, win] = GROUPS[g];
    const [gx, gz] = world.collide(gx0, gz0, 2.2); // nudge the group centre out of buildings and trees
    for (let k = 0; k < n; k++) {
      const st = take(); if (!st) break;
      const a = (k / n) * Math.PI * 2 + g;
      const rad = kind === 'sit' ? 1.05 : 0.75;
      st.kind = kind; st.x = gx + Math.cos(a) * rad; st.z = gz + Math.sin(a) * rad; st.win = win;
      st.h = Math.atan2(gx - st.x, gz - st.z) + (R() - 0.5) * 0.4;
      st.pose = kind === 'sit' ? 1 : 0; st.amp = kind === 'sit' ? 0 : 0.04; st.local = false;
    }
  }
  COUPLES.forEach(([kind, cx0, cz0], c) => {
    if (quality < 0.8 && c > 2) return;
    const [cx, cz] = world.collide(cx0, cz0, 1.2);
    const a = R() * 6.28, sit = kind === 'pairsit';
    for (let k = 0; k < 2; k++) {
      const st = take(); if (!st) return;
      recast(st, k === 0, 'couple' + c + k);
      const sgn = k ? 1 : -1;
      if (sit) { st.x = cx + Math.cos(a) * 0.33 * sgn; st.z = cz - Math.sin(a) * 0.33 * sgn; st.h = a; st.pose = 1; }
      else { st.x = cx + Math.sin(a) * 0.36 * sgn; st.z = cz + Math.cos(a) * 0.36 * sgn; st.h = a + (k ? Math.PI : 0); st.pose = 0; }
      st.kind = 'pair'; st.amp = sit ? 0 : 0.03; st.local = false; st.win = [[19, 20.8]];
    }
  });

  // queues: single file along a façade, each one facing the person ahead
  function makeQueue(x0, z0, qnx, qnz, n, win) {
    const [ex, ez] = world.collide(x0 + qnx * 1.4, z0 + qnz * 1.4, 0.4);
    for (let k = 0; k < n; k++) {
      const st = take(); if (!st) return;
      const d = (R() - 0.5) * 0.25, t = k * 0.8;
      [st.x, st.z] = world.collide(ex + qnx * d - qnz * t, ez + qnz * d + qnx * t, 0.25);
      st.h = Math.atan2(qnz, -qnx) + (R() - 0.5) * 0.4;
      st.kind = 'queue'; st.pose = 0; st.amp = 0.04; st.local = false; st.win = win;
    }
  }
  // the SJT lift queue before the 8 a.m. theory slot. SJT's doors face NE onto the road through the low entrance block (~438,144)
  {
    const en = world.places.find((q) => q.short === 'SJT')?.b?.entrance;
    makeQueue(438, 144, en ? en.nx : 0.61, en ? en.nz : 0.79, quality < 0.8 ? 6 : 9, [[7.75, 8.25]]);
  }
  // the TT xerox queue before CATs (morning and lunch-hour rushes)
  {
    const en = world.places.find((q) => q.short === 'TT')?.b?.entrance;
    if (en) makeQueue(en.mx + en.nz * 4, en.mz - en.nx * 4, en.nx, en.nz, quality < 0.8 ? 5 : 8, [[7.6, 9.1], [12.8, 14.1]]);
  }
  // the One Food World queue at lunch and dinner
  {
    const ofw = placeBy(/one food world/i);
    const en = ofw?.b?.entrance;
    if (ofw) makeQueue(en ? en.mx : ofw.x, en ? en.mz : ofw.z, en ? en.nx : 0, en ? en.nz : 1, quality < 0.8 ? 4 : 6, [[12, 14.5], [18, 22.5]]);
  }

  /* ---------- staff at their posts: security at the gates, mess annas, the Darling akka, Chota Dhobi akka */
  const workers = [];
  function worker(role, label, name, pos, female, colors, hours, seed) {
    const st = take(); if (!st || !pos) return null;
    recast(st, female, seed);
    Object.assign(st.look, colors);
    if (colors.bag === null) st.look.bag = null;
    st.kind = 'worker'; st.role = role; st.reg = label; st.name = name; st.local = false;
    st.x = pos[0]; st.z = pos[1]; st.h = pos[2]; st.h0 = pos[2]; st.pose = 0; st.amp = 0.04; st.win = hours;
    workers.push(st);
    return st;
  }
  const GUARD = { shirt: '#9cbbe0', pants: '#1f2b45', hair: '#1f2b45', bag: null, specs: false };
  const gatePlaces = world.places.filter((q) => /\bgate\b/i.test(q.name) && !/fountain/i.test(q.name)).slice(0, 7);
  gatePlaces.forEach((g, k) => {
    let pos;
    if (/^main gate$/i.test(g.name)) pos = [...world.collide(g.x + 9, g.z - 6, 0.5), Math.PI * 0.85];
    else { const d = doorOf(g, 2.2); pos = d && [d[0], d[1], d[2]]; }
    worker('guard', 'SECURITY', 'Guard anna', pos, false, GUARD, [[0, 24]], 'guard' + k);
  });
  { const sp = data.pois.find((q) => /security point/i.test(q.name || '')); if (sp) worker('guard', 'SECURITY', 'Guard anna', [...world.collide(sp.x, sp.z, 0.5), 0], false, GUARD, [[0, 24]], 'guard-lh'); }
  const MESSW = { shirt: '#f2efe6', pants: '#f2efe6', bag: null };
  const messes = world.places.filter((q) => /\bmess\b|darling|caterer|foodc|zenith|srrc|proodle/i.test(q.name) && !/sabari|aunty/i.test(q.name)).slice(0, 5);
  messes.forEach((m, k) => worker('mess', 'MESS', 'Mess anna', doorOf(m, 1.8), false, MESSW, [[6.5, 22]], 'mess' + k));
  const darling = placeBy(/^darling$/i) || placeBy(/darling/i);
  const pupHome = darling ? world.collide(darling.x + 6, darling.z + 5, 1.2) : null;
  if (pupHome) worker('akka', 'DARLING MESS', 'Darling akka', [pupHome[0] + 1.4, pupHome[1] + 0.6, -1.9], true, { shirt: '#8e2a4a', pants: '#8e2a4a', bag: null }, [[7, 21]], 'akka');
  world.places.filter((q) => /dhobi/i.test(q.name)).slice(0, 2).forEach((d, k) => worker('dhobi', 'CHOTA DHOBI', 'Dhobi akka', doorOf(d, 1.5), true, { shirt: '#2f7f86', pants: '#2f7f86', bag: null }, [[8, 19]], 'dhobi' + k));

  const left = (e, dir) => (dir ? [-e.uz, e.ux] : [e.uz, -e.ux]); // left of travel direction
  const dirOf = (e, dir) => (dir ? [-e.ux, -e.uz] : [e.ux, e.uz]);
  function placeOnEdge(st, e, dir, s) {
    st.e = e; st.dir = dir; st.s = s;
    const E = edges[e];
    st.lat = E.lat[0] + (E.lat[1] - E.lat[0]) * st.latK;
  }
  function targetPos(st) {
    const E = edges[st.e];
    const ax = st.dir ? nx[E.b] : nx[E.a], az = st.dir ? nz[E.b] : nz[E.a];
    const [dx, dz] = dirOf(E, st.dir), [lx, lz] = left(E, st.dir);
    st.tx = ax + dx * st.s + lx * st.lat; st.tz = az + dz * st.s + lz * st.lat;
    return Math.atan2(dx, dz);
  }
  let PH = phaseOf(10), HNOW = 10;
  const W = new Float64Array(HOT.length);
  const hotW = (h) => { HNOW = h; for (let k = 0; k < HOT.length; k++) { const q = HOT[k]; W[k] = (q[4] * PH.day + q[5] * PH.eve + q[6] * PH.night) * gateOf(q[7], h); } };
  hotW(10);
  // after the academic side empties out (and during the dash for the in-time) people only head for home
  const homeOnly = (h) => h >= 20.6 || h < 6;
  const pickHot = (st) => {
    const only = st && homeOnly(HNOW) ? st.home : null;
    let t = 0; for (let k = 0; k < W.length; k++) if (!only || HOT[k][7] === only || HOT[k][7] === 'lib') t += W[k];
    let u = R() * t;
    for (let k = 0; k < W.length; k++) { if (only && HOT[k][7] !== only && HOT[k][7] !== 'lib') continue; if ((u -= W[k]) < 0) return k; }
    return HOT.findIndex((q) => q[7] === (st?.home || 'mh'));
  };
  function spawnAt(st, node) {
    const es = adj[node];
    if (!es.length) return;
    const e = es[Math.floor(R() * es.length)];
    placeOnEdge(st, e, edges[e].a === node ? 0 : 1, R() * edges[e].len);
    targetPos(st); st.x = st.tx; st.z = st.tz;
  }
  function spawn(st) {
    const k = R() < 0.82 ? pickHot(st) : -1;
    st.goal = k >= 0 ? k : pickHot(st);
    let node;
    if (k >= 0 && hotNodes[k].length) node = hotNodes[k][Math.floor(R() * hotNodes[k].length)];
    else { do node = Math.floor(R() * nx.length); while (!adj[node].length); }
    spawnAt(st, node);
    st.idle = R() < 0.1 ? R() * 6 : 0;
  }
  function spawnNearPlayer(st) {
    const p = player.pos;
    const cands = [...nodeGrid.query(p.x, p.z, 200)];
    const fx = Math.sin(player.yaw), fz = Math.cos(player.yaw);
    for (let t = 0; t < 12 && cands.length; t++) {
      const n = cands[Math.floor(R() * cands.length)];
      const dx = nx[n] - p.x, dz = nz[n] - p.z, d = Math.hypot(dx, dz);
      if (d < 55 || d > 200) continue;
      if (d < 120 && (dx * fx + dz * fz) / d > 0.2) continue; // don't pop in right in front of the camera
      if (homeOnly(HNOW) && (nz[n] > railZ(nx[n])) !== (st.home === 'lh')) continue; // nobody on the wrong side at night
      st.goal = pickHot(st);
      spawnAt(st, n);
      return true;
    }
    return false;
  }
  function chooseNext(st, node) {
    const es = adj[node];
    const back = st.e;
    let best = -1, bs = -1e9;
    const g = HOT[st.goal];
    let gx = g[1] - nx[node], gz = g[2] - nz[node];
    const gd = Math.hypot(gx, gz) || 1; gx /= gd; gz /= gd;
    const pull = gd > g[3] ? (st.rush ? 4 : 1.6) : 0;
    for (const e of es) {
      if (e === back && es.length > 1) continue;
      const E = edges[e];
      const dir = E.a === node ? 0 : 1;
      const [dx, dz] = dirOf(E, dir);
      const sc = R() + pull * (dx * gx + dz * gz);
      if (sc > bs) { bs = sc; best = e; }
    }
    if (best < 0) best = back;
    placeOnEdge(st, best, edges[best].a === node ? 0 : 1, 0);
    if (gd < g[3] && R() < 0.04) st.goal = pickHot(st);
    if (R() < 0.05 && !st.rush) st.idle = 1.5 + R() * 5;
  }

  let lastH = null;
  function retime(h, full) {
    PH = phaseOf(h); hotW(h);
    const rush = RUSH(h), cam = camera.position;
    for (const st of S) {
      if (st.kind === 'walk') {
        const on = st.rank < PH.act;
        if (full) { st.on = on; if (on) spawn(st); continue; }
        if (on && !st.on) { st.on = true; spawn(st); } else if (!on && st.on) st.on = false;
        if (!st.on) continue;
        // the goal closed (academic side after 8, Foodys after 9): head somewhere that's open, i.e. home
        if (W[st.goal] < 0.002 || (homeOnly(h) && HOT[st.goal][7] !== st.home && HOT[st.goal][7] !== 'lib')) st.goal = pickHot(st);
        st.rush = rush && HOT[st.goal][7] === st.home && Math.hypot(st.x - HOT[st.goal][1], st.z - HOT[st.goal][2]) > HOT[st.goal][3];
        // well after the in-time, anyone still on the wrong side of the railway (and out of sight) is home already
        if (h >= 21.15 && h < 23.9 && (st.z > railZ(st.x)) !== (st.home === 'lh') && (st.x - cam.x) ** 2 + (st.z - cam.z) ** 2 > 140 * 140) spawn(st);
      } else st.on = inWin(st.win || ALLDAY, h);
    }
  }

  /* ---------- dogs (some with red collars), the Darling puppies, and two cats (the SJT lift-lobby cat and an LH cat) */
  const dogN = quality < 0.8 ? 8 : 12;
  const dogMats = rigMaterials('dog', DOG_RIG, ['#151210']);
  const PUPS = pupHome ? 3 : 0;
  const sjtEn = world.places.find((q) => q.short === 'SJT')?.b?.entrance;
  const lhCat = world.places.filter((q) => q.cat === 'hostel-women' && q.b).sort((a, b) => Math.hypot(a.x - 200, a.z - 100) - Math.hypot(b.x - 200, b.z - 100))[0]; // the LH blocks east of TT
  const CATS = [sjtEn ? [sjtEn.mx + sjtEn.nx * 1.8, sjtEn.mz + sjtEn.nz * 1.8, 'sjt'] : null, lhCat ? [...(doorOf(lhCat, 2) || []).slice(0, 2), 'lh'] : null].filter(Boolean);
  const dogs = new RigCrowd(buildDogGeo(), dogMats, dogN + PUPS + CATS.length);
  scene.add(dogs.mesh);
  const DOG_ANCHORS = [[-202, 352], [-100, 185], [-440, 372], [382, 150], [-200, -60], [300, -115], [-380, 255], [-192, 285], [630, 125], [-560, 262], [-128, 222], [-180, 385]];
  const COATS = [['#b07a45', '#e8d3b0'], ['#c8955a', '#f1e3c8'], ['#2a2420', '#3d3530'], ['#8a5a32', '#d9c2a0'], ['#e9e2d4', '#c79a6b'], ['#5a3d2a', '#b58a5f'], ['#d4a76a', '#f3e6cc']];
  const D = [];
  const shadeNear = (ax, az) => {
    let hx = ax, hz = az, bd = 1e9;
    for (const t of world.treeGrid.query(ax, az, 35)) {
      const cx = t[0] + 1.3, cz = t[1] + 0.6;
      const [fx, fz] = world.collide(cx, cz, 0.5);
      const d = Math.hypot(t[0] - ax, t[1] - az);
      if (Math.hypot(fx - cx, fz - cz) < 0.05 && d < bd) { bd = d; hx = cx; hz = cz; }
    }
    return world.collide(hx, hz, 0.5);
  };
  for (let i = 0; i < dogN; i++) {
    const [hx, hz] = shadeNear(...DOG_ANCHORS[i]);
    const c = COATS[i % COATS.length];
    dogs.color(i, 0, c[0]); dogs.color(i, 1, c[1]); dogs.color(i, 2, i % 3 === 0 ? '#c8231e' : c[0]);
    D.push({ kind: 'dog', hx, hz, x: hx, z: hz, h: R() * 6.28, ph: R() * 9, state: 'nap', t: 5 + R() * 30, tx: hx, tz: hz, amp: 0, lie: 1, wag: 0, s: 0.9 + R() * 0.2, roam: 18 });
  }
  for (let k = 0; k < PUPS; k++) {
    const i = D.length, [hx, hz] = [pupHome[0] + (R() - 0.5) * 2, pupHome[1] + (R() - 0.5) * 2];
    const c = COATS[(k * 3 + 1) % COATS.length];
    dogs.color(i, 0, c[0]); dogs.color(i, 1, c[1]); dogs.color(i, 2, c[0]);
    D.push({ kind: 'pup', hx, hz, x: hx, z: hz, h: R() * 6.28, ph: R() * 9, state: 'trot', t: R() * 4, tx: hx, tz: hz, amp: 0, lie: 0, wag: 0.6, s: 0.52, roam: 3 });
  }
  CATS.forEach(([x, z, where], k) => {
    const i = D.length;
    dogs.color(i, 0, k ? '#7f7f84' : '#d98c3a'); dogs.color(i, 1, k ? '#cfcfd2' : '#f3dfc4'); dogs.color(i, 2, k ? '#7f7f84' : '#d98c3a');
    D.push({ kind: 'cat', where, hx: x, hz: z, x, z, h: R() * 6.28, ph: R() * 9, state: 'nap', t: 30 + R() * 30, tx: x, tz: z, amp: 0, lie: 1, wag: 0, s: 0.46, roam: 2.5 });
  });

  /* ---------- crows (no pigeons in Vellore — "all I see are crows") */
  const crowN = quality < 0.8 ? 12 : 22;
  const crows = new RigCrowd(buildCrowGeo(), rigMaterials('crow', birdRig('0.2', '0., 0.22, 0.1'), ['#2a2a2a']), crowN, { shadow: false });
  scene.add(crows.mesh);
  const CB = [];
  const roofSpots = [];
  function parapetSpots(list, maxN, y = 0.9) {
    const out = [];
    for (const b of list) {
      if (!b.h || b.h < 4 || b.outside) continue;
      const k = Math.floor(R() * b.pts.length), p = b.pts[k], q = b.pts[(k + 1) % b.pts.length];
      const t = 0.2 + R() * 0.6, px = p[0] + (q[0] - p[0]) * t, pz = p[1] + (q[1] - p[1]) * t;
      const ex = q[0] - p[0], ez = q[1] - p[1], el = Math.hypot(ex, ez) || 1;
      let ox = ez / el, oz = -ex / el;
      if (pointInPoly(px + ox * 0.5, pz + oz * 0.5, b.pts)) { ox = -ox; oz = -oz; }
      out.push([px - ox * 0.12, b.h + y, pz - oz * 0.12, Math.atan2(ox, oz), ex / el, ez / el, el * Math.min(t, 1 - t)]);
      if (out.length >= maxN) break;
    }
    return out;
  }
  for (const [, x, z] of HOT.slice(0, 12)) roofSpots.push(...parapetSpots(world.buildingGrid.query(x, z, 70), 4));
  const groundSpots = [[-195, 335], [-210, 330], [-128, 214], [-140, 200], [-235, -25], [445, -190], [-150, -55], [-370, 245], [446, -172], [450, -278]];
  for (let i = 0; i < crowN; i++) {
    const r = R();
    const c = { ph: R() * 10, y: 0, x: 0, z: 0, h: R() * 6.28, mode: 'perch', amp: 0.5 + R() * 0.5, t: R() * 5 };
    if (i < 4) { c.mode = 'fly'; c.cx = i % 2 ? -74 : -202; c.cz = i % 2 ? 150 : 330; c.rad = 18 + R() * 25; c.alt = 14 + R() * 12; c.w = (0.18 + R() * 0.12) * (R() < 0.5 ? 1 : -1); c.a = R() * 6.28; }
    else if (r < 0.55 && roofSpots.length) { const s = roofSpots[Math.floor(R() * roofSpots.length)]; c.x = s[0]; c.y = s[1]; c.z = s[2]; c.h = s[3] + (R() - 0.5); c.amp = 0.25; }
    else { const g = groundSpots[i % groundSpots.length]; [c.x, c.z] = world.collide(g[0] + (R() - 0.5) * 6, g[1] + (R() - 0.5) * 6, 0.3); c.mode = 'ground'; }
    crows.color(i, 0, '#1c1c20'); crows.color(i, 1, '#55555c');
    CB.push(c);
  }

  /* ---------- monkeys: drinking from the water-tank tap by the basketball courts, on hostel parapets, raiding near MH */
  const monkeyMats = rigMaterials('monkey', MONKEY_RIG, ['#000']);
  const MK = [];
  // a black Sintex tank on a brick stand with a tap, beside a court
  const tankParts = [];
  const paint = (g, col) => { const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
  function besideArea(name, prefer) {
    const a = data.areas.find((q) => q.name === name);
    if (!a) return null;
    let best = null;
    for (let k = 0; k < 16; k++) {
      const ang = prefer + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.4;
      const dx = Math.cos(ang), dz = Math.sin(ang);
      let r = 2;
      while (r < 80 && pointInPoly(a.c[0] + dx * r, a.c[1] + dz * r, a.pts)) r += 1;
      const x = a.c[0] + dx * (r + 1.6), z = a.c[1] + dz * (r + 1.6);
      const [fx, fz] = world.collide(x, z, 0.9);
      if (Math.hypot(fx - x, fz - z) < 0.05) { best = [x, z, ang]; break; }
    }
    return best;
  }
  const taps = [besideArea('Anna Audi Basketball Court 1', Math.PI * 0.5), besideArea('TT Basketball Court', -Math.PI * 0.5)].filter(Boolean);
  for (const [x, z, ang] of taps) {
    const m = new THREE.Matrix4().makeRotationY(-ang + Math.PI / 2).setPosition(x, 0, z);
    const add = (g, col) => tankParts.push(paint(g, col).applyMatrix4(m));
    add(new THREE.BoxGeometry(1.3, 1.1, 1.3).translate(0, 0.55, 0), '#a5553d');
    add(new THREE.CylinderGeometry(0.62, 0.66, 1.25, 14).translate(0, 1.73, 0), '#1d1f22');
    add(new THREE.CylinderGeometry(0.22, 0.3, 0.1, 10).translate(0, 2.4, 0), '#1d1f22');
    add(new THREE.CylinderGeometry(0.03, 0.03, 0.9, 5).translate(0.4, 0.55, 0.72), '#9aa0a6');
    add(new THREE.BoxGeometry(0.06, 0.06, 0.2).translate(0.4, 0.55, 0.85), '#9aa0a6');
    add(new THREE.CylinderGeometry(0.42, 0.42, 0.012, 12).translate(0.4, 0.006, 1.15), '#5d6b73');
    world.addCircleCollider(x, z, 0.95);
    const tx = x + Math.cos(ang) * 1.05 + Math.sin(ang) * 0.4, tz = z + Math.sin(ang) * 1.05 - Math.cos(ang) * 0.4; // in front of the tap
    MK.push({ mode: 'tap', x: tx, z: tz, hx: tx, hz: tz, y: 0, h: Math.atan2(x + Math.sin(ang) * 0.4 - tx, z - Math.cos(ang) * 0.4 - tz), ph: R() * 9, amp: 0, sit: 1, drink: 1, t: R() * 5 });
  }
  if (tankParts.length) {
    const tank = new THREE.Mesh(mergeGeometries(tankParts.map((g) => { for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'color'].includes(k)) g.deleteAttribute(k); return g; })), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
    tank.castShadow = true; tank.receiveShadow = true; tank.userData.layer = 'life';
    scene.add(tank);
  }
  const mhBlocks = [];
  for (const q of world.places) if (q.cat === 'hostel-men' && q.b && !/mess/i.test(q.name)) mhBlocks.push(q.b);
  for (const s of parapetSpots(mhBlocks.sort(() => R() - 0.5), quality < 0.8 ? 3 : 5, 0.9)) MK.push({ mode: 'ledge', x: s[0], z: s[2], y: s[1], h: s[3] + (R() - 0.5) * 0.6, ox: s[0], oz: s[2], ex: s[4], ez: s[5], span: Math.max(0.5, s[6] - 0.5), u: 0, ph: R() * 9, amp: 0, sit: 1, drink: 0, t: 5 + R() * 20 });
  for (const [ax, az] of [[452, -238], [370, -190]].slice(0, quality < 0.8 ? 1 : 2)) { const [x, z] = world.collide(ax, az, 0.5); MK.push({ mode: 'ground', x, z, y: 0, hx: x, hz: z, tx: x, tz: z, h: R() * 6.28, ph: R() * 9, amp: 0, sit: 1, drink: 0, t: 3 + R() * 8 }); }
  const monkeys = new RigCrowd(buildMonkeyGeo(), monkeyMats, Math.max(1, MK.length));
  for (let i = 0; i < MK.length; i++) { monkeys.color(i, 0, i % 3 ? '#8a7864' : '#9b8a74'); monkeys.color(i, 1, '#d8a48b'); monkeys.color(i, 2, '#6f5f4e'); }
  scene.add(monkeys.mesh);

  /* ---------- name tags (DOM) */
  const tagsEl = document.getElementById('tags');
  const TAGN = 8;
  const tagPool = [];
  const mkTag = (cls) => { const el = document.createElement('div'); el.className = cls; el.style.display = 'none'; tagsEl?.appendChild(el); return el; };
  const setTag = (el, reg, name) => { el.textContent = ''; const b = document.createElement('b'); b.textContent = reg; el.append(b, document.createTextNode(name)); };
  for (let k = 0; k < TAGN; k++) tagPool.push({ el: mkTag('tag'), who: -1, occ: false, chk: 0 });
  const selfTag = { el: mkTag('tag self'), key: '' };
  const v3 = new THREE.Vector3();
  function project(x, y, z) {
    v3.set(x, y, z).project(camera);
    if (v3.z > 1 || v3.z < -1 || Math.abs(v3.x) > 1.1 || Math.abs(v3.y) > 1.1) return null;
    return [(v3.x + 1) * 0.5 * innerWidth, (1 - v3.y) * 0.5 * innerHeight];
  }
  function occluded(x, y, z) {
    const c = camera.position;
    let dx = x - c.x, dy = y - c.y, dz = z - c.z;
    const d = Math.hypot(dx, dy, dz);
    if (d < 1.5) return false;
    dx /= d; dy /= d; dz /= d;
    return world.rayBlock(c, dx, dy, dz, d - 0.6) < d - 0.7;
  }
  const near = [];
  const placed = [];
  function updateTags(play) {
    const p = player.pos;
    near.length = 0;
    if (play) for (const st of S) {
      if (!st.on) continue;
      const d = (st.x - p.x) ** 2 + (st.z - p.z) ** 2;
      if (d < 14 * 14 && (st.x - camera.position.x) ** 2 + (st.z - camera.position.z) ** 2 < 32 * 32) near.push([d, st]);
    }
    near.sort((a, b) => a[0] - b[0]);
    for (let k = 0; k < TAGN; k++) {
      const T = tagPool[k], it = near[k];
      if (!it) { if (T.who !== -2) { T.el.style.display = 'none'; T.who = -2; } continue; }
      const st = it[1];
      const hy = st.pose === 1 ? 1.35 : 2.12;
      if (T.who !== st.i) { T.who = st.i; setTag(T.el, st.reg, st.name); T.chk = 0; T.w = 0; }
      if (T.chk-- <= 0) { T.occ = occluded(st.x, hy, st.z); T.chk = 6; }
      const s = T.occ ? null : project(st.x, hy, st.z);
      if (!s) { T.el.style.display = 'none'; continue; }
      T.el.style.display = '';
      placed.push([T, s[0], s[1]]);
      const op = Math.round(Math.min(1, (14 - Math.sqrt(it[0])) / 3) * 20) / 20;
      if (op !== T.op) { T.op = op; T.el.style.opacity = String(op); }
    }
    // the player's own ID tag
    const key = regOf(me) + '|' + (me.name || '');
    if (key !== selfTag.key) { selfTag.key = key; setTag(selfTag.el, regOf(me), me.name || 'You'); selfTag.w = 0; }
    const ay = player.avatar?.position.y ?? 0;
    const s = play ? project(p.x, ay + 2.15, p.z) : null;
    if (!s) selfTag.el.style.display = 'none';
    else { selfTag.el.style.display = ''; placed.unshift([selfTag, s[0], s[1]]); }
    // nudge overlapping labels apart (nearest keeps its spot), then write positions
    for (let a = 0; a < placed.length; a++) {
      const A = placed[a];
      A[3] = A[0].w ||= A[0].el.offsetWidth || 120;
      for (let b = 0; b < a; b++) {
        const B = placed[b];
        if (Math.abs(A[1] - B[1]) < (A[3] + B[3]) / 2 + 4 && Math.abs(A[2] - B[2]) < 21) A[2] = B[2] - 21;
      }
    }
    for (const [T, x, y] of placed) { T.el.style.left = x.toFixed(1) + 'px'; T.el.style.top = y.toFixed(1) + 'px'; }
    placed.length = 0;
  }

  /* ---------- say hi / pet a dog / watch a monkey (E) */
  let hiTarget = null;
  const visible = (dg) => dg.kind !== 'cat' || dg.where !== 'sjt' || catOn;
  function nearestFriend() {
    const p = player.pos;
    let best = null, bd = 3.2;
    for (const st of S) { if (!st.on) continue; const d = Math.hypot(st.x - p.x, st.z - p.z); if (d < bd) { bd = d; best = st; } }
    for (const dg of D) { if (!visible(dg)) continue; const d = Math.hypot(dg.x - p.x, dg.z - p.z); if (d < Math.min(bd, 2.6)) { bd = d; best = dg; } }
    for (const m of MK) { if (m.y > 1) continue; const d = Math.hypot(m.x - p.x, m.z - p.z); if (d < Math.min(bd, 4)) { bd = d; best = m; } }
    return best;
  }
  const pickOf = (a) => a[Math.floor(Math.random() * a.length)];
  function lineFor(st) {
    const h = HNOW;
    if (st.kind === 'worker') { const w = WORK[st.role]; return pickOf((h >= 20.75 || h < 5) && w.night ? w.night : w.day); }
    if (st.kind === 'pair') return pickOf(['“We’re just studying.” There are no books.', 'Two cold coffees and a shared earphone.', '“Fifteen more minutes, then in-time.”']);
    if (Math.random() < 0.55) {
      if (RUSH(h)) return pickOf(HI_RUSH);
      if (h >= 7.4 && h < 8.3) return pickOf(HI_MORN);
      if (h >= 21.1 || h < 5) return pickOf(HI_NIGHT);
      if (h >= 17 && h < 21 && Math.hypot(st.x + 202, st.z - 345) < 60) return pickOf(HI_EVE);
    }
    return pickOf(HI);
  }
  // The prompt and E use the same target: the friend picked when the prompt was last drawn (ui refreshes it every
  // 10 frames). If a layer ahead of us in the chain claimed the prompt, our pick goes stale and E passes through.
  let hiFrame = -99;
  const prevPrompt = ui.promptOverride, prevInteract = ui.interactOverride;
  ui.promptOverride = () => {
    hiTarget = ui.state === 'play' && !ui.vitRiding ? nearestFriend() : null;
    hiFrame = frame;
    // the layers underneath (gameplay: order food, mess menu, xerox, check in) win unless you walk right up to someone
    const prev = prevPrompt?.() ?? null;
    if (prev && hiTarget && (hiTarget.kind === 'worker' || hiTarget.kind === 'queue' || Math.hypot(hiTarget.x - player.pos.x, hiTarget.z - player.pos.z) > 0.95)) hiTarget = null;
    if (hiTarget) {
      if (hiTarget.reg) return `<kbd>E</kbd>${hiTarget.kind === 'worker' ? 'Talk to' : 'Say hi to'} ${hiTarget.name} <span style="opacity:.6;font-family:var(--mono, monospace);font-size:.85em">${hiTarget.reg}</span>`;
      if (hiTarget.mode) return '<kbd>E</kbd>Watch the monkey <span style="opacity:.6">(from a distance)</span>';
      return `<kbd>E</kbd>Pet the ${hiTarget.kind === 'cat' ? 'cat' : hiTarget.kind === 'pup' ? 'puppy' : 'campus dog'}`;
    }
    return prev;
  };
  const PET = {
    dog: ['Thump, thump. The tail approves.', 'It rolls over for a belly rub. Hella chill, as advertised.', 'It sniffs your ID card and decides you’re a fresher.', 'Certified good dog. Probably a senior.'],
    pup: ['The Darling akkas already fed it. It checks your pockets anyway.', 'A puppy attacks your shoelace with full commitment.', 'Three puppies, one of you. You lose.'],
    cat: ['It accepts exactly one pat, then goes back to waiting for the lift.', 'It has taken the SJT lift to the 8th floor more times than you.', 'A slow blink. You have been approved.'],
  };
  const MONKEY = ['It drinks from the tank tap like it pays the water bill.', 'It eyes your Lays packet. You put it away.', 'A crow lands nearby. The monkey wins the stare-off.', 'It sits on the parapet like it owns the block. It does.'];
  ui.interactOverride = () => {
    if (ui.state === 'play' && !ui.vitRiding && hiTarget && frame - hiFrame <= 15) {
      const t = hiTarget, p = player.pos;
      if (t.reg) {
        t.talk = 5; t.h = Math.atan2(p.x - t.x, p.z - t.z);
        ui.toast(`${t.name} · ${t.reg}`, lineFor(t));
      } else if (t.mode) {
        t.look = 3;
        ui.toast('Bonnet macaque', pickOf(MONKEY));
      } else {
        t.state = 'greet'; t.t = 6; t.h = Math.atan2(p.x - t.x, p.z - t.z);
        ui.toast(t.kind === 'cat' ? (t.where === 'sjt' ? 'The SJT lift cat' : 'An LH cat') : t.kind === 'pup' ? 'Darling mess puppy' : 'Campus dog', pickOf(PET[t.kind]));
        ui.gameplay?.bump?.('pet');
      }
      return true;
    }
    return prevInteract?.() || false;
  };

  /* ---------- per-frame */
  let frame = 0, recycleT = 0, catOn = true;
  function update(dt, f) {
    frame++;
    const h = f.hours ?? 12;
    if (lastH == null || Math.abs(((((h - lastH) % 24) + 36) % 24) - 12) > 1) { retime(h, true); lastH = h; }
    else if (frame % 120 === 0) { retime(h, false); lastH = h; } // drift with the clock: re-roll goals, toggle who is out
    catOn = Math.floor(h * 2) % 3 !== 0; // the SJT cat is only there some of the time
    const p = player.pos;
    const play = ui.state === 'play';
    // a touch of self-light after dark keeps people readable in the low-poly night
    crowd.mats.uniforms.uGlow.value = f.night * 0.07;
    dogMats.uniforms.uGlow.value = f.night * 0.07;
    monkeyMats.uniforms.uGlow.value = f.night * 0.05;
    // keep a share of walkers around the player so wherever you are, the campus is alive
    recycleT -= dt;
    if (recycleT <= 0 && play) {
      recycleT = 0.4;
      for (const st of S) if (st.on && st.local && st.kind === 'walk' && Math.hypot(st.x - p.x, st.z - p.z) > 300) { spawnNearPlayer(st); break; }
    }
    const k = Math.min(1, dt * 6);
    const cam = camera.position;
    let nVis = 0;
    for (const st of S) {
      if (!st.on) continue;
      let speed = 0;
      if (st.kind === 'walk') {
        if (st.talk > 0) st.talk -= dt;
        else if (st.idle > 0) st.idle -= dt;
        else {
          speed = st.rush ? st.v * 1.9 : st.v;
          // step around the player instead of through them
          const dpx = p.x - st.x, dpz = p.z - st.z, dp = dpx * dpx + dpz * dpz;
          if (dp < 1.6 && (dpx * Math.sin(st.h) + dpz * Math.cos(st.h)) > 0) speed *= 0.4;
          st.s += speed * dt;
          let guard = 0;
          while (st.s >= edges[st.e].len && guard++ < 4) {
            const over = st.s - edges[st.e].len, E = edges[st.e];
            chooseNext(st, st.dir ? E.a : E.b);
            st.s = over;
          }
          const th = targetPos(st);
          let dh = th - st.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          st.h += dh * Math.min(1, dt * 5);
        }
        if (st.talk <= 0) { st.x += (st.tx - st.x) * k; st.z += (st.tz - st.z) * k; }
        const dpx = st.x - p.x, dpz = st.z - p.z, dp = Math.hypot(dpx, dpz);
        if (dp < 0.75 && dp > 1e-3) { st.x = p.x + (dpx / dp) * 0.75; st.z = p.z + (dpz / dp) * 0.75; }
        st.amp += (Math.min(1, speed / 1.5) - st.amp) * Math.min(1, dt * 6);
        st.ph += dt * (3.2 + speed * (st.rush ? 2.6 : 1.6));
      } else {
        st.ph += dt * 1.2;
        if (st.talk > 0) st.talk -= dt;
        else if (st.kind === 'worker' && st.h0 != null) {
          // guards turn to watch you go past; everyone drifts back to their post's heading
          const d = Math.hypot(p.x - st.x, p.z - st.z);
          const want = st.role === 'guard' && d < 10 && play ? Math.atan2(p.x - st.x, p.z - st.z) : st.h0;
          let dh = want - st.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); st.h += dh * Math.min(1, dt * 2);
        }
      }
      if ((st.x - cam.x) ** 2 + (st.z - cam.z) ** 2 > DRAW2) continue;
      const slot = nVis++;
      if (slotOwner[slot] !== st.i) { slotOwner[slot] = st.i; applyLook(crowd, slot, st.look); }
      crowd.place(slot, st.x, world.heightAt ? world.heightAt(st.x, st.z) : 0, st.z, st.h);
      crowd.pose(slot, st.ph, st.kind === 'walk' ? st.amp : st.pose === 1 ? 0 : 0.05, st.pose);
    }
    crowd.mesh.count = nVis;
    crowd.commit();

    // dogs, puppies and cats: nap in the shade, sometimes trot around, wag at people
    for (let i = 0; i < D.length; i++) {
      const dg = D[i];
      if (!visible(dg)) { dogs.hide(i); continue; }
      dg.t -= dt;
      const pd = Math.hypot(p.x - dg.x, p.z - dg.z);
      const wagT = pd < 4 && play ? 1 : 0;
      dg.wag += (wagT - dg.wag) * Math.min(1, dt * 2);
      let spd = 0;
      if (dg.state === 'nap') {
        dg.lie = Math.min(1, dg.lie + dt * 1.5);
        if (dg.t <= 0) { dg.state = R() < 0.75 ? 'trot' : 'stand'; dg.t = 4 + R() * 6; const a = R() * 6.28, r = Math.min(4, dg.roam * 0.3) + R() * dg.roam; [dg.tx, dg.tz] = world.collide(dg.hx + Math.cos(a) * r, dg.hz + Math.sin(a) * r, 0.5); }
      } else if (dg.state === 'trot') {
        dg.lie = Math.max(0, dg.lie - dt * 2);
        const dx = dg.tx - dg.x, dz = dg.tz - dg.z, d = Math.hypot(dx, dz);
        if (d < 0.4 || dg.t <= 0) {
          if (dg.kind === 'pup') { dg.t = 2 + R() * 4; const a = R() * 6.28; [dg.tx, dg.tz] = world.collide(dg.hx + Math.cos(a) * R() * dg.roam, dg.hz + Math.sin(a) * R() * dg.roam, 0.3); if (R() < 0.25) { dg.state = 'nap'; dg.t = 8 + R() * 15; } }
          else if (Math.hypot(dg.hx - dg.x, dg.hz - dg.z) > 3 && R() < 0.6) { dg.tx = dg.hx; dg.tz = dg.hz; dg.t = 15; }
          else { dg.state = 'nap'; dg.t = 20 + R() * 50; }
        } else if (dg.lie < 0.05) {
          spd = dg.kind === 'dog' ? 1.7 : 1.1;
          const th = Math.atan2(dx, dz); let dh = th - dg.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          dg.h += dh * Math.min(1, dt * 4);
          const [cx, cz] = world.collide(dg.x + Math.sin(dg.h) * spd * dt, dg.z + Math.cos(dg.h) * spd * dt, 0.35 * dg.s);
          dg.x = cx; dg.z = cz;
        }
      } else { // stand / greet
        dg.lie = Math.max(0, dg.lie - dt * 2);
        if (dg.state === 'greet' && pd < 6) { const th = Math.atan2(p.x - dg.x, p.z - dg.z); let dh = th - dg.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); dg.h += dh * Math.min(1, dt * 3); }
        if (dg.t <= 0) { dg.state = 'nap'; dg.t = 20 + R() * 40; }
      }
      dg.amp += ((spd > 0 ? 1 : 0) - dg.amp) * Math.min(1, dt * 5);
      dg.ph += dt * (spd > 0 ? (dg.kind === 'dog' ? 9 : 12) : 1.5 + dg.wag * 4);
      dogs.place(i, dg.x, world.heightAt ? world.heightAt(dg.x, dg.z) : 0, dg.z, dg.h, dg.s);
      dogs.pose(i, dg.ph, dg.amp, dg.lie, Math.max(dg.wag, dg.state === 'greet' ? 1 : 0));
    }
    dogs.commit();

    // monkeys
    for (let i = 0; i < MK.length; i++) {
      const m = MK[i];
      m.t -= dt;
      if (m.look > 0) m.look -= dt;
      let spd = 0, want = 1;
      const pd = Math.hypot(p.x - m.x, p.z - m.z);
      if (m.mode === 'tap') {
        // drink, look round, drink again; scoot off if you crowd it, then come back
        if (pd < 1.6 && play && !m.flee) { m.flee = 4; const a = Math.atan2(m.x - p.x, m.z - p.z); [m.tx, m.tz] = world.collide(m.hx + Math.sin(a) * 4, m.hz + Math.cos(a) * 4, 0.3); }
        if (m.flee > 0) {
          m.flee -= dt;
          const tx = m.flee > 1.8 ? m.tx : m.hx, tz = m.flee > 1.8 ? m.tz : m.hz;
          const dx = tx - m.x, dz = tz - m.z, d = Math.hypot(dx, dz);
          if (d > 0.15) { spd = 2.2; want = 0; m.h = Math.atan2(dx, dz); m.x += (dx / d) * Math.min(d, spd * dt); m.z += (dz / d) * Math.min(d, spd * dt); }
          if (m.flee <= 0) { m.flee = 0; m.h = m.h0 ?? m.h; }
        } else {
          m.h0 ??= m.h;
          if (m.t < 0) { m.t = 3 + R() * 6; m.sip = !m.sip; }
          m.drink += ((m.sip && !(m.look > 0) && pd > 4 ? 1 : 0) - m.drink) * Math.min(1, dt * 3);
          const th = pd < 6 && play ? Math.atan2(p.x - m.x, p.z - m.z) : m.h0;
          let dh = th - m.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); m.h += dh * Math.min(1, dt * (pd < 6 ? 2 : 0.8));
        }
      } else if (m.mode === 'ledge') {
        // sit on the parapet; now and then walk a few steps along it
        if (m.t < 0) { if (m.walk) { m.walk = 0; m.t = 8 + R() * 20; } else { m.walk = 1; m.t = 2 + R() * 2; m.dir = m.u > 0 ? -1 : 1; } }
        if (m.walk) { m.u = Math.max(-m.span, Math.min(m.span, m.u + m.dir * 0.8 * dt)); spd = 0.8; want = 0; m.x = m.ox + m.ex * m.u; m.z = m.oz + m.ez * m.u; m.hw = Math.atan2(m.ex * m.dir, m.ez * m.dir); }
      } else {
        // the MH raiders: amble about, run from you, sit and stare
        if (pd < 3 && play) { const a = Math.atan2(m.x - p.x, m.z - p.z); [m.tx, m.tz] = world.collide(m.x + Math.sin(a) * 6, m.z + Math.cos(a) * 6, 0.3); m.t = 3; m.go = 1; }
        if (m.t < 0) { m.go = !m.go; m.t = m.go ? 3 + R() * 4 : 4 + R() * 10; if (m.go) { const a = R() * 6.28, r = R() * 10; [m.tx, m.tz] = world.collide(m.hx + Math.cos(a) * r, m.hz + Math.sin(a) * r, 0.3); } }
        if (m.go) {
          const dx = m.tx - m.x, dz = m.tz - m.z, d = Math.hypot(dx, dz);
          if (d > 0.2) { spd = pd < 5 ? 2.6 : 1.1; want = 0; const th = Math.atan2(dx, dz); let dh = th - m.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); m.h += dh * Math.min(1, dt * 5); const [cx, cz] = world.collide(m.x + Math.sin(m.h) * spd * dt, m.z + Math.cos(m.h) * spd * dt, 0.25); m.x = cx; m.z = cz; }
          else m.go = 0;
        }
      }
      m.sit += (want - m.sit) * Math.min(1, dt * 6);
      m.amp += ((spd > 0 ? 1 : 0) - m.amp) * Math.min(1, dt * 6);
      m.ph += dt * (spd > 0 ? 6 + spd * 3 : 1.6);
      monkeys.place(i, m.x, m.y, m.z, m.mode === 'ledge' && m.walk ? m.hw : m.h, 1);
      monkeys.pose(i, m.ph, m.amp, m.sit, m.drink || 0);
    }
    if (MK.length) monkeys.commit();

    // crows
    for (let i = 0; i < CB.length; i++) {
      const c = CB[i];
      if (c.mode === 'fly') {
        c.a += c.w * dt; c.ph += dt * 13;
        const x = c.cx + Math.cos(c.a) * c.rad, z = c.cz + Math.sin(c.a) * c.rad;
        crows.place(i, x, c.alt + Math.sin(c.a * 3) * 1.5, z, Math.atan2(-Math.sin(c.a) * Math.sign(c.w), Math.cos(c.a) * Math.sign(c.w)));
        crows.pose(i, c.ph, 0, 1);
      } else {
        c.ph += dt * (2 + c.amp * 2);
        if (c.mode === 'ground') {
          c.t -= dt;
          if (c.t < 0) { c.t = 1 + R() * 4; c.h += (R() - 0.5) * 2; c.x += Math.sin(c.h) * 0.25; c.z += Math.cos(c.h) * 0.25; }
          if (Math.hypot(p.x - c.x, p.z - c.z) < 2.2) { c.h = Math.atan2(c.x - p.x, c.z - p.z); c.x += Math.sin(c.h) * dt * 3; c.z += Math.cos(c.h) * dt * 3; }
        }
        crows.place(i, c.x, c.y, c.z, c.h);
        crows.pose(i, c.ph, c.amp, 0);
      }
    }
    crows.commit();

    // interaction target + tags
    camera.updateMatrixWorld();
    updateTags(play);
  }

  for (const m of [crowd.mesh, dogs.mesh, crows.mesh, monkeys.mesh]) m.userData.layer = 'life';
  const api = { update, students: S, crowd, dogs: D, monkeys: MK, workers, get hours() { return HNOW; } };
  window.__vitLife = api; // debugging / screenshots
  return api;
}
