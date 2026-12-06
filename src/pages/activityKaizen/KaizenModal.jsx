/* ══ 💡 Kaizen → ฟอร์มส่ง/แก้ใบ Kaizen (ด้านหน้า FM-QSM-039) · 06/12 · loop smf01 ══
   · ผู้เสนอ = พนักงานประจำจากทะเบียน (PersonSelect · รหัส 7 หลัก) · ส่วนงาน/แผนก = ตามทะเบียน ณ วันส่ง (ตรึงบนใบ)
   · รูปก่อน/หลัง = ครอป 16:9 + บีบ 1280px webp (`ImageCropModal` · user 06/12 "แนบรูป Std เลยกำหนด 16:9")
     bucket ส่วนตัว act-kaizen · ไฟล์ใหม่ = path ใหม่เสมอ · ไฟล์เก่าลบหลังบันทึกแถวสำเร็จ (นับแถวแล้ว) · บันทึกล้ม = ลบไฟล์ที่เพิ่งอัป
   · ใบที่ถูก "ส่งกลับแก้ไข" ⇒ บันทึก = ส่งใหม่ (status → submitted) · ชั้น ③ เช็คที่ส่วนงานของผู้เสนอ (DB เช็คซ้ำ) */
import ActivityRefField from '../../components/ActivityRefField';
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import PersonSelect from '../../components/PersonSelect';
import ImageCropModal from '../../components/ImageCropModal';
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts } from '../../utils/storageUpload';
import { stamp } from '../activity5s/sections';
import { useSignedUrls } from '../activityKyt/useKyt.js';
import { BUCKET } from './labels.js';
import { CATEGORIES, KINDS, checkKaizen, isPermanentCode, unitLabel } from './kaizen.js';
import { notifyKaizenSubmitted } from './kaizenNotify.js';

const inp = { width: '100%', padding: '7px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const lab = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 4 };
const area = { ...inp, minHeight: 84, resize: 'vertical' };
const rnd = () => Math.random().toString(36).slice(2, 8);
const numOrNull = (v) => (v === '' || v == null ? null : Number(v));
const chip = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 4px 2px 8px', borderRadius: 999, border: '1px solid var(--border2)', fontSize: 12 };

function PhotoPick({ label, url, onPick }) {
  const ref = useRef(null);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <label style={lab}>{label}</label>
      {url
        ? <AttachImage url={url} maxHeight={170} title={label} />
        : <div style={{ aspectRatio: '16 / 9', display: 'grid', placeItems: 'center', background: 'var(--bg3)', border: '1px dashed var(--border2)', borderRadius: 'var(--r-md)', fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่มีรูป (16:9)')}</div>}
      <button type="button" className="pg-btn" onClick={() => ref.current?.click()}>📷 {tr(url ? 'เปลี่ยนรูป' : 'เพิ่มรูป')}</button>
      <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const x = await acceptImageFile(p, { allowGif: false }); if (x) onPick(x); }} />
    </div>
  );
}

/** @param {{ mode: 'add'|'edit', init: any, employees: any[], canWriteSec: (s:string)=>boolean, onClose: ()=>void, onSaved: (id:number)=>void }} p */
export default function KaizenModal({ mode, init, employees, canWriteSec, onClose, onSaved }) {
  const [f, setF] = useState(init);
  const [files, setFiles] = useState({ before: null, after: null });       // File ที่ครอปแล้ว (ยังไม่อัป)
  const [previews, setPreviews] = useState({ before: null, after: null });
  const [crop, setCrop] = useState(null);                                    // { which, file }
  const [busy, setBusy] = useState(false);
  const urls = useSignedUrls(BUCKET, [init.before_path, init.after_path]);
  const empByCode = useMemo(() => new Map((employees || []).map(e => [String(e.employee_id_code), e])), [employees]);
  const prevRef = useRef(previews);
  prevRef.current = previews;
  useEffect(() => () => { Object.values(prevRef.current).forEach(u => u && URL.revokeObjectURL(u)); }, []);   // ปิดฟอร์ม = คืน blob URL
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));

  const pickEmp = (p) => {
    const code = String(p?.employee_code || '').trim();
    if (!code) return;
    if (!isPermanentCode(code)) { toast.error(tr('Kaizen เป็นกิจกรรมของพนักงานประจำ (รหัส 7 หลัก)')); return; }
    const e = empByCode.get(code);
    setF(x => ({ ...x, employee_code: code, employee_name: p.name || e?.name || '', section: e?.section || p.section || '', department: e?.department || '' }));
  };
  const addMember = (p) => {
    const code = String(p?.employee_code || '').trim();
    if (!code) return;
    if (code === f.employee_code || (f.members || []).some(m => m.code === code)) { toast.info(`${p.name} ${tr('อยู่ในรายชื่อแล้ว')}`); return; }
    set('members', [...(f.members || []), { code, name: p.name || '' }]);
  };
  const toggleCat = (c) => set('categories', (f.categories || []).includes(c) ? f.categories.filter(x => x !== c) : [...(f.categories || []), c]);

  const save = async () => {
    const miss = checkKaizen(f);
    if (miss) { toast.error(tr(miss)); return; }
    if (!canWriteSec(f.section)) { toast.error(`${tr('พนักงานคนนี้อยู่ส่วนงาน')} ${f.section} — ${tr('นอกส่วนงานที่บัญชีนี้ส่ง Kaizen ได้')}`); return; }
    const y = Number(f.kaizen_date.slice(0, 4));
    setBusy(true);
    const uploaded = [];
    const put = async (which, file) => {
      const ext = file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `photo/${y}/${f.employee_code}-${which}-${Date.now()}-${rnd()}.${ext}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, uploadOpts({ contentType: file.type || undefined }));
      if (up.error) throw new Error(`${tr('อัปโหลดรูปไม่สำเร็จ')}: ${up.error.message}`);
      uploaded.push(path);
      return path;
    };
    try {
      const before_path = files.before ? await put('before', files.before) : init.before_path || null;
      const after_path = files.after ? await put('after', files.after) : init.after_path || null;
      const row = {
        year: y, employee_code: f.employee_code, employee_name: f.employee_name, phone: f.phone?.trim() || null,
        section: f.section, department: f.department || null, title: f.title.trim(), kaizen_date: f.kaizen_date,
        kind: f.kind, members: f.kind === 'individual' ? [] : (f.members || []),
        before_path, after_path, before_text: f.before_text.trim(), after_text: f.after_text.trim(),
        categories: f.categories, category_other: (f.categories || []).includes('O') ? (f.category_other?.trim() || null) : null,
        cost_baht: numOrNull(f.cost_baht), return_baht: numOrNull(f.return_baht), payback_months: numOrNull(f.payback_months),
        non_money_result: f.non_money_result?.trim() || null, ref_code: f.ref_code?.trim() || null, ...stamp(),
        ...(mode === 'edit' && init.status === 'returned' ? { status: 'submitted' } : {}),
      };
      const res = mode === 'add'
        ? await supabase.from('act05_kaizen').insert([{ ...row, status: 'submitted' }]).select('id')
        : await supabase.from('act05_kaizen').update(row).eq('id', init.id).select('id');
      const label = mode === 'add' ? tr('ส่ง Kaizen') : tr('บันทึก Kaizen');
      if (!(mode === 'add' ? checkWrite(res, label) : checkWriteRows(res, label))) throw new Error('');
      const old = [files.before && init.before_path, files.after && init.after_path].filter(Boolean);
      if (old.length) await supabase.storage.from(BUCKET).remove(old);          // แถวบันทึกแล้ว (นับแถว) ⇒ ลบไฟล์ที่ถูกแทน
      setBusy(false);
      /* 🔔 ใบใหม่ / ส่งใหม่หลังแก้ → หัวหน้างานของส่วนงาน (kaizen_check) */
      if (mode === 'add' || row.status === 'submitted') notifyKaizenSubmitted({ ...row, id: res.data[0].id }, row.updated_by_name, mode !== 'add');
      toast.success(`${label} "${row.title}" ${tr('แล้ว')}${mode === 'add' || row.status === 'submitted' ? ` · ${tr('ส่งให้หัวหน้างานตรวจ')}` : ''}`);
      onSaved(res.data[0].id);
    } catch (e) {
      if (uploaded.length) await supabase.storage.from(BUCKET).remove(uploaded);   // บันทึกไม่ผ่าน = ไม่ทิ้งไฟล์กำพร้า
      setBusy(false);
      if (e?.message) toast.error(e.message);
    }
  };

  const photoUrl = (w) => previews[w] || (init[`${w}_path`] ? urls[init[`${w}_path`]] : null);
  const full = { gridColumn: '1 / -1' };
  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 860px)', maxWidth: 860, maxHeight: '94vh', overflowY: 'auto' }}>
        <h3 style={{ marginTop: 0, marginBottom: 4, fontSize: 17, color: 'var(--text)' }}>💡 {mode === 'add' ? tr('ส่ง Kaizen') : tr('แก้ไข Kaizen')}</h3>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>{tr('แบบฟอร์ม Kaizen · พนักงานประจำ 1 เรื่อง/คน/ปี · ส่ง → หัวหน้างานตรวจ → ผจก.ต้นสังกัดประเมิน · ช่อง * ต้องกรอก')}</div>
        {init.status === 'returned' && init.review_note && (
          <div style={{ fontSize: 13, padding: '8px 10px', borderRadius: 'var(--r-md)', border: '1px solid var(--blue)', color: 'var(--text)', marginBottom: 10 }}>
            ↩️ {tr('ส่งกลับให้แก้')}: {init.review_note}
          </div>
        )}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: 12 }}>
          <div>
            <label style={lab}>{tr('ชื่อ-สกุล ผู้เสนอ (พนักงานประจำ)')} *</label>
            <PersonSelect source="employees" allowFree={false} value={f.employee_name || ''} onChange={pickEmp} placeholder={tr('ค้นชื่อ / รหัสพนักงาน…')} />
            <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{f.employee_code ? `${f.employee_code} · ${unitLabel(f) || tr('ไม่พบส่วนงาน')}` : ''}</div>
          </div>
          <div>
            <label style={lab}>{tr('โทร')}</label>
            <input style={inp} value={f.phone || ''} onChange={e => set('phone', e.target.value)} inputMode="tel" />
          </div>
          <div>
            <label style={lab}>{tr('วันที่')} *</label>
            <input style={inp} type="date" value={f.kaizen_date} onChange={e => set('kaizen_date', e.target.value)} />
          </div>
          <div style={full}>
            <label style={lab}>{tr('เรื่อง')} *</label>
            <input style={inp} value={f.title} maxLength={200} onChange={e => set('title', e.target.value)} placeholder={tr('เช่น ลดเวลาอัพเดทฟอร์มเอกสาร PPM Crane')} />
          </div>
          <div style={full}>
            <label style={lab}>{tr('ประเภท')} *</label>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', fontSize: 13 }}>
              {KINDS.map(k => (
                <label key={k.value} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="radio" name="kz-kind" checked={f.kind === k.value} onChange={() => set('kind', k.value)} />{tr(k.label)}
                </label>
              ))}
            </div>
          </div>
          <div style={full}>
            <ActivityRefField value={f.ref_code || ''} onChange={v => set('ref_code', v)} selfReg={init.reg_no} self={{ tbl: 'act05_kaizen', id: init.id }} inputStyle={inp} labelStyle={lab} />
          </div>
          {f.kind !== 'individual' && (
            <div style={full}>
              <label style={lab}>{tr('สมาชิกทีม (นอกจากผู้เสนอ)')} * <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({(f.members || []).length} {tr('คน · ทุกคนนับว่าร่วมกิจกรรม')})</span></label>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                {(f.members || []).map(m => (
                  <span key={m.code} style={chip}>
                    {m.name || m.code}
                    <button type="button" onClick={() => set('members', f.members.filter(x => x.code !== m.code))} aria-label={tr('เอาออก')} title={tr('เอาออก')}
                      style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', padding: '0 4px' }}>✕</button>
                  </span>
                ))}
              </div>
              <PersonSelect source="employees" allowFree={false} value="" onChange={addMember} placeholder={tr('เพิ่มสมาชิก (ค้นชื่อ / รหัส)…')} />
            </div>
          )}
          <div style={{ ...full, display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(300px, 100%), 1fr))', gap: 12 }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <PhotoPick label={tr('รูปสภาพก่อนปรับปรุง (16:9)')} url={photoUrl('before')} onPick={(file) => setCrop({ which: 'before', file })} />
              <label style={lab}>{tr('สภาพปัจจุบัน หรือ ปัญหา ก่อนปรับปรุง')} *</label>
              <textarea style={area} value={f.before_text} onChange={e => set('before_text', e.target.value)} placeholder={tr('ปัญหาเดิม + ตัวเลขที่วัดได้ เช่น เสียเวลา 3 นาที/ฟอร์ม')} />
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <PhotoPick label={tr('รูปสภาพหลังปรับปรุง (16:9)')} url={photoUrl('after')} onPick={(file) => setCrop({ which: 'after', file })} />
              <label style={lab}>{tr('วิธีการปรับปรุง')} *</label>
              <textarea style={area} value={f.after_text} onChange={e => set('after_text', e.target.value)} placeholder={tr('ทำอะไร อย่างไร + ผลหลังปรับปรุง')} />
            </div>
          </div>
          <div style={full}>
            <label style={lab}>{tr('ประเภทของ Kaizen')} *</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: 6, fontSize: 13 }}>
              {CATEGORIES.map(c => (
                <label key={c.value} style={{ display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
                  <input type="checkbox" checked={(f.categories || []).includes(c.value)} onChange={() => toggleCat(c.value)} />{tr(c.label)}
                </label>
              ))}
            </div>
            {(f.categories || []).includes('O') && <input style={{ ...inp, marginTop: 6 }} value={f.category_other || ''} onChange={e => set('category_other', e.target.value)} placeholder={tr('ระบุประเภทอื่นๆ')} />}
          </div>
          <div>
            <label style={lab}>{tr('จำนวนเงินที่ใช้ในการปรับปรุง (บาท)')}</label>
            <input style={inp} type="number" min="0" step="any" value={f.cost_baht ?? ''} onChange={e => set('cost_baht', e.target.value)} />
          </div>
          <div>
            <label style={lab}>{tr('ผลตอบแทนที่ได้รับ (บาท)')}</label>
            <input style={inp} type="number" min="0" step="any" value={f.return_baht ?? ''} onChange={e => set('return_baht', e.target.value)} />
          </div>
          <div>
            <label style={lab}>{tr('ระยะเวลาในการคืนทุน (เดือน)')}</label>
            <input style={inp} type="number" min="0" step="any" value={f.payback_months ?? ''} onChange={e => set('payback_months', e.target.value)} />
          </div>
          <div style={full}>
            <label style={lab}>{tr('ผลที่ได้รับจากการปรับปรุง (ที่ไม่สามารถคิดเป็นตัวเงิน)')}</label>
            <textarea style={{ ...area, minHeight: 56 }} value={f.non_money_result || ''} onChange={e => set('non_money_result', e.target.value)} placeholder={tr('เช่น ลด Human Error · ขยายผลไปเอกสารอีก 4 ฟอร์ม')} />
          </div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
          <button className="pg-btn" onClick={save} disabled={busy} style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>
            {busy ? tr('กำลังบันทึก…') : tr(mode === 'add' ? 'ส่งให้หัวหน้างานตรวจ' : init.status === 'returned' ? 'บันทึก + ส่งใหม่' : 'บันทึก')}
          </button>
        </div>
        {crop && (
          <ImageCropModal file={crop.file} aspect={16 / 9} outputSize={1280} webp allowGif={false}
            title={tr(crop.which === 'before' ? 'จัดรูปก่อนปรับปรุงให้อยู่ในกรอบ 16:9' : 'จัดรูปหลังปรับปรุงให้อยู่ในกรอบ 16:9')}
            onCancel={() => setCrop(null)}
            onConfirm={(x) => {
              const w = crop.which; setCrop(null);
              if (!x) return;
              setFiles(s => ({ ...s, [w]: x }));
              setPreviews(s => { if (s[w]) URL.revokeObjectURL(s[w]); return { ...s, [w]: URL.createObjectURL(x) }; });
            }} />
        )}
      </div>
    </div>
  );
}
