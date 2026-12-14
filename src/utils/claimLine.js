/* 🧾 เคลมลูกค้า (ของเสีย External) รายไลน์ — ให้แท็บ Defects → External ของ /factory-map (2026-12-14 · user เคาะ)
   กติกา: **เคลมที่รับ "เดือนนี้"** (`claim_date` อยู่ในเดือนของวันที่ดู) · แดง = มีเคลม · เขียว = ไม่มี
   · ใบยกเลิก (เปิดผิด) ไม่นับ — ตัดสินที่ `isCancelledQaDoc()` (`qaDocStatus.js` · ห้ามเขียน `status !== …` เอง)
   · ใบที่ไม่ระบุไลน์ = ไม่ขึ้นบนผัง (user เลือก "ไม่ต้องแสดง") · ไลน์จับคู่ด้วยชื่อตรงตัว (`line_name` เป็น text) */
import { isCancelledQaDoc } from './qaDocStatus.js';

/** ช่วงวันที่ของเดือนที่ `dateStr` (YYYY-MM-DD) อยู่ — `{ from, to }` (to = วันแรกของเดือนถัดไป · ไม่รวม) */
export function claimMonthRange(dateStr) {
  const [y, m] = String(dateStr || '').split('-').map(Number);
  if (!y || !m) return null;
  const pad = (n) => String(n).padStart(2, '0');
  const ny = m === 12 ? y + 1 : y, nm = m === 12 ? 1 : m + 1;
  return { from: `${y}-${pad(m)}-01`, to: `${ny}-${pad(nm)}-01` };
}

/** จัดเคลมเข้าไลน์ — ตัดใบยกเลิก / ไม่มีไลน์ / นอกเดือน */
export function claimsByLine(rows, dateStr) {
  const r = claimMonthRange(dateStr);
  const out = {};
  if (!r) return out;
  for (const c of rows || []) {
    if (!c?.line_name || isCancelledQaDoc(c)) continue;
    const d = String(c.claim_date || '');
    if (d < r.from || d >= r.to) continue;
    (out[c.line_name] = out[c.line_name] || []).push(c);
  }
  return out;
}

/** สรุปกรอบ 1 กรอบ (รวมไลน์แม่-ลูก · ไม่นับใบซ้ำ) — `null` = ยังไม่ได้โหลด */
export function claimLineState(lists) {
  if (lists == null) return null;
  const seen = new Map();
  for (const l of lists) for (const c of l || []) if (c?.id != null) seen.set(c.id, c);
  const items = [...seen.values()];
  const qty = items.reduce((a, c) => a + (Number(c.qty_claim) || 0), 0);
  const customers = [...new Set(items.map(c => c.customer).filter(Boolean))];
  return { n: items.length, qty, customers, items, cat: items.length ? 'bad' : 'good' };
}
