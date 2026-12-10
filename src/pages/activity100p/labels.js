/* ══ 💰 100P & CR (act01) — ป้าย/ค่าคงที่ (06/12 · loop smf01 · ไฟล์ข้อมูลล้วน — แปล tr() ตอนวาดเท่านั้น) ══ */

export const ACT_CODE = 'act01';
export const PERM = ['act_100p', 'manage'];      // has_perm('act_100p:manage') ฝั่ง RLS ชุดเดียวกัน

export const STATUS = [
  { value: 'Active',   label: 'ใช้งาน' },
  { value: 'Inactive', label: 'ปิด' },
];

/* Detail Bar ของแต่ละส่วน · กลยุทธ์/แผนงาน/ทีม = ของกลาง (act_strategy · act_task · act_team) เหมือนหน้ากิจกรรมอื่น */
export const DASH_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },     // 06/12 ลำดับมาตรฐานกิจกรรม: กลยุทธ์ → ของกิจกรรม → แผนงาน → ทีม (เหมือน 5S/CFO/SMF)
  { key: 'summary',  label: 'ภาพรวม' },
  { key: 'projects', label: 'รายโปรเจค' },
  { key: 'plan',     label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },
];
export const SETTING_SECTIONS = [
  { key: 'strategy', label: 'กลยุทธ์' },     // 06/12 ลำดับมาตรฐาน (user "ตัวที่เป็น Std จะเริ่มจากซ้ายไปขวา")
  { key: 'p100',     label: 'โปรเจค TSAT-P4 (100P)' },
  { key: 'cr',       label: 'โปรเจค CR ภายใน' },
  { key: 'config',   label: 'เป้า (จาก KPI)' },
  { key: 'plan',     label: 'แผนงาน' },
  { key: 'team',     label: 'ทีม' },
];
export const EDIT_SECTIONS = [
  { key: 'saving', label: 'ยอดลดรายเดือน (รายโปรเจค)' },
  { key: 'month',  label: 'ยอดขาย (จาก KPI) + CR PUR รายเดือน' },
];

export const labelOf = (list, v) => list.find(x => x.value === v)?.label ?? v ?? '';
