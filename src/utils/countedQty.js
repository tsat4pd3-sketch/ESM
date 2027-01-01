/* ══ 🔢 countedQty — อ่าน "จำนวนที่คนกรอก" ให้ถูกความหมาย (01/01/2570) ══════════════════════
   🔴 `Number('') === 0` ⇒ ช่องที่ลืมกรอกแล้วกดบันทึก = ยอดกลายเป็น 0 เงียบๆ (เจอที่ นับจริงระหว่างขั้น ·
      รับของไม่ครบของไลน์ · ปรับยอดอะไหล่) — "ว่าง" กับ "0" คนละความหมาย ห้ามใช้ `Number(x) >= 0` ตรวจเอง
   คืน { ok, qty } หรือ { ok:false, reason:'blank'|'bad'|'over' } · `max` = เพดาน (ยอดที่สโตร์ส่งมา) */
export function countedQty(raw, { max } = {}) {
  const s = String(raw ?? '').replace(/,/g, '').trim();
  if (!s) return { ok: false, reason: 'blank' };
  const qty = Number(s);
  if (!Number.isFinite(qty) || qty < 0) return { ok: false, reason: 'bad' };
  if (max != null && qty > Number(max)) return { ok: false, reason: 'over' };
  return { ok: true, qty };
}
