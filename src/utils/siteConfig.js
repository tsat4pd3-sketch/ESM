/* ══ ⚙️ ค่าตั้งระบบต่อไซต์ (ระบบกรุ๊ปบน INET · ขั้น E4 · 2026-12-14) — ทางเขียนค่าตั้ง "แถวเดียว" ══
   ฐาน (20261214a): ตารางค่าตั้งในทะเบียน `grp.config_tables` มี "ค่ากรุ๊ป" (scope_node_id null) + "ค่าของไซต์" (บริษัท/โรงงาน)
   · อ่าน = คิวรีเดิม `.eq('id', …).maybeSingle()` ได้แถวเดียวเสมอ (RLS เลือก: แถวไซต์ตัวเอง → ไม่มี = ค่ากรุ๊ป) ⇒ ไม่ต้องแก้ทางอ่าน
   · เขียน = ห้าม update/upsert ตรงบน INET — update ตรงตอนไซต์ยังไม่มีแถว = ไปโดนแถวค่ากรุ๊ป (0 แถว หรือ super แก้ค่ากรุ๊ปโดยไม่ตั้งใจ)
     upsert onConflict 'id' = 42P10 (pk เป็น (scope_key, id) แล้ว) ⇒ ทุกจุดเขียนต้องผ่าน `saveSiteConfig()` (มีด่าน)
   🔴 ระบบเดิม (Render · `IS_GROUP` false) = เรียก `legacy()` ที่ส่งมา = คิวรีเดิมเป๊ะ ไม่แตะอะไรเลย
   📄 docs/GROUP-ADMIN-DESIGN.md §4 · docs/modules/group-platform.md §ขั้น E */
import { IS_GROUP } from '../appPlatform.js';
import { tr } from './i18n.js';

/** ทะเบียนฝั่งจอ — ต้องตรงกับ `grp.config_tables` ใน 20261214a + 20261215a (ด่าน siteConfig.test.mjs) · ค่า = ฐานที่ตารางอยู่ */
export const SITE_CONFIG_TABLES = Object.freeze({
  qa_fme_config: 'main',
  obeya_cost_settings: 'main',
  dt_alert_config: 'dr',
  kanban_calc_settings: 'dr',
  transport_settings: 'dr',
  doc_forms: 'main',          // E5 (20261215a · id = doc_key) · ลำดับโลโก้อยู่ที่ src/utils/docForms.js
});

/**
 * บันทึกค่าตั้ง — คืนรูปเดียวกับ supabase-js `{ data: [row], error }` ⇒ `checkWrite`/`checkWriteRows` ใช้ต่อได้
 * @param {object} client  supabase / supabaseDR (ฐานเดียวกับตาราง)
 * @param {string} table   ต้องอยู่ใน SITE_CONFIG_TABLES
 * @param {string|number} id  id แถวเดิม (1 / 'default')
 * @param {object} patch   ช่องที่แก้ (ช่องที่ไม่มีในตาราง ฝั่ง DB ข้ามให้ · ไม่มีช่องที่แก้ได้เลย = error)
 * @param {() => PromiseLike<{data?:any, error:any}>} legacy  คิวรีเดิมของจอ (ระบบเดิมเรียกตัวนี้ตัวเดียว)
 */
export async function saveSiteConfig(client, table, id, patch, legacy) {
  if (!IS_GROUP) return legacy();
  if (!SITE_CONFIG_TABLES[table]) return { data: null, error: { message: `siteConfig: ${table} ไม่อยู่ในทะเบียนค่าตั้งต่อไซต์` } };
  const { data, error } = await client.rpc('grp_cfg_save', { p_table: table, p_id: String(id), p_patch: patch || {} });
  return { data: error || !data ? [] : [data], error };
}

/** คืนตามค่ากรุ๊ป (ลบแถวของไซต์ตัวเอง) → `{ data: n แถวที่ลบ, error }` · ระบบเดิมไม่มีแนวคิดนี้ = error */
export async function resetSiteConfig(client, table, id) {
  if (!IS_GROUP) return { data: 0, error: { message: 'siteConfig: ใช้ได้เฉพาะระบบกรุ๊ป' } };
  return client.rpc('grp_cfg_reset', { p_table: table, p_id: String(id) });
}

/** ค่านี้มาจากไหน → `{ site, from: 'site'|'group'|'none' }` · ระบบเดิม/อ่านไม่ได้ = null (จอไม่ต้องแสดงอะไร) */
export async function siteConfigState(client, table, id) {
  if (!IS_GROUP) return null;
  const { data, error } = await client.rpc('grp_cfg_state', { p_table: table, p_id: String(id) });
  return error || !data ? null : data;
}

/**
 * 🏢 ลำดับโลโก้ของใบพิมพ์ (E5 · docs/GROUP-ADMIN-DESIGN.md §5) — เรียกจาก `docForms.js` merge() ที่เดียว
 *   ใบที่ไซต์ทับ (แถวมี scope_node_id + ตั้งโลโก้) → โลโก้ไซต์ (grp.site_profile) → โลโก้แม่แบบ → null (ใบพิมพ์ถอยไปโลโก้ในโค้ด)
 * 🔴 ระบบเดิม: แถวไม่มี scope_node_id + ไม่มีโลโก้ไซต์ ⇒ = row.logo_url เป๊ะ (ด่าน siteConfig.test.mjs)
 */
export function pickDocLogo(row, siteLogo) {
  if (row?.scope_node_id && row.logo_url) return row.logo_url;
  return siteLogo || (row?.scope_node_id ? null : row?.logo_url) || null;
}

/** ป้ายสั้นบนจอ (แยกให้เทสได้) */
export function siteConfigLabel(state) {
  if (!state) return null;
  if (state.from === 'site') return tr('ค่าของไซต์นี้ (ทับค่ากรุ๊ป)');
  if (state.from === 'group') return tr('ใช้ค่ากรุ๊ป — บันทึกเมื่อไร = ไซต์นี้มีค่าของตัวเอง');
  return tr('ยังไม่มีค่ากรุ๊ป — ให้ super user ตั้งก่อน');
}
