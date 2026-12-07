/* 📦 ของกลางของหน้า /products (แยกจาก `src/pages/ProductMaster.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   สไตล์/ตัวช่วยที่ใช้ทั้งแท็บสินค้า (ใน ProductMaster.jsx) และแผงอื่น — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { useState, useMemo } from 'react';
import SearchInput from '../../components/SearchInput';
import { tr } from '../../utils/i18n';

export const inputSt = {
  width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid var(--border)',
  background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box',
  fontFamily: 'var(--font-body)',
};
export const btnPrimary = {
  background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', borderRadius: 8,
  padding: '8px 18px', fontSize: 13, fontWeight: 700, cursor: 'pointer', fontFamily: 'var(--font-body)',
};
export const btnSecondary = {
  background: 'var(--bg2)', color: 'var(--text)', border: '1px solid var(--border)',
  borderRadius: 8, padding: '8px 16px', fontSize: 13, cursor: 'pointer', fontFamily: 'var(--font-body)',
};

/* ── Picker เลือกจากทะเบียนกลาง Material Master ──
   โมเดล material master: parts_master = ทะเบียนตัวตนทุก mat (1/2/3/5)
   มุมมองอื่น (Product = มุมผลิต · Kanban = มุมการดึง) เลือกจากทะเบียนนี้ ไม่พิมพ์เลขใหม่เอง */
export function PartsPickModal({ parts, onPick, onClose }) {
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    const base = !s ? parts : parts.filter(p =>
      (p.mat_no || '').toLowerCase().includes(s) ||
      (p.part_name || '').toLowerCase().includes(s) ||
      (p.part_no || '').toLowerCase().includes(s) ||
      (p.supplier || '').toLowerCase().includes(s));
    return base.slice(0, 120);
  }, [parts, q]);
  return (
    <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2300, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 20, width: 'min(95vw,540px)', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }}>
        <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 4, color: 'var(--text)', fontFamily: 'var(--font-display)' }}>{tr('เลือกจากทะเบียนกลาง Material Master')}</div>
        <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 10 }}>{tr("ตัวตนสินค้า (MAT/ชื่อ) มาจากทะเบียนกลางที่เดียว — ไม่มีในลิสต์ = ไปเพิ่มที่ แท็บ Material Master ก่อน")}</div>
        <SearchInput autoFocus value={q} onChange={setQ} fields={tr("MAT / ชื่อ / P.NO / supplier")}
          style={{ marginBottom: 10 }} inputStyle={inputSt} />
        <div style={{ overflowY: 'auto', flex: 1, minHeight: 120, border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
          {filtered.length === 0 && (
            <div style={{ padding: 16, fontSize: 12, color: 'var(--muted)', textAlign: 'center' }}>{tr('ไม่พบพาร์ทที่ตรงเงื่อนไข — เพิ่มได้ที่ แท็บ Material Master')}</div>
          )}
          {filtered.map(p => (
            <div key={p.id} onClick={() => onPick(p)}
              style={{ padding: '8px 12px', borderBottom: '1px solid var(--border)', cursor: 'pointer', display: 'flex', gap: 10, alignItems: 'center' }}>
              {p.image_url
                ? <img src={p.image_url} alt="" loading="lazy" style={{ width: 28, height: 28, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)', flexShrink: 0 }} />
                : <div style={{ width: 28, height: 28, borderRadius: 'var(--r-md)', background: 'var(--bg2-surf)', border: '1px solid var(--border)', flexShrink: 0 }} />}
              {/* ลำดับ ชื่องาน → MAT (UI §6.21 · 2026-09-30) */}
              <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.part_name}</span>
              <span style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--blue)', flexShrink: 0 }}>MAT {p.mat_no}</span>
              {p.qty_per_pkg > 0 && <span style={{ fontSize: 11, color: 'var(--muted)', flexShrink: 0 }}>{p.qty_per_pkg}/pkg</span>}
            </div>
          ))}
        </div>
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
          <button onClick={onClose} style={btnSecondary}>{tr('ปิด')}</button>
        </div>
      </div>
    </div>
  );
}

export const TH = ({ children, w }) => (
  <th style={{ padding: '8px 10px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left', textTransform: 'uppercase', letterSpacing: '0.05em', whiteSpace: 'nowrap', width: w }}>{tr(children)}</th>
);
export const TD = ({ children, style }) => (
  <td style={{ padding: '8px 10px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)', ...style }}>{children}</td>
);
