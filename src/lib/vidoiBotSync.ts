import { FundItem, FundOwner, Transaction } from '../types/finance';
import { getTodayISO } from '../utils/period';

export interface BotWallet {
  id: string;
  name: string;
  icon?: string;
  balance: number;
  owner?: 'him' | 'her' | 'S' | string;
  color?: string;
  balanceUpdatedAt?: number;
}

export interface BotTransaction {
  id: string | number;
  day?: number;
  month?: number;
  year?: number;
  icon?: string;
  title?: string;
  category?: string;
  amount: number;
  who?: 'him' | 'her' | string;
  shared?: boolean;
  wallet: string;
  toWallet?: string;
  kind?: 'e' | 'i' | 't' | string;
  note?: string;
  refCode?: string;
  txTime?: string;
  updatedAt?: number;
}

export interface BotPayloadV2 {
  _v: 2;
  _reset?: boolean;
  clearedAt?: number;
  deviceId: string;
  ts: number;
  familyCode: string;
  familyPin: string;
  users?: {
    him?: { name: string; color: string; role: string };
    her?: { name: string; color: string; role: string };
  };
  wallets: BotWallet[];
  categories?: {
    income: string[];
    expense: string[];
    invest: string[];
  };
  categoriesUpdatedAt?: number;
  deletedTxIds: (string | number)[];
  transactions: BotTransaction[];
}

export interface E2EEPacket {
  _e2ee: 1;
  code: string;
  iv: string;
  cipher: string;
  ts: number;
}

/**
 * Thuật toán sinh topic bí mật trùng khớp 100% với `telegram-bot/bot.js`
 * (repo `quocbaoaa-oss/video`).
 */
export function hashSecretTopic(code: string, pin: string): string {
  const normalizedCode = code.trim().toUpperCase();
  const str = `BAO_OANH_SECRET_${normalizedCode}_${pin.trim()}_v2`;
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

export function getBotCloudTopic(code: string, pin: string): string {
  return `vidoi_bo_priv_${hashSecretTopic(code, pin)}`;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function deriveBotE2EEKey(code: string, pin: string): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const normalizedCode = code.trim().toUpperCase();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(pin.trim()),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: enc.encode(`ViDoi_E2EE_${normalizedCode}`),
      iterations: 100000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptBotE2EE(
  dataObj: BotPayloadV2,
  code: string,
  pin: string
): Promise<E2EEPacket> {
  const key = await deriveBotE2EEKey(code, pin);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(dataObj));
  const encryptedBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);
  // Web Crypto AES-GCM tự động nối authTag 16 bytes ở cuối giống hệt Node `bot.js`
  return {
    _e2ee: 1,
    code: code.trim().toUpperCase(),
    iv: bytesToBase64(iv),
    cipher: bytesToBase64(new Uint8Array(encryptedBuf)),
    ts: Date.now(),
  };
}

export async function decryptBotE2EE(
  packet: unknown,
  code: string,
  pin: string
): Promise<BotPayloadV2 | null> {
  if (!packet || typeof packet !== 'object') return null;
  const p = packet as Partial<E2EEPacket> & Partial<BotPayloadV2>;
  if (!p._e2ee || !p.cipher || !p.iv) {
    return p._v === 2 ? (p as BotPayloadV2) : null;
  }
  try {
    const key = await deriveBotE2EEKey(code, pin);
    const iv = base64ToBytes(p.iv);
    const fullCipher = base64ToBytes(p.cipher);
    if (fullCipher.byteLength <= 16) return null;
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: iv as BufferSource },
      key,
      fullCipher as BufferSource
    );
    const text = new TextDecoder().decode(decrypted);
    const parsed = JSON.parse(text) as BotPayloadV2;
    return parsed && parsed._v === 2 ? parsed : null;
  } catch {
    return null;
  }
}

export function botWalletToFund(bw: BotWallet): FundItem {
  const owner: FundOwner =
    bw.owner === 'her' ? 'wife' : bw.owner === 'him' ? 'husband' : 'shared';
  const bal = Math.round(Number(bw.balance ?? 0));
  return {
    id: bw.id,
    name: bw.name || bw.id,
    owner,
    balance: bal,
    openingBalance: 0,
  };
}

export function fundToBotWallet(f: FundItem, ts: number): BotWallet {
  const owner = f.owner === 'wife' ? 'her' : f.owner === 'husband' ? 'him' : 'S';
  const color =
    f.owner === 'wife'
      ? '#EC4899,#f9a8d4'
      : f.owner === 'husband'
        ? '#0066FF,#38bdf8'
        : '#10B981,#14b8a6';
  return {
    id: f.id,
    name: f.name,
    icon: f.owner === 'wife' ? '📱' : f.owner === 'husband' ? '🏦' : '💰',
    balance: Math.round(f.balance),
    owner,
    color,
    balanceUpdatedAt: ts,
  };
}

function pad2(n: number): string {
  return String(Math.max(1, Math.min(31, Math.floor(n)))).padStart(2, '0');
}

export function normalizeBotCategory(
  rawCategory: string,
  type: Transaction['type'],
  who: 'Chồng' | 'Vợ',
  title?: string
): string {
  if (type === 'transfer') return 'Chuyển quỹ';

  const raw = String(rawCategory ?? '').trim();
  const c = raw.toLowerCase();
  const t = String(title ?? '').toLowerCase();

  if (type === 'income') {
    if (c.includes('lương') || c.includes('luong') || c.includes('thưởng') || c.includes('thuong')) {
      if (t.includes('thưởng') || t.includes('thuong') || (c.includes('thưởng') && !c.includes('lương'))) {
        return 'Thưởng';
      }
      if (c.includes('vợ') || /\bvo\b/.test(c)) return 'Lương Vợ';
      if (c.includes('chồng') || /\bchong\b/.test(c)) return 'Lương Chồng';
      return who === 'Vợ' ? 'Lương Vợ' : 'Lương Chồng';
    }
    if (c.includes('thụ động') || c.includes('lãi') || c.includes('cổ tức')) return 'Thu nhập thụ động';
    return raw || 'Thu khác';
  }

  if (type === 'invest') {
    if (c.includes('tiết kiệm') || c.includes('tiet kiem')) return 'Tiết kiệm có kỳ hạn';
    if (c.includes('etf') || c.includes('chứng khoán') || c.includes('chung khoan')) return 'Chứng khoán / ETF';
    if (c.includes('vàng') || c.includes('vang')) return 'Vàng tích lũy';
    if (c.includes('quỹ mở') || c.includes('quy mo')) return 'Quỹ mở';
    return raw || 'Tiết kiệm có kỳ hạn';
  }

  // Expense mapping
  if (c.includes('chợ') || c.includes('siêu thị') || c.includes('bách hóa') || c.includes('cho')) {
    return 'Đi chợ';
  }
  if (c.includes('đi lại') || c.includes('di chuyển') || c.includes('xăng') || c.includes('grab') || c.includes('xe')) {
    return 'Di chuyển';
  }
  if (c.includes('hóa đơn') || c.includes('nhà cửa') || c.includes('điện') || c.includes('nước') || c.includes('internet') || c.includes('tiện ích')) {
    return 'Hóa đơn';
  }
  if (c.includes('ăn uống') || c.includes('cà phê') || c.includes('cafe') || c.includes('cf') || c.includes('ăn')) {
    return 'Ăn uống';
  }
  if (c.includes('con cái') || c.includes('học') || c.includes('sữa') || c.includes('bỉm')) {
    return 'Con cái';
  }
  if (c.includes('cá nhân') || c.includes('mua sắm') || c.includes('giải trí')) {
    return 'Cá nhân';
  }
  return raw || 'Cá nhân';
}

export function normalizeTxTitle(str: string): string {
  return String(str ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeRefCode(ref?: string): string {
  return String(ref ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function parseTimeToMinutes(t?: string): number | null {
  const m = String(t ?? '').trim().match(/^(\d{1,2}):(\d{2})/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h < 0 || h > 23 || min < 0 || min > 59) {
    return null;
  }
  return h * 60 + min;
}

/**
 * Chuẩn hóa chuỗi chống sai khác OCR (bỏ dấu, gộp O->0, I/L->1 trong mã/số).
 */
export function normalizeOcrText(str: string): string {
  return normalizeTxTitle(str)
    .split(' ')
    .filter(Boolean)
    .map((tok) => (/\d/.test(tok) || tok.length >= 8 ? tok.replace(/o/g, '0').replace(/[il]/g, '1') : tok))
    .join(' ');
}

export function areTitlesSimilar(a: string, b: string): boolean {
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
 * Kiểm tra giao dịch trùng lặp 4 tầng (khớp 100% với `telegram-bot/bot.js`):
 * 1. Trùng ID hoặc refCode chuẩn hóa (len >= 6) — xuyên ví
 * 2. Cùng (date + type + amount) + txTime lệch <= 1 phút + (cùng ví | cùng người | nội dung tương đồng)
 * 3. Cùng (date + type + amount) + nội dung tương đồng (chịu lỗi OCR) + (cùng ví | cùng người)
 * 4. Cùng (wallet + date + type + amount) khi ít nhất 1 bên thiếu giờ/tiêu đề rõ ràng
 */
export function isDuplicateTx(candidate: Transaction, existingList: Transaction[]): boolean {
  const cWallet = candidate.wallet.trim().toLowerCase();
  const cWho = candidate.who.trim().toLowerCase();
  const cRef = normalizeRefCode(candidate.refCode);
  const cAmt = Math.abs(Math.round(candidate.amount));
  const cMin = parseTimeToMinutes(candidate.txTime);
  const cTitleNorm = normalizeOcrText(candidate.title);

  if (cAmt <= 0) return false;

  return existingList.some((ex) => {
    if (ex.id === candidate.id) return true;

    const eRef = normalizeRefCode(ex.refCode);
    if (cRef.length >= 6 && eRef.length >= 6 && cRef === eRef) return true;

    const eAmt = Math.abs(Math.round(ex.amount));
    if (ex.date !== candidate.date || ex.type !== candidate.type || eAmt !== cAmt) {
      return false;
    }

    const eWallet = ex.wallet.trim().toLowerCase();
    const eWho = ex.who.trim().toLowerCase();
    const sameWallet = cWallet !== '' && eWallet !== '' && cWallet === eWallet;
    const sameWho = cWho !== '' && eWho !== '' && cWho === eWho;

    const eMin = parseTimeToMinutes(ex.txTime);
    const timeClose = cMin !== null && eMin !== null && Math.abs(cMin - eMin) <= 1;
    const titleSimilar = areTitlesSimilar(candidate.title, ex.title);

    if (timeClose && (sameWallet || sameWho || titleSimilar)) return true;
    if (titleSimilar && (sameWallet || sameWho)) return true;

    const eTitleNorm = normalizeOcrText(ex.title);
    const weakMeta = cMin === null || eMin === null || !cTitleNorm || !eTitleNorm;
    if (sameWallet && weakMeta && (cTitleNorm === '' || eTitleNorm === '')) return true;

    return false;
  });
}

/**
 * Quét & loại bỏ giao dịch trùng lặp trong mảng giao dịch của WebApp.
 * Ưu tiên giữ lại bản có refCode / txTime rõ hơn và ví cụ thể hơn.
 */
export function deduplicateAppTransactions(
  transactions: Transaction[]
): { unique: Transaction[]; removedIds: string[] } {
  const score = (t: Transaction) => {
    let s = 0;
    if (normalizeRefCode(t.refCode).length >= 6) s += 4;
    if (parseTimeToMinutes(t.txTime) !== null) s += 2;
    if (!t.wallet.toLowerCase().includes('timo')) s += 1;
    return s;
  };
  const ranked = [...transactions].sort(
    (a, b) => score(b) - score(a) || b.date.localeCompare(a.date) || a.id.localeCompare(b.id)
  );
  const unique: Transaction[] = [];
  const removedIds: string[] = [];
  for (const tx of ranked) {
    if (isDuplicateTx(tx, unique)) {
      removedIds.push(tx.id);
    } else {
      unique.push(tx);
    }
  }
  unique.sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id));
  return { unique, removedIds };
}

export function botTxToAppTx(
  bt: BotTransaction,
  walletNameById: Map<string, string>
): Transaction {
  const fallbackDate = getTodayISO();
  const date =
    bt.year && bt.month && bt.day
      ? `${bt.year}-${pad2(bt.month)}-${pad2(bt.day)}`
      : fallbackDate;

  const catLower = String(bt.category ?? '').toLowerCase();
  const isInvestCat =
    catLower.includes('đầu tư') ||
    catLower.includes('dau tu') ||
    catLower.includes('tiết kiệm') ||
    catLower.includes('tiet kiem') ||
    catLower.includes('chứng khoán') ||
    catLower.includes('chung khoan') ||
    catLower.includes('etf') ||
    catLower.includes('vàng tích lũy') ||
    catLower.includes('vang tich luy') ||
    catLower.includes('quỹ mở') ||
    catLower.includes('quy mo');

  const type: Transaction['type'] =
    bt.kind === 't'
      ? 'transfer'
      : isInvestCat && (bt.kind === 'e' || bt.kind === 'i')
        ? 'invest'
        : bt.kind === 'i'
          ? 'income'
          : 'expense';

  const investDirection: Transaction['investDirection'] =
    type === 'invest' ? (bt.kind === 'i' ? 'out' : 'in') : undefined;

  const absAmt = Math.abs(Math.round(Number(bt.amount ?? 0)));
  const amount =
    type === 'income' || type === 'transfer' || investDirection === 'out'
      ? absAmt
      : -absAmt;

  const who: 'Chồng' | 'Vợ' = bt.who === 'her' ? 'Vợ' : 'Chồng';
  const title = String(bt.title || bt.category || 'Giao dịch từ Bot');
  const category = normalizeBotCategory(bt.category ?? '', type, who, title);

  const walletName = walletNameById.get(bt.wallet) ?? bt.wallet;
  const toWalletName = bt.toWallet
    ? walletNameById.get(bt.toWallet) ?? bt.toWallet
    : undefined;

  return {
    id: String(bt.id),
    type,
    investDirection,
    title,
    category,
    amount,
    who,
    wallet: walletName,
    toWallet: type === 'transfer' ? toWalletName : undefined,
    date,
    reimburse: false,
    reimbursed: false,
    refCode: bt.refCode ? String(bt.refCode).trim() : undefined,
    txTime: bt.txTime ? String(bt.txTime).trim() : undefined,
    updatedAt: Number(bt.updatedAt) || Date.now(),
  };
}

export function appTxToBotTx(
  tx: Transaction,
  walletIdByName: Map<string, string>,
  fallbackTs: number
): BotTransaction {
  const parts = (tx.date || getTodayISO()).split('-').map(Number);
  const year = parts[0] || new Date().getFullYear();
  const month = parts[1] || new Date().getMonth() + 1;
  const day = parts[2] || new Date().getDate();

  const kind: BotTransaction['kind'] =
    tx.type === 'transfer'
      ? 't'
      : tx.type === 'income' || (tx.type === 'invest' && tx.investDirection === 'out')
        ? 'i'
        : 'e';

  const numericId = /^\d+$/.test(tx.id) ? Number(tx.id) : fallbackTs;
  const walletId = walletIdByName.get(tx.wallet) ?? tx.wallet;
  const toWalletId = tx.toWallet ? walletIdByName.get(tx.toWallet) ?? tx.toWallet : undefined;

  return {
    id: /^\d+$/.test(tx.id) ? numericId : tx.id,
    day,
    month,
    year,
    icon: tx.type === 'income' ? '💰' : tx.type === 'transfer' ? '🔄' : tx.type === 'invest' ? '📈' : '🧾',
    title: tx.title,
    category: tx.category,
    amount: Math.abs(Math.round(tx.amount)),
    who: tx.who === 'Vợ' ? 'her' : 'him',
    shared: !tx.wallet.toLowerCase().includes('riêng'),
    wallet: walletId,
    ...(kind === 't' && toWalletId ? { toWallet: toWalletId } : {}),
    kind,
    note: tx.title,
    ...(tx.refCode ? { refCode: tx.refCode } : {}),
    ...(tx.txTime ? { txTime: tx.txTime } : {}),
    updatedAt: tx.updatedAt ?? fallbackTs,
  };
}

export interface NtfyEventLine {
  event?: string;
  message?: string;
  time?: number;
  attachment?: { url?: string };
}

export async function fetchBotEvents(
  topic: string,
  since: string
): Promise<unknown[]> {
  const res = await fetch(
    `https://ntfy.sh/${encodeURIComponent(topic)}/json?poll=1&since=${encodeURIComponent(since)}`,
    { cache: 'no-store' }
  );
  if (!res.ok) {
    throw new Error(`ntfy.sh HTTP ${res.status}`);
  }
  const text = await res.text();
  const lines = text.trim().split('\n').filter(Boolean);
  const packets: unknown[] = [];

  for (const line of lines) {
    try {
      const ev = JSON.parse(line) as NtfyEventLine;
      if (!ev || ev.event !== 'message') continue;
      let rawMsg = ev.message ?? '';
      if (ev.attachment?.url) {
        const attRes = await fetch(ev.attachment.url, { cache: 'no-store' });
        if (attRes.ok) rawMsg = await attRes.text();
      }
      if (!rawMsg) continue;
      packets.push(JSON.parse(rawMsg));
    } catch {
      // Skip malformed line
    }
  }
  return packets;
}

export async function publishToBot(
  topic: string,
  encryptedPacket: E2EEPacket
): Promise<boolean> {
  const res = await fetch(`https://ntfy.sh/${encodeURIComponent(topic)}`, {
    method: 'POST',
    headers: {
      Title: 'ViDoiWebAppSync',
      Priority: 'default',
    },
    body: JSON.stringify(encryptedPacket),
  });
  return res.ok;
}
