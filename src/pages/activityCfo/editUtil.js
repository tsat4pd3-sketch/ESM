/* ══ 🌍 CFO → Edit Data — ค่าคงที่/ตัวช่วยร่วม (ไฟล์ข้อมูลล้วน · ใช้ทั้ง useEditCfo.jsx และ editParts.jsx) ══ */
import { dateLocale } from '../../utils/i18n';

export const nf4 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
export const f4 = (v) => (v == null ? '-' : nf4.format(v));
export const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
export const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '8px 10px', textAlign: 'left', whiteSpace: 'nowrap', zIndex: 1, textTransform: 'none', letterSpacing: 'normal' };
export const td = { padding: '6px 10px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)' };
export const num = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
export const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
export const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
export const monthsLong = () => Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2026, i, 1)).toLocaleString(dateLocale(), { month: 'long', timeZone: 'UTC' }));
export const monthKey = (year, m) => `${year}-${String(m).padStart(2, '0')}-01`;

