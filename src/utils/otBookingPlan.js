/* ═══ 🚐 ใบจอง OT ตอนกดบันทึกเช็คชื่อ — ใครต้องจอง / ใครต้องยกเลิก (01/01/2027) ═══════════
 * 🔴 **ยกเลิกใบจองได้เฉพาะคนที่ "เคยติ๊กไว้ แล้วตอนนี้เอาติ๊กออก"** เท่านั้น
 *   เดิมลบใบจองของทุกคนที่ไม่ได้ติ๊ก OT ⇒ กะเช้าที่จองล่วงหน้าไว้ (ช่อง OT วันนี้ยังว่าง) โดนลบทั้งกลุ่ม
 *   และถ้าอ่านใบจองไม่สำเร็จ = ช่องว่างหมด ⇒ กดบันทึกแล้วใบจองหายทั้งหมดโดยไม่มีใครรู้
 */
/**
 * @param {string[]} ids        คนที่บันทึกรอบนี้
 * @param {(id)=>boolean} ticked  ตอนนี้ติ๊กอยู่ไหม
 * @param {(id)=>boolean} was     ติ๊กอยู่ในฐาน/รอบบันทึกก่อนไหม
 * @param {(id)=>boolean} booked  มีใบจองในฐานไหม
 * @returns {{ toBook: string[], toUnbook: string[], kept: string[] }} kept = มีใบจองแต่ไม่ได้ติ๊ก ⇒ คงไว้ (จอต้องบอก)
 */
export function otBookingPlan(ids = [], { ticked, was, booked }) {
  const toBook = [], toUnbook = [], kept = [];
  for (const id of ids) {
    if (ticked(id)) toBook.push(id);
    else if (was(id)) toUnbook.push(id);
    else if (booked(id)) kept.push(id);
  }
  return { toBook, toUnbook, kept };
}
