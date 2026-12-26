import { tr } from '../utils/i18n';

/* ⇅ ลูกศรที่หัวคอลัมน์กดเรียง — ตัวเดียวทั้งระบบ (2026-12-26 · คำสั่ง user "ไม่เอา AZ เปลี่ยนเป็นลูกศร ขึ้น ลง")
   `dir` 1 = น้อย→มาก (ขึ้นเข้ม) · -1 = มาก→น้อย (ลงเข้ม) · 0 = ยังไม่เรียง
   ปกติซ่อน โผล่ตอนชี้เมาส์หรือคอลัมน์นั้นถูกเรียงอยู่ (`.ui-sort-arrows` ใน index.css) */
export default function SortArrows({ dir = 0 }) {
  return (
    <svg className="ui-sort-arrows" viewBox="0 0 10 14" role="img" aria-label={tr('เรียงลำดับ')}>
      <path className={dir > 0 ? 'on' : undefined} d="M5 0.5 9.5 6H0.5Z" />
      <path className={dir < 0 ? 'on' : undefined} d="M5 13.5 0.5 8H9.5Z" />
    </svg>
  );
}
