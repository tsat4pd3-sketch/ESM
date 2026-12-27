/* ══ 📅 สัปดาห์ที่ตรวจ (แถว `act_task` ที่มี `chk_topic` · 26/12 · รวมตาราง 27/12) — 1 สัปดาห์ (จันทร์ถึงอาทิตย์) = 1 หัวข้อย่อย ══
   `WeekPick` = เลือกสัปดาห์ของหัวข้อเดียว (ใน popup แก้ไขหัวข้อ) · `WeekFill` = วนหลายหัวข้อลงหลายสัปดาห์ทีเดียว
   หน้า ตรวจตามพื้นที่ เปิดมาที่หัวข้อของสัปดาห์นี้ */
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import Field from '../../components/Field';
import BusyButton from '../../components/BusyButton';
import { checkWriteRows } from '../../utils/dbWrite';
import { fmtDate, yearDisplay } from '../../utils/dateFormat';
import { weekMonday } from '../../utils/timeRange';
import { localDateStr } from '../../utils/workDate';
import { tr } from '../../utils/i18n';
import { Body } from '../storeUsage/suUi';
import { stamp } from '../activity5s/sections';
import { rotateWeeks } from './chk.js';
import { inp, pickChip } from './parts';

const span = (w) => `${fmtDate(w.start)} - ${fmtDate(w.end)}`;

/** ปุ่มเลขสัปดาห์ทั้งปี · เส้นประ = เป็นของหัวข้ออื่นอยู่ (กดเลือก = ย้ายมาหัวข้อนี้) */
export function WeekPick({ weeks, plan, topics, self, value, onChange }) {
  const other = new Map(plan.filter(p => p.chk_topic !== self).map(p => [p.week_start, topics.find(t => t.chk_topic === p.chk_topic)?.topic_name]));
  const now = weekMonday(localDateStr());
  const moved = value.filter(w => other.has(w)).length;
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(40px, 1fr))', gap: 4 }}>
        {weeks.map(w => {
          const on = value.includes(w.start), own = other.get(w.start);
          return <button key={w.start} type="button" aria-pressed={on} title={`${span(w)}${own ? ` · ${own}` : ''}${w.start === now ? ` · ${tr('สัปดาห์นี้')}` : ''}`}
            style={{ ...pickChip(on), padding: '5px 0', borderRadius: 'var(--r-sm)', ...(own && !on ? { borderStyle: 'dashed', color: 'var(--muted)' } : null), ...(w.start === now ? { textDecoration: 'underline' } : null) }}
            onClick={() => onChange(on ? value.filter(x => x !== w.start) : [...value, w.start])}>{w.no}</button>;
        })}
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>{moved ? <>{tr('ย้ายมาจากหัวข้ออื่น')} <b>{moved}</b> {tr('สัปดาห์')}</> : tr('เส้นประ = สัปดาห์ของหัวข้ออื่น · ชี้ที่เลขเพื่อดูวันที่')}</div>
    </>
  );
}

export default function WeekFill({ activity, year, weeks, topics, plan, onClose, onDone }) {
  const open = topics.filter(t => t.is_open);
  const had = new Map(plan.map(p => [p.week_start, p.chk_topic]));
  const now = weekMonday(localDateStr());
  const [f, setF] = useState(() => ({ from: (weeks.find(w => w.start >= now && !had.has(w.start)) || weeks[0]).start, to: weeks[weeks.length - 1].start, picked: open.map(t => t.chk_topic) }));
  const [busy, setBusy] = useState(false);
  const fill = rotateWeeks(weeks, f.picked, f.from, f.to);
  const over = fill.filter(x => had.has(x.week_start) && had.get(x.week_start) !== x.chk_topic).length;
  const flip = (id) => setF(x => ({ ...x, picked: x.picked.includes(id) ? x.picked.filter(i => i !== id) : [...x.picked, id] }));
  const save = async () => {
    setBusy(true);
    const res = await supabase.from('act_task').upsert(fill.map(x => ({ ...x, activity: activity.code, year, ...stamp() })), { onConflict: 'activity,year,week_start' }).select('week_start');
    setBusy(false);
    if (checkWriteRows(res, tr('บันทึกแผน'))) { toast.success(`${tr('จัดแผนแล้ว')} ${fill.length} ${tr('สัปดาห์')}`); onDone(); }
  };
  const weekSel = (k) => (
    <select style={inp} value={f[k]} onChange={e => { const v = e.target.value; setF(x => ({ ...x, [k]: v })); }}>{weeks.map(w => <option key={w.start} value={w.start}>{`${tr('สัปดาห์')} ${w.no} · ${span(w)}`}</option>)}</select>);
  return (
    <Modal width={560} busy={busy} onClose={onClose} title={`${tr('จัดแผนตรวจ')} ${activity.name} ${yearDisplay(year)}`}
      footer={<><button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ยกเลิก')}</button><BusyButton variant="primary" busy={busy} disabled={!fill.length} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
      <Body>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
          <Field label={tr('เริ่มสัปดาห์')}>{weekSel('from')}</Field>
          <Field label={tr('ถึงสัปดาห์')}>{weekSel('to')}</Field>
        </div>
        <Field label={tr('หัวข้อที่วน (เรียงตามที่กดเลือก)')}>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>{open.map(t => { const at = f.picked.indexOf(t.chk_topic); return <button key={t.chk_topic} type="button" aria-pressed={at >= 0} style={pickChip(at >= 0)} onClick={() => flip(t.chk_topic)}>{at >= 0 ? `${at + 1}. ` : ''}{t.topic_name}</button>; })}</div>
        </Field>
        <div style={{ fontSize: 13 }}>{fill.length ? <>{tr('จะจัดแผน')} <b>{fill.length}</b> {tr('สัปดาห์')}{over ? <> · {tr('เปลี่ยนของเดิม')} <b>{over}</b></> : null}</> : tr('เลือกหัวข้ออย่างน้อย 1 หัวข้อ และให้สัปดาห์เริ่มอยู่ก่อนสัปดาห์สุดท้าย')}</div>
      </Body>
    </Modal>
  );
}
