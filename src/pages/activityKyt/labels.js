/* ══ 🛡️ KYT (act04) — ป้าย/ค่าคงที่ (06/12 · loop smf01 · ไฟล์ข้อมูลล้วน — แปล tr() ตอนวาดเท่านั้น) ══ */

export const ACT_CODE = 'act04';
export const PERM_MANAGE = ['act_kyt', 'manage'];   // ตั้งทีม + แก้ผลได้ทุกแผนก (RLS has_perm ชุดเดียวกัน)
export const PERM_SUBMIT = ['act_kyt', 'submit'];   // ส่ง KYT ของทีมในส่วนงานที่แก้ได้ (ชั้น ③ · act04_can_write_group)
export const BUCKET = 'act-kyt';                      // bucket ส่วนตัว (รูปคน/หน้างาน) → signed URL

export const STATUS = [
  { value: 'Active',   label: 'ใช้งาน' },
  { value: 'Inactive', label: 'ปิด' },
];
export const MEMBER_ROLE = [
  { value: 'leader', label: 'หัวหน้ากลุ่ม' },
  { value: 'member', label: 'สมาชิก' },
];

export const labelOf = (list, v) => list.find(x => x.value === v)?.label ?? v ?? '';
