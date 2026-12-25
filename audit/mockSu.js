/* 🛒 `?fx=su` — ฉาก Store Usage แบบตะกร้าครบทุกขั้น (25/12) + คิวรีที่ "กรองจริง" (eq/neq/in/gt)
   mock กลางไม่กรองอะไรเลย ⇒ รวมยอดหลายรอบ/ใบเปิด-ปิด/ใบของ CC เดียว ตรวจไม่ได้ · ฉากนี้กรองให้เหมือน PostgREST
   · RPC/การเขียน = ไม่เปลี่ยนข้อมูล แต่จดไว้ที่ `window.__su` (ไว้เทียบชื่อฟังก์ชัน+พารามิเตอร์กับ migration)
   · ตารางใหม่ (su_orders · su_order_lines · su_keepers · su_requests · su_request_lines) ใช้แถวชุดนี้ในโหมดปกติด้วย ห้ามถอด */
const it = (mat_no, name, uom, unit_price, store_qty, pack_qty, order_rule = null) => ({ mat_no, name, uom, unit_price, store_qty, pack_qty, order_rule, kind: 'consumable', image_path: null })
const IT = {
  g: it('30001001', 'ถุงมือผ้าเคลือบยาง', 'คู่', 18, 40, 12), m: it('30001002', 'หน้ากากกรองฝุ่น N95', 'ชิ้น', 25, 200, 1),
  t: it('30001003', 'เทปกาวผ้า 2 นิ้ว สีเงิน ม้วนใหญ่สำหรับงานซ่อมบำรุงทั่วไป', 'ม้วน', null, null, 1), e: it('30001004', 'ที่อุดหูโฟม', 'คู่', 4.5, 0, 100, 'สั่งทีละ 100'), c: it('30001005', 'ผ้าเช็ดมือ', 'กก.', 60, 5, 10),
}
const CC = [['214101', 'Welding A', { g: [18, 60, 12], m: [20, 100, 20], c: [4, 20, 5] }], ['214102', 'Press', { g: [10, 80, 12], m: [12, 100, 20], t: [6, 24, 6], e: [30, 50, 10], c: [35, 20, 5] }], ['214103', 'Paint', { g: [5, 40, 8], m: [5, 60, 10] }]]
const bk = (id, cost_center, month, status, by, o = {}) => ({ id, cost_center, month, status, sap_reserv_no: null, reject_reason: null, wf_instance_id: status === 'draft' ? null : `wf-${id}`, created_by: by, created_by_name: `ตัวอย่าง ผู้จอง ${cost_center.slice(-1)}`,
  approved_at: '2026-12-05T03:00:00Z', confirmed_at: null, confirmed_by_name: null, issued_at: null, received_at: null, received_by_name: null, updated_at: '2026-12-05T03:00:00Z', ...o })
const bl = (id, booking_id, k, qty, decision = null, qty_confirmed = null, issued_qty = 0, confirm_note = null, over_reason = null) => ({ id, booking_id, item_id: `it-${k}`, qty, decision, qty_confirmed, issued_qty, confirm_note, over_reason, use_note: null, remark: null, decided_by_name: decision ? 'ตัวอย่าง ผู้ดูแล' : null, price_snap: IT[k].unit_price, on_hand_snap: null, max_snap: null, min_snap: null, su_items: IT[k] })
const rq = (id, cost_center, status, reason, o = {}) => ({ id, cost_center, status, reason, reject_reason: null, wf_instance_id: status === 'draft' ? null : `wf-${id}`, created_by: 'x', created_by_name: 'ตัวอย่าง ผู้เบิก', approved_at: null, issued_at: null, received_at: null, received_by_name: null, created_at: '2026-12-10T03:00:00Z', updated_at: '2026-12-10T03:00:00Z', ...o })
export const SU_ROWS = {
  cost_centers: CC.map(([code, name], i) => ({ id: `cc-${i}`, code, name, is_active: true, sort_order: i })),
  su_items: Object.entries(IT).map(([k, v]) => ({ id: `it-${k}`, ...v })),
  su_cc_items: CC.flatMap(([cc, , o]) => Object.entries(o).map(([k, [on_hand, max_qty, min_qty]]) => ({ id: `ci-${cc}-${k}`, cost_center: cc, item_id: `it-${k}`, on_hand, max_qty, min_qty, dept_label: null, su_items: IT[k] }))),
  su_members: [{ id: 'sm-1', cost_center: '214101', user_id: 'x', role: 'admin', can_request: true, can_book: true }, { id: 'sm-2', cost_center: '214102', user_id: 'x', role: 'requester', can_request: true, can_book: true }],
  su_budgets: [{ cost_center: '214101', month: '2027-02', amount: 2000 }],
  su_bookings: [
    bk('b1', '214101', '2027-01', 'approved', 'u1'), bk('b2', '214102', '2027-01', 'approved', 'u2', { sap_reserv_no: '0012345678' }), bk('b3', '214103', '2027-01', 'in_review', 'u3', { approved_at: null }),
    bk('b4', '214102', '2026-12', 'issued', 'u2', { issued_at: '2026-12-20T02:00:00Z', updated_at: '2026-12-20T02:00:00Z' }), bk('b5', '214102', '2027-02', 'draft', 'x', { approved_at: null }),
    bk('b6', '214103', '2026-12', 'issued', 'u3', { issued_at: '2026-12-18T02:00:00Z', received_at: '2026-12-19T02:00:00Z', received_by_name: 'ตัวอย่าง ผู้รับ' }),
  ],
  su_booking_lines: [
    bl('l1', 'b1', 'g', 60, null, null, 0, null, 'งานเพิ่ม 2 กะช่วงสิ้นปี'), bl('l2', 'b1', 'm', 50, 'pass', 50, 30), bl('l3', 'b1', 'c', 30, 'returned', null, 0, 'มีอยู่ 4 รวมแล้ว 34 เกิน MAX 20 · จองได้ไม่เกิน 16'),
    bl('l4', 'b2', 'g', 40, 'pass', 40), bl('l5', 'b2', 'm', 80), bl('l6', 'b2', 'e', 20, 'pass', 20), bl('l7', 'b2', 't', 10, 'pass', 10),
    bl('l8', 'b3', 'g', 30), bl('l9', 'b4', 'g', 24, 'reduced', 24, 24, 'ลดตาม MAX'), bl('l10', 'b5', 'g', 60, null, null, 0, null, 'เพิ่มคน 10 คน'), bl('l11', 'b5', 'm', 40), bl('l12', 'b6', 'm', 20, 'pass', 20, 20),
  ],
  su_requests: [rq('r1', '214102', 'approved', 'ของหมดกลางกะ', { approved_at: '2026-12-10T04:00:00Z' }), rq('r2', '214101', 'rejected', 'งานด่วน', { reject_reason: 'ใช้ของรอบจองก่อน' })],
  su_request_lines: [['q1', 'r1', 'g', 12, 0], ['q2', 'r1', 'e', 10, 10], ['q3', 'r2', 'm', 5, 0]].map(([id, request_id, k, qty, issued_qty]) => ({ id, request_id, item_id: `it-${k}`, qty, issued_qty, su_items: IT[k] })),
  su_orders: [
    { id: 'o1', order_no: 'SUO-2612-001', month: '2027-01', status: 'open', close_reason: null, created_by_name: 'ตัวอย่าง ผู้ดูแล', created_at: '2026-12-08T03:00:00Z' },
    { id: 'o2', order_no: 'SUO-2611-004', month: '2026-12', status: 'received', close_reason: null, created_by_name: 'ตัวอย่าง ผู้ดูแล', created_at: '2026-11-09T03:00:00Z' },
    { id: 'o3', order_no: 'SUO-2611-003', month: '2026-12', status: 'closed', close_reason: 'ผู้ขายเลิกผลิต', created_by_name: 'ตัวอย่าง ผู้ดูแล', created_at: '2026-11-08T03:00:00Z' },
  ],
  su_order_lines: [['ol1', 'o1', 'g', 60, 24], ['ol2', 'o1', 'c', 20, 0], ['ol3', 'o2', 'm', 100, 100], ['ol4', 'o3', 't', 24, 10]].map(([id, order_id, k, qty, received_qty]) => ({ id, order_id, item_id: `it-${k}`, need_qty: qty, qty, received_qty, su_items: IT[k] })),
  su_keepers: [{ user_id: 'x', is_backup: false, created_at: '2026-12-01T03:00:00Z', profiles: { full_name: 'ตัวอย่าง ผู้ดูแลหลัก', section: 'STORE', role: 'planner_store' } }, { user_id: 'u-r1', is_backup: true, created_at: '2026-12-01T03:00:00Z', profiles: { full_name: 'ตัวอย่าง ผู้ดูแลสำรอง', section: 'STORE', role: 'planner_store' } }],
  su_monthly: [], su_txns: [],
}
SU_ROWS.su_order_lines.forEach(l => { l.su_orders = { status: SU_ROWS.su_orders.find(o => o.id === l.order_id).status } })
SU_ROWS.wf_instances = [...SU_ROWS.su_bookings, ...SU_ROWS.su_requests].filter(d => d.wf_instance_id).map((d, i) => ({ id: d.wf_instance_id, doc_no: `${d.month ? 'SUB' : 'SUR'}-2612-${String(i + 1).padStart(3, '0')}`, current_step: 0, blocked_reason: null, status: d.status === 'in_review' ? 'in_progress' : 'approved' }))
export const SU_FX = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fx') === 'su'
const NEW = ['su_orders', 'su_order_lines', 'su_keepers', 'su_requests', 'su_request_lines']
export const suTable = (t) => ((SU_FX && t in SU_ROWS) || NEW.includes(t))
const log = (x) => { if (typeof window !== 'undefined') (window.__su ||= []).push(x) }
const RPC = { su_open_order: { order_no: 'SUO-2612-002', lines: 1 }, su_receive_order: { lines: 1, left: 1 }, su_issue_lines: { lines: 1, done: false }, su_submit_booking: { id: 'wf', doc_no: 'SUB-2612-009' }, su_submit_request: { id: 'wf', doc_no: 'SUR-2612-009' } }
export const suRpc = (name, args) => { log({ rpc: name, args }); return Promise.resolve({ data: RPC[name] ?? null, error: null }) }
export function suQuery(table) {
  const f = []; let write = null, one = false, lim = Infinity
  const val = (r, c) => c.split('.').reduce((o, k) => o?.[k], r)
  const run = () => {
    if (write) { log({ table, ...write }); const d = write.op === 'insert' && one ? { id: 'new-1' } : [{ id: 'new-1', user_id: 'x' }]; return { data: d, error: null } }
    const rows = SU_ROWS[table].filter(r => f.every(g => g(r))).slice(0, lim)
    return { data: one ? rows[0] || null : rows, error: null, count: rows.length }
  }
  const api = new Proxy({}, { get: (_, p) => {
    if (p === 'then') return (a, b) => Promise.resolve(run()).then(a, b)
    if (p === 'maybeSingle' || p === 'single') return () => { one = true; return api }
    if (['insert', 'update', 'upsert', 'delete'].includes(p)) return (v) => { write = { op: p, v }; return api }
    if (p === 'eq') return (c, v) => { f.push(r => String(val(r, c)) === String(v)); return api }
    if (p === 'neq') return (c, v) => { f.push(r => String(val(r, c)) !== String(v)); return api }
    if (p === 'gt') return (c, v) => { f.push(r => val(r, c) > v); return api }
    if (p === 'gte') return (c, v) => { f.push(r => val(r, c) >= v); return api }
    if (p === 'lt') return (c, v) => { f.push(r => val(r, c) < v); return api }
    if (p === 'in') return (c, v) => { f.push(r => v.includes(val(r, c))); return api }
    if (p === 'limit') return (n) => { lim = n; return api }
    if (p === 'range') return () => api
    return () => api
  } })
  return api
}
