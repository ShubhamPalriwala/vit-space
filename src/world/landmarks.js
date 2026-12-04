// Hero landmarks that make the campus read as VIT: the Main Gate pylons on Katpadi Road, the gate and TT fountains,
// the Thiruvalluvar statue, the national flag, stadium galleries + floodlights + helipads, the Ruby Tower site with
// its tower crane, VIT Lake's railing, aerator fountains and birds (the lake is closed now), the Main Gate's face-scan
// turnstiles, SJT's rooftop pergolas and porte-cochère, Anna Auditorium's overhanging fascia, MB's arched pavilion,
// TT's glazed atrium, the big "VIT" letters and the hill temple beyond the stadium.
// Everything static is merged per site and coloured with vertex colours, so each site costs only a few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { textTex } from './textures.js';
import { pointInPoly, distToPolyline, minRect, rng, Grid } from './geo.js';
import { EXTRA_PLACES } from '../data/places.js';

// ---------------------------------------------------------------- shared uniforms & materials
const U = { glow: { value: 0 }, time: { value: 0 }, night: { value: 0 } };

function litMaterial(params) {
  // vertex colours that also glow (×uGlow) at night: lamp heads, floodlights, aviation lights, edge strips
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...params });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uGlow = U.glow;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += vColor.rgb * uGlow;');
  };
  m.customProgramCacheKey = () => 'vit-lit';
  return m;
}

let MATS;
function makeMats() {
  MATS = {
    std: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.55 }),
    lit: litMaterial({ roughness: 0.55 }),
    glass: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.08, metalness: 0.4, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }),
  };
}

// ---------------------------------------------------------------- geometry kit
const _c = new THREE.Color();
function prep(g, color) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position' && k !== 'normal') n.deleteAttribute(k);
  if (!n.attributes.normal) n.computeVertexNormals();
  _c.set(color);
  const cnt = n.attributes.position.count, arr = new Float32Array(cnt * 3);
  for (let i = 0; i < cnt; i++) { arr[i * 3] = _c.r; arr[i * 3 + 1] = _c.g; arr[i * 3 + 2] = _c.b; }
  n.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return n;
}

const UP = new THREE.Vector3(0, 1, 0);
class Kit {
  constructor() { this.b = {}; this.m = new THREE.Matrix4(); this.o = [0, 0, 1, 0]; }
  // local +x points along (dx,dz); local +z = (-dz, dx); y up
  frame(ox, oz, dx = 1, dz = 0, oy = 0) {
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    this.m.makeRotationY(Math.atan2(-dz, dx)).setPosition(ox, oy, oz);
    this.o = [ox, oz, dx, dz];
    return this;
  }
  w(lx, lz) { const [ox, oz, dx, dz] = this.o; return [ox + lx * dx - lz * dz, oz + lx * dz + lz * dx]; }
  put(g, color, mat = 'std') { g.applyMatrix4(this.m); (this.b[mat] ||= []).push(prep(g, color)); return g; }
  box(w, h, d, x, y, z, color, mat, ry = 0, rx = 0, rz = 0) {
    const g = new THREE.BoxGeometry(w, h, d);
    if (rx) g.rotateX(rx); if (rz) g.rotateZ(rz); if (ry) g.rotateY(ry);
    g.translate(x, y, z); return this.put(g, color, mat);
  }
  cyl(rt, rb, h, seg, x, y, z, color, mat, open = false) {
    const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); g.translate(x, y, z); return this.put(g, color, mat);
  }
  ball(r, x, y, z, color, mat, sx = 1, sy = 1, sz = 1, detail = 1) {
    const g = new THREE.IcosahedronGeometry(r, detail); g.scale(sx, sy, sz); g.translate(x, y, z); return this.put(g, color, mat);
  }
  // a rod from a to b (local coords)
  bar(a, b, r, color, mat, seg = 5) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const g = new THREE.CylinderGeometry(r, r, L, seg, 1);
    g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1)));
    return this.put(g, color, mat);
  }
  // thin box from a to b (good for lattice members and planks)
  beam(a, b, w, h, color, mat) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const g = new THREE.BoxGeometry(w, L, h);
    g.applyMatrix4(new THREE.Matrix4().compose(A.add(B).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(UP, d.normalize()), new THREE.Vector3(1, 1, 1)));
    return this.put(g, color, mat);
  }
  lathe(pts, seg, x, y, z, color, mat) {
    const g = new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg); g.translate(x, y, z); return this.put(g, color, mat);
  }
  disc(r, x, y, z, color, mat, seg = 24) { const g = new THREE.CircleGeometry(r, seg); g.rotateX(-Math.PI / 2); g.translate(x, y, z); return this.put(g, color, mat); }
  meshes(parent, { shadow = true } = {}) {
    const out = [];
    for (const [k, list] of Object.entries(this.b)) {
      if (!list.length) continue;
      const mesh = new THREE.Mesh(mergeGeometries(list), MATS[k]);
      mesh.castShadow = shadow && k !== 'glass';
      mesh.receiveShadow = k !== 'glass';
      if (k === 'glass') mesh.renderOrder = 2;
      parent.add(mesh); out.push(mesh);
    }
    this.b = {};
    return out;
  }
}

function quad(p) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...p[0], ...p[1], ...p[2], ...p[0], ...p[2], ...p[3]], 3));
  g.computeVertexNormals();
  return g;
}

// additive night glow geometry: per-vertex intensity from fn(x,y,z) evaluated before the transform M
function glowGeo(g, color, fn, M) {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (k !== 'position') n.deleteAttribute(k);
  const p = n.attributes.position, c = new THREE.Color(color), arr = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = Math.max(0, fn(p.getX(i), p.getY(i), p.getZ(i))); arr[i * 3] = c.r * v; arr[i * 3 + 1] = c.g * v; arr[i * 3 + 2] = c.b * v; }
  n.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  if (M) n.applyMatrix4(M);
  return n;
}

// textured planes (need UVs, so they bypass the vertex-colour kit)
function texPlanes(kit, w, h, placements) {
  const gs = placements.map(([x, y, z, ry]) => { const g = new THREE.PlaneGeometry(w, h); g.rotateY(ry); g.translate(x, y, z); g.applyMatrix4(kit.m); return g; });
  return mergeGeometries(gs);
}
function textMat(tex, emissive = '#ffd99a') {
  const m = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.08, roughness: 0.4, metalness: 0.2, emissive: new THREE.Color(emissive), emissiveMap: tex, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  return m;
}

const FLOWERS = ['#f4a418', '#f7c531', '#e8452c', '#f06aa5', '#c0398a', '#ffffff', '#ff7b39', '#d9214f'];
function flowerBed(k, x, z, w, d, R, { ry = 0, kerb = '#a35d3e', h = 0.3 } = {}) {
  k.box(w, h, d, x, h / 2, z, kerb, 'std', ry);
  k.box(w - 0.24, 0.04, d - 0.24, x, h + 0.01, z, '#5a4130', 'std', ry);
  const c = Math.cos(ry), s = Math.sin(ry);
  const n = Math.max(3, Math.round(w * d * 1.4));
  for (let i = 0; i < n; i++) {
    const u = (R() - 0.5) * (w - 0.5), v = (R() - 0.5) * (d - 0.5);
    const px = x + u * c + v * s, pz = z - u * s + v * c;
    if (R() < 0.35) k.ball(0.22 + R() * 0.1, px, h + 0.15, pz, R() < 0.5 ? '#3f7d34' : '#4f8f3a', 'std', 1, 0.7, 1, 0);
    else k.ball(0.14 + R() * 0.08, px, h + 0.22 + R() * 0.12, pz, FLOWERS[Math.floor(R() * FLOWERS.length)], 'std', 1, 0.8, 1, 0);
  }
}

// inward-offset each polygon edge; calls fn(ax,az,bx,bz,len,nx,nz) with n pointing into the polygon
function insetEdges(pts, d, fn) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len < 0.8) continue;
    let nx = -(b[1] - a[1]) / len, nz = (b[0] - a[0]) / len;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (!pointInPoly(mx + nx * 0.6, mz + nz * 0.6, pts)) { nx = -nx; nz = -nz; }
    fn(a[0] + nx * d, a[1] + nz * d, b[0] + nx * d, b[1] + nz * d, len, nx, nz);
  }
}

// ---------------------------------------------------------------- fountain droplets (one instanced draw for all)
const G = 9.8;
class Jets {
  constructor() { this.d = []; }
  // one stream: start, velocity, land height, number of droplets
  stream(x, y, z, vx, vy, vz, yLand, n, size = 1) {
    const life = (vy + Math.sqrt(vy * vy + 2 * G * Math.max(0.01, y - yLand))) / G;
    for (let i = 0; i < n; i++) this.d.push(x, y, z, vx, vy, vz, n === 1 ? Math.random() * life : ((i + Math.random() * 0.3) / n) * life, life, size * (0.8 + Math.random() * 0.4));
  }
  mesh() {
    const n = this.d.length / 9;
    const base = new THREE.OctahedronGeometry(1, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', base.attributes.position);
    const D = new Float32Array(this.d);
    const st = new Float32Array(n * 3), ve = new Float32Array(n * 3), tl = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      st.set(D.subarray(i * 9, i * 9 + 3), i * 3); ve.set(D.subarray(i * 9 + 3, i * 9 + 6), i * 3); tl.set(D.subarray(i * 9 + 6, i * 9 + 9), i * 3);
    }
    g.setAttribute('aStart', new THREE.InstancedBufferAttribute(st, 3));
    g.setAttribute('aVel', new THREE.InstancedBufferAttribute(ve, 3));
    g.setAttribute('aT', new THREE.InstancedBufferAttribute(tl, 3));
    g.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      uniforms: { uTime: U.time, uNight: U.night },
      transparent: true, depthWrite: false,
      vertexShader: `
        attribute vec3 aStart; attribute vec3 aVel; attribute vec3 aT;
        uniform float uTime; varying float vA; varying float vY;
        void main(){
          float t = mod(uTime + aT.x, aT.y);
          vec3 v = aVel + vec3(0.0, -${G.toFixed(1)}, 0.0) * t;
          vec3 p = aStart + aVel * t + vec3(0.0, -${(G / 2).toFixed(2)}, 0.0) * t * t;
          vec3 dir = normalize(v + vec3(0.0001));
          float s = 0.055 * aT.z;
          vec3 off = position * s + dir * position.y * s * 2.2;
          vA = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(aT.y * 0.85, aT.y, t));
          vY = p.y;
          gl_Position = projectionMatrix * viewMatrix * vec4(p + off, 1.0);
        }`,
      fragmentShader: `
        uniform float uNight; varying float vA; varying float vY;
        void main(){
          vec3 day = vec3(0.86, 0.94, 1.0);
          vec3 nightC = mix(vec3(1.0, 0.86, 0.55), vec3(0.6, 0.85, 1.0), clamp(vY * 0.25, 0.0, 1.0)) * 1.6;
          gl_FragColor = vec4(mix(day, nightC, uNight), (0.62 + 0.3 * uNight) * vA);
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false; mesh.renderOrder = 3;
    return mesh;
  }
}

// ---------------------------------------------------------------- canvas textures
function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function flagTex() {
  return canvasTex(600, 400, (x, W, H) => {
    x.fillStyle = '#ff9933'; x.fillRect(0, 0, W, H / 3);
    x.fillStyle = '#ffffff'; x.fillRect(0, H / 3, W, H / 3);
    x.fillStyle = '#138808'; x.fillRect(0, (2 * H) / 3, W, H / 3);
    const cx = W / 2, cy = H / 2, r = (H / 3) * 0.44;
    x.strokeStyle = '#000080'; x.fillStyle = '#000080'; x.lineWidth = 4;
    x.beginPath(); x.arc(cx, cy, r, 0, Math.PI * 2); x.stroke();
    x.beginPath(); x.arc(cx, cy, r * 0.16, 0, Math.PI * 2); x.fill();
    x.lineWidth = 1.6;
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r); x.stroke(); }
  });
}
function helipadTex() {
  return canvasTex(256, 256, (x, W) => {
    x.clearRect(0, 0, W, W);
    x.strokeStyle = 'rgba(255,255,255,0.92)'; x.lineWidth = 13;
    x.beginPath(); x.arc(128, 128, 112, 0, Math.PI * 2); x.stroke();
    x.fillStyle = 'rgba(255,255,255,0.92)';
    x.fillRect(78, 66, 24, 124); x.fillRect(154, 66, 24, 124); x.fillRect(78, 116, 100, 24);
  });
}
// Several centred lines of text on one transparent canvas ('@seal' draws a simple round seal instead of text).
function stackTex(lines, { w = 512, scale = [], color = '#333', font = '"DM Serif Display", Georgia, serif' } = {}) {
  const L = 96, hs = lines.map((t, i) => L * (scale[i] ?? 1) * (t === '@seal' ? 1.3 : 1.15));
  const H = Math.ceil(hs.reduce((a, b) => a + b, 0) + 24);
  let aspect = 1;
  const tex = canvasTex(w, H, (x) => {
    x.clearRect(0, 0, w, H);
    let y = 12;
    lines.forEach((t, i) => {
      const sz = L * (scale[i] ?? 1), h = hs[i];
      if (t === '@seal') {
        const r = sz * 0.55, cx = w / 2, cy = y + h / 2;
        x.fillStyle = color; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
        x.strokeStyle = '#ebe7df'; x.lineWidth = 3; x.beginPath(); x.arc(cx, cy, r * 0.8, 0, 7); x.stroke();
        x.fillStyle = '#ebe7df'; x.fillRect(cx - r * 0.45, cy + r * 0.05, r * 0.9, r * 0.12); x.fillRect(cx - r * 0.06, cy - r * 0.45, r * 0.12, r * 0.5);
      } else {
        x.font = `400 ${sz}px ${font}`; x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
        const tw = x.measureText(t).width, k = Math.min(1, (w - 20) / tw);
        x.save(); x.translate(w / 2, y + h / 2); x.scale(k, 1); x.fillText(t, 0, 0); x.restore();
      }
      y += h;
    });
  });
  aspect = w / H;
  return { tex, aspect };
}

// ---------------------------------------------------------------- the module
export default async function landmarks(ctx) {
  const { scene, world, data } = ctx;
  const quality = Math.min(1, Math.max(0.3, +ctx.quality || 1));
  makeMats();
  const root = new THREE.Group(); root.name = 'landmarks'; scene.add(root);
  const keepPolys = [];
  const keepOut = []; // [x,z,r] — trees inside these get removed so landmarks aren't speared by canopies
  const textMats = [];
  const jetSets = [];
  const fountainWater = [];
  const beams = []; // night light cones
  const anim = {};
  const R = rng(1984);
  const col = (x, z, r) => world.addCircleCollider(x, z, r);
  const bName = (id) => data.buildings.find((b) => b.id === id);
  const sites = {};
  const run = (name, fn) => { try { fn(); } catch (e) { console.error('landmarks: ' + name, e); } };

  // =============================================== 1. MAIN GATE on Katpadi Road
  run('gate', () => {
    const k = new Kit();
    // gate line follows the campus wall (-436,414)→(-484,408); centred between the in/out lanes
    const GX = -465.5, GZ = 410.3;
    k.frame(GX, GZ, 0.992, 0.124); // local +z = outside (Katpadi Road), -z = into campus
    // The real gate (photos 2012–2025) is not an arch: it is a row of free-standing square stone pylons of different
    // heights, each with a small window-like opening near the top. The tallest, east of the lanes, stands on a plinth
    // block carrying "VELLORE INSTITUTE OF TECHNOLOGY" with the VIT seal and "VIT UNIVERSITY" on the shaft above.
    const STONE = '#ebe7df', STONE2 = '#dcd6cb', GRAN = '#243252', NICHE = '#b9733a';
    const span = 16.6; // centre offset of the two main pylons (they flank the in/out lanes)
    const pylon = (px, w, d, y0, top, slot = true) => {
      const H = top - y0;
      k.box(w, H, d, px, y0 + H / 2, 0, STONE);
      // cladding joints: thin grooves every ~1.6 m on the four faces
      for (let y = y0 + 1.6; y < top - 0.6; y += 1.6) { k.box(w + 0.04, 0.05, d + 0.04, px, y, 0, STONE2); }
      k.box(w + 0.16, 0.22, d + 0.16, px, top + 0.11, 0, STONE2);
      if (slot) {
        // the opening near the top: a recessed niche on both faces, warm-lit at night
        const sh = Math.min(2.6, H * 0.16), sw = Math.min(1.3, w * 0.34), sy = top - sh / 2 - Math.max(1.2, H * 0.09);
        for (const f of [-1, 1]) { k.box(sw, sh, 0.12, px, sy, f * (d / 2 - 0.02), '#5a3a22'); k.box(sw * 0.8, sh * 0.85, 0.06, px, sy, f * (d / 2 + 0.03), NICHE, 'lit'); }
      }
    };
    const plinth = (px, w, d, h) => {
      k.box(w + 0.6, 0.35, d + 0.6, px, 0.17, 0, '#cfc8ba');
      k.box(w, h, d, px, 0.35 + h / 2, 0, STONE);
      k.box(w + 0.1, 0.06, d + 0.1, px, 0.35 + h * 0.5, 0, STONE2);
      k.box(w + 0.2, 0.25, d + 0.2, px, 0.35 + h + 0.12, 0, STONE2);
    };
    // east (right, seen from Katpadi Road): the tall seal tower on its lettered plinth
    const EB = { w: 5.8, d: 5.2, h: 7.6 }, ET = { w: 4.4, d: 3.6, top: 27 };
    plinth(span, EB.w, EB.d, EB.h);
    pylon(span, ET.w, ET.d, EB.h + 0.6, ET.top);
    { const [wx, wz] = k.w(span, 0); col(wx, wz, 3.4); }
    // west: a shorter pylon on a smaller plinth
    plinth(-span, 5.2, 4.4, 4.4);
    pylon(-span, 3.3, 3.0, 5.0, 18.5);
    { const [wx, wz] = k.w(-span, 0); col(wx, wz, 2.8); }
    // the slimmer pylons along the wall returns
    for (const [px, w, top] of [[-(span + 6.8), 2.6, 13], [-(span + 11.4), 2.3, 9.5], [span + 10.2, 2.7, 14.5], [span + 13.6, 2.3, 10.5]]) {
      k.box(w + 0.5, 0.3, w + 0.5, px, 0.15, 0, '#cfc8ba');
      pylon(px, w, w, 0.3, top);
      const [wx, wz] = k.w(px, 0); col(wx, wz, w * 0.75);
    }
    // uplights at the foot of the two main pylons
    for (const s of [-1, 1]) for (const f of [-1, 1]) k.box(0.6, 0.12, 0.3, s * span, 0.42, f * ((s > 0 ? EB.d : 4.4) / 2 + 0.55), '#fff3d0', 'lit');
    // short compound-wall returns either side with a grille top; the east return has the pedestrian opening that
    // leads to the face-scan turnstiles ("biometrics" on the official campus map, just east of the gate)
    const GAP = [span + 3.4, span + 8.4];
    for (const s of [-1, 1]) {
      const runs = s > 0 ? [[span + 1.6, GAP[0]], [GAP[1], span + 13]] : [[span + 1.6, span + 13]];
      for (const [a0, a1] of runs) {
        const x0 = s * a0, x1 = s * a1;
        const mx = (x0 + x1) / 2, L = Math.abs(x1 - x0);
        k.box(L, 1.4, 0.45, mx, 0.7, 0, STONE2);
        k.box(L + 0.2, 0.12, 0.6, mx, 1.46, 0, GRAN);
        for (let x = Math.min(x0, x1) + 0.2; x < Math.max(x0, x1); x += 0.35) k.box(0.05, 1.0, 0.05, x, 2.0, 0, '#2a2f38', 'metal');
        k.box(L, 0.07, 0.07, mx, 2.5, 0, '#2a2f38', 'metal');
        for (let x = Math.min(x0, x1) + 2.5; x < Math.max(x0, x1); x += 5) { k.box(0.6, 2.8, 0.6, x, 1.4, 0, STONE); }
        if (L < 3) for (const x of [x0, x1]) k.box(0.6, 2.8, 0.6, x, 1.4, 0, STONE);
        for (let t = 0; t <= 1; t += Math.min(0.5, 1.2 / L)) { const [wx, wz] = k.w(x0 + (x1 - x0) * t, 0); col(wx, wz, 0.5); }
      }
    }
    // biometric turnstile pavilion behind the opening: three lanes, tripod turnstiles, a face-scan tablet per lane
    {
      const cx = (GAP[0] + GAP[1]) / 2, cz = -3.8, PW = GAP[1] - GAP[0] + 0.6, PD = 6.4, PH = 3.3;
      const STEEL = '#c9ccd1';
      k.box(PW + 0.4, 0.1, PD + 0.6, cx, 0.05, cz, '#b9b2a4');
      for (const ux of [-1, 1]) for (const uz of [-1, 1]) { k.box(0.16, PH, 0.16, cx + ux * PW / 2, PH / 2, cz + uz * PD / 2, '#5d6670', 'metal'); const [wx, wz] = k.w(cx + ux * PW / 2, cz + uz * PD / 2); col(wx, wz, 0.2); }
      k.box(PW + 0.8, 0.22, PD + 0.8, cx, PH + 0.11, cz, '#e9ecef', 'metal');
      for (const f of [-1, 1]) k.box(PW + 0.8, 0.62, 0.1, cx, PH - 0.1, cz + f * (PD / 2 + 0.42), GRAN);
      for (let i = 0; i < 3; i++) k.box(0.9, 0.06, 0.4, cx - PW / 3 + i * PW / 3, PH - 0.02, cz, '#fff3d0', 'lit');
      const lanes = 3, lw = (GAP[1] - GAP[0]) / lanes;
      for (let i = 0; i <= lanes; i++) {
        const xd = GAP[0] + i * lw;
        // housing (the wall of each lane) with a face-scan tablet looking at whoever walks up from the road
        k.box(0.3, 1.0, 1.3, xd, 0.5, cz, STEEL, 'metal');
        k.box(0.34, 0.06, 1.34, xd, 1.02, cz, '#9aa0a6', 'metal');
        for (const zz of [cz - 1.6, cz + 1.6]) k.box(0.06, 1.0, 1.9, xd, 0.5, zz, '#a9cfe0', 'glass');
        const [w1x, w1z] = k.w(xd, cz - 0.4), [w2x, w2z] = k.w(xd, cz + 0.4); col(w1x, w1z, 0.22); col(w2x, w2z, 0.22);
        if (i < lanes) {
          for (let a = 0; a < 3; a++) { const ang = (a / 3) * Math.PI * 2 + 0.4; k.bar([xd + 0.15, 0.92, cz], [xd + 0.15 + 0.55, 0.92 + Math.cos(ang) * 0.12, cz + Math.sin(ang) * 0.5], 0.025, STEEL, 'metal', 5); }
          k.box(0.04, 0.5, 0.04, xd + 0.08, 1.27, cz + 0.62, '#2b2b2b', 'metal');
          k.box(0.26, 0.34, 0.05, xd + 0.08, 1.62, cz + 0.62, '#1d2430', 'metal', 0.35);
          k.box(0.2, 0.26, 0.012, xd + 0.08 + 0.015, 1.62, cz + 0.65, '#5fd3ff', 'lit', 0.35);
          k.box(0.06, 0.06, 0.012, xd + 0.08 + 0.015, 1.83, cz + 0.65, '#7dff9a', 'lit', 0.35);
        }
      }
      const bt = textTex('BIOMETRIC ENTRY', { font: '800 84px "DM Sans", system-ui, sans-serif', color: '#ffffff', sub: 'FACE SCAN  ·  ONE AT A TIME  ·  ID CARD VISIBLE', subColor: '#f2c14e', h: 110, pad: 20 });
      const bm = textMat(bt.tex, '#ffffff'); textMats.push(Object.assign(bm, { _k: 0.9 }));
      const tw2 = PW + 0.2, th2 = Math.min(0.56, tw2 / bt.aspect);
      root.add(new THREE.Mesh(texPlanes(k, Math.min(tw2, 0.56 * bt.aspect), th2, [[cx, PH - 0.1, cz + PD / 2 + 0.48, 0], [cx, PH - 0.1, cz - PD / 2 - 0.48, Math.PI]]), bm));
    }
    // island between the lanes: kerb, lawn, flowers and the security cabin
    k.box(11.8, 0.25, 14.5, 0, 0.125, -5.6, '#c9c2b3');
    k.box(11.4, 0.06, 14.1, 0, 0.27, -5.6, '#6a9a45');
    flowerBed(k, -3.2, -7.6, 4.4, 2.4, R, { h: 0.5 }); flowerBed(k, 3.2, -7.6, 4.4, 2.4, R, { h: 0.5 });
    flowerBed(k, 0, -11.4, 9, 1.6, R, { h: 0.5 });
    // cabin
    k.box(3.4, 2.7, 3.0, 0, 1.6, -1.4, '#f1ece2');
    k.box(3.5, 0.9, 3.1, 0, 0.7, -1.4, '#7b3b2b');
    for (const f of [-1, 1]) { k.box(2.4, 1.0, 0.06, 0, 2.0, -1.4 + f * 1.52, '#3c5b75'); k.box(0.06, 1.0, 1.8, f * 1.72, 2.0, -1.4, '#3c5b75'); }
    k.box(4.4, 0.25, 4.0, 0, 3.08, -1.4, '#d8cfbf');
    k.box(1.2, 0.35, 0.08, 0, 2.75, 0.14, '#1f3d7a');
    k.box(0.25, 0.25, 0.25, 1.4, 3.3, -1.4, '#ff3b30', 'lit');
    { const [wx, wz] = k.w(0, -1.4); col(wx, wz, 2.2); }
    // boom barriers on both lanes, both raised: the Main Gate is open to traffic and pedestrians from Katpadi Road
    for (const s of [-1, 1]) {
      const px = s * 6.3, z = -6.5;
      k.box(0.45, 1.1, 0.45, px, 0.55, z, '#f2c230');
      k.box(0.5, 0.25, 0.5, px, 1.05, z, '#1c1c1c');
      const down = false;
      for (let i = 0; i < 9; i++) {
        const t0 = i * 0.62, c = i % 2 ? '#ffffff' : '#d8262c';
        if (down) k.box(0.62, 0.12, 0.1, px + s * (0.55 + t0 + 0.31), 1.0, z, c, 'std');
        else k.box(0.1, 0.62, 0.1, px + s * 0.4, 1.35 + t0 + 0.31, z, c, 'std');
      }
      k.box(0.6, 0.3, 0.35, px - s * 0.5, 1.0, z, '#555'); // counterweight
      const [wx, wz] = k.w(px, z); col(wx, wz, 0.4);
    }
    // flower beds hugging the pillars on the campus side
    for (const s of [-1, 1]) { flowerBed(k, s * (span + 0.2), -3.8, 6, 1.8, R); if (s < 0) flowerBed(k, s * (span + 5.6), -1.4, 5, 1.6, R); else flowerBed(k, span + 10.8, -1.4, 3.6, 1.6, R); }
    // lettering on the road face of the seal tower and its plinth (dark grey incised letters, as in the photos)
    {
      const shaft = stackTex(['@seal', 'VIT', 'UNIVERSITY'], { w: 440, scale: [1.5, 1.25, 0.62], color: '#3a3836' });
      const ms = textMat(shaft.tex, '#fff1d6'); textMats.push(Object.assign(ms, { _k: 0.5 }));
      const sw = ET.w * 0.82;
      root.add(new THREE.Mesh(texPlanes(k, sw, sw / shaft.aspect, [[span, ET.top - 5.2 - (sw / shaft.aspect) / 2, ET.d / 2 + 0.02, 0]]), ms));
      const base = stackTex(['VELLORE', 'INSTITUTE', 'OF', 'TECHNOLOGY'], { w: 520, scale: [1, 1, 0.8, 1], color: '#3a3836' });
      const mb = textMat(base.tex, '#fff1d6'); textMats.push(Object.assign(mb, { _k: 0.5 }));
      const bw = EB.w * 0.72;
      root.add(new THREE.Mesh(texPlanes(k, bw, bw / base.aspect, [[span, 0.35 + EB.h * 0.52, EB.d / 2 + 0.02, 0]]), mb));
    }
    // soft uplight glow on the two main pylons at night
    for (const [s, w, y0, H] of [[1, ET.w, EB.h, ET.top - EB.h], [-1, 3.3, 4.4, 14]]) for (const f of [-1, 1]) {
      const pl = new THREE.PlaneGeometry(w + 0.6, H, 1, 5);
      beams.push(glowGeo(pl, '#ffe2b0', (x, y) => 0.4 * (0.5 - y / H) ** 2, new THREE.Matrix4().makeTranslation(s * span, y0 + H / 2, f * ((s > 0 ? ET.d : 3.0) / 2 + 0.25)).multiply(new THREE.Matrix4().makeRotationY(f > 0 ? 0 : Math.PI)).premultiply(k.m)));
    }
    keepOut.push([GX, GZ, 20], [...k.w(0, -8), 10]);
    k.meshes(root);
  });

  // =============================================== 2. MAIN GATE FOUNTAIN
  const fountainAt = (k, x, z, R0, tiers) => {
    const jets = new Jets(); jetSets.push([jets, x, z]);
    k.frame(x, z, 1, 0);
    // paved apron and flower ring
    k.disc(R0 + 2.6, 0, 0.065, 0, '#cfc4ae', 'std', 40);
    { const g = new THREE.RingGeometry(R0 + 2.6, R0 + 3.6, 40, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0.07, 0); k.put(g, '#5c4330'); }
    const nF = Math.round((R0 + 3.1) * 2 * Math.PI * 1.6);
    for (let i = 0; i < nF; i++) {
      const a = (i / nF) * Math.PI * 2, r = R0 + 2.9 + Math.random() * 0.5;
      const c = i % 7 < 2 ? '#3f7d34' : FLOWERS[(i * 5) % FLOWERS.length];
      k.ball(c === '#3f7d34' ? 0.3 : 0.2, Math.cos(a) * r, 0.25, Math.sin(a) * r, c, 'std', 1, 0.8, 1, 0);
    }
    // basin: outer wall up, across the coping, down the inner face
    k.lathe([[R0, 0], [R0, 0.62], [R0 + 0.12, 0.66], [R0 + 0.12, 0.76], [R0 - 0.5, 0.76], [R0 - 0.5, 0.05]], 48, 0, 0, 0, '#efe8da');
    k.disc(R0 - 0.45, 0, 0.06, 0, '#3f86a3', 'std', 40);
    fountainWater.push([x, z, R0 - 0.48, 0.48]);
    // underwater lights
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.box(0.35, 0.08, 0.35, Math.cos(a) * (R0 - 0.9), 0.1, Math.sin(a) * (R0 - 0.9), '#ffe2a8', 'lit'); }
    let yTop = 0.5;
    if (tiers >= 2) {
      k.cyl(0.55, 0.8, 1.6, 16, 0, 0.8, 0, '#e9e1d0');
      k.lathe([[0.5, 1.5], [3.1, 1.95], [3.25, 2.12], [3.0, 2.08], [0.4, 1.85]], 32, 0, 0, 0, '#efe8da');
      fountainWater.push([x, z, 3.02, 2.02]);
      k.cyl(0.32, 0.45, 1.25, 12, 0, 2.6, 0, '#e9e1d0');
      k.lathe([[0.3, 3.1], [1.45, 3.4], [1.55, 3.55], [1.35, 3.52], [0.2, 3.35]], 24, 0, 0, 0, '#efe8da');
      fountainWater.push([x, z, 1.38, 3.47]);
      k.lathe([[0.01, 3.5], [0.22, 3.6], [0.28, 3.85], [0.12, 4.05], [0.01, 4.1]], 12, 0, 0, 0, '#e3c46a', 'metal');
      yTop = 4.1;
      // jets: crown jet, two overflow curtains, ring of arcing jets from the coping
      for (let i = 0; i < 70 * quality; i++) { const a = Math.random() * 6.28, sp = Math.random() * 0.35; jets.stream(x, yTop, z, Math.cos(a) * sp, 6.6 + Math.random() * 0.8, Math.sin(a) * sp, 3.45, 1, 1.1); }
      const nC = 28;
      for (let i = 0; i < nC; i++) { const a = (i / nC) * 6.28; jets.stream(x + Math.cos(a) * 1.5, 3.5, z + Math.sin(a) * 1.5, Math.cos(a) * 0.55, 0.15, Math.sin(a) * 0.55, 2.03, Math.round(6 * quality) || 3, 0.9); }
      const nM = 40;
      for (let i = 0; i < nM; i++) { const a = (i / nM) * 6.28; jets.stream(x + Math.cos(a) * 3.2, 2.1, z + Math.sin(a) * 3.2, Math.cos(a) * 0.75, 0.2, Math.sin(a) * 0.75, 0.48, Math.round(6 * quality) || 3, 0.9); }
      const nR = 16;
      for (let i = 0; i < nR; i++) { const a = (i / nR) * 6.28 + 0.2; jets.stream(x + Math.cos(a) * (R0 - 0.55), 0.78, z + Math.sin(a) * (R0 - 0.55), -Math.cos(a) * 2.9, 4.1, -Math.sin(a) * 2.9, 0.5, Math.round(20 * quality), 0.85); }
    } else {
      k.cyl(0.35, 0.5, 1.0, 12, 0, 0.5, 0, '#e9e1d0');
      k.lathe([[0.3, 0.9], [1.25, 1.12], [1.35, 1.25], [1.15, 1.22], [0.2, 1.05]], 24, 0, 0, 0, '#efe8da');
      fountainWater.push([x, z, 1.17, 1.18]);
      for (let i = 0; i < 90 * quality; i++) { const a = Math.random() * 6.28, sp = Math.random() * 0.3; jets.stream(x, 1.25, z, Math.cos(a) * sp, 8.2 + Math.random() * 0.9, Math.sin(a) * sp, 0.5, 1, 1.15); }
      const nR = 12;
      for (let i = 0; i < nR; i++) { const a = (i / nR) * 6.28; jets.stream(x + Math.cos(a) * (R0 - 0.55), 0.78, z + Math.sin(a) * (R0 - 0.55), -Math.cos(a) * 1.9, 3.4, -Math.sin(a) * 1.9, 0.5, Math.round(16 * quality), 0.8); }
    }
    col(x, z, R0 + 0.15);
    keepOut.push([x, z, R0 + 4.5]);
  };
  run('gate fountain', () => {
    const k = new Kit();
    fountainAt(k, -462.8, 359.3, 6.8, 2);
    k.meshes(root);
  });

  // =============================================== 3. TT FOUNTAIN GARDEN (+ the big VIT letters)
  run('tt garden', () => {
    const k = new Kit();
    fountainAt(k, -79, 96.6, 4.0, 1);
    k.frame(0, 0, 1, 0);
    const gardens = data.areas.filter((a) => a.name === 'TT Fountain Garden');
    for (const a of gardens) {
      // clipped hedges just inside the garden edge, with gaps every so often
      insetEdges(a.pts, 0.7, (ax, az, bx, bz, len, nx, nz) => {
        const L = Math.hypot(bx - ax, bz - az);
        if (L < 1.2) return;
        const dx = (bx - ax) / L, dz = (bz - az) / L, ang = Math.atan2(-dz, dx);
        const segs = L > 14 ? [[0, L / 2 - 1], [L / 2 + 1, L]] : [[0, L]];
        for (const [s0, s1] of segs) {
          const m = (s0 + s1) / 2, l = s1 - s0;
          k.box(l + 0.3, 0.75, 0.65, ax + dx * m, 0.375, az + dz * m, '#3e7536', 'std', ang);
        }
        // flowers in a strip just inside the hedge
        for (let s = 0.6; s < L - 0.6; s += 1.1) {
          const px = ax + dx * s + nx * 0.9, pz = az + dz * s + nz * 0.9;
          if (!pointInPoly(px, pz, a.pts) || Math.hypot(px + 79, pz - 96.6) < 7.4) continue;
          k.ball(0.2, px, 0.22, pz, FLOWERS[Math.floor(R() * FLOWERS.length)], 'std', 1, 0.8, 1, 0);
          if (R() < 0.6) k.ball(0.17, px + nx * 0.4, 0.2, pz + nz * 0.4, FLOWERS[Math.floor(R() * FLOWERS.length)], 'std', 1, 0.8, 1, 0);
        }
      });
    }
    // round topiary + flower islands on the larger lawns
    const big = gardens.filter((a) => a.pts.length > 9);
    for (const a of big) {
      const c = a.c;
      if (Math.hypot(c[0] + 79, c[1] - 96.6) < 12) continue;
      if (pointInPoly(c[0], c[1], a.pts)) flowerBed(k, c[0], c[1], 3.2, 3.2, R, { ry: 0.6 });
    }
    // the big VIT letters on the lawn west of TT, facing the TT approach road
    const LX = -133, LZ = 108.5;
    const lettersFit = gardens.some((a) => pointInPoly(LX, LZ, a.pts));
    if (lettersFit) {
      k.frame(LX, LZ, 0.989, -0.148);
      const BLUE = '#2b62c9', H = 2.6, T = 0.55, D = 0.6;
      k.box(10.6, 0.45, 2.0, 0, 0.225, 0, '#e8e0cf');
      k.box(10.8, 0.08, 2.2, 0, 0.47, 0, '#b9ab8e');
      for (const f of [-1, 1]) k.box(10.2, 0.08, 0.06, 0, 0.3, f * 1.02, '#fff3d0', 'lit');
      const y0 = 0.5;
      // V
      const vx = -3.4;
      k.beam([vx - 1.05, y0 + H, 0], [vx, y0, 0], T, D, BLUE, 'lit');
      k.beam([vx + 1.05, y0 + H, 0], [vx, y0, 0], T, D, BLUE, 'lit');
      // I
      k.box(T, H, D, -0.6, y0 + H / 2, 0, '#f2c14e', 'lit');
      // T
      k.box(2.2, T, D, 2.6, y0 + H - T / 2, 0, BLUE, 'lit');
      k.box(T, H, D, 2.6, y0 + H / 2, 0, BLUE, 'lit');
      flowerBed(k, 0, 2.2, 10, 1.2, R);
      for (const lx of [-3.4, -0.6, 2.6]) { const [wx, wz] = k.w(lx, 0); col(wx, wz, 1.3); }
      keepOut.push([LX, LZ, 7]);
    }
    k.meshes(root);
  });

  // =============================================== 4. THIRUVALLUVAR STATUE
  run('statue', () => {
    const k = new Kit();
    const P = data.pois.find((p) => /tiruv|thiruv/i.test(p.name || '')) || { x: -366.3, z: 6.6 };
    // face the nearest proper road
    let best = null, bd = 1e9;
    for (const rd of world.roadGrid.query(P.x, P.z, 60)) {
      if (['footway', 'steps', 'path'].includes(rd.type)) continue;
      for (let i = 1; i < rd.pts.length; i++) {
        const a = rd.pts[i - 1], b = rd.pts[i];
        const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((P.x - a[0]) * dx + (P.z - a[1]) * dz) / L2));
        const cx = a[0] + dx * t, cz = a[1] + dz * t, d = Math.hypot(cx - P.x, cz - P.z);
        if (d < bd) { bd = d; best = [cx - P.x, cz - P.z]; }
      }
    }
    const f = best ? (() => { const l = Math.hypot(...best); return [best[0] / l, best[1] / l]; })() : [0, -1];
    k.frame(P.x, P.z, f[1], -f[0]); // local +z faces the road
    const steps = [[6.6, '#a9a293'], [5.4, '#b5ae9f'], [4.2, '#c1baab']];
    steps.forEach(([s, c], i) => k.box(s, 0.45, s, 0, 0.225 + i * 0.45, 0, c));
    const pedY = 1.35, pedH = 2.2;
    k.box(2.9, pedH, 2.9, 0, pedY + pedH / 2, 0, '#2c2b30', 'metal');
    k.box(3.3, 0.3, 3.3, 0, pedY + 0.15, 0, '#3a383e', 'metal');
    k.box(3.3, 0.3, 3.3, 0, pedY + pedH - 0.15, 0, '#3a383e', 'metal');
    // lotus seat + figure, built at unit scale then enlarged to monument size
    const y0 = 0, base = k.m.clone(), S = 1.55;
    k.m = base.clone().multiply(new THREE.Matrix4().makeTranslation(0, pedY + pedH, 0)).multiply(new THREE.Matrix4().makeScale(S, S, S));
    k.cyl(1.35, 1.15, 0.35, 16, 0, y0 + 0.17, 0, '#b48a3c', 'metal');
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; k.ball(0.32, Math.cos(a) * 1.2, y0 + 0.15, Math.sin(a) * 1.2, '#b48a3c', 'metal', 1, 0.5, 1.4, 0); }
    // seated poet in bronze: crossed legs, robed torso, shawl, beard and top-knot, stylus in the raised right hand,
    // palm-leaf manuscript in the left
    const BR = '#8b6a3e', BR2 = '#7a5b33';
    const ys = y0 + 0.35;
    k.ball(1, 0, ys + 0.3, 0.1, BR, 'metal', 1.25, 0.36, 0.85, 1);
    k.ball(0.22, -0.55, ys + 0.38, 0.75, BR2, 'metal', 1.3, 0.6, 0.8, 0);
    k.ball(0.22, 0.55, ys + 0.38, 0.75, BR2, 'metal', 1.3, 0.6, 0.8, 0);
    k.cyl(0.5, 0.72, 1.3, 10, 0, ys + 1.15, -0.05, BR, 'metal');
    k.ball(1, 0, ys + 1.78, -0.05, BR, 'metal', 0.72, 0.28, 0.42, 1);
    k.beam([-0.55, ys + 1.85, 0.05], [0.45, ys + 0.65, 0.3], 0.38, 0.12, BR2, 'metal');
    k.cyl(0.13, 0.15, 0.22, 8, 0, ys + 2.0, -0.02, BR, 'metal');
    k.ball(0.3, 0, ys + 2.34, 0, BR, 'metal', 0.95, 1.1, 1, 1);
    k.ball(0.13, 0, ys + 2.66, -0.08, BR2, 'metal');
    { const g = new THREE.ConeGeometry(0.2, 0.45, 8); g.rotateX(Math.PI); g.rotateX(-0.25); g.translate(0, ys + 2.02, 0.2); k.put(g, BR2, 'metal'); }
    // left arm to the manuscript on the lap
    k.bar([-0.62, ys + 1.7, -0.05], [-0.72, ys + 1.05, 0.2], 0.14, BR, 'metal', 7);
    k.bar([-0.72, ys + 1.05, 0.2], [-0.25, ys + 0.85, 0.62], 0.12, BR, 'metal', 7);
    k.ball(0.13, -0.25, ys + 0.85, 0.62, BR, 'metal');
    k.box(0.85, 0.07, 0.2, -0.05, ys + 0.86, 0.68, '#5e4424', 'metal', 0.15);
    // right arm raised with the stylus
    k.bar([0.62, ys + 1.7, -0.05], [0.74, ys + 1.08, 0.22], 0.14, BR, 'metal', 7);
    k.bar([0.74, ys + 1.08, 0.22], [0.48, ys + 1.6, 0.52], 0.12, BR, 'metal', 7);
    k.ball(0.13, 0.48, ys + 1.62, 0.52, BR, 'metal');
    k.bar([0.48, ys + 1.6, 0.56], [0.46, ys + 2.0, 0.6], 0.025, '#d8b860', 'metal', 5);
    k.m = base;
    // ground spotlights + a flower ring
    for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) k.box(0.35, 0.25, 0.35, sx * 3.0, 0.15, sz * 3.0, '#fff2cc', 'lit');
    { const g = new THREE.RingGeometry(3.7, 4.5, 4, 1, Math.PI / 4); g.rotateX(-Math.PI / 2); g.translate(0, 0.05, 0); k.put(g, '#5c4330'); }
    for (let i = 0; i < 44; i++) { const a = (i / 44) * Math.PI * 2, r = 4.1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) * 0.94; k.ball(0.2, Math.cos(a) * r, 0.22, Math.sin(a) * r, FLOWERS[i % FLOWERS.length], 'std', 1, 0.8, 1, 0); }
    // name plaque (Tamil + English) on the road face
    const t = textTex('திருவள்ளுவர்', { font: '700 92px "Tamil Sangam MN", "Noto Sans Tamil", "Latha", "DM Sans", sans-serif', color: '#e7c777', sub: 'THIRUVALLUVAR', subColor: '#e7c777', h: 130, pad: 22 });
    const pm = textMat(t.tex, '#ffd99a'); textMats.push(pm);
    const pw = 2.4;
    root.add(new THREE.Mesh(texPlanes(k, pw, pw / t.aspect, [[0, pedY + 1.25, 1.46, 0]]), pm));
    col(P.x, P.z, 3.5);
    keepOut.push([P.x, P.z, 6.5]);
    k.meshes(root);
  });

  // =============================================== 5. NATIONAL FLAG (OSM tags Kalpana Chawla Ground as "Indian Flag Post")
  run('flag', () => {
    const k = new Kit();
    const FX = -416, FZ = 389;
    k.frame(FX, FZ, 1, 0);
    [[3.0, 0.4], [2.3, 0.8], [1.6, 1.2]].forEach(([r, y]) => k.cyl(r, r, 0.4, 8, 0, y - 0.2, 0, r > 2.5 ? '#bdb5a5' : r > 2 ? '#d9d2c3' : '#ece6d8'));
    for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2 + Math.PI / 8; k.cyl(0.07, 0.07, 0.9, 6, Math.cos(a) * 2.7, 0.85, Math.sin(a) * 2.7, '#c9a24a', 'metal'); }
    for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; k.box(0.3, 0.18, 0.3, Math.cos(a) * 2.0, 0.85, Math.sin(a) * 2.0, '#fff2cc', 'lit'); }
    const H = 30;
    k.cyl(0.14, 0.32, H, 12, 0, 1.2 + H / 2, 0, '#dfe3e8', 'metal');
    k.ball(0.3, 0, 1.2 + H + 0.25, 0, '#e2bf55', 'metal');
    k.cyl(0.4, 0.4, 0.3, 10, 0, 1.2 + H - 0.4, 0, '#c9ccd1', 'metal');
    col(FX, FZ, 3.1);
    keepOut.push([FX, FZ, 12]);
    k.meshes(root);
    // the flag: 9 m × 6 m, waving in a vertex shader
    const FW = 9, FH = 6;
    const g = new THREE.PlaneGeometry(FW, FH, 36, 16); g.translate(FW / 2, -FH / 2, 0);
    const tex = flagTex();
    const m = new THREE.MeshStandardMaterial({ map: tex, side: THREE.DoubleSide, roughness: 0.85, emissive: new THREE.Color('#ffffff'), emissiveMap: tex, emissiveIntensity: 0 });
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = U.time;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <beginnormal_vertex>', `
          float fk = clamp(position.x / ${FW.toFixed(1)}, 0.0, 1.0);
          float ph = position.x * 0.75 - uTime * 4.2 + position.y * 0.22;
          float fw = sin(ph) + 0.35 * sin(ph * 2.1 + 1.3);
          float fd = (cos(ph) + 0.735 * cos(ph * 2.1 + 1.3)) * 0.75 * 0.55 * fk;
          vec3 objectNormal = normalize(vec3(-fd, 0.0, 1.0));
          #ifdef USE_TANGENT
          vec3 objectTangent = vec3( tangent.xyz );
          #endif`)
        .replace('#include <begin_vertex>', `
          vec3 transformed = vec3(position);
          transformed.z += fw * 0.55 * fk;
          transformed.x -= fk * fk * 0.35 + abs(fw) * fk * 0.12;
          transformed.y -= fk * fk * 0.45;`);
    };
    m.customProgramCacheKey = () => 'vit-flag';
    const flag = new THREE.Mesh(g, m);
    flag.position.set(FX, 1.2 + H - 0.55, FZ);
    flag.castShadow = true;
    root.add(flag);
    textMats.push(Object.assign(m, { _k: 0.25 }));
    anim.flag = flag;
  });

  // =============================================== 6. OUTDOOR STADIUM: galleries, floodlights, goals, helipads
  run('stadium', () => {
    const k = new Kit();
    const sb = bName('w741164862');
    if (sb) {
      // gallery steps on the track-facing (east) side of the pavilion
      let ea = null, eb = null, bestX = -1e9;
      for (let i = 0; i < sb.pts.length; i++) { const a = sb.pts[i], b = sb.pts[(i + 1) % sb.pts.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); const mx = (a[0] + b[0]) / 2; if (L > 40 && mx > bestX) { bestX = mx; ea = a; eb = b; } }
      const L = Math.hypot(eb[0] - ea[0], eb[1] - ea[1]);
      let dx = (eb[0] - ea[0]) / L, dz = (eb[1] - ea[1]) / L;
      if (pointInPoly((ea[0] + eb[0]) / 2 - dz * 2, (ea[1] + eb[1]) / 2 + dx * 2, sb.pts)) { dx = -dx; dz = -dz; }
      k.frame((ea[0] + eb[0]) / 2, (ea[1] + eb[1]) / 2, dx, dz);
      const half = L / 2 - 1, N = 8, tierD = 0.85, tierH = 0.55;
      const sections = Math.floor((half * 2) / 7.5);
      const secW = (half * 2) / sections;
      for (let i = 0; i < N; i++) {
        const z0 = i * tierD, top = tierH * (N - i);
        k.box(half * 2, top, tierD, 0, top / 2, z0 + tierD / 2, i % 2 ? '#c9c4ba' : '#d3cec4');
        for (let s = 0; s < sections; s++) {
          const x0 = -half + s * secW;
          const c = s % 2 ? '#2f5fa8' : '#e8b830';
          k.box(secW - 1.4, 0.18, 0.42, x0 + secW / 2 + 0.2, top + 0.09, z0 + tierD * 0.55, c);
        }
      }
      // front parapet + railing
      k.box(half * 2, 1.0, 0.25, 0, 0.5, N * tierD + 0.12, '#e7e2d8');
      k.box(half * 2, 0.06, 0.06, 0, 1.6, N * tierD + 0.12, '#4d5560', 'metal');
      for (let x = -half; x <= half; x += 2.5) k.box(0.05, 0.6, 0.05, x, 1.3, N * tierD + 0.12, '#4d5560', 'metal');
      // cantilevered roof over the galleries
      const roofY = 8.2;
      { const g = new THREE.BoxGeometry(half * 2 + 2, 0.22, 10.5); g.rotateX(0.07); g.translate(0, roofY, 4.0); k.put(g, '#eef0f2', 'metal'); }
      k.box(half * 2 + 2, 0.5, 0.3, 0, roofY - 0.1, 9.25, '#1f3d7a');
      for (let x = -half; x <= half + 0.1; x += secW * 2) {
        k.box(0.35, roofY, 0.35, x, roofY / 2, -0.3, '#7f8c99', 'metal');
        k.beam([x, roofY - 0.2, -0.3], [x, roofY - 0.6, 8.8], 0.18, 0.4, '#7f8c99', 'metal');
        k.beam([x, 3.5, -0.3], [x, roofY - 0.3, 4.5], 0.14, 0.14, '#7f8c99', 'metal');
      }
      for (let x = -half + 4; x < half; x += 8) k.box(0.8, 0.08, 0.4, x, roofY - 0.4, 6, '#fff6dc', 'lit');
      for (let x = -half + 2; x <= half - 2; x += 4) { const [wx, wz] = k.w(x, 3.6); col(wx, wz, 3.6); }
      keepOut.push(...Array.from({ length: Math.ceil(L / 8) + 1 }, (_, i) => [...k.w(-half + i * 8, 5), 7]));
    }
    // pitch frame from the running track
    const tr = data.areas.find((a) => a.kind === 'track');
    if (tr) {
      const Rc = minRect(tr.pts);
      const ax = Math.cos(Rc.ang), az = Math.sin(Rc.ang);
      k.frame(Rc.cx, Rc.cz, ax, az);
      // goalposts on the painted pitch's goal lines (same geometry as ground.js)
      const lane = 1.22, gl = Rc.w / 2 - (lane * 8.7 + Rc.h * 0.28);
      for (const s of [-1, 1]) {
        const x = s * gl;
        for (const z of [-3.66, 3.66]) { k.cyl(0.07, 0.07, 2.44, 8, x, 1.22, z, '#ffffff'); k.bar([x + s * 2, 0, z], [x, 2.44, z], 0.04, '#e6e6e6'); }
        k.bar([x, 2.44, -3.7], [x, 2.44, 3.7], 0.07, '#ffffff', 'std', 8);
        k.bar([x + s * 2, 0.02, -3.66], [x + s * 2, 0.02, 3.66], 0.04, '#e6e6e6');
        // net: sloping back + two side triangles
        const bx = x + s * 2;
        k.put(quad([[x, 2.44, -3.66], [x, 2.44, 3.66], [bx, 0, 3.66], [bx, 0, -3.66]]), '#f4f4f4', 'glass');
        for (const z of [-3.66, 3.66]) k.put(quad([[x, 2.44, z], [x, 0, z], [bx, 0, z], [bx, 0, z]]), '#f4f4f4', 'glass');
      }
      // floodlight towers at the four corners
      const beamGeos = [];
      for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) {
        const tx = sx * (Rc.w / 2 - 10), tz = sz * (Rc.h / 2 - 1);
        const H = 28, b0 = 1.3, b1 = 0.55;
        const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
        for (const [lx, lz] of legs) k.bar([tx + lx * b0, 0, tz + lz * b0], [tx + lx * b1, H, tz + lz * b1], 0.1, '#8d949b', 'metal', 4);
        for (let y = 0; y < H; y += 3.5) {
          const w0 = b0 + (b1 - b0) * (y / H), w1 = b0 + (b1 - b0) * ((y + 3.5) / H);
          for (let j = 0; j < 4; j++) {
            const [ax0, az0] = legs[j], [ax1, az1] = legs[(j + 1) % 4];
            k.bar([tx + ax0 * w0, y, tz + az0 * w0], [tx + ax1 * w1, y + 3.5, tz + az1 * w1], 0.04, '#9aa1a8', 'metal', 3);
            k.bar([tx + ax0 * w1, y + 3.5, tz + az0 * w1], [tx + ax1 * w1, y + 3.5, tz + az1 * w1], 0.04, '#9aa1a8', 'metal', 3);
          }
        }
        k.box(2.8, 0.3, 2.8, tx, 0.15, tz, '#b9b4aa');
        // lamp head facing the centre spot
        const face = Math.atan2(-tx, -tz);
        const hy = H + 1.6;
        const head = new Kit(); head.frame(0, 0, 1, 0);
        head.box(6.2, 3.4, 0.35, 0, 0, -0.25, '#5a6168', 'metal');
        for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) head.box(1.25, 0.9, 0.3, -2.25 + i * 1.5, -1.05 + j * 1.05, 0.05, '#fff7df', 'lit');
        head.box(6.6, 0.15, 1.6, 0, -1.9, -0.2, '#5a6168', 'metal');
        const M = new THREE.Matrix4().compose(new THREE.Vector3(...[tx, hy, tz]), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.42, face, 0, 'YXZ')), new THREE.Vector3(1, 1, 1));
        for (const [key, list] of Object.entries(head.b)) for (const gg of list) { gg.applyMatrix4(M); gg.applyMatrix4(k.m); (k.b[key] ||= []).push(gg); }
        // night light cone towards the pitch
        const dir = new THREE.Vector3(-tx, -hy, -tz); const len = dir.length() * 0.8;
        const cone = new THREE.CylinderGeometry(2.5, 16, 1, 16, 4, true); cone.translate(0, -0.5, 0);
        const CM = new THREE.Matrix4().compose(new THREE.Vector3(tx, hy, tz), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), dir.clone().normalize()), new THREE.Vector3(1, len, 1));
        beamGeos.push(glowGeo(cone, '#fff1d0', (x, y) => 0.035 * (1 + y) ** 1.8, CM.premultiply(k.m)));
        const [wx, wz] = k.w(tx, tz); col(wx, wz, 1.8); keepOut.push([wx, wz, 5]);
      }
      beams.push(...beamGeos);
      // floodlit turf: a soft additive pool over the infield
      const pool = new THREE.RingGeometry(0.01, 1, 48, 6); pool.rotateX(-Math.PI / 2);
      beams.push(glowGeo(pool, '#e8f2c8', (x, y, z) => 0.3 * (1 - Math.min(1, x * x + z * z)) ** 0.6, new THREE.Matrix4().makeScale(Rc.w / 2 - 6, 1, Rc.h / 2 - 4).premultiply(new THREE.Matrix4().makeTranslation(0, 0.16, 0)).premultiply(k.m)));
      // helipad "H" circles (OSM: Outdoor Stadium Helipad 1 & 2). Pad 2's OSM box straddles the goal line, so its
      // marking sits just behind the goal in the same box.
      const pads = [[43.3, -429.0], [...(() => { const u = -(gl + 12), v = 3.6; return [Rc.cx + u * ax - v * az, Rc.cz + u * az + v * ax]; })()]];
      const ht = helipadTex();
      const hg = mergeGeometries(pads.map(([x, z]) => { const g = new THREE.PlaneGeometry(13, 13); g.rotateX(-Math.PI / 2); g.rotateY(Math.atan2(-az, ax) + Math.PI / 2); g.translate(x, 0.13, z); return g; }));
      const hm = new THREE.Mesh(hg, new THREE.MeshStandardMaterial({ map: ht, transparent: true, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6, depthWrite: false }));
      hm.receiveShadow = true; hm.renderOrder = 1; root.add(hm);
    }
    k.meshes(root);
  });

  // =============================================== 7. RUBY TOWER construction site
  run('ruby', () => {
    const b = bName('w1558831284');
    if (!b) return;
    const k = new Kit(); k.frame(0, 0, 1, 0);
    const h = b.h || 21.6;
    const pts = b.pts;
    const cx = pts.reduce((s, p) => s + p[0], 0) / pts.length, cz = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    // outward-offset polygon for the site fence
    const off = 4.2;
    const lines = pts.map((a, i) => {
      const bb = pts[(i + 1) % pts.length]; const L = Math.hypot(bb[0] - a[0], bb[1] - a[1]);
      let nx = -(bb[1] - a[1]) / L, nz = (bb[0] - a[0]) / L;
      if (((a[0] + bb[0]) / 2 - cx) * nx + ((a[1] + bb[1]) / 2 - cz) * nz < 0) { nx = -nx; nz = -nz; }
      return { a, b: bb, L, nx, nz, p: [a[0] + nx * off, a[1] + nz * off], d: [(bb[0] - a[0]) / L, (bb[1] - a[1]) / L] };
    });
    const isect = (l1, l2) => {
      const [x1, z1] = l1.p, [dx1, dz1] = l1.d, [x2, z2] = l2.p, [dx2, dz2] = l2.d;
      const den = dx1 * dz2 - dz1 * dx2; if (Math.abs(den) < 1e-6) return [x2, z2];
      const t = ((x2 - x1) * dz2 - (z2 - z1) * dx2) / den; return [x1 + dx1 * t, z1 + dz1 * t];
    };
    const fence = lines.map((l, i) => isect(lines[(i - 1 + lines.length) % lines.length], l));
    // which edge faces the nearest road: gate + scaffolding go there
    const roadScore = (l) => { const mx = (l.a[0] + l.b[0]) / 2 + l.nx * 20, mz = (l.a[1] + l.b[1]) / 2 + l.nz * 20; let d = 200; for (const rd of world.roadGrid.query(mx, mz, 60)) if (rd.type !== 'footway') d = Math.min(d, distToPolyline(mx, mz, rd.pts)); return d; };
    const order = lines.map((l, i) => [roadScore(l), i]).sort((p, q) => p[0] - q[0]);
    const gateEdge = order[0][1];
    const GREEN = '#2f7d4a';
    for (let i = 0; i < fence.length; i++) {
      const a = fence[i], bb = fence[(i + 1) % fence.length];
      const L = Math.hypot(bb[0] - a[0], bb[1] - a[1]), dx = (bb[0] - a[0]) / L, dz = (bb[1] - a[1]) / L;
      k.frame(a[0], a[1], dx, dz);
      const gap = i === gateEdge ? [L / 2 - 5, L / 2 + 5] : null;
      const zin = pointInPoly(...k.w(L / 2, 1), fence) ? 1 : -1; // +1 if local +z points into the site
      const runs = gap ? [[0, gap[0]], [gap[1], L]] : [[0, L]];
      for (const [s0, s1] of runs) {
        const l = s1 - s0, m = (s0 + s1) / 2;
        k.box(l, 2.3, 0.06, m, 1.25, 0, GREEN);
        k.box(l, 0.1, 0.1, m, 2.45, 0, '#d8d4c8', 'metal');
        k.box(l, 0.25, 0.08, m, 0.13, 0, '#e4c22e');
        for (let s = s0; s <= s1 + 0.01; s += 3) k.box(0.09, 2.6, 0.09, s, 1.3, 0.06, '#9fa4a8', 'metal');
        for (let s = s0; s <= s1; s += 2.2) { const [wx, wz] = k.w(s, 0); col(wx, wz, 0.4); }
      }
      if (gap) {
        // open gate leaves + site board
        for (const sg of [-1, 1]) k.box(4.6, 2.2, 0.06, L / 2 + sg * 3.6, 1.2, zin * 1.7, '#2f6fb2', 'std', sg * zin * 0.8);
        k.box(0.15, 4.2, 0.15, L / 2 - 8, 2.1, -zin * 0.5, '#7a7d80', 'metal'); k.box(0.15, 4.2, 0.15, L / 2 - 12, 2.1, -zin * 0.5, '#7a7d80', 'metal');
        k.box(4.6, 2.0, 0.1, L / 2 - 10, 3.3, -zin * 0.42, '#f3f1ea');
        const st = textTex('SAFETY FIRST', { font: '800 80px "DM Sans", system-ui, sans-serif', color: '#c62828', sub: 'HELMET  ·  SHOES  ·  JACKET', subColor: '#1d2c4c', bg: '#f3f1ea', h: 110, pad: 18 });
        const sm = new THREE.MeshStandardMaterial({ map: st.tex, roughness: 0.7 });
        root.add(new THREE.Mesh(texPlanes(k, 4.3, 4.3 / st.aspect, [[L / 2 - 10, 3.3, -zin * 0.48, zin > 0 ? Math.PI : 0]]), sm));
        // heaps, bricks and the site office inside the gate
        const yard = (u, v) => [L / 2 + u, zin * v];
        const heap = (u, v, r, hh, c) => { const [x, z] = yard(u, v); const g = new THREE.ConeGeometry(r, hh, 11, 2); const p = g.attributes.position; for (let j = 0; j < p.count; j++) { const yy = p.getY(j); if (yy < hh / 2 - 0.01) { p.setX(j, p.getX(j) * (0.9 + Math.random() * 0.2)); p.setZ(j, p.getZ(j) * (0.9 + Math.random() * 0.2)); } } g.computeVertexNormals(); g.translate(x, hh / 2, z); k.put(g, c); const [wx, wz] = k.w(x, z); col(wx, wz, r * 0.8); };
        heap(-14, 2.0, 1.7, 1.4, '#d6b37c'); heap(-18, 2.0, 1.5, 1.1, '#cfa96f'); heap(13, 2.0, 1.6, 1.2, '#8e8b86');
        for (let j = 0; j < 3; j++) { const [x, z] = yard(18 + j * 1.6, 2.0); k.box(1.2, 0.9, 1.0, x, 0.45, z, '#a8492f'); }
        { const [x, z] = yard(23, 2.0); k.box(3.2, 0.25, 1.2, x, 0.12, z, '#6e5136'); for (let j = 0; j < 5; j++) k.box(3.0, 0.1, 0.14, x, 0.3 + j * 0.11, z - 0.4 + (j % 3) * 0.3, '#7d7f82', 'metal'); }
      }
    }
    // scaffolding + green safety net on the road façade and the longest other façade
    const other = lines.map((l, i) => [l.L, i]).filter(([, i]) => i !== gateEdge).sort((p, q) => q[0] - p[0])[0][1];
    for (const ei of [gateEdge, other]) {
      const l = lines[ei];
      const L = l.L;
      // frame along the building edge with +z pointing out of the building
      const dx = l.d[0], dz = l.d[1];
      let sgn = (-dz * l.nx + dx * l.nz) > 0 ? 1 : -1;
      k.frame(sgn > 0 ? l.a[0] : l.b[0], sgn > 0 ? l.a[1] : l.b[1], dx * sgn, dz * sgn);
      const top = h + 1.2;
      for (const z of [1.0, 2.2]) {
        for (let x = 1; x < L - 0.5; x += 2.5) k.box(0.07, top, 0.07, x, top / 2, z, '#9da3a8', 'metal');
        for (let y = 2; y <= top; y += 2) k.box(L - 1.6, 0.06, 0.06, L / 2, y, z, '#9da3a8', 'metal');
      }
      for (let y = 4; y <= top; y += 4) k.box(L - 1.8, 0.06, 1.3, L / 2, y, 1.6, '#a88454');
      for (let x = 1; x < L - 5; x += 5) k.beam([x, 0.1, 2.25], [x + 5, 10, 2.25], 0.05, 0.05, '#9da3a8', 'metal');
      const nets = [[0.12, 0.38], [0.5, 0.7], [0.82, 0.95]];
      for (const [u0, u1] of nets) k.box((u1 - u0) * L, top * 0.55, 0.03, ((u0 + u1) / 2) * L, top * 0.72, 2.45, '#2f9a55', 'glass');
    }
    // next floor going up: columns with rebar on the roof
    {
      k.frame(0, 0, 1, 0);
      const r2 = minRect(pts);
      const ca = Math.cos(r2.ang), sa = Math.sin(r2.ang);
      for (let u = -r2.w / 2 + 4; u < r2.w / 2 - 3; u += 7.5) for (let v = -r2.h / 2 + 4; v < r2.h / 2 - 3; v += 7.5) {
        const x = r2.cx + u * ca - v * sa, z = r2.cz + u * sa + v * ca;
        if (!pointInPoly(x, z, pts)) continue;
        const tall = R() < 0.55;
        if (tall) { k.box(0.55, 3.2, 0.55, x, h + 1.6, z, '#a19c93'); for (const [ox, oz] of [[-0.18, -0.18], [0.18, 0.18], [-0.18, 0.18], [0.18, -0.18]]) k.box(0.04, 1.4, 0.04, x + ox, h + 3.9, z + oz, '#5b4b3f', 'metal'); }
        else for (const [ox, oz] of [[-0.18, -0.18], [0.18, 0.18], [-0.18, 0.18], [0.18, -0.18]]) k.box(0.04, 1.6, 0.04, x + ox, h + 0.8, z + oz, '#5b4b3f', 'metal');
      }
    }
    // tower crane: mast through the slab, jib slews in update()
    const MX = 511, MZ = 63, MH = 52;
    const mx = pointInPoly(MX, MZ, pts) ? MX : cx, mz = pointInPoly(MX, MZ, pts) ? MZ : cz;
    k.frame(mx, mz, 1, 0);
    const YEL = '#f2b630', w = 1.0;
    for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) k.box(0.18, MH, 0.18, lx * w, MH / 2, lz * w, YEL, 'metal');
    for (let y = 0; y < MH; y += 2) {
      for (const [a, b2] of [[[-1, -1], [1, -1]], [[1, -1], [1, 1]], [[1, 1], [-1, 1]], [[-1, 1], [-1, -1]]]) {
        k.beam([a[0] * w, y, a[1] * w], [b2[0] * w, y + 2, b2[1] * w], 0.07, 0.07, YEL, 'metal');
        k.beam([a[0] * w, y + 2, a[1] * w], [b2[0] * w, y + 2, b2[1] * w], 0.07, 0.07, YEL, 'metal');
      }
    }
    k.box(3.2, 0.8, 3.2, 0, h + 0.4, 0, '#8f8a82');
    k.box(2.6, 0.6, 2.6, 0, MH + 0.3, 0, '#3a3a3a', 'metal');
    k.meshes(root);
    // slewing part
    const jib = new THREE.Group(); jib.position.set(mx, MH + 0.6, mz); root.add(jib);
    const j = new Kit(); j.frame(0, 0, 1, 0);
    const JL = 46, CJ = 14;
    for (let x = 0; x < JL; x += 2.5) {
      const x1 = Math.min(JL, x + 2.5);
      for (const z of [-0.7, 0.7]) { j.beam([x, 0, z], [x1, 0, z], 0.1, 0.1, YEL, 'metal'); j.beam([x, 0, z], [x1, 1.4, 0], 0.06, 0.06, YEL, 'metal'); }
      j.beam([x, 1.4, 0], [x1, 1.4, 0], 0.1, 0.1, YEL, 'metal');
      j.beam([x1, 0, -0.7], [x1, 0, 0.7], 0.06, 0.06, YEL, 'metal');
    }
    j.box(CJ, 0.25, 2.2, -CJ / 2, 0.1, 0, YEL, 'metal');
    for (const z of [-1, 1]) j.box(CJ, 0.6, 0.12, -CJ / 2, 0.5, z * 1.05, YEL, 'metal');
    for (let i = 0; i < 4; i++) j.box(0.9, 2.2, 2.0, -CJ + 0.6 + i * 1.0, -0.6, 0, '#b5b0a6');
    j.box(2.0, 1.2, 1.4, -5, 0.9, 0, '#6d7177', 'metal'); // winch house
    // A-frame apex with ties
    const AH = 7;
    for (const [lx, lz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) j.beam([lx * w, 0, lz * w], [0, AH, 0], 0.12, 0.12, YEL, 'metal');
    j.bar([0, AH, 0], [28, 1.4, 0], 0.05, '#6a6a6a', 'metal', 4); j.bar([0, AH, 0], [-CJ + 0.5, 0.6, 0], 0.05, '#6a6a6a', 'metal', 4);
    j.box(0.3, 0.3, 0.3, 0, AH + 0.2, 0, '#ff2a1a', 'lit'); j.box(0.3, 0.3, 0.3, JL, 0.4, 0, '#ff2a1a', 'lit'); j.box(0.3, 0.3, 0.3, -CJ, 0.9, 0, '#ff2a1a', 'lit');
    // operator cab
    j.box(1.6, 2.0, 1.6, 1.4, -1.4, 1.9, '#f2f0ea'); j.box(1.62, 1.0, 1.0, 1.55, -1.0, 1.9, '#3c5b75');
    j.meshes(jib);
    // trolley + hook (slides along the jib)
    const tk = new Kit(); tk.frame(0, 0, 1, 0);
    tk.box(1.6, 0.4, 1.6, 0, -0.3, 0, '#3a3d42', 'metal');
    const drop = 24;
    for (const z of [-0.2, 0.2]) tk.box(0.03, drop, 0.03, 0, -0.5 - drop / 2, z, '#222', 'metal');
    tk.box(0.7, 0.8, 0.5, 0, -0.9 - drop, 0, YEL, 'metal');
    tk.ball(0.25, 0, -1.5 - drop, 0, '#444', 'metal');
    const trolley = new THREE.Group(); jib.add(trolley); tk.meshes(trolley);
    anim.crane = { jib, trolley, JL };
    keepPolys.push(fence);
  });

  // =============================================== 8. VIT LAKE: perimeter railing, NO ENTRY boards, aerator fountains, the service
  // boat, benches outside the railing, lotus, egrets, ducks. The lake has been fenced off and closed for years: it is a
  // recycled-water reservoir now, a view point and nothing else (r/Vit), so the old jetty is gone.
  run('lake', () => {
    const lake = data.areas.find((a) => a.name === 'VIT Lake');
    if (!lake) return;
    const k = new Kit();
    const lp = lake.pts;
    // the long north shore near TT (ducks paddle off it, the service boat is moored there)
    let ea = lp[0], eb = lp[1], bl = 0;
    for (let i = 0; i < lp.length; i++) { const a = lp[i], b = lp[(i + 1) % lp.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > bl && (a[1] + b[1]) / 2 < lake.c[1]) { bl = L; ea = a; eb = b; } }
    const dx = (eb[0] - ea[0]) / bl, dz = (eb[1] - ea[1]) / bl;
    const jx = ea[0] + (eb[0] - ea[0]) * 0.45, jz = ea[1] + (eb[1] - ea[1]) * 0.45;
    const into = pointInPoly(jx - dz * 3, jz + dx * 3, lp) ? 1 : -1;
    // ---- the railing, just outside the waterline; it steps in where a path hugs the shore and breaks for buildings
    k.frame(0, 0, 1, 0);
    const RAIL = '#2f4a3a';
    const fenceOK = (x, z) => {
      for (const rd of world.roadGrid.query(x, z, 12)) if (distToPolyline(x, z, rd.pts) < rd.w / 2 + 0.35) return false;
      for (const bb of world.buildingGrid.query(x, z, 2)) if (pointInPoly(x, z, bb.pts)) return false;
      return !world.waters.some((w) => pointInPoly(x, z, w.pts));
    };
    const fp = [];
    for (let i = 0; i < lp.length; i++) {
      const a = lp[i], b = lp[(i + 1) % lp.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.05) continue;
      let nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
      if (pointInPoly((a[0] + b[0]) / 2 + nx * 0.5, (a[1] + b[1]) / 2 + nz * 0.5, lp)) { nx = -nx; nz = -nz; }
      const n = Math.max(1, Math.round(L / 2.6));
      for (let q = 0; q < n; q++) {
        const t = q / n, x0 = a[0] + (b[0] - a[0]) * t, z0 = a[1] + (b[1] - a[1]) * t;
        let pt = null;
        for (const d of [1.7, 1.1, 0.6]) { const x = x0 + nx * d, z = z0 + nz * d; if (fenceOK(x, z)) { pt = [x, z, nx, nz]; break; } }
        fp.push(pt);
      }
    }
    let posts = 0;
    const boards = [];
    let sinceBoard = 30;
    for (let i = 0; i < fp.length; i++) {
      const p = fp[i], q = fp[(i + 1) % fp.length];
      if (!p) { sinceBoard += 2.6; continue; }
      k.box(0.09, 1.55, 0.09, p[0], 0.775, p[1], RAIL); posts++;
      col(p[0], p[1], 0.3);
      if (!q) continue;
      const L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L > 4.5) continue;
      k.bar([p[0], 1.48, p[1]], [q[0], 1.48, q[1]], 0.035, RAIL, 'std', 4);
      k.bar([p[0], 0.12, p[1]], [q[0], 0.12, q[1]], 0.03, RAIL, 'std', 4);
      k.put(quad([[p[0], 0.12, p[1]], [q[0], 0.12, q[1]], [q[0], 1.46, q[1]], [p[0], 1.46, p[1]]]), '#3d5a45', 'glass');
      col((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, 0.45);
      sinceBoard += L;
      if (sinceBoard > 55) { boards.push([(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, p[2], p[3]]); sinceBoard = 0; }
    }
    // NO ENTRY boards hung on the railing, facing the path
    if (boards.length) {
      const tex = canvasTex(384, 256, (x, W, H) => {
        x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H);
        x.fillStyle = '#c62828'; x.fillRect(0, 0, W, 96); x.fillRect(0, H - 14, W, 14);
        x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = '#ffffff'; x.font = '800 64px "DM Sans", system-ui, sans-serif'; x.fillText('NO ENTRY', W / 2, 52);
        x.fillStyle = '#1d1d1d'; x.font = '800 34px "DM Sans", system-ui, sans-serif'; x.fillText('RESTRICTED AREA', W / 2, 128);
        x.font = '600 22px "DM Sans", system-ui, sans-serif'; x.fillText('Recycled-water reservoir · keep off', W / 2, 166);
        x.font = '700 28px "Tamil Sangam MN", "Noto Sans Tamil", "Latha", sans-serif'; x.fillStyle = '#c62828'; x.fillText('அனுமதி இல்லை', W / 2, 208);
      });
      const gs = boards.map(([x, z, nx, nz]) => { const g = new THREE.PlaneGeometry(1.05, 0.7); g.rotateY(Math.atan2(nx, nz)); g.translate(x + nx * 0.07, 1.0, z + nz * 0.07); return g; });
      for (const [x, z, nx, nz] of boards) k.box(1.12, 0.77, 0.04, x + nx * 0.04, 1.0, z + nz * 0.04, '#d8d8d8', 'std', Math.atan2(nx, nz));
      const bmat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, emissive: new THREE.Color('#ffffff'), emissiveMap: tex, emissiveIntensity: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
      textMats.push(Object.assign(bmat, { _k: 0.35 }));
      root.add(new THREE.Mesh(mergeGeometries(gs), bmat));
    }
    // aerator fountains on floats along the lake's long axis
    {
      const Rc = minRect(lp), ca = Math.cos(Rc.ang), sa = Math.sin(Rc.ang);
      const shoreD = (x, z) => { let d = 1e9; for (let i = 0; i < lp.length; i++) { const a = lp[i], b = lp[(i + 1) % lp.length]; d = Math.min(d, distToPolyline(x, z, [a, b])); } return d; };
      const jets = new Jets(); let nF = 0;
      for (const t of [-0.3, 0, 0.3]) {
        let fx = Rc.cx + ca * Rc.w * t, fz = Rc.cz + sa * Rc.w * t;
        if (!pointInPoly(fx, fz, lp) || shoreD(fx, fz) < 14) {
          let ok = false;
          for (let v = -1; v <= 1 && !ok; v += 0.25) { const x = fx - sa * Rc.h * v * 0.4, z = fz + ca * Rc.h * v * 0.4; if (pointInPoly(x, z, lp) && shoreD(x, z) >= 14) { fx = x; fz = z; ok = true; } }
          if (!ok) continue;
        }
        k.cyl(0.9, 1.0, 0.3, 12, fx, 0.12, fz, '#2f3338');
        k.cyl(0.14, 0.18, 0.4, 8, fx, 0.4, fz, '#8d949b');
        { const g = new THREE.RingGeometry(1.0, 2.4, 20); g.rotateX(-Math.PI / 2); g.translate(fx, 0.13, fz); k.put(g, '#cfe6ee', 'glass'); }
        for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; k.box(0.22, 0.06, 0.22, fx + Math.cos(a) * 0.62, 0.3, fz + Math.sin(a) * 0.62, '#ffe2a8', 'lit'); }
        // a fat aerator plume: chunky droplets so it reads from across the lake
        for (let i = 0; i < 160 * quality; i++) { const a = Math.random() * 6.28, sp = 0.4 + Math.random() * 1.5; jets.stream(fx, 0.55, fz, Math.cos(a) * sp, 7.0 + Math.random() * 1.8, Math.sin(a) * sp, 0.1, 1, 3.2); }
        for (let i = 0; i < 60 * quality; i++) { const a = Math.random() * 6.28, sp = Math.random() * 0.3; jets.stream(fx, 0.55, fz, Math.cos(a) * sp, 9.5 + Math.random() * 1.2, Math.sin(a) * sp, 0.1, 1, 2.6); }
        (anim.fountainAt ||= []).push([Math.round(fx), Math.round(fz)]);
        nF++;
      }
      if (nF) jetSets.push([jets, Rc.cx, Rc.cz, Math.max(Rc.w, Rc.h) / 2 + 10]);
      anim.lakeFountains = nF;
    }
    // the service boat, moored inside the railing off the north shore
    {
      const bx = jx - dz * into * 6, bz = jz + dx * into * 6;
      if (pointInPoly(bx, bz, lp)) {
        const bk = new Kit(); bk.frame(bx, bz, dx, dz);
        bk.box(3.4, 0.5, 1.3, 0, 0.3, 0, '#f2f2ee');
        bk.box(3.45, 0.12, 1.35, 0, 0.58, 0, '#1f5fa8');
        { const g = new THREE.CylinderGeometry(0.01, 0.66, 1.0, 4, 1); g.rotateY(Math.PI / 4); g.rotateZ(-Math.PI / 2); g.scale(1, 0.75, 1); g.translate(2.2, 0.36, 0); bk.put(g, '#f2f2ee'); }
        bk.box(0.3, 0.06, 1.15, 0.4, 0.58, 0, '#8a5a3a'); bk.box(0.3, 0.06, 1.15, -0.9, 0.58, 0, '#8a5a3a');
        bk.box(0.35, 0.55, 0.3, -1.85, 0.75, 0, '#2b2b2b'); bk.box(0.12, 0.6, 0.12, -1.95, 0.3, 0, '#3a3a3a');
        bk.box(0.5, 0.3, 0.35, 1.0, 0.75, 0.2, '#e86a1f'); // life jacket heap
        for (const [key, list] of Object.entries(bk.b)) (k.b[key] ||= []).push(...list);
        k.bar([bx + dz * into * 5.2, 0, bz - dx * into * 5.2], [bx + dz * into * 5.2, 1.0, bz - dx * into * 5.2], 0.08, '#6e4a31');
        k.bar([bx + dz * into * 5.2, 0.8, bz - dx * into * 5.2], [bx + dx * 1.7, 0.55, bz + dz * 1.7], 0.015, '#d8c8a0', 'std', 3);
      }
    }
    // benches set back from the shore, facing the water, where there's room
    k.frame(0, 0, 1, 0);
    const bench = (x, z, fx, fz) => {
      const kk = new Kit(); kk.frame(x, z, fz, -fx);
      kk.box(0.18, 0.42, 0.42, -0.75, 0.21, 0, '#9a958c'); kk.box(0.18, 0.42, 0.42, 0.75, 0.21, 0, '#9a958c');
      for (let i = 0; i < 3; i++) kk.box(1.9, 0.06, 0.13, 0, 0.45, -0.15 + i * 0.15, '#8a5a3a');
      kk.box(0.1, 0.5, 0.1, -0.75, 0.7, -0.24, '#9a958c'); kk.box(0.1, 0.5, 0.1, 0.75, 0.7, -0.24, '#9a958c');
      for (let i = 0; i < 2; i++) kk.box(1.9, 0.12, 0.05, 0, 0.66 + i * 0.2, -0.26, '#8a5a3a', 'std', 0, -0.15);
      for (const [key, list] of Object.entries(kk.b)) (k.b[key] ||= []).push(...list);
      col(x, z, 0.75);
    };
    let nb = 0;
    const walk = (fn, step, offIn) => {
      for (let i = 0; i < lp.length; i++) {
        const a = lp[i], b = lp[(i + 1) % lp.length], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        let nx = -(b[1] - a[1]) / L, nz = (b[0] - a[0]) / L;
        if (pointInPoly((a[0] + b[0]) / 2 + nx, (a[1] + b[1]) / 2 + nz, lp)) { nx = -nx; nz = -nz; } // n points out of the lake
        for (let s = step / 2; s < L - 1; s += step) fn(a[0] + ((b[0] - a[0]) * s) / L, a[1] + ((b[1] - a[1]) * s) / L, nx, nz, i);
      }
    };
    const clearAt = (x, z, r) => {
      for (const rd of world.roadGrid.query(x, z, 15)) if (distToPolyline(x, z, rd.pts) < rd.w / 2 + 0.9) return false;
      for (const bb of world.buildingGrid.query(x, z, 3)) if (pointInPoly(x, z, bb.pts)) return false;
      for (const t of world.treeGrid.query(x, z, r + 1)) if (Math.hypot(t[0] - x, t[1] - z) < r) return false;
      if (world.waters.some((w) => pointInPoly(x, z, w.pts))) return false;
      return data.boundary.some((B) => pointInPoly(x, z, B));
    };
    walk((x, z, nx, nz) => {
      if (nb >= 26) return;
      const bx = x + nx * 4.3, bz = z + nz * 4.3;
      if (!clearAt(bx, bz, 2.2)) return;
      bench(bx, bz, -nx, -nz); nb++;
    }, 19);
    // lotus pads and flowers in the shallows
    walk((x, z, nx, nz) => {
      if (R() < 0.45) return;
      const cx = x - nx * (3 + R() * 5), cz = z - nz * (3 + R() * 5);
      for (let i = 0; i < 9; i++) {
        const px = cx + (R() - 0.5) * 6, pz = cz + (R() - 0.5) * 6;
        if (!pointInPoly(px, pz, lp)) continue;
        const r = 0.35 + R() * 0.5;
        const g = new THREE.CircleGeometry(r, 9, 0.4, Math.PI * 2 - 0.4); g.rotateX(-Math.PI / 2); g.rotateY(R() * 6.28); g.translate(px, 0.135, pz);
        k.put(g, R() < 0.5 ? '#3f7f3a' : '#4e9142');
        if (R() < 0.18) { const f = new THREE.ConeGeometry(0.16, 0.28, 6); f.rotateX(Math.PI); f.translate(px + 0.1, 0.32, pz); k.put(f, '#f08cb4'); k.ball(0.07, px + 0.1, 0.36, pz, '#ffe07a', 'std', 1, 1, 1, 0); }
      }
    }, 16);
    // egrets standing in the shallows
    let ne = 0;
    walk((x, z, nx, nz) => {
      if (ne >= 0 || R() < 0.7) return; // no egrets: students only ever mention crows here
      const ex = x - nx * 1.2, ez = z - nz * 1.2;
      if (!pointInPoly(ex, ez, lp)) return;
      const e = new Kit(); e.frame(ex, ez, nz, -nx);
      e.bar([0.05, 0.1, 0], [0.05, 0.62, 0], 0.018, '#3a3a2e'); e.bar([-0.07, 0.1, 0.02], [-0.04, 0.62, 0], 0.018, '#3a3a2e');
      e.ball(0.22, 0, 0.78, 0, '#f7f7f2', 'std', 0.85, 0.8, 1.7);
      e.bar([0, 0.88, 0.28], [0, 1.12, 0.32], 0.045, '#f7f7f2'); e.bar([0, 1.12, 0.32], [0, 1.24, 0.42], 0.04, '#f7f7f2');
      e.ball(0.07, 0, 1.26, 0.44, '#f7f7f2', 'std', 1, 1, 1.2);
      const bk = new THREE.ConeGeometry(0.025, 0.2, 5); bk.rotateX(Math.PI / 2 + 0.2); bk.translate(0, 1.24, 0.58); e.put(bk, '#e0b52a');
      for (const [key, list] of Object.entries(e.b)) (k.b[key] ||= []).push(...list);
      ne++;
    }, 13);
    k.meshes(root, { shadow: true });
    // ducks paddling in slow loops near the north shore
    const dk = new Kit(); dk.frame(0, 0, 1, 0);
    dk.ball(0.2, 0, 0.14, 0, '#8b6a46', 'std', 1, 0.6, 1.5); dk.ball(0.1, 0, 0.34, 0.2, '#2f6a3e', 'std'); dk.ball(0.06, 0, 0.12, -0.3, '#6b5136', 'std');
    { const bk = new THREE.ConeGeometry(0.04, 0.12, 5); bk.rotateX(Math.PI / 2); bk.translate(0, 0.32, 0.33); dk.put(bk, '#e3a531'); }
    const duckGeo = mergeGeometries(dk.b.std);
    const nd = 0; // the reservoir has no ducks either
    const ducks = new THREE.InstancedMesh(duckGeo, MATS.std, nd);
    ducks.frustumCulled = false; root.add(ducks);
    const loops = [];
    for (let i = 0; i < nd; i++) {
      for (let t = 0; t < 30; t++) {
        const s = 0.15 + R() * 0.7;
        const x = ea[0] + (eb[0] - ea[0]) * s, z = ea[1] + (eb[1] - ea[1]) * s, off = 7 + R() * 14;
        const cx = x - dz * into * off, cz = z + dx * into * off;
        const r = 2 + R() * 3;
        if ([0, 1, 2, 3].every((q) => pointInPoly(cx + Math.cos(q * 1.57) * (r + 1), cz + Math.sin(q * 1.57) * (r + 1), lp))) { loops.push([cx, cz, r, R() * 6.28, (0.12 + R() * 0.1) * (R() < 0.5 ? -1 : 1)]); break; }
      }
    }
    ducks.count = loops.length;
    anim.lakeInfo = { benches: nb, egrets: ne, ducks: loops.length, railPosts: posts, noEntry: boards.length, fountains: anim.fountainAt };
    anim.ducks = { mesh: ducks, loops, M: new THREE.Matrix4(), Q: new THREE.Quaternion(), P: new THREE.Vector3(), S: new THREE.Vector3(1, 1, 1) };
  });

  // signage helper: dark letters on a façade, facing (nx,nz), centred at (x,y,z); width capped at maxW
  const wallSign = (text, x, y, z, nx, nz, letterH, maxW, { color = '#2e2924', font = '700 96px "DM Serif Display", Georgia, serif', glow = '#ffe9c4' } = {}) => {
    const t = textTex(text, { font, color, h: 150, pad: 20 });
    let w = letterH * t.aspect * 1.2; if (w > maxW) w = maxW;
    const g = new THREE.PlaneGeometry(w, w / t.aspect); g.rotateY(Math.atan2(nx, nz)); g.translate(x + nx * 0.06, y, z + nz * 0.06);
    const m = textMat(t.tex, glow); textMats.push(Object.assign(m, { _k: 0.6 }));
    root.add(new THREE.Mesh(g, m));
  };

  // =============================================== 9. SJT: rooftop pergolas, grey-clad centre bay, porte-cochère
  // Photos: SJT is a cream block with paired punched windows. Its signature is the white slatted pergolas on the roof
  // (over both wings and the centre), a grey-clad bay framed in dark grey above the entrance, and a grey porte-cochère.
  run('sjt', () => {
    const b = bName('r20995799');
    if (!b) return;
    const h = b.h || 35.1, st = 3.9;
    const k = new Kit(); k.frame(0, 0, 1, 0);
    const WHITE = '#f6f5f0';
    const pts = b.pts, n = pts.length;
    const ccw = (() => { let a = 0; for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a > 0 ? 1 : -1; })();
    const y0 = h + 0.9, y1 = h + 4.4;
    for (let i = 0; i < n; i++) {
      const a = pts[i], c = pts[(i + 1) % n], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 12) continue;
      const dx = (c[0] - a[0]) / len, dz = (c[1] - a[1]) / len;
      let nx = -dz * -ccw, nz = dx * -ccw; // outward normal
      const mx = (a[0] + c[0]) / 2, mz = (a[1] + c[1]) / 2;
      if (pointInPoly(mx + nx * 1.5, mz + nz * 1.5, pts)) { nx = -nx; nz = -nz; }
      const ang = Math.atan2(-dz, dx);
      const L = len - 3, D = 7.5, over = 1.4; // span along the edge, depth inward, overhang outward
      const at = (u, v) => [mx + dx * u - nx * v, mz + dz * u - nz * v];
      // perimeter beams
      for (const v of [-over, D]) { const [x, z] = at(0, v); k.box(L, 0.45, 0.35, x, y1, z, WHITE, 'std', ang); }
      for (const u of [-L / 2, L / 2]) { const [x, z] = at(u, (D - over) / 2); k.box(0.35, 0.45, D + over, x, y1, z, WHITE, 'std', ang); }
      // slats across the frame
      for (let u = -L / 2 + 0.9; u < L / 2 - 0.4; u += 0.95) { const [x, z] = at(u, (D - over) / 2); k.box(0.14, 0.32, D + over, x, y1 + 0.36, z, WHITE, 'std', ang); }
      // posts on the inner line and at the corners of the outer line
      for (let u = -L / 2; u <= L / 2 + 0.01; u += L / Math.max(1, Math.round(L / 8))) { const [x, z] = at(u, D); k.box(0.4, y1 - y0, 0.4, x, (y0 + y1) / 2, z, WHITE); }
      for (const u of [-L / 2, L / 2]) { const [x, z] = at(u, 0.3); k.box(0.4, y1 - y0, 0.4, x, (y0 + y1) / 2, z, WHITE); }
    }
    // grey-clad bay above the entrance with its dark frame, and the porte-cochère in front
    const e = b.entrance;
    if (e) {
      k.frame(e.mx, e.mz, e.nz, -e.nx);
      const W = Math.min(15, e.len * 0.38), yb = st * 1.2, yt = st * 6.4;
      k.box(W, yt - yb, 0.25, 0, (yb + yt) / 2, 0.14, '#9a9fa5');
      for (let y = yb + st * 0.3; y < yt - 0.5; y += st) for (const x of [-W / 4, W / 4]) { k.box(W * 0.3, st * 0.42, 0.06, x, y + st * 0.2, 0.3, '#39424b'); k.box(W * 0.3 + 0.25, 0.12, 0.08, x, y, 0.3, '#c9ccd0'); }
      const FR = '#4d5258', fw = 1.3;
      for (const sx of [-1, 1]) k.box(fw, yt - yb + 1.2, 0.9, sx * (W / 2 - fw / 2 + 0.6), (yb + yt) / 2 - 0.6 + 0.6, 0.45, FR);
      k.box(W + 1.2 + fw, fw, 0.9, 0, yt + 0.6, 0.45, FR);
      const cw = Math.min(16, e.len * 0.42), cd = 10, cy = 6.2, GREY = '#868c93';
      k.box(cw, 1.1, cd, 0, cy + 0.55, cd / 2 + 0.3, GREY);
      k.box(cw + 0.2, 0.1, cd + 0.2, 0, cy + 1.12, cd / 2 + 0.3, '#9da3a9');
      k.box(cw - 0.6, 0.05, cd - 0.6, 0, cy - 0.02, cd / 2 + 0.3, '#d9dcdf');
      for (let x = -cw / 2 + 2; x < cw / 2 - 1; x += 3.5) k.box(0.6, 0.06, 0.6, x, cy - 0.06, cd / 2, '#fff1d0', 'lit');
      for (const sx of [-1, 1]) for (const zz of [cd - 0.8, 2.2]) { k.box(0.7, cy, 0.7, sx * (cw / 2 - 0.9), cy / 2, zz, '#7b8188'); const [wx, wz] = k.w(sx * (cw / 2 - 0.9), zz); col(wx, wz, 0.5); }
    }
    k.meshes(root);
  });

  // =============================================== 10. ANNA AUDITORIUM: flat roof with a deep overhanging fascia
  // Photos show a plain cream box whose roof slab cantilevers ~3 m all round as a tall fascia band, lettered
  // "ANNA AUDITORIUM அண்ணா அரங்கம்" above the entrance. (There is no vault.)
  run('anna', () => {
    const b = bName('w1548342976');
    if (!b) return;
    const k = new Kit();
    const r = minRect(b.pts);
    k.frame(r.cx, r.cz, Math.cos(r.ang), Math.sin(r.ang));
    const h = b.h || 13.2, over = 3.2, fh = 2.2;
    k.box(r.w + over * 2, fh, r.h + over * 2, 0, h + 1.0 - fh / 2, 0, '#efeae0');
    k.box(r.w + over * 2 - 0.4, 0.05, r.h + over * 2 - 0.4, 0, h + 1.0 - fh - 0.03, 0, '#d9d2c4'); // soffit
    // panel joints on the fascia
    for (let x = -r.w / 2 - over + 3; x < r.w / 2 + over - 1; x += 3) for (const f of [-1, 1]) k.box(0.05, fh - 0.1, 0.04, x, h + 1.0 - fh / 2, f * (r.h / 2 + over + 0.01), '#cfc8ba');
    for (let z = -r.h / 2 - over + 3; z < r.h / 2 + over - 1; z += 3) for (const f of [-1, 1]) k.box(0.04, fh - 0.1, 0.05, f * (r.w / 2 + over + 0.01), h + 1.0 - fh / 2, z, '#cfc8ba');
    const e = b.entrance;
    if (e) {
      // wooden double doors up a short flight of steps on the entrance side (photo)
      const kd = new Kit(); kd.frame(e.mx, e.mz, e.nz, -e.nx);
      for (const x of [-e.len * 0.22, e.len * 0.22]) {
        kd.box(2.6, 3.0, 0.2, x, 1.5 + 0.9, 0.1, '#6b4a2c'); kd.box(3.0, 0.2, 0.3, x, 3.0 + 0.95, 0.12, '#4a3220');
        kd.box(0.04, 3.0, 0.06, x, 1.5 + 0.9, 0.22, '#3a2616');
        kd.box(3.6, 0.9, 2.2, x, 0.45, 1.1, '#e3dccd');
      }
      for (const [o, m] of Object.entries(kd.b)) (k.b[o] ||= []).push(...m);
    }
    k.meshes(root);
    if (e) {
      // the fascia face over the entrance edge sits `over` metres out from the wall
      wallSign('ANNA AUDITORIUM   அண்ணா அரங்கம்', e.mx + e.nx * over, h + 1.0 - fh / 2, e.mz + e.nz * over, e.nx, e.nz, 1.0, e.len * 0.8, { font: '700 96px "DM Serif Display", "Tamil Sangam MN", "Noto Sans Tamil", Georgia, serif' });
    }
  });

  // =============================================== 10b. MAIN BUILDING (Dr. M.G.R. Block): the arched centre pavilion
  // Photos: the south front has a raised centre pavilion with three tall arched windows of dark glass between round
  // columns, a stepped parapet with a small pediment and a flag, and a wide cantilevered canopy lettered
  // "Dr. M.G.R BLOCK" on two tall columns.
  run('mb', () => {
    const b = bName('r14938176');
    if (!b) return;
    const h = b.h || 16.8;
    // the projecting bay on the south side of the footprint is the pavilion
    let best = null;
    for (let i = 0; i < b.pts.length; i++) { const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length]; const mz = (p[1] + q[1]) / 2; if (!best || mz > best.mz) best = { p, q, mx: (p[0] + q[0]) / 2, mz }; }
    const { p, q } = best;
    let dx = q[0] - p[0], dz = q[1] - p[1]; if (dx < 0) { dx = -dx; dz = -dz; }
    const k = new Kit(); k.frame(best.mx, best.mz, dx, dz); // local +x east along the front, local +z = south (outward)
    const CREAM = '#ead6ae', CREAM2 = '#dfc89c', GL = '#2c3846';
    const PW = 23, PD = 14, PH = h + 4.2;
    k.box(PW, PH, PD, 0, PH / 2, 0.6 - PD / 2, CREAM);
    // three arched recesses: dark glazing with a mullion grid, round columns between them, arch hoods above
    const aw = 5.0, ay0 = 4.6, ay1 = PH - 6.2;
    for (const ax of [-6.6, 0, 6.6]) {
      k.box(aw + 0.8, ay1 - ay0 + aw / 2 + 0.6, 0.3, ax, (ay0 + ay1 + aw / 2) / 2, 0.55, '#d6c39c');
      k.box(aw, ay1 - ay0, 0.2, ax, (ay0 + ay1) / 2, 0.72, GL);
      { const g = new THREE.CircleGeometry(aw / 2, 16, 0, Math.PI); g.translate(ax, ay1, 0.73); k.put(g, GL); }
      for (let y = ay0 + 1.9; y < ay1; y += 1.9) k.box(aw, 0.1, 0.06, ax, y, 0.84, '#cdbb98');
      for (const fx of [-aw / 6, aw / 6]) k.box(0.1, ay1 - ay0, 0.06, ax + fx, (ay0 + ay1) / 2, 0.84, '#cdbb98');
      { const g = new THREE.RingGeometry(aw / 2, aw / 2 + 0.9, 16, 1, 0, Math.PI); g.translate(ax, ay1, 0.9); k.put(g, CREAM); }
    }
    for (const cx of [-9.9, -3.3, 3.3, 9.9]) k.cyl(0.55, 0.62, ay1 - 0.8, 14, cx, (ay1 - 0.8) / 2 + 0.2, 1.2, CREAM2);
    // stepped parapet with a pediment and the flag
    k.box(PW + 0.6, 0.5, PD + 0.6, 0, PH + 0.25, 0.6 - PD / 2, CREAM2);
    for (const [x, w, hh] of [[-10.2, 2.6, 1.6], [-6.3, 3.2, 1.0], [6.3, 3.2, 1.0], [10.2, 2.6, 1.6]]) k.box(w, hh, 1.0, x, PH + 0.5 + hh / 2, 0.4, CREAM);
    { const sh = new THREE.Shape(); sh.moveTo(-5, 0); sh.lineTo(5, 0); sh.lineTo(0, 2.6); sh.closePath(); const g = new THREE.ExtrudeGeometry(sh, { depth: 1.0, bevelEnabled: false }); g.translate(0, PH + 0.5, -0.1); k.put(g, CREAM); }
    k.cyl(0.06, 0.06, 6, 6, 0, PH + 3.1 + 3, -3, '#8d8d8d', 'metal');
    k.box(2.4, 1.6, 0.03, 1.25, PH + 3.1 + 5.1, -3, '#ff9933');
    // canopy over the porch on two tall columns
    const CW = 31, CD = 11.5, CY = 7.4;
    k.box(CW, 1.3, CD, 0, CY + 0.65, 0.6 + CD / 2, '#eadcbc');
    k.box(CW - 0.6, 0.05, CD - 0.6, 0, CY - 0.02, 0.6 + CD / 2, '#f4ead2');
    for (let x = -CW / 2 + 3; x < CW / 2 - 2; x += 4) k.box(0.5, 0.05, 0.5, x, CY - 0.06, 0.6 + CD / 2, '#fff1d0', 'lit');
    for (const sx of [-1, 1]) { k.cyl(0.62, 0.7, CY, 16, sx * (CW / 2 - 2.6), CY / 2, 0.6 + CD - 1.2, CREAM2); const [wx, wz] = k.w(sx * (CW / 2 - 2.6), 0.6 + CD - 1.2); col(wx, wz, 0.8); }
    for (const sx of [-1, 1]) k.cyl(0.4, 0.45, CY, 12, sx * 5.5, CY / 2, 2.2, CREAM2);
    k.box(14, 0.3, 4, 0, 0.15, 2.6, '#d8cfbf'); k.box(12, 0.3, 3, 0, 0.45, 2.2, '#d8cfbf');
    k.meshes(root);
    const [sx, sz] = k.w(0, 0.6 + CD + 0.02); const nx = -dz / Math.hypot(dx, dz), nz = dx / Math.hypot(dx, dz);
    wallSign('Dr. M.G.R BLOCK', sx, CY + 0.65, sz, nx, nz, 0.95, CW * 0.6, { color: '#2a2622' });
    keepOut.push([...k.w(0, 6), 14]);
  });

  // =============================================== 10d. SMV: the rooftop "VIT · VELLORE INSTITUTE OF TECHNOLOGY" sign
  // Photo (front of SMV): red box letters "VIT" over a white board on a frame above the parapet, potted plants
  // along the roof edge, and a central portico.
  run('smv', () => {
    const b = bName('r20827200');
    const e = b?.entrance;
    if (!e) return;
    const h = b.h || 11.4;
    const k = new Kit(); k.frame(e.mx, e.mz, e.nz, -e.nx); // local +z = out of the façade
    for (const sx of [-1, 1]) k.box(0.15, 3.2, 0.15, sx * 7, h + 0.9 + 1.6, -0.8, '#6d6f72', 'metal');
    k.box(15, 0.12, 0.12, 0, h + 2.0, -0.8, '#6d6f72', 'metal');
    // roof-edge planters along this face
    for (let x = -e.len / 2 + 1.5; x < e.len / 2 - 1; x += 2.2) { k.box(0.8, 0.5, 0.8, x, h + 1.15, -0.7, '#b9876a'); k.ball(0.75, x, h + 1.8, -0.7, x % 3 > 1.4 ? '#4f7f3a' : '#5f8f43', 'std', 1, 0.8, 1, 0); }
    k.meshes(root);
    const [x1, z1] = k.w(0, -0.7);
    wallSign('VELLORE INSTITUTE OF TECHNOLOGY', x1, h + 2.55, z1, e.nx, e.nz, 0.55, 14.5, { color: '#1f3f8f', font: '800 96px "DM Sans", system-ui, sans-serif' });
    wallSign('VIT', x1, h + 3.75, z1, e.nx, e.nz, 1.0, 4, { color: '#c0262d', font: '800 110px "DM Serif Display", Georgia, serif' });
  });

  // =============================================== 10c. TECHNOLOGY TOWER: the glazed centre atrium
  // Photo (north side, across the tracks): a tall strip of dark glass framed in grey with a pointed top, rising a
  // little above the terraced roof, over the main entrance. The atrium is on the projecting north bay.
  run('tt', () => {
    const b = bName('r21134208');
    if (!b) return;
    const h = b.h || 30.4;
    let best = null;
    for (let i = 0; i < b.pts.length; i++) { const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length]; const mz = (p[1] + q[1]) / 2, len = Math.hypot(q[0] - p[0], q[1] - p[1]); if (len > 15 && (!best || mz < best.mz)) best = { p, q, mx: (p[0] + q[0]) / 2, mz, len }; }
    const { p, q } = best;
    let dx = p[0] - q[0], dz = p[1] - q[1]; if (dx > 0) { dx = -dx; dz = -dz; }
    const k = new Kit(); k.frame(best.mx, best.mz, dx, dz); // local +z points north (out of the bay)
    const GREY = '#7b838c', DARK = '#262f39';
    const W = 12, top = h + 2.2;
    for (const sx of [-1, 1]) k.box(2.4, top, 1.0, sx * (W / 2 + 1.2), top / 2, 0.5, GREY);
    k.box(W, top - 4.5, 0.3, 0, 4.5 + (top - 4.5) / 2, 0.35, DARK, 'glass');
    k.box(W, top - 4.5, 0.12, 0, 4.5 + (top - 4.5) / 2, 0.15, '#3a4654');
    for (let y = 4.5 + 3.8; y < top; y += 3.8) k.box(W, 0.14, 0.12, 0, y, 0.55, '#a9b0b8');
    for (const x of [-W / 4, 0, W / 4]) k.box(0.12, top - 4.5, 0.12, x, 4.5 + (top - 4.5) / 2, 0.55, '#a9b0b8');
    // pointed top: two raking grey members and a glazed gable
    const peak = 5.2;
    k.beam([-(W / 2 + 2.4), top, 0.5], [0, top + peak, 0.5], 1.6, 1.0, GREY);
    k.beam([W / 2 + 2.4, top, 0.5], [0, top + peak, 0.5], 1.6, 1.0, GREY);
    { const sh = new THREE.Shape(); sh.moveTo(-W / 2 - 1.2, 0); sh.lineTo(W / 2 + 1.2, 0); sh.lineTo(0, peak - 0.6); sh.closePath(); const g = new THREE.ShapeGeometry(sh); g.translate(0, top, 0.35); k.put(g, DARK); }
    // entrance below the atrium: glazed doors and a lit soffit
    k.box(W, 4.2, 0.2, 0, 2.1, 0.4, '#2d3a46');
    k.box(W + 4.8, 0.6, 3.0, 0, 4.6, 1.6, '#eeece6');
    for (const x of [-W / 3, 0, W / 3]) k.box(0.6, 0.05, 0.6, x, 4.28, 1.8, '#fff1d0', 'lit');
    k.meshes(root);
    const [sx, sz] = k.w(0, 3.12); const L = Math.hypot(dx, dz);
    wallSign('TECHNOLOGY TOWER', sx, 4.6, sz, -dz / L, dx / L, 0.5, W + 4, { color: '#2a2a2a' });
  });

  // =============================================== 11. HILL TEMPLE behind the Outdoor Stadium, outside the north wall
  // A small scrubby hill with a little white temple on top, visible from the hostel balconies (r/Vit). Low-poly on
  // purpose: it is only ever seen from half a kilometre away. A string of bulbs lights the steps at night.
  run('hill temple', () => {
    const P = EXTRA_PLACES.find((p) => p.id === 'x-hill-temple'); if (!P) return;
    const HR = 135, HH = 52, HX = P.x, HZ = P.z;
    const prof = []; const N = 14;
    for (let i = 0; i <= N; i++) { const t = i / N; prof.push([HR * (1 - t) + 7 * t, HH * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t * 1.08)))]); }
    prof.push([0.01, HH]);
    const hgt = (r) => { const t = Math.max(0, Math.min(1, (HR - r) / (HR - 7))); return HH * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, t * 1.08))); };
    const g0 = new THREE.LatheGeometry(prof.map(([r, h]) => new THREE.Vector2(r, h)), 28).toNonIndexed();
    const R2 = rng(632);
    const pos = g0.attributes.position;
    // lumpy, slightly elongated: displace by a few smooth bumps, keep the rim on the ground and the summit flat
    const bumps = Array.from({ length: 7 }, () => [(R2() - 0.5) * HR * 1.4, (R2() - 0.5) * HR * 1.4, 18 + R2() * 30, (R2() - 0.3) * 9]);
    const disp = (x, z) => bumps.reduce((sum, [bx, bz, br, bh]) => sum + bh * Math.exp(-((x - bx) ** 2 + (z - bz) ** 2) / (br * br)), 0);
    const cols = new Float32Array(pos.count * 3), c = new THREE.Color(), lo = new THREE.Color('#6f7f45'), mid = new THREE.Color('#8a8a55'), hi = new THREE.Color('#a08c68');
    for (let i = 0; i < pos.count; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i) * 0.82;
      const r = Math.hypot(x, z / 0.82);
      if (y > 0.5 && r > 9) y = Math.max(0, y + disp(x, z) * Math.min(1, y / 8));
      pos.setXYZ(i, x, y, z);
      const t = y / HH, n = (Math.sin(x * 0.21) + Math.cos(z * 0.17)) * 0.06;
      c.copy(lo).lerp(mid, Math.min(1, t * 1.6 + n)).lerp(hi, Math.max(0, t * 1.4 - 0.6));
      cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
    }
    g0.deleteAttribute('uv'); g0.computeVertexNormals(); g0.setAttribute('color', new THREE.BufferAttribute(cols, 3));
    g0.translate(HX, 0, HZ);
    const k = new Kit(); k.frame(0, 0, 1, 0);
    (k.b.std ||= []).push(g0);
    const ground = (x, z) => hgt(Math.hypot(x - HX, (z - HZ) / 0.82)) + (Math.hypot(x - HX, (z - HZ) / 0.82) > 9 ? disp(x - HX, z - HZ) * Math.min(1, hgt(Math.hypot(x - HX, (z - HZ) / 0.82)) / 8) : 0);
    // boulders and scrub
    for (let i = 0; i < 46; i++) {
      const a = R2() * 6.28, rr = 12 + R2() * (HR - 20), x = HX + Math.cos(a) * rr, z = HZ + Math.sin(a) * rr * 0.82, y = ground(x, z);
      if (R2() < 0.45) k.ball(1.6 + R2() * 2.6, x, y + 0.6, z, R2() < 0.5 ? '#8f877a' : '#a39a8b', 'std', 1, 0.7, 1.1, 0);
      else { k.ball(2.2 + R2() * 2, x, y + 2.2, z, R2() < 0.5 ? '#4f6b35' : '#5d7a3c', 'std', 1, 0.8, 1, 0); k.cyl(0.25, 0.3, 2, 5, x, y + 0.8, z, '#5a4632'); }
    }
    // the temple: plinth, white shrine, stepped vimana, gold kalasam, saffron flag
    const TY = HH - 0.2, W = '#f6f3ea', S = 1.6; // drawn a little larger than life so it reads from the hostels
    k.box(10 * S, 1.0, 10 * S, HX, TY + 0.5, HZ, '#d9d2c3');
    k.box(5 * S, 3.6 * S, 5 * S, HX, TY + 1 + 1.8 * S, HZ, W);
    k.box(5.6 * S, 0.35 * S, 5.6 * S, HX, TY + 1 + 3.6 * S + 0.17 * S, HZ, '#e6dccb');
    const v0 = TY + 1 + 3.95 * S;
    // the vimana tiers are floodlit at night (lit material: they glow warm after dark)
    const vTop = [[4.2, 1.1], [3.3, 1.0], [2.4, 0.9], [1.5, 0.8]].reduce((y, [w, h]) => { k.box(w * S, h * S, w * S, HX, y + (h * S) / 2, HZ, '#7d6f55', 'lit'); k.box(w * S + 0.04, h * S - 0.1, w * S + 0.04, HX, y + (h * S) / 2, HZ, W); return y + h * S; }, v0);
    k.ball(0.45 * S, HX, vTop + 0.5 * S, HZ, '#e2bf55', 'metal', 1, 1.4, 1);
    k.box(1.4 * S, 2.2 * S, 0.1, HX, TY + 1 + 1.1 * S, HZ + 2.5 * S + 0.06, '#7a3b16');
    k.cyl(0.07, 0.07, 9, 5, HX + 3.6 * S, TY + 5.5, HZ + 3.6 * S, '#8d8d8d', 'metal');
    k.box(2.2, 1.4, 0.03, HX + 3.6 * S + 1.1, TY + 9.2, HZ + 3.6 * S, '#ff8c1a');
    // steps up the south face (towards campus) with a string of bulbs
    let prev = null;
    for (let rr = HR - 4; rr > 8; rr -= 3.2) {
      const x = HX + Math.sin(rr * 0.05) * 6, z = HZ + rr * 0.82, y = ground(x, z);
      k.box(2.6, 0.35, 2.4, x, y + 0.1, z, '#d7d0c0');
      if (prev && Math.round(rr) % 2 === 0) { k.box(0.5, 0.5, 0.5, x + 1.6, y + 1.4, z, '#ffd98a', 'lit'); k.cyl(0.04, 0.04, 1.2, 4, x + 1.6, y + 0.6, z, '#555'); }
      prev = [x, y, z];
    }
    for (const [ox, oz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.8, 0.8, 0.8, HX + ox * 2.8 * S, TY + 1 + 3.95 * S, HZ + oz * 2.8 * S, '#ffe2a8', 'lit');
    keepOut.push([HX, HZ, HR + 4]);
    k.meshes(root, { shadow: false });
    anim.hill = [HX, HZ];
  });

  // =============================================== shared meshes: fountain water, droplets, night beams
  {
    const gs = fountainWater.map(([x, z, r, y]) => { const g = new THREE.CircleGeometry(r, 36); g.rotateX(-Math.PI / 2); g.translate(x, y, z); return g; });
    if (gs.length) {
      const wn = world.waterMats?.[0]?.normalMap;
      const wm = new THREE.MeshStandardMaterial({ color: '#6db5cf', roughness: 0.06, metalness: 0.1, transparent: true, opacity: 0.85, emissive: new THREE.Color('#3a9cff'), emissiveIntensity: 0, normalMap: wn || null, normalScale: new THREE.Vector2(0.4, 0.4) });
      textMats.push(Object.assign(wm, { _k: 0.55 }));
      const mesh = new THREE.Mesh(mergeGeometries(gs), wm); mesh.receiveShadow = true; mesh.renderOrder = 1; root.add(mesh);
    }
    for (const [jets, x, z, rad] of jetSets) {
      if (!jets.d.length) continue;
      const m = jets.mesh();
      m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, 3, z), rad || 12);
      m.frustumCulled = true;
      root.add(m);
    }
    if (beams.length) {
      const bm = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false, polygonOffset: true, polygonOffsetFactor: -10, polygonOffsetUnits: -10 });
      const mesh = new THREE.Mesh(mergeGeometries(beams), bm);
      mesh.renderOrder = 4; mesh.visible = false; root.add(mesh);
      anim.beams = mesh;
    }
  }

  // =============================================== clear trees that would spear the landmarks
  run('trees', () => {
    const grid = new Grid(25);
    for (const c of keepOut) grid.insertBox(c, c[0] - c[2], c[1] - c[2], c[0] + c[2], c[1] + c[2]);
    const inside = (x, z) => { for (const c of grid.query(x, z, 0)) if ((x - c[0]) ** 2 + (z - c[1]) ** 2 < c[2] * c[2]) return true; return keepPolys.some((p) => pointInPoly(x, z, p)); };
    const Z = new THREE.Matrix4().makeScale(0, 0, 0);
    let n = 0;
    for (const o of scene.children) {
      if (!o.isInstancedMesh || o.parent !== scene) continue;
      const a = o.instanceMatrix.array; let hit = false;
      for (let i = 0; i < o.count; i++) {
        const x = a[i * 16 + 12], y = a[i * 16 + 13], z = a[i * 16 + 14];
        if (Math.abs(y) > 0.01) continue;
        // collapse in place (scale 0 but keep the position) so chunked tree meshes keep tight bounding spheres
        if (inside(x, z)) { Z.elements[12] = x; Z.elements[14] = z; o.setMatrixAt(i, Z); hit = true; n++; }
      }
      if (hit) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere?.(); }
    }
    for (const list of world.treeGrid.map.values()) for (let i = list.length - 1; i >= 0; i--) if (inside(list[i][0], list[i][1])) list.splice(i, 1);
    console.info('landmarks: cleared', n, 'tree instances;', 'lake', JSON.stringify(anim.lakeInfo));
  });

  // =============================================== per-frame
  let tAcc = 0;
  return {
    update(dt, f) {
      const night = f.night || 0;
      U.time.value = f.elapsed; U.night.value = night; U.glow.value = night * 1.15;
      for (const m of textMats) m.emissiveIntensity = night * (m._k ?? 1.25);
      if (anim.beams) { anim.beams.visible = night > 0.05; anim.beams.material.opacity = night; }
      if (anim.flag) anim.flag.rotation.y = -0.35 + Math.sin(f.elapsed * 0.07) * 0.35 + Math.sin(f.elapsed * 0.31) * 0.05;
      if (anim.crane) {
        const c = anim.crane;
        c.jib.rotation.y = 0.6 + Math.sin(f.elapsed * 0.045) * 1.3;
        c.trolley.position.x = c.JL * (0.45 + 0.3 * Math.sin(f.elapsed * 0.07 + 1));
      }
      tAcc += dt;
      if (anim.ducks && tAcc > 1 / 30) {
        tAcc = 0;
        const d = anim.ducks;
        d.loops.forEach(([cx, cz, r, ph, sp], i) => {
          const a = ph + f.elapsed * sp;
          d.P.set(cx + Math.cos(a) * r, 0.1 + Math.sin(f.elapsed * 2 + i) * 0.015, cz + Math.sin(a) * r);
          // heading along the tangent of the loop
          const tx = -Math.sin(a) * Math.sign(sp), tz = Math.cos(a) * Math.sign(sp);
          d.Q.setFromAxisAngle(UP, Math.atan2(tx, tz));
          d.M.compose(d.P, d.Q, d.S); d.mesh.setMatrixAt(i, d.M);
        });
        d.mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}
