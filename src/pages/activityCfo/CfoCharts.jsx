/* ══ 🌍 CFO → ชิ้นส่วนกราฟของ Dashboard (29/11 · user "ปรับให้ดูมืออาชีพ" — แบบเว็บเดิม core-activity) ══════════════════
   · KpiCard = การ์ด Total / Scope: ตัวเลขใหญ่ + ป้าย ▲▼ % เทียบปีเทียบ + วงสัดส่วนในยอดรวม
   · MonthlyCharts = 2 กราฟซ้อนแกน X เดียวกัน (ห้ามแกน Y 2 ข้าง · UI §6.19 / ด่าน no-dual-y-axis):
       ① แท่งรายเดือน ปีเทียบ (เทา) คู่ ปีนี้ (สี Scope) ซ้อนตาม Scope  ② เส้นสะสม ปีนี้ / ปีเทียบ / เป้า
     ล็อกความกว้างแกน Y ทั้ง 2 ใบเท่ากัน (`alignedYWidth`) + ใบเส้นใช้ ComposedChart (จุดอยู่กลางช่องเดือนแบบแท่ง) ⇒ คอลัมน์เดือนตรงกันเป๊ะ
   · สีจาก token เท่านั้น: Scope 1 เขียว · Scope 2 น้ำเงิน · Scope 3 เหลือง · ปีเทียบ = muted โปร่ง · เป้า = เส้นประแดง */
import { Bar, BarChart, CartesianGrid, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { alignedYWidth, axisTick, fmtAxis, tooltipProps } from '../../utils/chartAxis';
import { chartAnim } from '../../utils/motion';
import { tr } from '../../utils/i18n';
import { SCOPE_COLOR } from './labels.js';
const nf = new Intl.NumberFormat('en-US', { minimumFractionDigits: 4, maximumFractionDigits: 4 });   // CFO = ทศนิยม 4 ตำแหน่ง
const n0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });   // ป้ายบนแท่ง/จุด = จำนวนเต็ม (อ่านง่าย · ค่าเต็มอยู่ใน tooltip/ตาราง)
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)' };

/** วงสัดส่วน (SVG ล้วน · ไม่ใช้ color-mix — จอ TV Chromium 94) */
function Donut({ share, color, label }) {
  const r = 15; const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, share ?? 0));
  return (
    <svg width="40" height="40" viewBox="0 0 40 40" aria-hidden="true" style={{ flexShrink: 0 }}>
      <circle cx="20" cy="20" r={r} fill="none" stroke="var(--bg3)" strokeWidth="6" />
      {p > 0 && <circle cx="20" cy="20" r={r} fill="none" stroke={color} strokeWidth="6" strokeDasharray={`${p * c} ${c}`} transform="rotate(-90 20 20)" strokeLinecap="butt" />}
      {label && <text x="20" y="23.5" textAnchor="middle" fontSize="9" fontWeight="700" fill="var(--text2)">{label}</text>}
    </svg>
  );
}

/** การ์ด KPI · change = % เทียบปีเทียบ (null = ไม่มีปีเทียบ) · ลดลง = ดี (เขียว) · เพิ่มขึ้น = แดง */
export function KpiCard({ title, value, color, share, change, note, ring }) {
  const up = change != null && change > 0;
  const tone = change == null ? 'muted' : up ? 'red' : 'green';
  return (
    <div style={{ ...card, padding: '8px 12px', display: 'flex', alignItems: 'center', gap: 10, borderLeft: `3px solid ${color}` }}>
      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
        <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text2)' }}>{title}</div>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 19, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums', lineHeight: 1.15 }}>{value}</span>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>tCO₂e</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', fontSize: 11, color: 'var(--text2)' }}>
          {change != null && (
            <span style={{ fontWeight: 700, padding: '0 6px', borderRadius: 999, background: `var(--${tone}-dim)`, color: `var(--${tone})`, border: `1px solid var(--${tone})`, whiteSpace: 'nowrap' }}>
              {up ? '▲' : change < 0 ? '▼' : '='} {tr(up ? 'เพิ่มขึ้น' : change < 0 ? 'ลดลง' : 'เท่าเดิม')} {Math.abs(change).toFixed(2)}%
            </span>
          )}
          <span>{note}</span>
        </div>
      </div>
      <Donut share={share} color={color} label={ring} />
    </div>
  );
}

const Legend = ({ items }) => (
  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 14px', fontSize: 12, color: 'var(--text2)', alignItems: 'center' }}>
    {items.map((it) => (
      <span key={it.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: it.head ? 700 : 400 }}>
        {it.head ? null : it.line
          ? <span aria-hidden="true" style={{ width: 18, borderTop: `2.5px ${it.dash ? 'dashed' : 'solid'} ${it.color}` }} />
          : (
            <span aria-hidden="true" style={{ position: 'relative', width: 12, height: 12, borderRadius: 3, border: `1.5px solid ${it.color}`, overflow: 'hidden' }}>
              <span style={{ position: 'absolute', inset: 0, background: it.color, opacity: it.opacity ?? 0.3 }} />
            </span>
          )}
        {it.label}
      </span>
    ))}
  </div>
);

/**
 * @param {{ months: any[], cum: any[], scopes: number[], mLabels: string[], curLabel: string, cmpLabel: string, target: number, hasBase: boolean, height?: number }} p
 *   scopes = Scope ที่แสดง ([1,2,3] หรือ [n])
 */
export function MonthlyCharts({ months, cum, scopes, mLabels, curLabel, cmpLabel, target, hasBase, height = 260 }) {
  const bars = months.map((m, i) => {
    const row = { name: mLabels[i] };
    let cur = 0; let was = 0;
    for (const n of scopes) {
      row[`c${n}`] = m.total == null ? null : m.scopes[n - 1];
      row[`b${n}`] = m.base == null ? null : m.baseScopes[n - 1];
      cur += m.scopes[n - 1]; was += m.baseScopes[n - 1];
    }
    row.curT = m.total == null ? null : Math.round(cur * 10) / 10;
    row.baseT = m.base == null ? null : Math.round(was * 10) / 10;
    return row;
  });
  const lines = cum.map((c, i) => ({ name: mLabels[i], ...c }));
  const barMax = Math.max(0, ...bars.flatMap(b => [b.curT || 0, b.baseT || 0]));
  const lineMax = Math.max(0, ...lines.flatMap(l => [l.cur || 0, l.base || 0, l.target || 0]));
  const yW = alignedYWidth([fmtAxis(barMax), fmtAxis(lineMax)]);
  const lastCur = [...lines].reverse().find(l => l.cur != null);
  const fmtTip = (v) => (v == null ? '-' : nf.format(v));
  const legend = [
    ...(hasBase ? [{ head: true, label: cmpLabel }, ...scopes.map(n => ({ label: `Scope ${n}`, color: 'var(--muted)', opacity: 0.15 + 0.15 * n }))] : []),
    { head: true, label: curLabel }, ...scopes.map(n => ({ label: `Scope ${n}`, color: SCOPE_COLOR[n - 1] })),
  ];
  return (
    <div style={{ ...card, padding: '14px 16px 8px', display: 'flex', flexDirection: 'column', gap: 6, flexShrink: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{tr('การปล่อยรายเดือน')} <span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 12 }}>(tCO₂e)</span></span>
        <Legend items={legend} />
      </div>
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={bars} margin={{ top: 18, right: 12, left: 4, bottom: 0 }} barGap={2} barCategoryGap="18%">
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="name" tick={axisTick()} axisLine={{ stroke: 'var(--border)' }} tickLine={false} />
          <YAxis width={yW} tick={axisTick()} tickFormatter={fmtAxis} axisLine={false} tickLine={false} />
          <Tooltip {...tooltipProps()} formatter={(v, k) => [fmtTip(v), k]} />
          {hasBase && scopes.map((n, i) => (
            <Bar key={`b${n}`} dataKey={`b${n}`} name={`${cmpLabel} · Scope ${n}`} stackId="base" fill="var(--muted)" fillOpacity={0.15 + 0.15 * n} stroke="var(--muted)" strokeWidth={1} {...chartAnim()}>
              {i === scopes.length - 1 && <LabelList dataKey="baseT" position="top" formatter={(v) => (v == null ? '' : n0.format(v))} style={{ fontSize: 11, fill: 'var(--muted)' }} />}
            </Bar>
          ))}
          {scopes.map((n, i) => (
            <Bar key={`c${n}`} dataKey={`c${n}`} name={`${curLabel} · Scope ${n}`} stackId="cur" fill={SCOPE_COLOR[n - 1]} fillOpacity={0.35} stroke={SCOPE_COLOR[n - 1]} strokeWidth={1} {...chartAnim()}>
              {i === scopes.length - 1 && <LabelList dataKey="curT" position="top" formatter={(v) => (v == null ? '' : n0.format(v))} style={{ fontSize: 11, fontWeight: 700, fill: 'var(--text)' }} />}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', alignItems: 'center', marginTop: 4 }}>
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{tr('ยอดสะสม')} <span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 12 }}>(tCO₂e)</span></span>
        <Legend items={[
          { line: true, label: `${curLabel} (${tr('สะสม')})`, color: 'var(--green)' },
          ...(hasBase ? [{ line: true, label: `${cmpLabel} (${tr('สะสม')})`, color: 'var(--text2)' }, { line: true, dash: true, label: `${tr('เป้าหมาย')} (−${target}%)`, color: 'var(--red)' }] : []),
        ]} />
      </div>
      <ResponsiveContainer width="100%" height={Math.round(height * 0.62)}>
        <ComposedChart data={lines} margin={{ top: 18, right: 12, left: 4, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--border)" />
          <XAxis dataKey="name" scale="band" tick={axisTick()} axisLine={{ stroke: 'var(--border)' }} tickLine={false} />
          <YAxis width={yW} tick={axisTick()} tickFormatter={fmtAxis} axisLine={false} tickLine={false} />
          <Tooltip {...tooltipProps()} formatter={(v, k) => [fmtTip(v), k]} />
          {hasBase && <Line dataKey="target" name={tr('เป้าหมาย')} stroke="var(--red)" strokeWidth={2} strokeDasharray="6 4" dot={false} {...chartAnim()} />}
          {hasBase && <Line dataKey="base" name={cmpLabel} stroke="var(--text2)" strokeWidth={2} dot={{ r: 2.5 }} {...chartAnim()} />}
          <Line dataKey="cur" name={curLabel} stroke="var(--green)" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} {...chartAnim()}>
            <LabelList dataKey="cur" position="top" formatter={(v) => (v == null ? '' : n0.format(v))} style={{ fontSize: 11, fontWeight: 700, fill: 'var(--green)' }} />
          </Line>
        </ComposedChart>
      </ResponsiveContainer>
      {lastCur && hasBase && (
        <div style={{ fontSize: 12, color: 'var(--text2)', textAlign: 'right' }}>
          {tr('สะสมถึง')} {lastCur.name}: <b style={{ color: 'var(--text)' }}>{nf.format(lastCur.cur)}</b> · {cmpLabel} {nf.format(lastCur.base)} · {tr('เป้า')} {nf.format(lastCur.target)}
          {' · '}<b style={{ color: lastCur.cur > lastCur.target ? 'var(--red)' : 'var(--green)' }}>{tr(lastCur.cur > lastCur.target ? 'เกินเป้า' : 'อยู่ในเป้า')}</b>
        </div>
      )}
    </div>
  );
}
