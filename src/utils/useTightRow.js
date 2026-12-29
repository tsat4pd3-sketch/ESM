import { useLayoutEffect, useState } from 'react';

/* 📏 แถวตัวกรอง (แถว 2 ของหน้า) ตกบรรทัดไหม — ตก = ปุ่มเรียงเปลี่ยนเป็นช่องเลือก ⇒ ไม่เกิดแถวที่ 3 (UI §6.80)
   เปลี่ยนแล้วค้างไว้ ไม่สลับไปมาเอง · ลองใหม่เมื่อ `sig` (ตัวเลือก/หน้าที่เปิด) หรือความกว้างจอเปลี่ยน */
export default function useTightRow(ref, active, sig) {
  const [tight, setTight] = useState(false);
  useLayoutEffect(() => {
    setTight(false);
    const again = () => setTight(false);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, [sig]);
  useLayoutEffect(() => {
    const row = ref.current?.closest('.filter-bar, .ui-filter-bar');
    if (!active || tight || !row) return undefined;
    const check = () => { if (row.offsetHeight > 48) setTight(true); };
    check();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    ro?.observe(row);
    return () => ro?.disconnect();
  }, [ref, active, tight, sig]);
  return tight;
}
