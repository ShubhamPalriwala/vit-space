// Traffic: VIT campus shuttles (white-and-blue minibuses, fixed fare ₹20 by UPI QR or cash, usually packed) running
// between the men's hostels and the academic blocks on the stops from the official campus map (hop on with E and ride
// the footboard), VIT buses at the Katpadi Road bus stand, the auto stand outside the Main Gate, and Katpadi-Road
// traffic — cars, yellow-black autos and two-wheelers — all on Tamil Nadu "TN 23" (Vellore RTO) number plates.
//
// Every vehicle type is one GPU-rigged InstancedMesh (see life.js), so the whole layer is a handful of draw calls.
import * as THREE from 'three';
import { rigPart, rigMerge, rigMaterials, RigCrowd, makeStudentCrowd, applyLook } from './life.js';
import { rng, hashStr, closestOnSeg } from './geo.js';
import { randomLook } from './avatar.js';

const NO_RIG = 'void rigApply(inout vec3 p, inout vec3 n) {}';
// fixed colour slots 5.. : seat, tyre, chassis, glass, dark trim, chrome, skin, headlamp (12), tail lamp (13)
const FIXED = ['#2d3b34', '#161616', '#55595e', '#26323b', '#1e1e20', '#b9bcbf', '#8d5a3b', '#fff3cf', '#ff2a1a'];
const SEAT = 5, TYRE = 6, CHASSIS = 7, GLASS = 8, DARK = 9, CHROME = 10, SKIN = 11, HEAD = 12, TAIL = 13;
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d);
const wheel = (r, w) => new THREE.CylinderGeometry(r, r, w, 10).rotateZ(Math.PI / 2);

/* ------------------------------------------------------------------ models (all face +z) */
// VIT campus shuttle: a white-and-blue minibus with open side windows (packed, as students describe it), the door on
// the kerb (+x, India keeps left) side up front and the driver on the right. ~7.2 m × 2.2 m × 2.75 m.
const SH_L = 3.6, SH_W = 1.1, SH_FLOOR = 0.75;
function shuttleGeo() {
  const P = [], p = (g, slot, at, rot) => P.push(rigPart(g, slot, 0, 0, { at, rot }));
  const D0 = 2.0, D1 = 2.95; // door opening (z) on the +x side
  p(box(2.2, 0.32, 7.1), 1, [0, 0.6, 0]); // blue skirt / chassis
  p(box(2.1, 0.06, 7.0), DARK, [0, SH_FLOOR - 0.02, 0]); // floor
  for (const x of [-0.98, 0.98]) for (const z of [2.35, -2.35]) p(wheel(0.4, 0.26), TYRE, [x, 0.4, z]);
  // lower side panels (window sill at 1.5 m), the +x side split around the door
  p(box(0.06, 0.76, 7.1), 0, [-1.07, 1.12, 0]);
  p(box(0.06, 0.76, SH_L + D0), 0, [1.07, 1.12, (D0 - SH_L) / 2]);
  p(box(0.06, 0.76, SH_L - D1), 0, [1.07, 1.12, (D1 + SH_L) / 2]);
  p(box(0.07, 0.1, 7.12), 1, [-1.075, 1.55, 0]); // belt stripe
  p(box(0.07, 0.1, SH_L + D0), 1, [1.075, 1.55, (D0 - SH_L) / 2]);
  p(box(0.07, 0.1, SH_L - D1), 1, [1.075, 1.55, (D1 + SH_L) / 2]);
  // pillars between the open windows
  for (const z of [3.45, 2.2, 1.0, -0.2, -1.4, -2.6, -3.45]) p(box(0.07, 0.86, 0.12), 0, [-1.07, 2.03, z]);
  for (const z of [3.45, D1, D0, 1.0, -0.2, -1.4, -2.6, -3.45]) p(box(0.07, 0.86, 0.12), 0, [1.07, 2.03, z]);
  for (const x of [-1.08, 1.08]) p(box(0.03, 0.03, 6.9), CHROME, [x, 1.85, 0]); // window bar
  p(box(0.035, 1.6, 0.035), CHROME, [1.0, 1.55, D0 + 0.08]); // door grab pole
  // roof band + roof
  p(box(2.22, 0.34, 7.16), 0, [0, 2.58, 0]);
  p(box(2.24, 0.07, 7.18), 1, [0, 2.44, 0]);
  p(box(2.0, 0.08, 6.6), 0, [0, 2.78, -0.1]);
  // front: lower panel, windscreen, bumper; rear: panel, window, bumper
  p(box(2.2, 0.95, 0.08), 0, [0, 0.93, 3.56]);
  p(box(2.1, 0.92, 0.05), GLASS, [0, 1.9, 3.53], [-0.06, 0, 0]);
  p(box(2.24, 0.2, 0.12), DARK, [0, 0.5, 3.62]);
  p(box(2.2, 2.0, 0.08), 0, [0, 1.6, -3.56]);
  p(box(1.7, 0.55, 0.03), GLASS, [0, 2.0, -3.61]);
  p(box(2.24, 0.2, 0.12), DARK, [0, 0.5, -3.62]);
  p(box(0.36, 0.06, 0.9), DARK, [1.0, 0.42, (D0 + D1) / 2]); // footboard
  // seats (one each side per row), dashboard and steering wheel
  for (const z of SH_ROWS) for (const x of [-0.62, 0.62]) { p(box(0.52, 0.1, 0.44), SEAT, [x, 1.15, z]); p(box(0.52, 0.5, 0.06), SEAT, [x, 1.45, z - 0.24]); }
  p(box(0.52, 0.1, 0.44), SEAT, [-0.55, 1.15, 2.75]);
  p(box(2.0, 0.3, 0.4), DARK, [0, 1.3, 3.3]);
  p(new THREE.TorusGeometry(0.17, 0.025, 4, 12), DARK, [-0.55, 1.55, 3.05], [-1.1, 0, 0]);
  for (const x of [-0.3, 0.3]) p(box(0.04, 0.04, 5.6), CHROME, [x, 2.36, -0.3]); // grab rails
  for (const x of [-0.75, 0.75]) { p(box(0.3, 0.14, 0.04), HEAD, [x, 0.95, 3.61]); p(box(0.18, 0.26, 0.04), TAIL, [x * 1.2, 1.0, -3.61]); }
  return rigMerge(P);
}
const SH_ROWS = [1.35, 0.55, -0.25, -1.05, -1.85, -2.65];
function busGeo() {
  const P = [], p = (g, slot, at) => P.push(rigPart(g, slot, 0, 0, { at }));
  p(box(2.5, 1.15, 10.6), 0, [0, 1.0, 0]);
  p(box(2.52, 0.24, 10.62), 1, [0, 1.66, 0]);
  p(box(2.53, 0.8, 9.9), GLASS, [0, 2.18, 0]);
  for (const z of [-5.12, 5.12]) p(box(2.5, 0.8, 0.36), 0, [0, 2.18, z]);
  for (const z of [-2.6, 0, 2.6]) p(box(2.55, 0.8, 0.12), 0, [0, 2.18, z]);
  p(box(2.3, 0.95, 0.05), GLASS, [0, 2.05, 5.31]);
  p(box(2.5, 0.36, 10.6), 0, [0, 2.76, 0]);
  for (const x of [-1.24, 1.24]) p(box(0.06, 0.1, 10.62), 1, [x, 2.9, 0]);
  for (const x of [-1.1, 1.1]) for (const z of [-3.7, 3.4]) p(wheel(0.5, 0.32), TYRE, [x, 0.5, z]);
  for (const z of [-5.33, 5.33]) p(box(2.54, 0.26, 0.1), DARK, [0, 0.52, z]);
  for (const x of [-0.85, 0.85]) { p(box(0.34, 0.16, 0.04), HEAD, [x, 0.85, 5.32]); p(box(0.2, 0.3, 0.04), TAIL, [x * 1.2, 1.0, -5.32]); }
  return rigMerge(P);
}
function carGeo() {
  const P = [], p = (g, slot, at) => P.push(rigPart(g, slot, 0, 0, { at }));
  p(box(1.7, 0.62, 4.0), 0, [0, 0.62, 0]);
  p(box(1.52, 0.34, 2.14), GLASS, [0, 1.11, -0.25]);
  p(box(1.46, 0.12, 1.95), 0, [0, 1.33, -0.25]);
  for (const x of [-0.78, 0.78]) for (const z of [-1.3, 1.3]) p(wheel(0.31, 0.22), TYRE, [x, 0.31, z]);
  for (const z of [-2.02, 2.02]) p(box(1.72, 0.16, 0.1), DARK, [0, 0.4, z]);
  for (const x of [-0.6, 0.6]) { p(box(0.3, 0.12, 0.04), HEAD, [x, 0.76, 2.01]); p(box(0.26, 0.12, 0.04), TAIL, [x * 1.05, 0.78, -2.01]); }
  return rigMerge(P);
}
function autoGeo() {
  // Bajaj-style autorickshaw: yellow body, black canvas hood (slot 1 body, 2 hood, 0 driver's shirt)
  const P = [], p = (g, slot, at, rot) => P.push(rigPart(g, slot, 0, 0, { at, rot }));
  p(box(1.26, 0.42, 1.75), 1, [0, 0.55, -0.35]);
  p(box(1.28, 0.1, 1.77), 2, [0, 0.36, -0.35]);
  p(box(0.78, 0.8, 0.5), 1, [0, 0.78, 0.82]);
  p(box(0.46, 0.32, 0.3), 1, [0, 0.38, 1.1]);
  p(box(1.1, 0.58, 0.04), GLASS, [0, 1.38, 0.72], [-0.12, 0, 0]);
  p(box(1.34, 0.08, 2.0), 2, [0, 1.76, -0.28]);
  p(box(1.3, 0.95, 0.06), 2, [0, 1.27, -1.22]);
  for (const x of [-0.645, 0.645]) { p(box(0.04, 0.42, 1.45), 2, [x, 1.53, -0.48]); p(box(0.04, 1.0, 0.04), DARK, [x, 1.26, 0.72]); }
  p(box(1.1, 0.14, 0.5), SEAT, [0, 0.85, -0.8]);
  p(box(1.1, 0.4, 0.07), SEAT, [0, 1.1, -1.1]);
  p(wheel(0.22, 0.12), TYRE, [0, 0.22, 1.12]);
  for (const x of [-0.58, 0.58]) p(wheel(0.22, 0.14), TYRE, [x, 0.22, -0.75]);
  // driver
  p(new THREE.CapsuleGeometry(0.17, 0.3, 2, 7), 0, [0, 1.12, 0.22]);
  p(new THREE.SphereGeometry(0.11, 8, 6), SKIN, [0, 1.56, 0.25]);
  p(new THREE.SphereGeometry(0.115, 8, 4, 0, Math.PI * 2, 0, Math.PI * 0.5), DARK, [0, 1.58, 0.24]);
  p(box(0.6, 0.04, 0.04), DARK, [0, 1.12, 0.62]);
  p(box(0.16, 0.12, 0.05), HEAD, [0, 1.0, 1.08]);
  for (const x of [-0.52, 0.52]) p(box(0.1, 0.1, 0.04), TAIL, [x, 0.6, -1.24]);
  return rigMerge(P);
}
function bikeGeo() {
  // scooter/motorbike with rider: slot 0 shirt, 1 bike, 2 helmet, 3 pants
  const P = [], p = (g, slot, at, rot) => P.push(rigPart(g, slot, 0, 0, { at, rot }));
  p(box(0.36, 0.42, 1.15), 1, [0, 0.55, -0.08]);
  p(box(0.4, 0.68, 0.14), 1, [0, 0.76, 0.52]);
  p(box(0.3, 0.1, 0.62), DARK, [0, 0.82, -0.18]);
  p(box(0.62, 0.05, 0.05), DARK, [0, 1.12, 0.56]);
  for (const z of [-0.6, 0.62]) p(wheel(0.24, 0.1), TYRE, [0, 0.24, z]);
  p(box(0.14, 0.1, 0.05), HEAD, [0, 1.02, 0.62]);
  p(box(0.12, 0.06, 0.04), TAIL, [0, 0.78, -0.67]);
  // rider
  p(new THREE.CapsuleGeometry(0.17, 0.34, 2, 7), 0, [0, 1.32, -0.16], [0.18, 0, 0]);
  p(new THREE.SphereGeometry(0.11, 8, 6), SKIN, [0, 1.75, -0.1]);
  p(new THREE.SphereGeometry(0.135, 8, 6, 0, Math.PI * 2, 0, Math.PI * 0.62), 2, [0, 1.77, -0.11]);
  for (const s of [-1, 1]) {
    p(new THREE.CapsuleGeometry(0.07, 0.36, 2, 5), 3, [s * 0.13, 0.96, 0.02], [-1.35, 0, 0]);
    p(new THREE.CapsuleGeometry(0.06, 0.34, 2, 5), 3, [s * 0.15, 0.66, 0.24], [0.15, 0, 0]);
    p(new THREE.CapsuleGeometry(0.05, 0.42, 2, 5), 0, [s * 0.22, 1.33, 0.2], [-1.05, 0, s * 0.1]);
  }
  return rigMerge(P);
}

/* ------------------------------------------------------------------ texture atlases */
function decalAtlas() {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
  const x = c.getContext('2d');
  const F = '"DM Sans", system-ui, sans-serif';
  x.textAlign = 'center'; x.textBaseline = 'middle';
  // A (0,0)-(512,256): shuttle roof
  x.fillStyle = '#f7f7f4'; x.fillRect(0, 0, 512, 256);
  x.strokeStyle = '#1f4aa8'; x.lineWidth = 14; x.strokeRect(10, 10, 492, 236);
  x.fillStyle = '#1f4aa8'; x.font = `800 120px ${F}`; x.fillText('VIT', 256, 108);
  x.font = `800 46px ${F}`; x.fillText('CAMPUS SHUTTLE', 256, 196);
  // C (512,0)-(1024,80): amber LED destination board
  x.fillStyle = '#121212'; x.fillRect(512, 0, 512, 80);
  x.fillStyle = '#ffb21e'; x.font = `700 54px "JetBrains Mono", ui-monospace, monospace`; x.fillText('VIT SHUTTLE', 768, 42);
  // E (512,80)-(1024,176): VIT bus destination board
  x.fillStyle = '#111'; x.fillRect(512, 80, 512, 96);
  x.fillStyle = '#ffb21e'; x.font = `700 58px ${F}`; x.fillText('VIT  CAMPUS', 768, 130);
  // Q (512,176)-(592,256): the UPI QR sticker by the door (a pattern, not a real code)
  x.fillStyle = '#fff'; x.fillRect(512, 176, 80, 80);
  const qr = rng(77);
  x.fillStyle = '#111';
  for (let i = 0; i < 13; i++) for (let j = 0; j < 11; j++) if (qr() < 0.5) x.fillRect(518 + i * 5, 181 + j * 5, 5, 5);
  for (const [a, b] of [[518, 181], [568, 181], [518, 221]]) { x.fillRect(a, b, 18, 18); x.fillStyle = '#fff'; x.fillRect(a + 3, b + 3, 12, 12); x.fillStyle = '#111'; x.fillRect(a + 6, b + 6, 6, 6); }
  x.fillStyle = '#1f4aa8'; x.font = `800 13px ${F}`; x.fillText('UPI · ₹20', 552, 247);
  // B (0,256)-(1024,320): shuttle side band
  x.fillStyle = '#1f4aa8'; x.fillRect(0, 256, 1024, 64);
  x.fillStyle = '#fff'; x.font = `800 40px ${F}`; x.fillText('VIT', 70, 290); x.fillText('VIT', 954, 290);
  x.font = `700 25px ${F}`; x.fillText('CAMPUS SHUTTLE  ·  ₹20 ANY STOP  ·  UPI / CASH', 512, 291);
  // D (0,320)-(1024,448): bus side livery
  x.fillStyle = '#ffffff'; x.fillRect(0, 320, 1024, 128);
  x.fillStyle = '#1f4aa8'; x.font = `800 96px ${F}`; x.textAlign = 'left'; x.fillText('VIT', 20, 388);
  x.font = `700 40px ${F}`; x.fillText('Vellore Institute of Technology', 225, 390);
  // F (0,448)-(1024,512): bus back
  x.fillStyle = '#1f4aa8'; x.fillRect(0, 448, 1024, 64);
  x.fillStyle = '#fff'; x.font = `800 48px ${F}`; x.textAlign = 'center'; x.fillText('VIT  ·  VELLORE', 512, 482);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
// quad facing +z (or as rotated) with UVs into an atlas rectangle given in pixels (canvas y down)
function decalQuad(w, h, [u0, v0, u1, v1], at, rotY = 0, rotX = 0) {
  const g = new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) ? u1 : u0) / 1024, 1 - (uv.getY(i) ? v0 : v1) / 512);
  if (rotX) g.rotateX(rotX);
  if (rotY) g.rotateY(rotY);
  g.translate(at[0], at[1], at[2]);
  return g;
}
const PLATE_COLS = 4, PLATE_ROWS = 16;
function plateAtlas(list) {
  const c = document.createElement('canvas'); c.width = 1024; c.height = 1024;
  const x = c.getContext('2d');
  list.forEach((p, i) => {
    const cx = (i % PLATE_COLS) * 256, cy = Math.floor(i / PLATE_COLS) * 64;
    x.fillStyle = p.yellow ? '#f6cd2a' : '#fbfbf6'; x.fillRect(cx + 2, cy + 2, 252, 60);
    x.strokeStyle = '#111'; x.lineWidth = 4; x.strokeRect(cx + 5, cy + 5, 246, 54);
    x.fillStyle = '#111'; x.font = '700 38px "JetBrains Mono", "DM Mono", ui-monospace, monospace'; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(p.text, cx + 128, cy + 34, 232);
  });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ';
function tnPlate(r) {
  const two = r() < 0.85;
  const s = LETTERS[Math.floor(r() * LETTERS.length)] + (two ? LETTERS[Math.floor(r() * LETTERS.length)] : '');
  return `TN 23 ${s} ${1 + Math.floor(r() * 9998)}`.replace(/ (\d{1,3})$/, (m, d) => ' ' + d.padStart(4, '0'));
}

/* ------------------------------------------------------------------ path helpers */
function chaikin(pts, it = 2) {
  for (let k = 0; k < it; k++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}
function resample(pts, step) {
  const out = [pts[0]];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = step - carry;
    while (t <= L) { out.push([a[0] + ((b[0] - a[0]) * t) / L, a[1] + ((b[1] - a[1]) * t) / L]); t += step; }
    carry = L - (t - step);
  }
  const last = pts[pts.length - 1];
  if (Math.hypot(last[0] - out[out.length - 1][0], last[1] - out[out.length - 1][1]) > step * 0.3) out.push(last);
  return out;
}
// offset each point to the left of the direction of travel (India keeps left)
function offsetLeft(pts, off) {
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1;
    return [p[0] + (dz / L) * off, p[1] - (dx / L) * off];
  });
}
class Path {
  constructor(pts, closed = false) {
    this.p = pts; this.closed = closed;
    this.s = [0];
    for (let i = 1; i < pts.length; i++) this.s.push(this.s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    this.L = this.s[this.s.length - 1] + (closed ? Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) : 0);
    if (closed) { this.p = [...pts, pts[0]]; this.s.push(this.L); }
  }
  at(s, out) {
    const L = this.L;
    s = this.closed ? ((s % L) + L) % L : Math.min(L, Math.max(0, s));
    const S = this.s;
    let lo = 0, hi = S.length - 2;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m] <= s) lo = m; else hi = m - 1; }
    const i = lo;
    const t = (s - S[i]) / (S[i + 1] - S[i] || 1), a = this.p[i], b = this.p[i + 1];
    out[0] = a[0] + (b[0] - a[0]) * t; out[1] = a[1] + (b[1] - a[1]) * t;
    return out;
  }
  nearest(x, z) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < this.p.length; i += 2) { const d = (this.p[i][0] - x) ** 2 + (this.p[i][1] - z) ** 2; if (d < bd) { bd = d; bi = i; } }
    return [this.s[bi], Math.sqrt(bd)];
  }
}

/* ------------------------------------------------------------------ shuttle stops & routes */
// Campus shuttle stops as marked on the Office of Students' Welfare campus map (vit.ac.in/files/Campus-Map.jpg),
// mapped into world metres. Fixed fare ₹20 (UPI QR or cash). details.js can import this list for its stop signs.
export const SHUTTLE_STOPS = {
  gate: ['Main Gate', -456, 365],
  foodys: ['Foodys · LH A Block', -179, 344],
  woodys: ['Woodys Parking', -241, 213],
  tt: ['TT · LH C Block', -63, 74],
  sjt: ['SJT · LH Office', 307, 14],
  prp: ['PRP', 659, -55],
  mgb: ['MGB · Madras Café', 819, -99],
  chill: ['Chillout Plaza', 418, -176],
  qp: ['MH Q · P Block', 442, -285],
  enzo: ['MH Office · Enzo', -109, -62],
  hblock: ['MH H Block', -346, -12],
};
const ST = SHUTTLE_STOPS;
export const SHUTTLE_ROUTES = [
  { name: 'MH H Block ⇄ Main Gate', cars: 3, stops: [ST.hblock, ST.enzo, ST.woodys, ST.foodys, ST.gate] },
  { name: 'Main Gate ⇄ TT ⇄ SJT ⇄ PRP', cars: 3, stops: [ST.gate, ST.foodys, ST.tt, ST.sjt, ST.prp] },
  { name: 'Chillout Plaza ⇄ PRP ⇄ MGB', cars: 2, stops: [ST.qp, ST.chill, ST.prp, ST.mgb] },
];
export const SHUTTLE_FARE = 20;
// [x, z, heading offset, pose (0 stand, 2 seated), y]: driver, the conductor ("shuttle anna"), 12 seats, 4 standing
const SEATS = [[-0.55, 2.75, 0, 2], [0.5, 1.72, Math.PI / 2, 0]];
for (const z of SH_ROWS) for (const x of [-0.62, 0.62]) SEATS.push([x, z, 0, 2]);
for (const [z, a] of [[1.0, 1], [0.1, -1], [-0.8, 1], [-1.7, -1]]) SEATS.push([0.02, z, (a * Math.PI) / 2, 0]);
const DOOR = [1.0, 2.47]; // where you stand when you ride: on the footboard, holding the pole
const PAX_Y = [SH_FLOOR, 0, SH_FLOOR - 0.02];

export default async function vehicles(ctx) {
  const { scene, world, data, camera, ui, player } = ctx;
  const quality = Math.min(1, Math.max(0.3, +ctx.quality || 1));
  const R = rng(4523);
  const VT = { residential: 1, unclassified: 1, service: 1.6 };
  const tmp = [0, 0], tmp2 = [0, 0];

  /* ---------- campus drive graph + Dijkstra */
  const nx = [], nz = [], adj = [], key = new Map();
  const nodeId = (x, z) => { const k = Math.round(x) + ',' + Math.round(z); let i = key.get(k); if (i == null) { i = nx.length; nx.push(x); nz.push(z); adj.push([]); key.set(k, i); } return i; };
  for (const rd of data.roads) {
    const c = VT[rd.type]; if (!c) continue;
    let prev = null;
    for (const q of rd.pts) { const i = nodeId(q[0], q[1]); if (prev != null && prev !== i) { const L = Math.hypot(nx[i] - nx[prev], nz[i] - nz[prev]) * c; adj[prev].push([i, L]); adj[i].push([prev, L]); } prev = i; }
  }
  const nearNode = (x, z) => { let b = 0, bd = Infinity; for (let i = 0; i < nx.length; i++) { if (!adj[i].length) continue; const d = (nx[i] - x) ** 2 + (nz[i] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  function dijkstra(a, b) {
    const n = nx.length, D = new Float64Array(n).fill(Infinity), P = new Int32Array(n).fill(-1), done = new Uint8Array(n);
    D[a] = 0;
    for (;;) {
      let u = -1, bd = Infinity;
      for (let i = 0; i < n; i++) if (!done[i] && D[i] < bd) { bd = D[i]; u = i; }
      if (u < 0 || u === b) break;
      done[u] = 1;
      for (const [v, w] of adj[u]) if (D[u] + w < D[v]) { D[v] = D[u] + w; P[v] = u; }
    }
    const path = []; for (let u = b; u >= 0; u = P[u]) path.push(u);
    return path.reverse();
  }
  const LANE = 1.45;
  function uturn(c, a, b, dir) {
    const out = [];
    const ta = Math.atan2(a[1] - c[1], a[0] - c[0]), tm = Math.atan2(dir[1], dir[0]);
    const sgn = Math.sign(Math.atan2(Math.sin(tm - ta), Math.cos(tm - ta))) || 1;
    for (let k = 1; k < 8; k++) { const t = ta + (sgn * Math.PI * k) / 8; out.push([c[0] + Math.cos(t) * LANE, c[1] + Math.sin(t) * LANE]); }
    return out;
  }
  const routes = SHUTTLE_ROUTES.map((def) => {
    const ids = def.stops.map(([, x, z]) => nearNode(x, z));
    let nodes = [];
    for (let i = 0; i < ids.length - 1; i++) { const seg = dijkstra(ids[i], ids[i + 1]); nodes = nodes.concat(nodes.length ? seg.slice(1) : seg); }
    const raw = nodes.map((n) => [nx[n], nz[n]]);
    if (raw.length < 2) return null;
    const mid = resample(chaikin(resample(raw, 4), 2), 1);
    if (mid.length < 4) return null;
    const fwd = offsetLeft(mid, LANE), back = offsetLeft(mid.slice().reverse(), LANE);
    const e = mid.length - 1;
    const dEnd = [mid[e][0] - mid[e - 1][0], mid[e][1] - mid[e - 1][1]], dStart = [mid[0][0] - mid[1][0], mid[0][1] - mid[1][1]];
    const loop = [...fwd, ...uturn(mid[e], fwd[e], back[0], dEnd), ...back, ...uturn(mid[0], back[e], fwd[0], dStart)];
    const path = new Path(loop, true);
    // stops on both carriageways
    const stops = [];
    const half = fwd.length;
    def.stops.forEach(([name, x, z], k) => {
      const nn = ids[k];
      for (const [i0, i1] of [[0, half], [half, loop.length]]) {
        let bi = i0, bd = Infinity;
        for (let i = i0; i < i1; i++) { const d = (loop[i][0] - nx[nn]) ** 2 + (loop[i][1] - nz[nn]) ** 2; if (d < bd) { bd = d; bi = i; } }
        const s = path.s[bi];
        if (!stops.some((q) => Math.abs(q.s - s) < 25)) { const at = path.at(s, [0, 0]); stops.push({ name, s, x: at[0], z: at[1] }); }
      }
    });
    stops.sort((a, b) => a.s - b.s);
    return { def, path, stops };
  }).filter(Boolean);

  /* ---------- shuttles */
  const nCars = routes.reduce((n, r) => n + r.def.cars, 0);
  const bcMats = rigMaterials('shuttle', NO_RIG, FIXED, { rough: 0.5 });
  const bc = new RigCrowd(shuttleGeo(), bcMats, nCars);
  for (let i = 0; i < nCars; i++) { bc.color(i, 0, '#f4f5f1'); bc.color(i, 1, '#1f4aa8'); }
  scene.add(bc.mesh);
  const atlas = decalAtlas();
  const decalMat = new THREE.MeshStandardMaterial({ map: atlas, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2 });
  const bcDecalGeo = mergeSimple([
    decalQuad(4.2, 1.9, [0, 0, 512, 256], [0, 2.825, -0.1], Math.PI / 2, -Math.PI / 2),
    decalQuad(1.9, 0.27, [512, 0, 1024, 80], [0, 2.6, 3.585]),
    decalQuad(1.9, 0.27, [512, 0, 1024, 80], [0, 2.6, -3.585], Math.PI),
    decalQuad(6.4, 0.4, [0, 256, 1024, 320], [-1.105, 1.12, 0], -Math.PI / 2),
    decalQuad(4.9, 0.38, [0, 256, 1024, 320], [1.105, 1.12, -0.95], Math.PI / 2),
    decalQuad(0.34, 0.34, [512, 176, 592, 256], [1.105, 1.22, 1.72], Math.PI / 2),
  ]);
  const bcDecal = new THREE.InstancedMesh(bcDecalGeo, decalMat, nCars);
  bcDecal.frustumCulled = false; bcDecal.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(bcDecal);
  const cars = [];
  for (const rt of routes) for (let k = 0; k < rt.def.cars; k++) {
    const s = (rt.path.L * k) / rt.def.cars + R() * 20;
    const car = { i: cars.length, rt, s, v: 0, dwell: 0, next: 0, x: 0, z: 0, h: 0, occ: 0 };
    car.next = rt.stops.findIndex((q) => q.s > s); if (car.next < 0) car.next = 0;
    cars.push(car);
  }
  const routeCars = routes.map((rt) => cars.filter((c) => c.rt === rt)); // re-sorted in place each frame
  // Passengers, drivers, conductors and the auto-stand drivers are ordinary instanced students. Only shuttles near
  // the camera get people: identities are packed into the first instance slots each frame and mesh.count trims the rest.
  const N_SEAT = nCars * SEATS.length, AUTO_N = 5, AUTO_MEN = 4;
  const nPax = N_SEAT + AUTO_MEN;
  const pax = makeStudentCrowd(nPax, 'student');
  scene.add(pax.mesh);
  const paxLook = [];
  for (let i = 0; i < N_SEAT; i++) {
    const r = rng(hashStr('pax' + i)), k = i % SEATS.length;
    const look = randomLook(r, k < 2 ? false : undefined);
    if (k === 0) { look.shirt = '#dcd6c4'; look.pants = '#3b3b3b'; look.bag = null; look.specs = false; } // driver
    if (k === 1) { look.shirt = '#8fb3d9'; look.pants = '#26324a'; look.bag = '#6b4a2b'; } // shuttle anna, cash bag
    paxLook.push(look);
  }
  const slotOwner = new Int32Array(nPax).fill(-1);
  let nPaxVis = 0;
  const paxPut = (id, x, y, z, h, ph, amp, pose) => {
    const slot = nPaxVis++;
    if (slotOwner[slot] !== id) { slotOwner[slot] = id; applyLook(pax, slot, paxLook[id]); }
    pax.place(slot, x, y, z, h); pax.pose(slot, ph, amp, pose);
  };
  // "usually packed": near-full in the morning and evening rush, busy all day, nearly empty at night
  const fillSeats = (car, h) => {
    const rush = (h > 7.4 && h < 9.6) || (h > 16.4 && h < 19.6);
    const busy = h > 7 && h < 21.5 ? (rush ? 0.8 + R() * 0.2 : 0.45 + R() * 0.4) : 0.06;
    car.occ = 3; for (let k = 2; k < SEATS.length; k++) if (R() < (SEATS[k][3] === 0 ? busy * busy : busy)) car.occ |= 1 << k;
  };

  /* ---------- buses at the VIT bus stop on Katpadi Road */
  const busMats = rigMaterials('bus', NO_RIG, FIXED, { rough: 0.5 });
  const busPose = [];
  const stopPoi = data.pois.find((p) => p.kind === 'bus_stop') || { x: -428, z: 416 };
  {
    let best = null, bd = Infinity;
    for (const rd of world.roadGrid.query(stopPoi.x, stopPoi.z, 60)) {
      if (rd.type !== 'primary' && rd.type !== 'secondary') continue;
      for (let i = 1; i < rd.pts.length; i++) {
        const a = rd.pts[i - 1], q = rd.pts[i], c = closestOnSeg(stopPoi.x, stopPoi.z, a[0], a[1], q[0], q[1]);
        if (c[3] < bd) { bd = c[3]; const L = Math.hypot(q[0] - a[0], q[1] - a[1]); best = { c, w: rd.w, dx: (q[0] - a[0]) / L, dz: (q[1] - a[1]) / L }; }
      }
    }
    if (best) {
      let nxx = -best.dz, nzz = best.dx;
      if ((stopPoi.x - best.c[0]) * nxx + (stopPoi.z - best.c[1]) * nzz < 0) { nxx = -nxx; nzz = -nzz; }
      // India keeps left, so a bus pulled over on this kerb has the kerb on its left: left(f) = (fz, -fx) = n
      const fx = -nzz, fz = nxx;
      const off = best.w / 2 - 1.4;
      for (const back of [0, -14.5]) busPose.push([best.c[0] + nxx * off - fx * back, best.c[1] + nzz * off - fz * back, Math.atan2(fx, fz)]);
    }
  }
  const bus = new RigCrowd(busGeo(), busMats, Math.max(1, busPose.length));
  for (let i = 0; i < busPose.length; i++) {
    bus.color(i, 0, '#f6f6f3'); bus.color(i, 1, '#1f4aa8');
    const [x, z, h] = busPose[i]; bus.place(i, x, 0, z, h);
    for (const t of [-4, 0, 4]) world.addCircleCollider(x + Math.sin(h) * t, z + Math.cos(h) * t, 1.4);
  }
  bus.commit(); scene.add(bus.mesh);
  const busDecalGeo = mergeSimple([
    decalQuad(5.8, 0.72, [0, 320, 1024, 448], [1.266, 1.0, 0.3], Math.PI / 2),
    decalQuad(5.8, 0.72, [0, 320, 1024, 448], [-1.266, 1.0, -0.3], -Math.PI / 2),
    decalQuad(1.9, 0.42, [512, 128, 1024, 256], [0, 2.73, 5.32]),
    decalQuad(2.2, 0.16, [0, 448, 1024, 512], [0, 2.76, -5.31], Math.PI),
  ]);
  const busDecal = new THREE.InstancedMesh(busDecalGeo, decalMat, Math.max(1, busPose.length));
  busDecal.instanceMatrix.array.set(bus.M.subarray(0, busDecal.instanceMatrix.array.length));
  busDecal.frustumCulled = false; scene.add(busDecal);

  /* ---------- Katpadi Road & town traffic */
  const outside = [...data.context.roads, ...data.roads].filter((r) => (r.type === 'primary' || r.type === 'tertiary') && r.pts.length > 1);
  function chain(start) {
    const used = new Set([start]);
    let pts = start.pts.slice();
    const unit = (a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };
    for (let guard = 0; guard < 12; guard++) { // forward
      const e = pts.at(-1), d = unit(pts.at(-2), e);
      let best = null, bd = 55;
      for (const r of outside) {
        if (used.has(r) || (r.name && start.name && r.name !== start.name)) continue;
        const dd = Math.hypot(r.pts[0][0] - e[0], r.pts[0][1] - e[1]), rd = unit(r.pts[0], r.pts[1]);
        if (dd < bd && d[0] * rd[0] + d[1] * rd[1] > 0.3) { bd = dd; best = r; }
      }
      if (!best) break;
      used.add(best); pts = pts.concat(best.pts.slice(bd < 0.5 ? 1 : 0));
    }
    for (let guard = 0; guard < 12; guard++) { // backward
      const b = pts[0], d = unit(b, pts[1]);
      let best = null, bd = 55;
      for (const r of outside) {
        if (used.has(r) || (r.name && start.name && r.name !== start.name)) continue;
        const e = r.pts.at(-1), dd = Math.hypot(e[0] - b[0], e[1] - b[1]), rd = unit(r.pts.at(-2), e);
        if (dd < bd && d[0] * rd[0] + d[1] * rd[1] > 0.3) { bd = dd; best = r; }
      }
      if (!best) break;
      used.add(best); pts = best.pts.slice(0, bd < 0.5 ? -1 : undefined).concat(pts);
    }
    return pts;
  }
  const findRoad = (x0, z0, x1, z1) => outside.find((r) => Math.hypot(r.pts[0][0] - x0, r.pts[0][1] - z0) < 3 && Math.hypot(r.pts.at(-1)[0] - x1, r.pts.at(-1)[1] - z1) < 3);
  const lanesDef = [];
  const kE = findRoad(-443, 424, 1284, 550), kW = findRoad(1422, 525, -443, 424);
  if (kE) lanesDef.push({ pts: chain(kE), lanes: [0.4, 2.3], n: 18 });
  if (kW) lanesDef.push({ pts: chain(kW), lanes: [0.4, 2.3], n: 18 });
  const kang = outside.find((r) => r.name === 'Kangeyanallur Road');
  if (kang) { lanesDef.push({ pts: kang.pts, lanes: [1.9], n: 5 }); lanesDef.push({ pts: kang.pts.slice().reverse(), lanes: [1.9], n: 5 }); }
  for (const [a, b, c, d] of [[329, 613, 658, 1145], [648, 1155, 315, 611]]) { const r = findRoad(a, b, c, d); if (r) lanesDef.push({ pts: r.pts, lanes: [1.2], n: 4 }); }
  const lanes = [];
  for (const L of lanesDef) {
    const mid = resample(chaikin(resample(L.pts, 6), 1), 2);
    for (const off of L.lanes) lanes.push({ path: new Path(offsetLeft(mid, off)), slow: off > 1.5 || L.lanes.length === 1, n: Math.round((L.n / L.lanes.length) * quality), sP: 0, veh: [] });
  }
  const TYPES = {
    car: { L: 4.0, W: 1.7, H: 1.45, vmax: [9, 13], plates: [[0, 0.45, 2.075, 0, 1], [0, 0.62, -2.075, Math.PI, 1]], yellow: 0.1 },
    auto: { L: 2.6, W: 1.3, H: 1.8, vmax: [6.5, 8.5], plates: [[0, 0.52, -1.27, Math.PI, 0.8]], yellow: 1 },
    bike: { L: 1.8, W: 0.6, H: 1.8, vmax: [8, 12], plates: [[0, 0.66, -0.7, Math.PI, 0.55]], yellow: 0 },
  };
  const all = [];
  for (const ln of lanes) for (let k = 0; k < ln.n; k++) {
    const u = R();
    const type = ln.slow ? (u < 0.4 ? 'bike' : u < 0.72 ? 'auto' : 'car') : (u < 0.62 ? 'car' : u < 0.85 ? 'bike' : 'auto');
    const T = TYPES[type];
    const v = { type, T, ln, s: 0, v: 0, vmax: T.vmax[0] + R() * (T.vmax[1] - T.vmax[0]), x: 0, z: 0, h: 0, idx: 0, plates: [], text: '' };
    ln.veh.push(v); all.push(v);
  }
  const byType = { car: [], auto: [], bike: [] };
  for (const v of all) { v.idx = byType[v.type].length; byType[v.type].push(v); }
  const carMats = rigMaterials('tcar', NO_RIG, FIXED, { rough: 0.35, metal: 0.25 });
  const autoMats = rigMaterials('tauto', NO_RIG, FIXED, { rough: 0.6 });
  const bikeMats = rigMaterials('tbike', NO_RIG, FIXED, { rough: 0.5 });
  const meshes = {
    car: new RigCrowd(carGeo(), carMats, Math.max(1, byType.car.length)),
    auto: new RigCrowd(autoGeo(), autoMats, byType.auto.length + AUTO_N),
    bike: new RigCrowd(bikeGeo(), bikeMats, Math.max(1, byType.bike.length)),
  };
  for (const m of Object.values(meshes)) scene.add(m.mesh);
  const CAR_COLS = ['#f1f1ee', '#f1f1ee', '#f1f1ee', '#b9bdc1', '#b9bdc1', '#6b7076', '#a8221d', '#1d1f22', '#21478c', '#8a7a5e', '#5e1a24'];
  const SHIRTS = ['#f4f4f0', '#2f4f7f', '#9c2f2f', '#3e6b48', '#1f1f24', '#c9a227', '#7b5ea7', '#e57a44', '#5aa5c8', '#e9d8b4'];
  const pick = (a) => a[Math.floor(R() * a.length)];
  for (const v of all) {
    const m = meshes[v.type], i = v.idx;
    if (v.type === 'car') m.color(i, 0, pick(CAR_COLS));
    else if (v.type === 'auto') { m.color(i, 0, pick(SHIRTS)); m.color(i, 1, R() < 0.85 ? '#f2c40f' : '#e9b80c'); m.color(i, 2, R() < 0.8 ? '#1b1b1b' : '#23402c'); }
    else { m.color(i, 0, pick(SHIRTS)); m.color(i, 1, pick(['#1d1f22', '#a8221d', '#f1f1ee', '#21478c', '#6b7076', '#2e6b3a'])); m.color(i, 2, pick(['#111', '#f1f1ee', '#a8221d', '#21478c', '#e0a400'])); m.color(i, 3, pick(['#1d2433', '#2c3e5c', '#3b3b3b', '#6b5b45'])); }
  }
  /* ---------- the auto stand outside the Main Gate ("auto mafia": ₹300 to Katpadi, no meter, no Rapido) */
  const standPose = [], standMen = [];
  {
    const gate = world.places.find((q) => q.name === 'Main Gate') || { x: -491, z: 392 };
    let best = null, bd = -1;
    for (const rd of [...data.context.roads, ...data.roads]) {
      if (rd.type !== 'primary' && rd.type !== 'secondary') continue;
      for (let i = 1; i < rd.pts.length; i++) {
        const a = rd.pts[i - 1], q = rd.pts[i], c = closestOnSeg(gate.x - 22, gate.z + 25, a[0], a[1], q[0], q[1]);
        const dd = Math.sqrt(c[3]);
        if (dd > 30) continue;
        const dg = Math.hypot(c[0] - gate.x, c[1] - gate.z); // the carriageway farther from the gate
        if (dg > bd) { bd = dg; const L = Math.hypot(q[0] - a[0], q[1] - a[1]) || 1; best = { c, w: rd.w || 10, dx: (q[0] - a[0]) / L, dz: (q[1] - a[1]) / L }; }
      }
    }
    if (best) {
      let { dx, dz } = best;
      if (dx > 0) { dx = -dx; dz = -dz; } // run the row west, towards Katpadi
      let nxx = -dz, nzz = dx;
      if ((best.c[0] - gate.x) * nxx + (best.c[1] - gate.z) * nzz < 0) { nxx = -nxx; nzz = -nzz; } // away from the gate
      const off = best.w / 2 + 2.3;
      for (let k = 0; k < AUTO_N; k++) {
        const x = best.c[0] + dx * (2 + k * 2.9) + nxx * off, z = best.c[1] + dz * (2 + k * 2.9) + nzz * off;
        standPose.push([x, z, Math.atan2(-nxx, -nzz) + 0.5]);
        world.addCircleCollider(x, z, 1.1);
        if (k < AUTO_MEN) standMen.push({ x: x - nxx * 2.0 + dx * 1.45, z: z - nzz * 2.0 + dz * 1.45, h: Math.atan2(nxx, nzz) + (R() - 0.5) * 1.2, ph: R() * 6 });
      }
    }
  }
  standPose.forEach(([x, z, h], k) => {
    const i = byType.auto.length + k, m = meshes.auto;
    m.color(i, 0, pick(['#b8a27a', '#c7b28a', '#a89470'])); m.color(i, 1, '#f2c40f'); m.color(i, 2, k % 3 === 2 ? '#23402c' : '#1b1b1b');
    m.place(i, x, 0, z, h);
  });
  standMen.forEach((mn, k) => {
    const look = randomLook(rng(hashStr('auto-anna' + k)), false);
    look.shirt = ['#b8a27a', '#c7b28a', '#a89470', '#bfa77f'][k]; look.pants = ['#efece2', '#3b3b3b', '#efece2', '#4a4036'][k]; look.bag = null;
    paxLook.push(look); mn.id = N_SEAT + k;
  });

  // number plates: one atlas, one instanced quad mesh
  const plateList = [];
  for (const v of all) { v.text = tnPlate(R); v.yellow = R() < v.T.yellow; v.atlasIdx = plateList.length; plateList.push({ text: v.text, yellow: v.yellow }); }
  const busPlates = busPose.map(() => { plateList.push({ text: tnPlate(R), yellow: true }); return plateList.length - 1; });
  const standPlates = standPose.map(() => { plateList.push({ text: tnPlate(R), yellow: true }); return plateList.length - 1; });
  const plateTex = plateAtlas(plateList.slice(0, PLATE_COLS * PLATE_ROWS));
  let nPlateQuads = 0;
  for (const v of all) nPlateQuads += v.T.plates.length;
  nPlateQuads += busPose.length * 2 + standPose.length;
  const plateGeo = new THREE.PlaneGeometry(0.52, 0.125);
  const plateUv = new THREE.InstancedBufferAttribute(new Float32Array(nPlateQuads * 2), 2);
  plateGeo.setAttribute('iUv', plateUv);
  const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, roughness: 0.5 });
  plateMat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 iUv;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\n#ifdef USE_MAP\nvMapUv = uv * vec2(${1 / PLATE_COLS}, ${1 / PLATE_ROWS}) + iUv;\n#endif`);
  };
  plateMat.customProgramCacheKey = () => 'tn-plates';
  const plates = new THREE.InstancedMesh(plateGeo, plateMat, Math.max(1, nPlateQuads));
  plates.frustumCulled = false; plates.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(plates);
  const plateCell = (idx) => [(idx % PLATE_COLS) / PLATE_COLS, 1 - (Math.floor(idx / PLATE_COLS) + 1) / PLATE_ROWS];
  {
    let q = 0;
    for (const v of all) for (let k = 0; k < v.T.plates.length; k++) { const c = plateCell(v.atlasIdx % (PLATE_COLS * PLATE_ROWS)); plateUv.setXY(q++, c[0], c[1]); }
    busPose.forEach((_, i) => { const c = plateCell(busPlates[i] % (PLATE_COLS * PLATE_ROWS)); plateUv.setXY(q++, c[0], c[1]); plateUv.setXY(q++, c[0], c[1]); });
    standPose.forEach((_, i) => { const c = plateCell(standPlates[i] % (PLATE_COLS * PLATE_ROWS)); plateUv.setXY(q++, c[0], c[1]); });
  }
  const PM = plates.instanceMatrix.array;
  function placePlate(q, x, z, h, [ox, oy, oz, rh, sc]) {
    const c = Math.cos(h), s = Math.sin(h);
    const px = x + c * ox + s * oz, pz = z - s * ox + c * oz;
    const cc = Math.cos(h + rh) * sc, ss = Math.sin(h + rh) * sc, o = q * 16;
    PM[o] = cc; PM[o + 1] = 0; PM[o + 2] = -ss; PM[o + 3] = 0;
    PM[o + 4] = 0; PM[o + 5] = sc; PM[o + 6] = 0; PM[o + 7] = 0;
    PM[o + 8] = ss; PM[o + 9] = 0; PM[o + 10] = cc; PM[o + 11] = 0;
    PM[o + 12] = px; PM[o + 13] = oy; PM[o + 14] = pz; PM[o + 15] = 1;
  }
  const busPlateQ0 = nPlateQuads - busPose.length * 2 - standPose.length;
  busPose.forEach(([x, z, h], i) => { placePlate(busPlateQ0 + i * 2, x, z, h, [0, 0.62, 5.39, 0, 1]); placePlate(busPlateQ0 + i * 2 + 1, x, z, h, [0, 0.66, -5.39, Math.PI, 1]); });
  standPose.forEach(([x, z, h], i) => placePlate(busPlateQ0 + busPose.length * 2 + i, x, z, h, TYPES.auto.plates[0]));

  /* ---------- plate tags + CSS */
  const css = document.createElement('style');
  css.textContent = `.tag.plate{border-top:0;border:2px solid #111;background:#fbfbf6;color:#111;font-family:var(--mono,ui-monospace,monospace);font-size:11px;font-weight:700;letter-spacing:.06em;padding:1px 7px;border-radius:4px;box-shadow:0 2px 6px rgba(0,0,0,.3)}
.tag.plate.y{background:#f6cd2a}`;
  document.head.appendChild(css);
  const tagsEl = document.getElementById('tags');
  const plateTags = Array.from({ length: 3 }, () => { const el = document.createElement('div'); el.className = 'tag plate'; el.style.display = 'none'; tagsEl?.appendChild(el); return { el, who: null }; });
  const busTagObjs = busPose.map(([x, z, h], i) => ({ x, z, h, text: plateList[busPlates[i]].text, yellow: true, T: { H: 3.1 } }));
  standPose.forEach(([x, z, h], i) => busTagObjs.push({ x, z, h, text: plateList[standPlates[i]].text, yellow: true, T: { H: 1.8 } }));

  /* ---------- riding: you stand on the footboard by the door, holding the pole (the seats are taken) */
  let ride = null;
  const freeWorld = Object.create(world);
  freeWorld.collide = (x, z) => [x, z];
  const origUpdate = player.update.bind(player);
  const origTeleport = player.teleport.bind(player);
  player.teleport = (...a) => { if (ride) { ride = null; ui.vitRiding = false; player.avatar.rotation.z = 0; } return origTeleport(...a); };
  const seatPos = (car, sx, sz, out) => {
    const c = Math.cos(car.h), s = Math.sin(car.h);
    out[0] = car.x + c * sx + s * sz; out[1] = car.z - s * sx + c * sz;
    return out;
  };
  function standAvatar() {
    const av = player.avatar, car = ride.car;
    seatPos(car, DOOR[0], DOOR[1], tmp2);
    player.pos.set(tmp2[0], 0, tmp2[1]);
    av.position.set(tmp2[0], 0.46 + (car.y || 0), tmp2[1]);
    av.rotation.y = car.h + 0.35 + Math.sin(frame * 0.05) * 0.04 * Math.min(1, car.v);
    av.rotation.z = Math.sin(frame * 0.07) * 0.03 * Math.min(1, car.v);
  }
  player.update = (dt) => {
    if (!ride) return origUpdate(dt);
    if (player.mode === 'cycle') player.toggleCycle();
    seatPos(ride.car, DOOR[0], DOOR[1], tmp2);
    player.pos.set(tmp2[0], 0, tmp2[1]);
    const w = player.world, fr = player.frozen;
    player.world = freeWorld; player.frozen = true;
    origUpdate(dt);
    player.world = w; player.frozen = fr;
    // the camera turns with the shuttle
    let dh = ride.car.h - ride.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
    player.yaw += dh; ride.h = ride.car.h;
    player.heading = ride.car.h;
    standAvatar();
  };
  const stopName = (car) => (car.rt.stops[car.next] || car.rt.stops[0])?.name || '';
  const ANNA = ['Shuttle anna nods and waves you onto the footboard.', '“Ulla po, ulla po!” There is no ulla. You take the footboard.', 'Shuttle anna writes nothing down and remembers everything.', '“Change illa? UPI pannu.” The QR sticker is by the door.'];
  let rides = 0;
  function hopOn(car) {
    ride = { car, h: car.h };
    ui.vitRiding = true;
    // look from behind the kerb side, so you can see yourself hanging off the footboard
    player.yaw = car.h - 0.75; player.pitch = 0.22; player.targetDist = Math.min(player.targetDist, 6.5);
    rides++;
    const gp = ui.gameplay;
    const paid = gp?.spend ? gp.spend(SHUTTLE_FARE, 'shuttle') : true;
    if (paid) ui.toast(`Paid ₹${SHUTTLE_FARE} · shuttle anna nods`, `${car.rt.def.name} · next stop ${stopName(car)}. ${ANNA[rides % ANNA.length]} E to hop off.`);
    else { gp?.bump?.('shuttle'); ui.toast('Short of ₹20', `Shuttle anna takes a Parle-G instead and lets it go. Next stop ${stopName(car)}. E to hop off.`); }
  }
  function hopOff() {
    const car = ride.car;
    seatPos(car, DOOR[0] + 1.1, DOOR[1], tmp2);
    const [x, z] = world.collide(tmp2[0], tmp2[1], 0.4);
    ride = null; ui.vitRiding = false;
    player.avatar.rotation.z = 0;
    player.pos.set(x, 0, z);
    ui.toast('Hopped off', world.whereAmI(x, z));
  }
  // waiting at a stop: a live ETA from the shuttles actually running on the routes that serve it
  const STOP_V = 3.6;
  let atStop = null, atStopEta = 0;
  function stopEta(name) {
    let best = Infinity;
    for (const car of cars) {
      const T = car.rt.path.L;
      for (const st of car.rt.stops) if (st.name === name) {
        const ds = (((st.s - car.s) % T) + T) % T;
        let n = 0;
        for (const q of car.rt.stops) if ((((q.s - car.s) % T) + T) % T < ds) n++;
        best = Math.min(best, ds / STOP_V + n * 10 + Math.max(0, car.dwell));
      }
    }
    return best;
  }
  let hopTarget = null;
  const prevPrompt = ui.promptOverride, prevInteract = ui.interactOverride;
  ui.promptOverride = () => {
    if (ui.state === 'play') {
      if (ride) return `<kbd>E</kbd>Hop off · next stop: ${stopName(ride.car) || '—'}`;
      if (hopTarget) return `<kbd>E</kbd>Hop on the VIT shuttle · ₹${SHUTTLE_FARE} → ${stopName(hopTarget)}`;
    }
    const prev = prevPrompt?.() ?? null;
    if (prev == null && atStop && ui.state === 'play') {
      const m = Math.round(atStopEta / 60);
      return `🚌 Shuttle stop · ${atStop.name}<span style="opacity:.7"> · next shuttle ${m < 1 ? 'arriving' : '~' + m + ' min'} · ₹${SHUTTLE_FARE}</span>`;
    }
    return prev;
  };
  ui.interactOverride = () => {
    if (ui.state === 'play') {
      if (ride) { hopOff(); return true; }
      if (hopTarget) { hopOn(hopTarget); return true; }
    }
    return prevInteract?.() || false;
  };
  const prevMini = ui.minimapExtra;
  ui.minimapExtra = (x, p, s) => {
    prevMini?.(x, p, s);
    x.save();
    x.fillStyle = '#1f4aa8'; x.strokeStyle = '#fff'; x.lineWidth = 1.5;
    for (const c of cars) { const a = (c.x - p.x) * s, b = (c.z - p.z) * s; if (Math.abs(a) > 110 || Math.abs(b) > 110) continue; x.beginPath(); x.rect(a - 4, b - 3, 8, 6); x.fill(); x.stroke(); }
    x.restore();
  };

  /* ---------- the auto mafia shouts quotes at you when you walk past the stand */
  const sayCss = document.createElement('style');
  sayCss.textContent = `.tag.say{border:0;background:#fffdf5;color:#1d1d1f;font-weight:800;font-size:12.5px;padding:5px 10px;border-radius:12px;box-shadow:0 4px 14px rgba(0,0,0,.28);white-space:nowrap;pointer-events:none;transition:opacity .25s}
.tag.say::after{content:'';position:absolute;left:50%;bottom:-6px;margin-left:-6px;border:6px solid transparent;border-bottom:0;border-top-color:#fffdf5}`;
  document.head.appendChild(sayCss);
  const SHOUTS = ['Katpadi? 300!', 'Katpadi station, 300. Last price.', 'Bus stand? 150, vaanga!', 'CMC? 250 only, brother.', 'Meter? What meter?', 'Rapido-va? Not here, thambi.', 'Chennai bus-ku drop? Ready!', 'Okay okay, 280. Final.', 'Vaanga sir, vaanga!', 'Station? Ekdum fast!'];
  const sayEl = document.createElement('div'); sayEl.className = 'tag say'; sayEl.style.display = 'none';
  document.getElementById('tags')?.appendChild(sayEl);
  let sayT = 1.5, sayWho = null, sayLeft = 0, standToast = false;

  /* ---------- per-frame */
  const BC_VMAX = 4.6, PAX_D2 = 230 * 230;
  const v3 = new THREE.Vector3();
  const nightMats = [bcMats, busMats, carMats, autoMats, bikeMats], meshList = Object.values(meshes);
  const near = [], bySort = (a, b) => a[0] - b[0], byS = (a, b) => a.s - b.s;
  let frame = 0, lastFill = -1;
  function stopForPlayer(x, z, h, v, halfW, front) {
    if (ride) return Infinity;
    const p = player.pos, fx = Math.sin(h), fz = Math.cos(h);
    const dx = p.x - x, dz = p.z - z;
    const ahead = dx * fx + dz * fz, side = Math.abs(dx * fz - dz * fx);
    if (ahead > -front && ahead < front + 4 + v * 1.6 && side < halfW + 0.9) return Math.max(0, ahead - front - 1.6);
    return Infinity;
  }
  function pushPlayer(x, z, h, halfL, halfW) {
    if (ride) return;
    const p = player.pos, fx = Math.sin(h), fz = Math.cos(h);
    const dx = p.x - x, dz = p.z - z;
    const a = dx * fx + dz * fz, b = dx * fz - dz * fx;
    const m = 0.35;
    if (Math.abs(a) < halfL + m && Math.abs(b) < halfW + m) {
      const pa = halfL + m - Math.abs(a), pb = halfW + m - Math.abs(b);
      if (pb < pa) { const nb = Math.sign(b || 1) * (halfW + m); p.x = x + fx * a + fz * nb; p.z = z + fz * a - fx * nb; }
      else { const na = Math.sign(a || 1) * (halfL + m); p.x = x + fx * na + fz * b; p.z = z + fz * na - fx * b; }
    }
  }
  function update(dt, f) {
    frame++;
    const h = f.hours ?? 12;
    for (const m of nightMats) m.uniforms.uNight.value = f.night;
    pax.mats.uniforms.uGlow.value = f.night * 0.07;
    const p = player.pos;
    const play = ui.state === 'play';
    if (lastFill < 0 || Math.abs(h - lastFill) > 2) { for (const c of cars) fillSeats(c, h); lastFill = h; }
    const cam = camera.position;
    nPaxVis = 0;

    // shuttles
    for (let r = 0; r < routes.length; r++) {
      const rt = routes[r], list = routeCars[r].sort(byS);
      for (let k = 0; k < list.length; k++) {
        const car = list[k], T = rt.path.L;
        let vT = BC_VMAX;
        const st = rt.stops[car.next];
        if (car.dwell > 0) {
          car.dwell -= dt; vT = 0;
          if (car.dwell <= 0) { car.next = (car.next + 1) % rt.stops.length; }
        } else if (st) {
          const ds = (((st.s - car.s) % T) + T) % T;
          if (ds < 0.3 || ds > T - 3) {
            car.dwell = 8 + R() * 5; vT = 0;
            if (ride?.car === car) ui.toast('VIT shuttle', `${st.name}. Press E to hop off.`);
            else if (R() < 0.6) fillSeats(car, h);
          } else vT = Math.min(vT, Math.sqrt(2 * 1.0 * ds) + 0.15);
        }
        if (list.length > 1) {
          const ahead = list[(k + 1) % list.length];
          const gap = (((ahead.s - car.s) % T) + T) % T;
          vT = Math.min(vT, Math.sqrt(2 * 2 * Math.max(0, gap - 11)));
        }
        const dp = stopForPlayer(car.x, car.z, car.h, car.v, 1.1, 3.6);
        if (dp < Infinity) vT = Math.min(vT, Math.sqrt(2 * 3 * dp));
        if (car.v < vT) car.v = Math.min(vT, car.v + 1.1 * dt); else car.v = Math.max(vT, car.v - 5 * dt);
        if (car.v < 0.02 && vT === 0) car.v = 0;
        car.s = (car.s + car.v * dt) % T;
        rt.path.at(car.s + 2.4, tmp); const ax = tmp[0], az = tmp[1];
        rt.path.at(car.s - 2.4, tmp); const bx = tmp[0], bz = tmp[1];
        car.x = (ax + bx) / 2; car.z = (az + bz) / 2; car.h = Math.atan2(ax - bx, az - bz);
        car.y = world.heightAt ? world.heightAt(car.x, car.z) : 0;
        bc.place(car.i, car.x, car.y, car.z, car.h);
        if (play) pushPlayer(car.x, car.z, car.h, 3.65, 1.12);
        // passengers, only for shuttles near the camera
        if ((car.x - cam.x) ** 2 + (car.z - cam.z) ** 2 > PAX_D2) continue;
        for (let sI = 0; sI < SEATS.length; sI++) {
          if (!(car.occ & (1 << sI))) continue;
          const S = SEATS[sI];
          seatPos(car, S[0], S[1], tmp2);
          paxPut(car.i * SEATS.length + sI, tmp2[0], PAX_Y[S[3]] + (car.y || 0), tmp2[1], car.h + S[2], frame * 0.02 + sI, S[3] === 0 ? 0.04 + car.v * 0.01 : 0, S[3]);
        }
      }
    }
    bc.commit();
    bcDecal.instanceMatrix.array.set(bc.M); bcDecal.instanceMatrix.needsUpdate = true;
    if (ride) standAvatar();

    // the auto stand: drivers loiter, turn to face you, and shout quotes when you're close
    let standD = Infinity;
    for (const mn of standMen) {
      const d = Math.hypot(mn.x - p.x, mn.z - p.z);
      standD = Math.min(standD, d);
      mn.ph += dt * 1.2;
      if ((mn.x - cam.x) ** 2 + (mn.z - cam.z) ** 2 < PAX_D2) paxPut(mn.id, mn.x, 0, mn.z, d < 12 && play ? Math.atan2(p.x - mn.x, p.z - mn.z) : mn.h, mn.ph, 0.05, 0);
    }
    pax.mesh.count = nPaxVis;
    pax.commit();
    sayT -= dt; sayLeft -= dt;
    if (play && !ride && standD < 16 && sayT <= 0 && standMen.length) {
      sayWho = standMen[Math.floor(R() * standMen.length)];
      sayEl.textContent = SHOUTS[Math.floor(R() * SHOUTS.length)];
      sayLeft = 2.6; sayT = 3.4 + R() * 3;
      if (!standToast) { standToast = true; ui.toast('Auto stand · outside the Main Gate', 'Katpadi Junction is about 2 km. The quote is ₹300. It is always ₹300.'); }
    }
    if (sayWho && sayLeft > 0 && play) {
      v3.set(sayWho.x, 2.2, sayWho.z).project(camera);
      if (v3.z < 1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05) {
        sayEl.style.display = ''; sayEl.style.opacity = sayLeft < 0.3 ? '0' : '1';
        sayEl.style.left = ((v3.x + 1) * 0.5 * innerWidth).toFixed(1) + 'px';
        sayEl.style.top = ((1 - v3.y) * 0.5 * innerHeight).toFixed(1) + 'px';
      } else sayEl.style.display = 'none';
    } else if (sayEl.style.display !== 'none') sayEl.style.display = 'none';

    // outside traffic: a treadmill window of ±380 m around the player along each lane
    let q = 0;
    for (const ln of lanes) {
      const P = ln.path;
      if (frame % 30 === 1 || frame < 3) {
        const sP = P.nearest(p.x, p.z)[0];
        if (Math.abs(sP - ln.sP) > 300) ln.init = false;
        ln.sP = sP;
      }
      const lo = Math.max(0, ln.sP - 330), hi = Math.min(P.L, ln.sP + 330);
      const vs = ln.veh;
      if (!ln.init) { ln.init = true; vs.forEach((v, k) => { v.s = lo + ((hi - lo) * (k + R() * 0.6)) / vs.length; v.v = v.vmax * 0.8; }); }
      vs.sort(byS);
      for (let k = 0; k < vs.length; k++) {
        const v = vs[k], T = v.T;
        let vT = v.vmax * (f.night > 0.5 ? 0.85 : 1);
        const ahead = vs[k + 1];
        if (ahead) vT = Math.min(vT, Math.max(0, (ahead.s - v.s - ahead.T.L / 2 - T.L / 2 - 2.5) * 0.9));
        const dp = stopForPlayer(v.x, v.z, v.h, v.v, T.W / 2, T.L / 2);
        if (dp < Infinity) vT = Math.min(vT, Math.sqrt(2 * 5 * dp));
        if (v.v < vT) v.v = Math.min(vT, v.v + 2.2 * dt); else v.v = Math.max(vT, v.v - 7 * dt);
        v.s += v.v * dt;
        if (v.s > hi || v.s < lo - 250) {
          // re-enter at the back of the window, behind everyone else
          v.s = Math.min(lo + R() * 10, vs[0] === v ? Infinity : vs[0].s - 14 - R() * 30); v.v = v.vmax * 0.8;
        }
        P.at(v.s + T.L * 0.35, tmp); const ax = tmp[0], az = tmp[1];
        P.at(v.s - T.L * 0.35, tmp); const bx = tmp[0], bz = tmp[1];
        v.x = (ax + bx) / 2; v.z = (az + bz) / 2; v.h = Math.atan2(ax - bx, az - bz);
        v.hidden = v.s < 0;
        if (v.hidden) meshes[v.type].hide(v.idx); else meshes[v.type].place(v.idx, v.x, 0, v.z, v.h);
        if (play) pushPlayer(v.x, v.z, v.h, T.L / 2, T.W / 2);
      }
    }
    for (const v of all) for (const pl of v.T.plates) { if (v.hidden) PM.fill(0, q * 16, q++ * 16 + 16); else placePlate(q++, v.x, v.z, v.h, pl); }
    plates.instanceMatrix.needsUpdate = true;
    for (const m of meshList) m.commit();

    // hop-on target (a stopped shuttle within reach of its door) and the stop you're waiting at
    hopTarget = null;
    if (play && !ride) {
      let bd = 4.6;
      for (const c of cars) {
        if (c.v > 0.25) continue;
        seatPos(c, DOOR[0] + 0.6, DOOR[1], tmp2);
        const d = Math.min(Math.hypot(c.x - p.x, c.z - p.z) - 1.5, Math.hypot(tmp2[0] - p.x, tmp2[1] - p.z));
        if (d < bd) { bd = d; hopTarget = c; }
      }
    }
    if (frame % 15 === 0) {
      atStop = null;
      if (play && !ride && !hopTarget) {
        let bd = 9;
        for (const rt of routes) for (const st of rt.stops) { const d = Math.hypot(st.x - p.x, st.z - p.z); if (d < bd) { bd = d; atStop = st; } }
        if (atStop) atStopEta = stopEta(atStop.name);
      }
    }

    // plate tags for vehicles right next to you
    if (frame % 2 === 0) {
      near.length = 0;
      if (play) {
        for (const v of all) { if (v.hidden) continue; const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < 11) near.push([d, v]); }
        for (const b of busTagObjs) { const d = Math.hypot(b.x - p.x, b.z - p.z); if (d < 13) near.push([d, b]); }
      }
      near.sort(bySort);
      camera.updateMatrixWorld();
      for (let k = 0; k < plateTags.length; k++) {
        const tg = plateTags[k], it = near[k];
        if (!it) { if (tg.who) { tg.el.style.display = 'none'; tg.who = null; } continue; }
        const v = it[1];
        if (tg.who !== v) { tg.who = v; tg.el.textContent = v.text; tg.el.className = 'tag plate' + (v.yellow ? ' y' : ''); }
        v3.set(v.x, (v.T.H || 1.5) + 0.45, v.z).project(camera);
        if (v3.z > 1 || Math.abs(v3.x) > 1.05 || Math.abs(v3.y) > 1.05) { tg.el.style.display = 'none'; continue; }
        tg.el.style.display = '';
        tg.el.style.left = ((v3.x + 1) * 0.5 * innerWidth).toFixed(1) + 'px';
        tg.el.style.top = ((1 - v3.y) * 0.5 * innerHeight).toFixed(1) + 'px';
      }
    }
  }
  for (const m of [bc.mesh, bcDecal, pax.mesh, bus.mesh, busDecal, plates, ...Object.values(meshes).map((x) => x.mesh)]) m.userData.layer = 'vehicles';
  const api = { update, cars, routes, all, hopOn, hopOff, stand: { autos: standPose, men: standMen }, get riding() { return !!ride; } };
  window.__vitVehicles = api; // debugging / screenshots
  return api;
}

// merge plain (position/normal/uv) geometries without the rig attributes
function mergeSimple(list) {
  let n = 0;
  const geos = list.map((g) => (g.index ? g.toNonIndexed() : g));
  for (const g of geos) n += g.attributes.position.count;
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), uv = new Float32Array(n * 2);
  let o = 0;
  for (const g of geos) { pos.set(g.attributes.position.array, o * 3); nor.set(g.attributes.normal.array, o * 3); uv.set(g.attributes.uv.array, o * 2); o += g.attributes.position.count; }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return out;
}
