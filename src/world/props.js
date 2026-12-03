// Street-level props: the small things that make VIT feel lived in. Street lights (that glow at night), Nobel-laureate
// road signs, zebra crossings, cycle stands, two-wheelers, parked cars with Tamil Nadu plates, benches, WET/DRY bins,
// drinking-water coolers, notice boards, security booths, the bus shelter, Riviera / graVITas banners, compound walls
// and food-stall dressing. Everything is merged into a handful of meshes (vertex-coloured solids + two canvas atlases).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pointInPoly, distToPolyline, closestOnSeg, minRect, rng, hashStr, Grid, polyLength } from './geo.js';
import { textTex } from './textures.js';

const VEH = new Set(['residential', 'service', 'unclassified', 'primary', 'secondary', 'tertiary', 'living_street']);
const FOOT = new Set(['footway', 'pedestrian', 'path', 'steps']);
const FOOD = new Set(['fast_food', 'cafe', 'ice_cream', 'pastry', 'restaurant', 'vending_machine']);
const SANS = '"DM Sans", system-ui, sans-serif';
const SERIF = '"DM Serif Display", Georgia, serif';
const MONO = '"JetBrains Mono", ui-monospace, monospace';

// ------------------------------------------------------------------ geometry kit
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
function M(x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0, s = 1) {
  _e.set(rx, ry, rz, 'YXZ');
  return new THREE.Matrix4().compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(s, s, s));
}
const yawTo = (fx, fz) => Math.atan2(fx, fz); // local +z → (fx, fz)
function indexed(g) {
  if (!g.index) { const n = g.attributes.position.count; const a = new Uint32Array(n); for (let i = 0; i < n; i++) a[i] = i; g.setIndex(new THREE.BufferAttribute(a, 1)); }
  return g;
}
function paint(g, color) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  if (g.attributes.uv) g.deleteAttribute('uv');
  return indexed(g);
}
const B = (w, h, d, col, x, y, z, ry = 0, rx = 0, rz = 0) => paint(new THREE.BoxGeometry(w, h, d).applyMatrix4(M(x, y, z, ry, rx, rz)), col);
const C = (rt, rb, h, seg, col, x, y, z, ry = 0, rx = 0, rz = 0, open = false) => paint(new THREE.CylinderGeometry(rt, rb, h, seg, 1, open).applyMatrix4(M(x, y, z, ry, rx, rz)), col);
function bar(a, b, r, col, seg = 4) {
  const v = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const g = new THREE.CylinderGeometry(r, r, v.length(), seg, 1, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize()));
  g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  return paint(g, col);
}
const merge = (parts) => mergeGeometries(parts.filter(Boolean));

// ------------------------------------------------------------------ deferred canvas atlas (packed once at the end)
class Atlas {
  constructor(W = 2048) { this.W = W; this.items = new Map(); this.quads = []; }
  item(key, w, h, draw) {
    if (!this.items.has(key)) this.items.set(key, { key, w: Math.ceil(w), h: Math.ceil(h), draw });
    return this.items.get(key);
  }
  // a quad facing local +z, placed by matrix m
  quad(item, w, h, m) { this.quads.push({ item, w, h, m }); }
  build(maxAniso) {
    const W = this.W, pad = 6;
    const list = [...this.items.values()].sort((a, b) => b.h - a.h || b.w - a.w);
    let x = 0, y = 0, rowH = 0;
    for (const it of list) {
      if (it.w > W - pad) { const k = (W - pad) / it.w; it.w = Math.floor(it.w * k); it.h = Math.floor(it.h * k); }
      if (x + it.w + pad > W) { x = 0; y += rowH + pad; rowH = 0; }
      it.x = x; it.y = y; x += it.w + pad; rowH = Math.max(rowH, it.h);
    }
    let H = 256; while (H < y + rowH) H *= 2;
    H = Math.min(H, 4096);
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#777'; ctx.fillRect(0, 0, W, H);
    for (const it of list) { ctx.save(); ctx.beginPath(); ctx.rect(it.x, it.y, it.w, it.h); ctx.clip(); it.draw(ctx, it.x, it.y, it.w, it.h); ctx.restore(); }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = maxAniso; tex.generateMipmaps = true;
    tex.minFilter = THREE.LinearMipmapLinearFilter;
    const geos = [];
    for (const q of this.quads) {
      const it = q.item, g = new THREE.PlaneGeometry(q.w, q.h);
      const u0 = (it.x + 1) / W, u1 = (it.x + it.w - 1) / W, v0 = 1 - (it.y + it.h - 1) / H, v1 = 1 - (it.y + 1) / H;
      const uv = g.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
      g.applyMatrix4(q.m);
      geos.push(g);
    }
    return { tex, geo: geos.length ? mergeGeometries(geos) : null, H };
  }
}

// draw a textTex canvas into an atlas cell (textTex caches and gives us DM Sans text on a board)
const drawCanvas = (src) => (ctx, x, y, w, h) => ctx.drawImage(src, x, y, w, h);
function roundRect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath(); }
function fitText(ctx, text, cx, cy, maxW, font) { ctx.font = font; const tw = ctx.measureText(text).width; const k = Math.min(1, maxW / tw); ctx.save(); ctx.translate(cx, cy); ctx.scale(k, 1); ctx.fillText(text, 0, 0); ctx.restore(); }

// ------------------------------------------------------------------ canvas art: plates, banners, boards
function drawPlate(text) {
  return (ctx, x, y, w, h) => {
    ctx.fillStyle = '#2b2b2b'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#f8f8f4'; roundRect(ctx, x + 2, y + 2, w - 4, h - 4, 6); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2.5; roundRect(ctx, x + 5, y + 5, w - 10, h - 10, 5); ctx.stroke();
    // HSRP: chromium hologram dot + "IND" in blue on the left
    ctx.fillStyle = '#9fb3c8'; ctx.beginPath(); ctx.arc(x + 16, y + 15, 5, 0, 7); ctx.fill();
    ctx.fillStyle = '#1d4fa0'; ctx.font = `700 11px ${SANS}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.save(); ctx.translate(x + 16, y + h * 0.66); ctx.rotate(-Math.PI / 2); ctx.fillText('IND', 0, 0); ctx.restore();
    ctx.fillStyle = '#111';
    fitText(ctx, text, x + w / 2 + 9, y + h / 2 + 2, w - 40, `700 33px ${SANS}`);
  };
}

function drawBanner(kind, v) {
  return (ctx, x, y, w, h) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (kind === 'riviera') {
      const pal = [['#ff2e63', '#ff9f1c', '#ffe066'], ['#7b2ff7', '#f107a3', '#ffd166']][v];
      const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]);
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      // sunburst + confetti
      ctx.save(); ctx.translate(x + w / 2, y + h * 0.5);
      for (let i = 0; i < 18; i++) { ctx.rotate(Math.PI / 9); ctx.fillStyle = 'rgba(255,255,255,0.09)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-30, -h); ctx.lineTo(30, -h); ctx.fill(); }
      ctx.restore();
      const r = rng(7 + v);
      for (let i = 0; i < 40; i++) { ctx.fillStyle = ['#fff', pal[2], '#00d2ff', '#ffffff99'][i % 4]; ctx.fillRect(x + r() * w, y + r() * h, 4 + r() * 6, 4 + r() * 6); }
      ctx.fillStyle = '#fff'; ctx.font = `800 26px ${SANS}`; ctx.fillText('VIT', x + w / 2, y + 34);
      ctx.fillStyle = pal[2]; ctx.fillRect(x + w * 0.3, y + 54, w * 0.4, 4);
      ctx.save(); ctx.translate(x + w / 2, y + h * 0.47); ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; fitText(ctx, 'RIVIERA', 4, 4, h * 0.66, `400 120px ${SERIF}`);
      ctx.fillStyle = '#fff'; fitText(ctx, 'RIVIERA', 0, 0, h * 0.66, `400 120px ${SERIF}`);
      ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = `800 17px ${SANS}`;
      ['INTERNATIONAL', 'SPORTS &', 'CULTURAL', 'CARNIVAL'].forEach((t, i) => ctx.fillText(t, x + w / 2, y + h - 104 + i * 22));
      ctx.fillStyle = pal[2]; ctx.fillRect(x, y + h - 12, w, 12);
    } else {
      const pal = [['#06122e', '#0b4f8a', '#00e5ff'], ['#101010', '#1b3d2f', '#7cff6b']][v];
      const g = ctx.createLinearGradient(x, y, x, y + h); g.addColorStop(0, pal[0]); g.addColorStop(1, pal[1]);
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      // circuit traces
      const r = rng(31 + v);
      ctx.strokeStyle = pal[2] + '55'; ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        let px = x + r() * w, py = y + r() * h; ctx.beginPath(); ctx.moveTo(px, py);
        for (let k = 0; k < 4; k++) { if (k % 2) px += (r() - 0.5) * 80; else py += (r() - 0.5) * 120; ctx.lineTo(px, py); }
        ctx.stroke(); ctx.fillStyle = pal[2] + '99'; ctx.beginPath(); ctx.arc(px, py, 3, 0, 7); ctx.fill();
      }
      ctx.fillStyle = pal[2]; ctx.font = `700 22px ${MONO}`; ctx.fillText('< VIT />', x + w / 2, y + 34);
      ctx.save(); ctx.translate(x + w / 2, y + h * 0.46); ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = '#fff'; ctx.font = `700 84px ${MONO}`;
      const t1 = 'gra', t2 = 'VIT', t3 = 'as';
      const w1 = ctx.measureText(t1).width, w2 = ctx.measureText(t2).width, w3 = ctx.measureText(t3).width;
      const k = Math.min(1, (h * 0.66) / (w1 + w2 + w3)); ctx.scale(k, 1);
      let sx = -(w1 + w2 + w3) / 2;
      ctx.textAlign = 'left';
      ctx.fillText(t1, sx, 0); sx += w1; ctx.fillStyle = pal[2]; ctx.fillText(t2, sx, 0); sx += w2; ctx.fillStyle = '#fff'; ctx.fillText(t3, sx, 0);
      ctx.restore(); ctx.textAlign = 'center';
      ctx.fillStyle = '#fff'; ctx.font = `700 16px ${SANS}`;
      ['INTERNATIONAL', 'TECHNO-', 'MANAGEMENT', 'FEST'].forEach((t, i) => ctx.fillText(t, x + w / 2, y + h - 104 + i * 22));
      ctx.fillStyle = pal[2]; ctx.fillRect(x, y + h - 10, w, 10);
    }
  };
}

function drawHoarding(kind) {
  return (ctx, x, y, w, h) => {
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (kind === 'riviera') {
      const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#ff2e63'); g.addColorStop(0.55, '#ff7a1c'); g.addColorStop(1, '#ffd23f');
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      ctx.save(); ctx.translate(x + w * 0.82, y + h * 0.5);
      for (let i = 0; i < 24; i++) { ctx.rotate(Math.PI / 12); ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-40, -w); ctx.lineTo(40, -w); ctx.fill(); }
      ctx.restore();
      ctx.fillStyle = '#fff'; ctx.font = `800 30px ${SANS}`; ctx.fillText('VIT VELLORE PRESENTS', x + w * 0.42, y + h * 0.18);
      ctx.fillStyle = 'rgba(0,0,0,0.25)'; fitText(ctx, 'RIVIERA', x + w * 0.42 + 6, y + h * 0.48 + 6, w * 0.74, `400 200px ${SERIF}`);
      ctx.fillStyle = '#fff'; fitText(ctx, 'RIVIERA', x + w * 0.42, y + h * 0.48, w * 0.74, `400 200px ${SERIF}`);
      ctx.font = `700 30px ${SANS}`; ctx.fillText('International Sports & Cultural Carnival', x + w * 0.42, y + h * 0.8);
      ctx.fillStyle = '#1a1a2e'; ctx.fillRect(x, y + h - 26, w, 26);
      ctx.fillStyle = '#ffd23f'; ctx.font = `700 18px ${SANS}`; ctx.fillText('PRO SHOWS  ·  DANCE  ·  MUSIC  ·  SPORTS  ·  FOOD STALLS', x + w / 2, y + h - 13);
    } else {
      const g = ctx.createLinearGradient(x, y, x + w, y + h); g.addColorStop(0, '#050b1f'); g.addColorStop(1, '#0b5c8f');
      ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
      const r = rng(99); ctx.strokeStyle = '#00e5ff44'; ctx.lineWidth = 3;
      for (let i = 0; i < 30; i++) { let px = x + r() * w, py = y + r() * h; ctx.beginPath(); ctx.moveTo(px, py); for (let k = 0; k < 4; k++) { if (k % 2) px += (r() - 0.5) * 200; else py += (r() - 0.5) * 120; ctx.lineTo(px, py); } ctx.stroke(); }
      ctx.fillStyle = '#00e5ff'; ctx.font = `700 30px ${MONO}`; ctx.fillText('VIT VELLORE PRESENTS', x + w / 2, y + h * 0.17);
      ctx.font = `700 170px ${MONO}`;
      const parts = [['gra', '#fff'], ['VIT', '#00e5ff'], ['as', '#fff']];
      const ws = parts.map(([t]) => ctx.measureText(t).width), tot = ws.reduce((a, b) => a + b, 0);
      const k = Math.min(1, (w * 0.86) / tot);
      ctx.save(); ctx.translate(x + w / 2, y + h * 0.48); ctx.scale(k, 1); ctx.textAlign = 'left';
      let sx = -tot / 2; parts.forEach(([t, c], i) => { ctx.fillStyle = c; ctx.fillText(t, sx, 0); sx += ws[i]; });
      ctx.restore(); ctx.textAlign = 'center';
      ctx.fillStyle = '#fff'; ctx.font = `700 30px ${SANS}`; ctx.fillText('International Techno-Management Fest', x + w / 2, y + h * 0.8);
      ctx.fillStyle = '#00e5ff'; ctx.fillRect(x, y + h - 26, w, 26);
      ctx.fillStyle = '#04122b'; ctx.font = `700 18px ${SANS}`; ctx.fillText('HACKATHONS  ·  WORKSHOPS  ·  ROBOWARS  ·  GUEST TALKS', x + w / 2, y + h - 13);
    }
  };
}

function drawNotice(v) {
  return (ctx, x, y, w, h) => {
    ctx.fillStyle = '#5b3d24'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#c3955f'; ctx.fillRect(x + 10, y + 40, w - 20, h - 50);
    ctx.fillStyle = '#1e3a6e'; ctx.fillRect(x + 10, y + 6, w - 20, 32);
    ctx.fillStyle = '#fff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = `800 20px ${SANS}`;
    ctx.fillText('NOTICE BOARD', x + w / 2, y + 23);
    const notes = [
      ['FFCS REGISTRATION', 'Slots open — check VTOP', '#fffbe6'], ['CLUB RECRUITMENTS', 'Interviews @ SJT 3rd floor', '#ffe3ec'],
      ['RIVIERA VOLUNTEERS', 'Sign up at the SW office', '#e3f2ff'], ['LOST: ID CARD', 'Return to MB security', '#ffffff'],
      ['graVITas HACKATHON', '36 hrs · teams of 4', '#e6ffe9'], ['CAT-1 SCHEDULE', 'Refer VTOP for slots', '#fff2d6'],
      ['BLOOD DONATION CAMP', 'Health Centre · 9 am', '#ffe0e0'], ['GUEST LECTURE', 'Anna Auditorium', '#eef0ff'],
    ];
    const r = rng(11 + v);
    for (let i = 0; i < 6; i++) {
      const n = notes[(i + v * 3) % notes.length];
      const cw = (w - 40) / 3, ch = (h - 70) / 2;
      const cx = x + 20 + (i % 3) * cw + cw / 2, cy = y + 55 + Math.floor(i / 3) * ch + ch / 2;
      ctx.save(); ctx.translate(cx, cy); ctx.rotate((r() - 0.5) * 0.12);
      ctx.fillStyle = n[2]; ctx.fillRect(-cw / 2 + 6, -ch / 2 + 6, cw - 12, ch - 12);
      ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(0, -ch / 2 + 12, 4, 0, 7); ctx.fill();
      ctx.fillStyle = '#222'; fitText(ctx, n[0], 0, -ch / 2 + 32, cw - 24, `800 15px ${SANS}`);
      ctx.fillStyle = '#555'; fitText(ctx, n[1], 0, -ch / 2 + 54, cw - 24, `500 12px ${SANS}`);
      ctx.fillStyle = '#9a9a9a'; for (let k = 0; k < 3; k++) ctx.fillRect(-cw / 2 + 16, -ch / 2 + 68 + k * 9, cw - 32 - r() * 30, 3);
      ctx.restore();
    }
  };
}

function drawMenu(name, v) {
  const sets = [
    [['Masala Dosa', 60], ['Ghee Roast', 80], ['Idli (2)', 30], ['Vada', 15], ['Filter Coffee', 20], ['Fresh Lime', 30]],
    [['Veg Maggi', 40], ['Cheese Maggi', 60], ['Chicken Shawarma', 90], ['Paneer Roll', 70], ['Cold Coffee', 50], ['Oreo Shake', 70]],
    [['Veg Puff', 20], ['Egg Puff', 25], ['Samosa', 15], ['Brownie', 50], ['Cream Bun', 20], ['Tea', 12]],
  ];
  return (ctx, x, y, w, h) => {
    ctx.fillStyle = '#6b4a2f'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#23302a'; ctx.fillRect(x + 10, y + 10, w - 20, h - 20);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffd166'; fitText(ctx, name.toUpperCase(), x + w / 2, y + 38, w - 40, `800 26px ${SANS}`);
    ctx.fillStyle = '#fff'; ctx.font = `700 20px ${SERIF}`; ctx.fillText('— Menu —', x + w / 2, y + 70);
    const items = sets[v % sets.length];
    items.forEach(([n, p], i) => {
      const yy = y + 108 + i * ((h - 140) / items.length);
      ctx.textAlign = 'left'; ctx.fillStyle = '#f3f3ea'; ctx.font = `600 19px ${SANS}`; ctx.fillText(n, x + 26, yy);
      ctx.textAlign = 'right'; ctx.fillStyle = '#9ef0b0'; ctx.fillText('₹' + p, x + w - 26, yy);
      ctx.fillStyle = '#ffffff22'; ctx.fillRect(x + 26, yy + 16, w - 52, 1);
    });
  };
}

function drawLabel(text, bg, fg = '#fff', sub = null) {
  return (ctx, x, y, w, h) => {
    ctx.fillStyle = bg; ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = fg; ctx.lineWidth = 4; ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
    ctx.fillStyle = fg; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    if (sub) {
      fitText(ctx, text, x + w / 2, y + h * 0.4, w - 30, `800 ${Math.round(h * 0.4)}px ${SANS}`);
      fitText(ctx, sub, x + w / 2, y + h * 0.76, w - 30, `600 ${Math.round(h * 0.2)}px ${SANS}`);
    } else fitText(ctx, text, x + w / 2, y + h / 2 + 2, w - 30, `800 ${Math.round(h * 0.52)}px ${SANS}`);
  };
}

function radialTex(stops, size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const x = c.getContext('2d'); const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// ------------------------------------------------------------------ prototypes (local front = +z)
function lampProto() {
  const pole = '#7b848b';
  return {
    solid: merge([
      B(0.38, 0.6, 0.38, '#9a958b', 0, 0.3, 0), C(0.065, 0.1, 7.7, 6, pole, 0, 3.85, 0),
      bar([0, 7.4, 0], [0, 7.78, 1.75], 0.045, pole), B(0.34, 0.16, 0.8, '#3d4247', 0, 7.8, 1.9),
    ]),
    lens: merge([B(0.26, 0.04, 0.62, '#efece2', 0, 7.71, 1.9)]),
  };
}
function bikeProto(col, basket) {
  const P = (x, y, z) => [x, y, z];
  const wheel = (z) => paint(new THREE.TorusGeometry(0.33, 0.026, 3, 10).applyMatrix4(M(0, 0.35, z, Math.PI / 2)), '#151515');
  const parts = [wheel(0.52), wheel(-0.52),
    bar(P(0, 0.35, -0.52), P(0, 0.84, -0.14), 0.02, col), bar(P(0, 0.84, -0.14), P(0, 0.38, -0.02), 0.022, col), bar(P(0, 0.38, -0.02), P(0, 0.35, -0.52), 0.018, col),
    bar(P(0, 0.84, -0.14), P(0, 0.88, 0.38), 0.022, col), bar(P(0, 0.38, -0.02), P(0, 0.82, 0.4), 0.024, col), bar(P(0, 0.9, 0.38), P(0, 0.35, 0.52), 0.02, col),
    bar(P(0, 0.88, 0.38), P(0, 1.0, 0.33), 0.02, '#444'), bar(P(-0.26, 1.0, 0.33), P(0.26, 1.0, 0.33), 0.016, '#333'),
    B(0.12, 0.05, 0.25, '#111', 0, 0.9, -0.17), bar(P(0, 0.84, -0.14), P(0, 0.9, -0.17), 0.015, '#666'),
    B(0.06, 0.06, 0.06, '#333', 0, 0.38, -0.02)];
  if (basket) parts.push(B(0.3, 0.02, 0.24, '#555', 0, 0.87, 0.6), B(0.3, 0.02, 0.02, '#555', 0, 1.04, 0.72), B(0.3, 0.02, 0.02, '#555', 0, 1.04, 0.48), B(0.02, 0.02, 0.24, '#555', 0.15, 1.04, 0.6), B(0.02, 0.02, 0.24, '#555', -0.15, 1.04, 0.6), B(0.3, 0.17, 0.005, '#666', 0, 0.955, 0.72));
  return merge(parts);
}
function scooterProto(col) {
  return merge([
    C(0.24, 0.24, 0.11, 7, '#181818', 0, 0.24, 0.62, 0, 0, Math.PI / 2), C(0.24, 0.24, 0.11, 7, '#181818', 0, 0.24, -0.6, 0, 0, Math.PI / 2),
    B(0.42, 0.42, 0.82, col, 0, 0.58, -0.34), B(0.32, 0.1, 0.5, '#2a2a2a', 0, 0.33, 0.18), B(0.42, 0.78, 0.16, col, 0, 0.68, 0.5, 0, -0.18),
    B(0.34, 0.1, 0.72, '#1c1c1c', 0, 0.84, -0.3), B(0.1, 0.32, 0.1, col, 0, 1.0, 0.6), B(0.66, 0.05, 0.06, '#2d2d2d', 0, 1.12, 0.6),
    B(0.16, 0.1, 0.05, '#f2efe2', 0, 1.04, 0.66), B(0.18, 0.06, 0.04, '#c0231d', 0, 0.76, -0.76), B(0.3, 0.06, 0.4, '#bbb', 0, 0.86, -0.75),
  ]);
}
function motorbikeProto(col) {
  return merge([
    C(0.31, 0.31, 0.1, 7, '#151515', 0, 0.31, 0.7, 0, 0, Math.PI / 2), C(0.31, 0.31, 0.12, 7, '#151515', 0, 0.31, -0.68, 0, 0, Math.PI / 2),
    B(0.3, 0.32, 0.46, '#4a4d52', 0, 0.48, 0.02), B(0.34, 0.24, 0.52, col, 0, 0.86, 0.2), B(0.3, 0.1, 0.62, '#181818', 0, 0.86, -0.32),
    B(0.2, 0.12, 0.42, col, 0, 0.8, -0.72), bar([0.1, 0.32, 0.7], [0.1, 1.0, 0.5], 0.025, '#999'), bar([-0.1, 0.32, 0.7], [-0.1, 1.0, 0.5], 0.025, '#999'),
    B(0.72, 0.04, 0.04, '#222', 0, 1.06, 0.46), B(0.16, 0.14, 0.08, '#eeeadc', 0, 0.96, 0.6),
    C(0.045, 0.05, 0.62, 6, '#a9a9a9', 0.19, 0.4, -0.32, 0, Math.PI / 2 - 0.15), B(0.14, 0.05, 0.04, '#c0231d', 0, 0.82, -0.94),
  ]);
}
const CAR_KINDS = {
  hatch: { L: 3.75, W: 1.68, bh: 0.62, ch: 0.55, cl: 0.56, cz: -0.1 },
  sedan: { L: 4.4, W: 1.72, bh: 0.6, ch: 0.5, cl: 0.46, cz: -0.04 },
  suv: { L: 4.45, W: 1.82, bh: 0.78, ch: 0.58, cl: 0.58, cz: -0.08 },
};
// a box whose top face is pinched in (sx, sz) and slid back (dz): windscreens and rear glass get a slope
function frustum(w, h, d, sx, sz, dz, col, x, y, z) {
  const g = new THREE.BoxGeometry(w, h, d), p = g.attributes.position;
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) { p.setX(i, p.getX(i) * sx); p.setZ(i, p.getZ(i) * sz + dz); }
  g.computeVertexNormals(); g.translate(x, y, z);
  return paint(g, col);
}
function carProto(kind, col) {
  const k = CAR_KINDS[kind], { L, W, bh, ch, cl, cz } = k;
  const by = 0.28 + bh / 2, top = 0.28 + bh;
  const cabL = L * cl, roofL = cabL * (kind === 'suv' ? 0.8 : 0.66), sz = roofL / cabL, dz = kind === 'hatch' ? -cabL * 0.1 : -cabL * 0.04;
  const parts = [
    frustum(W, bh, L, 0.97, 0.985, 0, col, 0, by, 0),
    frustum(W * 0.9, ch, cabL, 0.86, sz, dz, '#27313b', 0, top + ch / 2, L * cz),
    B(W * 0.78, 0.06, roofL * 0.98, col, 0, top + ch + 0.02, L * cz + dz),
    B(0.08, ch * 0.92, 0.1, col, W * 0.43, top + ch / 2, L * cz + dz * 0.5), B(0.08, ch * 0.92, 0.1, col, -W * 0.43, top + ch / 2, L * cz + dz * 0.5), // B-pillars
    B(W * 1.01, 0.2, 0.12, '#2c2c2c', 0, 0.38, L / 2), B(W * 1.01, 0.2, 0.12, '#2c2c2c', 0, 0.38, -L / 2),
    B(W * 0.45, 0.14, 0.03, '#1d1d1d', 0, by + 0.05, L / 2 + 0.005),
    B(0.32, 0.12, 0.04, '#f4f0dc', W / 2 - 0.3, by + 0.12, L / 2), B(0.32, 0.12, 0.04, '#f4f0dc', -W / 2 + 0.3, by + 0.12, L / 2),
    B(0.3, 0.13, 0.04, '#b3201b', W / 2 - 0.26, by + 0.12, -L / 2), B(0.3, 0.13, 0.04, '#b3201b', -W / 2 + 0.26, by + 0.12, -L / 2),
  ];
  for (const sx of [-1, 1]) for (const sz2 of [-1, 1]) parts.push(C(0.31, 0.31, 0.2, 8, '#151515', sx * (W / 2 - 0.07), 0.31, sz2 * (L / 2 - 0.78), 0, 0, Math.PI / 2), B(0.02, 0.26, 0.26, '#a8adb2', sx * (W / 2 + 0.035), 0.31, sz2 * (L / 2 - 0.78), Math.PI / 4 * 0, Math.PI / 4));
  return merge(parts);
}
function benchProto(v) {
  if (v === 0) return merge([ // concrete legs, wooden slats, backrest
    B(0.12, 0.42, 0.46, '#a39d92', -0.75, 0.21, 0), B(0.12, 0.42, 0.46, '#a39d92', 0.75, 0.21, 0),
    B(1.8, 0.05, 0.2, '#8a5a35', 0, 0.45, 0.11), B(1.8, 0.05, 0.2, '#8a5a35', 0, 0.45, -0.11),
    B(1.8, 0.16, 0.05, '#8a5a35', 0, 0.7, -0.25, 0, -0.12), B(1.8, 0.16, 0.05, '#8a5a35', 0, 0.9, -0.27, 0, -0.12),
    B(0.07, 0.62, 0.06, '#4b4f53', -0.75, 0.62, -0.24), B(0.07, 0.62, 0.06, '#4b4f53', 0.75, 0.62, -0.24),
  ]);
  if (v === 1) return merge([ // green-painted steel campus bench
    B(0.06, 0.45, 0.5, '#2f5d3a', -0.8, 0.22, 0), B(0.06, 0.45, 0.5, '#2f5d3a', 0.8, 0.22, 0),
    B(1.8, 0.05, 0.48, '#3b7a4a', 0, 0.45, 0), B(1.8, 0.4, 0.05, '#3b7a4a', 0, 0.72, -0.24, 0, -0.1), B(1.85, 0.05, 0.08, '#2f5d3a', 0, 0.93, -0.26),
  ]);
  return merge([B(1.8, 0.1, 0.5, '#bdb4a5', 0, 0.45, 0), B(0.2, 0.4, 0.42, '#9a9387', -0.65, 0.2, 0), B(0.2, 0.4, 0.42, '#9a9387', 0.65, 0.2, 0)]); // granite slab
}
function tableSetProto(cA, cB, chairCol, umbrella = true) {
  const parts = [C(0.5, 0.5, 0.04, 10, '#f1efe8', 0, 0.74, 0), C(0.04, 0.04, 0.72, 5, '#d8d8d8', 0, 0.36, 0), C(0.26, 0.28, 0.04, 8, '#d0d0d0', 0, 0.02, 0)];
  if (umbrella) {
    parts.push(C(0.025, 0.025, 2.35, 5, '#cfcfcf', 0, 1.17, 0));
    const cone = new THREE.ConeGeometry(1.35, 0.5, 8, 1, true).toNonIndexed(); cone.translate(0, 2.3, 0);
    const n = cone.attributes.position.count, a = new Float32Array(n * 3), A = new THREE.Color(cA), Bc = new THREE.Color(cB);
    for (let i = 0; i < n; i++) { const c = Math.floor(i / 6) % 2 ? A : Bc; a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    cone.setAttribute('color', new THREE.BufferAttribute(a, 3)); cone.deleteAttribute('uv');
    // double-sided look: add an inner copy with flipped winding
    const inner = cone.clone(); const idx = []; for (let i = 0; i < n; i += 3) idx.push(i, i + 2, i + 1); inner.setIndex(idx);
    const nn = inner.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, -nn.getX(i), -nn.getY(i), -nn.getZ(i));
    parts.push(indexed(cone), inner);
    parts.push(C(0.04, 0.04, 0.1, 6, cA, 0, 2.6, 0));
  }
  for (let k = 0; k < 4; k++) {
    const a = k * Math.PI / 2 + 0.3, r = 0.78, x = Math.sin(a) * r, z = Math.cos(a) * r;
    const g = merge([B(0.42, 0.05, 0.42, chairCol, 0, 0.44, 0), B(0.42, 0.42, 0.05, chairCol, 0, 0.66, 0.2, 0, 0.12),
      B(0.04, 0.44, 0.4, chairCol, -0.19, 0.22, 0), B(0.04, 0.44, 0.4, chairCol, 0.19, 0.22, 0)]);
    g.applyMatrix4(M(x, 0, z, a)); // back faces away from the table
    parts.push(g);
  }
  return merge(parts);
}

// ------------------------------------------------------------------ plate numbers
function plateGen(r) {
  const L = 'ABCDEFGHJKLMNPRSTUVWXYZ';
  const st = () => { const u = r(); return u < 0.6 ? 'TN 23' : u < 0.73 ? 'TN 73' : u < 0.81 ? 'TN 09' : u < 0.87 ? 'TN 01' : u < 0.91 ? 'TN 04' : u < 0.95 ? 'KA 01' : 'AP 03'; };
  return () => `${st()} ${L[Math.floor(r() * L.length)]}${L[Math.floor(r() * L.length)]} ${1000 + Math.floor(r() * 9000)}`;
}

// ================================================================== the layer
export default async function props(ctx) {
  const { scene, world, data, renderer } = ctx;
  const quality = Math.min(1, Math.max(0.3, +ctx.quality || 1));
  const t0 = performance.now();
  const r = rng(20260303);
  const maxAniso = Math.min(8, renderer?.capabilities?.getMaxAnisotropy?.() || 4);
  const roads = data.roads;
  const vehRoads = roads.filter((rd) => VEH.has(rd.type) && !/subway/i.test(rd.name || '') && rd.pts.length > 1);
  const footRoads = roads.filter((rd) => FOOT.has(rd.type) && !/subway/i.test(rd.name || '') && rd.pts.length > 1);
  const stats = {};
  const where = {};
  const count = (k, n = 1, x, z) => { stats[k] = (stats[k] || 0) + n; if (x != null) (where[k] ||= []).push([Math.round(x), Math.round(z)]); };

  // ---- buckets
  const CELL = { n: 160, f: 400 };
  const solid = new Map(); // 'n|ix,iz' (small things, hidden when far) or 'f|ix,iz' (lamps, booths, hoardings) → geos
  const glowGeos = [], zebraGeos = [], poolGeos = [], glowPts = [];
  const sign = new Atlas(2048), plates = new Atlas(2048);
  const put = (proto, m, far = false) => {
    const g = proto.clone().applyMatrix4(m), k = far ? 'f' : 'n';
    const key = k + '|' + Math.floor(m.elements[12] / CELL[k]) + ',' + Math.floor(m.elements[14] / CELL[k]);
    if (!solid.has(key)) solid.set(key, []);
    solid.get(key).push(g);
  };
  const putGlow = (proto, m) => glowGeos.push(proto.clone().applyMatrix4(m));
  const W = (lx, ly, lz, x, z, ry) => { const c = Math.cos(ry), s = Math.sin(ry); return [x + lx * c + lz * s, ly, z - lx * s + lz * c]; }; // local → world

  // ---- free-space queries
  const occ = new Grid(10);
  const claim = (x, z, rad) => occ.insertBox({ x, z, r: rad }, x - rad, z - rad, x + rad, z + rad);
  const collider = (x, z, rad) => { world.addCircleCollider(x, z, rad); claim(x, z, rad); };
  function inBuilding(x, z, rad = 0) {
    for (const b of world.buildingGrid.query(x, z, rad + 1)) {
      if (pointInPoly(x, z, b.pts)) return b;
      if (rad > 0) for (let i = 0; i < b.pts.length; i++) { const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length]; if (closestOnSeg(x, z, p[0], p[1], q[0], q[1])[3] < rad * rad) return b; }
    }
    return null;
  }
  function onRoad(x, z, rad, foot = true) {
    for (const rd of world.roadGrid.query(x, z, rad + 8)) {
      if (!foot && FOOT.has(rd.type)) continue;
      if (distToPolyline(x, z, rd.pts) < rd.w / 2 + rad) return rd;
    }
    return null;
  }
  const inWater = (x, z, rad = 0) => { for (const a of world.waterGrid.query(x, z, rad + 1)) if (pointInPoly(x, z, a.pts) || (rad && distToPolyline(x, z, [...a.pts, a.pts[0]]) < rad)) return true; return false; };
  const nearTree = (x, z, rad) => { for (const t of world.treeGrid.query(x, z, rad + 2)) if (Math.hypot(x - t[0], z - t[1]) < rad + 0.5 * (t[2] || 1)) return true; return false; };
  const taken = (x, z, rad) => { for (const c of occ.query(x, z, rad + 4)) if (Math.hypot(x - c.x, z - c.z) < rad + c.r) return true; return false; };
  const free = (x, z, rad, { foot = true, trees = true, roads: chkRoads = true } = {}) =>
    !inBuilding(x, z, rad) && !(chkRoads && onRoad(x, z, rad, foot)) && !inWater(x, z, rad) && !(trees && nearTree(x, z, rad)) && !taken(x, z, rad);

  // keep clear of fountains, statues and building porticos (other layers dress those)
  for (const p of data.pois) if (p.kind === 'fountain' || p.kind === 'artwork') claim(p.x, p.z, 7);
  for (const b of world.named) if (b.entrance) { const e = b.entrance; const pw = Math.min(10, e.len * 0.4); claim(e.mx + e.nx * 2.5, e.mz + e.nz * 2.5, pw / 2 + 1.2); }

  // ---- road graph: junction degree per node
  const nk = (p) => Math.round(p[0] * 2) + ',' + Math.round(p[1] * 2);
  const deg2 = new Map();
  for (const rd of vehRoads) rd.pts.forEach((p, i) => { const k = nk(p); deg2.set(k, (deg2.get(k) || 0) + (i === 0 || i === rd.pts.length - 1 ? 1 : 2)); });
  const junctions = [];
  for (const rd of vehRoads) for (const p of rd.pts) { const d = deg2.get(nk(p)) || 0; if (d >= 3) junctions.push(p); }
  const jGrid = new Grid(30); for (const p of junctions) jGrid.insertBox(p, p[0], p[1], p[0], p[1]);
  const nearJunction = (x, z, rad) => { for (const p of jGrid.query(x, z, rad)) if (Math.hypot(x - p[0], z - p[1]) < rad) return true; return false; };
  const nearOtherRoad = (x, z, rd, extra) => { for (const o of world.roadGrid.query(x, z, 12)) { if (o === rd || !VEH.has(o.type)) continue; if (distToPolyline(x, z, o.pts) < o.w / 2 + extra) return true; } return false; };

  // walk a polyline at a fixed spacing
  function* along(pts, step, start = step / 2) {
    let acc = 0, next = start;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 1e-6) continue;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      while (next <= acc + L) { const t = next - acc; yield { x: a[0] + dx * t, z: a[1] + dz * t, dx, dz, s: next }; next += step; }
      acc += L;
    }
  }

  // ================================================================ 1. street lights (+ 7. fest banners)
  const lamp = lampProto();
  const AVENUES = /Naipaul|Fleming|Chandra|Khorana|King Road|Jimmy Carter|Watson|Kissinger|Gorbachev|Planck|Compton|Lee Road|Bawendi|Whittingham|Crick|Yunus|Amrtya/;
  const lampGrid = new Grid(20);
  const banners = [];
  let bannerN = 0;
  for (const rd of vehRoads) {
    const L = polyLength(rd.pts);
    if (rd.type === 'service' && !rd.name && L < 45) continue;
    const step = rd.type === 'primary' ? 28 : 24;
    let i = hashStr(rd.pts[0].join()) % 2;
    let k = 0;
    for (const s of along(rd.pts, step, 6 + (hashStr(String(L)) % 10))) {
      i++;
      const side = rd.type === 'primary' ? (i % 2 ? 1 : -1) : i % 2 ? 1 : -1;
      const nx = -s.dz * side, nz = s.dx * side;
      if (nearJunction(s.x, s.z, rd.w / 2 + 6)) continue;
      let x = 0, z = 0, okL = false;
      for (const sh of [0, 3, -3, 6, -6]) {
        for (const off of [rd.w / 2 + 0.75, rd.w / 2 + 3.3]) {
          x = s.x + s.dx * sh + nx * off; z = s.z + s.dz * sh + nz * off;
          if (nearOtherRoad(x, z, rd, 2.5) || nearJunction(x, z, rd.w / 2 + 4)) continue;
          if (onRoad(x, z, 0.25, true) || inBuilding(x, z, 0.8) || inWater(x, z, 0.5) || nearTree(x, z, 0.3) || taken(x, z, 0.3)) continue;
          okL = true; break;
        }
        if (okL) break;
      }
      if (!okL) continue;
      let close = false; for (const q of lampGrid.query(x, z, 12)) if (Math.hypot(q[0] - x, q[1] - z) < 12) close = true;
      if (close) continue;
      lampGrid.insertBox([x, z], x, z, x, z);
      const ry = yawTo(-nx, -nz);
      const m = M(x, 0, z, ry);
      put(lamp.solid, m, true); putGlow(lamp.lens, m);
      const hx = x - nx * 1.9, hz = z - nz * 1.9;
      glowPts.push(hx, 7.55, hz);
      poolGeos.push(new THREE.PlaneGeometry(11, 11).rotateX(-Math.PI / 2).translate(hx, 0.13, hz));
      collider(x, z, 0.25);
      count('lamps', 1, x, z);
      // fest banners on every third lamp along the named avenues
      if (rd.name && AVENUES.test(rd.name) && k++ % 3 === 1 && bannerN < 48) banners.push({ x, z, nx, nz, v: bannerN++ });
    }
  }
  const bannerItems = [
    sign.item('ban-riv0', 192, 576, drawBanner('riviera', 0)), sign.item('ban-grv0', 192, 576, drawBanner('gravitas', 0)),
    sign.item('ban-riv1', 192, 576, drawBanner('riviera', 1)), sign.item('ban-grv1', 192, 576, drawBanner('gravitas', 1)),
  ];
  const bracket = merge([bar([0, 3.55, 0], [0, 3.55, 0.85], 0.025, '#7b848b'), bar([0, 5.95, 0], [0, 5.95, 0.85], 0.025, '#7b848b')]);
  for (const b of banners) {
    const ry = yawTo(-b.nx, -b.nz);
    put(bracket, M(b.x, 0, b.z, ry), true);
    const cx = b.x - b.nx * 0.46, cz = b.z - b.nz * 0.46;
    const it = bannerItems[b.v % 4];
    // banner plane contains the bracket: faces along the road both ways
    const fx = -b.nz, fz = b.nx;
    sign.quad(it, 0.74, 2.22, M(cx + fx * 0.012, 4.75, cz + fz * 0.012, yawTo(fx, fz)));
    sign.quad(it, 0.74, 2.22, M(cx - fx * 0.012, 4.75, cz - fz * 0.012, yawTo(-fx, -fz)));
    count('banners', 1, b.x, b.z);
  }

  // ================================================================ 2. street-name signs
  const FIX = { 'Amrtya Sen Avenue': 'Amartya Sen Avenue' };
  const signPole = merge([C(0.045, 0.045, 3.0, 6, '#59606a', 0, 1.5, 0), C(0.06, 0.06, 0.1, 6, '#59606a', 0, 3.02, 0)]);
  const placedSigns = [];
  for (const rd of vehRoads) {
    if (!rd.name || /hostel road|katpadi/i.test(rd.name)) continue;
    const name = FIX[rd.name] || rd.name;
    const cands = [];
    rd.pts.forEach((p, i) => {
      const end = i === 0 || i === rd.pts.length - 1, d = deg2.get(nk(p)) || 0;
      if (!(end || d >= 3)) return;
      const nb = rd.pts[i === rd.pts.length - 1 ? i - 1 : i + 1];
      cands.push({ p, nb });
      if (!end) cands.push({ p, nb: rd.pts[i - 1] });
    });
    for (const { p, nb } of cands) {
      if (placedSigns.some((s) => s.name === name && Math.hypot(s.x - p[0], s.z - p[1]) < 45)) continue;
      const L = Math.hypot(nb[0] - p[0], nb[1] - p[1]); if (L < 1) continue;
      const dx = (nb[0] - p[0]) / L, dz = (nb[1] - p[1]) / L;
      let done = false;
      for (const a of [Math.min(L * 0.5, 7.5), Math.min(L * 0.5, 11), 4.5]) {
        for (const side of [1, -1]) {
          const nx = -dz * side, nz = dx * side, off = rd.w / 2 + 1.15;
          const x = p[0] + dx * a + nx * off, z = p[1] + dz * a + nz * off;
          if (!free(x, z, 0.4)) continue;
          const t = textTex(name, { font: `700 60px ${SANS}`, color: '#ffffff', bg: '#17663f', border: '#ffffff', pad: 30, h: 96 });
          const it = sign.item('st-' + name, t.tex.image.width, t.tex.image.height, drawCanvas(t.tex.image));
          const h = 0.4, w = Math.min(2.6, h * t.aspect);
          put(signPole, M(x, 0, z), true);
          put(merge([B(w + 0.06, h + 0.06, 0.05, '#e9e9e4', 0, 0, 0)]), M(x, 2.72, z, yawTo(nx, nz)), true);
          sign.quad(it, w, h, M(x + nx * 0.03, 2.72, z + nz * 0.03, yawTo(nx, nz)));
          sign.quad(it, w, h, M(x - nx * 0.03, 2.72, z - nz * 0.03, yawTo(-nx, -nz)));
          collider(x, z, 0.12);
          placedSigns.push({ name, x, z });
          count('streetSigns', 1, x, z);
          done = true; break;
        }
        if (done) break;
      }
    }
  }

  // ================================================================ 3. zebra crossings
  const zebras = [];
  const zebraBar = (x, z, dx, dz, len, wid) => zebraGeos.push(new THREE.PlaneGeometry(wid, len).rotateX(-Math.PI / 2).rotateY(yawTo(dx, dz)).translate(x, 0.09, z));
  for (const fw of footRoads) {
    if (fw.type === 'steps') continue;
    const FL = polyLength(fw.pts);
    let acc = 0;
    for (let i = 1; i < fw.pts.length; i++) {
      const a = fw.pts[i - 1], b = fw.pts[i], segL = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const rd of vehRoads) {
        if (rd.type === 'primary') continue;
        for (let j = 1; j < rd.pts.length; j++) {
          const c = rd.pts[j - 1], d = rd.pts[j];
          const rX = b[0] - a[0], rZ = b[1] - a[1], sX = d[0] - c[0], sZ = d[1] - c[1];
          const den = rX * sZ - rZ * sX; if (Math.abs(den) < 1e-9) continue;
          const t = ((c[0] - a[0]) * sZ - (c[1] - a[1]) * sX) / den, u = ((c[0] - a[0]) * rZ - (c[1] - a[1]) * rX) / den;
          if (t < 0 || t > 1 || u < 0 || u > 1) continue;
          const x = a[0] + rX * t, z = a[1] + rZ * t, s = acc + t * segL;
          if (s < rd.w / 2 + 1.5 || FL - s < rd.w / 2 + 1.5) continue; // footway must carry on across the road
          if (zebras.some((q) => Math.hypot(q[0] - x, q[1] - z) < 9)) continue;
          if (nearOtherRoad(x, z, rd, 1.5)) continue;
          const sl = Math.hypot(sX, sZ), dx = sX / sl, dz = sZ / sl;
          zebras.push([x, z]);
          for (let o = -rd.w / 2 + 0.55; o <= rd.w / 2 - 0.5; o += 0.9) zebraBar(x - dz * o, z + dx * o, dx, dz, 3.0, 0.5);
          count('zebras', 1, x, z);
        }
      }
      acc += segL;
    }
  }

  // ================================================================ plates
  const nextPlate = plateGen(rng(4517));
  const plateItems = [];
  const plateItem = () => {
    if (plateItems.length < 400) { const txt = nextPlate(); plateItems.push(plates.item('p' + plateItems.length + txt, 204, 48, drawPlate(txt))); }
    return plateItems.length < 400 ? plateItems.at(-1) : plateItems[Math.floor(r() * plateItems.length)];
  };

  // ================================================================ 4. two-wheelers & cycles
  const BIKE_COLS = ['#141414', '#1f3f8a', '#a02a24', '#2b6b3a', '#5b5f66', '#6d1f3a', '#0f6d8a', '#d8d8d2'];
  const bikeProtos = BIKE_COLS.map((c, i) => bikeProto(c, i % 3 === 0));
  const SCOOT_COLS = ['#f2f2ee', '#1c1c1c', '#b51f2a', '#2a4fa0', '#8d9399', '#e3c15a', '#3c7d5a', '#5a2a6d'];
  const scootProtos = SCOOT_COLS.map(scooterProto), motoProtos = SCOOT_COLS.map(motorbikeProto);
  const rail = (n) => merge([B(n, 0.05, 0.05, '#8c9399', 0, 0.42, 0), B(0.05, 0.42, 0.05, '#8c9399', -n / 2, 0.21, 0), B(0.05, 0.42, 0.05, '#8c9399', n / 2, 0.21, 0)]);

  // a row of two-wheelers centred at (x,z), running along (ux,uz), noses facing (fx,fz)
  function twoWheelerRow(x, z, ux, uz, fx, fz, n, kind, opts = {}) {
    const sp = kind === 'cycle' ? 0.68 : 1.0;
    const placed = [];
    for (let k = 0; k < n; k++) {
      const o = (k - (n - 1) / 2) * sp;
      const px = x + ux * o, pz = z + uz * o;
      if (!free(px, pz, 0.3, { foot: !opts.allowFoot, roads: !opts.allowRoad })) continue;
      if (r() < (opts.gaps ?? 0.12)) { placed.push(null); continue; }
      const ry = yawTo(fx, fz) + (r() - 0.5) * 0.12;
      if (kind === 'cycle') { put(bikeProtos[Math.floor(r() * bikeProtos.length)], M(px, 0, pz, ry)); count('cycles'); }
      else {
        const moto = r() < 0.4;
        const lean = (moto ? 0.1 : 0.07) * (r() < 0.5 ? 1 : -1);
        const m = M(px, 0, pz, ry, 0, lean);
        put((moto ? motoProtos : scootProtos)[Math.floor(r() * SCOOT_COLS.length)], m);
        // rear plate
        const pm = M(0, moto ? 0.7 : 0.62, moto ? -0.97 : -0.79, Math.PI); pm.premultiply(m);
        plates.quad(plateItem(), 0.3, 0.07, pm);
        count(moto ? 'motorbikes' : 'scooters');
      }
      placed.push([px, pz]);
    }
    const got = placed.filter(Boolean);
    if (!got.length) return 0;
    for (const p of got) claim(p[0], p[1], 0.35);
    // one collider per pair keeps the grid light
    for (let k = 0; k < got.length; k += 2) world.addCircleCollider(got[k][0], got[k][1], 0.45);
    if (kind === 'cycle') put(rail(got.length * sp + 0.3), M(x, 0, z, yawTo(ux, uz) - Math.PI / 2));
    return got.length;
  }
  // orientation helper: the nearest building edge or road around a point
  function alignAt(x, z) {
    let best = null, bd = 30;
    for (const b of world.buildingGrid.query(x, z, 30)) for (let i = 0; i < b.pts.length; i++) {
      const p = b.pts[i], q = b.pts[(i + 1) % b.pts.length]; const c = closestOnSeg(x, z, p[0], p[1], q[0], q[1]); const d = Math.sqrt(c[3]);
      if (d < bd) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; bd = d; best = { ux: (q[0] - p[0]) / L, uz: (q[1] - p[1]) / L, cx: c[0], cz: c[1], b }; }
    }
    for (const rd of world.roadGrid.query(x, z, 20)) for (let i = 1; i < rd.pts.length; i++) {
      const p = rd.pts[i - 1], q = rd.pts[i]; const c = closestOnSeg(x, z, p[0], p[1], q[0], q[1]); const d = Math.sqrt(c[3]) - rd.w / 2;
      if (d < bd) { const L = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; bd = d; best = { ux: (q[0] - p[0]) / L, uz: (q[1] - p[1]) / L, cx: c[0], cz: c[1], rd }; }
    }
    if (!best) return { ux: 1, uz: 0, fx: 0, fz: 1 };
    // noses point toward the edge/road we aligned to
    let fx = -best.uz, fz = best.ux;
    if ((best.cx - x) * fx + (best.cz - z) * fz < 0) { fx = -fx; fz = -fz; }
    return { ux: best.ux, uz: best.uz, fx, fz };
  }
  const nearFree = (x, z, rad, opts) => {
    if (free(x, z, rad, opts)) return [x, z];
    for (let ring = 1.5; ring <= 12; ring += 1.5) for (let a = 0; a < 8; a++) { const px = x + Math.cos(a * 0.785 + ring) * ring, pz = z + Math.sin(a * 0.785 + ring) * ring; if (free(px, pz, rad, opts)) return [px, pz]; }
    return null;
  };
  for (const p of data.pois.filter((q) => q.kind === 'bicycle_parking')) {
    const o = alignAt(p.x, p.z);
    const s = nearFree(p.x, p.z, 1.0, { trees: false });
    if (!s) continue;
    const n = 9 + Math.floor(r() * 6);
    twoWheelerRow(s[0], s[1], o.ux, o.uz, o.fx, o.fz, n, 'cycle');
    if (r() < 0.6) { // a second row of scooters / bikes behind
      const bx = s[0] - o.fx * 2.6, bz = s[1] - o.fz * 2.6;
      twoWheelerRow(bx, bz, o.ux, o.uz, -o.fx, -o.fz, 5 + Math.floor(r() * 5), 'motor');
    }
    count('cycleStands', 1, s[0], s[1]);
  }

  // ================================================================ 5. parked cars in parking areas
  const CAR_COLS = [['#f1f1ee', 34], ['#b9bdc1', 18], ['#6b7076', 12], ['#a8221d', 9], ['#1d1f22', 7], ['#21478c', 8], ['#8a7a5e', 5], ['#5e1a24', 4], ['#e3e1d6', 3]];
  const carCol = () => { let u = r() * 100; for (const [c, w] of CAR_COLS) { if ((u -= w) < 0) return c; } return '#f1f1ee'; };
  const carProtos = new Map();
  const getCar = (kind, col) => { const k = kind + col; if (!carProtos.has(k)) carProtos.set(k, carProto(kind, col)); return carProtos.get(k); };
  const maxCars = Math.round(300 * quality);
  let nCars = 0;
  for (const a of data.areas.filter((q) => q.kind === 'parking' && !q.outside)) {
    const R = minRect(a.pts), ux = Math.cos(R.ang), uz = Math.sin(R.ang), vx = -Math.sin(R.ang), vz = Math.cos(R.ang);
    const at = (u, v) => [R.cx + ux * u + vx * v, R.cz + uz * u + vz * v];
    const rows = [];
    let v = -R.h / 2 + 0.6, ph = 0;
    while (v + 4.8 <= R.h / 2 - 0.3) { rows.push({ vc: v + 2.4, face: ph % 2 === 0 ? -1 : 1 }); v += 4.8; if (ph % 2 === 0) v += 6; ph++; }
    rows.forEach((row, ri) => {
      const motorRow = rows.length > 3 && ri % 4 === 3;
      if (motorRow) {
        // dense two-wheeler row
        for (let u = -R.w / 2 + 3; u < R.w / 2 - 3; u += 9) {
          const [x, z] = at(u + 4, row.vc + row.face * 0.8);
          if (!pointInPoly(x, z, a.pts)) continue;
          twoWheelerRow(x, z, ux, uz, vx * row.face, vz * row.face, 7, 'motor', { gaps: 0.3 });
        }
        return;
      }
      for (let u = -R.w / 2 + 1.5; u <= R.w / 2 - 1.5; u += 2.6) {
        const [x, z] = at(u, row.vc);
        const fx = vx * row.face, fz = vz * row.face;
        const corners = [[-1.0, -2.3], [1.0, -2.3], [-1.0, 2.3], [1.0, 2.3]].map(([cu, cv]) => at(u + cu, row.vc + cv));
        if (!corners.every((c) => pointInPoly(c[0], c[1], a.pts))) continue;
        if (inBuilding(x, z, 2.4) || onRoad(x, z, 1.2, false) || nearTree(x, z, 1.4) || taken(x, z, 1.6) || inWater(x, z)) continue;
        // bay lines either side
        for (const side of [-1.3, 1.3]) { const [lx, lz] = at(u + side, row.vc); zebraGeos.push(new THREE.PlaneGeometry(0.1, 4.8).rotateX(-Math.PI / 2).rotateY(yawTo(fx, fz)).translate(lx, 0.085, lz)); }
        if (r() > 0.8 || nCars >= maxCars) continue;
        const kind = r() < 0.45 ? 'hatch' : r() < 0.6 ? 'sedan' : 'suv';
        const k = CAR_KINDS[kind];
        const ry = yawTo(fx, fz) + (r() - 0.5) * 0.06;
        const cx = x - fx * (2.3 - k.L / 2 - 0.15), cz = z - fz * (2.3 - k.L / 2 - 0.15); // pulled up to the kerb end
        const m = M(cx, 0, cz, ry);
        put(getCar(kind, carCol()), m);
        const pi = plateItem(), by = 0.28 + k.bh / 2;
        const f = M(0, 0.4, k.L / 2 + 0.065); f.premultiply(m); plates.quad(pi, 0.52, 0.12, f);
        const b = M(0, by + 0.02, -k.L / 2 - 0.025, Math.PI); b.premultiply(m); plates.quad(pi, 0.52, 0.12, b);
        world.addCircleCollider(cx + fx * 1.1, cz + fz * 1.1, 1.0); world.addCircleCollider(cx - fx * 1.1, cz - fz * 1.1, 1.0);
        claim(cx, cz, 2.2);
        nCars++; count('cars', 1, cx, cz);
      }
    });
  }

  // ================================================================ 6. benches, bins, coolers, notice boards, booths, bus shelter
  const benches = [benchProto(0), benchProto(1), benchProto(2)];
  const binPair = merge([
    C(0.27, 0.23, 0.86, 10, '#2f8f46', -0.36, 0.43, 0), C(0.29, 0.29, 0.07, 10, '#246f37', -0.36, 0.89, 0),
    C(0.27, 0.23, 0.86, 10, '#2463b5', 0.36, 0.43, 0), C(0.29, 0.29, 0.07, 10, '#1b4d8f', 0.36, 0.89, 0),
    B(1.0, 0.06, 0.06, '#6f767c', 0, 0.62, -0.2), B(0.05, 0.62, 0.05, '#6f767c', 0, 0.31, -0.2),
  ]);
  const wetIt = sign.item('wet', 192, 72, drawLabel('WET WASTE', '#2f8f46')), dryIt = sign.item('dry', 192, 72, drawLabel('DRY WASTE', '#2463b5'));
  const addBins = (x, z, fx, fz) => {
    if (!free(x, z, 0.75)) return false;
    const ry = yawTo(fx, fz), m = M(x, 0, z, ry);
    put(binPair, m);
    for (const [lx, it] of [[-0.36, wetIt], [0.36, dryIt]]) { const q = M(lx, 0.62, 0.262, 0, -0.08); q.premultiply(m); sign.quad(it, 0.4, 0.15, q); }
    collider(x, z, 0.7); count('binPairs', 1, x, z);
    return true;
  };
  const coolerP = merge([
    B(1.6, 0.18, 1.05, '#a59e92', 0, 0.09, 0.05), B(1.2, 1.2, 0.6, '#c9ced3', 0, 0.78, -0.1), B(1.24, 0.06, 0.64, '#9aa1a8', 0, 1.41, -0.1),
    B(1.0, 0.05, 0.2, '#7d838a', 0, 0.5, 0.3), ...[-0.35, 0, 0.35].map((x) => C(0.022, 0.022, 0.14, 5, '#8a8f95', x, 0.95, 0.24, 0, Math.PI / 2)),
    B(0.05, 1.1, 0.05, '#555b61', -0.62, 1.95, -0.38), B(0.05, 1.1, 0.05, '#555b61', 0.62, 1.95, -0.38), B(1.36, 0.4, 0.04, '#1f5fa8', 0, 2.3, -0.38),
  ]);
  const waterIt = sign.item('water', 384, 112, drawLabel('DRINKING WATER', '#1f5fa8', '#fff', 'குடிநீர் · RO PURIFIED'));
  const addCooler = (x, z, fx, fz) => {
    if (!free(x, z, 0.95)) return false;
    const m = M(x, 0, z, yawTo(fx, fz)); put(coolerP, m);
    const q = M(0, 2.3, -0.355); q.premultiply(m); sign.quad(waterIt, 1.3, 0.38, q);
    const q2 = M(0, 2.3, -0.405, Math.PI); q2.premultiply(m); sign.quad(waterIt, 1.3, 0.38, q2);
    collider(x, z, 0.85); count('coolers', 1, x, z); return true;
  };
  const noticeP = merge([B(0.08, 2.15, 0.08, '#5b4632', -1.2, 1.07, 0), B(0.08, 2.15, 0.08, '#5b4632', 1.2, 1.07, 0), B(2.5, 1.36, 0.07, '#5b4632', 0, 1.5, -0.01), B(2.7, 0.06, 0.4, '#7a2f22', 0, 2.22, 0.05, 0, 0.1)]);
  const noticeIts = [0, 1, 2].map((v) => sign.item('notice' + v, 480, 256, drawNotice(v)));
  const addNotice = (x, z, fx, fz) => {
    if (!free(x, z, 1.3)) return false;
    const m = M(x, 0, z, yawTo(fx, fz)); put(noticeP, m);
    const q = M(0, 1.5, 0.03); q.premultiply(m); sign.quad(noticeIts[Math.floor(r() * 3)], 2.4, 1.28, q);
    collider(x - 1.1 * Math.cos(yawTo(fx, fz)), z + 1.1 * Math.sin(yawTo(fx, fz)), 0.2); collider(x + 1.1 * Math.cos(yawTo(fx, fz)), z - 1.1 * Math.sin(yawTo(fx, fz)), 0.2);
    count('noticeBoards', 1, x, z); return true;
  };
  const boothSolid = merge([
    B(2.3, 0.16, 2.3, '#8d877b', 0, 0.08, 0), B(2.0, 2.5, 2.0, '#efe6cf', 0, 1.33, 0), B(2.7, 0.2, 2.7, '#2f5d8a', 0, 2.68, 0),
    B(0.84, 1.95, 0.05, '#6b4a2f', -0.5, 1.13, 1.01), B(1.7, 0.42, 0.06, '#1e3a5f', 0, 3.0, 0.95),
  ]);
  const boothGlass = merge([B(2.04, 0.78, 1.2, '#3d4a55', 0, 1.65, 0.1), B(1.2, 0.78, 2.04, '#3d4a55', 0.2, 1.65, 0), B(0.6, 0.06, 0.1, '#f4efe2', 0, 2.52, 1.02)]);
  const secIt = sign.item('security', 384, 96, drawLabel('SECURITY', '#1e3a5f', '#fff'));
  const addBooth = (x, z, fx, fz) => {
    if (!free(x, z, 1.5, { trees: true })) return false;
    const m = M(x, 0, z, yawTo(fx, fz)); put(boothSolid, m, true); putGlow(boothGlass, m);
    poolGeos.push(new THREE.PlaneGeometry(6, 6).rotateX(-Math.PI / 2).translate(x + fx * 1.6, 0.13, z + fz * 1.6));
    const q = M(0, 3.0, 0.985); q.premultiply(m); sign.quad(secIt, 1.6, 0.36, q);
    const q2 = M(0, 3.0, 0.915, Math.PI); q2.premultiply(m); sign.quad(secIt, 1.6, 0.36, q2);
    collider(x, z, 1.45); count('booths', 1, x, z); return true;
  };
  // boom barrier: post at the kerb, red-white boom raised
  const boomP = (() => {
    const parts = [B(0.34, 1.05, 0.34, '#e9e2cf', 0, 0.52, 0), B(0.4, 0.12, 0.4, '#c9302c', 0, 1.1, 0)];
    const a = 1.2; for (let i = 0; i < 6; i++) { const L = 0.8, d = 0.25 + i * L + L / 2; parts.push(B(L, 0.09, 0.07, i % 2 ? '#f4f4f0' : '#d0302b', Math.cos(a) * d, 1.02 + Math.sin(a) * d, 0, 0, 0, a)); }
    return merge(parts);
  })();

  // footway benches (+ a bin pair at every third)
  let bi = 0;
  for (const fw of footRoads) {
    if (fw.type === 'steps' || fw.type === 'path') continue;
    let side = 1;
    for (const s of along(fw.pts, 34, 12)) {
      side = -side;
      if (r() > 0.72) continue;
      const nx = -s.dz * side, nz = s.dx * side, off = fw.w / 2 + 0.75;
      const x = s.x + nx * off, z = s.z + nz * off;
      if (!free(x, z, 0.95, { trees: true }) || nearJunction(x, z, 8)) continue;
      put(benches[bi % 3], M(x, 0, z, yawTo(-nx, -nz)));
      collider(x - s.dx * 0.55, z - s.dz * 0.55, 0.45); collider(x + s.dx * 0.55, z + s.dz * 0.55, 0.45);
      count('benches');
      if (bi++ % 3 === 0) addBins(x + s.dx * 1.9, z + s.dz * 1.9, -nx, -nz);
    }
  }
  // lawn benches: around the edge of campus lawns, facing in
  for (const a of data.areas.filter((q) => q.kind === 'grass' && !q.outside)) {
    const ring = [...a.pts, a.pts[0]];
    const L = polyLength(ring);
    if (L < 60) continue;
    let n = 0;
    for (const s of along(ring, 26, 8)) {
      if (n >= 6) break;
      for (const sd of [1, -1]) {
        const nx = -s.dz * sd, nz = s.dx * sd;
        const x = s.x + nx * 1.3, z = s.z + nz * 1.3;
        if (!pointInPoly(x, z, a.pts)) continue;
        if (r() < 0.35 || !free(x, z, 1.0)) break;
        put(benches[(bi++) % 3], M(x, 0, z, yawTo(nx, nz)));
        collider(x - s.dx * 0.55, z - s.dz * 0.55, 0.45); collider(x + s.dx * 0.55, z + s.dz * 0.55, 0.45);
        count('benches'); n++;
        break;
      }
    }
  }

  // building entrances: coolers + notice boards (academic), booths + bikes (hostels), bins everywhere
  for (const b of world.named) {
    const e = b.entrance; if (!e) continue;
    const cat = b.meta?.cat || '';
    const ax = -e.nz, az = e.nx; // along the façade
    const pw = Math.min(10, e.len * 0.4) / 2;
    const spot = (along, out) => [e.mx + ax * along + e.nx * out, e.mz + az * along + e.nz * out];
    const hostel = cat.startsWith('hostel');
    const academic = cat === 'academic' || cat === 'landmark' || (b.kind === 'university' || b.kind === 'college');
    if (!hostel && !academic && cat !== 'services' && cat !== 'sports') continue;
    if (/construction/i.test(b.display)) continue;
    const sides = r() < 0.5 ? [1, -1] : [-1, 1];
    if (academic) {
      for (const d of [pw + 2.2, pw + 4, pw + 6.5]) { const [x, z] = spot(sides[0] * d, 1.4); if (addCooler(x, z, e.nx, e.nz)) break; }
      for (const d of [pw + 3, pw + 6, pw + 9]) { const [x, z] = spot(sides[1] * d, 1.6); if (addNotice(x, z, e.nx, e.nz)) break; }
      for (const d of [pw + 1.2, pw + 8.5]) { const [x, z] = spot(sides[1] * d, 1.2); if (addBins(x, z, e.nx, e.nz)) break; }
      if (r() < 0.75) { // staff / day-scholar two-wheelers along the façade
        const [x, z] = spot(sides[0] * (pw + 12 + r() * 4), 3.2);
        twoWheelerRow(x, z, ax, az, -e.nx, -e.nz, 5 + Math.floor(r() * 6), 'motor');
      }
    } else if (hostel) {
      for (const d of [pw + 2.5, pw + 4.5, pw + 7]) { const [x, z] = spot(sides[0] * d, 3.5); if (addBooth(x, z, ax * -sides[0], az * -sides[0])) break; }
      for (const d of [pw + 1.2, pw + 3]) { const [x, z] = spot(sides[1] * d, 1.2); if (addBins(x, z, e.nx, e.nz)) break; }
      if (r() < 0.45) { const [x, z] = spot(sides[1] * (pw + 8 + r() * 4), 2.6); twoWheelerRow(x, z, ax, az, -e.nx, -e.nz, 5 + Math.floor(r() * 6), r() < 0.5 ? 'cycle' : 'motor'); }
      if (cat === 'hostel-men' || cat === 'hostel-women') for (const d of [pw + 6, pw + 10]) { const [x, z] = spot(sides[1] * d, 1.4); if (addCooler(x, z, e.nx, e.nz)) break; }
    } else {
      for (const d of [pw + 1.2, pw + 3]) { const [x, z] = spot(sides[1] * d, 1.2); if (addBins(x, z, e.nx, e.nz)) break; }
    }
  }
  // the main gate for the hostels (security point POI) and the Main Gate itself: booth + raised boom barrier
  const gatePois = data.pois.filter((p) => /security point/i.test(p.name || ''));
  const mainGate = world.named.find((b) => /main gate/i.test(b.display || ''));
  if (mainGate) gatePois.push({ x: mainGate.c[0], z: mainGate.c[1] - 12 });
  for (const p of gatePois) {
    let best = null, bd = 40;
    for (const rd of world.roadGrid.query(p.x, p.z, 40)) { if (!VEH.has(rd.type) && rd.type !== 'pedestrian') continue; const d = distToPolyline(p.x, p.z, rd.pts); if (d < bd) { bd = d; best = rd; } }
    if (!best) continue;
    let c = null, cd = Infinity, dir = null;
    for (let i = 1; i < best.pts.length; i++) { const a = best.pts[i - 1], q = best.pts[i]; const cc = closestOnSeg(p.x, p.z, a[0], a[1], q[0], q[1]); if (cc[3] < cd) { cd = cc[3]; c = cc; const L = Math.hypot(q[0] - a[0], q[1] - a[1]); dir = [(q[0] - a[0]) / L, (q[1] - a[1]) / L]; } }
    for (const sd of [1, -1]) {
      const nx = -dir[1] * sd, nz = dir[0] * sd;
      const bx = c[0] + nx * (best.w / 2 + 0.45), bz = c[1] + nz * (best.w / 2 + 0.45);
      if (inBuilding(bx, bz, 0.3)) continue;
      put(boomP, M(bx, 0, bz, Math.atan2(nz, -nx)), true);
      collider(bx, bz, 0.25);
      for (const a of [3.2, -3.2, 5, -5]) { const x = bx + nx * 2 + dir[0] * a, z = bz + nz * 2 + dir[1] * a; if (addBooth(x, z, -nx, -nz)) break; }
      count('boomBarriers', 1, bx, bz); break;
    }
  }

  // bus shelter at the VIT bus stop on Katpadi Road
  for (const p of data.pois.filter((q) => q.kind === 'bus_stop')) {
    let best = null, bd = 50, c = null, dir = null;
    for (const rd of world.roadGrid.query(p.x, p.z, 50)) {
      if (!VEH.has(rd.type)) continue;
      for (let i = 1; i < rd.pts.length; i++) { const a = rd.pts[i - 1], q = rd.pts[i]; const cc = closestOnSeg(p.x, p.z, a[0], a[1], q[0], q[1]); const d = Math.sqrt(cc[3]) - rd.w / 2; if (d < bd) { bd = d; best = rd; c = cc; const L = Math.hypot(q[0] - a[0], q[1] - a[1]); dir = [(q[0] - a[0]) / L, (q[1] - a[1]) / L]; } }
    }
    if (!best) continue;
    let nx = -dir[1], nz = dir[0];
    if ((p.x - c[0]) * nx + (p.z - c[1]) * nz < 0) { nx = -nx; nz = -nz; }
    const off = best.w / 2 + 2.6;
    const x = c[0] + nx * off, z = c[1] + nz * off;
    const ry = yawTo(-nx, -nz); // open side faces the road
    const m = M(x, 0, z, ry);
    const shelter = merge([
      B(6.6, 0.15, 2.5, '#9a9488', 0, 0.075, 0),
      ...[[-2.9, 0.85], [2.9, 0.85], [-2.9, -0.85], [2.9, -0.85]].map(([px, pz]) => B(0.1, 2.6, 0.1, '#55606a', px, 1.4, pz)),
      B(6.5, 0.12, 2.3, '#2a6fb0', 0, 2.72, 0.05, 0, 0.05), B(6.0, 1.7, 0.05, '#9cc0d4', 0, 1.45, -0.88), B(6.0, 0.08, 0.08, '#55606a', 0, 2.32, -0.88),
      B(4.6, 0.07, 0.42, '#7a5232', 0, 0.48, -0.5), B(0.08, 0.45, 0.35, '#55606a', -2, 0.24, -0.5), B(0.08, 0.45, 0.35, '#55606a', 2, 0.24, -0.5),
      B(3.4, 0.5, 0.08, '#14427a', 0, 3.1, 1.0), B(0.06, 0.4, 0.06, '#55606a', -1.2, 2.86, 1.0), B(0.06, 0.4, 0.06, '#55606a', 1.2, 2.86, 1.0),
    ]);
    put(shelter, m, true);
    putGlow(merge([B(3.2, 0.05, 0.1, '#f2f6ff', 0, 2.6, 0.1)]), m);
    poolGeos.push(new THREE.PlaneGeometry(9, 9).rotateX(-Math.PI / 2).translate(x, 0.13, z));
    const busIt = sign.item('busstop', 512, 80, drawLabel('VIT  ·  BUS STOP', '#14427a', '#fff'));
    const q = M(0, 3.1, 1.045); q.premultiply(m); sign.quad(busIt, 3.3, 0.48, q);
    const q2 = M(0, 3.1, 0.955, Math.PI); q2.premultiply(m); sign.quad(busIt, 3.3, 0.48, q2);
    for (const a of [-2.9, -1, 1, 2.9]) { const [wx, , wz] = W(a, 0, -0.85, x, z, ry); collider(wx, wz, 0.35); }
    claim(x, z, 3.4);
    const [bx, , bz] = W(4.3, 0, -0.4, x, z, ry); addBins(bx, bz, -nx, -nz);
    count('busShelters', 1, x, z);
  }

  // ================================================================ 7. hoardings near the main gate, TT and SJT
  const hoardIts = { riviera: sign.item('hoard-riv', 1024, 480, drawHoarding('riviera')), gravitas: sign.item('hoard-grv', 1024, 480, drawHoarding('gravitas')) };
  const hoardP = merge([B(0.22, 4.6, 0.22, '#5a6168', -2.6, 2.3, -0.12), B(0.22, 4.6, 0.22, '#5a6168', 2.6, 2.3, -0.12), B(7.3, 3.5, 0.12, '#8a9097', 0, 4.0, 0), B(0.12, 3.0, 0.1, '#5a6168', -2.6, 4.0, -0.1), B(0.12, 3.0, 0.1, '#5a6168', 2.6, 4.0, -0.1), B(7.0, 0.1, 0.1, '#5a6168', 0, 4.0, -0.1), B(7.3, 0.08, 0.5, '#3b4046', 0, 2.24, 0.2)]);
  const hoardLamp = merge([B(0.4, 0.08, 0.2, '#f6f1e0', -2, 5.85, 0.45), B(0.4, 0.08, 0.2, '#f6f1e0', 2, 5.85, 0.45)]);
  const hoardArm = merge([bar([-2, 5.75, 0.06], [-2, 5.85, 0.45], 0.02, '#333'), bar([2, 5.75, 0.06], [2, 5.85, 0.45], 0.02, '#333')]);
  for (const [ax, az, kind] of [[-445, 372, 'riviera'], [-40, 175, 'gravitas'], [-330, 225, 'riviera'], [360, 150, 'gravitas']]) {
    // face the closest vehicular road
    let best = null, bd = 60, c = null;
    for (const rd of world.roadGrid.query(ax, az, 60)) { if (!VEH.has(rd.type)) continue; for (let i = 1; i < rd.pts.length; i++) { const a = rd.pts[i - 1], q = rd.pts[i]; const cc = closestOnSeg(ax, az, a[0], a[1], q[0], q[1]); const d = Math.sqrt(cc[3]); if (d < bd) { bd = d; best = rd; c = cc; } } }
    if (!best) continue;
    let fx = c[0] - ax, fz = c[1] - az; const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const ok = (x, z) => free(x, z, 3.0, { trees: true }) && free(x + fz * 2.5, z - fx * 2.5, 0.6) && free(x - fz * 2.5, z + fx * 2.5, 0.6);
    let s = null;
    for (const back of [best.w / 2 + 5, best.w / 2 + 8, best.w / 2 + 11]) for (const sl of [0, 6, -6, 12, -12]) { if (s) break; const x = c[0] - fx * back + fz * sl, z = c[1] - fz * back - fx * sl; if (ok(x, z)) s = [x, z]; }
    if (!s) continue;
    const m = M(s[0], 0, s[1], yawTo(fx, fz));
    put(hoardP, m, true); put(hoardArm, m, true); putGlow(hoardLamp, m);
    const q = M(0, 4.0, 0.065); q.premultiply(m); sign.quad(hoardIts[kind], 7.0, 3.28, q);
    const [l0x, , l0z] = W(-2.6, 0, -0.12, s[0], s[1], yawTo(fx, fz)), [l1x, , l1z] = W(2.6, 0, -0.12, s[0], s[1], yawTo(fx, fz));
    collider(l0x, l0z, 0.25); collider(l1x, l1z, 0.25); claim(s[0], s[1], 3.6);
    count('hoardings', 1, s[0], s[1]);
  }

  // ================================================================ 9. food-stall dressing + shop signs for named POIs
  const SIGN_PAL = [['#c0392b', '#fff'], ['#f2c14e', '#3a1f0b'], ['#1f6fb2', '#fff'], ['#2a8f5a', '#fff'], ['#6d2e8c', '#fff'], ['#e86a1f', '#fff']];
  const UMB = [['#d6332b', '#f4efe6'], ['#1f6fb2', '#f4efe6'], ['#f2b632', '#d6332b'], ['#2a8f5a', '#f4efe6'], ['#e0e0da', '#e86a1f']];
  const CHAIRS = ['#c8312a', '#ecece6', '#2a5db0', '#2e8b57'];
  const tableProtos = UMB.map(([a, b], i) => tableSetProto(a, b, CHAIRS[i % CHAIRS.length]));
  const plainTables = CHAIRS.map((c) => tableSetProto('#fff', '#fff', c, false));
  const menuP = merge([B(0.06, 1.75, 0.06, '#2d2d2d', -0.42, 0.87, 0), B(0.06, 1.75, 0.06, '#2d2d2d', 0.42, 0.87, 0), B(0.98, 1.24, 0.05, '#4a3524', 0, 1.3, -0.01)]);
  const bulbP = merge([B(0.1, 0.14, 0.1, '#fff1cf', 0, 2.0, 0)]);
  const spots = [];
  for (const p of data.pois) if (p.name && (FOOD.has(p.kind) || !['bicycle_parking', 'fountain', 'artwork', 'place', 'parking', 'parking_entrance', 'bus_stop', 'pump', 'toilets', 'fitness_station', 'research_institute'].includes(p.kind))) spots.push({ name: p.name, x: p.x, z: p.z, food: FOOD.has(p.kind), kind: p.kind });
  for (const b of world.named) if (b.meta?.cat === 'food' || /food|bakery|canteen|chillout|cafe/i.test(b.display || '')) spots.push({ name: b.display, x: b.c[0], z: b.c[1], food: true, b, big: b.a > 400 });
  const doneSpots = [];
  let menuV = 0;
  for (const sp of spots) {
    if (doneSpots.some((d) => d.name === sp.name && Math.hypot(d.x - sp.x, d.z - sp.z) < 40)) continue;
    doneSpots.push(sp);
    // find the façade: containing or nearest building within 12 m
    let b = sp.b || inBuilding(sp.x, sp.z, 0);
    let edge = null;
    const cands = b ? [b] : [...world.buildingGrid.query(sp.x, sp.z, 14)];
    let ed = 14;
    for (const bb of cands) for (let i = 0; i < bb.pts.length; i++) {
      const p = bb.pts[i], q = bb.pts[(i + 1) % bb.pts.length], L = Math.hypot(q[0] - p[0], q[1] - p[1]);
      if (L < 3) continue;
      const c = closestOnSeg(sp.x, sp.z, p[0], p[1], q[0], q[1]); let d = Math.sqrt(c[3]);
      let nx = -(q[1] - p[1]) / L, nz = (q[0] - p[0]) / L;
      if (pointInPoly(c[0] + nx * 0.5, c[1] + nz * 0.5, bb.pts)) { nx = -nx; nz = -nz; }
      // prefer façades that open onto a road or path
      const ox = c[0] + nx * 6, oz = c[1] + nz * 6;
      if (inBuilding(ox, oz, 0)) d += 20;
      if (sp.b) { let rd = 60; for (const r2 of world.roadGrid.query(ox, oz, 30)) rd = Math.min(rd, distToPolyline(ox, oz, r2.pts)); d = rd - Math.min(L, 30) * 0.3; }
      if (d < ed || (sp.b && (!edge || d < edge.score))) { ed = d; edge = { x: c[0], z: c[1], nx, nz, L, b: bb, score: d, p, q }; }
    }
    // the sign board
    const pal = SIGN_PAL[hashStr(sp.name) % SIGN_PAL.length];
    const t = textTex(sp.name.toUpperCase(), { font: `800 60px ${SANS}`, color: pal[1], bg: pal[0], border: pal[1], pad: 34, h: 100 });
    const it = sign.item('shop-' + sp.name, t.tex.image.width, t.tex.image.height, drawCanvas(t.tex.image));
    let ax, az, fx, fz;
    if (edge && sp.b && sp.b.meta?.sign) { ax = edge.x; az = edge.z; fx = edge.nx; fz = edge.nz; } // buildings.js already signs it
    else if (edge) {
      // centre the sign on the POI's projection, but keep it on the wall
      const ex = edge.q[0] - edge.p[0], ez = edge.q[1] - edge.p[1], eL = Math.hypot(ex, ez);
      const tt = sp.b ? 0.5 : Math.max(0.15, Math.min(0.85, ((edge.x - edge.p[0]) * ex + (edge.z - edge.p[1]) * ez) / (eL * eL)));
      ax = edge.p[0] + ex * tt; az = edge.p[1] + ez * tt; fx = edge.nx; fz = edge.nz;
      const bh = edge.b.h || 3.4;
      const h = sp.big ? 0.9 : 0.6, w = Math.min(h * t.aspect, eL * 0.8, 9);
      const hh = Math.min(h, w / t.aspect);
      const y = Math.max(2.4, Math.min(bh - hh / 2 - 0.15, sp.big ? 4.2 : 3.1));
      const m = M(ax + fx * 0.08, y, az + fz * 0.08, yawTo(fx, fz));
      put(merge([B(w + 0.1, hh + 0.1, 0.08, '#2b2b2b', 0, 0, -0.03)]), m, true);
      sign.quad(it, w, hh, M(ax + fx * 0.13, y, az + fz * 0.13, yawTo(fx, fz)));
      count('shopSigns', 1, ax, az);
    } else {
      const o = alignAt(sp.x, sp.z); fx = o.fx; fz = o.fz;
      const s = nearFree(sp.x, sp.z, 1.2);
      if (!s) continue;
      ax = s[0]; az = s[1];
      const h = 0.55, w = Math.min(h * t.aspect, 4);
      const m = M(ax, 0, az, yawTo(fx, fz));
      put(merge([B(0.08, 2.9, 0.08, '#333', -w / 2 + 0.1, 1.45, -0.06), B(0.08, 2.9, 0.08, '#333', w / 2 - 0.1, 1.45, -0.06), B(w + 0.1, h + 0.1, 0.06, '#2b2b2b', 0, 2.62, -0.03)]), m);
      const q = M(0, 2.62, 0.005); q.premultiply(m); sign.quad(it, w, h, q);
      const q2 = M(0, 2.62, -0.065, Math.PI); q2.premultiply(m); sign.quad(it, w, h, q2);
      collider(ax, az, 0.5);
      count('shopSigns', 1, ax, az);
    }
    if (!sp.food) continue;
    // tables, a menu board, bins and a cooler out front
    const nT = sp.big ? 8 : sp.kind === 'vending_machine' ? 1 : 3 + Math.floor(r() * 2);
    const umb = r() < 0.75;
    let placed = 0;
    for (let tr = 0; tr < 60 && placed < nT; tr++) {
      const dist = 3.2 + r() * (sp.big ? 11 : 6), ang = (r() - 0.5) * (edge ? 2.4 : 6.28);
      const c = Math.cos(ang), s = Math.sin(ang);
      const dx = fx * c - fz * s, dz = fx * s + fz * c;
      const tx = ax + dx * dist + (r() - 0.5) * 2, tz = az + dz * dist + (r() - 0.5) * 2;
      if (!free(tx, tz, 1.25, { trees: true })) continue;
      if ([0.25, 0.5, 0.75].some((k) => onRoad(ax + (tx - ax) * k, az + (tz - az) * k, 0, false))) continue; // stay on this side of the road
      put(umb ? tableProtos[Math.floor(r() * tableProtos.length)] : plainTables[Math.floor(r() * plainTables.length)], M(tx, 0, tz, r() * 6.28));
      collider(tx, tz, 0.55); claim(tx, tz, 1.25);
      if (umb) { putGlow(bulbP, M(tx, 0, tz)); poolGeos.push(new THREE.PlaneGeometry(5, 5).rotateX(-Math.PI / 2).translate(tx, 0.13, tz)); }
      placed++; count('tables', 1, tx, tz);
    }
    for (const sl of [2.2, -2.2, 3.5, -3.5]) {
      const mx = ax + fx * 1.4 + -fz * sl, mz = az + fz * 1.4 + fx * sl;
      if (!free(mx, mz, 0.55)) continue;
      const mm = M(mx, 0, mz, yawTo(fx, fz)); put(menuP, mm);
      const mi = sign.item('menu-' + sp.name, 240, 300, drawMenu(sp.name, menuV++));
      const q = M(0, 1.3, 0.02); q.premultiply(mm); sign.quad(mi, 0.9, 1.125, q);
      collider(mx, mz, 0.45); count('menuBoards', 1, mx, mz); break;
    }
    for (const sl of [4.5, -4.5, 6.5, -6.5]) if (addBins(ax + fx * 1.2 - fz * sl, az + fz * 1.2 + fx * sl, fx, fz)) break;
    if (sp.big || r() < 0.5) for (const sl of [-6, 6, 8.5, -8.5]) if (addCooler(ax + fx * 1.4 - fz * sl, az + fz * 1.4 + fx * sl, fx, fz)) break;
  }

  // ================================================================ 8. compound walls
  const wallGeos = [];
  // openings in the compound wall that the OSM wall line doesn't know about: the pedestrian gap beside the Main Gate
  // that leads to the face-scan turnstiles (landmarks.js builds the pavilion behind it)
  const WALL_GAPS = [[-443.2, 413.1, 2.7], [-42, 515, 2.3]]; // + Gate 3A (details.js draws its arch)
  function wallLine(pts, H, { pillars = 3.2, gapRoads = true } = {}) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (L < 0.3) continue;
      const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
      const n = Math.max(1, Math.ceil(L / 0.5)), ok = [];
      for (let k = 0; k <= n; k++) {
        const x = a[0] + dx * (L * k / n), z = a[1] + dz * (L * k / n);
        ok.push(!inBuilding(x, z, 0.2) && !(gapRoads && onRoad(x, z, 0.9, true)) && !inWater(x, z) && !WALL_GAPS.some(([gx, gz, gr]) => Math.hypot(x - gx, z - gz) < gr));
      }
      let k0 = -1;
      const flush = (k1) => {
        const s0 = (L * k0) / n, s1 = (L * k1) / n, len = s1 - s0;
        if (len < 0.8) return;
        const cx = a[0] + dx * (s0 + len / 2), cz = a[1] + dz * (s0 + len / 2), ry = Math.atan2(-dz, dx);
        const m = M(cx, 0, cz, ry);
        wallGeos.push(B(len, 0.32, 0.3, '#958a77', 0, 0.16, 0).applyMatrix4(m), B(len, H - 0.32, 0.24, '#efe3c6', 0, 0.32 + (H - 0.32) / 2, 0).applyMatrix4(m), B(len + 0.04, 0.1, 0.38, '#c2ad84', 0, H + 0.05, 0).applyMatrix4(m));
        const np = Math.floor(len / pillars);
        for (let p = 0; p <= np; p++) {
          const o = np ? -len / 2 + (len * p) / np : 0;
          wallGeos.push(B(0.4, H + 0.16, 0.4, '#e6d7b4', o, (H + 0.16) / 2, 0).applyMatrix4(m), B(0.48, 0.08, 0.48, '#b8a27a', o, H + 0.2, 0).applyMatrix4(m));
        }
        for (let s = 0; s <= len; s += 0.6) world.addCircleCollider(a[0] + dx * (s0 + s), a[1] + dz * (s0 + s), 0.28);
        count('wallMetres', Math.round(len));
      };
      for (let k = 0; k <= n; k++) {
        if (ok[k] && k0 < 0) k0 = k;
        if ((!ok[k] || k === n) && k0 >= 0) { flush(ok[k] ? k : k - 1); k0 = -1; }
      }
    }
  }
  for (const w of data.walls) wallLine(w.pts, 2.2);
  // a low compound wall along the campus boundary where it runs beside Katpadi Road
  const mainRoads = [...roads, ...data.context.roads].filter((rd) => rd.type === 'primary');
  // the OSM boundary hugs the carriageway: pull wall vertices into campus so they sit just off the road edge
  const inset = (v, ring) => {
    let best = null;
    for (const rd of mainRoads) for (let i = 1; i < rd.pts.length; i++) {
      const c = closestOnSeg(v[0], v[1], rd.pts[i - 1][0], rd.pts[i - 1][1], rd.pts[i][0], rd.pts[i][1]);
      if (!best || c[3] < best.d2) best = { c, d2: c[3], w: rd.w };
    }
    if (!best) return v;
    const want = best.w / 2 + 2.6, d = Math.sqrt(best.d2);
    if (d >= want) return v;
    let dx = v[0] - best.c[0], dz = v[1] - best.c[1];
    const l = Math.hypot(dx, dz);
    if (l < 1e-3) { dx = 0; dz = -1; } else { dx /= l; dz /= l; }
    if (!pointInPoly(best.c[0] + dx * want, best.c[1] + dz * want, ring)) { dx = -dx; dz = -dz; }
    return [best.c[0] + dx * want, best.c[1] + dz * want];
  };
  for (const ring of data.boundary) {
    const pts = [...ring, ring[0]];
    let run = [];
    const flushRun = () => { if (run.length > 1) wallLine(run, 1.8, { pillars: 2.8 }); run = []; };
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      const near = mainRoads.some((rd) => distToPolyline(mx, mz, rd.pts) < rd.w / 2 + 25) && mainRoads.some((rd) => distToPolyline(a[0], a[1], rd.pts) < rd.w / 2 + 30);
      if (near) { if (!run.length) run.push(inset(a, ring)); run.push(inset(b, ring)); } else flushRun();
    }
    flushRun();
  }

  // ================================================================ build meshes
  const solidMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.05 });
  const meshes = [];
  const nearChunks = [];
  for (const [key, geos] of solid) {
    const mesh = new THREE.Mesh(mergeGeometries(geos), solidMat);
    mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'props-solid-' + key;
    scene.add(mesh); meshes.push(mesh);
    if (key[0] === 'n') { mesh.geometry.computeBoundingSphere(); nearChunks.push({ mesh, c: mesh.geometry.boundingSphere.center, r: mesh.geometry.boundingSphere.radius }); }
  }
  if (wallGeos.length) {
    const wm = new THREE.Mesh(mergeGeometries(wallGeos), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    wm.castShadow = true; wm.receiveShadow = true; wm.name = 'props-walls'; scene.add(wm); meshes.push(wm);
  }
  const lampMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0 });
  if (glowGeos.length) { const gm = new THREE.Mesh(mergeGeometries(glowGeos), lampMat); gm.name = 'props-lamps'; scene.add(gm); meshes.push(gm); }
  if (zebraGeos.length) {
    const zg = mergeGeometries(zebraGeos.map((g) => { g.deleteAttribute('uv'); return g; }));
    const zm = new THREE.Mesh(zg, new THREE.MeshStandardMaterial({ color: '#eeeeea', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    zm.receiveShadow = true; zm.name = 'props-zebra'; scene.add(zm); meshes.push(zm);
  }
  const sb = sign.build(maxAniso);
  const signMat = new THREE.MeshStandardMaterial({ map: sb.tex, emissiveMap: sb.tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0, roughness: 0.55 });
  if (sb.geo) { const sm = new THREE.Mesh(sb.geo, signMat); sm.receiveShadow = true; sm.name = 'props-signs'; scene.add(sm); meshes.push(sm); }
  const pb = plates.build(maxAniso);
  const plateMat = new THREE.MeshStandardMaterial({ map: pb.tex, roughness: 0.45, emissiveMap: pb.tex, emissive: new THREE.Color('#ffffff'), emissiveIntensity: 0 });
  if (pb.geo) { const pm = new THREE.Mesh(pb.geo, plateMat); pm.name = 'props-plates'; scene.add(pm); meshes.push(pm); }
  // night: light pools under lamps + soft glow halos
  const poolMat = new THREE.MeshBasicMaterial({
    map: radialTex([[0, 'rgba(255,205,135,1)'], [0.3, 'rgba(255,186,105,0.6)'], [0.65, 'rgba(255,170,90,0.16)'], [1, 'rgba(255,160,80,0)']]),
    transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6,
  });
  const pools = new THREE.Mesh(mergeGeometries(poolGeos), poolMat);
  pools.renderOrder = 2; pools.visible = false; pools.name = 'props-pools'; scene.add(pools);
  const gg = new THREE.BufferGeometry(); gg.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
  const glowMat = new THREE.PointsMaterial({
    size: 3.2, sizeAttenuation: true, map: radialTex([[0, 'rgba(255,236,200,1)'], [0.18, 'rgba(255,214,150,0.7)'], [0.5, 'rgba(255,190,110,0.15)'], [1, 'rgba(255,170,90,0)']], 64),
    transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const glow = new THREE.Points(gg, glowMat); glow.visible = false; glow.renderOrder = 3; glow.name = 'props-glow'; scene.add(glow);

  for (const geos of solid.values()) for (const g of geos) g.dispose();
  const NEAR = 320 * Math.max(0.75, quality); // small props fade out of the draw list beyond this
  let cullT = 0;
  console.info('props', JSON.stringify(stats), `atlas ${sb.H}px`, `${Math.round(performance.now() - t0)} ms`);
  if (typeof window !== 'undefined') window.__props = { stats, where, meshes, signTex: sb.tex, plateTex: pb.tex };

  let lastN = -1;
  return {
    update(dt, f) {
      if ((cullT -= dt) <= 0 && f.camera) {
        cullT = 0.25;
        const p = f.camera.position;
        for (const ch of nearChunks) { const d = Math.hypot(ch.c.x - p.x, ch.c.z - p.z) - ch.r; ch.mesh.visible = d < NEAR; ch.mesh.castShadow = d < 150; }
      }
      const n = Math.round((f.night || 0) * 100) / 100;
      if (n === lastN) return;
      lastN = n;
      lampMat.emissiveIntensity = n * 2.6;
      poolMat.opacity = n * 0.8; pools.visible = n > 0.02;
      glowMat.opacity = n * 0.9; glow.visible = n > 0.02;
      signMat.emissiveIntensity = n * 0.38;
      plateMat.emissiveIntensity = n * 0.12;
    },
  };
}
