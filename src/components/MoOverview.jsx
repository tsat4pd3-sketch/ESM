/* ══ 📊 MoOverview — แท็บ "ภาพรวม" ของ /mtn-repair : งานซ่อมของแต่ละหน่วยงาน (2026-12-30 · คำสั่ง user) ══
   **ดูอย่างเดียว** (UI §6.73) — กดตัวเลขขั้น = ไปหน้ารายการที่กรองหน่วย + ขั้นนั้นให้แล้ว ไม่มีปุ่มทำรายการ
   · ตัวเลขทุกตัวจาก `utils/moOverview.js` · ขอบเขตสิทธิ์ (`inScope`) เป็นตัวเดียวกับหน้ารายการ
   · "ค้าง" = ณ ตอนนี้ (ใบที่หน้าแม่โหลดไว้แล้ว ไม่ยิงซ้ำ) · "แจ้ง/ปิด" = ในช่วงที่เลือก ดึงเฉพาะคอลัมน์ที่ใช้นับ
   · ช่วงเวลาใช้ `?ofrom=&oto=` แยกจากหน้ารายการ — เลือก "เดือนก่อน" ที่นี่ต้องไม่ไปซ่อนใบค้างที่รายการ */
import { useEffect, useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { supabaseDR } from '../supabaseClient';
import StdOverview from './StdOverview';
import TimeRangeBar from './TimeRangeBar';
import NoticeBar from './NoticeBar';
import InfoMore from './InfoMore';
import { RegTable, regTh, regTd } from './RegistryTable';
import { FitTick } from './StdBarChart';
import useTimeRange from '../utils/useTimeRange';
import useLang from '../utils/useLang';
import { fetchAllPages } from '../utils/fetchByIds';
import { addDaysStr } from '../utils/workDate';
import { axisTick, tooltipProps } from '../utils/chartAxis';
import { chartAnim } from '../utils/motion';
import { isMoOpen, MO_VOID_NOT_IN } from '../utils/mtnStepPerm';
import { MO_STEPS } from '../utils/moStepTable';
import { AGE_MID_DAYS, repairUnits, summarizeMo } from '../utils/moOverview';
import { STALE_HARD_DAYS } from '../utils/mtnStale';

const RANGE_PARAM = { scale: 'oscale', from: 'ofrom', to: 'oto' };
const COLS = 'id, status, mtn_dept, item_type, line_name, dept_section';
const num = { ...regTd, textAlign: 'center', fontVariantNumeric: 'tabular-nums' };
const numTh = { ...regTh, textAlign: 'center' };

/* วันทำงานเริ่ม 08:00 ไทย — ขอบเดียวกับที่หน้ารายการโหลดใบ */
const dayStart = (d) => new Date(`${d}T08:00:00+07:00`).toISOString();

/** ใบที่แจ้ง / ปิด ในช่วง · ล้ม = `null` (ไม่รู้ ไม่ใช่ 0) */
async function loadPeriod(from, to) {
  const a = dayStart(from), z = dayStart(addDaysStr(to, 1));
  const within = (c) => `${c}.gte.${a},${c}.lt.${z}`;
  const [rep, cls] = await Promise.all([
    fetchAllPages(() => supabaseDR.from('mtn_orders').select(COLS).not('status', 'in', MO_VOID_NOT_IN)
      .or(`and(work_date.gte.${from},work_date.lte.${to}),and(work_date.is.null,${within('report_at')})`), { maxPages: 20 }),
    /* ไม่มีคอลัมน์ "เวลาปิดใบ" ⇒ ลายเซ็นสุดท้าย: ผจก.ปิดค่าใช้จ่าย (ฟอร์ม MTN) หรืออนุมัติปิด — กติกาเดียวกับ `utils/tpm.js` */
    fetchAllPages(() => supabaseDR.from('mtn_orders').select(COLS).eq('status', 'closed')
      .or(`and(${within('cost_mgr_at')}),and(cost_mgr_at.is.null,${within('approve_at')})`), { maxPages: 20 }),
  ]);
  const err = rep.error || cls.error || ((rep.truncated || cls.truncated) ? 'ใบในช่วงนี้เยอะเกินกว่าจะโหลดครบ — ย่อช่วงวันที่' : '');
  return { reported: rep.error || rep.truncated ? null : rep.rows, closed: cls.error || cls.truncated ? null : cls.rows, err };
}

/** หน้าตาแท่งตาม UI STD (UI-CONVENTIONS §6.9.0): พื้นจาง 26% + ขอบทึบ 1.35 สีเดียวกัน — ใช้ทั้งแท่งและกล่อง legend */
const barLook = (b) => ({ fill: b.color, fillOpacity: b.alpha ?? 0.26, stroke: b.color, strokeWidth: 1.35 });

function UnitChart({ title, note, data, bars: raw, stacked }) {
  const { tr } = useLang();
  const bars = raw.map(b => ({ ...b, label: tr(b.label) }));
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: '14px 16px 8px', minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: 700 }}>{title}</div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 12, color: 'var(--text2)', marginTop: 6 }}>
        {bars.map(b => (
          <span key={b.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <svg aria-hidden="true" width="12" height="12"><rect x="0.7" y="0.7" width="10.6" height="10.6" rx="2.5" {...barLook(b)} /></svg>{b.label}
          </span>
        ))}
        <span style={{ marginLeft: 'auto', color: 'var(--muted)' }}>{note}</span>
      </div>
      <ResponsiveContainer width="100%" height={230}>
        <BarChart data={data} margin={{ top: 22, right: 8, left: 0, bottom: 0 }} barGap={2}>
          <CartesianGrid stroke="var(--border)" vertical={false} />
          <XAxis dataKey="name" tick={<FitTick />} interval={0} tickLine={false} axisLine={{ stroke: 'var(--border2)' }} />
          <YAxis width="auto" allowDecimals={false} tick={axisTick()} tickLine={false} axisLine={false} />
          <Tooltip {...tooltipProps()} cursor={{ fill: 'var(--accent-dim)' }} formatter={(v, k) => [`${v} ${tr('ใบ')}`, k]} />
          {bars.map((b, i) => (
            <Bar key={b.key} {...chartAnim()} dataKey={b.key} name={b.label} stackId={stacked ? 'a' : undefined}
              {...barLook(b)} radius={2.5} maxBarSize={stacked ? 46 : 30}>
              {(!stacked || i === bars.length - 1) && (
                <LabelList dataKey={stacked ? 'total' : b.key} position="top" style={{ fill: 'var(--text)', fontSize: 12, fontWeight: 700 }} />
              )}
            </Bar>
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/**
 * @param {{ orders:any[], ordersAt:number, openErr:string, unitOpt:object, inScope:(o)=>boolean,
 *   onOpen:(dept:string, sec:string, step:string, rq:string)=>void }} p
 *   `openErr` = ชุดใบค้างโหลดไม่ครบ ⇒ ช่อง "ค้าง" เป็นขีด ห้ามโชว์เลขที่ขาด
 */
export default function MoOverview({ orders, ordersAt, openErr, unitOpt, inScope, onOpen }) {
  const { tr } = useLang();
  const range = useTimeRange({ finest: 'day', param: RANGE_PARAM });
  const { from, to } = range;
  const [rq, setRq] = useState('');
  const [per, setPer] = useState({ key: '', reported: null, closed: null, err: '' });
  const key = `${from}|${to}`;

  /* โหลดใหม่เมื่อเปลี่ยนช่วง หรือหน้าแม่รีเฟรชใบ (`ordersAt` — มีเพดานจาก realtime อยู่แล้ว) */
  useEffect(() => {
    let alive = true;
    loadPeriod(from, to).then(r => { if (alive) setPer({ key: `${from}|${to}`, ...r }); });
    return () => { alive = false; };
  }, [from, to, ordersAt]);
  const waiting = per.key !== key;   // เลขของช่วงเก่าห้ามค้างใต้ป้ายช่วงใหม่

  const { secOf } = unitOpt;
  const scoped = useMemo(() => {
    const ok = (o) => inScope(o);
    return {
      open: orders.filter(o => isMoOpen(o) && ok(o)),
      reported: waiting ? null : per.reported?.filter(ok) ?? null,
      closed: waiting ? null : per.closed?.filter(ok) ?? null,
    };
  }, [orders, per, waiting, inScope]);
  const secs = useMemo(() => [...new Set([...scoped.open, ...(scoped.reported || []), ...(scoped.closed || [])].map(secOf).concat(rq))].filter(Boolean).sort(), [scoped, secOf, rq]);

  const { rows, total } = useMemo(() => {
    const pick = (list) => (rq && list ? list.filter(o => secOf(o) === rq) : list);
    const open = pick(scoped.open), reported = pick(scoped.reported), closed = pick(scoped.closed);
    const units = repairUnits([...open, ...(reported || []), ...(closed || [])], unitOpt);
    return summarizeMo({ units, open, reported, closed, teamOf: unitOpt.teamOf, secOf, now: ordersAt || Date.now() });
  }, [scoped, rq, secOf, unitOpt, ordersAt]);

  const dash = <span style={{ color: 'var(--muted)' }}>—</span>;
  const zero = <span style={{ color: 'var(--muted)' }}>0</span>;
  const n = (v, bad) => (v == null ? dash : v === 0 ? zero : <span style={bad ? { color: 'var(--red)', fontWeight: 700 } : undefined}>{v.toLocaleString()}</span>);
  const live = (v, bad) => (openErr ? dash : n(v, bad));
  const nameOf = (r) => tr(r.label);
  const gap = total.reported != null && total.closed != null ? total.reported - total.closed : null;
  const pct = total.open ? Math.round((total.bad / total.open) * 100) : 0;
  const perLabel = `${tr('ในช่วง')} ${from.slice(8)}/${from.slice(5, 7)} – ${to.slice(8)}/${to.slice(5, 7)}`;

  const tiles = [
    { label: 'ค้างซ่อมตอนนี้', value: openErr ? null : total.open, unit: tr('ใบ'), note: tr('ทุกวันที่แจ้ง ณ ตอนนี้') },
    { label: 'ค้าง 30 วันขึ้นไป', value: openErr ? null : total.bad, unit: tr('ใบ'), tone: total.bad ? 'bad' : 'ok', note: `${pct}% ${tr('ของใบที่ค้าง')}` },
    { label: 'แจ้งซ่อมในช่วง', value: total.reported, unit: tr('ใบ'), note: perLabel },
    { label: 'ปิดใบในช่วง', value: total.closed, unit: tr('ใบ'), tone: gap == null ? undefined : gap > 0 ? 'warn' : 'ok',
      note: gap == null ? perLabel : gap > 0 ? `${tr('น้อยกว่าที่แจ้ง')} ${gap} ${tr('ใบ')}` : gap < 0 ? `${tr('มากกว่าที่แจ้ง')} ${-gap} ${tr('ใบ')}` : tr('เท่ากับที่แจ้ง') },
  ];
  const chart = rows.map(r => ({ name: nameOf(r), fresh: r.fresh, mid: r.mid, bad: r.bad, noDays: r.noDays, total: r.open, reported: r.reported, closed: r.closed }));
  const extra = [
    ...(total.noStep ? [{ k: 'noStep', label: 'ไม่ทราบขั้น' }] : []),
  ];

  return (
    <>
      <TimeRangeBar scale={range.scale} from={from} to={to} today={range.today} finest="day" scales={null}
        onFrom={range.setFrom} onTo={range.setTo} onView={range.setView} onClear={() => setRq('')}
        note={<InfoMore id="mo-ov-rule" label={tr('ตัวเลขนับอย่างไร')}>
          {tr('"ค้าง" คือใบที่ยังไม่ปิด ณ ตอนนี้ทุกวันที่แจ้ง ไม่ขึ้นกับช่วงเวลา · จำนวนวันนับที่ขั้นปัจจุบัน แบบเดียวกับหน้ารายการ')}<br />
          {tr('"แจ้ง" และ "ปิด" นับเฉพาะในช่วงเวลาที่เลือก · ไม่นับใบที่ปฏิเสธหรือยกเลิก · ใบที่ปิดในช่วงอาจแจ้งไว้ก่อนช่วงนี้')}
        </InfoMore>}>
        <select value={rq} onChange={e => setRq(e.target.value)} aria-label={tr('ฝ่ายที่แจ้ง')}>
          <option value="">{tr('ทุกฝ่ายที่แจ้ง')}</option>
          {secs.map(x => <option key={x} value={x}>{tr('แจ้งโดย')} {x}</option>)}
        </select>
      </TimeRangeBar>

      {openErr && <NoticeBar tone="bad" style={{ marginBottom: 10 }}>{tr('โหลดใบที่ยังไม่ปิดไม่ครบ จึงไม่แสดงจำนวนที่ค้าง')} ({openErr})</NoticeBar>}
      {!waiting && per.err && <NoticeBar tone="bad" style={{ marginBottom: 10 }}>{tr('โหลดจำนวนที่แจ้ง/ปิดในช่วงนี้ไม่สำเร็จ')} ({tr(per.err)})</NoticeBar>}

      <StdOverview tiles={tiles} heading={tr('งานซ่อมของแต่ละหน่วยงาน')}>
        <RegTable sortable minWidth={1020}>
          <thead><tr>
            <th style={regTh}>{tr('หน่วยซ่อม')}</th>
            <th style={numTh}>{tr('ค้างรวม')}</th>
            {MO_STEPS.map(s => <th key={s.key} style={numTh} data-tip={tr(s.who)}>{tr(s.label)}</th>)}
            {extra.map(x => <th key={x.k} style={numTh}>{tr(x.label)}</th>)}
            <th style={numTh}>{tr('30 วันขึ้นไป')}</th>
            <th style={numTh}>{tr('ค้างนานสุด')}</th>
            <th style={numTh}>{tr('แจ้งในช่วง')}</th>
            <th style={numTh}>{tr('ปิดในช่วง')}</th>
          </tr></thead>
          <tbody>
            {[...rows, total].map(r => {
              const sum = r === total, link = !sum && r.dept && !r.rest && !openErr;
              const go = (v, step) => (link && v ? (
                <button type="button" className="mo-ov-go" onClick={() => onOpen(r.dept, r.sec, step, rq)}
                  aria-label={`${nameOf(r)} ${step ? tr(MO_STEPS.find(s => s.key === step).label) : tr('ค้างรวม')} ${v} ${tr('ใบ')}`}>{v.toLocaleString()}</button>
              ) : live(v));
              return (
                <tr key={r.value ?? 'total'} style={sum ? { fontWeight: 800 } : undefined}>
                  <td style={{ ...regTd, fontWeight: 700 }} title={r.title && r.title !== r.label ? r.title : undefined}>{nameOf(r)}</td>
                  <td style={{ ...num, fontWeight: 800 }} data-sort={r.open}>{go(r.open, '')}</td>
                  {MO_STEPS.map(s => <td key={s.key} style={num} data-sort={r.steps[s.key]}>{go(r.steps[s.key], s.key)}</td>)}
                  {extra.map(x => <td key={x.k} style={num} data-sort={r[x.k]}>{live(r[x.k])}</td>)}
                  <td style={num} data-sort={r.bad}>{live(r.bad, true)}</td>
                  <td style={num} data-sort={r.oldest ?? ''}>{openErr || r.oldest == null ? dash : `${r.oldest} ${tr('วัน')}`}</td>
                  <td style={num} data-sort={r.reported ?? ''}>{n(r.reported)}</td>
                  <td style={num} data-sort={r.closed ?? ''}>{n(r.closed)}</td>
                </tr>
              );
            })}
          </tbody>
        </RegTable>

        <div className="mo-ov-charts">
          {!openErr && <UnitChart stacked title={tr('ใบที่ค้าง แยกตามจำนวนวันที่ค้าง')} note={tr('ณ ตอนนี้')} data={chart} bars={[
            { key: 'fresh', label: `${tr('ไม่เกิน')} ${AGE_MID_DAYS - 1} ${tr('วัน')}`, color: 'var(--chart-1)' },
            { key: 'mid', label: `${AGE_MID_DAYS}–${STALE_HARD_DAYS - 1} ${tr('วัน')}`, color: 'var(--chart-1)', alpha: 0.65 },
            ...(total.noDays ? [{ key: 'noDays', label: 'ไม่ทราบวัน', color: 'var(--muted)' }] : []),
            { key: 'bad', label: '30 วันขึ้นไป', color: 'var(--red)' },
          ]} />}
          {total.reported != null && total.closed != null && <UnitChart title={tr('แจ้งซ่อม เทียบกับ ปิดใบ')} note={perLabel} data={chart} bars={[
            { key: 'reported', label: 'แจ้งซ่อม', color: 'var(--chart-1)' },
            { key: 'closed', label: 'ปิดใบ', color: 'var(--chart-2)' },
          ]} />}
        </div>
      </StdOverview>
    </>
  );
}
