// 小園長：恐龍四類數字檢查（1-A 規格第 5 節）。不上傳 Apps Script（.mjs）。
// 用法：node tools/dinoaudit.mjs [--dir 專案資料夾] [--json 輸出檔] [--sec 模擬秒數，預設 480]
//   也會被 tools/measure.mjs 用 --dino 呼叫（export 的 runAudit）。
//   做法：在網頁裡另外蓋一組恐龍（不放進畫面），用固定時間步長（1/30 秒）直接跑行為、腳步、骨架，量：
//   1 比例（模型實際長度 vs 比例表）  2 不滑腳（著地期間腳的位移、腳離目標）
//   3 足跡與站穩（腳距、前後腳印位置、步幅與速度的 Froude 關係、重心在不在著地腳圍成的範圍內）
//   4 遠看認得出（近／中／遠三級在三個角度的剪影重疊比例）
import { createRequire } from 'module';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };

// 在網頁裡跑的檢查（回傳可以直接轉成 JSON 的結果）
function inPage(SEC){
  const PK = window.PK, P = window.__park, D = PK.dinos.build(P.W, P.PL, {});
  while (!D.ready) D.update(P.camera, 0, 0, 50);
  D.cam.set(1e6, 0, 1e6);   // 鏡頭放很遠，恐龍不會特地轉頭看鏡頭
  const out = { sec: SEC, species: {} };
  const dt = 1 / 30, G = 9.81;
  // ---- 1 比例 ----
  for (const sp of [PK.dinos.TRI, PK.dinos.BRA]){
    const m = PK.dinos.modelProps(sp), rows = PK.dinos.PROP[sp.key].map(([k, nm, want, src, fl]) => ({ k, nm, want, got: +m[k].toFixed(3), diff: +((m[k] - want) / want * 100).toFixed(1), src, fl: fl || '' }));
    out.species[sp.key] = { name: sp.name, prop: rows, hipH: m.hipJ };
  }
  // ---- 2、3 模擬 ----
  const rec = {}; for (const sp of [PK.dinos.TRI, PK.dinos.BRA]) rec[sp.key] = { slip: [], err: [], errBy: {}, steps: [], fr: [], com: { in: 0, tot: 0 }, stand: { in: 0, tot: 0 }, frames: 0 };
  const touch = {};   // 各隻各腳上一次著地的資料
  D.onStep = (d, i, p) => {
    const k = d.id + ':' + i, fw = new THREE.Vector3(Math.sin(d.yaw), 0, Math.cos(d.yaw)), rt = new THREE.Vector3(Math.cos(d.yaw), 0, -Math.sin(d.yaw)), rel = new THREE.Vector3(p.x - d.x, 0, p.z - d.z);
    const cur = { x: p.x, z: p.z, t: d.simT, path: d.simPath, lx: rel.dot(rt), lz: rel.dot(fw) };
    const R = rec[d.sp.key], prev = touch[k]; touch[k] = cur;
    R.steps.push({ leg: i, lx: cur.lx, lz: cur.lz, moving: d.speed > 0.3 });
    if (prev && d.speed > 0.3 && cur.t - prev.t < 4 && d.walkSince !== undefined && prev.t > d.walkSince){
      const stride = Math.hypot(cur.x - prev.x, cur.z - prev.z), v = (cur.path - prev.path) / (cur.t - prev.t);
      if (i === 2 || i === 3) R.fr.push({ stride, v, leg: i });   // 後腳（腿 0、1 是髖、2、3 是肩；原型順序見 species）
    }
  };
  const hull = pts => { pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (pts.length < 3) return pts; const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]); const lo = [], up = [];
    for (const p of pts){ while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (let i = pts.length - 1; i >= 0; i--){ const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(pts[i]); }
    return lo.slice(0, -1).concat(up.slice(0, -1)); };
  const inside = (h, q) => { if (h.length < 3) return false; for (let i = 0; i < h.length; i++){ const a = h[i], b = h[(i + 1) % h.length]; if ((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]) < 0) return false; } return true; };
  const v3 = new THREE.Vector3(), vv = new THREE.Vector3(), qq = new THREE.Quaternion();
  const ds = D.dinos; ds.forEach(d => { d.simT = 0; d.simPath = 0; d.hidden = false; d.snapFeet(); d.stance = d.feet.map(() => null); });
  const stT = ds.map(() => ({}));
  for (let step = 0, N = Math.round(SEC / dt); step < N; step++){
    const t = step * dt;
    for (const d of ds){
      d.simT = t; d.behave(dt, t); d.stepFeet(dt); d.pose(t); d.g.updateMatrixWorld(true);
      d.simPath += d.speed * dt;
      if (d.speed > 0.3){ if (d.walkSince === undefined || d.wasStill) d.walkSince = t; d.wasStill = false; } else d.wasStill = true;
      const R = rec[d.sp.key]; R.frames++;
      const stanceFeet = [];
      d.rig.legs.forEach((lg, i) => {
        const f = d.feet[i]; lg.ft.getWorldPosition(v3); lg.ft.getWorldQuaternion(qq); v3.add(vv.set(0, -lg.L.fh, lg.L.fl).applyQuaternion(qq));   // 實際趾尖位置（腳踝＋腳掌向量）
        const tx = f.p.x, ty = f.p.y, tz = f.p.z;
        const ee = Math.hypot(v3.x - tx, v3.y - ty, v3.z - tz); R.err.push(ee); const eb = d.state + (f.sw ? '/擺' : '/站') + (d.lie > 0.05 ? '/趴' : ''); (R.errBy[eb] = R.errBy[eb] || []).push(ee); if (ee > 0.3 && (R.bad = R.bad || []).length < 14) R.bad.push({ t: +t.toFixed(2), id: d.id, st: d.state, v: +d.speed.toFixed(2), leg: i, sw: f.sw, u: +f.u.toFixed(2), e: +ee.toFixed(2), tg: [+(tx - d.x).toFixed(2), +(tz - d.z).toFixed(2)], nsw: d.feet.filter(q => q.sw).length });
        if (!f.sw){
          stanceFeet.push([f.p.x, f.p.z], [f.p.x - Math.sin(d.yaw) * 0.6 * lg.L.fl, f.p.z - Math.cos(d.yaw) * 0.6 * lg.L.fl]);   // 著地範圍＝每隻腳掌前 60%（趾尖往回 0.6 倍腳掌長；後面的腳跟、腳踝不算）
          let s = d.stance[i]; if (!s){ s = d.stance[i] = { x: v3.x, z: v3.z, max: 0, cls: d.lastCls || 'trans' }; }
          s.max = Math.max(s.max, Math.hypot(v3.x - s.x, v3.z - s.z));
        } else if (d.stance[i]){ R.slip.push(d.stance[i].max); if (d.stance[i].cls === 'steady'){ (R.slipS = R.slipS || []).push(d.stance[i].max); if (d.stance[i].max > 0.03){ const q = R.slipL = R.slipL || {}; q[i] = (q[i] || 0) + 1; } } d.stance[i] = null; }
      });
      // 重心：脊椎各節的位置，依該處身體粗細加權
      let mx = 0, mz = 0, mm = 0; const sp = d.sp;
      for (let i = 0; i < sp.J.length; i++){ const seg = i === 0 ? 1 : Math.hypot(sp.J[i][0] - sp.J[i - 1][0], sp.J[i][1] - sp.J[i - 1][1]), w = sp.prof[i][0] * sp.prof[i][1] * seg; d.rig.bones[i].getWorldPosition(v3); mx += v3.x * w; mz += v3.z * w; mm += w; }
      const ok = inside(hull(stanceFeet), [mx / mm, mz / mm]);
      // 分類：穩定步行（速度超過一半的走路速度，而且已經連走超過 1.25 個步幅）／起步過渡（剛開始走或變速）／吃草時慢慢挪
      if (d.speed > sp.walkV * 0.5){ if (d.schedT === undefined) d.schedT = d.cyc; } else d.schedT = undefined;
      const cls = d.speed <= 0.3 ? 'stand' : d.speed <= sp.walkV * 0.5 ? 'shuffle' : (d.cyc - d.schedT >= 1.25 ? 'steady' : 'trans');
      d.lastCls = cls; const cc = R.cls = R.cls || {}; const ce = cc[cls] = cc[cls] || [0, 0]; ce[0]++; if (ok) ce[1]++;
      if (cls === 'steady'){ R.steady = R.steady || [0, 0]; R.steady[0]++; if (ok) R.steady[1]++; const sn = R.sn = R.sn || {}, kq = stanceFeet.length / 2; sn[kq] = sn[kq] || [0, 0]; sn[kq][0]++; if (ok) sn[kq][1]++; }
      if (d.speed > 0.3){ R.com.tot++; if (ok) R.com.in++; if (stanceFeet.length === 6){ const li = d.feet.findIndex(q => q.sw), dd = R.dbg = R.dbg || {}, e = dd[li] = dd[li] || { n: 0, cx: 0, cz: 0, ok: 0 }, cwx = mx / mm - d.x, cwz = mz / mm - d.z; e.n++; e.cx += cwx * Math.cos(d.yaw) - cwz * Math.sin(d.yaw); e.cz += cwx * Math.sin(d.yaw) + cwz * Math.cos(d.yaw); if (ok) e.ok++; }
      const q = R.byN = R.byN || {}, kk = stanceFeet.length / 2; q[kk] = q[kk] || [0, 0]; q[kk][0]++; if (ok) q[kk][1]++; } else { R.stand.tot++; if (ok) R.stand.in++; }
    }
  }
  const pct = (a, q) => { if (!a.length) return 0; a = a.slice().sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(a.length * q))]; };
  for (const sp of [PK.dinos.TRI, PK.dinos.BRA]){
    const R = rec[sp.key], o = out.species[sp.key], hipH = o.hipH;
    const st = R.steps.filter(s => s.moving), front = st.filter(s => s.leg >= 2), hind = st.filter(s => s.leg < 2), avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    const fx = avg(front.map(s => Math.abs(s.lx))), hx = avg(hind.map(s => Math.abs(s.lx)));
    const fr = R.fr.filter(r => r.v > 0.2), mv = avg(fr.map(r => r.v)), ms = avg(fr.map(r => r.stride)), Fr = mv * mv / (G * hipH), pred = 2.3 * Math.pow(Fr, 0.3) * hipH;
    const shX = sp.legs.find(l => l.at === sp.shoulder).x;
    o.slipSteady = { p95: +pct(R.slipS || [], 0.95).toFixed(4), max: +(R.slipS || []).reduce((a, b) => Math.max(a, b), 0).toFixed(4), n: (R.slipS || []).length };
    o.slip = { p95: +pct(R.slip, 0.95).toFixed(4), max: +R.slip.reduce((a, b) => Math.max(a, b), 0).toFixed(4), n: R.slip.length };
    o.errBy = {}; for (const k in R.errBy) o.errBy[k] = { n: R.errBy[k].length, p95: +pct(R.errBy[k], 0.95).toFixed(3), max: +R.errBy[k].reduce((a, b) => Math.max(a, b), 0).toFixed(3) };
    o.slipL = R.slipL; o.bad = R.bad; o.byN = R.byN; o.sn = R.sn; o.dbg = R.dbg && Object.fromEntries(Object.entries(R.dbg).map(([k, e]) => [k, { n: e.n, cx: +(e.cx / e.n).toFixed(2), cz: +(e.cz / e.n).toFixed(2), ok: +(e.ok / e.n).toFixed(2) }]));
    o.err = { p95: +pct(R.err, 0.95).toFixed(4), max: +R.err.reduce((a, b) => Math.max(a, b), 0).toFixed(4) };
    o.foot = { frontX: +fx.toFixed(3), hindX: +hx.toFixed(3), shoulderX: shX, track: +(2 * hx / hipH).toFixed(3), frontUnderShoulder: +Math.abs(fx - shX).toFixed(3), hindInside: hx < fx };
    o.gait = { v: +mv.toFixed(2), stride: +ms.toFixed(2), Fr: +Fr.toFixed(3), pred: +pred.toFixed(2), ratio: +(ms / pred).toFixed(2), n: fr.length };
    o.cls = Object.fromEntries(Object.entries(R.cls).map(([k, v]) => [k, { n: v[0], in: +(v[1] / Math.max(1, v[0])).toFixed(3) }]));
    o.com = { steadyIn: +((R.steady ? R.steady[1] / R.steady[0] : 0)).toFixed(3), steadyN: R.steady ? R.steady[0] : 0, walkIn: +(R.com.in / Math.max(1, R.com.tot)).toFixed(3), walkFrames: R.com.tot, standIn: +(R.stand.in / Math.max(1, R.stand.tot)).toFixed(3) };
  }
  // ---- 4 剪影重疊 ----
  const SZ = 192, cv = document.createElement('canvas'); cv.width = cv.height = SZ; const cx = cv.getContext('2d', { willReadFrequently: true });
  const views = { 側面: [Math.PI / 2, 0], 三分之四: [Math.PI / 4, 0.35], 上面: [0, Math.PI / 2 - 0.001] };
  function mask(sp, lod, yaw, pit, box){
    const g = PK.dinos.geoms(sp)[lod], pos = g.attributes.position, idx = g.index, n = (idx ? idx.count : pos.count) / 3;
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pit), sp2 = Math.sin(pit);
    const prj = i => { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); const x1 = cy * x - sy * z, z1 = sy * x + cy * z; return [x1, cp * y - sp2 * z1]; };
    const pts = []; for (let i = 0; i < pos.count; i++) pts.push(prj(i));
    if (!box){ box = { x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9 }; pts.forEach(p => { box.x0 = Math.min(box.x0, p[0]); box.x1 = Math.max(box.x1, p[0]); box.y0 = Math.min(box.y0, p[1]); box.y1 = Math.max(box.y1, p[1]); }); const s = (SZ - 8) / Math.max(box.x1 - box.x0, box.y1 - box.y0); box.s = s; box.ox = (SZ - (box.x1 - box.x0) * s) / 2 - box.x0 * s; box.oy = (SZ + (box.y1 - box.y0) * s) / 2 + box.y0 * s; }
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, SZ, SZ); cx.fillStyle = '#000';
    for (let t = 0; t < n; t++){ const a = idx ? idx.getX(t * 3) : t * 3, b = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, c = idx ? idx.getX(t * 3 + 2) : t * 3 + 2; cx.beginPath();
      [a, b, c].forEach((q, k) => { const X = pts[q][0] * box.s + box.ox, Y = box.oy - pts[q][1] * box.s; k ? cx.lineTo(X, Y) : cx.moveTo(X, Y); }); cx.closePath(); cx.fill(); cx.strokeStyle = '#000'; cx.lineWidth = 0.6; cx.stroke(); }
    const d = cx.getImageData(0, 0, SZ, SZ).data, m = new Uint8Array(SZ * SZ); for (let i = 0; i < m.length; i++) m[i] = d[i * 4] < 128 ? 1 : 0;
    return { m, box };
  }
  const iou = (a, b) => { let i = 0, u = 0; for (let k = 0; k < a.length; k++){ const x = a[k], y = b[k]; if (x & y) i++; if (x | y) u++; } return u ? i / u : 1; };
  for (const sp of [PK.dinos.TRI, PK.dinos.BRA]){
    const o = out.species[sp.key]; o.sil = {}; o.tris = PK.dinos.geoms(sp).map(g => g.attributes.position.count / 3);
    let m01 = 1, m02 = 1;
    for (const [nm, [yaw, pit]] of Object.entries(views)){
      const a = mask(sp, 0, yaw, pit), b = mask(sp, 1, yaw, pit, a.box), c = mask(sp, 2, yaw, pit, a.box);
      const v1 = iou(a.m, b.m), v2 = iou(a.m, c.m); o.sil[nm] = { 近中: +v1.toFixed(3), 近遠: +v2.toFixed(3) }; m01 = Math.min(m01, v1); m02 = Math.min(m02, v2);
    }
    o.sil.最低 = { 近中: +m01.toFixed(3), 近遠: +m02.toFixed(3) };
  }
  D.dispose();
  return out;
}

export function fmtAudit(r){
  const L = [], ok = (b, s) => (b ? '✅ ' : '❌ ') + s;
  for (const k of ['tri', 'bra']){
    const o = r.species[k];
    L.push(`### ${o.name}`, '', '**1. 比例**（標準：和比例表差 ≤ 5%）', '', '| 項目 | 比例表 | 模型 | 差 | 來源 |', '|---|---|---|---|---|');
    o.prop.forEach(p => L.push(`| ${p.nm}${p.fl === 'p' ? '（待查）' : p.fl === 'e' ? '（推算）' : ''} | ${p.want} | ${p.got} | ${Math.abs(p.diff) <= 5 ? '✅' : p.fl === 'p' ? '⚠️' : '❌'} ${p.diff}% | ${p.src} |`));
    L.push('', `**2. 不滑腳**（著地期間腳位移 ≤ 0.03 公尺；腳離目標 ≤ 0.05 公尺的畫面 95%）`, '',
      ok(o.slipSteady.p95 <= 0.03, `穩定步行的步：著地期間滑動 95% 在 ${o.slipSteady.p95} 公尺以內，最大 ${o.slipSteady.max}（${o.slipSteady.n} 步）`), '',
      `  - 全部的步（含起步、轉彎、吃草挪動）：95% 在 ${o.slip.p95} 公尺以內，最大 ${o.slip.max}（${o.slip.n} 步）`, '',
      ok(o.err.p95 <= 0.05, `腳離目標：95% 的畫面在 ${o.err.p95} 公尺以內，最大 ${o.err.max}`), '',
      ...Object.entries(o.errBy).map(([k, v]) => `  - 腳離目標（${k}）：${v.n} 格，95% ${v.p95}、最大 ${v.max}`), '',
      '**3. 足跡與站穩**', '', ...(process.env.DINO_DEBUG ? ['bad: ' + JSON.stringify(o.bad), 'byN: ' + JSON.stringify(o.byN), 'slipL: ' + JSON.stringify(o.slipL), 'steadyN: ' + JSON.stringify(o.sn), 'dbg: ' + JSON.stringify(o.dbg)] : []),
      `- 腳距：後腳左右印中心距 ${(o.foot.track * o.hipH).toFixed(2)} 公尺 ＝ 髖高的 ${o.foot.track} 倍`,
      `- 前腳印離中線平均 ${o.foot.frontX}、肩膀關節在 ${o.foot.shoulderX}（差 ${o.foot.frontUnderShoulder}）；後腳印離中線平均 ${o.foot.hindX} → 後腳印在前腳印${o.foot.hindInside ? '內側' : '外側'}`,
      `- 走路：速度 ${o.gait.v} m/s、步幅 ${o.gait.stride} 公尺、Fr ${o.gait.Fr}（慢走區間 0.05～0.15）；公式預測步幅 ${o.gait.pred} → 實際／預測 ${o.gait.ratio}（${o.gait.n} 個樣本）`,
      '', ok(o.com.standIn >= 0.8, `站著時重心在著地腳圍成的範圍內：${(o.com.standIn * 100).toFixed(1)}%（標準 ≥ 80%，2026-12-07 使用者決定只算站著）`), `（參考）穩定步行時：${(o.com.steadyIn * 100).toFixed(1)}%（${o.com.steadyN} 格）；走路靠動態平衡，不列入驗收`, '',
      `  - 各種情況：${Object.entries(o.cls).map(([k, v]) => ({ steady: '穩定步行', trans: '起步／變速過渡', shuffle: '吃草慢挪', stand: '站著' }[k] + ' ' + (v.in * 100).toFixed(1) + '%（' + v.n + ' 格）')).join('、')}`, '',
      '**4. 遠看認得出**（近 vs 中 ≥ 90%、近 vs 遠 ≥ 80%；重疊比例＝交集 / 聯集）', '', '| 角度 | 近 vs 中 | 近 vs 遠 |', '|---|---|---|');
    for (const [n, v] of Object.entries(o.sil)) L.push(`| ${n} | ${v.近中} | ${v.近遠} |`);
    L.push('', `面數：近 ${o.tris[0]}／中 ${o.tris[1]}／遠 ${o.tris[2]}`, '');
  }
  return L.join('\n');
}

export async function runAudit(pg, sec = 480){
  return await pg.evaluate(new Function('SEC', 'return (' + inPage.toString() + ')(SEC)'), sec);
}

// ---- 單獨執行 ----
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)){
  const require = createRequire('/opt/node-tools/node_modules/');
  const { chromium } = require('playwright');
  const DIR = path.resolve(arg('--dir', path.join(here, '..')));
  const page = () => {
    let h = fs.readFileSync(path.join(DIR, 'Index.html'), 'utf8').replace(/<\?!= include_\('(\w+)'\) \?>/g, (_, n) => fs.readFileSync(path.join(DIR, n + '.html'), 'utf8'));
    if (!/window\.__park = \{[^}]*\bscene\b/.test(h)) h = h.replace('window.__park = {', 'window.__park = { scene, camera, sun,');
    const stub = `<script>window.google={script:{run:(function make(o){const r={withSuccessHandler(f){return make({...o,ok:f})},withFailureHandler(f){return make({...o,err:f})}};return new Proxy(r,{get:(t,k)=>k in t?t[k]:(...a)=>{setTimeout(()=>o.ok&&o.ok(k==='apiIsDev'?true:k==='apiPlayers'?[]:null),5)}});})({})}};</script>`;
    return stub + h;
  };
  const server = http.createServer((q, r) => { r.setHeader('content-type', 'text/html; charset=utf-8'); r.end(page()); });
  await new Promise(ok => server.listen(0, '127.0.0.1', ok));
  const browser = await chromium.launch({ ...(fs.existsSync('/usr/bin/google-chrome') ? { executablePath: '/usr/bin/google-chrome' } : {}), args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--no-sandbox'] });
  const pg = await (await browser.newContext({ viewport: { width: 414, height: 896 } })).newPage();
  pg.on('pageerror', e => console.error('頁面錯誤：', e.message));
  await pg.goto(`http://127.0.0.1:${server.address().port}/`);
  await pg.waitForFunction(() => window.__park && window.__park.DN, null, { timeout: 120000 });
  const r = await runAudit(pg, +arg('--sec', 480));
  console.log(fmtAudit(r));
  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(r, null, 1));
  await browser.close(); server.close();
}
