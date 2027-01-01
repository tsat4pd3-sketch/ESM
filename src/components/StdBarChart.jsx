/* ══ 📊 กราฟแท่งมาตรฐาน (2026-11-28 · คำสั่ง user "มาตรฐานกราฟแท่งใช้แบบนี้ · ขยายผลกราฟแท่ง" — ต้นแบบจากระบบ Core) ══
   หน้าตา: ชื่อกราฟซ้าย · คำอธิบาย (legend) ขวาบน = กล่องสี + ชื่อชุด · เส้นประแดง + ชื่อเกณฑ์
   · ชื่อแกน Y อยู่เหนือหัวแกน · ขีดแกน 0/25/50/75/100 (ไม่ใส่หน่วยที่ขีด — หน่วยอยู่ในชื่อแกน)
   · แท่ง = สีโปร่ง + ขอบสีทึบ · ค่าบนหัวแท่ง (มีหน่วย) · ตัวเลขประกอบกลางแท่ง (`inner` เช่น "34 ใบ")
   · เส้นเป้า = เส้นประแดง เต็มความกว้าง ป้าย "Target xx%" ชิดขวาเหนือเส้น
   · ค่า `null` = ไม่มีข้อมูล ⇒ ไม่วาดแท่ง ไม่มีป้าย (ห้ามโชว์ 0 แทน "ไม่มี")
   ใช้กับกราฟแท่งใหม่ทุกตัว · พาเรโตยังใช้ `<ParetoChart>` (กติกาต่างกัน) */
import { Bar, BarChart, CartesianGrid, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { axisTick, tooltipProps } from '../utils/chartAxis';
import { chartAnim } from '../utils/motion';

const fmt = (v, digits) => (v == null ? '' : Number(v).toFixed(digits));

/** ป้ายแกน X ยาวเกินช่องแท่ง = ตัดท้าย "…" + ชี้เมาส์เห็นชื่อเต็ม (07/12 · user "XXX.... เมื่อเอาเม้าส์ชี้แสดงรายการ")
 *  ความกว้างต่อช่อง = ความกว้างแกน ÷ จำนวนแท่ง · ป้ายที่พอดีช่องอยู่แล้ว = เหมือนเดิมเป๊ะ */
export function fitTickLabel(text, slotPx, fontSize) {
  const s = String(text ?? '');
  const max = Math.max(3, Math.floor((slotPx - 2) / (fontSize * 0.55)));
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}
/* 📱 มือถือ/แท็บเล็ต (1/1/70): เดากว้างจากจำนวนตัวอักษรทำให้ "ม.ค." กลายเป็น "ม.…" ทั้ง 12 เดือน ⇒ วัดความกว้างจริง พอดีช่อง = โชว์เต็ม
   จอคอมใช้กติกาเดิม */
let ctx2d = null;
function fitsSmallScreen(text, slotPx, fontSize) {
  if (typeof window === 'undefined' || !window.matchMedia?.('(max-width:1024px)').matches) return false;
  ctx2d = ctx2d || document.createElement('canvas').getContext('2d');
  if (!ctx2d) return false;
  ctx2d.font = `${fontSize}px ${getComputedStyle(document.body).fontFamily}`;
  return ctx2d.measureText(text).width <= slotPx;
}
export function FitTick({ x, y, payload, width, visibleTicksCount, gap = 0 }) {
  const t = axisTick();
  const full = String(payload?.value ?? '');
  const slot = (width || 0) / Math.max(1, visibleTicksCount || 1) - gap;
  const label = fitsSmallScreen(full, slot, t.fontSize) ? full : fitTickLabel(full, slot, t.fontSize);
  return (
    <text x={x} y={y + 12} textAnchor="middle" fill={t.fill} fontSize={t.fontSize} data-tip={label !== full ? full : undefined}>{label}</text>
  );
}

/**
 * @param {{ title: string, data: {name:string, value:number|null, inner?:string}[], color: string,
 *   seriesLabel: string, unit?: string, digits?: number, yMax?: number, yTicks?: number[], yTitle?: string,
 *   targets?: {value:number, label?:string, legend?:string}[], height?: number, tooltipName?: string }} p
 */
/** `stackLegend` (08/12): หัวกราฟ 3 บรรทัดตายตัว — ชื่อ / legend (บรรทัดเดียว ตัด …) / หน่วยแกน Y (ว่างก็จองที่)
 *  ใช้เมื่อวางหลายกราฟเรียงกันแล้วต้องให้ "ฐานแกน X ตรงกัน" (legend ที่ห่อบรรทัดไม่เท่ากันจะดันพื้นที่กราฟลงคนละระดับ) */
export default function StdBarChart({ title, data, color, seriesLabel, unit = '', digits = 2, yMax, yTicks, yTitle, targets = [], height = 240, tooltipName, stackLegend = false }) {
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: '14px 16px 8px' }}>
      <div style={stackLegend ? { display: 'grid', gap: 6 } : { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', ...(stackLegend ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } : null) }}>{title}</span>
        <span style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: stackLegend ? 'nowrap' : 'wrap', overflow: stackLegend ? 'hidden' : undefined, minHeight: stackLegend ? 16 : undefined, fontSize: 12, color: 'var(--text2)' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {/* กล่องสีเหมือนแท่ง: ขอบทึบ + พื้นสีเดียวกันโปร่ง (ไม่ใช้ color-mix — จอ TV Chromium 94) */}
            <span aria-hidden="true" style={{ position: 'relative', width: 12, height: 12, borderRadius: 3, border: `1.5px solid ${color}`, flexShrink: 0, overflow: 'hidden' }}>
              <span style={{ position: 'absolute', inset: 0, background: color, opacity: 0.22 }} />
            </span>
            {seriesLabel}
          </span>
          {targets.map((t, i) => (
            <span key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span aria-hidden="true" style={{ width: 16, borderTop: '2px dashed var(--red)' }} />
              {t.legend || t.label}
            </span>
          ))}
        </span>
      </div>
      {(yTitle || stackLegend) && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8, minHeight: 15 }}>{yTitle || ''}</div>}
      <ResponsiveContainer width="100%" height={height}>
        <BarChart data={data} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" tick={<FitTick />} interval={0} tickLine={false} axisLine={{ stroke: 'var(--border2)' }} />
          <YAxis width="auto" domain={[0, yMax ?? 'auto']} ticks={yTicks} tick={axisTick()} tickLine={false} axisLine={false} />
          <Tooltip {...tooltipProps()} cursor={{ fill: 'var(--accent-dim)' }}
            formatter={(v, _k, it) => [v == null ? '-' : `${fmt(v, digits)}${unit}${it.payload.inner ? ` · ${it.payload.inner}` : ''}`, tooltipName || seriesLabel]} />
          {targets.map((t, i) => (
            <ReferenceLine key={i} y={t.value} stroke="var(--red)" strokeWidth={2} strokeDasharray="6 4" ifOverflow="extendDomain"
              label={{ value: t.label || `Target ${fmt(t.value, digits)}${unit}`, position: 'insideBottomRight', fill: 'var(--red)', fontSize: 12 }} />
          ))}
          <Bar {...chartAnim()} dataKey="value" fill={color} fillOpacity={0.22} stroke={color} strokeWidth={1.5} radius={[4, 4, 0, 0]} maxBarSize={46}>
            <LabelList dataKey="value" position="top" formatter={(v) => (v == null ? '' : `${fmt(v, digits)}${unit}`)} style={{ fill: 'var(--text)', fontSize: 12 }} />
            <LabelList dataKey="inner" position="center" style={{ fill: 'var(--text)', fontSize: 12 }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
