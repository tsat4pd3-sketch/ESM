/* 📋 แท็บ `OtTransportBookingTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useEffect, useMemo, useCallback } from 'react';
import BusyButton from '../../components/BusyButton';
import SortTable from '../../components/SortTable';
import { sortLike } from '../../utils/listOrder';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import ToggleDot from '../../components/ToggleDot';
import { withDocFoot } from '../../utils/docForms';
import { can } from '../../utils/permissions';
import { loadCompanyCalendar, getDayType, isOtHolidayType, DAY_TYPE_META } from '../../utils/companyCalendar';
import { otPeriodMeta, WEEKDAY_OT_TIME } from '../../utils/otPeriods';
import { lineScope, inSectionScope } from '../../utils/sectionScope';
import { useOrgSections } from '../../utils/useOrgSections';
import { loadLinesRes } from '../../utils/useProductionLines';
import FilterBar from '../../components/FilterBar';
import SearchInput from '../../components/SearchInput';
import Segmented from '../../components/Segmented';
import SectionScopeSelect from '../../components/SectionScopeSelect';
import { tr as trI18n, dateLocale } from '../../utils/i18n';
import { askConfirm } from '../../utils/askConfirm';
import { getWorkDate } from '../../utils/workDate';
import { CsvBtn, PdfBtn, SHIFT_SEG_ALL, downloadCSV } from './shared';

export function OtTransportBookingTab({ autoOpenMaster }) {
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  const canManageMaster = can('ot_master', 'manage', role);
  const canExport = can('report', 'export', role);
  const orgSectionList = useOrgSections();

  const todayStr = getWorkDate();

  const [date, setDate] = useState(todayStr);
  const [shiftFilter, setShiftFilter] = useState('all'); // 'all' | 'day' | 'night'
  const [rows, setRows] = useState([]);
  const [lines, setLines] = useState([]);
  const [loading, setLoading] = useState(false);
  const [section, setSection] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [q, setQ] = useState('');   // 🔍 ค้นรหัส/ชื่อ (21/12 · ตารางคน/เช็คชื่อ)
  const [showMaster, setShowMaster] = useState(!!autoOpenMaster && canManageMaster);
  const [calReady, setCalReady] = useState(false);

  useEffect(() => {
    loadLinesRes().then(({ data }) => setLines(data || []));
    loadCompanyCalendar().then(() => setCalReady(true));
  }, []);

  useEffect(() => { load(); }, [date]);

  const load = async () => {
    setLoading(true);
    const { data } = await supabase
      .from('ot_night_bookings')
      .select(`id, employee_id, shift, ot_period, created_at,
        employees(name, employee_id_code, line_id, section, department, bus_routes(code, name)),
        ot_task_types(name)`)
      .eq('work_date', date)
      .order('created_at');
    setRows(data || []);
    setLoading(false);
  };

  const dayType = calReady ? getDayType(date) : 'working';
  const isHoliday = isOtHolidayType(dayType); // shutdown75 (ม.75) ไม่ใช่วันหยุดแบบ OT

  const lineName = (lineId) => lines.find(l => String(l.id) === String(lineId))?.name || '';
  const busRouteLabel = (r) => r.employees?.bus_routes ? `${r.employees.bus_routes.code} ${r.employees.bus_routes.name}` : '—';
  const taskLabel = (r) => r.ot_task_types?.name || '—';
  const shiftLabel = (s) => s === 'day' ? '☀️ เช้า' : s === 'night' ? '🌙 ดึก' : '—';
  /* ช่วงเวลา OT: วันหยุด → ตามรูปแบบที่จองไว้ (8/10 ชม.) · วันทำงานปกติ → ช่วงต่อท้ายกะมาตรฐาน
     จองวันหยุดที่ไม่มี ot_period (จองเก่าก่อนมีฟีเจอร์) → คืน '' ให้แสดง "ไม่ระบุ" เตือนธุรการ */
  const otTimeLabel = (r) => {
    const m = otPeriodMeta(r.ot_period);
    if (m) return `${m.time} · ${m.hours} ${trI18n("ชม.")}`;
    if (isHoliday) return '';
    return WEEKDAY_OT_TIME[r.shift] || '—';
  };

  // mandatory scope ก่อน (leader → ไลน์ตัวเอง, role ที่ถูกจำกัด sections → เฉพาะส่วนงานใน scope) แล้วค่อย filter อิสระทับ
  /* 🔭 ขอบเขตจากของกลาง (QC audit 09/11 · กวาดรอบ 2) — เดิมเทียบ `line_id` ตรงตัว ⇒ หัวหน้าที่
     ผูกกับไลน์แม่มองไม่เห็นคนในไลน์ลูก และไม่รู้จัก `scopeIdx` · คนที่ไม่ผูกไลน์ยังตัดด้วยส่วนงาน */
  const empScope = useMemo(() => {
    const r = lineScope({ role, lineId: userLineId, sections: scopeSecs, lines, scopeIdx });
    if (r.unlimited) return null;
    const names = new Set(r.names);
    return new Set(lines.filter(l => names.has(l.name)).map(l => String(l.id)));
  }, [role, userLineId, scopeSecs, lines, scopeIdx]);
  const filteredRows = rows
    .filter(r => {
      if (!empScope) return true;
      const lid = r.employees?.line_id;
      if (lid != null) return empScope.has(String(lid));
      return scopeSecs.length ? inSectionScope(scopeSecs, r.employees?.section) : false;
    })
    .filter(r => !section    || r.employees?.section    === section)
    .filter(r => !deptFilter || r.employees?.department === deptFilter)
    .filter(r => shiftFilter === 'all' || r.shift === shiftFilter)
    .filter(r => !q.trim() || [r.employees?.employee_id_code, r.employees?.name].some(v => String(v ?? '').toLowerCase().includes(q.trim().toLowerCase())));

  const allSections = orgSectionList.length ? orgSectionList : sortLike(lines.map(l => l.section), orgSectionList);
  /* ส่วนงานที่เลือกได้ = ของไลน์ที่เห็นได้ ∪ ส่วนงานที่ถูกกำกับไว้ (เดิม leader ได้ช่องเดียว) */
  const sections = !empScope ? allSections : (() => {
    const secs = new Set(lines.filter(l => empScope.has(String(l.id))).map(l => l.section).filter(Boolean));
    const keep = allSections.filter(s => secs.has(s) || (scopeSecs.length && inSectionScope(scopeSecs, s)));
    return keep.length ? keep : allSections;
  })();

  const handleExportCsv = () => {
    downloadCSV(
      'csv_ot_bus_booking',
      `${trI18n("จองรถ")}_OT_${date}.csv`,
      ['ลำดับ', 'รหัสพนักงาน', 'ชื่อ-สกุล', 'ไลน์/แผนก', trI18n("กะ"), 'ช่วงเวลา OT', 'สายรถ', 'งานที่ทำ'],
      filteredRows.map((r, i) => [
        i + 1,
        r.employees?.employee_id_code || '',
        r.employees?.name || '',
        lineName(r.employees?.line_id) || r.employees?.section || r.employees?.department || '',
        shiftLabel(r.shift),
        otTimeLabel(r) || 'ไม่ระบุ',
        busRouteLabel(r),
        taskLabel(r),
      ])
    );
  };

  const handlePrint = () => {
    const printedAt = new Date().toLocaleDateString(dateLocale(), { dateStyle: 'long' });
    const rowsHtml = filteredRows.map((r, i) => `<tr>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${i + 1}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${r.employees?.employee_id_code || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${r.employees?.name || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${lineName(r.employees?.line_id) || r.employees?.section || r.employees?.department || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${shiftLabel(r.shift)}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${otTimeLabel(r) || trI18n('ไม่ระบุ')}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${busRouteLabel(r)}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${taskLabel(r)}</td>
    </tr>`).join('');
    const html = `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"/><title>จองรถ OT ${date}</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
body{font-family:'Sarabun',sans-serif;font-size:11px;color:#000;background:#fff}
table{border-collapse:collapse;width:100%}
@media print{@page{size:A4 portrait;margin:10mm}body{-webkit-print-color-adjust:exact}}</style>
</head><body style="padding:10mm">
<h2 style="margin:0 0 4px;font-size:16px">${trI18n('รายชื่อพนักงานจองมาทำ OT (สำหรับจองรถรับส่ง)')}</h2>
<p style="color:#666;margin:0 0 12px;font-size:10px">วันที่ทำ OT: ${date} (${DAY_TYPE_META[dayType].label}) · พิมพ์วันที่: ${printedAt} · รวม ${filteredRows.length} ${trI18n('คน')}</p>
<table><thead><tr style="background:#f3f4f6">
<th style="border:1px solid #ccc;padding:4px">#</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('รหัส')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ชื่อ')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ไลน์/แผนก')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('กะ')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ช่วงเวลา OT')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('สายรถ')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('งานที่ทำ')}</th>
</tr></thead><tbody>${rowsHtml}</tbody></table>
<script>window.onload = () => window.print();</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { toast.error(trI18n("เบราว์เซอร์บล็อก popup — อนุญาต popup สำหรับเว็บนี้ก่อนพิมพ์")); return; }
    w.document.write(withDocFoot(html, 'ot_booking')); w.document.close();
  };

  return (
    <div>
      <FilterBar style={{ marginBottom: 14 }}>
        {/* 09/11: ส่วนงาน + แผนก 2 ช่องแบน → ต้นไม้ผังช่องเดียว (คำสั่ง user "dropdown ไม่เหมือนดึงจากผังองค์กร") · state เดิม */}
        <SectionScopeSelect pickDept value={section} dept={deptFilter} only={sections}
          onChange={(sec, info) => { setSection(sec); setDeptFilter(info.unit || ''); }} />
        <span className="filter-label">{trI18n('วันที่ทำ OT')}</span>
        <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        {calReady && (
          <span style={{
            fontSize: 12, fontWeight: 700, padding: '4px 10px', borderRadius: 'var(--r-pill)', whiteSpace: 'nowrap',
            color: isHoliday ? DAY_TYPE_META[dayType].color : 'var(--text2)',
            background: isHoliday ? 'var(--amber-dim)' : 'var(--bg3)',
            border: `1px solid ${isHoliday ? 'var(--amber-line)' : 'var(--border)'}`,
          }}>
            {isHoliday ? '🔶 ' : ''}{trI18n(DAY_TYPE_META[dayType].label)}
          </span>
        )}
        <Segmented value={shiftFilter} onChange={setShiftFilter} options={SHIFT_SEG_ALL} label={trI18n('กะ')} />
        <SearchInput value={q} onChange={setQ} fields={trI18n('รหัส / ชื่อ')} grow={false} />
        <span className="spacer" />
        <div style={{ display: 'flex', gap: 8 }}>
          {canManageMaster && (
            <button onClick={() => setShowMaster(v => !v)} style={{
              position: 'relative',
              padding: '7px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
              background: showMaster ? 'var(--amber-dim)' : 'var(--amber-dim)', color: 'var(--amber)', border: '1px solid var(--amber-line)',
            }}>{trI18n('จัดการสายรถ/งาน OT')}<ToggleDot on={showMaster} /></button>
          )}
          <CsvBtn onClick={handleExportCsv} />
          {canExport && (
            <PdfBtn onClick={handlePrint} label={trI18n('พิมพ์')} toolLabel={trI18n('พิมพ์')} />
          )}
        </div>
      </FilterBar>

      {showMaster && canManageMaster && <OtMasterDataPanel />}

      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>
        {trI18n("รายชื่อพนักงานที่จองว่าจะมาทำ OT วันที่")} {date} {trI18n('(จากหน้าเช็คชื่อ ทั้งกะเช้า/กะดึก) — ใช้สำหรับธุรการจองรถรับส่ง · รวม')} <strong style={{ color: 'var(--text)' }}>{filteredRows.length}</strong> {trI18n("คน")}
      </div>

      <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto' }}>
        <SortTable>
          <thead>
            <tr>
              <th style={{ minWidth: 40 }}>#</th>
              <th style={{ minWidth: 100 }}>{trI18n('รหัส')}</th>
              <th style={{ minWidth: 180 }}>{trI18n('ชื่อ-สกุล')}</th>
              <th style={{ minWidth: 140 }}>{trI18n('ไลน์/แผนก')}</th>
              <th style={{ minWidth: 70, textAlign: 'center' }}>{trI18n('กะ')}</th>
              <th style={{ minWidth: 130, textAlign: 'center' }}>{trI18n('ช่วงเวลา OT')}</th>
              <th style={{ minWidth: 160 }}>{trI18n('สายรถ')}</th>
              <th style={{ minWidth: 160 }}>{trI18n('งานที่ทำ')}</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.map((r, i) => (
              <tr key={r.id}>
                <td>{i + 1}</td>
                <td>{r.employees?.employee_id_code}</td>
                <td>{r.employees?.name}</td>
                <td>{lineName(r.employees?.line_id) || r.employees?.section || r.employees?.department || '—'}</td>
                <td style={{ textAlign: 'center' }}>{shiftLabel(r.shift)}</td>
                <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                  {otTimeLabel(r) || <span style={{ color: 'var(--amber)', fontWeight: 700 }}>{trI18n('⚠️ ไม่ระบุ')}</span>}
                </td>
                <td>{busRouteLabel(r)}</td>
                <td>{taskLabel(r)}</td>
              </tr>
            ))}
            {!loading && filteredRows.length === 0 && (
              <tr><td colSpan={8} style={{ textAlign: 'center', color: 'var(--muted)', padding: 24, fontSize: 13 }}>{trI18n('ไม่มีพนักงานจอง OT สำหรับวันนี้')}</td></tr>
            )}
          </tbody>
        </SortTable>
      </div>
    </div>
  );
}

function OtMasterDataPanel() {
  const [busRoutes, setBusRoutes] = useState([]);
  const [taskTypes, setTaskTypes] = useState([]);
  const [newRouteCode, setNewRouteCode] = useState('');
  const [newRouteName, setNewRouteName] = useState('');
  const [newTaskName, setNewTaskName] = useState('');
  const [loading, setLoading] = useState(false);

  const load = async () => {
    setLoading(true);
    const [{ data: rd }, { data: td }] = await Promise.all([
      supabase.from('bus_routes').select('id, code, name, is_active, sort_order').order('sort_order'),
      supabase.from('ot_task_types').select('id, name, is_active, sort_order').order('sort_order'),
    ]);
    setBusRoutes(rd || []);
    setTaskTypes(td || []);
    setLoading(false);
  };

  useEffect(() => { load(); }, []);

  const addRoute = async () => {
    if (!newRouteCode.trim() || !newRouteName.trim()) return;
    // sort_order = max+1 (ไม่ใช่ length — ลบตัวกลางแล้ว length ชนกับ order เดิม ลำดับแสดงผลไม่นิ่ง)
    const { error } = await supabase.from('bus_routes').insert([{
      code: newRouteCode.trim(), name: newRouteName.trim(), sort_order: Math.max(0, ...busRoutes.map(r => r.sort_order || 0)) + 1,
    }]);
    if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); return; }
    setNewRouteCode(''); setNewRouteName('');
    load();
  };

  const addTask = async () => {
    if (!newTaskName.trim()) return;
    const { error } = await supabase.from('ot_task_types').insert([{
      name: newTaskName.trim(), sort_order: Math.max(0, ...taskTypes.map(t => t.sort_order || 0)) + 1,
    }]);
    if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); return; }
    setNewTaskName('');
    load();
  };

  // ปิดใช้งาน master = หายจาก dropdown จองรถ OT → ยืนยันก่อน (UI-CONVENTIONS §5.4) · เปิดกลับไม่ต้องถาม
  const toggleRouteActive = async (r) => {
    if (r.is_active && !await askConfirm(`${trI18n("ปิดใช้งานสายรถ")} "${r.name || r.code}" ?\n\n${trI18n("จะไม่ขึ้นให้เลือกตอนจองรถ OT (เปิดกลับได้ภายหลัง")})`)) return;
    const { error } = await supabase.from('bus_routes').update({ is_active: !r.is_active }).eq('id', r.id);
    if (error) toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message);
    load();
  };

  const toggleTaskActive = async (t) => {
    if (t.is_active && !await askConfirm(`${trI18n("ปิดใช้งานงาน")} OT "${t.name || t.code}" ?\n\n${trI18n("จะไม่ขึ้นให้เลือกตอนจองรถ OT (เปิดกลับได้ภายหลัง")})`)) return;
    const { error } = await supabase.from('ot_task_types').update({ is_active: !t.is_active }).eq('id', t.id);
    if (error) toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message);
    load();
  };

  // การจอง/พนักงานเก่าอ้าง master เหล่านี้อยู่ (task_type_id / bus_route_id) — ลบแล้วประวัติจะโชว์ "—"
  // แนะนำ "ปิดใช้" แทน · เช็ค error เสมอ (ถ้ามี FK กันลบไว้ จะได้ไม่ล้มเหลวเงียบๆ)
  const removeRoute = async (r) => {
    if (!await askConfirm(`${trI18n("ลบสายรถ")} "${r.code} ${r.name}"?\n(${trI18n("ประวัติการจอง/พนักงานที่ผูกสายนี้จะแสดงเป็น \"—\" — ถ้าแค่เลิกใช้ แนะนำกด \"ปิดใช้\" แทน")})`)) return;
    const { error } = await supabase.from('bus_routes').delete().eq('id', r.id);
    if (error) { toast.error((trI18n('ลบไม่สำเร็จ') + ': ') + error.message); return; }
    load();
  };

  const removeTask = async (t) => {
    if (!await askConfirm(`${trI18n("ลบงาน")} "${t.name}"?\n(${trI18n("ประวัติการจองที่ผูกงานนี้จะแสดงเป็น \"—\" — ถ้าแค่เลิกใช้ แนะนำกด \"ปิดใช้\" แทน")})`)) return;
    const { error } = await supabase.from('ot_task_types').delete().eq('id', t.id);
    if (error) { toast.error((trI18n('ลบไม่สำเร็จ') + ': ') + error.message); return; }
    load();
  };

  return (
    <div className="card mgrid" style={{ padding: 16, marginBottom: 14, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
      <div>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>{trI18n('สายรถรับส่ง')}</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          <input placeholder={trI18n('รหัส เช่น A17')} value={newRouteCode} onChange={e => setNewRouteCode(e.target.value)} style={{ width: 70, padding: '6px 8px', borderRadius: 'var(--ctl-r)', fontSize: 12 }} />
          <input placeholder={trI18n('ชื่อสาย เช่น มาบยางพร-ปลวกแดง')} value={newRouteName} onChange={e => setNewRouteName(e.target.value)} style={{ flex: 1, padding: '6px 8px', borderRadius: 'var(--ctl-r)', fontSize: 12 }} />
          <BusyButton bare onClick={addRoute} style={{ padding: '6px 12px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none' }}>{trI18n('+ เพิ่ม')}</BusyButton>
        </div>
        <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {busRoutes.map(r => (
            <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '4px 6px', borderRadius: 'var(--r-md)', background: r.is_active ? 'transparent' : 'var(--bg2)', opacity: r.is_active ? 1 : 0.5 }}>
              <span style={{ flex: 1 }}>{r.code} {r.name}</span>
              <button onClick={() => toggleRouteActive(r)} style={{ fontSize: 11, padding: '2px 6px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'transparent', border: '1px solid var(--border)' }}>{r.is_active ? trI18n('ปิดใช้') : trI18n('เปิดใช้')}</button>
              <button onClick={() => removeRoute(r)} style={{ fontSize: 11, padding: '2px 6px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'transparent', border: '1px solid var(--red-line)', color: 'var(--red)' }}>{trI18n('ลบ')}</button>
            </div>
          ))}
          {!loading && busRoutes.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ยังไม่มีสายรถ')}</div>}
        </div>
      </div>

      <div>
        <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>{trI18n('งานที่ทำ OT')}</div>
        <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
          <input placeholder={trI18n('ชื่องาน เช่น ผลิตตามแผน')} value={newTaskName} onChange={e => setNewTaskName(e.target.value)} style={{ flex: 1, padding: '6px 8px', borderRadius: 'var(--ctl-r)', fontSize: 12 }} />
          <BusyButton bare onClick={addTask} style={{ padding: '6px 12px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none' }}>{trI18n('+ เพิ่ม')}</BusyButton>
        </div>
        <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          {taskTypes.map(t => (
            <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '4px 6px', borderRadius: 'var(--r-md)', background: t.is_active ? 'transparent' : 'var(--bg2)', opacity: t.is_active ? 1 : 0.5 }}>
              <span style={{ flex: 1 }}>{t.name}</span>
              <button onClick={() => toggleTaskActive(t)} style={{ fontSize: 11, padding: '2px 6px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'transparent', border: '1px solid var(--border)' }}>{t.is_active ? trI18n('ปิดใช้') : trI18n('เปิดใช้')}</button>
              <button onClick={() => removeTask(t)} style={{ fontSize: 11, padding: '2px 6px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'transparent', border: '1px solid var(--red-line)', color: 'var(--red)' }}>{trI18n('ลบ')}</button>
            </div>
          ))}
          {!loading && taskTypes.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ยังไม่มีงาน')}</div>}
        </div>
      </div>

      {/* master ของหน้าเช็คชื่อ/จัดกำลังคนอีก 2 ลิสต์ (เลิก hardcode ในโค้ด — QC audit 2026-08-19)
          สิทธิ์เดียวกับแผงนี้ (ot_master:manage) — กลุ่มเดียวกัน ไม่เพิ่ม permission key ใหม่ */}
      <SimpleNameMaster table="special_task_types" title={trI18n('งานนอกไลน์ (หน้า จัดการไลน์ผลิต)')}
        placeholder={trI18n('เช่น 5ส, คัดงาน')} offNote={trI18n("จะไม่ขึ้นให้เลือกตอนมอบหมายงานนอกไลน์")} />
      <SimpleNameMaster table="leave_types" title={trI18n('ประเภทลา (หน้า เช็คชื่อ)')}
        placeholder={trI18n('เช่น ลากิจ, ลาป่วย')} offNote={trI18n("จะไม่ขึ้นให้เลือกตอนบันทึกการลา")} />
    </div>
  );
}

/* ลิสต์ master แบบชื่ออย่างเดียว (name/is_active/sort_order) — โครงเดียวกับงาน OT ข้างบน
   best-effort: ตารางยังไม่ apply migration → บอกบนจอ ไม่พังทั้งแผง */
function SimpleNameMaster({ table, title, placeholder, offNote }) {
  const [rows, setRows] = useState([]);
  const [newName, setNewName] = useState('');
  const [missing, setMissing] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await supabase.from(table).select('id, name, is_active, sort_order').order('sort_order');
    if (error) { setMissing(true); setRows([]); return; }
    setMissing(false); setRows(data || []);
  }, [table]);
  useEffect(() => { load(); }, [load]);
  const add = async () => {
    if (!newName.trim()) return;
    const { error } = await supabase.from(table).insert([{ name: newName.trim(), sort_order: Math.max(0, ...rows.map(r => r.sort_order || 0)) + 1 }]);
    if (error) { toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message); return; }
    setNewName(''); load();
  };
  const toggle = async (r) => {
    if (r.is_active && !await askConfirm(`${trI18n("ปิดใช้งาน")} "${r.name}" ?\n\n${offNote} (${trI18n("เปิดกลับได้ภายหลัง")})`)) return;
    const { error } = await supabase.from(table).update({ is_active: !r.is_active }).eq('id', r.id);
    if (error) toast.error((trI18n('เกิดข้อผิดพลาด') + ': ') + error.message);
    load();
  };
  const remove = async (r) => {
    if (!await askConfirm(`${trI18n("ลบ")} "${r.name}"?\n(${trI18n("ข้อมูลเก่าที่บันทึกด้วยชื่อนี้ยังอ่านออก — ถ้าแค่เลิกใช้ แนะนำกด \"ปิดใช้\" แทน")})`)) return;
    const { error } = await supabase.from(table).delete().eq('id', r.id);
    if (error) { toast.error((trI18n('ลบไม่สำเร็จ') + ': ') + error.message); return; }
    load();
  };
  return (
    <div>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8 }}>{title}</div>
      {missing ? (
        <div style={{ fontSize: 12, color: 'var(--amber)' }}>{trI18n('⚠ ยังไม่ได้ apply migration 20260819_special_task_leave_masters_main (แจ้ง admin) — ระหว่างนี้หน้าที่ใช้จะใช้ค่ามาตรฐานเดิม')}</div>
      ) : (
        <>
          <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
            <input placeholder={placeholder} value={newName} onChange={e => setNewName(e.target.value)} style={{ flex: 1, padding: '6px 8px', borderRadius: 'var(--ctl-r)', fontSize: 12 }} />
            <BusyButton bare onClick={add} style={{ padding: '6px 12px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none' }}>{trI18n('+ เพิ่ม')}</BusyButton>
          </div>
          <div style={{ maxHeight: 240, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {rows.map(r => (
              <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, padding: '4px 6px', borderRadius: 'var(--r-md)', background: r.is_active ? 'transparent' : 'var(--bg2)', opacity: r.is_active ? 1 : 0.5 }}>
                <span style={{ flex: 1 }}>{r.name}</span>
                <button onClick={() => toggle(r)} style={{ fontSize: 11, padding: '2px 6px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'transparent', border: '1px solid var(--border)' }}>{r.is_active ? trI18n('ปิดใช้') : trI18n('เปิดใช้')}</button>
                <button onClick={() => remove(r)} style={{ fontSize: 11, padding: '2px 6px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'transparent', border: '1px solid var(--red-line)', color: 'var(--red)' }}>{trI18n('ลบ')}</button>
              </div>
            ))}
            {rows.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{trI18n('ยังไม่มีรายการ')}</div>}
          </div>
        </>
      )}
    </div>
  );
}
