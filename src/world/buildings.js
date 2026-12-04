// Buildings: extruded OSM footprints with painted façades, parapets, rooftop clutter (Sintex tanks, solar panels,
// lift rooms), entrance porticos and signboards.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PLACES, STYLES } from '../data/places.js';
import { facade, roofTex, textTex, BAYS, FLOORS } from './textures.js';
import { signedArea, pointInPoly, bbox, Grid, rng, hashStr, distToPolyline, minRect } from './geo.js';

export function describe(b) {
  const meta = PLACES[b.id] || {};
  let kind = b.kind;
  let style = meta.style;
  if (!style) {
    style = kind === 'dormitory' ? 'hostel' : kind === 'university' || kind === 'college' ? 'academic' : ['retail', 'kiosk', 'shophouse'].includes(kind) ? 'shop' : kind === 'construction' ? 'construction' : kind === 'industrial' || kind === 'utility' ? 'utility' : b.a < 140 ? 'utility' : 'house';
    if (b.outside) style = b.a > 400 ? 'house' : ['house', 'shop', 'utility'][hashStr(b.id) % 3];
  }
  let levels = meta.levels ?? (b.levels > 0 ? b.levels : null);
  if (levels == null) {
    if (kind === 'dormitory') levels = 8;
    else if (kind === 'university' || kind === 'college') levels = 4;
    else if (b.a > 2000) levels = 4;
    else if (b.a > 700) levels = 3;
    else if (b.a > 250) levels = 2;
    else levels = 1;
    if (b.outside) levels = Math.min(3, 1 + (hashStr(b.id) % 3));
  }
  return { meta, style, levels, name: meta.name || b.name || '', canopy: kind === 'roof' || !!meta.canopy, tank: kind === 'storage_tank' || kind === 'digester' };
}

function wallsGeo(pts, y0, y1, tileW, tileH, holes = [], tint = null) {
  const pos = [], uv = [], nor = [];
  const rings = [pts, ...holes];
  rings.forEach((ring, ri) => {
    let r = ring;
    const ccw = signedArea(r) > 0; // in x/z with z south, positive area = clockwise when viewed from above
    // we want outward normals for the outer ring and inward-facing (towards the courtyard) for holes
    if ((ri === 0 && !ccw) || (ri > 0 && ccw)) r = r.slice().reverse();
    let L = 0;
    for (let i = 0; i < r.length; i++) {
      const a = r[i], b = r[(i + 1) % r.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len < 0.01) continue;
      // snap the tile so each wall starts on a bay boundary — windows never get sliced at corners
      const u0 = Math.round(L / (tileW / BAYS)) * (tileW / BAYS) / tileW;
      const u1 = u0 + Math.max(1, Math.round(len / (tileW / BAYS))) * (tileW / BAYS) / tileW;
      L += len;
      const nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len;
      const v0 = y0 / tileH, v1 = y1 / tileH;
      pos.push(a[0], y0, a[1], b[0], y0, b[1], b[0], y1, b[1], a[0], y0, a[1], b[0], y1, b[1], a[0], y1, a[1]);
      uv.push(u0, v0, u1, v0, u1, v1, u0, v0, u1, v1, u0, v1);
      for (let k = 0; k < 6; k++) nor.push(nx, 0, nz);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (tint) { const col = new Float32Array(pos.length); for (let i = 0; i < col.length; i += 3) { col[i] = tint[0]; col[i + 1] = tint[1]; col[i + 2] = tint[2]; } g.setAttribute('color', new THREE.BufferAttribute(col, 3)); }
  // ensure facing: flip winding if normal disagrees with triangle orientation
  const p = g.attributes.position, n = g.attributes.normal;
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    A.fromBufferAttribute(p, i); B.fromBufferAttribute(p, i + 1); C.fromBufferAttribute(p, i + 2);
    const fn = B.clone().sub(A).cross(C.clone().sub(A));
    if (fn.x * n.getX(i) + fn.z * n.getZ(i) < 0) {
      for (const arr of [p, g.attributes.uv]) {
        const sz = arr.itemSize;
        for (let k = 0; k < sz; k++) { const t = arr.array[(i + 1) * sz + k]; arr.array[(i + 1) * sz + k] = arr.array[(i + 2) * sz + k]; arr.array[(i + 2) * sz + k] = t; }
      }
    }
  }
  return g;
}

function capGeo(pts, holes, y, uvScale = 8) {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], -p[1])));
  for (const h of holes || []) shape.holes.push(new THREE.Path(h.map((p) => new THREE.Vector2(p[0], -p[1]))));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, uv = [];
  for (let i = 0; i < pos.count; i++) { pos.setY(i, y); uv.push(pos.getX(i) / uvScale, pos.getZ(i) / uvScale); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

// Inset a polygon slightly toward its centroid (good enough for parapets on convex-ish footprints).
function insetPts(pts, d) {
  const n = pts.length, out = [];
  const ccw = signedArea(pts) > 0 ? 1 : -1;
  for (let i = 0; i < n; i++) {
    const a = pts[(i - 1 + n) % n], p = pts[i], b = pts[(i + 1) % n];
    const e1 = [p[0] - a[0], p[1] - a[1]], e2 = [b[0] - p[0], b[1] - p[1]];
    const l1 = Math.hypot(...e1) || 1, l2 = Math.hypot(...e2) || 1;
    const n1 = [(-e1[1] / l1) * ccw, (e1[0] / l1) * ccw], n2 = [(-e2[1] / l2) * ccw, (e2[0] / l2) * ccw];
    let mx = n1[0] + n2[0], mz = n1[1] + n2[1];
    const ml = Math.hypot(mx, mz) || 1; mx /= ml; mz /= ml;
    const k = Math.min(3, 1 / Math.max(0.3, mx * n1[0] + mz * n1[1]));
    out.push([p[0] + mx * d * k, p[1] + mz * d * k]);
  }
  return out;
}

// Clip a ring to the band |(p - c)·axis| <= half (Sutherland–Hodgman against two parallel lines).
function clipBand(pts, cx, cz, ax, az, half) {
  let ring = pts;
  for (const s of [1, -1]) {
    const out = [];
    const f = (p) => half - s * ((p[0] - cx) * ax + (p[1] - cz) * az);
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i], b = ring[(i + 1) % ring.length], fa = f(a), fb = f(b);
      if (fa >= 0) out.push(a);
      if ((fa >= 0) !== (fb >= 0)) { const t = fa / (fa - fb); out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); }
    }
    ring = out;
    if (ring.length < 3) return null;
  }
  return ring;
}

// Terraced massing (TT): the lower `from` floors use the whole footprint; every floor above steps in by `step` metres
// at both ends of the long axis (and by `inset` on every side, which leaves a white terrace band at each floor).
// Returns [{pts, holes, y0, y1}] from bottom to top.
function tiers(b, d, st) {
  const t = d.meta.terrace, h = d.levels * st.floor;
  if (!t) return [{ pts: b.pts, holes: b.holes || [], y0: 0, y1: h }];
  const mr = minRect(b.pts), ax = Math.cos(mr.ang), az = Math.sin(mr.ang);
  const long = mr.w >= mr.h ? [ax, az] : [-az, ax], half = Math.max(mr.w, mr.h) / 2;
  const out = [{ pts: b.pts, holes: b.holes || [], y0: 0, y1: t.from * st.floor }];
  for (let i = t.from; i < d.levels; i++) {
    const k = i - t.from + 1;
    let ring = clipBand(b.pts, mr.cx, mr.cz, long[0], long[1], half - k * t.step);
    if (!ring) break;
    if (t.inset) ring = insetPts(ring, k * t.inset);
    const holes = (b.holes || []).filter((hh) => hh.every((p) => pointInPoly(p[0], p[1], ring)));
    out.push({ pts: ring, holes, y0: i * st.floor, y1: (i + 1) * st.floor });
  }
  return out;
}

export function buildBuildings(data, scene, roadGrid) {
  const groups = new Map(); // key style|variant → {walls:[], style}
  const roofs = [], parapets = [], trims = [], plinths = [], sheetRoofs = [];
  const colliders = new Grid(30);
  const solids = [];
  const signs = [];
  const tanks = [], solar = [], liftRooms = [], acs = [], porches = [];
  const named = [];
  const all = [...data.buildings, ...data.context.buildings.map((b) => ({ ...b, outside: true }))];
  for (const b of all) {
    const d = describe(b);
    const st = STYLES[d.style];
    const variant = hashStr(b.id) % 3;
    const h = d.levels * st.floor;
    b.h = h; b.style = d.style; b.display = d.name; b.meta = d.meta;
    const r = rng(hashStr(b.id));
    if (d.canopy) {
      // open shed: thin roof on posts (bike stands, food court roofs)
      const ch = d.meta.canopy ? 4.6 : 3.4;
      const roof = capGeo(b.pts, null, ch, 4);
      (d.meta.canopy ? sheetRoofs : trims).push(roof);
      if (d.meta.canopy) { const under = capGeo(b.pts, null, ch - 0.25, 4); sheetRoofs.push(under); }
      for (const p of b.pts) { const post = new THREE.CylinderGeometry(0.12, 0.12, ch, 6); post.translate(p[0], ch / 2, p[1]); trims.push(post); }
      if (d.meta.canopy) {
        // interior columns on a grid, like a real food-court shed
        const bb = bbox(b.pts);
        for (let x = bb.x0 + 4; x < bb.x1; x += 7) for (let z = bb.z0 + 4; z < bb.z1; z += 7) if (pointInPoly(x, z, b.pts)) { const post = new THREE.CylinderGeometry(0.14, 0.14, ch, 6); post.translate(x, ch / 2, z); trims.push(post); }
        named.push(b);
        const best = bestEdge(b, roadGrid);
        if (best) { b.entrance = best; signs.push({ b, edge: best, text: d.meta.sign || d.name.toUpperCase(), h: ch + 1.6, st, d: { ...d, levels: 1 } }); }
      }
      continue;
    }
    if (d.tank) {
      const bb = bbox(b.pts);
      const rad = Math.max(1.5, Math.min(bb.x1 - bb.x0, bb.z1 - bb.z0) / 2);
      const g = new THREE.CylinderGeometry(rad, rad, 6, 20); g.translate((bb.x0 + bb.x1) / 2, 3, (bb.z0 + bb.z1) / 2);
      trims.push(g);
      solids.push(b); continue;
    }
    const key = d.style + '|' + variant;
    if (!groups.has(key)) groups.set(key, { style: d.style, variant, geos: [] });
    const tileW = st.bay * BAYS, tileH = st.floor * FLOORS;
    const TINTS = [[1, 1, 1], [1, 0.97, 0.91], [0.96, 0.97, 1], [1, 0.93, 0.88], [0.95, 0.95, 0.93], [1, 0.98, 0.95]];
    // hero styles are colour-matched to photos, so they skip the random tint
    const tint = st.win && !d.style.startsWith('hostel') ? TINTS[0] : TINTS[hashStr(b.id + 'tint') % TINTS.length];
    // granite plinth band at the foot of the wall
    if (!b.outside || b.a > 300) plinths.push(wallsGeo(insetPts(b.pts, -0.07), 0, 0.65, 1, 1));
    const tierList = tiers(b, d, st);
    for (const tr of tierList) {
      groups.get(key).geos.push(wallsGeo(tr.pts, tr.y0, tr.y1, tileW, tileH, tr.holes, tint));
      // parapet (on terraced blocks every tier gets one: the white terrace railings)
      const par = 0.9, top = tr.y1;
      parapets.push(wallsGeo(tr.pts, top, top + par, 1, 1, tr.holes));
      const inner = insetPts(tr.pts, 0.25);
      const ig = wallsGeo(inner.slice().reverse(), top, top + par, 1, 1);
      // flip normals for the inner face so it faces into the roof
      const nrm = ig.attributes.normal; for (let i = 0; i < nrm.count; i++) nrm.setXYZ(i, -nrm.getX(i), 0, -nrm.getZ(i));
      parapets.push(ig);
      parapets.push(ringCap(tr.pts, inner, top + par));
      roofs.push(capGeo(tr.pts, tr.holes, top + 0.05));
    }
    const roofPts = tierList[tierList.length - 1].pts;
    b.roofPts = roofPts;
    solids.push(b);
    if (!b.outside) {
      // rooftop clutter
      const bb = bbox(b.pts);
      const nTank = d.levels >= 3 ? Math.min(14, Math.ceil(b.a / 350)) : b.a > 120 ? 1 : 0;
      const tries = nTank * 6 + 20;
      let placedT = 0, placedS = 0;
      const nSolar = d.style.startsWith('hostel') || ['academic', 'heritage', 'sjt', 'smv', 'mb'].includes(d.style) ? Math.min(30, Math.floor(b.a / 120)) : 0;
      for (let t = 0; t < tries + nSolar * 4 && (placedT < nTank || placedS < nSolar); t++) {
        const x = bb.x0 + r() * (bb.x1 - bb.x0), z = bb.z0 + r() * (bb.z1 - bb.z0);
        if (!pointInPoly(x, z, roofPts) || b.holes?.some((hh) => pointInPoly(x, z, hh))) continue;
        let edge = Infinity; for (let i = 0; i < roofPts.length; i++) { const p = roofPts[i], q = roofPts[(i + 1) % roofPts.length]; edge = Math.min(edge, distToPolyline(x, z, [p, q])); }
        if (edge < 2) continue;
        if (placedT < nTank && r() < 0.5) { tanks.push([x, h, z, 0.7 + r() * 0.3]); placedT++; if (r() < 0.4) { tanks.push([x + 1.7, h, z, 0.7 + r() * 0.3]); } }
        else if (placedS < nSolar) { solar.push([x, h, z, Math.PI / 2 + (r() - 0.5) * 0.05]); placedS++; }
      }
      if (d.levels >= 5) {
        const c = b.c;
        if (pointInPoly(c[0], c[1], roofPts) && !d.meta.noLiftRoom) liftRooms.push([c[0], h, c[1], 4 + r() * 2, 3 + r() * 1.5, 4 + r() * 2]);
      }
      if (d.levels >= 2 && b.a > 200) {
        for (let k = 0; k < Math.min(8, d.levels); k++) {
          const i = Math.floor(r() * b.pts.length), p = b.pts[i], q = b.pts[(i + 1) % b.pts.length];
          const t = 0.2 + r() * 0.6, len = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (len < 6) continue;
          const ccw = signedArea(b.pts) > 0 ? 1 : -1;
          const nx = (-(q[1] - p[1]) / len) * -ccw, nz = ((q[0] - p[0]) / len) * -ccw;
          acs.push([p[0] + (q[0] - p[0]) * t + nx * 0.35, st.floor * (1 + Math.floor(r() * d.levels * 0.8)) - 1.4, p[1] + (q[1] - p[1]) * t + nz * 0.35, Math.atan2(nx, nz)]);
        }
      }
      if (d.name) {
        named.push(b);
        const best = bestEdge(b, roadGrid);
        if (best) {
          b.entrance = best;
          if (d.meta.sign !== '' && (d.meta.sign || d.meta.cat)) signs.push({ b, edge: best, text: d.meta.sign || d.name.toUpperCase(), h, st, d });
          if (d.levels >= 2 && d.style !== 'construction' && d.meta.porch !== false) porches.push({ edge: best, st });
        }
      }
    }
  }
  for (const b of solids) {
    const bb = bbox(b.pts);
    colliders.insertBox(b, bb.x0, bb.z0, bb.x1, bb.z1);
  }

  // ---- meshes
  const facadeMats = [];
  for (const { style, variant, geos } of groups.values()) {
    const st = STYLES[style];
    const f = facade(style, st, variant + 1);
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: f.map, emissiveMap: f.emissive, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: st.curtain ? 0.35 : 0.85, metalness: st.curtain ? 0.25 : 0 });
    facadeMats.push(m);
    const mesh = new THREE.Mesh(mergeGeometries(geos), m);
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  }
  if (plinths.length) { const pm = new THREE.Mesh(mergeGeometries(plinths.map(stripUV)), new THREE.MeshStandardMaterial({ color: '#6b655c', roughness: 0.7 })); pm.receiveShadow = true; scene.add(pm); }
  const parMesh = new THREE.Mesh(mergeGeometries(parapets.map(stripUV)), new THREE.MeshStandardMaterial({ color: '#e3dccb', roughness: 0.9 }));
  parMesh.castShadow = true; parMesh.receiveShadow = true; scene.add(parMesh);
  const rt = roofTex();
  const roofMesh = new THREE.Mesh(mergeGeometries(roofs), new THREE.MeshStandardMaterial({ map: rt, roughness: 0.95 }));
  roofMesh.receiveShadow = true; scene.add(roofMesh);
  if (sheetRoofs.length) {
    const sm = new THREE.Mesh(mergeGeometries(sheetRoofs.map(stripUV)), new THREE.MeshStandardMaterial({ color: '#2f7d5b', roughness: 0.6, metalness: 0.2, side: THREE.DoubleSide }));
    sm.castShadow = true; sm.receiveShadow = true; scene.add(sm);
  }
  if (trims.length) {
    const tm = new THREE.Mesh(mergeGeometries(trims.map(stripUV).map((g) => g.toNonIndexed ? (g.index ? g.toNonIndexed() : g) : g)), new THREE.MeshStandardMaterial({ color: '#a7a39a', roughness: 0.8, side: THREE.DoubleSide }));
    tm.castShadow = true; tm.receiveShadow = true; scene.add(tm);
  }

  // Sintex-style black water tanks
  const tankGeo = new THREE.CylinderGeometry(0.75, 0.75, 1.5, 14); tankGeo.translate(0, 0.75, 0);
  const tankMesh = new THREE.InstancedMesh(tankGeo, new THREE.MeshStandardMaterial({ color: '#1b1b1d', roughness: 0.5 }), tanks.length || 1);
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), Pv = new THREE.Vector3();
  tanks.forEach(([x, y, z, s], i) => { M.compose(Pv.set(x, y, z), Q.identity(), S.set(s, s, s)); tankMesh.setMatrixAt(i, M); });
  tankMesh.count = tanks.length; tankMesh.castShadow = true; scene.add(tankMesh);
  const tankLid = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.32, 0.2, 10).translate(0, 1.6, 0), new THREE.MeshStandardMaterial({ color: '#111' }), tanks.length || 1);
  tanks.forEach(([x, y, z, s], i) => { M.compose(Pv.set(x, y, z), Q.identity(), S.set(s, s, s)); tankLid.setMatrixAt(i, M); });
  tankLid.count = tanks.length; scene.add(tankLid);
  // solar panels on tilted frames
  const solarGeo = new THREE.BoxGeometry(3.2, 0.08, 1.6); solarGeo.rotateX(-0.22); solarGeo.translate(0, 1.0, 0);
  const solarMat = new THREE.MeshStandardMaterial({ color: '#1d2f5a', roughness: 0.25, metalness: 0.6 });
  const solarMesh = new THREE.InstancedMesh(solarGeo, solarMat, solar.length || 1);
  solar.forEach(([x, y, z, a], i) => { M.compose(Pv.set(x, y, z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0), S.set(1, 1, 1)); solarMesh.setMatrixAt(i, M); });
  solarMesh.count = solar.length; solarMesh.castShadow = true; scene.add(solarMesh);
  // lift machine rooms
  const lrGeo = new THREE.BoxGeometry(1, 1, 1); lrGeo.translate(0, 0.5, 0);
  const lrMesh = new THREE.InstancedMesh(lrGeo, new THREE.MeshStandardMaterial({ color: '#d6cbb3', roughness: 0.9 }), liftRooms.length || 1);
  liftRooms.forEach(([x, y, z, w, hh, dd], i) => { M.compose(Pv.set(x, y, z), Q.identity(), S.set(w, hh, dd)); lrMesh.setMatrixAt(i, M); });
  lrMesh.count = liftRooms.length; lrMesh.castShadow = true; scene.add(lrMesh);
  // split AC outdoor units hanging on walls
  const acGeo = new THREE.BoxGeometry(0.85, 0.6, 0.32);
  const acMesh = new THREE.InstancedMesh(acGeo, new THREE.MeshStandardMaterial({ color: '#efefea', roughness: 0.6 }), acs.length || 1);
  acs.forEach(([x, y, z, a], i) => { M.compose(Pv.set(x, y, z), Q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), a), S.set(1, 1, 1)); acMesh.setMatrixAt(i, M); });
  acMesh.count = acs.length; scene.add(acMesh);

  // porticos over main entrances
  const porchGeos = [];
  for (const { edge } of porches) {
    const { mx, mz, nx, nz, len } = edge;
    const w = Math.min(10, len * 0.4), dep = 4;
    const ang = Math.atan2(nx, nz);
    const slab = new THREE.BoxGeometry(w, 0.35, dep); slab.translate(0, 4.2, dep / 2); slab.rotateY(ang); slab.translate(mx, 0, mz);
    porchGeos.push(slab);
    for (const s of [-1, 1]) { const col = new THREE.CylinderGeometry(0.28, 0.28, 4.2, 10); col.translate(s * (w / 2 - 0.5), 2.1, dep - 0.5); col.rotateY(ang); col.translate(mx, 0, mz); porchGeos.push(col); }
    const step = new THREE.BoxGeometry(w, 0.3, dep); step.translate(0, 0.15, dep / 2); step.rotateY(ang); step.translate(mx, 0, mz); porchGeos.push(step);
  }
  if (porchGeos.length) {
    const pm = new THREE.Mesh(mergeGeometries(porchGeos.map(stripUV)), new THREE.MeshStandardMaterial({ color: '#efe8da', roughness: 0.8 }));
    pm.castShadow = true; pm.receiveShadow = true; scene.add(pm);
  }

  // signboards
  for (const s of signs) addSign(scene, s);

  return { colliders, facadeMats, named, solids };
}

function stripUV(g) {
  const ng = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(ng.attributes)) if (k !== 'position' && k !== 'normal') ng.deleteAttribute(k);
  if (!ng.attributes.normal) ng.computeVertexNormals();
  return ng;
}

function ringCap(outer, inner, y) {
  const pos = [];
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const a = outer[i], b = outer[(i + 1) % n], c = inner[(i + 1) % n], d = inner[i];
    pos.push(a[0], y, a[1], c[0], y, c[1], b[0], y, b[1], a[0], y, a[1], d[0], y, d[1], c[0], y, c[1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const nor = new Float32Array(pos.length); for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

// Pick the façade that best faces a road: long edges near roads win.
function bestEdge(b, roadGrid) {
  const ccw = signedArea(b.pts) > 0 ? 1 : -1;
  let best = null;
  for (let i = 0; i < b.pts.length; i++) {
    const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 5) continue;
    const nx = (-(q[1] - p[1]) / len) * -ccw, nz = ((q[0] - p[0]) / len) * -ccw;
    const mx = (p[0] + q[0]) / 2, mz = (p[1] + q[1]) / 2;
    // make sure the normal points outward
    const tx = mx + nx * 1.5, tz = mz + nz * 1.5;
    let sx = nx, sz = nz;
    if (pointInPoly(tx, tz, b.pts)) { sx = -nx; sz = -nz; }
    const ox = mx + sx * 10, oz = mz + sz * 10;
    let dist = 80;
    for (const rd of roadGrid.query(ox, oz, 40)) dist = Math.min(dist, distToPolyline(ox, oz, rd.pts));
    const score = Math.min(len, 60) / (1 + dist / 12);
    if (!best || score > best.score) best = { score, mx, mz, nx: sx, nz: sz, len, p, q };
  }
  return best;
}

function addSign(scene, { b, edge, text, h, st, d }) {
  const { mx, mz, nx, nz, len } = edge;
  const hostel = d.meta.cat?.startsWith('hostel');
  const low = d.meta.signAt === 'low';
  const big = !hostel && !low && d.levels >= 3;
  // hostel names sit low, over the entrance (photos of H, G, N, S and T blocks), not on the roofline
  const letterH = hostel ? 1.5 : big ? Math.min(2.4, 0.9 + d.levels * 0.18) : 0.9;
  const t = textTex(text, {
    font: hostel ? '800 110px "DM Sans", system-ui, sans-serif' : '700 96px "DM Serif Display", Georgia, serif',
    color: d.meta.signColor || (hostel ? '#1d2c4c' : st.curtain ? '#ffffff' : st.win ? '#2e2924' : '#7a2f1d'), h: 150, pad: 20,
  });
  let w = letterH * t.aspect * 1.2;
  const maxW = len * 0.85;
  const k = w > maxW ? maxW / w : 1;
  w *= k;
  const hh = (w / t.aspect);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, hh), new THREE.MeshStandardMaterial({ map: t.tex, transparent: true, roughness: 0.6, emissive: new THREE.Color(st.curtain ? '#ffffff' : '#ffddaa'), emissiveMap: t.tex, emissiveIntensity: 0, alphaTest: 0.05 }));
  const y = big ? h - st.floor * 0.45 : hostel ? Math.min(h - 1, st.floor * 1.6 + 0.8) : Math.min(h - 0.6, low ? 5.9 : 5.2);
  m.position.set(mx + nx * 0.12, y, mz + nz * 0.12);
  m.rotation.y = Math.atan2(nx, nz);
  m.userData.sign = true;
  scene.add(m);
  if (d.meta.signBack) {
    // a plain wall band behind the letters, so they read against the window grid (SJT's top floor)
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.08, hh * 1.25), new THREE.MeshStandardMaterial({ color: d.meta.signBack, roughness: 0.9 }));
    back.position.set(mx + nx * 0.08, y, mz + nz * 0.08); back.rotation.y = m.rotation.y; back.receiveShadow = true;
    scene.add(back);
  }
  (scene.userData.signMats ||= []).push(m.material);
}
