// The Katpadi–Jolarpettai main line (broad gauge, electrified) runs right through VIT: men's hostels to the north,
// academic blocks and ladies' hostels to the south. The tracks run at ground level between compound walls; students
// cross *under* them through the sunken subways (Main Subway, TT Subway, PRP/SJT Subway…) built in subways.js.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { textTex } from './textures.js';
import { rng, closestOnSeg, bbox } from './geo.js';
import { buildSubways } from './subways.js';

const GAUGE = 1.676; // Indian broad gauge
const EMB_H = 0.45; // a low ballast bed; the line is at grade

export default async function ({ scene, world, data, ui }) {
  const rails = (data.railways || []).filter((r) => !r.platform);
  const A = rails.find((r) => r.id === 'w70674255');
  const B = rails.find((r) => r.id === 'w457160715');
  if (!A || !B) return {};
  const ext = world.ext;
  const R = rng(1234);

  // ---------- helpers
  const resample = (pts, step) => {
    const out = [];
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], [bx, bz] = pts[i];
      const L = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(L / step));
      for (let k = 0; k < n; k++) out.push([ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n]);
    }
    out.push(pts.at(-1));
    return out;
  };
  const clip = (pts) => pts.filter(([x, z]) => x > ext.x0 - 200 && x < ext.x1 + 200 && z > ext.z0 - 200 && z < ext.z1 + 200);
  const heightAt = () => EMB_H;
  const subwayInfo = buildSubways({ scene, world, data });
  const nearestOn = (x, z, pts) => {
    let best = null;
    for (let i = 1; i < pts.length; i++) { const c = closestOnSeg(x, z, pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]); if (!best || c[3] < best[3]) best = c; }
    return best;
  };
  const tA = resample(clip(A.pts), 4), tB = resample(clip(B.pts), 4);
  // corridor centre line: midpoint between the two tracks
  const centre = tA.map(([x, z]) => { const c = nearestOn(x, z, tB); return [(x + c[0]) / 2, (z + c[1]) / 2]; });
  const tangents = centre.map((p, i) => {
    const a = centre[Math.max(0, i - 1)], b = centre[Math.min(centre.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
  const sAt = [0];
  for (let i = 1; i < centre.length; i++) sAt.push(sAt[i - 1] + Math.hypot(centre[i][0] - centre[i - 1][0], centre[i][1] - centre[i - 1][1]));

  // ---------- where roads cross the line: subways (tunnel roads) and at-grade crossings
  const segX = (p1, p2, p3, p4) => {
    const d = (p2[0] - p1[0]) * (p4[1] - p3[1]) - (p2[1] - p1[1]) * (p4[0] - p3[0]);
    if (Math.abs(d) < 1e-9) return null;
    const t = ((p3[0] - p1[0]) * (p4[1] - p3[1]) - (p3[1] - p1[1]) * (p4[0] - p3[0])) / d;
    const u = ((p3[0] - p1[0]) * (p2[1] - p1[1]) - (p3[1] - p1[1]) * (p2[0] - p1[0])) / d;
    return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? [p1[0] + (p2[0] - p1[0]) * t, p1[1] + (p2[1] - p1[1]) * t] : null;
  };
  const crossings = [];
  for (const rd of [...data.roads, ...data.context.roads]) {
    for (let i = 1; i < rd.pts.length; i++) {
      for (let k = 1; k < centre.length; k++) {
        const hit = segX(rd.pts[i - 1], rd.pts[i], centre[k - 1], centre[k]);
        if (!hit) continue;
        const s = sAt[k - 1] + Math.hypot(hit[0] - centre[k - 1][0], hit[1] - centre[k - 1][1]);
        const subway = !!rd.tunnel || /subway/i.test(rd.name) || ['footway', 'steps', 'path'].includes(rd.type);
        if (subway) continue; // goes underneath
        const dx = rd.pts[i][0] - rd.pts[i - 1][0], dz = rd.pts[i][1] - rd.pts[i - 1][1];
        crossings.push({ s, x: hit[0], z: hit[1], w: Math.max(4, rd.w + (subway ? 2.5 : 4)), name: rd.name, subway, roadAng: Math.atan2(dx, dz), road: rd });
      }
    }
  }
  // merge crossings that are basically the same opening
  crossings.sort((a, b) => a.s - b.s);
  const gaps = [];
  for (const c of crossings) {
    const g = gaps.at(-1);
    if (g && c.s - g.s1 < 6) { g.s1 = Math.max(g.s1, c.s + c.w / 2); g.names.add(c.name); g.subway ||= c.subway; continue; }
    gaps.push({ s0: c.s - c.w / 2, s1: c.s + c.w / 2, s: c.s, x: c.x, z: c.z, names: new Set([c.name]), subway: c.subway });
  }
  const inGap = (s, pad = 0) => gaps.find((g) => s > g.s0 - pad && s < g.s1 + pad);
  const atGradeGaps = gaps;

  // ---------- embankment
  const embPos = [], embCol = [], embIdx = [];
  const topHalf = 3.9;
  const colTop = new THREE.Color('#7f776b'), colSlope = new THREE.Color('#7d7a4e'), colToe = new THREE.Color('#6e6a40');
  let prevRow = -1;
  const colliders = [];
  for (let i = 0; i < centre.length; i++) {
    const [x, z] = centre[i], [tx, tz] = tangents[i];
    const nx = -tz, nz = tx;
    const h = heightAt(x);
    const bottom = topHalf + 1.2;
    if (h < 0.05) { prevRow = -1; continue; }
    const row = embPos.length / 3;
    const prof = [[-bottom, 0, colToe], [-topHalf, h, colSlope], [topHalf, h, colSlope], [bottom, 0, colToe]];
    for (const [o, y, c] of prof) { embPos.push(x + nx * o, y, z + nz * o); embCol.push(c.r, c.g, c.b); }
    if (prevRow >= 0) {
      for (let k = 0; k < 3; k++) { const a = prevRow + k, b = row + k; embIdx.push(a, b, a + 1, a + 1, b, b + 1); }
      // collider polygon for this slice
      const p0 = centre[i - 1], [ptx, ptz] = tangents[i - 1], pnx = -ptz, pnz = ptx, pb = topHalf + heightAt(p0[0]) * 1.6 - 0.4;
      const b2 = bottom - 0.4;
      colliders.push({ rail: true, id: 'rail' + i, h, pts: [[p0[0] + pnx * pb, p0[1] + pnz * pb], [x + nx * b2, z + nz * b2], [x - nx * b2, z - nz * b2], [p0[0] - pnx * pb, p0[1] - pnz * pb]] });
    }
    prevRow = row;
  }
  const embGeo = new THREE.BufferGeometry();
  embGeo.setAttribute('position', new THREE.Float32BufferAttribute(embPos, 3));
  embGeo.setAttribute('color', new THREE.Float32BufferAttribute(embCol, 3));
  embGeo.setIndex(embIdx);
  embGeo.computeVertexNormals();
  // make sure faces point up (winding depends on direction of travel)
  { const n = embGeo.attributes.normal; let up = 0; for (let i = 0; i < n.count; i++) up += n.getY(i); if (up < 0) { embGeo.setIndex(embIdx.map((v, i) => embIdx[i - (i % 3) + [0, 2, 1][i % 3]])); embGeo.computeVertexNormals(); } }
  const embMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 });
  embMat.onBeforeCompile = (sh) => {
    // gravel speckle on top, scrubby grass on the slopes
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWp;\nfloat hh(vec2 p){return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);}')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat sp = hh(floor(vWp.xz * 6.0));\nfloat gr = hh(floor(vWp.xz * 1.3));\ndiffuseColor.rgb *= 0.82 + 0.3 * sp;\ndiffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 1.15, 0.7), step(0.6, gr) * step(vWp.y, 2.9));');
  };
  const emb = new THREE.Mesh(embGeo, embMat);
  emb.receiveShadow = true; emb.castShadow = true;
  scene.add(emb);
  // compound walls on both sides of the corridor (students cross underneath, never over the tracks)
  {
    const wallGeos = [], OFF = 9.5, WH = 2.4;
    for (const side of [-1, 1]) {
      let run = [];
      const flush = () => {
        for (let k = 1; k < run.length; k++) {
          const [ax, az] = run[k - 1], [bx, bz] = run[k];
          const len = Math.hypot(bx - ax, bz - az); if (len < 0.1) continue;
          const ang = Math.atan2(bx - ax, bz - az);
          const g = new THREE.BoxGeometry(0.28, WH, len + 0.05); g.rotateY(ang); g.translate((ax + bx) / 2, WH / 2, (az + bz) / 2); wallGeos.push(g);
          const cap = new THREE.BoxGeometry(0.42, 0.12, len + 0.05); cap.rotateY(ang); cap.translate((ax + bx) / 2, WH + 0.06, (az + bz) / 2); wallGeos.push(cap);
          const nx = (bz - az) / len * 0.3, nz = -(bx - ax) / len * 0.3;
          const c = { rail: true, id: 'rwall', h: WH, pts: [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]] };
          const bb = bbox(c.pts); world.buildingGrid.insertBox(c, bb.x0, bb.z0, bb.x1, bb.z1);
        }
        run = [];
      };
      for (let i = 0; i < centre.length; i += 2) {
        const [x, z] = centre[i], [tx, tz] = tangents[i];
        if (inGap(sAt[i], 8)) { flush(); continue; }
        run.push([x - tz * side * OFF, z + tx * side * OFF]);
      }
      flush();
    }
    const wm = new THREE.Mesh(mergeGeometries(wallGeos), new THREE.MeshStandardMaterial({ color: '#d8ccb2', roughness: 0.95 }));
    wm.castShadow = true; wm.receiveShadow = true; scene.add(wm);
  }

  // ---------- per-track: ballast, sleepers, rails
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const sleepers = [], railGeos = [], ballast = [];
  const trackHeight = (x) => heightAt(x);
  for (const tr of [tA, tB]) {
    let L = 0;
    for (let i = 1; i < tr.length; i++) {
      const [ax, az] = tr[i - 1], [bx, bz] = tr[i];
      const len = Math.hypot(bx - ax, bz - az); if (len < 0.01) continue;
      const ang = Math.atan2(bx - ax, bz - az);
      const mx = (ax + bx) / 2, mz = (az + bz) / 2, h = trackHeight(mx);
      // ballast shoulder
      const bg = new THREE.BoxGeometry(3.4, 0.35, len + 0.05); bg.rotateY(ang); bg.translate(mx, h + 0.12, mz); ballast.push(bg);
      for (const side of [-1, 1]) {
        const g = new THREE.BoxGeometry(0.075, 0.16, len + 0.02); g.translate(side * GAUGE / 2, 0, 0); g.rotateY(ang); g.translate(mx, h + 0.48, mz); railGeos.push(g);
      }
      for (let d = (L % 0.65); d < len; d += 0.65) {
        const t = d / len, x = ax + (bx - ax) * t, z = az + (bz - az) * t;
        sleepers.push([x, trackHeight(x) + 0.33, z, ang]);
      }
      L += len;
    }
  }
  const ballastTex = (() => {
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
    x.fillStyle = '#7a746b'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 1600; i++) { const v = 70 + R() * 90; x.fillStyle = `rgb(${v},${v - 4},${v - 10})`; x.fillRect(R() * 128, R() * 128, 2 + R() * 3, 2 + R() * 3); }
    const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(2, 12); return t;
  })();
  const ballastMesh = new THREE.Mesh(mergeGeometries(ballast), new THREE.MeshStandardMaterial({ map: ballastTex, roughness: 1 }));
  ballastMesh.receiveShadow = true; scene.add(ballastMesh);
  const railMesh = new THREE.Mesh(mergeGeometries(railGeos), new THREE.MeshStandardMaterial({ color: '#8b8d90', metalness: 0.8, roughness: 0.35 }));
  scene.add(railMesh);
  const slGeo = new THREE.BoxGeometry(2.75, 0.2, 0.26);
  const slMesh = new THREE.InstancedMesh(slGeo, new THREE.MeshStandardMaterial({ color: '#a9a49a', roughness: 0.9 }), sleepers.length);
  sleepers.forEach(([x, y, z, a], i) => { M.compose(P.set(x, y, z), Q.setFromAxisAngle(Y, a), S.set(1, 1, 1)); slMesh.setMatrixAt(i, M); });
  slMesh.receiveShadow = true; scene.add(slMesh);

  // ---------- overhead electrification: masts with cantilevers, catenary and contact wires
  const mastGeos = [], wirePts = [];
  const mastEvery = 55;
  for (let i = 0; i < centre.length; i++) {
    if (Math.floor(sAt[i] / mastEvery) === Math.floor((sAt[i - 1] ?? -1) / mastEvery)) continue;
    if (inGap(sAt[i], 3)) continue;
    const [x, z] = centre[i], [tx, tz] = tangents[i], nx = -tz, nz = tx, h = heightAt(x);
    for (const side of [-1, 1]) {
      const bx = x + nx * side * 5.2, bz = z + nz * side * 5.2;
      const pole = new THREE.BoxGeometry(0.32, 8.4, 0.32); pole.translate(bx, h + 4.2, bz); mastGeos.push(pole);
      // orient arm across the track
      const armG = new THREE.BoxGeometry(0.12, 0.12, 5.4); armG.rotateY(Math.atan2(nx, nz)); armG.translate(bx - nx * side * 2.7, h + 7.4, bz - nz * side * 2.7); mastGeos.push(armG);
    }
  }
  for (const tr of [tA, tB]) {
    for (let i = 1; i < tr.length; i += 1) {
      const [ax, az] = tr[i - 1], [bx, bz] = tr[i];
      wirePts.push(ax, heightAt(ax) + 6.0, az, bx, heightAt(bx) + 6.0, bz); // contact wire
      wirePts.push(ax, heightAt(ax) + 7.3, az, bx, heightAt(bx) + 7.3, bz); // catenary
    }
  }
  const mastMesh = new THREE.Mesh(mergeGeometries(mastGeos), new THREE.MeshStandardMaterial({ color: '#8f9399', metalness: 0.4, roughness: 0.6 }));
  mastMesh.castShadow = true; scene.add(mastMesh);
  const wireGeo = new THREE.BufferGeometry(); wireGeo.setAttribute('position', new THREE.Float32BufferAttribute(wirePts, 3));
  scene.add(new THREE.LineSegments(wireGeo, new THREE.LineBasicMaterial({ color: '#2b2b2b', transparent: true, opacity: 0.75 })));

  // ---------- subway portals and the level crossing
  const portalGeos = [], signs = [];
  const concrete = new THREE.MeshStandardMaterial({ color: '#b9b2a4', roughness: 0.9 });
  for (const g of gaps) {
    const h = heightAt(g.x);
    const i = sAt.findIndex((s) => s >= g.s); if (i < 0) continue;
    const [tx, tz] = tangents[i], nx = -tz, nz = tx;
    const ang = Math.atan2(tx, tz);
    const len = g.s1 - g.s0 + 1.2, cx = g.x, cz = g.z;
    if (h > 1.5) {
      const bottom = topHalf + 1.2;
      // deck slab carrying the tracks over the opening
      const deck = new THREE.BoxGeometry(topHalf * 2 + 1, 0.9, len); deck.rotateY(ang + Math.PI / 2); deck.rotateY(-Math.PI / 2); deck.translate(cx, h - 0.45, cz); portalGeos.push(deck);
      // abutments closing the embankment either side of the opening
      for (const e of [-1, 1]) {
        const ab = new THREE.BoxGeometry(bottom * 2, h, 1.2); ab.rotateY(ang); ab.translate(cx + tx * e * (len / 2), h / 2, cz + tz * e * (len / 2)); portalGeos.push(ab);
      }
      // parapets on the deck
      for (const side of [-1, 1]) { const pp = new THREE.BoxGeometry(0.3, 1.1, len); pp.rotateY(ang); pp.translate(cx + nx * side * (topHalf + 0.3), h + 0.55, cz + nz * side * (topHalf + 0.3)); portalGeos.push(pp); }
      // name boards on both faces
      const nm = [...g.names].filter(Boolean)[0] || 'SUBWAY';
      for (const side of [-1, 1]) signs.push({ text: nm.toUpperCase(), x: cx + nx * side * (topHalf + 0.55), y: h - 0.45, z: cz + nz * side * (topHalf + 0.55), rot: Math.atan2(nx * side, nz * side) });
    }
  }
  if (portalGeos.length) {
    const portalMesh = new THREE.Mesh(mergeGeometries(portalGeos.map((g) => g.toNonIndexed())), concrete);
    portalMesh.castShadow = true; portalMesh.receiveShadow = true; scene.add(portalMesh);
  }
  for (const s of signs) {
    const t = textTex(s.text, { font: '800 72px "DM Sans", system-ui, sans-serif', color: '#ffffff', bg: '#1f4aa8', pad: 26, h: 110 });
    const w = Math.min(6, 0.75 * t.aspect);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / t.aspect), new THREE.MeshStandardMaterial({ map: t.tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: t.tex, emissiveIntensity: 0 }));
    m.position.set(s.x, s.y, s.z); m.rotation.y = s.rot; scene.add(m);
    (scene.userData.signMats ||= []).push(m.material);
  }
  // level crossing (west of campus, at grade): boom barriers and a "railway crossing" cross-buck
  const lcGeos = [], lcStripe = [];
  for (const g of atGradeGaps) {
    const i = sAt.findIndex((s) => s >= g.s); if (i < 0) continue;
    const [tx, tz] = tangents[i], nx = -tz, nz = tx;
    for (const side of [-1, 1]) {
      const px = g.x + nx * side * 8 + tx * side * 4, pz = g.z + nz * side * 8 + tz * side * 4;
      const post = new THREE.BoxGeometry(0.4, 1.2, 0.4); post.translate(px, 0.6, pz); lcGeos.push(post);
      const boom = new THREE.BoxGeometry(0.12, 0.12, 7); boom.rotateY(Math.atan2(tx, tz)); boom.translate(px - tx * side * 3.5, 1.1, pz - tz * side * 3.5); lcStripe.push(boom);
      world.addCircleCollider(px, pz, 0.4);
    }
  }
  if (lcGeos.length) {
    scene.add(new THREE.Mesh(mergeGeometries(lcGeos), new THREE.MeshStandardMaterial({ color: '#333' })));
    const st = document.createElement('canvas'); st.width = 64; st.height = 8; const sx = st.getContext('2d'); for (let i = 0; i < 8; i++) { sx.fillStyle = i % 2 ? '#fff' : '#d62828'; sx.fillRect(i * 8, 0, 8, 8); }
    const stT = new THREE.CanvasTexture(st); stT.colorSpace = THREE.SRGBColorSpace;
    scene.add(new THREE.Mesh(mergeGeometries(lcStripe), new THREE.MeshStandardMaterial({ map: stT })));
  }

  // ---------- paint the corridor on the ground map (minimap + far view)
  {
    const pc = world.painted, x = pc.canvas.getContext('2d');
    const line = (pts, w, col) => { x.beginPath(); pts.forEach((p, i) => { const [a, b] = pc.P(p); i ? x.lineTo(a, b) : x.moveTo(a, b); }); x.strokeStyle = col; x.lineWidth = w * pc.sx; x.lineCap = 'butt'; x.stroke(); };
    line(centre, 18, '#857d62');
    line(centre, 11, '#8c867c');
    for (const tr of [tA, tB]) { line(tr, 2.2, '#5d5a55'); }
    if (world.groundTex) world.groundTex.needsUpdate = true;
  }

  // ---------- trains
  const trackLine = (pts) => { const s = [0]; for (let i = 1; i < pts.length; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])); return { pts, s, L: s.at(-1) }; };
  const lines = [trackLine(resample(A.pts, 6)), trackLine(resample(B.pts, 6))];
  for (const ln of lines) { let best = 0, bd = Infinity; ln.pts.forEach(([x, z], i) => { const d = Math.hypot(x - 60, z - 20); if (d < bd) { bd = d; best = ln.s[i]; } }); ln.mid = best; }
  const posOn = (ln, d, out) => {
    d = Math.max(0, Math.min(ln.L - 0.01, d));
    let lo = 0, hi = ln.s.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ln.s[m] <= d) lo = m; else hi = m; }
    const t = (d - ln.s[lo]) / (ln.s[hi] - ln.s[lo] || 1);
    const a = ln.pts[lo], b = ln.pts[hi];
    out.x = a[0] + (b[0] - a[0]) * t; out.z = a[1] + (b[1] - a[1]) * t; out.ang = Math.atan2(b[0] - a[0], b[1] - a[1]);
    return out;
  };
  // coach livery: Indian Railways LHB red/grey and ICF blue
  const coachTex = (body, band, roof) => {
    const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d');
    x.fillStyle = body; x.fillRect(0, 0, 512, 64);
    x.fillStyle = band; x.fillRect(0, 40, 512, 8);
    x.fillStyle = roof; x.fillRect(0, 0, 512, 6);
    for (let i = 0; i < 16; i++) { x.fillStyle = '#1b2330'; x.fillRect(20 + i * 30, 16, 20, 16); x.fillStyle = 'rgba(255,255,255,.25)'; x.fillRect(20 + i * 30, 16, 20, 3); }
    x.fillStyle = '#2a2a2a'; x.fillRect(4, 10, 10, 40); x.fillRect(498, 10, 10, 40);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  };
  const coachGeo = new THREE.BoxGeometry(3.1, 3.9, 23.5); coachGeo.translate(0, 2.65, 0);
  // map the side texture along the coach (u along length on the long faces)
  { const uv = coachGeo.attributes.uv, p = coachGeo.attributes.position; for (let i = 0; i < uv.count; i++) { uv.setXY(i, (p.getZ(i) + 11.75) / 23.5, (p.getY(i) - 0.7) / 3.9); } }
  const bogie = new THREE.BoxGeometry(2.4, 0.7, 3.2);
  const under = mergeGeometries([bogie.clone().translate(0, 0.55, 8.2), bogie.clone().translate(0, 0.55, -8.2), new THREE.BoxGeometry(2.6, 0.5, 18).translate(0, 0.85, 0)]);
  const liveries = [coachTex('#9b2c2c', '#e6e1d6', '#3a3a3a'), coachTex('#2f4f8f', '#e3c35a', '#3a3a3a'), coachTex('#7a2230', '#d8d2c4', '#2e2e2e')];
  // only the windows glow at night
  const winMask = (() => { const c = document.createElement('canvas'); c.width = 512; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 512, 64); x.fillStyle = '#fff'; for (let i = 0; i < 16; i++) x.fillRect(20 + i * 30, 16, 20, 16); const t = new THREE.CanvasTexture(c); return t; })();
  const maxCars = 24;
  const trainsets = liveries.map((tex) => {
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, metalness: 0.15, emissive: '#ffd9a0', emissiveMap: winMask, emissiveIntensity: 0 });
    const im = new THREE.InstancedMesh(coachGeo, mat, maxCars); im.count = 0; im.castShadow = true; im.frustumCulled = false; scene.add(im);
    const um = new THREE.InstancedMesh(under, new THREE.MeshStandardMaterial({ color: '#202020', roughness: 0.8 }), maxCars); um.count = 0; um.frustumCulled = false; scene.add(um);
    return { im, um, mat };
  });
  // WAP-7 style electric loco: white/red with a sloped cab and a pantograph
  const loco = new THREE.Group();
  const locoBody = new THREE.Mesh(new THREE.BoxGeometry(3.15, 4.0, 20).translate(0, 2.7, 0), new THREE.MeshStandardMaterial({ color: '#f1efe9', roughness: 0.5 }));
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.2, 0.8, 20.05).translate(0, 2.2, 0), new THREE.MeshStandardMaterial({ color: '#c62828' }));
  const nose = new THREE.Mesh(new THREE.BoxGeometry(3.1, 1.6, 1.2).translate(0, 3.9, 10.4), new THREE.MeshStandardMaterial({ color: '#1c2633', roughness: 0.2, metalness: 0.3 }));
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 8).translate(0, 4.3, 10.9), new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#fff1b8', emissiveIntensity: 0.5 }));
  const panto = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.2, 0.1).translate(0, 5.3, 6), new THREE.MeshStandardMaterial({ color: '#333' }));
  const locoUnder = new THREE.Mesh(under, new THREE.MeshStandardMaterial({ color: '#202020' }));
  for (const m of [locoBody, stripe, nose, head, panto, locoUnder]) { m.castShadow = true; loco.add(m); }
  const headLight = head.material;
  const locos = [loco, loco.clone()];
  for (const l of locos) { l.visible = false; scene.add(l); }

  const trains = [];
  let nextIn = 6 + R() * 6, dirFlip = R() < 0.5;
  const spawn = () => {
    const line = dirFlip ? 1 : 0; dirFlip = !dirFlip;
    const ln = lines[line];
    const forward = line === 0; // the two tracks carry opposite directions
    const cars = 14 + Math.floor(R() * 9);
    const set = trainsets[Math.floor(R() * trainsets.length)];
    if (trains.some((t) => t.set === set) || trains.length >= 2) return;
    const lo = locos.find((l) => !l.userData.busy); if (!lo) return;
    lo.userData.busy = true;
    const len = 20 + cars * 24.5;
    // enter ~1.2 km before the campus and leave ~1.4 km after it, so a train is never long out of sight
    const mid = ln.mid;
    trains.push({ ln, forward, cars, set, loco: lo, d: forward ? mid - 750 : mid + 750, end: forward ? mid + 1400 + len : mid - 1400 - len, v: 17 + R() * 9, len, honked: false });
  };
  const tmp = { x: 0, z: 0, ang: 0 };
  // horn + rumble (own little audio graph; starts after the first user gesture)
  let ac = null, rumble = null;
  const startAudio = () => {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC();
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), d = buf.getChannelData(0); let l = 0;
    for (let i = 0; i < d.length; i++) { l = (l + 0.03 * (Math.random() * 2 - 1)) / 1.03; d[i] = l * 4; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 180;
    rumble = ac.createGain(); rumble.gain.value = 0;
    src.connect(lp).connect(rumble).connect(ac.destination); src.start();
  };
  addEventListener('pointerdown', startAudio, { once: true });
  addEventListener('keydown', startAudio, { once: true });
  const muted = () => { try { return localStorage.getItem('vit.mute') === '1'; } catch { return false; } };
  const horn = (vol) => {
    if (!ac || muted() || vol < 0.02) return;
    const t = ac.currentTime;
    for (const f of [311, 370, 466]) {
      const o = ac.createOscillator(), g = ac.createGain(), lp = ac.createBiquadFilter();
      o.type = 'sawtooth'; o.frequency.value = f; lp.type = 'lowpass'; lp.frequency.value = 1400;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05 * vol, t + 0.08);
      g.gain.setValueAtTime(0.05 * vol, t + 1.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.7);
      o.connect(lp).connect(g).connect(ac.destination); o.start(t); o.stop(t + 1.8);
    }
  };

  const api = {
    trains,
    nearestTrainDist(x, z) {
      let best = Infinity;
      for (const tr of trains) for (let k = 0; k <= tr.cars; k += 3) { posOn(tr.ln, tr.forward ? tr.d - k * 24.5 : tr.d + k * 24.5, tmp); best = Math.min(best, Math.hypot(tmp.x - x, tmp.z - z)); }
      return best;
    },
    heightAt,
    spawnNow() { nextIn = 0; },
    gaps: gaps.map((g) => ({ x: g.x, z: g.z, names: [...g.names], subway: g.subway })),
  };
  window.__vit = Object.assign(window.__vit || {}, { railway: api });

  // trains on the minimap
  const hookMinimap = (u) => {
    const prev = u.minimapExtra;
    u.minimapExtra = (x, p, scale) => {
      prev?.(x, p, scale);
      x.fillStyle = '#c62828';
      for (const tr of trains) { posOn(tr.ln, tr.d, tmp); x.beginPath(); x.arc((tmp.x - p.x) * scale, (tmp.z - p.z) * scale, 3.5, 0, 7); x.fill(); }
    };
  };

  if (ui) hookMinimap(ui);

  return {
    update(dt, f) {
      nextIn -= dt;
      if (nextIn < 0) { spawn(); nextIn = 55 + R() * 65; }
      const counts = trainsets.map(() => 0);
      const px = f.player?.pos.x ?? 0, pz = f.player?.pos.z ?? 0;
      let closest = Infinity;
      for (let i = trains.length - 1; i >= 0; i--) {
        const tr = trains[i];
        tr.d += (tr.forward ? 1 : -1) * tr.v * dt;
        const done = tr.forward ? tr.d > tr.end : tr.d < tr.end;
        if (done) { tr.loco.visible = false; tr.loco.userData.busy = false; trains.splice(i, 1); continue; }
        // loco
        posOn(tr.ln, tr.d, tmp);
        tr.loco.visible = tr.d > 0 && tr.d < tr.ln.L; // off the mapped line: out of sight anyway
        const lh = heightAt(tmp.x);
        tr.loco.position.set(tmp.x, lh + 0.4, tmp.z);
        tr.loco.rotation.y = tmp.ang + (tr.forward ? 0 : Math.PI);
        const dist = Math.hypot(tmp.x - px, tmp.z - pz);
        closest = Math.min(closest, dist);
        if (!tr.honked && dist < 420) { tr.honked = true; horn(Math.max(0.15, 1 - dist / 450)); }
        // coaches
        const set = tr.set;
        for (let k = 0; k < tr.cars; k++) {
          const off = 10 + 1 + 11.75 + k * 24.5;
          const dd = tr.forward ? tr.d - off : tr.d + off;
          if (dd < 0 || dd > tr.ln.L) continue;
          posOn(tr.ln, dd, tmp);
          const idx = counts[trainsets.indexOf(set)]++;
          if (idx >= maxCars) break;
          M.compose(P.set(tmp.x, heightAt(tmp.x) + 0.4, tmp.z), Q.setFromAxisAngle(Y, tmp.ang), S.set(1, 1, 1));
          set.im.setMatrixAt(idx, M); set.um.setMatrixAt(idx, M);
          closest = Math.min(closest, Math.hypot(tmp.x - px, tmp.z - pz));
        }
      }
      trainsets.forEach((s, i) => { s.im.count = s.um.count = Math.min(maxCars, counts[i]); s.im.instanceMatrix.needsUpdate = s.um.instanceMatrix.needsUpdate = true; s.mat.emissiveIntensity = f.night * 1.4; });
      headLight.emissiveIntensity = 0.5 + f.night * 2;
      if (rumble) rumble.gain.value += ((muted() ? 0 : Math.max(0, 0.6 * (1 - closest / 260))) - rumble.gain.value) * Math.min(1, dt * 3);
      if (ac && document.hidden && ac.state === 'running') ac.suspend(); else if (ac && !document.hidden && ac.state === 'suspended') ac.resume();
    },
  };
}
