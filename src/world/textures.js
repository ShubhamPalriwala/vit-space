// All textures are painted at runtime on canvases: no image downloads, and every façade can vary a little.
import * as THREE from 'three';
import { rng } from './geo.js';

export let MAX_ANISO = 4;
export function setAniso(a) { MAX_ANISO = a; }

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, { repeat = true, srgb = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = MAX_ANISO;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}
const shade = (hex, f) => {
  const c = new THREE.Color(hex);
  c.multiplyScalar(f);
  return '#' + c.getHexString();
};
function noise(ctx, w, h, amt, r, alpha = 0.06) {
  for (let i = 0; i < amt; i++) {
    const v = r() > 0.5 ? 255 : 0;
    ctx.fillStyle = `rgba(${v},${v},${v},${alpha * r()})`;
    ctx.fillRect(r() * w, r() * h, 1 + r() * 3, 1 + r() * 3);
  }
}

const cache = new Map();

// A façade tile is BAYS wide and FLOORS tall; walls map u = metres / (bay * BAYS), v = metres / (floor * FLOORS).
// Style knobs (all optional; styles without `win` keep the original punched-window look):
//   win: 'punched' | 'pair' | 'ribbon' | 'band' | 'slot' | 'none' — window pattern per bay
//   ww/wh: window width (of bay) / height (of floor) · frame: window frame colour · chajja: sunshade over windows
//   stripe: { n, color, w, win } — a full-height coloured pier on every n-th bay (TT's grey shafts, MH stair cores)
//   panel: { n, color } — a coloured vertical panel behind the window column on every n-th bay (new MH towers)
//   brick: { n } — exposed-brick infill on every n-th bay (MGB) · grit: stone-grit speckle (library cladding)
//   band: colour of the floor-slab band (defaults to trim) · reveal: deep-set window shadow
export const BAYS = 4, FLOORS = 4;
export function facade(styleName, style, seed = 1) {
  const key = 'f' + styleName + seed;
  if (cache.has(key)) return cache.get(key);
  const r = rng(seed * 977 + 13);
  const bw = 128, fh = Math.round((128 * style.floor) / style.bay);
  const W = bw * BAYS, H = fh * FLOORS;
  const [c, x] = canvas(W, H);
  const [e, ex] = canvas(W, H);
  ex.fillStyle = '#000'; ex.fillRect(0, 0, W, H);
  // wall base with subtle weathering streaks (Vellore monsoon stains)
  x.fillStyle = style.wall; x.fillRect(0, 0, W, H);
  if (style.grit) {
    // granite-grit cladding: dense light/dark speckle, faint panel joints
    for (let i = 0; i < W * H * 0.18; i++) { const v = r(); x.fillStyle = v < 0.5 ? `rgba(70,60,50,${0.08 + r() * 0.12})` : `rgba(255,255,250,${0.1 + r() * 0.15})`; x.fillRect(r() * W, r() * H, 1 + r() * 1.5, 1 + r() * 1.5); }
    x.fillStyle = 'rgba(0,0,0,0.07)'; for (let i = 0; i < W; i += bw / 2) x.fillRect(i, 0, 1, H); for (let j = 0; j < H; j += fh / 3) x.fillRect(0, j, W, 1);
  }
  for (let i = 0; i < 40; i++) {
    x.fillStyle = `rgba(80,70,50,${0.02 + r() * 0.05})`;
    x.fillRect(r() * W, r() * H, 2 + r() * 6, 10 + r() * 60);
  }
  noise(x, W, H, 3000, r, 0.05);
  const mode = style.win || (style.curtain ? 'curtain' : style.bare ? 'bare' : 'legacy');
  const frame = style.frame || shade(style.trim, 0.6);
  const glassGrad = (x0, y0, w, h, k = 1) => {
    const g = x.createLinearGradient(x0, y0, x0 + w, y0 + h);
    g.addColorStop(0, shade(style.glass, 1.4 * k)); g.addColorStop(1, shade(style.glass, 0.75 * k));
    return g;
  };
  const isStripe = (b) => style.stripe && b % style.stripe.n === 0;
  const isPanel = (b) => style.panel && b % style.panel.n === (style.panel.at ?? 1);
  const isBrick = (b) => style.brick && b % style.brick.n === (style.brick.at ?? 0);
  // vertical elements that run the full tile height: piers, panels, brick infill
  for (let b = 0; b < BAYS; b++) {
    const x0 = b * bw;
    if (isPanel(b)) { const pw = bw * (style.panel.w ?? 0.62); x.fillStyle = style.panel.color; x.fillRect(x0 + (bw - pw) / 2, 0, pw, H); }
    if (isBrick(b)) {
      x.fillStyle = style.brick.color || '#a9503a'; x.fillRect(x0 + 4, 0, bw - 8, H);
      for (let yy = 0, row = 0; yy < H; yy += 5, row++) {
        x.fillStyle = 'rgba(235,215,195,0.55)'; x.fillRect(x0 + 4, yy, bw - 8, 1);
        for (let xx = x0 + 4 + (row % 2) * 6; xx < x0 + bw - 4; xx += 12) { x.fillRect(xx, yy, 1, 5); x.fillStyle = `rgba(${90 + r() * 60},${30 + r() * 25},${20 + r() * 15},0.25)`; x.fillRect(xx + 1, yy + 1, 11, 4); x.fillStyle = 'rgba(235,215,195,0.55)'; }
      }
    }
    if (isStripe(b)) { const sw = bw * (style.stripe.w ?? 1); x.fillStyle = style.stripe.color; x.fillRect(x0 + (bw - sw) / 2, 0, sw, H); }
  }
  for (let fl = 0; fl < FLOORS; fl++) {
    const y0 = H - (fl + 1) * fh;
    // floor slab band
    if (mode !== 'band' || style.band) { x.fillStyle = style.band || style.trim; x.fillRect(0, y0 + fh - 10, W, 10); }
    x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(0, y0 + fh - 2, W, 2);
    if (mode === 'ribbon' || mode === 'band') {
      // continuous glazing across the tile: ribbon windows over a solid spandrel (TT, PRP) or a full glass band (library)
      const gh = fh * (style.wh ?? (mode === 'band' ? 0.8 : 0.5)), gy = mode === 'band' ? y0 + fh * 0.88 - gh : y0 + fh * (1 - (style.wh ?? 0.5) - 0.16);
      for (let b = 0; b < BAYS; b++) {
        if (isStripe(b) && !style.stripe.win) continue;
        const x0 = b * bw, inStripe = isStripe(b), inset = inStripe ? bw * 0.38 : 0;
        x.fillStyle = glassGrad(x0, gy, bw, gh); x.fillRect(x0 + inset, gy, bw - inset * 2, gh);
        x.fillStyle = 'rgba(255,255,255,0.12)'; x.fillRect(x0 + inset + 6, gy + 3, 8, gh - 6);
        x.fillStyle = frame;
        const m = style.mullions ?? 3;
        for (let k = 0; k <= m; k++) x.fillRect(x0 + inset + ((bw - inset * 2) * k) / m - 1, gy, 3, gh);
        x.fillRect(x0 + inset, gy, bw - inset * 2, 2); x.fillRect(x0 + inset, gy + gh - 3, bw - inset * 2, 3);
        if (mode === 'ribbon') { x.fillStyle = 'rgba(0,0,0,0.22)'; x.fillRect(x0 + inset, gy, bw - inset * 2, 4); }
        if (r() < 0.45) { const warm = r() < 0.6; ex.fillStyle = warm ? '#ffd9a0' : '#d8ecff'; ex.fillRect(x0 + inset + 3, gy + 3, bw - inset * 2 - 6, gh - 6); }
      }
      continue;
    }
    for (let b = 0; b < BAYS; b++) {
      const x0 = b * bw;
      const lit = r() < 0.45;
      const warm = r() < 0.7;
      if (isStripe(b) && !style.stripe.win) continue;
      if (isBrick(b)) continue;
      if (mode === 'curtain') {
        // full-height glazing with mullions
        const g = x.createLinearGradient(x0, y0, x0 + bw, y0 + fh);
        g.addColorStop(0, shade(style.glass, 1.35)); g.addColorStop(0.5, style.glass); g.addColorStop(1, shade(style.glass, 0.7));
        x.fillStyle = g; x.fillRect(x0 + 3, y0 + 4, bw - 6, fh - 16);
        x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(x0 + 8, y0 + 8, 10, fh - 28);
        x.fillStyle = style.trim; x.fillRect(x0, y0, 4, fh); x.fillRect(x0 + bw / 2 - 1, y0, 3, fh); x.fillRect(x0, y0 + fh * 0.62, bw, 3);
        if (lit) { ex.fillStyle = warm ? '#ffd9a0' : '#cfe6ff'; ex.fillRect(x0 + 4, y0 + 6, bw - 8, fh - 20); }
      } else if (mode === 'bare') {
        x.fillStyle = '#3b3833'; x.fillRect(x0 + 10, y0 + 12, bw - 20, fh - 30);
        x.fillStyle = '#77726a'; x.fillRect(x0 + bw / 2 - 5, y0, 10, fh);
      } else if (mode === 'none') {
        // blank wall (auditoria): pilasters and recessed panels
        x.fillStyle = shade(style.wall, 1.07); x.fillRect(x0, y0, 16, fh);
        x.fillStyle = 'rgba(0,0,0,0.14)'; x.fillRect(x0 + 16, y0, 4, fh);
        x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(x0 - 3, y0, 3, fh);
        x.fillStyle = 'rgba(0,0,0,0.06)'; x.fillRect(x0 + 28, y0 + 12, bw - 44, fh - 30);
      } else if (mode === 'pair' || mode === 'slot' || (mode === 'punched' && style.win)) {
        const inStripe = isStripe(b);
        const n = mode === 'pair' && !inStripe ? 2 : 1;
        const ww0 = inStripe ? bw * 0.16 : bw * (style.ww ?? (mode === 'slot' ? 0.18 : mode === 'pair' ? 0.3 : 0.5));
        const wh = fh * (inStripe ? 0.6 : style.wh ?? (mode === 'slot' ? 0.72 : 0.5));
        const gap = bw * (style.gap ?? 0.06);
        const tot = n * ww0 + (n - 1) * gap;
        const wy = y0 + fh * (style.wy ?? 0.2);
        for (let k = 0; k < n; k++) {
          const wx = x0 + (bw - tot) / 2 + k * (ww0 + gap);
          if (style.chajja) { x.fillStyle = shade(style.trim, 0.9); x.fillRect(wx - 6, wy - 9, ww0 + 12, 7); x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(wx - 4, wy - 2, ww0 + 8, 5); }
          // reveal: the window sits deep in the wall, so its head and one jamb are in shadow
          x.fillStyle = 'rgba(0,0,0,0.28)'; x.fillRect(wx - 3, wy - 3, ww0 + 6, wh + 6);
          x.fillStyle = glassGrad(wx, wy, ww0, wh); x.fillRect(wx, wy, ww0, wh);
          if (style.reveal) { x.fillStyle = 'rgba(0,0,0,0.3)'; x.fillRect(wx, wy, ww0, 7); x.fillRect(wx, wy, 5, wh); }
          x.strokeStyle = frame; x.lineWidth = 2.5; x.strokeRect(wx, wy, ww0, wh);
          x.beginPath(); x.moveTo(wx + ww0 / 2, wy); x.lineTo(wx + ww0 / 2, wy + wh); if (mode !== 'slot') { x.moveTo(wx, wy + wh * 0.3); x.lineTo(wx + ww0, wy + wh * 0.3); } x.stroke();
          if (!inStripe && r() < 0.2) { x.fillStyle = 'rgba(240,235,220,0.7)'; x.fillRect(wx + 3, wy + wh * 0.32, ww0 * (0.3 + r() * 0.4), wh * 0.66); }
          x.fillStyle = shade(style.trim, 1.05); x.fillRect(wx - 3, wy + wh, ww0 + 6, 4); // sill
          if (lit) { ex.fillStyle = warm ? '#ffcf8a' : '#d8ecff'; ex.fillRect(wx + 1, wy + 1, ww0 - 2, wh - 2); }
        }
        if (style.balcony && !inStripe && r() < 0.6) {
          const cols = ['#2b5fa8', '#c23b3b', '#f0f0f0', '#3a8f5c', '#f2c14e', '#6a4fa3', '#222', '#e07a3f'];
          x.fillStyle = cols[Math.floor(r() * cols.length)];
          x.fillRect(x0 + (bw - tot) / 2 + r() * tot * 0.6, wy + wh * 0.35, 10 + r() * 12, 12 + r() * 10);
        }
      } else {
        const ww = bw * (style.balcony ? 0.5 : 0.62), wh = fh * 0.52;
        const wx = x0 + (bw - ww) / 2, wy = y0 + fh * 0.18;
        // sunshade (chajja) over each window — a staple of South Indian buildings
        x.fillStyle = shade(style.trim, 0.9); x.fillRect(wx - 8, wy - 9, ww + 16, 7);
        x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(wx - 6, wy - 2, ww + 12, 6);
        const g = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
        g.addColorStop(0, shade(style.glass, 1.4)); g.addColorStop(1, shade(style.glass, 0.75));
        x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
        // window grills / frames
        x.strokeStyle = shade(style.trim, 0.6); x.lineWidth = 2;
        x.strokeRect(wx, wy, ww, wh);
        x.beginPath(); x.moveTo(wx + ww / 2, wy); x.lineTo(wx + ww / 2, wy + wh); x.stroke();
        if (style.balcony) {
          for (let k = 1; k < 4; k++) { x.beginPath(); x.moveTo(wx, wy + (wh * k) / 4); x.lineTo(wx + ww, wy + (wh * k) / 4); x.stroke(); }
        }
        if (r() < 0.25) { x.fillStyle = 'rgba(240,235,220,0.75)'; x.fillRect(wx + 2, wy + 2, ww * (0.3 + r() * 0.4), wh - 4); } // curtain
        if (lit) { ex.fillStyle = warm ? '#ffcf8a' : '#d8ecff'; ex.fillRect(wx + 1, wy + 1, ww - 2, wh - 2); }
        if (style.balcony && r() < 0.8) {
          // a balcony parapet with a towel or a shirt drying — every hostel window ever
          const by = wy + wh + 2;
          x.fillStyle = shade(style.wall, 0.92); x.fillRect(x0 + 6, by, bw - 12, fh * 0.2);
          x.fillStyle = 'rgba(0,0,0,0.15)'; x.fillRect(x0 + 6, by, bw - 12, 3);
          if (r() < 0.55) {
            const cols = ['#2b5fa8', '#c23b3b', '#f0f0f0', '#3a8f5c', '#f2c14e', '#6a4fa3', '#222', '#e07a3f'];
            x.fillStyle = cols[Math.floor(r() * cols.length)];
            const cw = 12 + r() * 16;
            x.fillRect(x0 + 12 + r() * (bw - 40), by - 6, cw, 14 + r() * 10);
          }
        }
      }
    }
    if (style.shutter && fl === 0) {
      for (let b = 0; b < BAYS; b++) {
        const x0 = b * bw;
        x.fillStyle = '#8a8f94'; x.fillRect(x0 + 8, y0 + fh * 0.3, bw - 16, fh * 0.62);
        x.fillStyle = 'rgba(0,0,0,0.25)';
        for (let k = 0; k < 14; k++) x.fillRect(x0 + 8, y0 + fh * 0.3 + k * 4.5, bw - 16, 1);
        const sc = ['#d23c2b', '#1f6fb2', '#f0b429', '#2a9d58', '#7a3fb0'][Math.floor(r() * 5)];
        x.fillStyle = sc; x.fillRect(x0 + 4, y0 + fh * 0.12, bw - 8, fh * 0.16);
        ex.fillStyle = '#7a5a30'; ex.fillRect(x0 + 4, y0 + fh * 0.12, bw - 8, fh * 0.16);
      }
    }
  }
  const out = { map: tex(c), emissive: tex(e), W: style.bay * BAYS, H: style.floor * FLOORS };
  cache.set(key, out);
  return out;
}

export function roofTex() {
  if (cache.has('roof')) return cache.get('roof');
  const r = rng(5);
  const [c, x] = canvas(256, 256);
  x.fillStyle = '#b9b2a4'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) { x.fillStyle = `rgba(60,55,45,${r() * 0.12})`; x.beginPath(); x.arc(r() * 256, r() * 256, 5 + r() * 30, 0, 7); x.fill(); }
  noise(x, 256, 256, 4000, r, 0.08);
  x.strokeStyle = 'rgba(0,0,0,0.08)';
  for (let i = 0; i < 256; i += 32) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 256); x.stroke(); x.beginPath(); x.moveTo(0, i); x.lineTo(256, i); x.stroke(); }
  const t = tex(c); cache.set('roof', t); return t;
}

// Asphalt with optional centre dashes. u runs along the road (1 unit = 12 m), v across (0..1).
export function roadTex(kind) {
  const key = 'road' + kind;
  if (cache.has(key)) return cache.get(key);
  const r = rng(kind.length * 31);
  const [c, x] = canvas(256, 128);
  if (kind === 'paver') {
    // interlocking paver blocks: the grey-and-terracotta walkways all over VIT
    x.fillStyle = '#9a8f86'; x.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 16; i++) for (let j = 0; j < 8; j++) {
      const off = (j % 2) * 8;
      const red = (i + j) % 7 === 0 || r() < 0.12;
      x.fillStyle = red ? `hsl(12,${35 + r() * 10}%,${42 + r() * 8}%)` : `hsl(30,${6 + r() * 6}%,${55 + r() * 10}%)`;
      x.fillRect(i * 16 + off + 1, j * 16 + 1, 14, 14);
    }
    noise(x, 256, 128, 2500, r, 0.1);
  } else {
    x.fillStyle = kind === 'outside' ? '#4d4c4a' : '#5a5b5e'; x.fillRect(0, 0, 256, 128);
    noise(x, 256, 128, 7000, r, 0.045);
    for (let i = 0; i < 8; i++) { x.fillStyle = `rgba(20,20,20,${r() * 0.15})`; x.fillRect(r() * 256, r() * 128, 20 + r() * 60, 4 + r() * 10); }
    // dusty edges
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, 'rgba(170,140,100,0.45)'); g.addColorStop(0.08, 'rgba(170,140,100,0)'); g.addColorStop(0.92, 'rgba(170,140,100,0)'); g.addColorStop(1, 'rgba(170,140,100,0.45)');
    x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    if (kind === 'lined') {
      x.fillStyle = 'rgba(235,235,225,0.85)';
      x.fillRect(0, 62, 120, 4);
      x.fillStyle = 'rgba(240,240,230,0.6)';
      x.fillRect(0, 7, 256, 2); x.fillRect(0, 119, 256, 2);
    }
  }
  const t = tex(c); cache.set(key, t); return t;
}

// The black-and-yellow painted kerbs that line every VIT road.
export function kerbTex() {
  if (cache.has('kerb')) return cache.get('kerb');
  const [c, x] = canvas(64, 16);
  x.fillStyle = '#111'; x.fillRect(0, 0, 32, 16);
  x.fillStyle = '#e8c21c'; x.fillRect(32, 0, 32, 16);
  const r = rng(9); noise(x, 64, 16, 300, r, 0.2);
  const t = tex(c); cache.set('kerb', t); return t;
}

export function grassDetail() {
  if (cache.has('gd')) return cache.get('gd');
  const r = rng(3);
  const [c, x] = canvas(256, 256);
  x.fillStyle = '#808080'; x.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const v = 90 + r() * 90;
    x.fillStyle = `rgba(${v},${v},${v},0.5)`;
    x.fillRect(r() * 256, r() * 256, 1, 2 + r() * 3);
  }
  const t = tex(c, { srgb: false }); cache.set('gd', t); return t;
}

// Text on a transparent or solid board. Returns texture + aspect.
export function textTex(text, { font = '700 64px "DM Sans", system-ui, sans-serif', color = '#fff', bg = null, pad = 24, border = null, sub = null, subColor = null, h = 128 } = {}) {
  const key = 'txt' + text + font + color + bg + sub + border + h;
  if (cache.has(key)) return cache.get(key);
  const [m, mx] = canvas(8, 8);
  mx.font = font;
  const tw = mx.measureText(text).width;
  let sw = 0;
  const subFont = font.replace(/\d+px/, (s) => Math.round(parseInt(s) * 0.42) + 'px');
  if (sub) { mx.font = subFont; sw = mx.measureText(sub).width; }
  const W = Math.ceil(Math.max(tw, sw) + pad * 2), H = h + (sub ? Math.round(h * 0.42) : 0);
  const [c, x] = canvas(W, H);
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, W, H); }
  if (border) { x.strokeStyle = border; x.lineWidth = 6; x.strokeRect(3, 3, W - 6, H - 6); }
  x.font = font; x.fillStyle = color; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText(text, W / 2, h / 2 + 4);
  if (sub) { x.font = subFont; x.fillStyle = subColor || color; x.fillText(sub, W / 2, h + (H - h) / 2 - 6); }
  const t = tex(c, { repeat: false });
  const out = { tex: t, aspect: W / H };
  cache.set(key, out);
  return out;
}

// Sports court markings drawn on a court-sized canvas. w/h in metres (w is the long side).
export function courtTex(sport, w, h) {
  const key = `court${sport}${Math.round(w)}x${Math.round(h)}`;
  if (cache.has(key)) return cache.get(key);
  const s = 12, W = Math.max(64, Math.round(w * s)), H = Math.max(64, Math.round(h * s));
  const [c, x] = canvas(W, H);
  const r = rng(w * 7 + h);
  const base = { basketball: '#2f6f9e', tennis: '#3d7f57', volleyball: '#b96b3a', soccer: '#4f8f3a', cricket: '#7a9a4a', badminton: '#2f7a64' }[sport] || '#5f8f4a';
  x.fillStyle = base; x.fillRect(0, 0, W, H);
  noise(x, W, H, (W * H) / 20, r, 0.08);
  x.strokeStyle = 'rgba(255,255,255,0.9)'; x.lineWidth = Math.max(2, s * 0.08);
  const inset = s * 1.2;
  x.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  x.beginPath(); x.moveTo(W / 2, inset); x.lineTo(W / 2, H - inset); x.stroke();
  if (sport === 'basketball') {
    x.beginPath(); x.arc(W / 2, H / 2, s * 1.8, 0, 7); x.stroke();
    for (const side of [0, 1]) {
      const ex = side ? W - inset : inset, dir = side ? -1 : 1;
      x.strokeRect(side ? ex - s * 5.8 : ex, H / 2 - s * 2.45, s * 5.8, s * 4.9);
      x.beginPath(); x.arc(ex + dir * s * 1.6, H / 2, s * 6.75, side ? Math.PI / 2 : -Math.PI / 2, side ? -Math.PI / 2 : Math.PI / 2, !side); x.stroke();
    }
  } else if (sport === 'tennis') {
    x.strokeRect(inset, inset + s * 1.37, W - inset * 2, H - inset * 2 - s * 2.74);
    x.beginPath(); x.moveTo(W / 2 - s * 6.4, H / 2); x.lineTo(W / 2 + s * 6.4, H / 2); x.stroke();
    x.beginPath(); x.moveTo(W / 2 - s * 6.4, inset + s * 1.37); x.lineTo(W / 2 - s * 6.4, H - inset - s * 1.37); x.moveTo(W / 2 + s * 6.4, inset + s * 1.37); x.lineTo(W / 2 + s * 6.4, H - inset - s * 1.37); x.stroke();
  } else if (sport === 'volleyball') {
    x.beginPath(); x.moveTo(W / 2 - s * 3, inset); x.lineTo(W / 2 - s * 3, H - inset); x.moveTo(W / 2 + s * 3, inset); x.lineTo(W / 2 + s * 3, H - inset); x.stroke();
  } else if (sport === 'soccer') {
    x.beginPath(); x.arc(W / 2, H / 2, s * 9.15, 0, 7); x.stroke();
    x.strokeRect(inset, H / 2 - s * 20, s * 16.5, s * 40); x.strokeRect(W - inset - s * 16.5, H / 2 - s * 20, s * 16.5, s * 40);
  }
  const t = tex(c, { repeat: false }); cache.set(key, t); return t;
}

// Running track: terracotta with white lane lines, mapped radially by the track builder.
export function trackTex() {
  if (cache.has('track')) return cache.get('track');
  const [c, x] = canvas(64, 256);
  x.fillStyle = '#b4553d'; x.fillRect(0, 0, 64, 256);
  const r = rng(4); noise(x, 64, 256, 3000, r, 0.12);
  x.fillStyle = 'rgba(255,255,255,0.85)';
  for (let i = 0; i <= 8; i++) x.fillRect(0, Math.round((i / 8) * 252), 64, 3);
  const t = tex(c); cache.set('track', t); return t;
}

export function waterNormal() {
  if (cache.has('wn')) return cache.get('wn');
  const S = 256;
  const [c, x] = canvas(S, S);
  const img = x.createImageData(S, S);
  const r = rng(11);
  const waves = Array.from({ length: 14 }, () => ({ kx: (r() - 0.5) * 0.25, kz: (r() - 0.5) * 0.25, p: r() * 6.28, a: 0.3 + r() * 0.7 }));
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    let dx = 0, dz = 0;
    for (const w of waves) {
      // integer wave numbers so the tile wraps seamlessly
      const kx = Math.round(w.kx * S / 6.283) * 6.283 / S, kz = Math.round(w.kz * S / 6.283) * 6.283 / S;
      const ph = Math.cos(i * kx + j * kz + w.p) * w.a;
      dx += ph * kx * 8; dz += ph * kz * 8;
    }
    const o = (j * S + i) * 4;
    img.data[o] = 128 + dx * 60; img.data[o + 1] = 128 + dz * 60; img.data[o + 2] = 255; img.data[o + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = tex(c, { srgb: false }); cache.set('wn', t); return t;
}
