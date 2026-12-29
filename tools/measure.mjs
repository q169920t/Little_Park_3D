// 小園長：自動量測面數與繪製次數（不上傳 Apps Script；用 .mjs 是因為 .claspignore 只擋掉 .mjs 以外的 .js 會被傳）
// 用法：node tools/measure.mjs [--dir 專案資料夾] [--json 輸出檔] [--shots 截圖資料夾] [--dino（另外跑恐龍四類數字檢查，見 tools/dinoaudit.mjs）]
//   用 iPhone 11 大小的畫面（414×896、2 倍），高畫質與省電各量 7 個角度（5 個原有＋恐龍區近看、腕龍低角度），以「鏡頭移動中（影子重畫）」為準。
//   另外量：開啟到看見島的時間、粗略全島圖計算時間、JS 記憶體、沿固定路線飛越全島時每格畫面花在「補地形塊」的最長時間。
//   這裡沒有真的手機顯示卡：三角形和繪製次數是準的，fps 和溫度要用真手機。
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { runAudit, fmtAudit } from './dinoaudit.mjs';
import { mapQuery, mapSuffix } from './landscape/lib.mjs';
const require = createRequire('/opt/node-tools/node_modules/');
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const DIR = path.resolve(arg('--dir', path.join(here, '..')));
const PERF = fs.readFileSync(path.join(here, '..', 'Perf.html'), 'utf8');

// 本機載入器：把 Index.html 的 include_ 展開；後端函式用假的
function page(){
  let h = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8').replace(/<\?!= include_\('(\w+)'\) \?>/g, (_, n) => fs.readFileSync(path.join(DIR, n + '.html'), 'utf8'));
  // 想試別的地形距離：--ring "高畫質4個數字/省電4個數字"，例如 --ring 250,500,1000,2000/150,300,600,1200
  // 補地形塊每格畫面的時間上限：手機 4 毫秒、電腦量時 2 毫秒（規格）；預設用電腦的 2，--slice 4 可改
  h = h.replace(/sliceMs: \{ hi: \d+, eco: \d+ \}/, `sliceMs: { hi: ${arg('--slice', 2)}, eco: ${arg('--slice', 2)} }`);
  if (arg('--ring')){ const [hi, eco] = arg('--ring').split('/'); h = h.replace(/ring: \{ hi: \[[^\]]*\], eco: \[[^\]]*\] \}/, `ring: { hi: [${hi}], eco: [${eco}] }`); }
  // 讓量測程式拿得到 scene / camera（舊版沒有就補上）
  if (!/window\.__park = \{[^}]*\bscene\b/.test(h)) h = h.replace('window.__park = {', 'window.__park = { scene, camera, sun,');
  // 假的後端：apiIsDev 回「是測試網址」，apiPlayers 回空名單，其他都回空
  const stub = `<script>window.google={script:{run:(function make(o){
    const r={withSuccessHandler(f){return make({...o,ok:f})},withFailureHandler(f){return make({...o,err:f})}};
    return new Proxy(r,{get:(t,k)=>k in t?t[k]:(...a)=>{setTimeout(()=>o.ok&&o.ok(k==='apiIsDev'?true:k==='apiPlayers'?[]:null),5)}});})({})}};</script>`;
  return stub + h;
}
const server = http.createServer((q, r) => { if (q.url.startsWith('/assets/')){ const f = path.join(path.join(here, '..', 'assets'), decodeURIComponent(q.url.slice(8).split('?')[0])); if (!f.startsWith(path.join(here, '..', 'assets')) || !fs.existsSync(f)){ r.statusCode = 404; return r.end(); } r.setHeader('content-type', 'image/webp'); return r.end(fs.readFileSync(f)); }   // 貼圖包（assets/）
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(page()); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${server.address().port}/?seed=${arg('--seed', 20261107)}` + mapQuery()
  + (arg('--art') ? '&art=' + arg('--art') : '');
const landscape = process.argv.includes('--landscape'), quick = process.argv.includes('--quick'), vw = landscape ? 896 : 414, vh = landscape ? 414 : 896;

// 角度定義在 Perf.html 的 PK.perf.VIEWS（手機「效能測試」共用）；這裡只取名字
const VIEWS = (await (async () => { const m = fs.readFileSync(path.join(here, '..', 'Perf.html'), 'utf8'); return [...m.matchAll(/\{ name: '([^']+)'/g)].map(x => [x[1]]); })()).filter(([name]) => !arg('--view') || name === arg('--view'));
const browser = await chromium.launch({ ...(fs.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const out = {};
for (const gfx of ['hi', 'eco']){
  const ctx = await browser.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 2, isMobile: true, hasTouch: true,
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1' });
  const pg = await ctx.newPage();
  pg.on('pageerror', e => console.error('頁面錯誤：', e.message));
  pg.on('console', m => { if (m.type() === 'error' || (m.type() === 'warning' && /面數超標|THREE|地形|植物/.test(m.text()))) console.error('主控台：', m.text().slice(0, 300)); });
  await pg.addInitScript(g => localStorage.setItem('little-park-settings', JSON.stringify({ gfx: g, fps: false })), gfx);
  if (quick) await pg.addInitScript(() => {
    const frames = new Map();
    let id = 0, clock = 0;
    window.requestAnimationFrame = f => { frames.set(++id, f); return id; };
    window.cancelAnimationFrame = h => frames.delete(h);
    window.measureFrame = () => {
      const run = [...frames.values()]; frames.clear();
      clock = Math.max(performance.now(), clock + 40);
      for (const f of run) f(clock);
    };
  });
  await pg.goto(url + (quick ? '&capture=1' : ''));
  await pg.waitForFunction(() => window.__park && window.__park.W, null, { timeout: 120000 });
  out[gfx] = { views: {} };
  out[gfx].open = await pg.evaluate(() => { const W = window.__park.W; return { readyMs: W.stats.readyAt, buildMs: Math.round(W.stats.build), tiles: W.one ? W.stats.tiles : W.stats.built, groundMs: W.stats.groundMs, groundBytes: W.stats.groundBytes, firstTreesMs: window.__park.PL.stats.firstTreesMs }; });
  const settle = () => pg.evaluate(async () => { const P = window.__park; for (let i = 0; i < 400; i++){ await new Promise(r => requestAnimationFrame(() => setTimeout(r, 20))); if (!P.W.pending() && !(P.PL && P.PL.pending()) && !(P.DN && !P.DN.ready) && i > 3) break; } return P.W.pending(); });
  for (const [name] of VIEWS){
    const has = await pg.evaluate(({ name, quick }) => {
      const P = window.__park, cam = P.cam, PK = window.PK;
      const tv = Math.tan(P.camera.fov * Math.PI / 360), th = tv * Math.max(0.3, P.camera.aspect);
      const over = Math.min(16000, Math.max(150, P.W.R * 1.08 / Math.min(tv * 1.25, th)));
      const v = PK.perf.VIEWS.find(v => v.name === name); if (!v) return false;   // --dir 量舊版時，舊版沒有的角度略過
      const far = (PK.budget.cam || {}).far || 400;   // 玩家能拉到的最遠距離
      if (P.setToolOverview) P.setToolOverview(name === '全島總覽' || name === '高空俯瞰');
      const to = v.to(PK.perf.ctx(P.W, P.DN, P.BD, over, far));
      if (to.min !== undefined){ P.VIEW.lock = true; P.VIEW.min = to.min; delete to.min; } else P.VIEW.lock = false;   // 入口區的角度固定畫面時間，直升機才一定在畫面裡
      cam.anim = null; Object.assign(cam, to); cam.ty = Math.max(0, P.W.hAt(cam.tx, cam.tz));
      if (quick && P.capView){
        const overview = name === '全島總覽' || name === '高空俯瞰';
        P.capView({ ...cam, overview });
        if (P.W.one){
          const far = P.scene.fog.far;
          P.PL.prime(P.camera, far);
          P.PL.update(P.camera, far, 1e9);
        } else {
          P.W.prime(P.camera);
          for (let i = 0; i < 4; i++) P.PL.update(P.camera, 1e9);
        }
        for (let n = 0; n < 40 && !P.DN.ready; n++) P.DN.update(P.camera, 0, 0, 50);
        const render = P.renderer.render;
        try {
          P.renderer.render = () => {};
          window.measureFrame(); window.measureFrame();
        } finally {
          P.renderer.render = render;
        }
      }
      return true;
    }, { name, quick });
    if (!has) continue;
    const left = quick ? await pg.evaluate(() => window.__park.W.pending() + window.__park.PL.pending()) : await settle();
    const r = await pg.evaluate(({ gfx, quick, split }) => {
      const P = window.__park, renderer = P.renderer;
      // 固定角度只量送出的面數和指令次數，縮小像素寫入可減少軟體繪圖等待。
      const box = renderer.getScissor(new THREE.Vector4()), wasOn = renderer.getScissorTest();
      if (quick){ renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true); }
      try {
        const r = PK.perf.measure(renderer, P.scene, P.camera, gfx, split);
        r.visible = P.PL.stats.visible;
        return r;
      } finally {
        if (quick){ renderer.setScissor(box); renderer.setScissorTest(wasOn); }
      }
    }, { gfx, quick, split: process.argv.includes('--split-map') && name === '最遠低角度' });
    r.pending = left;
    out[gfx].views[name] = r;
    if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(out, null, 1));
    if (arg('--shots')) { fs.mkdirSync(arg('--shots'), { recursive: true }); await pg.addStyleTag({ content: '#modal{display:none!important}' }); await pg.screenshot({ path: path.join(arg('--shots'), `${gfx}-${name}${mapSuffix()}.png`) }); }
  }
  // 地形近看截圖：每種地形各一張（只在 --shots 時）
  if (arg('--shots') && !quick){
    const spots = await pg.evaluate(() => { const f = window.__park.W.feat; const P = (o) => ({ x: o.x, z: o.z });
      return { 山脈: [f.ridge.pts[2], 260, 0.5], 活火山: [f.V, 220, 0.45], 死火山口湖: [f.D, 200, 0.55], 台地: [f.T, 420, 0.5], 濕地: [f.S, 200, 0.5], 草原: [f.G, 220, 0.5], 平原: [f.plains[0], 160, 0.5], 湖: [f.lakes[0], 220, 0.5], 峽谷: [f.rivers[0][Math.floor(f.rivers[0].length * 0.4)], 300, 0.55], 瀑布: [(() => { let bi = 0, bd = 0; for (const r of f.rivers) for (let i = 1; i < r.length; i++){ const d = r[i - 1].lv - r[i].lv; if (d > bd){ bd = d; bi = r[i]; } } return bi; })(), 150, 0.4], 潟湖: [f.lag, 520, 0.7], 小島: [f.islets[0], 260, 0.55] }; });
    for (const [n, [p, dist, pitch]] of Object.entries(spots)){
      await pg.evaluate(([p, dist, pitch]) => { const P = window.__park; P.cam.anim = null; Object.assign(P.cam, { tx: p.x, tz: p.z, dist, pitch }); P.cam.ty = Math.max(0, P.W.hAt(p.x, p.z)); }, [p, dist, pitch]);
      await settle();
      await pg.screenshot({ path: path.join(arg('--shots'), `${gfx}-地形-${n}${mapSuffix()}.png`) });
    }
  }
  if (gfx === 'hi' && process.argv.includes('--dino')){ out.dino = await runAudit(pg, +arg('--sec', 480)); console.log(fmtAudit(out.dino)); }
  // 沿固定路線飛越全島：每格畫面花在補地形塊的最長時間（毫秒）、JS 記憶體
  if (!quick) out[gfx].fly = await pg.evaluate(async () => {
    const P = window.__park, W = P.W, f = W.feat, cam = P.cam;
    const route = [f.plains[0], f.ridge.pts[2], f.V, f.D, f.T, f.S, f.G].filter(Boolean).map(o => ({ x: o.x, z: o.z }));
    const pts = []; for (let i = 0; i < route.length - 1; i++){ const a = route[i], b = route[i + 1], n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 17); for (let k = 0; k < n; k++) pts.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); }
    cam.anim = null; cam.dist = 60; cam.pitch = 0.5; W.stats.maxSlice = 0; W.stats.hist.length = 0; const PL = P.PL; PL.stats.maxSlice = 0; PL.stats.hist.length = 0; let late = 0, fr = 0;
    let worst = 0, sum = 0, cnt = 0, heap = 0;
    const step = Math.max(1, Math.floor(pts.length / 220)), laps = [];
    PL.stats.rbMax = 0; PL.stats.rbHist.length = 0;
    for (let lap = 0; lap < 3; lap++){
      let lapHeap = 0;
      for (let i = 0; i < pts.length; i += step){
        cam.tx = pts[i].x; cam.tz = pts[i].z; cam.ty = Math.max(0, W.hAt(cam.tx, cam.tz));
        await new Promise(r => requestAnimationFrame(() => setTimeout(r, 0)));
        const hp = performance.memory ? performance.memory.usedJSHeapSize : 0; lapHeap = Math.max(lapHeap, hp); heap = Math.max(heap, hp); fr++; if (PL.pending() > 0) late++;
      }
      if (window.gc) window.gc(); await new Promise(r => setTimeout(r, 200));
      laps.push({ peakMB: Math.round(lapHeap / 1048576), afterGcMB: Math.round((performance.memory ? performance.memory.usedJSHeapSize : 0) / 1048576) });
    }
    const rh = PL.stats.rbHist.slice().sort((a, b) => a - b);
    const hs = W.stats.hist.slice().sort((a, b) => a - b), p95 = hs.length ? hs[Math.floor(hs.length * 0.95)] : 0;
    const ph = PL.stats.hist.slice().sort((a, b) => a - b);
    return { plantP95: Math.round((ph.length ? ph[Math.floor(ph.length * 0.95)] : 0) * 10) / 10, plantMax: Math.round(PL.stats.maxSlice * 10) / 10, lateFrames: late, laps, rebuildP95: Math.round((rh.length ? rh[Math.floor(rh.length * 0.95)] : 0) * 10) / 10, rebuildMax: Math.round(PL.stats.rbMax * 10) / 10, plantChunks: PL.stats.chunks, plantTotal: PL.stats.plants, p95Ms: Math.round(p95 * 10) / 10, maxSliceMs: Math.round(W.stats.maxSlice * 10) / 10, frames: Math.ceil(pts.length / step), meters: Math.round(pts.length * 17), heapMB: Math.round(heap / 1048576), frames2: fr, tiles: W.stats.tiles, maxStepMs: Math.round(W.stats.maxStep * 10) / 10 };
  });
  await ctx.close();
}
await browser.close(); server.close();

// 表格
const VN = VIEWS.map(v => v[0]);
const row = (g, v) => { const r = out[g].views[v]; if (!r) return `| ${g === 'hi' ? '高' : '省電'} | ${v} | （這版沒有） |||||||`; const c = r.cats; const e = k => c[k] ? `${c[k].calls}+${c[k].sCalls}` : '0';
  return `| ${g === 'hi' ? '高' : '省電'} | ${v} | ${Math.round(r.total.effTri / 1000) / 10} 萬 | ${r.total.calls} | ${e('terrain')} | ${e('plants')} | ${e('dino')} | ${e('building')} | ${e('people')} |`; };
const lines = ['| 畫質 | 角度 | 三角形（有效，含影子） | 繪製次數（含影子） | 地形＋水＋天空（畫面+影子） | 植物（畫面+影子） | 恐龍（畫面+影子） | 建築（畫面+影子） | 直升機（畫面+影子） |', '|---|---|---|---|---|---|---|---|'];
for (const g of ['hi', 'eco']) for (const v of VN) lines.push(row(g, v));
if (!quick){
lines.push('', '| 畫質 | 開啟到看見島（電腦軟體繪圖） | 粗略全島圖計算 | 開機時算的塊數 | 飛越全島每格補塊時間 | JS 記憶體尖峰 | 植物補塊每格（95%／最長） | 飛越時植物還沒種完的格數 |', '|---|---|---|---|---|---|---|---|');
for (const g of ['hi', 'eco']){ const o = out[g].open, f = out[g].fly; lines.push(`| ${g === 'hi' ? '高' : '省電'} | ${o.readyMs} ms | ${o.buildMs} ms | ${o.tiles} | ${f.p95Ms} ms（95% 的格以內）／最長 ${f.maxSliceMs} ms（最大單步 ${f.maxStepMs} ms、${f.frames} 格、約 ${f.meters} 公尺、留著 ${f.tiles} 塊） | ${f.heapMB} MB | ${f.plantP95} ms／${f.plantMax} ms（留著 ${f.plantChunks} 塊、累計種 ${f.plantTotal} 棵） | ${f.lateFrames}／${f.frames2} |`); }
lines.push('', '| 畫質 | 植物重排每次（95%／最長） | 連飛 3 圈：每圈記憶體尖峰 → 回收後（MB） |', '|---|---|---|');
for (const g of ['hi', 'eco']){ const f = out[g].fly; lines.push(`| ${g === 'hi' ? '高' : '省電'} | ${f.rebuildP95} ms／${f.rebuildMax} ms | ${f.laps.map(l => l.peakMB + ' → ' + l.afterGcMB).join('；')} |`); }
}
console.log(lines.join('\n'));
if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(out, null, 1));
