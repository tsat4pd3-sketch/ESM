import { monthsShort, yearDisplay } from './dateFormat.js';

/* 📅 ช่องวันที่แบบไทยทั้งแอป (ui-standard §12.2 `.ui-date` · 2026-12-26 · user เลือก "แก้ตารางให้ตรง UI STD")
   เบราว์เซอร์วาด `<input type="date">` เป็น mm/dd/yyyy ตามภาษาเครื่อง ⇒ ให้เห็นเป็น "2 ก.พ. 2569" ทุกช่องเหมือนกัน
   · ติดตั้งครั้งเดียวที่ main.jsx — หน้าใช้ `<input type="date">` ตามเดิม ห้ามวาดช่องวันที่เอง
   · ค่าในช่องไม่ถูกแตะ (ยังเป็น yyyy-mm-dd · onChange/min/max เดิม) — เติมแค่ `data-th` ให้ CSS วาดข้อความ
   · กำลังพิมพ์ตัวเลขเอง (`data-typing`) = โชว์ช่องพิมพ์ของเบราว์เซอร์ ออกจากช่องแล้วกลับเป็นไทย
   · เฉพาะ Chromium (วาด ::before ในช่องวันที่ได้) — iPhone/iPad ใช้รูปแบบไทยของเครื่องอยู่แล้ว */
const SEL = 'input[type="date"], input[type="month"], input[type="datetime-local"]';

/** ข้อความที่คนเห็น · ค่าว่าง/อ่านไม่ได้ = '-' */
export function dateFieldText(type, value) {
  const m = /^(\d{4,6})-(\d{2})(?:-(\d{2}))?(?:T(\d{2}:\d{2}))?/.exec(value || '');
  if (!m) return '-';
  const my = `${monthsShort()[Number(m[2]) - 1]} ${yearDisplay(m[1])}`;
  if (type === 'month') return my;
  return `${Number(m[3])} ${my}${type === 'datetime-local' && m[4] ? ` ${m[4]}` : ''}`;
}

export function installThaiDateFields(root = document) {
  if (!window.chrome && !/Chrom(e|ium)\//.test(navigator.userAgent)) return () => {};
  const paint = (el) => {
    const text = dateFieldText(el.type, el.value);
    if (el.getAttribute('data-th') !== text) el.setAttribute('data-th', text);
  };
  const scan = (node) => {
    if (node.nodeType !== 1) return;
    if (node.matches(SEL)) paint(node);
    node.querySelectorAll(SEL).forEach(paint);
  };
  const mo = new MutationObserver((list) => list.forEach((m) => {
    if (m.type === 'childList') m.addedNodes.forEach(scan);
    else if (m.target.matches(SEL)) paint(m.target);
  }));
  // React เขียน attribute `value` ตามค่าที่ควบคุม ⇒ หน้าเปลี่ยนวันที่เอง (ปุ่ม ◀ ▶) ก็ขยับตาม
  mo.observe(root.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['value', 'type'] });

  const field = (e) => (e.target?.matches?.(SEL) ? e.target : null);
  const changed = (e) => { const el = field(e); if (el) paint(el); };
  // หน้าไม่รับค่าใหม่ (React คืนค่าเดิม) ⇒ อ่านซ้ำหลังวาดเสร็จ
  const settle = (e) => { changed(e); const el = field(e); if (el) requestAnimationFrame(() => paint(el)); };
  const key = (e) => { const el = field(e); if (el && !el.readOnly && (/^\d$/.test(e.key) || /^(Arrow(Up|Down|Left|Right)|Backspace|Delete)$/.test(e.key))) el.setAttribute('data-typing', ''); };
  const done = (e) => { const el = field(e); if (el) { el.removeAttribute('data-typing'); paint(el); } };
  const on = [['input', settle], ['change', settle], ['keydown', key], ['focusout', done], ['pointerdown', done]];
  on.forEach(([n, f]) => root.addEventListener(n, f, true));
  scan(root.documentElement);
  return () => { mo.disconnect(); on.forEach(([n, f]) => root.removeEventListener(n, f, true)); };
}
