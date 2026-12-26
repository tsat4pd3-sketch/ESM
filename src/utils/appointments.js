/* 👥 สิทธิ์กิจกรรมจากการแต่งตั้งทีมประจำปี (26/12 · คำสั่ง user "ถ้าแต่งตั้งระดับของคนนั้น ก็มีสิทธิ์ดำเนินงานตามระดับที่กำหนด")
   ประธาน/รอง/ผู้ประสานงาน = ทุกอย่างของกิจกรรมนั้น · หัวหน้า/รองทีมย่อย = แผน+บันทึกของทีมตัวเอง · ผู้ตรวจ = ตรวจ ·
   ทุกคนที่ได้รับแต่งตั้ง = เปิดหน้าได้ · ข้อมูลมาจาก RPC `act_my_access()` (ปี/กติกาคิดฝั่งฐาน · ด่านจริง = RLS)
   ⚠️ เป็นการ "เพิ่ม" บนสิทธิ์ตามตำแหน่งงานเท่านั้น · ไฟล์นี้ข้อมูลล้วน — ตัวเก็บสถานะอยู่ใน `permissions.js` */
import { ACTIVITIES } from './activityPages.js';

/* คีย์สิทธิ์ → กิจกรรมเจ้าของ (คู่กับ has_perm ใน 20261226c_act_appointed_rights_main.sql — แก้ต้องแก้คู่กัน) */
export const KEY_ACT = { act_100p: 'act01', act_5s: 'act02', act_smf: 'act03', act_kyt: 'act11', act_kaizen: 'act05', act_qcc: 'act06', act_cfo: 'act08' };
const ACTIONS = new Set(['manage', 'submit', 'check', 'approve']);
const PAGE_ACT = Object.fromEntries(ACTIVITIES.map(a => [`page:${a.path}`, a.code]));

export const NO_APPOINT = { acts: {}, kyt: false, kyt_lead: [] };

/** การแต่งตั้งให้สิทธิ์คีย์นี้ไหม */
export function appointedFor(ap, key) {
  if (!ap) return false;
  if (key === 'page:/activity-kyt') return !!ap.acts?.act11 || !!ap.kyt;   // KYT = กิจกรรมย่อยของ Safety · คนในทีม KYT เห็นเฉพาะ KYT
  if (PAGE_ACT[key]) return !!ap.acts?.[PAGE_ACT[key]];
  const [res, action] = String(key).split(':');
  return ACTIONS.has(action) && !!ap.acts?.[KEY_ACT[res]]?.committee;
}
