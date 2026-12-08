// npm run blind：產生單一檔案 blind.html（圖片內嵌、不連網路、不收集個人資料）給受測者用手機打開。
//   每位受測者隨機抽 15 組圖（同一座島、同一個鏡頭，「舊版」與「新版」左右位置隨機），點「哪一張比較自然」，
//   最後畫面給一串結果文字，複製後用 LINE 傳回來；用 npm run blind:score -- 結果文字… 統計新版勝率。
// 參數：--old git提交編號（舊版基準，預設 5f22922＝第 0～2 步完成後重拍的 30 張）；--new 資料夾（新版截圖，預設 tools/landscape/output 最新一次）；--out 輸出資料夾
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { HERE, ROOT, arg, need } from './lib.mjs';
const jpeg = need('jpeg-js');
const OLD = arg('--old', '5f22922');
const OUT_ROOT = path.join(HERE, 'output');
const NEW = arg('--new') ? path.resolve(arg('--new')) : fs.readdirSync(OUT_ROOT).filter(d => fs.existsSync(path.join(OUT_ROOT, d, 'metrics.json'))).sort().map(d => path.join(OUT_ROOT, d)).pop();
const OUT = arg('--out') ? path.resolve(arg('--out')) : path.join(OUT_ROOT, 'blind');
if (!NEW) { console.error('找不到新版截圖。先執行 npm run shots'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
// 縮到 800 寬（雙線性），手機載入快；整份 HTML 約 2 MB
function shrink(buf, W = 800){
  const im = jpeg.decode(buf, { useTArray: true }), H = Math.round(im.height * W / im.width), d = Buffer.alloc(W * H * 4), sx = im.width / W, sy = im.height / H;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++){
    const fx = Math.min(im.width - 1.001, (x + 0.5) * sx - 0.5), fy = Math.min(im.height - 1.001, (y + 0.5) * sy - 0.5), x0 = Math.max(0, Math.floor(fx)), y0 = Math.max(0, Math.floor(fy)), tx = fx - x0, ty = fy - y0;
    for (let c = 0; c < 4; c++){ const g = (xx, yy) => im.data[(yy * im.width + xx) * 4 + c]; d[(y * W + x) * 4 + c] = (g(x0, y0) * (1 - tx) + g(x0 + 1, y0) * tx) * (1 - ty) + (g(x0, y0 + 1) * (1 - tx) + g(x0 + 1, y0 + 1) * tx) * ty; }
  }
  return 'data:image/jpeg;base64,' + jpeg.encode({ data: d, width: W, height: H }, 78).data.toString('base64');
}
const names = fs.readdirSync(NEW).filter(f => /^\d+-[^@]*\.jpg$/.test(f)).sort();
const pairs = [];
for (const f of names){
  let oldBuf; try { oldBuf = execFileSync('git', ['show', `${OLD}:tools/landscape/baseline/${f}`], { cwd: ROOT, maxBuffer: 1 << 26 }); } catch (e) { continue; }
  const [seed, ...rest] = f.replace('.jpg', '').split('-'); pairs.push({ id: pairs.length, seed, cam: rest.join('-'), old: shrink(oldBuf), nw: shrink(fs.readFileSync(path.join(NEW, f))) });
}
if (pairs.length < 15) { console.error(`只湊到 ${pairs.length} 組圖（需要至少 15 組）。確認 --new 資料夾有 10:00 的 30 張，且 --old 提交裡有同名基準。`); process.exit(1); }
fs.writeFileSync(path.join(OUT, 'blind-key.json'), JSON.stringify({ old: OLD, new: path.basename(NEW), pairs: pairs.map(p => ({ id: p.id, seed: p.seed, cam: p.cam })) }, null, 1));
const html = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>小園長 看圖投票</title>
<style>body{margin:0;font:16px/1.5 system-ui,"Noto Sans TC",sans-serif;background:#183C2D;color:#E3E1D4}main{max-width:720px;margin:0 auto;padding:14px}h1{font-size:20px;margin:6px 0}
.pic{display:block;width:100%;border-radius:10px;margin:8px 0 2px;border:3px solid transparent}.pic.on{border-color:#D5A33D}.lab{font-weight:700;margin:4px 0}
button{font:inherit;padding:12px 18px;border-radius:10px;border:0;background:#D5A33D;color:#183C2D;font-weight:700;margin:8px 8px 8px 0}button.g{background:#536B79;color:#E3E1D4}
textarea{width:100%;height:110px;font:14px monospace;border-radius:8px;border:0;padding:8px;box-sizing:border-box}.bar{height:8px;background:#0e2a1e;border-radius:4px;overflow:hidden}.bar i{display:block;height:100%;background:#D5A33D}</style></head><body><main>
<div id="app"></div></main>
<script>
const PAIRS = ${JSON.stringify(pairs.map(p => ({ id: p.id, old: p.old, nw: p.nw })))};
const N = 15, order = PAIRS.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, N), rec = [];
let q = 0, sel = '';
const app = document.getElementById('app'), b36 = n => n.toString(36);
function show(){
  if (q >= N) return done();
  const p = PAIRS[order[q]], newLeft = Math.random() < 0.5, L = newLeft ? p.nw : p.old, R = newLeft ? p.old : p.nw; sel = '';
  app.innerHTML = '<h1>第 ' + (q + 1) + ' / ' + N + ' 題：哪一張的樹林和地面比較自然、像真的？</h1><div class="bar"><i style="width:' + (q / N * 100) + '%"></i></div>' +
    '<div class="lab">A</div><img class="pic" id="a" src="' + L + '"><div class="lab">B</div><img class="pic" id="b" src="' + R + '">' +
    '<div><button id="ok" disabled>下一題</button></div>';
  const ok = document.getElementById('ok');
  const pick = s => { sel = s; document.getElementById('a').className = 'pic' + (s === 'l' ? ' on' : ''); document.getElementById('b').className = 'pic' + (s === 'r' ? ' on' : ''); ok.disabled = false; };
  document.getElementById('a').onclick = () => pick('l'); document.getElementById('b').onclick = () => pick('r');
  ok.onclick = () => { rec.push(b36(p.id).padStart(1, '0') + (newLeft ? 'l' : 'r') + sel); q++; show(); };
}
function done(){
  const code = 'PKB1-' + rec.join('');
  app.innerHTML = '<h1>謝謝你！</h1><p>請把下面這串文字整段複製，用 LINE 傳給邀請你的人。（裡面只有你點的選擇，沒有任何個人資料。）</p><textarea id="t" readonly>' + code + '</textarea><div><button id="c">複製</button></div>';
  document.getElementById('c').onclick = () => { const t = document.getElementById('t'); t.select(); try { navigator.clipboard.writeText(code); } catch (e) { document.execCommand('copy'); } document.getElementById('c').textContent = '已複製'; };
}
show();
</script></body></html>`;
fs.writeFileSync(path.join(OUT, 'blind.html'), html);
console.log(`已輸出 ${path.join(OUT, 'blind.html')}（${(html.length / 1e6).toFixed(1)} MB，${pairs.length} 組圖，每人抽 15 組）\n舊版＝提交 ${OLD}；新版＝${NEW}\n把 blind.html 傳給受測者（手機直接打開）。blind-key.json 留著，統計勝率要用。`);
