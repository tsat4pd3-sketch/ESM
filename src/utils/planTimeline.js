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
 * @returns {{ boxes, endMs, overflowMin, unknownCount, setupUnknownCount }}
 */
export function layoutLots({
  lots = [], ctOf = () => null, pairOf = () => null, dieOf = () => null, rule = null,
  startMs, endMs, breaks = [], closed = [], rowSpanMs = null,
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
  let pinnedCount = 0, pinOverlapCount = 0;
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
    const pinMin = pinnedOffsetMin(lot);
    const pinnedMs = pinMin == null ? null : startMs + pinMin * 60000;
    if (pinnedMs != null) pinnedCount += 1;
    const pinOverlap = pinnedMs != null && pinnedMs < cursor;
    if (pinOverlap) pinOverlapCount += 1;
    const boxStart = pinnedMs != null ? pinnedMs : nextOpenMs(cursor, stops);
    const boxEnd = noCt
      ? boxStart + slotMs                            // ช่องนามธรรม กันกล่องทับกัน (ดูหมายเหตุที่ค่าคงที่)
      : stretchOverBreaks(boxStart, boxStart + runMin * 60000, stops);
    cursor = boxEnd;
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
    /* กี่ล็อตถูกตรึงเวลาเอง · กี่ล็อตที่ตรึงแล้วชนของก่อนหน้า — จอต้องเขียนบอกทั้งคู่ */
    pinnedCount, pinOverlapCount,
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
