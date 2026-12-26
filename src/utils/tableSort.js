/* 🔤 tableSort — เรียง + ค้นหาตารางแบบ ui-standard §5 (2026-12-24)
   · กดหัวคอลัมน์: น้อย→มาก (ลูกศรขึ้น) → มาก→น้อย (ลูกศรลง) → กลับลำดับเดิมของหน้า
   · เรียงด้วย "ค่าจริง" (ตัวเลข = ตัวเลข) · ค่าว่างอยู่ท้ายเสมอทั้งสองทิศ
   · ค้นหาช่องเดียว เทียบทุกคอลัมน์ในตาราง — หน้าส่ง "ข้อความที่คนเห็น" ของแต่ละช่องเข้ามา */
import { naturalCompare } from './listOrder.js';

export const NO_SORT = { key: '', dir: 0 };

/** ลำดับการกดซ้ำ: คอลัมน์ใหม่ → asc · asc → desc · desc → เลิกเรียง */
export function nextSort(sort, key) {
  if (sort?.key !== key || !sort.dir) return { key, dir: 1 };
  return sort.dir === 1 ? { key, dir: -1 } : NO_SORT;
}

const isEmpty = (v) => v == null || v === '' || Number.isNaN(v);

/** `getters` = { คอลัมน์: (แถว) => ค่า } · ไม่ได้เลือกคอลัมน์ = คืนลำดับเดิม */
export function sortRows(rows, sort, getters) {
  const get = getters[sort?.key];
  if (!get || !sort.dir) return rows;
  return rows
    .map((row, i) => ({ row, i, v: get(row) }))
    .sort((a, b) => {
      const ea = isEmpty(a.v), eb = isEmpty(b.v);
      if (ea || eb) return ea && eb ? a.i - b.i : ea ? 1 : -1;
      const c = typeof a.v === 'number' && typeof b.v === 'number' ? a.v - b.v : naturalCompare(a.v, b.v);
      return c * sort.dir || a.i - b.i;
    })
    .map(x => x.row);
}

/** คำค้นว่าง = ผ่าน · ไม่สนตัวพิมพ์ · หลายคำคั่นด้วยเว้นวรรค = ต้องเจอทุกคำ คนละคอลัมน์ก็ได้
    (แทนการกรอง 2 ช่องพร้อมกันของเดิม เช่น "LINE A รอซ่อม" · 25/12) */
export function matchesSearch(q, values) {
  const kw = String(q ?? '').trim().toLowerCase();
  if (!kw) return true;
  const texts = values.filter(v => !isEmpty(v)).map(v => String(v).toLowerCase());
  return kw.split(/\s+/).every(w => texts.some(t => t.includes(w)));
}
