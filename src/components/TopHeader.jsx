/* 🧭 แถบบน (Top Header) แบบ Core — ต้นแบบ 20/12 · เปิดเฉพาะ `CORE_SHELL` (utils/coreShell.js) · จอคอมเท่านั้น
   ซ้าย = ชื่อหน้า + ทางมา · ขวา = ค้นหา (ช่องเดียวของแอป · Ctrl+K) · นาฬิกา 2 บรรทัด (พ.ศ. / เวลาไทย) · ผู้ใช้
   ค้นหา = พิมพ์ส่งต่อให้ช่องค้นหาของตารางในหน้า (กลไกเดียวกับปุ่ม 🔍 ใน PageHeader) · หน้าไม่มีช่อง = ช่องหรี่ + บอกเหตุ */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import useLang from '../utils/useLang';
import Icon from './Icon';
import { bangkokParts } from '../utils/coreShell';
import { monthsShort, weekdaysShort, yearDisplay } from '../utils/dateFormat';

export const TOP_SEARCH_ID = 'core-top-search';

function findPageSearch() {
  const scope = document.querySelector('main.app-sheet') || document.querySelector('main');
  if (!scope) return null;
  const all = [...scope.querySelectorAll('input[type="search"]')].filter(el => el.id !== TOP_SEARCH_ID && !el.closest('[role="dialog"], .modal, .modal-overlay'));
  return all.find(el => el.hasAttribute('data-tool-search')) || all.find(el => el.offsetParent !== null) || null;
}
function pushValue(el, v) {
  const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
  if (set) set.call(el, v); else el.value = v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id); }, []);
  const p = bangkokParts(now);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', lineHeight: 1.2, flexShrink: 0 }}>
      <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap' }}>
        {weekdaysShort()[p.wd]} {p.d} {monthsShort()[p.m]} {yearDisplay(p.y)}
      </span>
      <span style={{ fontSize: 11.5, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>{p.time}</span>
    </div>
  );
}

export default function TopHeader({ navItem, pathname, userName, avatarUrl }) {
  const { tr } = useLang();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [has, setHas] = useState(false);
  const [ph, setPh] = useState('');
  const target = useRef(null);
  /* เปลี่ยนหน้า = ล้างคำค้น (UI_STANDARD §4 "changing page clears it") · เฝ้าดูว่าหน้ามีช่องค้นหาจริงไหม (ช่องอาจมาทีหลัง) */
  useEffect(() => {
    setQ(''); target.current = null;
    const scope = document.querySelector('main.app-sheet') || document.querySelector('main');
    const check = () => { const el = findPageSearch(); target.current = el; setHas(!!el); setPh(el?.placeholder || ''); };
    check();
    if (!scope) return undefined;
    const mo = new MutationObserver(check);
    mo.observe(scope, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'data-tool-search', 'style', 'class'] });
    return () => mo.disconnect();
  }, [pathname]);
  const onChange = (v) => {
    setQ(v);
    const el = target.current;
    if (el && el.isConnected) pushValue(el, v);
  };
  const title = navItem ? tr(navItem.label) : '';
  return (
    /* ไม่ sticky (20/12): แถบแท็บ/Tool Bar ของหัวเพจ + ของที่ค้างบนในหน้า ใช้ top:0 อยู่แล้ว — แถบบนค้างทับจะบังของพวกนั้น · Ctrl+K ยังพาไปช่องค้นหาได้เสมอ */
    <header data-core-topbar="1" style={{ position: 'relative', zIndex: 60, height: '3.35rem', display: 'flex', alignItems: 'center',
      justifyContent: 'space-between', gap: '1rem', padding: '0 4rem 0 1.5rem', background: 'var(--card)', borderBottom: '1px solid var(--border)',
      marginTop: -14, marginBottom: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{title}</div>
          {navItem && (
            <div style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
              <button type="button" onClick={() => navigate('/')} style={{ background: 'none', border: 'none', padding: 0, cursor: 'pointer', color: 'var(--muted)', fontSize: 'inherit' }}>{tr('หน้าหลัก')}</button>
              {' › '}{tr(navItem.group)}{' › '}<span style={{ color: 'var(--text2)' }}>{title}</span>
            </div>
          )}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexShrink: 0 }}>
        <span className="search-input" style={{ width: '17rem', opacity: has ? 1 : 0.5 }} data-tip={has ? undefined : tr('หน้านี้ไม่มีตารางให้ค้นหา')}>
          <span className="search-ico" aria-hidden="true"><Icon glyph="🔍" size="1em" /></span>
          <input id={TOP_SEARCH_ID} type="search" value={q} disabled={!has} placeholder={has ? (ph || tr('ค้นหา')) : tr('ค้นหา')} aria-label={tr('ค้นหาในตารางของหน้านี้')}
            onChange={e => onChange(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Escape') { onChange(''); e.currentTarget.blur(); }
              if (e.key === 'Enter') { const el = target.current; if (el && el.isConnected) el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true })); }
            }}
            style={{ paddingLeft: 30, paddingRight: '3rem' }} />
          <kbd style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', fontSize: 11, color: 'var(--muted)',
            border: '1px solid var(--border2)', borderRadius: 'var(--r-xs)', padding: '0 4px', pointerEvents: 'none' }}>Ctrl K</kbd>
        </span>
        <Clock />
        <span data-tip={userName || ''} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 10px 3px 3px', borderRadius: 'var(--r-pill)',
          border: '1px solid var(--border)', background: 'var(--bg2)', maxWidth: '12rem' }}>
          {avatarUrl
            ? <img src={avatarUrl} alt="" loading="lazy" style={{ width: 26, height: 26, borderRadius: '50%', objectFit: 'cover' }} />
            : <span style={{ width: 26, height: 26, borderRadius: '50%', background: 'var(--accent-dim)', color: 'var(--accent)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 12 }}>{(userName || '?').slice(0, 1)}</span>}
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{userName || ''}</span>
        </span>
      </div>
    </header>
  );
}
