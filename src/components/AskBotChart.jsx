/* 📊 กราฟในคำตอบแชท (21/12 · ต้นแบบ: ค้นปัญหา downtime แท่งละเดือน · ครั้ง + นาที)
   ตัวเลขทุกแท่งมาจาก `chart.bars` ที่เครื่องมือคิดจากแถวจริง (`dtMonthly` · src/utils/askBot.js) — ไฟล์นี้วาดอย่างเดียว
   🔴 ห้ามแกน Y 2 ข้าง (UI §6.19) ⇒ ซีรีส์ละ 1 กราฟ ซ้อนแกน X เดียวกัน + ล็อกความกว้างแกน Y เท่ากัน (`alignedYWidth`)
   📄 docs/modules/askbot.md §กราฟ */
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, LabelList } from 'recharts'
import { tooltipProps, axisTick, fmtAxis, CHART_MARGIN, alignedYWidth } from '../utils/chartAxis'
import { tr } from '../utils/i18n'
import { chartAnim } from '../utils/motion'

const COLORS = ['var(--accent)', 'var(--amber)']
const fmtN = (v) => (v ? Math.round(v).toLocaleString('en-US') : '')

export default function AskBotChart({ chart }) {
  const bars = chart?.bars || []
  const series = chart?.series || []
  if (!bars.length || !series.length) return null
  /* ป้ายแกน X: ปีเดียวกันทั้งช่วง = เหลือแค่ชื่อเดือน (ปีอยู่ในหัวคำตอบแล้ว) · ข้ามปี = เต็ม "ม.ค. 70" */
  const oneYear = new Set(bars.map(b => String(b.key).slice(0, 4))).size === 1
  const xTick = (v) => (oneYear ? String(v).split(' ')[0] : String(v))
  const yw = alignedYWidth(series.flatMap(s => bars.map(b => fmtAxis(b[s.key]))))
  return (
    <div style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 4 }}>
      {series.map((s, i) => {
        const last = i === series.length - 1
        return (
          <div key={s.key}>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', fontWeight: 700 }}>{tr(s.label)} ({tr(s.unit)})</div>
            <div style={{ width: '100%', height: last ? 118 : 96 }}>
              <ResponsiveContainer>
                <BarChart data={bars} margin={{ ...CHART_MARGIN, top: 14 }}>
                  <CartesianGrid vertical={false} stroke="var(--border)" />
                  <XAxis dataKey="label" tickFormatter={xTick} tick={last ? axisTick() : false} height={last ? 22 : 4} interval={0} tickLine={false} />
                  <YAxis width={yw} tick={axisTick()} tickFormatter={fmtAxis} allowDecimals={false} />
                  <Tooltip {...tooltipProps()} formatter={(v) => [`${Math.round(v).toLocaleString('en-US')} ${tr(s.unit)}`, tr(s.label)]} />
                  <Bar {...chartAnim()} dataKey={s.key} fill={COLORS[i % COLORS.length]}>
                    <LabelList dataKey={s.key} position="top" formatter={fmtN} style={{ fontSize: 11, fill: 'var(--text)' }} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )
      })}
    </div>
  )
}
