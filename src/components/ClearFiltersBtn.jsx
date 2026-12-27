/* ══ 🧹 ClearFiltersBtn — ปุ่ม "ล้างตัวกรอง" มาตรฐาน ═══════════  2026-10-22 · คำสั่ง user
   *"ขอปุ่มล้างตัวกรองด้วยได้มั้ย และควรจะมีทุกหน้านะที่มีระบบกรอง"*

   🔴 **ห้ามวาดปุ่มนี้เองในหน้า** — ฝังอยู่ใน <FilterBar> และ <TimeRangeBar> แล้ว ทุกหน้าได้ฟรี
   🔴 ไม่มีตัวกรองค้าง = ไม่วาดปุ่ม (ปุ่มที่กดแล้วไม่เกิดอะไร ทำให้คนเลิกเชื่อปุ่ม)
   🔴 ไม่แตะพารามิเตอร์ "ดูอะไรอยู่" (`?tab=` `?mo=` …) — กฎอยู่ `utils/filterReset.js` ที่เดียว
   ⚠️ หน้าที่เก็บตัวกรองไว้ใน React state (ไม่ขึ้น URL) ส่ง `onClear` มาเพิ่มเพื่อรีเซ็ต state ด้วย */
import { useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { clearableParams, resetSearch } from '../utils/filterReset';
import { usePageTools } from './Page';
import { CORE_SHELL } from '../utils/coreShell';
import useIsMobile from '../utils/useIsMobile';
import useLang from '../utils/useLang';   // 🌐 ป้ายปุ่มแปลที่จุดวาด
import { tr } from '../utils/i18n';

export default function ClearFiltersBtn({ keep, onClear, label = 'ล้างตัวกรอง' }) {
  const loc = useLocation();
  const nav = useNavigate();
  const { tr } = useLang();
  const hit = clearableParams(loc.search, keep);
  /* 🧰 25/12 (คำสั่ง user "ล้างตัวกรอง ไปอยู่ข้างเพิ่ม · แถวเดียวกัน") จอคอม: ปุ่มไปอยู่ Tool Bar ติดปุ่ม "เพิ่ม" (UI §6.74)
     แถบกรองในป๊อปอัป / หน้าที่ไม่มี Tool Bar / มือถือ = วาดในแถบเหมือนเดิม */
  const isMobile = useIsMobile();
  const markRef = useRef(null);
  const [inModal, setInModal] = useState(true);
  useLayoutEffect(() => { setInModal(!!markRef.current?.closest('[role="dialog"], .modal, .modal-overlay')); }, []);
  const run = () => {
    if (hit.length) nav({ pathname: loc.pathname, search: resetSearch(loc.search, keep) }, { replace: true });
    onClear?.();
  };
  const active = !!(hit.length || onClear);
  const up = CORE_SHELL && !isMobile && !inModal;
  const hosted = usePageTools(up && active ? [{ key: 'clear', label: hit.length ? `${tr(label)}: ${hit.join(' · ')}` : tr(label), onClick: run }] : null);
  const mark = <span ref={markRef} hidden />;
  if (up && hosted) return mark;
  // `onClear` = หน้ามีตัวกรองใน state ด้วย ⇒ ต้องโชว์ปุ่มแม้ URL ไม่มีอะไรค้าง
  if (!active) return mark;
  return (
    <>{mark}<button
      type="button"
      className="tbtn"
      onClick={run}
      title={hit.length ? `${tr("ล้าง")}: ${hit.join(' · ')}` : tr(label)}
      style={{
        height: 'var(--ctl-h)', padding: '0 10px', fontSize: 'var(--ctl-fs)',
        borderRadius: 'var(--r-md)', border: '1px solid var(--border)',
        background: 'var(--bg2-surf)', color: 'var(--text2)', cursor: 'pointer', whiteSpace: 'nowrap',
      }}
    >🧹 {tr(label)}</button></>
  );
}
