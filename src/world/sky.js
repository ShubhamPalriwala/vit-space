// Sky, sun, moon and the light of a Vellore day. Time is in hours (IST), 0..24.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

export class Daylight {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.sky = new Sky();
    this.sky.scale.setScalar(20000);
    scene.add(this.sky);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 6; u.rayleigh.value = 1.6; u.mieCoefficient.value = 0.006; u.mieDirectionalG.value = 0.82;
    if (u.cloudCoverage) { u.cloudCoverage.value = 0.35; u.cloudDensity.value = 0.5; u.cloudScale.value = 0.00025; }
    this.hemi = new THREE.HemisphereLight('#cfe3ff', '#7a6a4c', 0.9);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight('#fff3dc', 2.6);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.mapSize.set(2048, 2048);
    s.camera.left = -90; s.camera.right = 90; s.camera.top = 90; s.camera.bottom = -90;
    s.camera.near = 10; s.camera.far = 700;
    s.bias = -0.0004; s.normalBias = 0.6;
    scene.add(this.sun, this.sun.target);
    this.fog = new THREE.Fog('#c9d6e2', 250, 2200);
    scene.fog = this.fog;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky(); this.envSky.scale.setScalar(1000); this.envScene.add(this.envSky);
    this.lastEnvT = -99;
    this.sunDir = new THREE.Vector3();
    this.night = 0;
    // stars
    const g = new THREE.BufferGeometry(); const p = [];
    for (let i = 0; i < 1500; i++) { const v = new THREE.Vector3().randomDirection(); if (v.y < 0.05) v.y = Math.abs(v.y) + 0.05; v.multiplyScalar(9000); p.push(v.x, v.y, v.z); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    this.stars = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 2, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }));
    scene.add(this.stars);
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(120, 16, 16), new THREE.MeshBasicMaterial({ color: '#f4f1e6', fog: false, transparent: true }));
    scene.add(this.moon);
  }

  // Sun path for Vellore (12.9°N): rises in the east, passes to the south in winter, sets in the west.
  sunAt(hours, out = new THREE.Vector3()) {
    const t = (hours - 6.1) / (17.9 - 6.1); // 0 at sunrise, 1 at sunset
    const az = THREE.MathUtils.degToRad(100 + t * 160); // from ESE through S to WSW
    // continuous through sunrise/sunset so twilight lasts ~25 minutes instead of snapping to night
    const e = Math.sin(t * Math.PI) * THREE.MathUtils.degToRad(t >= 0 && t <= 1 ? 62 : 70);
    // x east, z south, y up
    return out.set(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e));
  }

  update(hours, focus) {
    const d = this.sunAt(hours, this._d ||= new THREE.Vector3());
    const C = (this._c ||= { a: new THREE.Color(), b: new THREE.Color(), sunDay: new THREE.Color('#fff4e0'), sunGold: new THREE.Color('#ff9a52'), hemiDay: new THREE.Color('#cfe3ff'), hemiGold: new THREE.Color('#ffd2a8'), hemiNight: new THREE.Color('#5a6ea8'), gDay: new THREE.Color('#8a7553'), gNight: new THREE.Color('#2a2a3a'), fogDay: new THREE.Color('#cfdbe6'), fogGold: new THREE.Color('#f0b98a'), fogNight: new THREE.Color('#141c36'), moonCol: new THREE.Color('#9fb6ff') });
    this.sunDir.copy(d);
    const u = this.sky.material.uniforms;
    // the Sky shader goes black the moment the sun dips below the horizon; hold the glow through civil twilight
    const tw = THREE.MathUtils.clamp(-d.y / 0.2, 0, 1);
    const skySun = (this._ss ||= new THREE.Vector3()).copy(d);
    if (d.y < 0.012) skySun.y = 0.012 * (1 - tw) + d.y * tw * tw;
    u.sunPosition.value.copy(skySun);
    const elev = d.y;
    const day = THREE.MathUtils.smoothstep(elev, -0.08, 0.25);
    const golden = THREE.MathUtils.smoothstep(elev, -0.05, 0.08) * (1 - THREE.MathUtils.smoothstep(elev, 0.12, 0.4));
    this.night = 1 - THREE.MathUtils.smoothstep(elev, -0.15, 0.05);
    u.rayleigh.value = 1.2 + golden * 1.6;
    u.turbidity.value = 5 + golden * 5;
    // sun light
    this.sun.color.copy(C.sunDay).lerp(C.sunGold, golden);
    this.sun.intensity = 2.4 * day + golden * 1.6;
    const moonDir = (this._m ||= new THREE.Vector3()).copy(d).multiplyScalar(-1); if (moonDir.y < 0.25) moonDir.y = 0.25; moonDir.normalize();
    const L = elev > -0.03 ? d : moonDir;
    if (elev <= -0.03) { this.sun.color.copy(C.moonCol); this.sun.intensity = 0.8; }
    this.sun.position.copy(focus).addScaledVector(L, 400);
    this.sun.target.position.copy(focus);
    // snap the shadow camera to texels to avoid swimming
    this.hemi.intensity = 0.75 + day * 0.0;
    this.hemi.color.copy(C.hemiDay).lerp(C.hemiGold, golden * 0.6).lerp(C.hemiNight, this.night);
    this.hemi.groundColor.copy(C.gDay).lerp(C.gNight, this.night);
    this.fog.color.copy(C.fogDay).lerp(C.fogGold, golden).lerp(C.fogNight, this.night);
    this.fog.near = 300; this.fog.far = 2800 - this.night * 1200;
    this.renderer.toneMappingExposure = 0.62 + this.night * 0.5;
    this.stars.material.opacity = THREE.MathUtils.smoothstep(this.night, 0.55, 1);
    this.moon.position.copy(focus).addScaledVector(moonDir, 8000);
    this.moon.material.opacity = this.night;
    u.time.value = performance.now() / 1000;
    if (Math.abs(hours - this.lastEnvT) > 0.4) {
      this.lastEnvT = hours;
      const eu = this.envSky.material.uniforms;
      for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) eu[k].value = u[k].value;
      if (eu.cloudCoverage) eu.cloudCoverage.value = 0.2;
      eu.sunPosition.value.copy(skySun);
      const rt = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
      if (this.envRT) this.envRT.dispose();
      this.envRT = rt;
      this.scene.environment = rt.texture;
      this.scene.environmentIntensity = 0.04 + day * 0.12;
    }
  }
}
