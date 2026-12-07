/* ══ 👥 QCC — แจ้งเตือนในแอป 2 เรื่อง (06/12 · loop smf01 · ทะเบียน notification_rules · migration 20261206e) ══
   qcc_review = ส่ง/ส่งใหม่ → คณะกรรมการ QCC ของปี (ตัวคน: RPC act06_committee_users · ปิดเสียงไม่ได้ = คิวรอคนลงมือ)
   qcc_result = อนุมัติ / ไม่ผ่าน → คนที่สร้างโครงการ (extra_user_ids)
   · fire-and-forget — แจ้งพลาดห้ามลากการบันทึกล้ม (notifyEvent) */
import { supabase } from '../../supabaseClient';
import { notifyEvent } from '../../utils/notifyEvent';
import { unitLabel } from './qcc.js';

const LINK = '/activity-qcc?tab=edit&sec=qcc';
const lines = (p) => [`👥 ${p.group_name} — ${p.topic}`, `หัวหน้ากลุ่ม ${p.leader_name} (${p.leader_code}) · ${unitLabel(p)}`];

export async function notifyQccSubmitted(p, actor, resubmit = false) {
  try {
    const { data } = await supabase.rpc('act06_committee_users', { p_year: p.year });
    const ids = (data || []).filter(Boolean);
    if (!ids.length) return;           // ยังไม่ตั้งคณะกรรมการ — จอ Edit Data เขียนบอกแล้ว
    notifyEvent({
      event: 'qcc_review', type: 'info', ref_table: 'act06_qcc', ref_id: p.id, section: p.section, actor, link: LINK, extra_user_ids: ids,
      title: `👥 QCC ${resubmit ? 'ส่งใหม่หลังแก้' : 'ใหม่'} รอคณะกรรมการพิจารณา — ${p.section}`, lines: lines(p),
    });
  } catch { /* fire-and-forget */ }
}

export function notifyQccResult(p, status, note, actor) {
  if (!p.created_by) return;
  notifyEvent({
    event: 'qcc_result', type: status === 'approved' ? 'success' : 'error', ref_table: 'act06_qcc', ref_id: p.id, section: p.section, actor, link: LINK,
    extra_user_ids: [p.created_by],
    title: `👥 QCC ${status === 'approved' ? 'อนุมัติแล้ว' : 'ไม่ผ่าน — แก้แล้วส่งใหม่'} — ${p.group_name}`,
    lines: [...lines(p), ...(note ? [`💬 ${note}`] : [])],
  });
}
