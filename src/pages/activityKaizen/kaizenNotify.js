/* ══ 💡 Kaizen — แจ้งเตือนในแอป 3 เรื่อง (06/12 · loop smf01 · ทะเบียน notification_rules · migration 20261206d) ══
   kaizen_check  = ส่ง/ส่งใหม่ → หัวหน้างานของส่วนงาน (ปิดเสียงไม่ได้ · คิวรอคนลงมือ)
   kaizen_review = หัวหน้างานตรวจผ่าน → ผจก.ของส่วนงาน (ปิดเสียงไม่ได้)
   kaizen_result = อนุมัติ / ไม่เข้าหลักเกณฑ์ / ส่งกลับ → คนกรอกใบ (extra_user_ids · ไม่รู้ตัวคน = leader ส่วนงาน)
   · ส่ง `section` ทุกครั้ง (inapp_match_section) · fire-and-forget — แจ้งพลาดห้ามลากการบันทึกล้ม (notifyEvent) */
import { notifyEvent } from '../../utils/notifyEvent';
import { unitLabel } from './kaizen.js';

const LINK = '/activity-kaizen?tab=edit&sec=kaizen';
const head = (k) => `💡 ${k.title}`;
const who = (k) => `👤 ${k.employee_name} (${k.employee_code}) · ${unitLabel(k)}`;

/** ใบใหม่/ส่งใหม่ → หัวหน้างานตรวจ */
export function notifyKaizenSubmitted(k, actor, resubmit = false) {
  notifyEvent({
    event: 'kaizen_check', type: 'info', ref_table: 'act05_kaizen', ref_id: k.id, section: k.section, actor, link: LINK,
    title: `💡 Kaizen ${resubmit ? 'ส่งใหม่หลังแก้' : 'ใหม่'} รอหัวหน้างานตรวจ — ${k.section}`,
    lines: [head(k), who(k)],
  });
}

/** หัวหน้างานตรวจผ่าน → ผจก.ประเมิน */
export function notifyKaizenChecked(k, actor) {
  notifyEvent({
    event: 'kaizen_review', type: 'info', ref_table: 'act05_kaizen', ref_id: k.id, section: k.section, actor, link: LINK,
    title: `💡 Kaizen รอ ผจก.ประเมิน — ${k.section}`,
    lines: [head(k), who(k), `🔎 หัวหน้างานตรวจผ่าน: ${actor || '-'}`],
  });
}

/** ผลพิจารณา → คนกรอกใบ */
export function notifyKaizenResult(k, status, extra, actor) {
  const txt = status === 'approved' ? `✅ อนุมัติ · เกรด ${extra?.grade} · รางวัล ${extra?.reward} บาท${extra?.reg ? ` · เลขทะเบียน ${extra.reg}` : ''}`
    : status === 'rejected' ? '❌ ไม่เข้าหลักเกณฑ์' : '↩️ ส่งกลับให้แก้ไข';
  notifyEvent({
    event: 'kaizen_result', type: status === 'approved' ? 'success' : status === 'rejected' ? 'error' : 'info',
    ref_table: 'act05_kaizen', ref_id: k.id, section: k.section, actor, link: LINK,
    extra_user_ids: k.created_by ? [k.created_by] : [],
    title: `💡 ผล Kaizen: ${txt.split(' · ')[0]} — ${k.title}`,
    lines: [head(k), who(k), txt, extra?.note ? `📝 ${extra.note}` : ''],
  });
}
