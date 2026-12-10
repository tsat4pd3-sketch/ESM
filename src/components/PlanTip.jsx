/* ══ 💬 การ์ดลอยเมื่อชี้แถวแผนงาน (29/11 · คำสั่ง user "เอาเม้าส์ชี้ ข้อมูลที่ซ่อนอยู่ popup แสดงขึ้นมา · ดูสมาร์ทกว่านี้ ไม่ใช่ขาวดำพื้นๆ") ══
   ใช้คู่กับ <PlanGantt> แทน title ของเบราว์เซอร์ · ตามเมาส์ · ชนขอบจอ = พลิกไปอีกฝั่ง · pointer-events none (ไม่บังการคลิก)
   เนื้อหา: ชื่อเต็ม · ผู้รับผิดชอบ · ป้ายสถานะ (สีตามสถานะ) · แผน (ช่วงวัน + จำนวนวัน) · วันเสร็จจริง · แถบ % · หมายเหตุ
   · สีจาก token เท่านั้น */
import { tr } from '../utils/i18n';
import { fmtDate } from '../utils/dateFormat';
import { daysOf } from '../utils/planTasks.js';

const W = 320;
const toneVar = (t) => (t === 'muted' ? 'var(--border2)' : `var(--${t})`);

const Row = ({ k, children }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '88px 1fr', gap: 8, fontSize: 12, lineHeight: '18px' }}>
    <span style={{ color: 'var(--muted)' }}>{tr(k)}</span><span style={{ color: 'var(--text)', minWidth: 0 }}>{children}</span>
  </div>
);

/** `tip.rows` = [[ป้าย, ค่า]] แถวเพิ่มของโมดูล (NPI: พาร์ท · ผู้ทำ · Die set) — 08/12 ของกลางแผนงาน
 *  `row.actual_start` (NPI) = ช่วงทำจริง "เริ่ม – เสร็จ/กำลังทำ" · กิจกรรมไม่มีคอลัมน์นี้ ⇒ บรรทัดเดิม "เสร็จจริง"
 * @param {{ tip: { x: number, y: number, row: any, owner: string, no: string, tone: string, status: string, color: string, rows?: [string, any][] } | null }} p */
export default function PlanTip({ tip }) {
  if (!tip) return null;
  const { row, tone } = tip;
  const p = Math.max(0, Math.min(100, Number(row.progress) || 0));
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1600;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const left = tip.x + 16 + W > vw - 8 ? tip.x - W - 16 : tip.x + 16;
  const top = Math.min(tip.y + 16, vh - 230);
  return (
    <div role="tooltip" style={{ position: 'fixed', left: Math.max(8, left), top: Math.max(8, top), width: W, zIndex: 1000, pointerEvents: 'none',
      background: 'var(--card)', border: '1px solid var(--border)', borderTop: `4px solid ${toneVar(tone)}`, borderRadius: 'var(--r-md)',
      boxShadow: 'var(--shadow-lg, var(--shadow-sm))', padding: '10px 12px', display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
        <span style={{ fontSize: 11, fontWeight: 700, padding: '1px 7px', borderRadius: 999, background: 'var(--bg3)', color: 'var(--text2)', flexShrink: 0, marginTop: 1 }}>{tip.no}</span>
        <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', lineHeight: '19px', wordBreak: 'break-word' }}>{row.title}</div>
      </div>
      {tip.status && (
        <span style={{ alignSelf: 'flex-start', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 700, padding: '2px 10px', borderRadius: 999,
          color: toneVar(tone), background: 'var(--bg3)', border: `1px solid ${toneVar(tone)}` }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: toneVar(tone) }} />{tr(tip.status)}
        </span>
      )}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 2, paddingTop: 4, borderTop: '1px dashed var(--border)' }}>
        <Row k={tr("ผู้รับผิดชอบ")}>{tip.owner || '-'}</Row>
        {row.start_date && row.end_date && (
          <Row k={tr("แผน")}>{fmtDate(row.start_date)} – {fmtDate(row.end_date)} <span style={{ color: 'var(--muted)' }}>({daysOf(row.start_date, row.end_date)} {tr('วัน')})</span></Row>
        )}
        {row.actual_start && <Row k={tr("ทำจริง")}>{fmtDate(row.actual_start)} – {row.done_on ? fmtDate(row.done_on) : tr('กำลังทำ')}</Row>}
        {!row.actual_start && row.done_on && <Row k={tr("เสร็จจริง")}>{fmtDate(row.done_on)}</Row>}
        {(tip.rows || []).map(([k, v]) => <Row key={k} k={k}>{v}</Row>)}
        {row.note && <Row k={tr("หมายเหตุ")}><span style={{ whiteSpace: 'pre-wrap' }}>{row.note}</span></Row>}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <div style={{ flex: 1, height: 8, borderRadius: 999, background: 'var(--bg3)', overflow: 'hidden' }}>
          <div style={{ width: `${p}%`, height: '100%', borderRadius: 999, background: toneVar(tip.color) }} />
        </div>
        <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', minWidth: 42, textAlign: 'right' }}>{p}%</span>
      </div>
    </div>
  );
}
