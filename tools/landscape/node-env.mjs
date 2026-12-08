// 在 Node 裡單獨跑島的生成（不開瀏覽器、不畫畫面）：載入 Three.js、Island、Trees、Plants，畫布用假的頂替。
// 用法：const env = loadEnv(); const W = env.PK.island.build(seed); const PL = env.PK.plants.build(W, {});
import vm from 'vm';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const scriptOf = n => { const t = fs.readFileSync(path.join(root, n + '.html'), 'utf8'); const a = t.indexOf('<script>'), b = t.lastIndexOf('</script>'); return t.slice(a + 8, b); };
// 任何呼叫都回傳自己的假物件：畫布 2D 繪圖、漸層、貼圖都用它
function ghost(){ const f = function(){ return p; }; const p = new Proxy(f, { get: (t, k) => k === Symbol.toPrimitive ? () => 0 : k === 'width' || k === 'height' ? 256 : p, set: () => true, apply: () => p, construct: () => p }); return p; }
export function loadEnv(){
  const win = { PK: undefined, location: { search: '' }, addEventListener(){}, devicePixelRatio: 1 };
  const doc = { createElement: () => ghost(), documentElement: ghost(), body: ghost() };
  const ctx = vm.createContext({ console, performance, Math, Float32Array, Float64Array, Uint8Array, Uint16Array, Uint32Array, Int32Array, Int16Array, Int8Array, ArrayBuffer, DataView, URLSearchParams, document: doc, window: win, navigator: { userAgent: 'node' }, location: win.location, setTimeout, clearTimeout, requestAnimationFrame(){}, cancelAnimationFrame(){}, self: undefined });
  ctx.globalThis = ctx; ctx.self = ctx; Object.assign(ctx, win); ctx.window = ctx;
  for (const n of ['Three', 'Island', 'Trees', 'Plants', 'Perf']) vm.runInContext(scriptOf(n), ctx, { filename: n + '.html' });
  return { PK: ctx.PK, THREE: ctx.THREE };
}
