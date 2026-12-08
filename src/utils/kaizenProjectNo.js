/* 🆔 เลขโปรเจคปรับปรุง (Kaizen 2.0 · 08/12 คำสั่ง user "ID คือ ชื่อย่อ หน่วยงาน-ปี-ลำดับ เช่น QA-26-001")
   · รูปแบบเดียวกับเลขทะเบียนใบ Kaizen (`act05_kaizen.reg_no` · trigger ฝั่ง MAIN):
     ชื่อย่อ = ส่วนงานเอาเฉพาะ A-Z/0-9 ตัวพิมพ์ใหญ่ (ว่าง = 'KZ') · ปี = ค.ศ. 2 หลักของวันเปิดโปรเจค (เวลาไทย) · ลำดับ 3 หลัก
   · ⚠️ เฟส 1 = **คิดฝั่งจอ** จากลำดับวันเปิด (created_at → id) ไม่ได้เก็บลงฐาน — ใบที่ถูก "ลบ" จะทำให้เลขหลังจากนั้นเลื่อน
     (ใบ "ยกเลิก" ยังนับ เลขไม่เลื่อน) · ใช้จริงแล้วโอเค ⇒ เฟสถัดไปเก็บลงคอลัมน์ + trigger แบบ reg_no */
import { bkkDateStr } from './workDate.js';

/** ชื่อย่อหน่วยงาน — กติกาเดียวกับ trigger reg_no ของ act05_kaizen */
export function unitAbbr(section) {
  const a = String(section ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  return a || 'KZ';
}

/** ปี ค.ศ. 2 หลัก ของเวลา (เวลาไทย) · อ่านไม่ออก = null */
export function yy(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return bkkDateStr(ms).slice(2, 4);
}

/**
 * @param {Array<{id:any, line_name?:string, created_at?:string}>} items
 * @param {(lineName:string)=>string|null|undefined} sectionOf
 * @returns {Map<any,string>} id → 'PD3-26-001' (ไม่มีวันเปิด = ไม่มีเลข)
 */
export function projectNoMap(items, sectionOf) {
  const rows = (items || []).filter(i => i && yy(i.created_at))
    .slice().sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || String(a.id).localeCompare(String(b.id), undefined, { numeric: true }));
  const seq = new Map();
  const out = new Map();
  for (const r of rows) {
    const key = `${unitAbbr(sectionOf ? sectionOf(r.line_name) : null)}-${yy(r.created_at)}`;
    const n = (seq.get(key) || 0) + 1;
    seq.set(key, n);
    out.set(r.id, `${key}-${String(n).padStart(3, '0')}`);
  }
  return out;
}
