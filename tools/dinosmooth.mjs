// 小園長：恐龍動作「順不順」量測。不上傳 Apps Script（.mjs）。
// 用法：node tools/dinosmooth.mjs [--dir 專案資料夾] [--sec 模擬秒數，預設 240] [--json 輸出檔] [--strip 截圖資料夾]
//   做法和 tools/dinoaudit.mjs 一樣：在網頁裡另外蓋一組恐龍，用手機的時間步長（1/30 秒）跑行為、腳步、骨架，每一格記錄：
//   1 身體（骨盆）位置的加速度：突然被拉一下、抖一下就會很大
//   2 身體轉向的角加速度：轉彎突然開始、突然停
//   3 腿每一節骨頭每格轉了幾度：膝蓋、手肘、腳掌突然「啪」一下就會很大
//   4 身體高度每格變化：突然蹲低或彈起
//   「跳動」＝任一節腿骨「轉動速度」一格內突然變化超過 6 度／格（順順地加速、減速不算），或一格轉超過 25 度，
//   或身體水平加速度超過 6 m/s²（被猛拉一下；平順的左右擺不算）、高度一格變化超過 4 公分。
//   --strip：跟著第 1 隻三角龍，每 0.2 秒截一張，拼成連續動作圖。
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { mapQuery } from './landscape/lib.mjs';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

function inPage(SEC){
  const PK = window.PK, P = window.__park, D = PK.dinos.build(P.W, P.PL, {});
  while (!D.ready) D.update(P.camera, 0, 0, 50);
  D.cam.set(1e6, 0, 1e6);
  const dt = 1 / 30, WARM = 5, V = THREE.Vector3, Q = THREE.Quaternion;
  const pct = (a, p) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
  const ds = D.dinos; ds.forEach(d => { d.hidden = false; d.snapFeet(); });
  const st = ds.map(d => ({ p: [], yaw: [], q: d.rig.legs.map(() => [null, null, null]), w: [], jerk: [], joint: [], acc: [], accV: [], yawAcc: [], dy: [], push: [], pops: 0, popWhy: {}, frames: 0, byState: {} }));
  const wp = new V(), qq = new Q(), gq = new Q();
  for (let step = 0, N = Math.round(SEC / dt); step < N; step++){
    const t = step * dt;
    ds.forEach((d, k) => {
      const prevX = d.x, prevZ = d.z;
      d.behave(dt, t); d.stepFeet(dt); d.pose(t); d.g.updateMatrixWorld(true);
      if (t < WARM) return;
      const S = st[k]; S.frames++;
      d.rig.root.getWorldPosition(wp); S.p.push(wp.clone()); S.yaw.push(d.yaw);
      let pop = false, why = '';
      const n = S.p.length;
      if (n >= 3){
        const a = S.p[n-1].clone().addScaledVector(S.p[n-2], -2).add(S.p[n-3]).multiplyScalar(1 / (dt*dt));
        S.acc.push(Math.hypot(a.x, a.z)); S.accV.push(Math.abs(a.y));
        const y0 = S.yaw[n-3], y1 = S.yaw[n-2], y2 = S.yaw[n-1], w = (y) => { while (y > Math.PI) y -= 2*Math.PI; while (y < -Math.PI) y += 2*Math.PI; return y; };
        S.yawAcc.push(Math.abs(w(y2 - y1) - w(y1 - y0)) / (dt*dt) * 180/Math.PI);
      }
      if (n >= 2){
        const dy = Math.abs(S.p[n-1].y - S.p[n-2].y); S.dy.push(dy * 100);
        // 身體一格被推離「照速度該走到的位置」多少（側移、重心擺動、被同伴推）
        const ex = (S.p[n-1].x - S.p[n-2].x) - (d.x - prevX), ez = (S.p[n-1].z - S.p[n-2].z) - (d.z - prevZ), e = Math.hypot(ex, ez) * 100;
        S.push.push(e); if (S.acc.length && S.acc[S.acc.length-1] > 6){ pop = true; why = 'body'; }
        if (dy * 100 > 4){ pop = true; why = why || 'height'; }
      }
      gq.copy(d.g.quaternion).invert();
      d.rig.legs.forEach((lg, i) => [lg.up, lg.lo, lg.ft].forEach((b, j) => {
        b.getWorldQuaternion(qq); qq.premultiply(gq);
        const prev = S.q[i][j];
        if (prev){ const ang = 2 * Math.acos(Math.min(1, Math.abs(prev.dot(qq)))) * 180/Math.PI; S.joint.push(ang); const pw = S.w[i*3+j], jk = pw === undefined ? 0 : Math.abs(ang - pw); S.w[i*3+j] = ang; S.jerk.push(jk); if (jk > 6 || ang > 25){ pop = true; why = why || ['up', 'lo', 'ft'][j]; const F = d.feet[i]; (S.bad = S.bad || []).length < 400 && S.bad.push({ leg: i, j, ang: +ang.toFixed(1), sw: F.sw, u: +(F.u || 0).toFixed(2), lr: +(lg.lr || 0).toFixed(3), v: +d.speed.toFixed(2), w: +(d.w || 0).toFixed(2), st: d.state }); } }
        S.q[i][j] = qq.clone();
      }));
      const bs = S.byState[d.state] = S.byState[d.state] || { f: 0, pops: 0 }; bs.f++;
      if (pop){ S.pops++; bs.pops++; S.popWhy[why] = (S.popWhy[why] || 0) + 1; }
    });
  }
  const out = ds.map((d, k) => { const S = st[k]; return { name: d.name, frames: S.frames,
    popsPerMin: +(S.pops / (S.frames * dt / 60)).toFixed(1), popWhy: S.popWhy,
    byState: Object.fromEntries(Object.entries(S.byState).map(([s, v]) => [s, { sec: +(v.f*dt).toFixed(0), popsPerMin: +(v.pops / (v.f*dt/60)).toFixed(1) }])),
    accH: { p95: +pct(S.acc, .95).toFixed(2), p99: +pct(S.acc, .99).toFixed(2), max: +Math.max(...S.acc).toFixed(1) },
    accV: { p95: +pct(S.accV, .95).toFixed(2), p99: +pct(S.accV, .99).toFixed(2), max: +Math.max(...S.accV).toFixed(1) },
    yawAccDeg: { p99: +pct(S.yawAcc, .99).toFixed(0), max: +Math.max(...S.yawAcc).toFixed(0) },
    jointJerk: { p99: +pct(S.jerk, .99).toFixed(2), max: +Math.max(...S.jerk).toFixed(1) },
    jointDegPerFrame: { p95: +pct(S.joint, .95).toFixed(2), p99: +pct(S.joint, .99).toFixed(2), max: +Math.max(...S.joint).toFixed(1) },
    pushCm: { p99: +pct(S.push, .99).toFixed(2), max: +Math.max(...S.push).toFixed(1) },
    bad: S.bad, dyCm: { p99: +pct(S.dy, .99).toFixed(2), max: +Math.max(...S.dy).toFixed(1) } }; });
  D.dispose();
  return out;
}

// 連續動作圖：只畫恐龍＋一片平地，跟著第 1 隻三角龍
function stripPage(opt){
  const PK = window.PK, P = window.__park, D = PK.dinos.build(P.W, P.PL, {});
  while (!D.ready) D.update(P.camera, 0, 0, 50);
  D.cam.set(1e6, 0, 1e6);
  const dt = 1 / 30, d = D.dinos[opt.who || 0];
  D.dinos.forEach(x => { x.hidden = false; x.snapFeet(); x.g.visible = true; x.setLod(0); });
  const sc = new THREE.Scene(); sc.background = new THREE.Color(0xcfdcdc);
  sc.add(new THREE.HemisphereLight(0xd6e8ff, 0x5a4e34, 1.1)); const sun = new THREE.DirectionalLight(0xfff0d4, 2.4); sun.position.set(30, 50, 20); sc.add(sun);
  const gy = D.H(d.x, d.z);
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(400, 400, 80, 80).rotateX(-Math.PI/2), new THREE.MeshStandardMaterial({ color: 0x6f8a45, roughness: 1, wireframe: false }));
  const gp = gr.geometry.attributes.position; for (let i = 0; i < gp.count; i++) gp.setY(i, D.H(gp.getX(i) + d.x, gp.getZ(i) + d.z) - 0.02); gr.position.set(d.x, 0, d.z); gr.geometry.computeVertexNormals(); sc.add(gr);
  sc.add(D.group);
  const cv = document.createElement('canvas'); cv.width = opt.w; cv.height = opt.h;
  const R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, preserveDrawingBuffer: true });
  R.toneMapping = THREE.ACESFilmicToneMapping;
  const cam = new THREE.PerspectiveCamera(40, opt.w / opt.h, 0.3, 500);
  const shots = [];
  for (let step = 0, N = Math.round(opt.sec / dt); step < N; step++){
    const t = step * dt;
    D.dinos.forEach(x => { x.behave(dt, t); x.stepFeet(dt); x.pose(t); });
    if (opt.force && t < 0.5) { d.walkTo(d.x + Math.sin(d.yaw) * 30, d.z + Math.cos(d.yaw) * 30); }
    if (t >= opt.from && step % opt.every === 0){
      const s = Math.sin(d.yaw + 1.57), c = Math.cos(d.yaw + 1.57);
      cam.position.set(d.x + s * opt.dist, D.H(d.x, d.z) + 2.2, d.z + c * opt.dist); cam.lookAt(d.x + Math.sin(d.yaw), D.H(d.x, d.z) + 1.4, d.z + Math.cos(d.yaw));
      R.render(sc, cam); shots.push({ img: cv.toDataURL('image/png'), st: d.state, v: +d.speed.toFixed(2) });
    }
  }
  return shots;
}

export async function runSmooth(pg, sec = 240){
  return await pg.evaluate(new Function('SEC', 'return (' + inPage.toString() + ')(SEC)'), sec);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  const require = createRequire('/opt/node-tools/node_modules/');
  const { chromium } = require('playwright');
  const DIR = path.resolve(arg('--dir', path.join(here, '..')));
  const page = () => {
    let h = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8').replace(/<\?!= include_\('(\w+)'\) \?>/g, (_, n) => fs.readFileSync(path.join(DIR, n + '.html'), 'utf8'));
    const stub = `<script>window.google={script:{run:(function make(o){const r={withSuccessHandler(f){return make({...o,ok:f})},withFailureHandler(f){return make({...o,err:f})}};return new Proxy(r,{get:(t,k)=>k in t?t[k]:(...a)=>{setTimeout(()=>o.ok&&o.ok(k==='apiIsDev'?true:k==='apiPlayers'?[]:null),5)}});})({})}};</script>`;
    return stub + h;
  };
  const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(page()); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const exe = fs.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {};
  const browser = await chromium.launch({ ...exe, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await (await browser.newContext({ viewport: { width: 414, height: 896 } })).newPage();
  pg.on('pageerror', e => console.error('頁面錯誤：', e.message));
  await pg.goto(`http://127.0.0.1:${server.address().port}/?seed=20261107${mapQuery()}`);
  await pg.waitForFunction(() => window.__park && window.__park.DN, null, { timeout: 180000 });
  if (arg('--probe')){ console.log(JSON.stringify(await pg.evaluate(fs.readFileSync(arg('--probe'), 'utf8')))); await browser.close(); server.close(); process.exit(0); }
  const r = await runSmooth(pg, +arg('--sec', 240));
  for (const o of r){
    console.log(`${o.name}：跳動 ${o.popsPerMin} 次／分鐘 ${JSON.stringify(o.popWhy)}；腿骨轉速突變 p99 ${o.jointJerk.p99}° 最大 ${o.jointJerk.max}°；腿骨每格轉動 p95 ${o.jointDegPerFrame.p95}° p99 ${o.jointDegPerFrame.p99}° 最大 ${o.jointDegPerFrame.max}°；身體水平加速度 p99 ${o.accH.p99} 最大 ${o.accH.max} m/s²；垂直 p99 ${o.accV.p99} 最大 ${o.accV.max}；被推 p99 ${o.pushCm.p99} 最大 ${o.pushCm.max} cm；轉向角加速度 p99 ${o.yawAccDeg.p99} 最大 ${o.yawAccDeg.max}°/s²`);
    console.log('   各狀態跳動（次／分）：' + Object.entries(o.byState).map(([s, v]) => `${s} ${v.popsPerMin}（${v.sec} 秒）`).join('、'));
  }
  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(r, null, 1));
  if (arg('--strip')){
    const dir = arg('--strip'); fs.mkdirSync(dir, { recursive: true });
    for (const [who, tag] of [[0, 'tri'], [3, 'bra']]){
      const shots = await pg.evaluate(new Function('o', 'return (' + stripPage.toString() + ')(o)'), { who, sec: +arg('--ssec', 14), from: +arg('--sfrom', 2), every: 3, w: 360, h: 240, dist: who ? 30 : 12, force: true });
      shots.forEach((s, i) => fs.writeFileSync(path.join(dir, `${tag}_${String(i).padStart(3, '0')}.png`), Buffer.from(s.img.split(',')[1], 'base64')));
      console.log(tag, '截圖', shots.length, '張', shots.map(s => s.st[0] + s.v).join(' '));
    }
  }
  await browser.close(); server.close();
}
