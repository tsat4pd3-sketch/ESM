/* 📦 LineLayoutView ของหน้า /manpower-board (แยกจาก `src/pages/ManpowerBoard.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useState, useMemo, useEffect } from 'react';
import { supabase } from '../../supabaseClient';
import FilterBar from '../../components/FilterBar';
import BoardPager from '../../components/BoardPager';
import useFitHeight from '../../utils/useFitHeight';
import { clampPage } from '../../utils/boardPager';
import { useSearchParams } from 'react-router-dom';
import { fetchAllPages } from '../../utils/fetchByIds';
import { naturalCompare } from '../../utils/listOrder';
import { getCurrentShift } from '../../utils/workDate';
import { markerScale } from '../../utils/markerScale';
import useImgBox from '../../utils/useImgBox';
import { lineFamilyOf, stationsOfLineFamily, layoutPeople, stationSkillGaps, lineGroupRoot, lineStaffStatus, lineFamilyDown, SHIFT_META, shiftMeta, personFitState, ATTEND_META } from '../../utils/manpowerBoard';
import { skillFit, skillMapOf, pendingMapOf } from '../../utils/skillFit';
import { STATUS_COLOR } from '../../utils/statusTone';
import { lineChainIds } from '../../utils/lineHierarchy';
import useIsMobile from '../../utils/useIsMobile';
import { tr as trI18n } from '../../utils/i18n';
import { STAFF_TEXT, STAFF_TONE, useAutoPage, useShiftOfEmp } from './shared';
import Icon from '../../components/Icon';

const FIT_DOT = { ok: 'var(--green)', gap: 'var(--amber)', noreq: STATUS_COLOR.none };
const MARKER_MAX = 3;   // คนต่อจุดเกินนี้ = ยุบเป็น +N (ดูครบใน modal)

/* ── 📍 ผังรายไลน์ ── */
export function LineLayoutView({ board, depts, lines, attendance, maps, tv, stationPlans, skills, viewSwitch, employees, allWs }) {
  const [params] = useSearchParams();
  const isMobile = useIsMobile();
  const [layouts, setLayouts] = useState([]);
  const [stations, setStations] = useState([]);
  const [homes, setHomes] = useState({});
  const [focus, setFocus] = useState(null);     // station id ที่ชี้จากแผงขวา
  const [openSt, setOpenSt] = useState(null);   // station id ที่เปิด modal
  const [gapOpen, setGapOpen] = useState(false); // ตารางคนทักษะไม่ถึง (กดเปิด)
  const lline = params.get('lline') || '';      // ?lline= ชื่อไลน์ของผังที่จะเปิด (จอวน/กดกรอบภาพรวม/เลือกเอง)
  const [err, setErr] = useState('');

  const family = useMemo(() => lineFamilyOf(lines, depts.flatMap(d => d.lines.map(l => l.id))), [lines, depts]);
  const famKey = family.map(l => l.id).sort().join(',');

  useEffect(() => {
    let alive = true;
    const names = family.map(l => l.name), ids = family.map(l => l.id);
    if (!names.length) { setLayouts([]); return undefined; }
    (async () => {
      const [lay, hp] = await Promise.all([
        supabase.from('line_layouts').select('id, line_name, line_id, image_url'),
        fetchAllPages(() => supabase.from('employee_home_positions').select('employee_id, station_id'), { orderBy: 'employee_id' }),
      ]);
      if (!alive) return;
      const low = new Set(names.map(n => n.trim().toLowerCase()));
      setLayouts((lay.data || []).filter(l => (l.line_id != null && ids.includes(l.line_id)) || low.has(String(l.line_name || '').trim().toLowerCase())));
      setHomes(Object.fromEntries((hp.rows || []).map(h => [h.employee_id, h.station_id])));
      const e = [lay.error?.message, hp.error].filter(Boolean);
      setErr(e.join(' · '));
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [famKey]);

  // 📺 จอ TV: หลายผัง = วนทีละผังเอง (ไม่มีเมาส์ไปเลือก dropdown) · โหมดปกติ = ตาม ?lline= (ไม่ระบุ = ผังแรก)
  const [tvIdx, setTvIdx] = useAutoPage(tv ? layouts.length : 0);
  const llineKey = lline.trim().toLowerCase();
  const layoutByName = (n) => layouts.find(l => String(l.line_name || '').trim().toLowerCase() === String(n || '').trim().toLowerCase()) || null;
  // 🔗 ไลน์ลูกส่วนใหญ่ไม่มีรูปผังของตัวเอง (จุดงานอยู่บนผังไลน์แม่) ⇒ ไล่ขึ้นสายแม่จนเจอผัง แล้ว**เขียนบอก**ว่าเป็นผังของใคร
  //    (user 23/11 "ไลน์ลูกไม่ขึ้นให้คลิก" — เดิมกดกรอบ HDF1 บนภาพรวมแล้วได้ "ไม่มีรูปผัง")
  const viaParent = useMemo(() => {
    if (tv || !llineKey || layoutByName(lline)) return null;
    const self = lines.find(l => l.name.trim().toLowerCase() === llineKey);
    if (!self) return null;
    const chain = lineChainIds(lines, self.id).slice(0, -1).reverse();   // แม่ใกล้สุดก่อน
    for (const id of chain) { const up = lines.find(l => String(l.id) === String(id)); if (up && layoutByName(up.name)) return up.name; }
    return null;
  }, [tv, llineKey, lline, lines, layouts]); // eslint-disable-line react-hooks/exhaustive-deps
  const layout = tv ? layouts[clampPage(tvIdx, layouts.length)] || null
    : (llineKey ? layoutByName(viaParent || lline) : layouts[0] || null);
  // 🔴 ไลน์ที่ขอมาไม่มีรูปผัง = บอกตรงๆ ห้ามแอบโชว์ผังไลน์อื่นแทน
  const llineMissing = !tv && !!llineKey && layouts.length > 0 && !layout;
  // 🎛️ เลือกผังผ่านช่อง "ส่วนงาน/ไลน์" บนหัวเพจช่องเดียว (user 24/11 — เดิมมีช่องเลือกผังซ้อนอีกช่อง แล้ว 2 ช่องไม่ตามกัน)
  //    🔴 ห้ามเขียน ?lline= ให้เองตอนยังไม่ระบุไลน์ (user 25/11 "ช่องเด้งข้ามไปไลน์ลูก ตอนเลือกไลน์แม่") —
  //       เลือกแผนก = ล้าง lline แล้วตัวตั้งค่าเองเขียนผังแรกกลับ ⇒ ช่องเด้งไป Laser GOR · ไม่ระบุ = ผังแรก + เขียนบอกบนจอแทน
  const autoLayout = !tv && !llineKey && layouts.length > 0 ? layout : null;
  // 🔴 จุดบนผัง = จุดของไลน์เจ้าของผัง "+ ไลน์ลูกทั้งหมด" — ไลน์ลูกไม่มีรูปผังของตัวเอง แต่วางพิกัดบนผังไลน์แม่
  //    (จุดไลน์ลูกผูกด้วย line_name · line_id ว่าง) · เดิมโหลดแค่ชื่อไลน์แม่ ⇒ ผัง LINE APRON ASSY ขึ้นแค่ Supervisor
  //    (user 24/11 "จุดงานก็ไม่ขึ้น") · จับคู่ผ่าน stationsOfLineFamily ตัวเดียวกับสถานะกลุ่ม
  useEffect(() => {
    let alive = true;
    if (!layout) { setStations([]); return undefined; }
    // 🎯 ทักษะที่จุดต้องการ (station_requirements) มากับจุดเลย — ใช้ตอบ "ยืนจุดที่ฝีมือถึงไหม"
    fetchAllPages(() => supabase.from('workstations').select('id, line_name, line_id, station_name, pos_top, pos_left, station_requirements(skill_name, min_score)'))
      .then((r) => { if (!alive) return; setStations(stationsOfLineFamily(lines, layout.line_name, r.rows || [])); if (r.error) setErr(String(r.error)); });
    return () => { alive = false; };
  }, [layout?.id, lines.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const empById = useMemo(() => {
    const m = {};
    for (const d of board.depts) for (const c of d.cols) for (const p of [...c.leaders, ...c.ops]) m[p.id] = p;
    for (const d of board.depts) for (const p of [...d.heads, ...d.techs]) m[p.id] = p;
    return m;
  }, [board]);
  const shiftOfEmp = useShiftOfEmp(maps);
  const placed = useMemo(() => layoutPeople({ stations, homeByEmp: homes, attendance, empById, shiftOfEmp, stationPlans }),
    [stations, homes, attendance, empById, shiftOfEmp, stationPlans]);
  const fitGaps = useMemo(() => stationSkillGaps(placed, {
    skillsByEmp: skills?.byEmp || {},
    reqsByStation: Object.fromEntries(stations.map(st => [String(st.id), st.station_requirements || []])),
  }), [placed, skills, stations]);
  // สถานะไลน์ = คนมากะนี้เทียบ std (ไม่ใช่จุดงาน) — ทะเบียนพนักงานทั้งโรงงาน (คนยืมเข้า/ออกถูกนับตามจุดที่ยืน)
  const allEmpById = useMemo(() => Object.fromEntries((employees || []).map(e => [e.id, e])), [employees]);
  const allStationIds = useMemo(() => new Set((allWs || []).map(s => String(s.id))), [allWs]);
  const curShift = getCurrentShift();
  // 🧺 ตัดสินทั้งกลุ่ม (ไลน์แม่บนสุด) — สูตรเดียวกับภาพรวม ⇒ สีแผงตรงกับสีกรอบบนผังรวมเสมอ
  //    ทักษะต้องคิดจากจุดของทั้งกลุ่ม ⇒ ผังนี้เป็นไลน์ลูก = โหลดจุด (พร้อมทักษะที่ต้องการ) ของทั้งกลุ่มเพิ่ม
  const group = layout ? lineGroupRoot(lines, layout.line_name) : null;
  // 🔴 จุดของ "ทั้งกลุ่ม" ต้องมาจากทะเบียนจุดทั้งโรงงาน — เดิมผังไลน์แม่ใช้แค่จุดบนรูปผังนี้ ⇒ คนที่ยืนจุดของไลน์ลูก
  //    ไม่ถูกนับ (user 23/11: HYDROFORM ผังรายไลน์ขึ้น 7/14 ทั้งที่มาจริง 16 = ภาพรวมโรงงาน) · โหลดครั้งเดียว (~135 แถว)
  const [groupSt, setGroupSt] = useState(null);
  useEffect(() => {
    let alive = true;
    fetchAllPages(() => supabase.from('workstations').select('id, line_name, line_id, station_name, station_requirements(skill_name, min_score)'))
      .then((r) => { if (alive) { setGroupSt(r.rows || []); if (r.error) setErr(String(r.error)); } });
    return () => { alive = false; };
  }, []);
  const sum = useMemo(() => {
    const gst = groupSt && group ? stationsOfLineFamily(lines, group, groupSt) : stations;
    // ทะเบียนพนักงานทั้งโรงงาน (ไม่ใช่ของบอร์ดส่วนงาน) — ให้ได้เลขเดียวกับภาพรวมเป๊ะ
    const gPlaced = layoutPeople({ stations: gst, homeByEmp: homes, attendance, empById: allEmpById, shiftOfEmp, stationPlans });
    const gFit = stationSkillGaps(gPlaced, { skillsByEmp: skills?.byEmp || {},
      reqsByStation: Object.fromEntries(gst.map(x => [String(x.id), x.station_requirements || []])) });
    return { ...lineStaffStatus({ familyLines: group ? lineFamilyDown(lines, group) : [],
      stationIds: new Set(gst.map(x => String(x.id))), allStationIds, attendance, empById: allEmpById, shift: curShift, fit: gFit }), group };
  }, [group, groupSt, lines, stations, homes, attendance, allEmpById, shiftOfEmp, stationPlans, skills, allStationIds, curShift]);
  const emptyStations = placed.filter(x => !x.people.length).length;
  const slotShort = placed.reduce((a, x) => (x.missing ? { day: a.day + x.missing.day, night: a.night + x.missing.night, unknown: a.unknown + x.missing.unknown } : a), { day: 0, night: 0, unknown: 0 });

  if (!layouts.length) return <div className="card" style={{ padding: 24, color: 'var(--muted)' }}>{viewSwitch && <div style={{ marginBottom: 10 }}>{viewSwitch}</div>}{trI18n('ไลน์ของแผนกที่เลือกยังไม่มีรูปผัง (อัพโหลดที่ /line-setup)')}{err ? ` · ${err}` : ''}</div>;
  const unplaced = stations.filter(s => s.pos_top == null || s.pos_left == null).length;
  const legend = (
    <span style={{ display: 'flex', gap: 12, fontSize: 12, flexWrap: 'wrap' }}>
      {Object.entries(SHIFT_META).map(([k, m]) => <span key={k} style={{ color: m.color, fontWeight: 700 }}>● {trI18n(m.label)}</span>)}
      <span style={{ color: 'var(--muted)' }}>{trI18n("จาง = ลา/ขาด · = ย้ายมาวันนี้ · ↗ = วันนี้ไปจุดอื่น · วงประ + สีกะ = ขาดคนประจำกะนั้น")}</span>
      {!tv && <span style={{ color: 'var(--muted)' }}>
        {trI18n("จุดมุมหมุด = ทักษะ")}: <b style={{ color: FIT_DOT.ok }}>●</b> {trI18n("ผ่าน")} · <b style={{ color: FIT_DOT.gap }}>●</b> {trI18n("ไม่ถึง")} · <b style={{ color: FIT_DOT.noreq }}>●</b> {trI18n("จุดยังไม่ตั้งทักษะ · กดหมุด = รายละเอียด")}
      </span>}
    </span>
  );
  const fitLine = (
    <div style={{ fontSize: 12, color: fitGaps.gaps.length ? 'var(--amber)' : 'var(--muted)' }}>
      {trI18n("ฝีมือตรงจุดไหม (คนที่มาวันนี้): ตรวจ")} {fitGaps.checked} {trI18n('คน · ผ่านครบทุกทักษะ')} {fitGaps.ok} {trI18n("คน")}
      {fitGaps.gaps.length > 0 && <b> {trI18n('· ยืนจุดที่ทักษะยังไม่ถึง')} {fitGaps.gaps.length} {trI18n('คน')}</b>}
      {fitGaps.onlyApproval > 0 && <span> {trI18n('(⏳ ในนี้')} {fitGaps.onlyApproval} {trI18n("คนได้ขั้นแล้ว แค่รอหัวหน้าอนุมัติที่")} /operator?tab=levelup)</span>}
      {fitGaps.noReqStations > 0 && <span style={{ color: 'var(--muted)' }}> {trI18n('· ยังไม่ตั้งทักษะที่จุดต้องการ')} {fitGaps.noReqStations} {trI18n('จุด (')}{fitGaps.noReqPeople} {trI18n("คนที่ยืนอยู่ ตรวจไม่ได้ — ตั้งที่")} /line-setup)</span>}
    </div>
  );
  const openX = openSt != null ? placed.find(x => String(x.station.id) === String(openSt)) : null;
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <FilterBar bare>
        {viewSwitch}
        <span className="spacer" />
        {tv && legend}
      </FilterBar>
      {err && <div style={{ fontSize: 12, color: 'var(--red)' }}>⚠️ {err}</div>}
      {autoLayout && <div style={{ fontSize: 12, color: 'var(--blue)' }}><Icon glyph="ℹ️" size="1em" /> {trI18n('แสดงผัง')} <b>{autoLayout.line_name}</b>{layouts.length > 1 ? ` ${trI18n('(ผังแรกจาก')} ${layouts.length} ${trI18n('ผังในขอบเขตนี้ — เลือกไลน์จากช่องด้านบนเพื่อดูผังอื่น)')}` : ''}</div>}
      {viaParent && layout && <div style={{ fontSize: 12, color: 'var(--blue)' }}><Icon glyph="ℹ️" size="1em" /> {trI18n('ไลน์')} <b>{lline}</b> {trI18n('ไม่มีรูปผังของตัวเอง — แสดงผังของไลน์แม่')} <b>{viaParent}</b> {trI18n('(จุดงานของไลน์ลูกอยู่บนผังนี้)')}</div>}
      {llineMissing ? (
        <div className="card" style={{ padding: 24, color: 'var(--amber)' }}>
          ⚠️ {trI18n('ไลน์')} <b>{lline}</b> {trI18n('ยังไม่มีรูปผังในส่วนงานนี้ — อัพโหลดที่ /line-setup หรือเลือกผังอื่นจากช่องด้านบน')}
        </div>
      ) : tv ? (
        <>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>
            {stations.length} {trI18n('จุดงาน · ยังไม่มีคนประจำ')} {emptyStations} {trI18n('จุด')}{unplaced ? ` · ${trI18n("ยังไม่วางพิกัด")} ${unplaced} ${trI18n("จุด")}` : ''}
            {slotShort.day + slotShort.night + slotShort.unknown > 0 && <span style={{ color: 'var(--amber)' }}> {trI18n('· ขาดคนประจำ เช้า')} {slotShort.day} {trI18n('· ดึก')} {slotShort.night} {trI18n('ช่อง')}{slotShort.unknown ? ` · ${trI18n("ยังไม่รู้กะ")} ${slotShort.unknown} ${trI18n("ช่อง (ตั้งตารางกะที่")} /shift-organize)` : ''}</span>} — {trI18n("ตั้งจุดประจำที่")} /management
          </div>
          {fitLine}
          <LayoutMap layout={layout} placed={placed} reserve={48} fit={fitGaps} tv />
          <BoardPager page={clampPage(tvIdx, layouts.length)} count={layouts.length} onPage={setTvIdx} labels={layouts.map(l => l.line_name)} />
        </>
      ) : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0,1fr)' : 'minmax(0,1fr) 300px', gap: 10, alignItems: 'start' }}>
            {/* 🔴 แผงอยู่ "ก่อน" ผังใน DOM (วางขวาด้วย grid) — useFitHeight นับพี่น้องที่ตามหลังเป็น "ของใต้กล่อง"
                แผงสูงกว่าจอ = ผังวัดที่ไม่ได้แล้วล้นจอ · มือถือ = order ดันแผงลงใต้ผัง */}
            <div style={isMobile ? { order: 2 } : { gridColumn: 2, gridRow: 1 }}>
              <LineSidePanel sum={sum} stationsN={stations.length} emptyStations={emptyStations} slotShort={slotShort} placed={placed} fit={fitGaps} unplaced={unplaced} focus={focus}
                onFocus={id => setFocus(f => (String(f) === String(id) ? null : id))} onOpen={setOpenSt} fitLine={fitLine} legend={legend}
                gapOpen={gapOpen} onGapToggle={() => setGapOpen(v => !v)} />
            </div>
            <div style={isMobile ? undefined : { gridColumn: 1, gridRow: 1, minWidth: 0 }}>
              <LayoutMap layout={layout} placed={placed} reserve={12} fit={fitGaps} focus={focus} onOpen={setOpenSt} />
            </div>
          </div>
          {/* ตารางรายคน = รายละเอียด (จำนวนคนเห็นอยู่แล้วในแผง) ⇒ กดเปิด · เปิดแล้วผังจะเตี้ยลงให้ตารางอยู่ในจอ */}
          {gapOpen && fitGaps.gaps.length > 0 && <SkillGapTable gaps={fitGaps.gaps} defs={skills?.defs || {}} />}
        </>
      )}
      {openX && <StationModal x={openX} lineName={layout?.line_name} skills={skills} fit={fitGaps} onClose={() => setOpenSt(null)} />}
    </div>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div style={{ padding: '6px 8px', borderRadius: 'var(--r-md)', background: 'var(--bg2)' }}>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{trI18n(label)}</div>
      <div style={{ fontSize: 18, fontWeight: 800, color: tone || 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
    </div>
  );
}

/* แผงขวาของผังรายไลน์ — ตัวเลขสรุป + จุดที่ต้องดู (กด = ชี้หมุดบนผัง) */
function LineSidePanel({ sum, stationsN, emptyStations, slotShort, placed, fit, unplaced, focus, onFocus, onOpen, fitLine, legend, gapOpen, onGapToggle }) {
  const gapByStation = useMemo(() => {
    const m = {};
    for (const g of fit.gaps) m[String(g.station.id)] = (m[String(g.station.id)] || 0) + 1;
    return m;
  }, [fit]);
  const issues = placed.map(x => {
    const n = x.missing ? x.missing.day + x.missing.night + x.missing.unknown : 0;
    const g = gapByStation[String(x.station.id)] || 0;
    return { x, n, g, rank: n ? 0 : 1 };
  }).filter(i => i.n || i.g).sort((a, b) => a.rank - b.rank || b.n - a.n || naturalCompare(a.x.station.station_name || '', b.x.station.station_name || ''));
  return (
    <div className="card" style={{ padding: 10, display: 'grid', gap: 8, alignContent: 'start' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span style={{ width: 10, height: 10, borderRadius: '50%', background: STAFF_TONE[sum.status] }} />
        <b style={{ color: STAFF_TONE[sum.status] }}>{trI18n(sum.status === 'none' ? sum.reason : STAFF_TEXT[sum.status])}</b>
      </div>
      {sum.group && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ตัดสินทั้งกลุ่ม')} <b style={{ color: 'var(--text)' }}>{sum.group}</b></div>}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
        <Stat label={`${trI18n("มา")}${sum.shift === 'night' ? trI18n('กะดึก') : trI18n('กะเช้า')} / std`} value={sum.std == null ? '—' : `${sum.onFloor}/${sum.std}`} />
        <Stat label={trI18n("ขาด (คน)")} value={sum.short == null ? '—' : sum.short} tone={sum.short >= 3 ? 'var(--red)' : sum.short ? 'var(--amber)' : undefined} />
        <Stat label={trI18n("ทักษะไม่ถึง (กะนี้ ทั้งกลุ่ม)")} value={`${sum.gapPeople} ${trI18n("คน")}`} tone={sum.gapPeople ? 'var(--amber)' : undefined} />
        <Stat label={trI18n("จุดงาน (ยังไม่มีคนประจำ)")} value={`${stationsN} (${emptyStations})`} />
      </div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {trI18n('สีไลน์ = คนที่มากะนี้เทียบกำลังคนตามผัง (std) · จุดงานเยอะกว่าคนได้ปกติ (คนเดียวหมุนหลายจุด) จึงไม่นับจุดว่างเป็นการขาด')}
        {slotShort.unknown > 0 && <div style={{ color: 'var(--amber)' }}>{trI18n('ขาดคนประจำจุด')} {slotShort.unknown} {trI18n('ช่อง ยังไม่รู้กะ (ตั้งตารางกะที่ /shift-organize)')}</div>}
        {unplaced > 0 && <div>{trI18n('ยังไม่วางพิกัด')} {unplaced} {trI18n('จุด')}</div>}
      </div>
      <div style={{ fontWeight: 800, fontSize: 13, marginTop: 2 }}>{trI18n('จุดที่ต้องดู')} {issues.length ? `(${issues.length})` : ''}</div>
      {!issues.length && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ไม่มีจุดที่ขาดคนประจำ/ทักษะไม่ถึง')}</div>}
      <div style={{ display: 'grid', gap: 4, maxHeight: 320, overflowY: 'auto' }}>
        {issues.map(({ x, g }) => {
          const on = String(focus) === String(x.station.id);
          return (
            <div key={x.station.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px', borderRadius: 'var(--r-md)',
              border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, background: on ? 'var(--accent-dim)' : 'var(--bg2)' }}>
              <button type="button" onClick={() => onFocus(x.station.id)} title={trI18n('ชี้ตำแหน่งบนผัง')}
                style={{ flex: 1, minWidth: 0, textAlign: 'left', background: 'none', border: 'none', color: 'var(--text)', cursor: 'pointer', padding: 0 }}>
                <div style={{ fontSize: 13, fontWeight: 700, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{x.station.station_name || '–'}</div>
                <div style={{ fontSize: 12, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {x.missing?.day > 0 && <span style={{ color: shiftMeta('day').color }}>{trI18n('ขาดเช้า')} {x.missing.day}</span>}
                  {x.missing?.night > 0 && <span style={{ color: shiftMeta('night').color }}>{trI18n('ขาดดึก')} {x.missing.night}</span>}
                  {x.missing?.unknown > 0 && <span style={{ color: 'var(--muted)' }}>{trI18n('ขาด')} {x.missing.unknown} {trI18n('(ไม่รู้กะ)')}</span>}
                  {g > 0 && <span style={{ color: 'var(--amber)' }}>{trI18n('ทักษะไม่ถึง')} {g}</span>}
                </div>
              </button>
              <button type="button" className="pg-btn" onClick={() => onOpen(x.station.id)}
                style={{ fontSize: 12, padding: '3px 8px', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)', background: 'var(--card-surf)', color: 'var(--text2)', cursor: 'pointer' }}>
                {trI18n('ดู')}
              </button>
            </div>
          );
        })}
      </div>
      {fitLine}
      {fit.gaps.length > 0 && (
        <button type="button" className="pg-btn" onClick={onGapToggle} aria-expanded={gapOpen}
          style={{ fontSize: 12, fontWeight: 700, padding: '5px 10px', borderRadius: 'var(--r-md)', cursor: 'pointer',
            border: '1px solid var(--amber)', background: 'var(--bg2-surf)', color: 'var(--amber)' }}>
          {gapOpen ? '▲ ' : '▼ '}{trI18n('ตารางคนที่ทักษะยังไม่ถึง')} ({fit.gaps.length})
        </button>
      )}
      <div style={{ borderTop: '1px solid var(--border)', paddingTop: 6 }}>{legend}</div>
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ตั้งจุดประจำที่ /management')}</div>
    </div>
  );
}

/* modal รายละเอียดจุดงาน — อ่านอย่างเดียว · ปิดด้วย ✕ / Esc (ด่าน modal-closes-on-backdrop) */
function StationModal({ x, lineName, skills, fit, onClose }) {
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') onClose?.(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);
  const reqs = x.station.station_requirements || [];
  const defs = skills?.defs || {};
  const groups = ['day', 'night', 'none'].map(sh => ({ sh, people: x.people.filter(p => (p.shift === 'day' || p.shift === 'night' ? p.shift : 'none') === sh) }))
    .filter(g => g.people.length || (g.sh !== 'none' && x.missing?.[g.sh] > 0));
  return (
    <div className="modal-scroll"
      style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16 }}>
      <div role="dialog" aria-modal="true"
        style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', boxShadow: 'var(--shadow-lg)',
          width: 'min(96vw, 760px)', maxHeight: '94vh', overflowY: 'auto', padding: 18 }}>
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10, marginBottom: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('จุดงาน')}{lineName ? ` · ${lineName}` : ''}</div>
            <h3 style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 800 }}>{x.station.station_name || '–'}</h3>
            <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>
              {x.need != null ? `${trI18n('ช่องประจำ')} ${x.need} ${trI18n('คน/กะ')}` : trI18n('ยังไม่ตั้งช่องประจำจุด')}
              {x.missing?.unknown > 0 && <span style={{ color: 'var(--amber)' }}> · {trI18n('ขาด')} {x.missing.unknown} {trI18n('ช่อง (ยังไม่รู้กะ)')}</span>}
            </div>
          </div>
          <button onClick={onClose} aria-label={trI18n('ปิด')}
            style={{ background: 'none', border: 'none', color: 'var(--muted)', fontSize: 20, cursor: 'pointer', lineHeight: 1, padding: 4 }}>✕</button>
        </div>

        <div style={{ fontSize: 12, marginBottom: 10 }}>
          <span style={{ color: 'var(--muted)' }}>{trI18n('ทักษะที่จุดนี้ต้องการ:')} </span>
          {reqs.length ? reqs.map(r => (
            <span key={r.skill_name} style={{ display: 'inline-block', margin: '2px 4px 2px 0', padding: '1px 8px', borderRadius: 'var(--r-pill)', border: '1px solid var(--border2)' }}>
              {trI18n(defs[r.skill_name]?.label) || r.skill_name} ≥ {r.min_score}
            </span>
          )) : <span style={{ color: 'var(--muted)' }}>{trI18n('ยังไม่ตั้ง (ตรวจฝีมือไม่ได้ — ตั้งที่ /line-setup)')}</span>}
        </div>

        {!groups.length && <div style={{ padding: 12, color: 'var(--muted)', fontSize: 13 }}>{trI18n('ยังไม่มีคนประจำจุดนี้ และวันนี้ไม่มีใครมายืน — ตั้งจุดประจำที่ /management')}</div>}
        {groups.map(({ sh, people }) => (
          <div key={sh} style={{ marginBottom: 12 }}>
            <div style={{ fontWeight: 800, fontSize: 13, color: shiftMeta(sh === 'none' ? null : sh).color, marginBottom: 6 }}>
              {trI18n(shiftMeta(sh === 'none' ? null : sh).label)} · {people.length} {trI18n('คน')}
              {sh !== 'none' && x.missing?.[sh] > 0 && <span style={{ color: 'var(--amber)' }}> · {trI18n('ขาด')} {x.missing[sh]} {trI18n('ช่อง')}</span>}
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              {people.map(p => {
                const rows = skills?.byEmp?.[p.emp.id];
                const pf = skillFit(reqs, skillMapOf(rows), pendingMapOf(rows));
                const fs = personFitState(x, p, fit);
                const am = ATTEND_META[p.attend] || ATTEND_META.unchecked;
                return (
                  <div key={p.emp.id} style={{ display: 'flex', gap: 10, alignItems: 'flex-start', padding: 8, borderRadius: 'var(--r-md)', background: 'var(--bg2)' }}>
                    <div style={{ width: 40, height: 40, borderRadius: '50%', overflow: 'hidden', flexShrink: 0, background: 'var(--bg3)', border: `2px ${p.temp ? 'dashed' : 'solid'} ${shiftMeta(p.shift).color}` }}>
                      {p.emp.image_url ? <img src={p.emp.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                        : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, color: shiftMeta(p.shift).color }}>{(p.emp.name || '?').slice(0, 1)}</div>}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline' }}>
                        <b style={{ fontSize: 13 }}>{p.emp.name}</b>
                        {p.emp.employee_id_code && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{p.emp.employee_id_code}</span>}
                        <span style={{ fontSize: 12, fontWeight: 700, color: am.color }}>{trI18n(am.label)}</span>
                        {p.temp && <span style={{ fontSize: 12, color: 'var(--blue)' }}>{trI18n('ย้ายมาวันนี้')}</span>}
                        {p.away && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('↗ วันนี้ไปยืนจุดอื่น')}</span>}
                      </div>
                      {pf ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, marginTop: 4 }}>
                          {pf.details.map(d => (
                            <span key={d.skill_name} style={{ fontSize: 12, padding: '1px 8px', borderRadius: 'var(--r-pill)',
                              border: `1px ${d.assessed ? 'solid' : 'dashed'} ${d.pass ? 'var(--green)' : 'var(--amber)'}`, color: d.pass ? 'var(--green)' : 'var(--text)' }}>
                              {trI18n(defs[d.skill_name]?.label) || d.skill_name}{' '}
                              <b style={{ fontVariantNumeric: 'tabular-nums' }}>{d.assessed ? `${d.actual}/${d.required}` : `${trI18n('ยังไม่ประเมิน')} /${d.required}`}</b>
                              {d.pending != null && <span style={{ marginLeft: 4, color: d.waitApproval ? 'var(--blue)' : 'var(--muted)' }}>⏳ {d.pending}</span>}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {fs == null && pf && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{trI18n('วันนี้ไม่ได้ยืนจุดนี้ — ไม่นับในการตรวจฝีมือ')}</div>}
                    </div>
                    {fs && <span title={trI18n('ทักษะเทียบจุดนี้')} style={{ fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', color: FIT_DOT[fs] }}>
                      {fs === 'ok' ? trI18n('ผ่าน') : fs === 'gap' ? `${pf?.passed ?? 0}/${pf?.total ?? 0}` : trI18n('ตรวจไม่ได้')}
                    </span>}
                  </div>
                );
              })}
              {sh !== 'none' && Array.from({ length: x.missing?.[sh] || 0 }, (_, i) => (
                <div key={`m${i}`} style={{ padding: 8, borderRadius: 'var(--r-md)', border: `1px dashed ${shiftMeta(sh).color}`, fontSize: 12, color: 'var(--muted)' }}>
                  + {trI18n('ช่องว่าง')} {trI18n(shiftMeta(sh).label)}
                </div>
              ))}
            </div>
          </div>
        ))}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginTop: 8 }}>
          <span style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ตั้ง/ยกเลิกจุดประจำที่ /management · ประเมินทักษะที่ /operator')}</span>
          <button type="button" className="pg-btn" onClick={onClose}
            style={{ padding: '7px 14px', borderRadius: 8, fontSize: 13, fontWeight: 700, cursor: 'pointer', border: '1px solid var(--border2)', background: 'var(--bg2-surf)', color: 'var(--text2)' }}>{trI18n('ปิด')}</button>
        </div>
      </div>
    </div>
  );
}

/* 🎯 รายชื่อคนที่ยืนจุดที่ทักษะยังไม่ถึง — ต่ำสุดก่อน · ขาดทักษะไหน (มี/ต้องการ) · ✳ = ย้ายมาวันนี้ */
function SkillGapTable({ gaps, defs }) {
  const th = { textAlign: 'left', fontSize: 12, padding: '8px 10px', color: 'var(--muted)', whiteSpace: 'nowrap' };
  const td = { padding: '7px 10px', fontSize: 13, borderTop: '1px solid var(--border)', verticalAlign: 'top' };
  return (
    <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
      <div style={{ padding: '10px 12px', fontWeight: 800 }}>{trI18n('ยืนจุดที่ทักษะยังไม่ถึง')} <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}>{trI18n('(คนที่มาวันนี้ · เทียบกับทักษะที่จุดงานต้องการ)')}</span></div>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr><th style={th}>{trI18n('พนักงาน')}</th><th style={th}>{trI18n('จุดงาน')}</th><th style={th}>{trI18n('กะ')}</th><th style={{ ...th, textAlign: 'right' }}>{trI18n('ผ่าน')}</th><th style={th}>{trI18n('ทักษะที่ยังไม่ถึง (มี / ต้องการ)')}</th></tr></thead>
        <tbody>
          {gaps.map(g => (
            <tr key={`${g.emp.id}-${g.station.id}`}>
              <td style={{ ...td, fontWeight: 700 }}>{g.emp.name}{g.temp && <span title={trI18n('ย้ายมายืนจุดนี้วันนี้ (จุดประจำอยู่ที่อื่น)')} style={{ marginLeft: 6, color: 'var(--blue)' }}>{trI18n('ย้ายมาวันนี้')}</span>}</td>
              <td style={td}>{g.station.station_name || '–'}</td>
              <td style={{ ...td, whiteSpace: 'nowrap', color: shiftMeta(g.shift).color }}>{trI18n(shiftMeta(g.shift).label)}</td>
              <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{g.fit.passed}/{g.fit.total}</td>
              <td style={td}>
                <span style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {g.missing.map(m => (
                    <span key={m.skill_name} style={{ whiteSpace: 'nowrap', fontSize: 12, padding: '1px 8px', borderRadius: 'var(--r-pill)',
                      border: `1px ${m.assessed ? 'solid' : 'dashed'} var(--border2)`, color: m.assessed ? 'var(--text)' : 'var(--muted)' }}>
                      {trI18n(defs[m.skill_name]?.label) || m.skill_name}{' '}
                      {m.assessed ? <b style={{ fontVariantNumeric: 'tabular-nums' }}>{m.actual}/{m.required}</b> : <span>{trI18n('ยังไม่ประเมิน (ต้องการ')} {m.required})</span>}
                      {m.pending != null && <span title={trI18n('ได้ขั้นนี้แล้วจากการสะสม EXP — รอหัวหน้ากดอนุมัติ')} style={{ marginLeft: 4, color: m.waitApproval ? 'var(--blue)' : 'var(--muted)' }}>{trI18n('⏳ รออนุมัติขั้น')} {m.pending}</span>}
                    </span>
                  ))}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--muted)' }}>
        {trI18n("กรอบทึบ = ประเมินแล้วแต่คะแนนยังไม่ถึง (มี/ต้องการ) · กรอบประ = ยังไม่เคยประเมินทักษะนั้น (นับเป็น 0) · ⏳ = ได้ขั้นแล้วจากการสะสม EXP แต่รอหัวหน้าอนุมัติ (สีฟ้า = อนุมัติแล้วจะผ่านจุดนี้ทันที) · ประเมิน/ปรับคะแนนที่ /operator · ตั้งทักษะที่จุดต้องการที่")} /line-setup
      </div>
    </div>
  );
}

function LayoutMap({ layout, placed, reserve = 12, fit = null, focus = null, onOpen = null, tv = false }) {
  const { imgRef, imgBox, recalc } = useImgBox([layout?.image_url]);
  // ผังต้องจบในจอเดียว (จอ TV ไม่มีเมาส์) — วัดที่เหลือจริง ห้ามเดา vh (UI §6.23 ข้อ 1) · วัดไม่ได้ = สูงตามรูป
  const [fitRef, fitH] = useFitHeight(reserve, 240);
  const pts = placed.filter(x => x.station.pos_top != null && x.station.pos_left != null)
    .map(x => ({ x: parseFloat(x.station.pos_left), y: parseFloat(x.station.pos_top) }));
  const ms = imgBox ? markerScale(imgBox.rw, { points: pts, mapHeight: imgBox.rh }) : null;
  const sz = ms ? Math.round(ms.MK * 0.62) : 28;
  const dot = Math.max(7, Math.round(sz * 0.3));
  return (
    <div ref={fitRef} className="card" style={{ padding: 8, position: 'relative' }}>
      <div style={{ position: 'relative' }}>
        <img ref={imgRef} src={layout.image_url} alt={layout.line_name} onLoad={recalc}
          style={{ width: '100%', maxHeight: fitH ? fitH - 16 : undefined, objectFit: 'contain', display: 'block' }} />
        {imgBox && (
          <div style={{ position: 'absolute', left: imgBox.ox, top: imgBox.oy, width: imgBox.rw, height: imgBox.rh, pointerEvents: 'none' }}>
            {placed.filter(x => x.station.pos_top != null && x.station.pos_left != null).map((x) => {
              const { station, people, missing } = x;
              const on = focus != null && String(focus) === String(station.id);
              // 👥 คนเกิน MARKER_MAX = ยุบเป็น +N (ครบใน modal) · ช่องขาดยังวาดครบ (ความผิดปกติห้ามซ่อน · UI §5.5)
              const shown = people.slice(0, MARKER_MAX), more = people.length - shown.length;
              return (
              <div key={station.id} onClick={onOpen ? () => onOpen(station.id) : undefined}
                style={{ position: 'absolute', top: `${parseFloat(station.pos_top)}%`, left: `${parseFloat(station.pos_left)}%`,
                  transform: `translate(-50%, -50%)${on ? ' scale(1.25)' : ''}`, transition: 'transform .2s', zIndex: on ? 2 : undefined,
                  pointerEvents: 'auto', cursor: onOpen ? 'pointer' : undefined }}>
                <div style={{ position: 'relative', display: 'flex', gap: 2, borderRadius: 'var(--r-pill)',
                  boxShadow: on ? '0 0 0 3px var(--accent), 0 0 14px var(--accent)' : undefined }}>
                  {shown.length ? shown.map((p) => {
                    const { emp, shift, attend, temp, away } = p;
                    const c = shiftMeta(shift).color;
                    const dim = away || attend === 'leave' || attend === 'absent';
                    const fs = !tv && fit ? personFitState(x, p, fit) : null;
                    return (
                      <div key={emp.id} title={`${emp.name} · ${trI18n(shiftMeta(shift).label)} · ${trI18n(ATTEND_META[attend].label)}${temp ? trI18n(' · ย้ายมาวันนี้') : ''}${away ? trI18n(' · วันนี้ไปยืนจุดอื่น') : ''}`}
                        style={{ position: 'relative', width: sz, height: sz }}>
                        <div style={{ width: '100%', height: '100%', borderRadius: '50%', overflow: 'hidden', background: '#1a1a1a',
                          border: `${ms?.ring || 2}px ${temp ? 'dashed' : 'solid'} ${c}`, opacity: dim ? 0.4 : 1, filter: dim ? 'grayscale(1)' : undefined }}>
                          {emp.image_url ? <img src={emp.image_url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                            : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800, color: c }}>{(emp.name || '?').slice(0, 1)}</div>}
                        </div>
                        {(temp || away) && <span style={{ position: 'absolute', top: 0, right: 0, fontSize: 11, lineHeight: 1, background: 'rgba(0,0,0,.75)', color: '#fff', borderRadius: 'var(--r-md)', padding: '0 2px' }}>{temp ? <><Icon glyph="✳" size="1em" /></> : '↗'}</span>}
                        {/* 🎯 จุดทักษะมุมล่างขวา — เฉพาะคนที่ยืนอยู่จริงวันนี้ (คนลา/ไปจุดอื่น ไม่ตัดสิน) */}
                        {fs && <span style={{ position: 'absolute', right: -1, bottom: -1, width: dot, height: dot, borderRadius: '50%', background: FIT_DOT[fs], border: '1.5px solid var(--bg)' }} />}
                      </div>
                    );
                  }) : !missing ? (
                    <div title={`${station.station_name} · ${trI18n("ยังไม่มีคนประจำ")}`} style={{ width: sz, height: sz, borderRadius: '50%', border: '2px dashed var(--muted)', background: 'rgba(0,0,0,.35)', color: '#cbd5e1', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>+</div>
                  ) : null}
                  {more > 0 && (
                    <div title={`${station.station_name} · ${trI18n("อีก")} ${more} ${trI18n("คน (กดดูทั้งหมด")})`} style={{ width: sz, height: sz, borderRadius: '50%', background: 'var(--bg3)', border: '2px solid var(--border2)',
                      color: 'var(--text)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 800 }}>+{more}</div>
                  )}
                  {/* 📍 ช่องที่ขาดต่อกะ (station_slot_plans) — วงประสีของกะ ⇒ เห็นเลยว่าจุดไหนขาดคนกะไหน */}
                  {missing && ['day', 'night', 'unknown'].flatMap(sh => Array.from({ length: missing[sh] || 0 }, (_, i) => (
                    <div key={`${sh}${i}`} title={sh === 'unknown' ? `${station.station_name} · ${trI18n("ขาดคนประจำ (ยังไม่รู้กะ — ตารางกะยังไม่ตั้ง")})` : `${station.station_name} · ${trI18n("ขาดคนประจำ")}${shiftMeta(sh).label}`}
                      style={{ width: sz, height: sz, borderRadius: '50%', border: `2px dashed ${shiftMeta(sh === 'unknown' ? null : sh).color}`, background: 'rgba(0,0,0,.35)',
                        color: shiftMeta(sh === 'unknown' ? null : sh).color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800 }}>{sh === 'unknown' ? '?' : '+'}</div>
                  )))}
                  <div style={{ position: 'absolute', top: '100%', left: '50%', transform: 'translateX(-50%)', marginTop: 2, background: on ? 'var(--accent)' : 'rgba(0,0,0,0.78)', color: '#fff', borderRadius: 'var(--r-xs)',
                    padding: '0 5px', fontSize: ms?.pillFont || 11, fontWeight: 700, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: ms?.pillMaxW || 96 }}>
                    {station.station_name}
                  </div>
                </div>
              </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
