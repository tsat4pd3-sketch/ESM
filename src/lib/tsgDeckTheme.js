/* ══ TSG presentation theme **Revision 01** — สำหรับสไลด์ HTML/SVG ในแอป (2026-12-13 · คำสั่ง user
   "ใช้เทมเพลท TSG version ที่อัพเดทล่าสุดมาทำเป็นรูปแบบนำเสนอ พาร์ท ESM คืออะไร") ════════════════════
   สเปคชุดเดียวกับ `src/lib/monthlyReviewPptx.js` (ตัวสร้าง PPTX R01) และ `docs/meetings/roadshow_build/tsg_theme.py`
   · พื้นขาวทุกสไลด์ รวมปก/หน้าปิด · เขียวหลัก 068734 · ส้ม accent D95323 · เขียวเข้ม 0D3D14 เฉพาะ Headline box + หัวตาราง
   · ฟอนต์ Tahoma · หัวเรื่อง (0.28,0.28) 36 Bold · subtitle (0.42,1.05) 20 Bold · footer โลโก้ + "THAI SUMMIT GROUP" + เลขหน้า
   🔴 สีแบรนด์ = สีของเอกสาร ไม่ใช่สีธีมแอป ⇒ อยู่ใน src/lib (เหมือน PPTX/ใบพิมพ์) · จอที่ใช้ต้องวาดในกรอบ SVG ของสไลด์เท่านั้น
   🔴 skill `tsg-presentation-theme` ที่ sync มายังเป็น R00 — ห้ามใช้สี/asset ของมัน
   หน่วยของสไลด์ = 1/100 นิ้ว (สไลด์ 13.333 × 7.5 นิ้ว ⇒ viewBox 1333 × 750) · 1pt = 100/72 หน่วย */

export const TSG = {
  green: '#068734',      // หัวเรื่อง/ข้อความ/footer/เลขหน้า
  greenDark: '#0D3D14',  // Headline box + หัวตาราง เท่านั้น
  orange: '#D95323',     // ตัวเลข/badge/จุดเน้น
  tint: '#F2F2F2',       // แถวสลับตาราง / กล่องพื้นอ่อน
  border: '#80BF9B',     // เขียวอ่อนใน palette template
  ink: '#0D0D0D',        // ข้อความรอง ("อื่น" ใน palette template)
  white: '#FFFFFF',
};
export const TSG_FONT = "Tahoma, 'Sarabun', 'Noto Sans Thai', sans-serif";
export const TSG_FOOT_FONT = "'Arial Rounded MT Bold', 'Arial Rounded', Tahoma, sans-serif";
export const SLIDE_W = 1333;
export const SLIDE_H = 750;
export const pt = (n) => Math.round(n * 100 / 72 * 10) / 10;   // pt → หน่วยสไลด์
export const SAFE_BOTTOM = 685;                                   // footer เริ่ม 694.8 — ห้ามมีเนื้อหาเลยเส้นนี้

/* ความกว้างโดยประมาณ (หน่วย em) — สระบน/ล่าง/วรรณยุกต์ไทยไม่กินที่ · ใช้ย่อหัวเรื่องให้จบบรรทัดเดียว (กฎ template) */
const ZERO_W = /[ัิ-ฺ็-๎]/;
export function textEm(s) {
  let w = 0;
  for (const ch of String(s || '')) {
    if (ZERO_W.test(ch)) continue;
    if (ch === ' ') w += 0.3;
    else if (/[A-Z0-9]/.test(ch)) w += 0.68;
    else if (/[฀-๿]/.test(ch)) w += 0.56;
    else w += 0.55;
  }
  return w;
}
/** ขนาดฟอนต์ที่ทำให้ข้อความจบในบรรทัดเดียวภายในกว้าง w (ย่อทีละ 0.5 ไม่ต่ำกว่า min) */
export function fitFs(text, w, fs, min = 15) {
  let f = fs;
  while (f > min && textEm(text) * f > w * 0.94) f -= 0.5;
  return f;
}
