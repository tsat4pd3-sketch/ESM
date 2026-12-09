/* ══ 🏛️ TPM 8 เสาหลัก — ทะเบียนขั้นของแต่ละเสา + "ระบบรองรับขั้นนี้แค่ไหน" (2026-12-09 · คำสั่ง user) ══
   *"อยากให้ทำแบบเจาะลึกแต่ละเสาด้วยว่ามีกี่ step ขาดอะไรบ้าง"*

   🔴 เจ้าของกฎ "เสา/ขั้น/สถานะความพร้อม" ที่เดียว — จอ /tpm (ภาพรวม + เจาะลึก) อ่านจากที่นี่ **ห้ามประกาศขั้นซ้ำในหน้า**
   · ขั้นของแต่ละเสาย่อจากแนว JIPM ให้เหลือขั้นที่ "ชี้ได้ว่าระบบเก็บอะไร" — ไม่ใช่คู่มือ TPM ฉบับเต็ม
   · แต่ละขั้นผูก `signal` = ตัวนับจากข้อมูลจริง (`src/lib/tpmLoad.js` คิวรี) · `signal: null` = **ระบบยังไม่มีที่เก็บ**
     แล้ว `missing` บอกว่าขาดอะไร (ข้อความนี้คือ "สิ่งที่ต้องทำต่อ" ที่ user ขอเห็น)
   · สถานะขั้น = ความพร้อมของ "ข้อมูลในระบบ" ไม่ใช่ผลการทำ TPM ของโรงงาน — จอต้องเขียนแบบนี้ ห้ามเรียก "ตามเป้า"
   🔴 ข้อมูลไม่พอ/อ่านไม่ได้ ห้ามขึ้นเขียว (กฎความซื่อสัตย์ของจอ) · อ่านไม่ได้ = `unknown` (เทา) ไม่ใช่ `empty`
   📄 docs/modules/tpm.md §8 เสาหลัก */

/** สถานะของ "ขั้น" · tone = ชื่อโทนกลาง (statusTone.js) */
export const STEP_STATE = {
  ok:      { label: 'ระบบเก็บแล้ว · มีข้อมูล',   tone: 'good', short: 'พร้อม' },
  thin:    { label: 'ระบบเก็บแล้ว · ข้อมูลยังน้อย', tone: 'warn', short: 'ข้อมูลน้อย' },
  empty:   { label: 'มีที่เก็บ · ยังไม่มีใครบันทึก', tone: 'warn', short: 'ยังไม่ใช้' },
  missing: { label: 'ระบบยังไม่มีที่เก็บ',         tone: 'bad',  short: 'ยังไม่มี' },
  unknown: { label: 'อ่านข้อมูลไม่ได้',            tone: 'none', short: 'อ่านไม่ได้' },
};
export const STEP_STATE_ORDER = ['ok', 'thin', 'empty', 'missing', 'unknown'];

/**
 * ตัวนับที่ loader ต้องหามาให้ · `min` = เกณฑ์ "มีข้อมูลพอเรียกว่าใช้งานจริง" · `win` = ช่วงที่นับ (ข้อความบนจอ)
 * 🔴 เพิ่มตัวนับใหม่ = เติมที่นี่ + คิวรีใน tpmLoad.js (เทสตรวจว่าทุก signal ที่ขั้นอ้าง มีในทะเบียนนี้)
 */
export const SIGNALS = {
  ftag_90d:          { label: 'F-Tag ที่ติด',                          win: '90 วัน', min: 10, unit: 'ใบ' },
  ftag_fixed_src:    { label: 'F-Tag แหล่งสกปรก/จุดเข้าถึงยาก ที่แก้แล้ว', win: 'ทั้งหมด', min: 3, unit: 'ใบ' },
  am_targets:        { label: 'เครื่องที่ตั้งจุดตรวจ AM รายกะ',          win: 'ทะเบียน', min: 10, unit: 'จุด' },
  am_insp_30d:       { label: 'ใบตรวจ AM/PM ที่บันทึก',                win: '30 วัน', min: 100, unit: 'ใบ' },
  am_ng_mo_90d:      { label: 'ใบซ่อมที่เปิดจากผลตรวจ AM/PM',           win: '90 วัน', min: 5, unit: 'ใบ' },
  fives_audit_90d:   { label: 'ผลตรวจ 5ส',                             win: '90 วัน', min: 5, unit: 'ครั้ง' },
  am_step_machines:  { label: 'เครื่องที่ตรวจรับรองขั้น AM แล้ว',          win: 'ทั้งหมด', min: 5, unit: 'เครื่อง' },
  am_step7:          { label: 'เครื่องที่ผ่าน AM ขั้น 7',                  win: 'ทั้งหมด', min: 1, unit: 'เครื่อง' },
  crit_assessed:     { label: 'เครื่องที่ประเมินเกรด A/B/C แล้ว',          win: 'ทั้งหมด', min: 20, unit: 'เครื่อง' },
  mo_whywhy_90d:     { label: 'ใบซ่อมที่ทำ Why-Why',                    win: '90 วัน', min: 5, unit: 'ใบ' },
  mo_90d:            { label: 'ใบซ่อม MO',                              win: '90 วัน', min: 50, unit: 'ใบ' },
  mo_failure_90d:    { label: 'ใบซ่อมที่ระบุอาการเสีย (failure mode)',    win: '90 วัน', min: 20, unit: 'ใบ' },
  pm_plans:          { label: 'แผน PM ที่ใช้งาน',                         win: 'ทะเบียน', min: 20, unit: 'แผน' },
  pm_condition:      { label: 'แผน PM ตามสภาพ/ตามการใช้งาน',             win: 'ทะเบียน', min: 3, unit: 'แผน' },
  sensor_machines:   { label: 'เครื่องที่ผูกสัญญาณจากเครื่อง (Node-RED)',  win: 'ทะเบียน', min: 5, unit: 'เครื่อง' },
  downtime_30d:      { label: 'บันทึกเวลาหยุดเครื่อง',                    win: '30 วัน', min: 100, unit: 'ครั้ง' },
  improvements:      { label: 'โครงการปรับปรุง (Kaizen)',                 win: 'ทั้งหมด', min: 5, unit: 'เรื่อง' },
  improvement_ms:    { label: 'ขั้นงานของโครงการปรับปรุง',                 win: 'ทั้งหมด', min: 10, unit: 'ขั้น' },
  savings:           { label: 'บันทึกยอดประหยัด (Cost reduction)',        win: 'ทั้งหมด', min: 10, unit: 'รายการ' },
  defect_30d:        { label: 'บันทึกของเสีย',                           win: '30 วัน', min: 20, unit: 'รายการ' },
  mo_quality_90d:    { label: 'ใบซ่อมที่เกี่ยวกับคุณภาพ',                  win: '90 วัน', min: 5, unit: 'ใบ' },
  spc_points:        { label: 'จุดตรวจที่มีค่าตัวเลข + สเปก (SPC อุปกรณ์)',  win: 'ทะเบียน', min: 5, unit: 'จุด' },
  lpa_30d:           { label: 'ผลตรวจ LPA',                             win: '30 วัน', min: 20, unit: 'ครั้ง' },
  npi_projects:      { label: 'โครงการพาร์ทใหม่ (NPI)',                   win: 'ทั้งหมด', min: 1, unit: 'โครงการ' },
  npi_tooling:       { label: 'แผนเครื่องมือ/แม่พิมพ์ใหม่ (Tooling plan)',   win: 'ทั้งหมด', min: 1, unit: 'แผน' },
  skill_defs:        { label: 'ทะเบียนทักษะ',                            win: 'ทะเบียน', min: 10, unit: 'ทักษะ' },
  emp_skills:        { label: 'ผลประเมินทักษะรายคน',                     win: 'ทั้งหมด', min: 100, unit: 'รายการ' },
  ojt_90d:           { label: 'การอบรม OJT',                            win: '90 วัน', min: 3, unit: 'ครั้ง' },
  skill_levelup_90d: { label: 'คำขอเลื่อนขั้นทักษะ',                      win: '90 วัน', min: 5, unit: 'คำขอ' },
  safety_events:     { label: 'บันทึกเหตุการณ์ความปลอดภัย (near miss → LTI)', win: 'ทั้งหมด', min: 5, unit: 'เหตุการณ์' },
  bbs_sheets:        { label: 'ใบสังเกตพฤติกรรม BBS',                    win: 'ทั้งหมด', min: 3, unit: 'ใบ' },
  safety_device_cp:  { label: 'จุดตรวจอุปกรณ์ความปลอดภัย (Safety device)', win: 'ทะเบียน', min: 5, unit: 'จุด' },
  ftag_unsafe:       { label: 'F-Tag "จุดที่ไม่ปลอดภัย"',                 win: 'ทั้งหมด', min: 1, unit: 'ใบ' },
  spare_parts:       { label: 'ทะเบียนอะไหล่ (Min/Max)',                 win: 'ทะเบียน', min: 20, unit: 'รายการ' },
  pr_90d:            { label: 'ใบขอซื้ออะไหล่ (PR)',                      win: '90 วัน', min: 5, unit: 'ใบ' },
};

/**
 * 8 เสา · `go` = หน้าที่ทำงานจริงของเสานั้น (ไม่สร้างหน้าซ้ำ) · `glyph` ต้องอยู่ใน ICON_MAP (Icon.jsx)
 * ขั้น: `{ n, label, hint, signal, missing }` — `signal: null` ⇒ `missing` บังคับ (เทสตรวจ)
 */
export const PILLARS = [
  { key: 'am', glyph: '👷', th: 'ดูแลด้วยตนเอง', en: 'Autonomous Maintenance', go: { to: '/pm?tab=check', label: 'ตรวจ AM/PM' },
    steps: [
      { n: 1, label: 'ทำความสะอาดเบื้องต้น + ติดแท็กความผิดปกติ', hint: 'ผู้ปฏิบัติงานทำความสะอาดแล้วหาจุดผิดปกติ ติด F-Tag', signal: 'ftag_90d' },
      { n: 2, label: 'แก้แหล่งที่มาของสิ่งสกปรก + จุดเข้าถึงยาก', hint: 'ปิด F-Tag ประเภทแหล่งสกปรก/เข้าถึงยาก', signal: 'ftag_fixed_src' },
      { n: 3, label: 'มาตรฐานชั่วคราว (ทำความสะอาด · หล่อลื่น · ตรวจ)', hint: 'จุดตรวจ AM รายกะที่ตั้งไว้ต่อเครื่อง', signal: 'am_targets' },
      { n: 4, label: 'ตรวจทั่วไป — ฝึกให้ผู้ปฏิบัติงานตรวจเครื่องเป็น', hint: 'ใบตรวจ AM ที่บันทึกจริง', signal: 'am_insp_30d' },
      { n: 5, label: 'ตรวจด้วยตนเอง — เจอผิดปกติแล้วส่งต่อถึงช่าง', hint: 'ผลตรวจไม่ผ่านแล้วเปิดใบซ่อม', signal: 'am_ng_mo_90d' },
      { n: 6, label: 'จัดมาตรฐานพื้นที่ (5ส · ควบคุมด้วยสายตา)', hint: 'ผลตรวจ 5ส', signal: 'fives_audit_90d' },
      { n: 7, label: 'บริหารด้วยตนเอง — ตรวจรับรองขั้นรายเครื่อง', hint: 'กรรมการ TPM ตรวจรับรองขั้น AM 1–7 ของแต่ละเครื่อง', signal: 'am_step_machines' },
    ] },
  { key: 'pm', glyph: '🔧', th: 'บำรุงตามแผน', en: 'Planned Maintenance', go: { to: '/pm?tab=plan', label: 'แผน PM' },
    steps: [
      { n: 1, label: 'ประเมินสภาพเครื่อง + จัดเกรดความสำคัญ A/B/C', hint: 'ให้คะแนนรายหัวข้อ ระบบคิดเกรด', signal: 'crit_assessed' },
      { n: 2, label: 'ฟื้นสภาพ + แก้จุดอ่อนจากการวิเคราะห์ Why-Why', hint: 'ใบซ่อมที่วิเคราะห์ต้นเหตุจริง', signal: 'mo_whywhy_90d' },
      { n: 3, label: 'ระบบข้อมูลงานซ่อม (ประวัติใบซ่อม)', hint: 'ใบซ่อม MO ที่บันทึกในระบบ', signal: 'mo_90d' },
      { n: 4, label: 'ระบบ PM ตามรอบ', hint: 'แผน PM ที่มีรอบ + วันครั้งถัดไป', signal: 'pm_plans' },
      { n: 5, label: 'ระบบ PM ตามสภาพ (Predictive)', hint: 'แผนตามการใช้งาน/สภาพ + สัญญาณจากเครื่อง', signal: 'sensor_machines' },
      { n: 6, label: 'ประเมินระบบ PM จากอาการเสีย (MTBF · MTTR)', hint: 'ใบซ่อมที่ระบุอาการเสียเป็นรหัส — ใช้วัดผลและสอน ML', signal: 'mo_failure_90d' },
    ] },
  { key: 'fi', glyph: '💡', th: 'ปรับปรุงเฉพาะเรื่อง', en: 'Focused Improvement', go: { to: '/improvements', label: 'Improvements' },
    steps: [
      { n: 1, label: 'รู้ความสูญเสีย (6 Big Losses)', hint: 'บันทึกเวลาหยุดเครื่องรายครั้ง', signal: 'downtime_30d' },
      { n: 2, label: 'เลือกหัวข้อ + ตั้งทีม', hint: 'โครงการปรับปรุงที่เปิดในระบบ', signal: 'improvements' },
      { n: 3, label: 'วิเคราะห์ต้นเหตุ (Why-Why)', hint: 'ใบซ่อมที่ทำ Why-Why', signal: 'mo_whywhy_90d' },
      { n: 4, label: 'ลงมือแก้ + ติดตามแผน', hint: 'ขั้นงานของโครงการ', signal: 'improvement_ms' },
      { n: 5, label: 'วัดผลเป็นเงิน', hint: 'ยอดประหยัดที่บันทึก', signal: 'savings' },
      { n: 6, label: 'ขยายผลไปเครื่องอื่น (Yokoten)', signal: null,
        missing: 'ยังไม่มีที่บันทึกว่าแนวทางแก้ถูกนำไปใช้กับเครื่องไหนต่อ' },
    ] },
  { key: 'qm', glyph: '🎯', th: 'บำรุงเพื่อคุณภาพ', en: 'Quality Maintenance', go: { to: '/mtn-analysis', label: 'วิเคราะห์ปัญหา' },
    steps: [
      { n: 1, label: 'รวบรวมของเสีย', hint: 'บันทึกของเสียรายกะ', signal: 'defect_30d' },
      { n: 2, label: 'ชี้ว่าของเสียมาจากเครื่อง/แม่พิมพ์ไหน', signal: null,
        missing: 'บันทึกของเสียยังไม่ผูกเครื่องหรือแม่พิมพ์ — ชี้ต้นเหตุฝั่งอุปกรณ์ไม่ได้' },
      { n: 3, label: 'ซ่อมที่ต้นเหตุคุณภาพ', hint: 'ใบซ่อมที่ระบุว่าเกี่ยวกับคุณภาพ', signal: 'mo_quality_90d' },
      { n: 4, label: 'กำหนดเงื่อนไขเครื่องที่ทำให้ได้ของดี', hint: 'จุดตรวจที่มีค่าตัวเลขและสเปก', signal: 'spc_points' },
      { n: 5, label: 'ตรวจเงื่อนไขตามรอบ (LPA)', hint: 'ผลตรวจ LPA', signal: 'lpa_30d' },
      { n: 6, label: 'ทบทวนเงื่อนไขเมื่อของเสียเกิดซ้ำ', signal: null,
        missing: 'ยังไม่มีลูปที่โยงของเสียซ้ำกลับไปแก้สเปกจุดตรวจ' },
    ] },
  { key: 'eem', glyph: '🏭', th: 'ดูแลเครื่องใหม่ตั้งแต่ต้น', en: 'Early Equipment Management', go: { to: '/npi', label: 'NPI' },
    steps: [
      { n: 1, label: 'วางแผนเครื่อง/แม่พิมพ์ใหม่', hint: 'โครงการพาร์ทใหม่', signal: 'npi_projects' },
      { n: 2, label: 'ออกแบบโดยใช้บทเรียนงานซ่อม (MP Information)', signal: null,
        missing: 'ยังไม่มีคลังบทเรียนจากงานซ่อมให้ทีมออกแบบเปิดดู' },
      { n: 3, label: 'สร้าง/ติดตั้ง/ทดลอง', hint: 'แผนเครื่องมือ/แม่พิมพ์ใหม่', signal: 'npi_tooling' },
      { n: 4, label: 'ควบคุมช่วงเริ่มผลิต (Initial flow control)', signal: null,
        missing: 'ยังไม่มีช่วงเฝ้าพิเศษหลังเครื่องใหม่เริ่มเดิน' },
      { n: 5, label: 'ส่งมอบเข้าระบบ PM', signal: null,
        missing: 'ยังไม่มีขั้นตรวจรับว่าเครื่องใหม่ตั้งแผน PM/AM ครบก่อนส่งมอบ' },
    ] },
  { key: 'et', glyph: '🏅', th: 'ฝึกอบรม / ทักษะ', en: 'Education & Training', go: { to: '/skills-report', label: 'Skill Matrix' },
    steps: [
      { n: 1, label: 'ทะเบียนทักษะที่ต้องมี', hint: 'รายการทักษะ', signal: 'skill_defs' },
      { n: 2, label: 'ประเมินทักษะรายคน', hint: 'ผลประเมินในตาราง Skills Matrix', signal: 'emp_skills' },
      { n: 3, label: 'แผนฝึก + อบรมหน้างาน (OJT)', hint: 'การอบรม OJT', signal: 'ojt_90d' },
      { n: 4, label: 'เลื่อนขั้นทักษะผ่านผู้อนุมัติ', hint: 'คำขอเลื่อนขั้น', signal: 'skill_levelup_90d' },
      { n: 5, label: 'บทเรียนหน้าเดียว (OPL)', signal: null,
        missing: 'ยังไม่มีคลัง OPL — ผล Why-Why ยังส่งต่อเป็นบทเรียนไม่ได้' },
      { n: 6, label: 'ทักษะช่างซ่อมแยกจากทักษะผลิต', signal: null,
        missing: 'ยังไม่แยกทักษะซ่อมรายชนิดเครื่อง — ระบบรู้ไม่ได้ว่าช่างคนไหนซ่อมเครื่องไหนเป็น' },
    ] },
  { key: 'she', glyph: '🦺', th: 'ความปลอดภัย', en: 'Safety, Health & Environment', go: { to: '/daily-checker?tab=bbs', label: 'BBS' },
    steps: [
      { n: 1, label: 'บันทึกเหตุการณ์ (near miss → หยุดงาน)', hint: 'ทะเบียนเหตุการณ์ความปลอดภัย — ใช้นับวันปลอดอุบัติเหตุ', signal: 'safety_events' },
      { n: 2, label: 'สังเกตพฤติกรรม (BBS)', hint: 'ใบ BBS', signal: 'bbs_sheets' },
      { n: 3, label: 'ตรวจอุปกรณ์ความปลอดภัยของเครื่อง', hint: 'จุดตรวจที่ติ๊กเป็น Safety device', signal: 'safety_device_cp' },
      { n: 4, label: 'จุดไม่ปลอดภัยจากการตรวจเครื่อง', hint: 'F-Tag ประเภท "จุดที่ไม่ปลอดภัย"', signal: 'ftag_unsafe' },
      { n: 5, label: 'ประเมินความเสี่ยงงานซ่อม (LOTO · งานที่สูง)', signal: null,
        missing: 'ยังไม่มีใบประเมินความเสี่ยง/ใบอนุญาตทำงานก่อนลงมือซ่อม' },
    ] },
  { key: 'office', glyph: '🏢', th: 'TPM สำนักงาน', en: 'Office TPM', go: { to: '/equipment?tab=spare', label: 'คลังอะไหล่' },
    steps: [
      { n: 1, label: 'คลังอะไหล่ตั้ง Min/Max', hint: 'ทะเบียนอะไหล่', signal: 'spare_parts' },
      { n: 2, label: 'จัดซื้ออะไหล่ทันใช้ (ลูป PR)', hint: 'ใบขอซื้ออะไหล่', signal: 'pr_90d' },
      { n: 3, label: 'วัดเวลางานสนับสนุน (lead time เอกสาร/จัดซื้อ)', signal: null,
        missing: 'ยังไม่มีตัววัด lead time ของงานสำนักงานที่กระทบเครื่องหยุด' },
      { n: 4, label: 'ลดความสูญเสียในงานสำนักงาน', signal: null,
        missing: 'ยังไม่ได้ตกลงว่าจะวัดความสูญเสียงานสำนักงานด้วยอะไร' },
    ] },
];

export const pillarByKey = (k) => PILLARS.find(p => p.key === k) || null;

/**
 * สถานะของ 1 ขั้น
 * @param step ขั้นจาก PILLARS
 * @param signals `{ [key]: { n:number|null, error?:string } }` จาก loadTpmSignals() · ยังไม่โหลด = undefined
 * @returns {{ state, val:number|null, min:number|null, sig:object|null }}  (`val` ไม่ใช่ `n` — `n` = เลขขั้น)
 */
export function stepState(step, signals) {
  if (!step?.signal) return { state: 'missing', val: null, min: null, sig: null };
  const sig = SIGNALS[step.signal] || null;
  const s = signals?.[step.signal];
  if (!s || s.error || s.n == null || !Number.isFinite(Number(s.n))) return { state: 'unknown', val: null, min: sig?.min ?? null, sig };
  const val = Number(s.n);
  const min = sig?.min ?? 1;
  return { state: val <= 0 ? 'empty' : val >= min ? 'ok' : 'thin', val, min, sig };
}

/**
 * สรุปความพร้อมของเสา — นับรายสถานะ + โทนรวม
 * 🔴 โทนรวม: มีขั้นอ่านไม่ได้ = เทา (ตัดสินไม่ได้) · ครบทุกขั้น = เขียว · มีขั้นที่ไม่มีที่เก็บเลย = แดง · ที่เหลือ = เหลือง
 */
export function pillarSummary(pillar, signals) {
  const steps = (pillar?.steps || []).map(st => ({ ...st, ...stepState(st, signals) }));
  const count = Object.fromEntries(STEP_STATE_ORDER.map(k => [k, steps.filter(s => s.state === k).length]));
  const total = steps.length;
  const tone = !total ? 'none'
    : count.unknown > 0 ? 'none'
      : count.ok === total ? 'good'
        : count.missing > 0 ? 'bad' : 'warn';
  return { steps, count, total, ready: count.ok, tone };
}

/* ══ ขั้น AM รายเครื่อง (tpm_am_steps) ══════════════════════════════════ */
export const AM_STEP_MAX = 7;

/**
 * ขั้น AM ปัจจุบันของเครื่อง = ขั้นสูงสุดที่ "ผ่านต่อเนื่องจากขั้น 1" (ข้ามขั้นไม่นับ)
 * · แถวที่ยกเลิก (`cancelled_at`) ไม่นับ · ตรวจไม่ผ่าน = ประวัติ ไม่ลดขั้นที่ผ่านแล้ว
 * @param rows แถว tpm_am_steps ของเครื่องเดียว
 * @returns {{ step:number, passed:Set<number>, last:object|null, gap:number|null }}
 *   `gap` = ขั้นที่ผ่านแล้วแต่ขั้นก่อนหน้ายังไม่ผ่าน (บันทึกข้ามขั้น) — จอต้องบอก ห้ามนับให้
 */
export function amStepOf(rows = []) {
  const live = (rows || []).filter(r => r && !r.cancelled_at);
  const passed = new Set(live.filter(r => r.result === 'pass').map(r => Number(r.step)).filter(n => n >= 1 && n <= AM_STEP_MAX));
  let step = 0;
  while (passed.has(step + 1)) step += 1;
  const above = [...passed].filter(n => n > step + 1).sort((a, b) => a - b);
  const last = live.slice().sort((a, b) => String(b.audited_on || '').localeCompare(String(a.audited_on || ''))
    || String(b.created_at || '').localeCompare(String(a.created_at || '')))[0] || null;
  return { step, passed, last, gap: above.length ? above[0] : null };
}

/**
 * ด่านก่อนบันทึก "ผ่านขั้น N" — ต้องผ่านขั้น N-1 มาก่อน (บันทึก "ไม่ผ่าน" ได้ทุกขั้น)
 * @returns {{ ok:boolean, reason:string|null }}
 */
export function amStepGate(rows, step, result) {
  const n = Number(step);
  if (!(n >= 1 && n <= AM_STEP_MAX)) return { ok: false, reason: 'เลือกขั้น 1–7' };
  if (result !== 'pass') return { ok: true, reason: null };
  const cur = amStepOf(rows).step;
  if (n > cur + 1) return { ok: false, reason: `เครื่องนี้ผ่านถึงขั้น ${cur} — ต้องผ่านขั้น ${cur + 1} ก่อน` };
  return { ok: true, reason: null };
}

/** สรุปทั้งโรงงาน: จำนวนเครื่องที่อยู่แต่ละขั้น + ค่าเฉลี่ย (เฉพาะเครื่องที่เคยตรวจ) */
export function amStepDistribution(rowsByMachine = {}) {
  const dist = Array.from({ length: AM_STEP_MAX + 1 }, () => 0);
  let sum = 0, n = 0;
  for (const rows of Object.values(rowsByMachine)) {
    const { step } = amStepOf(rows);
    dist[step] += 1; sum += step; n += 1;
  }
  return { dist, machines: n, avg: n ? sum / n : null };
}

/* ══ ตัวเลขหัวการ์ดของแต่ละเสา ══════════════════════════════════════════
   🔴 ไม่มีเป้าในระบบ ⇒ ตัวเลขหัวการ์ด "ไม่มีสีตามเป้า" (ห้ามเรียกตามเป้า/หลุดเป้า) — สีของการ์ดมาจากความพร้อมของขั้นเท่านั้น
   ค่า `null` = ไม่รู้ ⇒ จอโชว์ "—" + `note` บอกเหตุผล (ห้ามโชว์ 0)
   @param key  คีย์เสา · @param d ผลจาก loadTpmSignals() · @returns {{ label, value:number|null, unit, note }} */
export function pillarHead(key, d = {}) {
  const sig = (k) => d.signals?.[k]?.n ?? null;
  const h = d.head || {};
  const amDist = d.amRowsByMachine ? amStepDistribution(d.amRowsByMachine) : null;
  const fmt1 = (v) => (v == null ? null : Math.round(v * 10) / 10);
  switch (key) {
    case 'am': return {
      label: 'AM ตรวจแล้ว กะนี้', unit: '%', value: h.am?.pct == null ? null : Math.round(h.am.pct),
      note: h.am == null ? 'อ่านบอร์ด AM กะนี้ไม่ได้'
        : !h.am.total ? 'ยังไม่มีไลน์ที่เปิดกะและต้องตรวจ'
          : `${h.am.checked}/${h.am.total} เครื่อง · ${h.am.lines} ไลน์ที่เปิดกะ${h.am.ng ? ` · ไม่ผ่าน ${h.am.ng}` : ''}`,
      extra: amDist == null ? (d.amTableMissing ? 'ขั้น AM: ยังไม่ได้ลงตาราง' : null)
        : amDist.machines ? `ขั้น AM เฉลี่ย ${fmt1(amDist.avg)} / ${AM_STEP_MAX} (${amDist.machines} เครื่อง)` : 'ขั้น AM: ยังไม่มีเครื่องที่ตรวจรับรอง',
    };
    case 'pm': return {
      label: 'แผน PM เลยกำหนด', unit: 'แผน', value: h.pm?.overdue ?? null,
      note: h.pm == null ? 'อ่านแผน PM ไม่ได้' : `จาก ${h.pm.total} แผน · ไม่เคยตรวจ ${h.pm.never} · ไม่รู้รอบ ${h.pm.no_cycle}`,
      extra: sig('crit_assessed') == null ? null : `ประเมินเกรดเครื่องแล้ว ${sig('crit_assessed')} เครื่อง`,
    };
    case 'fi': return {
      label: 'โครงการปรับปรุง', unit: 'เรื่อง', value: sig('improvements'),
      note: sig('downtime_30d') == null ? 'อ่านบันทึกเวลาหยุดไม่ได้' : `เวลาหยุดเครื่อง 30 วัน ${sig('downtime_30d').toLocaleString()} ครั้ง`,
      extra: sig('mo_whywhy_90d') == null ? null : `ใบซ่อมที่ทำ Why-Why 90 วัน ${sig('mo_whywhy_90d')} ใบ`,
    };
    case 'qm': return {
      label: 'ใบซ่อมเกี่ยวกับคุณภาพ 90 วัน', unit: 'ใบ', value: sig('mo_quality_90d'),
      note: sig('mo_90d') == null ? '' : `จากใบซ่อมทั้งหมด ${sig('mo_90d').toLocaleString()} ใบ`,
      extra: sig('spc_points') == null ? null : `จุดตรวจที่เปิด SPC ${sig('spc_points')} จุด`,
    };
    case 'eem': return {
      label: 'โครงการพาร์ทใหม่', unit: 'โครงการ', value: sig('npi_projects'),
      note: sig('npi_tooling') == null ? '' : `แผนเครื่องมือ/แม่พิมพ์ใหม่ ${sig('npi_tooling')} แผน`,
      extra: 'ยังไม่มีขั้นส่งมอบเครื่องใหม่เข้าระบบ PM',
    };
    case 'et': return {
      label: 'อบรม OJT 90 วัน', unit: 'ครั้ง', value: sig('ojt_90d'),
      note: sig('emp_skills') == null ? '' : `ผลประเมินทักษะ ${sig('emp_skills').toLocaleString()} รายการ`,
      extra: 'ยังไม่มีคลัง OPL',
    };
    case 'she': return {
      label: 'วันปลอดอุบัติเหตุถึงขั้นหยุดงาน', unit: 'วัน', value: h.lti && !h.lti.unknown ? h.lti.days : null,
      note: h.lti == null ? 'อ่านทะเบียนเหตุการณ์ไม่ได้'
        : h.lti.unknown ? `ยังไม่มีบันทึกเหตุการณ์ (${sig('safety_events') ?? 0} รายการ) — นับวันไม่ได้` : `นับจาก ${h.lti.since}`,
      extra: sig('bbs_sheets') == null ? null : `ใบ BBS ${sig('bbs_sheets')} ใบ`,
    };
    case 'office': return {
      label: 'ใบขอซื้ออะไหล่ค้าง', unit: 'ใบ', value: h.prOpen ?? null,
      note: sig('spare_parts') == null ? '' : `ทะเบียนอะไหล่ ${sig('spare_parts')} รายการ`,
      extra: null,
    };
    default: return { label: '', unit: '', value: null, note: '', extra: null };
  }
}
