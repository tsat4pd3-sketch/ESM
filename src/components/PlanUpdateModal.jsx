/* ══ 📝 หน้าต่างอัพเดทแผนงาน (26/12 · คำสั่ง user "คลิก อัพเดทข้อมูล ช่วงเวลาที่เราอัพเดทสถานะ แนบรูปภาพ พิมพ์รายละเอียด")
   เปิดจากการคลิกช่วงเวลาบน <PlanGantt> · บน = ฟอร์ม (เฉพาะคนที่แก้แผนข้อนั้นได้) · ล่าง = ที่อัพเดทไปแล้ว ใหม่สุดก่อน
   · บันทึกผ่าน RPC `act_task_report` (ลงอัพเดท + ปรับ % ของข้อในแผนพร้อมกัน · ฐานเช็คสิทธิ์ซ้ำ) · รูปอัปก่อน ล้ม = ไม่บันทึก */
import { useEffect, useRef, useState } from 'react';
import Modal from './Modal';
import BusyButton from './BusyButton';
import Segmented from './Segmented';
import Icon from './Icon';
import { DeleteButton } from './IconButton';
import { AttachImage } from './ImageLightbox';
import { toast } from './Toast';
import { supabase } from '../supabaseClient';
import { tr } from '../utils/i18n';
import { fmtDate } from '../utils/dateFormat';
import { checkWrite } from '../utils/dbWrite';
import { askConfirm } from '../utils/askConfirm';
import { acceptImageFile } from '../utils/acceptImageFile';
import resizeImage from '../utils/resizeImage';
import { extOfBlob, uploadOpts } from '../utils/storageUpload';
import { actorFields, getActor } from '../utils/actorStamp';
import { UPDATE_PHOTO_MAX, newestFirst, progressOf, updateBlock } from '../utils/planUpdates.js';

const BUCKET = 'act-public';
const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
const photoPath = (activity, year, task, i, file) => `plan/${activity}/${year}/${task}-${Date.now()}-${i}.${extOfBlob(file)}`;
const thumb = { width: 112, height: 63, objectFit: 'cover', borderRadius: 'var(--r-sm)' };

/** @param {{ activity: string, year: number, row: any, date: string, today: string, updates: any[], canWrite: boolean, canDeleteAny: boolean, isHead: boolean, titleOf: (id: string) => string, onClose: () => void, onSaved: () => void }} p */
export default function PlanUpdateModal({ activity, year, row, date, today, updates, canWrite, canDeleteAny, isHead, titleOf, onClose, onSaved }) {
  const p0 = Number(row.progress) || 0;
  const [on, setOn] = useState(date);
  const [status, setStatus] = useState(p0 >= 100 ? 'done' : 'doing');
  const [pct, setPct] = useState(p0 > 0 && p0 < 100 ? String(p0) : '');
  const [detail, setDetail] = useState('');
  const [photos, setPhotos] = useState([]);   // [{ file, url }]
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const urls = useRef([]);
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), []);

  const list = newestFirst(updates);
  const form = canWrite && !isHead;
  const block = updateBlock({ on, status, pct, detail }, today);
  const dirty = !!detail.trim() || photos.length > 0;

  const addPhotos = async (files) => {
    setBusy(true);
    const got = [];
    for (const f of files.slice(0, UPDATE_PHOTO_MAX - photos.length)) {
      const okFile = await acceptImageFile(f, { allowGif: false });
      if (!okFile) continue;
      const small = await resizeImage(okFile, 1280, 0.8, { webp: true });
      const url = URL.createObjectURL(small); urls.current.push(url);
      got.push({ file: small, url });
    }
    setPhotos(l => [...l, ...got]); setBusy(false);
    if (files.length > UPDATE_PHOTO_MAX - photos.length) toast.info(`${tr('แนบได้ไม่เกิน')} ${UPDATE_PHOTO_MAX} ${tr('รูป')}`);
  };

  const save = async () => {
    if (block) { toast.error(tr(block)); return; }
    setBusy(true);
    const sent = [];
    for (const [i, x] of photos.entries()) {
      const path = photoPath(activity, year, row.act_task, i, x.file);
      const up = await supabase.storage.from(BUCKET).upload(path, x.file, uploadOpts({ contentType: x.file.type }));
      if (up.error) { setBusy(false); toast.error(`${tr('อัปโหลดรูปไม่สำเร็จ')}: ${up.error.message}`); return; }
      sent.push(supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl);
    }
    const res = await supabase.rpc('act_task_report', { p_activity: activity, p_task: row.act_task, p_on: on, p_progress: progressOf(status, pct), p_detail: detail.trim(),
      p_photos: sent, p_by_name: actorFields().updated_by_name || null });
    setBusy(false);
    if (!checkWrite(res, tr('บันทึกอัพเดท'))) return;
    toast.success(`${tr('อัพเดทแล้ว')} · ${row.title}`);
    onSaved();
  };
  const remove = async (u) => {
    if (!await askConfirm(`${tr('ลบอัพเดทวันที่')} ${fmtDate(u.on_date)} ?`)) return;
    setBusy(true);
    const res = await supabase.rpc('act_task_report_delete', { p_id: u.act_task_update });
    setBusy(false);
    if (!checkWrite(res, tr('ลบอัพเดท'))) return;
    toast.success(tr('ลบอัพเดทแล้ว')); onSaved();
  };

  return (
    <Modal title={form ? tr('อัพเดทแผนงาน') : tr('ความคืบหน้าของแผนงาน')} busy={busy} dirty={dirty} onClose={onClose}
      sub={`${row.title}${row.start_date ? ` · ${tr('แผน')} ${fmtDate(row.start_date)} – ${fmtDate(row.end_date)}` : ''}`}
      footer={<>
        {form && block && dirty && <span style={{ fontSize: 12, color: 'var(--red)', marginRight: 'auto' }}>{tr(block)}</span>}
        <button type="button" className="pg-btn" onClick={onClose} disabled={busy}>{tr(form ? 'ยกเลิก' : 'ปิด')}</button>
        {form && <BusyButton variant="primary" onClick={save} busy={busy} busyLabel={tr('กำลังบันทึก…')} disabled={!!block}>{tr('บันทึก')}</BusyButton>}
      </>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {form && (
          <>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <label style={{ width: 150 }}><span style={lab}>{tr('วันที่อัพเดท')} *</span>
                <input type="date" style={inp} value={on} max={today} onChange={e => setOn(e.target.value)} /></label>
              <div><span style={lab}>{tr('สถานะ')} *</span>
                <Segmented label={tr('สถานะ')} value={status} onChange={setStatus}
                  options={[{ value: 'wait', label: tr('ยังไม่เริ่ม') }, { value: 'doing', label: tr('กำลังทำ') }, { value: 'done', label: tr('เสร็จแล้ว') }]} /></div>
              {status === 'doing' && <label style={{ width: 90 }}><span style={lab}>{tr('คืบหน้า %')} *</span>
                <input type="number" min={1} max={99} style={{ ...inp, textAlign: 'right' }} value={pct} onChange={e => setPct(e.target.value)} /></label>}
            </div>
            <label><span style={lab}>{tr('รายละเอียด')} *</span>
              <textarea rows={4} maxLength={2000} style={{ ...inp, resize: 'vertical' }} value={detail} onChange={e => setDetail(e.target.value)} placeholder={tr('ทำอะไรไปแล้ว ติดปัญหาอะไร')} /></label>
            <div><span style={lab}>{tr('รูปภาพ')} ({photos.length}/{UPDATE_PHOTO_MAX})</span>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                {photos.map((x, i) => (
                  <div key={x.url} style={{ position: 'relative' }}>
                    <img src={x.url} alt={`${tr('รูปภาพ')} ${i + 1}`} style={{ ...thumb, display: 'block' }} />
                    <button type="button" aria-label={`${tr('เอารูปออก')} ${i + 1}`} disabled={busy} onClick={() => setPhotos(l => l.filter(y => y !== x))}
                      style={{ position: 'absolute', top: 3, right: 3, width: 24, height: 24, borderRadius: '50%', border: '1px solid var(--border)', background: 'var(--card)', color: 'var(--text)', cursor: 'pointer', lineHeight: 1 }}>×</button>
                  </div>
                ))}
                {photos.length < UPDATE_PHOTO_MAX && <button type="button" className="pg-btn" disabled={busy} onClick={() => fileRef.current?.click()}><Icon glyph="📷" size="1em" /> {tr('แนบรูป')}</button>}
              </div>
              <input ref={fileRef} type="file" accept="image/*" multiple style={{ display: 'none' }}
                onChange={(e) => { const f = [...(e.target.files || [])]; e.target.value = ''; if (f.length) addPhotos(f); }} />
            </div>
          </>
        )}
        {isHead && canWrite && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ข้อหลักคิด % จากข้อย่อย ให้คลิกอัพเดทที่ข้อย่อย')}</div>}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, ...(form ? { borderTop: '1px solid var(--border)', paddingTop: 12 } : null) }}>
          <b style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ที่อัพเดทไปแล้ว')} ({list.length})</b>
          {!list.length && <span style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีการอัพเดท')}</span>}
          {list.map(u => (
            <div key={u.act_task_update} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '8px 10px', display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, color: 'var(--text2)' }}>
                <b style={{ color: 'var(--text)' }}>{fmtDate(u.on_date)}</b><span>{u.progress}%</span>
                <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{isHead ? `${titleOf(u.act_task)} · ` : ''}{u.created_by_name || '-'}</span>
                {canWrite && !isHead && (canDeleteAny || (u.created_by && u.created_by === getActor().uid)) && <DeleteButton title={`${tr('ลบอัพเดทวันที่')} ${fmtDate(u.on_date)}`} onClick={() => remove(u)} disabled={busy} />}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{u.detail}</div>
              {u.photos?.length > 0 && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {u.photos.map((url, i) => <AttachImage key={url} url={url} alt={`${tr('รูปภาพ')} ${i + 1}`} title={row.title} maxHeight={63} imgStyle={thumb} />)}
              </div>}
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}
