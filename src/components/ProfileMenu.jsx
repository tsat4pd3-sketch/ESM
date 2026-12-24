/* 👤 เมนูส่วนตัวใต้ชื่อที่แถบบน (24/12 · คำสั่ง user "เครื่องมือหรือข้อมูลส่วนตัวควรอยู่ด้านในกรอบ เมื่อกดแล้วแสดงลงด้านล่าง")
   · รายการมาจาก `buildProfileMenu()` ชุดเดียวกับหน้า Home/มือถือ — ห้ามเติมปุ่มในไฟล์นี้
   · จอคอมเท่านั้น (มือถือ = ท้าย drawer · จอ TV = แถบบนของกรอบจอ · Home = dropdown ของหน้าเอง)
   · Sidebar เป็นคนวาดผ่าน portal ลงช่องใน TopHeader — โมดัล/handler ของเมนูอยู่ที่ Sidebar ที่เดียว */
import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Icon from './Icon';
import { SwitchTrack } from './Switch';
import { tr } from '../utils/i18n';

const LINE_BEFORE = new Set(['notifyPrefs', 'viewAs', 'remoteLink', 'lang', 'logout']);   // เส้นคั่นก่อนรายการนี้

export default function ProfileMenu({ name, sub, avatarUrl, items, remoteCode }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  const btn = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const down = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); btn.current?.focus(); } };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', down, true); document.removeEventListener('keydown', key); };
  }, [open]);

  const face = (size) => (avatarUrl
    ? <img src={avatarUrl} alt="" style={{ width: size, height: size, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }} />
    : <span style={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, background: 'var(--accent-dim)', color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12 }}>{(name || '?').slice(0, 1)}</span>);
  const clip = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
  const rowOf = (it) => ({ width: '100%', textAlign: 'left', background: 'none', border: 'none', color: it.danger ? 'var(--red)' : it.color || 'var(--text)' });

  return (
    <div ref={box} style={{ position: 'relative' }}>
      <button ref={btn} type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(v => !v)}
        data-tip={open ? undefined : tr('โปรไฟล์/ลายเซ็น/ธีม/ออกจากระบบ')}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px 3px 3px', borderRadius: 'var(--r-pill)', cursor: 'pointer',
          border: `1px solid ${open ? 'var(--accent)' : 'var(--border)'}`, background: open ? 'var(--accent-dim)' : 'var(--bg2)', maxWidth: '13rem' }}>
        {face(26)}
        <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', ...clip }}>{name || ''}</span>
        {remoteCode && <Icon glyph="📺" size={13} />}
        <span aria-hidden="true" style={{ fontSize: 11, color: 'var(--muted)' }}>{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <div style={{ position: 'absolute', top: 'calc(100% + 8px)', right: 0, width: 280, zIndex: 70, padding: 8, borderRadius: 'var(--r-lg)',
          background: 'var(--card)', border: '1px solid var(--border)', boxShadow: 'var(--shadow-float)', maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 8px 10px' }}>
            {face(34)}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text)', ...clip }}>{name || ''}</div>
              <div style={{ fontSize: 11.5, color: 'var(--muted)', ...clip }} data-tip={sub}>{sub}</div>
            </div>
          </div>
          {items.map((it, i) => (
            <Fragment key={it.key}>
              {(i === 0 || LINE_BEFORE.has(it.key)) && <div style={{ borderTop: '1px solid var(--border)', margin: '4px 0' }} />}
              {it.to ? (
                <Link to={it.to} className="nav-link" style={{ color: it.color || 'var(--text)' }} onClick={() => setOpen(false)}>
                  <Icon glyph={it.icon} size={15} /><span>{tr(it.label)}</span>
                </Link>
              ) : it.kind === 'toggle' ? (
                <button type="button" role="switch" aria-checked={!!it.on} className="nav-link" style={rowOf(it)} onClick={it.onClick}>
                  <Icon glyph={it.icon} size={15} /><span style={{ flex: 1 }}>{tr(it.label)}</span><SwitchTrack on={it.on} />
                </button>
              ) : (
                <button type="button" className="nav-link" style={rowOf(it)} onClick={() => { setOpen(false); it.onClick?.(); }}>
                  <Icon glyph={it.icon} size={15} /><span>{tr(it.label)}</span>
                </button>
              )}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}
