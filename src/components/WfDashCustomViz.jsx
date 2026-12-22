/* ══ 📊 WfDashCustomViz — ตัววาดกราฟของ "การ์ดสร้างเอง" (แยกจาก WfDashboardTab · เฟส A แบบ Power BI · 2026-12-15) ══════════
   ไฟล์นี้ "วาด" อย่างเดียว — ตัวเลขทุกตัวมาจาก `customAggregate()` (utils/wfDashCustom.js) ห้ามนับ/หาร/รวมเอง
   รูปที่วาดได้: แท่ง (เดี่ยว · ซ้อน · ซ้อน 100% · คู่ · ตั้ง/นอน) · เส้น · พื้นที่ · พาเรโต · วงกลม/โดนัท · กระจาย · ตาราง · ตารางไขว้ · เกจ
   · ตัวชี้วัดที่สอง = กราฟเล็ก 2 ใบซ้อนแกน X เดียวกัน (UI §6.19 ห้ามแกน Y 2 ข้าง · ล็อกความกว้างแกนด้วย alignedYWidth)
   · เส้นเป้า + สีแท่งตามเป้า (targetLevel — ไม่ตั้งเป้า = ไม่ตัดสินสี) · แกนไม่เริ่ม 0 = ต้องเขียนบอก (chartAxis §โฟกัสช่วง)
   · กดแท่ง/จุด/ชิ้น/แถว = `onPick(row)` (ผู้เรียกตัดสินเอง: เลือก → กรองข้ามการ์ด) · แท่งที่เลือกอยู่ = เข้ม ที่เหลือจาง
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════ */
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, Legend, Line, LineChart, Pie, PieChart, ReferenceLine,
  ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis,
} from 'recharts';
import ParetoChart from './ParetoChart';
import { axisTick, tooltipProps, CHART_MARGIN, fmtAxis, alignedYWidth, CELL_BAR_FILL } from '../utils/chartAxis';
import { chartAnim } from '../utils/motion';
import { customParetoRows, CUSTOM_DIMS, targetLevel, gaugeMaxOf, isHorizontal, stackModeOf, pctStackRows } from '../utils/wfDashCustom';
import { fmtSensor, sensorLimits, sensorLevel, hasLimits, gaugeMax } from '../utils/wfDashSensor';
import { tr } from '../utils/i18n';

const muted = { fontSize: 11.5, color: 'var(--muted)' };
/** สีชุดย่อย (ลำดับคงที่ตามลำดับชุด) · "อื่นๆ" = เทาเสมอ */
/* 🎨 17/12 เฟส B ข้อ 14 — ธีมของแดชบอร์ดตั้ง `--dash-s1..6` บนผืนการ์ด (wfDashLayout.themeVars) · ไม่ตั้ง = ชุดสีเดิม */
const SERIES_COLORS = ['var(--dash-s1, var(--accent2))', 'var(--dash-s2, var(--blue))', 'var(--dash-s3, var(--green))', 'var(--dash-s4, var(--amber))', 'var(--dash-s5, var(--blue-line))', 'var(--dash-s6, var(--red))', 'var(--muted)'];
const serColor = (s, i) => (s?.other || s?.vague ? 'var(--muted)' : SERIES_COLORS[i % (SERIES_COLORS.length - 1)]);
const LEVEL = { good: 'var(--green)', bad: 'var(--red)' };
/** 🌡️ 22/12 เซนเซอร์สด — สีตามเกณฑ์ 3 ระดับ (sensorLevel ของกลาง · ไม่ตั้งเกณฑ์ = ไม่ตัดสินสี) */
const SLEVEL = { ok: 'var(--green)', warn: 'var(--amber)', alarm: 'var(--red)' };
/** ชื่อตัวชี้วัดที่มีหน่วยในวงเล็บอยู่แล้ว ("ยอดผลิต (ชิ้น)") ไม่ต่อหน่วยซ้ำ */
const withUnit = (t, u) => (!u || String(t).includes(`(${u})`) ? t : `${t} (${u})`);
const num = (v) => (v === '' || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

/** แถวที่ถูกกดบนกราฟ — recharts 3 ส่ง activeIndex/activeLabel (ไม่มี activePayload แบบ v2) */
const chartRowOf = (s, rows) => {
  const i = Number(s?.activeIndex);
  if (Number.isInteger(i) && rows[i]) return rows[i];
  return s?.activeLabel != null ? rows.find(x => x.label === s.activeLabel) || null : null;
};

/** เกจ 270° (แบบเดียวกับ EnergyLiveBoard) · ไม่รู้สเกล/ไม่มีค่า = วงเทาว่าง ไม่วาดเข็มที่ 0 · ขีดเกณฑ์/เป้าบนวง */
export function SensorGauge({ value, max, color, unit, marks = [], fmt = fmtSensor, size = 120 }) {
  const R = 46, C = 60, sweep = 270, start = 135;
  const pt = (deg, r = R) => [C + r * Math.cos((deg * Math.PI) / 180), C + r * Math.sin((deg * Math.PI) / 180)];
  const arc = (a0, a1) => { const [x0, y0] = pt(a0), [x1, y1] = pt(a1); return `M ${x0} ${y0} A ${R} ${R} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`; };
  const ratio = value != null && max ? Math.max(0, Math.min(1, value / max)) : null;
  return (
    <svg viewBox="0 0 120 120" style={{ width: size, height: size }} role="img" aria-label={`${fmt(value)} ${unit}`}>
      <path d={arc(start, start + sweep)} stroke="var(--border)" strokeWidth="10" fill="none" strokeLinecap="round" />
      {ratio != null && ratio > 0 && <path d={arc(start, start + sweep * ratio)} stroke={color} strokeWidth="10" fill="none" strokeLinecap="round" />}
      {max ? marks.filter(m => m.v != null && m.v > 0 && m.v < max).map(m => {
        const deg = start + sweep * (m.v / max); const [x0, y0] = pt(deg, R - 8), [x1, y1] = pt(deg, R + 8);
        return <line key={m.key} x1={x0} y1={y0} x2={x1} y2={y1} stroke={m.color} strokeWidth="2.5" />;
      }) : null}
      <text x="60" y="62" textAnchor="middle" fill={color} fontSize="20" fontWeight="800">{fmt(value)}</text>
      <text x="60" y="80" textAnchor="middle" fill="var(--muted)" fontSize="12">{unit}</text>
      <text x="60" y="112" textAnchor="middle" fill="var(--muted)" fontSize="11">{tr('สเกล 0–')}{max != null ? fmt(max) : '?'}</text>
    </svg>
  );
}

/**
 * @param c      การ์ด (ชั้นที่เจาะอยู่ — มิติอาจต่างจากผังที่บันทึก)
 * @param r      ผลของ customAggregate (rows · series · total · value2 …)
 * @param rows   r.rows ที่แปลป้ายแล้ว
 * @param fmt / fmt2   ตัวจัดรูปค่าตัวชี้วัดแรก / ที่สอง · title / title2 ชื่อตัวชี้วัด
 * @param calcCols { aLabel, bLabel, fa, fb } คอลัมน์ส่วนประกอบของสูตร (ตาราง) · title2 มีค่า = มีตัวชี้วัดที่สอง
 * @param selKey key ของแท่งที่เลือกอยู่ (null = ไม่มี) · onPick(row) | undefined (ตัวจัดหน้า = กดไม่ได้)
 * @param chartH ความสูงกราฟเมื่อการ์ดตั้งความสูงเอง (เฟส B ข้อ 12) · null = ความสูงเดิมของแต่ละรูปกราฟ
 */
export default function CustomViz({ c, r, rows, fmt, fmt2, title, title2, unit, dimLabel, isCalc, calcCols = null, extraCols = [], selKey = null, onPick, chartH = null }) {
  const dim = CUSTOM_DIMS[c.dim];
  const time = !!dim?.time;
  const pct = !isCalc && r.unit === '%';
  const target = num(c.target);
  const yLo = num(c.yMin), yHi = num(c.yMax);
  const series = r.series || null;
  const pick = onPick ? (row) => { if (row && row.key != null) onPick(row); } : null;
  const click = pick ? { onClick: (s) => pick(chartRowOf(s, rows)), style: { cursor: 'pointer' } } : {};
  const many = rows.length > 6 && !time;
  const xAxis = (hideTicks) => (
    <XAxis dataKey="label" tick={hideTicks ? false : axisTick()} interval={time ? 'preserveStartEnd' : 0} minTickGap={time ? 8 : 0} tickLine={false}
      axisLine={{ stroke: 'var(--border2)' }} angle={!hideTicks && many ? -35 : 0} textAnchor={!hideTicks && many ? 'end' : 'middle'} height={hideTicks ? 4 : many ? 70 : 30} />
  );
  const dom = (lo, hi, isPct) => [lo ?? 0, hi ?? (isPct ? 100 : 'auto')];
  /* เซนเซอร์สดที่ตั้งเกณฑ์: เส้นประเตือน (เหลือง) / เกินเกณฑ์ (แดง) แบบการ์ดเก่า Machine Parameter */
  const live = c.src === 'sensor_live';
  const lim = live ? sensorLimits(c) : {};
  const limOn = live && hasLimits(c);
  const hz = isHorizontal(c);   // 📊 22/12 แท่งนอน: เส้นเป้า/เกณฑ์เป็นเส้นตั้ง (แกนค่า = X)
  const refAt = (v) => (hz ? { x: v } : { y: v });
  const limLines = (f) => (limOn ? [['warnHi', lim.warnHi, 'var(--amber)', tr('เตือน')], ['limHi', lim.limHi, 'var(--red)', tr('เกินเกณฑ์')], ['limLo', lim.limLo, 'var(--red)', tr('ต่ำกว่าเกณฑ์')]]
    .filter(([, v]) => v != null).map(([k, v, col, txt]) => (
      <ReferenceLine key={k} {...refAt(v)} stroke={col} strokeDasharray="6 4" ifOverflow="extendDomain"
        label={{ value: `${txt} ${f(v)}`, position: 'insideTopRight', fill: col, fontSize: 11 }} />
    )) : null);
  const refT = (f) => (target != null ? (
    <ReferenceLine {...refAt(target)} stroke="var(--text2)" strokeDasharray="6 4" ifOverflow="extendDomain"
      label={{ value: `${tr('เป้า')} ${f(target)}`, position: 'insideTopRight', fill: 'var(--text2)', fontSize: 11 }} />
  ) : limLines(f));
  /** สีของค่า: เป้า (เขียว/แดง) ชนะ · เซนเซอร์สดตั้งเกณฑ์ = 3 ระดับ · ไม่มี = undefined */
  const toneOf = (v) => (target != null ? LEVEL[targetLevel(c, v)] : limOn ? SLEVEL[sensorLevel(v, c)] : undefined);
  /* สีแท่งเดี่ยว: ตั้งเป้า = เขียว/แดงตามเป้า · ไม่ตั้ง = สีหลัก · มีแท่งที่เลือก = ตัวอื่นจาง */
  const fillOf = (row) => (target != null || limOn ? (toneOf(row.value) || 'var(--muted)') : 'var(--accent)');
  const opOf = (row, base) => (selKey == null ? base : row.key === selKey ? 0.9 : 0.15);
  /* ป้ายค่าเหนือแท่ง — recharts ตัดบรรทัดตามความกว้างแท่ง ("2,408 ชิ้น" แตกเป็น 2 บรรทัด บรรทัดบนหลุดขอบ) ⇒ ช่องว่างไม่ตัดบรรทัด */
  const nb = (t) => String(t).replace(/ /g, '\u00a0');
  const labelProps = { position: 'top', formatter: (v) => (v == null ? '' : nb(fmt(v))), style: { fontSize: 11, fill: 'var(--text2)' } };
  const MARGIN = c.labels ? { ...CHART_MARGIN, top: 20 } : CHART_MARGIN;   // ที่ว่างให้ป้ายของแท่งสูงสุด

  if (c.chart === 'gauge' && live && c.dim === 'point') {
    /* เกจรายจุด (เหมือนการ์ดเก่า) — สเกล: ตั้งเอง > เกณฑ์/ค่าสูงสุดที่เห็น (gaugeMax ของกลาง) · จุดที่ค่าเก่า = เขียนบอกใต้เกจ */
    const max = gaugeMax({ ...c, gMax: c.yMax }, { max: Math.max(...rows.map(x => x.value).filter(v => v != null), -Infinity) });
    const marks = limOn ? [{ key: 'w', v: lim.warnHi, color: 'var(--amber)' }, { key: 'h', v: lim.limHi, color: 'var(--red)' }, { key: 'l', v: lim.limLo, color: 'var(--red)' }] : [];
    return (
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center' }}>
        {rows.map(x => (
          <div key={x.key || '_'} style={{ textAlign: 'center', minWidth: 0 }}>
            <SensorGauge value={x.value} max={max} color={toneOf(x.value) || 'var(--accent)'} unit={unit} fmt={fmtSensor} marks={marks} size={chartH ? Math.max(100, Math.min(chartH, 220)) : 130} />
            <div style={{ fontSize: 12, fontWeight: 700, overflowWrap: 'anywhere', maxWidth: 160 }}>{x.label}</div>
            {x.stale && <div style={{ ...muted, color: 'var(--amber)' }}>{x.staleMin == null ? tr('ไม่มีค่า') : `${tr('ไม่มีค่าใหม่')} ${x.staleMin} ${tr('นาที')}`}</div>}
          </div>
        ))}
      </div>
    );
  }
  if (c.chart === 'gauge') {
    const max = gaugeMaxOf(c);
    const lv = targetLevel(c, r.total);
    return (
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <SensorGauge value={r.total} max={max} color={lv ? LEVEL[lv] : 'var(--accent)'} unit={unit} fmt={fmt} size={chartH ? Math.max(100, Math.min(chartH, 320)) : 150}
          marks={target != null ? [{ key: 't', v: target, color: 'var(--text2)' }] : []} />
      </div>
    );
  }

  if (c.chart === 'pareto') {
    const pr = customParetoRows({ rows });
    return pr.length ? <ParetoChart rows={pr} unit={unit} height={chartH || 280} maxBars={10} showTailToggle={false} onPick={pick ? (row) => pick(rows.find(x => x.key === row.key)) : undefined} />
      : <div style={{ ...muted, padding: '8px 0' }}>{tr('ไม่มีรายการที่ชี้เป้าได้ในช่วงนี้')}</div>;
  }

  if (c.chart === 'pie') {
    /* 5 ชิ้นแรกที่ชี้เป้าได้ + "อื่นๆ" = ยอดรวมทั้งการ์ด − 5 ชิ้น (รวมกลุ่มคลุมเครือ/ที่ซ่อน) ⇒ วงเต็มเท่ายอดจริง */
    const known = rows.filter(x => !x.vague && x.value > 0).slice(0, 5);
    const rest = (r.total || 0) - known.reduce((a, x) => a + (x.value || 0), 0);
    const slices = [...known, ...(rest > 0.0001 ? [{ key: '__rest', label: tr('อื่นๆ'), value: rest, rest: true }] : [])];
    const tot = r.total || 0;
    return (
      <ResponsiveContainer width="100%" height={chartH || 240}>
        <PieChart>
          <Pie {...chartAnim()} data={slices} dataKey="value" nameKey="label" innerRadius={c.hole === 'full' ? 0 : '55%'} outerRadius="80%"
            label={({ percent }) => `${Math.round((percent || 0) * 100)}%`} labelLine={false}
            onClick={pick ? (_, i) => { const s = slices[i]; if (s && !s.rest) pick(rows.find(x => x.key === s.key)); } : undefined}
            style={pick ? { cursor: 'pointer' } : undefined}>
            {slices.map((s, i) => <Cell key={s.key} fill={s.rest ? 'var(--muted)' : SERIES_COLORS[i % (SERIES_COLORS.length - 1)]}
              fillOpacity={selKey == null ? 0.85 : s.key === selKey ? 0.95 : 0.25} stroke="var(--card)" />)}
          </Pie>
          <Tooltip {...tooltipProps()} formatter={(v, n) => [`${fmt(v)} (${tot ? Math.round((v / tot) * 100) : 0}%)`, n]} />
          <Legend wrapperStyle={{ fontSize: 11.5 }} />
        </PieChart>
      </ResponsiveContainer>
    );
  }

  if (c.chart === 'scatter') {
    const pts = rows.filter(x => x.value != null && x.value2 != null);
    return (
      <>
        <ResponsiveContainer width="100%" height={chartH || 240}>
          <ScatterChart margin={CHART_MARGIN}>
            <CartesianGrid stroke="var(--border)" />
            <XAxis type="number" dataKey="value" name={title} tick={axisTick()} tickFormatter={fmtAxis} domain={['auto', 'auto']}
              label={{ value: title, position: 'insideBottom', offset: 6, fill: 'var(--muted)', fontSize: 11 }} height={46} />
            <YAxis type="number" dataKey="value2" name={title2} width="auto" tick={axisTick()} tickFormatter={fmtAxis} domain={['auto', 'auto']} />
            <Tooltip {...tooltipProps()} cursor={{ strokeDasharray: '3 3' }}
              content={({ payload }) => {
                const p = payload?.[0]?.payload;
                if (!p) return null;
                return (
                  <div style={{ ...tooltipProps().contentStyle, padding: '6px 8px' }}>
                    <div style={{ fontWeight: 700 }}>{p.label}</div>
                    <div>{title}: {fmt(p.value)}</div><div>{title2}: {fmt2(p.value2)}</div>
                  </div>
                );
              }} />
            <Scatter {...chartAnim()} data={pts} fill="var(--accent)" style={pick ? { cursor: 'pointer' } : undefined}
              onClick={pick ? (p) => pick(rows.find(x => x.key === (p?.payload?.key ?? p?.key))) : undefined}>
              {pts.map(x => <Cell key={x.key} fill="var(--accent)" fillOpacity={selKey == null ? 0.8 : x.key === selKey ? 1 : 0.2} />)}
            </Scatter>
          </ScatterChart>
        </ResponsiveContainer>
        <div style={muted}>{tr('แกนนอน')} = {title} · {tr('แกนตั้ง')} = {title2} · {tr('1 จุด = 1')} {tr(dimLabel || '')}</div>
      </>
    );
  }

  if (c.chart === 'table') {
    const th = { textAlign: 'right', padding: '4px 6px', fontSize: 11.5, color: 'var(--muted)', fontWeight: 700 };
    const td = { textAlign: 'right', padding: '4px 6px', fontSize: 12.5, borderTop: '1px solid var(--border)', whiteSpace: 'nowrap' };
    const tone = toneOf;
    return (
      <div style={{ overflowX: 'auto', marginTop: 8 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={{ ...th, textAlign: 'left' }}>{tr(dimLabel || '')}</th>
            {series ? series.map(s => <th key={s.key} style={th}>{tr(s.label)}</th>) : null}
            {!series && calcCols && <th style={th}>{calcCols.aLabel}</th>}
            {!series && calcCols && <th style={th}>{calcCols.bLabel}</th>}
            <th style={th}>{series ? `${tr('รวม')} ${title}` : title}</th>
            {!series && title2 && <th style={th}>{title2}</th>}
            {!series && extraCols.map((x, i) => <th key={i} style={th}>{x.label}</th>)}
            <th style={th}>{tr(c.src === 'session' ? 'กะ' : live ? 'นาทีที่มีค่า' : 'รายการ')}</th>
          </tr></thead>
          <tbody>{rows.map(x => (
            <tr key={x.key || '_'} onClick={pick ? () => pick(x) : undefined}
              style={{ cursor: pick && x.n > 0 ? 'pointer' : undefined, background: selKey != null && x.key === selKey ? 'var(--bg2-surf)' : undefined }}>
              <td style={{ ...td, textAlign: 'left', whiteSpace: 'normal', overflowWrap: 'anywhere', color: x.vague ? 'var(--muted)' : undefined }}>{x.label}
                {x.stale && <span style={{ ...muted, color: 'var(--amber)' }}> · {x.staleMin == null ? tr('ไม่มีค่า') : `${tr('ไม่มีค่าใหม่')} ${x.staleMin} ${tr('นาที')}`}</span>}</td>
              {series ? series.map((s, i) => <td key={s.key} style={td}>{fmt(x.s?.[i])}</td>) : null}
              {!series && calcCols && <td style={td}>{calcCols.fa(x.a)}</td>}
              {!series && calcCols && <td style={td}>{calcCols.fb(x.b)}</td>}
              <td style={{ ...td, fontWeight: 800, color: tone(x.value) }}>{fmt(x.value)}</td>
              {!series && title2 && <td style={td}>{fmt2(x.value2)}</td>}
              {!series && extraCols.map((col, i) => <td key={i} style={td}>{col.fmt(x.extra?.[i])}</td>)}
              <td style={td}>{x.n}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    );
  }

  /* bar / line / area */
  const kind = c.chart;
  const ChartOf = { bar: BarChart, line: LineChart, area: AreaChart }[kind] || BarChart;
  const h = chartH || (many ? 260 : 220);
  if (series) {
    /* มิติที่สอง: แท่งซ้อน (ค่ารวมได้ — default) / แท่งคู่ · เส้น/พื้นที่หลายเส้น · ค่าของชุดย่อย = row.s[i] */
    const mode = kind === 'bar' ? stackModeOf(c) : null;
    const stacked = kind === 'bar' ? (r.kind === 'sum' && mode !== 'group') : kind === 'area' && r.kind === 'sum';
    if (kind === 'bar' && (hz || mode === 'pct')) {
      /* 📊 22/12 แท่งนอน และ/หรือ ซ้อน 100% — % คิดที่ pctStackRows (ของกลาง) · tooltip บอกทั้ง % และค่าจริง */
      const pc = mode === 'pct';
      const data = pc ? pctStackRows(rows, series.length) : rows;
      const idxOf = new Map(series.map((s, i) => [tr(s.label), i]));
      const tip = (v, n, item) => {
        if (!pc) return [fmt(v), n];
        const raw = item?.payload?.s?.[idxOf.get(n)];
        return [v == null ? '—' : `${v.toFixed(1)}% (${fmt(raw)})`, n];
      };
      const vFmt = pc ? (v) => `${Math.round(v)}%` : fmtAxis;
      const vDom = pc ? [0, 100] : dom(yLo, yHi, pct);
      return (
        <ResponsiveContainer width="100%" height={chartH || (hz ? Math.max(h + 20, data.length * (pc ? 30 : 34) + 70) : h + 20)}>
          <BarChart data={data} layout={hz ? 'vertical' : 'horizontal'} margin={MARGIN} {...click}>
            <CartesianGrid stroke="var(--border)" vertical={hz} horizontal={!hz} />
            {hz ? <XAxis type="number" tick={axisTick()} tickLine={false} axisLine={false} tickFormatter={vFmt} domain={vDom} allowDataOverflow={!pc && (yLo != null || yHi != null)} />
              : xAxis(false)}
            {hz ? <YAxis type="category" dataKey="label" width="auto" interval={0} tick={axisTick()} tickLine={false} axisLine={{ stroke: 'var(--border2)' }} />
              : <YAxis width="auto" tick={axisTick()} tickLine={false} axisLine={false} tickFormatter={vFmt} domain={vDom} />}
            <Tooltip {...tooltipProps()} formatter={tip} />
            <Legend wrapperStyle={{ fontSize: 11.5 }} />
            {pc ? null : refT(fmt)}
            {series.map((s, i) => {
              const col = serColor(s, i);
              const dk = (row) => (pc ? row.p?.[i] : row.s?.[i]) ?? null;
              return (
                <Bar key={s.key} {...chartAnim()} dataKey={dk} name={tr(s.label)} fill={col} stackId={stacked ? 'a' : undefined} maxBarSize={hz ? 26 : 40}>
                  {data.map(x => <Cell key={x.key || '_'} fill={col} fillOpacity={opOf(x, 0.75)} />)}
                </Bar>
              );
            })}
          </BarChart>
        </ResponsiveContainer>
      );
    }
    return (
      <ResponsiveContainer width="100%" height={chartH || h + 20}>
        <ChartOf data={rows} margin={MARGIN} {...click}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          {xAxis(false)}
          <YAxis width="auto" tick={axisTick()} tickLine={false} axisLine={false} tickFormatter={fmtAxis} domain={dom(yLo, yHi, pct)} allowDataOverflow={yLo != null || yHi != null} />
          <Tooltip {...tooltipProps()} formatter={(v, n) => [fmt(v), n]} />
          <Legend wrapperStyle={{ fontSize: 11.5 }} />
          {refT(fmt)}
          {series.map((s, i) => {
            const col = serColor(s, i);
            const dk = (row) => row.s?.[i] ?? null;
            const name = tr(s.label);
            if (kind === 'line') return <Line key={s.key} {...chartAnim()} dataKey={dk} name={name} stroke={col} strokeWidth={2} dot={{ r: 2.5 }} connectNulls={false} />;
            if (kind === 'area') return <Area key={s.key} {...chartAnim()} dataKey={dk} name={name} stroke={col} fill={col} fillOpacity={0.25} stackId={stacked ? 'a' : undefined} connectNulls={false} />;
            return (
              <Bar key={s.key} {...chartAnim()} dataKey={dk} name={name} fill={col} stackId={stacked ? 'a' : undefined} maxBarSize={40}>
                {rows.map(x => <Cell key={x.key || '_'} fill={col} fillOpacity={opOf(x, 0.75)} />)}
              </Bar>
            );
          })}
        </ChartOf>
      </ResponsiveContainer>
    );
  }

  const two = !!title2;
  /* ตัวชี้วัดที่สอง = กราฟใบที่สองใต้ใบแรก แกน X เดียวกัน · ความกว้างแกน Y ล็อกเท่ากัน (ไม่งั้นแท่งเดือนเดียวกันไม่ตรงคอลัมน์) */
  const yW = two ? alignedYWidth(rows.flatMap(x => [x.value, x.value2]).filter(v => v != null).map(v => fmtAxis(Math.ceil(Math.abs(v)) * Math.sign(v)))) : 'auto';
  const one = (dataKey, f, isPct, hideX, lo, hi, withTarget, color) => (
    <ResponsiveContainer width="100%" height={two ? (chartH ? (hideX ? Math.round(chartH * 0.45) : chartH - Math.round(chartH * 0.45)) : (hideX ? 150 : h - 40)) : h}>
      <ChartOf data={rows} margin={MARGIN} {...click}>
        <CartesianGrid stroke="var(--border)" vertical={false} />
        {xAxis(hideX)}
        <YAxis width={yW} tick={axisTick()} tickLine={false} axisLine={false} tickFormatter={fmtAxis} domain={dom(lo, hi, isPct)} allowDataOverflow={lo != null || hi != null} />
        <Tooltip {...tooltipProps()} formatter={(v) => [f(v), dataKey === 'value' ? title : title2]} />
        {withTarget ? refT(f) : null}
        {kind === 'line' ? (
          <Line {...chartAnim()} dataKey={dataKey} stroke={color} strokeWidth={2} dot={{ r: 3 }} connectNulls={false}>
            {c.labels ? <LabelList dataKey={dataKey} {...labelProps} formatter={(v) => (v == null ? '' : nb(f(v)))} /> : null}
          </Line>
        ) : kind === 'area' ? (
          <Area {...chartAnim()} dataKey={dataKey} stroke={color} fill={color} fillOpacity={0.2} connectNulls={false}>
            {c.labels ? <LabelList dataKey={dataKey} {...labelProps} formatter={(v) => (v == null ? '' : nb(f(v)))} /> : null}
          </Area>
        ) : (
          <Bar {...chartAnim()} dataKey={dataKey} fill={CELL_BAR_FILL} radius={[3, 3, 0, 0]} maxBarSize={40}>
            {rows.map(x => {
              const col = withTarget ? fillOf(x) : color;
              return <Cell key={x.key || '_'} fill={col} fillOpacity={opOf(x, 0.4)} stroke={col} />;
            })}
            {c.labels ? <LabelList dataKey={dataKey} {...labelProps} formatter={(v) => (v == null ? '' : nb(f(v)))} /> : null}
          </Bar>
        )}
      </ChartOf>
    </ResponsiveContainer>
  );
  if (!two && hz) {
    /* 📊 22/12 แท่งนอน (เดี่ยว) — ลำดับแถวเดิม (แถวแรกอยู่บนสุด) · สี/เป้า/ป้ายค่าเหมือนแท่งตั้ง */
    return (
      <ResponsiveContainer width="100%" height={chartH || Math.max(h, rows.length * 30 + 50)}>
        <BarChart data={rows} layout="vertical" margin={c.labels ? { ...CHART_MARGIN, right: 48 } : CHART_MARGIN} {...click}>
          <CartesianGrid stroke="var(--border)" horizontal={false} />
          <XAxis type="number" tick={axisTick()} tickLine={false} axisLine={false} tickFormatter={fmtAxis} domain={dom(yLo, yHi, pct)} allowDataOverflow={yLo != null || yHi != null} />
          <YAxis type="category" dataKey="label" width="auto" interval={0} tick={axisTick()} tickLine={false} axisLine={{ stroke: 'var(--border2)' }} />
          <Tooltip {...tooltipProps()} formatter={(v) => [fmt(v), title]} />
          {refT(fmt)}
          <Bar {...chartAnim()} dataKey="value" fill={CELL_BAR_FILL} radius={[0, 3, 3, 0]} maxBarSize={26}>
            {rows.map(x => { const col = fillOf(x); return <Cell key={x.key || '_'} fill={col} fillOpacity={opOf(x, 0.4)} stroke={col} />; })}
            {c.labels ? <LabelList dataKey="value" {...labelProps} position="right" /> : null}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    );
  }
  if (!two) return one('value', fmt, pct, false, yLo, yHi, true, 'var(--accent)');
  return (
    <div>
      <div style={{ ...muted, fontWeight: 700 }}>{withUnit(title, unit)}</div>
      {one('value', fmt, pct, true, yLo, yHi, true, 'var(--accent)')}
      <div style={{ ...muted, fontWeight: 700, marginTop: 4 }}>{withUnit(title2, r.unit2 ? tr(r.unit2) : '')}</div>
      {one('value2', fmt2, r.unit2 === '%', false, null, null, false, 'var(--blue)')}
    </div>
  );
}
