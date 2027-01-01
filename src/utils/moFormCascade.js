/* ═══ ฟอร์มแจ้งซ่อม MO — กรองตัวเลือก "จากใหญ่ไปเล็ก" (pure · 2026-12-31) ═══════════════════
   คำสั่ง user: *"MO เวลาเลือกมันต้องกรองจากใหญ่ลงไปเล็กสิ เช่น เลือก Die , 800Ton
                 ก็จะต้อง List เฉพาะ รายการ 800Ton อื่นๆด้วย"*
   แผนก → ส่วนงาน → ไลน์ → ชนิดอุปกรณ์ → หมายเลข (เครื่อง/จิ๊ก/แม่พิมพ์ ใช้กฎเดียวกัน)

   🔴 กฎ:
     · กรองแล้วเหลือ 0 = **ไม่กรองชั้นนั้น** แล้วคืนธงให้จอเขียนบอก (`lineMiss` / `itemMiss`) — ห้ามลิสต์ว่างจนแจ้งซ่อมไม่ได้
     · ของที่ทะเบียนยังไม่ระบุ (ไลน์ไม่ผูกส่วนงาน / เครื่องไม่มีชนิด) = **ไม่รู้ ≠ ไม่ใช่** ⇒ คงไว้ + นับให้จอเขียน ห้ามซ่อนเงียบ
     · ค่าที่เลือกค้างไว้แล้วต้องอยู่ในลิสต์เสมอ
   ══════════════════════════════════════════════════════════════════════════════ */
import { normOrgName } from './lineHierarchy.js';

const up = (s) => String(s ?? '').trim().toUpperCase();

/**
 * ไลน์ของส่วนงานที่เลือก
 * @param lines    ไลน์ที่กรองตามแผนกแล้ว
 * @param dept     ส่วนงานที่เลือก (คีย์ code||name จาก useOrgDepts)
 * @param depts    ส่วนงานทั้งหมดของแผนกนี้ — ใช้ตอบว่าไลน์นี้มีเจ้าของแล้วหรือยัง
 * @param linesOfDept (dept) => [ชื่อไลน์] จากผังองค์กร (`scopeIdx.lineNamesOf('department', …)`)
 * @param current  ไลน์ที่เลือกค้างไว้
 */
export function linesUnderDept(lines = [], { dept = '', depts = [], linesOfDept = () => [], current = '' } = {}) {
  if (!dept) return lines;
  const owned = (d) => {
    const names = new Set(linesOfDept(d) || []);
    const nd = normOrgName(d);
    // ผังบางส่วนงานไม่มีโหนดไลน์ข้างใต้ (เช่น "Assembly Line B - FORD") ⇒ เทียบชื่อไลน์/ไลน์แม่ด้วย
    return new Set(lines.filter(l => names.has(l.name)
      || normOrgName(l.name) === nd || normOrgName(l.parent_line_name) === nd).map(l => l.name));
  };
  const mine = owned(dept);
  if (!mine.size) return lines;
  const others = new Set(depts.filter(d => d !== dept).flatMap(d => [...owned(d)]));
  return lines.filter(l => mine.has(l.name) || !others.has(l.name) || l.name === current);
}

/**
 * หมายเลขอุปกรณ์ที่เข้ากับสิ่งที่เลือกไว้ด้านบน
 * @param rows      เครื่อง/แม่พิมพ์ (กรองชนิดใหญ่ die/ไม่ใช่ die มาแล้ว)
 * @param lineNames ไลน์ที่ใช้กรอง (ว่าง = ไม่กรองไลน์)
 * @param itemType  ชนิดอุปกรณ์ที่ "คนเลือกเอง" (ว่าง = ไม่กรอง · ค่าที่ระบบเติมจากเลขที่เลือก ห้ามส่งมา)
 * @param itemOf    (row) => ชนิดในทะเบียน | '' (ไม่รู้)
 * @param current   หมายเลขที่เลือกค้างไว้
 */
export function narrowEquipment(rows = [], { lineNames = [], itemType = '', itemOf = () => '', current = '' } = {}) {
  let out = rows;
  const names = new Set(lineNames.map(up).filter(Boolean));
  const inLine = names.size ? out.filter(m => names.has(up(m.line_name))) : [];
  const byLine = inLine.length > 0;
  if (byLine) out = inLine;
  const want = String(itemType ?? '').trim();
  const typed = want ? out.map(m => [m, String(itemOf(m) ?? '').trim()]) : [];
  const byItem = typed.some(([, t]) => t === want);
  if (byItem) out = typed.filter(([, t]) => !t || t === want).map(([m]) => m);
  const count = out.length;
  const cur = up(current);
  const kept = cur && !out.some(m => up(m.machine_no) === cur) ? rows.find(m => up(m.machine_no) === cur) : null;
  return {
    rows: kept ? [...out, kept] : out, count, byLine, byItem,
    lineMiss: names.size > 0 && !byLine,
    itemMiss: !!want && !byItem,
    unknownItem: byItem ? typed.filter(([, t]) => !t).length : 0,
  };
}
