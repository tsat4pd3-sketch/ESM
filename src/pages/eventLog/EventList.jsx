/* 📦 รายการเหตุการณ์ (EventList) ของหน้า /event-log (แยกจาก `src/pages/EventLog.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ของร่วมอยู่ `./shared.jsx` · หน้าหลักอยู่ที่ไฟล์เดิม */
import { useState } from 'react';
import { toast } from '../../components/Toast';
import { fmtDate } from '../../utils/dateFormat';
import { toneOf, statusColor, toneInk } from '../../utils/statusTone';
import FilterBar from '../../components/FilterBar';
import SearchInput from '../../components/SearchInput';
import Segmented from '../../components/Segmented';
import { ALL } from '../../utils/filterLabels';
import { tr } from '../../utils/i18n';
import { exportExcel, exportPDF } from './exportEventLog';
import { CAT_META, ROLE_META, STATUS_META, calcDuration, getApprovedAt } from './shared';
import Icon from '../../components/Icon';

/* ─── Event List ─────────────────────────────────────────────── */
export function EventList({ logs, loading, onSelect, role, eventDefs }) {
  const [filterCat, setFilterCat] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [q, setQ] = useState('');   // 🔍 21/12 ค้นไลน์ / Station / Event / Issue / ผู้บันทึก

  /* ช่วงวันที่อยู่ที่ `<TimeRangeBar>` ของหน้าแม่ (11/12) — `logs` ที่ส่งมาถูกตัดช่วงฝั่ง DB แล้ว
     ห้ามกลับไปมีช่องวันที่ชุดที่ 2 ในการ์ด (2 ตัวกรองวันที่ = คนงงว่าตัวไหนคุม) */
  const filtered = logs.filter(l => {
    const cat = l.cqi15_event_definitions?.category;
    if (filterCat !== 'all' && cat !== filterCat) return false;
    if (filterStatus !== 'all' && l.overall_status !== filterStatus) return false;
    const k = q.trim().toLowerCase();
    if (k && ![l.line_name, l.station_number, l.cqi15_event_definitions?.name_th, l.cqi15_event_definitions?.name_en, l.issue_description, l.profiles?.full_name]
      .some(v => String(v ?? '').toLowerCase().includes(k))) return false;
    return true;
  });

  /* ── Stats ── 20/10: ย้ายมาอยู่ "ใต้แถบกรอง" ตาม UI-STANDARD §2.1 — และนับจาก `filtered`
     เดิมแถวนี้อยู่เหนือแถบกรองบนหน้าแม่ แล้วนับจาก `logs` ทั้งก้อน ⇒ ป้าย "ในช่วงที่กรองอยู่"
     ไม่จริง (กรองหมวด C เหลือ 1 ใบ การ์ด "ทั้งหมด" ยังขึ้น 15) = จอโกหก */
  const stats = {
    total: filtered.length,
    pending: filtered.filter(l => l.overall_status === 'pending' || l.overall_status === 'in_progress').length,
    approved: filtered.filter(l => l.overall_status === 'approved').length,
    catC: filtered.filter(l => l.cqi15_event_definitions?.category === 'C').length,
  };

  return (
    <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
      {/* Filters — UI-STANDARD 2026-09-24: FilterBar (bare ในหัวการ์ด) · หมวด 4 ตัวเลือก = Segmented */}
      <FilterBar bare style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
        <span className="filter-label">{tr('กรอง:')}</span>
        {/* Category */}
        <Segmented value={filterCat} onChange={setFilterCat} label={tr('หมวด')}
          options={[{ value: 'all', label: ALL.category }, ...['A', 'B', 'C'].map(c => ({ value: c, label: `Cat ${c}` }))]} />
        {/* Status */}
        <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)}>
          <option value="all">{tr(ALL.status)}</option>
          <option value="pending">{tr('รอดำเนินการ')}</option>
          <option value="in_progress">{tr('กำลังดำเนินการ')}</option>
          <option value="approved">{tr('อนุมัติแล้ว')}</option>
          <option value="rejected">{tr('ปฏิเสธ')}</option>
        </select>
        <SearchInput value={q} onChange={setQ} fields={tr('ไลน์ / Station / Event / Issue / ผู้บันทึก')} grow={false} />
        <span className="spacer" />
        <span className="filter-count">{filtered.length} {tr('รายการ')}</span>
        {filtered.length > 0 && (
          <>
            <button
              onClick={() => { exportExcel(filtered).catch(e => toast.error((tr('ทำไฟล์ Excel ไม่สำเร็จ') + ': ') + (e?.message || e))); }}
              title={tr('ส่งออก Excel')}
              style={{ padding: '4px 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--green)40', background: 'var(--green-dim)', color: 'var(--green)', fontSize: 11, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              {tr('ส่งออก Excel')}
            </button>
            <button
              onClick={() => exportPDF(filtered)}
              title={tr('ส่งออก PDF / พิมพ์')}
              style={{ padding: '4px 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--blue)40', background: 'var(--blue-dim)', color: 'var(--blue)', fontSize: 11, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap' }}>
              {tr('ส่งออก PDF')}
            </button>
          </>
        )}
      </FilterBar>

      {/* KPI row — 24/09 (ก้อน E ของ De-AI UI · UI §6.17 + §6.18)
          🚦 เดิม 4 ใบทาสีประจำใบ: น้ำเงิน/ส้ม/เขียว/แดง ⇒ ปนกัน 2 ความหมายในแถวเดียว
             ที่แย่ที่สุดคือ "อนุมัติแล้ว" **เขียวตายตัว** — 0 จาก 14 ใบก็ยังเขียว ทั้งที่แปลว่ายังไม่มีใครอนุมัติเลย
             และ "Cat C (ฉุกเฉิน)" แดงตายตัวทั้งที่ 0 ใบ = ข่าวดี
          📏 3 ใบหลังเป็น **ส่วนหนึ่งของ "ทั้งหมด"** ไม่ใช่ KPI คนละตัว ⇒ ต้องบอกสัดส่วนของยอดรวม
             และ "ทั้งหมด" เป็นตัวหาร จึงเป็นใบพระเอกของแถว */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px,1fr))', gap: 12, padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
        {[
          { label: tr("ทั้งหมด"), value: stats.total, tone: 'none', primary: true,
            sub: `${tr("ใบ CQI-15 ในช่วงที่กรองอยู่")}` },
          // คิวรออนุมัติ = เหลือง ไม่ใช่แดง (งานยังเดินอยู่) — ให้ตรงกับการ์ด 4M บนหน้าแรก
          { label: tr("รออนุมัติ"), value: stats.pending, tone: toneOf({ value: stats.pending, zeroIsGood: true, over: 'warn' }) },
          // จำนวนที่อนุมัติแล้ว = ข้อเท็จจริง ไม่มีเป้า ⇒ เทา (ห้ามเขียวตายตัว)
          { label: tr("อนุมัติแล้ว"), value: stats.approved, tone: 'none' },
          // Cat C = เหตุฉุกเฉิน · 0 = ดีจริง · มีเมื่อไหร่ = แดงจริง
          { label: tr("Cat C (ฉุกเฉิน)"), value: stats.catC, tone: toneOf({ value: stats.catC, zeroIsGood: true }) },
        ].map(k => (
          <div key={k.label} className="card"
            style={{ borderTop: `3px solid ${statusColor(k.tone)}`, padding: '14px 18px',
              gridColumn: k.primary ? 'span 2' : 'auto' }}>
            <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{tr(k.label)}</div>
            <div style={{ fontSize: k.primary ? 44 : 30, fontWeight: 800, fontFamily: 'var(--font-display)', color: toneInk(k.tone), lineHeight: 1.2, marginTop: 4 }}>
              {k.value}<span style={{ fontSize: k.primary ? 17 : 13, fontWeight: 500, color: 'var(--text2)', marginLeft: 4 }}>{tr('ใบ')}</span>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 3 }}>
              {k.sub ?? (stats.total > 0 ? `${Math.round(k.value / stats.total * 100)}% ${tr("ของ")} ${stats.total} ${tr("ใบ")}` : tr("ยังไม่มีใบในช่วงนี้"))}
            </div>
          </div>
        ))}
      </div>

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
          <table className="rec-list">{/* 🗂️ 21/12 ตารางมาตรฐาน (UI §6.25) · แถวกด/Enter เปิดใบ */}
            <thead>
              <tr>
                <th>{tr('วันที่ / เวลา')}</th>
                <th>{tr('ไลน์')}</th>
                <th>Station</th>
                <th>Event</th>
                <th>Issue</th>
                <th style={{ textAlign: 'center' }}>Qty OK/NG</th>
                <th>Approval</th>
                <th>{tr('สถานะ')}</th>
                <th>{tr('ผู้บันทึก')}</th>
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
  );
}
