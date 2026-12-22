/* ══════════════════════════════════════════════════════════════════════════
   ↷ carryOrigin — "ใบที่ยกข้ามกะ" บนไทม์ไลน์ Heijunka (เฟส 2 · 22/12 · คำสั่ง user)

   กติกาที่ user เคาะ (คุยโทร 16–21/12 + ภาพจำลองแบบ ข):
     · **แบบ 1 — กรอบอยู่ที่แผนเดิม แท่งอยู่กะที่ทำจริง**
       ใบต้นทาง (`carry_over`/`imported`) = กรอบประแดงล้วนในกะเดิม (`isHandoff` · boardCards.js)
       ใบที่รับมา (`carry_over_from_session_id`) = แท่งในกะที่ทำจริง ตัดสินสีเทียบ **กรอบของใบต้นทางตัวแรกสุด**
     · **ยกหลายทอด = อิงแผนแรกสุดเสมอ** ("อิงแผนแรกสุด เริ่มแก้ได้")
     · **แบบ ข — แถว "🌙 คืนก่อน (n-1)"** เฉพาะไลน์ที่มีใบยกมาจากกะดึกเมื่อคืน

   ไฟล์นี้ = ตัวโหลด (ตามสายย้อนไปหาต้นทาง + โหลดกะของวันอื่นที่ต้องใช้คิดกรอบเดิม)
   + ตัวคิดตำแหน่งที่ใช้ร่วม /dashboard + /management — **ห้ามเขียนสายยกยอดเองในหน้า** (มีด่าน)

   🔴 ลิงก์ของสาย = `(prod_no, session_id = carry_over_from_session_id)` — กติกาเดียวกับ
      migration 20261117 (`first_opened_at`/`carry_hops`) · (session_id, prod_no) ไม่ซ้ำในฐาน
   🔴 ตามไม่เจอ / เกินเพดานทอด / โหลดไม่สำเร็จ = **ไม่มีกรอบ (เทา) + จอเขียนบอก** ห้ามเดากรอบ
   ══════════════════════════════════════════════════════════════════════════ */
import { positionAllCards } from './heijunkaQueue.js';
import { addDaysStr } from './workDate.js';

/** คอลัมน์ใบผลิตที่บอร์ดต้องมีเพิ่ม — ไม่มี `id` = การ์ดใบต้นทางกับใบที่รับมา (prod_no เดียวกัน) ทับกันในคิว */
export const CARRY_ORDER_COLS = 'id, carry_over_from_session_id';

/** ตามย้อนได้กี่ทอด (1 ทอด = 1 กะ) — เกินนี้ = "ตามไม่เจอ" ไม่ใช่เดา */
export const CARRY_MAX_HOPS = 8;

const isCarriedIn = (o) => !!o?.carry_over_from_session_id && o.carry_over_from_session_id !== o.session_id;

/* แคชสั้นๆ — บอร์ดรีเฟรชทุกนาที แต่สายของกะที่ผ่านไปแล้วแทบไม่เปลี่ยน (ลด egress) */
const TTL_MS = 5 * 60000;
const cache = new Map();
const cached = async (key, fn) => {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.val;
  const val = await fn();
  if (!val?.error) cache.set(key, { at: Date.now(), val });
  return val;
};

/**
 * ตามสายยกยอดย้อนไปหา "ใบต้นทางตัวแรกสุด"
 * @param leaves  ใบที่ยกมา (ต้องมี id, prod_no, session_id, carry_over_from_session_id)
 * @returns {{ rootOf: Map<leafId, {rootOrderId, rootSessionId, hops}>, firstHopSessionIds: Set, error: string|null }}
 *          ใบที่ไม่อยู่ใน `rootOf` = ตามไม่เจอ
 */
export async function traceCarryRoots(db, leaves = [], { maxHops = CARRY_MAX_HOPS } = {}) {
  const rootOf = new Map();
  const firstHopSessionIds = new Set();
  let frontier = leaves.filter(isCarriedIn).map(o => ({ leafId: o.id, prod: o.prod_no, src: o.carry_over_from_session_id, seen: new Set([o.session_id]) }));
  frontier.forEach(f => firstHopSessionIds.add(f.src));
  for (let hop = 1; hop <= maxHops && frontier.length; hop++) {
    const srcs = [...new Set(frontier.map(f => f.src))].sort();
    const prods = [...new Set(frontier.map(f => f.prod))].sort();
    const res = await cached(`hop|${srcs.join(',')}|${prods.join(',')}`, async () => {
      const { data, error } = await db.from('prod_orders')
        .select('id, session_id, prod_no, carry_over_from_session_id')
        .in('session_id', srcs).in('prod_no', prods);
      return { data: data || [], error: error ? (error.message || 'error') : null };
    });
    if (res.error) return { rootOf, firstHopSessionIds, error: res.error };
    const at = new Map(res.data.map(r => [`${r.session_id}|${r.prod_no}`, r]));
    const next = [];
    for (const f of frontier) {
      const node = at.get(`${f.src}|${f.prod}`);
      if (!node) continue;                                   // ต้นทางหาย = ตามไม่เจอ
      if (isCarriedIn(node) && !f.seen.has(node.carry_over_from_session_id)) {
        f.seen.add(node.session_id);
        next.push({ ...f, src: node.carry_over_from_session_id });
      } else if (!isCarriedIn(node)) {
        rootOf.set(f.leafId, { rootOrderId: node.id, rootSessionId: node.session_id, hops: hop });
      }
    }
    frontier = next;
  }
  return { rootOf, firstHopSessionIds, error: null };
}

/**
 * โหลดทุกอย่างที่บอร์ดต้องใช้วาดใบยกข้ามกะของวัน `boardDate`
 * @param sessions   กะของวันบนบอร์ด (มี `orders` + `handoffOrders` ตามที่หน้าโหลด)
 * @param ordCols    คอลัมน์ใบผลิตชุดเดียวกับที่หน้าใช้ (ต้องมี CARRY_ORDER_COLS)
 * @param sessCols   คอลัมน์กะชุดเดียวกับที่หน้าใช้
 * @param groupOf    (line_name) => คีย์กลุ่มไลน์บนบอร์ด (ไลน์ลูกพับเข้าแม่)
 * @param namesOfGroup (groupKey) => รายชื่อไลน์ในกลุ่ม
 * @returns {{ days: Record<date, session[]>, rootOf, prevNightGroups: Set, error }}
 */
export async function loadCarryContext(db, { boardDate, sessions = [], ordCols, sessCols, groupOf = (n) => n, namesOfGroup = (g) => [g] }) {
  const empty = { days: {}, rootOf: new Map(), prevNightGroups: new Set(), error: null };
  const todayOrders = sessions.flatMap(s => [...(s.orders || []), ...(s.handoffOrders || [])].map(o => ({ ...o, session_id: o.session_id ?? s.id })));
  const leaves = todayOrders.filter(isCarriedIn);
  if (!leaves.length) return empty;

  const first = await traceCarryRoots(db, leaves);
  if (first.error) return { ...empty, error: first.error };

  /* กะต้นทาง (ทอดแรก + ตัวแรกสุด) → วันที่/ไลน์ */
  const todayIds = new Set(sessions.map(s => s.id));
  const needIds = [...new Set([...first.firstHopSessionIds, ...[...first.rootOf.values()].map(r => r.rootSessionId)])]
    .filter(id => !todayIds.has(id)).sort();
  let srcSessions = [];
  if (needIds.length) {
    const r = await cached(`sess|${needIds.join(',')}`, async () => {
      const { data, error } = await db.from('production_sessions').select('id, line_name, shift, work_date').in('id', needIds);
      return { data: data || [], error: error ? (error.message || 'error') : null };
    });
    if (r.error) return { ...empty, rootOf: first.rootOf, error: r.error };
    srcSessions = r.data;
  }
  const prevDate = addDaysStr(boardDate, -1);
  const byId = new Map(srcSessions.map(s => [s.id, s]));
  const prevNightGroups = new Set();
  leaves.forEach(o => {
    const s = byId.get(o.carry_over_from_session_id);
    if (s && s.work_date === prevDate && s.shift === 'night') prevNightGroups.add(groupOf(s.line_name));
  });

  /* วันที่ต้องโหลดทั้งวัน (กรอบคิดจากคิวของทั้งกลุ่มไลน์ในวันนั้น) */
  const need = {};   // date → Set(groupKey)
  srcSessions.forEach(s => { if (s.work_date !== boardDate) (need[s.work_date] ||= new Set()).add(groupOf(s.line_name)); });
  const days = {};
  for (const date of Object.keys(need).sort()) {
    const names = [...new Set([...need[date]].flatMap(g => namesOfGroup(g)))].sort();
    const r = await cached(`day|${date}|${names.join(',')}|${ordCols}`, async () => {
      const { data: ss, error: e1 } = await db.from('production_sessions').select(sessCols).eq('work_date', date).in('line_name', names);
      if (e1) return { error: e1.message || 'error' };
      const ids = (ss || []).map(s => s.id);
      if (!ids.length) return { data: [] };
      const { data: os, error: e2 } = await db.from('prod_orders').select(ordCols).in('session_id', ids);
      if (e2) return { error: e2.message || 'error' };
      const by = {};
      (os || []).forEach(o => { if (o.status !== 'cancelled') (by[o.session_id] ||= []).push(o); });
      return { data: (ss || []).map(s => ({ ...s, orders: by[s.id] || [] })) };
    });
    if (r.error) return { ...empty, rootOf: first.rootOf, prevNightGroups, error: r.error };
    days[date] = r.data;
  }

  /* ใบที่ยกมาในวันอื่น (เช่น แถวคืนก่อน) ก็ต้องรู้ต้นทางของมันด้วย — ตามอีกรอบเดียว */
  const otherLeaves = Object.values(days).flat().flatMap(s => (s.orders || []).map(o => ({ ...o, session_id: o.session_id ?? s.id }))).filter(isCarriedIn);
  const rootOf = new Map(first.rootOf);
  if (otherLeaves.length) {
    const more = await traceCarryRoots(db, otherLeaves);
    more.rootOf.forEach((v, k) => rootOf.set(k, v));
  }
  return { days, rootOf, prevNightGroups, error: null };
}

/**
 * ตำแหน่งการ์ดของ 1 กลุ่มไลน์ 1 วัน พร้อมกรอบเดิมของใบที่ยกมา
 * @param extraById  Map<orderId, item> ผลของวันอื่นที่คิดไว้แล้ว (เรียงวันเก่า → ใหม่)
 * ไม่มีใบที่ยกมา = `positionAllCards` รอบเดียวเหมือนเดิมเป๊ะ
 */
export function positionWithCarry(cards = [], opts = {}, { rootOf = new Map(), extraById = new Map() } = {}) {
  if (!cards.some(isCarriedIn)) return positionAllCards(cards, opts);
  const pass1 = positionAllCards(cards, opts);   // กรอบของใบต้นทางในวันเดียวกัน (ไม่ขึ้นกับใบที่ยกมา)
  const byId = new Map(extraById);
  pass1.forEach(it => { if (it.o?.id != null) byId.set(it.o.id, it); });
  const originPlanOf = (o) => {
    const r = rootOf.get(o.id);
    const p = r ? byId.get(r.rootOrderId) : null;
    return p && p.planStartMs != null && p.plannedEndMs != null ? { planStartMs: p.planStartMs, plannedEndMs: p.plannedEndMs } : null;
  };
  return positionAllCards(cards, { ...opts, originPlanOf });
}

/** เก็บผลตำแหน่งเข้า Map ตาม id (ไว้ส่งต่อเป็น `extraById` ของวันถัดไป) */
export function indexById(positioned, into = new Map()) {
  positioned?.forEach?.(it => { if (it.o?.id != null) into.set(it.o.id, it); });
  return into;
}
