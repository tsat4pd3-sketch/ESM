/* 🕳️ จอว่าง "ว่างเพราะอะไร" — ตัดสินที่นี่ที่เดียว แล้ววาดด้วย <EmptyState> (2026-12-14)

   ลิสต์ว่างบนจอมี 4 ความหมายที่คนอ่านต้องทำต่อคนละอย่าง — เขียน "ไม่มีข้อมูล" เหมือนกันหมด = จอโกหก
   (CLAUDE.md กฎ DB ข้อ 12 · UI-CONVENTIONS §ไม่มีรายการห้ามลอยๆ · §6.35)
     · `loading`  ยังไม่มา            → รอ (โครงเทา <Skeleton>)
     · `error`    อ่านไม่ได้          → ลองใหม่ / แจ้งคนดูแล — 🔴 ห้ามไล่ให้ไปล้างตัวกรอง
     · `filtered` มีของ แต่ตัวกรองตัดหมด → บอกว่าตัวไหนตัด + ปุ่มปลด (`blameEmpty`)
     · `none`     ไม่มีจริงตั้งแต่ต้น   → บอกว่า "ไม่มี" ได้เต็มปาก
   ลำดับความสำคัญ: loading > error > filtered > none — โหลดล้มแล้วได้ [] มา ห้ามตกไปเป็น `none`

   pure ล้วน (ไม่รู้จัก React) ⇒ เทสได้ · หน้าเรียก `emptyKindOf(...)` แล้วส่งผลให้ <EmptyState kind> */

/**
 * @param {{ loading?:boolean, error?:any, total?:number, shown?:number }} s
 *   · `total` = จำนวนที่โหลดมา **ก่อน** ตัวกรองบนจอ · `shown` = ที่เหลือให้เห็น
 * @returns {'loading'|'error'|'filtered'|'none'|null}  `null` = ไม่ว่าง ไม่ต้องวาดอะไร
 */
export function emptyKindOf({ loading = false, error = null, total = 0, shown = 0 } = {}) {
  if (loading) return 'loading';
  if (error) return 'error';
  const t = Number(total) || 0;
  const n = Number(shown) || 0;
  if (n > 0) return null;
  return t > 0 ? 'filtered' : 'none';
}

/** ข้อความ error ที่โชว์ได้ — รับ Error / PostgrestError / string · ว่าง = '' */
export function errorText(error) {
  if (!error) return '';
  if (typeof error === 'string') return error;
  return String(error.message || error.details || error.hint || error.code || error);
}
