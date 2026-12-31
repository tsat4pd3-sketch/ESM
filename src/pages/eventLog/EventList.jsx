/* 📦 รายการเหตุการณ์ (EventList) ของหน้า /event-log (แยกจาก `src/pages/EventLog.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ของร่วมอยู่ `./shared.jsx` · หน้าหลักอยู่ที่ไฟล์เดิม */
import { useState } from 'react';
import { toast } from '../../components/Toast';
import { fmtDate } from '../../utils/dateFormat';
import StdFilterBar from '../../components/StdFilterBar';
import { RegSortTh } from '../../components/RegistryTable';
import { NO_SORT, sortRows, matchesSearch } from '../../utils/tableSort';
import SearchInput from '../../components/SearchInput';
import { usePageTools } from '../../components/Page';
import Segmented from '../../components/Segmented';
import { ALL } from '../../utils/filterLabels';
import { tr } from '../../utils/i18n';
import { exportExcel, exportPDF } from './exportEventLog';
import { CAT_META, ROLE_META, STATUS_META, calcDuration, getApprovedAt } from './shared';
import Icon from '../../components/Icon';

/* ค่าที่ใช้เรียงของแต่ละคอลัมน์ (UI §6.69) */
const statusText = (l) => tr((STATUS_META[l.overall_status] || STATUS_META.pending).label);
const eventText = (l) => l.cqi15_event_definitions?.name_th || l.cqi15_event_definitions?.name_en;
const GETTERS = {
  date: l => `${l.work_date || ''} ${l.event_time || ''}`.trim(),
  line: l => l.line_name,
  station: l => l.station_number,
  event: eventText,
  issue: l => l.issue_description,
  qty: l => (l.qty_ng == null ? null : Number(l.qty_ng)),
  approval: l => (l.cqi15_event_approvals || []).filter(a => a.status === 'pending').length,
  status: statusText,
  by: l => l.profiles?.full_name,
};

/* ─── Event List ─────────────────────────────────────────────── */
export function EventList({ logs, loading, onSelect, role, eventDefs }) {
  const [filterCat, setFilterCat] = useState('all');
  const [sort, setSort] = useState(NO_SORT);
  const [q, setQ] = useState('');   // 🔍 21/12 ค้นไลน์ / Station / Event / Issue / ผู้บันทึก

  /* ช่วงวันที่อยู่ที่ `<TimeRangeBar>` ของหน้าแม่ (11/12) — `logs` ที่ส่งมาถูกตัดช่วงฝั่ง DB แล้ว
     ห้ามกลับไปมีช่องวันที่ชุดที่ 2 ในการ์ด (2 ตัวกรองวันที่ = คนงงว่าตัวไหนคุม) */
  const filtered = sortRows(logs.filter(l => {
    const cat = l.cqi15_event_definitions?.category;
    if (filterCat !== 'all' && cat !== filterCat) return false;
    return matchesSearch(q, [fmtDate(l.work_date), l.event_time, l.line_name, l.station_number, cat && `Cat ${cat}`, eventText(l), l.cqi15_event_definitions?.name_en,
      l.issue_description, statusText(l), l.profiles?.full_name, ...(l.cqi15_event_approvals || []).map(a => a.role_key)]);
  }), sort, GETTERS);
  const doExcel = () => exportExcel(filtered).catch(e => toast.error((tr('ทำไฟล์ Excel ไม่สำเร็จ') + ': ') + (e?.message || e)));
  const hosted = usePageTools([{ key: 'export', label: 'ส่งออก Excel', disabled: !filtered.length, why: 'ไม่มีรายการ', onClick: doExcel }]);

  return (
    <>
      {/* แถวเดียวตาม ui-standard §5 (24/12) · การ์ดสรุปอยู่แท็บภาพรวม · ไม่มี dropdown สถานะ — พิมพ์ชื่อสถานะในช่องค้นหา หรือเรียงที่หัวคอลัมน์ */}
      <StdFilterBar crumbs={[{ label: 'รายการ Event' }]}>
        <SearchInput value={q} onChange={setQ} fields={tr('ทุกคอลัมน์ในตาราง')} />
        <span className="filter-count">{filtered.length} {tr('รายการ')}</span>
        {filtered.length > 0 && <>
          {!hosted && <button type="button" className="pg-btn" onClick={doExcel}>{tr('ส่งออก Excel')}</button>}
          <button type="button" className="pg-btn" title={tr('ส่งออก PDF / พิมพ์')} onClick={() => exportPDF(filtered)}>{tr('ส่งออก PDF')}</button>
        </>}
        <Segmented value={filterCat} onChange={setFilterCat} label={tr('หมวด')}
          options={[{ value: 'all', label: ALL.category }, ...['A', 'B', 'C'].map(c => ({ value: c, label: `Cat ${c}` }))]} />
      </StdFilterBar>
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      {loading ? (
        <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)' }}>{tr('กำลังโหลด...')}</div>
      ) : filtered.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '48px 20px', color: 'var(--muted)', fontSize: 13 }}>
          {logs.length > 0
            ? <>{tr('ตัวกรองที่เลือกตัดออกหมด')} ({tr('จากทั้งหมด')} {logs.length} {tr('รายการ')}){q.trim() ? <> · <button type="button" className="pg-btn sm" onClick={() => setQ('')}>{tr('ล้างคำค้น')}</button></> : null}</>
            : tr('ไม่มีข้อมูล')}
        </div>
      ) : (
        <div className="table-sticky" style={{ overflowX: 'auto' }}>
          <table className="m-cards rec-list tbl-line">{/* 🗂️ 21/12 ตารางมาตรฐาน (UI §6.25) · แถวกด/Enter เปิดใบ */}
            <thead>
              <tr>
                <RegSortTh k="date" sort={sort} onSort={setSort}>{tr('วันที่ / เวลา')}</RegSortTh>
                <RegSortTh k="line" sort={sort} onSort={setSort}>{tr('ไลน์')}</RegSortTh>
                <RegSortTh k="station" sort={sort} onSort={setSort}>Station</RegSortTh>
                <RegSortTh k="event" sort={sort} onSort={setSort}>Event</RegSortTh>
                <RegSortTh k="issue" sort={sort} onSort={setSort}>Issue</RegSortTh>
                <RegSortTh k="qty" sort={sort} onSort={setSort} align="center" tip={tr('เรียงตามจำนวน NG')}>Qty OK/NG</RegSortTh>
                <RegSortTh k="approval" sort={sort} onSort={setSort}>Approval</RegSortTh>
                <RegSortTh k="status" sort={sort} onSort={setSort}>{tr('สถานะ')}</RegSortTh>
                <RegSortTh k="by" sort={sort} onSort={setSort}>{tr('ผู้บันทึก')}</RegSortTh>
              </tr>
            </thead>
            <tbody>
              {filtered.map(log => {
                const def = log.cqi15_event_definitions;
                const cat = def?.category;
                const cm = cat ? CAT_META[cat] : null;
                const sm = STATUS_META[log.overall_status] || STATUS_META.pending;
                const approvals = log.cqi15_event_approvals || [];
                const approvedRoles = approvals.filter(a => a.status === 'approved').map(a => a.role_key);
                const pendingRoles  = approvals.filter(a => a.status === 'pending').map(a => a.role_key);
                return (
                  <tr key={log.id} tabIndex={0} onClick={() => onSelect(log)}
                    onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelect(log); } }}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{fmtDate(log.work_date)}</div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{log.event_time || '—'}</div>
                      {(() => {
                        const approvedAt = getApprovedAt(log);
                        const dur = calcDuration(log.work_date, log.event_time, approvedAt);
                        return dur ? (
                          <div style={{ fontSize: 11, color: 'var(--green)', fontWeight: 700, marginTop: 2 }}>⏱ {dur}</div>
                        ) : null;
                      })()}
                    </td>
                    <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{log.line_name}</td>
                    <td style={{ fontSize: 12, color: 'var(--muted)' }}>{log.station_number || '—'}</td>
                    <td>
                      {cm && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                          <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: cm.bg, color: cm.color, whiteSpace: 'nowrap' }}>
                            <Icon glyph={cm.icon} size="1em" /> Cat {cat}
                          </span>
                          <span style={{ fontSize: 11, color: 'var(--text2)' }}>#{def?.event_no}</span>
                        </div>
                      )}
                      <div style={{ fontSize: 11, color: 'var(--text)', marginTop: 2, maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {def?.name_th || def?.name_en || '—'}
                      </div>
                    </td>
                    <td style={{ fontSize: 12, color: 'var(--text2)', maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {log.issue_description || '—'}
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: 12 }}>
                        <span style={{ color: 'var(--green)', fontWeight: 700 }}>{log.qty_ok}</span>
                        <span style={{ color: 'var(--muted)' }}> / </span>
                        <span style={{ color: 'var(--red)', fontWeight: 700 }}>{log.qty_ng}</span>
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
                        {approvals.map(a => {
                          const rm = ROLE_META[a.role_key] || { color: '#aaa', bg: '' };
                          const icon = a.status === 'approved' ? '✓' : a.status === 'rejected' ? '✗' : '…';
                          return (
                            <span key={a.role_key} style={{ fontSize: 11, fontWeight: 800, padding: '2px 6px', borderRadius: 'var(--r-xs)',
                              background: a.status === 'approved' ? rm.bg : a.status === 'rejected' ? 'var(--red-dim)' : 'var(--bg3)',
                              color: a.status === 'approved' ? rm.color : a.status === 'rejected' ? 'var(--red)' : 'var(--muted)',
                              border: `1px solid ${a.status === 'approved' ? rm.color + '40' : 'transparent'}` }}>
                              <Icon glyph={icon} size="1em" /> {a.role_key}
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 'var(--r-pill)', background: sm.bg, color: sm.color }}>{tr(sm.label)}</span>
                    </td>
                    <td style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {log.profiles?.full_name || '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
    </>
  );
}
