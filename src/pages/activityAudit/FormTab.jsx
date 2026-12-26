/* ══ ✅ แบบตรวจ (หน้าจัดการข้อมูล · UI §6.73 — กรองแค่ เปิด/ปิด) ══
   ซ้าย = หัวข้อย่อย · ขวา = ข้อตรวจของหัวข้อที่เลือก · ปุ่มบนทำกับแถวที่กดล่าสุด · ข้อที่ใช้ตรวจแล้วลบไม่ได้ ให้ปิดแทน */
import { useState } from 'react';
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
import { Blank, Body, PICK_FIRST, Table, num, td, useSuPick, useSuTools } from '../storeUsage/suUi';
import { stamp } from '../activity5s/sections';
import { KEEP, inp } from './parts';
import SheetUpload, { downloadForm } from './SheetIO';

const NO = 'แก้แบบตรวจได้เฉพาะคณะกรรมการของกิจกรรมนี้';
const nextNo = (rows, k) => Math.max(0, ...rows.map(r => r[k])) + 1;
const head = { fontSize: 14, fontWeight: 700, marginBottom: 8 };

export default function FormTab({ activity, year, base, lead, q, reload }) {
  const { cfg, topics, items, rights } = base;
  const [closed, setClosed] = useState(false);
  const [last, setLast] = useState('topic');   // ตารางที่กดล่าสุด
  const [form, setForm] = useState(null);      // { kind: 'topic'|'item'|'cfg', id?, no, name, max, open } · cfg = { pass, issue, days }
  const [busy, setBusy] = useState(false);
  const [upload, setUpload] = useState(false);
  const hit = (s) => String(s).toLowerCase().includes(q.trim().toLowerCase());
  /* มองที่ "ปิด" = หัวข้อที่ปิด + หัวข้อที่มีข้อตรวจปิดอยู่ (ไม่งั้นหาข้อที่ปิดไม่เจอ) */
  const itemsOf = (t) => items.filter(i => i.chk_topic === t.chk_topic && i.is_open !== closed).sort((a, b) => a.item_no - b.item_no);
  const topicRows = topics.filter(t => (closed ? !t.is_open || itemsOf(t).length : t.is_open) && (hit(t.topic_name) || itemsOf(t).some(i => hit(i.item_name))));
  const tp = useSuPick(topicRows, r => r.chk_topic);
  const topic = tp.cur || topicRows[0] || null;
  const itemRows = topic ? itemsOf(topic).filter(i => hit(topic.topic_name) || hit(i.item_name)) : [];
  const ip = useSuPick(itemRows, r => r.chk_item);
  const cur = last === 'item' ? ip.cur && { kind: 'item', r: ip.cur } : tp.cur && { kind: 'topic', r: tp.cur };

  const blank = (kind) => (kind === 'item'
    ? { kind, no: nextNo(items.filter(i => i.chk_topic === topic?.chk_topic), 'item_no'), name: '', max: 5, open: true }
    : { kind, no: nextNo(topics, 'topic_no'), name: '', open: true });
  const openEdit = (kind, r) => setForm(kind === 'item'
    ? { kind, id: r.chk_item, no: r.item_no, name: r.item_name, max: r.score_max, open: r.is_open }
    : { kind, id: r.chk_topic, no: r.topic_no, name: r.topic_name, open: r.is_open });
  const openCfg = (c = cfg) => setForm({ kind: 'cfg', pass: c?.pass_percent ?? '', issue: c?.issue_score ?? 3, days: c?.due_days ?? '' });

  const done = (msg) => { toast.success(msg); setForm(null); reload(); };
  const save = async () => {
    const f = form; let res;
    setBusy(true);
    if (f.kind === 'cfg') {
      res = await supabase.from('chk_config').upsert({ activity: activity.code, year, pass_percent: Number(f.pass), issue_score: Number(f.issue), due_days: Number(f.days), ...stamp() }).select('activity');
    } else {
      const t = f.kind === 'item' ? 'chk_item' : 'chk_topic';
      const row = f.kind === 'item'
        ? { item_no: Number(f.no), item_name: f.name.trim(), score_max: Number(f.max), is_open: f.open, ...stamp() }
        : { topic_no: Number(f.no), topic_name: f.name.trim(), is_open: f.open, ...stamp() };
      res = f.id ? await supabase.from(t).update(row).eq(t, f.id).select(t)
        : await supabase.from(t).insert(f.kind === 'item' ? { ...row, chk_topic: topic.chk_topic } : { ...row, activity: activity.code, year }).select(t);
    }
    setBusy(false);
    if (res.error?.code === '23505') { toast.error(tr('ลำดับนี้มีแล้ว ใช้เลขอื่น')); return; }
    if (checkWriteRows(res, tr('บันทึก'))) done(tr('บันทึกแล้ว'));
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
      /* เป้าแต่ละปีไม่เท่ากัน — คัดลอกมาแล้วเปิดเกณฑ์ให้ตั้งของปีนี้เลย */
      const c = await supabase.from('chk_config').select('pass_percent, issue_score, due_days').eq('activity', activity.code).eq('year', year).maybeSingle();
      openCfg(c.data);
    } else toast.info(`${tr('ปี')} ${yearDisplay(year - 1)} ${tr('ยังไม่มีแบบตรวจ')}`);
  };

  const off = !rights.manage || busy;
  const ctx = { activity, year, topics, items };
  const fallback = useSuTools([
    { key: 'export', label: 'ดาวน์โหลด', onClick: () => downloadForm(ctx) },
    { key: 'import', label: 'อัพโหลด', disabled: off, why: NO, onClick: () => setUpload(true) },
    { key: 'add', label: 'เพิ่ม', disabled: off, why: NO, onClick: () => setForm(blank(topic ? 'item' : 'topic')) },
    { key: 'edit', label: 'แก้ไข', disabled: off || !cur, why: rights.manage ? PICK_FIRST : NO, onClick: () => openEdit(cur.kind, cur.r) },
    { key: 'delete', label: 'ลบ', disabled: off || !cur, why: rights.manage ? PICK_FIRST : NO, onClick: remove },
  ]);
  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }));
  const int = (v, a, b) => v !== '' && Number.isInteger(Number(v)) && Number(v) >= a && Number(v) <= b;
  const bad = form && (form.kind === 'cfg' ? form.pass === '' || !(Number(form.pass) >= 0 && Number(form.pass) <= 100) || !int(form.days, 1, 365) : !form.name.trim() || !int(form.no, 1, 99));
  const tap = (pick, kind, r) => { const p = pick.row(r, rights.manage ? () => openEdit(kind, r) : undefined); return { ...p, onClickCapture: () => setLast(kind), onFocusCapture: () => setLast(kind) }; };

  return (
    <Body>
      <StdFilterBar crumbs={[{ label: 'แบบตรวจ' }]}>{lead}<OpenCloseFilter closed={closed} onChange={setClosed} /><ClearFiltersBtn keep={KEEP} onClear={closed ? () => setClosed(false) : undefined} />
        {!topics.length && <button type="button" className="pg-btn" disabled={off} title={rights.manage ? undefined : tr(NO)} onClick={copyPrev}>{tr('คัดลอกปีก่อน')}</button>}
        <button type="button" className="pg-btn" disabled={off} title={rights.manage ? undefined : tr(NO)} onClick={() => openCfg()}>{cfg ? `${tr('เกณฑ์ผ่าน')} ${Number(cfg.pass_percent)}%` : tr('ตั้งเกณฑ์ผ่าน')}</button>
      </StdFilterBar>
      {fallback}
      {!rights.manage && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr(NO)}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 16, alignItems: 'start' }}>
        <div style={{ minWidth: 0 }}>
          <div style={head}>{tr('หัวข้อย่อย')}</div>
          {topicRows.length ? <Table cols={['ลำดับ', 'หัวข้อย่อย']}>
            {topicRows.map(t => <tr key={t.chk_topic} {...tap(tp, 'topic', t)}><td style={{ ...num, width: 60, textAlign: 'center' }}>{t.topic_no}</td><td style={td}>{t.topic_name}</td></tr>)}
          </Table> : <Blank>{tr(closed ? 'ไม่มีหัวข้อที่ปิด' : q ? 'ไม่พบหัวข้อที่ค้นหา' : 'ปีนี้ยังไม่มีหัวข้อย่อย')}</Blank>}
        </div>
        {topic && <div style={{ minWidth: 0 }}>
          <div style={head}>{tr('ข้อตรวจของ')} "{topic.topic_name}"</div>
          {itemRows.length ? <Table cols={['ลำดับ', 'ข้อตรวจ', 'คะแนนเต็ม']}>
            {itemRows.map(i => <tr key={i.chk_item} {...tap(ip, 'item', i)}><td style={{ ...num, width: 60, textAlign: 'center' }}>{i.item_no}</td><td style={{ ...td, width: '70%' }} className="tbl-grow">{i.item_name}</td><td style={{ ...num, width: 90 }}>{i.score_max}</td></tr>)}
          </Table> : <Blank>{tr(closed ? 'ไม่มีข้อที่ปิด' : 'หัวข้อนี้ยังไม่มีข้อตรวจ')}</Blank>}
        </div>}
      </div>
      {upload && <SheetUpload kind="form" ctx={ctx} onClose={() => setUpload(false)} onDone={() => { setUpload(false); reload(); }} />}
      {form && (
        <Modal width={560} busy={busy} onClose={() => setForm(null)}
          title={form.kind === 'cfg' ? `${tr('เกณฑ์')} ${activity.name} ${yearDisplay(year)}` : tr(form.id ? 'แก้ไข' : 'เพิ่ม')}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setForm(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" busy={busy} disabled={bad} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
          <Body>
            {form.kind === 'cfg' ? <>
              <Field label={tr('เกณฑ์ผ่าน (%)')}><input type="number" min="0" max="100" style={inp} value={form.pass} onChange={set('pass')} /></Field>
              <Field label={tr('เปิด Issue เมื่อคะแนนไม่เกิน')}><select style={inp} value={form.issue} onChange={set('issue')}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></Field>
              <Field label={tr('ให้เวลาแก้ (วัน)')}><input type="number" min="1" max="365" style={inp} value={form.days} onChange={set('days')} /></Field>
            </> : <>
              {!form.id && topic && <div><Segmented value={form.kind} onChange={k => setForm(blank(k))} label={tr('เพิ่มอะไร')} options={[{ value: 'item', label: 'ข้อตรวจ' }, { value: 'topic', label: 'หัวข้อย่อย' }]} /></div>}
              {form.kind === 'item' && <div style={{ fontSize: 13 }}>{tr('หัวข้อย่อย')}: <b>{topic?.topic_name}</b></div>}
              <Field label={tr(form.kind === 'item' ? 'ข้อตรวจ' : 'ชื่อหัวข้อย่อย')}>{form.kind === 'item' ? <textarea rows={3} maxLength={300} style={{ ...inp, resize: 'vertical' }} value={form.name} onChange={set('name')} /> : <input maxLength={120} style={inp} value={form.name} onChange={set('name')} />}</Field>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
                <Field label={tr('ลำดับ')}><input type="number" min="1" max="99" style={inp} value={form.no} onChange={set('no')} /></Field>
                {form.kind === 'item' && <Field label={tr('คะแนนเต็ม')}><select style={inp} value={form.max} onChange={set('max')}>{[5, 4, 3, 2, 1].map(n => <option key={n} value={n}>{n}</option>)}</select></Field>}
              </div>
              {form.id && <Field label={tr('การใช้งาน')}><OpenCloseFilter closed={!form.open} onChange={c => setForm(f => ({ ...f, open: !c }))} /></Field>}
            </>}
          </Body>
        </Modal>
      )}
    </Body>
  );
}
