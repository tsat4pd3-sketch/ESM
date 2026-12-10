/* 📦 StoreBoardView ของหน้า /heijunka (แยกจาก `src/pages/HeijunkaKanban.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import { useState, useMemo } from 'react';
import { lineNameCompare } from '../../utils/lineHierarchy';
import { getRoundStatus, addMinutes, roundDeliveryMin } from '../../utils/deliveryRounds';
import { storeBtn } from '../../utils/storeUi';
import MatLabel from '../../components/MatLabel';
import { tr } from '../../utils/i18n';
import { LineBoardLink, OnDemandLineBlock } from './shared';
import Icon from '../../components/Icon';

export function StoreBoardView({ rounds, deliveries, view, kanbanStd, onConfirm, confirming, onReceive, fmt, lineMap, workDate, nowMs, canOperate, wipRequests, onGoChart, onGoQueue }) {
  const [expanded, setExpanded] = useState(null);
  const { groupDemand, roundAlloc } = view;

  const confirmedSet = useMemo(() => {
    const s = new Set();
    deliveries.forEach(d => s.add(`${d.line_name}|${d.shift}|${d.round_no}`));
    return s;
  }, [deliveries]);

  const receivedMap = useMemo(() => {
    const m = {};
    deliveries.forEach(d => { m[`${d.line_name}|${d.shift}|${d.round_no}`] = d; });
    return m;
  }, [deliveries]);

  // byLine: รวมทุกกลุ่มไลน์ที่มีรอบจัดส่ง "หรือ" มี demand จริง — group sub-lines ใต้ parent
  const byLine = useMemo(() => {
    const m = {};
    rounds.forEach(r => {
      const key = lineMap?.[r.line_name]?.parent_line_name || r.line_name;
      (m[key] = m[key] || []).push(r);
    });
    Object.keys(groupDemand).forEach(g => { if (!m[g]) m[g] = []; });
    return m;
  }, [rounds, groupDemand, lineMap]);

  if (!Object.keys(byLine).length) return (
    <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
      {tr("วันนี้ยังไม่มีไลน์ที่มีแผนผลิต — ความต้องการพาร์ทจะโผล่เมื่อไลน์เปิดใบผลิต")}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, padding: 16 }}>
      {Object.keys(byLine).sort(lineNameCompare).map(lineName => {
        const lineRounds = byLine[lineName];
        const demand = groupDemand[lineName] || { parts: [], totalKanban: 0 };
        return (
          <div key={lineName}>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--amber)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 8 }}>
              {lineName}
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)' }}>
                {demand.parts.length} {tr('พาร์ท ·')} {demand.totalKanban} {tr("การ์ด (ทั้งวัน")})
              </span>
              <LineBoardLink line={lineName} />
            </div>
            {!lineRounds.length ? (
              <OnDemandLineBlock lineName={lineName} lineMap={lineMap} wipRequests={wipRequests} onGoChart={onGoChart} onGoQueue={onGoQueue} />
            ) : (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              {lineRounds.map(r => {
                const key = `${r.line_name}|${r.shift}|${r.round_no}`;
                const status = getRoundStatus(r, confirmedSet, receivedMap, workDate, nowMs);
                const alloc = roundAlloc[r.id] || { parts: [], totalKanban: 0 };
                const isConf = confirmedSet.has(key);
                const isReceived = !!receivedMap[key]?.received_status;
                const needAction = !isConf && (status.label === '⏳ กำลังเตรียม' || status.label === '🔴 ค้างส่ง');
                const finishTime = addMinutes(r.delivery_time?.slice(0, 5), roundDeliveryMin(r));
                const expandKey = `${lineName}|${r.shift}|${r.round_no}`;
                const isExpanded = expanded === expandKey;
                const confirmedBy = deliveries.find(d => d.line_name === r.line_name && d.shift === r.shift && d.round_no === r.round_no)?.confirmed_by;
                return (
                  <div key={r.id} style={{ minWidth: 200, maxWidth: 260, flexShrink: 0, background: status.bg, border: `1px solid ${status.border}`, borderRadius: 'var(--r-lg)', overflow: 'hidden', cursor: 'pointer', transition: 'transform 0.15s' }}
                    onClick={() => setExpanded(isExpanded ? null : expandKey)}
                  >
                    <div style={{ height: 4, background: status.top }} />
                    <div style={{ padding: '10px 14px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                        <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{r.shift === 'night' ? <><Icon glyph="🌙" size="1em" /></> : <><Icon glyph="☀️" size="1em" /></>} {tr('รอบ')} {r.round_no}</span>
                        <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 7px', borderRadius: 'var(--r-md)', background: 'rgba(0,0,0,0.15)', color: status.color }}>{tr(status.label)}</span>
                      </div>
                      <div style={{ fontSize: 14, fontWeight: 900, color: 'var(--text)', marginBottom: 4 }}>
                        {tr("ส่ง")} {r.delivery_time?.slice(0, 5) || '—'}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.7 }}>
                        {tr("ตัดยอด")} {r.cutoff_time?.slice(0, 5) || '—'} {tr('· เตรียม')} {r.prep_minutes || 60} {tr('น.')}<br />
                        {r.points_count || 1} {tr('จุด ×')} {r.time_per_point_min || 10} {tr('น. · เสร็จ ~')}{finishTime}
                      </div>
                      <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px solid rgba(128,128,128,0.15)', fontSize: 12 }}>
                        {alloc.parts.length} {tr('พาร์ท ·')} <span style={{ fontWeight: 900, color: 'var(--amber)' }}>{alloc.totalKanban}</span> {tr('การ์ด')} <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('(รอบนี้)')}</span>
                      </div>
                      {confirmedBy && (
                        <div style={{ fontSize: 11, color: 'var(--green)', marginTop: 4 }}>✓ {confirmedBy}</div>
                      )}
                      {canOperate && needAction && (
                        <button onClick={e => { e.stopPropagation(); onConfirm(r, alloc.parts); }} disabled={confirming === r.id}
                          style={{ marginTop: 8, width: '100%', padding: '6px 10px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 800, cursor: 'pointer', background: 'var(--green-dim)', color: 'var(--green)', border: '1px solid var(--green-line)', fontFamily: 'var(--font-body)' }}>
                          {confirming === r.id ? tr('กำลังบันทึก…') : tr('ยืนยันส่งแล้ว')}
                        </button>
                      )}
                      {canOperate && isConf && !isReceived && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 8 }} onClick={e => e.stopPropagation()}>
                          <button onClick={() => onReceive(r, alloc.parts, 'full')}
                            style={storeBtn('primary', { flex: 1, padding: '10px 6px' })}>
                            {tr('รับครบ')}
                          </button>
                          <button onClick={() => onReceive(r, alloc.parts, 'partial')}
                            style={storeBtn('secondary', { flex: 1, padding: '10px 6px', color: 'var(--amber)', borderColor: 'var(--amber-line)' })}>
                            {tr('รับไม่ครบ')}
                          </button>
                        </div>
                      )}
                      {isReceived && (
                        <div style={{ fontSize: 11, color: receivedMap[key].received_status === 'full' ? 'var(--green)' : 'var(--amber)', marginTop: 4 }}>
                          {receivedMap[key].received_status === 'full' ? '✔️' : '⚠️'} {receivedMap[key].received_by} {tr("รับของแล้ว")}
                          {receivedMap[key].received_note ? ` — ${receivedMap[key].received_note}` : ''}
                        </div>
                      )}
                    </div>
                    {isExpanded && alloc.parts.length > 0 && (
                      <div style={{ borderTop: '1px solid rgba(128,128,128,0.15)', padding: '8px 14px', maxHeight: 220, overflowY: 'auto' }}>
                        {alloc.parts.map(p => {
                          const per = kanbanStd[p.mat_no];
                          return (
                            <div key={p.mat_no} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '4px 0', borderBottom: '1px solid rgba(128,128,128,0.1)', fontSize: 11 }}>
                              <div style={{ overflow: 'hidden' }}>
                                {/* ลำดับ Part No. → ชื่องาน → MAT (UI §6.21) */}
                                <MatLabel mat={p.mat_no} name={p.part_name} size={11} style={{ maxWidth: 150 }} />
                              </div>
                              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                <div style={{ fontWeight: 800, color: p.netTotal > 0 ? 'var(--amber)' : 'var(--green)' }}>
                                  {p.netTotal <= 0 ? tr("✓ stock พอ") : per ? `${p.cards} ${tr("ใบ")}` : `${fmt(p.netTotal)} ${p.uom}`}
                                </div>
                                <div style={{ color: 'var(--muted)', fontSize: 11 }}>{tr('ต้องใช้')} {fmt(p.qty)}{p.netTotal > 0 && p.netTotal !== p.qty ? ` · NET ${fmt(p.netTotal)}` : ''}</div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
