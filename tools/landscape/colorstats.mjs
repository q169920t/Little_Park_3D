// 顏色統計（5-1）：把一張圖裡「綠色的像素」（植物、草地）和「其他地面像素」分開，算色相、鮮豔度（飽和度）、亮度，
// 再給一個「偏黃偏灰分數」：色相越小（越黃）、鮮豔度越低，分數越高（0～100，真實森林白天約 55～75）。
// 天空（偏藍又亮）和水不算。
import fs from 'fs';
import path from 'path';
import { need } from './lib.mjs';
export function hsv(r, g, b){ r /= 255; g /= 255; b /= 255; const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m; let h = 0; if (d){ if (M === r) h = ((g - b) / d) % 6; else if (M === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; } return [h, M ? d / M : 0, M]; }
export function statsOf(file){
  const jpeg = need('jpeg-js'), im = jpeg.decode(fs.readFileSync(file), { useTArray: true }), D = im.data;
  let n = 0, gn = 0, gh = 0, gs = 0, gv = 0, on = 0, os = 0, ov = 0; const hist = new Array(8).fill(0);   // 綠色色相 45°～125° 分 8 格
  for (let i = 0; i < D.length; i += 4){
    const [h, s, v] = hsv(D[i], D[i + 1], D[i + 2]); n++;
    if (h >= 140 && h <= 255 && v > 0.45) continue;                 // 天空、海、青綠色的水
    if (h >= 45 && h <= 140 && s > 0.1){ gn++; gh += h; gs += s; gv += v; hist[Math.max(0, Math.min(7, Math.floor((h - 45) / 10)))]++; }
    else { on++; os += s; ov += v; }
  }
  const g = gn || 1, o = on || 1, hue = gh / g, sat = gs / g;
  const score = Math.max(0, Math.min(100, (125 - hue) / 60 * 55 + (0.6 - sat) / 0.4 * 45));
  return { greenShare: gn / n, hue, sat, val: gv / g, otherSat: os / o, otherVal: ov / o, score, hist: hist.map(x => x / g) };
}
// 一個資料夾：依鏡頭名稱（去掉種子前綴）彙總
export function folderStats(dir){
  const by = {};
  for (const f of fs.readdirSync(dir).filter(f => /\.(jpe?g)$/i.test(f)).sort()){
    const cam = f.replace(/^\d+-/, '').replace(/\.jpe?g$/i, ''), s = statsOf(path.join(dir, f)); (by[cam] ??= []).push(s);
  }
  const out = {}, avg = (a, k) => a.reduce((x, y) => x + y[k], 0) / a.length;
  for (const [c, a] of Object.entries(by)){ out[c] = { n: a.length }; for (const k of ['greenShare', 'hue', 'sat', 'val', 'otherSat', 'otherVal', 'score']) out[c][k] = avg(a, k); }
  const all = Object.values(by).flat(); out['全部'] = { n: all.length }; for (const k of ['hue', 'sat', 'val', 'otherSat', 'otherVal', 'score']) out['全部'][k] = avg(all, k);
  return out;
}
