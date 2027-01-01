/* ══ 📦 Store Usage — คอลัมน์ + ตัวโหลดที่ใช้ร่วมกันทุกหน้าย่อย (25/12 · 26/12) ══
   ทุกตัวคืน error ออกมาเสมอ (ห้ามกลืน — "ไม่มีข้อมูล" ทั้งที่อ่านไม่ได้ = จอโกหก) */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchAllPages, fetchByIds } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';

export const SU_BUCKET = 'su-public';
export const suImageUrl = (path) => (path ? supabase.storage.from(SU_BUCKET).getPublicUrl(path).data.publicUrl : null);

export const ITEM_EMBED = 'su_items(mat_no, name, uom, unit_price, store_qty, pack_qty, order_rule, image_path, is_active)';
export const CC_COLS = `id, cost_center, item_id, max_qty, min_qty, on_hand, dept_label, ${ITEM_EMBED}`;
const DOC = 'id, doc_no, cost_center, status, reject_reason, created_by, created_by_name, approved_at, issued_at, delivered_at, delivered_by_name, received_at, received_by_name, updated_at';
export const BOOK_COLS = `${DOC}, month, sap_reserv_no`;
export const REQ_COLS = `${DOC}, reason, created_at`;
const MOVED = 'issued_qty, delivered_qty, received_qty, short_qty';
export const BLINE_COLS = `id, booking_id, item_id, qty, qty_confirmed, confirm_note, over_reason, decision, decided_at, decided_by_name, price_snap, on_hand_snap, max_snap, ${MOVED}, ${ITEM_EMBED}`;
export const RLINE_COLS = `id, request_id, item_id, qty, ${MOVED}, ${ITEM_EMBED}`;
export const ORDER_LINE_COLS = `id, order_id, item_id, need_qty, qty, received_qty, closed_qty, close_reason, ${ITEM_EMBED}, su_orders!inner(id, order_no, month, status, created_at, created_by_name)`;

/** บรรทัดของหลายใบ (เฉพาะจำนวน > 0) */
export const loadBookingLines = (ids) => (ids.length ? fetchByIds(ids, c => supabase.from('su_booking_lines').select(BLINE_COLS).in('booking_id', c).gt('qty', 0)) : Promise.resolve({ rows: [], error: null }));
export const loadRequestLines = (ids) => (ids.length ? fetchByIds(ids, c => supabase.from('su_request_lines').select(RLINE_COLS).in('request_id', c)) : Promise.resolve({ rows: [], error: null }));

/** บรรทัดใบสั่งซื้อที่ยังรอของ → { map: { item_id: ค้างรับ }, rows, error } */
export async function loadOnOrder() {
  const r = await fetchAllPages(() => supabase.from('su_order_lines').select(ORDER_LINE_COLS).eq('su_orders.status', 'open'));
  const map = {};
  for (const l of r.rows) map[l.item_id] = (map[l.item_id] || 0) + orderLeft(l);
  return { map, rows: r.rows, error: r.error };
}
/** ค้างรับของบรรทัดใบสั่งซื้อ (หักที่เลิกรอแล้ว) */
export const orderLeft = (l) => Math.max(0, Number(l.qty) - Number(l.received_qty) - Number(l.closed_qty || 0));

/** ใบ + บรรทัด รวม 2 ชนิด · cc ว่าง = ทุกหน่วยงาน
 *  open = ใบที่ยังไม่จบทั้งหมด (รวมร่าง/ตีกลับ) · done = ใบที่รับของครบล่าสุด `hist` ใบต่อชนิด */
export async function loadDocs({ cc, hist = 100 } = {}) {
  const part = async (table, cols) => {
    const base = () => { const q = supabase.from(table).select(cols); return cc ? q.eq('cost_center', cc) : q; };
    const [op, dn] = await Promise.all([fetchAllPages(() => base().is('received_at', null)),
      hist ? base().not('received_at', 'is', null).order('received_at', { ascending: false }).limit(hist) : { data: [], error: null }]);
    return { rows: [...op.rows, ...(dn.data || [])], capped: (dn.data || []).length >= hist && hist > 0, error: op.error || dn.error?.message || null };
  };
  const [bk, rq] = await Promise.all([part('su_bookings', BOOK_COLS), part('su_requests', REQ_COLS)]);
  const [bl, rl] = await Promise.all([loadBookingLines(bk.rows.map(x => x.id)), loadRequestLines(rq.rows.map(x => x.id))]);
  const by = {};
  for (const l of bl.rows) (by[l.booking_id] ||= []).push(l);
  for (const l of rl.rows) (by[l.request_id] ||= []).push(l);
  const sort = (ls) => (ls || []).sort((a, b) => String(a.su_items?.name).localeCompare(String(b.su_items?.name), 'th'));
  const docs = [...bk.rows.map(d => ({ ...d, kind: 'booking' })), ...rq.rows.map(d => ({ ...d, kind: 'request' }))].map(d => ({ ...d, lines: sort(by[d.id]) }));
  return { docs, capped: bk.capped || rq.capped, error: String(bk.error || rq.error || bl.error || rl.error || '') };
}

/** ของในหน่วยงาน (su_cc_items ทุกแถวของ CC) */
export const loadCcItems = (cc) => fetchAllPages(() => supabase.from('su_cc_items').select(CC_COLS).eq('cost_center', cc));

/** ทะเบียนสินค้าทั้งหมดที่ยังใช้อยู่ + จำนวนหน่วยงานที่มีของนี้ (นับฝั่ง DB — ไม่ต้องโหลด su_cc_items ทั้งตาราง)
 *  นับไม่ได้ = ยังโชว์ของครบ แค่ไม่บอกจำนวนหน่วยงาน */
export async function loadCatalog() {
  const get = (more) => fetchAllPages(() => supabase.from('su_items').select(`id, mat_no, name, uom, unit_price, store_qty, image_path${more}`).eq('is_active', true));
  const r = await get(', su_cc_items(count)');
  return r.error ? get('') : r;
}
/** ของชิ้นนี้อยู่หน่วยงานไหนบ้าง */
export const loadItemUnits = (itemId) => fetchAllPages(() => supabase.from('su_cc_items').select('id, cost_center, on_hand, max_qty').eq('item_id', itemId));

/** ต้นเดือนตามเวลาไทย (วันทำงาน) — ใช้กับยอด "เดือนนี้" ของ ledger */
export const monthStart = (month = getWorkDate().slice(0, 7)) => `${month}-01T00:00:00+07:00`;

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
/** id ผู้ใช้ที่ล็อกอิน (ใช้เทียบ "ใบที่ฉันเปิดเอง" / "เคสที่ฉันเสนอเอง") */
export function useMyUid() {
  const [uid, setUid] = useState(null);
  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => { if (alive) setUid(data?.user?.id || null); });
    return () => { alive = false; };
  }, []);
  return uid;
}

export const NOT_KEEPER = 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ คลัง › MAX/MIN + งบ › ผู้ดูแล)';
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
