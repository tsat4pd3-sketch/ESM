/* 📦 FactoryStaffView ของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../../supabaseClient';
import FilterBar from '../../components/FilterBar';
import { useMergeParams } from '../../utils/useTabParam';
import { fetchAllPages } from '../../utils/fetchByIds';
import { naturalCompare } from '../../utils/listOrder';
import { getCurrentShift } from '../../utils/workDate';
import { lineFamilyOf, lineGroupRoot, stationsOfLineFamily, layoutPeople, stationSkillGaps, lineStaffStatus, lineFamilyDown, lineStaffLabel } from '../../utils/manpowerBoard';
import { cachedMaster } from '../../utils/masterCache';
import FactoryMiniMap from '../../components/FactoryMiniMap';
import { labelAnchor } from '../../utils/regionGeom';
import useIsMobile from '../../utils/useIsMobile';
import { tr as trI18n } from '../../utils/i18n';
import { STAFF_TEXT, STAFF_TONE, useShiftOfEmp } from './shared';
import Icon from '../../components/Icon';

const STAFF_RANK = { bad: 0, warn: 1, none: 2, good: 3 };

/* ── 🗺️ ภาพรวมทั้งโรงงาน ── */
export function FactoryStaffView({ lines, depts, attendance, maps, stationPlans, skills, employees, scopeNames, viewSwitch }) {
  const merge = useMergeParams();
  const isMobile = useIsMobile();
  const [ws, setWs] = useState(null);         // workstations ทั้งโรงงาน (มีพิกัด + ทักษะที่จุดต้องการ)
  const [homes, setHomes] = useState({});
  const [regions, setRegions] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    (async () => {
      const [w, hp, rg] = await Promise.all([
        fetchAllPages(() => supabase.from('workstations').select('id, line_name, line_id, station_name, station_requirements(skill_name, min_score)')),
        fetchAllPages(() => supabase.from('employee_home_positions').select('employee_id, station_id'), { orderBy: 'employee_id' }),
        // คีย์ cache เดียวกับ <FactoryMiniMap> ⇒ ยิงครั้งเดียว (ห้ามมีข้อมูลกรอบชุดที่ 2)
        cachedMaster('factory_line_regions', async () => {
          const { data, error } = await supabase.from('factory_line_regions').select('id, line_name, points');
          if (error) throw error;
          return data || [];
        }).catch(e => { setErr(e?.message || 'โหลดกรอบไลน์ไม่สำเร็จ'); return []; }),
      ]);
      if (!alive) return;
      setWs(w.rows || []);
      setHomes(Object.fromEntries((hp.rows || []).map(h => [h.employee_id, h.station_id])));
      setRegions(rg || []);
      const e = [w.error, hp.error].filter(Boolean);
      if (e.length) setErr(e.join(' · '));
    })();
    return () => { alive = false; };
  }, []);

  const empById = useMemo(() => Object.fromEntries((employees || []).map(e => [e.id, e])), [employees]);
  const shiftOfEmp = useShiftOfEmp(maps);
  const shift = getCurrentShift();
  const allStationIds = useMemo(() => new Set((ws || []).map(s => String(s.id))), [ws]);
  // สถานะต่อกรอบ — คิดครั้งเดียวต่อชุดข้อมูล · นอกขอบเขตบัญชี = ไม่คิด (เทาจาง + นับบอกบนจอ)
  // ไลน์ของส่วนงาน/แผนกที่เลือก (ครอบครัวแม่-ลูก) · ส่วนงานยังไม่ผูกไลน์ = ไม่กรอง (ห้ามซ่อนทั้งผังเงียบๆ)
  const secKey = (depts || []).flatMap(d => (d.lines || []).map(l => l.id)).sort().join(',');
  const secNames = useMemo(() => {
    const fam = lineFamilyOf(lines || [], secKey ? secKey.split(',') : []);
    return fam.length ? new Set(fam.map(l => l.name)) : null;
  }, [lines, secKey]);
  const byRegion = useMemo(() => {
    const m = new Map();
    if (!ws) return m;
    const byGroup = new Map();   // 🧺 ตัดสินทั้งกลุ่ม (ไลน์แม่บนสุด) — กรอบลูกในกลุ่มเดียวกันใช้ผลเดียวกัน
    for (const r of regions) {
      if (scopeNames && !scopeNames.has(r.line_name)) { m.set(r.line_name, { outOfScope: true, why: 'scope' }); continue; }
      const group = lineGroupRoot(lines, r.line_name);
      // 🔎 กรองตามส่วนงาน/แผนกที่เลือกบนหัวเพจ (user 23/11 "เลือก PD3 ทำไมไลน์ PD4 ยังขึ้น") — นอกที่เลือก = จาง ไม่มีเลข
      if (secNames && !secNames.has(group) && !secNames.has(r.line_name)) { m.set(r.line_name, { outOfScope: true, why: 'section', group }); continue; }
      if (!byGroup.has(group)) {
        const st = stationsOfLineFamily(lines, group, ws);
        const placed = layoutPeople({ stations: st, homeByEmp: homes, attendance, empById, shiftOfEmp, stationPlans });
        const fit = stationSkillGaps(placed, { skillsByEmp: skills?.byEmp || {},
          reqsByStation: Object.fromEntries(st.map(s => [String(s.id), s.station_requirements || []])) });
        byGroup.set(group, { ...lineStaffStatus({ familyLines: lineFamilyDown(lines, group), stationIds: new Set(st.map(s => String(s.id))),
          allStationIds, attendance, empById, shift, fit }), group });
      }
      m.set(r.line_name, byGroup.get(group));
    }
    return m;
  }, [ws, regions, scopeNames, secNames, lines, homes, attendance, empById, shiftOfEmp, stationPlans, skills, allStationIds, shift]);

  // บนผัง = สีกรอบ + ชื่อไลน์ล้วน (user 20/11 "เอากรอบ text ในผังออก · มีแค่ชื่อไลน์เป็น index")
  //   ตัวเลขอยู่แผงขวาที่เดียว (ป้ายการ์ดบนผังซ้ำกับแผงและทับกันเองตรงไลน์ที่อยู่ชิดกัน) · ชื่อล้วนวางกันทับให้เอง
  const stateOf = useCallback((name) => {
    const s = byRegion.get(name);
    if (!s || s.outOfScope) return null;
    return { color: STAFF_TONE[s.status], blink: false, label: null };
  }, [byRegion]);
  const openLine = useCallback((name) => {
    const l = (lines || []).find(x => x.name === name);
    merge({ lv: 'line', lline: name, ...(l?.section ? { sec: l.section, dept: null } : {}) });
  }, [lines, merge]);

  // 🔢 เลขประจำกลุ่ม (user 20/11 "ทำ index แทน ไม่ใช้ชื่อไลน์ในกรอบ") — 1 เลข/กลุ่ม (กรอบลูกในกลุ่มเลขเดียวกัน)
  //    เรียงตาม "ตำแหน่งบนผัง" บน→ล่าง ซ้าย→ขวา (แถบละ 10% ของความสูง) ⇒ เลขนิ่ง ไม่สลับตามสถานะ = คนจำได้
  const groupNo = useMemo(() => {
    const at = new Map();
    for (const r of regions) {
      const s = byRegion.get(r.line_name);
      // เลขนับทั้งโรงงาน (ไม่นับเฉพาะส่วนงานที่กรอง) ⇒ เปลี่ยนส่วนงานแล้วเลขของไลน์เดิมไม่เปลี่ยน
      if (!s || (s.outOfScope && s.why !== 'section') || (r.points || []).length < 3) continue;
      const [x, y] = labelAnchor(r.points);
      const k = [Math.floor(y / 10), x];
      const cur = at.get(s.group);
      if (!cur || k[0] < cur[0] || (k[0] === cur[0] && k[1] < cur[1])) at.set(s.group, k);
    }
    const order = [...at.entries()].sort((a, b) => a[1][0] - b[1][0] || a[1][1] - b[1][1]);
    return new Map(order.map(([g], i) => [g, i + 1]));
  }, [regions, byRegion]);
  const badgeOf = useCallback((name) => {
    const s = byRegion.get(name);
    const n = s && !s.outOfScope ? groupNo.get(s.group) : null;
    // วงแหวน = มา ÷ std ของกะนี้ (ตัดสินไม่ได้ = null → วงประ)
    const pct = s && s.status !== 'none' && s.std ? s.onFloor / s.std : null;
    return n ? { text: String(n), pct, title: `${s.group !== name ? `${name} (${s.group})` : name}${s.std ? ` · ${trI18n("มา")} ${s.onFloor}/${s.std}` : ''}` } : null;
  }, [byRegion, groupNo]);

  // 🔗 ชี้ร่วม (linked hover): ชี้แถวแผงขวา ⇄ กรอบ/เลขบนผัง ของกลุ่มเดียวกันสว่าง ที่เหลือจาง
  const [hoverGroup, setHoverGroup] = useState(null);
  const onMapHover = useCallback((name) => setHoverGroup(name ? byRegion.get(name)?.group || null : null), [byRegion]);
  const focusNames = useMemo(() => (hoverGroup
    ? new Set([...byRegion.entries()].filter(([, s]) => s.group === hoverGroup).map(([n]) => n)) : null), [hoverGroup, byRegion]);

  // แผงขวา = 1 แถวต่อกลุ่ม (กรอบลูกหลายกรอบในกลุ่มเดียว = ผลเดียวกัน ห้ามซ้ำแถว) · กด = เปิดผังกรอบแรกของกลุ่ม
  const rows = useMemo(() => {
    const g = new Map();
    for (const [name, s] of byRegion) {
      if (s.outOfScope) continue;
      if (!g.has(s.group)) g.set(s.group, { s, names: [] });
      g.get(s.group).names.push(name);
    }
    return [...g.entries()].map(([group, v]) => [group, v.s, v.names.sort(naturalCompare)])
      .sort((a, b) => STAFF_RANK[a[1].status] - STAFF_RANK[b[1].status] || naturalCompare(a[0], b[0]));
  }, [byRegion]);
  const hidden = [...byRegion.values()].filter(s => s.outOfScope && s.why === 'scope').length;
  const otherSec = [...byRegion.values()].filter(s => s.outOfScope && s.why === 'section').length;
  const count = (k) => rows.filter(([, s]) => s.status === k).length;

  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <FilterBar bare>
        {viewSwitch}
        <span className="spacer" />
        <span style={{ display: 'flex', gap: 12, fontSize: 12, flexWrap: 'wrap' }}>
          {['bad', 'warn', 'good', 'none'].map(k => (
            <span key={k} style={{ color: STAFF_TONE[k], fontWeight: 700 }}>■ {trI18n(STAFF_TEXT[k])} {ws ? count(k) : '…'}</span>
          ))}
        </span>
      </FilterBar>
      {err && <div style={{ fontSize: 12, color: 'var(--red)' }}>⚠️ {err}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0,1fr)' : 'minmax(0,1fr) 300px', gap: 10, alignItems: 'start' }}>
        <div className="card" style={{ padding: 8 }}>
          <FactoryMiniMap stateOf={stateOf} onPick={openLine} bottomReserve={isMobile ? 12 : 24} badgeOf={badgeOf}
            dimMap focusNames={focusNames} onHover={onMapHover} />
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
            {trI18n('เลขบนผัง = เลขหน้าแถวในแผงขวา (ชี้แถว/เลข = ไฮไลต์คู่กัน) · วงแหวนรอบเลข = มา ÷ std · กดกรอบ/เลข = เข้าผังรายไลน์ · สีกรอบ = คนที่มา')}{shift === 'night' ? trI18n('กะดึก') : trI18n('กะเช้า')}{trI18n(' เทียบกำลังคนตามผัง (std ต่อกะ ตั้งที่ /line-setup) · กรอบ/ชื่อไลน์ตั้งที่ /layout-setup')}
          </div>
        </div>
        <div className="card" style={{ padding: 10, display: 'grid', gap: 6, alignContent: 'start' }}>
          <div style={{ fontWeight: 800 }}>{trI18n('ไลน์บนผัง')} <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}>{trI18n('(แย่สุดอยู่บน)')}</span></div>
          {!ws && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('กำลังโหลด…')}</div>}
          {ws && !regions.length && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{trI18n('ยังไม่มีกรอบไลน์บนผังรวม — ตีกรอบที่ /layout-setup')}</div>}
          {rows.map(([name, s, names]) => (
            <button key={name} type="button" onClick={() => openLine(names.includes(name) ? name : names[0])}
              onMouseEnter={() => setHoverGroup(name)} onMouseLeave={() => setHoverGroup(null)} onFocus={() => setHoverGroup(name)} onBlur={() => setHoverGroup(null)}
              style={{ display: 'grid', gap: 2, textAlign: 'left', padding: '6px 8px', borderRadius: 'var(--r-md)', cursor: 'pointer', transition: 'background .15s',
                border: `1px solid ${hoverGroup === name ? STAFF_TONE[s.status] : 'var(--border)'}`, borderLeft: `4px solid ${STAFF_TONE[s.status]}`,
                background: hoverGroup === name ? 'var(--bg3)' : 'var(--bg2)', color: 'var(--text)' }}>
              <span style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
                {groupNo.get(name) && <span style={{ minWidth: 24, height: 24, padding: '0 5px', borderRadius: 12, background: STAFF_TONE[s.status], color: '#fff',
                  fontSize: 12, fontWeight: 800, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{groupNo.get(name)}</span>}
                <span>{name}</span>
              </span>
              <span style={{ fontSize: 12, color: s.status === 'none' ? 'var(--muted)' : STAFF_TONE[s.status], fontVariantNumeric: 'tabular-nums' }}>{trI18n(lineStaffLabel(s))}</span>
              {(names.length > 1 || names[0] !== name) && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{trI18n('กรอบ:')} {names.join(', ')}</span>}
            </button>
          ))}
          {otherSec > 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}><Icon glyph="🔎" size="1em" /> {trI18n('นอกส่วนงาน/แผนกที่เลือก — จางไว้')} {otherSec} {trI18n('กรอบ (เปลี่ยนส่วนงานที่ช่องด้านบน)')}</div>}
          {hidden > 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}><Icon glyph="🔭" size="1em" /> {trI18n('นอกขอบเขตบัญชี — ไม่แสดงสถานะ')} {hidden} {trI18n('กรอบ')}</div>}
        </div>
      </div>
    </div>
  );
}
