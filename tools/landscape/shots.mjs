// npm run shots：5 個固定種子 × 6 個固定鏡頭 = 30 張截圖，加上每個種子的數字（繪製次數、三角形數、植物數、生成耗時）
// --variants noon,dawn,dusk,overcast 選拍哪幾組（預設全拍）：noon＝10:00（和基準同名同條件）；dawn＝6:00、dusk＝17:30、overcast＝陰天 10:00，只拍 VAR_CAMS 那幾個鏡頭，檔名加 @組名
// 輸出到 tools/landscape/output/<日期時間>/；--seed 12345 只拍一個種子、--out 資料夾 指定輸出位置（baseline 也是用這個產生）
import fs from 'fs';
import path from 'path';
import { HERE, arg, artQ, mapSuffix, readJson, startServer, launch, openIsland, RESOLVE } from './lib.mjs';
const cfg = readJson('cameras.json'), seeds = arg('--seed') ? [+arg('--seed')] : readJson('seeds.json').seeds;
const stamp = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
const outDir = arg('--out') ? path.resolve(arg('--out')) : path.join(HERE, 'output', stamp);
fs.mkdirSync(outDir, { recursive: true });
const VARS = { night: { extra: '&min=1290', cams: ['2中空斜看', '3森林內地面', '6入口建築區'] }, noon: { extra: '', cams: null }, dawn: { extra: '&min=360', cams: ['2中空斜看', '3森林內地面', '6入口建築區'] }, dusk: { extra: '&min=1050', cams: ['2中空斜看', '3森林內地面', '6入口建築區'] }, overcast: { extra: '&weather=overcast', cams: ['2中空斜看', '3森林內地面', '6入口建築區'] } };
const wantVars = (arg('--variants', 'noon,dawn,dusk,overcast')).split(',').filter(v => VARS[v]);
const { server, base } = await startServer();
const browser = await launch();
const metrics = { time: new Date().toISOString(), size: [cfg.width, cfg.height], seeds: {} };
for (const seed of seeds){
  const M = { gen: {}, views: {} };
  for (const vn of wantVars){
    const V = VARS[vn], sfx = (vn === 'noon' ? '' : '@' + vn) + (artQ().includes('clay') ? '@clay' : '') + mapSuffix();
    const { ctx, pg, errs, loadMs } = await openIsland(browser, base, seed, cfg.width, cfg.height, V.extra);
    const names = arg('--views')?.split(',');
    const views = (await pg.evaluate(RESOLVE, cfg)).filter(v => (!V.cams || V.cams.includes(v.name)) && (!names || names.includes(v.name)));
    if (vn === 'noon') M.gen = { ...await pg.evaluate(() => { const W = window.__park.W; return { coarseMs: Math.round(W.stats.build), readyMs: W.stats.readyAt }; }), loadMs };
    for (const v of views){
      await pg.evaluate(v => window.__park.capView(v), v);
      await pg.waitForFunction(() => window.__captureReady === true, null, { timeout: 180000, polling: 100 });
      await pg.waitForTimeout(200);
      const file = `${seed}-${v.name}${sfx}.jpg`;
      const output = path.join(outDir, file);
      if (mapSuffix()){
        // 截圖模式只顯示遊戲畫面，直接讀 WebGL 畫布，避免軟體繪圖等待瀏覽器合成。
        const data = await pg.evaluate(() => {
          const P = window.__park;
          P.renderer.render(P.scene, P.camera);
          return P.renderer.domElement.toDataURL('image/jpeg', 0.9).split(',')[1];
        });
        fs.writeFileSync(output, Buffer.from(data, 'base64'));
      } else {
        await pg.screenshot({ path: output, type: 'jpeg', quality: 90 });
      }
      if (vn !== 'noon'){ process.stdout.write(`  ${file}\n`); continue; }
      const r = await pg.evaluate(() => { const P = window.__park, m = window.PK.perf.measure(P.renderer, P.scene, P.camera, 'hi'); return { calls: m.total.calls, tri: Math.round(m.total.effTri), plants: P.PL.total, limit: m.limit }; });
      M.views[v.name] = r;
      process.stdout.write(`  ${file}  ${r.calls} 次繪製  ${(r.tri / 10000).toFixed(1)} 萬三角形  植物 ${r.plants}\n`);
    }
    if (errs.length) { M.errors = errs; console.error('頁面錯誤：', errs.slice(0, 3)); }
    await ctx.close();
  }
  metrics.seeds[seed] = M;
}
fs.writeFileSync(path.join(outDir, 'metrics.json'), JSON.stringify(metrics, null, 1));
await browser.close(); server.close();
console.log(`完成：${outDir}`);
