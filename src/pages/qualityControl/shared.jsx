/* 📦 ของกลางของหน้า /qa (แยกจาก `src/pages/QualityControl.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ตัวช่วยที่ใช้มากกว่า 1 ไฟล์ — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { tint } from '../../utils/statusTone';
import { ALL } from '../../utils/filterLabels';
import { dateLocale } from '../../utils/i18n';

/* ตัวกรองสถานะใบ NCR / CAPA (UI-STANDARD 2026-09-24) — ค่า state เดิม 'all'/'active'/'closed' */
export const STATUS_SEG = [
  { value: 'all', label: ALL.status },
  { value: 'active', label: 'ค้างดำเนินการ' },
  { value: 'closed', label: 'ปิดแล้ว' },
];

/* ── Date helpers (ห้ามใช้ toISOString() หา work date — ดู CLAUDE.md) ─────── */
export const fmtD = (s) => s ? new Date(s + (s.length === 10 ? 'T00:00:00' : '')).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'short', year: '2-digit' }) : '—';

/* ── Shared UI atoms ────────────────────────────────────────────────────── */
export const inputSt = {
  width: '100%', padding: '8px 10px', borderRadius: 8, fontSize: 13,
  background: 'var(--bg3)', border: '1px solid var(--border2)', color: 'var(--text)',
};
export const btnSt = (bg = 'var(--accent)', color = bg === 'var(--accent)' ? 'var(--accent-ink)' : '#fff') => ({
  padding: '8px 16px', borderRadius: 8, border: 'none', cursor: 'pointer',
  fontWeight: 700, fontSize: 13, background: bg, color,
});
export const ghostBtn = {
  padding: '7px 14px', borderRadius: 8, cursor: 'pointer', fontWeight: 600, fontSize: 12,
  background: 'var(--bg3)', border: '1px solid var(--border2)', color: 'var(--text2)',
};
export const cardSt = {
  background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: 16,
};
export const thSt = { padding: '7px 10px', textAlign: 'left', fontSize: 11, color: 'var(--muted)', fontWeight: 700, whiteSpace: 'nowrap', borderBottom: '1px solid var(--border2)' };
export const tdSt = { padding: '7px 10px', fontSize: 12.5, color: 'var(--text)', borderBottom: '1px solid var(--border)', verticalAlign: 'top' };

export function Chip({ label, color }) {
  return (
    <span style={{
      display: 'inline-block', padding: '2px 9px', borderRadius: 'var(--r-pill)', fontSize: 11, fontWeight: 700,
      color, background: `${tint(color, 'dim')}`, border: `1px solid ${tint(color, 'line')}`, whiteSpace: 'nowrap',
    }}>{label}</span>
  );
}

/* `unit` = หน่วยท้ายเลข (UI §6.18 ข้อ 4 — เลขลอยๆ ตอบไม่ได้ว่ามากหรือน้อย)
   `primary` = ใบพระเอกของแถว (ข้อ 1) — แถวนี้คือ PPM: เป็นตัวเดียวที่เทียบข้ามไลน์/ข้ามเดือนได้
   ส่วนยอดผลิต/NG เป็นเลขดิบที่ขึ้นกับว่าเดือนนี้ผลิตเยอะแค่ไหน */
export function KpiCard({ label, value, sub, color = 'var(--text)', unit = '', primary = false }) {
  return (
    <div style={{ ...cardSt, padding: primary ? '15px 20px' : '13px 16px',
      minWidth: primary ? 190 : 130, flex: primary ? '1.6 1 190px' : '1 1 130px' }}>
      <div style={{ fontSize: primary ? 12 : 11, color: 'var(--muted)', fontWeight: 700, marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: primary ? 38 : 24, fontWeight: 900, color, lineHeight: 1.1 }}>
        {value ?? '—'}
        {value != null && unit && <span style={{ fontSize: primary ? 16 : 12, fontWeight: 600, color: 'var(--text2)', marginLeft: 3 }}>{unit}</span>}
      </div>
      {sub && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>{sub}</div>}
    </div>
  );
}

export function Modal({ title, onClose, children, width = 560 }) {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 3000, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        padding: '5vh 12px', overflowY: 'auto',
      }}
      /* ตั้งใจไม่ปิดเมื่อคลิกพื้นหลัง — กันเผลอกดแล้วข้อมูลในฟอร์มหาย ปิดได้จากปุ่ม ✕/ยกเลิกเท่านั้น */
    >
      <div style={{
        background: 'var(--card-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)',
        width: `min(${width}px, 96vw)`, boxShadow: 'var(--shadow-lg)', maxHeight: '90vh',
        display: 'flex', flexDirection: 'column',
      }}>
        <div style={{ padding: '14px 18px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 800, fontSize: 15 }}>{title}</div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 18, cursor: 'pointer' }}>✕</button>
        </div>
        <div style={{ padding: 18, overflowY: 'auto' }}>{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children, span }) {
  return (
    <div style={{ gridColumn: span ? '1 / -1' : undefined }}>
      <div style={{ fontSize: 11.5, color: 'var(--muted)', fontWeight: 700, marginBottom: 4 }}>{label}</div>
      {children}
    </div>
  );
}
