/* ══ 📊 5S → Dashboard → สถานะติดตาม (05/12 · คำสั่ง user "dashboard แสดงสถานะที่ทำมาด้วย" · loop smf01) ══════════
   รวมสถานะงานที่ Edit Data ทำไว้ ในหน้าเดียว (อ่านอย่างเดียว):
   · รอบตรวจตามแผน — พื้นที่ที่วางแผน · Committee ตรวจแล้ว · Self ก่อนรอบ · ค้าง (พ้นช่วงแล้วยังไม่ตรวจ) (`roundStats` ใน dash.js)
   · Issue ติดตามแก้ไข — รอแก้ / เกินกำหนด / รอยืนยัน / ปิดแล้ว (`issueState` คิดสด)
   · แจ้งปัญหามาตรฐาน — เปิด / กำลังแก้ / ปิดแล้ว · อบรมพนักงานใหม่ — รออบรม / อบรมแล้ว
   · อ่านไม่ได้ = เขียนบนการ์ดนั้นว่าอ่านไม่ได้ (ไม่โชว์ 0)
   · 📅 05/12 (คำสั่ง user) แผง "ปิดให้ทันรอบ KPI 10 ธ.ค." ของปัญหามาตรฐาน + อบรมพนักงานใหม่: กราฟรายเดือน + เวลาแก้/ปิด + รายการค้าง
     สูตรทั้งหมดอยู่ `kpiCut.js` (ห้ามคิดในหน้า) · ปัญหามาตรฐานไม่โชว์ผู้แจ้ง (ฐานไม่ให้อ่านอยู่แล้ว) */
import { useEffect, useMemo, useState } from 'react';
import StdBarChart from '../../components/StdBarChart';
import { monthsShort, yearDisplay } from '../../utils/dateFormat';
import { supabase } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';
import { issueState, roundStats } from './dash.js';
import { SINCE_KEY, sinceOf } from './training5s';
import { DUE_STATE, stdKpi, trainKpi } from './kpiCut.js';
import Icon from '../../components/Icon';
import ActFilterBar from '../../components/ActFilterBar';
import SortTable from '../../components/SortTable';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10 };
const th = { padding: '7px 9px', fontSize: 12, color: 'var(--muted)', fontWeight: 700, borderBottom: '1px solid var(--border)', background: 'var(--bg3)', textAlign: 'left' };
const td = { padding: '6px 9px', fontSize: 13, borderTop: '1px solid var(--border)' };
const dm = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : '-');
const ROUND_STATE = { upcoming: ['ยังไม่ถึง', 'muted'], running: ['กำลังตรวจ', 'blue'], past: ['ผ่านช่วงแล้ว', 'text2'] };

function useFollowData(year, tick) {
  const [got, setGot] = useState({ key: null });
  const key = `${year}|${tick}`;
  const today = getWorkDate();
  useEffect(() => {
    let alive = true;
    (async () => {
      const [plans, aud, iss, std, st, trn] = await Promise.all([
        fetchAllPages(() => supabase.from('act02_audit_plan').select('act_audit_plan, act_area, round, team, year, month, week, start_date, end_date').eq('year', year), { orderBy: 'act_audit_plan' }),
        fetchAllPages(() => supabase.from('act02_audit').select('act_audit, audit_type, act_area, act_audit_plan, audited_at, status').eq('year', year), { orderBy: 'act_audit' }),
        fetchAllPages(() => supabase.from('act02_issue').select('act_issue, status, due_date, act02_audit!inner(year)').eq('act02_audit.year', year), { orderBy: 'act_issue' }),
        fetchAllPages(() => supabase.from('act02_std_issue').select('act_std_issue, issue_no, title, status, reported_at, progress_at, closed_at').eq('year', year), { orderBy: 'act_std_issue' }),
        supabase.from('act02_setting').select('setting_key, setting_value').eq('setting_key', SINCE_KEY),
        fetchAllPages(() => supabase.from('act02_training').select('employee_id, trained_on'), { orderBy: 'employee_id' }),
      ]);
      const since = sinceOf(st.data || [], today);
      const emp = await fetchAllPages(() => supabase.from('employees').select('id, employee_id_code, name, section, start_date').eq('is_active', true).gte('start_date', since), { orderBy: 'id' });
      if (!alive) return;
      const errOf = (r) => (r.error ? String(r.error.message || r.error) : '');
      const trained = new Set((trn.rows || []).map(t => t.employee_id));
      const trainedMap = new Map((trn.rows || []).map(t => [t.employee_id, t]));
      setGot({
        key, today, since,
        rounds: plans.error || aud.error ? null : roundStats({ plans: plans.rows, audits: aud.rows, today }),
        roundErr: errOf(plans) || errOf(aud),
        issues: iss.error ? null : (iss.rows || []).map(r => issueState(r, today)), issueErr: errOf(iss),
        std: std.error ? null : (std.rows || []).map(r => r.status), stdErr: errOf(std),
        stdK: std.error ? null : stdKpi(std.rows || [], year, today),
        trainK: emp.error || trn.error || st.error ? null : trainKpi(emp.rows || [], trainedMap, year, since, today),
        train: emp.error || trn.error || st.error ? null : { total: emp.rows.length, todo: emp.rows.filter(e => !trained.has(e.id)).length },
        trainErr: errOf(emp) || errOf(trn) || (st.error?.message || ''),
      });
    })();
    return () => { alive = false; };
  }, [key, year, today]);
  return got.key === key ? got : null;
}

function Stat({ label, n, tone = 'text' }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 72, padding: '6px 8px', borderRadius: 'var(--r-md)', background: 'var(--bg3)' }}>
      <span style={{ fontSize: 22, fontWeight: 800, color: `var(--${tone})` }}>{n}</span>
      <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{tr(label)}</span>
    </div>
  );
}
function Card({ head, err, children }) {
  return (
    <div style={panel}>
      <b style={{ fontSize: 14, color: 'var(--text)' }}>{tr(head)}</b>
      {err ? <span style={{ fontSize: 12, color: 'var(--red)' }}>{tr('อ่านข้อมูลไม่ได้')}: {err}</span> : children}
    </div>
  );
}

const fmtDay = (s) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${String(yearDisplay(Number(s.slice(0, 4)))).slice(-2)}` : '-');
function DueChip({ st }) {
  const m = DUE_STATE[st] || DUE_STATE.unknown;
  return <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', color: `var(--${m.tone})`, background: `var(--${m.tone}-dim)`, border: `1px solid var(--${m.tone}-line, var(--${m.tone}))` }}>{tr(m.label)}</span>;
}
/** แกนจำนวน (เรื่อง/คน) = จำนวนเต็มเท่านั้น · ≤ 6 ขีด */
const countAxis = (max) => {
  const top = Math.max(1, max);
  const step = Math.max(1, Math.ceil(top / 5));
  const yMax = Math.ceil(top / step) * step;
  return { yMax, yTicks: Array.from({ length: yMax / step + 1 }, (_, i) => i * step) };
};
const days = (v) => (v == null ? '-' : `${v}`);

/** หัวแผง: นับถอยหลังถึงวันสรุป KPI */
function CutHead({ k, year }) {
  const left = k.daysToCut;
  const cutTxt = `10 ${monthsShort()[11]} ${yearDisplay(year)}`;
  return (
    <span style={{ fontSize: 12, color: left == null ? 'var(--muted)' : left < 0 ? 'var(--muted)' : left <= 30 ? 'var(--amber)' : 'var(--text2)', fontWeight: 700 }}>
      <Icon glyph="📅" size="1em" /> {tr('สรุป KPI')} {cutTxt} · {left == null ? '-' : left < 0 ? tr('สรุปรอบนี้แล้ว') : left === 0 ? tr('วันนี้') : `${tr('เหลือ')} ${left} ${tr('วัน')}`}
    </span>
  );
}

/** แผง KPI: ตัวเลข → 2 กราฟ → รายการค้าง
 * @param {{ head:string, k:any, year:number, err:string, unitWord:string, statsExtra:any, chartA:{title:string,series:string,color:string}, chartB:{title:string,series:string,unit:string,yMax?:number,target?:number,value:(m:any)=>number|null},
 *   cols:string[], rowOf:(i:any)=>any[], emptyTodo:string }} p */
function KpiPanel({ head, k, year, err, unitWord, statsExtra, chartA, chartB, cols, rowOf, emptyTodo }) {
  const names = monthsShort();
  const todo = useMemo(() => (k ? k.items.filter(i => ['open', 'risk', 'overdue'].includes(i.state))
    .sort((a, b) => ({ overdue: 0, risk: 1, open: 2 }[a.state] - { overdue: 0, risk: 1, open: 2 }[b.state]) || String(a.start).localeCompare(String(b.start))) : []), [k]);
  return (
    <Card head={head} err={err}>
      {k && (
        <>
          <CutHead k={k} year={year} />
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <Stat label={`${tr('ทั้งหมด')} (${tr(unitWord)})`} n={k.total} />
            <Stat label="ทันกำหนด" n={k.ontime} tone="green" />
            <Stat label="ยังไม่เสร็จ" n={k.open + k.risk + k.overdue} tone={k.open + k.risk + k.overdue ? 'blue' : 'muted'} />
            <Stat label="ใกล้กำหนด ≤30 วัน" n={k.risk} tone={k.risk ? 'amber' : 'muted'} />
            <Stat label="เลยกำหนด" n={k.overdue + k.late} tone={k.overdue + k.late ? 'red' : 'muted'} />
            <Stat label="% ทันกำหนด" n={k.pctOnTime == null ? '-' : `${k.pctOnTime}%`} tone={k.pctOnTime == null ? 'muted' : k.pctOnTime >= 100 ? 'green' : 'amber'} />
            {statsExtra}
          </div>
          {(k.next > 0 || k.unknown > 0) && (
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              {k.next > 0 && `${tr('เข้ามาหลัง 10 ธ.ค. — นับรอบปีหน้า')} ${k.next} ${tr(unitWord)}`}{k.next > 0 && k.unknown > 0 && ' · '}{k.unknown > 0 && `${tr('ไม่มีวันที่')} ${k.unknown}`}
            </span>
          )}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 12, alignContent: 'start' }}>
            <StdBarChart title={tr(chartA.title)} color={chartA.color} seriesLabel={tr(chartA.series)} digits={0} height={220}
              {...countAxis(Math.max(0, ...k.months.map(m => m.total)))}
              data={k.months.map(m => ({ name: names[m.month - 1], value: m.total || null, inner: m.total ? `${tr('เสร็จ')} ${m.done}` : '' }))} />
            <StdBarChart title={tr(chartB.title)} color={chartB.color} seriesLabel={tr(chartB.series)} unit={chartB.unit} digits={chartB.unit === '%' ? 0 : 1} height={220}
              yMax={chartB.yMax} yTicks={chartB.yMax === 100 ? [0, 25, 50, 75, 100] : undefined}
              targets={chartB.target != null ? [{ value: chartB.target, label: `Target ${chartB.target}${chartB.unit}`, legend: `${tr('เป้า')} ${chartB.target}${chartB.unit}` }] : []}
              data={k.months.map(m => ({ name: names[m.month - 1], value: chartB.value(m) }))} />
          </div>
          <b style={{ fontSize: 13, color: 'var(--text)' }}>{tr('รายการที่ยังไม่เสร็จ')} ({todo.length})</b>
          {todo.length ? (
            <div style={{ overflowX: 'auto', maxHeight: 320, overflowY: 'auto' }}>
              <SortTable className="m-cards tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{cols.map(h => <th key={h} style={{ ...th, position: 'sticky', top: 0 }}>{tr(h)}</th>)}</tr></thead>
                <tbody>{todo.map(i => <tr key={i.act_std_issue || i.id}>{rowOf(i).map((c, n) => <td key={n} style={td}>{c}</td>)}</tr>)}</tbody>
              </SortTable>
            </div>
          ) : <span style={{ fontSize: 13, color: k.total ? 'var(--green)' : 'var(--muted)' }}>{tr(k.total ? 'เสร็จครบทุกรายการ ✓' : emptyTodo)}</span>}
        </>
      )}
    </Card>
  );
}

/** @param {{ year:number, yearPick:any, tick:number, onLoaded?:(e:string)=>void }} p */
export default function Follow5s({ year, yearPick, tick, onLoaded }) {
  const d = useFollowData(year, tick);
  useEffect(() => { if (d) onLoaded?.(d.roundErr || d.issueErr || d.stdErr || d.trainErr || ''); }, [d, onLoaded]);
  const cnt = (list, v) => (list || []).filter(x => x === v).length;
  const row = { display: 'flex', gap: 8, flexWrap: 'wrap' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <ActFilterBar>{yearPick}{!d && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</span>}</ActFilterBar>
      {d && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: 12, alignContent: 'start' }}>
            <Card head="Issue ติดตามแก้ไข" err={d.issueErr}>
              <div style={row}>
                <Stat label="รอแก้ไข" n={cnt(d.issues, 'OPEN') + cnt(d.issues, 'ON_PLAN')} tone="amber" />
                <Stat label="เกินกำหนด" n={cnt(d.issues, 'OVERDUE')} tone="red" />
                <Stat label="รอยืนยัน" n={cnt(d.issues, 'WAIT_VERIFY')} tone="blue" />
                <Stat label="ปิดแล้ว" n={cnt(d.issues, 'CLOSED')} tone="green" />
              </div>
            </Card>
            <Card head="แจ้งปัญหามาตรฐาน" err={d.stdErr}>
              <div style={row}>
                <Stat label="เปิด" n={cnt(d.std, 'OPEN')} tone="amber" />
                <Stat label="กำลังแก้" n={cnt(d.std, 'IN_PROGRESS')} tone="blue" />
                <Stat label="ปิดแล้ว" n={cnt(d.std, 'CLOSED')} tone="green" />
              </div>
            </Card>
            <Card head="อบรม 5ส พนักงานใหม่" err={d.trainErr}>
              {d.train && (
                <>
                  <div style={row}>
                    <Stat label="รออบรม" n={d.train.todo} tone={d.train.todo ? 'amber' : 'green'} />
                    <Stat label="อบรมแล้ว" n={d.train.total - d.train.todo} tone="green" />
                  </div>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('พนักงานเริ่มงานตั้งแต่')} {dm(d.since)}/{Number(d.since.slice(0, 4)) + 543}</span>
                </>
              )}
            </Card>
          </div>
          <KpiPanel head="แจ้งปัญหามาตรฐาน — ต้องปิดให้ทันรอบ KPI" k={d.stdK} year={year} err={d.stdErr} unitWord="เรื่อง"
            statsExtra={d.stdK && <>
              <Stat label="เฉลี่ยรับเรื่อง (วัน)" n={days(d.stdK.avgAccept)} tone="blue" />
              <Stat label="เฉลี่ยแก้จนปิด (วัน)" n={days(d.stdK.avgDone)} tone="blue" />
              <Stat label="รอรับเรื่อง" n={d.stdK.waitAccept} tone={d.stdK.waitAccept ? 'amber' : 'muted'} />
            </>}
            chartA={{ title: 'แจ้งเข้ารายเดือน', series: 'เรื่องที่แจ้ง (ตัวเลขกลางแท่ง = ปิดแล้ว)', color: 'var(--blue)' }}
            chartB={{ title: 'เวลาแก้ไขจนปิด', series: 'วันเฉลี่ย แจ้ง → ปิด (ตามเดือนที่แจ้ง)', unit: ' วัน', color: 'var(--green)', value: (m) => m.avgDays }}
            cols={['เลขที่', 'เรื่อง', 'แจ้งเมื่อ', 'ค้าง (วัน)', 'สถานะงาน', 'กำหนด KPI']}
            rowOf={(i) => [i.issue_no, i.title, fmtDay(i.start), days(i.age),
              tr(i.status === 'OPEN' ? 'รอรับเรื่อง' : 'กำลังแก้'), <span key="c" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><DueChip st={i.state} />{i.daysLeft != null && i.daysLeft >= 0 ? `${tr('เหลือ')} ${i.daysLeft}` : ''}</span>]}
            emptyTodo="ยังไม่มีการแจ้งปัญหามาตรฐานของปีนี้" />
          <KpiPanel head="อบรม 5ส พนักงานใหม่ — ต้องอบรมให้ทันรอบ KPI" k={d.trainK} year={year} err={d.trainErr} unitWord="คน"
            statsExtra={d.trainK && <Stat label="เฉลี่ยเริ่มงาน → อบรม (วัน)" n={days(d.trainK.avgDone)} tone="blue" />}
            chartA={{ title: 'พนักงานใหม่รายเดือน', series: 'คนเริ่มงาน (ตัวเลขกลางแท่ง = อบรมแล้ว)', color: 'var(--blue)' }}
            chartB={{ title: '% อบรมแล้ว รายเดือน', series: '% ของคนที่เริ่มงานเดือนนั้น', unit: '%', yMax: 100, target: 100, color: 'var(--green)',
              value: (m) => (m.total ? Math.round((m.done / m.total) * 100) : null) }}
            cols={['รหัส', 'ชื่อ', 'หน่วยงาน', 'เริ่มงาน', 'รออบรม (วัน)', 'กำหนด KPI']}
            rowOf={(i) => [i.employee_id_code, i.name || '-', i.section || '-', fmtDay(i.start), days(i.age),
              <span key="d" style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><DueChip st={i.state} />{i.daysLeft != null && i.daysLeft >= 0 ? `${tr('เหลือ')} ${i.daysLeft}` : ''}</span>]}
            emptyTodo="ไม่มีพนักงานใหม่ที่เริ่มงานในปีนี้" />
          <Card head="รอบตรวจตามแผน" err={d.roundErr}>
            {d.rounds && (d.rounds.length ? (
              <div style={{ overflowX: 'auto' }}>
                <SortTable className="m-cards tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr>
                    {['รอบ', 'ช่วงวันที่', 'สถานะรอบ', 'พื้นที่ตามแผน', 'Self ก่อนรอบ', 'Committee ตรวจแล้ว', 'ค้าง (พ้นช่วง)'].map(h => <th key={h} style={th}>{tr(h)}</th>)}
                  </tr></thead>
                  <tbody>
                    {d.rounds.map(r => {
                      const [lbl, tone] = ROUND_STATE[r.state];
                      const pct = (n) => (r.planned ? ` (${Math.round((n / r.planned) * 100)}%)` : '');
                      return (
                        <tr key={r.round}>
                          <td style={td}><b>{r.round || '-'}</b></td>
                          <td style={td}>{dm(r.start)}–{dm(r.end)}</td>
                          <td style={{ ...td, color: `var(--${tone})`, fontWeight: 700 }}>{tr(lbl)}</td>
                          <td style={td}>{r.planned}</td>
                          <td style={{ ...td, color: r.state !== 'upcoming' && r.self < r.planned ? 'var(--amber)' : 'var(--text)' }}>{r.self}/{r.planned}{pct(r.self)}</td>
                          <td style={td}>{r.committee}/{r.planned}{pct(r.committee)}</td>
                          <td style={{ ...td, color: r.lateCommittee ? 'var(--red)' : 'var(--muted)', fontWeight: r.lateCommittee ? 700 : 400 }}>{r.lateCommittee}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </SortTable>
              </div>
            ) : <span style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีแผนตรวจของปีนี้ — ตั้งที่ Setting → แผนตรวจ')}</span>)}
          </Card>
        </>
      )}
    </div>
  );
}
