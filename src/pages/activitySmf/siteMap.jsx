/* ══ 🏭 Smart Factory Layout — ผังรวมโรงงาน (รูปเดียวกับ /factory-map) + หมุดจุดโปรเจค (05/12 · loop smf01) ══
   ต่อยอดผังเดิม: อ่านรูป `factory_map` + กรอบไลน์ `factory_line_regions` (อ่านอย่างเดียว · ระบบพิกัด % เดียวกัน)
   · หมุด = วงกลม + ป้ายใต้ (UI-CONVENTIONS marker) · ป้ายชิดขอบหนีบเข้าด้านใน · สีหมุด = สถานะ (`pinState`) ไอคอน = โครงการ
   · โหมดวางหมุด (`placing`): คลิกบนผัง → onPlace({x,y}) · ไม่มีรูปผัง = เขียนบอก (ห้ามโชว์กรอบว่างเงียบ) */
import { useRef, useState } from 'react';
import { tr } from '../../utils/i18n';
import { pctFromClick, projectIcon } from './sites.js';

const ptsStr = (pts) => (Array.isArray(pts) ? pts.map(p => `${p[0]},${p[1]}`).join(' ') : '');

/** @param {{ map, pins: {id,x,y,label,sub,tone,code,active}[], placing?: boolean, onPick?: Function, onPlace?: Function }} props */
export default function SiteMap({ map, pins, placing = false, onPick, onPlace }) {
  const boxRef = useRef(null);
  const [ghost, setGhost] = useState(null);
  if (map.loading) return <div style={{ padding: 24, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลดผังโรงงาน…')}</div>;
  if (map.err) return <div style={{ padding: 24, color: 'var(--red)', fontSize: 13 }}>⚠️ {tr('โหลดผังโรงงานไม่สำเร็จ')}: {map.err}</div>;
  if (!map.url) return <div style={{ padding: 24, color: 'var(--amber)', fontSize: 13 }}>{tr('ยังไม่มีรูปผังรวมโรงงาน — อัปโหลดที่หน้า ผังรวมโรงงาน (ตั้งค่าผัง) ก่อน')}</div>;

  const click = (e) => {
    if (!placing || !onPlace) return;
    const p = pctFromClick(e.clientX, e.clientY, boxRef.current?.getBoundingClientRect());
    if (p) onPlace(p);
  };
  const move = (e) => {
    if (!placing) return;
    setGhost(pctFromClick(e.clientX, e.clientY, boxRef.current?.getBoundingClientRect()));
  };

  return (
    <div ref={boxRef} onClick={click} onMouseMove={move} onMouseLeave={() => setGhost(null)}
      style={{ position: 'relative', width: '100%', cursor: placing ? 'crosshair' : 'default', userSelect: 'none', borderRadius: 'var(--r-md)', overflow: 'hidden', border: placing ? '2px dashed var(--accent)' : '1px solid var(--border)' }}>
      <img src={map.url} alt={tr('ผังรวมโรงงาน')} draggable={false} style={{ display: 'block', width: '100%', height: 'auto', opacity: 0.85 }} />
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', pointerEvents: 'none' }}>
        {map.regions.map(r => (
          <polygon key={r.line_name} points={ptsStr(r.points)} fill="none" stroke="var(--muted)" strokeOpacity={0.55} strokeWidth={0.25} vectorEffect="non-scaling-stroke" />
        ))}
      </svg>
      {pins.map(p => {
        const edge = p.x < 8 ? 'left' : p.x > 92 ? 'right' : 'center';
        return (
          <button key={p.id} type="button" title={[p.label, p.sub].filter(Boolean).join(' · ')}
            onClick={(e) => { e.stopPropagation(); if (!placing) onPick?.(p.id); }}
            style={{ position: 'absolute', left: `${p.x}%`, top: `${p.y}%`, transform: 'translate(-50%, -50%)', background: 'none', border: 0, padding: 0, cursor: placing ? 'crosshair' : 'pointer', zIndex: p.active ? 3 : 2 }}>
            <span style={{ display: 'grid', placeItems: 'center', width: 30, height: 30, borderRadius: '50%', fontSize: 15,
              background: 'var(--card)', border: `3px solid var(--${p.tone})`, boxShadow: p.active ? '0 0 0 4px var(--accent-dim)' : 'var(--shadow-float)' }}>
              {projectIcon(p.code)}
            </span>
            <span style={{ position: 'absolute', top: 33, whiteSpace: 'nowrap', fontSize: 11, fontWeight: 700, padding: '1px 6px', borderRadius: 'var(--r-sm, 6px)',
              background: 'var(--card)', color: 'var(--text)', border: `1px solid var(--${p.tone}-line, var(--border))`,
              ...(edge === 'left' ? { left: 0 } : edge === 'right' ? { right: 0 } : { left: '50%', transform: 'translateX(-50%)' }) }}>
              {p.label}
            </span>
          </button>
        );
      })}
      {placing && ghost && (
        <span aria-hidden style={{ position: 'absolute', left: `${ghost.x}%`, top: `${ghost.y}%`, transform: 'translate(-50%, -50%)', width: 30, height: 30, borderRadius: '50%', border: '3px dashed var(--accent)', pointerEvents: 'none' }} />
      )}
    </div>
  );
}
