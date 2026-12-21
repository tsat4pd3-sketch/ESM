/* ══ 🎚️ Switch — เปิด/ปิด "การแสดงผล" ที่มีผลทันที (2026-12-21 · UI-CONVENTIONS §6.67) ══════════
   <Switch checked={showDone} onChange={setShowDone}>{tr('แสดงที่รับแล้ว')}</Switch>

   • ใช้กับของที่ "กดแล้วจอเปลี่ยนเลย ไม่เขียนฐานข้อมูล": แสดง…/ซ่อน…/เฉพาะ… · โหมดมืด
   • 🔴 ห้ามใช้กับช่องในฟอร์มที่ต้องกดบันทึก (ใช้ checkbox) และห้ามเขียน DB จากสวิตช์ (UI §ห้ามแตะครั้งเดียวแล้วเขียน)
   • ป้ายต้องเป็น "ชื่อของสิ่งที่เปิด" และไม่เปลี่ยนตามสถานะ — ป้ายที่สลับไปมาคู่กับสวิตช์อ่านได้ 2 แบบ
   • สถานะบอกด้วยตำแหน่งปุ่มกลม + ขอบ ไม่ใช่สีอย่างเดียว · สูงเท่าช่องกรองอื่น (--ctl-h) */

/** เฉพาะตัวราง — สำหรับแถวเมนูที่ทั้งแถวเป็นปุ่มอยู่แล้ว (แถวแม่ต้องใส่ role="switch" + aria-checked เอง) */
export function SwitchTrack({ on }) {
  return <span aria-hidden="true" className={`sw-track${on ? ' on' : ''}`}><i /></span>;
}

export default function Switch({ checked, onChange, disabled, title, children }) {
  const on = !!checked;
  return (
    <button type="button" role="switch" aria-checked={on} className="sw" disabled={disabled} title={title}
      onClick={() => onChange && onChange(!on)}>
      <SwitchTrack on={on} />
      <span className="sw-txt">{children}</span>
    </button>
  );
}
