/* ⏳ Store Raw — "กำลังสะสม → จะต้องจ่ายเร็วๆ นี้" (2026-12-09 · คำสั่ง user ข้อ 3)
   user: *"Store raw : สั่งผลิต (ตู้สะสม) , สถานะ Kanban มีไหม"* → เคาะ "ทำทั้ง 2 ข้อ"

   ปัญหา: ใบเบิกวัตถุดิบ (`raw_withdrawal_requests`) เกิด **ตอนใบล็อตออกแล้วเท่านั้น**
   (trigger `fn_explode_child_demand`: ยอดสะสม `child_demand_accumulator` ครบ `lot_size` ⇒ ออกใบล็อต
    ⇒ วน `bom_items` ของพาร์ทลูก ออกใบเบิก `lot × qty_per_unit` ต่อบรรทัด)
   ⇒ สโตร์ Raw ไม่เห็นล่วงหน้าว่าล็อตไหนใกล้ครบ เตรียมของก่อนไม่ได้

   ไฟล์นี้ = พยากรณ์ "ใบเบิกที่จะเกิด" จากตัวสะสมตัวเดิม — **ดูอย่างเดียว ไม่สร้างใบ ไม่เขียน DB**
   🔴 สูตรต้องตรงกับ trigger: จำนวน = `lot_size × qty_per_unit` ของทุกบรรทัด BOM ที่ active (ไม่ใช่ยอดสะสม)
   🔴 ของซื้อ 3xx/5xx ในตัวสะสม ไปเป็น **ใบสั่งซื้อ** ไม่ใช่ใบล็อต (`fn_child_short`) ⇒ ตัดออก นับแยก
   🔴 กฎความซื่อสัตย์ของจอ — กองที่พยากรณ์ไม่ได้ต้องนับให้จอเขียนบอก ห้ามกลืน:
      `noLot` (ยังไม่ตั้ง lot_size = ไม่มีวันออกใบ) · `noBom` (ไม่มี BOM = ออกใบล็อตแต่ไม่มีใบเบิก)
      · BOM อ่านไม่ได้ = `bomFailed` ⇒ จอเขียน "ยังสรุปไม่ได้" ห้ามโชว์ลิสต์ว่าง
   pure — ไม่แตะ DB/React · เทส `__tests__/rawForecast.test.mjs` */
import { groupAccumulator } from './pullAccumulator.js';
import { storeOfMat } from './storeOps.js';

const num = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const key = (m) => String(m ?? '').trim().toUpperCase();

/** ของซื้อ (3xx/5xx) — ตัวสะสมของมันออกใบสั่งซื้อ ไม่ใช่ใบล็อต */
export const isPurchasedAccMat = (mat) => ['ext', 'raw'].includes(storeOfMat(mat));

/**
 * @param {object} p
 * @param {Array}  p.accumulator  แถว `child_demand_accumulator` (pending_qty > 0)
 * @param {object} p.lotSizeMap   mat_no → lot_size
 * @param {object|null} p.bomByChild  KEY(child mat) → [{ mat_no, part_name, qty_per_unit }] · null = ยังไม่โหลด/อ่านไม่ได้
 * @param {number} [p.now]
 * @returns {{ items: Array, sources: number, noLot: number, noBom: string[], purchased: number, bomFailed: boolean }}
 *   item = { raw_mat_no, part_name, qty, maxPct, ready, sources: [{ child_mat_no, part_name, lot, pending, pct, ready, perLot }] }
 */
export function buildRawForecast({ accumulator, lotSizeMap = {}, bomByChild = null, now = Date.now() }) {
  const made = (accumulator || []).filter(r => num(r?.pending_qty) > 0 && !isPurchasedAccMat(r?.child_mat_no));
  const purchased = (accumulator || []).filter(r => num(r?.pending_qty) > 0 && isPurchasedAccMat(r?.child_mat_no)).length;
  const g = groupAccumulator(made, lotSizeMap, now);
  const withLot = [...g.ready, ...g.waiting];
  const out = { items: [], sources: withLot.length, noLot: g.noLot.length, noBom: [], purchased, bomFailed: bomByChild == null };
  if (bomByChild == null) return out;

  const byRaw = new Map();
  for (const a of withLot) {
    const lines = bomByChild[key(a.child_mat_no)] || [];
    const used = lines.filter(b => b?.mat_no && num(b.qty_per_unit) > 0);
    if (!used.length) { out.noBom.push(a.child_mat_no); continue; }
    const ready = num(a.pending_qty) >= a.lot;
    for (const b of used) {
      const k = key(b.mat_no);
      const perLot = a.lot * num(b.qty_per_unit);
      let it = byRaw.get(k);
      if (!it) { it = { raw_mat_no: String(b.mat_no).trim(), part_name: b.part_name || '', qty: 0, maxPct: 0, ready: false, sources: [] }; byRaw.set(k, it); }
      it.qty += perLot;
      it.maxPct = Math.max(it.maxPct, a.pct ?? 0);
      it.ready = it.ready || ready;
      it.sources.push({ child_mat_no: a.child_mat_no, part_name: a.part_name || '', lot: a.lot, pending: num(a.pending_qty), pct: a.pct, ready, perLot });
    }
  }
  out.items = [...byRaw.values()]
    .map(it => ({ ...it, sources: it.sources.sort((x, y) => (y.pct ?? 0) - (x.pct ?? 0)) }))
    .sort((x, y) => (y.maxPct - x.maxPct) || (y.qty - x.qty));
  return out;
}
