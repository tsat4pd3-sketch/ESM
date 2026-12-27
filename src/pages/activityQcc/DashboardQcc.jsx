/* ══ 👥 QCC → Dashboard › ภาพรวม (06/12 · loop smf01) ══
   การ์ด 4 ใบ (กลุ่ม · อนุมัติ · เงินลงทุน · ผลตอบแทน/เดือน) → กราฟความคืบหน้ารายกลุ่ม (StdBarChart · 11 ขั้น FM-QMR-022)
   → กราฟจำนวนกลุ่มรายส่วนงาน → ตารางกลุ่ม (กราฟอยู่เหนือตาราง · UI 06/12)
   · ตัวเลขทุกตัวมาจากคอลัมน์สรุปที่ตรึงตอนบันทึก (cost_total / return_month / progress_pct = สูตร qcc.js) */
import { useMemo } from 'react';
import StdBarChart from '../../components/StdBarChart';
import { tr } from '../../utils/i18n';
import { yearDisplay } from '../../utils/dateFormat';
import { STATUS, STEPS, unitLabel } from './qcc.js';
import ActFilterBar from '../../components/ActFilterBar';
import SortTable from '../../components/SortTable';

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 };
const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '7px 8px', textAlign: 'center', whiteSpace: 'nowrap' };
const td = { padding: '5px 8px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)', textAlign: 'center', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };
const tdl = { ...td, textAlign: 'left', whiteSpace: 'normal' };
const baht = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 });

function Tile({ title, value, sub, color }) {
  return (
    <div style={{ ...card, borderLeft: `5px solid ${color || 'var(--border2)'}`, gap: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sub}</div>
    </div>
  );
}

export default function DashboardQcc({ sec, year, yearPick, data, q }) {
  const rows = useMemo(() => {
    const n = (q || '').trim().toLowerCase();
    return (data?.rows || []).filter(r => !n || `${r.group_name} ${r.topic} ${r.leader_name} ${unitLabel(r)}`.toLowerCase().includes(n));
  }, [data, q]);
  const bySection = useMemo(() => {
    const m = new Map();
    for (const r of rows) m.set(r.section, (m.get(r.section) || 0) + 1);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], 'th')).map(([name, value]) => ({ name, value }));
  }, [rows]);
  if (sec !== 'summary') return null;
  if (!data) return <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>;
  if (data.err) return <div style={{ ...card, fontSize: 13, color: 'var(--red)' }}>{data.err}</div>;

  const live = rows.filter(r => r.status !== 'draft');
  const approved = rows.filter(r => r.status === 'approved');
  const cost = live.reduce((s, r) => s + Number(r.cost_total || 0), 0);
  const ret = live.reduce((s, r) => s + Number(r.return_month || 0), 0);
  const progress = [...rows].sort((a, b) => (b.progress_pct || 0) - (a.progress_pct || 0))
    .map(r => ({ name: r.group_name, value: r.progress_pct || 0, inner: `${Math.round(((r.progress_pct || 0) * STEPS.length) / 100)}/${STEPS.length}` }));

  return (
    <>
      <ActFilterBar>{yearPick}</ActFilterBar>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <Tile title={`${tr('กลุ่ม QCC')} ${yearDisplay(year)}`} value={rows.length} sub={`${tr('ร่าง')} ${rows.filter(r => r.status === 'draft').length} · ${tr('รอพิจารณา')} ${rows.filter(r => r.status === 'submitted').length}`} color="var(--blue)" />
        <Tile title={tr('อนุมัติแล้ว')} value={approved.length} sub={`${tr('ไม่ผ่าน (รอแก้)')} ${rows.filter(r => r.status === 'rejected').length}`} color="var(--green)" />
        <Tile title={tr('เงินลงทุนรวม (บาท)')} value={baht(cost)} sub={tr('FM-QMR-030 · เฉพาะโครงการที่ส่งแล้ว')} color="var(--amber)" />
        <Tile title={tr('ผลตอบแทนรวม (บาท/เดือน)')} value={baht(ret)} sub={ret > 0 ? `${tr('คืนทุนเฉลี่ย')} ${(cost / ret).toFixed(1)} ${tr('เดือน')}` : tr('ยังไม่มีผลตอบแทนที่คิดเป็นเงิน')} color="var(--green)" />
      </div>
      {!rows.length ? <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีโครงการ QCC ในปีนี้ — สร้างที่ Edit Data › โครงการ QCC')}</div> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
            <StdBarChart title={tr('ความคืบหน้ารายกลุ่ม (ขั้น PDCA ที่ทำจริง จาก 11 ขั้น FM-QMR-022)')} data={progress} color="var(--green)" seriesLabel={tr('ความคืบหน้า')} unit="%" digits={0} yMax={100} />
            <StdBarChart title={tr('จำนวนกลุ่ม QCC รายส่วนงาน')} data={bySection} color="var(--blue)" seriesLabel={tr('กลุ่ม')} digits={0} />
          </div>
          <div style={{ ...card, padding: 0, overflow: 'auto', maxHeight: '60vh' }}>
            <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['ชื่อกลุ่ม', 'เรื่อง', 'ส่วนงาน › แผนก', 'หัวหน้ากลุ่ม', 'สมาชิก', 'คืบหน้า', 'ลงทุน (บาท)', 'ผลตอบแทน/เดือน', 'สถานะ'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id}>
                    <td style={tdl}>{r.group_name}{r.reg_no ? <div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.reg_no}</div> : null}</td>
                    <td style={tdl}>{r.topic}</td>
                    <td style={tdl}>{unitLabel(r)}</td>
                    <td style={tdl}>{r.leader_name}</td>
                    <td style={td}>{1 + (r.members || []).length}</td>
                    <td style={td}>{r.progress_pct || 0}%</td>
                    <td style={{ ...td, textAlign: 'right' }}>{baht(r.cost_total)}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{baht(r.return_month)}</td>
                    <td style={{ ...td, color: STATUS[r.status]?.color, fontWeight: 700 }}>{tr(STATUS[r.status]?.label || r.status)}</td>
                  </tr>
                ))}
              </tbody>
            </SortTable>
          </div>
        </>
      )}
    </>
  );
}
