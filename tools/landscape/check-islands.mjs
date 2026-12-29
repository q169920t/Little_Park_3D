// npm run check:islands -- --count 1000
// 在 Node 裡單獨生成很多座島（不開瀏覽器），逐座檢查，輸出 check-report.json 和 check-report.html。
// 參數：--count 座數（預設 1000）、--start 第幾個種子（預設 0；種子由固定亂數序列產生，每次都一樣）、--seeds 1,2,3 指定種子、
//       --workers 同時幾個（預設＝CPU 數）、--out 輸出資料夾、--url 報告裡開遊戲的網址
import { Worker } from 'worker_threads';
import os from 'os';
import fs from 'fs';
import path from 'path';
import { HERE, arg, mapOptions, mapQuery, readJson } from './lib.mjs';
const world = mapOptions();
const checks = readJson('checks.json');
const count = +arg('--count', 1000), start = +arg('--start', 0), nw = Math.max(1, +arg('--workers', os.cpus().length));
const URL_ = arg('--url', 'https://q169920t.github.io/Little_Park_3D/test/');
const stamp = new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
const outDir = path.resolve(arg('--out', path.join(HERE, 'output', 'check-' + stamp)));
fs.mkdirSync(outDir, { recursive: true });
// 固定的種子序列：同一個 --start 一定得到同一批種子（範圍和遊戲新玩家一樣：1～2147483646）
const seq = (() => { let a = 0x2468ace; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return 1 + Math.floor(((t ^ t >>> 14) >>> 0) / 4294967296 * 2147483646); }; })();
let seeds = arg('--seeds') ? arg('--seeds').split(',').map(Number) : (() => { const a = []; for (let i = 0; i < start + count; i++){ const s = seq(); if (i >= start) a.push(s); } return a; })();
const results = []; let next = 0, done = 0, finished = 0; const t0 = Date.now();
await new Promise(ok => {
  for (let w = 0; w < nw; w++){
    const wk = new Worker(path.join(HERE, 'check-worker.mjs'), { workerData: { checks, world } });
    const feed = () => { if (next < seeds.length) wk.postMessage(seeds[next++]); else { wk.terminate(); if (++finished === nw) ok(); } };
    wk.on('message', r => { results.push(r); done++; if (done % 10 === 0 || done === seeds.length){ const el = (Date.now() - t0) / 1000; process.stdout.write(`\r  ${done}/${seeds.length}  已 ${Math.round(el / 60)} 分，約剩 ${Math.round(el / done * (seeds.length - done) / 60)} 分   `); } feed(); });
    wk.on('error', e => { console.error('\n工作程式錯誤：', e.message); process.exit(1); });
    feed();
  }
});
console.log();
results.sort((a, b) => seeds.indexOf(a.seed) - seeds.indexOf(b.seed));
const KINDS = ['樹穿地／浮空', '植物長在水裡', '河流斷流', '植物單一', '地面有草', '地形類型不足', '可建造面積不足', '數值錯誤', '生成太慢', '大樹格點規律'];
const failBy = Object.fromEntries(KINDS.map(k => [k, results.filter(r => r.fails.some(f => f.k === k))]));
const passed = results.filter(r => !r.fails.length).length;
// 統計：把每座島的分布加總
const sum = (arrs) => arrs.reduce((a, b) => a.map((v, i) => v + (b[i] || 0)), new Array(arrs[0].length).fill(0));
const ok = results.filter(r => r.stats && r.stats.slope);
const agg = {
  slope: sum(ok.map(r => r.stats.slope)).map(v => +(v / ok.length).toFixed(4)),
  treeNN: sum(ok.map(r => r.stats.treeNN)),
  zones: sum(ok.map(r => r.stats.zones)).map(v => +(v / ok.length).toFixed(4)),
  species: { tree: {}, low: {}, ground: {} },
  treeH: ok.flatMap(r => r.stats.treeH).sort((a, b) => a - b),
  genMs: results.map(r => r.genMs).filter(Boolean).sort((a, b) => a - b),
  landKm2: ok.map(r => r.stats.landKm2).sort((a, b) => a - b),
  buildableM2: ok.map(r => r.stats.buildableM2).sort((a, b) => a - b)
};
for (const r of ok) for (const g in r.stats.species) for (const k in r.stats.species[g]) agg.species[g][k] = (agg.species[g][k] || 0) + r.stats.species[g][k];
const q = (a, p) => a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0;
// 第 4 步的全部島統計門檻（高層樹：不含筆筒樹）
const medHist = (h, step) => { const t = h.reduce((a, b) => a + b, 0); let c = 0; for (let i = 0; i < h.length; i++){ if (c + h[i] >= t / 2) return (i + (t / 2 - c) / Math.max(1, h[i])) * step; c += h[i]; } return h.length * step; };
const tallSp = Object.entries(agg.species.tree).filter(([k]) => k !== 'fern'), tallN = tallSp.reduce((a, [, v]) => a + v, 0), snagN = agg.species.tree.snag || 0;
const aggChecks = [
  { k: '高層樹高中位數', v: +q(agg.treeH, 0.5).toFixed(1), ok: q(agg.treeH, 0.5) >= checks.treeHMedMin, rule: `≥ ${checks.treeHMedMin} 公尺` },
  { k: '高層樹最近距離中位數', v: +medHist(agg.treeNN, 2).toFixed(1), ok: medHist(agg.treeNN, 2) >= checks.treeNNMedMin, rule: `≥ ${checks.treeNNMedMin} 公尺` },
  { k: '枯立木占高層樹', v: +(snagN / Math.max(1, tallN) * 100).toFixed(2), ok: snagN / Math.max(1, tallN) >= checks.snagShare[0] && snagN / Math.max(1, tallN) <= checks.snagShare[1], rule: `${checks.snagShare[0] * 100}～${checks.snagShare[1] * 100}%` }
];
const summary = { aggChecks, time: new Date().toISOString(), count: results.length, passed, passRate: +(passed / results.length * 100).toFixed(1), checks, failCounts: Object.fromEntries(KINDS.map(k => [k, failBy[k].length])), wallMin: +((Date.now() - t0) / 60000).toFixed(1),
  stats: { ...agg, treeH: { n: agg.treeH.length, p10: q(agg.treeH, 0.1), p50: q(agg.treeH, 0.5), p90: q(agg.treeH, 0.9), max: q(agg.treeH, 1) }, genMs: { p50: q(agg.genMs, 0.5), p95: q(agg.genMs, 0.95), max: q(agg.genMs, 1) }, landKm2: { min: q(agg.landKm2, 0), p50: q(agg.landKm2, 0.5), max: q(agg.landKm2, 1) }, buildableM2: { min: q(agg.buildableM2, 0), p50: q(agg.buildableM2, 0.5), max: q(agg.buildableM2, 1) } } };
fs.writeFileSync(path.join(outDir, 'check-report.json'), JSON.stringify({ world, summary, results }, null, 1));
// ---- HTML ----
const bars = (vals, labels, color = '#536B79', w = 420, h = 130) => { const mx = Math.max(...vals, 1e-9), bw = w / vals.length;
  return `<svg width="${w}" height="${h + 34}" style="background:#fff;border:1px solid #ccc">${vals.map((v, i) => `<rect x="${i * bw + 2}" y="${h - v / mx * h + 4}" width="${bw - 4}" height="${v / mx * h}" fill="${color}"/><text x="${i * bw + bw / 2}" y="${h + 18}" font-size="10" text-anchor="middle">${labels[i]}</text>`).join('')}</svg>`; };
const hist = (arr, step, n) => { const b = new Array(n).fill(0); for (const v of arr) b[Math.min(n - 1, Math.floor(v / step))]++; return b; };
const link = r => `<a href="${URL_}?seed=${r.seed}${mapQuery()}" target="_blank">${r.seed}</a>`;
const spRows = g => Object.entries(agg.species[g]).sort((a, b) => b[1] - a[1]).map(([k, v], _, A) => { const t = A.reduce((s, x) => s + x[1], 0); return `<tr><td>${k}</td><td>${v}</td><td>${(v / t * 100).toFixed(1)}%</td></tr>`; }).join('');
const failRows = KINDS.map(k => `<tr><td>${k}</td><td class="${failBy[k].length ? 'red' : 'ok'}">${failBy[k].length}</td><td>${(failBy[k].length / results.length * 100).toFixed(1)}%</td><td class="seeds">${failBy[k].slice(0, 30).map(r => `${link(r)}<small>（${r.fails.find(f => f.k === k).d}）</small>`).join('、')}${failBy[k].length > 30 ? ` …還有 ${failBy[k].length - 30} 座（見 JSON）` : ''}</td></tr>`).join('');
const html = `<!doctype html><meta charset=utf-8><title>島嶼檢查報告</title><style>
body{font:15px/1.5 system-ui,"Noto Sans TC",sans-serif;margin:20px;background:#f4f4f0;color:#222;max-width:1100px}table{border-collapse:collapse;background:#fff;margin:8px 0 22px}td,th{border:1px solid #ccc;padding:5px 10px;text-align:left;vertical-align:top}
.red{color:#C64A36;font-weight:700}.ok{color:#2a7a4b;font-weight:700}.seeds{font-size:13px}.big{font-size:34px;font-weight:700}.row{display:flex;gap:24px;flex-wrap:wrap}h3{margin:8px 0 2px}</style>
<h1>島嶼自動檢查報告</h1><p>${summary.time.slice(0, 16).replace('T', ' ')} · 共 ${results.length} 座島 · 花了 ${summary.wallMin} 分鐘。每座島：整島地形、河流全查；植物抽 ${checks.sample.chunksStage12} 塊 80 公尺區塊檢查。</p>
<p class="big ${passed === results.length ? 'ok' : 'red'}">通過 ${passed} / ${results.length}（${summary.passRate}%）</p>
<h2>失敗項目（只記錄，不擋；點種子可直接在遊戲裡看那座島）</h2><table><tr><th>檢查</th><th>失敗座數</th><th>比例</th><th>失敗的種子（括號是原因）</th></tr>${failRows}</table>
<p><small>遊戲網址連結要等這版合併進 main、測試網址更新後才會有 ?seed= 功能；也可以用 <code>--url</code> 指到本機。</small></p>
<h2>統計（之後和真實資料比對用）</h2><div class=row>
<div><h3>坡度分布（每 5 度一格，占陸地比例）</h3>${bars(agg.slope, agg.slope.map((_, i) => i * 5 + (i === 9 ? '+' : '')))}</div>
<div><h3>樹與最近鄰樹的距離（每 2 公尺一格，抽樣區塊）</h3>${bars(agg.treeNN, agg.treeNN.map((_, i) => i * 2 + (i === 11 ? '+' : '')), '#183C2D')}</div>
<div><h3>樹高分布（公尺，每 4 公尺一格）</h3>${bars(hist(agg.treeH, 4, 14), Array.from({ length: 14 }, (_, i) => i * 4 + (i === 13 ? '+' : '')), '#4a7a4b')}</div>
<div><h3>各地形類型占陸地比例（代碼 1～10）</h3>${bars(agg.zones.slice(1), agg.zones.slice(1).map((_, i) => i + 1), '#8a6d3b')}</div></div>
<p>樹高：中位數 ${summary.stats.treeH.p50} 公尺，10%～90% ＝ ${summary.stats.treeH.p10}～${summary.stats.treeH.p90} 公尺，最高 ${summary.stats.treeH.max}。陸地面積 ${summary.stats.landKm2.min}～${summary.stats.landKm2.max} 平方公里；可建造面積 ${Math.round(summary.stats.buildableM2.min)}～${Math.round(summary.stats.buildableM2.max)} 平方公尺；生成時間（Node）中位數 ${summary.stats.genMs.p50} 毫秒、95% ＝ ${summary.stats.genMs.p95} 毫秒。</p>
<h2>各物種數量（抽樣區塊加總）</h2><div class=row>${['tree', 'low', 'ground'].map(g => `<div><h3>${{ tree: '樹層', low: '矮植物層', ground: '地面層（含水生）' }[g]}</h3><table><tr><th>物種</th><th>數量</th><th>占比</th></tr>${spRows(g)}</table></div>`).join('')}</div>`;
fs.writeFileSync(path.join(outDir, 'check-report.html'), html);
console.log(`通過 ${passed}/${results.length}（${summary.passRate}%）`);
for (const k of KINDS) console.log(`  ${k}：${failBy[k].length}`);
for (const a of aggChecks) console.log(`  [全部島] ${a.k}：${a.v}（要求 ${a.rule}）${a.ok ? '✓' : '✗ 未達標'}`);
console.log(`報告：${path.join(outDir, 'check-report.html')}`);
