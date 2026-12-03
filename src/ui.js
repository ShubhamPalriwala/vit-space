// Everything on top of the 3D view: welcome + ID card, HUD, minimap, campus map, place cards, discoveries,
// photo mode, touch controls.
import * as THREE from 'three';

const $ = (id) => document.getElementById(id);
const CAT_LABEL = { academic: 'ACADEMIC', 'hostel-men': "MEN'S HOSTEL", 'hostel-women': "LADIES' HOSTEL", food: 'FOOD', sports: 'SPORTS', services: 'SERVICES', landmark: 'LANDMARK', other: 'PLACE', hostel: 'HOSTEL' };
const TIMES = [[7.2, '🌤', 'Morning'], [12.5, '☀', 'Noon'], [17.6, '🌇', 'Golden hour'], [20.5, '🌙', 'Night'], [null, '🕘', 'Live IST']];

export class UI {
  constructor(ctx) {
    Object.assign(this, ctx);
    this.state = 'welcome';
    this.introT = 0;
    this.introFocus = new THREE.Vector3(-80, 0, 140);
    this.discovered = new Set(JSON.parse(localStorage.getItem('vit.disc') || '[]'));
    this.places = this.world.places;
    this.listeners = [];
    this.timeIdx = 4;
    this.waypoint = null;
    this.toastQ = [];
    this.mapView = { cx: 0, cz: 60, scale: 1.0 };
    this.filter = 'all';
    this.interact = null;
    this.bindWelcome();
    this.bindKeys();
    this.bindPointer();
    this.bindMap();
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.closePanels()));
    $('home').addEventListener('click', () => this.showWelcome());
    $('time-btn').addEventListener('click', () => this.cycleTime());
    $('disc-btn').addEventListener('click', () => this.openMap());
    document.querySelector('.mini-wrap').addEventListener('click', () => this.openMap());
    $('disc-t').textContent = this.places.length;
    $('disc-n').textContent = [...this.discovered].filter((id) => this.places.some((p) => p.id === id)).length;
    this.miniCtx = $('minimap').getContext('2d');
    this.makeWaypointBeam();
  }

  // ---------- welcome
  bindWelcome() {
    const { me, PROGRAMMES, HOSTELS } = this;
    const yr = $('f-year');
    for (let y = 26; y >= 19; y--) yr.add(new Option(`20${y} batch`, y));
    const pr = $('f-prog');
    for (const [code, name] of PROGRAMMES) pr.add(new Option(`${name} · ${code}`, code));
    const ho = $('f-hostel');
    ho.add(new Option('Day scholar / just visiting', ''));
    for (const h of HOSTELS) ho.add(new Option(h.name, h.id));
    $('f-name').value = me.name; yr.value = me.year; pr.value = me.prog; ho.value = me.hostel;
    document.querySelectorAll('#f-look button').forEach((b) => {
      b.classList.toggle('on', b.dataset.v === me.look);
      b.addEventListener('click', () => { me.look = b.dataset.v; document.querySelectorAll('#f-look button').forEach((x) => x.classList.toggle('on', x === b)); this.refreshCard(); });
    });
    const upd = () => { me.name = $('f-name').value.trim(); me.year = +yr.value; me.prog = pr.value; me.hostel = ho.value; this.refreshCard(); };
    for (const el of [$('f-name'), yr, pr, ho]) el.addEventListener('input', upd);
    $('entry-form').addEventListener('submit', (e) => { e.preventDefault(); upd(); this.start(false); });
    $('tour').addEventListener('click', () => { upd(); this.start(true); });
    this.refreshCard();
  }

  refreshCard() {
    const { me } = this;
    $('id-name').textContent = (me.name || 'Guest Student').toUpperCase();
    $('id-reg').textContent = this.regOf(me);
    $('id-prog').textContent = this.PROGRAMMES.find((p) => p[0] === me.prog)?.[1].replace('B.Tech ', 'B.Tech ') || me.prog;
    $('id-hostel').textContent = this.HOSTELS.find((h) => h.id === me.hostel)?.name || 'Day scholar';
    $('id-valid').textContent = `MAY 20${me.year + (me.prog === 'MIS' ? 5 : 4)}`;
    // barcode from the reg number
    const reg = this.regOf(me);
    let bars = '';
    let x = 0;
    for (const ch of reg + reg) { const c = ch.charCodeAt(0); for (let k = 0; k < 3; k++) { const w = 1 + ((c >> k) & 1) * 2; bars += `<rect x="${x}" width="${w}" height="26"/>`; x += w + 1 + ((c >> (k + 2)) & 1); } }
    $('id-barcode').style.backgroundImage = `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 ${x} 26' preserveAspectRatio='none'>${bars}</svg>`)}")`;
    const look = this.lookOf(me);
    const svg = document.querySelector('.id-photo svg');
    svg.children[1].setAttribute('fill', look.skin);
    svg.children[2].setAttribute('fill', look.hair);
    svg.children[3].setAttribute('fill', look.shirt);
  }

  showWelcome() {
    this.state = 'welcome';
    this.closePanels();
    $('welcome').hidden = false; $('hud').hidden = true;
    document.body.classList.remove('photo');
  }

  start(tour) {
    const { me } = this;
    localStorage.setItem('vit.id', JSON.stringify(me));
    this.player.setLook(this.lookOf(me), this.regOf(me));
    $('welcome').hidden = true; $('hud').hidden = false;
    if (matchMedia('(pointer: coarse)').matches) { $('touch').hidden = false; this.bindTouch(); }
    if (!this.started) {
      // first entry: through the main gate
      this.player.teleport(-465, 398, Math.PI); this.player.pitch = 0.22; this.player.targetDist = 9;
      this.started = true;
      setTimeout(() => this.toast('VIT Vellore', 'Welcome, ' + (me.name || 'fresher') + ' · ' + this.regOf(me)), 400);
      setTimeout(() => { $('hint').style.opacity = 0.0; }, 14000);
    }
    this.state = 'play';
    this.tour = tour ? this.places.filter((p) => ['Technology Tower', 'Main Gate Fountain', 'Anna Auditorium', 'Silver Jubilee Tower', 'VIT Lake', 'Foodys', 'Periyar E.V.R. Central Library', 'Outdoor Stadium', 'Pearl Research Park', 'MH Q Block'].includes(p.name)) : null;
    if (tour) this.nextTour();
    this.emit('start');
    $('world').focus();
  }

  nextTour() {
    if (!this.tour?.length) { this.tour = null; this.toast('Tour complete', 'The campus is yours. Press M to explore.'); return; }
    const p = this.tour.shift();
    this.setWaypoint(p);
    this.toast('Campus tour', `Next stop: ${p.name}. Follow the gold beam.`);
  }

  updateIntro(dt, t) {
    // slow cinematic drift across TT, the lake and SJT behind the welcome screen
    this.introT += dt;
    // a slow dolly along the lake from TT towards SJT, looking north-west across campus
    const a = this.introT * 0.02;
    const k = (Math.sin(a) + 1) / 2;
    const c = new THREE.Vector3(-60 + k * 300, 0, 120 - k * 20);
    this.introFocus.copy(c);
    this.camera.position.set(c.x + 140, 70 + Math.sin(a * 1.3) * 10, c.z + 260);
    this.camera.lookAt(c.x - 40, 25, c.z);
  }

  // ---------- input
  bindKeys() {
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
      if (this.state !== 'play') return;
      this.player.keys.add(e.code);
      if (e.repeat) return;
      const k = e.code;
      if (k === 'Escape') { if (document.body.classList.contains('photo')) this.togglePhoto(); else this.closePanels(); }
      if (k === 'KeyF') { const m = this.player.toggleCycle(); this.toast(m === 'cycle' ? 'On your cycle' : 'On foot', m === 'cycle' ? 'W/S pedal · A/D steer · Space bunny hop' : 'Shift to run'); }
      if (k === 'KeyM') this.panelOpen('map-panel') ? this.closePanels() : this.openMap();
      if (k === 'KeyH' || e.key === '?') this.panelOpen('help-panel') ? this.closePanels() : this.openPanel('help-panel');
      if (k === 'KeyT') this.cycleTime();
      if (k === 'KeyR') { this.player.fast = !this.player.fast; this.toast('Fast mode ' + (this.player.fast ? 'on' : 'off'), this.player.fast ? 'Late for a CAT? Zoom.' : ''); }
      if (k === 'KeyP') this.togglePhoto();
      if (k === 'KeyE') this.doInteract();
      if (k === 'KeyB') this.emit('bell');
      if (k === 'KeyC') this.emit('timetable');
      if (k === 'Space') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.player.keys.delete(e.code));
    addEventListener('blur', () => this.player.keys.clear());
  }

  bindPointer() {
    const c = $('world');
    let drag = null;
    c.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.4) return; drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; this.player.dragging = true; c.setPointerCapture(e.pointerId); });
    c.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const s = e.pointerType === 'touch' ? 0.006 : 0.0045;
      this.player.lookTouch.dx += (e.clientX - drag.x) * s; this.player.lookTouch.dy += (e.clientY - drag.y) * s;
      drag.x = e.clientX; drag.y = e.clientY;
    });
    const up = () => { drag = null; this.player.dragging = false; };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { this.player.targetDist = THREE.MathUtils.clamp(this.player.targetDist * (1 + Math.sign(e.deltaY) * 0.12), 2.2, 60); e.preventDefault(); }, { passive: false });
  }

  bindTouch() {
    if (this.touchBound) return; this.touchBound = true;
    const stick = document.querySelector('.stick'), knob = stick.querySelector('i');
    let id = null, cx = 0, cy = 0;
    stick.addEventListener('pointerdown', (e) => { id = e.pointerId; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; stick.setPointerCapture(id); move(e); });
    const move = (e) => { if (e.pointerId !== id) return; let dx = (e.clientX - cx) / 55, dy = (e.clientY - cy) / 55; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } this.player.touch.x = dx; this.player.touch.y = dy; knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`; };
    stick.addEventListener('pointermove', move);
    const end = () => { id = null; this.player.touch.x = this.player.touch.y = 0; knob.style.transform = ''; };
    stick.addEventListener('pointerup', end); stick.addEventListener('pointercancel', end);
    document.querySelectorAll('.tbtns button').forEach((b) => b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const code = b.dataset.k;
      dispatchEvent(new KeyboardEvent('keydown', { code, key: code }));
      setTimeout(() => dispatchEvent(new KeyboardEvent('keyup', { code, key: code })), 120);
    }));
  }

  on(ev, fn) { this.listeners.push([ev, fn]); }
  emit(ev, arg) { for (const [e, fn] of this.listeners) if (e === ev) fn(arg); }

  // ---------- panels
  panelOpen(id) { return !$(id).hidden; }
  openPanel(id) { this.closePanels(); $(id).hidden = false; document.body.classList.add('panel-open'); this.player.frozen = true; this.player.keys.clear(); }
  closePanels() { for (const id of ['map-panel', 'place-card', 'help-panel', ...(this.extraPanels || [])]) { const el = $(id); if (el) el.hidden = true; } this.player.frozen = false; document.body.classList.remove('panel-open'); $('world').focus(); }

  cycleTime() {
    this.timeIdx = (this.timeIdx + 1) % TIMES.length;
    const [t, , label] = TIMES[this.timeIdx];
    this.timeOverride = t;
    this.toast('Time', label);
  }

  togglePhoto() {
    const on = document.body.classList.toggle('photo');
    if (on) {
      this.toast('Photo mode', 'P to save a postcard · Esc to leave');
      this.photoKey = (e) => { if (e.code === 'KeyP' && document.body.classList.contains('photo')) { this.savePostcard(); } };
    }
  }

  savePostcard() {
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    const x = c.getContext('2d');
    x.drawImage(src, 0, 0);
    const s = c.width / 1400;
    x.fillStyle = 'rgba(8,14,32,0.55)'; x.fillRect(0, c.height - 70 * s, c.width, 70 * s);
    x.fillStyle = '#f2c14e'; x.font = `${30 * s}px "DM Serif Display", Georgia`; x.fillText(this.whereNow || 'VIT Vellore', 28 * s, c.height - 28 * s);
    x.fillStyle = '#fff'; x.font = `600 ${15 * s}px "DM Sans", sans-serif`; x.textAlign = 'right'; x.fillText('vit.space · ' + this.regOf(this.me), c.width - 28 * s, c.height - 30 * s);
    const a = document.createElement('a'); a.download = `vit-space-${Date.now()}.png`; a.href = c.toDataURL('image/png'); a.click();
  }

  toast(k, msg) {
    const el = $('toast');
    el.innerHTML = `<div><small>${k.toUpperCase()}</small>${msg || ''}</div>`;
    el.hidden = false;
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => (el.hidden = true), 3600);
  }

  // ---------- interaction & discovery
  nearestPlace(x, z, maxD = 26) {
    let best = null, bd = maxD;
    for (const p of this.places) {
      let d = Math.hypot(p.x - x, p.z - z);
      if (p.b) { // distance to footprint edge for buildings
        d = Infinity;
        const pts = p.b.pts;
        for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const dx = b[0] - a[0], dz = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)); }
      } else if (p.area) {
        d = Math.max(0, d - 25);
      }
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  doInteract() {
    if (this.interactOverride?.()) return;
    const p = this.interact;
    if (!p) return;
    this.openPlace(p);
  }

  openPlace(p) {
    $('pc-cat').textContent = CAT_LABEL[p.cat] || 'PLACE';
    $('pc-name').textContent = p.name;
    $('pc-alt').textContent = [p.short && p.short !== p.name ? p.short : '', p.alt].filter(Boolean).join(' · ');
    $('pc-desc').textContent = p.desc || this.fallbackDesc(p);
    const acts = $('pc-actions'); acts.innerHTML = '';
    const btn = (label, fn, primary) => { const b = document.createElement('button'); b.textContent = label; if (primary) b.className = 'primary'; b.onclick = fn; acts.appendChild(b); };
    for (const [label, fn, primary] of this.placeActions?.(p) || []) btn(label, fn, primary);
    btn('Back to exploring', () => this.closePanels());
    this.openPanel('place-card');
  }

  fallbackDesc(p) {
    if (p.cat === 'food') return `${p.name} — one of the many food counters keeping 30,000 students fed between classes.`;
    if (p.cat?.startsWith('hostel')) return `${p.name}. Bunk beds, a study table, a cupboard that never closes properly, and a corridor full of people who become your batchmates for life.`;
    if (p.poi?.kind === 'atm') return 'An ATM. On the 1st of the month, the queue is longer than the one at the SJT lift.';
    if (p.poi?.kind === 'copyshop') return 'Xerox, printouts, spiral binding, lab record covers. The night before a submission, this is the busiest place on campus.';
    if (p.poi?.kind === 'pharmacy') return 'A pharmacy. Paracetamol, ORS and plasters for every cycle fall.';
    if (p.poi?.kind === 'laundry') return 'Hand your clothes in on Monday, maybe see them again by Thursday.';
    return `${p.name}, on the VIT Vellore campus.`;
  }

  discover(p) {
    if (this.discovered.has(p.id)) return;
    this.discovered.add(p.id);
    localStorage.setItem('vit.disc', JSON.stringify([...this.discovered]));
    $('disc-n').textContent = [...this.discovered].filter((id) => this.places.some((q) => q.id === id)).length;
    this.toast('Discovered', p.name);
    this.emit('discover', p);
  }

  // ---------- waypoint
  makeWaypointBeam() {
    const g = new THREE.CylinderGeometry(1.2, 1.2, 160, 16, 1, true); g.translate(0, 80, 0);
    const m = new THREE.MeshBasicMaterial({ color: '#f2c14e', transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide, fog: false });
    this.beam = new THREE.Mesh(g, m); this.beam.visible = false;
    this.scene.add(this.beam);
  }
  setWaypoint(p) {
    this.waypoint = p;
    this.beam.visible = !!p;
    if (p) this.beam.position.set(p.x, 0, p.z);
  }

  // ---------- map
  bindMap() {
    const cv = $('bigmap');
    let drag = null;
    cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); this.mapView.cx -= dx / this.mapView.scale; this.mapView.cz -= dy / this.mapView.scale; drag.x = e.clientX; drag.y = e.clientY; this.drawBigMap(); });
    cv.addEventListener('pointerup', (e) => {
      if (drag && drag.moved < 5) {
        const r = cv.getBoundingClientRect();
        const wx = this.mapView.cx + (e.clientX - r.left - r.width / 2) / this.mapView.scale, wz = this.mapView.cz + (e.clientY - r.top - r.height / 2) / this.mapView.scale;
        let best = null, bd = 18 / this.mapView.scale + 10;
        for (const p of this.places) { const d = Math.hypot(p.x - wx, p.z - wz); if (d < bd) { bd = d; best = p; } }
        if (best) this.selectOnMap(best);
      }
      drag = null;
    });
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.mapView.scale = THREE.MathUtils.clamp(this.mapView.scale * (e.deltaY > 0 ? 0.88 : 1.14), 0.15, 4); this.drawBigMap(); }, { passive: false });
    $('map-search').addEventListener('input', () => this.fillMapList());
    const cats = [['all', 'Everything'], ['academic', 'Academic'], ['hostel', 'Hostels'], ['food', 'Food'], ['sports', 'Sports'], ['landmark', 'Landmarks'], ['services', 'Services']];
    const f = $('map-filters');
    for (const [k, l] of cats) { const b = document.createElement('button'); b.textContent = l; b.dataset.k = k; b.className = k === 'all' ? 'on' : ''; b.onclick = () => { this.filter = k; f.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b)); this.fillMapList(); this.drawBigMap(); }; f.appendChild(b); }
  }

  openMap() {
    this.openPanel('map-panel');
    this.mapView.cx = this.player.pos.x; this.mapView.cz = this.player.pos.z;
    requestAnimationFrame(() => { this.drawBigMap(); this.fillMapList(); });
  }

  matchFilter(p) { return this.filter === 'all' || (this.filter === 'hostel' ? p.cat?.startsWith('hostel') : p.cat === this.filter); }

  fillMapList() {
    const q = $('map-search').value.trim().toLowerCase();
    const ul = $('map-list'); ul.innerHTML = '';
    const list = this.places.filter((p) => this.matchFilter(p) && (!q || (p.name + ' ' + (p.short || '') + ' ' + (p.alt || '')).toLowerCase().includes(q)))
      .map((p) => ({ p, d: Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z) })).sort((a, b) => a.d - b.d);
    for (const { p, d } of list.slice(0, 120)) {
      const li = document.createElement('li');
      li.innerHTML = `<span>${this.discovered.has(p.id) ? '<span class="done">●</span> ' : ''}${p.name}${p.short && p.short !== p.name ? ` <small>${p.short}</small>` : ''}</span><small>${d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'}</small>`;
      li.onclick = () => this.selectOnMap(p);
      ul.appendChild(li);
    }
  }

  selectOnMap(p) {
    this.mapSel = p;
    this.mapView.cx = p.x; this.mapView.cz = p.z;
    this.drawBigMap();
    this.openPlaceFromMap(p);
  }

  openPlaceFromMap(p) {
    const extra = this.placeActions;
    this.placeActions = (q) => [
      ['Set route ✦', () => { this.setWaypoint(q); this.closePanels(); this.toast('Route set', `Follow the gold beam to ${q.name}`); }, true],
      ['Teleport', () => { this.goTo(q); this.closePanels(); }],
      ...(extra ? extra(q).filter((a) => !/route|Teleport/i.test(a[0])) : []),
    ];
    this.openPlace(p);
    this.placeActions = extra;
  }

  goTo(p) {
    // land on the nearest walkable spot outside the footprint
    let x = p.x, z = p.z;
    if (p.b?.entrance) { x = p.b.entrance.mx + p.b.entrance.nx * 9; z = p.b.entrance.mz + p.b.entrance.nz * 9; }
    else if (p.b) { const e = p.b.pts[0]; x = e[0] + (e[0] - p.x) * 0.15; z = e[1] + (e[1] - p.z) * 0.15; }
    const r = this.world.collide(x, z, 0.5);
    this.player.teleport(r[0], r[1], Math.atan2(p.x - r[0], p.z - r[1]));
  }

  drawBigMap() {
    const cv = $('bigmap');
    const r = cv.getBoundingClientRect();
    const dpr = Math.min(2, devicePixelRatio);
    cv.width = r.width * dpr; cv.height = r.height * dpr;
    const x = cv.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const { cx, cz, scale } = this.mapView;
    const pc = this.world.painted, ext = this.world.ext;
    x.fillStyle = '#b39a74'; x.fillRect(0, 0, r.width, r.height);
    x.imageSmoothingQuality = 'high';
    const sx = (ext.x0 - cx) * scale + r.width / 2, sy = (ext.z0 - cz) * scale + r.height / 2;
    x.drawImage(pc.canvas, sx, sy, (ext.x1 - ext.x0) * scale, (ext.z1 - ext.z0) * scale);
    const W = (px, pz) => [(px - cx) * scale + r.width / 2, (pz - cz) * scale + r.height / 2];
    // buildings
    x.lineWidth = 1;
    for (const b of this.data.buildings) {
      x.beginPath(); b.pts.forEach((p, i) => { const [a, c] = W(p[0], p[1]); i ? x.lineTo(a, c) : x.moveTo(a, c); }); x.closePath();
      x.fillStyle = b.display ? (b.meta?.cat?.startsWith('hostel') ? '#e9c98f' : '#f4efe4') : '#d8cfbf'; x.fill(); x.strokeStyle = 'rgba(60,50,30,.5)'; x.stroke();
    }
    // labels
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const dotCol = { academic: '#1f4aa8', 'hostel-men': '#b45309', 'hostel-women': '#be185d', food: '#dc2626', sports: '#15803d', services: '#6b7280', landmark: '#7c3aed' };
    // labels with simple collision avoidance: important places claim space first
    const prio = (p) => (p.cat === 'academic' ? 0 : p.cat === 'landmark' ? 1 : p.cat?.startsWith('hostel') ? 2 : p.cat === 'sports' ? 3 : p.cat === 'food' ? 4 : 5) - (p.b?.h > 25 ? 0.5 : 0) - Math.min(0.9, (p.b?.a || 0) / 6000);
    const taken = [];
    const sorted = this.places.filter((p) => this.matchFilter(p)).sort((a, b) => prio(a) - prio(b));
    for (const p of sorted) {
      const [a, c] = W(p.x, p.z);
      if (a < -50 || c < -20 || a > r.width + 50 || c > r.height + 20) continue;
      const big = p.cat === 'academic' || p.cat === 'landmark';
      const label = scale < 0.7 && p.short ? p.short : p.name.replace(/^(MH|LH) /, scale < 0.9 ? '' : '$1 ');
      x.font = `${big ? 700 : 600} ${big ? 12.5 : 11}px "DM Sans", sans-serif`;
      const tw = x.measureText(label).width + 6, th = 15;
      const box = [a - tw / 2, c - th / 2, a + tw / 2, c + th / 2];
      const hit = taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
      x.fillStyle = dotCol[p.cat] || '#444';
      if (hit) { x.beginPath(); x.arc(a, c, 2.5, 0, 7); x.fill(); continue; }
      taken.push(box);
      x.lineWidth = 3.5; x.strokeStyle = 'rgba(255,255,255,.92)'; x.strokeText(label, a, c);
      x.fillText(label, a, c);
    }
    if (this.mapSel) { const [a, c] = W(this.mapSel.x, this.mapSel.z); x.strokeStyle = '#f2c14e'; x.lineWidth = 3; x.beginPath(); x.arc(a, c, 16, 0, 7); x.stroke(); }
    if (this.waypoint) { const [a, c] = W(this.waypoint.x, this.waypoint.z); x.fillStyle = '#f2c14e'; x.beginPath(); x.arc(a, c, 6, 0, 7); x.fill(); }
    // me
    const [mx, mz] = W(this.player.pos.x, this.player.pos.z);
    x.save(); x.translate(mx, mz); x.rotate(-this.player.heading + Math.PI);
    x.fillStyle = '#1f4aa8'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -9); x.lineTo(6, 7); x.lineTo(0, 3); x.lineTo(-6, 7); x.closePath(); x.fill(); x.stroke();
    x.restore();
  }

  drawMinimap() {
    const x = this.miniCtx, S = 200, pc = this.world.painted, ext = this.world.ext;
    const scale = 0.9; // px per metre
    const p = this.player.pos;
    x.save();
    x.fillStyle = '#b39a74'; x.fillRect(0, 0, S, S);
    x.translate(S / 2, S / 2);
    x.rotate(this.player.yaw - Math.PI);
    x.drawImage(pc.canvas, (ext.x0 - p.x) * scale, (ext.z0 - p.z) * scale, (ext.x1 - ext.x0) * scale, (ext.z1 - ext.z0) * scale);
    x.fillStyle = 'rgba(244,239,228,.95)'; x.strokeStyle = 'rgba(60,50,30,.5)';
    for (const b of this.world.buildingGrid.query(p.x, p.z, 160)) {
      x.beginPath(); b.pts.forEach((q, i) => { const a = (q[0] - p.x) * scale, c = (q[1] - p.z) * scale; i ? x.lineTo(a, c) : x.moveTo(a, c); }); x.closePath(); x.fill(); x.stroke();
    }
    if (this.waypoint) {
      const a = (this.waypoint.x - p.x) * scale, c = (this.waypoint.z - p.z) * scale;
      const d = Math.hypot(a, c), k = d > 90 ? 90 / d : 1;
      x.fillStyle = '#f2c14e'; x.strokeStyle = '#000'; x.beginPath(); x.arc(a * k, c * k, 5, 0, 7); x.fill(); x.stroke();
    }
    this.minimapExtra?.(x, p, scale);
    x.restore();
    x.save(); x.translate(S / 2, S / 2); x.rotate(-(this.player.heading - this.player.yaw));
    x.fillStyle = '#1f4aa8'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -8); x.lineTo(6, 6); x.lineTo(0, 2); x.lineTo(-6, 6); x.closePath(); x.fill(); x.stroke();
    x.restore();
    document.querySelector('.mini-n').style.transform = `translateX(-50%) rotate(0deg)`;
    const ang = this.player.yaw - Math.PI;
    const n = document.querySelector('.mini-n');
    n.style.left = 100 + Math.sin(-ang) * -86 + 'px'; n.style.top = 92 - Math.cos(-ang) * 86 + 'px';
  }

  update(dt, t) {
    if (this.state !== 'play') return;
    const h = this.hours();
    const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
    $('clock').textContent = `IST ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
    $('time-icon').textContent = h < 6 || h > 19 ? '🌙' : h > 16.8 ? '🌇' : '☀';
    this.frameN = (this.frameN || 0) + 1;
    const p = this.player.pos;
    if (this.frameN % 2 === 0) this.drawMinimap();
    if (this.frameN % 10 === 0) {
      this.whereNow = this.world.whereAmI(p.x, p.z);
      $('where').textContent = this.whereNow;
      const near = this.nearestPlace(p.x, p.z, 22);
      if (near) this.discover(near);
      const close = this.nearestPlace(p.x, p.z, 12);
      this.interact = close;
      const custom = this.promptOverride?.();
      const pr = $('prompt');
      if (custom) { pr.innerHTML = custom; pr.hidden = false; }
      else if (close) { pr.innerHTML = `<kbd>E</kbd>About ${close.name}`; pr.hidden = false; }
      else pr.hidden = true;
      if (this.waypoint && Math.hypot(this.waypoint.x - p.x, this.waypoint.z - p.z) < (this.waypoint.b ? 40 : 18)) {
        const w = this.waypoint; this.setWaypoint(null);
        this.toast('Arrived', w.name);
        this.emit('arrive', w);
        if (this.tour) setTimeout(() => this.nextTour(), 1800);
      }
    }
    if (this.beam.visible) this.beam.material.opacity = 0.25 + Math.sin(t * 3) * 0.08;
  }
}
