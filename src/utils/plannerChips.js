/* ══ 🧭 PLANNER ของบอร์ด Heijunka — คาดเวลาเสร็จ + ต้องเปิด OT ไหม (2026-12-21) ══
   เดิมก๊อป 2 ที่ (Dashboard · Management) ⇒ แก้ที่หนึ่งอีกที่ไม่ตาม · ห้ามเขียนกลับเข้าหน้า
   · กะเช้า: OT ต่อท้ายกะ — เลิกปกติ 17:30 · OT ได้ถึง 20:00
   · กะดึก: OT อยู่หัวกะ — เข้าปกติ 22:30 ถึง 08:00 · เปิด OT = เข้า 20:00
   · ยืดคร่อมเวลาพัก = `stretchOverBreaks()` เท่านั้น */
import { stretchOverBreaks } from './heijunkaQueue.js';
import { tr } from './i18n.js';

const H = 3600000;

/**
 * @param {Array}  items     ใบบนบอร์ดที่จัดคิวแล้ว (`positionedForCards` ทุกแถวรวมกัน) — { o, endMs, occupiedEndMs }
 * @param {Object} ctByMatNo mat → cycle time (วินาที)
 * @param {Array}  breaks    ช่วงพัก [[startMs, endMs]] (`allBreaksOnce(line)`)
 * @param {Object} [edi]     { demandByMat, stockByMat } — ส่งมา = กะดึกที่ยังไม่มีใบ ตอบจากรอบส่งลูกค้าของพรุ่งนี้แทน
 * @returns {Array<{ color, text }>}
 */
export function plannerChipsOf({ items = [], ctByMatNo = {}, breaks = [], gridStartMs, gridEndMs, nowMs, isHistorical, isFutureDay, fmtMs, edi = null }) {
  const DAY_REG_END  = gridStartMs + 9.5  * H;   // 17:30
  const DAY_OT_END   = gridStartMs + 12   * H;   // 20:00
  const NIGHT_OT_IN  = gridStartMs + 12   * H;   // 20:00 (เข้าแบบเปิด OT)
  const NIGHT_REG_IN = gridStartMs + 14.5 * H;   // 22:30 (เข้าปกติ)
  const FRAME_END    = gridEndMs;                // 08:00
  const finishFrom = (startMs, workMs) => stretchOverBreaks(startMs, startMs + workMs, breaks);
  const chips = [];
  const add = (color, text) => chips.push({ color: `var(--${color})`, text });

  ['day', 'night'].forEach(shift => {
    let remainCards = 0, remainQty = 0, projEndMs = null, noCt = 0, workMs = 0, started = false;
    items.forEach(item => {
      if (item.o.shift !== shift) return;
      if (item.o.isDone || (item.o.qty_actual || 0) > 0) started = true;
      if (item.o.isDone || item.o.isCarry) return;
      remainCards++;
      const rq = Math.max(0, (item.o.qty || 0) - (item.o.qty_actual || 0));
      remainQty += rq;
      const ct = ctByMatNo[item.o.mat_no] || 0;
      if (ct > 0) workMs += rq * ct * 1000; else noCt++;
      const end = Math.max(item.endMs, item.occupiedEndMs);
      projEndMs = projEndMs == null ? end : Math.max(projEndMs, end);
    });

    if (edi && shift === 'night' && !remainCards && !isHistorical && !isFutureDay && nowMs < NIGHT_REG_IN) {
      ediChips({ edi, ctByMatNo, finishFrom, NIGHT_OT_IN, NIGHT_REG_IN, FRAME_END, nowMs, fmtMs, add });
      return;
    }
    if (!remainCards) return;
    if (isHistorical) {
      add('red', `${tr("งานไม่จบในกะ")} ${remainCards} ${tr("ใบ")} (~${remainQty.toLocaleString()} ${tr("ชิ้น")})`);
      return;
    }
    if (isFutureDay || projEndMs == null) return;
    if (noCt === remainCards) {
      add('muted', `${tr("คาดการณ์ไม่ได้ — งานค้าง")} ${remainCards} ${tr("ใบไม่มี")} cycle time`);
      return;
    }
    const proj = `~${fmtMs(projEndMs)}`;
    if (shift === 'day') {
      const otMin = Math.ceil((projEndMs - DAY_REG_END) / 60000);
      if (projEndMs <= DAY_REG_END) add('green', `${tr("คาดเสร็จ")} ${proj} — ${tr("จบในเวลาปกติ (ก่อน 17:30) ไม่ต้องเปิด")} OT`);
      else if (projEndMs <= DAY_OT_END) add('amber', `${tr("คาดเสร็จ")} ${proj} — ${tr("ต้องเปิด")} OT ~${otMin} ${tr("นาที (เลิก 17:30 → ผลิตถึง")} ${proj})`);
      else add('red', `${tr("คาดเสร็จ")} ${proj} — ${tr("เกินกรอบ OT (20:00) ควรวางแผนยกยอด/เพิ่มกำลังผลิต")}`);
      return;
    }
    // กะดึกยังไม่เริ่ม = ตัดสินใจ: เข้า 22:30 ทันไหม หรือต้องเรียกเข้า 20:00
    if (nowMs < NIGHT_REG_IN && !started) {
      const normal = finishFrom(Math.max(NIGHT_REG_IN, nowMs), workMs);
      if (normal <= FRAME_END) {
        add('green', `${tr("เข้างานปกติ 22:30 ทัน — คาดเสร็จ")} ~${fmtMs(normal)} (${tr("ก่อน 08:00) ไม่ต้องเปิด")} OT`);
        return;
      }
      const ot = finishFrom(Math.max(NIGHT_OT_IN, nowMs), workMs);
      if (ot <= FRAME_END) add('amber', `${tr("ต้องเปิด OT เข้า 20:00 — คาดเสร็จ")} ~${fmtMs(ot)} (${tr("ถ้าเข้า 22:30 จะจบ")} ~${fmtMs(normal)} ${tr("เกิน")} 08:00)`);
      else add('red', `${tr("เกินกำลังกะดึกแม้เข้า 20:00 (คาดเสร็จ")} ~${fmtMs(ot)}) — ${tr("ควรวางแผนยกยอด/เพิ่มกำลัง")}`);
      return;
    }
    // กะดึกเริ่มผลิตแล้ว = ใช้คิวจริงเทียบขอบกะ 08:00
    if (projEndMs <= FRAME_END) add('green', `${tr("คาดเสร็จ")} ${proj} — ${tr("จบภายในกะ (ก่อน")} 08:00)`);
    else add('red', `${tr("คาดเสร็จ")} ${proj} — ${tr("เกิน 08:00 ควรวางแผนยกยอดไปกะถัดไป")}`);
  });
  return chips;
}

/* 📡 กะดึกยังไม่เปิดใบเลย — ใช้รอบส่งลูกค้าของพรุ่งนี้ (หัก stock FG พร้อมส่งก่อน) ตอบว่าต้องเรียกเข้า 20:00 ไหม */
function ediChips({ edi, ctByMatNo, finishFrom, NIGHT_OT_IN, NIGHT_REG_IN, FRAME_END, nowMs, fmtMs, add }) {
  const { demandByMat = {}, stockByMat = {} } = edi;
  let ediQty = 0, w = 0, noCtQty = 0, stockUsed = 0, grossQty = 0;
  Object.entries(demandByMat).forEach(([mat, q]) => {
    grossQty += q;
    const used = Math.min(stockByMat[mat] || 0, q);
    stockUsed += used;
    const net = q - used;
    if (net <= 0) return;
    ediQty += net;
    const ct = ctByMatNo[mat] || 0;
    if (ct > 0) w += net * ct * 1000; else noCtQty += net;
  });
  if (ediQty <= 0) {
    if (stockUsed > 0) add('green', `EDI ${tr("ส่งพรุ่งนี้")} ${grossQty.toLocaleString()} ${tr("ชิ้น — stock พร้อมส่งครอบทั้งหมด ไม่ต้องผลิตเพิ่มคืนนี้")}`);
    return;
  }
  const note = stockUsed > 0 ? ` · ${tr("หัก")} stock ${stockUsed.toLocaleString()} ${tr("แล้ว")}` : '';
  if (w <= 0) {
    add('muted', `EDI: ${tr("งานส่งพรุ่งนี้")} ${ediQty.toLocaleString()} ${tr("ชิ้น แต่ไม่มี cycle time — คาดการณ์ไม่ได้")}${note}`);
    return;
  }
  const tail = noCtQty > 0 ? ` (+${noCtQty.toLocaleString()} ${tr("ชิ้นไม่มี")} CT)` : '';
  const head = `EDI ${tr("ต้องผลิตคืนนี้")} ${ediQty.toLocaleString()} ${tr("ชิ้น")}${note} — `;
  const normal = finishFrom(Math.max(NIGHT_REG_IN, nowMs), w);
  if (normal <= FRAME_END) { add('green', `${head}${tr("เข้าปกติ 22:30 ทัน คาดเสร็จ")} ~${fmtMs(normal)}${tail}`); return; }
  const ot = finishFrom(Math.max(NIGHT_OT_IN, nowMs), w);
  if (ot <= FRAME_END) add('amber', `${head}${tr("ควรเรียกเข้า 20:00 (คาดเสร็จ")} ~${fmtMs(ot)} · ${tr("ถ้าเข้า 22:30 จบ")} ~${fmtMs(normal)})${tail}`);
  else add('red', `${head}${tr("เกินกำลังแม้เข้า 20:00 (คาดเสร็จ")} ~${fmtMs(ot)}) ${tr("วางแผนล่วงหน้า")}${tail}`);
}
