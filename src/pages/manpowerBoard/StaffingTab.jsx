/* 📦 StaffingTab ของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useMemo, useState, useRef, useEffect } from 'react';
import SortTable from '../../components/SortTable';
import { supabase, supabaseDR } from '../../supabaseClient';
import { SESSION_STATUSES_DONE } from '../../utils/sessionStatus';
import TimeRangeBar from '../../components/TimeRangeBar';
import useTimeRange from '../../utils/useTimeRange';
import { fetchAllPages } from '../../utils/fetchByIds';
import { applyWorkingPositions } from '../../utils/positions';
import { buildScheduleMaps } from '../../utils/shiftAssign';
import { addDaysStr } from '../../utils/workDate';
import { loadBorrowedRange } from '../../utils/lineHelpers';
import { stationsOfLineFamily, indexSessions, buildManpowerBoard, rosterOn, lineDeptsOf, sessionsOfDeptShift, staffingOfDept, summarizeStaffing, compareOeeByStaffing, oeeOfSessions, MIN_SHIFTS_TO_COMPARE, shiftMeta } from '../../utils/manpowerBoard';
import { tr as trI18n } from '../../utils/i18n';
import { SHIFT_TH } from './shared';

/* ═════════════════════════ 📊 แผน vs มาจริงรายวัน (2026-10-08) ═════════════════════════
   ย้อนหลังรายวัน × กะ ว่าแต่ละแผนกขาดคนกี่คน และขาดเพราะอะไร — สูตรทั้งหมดอยู่ที่ staffingOfDept/summarizeStaffing
   🔴 ที่นั่งคิดจาก "ค่าตั้งบอร์ด + ทะเบียนพนักงานปัจจุบัน" (ยังไม่ย้อนค่าตามประวัติ) ⇒ ต้องเขียนข้อจำกัดนี้บนจอเสมอ
   🗓️ 09/12 (คำสั่ง user "ตัวกรองบอกช่วงไหน ทุกก้อนต้องช่วงนั้น"): ถอดเพดาน 62 วัน — ดึงครบทุกหน้าตามช่วงที่เลือก
   (ช่วงยาว = โหลดนานขึ้น ยอมรับแล้ว) · ปลายช่วงยังตัดที่วันนี้ (อนาคตไม่มีเช็คชื่อ) */
const PAGE_CAP = 1000;   // 1,000 หน้า × 1,000 แถว = เพดานกันลูปไม่จบ ไม่ใช่เพดานช่วง

export function StaffingTab({ section, deptParam, today, nodes, employees, lines, slotPlans, lineTechs, stations, stationPlans, homeByEmp, actingPos, lineFam = [], lineName = '' }) {
  const lineIds = useMemo(() => new Set(lineFam.map(l => String(l.id))), [lineFam]);
  const lineStIds = useMemo(() => new Set(lineFam.length ? stationsOfLineFamily(lines, lineName, stations).map(st => String(st.id)) : []), [lineFam, lineName, lines, stations]);
  const tr = useTimeRange();
  const to = tr.to > today ? today : tr.to;
  const from = tr.from;
  const [raw, setRaw] = useState({ logs: [], sched: [], borrowed: { byDate: {}, missing: 0 }, sessions: [] });
  const [state, setState] = useState({ loading: true, errors: [], truncated: false });
  const linesRef = useRef(lines); linesRef.current = lines;
  const empRef = useRef(employees); empRef.current = employees;
  const lineCount = lines.length, empCount = employees.length;

  useEffect(() => {
    let alive = true;
    setState(s0 => ({ ...s0, loading: true }));
    Promise.all([
      fetchAllPages(() => supabase.from('daily_production_logs').select('id, employee_id, work_date, shift, is_present, leave_type, assigned_line')
        .gte('work_date', from).lte('work_date', to), { orderBy: 'id', maxPages: PAGE_CAP }),
      fetchAllPages(() => supabase.from('shift_schedules').select('id, work_date, line_id, dept_name, day_team')
        .gte('work_date', from).lte('work_date', to), { orderBy: 'id', maxPages: PAGE_CAP }),
      loadBorrowedRange({ from, to, employees: empRef.current, lines: linesRef.current }),
      // 🔗 กะผลิตที่ปิดแล้ว (ฝั่ง DR) — ใช้ OEE ที่ stamp ตอนปิดกะเท่านั้น · select แบบผอม
      fetchAllPages(() => supabaseDR.from('production_sessions').select('id, line_name, work_date, shift, oee, oee_a, oee_p, shift_min')
        .gte('work_date', from).lte('work_date', to).in('status', SESSION_STATUSES_DONE), { orderBy: 'id', maxPages: PAGE_CAP }),
    ]).then(([a, s, b, ps]) => {
      if (!alive) return;
      setRaw({ logs: a.rows || [], sched: s.rows || [], borrowed: b, sessions: ps.rows || [] });
      setState({ loading: false, errors: [a.error && `เช็คชื่อ: ${a.error}`, s.error && `ตารางกะ: ${s.error}`, b.error && `คนยืมตัว: ${b.error}`,
        ps.error && `กะผลิต/OEE: ${ps.error}`].filter(Boolean),
        truncated: a.truncated || s.truncated || b.truncated || ps.truncated });
    });
    return () => { alive = false; };
  }, [from, to, lineCount, empCount]);

  const days = useMemo(() => {
    if (!section) return [];
    const att = {}, sch = {};
    for (const r of raw.logs) {
      const m = (att[r.work_date] ||= {}); const cur = m[r.employee_id];
      if (!cur || (!cur.is_present && r.is_present)) m[r.employee_id] = r;
    }
    for (const r of raw.sched) (sch[r.work_date] ||= []).push(r);
    const sIdx = indexSessions(raw.sessions);
    const out = [];
    for (let d = from; d && d <= to; d = addDaysStr(d, 1)) {
      /* 🏃 ไม่ส่ง `flexUnits` ที่นี่โดยเจตนา — แท็บนี้ตอบ "ที่นั่ง vs คนยืนจริง" ของแผนก และคนวิ่งข้าม
         แผนก **ไม่ใช่กำลังคนของที่นี่** (บ้านจริงนับเขาอยู่แล้ว) ⇒ ส่งเข้ามาก็ไม่ควรขยับตัวเลขใดๆ
         🔴 อย่าเติมเพราะ "ให้ครบพารามิเตอร์" — ทะเบียนนี้เป็นของวันนี้ ไม่มีประวัติย้อนหลังด้วย */
      const board = buildManpowerBoard({ section, nodes, employees: rosterOn(employees, d, { today, attendance: att[d] }), lines, maps: buildScheduleMaps(sch[d] || [], lines),
        // 🧭 คนยืมตัวย้อนหลังก็ต้องทับตำแหน่งด้วยชุดเดียวกับ `employees` (ส่งมาแล้วทับจากหน้าแม่)
        attendance: att[d] || {}, slotPlans, lineTechs, helpers: applyWorkingPositions(raw.borrowed.byDate?.[d] || [], actingPos), stations, stationPlans, homeByEmp });
      const inDept = (board?.depts || []).filter(x => !deptParam || x.key === deptParam);
      // 🧩 กรองถึงไลน์ — คนมาจริง vs std ของไลน์ (ช่องรายทีมแยกไลน์ไม่ได้ = ไม่คิดช่องว่าง · `lineDeptsOf`)
      out.push({ date: d, depts: (lineIds.size ? lineDeptsOf(inDept, lineFam, lineName, { stationIds: lineStIds }) : inDept)
        .map(x => {
          /* 🔴 กะผลิตที่ปิดแล้ว = หลักฐานว่า "ไลน์เดินในกะนี้จริง" — ไม่มี = ยืนยันไม่ได้
             ⇒ ไม่คิดช่องว่างของกะนั้น (จุดงานที่ไม่ได้เดินวันนั้น ไม่ใช่ "ขาดคน" · user 15/10) */
          const sessions = { day: sessionsOfDeptShift(sIdx, x.lines, d, 'day'), night: sessionsOfDeptShift(sIdx, x.lines, d, 'night') };
          const ran = { day: sessions.day.length > 0, night: sessions.night.length > 0 };
          return { key: x.key, name: x.name, shifts: staffingOfDept(x, { ran }), sessions, lineMode: !!x.lineFilter };
        }) });
    }
    return out;
  }, [raw, from, to, today, section, deptParam, nodes, employees, lines, slotPlans, lineTechs, stations, stationPlans, homeByEmp, actingPos, lineIds, lineFam, lineName, lineStIds]);
  const summary = useMemo(() => summarizeStaffing(days), [days]);
  const oeeCmp = useMemo(() => compareOeeByStaffing(days), [days]);
  const rowsOf = useMemo(() => summary.flatMap(sm => ['day', 'night'].map(sh => ({ key: sm.key, name: sm.name, sh }))), [summary]);

  const th = {
    textAlign: 'left', fontSize: 12, fontWeight: 700, padding: '9px 10px', color: 'var(--text2)',
    background: 'var(--core-head)', whiteSpace: 'nowrap', position: 'sticky', top: 0, zIndex: 2,
    boxShadow: 'inset -1px 0 0 var(--core-grid), inset 0 -1px 0 var(--core-head-line)',
  };
  const td = { padding: '7px 10px', fontSize: 13, borderTop: '1px solid var(--border)', boxShadow: 'inset -1px 0 0 var(--core-grid)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };
  const num = { ...td, textAlign: 'right' };
  const pct = (x) => (x == null ? '–' : `${Math.round(x * 100)}%`);
  const dShort = (d) => { const [, m, dd] = d.split('-'); return `${Number(dd)}/${Number(m)}`; };
  const deptOf = (key, date) => days.find(x => x.date === date)?.depts.find(x => x.key === key) || null;
  const cellOf = (key, date, sh) => deptOf(key, date)?.shifts[sh] || null;
  const tip = (s, sess) => {
    const o = oeeOfSessions(sess);
    return `${trI18n("ในทะเบียน")} ${s.registered} · ${trI18n("ยืนจริง")} ${s.onFloor}`
      + `\n${trI18n("คนขาด")} ${s.absentGap ?? '–'} = ${trI18n("ลา")} ${s.leave} + ${trI18n("ขาดงาน")} ${s.absent} + ${trI18n("ยังไม่เช็ค")} ${s.unchecked} + ${trI18n("ถูกยืมออก")} ${s.lentOut} − ${trI18n("ยืมเข้า")} ${s.borrowedIn}`
      + `\n${trI18n("ช่องว่างอัตรากำลัง")} ${s.structGap == null ? trI18n('คิดไม่ได้ (ยืนยันไม่ได้ว่าไลน์เดินกะนี้)') : s.structGap}`
      + (s.capped ? ` (${trI18n("ตัดจาก")} ${s.emptyRaw} ${trI18n("ตามกำลังคนผัง")} ${s.std})` : '')
      + `\n${o ? `OEE ${o.oee}%${o.p != null ? ` · %P ${o.p}%` : ''} (${o.sessions} ${trI18n("กะผลิต")})` : trI18n('ไม่มีกะผลิตที่ปิดแล้ว')}`
      + (s.noPlan ? '\n⚠️ บางทีมไม่มีแผนช่อง — ใช้จำนวนคนในทะเบียนเป็นที่นั่ง' : '');
  };

  return (
    <div style={{ display: 'grid', gap: 12 }}>
      <TimeRangeBar scale={tr.scale} from={tr.from} to={tr.to} today={tr.today} scales={null}
        onFrom={tr.setFrom} onTo={tr.setTo} onView={tr.setView}
        note={`${trI18n("ส่วนงาน")} ${section?.name || '–'}${deptParam ? ` · ${trI18n("แผนก")} ${summary[0]?.name || trI18n('(ไม่มีข้อมูลในช่วงนี้)')}` : ''} · ${trI18n("แท่งละ 1 วัน × กะ")}`} />
      <div style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
        ℹ️ <b>{trI18n('ขาด 2 ชนิด แยกกันคนละคอลัมน์')}</b> — <b>{trI18n('ขาดคน')}</b> = {trI18n("ลา + ขาดงาน + ยังไม่เช็ค + ถูกยืมออก − ยืมเข้า (เรื่องรายวัน หัวหน้าจัดการได้")}) ·
        <b>{trI18n('ช่องว่างอัตรากำลัง')}</b> = {trI18n("ตำแหน่งที่ยังไม่มีคน (เรื่องอัตรากำลัง/รับคน")}) · <b>{trI18n('มาจริง %')}</b> {trI18n('หารด้วย')}<b>{trI18n('คนในทะเบียนของกะนั้น')}</b> {trI18n("ไม่ใช่ที่นั่ง · ช่องว่างคิดเฉพาะกะที่")}<b>{trI18n('ยืนยันได้ว่าไลน์เดิน')}</b> {trI18n('(มีกะผลิตปิดแล้ว) และ')}<b>{trI18n('ไม่เกินกำลังคนตามผัง − คนที่มาจริง')}</b> ·
        {trI18n("คิดจาก")}<b>{trI18n('ค่าตั้งบอร์ด/std และทะเบียนพนักงานปัจจุบัน')}</b> ({trI18n("ตัดคนที่เริ่มงานหลังวันนั้น — คนที่ลาออกไปแล้วไม่อยู่ในตัวเลขย้อนหลัง) · กะที่ไม่มีใครในแผนกถูกเช็คชื่อเลย")} = <b>{trI18n('ไม่ได้เช็คชื่อ')}</b> {trI18n("ไม่นับเป็นขาด")}
      </div>
      {state.errors.length > 0 && <div className="card" style={{ padding: 10, borderLeft: '4px solid var(--red)', fontSize: 13 }}>{trI18n('⚠️ โหลดไม่ครบ —')} {state.errors.join(' · ')} {trI18n('(ตัวเลขที่เห็นอาจขาดส่วนนี้)')}</div>}
      {state.truncated && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{trI18n('⚠️ ข้อมูลช่วงนี้เกินเพดานที่โหลดได้ — ย่อช่วงวันที่ ตัวเลขยังไม่ครบ')}</div>}
      {raw.borrowed.missing > 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ℹ️ คนยืมตัว')} {raw.borrowed.missing} {trI18n('รายการไม่อยู่ในทะเบียนพนักงานปัจจุบัน (ลาออก/ไม่ใช่พนักงานหน้างาน) — ไม่ได้นับเป็นยืมเข้า')}</div>}
      {state.loading ? <div style={{ padding: 24, color: 'var(--muted)' }}>{trI18n('กำลังโหลด…')}</div> : !summary.length ? (
        <div className="card" style={{ padding: 24, color: 'var(--muted)' }}>{trI18n('ไม่มีแผนกที่มีคน/ช่องในช่วงที่เลือก')}</div>
      ) : (
        <>
          <div className="card" style={{ padding: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <div style={{ padding: '10px 12px', fontWeight: 800, borderBottom: '1px solid var(--border)' }}>{trI18n('สรุปต่อแผนก')}</div>
            <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>{trI18n('แผนก')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('กะที่เช็คแล้ว')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('กะที่ขาดคน')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n(lineName ? 'ยืนจริง / std' : 'ยืนจริง / ในทะเบียน')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n(lineName ? 'ขาดจาก std (คน-กะ)' : 'ขาดคน (คน-กะ)')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n('ช่องว่างอัตรากำลัง')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('ลา')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('ขาดงาน')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n('ยังไม่เช็ค')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('ถูกยืมออก')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('ยืมเข้า')}</th>
                <th style={th}>{trI18n('ขาดหนักสุด')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('กะไม่ได้เช็คชื่อ')}</th>
              </tr></thead>
              <tbody>
                {summary.map(sm => (
                  <tr key={sm.key}>
                    <td style={{ ...td, fontWeight: 700, minWidth: 140, maxWidth: 480 }}>{sm.name}{sm.noPlanShifts > 0 && <div style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 400 }}>⚠️ {sm.noPlanShifts} {trI18n('กะมีทีมที่ไม่มีแผนช่อง')}</div>}</td>
                    <td style={num}>{sm.shifts}</td>
                    <td style={num}>{sm.shifts ? `${sm.shortShifts} (${pct(sm.shortShifts / sm.shifts)})` : '–'}</td>
                    <td style={num}>{sm.shifts ? `${sm.onFloor} / ${lineName ? sm.seats : sm.registered} (${pct(sm.fill)})` : '–'}</td>
                    <td style={{ ...num, fontWeight: 800 }}>{sm.shifts ? sm.absentShort : '–'}</td>
                    <td style={num}>
                      {/* 🧩 กรองถึงไลน์ = ช่องรายทีมแยกลงไลน์ไม่ได้ ⇒ '–' เสมอ (ห้ามโชว์ 0 · ตัวหารที่หายไม่ใช่ศูนย์) */}
                      {lineName ? '–' : sm.structUnknownShifts >= sm.shifts && sm.shifts ? '–' : sm.structShort}
                      {lineName && <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>{trI18n('แยกลงไลน์ไม่ได้')}</div>}
                      {!lineName && sm.structUnknownShifts > 0 && (
                        <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>{trI18n('คิดไม่ได้')} {sm.structUnknownShifts} {trI18n('กะ')}</div>
                      )}
                      {sm.capped > 0 && (
                        <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400 }}>{trI18n('ตัดตามผัง')} {sm.capped}</div>
                      )}
                      {sm.stdUnknownShifts > 0 && (
                        <div style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 400 }}>{trI18n('⚠️ ไม่รู้กำลังคนผัง')} {sm.stdUnknownShifts} {trI18n('กะ')}</div>
                      )}
                    </td><td style={num}>{sm.leave}</td><td style={num}>{sm.absent}</td>
                    <td style={num}>{sm.unchecked}</td><td style={num}>{sm.lentOut}</td><td style={num}>{sm.borrowedIn}</td>
                    <td style={td}>{sm.worst ? `${dShort(sm.worst.date)} ${SHIFT_TH[sm.worst.shift]} ${trI18n("ขาด")} ${sm.worst.gap}` : '–'}</td>
                    <td style={num}>{sm.notChecked}</td>
                  </tr>
                ))}
              </tbody>
            </SortTable>
            <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--muted)' }}>
              🧑 <b>{trI18n('ขาดคน')}</b> = {trI18n("ลา + ขาดงาน + ยังไม่เช็ค + ถูกยืมออก − ยืมเข้า (นับเฉพาะกะที่ขาด")}) · <b>"{trI18n("กะที่ขาดคน\" นับจากช่องนี้เท่านั้น")}</b> ·
              🪑 <b>{trI18n('ช่องว่างอัตรากำลัง')}</b> {trI18n("คนละเรื่องกัน — ไม่ใช่ \"วันนี้มีคนไม่มา\" แต่คือตำแหน่งที่ยังไม่มีคนประจำ · \"คิดไม่ได้ N กะ\" = ยืนยันไม่ได้ว่าไลน์เดินกะนั้น (ไม่มีกะผลิตที่ปิดแล้ว) จึงไม่นับช่องว่าง")} — <b>{trI18n('ไม่รู้ ≠ ไม่ขาด')}</b> ·
              "{trI18n("ตัดตามผัง N\" = ช่องว่างดิบจากจุดงานเกินกำลังคนตามผัง (std − คนที่มาจริง) จึงถูกตัด — จุดที่ใช้คนวนๆ ไม่ใช่ช่องว่างถาวร · \"⚠️ ไม่รู้กำลังคนผัง N กะ\" = ไลน์ของแผนกนี้ยังไม่ได้ตั้ง std (ตั้งที่")} /line-setup) ⇒ <b>{trI18n('ไม่ได้ตัดเพดาน')}</b> {trI18n("ช่องว่างอาจสูงกว่าจริง")}
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <div style={{ padding: '10px 12px', fontWeight: 800, borderBottom: '1px solid var(--border)' }}>{trI18n('คนมาน้อยแล้ว OEE เป็นอย่างไร')} <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}>{trI18n('(เทียบกะที่คนมาตามปกติ กับกะที่คนมาน้อยกว่าปกติ ของแผนกเดียวกัน)')}</span></div>
            <SortTable className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>{trI18n('แผนก')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n('ปกติ (คนยืนจริง/กะ)')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n('คนมาตามปกติ: OEE · %P')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n('คนมาน้อยกว่าปกติ: OEE · %P')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{trI18n('ส่วนต่าง OEE')}</th>
              </tr></thead>
              <tbody>
                {oeeCmp.map(c => {
                  const g = (x) => (x ? `${x.oee ?? '–'}% · ${x.p ?? '–'}% (${x.shifts} ${trI18n("กะ")})` : '–');
                  return (
                    <tr key={c.key}>
                      <td style={{ ...td, fontWeight: 700, minWidth: 140, maxWidth: 480 }}>{c.name}</td>
                      <td style={num}>{c.normal == null ? '–' : `${Math.round(c.normal * 10) / 10} ${trI18n("คน")}`}</td>
                      <td style={num}>{g(c.usual)}</td>
                      <td style={num}>{g(c.low)}</td>
                      <td style={{ ...num, fontWeight: 800 }}>
                        {c.verdict === 'none' ? <span style={{ fontWeight: 400, color: 'var(--muted)' }}>{trI18n('ไม่มีกะผลิตที่ปิดแล้วในกะที่เช็คชื่อ')}</span>
                          : c.verdict === 'thin' ? <span style={{ fontWeight: 400, color: 'var(--amber)' }}>{trI18n('กะน้อยเกินจะสรุป (ต้องมีฝั่งละ ≥')} {MIN_SHIFTS_TO_COMPARE} {trI18n("กะ")})</span>
                          : c.diffOee == null ? '–' : `${c.diffOee > 0 ? '+' : ''}${c.diffOee} ${trI18n("จุด")}`}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </SortTable>
            <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--muted)', lineHeight: 1.6 }}>
              <b>{trI18n('ปกติ')}</b> = {trI18n("มัธยฐานของคนยืนจริงต่อกะของแผนกนั้นเอง (ไม่ใช่ที่นั่งตาม std — std บางไลน์ยังตั้งสูงกว่าคนในทะเบียน จนเกือบทุกกะดู \"ขาด\") · นับเฉพาะกะที่เช็คชื่อแล้วและมีกะผลิตปิดแล้ว · OEE/%P = ค่าที่ระบบบันทึกตอนปิดกะของทุกไลน์ในแผนก (ถ่วงด้วยเวลา) · ไม่รวมยอดชิ้นข้ามไลน์เพราะไลน์ย่อยป้อนงานต่อกัน บวกกันจะนับซ้ำ · ⚠️ เป็น")}<b>{trI18n('ความสัมพันธ์')}</b> {trI18n("ไม่ใช่ข้อพิสูจน์ว่าคนน้อยเป็นสาเหตุ — กะนั้นอาจมีเครื่องเสีย/ของขาดด้วย ดูต้นเหตุที่ Daily Report ของกะนั้น")}
            </div>
          </div>

          <div className="card" style={{ padding: 0, overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
            <div style={{ padding: '10px 12px', fontWeight: 800, borderBottom: '1px solid var(--border)' }}>{trI18n('รายวัน — คนขาดกี่คน')} <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}>({trI18n("ตัวเลข = คนขาด (ลา/ขาดงาน/ยังไม่เช็ค/ถูกยืมออก) · +n = คนเกิน · ✓ = มากันครบ · · = ไม่ได้เช็คชื่อ · ชี้ที่ช่องเพื่อดูสาเหตุ + ช่องว่างอัตรากำลัง")})</span></div>
            <SortTable style={{ borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={{ ...th, position: 'sticky', left: 0, zIndex: 3 }}>{trI18n('แผนก · กะ')}</th>
                {days.map(d => <th key={d.date} style={{ ...th, textAlign: 'center', padding: '8px 4px' }}>{dShort(d.date)}</th>)}
              </tr></thead>
              <tbody>
                {rowsOf.map(r => (
                  <tr key={`${r.key}-${r.sh}`}>
                    <td style={{ ...td, position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1, maxWidth: 'min(200px, 44vw)', overflow: 'hidden', textOverflow: 'ellipsis' }} data-tip={r.name}>
                      <b style={{ color: shiftMeta(r.sh).color }}>{SHIFT_TH[r.sh]}</b> · {r.name}
                    </td>
                    {days.map(d => {
                      const s = cellOf(r.key, d.date, r.sh);
                      const base = { ...td, textAlign: 'center', padding: '6px 4px', minWidth: 34, fontSize: 12 };
                      if (!s || (!s.seats && !s.evaluated)) return <td key={d.date} style={{ ...base, color: 'var(--muted)' }} />;
                      if (!s.evaluated) return <td key={d.date} style={{ ...base, color: 'var(--muted)' }} data-tip={trI18n('ไม่มีใครในแผนกถูกเช็คชื่อกะนี้ — ไม่รู้ว่ามาครบไหม')}>·</td>;
                      /* 🔴 ช่องสีแดง = "คนขาดจริง" เท่านั้น — ช่องว่างอัตรากำลังไม่ใช่เหตุการณ์ของวันนั้น
                         (เดิมใช้ gap รวม ⇒ ทั้งตารางแดงหมดทุกวันจนดูไม่ออกว่าวันไหนมีปัญหาจริง · 15/10) */
                      if (s.absentGap > 0) return <td key={d.date} data-tip={tip(s, deptOf(r.key, d.date)?.sessions?.[r.sh])} style={{ ...base, fontWeight: 800, color: 'var(--text)', background: `rgba(239,68,68,${Math.min(0.15 + s.absentGap * 0.08, 0.6).toFixed(2)})` }}>{s.absentGap}</td>;
                      if (s.absentGap < 0) return <td key={d.date} data-tip={tip(s, deptOf(r.key, d.date)?.sessions?.[r.sh])} style={{ ...base, color: 'var(--blue)' }}>+{-s.absentGap}</td>;
                      return <td key={d.date} data-tip={tip(s, deptOf(r.key, d.date)?.sessions?.[r.sh])} style={{ ...base, color: 'var(--muted)' }}>✓</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </SortTable>
          </div>
        </>
      )}
    </div>
  );
}
