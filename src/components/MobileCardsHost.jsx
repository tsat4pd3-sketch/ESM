import { useEffect } from 'react';
import useIsMobile from '../utils/useIsMobile';

/* 📱 ตาราง → การ์ดบนมือถือ (2026-12-31 · user "หน้าไหนยังไม่มี สร้างแก้ไข" · ui-standard §13 แบบ B/C · UI §6.83)
   ตารางที่ใส่คลาส `m-cards` (หรือ `<RegTable cards>`) จอ ≤768px = 1 แถวเป็น 1 การ์ด ป้ายช่องมาจากหัวคอลัมน์เอง
   · mount ครั้งเดียวที่ App — แปะแค่ attribute ที่ CSS อ่าน (index.css §ตาราง → การ์ด) ไม่ย้าย/ไม่สร้างปุ่ม
     ⇒ คลิกแถว · ปุ่มท้ายแถว · เรียง · แบ่งหน้า เป็นของเดิมทั้งหมด · จอคอมไม่ทำอะไรเลย
   · ชื่อการ์ด = ช่องแรกที่มีข้อความ · "สถานะ" ขึ้นมุมขวาบน · บังคับเองที่ `<th data-m="title|side|full|hide">`
   · ห้ามใช้กับตารางไขว้ (วันที่/สิทธิ์เป็นคอลัมน์) · หัว 2 ชั้น · ตารางวางแผน — พวกนั้นเลื่อนข้างตาม STD */
const POPUP = '.m-scroll-host, .modal, [role="dialog"], .overlay, .overlay > *, .modal-scroll, .modal-scroll > *';
const LONG = 17;   // ยาวกว่านี้ครึ่งการ์ดใส่ไม่พอ ⇒ เต็มแถว
const set = (el, k, v) => { if (v == null) el.removeAttribute(k); else if (el.getAttribute(k) !== v) el.setAttribute(k, v); };
const textOf = el => el.textContent.replace(/\s+/g, ' ').trim();

/** ชนิดของแต่ละช่องในแถว · `cells` = [{ label, hint, text, span, art, act, field, wide }] (pure — มีเทส) */
export function cardRoles(cells) {
  if (cells.some(c => c.span > 1)) return cells.map(() => 'full');
  const pinned = cells.findIndex(c => c.hint === 'title');
  const title = pinned >= 0 ? pinned : cells.findIndex(c => c.text && c.label && !/^(#|ลำดับ|No\.?)$/i.test(c.label) && !c.field && !c.act);
  const side = cells.findIndex((c, i) => i !== title && (c.hint === 'side' || (!c.hint && /^(สถานะ|Status)$/i.test(c.label))));
  return cells.map((c, i) => {
    if (i === title) return side >= 0 ? 'title' : 'title-full';
    if (i === side) return 'side';
    if (c.hint) return c.hint;
    if (!c.text && !c.art && !c.act && !c.field) return 'hide';
    if (!c.label && (c.act || c.text.length <= 2)) return 'act';   // ปุ่มท้ายแถว · ลูกศรกาง ▸
    return c.wide || c.text.length > LONG ? 'full' : 'half';
  });
}

function mark(table) {
  const head = table.tHead?.rows;
  if (!head?.length) return;
  const heads = [];
  for (const th of head[head.length - 1].cells) for (let i = 0; i < th.colSpan; i++) heads.push({ label: textOf(th), hint: th.dataset.m || '' });
  set(table, 'data-mc', head[0].parentElement.querySelector('.ui-sort-btn') ? 'sort' : '');
  // กรอบ/กล่องเลื่อนที่หุ้มตารางอยู่ = ถอดออก (การ์ดมีกรอบของตัวเองแล้ว ไม่ซ้อนกรอบ ไม่เลื่อนซ้อน) · หยุดที่ตัวเลื่อนของป๊อปอัป (ถอด = ป๊อปอัปเลื่อนไม่ได้)
  for (let el = table, box = el.parentElement, i = 0; box && i < 3 && box.firstElementChild === el && !box.matches(POPUP); el = box, box = el.parentElement, i++) {
    const cs = getComputedStyle(box);
    if (/auto|scroll/.test(cs.overflowX + cs.overflowY) || parseFloat(cs.borderTopWidth) > 0) set(box, 'data-mc-box', '');
  }
  for (const body of table.tBodies) for (const tr of body.rows) {
    let at = 0;
    const cells = [...tr.cells].map(td => {
      const h = heads[at] || { label: '', hint: '' };
      at += td.colSpan;
      return { ...h, text: textOf(td), span: td.colSpan, art: !!td.querySelector('img, svg'), act: !!td.querySelector('button, a'), field: !!td.querySelector('input, select, textarea'), wide: !!td.querySelector('select, textarea') };
    });
    const roles = cardRoles(cells);
    [...tr.cells].forEach((td, i) => {
      set(td, 'data-mc', roles[i]);
      set(td, 'data-l', cells[i].span > 1 || !cells[i].label ? null : cells[i].label);
    });
  }
}

export default function MobileCardsHost() {
  const on = useIsMobile();
  useEffect(() => {
    if (!on) return undefined;
    let raf = 0;
    const run = () => { 
      raf = 0;
      // กล่องที่ตารางหายไปแล้ว (เปลี่ยนเป็นข้อความว่าง) ได้กรอบเดิมคืน
      document.querySelectorAll('[data-mc-box]').forEach(b => { if (!b.querySelector('table.m-cards')) set(b, 'data-mc-box', null); });
      document.querySelectorAll('table.m-cards').forEach(mark);
    };
    const kick = () => { if (!raf) raf = requestAnimationFrame(run); };
    const mo = new MutationObserver(kick);   // ไม่ฟัง attributes ⇒ ที่แปะเองไม่วนกลับมา
    mo.observe(document.body, { childList: true, subtree: true, characterData: true });
    kick();
    return () => { mo.disconnect(); cancelAnimationFrame(raf); };
  }, [on]);
  return null;
}
