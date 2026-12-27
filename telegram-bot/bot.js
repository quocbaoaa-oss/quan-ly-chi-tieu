/**
 * Ví Đôi Bot v2.0 — Đọc ảnh biến động số dư, Phân loại 4 tài khoản chuẩn,
 * Chống ghi chép trùng lặp 3 tầng & Đồng bộ 2 chiều E2EE với WebApp PWA.
 *
 * 4 Tài khoản chuẩn:
 * - timo       : Tài khoản Timo (Ví chung — 2 vợ chồng cùng dùng)
 * - mb_him     : MB Chồng (*9999)
 * - mb_her     : MB Vợ (*9999)
 * - credit_her : Thẻ tín dụng (Vợ)
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Đọc .env (không cần thư viện ngoài)
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  try {
    const content = fs.readFileSync(envPath, 'utf8');
    content.split(/\r?\n/).forEach((line) => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) return;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) process.env[key] = val;
    });
  } catch (err) {
    console.warn('⚠️ Không thể đọc file .env:', err.message);
  }
}

const BOT_TOKEN = process.env.TELEGRAM_BOT_TOKEN || '';
const FAMILY_CODE = (process.env.FAMILY_CODE || 'BO8686').trim().toUpperCase();
const FAMILY_PIN = (process.env.FAMILY_PIN || '2611').trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || '').trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, 'data');

const DEFAULT_WALLETS = [
  { id: 'timo', name: 'Tài khoản Timo', icon: '💚', balance: 0, owner: 'S', color: '#10B981,#14b8a6' },
  { id: 'mb_him', name: 'MB Chồng (*9999)', icon: '🏦', balance: 0, owner: 'him', color: '#0EA5E9,#38bdf8' },
  { id: 'mb_her', name: 'MB Vợ (*9999)', icon: '🏦', balance: 0, owner: 'her', color: '#EC4899,#f9a8d4' },
  { id: 'credit_her', name: 'Thẻ tín dụng (Vợ)', icon: '💳', balance: 0, owner: 'her', color: '#F43F5E,#fb7185' },
];

// ============================================================================
// 1. E2EE & TOPIC (khớp 100% với WebApp src/lib/vidoiBotSync.ts)
// ============================================================================
function hashSecretTopic(code, pin) {
  const str = `BAO_OANH_SECRET_${code.trim().toUpperCase()}_${pin.trim()}_v2`;
  let h1 = 0xdeadbeef ^ str.length;
  let h2 = 0x41c6ce57 ^ str.length;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

const CLOUD_TOPIC = 'vidoi_bo_priv_' + hashSecretTopic(FAMILY_CODE, FAMILY_PIN);

function getE2EEKey() {
  return crypto.pbkdf2Sync(FAMILY_PIN, 'ViDoi_E2EE_' + FAMILY_CODE, 100000, 32, 'sha256');
}

function encryptE2EE(dataObj) {
  const key = getE2EEKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(dataObj), 'utf8')), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    _e2ee: 1,
    code: FAMILY_CODE,
    iv: iv.toString('base64'),
    cipher: Buffer.concat([encrypted, authTag]).toString('base64'),
    ts: Date.now(),
  };
}

function decryptE2EE(packet) {
  if (!packet) return null;
  if (!packet._e2ee || !packet.cipher || !packet.iv) return packet;
  try {
    const key = getE2EEKey();
    const iv = Buffer.from(packet.iv, 'base64');
    const full = Buffer.from(packet.cipher, 'base64');
    if (full.length <= 16) return null;
    const tag = full.subarray(full.length - 16);
    const data = full.subarray(0, full.length - 16);
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return JSON.parse(Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8'));
  } catch {
    return null;
  }
}

// ============================================================================
// 2. PHÂN LOẠI 4 TÀI KHOẢN & CHỐNG TRÙNG LẶP 3 TẦNG
// ============================================================================
function normalizeText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Phân loại tự động 4 tài khoản (ưu tiên người gửi Telegram):
 * 1. Timo / BVBank / Bản Việt (dù Chồng hay Vợ gửi) -> 'timo' (Ví chung)
 * 2. Chồng gửi ảnh/tin không phải Timo -> LUÔN 'mb_him' (MB Chồng *9999)
 * 3. Vợ gửi ảnh/tin không phải Timo:
 *    - Thẻ tín dụng / Credit / Visa / Mastercard / JCB -> 'credit_her' (Vợ)
 *    - Còn lại -> 'mb_her' (MB Vợ *9999)
 */
function resolveWalletFromContext({ bankText = '', caption = '', senderRole = 'him' }) {
  const combined = normalizeText(`${bankText} ${caption}`);

  if (/\b(timo|bvbank|ban viet)\b/.test(combined)) {
    return 'timo';
  }
  if (senderRole === 'him') {
    return 'mb_him';
  }
  if (/\b(the tin dung|tin dung|credit|visa|mastercard|master card|jcb)\b/.test(combined)) {
    return 'credit_her';
  }
  return 'mb_her';
}

/**
 * Chuẩn hóa danh mục lương: giữ nguyên nếu đã ghi rõ "Lương Chồng" / "Lương Vợ"
 * (cho phép tài khoản MB Chồng nhận Lương Vợ và ngược lại); chỉ mặc định theo
 * người gửi khi danh mục chỉ ghi chung "Lương".
 */
function normalizeCategoryByRole(category, kind, senderRole) {
  const trimmed = String(category || '').trim();
  if (kind === 'i') {
    const norm = normalizeText(trimmed);
    if (norm.includes('luong') && !norm.includes('thuong')) {
      if (/\bvo\b/.test(norm)) return 'Lương Vợ';
      if (/\bchong\b/.test(norm)) return 'Lương Chồng';
      return senderRole === 'her' ? 'Lương Vợ' : 'Lương Chồng';
    }
  }
  return trimmed;
}

function getWalletName(wallets, id) {
  const w = (wallets || DEFAULT_WALLETS).find((item) => item.id === id);
  return w ? w.name : id;
}

function formatDateKey(item) {
  const now = new Date();
  const y = Number(item.year) || now.getFullYear();
  const m = String(Number(item.month) || now.getMonth() + 1).padStart(2, '0');
  const d = String(Number(item.day) || now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeRefCode(ref) {
  return String(ref || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function parseTimeToMinutes(t) {
  const m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

/**
 * Chuẩn hóa chuỗi chống sai khác OCR (bỏ dấu, gộp O->0, I/L->1 trong các token/mã).
 */
function normalizeOcrText(str) {
  return normalizeText(str)
    .split(' ')
    .filter(Boolean)
    .map((tok) => (/\d/.test(tok) || tok.length >= 8 ? tok.replace(/o/g, '0').replace(/[il]/g, '1') : tok))
    .join(' ');
}

function areTitlesSimilar(a, b) {
  const na = normalizeOcrText(a);
  const nb = normalizeOcrText(b);
  if (!na || !nb) return false;
  if (na === nb) return true;

  const compactA = na.replace(/\s+/g, '');
  const compactB = nb.replace(/\s+/g, '');
  if (compactA.length >= 16 && compactB.length >= 16 && compactA.slice(0, 16) === compactB.slice(0, 16)) {
    return true;
  }
  if (compactA.length >= 6 && compactB.length >= 6 && (compactA.includes(compactB) || compactB.includes(compactA))) {
    return true;
  }

  const STOP = new Set(['mbct', 'chuyen', 'tien', 'gd', 'thanh', 'toan', 'tk', 'so', 'cho', 'tai', 'cua', 'the']);
  const tokensA = na.split(' ').filter((t) => t.length >= 2 && !STOP.has(t));
  const tokensB = nb.split(' ').filter((t) => t.length >= 2 && !STOP.has(t));
  if (tokensA.length === 0 || tokensB.length === 0) return false;
  const setB = new Set(tokensB);
  const shared = tokensA.filter((t) => setB.has(t)).length;
  return shared / Math.min(tokensA.length, tokensB.length) >= 0.5;
}

/**
 * Chống trùng lặp 4 tầng (xuyên ví để bắt cả lỗi AI nhận nhầm MB ↔ Timo hoặc 2 vợ chồng cùng chụp):
 * - Tầng 1: Trùng refCode chuẩn hóa (len >= 6) — xuyên ví
 * - Tầng 2: Cùng (date + kind + amount) + txTime lệch <= 1 phút + (cùng ví | cùng người | nội dung tương đồng)
 * - Tầng 3: Cùng (date + kind + amount) + nội dung tương đồng (chịu lỗi OCR) + (cùng ví | cùng người)
 * - Tầng 4: Cùng (wallet + date + kind + amount) khi ít nhất 1 bên thiếu cả giờ lẫn tiêu đề rõ ràng
 */
function findDuplicateTx(candidate, existingList) {
  const cWallet = String(candidate.wallet || '').trim().toLowerCase();
  const cWho = String(candidate.who || '').trim().toLowerCase();
  const cRef = normalizeRefCode(candidate.refCode);
  const cDate = formatDateKey(candidate);
  const cMin = parseTimeToMinutes(candidate.txTime);
  const cKind = String(candidate.kind || 'e');
  const cAmt = Math.abs(Math.round(Number(candidate.amount) || 0));
  const cTitleNorm = normalizeOcrText(candidate.title);

  if (cAmt <= 0) return null;

  return (existingList || []).find((ex) => {
    const eRef = normalizeRefCode(ex.refCode);
    if (cRef.length >= 6 && eRef.length >= 6 && cRef === eRef) return true;

    const eDate = formatDateKey(ex);
    const eKind = String(ex.kind || 'e');
    const eAmt = Math.abs(Math.round(Number(ex.amount) || 0));
    if (eDate !== cDate || eKind !== cKind || eAmt !== cAmt) return false;

    const eWallet = String(ex.wallet || '').trim().toLowerCase();
    const eWho = String(ex.who || '').trim().toLowerCase();
    const sameWallet = cWallet && eWallet && cWallet === eWallet;
    const sameWho = cWho && eWho && cWho === eWho;

    const eMin = parseTimeToMinutes(ex.txTime);
    const timeClose = cMin !== null && eMin !== null && Math.abs(cMin - eMin) <= 1;
    const titleSimilar = areTitlesSimilar(candidate.title, ex.title);

    if (timeClose && (sameWallet || sameWho || titleSimilar)) return true;
    if (titleSimilar && (sameWallet || sameWho)) return true;

    const eTitleNorm = normalizeOcrText(ex.title);
    const weakMeta =
      cMin === null || eMin === null || !cTitleNorm || !eTitleNorm;
    if (sameWallet && weakMeta && (cTitleNorm === '' || eTitleNorm === '')) return true;

    return false;
  }) || null;
}

/**
 * Quét & loại bỏ giao dịch trùng lặp trong mảng hiện có.
 * Ưu tiên giữ lại bản có refCode / txTime rõ hơn và không bị gán nhầm ví `timo` nếu tiêu đề có dấu hiệu MB.
 */
function deduplicateTransactions(list) {
  const ranked = [...(list || [])].sort((a, b) => {
    const score = (t) => {
      let s = 0;
      if (normalizeRefCode(t.refCode).length >= 6) s += 4;
      if (parseTimeToMinutes(t.txTime) !== null) s += 2;
      if (t.wallet && t.wallet !== 'timo') s += 1;
      return s;
    };
    return score(b) - score(a) || Number(a.id || 0) - Number(b.id || 0);
  });

  const unique = [];
  const removed = [];
  for (const tx of ranked) {
    if (findDuplicateTx(tx, unique)) {
      removed.push(tx);
    } else {
      unique.push(tx);
    }
  }
  unique.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
  return { unique, removed };
}

// ============================================================================
// 3. DATABASE CỤC BỘ & ĐỒNG BỘ 2 CHIỀU
// ============================================================================
const DB_FILE = path.join(DATA_DIR, 'database.json');
let DB = null;
const pendingBills = new Map(); // msgKey -> bill preview

const DEFAULT_BOT_CATEGORIES = {
  income: ['Lương Chồng', 'Lương Vợ', 'Thưởng', 'Thu nhập thụ động', 'Thu khác'],
  expense: ['Ăn uống', 'Đi chợ', 'Hóa đơn', 'Di chuyển', 'Con cái', 'Cá nhân'],
  invest: ['Tiết kiệm có kỳ hạn', 'Chứng khoán / ETF', 'Vàng tích lũy', 'Quỹ mở'],
};

function cleanCategoryList(list, fallback) {
  if (!Array.isArray(list)) return [...fallback];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const name = String(item || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

function ensureCategories(db) {
  if (!db.categories || typeof db.categories !== 'object') {
    db.categories = {
      income: [...DEFAULT_BOT_CATEGORIES.income],
      expense: [...DEFAULT_BOT_CATEGORIES.expense],
      invest: [...DEFAULT_BOT_CATEGORIES.invest],
    };
  } else {
    db.categories.income = cleanCategoryList(db.categories.income, DEFAULT_BOT_CATEGORIES.income);
    db.categories.expense = cleanCategoryList(db.categories.expense, DEFAULT_BOT_CATEGORIES.expense);
    db.categories.invest = cleanCategoryList(db.categories.invest, DEFAULT_BOT_CATEGORIES.invest);
  }
  if (!Number.isFinite(Number(db.categoriesUpdatedAt))) {
    db.categoriesUpdatedAt = 0;
  }
  return db;
}

function syncCategoriesFromRemote(db, remote) {
  if (!remote || !remote.categories || typeof remote.categories !== 'object') {
    return false;
  }
  const remoteTs = Number(remote.categoriesUpdatedAt || remote.ts || 0);
  if (remoteTs < (db.categoriesUpdatedAt || 0)) {
    return false;
  }
  ensureCategories(db);
  db.categories = {
    income: cleanCategoryList(remote.categories.income, db.categories.income),
    expense: cleanCategoryList(remote.categories.expense, db.categories.expense),
    invest: cleanCategoryList(remote.categories.invest, db.categories.invest),
  };
  db.categoriesUpdatedAt = remoteTs;
  return true;
}

function ensureWallets(db) {
  if (!Array.isArray(db.wallets)) db.wallets = [];
  DEFAULT_WALLETS.forEach((dw) => {
    if (!db.wallets.some((w) => w.id === dw.id)) {
      db.wallets.push({ ...dw });
    }
  });
  return ensureCategories(db);
}

function loadDB() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(DB_FILE)) {
    try {
      return ensureWallets(JSON.parse(fs.readFileSync(DB_FILE, 'utf8')));
    } catch {
      console.warn('⚠️ Không đọc được database.json, khởi tạo lại.');
    }
  }
  return ensureWallets({
    users: {
      him: { name: 'Quốc Bảo', color: '#0EA5E9', role: 'Chồng' },
      her: { name: 'Hoàng Oanh', color: '#EC4899', role: 'Vợ' },
    },
    telegramUsers: {}, // { [telegramUserId]: 'him' | 'her' }
    wallets: [],
    deletedTxIds: [],
    transactions: [],
    lastCloudSyncSec: 0,
  });
}

function saveDB() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(DB_FILE, JSON.stringify(DB, null, 2), 'utf8');
}

function applyBalanceDelta(tx, sign = 1, wallets = DB.wallets) {
  const amt = Math.abs(Math.round(Number(tx.amount) || 0)) * sign;
  if (tx.kind === 't') {
    if (tx.wallet === tx.toWallet) return;
    const fromW = wallets.find((w) => w.id === tx.wallet);
    const toW = wallets.find((w) => w.id === tx.toWallet);
    if (fromW) fromW.balance -= amt;
    if (toW) toW.balance += amt;
    return;
  }
  const w = wallets.find((item) => item.id === tx.wallet);
  if (!w) return;
  w.balance += tx.kind === 'i' ? amt : -amt;
}

/**
 * Tính lại toàn bộ số dư 4 ví từ nguồn sự thật duy nhất (db.transactions),
 * ngăn chặn hoàn toàn tình trạng lệch số dư do đồng bộ 2 chiều hoặc ghi đè balance.
 */
function recalculateBalances(db) {
  ensureWallets(db);
  db.wallets.forEach((w) => {
    w.balance = 0;
  });
  for (const tx of db.transactions || []) {
    applyBalanceDelta(tx, 1, db.wallets);
  }
  return db.wallets;
}

async function broadcastToWebApp(extra = {}) {
  try {
    DB.updatedAt = Date.now();
    const payload = {
      _v: 2,
      deviceId: 'telegram_bot_' + Date.now().toString(36),
      ts: DB.updatedAt,
      familyCode: FAMILY_CODE,
      familyPin: FAMILY_PIN,
      users: DB.users,
      wallets: DB.wallets,
      deletedTxIds: (DB.deletedTxIds || []).slice(-200),
      transactions: (DB.transactions || []).slice(0, 100),
      ...extra,
    };
    const encrypted = encryptE2EE(payload);
    const res = await fetch(`https://ntfy.sh/${CLOUD_TOPIC}`, {
      method: 'POST',
      headers: { Title: 'ViDoiTelegramSync', Priority: 'default' },
      body: JSON.stringify(encrypted),
    });
    return res.ok;
  } catch (err) {
    console.warn('⚠️ Lỗi broadcast ntfy:', err.message);
    return false;
  }
}

async function pullFromWebApp() {
  try {
    const since = DB.lastCloudSyncSec > 60 ? String(DB.lastCloudSyncSec - 60) : '24h';
    const res = await fetch(`https://ntfy.sh/${CLOUD_TOPIC}/json?poll=1&since=${since}`);
    if (!res.ok) return false;
    const text = await res.text();
    let updated = false;
    for (const line of text.trim().split('\n').filter(Boolean)) {
      try {
        const ev = JSON.parse(line);
        if (!ev || ev.event !== 'message') continue;
        let rawMsg = ev.message || '';
        if (ev.attachment && ev.attachment.url) {
          const attRes = await fetch(ev.attachment.url);
          if (attRes.ok) rawMsg = await attRes.text();
        }
        if (!rawMsg) continue;
        let remote = JSON.parse(rawMsg);
        if (remote && remote._e2ee) remote = decryptE2EE(remote);
        if (!remote || remote._v !== 2 || String(remote.deviceId || '').startsWith('telegram_bot_')) {
          continue;
        }
        const resetTs = Number(remote.clearedAt || remote.ts || 0);
        const packetTs = Number(remote.ts || 0);
        // Nhận lệnh xóa trắng đồng bộ (_reset: true) từ WebApp
        if (remote._reset === true) {
          if (resetTs > (DB.clearedAt || 0)) {
            DB.clearedAt = resetTs;
            DB.transactions = [];
            DB.deletedTxIds = [];
            DB.wallets = DEFAULT_WALLETS.map((dw) => ({ ...dw, balance: 0, balanceUpdatedAt: resetTs }));
            updated = true;
          }
          continue;
        }
        if ((DB.clearedAt || 0) > 0 && packetTs <= DB.clearedAt) {
          continue;
        }
        if (Array.isArray(remote.deletedTxIds)) {
          const delSet = new Set([...(DB.deletedTxIds || []), ...remote.deletedTxIds.map(String)]);
          DB.deletedTxIds = Array.from(delSet).slice(-300);
          const before = DB.transactions.length;
          DB.transactions = DB.transactions.filter((t) => !delSet.has(String(t.id)));
          if (DB.transactions.length !== before) updated = true;
        }
        if (Array.isArray(remote.transactions)) {
          for (const rt of remote.transactions) {
            if (!rt || !rt.id) continue;
            const idStr = String(rt.id);
            if ((DB.deletedTxIds || []).includes(idStr)) continue;
            const idx = DB.transactions.findIndex((t) => String(t.id) === idStr);
            if (idx === -1 && !findDuplicateTx(rt, DB.transactions)) {
              DB.transactions.unshift(rt);
              updated = true;
            } else if (idx !== -1 && (rt.updatedAt || 0) > (DB.transactions[idx].updatedAt || 0)) {
              DB.transactions[idx] = { ...DB.transactions[idx], ...rt };
              updated = true;
            }
          }
        }
        if (Array.isArray(remote.wallets)) {
          remote.wallets.forEach((rw) => {
            const lw = DB.wallets.find((w) => w.id === rw.id);
            if (lw && (rw.balanceUpdatedAt || 0) > (lw.balanceUpdatedAt || 0)) {
              lw.balance = Number(rw.balance || 0);
              lw.balanceUpdatedAt = rw.balanceUpdatedAt;
              updated = true;
            }
          });
        }
        if (syncCategoriesFromRemote(DB, remote)) {
          updated = true;
        }
      } catch {
        // Ignore bad event
      }
    }
    DB.lastCloudSyncSec = Math.floor(Date.now() / 1000);
    if (updated) {
      recalculateBalances(DB);
      saveDB();
    }
    return updated;
  } catch {
    return false;
  }
}

// ============================================================================
// 4. PHÂN TÍCH TIN NHẮN & ẢNH BIẾN ĐỘNG SỐ DƯ (GEMINI VISION)
// ============================================================================
function parseAmountVN(text) {
  const s = String(text || '').toLowerCase().replace(/,/g, '.');
  const mTr = s.match(/(\d+(?:\.\d+)?)\s*(?:tr|triệu|trieu)(?:\s*(\d+))?/);
  if (mTr) {
    const base = parseFloat(mTr[1]) * 1_000_000;
    const sub = mTr[2] ? parseFloat('0.' + mTr[2]) * 1_000_000 : 0;
    return Math.round(base + sub);
  }
  const mK = s.match(/(\d+(?:\.\d+)?)\s*(?:k|nghin|nghìn)/);
  if (mK) return Math.round(parseFloat(mK[1]) * 1_000);

  const mRaw = s.match(/\b(\d{1,3}(?:[.\s]\d{3})+|\d{4,})\b/);
  if (mRaw) return parseInt(mRaw[1].replace(/[.\s]/g, ''), 10);
  return 0;
}

function guessCategory(title, kind) {
  const t = normalizeText(title);
  if (kind === 't') return 'Chuyển quỹ';
  if (kind === 'i') {
    if (/thuong|bonus/.test(t)) return 'Thưởng';
    if (/lai|co tuc/.test(t)) return 'Thu nhập thụ động';
    return 'Lương';
  }
  if (/cho|sieu thi|bach hoa|winmart|coop|big c/.test(t)) return 'Đi chợ';
  if (/dien|nuoc|internet|wifi|tien nha|hoa don|evn/.test(t)) return 'Hóa đơn';
  if (/xang|grab|be |taxi|gui xe|di lai/.test(t)) return 'Di chuyển';
  if (/con|sua|bim|hoc phi|truong/.test(t)) return 'Con cái';
  if (/tiet kiem|etf|chung khoan|vang|dau tu/.test(t)) return 'Tiết kiệm có kỳ hạn';
  if (/an |cf|cafe|ca phe|tra sua|quan|com|pho|bun/.test(t)) return 'Ăn uống';
  return 'Cá nhân';
}

function parseQuickText(text, senderRole) {
  const raw = text.trim();
  const norm = normalizeText(raw);
  const amt = parseAmountVN(raw);
  if (!amt) return null;

  // Chuyển tiền: "chuyển 5tr mb sang timo"
  if (/^(chuyen|ck)\s/.test(norm)) {
    const parts = norm.split(/\s+(?:sang|qua|den|->|to)\s+/);
    const fromW = resolveWalletFromContext({ caption: parts[0] || '', senderRole });
    const toW = resolveWalletFromContext({ caption: parts[1] || 'timo', senderRole });
    if (fromW !== toW) {
      return {
        kind: 't',
        amount: amt,
        title: `Chuyển ${getWalletName(DB.wallets, fromW)} → ${getWalletName(DB.wallets, toW)}`,
        category: 'Chuyển quỹ',
        wallet: fromW,
        toWallet: toW,
        who: senderRole,
      };
    }
  }

  const isIncome = /^(thu|luong|nhan tien|cong)\b/.test(norm);
  const kind = isIncome ? 'i' : 'e';
  const wallet = resolveWalletFromContext({ caption: raw, senderRole });
  const rawCategory = guessCategory(raw, kind);
  return {
    kind,
    amount: amt,
    title: raw.replace(/\d+(?:[.,]\d+)?\s*(?:tr|triệu|trieu|k|nghin|nghìn)?/gi, '').trim() || rawCategory,
    category: normalizeCategoryByRole(rawCategory, kind, senderRole),
    wallet,
    who: senderRole,
  };
}

async function analyzeBankScreenshot(imageBase64, mimeType, caption, senderRole) {
  if (!GEMINI_API_KEY) {
    throw new Error('Chưa cấu hình GEMINI_API_KEY trong file .env');
  }
  const now = new Date();
  const activeCats = ensureCategories(DB || {}).categories;
  const allCatList = Array.from(
    new Set([...activeCats.income, ...activeCats.expense, ...activeCats.invest])
  ).join(' | ');
  const prompt = `Bạn là trợ lý kế toán gia đình. Hãy đọc ảnh chụp màn hình BIẾN ĐỘNG SỐ DƯ hoặc HÓA ĐƠN ngân hàng Việt Nam (MB Bank, Timo/BVBank, Thẻ tín dụng).
Trả về ĐÚNG JSON thuần (không markdown), theo schema sau:
{
  "bank": "TIMO | MB | CREDIT | UNKNOWN",
  "accountTail": "9999 hoặc chuỗi rỗng",
  "items": [
    {
      "kind": "e hoặc i (e = trừ tiền/chi tiêu, i = cộng tiền/thu nhập)",
      "amount": 150000,
      "title": "Mô tả ngắn gọn nơi chi/người gửi",
      "category": "${allCatList}",
      "day": ${now.getDate()},
      "month": ${now.getMonth() + 1},
      "year": ${now.getFullYear()},
      "txTime": "HH:mm nếu có trong ảnh, ngược lại chuỗi rỗng",
      "refCode": "Mã giao dịch/FT/Trace nếu có trong ảnh, ngược lại chuỗi rỗng"
    }
  ]
}
Chú ý:
- Đọc ĐẦY ĐỦ tất cả giao dịch hiển thị trên ảnh, bỏ qua dòng số dư đầu/cuối.
- Phân biệt ngân hàng: Nếu ảnh có số tài khoản đuôi 9999 (vd 7580107939999), chữ MB / MBBank / MBCT thì BẮT BUỘC trả "bank": "MB" (KHÔNG trả "TIMO"). Chỉ trả "TIMO" khi ảnh hiện rõ chữ "Timo", "BVBank" hoặc "Bản Việt".`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(GEMINI_API_KEY)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: mimeType || 'image/jpeg', data: imageBase64 } },
          ],
        },
      ],
      generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini API HTTP ${res.status}`);
  const json = await res.json();
  const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
  const parsed = JSON.parse(rawText);

  const itemsTitles = Array.isArray(parsed.items)
    ? parsed.items.map((it) => String(it.title || '')).join(' ')
    : '';
  const bankNorm = normalizeText(`${parsed.bank || ''} ${parsed.accountTail || ''} ${itemsTitles}`);
  const hasExplicitTimo = /\b(timo|bvbank|ban viet)\b/.test(normalizeText(`${parsed.bank || ''} ${caption || ''}`));
  const hasMbHint = /\b(mb|mbbank|mb bank|mbct)\b/.test(bankNorm) || /9999/.test(bankNorm);
  const bankInfo = !hasExplicitTimo && hasMbHint
    ? `MB ${parsed.accountTail || '9999'}`
    : `${parsed.bank || ''} ${parsed.accountTail || ''}`;
  const wallet = resolveWalletFromContext({ bankText: bankInfo, caption, senderRole });

  const items = Array.isArray(parsed.items)
    ? parsed.items
        .map((it) => {
          const kind = it.kind === 'i' ? 'i' : 'e';
          const rawCat = String(it.category || guessCategory(it.title, kind)).trim();
          return {
            kind,
            amount: Math.abs(Math.round(Number(it.amount) || 0)),
            title: String(it.title || rawCat || 'Giao dịch ngân hàng').trim(),
            category: normalizeCategoryByRole(rawCat, kind, senderRole),
            day: Number(it.day) || now.getDate(),
            month: Number(it.month) || now.getMonth() + 1,
            year: Number(it.year) || now.getFullYear(),
            txTime: String(it.txTime || '').trim(),
            refCode: String(it.refCode || '').trim(),
            wallet,
            who: senderRole,
          };
        })
        .filter((it) => it.amount > 0)
    : [];

  return { bank: parsed.bank || 'UNKNOWN', accountTail: parsed.accountTail || '', wallet, items };
}

// ============================================================================
// 5. TELEGRAM API & XỬ LÝ TIN NHẮN
// ============================================================================
function formatVND(n) {
  return Math.abs(Math.round(Number(n) || 0)).toLocaleString('vi-VN') + ' ₫';
}

async function tg(method, body) {
  const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return res.json();
}

/**
 * Tự nhận diện người gửi Telegram:
 * - Hoàng Oanh -> 'her' (Vợ)
 * - Quốc Bảo   -> 'him' (Chồng)
 */
function detectRoleFromTelegramUser(from) {
  if (!from) return 'him';
  const raw = `${from.first_name || ''} ${from.last_name || ''} ${from.username || ''}`;
  const norm = normalizeText(raw);
  if (/(hoang oanh|\boanh\b)/.test(norm)) return 'her';
  if (/(quoc bao|\bbao\b)/.test(norm)) return 'him';
  return 'him';
}

function getRole(from) {
  const userId = from && from.id != null ? String(from.id) : '';
  if (userId && DB && DB.telegramUsers && DB.telegramUsers[userId]) {
    return DB.telegramUsers[userId];
  }
  const detected = detectRoleFromTelegramUser(from);
  if (userId && DB && DB.telegramUsers) {
    DB.telegramUsers[userId] = detected;
    saveDB();
  }
  return detected;
}

function buildPreviewText(bill) {
  const wName = getWalletName(DB.wallets, bill.wallet);
  const lines = [
    `🧾 <b>Phát hiện biến động số dư</b>`,
    `• Tài khoản phân loại: <b>${wName}</b>`,
    `• Người gửi: <b>${bill.who === 'her' ? 'Vợ (Hoàng Oanh)' : 'Chồng (Quốc Bảo)'}</b>`,
    `• Giao dịch mới hợp lệ: <b>${bill.validItems.length}</b>`,
  ];
  if (bill.duplicates.length > 0) {
    lines.push(`• 🛡 Đã tự bỏ qua trùng lặp: <b>${bill.duplicates.length}</b>`);
  }
  lines.push('');
  bill.validItems.forEach((it, idx) => {
    const sign = it.kind === 'i' ? '+' : '-';
    const meta = [it.txTime, it.refCode ? `Mã ${it.refCode}` : ''].filter(Boolean).join(' · ');
    lines.push(
      `${idx + 1}. ${sign}${formatVND(it.amount)} — <b>${it.title}</b> (${it.category})${meta ? `\n    <i>${meta}</i>` : ''}`
    );
  });
  return lines.join('\n');
}

function getCategoriesForItem(item, who, db = DB) {
  const cats = (db && db.categories) || DEFAULT_BOT_CATEGORIES;
  const incomeList = Array.isArray(cats.income) ? cats.income : DEFAULT_BOT_CATEGORIES.income;
  const expenseList = Array.isArray(cats.expense) ? cats.expense : DEFAULT_BOT_CATEGORIES.expense;
  const investList = Array.isArray(cats.invest) ? cats.invest : DEFAULT_BOT_CATEGORIES.invest;

  if (item && item.kind === 'i') {
    const primarySalary = who === 'her' ? 'Lương Vợ' : 'Lương Chồng';
    const otherSalary = who === 'her' ? 'Lương Chồng' : 'Lương Vợ';
    const orderedIncome = [
      ...incomeList.filter((c) => c === primarySalary),
      ...incomeList.filter((c) => c === otherSalary),
      ...incomeList.filter((c) => c !== primarySalary && c !== otherSalary),
    ];
    return cleanCategoryList([...orderedIncome, ...investList], DEFAULT_BOT_CATEGORIES.income);
  }
  return cleanCategoryList([...expenseList, ...investList], DEFAULT_BOT_CATEGORIES.expense);
}

function buildPreviewKeyboard(billKey, curWallet, itemCount = 0) {
  const walletButtons = DEFAULT_WALLETS.map((w) => ({
    text: (w.id === curWallet ? '✓ ' : '') + w.name.replace(' (*9999)', ''),
    callback_data: `sw:${billKey}:${w.id}`,
  }));
  const rows = [
    [
      { text: '✅ Xác nhận lưu', callback_data: `ok:${billKey}` },
      { text: '🗑 Hủy', callback_data: `no:${billKey}` },
    ],
  ];
  if (itemCount > 0) {
    rows.push([
      {
        text: itemCount === 1 ? '🏷 Chọn danh mục' : `🏷 Chọn danh mục từng khoản (${itemCount})`,
        callback_data: `cm:${billKey}:0`,
      },
    ]);
  }
  rows.push(walletButtons.slice(0, 2), walletButtons.slice(2, 4));
  return { inline_keyboard: rows };
}

function buildCategoryPickerText(bill, itemIdx) {
  const total = bill.validItems.length;
  const item = bill.validItems[itemIdx];
  const sign = item.kind === 'i' ? '+' : '-';
  const wName = getWalletName(DB ? DB.wallets : DEFAULT_WALLETS, bill.wallet);
  const ownerLabel = bill.who === 'her' ? 'Vợ (Hoàng Oanh)' : 'Chồng (Quốc Bảo)';
  const lines = [
    `🏷 <b>Chọn danh mục (${itemIdx + 1}/${total})</b>`,
    `• Tài khoản: <b>${wName}</b> · Ghi tên: <b>${ownerLabel}</b>`,
    `• Đang chọn: <b>${sign}${formatVND(item.amount)} — ${item.title}</b>`,
    `• Danh mục hiện tại: <b>${item.category}</b>`,
    '',
  ];
  bill.validItems.forEach((it, idx) => {
    const marker = idx === itemIdx ? '👉' : '  ';
    const s = it.kind === 'i' ? '+' : '-';
    lines.push(`${marker} ${idx + 1}. ${s}${formatVND(it.amount)} — ${it.title} [<b>${it.category}</b>]`);
  });
  return lines.join('\n');
}

function buildCategoryPickerKeyboard(billKey, bill, itemIdx) {
  const item = bill.validItems[itemIdx];
  const cats = getCategoriesForItem(item, bill.who);
  const rows = [];
  for (let i = 0; i < cats.length; i += 2) {
    const row = [];
    for (let j = i; j < Math.min(i + 2, cats.length); j++) {
      const cat = cats[j];
      row.push({
        text: (item.category === cat ? '✓ ' : '') + cat,
        callback_data: `sc:${billKey}:${itemIdx}:${j}`,
      });
    }
    rows.push(row);
  }
  if (bill.validItems.length > 1) {
    const navRow = [];
    if (itemIdx > 0) {
      navRow.push({ text: '⬅ Khoản trước', callback_data: `cm:${billKey}:${itemIdx - 1}` });
    }
    if (itemIdx < bill.validItems.length - 1) {
      navRow.push({ text: 'Khoản tiếp ➡', callback_data: `cm:${billKey}:${itemIdx + 1}` });
    }
    if (navRow.length > 0) rows.push(navRow);
  }
  rows.push([
    { text: '↩ Xem lại danh sách', callback_data: `bk:${billKey}` },
    { text: '✅ Xác nhận lưu', callback_data: `ok:${billKey}` },
  ]);
  return { inline_keyboard: rows };
}

async function handleUpdate(update) {
  if (update.callback_query) {
    const cq = update.callback_query;
    const data = String(cq.data || '');
    const chatId = cq.message?.chat?.id;
    const msgId = cq.message?.message_id;

    if (data.startsWith('no:')) {
      pendingBills.delete(data.slice(3));
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Đã hủy.' });
      await tg('editMessageText', { chat_id: chatId, message_id: msgId, text: '🗑 Đã hủy bản nháp biến động số dư.' });
      return;
    }

    if (data.startsWith('bk:')) {
      const billKey = data.slice(3);
      const bill = pendingBills.get(billKey);
      if (!bill) {
        await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Bản nháp đã hết hạn.' });
        return;
      }
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
      await tg('editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text: buildPreviewText(bill),
        parse_mode: 'HTML',
        reply_markup: buildPreviewKeyboard(billKey, bill.wallet, bill.validItems.length),
      });
      return;
    }

    if (data.startsWith('cm:')) {
      const [, billKey, idxRaw] = data.split(':');
      const bill = pendingBills.get(billKey);
      if (!bill || bill.validItems.length === 0) {
        await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Bản nháp đã hết hạn.' });
        return;
      }
      const itemIdx = Math.max(0, Math.min(bill.validItems.length - 1, parseInt(idxRaw, 10) || 0));
      await tg('answerCallbackQuery', { callback_query_id: cq.id });
      await tg('editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text: buildCategoryPickerText(bill, itemIdx),
        parse_mode: 'HTML',
        reply_markup: buildCategoryPickerKeyboard(billKey, bill, itemIdx),
      });
      return;
    }

    if (data.startsWith('sc:')) {
      const [, billKey, idxRaw, catIdxRaw] = data.split(':');
      const bill = pendingBills.get(billKey);
      if (!bill || bill.validItems.length === 0) {
        await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Bản nháp đã hết hạn.' });
        return;
      }
      const itemIdx = Math.max(0, Math.min(bill.validItems.length - 1, parseInt(idxRaw, 10) || 0));
      const catIdx = parseInt(catIdxRaw, 10);
      const cats = getCategoriesForItem(bill.validItems[itemIdx], bill.who);
      const chosen = Number.isInteger(catIdx) && cats[catIdx] ? cats[catIdx] : null;
      if (!chosen) {
        await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Danh mục không hợp lệ.' });
        return;
      }
      bill.validItems[itemIdx].category = chosen;
      const nextIdx = itemIdx + 1;
      await tg('answerCallbackQuery', {
        callback_query_id: cq.id,
        text: `Khoản ${itemIdx + 1}: ${chosen}`,
      });
      if (nextIdx < bill.validItems.length) {
        await tg('editMessageText', {
          chat_id: chatId,
          message_id: msgId,
          text: buildCategoryPickerText(bill, nextIdx),
          parse_mode: 'HTML',
          reply_markup: buildCategoryPickerKeyboard(billKey, bill, nextIdx),
        });
      } else {
        await tg('editMessageText', {
          chat_id: chatId,
          message_id: msgId,
          text: buildPreviewText(bill),
          parse_mode: 'HTML',
          reply_markup: buildPreviewKeyboard(billKey, bill.wallet, bill.validItems.length),
        });
      }
      return;
    }

    if (data.startsWith('sw:')) {
      const [, billKey, nextWallet] = data.split(':');
      const bill = pendingBills.get(billKey);
      if (!bill) {
        await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Bản nháp đã hết hạn.' });
        return;
      }
      bill.wallet = nextWallet;
      // Kiểm tra lại trùng lặp với tài khoản mới chọn
      const all = [...bill.validItems, ...bill.duplicates].map((it) => ({ ...it, wallet: nextWallet }));
      const validItems = [];
      const duplicates = [];
      for (const it of all) {
        if (findDuplicateTx(it, DB.transactions) || findDuplicateTx(it, validItems)) {
          duplicates.push(it);
        } else {
          validItems.push(it);
        }
      }
      bill.validItems = validItems;
      bill.duplicates = duplicates;
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: `Đã chuyển sang ${getWalletName(DB.wallets, nextWallet)}` });
      await tg('editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text: buildPreviewText(bill),
        parse_mode: 'HTML',
        reply_markup: buildPreviewKeyboard(billKey, bill.wallet, bill.validItems.length),
      });
      return;
    }

    if (data.startsWith('ok:')) {
      const billKey = data.slice(3);
      const bill = pendingBills.get(billKey);
      if (!bill) {
        await tg('answerCallbackQuery', { callback_query_id: cq.id, text: 'Bản nháp đã được xử lý hoặc hết hạn.' });
        return;
      }
      pendingBills.delete(billKey);
      await pullFromWebApp();
      const baseTs = Date.now();
      const saved = [];
      let skipped = bill.duplicates.length;

      for (let i = 0; i < bill.validItems.length; i++) {
        const it = {
          ...bill.validItems[i],
          wallet: bill.wallet,
          who: bill.who,
          category: normalizeCategoryByRole(
            bill.validItems[i].category,
            bill.validItems[i].kind,
            bill.who
          ),
        };
        if (findDuplicateTx(it, DB.transactions)) {
          skipped++;
          continue;
        }
        const tx = {
          id: baseTs + i,
          ...it,
          shared: bill.wallet === 'timo',
          updatedAt: baseTs + i,
        };
        applyBalanceDelta(tx, 1);
        DB.transactions.unshift(tx);
        saved.push(tx);
      }

      if (saved.length > 0) {
        saveDB();
        await broadcastToWebApp();
      }

      const ownerLabel = bill.who === 'her' ? 'Vợ (Hoàng Oanh)' : 'Chồng (Quốc Bảo)';
      await tg('answerCallbackQuery', { callback_query_id: cq.id, text: `Đã lưu ${saved.length} giao dịch!` });
      await tg('editMessageText', {
        chat_id: chatId,
        message_id: msgId,
        text:
          `✅ <b>Đã ghi sổ ${saved.length} giao dịch</b> vào <b>${getWalletName(DB.wallets, bill.wallet)}</b>` +
          `\n👤 Ghi tên: <b>${ownerLabel}</b>` +
          (skipped > 0 ? `\n🛡 Đã bỏ qua <b>${skipped}</b> giao dịch trùng lặp.` : '') +
          `\n☁️ Đã đồng bộ E2EE sang WebApp.`,
        parse_mode: 'HTML',
      });
      return;
    }
    return;
  }

  const msg = update.message;
  if (!msg) return;
  const chatId = msg.chat.id;
  const userId = msg.from?.id;
  const senderRole = getRole(msg.from);
  const text = (msg.text || '').trim();

  // Commands
  if (text.startsWith('/start') || text.startsWith('/help')) {
    return tg('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text:
        `<b>🤖 Bot Ví Đôi v2.0 — Phân loại 4 tài khoản</b>\n\n` +
        `1. Bot tự nhận diện tài khoản Telegram theo tên:\n` +
        `   • <b>Quốc Bảo</b> → MB Chồng (*9999)\n` +
        `   • <b>Hoàng Oanh</b> → MB Vợ (*9999)\n` +
        `   <i>(Có thể đổi thủ công bằng <code>/role chong</code> hoặc <code>/role vo</code>)</i>\n\n` +
        `2. <b>Gửi ảnh chụp biến động số dư</b> (Timo, MB *9999, Thẻ tín dụng) — Bot tự nhận diện, phân loại &amp; chống trùng 3 tầng!\n\n` +
        `3. <b>Ghi nhanh bằng tin nhắn:</b>\n` +
        `   • <code>cf 45k timo</code>\n` +
        `   • <code>đi chợ 250k mb</code>\n` +
        `   • <code>lương 30tr timo</code>\n` +
        `   • <code>chuyển 5tr mb sang timo</code>\n\n` +
        `Lệnh khác: <code>/vi</code> · <code>/backup</code>`,
    });
  }

  if (text.startsWith('/role')) {
    const arg = normalizeText(text.replace('/role', ''));
    const role = /(vo|her|oanh)/.test(arg) ? 'her' : 'him';
    DB.telegramUsers[String(userId)] = role;
    saveDB();
    return tg('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: `✅ Đã đặt vai trò của bạn là: <b>${role === 'her' ? 'Vợ (Hoàng Oanh)' : 'Chồng (Quốc Bảo)'}</b>`,
    });
  }

  if (text.startsWith('/vi') || text.startsWith('/sodu')) {
    await pullFromWebApp();
    recalculateBalances(DB);
    const total = DB.wallets.reduce((s, w) => s + (w.balance || 0), 0);
    const lines = DB.wallets.map((w) => `${w.icon} <b>${w.name}:</b> ${(w.balance || 0).toLocaleString('vi-VN')} ₫`);
    return tg('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: `💰 <b>Số dư 4 tài khoản</b>\n\n${lines.join('\n')}\n\n<b>Tổng cộng:</b> ${total.toLocaleString('vi-VN')} ₫`,
    });
  }

  if (text.startsWith('/backup')) {
    const buf = Buffer.from(JSON.stringify(DB, null, 2), 'utf8');
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    fd.append('caption', `Sao lưu Ví Đôi (${DB.transactions.length} giao dịch)`);
    fd.append('document', new Blob([buf], { type: 'application/json' }), `vidoi_backup_${new Date().toISOString().slice(0, 10)}.json`);
    await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendDocument`, { method: 'POST', body: fd });
    return;
  }

  if (text.startsWith('/danhmuc')) {
    await pullFromWebApp();
    ensureCategories(DB);
    const inc = DB.categories.income.join(', ') || '(trống)';
    const exp = DB.categories.expense.join(', ') || '(trống)';
    const inv = DB.categories.invest.join(', ') || '(trống)';
    return tg('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text:
        `🏷 <b>Danh mục đang đồng bộ từ WebApp</b>\n\n` +
        `💚 <b>Thu:</b> ${inc}\n\n` +
        `❤️ <b>Chi:</b> ${exp}\n\n` +
        `💙 <b>Đầu tư:</b> ${inv}`,
    });
  }

  if (text.startsWith('/dedup')) {
    await pullFromWebApp();
    const { unique, removed } = deduplicateTransactions(DB.transactions);
    if (removed.length === 0) {
      return tg('sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: `✅ <b>Không phát hiện giao dịch trùng lặp</b> trong ${DB.transactions.length} giao dịch hiện có.`,
      });
    }
    const delSet = new Set([...(DB.deletedTxIds || []), ...removed.map((t) => String(t.id))]);
    DB.deletedTxIds = Array.from(delSet).slice(-300);
    DB.transactions = unique;
    recalculateBalances(DB);
    saveDB();
    await broadcastToWebApp();
    const lines = removed.slice(0, 10).map((t) => `• ${formatDateKey(t)} ${t.txTime || ''} · ${formatVND(t.amount)} — ${t.title}`);
    return tg('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text:
        `🧹 <b>Đã xóa ${removed.length} giao dịch trùng lặp</b> và tính lại số dư 4 ví!\n\n` +
        `${lines.join('\n')}` +
        `\n\n☁️ Đã đồng bộ E2EE sang WebApp.`,
    });
  }

  if (text.startsWith('/clearall')) {
    const nowTs = Date.now();
    DB.clearedAt = nowTs;
    DB.transactions = [];
    DB.deletedTxIds = [];
    DB.wallets = DEFAULT_WALLETS.map((dw) => ({ ...dw, balance: 0, balanceUpdatedAt: nowTs }));
    saveDB();
    await broadcastToWebApp({ _reset: true, clearedAt: nowTs, ts: nowTs });
    return tg('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text: `🧹 <b>Đã xóa trắng toàn bộ dữ liệu (4 ví về 0 ₫)!</b>\n☁️ Đã phát lệnh đồng bộ xóa trắng sang WebApp.`,
    });
  }

  // Ảnh chụp biến động số dư
  if (Array.isArray(msg.photo) && msg.photo.length > 0) {
    await pullFromWebApp();
    const best = msg.photo[msg.photo.length - 1];
    const fileInfo = await tg('getFile', { file_id: best.file_id });
    if (!fileInfo.ok) {
      return tg('sendMessage', { chat_id: chatId, text: '❌ Không tải được ảnh từ Telegram.' });
    }
    const imgRes = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${fileInfo.result.file_path}`);
    const base64 = Buffer.from(await imgRes.arrayBuffer()).toString('base64');

    try {
      const result = await analyzeBankScreenshot(base64, 'image/jpeg', msg.caption || '', senderRole);
      if (result.items.length === 0) {
        return tg('sendMessage', { chat_id: chatId, text: '⚠️ Không tìm thấy giao dịch nào rõ ràng trong ảnh.' });
      }
      const validItems = [];
      const duplicates = [];
      for (const it of result.items) {
        if (findDuplicateTx(it, DB.transactions) || findDuplicateTx(it, validItems)) {
          duplicates.push(it);
        } else {
          validItems.push(it);
        }
      }

      if (validItems.length === 0) {
        return tg('sendMessage', {
          chat_id: chatId,
          parse_mode: 'HTML',
          text: `🛡 <b>Tất cả ${duplicates.length} giao dịch trong ảnh đều đã có trong sổ (${getWalletName(DB.wallets, result.wallet)}).</b>\nKhông ghi lại để tránh trùng lặp!`,
        });
      }

      const billKey = Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const bill = {
        wallet: result.wallet,
        who: senderRole,
        validItems,
        duplicates,
      };
      pendingBills.set(billKey, bill);

      return tg('sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: buildPreviewText(bill),
        reply_markup: buildPreviewKeyboard(billKey, bill.wallet, bill.validItems.length),
      });
    } catch (err) {
      return tg('sendMessage', { chat_id: chatId, text: `❌ Lỗi đọc ảnh AI: ${err.message}` });
    }
  }

  // Ghi nhanh bằng tin nhắn text
  if (text && !text.startsWith('/')) {
    const parsed = parseQuickText(text, senderRole);
    if (!parsed) return;
    await pullFromWebApp();
    const now = new Date();
    const curTs = Date.now();
    const tx = {
      id: curTs,
      day: now.getDate(),
      month: now.getMonth() + 1,
      year: now.getFullYear(),
      txTime: `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`,
      ...parsed,
      shared: parsed.wallet === 'timo',
      updatedAt: curTs,
    };
    if (findDuplicateTx(tx, DB.transactions)) {
      return tg('sendMessage', {
        chat_id: chatId,
        parse_mode: 'HTML',
        text: `🛡 Giao dịch <b>${tx.title} (${formatVND(tx.amount)})</b> đã trùng trong sổ — bỏ qua!`,
      });
    }
    applyBalanceDelta(tx, 1);
    DB.transactions.unshift(tx);
    saveDB();
    await broadcastToWebApp();
    return tg('sendMessage', {
      chat_id: chatId,
      parse_mode: 'HTML',
      text:
        `✅ <b>${tx.kind === 'i' ? '+' : tx.kind === 't' ? '🔄 ' : '-'}${formatVND(tx.amount)}</b> — ${tx.title}\n` +
        `• Tài khoản: <b>${getWalletName(DB.wallets, tx.wallet)}</b>${tx.toWallet ? ` → <b>${getWalletName(DB.wallets, tx.toWallet)}</b>` : ''}\n` +
        `• Danh mục: ${tx.category} · ${tx.who === 'her' ? 'Vợ' : 'Chồng'}`,
    });
  }
}

async function main() {
  if (!BOT_TOKEN) {
    console.error('❌ Thiếu TELEGRAM_BOT_TOKEN trong .env');
    process.exit(1);
  }
  DB = loadDB();
  saveDB();
  console.log(`🤖 Ví Đôi Bot v2.0 đã khởi động | Family: ${FAMILY_CODE} | Topic: ${CLOUD_TOPIC}`);

  let offset = 0;
  setInterval(() => {
    void pullFromWebApp();
  }, 30000);

  while (true) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/getUpdates?offset=${offset + 1}&timeout=30`);
      const data = await res.json();
      if (data.ok && Array.isArray(data.result)) {
        for (const u of data.result) {
          offset = Math.max(offset, u.update_id);
          await handleUpdate(u);
        }
      }
    } catch (err) {
      console.warn('Polling error:', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

// Export helpers để kiểm thử tự động
module.exports = {
  DEFAULT_WALLETS,
  DEFAULT_BOT_CATEGORIES,
  hashSecretTopic,
  detectRoleFromTelegramUser,
  resolveWalletFromContext,
  normalizeCategoryByRole,
  syncCategoriesFromRemote,
  getCategoriesForItem,
  buildCategoryPickerKeyboard,
  findDuplicateTx,
  areTitlesSimilar,
  deduplicateTransactions,
  recalculateBalances,
  normalizeText,
  encryptE2EE,
  decryptE2EE,
};

if (require.main === module) {
  void main();
}
