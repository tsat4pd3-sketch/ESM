/* ── <TableBox> — กรอบเดียวของตารางที่ไม่ได้ใช้ <RegTable>/<Table> ของโมดูล (UI §6.81 · 30/12 · user "ตาราง ไม่ตามมาตรฐาน") ──
   พื้นขาว + เส้นกรอบ + แถวสุดท้ายใช้เส้นของกรอบ (`.tbl-box` ใน stdBridge.css) · เลื่อนในกล่องเมื่อกว้างเกินจอ
   🔴 ห้ามวางซ้อนใน `card` ที่มี padding (กรอบซ้อนกรอบ) — ชื่อตาราง/ตัวกรองอยู่นอกกล่อง */
export default function TableBox({ maxHeight, style, children }) {
  return (
    <div className="tbl-box" style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'auto', maxHeight, ...style }}>{children}</div>
  );
}
