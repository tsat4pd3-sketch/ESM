/* ══ 📦 Store Usage — คอลัมน์ + ตัวโหลดที่หน้า ใบของฉัน / รวมยอดจอง / รับเข้า / จ่ายของ ใช้ร่วมกัน (25/12) ══
   ทุกตัวคืน error ออกมาเสมอ (ห้ามกลืน — "ไม่มีข้อมูล" ทั้งที่อ่านไม่ได้ = จอโกหก) */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchAllPages, fetchByIds } from '../../utils/fetchByIds';

export const ITEM_EMBED = 'su_items(mat_no, name, uom, unit_price, store_qty, pack_qty, order_rule)';
export const BOOK_COLS = 'id, cost_center, month, status, sap_reserv_no, reject_reason, wf_instance_id, created_by, created_by_name, approved_at, confirmed_at, confirmed_by_name, issued_at, received_at, received_by_name, updated_at';
export const REQ_COLS = 'id, cost_center, status, reason, reject_reason, wf_instance_id, created_by, created_by_name, approved_at, issued_at, received_at, received_by_name, created_at, updated_at';
export const BLINE_COLS = `id, booking_id, item_id, qty, qty_confirmed, confirm_note, over_reason, use_note, remark, decision, decided_by_name, issued_qty, price_snap, ${ITEM_EMBED}`;
export const RLINE_COLS = `id, request_id, item_id, qty, issued_qty, ${ITEM_EMBED}`;

/** บรรทัดของหลายใบ (เฉพาะจำนวน > 0) */
export const loadBookingLines = (ids) => (ids.length ? fetchByIds(ids, c => supabase.from('su_booking_lines').select(BLINE_COLS).in('booking_id', c).gt('qty', 0)) : Promise.resolve({ rows: [], error: null }));
export const loadRequestLines = (ids) => (ids.length ? fetchByIds(ids, c => supabase.from('su_request_lines').select(RLINE_COLS).in('request_id', c)) : Promise.resolve({ rows: [], error: null }));

/** ค้างรับของใบสั่งซื้อที่ยังเปิด → { map: { item_id: จำนวน }, error } */
export async function loadOnOrder() {
  const r = await fetchAllPages(() => supabase.from('su_order_lines').select('id, item_id, qty, received_qty, su_orders!inner(status)').eq('su_orders.status', 'open'));
  const map = {};
  for (const l of r.rows) map[l.item_id] = (map[l.item_id] || 0) + Math.max(0, Number(l.qty) - Number(l.received_qty));
  return { map, error: r.error };
}

/** เลขใบ + ขั้นเซ็น ของใบที่ส่งแล้ว → { map: { wf_id: { doc_no, current_step, blocked_reason } }, error } */
export async function loadDocNos(docs) {
  const ids = [...new Set(docs.map(d => d.wf_instance_id).filter(Boolean))];
  if (!ids.length) return { map: {}, error: null };
  const r = await fetchByIds(ids, c => supabase.from('wf_instances').select('id, doc_no, current_step, blocked_reason, status').in('id', c));
  return { map: Object.fromEntries(r.rows.map(x => [x.id, x])), error: r.error };
}

/** ผู้ดูแล Store Usage (`su_keepers`) — ว่าง = ยังไม่ตั้ง (ทุกคนที่มี su:store ทำได้) */
export function useSuKeepers(tick, active = true) {
  const [state, setState] = useState({ rows: [], err: '', loading: true });
  useEffect(() => {
    let alive = true;
    if (!active) return () => { alive = false; };
    supabase.from('su_keepers').select('user_id, is_backup, created_at, profiles(full_name, section, role)').order('is_backup').limit(200).then(({ data, error }) => {
      if (alive) setState({ rows: error ? [] : (data || []), err: error ? error.message : '', loading: false });
    });
    return () => { alive = false; };
  }, [tick, active]);
  return state;
}

/** ชื่อเรียกหน่วยงาน "ชื่อ · รหัส" จากทะเบียน Cost Center */
export const ccLabel = (ccRows, code) => {
  const n = (ccRows || []).find(r => String(r.code).trim() === String(code).trim())?.name;
  return n ? `${n} · ${code}` : String(code || '—');
};
/** คำค้นหลายคำ (เว้นวรรค = ต้องเจอทุกคำ) */
export const hit = (q, ...parts) => {
  const ws = String(q || '').trim().toLowerCase().split(/\s+/).filter(Boolean);
  const s = parts.join(' ').toLowerCase();
  return ws.every(w => s.includes(w));
};
