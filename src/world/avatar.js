// A low-poly student. Every student on campus wears their VIT ID card on a lanyard — so do these ones.
import * as THREE from 'three';

const SKIN = ['#8d5a3b', '#a8714a', '#c48b62', '#6f4430', '#d3a07a', '#b57b55'];
const SHIRTS = ['#f4f4f0', '#2f4f7f', '#9c2f2f', '#3e6b48', '#1f1f24', '#c9a227', '#7b5ea7', '#e57a44', '#5aa5c8', '#e9d8b4', '#bfc4cc'];
const PANTS = ['#1d2433', '#2c3e5c', '#3b3b3b', '#6b5b45', '#202020', '#4a5a70'];
const HAIR = ['#141110', '#231a14', '#2f241b'];
const KURTI = ['#c2185b', '#f2a33a', '#3f7cc4', '#2e8b57', '#8e44ad', '#e8e1d1', '#d84315'];

const geoCache = {};
const g = (k, f) => (geoCache[k] ||= f());

export function randomLook(r, female = r() < 0.4) {
  const pick = (a) => a[Math.floor(r() * a.length)];
  return {
    female,
    skin: pick(SKIN),
    shirt: female && r() < 0.6 ? pick(KURTI) : pick(SHIRTS),
    pants: pick(PANTS),
    hair: pick(HAIR),
    bag: r() < 0.65 ? pick(['#222', '#2d3e66', '#6b2a2a', '#3c5b3c', '#555']) : null,
    long: female && r() < 0.85,
    specs: r() < 0.3,
  };
}

export function makeAvatar(look, { card = true, regText = null } = {}) {
  const root = new THREE.Group();
  const mat = (c, rough = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: rough });
  const skin = mat(look.skin, 0.7), shirt = mat(look.shirt), pants = mat(look.pants), hair = mat(look.hair, 0.6), shoe = mat('#2b2b2b');
  const add = (parent, geo, m, x, y, z) => { const mesh = new THREE.Mesh(geo, m); mesh.position.set(x, y, z); mesh.castShadow = true; parent.add(mesh); return mesh; };
  const hips = new THREE.Group(); hips.position.y = 0.92; root.add(hips);
  const torso = new THREE.Group(); hips.add(torso);
  const torsoGeo = g('torso', () => new THREE.CapsuleGeometry(0.19, 0.38, 4, 10).scale(1, 1, 0.72));
  add(torso, torsoGeo, shirt, 0, 0.32, 0);
  if (look.female && look.shirt !== look.pants) add(torso, g('kurti', () => new THREE.CylinderGeometry(0.2, 0.25, 0.32, 10).scale(1, 1, 0.75)), shirt, 0, 0.02, 0);
  const head = new THREE.Group(); head.position.y = 0.78; torso.add(head);
  add(head, g('neck', () => new THREE.CylinderGeometry(0.055, 0.06, 0.1, 8)), skin, 0, -0.06, 0);
  add(head, g('head', () => new THREE.SphereGeometry(0.115, 14, 12).scale(0.92, 1.08, 1)), skin, 0, 0.07, 0);
  add(head, g('hair', () => new THREE.SphereGeometry(0.122, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55).scale(0.95, 1.05, 1.05)), hair, 0, 0.09, -0.008);
  if (look.long) add(head, g('ponytail', () => new THREE.CapsuleGeometry(0.06, 0.22, 3, 6)), hair, 0, -0.04, -0.11);
  if (look.specs) add(head, g('specs', () => new THREE.TorusGeometry(0.075, 0.008, 4, 12).scale(1.2, 0.5, 1)), mat('#111'), 0, 0.08, 0.105);
  // arms
  const arm = (s) => {
    const sh = new THREE.Group(); sh.position.set(s * 0.25, 0.56, 0); torso.add(sh);
    add(sh, g('upper', () => new THREE.CapsuleGeometry(0.055, 0.26, 3, 6)), shirt, 0, -0.17, 0);
    add(sh, g('fore', () => new THREE.CapsuleGeometry(0.045, 0.24, 3, 6)), skin, 0, -0.43, 0.01);
    return sh;
  };
  const la = arm(-1), ra = arm(1);
  const leg = (s) => {
    const hp = new THREE.Group(); hp.position.set(s * 0.1, 0, 0); hips.add(hp);
    add(hp, g('thigh', () => new THREE.CapsuleGeometry(0.075, 0.36, 3, 6)), pants, 0, -0.22, 0);
    add(hp, g('shin', () => new THREE.CapsuleGeometry(0.06, 0.36, 3, 6)), pants, 0, -0.62, 0);
    add(hp, g('shoe', () => new THREE.BoxGeometry(0.1, 0.07, 0.24)), shoe, 0, -0.88, 0.04);
    return hp;
  };
  const ll = leg(-1), rl = leg(1);
  if (look.bag) {
    const b = add(torso, g('bag', () => new THREE.BoxGeometry(0.3, 0.38, 0.14)), mat(look.bag), 0, 0.36, -0.2);
    b.castShadow = true;
  }
  if (card) {
    // blue VIT lanyard + white ID card
    const lan = mat('#1f4aa8', 0.6);
    const strap = add(torso, g('strap', () => new THREE.TorusGeometry(0.13, 0.008, 3, 16, Math.PI).rotateZ(Math.PI)), lan, 0, 0.56, 0.1);
    strap.rotation.x = 0.35;
    const cardMat = regText ? new THREE.MeshStandardMaterial({ map: idCardTexture(regText), roughness: 0.5 }) : mat('#f5f5f2', 0.5);
    add(torso, g('card', () => new THREE.BoxGeometry(0.075, 0.105, 0.006)), cardMat, 0, 0.36, 0.145);
  }
  root.userData = { hips, torso, la, ra, ll, rl, head, phase: Math.random() * 10 };
  return root;
}

export function animateAvatar(av, speed, dt, mode = 'walk') {
  const u = av.userData;
  const k = Math.min(1, speed / 1.5);
  u.phase += dt * (3.2 + speed * 1.6);
  const s = Math.sin(u.phase);
  if (mode === 'cycle') {
    u.ll.rotation.x = -1.1 + Math.sin(u.phase * 0.9) * 0.55; u.rl.rotation.x = -1.1 - Math.sin(u.phase * 0.9) * 0.55;
    u.la.rotation.x = -0.9; u.ra.rotation.x = -0.9; u.torso.rotation.x = 0.35; u.hips.position.y = 1.05;
    return;
  }
  u.torso.rotation.x = 0.04 * k;
  u.hips.position.y = 0.92 + Math.abs(Math.cos(u.phase)) * 0.035 * k;
  u.ll.rotation.x = s * 0.6 * k; u.rl.rotation.x = -s * 0.6 * k;
  u.la.rotation.x = -s * 0.5 * k; u.ra.rotation.x = s * 0.5 * k;
  u.la.rotation.z = -0.06; u.ra.rotation.z = 0.06;
}

const cardCache = {};
export function idCardTexture(reg) {
  if (cardCache[reg]) return cardCache[reg];
  const c = document.createElement('canvas'); c.width = 64; c.height = 96;
  const x = c.getContext('2d');
  x.fillStyle = '#fbfbf8'; x.fillRect(0, 0, 64, 96);
  x.fillStyle = '#1f4aa8'; x.fillRect(0, 0, 64, 18);
  x.fillStyle = '#fff'; x.font = 'bold 12px sans-serif'; x.textAlign = 'center'; x.fillText('VIT', 32, 13);
  x.fillStyle = '#c9b48a'; x.fillRect(18, 24, 28, 32);
  x.fillStyle = '#111'; x.font = 'bold 9px monospace'; x.fillText(reg, 32, 72);
  x.fillStyle = '#e0a400'; x.fillRect(0, 86, 64, 10);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  cardCache[reg] = t;
  return t;
}

export function makeBicycle(color = '#1a1a1a') {
  const grp = new THREE.Group();
  const frame = new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.5 });
  const tyre = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.9 });
  const wheelGeo = new THREE.TorusGeometry(0.34, 0.035, 6, 20);
  const w1 = new THREE.Mesh(wheelGeo, tyre); w1.rotation.y = Math.PI / 2; w1.position.set(0, 0.35, 0.55);
  const w2 = w1.clone(); w2.position.z = -0.52;
  const bar = (a, b, r = 0.022) => {
    const v = new THREE.Vector3().subVectors(b, a);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, v.length(), 6), frame);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
    m.castShadow = true;
    grp.add(m);
  };
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  bar(V(0, 0.35, -0.52), V(0, 0.42, -0.05)); bar(V(0, 0.42, -0.05), V(0, 0.82, -0.12)); bar(V(0, 0.82, -0.12), V(0, 0.82, 0.42));
  bar(V(0, 0.42, -0.05), V(0, 0.78, 0.45)); bar(V(0, 0.35, 0.55), V(0, 0.95, 0.42)); bar(V(-0.25, 0.98, 0.4), V(0.25, 0.98, 0.4), 0.018);
  bar(V(0, 0.35, -0.52), V(0, 0.82, -0.12));
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 0.24), tyre); seat.position.set(0, 0.88, -0.14); grp.add(seat);
  // a little wire basket — the classic campus cycle
  const basket = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.2, 0.24), new THREE.MeshStandardMaterial({ color: '#777', wireframe: true }));
  basket.position.set(0, 0.95, 0.62); grp.add(basket);
  grp.add(w1, w2);
  grp.userData.wheels = [w1, w2];
  return grp;
}
