// npm run shots:compare：最新一次輸出 vs baseline/ → report.html（改造前｜改造後｜差異圖＋數字對照）
// npm run shots:accept：把最新一次輸出設為新的 baseline（變好了才按）
// 參數：--dir 輸出資料夾（預設最新一個）
import fs from 'fs';
import path from 'path';
import { HERE, arg, flag, need } from './lib.mjs';
import { folderStats } from './colorstats.mjs';
const jpeg = need('jpeg-js');
const OUT = path.join(HERE, 'output'), BASE = path.resolve(arg('--base', path.join(HERE, 'baseline')));
const latest = arg('--dir') ? path.resolve(arg('--dir')) : (fs.existsSync(OUT) ? fs.readdirSync(OUT).filter(d => fs.existsSync(path.join(OUT, d, 'metrics.json'))).sort().map(d => path.join(OUT, d)).pop() : null);
if (!latest){ console.error('還沒有輸出。先執行 npm run shots'); process.exit(1); }
if (flag('--accept')){
  if (fs.readdirSync(latest).some(f => f.includes('@one'))) throw new Error('新地圖截圖保留在各自的輸出資料夾');
  fs.mkdirSync(BASE, { recursive: true });
  for (const f of fs.readdirSync(BASE)) fs.rmSync(path.join(BASE, f));
  for (const f of fs.readdirSync(latest)) if (/\.(jpg|json)$/.test(f)) fs.copyFileSync(path.join(latest, f), path.join(BASE, f));
  console.log(`已把 ${path.basename(latest)} 設為新的基準（${BASE}）。記得 commit。`); process.exit(0);
}
if (!fs.existsSync(path.join(BASE, 'metrics.json'))){ console.error('還沒有基準。先執行 npm run shots -- --out tools/landscape/baseline'); process.exit(1); }
const pm = (await import('pixelmatch')).default;
const dec = f => jpeg.decode(fs.readFileSync(f), { useTArray: true });
const mNew = JSON.parse(fs.readFileSync(path.join(latest, 'metrics.json'))), mOld = JSON.parse(fs.readFileSync(path.join(BASE, 'metrics.json')));
const diffDir = path.join(latest, 'diff'); fs.mkdirSync(diffDir, { recursive: true });
const rows = [], files = [...new Set([...fs.readdirSync(BASE), ...fs.readdirSync(latest)].filter(f => f.endsWith('.jpg')))].sort();   // 新增的組（晨、昏、陰天）還沒有基準時只顯示新圖
let worst = 0;
for (const f of files){
  const nf = path.join(latest, f);
  if (!fs.existsSync(path.join(BASE, f))){ rows.push({ f, noBase: true }); continue; }
  if (!fs.existsSync(nf)){ rows.push({ f, miss: true }); continue; }
  const a = dec(path.join(BASE, f)), b = dec(nf);
  if (a.width !== b.width || a.height !== b.height){ rows.push({ f, size: true }); continue; }
  const d = new Uint8Array(a.width * a.height * 4);
  const n = pm(a.data, b.data, d, a.width, a.height, { threshold: 0.1, includeAA: false, diffColor: [255, 40, 40] });
  fs.writeFileSync(path.join(diffDir, f), jpeg.encode({ data: Buffer.from(d), width: a.width, height: a.height }, 85).data);
  const pct = n / (a.width * a.height) * 100; worst = Math.max(worst, pct);
  rows.push({ f, pct });
}
// 顏色統計（5-1）：只看 10:00 那一組（檔名沒有 @）；有 reference/ 照片時多一列
const splitDir = (dir, keep) => { const t = path.join(latest, '_cs_' + keep); fs.rmSync(t, { recursive: true, force: true }); fs.mkdirSync(t); for (const f of fs.readdirSync(dir)) if (/\.jpg$/.test(f) && !f.includes('@')) fs.copyFileSync(path.join(dir, f), path.join(t, f)); return t; };
const csOld = folderStats(splitDir(BASE, 'old')), csNew = folderStats(splitDir(latest, 'new'));
const REF = path.join(HERE, 'reference'), refImgs = fs.existsSync(REF) ? fs.readdirSync(REF).filter(f => /\.jpe?g$/i.test(f)) : [];
const csRef = refImgs.length ? folderStats(REF)['全部'] : null;
const f2 = (x, d = 2) => x == null ? '-' : x.toFixed(d);
const csRows = Object.keys(csNew).map(c => { const o = csOld[c] || {}, n = csNew[c]; return `<tr><td>${c}</td><td>${f2(o.hue, 1)}° → <b>${f2(n.hue, 1)}°</b></td><td>${f2(o.sat)} → <b>${f2(n.sat)}</b></td><td>${f2(o.val)} → <b>${f2(n.val)}</b></td><td>${f2(o.score, 0)} → <b>${f2(n.score, 0)}</b></td></tr>`; }).join('')
  + (csRef ? `<tr><td><i>參考照片（${refImgs.length} 張）</i></td><td>${f2(csRef.hue, 1)}°</td><td>${f2(csRef.sat)}</td><td>${f2(csRef.val)}</td><td>${f2(csRef.score, 0)}</td></tr>` : '');
const rel = p => path.relative(latest, p).split(path.sep).map(encodeURIComponent).join('/');
const num = (n) => n >= 10000 ? (n / 10000).toFixed(1) + ' 萬' : String(n);
const delta = (a, b) => { if (a === b) return '<span class=ok>不變</span>'; const p = (b - a) / (a || 1) * 100; return `<span class="${b > a ? 'up' : 'dn'}">${p > 0 ? '+' : ''}${p.toFixed(1)}%</span>`; };
const cell = (o, n, lim, key, fmt) => { const red = n > lim, warn = n > lim * 0.8; return `<td class="${red ? 'red' : warn ? 'yel' : ''}">${fmt(o)} → <b>${fmt(n)}</b> ${delta(o, n)}</td>`; };
let metricRows = '';
for (const seed of Object.keys(mNew.seeds)){
  const N = mNew.seeds[seed], O = mOld.seeds[seed]; if (!O) continue;
  for (const v of Object.keys(N.views)){
    const n = N.views[v], o = O.views[v]; if (!o) continue;
    metricRows += `<tr><td>${seed}</td><td>${v}</td>${cell(o.calls, n.calls, n.limit.calls, 'c', String)}${cell(o.tri, n.tri, n.limit.tri, 't', num)}${cell(o.plants, n.plants, 1e12, 'p', String)}</tr>`;
  }
}
const genRows = Object.keys(mNew.seeds).map(s => { const n = mNew.seeds[s].gen, o = (mOld.seeds[s] || {}).gen || {}; return `<tr><td>${s}</td><td>${o.coarseMs ?? '-'} → <b>${n.coarseMs}</b> 毫秒</td><td>${o.readyMs ?? '-'} → <b>${n.readyMs}</b> 毫秒</td></tr>`; }).join('');
const card = r => r.noBase ? `<section><h3>${r.f.replace('.jpg', '')} <span class="pct yel">新增，還沒有基準</span></h3><div class=three><figure><img loading=lazy src="${rel(path.join(latest, r.f))}"><figcaption>這次</figcaption></figure></div></section>` : r.miss || r.size ? `<section><h3>${r.f}</h3><p class=red>${r.miss ? '這次沒有拍到這張' : '圖片大小不同，無法比對'}</p></section>` :
  `<section><h3>${r.f.replace('.jpg', '')} <span class="pct ${r.pct > 5 ? 'red' : r.pct > 0.1 ? 'yel' : 'ok'}">差異 ${r.pct.toFixed(2)}%</span></h3>
   <div class=three><figure><img loading=lazy src="${rel(path.join(BASE, r.f))}"><figcaption>改造前（基準）</figcaption></figure><figure><img loading=lazy src="${rel(path.join(latest, r.f))}"><figcaption>改造後（這次）</figcaption></figure><figure><img loading=lazy src="${rel(path.join(diffDir, r.f))}"><figcaption>差異（紅色＝不同）</figcaption></figure></div></section>`;
const html = `<!doctype html><meta charset=utf-8><title>景觀比對報告</title><style>
body{font:15px/1.5 system-ui,"Noto Sans TC",sans-serif;margin:20px;background:#f4f4f0;color:#222}h1{margin:0 0 4px}table{border-collapse:collapse;background:#fff;margin:8px 0 24px}td,th{border:1px solid #ccc;padding:5px 10px;text-align:left}
.three{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}img{width:100%;display:block;border:1px solid #bbb}figcaption{font-size:13px;color:#555;text-align:center}section{margin:0 0 24px;background:#fff;padding:10px;border-radius:8px}
.red{color:#C64A36;font-weight:700}.yel{color:#a67c10}.ok{color:#2a7a4b}.up{color:#C64A36}.dn{color:#2a7a4b}.pct{font-size:14px;margin-left:10px}td.red{background:#fbe9e5}td.yel{background:#fbf3dc}</style>
<h1>景觀比對報告</h1><p>改造前＝baseline（${mOld.time.slice(0, 16).replace('T', ' ')}）；改造後＝${path.basename(latest)}。最大差異 <b>${worst.toFixed(2)}%</b>。紅字＝超過預算（只警告，不擋）；黃字＝超過預算 80%。</p>
<h2>數字前後對照（高畫質、含影子重畫）</h2><table><tr><th>種子</th><th>鏡頭</th><th>繪製次數（上限 ${Object.values(mNew.seeds)[0] ? Object.values(Object.values(mNew.seeds)[0].views)[0].limit.calls : ''}）</th><th>三角形（上限 ${Object.values(mNew.seeds)[0] ? num(Object.values(Object.values(mNew.seeds)[0].views)[0].limit.tri) : ''}）</th><th>植物實例</th></tr>${metricRows}</table>
<h2>顏色統計（綠色像素＝植物與草地；色相越小越黃，鮮豔度＝飽和度，偏黃偏灰分數越高越像真實森林）</h2><table><tr><th>鏡頭</th><th>綠色色相</th><th>綠色鮮豔度</th><th>綠色亮度</th><th>偏黃偏灰分數</th></tr>${csRows}</table>
<h2>生成耗時</h2><table><tr><th>種子</th><th>粗略全島圖</th><th>開機到看見島</th></tr>${genRows}</table>
<h2>每張圖</h2>${rows.map(card).join('')}`;
fs.writeFileSync(path.join(latest, 'report.html'), html);
console.log(`報告：${path.join(latest, 'report.html')}\n最大差異 ${worst.toFixed(2)}%；${rows.filter(r => r.pct > 0.1).length} 張超過 0.1%`);
