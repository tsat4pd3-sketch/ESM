/* 🏭 userPlant — จอจัดการผู้ใช้ "รู้จักโรงงาน" (ระบบกรุ๊ปบน INET · 23/12 · คำสั่ง user "แก้จอจัดการผู้ใช้ให้รองรับหลายโรงงาน")
 *
 * โรงงานของบัญชี = `profiles.plant_node_id` (มีเฉพาะฐาน INET · trigger `grp_stamp_plant` ตั้งจาก `org_node_id`)
 * 🔴 ระบบเดิม (Render/Supabase) ไม่มีคอลัมน์นี้ ⇒ ผู้เรียกต้องขอคอลัมน์เฉพาะ `IS_GROUP` เท่านั้น
 * 🔴 "หลายโรงงาน" ตัดสินจากผังที่ผู้ใช้คนนี้ "เห็น" (RLS ของ org_nodes ตัดกิ่งให้แล้ว) — admin ไซต์เห็นโรงงานเดียว
 *    = จอเหมือนเดิมทุกอย่าง · super user / ผู้ดูหลายโรงงาน = มีช่องกรอง + ป้ายโรงงาน
 * ⚠️ ฟังก์ชันล้วน ไม่ยิง DB (เทส `__tests__/userPlant.test.mjs`)
 */
import { isUnderUpper, upperPath } from './orgUpper.js';
import { orgNodeCompare } from './listOrder.js';

const s = (v) => String(v ?? '').trim();

/** โหนดโรงงานที่เปิดใช้ ในผังที่เห็น (เรียงตามผัง) */
export function plantsOf(nodes) {
  return (nodes || []).filter((n) => n?.kind === 'plant' && n.is_active !== false).sort(orgNodeCompare);
}

/** ต้องโชว์เรื่องโรงงานบนจอไหม — ระบบกรุ๊ป + เห็นมากกว่า 1 โรงงาน */
export const isMultiPlant = (isGroup, nodes) => !!isGroup && plantsOf(nodes).length > 1;

/** ชื่อโรงงานของ id · ไม่รู้/ไม่มี = null (จอต้องเขียนว่า "ไม่รู้โรงงาน" ห้ามเดา) */
export function plantName(id, nodes) {
  if (!id) return null;
  const n = (nodes || []).find((x) => s(x.id) === s(id));
  return n ? (n.name || n.code || null) : null;
}

/** คอลัมน์ "โรงงาน" ของตาราง — `{ name, upper }` · `upper` = SPG / บริษัทเหนือโรงงาน (บน→ล่าง · ไม่รวมกลุ่มบริษัทชั้นบนสุด)
 *  ไม่รู้โรงงาน = null (จอเขียนว่า "ไม่รู้โรงงาน" ห้ามเว้นว่าง) */
export function plantCell(id, nodes) {
  const name = plantName(id, nodes);
  if (!name) return null;
  const upper = upperPath(id, nodes)
    .filter((n) => s(n.id) !== s(id) && n.kind !== 'company_group')
    .map((n) => n.name || n.code)
    .filter(Boolean)
    .join(' · ');
  return { name, upper };
}

/** บัญชีนี้ผ่านตัวกรองโรงงานไหม · ไม่เลือก = ผ่าน · `'__none__'` = บัญชีที่ไม่รู้โรงงาน */
export const NO_PLANT = '__none__';
export function matchPlant(user, filterPlant) {
  if (!filterPlant) return true;
  if (filterPlant === NO_PLANT) return !user?.plant_node_id;
  return s(user?.plant_node_id) === s(filterPlant);
}

/** แถวติ๊ก Cost Center (`catalogTree()` · มี `nodeId`) เฉพาะใต้โรงงานนั้น · ไม่ระบุโรงงาน = ทุกแถว (เดิม) */
export function ccRowsForPlant(rows, plantId, nodes) {
  if (!plantId) return rows || [];
  return (rows || []).filter((r) => isUnderUpper(r.nodeId, plantId, nodes));
}

/** ชั้นผังของบัญชีสำหรับตาราง /add-user (24/12 · คำสั่ง user — แตกคอลัมน์ตามชั้นในระบบ ไม่ใช้ชื่อเรียกเอง)
 *  `{ spg, company, plant, department }` — ค่าว่าง = null (จอเขียน "—")
 *  · ชั้นบน (SPG/บริษัท/โรงงาน) ไล่จาก `plant_node_id` (INET) ไม่มีก็ไล่จาก `org_node_id`
 *  · แผนก = โหนด `department` ที่ไล่ขึ้นจาก `org_node_id` (หยุดที่ชั้นบน) · ผูกระดับส่วนงาน = ไม่มีแผนก (null ไม่เดา) */
export function orgChainOf(user, nodes) {
  const list = nodes || [];
  const byId = new Map(list.map((n) => [s(n.id), n]));
  const ups = upperPath(user?.plant_node_id || user?.org_node_id, list);
  const pick = (k) => { const n = ups.find((x) => x.kind === k); return n ? (n.name || n.code || null) : null; };
  let department = null;
  const seen = new Set();
  let cur = user?.org_node_id == null ? null : byId.get(s(user.org_node_id));
  while (cur && !seen.has(s(cur.id))) {
    seen.add(s(cur.id));
    if (['company_group', 'spg', 'company', 'plant'].includes(cur.kind)) break;
    if (cur.kind === 'department') { department = cur.name || cur.code || null; break; }
    cur = cur.parent_id == null ? null : byId.get(s(cur.parent_id));
  }
  return { spg: pick('spg'), company: pick('company'), plant: pick('plant'), department };
}
