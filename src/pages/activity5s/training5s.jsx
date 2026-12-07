/* ══ 🎓 5S → Edit Data → อบรมพนักงานใหม่ (05/12 · คำสั่ง user · loop smf01) ═════════════════════════════════════
   "ทีมวิชาการ กรณีมีพนักงานใหม่ถูกเพิ่มเข้ามาในโรงงานจะต้องขึ้นรายชื่อเพื่อให้ทีมวิชาการทำการอบรมความรู้ 5ส"
   · รายชื่อ = พนักงาน is_active ที่ `employees.start_date` ≥ วันเริ่มนับ (act02_setting 'training_since' · ไม่มี = 1 ม.ค. ปีนี้)
     ไม่มีวันเริ่มงาน = ไม่ขึ้นรายชื่อ แต่จอบอกจำนวน (ห้ามเดา)
   · ทีมวิชาการ (role academic / unit academic · คณะกรรมการ · act_5s:manage) ติ๊กหลายคน → "บันทึกอบรมแล้ว" + วันที่ ⇒ หายจากรายการค้าง
     เขียนผ่าน RPC `act02_training_mark` / `act02_training_unmark` (ตรวจสิทธิ์ในฟังก์ชัน) · ตาราง `act02_training` (1 แถวต่อพนักงาน)
   · วันเริ่มนับ: แก้ได้เฉพาะ act_5s:manage (ตาราง act02_setting เดิม) */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { checkWrite } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';
import { actorFields } from '../../utils/actorStamp';
import { Table5s } from './setting';
import { stamp } from './sections';
import { DUE_STATE, bkkDay, judgeDue } from './kpiCut.js';

const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
const fmtD = (d) => { if (!d) return '-'; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}/${m}/${Number(y) + 543}`; };
function DueCell({ start, done, year, today }) {
  const j = judgeDue({ start, done, year, today });
  const m = DUE_STATE[j.state] || DUE_STATE.unknown;
  return <span style={{ color: `var(--${m.tone})`, fontWeight: 700, whiteSpace: 'nowrap' }}>{tr(m.label)}{j.daysLeft != null && j.daysLeft >= 0 ? ` · ${tr('เหลือ')} ${j.daysLeft} ${tr('วัน')}` : ''}</span>;
}
export const SINCE_KEY = 'training_since';
/** วันเริ่มนับ: ค่าที่ตั้ง (YYYY-MM-DD) · ไม่มี/ผิดรูป = 1 ม.ค. ของปีวันทำงาน */
export const sinceOf = (settings, today) => {
  const v = String((settings || []).find(r => r.setting_key === SINCE_KEY)?.setting_value || '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : `${String(today).slice(0, 4)}-01-01`;
};

function MarkModal({ people, onClose, onDone }) {
  const [day, setDay] = useState(getWorkDate());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!day) { toast.error(tr('ใส่วันที่อบรม')); return; }
    setBusy(true);
    const byName = actorFields().updated_by_name || null;
    let ok = 0;
    for (const p of people) {
      const res = await supabase.rpc('act02_training_mark', { p_emp: p.id, p_date: day, p_note: note.trim() || null, p_by_name: byName });
      if (!checkWrite(res, `${tr('บันทึกอบรม')} ${p.employee_id_code}`)) break;   // ล้ม = หยุด (ที่บันทึกไปแล้วคงอยู่ · จอบอกจำนวน)
      ok += 1;
    }
    setBusy(false);
    if (ok) toast.success(`${tr('บันทึกอบรมแล้ว')} ${ok}/${people.length} ${tr('คน')}`);
    onDone();
  };
  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 520px)', maxWidth: 520, maxHeight: '94vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0 }}>
        <div style={{ flexShrink: 0, padding: '18px 24px 12px', borderBottom: '1px solid var(--border)', fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>
          {tr('บันทึกอบรม 5ส แล้ว')} · {people.length} {tr('คน')}
        </div>
        <div className="m-scroll-host" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ fontSize: 12, color: 'var(--text2)' }}>{people.map(p => `${p.employee_id_code} ${p.name || ''}`.trim()).join(' · ')}</div>
          <label><span style={lab}>{tr('วันที่อบรม')} *</span><input style={inp} type="date" value={day} max={getWorkDate()} onChange={e => setDay(e.target.value)} /></label>
          <label><span style={lab}>{tr('หมายเหตุ (หัวข้อ/รุ่น)')}</span><input style={inp} value={note} onChange={e => setNote(e.target.value)} /></label>
        </div>
        <div className="m-stickfoot" style={{ flexShrink: 0, borderTop: '1px solid var(--border)', padding: '10px 24px 14px', display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
          <button className="pg-btn primary" onClick={save} disabled={busy || !day}>{busy ? tr('กำลังบันทึก…') : tr('บันทึก')}</button>
        </div>
      </div>
    </div>
  );
}

/** Edit Data → อบรมพนักงานใหม่ — คืน { tools, body }
 * @param {{ active: boolean, rights: any, canEdit: boolean, tick: number, q: string, onLoaded?: (e:string)=>void }} p */
export default function useTraining5s({ active, rights, canEdit, tick, q, onLoaded }) {
  const today = getWorkDate();
  const [bump, setBump] = useState(0);
  const [got, setGot] = useState({ key: null });
  const key = `${tick}|${bump}`;
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const st = await supabase.from('act02_setting').select('setting_key, setting_value').eq('setting_key', SINCE_KEY);
      const since = sinceOf(st.data || [], today);
      const [emp, noDate, trn] = await Promise.all([
        fetchAllPages(() => supabase.from('employees').select('id, employee_id_code, name, section, department, position, start_date')
          .eq('is_active', true).gte('start_date', since), { orderBy: 'id' }),
        supabase.from('employees').select('id', { count: 'exact', head: true }).eq('is_active', true).is('start_date', null),
        fetchAllPages(() => supabase.from('act02_training').select('employee_id, trained_on, note, recorded_by_name'), { orderBy: 'employee_id' }),
      ]);
      if (!alive) return;
      setGot({ key, since, emp: emp.rows || [], noDate: noDate.count ?? null, trn: trn.rows || [],
        err: st.error?.message || emp.error || noDate.error?.message || trn.error || '' });
    })();
    return () => { alive = false; };
  }, [key, active, today]);
  const data = got.key === key ? got : null;
  useEffect(() => { if (data) onLoaded?.(data.err ? String(data.err.message || data.err) : ''); }, [data, onLoaded]);

  const [show, setShow] = useState('todo');
  const [checked, setChecked] = useState(() => new Set());
  const [pick, setPick] = useState(null);
  const [marking, setMarking] = useState(null);
  const [sinceEdit, setSinceEdit] = useState('');
  const trained = useMemo(() => new Map((data?.trn || []).map(t => [t.employee_id, t])), [data]);
  const needle = q.trim().toLowerCase();
  const all = (data?.emp || []).map(e => ({ ...e, _t: trained.get(e.id) || null }));
  const rows = all
    .filter(e => (show === 'todo' ? !e._t : show === 'done' ? !!e._t : true)
      && (!needle || `${e.employee_id_code} ${e.name || ''} ${e.section || ''} ${e.department || ''}`.toLowerCase().includes(needle)))
    .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)) || String(a.employee_id_code).localeCompare(String(b.employee_id_code)));
  const todo = all.filter(e => !e._t).length;
  const current = rows.find(r => r.id === pick) || null;
  const marked = all.filter(e => checked.has(e.id) && !e._t);
  const toMark = marked.length ? marked : current && !current._t ? [current] : [];
  const toggle = (id) => setChecked(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const unmark = async () => {
    if (!current?._t) return;
    if (!await askConfirm(`${tr('ยกเลิกการบันทึกอบรมของ')} ${current.employee_id_code} ${current.name || ''} ?`)) return;
    const res = await supabase.rpc('act02_training_unmark', { p_emp: current.id });
    if (!checkWrite(res, tr('ยกเลิกอบรม'))) return;
    if (!res.data?.deleted) { toast.error(tr('ไม่พบรายการอบรมที่จะยกเลิก')); return; }
    toast.success(`${current.employee_id_code} · ${tr('กลับเป็นรออบรม')}`);
    setBump(b => b + 1);
  };
  const saveSince = async () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(sinceEdit)) { toast.error(tr('เลือกวันที่')); return; }
    const res = await supabase.from('act02_setting').upsert([{ setting_key: SINCE_KEY, setting_value: sinceEdit, ...stamp() }], { onConflict: 'setting_key' }).select('setting_key');
    if (!checkWrite(res, tr('บันทึกวันเริ่มนับ'))) return;
    toast.success(`${tr('นับพนักงานใหม่ตั้งแต่')} ${fmtD(sinceEdit)}`);
    setSinceEdit(''); setBump(b => b + 1);
  };

  const cfg = {
    key: 'id',
    columns: [
      { key: '_c', label: '', width: 34, render: (r) => (r._t ? '✓' : (
        <input type="checkbox" checked={checked.has(r.id)} disabled={!rights.academic} onClick={e => e.stopPropagation()} onChange={() => toggle(r.id)} aria-label={tr('เลือก')} />
      )) },
      { key: 'employee_id_code', label: 'รหัส', mono: true, width: 90 },
      { key: 'name', label: 'ชื่อ', render: (r) => r.name || '-' },
      { key: 'section', label: 'หน่วยงาน', render: (r) => [r.section, r.department].filter(Boolean).join(' · ') || '-' },
      { key: 'position', label: 'ตำแหน่ง', render: (r) => r.position || '-' },
      { key: 'start_date', label: 'เริ่มงาน', width: 100, render: (r) => fmtD(r.start_date) },
      { key: '_t', label: 'อบรม 5ส', width: 160, render: (r) => (r._t
        ? <span style={{ color: 'var(--green)' }}>✓ {fmtD(r._t.trained_on)}{r._t.note ? ` · ${r._t.note}` : ''}</span>
        : <span style={{ color: 'var(--amber)', fontWeight: 700 }}>{tr('รออบรม')}</span>) },
      { key: '_due', label: 'กำหนด KPI (10 ธ.ค.)', width: 170, render: (r) => <DueCell start={r.start_date} done={bkkDay(r._t?.trained_on)} year={Number(String(r.start_date).slice(0, 4))} today={today} /> },
    ],
  };
  const noRight = 'บันทึกได้เฉพาะทีมวิชาการ 5ส (ตั้งที่ Setting → ทีม)';
  const tools = active ? [
    { key: 'add', label: `บันทึกอบรมแล้ว${toMark.length ? ` (${toMark.length})` : ''}`, onClick: () => setMarking(toMark), disabled: !rights.academic || !toMark.length,
      why: !rights.academic ? noRight : 'ติ๊กรายชื่อที่รออบรมก่อน' },
    { key: 'delete', label: 'ยกเลิกอบรม', onClick: unmark, disabled: !rights.academic || !current?._t, why: !rights.academic ? noRight : 'คลิกเลือกคนที่อบรมแล้วก่อน' },
  ] : [];
  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <select style={sel} value={show} onChange={e => { setShow(e.target.value); setChecked(new Set()); }} aria-label={tr('สถานะ')}>
          <option value="todo">{tr('รออบรม')}</option><option value="done">{tr('อบรมแล้ว')}</option><option value="">{tr('ทั้งหมด')}</option>
        </select>
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>
          {data ? <>{tr('พนักงานเริ่มงานตั้งแต่')} <b>{fmtD(data.since)}</b> · {all.length} {tr('คน')} · <span style={{ color: 'var(--amber)' }}>{tr('รออบรม')} {todo}</span></> : tr('กำลังโหลด…')}
        </span>
        {canEdit && data && (
          <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="date" style={sel} value={sinceEdit || data.since} onChange={e => setSinceEdit(e.target.value)} aria-label={tr('วันเริ่มนับพนักงานใหม่')} />
            {sinceEdit && sinceEdit !== data.since && <button className="pg-btn" onClick={saveSince}>{tr('ตั้งวันเริ่มนับ')}</button>}
          </span>
        )}
        {marked.length > 0 && <span style={{ fontSize: 12, color: 'var(--accent)' }}>{tr('เลือกแล้ว')} {marked.length} {tr('คน')}</span>}
      </div>
      {data?.noDate > 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{`${tr('พนักงานที่ยังไม่มีวันเริ่มงานในทะเบียน')} ${data.noDate} ${tr('คน — ไม่ขึ้นรายชื่อ (เติมวันเริ่มงานที่ทะเบียนพนักงาน)')}`}</div>}
      {!rights.academic && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บันทึกการอบรมได้เฉพาะทีมวิชาการ 5ส')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{tr('อ่านข้อมูลไม่ได้')}: {String(data.err.message || data.err)}</div>}
      <Table5s cfg={cfg} rows={rows} ctx={{}} selected={pick} onSelect={setPick} onOpen={(r) => rights.academic && !r._t && setMarking([r])}
        empty={data ? tr(show === 'todo' ? 'ไม่มีพนักงานใหม่ที่รออบรม' : 'ไม่มีรายการ') : tr('กำลังโหลด…')} />
      {marking && (
        <MarkModal people={marking} onClose={() => setMarking(null)} onDone={() => { setMarking(null); setChecked(new Set()); setBump(b => b + 1); }} />
      )}
    </>
  );
  return { tools, body };
}
