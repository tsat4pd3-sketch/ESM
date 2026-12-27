/* ══════════════════════════════════════════════════════════════════════════
   ✍️ ตรวจค่าในช่องกรอก — กฎกลาง (2026-12-17 · ผลตรวจ 28 pattern ข้อ 5 ครึ่งหลัง · UI §6.63)

   เดิม: แต่ละหน้าตรวจ "ตอนกดบันทึก" แล้วเด้ง toast ("กรอกชื่อก่อน") — toast หายไปเอง
   และไม่ชี้ว่าช่องไหน · ช่องตัวเลขรับ 0 / ติดลบ แล้วบันทึกเงียบ (เช่น ชิ้น/shot = 0)
   ⇒ ไฟล์นี้ = "ค่านี้ผิดไหม · ผิดเพราะอะไร" (ฟังก์ชันล้วน · ไม่แตะ React)
      ตัววาด + จังหวะโชว์ (ออกจากช่อง / กดบันทึก) = `src/components/Field.jsx`

   กฎของช่อง (rule): { required, int, num, min, max, msg, step }
     · num = ตัวเลข (ทศนิยมได้) · msg = ข้อความแทน "ต้องกรอกช่องนี้" (ข้อความไทย — แปลให้เอง)
     · step = บังคับเฉพาะปุ่มที่เรียก `fc.attempt(['ช่องนี้'])` (เช่น เหตุผลเฉพาะตอนกดปฏิเสธ) — บันทึกปกติไม่บล็อก ไม่ติดดาว
     · ว่าง + ไม่ required = ผ่าน (ว่าง = "ยังไม่รู้" ในหลายตาราง · ห้ามบังคับเลข)
     · มี int/num/min/max = ช่องตัวเลข — แปลงไม่ได้ = ผิด
   ผลรายช่อง: { level: 'error' | 'warn', msg }  · error = บล็อกการบันทึก · warn = เตือนเฉยๆ
   ══════════════════════════════════════════════════════════════════════════ */
import { tr } from './i18n.js';

export const isBlank = (v) => v == null || String(v).trim() === '';

const isNumRule = (r) => !!(r && (r.int || r.num || r.min != null || r.max != null));

/** ตรวจค่าเดียวตามกฎ → { level, msg } | null */
export function checkValue(value, rule) {
  if (!rule) return null;
  if (isBlank(value)) return rule.required ? { level: 'error', msg: tr(rule.msg || 'ต้องกรอกช่องนี้') } : null;
  if (!isNumRule(rule)) return null;
  const n = Number(String(value).trim().replace(/,/g, ''));
  if (!Number.isFinite(n)) return { level: 'error', msg: tr('ต้องเป็นตัวเลข') };
  if (rule.int && !Number.isInteger(n)) return { level: 'error', msg: tr('ต้องเป็นจำนวนเต็ม') };
  if (rule.min != null && n < rule.min) {
    return { level: 'error', msg: rule.min === 0 ? tr('ห้ามติดลบ') : `${tr('ต้องไม่น้อยกว่า')} ${rule.min}` };
  }
  if (rule.max != null && n > rule.max) return { level: 'error', msg: `${tr('ต้องไม่เกิน')} ${rule.max}` };
  return null;
}

/**
 * ตรวจทั้งฟอร์ม → { [ชื่อช่อง]: { level, msg } } (เฉพาะช่องที่มีปัญหา)
 * `cross(values)` = กฎข้ามช่อง (เช่น เจียรไปแล้ว > เจียรได้สูงสุด) คืน object รูปเดียวกัน
 * ช่องเดียวกันผิดทั้ง 2 ทาง = ผลของกฎช่องเองชนะ (บอกเรื่องพื้นฐานก่อน)
 */
export function checkForm(values, rules, cross) {
  const out = {};
  if (!values) return out;
  for (const [name, rule] of Object.entries(rules || {})) {
    const r = checkValue(values[name], rule);
    if (r) out[name] = r;
  }
  if (typeof cross === 'function') {
    for (const [name, r] of Object.entries(cross(values) || {})) {
      if (r && !out[name]) out[name] = r;
    }
  }
  return out;
}

/** ชื่อช่องที่ "บล็อกการบันทึก" (level error) */
export const blockingFields = (result) => Object.keys(result || {}).filter(k => result[k]?.level === 'error');
