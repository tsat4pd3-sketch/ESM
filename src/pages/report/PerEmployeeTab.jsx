/* 📋 แท็บ `PerEmployeeTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useEffect, useMemo, useRef } from 'react';
import SortTable from '../../components/SortTable';
import { sortLike } from '../../utils/listOrder';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { withDocFoot } from '../../utils/docForms';
import { fmtDate } from '../../utils/dateFormat';
import { can } from '../../utils/permissions';
import { loadCompanyCalendar, DAY_TYPE_META, getDayType } from '../../utils/companyCalendar';
import { lineScope, inSectionScope } from '../../utils/sectionScope';
import { useOrgTeams, useOrgSections } from '../../utils/useOrgSections';
import { loadLinesRes } from '../../utils/useProductionLines';
import SearchSelect from '../../components/SearchSelect';
import FilterBar from '../../components/FilterBar';
import { ALL } from '../../utils/filterLabels';
import { urlParam } from '../../utils/urlInit';
import SectionScopeSelect from '../../components/SectionScopeSelect';
import { tr as trI18n, dateLocale } from '../../utils/i18n';
import { tint } from '../../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { localDateStr as toLocalDateStr } from '../../utils/workDate';
import EmptyState from '../../components/EmptyState';
import { emptyKindOf } from '../../utils/emptyState';
import { CsvBtn, PdfBtn, StatusBadge, downloadCSV, urlTeam } from './shared';

export function PerEmployeeTab() {
  const teams = useOrgTeams(); // 2026-09-07 ทีม A/B/C จาก org_nodes (fallback A/B/C)
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  const canExport = can('report', 'export', role);
  const orgSectionList = useOrgSections();
  const [employees, setEmployees] = useState([]);
  const [selected, setSelected] = useState('');
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState(null);   // 🕳️ อ่านไม่ได้ ≠ เดือนนี้ไม่มีบันทึก (EmptyState · UI §6.55)
  const loadReq = useRef(0);                       // stale guard — สลับคน/เดือนเร็วๆ ผลเก่าห้ามทับ (กฎ DB ข้อ 4)
  const [month, setMonth] = useState(toLocalDateStr(new Date()).slice(0, 7));
  const [stationMap, setStationMap] = useState({});
  const [empSection, setEmpSection] = useState(() => urlParam('sec') ?? '');
  const [empDept,    setEmpDept]    = useState(() => urlParam('dept') ?? '');
  const [empTeam, setEmpTeam] = useState(urlTeam);
  const [calLoaded, setCalLoaded] = useState(false);

  useEffect(() => {
    supabase.from('workstations').select('id, station_name').then(({ data }) => {
      const m = {};
      (data || []).forEach(w => { m[String(w.id)] = w.station_name; });
      setStationMap(m);
    });
    // mandatory scope: leader → ทั้งครอบครัวไลน์ตัวเอง (ตัวเอง + แม่ + ลูก — ห้ามกรอง line_id
    // ตรงตัว ไม่งั้นคนที่ผูกไลน์ลูกหายจากสายตาหัวหน้าที่ผูกไลน์แม่) · sections → เฉพาะใน scope
    (async () => {
      /* 👥 แท็บ "รายบุคคล" = **ประวัติการมาทำงานของคนคนนั้น** ⇒ ห้ามกรอง staff_kind (14/10)
         ใครเช็คชื่อได้ ต้องเปิดดูเดือนของเขาได้ · กรอง = ช่าง/ธุรการที่เช็คชื่อทุกวัน
         **เปิดดูประวัติตัวเองไม่ได้เลย** (วัด 14/10: Office PD4 6 คน เช็คชื่อ 28/28 วัน) */
      let empQ = supabase.from('employees').select('id, name, employee_id_code, section, department, team, staff_kind').eq('is_active', true);
      /* 🔭 ขอบเขตจากของกลาง — ไลน์ที่เห็นได้ ∪ (คนที่ไม่ผูกไลน์ = ตัดด้วยส่วนงาน) */
      const { data: ls } = await loadLinesRes();
      const sc = lineScope({ role, lineId: userLineId, sections: scopeSecs, lines: ls || [], scopeIdx });
      if (!sc.unlimited) {
        const okNames = new Set(sc.names);
        const ids = (ls || []).filter(l => okNames.has(l.name)).map(l => l.id).filter(v => v != null);
        if (ids.length && scopeSecs.length) empQ = empQ.or(`line_id.in.(${ids.join(',')}),section.in.(${scopeSecs.map(x => `"${x}"`).join(',')})`);
        else if (ids.length) empQ = empQ.in('line_id', ids);
        else if (scopeSecs.length) empQ = empQ.in('section', scopeSecs);
      }
      const { data } = await empQ.order('name');
      setEmployees(data || []);
      // ตัวกรองตั้งจากลิงก์ (จอวนหน้า) ⇒ เลือกคนแรกที่เข้าตัวกรอง · ไม่มีตัวกรอง = คนแรกเหมือนเดิม
      const fit = (data || []).find(e => (!empSection || e.section === empSection) && (!empDept || e.department === empDept) && (!empTeam || e.team === empTeam));
      if (data?.length) setSelected((fit || data[0]).id);
    })();
    loadCompanyCalendar().then(() => setCalLoaded(true));
  }, []);

  useEffect(() => { if (selected) load(); }, [selected, month]);

  const load = async () => {
    const rid = ++loadReq.current;
    setLoading(true); setLoadErr(null);
    const from = month + '-01';
    // วันสุดท้ายจริงของเดือน — ห้ามใช้ 'เดือน-31' (ก.พ./เม.ย./มิ.ย./ก.ย./พ.ย. ไม่มีวันที่ 31
    // PostgreSQL cast date ไม่ผ่าน → query ตอบ 400 → หน้าโชว์ "ไม่มีข้อมูล" เงียบๆ ทั้งเดือน)
    const [yy, mm] = month.split('-').map(Number);
    const to = `${month}-${String(new Date(yy, mm, 0).getDate()).padStart(2, '0')}`;
    /* cap-ok: พนักงาน *1 คน* × 1 เดือน = 30 แถว (วัด 11/11/26) — ไม่มีทางถึง 1,000 */
    const { data, error } = await supabase.from('daily_production_logs')
      .select('work_date, is_present, has_helmet, has_boots, has_gloves, assigned_line')
      .eq('employee_id', selected).gte('work_date', from).lte('work_date', to)
      .order('work_date', { ascending: false });
    if (rid !== loadReq.current) return;
    if (error) setLoadErr(error);
    setLogs(error ? [] : (data || []));
    setLoading(false);
  };

  // dropdown ส่วนงาน เหลือเฉพาะใน scope (leader → เฉพาะส่วนงานของพนักงานในไลน์ตัวเองซึ่งถูก scope แล้ว)
  /* ลิสต์ส่วนงาน = ส่วนงานของคนที่โหลดมาจริง (ถูก scope ที่ query แล้ว) ∪ ส่วนงานที่กำกับไว้ */
  const empSections = useMemo(() => {
    const all = orgSectionList.length ? orgSectionList : sortLike(employees.map(e => e.section), orgSectionList);
    const mine = new Set(employees.map(e => e.section).filter(Boolean));
    const keep = all.filter(x => mine.has(x) || (scopeSecs.length && inSectionScope(scopeSecs, x)));
    return (scopeSecs.length || mine.size) ? (keep.length ? keep : all) : all;
  }, [employees, orgSectionList, scopeSecs]);
  const filteredEmployees = useMemo(() => employees.filter(e => {
    if (empSection && e.section    !== empSection) return false;
    if (empDept    && e.department !== empDept)    return false;
    if (empTeam    && e.team       !== empTeam)    return false;
    return true;
  }), [employees, empSection, empDept, empTeam]);

  // Reset selected employee when filter changes and current selection is no longer in the list
  useEffect(() => {
    if (filteredEmployees.length === 0) { setSelected(''); return; }
    if (!filteredEmployees.find(e => e.id === selected)) {
      setSelected(filteredEmployees[0].id);
    }
  }, [filteredEmployees]);

  const handlePrintPerEmp = () => {
    const emp = employees.find(e => e.id === selected);
    const todayStr = new Date().toLocaleDateString(dateLocale(), { dateStyle: 'long' });
    const rowsHtml = logs.map((l, i) => {
      const dt = DAY_TYPE_META[getDayType(l.work_date)];
      return `<tr style="${dt.label !== DAY_TYPE_META.working.label ? `background:${tint(dt.color, 'dim')}` : ''}">
      <td style="border:1px solid #ccc;padding:3px 6px">${fmtDate(l.work_date)}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center;color:${dt.color}">${dt.label}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.is_present ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.has_helmet ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.has_boots ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.has_gloves ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${l.assigned_line ? (stationMap[String(l.assigned_line)] || l.assigned_line) : '—'}</td>
    </tr>`;
    }).join('');
    const html = `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"/><title>รายพนักงาน ${emp?.name || ''}</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
body{font-family:'Sarabun',sans-serif;font-size:11px;color:#000;background:#fff}
table{border-collapse:collapse;width:100%}
@media print{@page{size:A4 portrait;margin:10mm}body{-webkit-print-color-adjust:exact}}</style>
</head><body style="padding:10mm">
<h2 style="margin:0 0 4px;font-size:16px">${trI18n('รายงานรายพนักงาน')}</h2>
<p style="color:#666;margin:0 0 12px;font-size:10px">${emp?.employee_id_code || ''} — ${emp?.name || ''} · เดือน: ${month} · พิมพ์วันที่: ${todayStr}</p>
<table><thead><tr style="background:#f3f4f6">
<th style="border:1px solid #ccc;padding:4px">${trI18n('วันที่')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ประเภทวัน')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('มาทำงาน')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('หมวก')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('รองเท้า')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ถุงมือ')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('จุดงาน')}</th>
</tr></thead><tbody>${rowsHtml}</tbody></table>
<script>window.onload = () => window.print();</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { toast.error(trI18n("เบราว์เซอร์บล็อก popup — อนุญาต popup สำหรับเว็บนี้ก่อนพิมพ์")); return; }
    w.document.write(withDocFoot(html, 'report_employee')); w.document.close();
  };

  return (
    <div>
      <FilterBar style={{ marginBottom: 16 }}>
        <SectionScopeSelect pickDept value={empSection} dept={empDept} only={empSections}
          onChange={(sec, info) => { setEmpSection(sec); setEmpDept(info.unit || ''); }} />
        <select value={empTeam} onChange={e => setEmpTeam(e.target.value)}>
          <option value="">{trI18n(ALL.team)}</option>
          {teams.map(t => <option key={t} value={t}>Team {t}</option>)}{/* 2026-09-07 ทีมจากผังองค์กร (useOrgTeams) */}
        </select>
        <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
        <SearchSelect topSearch value={String(selected ?? '')} placeholder={trI18n('ค้นหาพนักงาน (รหัส/ชื่อ)…')} style={{ flex: '0 1 320px', minWidth: 240 }}
          options={filteredEmployees.map(e => ({ id: String(e.id), label: `${e.employee_id_code} — ${e.name}`, keywords: e.employee_id_code }))}
          onChange={({ id }) => setSelected(filteredEmployees.find(e => String(e.id) === id)?.id ?? id)} />
        <span className="spacer" />
        <span className="filter-count">{trI18n('มา')} {loadErr ? '—' : logs.filter(l => l.is_present).length} {trI18n('วัน')}</span>
        {canExport && (
          <PdfBtn onClick={handlePrintPerEmp} disabled={logs.length === 0} title={trI18n('ไม่มีข้อมูล')} />
        )}
        <CsvBtn onClick={() => {
          const emp = employees.find(e => e.id === selected);
          downloadCSV(
            'csv_employee_month',
            `employee_${emp?.employee_id_code || selected}_${month}.csv`,
            ['วันที่', 'ประเภทวัน', trI18n("มาทำงาน"), 'หมวก', 'รองเท้า', 'ถุงมือ', 'จุดงาน'],
            // assigned_line เก็บ id จุดงาน — ต้อง map เป็นชื่อสถานีเหมือนหน้าจอ/PDF (เดิม CSV ออกเป็น uuid ดิบ)
            logs.map(l => [l.work_date, trI18n(DAY_TYPE_META[getDayType(l.work_date)]?.label) || '', l.is_present ? '✓' : '✗', l.has_helmet ? '✓' : '✗', l.has_boots ? '✓' : '✗', l.has_gloves ? '✓' : '✗', stationMap[String(l.assigned_line)] || l.assigned_line || ''])
          );
        }} />
      </FilterBar>
      {loading ? <EmptyState kind="loading" rows={6} /> : (
        <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto' }}>
          <SortTable style={{ minWidth: 400 }}>
            <thead><tr><th>{trI18n('วันที่')}</th><th>PPE</th><th>{trI18n('จุดงาน')}</th></tr></thead>
            <tbody>
              {logs.length === 0 ? (
                <EmptyState row cols={3} unit="วัน"
                  kind={selected ? emptyKindOf({ error: loadErr, total: 0, shown: 0 }) : 'none'}
                  noneText={selected ? `ไม่มีบันทึกเช็คชื่อของคนนี้ในเดือน ${month}` : 'เลือกพนักงานก่อน'}
                  error={loadErr} onRetry={load} />
              ) : logs.map((l, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: 600 }}>{fmtDate(l.work_date)}</td>
                  <td>
                    <StatusBadge ok={l.has_helmet} label={trI18n('หมวก')} />
                    <StatusBadge ok={l.has_boots} label={trI18n('รองเท้า')} />
                    <StatusBadge ok={l.has_gloves} label={trI18n('ถุงมือ')} />
                  </td>
                  <td style={{ fontSize: 12, color: 'var(--text2)' }}>{l.assigned_line ? (stationMap[String(l.assigned_line)] || l.assigned_line) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        </div>
      )}
    </div>
  );
}
