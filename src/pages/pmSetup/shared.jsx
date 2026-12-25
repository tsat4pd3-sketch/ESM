/* 📦 ของกลางของหน้า /pm-setup (แยกจาก `src/pages/PMSetup.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ตัวช่วยที่ใช้มากกว่า 1 ไฟล์ — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { supabaseDR } from '../../supabaseClient';
import { tint } from '../../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)

/* สีจาก token (var(--red) …) ต่อ alpha-hex ไม่ได้ (SVG/CSS parse พัง = ดำ · UI §6.17) ⇒ ย่อยเป็น -dim/-line · hex จาก DB ยังต่อ alpha ได้เหมือนเดิม */
const tintOf = (c, lvl) => {
  const m = /^var\(--(green|amber|red|blue)\)$/.exec(c || '');
  if (m) return `var(--${m[1]}-${lvl === 'line' ? 'line' : 'dim'})`;
  if (/^var\(/.test(c || '')) return lvl === 'line' ? 'var(--border2)' : 'var(--bg3)';
  return `${c}${lvl === 'line' ? '55' : '22'}`;
};

export function getPublicUrl(path) {
  if (!path) return null
  return supabaseDR.storage.from('jig-images').getPublicUrl(path).data.publicUrl
}

// ─── Styles ───────────────────────────────────────────────────────────────────
export const S = {
  page: { minHeight: '100%', background: 'var(--bg)' },   // ขอบ/ความกว้างมาจาก <Page> (UI-STANDARD 2026-09-24)
  header: { display: 'flex', paddingRight: 52, alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 28, flexWrap: 'wrap', gap: 12 },
  h1: { fontSize: 22, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)', margin: 0 },
  sub: { fontSize: 13, color: 'var(--muted)', marginTop: 4 },
  tag: (color) => ({
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    padding: '2px 8px', borderRadius: 12, fontSize: 11, fontWeight: 700,
    background: tintOf(color), color, border: `1px solid ${tintOf(color, 'line')}`,
  }),
  // ปุ่มรองในแถบ "ไปที่จุด" — btnSm ต่อ alpha-hex ท้ายสี ใช้กับ var(--…) ไม่ได้
  jumpBtn: { padding: '4px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600, whiteSpace: 'nowrap', cursor: 'pointer',
    border: '1px solid var(--border2)', background: 'var(--bg3)', color: 'var(--text2)' },
  btnSm: (color) => ({
    padding: '4px 10px', borderRadius: 6, fontSize: 12, fontWeight: 600,
    border: `1px solid ${tintOf(color, 'line')}`, background: tintOf(color), color, cursor: 'pointer',
  }),
  primaryBtn: {
    padding: '9px 18px', borderRadius: 'var(--radius)', fontSize: 14, fontWeight: 700,
    background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', cursor: 'pointer',
  },
  empty: {
    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
    padding: '60px 24px', textAlign: 'center',
    background: 'var(--card)', border: '1px dashed var(--border2)', borderRadius: 'var(--radius-lg)',
  },
  label: { fontSize: 11, fontWeight: 700, color: 'var(--muted)', letterSpacing: '0.06em', textTransform: 'uppercase', display: 'block', marginBottom: 6 },
  inputRow: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 },
  freqBtns: { display: 'flex', gap: 6, flexWrap: 'wrap' },
  freqBtn: (active) => ({
    padding: '6px 12px', borderRadius: 6, fontSize: 12, fontWeight: 600, cursor: 'pointer',
    border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border2)'}`,
    background: active ? 'var(--accent-dim)' : 'var(--bg3)',
    color: active ? 'var(--accent)' : 'var(--muted)',
  }),
  typeBtn: (active, color) => ({
    flex: 1, padding: '7px 4px', borderRadius: 6, fontSize: 11, fontWeight: 700, cursor: 'pointer',
    border: `1.5px solid ${active ? `${tint(color, 'line')}` : 'var(--border)'}`,
    background: active ? `${tint(color, 'dim')}` : 'var(--bg3)',
    color: active ? color : 'var(--muted)',
  }),
  modeBtn: (active) => ({
    flex: 1, padding: '8px 12px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer',
    border: `1.5px solid ${active ? 'var(--accent)' : 'var(--border2)'}`,
    background: active ? 'var(--accent-dim)' : 'var(--bg3)',
    color: active ? 'var(--accent)' : 'var(--muted)',
  }),
}
