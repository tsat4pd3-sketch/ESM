/* 📦 ของกลาง (cardSt · Badge) ของหน้า /adoption-outlook (แยกจาก `src/pages/AdoptionOutlook.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-10)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */


/* ── UI atoms ─────────────────────────────────────────────────────────────────────────── */
export const cardSt = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 14 };
export const Badge = ({ tone, children }) => {
  const c = tone === 'real' ? '#22c55e' : tone === 'guess' ? '#f59e0b' : tone === 'sim' ? '#a78bfa' : 'var(--muted)';
  const dashed = tone === 'guess' || tone === 'sim';   // ของที่ "ยังไม่จริง" ใช้เส้นประเสมอ
  return <span style={{
    fontSize: 11, fontWeight: 700, color: c, whiteSpace: 'nowrap',
    border: `1px ${dashed ? 'dashed' : 'solid'} ${c}`, borderRadius: 'var(--r-xs)', padding: '1px 6px',
  }}>{children}</span>;
};
