/* ══ 📊 จุด OEE → Summary (Daily · Monthly · Summary Type) — Downtime · NG · SPH · Die change · OEE (07/12 · loop smf01) ══
   ตาม Scope of work "Smart OEE Stamping" › Screen Transition › Summary (ข้อ 1.11 · 1.12 · 1.14 – 1.18)
   · มุมมองผูก URL: `?m=dt|ng|sph|die|oee` · `?per=day|month|type` · ช่วง `?from=&to=` (Daily/Type) · `?y=` (Monthly)
   · ตัวเลขรายถัง = `lineBuckets()` (oeeLine.js · ค่า OEE ตรึงตอนปิดกะ ถ่วงน้ำหนัก) · OEE รายพาร์ท = Production-Summary ยุบตามพาร์ท
   · ไม่มีสูตรในไฟล์นี้ · ไม่มีกราฟแกน Y 2 ข้าง (NG ชิ้น กับ PPM แยกคนละกราฟ) · พาเรโตผ่าน <ParetoChart> · อื่นๆ/ไม่ระบุ ไม่เข้าพาเรโต (เขียน % ที่ชี้เป้าไม่ได้)
   · หมวด downtime 7 กลุ่มใน Scope (Machine/Robot&Tool/Vacuum/Die Repair/Quality/Support/Others) ไม่มีในทะเบียน ESM ⇒ ใช้ 6 Big Loss ของทะเบียน (ไม่เดาจับคู่) */
import { useMemo } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import Segmented from '../../components/Segmented';
import EmptyState from '../../components/EmptyState';   // 🕳️ อ่านไม่ได้ ≠ ไม่มี (UI §6.55)
import ParetoChart from '../../components/ParetoChart';
import { tr } from '../../utils/i18n';
import { fmtDate, monthsShort } from '../../utils/dateFormat';
import { getWorkDate } from '../../utils/workDate';
import { axisTick, tooltipProps } from '../../utils/chartAxis';
import { chartAnim } from '../../utils/motion';
import { classifyAbc } from '../../utils/pareto';
import { isVague } from '../../utils/unclassified';
import useProdTrend from './useProdTrend';
import useProd800 from './useProd800';
import { lineBuckets } from './oeeLine.js';
import { LOSS_TABS } from './prod800.js';
import useLineDays from './useLineDays';
import { dayKeys, keyFn, lossStack, METRICS, monthKeys, oeeByPart, PERIODS } from './prodTrend.js';
import { pctTone } from './stdOee.js';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14 };
const head = { fontSize: 14, fontWeight: 800, color: 'var(--text)', marginBottom: 8 };
const inp = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const th = { position: 'sticky', top: 0, background: 'var(--accent-dim)', color: 'var(--text)', fontSize: 11, fontWeight: 800, padding: '6px 8px', borderBottom: '1px solid var(--border2)', textAlign: 'center', whiteSpace: 'nowrap' };
const td = { fontSize: 12, padding: '5px 8px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap', textAlign: 'right' };
const tdL = { ...td, textAlign: 'left' };
const fmt = (v, d = 0) => (v == null || Number.isNaN(Number(v)) ? '–' : Number(v).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }));
const LOSS_COLOR = { breakdown: 'var(--red)', setup: 'var(--amber)', minor_stop: 'var(--blue)', reduced_speed: 'var(--purple)', defect: 'var(--accent)', startup: 'var(--green)', none: 'var(--muted)' };
const SHIFT = { day: 'กะเช้า', night: 'กะดึก' };
/** อื่นๆ/ไม่ระบุ ไว้ท้ายตาราง (ห้ามขึ้นอันดับ 1) */
const vagueLast = (list, key) => [...list].sort((a, b) => isVague(a[key]) - isVague(b[key]));
const toneVar = (t) => (t === 'muted' ? 'var(--muted)' : t === 'text' ? 'var(--text)' : `var(--${t})`);

/** ป้ายแกนของถัง — วัน = dd/mm · เดือน = ชื่อเดือนย่อ · กะ = เช้า/ดึก */
const bucketLabel = (k, per) => (per === 'month' ? monthsShort()[Number(String(k).slice(5, 7)) - 1] : per === 'shift' ? tr(SHIFT[k] || k) : `${String(k).slice(8, 10)}/${String(k).slice(5, 7)}`);

function useTrendParams() {
  const [sp, setSp] = useSearchParams();
  const today = getWorkDate();
  const m = METRICS.some(x => x.value === sp.get('m')) ? sp.get('m') : 'dt';
  const per = PERIODS.some(x => x.value === sp.get('per')) ? sp.get('per') : 'day';
  const to = sp.get('to') || today;
  const from = sp.get('from') || `${String(to).slice(0, 8)}01`;
  const y = Number(sp.get('y')) || Number(String(today).slice(0, 4));
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v === '' || v == null) n.delete(k); else n.set(k, String(v)); setSp(n, { replace: true }); };
  return { m, per, from, to, y, today, set };
}

function Notes({ d }) {
  if (!d) return <div style={panel}><EmptyState kind="loading" /></div>;
  return (
    <>
      {d.error && <div style={panel}><EmptyState kind="error" error={tr(d.error)} onRetry={d.reload} /></div>}
      {d.notes?.length > 0 && <div style={{ ...panel, color: 'var(--amber)', fontSize: 12 }}>⚠️ {d.notes.map(tr).join(' · ')}</div>}
    </>
  );
}

function Table({ cols, rows, foot }) {
  return (
    <div style={{ overflow: 'auto', maxHeight: 460, marginTop: 10 }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>{cols.map(c => <th key={c.k} style={th}>{tr(c.label)}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={r._key ?? i}>{cols.map(c => <td key={c.k} style={c.left ? tdL : td}>{c.render ? c.render(r) : fmt(r[c.k], c.d || 0)}</td>)}</tr>
          ))}
          {foot && <tr style={{ background: 'var(--bg3)', fontWeight: 800 }}>{cols.map(c => <td key={c.k} style={{ ...(c.left ? tdL : td), fontWeight: 800 }}>{c.foot ? c.foot(foot) : c.render ? '' : fmt(foot[c.k], c.d || 0)}</td>)}</tr>}
        </tbody>
      </table>
    </div>
  );
}

/* ไม่มีจริง = ของกลาง (UI §6.55) — ตัวห่อเดิมคงชื่อไว้ให้จุดเรียกไม่ต้องเปลี่ยน */
const Empty = ({ text }) => <EmptyState kind="none" noneText={text} />;
/* 🕳️ หัวข้อไหนพึ่งคิวรีชิ้นไหน — ชิ้นนั้นอ่านไม่ได้ = แถบแดง ไม่ใช่กราฟ 0 (15/12)
   oee = ค่าที่ตรึงบนกะ (โหลดกะไม่ได้ = d.error อยู่แล้ว) · sph = จังหวะจากใบผลิต ÷ เวลาเดิน (หัก downtime) */
const METRIC_SRC = { dt: ['dt'], ng: ['df'], sph: ['od', 'dt'], die: ['dt'], oee: [] };

/** พาเรโตจากรายการ { name, value } — ตัด "อื่นๆ/ไม่ระบุ" ออกแล้วเขียน % ที่ชี้เป้าไม่ได้ */
function Pareto({ items, unit }) {
  const total = items.reduce((s, r) => s + (r.value || 0), 0);
  const clear = items.filter(r => !isVague(r.name) && r.value > 0);
  const vagueV = items.filter(r => isVague(r.name)).reduce((s, r) => s + (r.value || 0), 0);
  if (!clear.length) return <Empty text="ยังไม่มีรายการที่ชี้เป้าได้ในช่วงนี้" />;
  return (
    <>
      <ParetoChart rows={classifyAbc(clear, r => r.value)} unit={unit} height={300} />
      {vagueV > 0 && <div style={{ fontSize: 12, color: 'var(--amber)' }}>⚠️ {tr('ชี้เป้าไม่ได้ (อื่นๆ/ไม่ระบุ)')} {fmt(vagueV)} {tr(unit)} = {fmt(total > 0 ? (vagueV / total) * 100 : 0, 1)}% {tr('— ไม่อยู่ในพาเรโต')}</div>}
    </>
  );
}

const pctCell = (k) => (r) => <span style={{ fontWeight: 700, color: toneVar(pctTone(r[k])) }}>{fmt(r[k], 1)}</span>;

export default function ProdTrendPanel({ site }) {
  const p = useTrendParams();
  const per = p.per;
  const rg = per === 'month' ? { from: `${p.y}-01-01`, to: `${p.y}-12-31`, keys: monthKeys(p.y) } : dayKeys(p.from, p.to);
  const d = useProdTrend(site.line_name, rg.from, rg.to);
  /* 07/12 ปฏิทินไลน์: วันหยุดของไลน์ (ทับปฏิทินบริษัท) — ติดป้าย "หยุด" ที่ถังรายวัน */
  const ld = useLineDays(site.line_name, per === 'month' ? null : rg.from, per === 'month' ? null : rg.to);

  const res = useMemo(() => {
    if (!d || d.error) return null;
    const pm = d.pairMap;
    const keyOf = keyFn(per === 'month' ? 'month' : per === 'type' ? 'shift' : 'day');
    return lineBuckets({
      keyOf, keys: per === 'type' ? ['day', 'night'] : rg.keys,
      sessions: d.sessions, downtimes: d.downtimes, orders: d.orders, defects: d.defects,
      pairOf: pm ? (mat) => pm[mat] || null : () => null, partName: (mat) => d.names?.get(mat)?.name || null,
    });
  }, [d, per, rg.keys]);

  const metricErr = (METRIC_SRC[p.m] || []).map(k => d?.errs?.[k]).find(Boolean) || null;
  if (!site.line_name) return <div style={{ ...panel, color: 'var(--amber)', fontSize: 13 }}>{tr('จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค')}</div>;
  const years = Array.from({ length: 4 }, (_, i) => Number(String(p.today).slice(0, 4)) - i);
  const perLabel = per === 'type' ? 'shift' : per;
  const chartRows = (res?.buckets || []).map(b => ({ name: `${bucketLabel(b.k, perLabel)}${per === 'day' && ld.off.has(b.k) ? ` ${tr('(หยุด)')}` : ''}`, ...(b.v || {}) }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...panel, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px' }}>
        <Segmented label={tr('หัวข้อ')} value={p.m} onChange={(v) => p.set('m', v)} options={METRICS.map(x => ({ ...x, label: tr(x.label) }))} />
        <Segmented label={tr('มุมมอง')} value={per} onChange={(v) => p.set('per', v)} options={PERIODS.map(x => ({ ...x, label: tr(x.label) }))} />
        <div style={{ flex: 1 }} />
        {per === 'month' ? (
          <select value={p.y} onChange={e => p.set('y', e.target.value)} aria-label={tr('ปี')} style={inp}>
            {years.map(y => <option key={y} value={y}>{y}</option>)}
          </select>
        ) : (
          <>
            <input type="date" value={p.from} max={p.to} onChange={e => p.set('from', e.target.value)} aria-label={tr('วันเริ่ม')} style={inp} />
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>–</span>
            <input type="date" value={p.to} max={p.today} onChange={e => p.set('to', e.target.value)} aria-label={tr('วันสิ้นสุด')} style={inp} />
            <button className="pg-btn" onClick={() => { p.set('from', `${String(p.today).slice(0, 8)}01`); p.set('to', p.today); }}>{tr('เดือนนี้')}</button>
          </>
        )}
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{site.line_name}</span>
      </div>
      {per === 'day' && ld.err && <div style={{ ...panel, color: 'var(--amber)', fontSize: 12 }}>⚠️ {tr('อ่านปฏิทินวันหยุดไม่ได้ — ยังไม่ติดป้ายวันหยุด')}: {tr(ld.err)}</div>}
      {per === 'day' && ld.off.size > 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>🗓️ {tr('วันหยุดของไลน์ในช่วงนี้')} {ld.off.size} {tr('วัน (ปฏิทินบริษัท + ปฏิทินไลน์ · ตั้งที่ Setting › ปฏิทินไลน์)')}</div>}
      <Notes d={d} />
      {res && metricErr && (
        <div style={panel}><EmptyState kind="error" error={metricErr} onRetry={d.reload} /></div>
      )}
      {res && !metricErr && !res.total && <div style={{ ...panel }}><Empty text="ไม่มีกะที่ปิดแล้วของไลน์นี้ในช่วงที่เลือก" /></div>}
      {res?.total && !metricErr && (
        <div style={panel}>
          {p.m === 'dt' && <DowntimeView res={res} per={per} rows={chartRows} />}
          {p.m === 'ng' && <NgView res={res} per={per} rows={chartRows} />}
          {p.m === 'sph' && <SphView res={res} per={per} rows={chartRows} />}
          {p.m === 'die' && <DieView res={res} per={per} rows={chartRows} />}
          {p.m === 'oee' && (per === 'type' ? <OeeByPartView site={site} from={rg.from} to={rg.to} /> : <OeeView res={res} rows={chartRows} />)}
        </div>
      )}
      <div style={{ ...panel, fontSize: 12, color: 'var(--text2)', display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontWeight: 700 }}>{tr('เมนูอื่นตาม Scope')}:</span>
        <Link to="/production-plan">📅 {tr('Production Planning')}</Link>
        <Link to="/daily-report">✏️ {tr('Edit Downtime / NG part (Daily Report)')}</Link>
        <Link to="/products">🧩 {tr('Edit Part Data / Cycle Time')}</Link>
        <Link to="/company-calendar">🏖️ {tr('Vacation Schedule (ปฏิทินบริษัท)')}</Link>
      </div>
    </div>
  );
}

const ChartBox = ({ title, children, h = 280 }) => (
  <>
    <div style={head}>{title}</div>
    <div style={{ width: '100%', height: h }}><ResponsiveContainer>{children}</ResponsiveContainer></div>
  </>
);

/* ── Downtime (1.11 · 1.14) ── */
function DowntimeView({ res, per, rows }) {
  const lossKeys = LOSS_TABS.map(l => l.key).filter(k => (res.total.dtLoss?.[k] || 0) > 0);
  if (per === 'type') {
    return (
      <>
        <div style={head}>{tr('Downtime ตามประเภท (นาที)')}</div>
        <Pareto items={res.dtTypes.map(t => ({ name: t.type, value: t.min }))} unit="นาที" />
        <Table rows={vagueLast(res.dtTypes, 'type').map(t => ({ ...t, _key: t.type }))} foot={{ min: res.total.dtMin, n: res.total.dtN }}
          cols={[{ k: 'type', label: 'ประเภท', left: true, render: r => r.type, foot: () => tr('รวม') }, { k: 'n', label: 'ครั้ง' }, { k: 'min', label: 'นาที' }, { k: 'avg', label: 'นาที/ครั้ง', d: 1, foot: () => '' }]} />
        <Table rows={LOSS_TABS.filter(l => res.total.dtLoss?.[l.key]).map(l => ({ _key: l.key, label: `${l.icon} ${tr(l.label)}`, min: res.total.dtLoss[l.key] }))}
          cols={[{ k: 'label', label: '6 Big Loss', left: true, render: r => r.label }, { k: 'min', label: 'นาที' }]} />
      </>
    );
  }
  const stack = lossStack(res.buckets, lossKeys).map((r, i) => ({ ...r, name: rows[i].name }));
  return (
    <>
      <ChartBox title={`${tr('Downtime')} ${per === 'month' ? tr('รายเดือน') : tr('รายวัน')} (${tr('นาที')} · 6 Big Loss)`}>
        <BarChart data={stack} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="name" tick={axisTick()} />
          <YAxis width="auto" tick={axisTick()} />
          <Tooltip {...tooltipProps()} />
          <Legend />
          {lossKeys.map(k => <Bar key={k} dataKey={k} stackId="dt" name={tr(LOSS_TABS.find(l => l.key === k)?.label || k)} fill={LOSS_COLOR[k]} {...chartAnim()} />)}
        </BarChart>
      </ChartBox>
      <Table rows={rows.map((r, i) => ({ ...r, _key: i }))} foot={res.total}
        cols={[{ k: 'name', label: per === 'month' ? 'เดือน' : 'วันที่', left: true, render: r => r.name, foot: () => tr('รวม') }, { k: 'shifts', label: 'กะ' }, { k: 'dtN', label: 'ครั้ง' }, { k: 'dtMin', label: 'นาที' }, { k: 'dtPerShift', label: 'นาที/กะ', d: 1 }]} />
    </>
  );
}

/* ── NG (1.12 · 1.15) ── */
function NgView({ res, per, rows }) {
  if (per === 'type') {
    return (
      <>
        <div style={head}>{tr('NG ตามอาการ (ชิ้น · รวมของสงสัย)')}</div>
        <Pareto items={res.ngTypes.map(t => ({ name: t.name, value: t.qty }))} unit="ชิ้น" />
        <div style={{ ...head, marginTop: 12 }}>{tr('NG ตามพาร์ท')}</div>
        {!res.ngParts.length ? <Empty text="ไม่มีของเสียในช่วงนี้" /> : (
          <Table rows={vagueLast(res.ngParts, 'name').map(t => ({ ...t, _key: t.name }))}
            cols={[{ k: 'name', label: 'SAP No.', left: true, render: r => r.name }, { k: 'label', label: 'Part Name', left: true, render: r => r.label || '–' }, { k: 'n', label: 'ครั้งที่ลง' }, { k: 'qty', label: 'ชิ้น' }]} />
        )}
      </>
    );
  }
  return (
    <>
      <ChartBox title={`${tr('NG')} ${per === 'month' ? tr('รายเดือน') : tr('รายวัน')} (${tr('ชิ้น')})`} h={220}>
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="name" tick={axisTick()} />
          <YAxis width="auto" tick={axisTick()} />
          <Tooltip {...tooltipProps()} />
          <Bar dataKey="ng" name={tr('NG (ชิ้น)')} fill="var(--red)" {...chartAnim()} />
        </BarChart>
      </ChartBox>
      <ChartBox title="PPM" h={180}>
        <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="name" tick={axisTick()} />
          <YAxis width="auto" tick={axisTick()} />
          <Tooltip {...tooltipProps()} />
          <Line dataKey="ppm" name="PPM" stroke="var(--amber)" connectNulls={false} {...chartAnim()} />
        </LineChart>
      </ChartBox>
      <Table rows={rows.map((r, i) => ({ ...r, _key: i }))} foot={res.total}
        cols={[{ k: 'name', label: per === 'month' ? 'เดือน' : 'วันที่', left: true, render: r => r.name, foot: () => tr('รวม') }, { k: 'produced', label: 'ยอดผลิต' }, { k: 'good', label: 'งานดี' }, { k: 'ng', label: 'NG' },
          { k: 'ppm', label: 'PPM' }, { k: 'q', label: '%Q', render: pctCell('q'), foot: pctCell('q') }]} />
    </>
  );
}

/* ── SPH Gross & Net (1.17) ── */
function SphView({ res, per, rows }) {
  return (
    <>
      <ChartBox title={`SPH ${per === 'month' ? tr('รายเดือน') : per === 'type' ? tr('แยกกะ') : tr('รายวัน')} (${tr('จังหวะ/ชม.')})`}>
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="name" tick={axisTick()} />
          <YAxis width="auto" tick={axisTick()} />
          <Tooltip {...tooltipProps()} />
          <Legend />
          <Bar dataKey="sphGross" name="SPH Gross" fill="var(--blue)" {...chartAnim()} />
          <Bar dataKey="sph" name="SPH Net" fill="var(--accent)" {...chartAnim()} />
        </BarChart>
      </ChartBox>
      <Table rows={rows.map((r, i) => ({ ...r, _key: i }))} foot={res.total}
        cols={[{ k: 'name', label: per === 'month' ? 'เดือน' : per === 'type' ? 'กะ' : 'วันที่', left: true, render: r => r.name, foot: () => tr('รวม') }, { k: 'shifts', label: 'กะ' }, { k: 'strokes', label: 'จังหวะ (Stroke)' },
          { k: 'loadHr', label: 'ชม.เวลากะ', d: 1 }, { k: 'runHr', label: 'ชม.เดินจริง', d: 1 }, { k: 'sphGross', label: 'SPH Gross', d: 1 }, { k: 'sph', label: 'SPH Net', d: 1 }]} />
      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
        {tr('SPH Gross = จังหวะ ÷ ชม.เวลากะ · SPH Net = จังหวะ ÷ ชม.เดินจริง (เวลากะ × %A) · งานคู่ RH/LH 1 จังหวะ = 2 ชิ้น · นับเฉพาะกะที่รู้ %A · เป้า SPH รายพาร์ท (3600 ÷ CT) ดูที่ Line Monitor OEE')}
      </div>
    </>
  );
}

/* ── Die change (1.18) ── */
function DieView({ res, per, rows }) {
  if (per === 'type') {
    return (
      <>
        <div style={head}>{tr('Die change ตามประเภท (นาที)')}</div>
        <Pareto items={res.smedTypes.map(t => ({ name: t.type, value: t.min }))} unit="นาที" />
        <Table rows={vagueLast(res.smedTypes, 'type').map(t => ({ ...t, _key: t.type }))}
          cols={[{ k: 'type', label: 'ประเภท', left: true, render: r => r.type }, { k: 'n', label: 'ครั้ง' }, { k: 'min', label: 'นาที' }, { k: 'avg', label: 'นาที/ครั้ง', d: 1 }]} />
      </>
    );
  }
  return (
    <>
      <ChartBox title={`${tr('Die change')} ${per === 'month' ? tr('รายเดือน') : tr('รายวัน')} (${tr('นาที/ครั้ง เฉลี่ย')})`}>
        <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="name" tick={axisTick()} />
          <YAxis width="auto" tick={axisTick()} />
          <Tooltip {...tooltipProps()} />
          <Bar dataKey="smedAvg" name={tr('นาที/ครั้ง')} fill="var(--amber)" {...chartAnim()} />
        </BarChart>
      </ChartBox>
      <Table rows={rows.map((r, i) => ({ ...r, _key: i }))} foot={res.total}
        cols={[{ k: 'name', label: per === 'month' ? 'เดือน' : 'วันที่', left: true, render: r => r.name, foot: () => tr('รวม') }, { k: 'smedN', label: 'ครั้ง' }, { k: 'smedMin', label: 'นาทีรวม' }, { k: 'smedAvg', label: 'นาที/ครั้ง', d: 1 }, { k: 'smedMax', label: 'นานสุด' }]} />
      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
        {tr('นับ downtime กลุ่ม Setup (six_big_loss = setup) · เทียบมาตรฐานรายครั้ง (Std vs Actual) ดูที่หน้า Dies Change Time Standard')}
      </div>
    </>
  );
}

/* ── OEE Daily / Monthly (1.16) ── */
function OeeView({ res, rows }) {
  return (
    <>
      <ChartBox title="OEE · A · P · Q (%)">
        <LineChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" />
          <XAxis dataKey="name" tick={axisTick()} />
          <YAxis width="auto" domain={[0, 100]} tick={axisTick()} />
          <Tooltip {...tooltipProps()} />
          <Legend />
          <Line dataKey="oee" name="OEE" stroke="var(--accent)" strokeWidth={3} {...chartAnim()} />
          <Line dataKey="a" name="A" stroke="var(--blue)" {...chartAnim()} />
          <Line dataKey="p" name="P" stroke="var(--purple)" {...chartAnim()} />
          <Line dataKey="q" name="Q" stroke="var(--green)" {...chartAnim()} />
        </LineChart>
      </ChartBox>
      <Table rows={rows.map((r, i) => ({ ...r, _key: i }))} foot={res.total}
        cols={[{ k: 'name', label: 'ช่วง', left: true, render: r => r.name, foot: () => tr('รวม') }, { k: 'shifts', label: 'กะ' },
          { k: 'a', label: '%A', render: pctCell('a'), foot: pctCell('a') }, { k: 'p', label: '%P', render: pctCell('p'), foot: pctCell('p') },
          { k: 'q', label: '%Q', render: pctCell('q'), foot: pctCell('q') }, { k: 'oee', label: '%OEE', render: pctCell('oee'), foot: pctCell('oee') }]} />
      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
        {tr('ค่า OEE ที่ตรึงตอนปิดกะ · ถ่วงน้ำหนัก (A/OEE ตามเวลากะ · P ตามเวลาเดิน · Q ตามยอดผลิต) — ห้ามเฉลี่ย % ตรงๆ')}
      </div>
    </>
  );
}

/* ── OEE รายพาร์ท (Summary Type · 1.16) — ใช้แถว Production-Summary (ช่วงเต็มตามตัวกรอง · 09/12 ถอดเพดาน 31 วัน) ── */
function OeeByPartView({ site, from, to }) {
  const d = useProd800({ lineName: site.line_name, from, to });
  const parts = useMemo(() => oeeByPart(d?.rows || []), [d]);
  if (!d) return <EmptyState kind="loading" />;
  return (
    <>
      <div style={head}>{tr('OEE รายพาร์ท')} · {fmtDate(d.range?.from || from)} – {fmtDate(d.range?.to || to)}</div>
      {d.notes?.length > 0 && <div style={{ color: 'var(--amber)', fontSize: 12 }}>⚠️ {d.notes.map(tr).join(' · ')}</div>}
      {/* 🕳️ เดิมแถบแดง + "ไม่มีกะที่ปิดแล้ว…" ขึ้นคู่กัน = จอบอกว่าไม่มีทั้งที่อ่านไม่ได้ (UI §6.55) */}
      {d.error ? <EmptyState kind="error" error={tr(d.error)} /> : !parts.length ? <Empty text="ไม่มีกะที่ปิดแล้วของไลน์นี้ในช่วงที่เลือก" /> : (
        <Table rows={parts.map(g => ({ ...g, _key: g.key }))}
          cols={[{ k: 'key', label: 'SAP No.', left: true, render: r => r.mats.join(' / ') }, { k: 'name', label: 'Part Name', left: true, render: r => r.name || '–' }, { k: 'pNo', label: 'Part No', left: true, render: r => r.pNo || '–' },
            { k: 'n', label: 'กะ×พาร์ท' }, { k: 'pcs', label: 'ผลิต' }, { k: 'ng', label: 'NG' },
            { k: 'A', label: '%A', render: pctCell('A') }, { k: 'P', label: '%P', render: pctCell('P') }, { k: 'Q', label: '%Q', render: pctCell('Q') },
            { k: 'oee', label: '%OEE', render: (r) => <>{r.overlap && <span title={tr('เดินพร้อมพาร์ทอื่น')} style={{ color: 'var(--amber)' }}>⧉ </span>}{pctCell('oee')(r)}</> }]} />
      )}
      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
        {tr('สูตรกลางเดียวกับ Production-Summary · ตัวตั้งรวม ÷ ตัวหารรวมต่อพาร์ท · เรียง OEE น้อย→มาก')}
      </div>
    </>
  );
}

