/* ══ 📊 5S → Dashboard → สถานะติดตาม (05/12 · คำสั่ง user "dashboard แสดงสถานะที่ทำมาด้วย" · loop smf01) ══════════
   รวมสถานะงานที่ Edit Data ทำไว้ ในหน้าเดียว (อ่านอย่างเดียว):
   · รอบตรวจตามแผน — พื้นที่ที่วางแผน · Committee ตรวจแล้ว · Self ก่อนรอบ · ค้าง (พ้นช่วงแล้วยังไม่ตรวจ) (`roundStats` ใน dash.js)
   · Issue ติดตามแก้ไข — รอแก้ / เกินกำหนด / รอยืนยัน / ปิดแล้ว (`issueState` คิดสด)
   · แจ้งปัญหามาตรฐาน — เปิด / กำลังแก้ / ปิดแล้ว · อบรมพนักงานใหม่ — รออบรม / อบรมแล้ว
   · อ่านไม่ได้ = เขียนบนการ์ดนั้นว่าอ่านไม่ได้ (ไม่โชว์ 0) */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';
import { issueState, roundStats } from './dash.js';
import { SINCE_KEY, sinceOf } from './training5s';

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
        fetchAllPages(() => supabase.from('act02_std_issue').select('act_std_issue, status').eq('year', year), { orderBy: 'act_std_issue' }),
        supabase.from('act02_setting').select('setting_key, setting_value').eq('setting_key', SINCE_KEY),
        fetchAllPages(() => supabase.from('act02_training').select('employee_id'), { orderBy: 'employee_id' }),
      ]);
      const since = sinceOf(st.data || [], today);
      const emp = await fetchAllPages(() => supabase.from('employees').select('id').eq('is_active', true).gte('start_date', since), { orderBy: 'id' });
      if (!alive) return;
      const errOf = (r) => (r.error ? String(r.error.message || r.error) : '');
      const trained = new Set((trn.rows || []).map(t => t.employee_id));
      setGot({
        key, today, since,
        rounds: plans.error || aud.error ? null : roundStats({ plans: plans.rows, audits: aud.rows, today }),
        roundErr: errOf(plans) || errOf(aud),
        issues: iss.error ? null : (iss.rows || []).map(r => issueState(r, today)), issueErr: errOf(iss),
        std: std.error ? null : (std.rows || []).map(r => r.status), stdErr: errOf(std),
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

/** @param {{ year:number, yearPick:any, tick:number, onLoaded?:(e:string)=>void }} p */
export default function Follow5s({ year, yearPick, tick, onLoaded }) {
  const d = useFollowData(year, tick);
  useEffect(() => { if (d) onLoaded?.(d.roundErr || d.issueErr || d.stdErr || d.trainErr || ''); }, [d, onLoaded]);
  const cnt = (list, v) => (list || []).filter(x => x === v).length;
  const row = { display: 'flex', gap: 8, flexWrap: 'wrap' };
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{yearPick}{!d && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</span>}</div>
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
          <Card head="รอบตรวจตามแผน" err={d.roundErr}>
            {d.rounds && (d.rounds.length ? (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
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
                </table>
              </div>
            ) : <span style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีแผนตรวจของปีนี้ — ตั้งที่ Setting → แผนตรวจ')}</span>)}
          </Card>
        </>
      )}
    </div>
  );
}
