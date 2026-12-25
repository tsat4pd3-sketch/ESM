/* ◀ ▶ แถวเดียวที่เลื่อนซ้าย/ขวาได้ (2026-12-25 · user "ต้องแถวเดียว ถ้ายาวก็เพิ่มลูกศร กดเลื่อน ซ้าย ขวา" · UI §6.74)
   พอดีจอ = ไม่มีลูกศร · ล้น = ◀ ▶ ท้ายแถว สุดทาง = จาง · แท็บใช้ `TabBar` ไม่ใช่ตัวนี้ */
import { useEffect, useRef, useState } from 'react';
import useLang from '../utils/useLang';

export default function ScrollRow({ children, gap = 4 }) {
  const { tr } = useLang();
  const ref = useRef(null);
  const [edge, setEdge] = useState({ l: false, r: false });
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => {
      const l = el.scrollLeft > 1, r = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEdge(p => (p.l === l && p.r === r ? p : { l, r }));
    };
    measure();
    el.addEventListener('scroll', measure, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => { el.removeEventListener('scroll', measure); ro?.disconnect(); };
  }, [children]);
  const go = d => ref.current?.scrollBy({ left: d * ref.current.clientWidth * 0.8, behavior: 'smooth' });
  const arrow = (on, d, glyph, name) => (
    <button type="button" onClick={() => go(d)} disabled={!on} aria-label={name}
      style={{ flexShrink: 0, width: 26, height: 26, padding: 0, borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'var(--card)',
        color: 'var(--text)', fontSize: 11, cursor: on ? 'pointer' : 'default', opacity: on ? 1 : 0.4 }}>{glyph}</button>
  );
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0, flex: 1 }}>
      <div ref={ref} style={{ display: 'flex', gap, alignItems: 'center', overflowX: 'auto', scrollbarWidth: 'none', minWidth: 0, flex: 1 }}>{children}</div>
      {(edge.l || edge.r) && <>{arrow(edge.l, -1, '◀', tr('เลื่อนซ้าย'))}{arrow(edge.r, 1, '▶', tr('เลื่อนขวา'))}</>}
    </div>
  );
}
