/* ══ ✅ ตรวจประเมินกลาง — ชิ้นจอที่ใช้ร่วมกันในหน้า (ตาราง/เลือกแถว/ปุ่มบน = ของกลางผ่าน `storeUsage/suUi`) ══ */
import { useEffect, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import ImageCropModal from '../../components/ImageCropModal';
import { AttachImage } from '../../components/ImageLightbox';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { extOfBlob, uploadOpts, withMime } from '../../utils/storageUpload';
import { tr } from '../../utils/i18n';

const BUCKET = 'act-public';
export const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
export const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
export const pickChip = (on) => ({ padding: '5px 12px', borderRadius: 'var(--r-pill)', fontSize: 12, cursor: 'pointer', border: `1px solid ${on ? 'var(--green)' : 'var(--border2)'}`, background: on ? 'var(--green-dim)' : 'var(--card)', color: on ? 'var(--green)' : 'var(--text2)', fontWeight: on ? 700 : 400 });
export const KEEP = ['sec'];   // หัวข้อที่เปิดอยู่ ไม่ใช่ตัวกรอง — ปุ่มล้างตัวกรองห้ามพาออกจากหัวข้อ
export const areaLabel = (a) => (a ? `${a.area_code} ${a.act_area_name}` : '-');
export const names = (list) => (list || []).map(p => p.name || p.code).join(', ') || '-';

/** อัปรูป 1 ไฟล์ → URL สาธารณะ · ล้ม = throw (ผู้เรียกหยุดก่อนเขียนฐาน) */
export async function uploadPhoto(kind, year, file) {
  const path = `chk/${kind}/${year}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extOfBlob(file, 'webp')}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, withMime(file, path), uploadOpts());
  if (error) throw new Error(error.message);
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** ช่องรูป 16:9 (ครอปก่อนเสมอ) — `file` = รูปใหม่ที่ยังไม่ได้อัป · `url` = รูปเดิม */
export function PhotoBox({ url, file, onFile, label, disabled, onCropping, width = 176 }) {
  const ref = useRef(null);
  const [crop, setCrop] = useState(null);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!file) { setPreview(null); return undefined; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const src = preview || url;
  const box = { width, height: Math.round(width * 9 / 16), borderRadius: 'var(--r-sm)' };
  const close = () => { setCrop(null); onCropping?.(false); };
  return (
    <div style={{ width, flexShrink: 0 }}>
      {src ? <AttachImage url={src} title={label} alt={label} maxHeight={box.height} imgStyle={{ ...box, objectFit: 'cover' }} lazy={false} />
        : <div style={{ ...box, border: `1px dashed ${onFile ? 'var(--red)' : 'var(--border2)'}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: onFile ? 'var(--red)' : 'var(--muted)', background: 'var(--card)' }}>{onFile ? `${label} 16:9` : tr('ไม่มีรูป')}</div>}
      {onFile && <>
        <button type="button" className="pg-btn" style={{ marginTop: 6, width: '100%', justifyContent: 'center' }} disabled={disabled} onClick={() => ref.current?.click()}>{tr(src ? 'เปลี่ยนรูป' : 'แนบรูป')}</button>
        <input ref={ref} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const f = await acceptImageFile(p); if (f) { setCrop(f); onCropping?.(true); } }} />
      </>}
      {crop && <ImageCropModal file={crop} aspect={16 / 9} outputSize={1280} webp allowGif={false} title={tr('จัดรูปให้อยู่ในกรอบ 16:9')}
        onCancel={close} onConfirm={(f) => { close(); if (f) onFile(f); }} />}
    </div>
  );
}
