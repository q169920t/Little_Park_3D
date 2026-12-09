import fs from 'fs'; import path from 'path'; import http from 'http'; import { createRequire } from 'module';
const require = createRequire('/opt/node-tools/node_modules/'); const { chromium } = require('playwright');
// 恐龍近拍：頭（斜前、側、正前）、前後腳踝、全身，三角龍和腕龍各 7 張。
// 用法：node tools/dinocloseup.mjs [專案資料夾，預設 .] [輸出資料夾，預設 _closeup]
const DIR = process.argv[2] || ".", OUT = process.argv[3] || "_closeup"; fs.mkdirSync(OUT, { recursive: true });
const page = () => { let h = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8').replace(/<\?!= include_\('(\w+)'\) \?>/g, (_, n) => fs.readFileSync(path.join(DIR, n + '.html'), 'utf8'));
  return `<script>window.google={script:{run:(function make(o){const r={withSuccessHandler(f){return make({...o,ok:f})},withFailureHandler(f){return make({...o,err:f})}};return new Proxy(r,{get:(t,k)=>k in t?t[k]:(...a)=>{setTimeout(()=>o.ok&&o.ok(k==='apiIsDev'?true:k==='apiPlayers'?[]:null),5)}});})({})}};</script>` + h; };
const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(page()); });
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
const pg = await (await browser.newContext({ viewport: { width: 414, height: 896 } })).newPage();
pg.on('pageerror', e => console.error('ERR', e.message));
await pg.goto(`http://127.0.0.1:${server.address().port}/`);
await pg.waitForFunction(() => window.__park && window.__park.DN, null, { timeout: 180000 });
const shots = await pg.evaluate(() => {
  const PK = window.PK, P = window.__park, D = PK.dinos.build(P.W, P.PL, {});
  while (!D.ready) D.update(P.camera, 0, 0, 50);
  D.cam.set(1e6, 0, 1e6);
  const dt = 1/30; D.dinos.forEach(x => { x.hidden = false; x.snapFeet(); x.g.visible = true; x.setLod(0); });
  for (let s = 0; s < 150; s++){ const t = s*dt; D.dinos.forEach(x => { x.behave(dt, t); x.stepFeet(dt); x.pose(t); }); }
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0xcfdcdc);
  sc.add(new THREE.HemisphereLight(0xd6e8ff, 0x5a4e34, 1.1)); const sun = new THREE.DirectionalLight(0xfff0d4, 2.4); sun.position.set(30, 50, 20); sc.add(sun);
  sc.add(D.group);
  const tri = D.dinos.find(d => d.sp.key === 'tri'), bra = D.dinos.find(d => d.sp.key === 'bra');
  [tri, bra].forEach(d => { const gr = new THREE.Mesh(new THREE.PlaneGeometry(200, 200, 60, 60).rotateX(-Math.PI/2), new THREE.MeshStandardMaterial({ color: 0x7d7a52, roughness: 1 })); const gp = gr.geometry.attributes.position; for (let i = 0; i < gp.count; i++) gp.setY(i, D.H(gp.getX(i)+d.x, gp.getZ(i)+d.z) - 0.02); gr.position.set(d.x, 0, d.z); gr.geometry.computeVertexNormals(); sc.add(gr); });
  const cv = document.createElement('canvas'); cv.width = 800; cv.height = 600;
  const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true }); R.toneMapping = THREE.ACESFilmicToneMapping;
  const cam = new THREE.PerspectiveCamera(35, 800/600, 0.05, 500);
  const out = {};
  const wp = new THREE.Vector3();
  function shot(name, d, target, ang, dist, up){
    const f = d.yaw + ang; cam.position.set(target.x + Math.sin(f)*dist, target.y + up, target.z + Math.cos(f)*dist); cam.lookAt(target); R.render(sc, cam); out[name] = cv.toDataURL('image/jpeg', 0.9);
  }
  for (const [nm, d] of [['tri', tri], ['bra', bra]]){
    d.g.updateMatrixWorld(true);
    d.rig.head.getWorldPosition(wp); const hd = wp.clone();
    const sc2 = d.sp.key === 'tri' ? 1 : 2.2;
    shot(nm+'_head_front34', d, hd, 0.6, 3.2*sc2, 0.3*sc2);
    shot(nm+'_head_side', d, hd, 1.57, 3.5*sc2, 0.1);
    shot(nm+'_head_front', d, hd, 0.0, 3.5*sc2, 0.2*sc2);
    const lg = d.rig.legs[2]; lg.ft.getWorldPosition(wp); const ank = wp.clone();
    shot(nm+'_frontfoot_side', d, ank, 1.57, 2.2*sc2, 0.3);
    shot(nm+'_frontfoot_34', d, ank, 0.7, 2.2*sc2, 0.5);
    const lh = d.rig.legs[0]; lh.ft.getWorldPosition(wp); shot(nm+'_hindfoot_side', d, wp.clone(), 1.57, 2.2*sc2, 0.3);
    d.rig.root.getWorldPosition(wp); shot(nm+'_whole', d, wp.clone(), 1.2, d.sp.key==='tri'?11:30, 1);
  }
  return out;
});
for (const [k, v] of Object.entries(shots)) fs.writeFileSync(path.join(OUT, k + '.jpg'), Buffer.from(v.split(',')[1], 'base64'));
await browser.close(); server.close(); console.log(Object.keys(shots).join(' '));
