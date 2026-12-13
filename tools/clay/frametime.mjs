// 黏土畫面每格繪製時間：程式舊畫面／黏土雜訊／黏土貼圖（此電腦用軟體繪圖，數字只能比相對大小，不等於手機）。
// 用法：node tools/clay/frametime.mjs [--seed 12345]  → 各固定鏡頭，三種各畫 10 格的平均毫秒
import { arg, readJson, startServer, launch, RESOLVE } from '../landscape/lib.mjs';
const seed = +arg('--seed', 12345), cfg = readJson('cameras.json');
const { server, base } = await startServer(); const browser = await launch();
const out = {};
for (const tex of ['old', 'off', 'on']){   // old＝舊畫面、off＝黏土（程式雜訊）、on＝黏土（貼圖）
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 }, deviceScaleFactor: 1 }), pg = await ctx.newPage();
  await pg.addInitScript(() => localStorage.setItem('little-park-settings', JSON.stringify({ gfx: 'hi', fps: false })));
  await pg.goto(`${base}?seed=${seed}&capture=1&art=${tex === 'old' ? 'old' : 'clay'}${tex === 'off' ? '&tex=off' : ''}`);
  await pg.waitForFunction(() => window.__park && window.__park.W && window.__park.DN, null, { timeout: 180000 });
  await pg.waitForFunction(() => window.PK.clay.TEX.state !== 'wait', null, { timeout: 60000 });
  const views = await pg.evaluate(RESOLVE, { ...cfg, width: 640, height: 360 });
  out[tex] = { state: await pg.evaluate(() => PK.art + ' ' + PK.clay.TEX.state + ' ' + PK.clay.TEX.ms + 'ms') };
  for (const v of views.filter(v => /森林內地面|河邊|入口/.test(v.name))){
    await pg.evaluate(v => window.__park.capView(v), v);
    await pg.waitForFunction(() => window.__captureReady === true, null, { timeout: 180000, polling: 100 });
    out[tex][v.name] = await pg.evaluate(() => { const P = window.__park, gl = P.renderer.getContext(); const px = new Uint8Array(4), f = () => { P.renderer.render(P.scene, P.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };   // readPixels 強迫畫完
      for (let i = 0; i < 3; i++) f(); const t = performance.now(); for (let i = 0; i < 10; i++) f(); return +((performance.now() - t) / 10).toFixed(1); });
  }
  await ctx.close();
}
console.log(JSON.stringify(out, null, 1)); await browser.close(); server.close();
