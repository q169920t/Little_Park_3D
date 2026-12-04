// 小園長：自動量測面數與繪製次數（不上傳 Apps Script；用 .mjs 是因為 .claspignore 只擋掉 .mjs 以外的 .js 會被傳）
// 用法：node tools/measure.mjs [--dir 專案資料夾] [--json 輸出檔] [--shots 截圖資料夾]
//   用 iPhone 11 大小的畫面（414×896、2 倍），高畫質與省電各量 4 個角度，以「鏡頭移動中（影子重畫）」為準。
//   這裡沒有真的手機顯示卡：三角形和繪製次數是準的，fps 和溫度要用真手機。
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = path.resolve(arg('--dir', path.join(here, '..')));
const PERF = fs.readFileSync(path.join(here, '..', 'Perf.html'), 'utf8');

// 本機載入器：把 Index.html 的 include_ 展開；後端函式用假的
function page(){
  let h = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8').replace(/<\?!= include_\('(\w+)'\) \?>/g, (_, n) => fs.readFileSync(path.join(DIR, n + '.html'), 'utf8'));
  // 讓量測程式拿得到 scene / camera（舊版沒有就補上）
  if (!/window\.__park = \{[^}]*\bscene\b/.test(h)) h = h.replace('window.__park = {', 'window.__park = { scene, camera, sun,');
  // 假的後端：apiIsDev 回「是測試網址」，apiPlayers 回空名單，其他都回空
  const stub = `<script>window.google={script:{run:(function make(o){
    const r={withSuccessHandler(f){return make({...o,ok:f})},withFailureHandler(f){return make({...o,err:f})}};
    return new Proxy(r,{get:(t,k)=>k in t?t[k]:(...a)=>{setTimeout(()=>o.ok&&o.ok(k==='apiIsDev'?true:k==='apiPlayers'?[]:null),5)}});})({})}};</script>`;
  return stub + h;
}
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(page()); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/`;

const VIEWS = [
  ['全島總覽', c => ({ dist: c.over, pitch: 0.68, tx: 0, tz: 0 })],
  ['中距離', c => ({ dist: 120, pitch: 0.6, ...c.forest })],
  ['拉近森林', c => ({ dist: 32, pitch: 0.62, ...c.forest })],
  ['低角度近看', c => ({ dist: 14, pitch: 0.24, ...c.forest })]
];
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const out = {};
for (const gfx of ['hi', 'eco']){
  const ctx = await browser.newContext({ viewport: { width: 414, height: 896 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => console.error('頁面錯誤：', e.message));
  pg.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /面數超標|THREE/.test(m.text()))) console.error('主控台：', m.text().slice(0, 300)); });
  await pg.addInitScript(g => localStorage.setItem('little-park-settings', JSON.stringify({ gfx: g, fps: false })), gfx);
  await pg.goto(url);
  await pg.waitForFunction(() => window.__park && window.__park.PL && window.__park.W, null, { timeout: 120000 });
  // 舊版沒有 Perf：補上（含預算數字與分類標記），這樣可以量「改前」
  await pg.evaluate(src => {
    const P = window.__park, PK = window.PK;
    if (!PK.perf){
      if (!PK.budget) PK.budget = { total: { hi: { tri: 450000, calls: 250 }, eco: { tri: 250000, calls: 180 } }, calls: { terrain: 40, plants: 80, dino: 40, building: 50, people: 20, fx: 20 }, cats: { terrain: '地形、水、天空', plants: '植物', dino: '恐龍', building: '建築', people: '遊客與交通', fx: '特效與介面' }, warnAt: 0.8 };
      const s = document.createElement('script'); s.textContent = src.replace(/^<script>|<\/script>\s*$/g, ''); document.head.appendChild(s);
      P.W.group.userData.cat = 'terrain'; P.PL.group.userData.cat = 'plants';
      P.scene.children.forEach(o => { if (o.isMesh && !o.userData.cat) o.userData.cat = 'terrain'; });
    }
  }, PERF);
  out[gfx] = {};
  for (const [name, f] of VIEWS){
    const r = await pg.evaluate(async ([f]) => {
      const P = window.__park, cam = P.cam;
      // 森林中心：森林最濃、地勢平緩、不在水裡的地方（同一個 seed 每次都選同一點）
      const M = (() => { let best = null, bs = -1; const W = P.W;
        for (let x = -150; x <= 150; x += 5) for (let z = -150; z <= 150; z += 5){
          if (W.waterAt(x, z).t || W.zone(x, z) !== 2 || W.hAt(x, z) < 1.5 || W.slope(x, z) > 0.35) continue;
          let sc = 0; for (let dx = -20; dx <= 20; dx += 10) for (let dz = -20; dz <= 20; dz += 10) sc += W.forest(x + dx, z + dz);
          if (sc > bs){ bs = sc; best = { x, z }; } }
        return best; })();
      const tv = Math.tan(P.camera.fov * Math.PI / 360), th = tv * Math.max(0.3, 414 / 896);
      const over = Math.min(900, Math.max(150, P.W.R * 1.08 / Math.min(tv * 1.25, th)));
      const to = new Function('c', 'return (' + f + ')(c)')({ over, forest: { tx: M.x, tz: M.z } });
      cam.anim = null; Object.assign(cam, to); cam.ty = Math.max(0, P.W.hAt(cam.tx, cam.tz));
      for (let i = 0; i < 4; i++) await new Promise(r => requestAnimationFrame(() => setTimeout(r, 60)));   // 等主迴圈換好細節級別
      return window.PK.perf.measure(P.renderer, P.scene, P.camera, window.__gfx || (P.renderer.getPixelRatio() > 1.2 ? 'hi' : 'eco'));
    }, [VIEWS.find(v => v[0] === name)[1].toString()]);
    out[gfx][name] = r;
    if (arg('--shots')) { fs.mkdirSync(arg('--shots'), { recursive: true }); await pg.addStyleTag({ content: '#modal{display:none!important}' }); await pg.screenshot({ path: path.join(arg('--shots'), `${gfx}-${name}.png`) }); }
  }
  await ctx.close();
}
await browser.close(); server.close();

// 表格
const row = (g, v) => { const r = out[g][v], c = r.cats; const e = k => c[k] ? `${c[k].calls}+${c[k].sCalls}` : '0';
  return `| ${g === 'hi' ? '高' : '省電'} | ${v} | ${Math.round(r.total.effTri / 1000) / 10} 萬 | ${r.total.calls} | ${e('terrain')} | ${e('plants')} |`; };
const lines = ['| 畫質 | 角度 | 三角形（有效，含影子） | 繪製次數（含影子） | 地形＋水＋天空（畫面+影子） | 植物（畫面+影子） |', '|---|---|---|---|---|---|'];
for (const g of ['hi', 'eco']) for (const [v] of VIEWS) lines.push(row(g, v));
console.log(lines.join('\n'));
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(out, null, 1));
