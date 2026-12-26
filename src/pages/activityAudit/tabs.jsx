/* ══ ✅ แท็บ ตรวจตามพื้นที่ · Issue (หน้าตรวจสอบ) + ผลตรวจ · คนกับกิจกรรม (หน้าแสดงผล) ══ */
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import ClearFiltersBtn from '../../components/ClearFiltersBtn';
import StdFilterBar from '../../components/StdFilterBar';
import StdBarChart from '../../components/StdBarChart';
import NoticeBar from '../../components/NoticeBar';
import { CheckState } from '../../components/StdCheck';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite } from '../../utils/dbWrite';
import { fmtDate, monthsShort, yearDisplay } from '../../utils/dateFormat';
import { weekMonday } from '../../utils/timeRange';
import { localDateStr } from '../../utils/workDate';
import { tr } from '../../utils/i18n';
import { Blank, Body, PICK_FIRST, Table, num, td, useSuPick, useSuTools } from '../storeUsage/suUi';
import { ISSUE_STATE, areaRows, issueState, monthPercents, peopleRows, percentBy, yearWeeks } from './chk.js';
import { loadAuditDetail, loadAudits, loadIssues, loadParts, loadPeople, useLoad } from './useChk.js';
import { KEEP, areaLabel, names, sel } from './parts';
import AuditModal from './AuditModal';
import IssueModal from './IssueModal';

const mid = { ...td, textAlign: 'center' };
const Wait = ({ l }) => (l.err ? <NoticeBar tone="bad">{tr('อ่านข้อมูลไม่สำเร็จ')}: {l.err}</NoticeBar> : <Blank>{tr('กำลังโหลด…')}</Blank>);
const thisMonth = (year) => { const d = localDateStr(); return d.startsWith(String(year)) ? Number(d.slice(5, 7)) : 0; };
const AreaSelect = ({ areas, value, onChange }) => (
  <select style={sel} value={value} onChange={e => onChange(e.target.value)} aria-label={tr('พื้นที่')}>
    <option value="">{tr('ทุกพื้นที่')}</option>{areas.map(a => <option key={a.act_area} value={a.act_area}>{areaLabel(a)}</option>)}
  </select>);

export function CheckTab({ activity, year, base, lead, q, tick, reload }) {
  const l = useLoad(`audit|${activity.code}|${year}`, tick, () => loadAudits(activity.code, year));
  /* 📅 มีแผนของสัปดาห์นี้ = เปิดมาที่สัปดาห์นี้ + หัวข้อตามแผน · ไม่มีแผน = เดือนนี้ ทุกหัวข้อ */
  const today = localDateStr();
  const week = today.startsWith(String(year)) ? yearWeeks(year).find(w => w.start === weekMonday(today)) : null;
  const planned = (week && base.plan.find(p => p.week_start === week.start)?.chk_topic) || '';
  const first = { month: planned ? 'week' : thisMonth(year), topic: planned };
  const [month, setMonth] = useState(first.month);
  const [topic, setTopic] = useState(first.topic);
  const [open, setOpen] = useState(null);   // { edit?, detail?, area? }
  const { cfg, topics, items, areas, rights } = base;
  const areaOf = new Map(areas.map(a => [a.act_area, a]));
  const topicName = (ids) => topics.filter(t => ids.includes(t.chk_topic)).map(t => t.topic_name).join(', ');
  const needle = q.trim().toLowerCase();
  const rows = areaRows({ areas, audits: l.data || [], month, week: month === 'week' ? week : null, topic })
    .filter(r => !needle || `${areaLabel(areaOf.get(r.act_area))} ${r.audit_no || ''} ${names(r.auditors)}`.toLowerCase().includes(needle));
  const pick = useSuPick(rows, r => r.key);
  const cur = pick.cur;
  const ready = !!cfg && items.some(i => i.is_open);
  const edit = async (r) => { try { setOpen({ edit: r, detail: await loadAuditDetail(r.chk_audit) }); } catch (e) { toast.error(`${tr('อ่านใบตรวจไม่ได้')}: ${e.message}`); } };
  const act = (r) => (r.todo ? setOpen({ area: r.act_area }) : edit(r));
  const remove = async () => {
    if (!await askConfirm(`${tr('ลบใบตรวจ')} ${cur.audit_no} ?`)) return;
    if (checkWrite(await supabase.rpc('chk_delete_audit', { p_audit: cur.chk_audit }), tr('ลบใบตรวจ'))) { toast.success(tr('ลบแล้ว')); reload(); }
  };
  const can = rights.audit && ready && !!l.data;
  const NO = !rights.audit ? 'ตรวจได้เฉพาะผู้ตรวจหรือคณะกรรมการของปีนี้' : !ready ? 'ยังไม่ได้ตั้งเกณฑ์หรือข้อตรวจ' : 'กำลังโหลด…';
  const why = can ? (cur ? 'พื้นที่นี้ยังไม่ตรวจ กดเพิ่ม' : PICK_FIRST) : NO;
  const fallback = useSuTools([
    { key: 'add', label: 'เพิ่ม', disabled: !can, why: NO, onClick: () => setOpen({ area: cur?.act_area || '' }) },
    { key: 'edit', label: 'แก้ไข', disabled: !can || !cur || cur.todo, why, onClick: () => edit(cur) },
    { key: 'delete', label: 'ลบ', disabled: !can || !cur || cur.todo, why, onClick: remove },
  ]);
  return (
    <Body>
      <StdFilterBar crumbs={[{ label: 'ตรวจตามพื้นที่' }]}>{lead}
        <select style={sel} value={topic} onChange={e => setTopic(e.target.value)} aria-label={tr('หัวข้อย่อย')}>
          <option value="">{tr('ทุกหัวข้อย่อย')}</option>{topics.filter(t => t.is_open || t.chk_topic === topic).map(t => <option key={t.chk_topic} value={t.chk_topic}>{t.topic_name}</option>)}
        </select>
        <select style={sel} value={month} onChange={e => { const v = e.target.value; setMonth(v === 'week' ? v : Number(v)); if (v === 'week' && planned) setTopic(planned); }} aria-label={tr('ช่วงเวลา')}>
          {week && <option value="week">{`${tr('สัปดาห์นี้')} ${fmtDate(week.start)} - ${fmtDate(week.end)}`}</option>}
          <option value={0}>{tr('ทุกเดือน')}</option>{monthsShort().map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <ClearFiltersBtn keep={KEEP} onClear={(topic !== first.topic || month !== first.month) ? () => { setTopic(first.topic); setMonth(first.month); } : undefined} />
      </StdFilterBar>
      {fallback}
      {!ready && <NoticeBar tone="warn">{tr('ยังตรวจไม่ได้ ต้องตั้งเกณฑ์ผ่านที่ Setting หัวข้อ ตั้งค่ารายปี และข้อตรวจที่หัวข้อ แบบตรวจ ก่อน')}</NoticeBar>}
      {!l.data ? <Wait l={l} /> : !rows.length ? <Blank>{tr('ไม่พบพื้นที่')}</Blank> : (
        <Table cols={['พื้นที่', 'สถานะ', '%', 'วันที่ตรวจ', 'หัวข้อย่อย', 'ผู้ตรวจ', 'เลขที่']}>
          {rows.map(r => (
            <tr key={r.key} {...pick.row(r, can ? act : undefined)}>
              <td style={td}>{areaLabel(areaOf.get(r.act_area))}</td>
              <td style={mid}>{r.todo ? <CheckState tone="warn">{tr('ยังไม่ตรวจ')}</CheckState> : <CheckState tone={r.result === 'PASS' ? 'ok' : 'bad'}>{tr(r.result === 'PASS' ? 'ผ่าน' : 'ต้องปรับปรุง')}</CheckState>}</td>
              <td style={num}>{r.todo ? '-' : Number(r.percent_score).toFixed(2)}</td>
              <td style={mid}>{r.todo ? '-' : fmtDate(r.audited_on)}</td>
              <td style={td}>{r.todo ? '-' : topicName(r.topics)}</td>
              <td style={td}>{r.todo ? '-' : names(r.auditors)}</td>
              <td style={td}>{r.audit_no || '-'}</td>
            </tr>))}
        </Table>)}
      {open && <AuditModal activity={activity} year={year} base={base} edit={open.edit} detail={open.detail} area={open.area} topic={topic} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); reload(); }} />}
    </Body>
  );
}

export function IssueTab({ activity, year, base, lead, q, tick, reload }) {
  const l = useLoad(`issue|${activity.code}|${year}`, tick, () => loadIssues(activity.code, year));
  const [st, setSt] = useState('todo');
  const [area, setArea] = useState('');
  const [open, setOpen] = useState(null);
  const today = localDateStr();
  const areaOf = new Map(base.areas.map(a => [a.act_area, a]));
  const needle = q.trim().toLowerCase();
  const rows = (l.data || []).map(r => ({ ...r, st: issueState(r, today) }))
    .filter(r => (!st || (st === 'todo' ? r.st !== 'CLOSED' : r.st === st)) && (!area || r.act_area === area)
      && (!needle || `${r.issue_no} ${areaLabel(areaOf.get(r.act_area))} ${r.item_name} ${r.description} ${names(r.owners)}`.toLowerCase().includes(needle)))
    .sort((a, b) => String(a.due_date).localeCompare(String(b.due_date)) || String(a.issue_no).localeCompare(String(b.issue_no)));
  const pick = useSuPick(rows, r => r.chk_issue);
  const fallback = useSuTools([
    { key: 'edit', label: 'แก้ไข', disabled: !pick.cur, why: PICK_FIRST, onClick: () => setOpen(pick.cur) },
  ]);
  return (
    <Body>
      <StdFilterBar crumbs={[{ label: 'Issue' }]}>{lead}
        <AreaSelect areas={base.areas} value={area} onChange={setArea} />
        <select style={sel} value={st} onChange={e => setSt(e.target.value)} aria-label={tr('สถานะ')}>
          <option value="todo">{tr('ยังไม่ปิด')}</option><option value="">{tr('ทุกสถานะ')}</option>
          {Object.entries(ISSUE_STATE).map(([k, m]) => <option key={k} value={k}>{tr(m.label)}</option>)}
        </select>
        <ClearFiltersBtn keep={KEEP} onClear={(st !== 'todo' || area) ? () => { setSt('todo'); setArea(''); } : undefined} />
      </StdFilterBar>
      {fallback}
      {!l.data ? <Wait l={l} /> : !rows.length ? <Blank>{tr('ไม่มี Issue ตามตัวกรอง')}</Blank> : (
        <Table cols={['เลขที่', 'พื้นที่', 'ปัญหาที่พบ', 'คะแนน', 'ผู้รับผิดชอบ', 'กำหนดเสร็จ', 'สถานะ']}>
          {rows.map(r => (
            <tr key={r.chk_issue} {...pick.row(r, setOpen)}>
              <td style={td}>{r.issue_no}</td><td style={td}>{areaLabel(areaOf.get(r.act_area))}</td><td style={td}>{r.description}</td><td style={num}>{r.score}</td>
              <td style={td}>{r.owners.length ? names(r.owners) : tr('ยังไม่มีผู้รับผิดชอบ')}</td>
              <td style={{ ...mid, color: r.st === 'OVERDUE' ? 'var(--red)' : undefined }}>{fmtDate(r.due_date)}</td>
              <td style={mid}><CheckState tone={ISSUE_STATE[r.st].tone}>{tr(ISSUE_STATE[r.st].label)}</CheckState></td>
            </tr>))}
        </Table>)}
      {open && <IssueModal issue={open} state={issueState(open, today)} area={areaLabel(areaOf.get(open.act_area))} rights={base.rights} onClose={() => setOpen(null)} onDone={() => { setOpen(null); reload(); }} />}
    </Body>
  );
}

export function ResultTab({ activity, year, base, lead, q, tick }) {
  const l = useLoad(`part|${activity.code}|${year}`, tick, () => loadParts(activity.code, year));
  const areaOf = new Map(base.areas.map(a => [a.act_area, a]));
  const pass = base.cfg ? Number(base.cfg.pass_percent) : null;
  const parts = l.data || [];
  const byName = (a, b) => a.name.localeCompare(b.name, 'th', { numeric: true });
  const hit = (r) => r.name.toLowerCase().includes(q.trim().toLowerCase());
  const areas = percentBy(parts, p => p.act_area).map(r => ({ ...r, name: areaLabel(areaOf.get(r.key)) })).filter(hit).sort(byName);
  const topics = percentBy(parts, p => p.chk_topic).filter(hit).sort(byName);
  const chart = monthPercents(parts).map((value, i) => ({ name: monthsShort()[i], value }));
  const block = (title, first, rows) => (
    <div style={{ minWidth: 0 }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 8 }}>{title}</div>
      {rows.length ? <Table cols={[first, '% คะแนน', 'จำนวนครั้ง', 'ตรวจล่าสุด']}>
        {rows.map(r => <tr key={r.key}><td style={td}>{r.name}</td><td style={{ ...num, fontWeight: 700, color: pass == null ? undefined : r.percent >= pass ? 'var(--green)' : 'var(--red)' }}>{r.percent.toFixed(2)}</td><td style={num}>{r.audits}</td><td style={mid}>{fmtDate(r.last)}</td></tr>)}
      </Table> : <Blank>{tr('ไม่พบข้อมูล')}</Blank>}
    </div>);
  return (
    <Body>
      <StdFilterBar crumbs={[{ label: 'ภาพรวม' }]}>{lead}</StdFilterBar>
      {!l.data ? <Wait l={l} /> : !parts.length ? <Blank>{tr('ปีนี้ยังไม่มีใบตรวจ')}</Blank> : <>
        <StdBarChart title={`${tr('คะแนนตรวจรายเดือน')} ${activity.name} ${yearDisplay(year)}`} data={chart} color="var(--accent)" seriesLabel={tr('% คะแนน')} unit="%" digits={1}
          yMax={100} yTicks={[0, 25, 50, 75, 100]} yTitle={tr('% คะแนน')} tooltipName={tr('คะแนน')} targets={pass == null ? [] : [{ value: pass, label: ' ' /* บอกเกณฑ์ที่คำอธิบายสีแล้ว ป้ายในกราฟทับแท่งเดือนท้าย */, legend: `${tr('เกณฑ์ผ่าน')} ${pass}%` }]} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 380px), 1fr))', gap: 16, alignItems: 'start' }}>
          {block(tr('รายพื้นที่'), 'พื้นที่', areas)}{block(tr('รายหัวข้อย่อย'), 'หัวข้อย่อย', topics)}
        </div>
      </>}
    </Body>
  );
}

/** คนในทีมของกิจกรรมนี้ อยู่กิจกรรมไหนอีกบ้าง (นับทุกกิจกรรม รวม 5S) · ไม่รวมทีม KYT รายแผนก (คนละชุดกับทีมรับผิดชอบกิจกรรม) */
export function PeopleTab({ code, year, yearPick, q, tick }) {
  const l = useLoad(`people|${year}`, tick, () => loadPeople(year));
  const acts = l.data?.acts || [];
  const nameOf = new Map(acts.map(a => [a.code, a.name]));
  const say = (a) => `${nameOf.get(a.activity) || a.activity} (${a.roles.map(r => tr(r)).join(', ')})`;
  const needle = q.trim().toLowerCase();
  const rows = peopleRows(l.data?.team || [], acts.map(a => a.code)).filter(p => p.acts.some(a => a.activity === code)).map(p => ({ ...p, text: p.acts.map(say).join(' · ') })).filter(p => !needle || `${p.code} ${p.name} ${p.text}`.toLowerCase().includes(needle));
  return (
    <Body>
      <StdFilterBar crumbs={[{ label: 'คนกับกิจกรรม' }]}>{yearPick}</StdFilterBar>
      {!l.data ? <Wait l={l} /> : !rows.length ? <Blank>{tr(needle ? 'ไม่พบคนที่ค้นหา' : 'กิจกรรมนี้ยังไม่ได้ตั้งทีมของปีนี้')}</Blank> : (
        <Table cols={['รหัส', 'ชื่อ', 'จำนวนกิจกรรม', 'กิจกรรมและตำแหน่ง']}>
          {rows.map(p => <tr key={p.code}><td style={{ ...mid, width: 90 }}>{p.code}</td><td style={{ ...td, width: 220 }}>{p.name || '-'}</td><td style={{ ...num, width: 120 }}>{p.acts.length}</td><td style={{ ...td, width: '60%' }} className="tbl-grow">{p.text}</td></tr>)}
        </Table>)}
    </Body>
  );
}
