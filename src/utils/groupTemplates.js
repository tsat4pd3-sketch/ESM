/* 📐 ตัวช่วยของจอแม่แบบกรุ๊ป (src/pages/groupAdmin/GroupTemplates.jsx · ระบบกรุ๊ป 18/12)
   รายการช่อง/ชนิดมาจากฐาน (grp_cfg_template_list → pg_attribute) — ไฟล์นี้แค่เลือกช่องที่คนแก้ได้ + สร้าง patch
   ช่องตรวจสอบ (updated_*) ไม่ให้แก้ · updated_at ใส่เวลาปัจจุบันให้เองเมื่อมีช่องอื่นเปลี่ยน */

/** ช่องตรวจสอบ — ระบบเขียนเอง ห้ามคนแก้ */
const AUDIT = /^updated_(at|by|by_name|by_uid)$/;

/** ชนิดคอลัมน์ (format_type) → ชนิดช่องกรอก · null = ไม่โชว์ (uuid/jsonb/วันที่ — ยังไม่มีตัวกรอกที่ปลอดภัย) */
export function colKind(type) {
  const t = String(type || '').toLowerCase();
  if (t === 'boolean') return 'bool';
  if (/^(integer|smallint|bigint|numeric|real|double precision)/.test(t)) return 'num';
  if (/^(text|character varying)/.test(t)) return 'text';
  return null;
}

/** [{name,type}] → [{name,type,kind}] เฉพาะช่องที่คนแก้ได้ (ลำดับตามฐาน) */
export function templateEditableCols(cols) {
  return (Array.isArray(cols) ? cols : [])
    .filter(c => c && !AUDIT.test(c.name))
    .map(c => ({ ...c, kind: colKind(c.type) }))
    .filter(c => c.kind);
}

/** ค่าในช่องกรอก → ค่าที่ส่งฐาน (ตัวเลขว่าง = null · ตัวเลขพิมพ์ผิด = undefined = ไม่ส่ง) */
function coerce(kind, v) {
  if (kind === 'bool') return !!v;
  if (kind === 'num') {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : undefined;
  }
  return v === null || v === undefined ? null : String(v);
}

/** patch เฉพาะช่องที่ต่างจากค่าเดิม · มีช่องเปลี่ยน + ตารางมี updated_at = ใส่เวลาให้ (now ส่งเข้าได้เพื่อเทส) */
export function templatePatch(cols, row, draft, now = new Date()) {
  const out = {};
  for (const c of cols || []) {
    const v = coerce(c.kind, draft?.[c.name]);
    if (v === undefined) continue;
    const old = row?.[c.name] ?? null;
    const same = c.kind === 'num' ? (old === null ? v === null : v !== null && Number(old) === v) : (old ?? (c.kind === 'bool' ? false : null)) === v;
    if (!same) out[c.name] = v;
  }
  if (Object.keys(out).length && row && Object.prototype.hasOwnProperty.call(row, 'updated_at')) out.updated_at = now.toISOString();
  return out;
}

/** ชื่อตาราง (ป้ายบนจอ · ไม่มี = ใช้คำอธิบายในทะเบียน grp.config_tables.why) */
export const TEMPLATE_TABLE_LABEL = {
  qa_fme_config: 'QA เรียกตรวจ First/Middle/End',
  obeya_cost_settings: 'ค่าแรง OT มาตรฐาน (Obeya)',
  dt_alert_config: 'เกณฑ์แจ้งเตือนเครื่องหยุดค้าง',
  kanban_calc_settings: 'ค่ากลางคำนวณคัมบัง',
  transport_settings: 'ผังรถส่งของ (มาตราส่วน · เวลาจอด)',
};

/** ชื่อช่อง (ไม่มี = ชื่อคอลัมน์) */
export const TEMPLATE_COL_LABEL = {
  is_enabled: 'เปิดใช้',
  first_due_min: 'First ภายใน (นาที)',
  end_due_min: 'End ภายใน (นาที)',
  mid_after_min: 'Middle ทุก (นาที)',
  escalate_min: 'แจ้งหัวหน้าเมื่อเกิน (นาที)',
  max_alerts: 'แจ้งเตือนสูงสุด (ครั้ง)',
  skip_older_min: 'ข้ามใบที่เก่ากว่า (นาที)',
  mid_mode: 'โหมด Middle (off / lot / min)',
  mid_lot_ratio: 'Middle ทุกกี่ล็อต',
  mid_max_per_run: 'Middle สูงสุดต่อรอบ',
  mid_min_pcs: 'Middle ขั้นต่ำ (ชิ้น)',
  linked_only: 'เฉพาะพาร์ทที่ผูกแผนตรวจ',
  shift_start_grace_min: 'เลื่อน First งานยกยอดต้นกะ (นาที)',
  ot_wage_per_hour: 'ค่าแรง OT (บาท/ชม.)',
  note: 'หมายเหตุ',
  open_alert_min: 'แจ้งเมื่อเปิดค้างเกิน (นาที)',
  working_days: 'วันทำงาน/เดือน',
  efficiency_pct: 'ประสิทธิภาพ (%)',
  hours_per_day: 'ชั่วโมง/วัน',
  meters_per_unit: 'เมตรต่อหน่วยผัง',
  dwell_min: 'เวลาจอดต่อจุด (นาที)',
};
