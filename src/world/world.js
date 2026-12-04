// Assembles the campus and answers spatial questions (collisions, camera occlusion, "where am I").
import * as THREE from 'three';
import { Grid, bbox, pointInPoly, closestOnSeg, distToPolyline } from './geo.js';
import { buildGround, groundExtent } from './ground.js';
import { buildBuildings } from './buildings.js';
import { buildVegetation } from './vegetation.js';
import { AREA_NOTES, PLACES, EXTRA_PLACES, AREA_NAMES } from '../data/places.js';

export class World {
  constructor(data, scene, opts = {}) {
    this.data = data; this.scene = scene;
    this.ext = groundExtent(data);
    this.roadGrid = new Grid(40);
    for (const rd of [...data.roads, ...data.context.roads]) { const b = bbox(rd.pts); this.roadGrid.insertBox(rd, b.x0 - rd.w, b.z0 - rd.w, b.x1 + rd.w, b.z1 + rd.w); }
    const g = buildGround(data, scene, this.ext);
    this.painted = g.painted; this.waterMats = g.waterMats; this.groundTex = g.groundTex; this.groundMat = g.groundMat; this.kerbMat = g.kerbMat; this.roadMats = g.roadMats;
    const b = buildBuildings(data, scene, this.roadGrid);
    this.buildingGrid = b.colliders; this.facadeMats = b.facadeMats; this.named = b.named;
    this.waterGrid = new Grid(40);
    this.waters = data.areas.filter((a) => a.kind === 'water' || a.kind === 'pool');
    for (const a of this.waters) { const bb = bbox(a.pts); this.waterGrid.insertBox(a, bb.x0, bb.z0, bb.x1, bb.z1); }
    this.extraColliders = new Grid(20); // props register circles here: {x,z,r}
    const v = buildVegetation(data, scene, { roadGrid: this.roadGrid, buildingGrid: this.buildingGrid, quality: opts.quality ?? 1 });
    this.treeGrid = v.treeGrid; this.treeCount = v.count;
    this.places = this.collectPlaces();
  }

  addCircleCollider(x, z, r) { this.extraColliders.insertBox({ x, z, r }, x - r, z - r, x + r, z + r); }

  // y: the mover's ground height — underground (in a subway) only subway walls apply
  collide(x, z, r, y = 0) {
    const under = y < -1.5;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const b of this.buildingGrid.query(x, z, r + 1)) {
        if (under && !b.subwayWall) continue;
        const res = pushOut(x, z, r, b.pts);
        if (res) { x = res[0]; z = res[1]; moved = true; }
      }
      for (const a of this.waterGrid.query(x, z, r + 1)) {
        const res = pushOut(x, z, r, a.pts);
        if (res) { x = res[0]; z = res[1]; moved = true; }
      }
      if (under) { if (!moved) break; continue; }
      for (const c of this.extraColliders.query(x, z, r + 1)) {
        const dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
        if (d < m && d > 1e-6) { x = c.x + (dx / d) * m; z = c.z + (dz / d) * m; moved = true; }
      }
      for (const t of this.treeGrid.query(x, z, 2)) {
        const dx = x - t[0], dz = z - t[1], d = Math.hypot(dx, dz), m = 0.45 * t[2] + r;
        if (d < m && d > 1e-6) { x = t[0] + (dx / d) * m; z = t[1] + (dz / d) * m; moved = true; }
      }
      if (!moved) break;
    }
    return [x, z];
  }

  rayBlock(o, dx, dy, dz, maxD) {
    for (let t = 1; t < maxD; t += 0.5) {
      const x = o.x + dx * t, y = o.y + dy * t, z = o.z + dz * t;
      for (const b of this.buildingGrid.query(x, z, 0)) if (y < (b.h || 3) + 1 && pointInPoly(x, z, b.pts)) return Math.max(1.2, t - 0.6);
    }
    return maxD;
  }

  collectPlaces() {
    const out = [];
    for (const b of this.named) {
      const m = b.meta || {};
      out.push({ id: b.id, name: b.display, short: m.short, cat: m.cat || (b.kind === 'dormitory' ? 'hostel' : 'other'), desc: m.desc || '', x: b.c[0], z: b.c[1], b, alt: m.alt || b.alt });
    }
    for (const a of this.data.areas) if (a.name && !a.outside) out.push({ id: 'a' + a.name, name: AREA_NAMES[a.name] || a.name, cat: a.kind === 'pitch' || a.kind === 'track' || a.kind === 'pool' ? 'sports' : 'landmark', desc: AREA_NOTES[a.name] || '', x: a.c[0], z: a.c[1], area: a });
    for (const p of this.data.pois) if (p.name && !/^(VIT|security point)/i.test(p.name)) out.push({ id: 'p' + p.name + p.x, name: p.name, cat: ['fast_food', 'restaurant', 'cafe', 'ice_cream', 'pastry', 'vending_machine'].includes(p.kind) ? 'food' : p.kind === 'fountain' || p.kind === 'artwork' ? 'landmark' : 'services', desc: AREA_NOTES[p.name] || '', x: p.x, z: p.z, poi: p });
    // de-duplicate same names close together
    for (const e of EXTRA_PLACES) out.push({ id: e.id, name: e.name, short: e.short, alt: e.alt, cat: e.cat, desc: e.desc, x: e.x, z: e.z, extra: e, outside: !!e.outside });
    const seen = [];
    return out.filter((p) => { if (seen.some((s) => s.name === p.name && Math.hypot(s.x - p.x, s.z - p.z) < 60)) return false; seen.push(p); return true; });
  }

  whereAmI(x, z) {
    for (const b of this.buildingGrid.query(x, z, 30)) {
      if (!b.display) continue;
      let d = Infinity; for (let i = 0; i < b.pts.length; i++) d = Math.min(d, distToPolyline(x, z, [b.pts[i], b.pts[(i + 1) % b.pts.length]]));
      if (d < 18) return b.display;
    }
    // open structures (Foodys' shed) and named points (fountains, statues, food counters) beat road names
    let near = null, nd = 22;
    for (const p of this.places || []) {
      if (p.area || (p.b && !p.b.meta?.canopy)) continue;
      if (!(p.b || ['landmark', 'food', 'sports'].includes(p.cat))) continue;
      const d = Math.hypot(p.x - x, p.z - z) - (p.b ? 12 : 0);
      if (d < nd) { nd = d; near = p.name; }
    }
    if (near) return near;
    for (const a of this.data.areas) if (a.name && !a.outside && pointInPoly(x, z, a.pts)) return AREA_NAMES[a.name] || a.name;
    let best = null, bd = 30;
    for (const rd of this.roadGrid.query(x, z, 30)) if (rd.name) { const d = distToPolyline(x, z, rd.pts); if (d < bd) { bd = d; best = rd.name; } }
    if (best) return best;
    return this.data.boundary.some((B) => pointInPoly(x, z, B)) ? 'VIT Vellore' : 'Katpadi, Vellore';
  }
}

function pushOut(x, z, r, pts) {
  let best = null, bd = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length];
    const c = closestOnSeg(x, z, a[0], a[1], b[0], b[1]);
    if (c[3] < bd) { bd = c[3]; best = c; }
  }
  const inside = pointInPoly(x, z, pts);
  const d = Math.sqrt(bd);
  if (!inside && d >= r) return null;
  let nx = x - best[0], nz = z - best[1];
  const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
  if (inside) { nx = -nx; nz = -nz; }
  return [best[0] + nx * r, best[1] + nz * r];
}
