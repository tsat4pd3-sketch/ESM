/* ══ 💡 Kaizen (act05) — ตรรกะล้วน (ไม่แตะ DB · มีเทส) · 06/12 · loop smf01 ══
   ที่มา = ฟอร์ม FM-QSM-039 Rev.01 ด้านหลัง (Kaizen-2026.xlsx) — ตารางเกรด/รางวัลที่นี่ "ที่เดียว" (DB เก็บผล ไม่คิดซ้ำ)
   · ก1 Economical: ชม.ทำงานที่ลดลงต่อปีปฏิทิน → A-I · ก2 Economical: จำนวนบาท → Q-Z · ข NON-Economical: คะแนน 6 หัวข้อ × 0-5 → J-P
   · ต่ำกว่าขั้นล่างสุดของตาราง = ไม่มีเกรด (null) ⇒ อนุมัติแบบนั้นไม่ได้ ต้องเปลี่ยนวิธีคิด/ไม่เข้าหลักเกณฑ์ (ห้ามเดาเกรด)
   · user 06/12: "พนักงานประจำจะต้องร่วมกิจกรรม 1 เรื่องต่อคน" ⇒ % ร่วม = คนประจำที่มี Kaizen "อนุมัติแล้ว" ในปี ÷ คนประจำ
     พนักงานประจำ = รหัส 7 หลัก (Com Code + running · `utils/companyCode.js`) · ผู้รับเหมา (ST/PT/TE/AS…) ไม่นับ
     ทีม/QCC = ทุกคนในทีมนับว่าร่วม · ไม่มีคนประจำในหน่วย = pct null (ห้ามโชว์ 0%) */

/** อัตรา Man-Hour ของ TSAT P.4 (บาท/คน/ชม.) ตามฟอร์ม — ใช้แสดงมูลค่าเทียบของ ก1 เท่านั้น ไม่เข้าสูตรเกรด */
export const MAN_HOUR_RATE = 76.23;

export const GRADE_HOURS = [
  { grade: 'A', min: 8001, reward: 500 }, { grade: 'B', min: 5001, reward: 300 }, { grade: 'C', min: 3001, reward: 200 },
  { grade: 'D', min: 1001, reward: 100 }, { grade: 'E', min: 501, reward: 80 }, { grade: 'F', min: 201, reward: 50 },
  { grade: 'G', min: 81, reward: 40 }, { grade: 'H', min: 31, reward: 30 }, { grade: 'I', min: 10, reward: 20 },
];
export const GRADE_BAHT = [
  { grade: 'Q', min: 3000001, reward: 1500 }, { grade: 'R', min: 1000001, reward: 1000 }, { grade: 'S', min: 500001, reward: 500 },
  { grade: 'T', min: 300001, reward: 300 }, { grade: 'U', min: 100001, reward: 200 }, { grade: 'V', min: 50001, reward: 100 },
  { grade: 'W', min: 10001, reward: 80 }, { grade: 'X', min: 3001, reward: 50 }, { grade: 'Y', min: 301, reward: 20 },
  { grade: 'Z', min: 100, reward: 10 },
];
export const GRADE_SCORE = [
  { grade: 'J', min: 25, reward: 100 }, { grade: 'K', min: 22, reward: 50 }, { grade: 'L', min: 19, reward: 30 },
  { grade: 'M', min: 16, reward: 20 }, { grade: 'N', min: 11, reward: 15 }, { grade: 'P', min: 4, reward: 10 },
];
export const GRADE_TABLE = { hours: GRADE_HOURS, baht: GRADE_BAHT, score: GRADE_SCORE };

export const EVAL_METHODS = [
  { value: 'hours', label: 'ก1 ลดชั่วโมงทำงาน (คิดต่อปีปฏิทิน)', unit: 'ชม./ปี' },
  { value: 'baht',  label: 'ก2 คิดเป็นเงินได้ (บาท)', unit: 'บาท' },
  { value: 'score', label: 'ข คิดเป็นเงินไม่ได้ (ให้คะแนน 6 หัวข้อ)', unit: 'คะแนน' },
];

/** หัวข้อให้คะแนน (ข) — คำอธิบายระดับ 5 → 0 ตามฟอร์ม */
export const SCORE_CRITERIA = [
  { key: 'idea', label: 'ความคิดริเริ่ม / ความใหม่', levels: ['ลอกเลียนแบบโดยไม่มีการปรับแต่ง', 'ลอกเลียนแบบแต่ปรับแต่งบางส่วน', 'พัฒนาจากแนวเดิมน้อยมาก', 'พัฒนาจากแนวเดิมปานกลาง', 'พัฒนาจากแนวเดิมมาก', 'แปลกใหม่ สอดคล้องกับปัญหา'] },
  { key: 'effort', label: 'ความพยายาม / วิจัย / ค้นคว้า / ทดลอง', levels: ['ไม่มี', 'เล็กน้อย', 'ปานกลาง', 'ค่อนข้างมาก', 'มาก', 'มากที่สุด'] },
  { key: 'apply', label: 'ความสมบูรณ์ & การประยุกต์ใช้', levels: ['ขั้นตอนซับซ้อนมาก มีเงื่อนไขและข้อจำกัดมาก', 'ใช้งานได้ แต่ต้องปรับแต่งมากก่อนใช้', 'ใช้งานได้ แต่ต้องปรับแต่งพอสมควรก่อนใช้', 'ใช้งานได้ แต่ต้องปรับแต่งเล็กน้อยก่อนใช้', 'ใช้ง่าย ใช้งานได้ แต่ขั้นตอนค่อนข้างซับซ้อน', 'ใช้ง่าย สะดวก ขั้นตอนไม่ซับซ้อน ใช้งานได้ดี'] },
  { key: 'quality', label: 'คุณภาพ', levels: ['ไม่เกี่ยวข้องกับคุณภาพ', 'คุณภาพเหมือนเดิม', 'คุณภาพดีขึ้นเล็กน้อย', 'คุณภาพดีขึ้นพอสมควร', 'คุณภาพดีขึ้นมาก', 'คุณภาพดีเยี่ยม'] },
  { key: 'safety', label: 'ความปลอดภัย', levels: ['ไม่เกี่ยวข้องกับความปลอดภัย', 'ปลอดภัยเท่าเดิม', 'ปลอดภัยเพิ่มขึ้นเล็กน้อย', 'ปลอดภัยเพิ่มขึ้นพอควร', 'ปลอดภัยเพิ่มขึ้นมาก', 'ปลอดภัยเพิ่มขึ้นดีเยี่ยม'] },
  { key: 'efficiency', label: 'ประสิทธิภาพ', levels: ['ลดลง', 'เหมือนเดิม', 'ดีกว่าเดิมเล็กน้อย', 'ดีกว่าเดิมพอสมควร', 'ดีกว่าเดิมมาก', 'ดีเยี่ยม'] },
];

export const CATEGORIES = [
  { value: 'Q', label: 'Q : การปรับปรุงด้านคุณภาพ' },
  { value: 'C', label: 'C : การลดต้นทุนการผลิต / ค่าใช้จ่าย' },
  { value: 'D', label: 'D : การปรับปรุงด้านการส่งมอบ' },
  { value: 'S', label: 'S : ความปลอดภัย' },
  { value: 'M', label: 'M : ส่งเสริมด้านขวัญกำลังใจ' },
  { value: 'E', label: 'E : ปรับปรุงสภาพแวดล้อม' },
  { value: 'O', label: 'อื่นๆ' },
];
export const KINDS = [
  { value: 'individual', label: 'บุคคล' },
  { value: 'team',       label: 'ทีม' },
  { value: 'qcc',        label: 'เป็นกิจกรรมที่มาจาก QCC' },
];
/** "Kaizen ที่ไม่เข้าข่าย" 5 ข้อ ตามฟอร์ม (เลขข้อ = ค่าที่เก็บใน ineligible_reasons) */
export const INELIGIBLE = [
  { value: 1, label: 'เปลี่ยน / ขัด นโยบาย หรือกฎระเบียบข้อบังคับบริษัท' },
  { value: 2, label: 'ซื้อเครื่องจักร อุปกรณ์ ก่อสร้าง อาคารใหม่' },
  { value: 3, label: 'ละเลย หรือบกพร่อง ในหน้าที่ของผู้เสนอ Kaizen' },
  { value: 4, label: 'เป็นเรื่องที่หน่วยงาน กำลังดำเนินการอยู่' },
  { value: 5, label: 'เสนอ Kaizen ในเรื่องที่ซ้ำกับบุคคลอื่น' },
];
export const STATUS = {
  submitted: { label: 'รอหัวหน้างานตรวจ', color: 'var(--amber)' },
  checked:   { label: 'รอ ผจก.ประเมิน', color: 'var(--purple)' },
  returned:  { label: 'ส่งกลับแก้ไข', color: 'var(--blue)' },
  approved:  { label: 'อนุมัติแล้ว', color: 'var(--green)' },
  rejected:  { label: 'ไม่เข้าหลักเกณฑ์', color: 'var(--red)' },
};

/** พนักงานประจำ = รหัส 7 หลัก (ผู้รับเหมา/นักศึกษาฝึกงานใช้รหัสตัวอักษรนำ) */
export const isPermanentCode = (code) => /^\d{7}$/.test(String(code ?? '').trim());

const num = (v) => (v === '' || v == null ? null : Number(v));

/** รวมคะแนน ข — ต้องครบ 6 หัวข้อ ค่า 0-5 ไม่งั้น null */
export function scoreTotal(scores) {
  if (!scores) return null;
  let t = 0;
  for (const c of SCORE_CRITERIA) {
    const v = num(scores[c.key]);
    if (v == null || !Number.isInteger(v) || v < 0 || v > 5) return null;
    t += v;
  }
  return t;
}

/** เกรด + รางวัล จากวิธีคิด · ค่าไม่ครบ/ต่ำกว่าขั้นล่างสุด = null
 * @param {'hours'|'baht'|'score'} method
 * @param {{ hours_saved?: any, baht_saved?: any, scores?: any }} r
 * @returns {{ grade: string, reward: number, value: number } | null} */
export function gradeOf(method, r) {
  const table = GRADE_TABLE[method];
  if (!table) return null;
  const value = method === 'hours' ? num(r?.hours_saved) : method === 'baht' ? num(r?.baht_saved) : scoreTotal(r?.scores);
  if (value == null || !Number.isFinite(value)) return null;
  const hit = table.find(g => value >= g.min);
  return hit ? { grade: hit.grade, reward: hit.reward, value } : null;
}

/** ช่วงค่าของเกรด (สำหรับตารางเกณฑ์) — "8001 ขึ้นไป" / "5001 - 8000" */
export function gradeRanges(method) {
  const t = GRADE_TABLE[method] || [];
  return t.map((g, i) => ({ ...g, max: i === 0 ? null : t[i - 1].min - 1 }));
}

/** รหัสคนที่ "ร่วม" ใบนี้ (ผู้เสนอ + สมาชิกทีม/QCC) — เฉพาะคนประจำ */
export function participantsOf(k) {
  const codes = [k?.employee_code, ...((k?.kind && k.kind !== 'individual') ? (k.members || []).map(m => m?.code) : [])];
  return [...new Set(codes.map(c => String(c ?? '').trim()).filter(isPermanentCode))];
}

/** สรุปการร่วมกิจกรรมรายหน่วย (ส่วนงาน › แผนก ตามทะเบียนพนักงานปัจจุบัน)
 * @param {{ kaizens: any[], employees: {employee_id_code:string, section?:string, department?:string}[] }} p
 * @returns {{ units: {section:string, department:string, headcount:number, done:number, pending:number, pct:number|null}[],
 *             total: {headcount:number, done:number, pending:number, pct:number|null}, doneCodes: Set<string>, pendingCodes: Set<string> }} */
export function participation({ kaizens, employees }) {
  const doneCodes = new Set(), pendingCodes = new Set();
  for (const k of kaizens || []) {
    const ps = participantsOf(k);
    if (k.status === 'approved') ps.forEach(c => doneCodes.add(c));
    else if (k.status === 'submitted' || k.status === 'checked' || k.status === 'returned') ps.forEach(c => pendingCodes.add(c));
  }
  const map = new Map();
  let H = 0, D = 0, P = 0;
  for (const e of employees || []) {
    const code = String(e.employee_id_code ?? '').trim();
    if (!isPermanentCode(code)) continue;
    const section = e.section || '', department = e.department || '';
    const k = `${section}|${department}`;
    const u = map.get(k) || { section, department, headcount: 0, done: 0, pending: 0 };
    u.headcount++; H++;
    if (doneCodes.has(code)) { u.done++; D++; }
    else if (pendingCodes.has(code)) { u.pending++; P++; }
    map.set(k, u);
  }
  const units = [...map.values()].map(u => ({ ...u, pct: u.headcount ? (u.done / u.headcount) * 100 : null }));
  return { units, total: { headcount: H, done: D, pending: P, pct: H ? (D / H) * 100 : null }, doneCodes, pendingCodes };
}

/** ป้ายหน่วยงาน "ส่วนงาน › แผนก" */
export const unitLabel = (u) => (u ? (u.department ? `${u.section || '-'} › ${u.department}` : (u.section || '-')) : '');

/** ตรวจฟอร์มด้านหน้า (ผู้เสนอ) — คืนข้อความเหตุผล หรือ null */
export function checkKaizen(f) {
  if (!isPermanentCode(f.employee_code)) return 'เลือกพนักงานประจำจากทะเบียน (รหัส 7 หลัก)';
  if (!f.section) return 'ไม่พบส่วนงานของพนักงานคนนี้ในทะเบียน — แก้ที่ทะเบียนพนักงานก่อน';
  if (!String(f.title || '').trim()) return 'กรอกเรื่อง';
  if (!f.kaizen_date) return 'ใส่วันที่';
  if (f.kind !== 'individual' && !(f.members || []).length) return 'Kaizen แบบทีม/QCC ต้องมีสมาชิกอย่างน้อย 1 คน';
  if (!String(f.before_text || '').trim()) return 'กรอกสภาพปัจจุบัน หรือ ปัญหา ก่อนปรับปรุง';
  if (!String(f.after_text || '').trim()) return 'กรอกวิธีการปรับปรุง';
  if (!(f.categories || []).length) return 'เลือกประเภทของ Kaizen อย่างน้อย 1 ข้อ';
  if ((f.categories || []).includes('O') && !String(f.category_other || '').trim()) return 'ระบุประเภท "อื่นๆ"';
  for (const k of ['cost_baht', 'return_baht', 'payback_months']) {
    const v = num(f[k]);
    if (v != null && (!Number.isFinite(v) || v < 0)) return 'ตัวเลขเงินลงทุน / ผลตอบแทน / คืนทุน ต้องเป็นค่าบวก';
  }
  return null;
}

/** ตรวจผลตรวจของหัวหน้างาน — decision: checked | rejected | returned */
export function checkCheck(rv) {
  if (rv.decision === 'checked') return null;
  if (rv.decision === 'returned' || rv.decision === 'rejected') return checkReview(rv);
  return 'เลือกผลพิจารณา';
}

/** ตรวจผลประเมิน (ผจก.) — decision: approved | rejected | returned */
export function checkReview(rv) {
  if (rv.decision === 'returned') return String(rv.review_note || '').trim() ? null : 'ส่งกลับแก้ไข ต้องเขียนว่าให้แก้อะไร';
  if (rv.decision === 'rejected') {
    return (rv.ineligible_reasons || []).length || String(rv.review_note || '').trim() ? null : 'ไม่เข้าหลักเกณฑ์ ต้องเลือกเหตุ หรือเขียนเหตุผล';
  }
  if (rv.decision !== 'approved') return 'เลือกผลพิจารณา';
  if (!rv.eval_method) return 'เลือกวิธีคิดเกรด';
  if (!gradeOf(rv.eval_method, rv)) {
    return rv.eval_method === 'score' ? 'ให้คะแนนครบ 6 หัวข้อ (รวมต้องได้ 4 ขึ้นไป)'
      : rv.eval_method === 'hours' ? 'ชั่วโมงที่ลดได้ต้อง 10 ชม./ปี ขึ้นไป (น้อยกว่านี้ใช้วิธี ข ให้คะแนน)'
      : 'จำนวนเงินต้อง 100 บาทขึ้นไป (น้อยกว่านี้ใช้วิธี ข ให้คะแนน)';
  }
  return null;
}
