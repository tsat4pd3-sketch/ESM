/* 📋 แท็บ `StationLogTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useRef, useEffect, useMemo } from 'react';
import SortTable from '../../components/SortTable';
import { CHECKIN_UNIT_COLS, logTeamOf, logSectionOf } from '../../utils/checkinUnit';   // 📸 สังกัด ณ วันนั้นชนะทะเบียนวันนี้
import { sortLike } from '../../utils/listOrder';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { withDocFoot } from '../../utils/docForms';
import { fmtDate } from '../../utils/dateFormat';
import { can } from '../../utils/permissions';
import { loadCompanyCalendar, DAY_TYPE_META, getDayType } from '../../utils/companyCalendar';
import { useOrgTeams, useOrgSections } from '../../utils/useOrgSections';
import { loadLinesRes } from '../../utils/useProductionLines';
import TimeRangeBar from '../../components/TimeRangeBar';
import SearchInput from '../../components/SearchInput';
import Segmented from '../../components/Segmented';
import { ALL, SHIFT_OPTIONS } from '../../utils/filterLabels';
import useTimeRange from '../../utils/useTimeRange';
import { urlParam, urlPick } from '../../utils/urlInit';
import SectionScopeSelect from '../../components/SectionScopeSelect';
import { dateLocale, tr as trI18n } from '../../utils/i18n';
import { tint } from '../../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { getWorkDate } from '../../utils/workDate';
import EmptyState from '../../components/EmptyState';
import { emptyKindOf } from '../../utils/emptyState';
import { blameEmpty } from '../../utils/emptyFilterBlame';
import { CsvBtn, PdfBtn, StatusBadge, Thumb, downloadCSV, fetchAllRowsRes, urlTeam, useScopeOf } from './shared';

export function StationLogTab() {
  const teams = useOrgTeams(); // 2026-09-07 ทีม A/B/C จาก org_nodes (fallback A/B/C)
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  const canExport = can('report', 'export', role);
  const orgSectionList = useOrgSections();
  const today = getWorkDate();
  const [stations, setStations] = useState([]);
  const [lines, setLines] = useState([]);
  const scope = useScopeOf(lines);            // 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวทั้งไฟล์
  const [selectedStation, setSelectedStation] = useState('');
  /* ⏱️ ช่วงข้อมูล = แถบกลาง (UI §6.16) · เดิม default 7 วัน (นับหัวนับท้าย) ⇒ `defaultDays: 7`
     แผงนี้เป็นรายงานรายวัน ไม่ได้แบ่งถังเวลา ⇒ `scales={null}` */
  const tr = useTimeRange();
  const { from, to } = tr;
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [stationSection, setStationSection] = useState(() => urlParam('sec') ?? '');
  const [stationTeam, setStationTeam] = useState(urlTeam);
  const [stationShift, setStationShift] = useState(() => urlPick('shift', ['day', 'night'], ''));
  const [q, setQ] = useState('');   // 🔍 ค้นรหัส/ชื่อ (21/12 · ตารางคน/เช็คชื่อ)
  const stationSeedRef = useRef(urlParam('station'));   // ?station=<id> — ใช้ครั้งแรกที่ลิสต์จุดงานมีของ
  const [calLoaded, setCalLoaded] = useState(false);

  useEffect(() => {
    supabase.from('workstations').select('id, station_name, line_name').order('line_name').order('station_name').then(({ data }) => {
      setStations(data || []);
    });
    loadLinesRes().then(({ data }) => setLines(data || []));
    loadCompanyCalendar().then(() => setCalLoaded(true));
  }, []);

  const secByLineName = useMemo(() => Object.fromEntries(lines.map(l => [l.name, l.section])), [lines]);

  // ⚠️ dropdown "ส่วนงาน" ต้อง scope ด้วย ไม่ใช่แค่ query — เดิม dropdown เลือกสถานีเป็นลิสต์แบนรวมทุกไลน์
  // ทุกส่วนงาน (LINE C/PD1, LINE GWM/PD2, ... ปนกันหมด) ไม่มีชั้นให้กรองก่อนเลย แม้ query ข้อมูลจะ scope
  // อยู่แล้วก็ตาม (2026-09 · user จับได้จากภาพหน้าจอ "ไม่กรอง hierarchy") — เติมตัวกรองส่วนงานแบบเดียวกับ
  // DailyTab/PerEmployeeTab ในไฟล์นี้ ให้แคบเหลือทีละส่วนงานก่อนไปเลือกสถานี
  const stationSectionsList = useMemo(() => {
    const all = orgSectionList.length ? orgSectionList : sortLike(lines.map(l => l.section), orgSectionList);
    return scope.sectionsIn(all);
  }, [lines, orgSectionList, scope]);

  // mandatory scope: leader → สถานีในไลน์ตัวเอง, role ที่ถูกจำกัด sections → สถานีของไลน์ในส่วนงานที่อยู่ใน scope
  // ระหว่างที่ lines ยังไม่โหลด (แต่ user ถูก scope) คืน [] ไปก่อน — fail-closed ไม่ให้ข้อมูลนอก scope หลุดชั่วคราว
  // แล้วซ้อนตัวกรอง "ส่วนงาน" ที่ user เลือกเองทับอีกชั้น (แคบลงได้อย่างเดียว ไม่มีทางเห็นนอก scope ที่ role อนุญาต)
  const scopedStations = useMemo(() => {
    /* 🔭 ของกลาง — ไลน์ที่เห็นได้ · ทะเบียนไลน์ยังไม่โหลด (แต่บัญชีถูกจำกัด) = fail-closed เหมือนเดิม */
    let out = stations;
    if (!scope.unlimited) {
      if (!lines.length) return [];
      out = stations.filter(s => scope.names.has(s.line_name));
    }
    if (stationSection) out = out.filter(s => secByLineName[s.line_name] === stationSection);
    return out;
  }, [stations, lines, role, userLineId, scopeSecs, secByLineName, stationSection]);

  // เลือกสถานีแรกใน scope อัตโนมัติ / เคลียร์ถ้าสถานีที่เลือกหลุด scope
  useEffect(() => {
    if (!scopedStations.length) {
      if (selectedStation) { setSelectedStation(''); setRows([]); }
      return;
    }
    if (!scopedStations.find(s => String(s.id) === selectedStation)) {
      const seed = stationSeedRef.current; stationSeedRef.current = null;
      const seeded = seed ? scopedStations.find(s => String(s.id) === String(seed)) : null;
      setSelectedStation(String((seeded || scopedStations[0]).id));
    }
  }, [scopedStations]);

  useEffect(() => { if (selectedStation) load(); }, [selectedStation, from, to]);

  const [loadErr, setLoadErr] = useState(null);   // 🕳️ อ่านไม่ได้ ≠ จุดนี้ไม่มีบันทึก (EmptyState · UI §6.55)
  const loadReq = useRef(0);   // stale guard — เปลี่ยนจุดงาน/ช่วงเร็วๆ ผลเก่าห้ามทับ (กฎเขียน DB ข้อ 4)
  const load = async () => {
    const rid = ++loadReq.current;
    setLoading(true); setLoadErr(null);
    const { rows: data, error } = await fetchAllRowsRes(() => supabase
      .from('daily_production_logs')
      .select(`work_date, is_present, has_helmet, has_boots, has_gloves, shift, ${CHECKIN_UNIT_COLS}, employees(name, employee_id_code, image_url, team, section)`)
      .eq('assigned_line', selectedStation)
      .gte('work_date', from).lte('work_date', to)
      .order('work_date', { ascending: false }).order('id'), 1000, 10000000);   // .order('id') = ตัวตัดสินให้ลำดับ unique · maxRows ใหญ่พอสำหรับ "ทั้งหมด"
    if (rid !== loadReq.current) return;
    if (error) { setRows([]); setLoadErr(error); setLoading(false); return; }   // 🔴 ห้ามโชว์ครึ่งๆ เป็นยอดจริง
    /* 📸 09/12 — ทีม/ส่วนงาน = สังกัด ณ วันนั้น (ตรึงบนแถว) ไม่ใช่ทะเบียนวันนี้ — ตรงกับแท็บสรุปช่วงเวลา */
    setRows((data || []).map(r => ({ ...r, _team: logTeamOf(r), _section: logSectionOf(r) })));
    setLoading(false);
  };

  const station = stations.find(s => String(s.id) === selectedStation);

  // group by line for optgroup — เฉพาะสถานีใน scope
  const byLine = scopedStations.reduce((acc, s) => {
    if (!acc[s.line_name]) acc[s.line_name] = [];
    acc[s.line_name].push(s);
    return acc;
  }, {});

  /* 🕳️ 14/12 ลิสต์ตัวกรองชุดเดียว — ใช้ทั้งกรองจริงและอธิบายจอว่าง (`blameEmpty` · UI §6.55) */
  const stationFilters = useMemo(() => [
    { key: 'team', label: 'ทีม', value: stationTeam, on: !!stationTeam, test: r => r._team === stationTeam },
    // แถว legacy ไม่มี shift: Team C = กะเช้าตลอด (ห้ามโผล่กะดึก) · A/B ไม่รู้รอบหมุนจริง แสดงทั้งสองกะ
    { key: 'shift', label: 'กะ', value: stationShift === 'day' ? trI18n('เช้า') : stationShift === 'night' ? trI18n('ดึก') : '', on: !!stationShift,
      test: r => (r.shift ? r.shift === stationShift : !(stationShift === 'night' && r._team === 'C')) },
    { key: 'q', label: 'คำค้น', value: q.trim(), on: !!q.trim(), test: r => [r.employees?.employee_id_code, r.employees?.name].some(v => String(v ?? '').toLowerCase().includes(q.trim().toLowerCase())) },
  ], [stationTeam, stationShift, q]);

  const filteredRows = useMemo(() => {
    const on = stationFilters.filter(f => f.on !== false);
    return rows.filter(r => on.every(f => f.test(r)));
  }, [rows, stationFilters]);

  const emptyKind = emptyKindOf({ loading, error: loadErr, total: rows.length, shown: filteredRows.length });
  const emptyWhy = useMemo(() => (emptyKind === 'filtered' ? blameEmpty(rows, stationFilters) : null), [emptyKind, rows, stationFilters]);
  const clearStationFilter = (key) => { if (key === 'team') setStationTeam(''); else if (key === 'shift') setStationShift(''); else if (key === 'q') setQ(''); };

  const handlePrintStation = () => {
    const todayStr = new Date().toLocaleDateString(dateLocale(), { dateStyle: 'long' });
    const rowsHtml = filteredRows.map((r, i) => {
      const dt = DAY_TYPE_META[getDayType(r.work_date)];
      return `<tr style="${dt.label !== DAY_TYPE_META.working.label ? `background:${tint(dt.color, 'dim')}` : ''}">
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${i+1}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${fmtDate(r.work_date)}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center;color:${dt.color}">${dt.label}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${r.employees?.employee_id_code || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${r.employees?.name || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${r._team || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px">${r.shift || ''}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${r.is_present ? '✓' : '✗'}</td>
      <td style="border:1px solid #ccc;padding:3px 6px;text-align:center">${(r.has_helmet && r.has_boots && r.has_gloves) ? '✓' : '✗'}</td>
    </tr>`;
    }).join('');
    const html = `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"/><title>Log จุดงาน ${station?.station_name || ''}</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
body{font-family:'Sarabun',sans-serif;font-size:11px;color:#000;background:#fff}
table{border-collapse:collapse;width:100%}
@media print{@page{size:A4 landscape;margin:10mm}body{-webkit-print-color-adjust:exact}}</style>
</head><body style="padding:10mm">
<h2 style="margin:0 0 4px;font-size:16px">Log จุดงาน: ${station?.station_name || ''}</h2>
<p style="color:#666;margin:0 0 12px;font-size:10px">ไลน์: ${station?.line_name || ''} · ${from} — ${to} · พิมพ์วันที่: ${todayStr} · รวม ${filteredRows.length} ${trI18n('รายการ')}</p>
<table><thead><tr style="background:#f3f4f6">
<th style="border:1px solid #ccc;padding:4px">#</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('วันที่')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ประเภทวัน')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('รหัส')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ชื่อ')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('ทีม')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('กะ')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('มาทำงาน')}</th>
<th style="border:1px solid #ccc;padding:4px">${trI18n('PPE ครบ')}</th>
</tr></thead><tbody>${rowsHtml}</tbody></table>
<script>window.onload = () => window.print();</script></body></html>`;
    const w = window.open('', '_blank');
    if (!w) { toast.error(trI18n("เบราว์เซอร์บล็อก popup — อนุญาต popup สำหรับเว็บนี้ก่อนพิมพ์")); return; }
    w.document.write(withDocFoot(html, 'report_station_log')); w.document.close();
  };

  return (
    <div>
      {/* ⏱️ UI-STANDARD 2026-09-24 — แถบเวลาเดียวกับแท็บอื่น + ตัวกรองของแท็บเป็น children (แถบเดียว)
          (ช่องวันที่ของแท็บนี้หลุดหายไปตอนย้ายเข้า TimeRangeBar 23/09 — ใส่คืน) */}
      <TimeRangeBar
        scale={tr.scale} from={from} to={to} today={tr.today} scales={null}
        onFrom={tr.setFrom} onTo={tr.setTo} onView={tr.setView} style={{ marginBottom: 16 }}
      >
        <SectionScopeSelect lines={lines} value={stationSection} onChange={s => setStationSection(s)} only={stationSectionsList} />
        <select value={selectedStation} onChange={e => setSelectedStation(e.target.value)} style={{ minWidth: 200 }}>
          {Object.entries(byLine).map(([line, sts]) => (
            <optgroup key={line} label={line}>
              {sts.map(s => <option key={s.id} value={String(s.id)}>{trI18n(s.station_name)}</option>)}
            </optgroup>
          ))}
        </select>
        <select value={stationTeam} onChange={e => setStationTeam(e.target.value)}>
          <option value="">{trI18n(ALL.team)}</option>
          {teams.map(t => <option key={t} value={t}>Team {t}</option>)}{/* 2026-09-07 ทีมจากผังองค์กร (useOrgTeams) */}
        </select>
        <Segmented value={stationShift} onChange={setStationShift} options={SHIFT_OPTIONS} label={trI18n('กะ')} />
        <SearchInput value={q} onChange={setQ} fields={trI18n('รหัส / ชื่อ')} grow={false} />
        <span className="spacer" />
        <span className="filter-count">{loadErr ? '—' : filteredRows.length} {trI18n('รายการ')}</span>
        {canExport && (
          <PdfBtn onClick={handlePrintStation} disabled={filteredRows.length === 0} title={trI18n('ไม่มีข้อมูล')} />
        )}
        <CsvBtn onClick={() => downloadCSV(
          'csv_station_attendance',
          `station_${station?.station_name || selectedStation}_${from}_${to}.csv`,
          ['วันที่', 'ประเภทวัน', 'รหัส', 'ชื่อ', 'ทีม', trI18n("กะ"), 'สังกัด', trI18n("มาทำงาน"), 'PPE ครบ'],
          filteredRows.map(r => [r.work_date, trI18n(DAY_TYPE_META[getDayType(r.work_date)].label), r.employees?.employee_id_code, r.employees?.name, r._team || '', r.shift || '', r._section || '', r.is_present ? '✓' : '✗', (r.has_helmet && r.has_boots && r.has_gloves) ? '✓' : '✗'])
        )} />
      </TimeRangeBar>

      {station && (
        <div style={{ marginBottom: 12, padding: '8px 14px', borderRadius: 'var(--r-md)', background: 'var(--accent-dim)', border: '1px solid rgba(61,214,92,0.2)', display: 'inline-flex', gap: 10, alignItems: 'center' }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--accent)' }}>{station.station_name}</span>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{station.line_name}</span>
        </div>
      )}

      {emptyKind === 'loading' ? <EmptyState kind="loading" rows={6} /> : (
        <div className="card table-sticky" style={{ padding: 0, overflowX: 'auto' }}>
          <SortTable className="tbl-line" style={{ minWidth: 520 }}>
            <thead>
              <tr>
                <th>{trI18n('วันที่')}</th>
                <th>{trI18n('โปรไฟล์')}</th>
                <th>{trI18n('รหัส')}</th>
                <th>{trI18n('ชื่อ')}</th>
                <th>{trI18n('ทีม')}</th>
                <th>PPE</th>
                <th>{trI18n('สถานะ')}</th>
              </tr>
            </thead>
            <tbody>
              {emptyKind ? (
                <EmptyState row cols={7} kind={emptyKind} unit="รายการ"
                  noneText={selectedStation ? `ไม่มีบันทึกที่จุดงานนี้ช่วง ${from} — ${to}` : 'เลือกจุดงานก่อน'}
                  error={loadErr} onRetry={load} blame={emptyWhy} onClearFilter={clearStationFilter} />
              ) : filteredRows.map((r, i) => (
                <tr key={i}>
                  <td style={{ fontWeight: 600, fontSize: 12 }}>{fmtDate(r.work_date)}</td>
                  <td><Thumb src={r.employees?.image_url} /></td>
                  <td style={{ color: 'var(--blue)', fontWeight: 700 }}>{r.employees?.employee_id_code}</td>
                  <td style={{ fontWeight: 600 }}>{r.employees?.name}</td>
                  <td style={{ fontSize: 12 }}>
                    {r._team && <span style={{ background: 'var(--blue-dim)', color: 'var(--blue)', borderRadius: 'var(--r-xs)', padding: '1px 6px', fontSize: 11, fontWeight: 700 }}>Team {r._team}</span>}
                  </td>
                  <td>
                    <StatusBadge ok={r.has_helmet} label={trI18n('หมวก')} />
                    <StatusBadge ok={r.has_boots} label={trI18n('รองเท้า')} />
                    <StatusBadge ok={r.has_gloves} label={trI18n('ถุงมือ')} />
                  </td>
                  <td>
                    <span style={{ fontSize: 12, fontWeight: 700, color: r.is_present ? 'var(--green)' : 'var(--red)' }}>
                      {r.is_present ? trI18n("✓ มา") : trI18n("✗ ขาด")}
                    </span>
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
