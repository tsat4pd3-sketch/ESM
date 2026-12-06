/* ══ 💰 100P & CR → Dashboard (06/12 · loop smf01 · คำสั่ง user "Dashboard ก็ สรุปผล 100P&CR") ══
   · summary  = แบบชีท "100P&CR" ของไฟล์เดิม: ยอดขาย · เป้า % · 100P · % · สถานะ / CR PUR · CR ภายใน · SUM CR · % · สถานะ
               + การ์ดผลทั้งปี + กราฟรายเดือนเทียบเป้า (แกนเดียว บาท)
   · projects = รวมตามหมวด (100P) · โปรเจคยอดลดสูงสุด · CR ภายใน เป้า vs จริง
   · ผ่าน/ไม่ผ่าน ตัดสินด้วย scoreDef() (io.js judge) · เดือนไม่มียอดขาย = "ยังไม่กรอกยอดขาย" (ห้ามโชว์ 0%) */
import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisTick, fmtAxis, tooltipProps } from '../../utils/chartAxis';
import { chartAnim } from '../../utils/motion';
import { tr } from '../../utils/i18n';
import { monthsShort, yearDisplay } from '../../utils/dateFormat';
import { GROUPS_100P, projectTotals, summarize, targetDef } from './p100.js';
import { baht } from './sections.js';
import { judge } from './io.js';

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 };
const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '7px 9px', textAlign: 'right', whiteSpace: 'nowrap' };
const td = { padding: '6px 9px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)', textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const TONE = { good: 'var(--green)', warn: 'var(--amber)', bad: 'var(--red)', unknown: 'var(--muted)' };
const DIM = { good: 'var(--green-dim)', warn: 'var(--amber-dim)', bad: 'var(--red-dim)', unknown: 'var(--bg3)' };
const FACE = { good: '☺', warn: '😐', bad: '☹', unknown: '' };
const pctTxt = (v) => (v == null ? '-' : `${v.toFixed(2)}%`);
const mb = (v) => (v == null ? '-' : `${(v / 1e6).toLocaleString('en-US', { maximumFractionDigits: 2 })} MB`);

function Chip({ st }) {
  if (st === 'unknown') return <span style={{ color: 'var(--muted)' }}>-</span>;
  return <span style={{ display: 'inline-block', minWidth: 26, textAlign: 'center', borderRadius: 999, padding: '1px 6px', fontWeight: 700, color: TONE[st], background: DIM[st] }}>{FACE[st]}</span>;
}

function Tile({ title, value, sub, st }) {
  return (
    <div style={{ ...card, borderLeft: `5px solid ${TONE[st]}`, gap: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sub}</div>
    </div>
  );
}

function MonthChart({ title, rows, k, pct }) {
  const mS = monthsShort();
  const d = rows.map((r, i) => ({ name: mS[i], actual: r[k], target: r.sales == null || pct == null ? null : (r.sales * pct) / 100 }));
  return (
    <div style={card}>
      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{title}</div>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('แท่งละ 1 เดือน · บาท')} · <span style={{ color: 'var(--accent)' }}>■</span> {tr('จริง')} · <span style={{ color: 'var(--muted)' }}>■</span> {tr('เป้า')} {pctTxt(pct)} {tr('ของยอดขาย')}</div>
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={d} margin={{ top: 6, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
          <XAxis dataKey="name" tick={axisTick()} axisLine={{ stroke: 'var(--border)' }} tickLine={false} />
          <YAxis width="auto" tick={axisTick()} tickFormatter={fmtAxis} axisLine={false} tickLine={false} />
          <Tooltip {...tooltipProps()} formatter={(v, n) => [baht(v), n === 'actual' ? tr('จริง') : tr('เป้า')]} />
          <Bar dataKey="target" name="target" fill="var(--muted)" fillOpacity={0.35} {...chartAnim()} />
          <Bar dataKey="actual" name="actual" fill="var(--accent)" {...chartAnim()} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** @param {{ sec: string, year: number, yearPick: any, data: any, q: string }} p */
export default function Dashboard100p({ sec, year, yearPick, data, q }) {
  const mS = monthsShort();
  const sum = useMemo(() => (data ? summarize(data) : null), [data]);
  const j100 = useMemo(() => judge(data?.settings || {}, '100P'), [data]);
  const jCr = useMemo(() => judge(data?.settings || {}, 'CR'), [data]);
  const totals = useMemo(() => projectTotals(data?.savings || []), [data]);

  if (!data) return <div style={card}>{yearPick}<div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div></div>;
  const t100 = targetDef(data.settings, '100P').target_value, tCr = targetDef(data.settings, 'CR').target_value;
  const head = (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      {yearPick}
      <span style={{ fontSize: 12, color: 'var(--text2)' }}>
        FY{year} · {tr('มียอดขาย')} {sum.total.monthsWithSales}/12 {tr('เดือน')} · {tr('เป้า 100P')} {pctTxt(t100)} · {tr('เป้า CR')} {pctTxt(tCr)} {tr('ของยอดขาย')}
      </span>
    </div>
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
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={{ ...th, textAlign: 'left' }}>{tr('หมวด')}</th><th style={th}>{tr('โปรเจค')}</th><th style={th}>{tr('ยอดลด (บาท)')}</th><th style={th}>{tr('สัดส่วน')}</th></tr></thead>
              <tbody>
                {grp.map(g => (
                  <tr key={g.value}><td style={tdl}>{g.value ? `${g.value}. ` : ''}{g.label}</td><td style={td}>{g.n}</td><td style={td}>{baht(g.t)}</td><td style={td}>{g100 ? pctTxt((g.t / g100) * 100) : '-'}</td></tr>
                ))}
                <tr><td style={{ ...tdl, fontWeight: 700 }}>TOTAL</td><td style={{ ...td, fontWeight: 700 }}>{p100.length}</td><td style={{ ...td, fontWeight: 700 }}>{baht(g100)}</td><td style={td} /></tr>
              </tbody>
            </table>
            {!grp.length && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีโปรเจค TSAT-P4 ปีนี้')}</div>}
          </div>
          <div style={card}>
            <div style={{ fontSize: 14, fontWeight: 700 }}>{tr('CR ภายใน')} · {tr('เป้า vs จริง')}</div>
            <div style={{ overflow: 'auto', maxHeight: 360 }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr><th style={{ ...th, textAlign: 'left' }}>Item</th><th style={{ ...th, textAlign: 'left' }}>Project</th><th style={th}>Target</th><th style={th}>Actual</th><th style={th}>Status</th></tr></thead>
                <tbody>
                  {cr.map(p => (
                    <tr key={p.id}><td style={tdl}>{p.item_no || '-'}</td><td style={{ ...tdl, whiteSpace: 'normal', minWidth: 180 }}>{p.name}</td>
                      <td style={td}>{baht(p.target)}</td><td style={td}>{baht(p.t)}</td><td style={td}>{p.progress == null ? '-' : pctTxt(p.progress * 100)}</td></tr>
                  ))}
                  {cr.length > 0 && (
                    <tr><td style={{ ...tdl, fontWeight: 700 }} colSpan={2}>TOTAL</td><td style={{ ...td, fontWeight: 700 }}>{baht(cr.reduce((a, p) => a + (Number(p.target) || 0), 0))}</td>
                      <td style={{ ...td, fontWeight: 700 }}>{baht(cr.reduce((a, p) => a + p.t, 0))}</td><td style={td} /></tr>
                  )}
                </tbody>
              </table>
              {!cr.length && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีโปรเจค CR ภายในปีนี้')}</div>}
            </div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('Actual = ยอดลดรวมทุกเดือนที่บันทึก (รวมเดือนที่ลงล่วงหน้า)')}</div>
          </div>
        </div>
        <div style={card}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>TSAT-P4 · {tr('โปรเจคยอดลดสูงสุด')} 15 {tr('อันดับ')}</div>
          <div style={{ overflow: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={{ ...th, textAlign: 'left' }}>Item</th><th style={{ ...th, textAlign: 'left' }}>Project</th><th style={{ ...th, textAlign: 'left' }}>Material</th><th style={{ ...th, textAlign: 'left' }}>Responsibility</th><th style={th}>{tr('ยอดลดปีนี้ (บาท)')}</th></tr></thead>
              <tbody>
                {top.map(p => (
                  <tr key={p.id}><td style={tdl}>{p.item_no || '-'}</td><td style={{ ...tdl, whiteSpace: 'normal' }}>{p.name}{p.material_name ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>{p.material_name}</div> : null}</td>
                    <td style={{ ...tdl, fontFamily: 'monospace' }}>{p.material || '-'}</td><td style={tdl}>{p.owner || '-'}</td><td style={{ ...td, fontWeight: 700 }}>{baht(p.t)}</td></tr>
                ))}
              </tbody>
            </table>
            {!top.length && <div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีโปรเจค TSAT-P4 ปีนี้')}</div>}
          </div>
        </div>
      </>
    );
  }

  /* ── summary ── */
  const { rows, total, ahead } = sum;
  const st100 = rows.map(r => j100(r.pct100)), stCr = rows.map(r => jCr(r.pctCr));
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
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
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
        <Tile title={`100P (TSAT-P4) ${yearDisplay(year)}`} value={mb(total.p100)} st={j100(total.pct100)}
          sub={<>{pctTxt(total.pct100)} {tr('ของยอดขาย')} · {tr('เป้า')} {pctTxt(t100)} = {mb(total.sales == null || t100 == null ? null : (total.sales * t100) / 100)}</>} />
        <Tile title={`SUM CR ${yearDisplay(year)}`} value={mb(total.crSum)} st={jCr(total.pctCr)}
          sub={<>{pctTxt(total.pctCr)} {tr('ของยอดขาย')} · {tr('เป้า')} {pctTxt(tCr)} = {mb(total.sales == null || tCr == null ? null : (total.sales * tCr) / 100)}</>} />
        <Tile title={tr('CR ภายใน')} value={mb(total.crIn)} st="unknown" sub={<>CR PUR {mb(total.crPur)}</>} />
        <Tile title="Sales from Product" value={mb(total.sales)} st="unknown" sub={<>{total.monthsWithSales} {tr('เดือนที่มียอดขาย')}</>} />
      </div>
      {total.monthsWithSales === 0 && (
        <div style={{ ...card, color: 'var(--amber)', fontSize: 13 }}>{tr('ยังไม่มียอดขายของปีนี้ — % และสถานะคิดไม่ได้ · กรอกที่ Edit Data → ยอดขาย + CR PUR หรือ Import ไฟล์สรุป')}</div>
      )}
      {tbl('100P', <>
        {line('Sales from Product', rows.map(r => (r.sales == null ? <span style={{ color: 'var(--muted)' }}>{tr('ยังไม่กรอก')}</span> : baht(r.sales))), baht(total.sales))}
        {line(`Target ${pctTxt(t100)} for Sales`, rows.map(r => noSales(r, baht(t100 == null ? null : (r.sales * t100) / 100))), baht(total.sales == null || t100 == null ? null : (total.sales * t100) / 100))}
        {line('100P', rows.map(r => baht(r.p100)), baht(total.p100), { bold: true })}
        {line('%', rows.map(r => noSales(r, pctTxt(r.pct100))), pctTxt(total.pct100))}
        {line('Status', st100.map((s, i) => <Chip key={i} st={s} />), <Chip st={j100(total.pct100)} />)}
      </>)}
      {tbl('Cost Reduction', <>
        {line('Sales from Product', rows.map(r => (r.sales == null ? <span style={{ color: 'var(--muted)' }}>{tr('ยังไม่กรอก')}</span> : baht(r.sales))), baht(total.sales))}
        {line(`Target ${pctTxt(tCr)} for Sales`, rows.map(r => noSales(r, baht(tCr == null ? null : (r.sales * tCr) / 100))), baht(total.sales == null || tCr == null ? null : (total.sales * tCr) / 100))}
        {line('CR PUR', rows.map(r => baht(r.crPur)), baht(total.crPur))}
        {line(tr('CR ภายใน'), rows.map(r => baht(r.crIn)), baht(total.crIn))}
        {line('SUM CR', rows.map(r => baht(r.crSum)), baht(total.crSum), { bold: true })}
        {line('%', rows.map(r => noSales(r, pctTxt(r.pctCr))), pctTxt(total.pctCr))}
        {line('Status', stCr.map((s, i) => <Chip key={i} st={s} />), <Chip st={jCr(total.pctCr)} />)}
      </>)}
      {ahead.months.length > 0 && (
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>
          ※ {tr('ยอดที่ลงล่วงหน้าในเดือนที่ยังไม่มียอดขาย')} ({ahead.months.map(m => mS[m - 1]).join(' · ')}):
          {ahead.p100 != null ? ` 100P ${baht(ahead.p100)}` : ''}{ahead.crIn != null ? ` · ${tr('CR ภายใน')} ${baht(ahead.crIn)}` : ''}{ahead.crPur != null ? ` · CR PUR ${baht(ahead.crPur)}` : ''}
          {' '}— {tr('ยังไม่นับใน Total / % จนกว่าจะกรอกยอดขายเดือนนั้น')}
        </div>
      )}
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('% = ยอดลด ÷ ยอดขาย × 100 · Total % = ยอดลดรวม ÷ ยอดขายรวม (ไม่เฉลี่ย % รายเดือน) · ☺ ถึงเป้า · ☹ ไม่ถึงเป้า (สัญลักษณ์ J / L ในไฟล์เดิม) · 100P / CR ภายใน = รวมจากรายโปรเจค')}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <MonthChart title={`100P ${tr('รายเดือน เทียบเป้า')}`} rows={rows} k="p100" pct={t100} />
        <MonthChart title={`SUM CR ${tr('รายเดือน เทียบเป้า')}`} rows={rows} k="crSum" pct={tCr} />
      </div>
    </>
  );
}
