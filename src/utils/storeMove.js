/* 🔀 ย้ายของระหว่างที่เก็บ (27/12) — ฟังก์ชันล้วน · หน้า `components/StoreTransfer.jsx`
   ledger ไม่มีชนิด "ย้าย" ⇒ ใช้คู่ `issue` แบบเดียวกับ StockMoveToChild (วิวนับ issue = +qty):
   ต้นทาง qty ติดลบ + ปลายทาง qty บวก · โน้ตเดียวกัน = จับคู่/อ่านย้อนได้ · โน้ตเก็บไทยเสมอ (ข้อมูล ไม่ใช่ข้อความบนจอ) */
export const MOVE_NOTE = 'ย้ายของ';

export function moveProblem({ mat, from, to, qty } = {}) {
  if (!mat) return 'เลือกพาร์ทก่อน';
  if (!from) return 'เลือกที่เก็บต้นทางก่อน';
  if (!to) return 'เลือกปลายทางก่อน';
  if (from === to) return 'ต้นทางกับปลายทางต้องเป็นคนละที่';
  if (!(Number(qty) > 0) || !Number.isFinite(Number(qty))) return 'จำนวนต้องมากกว่า 0';
  return '';
}
export function moveRows({ mat, from, to, qty, note = '', name = null, workDate, by }) {
  const n = Number(qty);
  const base = { mat_no: mat, part_name: name, type: 'issue', status: 'approved', work_date: workDate, created_by: by || MOVE_NOTE,
    note: `${MOVE_NOTE}: ${from} → ${to}${note.trim() ? ` · ${note.trim()}` : ''}` };
  return [{ ...base, line_name: from, qty: -n }, { ...base, line_name: to, qty: n }];
}
/** โน้ต → { from, to, note } · รู้จัก "ย้ายมินิสโตร์" ของเดิมด้วย · ไม่ใช่การย้าย = null */
export function movePlace(note) {
  const m = /^ย้าย(?:ของ|มินิสโตร์): (.+?) → (.+?)(?: · (.*))?$/.exec(String(note || ''));
  return m ? { from: m[1], to: m[2], note: m[3] || '' } : null;
}
