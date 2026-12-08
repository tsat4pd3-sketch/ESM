/* 📋 ของกลางของหน้า /daily-report (แยกจาก `src/pages/DailyReport.jsx` · refactor รอบ D 2026-12-04)
   ตัวช่วยที่ใช้ทั้งแท็บ Live (ใน DailyReport.jsx) และแท็บอื่น — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { localDateStr } from '../../utils/workDate';
import { tr } from '../../utils/i18n';

/* ─── TimeInput24 — native time picker (spinner arrows + clock UI) ───
   พนักงานคลิกลูกศรขึ้น/ลงข้างตัวเลข หรือคลิกไอคอนนาฬิกาเพื่อเลือกเวลา
   ปุ่ม "ตอนนี้" เติมเวลาปัจจุบันให้ทันที ───────────────────────── */
export function TimeInput24({ value = '', onChange, style = {} }) {
  const inputStyleLocal = {
    fontFamily: 'monospace', fontWeight: 700, fontSize: style.fontSize || 18,
    background: 'var(--bg)', color: 'var(--text)', border: '1px solid var(--border)',
    // color-scheme ตามธีมกลางใน index.css แล้ว — ห้าม hardcode 'dark' (จะกลับด้านพังใน light mode)
    borderRadius: 6, padding: '6px 8px', ...style,
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <input type="time" value={value || ''} step="60"
        onChange={e => onChange?.({ target: { value: e.target.value } })}
        style={inputStyleLocal} />
      <button type="button" title={tr('ใช้เวลาปัจจุบัน')}
        onClick={() => onChange?.({ target: { value: nowTime() } })}
        style={{ fontSize: 12, fontWeight: 700, padding: '6px 8px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg2-surf)', color: 'var(--text)', cursor: 'pointer', whiteSpace: 'nowrap' }}>
        {tr("ตอนนี้")}
      </button>
      {/* 🔴 ทวนค่าเป็นแบบ 24 ชม. เสมอ — ด่านสายตากัน AM/PM สลับ (2026-09-23)
          `<input type="time">` เก็บค่าเป็น 24 ชม. ก็จริง แต่ **แสดงผลตามเครื่อง**: มือถือ/จอที่ตั้งเป็น
          12 ชม. จะมีช่อง AM/PM แยก ถ้าคนกรอกไม่แตะมันจะค้างที่ AM ⇒ ตั้งใจ 16:19 ได้ 04:19
          (เกิดจริง Laser GOR 23/09) · ป้ายนี้ทำให้เห็นค่าจริงก่อนกดบันทึก */}
      {value ? (
        <span style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 800, color: 'var(--muted)', whiteSpace: 'nowrap' }}
          title={tr('ค่าที่จะถูกบันทึก (นาฬิกา 24 ชม.)')}>= {String(value).slice(0, 5)} {tr('น.')}</span>
      ) : null}
    </div>
  );
}

/* ─── Helpers ────────────────────────────────────────────────── */
// ✅ local Thai date — never toISOString() which returns UTC
export const today = () => localDateStr(new Date());
// work date ตามกฎ CLAUDE.md: ก่อน 08:00 = วันก่อนหน้า (กะดึกข้ามวัน) — ใช้กับทุกจุดที่เป็น work_date semantics
// ส่ง Date เข้าไปได้เพื่อหา work date ของเวลานั้นๆ (default = ตอนนี้)
export const workDate = (at = new Date()) => {
  const d = new Date(at);
  if (d.getHours() < 8) d.setDate(d.getDate() - 1);
  return localDateStr(d);
};
export const nowTime = () => new Date().toTimeString().slice(0, 5);
export const fmtMin = (min) => {
  if (!min && min !== 0) return '—';
  const m = Math.round(min);
  return m >= 60 ? `${Math.floor(m / 60)} ${tr("ชม.")} ${m % 60} ${tr("นาที")}` : `${m} ${tr("นาที")}`;
};

export const CAT_META = {
  unplanned: { label: 'นอกแผน', color: 'var(--red)', bg: 'var(--red-dim)' },
  planned:   { label: 'ในแผน',  color: 'var(--green)', bg: 'var(--green-dim)' },
};

/* 🎨 ชิป "ข้อเท็จจริง" — ไม่มีสี (25/11 · คำสั่ง user "สีสันเยอะจนดูไม่ formal")
   กติกา UI §6.35: **1 แถว = ชิปสีได้ไม่เกิน 1 ตัว** ที่เหลือเป็นเส้นขอบเทา
   ⇒ เลขนับ/ช่วงเวลา/รหัสใบ/ป้ายประเภท = `CHIP_N` · เก็บสีไว้ให้ "สิ่งที่ต้องลงมือ" เท่านั้น (NG) */
export const CHIP_N = { fontSize: 11, padding: '1px 7px', borderRadius: 'var(--r-pill)',
  background: 'transparent', border: '1px solid var(--border2)', color: 'var(--text2)', fontWeight: 700 };


/* ─── Shared UI helpers ──────────────────────────────────────── */
export function Field({ label, children }) {
  return (
    <div>
      <label style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600, display: 'block', marginBottom: 4 }}>{label}</label>
      {children}
    </div>
  );
}

export const inputStyle = {
  width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)',
  background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box',
};
export const saveBtnStyle = {
  background: 'var(--green)', color: '#fff', border: 'none', borderRadius: 8,
  padding: '8px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer',
};
export const cancelBtnStyle = {
  background: 'var(--bg2)', color: 'var(--text)', border: '1px solid var(--border)',
  borderRadius: 8, padding: '8px 16px', fontSize: 13, cursor: 'pointer',
};
