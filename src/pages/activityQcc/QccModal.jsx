/* ══ 👥 QCC → หน้าต่างโครงการกลุ่ม (ข้อมูลกลุ่ม + ฟอร์ม FM-QMR-022…031 ทีละใบ) · 06/12 · loop smf01 ══
   โหมด: edit (ร่าง/ไม่ผ่าน · เจ้าของ) · view (ดูอย่างเดียว) · review (คณะกรรมการ: ดูทั้งใบ + ผลพิจารณาท้ายหน้าต่าง)
   · หัวหน้ากลุ่ม = พนักงานประจำ (PersonSelect · รหัส 7 หลัก) ⇒ ส่วนงาน/แผนกของกลุ่ม = ตามทะเบียนของหัวหน้ากลุ่ม (ตรึงบนใบ · ชั้น ③)
   · บันทึกทั้งใบครั้งเดียว: `normalizeForms()` + ตัวเลขสรุป (cost_total/return_month/progress_pct จาก qcc.js) · "บันทึกร่าง" / "บันทึก + ส่งพิจารณา"
   · รูป 4 ช่อง = ครอป 16:9 + บีบ 1280px webp (`ImageCropModal`) · bucket ส่วนตัว act-qcc · ไฟล์ใหม่ = path ใหม่
     ไฟล์เก่าลบหลังนับแถวแล้ว · บันทึกล้ม = ลบไฟล์ที่เพิ่งอัป · ส่งแล้วล็อก (DB trigger act06_guard ตัดสินซ้ำ) */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import PersonSelect from '../../components/PersonSelect';
import ActivityRefField from '../../components/ActivityRefField';
import ImageCropModal from '../../components/ImageCropModal';
import Modal from '../../components/Modal';
import { tr } from '../../utils/i18n';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts } from '../../utils/storageUpload';
import { askConfirm } from '../../utils/askConfirm';
import { stamp } from '../activity5s/sections';
import { useSignedUrls } from '../activityKyt/useKyt.js';
import { BUCKET } from './labels.js';
import QccFormBody from './QccForms';
import { FORMS, PHOTO_SLOTS, STATUS, checkHeader, checkReview, checkSubmit, costTotal, fromMonthInput, isPermanentCode, monthsBetween,
  normalizeForms, progressPct, toMonthInput, unitLabel } from './qcc.js';
import { notifyQccResult, notifyQccSubmitted } from './qccNotify.js';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';
import { tint } from '../../utils/statusTone';

const inp = { width: '100%', padding: '7px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const lab = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 4 };
const chip = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 4px 2px 8px', borderRadius: 999, border: '1px solid var(--border2)', fontSize: 12 };
const box = { border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 };
const rnd = () => Math.random().toString(36).slice(2, 8);

export function StatusChip({ status }) {
  const s = STATUS[status] || { label: status, color: 'var(--muted)' };
  return <span className="st-badge" style={{ display: 'inline-block', padding: '2px 9px', borderRadius: 'var(--r-pill)', background: tint(s.color, 'dim'), color: s.color, fontSize: 11.5, fontWeight: 700, whiteSpace: 'nowrap' }}>{tr(s.label)}</span>;
}

async function empOf(code) {
  const { data } = await supabase.from('employees').select('employee_id_code, name, section, department').eq('employee_id_code', code).maybeSingle();
  return data || null;
}

/** @param {{ mode: 'add'|'edit'|'view'|'review', init: any, year: number, onClose: ()=>void, onSaved: (id:number)=>void, canWriteSec: (s:string)=>boolean }} p */
export default function QccModal({ mode, init, year, onClose, onSaved, canWriteSec }) {
  const ro = mode === 'view' || mode === 'review';
  const [p, setP] = useState(() => ({ ...init, forms: normalizeForms(init.forms, monthsBetween(init.start_month, init.end_month), false) }));
  const [code, setCode] = useState('022');
  const [files, setFiles] = useState({});        // slot → File ที่ครอปแล้ว (ยังไม่อัป)
  const [previews, setPreviews] = useState({});
  const [crop, setCrop] = useState(null);        // { slot, file }
  const [busy, setBusy] = useState(false);
  const [rv, setRv] = useState({ status: '', note: init.review_note || '' });
  const pickRef = useRef(null);
  const slotRef = useRef('');
  const photos = useMemo(() => init.photos || {}, [init.photos]);
  const urls = useSignedUrls(BUCKET, PHOTO_SLOTS.map(s => photos[s]));
  const prevRef = useRef(previews);
  prevRef.current = previews;
  useEffect(() => () => { Object.values(prevRef.current).forEach(u => u && URL.revokeObjectURL(u)); }, []);
  const set = (k, v) => setP(x => ({ ...x, [k]: v }));
  const setForm = (path, v) => setP(x => {
    const forms = structuredClone(x.forms);
    let o = forms;
    for (let i = 0; i < path.length - 1; i++) { if (o[path[i]] == null) o[path[i]] = typeof path[i + 1] === 'number' ? [] : {}; o = o[path[i]]; }
    o[path[path.length - 1]] = v;
    return { ...x, forms };
  });

  const pickLeader = async (x) => {
    const c = String(x?.employee_code || '').trim();
    if (!c) return;
    if (!isPermanentCode(c)) { toast.error(tr('หัวหน้ากลุ่ม QCC ต้องเป็นพนักงานประจำ (รหัส 7 หลัก)')); return; }
    const e = await empOf(c);
    setP(s => ({ ...s, leader_code: c, leader_name: x.name || e?.name || '', section: e?.section || x.section || '', department: e?.department || '',
      members: (s.members || []).filter(m => m.code !== c) }));
  };
  const pickManager = (x) => {
    const c = String(x?.employee_code || '').trim();
    if (!c) { setP(s => ({ ...s, manager_code: null, manager_name: null })); return; }
    if (!isPermanentCode(c)) { toast.error(tr('ผู้จัดการต้นสังกัดต้องเป็นพนักงานประจำ (รหัส 7 หลัก)')); return; }
    setP(s => ({ ...s, manager_code: c, manager_name: x.name || '' }));
  };
  const addMember = (x) => {
    const c = String(x?.employee_code || '').trim();
    if (!c) return;
    if (c === p.leader_code || (p.members || []).some(m => m.code === c)) { toast.info(`${x.name} ${tr('อยู่ในกลุ่มแล้ว')}`); return; }
    set('members', [...(p.members || []), { code: c, name: x.name || '' }]);
  };

  const photoUrl = (slot) => previews[slot] || (photos[slot] ? urls[photos[slot]] : null);
  const onPhoto = (slot) => { slotRef.current = slot; pickRef.current?.click(); };

  const save = async (submit) => {
    const months = monthsBetween(p.start_month, p.end_month);
    const forms = normalizeForms(p.forms, months, true);
    const row0 = { ...p, year, forms };
    const miss = submit ? checkSubmit(row0) : checkHeader(row0);
    if (miss) { toast.error(tr(miss)); return; }
    if (!canWriteSec(p.section)) { toast.error(`${tr('หัวหน้ากลุ่มอยู่ส่วนงาน')} ${p.section} — ${tr('นอกส่วนงานที่บัญชีนี้สร้าง QCC ได้')}`); return; }
    if (submit && !await askConfirm(`${tr('ส่งโครงการ QCC')} "${p.group_name}" ${tr('ให้คณะกรรมการพิจารณา?')}\n${tr('ส่งแล้วแก้ไม่ได้จนกว่าผลจะเป็น "ไม่ผ่าน"')}`)) return;
    setBusy(true);
    const uploaded = [];
    try {
      const nextPhotos = { ...photos };
      for (const slot of PHOTO_SLOTS) {
        const file = files[slot];
        if (!file) continue;
        const ext = file.type === 'image/webp' ? 'webp' : 'jpg';
        const path = `photo/${year}/${p.leader_code}-${slot}-${Date.now()}-${rnd()}.${ext}`;
        const up = await supabase.storage.from(BUCKET).upload(path, file, uploadOpts({ contentType: file.type || undefined }));
        if (up.error) throw new Error(`${tr('อัปโหลดรูปไม่สำเร็จ')}: ${up.error.message}`);
        uploaded.push(path);
        nextPhotos[slot] = path;
      }
      const row = {
        year, reg_no: p.reg_no?.trim() || null, group_name: p.group_name.trim(), section: p.section, department: p.department || null,
        topic: p.topic.trim(), leader_code: p.leader_code, leader_name: p.leader_name, manager_code: p.manager_code || null, manager_name: p.manager_name || null,
        members: p.members || [], start_month: p.start_month, end_month: p.end_month, forms, photos: nextPhotos, ref_code: p.ref_code?.trim() || null,
        cost_total: costTotal(forms), return_month: forms['030'].perMonth || 0, progress_pct: progressPct(forms), ...stamp(),
        ...(submit ? { status: 'submitted' } : {}),
      };
      const res = mode === 'add'
        ? await supabase.from('act06_qcc').insert([{ ...row, status: submit ? 'submitted' : 'draft' }]).select('id')
        : await supabase.from('act06_qcc').update(row).eq('id', init.id).select('id');
      const label = submit ? tr('ส่งโครงการ QCC') : tr('บันทึกโครงการ QCC');
      if (!(mode === 'add' ? checkWrite(res, label) : checkWriteRows(res, label))) throw new Error('');
      const old = PHOTO_SLOTS.filter(s => files[s] && photos[s]).map(s => photos[s]);
      if (old.length) await supabase.storage.from(BUCKET).remove(old);      // แถวบันทึกแล้ว (นับแถว) ⇒ ลบไฟล์ที่ถูกแทน
      setBusy(false);
      const id = res.data[0].id;
      if (submit) notifyQccSubmitted({ ...row, id }, row.updated_by_name, init.status === 'rejected');
      toast.success(`${label} "${row.group_name}" ${tr('แล้ว')}${submit ? ` · ${tr('รอคณะกรรมการพิจารณา')}` : ''}`);
      onSaved(id);
    } catch (e) {
      if (uploaded.length) await supabase.storage.from(BUCKET).remove(uploaded);
      setBusy(false);
      if (e?.message) toast.error(e.message);
    }
  };

  const review = async () => {
    const miss = checkReview(rv);
    if (miss) { toast.error(tr(miss)); return; }
    setBusy(true);
    const note = rv.note.trim() || null;
    const res = await supabase.from('act06_qcc').update({ status: rv.status, review_note: note, ...stamp() }).eq('id', init.id).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('บันทึกผลพิจารณา QCC'))) return;
    notifyQccResult(init, rv.status, note, stamp().updated_by_name);
    toast.success(`${tr('บันทึกผล')} "${init.group_name}" = ${tr(STATUS[rv.status].label)} ${tr('แล้ว')}`);
    onSaved(init.id);
  };

  const idx = FORMS.findIndex(x => x.code === code);
  const full = { gridColumn: '1 / -1' };
  return (
    /* busy || crop: ระหว่างครอปรูป (ImageCropModal ไม่มี Esc ของตัวเอง) ห้าม Esc/✕ ปิดทั้งโครงการทิ้ง */
    <Modal width={1180} busy={busy || !!crop} onClose={onClose}
      title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <Icon glyph="👥" size="1em" /> {mode === 'add' ? tr('โครงการกลุ่ม QCC ใหม่') : `${p.group_name}${p.reg_no ? ` · ${p.reg_no}` : ''}`}
        {mode !== 'add' && <StatusChip status={init.status} />}
      </span>}
      footer={<>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr(ro && mode !== 'review' ? 'ปิด' : 'ยกเลิก')}</button>
          {!ro && <BusyButton onClick={() => save(false)} disabled={busy}>{tr(mode === 'add' ? 'บันทึกร่าง' : 'บันทึก')}</BusyButton>}
          {!ro && <BusyButton bare className="pg-btn" onClick={() => save(true)} disabled={busy} style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>{tr('บันทึก + ส่งพิจารณา')}</BusyButton>}
          {mode === 'review' && <BusyButton bare className="pg-btn" onClick={review} busy={busy} busyLabel={tr('กำลังบันทึก…')} disabled={!rv.status} style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>{tr('บันทึกผลพิจารณา')}</BusyButton>}
      </>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {init.status === 'rejected' && init.review_note && (
          <div style={{ fontSize: 13, padding: '8px 10px', borderRadius: 'var(--r-md)', border: '1px solid var(--red)', color: 'var(--text)' }}>
            ❌ {tr('ไม่ผ่าน')} ({init.reviewed_by_name || '-'}): {init.review_note}
          </div>
        )}

        <div style={{ ...box, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(230px, 100%), 1fr))', gap: 12 }}>
          <div><label style={lab}>{tr('ชื่อกลุ่ม')} *</label><input style={inp} value={p.group_name || ''} maxLength={120} disabled={ro} onChange={e => set('group_name', e.target.value)} /></div>
          <div><label style={lab}>{tr('เลขทะเบียนกลุ่ม')}</label><input style={inp} value={p.reg_no || ''} maxLength={60} disabled={ro} placeholder={tr('เช่น QCC-TSAT-P4-005')} onChange={e => set('reg_no', e.target.value)} /></div>
          <div><label style={lab}>{tr('ระยะเวลา ตั้งแต่')} *</label><input style={inp} type="month" value={toMonthInput(p.start_month)} disabled={ro} onChange={e => set('start_month', fromMonthInput(e.target.value))} /></div>
          <div><label style={lab}>{tr('ถึง')} * <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({tr('ไม่เกิน 12 เดือน')})</span></label><input style={inp} type="month" value={toMonthInput(p.end_month)} disabled={ro} onChange={e => set('end_month', fromMonthInput(e.target.value))} /></div>
          <div style={full}><label style={lab}>{tr('จดทะเบียนกิจกรรมเรื่อง')} *</label><input style={inp} value={p.topic || ''} maxLength={300} disabled={ro} onChange={e => set('topic', e.target.value)} /></div>
          <div style={full}><ActivityRefField value={p.ref_code || ''} onChange={v => set('ref_code', v)} ro={ro} selfReg={init.reg_no} self={{ tbl: 'act06_qcc', id: init.id }} inputStyle={inp} labelStyle={lab} /></div>
          <div>
            <label style={lab}>{tr('หัวหน้ากลุ่ม (พนักงานประจำ)')} *</label>
            {ro ? <input style={inp} disabled value={`${p.leader_name} (${p.leader_code})`} />
              : <PersonSelect source="employees" allowFree={false} value={p.leader_name || ''} onChange={pickLeader} placeholder={tr('ค้นชื่อ / รหัสพนักงาน…')} />}
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{p.leader_code ? `${p.leader_code} · ${unitLabel(p) || tr('ไม่พบส่วนงาน')}` : ''}</div>
          </div>
          <div>
            <label style={lab}>{tr('ผู้จัดการต้นสังกัด')}</label>
            {ro ? <input style={inp} disabled value={p.manager_name ? `${p.manager_name} (${p.manager_code})` : '-'} />
              : <PersonSelect source="employees" allowFree={false} value={p.manager_name || ''} onChange={pickManager} placeholder={tr('ค้นชื่อ / รหัส (ไม่บังคับ)…')} />}
          </div>
          <div style={full}>
            <label style={lab}>{tr('สมาชิกกลุ่ม')} <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({(p.members || []).length} {tr('คน นอกจากหัวหน้ากลุ่ม')})</span></label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: ro ? 0 : 6 }}>
              {(p.members || []).map(m => (
                <span key={m.code} style={chip}>
                  {m.name || m.code}
                  {!ro && <button type="button" onClick={() => set('members', p.members.filter(x => x.code !== m.code))} aria-label={tr('เอาออก')} title={tr('เอาออก')}
                    style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', padding: '0 4px' }}>✕</button>}
                </span>
              ))}
              {ro && !(p.members || []).length && <span style={{ fontSize: 12, color: 'var(--muted)' }}>-</span>}
            </div>
            {!ro && <PersonSelect source="employees" allowFree={false} value="" onChange={addMember} placeholder={tr('เพิ่มสมาชิก (ค้นชื่อ / รหัส)…')} />}
          </div>
        </div>

        <div style={box}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <select style={{ ...inp, width: 'auto', flex: '1 1 320px', fontWeight: 700 }} value={code} onChange={e => setCode(e.target.value)} aria-label={tr('ฟอร์ม')}>
              {FORMS.map(x => <option key={x.code} value={x.code}>FM-QMR-{x.code} · {tr(x.label)}</option>)}
            </select>
            <button type="button" className="pg-btn" disabled={idx <= 0} onClick={() => setCode(FORMS[idx - 1].code)}>‹ {tr('ก่อนหน้า')}</button>
            <button type="button" className="pg-btn" disabled={idx >= FORMS.length - 1} onClick={() => setCode(FORMS[idx + 1].code)}>{tr('ถัดไป')} ›</button>
          </div>
          <QccFormBody code={code} forms={p.forms} onSet={setForm} ro={ro} start={p.start_month} end={p.end_month} photoUrl={photoUrl} onPhoto={onPhoto} />
        </div>

        {mode === 'review' && (
          <div style={{ ...box, borderColor: 'var(--accent)' }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>✅ {tr('ผลพิจารณาของคณะกรรมการ QCC')}</div>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
              {['approved', 'rejected'].map(s => (
                <label key={s} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="radio" name="qcc-rv" checked={rv.status === s} onChange={() => setRv(x => ({ ...x, status: s }))} />{tr(s === 'approved' ? 'อนุมัติ' : 'ไม่ผ่าน (ส่งกลับให้กลุ่มแก้)')}
                </label>
              ))}
            </div>
            <textarea style={{ ...inp, minHeight: 64, resize: 'vertical' }} value={rv.note} onChange={e => setRv(x => ({ ...x, note: e.target.value }))}
              placeholder={tr('ความเห็นคณะกรรมการ (ไม่ผ่าน = ต้องเขียน)')} />
          </div>
        )}

        <input ref={pickRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={async (e) => { const x = e.target.files?.[0]; e.target.value = ''; const ok = await acceptImageFile(x, { allowGif: false }); if (ok) setCrop({ slot: slotRef.current, file: ok }); }} />
        {crop && (
          <ImageCropModal file={crop.file} aspect={16 / 9} outputSize={1280} webp allowGif={false} title={tr('จัดรูปให้อยู่ในกรอบ 16:9')}
            onCancel={() => setCrop(null)}
            onConfirm={(x) => {
              const s = crop.slot; setCrop(null);
              if (!x) return;
              setFiles(v => ({ ...v, [s]: x }));
              setPreviews(v => { if (v[s]) URL.revokeObjectURL(v[s]); return { ...v, [s]: URL.createObjectURL(x) }; });
            }} />
        )}
      </div>
    </Modal>
  );
}
