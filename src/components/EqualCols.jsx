/* ── <EqualCols> — ตารางหัวเดียวกันที่ซ้อนหลายชุดในหน้าเดียว ช่องต้องตรงกันทุกชุด (UI §6.85 · 2027-01-01 · user "จัดช่องตารางให้เท่ากัน") ──
   ปล่อยให้เบราว์เซอร์แบ่งเอง = แต่ละตารางกว้างตามข้อความของตัวเอง ช่องจึงเยื้องกัน
   ใช้คู่กัน: `<table style={{ ...eqTable(960) }}><EqualCols w={[20, 20, 11]} />…`
   · `w` = สัดส่วนต่อคอลัมน์ (ระบบคิดเป็น % ให้) · คอลัมน์ที่ไม่ได้วาด = ใส่ค่าเท็จ (`canEdit && 10`) · `[14, 'mat-col']` = ช่องที่มีคลาสซ่อนบนมือถือ
   · `eqTable(min)` = แคบกว่านี้ให้เลื่อนในกล่องแทนการบีบช่อง */
export const eqTable = (minWidth) => ({ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed', minWidth });

export default function EqualCols({ w }) {
  const cols = w.filter(Boolean).map(c => (Array.isArray(c) ? c : [c]));
  const sum = cols.reduce((a, [x]) => a + x, 0);
  return <colgroup>{cols.map(([x, cls], i) => <col key={i} className={cls} style={{ width: `${(x / sum) * 100}%` }} />)}</colgroup>;
}
