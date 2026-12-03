// Trees: rain trees and neem (big round canopies), ashoka avenues (tall, narrow, dark), gulmohar (flame-orange in
// summer), coconut palms near water and outside the walls, and clipped hedges. All instanced.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, pointInPoly, distToPolyline, bbox, Grid } from './geo.js';

const windUniform = { value: 0 };
export function updateVegetation(t) { windUniform.value = t; }

function swayMaterial(params) {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniform;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
       vec3 ip = vec3(instanceMatrix[3][0], 0.0, instanceMatrix[3][2]);
       float ph = ip.x * 0.13 + ip.z * 0.07;
       float k = max(0.0, transformed.y - 2.0) * 0.012;
       transformed.x += sin(uTime * 1.3 + ph) * k;
       transformed.z += cos(uTime * 1.1 + ph * 1.3) * k * 0.7;
       #endif`,
    );
  };
  return m;
}

function blobCanopy(r, n, spread, squash, seed) {
  const R = rng(seed);
  const geos = [];
  for (let i = 0; i < n; i++) {
    const g = new THREE.IcosahedronGeometry(r * (0.65 + R() * 0.45), 0);
    const p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setXYZ(k, p.getX(k) * (1 + (R() - 0.5) * 0.25), p.getY(k) * squash * (1 + (R() - 0.5) * 0.25), p.getZ(k) * (1 + (R() - 0.5) * 0.25));
    const a = (i / n) * Math.PI * 2 + R();
    g.translate(Math.cos(a) * spread * (i ? 1 : 0), (R() - 0.3) * r * 0.5, Math.sin(a) * spread * (i ? 1 : 0));
    geos.push(g);
  }
  const g = mergeGeometries(geos.map((x) => (x.index ? x.toNonIndexed() : x)));
  g.computeVertexNormals();
  return g;
}

function palmGeos() {
  const trunkPts = [];
  for (let i = 0; i <= 8; i++) trunkPts.push(new THREE.Vector3(Math.sin(i / 8) * 0.9, (i / 8) * 9, 0));
  const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 8, 0.2, 6, false);
  const fronds = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const g = new THREE.BufferGeometry();
    const pos = [];
    const L = 4.2, segs = 6;
    for (let s = 0; s < segs; s++) {
      const t0 = s / segs, t1 = (s + 1) / segs;
      const w0 = Math.sin(t0 * Math.PI) * 0.9, w1 = Math.sin(t1 * Math.PI) * 0.9;
      const y0 = Math.sin(t0 * 1.6) * 1.1 - t0 * t0 * 2.6, y1 = Math.sin(t1 * 1.6) * 1.1 - t1 * t1 * 2.6;
      pos.push(t0 * L, y0, -w0, t1 * L, y1, -w1, t1 * L, y1 - 0.15, 0, t0 * L, y0, -w0, t1 * L, y1 - 0.15, 0, t0 * L, y0 - 0.15, 0);
      pos.push(t0 * L, y0 - 0.15, 0, t1 * L, y1 - 0.15, 0, t1 * L, y1, w1, t0 * L, y0 - 0.15, 0, t1 * L, y1, w1, t0 * L, y0, w0);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.computeVertexNormals();
    g.rotateY(a);
    g.translate(Math.sin(1) * 0.9, 9, 0);
    fronds.push(g);
  }
  return { trunk, fronds: mergeGeometries(fronds) };
}

export function buildVegetation(data, scene, { roadGrid, buildingGrid, quality = 1 }) {
  const R = rng(77);
  const blockers = new Grid(30);
  for (const a of data.areas) if (['water', 'pool', 'pitch', 'track', 'parking', 'construction', 'plant'].includes(a.kind)) { const b = bbox(a.pts); blockers.insertBox(a, b.x0, b.z0, b.x1, b.z1); }
  const free = (x, z, clear = 3) => {
    for (const b of buildingGrid.query(x, z, clear + 2)) {
      if (pointInPoly(x, z, b.pts)) return false;
      for (let i = 0; i < b.pts.length; i++) if (distToPolyline(x, z, [b.pts[i], b.pts[(i + 1) % b.pts.length]]) < clear) return false;
    }
    for (const a of blockers.query(x, z, 2)) if (pointInPoly(x, z, a.pts)) return false;
    for (const rd of roadGrid.query(x, z, 12)) if (distToPolyline(x, z, rd.pts) < rd.w / 2 + 1.2) return false;
    return true;
  };
  const inCampus = (x, z) => data.boundary.some((B) => pointInPoly(x, z, B));
  const lists = { rain: [], ashoka: [], gulmohar: [], palm: [], neem: [], hedge: [] };
  const add = (type, x, z, s = 1) => lists[type].push([x, z, s * (0.8 + R() * 0.45), R() * Math.PI * 2]);

  for (const row of data.treeRows) {
    for (let i = 1; i < row.pts.length; i++) {
      const [ax, az] = row.pts[i - 1], [bx, bz] = row.pts[i];
      const L = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < L; d += 5) { const x = ax + ((bx - ax) * d) / L, z = az + ((bz - az) * d) / L; if (free(x, z, 1.5)) add('ashoka', x, z); }
    }
  }
  // avenue trees on both sides of campus roads
  for (const rd of data.roads) {
    if (['footway', 'steps', 'path'].includes(rd.type)) continue;
    const big = rd.w >= 7;
    for (let i = 1; i < rd.pts.length; i++) {
      const [ax, az] = rd.pts[i - 1], [bx, bz] = rd.pts[i];
      const L = Math.hypot(bx - ax, bz - az);
      if (L < 4) continue;
      const nx = -(bz - az) / L, nz = (bx - ax) / L;
      const step = big ? 11 : 15;
      for (let d = R() * step; d < L; d += step * (0.8 + R() * 0.5)) {
        for (const s of [-1, 1]) {
          if (R() < 0.25) continue;
          const off = rd.w / 2 + 2.6 + R() * 1.5;
          const x = ax + ((bx - ax) * d) / L + nx * off * s, z = az + ((bz - az) * d) / L + nz * off * s;
          if (!free(x, z, 3)) continue;
          const k = R();
          add(big && k < 0.35 ? 'ashoka' : k < 0.62 ? 'rain' : k < 0.8 ? 'neem' : k < 0.93 ? 'gulmohar' : 'palm', x, z);
          if (R() < 0.3 && rd.type !== 'service') { const hx = x - nx * s * 1.4, hz = z - nz * s * 1.4; if (free(hx, hz, 1)) lists.hedge.push([hx, hz, 1, Math.atan2(bx - ax, bz - az)]); }
        }
      }
    }
  }
  // woods, parks and lawns
  for (const a of data.areas) {
    const dens = { wood: 70, scrub: 260, grass: 380, farm: 900, ground: 1400, town: 900 }[a.kind];
    if (!dens) continue;
    const b = bbox(a.pts);
    const n = Math.min(900, Math.floor(((b.x1 - b.x0) * (b.z1 - b.z0)) / dens) * quality);
    for (let i = 0; i < n; i++) {
      const x = b.x0 + R() * (b.x1 - b.x0), z = b.z0 + R() * (b.z1 - b.z0);
      if (!pointInPoly(x, z, a.pts) || !free(x, z, 3)) continue;
      const k = R();
      add(a.kind === 'wood' ? (k < 0.5 ? 'neem' : k < 0.85 ? 'rain' : 'palm') : a.kind === 'scrub' ? 'neem' : k < 0.4 ? 'rain' : k < 0.65 ? 'gulmohar' : k < 0.85 ? 'neem' : 'palm', x, z, a.kind === 'scrub' ? 0.6 : 1);
    }
  }
  // lake edge palms
  for (const a of data.areas.filter((a) => a.kind === 'water' && !a.outside)) {
    for (let i = 0; i < a.pts.length; i++) {
      const [ax, az] = a.pts[i], [bx, bz] = a.pts[(i + 1) % a.pts.length];
      const L = Math.hypot(bx - ax, bz - az);
      for (let d = 0; d < L; d += 14) {
        const c = a.c; const x0 = ax + ((bx - ax) * d) / L, z0 = az + ((bz - az) * d) / L;
        const dx = x0 - c[0], dz = z0 - c[1], dl = Math.hypot(dx, dz) || 1;
        const x = x0 + (dx / dl) * 4, z = z0 + (dz / dl) * 4;
        if (free(x, z, 2)) add(R() < 0.6 ? 'palm' : 'rain', x, z);
      }
    }
  }
  // scattered trees on open campus land and the town outside
  const all = data.boundary.flat();
  const bb = bbox(all);
  for (let i = 0; i < 9000 * quality; i++) {
    const x = bb.x0 - 350 + R() * (bb.x1 - bb.x0 + 700), z = bb.z0 - 350 + R() * (bb.z1 - bb.z0 + 700);
    const inside = inCampus(x, z);
    if (!inside && R() < 0.6) continue;
    if (!free(x, z, 4)) continue;
    const k = R();
    add(inside ? (k < 0.45 ? 'rain' : k < 0.7 ? 'neem' : k < 0.85 ? 'gulmohar' : 'palm') : k < 0.5 ? 'palm' : 'neem', x, z, inside ? 1 : 0.9);
  }

  // ---- meshes
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const C = new THREE.Color();
  const trunkMat = new THREE.MeshStandardMaterial({ color: '#5a4636', roughness: 1 });
  const made = [];
  const inst = (geo, mat, list, fn, castShadow = true) => {
    if (!list.length) return null;
    const m = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((it, i) => {
      const [x, z, s, rot] = it;
      M.compose(P.set(x, 0, z), Q.setFromAxisAngle(Y, rot), S.set(s, s, s));
      m.setMatrixAt(i, M);
      if (fn) { fn(C, i); m.setColorAt(i, C); }
    });
    m.castShadow = castShadow; m.receiveShadow = true;
    scene.add(m); made.push(m);
    return m;
  };
  // rain tree: wide umbrella canopy on a short thick trunk
  const rainTrunk = new THREE.CylinderGeometry(0.32, 0.55, 5, 7).translate(0, 2.5, 0);
  const rainCanopy = blobCanopy(3.6, 6, 3.2, 0.48, 1).translate(0, 6.4, 0);
  inst(rainTrunk, trunkMat, lists.rain);
  inst(rainCanopy, swayMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), lists.rain, (c) => c.setHSL(0.24 + R() * 0.06, 0.45 + R() * 0.15, 0.27 + R() * 0.08));
  // neem: medium round canopy
  const neemTrunk = new THREE.CylinderGeometry(0.2, 0.32, 4, 6).translate(0, 2, 0);
  const neemCanopy = blobCanopy(2.4, 5, 1.6, 0.75, 2).translate(0, 5.2, 0);
  inst(neemTrunk, trunkMat, lists.neem);
  inst(neemCanopy, swayMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), lists.neem, (c) => c.setHSL(0.27 + R() * 0.05, 0.4 + R() * 0.15, 0.3 + R() * 0.07));
  // ashoka: tall drooping column
  const ashokaGeo = new THREE.ConeGeometry(1.25, 11, 8, 4).translate(0, 6.5, 0);
  { const p = ashokaGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); const k = 1 + Math.sin(y * 2.3) * 0.12; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } ashokaGeo.computeVertexNormals(); }
  inst(new THREE.CylinderGeometry(0.12, 0.18, 1.5, 5).translate(0, 0.75, 0), trunkMat, lists.ashoka);
  inst(ashokaGeo, swayMaterial({ color: '#ffffff', roughness: 0.85, flatShading: true }), lists.ashoka, (c) => c.setHSL(0.3 + R() * 0.03, 0.55, 0.18 + R() * 0.05));
  // gulmohar: flat spreading crown, flame orange flowers
  const gulCanopy = blobCanopy(3, 6, 2.6, 0.38, 3).translate(0, 5.6, 0);
  inst(new THREE.CylinderGeometry(0.22, 0.4, 4.6, 6).translate(0, 2.3, 0), trunkMat, lists.gulmohar);
  inst(gulCanopy, swayMaterial({ color: '#ffffff', roughness: 0.9, flatShading: true }), lists.gulmohar, (c) => (R() < 0.75 ? c.setHSL(0.02 + R() * 0.04, 0.8, 0.45 + R() * 0.08) : c.setHSL(0.25, 0.45, 0.3)));
  // coconut palms
  const palm = palmGeos();
  inst(palm.trunk, new THREE.MeshStandardMaterial({ color: '#7d6a55', roughness: 1 }), lists.palm);
  inst(palm.fronds, swayMaterial({ color: '#ffffff', roughness: 0.85, side: THREE.DoubleSide }), lists.palm, (c) => c.setHSL(0.21 + R() * 0.05, 0.5, 0.3 + R() * 0.08));
  // hedges
  inst(new THREE.BoxGeometry(2.6, 0.9, 0.8).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), lists.hedge, (c) => c.setHSL(0.28, 0.45, 0.25 + R() * 0.05), false);

  const trees = [...lists.rain, ...lists.neem, ...lists.gulmohar, ...lists.palm, ...lists.ashoka];
  const treeGrid = new Grid(20);
  for (const t of trees) treeGrid.insertBox(t, t[0], t[1], t[0], t[1]);
  console.info('trees', Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length])));
  return { treeGrid, count: trees.length };
}
