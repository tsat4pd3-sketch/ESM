/* ══ ✅ แบบตรวจ (หน้าจัดการข้อมูล · UI §6.73 — กรองแค่ เปิด/ปิด) ══
   ตารางเดียว (26/12 · คำสั่ง user "ลดตาราง"): หัวข้อย่อย = แถวหัวกลุ่ม (พับได้) + สัปดาห์ที่ตรวจ (`chk_plan` · 1 สัปดาห์ = 1 หัวข้อ) · ใต้หัวข้อ = ข้อตรวจ
   ปุ่มบนทำกับแถวที่กด · จัดแผนทั้งปี = วนหัวข้อลงหลายสัปดาห์ (`WeekFill.jsx`) · ข้อที่ใช้ตรวจแล้วลบไม่ได้ ให้ปิดแทน */
import { Fragment, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import Field from '../../components/Field';
import BusyButton from '../../components/BusyButton';
import OpenCloseFilter from '../../components/OpenCloseFilter';
import Segmented from '../../components/Segmented';
import ClearFiltersBtn from '../../components/ClearFiltersBtn';
import StdFilterBar from '../../components/StdFilterBar';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { yearDisplay } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { Blank, Body, PICK_FIRST, Table, linkBtn, num, td, useSuPick, useSuTools } from '../storeUsage/suUi';
import { stamp } from '../activity5s/sections';
import { KEEP, inp } from './parts';
import { yearWeeks } from './chk.js';
import { weeksOf } from './auditSheets.js';
import WeekFill, { WeekPick } from './WeekFill';
import { YearModal } from './useYearSetting';
import SheetUpload, { downloadForm } from './SheetIO';

const NO = 'แก้แบบตรวจได้เฉพาะคณะกรรมการของกิจกรรมนี้';
const nextNo = (rows, k) => Math.max(0, ...rows.map(r => r[k])) + 1;
const group = { ...td, fontWeight: 700, background: 'var(--bg3)' };

export default function FormTab({ activity, year, base, lead, q, reload }) {
  const { topics, items, plan, rights } = base;
  const weeks = yearWeeks(year);
  const [closed, setClosed] = useState(false);
  const [form, setForm] = useState(null);      // { kind: 'topic'|'item', id?, topic?, no, name, max, open, weeks? }
  const [fold, setFold] = useState([]);        // หัวข้อที่พับไว้
  const [pop, setPop] = useState(null);        // 'year' = ตั้งเกณฑ์ของปี · 'fill' = จัดแผนทั้งปี
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState(false);
  const hit = (s) => String(s).toLowerCase().includes(q.trim().toLowerCase());
  /* มองที่ "ปิด" = หัวข้อที่ปิด + หัวข้อที่มีข้อตรวจปิดอยู่ (ไม่งั้นหาข้อที่ปิดไม่เจอ) */
  const itemsOf = (t) => items.filter(i => i.chk_topic === t.chk_topic && i.is_open !== closed).sort((a, b) => a.item_no - b.item_no);
  const topicRows = topics.filter(t => (closed ? !t.is_open || itemsOf(t).length : t.is_open) && (hit(t.topic_name) || itemsOf(t).some(i => hit(i.item_name))));
  const itemRows = (t) => itemsOf(t).filter(i => hit(t.topic_name) || hit(i.item_name));
  const isOpen = (t) => !!q.trim() || !fold.includes(t.chk_topic);
  const flip = (id) => setFold(f => (f.includes(id) ? f.filter(x => x !== id) : [...f, id]));
  const rows = topicRows.flatMap(t => [{ key: t.chk_topic, kind: 'topic', r: t }, ...(isOpen(t) ? itemRows(t).map(i => ({ key: i.chk_item, kind: 'item', r: i })) : [])]);
  const pick = useSuPick(rows, r => r.key);
  const cur = pick.cur;

  const blank = (kind, id = form?.topic || cur?.r.chk_topic || topicRows[0]?.chk_topic) => (kind === 'item'
    ? { kind, topic: id, no: nextNo(items.filter(i => i.chk_topic === id), 'item_no'), name: '', max: 5, open: true }
    : { kind, topic: id, no: nextNo(topics, 'topic_no'), name: '', open: true });
  const openEdit = ({ kind, r }) => setForm(kind === 'item'
    ? { kind, id: r.chk_item, topic: r.chk_topic, no: r.item_no, name: r.item_name, max: r.score_max, open: r.is_open }
    : { kind, id: r.chk_topic, no: r.topic_no, name: r.topic_name, open: r.is_open, weeks: plan.filter(p => p.chk_topic === r.chk_topic).map(p => p.week_start) });

  const done = (msg) => { toast.success(msg); setForm(null); reload(); };
  /* สัปดาห์ของหัวข้อที่แก้: เลือกเพิ่ม = เขียนทับหัวข้อเดิมของสัปดาห์นั้น · เอาออก = ลบแผนสัปดาห์นั้น */
  const saveWeeks = async ({ id, weeks: want }) => {
    if (!want) return true;
    const had = plan.filter(p => p.chk_topic === id).map(p => p.week_start);
    const add = want.filter(w => !had.includes(w)), off = had.filter(w => !want.includes(w));
    if (add.length && !checkWriteRows(await supabase.from('chk_plan').upsert(add.map(week_start => ({ week_start, chk_topic: id, activity: activity.code, year, ...stamp() })), { onConflict: 'activity,year,week_start' }).select('week_start'), tr('บันทึกแผน'))) return false;
    return !off.length || checkWriteRows(await supabase.from('chk_plan').delete().eq('activity', activity.code).eq('year', year).eq('chk_topic', id).in('week_start', off).select('week_start'), tr('บันทึกแผน'));
  };
  const save = async () => {
    const f = form; let res;
    setBusy(true);
    const t = f.kind === 'item' ? 'chk_item' : 'chk_topic';
    const row = f.kind === 'item'
      ? { item_no: Number(f.no), item_name: f.name.trim(), score_max: Number(f.max), is_open: f.open, ...stamp() }
      : { topic_no: Number(f.no), topic_name: f.name.trim(), is_open: f.open, ...stamp() };
    res = f.id ? await supabase.from(t).update(row).eq(t, f.id).select(t)
      : await supabase.from(t).insert(f.kind === 'item' ? { ...row, chk_topic: f.topic } : { ...row, activity: activity.code, year }).select(t);
    if (res.error?.code === '23505') { setBusy(false); toast.error(tr('ลำดับนี้มีแล้ว ใช้เลขอื่น')); return; }
    const saved = checkWriteRows(res, tr('บันทึก')) && await saveWeeks(f);
    setBusy(false);
    if (saved) done(tr('บันทึกแล้ว'));
  };
  const remove = async () => {
    const { kind, r } = cur; const t = kind === 'item' ? 'chk_item' : 'chk_topic';
    if (!await askConfirm(`${tr('ลบ')} "${kind === 'item' ? r.item_name : r.topic_name}" ?`)) return;
    const res = await supabase.from(t).delete().eq(t, r[t]).select(t);
    if (res.error?.code === '23503') { toast.error(tr(kind === 'item' ? 'ข้อนี้เคยใช้ตรวจแล้ว ลบไม่ได้ กดแก้ไขแล้วเลือก ปิด แทน' : 'หัวข้อนี้มีข้อตรวจอยู่ ลบไม่ได้ กดแก้ไขแล้วเลือก ปิด แทน')); return; }
    if (checkWriteRows(res, tr('ลบ'))) done(tr('ลบแล้ว'));
  };
  const copyPrev = async () => {
    if (!await askConfirm(`${tr('คัดลอกแบบตรวจจากปี')} ${yearDisplay(year - 1)} ${tr('มาปี')} ${yearDisplay(year)} ?`)) return;
    setBusy(true);
    const res = await supabase.rpc('chk_copy_year', { p_activity: activity.code, p_year: year });
    setBusy(false);
    if (!checkWrite(res, tr('คัดลอกแบบตรวจ'))) return;
    if (res.data?.topics) {
      done(`${tr('คัดลอกแล้ว')} ${res.data.topics} ${tr('หัวข้อ')} ${res.data.items} ${tr('ข้อ')}`);
      setPop('year');   // เป้าแต่ละปีไม่เท่ากัน — คัดลอกมาแล้วเปิดเกณฑ์ให้ตั้งของปีนี้เลย
    } else toast.info(`${tr('ปี')} ${yearDisplay(year - 1)} ${tr('ยังไม่มีแบบตรวจ')}`);
  };

  const off = !rights.manage || busy;
  const ctx = { activity, year, topics, items, plan, weeks };
  const fallback = useSuTools([
    { key: 'export', label: 'ดาวน์โหลด', onClick: () => downloadForm(ctx) },
    { key: 'import', label: 'อัพโหลด', disabled: off, why: NO, onClick: () => setUpload(true) },
    { key: 'add', label: 'เพิ่ม', disabled: off, why: NO, onClick: () => setForm(blank(topics.length ? 'item' : 'topic')) },
    { key: 'edit', label: 'แก้ไข', disabled: off || !cur, why: rights.manage ? PICK_FIRST : NO, onClick: () => openEdit(cur) },
    { key: 'delete', label: 'ลบ', disabled: off || !cur, why: rights.manage ? PICK_FIRST : NO, onClick: remove },
  ]);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const int = (v, a, b) => v !== '' && Number.isInteger(Number(v)) && Number(v) >= a && Number(v) <= b;
  const bad = form && (!form.name.trim() || !int(form.no, 1, 99) || (form.kind === 'item' && !form.topic));
  const tap = (r) => pick.row(r, rights.manage ? () => openEdit(r) : undefined);

  return (
    <Body>
      <StdFilterBar crumbs={[{ label: 'แบบตรวจ' }]}>{lead}<OpenCloseFilter closed={closed} onChange={setClosed} /><ClearFiltersBtn keep={KEEP} onClear={closed ? () => setClosed(false) : undefined} />
        {!topics.length && <button type="button" className="pg-btn" disabled={off} title={rights.manage ? undefined : tr(NO)} onClick={copyPrev}>{tr('คัดลอกปีก่อน')}</button>}
        <button type="button" className="pg-btn" disabled={off || !topics.some(t => t.is_open)} title={rights.manage ? undefined : tr(NO)} onClick={() => setPop('fill')}>{tr('จัดแผนทั้งปี')}</button>
      </StdFilterBar>
      {fallback}
      {!rights.manage && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr(NO)}</div>}
      {topicRows.length ? <Table cols={['ลำดับ', 'หัวข้อและข้อตรวจ', 'คะแนนเต็ม', 'สัปดาห์ที่ตรวจ']}>
        {rows.filter(x => x.kind === 'topic').map(x => {
          const t = x.r, on = isOpen(t);
          return <Fragment key={x.key}>
            <tr data-group="" {...tap(x)}>
              <td style={{ ...group, width: 70, textAlign: 'center' }}>{t.topic_no}</td>
              <td style={{ ...group, width: '60%' }} className="tbl-grow"><button type="button" aria-expanded={on} aria-label={tr(on ? 'พับข้อตรวจ' : 'แสดงข้อตรวจ')} onClick={() => flip(t.chk_topic)} style={{ ...linkBtn, color: 'inherit', padding: '0 8px 0 0' }}>{on ? '▾' : '▸'}</button>{t.topic_name}</td>
              <td style={{ ...group, width: 100 }} />
              <td style={{ ...group, fontWeight: 400 }}>{weeksOf(t.chk_topic, plan, weeks).join(', ') || '-'}</td>
            </tr>
            {on && itemRows(t).map(i => <tr key={i.chk_item} {...tap({ key: i.chk_item, kind: 'item', r: i })}>
              <td style={{ ...num, textAlign: 'center' }}>{t.topic_no}.{i.item_no}</td><td style={{ ...td, paddingLeft: 30 }} className="tbl-grow">{i.item_name}</td><td style={{ ...num, textAlign: 'center' }}>{i.score_max}</td><td style={td} />
            </tr>)}
          </Fragment>;
        })}
      </Table> : <Blank>{tr(closed ? 'ไม่มีหัวข้อหรือข้อที่ปิด' : q ? 'ไม่พบหัวข้อที่ค้นหา' : 'ปีนี้ยังไม่มีหัวข้อย่อย')}</Blank>}
      {pop === 'year' && <YearModal activity={activity} year={year} onClose={() => setPop(null)} onDone={() => { setPop(null); reload(); }} />}
      {pop === 'fill' && <WeekFill activity={activity} year={year} weeks={weeks} topics={topics} plan={plan} onClose={() => setPop(null)} onDone={() => { setPop(null); reload(); }} />}
      {upload && <SheetUpload kind="form" ctx={ctx} onClose={() => setUpload(false)} onDone={() => { setUpload(false); reload(); }} />}
      {form && (
        <Modal width={560} busy={busy} onClose={() => setForm(null)}
          title={tr(form.id ? 'แก้ไข' : 'เพิ่ม')}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setForm(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" busy={busy} disabled={bad} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
          <Body>
            <>
              {!form.id && topics.length > 0 && <div><Segmented value={form.kind} onChange={k => setForm(blank(k))} label={tr('เพิ่มอะไร')} options={[{ value: 'item', label: 'ข้อตรวจ' }, { value: 'topic', label: 'หัวข้อย่อย' }]} /></div>}
              {form.kind === 'item' && (form.id ? <div style={{ fontSize: 13 }}>{tr('หัวข้อย่อย')}: <b>{topics.find(t => t.chk_topic === form.topic)?.topic_name}</b></div>
                : <Field label={tr('หัวข้อย่อย')}><select style={inp} value={form.topic || ''} onChange={e => setForm(f => ({ ...blank('item', e.target.value), name: f.name, max: f.max }))}>{topics.map(t => <option key={t.chk_topic} value={t.chk_topic}>{t.topic_no}. {t.topic_name}</option>)}</select></Field>)}
              <Field label={tr(form.kind === 'item' ? 'ข้อตรวจ' : 'ชื่อหัวข้อย่อย')}>{form.kind === 'item' ? <textarea rows={3} maxLength={300} style={{ ...inp, resize: 'vertical' }} value={form.name} onChange={set('name')} /> : <input maxLength={120} style={inp} value={form.name} onChange={set('name')} />}</Field>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                <Field label={tr('ลำดับ')}><input type="number" min="1" max="99" style={inp} value={form.no} onChange={set('no')} /></Field>
                {form.kind === 'item' && <Field label={tr('คะแนนเต็ม')}><select style={inp} value={form.max} onChange={set('max')}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n}</option>)}</select></Field>}
              </div>
              {form.id && <Field label={tr('การใช้งาน')}><OpenCloseFilter closed={!form.open} onChange={c => setForm(f => ({ ...f, open: !c }))} /></Field>}
              {form.weeks && <Field label={tr('สัปดาห์ที่ตรวจ')}><WeekPick weeks={weeks} plan={plan} topics={topics} self={form.id} value={form.weeks} onChange={w => setForm(f => ({ ...f, weeks: w }))} /></Field>}
            </>
          </Body>
        </Modal>
      )}
    </Body>
  );
}
