/* ══ 🧲 ไทม์ไลน์จัดแผน — คำนวณ "ความยาวกล่อง" ของแต่ละล็อต (2026-09-30 · คำสั่ง user) ══════
   *"อยากได้แบบ UX/UI สามารถ interactive กับผู้วางแผนได้ ... พอเลือก order แล้วระบบคำนวณ
     ความยาวของ box order และ user ลาก จัดแผน เข้าไทม์ไลน์ สลับก่อนหลัง"*

   กล่อง 1 ใบ = 1 ล็อต · **ความยาว = เวลาที่ต้องใช้จริง** (qty × CT + เวลาเปลี่ยนรุ่นก่อนหน้า)
   เรียงต่อกันไปตามลำดับคิว — 1 ไลน์ทำได้ทีละใบ ⇒ **ตำแหน่งกล่องถูกคำนวณ ไม่ใช่ลากไปวางตรงไหนก็ได้**
   (ลากอิสระ = เปิดช่องว่างกลางกะโดยไม่มีเหตุผล แล้วแผนจะโกหกว่าจบเร็วกว่าจริง)
   ⇒ **ลาก = เปลี่ยน "ลำดับ"** ระบบคำนวณเวลาให้ใหม่ทุกครั้ง

   🔴 กติกาความซื่อสัตย์:
     · **ไม่มี CT = คำนวณความยาวไม่ได้** ⇒ กล่องยังต้องอยู่บนจอ (ลายทแยง + ป้ายบอก) **ห้ามซ่อน
       ห้ามให้ยาว 0 เงียบๆ** · และทุกกล่องหลังจากนั้น **เวลาเชื่อไม่ได้** (`afterUnknown`)
     · **เวลาเปลี่ยนรุ่นไม่รู้ = ช่องว่างลายจุด + ธง** ห้ามตีเป็น 0 (กฎเหล็ก pressSetup)
     · **ยืดข้ามเบรคด้วย `stretchOverBreaks` ของบอร์ดจริง** — ห้ามเขียนสูตรยืดเอง
       ไม่งั้นกล่องบนจอวางแผนยาวไม่เท่าแท่งบนบอร์ดไทม์ไลน์ แล้ว 2 จอเถียงกัน
     · **งานคู่ RH/LH ที่วางติดกัน = ปั๊มจังหวะเดียว** ⇒ ใบหลังกินเวลาเพิ่มแค่ส่วนที่เกิน
       (`max(0, runB − runA)`) ตามกฎ "ชิ้น ≠ shot" เดียวกับ `pairLoadTotal`
     · **ล้นปลายกะ ต้องเห็น** — ไม่ตัดกล่องทิ้ง ไม่บีบให้พอดี (`overflowMin`)
     · 🔗 **คิวไหลข้ามกะ/ข้ามวัน** (30/09 · คำสั่ง user *"เกินกะก็ต้องล้นไปกะดึก เกิน 1 วันก็ล้นไปอีกวัน"*)
       เครื่องที่เดินอยู่ตอน 20:00 ไม่ได้หยุด — เปลี่ยนแค่คนคุม ⇒ กรอบไม่ใช่ "กะเดียว" อีกต่อไป
       ขอบเขตมาจาก `buildHorizon()` (`utils/planHorizon.js`) · **วันที่โรงงานไม่เดิน = `closed`**
       ซึ่งกินเวลาแบบเดียวกับเวลาพัก (หยุดนับ ไม่ใช่วางงานทับ)
     · 📺 **จอวาดเป็น "1 กะ = 1 บรรทัด"** — ไฟล์นี้คืน**เวลาจริง (ms)** ของทุกกล่องตามเดิม
       แล้ว `sliceBySegments()` (`planHorizon.js`) หั่นเป็นท่อนต่อบรรทัด · `leftPct`/`widthPct`
       ที่คืนจากที่นี่ใช้กับ**กรอบเดียว**เท่านั้น (จอกะเดียว) — โหมดหลายกะอย่าเอาไปใช้
   ══════════════════════════════════════════════════════════════════════════════════════════ */
import { stretchOverBreaks } from './heijunkaQueue.js';
import { setupMinutes } from './pressSetup.js';
import { lotRunMin, sortBySeq, ACTIVE_LOT } from './planLots.js';
import { orderCloseMs } from './oee.js';

/* กล่องที่คำนวณความยาวไม่ได้ ต้องกว้างพอให้คนกดถูก (px ขั้นต่ำแปลงเป็น % ที่ชั้นจอ) */
export const UNKNOWN_BOX_MIN_PCT = 4;

/* ══ 🎨 สีของกล่อง/พื้นไทม์ไลน์ — นิยามที่เดียว ใช้ทั้งมุมมองราง และ มุมมองสัปดาห์ (2026-11-17) ══
   🔴 **ห้ามก๊อปค่าสีไปไว้ในจอ** — 2 มุมมองวาดแผนใบเดียวกัน กล่องใบเดียวกันต้องสีเดียวกัน
      (ก๊อปแล้วแก้ทีหลังไม่ครบ = กล่องเดียวกันคนละสี 2 จอ คนอ่านนึกว่าคนละงาน)
   🔴 **ห้ามใช้เขียว/เหลือง/แดงเป็นสีประจำชนิดงาน** — สงวนให้ Andon/สถานะเทียบเป้า
      (UI-CONVENTIONS · `utils/statusTone.js`) · `afterUnknown` ใช้ส้มได้เพราะเป็น**คำเตือน**จริง
   ℹ️ ไทม์ไลน์อยู่ในกลุ่ม "กราฟ/ผัง" ที่ได้ชุดสีของตัวเอง (ลิสต์ `CHART_FILES` ของด่านสีดิบ) —
      ย้ายมาไว้ใน util เพื่อให้จอ**ไม่ต้องมีสีดิบเลย** ไม่ใช่เพื่อหลบด่าน                      */
export const LOT_TONE = Object.freeze({
  unknown: '#94a3b8',       // ไม่มี CT — คำนวณความยาวไม่ได้ (คู่กับลายทแยง)
  trial: '#22d3ee',         // 🧪 จองเครื่องทดลองงานใหม่ — คนละเรื่องกับงานผลิต
  paired: '#a78bfa',        // 👯 คู่ RH/LH ปั๊มจังหวะเดียวกับใบก่อนหน้า
  afterUnknown: '#f59e0b',  // ⚠️ มีใบที่คำนวณไม่ได้อยู่ก่อน ⇒ เวลาใบนี้เชื่อไม่ได้
  normal: '#4d9fff',
});

/** สีของกล่อง 1 ใบ — ลำดับความสำคัญคงที่ทั้ง 2 มุมมอง */
export function lotTone(box = {}, { isTrial = false } = {}) {
  if (box.noCt) return LOT_TONE.unknown;
  if (isTrial) return LOT_TONE.trial;
  if (box.pairedWithPrev) return LOT_TONE.paired;
  if (box.afterUnknown) return LOT_TONE.afterUnknown;
  return LOT_TONE.normal;
}

/* พื้นหลัง/ลายของราง — ค่าเดียวกันทั้ง 2 มุมมอง (กะดึก · เวลาพัก · ช่วงเปลี่ยนรุ่น · วันหยุด · ที่วางท้ายคิว) */
export const PLAN_SURFACE = Object.freeze({
  night: 'rgba(99,102,241,0.07)',
  breakBand: 'rgba(148,163,184,0.18)',
  closedHatch: 'repeating-linear-gradient(135deg, rgba(148,163,184,0.25) 0 6px, transparent 6px 12px)',
  setupHatch: 'repeating-linear-gradient(45deg, rgba(245,158,11,0.35) 0 5px, transparent 5px 10px)',
  setupBorder: '1px solid rgba(245,158,11,0.5)',
  dropZone: 'rgba(34,197,94,0.15)',
});

/* 🔴 ช่อง "นามธรรม" ของกล่องที่คำนวณเวลาไม่ได้ — **ไม่ใช่เวลาจริง** (2026-09-30 · เจอจากจอทดสอบ)
   ถ้าไม่เลื่อน cursor เลย กล่องที่ไม่มี CT **ทุกใบจะทับกันที่จุดเดียว** (วัดจริงใน harness:
   14 ใบซ้อนกันหมด อ่านไม่ออก กดไม่ได้ ลากไม่ได้) ⇒ แย่กว่าการยอมให้ตำแหน่งไม่ตรงเวลา
   ปลอดภัยเพราะทุกกล่องหลังจากนั้นติดธง `afterUnknown` และ `overflowMin` คืน `null` อยู่แล้ว
   ⇒ จอ**ต้อง**วาดลายทแยง + เขียนว่าเวลาหลังจากนี้เชื่อไม่ได้ (ห้ามวาดเหมือนกล่องปกติ) */
export const UNKNOWN_SLOT_MIN = 30;

/* 🔴 ช่องนามธรรมต้องกว้าง **อย่างน้อยเท่าความกว้างขั้นต่ำที่จอใช้วาด** ไม่งั้นกล่องทับกัน
   (เจอจาก planlab 30/09: 30 นาทีบน**บรรทัด** 12 ชม. = 4.17% พอดีกับขั้นต่ำ 4% — แต่ถ้าสเกล
    ของบรรทัดยาวกว่านั้น จะเหลือน้อยกว่าขั้นต่ำ ⇒ จอถ่างกล่องแต่ cursor เดินเท่าเดิม
    = ป้ายของ 2 ใบพิมพ์ทับกันจนอ่านไม่ออก · คลาสเดียวกับบั๊ก "14 ใบซ้อนกัน" ที่แก้ไปแล้ว)
   ⚠️ `rowSpanMs` = ความยาว **1 บรรทัดที่คนมอง** (= 1 กะ ในโหมดหลายกะ) ไม่ใช่ทั้งขอบเขต
     — ใช้ทั้งขอบเขตจะทำให้ช่องนามธรรมพองเป็นหลายชั่วโมงโดยไม่จำเป็น
   เวลานี้ยัง**ไม่ใช่เวลาจริง** เหมือนเดิม (ทุกใบหลังจากนี้ติดธง `afterUnknown` ·
   `overflowMin` = null · จอเขียน "คิวจบ —" อยู่แล้ว) */
const unknownSlotMs = (rowSpanMs) =>
  Math.max(UNKNOWN_SLOT_MIN * 60000, (rowSpanMs || 0) * (UNKNOWN_BOX_MIN_PCT / 100));

/* ⏭️ เวลาที่ "เปิดทำงาน" ถัดไป — ถ้า ms ตกอยู่กลางช่วงปิด (พัก/วันหยุดที่ข้าม) ให้ขยับไปที่ปลายช่วงนั้น
   🔴 ต้องมี ไม่งั้นกล่องจะถูกวาด**เริ่มกลางวันหยุด** (เวลาจบยังถูก เพราะ stretchOverBreaks ยืดให้แล้ว
      แต่ตำแหน่งบนจอโกหกว่าเริ่มทำตอนโรงงานปิด) · ปลอดภัยกับการยืด เพราะ `stretchOverBreaks`
      ใช้เงื่อนไข `be > startMs` แบบ strict ⇒ ช่วงที่ขยับพ้นมาแล้วจะไม่ถูกบวกซ้ำ */
export function nextOpenMs(ms, closed = []) {
  let out = ms, moved = true, guard = 0;
  while (moved && guard++ < 50) {
    moved = false;
    for (const [cs, ce] of closed) {
      if (out >= cs && out < ce) { out = ce; moved = true; }
    }
  }
  return out;
}

/**
 * วางล็อตทั้งคิวลงบนกรอบเวลา (กะเดียว หรือหลายกะต่อกันจาก `buildHorizon`)
 * @param {Array}    o.breaks   ช่วงพักตามนโยบาย
 * @param {Array}    o.closed     ช่วงที่โรงงานไม่เดินเลย (วันหยุดที่ขอบเขตข้ามไป) — กินเวลาเหมือนพัก
 * @param {number}   o.rowSpanMs  ความยาว 1 บรรทัดที่คนมอง (โหมดหลายกะ = 1 กะ) — ใช้กับช่องนามธรรมเท่านั้น
 * @param {Function} [o.pinBase]  (lot) → ms ต้นทางที่ `start_offset_min` นับจาก (ดู `makePinBase`)
 *                                ไม่ส่ง = นับจาก `startMs` (จอกะเดียว) · คืน `null` = ตรึงไม่ได้
 * @returns {{ boxes, endMs, overflowMin, unknownCount, setupUnknownCount }}
 */
export function layoutLots({
  lots = [], ctOf = () => null, pairOf = () => null, dieOf = () => null, rule = null,
  startMs, endMs, breaks = [], closed = [], rowSpanMs = null, pinBase = null,
} = {}) {
  const active = sortBySeq(lots.filter(ACTIVE_LOT));
  const span = (endMs || 0) - (startMs || 0);
  /* หยุดเดินเครื่องเพราะอะไรก็ตาม (พัก + วันหยุดที่ข้าม) = เวลาหยุดนับเหมือนกัน */
  const stops = closed.length ? [...breaks, ...closed] : breaks;
  /* พิกัด % ใช้ได้กับจอกะเดียว — โหมดหลายกะหั่นด้วย `sliceBySegments` แล้วคิดพิกัดต่อบรรทัดเอง */
  const pctOf = (ms) => (span > 0 ? ((ms - startMs) / span) * 100 : 0);
  const slotMs = unknownSlotMs(rowSpanMs || span);
  const boxes = [];
  let cursor = startMs;
  let pinnedCount = 0, pinOverlapCount = 0, pinOrphanCount = 0;
  let afterUnknown = false;          // มีกล่องที่คำนวณเวลาไม่ได้มาก่อน ⇒ เวลาหลังจากนี้เชื่อไม่ได้
  let unknownCount = 0, setupUnknownCount = 0;
  let prevLot = null;

  active.forEach((lot, i) => {
    /* ── ① เวลาเปลี่ยนรุ่นก่อนเริ่มล็อตนี้ ── */
    const fromDie = prevLot ? dieOf(prevLot) : null;
    const toDie = dieOf(lot);
    const su = setupMinutes({ fromDie, toDie, rule });
    const setupKnown = su.min != null;
    if (!setupKnown && i > 0) setupUnknownCount++;
    const setupMs = (su.min || 0) * 60000;
    /* ⏭️ ไม่เริ่มงานกลางวันหยุด/กลางเวลาพัก — ขยับไปที่เวลาเปิดถัดไปก่อนเสมอ */
    const setupStart = nextOpenMs(cursor, stops);
    cursor = setupStart + setupMs;

    /* ── ② เวลาผลิตของล็อต ── */
    let runMin = lotRunMin(lot, ctOf);
    /* 👯 คู่ RH/LH ที่วางติดกัน = ปั๊มจังหวะเดียวกัน ⇒ ใบหลังกินเพิ่มแค่ส่วนที่เกิน */
    const pairedWithPrev = !!(prevLot && pairOf(lot.mat_no) && pairOf(lot.mat_no) === prevLot.mat_no);
    if (pairedWithPrev && runMin != null) {
      const prevRun = lotRunMin(prevLot, ctOf);
      runMin = prevRun == null ? runMin : Math.max(0, runMin - prevRun);
    }
    const noCt = runMin == null;
    if (noCt) unknownCount++;

    /* ── 🧲 เวลาเริ่มที่คนตรึงเอง (2026-12-01 · user เลือกแบบ ค "ลากตามเวลาจริง") ──
       `start_offset_min` = นาทีนับจากต้นกะ · **`null` = ระบบคิดให้ = พฤติกรรมเดิมเป๊ะ**
       🔴 ตรึงแล้ว **ใช้เวลานั้นตรงๆ ห้ามดัด** — ถึงจะทับล็อตก่อนหน้าก็ยังวาดตามที่ตรึง
          แล้วติดธง `pinOverlap` ให้จอเขียนบอก (ดัดให้เงียบ = คนวางแผนไม่รู้ว่าแผนชนกัน) */
    const pinMinRaw = pinnedOffsetMin(lot);
    /* 🔴 ต้นทางของ `start_offset_min` = **ต้นกะของล็อตตัวเอง** ไม่ใช่ต้นกรอบที่กำลังดู
       (เปิดหน้าคนละวัน = ต้นกรอบเลื่อน ⇒ ถ้านับจากต้นกรอบ กล่องที่ตรึงไว้จะเดินหนีเงียบๆ)
       🔴 หาต้นกะของล็อตไม่เจอ (กะนั้นไม่อยู่ในกรอบ/ข้อมูลกะเสีย) = **ไม่ตรึง + นับไว้ให้จอบอก**
          ห้ามถอยไปใช้ต้นกรอบแทน — นั่นคือวาดเวลาผิดแบบดูไม่ออก */
    const baseMs = pinMinRaw == null ? null
      : (typeof pinBase === 'function' ? pinBase(lot) : startMs);
    const pinMin = (pinMinRaw != null && Number.isFinite(baseMs)) ? pinMinRaw : null;
    if (pinMinRaw != null && pinMin == null) pinOrphanCount += 1;
    const pinnedMs = pinMin == null ? null : baseMs + pinMin * 60000;
    if (pinnedMs != null) pinnedCount += 1;
    const pinOverlap = pinnedMs != null && pinnedMs < cursor;
    if (pinOverlap) pinOverlapCount += 1;
    const boxStart = pinnedMs != null ? pinnedMs : nextOpenMs(cursor, stops);
    const boxEnd = noCt
      ? boxStart + slotMs                            // ช่องนามธรรม กันกล่องทับกัน (ดูหมายเหตุที่ค่าคงที่)
      : stretchOverBreaks(boxStart, boxStart + runMin * 60000, stops);
    cursor = Math.max(cursor, boxEnd);   // ล็อตที่ตรึงเวลาไว้ก่อนหน้า ห้ามดึงคิวถอยหลัง (ล็อตถัดไปจะทับใบที่ยังเดินอยู่)
    /* 🔴 คำนวณไม่ได้แม้แต่กล่องเดียว = เวลาของ**ทุกกล่องถัดไป**เชื่อไม่ได้ ต้องติดธงต่อกันไป */
    if (noCt) afterUnknown = true;

    boxes.push({
      lot, seq: i + 1,
      setupStartMs: setupStart, setupMs, setupKnown, setupState: su.state,
      startMs: boxStart, endMs: boxEnd,
      runMin: noCt ? null : runMin,
      noCt, pairedWithPrev, afterUnknown,
      /* 🧲 ตรึงเวลาเอง — จอต้องวาดต่างจากกล่องที่ระบบคิดให้ (ไม่งั้นคนไม่รู้ว่าตัวไหนล็อกอยู่) */
      pinnedMin: pinMin, pinOverlap,
      /* พิกัดบนราง (%) — กล่องที่คำนวณไม่ได้ให้ชั้นจอใส่ความกว้างขั้นต่ำเอง */
      leftPct: pctOf(boxStart),
      /* 🔴 `widthPct: null` = "ความยาวนี้ไม่ได้สเกลกับเวลา" — จอต้องวาดต่างจากกล่องปกติ
         (`nominalPct` คือความกว้างของช่องนามธรรมไว้ให้จอใช้วางไม่ให้ทับกัน) */
      widthPct: !noCt ? pctOf(boxEnd) - pctOf(boxStart) : null,
      nominalPct: pctOf(boxEnd) - pctOf(boxStart),
      setupLeftPct: pctOf(setupStart),
      setupWidthPct: setupMs > 0 ? pctOf(setupStart + setupMs) - pctOf(setupStart) : 0,
    });
    prevLot = lot;
  });

  return {
    boxes,
    endMs: cursor,
    /* ล้นปลายกะกี่นาที — `null` เมื่อมีกล่องที่คำนวณไม่ได้ (ตอบไม่ได้ ห้ามบอก 0) */
    overflowMin: unknownCount > 0 ? null : Math.max(0, Math.round((cursor - endMs) / 60000)),
    unknownCount, setupUnknownCount,
    /* กี่ล็อตถูกตรึงเวลาเอง · ตรึงแล้วชนของก่อนหน้า · ตรึงไว้แต่หาต้นกะไม่เจอ — จอต้องเขียนบอกทั้ง 3 */
    pinnedCount, pinOverlapCount, pinOrphanCount,
  };
}

/* ── 🧲 เวลาเริ่มที่คนตรึงเอง ─────────────────────────────────────────────────────
   🔴 **ไม่มีค่า = ระบบคิดให้เอง ไม่ใช่ 0** (`Number(null)` = 0 ⇒ ตรึงไว้ต้นกะทั้งกระดานเงียบๆ)
   ค่าติดลบ/ไม่ใช่ตัวเลข = ถือว่าไม่ได้ตรึง (ข้อมูลเสีย ห้ามวาดนอกกรอบกะ) */
export function pinnedOffsetMin(lot) {
  const v = lot?.start_offset_min;
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return null;
  return Math.round(n);
}

/** แปลงตำแหน่งที่ปล่อยเมาส์ → "นาทีจากต้นกะ" สำหรับตรึงเวลา
 *  @param {number} a.ratio   สัดส่วนบนราง 0..1 (จอคิดจาก clientX − rectLeft ÷ rectWidth)
 *  @param {number} a.spanMin ความยาวรางเป็นนาที
 *  @param {number} [a.snapMin] ปัดเป็นช่วงละกี่นาที (ดีฟอลต์ 5 — ลากให้ตรงนาทีเดียวเป๊ะทำไม่ได้จริง)
 *  @returns {number|null} นาทีจากต้นกะ · อ่านค่าไม่ได้ = `null` (จอต้องไม่เขียนค่ามั่ว)
 */
export function dropToOffsetMin({ ratio, spanMin, snapMin = 5 } = {}) {
  const r = Number(ratio), span = Number(spanMin), step = Number(snapMin) || 1;
  if (!Number.isFinite(r) || !Number.isFinite(span) || span <= 0) return null;
  const clamped = Math.max(0, Math.min(1, r));
  return Math.max(0, Math.round((clamped * span) / step) * step);
}

/** ตรึงเวลาให้ล็อตหนึ่ง (immutable) · `null` = ปลดการตรึง กลับไปให้ระบบคิดเอง */
export function pinLotStart(lots = [], lotId, offsetMin) {
  const v = offsetMin === null || offsetMin === undefined ? null : Math.max(0, Math.round(Number(offsetMin)));
  return (lots || []).map(l => (l.id === lotId
    ? { ...l, start_offset_min: Number.isFinite(v) ? v : null }
    : l));
}

/** 🧲 สร้างตัวหาต้นทางของการตรึงเวลา — "ล็อตนี้นับนาทีจากต้นกะไหน"
 *  🔴 กรอบหลายกะ (`segments` มีของจริง) = จับจาก **กะของล็อตเอง** (`work_date`+`shift`)
 *     ⇒ เปิดหน้าคนละวันแล้วกล่องที่ตรึงยังอยู่ที่เดิมของมัน
 *  🔴 จอกะเดียว (ไม่ส่ง `segments`) = นับจากต้นกรอบ = พฤติกรรมเดิมเป๊ะ
 *  🔴 หาไม่เจอ = `null` **ห้ามถอยไปใช้ต้นกรอบ** (เวลาผิดแบบดูไม่ออก)
 */
export function makePinBase({ segments = [], startMs = null } = {}) {
  const segs = Array.isArray(segments) ? segments.filter(Boolean) : [];
  if (!segs.length) return () => (Number.isFinite(startMs) ? startMs : null);
  const ix = {};
  segs.forEach(sg => { if (sg.workDate && sg.shift) ix[`${sg.workDate}|${sg.shift}`] = sg.startMs; });
  return (lot) => {
    const k = `${lot?.work_date}|${lot?.shift}`;
    const v = ix[k];
    return Number.isFinite(v) ? v : null;
  };
}

/** 🧲 ตรึงล็อตลง "กะ + นาทีในกะนั้น" — ตัวเดียวที่ย้ายล็อตข้ามกะ/ข้ามวันด้วยการลาก
 *  (01/12 · user เลือกแบบ ค *"ลากตามเวลาจริง + ข้ามกะ/ข้ามวัน"*)
 *  🔴 ต้องเขียน `work_date`/`shift` ของกะที่ปล่อยลงไปพร้อมกัน — ไม่เขียน = ต้นทางการนับนาที
 *     ยังเป็นกะเดิม แล้วกล่องจะไปโผล่คนละที่กับที่คนปล่อยมือ
 *  🔴 `offsetMin` อ่านไม่ได้ = **คืนลิสต์เดิมไม่แตะอะไร** (ให้จอบอกว่าปล่อยไม่สำเร็จ ห้ามเดา 0)
 */
export function pinLotToSeg(lots = [], lotId, seg = null, offsetMin = null) {
  const v = offsetMin === null || offsetMin === undefined ? null : Math.round(Number(offsetMin));
  if (v == null || !Number.isFinite(v) || v < 0) return lots;
  const at = (seg && seg.workDate && seg.shift) ? { work_date: seg.workDate, shift: seg.shift } : {};
  return (lots || []).map(l => (l.id === lotId ? { ...l, ...at, start_offset_min: v } : l));
}

/* ── 🧲 ลากสลับลำดับ — ย้ายล็อต `dragId` ไปอยู่ตำแหน่งที่ `toIndex` (0-based) ──────────
   คืนลิสต์ใหม่ที่ `seq` ต่อเนื่องแล้ว · ไม่แตะของเดิม (immutable)
   ⚠️ `toIndex` คือตำแหน่งใน**ลิสต์ที่เอาตัวลากออกแล้ว** (semantics ของ insertion point) */
export function reorderTo(lots = [], dragId, toIndex) {
  const arr = sortBySeq(lots.filter(ACTIVE_LOT));
  const rest = lots.filter(l => !ACTIVE_LOT(l));
  const from = arr.findIndex(l => l.id === dragId);
  if (from < 0) return lots;
  const moved = arr[from];
  const without = arr.filter((_, i) => i !== from);
  const at = Math.max(0, Math.min(without.length, toIndex));
  const next = [...without.slice(0, at), moved, ...without.slice(at)];
  return [...next.map((l, i) => ({ ...l, seq: i + 1 })), ...rest];
}

/* ── ป้ายเวลาบนหัวราง (ทุก N ชั่วโมง) ─────────────────────────────────────────────
   คืน [{ ms, pct, label }] · ใช้เวลาไทยจากตัว Date โดยตรง (กรอบกะประกอบมาจากฝั่งหน้าแล้ว) */
export function hourTicks(startMs, endMs, everyHours = 1) {
  const out = [];
  if (!startMs || !endMs || endMs <= startMs) return out;
  const span = endMs - startMs;
  const step = everyHours * 3600000;
  const first = Math.ceil(startMs / step) * step;
  for (let ms = first; ms <= endMs; ms += step) {
    const d = new Date(ms);
    out.push({ ms, pct: ((ms - startMs) / span) * 100, label: `${String(d.getHours()).padStart(2, '0')}:00` });
  }
  return out;
}

/* ── 📡 เลน "ของจริง" — ใบผลิตที่หน้างานเปิดจริง วางบนแกนเวลาเดียวกับแผน ─────────────
   (2026-12-01 · user: *"หน้านี้ยังไม่ sync กับ timeline ปัจจุบันของไลน์ผลิตเลย …
    โดยที่เห็นว่ามีงานอะไรที่ผลิตเปิดไว้บ้าง ตรงมั้ย มอนิเตอร์ตรงนี้"*)

   🔴🔴 **เลนนี้อ่านอย่างเดียว ลากไม่ได้** — เป็นสิ่งที่เกิดขึ้นไปแล้ว
      ลากได้ = จอโกหกว่าอดีตเป็นอีกแบบ (กฎเดียวกับ `PlanFrameRow` Layer 2)
   🔴 **การลากกรอบแผนไม่แตะใบผลิตสักแถว** (user ย้ำ 01/12 "ไม่เกี่ยวกับใบที่ผลิตเปิดนะ")

   🔴 ใบที่ยังไม่ปิด = **ยังไม่รู้ว่าจบเมื่อไหร่** ⇒ วาดถึง `now` + ธง `openEnded`
      (วาดเป็นกล่องปิดสนิท = จอบอกว่างานจบแล้วทั้งที่ยังเดินอยู่)
   🔴 ใบที่ไม่มีเวลาเปิด = วางบนแกนเวลาไม่ได้ ⇒ **ไม่ทิ้ง** คืนใน `undated` ให้จอเขียนว่ากี่ใบ */

/** @param {Array} a.orders  prod_orders [{ id, mat_no, opened_at, confirmed_at, stopped_at, ... }]
 *  @param {Set|Array} a.plannedMats  MAT ที่อยู่ในแผน — ใช้ตอบ "ตรงมั้ย"
 *  @param {string|number} a.now  เวลาปัจจุบัน (รับเข้ามาเสมอ เพื่อให้เทสตรึงเวลาได้)
 *  @returns {{ boxes:Array, undated:number, offPlan:number }}
 */
export function layoutActual({ orders = [], startMs, endMs, plannedMats = [], now = null } = {}) {
  const span = (endMs || 0) - (startMs || 0);
  const pctOf = (ms) => (span > 0 ? ((ms - startMs) / span) * 100 : 0);
  const planned = plannedMats instanceof Set ? plannedMats : new Set(plannedMats || []);
  const nowMs = now == null ? Date.now() : (typeof now === 'number' ? now : Date.parse(now));
  const boxes = [];
  let undated = 0, offPlan = 0;

  (orders || []).forEach(o => {
    if (!o) return;
    const open = Date.parse(o.opened_at || o.first_opened_at || '');
    /* 🔴 ไม่รู้เวลาเปิด = วางไม่ได้ **ห้ามเดาว่าเริ่มต้นกะ** — นับไว้ให้จอบอก */
    if (!Number.isFinite(open)) { undated += 1; return; }
    /* 🔴 "เวลาปิดของใบผลิต" มีสูตรเดียว = `orderCloseMs()` (`utils/oee.js`)
       ห้ามอ่าน `confirmed_at || stopped_at` เอง — ใบ `imported`/ยกยอด/ยกเลิก คนละช่อง
       (ด่าน `order-close-single-entry`) · คืน null = ใบยังเปิดอยู่ ⇒ ลากถึง "ตอนนี้" */
    const endRaw = orderCloseMs(o);
    const openEnded = endRaw == null || !Number.isFinite(endRaw);
    const end = openEnded ? Math.max(open, Number.isFinite(nowMs) ? nowMs : open) : endRaw;
    /* อยู่นอกกรอบเวลาที่กำลังดู = ไม่ใช่ของบรรทัดนี้ (ไม่นับเป็น undated — มันมีเวลา แค่คนละช่วง) */
    if (end < startMs || open > endMs) return;
    const inPlan = planned.has(String(o.mat_no));
    if (!inPlan) offPlan += 1;
    boxes.push({
      order: o, mat_no: o.mat_no,
      startMs: open, endMs: end, openEnded, inPlan,
      leftPct: pctOf(Math.max(open, startMs)),
      widthPct: Math.max(0, pctOf(Math.min(end, endMs)) - pctOf(Math.max(open, startMs))),
    });
  });
  boxes.sort((a, b) => a.startMs - b.startMs);
  return { boxes, undated, offPlan };
}
