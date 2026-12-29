// 景觀工具共用：本機小伺服器（把遊戲各檔接起來）、開瀏覽器、固定鏡頭解析
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(here, '..', '..');
export const HERE = here;
export const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
// --art clay：所有工具改拍黏土畫面（預設舊畫面）；輸出檔名會加 @clay
export const artQ = () => { const a = arg('--art', ''), t = arg('--tex', ''); return (a === 'clay' || a === 'old' ? '&art=' + a : '') + (t === 'off' ? '&tex=off' : ''); };   // --tex off：黏土貼圖不用，改程式雜訊
export function mapOptions(){
  const mode = arg('--map', 'old'), cell = Number(arg('--cell', 5));
  if (!['old', 'one'].includes(mode) || (mode === 'one' && ![4, 5].includes(cell))) throw new Error('請使用 --map old 或 --map one，格距可選 --cell 4 或 --cell 5');
  return { map: mode, cell };
}
export function mapQuery(){
  const { map, cell } = mapOptions();
  return map === 'one' ? '&map=one&cell=' + cell : '&map=old';
}
export function mapSuffix(){
  const { map, cell } = mapOptions();
  return map === 'one' ? (cell === 4 ? '@one@cell4' : '@one') : '';
}
export const flag = k => process.argv.includes(k);
export const readJson = f => JSON.parse(fs.readFileSync(path.join(here, f), 'utf8'));
const req = (() => { try { return createRequire(path.join(ROOT, 'package.json')); } catch (e) { return null; } })();
export function need(name){
  for (const r of [req, createRequire('/opt/node-tools/node_modules/')]) { try { return r(name); } catch (e) {} }
  console.error(`找不到套件 ${name}。請先在專案資料夾執行：npm install`); process.exit(1);
}
export function pageHtml(){
  const h = fs.readFileSync(path.join(ROOT, 'Index.html'), 'utf8').replace(/<\?!= include_\('(\w+)'\) \?>/g, (_, n) => fs.readFileSync(path.join(ROOT, n + '.html'), 'utf8'));
  // 假的後端（不連網路）：都回空
  const stub = `<script>window.google={script:{run:(function make(o){const r={withSuccessHandler(f){return make({...o,ok:f})},withFailureHandler(f){return make({...o,err:f})}};
    return new Proxy(r,{get:(t,k)=>k in t?t[k]:(...a)=>{setTimeout(()=>o.ok&&o.ok(k==='apiIsDev'?true:k==='apiPlayers'?[]:null),5)}});})({})}};</script>`;
  return stub + h;
}
export async function startServer(){
  const server = http.createServer((q, r) => { if (q.url.startsWith('/assets/')){ const f = path.join(path.join(ROOT, 'assets'), decodeURIComponent(q.url.slice(8).split('?')[0])); if (!f.startsWith(path.join(ROOT, 'assets')) || !fs.existsSync(f)){ r.statusCode = 404; return r.end(); } r.setHeader('content-type', 'image/webp'); return r.end(fs.readFileSync(f)); }   // 貼圖包（assets/）
    r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(pageHtml()); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  return { server, base: `http://127.0.0.1:${server.address().port}/` };
}
export async function launch(){
  const { chromium } = need('playwright');
  return chromium.launch({ ...(fs.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
}
// 在頁面裡執行：依 cameras.json 的描述算出每個鏡頭（相對這座島）
export const RESOLVE = cfg => {
  const P = window.__park, W = P.W, f = W.feat, PK = window.PK, cam = P.camera;
  const tv = Math.tan(cam.fov * Math.PI / 360), th = tv * (cfg.width / cfg.height);
  const over = Math.min(16000, Math.max(150, W.R * 1.08 / Math.min(tv * 1.25, th)));
  const peak = f.ridge.pts.reduce((a, b) => b.h > a.h ? b : a);
  // 最長的河、中段；順流方向
  const riv = f.rivers.reduce((a, b) => b.length > a.length ? b : a), m = Math.floor(riv.length / 2), r0 = riv[Math.max(0, m - 3)], r1 = riv[Math.min(riv.length - 1, m + 3)];
  const flow = Math.atan2(-(r1.x - r0.x), -(r1.z - r0.z));
  // 海岸：沿潟湖那個海灣的方向，從外海往島中心走，第一個碰到陸地的地方（再往內縮 20 公尺站在岸上）
  const la = Math.atan2(f.lag.z, f.lag.x); let rr = W.R * 1.25; while (rr > 100 && (W.waterAt(Math.cos(la) * rr, Math.sin(la) * rr).t || W.hAt(Math.cos(la) * rr, Math.sin(la) * rr) < 0.3)) rr -= 10;
  const shore = { x: Math.cos(la) * (rr - 20), z: Math.sin(la) * (rr - 20) };
  const F = PK.perf.forestCenter(W), E = P.BD.focus('entry');
  const A = { island: { x: 0, z: 0 }, peak, forest: { x: F.x, z: F.z }, riverMid: riv[m], coast: shore, entry: E };
  return cfg.cameras.map(c => {
    const a = A[c.anchor], y = c.yaw;
    const yaw = typeof y === 'number' ? y : y === 'fromCenter' ? Math.atan2(-a.x, -a.z) : y === 'downstream' ? flow : y === 'seaward' ? Math.atan2(a.x, a.z) : y === 'entryFront' ? P.BD.view(0).yaw : 0.7;
    return { name: c.name, overview: c.dist === 'overview', tx: a.x, tz: a.z, dist: c.dist === 'overview' ? over : c.dist, pitch: c.pitch, yaw, lift: c.lift || 0 };
  });
};
// 開一個已經載好島的分頁（截圖模式）
export async function openIsland(browser, base, seed, w, h, extra = ''){
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1 });
  const pg = await ctx.newPage();
  const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.addInitScript(() => localStorage.setItem('little-park-settings', JSON.stringify({ gfx: 'hi', fps: false })));
  const t0 = Date.now();
  await pg.goto(`${base}?seed=${seed}&capture=1${artQ()}${mapQuery()}${extra}`);
  await pg.waitForFunction(() => window.__park && window.__park.W && window.__park.DN, null, { timeout: 180000 });
  await pg.waitForFunction(() => !window.PK.clay || window.PK.clay.TEX.state !== 'wait', null, { timeout: 60000 });   // 黏土貼圖載完（或確定載不到）再拍
  return { ctx, pg, errs, loadMs: Date.now() - t0 };
}
