/* 🧭 StdFilterBar — แถวเดียวเหนือตารางตาม ui-standard §5 (2026-12-24)
   ซ้าย = breadcrumb (หน้าหลัก / หมวด / หน้า มาจากเมนูเอง · หน้าส่งส่วนท้ายผ่าน `crumbs`) · ขวา = ปุ่มของหน้า ≤3 + ปุ่มสถานะ
   · ไม่มี dropdown ในแถวนี้ — หาด้วยช่องค้นหาบนช่องเดียว + เรียงที่หัวคอลัมน์ (`RegSortTh`)
   · ปุ่ม "เพิ่ม" อยู่บน Tool Bar (`<PageHeader tools>`) ไม่ใช่ที่นี่
   · มือถือ: หัวเพจมี breadcrumb ของตัวเองแล้ว ⇒ แถวนี้เหลือเฉพาะ crumb ที่ใส่ `keep` (เช่น ชื่อตัวที่เปิดอยู่)
   · แถบบนมี breadcrumb อยู่แล้ว ⇒ ซ่อนตัวนั้นระหว่างที่แถวนี้อยู่บนจอ (ไม่ให้ขึ้นสองที่) */
import { Fragment, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { NAV_ITEMS } from '../App';
import { ExtraToolSlot } from './Page';
import SubPagePicker from './SubPagePicker';
import useLang from '../utils/useLang';

/** เส้นทางหน้า (หน้าหลัก / หมวด / หน้า) — `FilterBar` กับหัวเพจใช้ตัวเดียวกันบนจอคอม (UI §6.74) */
export function CrumbTrail({ crumbs = [] }) {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    document.body.classList.add('has-std-crumbs');
    return () => document.body.classList.remove('has-std-crumbs');
  }, []);
  const nav = NAV_ITEMS.find(i => i.to === pathname);
  const path = [
    { label: 'หน้าหลัก', onClick: () => navigate('/') },
    ...(nav ? [{ label: nav.group }, { label: nav.label }] : []),
    ...crumbs,
  ];
  return (<>
    <nav className="ui-crumbs" aria-label={tr('ตำแหน่งหน้านี้')}>
      {path.map((c, i) => {
        const last = i === path.length - 1;
        return (
          <Fragment key={i}>
            {i > 0 && <span className="ui-crumb-sep" aria-hidden="true">/</span>}
            {c.onClick && !last
              ? <button type="button" onClick={c.onClick}>{tr(c.label)}</button>
              : <span title={last ? undefined : tr(c.label)} className={c.keep ? 'ui-crumb-keep' : undefined} aria-current={last ? 'page' : undefined}>{tr(c.label)}</span>}
          </Fragment>
        );
      })}
    </nav>
    <SubPagePicker />
  </>);
}

export default function StdFilterBar({ crumbs = [], flush = false, children }) {
  /* มีแถวตัวกรองอื่นอยู่เหนือแถวนี้แล้ว (เช่น แถบช่วงเวลา) = แถวนั้นถือเส้นทางหน้า แถวนี้เหลือปุ่มของตัวเอง + crumb ที่ใส่ `keep` */
  const [first, setFirst] = useState(true);
  const kept = crumbs.some(c => c.keep);
  return (
    <div className="ui-filter-bar" style={flush ? { marginBottom: 0 } : undefined}>
      {first || kept ? <CrumbTrail crumbs={crumbs} /> : <span />}
      <div className="ui-filter-group">{children}<ExtraToolSlot onOwner={setFirst} /></div>
    </div>
  );
}
