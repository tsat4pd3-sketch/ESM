/* 🧱 ขั้นของ "ใบเบิกวัตถุดิบของใบล็อต" (raw_withdrawal_requests · DR) — 2026-12-08 · คำสั่ง user
   "กรอบด้านล่าง ฟังก์ชั่นการทำงานจะต้องเหมือนด้านบน" ⇒ 3 ขั้น + สแกน เหมือนใบเบิก-ส่งเข้าไลน์ (wip_replenish_requests)

   🔴 `status` ในฐานยังเป็นชุดเดิม pending / issued / cancelled (ปิดล็อต · fn_raw_lot_owned · FlowTower อ่านอยู่)
      ⇒ ขั้นย่อยหลัง "จ่าย" ดูจาก timestamp — ตัดสินที่นี่ที่เดียว ห้ามเทียบคอลัมน์เองในหน้า
   · issued ที่ไม่มี picked_at = ใบเก่าก่อน 08/12 (กด "จ่ายวัตถุดิบ" ปุ่มเดียว) = จบแล้ว ไม่เข้าคิวส่ง/รับ */

/** 'pending' | 'preparing' | 'delivered' | 'done' | 'cancelled' */
export function rawStage(r) {
  if (!r) return 'pending';
  if (r.status === 'cancelled') return 'cancelled';
  if (r.status !== 'issued') return 'pending';
  if (r.received_at || !r.picked_at) return 'done';
  return r.delivered_at ? 'delivered' : 'preparing';
}

/** ใบที่สโตร์ยังมีงานต้องทำ (นับในแท็บ) */
export const rawStoreOpen = (r) => ['pending', 'preparing'].includes(rawStage(r));

/** แปลงใบวัตถุดิบเป็นรูป "ใบขอ" ที่ PickScanModal / DeliverScanModal อ่าน
    (mat_no · part_name · request_qty · line_name = ไลน์ที่ผลิตล็อต · picked_qty) */
export function rawAsRequest(r, lot) {
  return {
    ...r,
    __kind: 'raw',
    mat_no: r.raw_mat_no,
    request_qty: r.qty,
    line_name: lot?.source_line || null,
    uom: null,
  };
}

/** คอลัมน์ที่ใบวัตถุดิบรับจาก payload ของโมดัลสแกน (ตัวอื่นของใบ wip ทิ้ง — กันเขียนคอลัมน์ที่ไม่มี) */
export const RAW_GATE_COLS = [
  'picked_gate', 'picked_qty', 'picked_scan_raw', 'picked_override_reason', 'picked_override_by_name', 'picked_at', 'picked_by_name',
  'delivered_gate', 'delivered_point_id', 'delivered_point_name', 'delivered_override_reason', 'delivered_override_by_name', 'delivered_at', 'delivered_by',
  'sap_pending_qty', 'sap_pending_note', 'sap_pending_at', 'sap_pending_by_name',
];
export function rawGatePayload(payload) {
  const out = {};
  RAW_GATE_COLS.forEach(k => { if (payload && payload[k] !== undefined) out[k] = payload[k]; });
  return out;
}
