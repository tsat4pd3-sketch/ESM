/* 🛒 `?fx=su` — ฉาก Store Usage แบบตะกร้าครบทุกขั้น (25/12) + คิวรีที่ "กรองจริง" (eq/neq/in/gt)
   mock กลางไม่กรองอะไรเลย ⇒ รวมยอดหลายรอบ/ใบเปิด-ปิด/ใบของ CC เดียว ตรวจไม่ได้ · ฉากนี้กรองให้เหมือน PostgREST
   · RPC/การเขียน = ไม่เปลี่ยนข้อมูล แต่จดไว้ที่ `window.__su` (ไว้เทียบชื่อฟังก์ชัน+พารามิเตอร์กับ migration)
   · ตารางใหม่ (su_shorts · su_orders · su_order_lines · su_keepers · su_requests · su_request_lines) ใช้แถวชุดนี้ในโหมดปกติด้วย ห้ามถอด */
const it = (mat_no, name, uom, unit_price, store_qty, pack_qty, order_rule = null, is_active = true) => ({ mat_no, name, uom, unit_price, store_qty, store_max: store_qty == null ? null : 500, pack_qty, order_rule, is_active, location: null, kind: 'consumable', image_path: null })
const IT = {
  g: it('30001001', 'ถุงมือผ้าเคลือบยาง', 'คู่', 18, 40, 12), m: it('30001002', 'หน้ากากกรองฝุ่น N95', 'ชิ้น', 25, 200, 1),
  t: it('30001003', 'เทปกาวผ้า 2 นิ้ว สีเงิน ม้วนใหญ่สำหรับงานซ่อมบำรุงทั่วไป', 'ม้วน', null, null, 1), e: it('30001004', 'ที่อุดหูโฟม', 'คู่', 4.5, 0, 100, 'สั่งทีละ 100'), c: it('30001005', 'ผ้าเช็ดมือ', 'กก.', 60, 5, 10),
  s: it('30001006', 'แว่นตานิรภัย ใส', 'อัน', 45, 30, 1), w: it('30001007', 'ลวดเชื่อม 1.2 มม.', 'ม้วน', 820, 6, 1), x: it('30001008', 'ถุงมือหนังรุ่นเก่า', 'คู่', 95, 0, 1, null, false),
}
const CC = [['214101', 'Welding A', { g: [18, 60, 12], m: [20, 100, 20], c: [4, 20, 5], s: [6, 12, 4], w: [1, 8, 3], e: [40, 50, 10] }], ['214102', 'Press', { g: [10, 80, 12], m: [12, 100, 20], t: [6, 24, 6], e: [30, 50, 10], c: [35, 20, 5] }], ['214103', 'Paint', { g: [5, 40, 8], m: [5, 60, 10] }]]
const P = (n) => `ตัวอย่าง ${n}`
const DOC = { reject_reason: null, wf_instance_id: null, approved_at: null, issued_at: null, delivered_at: null, delivered_by_name: null, received_at: null, received_by_name: null }
const bk = (id, no, cost_center, month, status, by, o = {}) => ({ ...DOC, id, doc_no: no ? `SUB-2612-${no}` : null, cost_center, month, status, sap_reserv_no: null, created_by: by, created_by_name: P(`หัวหน้ากลุ่ม ${cost_center.slice(-1)}`),
  approved_at: status === 'draft' ? null : '2026-12-05T03:00:00Z', updated_at: '2026-12-05T03:00:00Z', ...o })
const rq = (id, no, cost_center, status, reason, o = {}) => ({ ...DOC, id, doc_no: no ? `SUR-2612-${no}` : null, cost_center, status, reason, created_by: 'u1', created_by_name: P('ผู้เบิก'), approved_at: '2026-12-22T03:00:00Z', created_at: '2026-12-22T03:00:00Z', updated_at: '2026-12-22T03:00:00Z', ...o })
/* mv = [เตรียม, ส่ง, รับ, ขาด] */
const line = (id, k, qty, mv = [0, 0, 0, 0]) => ({ id, item_id: `it-${k}`, qty, issued_qty: mv[0], delivered_qty: mv[1], received_qty: mv[2], short_qty: mv[3], su_items: { ...IT[k] } })
const bl = (id, booking_id, k, qty, d = null, mv, o = {}) => ({ ...line(id, k, qty, mv), booking_id, decision: d, qty_confirmed: d && d !== 'returned' ? qty : null, decided_at: d ? '2026-12-07T02:00:00Z' : null, decided_by_name: d ? P('ผู้ดูแล') : null, confirm_note: null, over_reason: null, price_snap: IT[k].unit_price, on_hand_snap: null, max_snap: null, ...o })
const rl = (id, request_id, k, qty, mv) => ({ ...line(id, k, qty, mv), request_id })
const tx = (id, cost_center, k, kind, cc_delta, store_delta, note, day) => ({ id, cost_center, item_id: `it-${k}`, kind, cc_delta, store_delta, cc_bal: null, store_bal: null, unit_price: IT[k].unit_price, value: kind === 'issue' && IT[k].unit_price != null ? cc_delta * IT[k].unit_price : null, ref_kind: null, note, by_name: P('ผู้บันทึก'), created_at: `2026-12-${day}T03:00:00Z`, su_items: { ...IT[k] } })
export const SU_ROWS = {
  cost_centers: CC.map(([code, name], i) => ({ id: `cc-${i}`, code, name, is_active: true, sort_order: i })),
  su_items: Object.entries(IT).map(([k, v]) => ({ id: `it-${k}`, ...v, su_cc_items: [{ count: CC.filter(([, , o]) => o[k]).length }] })),   // count = embed `su_cc_items(count)` ของหน้าเลือกของ
  su_cc_items: CC.flatMap(([cc, , o]) => Object.entries(o).map(([k, [on_hand, max_qty, min_qty]]) => ({ id: `ci-${cc}-${k}`, cost_center: cc, item_id: `it-${k}`, on_hand, max_qty, min_qty, dept_label: null, su_items: { ...IT[k] } }))),
  su_budgets: [{ cost_center: '214101', month: '2027-02', amount: 2000 }, { cost_center: '214101', month: '2027-01', amount: 9000 }, { cost_center: '214101', month: '2026-12', amount: 8000 }],
  su_bookings: [
    bk('b1', '001', '214101', '2027-01', 'approved', 'u1'), bk('b2', '002', '214102', '2027-01', 'approved', 'u2', { sap_reserv_no: '0012345678' }), bk('b3', '003', '214103', '2027-01', 'approved', 'u3'),
    bk('b4', '004', '214102', '2026-12', 'issued', 'u2', { issued_at: '2026-12-20T02:00:00Z', delivered_at: '2026-12-20T04:00:00Z', delivered_by_name: P('ผู้จ่าย') }), bk('b5', null, '214102', '2027-02', 'draft', 'x'),
    bk('b6', '006', '214103', '2026-12', 'issued', 'u3', { issued_at: '2026-12-18T02:00:00Z', delivered_at: '2026-12-18T04:00:00Z', received_at: '2026-12-19T02:00:00Z', received_by_name: P('ผู้รับ') }),
  ],
  su_booking_lines: [
    bl('l1', 'b1', 'g', 60, null, undefined, { over_reason: 'งานเพิ่ม 2 กะช่วงสิ้นปี' }), bl('l2', 'b1', 'm', 50, 'pass', [30, 30, 0, 0]), bl('l3', 'b1', 'c', 30, 'returned', undefined, { confirm_note: 'มีอยู่ 4 รวมแล้ว 34 เกิน MAX 20 จองได้ไม่เกิน 16' }), bl('l13', 'b1', 'w', 5, 'pass'), bl('l14', 'b1', 's', 6, 'pass', [6, 6, 6, 0]),
    bl('l4', 'b2', 'g', 40, 'pass'), bl('l5', 'b2', 'm', 95, null, undefined, { over_reason: 'รับพนักงานใหม่ 20 คน' }), bl('l6', 'b2', 'e', 20, 'pass'), bl('l7', 'b2', 't', 10, 'pass'),
    bl('l8', 'b3', 'g', 30, 'pass'), bl('l9', 'b4', 'g', 30, 'reduced', [24, 24, 0, 0], { qty_confirmed: 24, confirm_note: 'ลดตาม MAX' }), bl('l10', 'b5', 'g', 60), bl('l11', 'b5', 'm', 40), bl('l12', 'b6', 'm', 20, 'pass', [20, 20, 20, 0]),
  ],
  su_requests: [
    rq('r1', '011', '214102', 'approved', 'ของหมดกลางกะ'), rq('r2', '012', '214101', 'rejected', 'งานด่วน', { reject_reason: 'ใช้ของรอบจองก่อน', approved_at: null }),
    rq('r3', '013', '214101', 'issued', 'เปลี่ยนกะ ของไม่พอ', { created_by: 'x', issued_at: '2026-12-24T02:00:00Z', delivered_at: '2026-12-24T04:00:00Z', delivered_by_name: P('ผู้จ่าย') }), rq('r4', null, '214101', 'draft', 'เตรียมไว้เบิกพรุ่งนี้', { approved_at: null }),
    rq('r6', '010', '214103', 'issued', 'ลูกค้าเข้าตรวจ', { created_by: 'x', issued_at: '2026-12-25T02:00:00Z' }),
    rq('r5', '009', '214101', 'issued', 'แว่นแตก', { issued_at: '2026-12-21T02:00:00Z', delivered_at: '2026-12-21T03:00:00Z', received_at: '2026-12-21T05:00:00Z', received_by_name: P('ผู้รับ') }),
  ],
  su_request_lines: [rl('q1', 'r1', 'g', 12), rl('q2', 'r1', 'm', 10), rl('q3', 'r2', 'm', 5), rl('q4', 'r3', 'g', 6, [6, 6, 0, 0]), rl('q5', 'r3', 'm', 10, [10, 10, 0, 0]), rl('q6', 'r4', 's', 2), rl('q7', 'r5', 's', 4, [4, 4, 3, 1]), rl('q8', 'r6', 'g', 8, [8, 0, 0, 0])],
  su_shorts: [{ id: 's1', ref_kind: 'request', ref_id: 'r5', doc_no: 'SUR-2612-009', cost_center: '214101', item_id: 'it-s', sent_qty: 4, short_qty: 1, note: 'นับได้ 3 อัน', status: 'open', outcome: null, reported_by_name: P('ผู้รับ'), proposed_side: null, proposed_by: null, proposed_by_name: null, resolved_by_name: null, resolved_at: null, created_at: '2026-12-21T05:00:00Z' }],
  su_orders: [
    { id: 'o1', order_no: 'SUO-2612-001', month: '2027-01', status: 'open', close_reason: null, created_by_name: P('ผู้ดูแล'), created_at: '2026-12-08T03:00:00Z' },
    { id: 'o2', order_no: 'SUO-2611-004', month: '2026-12', status: 'received', close_reason: null, created_by_name: P('ผู้ดูแล'), created_at: '2026-11-09T03:00:00Z' },
    { id: 'o3', order_no: 'SUO-2611-003', month: '2026-12', status: 'closed', close_reason: 'ผู้ขายเลิกผลิต', created_by_name: P('ผู้ดูแล'), created_at: '2026-11-08T03:00:00Z' },
  ],
  su_order_lines: [['ol1', 'o1', 'g', 60, 24], ['ol2', 'o1', 'w', 5, 0], ['ol5', 'o1', 's', 6, 6], ['ol3', 'o2', 'm', 100, 100], ['ol4', 'o3', 't', 24, 10]].map(([id, order_id, k, qty, received_qty]) => ({ id, order_id, item_id: `it-${k}`, need_qty: qty, qty, received_qty, closed_qty: id === 'ol4' ? 14 : 0, close_reason: id === 'ol4' ? 'ผู้ขายเลิกผลิต' : null, su_items: { ...IT[k] } })),
  su_keepers: [{ user_id: 'x', is_backup: false, created_at: '2026-12-01T03:00:00Z', profiles: { full_name: P('ผู้ดูแลหลัก'), section: 'STORE', role: 'planner_store' } }, { user_id: 'u-r1', is_backup: true, created_at: '2026-12-01T03:00:00Z', profiles: { full_name: P('ผู้ดูแลสำรอง'), section: 'STORE', role: 'planner_store' } }],
  su_monthly: ['2026-09', '2026-10', '2026-11'].flatMap((month, i) => CC.flatMap(([cc, , o]) => Object.entries(o).map(([k, [h, max]], j) => ({ cost_center: cc, item_id: `it-${k}`, month, used: 6 + ((i + 2) * (j + 3)) % 17, closing: (i + j) % 4 === 0 ? 0 : (i + j) % 4 === 1 ? max + 5 : h })))),
  su_txns: [
    tx('t1', '214101', 'g', 'count_cc', 30, 0, 'นำเข้าไฟล์ Stock Usage.xlsx', '04'), tx('t2', '214101', 'g', 'use', -12, 0, null, '15'), tx('t3', '214101', 's', 'issue', 6, -6, null, '18'), tx('t4', '214101', 's', 'short', -1, 0, 'นับได้ 3 อัน', '21'),
    tx('t5', '214101', 'w', 'count_cc', -2, 0, 'ปรับสต๊อก', '23'), tx('t6', '214101', 'm', 'count_cc', -15, 0, 'ปรับสต๊อก', '23'), tx('t7', null, 'g', 'receive', 0, 24, 'SUO-2612-001', '16'), tx('t8', '214102', 'g', 'issue', 24, -24, null, '20'),
  ],
}
SU_ROWS.su_order_lines.forEach(l => { l.su_orders = SU_ROWS.su_orders.find(o => o.id === l.order_id) })
export const SU_FX = typeof location !== 'undefined' && new URLSearchParams(location.search).get('fx') === 'su'
const NEW = ['su_shorts', 'su_orders', 'su_order_lines', 'su_keepers', 'su_requests', 'su_request_lines']
export const suTable = (t) => ((SU_FX && t in SU_ROWS) || NEW.includes(t))
const log = (x) => { if (typeof window !== 'undefined') (window.__su ||= []).push(x) }
const RPC = { su_open_order: { order_no: 'SUO-2612-002', lines: 1 }, su_receive_order: { lines: 1, left: 1 }, su_issue_lines: { lines: 1, done: false }, su_submit_booking: { id: 'b9', doc_no: 'SUB-2612-019' }, su_submit_request: { id: 'r9', doc_no: 'SUR-2612-019' }, su_deliver: { lines: 1 }, su_confirm_receipt: { lines: 2, short: 0, done: true }, su_count: { ok: true, lines: 1 }, su_decide_lines: { ok: true, lines: 1 }, su_resubmit_line: { ok: true } }
export const suRpc = (name, args) => { log({ rpc: name, args }); return Promise.resolve({ data: RPC[name] ?? null, error: null }) }
export function suQuery(table, src = SU_ROWS) {
  const f = [], ord = []; let write = null, one = false, must = false, lim = Infinity
  const val = (r, c) => c.split('.').reduce((o, k) => o?.[k], r)
  const run = () => {
    if (write) { log({ table, ...write }); if (write.op === 'upsert' && Array.isArray(write.v)) return { data: write.v.map((r, i) => ({ id: `new-${i}`, [table]: `new-${i}`, ...r })), error: null }; const d = write.op === 'insert' && one ? { id: 'new-1' } : [{ id: 'new-1', user_id: 'x' }]; return { data: d, error: null } }
    const rows = src[table].filter(r => f.every(g => g(r)))
      .sort((x, y) => { for (const [c, asc] of ord) { const d = String(val(x, c) ?? '').localeCompare(String(val(y, c) ?? '')); if (d) return asc ? d : -d } return 0 }).slice(0, lim)
    return { data: one ? rows[0] || (must ? { id: 'new-1', updated_at: '2026-12-26T00:00:00Z' } : null) : rows, error: null, count: rows.length }
  }
  const api = new Proxy({}, { get: (_, p) => {
    if (p === 'then') return (a, b) => Promise.resolve(run()).then(a, b)
    if (p === 'maybeSingle' || p === 'single') return () => { one = true; must = p === 'single'; return api }
    if (['insert', 'update', 'upsert', 'delete'].includes(p)) return (v) => { write = { op: p, v }; return api }
    if (p === 'eq') return (c, v) => { f.push(r => String(val(r, c)) === String(v)); return api }
    if (p === 'neq') return (c, v) => { f.push(r => String(val(r, c)) !== String(v)); return api }
    if (p === 'gt') return (c, v) => { f.push(r => val(r, c) > v); return api }
    if (p === 'gte') return (c, v) => { f.push(r => val(r, c) >= v); return api }
    if (p === 'lt') return (c, v) => { f.push(r => val(r, c) < v); return api }
    if (p === 'lte') return (c, v) => { f.push(r => val(r, c) <= v); return api }
    if (p === 'is') return (c, v) => { f.push(r => (val(r, c) ?? null) === v); return api }
    if (p === 'not') return (c, op, v) => { f.push(r => (op === 'is' ? (val(r, c) ?? null) !== v : true)); return api }
    if (p === 'order') return (c, o) => { ord.push([c, o?.ascending !== false]); return api }
    if (p === 'in') return (c, v) => { f.push(r => v.includes(val(r, c))); return api }
    if (p === 'limit') return (n) => { lim = n; return api }
    if (p === 'range') return () => api
    return () => api
  } })
  return api
}
