/* ══ 👥 QCC (act06) — โครงฟอร์ม + สูตร ที่เดียว (06/12 · loop smf01 · ไฟล์ข้อมูลล้วน ไม่มี React · มีเทส) ══
   ที่มา: QCC.xlsx 10 ชีต FM-QMR-022 … 031 (สเปกเดิม user 28/10) · DB เก็บ forms เป็น jsonb ตามคีย์เลขฟอร์ม
   · `normalizeForms()` = ตัวกรองช่องที่รู้จัก (เรียกทุกครั้งก่อนบันทึก — ช่องแปลก/ยาวเกินไม่หลุดเข้าฐาน)
   · 023 คะแนน = ความถี่ × ความรุนแรง × ความเป็นไปได้ (ข้อละ 1–3) · 025 พาเรโต = คำนวณจาก 024 (ไม่เก็บ)
   · 030 ค่าใช้จ่ายรวม = Σ(ค่าแรง + อื่นๆ) · คืนทุน (เดือน) = ค่าใช้จ่ายรวม ÷ ผลตอบแทนต่อเดือน (ไม่มีผลตอบแทน = null ห้าม 0)
   · ความคืบหน้า = ขั้น PDCA (11 ขั้น FM-QMR-022) ที่มีสัปดาห์ "ทำจริง" ÷ 11 */

export const FORMS = [
  { code: '022', label: 'แผนดำเนินกิจกรรม QCC' },
  { code: '023', label: 'พิจารณาหัวข้อปัญหามาทำกิจกรรม' },
  { code: '024', label: 'สำรวจสภาพปัญหาปัจจุบัน' },
  { code: '025', label: 'จัดลำดับความสำคัญของปัญหา (พาเรโต้)' },
  { code: '026', label: 'วิเคราะห์ปัญหา (ผังก้างปลา)' },
  { code: '027', label: 'การแก้ไขปัญหา' },
  { code: '028', label: 'สรุปผลการแก้ไขปัญหา (ก่อน - หลัง)' },
  { code: '029', label: 'กำหนดมาตรฐานการทำงาน' },
  { code: '030', label: 'สรุปผลที่ได้ของกิจกรรมกลุ่ม QCC' },
  { code: '031', label: 'สรุปผลจากการทำกิจกรรม QCC' },
];
export const STEPS = [
  ['Plan', '1. กำหนดหัวข้อเรื่อง'], ['Plan', '2. สำรวจสภาพปัจจุบัน'], ['Plan', '3. วางแผนการดำเนินงาน'], ['Plan', '4. จัดตั้งเป้าหมาย'],
  ['Do', '5. วิเคราะห์สาเหตุ และกำหนดวิธีการ'], ['Do', '6. ดำเนินการแก้ไข'], ['Check', '7. ตรวจสอบผลการแก้ไข'],
  ['Act', '8. ติดตามการแก้ไข'], ['Act', '9. สรุปผลดำเนินการแก้ไข'], ['Act', '10. สรุปจัดตั้งมาตรฐาน'], ['Act', '11. จัดทำรายงาน'],
];
export const CRITERIA = ['เป็นงานที่สมาชิกกลุ่มรับผิดชอบอยู่', 'เกี่ยวกับการสูญเสียเวลา', 'เป็นปัญหาด้านคุณภาพ', 'ผลผลิตต่ำ',
  'ต้องอาศัยความร่วมมือจากบุคคลภายนอก', 'สมาชิกกลุ่มแก้ไขปัญหาได้เอง', 'อื่นๆ'];
export const FISH = [['man', 'คน (Man)'], ['machine', 'เครื่องจักร (Machine)'], ['method', 'วิธีการ (Method)'],
  ['material', 'วัตถุดิบ (Material)'], ['environment', 'สภาพแวดล้อม (Environment)']];
export const PHOTO_SLOTS = ['survey', 'fishbone', 'before', 'after'];
export const STATUS = {
  draft:     { label: 'ร่าง', color: 'var(--muted)' },
  submitted: { label: 'รอคณะกรรมการพิจารณา', color: 'var(--amber)' },
  approved:  { label: 'อนุมัติแล้ว', color: 'var(--green)' },
  rejected:  { label: 'ไม่ผ่าน (แก้แล้วส่งใหม่)', color: 'var(--red)' },
};

const text = (v, max = 2000) => String(v ?? '').trim().slice(0, max);
const raw = (v, max = 2000) => String(v ?? '').slice(0, max);              // ระหว่างพิมพ์ไม่ตัดช่องว่าง
const num = (v) => { const n = Number(v); return v !== '' && v != null && Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : 0; };
const pick13 = (v) => (Number(v) >= 1 && Number(v) <= 3 ? Math.floor(Number(v)) : 0);
const list = (v, max, each) => (Array.isArray(v) ? v.slice(0, max).map(each) : []);
const weeks = (v, max) => [...new Set(list(v, max, Number).filter(i => Number.isInteger(i) && i >= 0 && i < max))].sort((a, b) => a - b);

/* 024 กรอกรายวัน 1–30 (06/12 · ตามชีตเดิม FM-QMR-024 "สำรวจปัญหาเดือน … 1…30 · ผลรวม") — ติ๊ก `daily` แล้ว ผลรวม = บวกรายวัน (ห้ามกรอกทับ)
   ไม่ติ๊ก = กรอกผลรวมเองแบบเดิม · ช่องว่าง = ไม่ได้บันทึก (ไม่ใช่ 0) */
export const SURVEY_DAYS = 30;
const dayCell = (v) => (v === '' || v == null ? null : num(v));
/** ผลรวมรายวัน · ไม่มีช่องที่กรอกเลย = null */
export function daySum(days) {
  const vals = (Array.isArray(days) ? days : []).slice(0, SURVEY_DAYS).map(dayCell).filter(v => v != null);
  return vals.length ? Math.round(vals.reduce((a, b) => a + b, 0) * 100) / 100 : null;
}
/** ค่าของรายการ 024 ที่เข้าพาเรโต — โหมดรายวัน = ผลรวมรายวัน · ไม่งั้น = ผลรวมที่กรอก */
export const surveyValue = (item, daily) => (daily ? (daySum(item?.days) ?? 0) : num(item?.value));

/** จำนวนเดือนจาก 'YYYY-MM-01' ถึง 'YYYY-MM-01' (รวมทั้ง 2 ปลาย) · ไม่ครบ = 12 */
export function monthsBetween(start, end) {
  const a = /^(\d{4})-(\d{2})/.exec(String(start || '')); const b = /^(\d{4})-(\d{2})/.exec(String(end || ''));
  if (!a || !b) return 12;
  return (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2])) + 1;
}

/** ช่องที่รู้จักเท่านั้น · `final=true` = ตัดช่องว่าง + ทิ้งแถวเปล่า (ตอนบันทึก) */
export function normalizeForms(f0, monthsCount = 12, final = true) {
  const f = f0 && typeof f0 === 'object' ? f0 : {};
  const t = final ? text : raw;
  const slots = Math.max(1, Math.min(12, monthsCount)) * 4;
  const keep = (rows, test) => (final ? rows.filter(test) : rows);
  return {
    '022': {
      goal: t(f['022']?.goal, 500), reason: t(f['022']?.reason, 1000),
      steps: STEPS.map((_, i) => ({ plan: weeks(f['022']?.steps?.[i]?.plan, slots), actual: weeks(f['022']?.steps?.[i]?.actual, slots) })),
    },
    '023': {
      rows: keep(list(f['023']?.rows, 15, r => ({
        problem: t(r?.problem, 300), proposer: t(r?.proposer, 100),
        criteria: CRITERIA.map((_, i) => Boolean(r?.criteria?.[i])),
        freq: pick13(r?.freq), severity: pick13(r?.severity), feasible: pick13(r?.feasible),
        freqNote: t(r?.freqNote, 100), severityNote: t(r?.severityNote, 200),
      })), r => r.problem),
    },
    '024': {
      month: t(f['024']?.month, 60), unit: t(f['024']?.unit, 30), source: t(f['024']?.source, 300),
      daily: Boolean(f['024']?.daily),
      items: keep(list(f['024']?.items, 15, r => {
        if (!f['024']?.daily) return { name: t(r?.name, 200), value: final ? num(r?.value) : (r?.value ?? '') };
        const days = Array.from({ length: SURVEY_DAYS }, (_, i) => (final ? dayCell(r?.days?.[i]) : (r?.days?.[i] ?? '')));
        return { name: t(r?.name, 200), days, value: final ? (daySum(days) ?? 0) : (r?.value ?? '') };
      }), r => r.name),
    },
    '026': {
      problem: t(f['026']?.problem, 300),
      causes: Object.fromEntries(FISH.map(([k]) => [k, t(f['026']?.causes?.[k], 1000)])),
    },
    '027': {
      rows: keep(list(f['027']?.rows, 15, r => ({
        what: t(r?.what, 500), why: t(r?.why, 500), how: t(r?.how, 500), who: t(r?.who, 200), when: t(r?.when, 100), where: t(r?.where, 300),
      })), r => r.what || r.how),
    },
    '028': {
      topic: t(f['028']?.topic, 300), before: t(f['028']?.before, 2000), after: t(f['028']?.after, 2000),
      direction: f['028']?.direction === 'down' ? 'down' : 'up', unit: t(f['028']?.unit, 30), target: t(f['028']?.target, 30), actual: t(f['028']?.actual, 30),
    },
    '029': {
      rows: keep(list(f['029']?.rows, 15, r => ({ topic: t(r?.topic, 1000), wi: t(r?.wi, 60), sop: t(r?.sop, 60), other: t(r?.other, 200) })), r => r.topic),
    },
    '030': {
      costs: keep(list(f['030']?.costs, 25, r => ({ item: t(r?.item, 200), qty: t(r?.qty, 30),
        labor: final ? num(r?.labor) : (r?.labor ?? ''), other: final ? num(r?.other) : (r?.other ?? '') })), r => r.item),
      money: t(f['030']?.money, 1000), perMonth: final ? num(f['030']?.perMonth) : (f['030']?.perMonth ?? ''), nonMoney: t(f['030']?.nonMoney, 1000),
    },
    '031': {
      direct: t(f['031']?.direct, 2000), indirect: t(f['031']?.indirect, 2000), obstacles: t(f['031']?.obstacles, 2000), future: t(f['031']?.future, 2000),
    },
  };
}

/** FM-QMR-023 คะแนน · ข้อใดยังไม่เลือก = 0 */
export const topicScore = (r) => pick13(r?.freq) * pick13(r?.severity) * pick13(r?.feasible);
/** FM-QMR-030 ค่าใช้จ่ายรวม (บาท) */
export const costTotal = (forms) => Math.round((forms?.['030']?.costs || []).reduce((s, r) => s + num(r?.labor) + num(r?.other), 0) * 100) / 100;
/** คืนทุน (เดือน) · ไม่มีผลตอบแทน = null (ห้ามโชว์ 0) */
export function paybackMonths(forms) {
  const per = num(forms?.['030']?.perMonth);
  return per > 0 ? Math.round((costTotal(forms) / per) * 10) / 10 : null;
}
/** ความคืบหน้า % = ขั้นที่มีสัปดาห์ทำจริง ÷ 11 */
export const progressPct = (forms) => Math.round(((forms?.['022']?.steps || []).filter(s => s?.actual?.length).length / STEPS.length) * 100);
/** 025 จาก 024 — เรียงมาก→น้อย + สะสม (เข้ารูป classifyAbc ของ ParetoChart ได้เลย) */
export function paretoRows(forms) {
  const daily = Boolean(forms?.['024']?.daily);
  const items = (forms?.['024']?.items || []).map(r => ({ name: String(r?.name || '').trim(), value: surveyValue(r, daily) })).filter(r => r.name && r.value > 0);
  const total = items.reduce((s, r) => s + r.value, 0);
  let cum = 0;
  return items.sort((a, b) => b.value - a.value).map(r => {
    cum += r.value;
    return { ...r, cum, pct: total ? (r.value / total) * 100 : 0, cumPct: total ? (cum / total) * 100 : 0 };
  });
}
/** 028 ผลเทียบเป้า · กรอกไม่ครบ = null */
export function targetMet(f028) {
  const tg = Number(f028?.target); const ac = Number(f028?.actual);
  if (f028?.target === '' || f028?.actual === '' || f028?.target == null || f028?.actual == null || !Number.isFinite(tg) || !Number.isFinite(ac)) return null;
  return f028.direction === 'down' ? ac <= tg : ac >= tg;
}

export const isPermanentCode = (c) => /^[0-9]{7}$/.test(String(c || '').trim());

/** ด่านหัวโครงการ (ร่างก็ต้องผ่าน) · คืนข้อความผิดข้อแรก หรือ '' */
export function checkHeader(p) {
  if (!String(p.group_name || '').trim()) return 'ระบุชื่อกลุ่ม';
  if (!String(p.topic || '').trim()) return 'ระบุเรื่องที่จดทะเบียนกิจกรรม';
  if (!isPermanentCode(p.leader_code)) return 'เลือกหัวหน้ากลุ่ม (พนักงานประจำ รหัส 7 หลัก)';
  if (!p.section) return 'หัวหน้ากลุ่มไม่มีส่วนงานในทะเบียนพนักงาน — แก้ทะเบียนก่อน';
  const s = String(p.start_month || ''); const e = String(p.end_month || '');
  if (!/^\d{4}-\d{2}-01$/.test(s) || !/^\d{4}-\d{2}-01$/.test(e)) return 'ระบุระยะเวลาดำเนินกิจกรรม (เดือนเริ่ม – เดือนสิ้นสุด)';
  const n = monthsBetween(s, e);
  if (n < 1 || n > 12) return 'ระยะเวลาดำเนินกิจกรรม 1–12 เดือน และเดือนสิ้นสุดต้องไม่ก่อนเดือนเริ่ม';
  if (p.year && Number(s.slice(0, 4)) !== Number(p.year)) return `เดือนเริ่มต้องอยู่ในปี ${p.year}`;
  return '';
}
/** ด่านก่อน "ส่งพิจารณา" — ต้องมีอย่างน้อยหัวข้อปัญหา (023) + สำรวจ (024) + สรุปผล (031) */
export function checkSubmit(p) {
  const h = checkHeader(p);
  if (h) return h;
  const f = p.forms || {};
  if (!(f['022']?.steps || []).some(s => s.plan?.length)) return 'FM-QMR-022: วางแผนอย่างน้อย 1 ขั้น';
  if (!(f['023']?.rows || []).some(r => String(r.problem || '').trim())) return 'FM-QMR-023: ใส่หัวข้อปัญหาอย่างน้อย 1 ข้อ';
  if (!(f['024']?.items || []).some(r => String(r.name || '').trim())) return 'FM-QMR-024: ใส่ผลสำรวจปัญหาอย่างน้อย 1 รายการ';
  if (!String(f['031']?.direct || '').trim()) return 'FM-QMR-031: สรุปผลทางตรง';
  return '';
}
export function checkReview({ status, note }) {
  if (!['approved', 'rejected'].includes(status)) return 'เลือกผลพิจารณา';
  if (status === 'rejected' && !String(note || '').trim()) return 'ไม่ผ่าน ต้องเขียนความเห็นให้กลุ่มแก้';
  return '';
}

export const unitLabel = (r) => [r?.section, r?.department].filter(Boolean).join(' › ');
/** เดือน 'YYYY-MM-01' → 'YYYY-MM' (ช่อง input type=month) */
export const toMonthInput = (d) => String(d || '').slice(0, 7);
export const fromMonthInput = (m) => (/^\d{4}-\d{2}$/.test(String(m || '')) ? `${m}-01` : '');
