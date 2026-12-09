/* ══ 📦 Store Usage — วัสดุสิ้นเปลือง + PPE (สโตร์กลาง → ตัดตาม Cost Center) · สูตรกลางที่เดียว (2026-12-04) ══
   pure ทั้งไฟล์ (ไม่แตะ DB) · หน้าจอ/ใบพิมพ์/RPC ฝั่งจอเรียกจากที่นี่ **ห้ามคิดซ้ำในหน้า**
   📄 docs/modules/store-usage.md

   ใบจองล่วงหน้า 1 เดือน (คำสั่ง user 04/12): หน่วยงานจองยอดที่จะใช้เดือนหน้า ⇒ สโตร์รวมยอดทุก CC
   ไปสั่งของเข้ามาเติมให้พอดีกับความต้องการ
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

/** วันปิดรับจองตั้งต้น (ของเดือนปัจจุบัน) — ค่าจริงจะอ่านจากตั้งค่าของโมดูลเมื่อมีตาราง · ส่งค่าเองได้เสมอ */
// 04/12: ตามไฟล์จริงของสโตร์ "จองผ่านระบบ 01 - 07 <M> ( Usage รับเข้าเดือน <M+1> )" ⇒ จองวันที่ 1–7 ของเดือน M = ของเข้าเดือน M+1
export const DEFAULT_CUTOFF_DAY = 7;

const pad2 = (n) => String(n).padStart(2, '0');
/** 'YYYY-MM' + n เดือน · แกะไม่ออก = null */
export function addMonthsKey(monthKey, n) {
  const m = /^(\d{4})-(\d{2})$/.exec(String(monthKey || ''));
  if (!m) return null;
  const idx = Number(m[1]) * 12 + (Number(m[2]) - 1) + Number(n || 0);
  return `${Math.floor(idx / 12)}-${pad2((idx % 12) + 1)}`;
}

/**
 * รอบจองที่ "เปิดรับอยู่" ณ วันทำงาน `workDate` ('YYYY-MM-DD' · ส่ง getWorkDate() เข้ามา — ไม่อ่านนาฬิกาเอง)
 * กติกา: จองของ "เดือนหน้า" ได้ถึงวันที่ `cutoffDay` ของเดือนนี้ · เลยวันปิดรับ = รอบที่เปิดคือเดือนถัดไปอีก 1
 *   (เดือนหน้าที่ปิดไปแล้ว ยังจองเพิ่มได้แบบ "จองช้า" ต้องใส่เหตุผล — ตัดสินที่ `isLateBooking`)
 * คืน { month, deadline, daysLeft } · แกะวันไม่ออก = null
 */
export function bookingWindow(workDate, cutoffDay = DEFAULT_CUTOFF_DAY) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(workDate || ''));
  if (!m) return null;
  const cut = Math.min(28, Math.max(1, Number(cutoffDay) || DEFAULT_CUTOFF_DAY));
  const thisMonth = `${m[1]}-${m[2]}`;
  const afterCut = Number(m[3]) > cut;
  const deadlineMonth = afterCut ? addMonthsKey(thisMonth, 1) : thisMonth;
  const deadline = `${deadlineMonth}-${pad2(cut)}`;
  const daysLeft = Math.round((Date.parse(`${deadline}T00:00:00Z`) - Date.parse(`${workDate}T00:00:00Z`)) / 86400000);
  return { month: addMonthsKey(deadlineMonth, 1), deadline, daysLeft };
}

/** จองของเดือน `month` ณ วัน `workDate` เป็น "จองช้า" ไหม (เลยวันปิดรับของเดือนนั้นแล้ว) */
export function isLateBooking(month, workDate, cutoffDay = DEFAULT_CUTOFF_DAY) {
  const prev = addMonthsKey(month, -1);
  if (!prev || !/^\d{4}-\d{2}-\d{2}$/.test(String(workDate || ''))) return false;
  return String(workDate) > `${prev}-${pad2(Math.min(28, Math.max(1, Number(cutoffDay) || DEFAULT_CUTOFF_DAY)))}`;
}

/** เกณฑ์เตือน "จองต่างจากที่ใช้จริงมาก" — เตือนให้ใส่เหตุผล ไม่บล็อก */
export const BOOK_VS_USE = { high: 1.5, low: 0.5 };

/**
 * เทียบยอดจองกับยอดใช้จริงเฉลี่ย
 * คืน 'no_history' (ไม่มีประวัติ — ห้ามตีเป็น 0) · 'high' · 'low' · 'ok' · null (ยังไม่กรอก)
 */
export function bookingFlag(booked, avgUse) {
  if (booked === '' || booked == null || !Number.isFinite(Number(booked))) return null;
  if (avgUse == null || !Number.isFinite(Number(avgUse))) return 'no_history';
  const b = Number(booked); const a = Number(avgUse);
  if (a <= 0) return b > 0 ? 'high' : 'ok';
  if (b > a * BOOK_VS_USE.high) return 'high';
  if (b < a * BOOK_VS_USE.low) return 'low';
  return 'ok';
}

/**
 * จำนวนที่ควรสั่ง = ยอดจองรวม + Safety (Min) − คงคลัง − PR ค้างรับ · ปัดขึ้นตามขนาดแพ็ค
 * ไม่รู้คงคลัง (null) = null (ห้ามเดา 0 — สั่งเกินทั้งก้อน)
 */
export function suggestOrderQty({ booked, minQty, stock, onOrder, packQty } = {}) {
  if (stock == null || !Number.isFinite(Number(stock))) return null;
  const need = (Number(booked) || 0) + (Number(minQty) || 0) - Number(stock) - (Number(onOrder) || 0);
  if (need <= 0) return 0;
  const pack = Number(packQty) > 1 ? Number(packQty) : 1;
  return Math.ceil(need / pack) * pack;
}

/**
 * ใบ "รายการสั่งซื้อ Asset Usage" รายแผนก (ถอดจากใบจริง JIG Maintenance ธ.ค. 2569 · 04/12)
 * แผนกถือของเองตาม MAX/MIN ⇒ จำนวนที่เสนอ = เติมให้ถึง MAX (MAX − คงเหลือ) · ไม่ติดลบ
 * ไม่รู้คงเหลือ/MAX = null (ให้คนกรอกเอง ห้ามเดา)
 */
export function topUpQty({ max, onHand } = {}) {
  if (max == null || onHand == null || !Number.isFinite(Number(max)) || !Number.isFinite(Number(onHand))) return null;
  return Math.max(0, Number(max) - Number(onHand));
}

/**
 * สถานะรายบรรทัดของใบสั่ง Asset Usage — คงเหลือหลังรับ = คงเหลือ + จำนวนสั่ง (ตามคอลัมน์ใบจริง)
 * คืน { after, flag } · flag: 'over_max' (ต้องใส่เหตุผล) · 'under_min' (สั่งแล้วยังต่ำกว่า MIN) · 'ok' · null
 */
export function usageLineState({ max, min, onHand, qty } = {}) {
  if (qty === '' || qty == null || !Number.isFinite(Number(qty))) return { after: null, flag: null };
  if (onHand == null || !Number.isFinite(Number(onHand))) return { after: null, flag: null };
  const after = Number(onHand) + Number(qty);
  if (max != null && Number(max) > 0 && after > Number(max)) return { after, flag: 'over_max' };
  if (min != null && after < Number(min)) return { after, flag: 'under_min' };
  return { after, flag: 'ok' };
}

/** เทียบยอดรวมกับงบเดือน · ไม่มีงบ = 'no_budget' (ห้ามตีเป็นงบ 0) · คืน { pct, state: ok|near|over|no_budget } */
export function budgetState(total, budget) {
  if (budget == null || !Number.isFinite(Number(budget)) || Number(budget) <= 0) return { pct: null, state: 'no_budget' };
  const pct = (Number(total) || 0) / Number(budget);
  return { pct, state: pct > 1 ? 'over' : pct >= 0.9 ? 'near' : 'ok' };
}

/**
 * สถานะสต็อกแผนก — ถอดจากสูตรคอลัมน์ Status ของไฟล์ "Stock Usage" ที่สโตร์ใช้จริง (04/12) **ลำดับเช็คตรงสูตรเป๊ะ**:
 *   IF(ยอด="", "", IF(ยอด>MAX,"Over", IF(ยอด=0,"Short", IF(ยอด<MIN,"Risk", IF(ยอด=MIN,"Wait PR","Normal")))))
 * ยอด = คงเหลือต้นเดือนถัดไป (= สั่งซื้อเดือนนี้ + คงเหลือหลังเบิก) · ไม่รู้ยอด = null (ห้ามตีเป็น Short)
 */
export const STOCK_STATUS = Object.freeze(['over', 'short', 'risk', 'wait_pr', 'normal']);
/** 🏷️ ป้าย + โทนของสถานะสต็อก — **ที่เดียวของโมดูล** (08/12 · เดิมประกาศซ้ำ 4 ไฟล์ในหน้า)
 *  `label` = ป้ายไทย (แปลด้วย tr() ตอนวาด) · `file` = คำในไฟล์ Stock Usage ของสโตร์ · `tone` = statusTone */
export const STOCK_STATUS_META = Object.freeze({
  over: { label: 'เกิน MAX', file: 'Over', tone: 'warn' },
  short: { label: 'หมด', file: 'Short', tone: 'bad' },
  risk: { label: 'ต่ำกว่า MIN', file: 'Risk', tone: 'bad' },
  wait_pr: { label: 'ถึง MIN รอ PR', file: 'Wait PR', tone: 'warn' },
  normal: { label: 'ปกติ', file: 'Normal', tone: 'good' },
});
/** 🏷️ ป้าย + โทนของสถานะใบ (ใบจอง `su_bookings` · ใบขอเบิก `su_requests`) — ที่เดียวของโมดูล
 *  🔴 `approved` = ยังไม่ได้ของ ⇒ เหลือง "อนุมัติแล้ว รอจ่าย" (เดิมหน้า Edit เขียว · Dashboard เหลือง — ยุบเป็นชุดเดียว 08/12) */
export const DOC_STATUS_META = Object.freeze({
  draft: { label: 'ร่าง', tone: 'none' },
  in_review: { label: 'รอเซ็น', tone: 'warn' },
  approved: { label: 'อนุมัติแล้ว รอจ่าย', tone: 'warn' },
  issued: { label: 'จ่ายของแล้ว', tone: 'good' },
  rejected: { label: 'ตีกลับ', tone: 'bad' },
});
export function stockStatus({ onHand, max, min } = {}) {
  if (onHand === '' || onHand == null || !Number.isFinite(Number(onHand))) return null;
  const q = Number(onHand);
  if (max != null && max !== '' && q > Number(max)) return 'over';
  if (q === 0) return 'short';
  const mn = (min == null || min === '') ? null : Number(min);
  if (mn != null && q < mn) return 'risk';
  if (mn != null && q === mn) return 'wait_pr';
  return 'normal';
}

/** มูลค่า = จำนวน × ราคา · ไม่มีราคา = null (จอต้องเขียน "ยังไม่มีราคา" ห้ามโชว์ 0 บาท) */
export function lineValue(qty, unitPrice) {
  if (unitPrice == null || !Number.isFinite(Number(unitPrice))) return null;
  return (Number(qty) || 0) * Number(unitPrice);
}

/* ══ 👥 สิทธิ์ราย CC จาก su_members (06/12) — ตรรกะต้องตรงกับ su_can_request()/su_can_minmax() ฝั่ง DB (migration 20261206k) ══ */
/** แถว su_members นี้เป็น "เจ้าหน้าที่ดูแล" ของ CC ไหม (บทบาทในทะเบียนสมาชิก — ไม่ใช่ role ผู้ใช้ระบบ) */
export const isSuCcAdmin = (r) => r?.role === 'admin';
/** สรุปสิทธิ์ของ "ฉัน" ใน CC จากแถว su_members (ฟังก์ชันล้วน — เทสได้) */
export function memberRights(rows, uid) {
  const list = Array.isArray(rows) ? rows : [];
  const hasRequesters = list.some(r => r.role === 'requester');
  const hasAdmins = list.some(r => r.role === 'admin');
  const meAdmin = !!uid && list.some(r => r.role === 'admin' && r.user_id === uid);
  const mine = uid ? list.filter(r => r.user_id === uid) : [];
  /* 09/12 ผู้เบิกแยกติ๊ก เบิก/จอง (`can_request`/`can_book` · ไม่มีคอลัมน์ = true = พฤติกรรมเดิม) · เจ้าหน้าที่ดูแล (admin) = ได้ทั้งคู่ */
  const has = (k) => mine.some(r => r.role === 'admin' || r[k] !== false);
  return {
    hasRequesters, hasAdmins, meAdmin,
    /* ตรงกับ su_can_request() / su_can_book(): ยังไม่ตั้งรายชื่อผู้เบิก = ผ่าน · ตั้งแล้ว = ต้องเป็นเจ้าหน้าที่ดูแล หรือผู้เบิกที่ติ๊กสิทธิ์นั้น */
    canRequest: !hasRequesters || has('can_request'),
    canBook: !hasRequesters || has('can_book'),
  };
}

/** ตรงกับ su_can_minmax(): สโตร์ · Admin ของ CC · CC ที่ยังไม่แต่งตั้ง Admin = su:book + ขอบเขต CC */
export function canEditMinMax({ isStore, rights, legacyOk }) {
  if (isStore) return true;
  if (rights?.meAdmin) return true;
  if (rights?.hasAdmins) return false;
  return !!legacyOk;
}

/* ══ 📋 วางรายการจาก Excel ลงใบจอง (08/12 · user: "เจ้าหน้าที่แต่ละแผนกมี Excel ก๊อปมาวางเลย" — แบบหน้า Create Reservation ของ SAP) ══
   รับข้อความที่ก๊อปจาก Excel (คั่น Tab · แถวละ 1 รายการ) — คอลัมน์ไม่ต้องตรงตำแหน่ง:
   หา MAT ที่อยู่ในใบ (`known`) ช่องแรกของแถว · จำนวน = ช่องตัวเลขแรก *หลัง* ช่อง MAT (ข้ามคำอธิบาย · Plnt/SLoc อยู่หลังจำนวนแบบ SAP)
   🔴 ห้ามทิ้งเงียบ: MAT ที่ไม่อยู่ในใบ → `unknown` · จำนวนอ่านไม่ได้/ติดลบ → `bad` · MAT ซ้ำในที่วาง → รวมจำนวน + `dup`
   · แถวไม่มีตัวเลขเลย (หัวตาราง/บรรทัดว่าง) → `skipped` (นับให้จอเขียน) */
export const normMat = (v) => String(v ?? '').trim().toUpperCase().replace(/\s+/g, '').replace(/^0+(?=.)/, '');
const numOf = (v) => {
  const t = String(v ?? '').trim().replace(/,/g, '');
  return t !== '' && /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null;
};
export function parseUsagePaste(text, known) {
  const keyOf = new Map();
  for (const m of known || []) { const k = normMat(m); if (k && !keyOf.has(k)) keyOf.set(k, m); }
  const qty = new Map(); const seen = new Map();
  const unknown = []; const bad = []; const dup = new Set(); let skipped = 0;
  const lines = String(text ?? '').replace(/\r/g, '').split('\n');
  lines.forEach((raw, i) => {
    const cells = raw.split('\t').map(c => c.trim());
    const line = i + 1;
    if (!cells.some(Boolean)) return;
    const mi = cells.findIndex(c => c && keyOf.has(normMat(c)));
    if (mi < 0) {
      if (!cells.some(c => numOf(c) != null)) { skipped += 1; return; }   // หัวตาราง/ข้อความล้วน
      unknown.push({ line, mat: cells.find(Boolean) });
      return;
    }
    const mat = keyOf.get(normMat(cells[mi]));
    const q = cells.slice(mi + 1).map(numOf).find(n => n != null);
    if (q == null || q < 0) { bad.push({ line, mat, raw: raw.trim() }); return; }
    if (seen.has(mat)) dup.add(mat);
    seen.set(mat, true);
    qty.set(mat, (qty.get(mat) || 0) + q);
  });
  return { qty, unknown, bad, dup: [...dup], skipped };
}
