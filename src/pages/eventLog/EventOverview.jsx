/* 📊 แท็บ "ภาพรวม" ของ /event-log (24/12 · ui-standard §4 · UI-CONVENTIONS §6.69) — ดูอย่างเดียว
   การ์ดตัวเลข + ใบที่ยังรออนุมัติ · `logs` = ชุดเดียวกับแท็บรายการ (ช่วงเวลาอยู่ที่ `<TimeRangeBar>` ของหน้าแม่) */
import StdFilterBar from '../../components/StdFilterBar';
import StdOverview from '../../components/StdOverview';
import RowFold from '../../components/RowFold';
import { RegTable, regTh, regTd, regIconBtn } from '../../components/RegistryTable';
import { fmtDate } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { STATUS_META } from './shared';

export function EventOverview({ logs, loading, onOpen }) {
  // สถานะที่ไม่รู้จัก/ว่าง จอโชว์เป็น "รอดำเนินการ" ⇒ นับเป็นรอด้วย ตัวเลขจะได้ตรงกับที่เห็นในตาราง
  const waiting = logs.filter(l => l.overall_status !== 'approved' && l.overall_status !== 'rejected');
  const approved = logs.filter(l => l.overall_status === 'approved').length;
  const catC = logs.filter(l => l.cqi15_event_definitions?.category === 'C').length;
  const pct = (n) => (logs.length ? `${Math.round(n / logs.length * 100)}% ${tr('ของทั้งหมด')}` : tr('ยังไม่มีใบในช่วงนี้'));
  const val = (n) => (loading ? null : n);
  const tiles = [
    { label: 'ใบทั้งหมดในช่วงนี้', value: val(logs.length), unit: tr('ใบ') },
    // คิวรออนุมัติ = เหลือง ไม่ใช่แดง (งานยังเดินอยู่)
    { label: 'รออนุมัติ', value: val(waiting.length), unit: tr('ใบ'), note: pct(waiting.length), tone: waiting.length ? 'warn' : undefined },
    { label: 'อนุมัติแล้ว', value: val(approved), unit: tr('ใบ'), note: pct(approved) },
    { label: 'Cat C (ฉุกเฉิน)', value: val(catC), unit: tr('ใบ'), note: pct(catC), tone: catC ? 'bad' : undefined },
  ];
  return (
    <>
      <StdFilterBar crumbs={[{ label: 'ภาพรวม' }]} />
      <StdOverview tiles={tiles} heading={tr('ใบที่รออนุมัติ')}>
        <RegTable cards sortable minWidth={760}>
          <thead><tr>
            <th style={regTh}>{tr('วันที่')}</th>
            <th style={regTh}>{tr('ไลน์')}</th>
            <th style={regTh}>Event</th>
            <th style={regTh}>{tr('รอใครอนุมัติ')}</th>
            <th style={regTh}>{tr('สถานะ')}</th>
            <th style={regTh}></th>
          </tr></thead>
          <tbody>
            <RowFold rows={waiting} max={50} unit={tr('ใบ')} colSpan={6}>{l => {
              const def = l.cqi15_event_definitions;
              const who = (l.cqi15_event_approvals || []).filter(a => a.status === 'pending').map(a => a.role_key).join(', ');
              const sm = STATUS_META[l.overall_status] || STATUS_META.pending;
              return (
                <tr key={l.id}>
                  <td style={{ ...regTd, whiteSpace: 'nowrap' }}>{fmtDate(l.work_date)}</td>
                  <td style={{ ...regTd, fontWeight: 600 }}>{l.line_name || '—'}</td>
                  <td style={regTd}>{def?.category ? `Cat ${def.category} · ` : ''}{def?.name_th || def?.name_en || '—'}</td>
                  <td style={regTd}>{who || '—'}</td>
                  <td style={{ ...regTd, color: 'var(--amber)', fontWeight: 600 }}>{tr(sm.label)}</td>
                  <td style={{ ...regTd, whiteSpace: 'nowrap', textAlign: 'right' }}>
                    <button type="button" className="tbtn" style={{ ...regIconBtn, whiteSpace: 'nowrap' }} onClick={() => onOpen(l)}>{tr('เปิดใบ')} ›</button>
                  </td>
                </tr>
              );
            }}</RowFold>
            {!waiting.length && (
              <tr><td colSpan={6} style={{ ...regTd, textAlign: 'center', color: 'var(--muted)', padding: 24 }}>
                {loading ? tr('กำลังโหลด...') : tr('ไม่มีใบที่รออนุมัติในช่วงนี้')}
              </td></tr>
            )}
          </tbody>
        </RegTable>
      </StdOverview>
    </>
  );
}
