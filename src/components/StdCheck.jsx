/* ══ ➕ ชิ้นกลางของ "หน้าตรวจสอบ" (2026-12-24 · คำสั่ง user · UI §6.73) ══════════════════════════════
   *"หน้าที่ต้องใช้คนตรวจสอบ PM , 5s , Audit … ควรแสดงสถานะ เมื่อกด + คือแสดง Popup ตรวจสอบ ,แก้ไข หรือลบ"*
   · หน้า = ตารางสถานะ (รายการละแถว) · ช่องสุดท้าย = `<CheckPlus>` · ฟอร์มลงผลทั้งหมดอยู่ใน `<Modal>`
   · `<CheckState>` = ป้ายสถานะแถว (โทนจาก `toneVar` · ไม่ใช้สีอย่างเดียว ต้องมีคำ) */
import { toneVar, tint } from '../utils/statusTone';
import { IconButton } from './IconButton';
import useLang from '../utils/useLang';

export function CheckPlus({ done = false, name = '', ...rest }) {
  const { tr } = useLang();
  const what = done ? tr('แก้ไข') : tr('ตรวจสอบ');
  return (
    <IconButton data-tip={what} aria-label={`${what} ${name}`.trim()} {...rest}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
    </IconButton>
  );
}

export function CheckState({ tone = 'none', children }) {
  const c = toneVar(tone);
  return (
    <span className="st-badge" style={{ display: 'inline-block', fontSize: 11.5, fontWeight: 700, padding: '2px 9px', borderRadius: 'var(--r-pill)', color: c, background: tint(c, 'dim'), whiteSpace: 'nowrap' }}>{children}</span>
  );
}
