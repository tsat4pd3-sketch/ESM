/* 📋 แท็บ `DailyTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useEffect, useMemo, useRef } from 'react';
import SortTable from '../../components/SortTable';
import { logSectionOf, logTeamOf, logLineIdOf } from '../../utils/checkinUnit';   // 📸 สังกัด ณ วันนั้นชนะทะเบียนวันนี้ (`select('*')` ได้คอลัมน์ตรึงมาแล้ว)
import { sortLike } from '../../utils/listOrder';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { withDocFoot } from '../../utils/docForms';
import { can } from '../../utils/permissions';
import { loadCompanyCalendar, DAY_TYPE_META, getDayType } from '../../utils/companyCalendar';
import LineScopeSelect from '../../components/LineScopeSelect';
import { useOrgTeams, useOrgSections, useOrgDepts } from '../../utils/useOrgSections';
import { loadLinesRes } from '../../utils/useProductionLines';
import FilterBar from '../../components/FilterBar';
import SearchInput from '../../components/SearchInput';
import Segmented from '../../components/Segmented';
import { ALL } from '../../utils/filterLabels';
import { urlPick } from '../../utils/urlInit';
import { dateLocale, tr as trI18n } from '../../utils/i18n';
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)
import { getWorkDate } from '../../utils/workDate';
import EmptyState from '../../components/EmptyState';
import { emptyKindOf } from '../../utils/emptyState';
import { blameEmpty } from '../../utils/emptyFilterBlame';
import { CsvBtn, PdfBtn, SHIFT_SEG_ALL, StatusBadge, Thumb, downloadCSV, fetchAllRowsRes, lineNameOf, scopeSeedOf, seedLineId, urlTeam, useScopeOf } from './shared';

export function DailyTab() {
  const teams = useOrgTeams(); // 2026-09-07 ทีม A/B/C จาก org_nodes (fallback A/B/C)
  const { role, lineId: userLineId, sections: scopeSecs = [] } = useContext(UserContext);
  const canExport = can('report', 'export', role);
  const now = new Date();
  const isDay = (now.getHours() * 60 + now.getMinutes()) >= 480 && (now.getHours() * 60 + now.getMinutes()) < 1200;
  const orgSectionList = useOrgSections();
  const deptsOf        = useOrgDepts();
  const pageScope = usePageScope();   // 🔗 เลือกแล้วเขียนลง URL ⇒ แท็บอื่น/กลับมาแท็บเดิม seed ต่อได้
  // (`scope` ด้านล่าง = ขอบเขต "สิทธิ์ของบัญชี" คนละเรื่องกัน — ห้ามปน)
  const [scopeSeed] = useState(() => scopeSeedOf(pageScope));
  const [date, setDate]   = useState(getWorkDate());
  const [shift, setShift] = useState(() => urlPick('shift', ['all', 'day', 'night'], isDay ? 'day' : 'night'));
  const [logs, setLogs]   = useState([]);
  const [loading, setLoading] = useState(false);
  const [stationMap, setStationMap] = useState({});
  const [lines, setLines] = useState([]);
  const scope = useScopeOf(lines);            // 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวทั้งไฟล์
  const [dailySection, setDailySection] = useState(scopeSeed?.section ?? '');
  const [dailyLine, setDailyLine] = useState('');
  const [dailyTeam, setDailyTeam] = useState(urlTeam);
  const [dailyDept, setDailyDept] = useState(scopeSeed?.dept ?? '');
  const [q, setQ] = useState('');   // 🔍 ค้นรหัส/ชื่อ (21/12 · ตารางคน/เช็คชื่อ)
  const [calLoaded, setCalLoaded] = useState(false);

  useEffect(() => {
    supabase.from('workstations').select('id, station_name').then(({ data }) => {
      const m = {};
      (data || []).forEach(w => { m[String(w.id)] = w.station_name; });
      setStationMap(m);
    });
    loadLinesRes().then(({ data }) => {
      setLines(data || []); // 2026-09-07 ครบคอลัมน์ให้ <LineSelect>
      const sid = seedLineId(scopeSeed, data); if (sid) setDailyLine(sid);   // ?scope=line: (ไลน์เก็บเป็น id)
    });
    loadCompanyCalendar().then(() => setCalLoaded(true));
  }, []);

  useEffect(() => { load(); }, [date]);   // กะ = ตัวกรองบนจอ (ไม่ต้องคิวรีใหม่) — อยู่ในลิสต์ตัวกรองด้านล่าง

  const dayTypeLabel = calLoaded ? DAY_TYPE_META[getDayType(date)].label : '';

  const loadReq = useRef(0);   // stale guard — เปลี่ยนวันเร็วๆ ผลเก่าห้ามทับ (กฎเขียน DB ข้อ 4)
  const [loadErr, setLoadErr] = useState(null);   // 🕳️ อ่านไม่ได้ ≠ ไม่มีคนเช็คชื่อ (EmptyState · UI §6.55)
  const load = async () => {
    const rid = ++loadReq.current;
    setLoading(true); setLoadErr(null);
    /* 09/12 — แบ่งหน้า (เดิมคิวรีเดียว = เพดาน 1,000 แถวตัดเงียบ) · order unique (updated_at + id) ให้หน้าไม่สลับ */
    const { rows: data, error } = await fetchAllRowsRes(() => supabase
      .from('daily_production_logs')
      .select('*, employees(name, employee_id_code, image_url, department, team, section, line_id)')
      .eq('work_date', date).eq('is_present', true).order('updated_at').order('id'), 1000, 10000000);
    if (rid !== loadReq.current) return;
    if (error) { setLogs([]); setLoadErr(error); setLoading(false); return; }   // 🔴 ห้ามโชว์ครึ่งๆ เป็นยอดจริง
    setLogs((data || []).map(l => ({ ...l, _team: logTeamOf(l), _section: logSectionOf(l), _lineId: logLineIdOf(l) })));
    setLoading(false);
  };

  // dropdown ไลน์/ส่วนงาน เหลือเฉพาะใน scope เท่านั้น
  const linesInScope = scope.linesIn;
  const dailySections = useMemo(() => {
    const all = orgSectionList.length ? orgSectionList : sortLike(lines.map(l => l.section), orgSectionList);
    return scope.sectionsIn(all);
  }, [lines, orgSectionList, scope]);

  /* 📸 09/12 — ส่วนงาน/ไลน์/ทีม = สังกัด ณ วันนั้น (checkinUnit) ตรงกับแท็บสรุปช่วงเวลา · แผนก (`department`)
     ไม่มีค่าตรึงบนแถว ⇒ ยังอ่านทะเบียนวันนี้
     mandatory scope: leader → ไลน์ตัวเอง, role ที่ถูกจำกัด sections → เฉพาะส่วนงานใน scope — ย้ายมาคิดที่นี่
     (เดิมคิดตอนโหลด ⇒ ทะเบียนไลน์โหลดเสร็จทีหลังก็ไม่คิดใหม่) */
  /* 🕳️ 14/12 ลิสต์ตัวกรองชุดเดียว — ใช้ทั้งกรองจริงและอธิบายจอว่าง (`blameEmpty` · UI §6.55) ห้ามมีเกณฑ์ชุดที่ 2
     ขอบเขตสิทธิ์ = `removable:false` (บอกได้ว่าตัดไปกี่คน แต่ไม่มีปุ่มปลด) */
  const dailyFilters = useMemo(() => {
    const lineObj = dailyLine ? lines.find(ln => String(ln.id) === String(dailyLine)) : null;
    const shiftLabel = shift === 'day' ? 'เช้า' : shift === 'night' ? 'ดึก' : '';
    return [
      { key: 'scope', label: 'ขอบเขตสิทธิ์ของคุณ', removable: false, test: l => scope.empOk({ line_id: l._lineId, section: l._section }) },   // 🔭 ของกลาง
      { key: 'section', label: 'ส่วนงาน', value: dailySection, on: !!dailySection, test: l => l._section === dailySection },
      { key: 'dept', label: 'แผนก', value: dailyDept, on: !!dailyDept, test: l => l.employees?.department === dailyDept },
      { key: 'line', label: 'ไลน์', value: lineObj?.name || '', on: !!lineObj, test: l => String(l._lineId) === String(lineObj?.id) },
      { key: 'team', label: 'ทีม', value: dailyTeam, on: !!dailyTeam, test: l => l._team === dailyTeam },
      // กะ: ใช้คอลัมน์ shift ถ้ามี · แถว legacy ไม่มี shift: Team C = กะเช้าตลอด (ห้ามโผล่กะดึก) · A/B ไม่รู้รอบหมุนจริง
      // จึงแสดงทั้งสองกะ (คนไม่มี team เช่นกัน) — ดีกว่าเดาผิดครึ่งสัปดาห์
      { key: 'shift', label: 'กะ', value: trI18n(shiftLabel), on: shift !== 'all', test: l => {
        if (l.shift) return l.shift === shift;
        return shift === 'night' ? l._team !== 'C' : true;
      } },
      { key: 'q', label: 'คำค้น', value: q.trim(), on: !!q.trim(), test: l => [l.employees?.employee_id_code, l.employees?.name].some(v => String(v ?? '').toLowerCase().includes(q.trim().toLowerCase())) },
    ];
  }, [scope, dailySection, dailyDept, dailyLine, dailyTeam, shift, lines, q]);

  const filteredLogs = useMemo(() => {
    const on = dailyFilters.filter(f => f.on !== false);
    return logs.filter(l => on.every(f => f.test(l)));
  }, [logs, dailyFilters]);

  const emptyKind = emptyKindOf({ loading, error: loadErr, total: logs.length, shown: filteredLogs.length });
  const emptyWhy = useMemo(() => (emptyKind === 'filtered' ? blameEmpty(logs, dailyFilters) : null), [emptyKind, logs, dailyFilters]);
  const clearDailyFilter = (key) => {
    if (key === 'section' || key === 'dept' || key === 'line') { setDailySection(''); setDailyDept(''); setDailyLine(''); pageScope.clear(); }
    else if (key === 'team') setDailyTeam('');
    else if (key === 'shift') setShift('all');
    else if (key === 'q') setQ('');
  };

  const handlePrintDaily = () => {
    const todayStr = new Date().toLocaleDateString(dateLocale(), { dateStyle: 'long' });
    const rowsHtml = filteredLogs.map((l, i) => `<tr>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${i+1}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${l.employees?.employee_id_code || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${l.employees?.name || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${l.employees?.department || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l._team || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.is_present ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.has_helmet ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.has_boots ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.has_gloves ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.has_ot ? '✓' : ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${l.assigned_line ? (stationMap[String(l.assigned_line)] || l.assigned_line) : '—'}</td>
    </tr>`).join('');
    const html = `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"/><title>รายวัน ${date}</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
body{font-family:'Sarabun',sans-serif;font-size:11px;color:#000;background:#fff}
table{border-collapse:collapse;width:100%}
@media print{@page{size:A4 landscape;margin:10mm}body{-webkit-print-color-adjust:exact}}</style>
</head><body style="padding:10mm">
<h2 style="margin:0 0 4px;font-size:16px">${trI18n('รายงานเช็คชื่อประจำวัน')}</h2>
<p style="color:#666;margin:0 0 12px;font-size:10px">วันที่: ${date} (${dayTypeLabel}) · กะ: ${shift === 'day' ? trI18n('เช้า') : shift === 'night' ? trI18n('ดึก') : trI18n('ทั้งหมด')} · พิมพ์วันที่: ${todayStr} · รวม ${filteredLogs.length} ${trI18n('คน')}</p>
<table><thead><tr style="background:#f3f4f6">
<th style="border:1px solid #ccc;padding:4px">#</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('รหัส')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ชื่อ')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('แผนก')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ทีม')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('มาทำงาน')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('หมวก')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('รองเท้า')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ถุงมือ')}</th>
<th style="border:1px solid #ccc;padding:4px">OT</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('จุดงาน')}</th>
</tr></thead><tbody>${rowsHtml}</tbody></table>
<script>window.onload = () => window.print();</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { toast.error(trI18n("เบราว์เซอร์บล็อก popup — อนุญาต popup สำหรับเว็บนี้ก่อนพิมพ์")); return; }
    w.document.write(withDocFoot(html, 'report_daily')); w.document.close();
  };

  return (
    <div>
      <FilterBar style={{ marginBottom: 16 }}>
        {/* ขอบเขต = ช่องเดียว ส่วนงาน → กลุ่มไลน์ → ไลน์ (<LineScopeSelect> · 2026-10-02) — เลือกไลน์ = กรองตามไลน์อย่างเดียวเหมือนเดิม (ส่วนงานว่าง) */}
        {/* + แผนก (org department) อยู่ในต้นไม้เดียวกัน (02/10 · user: "ให้เลือกระดับแผนกได้") — เดิมเป็นช่องแยกถัดไป */}
        <LineScopeSelect lines={linesInScope} sections={dailySections} section={dailySection} line={dailyLine} unit={dailyDept} pickDept valueKey="id"
          onChange={(sec, ln, info) => { const { unit } = info; setDailySection(ln || unit ? '' : sec); setDailyLine(ln); setDailyDept(unit || '');
            pageScope.set(sec, lineNameOf(linesInScope, ln), info); }} />
        <select value={dailyTeam} onChange={e => setDailyTeam(e.target.value)}>
          <option value="">{trI18n(ALL.team)}</option>
          {teams.map(t => <option key={t} value={t}>Team {t}</option>)}{/* 2026-09-07 ทีมจากผังองค์กร (useOrgTeams) */}
        </select>
        <input type="date" value={date} onChange={e => setDate(e.target.value)} />
        {calLoaded && (
          <span style={{ fontSize: 12, fontWeight: 700, color: DAY_TYPE_META[getDayType(date)].color }}>{trI18n(DAY_TYPE_META[getDayType(date)].label)}</span>
        )}
        <Segmented value={shift} onChange={setShift} options={SHIFT_SEG_ALL} label={trI18n('กะ')} />
        <SearchInput value={q} onChange={setQ} fields={trI18n('รหัส / ชื่อ')} grow={false} />
        <span className="spacer" />
        <span className="filter-count">{trI18n('รวม')} {loadErr ? '—' : filteredLogs.length} {trI18n('คน')}</span>
        {canExport && (
          <PdfBtn onClick={handlePrintDaily} />
        )}
        <CsvBtn onClick={() => downloadCSV(
          'csv_daily_checkin',
          `daily_${date}_${shift}.csv`,
          ['วันที่', 'ประเภทวัน', trI18n("กะ"), 'รหัสพนักงาน', 'ชื่อ', trI18n("แผนก"), 'ทีม', 'หมวก', 'รองเท้า', 'ถุงมือ', 'OT'],
          // fallback กะจาก team: C = กะเช้าตลอด · A/B หมุนกะ ไม่รู้รอบจริง = เว้นว่าง (เดิมเดา A=เช้า B=ดึกตายตัว — ผิดครึ่งสัปดาห์)
          filteredLogs.map(l => [date, trI18n(DAY_TYPE_META[getDayType(date)]?.label) || '', l.shift || (l._team === 'C' ? 'day' : ''), l.employees?.employee_id_code, l.employees?.name, l.employees?.department || '', l._team || '', l.has_helmet ? '✓' : '✗', l.has_boots ? '✓' : '✗', l.has_gloves ? '✓' : '✗', l.has_ot ? '✓' : ''])
        )} />
      </FilterBar>
      {emptyKind === 'loading' ? <EmptyState kind="loading" rows={6} /> : (
        <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto' }}>
          <SortTable className="tbl-line" style={{ minWidth: 500 }}>
            <thead><tr><th>{trI18n('โปรไฟล์')}</th><th>ID</th><th>{trI18n('ชื่อ')}</th><th>{trI18n('แผนก')}</th><th>PPE</th><th>{trI18n('จุดงาน')}</th></tr></thead>
            <tbody>
              {emptyKind ? (
                <EmptyState row cols={6} kind={emptyKind} unit="คน"
                  noneText={`ยังไม่มีใครเช็คชื่อมาทำงานวันที่ ${date}`}
                  error={loadErr} onRetry={load} blame={emptyWhy} onClearFilter={clearDailyFilter} />
              ) : filteredLogs.map(l => (
                <tr key={l.id}>
                  <td><Thumb src={l.employees?.image_url} /></td>
                  <td style={{ color: 'var(--blue)', fontWeight: 700 }}>{l.employees?.employee_id_code}</td>
                  <td style={{ fontWeight: 600 }}>{l.employees?.name}</td>
                  <td style={{ color: 'var(--muted)', fontSize: 12 }}>{l.employees?.department || '—'}</td>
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
