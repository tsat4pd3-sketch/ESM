/* 🗄️ jigRetire — "จิ๊กนี้ลบได้ไหม / ปลดระวางยังไง" (2026-12-20 · smf01)
   inspections.jig_id = ON DELETE CASCADE ⇒ ลบจิ๊กที่เคยตรวจ = ประวัติตรวจหายถาวร
   ⇒ เคยตรวจแล้ว = ปลดระวาง (`jigs.retired_at`) แทน · นับไม่ได้ = ไม่ลบ ไม่ปลด (fail-closed)
   ฝั่ง DB มี trigger `trg_jig_delete_guard` เป็นด่านชั้นสอง (migration 20261220_jigs_retire_dr.sql) */

/** ปลดระวางแล้วหรือยัง — ไม่มีคอลัมน์/ว่าง = ใช้งานอยู่ */
export const isRetiredJig = (j) => !!j?.retired_at;

/**
 * ตัดสินจากผลนับประวัติตรวจ
 * @param {{count:number|null, error:any}} res ผลจาก `select(…, { count:'exact', head:true })`
 * @returns {'unknown'|'retire'|'delete'}
 */
export function jigDeleteDecision(res) {
  if (!res || res.error || res.count == null) return 'unknown';
  return res.count > 0 ? 'retire' : 'delete';
}

/** นับประวัติตรวจของจิ๊ก (head count · ไม่ดึงแถว) */
export async function countJigInspections(client, jigId) {
  if (!client || !jigId) return { count: null, error: { message: 'ไม่มี id จิ๊ก' } };
  try {
    const { count, error } = await client.from('inspections')
      .select('id', { count: 'exact', head: true }).eq('jig_id', jigId);
    return { count: count ?? null, error: error || null };
  } catch (e) {
    return { count: null, error: e };
  }
}

/**
 * ปลดระวาง: ตั้ง `retired_at` ก่อน (ล้ม = หยุด ไม่แตะอย่างอื่น) แล้วปิดงานที่ยังวิ่งอยู่
 *   · แผน PM ของทุกใบตรวจของจิ๊กนี้ (`pm_plans.is_active=false`) — ไม่งั้นตาราง PM ยังนัดตรวจของที่เลิกใช้
 *   · รายการ AM รายวัน (`pm_daily_line_targets.is_active=false`)
 * ข้อมูลไม่ถูกลบเลย · ขั้นหลังล้ม = ปลดแล้วแต่คืน `warnings` ให้จอบอก (ไม่ย้อนการปลด)
 * @returns {Promise<{ok:boolean, error?:string, warnings:string[], plans:number, targets:number}>}
 */
export async function retireJig(client, jig, now = new Date()) {
  const out = { ok: false, warnings: [], plans: 0, targets: 0 };
  if (!client || !jig?.id) return { ...out, error: 'ไม่มี id จิ๊ก' };
  const r = await client.from('jigs').update({ retired_at: now.toISOString() })
    .eq('id', jig.id).is('retired_at', null).select('id');
  if (r.error) return { ...out, error: r.error.message || String(r.error) };
  if (!(r.data || []).length) return { ...out, error: 'ปลดระวางไม่สำเร็จ (0 แถว) — ไม่มีสิทธิ์ หรือถูกปลด/ลบไปแล้ว' };
  out.ok = true;

  const cl = await client.from('checklists').select('id').eq('equipment_id', jig.id);
  if (cl.error) out.warnings.push(`อ่านใบตรวจไม่ได้ — แผน PM ยังไม่ถูกปิด: ${cl.error.message}`);
  const clIds = (cl.data || []).map(c => c.id);
  if (clIds.length) {
    const p = await client.from('pm_plans').update({ is_active: false })
      .in('checklist_id', clIds).eq('is_active', true).select('id');
    if (p.error) out.warnings.push(`ปิดแผน PM ไม่สำเร็จ: ${p.error.message}`);
    else out.plans = (p.data || []).length;
  }
  const t = await client.from('pm_daily_line_targets').update({ is_active: false })
    .eq('jig_id', jig.id).eq('is_active', true).select('id');
  if (t.error) out.warnings.push(`ปิดรายการ AM รายวันไม่สำเร็จ: ${t.error.message}`);
  else out.targets = (t.data || []).length;
  return out;
}
