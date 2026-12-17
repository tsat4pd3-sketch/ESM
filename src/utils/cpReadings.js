/* 📏 ช่องอ่านค่าของหัวข้อ Variable (15/12 · คำสั่ง user "ไกด์กลมต้องวัด X,Y แล้วเฉลี่ย")
   ที่เดียวที่ตอบว่า "ข้อนี้กรอกกี่ช่อง ช่องไหนชื่ออะไร · ค่าเฉลี่ยเท่าไร · กรอกครบหรือยัง"
   · ปกติ = วัดซ้ำ 3 ครั้ง ①②③ (v1–v3) — พฤติกรรมเดิมเป๊ะ
   · `axis = 'XY'` = วัด 2 แกนในข้อเดียว X (v1) · Y (v2) → **ตัดสินที่ค่าเฉลี่ย (X+Y)/2** · v3 ไม่ใช้ (เขียน null)
   (`axis = 'X'`/`'Y'` = ป้ายแกนของข้อที่แยก 2 ข้อแบบเดิม ยังเป็น 3 ช่อง)
   🔴 ไม่สร้าง type ใหม่ — ต่อยอด variable (กฎ inspection-point-setup.md) */

export const AXIS_XY = 'XY';

export const isXyCp = (cp) => cp?.type === 'variable' && cp?.axis === AXIS_XY;

const SLOTS_3 = [{ k: 'v1', label: '①' }, { k: 'v2', label: '②' }, { k: 'v3', label: '③' }];
const SLOTS_XY = [{ k: 'v1', label: 'X' }, { k: 'v2', label: 'Y' }];

/** ช่องที่ต้องกรอกของข้อนี้ [{k, label}] */
export const readingSlotsOf = (cp) => (isXyCp(cp) ? SLOTS_XY : SLOTS_3);

const blank = (v) => v === '' || v == null;

/** กรอกครบทุกช่องหรือยัง (ช่องเปล่า = ยังไม่ครบ) */
export function cpReadingsFilled(cp, r) {
  return readingSlotsOf(cp).every(({ k }) => !blank(r?.[k]));
}

/** ค่าเฉลี่ยของช่องที่ข้อนี้ใช้ · ไม่ครบ/ไม่ใช่ตัวเลข = null */
export function cpReadingsAvg(cp, r) {
  const slots = readingSlotsOf(cp);
  let sum = 0;
  for (const { k } of slots) {
    if (blank(r?.[k])) return null;
    const n = Number(r[k]);
    if (!Number.isFinite(n)) return null;
    sum += n;
  }
  return sum / slots.length;
}
