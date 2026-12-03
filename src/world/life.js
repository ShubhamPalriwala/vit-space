// Campus life: students walking the Nobel-laureate roads (with VIT ID cards and reg tags), friendly campus dogs,
// crows on the parapets and egrets at the lake.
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

/** A crowd of instanced students (used by life.js and for battery-car passengers in vehicles.js). */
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

const HI = [
  'CAT-1 is next week da, have you started?', 'FFCS slot clash again. Why is every theory slot at 8 AM?', 'Foodys or Darling?',
  'Proxy for me in L31? Just kidding. Mostly.', '75% attendance or bust, machan.', 'DA due at 11:59 tonight. As always.',
  'Lift queue at SJT is unreal today.', 'Battery car or walk to SJT?', 'Mess food was actually decent today!',
  'Night canteen at 11?', 'Anyone have the slides for this module?', 'Let\'s grab a Nescafe before lab.', 'FAT timetable is out. Pain.',
  'Bro, which slot did you get for DSA?', 'Wi-Fi in this block is down again.', 'Outing form got approved, Chennai this weekend!',
  'Hackathon this weekend, need one more teammate.', 'Club recruitment drive in TT at 5. Coming?', 'Don\'t tell anyone, but I love the TT fountain at night.',
  'Laundry is ready, finally. Three days.', 'Placement talk in Anna Audi at 4.', 'Is the library open till midnight during FATs?',
  'Cycle got a flat near MH again.', 'Hey! You\'re in my lab batch, right?', 'Shawarma at Foodys hits different after a quiz.',
];

/* ---------- where people hang out, by time of day: [name, x, z, radius, day, evening, night] */
const HOT = [
  ['TT', -74, 175, 70, 1, 0.6, 0.04], ['TT food court', -130, 205, 35, 0.6, 0.8, 0.1], ['SJT', 396, 128, 70, 1, 0.45, 0.03],
  ['MB', -468, 335, 55, 0.7, 0.15, 0.02], ['SMV', -267, 348, 45, 0.6, 0.15, 0.02], ['Library', -363, 250, 40, 0.45, 0.35, 0.03],
  ['Foodys', -202, 345, 40, 0.55, 0.8, 0.25], ['Greenos', -192, 275, 30, 0.3, 0.45, 0.05], ['PRP', 640, 110, 70, 0.55, 0.15, 0.02],
  ['GDN', -572, 250, 45, 0.4, 0.1, 0.01], ['Main Gate', -463, 365, 45, 0.3, 0.35, 0.08], ['MH west', -230, -80, 90, 0.12, 0.9, 0.55],
  ['MH centre', -90, -120, 80, 0.12, 0.8, 0.5], ['MH east', 330, -150, 90, 0.1, 0.8, 0.5], ['MH mess', 440, -200, 60, 0.1, 0.75, 0.3],
  ['LH south', -190, 410, 60, 0.1, 0.7, 0.4], ['LH TT', 160, 95, 70, 0.15, 0.6, 0.35], ['Food Park', -239, -30, 35, 0.15, 0.7, 0.3],
  ['Enzo', -144, -62, 30, 0.1, 0.55, 0.45], ['Chillout', 484, -170, 35, 0.1, 0.6, 0.3], ['MH courts', -300, 16, 40, 0.05, 0.55, 0.05],
];
const smooth = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
function phaseOf(h) {
  const day = smooth(6.5, 8, h) * (1 - smooth(17, 18.5, h));
  const eve = smooth(16.5, 18, h) * (1 - smooth(22, 23.6, h));
  return { day, eve, night: Math.max(0, 1 - day - eve), act: 0.1 + 0.9 * Math.min(1, day + eve) };
}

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
function buildEgretGeo() {
  const P = [];
  P.push(rigPart(new THREE.SphereGeometry(0.13, 7, 5), 0, 0, 0, { at: [0, 0.62, 0], scale: [0.7, 0.75, 1.5] }));
  P.push(rigPart(new THREE.BoxGeometry(0.1, 0.02, 0.18), 0, 0, 0, { at: [0, 0.6, -0.24], rot: [0.35, 0, 0] }));
  P.push(rigPart(new THREE.CylinderGeometry(0.025, 0.035, 0.34, 5), 0, 3, 0, { at: [0, 0.82, 0.16], rot: [0.35, 0, 0] }));
  P.push(rigPart(new THREE.SphereGeometry(0.045, 6, 5), 0, 3, 0, { at: [0, 0.98, 0.22] }));
  P.push(rigPart(new THREE.ConeGeometry(0.016, 0.13, 4), 6, 3, 0, { at: [0, 0.97, 0.32], rot: [Math.PI / 2, 0, 0] }));
  for (const s of [-1, 1]) {
    P.push(rigPart(new THREE.BoxGeometry(0.42, 0.018, 0.22), 0, s < 0 ? 1 : 2, 0, { at: [s * 0.24, 0.66, 0] }));
    P.push(rigPart(new THREE.CylinderGeometry(0.01, 0.01, 0.52, 3), 5, 0, 0, { at: [s * 0.04, 0.26, 0] }));
  }
  return rigMerge(P);
}

/* ================================================================== the layer */

export default async function life(ctx) {
  const { scene, world, data, camera, ui, player, me, regOf } = ctx;
  const quality = Math.min(1, Math.max(0.3, +ctx.quality || 1));
  const R = rng(20260303);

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
  const N = Math.max(40, Math.round(150 * quality));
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
      i, look, reg: makeReg(r), name: names[Math.floor(r() * names.length)],
      kind: 'walk', x: 0, z: 0, h: r() * 6.28, ph: r() * 10, amp: 0, pose: 0,
      e: 0, dir: 0, s: 0, v: 1.05 + r() * 0.5, lat: 0, latK: r(), goal: 0, idle: 0, talk: 0,
      local: r() < 0.38, on: false, rank: r(), tx: 0, tz: 0,
    });
  }

  // sitting groups on lawns and standing chats at entrances
  const GROUPS = [
    ['sit', -192, 268, 4], ['sit', -150, 162, 4], ['sit', -392, 382, 4], ['sit', -84, 100, 3], ['sit', -120, 112, 3], ['sit', 330, 240, 4],
    ['stand', -95, 186, 3], ['stand', -205, 342, 3], ['stand', 382, 140, 3], ['stand', -455, 340, 2],
  ];
  let si = 0;
  const groupCount = quality < 0.8 ? 6 : GROUPS.length;
  for (let g = 0; g < groupCount && si < N - 30; g++) {
    const [kind, gx0, gz0, n] = GROUPS[g];
    // nudge the group centre out of buildings and trees
    const [gx, gz] = world.collide(gx0, gz0, 2.2);
    for (let k = 0; k < n && si < N - 30; k++, si++) {
      const st = S[si];
      const a = (k / n) * Math.PI * 2 + g;
      const rad = kind === 'sit' ? 1.05 : 0.75;
      st.kind = kind; st.x = gx + Math.cos(a) * rad; st.z = gz + Math.sin(a) * rad;
      st.h = Math.atan2(gx - st.x, gz - st.z) + (R() - 0.5) * 0.4;
      st.pose = kind === 'sit' ? 1 : 0; st.amp = kind === 'sit' ? 0 : 0.04; st.local = false;
    }
  }

  // the SJT lift queue: a line of students outside the SJT entrance before the 8 a.m. theory slot (7:45–8:15 IST)
  const QUEUE_ON = (h) => h >= 7.75 && h < 8.25;
  {
    // SJT's doors face NE onto the road through the low G+1 entrance block in front of the tower (~438,144)
    const en = world.places.find((q) => q.short === 'SJT')?.b?.entrance;
    const qnx = en ? en.nx : 0.61, qnz = en ? en.nz : 0.79;
    const [ex, ez] = world.collide(438 + qnx * 1.4, 144 + qnz * 1.4, 0.4);
    const QN = quality < 0.8 ? 6 : 9;
    for (let k = 0; k < QN && si < N - 30; k++, si++) {
      const st = S[si];
      // single file along the façade (towards the far end of the portico), each one facing the person ahead
      const d = (R() - 0.5) * 0.25, t = k * 0.8;
      [st.x, st.z] = world.collide(ex + qnx * d - qnz * t, ez + qnz * d + qnx * t, 0.25);
      st.h = Math.atan2(qnz, -qnx) + (R() - 0.5) * 0.4;
      st.kind = 'queue'; st.pose = 0; st.amp = 0.04; st.local = false;
    }
  }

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
  let PH = phaseOf(10);
  const hotW = () => HOT.map((h) => h[4] * PH.day + h[5] * PH.eve + h[6] * PH.night);
  let W = hotW();
  const pickHot = () => { let t = 0; for (const w of W) t += w; let u = R() * t; for (let k = 0; k < W.length; k++) if ((u -= W[k]) < 0) return k; return 0; };
  function spawnAt(st, node) {
    const es = adj[node];
    if (!es.length) return;
    const e = es[Math.floor(R() * es.length)];
    placeOnEdge(st, e, edges[e].a === node ? 0 : 1, R() * edges[e].len);
    targetPos(st); st.x = st.tx; st.z = st.tz;
  }
  function spawn(st) {
    const k = R() < 0.82 ? pickHot() : -1;
    st.goal = k >= 0 ? k : pickHot();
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
      st.goal = pickHot();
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
    const pull = gd > g[3] ? 1.6 : 0;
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
    if (gd < g[3] && R() < 0.04) st.goal = pickHot();
    if (R() < 0.05) st.idle = 1.5 + R() * 5;
  }

  let lastH = null;
  function redistribute(h) {
    PH = phaseOf(h); W = hotW();
    for (const st of S) {
      if (st.kind === 'walk') { st.on = st.rank < PH.act; if (st.on) spawn(st); }
      else if (st.kind === 'sit') st.on = h > 7 && h < 21.5;
      else if (st.kind === 'queue') st.on = QUEUE_ON(h);
      else st.on = h > 7.5 && h < 22.5;
    }
  }

  /* ---------- dogs */
  const dogN = quality < 0.8 ? 8 : 12;
  const dogMats = rigMaterials('dog', DOG_RIG, ['#151210']);
  const dogs = new RigCrowd(buildDogGeo(), dogMats, dogN);
  scene.add(dogs.mesh);
  const DOG_ANCHORS = [[-202, 352], [-100, 185], [-440, 372], [382, 150], [-200, -60], [300, -115], [-380, 255], [-192, 285], [630, 125], [-560, 262], [-128, 222], [-180, 385]];
  const COATS = [['#b07a45', '#e8d3b0'], ['#c8955a', '#f1e3c8'], ['#2a2420', '#3d3530'], ['#8a5a32', '#d9c2a0'], ['#e9e2d4', '#c79a6b'], ['#5a3d2a', '#b58a5f'], ['#d4a76a', '#f3e6cc']];
  const D = [];
  for (let i = 0; i < dogN; i++) {
    const [ax, az] = DOG_ANCHORS[i];
    let hx = ax, hz = az, bd = 1e9;
    for (const t of world.treeGrid.query(ax, az, 35)) {
      const cx = t[0] + 1.3, cz = t[1] + 0.6;
      const [fx, fz] = world.collide(cx, cz, 0.5);
      const d = Math.hypot(t[0] - ax, t[1] - az);
      if (Math.hypot(fx - cx, fz - cz) < 0.05 && d < bd) { bd = d; hx = cx; hz = cz; }
    }
    [hx, hz] = world.collide(hx, hz, 0.5);
    const c = COATS[i % COATS.length];
    dogs.color(i, 0, c[0]); dogs.color(i, 1, c[1]);
    D.push({ hx, hz, x: hx, z: hz, h: R() * 6.28, ph: R() * 9, state: 'nap', t: 5 + R() * 30, tx: hx, tz: hz, amp: 0, lie: 1, wag: 0, s: 0.9 + R() * 0.2 });
  }

  /* ---------- birds */
  const crowN = quality < 0.8 ? 12 : 22;
  const crows = new RigCrowd(buildCrowGeo(), rigMaterials('crow', birdRig('0.2', '0., 0.22, 0.1'), ['#2a2a2a']), crowN, { shadow: false });
  scene.add(crows.mesh);
  const CB = [];
  const roofSpots = [];
  for (const [, x, z] of HOT.slice(0, 12)) {
    for (const b of world.buildingGrid.query(x, z, 70)) {
      if (!b.h || b.h < 4 || b.outside) continue;
      const k = Math.floor(R() * b.pts.length), p = b.pts[k], q = b.pts[(k + 1) % b.pts.length];
      const t = R(), px = p[0] + (q[0] - p[0]) * t, pz = p[1] + (q[1] - p[1]) * t;
      const ex = q[0] - p[0], ez = q[1] - p[1], el = Math.hypot(ex, ez) || 1;
      // perch on the parapet, facing outwards
      let ox = ez / el, oz = -ex / el;
      if (pointInPoly(px + ox * 0.5, pz + oz * 0.5, b.pts)) { ox = -ox; oz = -oz; }
      roofSpots.push([px - ox * 0.12, b.h + 0.9, pz - oz * 0.12, Math.atan2(ox, oz)]);
      if (roofSpots.length > 40) break;
    }
  }
  const groundSpots = [[-195, 335], [-210, 330], [-128, 214], [-140, 200], [-235, -25], [445, -190], [-150, -55], [-370, 245]];
  const lake = data.areas.find((a) => a.name === 'VIT Lake') || data.areas.find((a) => a.kind === 'water');
  const lakeC = lake ? lake.c : [36, 239];
  for (let i = 0; i < crowN; i++) {
    const r = R();
    const c = { ph: R() * 10, y: 0, x: 0, z: 0, h: R() * 6.28, mode: 'perch', amp: 0.5 + R() * 0.5, t: R() * 5 };
    if (i < 4) { c.mode = 'fly'; c.cx = i % 2 ? -74 : -202; c.cz = i % 2 ? 150 : 330; c.rad = 18 + R() * 25; c.alt = 14 + R() * 12; c.w = (0.18 + R() * 0.12) * (R() < 0.5 ? 1 : -1); c.a = R() * 6.28; }
    else if (r < 0.6 && roofSpots.length) { const s = roofSpots[Math.floor(R() * roofSpots.length)]; c.x = s[0]; c.y = s[1]; c.z = s[2]; c.h = s[3] + (R() - 0.5); c.amp = 0.25; }
    else { const g = groundSpots[i % groundSpots.length]; [c.x, c.z] = world.collide(g[0] + (R() - 0.5) * 6, g[1] + (R() - 0.5) * 6, 0.3); c.mode = 'ground'; }
    crows.color(i, 0, '#1c1c20'); crows.color(i, 1, '#55555c');
    CB.push(c);
  }
  const egretN = 5; // landmarks.js also puts a few egrets and ducks on the lake
  const egrets = new RigCrowd(buildEgretGeo(), rigMaterials('egret', birdRig('0.66', '0., 0.66, 0.12'), ['#1d1d1d', '#e8b923']), egretN, { shadow: false });
  scene.add(egrets.mesh);
  const EB = [];
  if (lake) {
    const pts = lake.pts;
    let per = 0; const segL = [];
    for (let k = 0; k < pts.length; k++) { const p = pts[k], q = pts[(k + 1) % pts.length]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); segL.push(l); per += l; }
    for (let i = 0; i < egretN; i++) {
      egrets.color(i, 0, '#f6f6f2');
      if (i === egretN - 1) { EB.push({ mode: 'fly', a: R() * 6.28, rad: 30, alt: 7, cx: lakeC[0], cz: lakeC[1], ph: 0, w: 0.12 }); continue; }
      let u = R() * per, k = 0;
      while (u > segL[k]) { u -= segL[k]; k = (k + 1) % pts.length; }
      const p = pts[k], q = pts[(k + 1) % pts.length], t = u / (segL[k] || 1);
      let x = p[0] + (q[0] - p[0]) * t, z = p[1] + (q[1] - p[1]) * t;
      const dx = lakeC[0] - x, dz = lakeC[1] - z, d = Math.hypot(dx, dz) || 1;
      x += (dx / d) * 0.9; z += (dz / d) * 0.9; // just into the shallows
      EB.push({ mode: 'wade', x, z, h: Math.atan2(dx, dz) + (R() - 0.5) * 2, ph: R() * 10, amp: 0.4 + R() * 0.5 });
    }
  }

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
  const placed = [];

  /* ---------- say hi / pet a dog (E) */
  let hiTarget = null;
  function nearestFriend() {
    const p = player.pos;
    let best = null, bd = 3.2;
    for (const st of S) { if (!st.on) continue; const d = Math.hypot(st.x - p.x, st.z - p.z); if (d < bd) { bd = d; best = st; } }
    for (const dg of D) { const d = Math.hypot(dg.x - p.x, dg.z - p.z); if (d < Math.min(bd, 2.6)) { bd = d; best = dg; } }
    return best;
  }
  // The prompt and E use the same target: the friend picked when the prompt was last drawn (ui refreshes it every
  // 10 frames). If a layer ahead of us in the chain claimed the prompt, our pick goes stale and E passes through.
  let hiFrame = -99;
  const prevPrompt = ui.promptOverride, prevInteract = ui.interactOverride;
  ui.promptOverride = () => {
    hiTarget = ui.state === 'play' && !ui.vitRiding ? nearestFriend() : null;
    hiFrame = frame;
    if (hiTarget) {
      if (hiTarget.reg) return `<kbd>E</kbd>Say hi to ${hiTarget.name} <span style="opacity:.6;font-family:var(--mono, monospace);font-size:.85em">${hiTarget.reg}</span>`;
      return '<kbd>E</kbd>Pet the campus dog';
    }
    return prevPrompt?.() ?? null;
  };
  ui.interactOverride = () => {
    if (ui.state === 'play' && !ui.vitRiding && hiTarget && frame - hiFrame <= 15) {
      const t = hiTarget, p = player.pos;
      if (t.reg) {
        t.talk = 5; t.h = Math.atan2(p.x - t.x, p.z - t.z);
        const line = HI[Math.floor(Math.random() * HI.length)];
        ui.toast(`${t.name} · ${t.reg}`, line);
      } else {
        t.state = 'greet'; t.t = 6; t.h = Math.atan2(p.x - t.x, p.z - t.z);
        ui.toast('Campus dog', ['Thump, thump. The tail approves.', 'It rolls over for a belly rub. Classic.', 'It sniffs your ID card and decides you\'re a fresher.', 'Certified good dog. Probably a senior.'][Math.floor(Math.random() * 4)]);
      }
      return true;
    }
    return prevInteract?.() || false;
  };

  /* ---------- per-frame */
  let frame = 0, recycleT = 0;
  function update(dt, f) {
    frame++;
    const h = f.hours ?? 12;
    if (lastH == null || Math.abs(((((h - lastH) % 24) + 36) % 24) - 12) > 1) { redistribute(h); lastH = h; }
    else if (frame % 120 === 0) { // drift with the clock: re-roll goals, toggle who is out
      PH = phaseOf(h); W = hotW();
      for (const st of S) if (st.kind === 'queue') st.on = QUEUE_ON(h);
      else if (st.kind === 'walk') {
        const on = st.rank < PH.act;
        if (on && !st.on) { st.on = true; spawn(st); } else if (!on && st.on) st.on = false;
      }
      lastH = h;
    }
    const p = player.pos;
    const play = ui.state === 'play';
    // a touch of self-light after dark keeps people readable in the low-poly night
    crowd.mats.uniforms.uGlow.value = f.night * 0.07;
    dogMats.uniforms.uGlow.value = f.night * 0.07;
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
          speed = st.v;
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
        st.ph += dt * (3.2 + speed * 1.6);
      } else {
        st.ph += dt * 1.2;
        if (st.talk > 0) st.talk -= dt;
      }
      if ((st.x - cam.x) ** 2 + (st.z - cam.z) ** 2 > DRAW2) continue;
      const slot = nVis++;
      if (slotOwner[slot] !== st.i) { slotOwner[slot] = st.i; applyLook(crowd, slot, st.look); }
      crowd.place(slot, st.x, 0, st.z, st.h);
      crowd.pose(slot, st.ph, st.kind === 'walk' ? st.amp : st.kind === 'sit' ? 0 : 0.05, st.pose);
    }
    crowd.mesh.count = nVis;
    crowd.commit();

    // dogs: nap in the shade, sometimes trot around, wag at people
    for (let i = 0; i < D.length; i++) {
      const dg = D[i];
      dg.t -= dt;
      const pd = Math.hypot(p.x - dg.x, p.z - dg.z);
      const wagT = pd < 4 && play ? 1 : 0;
      dg.wag += (wagT - dg.wag) * Math.min(1, dt * 2);
      let spd = 0;
      if (dg.state === 'nap') {
        dg.lie = Math.min(1, dg.lie + dt * 1.5);
        if (dg.t <= 0) { dg.state = R() < 0.75 ? 'trot' : 'stand'; dg.t = 4 + R() * 6; const a = R() * 6.28, r = 4 + R() * 18; [dg.tx, dg.tz] = world.collide(dg.hx + Math.cos(a) * r, dg.hz + Math.sin(a) * r, 0.5); }
      } else if (dg.state === 'trot') {
        dg.lie = Math.max(0, dg.lie - dt * 2);
        const dx = dg.tx - dg.x, dz = dg.tz - dg.z, d = Math.hypot(dx, dz);
        if (d < 0.4 || dg.t <= 0) {
          if (Math.hypot(dg.hx - dg.x, dg.hz - dg.z) > 3 && R() < 0.6) { dg.tx = dg.hx; dg.tz = dg.hz; dg.t = 15; }
          else { dg.state = 'nap'; dg.t = 20 + R() * 50; }
        } else if (dg.lie < 0.05) {
          spd = 1.7;
          const th = Math.atan2(dx, dz); let dh = th - dg.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
          dg.h += dh * Math.min(1, dt * 4);
          const [cx, cz] = world.collide(dg.x + Math.sin(dg.h) * spd * dt, dg.z + Math.cos(dg.h) * spd * dt, 0.35);
          dg.x = cx; dg.z = cz;
        }
      } else { // stand / greet
        dg.lie = Math.max(0, dg.lie - dt * 2);
        if (dg.state === 'greet' && pd < 6) { const th = Math.atan2(p.x - dg.x, p.z - dg.z); let dh = th - dg.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh)); dg.h += dh * Math.min(1, dt * 3); }
        if (dg.t <= 0) { dg.state = 'nap'; dg.t = 20 + R() * 40; }
      }
      dg.amp += ((spd > 0 ? 1 : 0) - dg.amp) * Math.min(1, dt * 5);
      dg.ph += dt * (spd > 0 ? 9 : 1.5 + dg.wag * 4);
      dogs.place(i, dg.x, 0, dg.z, dg.h, dg.s);
      dogs.pose(i, dg.ph, dg.amp, dg.lie, Math.max(dg.wag, dg.state === 'greet' ? 1 : 0));
    }
    dogs.commit();

    // birds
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
    for (let i = 0; i < EB.length; i++) {
      const e = EB[i];
      if (e.mode === 'fly') {
        e.a += e.w * dt; e.ph += dt * 5;
        egrets.place(i, e.cx + Math.cos(e.a) * e.rad, e.alt, e.cz + Math.sin(e.a) * e.rad * 0.6, Math.atan2(-Math.sin(e.a), Math.cos(e.a) * 0.6));
        egrets.pose(i, e.ph, 0, 1);
      } else {
        e.ph += dt * 1.1;
        egrets.place(i, e.x, -0.05, e.z, e.h);
        egrets.pose(i, e.ph, e.amp, 0);
      }
    }
    egrets.commit();

    // interaction target + tags
    camera.updateMatrixWorld();
    updateTags(play);
  }

  for (const m of [crowd.mesh, dogs.mesh, crows.mesh, egrets.mesh]) m.userData.layer = 'life';
  const api = { update, students: S, crowd, dogs: D };
  window.__vitLife = api; // debugging / screenshots
  return api;
}
