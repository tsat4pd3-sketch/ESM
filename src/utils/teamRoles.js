/* 👥 ตำแหน่งในทีมกิจกรรม (ตารางกลาง act_team) — ใช้ทั้งฟอร์มเพิ่มทีละคน (`useTeamSetting`) และไฟล์ Excel (`auditSheets`)
   ไม่มีชื่อทีม = คณะกรรมการ · มีชื่อทีม = ทีมย่อย · ผู้ตรวจ/ผู้รับผิดชอบพื้นที่ ใช้กับใบตรวจตามพื้นที่ (26/12) */
export const COMMITTEE = [
  { value: 'chairman', label: 'ประธาน' }, { value: 'vice', label: 'รองประธาน' },
  { value: 'admin', label: 'ผู้ประสานงาน' }, { value: 'advisor', label: 'ที่ปรึกษา' },
];
export const SUB = [{ value: 'chairman', label: 'หัวหน้าทีม' }, { value: 'vice', label: 'รองหัวหน้าทีม' }, { value: 'member', label: 'สมาชิก' },
  { value: 'auditor', label: 'ผู้ตรวจ' }, { value: 'owner', label: 'ผู้รับผิดชอบพื้นที่' }];
export const TEAM_STATUS = [{ value: 'Active', label: 'ใช้งาน' }, { value: 'Inactive', label: 'ปิด' }];
export const roleLabel = (role, unit) => (unit ? SUB : COMMITTEE).find(r => r.value === role)?.label || role;
/** กุญแจกันคนซ้ำในทีม (คอลัมน์ team_key · unique) */
export const teamKeyOf = (r) => [r.activity, r.year, r.employee_code, r.role, r.unit || '-', ...(r.act_area ? [r.act_area] : [])].join('|');
