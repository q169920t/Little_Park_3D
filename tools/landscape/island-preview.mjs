// node tools/landscape/island-preview.mjs /path/to/LittlePark_Island.html
// 以遊戲原有固定鏡頭、無登入模式製作單一離線檔。僅影響輸出副本。
import { ROOT, RESOLVE, readJson } from './lib.mjs';
import fs from 'node:fs';
import path from 'node:path';
const read = f => fs.readFileSync(path.join(ROOT, f),'utf8');
const maps = {};
for (const k of ['print','smear','scrape','clod']) {
  maps[k] = 'data:image/webp;base64,' + fs.readFileSync(path.join(ROOT,'assets/clay/clay_'+k+'.webp')).toString('base64');
}
const init = `<script>
window.PK_CFG={env:"offline"};
window.previewMaps=${JSON.stringify(maps)};
window.previewState=new URLSearchParams(location.hash.slice(1));
window.previewStorage={getItem(){return null},setItem(){},removeItem(){}};
window.previewPaused=true;
</script>`;
function patch(s, from, to){
  if (!s.includes(from)) throw Error('找不到 '+from);
  return s.replace(from,()=>to);
}
function include(_, n){
  let s=read(n+'.html');
  if(n==='Head')return patch(s,'</head>',init+'</head>');
  if(n==='Clay'){
    s=patch(s,"'assets/clay/clay_' + n + '.webp' + av","previewMaps[n]");
    s=patch(s,"new URLSearchParams(location.search).get('art')","previewState.get('art')==='old'?'old':'clay'");
  }
  if(n==='Game'){
    s=patch(s,'const QP = new URLSearchParams(location.search);', "const QP = new URLSearchParams('seed=20261107&capture=1');");
    s=patch(s,"gfx: 'hi', fps: true","gfx: previewState.get('q')==='eco'?'eco':'hi', fps: false");
    s=patch(s,'const dt = Q_CAPTURE ?', 'const dt = window.previewPaused ?');
    s=patch(s,'if (tap && !Q_LOOK','if (!window.previewPaused && tap && !Q_LOOK');
    s=patch(s,s.slice(s.indexOf('const gs = '),s.indexOf('const errCode = ')), 'const gs = () => Promise.resolve(null);');
    s=patch(s,'</body>','');
  }
  return s.replaceAll('localStorage','previewStorage');
}
const panel=read('tools/landscape/island-panel.html')
  .replace('/*CAMERAS*/',()=>JSON.stringify(readJson('cameras.json')))
  .replace('/*RESOLVE*/',()=>RESOLVE.toString());
const html=read('Index.html').replace(/<\?!= include_\('(\w+)'\) \?>/g, include);
fs.writeFileSync(process.argv[2]||'LittlePark_Island.html',html.replace('</html>',()=>panel+'</body></html>'));
