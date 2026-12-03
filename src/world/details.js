// Minute details that make the campus read as VIT up close, none of which the other layers draw:
//  · floor-directory boards at the academic blocks (occupants from vit.ac.in building pages) and a "silence" board
//    at the library; anti-ragging boards (UGC helpline) at every hostel and at the Main Gate
//  · the Dr. M.G.R. statue in MB's courtyard and the 40-years pillar near GDN (both on vit.ac.in)
//  · ATM kiosks in bank colours at the OSM ATM points, pharmacy green-cross lightboxes, xerox / stationery standees
//  · PRP's lettered block entrances (OSM entrance refs A1, C1…), the OSM radio telescope dish, open wells,
//    emergency-assembly-point signs, a fire hydrant, campus gates (OSM barrier=gate), battery-car stop signs
//  · CCTV cameras at building entrances, potted plants flanking academic doors, clothes lines on hostel terraces,
//    and the "today's menu" board at the K/L mess
//  · the places from the official Students' Welfare campus map that OSM doesn't have (EXTRA_PLACES in places.js):
//    kiosks (Lassi House, Namma Chai, HS Foods, Aavin…), shop fronts, numbered gates 1A/2A/3/3A/5/11/11A, cycle-rent
//    stands, the parcel point, area boards (KC Lawn, SJT Ground, Woodys Parking), subway signs, and the shops outside
//    the walls on Katpadi Road (bus stand, Mamu galli, Akansha's, the Gate 3 row)
// Everything is merged into three meshes: vertex-coloured solids, one canvas-atlas board mesh and a night glow mesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pointInPoly, closestOnSeg, distToPolyline, rng, hashStr, signedArea } from './geo.js';
import { EXTRA_PLACES } from '../data/places.js';

const SANS = '"DM Sans", system-ui, sans-serif';
const _c = new THREE.Color();

// ------------------------------------------------------------------ geometry kit
function M(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) {
  return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(1, 1, 1));
}
function paint(g, color) {
  g = g.index ? g.toNonIndexed() : g;
  g.deleteAttribute('uv');
  _c.set(color);
  const n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}
const yawTo = (nx, nz) => Math.atan2(nx, nz); // local +z → (nx, nz)

// ------------------------------------------------------------------ canvas atlas (shelf packer)
class Atlas {
  constructor(size = 2048, maxH = 4096) {
    this.size = size; this.maxH = maxH; this.c = document.createElement('canvas'); this.c.width = size; this.c.height = maxH;
    this.x = this.c.getContext('2d'); this.cx = 0; this.cy = 0; this.row = 0; this.items = new Map();
  }
  item(key, w, h, draw) {
    if (this.items.has(key)) return this.items.get(key);
    if (this.cx + w > this.size) { this.cx = 0; this.cy += this.row + 2; this.row = 0; }
    if (this.cy + h > this.maxH) return this.items.values().next().value; // full: reuse the first item rather than crash
    const it = { x: this.cx, y: this.cy, w, h };
    this.x.save(); this.x.translate(it.x, it.y); this.x.beginPath(); this.x.rect(0, 0, w, h); this.x.clip(); draw(this.x, w, h); this.x.restore();
    this.cx += w + 2; this.row = Math.max(this.row, h);
    this.items.set(key, it);
    return it;
  }
  // crop the canvas to the rows in use and normalise the UVs of the merged board geometry
  finish(geo) {
    const H = Math.min(this.maxH, Math.ceil((this.cy + this.row + 2) / 256) * 256);
    const c = document.createElement('canvas'); c.width = this.size; c.height = H;
    c.getContext('2d').drawImage(this.c, 0, 0);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / this.size, 1 - uv.getY(i) / H);
    this.c = c;
    return c;
  }
  quad(it, w, h, m) {
    const g = new THREE.PlaneGeometry(w, h).toNonIndexed();
    const uv = g.attributes.uv; // pixel coordinates for now; normalised by finish() once the atlas height is known
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i), v = uv.getY(i);
      uv.setXY(i, it.x + 1 + u * (it.w - 2), it.y + 1 + (1 - v) * (it.h - 2));
    }
    g.applyMatrix4(m);
    return g;
  }
}

function fit(x, text, cx, cy, maxW, font, color, align = 'center') {
  x.font = font; x.fillStyle = color; x.textAlign = align; x.textBaseline = 'middle';
  const tw = x.measureText(text).width, k = Math.min(1, maxW / tw);
  x.save(); x.translate(cx, cy); x.scale(k, 1); x.fillText(text, 0, 0); x.restore();
}
function rr(x, X, Y, W, H, r) { x.beginPath(); x.moveTo(X + r, Y); x.arcTo(X + W, Y, X + W, Y + H, r); x.arcTo(X + W, Y + H, X, Y + H, r); x.arcTo(X, Y + H, X, Y, r); x.arcTo(X, Y, X + W, Y, r); x.closePath(); }

// ------------------------------------------------------------------ board artwork
function drawDirectory(d) {
  return (x, W, H) => {
    x.fillStyle = '#12305e'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#f2b632'; x.fillRect(0, 0, W, 10); x.fillRect(0, H - 8, W, 8);
    x.fillStyle = '#fff'; x.beginPath(); x.arc(40, 52, 26, 0, 7); x.fill();
    fit(x, 'VIT', 40, 53, 40, `800 20px ${SANS}`, '#12305e');
    fit(x, d.title, W / 2 + 26, 42, W - 100, `800 30px ${SANS}`, '#fff');
    fit(x, d.sub || 'VELLORE INSTITUTE OF TECHNOLOGY', W / 2 + 26, 72, W - 100, `600 15px ${SANS}`, '#c9d6ea');
    x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(18, 96, W - 36, 2);
    let y = 122;
    for (const [k, v] of d.rows) {
      if (k) { x.fillStyle = '#f2b632'; rr(x, 18, y - 14, 56, 28, 6); x.fill(); fit(x, k, 46, y + 1, 50, `800 16px ${SANS}`, '#12305e'); }
      fit(x, v, k ? 86 : 24, y + 1, W - (k ? 104 : 42), `600 19px ${SANS}`, '#fff', 'left');
      y += 38;
    }
    if (d.foot) { x.fillStyle = '#c0392b'; x.fillRect(0, H - 54, W, 46); fit(x, d.foot, W / 2, H - 31, W - 30, `700 17px ${SANS}`, '#fff'); }
  };
}
function drawRagging(x, W, H) {
  x.fillStyle = '#fffdf6'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#b3261e'; x.fillRect(0, 0, W, 86);
  fit(x, 'RAGGING IS', W / 2, 30, W - 30, `800 30px ${SANS}`, '#fff');
  fit(x, 'STRICTLY PROHIBITED', W / 2, 64, W - 30, `800 30px ${SANS}`, '#fff');
  const L = ['Ragging in any form is a punishable', 'offence under law and UGC regulations.', 'Offenders face suspension, expulsion', 'and police action.'];
  L.forEach((t, i) => fit(x, t, W / 2, 116 + i * 28, W - 30, `600 18px ${SANS}`, '#2b2b2b'));
  x.fillStyle = '#12305e'; x.fillRect(16, H - 92, W - 32, 76);
  fit(x, 'ANTI-RAGGING HELPLINE', W / 2, H - 70, W - 50, `700 17px ${SANS}`, '#f2b632');
  fit(x, '1800-180-5522', W / 2, H - 38, W - 50, `800 30px ${SANS}`, '#fff');
}
function drawPlain(lines, bg, fg, accent = null) {
  return (x, W, H) => {
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    if (accent) { x.fillStyle = accent; x.fillRect(0, 0, W, 8); x.fillRect(0, H - 8, W, 8); }
    const n = lines.length, lh = (H - 20) / n;
    lines.forEach((l, i) => { const [t, s = 1, w = 700] = Array.isArray(l) ? l : [l]; fit(x, t, W / 2, 10 + lh * (i + 0.5), W - 24, `${w} ${Math.round(Math.min(lh * 0.62, 44) * s)}px ${SANS}`, fg); });
  };
}
function drawAssembly(x, W, H) {
  x.fillStyle = '#14803c'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#fff'; x.lineWidth = 6; x.strokeRect(10, 10, W - 20, H - 20);
  // four arrows pointing at a group of people
  const cx = W / 2, cy = 92;
  x.fillStyle = '#fff';
  for (let k = 0; k < 4; k++) { x.save(); x.translate(cx, cy); x.rotate((k * Math.PI) / 2); x.beginPath(); x.moveTo(0, -30); x.lineTo(-12, -54); x.lineTo(12, -54); x.closePath(); x.fill(); x.fillRect(-4, -72, 8, 20); x.restore(); }
  for (const [dx, s] of [[-12, 1], [0, 1.2], [12, 1]]) { x.beginPath(); x.arc(cx + dx, cy - 8 * s, 5 * s, 0, 7); x.fill(); x.fillRect(cx + dx - 4 * s, cy - 2 * s, 8 * s, 16 * s); }
  fit(x, 'EMERGENCY', W / 2, H - 62, W - 30, `800 26px ${SANS}`, '#fff');
  fit(x, 'ASSEMBLY POINT', W / 2, H - 32, W - 30, `800 26px ${SANS}`, '#fff');
}
function drawMenu(x, W, H) {
  x.fillStyle = '#1f3b2c'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#8a6a3c'; x.lineWidth = 10; x.strokeRect(5, 5, W - 10, H - 10);
  fit(x, "TODAY'S MENU", W / 2, 40, W - 40, `800 30px ${SANS}`, '#fbe7a1');
  const rows = [['BREAKFAST', 'Pongal · Vada · Coconut chutney · Tea'], ['LUNCH', 'Rice · Sambar · Rasam · Poriyal · Curd'], ['SNACKS', 'Samosa · Tea / Coffee'], ['DINNER', 'Chapati · Paneer butter masala · Rice'], ['', 'Non-veg on Wednesdays & Sundays*']];
  let y = 86;
  for (const [k, v] of rows) {
    if (k) fit(x, k, 24, y, 120, `800 17px ${SANS}`, '#f2b632', 'left');
    fit(x, v, k ? 24 : W / 2, y + (k ? 24 : 0), W - 48, `${k ? 600 : 500} ${k ? 18 : 15}px ${SANS}`, '#f4f0e4', k ? 'left' : 'center');
    y += k ? 58 : 30;
  }
}
function drawBank(name, bg, fg, stripe) {
  return (x, W, H) => {
    x.fillStyle = bg; x.fillRect(0, 0, W, H);
    if (stripe) { x.fillStyle = stripe; x.fillRect(0, H - 14, W, 14); }
    fit(x, name, W / 2 - 40, H / 2 - 4, W - 120, `800 ${Math.round(H * 0.42)}px ${SANS}`, fg);
    x.fillStyle = fg; rr(x, W - 92, 14, 78, H - 42, 8); x.fill();
    fit(x, 'ATM', W - 53, H / 2 - 7, 66, `800 ${Math.round(H * 0.34)}px ${SANS}`, bg);
  };
}
function drawCross(x, W, H) {
  x.fillStyle = '#0d1a10'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#25c25a';
  const a = W * 0.18; x.fillRect(W / 2 - a, H * 0.12, a * 2, H * 0.76); x.fillRect(W * 0.12, H / 2 - a, W * 0.76, a * 2);
}

// ------------------------------------------------------------------ content (facts from vit.ac.in building pages)
const DIRECTORIES = {
  'Silver Jubilee Tower': { title: 'SILVER JUBILEE TOWER', sub: 'SJT · GROUND + 8 FLOORS · OPENED 29.09.2009', rows: [['SCOPE', 'School of Computer Science & Engg.'], ['SCORE', 'School of Computer Science, Engg. & IS'], ['OFFICE', 'Academic Office · COE Office'], ['4F', 'Homi Bhabha Gallery'], ['6F', 'Sarojini Naidu Gallery'], ['8F', 'Bhagat Singh Gallery'], ['G', "Domino's · Lift lobby"]], foot: 'WEAR YOUR ID CARD · PLEASE QUEUE FOR THE LIFTS' },
  'Technology Tower': { title: 'TECHNOLOGY TOWER', sub: 'TT · GROUND + 7 FLOORS · TT ANNEXE', rows: [['SELECT', 'School of Electrical Engineering'], ['SENSE', 'School of Electronics Engineering'], ['SAS', 'School of Advanced Sciences'], ['SSL', 'School of Social Sciences & Languages'], ['GF', 'Ambedkar Auditorium · Shakespeare Gallery'], ['2F', 'VOC Gallery'], ['7F', 'Kamaraj Auditorium']], foot: 'WEAR YOUR ID CARD · FOLLOW THE DRESS CODE' },
  'Main Building': { title: 'DR. M.G.R. BLOCK', sub: 'MAIN BUILDING · BASEMENT + G + 3', rows: [['CHAN', "Chancellor's Office"], ['ADM', 'Admissions Office'], ['FIN', 'Finance Office'], ['IR', 'International Relations'], ['GF', 'Channa Reddy Auditorium'], ['2F', 'Rajaji Hall']], foot: 'VISITORS PLEASE REPORT AT THE RECEPTION' },
  'Sir M. Visvesvaraya Block': { title: 'SIR M. VISVESVARAYA BLOCK', sub: 'SMV · "THE HEXAGON" · OPENED 20.09.1998', rows: [['SBST', 'School of Bio Sciences & Technology'], ['LABS', 'Chemistry & Biotechnology Labs'], ['', 'Classrooms · Faculty Cabins']], foot: 'LAB COATS MANDATORY IN LABS' },
  'G. D. Naidu Block': { title: 'G.D. NAIDU BLOCK', sub: 'GDN · WORKSHOPS · LABS · CLASSROOMS', rows: [['WS', 'Workshop cum Laboratory'], ['ARC', 'Automotive Research Centre'], ['NSS', 'National Service Scheme Office'], ['', 'Canteen · Xerox · ATM nearby']], foot: 'SAFETY SHOES IN THE WORKSHOP' },
  'Pearl Research Park': { title: 'PEARL RESEARCH PARK', sub: 'PRP · LOWER GROUND + G + 7 · BLOCKS A–F', rows: [['LABS', 'Computer · Physics · Chemistry · Biotech Labs'], ['5–6F', 'Agriculture (VAIAL)'], ['B04', 'Gallery B04 – B07'], ['CAFE', 'Cafeteria · Stationery · Xerox'], ['SW', "PRP Annex: Office of Students' Welfare"], ['', 'Opened 1 February 2023']], foot: 'WEAR YOUR ID CARD AT ALL TIMES' },
  'Mahatma Gandhi Block': { title: 'GANDHI BLOCK', sub: 'MGB · LG · UG · 1 · MEZZANINE · 2', rows: [['ARCH', 'V-SPARC · School of Architecture'], ['DES', 'V-SIGN · School of Design'], ['AUDI', 'Era Sezhiyan Auditorium'], ['LG', 'Food Court'], ['', 'IGBC Platinum rated green building']], foot: 'STUDIOS OPEN TILL LATE · KEEP IT TIDY' },
  'CDMM Building': { title: 'CDMM', sub: 'CENTRE FOR DISASTER MITIGATION & MANAGEMENT', rows: [['CDMM', 'Disaster Research Lab'], ['', 'Classrooms · Smart Classrooms'], ['', 'Research Labs · Faculty Cabins']], foot: 'WEAR YOUR ID CARD AT ALL TIMES' },
  'Periyar E.V.R. Central Library': { title: 'CENTRAL LIBRARY', sub: 'PERIYAR E.V.R. CENTRAL LIBRARY', rows: [['MON', 'Mon – Fri  7:30 AM – 12:30 AM'], ['SAT', 'Sat, Sun & holidays: shorter hours'], ['ID', 'Biometric entry · RFID self check-out'], ['', 'Discussion rooms on request']], foot: 'SILENCE PLEASE · NO FOOD INSIDE' },
};
const BANKS = {
  'Indian Bank': ['INDIAN BANK', '#1c3f94', '#ffffff', '#f2a900'],
  'HDFC Bank': ['HDFC BANK', '#004c8f', '#ffffff', '#ed232a'],
  '': ['ATM · 24 HRS', '#2f6f4f', '#ffffff', '#f2c14e'],
};
// The battery-car stops served by vehicles.js (same coordinates).
const BC_STOPS = [['Main Gate', -463, 355], ['SMV · Foodys', -250, 345], ['Technology Tower', -79, 190], ['Silver Jubilee Tower', 395, 130], ['Pearl Research Park', 659, 110], ['Library · Woodys', -330, 252], ['Main Subway', -207, 70], ['J · H Block', -200, -60], ['D · E Block', -60, -90]];
const CLOTHES = ['#2b5fa8', '#c23b3b', '#f4f4f0', '#3a8f5c', '#f2c14e', '#6a4fa3', '#222222', '#e07a3f', '#9fc3e8', '#e8a0b4', '#3b4a6b', '#f7f1e3'];

// ================================================================== the layer
export default async function details(ctx) {
  const { scene, world, data } = ctx;
  const r = rng(hashStr('vit-details'));
  const solids = [], glows = [], boards = [];
  const atlas = new Atlas(2048);
  const stats = {};
  const count = (k, n = 1) => { stats[k] = (stats[k] || 0) + n; };
  const where = {}; // kind → [[x, z]…], exposed on window.__vit.details for debugging / screenshots
  const at = (k, x, z) => (where[k] ||= []).push([Math.round(x), Math.round(z)]);

  const add = (g, color, m) => { g = paint(g, color); if (m) g.applyMatrix4(m); solids.push(g); return g; };
  const box = (w, h, d, color, x, y, z, m) => add(new THREE.BoxGeometry(w, h, d).translate(x, y, z), color, m);
  const cyl = (rt, rb, h, seg, color, x, y, z, m) => add(new THREE.CylinderGeometry(rt, rb, h, seg).translate(x, y, z), color, m);
  const glow = (g, color, m) => { g = paint(g, color); if (m) g.applyMatrix4(m); glows.push(g); };
  const board = (it, w, h, m) => boards.push(atlas.quad(it, w, h, m));
  const _up = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
  const rod = (a, b2, rad, color, m) => { // a cylinder from point a to point b2 (local coords of m)
    _d.set(b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]); const L = _d.length(); _d.normalize();
    const g = new THREE.CylinderGeometry(rad, rad, L, 5).translate(0, L / 2, 0);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(_up, _d), new THREE.Vector3(1, 1, 1)));
    return add(g, color, m);
  };
  const collider = (x, z, rad) => world.addCircleCollider(x, z, rad);

  // ---- spatial helpers
  const named = world.named || [];
  const byName = (n) => named.find((b) => b.display === n);
  const roadClear = (x, z, rad) => {
    for (const rd of world.roadGrid.query(x, z, rad + 8)) if (distToPolyline(x, z, rd.pts) < rd.w / 2 + rad) return false;
    return true;
  };
  const inBuilding = (x, z, rad) => {
    for (const b of world.buildingGrid.query(x, z, rad + 1)) {
      if (pointInPoly(x, z, b.pts)) return true;
      for (let i = 0; i < b.pts.length; i++) { const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length]; if (closestOnSeg(x, z, p[0], p[1], q[0], q[1])[3] < rad * rad) return true; }
    }
    return false;
  };
  const claimed = [];
  const isFree = (x, z, rad, { road = true } = {}) => {
    if (inBuilding(x, z, rad)) return false;
    if (road && !roadClear(x, z, rad)) return false;
    for (const c of world.extraColliders.query(x, z, rad + 1)) if (Math.hypot(c.x - x, c.z - z) < c.r + rad) return false;
    for (const c of claimed) if (Math.hypot(c[0] - x, c[1] - z) < c[2] + rad) return false;
    for (const w of world.waters) if (pointInPoly(x, z, w.pts)) return false;
    return true;
  };
  const claim = (x, z, rad) => claimed.push([x, z, rad]);
  // nearest façade of any building within maxD: point on wall, outward normal, along-wall direction
  const facade = (x, z, maxD = 14, filter = null) => {
    let best = null;
    for (const b of world.buildingGrid.query(x, z, maxD)) {
      if (filter && !filter(b)) continue;
      const ccw = signedArea(b.pts) > 0 ? 1 : -1;
      for (let i = 0; i < b.pts.length; i++) {
        const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (L < 2.5) continue;
        const c = closestOnSeg(x, z, p[0], p[1], q[0], q[1]); const d = Math.sqrt(c[3]);
        if (d > maxD || (best && d >= best.d)) continue;
        let nx = (-(q[1] - p[1]) / L) * -ccw, nz = ((q[0] - p[0]) / L) * -ccw;
        if (pointInPoly(c[0] + nx * 0.4, c[1] + nz * 0.4, b.pts)) { nx = -nx; nz = -nz; }
        best = { x: c[0], z: c[1], nx, nz, ax: (q[0] - p[0]) / L, az: (q[1] - p[1]) / L, L, t: c[2], b, d };
      }
    }
    return best;
  };
  // a spot beside a building entrance: try along-façade offsets on both sides, `out` metres in front
  const besideEntrance = (b, offsets, out, rad) => {
    const e = b.entrance; if (!e) return null;
    const ax = -e.nz, az = e.nx;
    for (const o of offsets) for (const s of [1, -1]) {
      const x = e.mx + ax * o * s + e.nx * out, z = e.mz + az * o * s + e.nz * out;
      if (isFree(x, z, rad)) return { x, z, nx: e.nx, nz: e.nz, ax, az };
    }
    return null;
  };
  // last resort: any free spot in front of the entrance within ~16 m
  const nearEntrance = (b, rad) => {
    const e = b.entrance; if (!e) return null;
    const ax = -e.nz, az = e.nx;
    for (let d = 3; d < 17; d += 1.5) for (let k = -4; k <= 4; k++) {
      const a = (k / 4) * 1.2, ca = Math.cos(a), sa = Math.sin(a);
      const x = e.mx + (e.nx * ca + ax * sa) * d, z = e.mz + (e.nz * ca + az * sa) * d;
      if (isFree(x, z, rad)) return { x, z, nx: e.nx, nz: e.nz, ax, az };
    }
    return null;
  };

  // ---- shared prototypes
  const standBoard = (x, z, nx, nz, it, w, h, { legH = 0.8, frame = '#2a2a2a' } = {}) => {
    const m = M(x, 0, z, yawTo(nx, nz));
    box(0.07, legH + h, 0.07, frame, -w / 2 + 0.06, (legH + h) / 2, -0.05, m);
    box(0.07, legH + h, 0.07, frame, w / 2 - 0.06, (legH + h) / 2, -0.05, m);
    box(w + 0.08, h + 0.08, 0.05, frame, 0, legH + h / 2, -0.04, m);
    board(it, w, h, M(0, legH + h / 2, -0.01).premultiply(m));
    collider(x, z, Math.max(0.35, w * 0.3)); claim(x, z, w * 0.6);
  };

  // =============================================================== 1. academic floor directories (+ library silence)
  for (const [name, d] of Object.entries(DIRECTORIES)) {
    const b = byName(name); if (!b?.entrance) continue;
    const pw = Math.min(10, b.entrance.len * 0.4) / 2;
    const s = besideEntrance(b, [pw + 1.6, pw + 3.2, pw + 5, pw + 7, pw + 10], 2.6, 0.8) || besideEntrance(b, [pw + 1.6, pw + 3.2, pw + 5, pw + 7, pw + 10, pw + 13], 1.5, 0.7) || nearEntrance(b, 0.8);
    if (!s) { console.info('details: no room for the directory at', name); continue; }
    const it = atlas.item('dir-' + name, 384, 128 + d.rows.length * 38 + (d.foot ? 66 : 20), drawDirectory(d));
    standBoard(s.x, s.z, s.nx, s.nz, it, 1.4, (1.4 * it.h) / it.w, { legH: 0.5, frame: '#1b2433' });
    count('directories'); at('directory', s.x, s.z);
  }
  const lib = byName('Periyar E.V.R. Central Library');
  if (lib?.entrance) {
    const pw = Math.min(10, lib.entrance.len * 0.4) / 2;
    const s = besideEntrance(lib, [pw + 2.5, pw + 4.5, pw + 6.5], 1.8, 0.5);
    if (s) { const it = atlas.item('silence', 320, 140, drawPlain([['SILENCE', 1.05, 800], ['PLEASE', 0.9, 700], ['Library zone · phones on silent', 0.5, 600]], '#f4f0e4', '#12305e', '#12305e')); standBoard(s.x, s.z, s.nx, s.nz, it, 0.9, 0.39, { legH: 1.1 }); count('silenceBoards'); }
  }

  // =============================================================== 2. anti-ragging boards: hostels + Main Gate
  const ragIt = atlas.item('ragging', 300, 300, drawRagging);
  for (const b of named) {
    if (!b.meta?.cat?.startsWith('hostel') || /Mess/.test(b.display) || !b.entrance) continue;
    const pw = Math.min(10, b.entrance.len * 0.4) / 2;
    const s = besideEntrance(b, [pw + 5.5, pw + 8, pw + 11, pw + 3.5], 2.2, 0.6);
    if (!s) continue;
    standBoard(s.x, s.z, s.nx, s.nz, ragIt, 0.95, 0.95, { legH: 0.75 });
    count('raggingBoards'); at('ragging', s.x, s.z);
  }
  const gate = byName('Main Gate');
  if (gate) {
    for (const [dx, dz] of [[14, -14], [-14, -14], [18, -10], [-18, -10], [10, -20]]) {
      const x = gate.c[0] + dx, z = gate.c[1] + dz;
      if (!isFree(x, z, 0.7)) continue;
      standBoard(x, z, 0, 1, ragIt, 1.1, 1.1, { legH: 0.8 }); count('raggingBoards'); break;
    }
  }

  // =============================================================== 3. Dr. M.G.R. statue in MB's courtyard, 40-years pillar by GDN
  const mb = byName('Main Building');
  if (mb?.holes?.length) {
    // the larger courtyard
    const hole = mb.holes.slice().sort((a, b2) => Math.abs(signedArea(b2)) - Math.abs(signedArea(a)))[0];
    let cx = 0, cz = 0; for (const p of hole) { cx += p[0]; cz += p[1]; } cx /= hole.length; cz /= hole.length;
    const ped = '#d9d2c3', bronze = '#9a7a3c';
    // the garden at the centre of the building (vit.ac.in): a lawn in each courtyard
    for (const h of mb.holes) {
      const sh = new THREE.Shape(h.map((p) => new THREE.Vector2(p[0], -p[1])));
      add(new THREE.ShapeGeometry(sh).rotateX(-Math.PI / 2).translate(0, 0.05, 0), '#5f9a45');
    }
    box(2.4, 0.4, 2.4, '#bfb6a3', cx, 0.2, cz);
    box(1.6, 1.8, 1.6, ped, cx, 1.3, cz);
    box(1.9, 0.18, 1.9, '#bfb6a3', cx, 2.27, cz);
    // standing figure: white-cap, dark glasses, a raised hand — the familiar M.G.R. pose, in bronze
    const fm = M(cx, 2.36, cz, 0);
    box(0.5, 0.9, 0.32, bronze, 0, 0.45, 0, fm); // legs/dhoti
    box(0.62, 0.8, 0.36, bronze, 0, 1.3, 0, fm); // torso
    add(new THREE.SphereGeometry(0.2, 10, 8).translate(0, 1.92, 0), bronze, fm);
    cyl(0.2, 0.22, 0.2, 10, '#c9b27a', 0, 2.12, 0, fm); // fur cap
    box(0.3, 0.07, 0.05, '#2b2b2b', 0, 1.94, 0.19, fm); // glasses
    add(new THREE.BoxGeometry(0.14, 0.75, 0.14).translate(0, 0.37, 0).applyMatrix4(M(0.38, 1.6, 0, 0, 0, -2.6)), bronze, fm); // raised arm
    box(0.14, 0.7, 0.14, bronze, -0.38, 1.3, 0, fm);
    const it = atlas.item('mgr', 360, 120, drawPlain([['BHARAT RATNA', 0.6, 700], ['Dr. M.G.R.', 1, 800]], '#2b2b2b', '#e8d9a8'));
    board(it, 1.2, 0.4, M(cx, 1.4, cz + 0.81));
    collider(cx, cz, 1.4); count('mgrStatue');
  }
  const gdn = byName('G. D. Naidu Block');
  if (gdn?.entrance) {
    const pw = Math.min(10, gdn.entrance.len * 0.4) / 2;
    const s = besideEntrance(gdn, [pw + 9, pw + 13, pw + 17, pw + 6], 7, 1.6) || besideEntrance(gdn, [pw + 6, pw + 9, pw + 13, pw + 17, pw + 22], 3.2, 1.6) || nearEntrance(gdn, 1.8);
    if (s) {
      const m = M(s.x, 0, s.z, yawTo(s.nx, s.nz));
      box(3.0, 0.35, 3.0, '#9e9789', 0, 0.17, 0, m);
      box(2.2, 0.5, 2.2, '#b7b0a2', 0, 0.6, 0, m);
      add(new THREE.CylinderGeometry(0.42, 0.55, 5.2, 8).translate(0, 3.45, 0), '#8e8a83', m); // granite pillar
      add(new THREE.ConeGeometry(0.46, 0.7, 8).translate(0, 6.4, 0), '#8e8a83', m);
      const it = atlas.item('pillar40', 300, 150, drawPlain([['VIT', 1.1, 800], ['40 YEARS', 0.9, 800], ['Inaugurated 25.01.2025', 0.45, 600]], '#2f2c28', '#e9d9a8'));
      board(it, 0.9, 0.45, M(0, 0.6, 1.11).premultiply(m));
      collider(s.x, s.z, 1.6); claim(s.x, s.z, 2); count('pillar40'); at('pillar40', s.x, s.z);
    }
  }

  // =============================================================== 4. ATM kiosks, pharmacy crosses, xerox / stationery standees
  const atmSeen = [];
  for (const p of data.pois) {
    if (p.kind !== 'atm') continue;
    if (atmSeen.some((q) => Math.hypot(q[0] - p.x, q[1] - p.z) < 4)) continue;
    atmSeen.push([p.x, p.z]);
    let f = facade(p.x, p.z, 8);
    if (f && f.b.a < 25) continue; // tiny buildings are kiosks already
    let spot = null;
    if (!f) {
      // a free-standing kiosk at the POI, its door towards the nearest road
      let nx = 0, nz = 1, bd = 60;
      for (const rd of world.roadGrid.query(p.x, p.z, 40)) for (let i = 1; i < rd.pts.length; i++) { const c = closestOnSeg(p.x, p.z, rd.pts[i - 1][0], rd.pts[i - 1][1], rd.pts[i][0], rd.pts[i][1]); const d = Math.sqrt(c[3]); if (d < bd && d > 0.1) { bd = d; nx = (c[0] - p.x) / d; nz = (c[1] - p.z) / d; } }
      for (let k = 0; k < 10 && !spot; k++) { const x = p.x + Math.cos(k * 1.3) * k * 0.8, z = p.z + Math.sin(k * 1.3) * k * 0.8; if (isFree(x, z, 1.3)) spot = [x - nx, z - nz]; }
      if (!spot) continue;
      f = { nx, nz, L: 99, t: 0.5, ax: -nz, az: nx, x: spot[0], z: spot[1] };
    }
    // slide along the wall until there is room in front
    for (const o of spot ? [] : [0, 2.5, -2.5, 5, -5, 8, -8]) {
      const t = f.t * f.L + o; if (t < 1.3 || t > f.L - 1.3) continue;
      const wx = f.x + f.ax * o, wz = f.z + f.az * o;
      if (isFree(wx + f.nx * 1.1, wz + f.nz * 1.1, 0.9)) { spot = [wx, wz]; break; }
    }
    if (!spot) continue;
    const [bk, bg, fg, stripe] = BANKS[p.name] || BANKS[''];
    const m = M(spot[0] + f.nx * 1.0, 0, spot[1] + f.nz * 1.0, yawTo(f.nx, f.nz));
    box(2.0, 0.12, 2.0, '#9a958c', 0, 0.06, 0, m);
    box(2.0, 2.5, 0.08, '#e9e6df', 0, 1.25, -0.96, m); // back (against the wall)
    box(0.08, 2.5, 2.0, '#e9e6df', -0.96, 1.25, 0, m);
    box(0.08, 2.5, 2.0, '#e9e6df', 0.96, 1.25, 0, m);
    box(2.1, 0.08, 2.1, '#d8d3c8', 0, 2.54, 0, m);
    box(1.84, 1.95, 0.03, '#7fa6b8', 0, 1.1, 0.97, m); // glass door
    box(0.6, 1.5, 0.5, '#3c4a57', 0, 0.75, -0.6, m); // the machine
    box(0.44, 0.3, 0.02, '#9fd1ff', 0, 1.25, -0.34, m);
    box(0.5, 0.42, 0.3, '#f4f4f0', 0.7, 2.25, -0.75, m); // AC unit
    const it = atlas.item('bank-' + bk, 420, 90, drawBank(bk, bg, fg, stripe));
    board(it, 2.0, 0.43, M(0, 2.82, 1.0).premultiply(m));
    box(2.06, 0.5, 0.06, bg, 0, 2.82, 0.96, m);
    glow(new THREE.PlaneGeometry(1.7, 0.08).translate(0, 2.5, 1.0), '#fff6dc', m);
    collider(spot[0] + f.nx * 1.0, spot[1] + f.nz * 1.0, 1.1); claim(spot[0] + f.nx * 1.0, spot[1] + f.nz * 1.0, 1.4);
    count('atms'); at('atm', spot[0], spot[1]);
  }
  // green-cross lightboxes at pharmacies and the health centre
  const crossIt = atlas.item('cross', 96, 96, drawCross);
  const pharm = data.pois.filter((p) => p.kind === 'pharmacy').map((p) => [p.x, p.z]);
  const hc = byName('Health Centre'); if (hc?.entrance) pharm.push([hc.entrance.mx + hc.entrance.nx * 0.5, hc.entrance.mz + hc.entrance.nz * 0.5]);
  for (const [x, z] of pharm) {
    const f = facade(x, z, 15); if (!f) continue;
    const h = Math.min((f.b.h || 3.4) - 0.4, 3.4);
    const m = M(f.x + f.nx * 0.55, h, f.z + f.nz * 0.55, yawTo(f.ax, f.az)); // sticks out sideways from the wall
    box(0.08, 0.08, 0.5, '#444', 0, h, 0, M(f.x + f.nx * 0.25, 0, f.z + f.nz * 0.25, yawTo(f.nx, f.nz)));
    box(0.7, 0.7, 0.14, '#1d1d1d', 0, 0, 0, m);
    board(crossIt, 0.62, 0.62, M(0, 0, 0.075).premultiply(m));
    board(crossIt, 0.62, 0.62, M(0, 0, -0.075, Math.PI).premultiply(m));
    glow(new THREE.PlaneGeometry(0.5, 0.5).translate(0, 0, 0.08), '#2bd463', m);
    glow(new THREE.PlaneGeometry(0.5, 0.5).rotateY(Math.PI).translate(0, 0, -0.08), '#2bd463', m);
    count('pharmacyCrosses'); at('cross', f.x, f.z);
  }
  // A-frame standees outside the xerox and stationery shops
  const STANDEE = {
    copyshop: ['XEROX', 'PRINTOUTS · SPIRAL BINDING', 'LAMINATION · SCANNING', '#ffd23f', '#1d1d1d'],
    stationery: ['STATIONERY', 'RECORD NOTEBOOKS', 'LAB COATS · GRAPH SHEETS', '#1f6fb2', '#ffffff'],
    books: ['BOOKS', 'LAB MANUALS · RECORDS', 'CALCULATORS · DRAFTERS', '#2a8f5a', '#ffffff'],
  };
  const shopPts = data.pois.filter((p) => STANDEE[p.kind]).map((p) => ({ x: p.x, z: p.z, kind: p.kind }));
  const balaji = byName('Balaji Book Stores'); if (balaji) shopPts.push({ x: balaji.c[0], z: balaji.c[1], kind: 'books' });
  for (const sp of shopPts) {
    const f = facade(sp.x, sp.z, 16); if (!f) continue;
    const [t1, t2, t3, bg, fg] = STANDEE[sp.kind];
    const it = atlas.item('standee-' + sp.kind, 200, 280, drawPlain([[t1, 1.1, 800], [t2, 0.42, 700], [t3, 0.42, 700]], bg, fg, fg));
    let placed = false;
    for (const o of [1.8, -1.8, 3.2, -3.2, 0.6]) {
      const x = f.x + f.ax * o + f.nx * 1.6, z = f.z + f.az * o + f.nz * 1.6;
      if (!isFree(x, z, 0.45)) continue;
      const m = M(x, 0, z, yawTo(f.nx, f.nz));
      for (const s of [1, -1]) {
        const pm = M(0, 0, 0, s > 0 ? 0 : Math.PI).premultiply(m); // the two leaves lean on each other
        const lm = M(0, 0.5, 0).premultiply(M(0, 0, 0.26, 0, -0.27)).premultiply(pm);
        box(0.6, 1.0, 0.03, '#3a3a3a', 0, 0, -0.02, lm);
        board(it, 0.56, 0.78, M(0, 0.03, 0.001).premultiply(lm));
      }
      collider(x, z, 0.4); claim(x, z, 0.6); placed = true; break;
    }
    if (placed) { count('standees'); at('standee', f.x, f.z); }
  }

  // =============================================================== 5. PRP block-entrance plates (OSM entrance refs)
  const feats = data.features || [];
  const prp = byName('Pearl Research Park');
  for (const fe of feats) {
    if (fe.kind !== 'entrance' || !fe.ref) continue;
    const f = facade(fe.x, fe.z, 8, (b) => b === prp); if (!f) continue;
    const blk = fe.ref[0];
    const it = atlas.item('prp-' + fe.ref, 260, 160, drawPlain([['PRP', 0.55, 700], [`BLOCK ${blk}`, 1, 800], [`ENTRANCE ${fe.ref}${fe.type === 'main' ? ' · MAIN' : ''}`, 0.45, 700]], '#12305e', '#ffffff', '#f2b632'));
    for (const s of [1, -1]) {
      const x = f.x + f.ax * s * 2.6, z = f.z + f.az * s * 2.6;
      board(it, 1.1, 0.68, M(x + f.nx * 0.06, 3.0, z + f.nz * 0.06, yawTo(f.nx, f.nz)));
      box(1.18, 0.76, 0.04, '#0b1d3a', 0, 0, -0.03, M(x + f.nx * 0.06, 3.0, z + f.nz * 0.06, yawTo(f.nx, f.nz)));
    }
    count('prpPlates');
  }

  const NAMED_GATES = EXTRA_PLACES.filter((p) => p.model?.type === 'gate');
  // =============================================================== 6. telescope, wells, assembly points, hydrant, gates
  for (const fe of feats) {
    if (fe.kind === 'telescope') {
      // the dish (OSM: radio telescope, metal, ~8.5 m across), tilted up toward the southern sky
      let rad = 4.2; if (fe.pts) { rad = 0; for (const p of fe.pts) rad = Math.max(rad, Math.hypot(p[0] - fe.x, p[1] - fe.z)); rad = Math.min(5, rad); }
      const m = M(fe.x, 0, fe.z, 0);
      box(2.2, 0.4, 2.2, '#b9b4aa', 0, 0.2, 0, m);
      cyl(0.35, 0.5, 3.0, 10, '#c9ccd0', 0, 1.9, 0, m);
      box(1.2, 0.8, 1.0, '#c9ccd0', 0, 3.6, 0, m);
      const dm = M(0, 3.9 + rad * 0.15, 0, 0, 0.6).premultiply(m); // tilt towards the southern sky
      // a parabolic bowl (two lathes so both faces render), three feed legs and the feed horn at the focus
      const prof = []; for (let k = 0; k <= 8; k++) { const q = (k / 8) * rad; prof.push(new THREE.Vector2(Math.max(0.01, q), 0.3 * rad * (q / rad) ** 2)); }
      add(new THREE.LatheGeometry(prof, 28), '#eceef0', dm);
      add(new THREE.LatheGeometry(prof.slice().reverse(), 28).translate(0, -0.03, 0), '#a9aeb4', dm);
      for (let k = 0; k < 3; k++) { const a2 = (k / 3) * Math.PI * 2 + 0.5; rod([Math.cos(a2) * rad * 0.92, 0.2 * rad, Math.sin(a2) * rad * 0.92], [0, rad * 1.05, 0], 0.045, '#8d9298', dm); }
      cyl(0.18, 0.18, 0.4, 8, '#5b6066', 0, rad * 1.1, 0, dm);
      collider(fe.x, fe.z, 1.6); count('telescope');
    } else if (fe.kind === 'water_well' && fe.pts) {
      // an open well: stone parapet ring, dark water, and a little pump on the rim
      let rad = 0; for (const p of fe.pts) rad += Math.hypot(p[0] - fe.x, p[1] - fe.z); rad /= fe.pts.length;
      const m = M(fe.x, 0, fe.z);
      const ring = new THREE.CylinderGeometry(rad, rad, 0.9, 24, 1, true).translate(0, 0.45, 0);
      add(ring, '#a39d90', m);
      add(new THREE.CylinderGeometry(rad - 0.35, rad - 0.35, 0.9, 24, 1, true).translate(0, 0.45, 0).scale(-1, 1, 1), '#8f897c', m);
      add(new THREE.RingGeometry(rad - 0.35, rad, 24).rotateX(-Math.PI / 2).translate(0, 0.9, 0), '#b8b2a5', m);
      add(new THREE.CircleGeometry(rad - 0.35, 24).rotateX(-Math.PI / 2).translate(0, 0.15, 0), '#24403a', m);
      box(0.8, 0.6, 0.6, '#3b6aa0', rad + 0.6, 0.3, 0, m);
      add(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6).rotateZ(Math.PI / 2).translate(rad - 0.2, 0.75, 0), '#555555', m);
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; world.addCircleCollider(fe.x + Math.cos(a) * rad, fe.z + Math.sin(a) * rad, 0.4); }
      count('wells');
    } else if (fe.kind === 'assembly_point') {
      let x = fe.x, z = fe.z;
      if (!isFree(x, z, 0.4)) { let ok = false; for (let k = 0; k < 12 && !ok; k++) { const a = k * 0.52, d = 2 + k * 0.4; if (isFree(fe.x + Math.cos(a) * d, fe.z + Math.sin(a) * d, 0.4)) { x = fe.x + Math.cos(a) * d; z = fe.z + Math.sin(a) * d; ok = true; } } if (!ok) continue; }
      // face the nearest road
      let nx = 0, nz = 1, bd = 60;
      for (const rd of world.roadGrid.query(x, z, 40)) for (let i = 1; i < rd.pts.length; i++) { const c = closestOnSeg(x, z, rd.pts[i - 1][0], rd.pts[i - 1][1], rd.pts[i][0], rd.pts[i][1]); const d = Math.sqrt(c[3]); if (d < bd && d > 0.1) { bd = d; nx = (c[0] - x) / d; nz = (c[1] - z) / d; } }
      const it = atlas.item('assembly', 240, 260, drawAssembly);
      const m = M(x, 0, z, yawTo(nx, nz));
      cyl(0.04, 0.04, 2.6, 6, '#7d7d7d', 0, 1.3, -0.03, m);
      box(0.76, 0.82, 0.03, '#0f5f2c', 0, 2.15, -0.01, m);
      board(it, 0.72, 0.78, M(0, 2.15, 0.006).premultiply(m));
      collider(x, z, 0.25); claim(x, z, 0.6); count('assemblyPoints'); at('assembly', x, z);
    } else if (fe.kind === 'fire_hydrant') {
      const m = M(fe.x, 0, fe.z);
      cyl(0.16, 0.18, 0.75, 10, '#c62828', 0, 0.375, 0, m);
      add(new THREE.SphereGeometry(0.17, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.75, 0), '#c62828', m);
      for (const s of [1, -1]) add(new THREE.CylinderGeometry(0.07, 0.07, 0.18, 8).rotateZ(Math.PI / 2).translate(s * 0.2, 0.52, 0), '#b0b0b0', m);
      collider(fe.x, fe.z, 0.25); count('hydrants');
    } else if (fe.kind === 'gate') {
      const mg = byName('Main Gate');
      if (mg && Math.hypot(mg.c[0] - fe.x, mg.c[1] - fe.z) < 45) continue; // landmarks.js draws the Main Gate
      if (NAMED_GATES.some((g) => Math.hypot(g.x - fe.x, g.z - fe.z) < 16)) continue; // section 10 draws a numbered arch here
      let ax, az, half, cx = fe.x, cz = fe.z;
      if (fe.pts) {
        const a = fe.pts[0], b = fe.pts[fe.pts.length - 1];
        half = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2; ax = (b[0] - a[0]) / (2 * half); az = (b[1] - a[1]) / (2 * half);
        cx = (a[0] + b[0]) / 2; cz = (a[1] + b[1]) / 2;
      } else {
        // a gate node sits on a road or path: span it
        let best = null, bd = 12;
        for (const rd of world.roadGrid.query(fe.x, fe.z, 12)) for (let i = 1; i < rd.pts.length; i++) { const p = rd.pts[i - 1], q = rd.pts[i]; const c = closestOnSeg(fe.x, fe.z, p[0], p[1], q[0], q[1]); const d = Math.sqrt(c[3]); if (d < bd) { bd = d; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); best = { c, dx: (q[0] - p[0]) / L, dz: (q[1] - p[1]) / L, w: rd.w }; } }
        if (!best) continue;
        cx = best.c[0]; cz = best.c[1]; ax = -best.dz; az = best.dx; half = Math.max(1.4, best.w / 2 + 0.3);
      }
      const m = M(cx, 0, cz, Math.atan2(az, -ax) + Math.PI); // local +x along the gate line
      const loc = (u) => [cx + ax * u, cz + az * u];
      for (const s of [1, -1]) {
        box(0.55, 2.4, 0.55, '#d9cfb8', s * (half + 0.28), 1.2, 0, m);
        box(0.68, 0.14, 0.68, '#b9ab8e', s * (half + 0.28), 2.47, 0, m);
        const [px, pz] = loc(s * (half + 0.28)); collider(px, pz, 0.4);
      }
      const leaf = half; // two leaves, each spanning half the opening
      for (const s of [1, -1]) {
        // open gates swing back against the wall; locked ones are shut
        const ang = fe.locked ? 0 : s * 1.35;
        const hinge = M(s * half, 0, 0, ang).premultiply(m);
        const lm = M(-s * leaf / 2, 0, 0).premultiply(hinge);
        box(leaf, 0.08, 0.06, '#2f3a40', 0, 0.25, 0, lm);
        box(leaf, 0.08, 0.06, '#2f3a40', 0, 1.85, 0, lm);
        for (let k = 0; k <= Math.floor(leaf / 0.18); k++) box(0.035, 1.7, 0.035, '#3a464d', -leaf / 2 + k * 0.18, 1.05, 0, lm);
        if (fe.locked) { const [lx, lz] = loc(s * half / 2); collider(lx, lz, half / 2); }
      }
      if (fe.ref) {
        const it = atlas.item('gate-' + fe.ref, 160, 100, drawPlain([[`GATE ${fe.ref}`, 1, 800]], '#12305e', '#ffffff', '#f2b632'));
        board(it, 0.5, 0.31, M(half + 0.28, 1.9, 0.29).premultiply(m));
      }
      count('gates'); at('gate', cx, cz);
    }
  }

  // battery-car stop signs on the kerb
  const stopIt = (n) => atlas.item('bcstop-' + n, 300, 150, drawPlain([['BATTERY CAR', 0.5, 800], ['STOP', 1, 800], [n, 0.42, 700]], '#2a8f5a', '#ffffff', '#f2c14e'));
  for (const [n, sx, sz] of BC_STOPS) {
    let best = null, bd = 30;
    for (const rd of world.roadGrid.query(sx, sz, 30)) {
      if (!['service', 'residential', 'unclassified', 'tertiary', 'pedestrian', 'living_street'].includes(rd.type)) continue;
      for (let i = 1; i < rd.pts.length; i++) { const p = rd.pts[i - 1], q = rd.pts[i]; const c = closestOnSeg(sx, sz, p[0], p[1], q[0], q[1]); const d = Math.sqrt(c[3]); if (d < bd) { bd = d; const L = Math.hypot(q[0] - p[0], q[1] - p[1]); best = { c, dx: (q[0] - p[0]) / L, dz: (q[1] - p[1]) / L, w: rd.w }; } }
    }
    if (!best) continue;
    let placed = false;
    for (const along of [0, 3, -3, 6, -6, 9, -9]) for (const s of [1, -1]) {
      if (placed) break;
      const nx = -best.dz * s, nz = best.dx * s;
      const x = best.c[0] + best.dx * along + nx * (best.w / 2 + 0.7), z = best.c[1] + best.dz * along + nz * (best.w / 2 + 0.7);
      if (!isFree(x, z, 0.35, { road: false }) || !roadClear(x, z, 0.3)) continue;
      const m = M(x, 0, z, yawTo(best.dx, best.dz)); // board faces along the road, readable by approaching traffic
      cyl(0.045, 0.045, 2.7, 6, '#d0d0d0', 0, 1.35, 0, m);
      const it = stopIt(n);
      box(0.84, 0.44, 0.03, '#1d5e3b', 0, 2.38, 0, m);
      board(it, 0.8, 0.4, M(0, 2.38, 0.017).premultiply(m));
      board(it, 0.8, 0.4, M(0, 2.38, -0.017, Math.PI).premultiply(m));
      collider(x, z, 0.2); claim(x, z, 0.5); placed = true;
    }
    if (placed) { count('batteryCarStops'); at('stop', best.c[0], best.c[1]); }
  }

  // =============================================================== 7. CCTV at entrances, pots by academic doors
  const camGeo = () => {
    const parts = [];
    parts.push(paint(new THREE.BoxGeometry(0.05, 0.05, 0.32).translate(0, 0, 0.16), '#cfcfcf'));
    parts.push(paint(new THREE.BoxGeometry(0.16, 0.15, 0.36).translate(0, -0.08, 0.38).applyMatrix4(M(0, 0, 0, 0, 0.35)), '#f2f2ef'));
    parts.push(paint(new THREE.BoxGeometry(0.2, 0.03, 0.42).translate(0, 0.01, 0.38).applyMatrix4(M(0, 0, 0, 0, 0.35)), '#d8d8d4'));
    parts.push(paint(new THREE.BoxGeometry(0.1, 0.1, 0.02).translate(0, -0.15, 0.56).applyMatrix4(M(0, 0, 0, 0, 0.35)), '#111111'));
    return mergeGeometries(parts);
  };
  const CAM = camGeo();
  const potGeo = (() => {
    const parts = [];
    parts.push(paint(new THREE.CylinderGeometry(0.28, 0.2, 0.5, 8).translate(0, 0.25, 0), '#b5562d'));
    parts.push(paint(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 8).translate(0, 0.5, 0), '#a14a25'));
    parts.push(paint(new THREE.IcosahedronGeometry(0.38, 0).scale(1, 1.15, 1).translate(0, 0.88, 0), '#3f8f46'));
    parts.push(paint(new THREE.IcosahedronGeometry(0.24, 0).translate(0.14, 1.18, 0.06), '#4fa255'));
    return mergeGeometries(parts);
  })();
  for (const b of named) {
    const e = b.entrance; if (!e || (b.h || 0) < 3.5) continue;
    const cat = b.meta?.cat || '';
    if (!/academic|hostel|landmark|services|sports/.test(cat) || /construction/i.test(b.display)) continue;
    const ax = -e.nz, az = e.nx;
    // two cameras, high on the entrance façade, looking out and slightly inward
    const ch = Math.min(4.3, b.h - 0.6), off = Math.min(e.len / 2 - 1, 7);
    for (const s of [1, -1]) {
      const x = e.mx + ax * s * off + e.nx * 0.05, z = e.mz + az * s * off + e.nz * 0.05;
      const yaw = Math.atan2(e.nx - ax * s * 0.5, e.nz - az * s * 0.5);
      solids.push(CAM.clone().applyMatrix4(M(x, ch, z, yaw)));
      glows.push(paint(new THREE.BoxGeometry(0.03, 0.03, 0.01), '#ff3030').applyMatrix4(M(0.05, -0.2, 0.57).premultiply(M(0, 0, 0, 0, 0.35)).premultiply(M(x, ch, z, yaw))));
      count('cctv');
    }
    // potted plants flanking the door of academic blocks and the library
    if (cat === 'academic' || cat === 'landmark') {
      const pw = Math.min(10, e.len * 0.4) / 2;
      for (const s of [1, -1]) for (let k = 0; k < 3; k++) {
        const along = s * (pw + 0.6 + k * 0.9), x = e.mx + ax * along + e.nx * 0.7, z = e.mz + az * along + e.nz * 0.7;
        if (!isFree(x, z, 0.3, { road: true })) continue;
        solids.push(potGeo.clone().applyMatrix4(M(x, 0, z, r() * 6.28)));
        claim(x, z, 0.35); count('pots');
      }
    }
  }

  // =============================================================== 8. clothes lines on hostel terraces
  const ccwN = (pts) => signedArea(pts) > 0 ? 1 : -1;
  for (const b of named) {
    if (!b.meta?.cat?.startsWith('hostel') || /Mess/.test(b.display) || !b.h) continue;
    const e = b.entrance; if (!e) continue;
    const rb = rng(hashStr(b.id + 'clothes'));
    const ax = -e.nz, az = e.nx; // lines run parallel to the main façade
    let xs = Infinity, xe = -Infinity, zs = Infinity, ze = -Infinity;
    for (const p of b.pts) { xs = Math.min(xs, p[0]); xe = Math.max(xe, p[0]); zs = Math.min(zs, p[1]); ze = Math.max(ze, p[1]); }
    const want = Math.max(2, Math.min(6, Math.round(b.a / 380)));
    const edgeD = (x, z) => { let m = Infinity; for (let i = 0; i < b.pts.length; i++) { const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length]; m = Math.min(m, closestOnSeg(x, z, p[0], p[1], q[0], q[1])[3]); } for (const h of b.holes || []) for (let i = 0; i < h.length; i++) { const p = h[i], q = h[(i + 1) % h.length]; m = Math.min(m, closestOnSeg(x, z, p[0], p[1], q[0], q[1])[3]); } return Math.sqrt(m); };
    const inRoof = (x, z) => pointInPoly(x, z, b.pts) && !(b.holes || []).some((h) => pointInPoly(x, z, h)) && edgeD(x, z) > 1.6;
    let made = 0;
    for (let tries = 0; tries < 80 && made < want; tries++) {
      const cx = xs + rb() * (xe - xs), cz = zs + rb() * (ze - zs);
      const L = 5 + rb() * 3.5;
      // along the main façade, or across it, or along the diagonals (X-shaped blocks)
      const th = Math.atan2(az, ax) + [0, Math.PI / 2, Math.PI / 4, -Math.PI / 4][tries % 4];
      const dx = Math.cos(th), dz = Math.sin(th);
      const p0 = [cx - dx * L / 2, cz - dz * L / 2], p1 = [cx + dx * L / 2, cz + dz * L / 2];
      if (!inRoof(...p0) || !inRoof(...p1) || !inRoof(cx, cz)) continue;
      if (claimed.some((c) => Math.hypot(c[0] - cx, c[1] - cz) < 2.5 && c[2] === -1)) continue;
      claimed.push([cx, cz, -1]);
      const y0 = b.h;
      const m = M(cx, y0, cz, Math.atan2(dz, -dx) + Math.PI); // local +x along the line
      for (const s of [1, -1]) box(0.05, 1.9, 0.05, '#8a8f94', s * L / 2, 0.95, 0, m);
      box(L, 0.015, 0.015, '#d0d0d0', 0, 1.85, 0, m);
      const n = 4 + Math.floor(rb() * 6);
      for (let k = 0; k < n; k++) {
        const u = -L / 2 + 0.4 + ((k + rb() * 0.6) / n) * (L - 0.8);
        const big = rb() < 0.3, w = big ? 0.9 + rb() * 0.5 : 0.4 + rb() * 0.45, h = big ? 0.8 + rb() * 0.4 : 0.5 + rb() * 0.5;
        const col = CLOTHES[Math.floor(rb() * CLOTHES.length)];
        box(w, h, 0.02, col, u, 1.85 - h / 2, 0, M(0, 0, 0, (rb() - 0.5) * 0.25).premultiply(m));
      }
      made++; count('clothesLines');
    }
  }

  // =============================================================== 9. today's menu at the K/L mess
  const mess = named.find((b) => /Mess/.test(b.display || ''));
  if (mess?.entrance) {
    const pw = Math.min(10, mess.entrance.len * 0.4) / 2;
    const s = besideEntrance(mess, [pw + 1.5, pw + 3.5, pw + 6], 1.8, 0.7);
    if (s) { const it = atlas.item('messmenu', 320, 360, drawMenu); standBoard(s.x, s.z, s.nx, s.nz, it, 1.0, 1.125, { legH: 0.7, frame: '#5a4128' }); count('messMenus'); }
  }

  // =============================================================== 10. places from the official Students' Welfare campus map
  // Kiosks, shop fronts, numbered gates, cycle-rent stands, area boards and the shops outside the walls. Positions come
  // from EXTRA_PLACES in places.js (map → OSM affine fit); each spot is nudged to the nearest free ground.
  const railLines = (data.railways || []).filter((rl) => rl.pts?.length > 1).map((rl) => rl.pts);
  const nearRail = (x, z, d) => railLines.some((p) => distToPolyline(x, z, p) < d);
  const nearestRoad = (x, z, maxD = 30, skip = null) => {
    let best = null;
    for (const rd of world.roadGrid.query(x, z, maxD)) {
      if (skip && skip(rd)) continue;
      for (let i = 1; i < rd.pts.length; i++) {
        const p = rd.pts[i - 1], q = rd.pts[i], c = closestOnSeg(x, z, p[0], p[1], q[0], q[1]), d = Math.sqrt(c[3]);
        if (d > maxD || (best && d >= best.d)) continue;
        const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        best = { x: c[0], z: c[1], d, fx: d > 1e-3 ? (c[0] - x) / d : 0, fz: d > 1e-3 ? (c[1] - z) / d : 1, dx: (q[0] - p[0]) / L, dz: (q[1] - p[1]) / L, w: rd.w, rd };
      }
    }
    return best;
  };
  // traffic islands and turning loops are "free" too: reject spots with road on all four sides within 9 m
  const FOOTISH = new Set(['footway', 'steps', 'path', 'pedestrian', 'cycleway']);
  const onCarriageway = (x, z) => { for (const rd of world.roadGrid.query(x, z, 8)) if (!FOOTISH.has(rd.type) && distToPolyline(x, z, rd.pts) < rd.w / 2) return true; return false; };
  const islanded = (x, z) => [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([dx, dz]) => { for (let s = 1; s <= 9; s += 1) if (onCarriageway(x + dx * s, z + dz * s)) return true; return false; });
  const freeNear = (x, z, rad, maxR = 10, opt) => {
    for (let k = 0; k < 60; k++) {
      const a = k * 2.39996, d = k ? Math.sqrt(k / 60) * maxR : 0;
      const px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (isFree(px, pz, rad, opt) && !nearRail(px, pz, 8) && !islanded(px, pz)) return [px, pz];
    }
    return null;
  };
  const faceRoad = (x, z) => { const rd = nearestRoad(x, z, 35); return rd && rd.d > 0.5 ? [rd.fx, rd.fz] : [0, 1]; };
  function drawFascia(name, sub, bg, fg) {
    return (x, W, H) => {
      x.fillStyle = bg; x.fillRect(0, 0, W, H);
      x.fillStyle = fg; x.fillRect(0, 0, W, 5); x.fillRect(0, H - 5, W, 5);
      if (sub) {
        fit(x, name, W / 2, H * 0.38, W - 26, `800 ${Math.round(H * 0.44)}px ${SANS}`, fg);
        x.fillStyle = 'rgba(0,0,0,0.16)'; x.fillRect(0, H * 0.68, W, H * 0.32 - 5);
        fit(x, sub, W / 2, H * 0.83, W - 26, `700 ${Math.round(H * 0.19)}px ${SANS}`, fg);
      } else fit(x, name, W / 2, H / 2 + 2, W - 26, `800 ${Math.round(H * 0.56)}px ${SANS}`, fg);
    };
  }
  function drawGateSign(num, sub) {
    return (x, W, H) => {
      const NAVY = '#1b2f57';
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
      x.strokeStyle = NAVY; x.lineWidth = 10; x.strokeRect(5, 5, W - 10, H - 10);
      fit(x, 'VIT', W / 2, H * 0.25, W - 60, `800 ${Math.round(H * 0.3)}px "DM Serif Display", Georgia, serif`, NAVY);
      x.fillStyle = NAVY; x.fillRect(10, H * 0.47, W - 20, H * 0.53 - 10);
      if (sub) { fit(x, num, W / 2, H * 0.64, W - 50, `800 ${Math.round(H * 0.22)}px ${SANS}`, '#fff'); fit(x, sub, W / 2, H * 0.85, W - 50, `700 ${Math.round(H * 0.1)}px ${SANS}`, '#e6ecf5'); }
      else fit(x, num, W / 2, H * 0.73, W - 50, `800 ${Math.round(H * 0.26)}px ${SANS}`, '#fff');
    };
  }
  const fascia = (o, name) => atlas.item('fx-' + (o.board || name) + (o.sub || '') + o.bg, 420, 110, drawFascia(o.board || name.toUpperCase(), o.sub, o.bg || '#12305e', o.fg || '#ffffff'));
  const awning = (w, y, z0, depth, cols, m) => {
    const n = Math.max(3, Math.round(w / 0.55));
    for (let i = 0; i < n; i++) add(new THREE.BoxGeometry(w / n, 0.04, depth).translate(-w / 2 + (i + 0.5) * w / n, 0, depth / 2), i % 2 ? cols[1] : cols[0], M(0, y, z0, 0, 0.32).premultiply(m));
  };
  const tube = (w, y, z, m) => glow(new THREE.PlaneGeometry(w, 0.06).translate(0, y, z), '#fff6dc', m);

  // a free-standing stall: back + side walls, open counter front, striped awning, name board on top
  const kiosk = (x, z, fx, fz, o, name) => {
    const w = o.w || 3.0, d = o.d || 2.2, h = o.h || 2.5;
    const m = M(x, 0, z, yawTo(fx, fz));
    const wall = o.wall || '#efe6d2', trim = o.trim || '#7b5b3a';
    box(w + 0.3, 0.15, d + 0.3, '#a9a397', 0, 0.075, 0, m);
    box(w, h, 0.12, wall, 0, h / 2, -d / 2 + 0.06, m);
    for (const s of [-1, 1]) box(0.12, h, d, wall, s * (w / 2 - 0.06), h / 2, 0, m);
    box(w - 0.24, 1.0, 0.14, trim, 0, 0.5, d / 2 - 0.07, m);
    box(w + 0.1, 0.06, 0.55, '#d9d2c3', 0, 1.03, d / 2 - 0.02, m);
    box(w, 0.45, 0.12, wall, 0, h - 0.225, d / 2 - 0.06, m);
    box(w - 0.3, h - 1.3, 0.04, '#2d2a26', 0, 1.05 + (h - 1.3) / 2, -d / 2 + 0.14, m); // shelves in the dark
    for (let k = 0; k < 3; k++) box(w - 0.5, 0.05, 0.3, '#c9b48a', 0, 1.35 + k * 0.38, -d / 2 + 0.3, m);
    box(w + 0.5, 0.12, d + 0.5, o.roof || '#8a8f94', 0, h + 0.06, 0.05, m);
    awning(w + 0.2, h - 0.5, d / 2, 0.95, o.awning || [o.bg || '#c0392b', '#f4efe6'], m);
    const it = fascia(o, name), bw = Math.min(w + 0.4, 3.6), bh = (bw * it.h) / it.w;
    box(bw + 0.08, bh + 0.08, 0.06, '#2b2b2b', 0, h + 0.14 + bh / 2, d / 2 - 0.02, m);
    board(it, bw, bh, M(0, h + 0.14 + bh / 2, d / 2 + 0.016).premultiply(m));
    tube(w - 0.5, h - 0.52, d / 2 - 0.12, m);
    collider(x, z, Math.max(w, d) * 0.52); claim(x, z, Math.max(w, d) * 0.75);
  };
  // a shop front set into an existing façade: open shutter, counter, awning, fascia
  const shopFront = (f, o, name) => {
    const w = o.w || 3.4, bh0 = f.b.h || 3.4;
    const m = M(f.x + f.nx * 0.03, 0, f.z + f.nz * 0.03, yawTo(f.nx, f.nz));
    const top = Math.min(2.45, bh0 - 0.9);
    box(w, top, 0.05, '#2b2723', 0, top / 2, 0.02, m);
    box(w + 0.2, 0.2, 0.14, '#8d8d8d', 0, top + 0.1, 0.06, m);
    for (const s of [-1, 1]) box(0.14, top + 0.2, 0.16, '#cfc7b6', s * (w / 2 + 0.07), (top + 0.2) / 2, 0.06, m);
    box(w - 0.3, 0.95, 0.45, o.counter || '#b98a55', 0, 0.475, 0.3, m);
    box(w - 0.2, 0.05, 0.55, '#d9d2c3', 0, 0.97, 0.3, m);
    awning(w + 0.3, top + 0.25, 0.1, 0.9, o.awning || [o.bg || '#c0392b', '#f4efe6'], m);
    const it = fascia(o, name), bw = Math.min(w + 0.6, 4.2), bh = (bw * it.h) / it.w;
    const y = Math.min(top + 0.45 + bh / 2, bh0 - bh / 2 - 0.1);
    box(bw + 0.08, bh + 0.08, 0.06, '#2b2b2b', 0, y, 0.06, m);
    board(it, bw, bh, M(0, y, 0.1).premultiply(m));
    tube(w - 0.6, top - 0.05, 0.12, m);
    const cx = f.x + f.nx * 0.5, cz = f.z + f.nz * 0.5;
    collider(cx, cz, 0.5); claim(cx, cz, w * 0.55);
  };
  // find a façade of `bld` (or any building) near (x, z) with free ground in front; slide along the wall if needed
  const frontSpot = (x, z, bld, w, { road = true } = {}) => {
    const f = facade(x, z, 30, bld ? (b) => b === bld : null);
    if (!f) return null;
    for (const o of [0, 2.5, -2.5, 5, -5, 8, -8, 12, -12]) {
      const t = f.t * f.L + o; if (t < w / 2 + 0.3 || t > f.L - w / 2 - 0.3) continue;
      const wx = f.x + f.ax * o, wz = f.z + f.az * o;
      if (isFree(wx + f.nx * 1.0, wz + f.nz * 1.0, 0.6, { road: false }) && (!road || roadClear(wx + f.nx * 1.0, wz + f.nz * 1.0, 0.4))) return { ...f, x: wx, z: wz };
    }
    return null;
  };
  // a little service cabin: door, window, flat roof, fascia
  const cabin = (x, z, fx, fz, o, name) => {
    const w = o.w || 3.2, d = 2.6, h = 2.7;
    const m = M(x, 0, z, yawTo(fx, fz));
    box(w + 0.3, 0.15, d + 0.3, '#a9a397', 0, 0.075, 0, m);
    box(w, h, d, o.wall || '#ece6da', 0, h / 2, 0, m);
    box(w + 0.4, 0.16, d + 0.4, '#b9b2a4', 0, h + 0.08, 0, m);
    box(0.95, 2.05, 0.05, '#4a5866', -w / 2 + 0.8, 1.03, d / 2 + 0.01, m);
    box(Math.max(0.8, w - 2.1), 1.0, 0.05, '#3c5b75', 0.55, 1.5, d / 2 + 0.01, m);
    box(0.55, 0.4, 0.3, '#f4f4f0', w / 2 - 0.5, h - 0.45, -d / 2 - 0.15, m); // AC unit at the back
    const it = fascia(o, name), bw = Math.min(w, 4.2), bh = (bw * it.h) / it.w;
    box(bw + 0.08, bh + 0.08, 0.06, '#2b2b2b', 0, h + 0.2 + bh / 2, d / 2 - 0.1, m);
    board(it, bw, bh, M(0, h + 0.2 + bh / 2, d / 2 - 0.065).premultiply(m));
    tube(1.2, 2.25, d / 2 + 0.04, m);
    collider(x, z, Math.max(w, d) * 0.55); claim(x, z, Math.max(w, d) * 0.75);
  };
  // the sugarcane-juice cart: crusher with a big flywheel, a bundle of cane, an umbrella
  const caneCart = (x, z, fx, fz, o, name) => {
    const m = M(x, 0, z, yawTo(fx, fz));
    box(2.0, 0.12, 1.1, '#3f6fa8', 0, 0.85, 0, m);
    box(2.0, 0.55, 1.1, '#2f5d91', 0, 0.55, 0, m);
    for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.33, 0.33, 0.08, 14).rotateZ(Math.PI / 2).translate(s * 1.06, 0.33, 0.15), '#2b2b2b', m);
    box(0.08, 0.6, 0.08, '#555', 0, 0.3, -0.45, m);
    box(0.6, 0.55, 0.5, '#7d8288', -0.4, 1.18, 0, m); // crusher body
    for (const s of [-0.12, 0.12]) add(new THREE.CylinderGeometry(0.1, 0.1, 0.55, 10).rotateX(Math.PI / 2).translate(-0.4, 1.2 + s, 0), '#b8bdc2', m);
    add(new THREE.TorusGeometry(0.42, 0.04, 5, 16).rotateY(Math.PI / 2).translate(-0.74, 1.3, 0), '#c62828', m); // flywheel
    for (let k = 0; k < 4; k++) rod([-0.74, 1.3, 0], [-0.74, 1.3 + Math.cos(k * 1.57) * 0.4, Math.sin(k * 1.57) * 0.4], 0.02, '#c62828', m);
    box(0.5, 0.3, 0.5, '#e8e2d2', 0.5, 1.06, 0.1, m); // glasses tray
    for (let k = 0; k < 9; k++) rod([0.95 + (k % 3) * 0.06, 0.15, -0.4 + Math.floor(k / 3) * 0.06], [0.75 + (k % 3) * 0.05, 2.0 + (k % 2) * 0.15, -0.55 + Math.floor(k / 3) * 0.05], 0.025, k % 2 ? '#9db04a' : '#c9b65a', m);
    rod([0.2, 0.9, 0.3], [0.2, 2.6, 0.3], 0.03, '#888', m);
    add(new THREE.ConeGeometry(1.3, 0.5, 10, 1, true).translate(0.2, 2.75, 0.3), '#f2c14e', m);
    const it = fascia(o, name), bw = 1.9, bh = (bw * it.h) / it.w;
    board(it, bw, bh, M(0, 0.6, 0.56).premultiply(m));
    collider(x, z, 1.1); claim(x, z, 1.6);
  };
  // a cycle-rent stand: rail, a row of cycles, a sign on two posts
  const bikeGeo = (() => {
    const parts = [];
    const wheel = (zc) => parts.push(paint(new THREE.TorusGeometry(0.33, 0.025, 4, 14).rotateY(Math.PI / 2).translate(0, 0.35, zc), '#1d1d1d'));
    wheel(-0.52); wheel(0.52);
    const bar2 = (a, b2, rad, col) => { _d.set(b2[0] - a[0], b2[1] - a[1], b2[2] - a[2]); const L = _d.length(); _d.normalize(); const g = new THREE.CylinderGeometry(rad, rad, L, 4).translate(0, L / 2, 0); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...a), new THREE.Quaternion().setFromUnitVectors(_up, _d), new THREE.Vector3(1, 1, 1))); parts.push(paint(g, col)); };
    const F = '#2a6fb5';
    bar2([0, 0.35, -0.52], [0, 0.85, -0.12], 0.022, F); bar2([0, 0.35, -0.52], [0, 0.45, 0.05], 0.022, F);
    bar2([0, 0.45, 0.05], [0, 0.85, -0.12], 0.022, F); bar2([0, 0.85, -0.12], [0, 0.88, 0.38], 0.022, F);
    bar2([0, 0.45, 0.05], [0, 0.88, 0.38], 0.022, F); bar2([0, 0.35, 0.52], [0, 1.0, 0.4], 0.022, F);
    parts.push(paint(new THREE.BoxGeometry(0.1, 0.05, 0.24).translate(0, 0.93, -0.14), '#222'));
    parts.push(paint(new THREE.BoxGeometry(0.5, 0.03, 0.03).translate(0, 1.0, 0.4), '#333'));
    return mergeGeometries(parts);
  })();
  const cycleStand = (x, z, fx, fz, name) => {
    const m = M(x, 0, z, yawTo(fx, fz)); // rail runs along local x, cycles point along local z
    box(6.4, 0.08, 1.8, '#a9a397', 0, 0.04, 0, m);
    for (const s of [-1, 1]) box(0.06, 0.7, 0.06, '#8d949b', s * 3.0, 0.35, -0.55, m);
    box(6.1, 0.05, 0.05, '#8d949b', 0, 0.68, -0.55, m);
    for (let k = 0; k < 7; k++) { if (r() < 0.2) continue; solids.push(bikeGeo.clone().applyMatrix4(M(-2.7 + k * 0.9, 0, -0.1, (r() - 0.5) * 0.08).premultiply(m))); }
    const it = atlas.item('cyclerent', 420, 110, drawFascia('CYCLE RENT', 'PER HOUR · ID CARD', '#2a8f5a', '#ffffff'));
    const bw = 1.8, bh = (bw * it.h) / it.w;
    for (const s of [-1, 1]) box(0.06, 2.3, 0.06, '#59606a', 3.4 + s * 0.85, 1.15, 0.5, m);
    box(bw + 0.08, bh + 0.08, 0.05, '#1f5e3c', 3.4, 2.05, 0.48, m);
    board(it, bw, bh, M(3.4, 2.05, 0.51).premultiply(m));
    board(it, bw, bh, M(3.4, 2.05, 0.45, Math.PI).premultiply(m));
    for (let k = -2; k <= 2; k++) { const [wx, wz] = [x + Math.cos(yawTo(fx, fz)) * k * 1.4, z - Math.sin(yawTo(fx, fz)) * k * 1.4]; collider(wx, wz, 0.55); }
    claim(x, z, 3.6);
  };
  // a numbered gate: two cream pillars with navy bands, a beam, the map-style VIT / GATE board both sides, a booth
  const gateArch = (cx, cz, ax, az, half, num, sub) => {
    const m = M(cx, 0, cz, Math.atan2(az, -ax) + Math.PI); // local +x along the gate line
    const STONE = '#efe4cc', NAVY = '#243252';
    for (const s of [-1, 1]) {
      const px = s * (half + 0.45);
      box(1.2, 0.3, 1.2, '#cfc3aa', px, 0.15, 0, m);
      box(0.9, 5.2, 0.9, STONE, px, 2.75, 0, m);
      box(0.94, 1.6, 0.94, NAVY, px, 2.2, 0, m);
      box(1.1, 0.22, 1.1, '#e2d4b6', px, 5.4, 0, m);
      collider(cx + ax * px, cz + az * px, 0.65);
    }
    box(2 * half + 1.8, 0.7, 0.8, STONE, 0, 4.95, 0, m);
    for (const f of [-1, 1]) box(2 * half + 0.3, 0.12, 0.06, '#e8bd55', 0, 4.68, f * 0.42, m);
    const it = atlas.item('gatesign-' + num + (sub || ''), 360, 240, drawGateSign(num, sub));
    const bw = Math.min(3.0, 2 * half + 0.6), bh = (bw * it.h) / it.w;
    box(bw + 0.14, bh + 0.14, 0.18, '#1b2f57', 0, 5.3 + bh / 2, 0, m);
    board(it, bw, bh, M(0, 5.3 + bh / 2, 0.1).premultiply(m));
    board(it, bw, bh, M(0, 5.3 + bh / 2, -0.1, Math.PI).premultiply(m));
    for (const f of [-1, 1]) glow(new THREE.PlaneGeometry(2 * half, 0.07).rotateX(f * Math.PI / 2).translate(0, 4.59, 0), '#fff1cf', m);
    // the guard's booth just inside, on whichever side has room
    for (const s of [1, -1]) for (const zs of [-1, 1]) {
      const lx = s * (half + 2.4), lz = zs * 2.2;
      const wx = cx + ax * lx - az * lz, wz = cz + az * lx + ax * lz;
      if (!isFree(wx, wz, 1.2) || !data.boundary.some((B) => pointInPoly(wx, wz, B))) continue;
      const bm = M(lx, 0, lz).premultiply(m);
      box(1.8, 2.4, 1.8, '#f1ece2', 0, 1.2, 0, bm); box(1.85, 0.8, 1.85, '#7b3b2b', 0, 0.4, 0, bm);
      box(1.3, 0.7, 0.04, '#3c5b75', 0, 1.6, -zs * 0.91, bm); box(2.2, 0.16, 2.2, '#d8cfbf', 0, 2.48, 0, bm);
      collider(wx, wz, 1.2); claim(wx, wz, 1.6);
      return;
    }
  };
  // a single-storey shop on the kerb outside the walls
  const kerbShop = (x, z, fx, fz, o, name) => {
    const w = o.w || 7.4, d = 6, h = 3.7;
    const m = M(x, 0, z, yawTo(fx, fz));
    const wall = o.wall || ['#efe2c3', '#e9dcc4', '#efd9cf', '#e4e2d6'][hashStr(name) % 4];
    box(w, h, d, wall, 0, h / 2, 0, m);
    box(w + 0.2, 0.5, d + 0.2, '#d8cfbf', 0, h + 0.25, 0, m); // parapet
    box(w - 0.8, 2.6, 0.05, '#2b2723', 0, 1.3, d / 2 + 0.02, m);
    box(w - 0.6, 0.22, 0.14, '#8d8d8d', 0, 2.72, d / 2 + 0.07, m);
    box(w - 1.2, 0.9, 0.45, '#b98a55', 0, 0.45, d / 2 + 0.25, m);
    awning(w - 0.4, 2.95, d / 2 + 0.1, 1.1, o.awning || [o.bg || '#c0392b', '#f4efe6'], m);
    const it = fascia(o, name), bw = w - 0.6, bh = Math.min(1.1, (bw * it.h) / it.w);
    box(bw + 0.1, bh + 0.1, 0.06, '#2b2b2b', 0, h - 0.1 - bh / 2 + 0.55, d / 2 + 0.05, m);
    board(it, bw, bh, M(0, h - 0.1 - bh / 2 + 0.55, d / 2 + 0.09).premultiply(m));
    tube(w - 1.6, 2.6, d / 2 + 0.16, m);
    for (let k = -1; k <= 1; k++) collider(x + Math.cos(yawTo(fx, fz)) * k * w / 3, z - Math.sin(yawTo(fx, fz)) * k * w / 3, Math.min(3, d / 2));
    claim(x, z, w * 0.6);
  };
  // a standing board facing the nearest road
  const standSign = (x, z, o, name, wide = 2.2) => {
    const [fx, fz] = faceRoad(x, z);
    const it = fascia(o, name);
    standBoard(x, z, fx, fz, it, wide, (wide * it.h) / it.w, { legH: 1.1, frame: '#2a2a2a' });
  };

  const placedX = {};
  for (const e of EXTRA_PLACES) {
    const o = e.model || {}; let pos = null;
    try {
      if (o.type === 'kiosk' || o.type === 'cabin' || o.type === 'cart') {
        pos = freeNear(e.x, e.z, o.type === 'cart' ? 1.4 : 2.1, 14);
        if (!pos) continue;
        const [fx, fz] = faceRoad(pos[0], pos[1]);
        (o.type === 'kiosk' ? kiosk : o.type === 'cabin' ? cabin : caneCart)(pos[0], pos[1], fx, fz, o, e.name);
      } else if (o.type === 'front') {
        const bld = o.on ? byName(o.on) : null;
        const f = frontSpot(e.x, e.z, bld, o.w || 3.4);
        if (f) { shopFront(f, o, e.name); pos = [f.x, f.z]; }
        else { pos = freeNear(e.x, e.z, 2.1, 12); if (!pos) continue; const [fx, fz] = faceRoad(pos[0], pos[1]); kiosk(pos[0], pos[1], fx, fz, o, e.name); }
      } else if (o.type === 'cycles') {
        pos = freeNear(e.x, e.z, 3.4, 12); if (!pos) continue;
        const rd = nearestRoad(pos[0], pos[1], 30);
        cycleStand(pos[0], pos[1], rd ? -rd.dz : 0, rd ? rd.dx : 1, e.name);
      } else if (o.type === 'gate') {
        const [dx, dz] = o.dir, L = Math.hypot(dx, dz);
        gateArch(e.x, e.z, -dz / L, dx / L, o.half || 3.4, o.num, o.sub); pos = [e.x, e.z];
      } else if (o.type === 'sign') {
        pos = freeNear(e.x, e.z, 1.0, 12); if (!pos) continue;
        standSign(pos[0], pos[1], o, e.name);
      } else if (o.type === 'shop') {
        kerbShop(e.x, e.z, o.face[0], o.face[1], o, e.name); pos = [e.x, e.z];
      } else if (o.type === 'busstand') {
        const [fx, fz] = o.face, m = M(e.x, 0, e.z, yawTo(fx, fz));
        box(6.4, 0.18, 2.4, '#b9b2a4', 0, 0.09, 0, m);
        for (const s of [-1, 1]) for (const zz of [-0.9, 0.9]) box(0.1, 2.7, 0.1, '#5d6670', s * 3.0, 1.35, zz, m);
        box(6.6, 0.12, 2.6, '#1f5fa8', 0, 2.76, 0, m);
        box(6.0, 1.6, 0.05, '#cfe1ee', 0, 1.35, -1.0, m);
        box(5.6, 0.08, 0.42, '#8a5a3a', 0, 0.5, -0.6, m); for (const s of [-2.4, 0, 2.4]) box(0.08, 0.45, 0.35, '#5d6670', s, 0.25, -0.6, m);
        const it = atlas.item('busstand', 512, 110, drawFascia('BUS STAND', 'VIT · KATPADI ROAD', '#14427a', '#ffffff'));
        board(it, 3.4, (3.4 * it.h) / it.w, M(0, 3.15, 1.31).premultiply(m));
        box(3.48, (3.4 * it.h) / it.w + 0.08, 0.06, '#0e2f57', 0, 3.15, 1.26, m);
        glow(new THREE.PlaneGeometry(5.4, 0.07).rotateX(Math.PI / 2).translate(0, 2.69, 0.2), '#fff6dc', m);
        for (const s of [-1, 1]) collider(e.x + Math.cos(yawTo(fx, fz)) * s * 2.2, e.z - Math.sin(yawTo(fx, fz)) * s * 2.2, 0.8);
        claim(e.x, e.z, 3.4); pos = [e.x, e.z];
      } else if (o.type === 'mamu') {
        // the roll shop and the tea stall either side of the lane mouth, facing Katpadi Road and the gate
        const [lx, lz] = o.lane;
        const spots = [[e.x - 3, e.z - 11, { board: 'ROLL SHOP', sub: 'CHICKEN ROLL · EGG ROLL', bg: '#c0392b', fg: '#ffffff' }], [e.x + 11, e.z - 9, { board: 'TEA STALL', sub: 'CHAI · BUN · SAMOSA', bg: '#f2b632', fg: '#3a1f0b' }]];
        for (const [sx, sz, so] of spots) {
          const p = freeNear(sx, sz, 1.6, 7, { road: false });
          if (!p || !roadClear(p[0], p[1], 1.4)) continue;
          const rd = nearestRoad(p[0], p[1], 20, (rr) => rr.type !== 'primary');
          const [fx, fz] = rd && rd.d > 0.5 ? [rd.fx, rd.fz] : [lz, -lx];
          kiosk(p[0], p[1], fx, fz, { ...so, w: 2.6, d: 2.0 }, so.board); at('mamu', p[0], p[1]);
        }
        pos = [e.x, e.z];
      }
    } catch (err) { console.warn('details: extra place', e.name, err); }
    if (pos) { count('extraPlaces'); placedX[e.id] = pos.map(Math.round); }
    else if (o.type && o.type !== 'none') console.info('details: no room for', e.name);
  }

  // ---- boards for the OSM areas the map names (KC Lawn, the induction venue, Woodys Parking)
  const AREA_BOARDS = [
    ['Kalpana Chawla Ground', { board: 'KC LAWN', sub: 'KALPANA CHAWLA GROUND', bg: '#1f5e3c', fg: '#ffffff' }],
    ['SJT Ground', { board: 'SJT GROUND', sub: 'INDUCTION VENUE', bg: '#3f9c35', fg: '#ffffff' }],
    ['Woodys', { board: 'WOODYS PARKING', sub: 'P · RIVIERA & graVITas FOOD STALLS', bg: '#14427a', fg: '#ffffff' }],
  ];
  for (const [an, o] of AREA_BOARDS) {
    const a = data.areas.find((q) => q.name === an && !q.outside); if (!a) continue;
    // the stretch of the edge closest to a proper road, stepped 2 m inside
    let best = null;
    for (let i = 0; i < a.pts.length; i++) {
      const p = a.pts[i], q = a.pts[(i + 1) % a.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      for (let s = 1; s < L - 1; s += 3) {
        const x = p[0] + ((q[0] - p[0]) * s) / L, z = p[1] + ((q[1] - p[1]) * s) / L;
        const ix = x + (a.c[0] - x) / Math.hypot(a.c[0] - x, a.c[1] - z) * 2.2, iz = z + (a.c[1] - z) / Math.hypot(a.c[0] - x, a.c[1] - z) * 2.2;
        const rd = nearestRoad(ix, iz, 25, (rr) => rr.type === 'footway' || rr.type === 'steps');
        if (!rd || !isFree(ix, iz, 1.2)) continue;
        if (!best || rd.d < best.d) best = { x: ix, z: iz, d: rd.d, fx: rd.fx, fz: rd.fz };
      }
    }
    if (!best) continue;
    const it = fascia(o, an);
    standBoard(best.x, best.z, best.fx, best.fz, it, 2.6, (2.6 * it.h) / it.w, { legH: 1.0, frame: '#2a2a2a' });
    count('areaBoards'); at('areaBoard', best.x, best.z);
    if (an === 'Woodys') {
      // fest-stall skeletons stacked along the lot's far edge, waiting for February
      const R2 = a.pts; let ex = null;
      for (let i = 0; i < R2.length; i++) { const p = R2[i], q = R2[(i + 1) % R2.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]); if (L > 40 && (!ex || L > ex.L)) ex = { p, q, L }; }
      if (ex) {
        const dx = (ex.q[0] - ex.p[0]) / ex.L, dz = (ex.q[1] - ex.p[1]) / ex.L;
        let nx = -dz, nz = dx; if (!pointInPoly((ex.p[0] + ex.q[0]) / 2 + nx * 3, (ex.p[1] + ex.q[1]) / 2 + nz * 3, R2)) { nx = -nx; nz = -nz; }
        let n = 0;
        for (let s = 8; s < ex.L - 8 && n < 6; s += 9) {
          const x = ex.p[0] + dx * s + nx * 2.4, z = ex.p[1] + dz * s + nz * 2.4;
          if (!isFree(x, z, 1.8)) continue;
          const m = M(x, 0, z, yawTo(nx, nz));
          for (const [ux, uz] of [[-1.5, -1.2], [1.5, -1.2], [-1.5, 1.2], [1.5, 1.2]]) box(0.06, 2.6, 0.06, '#9aa1a8', ux, 1.3, uz, m);
          box(3.2, 0.05, 2.6, ['#d6332b', '#1f6fb2', '#f2b632', '#2a8f5a'][n % 4], 0, 2.62, 0, m);
          box(3.0, 0.8, 0.9, '#e9e3d6', 0, 0.4, 0.8, m);
          collider(x, z, 1.4); claim(x, z, 2); n++; count('festStalls');
        }
      }
    }
  }

  // ---- subway signs at the tunnel mouths (S1 PRP/SJT, S2 TT, S3 Main) — the railway itself is railway.js
  const SUBWAYS = [['Main Subway', 'S3', 'MAIN SUBWAY'], ['TT Subway', 'S2', 'TT SUBWAY'], ['PRP/SJT Subway', 'S1', 'PRP / SJT SUBWAY']];
  const drawSubway = (code, name) => (x, W, H) => {
    x.fillStyle = '#12305e'; x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffffff'; x.beginPath(); x.arc(H / 2, H / 2, H * 0.36, 0, 7); x.fill();
    fit(x, code, H / 2, H / 2 + 2, H * 0.6, `800 ${Math.round(H * 0.36)}px ${SANS}`, '#12305e');
    fit(x, name, (W + H) / 2, H * 0.4, W - H - 20, `800 ${Math.round(H * 0.3)}px ${SANS}`, '#ffffff');
    fit(x, 'TO THE OTHER SIDE OF THE TRACKS', (W + H) / 2, H * 0.74, W - H - 20, `600 ${Math.round(H * 0.15)}px ${SANS}`, '#c9d6ea');
  };
  for (const [rn, code, label] of SUBWAYS) {
    const tun = data.roads.filter((rd) => rd.name === rn && rd.tunnel);
    if (!tun.length) continue;
    const it = atlas.item('subway-' + code, 420, 120, drawSubway(code, label));
    const ends = [];
    for (const rd of tun) for (const k of [0, rd.pts.length - 1]) {
      const p = rd.pts[k], q = rd.pts[k ? k - 1 : 1], L = Math.hypot(p[0] - q[0], p[1] - q[1]) || 1;
      if (ends.some((e2) => Math.hypot(e2[0] - p[0], e2[1] - p[1]) < 8)) continue;
      ends.push([p[0], p[1], (p[0] - q[0]) / L, (p[1] - q[1]) / L, rd.w]);
    }
    for (const [px, pz, ox, oz, w] of ends) {
      let done = false;
      for (const lat of [1.0, 3.5, 6]) for (const along of [6, 9, 12, 4]) for (const s of [1, -1]) {
        if (done) break;
        const x = px + ox * along - oz * s * (w / 2 + lat), z = pz + oz * along + ox * s * (w / 2 + lat);
        if (!isFree(x, z, 0.5) || nearRail(x, z, 6)) continue;
        standBoard(x, z, ox, oz, it, 1.6, (1.6 * it.h) / it.w, { legH: 1.5, frame: '#1b2433' });
        count('subwaySigns'); at('subway', x, z); done = true;
      }
    }
  }
  if (window.__vit) window.__vit.extraPlaces = placedX; else window.__vitExtra = placedX;


  // =============================================================== build meshes
  const out = [];
  if (solids.length) {
    const g = mergeGeometries(solids.map((s) => (s.index ? s.toNonIndexed() : s)));
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0.05 }));
    mesh.castShadow = ctx.quality > 0.8; mesh.receiveShadow = false; mesh.name = 'details-solids';
    scene.add(mesh); out.push(mesh);
  }
  let boardMat = null;
  if (boards.length) {
    const bg = mergeGeometries(boards);
    const tex = new THREE.CanvasTexture(atlas.finish(bg));
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = ctx.renderer?.capabilities?.getMaxAnisotropy?.() || 4;
    tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
    boardMat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    const mesh = new THREE.Mesh(bg, boardMat);
    mesh.name = 'details-boards'; scene.add(mesh); out.push(mesh);
  }
  let glowMat = null;
  if (glows.length) {
    glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(mergeGeometries(glows.map((s) => (s.index ? s.toNonIndexed() : s))), glowMat);
    mesh.name = 'details-glow'; scene.add(mesh); out.push(mesh);
  }
  let tris = 0; for (const m of out) tris += m.geometry.attributes.position.count / 3;
  console.info('details', JSON.stringify(stats), 'tris', Math.round(tris), 'atlas rows to', atlas.cy + atlas.row);
  if (window.__vit) window.__vit.details = where; else window.__vitDetails = where;

  let lastN = -1;
  return {
    update(dt, f) {
      const n = Math.round((f.night || 0) * 50) / 50;
      if (n === lastN) return;
      lastN = n;
      if (boardMat) boardMat.emissiveIntensity = n * 0.55;
      if (glowMat) glowMat.color.setScalar(0.35 + n * 0.9);
    },
  };
}
