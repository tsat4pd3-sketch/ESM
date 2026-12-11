/* ══ 🏛️ สิทธิ์ต่อไซต์ (ระบบกรุ๊ปบน INET · ขั้น E2 · 2026-12-13) — ตัวรวมแถวสำหรับจอ /permissions ══
   ฐาน: `role_permissions.scope_node_id` null = แม่แบบกรุ๊ป · = ไซต์ (company/plant) → ทับแม่แบบเฉพาะ (role, คีย์) นั้น
   ตัวตัดสินจริงอยู่ฝั่ง DB (`grp.perm_for` → has_perm) · ไฟล์นี้แค่ประกอบตารางให้จอ "ตั้งให้ไซต์ X" เห็นค่าที่มีผลจริง
   + รู้ว่าช่องไหนทับไว้ (เข้ม + ปุ่มคืน) ช่องไหนตามแม่แบบ (จาง)
   ⚠️ ใช้เฉพาะหลัง `IS_GROUP` — ระบบเดิมไม่มีคอลัมน์นี้ (ไฟล์นี้ไม่ import อะไร ⇒ เทสด้วย node ได้)
   📄 docs/GROUP-ADMIN-DESIGN.md §2 */

/** คีย์ upsert ของ role_permissions บนฐาน INET (unique คอลัมน์ล้วน · scope_key = coalesce(scope_node_id, ศูนย์)) */
export const RP_CONFLICT_GROUP = 'scope_key,role,permission_key';

/**
 * รวมแถวแม่แบบ + แถวของไซต์ที่เลือก
 * @param {Array<{role:string, permission_key:string, allowed:boolean, scope_node_id?:string|null}>} raw
 * @param {string|null} site  null = กำลังตั้งแม่แบบกรุ๊ป
 * @returns {{ rows: Array<{role,permission_key,allowed}>, overridden: Set<string>, base: Map<string, boolean> }}
 *   rows = ค่าที่มีผลจริงในไซต์นั้น · overridden = `${role}:${key}` ที่ไซต์ทับไว้ · base = ค่าแม่แบบ (ไว้คืนค่าตอนกด "คืนตามแม่แบบ")
 */
export function resolveSiteRows(raw, site) {
  const base = new Map();
  const mine = new Map();
  for (const r of raw || []) {
    if (!r) continue;
    const id = `${r.role}:${r.permission_key}`;
    if (r.scope_node_id == null) base.set(id, r.allowed);
    else if (site && r.scope_node_id === site) mine.set(id, r.allowed);
    // แถวของไซต์อื่น (คิวรีไม่ควรส่งมา) = ทิ้ง ไม่ปน
  }
  const out = new Map(base);
  for (const [id, v] of mine) out.set(id, v);
  const rows = [];
  for (const [id, allowed] of out) {
    const i = id.indexOf(':');
    rows.push({ role: id.slice(0, i), permission_key: id.slice(i + 1), allowed });
  }
  return { rows, overridden: new Set(mine.keys()), base };
}
