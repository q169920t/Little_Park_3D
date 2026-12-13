// 黏土色卡：把「舊畫面」與「黏土畫面」的地形地帶色票並排成一張圖，給使用者確認顏色。
// 用法：node tools/clay/colorcard.mjs [輸出檔.jpg]（預設 specs/20261213小園長_黏土色卡.jpg）
import fs from 'fs';
import path from 'path';
import { arg, startServer, launch } from '../landscape/lib.mjs';
const out = path.resolve(process.argv[2] || 'specs/20261213小園長_黏土色卡.jpg');
const NAME = { grass: '草地', grass2: '草地（暗）', grass3: '草地（亮）', floor: '林地地面', floor2: '林地（暗）', jungle: '叢林濃處', prairie: '蕨類平原', prairie2: '蕨類平原（亮）', scrub: '台地灌叢', scrub2: '台地（暗）',
  marsh: '濕地', marsh2: '濕地（暗）', marshMud: '濕地泥', bank: '河岸', sand: '沙灘', sand2: '沙灘（暗）', wet: '濕沙', sh0: '淺灘沙', sh1: '淺水', sh2: '海水', sh3: '深海', dirt: '泥土', lime: '石灰岩',
  rock: '岩塊', rock2: '岩塊（暗）', cliff: '岩壁', canyon: '峽谷壁', canyon2: '峽谷壁（暗）', volc: '活火山', volc2: '火山（亮）', ash: '火山灰', crater: '火山口', deadv: '死火山', deadv2: '死火山（亮）', bed: '河床', mud: '河泥', riverFar: '遠處的河' };
const { server, base } = await startServer(); const browser = await launch();
const get = async art => { const pg = await (await browser.newContext({ viewport: { width: 800, height: 600 } })).newPage();
  await pg.goto(`${base}?seed=12345&capture=1&art=${art}`); await pg.waitForFunction(() => window.__park && window.__park.W, null, { timeout: 180000 });
  const r = await pg.evaluate(() => { const o = {}; for (const k in window.__park.W.pal) o[k] = '#' + window.__park.W.pal[k].getHexString(THREE.SRGBColorSpace); return o; }); await pg.context().close(); return r; };
const A = await get('old'), B = await get('clay');
const rows = Object.keys(NAME).filter(k => A[k]).map(k => `<tr><td>${NAME[k]}</td><td><i style="background:${A[k]}"></i>${A[k]}</td><td><i style="background:${B[k]}"></i>${B[k]}</td></tr>`).join('');
const html = `<meta charset="utf-8"><style>body{font:15px sans-serif;background:#222;color:#eee;margin:16px}table{border-collapse:collapse}td{padding:3px 12px;border-bottom:1px solid #444}i{display:inline-block;width:120px;height:24px;vertical-align:middle;margin-right:8px;border-radius:3px}h2{margin:0 0 8px}</style>
<h2>小園長 地形色票：舊畫面 ｜ 黏土畫面（遊戲裡再乘飽和度 ${'×1.15'}，加暖光）</h2><table><tr><td></td><td>舊</td><td>黏土</td></tr>${rows}</table>`;
const pg = await (await browser.newContext({ viewport: { width: 560, height: 1500 } })).newPage(); await pg.setContent(html);
await pg.screenshot({ path: out, type: 'jpeg', quality: 92, fullPage: true });
await browser.close(); server.close(); console.log('已輸出', out);
