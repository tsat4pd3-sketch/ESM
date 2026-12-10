/* ══ 🧲 ไทม์ไลน์จัดแผน — 1 กะ = 1 บรรทัด · ลากสลับก่อนหลังได้ (2026-09-30 · คำสั่ง user) ═════
   *"พอเลือก order แล้วระบบคำนวณความยาวของ box order และ user ลาก จัดแผน เข้าไทม์ไลน์ สลับก่อนหลัง"*
   *"เป็น timeline ขึ้น 2 บรรทัดไป ถ้าเลยไปกะเช้าอีกวันก็เป็น 3 บรรทัด"*  ← รอบ 2

   📺 **1 กะ = 1 บรรทัด ห้ามยัดทุกกะลงรางเดียว** — เคยลองรางเดียวยาวๆ แล้ว 4 กะทำให้แต่ละกะ
      เหลือ 1/4 ของความกว้าง กล่องงานเล็กจนอ่านไม่ออก · แบบบรรทัดคงสเกล 12 ชม./บรรทัด
      เท่าที่หน้างานคุ้นอยู่แล้ว แล้วงานที่ล้นก็ไหลลงบรรทัดถัดไปให้เห็นเป็นรูปธรรม
   🔴 **งานที่คร่อมเส้นแบ่งกะต้องโผล่ทั้ง 2 บรรทัด** (ท่อนต่อ ◀ / ▶) — ตัดให้เหลือบรรทัดเดียว
      = คนกะดึกไม่รู้ว่ารับงานอะไรมาทำต่อ
   🔴 **ตำแหน่งกล่องถูกคำนวณ ไม่ใช่ลากไปวางตรงไหนก็ได้** — 1 ไลน์ทำได้ทีละใบ ⇒ ลากอิสระ =
      เปิดช่องว่างกลางกะโดยไม่มีเหตุผล แล้วแผนจะโกหกว่าจบเร็วกว่าจริง
      ⇒ **ลาก = เปลี่ยนลำดับ** ระบบคำนวณเวลาให้ใหม่ทุกครั้ง (สูตรอยู่ `utils/planTimeline.js`)
   🔴 เวลาทุกค่ามาจาก `layoutLots()` · การหั่นเป็นบรรทัดมาจาก `sliceBySegments()`
      **ห้ามคำนวณ px/นาที/เปอร์เซ็นต์เองในไฟล์นี้**
   🔴 กล่องที่คำนวณความยาวไม่ได้ (ไม่มี CT) = **ลายทแยง + ป้ายบอก ห้ามซ่อน ห้ามให้ยาว 0 เงียบๆ**
   ♿ ลากด้วยเมาส์ไม่ได้ (จอสัมผัส/คีย์บอร์ด) → ปุ่ม ↑↓ ในตารางด้านล่างยังทำงานเหมือนเดิม
      (HTML5 drag ไม่รองรับ touch — ห้ามถอดปุ่มทิ้ง)
   ══════════════════════════════════════════════════════════════════════════════════════════ */
import { useState, useMemo } from 'react';
import { layoutLots, layoutActual, reorderTo, UNKNOWN_BOX_MIN_PCT, lotTone, PLAN_SURFACE,
  makePinBase, dropToOffsetMin, pinLotToSeg, pinLotStart } from '../utils/planTimeline';
import { sliceBySegments, visibleRows, rowTicks, SHIFT_LABEL } from '../utils/planHorizon';
import { qtyText, isTrialLot, lotKeyText } from '../utils/planLots';

import { useMatIndex } from './MatLabel';
import { matText } from '../utils/matLabel';
import { MoreMark } from './InfoMore';
import { tr } from '../utils/i18n';
import Icon from './Icon';
const fmtHm = (ms) => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
/* ข้ามวัน = บอกเวลาเปล่าๆ ไม่พอ ("22:34" ของวันไหน?) */
const fmtDayHm = (ms) => { const d = new Date(ms); return `${d.getDate()}/${d.getMonth() + 1} ${fmtHm(ms)}`; };
const fmtMin = (m) => m == null ? '—' : m < 60 ? `${Math.round(m)} ${tr("น.")}` : `${Math.floor(m / 60)}:${String(Math.round(m % 60)).padStart(2, '0')} ${tr("ชม.")}`;
const dm = (d) => `${d.slice(8)}/${d.slice(5, 7)}`;
const ROW_H = 44;
const LABEL_W = 116;

export default function PlanTimeline({
  lots = [], ctOf, pairOf, dieOf, rule, startMs, endMs, breaks = [], closed = [],
  segments = [], skipped = [], onReorder, editable = false,
  /* 📡 ใบผลิตที่หน้างานเปิดจริง — วาดเป็นเลนที่ 2 ใต้กรอบแผน **อ่านอย่างเดียว**
     (01/12 · user "เห็นว่ามีงานอะไรที่ผลิตเปิดไว้บ้าง ตรงมั้ย มอนิเตอร์ตรงนี้")
     🔴 ลากไม่ได้ — เป็นสิ่งที่เกิดไปแล้ว · การลากกรอบแผนไม่แตะใบผลิตสักแถว */
  actualOrders = [], nowMs = null,
  /* 🧲 ปล่อยบนพื้นราง = **ตรึงเวลาเริ่ม** (ข้ามกะ/ข้ามวันได้ด้วย · 01/12 · user เลือกแบบ ค)
     ไม่ส่ง `onPin` = ลากได้แค่สลับลำดับเหมือนเดิมเป๊ะ (จอเก่าไม่เปลี่ยนพฤติกรรม) */
  onPin,
}) {
  /* 🔢 ป้ายชิ้นงาน = Part No. → Part Name → MAT SAP ที่เดียวทั้งระบบ (มีด่าน) */
  const matIdx = useMatIndex();
  const [dragId, setDragId] = useState(null);
  const [overIdx, setOverIdx] = useState(null);
  /* 🧲 ตำแหน่งเมาส์ตอนลาก — ใช้วางป้ายบอกผลลัพธ์ให้ลอยตามมือ (17/11 · user ส่งคลิปหน้า Schedule มา) */
  const [cursor, setCursor] = useState(null);
  /* 🧲 จุดที่จะตรึงถ้าปล่อยมือตอนนี้ — `null` = อ่านตำแหน่งไม่ได้ (จอต้องไม่เขียนเวลามั่ว) */
  const [pinAt, setPinAt] = useState(null);

  /* กะเดียว (จอเดิม) = ทำเป็น "บรรทัดเดียว" ด้วยโครงเดียวกัน — ไม่มีโค้ด 2 ทาง */
  const segs = useMemo(() => (segments.length
    ? segments
    : [{ key: 'one', workDate: null, shift: null, startMs, endMs }]), [segments, startMs, endMs]);
  const multi = segments.length > 1;
  /* ช่องนามธรรมของกล่องไม่มี CT คิดจากความยาว **1 บรรทัด** ไม่ใช่ทั้งขอบเขต */
  const rowSpanMs = segs[0] ? segs[0].endMs - segs[0].startMs : null;

  /* 🧲 ต้นทางที่ `start_offset_min` นับจาก = **ต้นกะของล็อตเอง** (ดู makePinBase)
     ห้ามคิดเองที่นี่ — กรอบที่กำลังดูเลื่อนได้ แต่กะของล็อตไม่เลื่อน */
  const pinBase = useMemo(() => makePinBase({ segments, startMs }), [segments, startMs]);
  const lay = useMemo(() => layoutLots({ lots, ctOf, pairOf, dieOf, rule, startMs, endMs, breaks, closed, rowSpanMs, pinBase }),
    [lots, ctOf, pairOf, dieOf, rule, startMs, endMs, breaks, closed, rowSpanMs, pinBase]);
  const rows = useMemo(() => visibleRows(sliceBySegments(lay.boxes, segs, breaks)), [lay.boxes, segs, breaks]);

  /* 📡 เลนของจริง — คิดต่อบรรทัด (แต่ละบรรทัด = 1 กะ) ด้วยสูตรกลาง ห้ามวางพิกัดเองที่นี่ */
  const plannedMats = useMemo(() => new Set(lots.filter(l => l?.mat_no).map(l => String(l.mat_no))), [lots]);
  const actualByRow = useMemo(() => segs.map(sg => layoutActual({
    orders: actualOrders, startMs: sg.startMs, endMs: sg.endMs, plannedMats, now: nowMs,
  })), [actualOrders, segs, plannedMats, nowMs]);
  const actualTotals = useMemo(() => actualByRow.reduce((a, r) => ({
    shown: a.shown + r.boxes.length, undated: Math.max(a.undated, r.undated), offPlan: a.offPlan + r.offPlan,
  }), { shown: 0, undated: 0, offPlan: 0 }), [actualByRow]);

  /* ข้ามวันไหม — ใช้ตัดสินว่าต้องเขียนวันที่คู่กับเวลาตอนบอก "คิวจบ" */
  const spansDays = multi && segments[0].workDate !== segments[segments.length - 1].workDate;
  const over = lay.endMs > endMs;
  const lastRowIdx = rows.length - 1;

  const clearDrag = () => { setDragId(null); setOverIdx(null); setCursor(null); setPinAt(null); };

  const drop = (idx) => {
    if (!editable || !dragId) return;
    onReorder?.(reorderTo(lots, dragId, idx));
    clearDrag();
  };

  /* ── 🧲 ปล่อยบนพื้นราง = ตรึงเวลาเริ่ม (ลากตามเวลาจริง · ข้ามกะ/ข้ามวัน) ──────────────
     🔴 อ่านตำแหน่งที่ปล่อยไม่ได้ = **ไม่เขียนอะไรเลย + บอกผู้ใช้** ห้ามเดาเป็นต้นกะ
     🔴 "นาทีในกะที่ปล่อย" คิดจาก `dropToOffsetMin` ที่เดียว — ห้ามคิด px/นาทีในไฟล์นี้ */
  const pinHover = (e, seg) => {
    if (!editable || !dragId || !onPin) return;
    e.preventDefault();
    const rc = e.currentTarget.getBoundingClientRect();
    const min = dropToOffsetMin({
      ratio: rc.width > 0 ? (e.clientX - rc.left) / rc.width : NaN,
      spanMin: (seg.endMs - seg.startMs) / 60000,
    });
    setOverIdx(null);
    setPinAt(min == null ? null : { segKey: seg.key, min, ms: seg.startMs + min * 60000, seg });
    setCursor({ x: e.clientX, y: e.clientY });
  };
  const pinDrop = (e, seg) => {
    e.preventDefault();
    if (!editable || !dragId || !onPin) return;
    if (!pinAt || pinAt.segKey !== seg.key) { onPin(lots, { failed: true }); clearDrag(); return; }
    onPin(pinLotToSeg(lots, dragId, seg, pinAt.min), { pinnedMin: pinAt.min, ms: pinAt.ms });
    clearDrag();
  };
  /* ปลดตรึง = ดับเบิลคลิกกล่องที่ตรึงอยู่ (กลับไปให้ระบบคิดตามคิว) */
  const unpin = (lotId) => { if (editable && onPin) onPin(pinLotStart(lots, lotId, null), { unpinned: true }); };

  /* ── 🧲 "วางตรงนี้แล้วได้อะไร" — คำนวณล่วงหน้าด้วย `layoutLots` ตัวเดิมบนลำดับที่สลับแล้ว ──
     🔴 ห้ามเดาเวลาเอง: เรียงใหม่ด้วย `reorderTo` แล้วให้เจ้าของสูตรคิดให้ทั้งคิว
        (เปลี่ยนลำดับ = เวลาเปลี่ยนรุ่นเปลี่ยน · คู่ RH/LH จับคู่ใหม่ ⇒ เดาจากกล่องเดียวไม่ได้)
     🔴 กล่องที่ไม่มี CT หรือมีใบไม่มี CT อยู่ก่อนหน้า = **ห้ามโชว์เวลาเฉยๆ** ต้องบอกว่าเชื่อไม่ได้ */
  const preview = useMemo(() => {
    if (!editable || !dragId || overIdx == null) return null;
    const next = reorderTo(lots, dragId, overIdx);
    const from = lots.findIndex(l => l.id === dragId);
    const to = next.findIndex(l => l.id === dragId);
    if (to < 0) return null;
    const pv = layoutLots({ lots: next, ctOf, pairOf, dieOf, rule, startMs, endMs, breaks, closed, rowSpanMs, pinBase });
    const box = pv.boxes.find(b => b.lot?.id === dragId) || null;
    return {
      box, moved: from !== to,
      /* ผลต่อ "ทั้งคิว" คือสิ่งที่ผู้วางแผนอยากรู้จริง — เร็วขึ้น/ช้าลงกี่นาที */
      endDeltaMin: (pv.unknownCount > 0 || lay.unknownCount > 0 || pv.endMs == null || lay.endMs == null)
        ? null : Math.round((pv.endMs - lay.endMs) / 60000),
      overflowMin: pv.overflowMin, unknownCount: pv.unknownCount,
    };
  }, [editable, dragId, overIdx, lots, ctOf, pairOf, dieOf, rule, startMs, endMs, breaks, closed, rowSpanMs, pinBase, lay.endMs, lay.unknownCount]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {rows.map((row, ri) => {
        const ticks = rowTicks(row.seg, multi ? 2 : 1);
        const isNight = row.seg.shift === 'night';
        return (
          <div key={row.seg.key} style={{ display: 'flex', alignItems: 'stretch', gap: 8 }}>
            {/* ── ป้ายกะซ้ายมือ — บอกว่าบรรทัดนี้คือกะไหน วันไหน ── */}
            {multi && (
              <div style={{ width: LABEL_W, flex: `0 0 ${LABEL_W}px`, display: 'flex', flexDirection: 'column',
                justifyContent: 'center', paddingTop: 14 }}>
                <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text2)', whiteSpace: 'nowrap' }}>
                  {tr(SHIFT_LABEL[row.seg.shift])}
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {dm(row.seg.workDate)}
                  {/* 🔴 กะที่ยังว่างต้องบอกว่าว่าง — บรรทัดเปล่าเฉยๆ อ่านเป็น "โหลดไม่ขึ้น" */}
                  {!row.hasWork && <span style={{ marginLeft: 4 }}>{tr('· ว่าง')}</span>}
                </div>
              </div>
            )}

            <div style={{ flex: 1, minWidth: 0 }}>
              {/* ── ป้ายชั่วโมงของบรรทัดนี้ ── */}
              <div style={{ position: 'relative', height: 14 }}>
                {ticks.map(t => (
                  <span key={t.ms} style={{ position: 'absolute', left: `${t.pct}%`,
                    transform: t.pct === 0 ? 'none' : t.pct >= 100 ? 'translateX(-100%)' : 'translateX(-50%)',
                    fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{tr(t.label)}</span>
                ))}
              </div>

              {/* ── ราง ── */}
              {/* 📡 มีเลนของจริงด้วย = รางสูงขึ้น 21px (6 เว้น + 13 กล่อง + 2 หายใจ)
                  ไม่มีใบจริงเลย = ความสูงเท่าเดิมเป๊ะ (จอคอมไม่ขยับถ้าไม่มีของใหม่) */}
              {/* 🧲 พื้นราง = พื้นที่ปล่อยเพื่อ **ตรึงเวลา** · ปล่อยบนกล่อง = สลับลำดับ (กล่อง stopPropagation เอง)
                  🔴 ปล่อยบนบรรทัดอื่น = ย้ายข้ามกะ/ข้ามวัน (บรรทัด = กะ) */}
              <div
                onDragOver={(e) => pinHover(e, row.seg)}
                onDrop={(e) => pinDrop(e, row.seg)}
                style={{ position: 'relative', height: ROW_H + 8 + ((actualByRow[ri]?.boxes?.length || 0) ? 21 : 0),
                  background: isNight ? PLAN_SURFACE.night : 'var(--bg2)',
                  border: `1px solid ${pinAt?.segKey === row.seg.key ? 'var(--accent)' : 'var(--border)'}`,
                  borderRadius: 'var(--r-md)', overflow: 'hidden' }}>
                {ticks.map(t => (
                  <div key={t.ms} style={{ position: 'absolute', left: `${t.pct}%`, top: 0, bottom: 0,
                    width: 1, background: 'var(--border)', opacity: 0.6 }} />
                ))}
                {/* เวลาพัก — พื้นที่ที่เครื่องไม่เดิน (กล่องถูกยืดข้ามไปแล้วโดย layoutLots) */}
                {row.breaks.map((b, i) => (
                  <div key={i} title={tr('เวลาพักตามนโยบาย')} style={{ position: 'absolute', left: `${b.leftPct}%`,
                    width: `${b.widthPct}%`, top: 0, bottom: 0, background: PLAN_SURFACE.breakBand }} />
                ))}

                {/* 🧲 เส้นเงา "ปล่อยที่นี่แล้วจะเริ่มกี่โมง" — ต้องเห็นก่อนปล่อยมือ
                    🔴 อ่านตำแหน่งไม่ได้ (`pinAt` = null) = ไม่วาดเส้น แล้วป้ายลอยจะบอกว่าตรึงไม่ได้ */}
                {pinAt?.segKey === row.seg.key && (
                  <div style={{ position: 'absolute', top: 0, bottom: 0,
                    left: `${((pinAt.ms - row.seg.startMs) / (row.seg.endMs - row.seg.startMs)) * 100}%`,
                    width: 2, background: 'var(--accent)', pointerEvents: 'none' }} />
                )}

                {row.pieces.map(({ box: b, boxIndex, run, setup }) => {
                  const isUnknown = b.noCt;
                  /* 🧪 งานทดลอง = คนละเรื่องกับงานผลิต ต้องแยกออกด้วยตาทันที (ฟ้าน้ำทะเล)
                     **ห้ามใช้เขียว/เหลือง/แดง** — สงวนไว้ให้ Andon (UI-CONVENTIONS) */
                  const isTrial = isTrialLot(b.lot);
                  /* 🔴 สีมาจาก `lotTone()` ที่เดียว — มุมมองสัปดาห์ใช้ตัวเดียวกัน ห้ามตั้งเองที่นี่ */
                  const color = lotTone(b, { isTrial });
                  const w = run ? (isUnknown ? Math.max(run.widthPct, UNKNOWN_BOX_MIN_PCT) : run.widthPct) : 0;
                  return (
                    <div key={b.lot.id}>
                      {/* ช่วงเปลี่ยนรุ่น */}
                      {setup && (
                        <div title={`${tr("เปลี่ยนรุ่นก่อนเริ่มใบนี้")} ~${fmtMin(b.setupMs / 60000)}`}
                          style={{ position: 'absolute', left: `${setup.leftPct}%`, width: `${setup.widthPct}%`,
                            top: 4, height: ROW_H, background: PLAN_SURFACE.setupHatch,
                            border: PLAN_SURFACE.setupBorder, borderRadius: 'var(--r-xs)', pointerEvents: 'none' }} />
                      )}
                      {/* 🔴 ไม่รู้เวลาเปลี่ยนรุ่น = ขีดประบางๆ ให้เห็นว่ามีช่วงที่ยังตอบไม่ได้ (ไม่ใช่ 0) */}
                      {run && !b.setupKnown && boxIndex > 0 && !run.cutLeft && (
                        <div title={tr('ยังตอบไม่ได้ว่าเปลี่ยนรุ่นใช้เวลาเท่าไหร่ — เวลาที่เห็นจึงเร็วกว่าจริง')}
                          style={{ position: 'absolute', left: `${run.leftPct}%`, top: 2, height: ROW_H + 4,
                            borderLeft: '2px dashed var(--amber)', pointerEvents: 'none' }} />
                      )}
                      {run && (
                        <div
                          draggable={editable}
                          onDragStart={() => setDragId(b.lot.id)}
                          onDragEnd={() => { setDragId(null); setOverIdx(null); setCursor(null); }}
                          onDragOver={(e) => {
                            /* 🔴 ต้อง stopPropagation — ไม่งั้นพื้นรางข้างใต้รับต่อแล้วกลายเป็น "ตรึงเวลา"
                               ทั้งที่คนเล็งกล่องเพื่อสลับลำดับ (2 ความหมายปนกัน = ลากแล้วได้ผลสุ่ม) */
                            if (editable && dragId) {
                              e.preventDefault(); e.stopPropagation();
                              setOverIdx(boxIndex); setPinAt(null); setCursor({ x: e.clientX, y: e.clientY });
                            }
                          }}
                          onDrop={(e) => { e.preventDefault(); e.stopPropagation(); drop(boxIndex); }}
                          /* 🧲 ปลดตรึง = ดับเบิลคลิกกล่องที่ตรึงอยู่ */
                          onDoubleClick={() => { if (b.pinnedMin != null) unpin(b.lot.id); }}
                          title={`#${b.seq} ${lotKeyText(b.lot)} · ${qtyText(b.lot.qty_plan)} ${tr("ชิ้น")}\n`
                            + (isTrial ? `${tr("จองเครื่องทดลองงานใหม่")}${b.lot.trial_reason ? ` (${b.lot.trial_reason})` : ''}\n`
                              + `⏱️ ${tr("เวลานี้คือ \"ที่ขอ\" ไม่ใช่ที่ระบบคำนวณ — พาร์ทใหม่ยังไม่มี")} cycle time\n` : '')
                            + (isUnknown ? tr('ยังไม่มี cycle time — คำนวณความยาวไม่ได้')
                              : `${spansDays ? fmtDayHm(b.startMs) : fmtHm(b.startMs)}–${spansDays ? fmtDayHm(b.endMs) : fmtHm(b.endMs)} (${fmtMin(b.runMin)})`)
                            + (run.cutLeft || run.cutRight ? tr("\nงานใบนี้คร่อมกะ — ทำต่อเนื่องข้ามเส้นแบ่งกะ") : '')
                            + (b.pairedWithPrev ? tr("\nคู่ RH/LH กับใบก่อนหน้า — ปั๊มจังหวะเดียวกัน ไม่กินเวลาเพิ่ม") : '')
                            + (b.afterUnknown && !isUnknown ? tr("\n⚠️ มีใบที่คำนวณไม่ได้อยู่ก่อนหน้า — เวลาของใบนี้เชื่อไม่ได้") : '')
                            + (b.pinnedMin != null ? `\n${tr('ตรึงเวลาเริ่มไว้เอง')} (${tr('นาทีที่')} ${b.pinnedMin} ${tr('ของกะนี้')})`
                                + (editable ? ` · ${tr('ดับเบิลคลิกเพื่อปลดตรึง')}` : '') : '')
                            + (b.pinOverlap ? `\n⚠️ ${tr('เวลาที่ตรึงทับใบก่อนหน้า — แผนชนกัน ต้องสลับลำดับหรือย้ายเวลา')}` : '')
                            + (editable ? `\n\n${tr('ลากทับกล่องอื่น = สลับลำดับ · ลากไปปล่อยบนพื้นราง = ตรึงเวลาเริ่ม (ข้ามกะ/ข้ามวันได้)')}` : '')}
                          style={{
                            position: 'absolute', left: `${run.leftPct}%`, width: `${Math.max(w, 1.2)}%`,
                            top: 4, height: ROW_H, cursor: editable ? 'grab' : 'default',
                            /* 🔗 ด้านที่ถูกตัด = ไม่มนมุม + ไม่มีขอบ ⇒ อ่านออกว่า "ยังไม่จบ ไปต่อ" */
                            borderRadius: `${run.cutLeft ? 0 : 5}px ${run.cutRight ? 0 : 5}px ${run.cutRight ? 0 : 5}px ${run.cutLeft ? 0 : 5}px`,
                            border: `1.5px solid ${color}`,
                            borderLeft: run.cutLeft ? `2px dashed ${color}` : `4px solid ${color}`,
                            borderRight: run.cutRight ? `2px dashed ${color}` : `1.5px solid ${color}`,
                            background: isUnknown
                              ? `repeating-linear-gradient(135deg, ${color}33 0 6px, transparent 6px 12px)`
                              : `${color}22`,
                            opacity: dragId === b.lot.id ? 0.45 : 1,
                            boxShadow: overIdx === boxIndex && dragId && dragId !== b.lot.id ? 'inset 3px 0 0 0 var(--accent)'
                              /* 🔴 ตรึงแล้วชนใบก่อนหน้า = ต้องเห็นจากตัวกล่อง ไม่ใช่ซ่อนใน tooltip */
                              : b.pinOverlap ? 'inset 0 0 0 2px var(--amber)' : 'none',
                            overflow: 'hidden', padding: '2px 5px', boxSizing: 'border-box',
                          }}>
                          {/* 🔴 ป้ายข้างในต้อง `pointerEvents:'none'` — ไม่งั้นมันดักเมาส์แทนกล่อง
                              แล้ว "จับที่ตัวหนังสือ" ลากไม่ติด (เจอจากจอทดสอบ 30/09)
                              🔴 ท่อนที่แคบมาก **ไม่พิมพ์ตัวหนังสือเลย** — พิมพ์แล้วโดนตัดครึ่งตัว
                                 อ่านเป็นขยะ (เศษ 7 นาทีที่ไหลไปกะดึก เห็นจาก planlab 30/09)
                                 กล่องยังอยู่ + มี tooltip ครบ ⇒ ไม่ใช่การซ่อนข้อมูล */}
                          {w >= 4 && (
                            <>
                              <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', lineHeight: 1.2, pointerEvents: 'none' }}>
                                {run.cutLeft && '↩ '}{b.pinnedMin != null && <><Icon glyph="🧲" size="1em" /></>}{isTrial && <><Icon glyph="🧪" size="1em" /></>}{b.pairedWithPrev && <><Icon glyph="👯" size="1em" /></>}#{b.seq} {lotKeyText(b.lot)}
                              </div>
                              <div style={{ fontSize: 11, color: 'var(--text2)', whiteSpace: 'nowrap', pointerEvents: 'none' }}>
                                {isUnknown ? tr("⚠ ไม่มี CT")
                                  /* ยังไม่จบในกะนี้ — ในโหมดกะเดียวไม่มี "กะถัดไป" ให้ไหลไป จึงบอกเวลาตามเดิม */
                                  : run.cutRight ? (multi ? `${qtyText(b.lot.qty_plan)} ${tr("ชิ้น · ทำต่อกะถัดไป")} ↪`
                                                          : `${qtyText(b.lot.qty_plan)} ${tr("ชิ้น")} · ${fmtMin(b.runMin)}`)
                                  /* ท่อนต่อท่อนสุดท้าย — สิ่งที่คนกะนี้อยากรู้คือ "ของที่รับช่วงมาจบกี่โมง"
                                     ไม่ใช่ความยาวรวมของล็อต (ซึ่งเกิดไปแล้วครึ่งนึงตั้งแต่กะก่อน) */
                                  : run.cutLeft ? `${tr("ต่อจากกะก่อน · จบ")} ${fmtHm(b.endMs)}`
                                  /* 🔴 ต้องขึ้นคำว่า "ขอ" — เวลาของงานทดลองคนกรอก ไม่ใช่ระบบคำนวณ */
                                  : isTrial ? `${tr("ทดลอง")} ${qtyText(b.lot.qty_plan)} ${tr("ชิ้น · ขอ")} ${fmtMin(b.runMin)}`
                                  : `${qtyText(b.lot.qty_plan)} ${tr("ชิ้น")} · ${fmtMin(b.runMin)}`}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* ── 📡 เลนของจริง: ใบที่หน้างานเปิดจริง (อ่านอย่างเดียว ลากไม่ได้) ──────────
                    🔴 วางใต้กรอบแผนบน **แกนเวลาเดียวกัน** ⇒ เห็นทันทีว่าแผนกับของจริงเหลื่อมตรงไหน
                    🔴 ใบที่ยังไม่ปิด = ขอบขวาเปิด (เส้นประ) — ปิดสนิท = จอบอกว่าจบแล้วทั้งที่ยังเดินอยู่ */}
                {(actualByRow[ri]?.boxes || []).map(ab => (
                  <div key={`ac-${ab.order.id}`}
                    title={`${tr('ใบจริง')} ${matText(matIdx, ab.mat_no)}\n`
                      + `${tr('เปิด')} ${fmtHm(ab.startMs)}`
                      + (ab.openEnded ? ` · ${tr('ยังไม่ปิด')}` : ` → ${fmtHm(ab.endMs)}`)
                      + `\n${ab.inPlan ? tr('✓ ตรงกับแผน') : tr('ไม่มีในแผน')}`}
                    style={{ position: 'absolute', left: `${ab.leftPct}%`,
                      width: `max(6px, ${ab.widthPct}%)`, top: ROW_H + 6, height: 13,
                      borderRadius: 3, boxSizing: 'border-box', cursor: 'default',
                      background: ab.inPlan ? 'var(--accent-dim)' : 'var(--amber-dim)',
                      border: `1px solid ${ab.inPlan ? 'var(--accent)' : 'var(--amber)'}`,
                      borderRightStyle: ab.openEnded ? 'dashed' : 'solid',
                      display: 'flex', alignItems: 'center', gap: 3, padding: '0 3px',
                      fontSize: 11, color: 'var(--text2)', whiteSpace: 'nowrap', overflow: 'hidden' }}>
                    {ab.inPlan ? '✓' : <><Icon glyph="🆕" size="1em" /></>}
                  </div>
                ))}

                {/* พื้นที่วางท้ายสุด (ลากมาต่อท้าย) — อยู่บรรทัดสุดท้ายที่วาดเท่านั้น */}
                {editable && dragId && ri === lastRowIdx && (
                  <div onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setOverIdx(lay.boxes.length); setPinAt(null); setCursor({ x: e.clientX, y: e.clientY }); }}
                    onDrop={(e) => { e.preventDefault(); e.stopPropagation(); drop(lay.boxes.length); }}
                    style={{ position: 'absolute', right: 0, top: 0, bottom: 0, width: '14%',
                      background: overIdx === lay.boxes.length ? PLAN_SURFACE.dropZone : 'transparent' }} />
                )}
              </div>
            </div>
          </div>
        );
      })}

      {/* ── 📡 คำอธิบายเลนของจริง + ของที่วางบนแกนเวลาไม่ได้ ───────────────────────
          🔴 ใบที่ไม่รู้เวลาเปิด **ห้ามหายเงียบ** — ต้องบอกว่ากี่ใบ ไม่งั้นคนนับใบบนจอแล้วไม่ตรงกับของจริง */}
      {(actualTotals.shown > 0 || actualTotals.undated > 0) && (
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6, lineHeight: 1.7 }}>
          <Icon glyph="📡" size="1em" /> {tr('แถบล่าง = ใบที่หน้างานเปิดจริง')} ({tr('ดูอย่างเดียว ลากไม่ได้')}) ·
          {' '}<span style={{ color: 'var(--accent)' }}>✓ {tr('ตรงกับแผน')}</span> ·
          {' '}<span style={{ color: 'var(--amber)' }}><Icon glyph="🆕" size="1em" /> {tr('ไม่มีในแผน')} {actualTotals.offPlan}</span> ·
          {' '}{tr('ขอบขวาเส้นประ = ยังไม่ปิดใบ')}
          {actualTotals.undated > 0 && (
            <div style={{ color: 'var(--amber)' }}>
              ⚠️ {tr('อีก')} {actualTotals.undated} {tr('ใบไม่รู้เวลาเปิด — วางบนแกนเวลาไม่ได้ จึงไม่ได้วาด (ไม่ได้หายไป)')}
            </div>
          )}
        </div>
      )}

      {/* ── 🧲 ป้ายลอยตามมือตอนลาก — "วางตรงนี้แล้วได้อะไร" (17/11 · คำสั่ง user) ──────────────
          🔴 ตอบ 2 อย่างที่ผู้วางแผนต้องรู้ก่อนปล่อยมือ: ใบนี้จะไปอยู่ลำดับไหน/เวลาไหน
             และ **ทั้งคิวจบเร็วขึ้นหรือช้าลง** — ไม่งั้นต้องปล่อยมือก่อนถึงจะรู้ว่าดีขึ้นไหม
          🔴 เวลาที่เชื่อไม่ได้ (ไม่มี CT / มีใบไม่มี CT อยู่ก่อนหน้า) ต้องเขียนว่าเชื่อไม่ได้
             ห้ามโชว์ตัวเลขเปล่าๆ (กฎความซื่อสัตย์ของจอ) */}
      {preview?.box && cursor && (
        <div style={{
          position: 'fixed', left: cursor.x + 16, top: cursor.y + 16, zIndex: 60, pointerEvents: 'none',
          background: 'var(--card-surf)', border: '1px solid var(--accent)', borderRadius: 'var(--r-md)',
          boxShadow: 'var(--shadow-float)', padding: '6px 9px', maxWidth: 280,
        }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {preview.moved ? `→ ${tr('ลำดับ')} #${preview.box.seq}` : tr('ที่เดิม')} · {lotKeyText(preview.box.lot)}
          </div>
          <div style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 1 }}>
            {preview.box.noCt
              ? <span style={{ color: 'var(--amber)' }}>⚠ {tr('ไม่มี CT — คำนวณเวลาไม่ได้')}</span>
              : <>
                  {spansDays || multi ? fmtDayHm(preview.box.startMs) : fmtHm(preview.box.startMs)}
                  {'–'}
                  {spansDays || multi ? fmtDayHm(preview.box.endMs) : fmtHm(preview.box.endMs)}
                  {preview.box.afterUnknown && <span style={{ color: 'var(--amber)' }}> · {tr('เชื่อไม่ได้')}</span>}
                </>}
          </div>
          {/* ผลต่อทั้งคิว — ตัวเลขที่ทำให้ตัดสินใจได้จริง */}
          <div style={{ fontSize: 11.5, marginTop: 2, fontWeight: 700,
            color: preview.endDeltaMin == null ? 'var(--muted)'
              : preview.endDeltaMin < 0 ? 'var(--green)' : preview.endDeltaMin > 0 ? 'var(--red)' : 'var(--muted)' }}>
            {preview.endDeltaMin == null ? `— ${tr('คิวจบ: ยังมีใบที่ไม่มี CT บอกไม่ได้')}`
              : preview.endDeltaMin === 0 ? tr('คิวจบเวลาเดิม')
              : preview.endDeltaMin < 0 ? `▼ ${tr('คิวจบเร็วขึ้น')} ${fmtMin(-preview.endDeltaMin)}`
              : `▲ ${tr('คิวจบช้าลง')} ${fmtMin(preview.endDeltaMin)}`}
          </div>
          {preview.overflowMin > 0 && (
            <div style={{ fontSize: 11.5, color: 'var(--red)', fontWeight: 700 }}>
              {tr('· ล้นเลยขอบเขต')} {fmtMin(preview.overflowMin)}
            </div>
          )}
        </div>
      )}

      {/* ── 🧲 ป้ายลอยตอนเล็งพื้นราง = "ตรึงเวลาเริ่มตรงนี้" (01/12 · user เลือกแบบ ค) ────────
          🔴 ต้องบอก **กี่โมง กะไหน** ก่อนปล่อยมือ — ไม่งั้นลากไปวางแล้วเพิ่งรู้ว่าผิดกะ
          🔴 อ่านตำแหน่งไม่ได้ = เขียนว่าตรึงไม่ได้ **ห้ามโชว์เวลาเดา** */}
      {editable && onPin && dragId && cursor && overIdx == null && (
        <div style={{
          position: 'fixed', left: cursor.x + 16, top: cursor.y + 16, zIndex: 60, pointerEvents: 'none',
          background: 'var(--card-surf)', border: `1px solid ${pinAt ? 'var(--accent)' : 'var(--amber)'}`,
          borderRadius: 'var(--r-md)', boxShadow: 'var(--shadow-float)', padding: '6px 9px', maxWidth: 280,
        }}>
          {pinAt ? (
            <>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap' }}>
                <Icon glyph="🧲" size="1em" /> {tr('ตรึงเริ่ม')} {multi ? fmtDayHm(pinAt.ms) : fmtHm(pinAt.ms)}
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text2)', marginTop: 1 }}>
                {pinAt.seg?.shift ? `${tr(SHIFT_LABEL[pinAt.seg.shift])} ${dm(pinAt.seg.workDate)} · ` : ''}
                {tr('นาทีที่')} {pinAt.min} {tr('ของกะ')}
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>
                {tr('ปล่อยบนกล่องอื่นแทน = สลับลำดับ')}
              </div>
            </>
          ) : (
            <div style={{ fontSize: 11.5, color: 'var(--amber)', fontWeight: 700 }}>
              ⚠️ {tr('อ่านตำแหน่งที่ปล่อยไม่ได้ — ยังตรึงเวลาไม่ได้')}
            </div>
          )}
        </div>
      )}

      {/* 🔴 วันหยุดที่ขอบเขตข้ามไป ต้องเขียนบนจอ — ข้ามเงียบ = คนอ่านวันจบผิดโดยไม่รู้ตัว */}
      {skipped.length > 0 && (
        <div style={{ fontSize: 11.5, color: 'var(--muted)', marginLeft: multi ? LABEL_W + 8 : 0 }}
          title={tr('โรงงานไม่เดินเครื่องวันนี้ — คิวหยุดนับเวลาแล้วไปต่อวันเปิดถัดไป')}>
          ⏸ {tr("ข้ามวันหยุด")} {skipped.slice(0, 3).map(d => `${dm(d.workDate)} (${d.reason})`).join(' · ')}
          {skipped.length > 3 ? ` …${tr("อีก")} ${skipped.length - 3} ${tr("วัน")}` : ''}
        </div>
      )}

      {/* ── บรรทัดความจริงใต้ราง ── */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: 11.5, marginLeft: multi ? LABEL_W + 8 : 0 }}>
        <span style={{ color: 'var(--text2)' }}>
          {tr("คิวจบ")} <b style={{ color: over ? 'var(--red)' : 'var(--text)' }}>
            {lay.unknownCount > 0 ? '—' : (spansDays || multi ? fmtDayHm(lay.endMs) : fmtHm(lay.endMs))}</b>
          {/* 🔴 "ล้น" ที่นี่ = ล้นเลย**ขอบเขตทั้งหมด** ไม่ใช่ล้นกะ — งานที่ล้นกะไหลไปกะถัดไปแล้ว */}
          {lay.overflowMin > 0 && <b style={{ color: 'var(--red)' }}> {tr('· ล้นเลยขอบเขต')} {fmtMin(lay.overflowMin)}</b>}
        </span>
        {lay.unknownCount > 0 && (
          <span style={{ color: 'var(--amber)', fontWeight: 700 }}>
            {/* 🔴 จำนวน + ผลที่ตามมา อยู่บนจอ · ส่วนที่เป็น "คำอธิบายภาพ" → tooltip (UI §6.10 · textsweep 23/11) */}
            ⚠️ {lay.unknownCount} {tr("ล็อตไม่มี CT — เวลาหลังจากนั้นเชื่อไม่ได้")}
            <MoreMark text={tr('กล่องลายทแยง = ล็อตที่คำนวณความยาวไม่ได้ เพราะยังไม่มี cycle time')} />
          </span>
        )}
        {lay.setupUnknownCount > 0 && (
          <span style={{ color: 'var(--amber)' }}>
            ⚠️ {lay.setupUnknownCount} {tr('ช่วงยังไม่รู้เวลาเปลี่ยนรุ่น (เส้นประส้ม) — เวลาที่เห็น')}<b>{tr('เร็วกว่าจริง')}</b>
          </span>
        )}
        {/* 🧲 กี่ล็อตถูกตรึงเวลาเอง — ต้องเห็นจากบรรทัดความจริง ไม่ใช่เดาจากไอคอนในกล่อง */}
        {lay.pinnedCount > 0 && (
          <span style={{ color: 'var(--text2)' }}>
            <Icon glyph="🧲" size="1em" /> {lay.pinnedCount} {tr('ล็อตตรึงเวลาเริ่มไว้เอง (ระบบไม่คิดให้)')}
            <MoreMark text={tr('ล็อตที่ตรึงไว้จะเริ่มตรงเวลานั้นเสมอ ไม่ไหลตามคิว · ดับเบิลคลิกกล่องเพื่อปลดตรึง')} />
          </span>
        )}
        {/* 🔴 ตรึงแล้วชนกัน = แผนเป็นไปไม่ได้ ต้องขึ้นเป็นคำเตือน ห้ามเงียบ */}
        {lay.pinOverlapCount > 0 && (
          <span style={{ color: 'var(--amber)', fontWeight: 700 }}>
            ⚠️ {lay.pinOverlapCount} {tr('ล็อตที่ตรึงไว้ทับใบก่อนหน้า — แผนชนกัน เครื่องทำพร้อมกันไม่ได้')}
          </span>
        )}
        {/* 🔴 ตรึงไว้แต่กะนั้นไม่อยู่ในกรอบที่ดู = ระบบคิดให้แทน ต้องบอก ไม่ใช่ปล่อยให้คนคิดว่ายังตรึงอยู่ */}
        {lay.pinOrphanCount > 0 && (
          <span style={{ color: 'var(--amber)' }}>
            ⚠️ {lay.pinOrphanCount} {tr('ล็อตตรึงไว้กับกะที่ไม่อยู่ในกรอบนี้ — ตอนนี้ระบบคิดเวลาให้ตามคิวแทน')}
          </span>
        )}
        {editable && (
          <span style={{ color: 'var(--muted)' }}>
            {onPin
              ? tr('ลากทับกล่องอื่น = สลับก่อนหลัง · ลากไปปล่อยบนพื้นราง = ตรึงเวลาเริ่ม (ข้ามกะ/ข้ามวันได้) · จอสัมผัสใช้ปุ่ม ↑↓ ในตารางด้านล่าง')
              : tr('ลากกล่องเพื่อสลับก่อนหลัง (จอสัมผัสใช้ปุ่ม ↑↓ ในตารางด้านล่าง)')}
          </span>
        )}
      </div>
    </div>
  );
}
