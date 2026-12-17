import useBusyAction from '../utils/useBusyAction';

/* ══ ⏳ BusyButton / useBusyAction — ปุ่มที่ "กำลังทำงาน" (2026-12-15 · UI-CONVENTIONS §6.58) ══════════
   ปัญหาเดิม: ~85 หน้าเขียน `disabled={saving}` เองคนละแบบ · บางหน้ากันกดซ้ำด้วย ref แต่จอไม่บอกอะไรเลย
   (กดแล้วเงียบ ⇒ คนกดซ้ำ) · บางหน้ากันด้วย state อย่างเดียว ⇒ แตะเบิ้ลเร็วกว่ารอบ render = ยิงซ้ำ 2 ครั้ง
   (เคยได้หัวใบ+เลขใบซ้ำ 2 ใบ · audit handheld 20/10)

   กติกา:
   1. กันกดซ้ำด้วย **ref (ทันที ไม่รอ render)** + โชว์ด้วย state — ครั้งที่ 2 ระหว่างที่ครั้งแรกยังไม่จบ = ไม่ทำอะไร
   2. ระหว่างทำงาน: ปุ่ม disabled + `aria-busy` + วงหมุนหน้าป้าย · ป้ายเดิมคงอยู่ (ความกว้างไม่กระโดด)
      ส่ง `busyLabel` ได้ถ้าอยากเปลี่ยนคำ ("กำลังบันทึก…")
   3. `onClick` คืน Promise ได้ — จบ (สำเร็จ/ล้ม) แล้วปลดเอง · error ไม่ถูกกลืน (โยนต่อให้หน้าจัดการ/console)
   4. หน้าที่ต้องรู้สถานะไปใช้ที่อื่น (เช่น `<Modal busy>` กันปิดกลางคันบันทึก) ใช้ `useBusyAction(fn)` (`utils/useBusyAction.js`) แล้วส่ง
      `busy={…}` เข้าปุ่ม — ห้ามทำตัวกันกดซ้ำชุดที่ 2 เองในหน้า
   หน้าตา = `.pg-btn` (§6.35) · `variant` = 'primary' | 'danger' | undefined · `size="sm"` = แถวตาราง/การ์ด
   `bare` = คงหน้าตาเดิมของหน้า (ส่ง `style`/`className` เอง · ไม่ใส่ `.pg-btn`) — ใช้ตอนกวาดหน้าที่ปุ่มยังเป็นสไตล์ของหน้าเอง
   (ปุ่มสีใหญ่หน้างาน DailyReport ฯลฯ) ได้พฤติกรรมครบเหมือนกัน · ย้ายหน้าตาเป็น `.pg-btn` = งานแยก
   children เป็นฟังก์ชัน `(busy) => …` = ปุ่มที่เนื้อในเป็นเลย์เอาต์ของตัวเอง (ไอคอน+ข้อความ 2 บรรทัด · ช่องปฏิทิน)
   ⇒ ไม่ห่อ `<span>` และไม่วางวงหมุนให้ — หน้าวาง `<span className="busy-spin" />` เองตรงที่เหมาะ (16/12 · UI §6.58 ข้อ 11)
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

export default function BusyButton({
  onClick, busy: extBusy = false, busyLabel, variant, size, bare = false, disabled = false,
  className = '', children, type = 'button', ...rest
}) {
  const [run, selfBusy] = useBusyAction(onClick);
  const on = selfBusy || extBusy;
  const cls = (bare ? ['busy-btn', className] : ['pg-btn', variant, size === 'sm' ? 'sm' : '', 'busy-btn', className]).filter(Boolean).join(' ');
  return (
    <button type={type} className={cls} disabled={disabled || on} aria-busy={on || undefined}
      onClick={(e) => { run(e); }} {...rest}>
      {typeof children === 'function' ? children(on) : (<>
        {on && <span className="busy-spin" aria-hidden="true" />}
        <span>{on && busyLabel ? busyLabel : children}</span>
      </>)}
    </button>
  );
}
