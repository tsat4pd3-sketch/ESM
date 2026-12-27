/* ══ 📅 Setting → แผนงาน (ทุกกิจกรรม · 28/11) — ตาราง + ฟอร์ม เพิ่ม/แก้ไข/ลบ แผนงาน 2 ชั้น · คืน { tools, body, rows } ══
   ทุกกิจกรรมใช้ตารางเดียว `act_task` แยกด้วย `activity` (27/12 รวม 4 ตาราง) · แถวที่มี `chk_topic` = แผนตรวจรายสัปดาห์ (Lean/Safety)
     แผนตรวจโชว์บน Gantt อย่างเดียว แก้ที่ Setting → แบบตรวจ (คอลัมน์สัปดาห์ที่ตรวจ)
   · คลิกแถว = เลือก (แก้ไข/ลบ) · ดับเบิลคลิก = แก้ไข · ลบข้อหลัก = ข้อย่อยหายด้วย (บอกก่อนลบ)
   · ผู้รับผิดชอบเลือกจากทะเบียนพนักงาน (PersonSelect ผ่าน FormModal type person) · ตาราง/ฟอร์มของกลางจาก 5S
   · 29/11 (คำสั่ง user "แผนงานต้องเพิ่ม แก้ไข ลบได้ · แต่ละปีสร้างแผนตามกลยุทธ์ของทีม · ทุกกิจกรรม"):
     `view: 'gantt'` = Dashboard **ดูอย่างเดียว** (29/11 user ย้ำ "แสดงใน Dashboard ห้าม Import เพิ่ม แก้ไข ลบ — ดูได้อย่างเดียว"
       ⇒ tools ว่าง · Gantt ไม่มีเลือก/ดับเบิลคลิก · แก้ที่ Setting → แผนงาน เท่านั้น) · ปุ่ม "คัดลอกแผนจากปีที่แล้ว" = โครงแผนปีก่อน (วันที่ +1 ปี · % = 0 · ข้อย่อยตามข้อหลัก)
     · `unitOptions` = ข้อหลักผูกโครงการ (Smart Factory · คอลัมน์ unit) · `unitLabel` = ชื่อคอลัมน์ (5S = "ทีม")
   · 🗂️ 03/12 (คำสั่ง user "แผนงานจะมี 5 ส่วน คือ Master Plan, แผนของทีมวิชาการ, แผนของตรวจประเมิน… ต้องส่งให้แต่ละทีม"):
     `planTabs` = ชื่อแผนรวม (เช่น 'Master Plan') ⇒ มีแถบเลือก แผนรวม + แผนรายทีม (`?plan=<unit>`) ทั้ง Dashboard และ Setting
     · แผนรวม = ทุกข้อ · แผนทีม = ข้อหลักที่ `unit` = ทีมนั้น + ข้อย่อยของมัน · เพิ่มข้อหลักตอนอยู่แผนทีม = ผูกทีมนั้นให้เอง */
import { useEffect, useMemo, useState } from 'react';
import Segmented from '../components/Segmented';
import useTabParam from './useTabParam';
import PlanGantt from '../components/PlanGantt';
import PlanUpdateModal from '../components/PlanUpdateModal';
import { dateOfWeek, ownsTask, updateMarks } from './planUpdates.js';
import { myEmployeeCode } from './permissions';
import { weekPlanRows } from './planTasks.js';
import { fetchAllPages } from './fetchByIds';
import { getWorkDate } from './workDate';
import { yearDisplay } from './dateFormat';
import { supabase } from '../supabaseClient';
import { toast } from '../components/Toast';
import { tr } from './i18n';
import { fmtDate } from './dateFormat';
import { checkWrite, checkWriteRows } from './dbWrite';
import { askConfirm } from './askConfirm';
import { FormModal } from '../pages/activity5s/setting';
import { missingField, stamp } from '../pages/activity5s/sections';
import ActFilterBar from '../components/ActFilterBar';

/* วันที่ +1 ปี (สตริงล้วน ไม่ผ่าน Date ท้องถิ่น) · 29 ก.พ. → 28 ก.พ. */
const shiftYear = (d) => {
  if (!d) return null;
  const [y, m, dd] = String(d).slice(0, 10).split('-').map(Number);
  const last = new Date(Date.UTC(y + 1, m, 0)).getUTCDate();
  return `${y + 1}-${String(m).padStart(2, '0')}-${String(Math.min(dd, last)).padStart(2, '0')}`;
};
const TABLE = 'act_task';
const num = (v) => (v === '' || v == null ? null : Number(v));
const txt = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());

const WEEK_WHY = 'แผนตรวจแก้ที่ Setting → แบบตรวจ (สัปดาห์ที่ตรวจ)';
function planCfg(heads, rows, unitOptions, unitLabel = 'โครงการ', unitDefault = null) {
  const headNo = new Map(heads.map(h => [h.act_task, h.sort_no]));
  return {
    dbTable: TABLE, key: 'act_task',
    columns: [
      { key: 'sort_no', label: 'ข้อ', width: 64, render: (r) => (r.parent_id ? `${headNo.get(r.parent_id) ?? '?'}.${r.sort_no}` : String(r.sort_no)) },
      { key: 'title', label: 'รายการ', render: (r) => (r.parent_id ? `↳ ${r.title}` : r.title) },
      ...(unitOptions ? [{ key: 'unit', label: unitLabel, render: (r) => (r.parent_id ? '' : unitOptions.find(o => o.value === r.unit)?.label || r.unit || '-') }] : []),
      { key: 'owner_name', label: 'ผู้รับผิดชอบ', render: (r) => r.owner_name || r.owner_code || '-' },
      { key: 'start_date', label: 'ช่วงเวลา', render: (r) => (r.start_date ? `${fmtDate(r.start_date)} – ${fmtDate(r.end_date)}` : '-') },
      { key: 'progress', label: '%', align: 'right', width: 60, render: (r) => `${r.progress ?? 0}%` },
      { key: 'done_on', label: 'วันที่เสร็จ', render: (r) => (r.done_on ? fmtDate(r.done_on) : '-') },
    ],
    fields: [
      { key: 'title', label: 'รายการ', required: true, wide: true },
      { key: 'parent_id', label: 'อยู่ใต้ข้อหลัก', type: 'select', required: true, allowEmpty: true,
        options: (f) => [{ value: '', label: '— เป็นข้อหลัก —' }, ...heads.filter(h => h.act_task !== f.act_task).map(h => ({ value: h.act_task, label: `${h.sort_no}. ${h.title}` }))] },
      ...(unitOptions ? [{ key: 'unit', label: unitLabel, type: 'select', options: unitOptions, showIf: (f) => !f.parent_id }] : []),
      { key: 'sort_no', label: 'ลำดับ', type: 'number' },
      { key: 'start_date', label: 'วันเริ่ม', type: 'date' },
      { key: 'end_date', label: 'วันจบ', type: 'date' },
      { key: 'progress', label: 'ความคืบหน้า (%)', type: 'number' },
      { key: 'done_on', label: 'วันที่ทำเสร็จ', type: 'date', showIf: (f) => Number(f.progress) >= 100 },
      { key: 'owner_code', label: 'ผู้รับผิดชอบ', type: 'person', codeKey: 'owner_code', nameKey: 'owner_name', wide: true },
      { key: 'note', label: 'หมายเหตุ', wide: true },
    ],
    blank: (year, parent = '') => ({
      year, title: '', parent_id: parent, start_date: '', end_date: '', progress: '0', done_on: '', owner_code: '', owner_name: '', note: '', unit: unitDefault ?? (unitOptions?.[0]?.value || ''),
      sort_no: String(Math.max(0, ...rows.filter(r => (r.parent_id || '') === parent).map(r => Number(r.sort_no) || 0)) + 1),
    }),
    toRow: (f) => ({
      year: Number(f.year), title: f.title.trim(), parent_id: f.parent_id || null, sort_no: num(f.sort_no) ?? 1,
      start_date: f.start_date || null, end_date: f.end_date || null, progress: Math.max(0, Math.min(100, Math.round(num(f.progress) ?? 0))),
      done_on: Number(f.progress) >= 100 ? (f.done_on || null) : null, owner_code: txt(f.owner_code), owner_name: txt(f.owner_name), note: txt(f.note),
      ...(unitOptions ? { unit: f.parent_id ? null : txt(f.unit) } : {}),
    }),
    check: (f) => {
      if (Boolean(f.start_date) !== Boolean(f.end_date)) return 'ระบุวันเริ่มและวันจบให้ครบ (หรือเว้นว่างทั้งคู่)';
      if (f.start_date && f.end_date < f.start_date) return 'วันจบต้องไม่ก่อนวันเริ่ม';
      if (f.parent_id && !f.start_date) return 'ข้อย่อยต้องมีวันเริ่มและวันจบ';
      const p = Number(f.progress);
      return p >= 0 && p <= 100 ? null : 'ความคืบหน้า 0–100%';
    },
    name: (r) => r.title,
    search: (r) => `${r.title} ${r.owner_name || ''} ${r.owner_code || ''} ${r.note || ''}`,
  };
}

/**
 * @param {{ activity: string, year: number, yearPick: any, canEdit: boolean, tick: number, q: string,
 *   reload: () => void, onLoaded?: (err:string) => void, active: boolean, noPermText?: string }} p
 */
export default function usePlanSetting({ activity, year, yearPick, canEdit, tick, q, reload, onLoaded, active, noPermText, view = 'table', unitOptions = null, unitLabel, planTabs = null, leadUnits = null }) {
  const teamOpts = useMemo(() => (planTabs && unitOptions ? unitOptions.filter(o => o.value) : []), [planTabs, unitOptions]);
  const [planTab, setPlanTab] = useTabParam(['all', ...teamOpts.map(o => o.value)], 'all', 'plan');
  const key = `${activity || ''}|${year}|${tick}`;
  const [got, setGot] = useState({ key: null, rows: [], err: '' });
  const [pick, setPick] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!active || !activity) return undefined;
    supabase.from(TABLE).select('*').eq('activity', activity).eq('year', year).order('sort_no').then(({ data, error }) => {
      if (!alive) return;
      setGot({ key, rows: error ? [] : (data || []), err: error ? error.message : '' });
      onLoaded?.(error?.message || '');
    });
    return () => { alive = false; };
  }, [activity, year, key, active, onLoaded]);

  /* 📝 อัพเดทเป็นช่วงเวลา (26/12): คลิกช่วงเวลาบน Gantt → หน้าต่างอัพเดท · อ่านไม่ได้ (ฐานยังไม่มีตาราง) = ปิดฟีเจอร์ Gantt เหมือนเดิม */
  const [upd, setUpd] = useState({ key: null, list: null });
  const [week, setWeek] = useState(null);   // { row, date }
  useEffect(() => {
    let alive = true;
    if (!active || !activity) return undefined;
    supabase.from('act_task_update').select('act_task_update, act_task, on_date, progress, detail, photos, created_at, created_by, created_by_name').eq('activity', activity).eq('year', year)
      .order('on_date', { ascending: false }).limit(1000)
      .then(({ data, error }) => { if (alive) setUpd({ key, list: error ? null : (data || []) }); });
    return () => { alive = false; };
  }, [activity, year, key, active]);
  const updates = upd.key === key ? upd.list : null;
  const marks = useMemo(() => (updates ? updateMarks(updates, year) : undefined), [updates, year]);

  const all = useMemo(() => (got.key === key ? got.rows : []), [got, key]);
  const raw = useMemo(() => all.filter(r => !r.chk_topic), [all]);
  /* 📅 แผนตรวจรายสัปดาห์ (27/12): ชื่อหัวข้อ + พื้นที่ที่ตรวจแล้ว โหลดเฉพาะปีที่มีแผนตรวจ · อ่านไม่ได้ = บอกบนจอ */
  const weeks = useMemo(() => all.filter(r => r.chk_topic), [all]);
  const [wk, setWk] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    if (!weeks.length) return undefined;
    Promise.all([
      supabase.from('chk_topic').select('chk_topic, topic_name').eq('activity', activity).eq('year', year),
      fetchAllPages(() => supabase.from('chk_audit_topic').select('audited_on, act_area, chk_audit, chk_topic').eq('activity', activity).eq('year', year), { orderBy: ['chk_audit', 'chk_topic'] }),
      supabase.from('act02_area').select('act_area').eq('status', 'Active'),
    ]).then(([t, p, a]) => {
      const e = t.error || p.error || a.error;
      if (alive) setWk({ key, err: e ? e.message || String(e) : '', topics: new Map((t.data || []).map(x => [x.chk_topic, x.topic_name])), parts: p.rows || [], areas: new Set((a.data || []).map(x => x.act_area)) });
    });
    return () => { alive = false; };
  }, [weeks, activity, year, key]);
  const [kind, setKind] = useState('all');   // all · task · week
  const loading = active && got.key !== key;
  const heads = useMemo(() => raw.filter(r => !r.parent_id).sort((a, b) => a.sort_no - b.sort_no), [raw]);
  const rows = useMemo(() => heads.flatMap(h => [h, ...raw.filter(r => r.parent_id === h.act_task).sort((a, b) => a.sort_no - b.sort_no)]), [heads, raw]);
  const cfg = useMemo(() => planCfg(heads, raw, unitOptions, unitLabel, planTab !== 'all' ? planTab : null), [heads, raw, unitOptions, unitLabel, planTab]);
  /* หัวหน้า/รองหัวหน้าทีมย่อย (แต่งตั้งปีนี้ · 26/12) = แก้ได้เฉพาะข้อหลักของทีมตัวเอง + ข้อย่อยของมัน · ตั้งแต่ปีนี้ไป (ตรงกับ act_can_unit_task ฝั่งฐาน) */
  const myUnits = useMemo(() => (!canEdit && leadUnits?.length && year >= new Date().getFullYear() ? leadUnits : null), [canEdit, leadUnits, year]);
  const mine = (r) => !!r && !!myUnits && myUnits.includes((r.parent_id ? heads.find(h => h.act_task === r.parent_id) : r)?.unit);
  const rowEdit = (r) => !!r && (canEdit || mine(r));
  const formCfg = useMemo(() => (myUnits ? planCfg(heads.filter(h => myUnits.includes(h.unit)), raw, (unitOptions || []).filter(o => myUnits.includes(o.value)), unitLabel) : cfg), [myUnits, cfg, heads, raw, unitOptions, unitLabel]);
  /* แผนที่โชว์ = แผนรวม (ทุกข้อ) หรือแผนทีม (ข้อหลักของทีม + ข้อย่อย) */
  const viewRaw = useMemo(() => {
    if (planTab === 'all') return raw;
    const ids = new Set(heads.filter(h => (h.unit || '') === planTab).map(h => h.act_task));
    return raw.filter(r => ids.has(r.act_task) || ids.has(r.parent_id));
  }, [raw, heads, planTab]);
  const weekRows = useMemo(() => (weeks.length && wk.key === key && !wk.err
    ? weekPlanRows({ weeks, topics: wk.topics, parts: wk.parts.filter(p => wk.areas.has(p.act_area)), areaCount: wk.areas.size, sortNo: Math.max(0, ...heads.map(h => Number(h.sort_no) || 0)) + 1, title: tr('ตรวจตามพื้นที่') }) : []), [weeks, wk, key, heads]);
  const shown = !weekRows.length || kind === 'task' ? viewRaw : kind === 'week' ? weekRows : [...viewRaw, ...weekRows];
  const current = rows.find(r => r.act_task === pick) || null;

  const openAdd = () => setForm({ mode: 'add', value: formCfg.blank(year, current && !current.parent_id && rowEdit(current) ? current.act_task : '') });
  const openEdit = (r) => setForm({ mode: 'edit', id: r.act_task, value: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? '' : String(v)])) });

  const save = async () => {
    const v = form.value;
    const miss = missingField(formCfg, v) || (formCfg.check(v) ? tr(formCfg.check(v)) : null);
    if (miss) { toast.error(miss); return; }
    const row = { ...formCfg.toRow(v), activity, ...stamp() };
    setBusy(true);
    const res = form.mode === 'add'
      ? await supabase.from(TABLE).insert([row]).select('act_task')
      : await supabase.from(TABLE).update(row).eq('act_task', form.id).select('act_task');
    setBusy(false);
    const label = form.mode === 'add' ? tr('เพิ่ม') : tr('บันทึก');
    if (form.mode === 'add' ? !checkWrite(res, label) : !checkWriteRows(res, label)) return;
    toast.success(`${label} ${row.title} ${tr('แล้ว')}`);
    setForm(null); setPick(res.data?.[0]?.act_task ?? null); reload();
  };

  const remove = async () => {
    if (!current) return;
    const extra = !current.parent_id && raw.some(r => r.parent_id === current.act_task) ? ` ${tr('(ข้อย่อยทั้งหมดของข้อนี้จะถูกลบด้วย)')}` : '';
    if (!await askConfirm(`${tr('ลบ')} "${current.title}" ?${extra}`)) return;
    const res = await supabase.from(TABLE).delete().eq('act_task', current.act_task).select('act_task');
    if (!checkWriteRows(res, tr('ลบ'))) return;
    toast.success(`${tr('ลบ')} ${current.title} ${tr('แล้ว')}`);
    setPick(null); reload();
  };

  /* ตั้งแผนปีใหม่: คัดลอกโครงแผนของปีก่อน (ข้อหลัก → ข้อย่อย) · วันที่ +1 ปี · % = 0 · ยังไม่เสร็จ · ถามยืนยันพร้อมจำนวน */
  const copyPrev = async () => {
    const prev = year - 1;
    const { data, error } = await supabase.from(TABLE).select('*').eq('activity', activity).eq('year', prev).is('chk_topic', null).order('sort_no');
    if (error) { toast.error(`${tr('อ่านแผนปีก่อนไม่ได้')}: ${error.message}`); return; }
    if (!data?.length) { toast.info(`${tr('ปี')} ${yearDisplay(prev)} ${tr('ยังไม่มีแผนงาน')}`); return; }
    const already = raw.length ? ` ${tr('(ปีนี้มีแผนอยู่แล้ว')} ${raw.length} ${tr('ข้อ — จะเพิ่มต่อท้าย ไม่ลบของเดิม)')}` : '';
    if (!await askConfirm(`${tr('คัดลอกแผนงานจากปี')} ${yearDisplay(prev)} ${tr('มาปี')} ${yearDisplay(year)} ${data.length} ${tr('ข้อ')} ?${already}`)) return;
    const ids = new Map(data.map(r => [r.act_task, crypto.randomUUID()]));
    const base = Math.max(0, ...heads.map(r => Number(r.sort_no) || 0));
    const make = (r) => ({
      act_task: ids.get(r.act_task), year, parent_id: r.parent_id ? ids.get(r.parent_id) : null,
      sort_no: r.parent_id ? r.sort_no : base + r.sort_no, title: r.title,
      start_date: shiftYear(r.start_date), end_date: shiftYear(r.end_date),
      progress: 0, done_on: null, owner_code: r.owner_code || null, owner_name: r.owner_name || null, note: r.note || null,
      activity, unit: r.unit ?? null, ...stamp(),
    });
    const headRows = data.filter(r => !r.parent_id).map(make);
    const kidRows = data.filter(r => r.parent_id && ids.has(r.parent_id)).map(make);
    setBusy(true);
    const a = await supabase.from(TABLE).insert(headRows).select('act_task');
    let ok = checkWrite(a, tr('คัดลอกข้อหลัก'));
    if (ok && kidRows.length) ok = checkWrite(await supabase.from(TABLE).insert(kidRows).select('act_task'), tr('คัดลอกข้อย่อย'));
    setBusy(false);
    if (ok) toast.success(`${tr('คัดลอกแผนงานแล้ว')} ${headRows.length + kidRows.length} ${tr('ข้อ')} — ${tr('ปรับวันที่/ผู้รับผิดชอบให้ตรงกลยุทธ์ปีนี้ได้เลย')}`);
    reload();
  };

  const canAny = canEdit || !!myUnits;
  const ro = view === 'gantt';
  const kidsOf = (r) => raw.filter(x => x.parent_id === r.act_task);
  const today = getWorkDate();
  const gantt = updates ? { marks, onWeek: (r, col) => { if (r.chk_topic) { toast.info(tr(WEEK_WHY)); return; } if (!ro) setPick(r.act_task); setWeek({ row: r, date: dateOfWeek(col, year, today) }); } } : {};
  const why = !canAny ? (noPermText || 'ไม่มีสิทธิ์แก้แผนงาน') : myUnits && current ? 'แก้ได้เฉพาะแผนของทีมที่คุณเป็นหัวหน้า' : weekRows.some(r => r.act_task === pick) ? WEEK_WHY : 'คลิกเลือกแถวก่อน';
  /* ป้ายเป็นไทยล้วน — ToolBar แปลตอนวาด */
  const tools = ro ? [] : [
    { key: 'add', label: 'เพิ่ม', onClick: openAdd, disabled: !canAny, why },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !rowEdit(current), why },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !rowEdit(current), why },
    { key: 'import', label: 'คัดลอกแผนจากปีที่แล้ว', onClick: copyPrev, disabled: !canEdit || busy, why: !canEdit ? 'คัดลอกได้เฉพาะคณะกรรมการ' : 'กำลังทำงาน…' },
  ];

  const teamEmpty = planTab !== 'all' && raw.length > 0 && !viewRaw.length;
  const emptyText = teamEmpty ? tr('ทีมนี้ยังไม่มีข้อหลักที่ผูกทีม — ตั้งช่อง "ทีม" ของข้อหลักที่ Setting → แผนงาน') : ro ? tr('ยังไม่มีแผนงานของปีนี้ — สร้างที่ Setting → แผนงาน') : canEdit ? tr('ยังไม่มีแผนงานของปีนี้ — กด เพิ่ม หรือ คัดลอกแผนจากปีที่แล้ว') : tr('ยังไม่มีแผนงานของปีนี้');
  const body = (
    <>
      <ActFilterBar>
        {yearPick}
        {teamOpts.length > 0 && (
          <Segmented size="sm" label={tr('เลือกแผน')} value={planTab} onChange={(v) => { setPlanTab(v); setPick(null); }}
            options={[{ value: 'all', label: planTabs }, ...teamOpts.map(o => ({ value: o.value, label: o.label }))]} />
        )}
        {weekRows.length > 0 && (
          <Segmented size="sm" label={tr('ชนิดแผน')} value={kind} onChange={(v) => { setKind(v); setPick(null); }}
            options={[{ value: 'all', label: 'ทั้งหมด' }, { value: 'task', label: 'แผนงาน' }, { value: 'week', label: 'แผนตรวจ' }]} />
        )}
      </ActFilterBar>
      {myUnits && !ro && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('แก้ได้เฉพาะแผนของทีมที่คุณเป็นหัวหน้า')}: {myUnits.map(u => tr(unitOptions?.find(o => o.value === u)?.label || u)).join(', ')}</div>}
      {!canAny && !ro && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้แผนงาน')}</div>}
      {got.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{got.err}</div>}
      {wk.key === key && wk.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{tr('อ่านแผนตรวจไม่ได้')}: {wk.err}</div>}
      {/* 30/11 (user "แผนงานหน้า Setting ต้องเหมือน Dashboard"): ทั้ง 2 ที่ = Gantt ตัวเดียวกัน · Setting เลือกแถว/ดับเบิลคลิกแก้ได้ · Dashboard ดูอย่างเดียว */}
      {loading ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : ro ? <PlanGantt {...gantt} rows={shown} year={year} today={getWorkDate()} query={q} empty={emptyText} />
          : <PlanGantt {...gantt} rows={shown} year={year} today={getWorkDate()} query={q} empty={emptyText}
              selected={pick} onSelect={setPick} onOpen={(r) => (r.chk_topic ? toast.info(tr(WEEK_WHY)) : rowEdit(r) && openEdit(r))} />}
      {week && updates && (
        <PlanUpdateModal key={`${week.row.act_task}|${week.date}`} activity={activity} year={year} row={week.row} date={week.date} today={today} isHead={kidsOf(week.row).length > 0}
          updates={updates.filter(u => u.act_task === week.row.act_task || kidsOf(week.row).some(k => k.act_task === u.act_task))} canWrite={!ro && (rowEdit(week.row) || ownsTask(week.row, myEmployeeCode()))} canDeleteAny={rowEdit(week.row)}
          titleOf={(id) => raw.find(r => r.act_task === id)?.title || '-'} onClose={() => setWeek(null)} onSaved={() => { setWeek(null); reload(); }} />
      )}
      {form && !ro && (
        <FormModal cfg={formCfg} mode={form.mode} value={form.value} busy={busy}
          onChange={(next) => setForm(f => ({ ...f, value: typeof next === 'function' ? next(f.value) : next }))}
          onSave={save} onClose={() => setForm(null)} />
      )}
    </>
  );
  return { tools, body, rows: raw, loading };
}
