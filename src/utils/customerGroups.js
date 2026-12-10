/* 🏷️ กลุ่มลูกค้า = หน่วยของ Sale & Marketing (2026-12-09 · คำสั่ง user — ผัง Std Inbound)
   เจ้าของข้อมูล = DR `customers.customer_group` (ตั้งที่ /products › ทะเบียนลูกค้า) — ห้ามพิมพ์กลุ่มเองในหน้า
   ยอด Forecast/Order เก็บ `customer` เป็น "ชื่อ" หรือ "รหัส ship-to" ⇒ ถอดผ่าน ship_to_plants.customer_name ก่อน
   ชี้กลุ่มไม่ได้ = null ⇒ จอต้องเขียนเป็น "ไม่ระบุกลุ่ม" (ห้ามหายจากยอดรวม) */
const norm = (s) => String(s ?? '').trim().toUpperCase().replace(/\s+/g, ' ');

/** สร้างตัวถอด `value → กลุ่ม|null` จากทะเบียนลูกค้า (+ aliases) และ ship-to */
export function makeGroupOf(customers = [], shipTos = []) {
  const byName = new Map();
  for (const c of customers || []) {
    if (!c?.customer_group) continue;
    for (const k of [c.code, c.name, ...(c.aliases || [])]) if (norm(k)) byName.set(norm(k), c.customer_group);
  }
  const shipName = new Map((shipTos || []).map(s => [norm(s.code), s.customer_name]));
  return (value) => {
    const k = norm(value);
    if (!k) return null;
    if (byName.has(k)) return byName.get(k);
    const viaShip = shipName.get(k);
    return viaShip != null && byName.has(norm(viaShip)) ? byName.get(norm(viaShip)) : null;
  };
}

/** รายชื่อกลุ่มเรียงตามทะเบียน (ลำดับที่เจอครั้งแรก) */
export function groupList(customers = []) {
  const out = [];
  for (const c of customers || []) if (c?.customer_group && c.is_active !== false && !out.includes(c.customer_group)) out.push(c.customer_group);
  return out;
}
