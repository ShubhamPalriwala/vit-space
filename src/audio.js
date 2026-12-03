// Tiny synthesised soundscape (no audio files): koels and mynas by day, crickets at night, Katpadi Road traffic
// when you're near the main road, and a cycle bell on B.
export default async function ({ ui, player, data }) {
  let ac = null, master = null, muted = localStorage.getItem('vit.mute') === '1';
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
  };
  let traffic = null;
  ui.on('start', start);
  addEventListener('pointerdown', start, { once: true });
  addEventListener('keydown', start, { once: true });

  const tone = (f0, f1, dur, type = 'sine', vol = 0.15, delay = 0) => {
    if (!ac) return;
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

  // mute toggle on N
  addEventListener('keydown', (e) => {
    if (e.code !== 'KeyN' || ui.state !== 'play' || e.target.tagName === 'INPUT') return;
    muted = !muted; localStorage.setItem('vit.mute', muted ? '1' : '0');
    if (master) master.gain.value = muted ? 0 : 0.5;
    ui.toast('Sound ' + (muted ? 'off' : 'on'), 'N to toggle');
  });

  let tBird = 3, tCricket = 1, frame = 0;
  const roads = data.context.roads.filter((r) => r.w >= 9 || /road/i.test(r.name));
  return {
    update(dt, f) {
      if (!ac || ui.state !== 'play') return;
      tBird -= dt; tCricket -= dt;
      if (f.night < 0.5 && tBird < 0) { (Math.random() < 0.4 ? koel : myna)(); tBird = 4 + Math.random() * 9; }
      if (f.night > 0.5 && tCricket < 0) { cricket(); tCricket = 0.35 + Math.random() * 0.6; }
      if (traffic && (frame = (frame + 1) % 30) === 0) {
        // louder near the outside main road (Katpadi Road runs along the southern edge)
        let dmin = 400;
        const p = player.pos;
        for (const r of roads) for (const q of r.pts) { const d = Math.hypot(q[0] - p.x, q[1] - p.z); if (d < dmin) dmin = d; }
        traffic.gain.value = Math.max(0, 0.35 * (1 - dmin / 180));
      }
    },
  };
}
