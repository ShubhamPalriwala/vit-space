// Trees: rain trees and neem (big round canopies), ashoka avenues (tall, narrow, dark), gulmohar (flame-orange in
// summer), coconut palms near water and outside the walls, and clipped hedges. All instanced.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, pointInPoly, distToPolyline, bbox, Grid } from './geo.js';

const windUniform = { value: 0 };
export function updateVegetation(t) { windUniform.value = t; }

function swayMaterial(params, bark) {
  const m = new THREE.MeshStandardMaterial(params);
  const uBark = { value: bark || new THREE.Color('#5a4636') };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = windUniform;
    sh.uniforms.uBark = uBark;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nuniform vec3 uBark;\nattribute float aTrunk;')
      .replace('#include <color_vertex>', '#include <color_vertex>\n#ifdef USE_INSTANCING_COLOR\n' +
        // foliage: darker, cooler underside and sunlit top, plus a little per-vertex variegation
        'float vgH = smoothstep(2.5, 9.5, position.y);\n' +
        'float vgN = fract(sin(dot(position.xyz, vec3(12.9898, 78.233, 37.719))) * 43758.5453);\n' +
        'vColor.rgb *= mix(0.58, 1.18, vgH) * (0.9 + 0.2 * vgN);\n' +
        'vColor.rgb = mix(vColor.rgb, uBark * (0.8 + 0.3 * vgN), aTrunk);\n#endif').replace(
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
  m.customProgramCacheKey = () => 'veg-sway';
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

function palmGeos(lo = false) {
  const trunkPts = [];
  for (let i = 0; i <= 8; i++) trunkPts.push(new THREE.Vector3(Math.sin(i / 8) * 0.9, (i / 8) * 9, 0));
  const trunk = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(trunkPts), 8, 0.2, 6, false);
  const fronds = [];
  const nF = lo ? 8 : 9;
  for (let i = 0; i < nF; i++) {
    const a = (i / nF) * Math.PI * 2;
    const g = new THREE.BufferGeometry();
    const pos = [];
    const L = 4.2, segs = lo ? 4 : 6;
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

export function buildVegetation(data, scene, { roadGrid, buildingGrid, quality: q = 1 }) {
  const quality = Math.min(1, Math.max(0.3, +q || 1)); // ?q=abc must not give NaN tree counts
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
  // Each species is one merged trunk+canopy model (aTrunk marks trunk vertices, which keep the bark colour instead of
  // the per-tree foliage colour). Trees are binned into 500 m spatial chunks, one InstancedMesh per species
  // per chunk, so the main pass frustum-culls chunks behind the camera and the shadow pass (a 180 m box around the
  // player) only draws the one to four chunks it overlaps instead of every tree on the map.
  const CELL = 500;
  const lo = quality < 1; // mobile: fewer canopy blobs / frond segments
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const C = new THREE.Color();
  const BARK = new THREE.Color('#5a4636');
  const species = (trunk, canopy, flat = false) => {
    const t = trunk.index ? trunk.toNonIndexed() : trunk;
    const c = canopy.index ? canopy.toNonIndexed() : canopy;
    for (const g of [t, c]) { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); }
    if (flat) c.computeVertexNormals(); // non-indexed -> per-face normals, i.e. flat shading
    t.setAttribute('aTrunk', new THREE.BufferAttribute(new Float32Array(t.attributes.position.count).fill(1), 1));
    c.setAttribute('aTrunk', new THREE.BufferAttribute(new Float32Array(c.attributes.position.count), 1));
    return mergeGeometries([t, c]);
  };
  const made = [];
  // cell = false: one mesh for the whole map (light species, where extra draw calls would cost more than they save)
  const inst = (name, geo, mat, list, fn, castShadow = true, cell = CELL) => {
    if (!list.length) return;
    const cells = new Map();
    list.forEach((it, i) => {
      const k = cell ? Math.floor(it[0] / cell) + ',' + Math.floor(it[1] / cell) : 'all';
      let a = cells.get(k); if (!a) cells.set(k, (a = [])); a.push(i);
    });
    const cols = fn ? list.map((_, i) => { fn(C, i); return C.clone(); }) : null; // colour draws in list order (same RNG sequence as before)
    for (const [k, idx] of cells) {
      const m = new THREE.InstancedMesh(geo, mat, idx.length);
      idx.forEach((li, j) => {
        const [x, z, s, rot] = list[li];
        M.compose(P.set(x, 0, z), Q.setFromAxisAngle(Y, rot), S.set(s, s, s));
        m.setMatrixAt(j, M);
        if (cols) m.setColorAt(j, cols[li]);
      });
      m.computeBoundingSphere();
      m.castShadow = castShadow; m.receiveShadow = true;
      m.name = `trees-${name}-${k}`;
      scene.add(m); made.push(m);
    }
  };
  // rain tree: wide umbrella canopy on a short thick trunk
  const rainGeo = species(new THREE.CylinderGeometry(0.24, 0.4, 5, 7).translate(0, 2.5, 0), blobCanopy(3.6 * (lo ? 1.08 : 1), lo ? 4 : 6, 3.2, 0.48, 1).translate(0, 6.4, 0));
  inst('rain', rainGeo, swayMaterial({ color: '#ffffff', roughness: 0.9 }, BARK), lists.rain, (c) => c.setHSL(0.24 + R() * 0.06, 0.45 + R() * 0.15, 0.27 + R() * 0.08));
  // neem: medium round canopy
  const neemGeo = species(new THREE.CylinderGeometry(0.2, 0.32, 4, 6).translate(0, 2, 0), blobCanopy(2.4 * (lo ? 1.08 : 1), lo ? 3 : 5, 1.6, 0.75, 2).translate(0, 5.2, 0));
  inst('neem', neemGeo, swayMaterial({ color: '#ffffff', roughness: 0.9 }, BARK), lists.neem, (c) => c.setHSL(0.27 + R() * 0.05, 0.4 + R() * 0.15, 0.3 + R() * 0.07));
  // ashoka: tall drooping column
  const ashokaGeo = new THREE.ConeGeometry(0.95, 10, 7, lo ? 3 : 4).translate(0, 6.2, 0);
  { const p = ashokaGeo.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); const k = 1 + Math.sin(y * 2.3) * 0.12; p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
  inst('ashoka', species(new THREE.CylinderGeometry(0.12, 0.18, 1.5, 5).translate(0, 0.75, 0), ashokaGeo, true), swayMaterial({ color: '#ffffff', roughness: 0.85 }, BARK), lists.ashoka, (c) => c.setHSL(0.3 + R() * 0.03, 0.55, 0.18 + R() * 0.05), true, false);
  // gulmohar: flat spreading crown, flame orange flowers
  const gulGeo = species(new THREE.CylinderGeometry(0.22, 0.4, 4.6, 6).translate(0, 2.3, 0), blobCanopy(3 * (lo ? 1.08 : 1), lo ? 4 : 6, 2.6, 0.38, 3).translate(0, 5.6, 0));
  inst('gulmohar', gulGeo, swayMaterial({ color: '#ffffff', roughness: 0.9 }, BARK), lists.gulmohar, (c) => (R() < 0.75 ? c.setHSL(0.02 + R() * 0.04, 0.8, 0.45 + R() * 0.08) : c.setHSL(0.25, 0.45, 0.3)), true, false);
  // coconut palms
  const palm = palmGeos(lo);
  inst('palm', species(palm.trunk, palm.fronds), swayMaterial({ color: '#ffffff', roughness: 0.85, side: THREE.DoubleSide }, new THREE.Color('#7d6a55')), lists.palm, (c) => c.setHSL(0.21 + R() * 0.05, 0.5, 0.3 + R() * 0.08));
  // hedges
  inst('hedge', new THREE.BoxGeometry(2.6, 0.9, 0.8).translate(0, 0.45, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 1 }), lists.hedge, (c) => c.setHSL(0.28, 0.45, 0.25 + R() * 0.05), false, false);

  // canopy extents (unscaled radius, bottom, top in m) for the follow camera's canopy check in player.js
  const CANOPY = { rain: [5.5, 4.6, 8.2], neem: [3.6, 3.4, 7], ashoka: [1.1, 1.5, 11], gulmohar: [5, 4.4, 6.8], palm: [4, 6, 10] };
  for (const [k, ext] of Object.entries(CANOPY)) for (const t of lists[k]) t.push(...ext);
  const trees = [...lists.rain, ...lists.neem, ...lists.gulmohar, ...lists.palm, ...lists.ashoka];
  const treeGrid = new Grid(20);
  for (const t of trees) treeGrid.insertBox(t, t[0], t[1], t[0], t[1]);
  console.info('trees', Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length])));
  return { treeGrid, count: trees.length };
}
