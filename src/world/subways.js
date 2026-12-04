// VIT's subways: the railway runs at ground level, and students cross it *underneath* — down a ramp into a trench,
// through a lit concrete box under the tracks, and back up the other side. Built from the OSM tunnel ways
// (Main Subway, TT Subway, PRP/SJT Subway and the footway tunnels beside them).
//
// Also provides:
//   world.heightAt(x, z)   ground height (negative inside a subway) — used by the player, students and shuttles
//   world.coveredAt(x, z)  true under the tunnel roof (the camera stays low there)
//   cut-outs: the ground, roads and kerbs are discarded over the open ramps so you can see down into them.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { textTex } from './textures.js';
import { bbox, pointInPoly } from './geo.js';

const DEPTH = 4.3; // floor below ground
const ROOF = -0.25; // underside of the tunnel roof
const MAX_HOLES = 12;

// ---------- ground cut-outs (a shader patch shared by every ground-level material)
export const holeUniforms = {
  uHoleA: { value: Array.from({ length: MAX_HOLES }, () => new THREE.Vector4()) }, // cx, cz, dirx, dirz
  uHoleB: { value: Array.from({ length: MAX_HOLES }, () => new THREE.Vector4()) }, // halfLen, halfWid, 0, 0
  uHoleN: { value: 0 },
};
export function patchForHoles(mat) {
  if (!mat || mat.userData.holes) return;
  mat.userData.holes = true;
  const prev = mat.onBeforeCompile;
  mat.onBeforeCompile = (sh, r) => {
    prev?.call(mat, sh, r);
    Object.assign(sh.uniforms, holeUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoleWP;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvHoleWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    // make sure worldpos is computed even for materials that don't normally need it
    if (!sh.vertexShader.includes('vHoleWP = ')) sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nvHoleWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vHoleWP;
        uniform vec4 uHoleA[${MAX_HOLES}];
        uniform vec4 uHoleB[${MAX_HOLES}];
        uniform int uHoleN;`)
      .replace('void main() {', `void main() {
        for (int i = 0; i < ${MAX_HOLES}; i++) {
          if (i >= uHoleN) break;
          vec2 d = vHoleWP.xz - uHoleA[i].xy;
          float u = dot(d, uHoleA[i].zw);
          float v = dot(d, vec2(-uHoleA[i].w, uHoleA[i].z));
          if (abs(u) < uHoleB[i].x && abs(v) < uHoleB[i].y && vHoleWP.y > -0.6) discard;
        }`);
  };
  mat.customProgramCacheKey = ((k) => () => (k ? k() : '') + '|holes')(mat.customProgramCacheKey?.bind(mat));
  mat.needsUpdate = true;
}

export function buildSubways({ scene, world, data }) {
  const subs = [];
  for (const rd of data.roads) {
    if (!rd.tunnel || !['footway', 'service', 'pedestrian', 'path', 'cycleway', 'residential', 'unclassified'].includes(rd.type)) continue;
    const a = rd.pts[0], b = rd.pts.at(-1);
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (L < 15) continue;
    const dir = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
    const vehicle = rd.type !== 'footway' && rd.type !== 'path' && rd.type !== 'pedestrian';
    const R = vehicle ? 22 : 15; // ramp length (gentler for vehicles)
    const w = vehicle ? 7.6 : 4.4;
    subs.push({ name: rd.name || (vehicle ? 'Subway' : 'Pedestrian subway'), a, dir, L, R, w, vehicle, road: rd });
  }
  // OSM draws each carriageway and the footpath beside it as separate tunnels; merge parallel neighbours into one box
  for (let i = 0; i < subs.length; i++) {
    for (let j = subs.length - 1; j > i; j--) {
      const A = subs[i], B = subs[j];
      const dot = A.dir[0] * B.dir[0] + A.dir[1] * B.dir[1];
      if (Math.abs(dot) < 0.94) continue;
      const bm = [B.a[0] + B.dir[0] * B.L / 2, B.a[1] + B.dir[1] * B.L / 2];
      const dx = bm[0] - A.a[0], dz = bm[1] - A.a[1];
      const v = -dx * A.dir[1] + dz * A.dir[0];
      if (Math.abs(v) > 16) continue;
      // extents of B along/across A's axis
      const ends = [B.a, [B.a[0] + B.dir[0] * B.L, B.a[1] + B.dir[1] * B.L]].map(([x, z]) => (x - A.a[0]) * A.dir[0] + (z - A.a[1]) * A.dir[1]);
      const u0 = Math.min(0, ...ends), u1 = Math.max(A.L, ...ends);
      const vMin = Math.min(-A.w / 2, v - B.w / 2), vMax = Math.max(A.w / 2, v + B.w / 2), vc = (vMin + vMax) / 2;
      A.a = [A.a[0] + A.dir[0] * u0 - A.dir[1] * vc, A.a[1] + A.dir[1] * u0 + A.dir[0] * vc];
      A.L = u1 - u0; A.w = vMax - vMin; A.R = Math.max(A.R, B.R); A.vehicle ||= B.vehicle;
      if (!A.road.name && B.road.name) A.name = B.name;
      subs.splice(j, 1);
    }
  }
  if (!subs.length) return { subs };
  // each ramp shortens (steepens) until it clears neighbouring buildings
    for (const s of subs) {
    s.R0 = s.R; s.R1 = s.R;
    const blocked = (u) => [-s.w / 2 - 0.5, 0, s.w / 2 + 0.5].some((v) => {
      const x = s.a[0] + s.dir[0] * u - s.dir[1] * v, z = s.a[1] + s.dir[1] * u + s.dir[0] * v;
      for (const b of world.buildingGrid.query(x, z, 1)) if (!b.rail && b.pts && pointInPoly(x, z, b.pts)) return true;
      return false;
    });
    for (let u = -1; u >= -s.R; u--) if (blocked(u)) { s.R0 = Math.max(6, -u - 1.5); break; }
    for (let u = s.L + 1; u <= s.L + s.R; u++) if (blocked(u)) { s.R1 = Math.max(6, u - s.L - 1.5); break; }
  }

  const local = (s, x, z) => {
    const dx = x - s.a[0], dz = z - s.a[1];
    return [dx * s.dir[0] + dz * s.dir[1], -dx * s.dir[1] + dz * s.dir[0]];
  };
  const floorAt = (s, u) => (u < 0 ? -DEPTH * Math.max(0, Math.min(1, (u + s.R0) / s.R0)) : u > s.L ? -DEPTH * Math.max(0, Math.min(1, (s.L + s.R1 - u) / s.R1)) : -DEPTH);
  const P = (s, u, v) => [s.a[0] + s.dir[0] * u - s.dir[1] * v, s.a[1] + s.dir[1] * u + s.dir[0] * v];

  const prevHeight = world.heightAt;
  world.heightAt = (x, z) => {
    let y = 0;
    for (const s of subs) {
      const [u, v] = local(s, x, z);
      if (Math.abs(v) <= s.w / 2 && u > -s.R0 && u < s.L + s.R1) y = Math.min(y, floorAt(s, u));
    }
    return y === 0 && prevHeight ? prevHeight(x, z) : y;
  };
  world.coveredAt = (x, z) => subs.some((s) => { const [u, v] = local(s, x, z); return Math.abs(v) <= s.w / 2 + 0.2 && u > 0.5 && u < s.L - 0.5; });

  // cut-outs over the open ramps
  let n = 0;
  for (const s of subs) {
    for (const [u0, u1] of [[-s.R0, 0.3], [s.L - 0.3, s.L + s.R1]]) {
      if (n >= MAX_HOLES) break;
      const [cx, cz] = P(s, (u0 + u1) / 2, 0);
      holeUniforms.uHoleA.value[n].set(cx, cz, s.dir[0], s.dir[1]);
      holeUniforms.uHoleB.value[n].set((u1 - u0) / 2 - 0.05, s.w / 2 + 0.02, 0, 0);
      n++;
    }
  }
  holeUniforms.uHoleN.value = n;
  for (const m of [world.groundMat, world.kerbMat, ...Object.values(world.roadMats || {})]) patchForHoles(m);

  // ---------- geometry
  const floorGeos = [], wallGeos = [], roofGeos = [], lightGeos = [], signs = [];
  const quadStrip = (pts) => {
    // pts: rows of [bottom, top] vertices along u → a vertical strip
    const pos = [];
    for (let i = 1; i < pts.length; i++) {
      const [a0, a1] = pts[i - 1], [b0, b1] = pts[i];
      pos.push(...a0, ...b0, ...b1, ...a0, ...b1, ...a1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
  };
  for (const s of subs) {
    const step = 1;
    const us = [];
    for (let u = -s.R0; u < s.L + s.R1 - 0.05; u += step) us.push(u);
    us.push(s.L + s.R1); // close the last partial metre so no sliver of the cut-out is left uncovered
    // floor
    {
      const pos = [], uv = [];
      for (let i = 1; i < us.length; i++) {
        const u0 = us[i - 1], u1 = us[i];
        const [l0x, l0z] = P(s, u0, -s.w / 2), [r0x, r0z] = P(s, u0, s.w / 2), [l1x, l1z] = P(s, u1, -s.w / 2), [r1x, r1z] = P(s, u1, s.w / 2);
        const y0 = floorAt(s, u0) + 0.02, y1 = floorAt(s, u1) + 0.02;
        pos.push(l0x, y0, l0z, r1x, y1, r1z, r0x, y0, r0z, l0x, y0, l0z, l1x, y1, l1z, r1x, y1, r1z);
        uv.push(0, u0 / 4, 1, u1 / 4, 1, u0 / 4, 0, u0 / 4, 0, u1 / 4, 1, u1 / 4);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      // face up (flip position *and* uv winding together)
      if (g.attributes.normal.getY(0) < 0) {
        for (const [attr, n] of [[g.attributes.position.array, 3], [g.attributes.uv.array, 2]]) for (let i = 0; i < attr.length; i += 3 * n) for (let k = 0; k < n; k++) { const t = attr[i + n + k]; attr[i + n + k] = attr[i + 2 * n + k]; attr[i + 2 * n + k] = t; }
        g.computeVertexNormals();
      }
      floorGeos.push(g);
    }
    // retaining walls: floor → parapet (+1.1) on the open ramps, floor → roof under the tracks
    for (const side of [-1, 1]) {
      const rows = us.map((u) => {
        const [x, z] = P(s, u, (side * s.w) / 2);
        const covered = u > 0 && u < s.L;
        return [[x, floorAt(s, u), z], [x, covered ? ROOF : 1.1, z]];
      });
      wallGeos.push(quadStrip(rows));
      // parapet cap
      const [x0, z0] = P(s, -s.R0, (side * (s.w + 0.4)) / 2), [x1, z1] = P(s, s.L + s.R1, (side * (s.w + 0.4)) / 2);
      const cap = new THREE.BoxGeometry(0.4, 0.12, s.L + s.R0 + s.R1); cap.rotateY(Math.atan2(s.dir[0], s.dir[1])); cap.translate((x0 + x1) / 2, 1.16, (z0 + z1) / 2); wallGeos.push(cap);
      // collider: a thin slab along each side (keeps you out of the trench from the side, and inside once you're in)
      const pts = [P(s, -s.R0, (side * s.w) / 2 + side * 0.05), P(s, s.L + s.R1, (side * s.w) / 2 + side * 0.05), P(s, s.L + s.R1, (side * s.w) / 2 + side * 0.4), P(s, -s.R0, (side * s.w) / 2 + side * 0.4)];
      const c = { rail: true, subwayWall: true, id: 'subwall', h: 1.2, pts };
      const bb = bbox(pts); world.buildingGrid.insertBox(c, bb.x0, bb.z0, bb.x1, bb.z1);
    }
    // headwalls over each opening (from the roof up to the parapet) with the subway's name
    for (const [u, face] of [[0, -1], [s.L, 1]]) {
      const [lx, lz] = P(s, u, -s.w / 2 - 0.2), [rx, rz] = P(s, u, s.w / 2 + 0.2);
      wallGeos.push(quadStrip([[[lx, ROOF - 0.6, lz], [lx, 1.25, lz]], [[rx, ROOF - 0.6, rz], [rx, 1.25, rz]]]));
      const [sx, sz] = P(s, u + face * 0.06, 0);
      signs.push({ text: (s.name || 'SUBWAY').toUpperCase(), x: sx, y: ROOF - 0.15 + 0.0, z: sz, rot: Math.atan2(s.dir[0] * face, s.dir[1] * face) });
    }
    // roof underside + tube lights
    {
      const [l0x, l0z] = P(s, 0, -s.w / 2), [r0x, r0z] = P(s, 0, s.w / 2), [l1x, l1z] = P(s, s.L, -s.w / 2), [r1x, r1z] = P(s, s.L, s.w / 2);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([l0x, ROOF, l0z, r0x, ROOF, r0z, r1x, ROOF, r1z, l0x, ROOF, l0z, r1x, ROOF, r1z, l1x, ROOF, l1z], 3));
      g.computeVertexNormals();
      if (g.attributes.normal.getY(0) > 0) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; } g.computeVertexNormals(); }
      roofGeos.push(g);
      for (let u = 3; u < s.L - 1; u += 6) {
        const [x, z] = P(s, u, 0);
        const t = new THREE.BoxGeometry(0.18, 0.06, 1.3); t.rotateY(Math.atan2(s.dir[0], s.dir[1])); t.translate(x, ROOF - 0.05, z); lightGeos.push(t);
      }
    }
  }
  const concrete = new THREE.MeshStandardMaterial({ color: '#b3ab9c', roughness: 0.95, side: THREE.DoubleSide });
  concrete.onBeforeCompile = (sh) => {
    // board-formed concrete: faint horizontal lines and grime near the floor
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCw;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvCw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCw;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= 0.9 + 0.1 * step(0.08, fract(vCw.y * 1.6));\ndiffuseColor.rgb *= mix(0.72, 1.0, smoothstep(-4.3, -2.6, vCw.y));');
  };
  const walls = new THREE.Mesh(mergeGeometries(wallGeos.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => { for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k); return g; })), concrete);
  walls.receiveShadow = true; walls.castShadow = true; scene.add(walls);
  const floorTex = (() => {
    const c = document.createElement('canvas'); c.width = 64; c.height = 64; const x = c.getContext('2d');
    x.fillStyle = '#6f6c66'; x.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 500; i++) { const v = 90 + Math.random() * 50; x.fillStyle = `rgba(${v},${v},${v},0.5)`; x.fillRect(Math.random() * 64, Math.random() * 64, 1.5, 1.5); }
    x.fillStyle = 'rgba(240,200,40,0.85)'; x.fillRect(0, 0, 3, 64); x.fillRect(61, 0, 3, 64); // yellow edge lines
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
  })();
  const floor = new THREE.Mesh(mergeGeometries(floorGeos), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.9 }));
  floor.receiveShadow = true; scene.add(floor);
  const roof = new THREE.Mesh(mergeGeometries(roofGeos), new THREE.MeshStandardMaterial({ color: '#8d877c', roughness: 1, side: THREE.DoubleSide }));
  roof.castShadow = true; scene.add(roof); // the box is in shade inside
  if (lightGeos.length) scene.add(new THREE.Mesh(mergeGeometries(lightGeos), new THREE.MeshBasicMaterial({ color: '#f4f8ff' })));
  for (const sg of signs) {
    const t = textTex(sg.text, { font: '800 72px "DM Sans", system-ui, sans-serif', color: '#ffffff', bg: '#1f4aa8', pad: 24, h: 110 });
    const w = Math.min(5.5, 0.62 * t.aspect);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / t.aspect), new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: t.tex, emissiveIntensity: 0.15 }));
    m.position.set(sg.x, 0.55, sg.z); m.rotation.y = sg.rot; scene.add(m);
    (scene.userData.signMats ||= []).push(m.material);
  }
  return { subs };
}
