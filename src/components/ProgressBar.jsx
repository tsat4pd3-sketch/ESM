/* ══ ▬ <ProgressBar> — แถบความคืบหน้าตัวเดียวทั้งระบบ (2026-12-08 · ตัวอย่างให้ user เคาะ — ใช้ก่อนที่ 100P & CR) ══
   เดิมวาดเองซ้ำหลายหน้า (CFO PctBar · Smart Factory · 5S · PlanTip) สูง/สี/ป้ายคนละแบบ
   · `value` = % (0–100 · เกิน 100 ได้ แถบเต็มแล้วเขียนเลขจริง) · **`null` = "—" ไม่วาดแถบ (ห้ามโชว์ 0)**
   · `target` = ขีดเป้าบนราง (ไม่ส่ง = ไม่มีขีด) · `tone` = good|warn|bad|info|none — สีของแถบ **มีความหมายเท่านั้น** (UI §6.17)
     ไม่ส่ง = ฟ้า (`info` = ข้อมูล ไม่ใช่สถานะ) · อยากให้มีสีสถานะ ให้ตัดสินจากที่อื่น (scoreDef/statusOf) แล้วส่งเข้ามา ห้ามตั้งเกณฑ์ในตัวแถบ
   · `label` = ข้อความแทนตัวเลขท้ายแถบ · `showValue={false}` = ไม่เขียนเลข */
import { toneVar } from '../utils/statusTone';

const fmt = (v) => `${Number.isInteger(v) ? v : v.toFixed(1)}%`;

/** @param {{ value: number|null, target?: number, tone?: string, label?: any, showValue?: boolean, height?: number, width?: number|string, title?: string }} p */
export default function ProgressBar({ value, target, tone = 'info', label, showValue = true, height = 8, width = '100%', title }) {
  const v = value == null || !Number.isFinite(Number(value)) ? null : Number(value);
  const fill = v == null ? 0 : Math.max(0, Math.min(100, v));
  const t = target == null || !Number.isFinite(Number(target)) ? null : Math.max(0, Math.min(100, Number(target)));
  return (
    <span title={title} style={{ display: 'inline-flex', alignItems: 'center', gap: 8, width, minWidth: 0, verticalAlign: 'middle' }}>
      <span role="progressbar" aria-valuenow={v ?? undefined} aria-valuemin={0} aria-valuemax={100}
        style={{ position: 'relative', flex: 1, minWidth: 40, height, borderRadius: 999, background: 'var(--bg3)', overflow: 'hidden' }}>
        {v != null && <span style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${fill}%`, borderRadius: 999, background: toneVar(tone) }} />}
        {t != null && <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: `calc(${t}% - 1px)`, width: 2, background: 'var(--text2)' }} />}
      </span>
      {showValue && (
        <span style={{ fontSize: 12, fontWeight: 700, color: v == null ? 'var(--muted)' : 'var(--text)', fontVariantNumeric: 'tabular-nums', minWidth: 44, textAlign: 'right', whiteSpace: 'nowrap' }}>
          {label ?? (v == null ? '—' : fmt(v))}
        </span>
      )}
    </span>
  );
}
