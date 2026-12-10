/* 📦 DeliveryBoards ของหน้า /heijunka (แยกจาก `src/pages/HeijunkaKanban.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import { useState, useMemo } from 'react';
import { lineNameCompare } from '../../utils/lineHierarchy';
import useIsMobile from '../../utils/useIsMobile';
import { dayFrameMs, timeStrToMs, roundDeliveryMin, getRoundStatus } from '../../utils/deliveryRounds';
import { storeBtn } from '../../utils/storeUi';
import { halfDayBreakIntervals, halfDayBreakBands, breakBandTitle } from '../../utils/oee';
import { tr } from '../../utils/i18n';
import { tint } from '../../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { LineBoardLink, card, chip } from './shared';
import Icon from '../../components/Icon';

/* ─── Delivery Timeline Board — 24h heijunka-style view of delivery rounds ── */
export function DeliveryTimelineBoard({ rounds, deliveries, view, kanbanStd, fmt, lineMap, workDate, breakPolicies, nowMs }) {
  const [expanded, setExpanded] = useState(null);
  const { groupDemand, roundAlloc } = view;
  const HOURS  = [8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,0,1,2,3,4,5,6,7];
  // มือถือ ≤768px: บอร์ดครึ่งวัน (12 ชม.) เลื่อนแนวนอนได้ + ป้ายซ้าย sticky (desktop เต็มจอเดียวเหมือนเดิม)
  const isMobile = useIsMobile();
  const LEFT_W = isMobile ? 96 : 130;
  const stickyL = (bg) => isMobile ? { position: 'sticky', left: 0, zIndex: 6, background: bg } : null; // z6 เหนือ playhead
  // ยึด grid กับ workDate ที่เลือก (ไม่ใช่วันปฏิทินปัจจุบัน) — ช่วง 00:00–07:59 กะดึกยังอยู่ในกรอบวันงานเดิม
  const gridStartMs = dayFrameMs(workDate).startMs;
  const pctPerMs = 100 / (12 * 3600000);
  const HALVES = [
    { key: 'am', hours: HOURS.slice(0, 12), startMs: gridStartMs },
    { key: 'pm', hours: HOURS.slice(12), startMs: gridStartMs + 12 * 3600000 },
  ];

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
  // รวมไลน์ที่มี demand จริงแต่ยังไม่ตั้งรอบจัดส่งเข้ามาด้วย กันหายไปจากบอร์ด — group sub-lines ใต้ parent
  const byLine = useMemo(() => {
    const m = {};
    rounds.forEach(r => {
      const key = lineMap?.[r.line_name]?.parent_line_name || r.line_name;
      (m[key] = m[key] || []).push(r);
    });
    Object.keys(groupDemand).forEach(g => { if (!m[g]) m[g] = []; });
    return m;
  }, [rounds, groupDemand, lineMap]);

  const timeToMs = (t) => timeStrToMs(workDate, t);

  if (!Object.keys(byLine).length) return (
    <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
      {tr("วันนี้ยังไม่มีไลน์ที่มีแผนผลิต — ไลน์ที่ส่งตามคำขอ (ไม่ใช้รอบ) ดูเวลาที่จะขาดของได้ที่")} <Icon glyph="🕐" size="1em" /> Store Time Chart
    </div>
  );

  const hourHeader = (hours, halfStartMs) => (
    <div style={{ display: 'flex', borderBottom: '1px solid var(--border2)', background: 'var(--bg2)', position: 'relative' }}>
      <div style={{ width: LEFT_W, flexShrink: 0, borderRight: '1px solid var(--border2)', padding: '4px 8px', fontSize: 11, fontWeight: 700, color: 'var(--muted)', ...stickyL('var(--bg2)') }}>{tr('รอบจัดส่ง')}</div>
      {hours.map((h, i) => {
        const slotMs = halfStartMs + i * 3600000;
        const isNow = nowMs >= slotMs && nowMs < slotMs + 3600000;
        const isShiftBound = h === 8 || h === 20;
        return (
          <div key={i} style={{
            flex: 1, minWidth: 0, textAlign: 'center', fontSize: 11,
            fontWeight: isNow ? 800 : isShiftBound ? 600 : 400,
            color: isNow ? 'var(--blue)' : isShiftBound ? 'var(--text2)' : 'var(--muted)',
            padding: '4px 0', lineHeight: 1,
            borderRight: `1px solid ${isShiftBound ? 'var(--border2)' : 'var(--border)'}`,
            background: isNow ? 'var(--blue-dim)' : 'transparent',
          }}>
            {String(h).padStart(2,'0')}:00
          </div>
        );
      })}
      {/* ป้ายเวลาปัจจุบัน ลอยตรงตำแหน่ง playhead */}
      {nowMs >= halfStartMs && nowMs < halfStartMs + 12 * 3600000 && (() => {
        const t = new Date(nowMs);
        return (
          <div className="now-chip" style={{ left: `calc(${LEFT_W}px + (100% - ${LEFT_W}px) * ${(nowMs - halfStartMs) / (12 * 3600000)})` }}>
            ⏱ {String(t.getHours()).padStart(2, '0')}:{String(t.getMinutes()).padStart(2, '0')}
          </div>
        );
      })()}
    </div>
  );

  // ช่วง break_policies ที่ตรงกับ half นี้ (เป็น [startMs, endMs]) — ใช้ทั้งวาดแถบและกันรอบจัดส่งวางทับเวลาพัก
  /* 🔴 ผ่าน halfDayBreakIntervals (utils/oee.js) ที่เดียว — กรอง process/ot_scope เหมือนสูตร OEE (QC 05/10)
     🏭 **ต้องส่ง `lineName` เสมอ** (`break_line_rules` · 20/10) — ไม่ส่ง = ไลน์ที่ตั้งพักเองกลับไปใช้ค่ากลางเงียบๆ */
  const getBreakIntervals = (half, lineName = null) => halfDayBreakIntervals({ policies: breakPolicies, half, lineName });
  // แถบที่ติดป้ายมาด้วย (ชื่อพัก + ไลน์นี้ตั้งเองกี่นาที) — ใช้ตอนวาดเงา ห้ามจับคู่นโยบายจากเวลาเอง
  const getBreakBands = (half, lineName = null) => halfDayBreakBands({ policies: breakPolicies, half, lineName });

  /* รอบที่ "ตกอยู่ในครึ่งวันนี้" — ใช้ทั้งวาดบล็อกและนับเลขบนป้ายซ้าย (ต้องเป็นชุดเดียวกันเสมอ
     ไม่งั้นป้ายบอก 3 รอบ แต่แถวว่างเปล่า = จอขัดกันเอง) */
  const roundsInHalf = (lineRounds, half) => lineRounds.map(r => {
    const startMs = timeToMs((r.delivery_time || '').slice(0, 5));
    if (startMs == null) return null;
    const endMs = startMs + roundDeliveryMin(r) * 60000;
    if (endMs <= half.startMs || startMs >= half.startMs + 12 * 3600000) return null;
    return { r, startMs, endMs };
  }).filter(Boolean).sort((a, b) => a.startMs - b.startMs);

  /* ⚠️⚠️ กฎเหล็ก — บล็อกต้องอยู่ที่ "เวลาส่งจริง" เสมอ ห้ามขยับ (user 2026-08-26 "เช็คเรื่องเวลาที เราว่าไม่น่าใช่")
     เดิมโค้ดนี้ขยับบล็อก 2 ชั้น: (1) ต่อคิวไม่ให้ทับรอบก่อนหน้า `max(start, queueEnd)`
     (2) วนหนีช่วงเวลาพัก `while (overlap) realStart = breakEnd`
     ⇒ รอบที่ตั้งไว้ 17:30 ถูกวาดที่ 18:00 (ปลายช่วงพัก 17:10-18:00) ขณะที่ tooltip ยังเขียน "ส่ง 17:30"
        = **ชาร์ตเวลาที่โกหกเรื่องเวลา** ซึ่งเป็นหน้าที่เดียวของมัน
     รอบจัดส่งคือ "นัดหมาย" ไม่ใช่คิวงานที่เลื่อนได้ — ชนเวลาพัก = ข้อมูลที่หัวหน้าต้องเห็นแล้วไปขยับเวลาเอง
     ไม่ใช่สิ่งที่จอควรซ่อนด้วยการเลื่อนบล็อก · ตอนนี้ชนแล้วติด ⚠ ไว้บนบล็อก + บอกใน tooltip
     **ห้ามเอา queue/break push กลับมาไม่ว่ากรณีใด** */
  const renderTimeline = (lineRounds, half, rowKey, lineName = null) => (
    <div key={rowKey} style={{ flex: 1, position: 'relative', display: 'flex' }}>
      {half.hours.map((h, i) => {
        const slotMs = half.startMs + i * 3600000;
        const isNow = nowMs >= slotMs && nowMs < slotMs + 3600000;
        const isShiftBound = h === 8 || h === 20;
        return <div key={i} style={{ flex: 1, minWidth: 0, height: '100%', borderRight: `1px solid ${isShiftBound ? 'var(--border2)' : 'var(--border)'}`, background: isNow ? 'var(--blue-dim)' : 'transparent' }} />;
      })}
      {(() => {
        /* 🏭 แถบพัก "ของไลน์แถวนี้" (break_line_rules · 20/10) · ชื่อพักมาจาก band.policies
           **ห้ามจับคู่จากเวลาเอง** — พัก anchor='shift_end' มี start_time = null
           ⇒ เดิมจับไม่ติด tooltip เขียน "undefined" */
        const bands = getBreakBands(half, lineName);
        return bands.map((band, pi) => {
          const { s: bs, e: be } = band;
          const leftPct = Math.max(0, (bs - half.startMs) * pctPerMs);
          const widthPct = Math.min(100 - leftPct, (be - bs) * pctPerMs);
          if (widthPct <= 0) return null;
          return (
            <div key={`brk-${pi}`} title={`${breakBandTitle(band, lineName)} — ${tr("ไลน์ไม่รองรับ")} KANBAN`}
              style={{
                position: 'absolute', top: 0, bottom: 0, left: `${leftPct}%`, width: `${widthPct}%`,
                background: 'repeating-linear-gradient(45deg, rgba(148,163,184,0.18) 0px, rgba(148,163,184,0.18) 4px, transparent 4px, transparent 8px)',
                borderLeft: '1px dashed rgba(148,163,184,0.6)', borderRight: '1px dashed rgba(148,163,184,0.6)',
                zIndex: 0, pointerEvents: 'none',
              }}
            />
          );
        });
      })()}
      {(() => {
        const MIN_W_PCT = 1.5;
        const breaks = getBreakIntervals(half, lineName);
        return roundsInHalf(lineRounds, half).map(({ r, startMs, endMs }) => {
          const leftPct = Math.max(0, (startMs - half.startMs) * pctPerMs);
          if (leftPct >= 100) return null;
          const rightPct = Math.min(100, (endMs - half.startMs) * pctPerMs);
          const widthPct = Math.max(MIN_W_PCT, rightPct - leftPct);
          // ชนเวลาพัก = แจ้งให้เห็น ไม่เลื่อนบล็อกหนี (ดูกฎเหล็กด้านบน)
          const hitBreak = breaks.some(([bs, be]) => startMs < be && endMs > bs);
          const status = getRoundStatus(r, confirmedSet, receivedMap, workDate, nowMs);
          const cards = roundAlloc[r.id]?.totalKanban || 0;
          const hhmm = (r.delivery_time || '').slice(0, 5);
          const expandKey = `${r.line_name}|${r.shift}|${r.round_no}`;
          return (
            <div key={r.id} title={`${tr("รอบ")} ${r.round_no} (${r.shift === 'night' ? tr('กะดึก') : tr('กะเช้า')}) · ${tr("ส่ง")} ${hhmm} · ${cards} ${tr("การ์ด")} · ${status.label}${hitBreak ? tr(' · ⚠ เวลาส่งตรงกับช่วงพัก — ไลน์ไม่รับของ ควรขยับเวลารอบ') : ''}`}
              onClick={() => setExpanded(expanded === expandKey ? null : expandKey)}
              style={{
                position: 'absolute', top: 4, bottom: 4, left: `${leftPct}%`, width: `${widthPct}%`, minWidth: 46,
                background: `${tint(status.top, 'dim')}`, border: `1.5px solid ${hitBreak ? 'var(--amber)' : `${tint(status.top, 'line')}`}`,
                borderRadius: 4, overflow: 'hidden', cursor: 'pointer', zIndex: 1,
                display: 'flex', flexDirection: 'column', justifyContent: 'center', padding: '0 3px',
              }}>
              {/* ⚠️ ต้องพิมพ์ "เวลาส่งจริง" บนบล็อกเสมอ — จอกับข้อมูลจะได้ไม่มีทางเถียงกันเงียบๆ อีก */}
              <div style={{ fontSize: 11, fontWeight: 800, color: status.top, lineHeight: 1.1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {hitBreak ? '⚠' : <><Icon glyph="🎴" size="1em" /></>}{hhmm}{cards > 0 ? ` · ${cards}${tr("ใบ")}` : ''}
              </div>
            </div>
          );
        });
      })()}
      {/* Now marker — playhead ชมพูเรืองแสง (สีไม่ซ้ำสถานะใดบนบอร์ด) */}
      {nowMs >= half.startMs && nowMs < half.startMs + 12 * 3600000 && (
        <div className="now-line" style={{ left: `${(nowMs - half.startMs) * pctPerMs}%` }} />
      )}
    </div>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16, padding: 16 }}>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', padding: '6px 10px', background: 'var(--bg2-surf)', borderRadius: 'var(--r-md)', border: '1px solid var(--border2)' }}>
        {[
          { c: 'var(--border2)', icon: '⬜', label: tr("รอ") },
          { c: 'var(--blue)', icon: '⏳', label: tr("กำลังเตรียม / ส่งแล้วรอรับ") },
          { c: 'var(--green)', icon: '✔️', label: tr("รับครบแล้ว") },
          { c: 'var(--amber)', icon: '⚠️', label: tr("รับไม่ครบ") },
          { c: 'var(--red)', icon: '🔴', label: tr("ค้างส่ง") },
        ].map(item => (
          <div key={item.label} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 18, height: 18, borderRadius: 'var(--r-xs)', background: `${tint(item.c, 'dim')}`, border: `1.5px solid ${tint(item.c, 'line')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, flexShrink: 0 }}><Icon glyph={item.icon} size="1em" /></span>
            <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>{tr(item.label)}</span>
          </div>
        ))}
      </div>
      {Object.keys(byLine).sort(lineNameCompare).map(lineName => {
        const lineRounds = byLine[lineName];
        const demand = groupDemand[lineName] || { parts: [], totalKanban: 0 };
        return (
          <div key={lineName} style={{ border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
            <div style={{ padding: '8px 14px', background: 'var(--bg2)', borderBottom: '1px solid var(--border2)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--amber)', display: 'inline-flex', alignItems: 'center', gap: 8 }}>{lineName} <LineBoardLink line={lineName} /></span>
              <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}>{demand.parts.length} {tr('พาร์ท ·')} {demand.totalKanban} {tr('การ์ด (ทั้งวัน)')}</span>
            </div>
            <div style={isMobile ? { overflowX: 'auto', WebkitOverflowScrolling: 'touch' } : undefined}>
            <div style={isMobile ? { minWidth: 620 } : undefined}>
            {HALVES.map(half => {
              /* ⚠️ ป้ายซ้ายต้องนับ "รอบในครึ่งวันนี้" ไม่ใช่ทั้งวัน — เดิมเขียน {lineRounds.length} รอบ
                 ทำให้แถวกะดึกขึ้น "3 รอบ" ทั้งที่ว่างเปล่า (ทั้งระบบยังไม่มีรอบกะดึกเลยสักรอบ)
                 คนอ่านแล้วนึกว่าบล็อกหาย/เวลาเพี้ยน ทั้งที่ของจริงคือ "ยังไม่มีใครตั้งรอบกะดึก" */
              const nHalf = roundsInHalf(lineRounds, half).length;
              return (
              <div key={half.key} style={{ borderTop: half.key === 'pm' ? '2px solid var(--border2)' : 'none' }}>
                {hourHeader(half.hours, half.startMs)}
                <div style={{ display: 'flex', minHeight: 36 }}>
                  <div style={{ width: LEFT_W, flexShrink: 0, padding: '4px 8px', borderRight: '1px solid var(--border2)', display: 'flex', alignItems: 'center', fontSize: 11, color: nHalf ? 'var(--muted)' : 'var(--border2)', fontWeight: 700, ...stickyL('var(--card)') }}>
                    {nHalf ? `${nHalf} ${tr("รอบ")}` : `— ${tr("ไม่มีรอบ")}${half.key === 'pm' ? tr('กะดึก') : tr('กะเช้า')}`}
                  </div>
                  {renderTimeline(lineRounds, half, `${lineName}-${half.key}`, lineName)}
                </div>
              </div>
              );
            })}
            </div>
            </div>
            {/* expanded round detail — demand เฉพาะรอบนั้น */}
            {lineRounds.map(r => {
              const expandKey = `${r.line_name}|${r.shift}|${r.round_no}`;
              if (expanded !== expandKey) return null;
              const alloc = roundAlloc[r.id] || { parts: [], totalKanban: 0 };
              return (
                <div key={expandKey} style={{ borderTop: '1px solid var(--border2)', padding: '10px 14px', background: 'var(--bg)' }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 6 }}>
                    {r.shift === 'night' ? <><Icon glyph="🌙" size="1em" /></> : <><Icon glyph="☀️" size="1em" /></>} {tr('รอบ')} {r.round_no} {tr('— ตัดยอด')} {(r.cutoff_time||'').slice(0,5) || '—'} {tr('· ส่ง')} {(r.delivery_time||'').slice(0,5)} · {alloc.totalKanban} {tr('การ์ด ·')} {getRoundStatus(r, confirmedSet, receivedMap, workDate, nowMs).label}
                  </div>
                  {alloc.parts.length === 0 ? (
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ไม่มี demand พาร์ทย่อยที่ตกในรอบนี้')}</div>
                  ) : (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {alloc.parts.map(p => {
                        const per = kanbanStd[p.mat_no];
                        return (
                          <span key={p.mat_no} style={chip('var(--bg2)', 'var(--text2)')}>
                            <span style={{ fontFamily: 'monospace', color: 'var(--blue)' }}>{p.mat_no}</span> · {p.netTotal <= 0 ? tr("✓ stock พอ") : per ? `${p.cards} ${tr("ใบ")}` : `${fmt(p.netTotal)} ${p.uom}`}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

/* ─── Delivery Rounds Panel (compact, for cards/table views) ─────────────── */
export function DeliveryRoundsPanel({ rounds, deliveries, onConfirm, confirming, onReceive, roundAlloc, workDate, nowMs, canOperate, tripsFor }) {
  const [collapsed, setCollapsed] = useState(false);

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

  const byLine = useMemo(() => {
    const m = {};
    rounds.forEach(r => { (m[r.line_name] = m[r.line_name] || []).push(r); });
    return m;
  }, [rounds]);

  if (rounds.length === 0) return null;

  return (
    <div style={{ ...card, marginTop: 16 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', marginBottom: collapsed ? 0 : 16 }}
        onClick={() => setCollapsed(v => !v)}>
        <div style={{ fontWeight: 800, fontSize: 15, color: 'var(--text)', fontFamily: 'var(--font-display)' }}>
          <Icon glyph="⏰" size="1em" /> {tr("รอบจัดส่ง")}{(() => { const { startMs, endMs } = dayFrameMs(workDate); return nowMs >= startMs && nowMs < endMs ? tr("วันนี้") : ` ${workDate}`; })()} <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 600 }}>({rounds.length} {tr("รอบ")})</span>
        </div>
        <span style={{ color: 'var(--muted)', fontSize: 14 }}>{collapsed ? '▶' : '▼'}</span>
      </div>
      {!collapsed && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(280px, 100%), 1fr))', gap: 12 }}>
          {Object.keys(byLine).sort(lineNameCompare).map(lineName => (
            <div key={lineName} style={{ background: 'var(--bg2-surf)', borderRadius: 'var(--r-md)', padding: 12, border: '1px solid var(--border2)' }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', marginBottom: 8, borderBottom: '1px solid var(--border)', paddingBottom: 6, display: 'flex', alignItems: 'center', gap: 8 }}>
                {lineName} <LineBoardLink line={lineName} />
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {byLine[lineName].map(r => {
                  const key = `${r.line_name}|${r.shift}|${r.round_no}`;
                  const status = getRoundStatus(r, confirmedSet, receivedMap, workDate, nowMs);
                  const isConf = confirmedSet.has(key);
                  const isReceived = !!receivedMap[key]?.received_status;
                  const confirmedBy = deliveries.find(d => d.line_name === r.line_name && d.shift === r.shift && d.round_no === r.round_no)?.confirmed_by;
                  const alloc = roundAlloc?.[r.id] || { parts: [], totalKanban: 0 };
                  const parts = alloc.parts;
                  return (
                    <div key={r.id} style={{ background: 'var(--card-surf)', borderRadius: 'var(--r-md)', padding: '8px 10px', border: `1px solid ${status.border}`, opacity: isConf ? 0.8 : 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)' }}>{r.shift === 'night' ? <><Icon glyph="🌙" size="1em" /></> : <><Icon glyph="☀️" size="1em" /></>} {tr('รอบ')} {r.round_no}</div>
                        <span style={chip(status.bg, status.color)}>{tr(status.label)}</span>
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                        {tr("ตัดยอด")} {r.cutoff_time?.slice(0,5) || '—'} {tr('→ ส่ง')} {r.delivery_time?.slice(0,5) || '—'} · {alloc.totalKanban} {tr("การ์ด")}
                      </div>
                      {(() => {
                        const tp = tripsFor?.(r.id, alloc.totalKanban);
                        if (!tp) return null;
                        return (
                          <div style={{ fontSize: 11, marginTop: 2, color: tp.trips > 1 ? 'var(--amber)' : 'var(--muted)', fontWeight: tp.trips > 1 ? 700 : 400 }}
                            title={tp.assigned ? tr('คิดจากรถของคนขับที่มอบหมายรอบนี้ (หน้า มอบหมายขนส่ง)') : (tp.capFallback ? tr('รถของคนขับที่มอบหมายยังไม่ตั้งความจุ — คิดจากคันจุมากสุดในระบบแทน (ตั้งจุที่หน้า มอบหมายขนส่ง)') : tr('ยังไม่มอบหมายคนขับ — คิดจากรถที่จุมากสุด'))}>
                            <Icon glyph={tp.veh.icon} size="1em" /> {alloc.totalKanban} {tr('กล่อง ÷ จุ')} {tp.cap} = <b>{tp.trips} {tr('เที่ยว')}</b>{tp.assigned ? '' : (tp.capFallback ? tr(" (รถคนขับยังไม่ตั้งจุ)") : tr(" (ยังไม่มอบหมายรถ)"))}
                          </div>
                        );
                      })()}
                      {confirmedBy && <div style={{ fontSize: 11, color: 'var(--green)', marginTop: 3 }}>✓ {confirmedBy}</div>}
                      {/* gate เดียวกับ StoreBoardView/UnifiedStoreBoard — ยืนยันได้เฉพาะตอนถึงจังหวะจริง
                          (⏳ กำลังเตรียม / 🔴 ค้างส่ง) ไม่ใช่ตั้งแต่ ⬜ รอ ก่อน cutoff (QC flow-audit #38) */}
                      {canOperate && !isConf && (status.label === '⏳ กำลังเตรียม' || status.label === '🔴 ค้างส่ง') && (
                        <button onClick={() => onConfirm(r, parts)} disabled={confirming === r.id}
                          style={{ marginTop: 6, width: '100%', padding: '5px 10px', borderRadius: 'var(--r-md)', fontSize: 11, fontWeight: 700, cursor: 'pointer', background: 'var(--green-dim)', color: 'var(--green)', border: '1px solid var(--green-line)', fontFamily: 'var(--font-body)' }}>
                          {confirming === r.id ? tr('กำลังบันทึก…') : tr('ยืนยันส่งแล้ว')}
                        </button>
                      )}
                      {canOperate && isConf && !isReceived && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                          <button onClick={() => onReceive(r, parts, 'full')}
                            style={storeBtn('primary', { flex: 1, padding: '10px 6px', fontSize: 13 })}>
                            {tr('รับครบ')}
                          </button>
                          <button onClick={() => onReceive(r, parts, 'partial')}
                            style={storeBtn('secondary', { flex: 1, padding: '10px 6px', fontSize: 13, color: 'var(--amber)', borderColor: 'var(--amber-line)' })}>
                            {tr('ไม่ครบ')}
                          </button>
                        </div>
                      )}
                      {isReceived && (
                        <div style={{ fontSize: 11, color: receivedMap[key].received_status === 'full' ? 'var(--green)' : 'var(--amber)', marginTop: 3 }}>
                          {receivedMap[key].received_status === 'full' ? '✔️' : '⚠️'} {receivedMap[key].received_by} {tr("รับของแล้ว")}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
