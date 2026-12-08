/* ══ 💡 Kaizen (act05) — ป้าย/ค่าคงที่ (06/12 · loop smf01 · ไฟล์ข้อมูลล้วน — แปล tr() ตอนวาดเท่านั้น) ══ */

export const ACT_CODE = 'act05';
export const PERM_SUBMIT = ['act_kaizen', 'submit'];    // ส่ง/แก้ใบของส่วนงานที่แก้ได้ (ก่อนประเมิน)
export const PERM_CHECK = ['act_kaizen', 'check'];      // หัวหน้างาน: ตรวจใบของส่วนงานที่แก้ได้ ก่อนส่ง ผจก. (06/12 รอบ 2)
export const PERM_APPROVE = ['act_kaizen', 'approve'];  // ผจก.ต้นสังกัด: ประเมินใบของส่วนงานที่แก้ได้
export const PERM_MANAGE = ['act_kaizen', 'manage'];    // ทุกส่วนงาน + แก้/ลบใบที่ประเมินแล้ว
export const BUCKET = 'act-kaizen';                       // bucket ส่วนตัว → signed URL

/* ลำดับมาตรฐานหน้ากิจกรรม (UI-CONVENTIONS 06/12): กลยุทธ์ → ของกิจกรรมเอง → แผนงาน → ทีม */
export const DASH_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'summary',  label: 'ภาพรวม' },
  { key: 'works',    label: 'ผลงาน Kaizen' },
  { key: 'project',  label: 'โปรเจคปรับปรุง' },
  { key: 'plan',     label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },
];
export const SETTING_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'criteria', label: 'เกณฑ์ประเมิน' },
  { key: 'plan',     label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },
];
export const EDIT_SECTIONS = [
  { key: 'kaizen', label: 'ใบ Kaizen' },
  { key: 'project', label: 'โปรเจคปรับปรุง' },
];
