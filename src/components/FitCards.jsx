import { useLayoutEffect, useRef, useState } from 'react';
import useLang from '../utils/useLang';

/* ══ 🗂️ <FitCards> — การ์ดเล็กเต็ม 1 จอพอดี แล้วกด ย้อนกลับ/ถัดไป (01/01/2570 · UI §6.87) ══
   user "ใช้การ์ดขนาดนี้ พอดี และจัดให้พอดีหน้า ค่อยมีปุ่มกด ย้อนกลับ ถัดไป แต่ไม่ทำให้สไลด์ขึ้นลง"
   · จำนวนคอลัมน์ × แถว คิดจากที่ว่างจริงของกล่อง (ResizeObserver) ห้ามใส่เลขต่อจอ — พ่อต้องเป็น flex column ที่มีความสูง (`useFitHeight`)
   · `rows` = จอเตี้ยเกินจนวัดความสูงไม่ได้ (useFitHeight คืน null) ⇒ ใช้จำนวนแถวนี้แทน แล้วยอมให้หน้าเลื่อน
   · `at` = ลำดับของชิ้นแรกที่เห็น (ไม่ใช่เลขหน้า) ⇒ หมุนจอ/ย่อหน้าต่างแล้วยังเห็นของเดิม */
const GAP = 10;
export default function FitCards({ items, render, at = 0, onAt, minW = 280, minH = 130, maxH = 180, rows: fixed = 0 }) {
  const { tr } = useLang();
  const ref = useRef(null);
  const [box, setBox] = useState(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setBox(b => (b && b.w === el.clientWidth && b.h === el.clientHeight ? b : { w: el.clientWidth, h: el.clientHeight }));
    measure();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(measure) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const fit = (len, min) => Math.max(1, Math.floor((len + GAP) / (min + GAP)));
  const cols = box ? fit(box.w, minW) : 1, rows = fixed || (box ? fit(box.h, minH) : 1);
  const cardH = fixed || !box ? minH : Math.max(minH, Math.min(maxH, Math.floor((box.h - (rows - 1) * GAP) / rows)));
  const size = cols * rows, pages = Math.max(1, Math.ceil(items.length / size)), page = Math.min(Math.floor(at / size), pages - 1), from = page * size;
  const n = (x) => Number(x).toLocaleString();
  return (
    <>
      <div ref={ref} style={fixed ? undefined : { flex: '1 1 0', minHeight: minH }}>
        {box && <div data-fit-cards={`${cols}x${rows}`} style={{ display: 'grid', gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, gridAutoRows: cardH, gap: GAP, alignContent: 'start' }}>{items.slice(from, from + size).map(x => render(x, cardH))}</div>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, flexShrink: 0 }}>
        <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{n(from + 1)}–{n(Math.min(from + size, items.length))} {tr('จาก')} {n(items.length)} {tr('รายการ')}</span>
        <span style={{ flex: 1 }} />
        {pages > 1 && <>
          <button type="button" className="pg-btn sm" disabled={page === 0} onClick={() => onAt((page - 1) * size)}>{tr('ย้อนกลับ')}</button>
          <b style={{ whiteSpace: 'nowrap' }}>{tr('หน้าที่')} {n(page + 1)} / {n(pages)}</b>
          <button type="button" className="pg-btn sm primary" disabled={page >= pages - 1} onClick={() => onAt((page + 1) * size)}>{tr('ถัดไป')}</button>
        </>}
      </div>
    </>
  );
}
