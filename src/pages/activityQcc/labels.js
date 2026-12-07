/* ══ 👥 QCC (act06) — ป้าย/ค่าคงที่ (06/12 · loop smf01 · ไฟล์ข้อมูลล้วน — แปล tr() ตอนวาดเท่านั้น) ══ */

export const ACT_CODE = 'act06';
export const PERM_SUBMIT = ['act_qcc', 'submit'];    // สร้าง/แก้/ส่งโครงการของส่วนงานที่แก้ได้ (ร่าง / ไม่ผ่าน)
export const PERM_APPROVE = ['act_qcc', 'approve'];  // พิจารณาได้เหมือนคณะกรรมการ (ทุกส่วนงาน)
export const PERM_MANAGE = ['act_qcc', 'manage'];    // ทุกส่วนงาน + แก้/ลบทุกสถานะ
export const BUCKET = 'act-qcc';                       // bucket ส่วนตัว → signed URL

/* ลำดับมาตรฐานหน้ากิจกรรม (UI-CONVENTIONS 06/12): กลยุทธ์ → ของกิจกรรมเอง → แผนงาน → ทีม */
export const DASH_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'summary',  label: 'ภาพรวม' },
  { key: 'plan',     label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },
];
export const SETTING_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },
  { key: 'plan',     label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },
];
export const EDIT_SECTIONS = [
  { key: 'qcc', label: 'โครงการ QCC' },
];
