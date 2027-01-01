/* ══ 💰 100P & CR → Dashboard (06/12 · loop smf01 · คำสั่ง user "Dashboard ก็ สรุปผล 100P&CR") ══
   · summary  = แบบชีท "100P&CR" ของไฟล์เดิม: ยอดขาย · 100P · % / CR PUR · CR ภายใน · SUM CR · % / 100P + CR · เป้า · % · สถานะ
   · 🔗 08/12 (user "ปกติ เป้าหมาย จะเป็น 100P+CR ระดับโรงงาน"): ตัดสินที่ยอดรวม 100P + CR เท่านั้น ด้วยนิยาม KPI ทั้งโรงงาน (data.kpiDef)
     · 100P / SUM CR แยก = โชว์ยอดและ % ไม่ตัดสิน (ไม่มีเป้าแยก) · ยอดขาย = KPI ตัวเลขฐาน
               + การ์ดผลทั้งปี + กราฟรายเดือนเทียบเป้า (แกนเดียว บาท)
   · projects = รวมตามหมวด (100P) · โปรเจคยอดลดสูงสุด · CR ภายใน เป้า vs จริง
   · ผ่าน/ไม่ผ่าน ตัดสินด้วย scoreDef() (io.js judge) · เดือนไม่มียอดขาย = "ยังไม่กรอกยอดขาย" (ห้ามโชว์ 0%) */
import { useMemo } from 'react';
import EqualCols, { eqTable } from '../../components/EqualCols';
import StdBarChart from '../../components/StdBarChart';
import PassFace from '../../components/PassFace';
import ProgressBar from '../../components/ProgressBar';
import { tr } from '../../utils/i18n';
import { monthsShort, yearDisplay } from '../../utils/dateFormat';
import { GROUPS_100P, projectTotals, summarize } from './p100.js';
import { baht } from './sections.js';
import { judge } from './io.js';
import ActFilterBar from '../../components/ActFilterBar';
import SortTable from '../../components/SortTable';

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 };
const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '7px 9px', textAlign: 'right', whiteSpace: 'nowrap' };
const td = { padding: '6px 9px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const TONE = { good: 'var(--green)', warn: 'var(--amber)', bad: 'var(--red)', unknown: 'var(--muted)', none: 'var(--border2)' };
const pctTxt = (v) => (v == null ? '-' : `${v.toFixed(2)}%`);
const mb = (v) => (v == null ? '-' : `${(v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })} MB`);

/* 08/12 ตัวอย่างของกลาง: ช่องสถานะรายเดือน = <PassFace compact> (เดิม ☺ 😐 ☹ ตัวอักษรปนอีโมจิ ขนาดไม่เท่ากัน) */
const Chip = ({ st }) => <PassFace level={st} compact />;

function Tile({ title, value, sub, st }) {
  return (
    <div style={{ ...card, borderLeft: `5px solid ${TONE[st]}`, gap: 4 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{title}</div>
        {st !== 'unknown' && st !== 'none' && <PassFace level={st} />}
      </div>
      <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sub}</div>
    </div>
  );
}

/* 📊 กราฟแท่งมาตรฐาน (UI §6.9.0 · 06/12 user "กราฟแท่งเคยบอกไว้แล้ว เรื่อง Std") — แท่ง = % ของยอดขายรายเดือน
   · เส้นเป้า = ประแดง "Target x.xx%" · ตัวเลขกลางแท่ง = ยอดลด (MB) · เดือนไม่มียอดขาย = null ไม่วาดแท่ง */
function MonthChart({ title, rows, k, pctKey, pct, color }) {
  const mS = monthsShort();
  const d = rows.map((r, i) => ({ name: mS[i], value: r.sales > 0 ? r[pctKey] : null, inner: r.sales > 0 && r[k] ? mb(r[k]) : undefined }));
  return (
    <StdBarChart title={title} data={d} color={color} seriesLabel={tr('% ของยอดขาย')} unit="%" digits={2}
      yTitle={tr('% ของยอดขาย (แท่งละ 1 เดือน)')} tooltipName={tr('จริง')}
      targets={pct == null ? [] : [{ value: pct, label: `Target ${pctTxt(pct)}`, legend: `${tr('เป้า')} ${pctTxt(pct)}` }]} />
  );
}

/** @param {{ sec: string, year: number, yearPick: any, data: any, q: string }} p */
export default function Dashboard100p({ sec, year, yearPick, data, q }) {
  const mS = monthsShort();
  const sum = useMemo(() => (data ? summarize(data) : null), [data]);
  const j = useMemo(() => judge(data?.kpiDef), [data]);
  const totals = useMemo(() => projectTotals(data?.savings || []), [data]);

  if (!data) return <div style={card}>{yearPick}<div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div></div>;
  const def = data.kpiDef;
  const t = def?.target_value == null || def.target_value === '' ? null : Number(def.target_value);
  const head = (
    <ActFilterBar>
      {yearPick}
      <span style={{ fontSize: 12, color: 'var(--text2)' }}>
        FY{year} · {tr('มียอดขาย')} {sum.total.monthsWithSales}/12 {tr('เดือน')} · {t == null
          ? <span style={{ color: 'var(--amber)' }}>{tr('ยังไม่ตั้งเป้า 100P + CR ใน KPI ทั้งโรงงาน (สูตร 100P %) — สถานะเป็นเทาจนกว่าจะตั้ง')}</span>
          : <>{tr('เป้า 100P + CR')} {pctTxt(t)} {tr('ของยอดขาย')} ({tr('KPI ทั้งโรงงาน')})</>}
        {def?.score_by_plan && <span style={{ color: 'var(--amber)' }}> · {tr('KPI นี้ตัดสินแบบสะสมตามแผน — ดูผ่าน/ไม่ผ่านที่ KPI')}</span>}
      </span>
    </ActFilterBar>
  );
  const err = data.err ? <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div> : null;

  if (sec === 'projects') {
    const n = q.trim().toLowerCase();
    const hit = (p) => !n || `${p.item_no || ''} ${p.name} ${p.material || ''} ${p.owner || ''} ${p.department || ''}`.toLowerCase().includes(n);
    const p100 = data.projects.filter(p => p.kind === '100P');
    const grp = [...GROUPS_100P, { value: '', label: tr('ไม่ระบุหมวด') }].map(g => {
      const ps = p100.filter(p => (p.grp_no || '') === g.value);
      return { ...g, n: ps.length, t: ps.reduce((a, p) => a + (totals.get(p.id) || 0), 0) };
    }).filter(g => g.n);
    const g100 = grp.reduce((a, g) => a + g.t, 0);
    const top = p100.filter(hit).map(p => ({ ...p, t: totals.get(p.id) || 0 })).sort((a, b) => b.t - a.t).slice(0, 15);
    const cr = data.projects.filter(p => p.kind === 'CR').filter(hit).map(p => ({ ...p, t: totals.get(p.id) || 0 }));
    const tdl = { ...td, textAlign: 'left' };
    return (
      <>
        {head}{err}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>TSAT-P4 · {tr('รวมตามหมวด')}</div>
            <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={{ ...th, textAlign: 'left' }}>{tr('หมวด')}</th><th style={th}>{tr('โปรเจค')}</th><th style={th}>{tr('ยอดลด (บาท)')}</th><th style={th}>{tr('สัดส่วน')}</th></tr></thead>
              <tbody>
                {grp.map(g => (
                  <tr key={g.value}><td style={tdl}>{g.value ? `${g.value}. ` : ''}{g.label}</td><td style={td}>{g.n}</td><td style={td}>{baht(g.t)}</td><td style={td}>{g100 ? pctTxt((g.t / g100) * 100) : '-'}</td></tr>
                ))}
                <tr><td style={{ ...tdl, fontWeight: 700 }}>TOTAL</td><td style={{ ...td, fontWeight: 700 }}>{p100.length}</td><td style={{ ...td, fontWeight: 700 }}>{baht(g100)}</td><td style={td} /></tr>
              </tbody>
            </SortTable>
            {!grp.length && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีโปรเจค TSAT-P4 ปีนี้')}</div>}
          </div>
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{tr('CR ภายใน')} · {tr('เป้า vs จริง')}</div>
            <div style={{ overflow: 'auto', maxHeight: 360 }}>
              <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={{ ...th, textAlign: 'left' }}>Item</th><th style={{ ...th, textAlign: 'left' }}>Project</th><th style={th}>Target</th><th style={th}>Actual</th><th style={{ ...th, minWidth: 150 }}>Status</th></tr></thead>
                <tbody>
                  {cr.map(p => (
                    <tr key={p.id}><td style={tdl}>{p.item_no || '-'}</td><td style={{ ...tdl, }}>{p.name}</td>
                      <td style={td}>{baht(p.target)}</td><td style={td}>{baht(p.t)}</td><td style={td}><ProgressBar value={p.progress == null ? null : p.progress * 100} target={100} label={p.progress == null ? undefined : pctTxt(p.progress * 100)} /></td></tr>
                  ))}
                  {cr.length > 0 && (
                    <tr><td style={{ ...tdl, fontWeight: 700 }} colSpan={2}>TOTAL</td><td style={{ ...td, fontWeight: 700 }}>{baht(cr.reduce((a, p) => a + (Number(p.target) || 0), 0))}</td>
                      <td style={{ ...td, fontWeight: 700 }}>{baht(cr.reduce((a, p) => a + p.t, 0))}</td><td style={td} /></tr>
                  )}
                </tbody>
              </SortTable>
              {!cr.length && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีโปรเจค CR ภายในปีนี้')}</div>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('Actual = ยอดลดรวมทุกเดือนที่บันทึก (รวมเดือนที่ลงล่วงหน้า)')}</div>
          </div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>TSAT-P4 · {tr('โปรเจคยอดลดสูงสุด')} 15 {tr('อันดับ')}</div>
          <div style={{ overflow: 'auto' }}>
            <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={{ ...th, textAlign: 'left' }}>Item</th><th style={{ ...th, textAlign: 'left' }}>Project</th><th style={{ ...th, textAlign: 'left' }}>Material</th><th style={{ ...th, textAlign: 'left' }}>Responsibility</th><th style={th}>{tr('ยอดลดปีนี้ (บาท)')}</th></tr></thead>
              <tbody>
                {top.map(p => (
                  <tr key={p.id}><td style={tdl}>{p.item_no || '-'}</td><td style={tdl}>{p.name}{p.material_name ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.material_name}</div> : null}</td>
                    <td style={{ ...tdl}}>{p.material || '-'}</td><td style={tdl}>{p.owner || '-'}</td><td style={{ ...td, fontWeight: 700 }}>{baht(p.t)}</td></tr>
                ))}
              </tbody>
            </SortTable>
            {!top.length && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีโปรเจค TSAT-P4 ปีนี้')}</div>}
          </div>
        </div>
      </>
    );
  }

  /* ── summary ── */
  const { rows, total, ahead } = sum;
  const stAll = rows.map(r => j(r.pctAll));
  const tgt = (v) => (v == null || t == null ? null : (v * t) / 100);
  const line = (label, vals, tot, opt = {}) => (
    <tr>
      <td style={{ ...td, textAlign: 'left', fontWeight: opt.bold ? 700 : 500, position: 'sticky', left: 0, background: 'var(--card)' }}>{label}</td>
      {vals.map((v, i) => <td key={i} style={{ ...td, fontWeight: opt.bold ? 700 : 400 }}>{v}</td>)}
      <td style={{ ...td, fontWeight: 700 }}>{tot}</td>
    </tr>
  );
  const noSales = (r, v) => (r.sales == null ? <span style={{ color: 'var(--muted)' }}>·</span> : v);
  const tbl = (title, body) => (
    <div style={card}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>{title}</div>
      <div style={{ overflow: 'auto' }}>
        <table style={eqTable(1400)}>
          <EqualCols w={[14, ...mS.map(() => 6.5), 8]} />
          <thead><tr><th style={{ ...th, textAlign: 'left', position: 'sticky', left: 0, zIndex: 2 }}>Item</th>{mS.map(m => <th key={m} style={th}>{m}</th>)}<th style={th}>Total</th></tr></thead>
          <tbody>{body}</tbody>
        </table>
      </div>
    </div>
  );
  return (
    <>
      {head}{err}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <Tile title={`100P + CR ${yearDisplay(year)}`} value={mb(total.all)} st={j(total.pctAll)}
          sub={<>{pctTxt(total.pctAll)} {tr('ของยอดขาย')} · {tr('เป้า')} {t == null ? tr('ยังไม่ตั้ง') : <>{pctTxt(t)} = {mb(tgt(total.sales))}</>}</>} />
        <Tile title={`100P (TSAT-P4) ${yearDisplay(year)}`} value={mb(total.p100)} st="none" sub={<>{pctTxt(total.pct100)} {tr('ของยอดขาย')}</>} />
        <Tile title={`SUM CR ${yearDisplay(year)}`} value={mb(total.crSum)} st="none" sub={<>{pctTxt(total.pctCr)} · {tr('CR ภายใน')} {mb(total.crIn)} · CR PUR {mb(total.crPur)}</>} />
        <Tile title="Sales from Product" value={mb(total.sales)} st="none" sub={<>{total.monthsWithSales} {tr('เดือนที่มียอดขาย')} · {tr('จาก KPI ตัวเลขฐาน')}</>} />
      </div>
      {total.monthsWithSales === 0 && (
        <div style={{ ...card, color: 'var(--amber)', fontSize: 13 }}>{tr('ยังไม่มียอดขายของปีนี้ — % และสถานะคิดไม่ได้ · ยอดขายกรอกที่ KPI → ตัวเลขฐาน (ทั้งโรงงาน) ที่เดียว')}</div>
      )}
      {/* 06/12 user "กราฟอยู่ด้านบน" — กราฟก่อนตาราง */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <MonthChart title={`100P + CR ${tr('รายเดือน เทียบเป้า')}`} rows={rows} k="all" pctKey="pctAll" pct={t} color="var(--accent)" />
        <MonthChart title={`100P ${tr('รายเดือน')}`} rows={rows} k="p100" pctKey="pct100" pct={null} color="var(--blue)" />
        <MonthChart title={`SUM CR ${tr('รายเดือน')}`} rows={rows} k="crSum" pctKey="pctCr" pct={null} color="var(--blue)" />
      </div>
      {tbl(`100P + CR (${tr('เป้า KPI ทั้งโรงงาน')})`, <>
        {line('Sales from Product', rows.map(r => (r.sales == null ? <span style={{ color: 'var(--muted)' }}>{tr('ยังไม่กรอก')}</span> : baht(r.sales))), baht(total.sales))}
        {line(t == null ? tr('Target (ยังไม่ตั้งใน KPI)') : `Target ${pctTxt(t)} for Sales`, rows.map(r => noSales(r, baht(tgt(r.sales)))), baht(tgt(total.sales)))}
        {line('100P + CR', rows.map(r => baht(r.all)), baht(total.all), { bold: true })}
        {line('%', rows.map(r => noSales(r, pctTxt(r.pctAll))), pctTxt(total.pctAll))}
        {line('Status', stAll.map((st, i) => <Chip key={i} st={st} />), <Chip st={j(total.pctAll)} />)}
      </>)}
      {tbl('100P', <>
        {line('100P', rows.map(r => baht(r.p100)), baht(total.p100), { bold: true })}
        {line('%', rows.map(r => noSales(r, pctTxt(r.pct100))), pctTxt(total.pct100))}
      </>)}
      {tbl('Cost Reduction', <>
        {line('CR PUR', rows.map(r => baht(r.crPur)), baht(total.crPur))}
        {line(tr('CR ภายใน'), rows.map(r => baht(r.crIn)), baht(total.crIn))}
        {line('SUM CR', rows.map(r => baht(r.crSum)), baht(total.crSum), { bold: true })}
        {line('%', rows.map(r => noSales(r, pctTxt(r.pctCr))), pctTxt(total.pctCr))}
      </>)}
      {ahead.months.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>
          ※ {tr('ยอดที่ลงล่วงหน้าในเดือนที่ยังไม่มียอดขาย')} ({ahead.months.map(m => mS[m - 1]).join(' · ')}):
          {ahead.p100 != null ? ` 100P ${baht(ahead.p100)}` : ''}{ahead.crIn != null ? ` · ${tr('CR ภายใน')} ${baht(ahead.crIn)}` : ''}{ahead.crPur != null ? ` · CR PUR ${baht(ahead.crPur)}` : ''}
          {' '}— {tr('ยังไม่นับใน Total / % จนกว่าจะมียอดขายเดือนนั้นใน KPI')}
        </div>
      )}
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('% = ยอดลด ÷ ยอดขาย × 100 · Total % = ยอดลดรวม ÷ ยอดขายรวม (ไม่เฉลี่ย % รายเดือน) · เป้าอยู่ที่ยอดรวม 100P + CR (KPI ทั้งโรงงาน) · หน้ายิ้ม = ตามเป้า · หน้าเฉย = ถึง Commitment แต่ไม่ถึงเป้า · หน้าบึ้ง = หลุดเป้า (สัญลักษณ์ J / K / L ในไฟล์เดิม) · 100P / CR ภายใน = รวมจากรายโปรเจค · ยอดขาย = KPI ตัวเลขฐาน')}
      </div>
    </>
  );
}
