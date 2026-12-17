/* ⚡ M&E รายโซน — ให้แท็บ Others › M&E ของ /factory-map (2026-12-15 · user เคาะ "สถานะเครื่อง utility เอง")
   เครื่อง utility = `machines.equipment_category='facility'` **หรือ** `equipment_kind='facility'` (หม้อแปลง/MDB/ปั๊มลม ฯลฯ)
   ระบายสี "โซนที่เครื่องตั้งอยู่" (`machines.line_name`) ตามสภาพของเครื่องเอง — คนละมุมกับ Supply Route (ผลกระทบต่อไลน์ที่จ่าย)
   · แดง = มีเครื่องใช้งานไม่ได้ (`down`) · เหลือง = ใช้ได้ชั่วคราว (`temp`) · เขียว = ปกติทุกเครื่อง · เทา = โซนไม่มีเครื่อง utility
   สภาพเครื่องตัดสินที่ `machineUsability()` (utils/machineUsability.js) ที่เดียว — ไฟล์นี้แค่รวม */

/** เครื่องนี้นับเป็น utility (M&E) ไหม */
export const isMneMachine = (m) => !!m && (m.equipment_category === 'facility' || m.equipment_kind === 'facility');

/**
 * รวมกรอบ (แม่-ลูก · ไม่นับเครื่องซ้ำ) — `lists` = รายโซน `[{ no, name, state, why, mo }]` · `null` = ยังไม่ได้โหลด
 * @returns {null | { total, down, temp, items, cat }}
 */
export function mneZoneState(lists) {
  if (lists == null) return null;
  const seen = new Map();
  for (const l of lists) for (const m of l || []) if (m?.no && !seen.has(m.no)) seen.set(m.no, m);
  const items = [...seen.values()];
  const down = items.filter(m => m.state === 'down').length;
  const temp = items.filter(m => m.state === 'temp').length;
  const cat = !items.length ? 'nomne' : down ? 'bad' : temp ? 'ok' : 'good';
  return { total: items.length, down, temp, items, cat };
}
