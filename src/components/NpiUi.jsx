/* ═══ NpiUi — ชิ้นส่วน UI ร่วมของโมดูล NPI (/npi + component ย่อย) ═══
   เก็บไว้ที่เดียวให้ทุกแท็บหน้าตาเดียวกัน — Modal (ไม่ปิดจาก backdrop ตาม UI §5) · Pill · ไฟสี · ฟิลด์ · ปุ่ม
   + ตัวอัปโหลดไฟล์เข้า bucket npi-files (PDF/รูป/office ≤20MB · รูปบีบ 2560px ก่อน) */
import { LIGHT } from '../utils/npi';
import { uploadAttachment, removeAttachment, attachFileName } from '../utils/fileAttach';
import FilePickBase from './FilePick';
import CentralModal from './Modal';
import Field from './Field';

import { tr } from '../utils/i18n';
import { tint } from '../utils/statusTone';   // สีเป็น token ได้ — ต่อ alpha-hex ท้าย var() = CSS ทิ้งทั้งบรรทัด
export const inp = {
  width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)',
  background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box',
};
export const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: 14 };
export const btn = (bg = 'var(--accent)', fg = 'var(--accent-ink)') => ({
  padding: '6px 12px', borderRadius: 8, border: 'none', background: bg, color: fg, fontSize: 12, fontWeight: 800, cursor: 'pointer',
});
export const ghost = {
  padding: '6px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
};
export const thSt = { padding: '7px 9px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left', whiteSpace: 'nowrap', borderBottom: '1px solid var(--border)' };
export const tdSt = { padding: '7px 9px', fontSize: 12, color: 'var(--text2)', borderTop: '1px solid var(--border)', verticalAlign: 'top' };
/* 🗂️ 21/12 ช่องของ `<table className="rec-list">` (UI §6.25) — ขนาดตัวอักษร/ระยะ/หัวค้าง มาจาก CSS กลาง ห้ามใส่ซ้ำที่นี่ */
export const recTh = { textAlign: 'left', whiteSpace: 'nowrap' };
export const recTd = { verticalAlign: 'top', color: 'var(--text2)' };

export { Field };   // ช่องกรอกกลาง (UI §6.63) — ส่งต่อให้ไฟล์ที่ import จาก NpiUi อยู่แล้ว

export function Pill({ label, color = 'var(--muted)', title, small }) {
  return (
    <span title={title} style={{ display: 'inline-block', padding: small ? '0 6px' : '1px 8px', borderRadius: 'var(--r-pill)',
      fontSize: small ? 11 : 11.5, fontWeight: 800, color, background: tint(color, 'dim'), border: `1px solid ${tint(color, 'line')}`, whiteSpace: 'nowrap' }}>
      {label}
    </span>
  );
}

/** ไฟสี Andon: กระพริบเฉพาะแดง (UI §2) */
export function LightDot({ light = 'grey', size = 12, title }) {
  const c = (LIGHT[light] || LIGHT.grey).color;
  return (
    <span title={title || tr(LIGHT[light]?.label)} className={light === 'red' ? 'dt-alarm-blink' : undefined}
      style={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', background: c,
        boxShadow: light === 'grey' ? 'none' : `0 0 0 3px ${c}33`, flexShrink: 0 }} />
  );
}

/** select จาก meta { key: {label,color} } */
export function MetaSelect({ value, onChange, meta, disabled, style, exclude = [] }) {
  return (
    <select value={value || ''} onChange={e => onChange(e.target.value)} disabled={disabled} style={{ ...inp, ...style }}>
      {Object.entries(meta).filter(([k]) => !exclude.includes(k)).map(([k, m]) => <option key={k} value={k}>{tr(m.label)}</option>)}
    </select>
  );
}

/** Modal ฟอร์ม — ⚠️ ไม่ปิดจาก backdrop (UI-CONVENTIONS §5: เผลอแตะแล้วข้อมูลหายทั้งฟอร์ม) */
export function Modal({ title, onClose, children, width = 640, footer }) {
  return <CentralModal title={title} onClose={onClose} width={width} footer={footer}>{children}</CentralModal>;
}

/** แถบเตือนโหลดไม่ได้/ยังไม่ apply migration — ห้ามเงียบ */
export function WarnBar({ children, color = 'var(--red)' }) {
  if (!children) return null;
  return (
    <div style={{ background: tint(color, 'dim'), border: `1px solid ${tint(color, 'line')}`, color, borderRadius: 'var(--r-md)', padding: '8px 12px', fontSize: 12.5, fontWeight: 700, marginBottom: 10 }}>
      {children}
    </div>
  );
}

/* 📎 ไฟล์แนบ NPI — สูตรจริง (HEIC · GIF · บีบรูป · uploadOpts) อยู่ที่ `utils/fileAttach.js`
   🔴 ห้ามเขียนสูตรซ้ำที่นี่ — ย้ายออกไป 01/11 เพื่อให้โมดูลอื่น (OJT ฯลฯ) ใช้ชุดเดียวกัน */
const NPI_BUCKET = 'npi-files';
/** อัปโหลดไฟล์เข้า bucket npi-files → public URL · null = ล้มเหลว (toast แล้ว) */
export const uploadNpiFile = (folder, file) => uploadAttachment(NPI_BUCKET, folder, file);
/** ลบไฟล์ใน bucket จาก public URL (best-effort) */
export const removeNpiFile = (url) => removeAttachment(NPI_BUCKET, url);

/** ปุ่มเลือกไฟล์ + สถานะกำลังอัป (ตัวจริง = components/FilePick.jsx · ที่นี่แค่ผูกสไตล์ ghost ของ NPI) */
export function FilePick(props) { return <FilePickBase baseStyle={ghost} {...props} />; }

export const fileName = attachFileName;
