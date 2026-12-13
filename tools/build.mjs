// 小園長：把遊戲打包成 GitHub Pages 用的單一 index.html
// 做的事和 Apps Script 的 doGet + include_ 一樣：照 Index.html 的順序把各個 .html 接起來，
// 再寫入「這份網頁要連哪個後端」。原始檔一個字都不改。
//
// 用法：node tools/build.mjs --src <程式所在資料夾> --out <輸出資料夾> --api <後端 /exec 網址> --env test|prod [--ref 版本說明]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const args = {};
for (let i = 2; i < process.argv.length; i += 2) args[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const src = args.src || '.', out = args.out, api = args.api || '', env = args.env || 'test', ref = args.ref || '';
if (!out) throw new Error('缺少 --out');
if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(api)) throw new Error('後端網址格式不對：' + api);

const read = name => fs.readFileSync(path.join(src, name), 'utf8');
let html = read('Index.html').replace(/<\?!=\s*include_\('([\w]+)'\)\s*\?>/g, (_, name) => read(name + '.html'));
if (html.includes('<?')) throw new Error('Index.html 還有沒處理到的 <? ?> 標記');

// 和 doGet 加的設定一致：手機不可縮放、加到主畫面時全螢幕
html = html.replace(
  /<meta name="viewport"[^>]*>/,
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no">\n' +
  '<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">'
);
// 貼圖包（assets/，黏土質感）：有就一起放進輸出（正式版用的舊標籤沒有就略過）；內容雜湊寫進 PK_CFG.av，網址加 ?v= 避免手機抓到舊檔
let av = '';
const assetsDir = path.join(src, 'assets');
if (fs.existsSync(assetsDir)){
  const hash = crypto.createHash('sha1');
  const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name < b.name ? -1 : 1)){ const f = path.join(d, e.name); if (e.isDirectory()) walk(f); else hash.update(e.name).update(fs.readFileSync(f)); } };
  walk(assetsDir); av = hash.digest('hex').slice(0, 10);
}
const cfg = `<script>window.PK_CFG=${JSON.stringify({ api, env, ref, av })};</script>`;
if (!/<meta charset="utf-8">/.test(html)) throw new Error('找不到 <meta charset>');
html = html.replace(/<meta charset="utf-8">/, m => m + '\n' + cfg);
if (env === 'test') html = html.replace(/<title>([^<]*)<\/title>/, '<title>$1（測試）</title>');

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'index.html'), html);
if (av) fs.cpSync(assetsDir, path.join(out, 'assets'), { recursive: true });
console.log(`已輸出 ${path.join(out, 'index.html')}（${env}，${(html.length / 1024).toFixed(0)} KB，後端 ${api}）`);
