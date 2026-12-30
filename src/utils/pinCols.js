/* ตรึงหลายคอลัมน์ซ้าย: ระยะ left ของคอลัมน์ถัดไป = ความกว้างจริงของคอลัมน์ก่อนหน้า (เลขตายตัวเหลื่อมเมื่อช่องไฟ/รูป/ชื่อยาวเปลี่ยน)
   ใช้: <div ref={pinCols}> (กล่องเลื่อนที่ครอบ <table>) แล้วตั้ง left: 'var(--pin-1, …)' · 'var(--pin-2, …)' ที่ th/td
   ซ้อนกัน 1px ไม่ให้มีร่องเห็นของที่เลื่อนผ่านข้างหลัง */
export function pinCols(box) {
  const row = box && [...box.querySelectorAll('thead tr')].find(r => r.cells[0]?.colSpan === 1);
  if (!row || typeof ResizeObserver === 'undefined') return undefined;
  const [c1, c2] = row.cells;
  const measure = () => {
    const w1 = c1.getBoundingClientRect().width - 1;
    box.style.setProperty('--pin-1', `${w1}px`);
    if (c2) box.style.setProperty('--pin-2', `${w1 + c2.getBoundingClientRect().width - 1}px`);
  };
  const ro = new ResizeObserver(measure);
  ro.observe(c1); if (c2) ro.observe(c2);
  measure();
  return () => ro.disconnect();
}
