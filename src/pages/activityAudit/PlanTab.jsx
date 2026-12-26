/* ══ 📅 แผนตรวจ (หน้าจัดการข้อมูล · 26/12) — 1 สัปดาห์ = 1 หัวข้อย่อย ══
   user: "ตามหัวข้อว่าสัปดาห์นั้นจะตรวจเรื่องอะไร" · เพิ่ม = จัดหลายสัปดาห์ทีเดียว (วนหัวข้อ) · แก้ไข/ลบ = สัปดาห์ที่เลือก
   หน้า ตรวจตามพื้นที่ เปิดมาที่หัวข้อของสัปดาห์นี้ตามแผน */
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import Field from '../../components/Field';
import BusyButton from '../../components/BusyButton';
import ClearFiltersBtn from '../../components/ClearFiltersBtn';
import StdFilterBar from '../../components/StdFilterBar';
import NoticeBar from '../../components/NoticeBar';
import { askConfirm } from '../../utils/askConfirm';
import { checkWriteRows } from '../../utils/dbWrite';
import { fmtDate, yearDisplay } from '../../utils/dateFormat';
import { weekMonday } from '../../utils/timeRange';
import { localDateStr } from '../../utils/workDate';
import { tr } from '../../utils/i18n';
import { Blank, Body, PICK_FIRST, Table, num, td, useSuPick, useSuTools } from '../storeUsage/suUi';
import { stamp } from '../activity5s/sections';
import { rotateWeeks, yearWeeks } from './chk.js';
import { KEEP, inp, pickChip } from './parts';

const NO = 'แก้แผนได้เฉพาะคณะกรรมการของกิจกรรมนี้';
const span = (w) => `${fmtDate(w.start)} - ${fmtDate(w.end)}`;

export default function PlanTab({ activity, year, base, lead, q, reload }) {
  const { topics, plan, rights } = base;
  const [form, setForm] = useState(null);   // { kind: 'fill', from, to, picked } | { kind: 'one', week, topic }
  const [busy, setBusy] = useState(false);
  const weeks = yearWeeks(year);
  const now = weekMonday(localDateStr());
  const topicOf = new Map(plan.map(p => [p.week_start, topics.find(t => t.chk_topic === p.chk_topic)]));
  const open = topics.filter(t => t.is_open);
  const needle = q.trim().toLowerCase();
  const rows = weeks.filter(w => !needle || `${w.no} ${span(w)} ${topicOf.get(w.start)?.topic_name || ''}`.toLowerCase().includes(needle));
  const pick = useSuPick(rows, w => w.start);
  const cur = pick.cur;

  const write = async (list, msg) => {
    setBusy(true);
    const res = await supabase.from('chk_plan').upsert(list.map(x => ({ ...x, activity: activity.code, year, ...stamp() })), { onConflict: 'activity,year,week_start' }).select('week_start');
    setBusy(false);
    if (checkWriteRows(res, tr('บันทึกแผน'))) { toast.success(msg); setForm(null); reload(); }
  };
  const openFill = () => {
    const from = (weeks.find(w => w.start >= now && !topicOf.get(w.start)) || weeks[0]).start;
    setForm({ kind: 'fill', from, to: weeks[weeks.length - 1].start, picked: open.map(t => t.chk_topic) });
  };
  const openOne = (w) => setForm({ kind: 'one', week: w, topic: topicOf.get(w.start)?.chk_topic || open[0]?.chk_topic || '' });
  const remove = async () => {
    if (!await askConfirm(`${tr('ลบแผนของสัปดาห์')} ${cur.no} (${span(cur)}) ?`)) return;
    const res = await supabase.from('chk_plan').delete().eq('activity', activity.code).eq('year', year).eq('week_start', cur.start).select('week_start');
    if (checkWriteRows(res, tr('ลบ'))) { toast.success(tr('ลบแล้ว')); reload(); }
  };

  const ready = open.length > 0;
  const off = !rights.manage || busy || !ready;
  const why = !rights.manage ? NO : !ready ? 'ยังไม่มีหัวข้อย่อย ใส่ที่ แบบตรวจ ก่อน' : PICK_FIRST;
  const fallback = useSuTools([
    { key: 'add', label: 'เพิ่ม', disabled: off, why, onClick: openFill },
    { key: 'edit', label: 'แก้ไข', disabled: off || !cur, why, onClick: () => openOne(cur) },
    { key: 'delete', label: 'ลบ', disabled: off || !cur || !topicOf.get(cur.start), why: cur ? 'สัปดาห์นี้ยังไม่มีแผน' : why, onClick: remove },
  ]);
  const fill = form?.kind === 'fill' ? rotateWeeks(weeks, form.picked, form.from, form.to) : [];
  const over = fill.filter(f => topicOf.get(f.week_start) && topicOf.get(f.week_start).chk_topic !== f.chk_topic).length;
  const flip = (id) => setForm(f => ({ ...f, picked: f.picked.includes(id) ? f.picked.filter(x => x !== id) : [...f.picked, id] }));
  const WeekSel = ({ value, onChange }) => (
    <select style={inp} value={value} onChange={e => onChange(e.target.value)}>{weeks.map(w => <option key={w.start} value={w.start}>{`${tr('สัปดาห์')} ${w.no} · ${span(w)}`}</option>)}</select>);

  return (
    <Body>
      <StdFilterBar crumbs={[{ label: 'แผนตรวจ' }]}>{lead}<ClearFiltersBtn keep={KEEP} /></StdFilterBar>
      {fallback}
      {!rights.manage && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr(NO)}</div>}
      {!ready && <NoticeBar tone="warn">{tr('ยังไม่มีหัวข้อย่อย ใส่ที่ แบบตรวจ ก่อน')}</NoticeBar>}
      {rows.length ? <Table cols={['สัปดาห์', 'วันที่', 'หัวข้อที่ตรวจ']}>
        {rows.map(w => <tr key={w.start} {...pick.row(w, off ? undefined : openOne)}>
          <td style={{ ...num, width: 80, textAlign: 'center' }}>{w.no}</td>
          <td style={{ ...td, width: 260 }}>{span(w)}{w.start === now ? ` (${tr('สัปดาห์นี้')})` : ''}</td>
          <td style={{ ...td, width: '60%' }}>{topicOf.get(w.start)?.topic_name || '-'}</td>
        </tr>)}
      </Table> : <Blank>{tr('ไม่พบสัปดาห์ที่ค้นหา')}</Blank>}
      {form && (
        <Modal width={560} busy={busy} onClose={() => setForm(null)} title={form.kind === 'fill' ? `${tr('จัดแผนตรวจ')} ${activity.name} ${yearDisplay(year)}` : `${tr('สัปดาห์')} ${form.week.no} · ${span(form.week)}`}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setForm(null)}>{tr('ยกเลิก')}</button>
            <BusyButton variant="primary" busy={busy} disabled={form.kind === 'fill' ? !fill.length : !form.topic}
              onClick={() => (form.kind === 'fill' ? write(fill, `${tr('จัดแผนแล้ว')} ${fill.length} ${tr('สัปดาห์')}`) : write([{ week_start: form.week.start, chk_topic: form.topic }], tr('บันทึกแล้ว')))}>{tr('บันทึก')}</BusyButton></>}>
          <Body>
            {form.kind === 'fill' ? <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
                <Field label={tr('เริ่มสัปดาห์')}>{WeekSel({ value: form.from, onChange: v => setForm(f => ({ ...f, from: v })) })}</Field>
                <Field label={tr('ถึงสัปดาห์')}>{WeekSel({ value: form.to, onChange: v => setForm(f => ({ ...f, to: v })) })}</Field>
              </div>
              <Field label={tr('หัวข้อที่วน (เรียงตามที่กดเลือก)')}>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{open.map(t => { const at = form.picked.indexOf(t.chk_topic); return <button key={t.chk_topic} type="button" aria-pressed={at >= 0} style={pickChip(at >= 0)} onClick={() => flip(t.chk_topic)}>{at >= 0 ? `${at + 1}. ` : ''}{t.topic_name}</button>; })}</div>
              </Field>
              <div style={{ fontSize: 13 }}>{fill.length ? <>{tr('จะจัดแผน')} <b>{fill.length}</b> {tr('สัปดาห์')}{over ? <> · {tr('เปลี่ยนของเดิม')} <b>{over}</b></> : null}</> : tr('เลือกหัวข้ออย่างน้อย 1 หัวข้อ และให้สัปดาห์เริ่มอยู่ก่อนสัปดาห์สุดท้าย')}</div>
            </> : (
              <Field label={tr('หัวข้อที่ตรวจ')}><select style={inp} value={form.topic} onChange={e => setForm(f => ({ ...f, topic: e.target.value }))}>
                {topics.filter(t => t.is_open || t.chk_topic === form.topic).map(t => <option key={t.chk_topic} value={t.chk_topic}>{t.topic_name}</option>)}</select></Field>
            )}
          </Body>
        </Modal>
      )}
    </Body>
  );
}
