import { useEffect } from 'react';

/* 📌 ตารางที่เลื่อนได้ = หัวค้างบน + ช่องแรกค้างซ้าย ทุกหน้า (2026-12-31 · user "ตาราง ตกขอบ เลื่อนแล้ว ข้อมูลคอลัมน์" · UI §6.84)
   mount ครั้งเดียวที่ App — แปะ attribute ให้ CSS อ่าน (index.css §ตารางเลื่อน) ไม่ย้าย/ไม่สร้างอะไร
   · ทำเฉพาะตารางที่เลื่อนอยู่จริงและหน้าไม่ได้ตรึงเอง (มี sticky ซ้าย/หัว sticky อยู่แล้ว = ไม่แตะ)
   · ช่องแรกแคบ (ลำดับ/รูป) ⇒ ตรึงถึงช่องที่เป็นชื่อ แต่รวมไม่เกินครึ่งกล่อง · ไม่เอา = `<table data-no-pin>` */
const NAMED = 70, SHARE = 0.55, CUT = 0.45, MAX = 3, ROOM = 210;
const set = (el, k, v) => { if (v == null) { if (el.hasAttribute(k)) el.removeAttribute(k); } else if (el.getAttribute(k) !== v) el.setAttribute(k, v); };

/** กว้างของคอลัมน์ต้นๆ → ตรึงกี่คอลัมน์ (pure — มีเทส) · อย่างน้อย 1 */
export function pinCount(widths, room) {
  let n = 0, sum = 0;
  for (const w of widths.slice(0, MAX)) {
    if (n && sum + w > room * SHARE) break;
    n += 1; sum += w;
    if (w >= NAMED) break;
  }
  return n;
}

const clear = (t) => {
  set(t, 'data-pin', null); set(t, 'data-stick', null);
  t.querySelectorAll('[data-pc]').forEach(c => { set(c, 'data-pc', null); c.style.removeProperty('--pin-l'); c.style.removeProperty('--pin-t'); });
};
const boxOf = (t) => {
  for (let a = t.parentElement; a && a !== document.body && a.tagName !== 'MAIN'; a = a.parentElement)
    if (/auto|scroll/.test(getComputedStyle(a).overflowX)) return a;
  return null;
};

function fix(t) {
  const head = t.tHead, body = [...t.tBodies].flatMap(b => [...b.rows]);
  const box = !t.hasAttribute('data-no-pin') && body.length && !t.parentElement.closest('table') && getComputedStyle(t).display === 'table' ? boxOf(t) : null;
  if (!box || !box.clientWidth) return clear(t);
  // กล่องที่ไม่จำกัดความสูง = หัวค้างไม่ได้ ⇒ ตารางยาวเกินจอสูงเท่า `.table-sticky` (เฉพาะกล่องที่มีแต่ตาราง)
  const th = t.offsetHeight;
  set(box, 'data-tbox', box.children.length === 1 && box.firstElementChild === t && th > window.innerHeight - ROOM ? '' : null);
  const pad = getComputedStyle(box);   // กล่องที่มีขอบใน: ตรึงชิดขอบจริง ไม่ให้ข้อมูลลอดร่อง
  // หัวค้างบน: กล่องเลื่อนลงได้ในตัวเอง และหน้ายังไม่ได้ตรึง
  const ths = head ? [...head.querySelectorAll('th, td')] : [];
  const own = ths.some(c => { if (c.hasAttribute('data-pc')) return false; const s = getComputedStyle(c); return s.position === 'sticky' && s.top !== 'auto'; });
  set(t, 'data-stick', head && !own && box.scrollHeight > box.clientHeight + 4 ? '' : null);
  if (t.hasAttribute('data-stick')) t.style.setProperty('--pin-top', `${-parseFloat(pad.paddingTop)}px`);
  // ช่องแรกค้างซ้าย
  const row = body.find(r => r.cells.length > 1 && r.cells[0].colSpan === 1);
  const mine = t.hasAttribute('data-pin');
  if (t.getAttribute('data-pin') === 'cap') set(t, 'data-pin', '');   // วัดความกว้างจริงก่อนตัดทุกครั้ง (งานเดียวกัน จอไม่กะพริบ) ไม่งั้นตัด/ไม่ตัดสลับกันเอง
  if (!row || box.scrollWidth <= box.clientWidth + 8 || t.querySelector('tbody [rowspan]:not([rowspan="1"])')
    || (!mine && [...row.cells].slice(0, 3).some(c => { const s = getComputedStyle(c); return s.position === 'sticky' && s.left !== 'auto'; }))) {
    const keep = t.getAttribute('data-stick'); clear(t); set(t, 'data-stick', keep); return;
  }
  const w = [...row.cells].slice(0, MAX).map(c => c.getBoundingClientRect().width);
  const n = pinCount(w, box.clientWidth);
  const cap = w[0] > box.clientWidth * SHARE;
  // ตัดเทียบกล่อง ไม่ใช่เทียบจอ (กล่องแคบบนจอคอม = ช่องที่ตรึงกว้างกว่ากล่อง บังช่องอื่นหมด) · มือถือกล่องเต็มจอ ใช้ 45% ของจอเท่าเดิม
  if (cap) t.style.setProperty('--pin-cap', `${Math.round((window.innerWidth <= 768 ? window.innerWidth : box.clientWidth) * CUT)}px`);
  set(t, 'data-pin', cap ? 'cap' : '');
  const left = w.map((_, i) => `${Math.round(w.slice(0, i).reduce((a, b) => a + b, 0) - parseFloat(pad.paddingLeft)) - i}px`);
  const pin = (cell, col) => {
    const on = col < n && cell.colSpan === 1;
    if (!on) { if (cell.hasAttribute('data-pc')) { set(cell, 'data-pc', null); cell.style.removeProperty('--pin-l'); cell.style.removeProperty('--pin-t'); } return; }
    set(cell, 'data-pc', col === n - 1 ? 'last' : '');
    if (cell.style.getPropertyValue('--pin-l') !== left[col]) cell.style.setProperty('--pin-l', left[col]);
    // สีแถว (เลือก/เตือน) โปร่งอยู่ ⇒ วาดซ้ำบนพื้นทึบของช่องที่ตรึง
    const tint = cell.style.backgroundColor || getComputedStyle(cell.parentElement).backgroundColor;
    if (tint && tint !== 'rgba(0, 0, 0, 0)' && tint !== 'transparent') cell.style.setProperty('--pin-t', tint); else cell.style.removeProperty('--pin-t');
  };
  const taken = [];   // หัวหลายแถว: ช่องที่ rowSpan กินลงมา
  [...(head?.rows || [])].forEach((r, ri) => {
    let col = 0;
    for (const c of r.cells) {
      while (taken[ri]?.[col]) col += 1;
      pin(c, col);
      for (let y = 0; y < c.rowSpan; y++) for (let x = 0; x < c.colSpan; x++) (taken[ri + y] ||= [])[col + x] = true;
      col += c.colSpan;
    }
  });
  for (const r of [...body, ...(t.tFoot?.rows || [])]) { let col = 0; for (const c of r.cells) { if (col >= MAX) break; pin(c, col); col += c.colSpan; } }
}

export default function TableScrollHost() {
  useEffect(() => {
    let timer = 0;
    const run = () => { timer = 0; document.querySelectorAll('table').forEach(fix); };
    const kick = () => { if (!timer) timer = setTimeout(run, 120); };
    const mo = new MutationObserver(kick);   // ไม่ฟัง attributes ⇒ ที่แปะเองไม่วนกลับมา
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('resize', kick);
    kick();
    return () => { mo.disconnect(); window.removeEventListener('resize', kick); clearTimeout(timer); };
  }, []);
  return null;
}
