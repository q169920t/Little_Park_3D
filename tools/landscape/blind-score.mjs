// npm run blind:score -- 結果文字 [結果文字…]   或   --file 檔案（一行一份結果）
// 結果文字長得像 PKB1-3rl7ll…（每題 3 個字：圖組編號、新版在左／右、受測者選左／右）。輸出新版勝率（總和與每個鏡頭）。
import fs from 'fs';
import path from 'path';
import { HERE, arg } from './lib.mjs';
const keyFile = arg('--key', path.join(HERE, 'output', 'blind', 'blind-key.json'));
if (!fs.existsSync(keyFile)) { console.error('找不到 blind-key.json（先 npm run blind）：' + keyFile); process.exit(1); }
const key = JSON.parse(fs.readFileSync(keyFile, 'utf8')), pairs = key.pairs;
const f = arg('--file'), skip = new Set(['--key', '--file']);
const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !skip.has(all[i - 1]));
const codes = [...args, ...(f ? fs.readFileSync(f, 'utf8').split(/\r?\n/) : [])].flatMap(s => s.match(/PKB1-[0-9a-z]+/g) || []);
if (!codes.length) { console.error('沒有收到結果文字。用法：npm run blind:score -- PKB1-…'); process.exit(1); }
let win = 0, tot = 0, bad = 0; const per = {}, people = [];
for (const c of new Set(codes)){
  const body = c.slice(5); if (body.length % 3) { bad++; continue; }
  let w = 0, n = 0;
  for (let i = 0; i < body.length; i += 3){
    const p = pairs[parseInt(body[i], 36)], nl = body[i + 1] === 'l', pickLeft = body[i + 2] === 'l'; if (!p || !'lr'.includes(body[i + 1]) || !'lr'.includes(body[i + 2])) { bad++; continue; }
    const newWins = nl === pickLeft; n++; if (newWins) w++;
    const k = p.cam; (per[k] ??= { w: 0, n: 0 }); per[k].n++; if (newWins) per[k].w++;
  }
  win += w; tot += n; people.push(n ? w / n : 0);
}
const pct = (a, b) => b ? (a / b * 100).toFixed(0) + '%' : '-';
console.log(`受測者 ${people.length} 人、共 ${tot} 題；舊版＝${key.old}，新版＝${key.new}${bad ? `（有 ${bad} 份／題格式不對，已略過）` : ''}`);
console.log(`新版勝率：${pct(win, tot)}（目標 ≥ 70%）  ${tot && win / tot >= 0.7 ? '✓ 達標' : '✗ 未達標'}`);
const med = people.sort((a, b) => a - b)[Math.floor(people.length / 2)]; console.log(`每個人的新版勝率中位數：${(med * 100).toFixed(0)}%`);
console.log('各鏡頭新版勝率：'); for (const [k, v] of Object.entries(per).sort()) console.log(`  ${k.padEnd(12)} ${pct(v.w, v.n)}（${v.w}/${v.n}）`);
