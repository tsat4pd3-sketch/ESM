/* ══ 🙂 <PassFace> — หน้ายิ้ม/เฉย/บึ้ง "ผ่าน / เฉียด / ไม่ผ่าน" ตัวเดียวทั้งระบบ (2026-12-08 · ตัวอย่างให้ user เคาะ — ใช้ก่อนที่ 100P & CR) ══
   เดิม 100P/KPI วาดด้วยตัวอักษร ☺ 😐 ☹ ปนกัน (☺/☹ = ตัวอักษรขาวดำเล็ก · 😐 = อีโมจิสีเหลืองใหญ่) ⇒ 3 ระดับขนาดไม่เท่ากัน
   และสีของอีโมจิไม่ตามธีม · ตัวนี้ = เส้น SVG สีเดียว `currentColor` (แบบ `<ShiftGlyph>` §6.41) — รูปหน้าต่างกัน + สีสถานะ + คำ
   ⇒ **ไม่สื่อด้วยสีอย่างเดียว** (จอ TV สีเพี้ยน · ตาบอดสี — §6.26 ข้อ 3)
   · `level` = ผลจาก `scoreDef().status` / `statusOf()` เท่านั้น: good | warn | bad | none (unknown = none) — **ห้ามตัดสินระดับในตัวนี้**
   · คำ = `statusLabel()` (`utils/statusTone.js` ที่เดียว) · `compact` = หน้าเปล่า + tooltip (ช่องตารางแคบ) · `none` = ขีด "–" เทา (ไม่วาดหน้า) */
import { statusLabel, toneVar } from '../utils/statusTone';
import { tr } from '../utils/i18n';

const MOUTH = {
  good: 'M8.2 14.2c1 1.5 2.3 2.2 3.8 2.2s2.8-.7 3.8-2.2',   // ยิ้ม
  warn: 'M8.4 15h7.2',                                    // เฉย
  bad:  'M8.2 16.4c1-1.5 2.3-2.2 3.8-2.2s2.8.7 3.8 2.2',   // บึ้ง
};

/** @param {{ level: 'good'|'warn'|'bad'|'none'|'unknown'|null, compact?: boolean, size?: number, label?: string }} p */
export default function PassFace({ level, compact = false, size = 18, label }) {
  const lv = MOUTH[level] ? level : 'none';
  const word = label || tr(statusLabel(lv));
  if (lv === 'none') {
    return <span title={word} aria-label={word} style={{ color: 'var(--muted)', fontWeight: 700 }}>–{!compact && <span style={{ fontSize: 12, fontWeight: 600, marginLeft: 6 }}>{word}</span>}</span>;
  }
  return (
    <span title={compact ? word : undefined} aria-label={compact ? word : undefined}
      style={{ display: 'inline-flex', alignItems: 'center', gap: 6, color: toneVar(lv), fontWeight: 700, fontSize: 12, whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true" style={{ flexShrink: 0 }}>
        <circle cx="12" cy="12" r="9.2" />
        <circle cx="9" cy="9.8" r="0.9" fill="currentColor" stroke="none" />
        <circle cx="15" cy="9.8" r="0.9" fill="currentColor" stroke="none" />
        <path d={MOUTH[lv]} />
      </svg>
      {!compact && <span>{word}</span>}
    </span>
  );
}
