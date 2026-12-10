/* ══ 🧩 Store Usage — ชิ้นส่วนหน้าตาที่ใช้ร่วมกันทั้งโมดูล (08/12 · loop หลัก · ยุบสำเนาจาก 5 ไฟล์) ══
   เดิม `StoreUsage.jsx` · `dashboard.jsx` · `shop.jsx` · `setting.jsx` · `history.jsx` ต่างคนต่างประกาศ
   ชิป/ป้ายสถานะ/สไตล์ตาราง/ตัวจัดรูปเลข เอง (ป้าย "อนุมัติแล้ว" หน้าหนึ่งเขียว อีกหน้าเหลือง)
   🔴 ไฟล์ในโมดูลนี้ **import จากที่นี่ ห้ามประกาศซ้ำในหน้า**
   · ป้าย/โทนสถานะ = `STOCK_STATUS_META` / `DOC_STATUS_META` (`src/utils/storeUsage.js`) — ไฟล์นี้แค่วาด
   · ทั้งระบบยังไม่มีชิปกลาง (UI §0.1 ของใหม่ต้องให้ user เคาะก่อนกวาดทั้งระบบ) ⇒ ชิปอยู่ระดับโมดูลไปก่อน
   · วันที่-เวลา = `fmtDateTime` ของกลาง (ปี พ.ศ./ค.ศ. ตามภาษา) · ปี = `yearDisplay()` · ห้าม `toLocaleString` เอง
   📄 docs/modules/store-usage.md §ของกลาง */
import NoticeBar from '../../components/NoticeBar';
import { toneDim, toneVar } from '../../utils/statusTone';
import { fmtDateTime } from '../../utils/dateFormat';
import { STOCK_STATUS_META, DOC_STATUS_META } from '../../utils/storeUsage';
import { tr } from '../../utils/i18n';

/* ── สไตล์ (token เท่านั้น · ห้ามเลขมุมโค้ง/สีดิบ) ── */
/** แผงในหน้า = พื้น `--card-surf` + มุม `--r-lg` (UI §6.17) */
export const card = { border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', background: 'var(--card-surf)', padding: 14 };
/** ช่องกรอกในฟอร์ม/ตะกร้า (ไม่ใช่ในแถบกรอง — ในแถบกรองใช้ <FilterBar> ไม่ใส่ style) */
export const inp = { padding: '6px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 13 };
export const th = { textAlign: 'left', padding: '7px 8px', fontSize: 12, color: 'var(--muted)', fontWeight: 800, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
export const td = { padding: '6px 8px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };
export const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
export const muted = { fontSize: 12, color: 'var(--muted)' };
export const mono = { fontFamily: 'var(--font-mono, monospace)' };
/** ปุ่มหน้าตาลิงก์ (ข้อความในตาราง) — ไม่ใช้ `all:'unset'` เพราะลบเส้นโฟกัสคีย์บอร์ดทิ้ง */
export const linkBtn = { background: 'none', border: 'none', padding: 0, font: 'inherit', color: 'var(--accent)', cursor: 'pointer', textAlign: 'left' };
/** ลิงก์ในแอป (react-router `<Link>`) — สี accent ไม่ใช่สีม่วง/น้ำเงินของเบราว์เซอร์ */
export const linkStyle = { color: 'var(--accent)' };

/* ── ตัวจัดรูป ── */
/** ตัวเลข: ไม่มีค่า = "—" (ห้ามโชว์ 0) */
export const fmt = (n, d = 2) => (n == null || n === '' || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
/** วัน-เวลา = ของกลาง `fmtDateTime` (DD/MM/YY HH:MM · ปีตามภาษา) */
export const fmtTs = (ts) => (ts ? fmtDateTime(ts) || '—' : '—');

/* ── ชิ้นส่วน ── */
/** ชิปสถานะ = พื้น -dim + ตัวสี (หน้าตาเดียวกับชิปสถานะใน /line-stock) */
export function Chip({ tone = 'none', children, title }) {
  return <span title={title} style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)', background: toneDim(tone), color: toneVar(tone), whiteSpace: 'nowrap' }}>{children}</span>;
}
/** ชิปสถานะสต็อก (`stockStatus()`) · ไม่มีสถานะ = "—" */
export function StockChip({ st }) {
  const m = STOCK_STATUS_META[st];
  if (!m) return <span style={muted}>—</span>;
  return <Chip tone={m.tone} title={`${tr('ในไฟล์สโตร์:')} ${m.file}`}>{tr(m.label)}</Chip>;
}
/** ชิปสถานะใบ · สถานะที่ไม่รู้จัก = บอกว่าไม่รู้จัก (ห้ามโชว์รหัสดิบ) */
export function DocChip({ st }) {
  const m = DOC_STATUS_META[st];
  return <Chip tone={m?.tone || 'none'} title={m ? undefined : String(st || '')}>{m ? tr(m.label) : tr('สถานะไม่รู้จัก')}</Chip>;
}
/** แถบแจ้ง = ของกลาง NoticeBar (โทน 'none'/'good' ของโมดูล → info/ok) */
const NB_TONE = { none: 'info', good: 'ok', warn: 'warn', bad: 'bad', info: 'info', ok: 'ok' };
export const Notice = ({ tone = 'warn', children }) => <NoticeBar tone={NB_TONE[tone] || tone} style={{ marginBottom: 0 }}>{children}</NoticeBar>;
/** ชื่อรายการมาก่อน · เลข MAT ตามหลัง — ลำดับเดียวกับ <MatLabel> ทั้งระบบ */
export const ItemLabel = ({ it, sub }) => (
  <div>
    <div style={{ fontWeight: 600 }}>{it?.name || '—'}</div>
    <div style={{ fontSize: 11, color: 'var(--muted)' }}><span style={mono}>MAT {it?.mat_no || '—'}</span>{sub ? <> · {sub}</> : null}</div>
  </div>
);
