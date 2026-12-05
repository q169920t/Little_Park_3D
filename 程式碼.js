/**
 * 小園長 3D — Google Apps Script 後端（第 0 階段：從小市長的後端複製，拿掉家族互動與音檔）
 * 存檔：雲端硬碟「小園長存檔」資料夾，每位家人一個 JSON 檔；每天留一份備份，保留 30 天。
 * 部署：部署 → 新增部署作業 → 網頁應用程式；執行身分「我」，存取權「任何人」。
 * 注意：「我」是這個 Apps Script 專案的擁有者（自動推送用的專用帳號），存檔資料夾也建在那個帳號的雲端硬碟。
 */
const FOLDER_NAME = '小園長存檔';
const BACKUP_NAME = '每日備份';
const BACKUP_DAYS = 30;
const SWAP_NAME = '被換掉的進度';   // 被別台進度取代、或改玩備份前，原本那份存在這裡
const SWAP_KEEP = 5;              // 每位玩家保留最新 5 份
const TZ = 'Asia/Taipei';

// 家人忘記密碼時：把下面兩個值填好，從上方選單執行 resetPin，完成後再改回空白（不要 commit 密碼）
const RESET_NAME = '';
const RESET_PIN = '';

/* ---------- 網頁 ---------- */
function doGet() {
  return HtmlService.createTemplateFromFile('Index').evaluate()
    .setTitle('小園長 3D')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no')
    .addMetaTag('apple-mobile-web-app-capable', 'yes')
    .addMetaTag('mobile-web-app-capable', 'yes');
}
function include_(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

/* ---------- 對外窗口：GitHub Pages 上的遊戲用網路呼叫這裡 ----------
 * 前端送 {fn: 'apiXxx', args: [...]}，回 {ok: true, v: 結果} 或 {ok: false, e: '錯誤代碼'}。
 * 只開放下面白名單裡的函式，和舊網址用 google.script.run 能呼叫的完全一樣，沒有多開放任何東西。 */
const API_ = {
  apiPlayers, apiInviteOk, apiCreate, apiLogin, apiLoad, apiOpen, apiCheck, apiSave, apiBackup,
  apiListBackups, apiRestore, apiRename, apiAdminStatus, apiAdminSetup, apiAdminLogin, apiAdminData,
  apiAdminNewInvite, apiAdminDelete, apiIsDev
};
function doPost(e) {
  let out;
  try {
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const fn = Object.prototype.hasOwnProperty.call(API_, req.fn) ? API_[req.fn] : null;
    if (!fn) throw new Error('NOAPI');
    out = { ok: true, v: fn.apply(null, Array.isArray(req.args) ? req.args : []) };
  } catch (err) {
    out = { ok: false, e: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* ---------- 前端呼叫的 API ---------- */
// 現在開的是不是測試網址（@HEAD，網址結尾 /dev）。只給前端決定要不要顯示「面數報告」，不碰任何玩家資料。
function apiIsDev() {
  return /\/dev$/.test(ScriptApp.getService().getUrl());
}
function apiPlayers() {
  return players_().map(brief_);
}
// 新增玩家前先檢查邀請碼（按「下一步」時），打錯一樣計入錯誤次數
function apiInviteOk(code) {
  return withLock_(() => { checkInvite_(code); return { ok: true }; });
}
function apiCreate(name, pin, invite) {
  name = cleanName_(name);
  if (!/^\d{4}$/.test(String(pin))) throw new Error('PIN');
  return withLock_(() => {
    checkInvite_(invite);
    if (players_().some(p => p.name === name)) throw new Error('DUP');
    const p = { id: Utilities.getUuid().slice(0, 8), name, rev: 0, at: 0, day: 0, money: 0, fileId: '', bk: '' };
    p.ph = pinHash_(p.id, String(pin));
    savePlayer_(p);
    newInvite_();   // 每組邀請碼只能用一次
    return { id: p.id, name: p.name, token: token_(p) };
  });
}
function apiLogin(id, pin) {
  const props = PropertiesService.getScriptProperties();
  const fk = 'FAIL_' + id, fail = JSON.parse(props.getProperty(fk) || '{"n":0,"until":0}');
  if (fail.until > Date.now()) throw new Error('LOCKED');
  const p = player_(id);
  if (!p) throw new Error(gone_(id) ? 'GONE' : 'NOPLAYER');
  if (p.ph !== pinHash_(p.id, String(pin))) {
    fail.n++;
    if (fail.n >= 5) { fail.n = 0; fail.until = Date.now() + 10 * 60 * 1000; }
    props.setProperty(fk, JSON.stringify(fail));
    throw new Error(fail.until > Date.now() ? 'LOCKED' : 'BADPIN');
  }
  props.deleteProperty(fk);
  return { id: p.id, name: p.name, token: token_(p) };
}
function apiLoad(id, token) {
  const p = auth_(id, token);
  if (!p.fileId) return { raw: null, rev: p.rev || 0, at: 0 };
  let raw = null;
  try { raw = DriveApp.getFileById(p.fileId).getBlob().getDataAsString('UTF-8'); } catch (e) { raw = null; }
  return { raw, rev: p.rev || 0, at: p.at || 0 };
}
// 打開遊戲：把這台設成「使用中裝置」，同時讀取雲端存檔
function apiOpen(id, token, devId, devLabel) {
  auth_(id, token);
  const p = withLock_(() => {
    const q = need_(id);
    q.dev = String(devId || '').slice(0, 40); q.dl = devLabel_(devLabel); q.dt = Date.now();
    savePlayer_(q);
    return q;
  });
  const d = apiLoad(id, token);
  d.lastDev = p.sdl || ''; d.sid = p.sid || '';
  return d;
}
// 回到前景時檢查：這台還是不是使用中裝置（不寫入）
function apiCheck(id, token, devId) {
  const p = auth_(id, token);
  return { active: !p.dev || p.dev === devId, devLabel: p.dl || '', since: p.dt || 0, rev: p.rev || 0 };
}
// sid：這次存檔的編號。前端逾時放棄的那次如果其實有存進來，靠它認出「雲端那份就是自己剛剛存的」。
// 沒有強制覆蓋：別台接手了回傳 taken、版本號對不上回傳 conflict，都不寫入。
function apiSave(id, token, raw, baseRev, sid, devId, devLabel) {
  auth_(id, token);
  const o = parseSave_(raw); raw = String(raw);
  return withLock_(() => {
    const p = need_(id);
    if (p.dev && p.dev !== devId) return { taken: true, devLabel: p.dl || '', since: p.dt || 0 };
    if ((p.rev || 0) !== (baseRev | 0)) return { conflict: true, rev: p.rev, at: p.at, day: p.day, money: p.money, sid: p.sid || '', lastDev: p.sdl || '' };
    writeMain_(p, raw, o);
    p.sid = typeof sid === 'string' ? sid.slice(0, 40) : '';
    p.sdl = devLabel_(devLabel);
    savePlayer_(p);
    return { ok: true, rev: p.rev, at: p.at };
  });
}
// 把一份進度存到「小園長存檔／被換掉的進度」（例如這台被別台接手時，還沒傳上去的那份）
function apiBackup(id, token, raw, devLabel) {
  const p = auth_(id, token), o = parseSave_(raw);
  return withLock_(() => { swapBackup_(p, String(raw), o, devLabel_(devLabel)); return { ok: true }; });
}
// 這位玩家的備份清單，新的在前
function apiListBackups(id, token) {
  const p = auth_(id, token), out = [], it = swapFolder_().getFiles();
  while (it.hasNext()) {
    const f = it.next(), m = swapMeta_(f, p);
    if (m) out.push({ fileId: f.getId(), at: m.at, devLabel: m.dl, day: m.day, money: m.money });
  }
  return out.sort((a, b) => b.at - a.at);
}
// 改玩某份備份：先把目前雲端那份也備份起來，再把備份寫成主存檔，並把使用中裝置設成這台
function apiRestore(id, token, fileId, devId, devLabel) {
  auth_(id, token);
  return withLock_(() => {
    const p = need_(id);
    let f;
    try { f = DriveApp.getFileById(String(fileId)); } catch (e) { throw new Error('NOFILE'); }
    if (f.isTrashed() || !swapMeta_(f, p)) throw new Error('NOFILE');
    const parents = f.getParents(), swapId = swapFolder_().getId();
    let inSwap = false;
    while (parents.hasNext()) if (parents.next().getId() === swapId) inSwap = true;
    if (!inSwap) throw new Error('NOFILE');
    const raw = f.getBlob().getDataAsString('UTF-8'), o = parseSave_(raw);
    if (p.fileId) {
      try {
        const cur = DriveApp.getFileById(p.fileId);
        if (!cur.isTrashed()) { const cr = cur.getBlob().getDataAsString('UTF-8'); swapBackup_(p, cr, parseSave_(cr), p.sdl || '雲端'); }
      } catch (e) { if (String(e.message) !== 'BADDATA') throw e; }   // 目前那份壞掉讀不出來：不用備份
    }
    writeMain_(p, raw, o);
    p.sid = ''; p.sdl = devLabel_(devLabel);
    p.dev = String(devId || '').slice(0, 40); p.dl = p.sdl; p.dt = Date.now();
    savePlayer_(p);
    return { ok: true, rev: p.rev, at: p.at };
  });
}
// 玩家自己改名字。雲端硬碟裡用到名字的檔名一起改；憑證沒有用到名字，所以不受影響。
function apiRename(id, token, newName) {
  auth_(id, token);
  newName = cleanName_(newName);
  return withLock_(() => {
    const p = need_(id), old = p.name;
    if (newName === old) return { name: old };
    if (players_().some(x => x.id !== id && x.name === newName)) throw new Error('DUP');
    // 主存檔：<舊名>.json → <新名>.json
    if (p.fileId) { try { DriveApp.getFileById(p.fileId).setName(newName + '.json'); } catch (e) {} }
    // 被換掉的進度：開頭的「<舊名>_」換成「<新名>_」
    const sit = swapFolder_().getFiles();
    while (sit.hasNext()) { const f = sit.next(); if (swapMeta_(f, p)) f.setName(newName + f.getName().slice(old.length)); }
    // 每日備份：只改檔名完全是「<舊名>_yyyy-MM-dd.json」的，才不會改到「小明明」的檔案
    const bit = backupFolder_().getFiles(), pre = old + '_';
    while (bit.hasNext()) {
      const f = bit.next(), n = f.getName();
      if (n.indexOf(pre) === 0 && /^\d{4}-\d{2}-\d{2}\.json$/.test(n.slice(pre.length))) f.setName(newName + '_' + n.slice(pre.length));
    }
    p.name = newName; savePlayer_(p);
    return { name: newName };
  });
}

/* ---------- 管理員後台 ---------- */
function apiAdminStatus() {
  return { set: !!PropertiesService.getScriptProperties().getProperty('ADMIN_PH') };
}
// 第一次設定管理員密碼（之後就不能用這個改），同時產生第一組邀請碼
function apiAdminSetup(pw) {
  pw = String(pw || '');
  return withLock_(() => {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty('ADMIN_PH')) throw new Error('ADMSET');
    if (pw.length < 6 || pw.length > 32) throw new Error('ADMPW');
    props.setProperty('ADMIN_PH', adminHash_(pw));
    newInvite_();
    return { tok: adminTok_() };
  });
}
function apiAdminLogin(pw) {
  return withLock_(() => {
    const props = PropertiesService.getScriptProperties(), ph = props.getProperty('ADMIN_PH');
    if (!ph) throw new Error('ADMAUTH');
    const fail = JSON.parse(props.getProperty('ADMIN_FAIL') || '{"n":0,"until":0}');
    if (fail.until > Date.now()) throw new Error('ADMLOCK');
    if (ph !== adminHash_(String(pw || ''))) {
      fail.n++;
      if (fail.n >= 5) { fail.n = 0; fail.until = Date.now() + 30 * 60 * 1000; }
      props.setProperty('ADMIN_FAIL', JSON.stringify(fail));
      throw new Error(fail.until > Date.now() ? 'ADMLOCK' : 'ADMBAD');
    }
    props.deleteProperty('ADMIN_FAIL');
    return { tok: adminTok_() };
  });
}
function apiAdminData(tok) {
  adminAuth_(tok);
  return { invite: PropertiesService.getScriptProperties().getProperty('INVITE') || '', players: players_().map(brief_) };
}
function apiAdminNewInvite(tok) {
  adminAuth_(tok);
  return withLock_(() => newInvite_());
}
// 刪除帳號：存檔移到垃圾桶（30 天內救得回來），每日備份不動、照原本規則到期
function apiAdminDelete(tok, id, confirmName) {
  adminAuth_(tok);
  return withLock_(() => {
    const p = player_(id);
    if (!p) throw new Error('NOPLAYER');
    if (String(confirmName || '').trim() !== p.name) throw new Error('CONFIRM');
    if (p.fileId) { try { DriveApp.getFileById(p.fileId).setTrashed(true); } catch (e) {} }
    const it = swapFolder_().getFiles();
    while (it.hasNext()) { const f = it.next(); if (swapMeta_(f, p)) f.setTrashed(true); }
    deletePlayer_(id);
    const props = PropertiesService.getScriptProperties();
    props.deleteProperty('FAIL_' + id);
    // 記下已離開的玩家：還開著遊戲的那台靠它知道帳號被刪了
    const gone = JSON.parse(props.getProperty('GONE') || '{}');
    gone[id] = { name: p.name, at: Date.now() };
    props.setProperty('GONE', JSON.stringify(gone));
    return { ok: true };
  });
}

/* ---------- 管理用（從上方選單執行） ---------- */
// 第一次部署前可以執行一次：建立存檔資料夾、授權雲端硬碟
function setup() {
  secret_();
  const f = folder_(); backupFolder_();
  Logger.log('存檔資料夾：' + f.getUrl());
  Logger.log('目前玩家：' + (players_().map(p => p.name).join('、') || '（還沒有）'));
}
function listPlayers() {
  players_().forEach(p => Logger.log(`${p.name}：第 ${p.day} 天，$${p.money || 0}，最後儲存 ${p.at ? new Date(p.at).toLocaleString('zh-TW', { timeZone: TZ }) : '—'}`));
}
function resetPin() {
  if (!RESET_NAME || !/^\d{4}$/.test(RESET_PIN)) { Logger.log('請先在程式最上方填好 RESET_NAME 和 4 位數的 RESET_PIN'); return; }
  withLock_(() => {
    const p = players_().find(x => x.name === RESET_NAME);
    if (!p) { Logger.log('找不到玩家：' + RESET_NAME); return; }
    p.ph = pinHash_(p.id, RESET_PIN); savePlayer_(p);
    PropertiesService.getScriptProperties().deleteProperty('FAIL_' + p.id);
    Logger.log(`已把「${p.name}」的密碼改成 ${RESET_PIN}。他的其他裝置需要重新登入。記得把 RESET_NAME、RESET_PIN 改回空白。`);
  });
}
// 忘記管理員密碼時的救援：從上方選單執行 resetAdmin，會清掉管理員密碼和錯誤次數。
// 執行後請馬上到正式網址，在登入畫面連點「誰要玩？」5 下，重新設定管理員密碼（在那之前任何人都能搶先設定）。
function resetAdmin() {
  const props = PropertiesService.getScriptProperties();
  props.deleteProperty('ADMIN_PH'); props.deleteProperty('ADMIN_FAIL');
  Logger.log('管理員密碼已清除，請到正式網址的後台重新設定');
}

/* ---------- 內部 ---------- */
// 玩家名單：每位玩家一筆 Script Property「P_<id>」
function players_() {
  const all = PropertiesService.getScriptProperties().getProperties(), out = [];
  for (const k in all) if (k.indexOf('P_') === 0) out.push(JSON.parse(all[k]));
  return out;
}
function player_(id) {
  const s = id ? PropertiesService.getScriptProperties().getProperty('P_' + id) : null;
  return s ? JSON.parse(s) : null;
}
// 只存被改動的那一位（呼叫端要在 withLock_ 裡）
function savePlayer_(p) { PropertiesService.getScriptProperties().setProperty('P_' + p.id, JSON.stringify(p)); }
function deletePlayer_(id) { PropertiesService.getScriptProperties().deleteProperty('P_' + id); }
function brief_(p) { return { id: p.id, name: p.name, day: p.day || 0, money: p.money || 0, at: p.at || 0 }; }
function cleanName_(name) {
  name = String(name || '').replace(/\s+/g, ' ').trim();
  if (!name || name.length > 10) throw new Error('NAME');
  return name;
}
function gone_(id) { return !!JSON.parse(PropertiesService.getScriptProperties().getProperty('GONE') || '{}')[id]; }
// 找不到玩家：被管理員刪除的丟 GONE，其他丟 AUTH
function need_(id) {
  const p = player_(id);
  if (!p) throw new Error(gone_(id) ? 'GONE' : 'AUTH');
  return p;
}
// 邀請碼：6 位數字（100000–999999），每組只能用一次。連續錯 10 次，新增玩家鎖 30 分鐘。
function newInvite_() {
  const props = PropertiesService.getScriptProperties(), cur = props.getProperty('INVITE');
  let c;
  do { c = String(100000 + Math.floor(Math.random() * 900000)); } while (c === cur);
  props.setProperty('INVITE', c);
  return c;
}
function checkInvite_(code) {
  const props = PropertiesService.getScriptProperties(), inv = props.getProperty('INVITE');
  if (!inv) throw new Error('NOINV');
  const fail = JSON.parse(props.getProperty('INV_FAIL') || '{"n":0,"until":0}');
  if (fail.until > Date.now()) throw new Error('INVLOCK');
  if (String(code || '') !== inv) {
    fail.n++;
    if (fail.n >= 10) { fail.n = 0; fail.until = Date.now() + 30 * 60 * 1000; }
    props.setProperty('INV_FAIL', JSON.stringify(fail));
    throw new Error(fail.until > Date.now() ? 'INVLOCK' : 'BADINV');
  }
  if (props.getProperty('INV_FAIL')) props.deleteProperty('INV_FAIL');
}
// 管理員：密碼只存雜湊；憑證由密碼雜湊算出，密碼一改舊憑證就失效
function adminHash_(pw) { return hash_(secret_() + '|adm|' + pw); }
function adminTok_() {
  const ph = PropertiesService.getScriptProperties().getProperty('ADMIN_PH');
  return ph ? hash_(secret_() + '|admtok|' + ph) : '';
}
function adminAuth_(tok) {
  const t = adminTok_();
  if (!t || !tok || tok !== t) throw new Error('ADMAUTH');
}
function secret_() {
  const props = PropertiesService.getScriptProperties();
  let s = props.getProperty('SECRET');
  if (!s) { s = Utilities.getUuid() + Utilities.getUuid(); props.setProperty('SECRET', s); }
  return s;
}
function hash_(s) {
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8));
}
function pinHash_(id, pin) { return hash_(secret_() + '|pin|' + id + '|' + pin); }
function token_(p) { return hash_(secret_() + '|tok|' + p.id + '|' + p.ph); }
function auth_(id, token) {
  const p = need_(id);
  if (!token || token !== token_(p)) throw new Error('AUTH');
  return p;
}
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error('BUSY');
  try { return fn(); } finally { lock.releaseLock(); }
}
function folderById_(key, make) {
  const props = PropertiesService.getScriptProperties(), id = props.getProperty(key);
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  const f = make(); props.setProperty(key, f.getId()); return f;
}
function folder_() { return folderById_('FOLDER', () => DriveApp.createFolder(FOLDER_NAME)); }
function swapFolder_() { return folderById_('SWAP', () => folder_().createFolder(SWAP_NAME)); }
function backupFolder_() { return folderById_('BACKUP', () => folder_().createFolder(BACKUP_NAME)); }
function backup_(p, raw, today) {
  const bf = backupFolder_();
  bf.createFile(`${p.name}_${today}.json`, raw, MimeType.PLAIN_TEXT);
  const cutoff = Utilities.formatDate(new Date(Date.now() - BACKUP_DAYS * 86400000), TZ, 'yyyy-MM-dd');
  const it = bf.getFiles(), prefix = p.name + '_';
  while (it.hasNext()) {
    const f = it.next(), n = f.getName();
    if (n.indexOf(prefix) !== 0) continue;
    const d = n.slice(prefix.length, prefix.length + 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && d < cutoff) f.setTrashed(true);
  }
}
// 存檔基本檢查：要有版本號 ver 和公園內容 park（詳細的升級在前端的 migrate 處理）
function parseSave_(raw) {
  raw = String(raw || '');
  if (raw.length < 20 || raw.length > 4 * 1024 * 1024) throw new Error('BADDATA');
  let o;
  try { o = JSON.parse(raw); } catch (e) { throw new Error('BADDATA'); }
  if (!o || typeof o !== 'object' || !(o.ver >= 1) || !o.park || typeof o.park !== 'object') throw new Error('BADDATA');
  return o;
}
function devLabel_(s) { return String(s || '').replace(/[\\/:*?"<>|_]/g, '').slice(0, 12); }
// 寫入主存檔（含每日備份），rev 加一
function writeMain_(p, raw, o) {
  let file = null;
  if (p.fileId) { try { file = DriveApp.getFileById(p.fileId); if (file.isTrashed()) file = null; } catch (e) { file = null; } }
  if (file) file.setContent(raw);
  else { file = folder_().createFile(p.name + '.json', raw, MimeType.PLAIN_TEXT); p.fileId = file.getId(); }
  const today = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  if (p.bk !== today) { backup_(p, raw, today); p.bk = today; }
  p.rev = (p.rev || 0) + 1; p.at = Date.now();
  p.day = o.day | 0; p.money = Math.round(+o.money || 0);
}
// 被換掉的進度：檔名「玩家名_yyyyMMdd-HHmm_裝置類型.json」，描述「第X天|$Y|玩家id」
function swapBackup_(p, raw, o, dl) {
  const sf = swapFolder_(), stamp = Utilities.formatDate(new Date(), TZ, 'yyyyMMdd-HHmm');
  const f = sf.createFile(`${p.name}_${stamp}_${dl || '裝置'}.json`, raw, MimeType.PLAIN_TEXT);
  f.setDescription(`第${o.day | 0}天|$${Math.round(+o.money || 0)}|${p.id}`);
  const mine = [], it = sf.getFiles();
  while (it.hasNext()) { const x = it.next(), m = swapMeta_(x, p); if (m) mine.push({ f: x, at: m.at }); }
  mine.sort((a, b) => b.at - a.at).slice(SWAP_KEEP).forEach(x => x.f.setTrashed(true));
}
// 判斷檔案是不是這位玩家的備份，是的話回傳內容摘要
function swapMeta_(f, p) {
  const n = f.getName(), pre = p.name + '_';
  if (n.indexOf(pre) !== 0 || !/\.json$/.test(n)) return null;
  const rest = n.slice(pre.length, -5), m = rest.match(/^\d{8}-\d{4}_(.*)$/);
  if (!m) return null;
  const d = (f.getDescription() || '').split('|');
  if (d[2] && d[2] !== p.id) return null;   // 同名前綴的別位玩家
  const num = (s, k) => +(String(s || '').replace(k, '')) || 0;
  return { at: f.getDateCreated().getTime(), dl: m[1] === '裝置' ? '' : m[1], day: num(d[0], /第|天/g), money: num(d[1], '$') };
}
