/* ══ 📸 typeFreeze — เขียน "คำตัดสินของทะเบียนประเภท" ตรึงลงแถว downtime/ของเสีย ════════════
 *
 * (2026-12-01 · คำสั่ง user "ไล่ดูทั้งระบบว่ายังมีที่ไหนคิดย้อนหลังไม่ได้อีก" → ทำข้อ 1)
 *
 * ทำไมต้องมี: `dr_downtime_types` 92 แถว **แก้ 63 แถวใน 90 วัน** · `dr_defect_types` 32 แถว
 *   **แก้ 27 แถว** ⇒ หมวด planned/unplanned · เพดานนาที · ธงงานทดลอง ของใบเก่าถูกอ่านสดทุกครั้ง
 *   = **%A/%Q ของกะที่ปิดไปแล้วขยับเงียบๆ** (วัดจริง: แก้ 15 ชนิด 16-18/11 กระทบ 3,604 แถว)
 *
 * 🔴 กฎ (เจ้าของกฎการอ่าน/จัดกลุ่ม = `src/utils/oee.js` §snapshot ที่ 4 — ที่นี่แค่เขียน):
 *    · ตรึงเฉพาะแถวที่ยังว่าง — **มีค่าแล้วห้ามทับ** · ตอบไม่ได้ = ข้ามแถว ห้ามเดา
 *    · เรียกตอน **ปิดกะ / ขอปิดกะ / คำนวณใหม่** ด้วยแถวชุดเดียวกับที่ใช้คิดเลขรอบนั้น
 *    · **ห้าม backfill กะเก่า** (เดาทะเบียนของวันนั้นไม่ได้ — ไม่มีค่าตรึง = ถอยไปทะเบียนสดเป๊ะ)
 * 🔴 ห้ามล้มเหลวเงียบ: คืน `failed` + เหตุผลให้ผู้เรียกเขียนบนจอ (ปิดกะไม่ล้มเพราะเรื่องนี้)
 *    · ยังไม่ apply migration (42703/42P01) = ข้ามเงียบได้ แต่ขึ้น console.warn ไว้
 */
import { IN_CHUNK } from '../utils/fetchByIds';
import { typeFreezePatches } from '../utils/oee';

/** โค้ดที่แปลว่า "ยังไม่ได้ apply migration" — ข้ามได้ ไม่ใช่ความผิดพลาดของผู้ใช้ */
const SCHEMA_GAP = ['42703', '42P01'];

const chunk = (arr, n = IN_CHUNK) => {
  const out = [];
  for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n));
  return out;
};

/**
 * ตรึงค่าทะเบียนลงแถวที่ยังไม่ตรึง
 * @param {object} sb                 client ฝั่ง DR (`supabaseDR`)
 * @param {{downtimes?:Array, defects?:Array}} rows แถวที่ใช้คิดเลขรอบนี้ (embed ทะเบียนมาแล้ว)
 * @returns {Promise<{frozen:number, failed:number, schemaGap:boolean, reason:string|null}>}
 *          `frozen` = จำนวนแถวที่สั่งตรึง · `failed` = จำนวนแถวที่สั่งไม่สำเร็จ
 */
export async function stampTypeFreeze(sb, { downtimes = [], defects = [] } = {}) {
  const { dt, dft } = typeFreezePatches({ downtimes, defects });
  let frozen = 0, failed = 0, schemaGap = false, reason = null;

  const run = async (table, groups) => {
    for (const g of groups) {
      for (const ids of chunk(g.ids)) {
        const { error } = await sb.from(table).update(g.patch).in('id', ids);
        if (error) {
          if (SCHEMA_GAP.includes(error.code)) {
            schemaGap = true;
            console.warn(`[typeFreeze] ${table}: ยังไม่ได้ apply migration 20261201d — ข้ามการตรึงค่า`, error.message);
          } else {
            failed += ids.length;
            reason = reason || error.message;
            console.warn(`[typeFreeze] ${table}: ตรึงค่าไม่สำเร็จ`, error);
          }
          continue;
        }
        frozen += ids.length;
      }
    }
  };

  await run('downtime_logs', dt);
  await run('defect_logs', dft);
  return { frozen, failed, schemaGap, reason };
}
