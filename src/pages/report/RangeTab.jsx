/* 📋 แท็บ `RangeTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useEffect, useMemo, useRef } from 'react';
import SortTable from '../../components/SortTable';
import { CHECKIN_UNIT_COLS, logSectionOf, logTeamOf, logLineIdOf } from '../../utils/checkinUnit';   // 📸 สังกัด ณ วันนั้นชนะทะเบียนวันนี้
import { sortLike } from '../../utils/listOrder';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { withDocFoot } from '../../utils/docForms';
import { can } from '../../utils/permissions';
import LineScopeSelect from '../../components/LineScopeSelect';
import { useOrgTeams, useOrgSections } from '../../utils/useOrgSections';
import { loadLinesRes } from '../../utils/useProductionLines';
import TimeRangeBar from '../../components/TimeRangeBar';
import SearchInput from '../../components/SearchInput';
import { ALL } from '../../utils/filterLabels';
import useTimeRange from '../../utils/useTimeRange';
import { dateLocale, tr as trI18n } from '../../utils/i18n';
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)
import { getWorkDate } from '../../utils/workDate';
import EmptyState from '../../components/EmptyState';
import { emptyKindOf } from '../../utils/emptyState';
import { blameEmpty } from '../../utils/emptyFilterBlame';
import { CsvBtn, PdfBtn, downloadCSV, fetchAllRowsRes, fillUnitLines, lineNameOf, scopeSeedOf, seedLineId, urlTeam, useScopeOf } from './shared';

export function RangeTab() {
  const teams = useOrgTeams(); // 2026-09-07 ทีม A/B/C จาก org_nodes (fallback A/B/C)
  const orgSectionList = useOrgSections();   // ลำดับส่วนงานตามผัง เหมือนแท็บอื่น (2026-10-01)
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  const canExport = can('report', 'export', role);
  const today = getWorkDate();
  /* ⏱️ ช่วงข้อมูล = แถบกลาง (UI §6.16) · เดิม default 7 วัน (นับหัวนับท้าย) ⇒ `defaultDays: 7`
     แผงนี้เป็นรายงานรายวัน ไม่ได้แบ่งถังเวลา ⇒ `scales={null}` */
  const tr = useTimeRange();
  const { from, to } = tr;
  /* 09/12 — เก็บ "แถวเช็คชื่อ" ไม่ใช่ยอดรายคน: เดิมรวมยอดรายคนแล้วเอาสังกัดจาก **แถวแรกสุด** ของช่วง
     ⇒ คนที่ย้ายกลางช่วง ยอดทั้งช่วงไปตกหน่วยเดิม · ตอนนี้กรองหน่วยรายแถว (สังกัด ณ วันนั้น) แล้วค่อยรวมรายคน */
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const loadReq = useRef(0);   // stale guard (กฎเขียน DB ข้อ 4)
  const [loadErr, setLoadErr] = useState(null);   // 🕳️ อ่านไม่ได้ ≠ ช่วงนี้ไม่มีบันทึก (EmptyState · UI §6.55)
  const [lines, setLines] = useState([]);
  const scope = useScopeOf(lines);            // 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวทั้งไฟล์
  /* ?scope= — แผนก: ตั้งชื่อไว้ก่อน แล้ว <LineScopeSelect onUnitLines> เติมชุดไลน์ให้เมื่อผังโหลดเสร็จ (20/10) */
  const pageScope = usePageScope();   // 🔗 เลือกแล้วเขียนลง URL ⇒ แท็บอื่น/กลับมาแท็บเดิม seed ต่อได้
  const [scopeSeed] = useState(() => scopeSeedOf(pageScope));
  const [rangeSection, setRangeSection] = useState(scopeSeed?.section ?? '');
  const [rangeUnit, setRangeUnit] = useState({ name: scopeSeed?.dept || '', lines: [] });   // แผนก (org) → ชุดไลน์ (02/10)
  const [rangeLine, setRangeLine] = useState('');
  const [rangeTeam, setRangeTeam] = useState(urlTeam);
  const [q, setQ] = useState('');   // 🔍 ค้นรหัส/ชื่อ (21/12 · ตารางคน/เช็คชื่อ)

  useEffect(() => {
    loadLinesRes().then(({ data }) => {
      setLines(data || []); // 2026-09-07 ครบคอลัมน์ให้ <LineSelect>
      const sid = seedLineId(scopeSeed, data); if (sid) setRangeLine(sid);
    });
  }, []);

  useEffect(() => { load(); }, [from, to]);

  const load = async () => {
    const rid = ++loadReq.current;
    setLoading(true); setLoadErr(null);
    /* maxRows ใหญ่พอสำหรับ "ทั้งหมด" (ค่าตั้งต้น 50,000 แถว ≈ 4 เดือน × 400 คน = ตัดเงียบ) */
    const { rows: data, error } = await fetchAllRowsRes(() => supabase.from('daily_production_logs')
      .select(`work_date, is_present, employee_id, ${CHECKIN_UNIT_COLS}, employees(name, employee_id_code, section, team, line_id)`)
      .gte('work_date', from).lte('work_date', to).order('work_date').order('employee_id').order('id'), 1000, 10000000);
    if (rid !== loadReq.current) return;
    if (error) { setLogs([]); setLoadErr(error); setLoading(false); return; }   // 🔴 ห้ามโชว์ครึ่งๆ เป็นยอดจริง
    /* 📸 สังกัด ณ วันนั้น ชนะทะเบียนวันนี้ (utils/checkinUnit.js) — คิดรายแถว ไม่ใช่รายคน */
    setLogs((data || []).map(l => ({
      emp: l.employee_id, name: l.employees?.name, code: l.employees?.employee_id_code, present: !!l.is_present,
      section: logSectionOf(l), team: logTeamOf(l), lineId: logLineIdOf(l),
    })));
    setLoading(false);
  };

  // dropdown ไลน์/ส่วนงาน เหลือเฉพาะใน scope เท่านั้น
  const rangeLinesInScope = scope.linesIn;
  const rangeSections = useMemo(() => sortLike(rangeLinesInScope.map(l => l.section), orgSectionList), [rangeLinesInScope, orgSectionList]);

  const rangeUnitIds = useMemo(() => new Set(lines.filter(l => rangeUnit.lines.includes(l.name)).map(l => String(l.id))), [lines, rangeUnit]);
  /* 🕳️ 14/12 ลิสต์ตัวกรองชุดเดียว (รายแถวบันทึก) — ใช้ทั้งกรองจริงและอธิบายจอว่าง (`blameEmpty` · UI §6.55)
     mandatory scope: leader → ไลน์ตัวเอง, role ที่ถูกจำกัด sections → เฉพาะส่วนงานใน scope (สังกัด ณ วันนั้น) = `removable:false` */
  const rangeFilters = useMemo(() => {
    const lineObj = rangeLine ? lines.find(ln => String(ln.id) === String(rangeLine)) : null;
    return [
      { key: 'scope', label: 'ขอบเขตสิทธิ์ของคุณ', removable: false, test: r => scope.empOk({ line_id: r.lineId, section: r.section }) },   // 🔭 ของกลาง
      { key: 'section', label: 'ส่วนงาน', value: rangeSection, on: !!rangeSection, test: r => r.section === rangeSection },
      { key: 'unit', label: 'แผนก', value: rangeUnit.name, on: !!rangeUnit.name, test: r => rangeUnitIds.has(String(r.lineId)) },
      { key: 'line', label: 'ไลน์', value: lineObj?.name || '', on: !!lineObj, test: r => String(r.lineId) === String(lineObj?.id) },
      { key: 'team', label: 'ทีม', value: rangeTeam, on: !!rangeTeam, test: r => r.team === rangeTeam },
      { key: 'q', label: 'คำค้น', value: q.trim(), on: !!q.trim(), test: r => [r.code, r.name].some(v => String(v ?? '').toLowerCase().includes(q.trim().toLowerCase())) },
    ];
  }, [scope, rangeSection, rangeUnit, rangeUnitIds, rangeLine, rangeTeam, lines, q]);

  const filteredRows = useMemo(() => {
    const on = rangeFilters.filter(f => f.on !== false);
    const map = {};
    logs.forEach(r => {
      if (!on.every(f => f.test(r))) return;
      const m = map[r.emp] || (map[r.emp] = { name: r.name, code: r.code, section: r.section, team: r.team, lineId: r.lineId, total: 0, present: 0 });
      m.section = r.section; m.team = r.team; m.lineId = r.lineId;   // แสดงสังกัดล่าสุดในช่วง (แถวเรียงตามวันที่)
      m.total++;
      if (r.present) m.present++;
    });
    return Object.values(map).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  }, [logs, rangeFilters]);

  const emptyKind = emptyKindOf({ loading, error: loadErr, total: logs.length, shown: filteredRows.length });
  const emptyWhy = useMemo(() => (emptyKind === 'filtered' ? blameEmpty(logs, rangeFilters) : null), [emptyKind, logs, rangeFilters]);
  const clearRangeFilter = (key) => {
    if (key === 'team') { setRangeTeam(''); return; }
    if (key === 'q') { setQ(''); return; }
    setRangeSection(''); setRangeLine(''); setRangeUnit({ name: '', lines: [] }); pageScope.clear();
  };

  const handlePrintRange = () => {
    const todayStr = new Date().toLocaleDateString(dateLocale(), { dateStyle: 'long' });
    const rowsHtml = filteredRows.map((r, i) => `<tr>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${i+1}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${r.code || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${r.name || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${r.section || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${r.team || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${r.present}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${r.total}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${r.total ? Math.round(r.present / r.total * 100) : 0}%</td>
    </tr>`).join('');
    const html = `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"/><title>สรุปช่วงเวลา ${from} — ${to}</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
body{font-family:'Sarabun',sans-serif;font-size:11px;color:#000;background:#fff}
table{border-collapse:collapse;width:100%}
@media print{@page{size:A4 portrait;margin:10mm}body{-webkit-print-color-adjust:exact}}</style>
</head><body style="padding:10mm">
<h2 style="margin:0 0 4px;font-size:16px">${trI18n('สรุปการมาทำงานช่วงเวลา')}</h2>
<p style="color:#666;margin:0 0 12px;font-size:10px">${from} — ${to} · พิมพ์วันที่: ${todayStr} · รวม ${filteredRows.length} ${trI18n('คน')}</p>
<table><thead><tr style="background:#f3f4f6">
<th style="border:1px solid #ccc;padding:4px">#</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('รหัส')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ชื่อ')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ส่วนงาน')}</th>
<th style="border:1px solid #ccc;padding:4px">Team</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('มาทำงาน')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('วันทั้งหมด')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('%การมาทำงาน')}</th>
</tr></thead><tbody>${rowsHtml}</tbody></table>
<script>window.onload = () => window.print();</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { toast.error(trI18n("เบราว์เซอร์บล็อก popup — อนุญาต popup สำหรับเว็บนี้ก่อนพิมพ์")); return; }
    w.document.write(withDocFoot(html, 'report_period_summary')); w.document.close();
  };

  return (
    <div>
      <TimeRangeBar
        scale={tr.scale} from={from} to={to} today={tr.today} scales={null}
        onFrom={tr.setFrom} onTo={tr.setTo} onView={tr.setView} style={{ marginBottom: 16 }}
      >
        {/* ขอบเขต = ช่องเดียว ส่วนงาน → กลุ่มไลน์ → ไลน์ (<LineScopeSelect> · 2026-10-02) — เลือกไลน์ = กรองตามไลน์อย่างเดียวเหมือนเดิม (ส่วนงานว่าง) */}
        {/* + แผนก (org department) อยู่ในต้นไม้เดียวกัน (02/10 · user: "ให้เลือกระดับแผนกได้") — เดิมเป็นช่องแยกถัดไป */}
        <LineScopeSelect lines={rangeLinesInScope} sections={rangeSections} section={rangeSection} line={rangeLine} unit={rangeUnit.name} pickDept valueKey="id" onUnitLines={ul => setRangeUnit(u => fillUnitLines(u, ul))}
          onChange={(sec, ln, info) => { const { unit, lines: ul } = info; setRangeSection(ln || unit ? '' : sec); setRangeLine(ln); setRangeUnit({ name: unit || '', lines: unit ? ul : [] });
            pageScope.set(sec, lineNameOf(rangeLinesInScope, ln), info); }} />
        <select value={rangeTeam} onChange={e => setRangeTeam(e.target.value)}>
          <option value="">{trI18n(ALL.team)}</option>
          {teams.map(t => <option key={t} value={t}>Team {t}</option>)}{/* 2026-09-07 ทีมจากผังองค์กร (useOrgTeams) */}
        </select>
        <SearchInput value={q} onChange={setQ} fields={trI18n('รหัส / ชื่อ')} grow={false} />
        <span className="spacer" />
        <span className="filter-count">{loadErr ? '—' : filteredRows.length} {trI18n('คน')}</span>
        {canExport && (
          <PdfBtn onClick={handlePrintRange} disabled={filteredRows.length === 0} title={trI18n('ไม่มีข้อมูล')} />
        )}
        <CsvBtn onClick={() => downloadCSV(
          'csv_attendance_summary',
          `summary_${from}_${to}.csv`,
          ['รหัสพนักงาน', 'ชื่อ', 'วันที่มา', 'วันทั้งหมด', '%การมาทำงาน'],
          filteredRows.map(r => [r.code, r.name, r.present, r.total, r.total ? Math.round(r.present / r.total * 100) + '%' : '0%'])
        )} />
      </TimeRangeBar>
      {emptyKind === 'loading' ? <EmptyState kind="loading" rows={6} /> : (
        <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto' }}>
          <SortTable className="tbl-line" style={{ minWidth: 420 }}>
            <thead><tr><th>ID</th><th>{trI18n('ชื่อ')}</th><th>{trI18n('มาทำงาน')}</th><th>%</th></tr></thead>
            <tbody>
              {emptyKind ? (
                <EmptyState row cols={4} kind={emptyKind} unit="รายการ"
                  noneText={`ไม่มีบันทึกเช็คชื่อช่วง ${from} — ${to}`}
                  error={loadErr} onRetry={load} blame={emptyWhy} onClearFilter={clearRangeFilter} />
              ) : filteredRows.map((r, i) => (
                <tr key={i}>
                  <td style={{ color: 'var(--blue)', fontWeight: 700 }}>{r.code}</td>
                  <td style={{ fontWeight: 600 }}>{r.name}</td>
                  <td><KpiSmall value={r.present} label={`/ ${r.total} ${trI18n("วัน")}`} /></td>
                  <td>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <div style={{ flex: 1, height: 6, background: 'var(--bg3)', borderRadius: 'var(--r-xs)', minWidth: 60 }}>
                        <div style={{ width: `${r.total ? (r.present / r.total * 100) : 0}%`, height: '100%', background: 'var(--green)', borderRadius: 'var(--r-xs)', transition: 'width 0.5s' }} />
                      </div>
                      <span style={{ fontSize: 11, color: 'var(--text2)', minWidth: 30 }}>{r.total ? Math.round(r.present / r.total * 100) : 0}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </SortTable>
        </div>
      )}
    </div>
  );
}

const KpiSmall = ({ value, label }) => (
  <span style={{ fontWeight: 700, color: 'var(--green)' }}>
    {value}<span style={{ fontWeight: 400, color: 'var(--muted)', fontSize: 11 }}> {label}</span>
  </span>
);
