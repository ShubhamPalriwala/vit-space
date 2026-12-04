// Debug: what's under given screen points at a spot. node tools/ray.mjs '<spot json with pts:[[sx,sy]...]>'
import { chromium } from 'playwright';
const spots = JSON.parse(process.argv[2]);
const b = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal'] });
const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
await p.goto(process.env.URL || 'http://localhost:5199/?shot&t=11'); await p.waitForSelector('#hud:not([hidden])'); await p.waitForTimeout(1500);
for (const s of spots) {
  const out = await p.evaluate(async (s) => {
    const v = window.__vit, T = v.THREE; v.world.rayBlock = null;
    v.player.teleport(s.x, s.z, s.yaw); v.player.yaw = s.yaw; v.player.pitch = s.pitch; v.player.targetDist = v.player.dist = s.dist;
    await new Promise((r) => setTimeout(r, 1500));
    const rc = new T.Raycaster(), res = [];
    for (const [sx, sy] of s.pts) {
      rc.setFromCamera(new T.Vector2(sx * 2 - 1, -(sy * 2 - 1)), v.camera);
      const hits = rc.intersectObjects(v.scene.children, true).filter((h) => h.object.visible).slice(0, 3);
      res.push(hits.map((h) => `${h.object.type}:${h.object.name || ''} mat=${h.object.material?.color?.getHexString?.()} d=${h.distance.toFixed(1)} p=${h.point.toArray().map((n) => n.toFixed(1))} tris=${(h.object.geometry.index?.count || h.object.geometry.attributes.position.count) / 3 | 0}`).join(' | '));
    }
    return { cam: v.camera.position.toArray().map((n) => +n.toFixed(1)), res };
  }, s);
  console.log(JSON.stringify(out, null, 1));
}
await b.close();
