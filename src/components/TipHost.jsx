import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/* 💬 tooltip กลางของ `data-tip` ทั้งแอป (2026-12-24 · คำสั่ง user "ทำ tooltip กลาง" · UI §6.68)
   ทั้งระบบเปลี่ยน `title=` → `data-tip` แล้ว แต่ CSS เดิมวาดให้เฉพาะปุ่ม Tool Bar (`.tool-tip-host`)
   ⇒ ข้อความที่เหลือ ~300 จุดหายเงียบ รวมถึง "เหตุผลที่กดปุ่มไม่ได้"
   · mount ครั้งเดียวที่ App — หน้าใส่แค่ `data-tip="…"` ห้ามเขียน tooltip เองในหน้า
   · วาดแบบ fixed ที่ body ไม่ใช่ ::after — อยู่ในตาราง/กล่องที่ overflow ก็ไม่โดนตัด และใช้กับ SVG ได้
   · เฉพาะเมาส์ + คีย์บอร์ด (Tab) — จอสัมผัสไม่มี hover แล้วป้ายจะค้าง (UI §7)
   · `.tool-tip-host` มีป้ายของตัวเองอยู่แล้ว = ข้าม ไม่งั้นขึ้น 2 ใบ */
const DELAY = 150;
const GAP = 6;
const EDGE = 8;

/* React เขียน data-tip={false} ลง DOM เป็นคำว่า "false" (ต่างจาก title ที่ไม่เขียนเลย) */
export const tipTextOf = raw => {
  const s = String(raw ?? '').trim();
  return s === 'false' || s === 'true' || s === 'null' || s === 'undefined' ? '' : s;
};

const LINE_TD = 'table:is(.tbl-line, .rec-list, .mo-list):not(.tbl-wrap) > tbody > tr > td';
/* ช่องตาราง `.tbl-line` ที่ข้อความถูกตัดด้วย … ⇒ ป้าย = ข้อความเต็มของช่อง (UI §6.71) · ไม่ถูกตัด = ไม่มีป้าย */
export const clippedTextOf = td =>
  [td, ...td.querySelectorAll('*')].some(n => n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 0) ? td.innerText.trim() : '';
/* ข้อความที่ถูกตัดด้วย … นอกตาราง (ชื่อในการ์ด ฯลฯ) ⇒ กติกาเดียวกับตาราง (25/12 · UI §6.71) */
const cutOf = t => {
  for (let n = t, i = 0; n?.nodeType === 1 && i < 4; n = n.parentElement, i++)
    if (n.scrollWidth > n.clientWidth + 1 && n.clientWidth > 0 && !/^(INPUT|SELECT|TEXTAREA)$/.test(n.tagName) && getComputedStyle(n).textOverflow === 'ellipsis') return n;
  return null;
};
const tipOf = el => tipTextOf(el.getAttribute('data-tip')) || (el.matches(LINE_TD) ? clippedTextOf(el) : cutOf(el) === el ? el.innerText.trim() : '');

/* ใต้ของที่ชี้ · ที่ไม่พอ = พลิกขึ้นบน · ไม่ให้ล้นขอบจอทั้ง 4 ด้าน */
export function placeTip(rect, tip, view, pointerX = null) {
  // ของกว้างมาก (แถวตารางทั้งแถว) ⇒ อิงเมาส์ ไม่งั้นป้ายไปโผล่กลางแถวไกลจากที่ชี้
  const cx = pointerX != null && rect.width > 240 ? pointerX : rect.left + rect.width / 2;
  const left = Math.max(EDGE, Math.min(cx - tip.width / 2, view.width - tip.width - EDGE));
  const below = rect.bottom + GAP;
  const above = rect.top - GAP - tip.height;
  const top = below + tip.height <= view.height - EDGE ? below
    : above >= EDGE ? above
    : Math.max(EDGE, view.height - tip.height - EDGE);
  return { left, top };
}

export default function TipHost() {
  const [tip, setTip] = useState(null);   // { el, text, x }
  const [pos, setPos] = useState(null);
  const box = useRef(null);

  useEffect(() => {
    let timer = 0, cur = null, viaKeyboard = false, touch = false;
    const hide = () => { clearTimeout(timer); cur = null; setTip(null); };
    const target = e => {
      const el = e.target?.closest?.(`[data-tip], ${LINE_TD}`) || (e.target?.closest?.('[title]') ? null : cutOf(e.target));
      if (el?.tagName === 'TD' && e.target.closest('[title]')) return null;   // ของในช่องมีป้ายเบราว์เซอร์แล้ว กันขึ้น 2 ใบ
      return el && !el.classList.contains('tool-tip-host') && tipOf(el) ? el : null;
    };
    const arm = (el, x) => {
      if (el === cur) return;
      hide();
      if (!el) return;
      cur = el;
      timer = setTimeout(() => {
        const text = el.isConnected ? tipOf(el) : '';
        if (text) setTip({ el, text, x });
      }, DELAY);
    };
    const over = e => { if (e.pointerType === 'mouse') arm(target(e), e.clientX); };
    const leave = e => { if (!e.relatedTarget) hide(); };   // เมาส์ออกนอกหน้าต่าง
    const down = e => { viaKeyboard = false; touch = e.pointerType !== 'mouse'; hide(); };
    /* จอสัมผัสชี้ไม่ได้ ⇒ แตะข้อความที่ถูกตัด = เห็นเต็ม (แตะที่อื่น = หาย) · ป้ายคำอธิบาย data-tip ยังไม่ขึ้นบนจอสัมผัส */
    const tap = e => { const td = touch && !e.target.closest?.('button, a, input, select') && (e.target.closest?.(LINE_TD) || cutOf(e.target)); if (td && (td.matches(LINE_TD) ? tipOf(td) : true)) arm(td, e.clientX); };
    const key = e => { viaKeyboard = e.key === 'Tab'; hide(); };
    const focus = e => { if (viaKeyboard) arm(target(e), null); };
    const on = [['pointerover', over], ['pointerout', leave], ['pointerdown', down], ['click', tap], ['keydown', key],
      ['focusin', focus], ['focusout', hide], ['scroll', hide]];
    on.forEach(([n, f]) => document.addEventListener(n, f, { capture: true, passive: true }));
    window.addEventListener('blur', hide);
    window.addEventListener('resize', hide);
    return () => {
      clearTimeout(timer);
      on.forEach(([n, f]) => document.removeEventListener(n, f, { capture: true }));
      window.removeEventListener('blur', hide);
      window.removeEventListener('resize', hide);
    };
  }, []);

  /* ของที่ชี้อยู่หายไป/ข้อความเปลี่ยนตอนจอโหลดใหม่ ⇒ ป้ายต้องตามไป ห้ามค้างลอย */
  const el = tip?.el;
  useEffect(() => {
    if (!el) return undefined;
    const t = setInterval(() => {
      const text = el.isConnected ? tipOf(el) : '';
      setTip(p => (!p || p.el !== el ? p : !text ? null : p.text === text ? p : { ...p, text }));
    }, 400);
    return () => clearInterval(t);
  }, [el]);

  useLayoutEffect(() => {
    if (!tip || !box.current) { setPos(null); return; }
    const b = box.current.getBoundingClientRect();
    setPos(placeTip(tip.el.getBoundingClientRect(), b,
      { width: document.documentElement.clientWidth, height: window.innerHeight }, tip.x));
  }, [tip]);

  if (!tip) return null;
  return createPortal(
    <div ref={box} role="tooltip" className="app-tip"
      style={pos ? { left: pos.left, top: pos.top } : { left: 0, top: 0, visibility: 'hidden' }}>
      {tip.text}
    </div>,
    document.fullscreenElement || document.body,   // เต็มจอเฉพาะกล่อง (เล่มกลยุทธ์) = ของนอกกล่องมองไม่เห็น
  );
}
