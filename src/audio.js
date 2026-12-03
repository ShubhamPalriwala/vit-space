// Tiny synthesised soundscape (no audio files): koels and mynas by day, crickets at night, Katpadi Road traffic
// when you're near the main road, a cycle bell on B, security whistles at the gates after dark, steel-plate clatter
// by the messes at meal times, and the evening crowd murmur at Foodys. (Train horns come from railway.js.)
const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* storage blocked */ } } };

export default async function ({ ui, player, data }) {
  let ac = null, master = null, muted = store.get('vit.mute') === '1';
  const start = () => {
    if (ac) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ac.destination);
    // traffic: filtered brown noise
    const buf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = buf.getChannelData(0); let last = 0;
    for (let i = 0; i < d.length; i++) { last = (last + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = last * 3.5; }
    const src = ac.createBufferSource(); src.buffer = buf; src.loop = true;
    const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
    traffic = ac.createGain(); traffic.gain.value = 0;
    src.connect(lp).connect(traffic).connect(master); src.start();
    // crowd murmur: white noise through a few voice-band formants, gently pulsing
    const wb = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate), wd = wb.getChannelData(0);
    for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1;
    const ws = ac.createBufferSource(); ws.buffer = wb; ws.loop = true;
    murmur = ac.createGain(); murmur.gain.value = 0;
    const pulse = ac.createGain(); pulse.gain.value = 0.75;
    const lfo = ac.createOscillator(), lfoG = ac.createGain(); lfo.frequency.value = 0.37; lfoG.gain.value = 0.25; lfo.connect(lfoG).connect(pulse.gain); lfo.start();
    for (const [f, q, g] of [[320, 1.2, 1], [720, 1.6, 0.8], [1250, 2.2, 0.45]]) {
      const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f; bp.Q.value = q;
      const gg = ac.createGain(); gg.gain.value = g;
      ws.connect(bp).connect(gg).connect(pulse);
    }
    pulse.connect(murmur).connect(master); ws.start();
    if (document.hidden) ac.suspend().catch(() => {});
  };
  // stop the traffic loop (and everything else) while the tab is in the background
  document.addEventListener('visibilitychange', () => {
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {}); else ac.resume().catch(() => {});
  });
  let traffic = null, murmur = null;
  ui.on('start', start);
  // any gesture creates the context, or un-sticks one the browser left suspended (autoplay policy, iOS interruptions)
  const kick = () => { start(); if (ac && ac.state !== 'running' && !document.hidden) ac.resume().catch(() => {}); };
  addEventListener('pointerdown', kick);
  addEventListener('keydown', kick);

  const tone = (f0, f1, dur, type = 'sine', vol = 0.15, delay = 0) => {
    // a suspended context's clock is frozen, so scheduled nodes would never stop and would pile up
    if (!ac || ac.state !== 'running') return;
    const t = ac.currentTime + delay;
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
  };
  const bell = () => { for (const [f, v] of [[2093, 0.12], [3136, 0.06], [4186, 0.03]]) { tone(f, f * 0.995, 0.9, 'sine', v); tone(f, f * 0.995, 0.9, 'sine', v * 0.8, 0.16); } };
  ui.on('bell', bell);
  // the koel's rising "ku-hoo", repeated; mynas chatter
  const koel = () => { for (let i = 0; i < 3; i++) { tone(900 + i * 120, 1500 + i * 150, 0.32, 'sine', 0.05, i * 0.55); } };
  const myna = () => { for (let i = 0; i < 5; i++) tone(1800 + Math.random() * 1600, 1200 + Math.random() * 2000, 0.07, 'triangle', 0.025, i * 0.09); };
  const cricket = () => { for (let i = 0; i < 6; i++) tone(4400, 4300, 0.03, 'square', 0.008, i * 0.06); };
  // a guard's pea whistle: ~2.9 kHz with the pea's fast warble, a short blast then a long one
  const whistle = (vol) => {
    if (!ac || ac.state !== 'running') return;
    const t0 = ac.currentTime;
    for (const [d0, len] of [[0, 0.22], [0.36, 0.75]]) {
      const o = ac.createOscillator(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
      o.frequency.value = 2850 + Math.random() * 200; l.frequency.value = 26 + Math.random() * 8; lg.gain.value = 160;
      l.connect(lg).connect(o.frequency);
      const t = t0 + d0;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.setValueAtTime(vol, t + len - 0.05); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(master); o.start(t); l.start(t); o.stop(t + len + 0.05); l.stop(t + len + 0.05);
    }
  };
  // steel plates and tumblers: short inharmonic clinks
  const clink = (vol) => {
    const f = 1900 + Math.random() * 2600;
    for (const [m, v, d] of [[1, 1, 0.16], [2.76, 0.5, 0.09], [5.4, 0.25, 0.05]]) tone(f * m, f * m * 0.998, d + Math.random() * 0.08, 'sine', vol * v);
  };

  // mute: N key, or ui.sound.toggle() / ui.sound.muted = … from the Settings panel
  const setMuted = (m, toast = true) => {
    muted = !!m; store.set('vit.mute', muted ? '1' : '0');
    if (master) master.gain.value = muted ? 0 : 0.5;
    if (toast) ui.toast('Sound ' + (muted ? 'off' : 'on'), 'N to toggle');
    return muted;
  };
  ui.sound = { get muted() { return muted; }, set muted(m) { setMuted(m, false); }, toggle: (toast = false) => setMuted(!muted, toast) };
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyN' || e.repeat || ui.state !== 'play' || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.isContentEditable) return;
    setMuted(!muted);
  });

  let tBird = 3, tCricket = 1, frame = 0, tWhistle = 4, tClink = 1;
  const roads = data.context.roads.filter((r) => r.w >= 9 || /road/i.test(r.name));
  // where the sounds come from
  const places = ui.places || [];
  const gates = places.filter((p) => /\bgate\b/i.test(p.name) && !/fountain/i.test(p.name)).map((p) => [p.x, p.z]);
  for (const q of data.pois) if (/security point/i.test(q.name || '')) gates.push([q.x, q.z]);
  const messes = places.filter((p) => /\bmess\b|darling|caterer|foodc|zenith|srrc|proodle/i.test(p.name) && !/sabari|aunty/i.test(p.name)).map((p) => [p.x, p.z]);
  const foodys = places.filter((p) => /foodys/i.test(p.name)).map((p) => [p.x, p.z]);
  const nearest = (list, p) => { let d = Infinity; for (const q of list) { const e = Math.hypot(q[0] - p.x, q[1] - p.z); if (e < d) d = e; } return d; };
  const meal = (h) => (h >= 7 && h < 9) || (h >= 12 && h < 14) || (h >= 16.5 && h < 17.5) || (h >= 19 && h < 21.5);
  let dGate = 999, dMess = 999, dFoodys = 999;
  return {
    update(dt, f) {
      if (!ac) return;
      if (ui.state !== 'play') { // welcome screen: no Katpadi Road rumble behind the ID card
        if (traffic && traffic.gain.value > 0.001) traffic.gain.setTargetAtTime(0, ac.currentTime, 0.3);
        if (murmur && murmur.gain.value > 0.001) murmur.gain.setTargetAtTime(0, ac.currentTime, 0.3);
        frame = 29; // re-evaluate distance on the first frame back in play
        return;
      }
      tBird -= dt; tCricket -= dt;
      if (f.night < 0.5 && tBird < 0) { (Math.random() < 0.4 ? koel : myna)(); tBird = 4 + Math.random() * 9; }
      if (f.night > 0.5 && tCricket < 0) { cricket(); tCricket = 0.35 + Math.random() * 0.6; }
      const h = f.hours ?? 12;
      tWhistle -= dt; tClink -= dt;
      // security whistles at the gates after dark ("blow whistles right in your ear")
      if (tWhistle < 0) { tWhistle = 7 + Math.random() * 12; if ((h >= 20.5 || h < 5.5) && dGate < 90) whistle(0.045 * (1 - dGate / 90) + 0.004); }
      // the mess at meal times
      if (tClink < 0) { tClink = 0.25 + Math.random() * 0.9; if (meal(h) && dMess < 50) { const v = 0.022 * (1 - dMess / 50); clink(v); if (Math.random() < 0.5) setTimeout(() => clink(v * 0.7), 60 + Math.random() * 120); } }
      if (traffic && (frame = (frame + 1) % 30) === 0) {
        // louder near the outside main road (Katpadi Road runs along the southern edge)
        let dmin = 400;
        const p = player.pos;
        for (const r of roads) for (const q of r.pts) { const d = Math.hypot(q[0] - p.x, q[1] - p.z); if (d < dmin) dmin = d; }
        traffic.gain.setTargetAtTime(Math.max(0, 0.35 * (1 - dmin / 180)), ac.currentTime, 0.25); // ramp, no zipper clicks
        dGate = nearest(gates, p); dMess = nearest(messes, p); dFoodys = nearest(foodys, p);
        // Foodys: a murmur all day, a proper crowd in the evening, quiet once it shuts at 9
        const busy = h >= 17 && h < 21 ? 1 : h >= 7 && h < 17 ? 0.35 : h >= 21 && h < 21.3 ? 0.3 : 0;
        if (murmur) murmur.gain.setTargetAtTime(Math.max(0, 0.07 * busy * (1 - dFoodys / 75)), ac.currentTime, 0.5);
      }
    },
  };
}
