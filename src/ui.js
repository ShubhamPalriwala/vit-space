// Everything on top of the 3D view: welcome + ID card, HUD, minimap, campus map, place cards, discoveries,
// scenic tour, photo mode + postcards, settings, about, touch controls.
import * as THREE from 'three';
import { pointInPoly } from './world/geo.js';

const $ = (id) => document.getElementById(id);
const CAT_LABEL = { academic: 'ACADEMIC', 'hostel-men': "MEN'S HOSTEL", 'hostel-women': "LADIES' HOSTEL", food: 'FOOD', sports: 'SPORTS', services: 'SERVICES', landmark: 'LANDMARK', other: 'PLACE', hostel: 'HOSTEL' };
const TIMES = [[7.2, '🌤', 'Morning'], [12.5, '☀', 'Noon'], [17.6, '🌇', 'Golden hour'], [20.5, '🌙', 'Night'], [null, '🕘', 'Live IST']];
const DOT_COL = { academic: '#1f4aa8', 'hostel-men': '#b45309', 'hostel-women': '#be185d', food: '#dc2626', sports: '#15803d', services: '#6b7280', landmark: '#7c3aed' };
// the scenic tour: Main Gate → MB → Anna Audi → library → Foodys → TT → lake → SJT → PRP → men's hostels → stadium
const TOUR = ['Main Gate Fountain', 'Main Building', 'Anna Auditorium', 'Periyar E.V.R. Central Library', 'Foodys', 'Technology Tower', 'VIT Lake', 'Silver Jubilee Tower', 'Pearl Research Park', 'MH Q Block', 'Outdoor Stadium'];
const INTRO = ['Technology Tower', 'VIT Lake', 'Silver Jubilee Tower', 'SJT Ground', 'Pearl Research Park', 'Ruby Tower (under construction)', 'Foodys', 'Sir M. Visvesvaraya Block', 'TT Fountain Garden'];
const BASE_PANELS = ['map-panel', 'place-card', 'help-panel', 'menu-panel', 'settings-panel', 'about-panel', 'postcard-panel'];
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const store = { get: (k, d) => { const v = localStorage.getItem(k); return v == null ? d : v; }, set: (k, v) => localStorage.setItem(k, String(v)) };
// first sentence of a description, not fooled by "Dr." or "M." initials; capped for the small tour card
const firstSentence = (t) => {
  const re = /[.!?](?=\s|$)/g;
  let m;
  while ((m = re.exec(t))) { const before = t.slice(0, m.index).split(/\s/).pop(); if (!/^(Dr|Mr|Mrs|Ms|St|Sr|Jr|Prof|No|vs|[A-Z]|[A-Z]\.[A-Z]|[A-Z]\.[A-Z]\.[A-Z])$/.test(before)) { t = t.slice(0, m.index + 1); break; } }
  return t.length > 150 ? t.slice(0, 147).replace(/\s\S*$/, '') + '…' : t;
};
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');

export class UI {
  constructor(ctx) {
    Object.assign(this, ctx);
    this.state = 'welcome';
    this.introT = 0;
    this.introFocus = new THREE.Vector3(-80, 0, 140);
    let disc = [];
    try { disc = JSON.parse(localStorage.getItem('vit.disc') || '[]'); } catch { /* fresh start */ }
    this.discovered = new Set(disc);
    this.places = this.world.places;
    this.listeners = [];
    this.timeIdx = 4;
    this.waypoint = null;
    this.toastQ = [];
    this.mapView = { cx: 0, cz: 60, scale: 1.0 };
    this.filter = 'all';
    this.interact = null;
    this.keyDownAt = {};
    this.moved = 0;
    this.sens = +store.get('vit.sens', 1) || 1;
    this.invertY = store.get('vit.invert', '0') === '1';
    document.body.classList.toggle('no-tags', store.get('vit.tags', '1') === '0');
    document.body.classList.toggle('no-hint', store.get('vit.hint', '1') === '0');
    this.bindWelcome();
    this.bindKeys();
    this.bindPointer();
    this.bindMap();
    this.bindPanels();
    this.bindSettings();
    this.bindPhoto();
    $('home').addEventListener('click', () => this.openPanel('about-panel'));
    $('time-btn').addEventListener('click', () => this.cycleTime());
    $('disc-btn').addEventListener('click', () => this.openMap());
    $('menu-btn').addEventListener('click', () => this.openPanel('menu-panel'));
    document.querySelector('.mini-wrap').addEventListener('click', () => this.openMap());
    // a click on a HUD button should never leave keyboard focus on it: Space/Enter would press it again
    $('hud').addEventListener('click', (e) => { if (e.target.closest('button') && this.state === 'play' && !this.anyPanelOpen()) setTimeout(() => $('world').focus({ preventScroll: true }), 0); });
    $('disc-t').textContent = this.places.length;
    $('disc-n').textContent = this.discCount();
    this.miniCtx = $('minimap').getContext('2d');
    this.makeWaypointBeam();
    this.syncSoundIcons();
  }

  discCount() { return [...this.discovered].filter((id) => this.places.some((p) => p.id === id)).length; }

  // ---------- welcome
  bindWelcome() {
    const { me, PROGRAMMES, HOSTELS } = this;
    const yr = $('f-year');
    for (let y = 26; y >= 19; y--) yr.add(new Option(`20${y} batch`, y));
    const pr = $('f-prog');
    for (const [code, name] of PROGRAMMES) pr.add(new Option(`${code} · ${name}`, code));
    const ho = $('f-hostel');
    ho.add(new Option('Day scholar / just visiting', ''));
    for (const h of HOSTELS) ho.add(new Option(h.name, h.id));
    $('f-name').value = me.name; yr.value = me.year; pr.value = me.prog; ho.value = me.hostel;
    const looks = document.querySelectorAll('#f-look button');
    const setLook = (v) => looks.forEach((x) => { x.classList.toggle('on', x.dataset.v === v); x.setAttribute('aria-checked', x.dataset.v === v); });
    setLook(me.look);
    looks.forEach((b) => b.addEventListener('click', () => { me.look = b.dataset.v; setLook(me.look); this.refreshCard(); }));
    const upd = () => { me.name = $('f-name').value.trim(); me.year = +yr.value; me.prog = pr.value; me.hostel = ho.value; this.refreshCard(); };
    for (const el of [$('f-name'), yr, pr, ho]) { el.addEventListener('input', upd); el.addEventListener('change', upd); }
    $('entry-form').addEventListener('submit', (e) => { e.preventDefault(); upd(); this.start(false); });
    $('tour').addEventListener('click', () => { upd(); this.start(true); });
    this.refreshCard();
  }

  refreshCard() {
    const { me } = this;
    $('id-name').textContent = (me.name || 'Guest Student').toUpperCase();
    $('id-reg').textContent = this.regOf(me);
    $('id-prog').textContent = this.PROGRAMMES.find((p) => p[0] === me.prog)?.[1] || me.prog;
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
    const card = $('idcard');
    card.classList.remove('bump'); void card.offsetWidth; card.classList.add('bump');
  }

  showWelcome() {
    this.state = 'welcome';
    this.closePanels();
    if (document.body.classList.contains('photo')) this.togglePhoto(false);
    $('welcome').hidden = false; $('hud').hidden = true;
    this.player.keys.clear();
    this.toastQ.length = 0; clearTimeout(this.toastT); this.toastBusy = false; this.toastCur = null; $('toast').hidden = true;
    this.endTour(true);
    if (this.started && !matchMedia('(pointer: coarse)').matches) setTimeout(() => $('f-name').focus({ preventScroll: true }), 50);
  }

  start(tour) {
    const { me } = this;
    localStorage.setItem('vit.id', JSON.stringify(me));
    this.player.setLook(this.lookOf(me), this.regOf(me));
    $('welcome').hidden = true; $('hud').hidden = false;
    if (matchMedia('(pointer: coarse)').matches) {
      $('touch').hidden = false; document.body.classList.add('touch-ui'); this.bindTouch();
      $('hint').innerHTML = '<span>Stick: walk</span><span>Drag right side: look</span><span>☰ more</span>';
    }
    const first = !this.started;
    if (first || tour) {
      // enter through the main gate (the tour always starts there)
      this.player.teleport(-465, 378, Math.PI); this.player.pitch = 0.24; this.player.targetDist = 8;
    }
    if (first) {
      this.started = true;
      setTimeout(() => this.toast('VIT Vellore', 'Welcome, ' + (me.name || 'fresher') + ' · ' + this.regOf(me)), 400);
    }
    this.showHint();
    this.state = 'play';
    this.emit('start');
    if (tour) this.startTour();
    $('world').focus({ preventScroll: true });
  }

  // ---------- scenic tour
  startTour() {
    const stops = TOUR.map((n) => this.places.find((p) => p.name === n)).filter(Boolean);
    if (!stops.length) return;
    // a class mission and the tour would fight over the gold beam, so park the mission
    if (this.gameplay?.mission) document.querySelector('#mission [data-a="later"]')?.click();
    this.tour = stops; this.tourI = -1; this.tourN = stops.length;
    // the route starts at the Main Gate
    if (Math.hypot(this.player.pos.x + 465, this.player.pos.z - 378) > 40) this.player.teleport(-465, 378, Math.PI);
    if (this.player.mode === 'walk') this.player.toggleCycle();
    this.syncDock();
    const touch = document.body.classList.contains('touch-ui');
    this.toast('Scenic tour', touch ? 'You’re on your cycle. Push the stick up to pedal and follow the gold beam.' : 'You’re on your cycle. W to pedal, A/D to steer, follow the gold beam.');
    this.nextTour();
  }

  nextTour() {
    if (!this.tour) return;
    this.tourI++;
    if (this.tourI >= this.tour.length) {
      this.endTour(true);
      this.toast('Tour complete', 'That’s the campus. Press M to explore the rest, or C for your timetable.');
      return;
    }
    const p = this.tour[this.tourI];
    this.setWaypoint(p);
    this.renderTourCard();
  }

  renderTourCard(arrived) {
    const el = $('tour-card');
    if (!this.tour) { el.hidden = true; return; }
    const p = this.tour[this.tourI];
    const blurb = firstSentence(p.desc || this.fallbackDesc(p));
    const d = Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z);
    el.innerHTML = `<div class="tc-k"><span>SCENIC TOUR</span><span>STOP ${this.tourI + 1} OF ${this.tourN}</span></div>
      <div class="tc-t">${esc(p.name)}</div><div class="tc-s">${esc(blurb)}</div>
      <div class="tc-bar"><i style="width:${((this.tourI + (arrived ? 1 : 0)) / this.tourN) * 100}%"></i></div>
      <div class="tc-row"><span class="tc-d" id="tc-d">${arrived ? 'You’re here' : this.fmtDist(d) + ' away'}</span><button data-t="about">About</button><button data-t="skip">${this.tourI + 1 < this.tourN ? 'Next stop' : 'Finish'}</button><button data-t="end" class="ghost-x" aria-label="End tour">End</button></div>`;
    el.hidden = false;
    el.querySelectorAll('[data-t]').forEach((b) => (b.onclick = () => {
      const t = b.dataset.t;
      if (t === 'skip') { clearTimeout(this.tourT); this.nextTour(); }
      else if (t === 'end') { this.endTour(); this.toast('Tour ended', 'Press M any time to pick a place.'); }
      else if (t === 'about') this.openPlace(p);
    }));
  }

  endTour(silent) {
    clearTimeout(this.tourT);
    if (this.tour && this.waypoint && this.tour.includes(this.waypoint)) this.setWaypoint(null);
    this.tour = null;
    $('tour-card').hidden = true;
  }

  fmtDist(d) { return d < 1000 ? Math.round(d) + ' m' : (d / 1000).toFixed(1) + ' km'; }

  updateIntro(dt, t) {
    // slow cinematic drift across TT, the lake and SJT behind the welcome screen
    this.introT += dt * (reduceMotion.matches ? 0.25 : 1);
    const a = this.introT * 0.02;
    const k = (Math.sin(a) + 1) / 2;
    const c = new THREE.Vector3(-60 + k * 300, 0, 120 - k * 20);
    this.introFocus.copy(c);
    this.camera.position.set(c.x + 140, 70 + (reduceMotion.matches ? 0 : Math.sin(a * 1.3) * 10), c.z + 260);
    this.camera.lookAt(c.x - 40, 25, c.z);
    // "you're looking at": the biggest named landmark near the middle of the frame
    if ((this.introN = (this.introN || 0) + 1) % 45 === 1) {
      let best = null, bd = Infinity;
      // the copy covers the left half, so aim a little right of the look target
      for (const p of this.introPlaces ||= this.places.filter((q) => INTRO.includes(q.name))) {
        const d = Math.hypot(p.x - (c.x + 20), p.z - (c.z - 30));
        if (d < bd) { bd = d; best = p; }
      }
      if (best && $('intro-place').textContent !== best.name) {
        const cap = $('intro-cap');
        cap.classList.remove('in'); void cap.offsetWidth;
        $('intro-place').textContent = best.name; cap.classList.add('in');
      }
    }
  }

  // ---------- input
  isTyping(t) { return t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA' || t.isContentEditable); }

  bindKeys() {
    addEventListener('keydown', (e) => {
      const t = e.target;
      if (e.code === 'Escape') {
        if (this.anyPanelOpen()) { e.preventDefault(); this.closePanels(); return; }
        if (document.body.classList.contains('photo')) { this.togglePhoto(false); return; }
      }
      // keep Tab inside an open dialog
      if (e.key === 'Tab') {
        const panel = this.allPanels().map((id) => $(id)).find((el) => el && !el.hidden);
        if (panel) {
          const f = [...panel.querySelectorAll('button, [href], input, select, [tabindex="0"]')].filter((el) => !el.hidden && el.offsetParent !== null);
          if (f.length) {
            const i = f.indexOf(document.activeElement);
            if (i < 0 || (e.shiftKey && i === 0) || (!e.shiftKey && i === f.length - 1)) { e.preventDefault(); f[e.shiftKey ? (i <= 0 ? f.length - 1 : i - 1) : (i < 0 ? 0 : 0)].focus(); }
          }
          return;
        }
      }
      if (this.isTyping(t)) {
        if (t.id === 'map-search' && e.key === 'Enter') { const first = this.mapResults?.[0]; if (first) { t.blur(); this.selectOnMap(first.p); } }
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return; // leave browser shortcuts (⌘R, Ctrl+C, ⌘P…) alone
      if (this.state !== 'play') return;
      // keys pressed while a dialog is open belong to the dialog (Tab, Enter, Space on its buttons)
      const inDialog = t?.closest?.('.panel');
      if (inDialog && (e.code === 'Space' || e.code === 'Enter' || e.code === 'Tab')) return;
      this.player.keys.add(e.code);
      if (e.repeat) return;
      this.keyDownAt[e.code] = performance.now();
      const k = e.code;
      // with a dialog open only the panel toggles work; F/E/P/T… wait until you're back in the world
      if (this.anyPanelOpen() && !['KeyM', 'KeyH', 'KeyC', 'KeyN'].includes(k) && e.key !== '?') return;
      const photo = document.body.classList.contains('photo');
      if (photo && (k === 'KeyP' || k === 'Enter')) { e.preventDefault(); this.snapPostcard(); return; }
      if (k === 'KeyF') this.toggleCycle();
      if (k === 'KeyM') this.panelOpen('map-panel') ? this.closePanels() : this.openMap();
      if (k === 'KeyH' || e.key === '?') this.panelOpen('help-panel') ? this.closePanels() : this.openPanel('help-panel');
      if (k === 'KeyT') this.cycleTime();
      if (k === 'KeyR') { this.player.fast = !this.player.fast; this.toast('Fast mode ' + (this.player.fast ? 'on' : 'off'), this.player.fast ? 'Late for a CAT? Zoom.' : ''); }
      if (k === 'KeyP' && !photo && !this.anyPanelOpen()) this.togglePhoto(true);
      if (k === 'KeyE') this.doInteract();
      if (k === 'KeyB') this.emit('bell');
      if (k === 'KeyC') this.emit('timetable');
      if (k === 'KeyN') setTimeout(() => this.syncSoundIcons(), 0);
      if (k === 'Space' || k.startsWith('Arrow')) e.preventDefault();
    });
    addEventListener('keyup', (e) => {
      const c = e.code;
      // a quick tap can go down and up between two frames; keep it alive for one frame so Space still jumps
      const held = performance.now() - (this.keyDownAt[c] || 0);
      if (held < 60) setTimeout(() => this.player.keys.delete(c), 60 - held);
      else this.player.keys.delete(c);
    });
    addEventListener('blur', () => this.player.keys.clear());
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.player.keys.clear(); });
  }

  toggleCycle() {
    const m = this.player.toggleCycle();
    this.toast(m === 'cycle' ? 'On your cycle' : 'On foot', m === 'cycle' ? 'W/S pedal · A/D steer · Space bunny hop · B bell' : 'Shift to run');
    this.syncDock();
  }

  bindPointer() {
    const c = $('world');
    let drag = null;
    c.addEventListener('pointerdown', (e) => { if (e.pointerType === 'touch' && e.clientX < innerWidth * 0.4) return; drag = { x: e.clientX, y: e.clientY, id: e.pointerId }; this.player.dragging = true; c.setPointerCapture(e.pointerId); c.classList.add('dragging'); });
    c.addEventListener('pointermove', (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const s = (e.pointerType === 'touch' ? 0.006 : 0.0045) * this.sens;
      this.player.lookTouch.dx += (e.clientX - drag.x) * s; this.player.lookTouch.dy += (e.clientY - drag.y) * s * (this.invertY ? -1 : 1);
      drag.x = e.clientX; drag.y = e.clientY;
    });
    const up = () => { drag = null; this.player.dragging = false; c.classList.remove('dragging'); };
    c.addEventListener('pointerup', up); c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', (e) => { this.player.targetDist = THREE.MathUtils.clamp(this.player.targetDist * (1 + Math.sign(e.deltaY) * 0.12), 2.2, 60); e.preventDefault(); }, { passive: false });
  }

  bindTouch() {
    if (this.touchBound) return; this.touchBound = true;
    const stick = document.querySelector('.stick'), knob = stick.querySelector('i');
    let id = null, cx = 0, cy = 0;
    stick.addEventListener('pointerdown', (e) => { id = e.pointerId; const r = stick.getBoundingClientRect(); cx = r.left + r.width / 2; cy = r.top + r.height / 2; stick.setPointerCapture(id); stick.classList.add('on'); move(e); });
    const move = (e) => { if (e.pointerId !== id) return; let dx = (e.clientX - cx) / 55, dy = (e.clientY - cy) / 55; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } this.player.touch.x = dx; this.player.touch.y = dy; knob.style.transform = `translate(${dx * 38}px, ${dy * 38}px)`; };
    stick.addEventListener('pointermove', move);
    const end = () => { id = null; this.player.touch.x = this.player.touch.y = 0; knob.style.transform = ''; stick.classList.remove('on'); };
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
  allPanels() { return [...BASE_PANELS, ...(this.extraPanels || [])]; }
  panelOpen(id) { const el = $(id); return !!el && !el.hidden; }
  anyPanelOpen() { return this.allPanels().some((id) => this.panelOpen(id)); }
  openPanel(id) {
    const wasOpen = this.anyPanelOpen();
    if (!wasOpen) this.returnFocus = document.activeElement;
    this.closePanels(true);
    const el = $(id);
    if (!el) return;
    el.hidden = false;
    $('scrim').hidden = false;
    document.body.classList.add('panel-open');
    this.player.frozen = true; this.player.keys.clear();
    if (id === 'settings-panel') this.syncSettings();
    if (id === 'menu-panel') this.syncSoundIcons();
    // move focus into the dialog (on its close button) so Tab / screen readers land in it
    requestAnimationFrame(() => { if (!el.hidden && !el.contains(document.activeElement)) (el.querySelector('.x') || el).focus?.({ preventScroll: true }); });
  }
  closePanels(keepFocus) {
    for (const id of this.allPanels()) { const el = $(id); if (el) el.hidden = true; }
    $('scrim').hidden = true;
    this.player.frozen = false;
    document.body.classList.remove('panel-open');
    if (keepFocus === true) return;
    if (this.state === 'play') $('world').focus({ preventScroll: true });
    else if (this.returnFocus?.isConnected) this.returnFocus.focus({ preventScroll: true });
    this.returnFocus = null;
  }

  bindPanels() {
    document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => this.closePanels()));
    $('scrim').addEventListener('click', () => this.closePanels());
    document.querySelectorAll('[data-open]').forEach((b) => b.addEventListener('click', () => this.openPanel(b.dataset.open)));
    $('help-tour').addEventListener('click', () => { this.closePanels(); this.startTour(); });
    // dock (desktop) and menu (phones) share the same actions
    const act = (a) => {
      if (a === 'map') return this.openMap();
      if (a === 'cycle') { this.closePanels(); return this.toggleCycle(); }
      if (a === 'timetable') { this.closePanels(); return this.emit('timetable'); }
      if (a === 'photo') { this.closePanels(); return this.togglePhoto(true); }
      if (a === 'time') return this.cycleTime();
      if (a === 'sound') return this.toggleSound();
      if (a === 'tour') { this.closePanels(); return this.startTour(); }
      if (a === 'settings') return this.openPanel('settings-panel');
      if (a === 'help') return this.panelOpen('help-panel') ? this.closePanels() : this.openPanel('help-panel');
      if (a === 'about') return this.openPanel('about-panel');
    };
    document.querySelectorAll('[data-act]').forEach((b) => b.addEventListener('click', () => act(b.dataset.act)));
  }

  // ---------- settings
  toggleSound() {
    // src/audio.js owns the sound and listens for N; it only reacts while playing, so borrow the play state
    const s = this.state; this.state = 'play';
    dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', key: 'n' }));
    dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyN', key: 'n' }));
    this.state = s;
    this.syncSoundIcons();
  }
  muted() { return store.get('vit.mute', '0') === '1'; }
  syncSoundIcons() {
    const m = this.muted();
    document.querySelectorAll('[data-act="sound"] use').forEach((u) => u.setAttribute('href', m ? '#i-mute' : '#i-sound'));
    document.querySelectorAll('[data-act="sound"]').forEach((b) => { b.classList.toggle('off', m); if (b.dataset.tip) b.dataset.tip = m ? 'Sound is off' : 'Sound is on'; });
    document.querySelectorAll('.snd-l').forEach((s) => (s.textContent = m ? 'Sound: off' : 'Sound: on'));
    const cb = $('set-sound'); if (cb) cb.checked = !m;
  }
  syncDock() {
    const b = document.querySelector('.dock [data-act="cycle"]');
    if (b) { b.classList.toggle('on', this.player.mode === 'cycle'); b.dataset.tip = this.player.mode === 'cycle' ? 'Get off your cycle' : 'Hop on your cycle'; }
  }

  bindSettings() {
    const qs = document.querySelectorAll('#set-q button');
    qs.forEach((b) => b.addEventListener('click', () => {
      const q = b.dataset.q;
      if (+q === this.quality) return;
      store.set('vit.q', q);
      const u = new URL(location.href); u.searchParams.set('q', q);
      location.replace(u.toString());
    }));
    const sens = $('set-sens');
    sens.addEventListener('input', () => { this.sens = +sens.value; store.set('vit.sens', this.sens); $('set-sens-v').textContent = this.sens.toFixed(1) + '×'; });
    $('set-invert').addEventListener('change', (e) => { this.invertY = e.target.checked; store.set('vit.invert', this.invertY ? 1 : 0); });
    $('set-sound').addEventListener('change', (e) => { if (e.target.checked === this.muted()) this.toggleSound(); });
    $('set-tags').addEventListener('change', (e) => { document.body.classList.toggle('no-tags', !e.target.checked); store.set('vit.tags', e.target.checked ? 1 : 0); });
    $('set-hint').addEventListener('change', (e) => { document.body.classList.toggle('no-hint', !e.target.checked); store.set('vit.hint', e.target.checked ? 1 : 0); if (e.target.checked) this.showHint(); });
    $('set-reset').addEventListener('click', () => {
      if (!confirm('Reset your ID card, discoveries, attendance and settings on this device?')) return;
      for (const k of Object.keys(localStorage)) if (k.startsWith('vit.')) localStorage.removeItem(k);
      location.replace(location.pathname);
    });
  }

  syncSettings() {
    const qBtns = [...document.querySelectorAll('#set-q button')];
    let near = qBtns[0];
    for (const b of qBtns) if (Math.abs(+b.dataset.q - this.quality) < Math.abs(+near.dataset.q - this.quality)) near = b;
    qBtns.forEach((b) => { b.classList.toggle('on', b === near); b.setAttribute('aria-checked', b === near); });
    $('set-q-note').textContent = `Lower settings draw fewer trees, people and shadows. Reloads the page.${this.qualitySource === 'auto' ? ' Picked automatically for this device.' : ''}`;
    $('set-sens').value = this.sens; $('set-sens-v').textContent = this.sens.toFixed(1) + '×';
    $('set-invert').checked = this.invertY;
    $('set-tags').checked = !document.body.classList.contains('no-tags');
    $('set-hint').checked = !document.body.classList.contains('no-hint');
    this.syncSoundIcons();
  }

  // ---------- controls hint: visible on entry, fades once you've found your feet
  showHint() {
    const h = $('hint');
    h.classList.remove('faded');
    this.moved = 0;
    clearTimeout(this.hintT);
    this.hintT = setTimeout(() => h.classList.add('faded'), 30000);
  }

  cycleTime() {
    this.timeIdx = (this.timeIdx + 1) % TIMES.length;
    const [t, , label] = TIMES[this.timeIdx];
    this.timeOverride = t;
    this.toast('Time', label + (t == null ? ' · follows the clock in India' : ''));
  }

  // ---------- photo mode + postcards
  bindPhoto() {
    $('pb-snap').addEventListener('click', () => this.snapPostcard());
    $('pb-exit').addEventListener('click', () => this.togglePhoto(false));
    $('post-again').addEventListener('click', () => { this.closePanels(); this.togglePhoto(true); });
    $('post-copy').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText('https://vit.space/'); $('post-note').textContent = 'Link copied: https://vit.space/'; } catch { $('post-note').textContent = 'Copy this link: https://vit.space/'; }
    });
    $('post-share').addEventListener('click', async () => {
      const file = this.postBlob && new File([this.postBlob], 'vit-space-postcard.png', { type: 'image/png' });
      const text = `Greetings from ${this.postPlace || 'VIT Vellore'}! Walk the VIT campus in your browser:`;
      try {
        if (file && navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: 'vit.space postcard', text, url: 'https://vit.space/' });
        else if (navigator.share) await navigator.share({ title: 'vit.space', text, url: 'https://vit.space/' });
        else { $('post-dl').click(); $('post-note').textContent = 'Saved the postcard. Attach it anywhere and add https://vit.space/'; }
      } catch (e) { if (e?.name !== 'AbortError') $('post-note').textContent = 'Sharing isn’t available here, so use Download instead.'; }
    });
  }

  togglePhoto(on = !document.body.classList.contains('photo')) {
    document.body.classList.toggle('photo', on);
    $('photo-bar').hidden = !on;
    if (on) { this.closePanels(true); this.player.frozen = false; $('world').focus({ preventScroll: true }); }
  }

  snapPostcard() {
    // render a clean frame (photo mode hides the HUD and tags) and frame it as a postcard
    this.renderer.render(this.scene, this.camera);
    const src = this.renderer.domElement;
    const W = 1600, H = 1100, M = 36, band = 150;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const x = c.getContext('2d');
    x.fillStyle = '#f7f1e3'; x.fillRect(0, 0, W, H);
    // photo: cover-fit into the window
    const pw = W - M * 2, ph = H - M - band;
    const sa = src.width / src.height, pa = pw / ph;
    let sw = src.width, sh = src.height, sx = 0, sy = 0;
    if (sa > pa) { sw = sh * pa; sx = (src.width - sw) / 2; } else { sh = sw / pa; sy = (src.height - sh) / 2; }
    x.drawImage(src, sx, sy, sw, sh, M, M, pw, ph);
    x.strokeStyle = 'rgba(0,0,0,.12)'; x.lineWidth = 2; x.strokeRect(M, M, pw, ph);
    // caption band
    const pp = this.player.pos, near = this.nearestPlace(pp.x, pp.z, 45);
    const place = near?.name || this.whereNow || 'VIT Vellore';
    this.postPlace = place;
    const by = H - band + 18;
    x.textBaseline = 'alphabetic';
    x.fillStyle = '#1f4aa8'; x.font = '800 20px "DM Sans", sans-serif';
    x.fillText('GREETINGS FROM', M + 4, by + 22);
    x.fillStyle = '#131722'; x.font = '62px "DM Serif Display", Georgia, serif';
    let name = place;
    while (x.measureText(name).width > W - 560 && name.length > 4) name = name.slice(0, -2);
    if (name !== place) name += '…';
    x.fillText(name, M, by + 88);
    const h = this.hours(); const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
    const date = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    x.fillStyle = '#6b7280'; x.font = '600 20px "DM Sans", sans-serif';
    x.fillText(`VIT Vellore · ${date} · ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')} IST`, M + 2, by + 120);
    // stamp
    const sx2 = W - M - 300, sy2 = H - band + 8, sw2 = 300, sh2 = band - 34;
    x.setLineDash([6, 5]); x.strokeStyle = '#1f4aa8'; x.lineWidth = 2; x.strokeRect(sx2, sy2, sw2, sh2); x.setLineDash([]);
    x.fillStyle = '#1f4aa8'; x.fillRect(sx2 + 12, sy2 + 12, 74, sh2 - 24);
    x.fillStyle = '#f2c14e'; x.font = '44px "DM Serif Display", Georgia, serif'; x.textAlign = 'center'; x.fillText('V', sx2 + 49, sy2 + sh2 / 2 + 15);
    x.textAlign = 'left'; x.fillStyle = '#131722'; x.font = '700 24px "JetBrains Mono", monospace'; x.fillText(this.regOf(this.me), sx2 + 104, sy2 + 44);
    x.fillStyle = '#374151'; x.font = '600 19px "DM Sans", sans-serif'; x.fillText((this.me.name || 'A VIT student').slice(0, 18), sx2 + 104, sy2 + 72);
    x.fillStyle = '#1f4aa8'; x.font = '800 18px "DM Sans", sans-serif'; x.fillText('vit.space', sx2 + 104, sy2 + 98);
    c.toBlob((blob) => {
      if (!blob) return;
      this.postBlob = blob;
      if (this.postURL) URL.revokeObjectURL(this.postURL);
      this.postURL = URL.createObjectURL(blob);
      $('post-img').src = this.postURL;
      const dl = $('post-dl'); dl.href = this.postURL; dl.download = `vit-space-${place.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}.png`;
      $('post-share').hidden = !navigator.share;
      $('post-note').textContent = navigator.share ? '' : 'Download it, then attach it anywhere along with https://vit.space/';
      this.togglePhoto(false);
      this.openPanel('postcard-panel');
    }, 'image/png');
  }

  // ---------- toasts: queued, so a discovery isn't wiped out by the next message a moment later
  toast(k, msg) {
    const key = k + '|' + (msg || '');
    if (this.toastCur === key || this.toastQ.some((t) => t.key === key)) return;
    this.toastQ.push({ k, msg, key });
    if (this.toastQ.length > 3) this.toastQ.splice(0, this.toastQ.length - 3);
    if (!this.toastBusy) this.nextToast();
    else if (performance.now() - this.toastAt > 1400) { clearTimeout(this.toastT); this.nextToast(); }
  }
  nextToast() {
    const el = $('toast');
    const t = this.toastQ.shift();
    if (!t) { el.hidden = true; this.toastBusy = false; this.toastCur = null; return; }
    el.innerHTML = `<div><small>${esc(t.k.toUpperCase())}</small>${esc(t.msg || '')}</div>`;
    el.hidden = false; el.classList.remove('in'); void el.offsetWidth; el.classList.add('in');
    this.toastBusy = true; this.toastCur = t.key; this.toastAt = performance.now();
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => this.nextToast(), this.toastQ.length ? 2000 : 3600);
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

  // distance to a place's footprint (0 inside an area like the lake or a ground), or to its point
  edgeDist(p, x, z) {
    const pts = p.b?.pts || p.area?.pts;
    if (!pts) return Math.hypot(p.x - x, p.z - z);
    if (p.area && pointInPoly(x, z, pts)) return 0;
    let d = Infinity;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const dx = b[0] - a[0], dz = b[1] - a[1]; const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); d = Math.min(d, Math.hypot(a[0] + dx * t - x, a[1] + dz * t - z)); }
    return d;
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
    const d = Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z);
    $('pc-alt').textContent = [p.short && p.short !== p.name ? p.short : '', p.alt, d > 40 ? this.fmtDist(d) + ' away' : ''].filter(Boolean).join(' · ');
    $('pc-desc').textContent = p.desc || this.fallbackDesc(p);
    const acts = $('pc-actions'); acts.innerHTML = '';
    const btn = (label, fn, primary) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = label; if (primary) b.className = 'primary'; b.onclick = fn; acts.appendChild(b); };
    for (const [label, fn, primary] of this.placeActions?.(p) || []) btn(label, fn, primary);
    btn('Back to exploring', () => this.closePanels());
    this.openPanel('place-card');
  }

  fallbackDesc(p) {
    if (p.cat === 'food') return `${p.name}, one of the many food counters keeping 30,000 students fed between classes.`;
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
    const n = this.discCount();
    $('disc-n').textContent = n;
    const chip = $('disc-btn'); chip.classList.remove('ping'); void chip.offsetWidth; chip.classList.add('ping');
    this.toast(`Discovered · ${n}/${this.places.length}`, p.name);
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
    // a waypoint set by anyone else (a class, the map) replaces the tour's current stop
    if (p && this.tour && !this.tour.includes(p)) this.endTour(true);
    this.waypoint = p;
    this.beam.visible = !!p;
    if (p) this.beam.position.set(p.x, 0, p.z);
  }

  // ---------- map
  bindMap() {
    const cv = $('bigmap');
    let drag = null;
    const pinch = new Map();
    cv.addEventListener('pointerdown', (e) => { pinch.set(e.pointerId, [e.clientX, e.clientY]); drag = { x: e.clientX, y: e.clientY, moved: 0 }; cv.setPointerCapture(e.pointerId); });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (pinch.size === 2 && pinch.has(e.pointerId)) {
        const [a, b] = [...pinch.values()]; const d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
        pinch.set(e.pointerId, [e.clientX, e.clientY]);
        const [c2, d2] = [...pinch.values()]; const d1 = Math.hypot(c2[0] - d2[0], c2[1] - d2[1]);
        if (d0 > 0) this.mapView.scale = THREE.MathUtils.clamp(this.mapView.scale * (d1 / d0), 0.15, 4);
        drag.moved = 99; this.drawBigMap(); return;
      }
      pinch.set(e.pointerId, [e.clientX, e.clientY]);
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); this.mapView.cx -= dx / this.mapView.scale; this.mapView.cz -= dy / this.mapView.scale; drag.x = e.clientX; drag.y = e.clientY; this.drawBigMap();
    });
    const up = (e) => {
      pinch.delete(e.pointerId);
      if (drag && drag.moved < 6 && e.type === 'pointerup') {
        const r = cv.getBoundingClientRect();
        const wx = this.mapView.cx + (e.clientX - r.left - r.width / 2) / this.mapView.scale, wz = this.mapView.cz + (e.clientY - r.top - r.height / 2) / this.mapView.scale;
        let best = null, bd = 18 / this.mapView.scale + 10;
        for (const p of this.places) { if (!this.matchFilter(p)) continue; const d = Math.hypot(p.x - wx, p.z - wz); if (d < bd) { bd = d; best = p; } }
        if (best) this.selectOnMap(best);
      }
      if (!pinch.size) drag = null;
    };
    cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', (e) => { e.preventDefault(); this.mapView.scale = THREE.MathUtils.clamp(this.mapView.scale * (e.deltaY > 0 ? 0.88 : 1.14), 0.15, 4); this.drawBigMap(); }, { passive: false });
    $('map-search').addEventListener('input', () => { this.fillMapList(); this.drawBigMap(); });
    const cats = [['all', 'Everything'], ['academic', 'Academic'], ['hostel', 'Hostels'], ['food', 'Food'], ['sports', 'Sports'], ['landmark', 'Landmarks'], ['services', 'Services']];
    const f = $('map-filters');
    for (const [k, l] of cats) { const b = document.createElement('button'); b.type = 'button'; b.textContent = l; b.dataset.k = k; b.className = k === 'all' ? 'on' : ''; b.setAttribute('aria-pressed', k === 'all'); b.onclick = () => { this.filter = k; f.querySelectorAll('button').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); }); this.fillMapList(); this.drawBigMap(); }; f.appendChild(b); }
    $('map-legend').innerHTML = [['academic', 'Academic'], ['hostel-men', "Men's hostel"], ['hostel-women', "Ladies' hostel"], ['food', 'Food'], ['sports', 'Sports'], ['landmark', 'Landmark']].map(([k, l]) => `<span><i style="background:${DOT_COL[k]}"></i>${l}</span>`).join('') + '<span><i class="lg-you"></i>You</span><span><i class="lg-way"></i>Route</span>';
  }

  openMap() {
    this.mapSel = null;
    this.openPanel('map-panel');
    this.mapView.cx = this.player.pos.x; this.mapView.cz = this.player.pos.z;
    requestAnimationFrame(() => { this.drawBigMap(); this.fillMapList(); });
  }

  matchFilter(p) { return this.filter === 'all' || (this.filter === 'hostel' ? p.cat?.startsWith('hostel') : p.cat === this.filter); }

  fillMapList() {
    const q = $('map-search').value.trim().toLowerCase();
    const ul = $('map-list'); ul.innerHTML = '';
    // exact short name (TT, SJT, MB) > exact name > name starts with the query > anywhere
    const rank = (p) => ((p.short || '').toLowerCase() === q ? 3 : p.name.toLowerCase() === q ? 2.5 : p.name.toLowerCase().startsWith(q) || (p.short || '').toLowerCase().startsWith(q) ? 1 : 0);
    // a search looks through everything, whatever filter chip is on
    const list = this.places.filter((p) => (q ? (p.name + ' ' + (p.short || '') + ' ' + (p.alt || '')).toLowerCase().includes(q) : this.matchFilter(p)))
      .map((p) => ({ p, d: Math.hypot(p.x - this.player.pos.x, p.z - this.player.pos.z) }))
      .sort((a, b) => (q ? rank(b.p) - rank(a.p) : 0) || a.d - b.d);
    this.mapResults = list;
    if (!list.length) { ul.innerHTML = `<li class="empty">No place called “${esc(q)}”. Try TT, SJT, Foodys or a block letter.</li>`; return; }
    for (const { p, d } of list.slice(0, 120)) {
      const li = document.createElement('li');
      li.tabIndex = 0; li.setAttribute('role', 'button');
      li.innerHTML = `<span><i class="cat-dot" style="background:${DOT_COL[p.cat] || '#444'}"></i>${esc(p.name)}${p.short && p.short !== p.name ? ` <small>${esc(p.short)}</small>` : ''}${this.discovered.has(p.id) ? ' <span class="done" title="Discovered">✓</span>' : ''}</span><small>${this.fmtDist(d)}</small>`;
      li.onclick = () => this.selectOnMap(p);
      li.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); this.selectOnMap(p); } };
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
      ['Set route ✦', () => { this.setWaypoint(q); this.closePanels(); this.toast('Route set', `Follow the gold beam to ${q.name} · ${this.fmtDist(Math.hypot(q.x - this.player.pos.x, q.z - this.player.pos.z))}`); }, true],
      ['Teleport', () => { this.goTo(q); this.closePanels(); }],
      ...(extra ? extra(q).filter((a) => !/route|Teleport/i.test(a[0])) : []),
    ];
    this.openPlace(p);
    this.placeActions = extra;
    // back to the map rather than out to the world
    const acts = $('pc-actions'); const last = acts.lastElementChild;
    if (last) { last.textContent = '← Back to map'; last.onclick = () => this.reopenMap(); }
  }

  reopenMap() {
    this.openPanel('map-panel');
    requestAnimationFrame(() => { this.drawBigMap(); this.fillMapList(); });
  }

  goTo(p) {
    // land on the nearest walkable spot outside the footprint
    let x = p.x, z = p.z;
    if (p.b?.entrance) { x = p.b.entrance.mx + p.b.entrance.nx * 9; z = p.b.entrance.mz + p.b.entrance.nz * 9; }
    else if (p.b) { const e = p.b.pts[0]; x = e[0] + (e[0] - p.x) * 0.15; z = e[1] + (e[1] - p.z) * 0.15; }
    const r = this.world.collide(x, z, 0.5);
    this.player.teleport(r[0], r[1], Math.atan2(p.x - r[0], p.z - r[1]));
    this.toast('Teleported', p.name);
  }

  drawBigMap() {
    const cv = $('bigmap');
    const r = cv.getBoundingClientRect();
    if (!r.width) return;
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
    // labels with simple collision avoidance: important places claim space first
    const q = $('map-search').value.trim().toLowerCase();
    const hitQ = (p) => q && (p.name + ' ' + (p.short || '')).toLowerCase().includes(q);
    const prio = (p) => (hitQ(p) ? -5 : 0) + (p.cat === 'academic' ? 0 : p.cat === 'landmark' ? 1 : p.cat?.startsWith('hostel') ? 2 : p.cat === 'sports' ? 3 : p.cat === 'food' ? 4 : 5) - (p.b?.h > 25 ? 0.5 : 0) - Math.min(0.9, (p.b?.a || 0) / 6000);
    const taken = [];
    const sorted = this.places.filter((p) => (q ? hitQ(p) || this.matchFilter(p) : this.matchFilter(p))).sort((a, b) => prio(a) - prio(b));
    for (const p of sorted) {
      const [a, c] = W(p.x, p.z);
      if (a < -50 || c < -20 || a > r.width + 50 || c > r.height + 20) continue;
      const big = p.cat === 'academic' || p.cat === 'landmark';
      const label = scale < 0.7 && p.short ? p.short : p.name.replace(/^(MH|LH) /, scale < 0.9 ? '' : '$1 ');
      x.font = `${big ? 700 : 600} ${big ? 12.5 : 11}px "DM Sans", sans-serif`;
      const tw = x.measureText(label).width + 6, th = 15;
      const box = [a - tw / 2, c - th / 2, a + tw / 2, c + th / 2];
      const hit = taken.some((t) => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
      x.fillStyle = DOT_COL[p.cat] || '#444';
      if (hit) { x.beginPath(); x.arc(a, c, 2.5, 0, 7); x.fill(); continue; }
      taken.push(box);
      x.lineWidth = 3.5; x.strokeStyle = 'rgba(255,255,255,.92)'; x.strokeText(label, a, c);
      x.fillText(label, a, c);
    }
    if (this.mapSel) { const [a, c] = W(this.mapSel.x, this.mapSel.z); x.strokeStyle = '#f2c14e'; x.lineWidth = 3; x.beginPath(); x.arc(a, c, 16, 0, 7); x.stroke(); }
    if (this.waypoint) {
      const [a, c] = W(this.waypoint.x, this.waypoint.z); const [m1, m2] = W(this.player.pos.x, this.player.pos.z);
      x.setLineDash([6, 6]); x.strokeStyle = 'rgba(242,193,78,.95)'; x.lineWidth = 3; x.beginPath(); x.moveTo(m1, m2); x.lineTo(a, c); x.stroke(); x.setLineDash([]);
      x.fillStyle = '#f2c14e'; x.strokeStyle = '#131722'; x.lineWidth = 1.5; x.beginPath(); x.arc(a, c, 7, 0, 7); x.fill(); x.stroke();
    }
    // me
    const [mx, mz] = W(this.player.pos.x, this.player.pos.z);
    x.save(); x.translate(mx, mz); x.rotate(-this.player.heading + Math.PI);
    x.fillStyle = 'rgba(31,74,168,.18)'; x.beginPath(); x.arc(0, 0, 18, 0, 7); x.fill();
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
      if (b.rail) continue;
      x.beginPath(); b.pts.forEach((q, i) => { const a = (q[0] - p.x) * scale, c = (q[1] - p.z) * scale; i ? x.lineTo(a, c) : x.moveTo(a, c); }); x.closePath(); x.fill(); x.stroke();
    }
    if (this.waypoint) {
      const a = (this.waypoint.x - p.x) * scale, c = (this.waypoint.z - p.z) * scale;
      const d = Math.hypot(a, c), k = d > 86 ? 86 / d : 1;
      x.fillStyle = '#f2c14e'; x.strokeStyle = '#000'; x.lineWidth = 1.5; x.beginPath(); x.arc(a * k, c * k, 5.5, 0, 7); x.fill(); x.stroke();
    }
    this.minimapExtra?.(x, p, scale);
    x.restore();
    x.save(); x.translate(S / 2, S / 2); x.rotate(-(this.player.heading - this.player.yaw));
    x.fillStyle = '#1f4aa8'; x.strokeStyle = '#fff'; x.lineWidth = 2; x.beginPath(); x.moveTo(0, -8); x.lineTo(6, 6); x.lineTo(0, 2); x.lineTo(-6, 6); x.closePath(); x.fill(); x.stroke();
    x.restore();
    // N badge orbits the rim so it always points north
    const ang = this.player.yaw - Math.PI;
    const n = this.miniN || (this.miniN = document.querySelector('.mini-n'));
    n.style.left = 50 + Math.sin(ang) * 42 + '%'; n.style.top = 50 - Math.cos(ang) * 42 + '%';
  }

  update(dt, t) {
    if (this.state !== 'play') return;
    const h = this.hours();
    const hh = Math.floor(h) % 24, mm = Math.floor((h % 1) * 60);
    this.frameN = (this.frameN || 0) + 1;
    const p = this.player.pos;
    if (this.frameN % 2 === 0) this.drawMinimap();
    // controls hint fades after ~12 s of actually moving around
    if (!$('hint').classList.contains('faded') && this.player.speed > 0.5) { this.moved += dt; if (this.moved > 12) $('hint').classList.add('faded'); }
    if (this.frameN % 10 === 0) {
      $('clock').textContent = `IST ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
      $('time-icon').textContent = h < 6 || h > 19 ? '🌙' : h > 16.8 ? '🌇' : '☀';
      // speed readout on the cycle
      const sp = $('speed');
      const cyc = this.player.mode === 'cycle';
      if (sp.hidden === cyc) sp.hidden = !cyc;
      if (cyc) $('speed-v').textContent = Math.round(Math.abs(this.player.cycleSpeed || this.player.speed) * 3.6);
      if ((this.dockMode || '') !== this.player.mode) { this.dockMode = this.player.mode; this.syncDock(); }
      this.whereNow = this.world.whereAmI(p.x, p.z);
      $('where').textContent = this.whereNow;
      const near = this.nearestPlace(p.x, p.z, 22);
      if (near) this.discover(near);
      const close = this.nearestPlace(p.x, p.z, 12);
      this.interact = close;
      const custom = this.promptOverride?.();
      const pr = $('prompt');
      const html = custom || (close ? `<kbd>E</kbd>About ${esc(close.name)}` : '');
      if (html !== this.promptHTML) { this.promptHTML = html; pr.innerHTML = html; pr.hidden = !html; }
      if (this.waypoint && this.edgeDist(this.waypoint, p.x, p.z) < (this.waypoint.b ? 22 : 16)) {
        const w = this.waypoint; this.setWaypoint(null);
        this.emit('arrive', w);
        if (this.tour && this.tour[this.tourI] === w) {
          this.toast(`Stop ${this.tourI + 1} of ${this.tourN}`, w.name);
          this.renderTourCard(true);
          this.tourT = setTimeout(() => this.nextTour(), 4500);
        } else this.toast('Arrived', w.name);
      } else if (this.tour && this.frameN % 30 === 0) {
        const s = this.tour[this.tourI], d = $('tc-d');
        if (s && d && this.waypoint === s) d.textContent = this.fmtDist(Math.hypot(s.x - p.x, s.z - p.z)) + ' away';
      }
    }
    if (this.beam.visible) this.beam.material.opacity = 0.25 + Math.sin(t * 3) * 0.08;
  }
}
