// Converts raw OpenStreetMap extracts (raw/*.osm.json) into a compact, metre-based campus file the game loads.
// x = east, z = south (three.js convention: north is -z). Origin sits near Technology Tower.
import fs from 'node:fs';

const LAT0 = 12.9719, LON0 = 79.1602;
const KX = 111320 * Math.cos((LAT0 * Math.PI) / 180), KZ = 110540;
const P = (p) => [Math.round((p.lon - LON0) * KX * 10) / 10, Math.round(-(p.lat - LAT0) * KZ * 10) / 10];

const campus = JSON.parse(fs.readFileSync('raw/vit-campus.osm.json', 'utf8')).elements;
const around = JSON.parse(fs.readFileSync('raw/around.osm.json', 'utf8')).elements;

const key = (p) => p.lat.toFixed(7) + ',' + p.lon.toFixed(7);
// Join member ways into closed rings (OSM multipolygons split rings across ways).
function joinRings(ways) {
  // Greedy nearest-endpoint join: tolerant of tiny gaps and of ways stored in either direction.
  const segs = ways.map((w) => w.slice());
  const d2 = (a, b) => (a.lat - b.lat) ** 2 + (a.lon - b.lon) ** 2;
  const rings = [];
  while (segs.length) {
    let ring = segs.shift();
    while (segs.length && key(ring[0]) !== key(ring[ring.length - 1])) {
      const end = ring[ring.length - 1];
      let best = -1, rev = false, bd = Infinity;
      segs.forEach((s, i) => {
        const a = d2(end, s[0]), b = d2(end, s[s.length - 1]);
        if (a < bd) { bd = a; best = i; rev = false; }
        if (b < bd) { bd = b; best = i; rev = true; }
      });
      // a gap wider than ~150 m means this ring is complete and the remaining ways form another one
      if (bd > 1.8e-6 && d2(end, ring[0]) < bd) break;
      let s = segs.splice(best, 1)[0];
      if (rev) s = s.slice().reverse();
      ring = ring.concat(key(s[0]) === key(end) ? s.slice(1) : s);
    }
    rings.push(ring);
  }
  return rings;
}
function ringsOf(e) {
  if (e.type === 'way') return { outer: [e.geometry], inner: [] };
  const m = e.members || [];
  const outer = joinRings(m.filter((x) => x.role === 'outer' && x.geometry).map((x) => x.geometry));
  const inner = joinRings(m.filter((x) => x.role === 'inner' && x.geometry).map((x) => x.geometry));
  return { outer, inner };
}
const conv = (ring) => {
  const pts = ring.map(P);
  if (pts.length > 2 && pts[0][0] === pts.at(-1)[0] && pts[0][1] === pts.at(-1)[1]) pts.pop();
  return pts;
};
const area = (pts) => {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
};
const centroid = (pts) => {
  let x = 0, z = 0;
  for (const p of pts) { x += p[0]; z += p[1]; }
  return [Math.round((x / pts.length) * 10) / 10, Math.round((z / pts.length) * 10) / 10];
};

const out = { origin: { lat: LAT0, lon: LON0 }, boundary: [], buildings: [], roads: [], areas: [], treeRows: [], trees: [], walls: [], pois: [], features: [], context: { roads: [], buildings: [] } };
// Typos in the OSM names that would otherwise show up on signs and place cards.
const NAME_FIX = { 'Tiruvallur Statue': 'Thiruvalluvar Statue', 'convinience store': 'Convenience Store', 'Automative Research Center': 'Automotive Research Centre', 'Kamdar opticians': 'Kamdar Opticians', 'Perl Research Park': 'Pearl Research Park' };
const nameOf = (t) => NAME_FIX[t.name] || t.name || '';
// Small street furniture the details layer draws: gates, emergency assembly points, hydrants, entrances, wells, telescope.
const featureKind = (t) => t.barrier === 'gate' ? 'gate' : t.emergency === 'assembly_point' ? 'assembly_point' : t.emergency === 'fire_hydrant' ? 'fire_hydrant' :
  t.entrance ? 'entrance' : t.man_made === 'water_well' ? 'water_well' : t.man_made === 'telescope' ? 'telescope' : null;
const seen = new Set();

// ---- campus boundary
const rel = campus.find((e) => e.type === 'relation' && e.id === 15931944);
out.boundary = ringsOf(rel).outer.map(conv).sort((a, b) => Math.abs(area(b)) - Math.abs(area(a)));

// The hostels exist on both sides of campus with the same letters. South of the academic spine they are the
// Ladies' Hostel blocks; north they are the Men's Hostel blocks.
const ROAD_W = { primary: 12, secondary: 10, tertiary: 9, unclassified: 7, residential: 7, service: 5.5, pedestrian: 5, living_street: 6, footway: 2.4, path: 1.8, steps: 2.4, track: 3.5, cycleway: 2.5 };

for (const e of campus) {
  const t = e.tags || {};
  if (e.type === 'relation' && e.id === 15931944) continue;
  const id = e.type[0] + e.id;
  if (seen.has(id)) continue;
  seen.add(id);
  const fk = featureKind(t);
  if (fk && !t.building) {
    const g = e.type === 'node' ? [P(e)] : (e.geometry || []).map(P);
    if (g.length) {
      const f = { kind: fk, x: Math.round((g.reduce((s, p) => s + p[0], 0) / g.length) * 10) / 10, z: Math.round((g.reduce((s, p) => s + p[1], 0) / g.length) * 10) / 10 };
      if (g.length > 1) f.pts = g;
      if (t.ref) f.ref = t.ref;
      if (t.locked === 'yes') f.locked = 1;
      if (t.motor_vehicle === 'no') f.foot = 1;
      if (t.entrance && t.entrance !== 'yes') f.type = t.entrance;
      if (t['telescope:type']) f.type = t['telescope:type'];
      out.features.push(f);
    }
    if (fk !== 'gate' || e.type === 'node') continue;
  }
  if (t.building && (e.type === 'way' || e.type === 'relation')) {
    const { outer, inner } = ringsOf(e);
    for (const r of outer) {
      const pts = conv(r);
      if (pts.length < 3) continue;
      const b = { id, name: nameOf(t), kind: t.building, pts, c: centroid(pts), a: Math.round(Math.abs(area(pts))) };
      if (t['building:levels']) b.levels = +t['building:levels'];
      if (t.height) b.h = parseFloat(t.height);
      if (t.alt_name) b.alt = t.alt_name;
      if (t.short_name) b.short = t.short_name;
      if (t.amenity) b.amenity = t.amenity;
      if (t['roof:shape']) b.roof = t['roof:shape'];
      if (t['building:colour']) b.colour = t['building:colour'];
      if (t['addr:flats']) b.flats = t['addr:flats'];
      if (inner.length) b.holes = inner.map(conv);
      out.buildings.push(b);
    }
    continue;
  }
  if (e.type === 'way' && t.highway) {
    const pts = e.geometry.map(P);
    out.roads.push({ id, name: t.name || '', type: t.highway, w: ROAD_W[t.highway] ?? 4, surface: t.surface || '', pts, ...(t.footway ? { footway: t.footway } : {}), ...(t.oneway ? { oneway: 1 } : {}), ...(t.tunnel || t.layer === '-1' ? { tunnel: 1 } : {}) });
    continue;
  }
  if (e.type === 'way' && t.barrier === 'wall') { out.walls.push({ pts: e.geometry.map(P) }); continue; }
  if (e.type === 'way' && t.natural === 'tree_row') { out.treeRows.push({ pts: e.geometry.map(P) }); continue; }
  const areaKind =
    t.leisure === 'swimming_pool' ? 'pool' :
    t.leisure === 'pitch' ? 'pitch' :
    t.leisure === 'track' ? 'track' :
    t.natural === 'water' || t.water ? 'water' :
    t.natural === 'wood' || t.landuse === 'forest' ? 'wood' :
    t.natural === 'scrub' ? 'scrub' :
    t.landuse === 'grass' || t.leisure === 'park' || t.leisure === 'garden' ? 'grass' :
    t.landuse === 'farmland' || t.landuse === 'orchard' ? 'farm' :
    t.landuse === 'recreation_ground' ? 'ground' :
    t.landuse === 'construction' ? 'construction' :
    t.amenity === 'parking' || t.amenity === 'bicycle_parking' || t.amenity === 'motorcycle_parking' ? 'parking' :
    t.man_made === 'wastewater_plant' ? 'plant' :
    t.leisure === 'sports_centre' || t.leisure === 'fitness_station' ? 'ground' : null;
  if (areaKind && (e.type === 'way' || e.type === 'relation') && !t.building) {
    const { outer } = ringsOf(e);
    for (const r of outer) {
      const pts = conv(r);
      if (pts.length < 3) continue;
      const a = { kind: areaKind, pts, c: centroid(pts) };
      if (t.name) a.name = t.name;
      if (t.sport) a.sport = t.sport;
      if (t.surface) a.surface = t.surface;
      out.areas.push(a);
    }
    if (areaKind !== 'pitch' && areaKind !== 'pool') continue;
    continue;
  }
  if (e.type === 'node') {
    if (t.natural === 'tree') { out.trees.push(P(e)); continue; }
    if (t.name || t.amenity || t.shop || t.tourism || t.highway === 'bus_stop' || t.leisure || t.man_made) {
      const kind = t.amenity || t.shop || t.tourism || t.leisure || t.man_made || t.highway || t.barrier || 'place';
      if (kind === 'crossing') continue;
      const [x, z] = P(e);
      const poi = { name: nameOf(t), kind, x, z };
      for (const k of ['cuisine', 'opening_hours', 'brand', 'addr:floor', 'level', 'artwork_type', 'description', 'operator']) if (t[k]) poi[k.replace('addr:', '')] = t[k];
      out.pois.push(poi);
    }
  }
}

// ---- surrounding context (outside the campus), lighter detail
const inRing = (B, [x, z]) => {
  let c = false;
  for (let i = 0, j = B.length - 1; i < B.length; j = i++) {
    const [xi, zi] = B[i], [xj, zj] = B[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
};
const inside = (p) => out.boundary.some((B) => inRing(B, p));
for (const e of around) {
  const t = e.tags || {};
  const id = e.type[0] + e.id;
  if (seen.has(id) || e.type !== 'way' && e.type !== 'node') continue;
  if (e.type === 'node' && t.natural === 'tree') { const p = P(e); if (!inside(p)) out.trees.push(p); continue; }
  if (e.type !== 'way') continue;
  const pts = e.geometry.map(P);
  const c = centroid(pts);
  if (t.highway) {
    if (['footway', 'path', 'steps', 'track'].includes(t.highway) && !inside(c)) continue;
    const r = { id, name: t.name || '', type: t.highway, w: ROAD_W[t.highway] ?? 5, pts };
    if (inside(c)) out.roads.push(r); else out.context.roads.push(r);
  } else if (t.building) {
    const p = conv(e.geometry);
    if (p.length < 3) continue;
    const b = { id, name: t.name || '', kind: t.building, pts: p, c: centroid(p), a: Math.round(Math.abs(area(p))) };
    if (t['building:levels']) b.levels = +t['building:levels'];
    if (inside(c)) out.buildings.push(b); else out.context.buildings.push(b);
  } else if (t.natural === 'water' && !inside(c)) {
    out.areas.push({ kind: 'water', pts: conv(e.geometry), c, outside: 1, ...(t.name ? { name: t.name } : {}) });
  } else if (t.landuse && !inside(c)) {
    const kind = { grass: 'grass', farmland: 'farm', orchard: 'farm', forest: 'wood', meadow: 'grass', residential: 'town', commercial: 'town', retail: 'town' }[t.landuse];
    if (kind) out.areas.push({ kind, pts: conv(e.geometry), c, outside: 1 });
  }
}

// ---- railway (Katpadi–Jolarpettai main line splits the campus; fetched separately into raw/railway.osm.json)
out.railways = [];
out.levelCrossings = [];
if (fs.existsSync('raw/railway.osm.json')) {
  for (const e of JSON.parse(fs.readFileSync('raw/railway.osm.json', 'utf8')).elements) {
    const t = e.tags || {};
    if (e.type === 'way' && t.railway === 'rail') out.railways.push({ id: 'w' + e.id, usage: t.usage || '', service: t.service || '', electrified: t.electrified || '', bridge: t.bridge ? 1 : 0, pts: e.geometry.map(P) });
    else if (e.type === 'way' && t.railway === 'platform') out.railways.push({ id: 'w' + e.id, platform: 1, pts: e.geometry.map(P) });
    else if (e.type === 'node' && t.railway === 'level_crossing') out.levelCrossings.push(P(e));
  }
}
fs.writeFileSync('src/data/campus.json', JSON.stringify(out));
const s = (k) => out[k].length;
console.log(`buildings ${s('buildings')} roads ${s('roads')} areas ${s('areas')} trees ${s('trees')} rows ${s('treeRows')} walls ${s('walls')} pois ${s('pois')} ctx roads ${out.context.roads.length} ctx bldg ${out.context.buildings.length}`);
console.log('boundary rings', out.boundary.map((r) => r.length), 'size', fs.statSync('src/data/campus.json').size);
