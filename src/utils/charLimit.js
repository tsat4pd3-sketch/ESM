/* 🔢 charLimit — ตัวนับตัวอักษรของช่องที่จำกัดความยาว (2026-12-21 · UI-CONVENTIONS §6.66)
   ใช้ใน <Field> ที่เดียว — ช่องที่มี `maxLength` ได้ตัวนับเอง หน้าไม่ต้องทำอะไร */
export const COUNT_MIN_MAX = 40;    // สั้นกว่านี้ = รหัส/เลขที่ (PR No. · MAT) คนรู้ความยาวอยู่แล้ว ไม่ต้องนับ
export const COUNT_AT = 0.8;        // โชว์เมื่อใช้ไป 80% — ก่อนหน้านั้นไม่มีใครต้องรู้

/** คืน null = ไม่ต้องโชว์ · { left, full } */
export function limitState(len, max) {
  if (!(max >= COUNT_MIN_MAX) || !(len >= max * COUNT_AT)) return null;
  const left = Math.max(0, max - len);
  return { left, full: left === 0 };
}

/** วางข้อความยาวเกิน — เบราว์เซอร์ตัดส่วนเกินทิ้งเงียบๆ · คืนจำนวนตัวที่จะหาย (0 = วางได้ครบ) */
export function pasteLoss({ len, selected = 0, pasted = 0, max }) {
  if (!(max > 0)) return 0;
  return Math.max(0, len - selected + pasted - max);
}
