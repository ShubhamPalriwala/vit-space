// Ground: one big painted canvas for the land (also reused as the minimap), plus crisp meshes for roads,
// kerbs, courts, the running track and water.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { roadTex, kerbTex, grassDetail, courtTex, waterNormal } from './textures.js';
import { bbox, minRect, rng, pointInPoly } from './geo.js';

export const AREA_COL = {
  grass: '#6d9640', wood: '#4c7531', scrub: '#88954f', farm: '#a99d5e', ground: '#b4a478', construction: '#9e8d73',
  parking: '#8f8b84', plant: '#8c8f86', town: '#b5a585', pitch: '#5d8f45', track: '#b4553d', water: '#3f6f6a', pool: '#4fc3d9',
};

export function groundExtent(data) {
  const all = data.boundary.flat();
  const b = bbox(all);
  const m = 420;
  return { x0: b.x0 - m, z0: b.z0 - m, x1: b.x1 + m, z1: b.z1 + m };
}

// Paint the whole map. Returns the canvas and a world→pixel function.
export function paintGround(data, ext, px = 2048) {
  const W = px, H = Math.round((px * (ext.z1 - ext.z0)) / (ext.x1 - ext.x0));
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const x = c.getContext('2d');
  const sx = W / (ext.x1 - ext.x0), sz = H / (ext.z1 - ext.z0);
  const P = (p) => [(p[0] - ext.x0) * sx, (p[1] - ext.z0) * sz];
  const poly = (pts) => { x.beginPath(); pts.forEach((p, i) => { const [a, b] = P(p); i ? x.lineTo(a, b) : x.moveTo(a, b); }); x.closePath(); };
  const line = (pts) => { x.beginPath(); pts.forEach((p, i) => { const [a, b] = P(p); i ? x.lineTo(a, b) : x.moveTo(a, b); }); };
  const r = rng(21);
  // Vellore's red-brown earth outside
  x.fillStyle = '#b39a74'; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 1800; i++) {
    x.fillStyle = r() < 0.5 ? `rgba(120,140,70,${r() * 0.25})` : `rgba(150,110,70,${r() * 0.2})`;
    x.beginPath(); x.arc(r() * W, r() * H, 2 + r() * 14, 0, 7); x.fill();
  }
  for (const a of data.areas.filter((a) => a.outside)) { poly(a.pts); x.fillStyle = AREA_COL[a.kind] || '#aa9'; x.globalAlpha = 0.8; x.fill(); x.globalAlpha = 1; }
  // campus: dry grass and earth
  for (const B of data.boundary) { poly(B); x.fillStyle = '#8f9a5a'; x.fill(); }
  x.save();
  x.beginPath();
  for (const B of data.boundary) B.forEach((p, i) => { const [a, b] = P(p); i ? x.lineTo(a, b) : x.moveTo(a, b); });
  x.clip();
  for (let i = 0; i < 2600; i++) {
    x.fillStyle = r() < 0.6 ? `rgba(95,130,55,${r() * 0.35})` : `rgba(160,125,80,${r() * 0.3})`;
    x.beginPath(); x.arc(r() * W, r() * H, 2 + r() * 10, 0, 7); x.fill();
  }
  x.restore();
  const order = ['farm', 'construction', 'plant', 'parking', 'ground', 'scrub', 'wood', 'grass', 'pitch', 'track', 'water', 'pool'];
  for (const k of order) for (const a of data.areas) {
    if (a.kind !== k || a.outside) continue;
    poly(a.pts); x.fillStyle = AREA_COL[k]; x.fill();
    if (k === 'farm') { x.save(); x.clip(); x.strokeStyle = 'rgba(80,90,40,0.35)'; x.lineWidth = 1; for (let i = -H; i < W; i += 4) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i + H, H); x.stroke(); } x.restore(); }
    if (k === 'water') { x.strokeStyle = '#6b5a3f'; x.lineWidth = 3; x.stroke(); }
  }
  // roads (painted too, for the minimap and for far distances)
  const rcol = (t) => (['footway', 'pedestrian', 'steps', 'path'].includes(t) ? '#a8968a' : '#5b5b5d');
  for (const rd of data.context.roads) { line(rd.pts); x.strokeStyle = '#575553'; x.lineWidth = Math.max(1, rd.w * sx); x.lineCap = 'round'; x.stroke(); }
  for (const rd of data.roads) { line(rd.pts); x.strokeStyle = rcol(rd.type); x.lineWidth = Math.max(1, rd.w * sx); x.lineCap = 'round'; x.lineJoin = 'round'; x.stroke(); }
  // contact shadows (fake AO) around buildings
  x.save();
  x.shadowColor = 'rgba(30,25,15,0.55)'; x.shadowBlur = 6;
  for (const b of [...data.buildings, ...data.context.buildings]) { poly(b.pts); x.fillStyle = '#6d6455'; x.fill(); }
  x.restore();
  return { canvas: c, P, sx, sz, W, H };
}

function groundMaterial(map) {
  const detail = grassDetail();
  const m = new THREE.MeshStandardMaterial({ map, roughness: 0.97, metalness: 0 });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.detail = { value: detail };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvWP = (modelMatrix * vec4(transformed,1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWP;\nuniform sampler2D detail;')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float d1 = texture2D(detail, vWP.xz * 0.35).r;
        float d2 = texture2D(detail, vWP.xz * 0.043).r;
        float d3 = texture2D(detail, vWP.xz * 0.0061 + 0.37).r;
        float d4 = texture2D(detail, vWP.xz * 0.0017 + 0.71).r;
        diffuseColor.rgb *= 0.55 + 0.9 * mix(d1, d2, 0.45);
        // large soft patches: sun-bleached and lush areas, so open ground never reads as a flat fill
        float patchy = smoothstep(0.35, 0.65, d3 * 0.6 + d4 * 0.6 - 0.1);
        diffuseColor.rgb *= mix(vec3(1.08, 1.03, 0.92), vec3(0.86, 0.95, 0.82), patchy);`);
  };
  return m;
}

// Ribbon along a polyline. u = metres / uLen along, v = 0..1 across.
export function ribbon(pts, w, y, uLen = 12, off = 0) {
  const n = pts.length;
  if (n < 2) return null;
  const pos = [], uv = [], idx = [];
  let L = 0;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    let nx = -dz, nz = dx;
    // miter scale
    let k = 1;
    if (i > 0 && i < n - 1) {
      const d1x = p[0] - a[0], d1z = p[1] - a[1], l1 = Math.hypot(d1x, d1z) || 1;
      const cos = (-d1z / l1) * nx + (d1x / l1) * nz;
      k = Math.min(2.2, 1 / Math.max(0.35, cos));
    }
    if (i > 0) L += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const h = (w / 2) * k;
    pos.push(p[0] + nx * (h + off), y, p[1] + nz * (h + off), p[0] - nx * (h - off), y, p[1] - nz * (h - off));
    uv.push(L / uLen, 1, L / uLen, 0);
    if (i < n - 1) { const j = i * 2; idx.push(j, j + 2, j + 1, j + 1, j + 2, j + 3); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// A flat polygon mesh with its own painted canvas, oriented along the polygon's best-fit rectangle.
export function paintedArea(pts, y, pxPerM, paint) {
  const R = minRect(pts);
  const W = Math.max(8, Math.min(2048, Math.ceil(R.w * pxPerM))), H = Math.max(8, Math.min(2048, Math.ceil(R.h * pxPerM)));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const ca = Math.cos(-R.ang), sa = Math.sin(-R.ang);
  const toUV = (x, z) => {
    const dx = x - R.cx, dz = z - R.cz;
    const u = dx * ca - dz * sa, v = dx * sa + dz * ca;
    return [u / R.w + 0.5, v / R.h + 0.5];
  };
  paint(ctx, W, H, (p) => { const [u, v] = toUV(p[0], p[1]); return [u * W, v * H]; }, R);
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], -p[1])));
  const g = new THREE.ShapeGeometry(shape);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, uv = [];
  for (let i = 0; i < pos.count; i++) { pos.setY(i, y); const [u, v] = toUV(pos.getX(i), pos.getZ(i)); uv.push(u, 1 - v); }
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return { geo: g, tex: t, rect: R };
}

export function buildGround(data, scene, ext) {
  let kerbMat = null;
  const painted = paintGround(data, ext, 4096);
  const gtex = new THREE.CanvasTexture(painted.canvas);
  gtex.colorSpace = THREE.SRGBColorSpace; gtex.anisotropy = 8;
  const gw = ext.x1 - ext.x0, gh = ext.z1 - ext.z0;
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(gw, gh), groundMaterial(gtex));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set((ext.x0 + ext.x1) / 2, 0, (ext.z0 + ext.z1) / 2);
  ground.receiveShadow = true;
  scene.add(ground);
  // far skirt so the horizon isn't a cliff edge
  const skirt = new THREE.Mesh(new THREE.RingGeometry(Math.max(gw, gh) * 0.7, 9000, 48, 1), new THREE.MeshStandardMaterial({ color: '#9d8a68', roughness: 1 }));
  skirt.rotation.x = -Math.PI / 2; skirt.position.set(ground.position.x, -0.05, ground.position.z);
  scene.add(skirt);

  // ---- roads
  const buckets = { lined: [], plain: [], paver: [], outside: [] };
  const nodeCount = new Map();
  const nk = (p) => p[0].toFixed(1) + ',' + p[1].toFixed(1);
  for (const rd of data.roads) for (const p of [rd.pts[0], rd.pts.at(-1)]) nodeCount.set(nk(p), (nodeCount.get(nk(p)) || 0) + 1);
  for (const rd of data.roads) for (const p of rd.pts.slice(1, -1)) if (nodeCount.has(nk(p))) nodeCount.set(nk(p), nodeCount.get(nk(p)) + 2);
  const kerbGeos = [];
  for (const rd of data.roads) {
    const foot = ['footway', 'pedestrian', 'steps', 'path', 'track'].includes(rd.type);
    const kind = foot ? 'paver' : rd.w >= 7 ? 'lined' : 'plain';
    const y = kind === 'paver' ? 0.07 : kind === 'lined' ? 0.06 : 0.05;
    const g = ribbon(rd.pts, rd.w, y, kind === 'paver' ? 4 : 12);
    if (g) buckets[kind].push(g);
    if (!foot) {
      // kerbs, broken around junctions
      const junction = rd.pts.map((p) => (nodeCount.get(nk(p)) || 0) > 1);
      let run = [];
      const flush = () => { if (run.length > 1) for (const side of [-1, 1]) { const k = kerbRibbon(run, rd.w / 2 + 0.12, side); if (k) kerbGeos.push(k); } run = []; };
      for (let i = 0; i < rd.pts.length; i++) {
        const p = rd.pts[i];
        if (junction[i]) {
          // trim back from the junction
          if (run.length) { const q = run.at(-1); const d = Math.hypot(p[0] - q[0], p[1] - q[1]); const cut = rd.w * 0.9 + 3; if (d > cut) run.push([p[0] + ((q[0] - p[0]) * cut) / d, p[1] + ((q[1] - p[1]) * cut) / d]); }
          flush();
          const nx = rd.pts[i + 1];
          if (nx) { const d = Math.hypot(nx[0] - p[0], nx[1] - p[1]); const cut = rd.w * 0.9 + 3; if (d > cut) run.push([p[0] + ((nx[0] - p[0]) * cut) / d, p[1] + ((nx[1] - p[1]) * cut) / d]); }
        } else run.push(p);
      }
      flush();
    }
  }
  for (const rd of data.context.roads) { const g = ribbon(rd.pts, rd.w, 0.04, 12); if (g) buckets.outside.push(g); }
  const roadMats = {};
  for (const [k, geos] of Object.entries(buckets)) {
    if (!geos.length) continue;
    const t = roadTex(k === 'outside' ? 'outside' : k);
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: k === 'paver' ? 0.9 : 0.85, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    roadMats[k] = m;
    const mesh = new THREE.Mesh(mergeGeometries(geos), m);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  if (kerbGeos.length) {
    kerbMat = new THREE.MeshStandardMaterial({ map: kerbTex(), roughness: 0.8, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(mergeGeometries(kerbGeos), kerbMat);
    mesh.receiveShadow = true; mesh.castShadow = false;
    scene.add(mesh);
  }
  // speed breakers: painted yellow/black humps every so often on campus roads (there are a lot of them)
  {
    const humps = [];
    const R = rng(404);
    for (const rd of data.roads) {
      if (['footway', 'pedestrian', 'steps', 'path', 'track'].includes(rd.type) || rd.tunnel) continue;
      let acc = 25 + R() * 40;
      for (let i = 1; i < rd.pts.length; i++) {
        const a = rd.pts[i - 1], b = rd.pts[i];
        const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        while (acc < L) {
          const t = acc / L, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
          humps.push([x, z, Math.atan2(b[0] - a[0], b[1] - a[1]), rd.w]);
          acc += 70 + R() * 60;
        }
        acc -= L;
      }
    }
    const g = new THREE.CylinderGeometry(0.5, 0.5, 1, 12, 1, true);
    g.rotateZ(Math.PI / 2); g.rotateY(Math.PI / 2); g.scale(1, 0.2, 1);
    // stripes along the hump's length (cylinder v runs along its axis)
    const hc = document.createElement('canvas'); hc.width = 8; hc.height = 64;
    const hx = hc.getContext('2d'); for (let i = 0; i < 8; i++) { hx.fillStyle = i % 2 ? '#e8c21c' : '#141414'; hx.fillRect(0, i * 8, 8, 8); }
    const ht = new THREE.CanvasTexture(hc); ht.colorSpace = THREE.SRGBColorSpace; ht.wrapT = THREE.RepeatWrapping;
    const hm = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ map: ht, roughness: 0.8 }), humps.length || 1);
    ht.repeat.set(1, 1);
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), S = new THREE.Vector3(), P = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    humps.forEach(([x, z, ang, w], i) => { M.compose(P.set(x, 0.04, z), Q.setFromAxisAngle(Y, ang + Math.PI / 2), S.set(1, 1, w * 0.96)); hm.setMatrixAt(i, M); });
    hm.count = humps.length; hm.receiveShadow = true;
    scene.add(hm);
    data.speedBreakers = humps;
  }

  // ---- courts, track, pools, water
  const waters = [];
  for (const a of data.areas) {
    if (a.kind === 'pitch') {
      const sport = a.sport || (/basket/i.test(a.name) ? 'basketball' : /tennis/i.test(a.name) ? 'tennis' : /volley/i.test(a.name) ? 'volleyball' : 'soccer');
      const { geo, tex } = paintedArea(a.pts, 0.09, 10, (ctx, W, H, P, R) => {
        const ct = courtTex(sport, R.w, R.h);
        ctx.drawImage(ct.image, 0, 0, W, H);
      });
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      m.receiveShadow = true; scene.add(m);
      a.sportGuess = sport;
    } else if (a.kind === 'track') {
      const { geo, tex } = paintedArea(a.pts, 0.09, 6, (ctx, W, H, P, R) => {
        ctx.fillStyle = '#b4553d'; ctx.fillRect(0, 0, W, H);
        const r = rng(2);
        for (let i = 0; i < 6000; i++) { ctx.fillStyle = `rgba(0,0,0,${r() * 0.08})`; ctx.fillRect(r() * W, r() * H, 2, 2); }
        const lane = 1.22 * (W / R.w);
        // lanes follow the stadium shape: a rounded rectangle inset from the outer edge
        const rr = (inset) => {
          const x0 = inset, y0 = inset, w = W - inset * 2, h = H - inset * 2, rad = h / 2;
          ctx.beginPath(); ctx.moveTo(x0 + rad, y0); ctx.lineTo(x0 + w - rad, y0); ctx.arc(x0 + w - rad, y0 + rad, rad, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x0 + rad, y0 + h); ctx.arc(x0 + rad, y0 + rad, rad, Math.PI / 2, Math.PI * 1.5); ctx.closePath();
        };
        ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
        for (let i = 1; i <= 9; i++) { rr(lane * (i - 0.5)); ctx.stroke(); }
        rr(lane * 8.7); ctx.fillStyle = '#4f8f3a'; ctx.fill();
        // football markings in the infield
        ctx.save(); rr(lane * 8.7); ctx.clip();
        const ix0 = lane * 8.7 + H * 0.28, ix1 = W - lane * 8.7 - H * 0.28, iy0 = lane * 9.5, iy1 = H - lane * 9.5;
        for (let s = 0; s < 12; s++) { ctx.fillStyle = s % 2 ? 'rgba(255,255,255,0.03)' : 'rgba(0,0,0,0.04)'; ctx.fillRect(ix0 + ((ix1 - ix0) * s) / 12, 0, (ix1 - ix0) / 12, H); }
        ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 2;
        ctx.strokeRect(ix0, iy0, ix1 - ix0, iy1 - iy0);
        ctx.beginPath(); ctx.moveTo((ix0 + ix1) / 2, iy0); ctx.lineTo((ix0 + ix1) / 2, iy1); ctx.stroke();
        ctx.beginPath(); ctx.arc((ix0 + ix1) / 2, H / 2, 9.15 * (W / R.w), 0, 7); ctx.stroke();
        const pb = 16.5 * (W / R.w), pw = 40 * (W / R.w);
        ctx.strokeRect(ix0, H / 2 - pw / 2, pb, pw); ctx.strokeRect(ix1 - pb, H / 2 - pw / 2, pb, pw);
        ctx.restore();
      });
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.9, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      m.receiveShadow = true; scene.add(m);
      data.track = a;
    } else if (a.kind === 'water' || a.kind === 'pool') {
      waters.push(a);
    }
  }
  const wn = waterNormal();
  const waterMats = [];
  for (const a of waters) {
    const pool = a.kind === 'pool';
    const shape = new THREE.Shape(a.pts.map((p) => new THREE.Vector2(p[0], -p[1])));
    const g = new THREE.ShapeGeometry(shape); g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, uv = [];
    for (let i = 0; i < pos.count; i++) uv.push(pos.getX(i) / (pool ? 6 : 18), pos.getZ(i) / (pool ? 6 : 18));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const t = wn.clone(); t.needsUpdate = true;
    const m = new THREE.MeshPhysicalMaterial({ color: pool ? '#3fc2dc' : '#2f5b57', roughness: 0.06, metalness: 0.1, normalMap: t, normalScale: new THREE.Vector2(0.35, 0.35), transparent: pool, opacity: 0.88, clearcoat: 1, clearcoatRoughness: 0.15, envMapIntensity: pool ? 0.6 : 0.9 });
    const mesh = new THREE.Mesh(g, m);
    mesh.position.y = pool ? 0.12 : 0.1;
    mesh.receiveShadow = true;
    scene.add(mesh);
    waterMats.push(m);
    if (pool) {
      // pool deck + lane ropes
      const R = minRect(a.pts);
      const lanes = Math.max(3, Math.floor(R.h / 2.5));
      for (let i = 1; i < lanes; i++) {
        const v = -R.h / 2 + (R.h * i) / lanes;
        const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, R.w * 0.96, 6), new THREE.MeshStandardMaterial({ color: i % 2 ? '#d93a3a' : '#f2f2f2' }));
        rope.rotation.z = Math.PI / 2; rope.rotation.y = -R.ang;
        rope.position.set(R.cx - Math.sin(R.ang) * v, 0.16, R.cz + Math.cos(R.ang) * v);
        scene.add(rope);
      }
    }
  }
  return { painted, waterMats, roadMats, groundTex: gtex, groundMat: ground.material, kerbMat };
}

function kerbRibbon(pts, off, side) {
  // vertical strip on one road edge; texture repeats every 1.2 m (one black + one yellow stone)
  const n = pts.length, pos = [], uv = [], idx = [];
  let L = 0;
  const H = 0.18;
  for (let i = 0; i < n; i++) {
    const p = pts[i];
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
    let dx = b[0] - a[0], dz = b[1] - a[1];
    const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const nx = -dz * side, nz = dx * side;
    if (i > 0) L += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
    const x = p[0] + nx * off, z = p[1] + nz * off;
    // bottom, top inner, top outer
    pos.push(x, 0.04, z, x, H, z, x + nx * 0.22, H, z + nz * 0.22);
    uv.push(L / 1.2, 0, L / 1.2, 0.6, L / 1.2, 1);
    if (i < n - 1) {
      const j = i * 3;
      if (side > 0) idx.push(j, j + 3, j + 1, j + 1, j + 3, j + 4, j + 1, j + 4, j + 2, j + 2, j + 4, j + 5);
      else idx.push(j, j + 1, j + 3, j + 1, j + 4, j + 3, j + 1, j + 2, j + 4, j + 2, j + 5, j + 4);
    }
  }
  if (n < 2) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export { pointInPoly };
