/* ══ 🧰 งานศึกษา Lean — โหลด/สร้าง/บันทึก/ลบ (ตาราง `lean_studies` · MAIN · 2026-12-10) ══
   · 1 งานศึกษา = 1 แถว · ตัวเลขดิบอยู่ `data` (jsonb) · ผลคำนวณคิดสดผ่าน `src/lib/leanTools.js` (ไม่เก็บ)
   · เลือกงานผ่าน URL `?study=<id>` (ลิงก์ส่งต่อได้) · แก้ในจอเป็น "ร่าง" แล้วกด 💾 บันทึก (ไม่เขียน DB ทุกตัวอักษร)
   · สิทธิ์เขียน = `vsm:manage` (ปุ่ม = RLS คีย์เดียวกัน) · ทุกการเขียนผ่าน checkWriteRows (RLS ปฏิเสธ = 0 แถว ไม่มี error) */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { can } from '../../utils/permissions';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { useMergeParams } from '../../utils/useTabParam';
import { useSearchParams } from 'react-router-dom';
import { tr } from '../../utils/i18n';
import { emptyStudyData, DEFAULT_DEMAND } from '../../lib/leanTools';

const LIST_COLS = 'id, title, mat_no, part_no, line_name, updated_at, updated_by_name';

/** เติมช่องที่งานเก่ายังไม่มี (เพิ่มช่องใหม่ทีหลัง = งานเก่าไม่พัง) */
function normalize(data) {
  const base = emptyStudyData();
  const d = data && typeof data === 'object' ? data : {};
  return {
    ...base, ...d,
    job: { ...base.job, ...(d.job || {}) },
    demand: { ...base.demand, ...(d.demand || {}), normal: { ...DEFAULT_DEMAND.normal, ...(d.demand?.normal || {}) }, ot: { ...DEFAULT_DEMAND.ot, ...(d.demand?.ot || {}) } },
    rows: Array.isArray(d.rows) ? d.rows : [],
    procs: d.procs && typeof d.procs === 'object' ? d.procs : {},
    sign: { ...base.sign, ...(d.sign || {}) },
  };
}

export default function useLeanStudy({ active }) {
  const { role, fullName } = useContext(UserContext);
  const canEdit = can('vsm', 'manage', role);
  const [sp] = useSearchParams();
  const setParams = useMergeParams();
  const studyId = sp.get('study') || '';
  const [list, setList] = useState([]);
  const [listErr, setListErr] = useState(null);
  const [listTick, setListTick] = useState(0);
  const [row, setRow] = useState(null);          // แถวที่บันทึกไว้ (meta)
  const [title, setTitle] = useState('');
  const [data, setData] = useState(null);         // ร่างที่กำลังแก้
  const savedSig = useRef('');
  const [loadErr, setLoadErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [rowTick, setRowTick] = useState(0);

  useEffect(() => {
    if (!active) return undefined;
    let alive = true;
    supabase.from('lean_studies').select(LIST_COLS).order('updated_at', { ascending: false }).limit(300)
      .then(({ data: rows, error }) => {
        if (!alive) return;
        if (error) { setListErr(error.message); setList([]); return; }
        setListErr(null); setList(rows || []);
      });
    return () => { alive = false; };
  }, [active, listTick]);

  useEffect(() => {
    if (!active) return undefined;
    if (!studyId) { setRow(null); setData(null); setTitle(''); setLoadErr(null); savedSig.current = ''; return undefined; }
    let alive = true;
    setLoadErr(null);
    supabase.from('lean_studies').select(`${LIST_COLS}, data`).eq('id', studyId).maybeSingle()
      .then(({ data: r, error }) => {
        if (!alive) return;
        if (error || !r) { setLoadErr(error ? error.message : tr('ไม่พบงานศึกษานี้ (อาจถูกลบไปแล้ว)')); setRow(null); setData(null); return; }
        const d = normalize(r.data);
        setRow(r); setTitle(r.title || ''); setData(d);
        savedSig.current = JSON.stringify([r.title || '', d]);
      });
    return () => { alive = false; };
  }, [active, studyId, rowTick]);

  const dirty = !!data && JSON.stringify([title, data]) !== savedSig.current;
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;

  /* ⚠️ ร่างที่ยังไม่บันทึก — ปิดแท็บ/รีเฟรชเบราว์เซอร์ = เตือน */
  useEffect(() => {
    if (!dirty) return undefined;
    const fn = (e) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', fn);
    return () => window.removeEventListener('beforeunload', fn);
  }, [dirty]);

  const update = useCallback((fn) => setData(d => (d ? fn(d) : d)), []);

  const pick = useCallback(async (id) => {
    if (id === studyId) return;
    if (dirtyRef.current && !await askConfirm(tr('งานศึกษานี้ยังไม่ได้บันทึก — เปลี่ยนงานแล้วการแก้ไขจะหาย ?'))) return;
    setParams({ study: id || null });
  }, [studyId, setParams]);

  const create = useCallback(async () => {
    if (!canEdit || busy) return;
    if (dirtyRef.current && !await askConfirm(tr('งานศึกษานี้ยังไม่ได้บันทึก — สร้างงานใหม่แล้วการแก้ไขจะหาย ?'))) return;
    setBusy(true);
    const t = `${tr('งานศึกษาใหม่')} ${new Date().toLocaleDateString('en-CA')}`;
    const res = await supabase.from('lean_studies').insert({ title: t, data: emptyStudyData(), created_by_name: fullName || null, updated_by_name: fullName || null }).select('id').single();
    setBusy(false);
    if (!checkWrite(res, tr('สร้างงานศึกษา Lean'))) return;
    toast.success(tr('สร้างงานศึกษาแล้ว — เริ่มกรอกที่ Demand & Takt'));
    setListTick(x => x + 1);
    setParams({ study: res.data.id, sec: 'takt' });
  }, [canEdit, busy, fullName, setParams]);

  const save = useCallback(async () => {
    if (!canEdit || !row || !data || busy) return;
    const t = String(title || '').trim();
    if (!t) { toast.error(tr('ใส่ชื่องานศึกษาก่อนบันทึก')); return; }
    setBusy(true);
    const res = await supabase.from('lean_studies').update({
      title: t.slice(0, 120), data,
      mat_no: data.job?.matNo || null, part_no: data.job?.partNo || null, line_name: data.job?.line || null,
      updated_by_name: fullName || null,
    }).eq('id', row.id).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('บันทึกงานศึกษา Lean'))) return;
    savedSig.current = JSON.stringify([t.slice(0, 120), data]);
    setTitle(t.slice(0, 120));
    toast.success(tr('บันทึกแล้ว'));
    setListTick(x => x + 1);
  }, [canEdit, row, data, title, busy, fullName]);

  const remove = useCallback(async () => {
    if (!canEdit || !row || busy) return;
    if (!await askConfirm(`${tr('ลบงานศึกษา')} "${row.title}" ? ${tr('(ย้อนกลับไม่ได้)')}`)) return;
    setBusy(true);
    const res = await supabase.from('lean_studies').delete().eq('id', row.id).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('ลบงานศึกษา Lean'))) return;
    savedSig.current = '';
    toast.success(tr('ลบแล้ว'));
    setListTick(x => x + 1);
    setParams({ study: null });
  }, [canEdit, row, busy, setParams]);

  const reload = useCallback(async () => {
    if (dirtyRef.current && !await askConfirm(tr('โหลดใหม่จะทิ้งการแก้ไขที่ยังไม่บันทึก ?'))) return;
    setListTick(x => x + 1); setRowTick(x => x + 1);
  }, []);

  /* ป้ายเป็นไทยดิบ — Tool Bar แปลที่จุดวาดเอง (กฎ i18n-map-label-at-declaration) */
  const tools = useMemo(() => [
    { key: 'refresh', label: 'รีเฟรช', onClick: reload },
    ...(canEdit ? [
      { key: 'add', label: 'งานศึกษาใหม่', onClick: create, disabled: busy },
      { key: 'delete', label: 'ลบงานศึกษา', onClick: remove, disabled: !row || busy, why: 'ยังไม่ได้เลือกงานศึกษา' },
      { key: 'save', label: dirty ? 'บันทึก •' : 'บันทึก', glyph: '💾', onClick: save, disabled: !dirty || busy, why: 'ยังไม่มีการแก้ไข' },
    ] : []),
  ], [reload, create, remove, save, canEdit, busy, row, dirty]);

  return { list, listErr, studyId, row, title, setTitle, data, update, dirty, busy, canEdit, loadErr, pick, create, save, remove, tools };
}
