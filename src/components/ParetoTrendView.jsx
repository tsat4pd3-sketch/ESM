import { useState, useMemo } from 'react';
import { ResponsiveContainer, ComposedChart, Bar, Cell, Line, XAxis, YAxis, CartesianGrid, Tooltip } from 'recharts';
import Segmented from './Segmented';
import { tr } from '../utils/i18n';
import { chartAnim } from '../utils/motion';
import { CELL_BAR_FILL, tooltipProps, axisTick, CHART_MARGIN, axisUnitLabel, axisUnitTop } from '../utils/chartAxis';
import { trendSeries, trendDirection, MIN_POINTS, MIN_ACTIVE, FLAT_PCT } from '../utils/paretoTrend';

/* ══ 📈 แท็บ "แนวโน้ม" ในหน้าต่างเจาะลึกของพาเรโต (2026-12-21 · คำสั่ง user) ═══════════════════
   ทีมงานกดแท่งพาเรโตแล้วอยากรู้ว่า "เรื่องนี้แต่ละเดือนลดลงหรือเพิ่มขึ้น"
   • ข้อมูล = แถวของเรื่องที่เจาะ (`recs`) ในช่วงของแถบเวลาบนหน้า — ไม่ดึงข้อมูลเพิ่ม
   • ขนาดแท่งตั้งต้น = ของแถบเวลา (ปี = รายเดือน) · กดเปลี่ยน วัน/สัปดาห์/เดือน ได้ในแท็บนี้
   • สูตรรายถัง/ทิศทางอยู่ `utils/paretoTrend.js` ที่เดียว — ถังที่ช่วงครอบไม่เต็ม วาดจาง ไม่นับทิศทาง
   ═══════════════════════════════════════════════════════════════════════════════════════ */

const SCALE_OPTS = [
  { value: 'day', label: 'วัน' },
  { value: 'week', label: 'สัปดาห์' },
  { value: 'month', label: 'เดือน' },
];
const fmt = (n) => Math.round(n).toLocaleString('en-US');
const DIR_META = {
  up:      { color: 'var(--red)',   bg: 'var(--red-dim)',   line: 'var(--red-line)',   icon: '▲', text: 'เพิ่มขึ้น' },
  down:    { color: 'var(--green)', bg: 'var(--green-dim)', line: 'var(--green-line)', icon: '▼', text: 'ลดลง' },
  flat:    { color: 'var(--text2)', bg: 'var(--bg3)',       line: 'var(--border2)',    icon: '■', text: 'ทรงตัว' },
  unknown: { color: 'var(--amber)', bg: 'var(--amber-dim)', line: 'var(--amber-line)', icon: '?', text: 'ยังบอกทิศทางไม่ได้' },
};
const SCALE_WORD = { day: 'วัน', week: 'สัปดาห์', month: 'เดือน' };

export default function ParetoTrendView({ recs = [], range, money = false, unit, dataFrom = null, qtyUnit = unit, hasMoney = false }) {
  const [scale, setScale] = useState(() => (SCALE_OPTS.some(o => o.value === range?.scale) ? range.scale : 'month'));
  const valOf = useMemo(() => (money
    ? (r) => (r.baht == null ? null : Number(r.baht) || 0)
    : (r) => Number(r.value) || 0), [money]);
  const series = useMemo(() => trendSeries(recs, { from: range?.from, to: range?.to, scale, valOf, dataFrom }),
    [recs, range?.from, range?.to, scale, valOf, dataFrom]);
  const dir = useMemo(() => trendDirection(series.rows), [series]);
  const data = useMemo(() => series.rows.map(r => ({ ...r, fit: dir.fit.has(r.key) ? dir.fit.get(r.key) : null })), [series, dir]);
  const partialN = series.rows.filter(r => r.partial).length;
  const meta = DIR_META[dir.dir];
  const word = tr(SCALE_WORD[scale]);
  const unitTop = axisUnitTop(11);

  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginBottom: 10 }}>
        <Segmented value={scale} onChange={setScale} options={SCALE_OPTS} label={tr('แท่งละ')} size="sm" />
        <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
          {tr('แท่งละ 1')} {word} · {tr('ช่วงตามแถบเวลาของหน้า')} {range?.from} – {range?.to}
        </span>
      </div>

      {/* ผลสรุปทิศทาง — ป้ายใหญ่อ่านจบในตาเดียว */}
      <div style={{ background: meta.bg, border: `1px solid ${meta.line}`, borderRadius: 'var(--r-md)', padding: '9px 12px', marginBottom: 10 }}>
        <div style={{ fontSize: 15, fontWeight: 800, color: meta.color }}>
          {meta.icon} {tr(meta.text)}
          {dir.active === 0 && dir.dir === 'flat' && <span style={{ fontSize: 13, marginLeft: 8 }}>{tr('— ไม่เกิดเลย')}</span>}
          {/* % = เทียบค่าต้นเส้นแนวโน้ม (22/12 · ลดได้ไม่เกิน −100%) · ต้นเส้น 0 = หารไม่ได้ เขียนเป็นคำ */}
          {dir.dir !== 'unknown' && dir.active > 0 && (
            <span style={{ fontSize: 13, marginLeft: 8 }}>
              {dir.pctFromStart == null ? tr('(เริ่มจากไม่เกิดเลย)')
                : `${dir.pctFromStart > 0 ? '+' : ''}${dir.pctFromStart.toFixed(0)}%`}
            </span>
          )}
        </div>
        <div style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 3, lineHeight: 1.6 }}>
          {dir.reason === 'sparse' ? (
            <>{tr('เรื่องนี้เกิดแค่')} {dir.active} {word} {tr('จาก')} {dir.n} {word}{tr('ที่ข้อมูลครบ — ต้องเกิดอย่างน้อย')} {MIN_ACTIVE} {word} {tr('จึงจะบอกทิศทางได้')}</>
          ) : dir.dir === 'unknown' ? (
            <>{tr('มี')}{word}{tr('ที่ข้อมูลครบเต็มช่วงแค่')} {dir.n} {word} — {tr('ต้องมีอย่างน้อย')} {MIN_POINTS} {word}{' '}
              {tr('(เลือกช่วงกว้างขึ้นที่แถบเวลาของหน้า เช่น "ปี" หรือ "ทั้งหมด" หรือเปลี่ยนเป็นแท่งที่เล็กลง)')}</>
          ) : dir.active === 0 ? (
            <>{tr('ไม่เกิดเรื่องนี้เลยใน')} {dir.n} {word}{tr('ที่ข้อมูลครบ')}</>
          ) : (
            <>{tr('เส้นแนวโน้ม (เส้นประ) จาก')} {dir.n} {word}{tr('ที่ข้อมูลครบ')} · {tr('ต้นเส้น')} {fmt(dir.fitStart)} → {tr('ปลายเส้น')} {fmt(dir.fitEnd)} {unit}/{word}
              {' · '}{tr('เฉลี่ย')} {fmt(dir.mean)} {unit}/{word}
              {' · '}{tr('เปลี่ยน')} {dir.slope > 0 ? '+' : ''}{fmt(dir.slope)} {unit}/{word}
              {' · '}{tr('ขยับไม่ถึง')} ±{FLAT_PCT}% {tr('ของค่าเฉลี่ย = ทรงตัว')}</>
          )}
          {series.noDataBefore && (
            <div style={{ color: 'var(--muted)' }}>
              {tr('ก่อน')} {series.noDataBefore} {tr('ยังไม่มีข้อมูลในพาเรโตนี้เลย (ทุกประเภท) — ไม่แสดง ไม่นับเป็น 0')}
            </div>
          )}
          {partialN > 0 && (
            <div style={{ color: 'var(--muted)' }}>
              {tr('แท่งจาง =')} {word}{tr('ที่ช่วงที่เลือกครอบไม่เต็ม (เช่นเดือนที่ยังไม่จบ) — แสดงไว้แต่ไม่นับทิศทาง')} ({partialN} {tr('แท่ง')})
            </div>
          )}
          {series.outside.count > 0 && (
            <div style={{ color: 'var(--amber)' }}>
              {tr('ไม่มีวันที่/อยู่นอกช่วง')} {series.outside.count} {tr('รายการ')} ({fmt(series.outside.value)} {unit}) — {tr('ไม่อยู่ในกราฟ')}
            </div>
          )}
          {series.skipped > 0 && (
            <div style={{ color: 'var(--amber)' }}>
              {tr('ตีมูลค่าไม่ได้')} {series.skipped} {tr('รายการ')} — {tr('ไม่อยู่ในกราฟบาท')}
            </div>
          )}
        </div>
      </div>

      <div style={{ height: 240 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ ...CHART_MARGIN, top: unitTop }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis dataKey="label" tick={axisTick()} interval="preserveStartEnd" minTickGap={8} />
            <YAxis width="auto" tick={axisTick()} allowDecimals={false} label={axisUnitLabel(unit)} />
            <Tooltip {...tooltipProps()}
              formatter={(v, name, p) => (name === 'fit'
                ? [`${fmt(v)} ${unit}`, tr('เส้นแนวโน้ม')]
                : [`${fmt(v)} ${unit} · ${p?.payload?.count || 0} ${tr('ครั้ง')}${p?.payload?.partial ? ` (${tr('ไม่เต็มช่วง')})` : ''}`, tr('ยอด')])} />
            <Bar {...chartAnim()} dataKey="value" fill={CELL_BAR_FILL} radius={[3, 3, 0, 0]} maxBarSize={48}>
              {data.map(r => <Cell key={r.key} fill="var(--accent)" fillOpacity={r.partial ? 0.35 : 0.9} />)}
            </Bar>
            <Line {...chartAnim()} dataKey="fit" stroke={meta.color} strokeWidth={2} strokeDasharray="6 4" dot={false} connectNulls={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* 📋 สรุปรายถัง — ขนาดเดียวกับแท่ง (เลือกเดือน = แถวละเดือน) แทนรายการดิบรายวัน (22/12 · คำสั่ง user)
          เรียงตามเวลาเหมือนแกนกราฟ · ถังไม่เต็มติดป้าย · บาทที่ตีไม่ได้เขียนบอก ห้ามนับเป็น 0 */}
      <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text2)', margin: '14px 0 7px', paddingBottom: 5, borderBottom: '1px solid var(--border)' }}>
        {tr('สรุปราย')}{word} ({series.rows.length})
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={tbl}>
          <thead>
            <tr style={{ color: 'var(--muted)', borderBottom: '1px solid var(--border)' }}>
              <th style={thL}>{word}</th>
              <th style={thR}>{qtyUnit}</th>
              {hasMoney && <th style={thR}>{tr('บาท')}</th>}
              <th style={thR}>{tr('ครั้ง')}</th>
              <th style={thR}>{tr('เทียบช่วงก่อน')}</th>
            </tr>
          </thead>
          <tbody>
            {series.rows.map((r, i) => {
              const prev = i > 0 ? series.rows[i - 1] : null;
              // เทียบได้เฉพาะเมื่อทั้ง 2 ถังเต็ม — เดือนครึ่งเดียว/ยังไม่จบ เทียบกับเดือนเต็มแล้วเลขหลอกตา
              const dv = prev && !prev.partial && !r.partial ? r.qty - prev.qty : null;
              return (
                <tr key={r.key} style={{ borderBottom: '1px solid var(--border2)', color: r.partial ? 'var(--muted)' : 'var(--text)' }}>
                  <td style={tdL}>{r.label}{r.partial && <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 6 }}>({tr('ไม่เต็มช่วง')})</span>}</td>
                  <td style={{ ...tdR, fontWeight: 700 }}>{fmt(r.qty)}</td>
                  {hasMoney && <td style={tdR}>{fmt(r.baht)}{r.unpriced > 0 && <span style={{ fontSize: 11, color: 'var(--amber)', marginLeft: 5 }}>+{r.unpriced} {tr('รายการตีมูลค่าไม่ได้')}</span>}</td>}
                  <td style={tdR}>{fmt(r.recs)}</td>
                  <td style={{ ...tdR, color: dv == null || dv === 0 ? 'var(--muted)' : dv > 0 ? 'var(--red)' : 'var(--green)' }}>
                    {dv == null ? '—' : `${dv > 0 ? '▲ +' : dv < 0 ? '▼ ' : ''}${fmt(dv)}`}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const tbl = { width: '100%', borderCollapse: 'collapse', fontSize: 12.5, minWidth: 420, fontVariantNumeric: 'tabular-nums' };
// index.css มี `th { text-align: left }` ⇒ สั่ง textAlign ที่ th เอง (กับดักเดียวกับ ParetoAbcChart)
const thL = { textAlign: 'left', padding: '5px 7px', fontWeight: 700 };
const thR = { textAlign: 'right', padding: '5px 7px', fontWeight: 700 };
const tdL = { textAlign: 'left', padding: '6px 7px' };
const tdR = { textAlign: 'right', padding: '6px 7px', whiteSpace: 'nowrap' };
