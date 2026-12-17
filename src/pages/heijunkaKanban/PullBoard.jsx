/* 📦 PullBoard ของหน้า /heijunka (แยกจาก `src/pages/HeijunkaKanban.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import { useMemo } from 'react';
import { matColor } from '../../utils/matPrefix';
import { groupAccumulator } from '../../utils/pullAccumulator';
import { storeBtn } from '../../utils/storeUi';
import { tr } from '../../utils/i18n';
import { AccumulatorGroups, LOT_STATUS, ReleaseDueSection } from './shared';
import BusyButton from '../../components/BusyButton';

export function PullBoard({ lotRequests, rawRequests, accumulator, lotSizeMap, releaseDue, busy, onAdvanceLot, onIssueRaw, onReorder, fmt, canOperate }) {
  const accGroups = useMemo(() => groupAccumulator(accumulator, lotSizeMap), [accumulator, lotSizeMap]);

  const rawByLot = useMemo(() => {
    const m = {};
    rawRequests.forEach(r => { (m[r.lot_request_id] = m[r.lot_request_id] || []).push(r); });
    return m;
  }, [rawRequests]);

  // จัดกลุ่มใบสั่งผลิตตามไลน์ผลิต + เรียงตามคิว (seq_no น้อยก่อน, ไม่มี seq ไปท้าย แล้วเรียงตามเวลา)
  const lotsByLine = useMemo(() => {
    const m = {};
    lotRequests.forEach(l => { const k = l.source_line || tr('— ไม่ระบุไลน์ (ของซื้อ) —'); (m[k] = m[k] || []).push(l); });
    Object.values(m).forEach(arr => arr.sort((a, b) => {
      const sa = a.seq_no == null ? Infinity : a.seq_no, sb = b.seq_no == null ? Infinity : b.seq_no;
      if (sa !== sb) return sa - sb;
      return new Date(a.created_at) - new Date(b.created_at);
    }));
    return m;
  }, [lotRequests]);

  const Section = ({ title, children }) => (
    <div style={{ marginBottom: 22 }}>
      <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', marginBottom: 10, fontFamily: 'var(--font-display)' }}>{title}</div>
      {children}
    </div>
  );

  return (
    <div style={{ padding: 16 }}>
      {/* ⓪ ถึงจุดต้องปล่อยคัมบัง — มองจาก "ยอดคงเหลือเทียบ min" ตรงๆ (26/10 · feedback สโตร์)
          🔴 คนละชั้นกับ ① / ② ซึ่งมาจากความต้องการ (ปิดใบ FG → ระเบิด BOM → สะสมครบล็อต)
             ⇒ ของที่ใกล้หมดแต่ยังไม่มีใครสั่ง FG รอบใหม่ **ไม่เคยโผล่ใน ① / ② เลย**
             (วัด 26/10: kanban_standards 458 แถว แต่ 250 แถวไม่ได้ตั้ง lot_size = ไม่มีวันออกใบ) */}
      <ReleaseDueSection due={releaseDue} fmt={fmt} />

      {/* ① ตัวสะสม demand — จัดกลุ่มตาม "ต้องทำอะไรต่อ" ไม่ใช่กองรวมเรียงตามจำนวน
          (30/09 · user: "หน้านี้พังมาก" — เดิม 98 การ์ดปูเต็มจอ ดันแผง ② ตกใต้จอ
           และของที่ครบล็อตจริง 3 ใบกระจายอยู่กลางกำแพง หาไม่เจอ) */}
      <Section title={tr('① ตัวสะสม Demand (รอครบล็อต)')}>
        {accumulator.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่มี demand สะสม')}</div>
        ) : (
          <AccumulatorGroups groups={accGroups} fmt={fmt} />
        )}
      </Section>

      {/* ② ใบสั่งผลิตล็อต + ใบเบิกวัตถุดิบ — จัดกลุ่มตามไลน์ + เรียงคิวผลิต */}
      <Section title={tr('② ใบสั่งผลิตล็อต + คิวผลิต (Production Child part)')}>
        {lotRequests.length === 0 ? (
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่มีใบสั่งผลิต — demand สะสมยังไม่ครบล็อต')}</div>
        ) : Object.keys(lotsByLine).sort().map(lineName => {
          const lineLots = lotsByLine[lineName];
          // คิวที่ยังไม่เสร็จ ใช้สำหรับเรียงลำดับ
          const queue = lineLots.filter(l => l.status !== 'done');
          return (
            <div key={lineName} style={{ marginBottom: 16 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--blue)', marginBottom: 8 }}>{lineName} <span style={{ color: 'var(--muted)', fontWeight: 600 }}>{tr('· คิว')} {queue.length}</span></div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(290px, 100%), 1fr))', gap: 12 }}>
                {lineLots.map(lot => {
                  const st = LOT_STATUS[lot.status] || tr(LOT_STATUS.pending);
                  const raws = rawByLot[lot.id] || [];
                  const qIdx = queue.findIndex(l => l.id === lot.id);
                  const canReorder = canOperate && lot.status !== 'done' && queue.length > 1;
                  return (
                    <div key={lot.id} style={{ background: st.bg, border: `1px solid ${st.border}`, borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
                      <div style={{ padding: '10px 14px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            {qIdx >= 0 && (
                              <span style={{ fontSize: 12, fontWeight: 900, color: '#7c3aed', background: 'rgba(124,58,237,0.12)', borderRadius: 'var(--r-md)', padding: '1px 7px' }}>#{qIdx + 1}</span>
                            )}
                            <span style={{ fontFamily: 'monospace', fontWeight: 800, color: matColor(lot.child_mat_no) }}>{lot.child_mat_no}</span>
                          </div>
                          <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 'var(--r-md)', background: 'rgba(0,0,0,0.12)', color: st.color }}>{tr(st.label)}</span>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{lot.part_name || ''}</div>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 8 }}>
                          <span style={{ fontSize: 20, fontWeight: 900, color: 'var(--text)' }}>{fmt(lot.lot_qty)} <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ชิ้น/ล็อต')}</span></span>
                          {canReorder && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <BusyButton bare className="tbtn" onClick={() => onReorder(queue, lot, 'up')} disabled={busy === lot.id || qIdx === 0}
                                style={{ minWidth: 36, minHeight: 36, padding: '4px 8px', borderRadius: 'var(--radius)', cursor: qIdx === 0 ? 'default' : 'pointer', fontSize: 13, fontWeight: 800, background: 'var(--bg2-surf)', color: qIdx === 0 ? 'var(--border2)' : 'var(--text)', border: '1px solid var(--border2)' }}>▲</BusyButton>
                              <BusyButton bare className="tbtn" onClick={() => onReorder(queue, lot, 'down')} disabled={busy === lot.id || qIdx === queue.length - 1}
                                style={{ minWidth: 36, minHeight: 36, padding: '4px 8px', borderRadius: 'var(--radius)', cursor: qIdx === queue.length - 1 ? 'default' : 'pointer', fontSize: 13, fontWeight: 800, background: 'var(--bg2-surf)', color: qIdx === queue.length - 1 ? 'var(--border2)' : 'var(--text)', border: '1px solid var(--border2)' }}>▼</BusyButton>
                            </div>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                          {lot.work_date || ''}{lot.source_prod_no ? ` · ${tr("จาก")} FG ${lot.source_prod_no}` : ''}
                        </div>
                        {canOperate && st.next && (
                          <BusyButton bare onClick={() => onAdvanceLot(lot, st.next)} disabled={busy === lot.id}
                            style={storeBtn('primary', { marginTop: 8, width: '100%' })}>
                            {st.nextLabel}
                          </BusyButton>
                        )}
                      </div>
                      {raws.length > 0 && (
                        <div style={{ borderTop: '1px solid rgba(128,128,128,0.15)', padding: '8px 14px', background: 'rgba(0,0,0,0.06)' }}>
                          <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--muted)', marginBottom: 6 }}>{tr('ใบเบิกวัตถุดิบ (Store Raw)')}</div>
                          {raws.map(r => {
                            const issued = r.status === 'issued';
                            return (
                              <div key={r.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0', fontSize: 11 }}>
                                <div>
                                  <span style={{ fontFamily: 'monospace', fontWeight: 700, color: matColor(r.raw_mat_no) }}>{r.raw_mat_no}</span>
                                  <span style={{ color: 'var(--muted)', marginLeft: 6 }}>{fmt(r.qty)}</span>
                                </div>
                                {issued
                                  ? <span style={{ fontSize: 11, color: 'var(--green)', fontWeight: 700 }}>{tr('✔ จ่ายแล้ว')}</span>
                                  : canOperate
                                    ? <BusyButton bare onClick={() => onIssueRaw(r)} busy={busy === r.id} busyLabel={tr('กำลังบันทึก…')}
                                        style={storeBtn('primary', { padding: '8px 18px', fontSize: 13 })}>
                                        {tr('จ่าย')}
                                      </BusyButton>
                                    : null}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </Section>
    </div>
  );
}
