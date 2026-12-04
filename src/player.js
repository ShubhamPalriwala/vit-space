// Third-person walker/cyclist with a follow camera.
import * as THREE from 'three';
import { makeAvatar, animateAvatar, makeBicycle } from './world/avatar.js';

export class Player {
  constructor(scene, camera, world, look, reg) {
    this.scene = scene; this.camera = camera; this.world = world;
    this.pos = new THREE.Vector3(-470, 0, 330);
    this.vel = new THREE.Vector2();
    this.heading = Math.PI; // facing north (−z)
    this.yaw = Math.PI; this.pitch = 0.32; this.dist = 7.5; this.targetDist = 7.5;
    this.vy = 0; this.y = 0;
    this.mode = 'walk';
    this.speed = 0; this.cycleSpeed = 0;
    this.keys = new Set();
    this.avatar = makeAvatar(look, { regText: reg });
    scene.add(this.avatar);
    this.bike = makeBicycle('#1b3f8f');
    this.bike.visible = false;
    scene.add(this.bike);
    this.camTarget = new THREE.Vector3();
    this.fast = false;
    this.touch = { x: 0, y: 0 };
    this.lookTouch = { dx: 0, dy: 0 };
    this.frozen = false;
    this.photo = false;
    this.camPos = new THREE.Vector3();
    this._want = new THREE.Vector3(); // scratch, reused every frame
  }

  setLook(look, reg) {
    this.scene.remove(this.avatar);
    this.avatar = makeAvatar(look, { regText: reg });
    this.scene.add(this.avatar);
  }

  teleport(x, z, heading) {
    this.pos.set(x, 0, z);
    if (heading != null) { this.heading = heading; this.yaw = heading; }
    this.camPos.set(x - Math.sin(this.yaw) * this.dist, 4, z - Math.cos(this.yaw) * this.dist);
    this.camera.position.copy(this.camPos);
  }

  // Canopies are treated as vertical cylinders (tree entries carry [x, z, scale, rot, radius, yLow, yHigh] from
  // vegetation.js; older entries fall back to radius 3, 3.8–9 m). If the camera end of
  // the boom sits inside one, shorten the boom to just before the ray enters it. Only the camera point matters,
  // so walking under an avenue doesn't make the camera pump in and out for every trunk between you and it.
  canopyClip(head, dx, dy, dz, d) {
    const grid = this.world.treeGrid;
    if (!grid || d < 2) return d;
    const ox = this.pos.x, oz = this.pos.z, h2 = dx * dx + dz * dz;
    if (h2 < 1e-6) return d;
    const mx = ox + dx * d * 0.5, mz = oz + dz * d * 0.5;
    for (let pass = 0; pass < 2; pass++) {
      let hit = false;
      for (const t of grid.query(mx, mz, d * 0.5 + 8)) {
        const s = t[2] || 1, R = (t[4] || 3) * s, y0 = (t[5] || 3.8) * s, y1 = (t[6] || 9) * s;
        const fx = t[0] - ox, fz = t[1] - oz;
        const tc = (fx * dx + dz * fz) / h2; // closest approach along the ray (horizontal)
        const px = fx - dx * tc, pz = fz - dz * tc, q = R * R - (px * px + pz * pz);
        if (q <= 0) continue;
        const half = Math.sqrt(q / h2), t0 = tc - half, t1 = tc + half;
        if (d < t0 || d > t1 || t0 < 1.5) continue; // t0 < 1.5: you're under this canopy yourself, leave the camera be
        const y = head + dy * d;
        if (y < y0 || y > y1) continue;
        d = Math.max(1.2, t0 - 0.3); hit = true;
      }
      if (!hit) break;
    }
    return d;
  }

  toggleCycle() {
    this.mode = this.mode === 'walk' ? 'cycle' : 'walk';
    this.bike.visible = this.mode === 'cycle';
    this.cycleSpeed = 0;
    return this.mode;
  }

  update(dt) {
    const k = this.keys;
    let fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    let side = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0);
    if (this.touch.x || this.touch.y) { fwd = -this.touch.y; side = this.touch.x; }
    if (this.frozen) { fwd = 0; side = 0; }
    const run = k.has('ShiftLeft') || k.has('ShiftRight');
    // keyboard look follows the Settings look-sensitivity (set player.sens, or ui.sens)
    const sens = +(this.sens ?? window.__vit?.ui?.sens ?? 1) || 1;
    if (k.has('KeyJ')) this.yaw += dt * 1.8 * sens;
    if (k.has('KeyL')) this.yaw -= dt * 1.8 * sens;
    if (k.has('KeyI')) this.pitch = Math.min(1.2, this.pitch + dt * sens);
    if (k.has('KeyK')) this.pitch = Math.max(-0.2, this.pitch - dt * sens);
    this.yaw -= this.lookTouch.dx; this.pitch = THREE.MathUtils.clamp(this.pitch + this.lookTouch.dy, -0.25, 1.35);
    this.lookTouch.dx = this.lookTouch.dy = 0;

    let moveX = 0, moveZ = 0, spd = 0;
    if (this.mode === 'walk') {
      const len = Math.hypot(fwd, side);
      if (len > 0.01) {
        const f = fwd / Math.max(1, len), s = side / Math.max(1, len);
        // camera-relative
        const dirX = Math.sin(this.yaw) * f - Math.cos(this.yaw) * s;
        const dirZ = Math.cos(this.yaw) * f + Math.sin(this.yaw) * s;
        const target = Math.atan2(dirX, dirZ);
        let dh = target - this.heading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
        this.heading += dh * Math.min(1, dt * 12);
        spd = (run ? 6.2 : 2.6) * (this.fast ? 4 : 1) * Math.min(1, len);
        moveX = dirX * spd; moveZ = dirZ * spd;
      }
      this.speed = THREE.MathUtils.lerp(this.speed, spd, Math.min(1, dt * 10));
    } else {
      const maxV = (run ? 9.5 : 6) * (this.fast ? 3 : 1);
      if (fwd > 0) this.cycleSpeed = Math.min(maxV, this.cycleSpeed + dt * 3.2);
      else if (fwd < 0) this.cycleSpeed = Math.max(-1.5, this.cycleSpeed - dt * 6);
      else this.cycleSpeed *= Math.pow(0.6, dt);
      this.heading -= side * dt * (1.6 - Math.min(0.9, Math.abs(this.cycleSpeed) / 12));
      moveX = Math.sin(this.heading) * this.cycleSpeed; moveZ = Math.cos(this.heading) * this.cycleSpeed;
      spd = Math.abs(this.cycleSpeed);
      this.speed = spd;
      // camera drifts behind the bike
      let dy = this.heading - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      if (!this.dragging) this.yaw += dy * Math.min(1, dt * 1.8);
    }
    const nx = this.pos.x + moveX * dt, nz = this.pos.z + moveZ * dt;
    const hereY = this.world.heightAt ? this.world.heightAt(this.pos.x, this.pos.z) : 0;
    const r = this.world.collide(nx, nz, this.mode === 'cycle' ? 0.6 : 0.35, hereY);
    if (this.mode === 'cycle' && Math.hypot(r[0] - nx, r[1] - nz) > 0.05) this.cycleSpeed *= 0.7;
    this.pos.x = r[0]; this.pos.z = r[1];
    // jump / bunny hop
    if (k.has('Space') && this.y <= 0.001 && !this.frozen) this.vy = this.mode === 'cycle' ? 3.2 : 4.2;
    this.vy -= 12 * dt; this.y = Math.max(0, this.y + this.vy * dt); if (this.y === 0) this.vy = 0;
    const groundY = this.world.heightAt ? this.world.heightAt(this.pos.x, this.pos.z) : 0;
    this.avatar.position.set(this.pos.x, groundY + this.y, this.pos.z);
    this.avatar.rotation.y = this.heading;
    animateAvatar(this.avatar, this.speed, dt, this.mode);
    if (this.mode === 'cycle') {
      this.bike.position.copy(this.avatar.position);
      this.bike.rotation.y = this.heading;
      this.bike.rotation.z = -side * Math.min(0.25, spd / 30);
      for (const w of this.bike.userData.wheels) w.rotation.x += (this.cycleSpeed * dt) / 0.34;
      this.avatar.position.y += 0.02;
      this.avatar.position.x -= Math.sin(this.heading) * 0.12;
      this.avatar.position.z -= Math.cos(this.heading) * 0.12;
    }
    // camera
    this.dist = THREE.MathUtils.lerp(this.dist, this.targetDist, Math.min(1, dt * 8));
    const head = 1.55 + groundY + this.y * 0.5;
    this.camTarget.set(this.pos.x, head, this.pos.z);
    const cp = Math.cos(this.pitch), sp = Math.sin(this.pitch);
    let d = this.dist;
    // pull the camera in if a building is in the way
    if (this.world.rayBlock) d = Math.min(d, this.world.rayBlock(this.camTarget, -Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp, d));
    // ... and if it would end up inside a tree canopy
    d = this.canopyClip(head, -Math.sin(this.yaw) * cp, sp, -Math.cos(this.yaw) * cp, d);
    const want = this._want.set(this.pos.x - Math.sin(this.yaw) * cp * d, head + sp * d, this.pos.z - Math.cos(this.yaw) * cp * d);
    want.y = Math.max(want.y, groundY + 0.4);
    // inside a subway box: keep the camera under the roof and close behind
    if (groundY < -1.2 && this.world.coveredAt?.(this.pos.x, this.pos.z)) {
      const k = Math.min(1, 4.5 / Math.max(0.01, d));
      want.x = this.pos.x + (want.x - this.pos.x) * k; want.z = this.pos.z + (want.z - this.pos.z) * k;
      want.y = Math.min(want.y, -0.9);
    }
    this.camPos.lerp(want, Math.min(1, dt * 14));
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
  }
}
