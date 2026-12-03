// Usage: node tools/shoot.mjs <outPrefix> [script.json]
// Opens the dev server, enters the campus and takes screenshots at scripted spots.
import { chromium } from 'playwright';
const [,, out = '.context/shot', spotsArg] = process.argv;
const URL = process.env.URL || 'http://localhost:5199/?shot&t=' + (process.env.T || '10');
const W = +(process.env.W || 1440), H = +(process.env.H || 900);
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, ...(process.env.MOBILE ? { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : {}) });
const logs = [];
page.on('console', (m) => { if (m.type() !== 'debug') logs.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => logs.push('pageerror: ' + e.message));
const t0 = Date.now();
await page.goto(URL);
await page.waitForSelector('#welcome:not([hidden])', { timeout: 120000 }).catch(() => {});
console.log('loaded in', Date.now() - t0, 'ms');
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}-welcome.png` });
await page.click('#entry-form button[type=submit]').catch(() => {});
await page.waitForTimeout(1500);
const spots = spotsArg ? JSON.parse(spotsArg) : [{ name: 'gate' }];
for (const s of spots) {
  await page.evaluate((s) => {
    const v = window.__vit; if (!v) return;
    if (s.t != null) v.ui.timeOverride = s.t;
    if (s.x != null) v.player.teleport(s.x, s.z, s.h ?? v.player.heading);
    if (s.yaw != null) v.player.yaw = s.yaw;
    if (s.pitch != null) v.player.pitch = s.pitch;
    if (s.dist != null) { v.player.targetDist = s.dist; v.player.dist = s.dist; }
    if (s.eval) eval(s.eval);
  }, s);
  await page.waitForTimeout(s.wait || 1500);
  await page.screenshot({ path: `${out}-${s.name}.png` });
}
const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
const info = await page.evaluate(() => { const r = window.__vit?.renderer?.info; return r ? { calls: r.render.calls, tris: r.render.triangles, geos: r.memory.geometries, tex: r.memory.textures } : null; });
console.log('fps', fps, JSON.stringify(info));
console.log(logs.slice(0, 30).join('\n'));
await browser.close();
