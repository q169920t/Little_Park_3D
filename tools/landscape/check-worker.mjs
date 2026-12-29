// check-islands 的工作程式：在 Node 裡單獨生成一座島並檢查（不用瀏覽器）
import { parentPort, workerData } from 'worker_threads';
import { loadEnv } from './node-env.mjs';
const C = workerData.checks;
const env = loadEnv(), PK = env.PK;
const rngOf = a => () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const AQUA = new Set(['reed', 'weed']);
const SUNK = new Set(['boulder', 'log', 'branch']);   // 故意埋進地面一點的地面物件（浮空檢查放寬）
const TREE_LAYERS = new Set(['tall', 'mid']);
const bad = x => !Number.isFinite(x);
function checkIsland(seed){
  const res = { seed, fails: [], stats: {} }, fail = (k, d) => { if (!res.fails.some(f => f.k === k)) res.fails.push({ k, d }); };
  const t0 = performance.now();
  const W = PK.island.build(seed, workerData.world);
  res.genMs = Math.round(performance.now() - t0);
  if (res.genMs > C.maxGenSec * 1000) fail('生成太慢', `${(res.genMs / 1000).toFixed(1)} 秒`);
  const f = W.feat, H = W.HALF, st = C.sample.terrainStep;
  // --- 地形：數值、地形類型、可建造面積、坡度直方圖 ---
  let nanN = 0, land = 0, build = 0; const zc = new Array(11).fill(0);
  for (let z = -H + st / 2; z < H; z += st) for (let x = -H + st / 2; x < H; x += st){
    const h = W.hAt(x, z); if (bad(h)) { nanN++; continue; }
    const zn = W.zone(x, z);
    if (h > 0.3 && W.waterAt(x, z).t !== 3){ land++; zc[zn]++; if (zn === 5 && W.slope(x, z) < 0.35) build++; }
  }
  const bins = new Array(10).fill(0), ss = C.sample.slopeStep; let sN = 0;
  for (let z = -H + ss / 2; z < H; z += ss) for (let x = -H + ss / 2; x < H; x += ss){
    if (W.hAt(x, z) < 0.3 || W.waterAt(x, z).t) continue; const sl = W.slope(x, z); if (bad(sl)) { nanN++; continue; }
    bins[Math.min(9, Math.floor(Math.atan(sl / 2.5) * 180 / Math.PI / 5))]++; sN++;
  }
  res.stats.slope = bins.map(b => +(b / Math.max(1, sN)).toFixed(4));
  res.stats.landKm2 = +(land * st * st / 1e6).toFixed(2);
  res.stats.zones = zc.map(c => +(c / Math.max(1, land)).toFixed(4));
  const types = zc.slice(1).filter(c => c / Math.max(1, land) >= C.landTypeMinShare).length;
  res.stats.landTypes = types; res.stats.buildableM2 = build * st * st;
  if (types < C.minLandTypes) fail('地形類型不足', `${types} 種`);
  if (build * st * st < C.minBuildableM2) fail('可建造面積不足', `${Math.round(build * st * st)} 平方公尺`);
  // --- 河流：高度往下游不上升、流到海或湖 ---
  let riseBad = 0, endBad = 0, maxRise = 0, narrowBad = 0;
  f.rivers.forEach((pts, ri) => {
    for (let k = 1; k < pts.length; k++) if (pts[k].lv > pts[k - 1].lv + 1e-6) riseBad++;
    const bed = pts.map(p => W.hAt(p.x, p.z));
    for (let k = 10; k < bed.length; k++){ const rise = bed[k] - bed[k - 10]; if (pts[k].lv <= -0.2) continue; if (rise > maxRise) maxRise = rise; if (rise > C.riverRiseTol) riseBad++; }   // 已到海平面的點（出海口）不算
    const e = pts[pts.length - 1], eh = W.hAt(e.x, e.z), wt = W.waterAt(e.x, e.z).t;
    if (eh > C.riverEndMaxH && wt !== 1 && wt !== 2 && wt !== 3) endBad++;   // 2＝流進另一條河（支流匯合）
    for (let k = 10; k < pts.length; k += 1) if (pts[k].w < pts[k - 10].w - C.riverNarrowTol) narrowBad++;
  });
  res.stats.rivers = f.rivers.length; res.stats.riverMaxRise = +maxRise.toFixed(2);
  if (riseBad) fail('河流斷流', `水面或河床往下游上升 ${riseBad} 處（最大 ${maxRise.toFixed(1)} 公尺）`);
  if (endBad) fail('河流斷流', `${endBad} 條沒有流到海或湖`);
  if (narrowBad) fail('河寬變窄', `${narrowBad} 處河寬往下游變窄超過 ${C.riverNarrowTol} 公尺`);
  // --- 植物：抽樣區塊 ---
  const PL = PK.plants.build(W, {}), rr = rngOf(seed ^ 0x5bd1e995), CHK = PK.budget.plants.chunk, NC = Math.round(W.SIZE / CHK);
  const cand = []; for (let j = 0; j < NC; j++) for (let i = 0; i < NC; i++){ const cx = -H + (i + 0.5) * CHK, cz = -H + (j + 0.5) * CHK; if (W.hAt(cx, cz) > 0.5 && W.waterAt(cx, cz).t !== 3 && W.zone(cx, cz) !== 0) cand.push([i, j]); }
  for (let k = cand.length - 1; k > 0; k--){ const q = Math.floor(rr() * (k + 1)); [cand[k], cand[q]] = [cand[q], cand[k]]; }
  const sp = { tree: {}, low: {}, ground: {} }, heights = [], nn = new Array(12).fill(0), ph = { cx: 0, sx: 0, cz: 0, sz: 0, n: 0 }, ax = { axis: 0, n: 0 }; let nTot = 0, floatN = 0, waterN = 0, worstFloat = 0, nTree = 0;
  const grp = l => TREE_LAYERS.has(l) ? 'tree' : l === 'low' ? 'low' : 'ground';
  const take = (arr, stage) => { for (const p of arr){
      nTot++;
      if (bad(p.x) || bad(p.y) || bad(p.z) || bad(p.s)) { nanN++; continue; }
      const h = W.hAt(p.x, p.z), w = W.waterAt(p.x, p.z);
      if (AQUA.has(p.k)){ if (!w.t && h > 3) { /* 水草長在陸地高處 */ } }
      else {
        const d = Math.abs(p.y - h), tol = SUNK.has(p.k) ? C.floatTol + 0.35 : C.floatTol; if (d > worstFloat && !SUNK.has(p.k)) worstFloat = d; if (d > tol) floatN++;   // 大石頭、倒木故意往下埋 0.05～0.25 公尺
        if (w.t && w.lv > h + 0.02) waterN++;
      }
      const g = grp(p.layer), m = sp[g]; m[p.k] = (m[p.k] || 0) + 1;
  } };
  const nA = Math.min(C.sample.chunksStage12, cand.length);
  for (let n = 0; n < nA; n++){
    const [i, j] = cand[n];
    take(PL.debugList(i, j, 1), 1); take(PL.debugList(i, j, 2), 2);
    if (n < C.sample.chunksStage3) take(PL.debugList(i, j, 3), 3);
    // 樹高、樹與最近鄰樹的距離
    const g = PL.treeChunk(i, j); let r; while (!(r = g.next()).done); const T = r.value.filter(t => t.key !== 'fern'); nTree += T.length;   // 第 4 步起「樹高」「樹距」只算高層樹（筆筒樹是中層，另外不算）
    for (const t of T){ heights.push(t.h); const a = t.x / 10 * 6.283185307179586, b = t.z / 10 * 6.283185307179586; ph.cx += Math.cos(a); ph.sx += Math.sin(a); ph.cz += Math.cos(b); ph.sz += Math.sin(b); ph.n++; }   // 規律度之一：位置對 10 公尺格的相位（大樹的格點用 10 公尺格；亂分布時 R≈0）
    const cell = 10, grid = new Map(); for (const t of T){ const k = Math.floor(t.x / cell) + ',' + Math.floor(t.z / cell); (grid.get(k) || grid.set(k, []).get(k)).push(t); }
    for (const t of T){ let b = 1e9, bo = null; const cx = Math.floor(t.x / cell), cz = Math.floor(t.z / cell);
      for (let dz = -2; dz <= 2; dz++) for (let dx = -2; dx <= 2; dx++){ const a = grid.get((cx + dx) + ',' + (cz + dz)); if (a) for (const o of a) if (o !== t){ const d = Math.hypot(o.x - t.x, o.z - t.z); if (d < b){ b = d; bo = o; } } }
      if (bo){ const ang = (Math.atan2(bo.z - t.z, bo.x - t.x) * 180 / Math.PI % 90 + 90) % 90; ax.n++; if (ang < 10 || ang > 80) ax.axis++; }   // 規律度之二：最近鄰的方向若集中在 0°／90°（沿格線）就是格子感
      if (b < 1e8) nn[Math.min(11, Math.floor(b / 2))]++; else nn[11]++; }
  }
  try { PL.dispose(); } catch (e) {}
  res.stats.sampleChunks = nA; res.stats.plants = nTot; res.stats.trees = nTree;
  res.stats.species = sp; res.stats.treeH = heights.sort((a, b) => a - b).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 40)) === 0).map(v => +v.toFixed(1)); res.stats.treeNN = nn;
  const Rg = ph.n ? Math.max(Math.hypot(ph.cx, ph.sx), Math.hypot(ph.cz, ph.sz)) / ph.n : 0, axF = ax.n ? ax.axis / ax.n : 0;   // 亂分布時：R≈1/√n；沿格線的最近鄰占比≈22%（±10° 共 20°／90°）
  res.stats.treeGridR = +Rg.toFixed(3); res.stats.treeAxisFrac = +axF.toFixed(3); res.stats.treePhase = ph; res.stats.treeAxis = ax;
  if (ph.n >= C.gridMinTrees && Rg > C.treeGridRMax) fail('大樹格點規律', `位置對 10 公尺格的規律度 R＝${Rg.toFixed(2)}（上限 ${C.treeGridRMax}）`);
  if (ax.n >= C.gridMinTrees && axF > C.treeAxisMax) fail('大樹格點規律', `最近鄰沿格線的占比 ${(axF * 100).toFixed(0)}%（上限 ${C.treeAxisMax * 100}%）`);
  res.stats.maxFloat = +worstFloat.toFixed(2);
  if (floatN) fail('樹穿地／浮空', `${floatN} 株離地超過 ${C.floatTol} 公尺（最大 ${worstFloat.toFixed(2)}）`);
  res.stats.waterShare = +(waterN / Math.max(1, nTot)).toFixed(5);
  if (waterN / Math.max(1, nTot) > C.waterMaxShare) fail('植物長在水裡', `${waterN} 株（${(waterN / Math.max(1, nTot) * 100).toFixed(2)}%）非水生植物在水面下`);
  for (const g of ['tree', 'low', 'ground']){
    const tot = Object.values(sp[g]).reduce((a, b) => a + b, 0); if (tot < C.speciesMinCount) continue;
    const [k, v] = Object.entries(sp[g]).sort((a, b) => b[1] - a[1])[0];
    if (v / tot > C.speciesMaxShare) fail('植物單一', `${{ tree: '樹', low: '矮植物', ground: '地面' }[g]}層：${k} 占 ${(v / tot * 100).toFixed(0)}%`);
  }
  if (sp.ground.grass) fail('地面有草', `${sp.ground.grass} 株`);   // 第 4 步：全島地面不再放草
  if (nanN) fail('數值錯誤', `${nanN} 個 NaN／Infinity`);
  res.ms = Math.round(performance.now() - t0);
  return res;
}
parentPort.on('message', seed => { try { parentPort.postMessage(checkIsland(seed)); } catch (e) { parentPort.postMessage({ seed, fails: [{ k: '數值錯誤', d: '生成當機：' + e.message }], stats: {}, crash: true }); } });
