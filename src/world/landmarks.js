// Hero landmarks that make the campus read as VIT: the Main Gate arch on Katpadi Road, the gate and TT fountains,
// the Thiruvalluvar statue, the national flag, stadium galleries + floodlights + helipads, the Ruby Tower site with
// its tower crane, VIT Lake's jetty and birds, SJT's glass crown, Anna Auditorium's vault and the big "VIT" letters.
// Everything static is merged per site and coloured with vertex colours, so each site costs only a few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { textTex } from './textures.js';
import { pointInPoly, distToPolyline, minRect, rng, Grid } from './geo.js';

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
function crownTex() {
  const R = rng(91);
  const lit = [];
  const map = canvasTex(256, 64, (x, W, H) => {
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#d6ebf6'); g.addColorStop(1, '#5d93bd');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,0.25)'; for (let i = 0; i < 8; i++) x.fillRect(i * 32 + 4, 4, 5, H - 8);
    x.fillStyle = '#eef2f4'; for (let i = 0; i <= 8; i++) x.fillRect(i * 32 - 2, 0, 4, H);
    x.fillRect(0, 0, W, 4); x.fillRect(0, H - 4, W, 4); x.fillRect(0, H * 0.7, W, 2);
    for (let i = 0; i < 8; i++) lit.push(R() < 0.7);
  });
  const em = canvasTex(256, 64, (x, W, H) => {
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
    for (let i = 0; i < 8; i++) { const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, lit[i] ? '#e8f4ff' : '#9cc4ea'); g.addColorStop(1, '#5d8fc4'); x.fillStyle = g; x.fillRect(i * 32 + 2, 4, 28, H - 8); }
  });
  map.wrapS = em.wrapS = THREE.RepeatWrapping;
  return { map, em };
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
    const STONE = '#efe4cc', STONE2 = '#e2d4b6', GRAN = '#243252', GOLD = '#e8bd55';
    const span = 16.6; // pillar centre offset
    const beamY0 = 8.4, beamY1 = 12.6;
    for (const s of [-1, 1]) {
      const px = s * span;
      k.box(4.6, 0.5, 5.0, px, 0.25, 0, '#cfc3aa');
      k.box(4.0, 0.5, 4.4, px, 0.75, 0, STONE2);
      k.box(3.2, beamY1 - 1.0, 3.8, px, 1.0 + (beamY1 - 1.0) / 2, 0, STONE);
      // granite inlay panels and grooves
      for (const f of [-1, 1]) {
        k.box(1.6, 5.2, 0.08, px, 4.4, f * 1.93, GRAN);
        k.box(1.9, 0.18, 0.1, px, 7.2, f * 1.93, GOLD, 'lit');
        k.box(0.08, 6.5, 2.4, px + f * 1.63, 4.6, 0, STONE2);
      }
      k.box(3.8, 0.45, 4.4, px, beamY1 + 0.2, 0, STONE2);
      k.box(3.4, 0.35, 4.0, px, beamY1 + 0.6, 0, STONE);
      // lantern on each pillar
      k.cyl(0.25, 0.35, 0.6, 8, px, beamY1 + 1.05, 0, '#2b2b2b', 'metal');
      k.cyl(0.42, 0.32, 0.9, 8, px, beamY1 + 1.8, 0, '#fff1c8', 'lit');
      k.cyl(0.05, 0.5, 0.35, 8, px, beamY1 + 2.42, 0, '#2b2b2b', 'metal');
      // uplights in the plinth
      for (const f of [-1, 1]) k.box(0.5, 0.12, 0.3, px, 1.05, f * 2.3, '#fff3d0', 'lit');
      const [wx, wz] = k.w(px, 0); col(wx, wz, 2.4);
    }
    // the spanning beam: cream body, navy granite fascia with brass lettering
    k.box(span * 2 + 3.2, beamY1 - beamY0, 2.8, 0, (beamY0 + beamY1) / 2, 0, STONE);
    for (const f of [-1, 1]) {
      k.box(span * 2 - 3.4, beamY1 - beamY0 - 0.5, 0.1, 0, (beamY0 + beamY1) / 2, f * 1.42, GRAN);
      k.box(span * 2 - 3.2, 0.1, 0.12, 0, beamY0 + 0.2, f * 1.48, GOLD, 'lit');
      k.box(span * 2 - 3.2, 0.1, 0.12, 0, beamY1 - 0.2, f * 1.48, GOLD, 'lit');
    }
    k.box(span * 2 + 4.0, 0.4, 3.4, 0, beamY1 + 0.2, 0, STONE2);
    k.box(span * 2 + 3.4, 0.25, 3.1, 0, beamY0 - 0.12, 0, STONE2);
    // crest above the beam carrying the VIT mark
    const crestW = 7.2, crestH = 3.2, cy0 = beamY1 + 0.4;
    k.box(crestW, crestH, 1.6, 0, cy0 + crestH / 2, 0, STONE);
    { const g = new THREE.CylinderGeometry(crestW / 2, crestW / 2, 1.6, 24, 1, false, Math.PI / 2, Math.PI); g.rotateX(Math.PI / 2); g.scale(1, 0.42, 1); g.translate(0, cy0 + crestH, 0); k.put(g, STONE); }
    for (const f of [-1, 1]) {
      k.box(5.2, 2.6, 0.08, 0, cy0 + 1.75, f * 0.82, GRAN);
      k.box(5.5, 0.12, 0.1, 0, cy0 + 3.1, f * 0.86, GOLD, 'lit');
      k.box(5.5, 0.12, 0.1, 0, cy0 + 0.42, f * 0.86, GOLD, 'lit');
    }
    k.ball(0.35, 0, cy0 + crestH + 1.55, 0, GOLD, 'lit', 1, 1.3, 1);
    // short compound-wall returns either side with a grille top
    for (const s of [-1, 1]) {
      const x0 = s * (span + 1.6), x1 = s * (span + 13);
      const mx = (x0 + x1) / 2, L = Math.abs(x1 - x0);
      k.box(L, 1.4, 0.45, mx, 0.7, 0, STONE2);
      k.box(L + 0.2, 0.12, 0.6, mx, 1.46, 0, GRAN);
      for (let x = Math.min(x0, x1) + 0.2; x < Math.max(x0, x1); x += 0.35) k.box(0.05, 1.0, 0.05, x, 2.0, 0, '#2a2f38', 'metal');
      k.box(L, 0.07, 0.07, mx, 2.5, 0, '#2a2f38', 'metal');
      for (let x = Math.min(x0, x1) + 2.5; x < Math.max(x0, x1); x += 5) { k.box(0.6, 2.8, 0.6, x, 1.4, 0, STONE); }
      for (let t = 0; t <= 1; t += 0.12) { const [wx, wz] = k.w(x0 + (x1 - x0) * t, 0); col(wx, wz, 0.5); }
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
    for (const s of [-1, 1]) { flowerBed(k, s * (span + 0.2), -3.8, 6, 1.8, R); flowerBed(k, s * (span + 5.6), -1.4, 5, 1.6, R); }
    // signage text
    const t1 = textTex('VELLORE INSTITUTE OF TECHNOLOGY', { font: '700 112px "DM Serif Display", Georgia, serif', color: '#f5d27c', sub: '(Deemed to be University under section 3 of UGC Act, 1956)', subColor: '#f1e3bd', h: 150, pad: 26 });
    const tw = span * 2 - 4.2, th = tw / t1.aspect;
    const mt = textMat(t1.tex, '#ffcf7a'); textMats.push(mt);
    const tm = new THREE.Mesh(texPlanes(k, tw, th, [[0, (beamY0 + beamY1) / 2, 1.49, 0], [0, (beamY0 + beamY1) / 2, -1.49, Math.PI]]), mt);
    root.add(tm);
    const t2 = textTex('VIT', { font: '400 170px "DM Serif Display", Georgia, serif', color: '#ffffff', h: 190, pad: 24 });
    const mv = textMat(t2.tex, '#ffffff'); textMats.push(mv);
    const vh = 2.3;
    root.add(new THREE.Mesh(texPlanes(k, vh * t2.aspect, vh, [[0, cy0 + 1.8, 0.87, 0], [0, cy0 + 1.8, -0.87, Math.PI]]), mv));
    for (const s of [-1, 1]) for (const f of [-1, 1]) {
      const pl = new THREE.PlaneGeometry(3.4, 10, 1, 5);
      beams.push(glowGeo(pl, '#ffd9a0', (x, y) => 0.55 * (0.5 - y / 10) ** 2, new THREE.Matrix4().makeTranslation(s * span, 6, f * 2.0).multiply(new THREE.Matrix4().makeRotationY(f > 0 ? 0 : Math.PI)).premultiply(k.m)));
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

  // =============================================== 8. VIT LAKE: jetty, benches, lotus, egrets, ducks
  run('lake', () => {
    const lake = data.areas.find((a) => a.name === 'VIT Lake');
    if (!lake) return;
    const k = new Kit();
    const lp = lake.pts;
    // jetty off the long north shore near TT
    let ea = lp[0], eb = lp[1], bl = 0;
    for (let i = 0; i < lp.length; i++) { const a = lp[i], b = lp[(i + 1) % lp.length]; const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > bl && (a[1] + b[1]) / 2 < lake.c[1]) { bl = L; ea = a; eb = b; } }
    const dx = (eb[0] - ea[0]) / bl, dz = (eb[1] - ea[1]) / bl;
    let jx = ea[0] + (eb[0] - ea[0]) * 0.45, jz = ea[1] + (eb[1] - ea[1]) * 0.45;
    const into = pointInPoly(jx - dz * 3, jz + dx * 3, lp) ? 1 : -1;
    k.frame(jx, jz, dx * into, dz * into);
    const WOOD = '#8a6143', WOOD2 = '#6e4a31', DY = 0.65;
    for (let z = -3; z < 12; z += 0.5) k.box(2.6, 0.08, 0.44, 0, DY, z + 0.25, z % 1 ? WOOD : '#94694a');
    k.box(5.4, 0.08, 5.4, 0, DY, 14.7, WOOD);
    for (let z = -2; z <= 12; z += 2) for (const s of [-1, 1]) { k.cyl(0.1, 0.1, DY + 0.6, 6, s * 1.2, (DY - 0.6) / 2, z, WOOD2); k.box(0.08, 0.9, 0.08, s * 1.25, DY + 0.45, z, WOOD2); }
    for (const s of [-1, 1]) k.box(0.07, 0.07, 14, s * 1.25, DY + 0.9, 5, WOOD2);
    for (const [x, z] of [[-2.6, 12], [2.6, 12], [-2.6, 17.4], [2.6, 17.4], [0, 17.4], [-2.6, 14.7], [2.6, 14.7]]) { k.cyl(0.12, 0.12, DY + 0.6, 6, x, (DY - 0.6) / 2, z, WOOD2); k.box(0.08, 0.9, 0.08, x, DY + 0.45, z, WOOD2); }
    k.box(5.3, 0.07, 0.07, 0, DY + 0.9, 17.4, WOOD2); for (const s of [-1, 1]) k.box(0.07, 0.07, 5.4, s * 2.6, DY + 0.9, 14.7, WOOD2);
    k.box(1.6, 0.06, 0.45, 0, DY + 0.45, 16.6, WOOD); k.box(1.6, 0.4, 0.06, 0, DY + 0.75, 16.85, WOOD);
    keepOut.push([...k.w(0, -2), 4]);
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
      const bx = x + nx * 3.2, bz = z + nz * 3.2;
      if (Math.hypot(bx - jx, bz - jz) < 8 || !clearAt(bx, bz, 2.2)) return;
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
      if (ne >= 9 || R() < 0.7) return;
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
    const nd = 8;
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
    anim.lakeInfo = { benches: nb, egrets: ne, ducks: loops.length };
    anim.ducks = { mesh: ducks, loops, M: new THREE.Matrix4(), Q: new THREE.Quaternion(), P: new THREE.Vector3(), S: new THREE.Vector3(1, 1, 1) };
  });

  // =============================================== 9. SJT crown + entrance canopy
  run('sjt', () => {
    const b = bName('r20995799');
    if (!b) return;
    const h = (b.h || 42.9) + 0.9, H = 4.6;
    const { map, em } = crownTex();
    const pos = [], uv = [], nor = [];
    let L = 0;
    const pts = b.pts;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 0.05) continue;
      const u0 = L / 12, u1 = (L + len) / 12; L += len;
      const nx = (c[1] - a[1]) / len, nz = -(c[0] - a[0]) / len;
      pos.push(a[0], h, a[1], c[0], h, c[1], c[0], h + H, c[1], a[0], h, a[1], c[0], h + H, c[1], a[0], h + H, a[1]);
      uv.push(u0, 0, u1, 0, u1, 1, u0, 0, u1, 1, u0, 1);
      for (let q = 0; q < 6; q++) nor.push(nx, 0, nz);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.12, metalness: 0.45, side: THREE.DoubleSide, transparent: true, opacity: 0.92 });
    textMats.push(Object.assign(m, { _k: 1.1 }));
    const crown = new THREE.Mesh(g, m); crown.castShadow = true; root.add(crown);
    // white top frame and fins
    const k = new Kit(); k.frame(0, 0, 1, 0);
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], c = pts[(i + 1) % pts.length], len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < 0.3) continue;
      const ang = Math.atan2(-(c[1] - a[1]), c[0] - a[0]);
      k.box(len + 0.3, 0.35, 0.45, (a[0] + c[0]) / 2, h + H + 0.17, (a[1] + c[1]) / 2, '#f4f5f2', 'std', ang);
      k.box(len + 0.2, 0.08, 0.12, (a[0] + c[0]) / 2, h + H + 0.4, (a[1] + c[1]) / 2, '#cfe6ff', 'lit', ang);
      k.box(0.35, H, 0.35, a[0], h + H / 2, a[1], '#f4f5f2');
    }
    // canopy at the main entrance
    const e = b.entrance;
    if (e) {
      k.frame(e.mx, e.mz, e.nz, -e.nx);
      const cw = Math.min(18, e.len * 0.6), cd = 8, cy = 6.4;
      k.box(cw, 0.12, cd, 0, cy, cd / 2, '#bcd6e6', 'glass');
      k.box(cw + 0.3, 0.35, 0.3, 0, cy - 0.1, cd, '#d9dde2', 'metal');
      for (const s of [-1, 1]) { k.box(0.3, 0.35, cd, s * cw / 2, cy - 0.1, cd / 2, '#d9dde2', 'metal'); k.cyl(0.16, 0.16, cy, 10, s * (cw / 2 - 0.4), cy / 2, cd - 0.4, '#d9dde2', 'metal'); const [wx, wz] = k.w(s * (cw / 2 - 0.4), cd - 0.4); col(wx, wz, 0.35); }
      for (let x = -cw / 2 + 2; x < cw / 2 - 1; x += 3) k.box(0.12, 0.25, cd, x, cy - 0.12, cd / 2, '#d9dde2', 'metal');
      for (let x = -cw / 2 + 3; x < cw / 2 - 1; x += 4) k.box(0.6, 0.06, 0.6, x, cy - 0.2, cd / 2, '#fff1d0', 'lit');
    }
    k.meshes(root);
  });

  // =============================================== 10. ANNA AUDITORIUM vaulted roof
  run('anna', () => {
    const b = bName('w1548342976');
    if (!b) return;
    const k = new Kit();
    const r = minRect(b.pts);
    // vault spans the short side, axis along the long side
    k.frame(r.cx, r.cz, Math.cos(r.ang), Math.sin(r.ang));
    const y0 = (b.h || 12.6) + 0.9, span = r.h + 1.2, rise = 5.5, len = r.w + 1.2;
    const RAD = (span * span / 4 + rise * rise) / (2 * rise), al = Math.asin(span / 2 / RAD);
    const vault = (radius, length, color, mat, x = 0) => {
      const g = new THREE.CylinderGeometry(radius, radius, length, 16, 1, true, Math.PI * 1.5 - al, al * 2);
      g.rotateZ(-Math.PI / 2); g.translate(x, y0 - RAD * Math.cos(al), 0);
      return k.put(g, color, mat);
    };
    vault(RAD, len, '#b8603f');
    for (let x = -len / 2 + 2; x < len / 2 - 1; x += 3.4) vault(RAD + 0.08, 0.22, '#8f4a32', 'std', x);
    // gable ends
    for (const s of [-1, 1]) {
      const sh = new THREE.Shape();
      const n = 16;
      for (let i = 0; i <= n; i++) { const a = -al + (2 * al * i) / n; sh[i ? 'lineTo' : 'moveTo'](RAD * Math.sin(a), RAD * Math.cos(a) - RAD * Math.cos(al)); }
      sh.closePath();
      const g = new THREE.ShapeGeometry(sh); g.rotateY(s * Math.PI / 2); g.translate(s * (len / 2 - 0.3), y0, 0);
      k.put(g, '#efe3c9');
      // round window in each gable
      const w = new THREE.CircleGeometry(1.4, 16); w.rotateY(s * Math.PI / 2); w.translate(s * (len / 2 - 0.25), y0 + rise * 0.45, 0); k.put(w, '#f5d38a', 'lit');
    }
    // ridge skylight
    k.box(len - 4, 0.3, 1.1, 0, y0 + rise + 0.1, 0, '#ffe3ad', 'lit');
    k.meshes(root);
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
    for (const [jets, x, z] of jetSets) {
      if (!jets.d.length) continue;
      const m = jets.mesh();
      m.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(x, 3, z), 12);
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
