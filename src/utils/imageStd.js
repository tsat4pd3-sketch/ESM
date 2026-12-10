/* 🖼️ มาตรฐานขนาดรูปกลาง — ที่เดียวทั้งระบบ (2026-12-08 · user เคาะ)
   "รูปกิจกรรม 16:9 · รูปหลักฐานงาน 16:9 · รูปคน/รูปของ 640px 1:1"

   ใช้กับ `<ImageCropModal {...cropStd('person')}>` หรืออ่าน `IMG_STD.x.size` ไปส่งตัวบีบ
   🔴 จุดอัปรูปใหม่: เลือกกลุ่มจากที่นี่ ห้ามใส่เลขพิกเซล/สัดส่วนเองในหน้า
   · กลุ่มที่ "ห้ามย่อ" (ผัง/แบบ/Drawing 2560px · สกรีนช็อต 1920px · ลายเซ็น) ไม่อยู่ในตารางนี้ —
     ตัวบีบของมันคุมเอง (`layoutImage.js`) เพราะต้องอ่านตัวเลข/เส้นได้
   📄 docs/modules/storage-images.md §มาตรฐานขนาดรูป */

export const IMG_STD = {
  /** รูปคน (พนักงาน/โปรไฟล์) — วงกลม */
  person:   { aspect: 1,      size: 640,  shape: 'circle', label: 'รูปคน 640px 1:1' },
  /** รูปของ (สินค้า/พาร์ท/อะไหล่/วัสดุ) */
  item:     { aspect: 1,      size: 640,  shape: 'rect',   label: 'รูปของ 640px 1:1' },
  /** รูปกิจกรรม (5ส/Kaizen/QCC/KYT) */
  activity: { aspect: 16 / 9, size: 1280, shape: 'rect',   label: 'รูปกิจกรรม 1280px 16:9' },
  /** รูปหลักฐานงาน (4M/OJT/QA/ไคเซ็น/MO/ของเสีย/action) */
  evidence: { aspect: 16 / 9, size: 1280, shape: 'rect',   label: 'รูปหลักฐาน 1280px 16:9' },
};

/** props มาตรฐานของ <ImageCropModal> ต่อกลุ่ม (aspect · shape · outputSize)
    ⚠️ ไม่บังคับ webp — บางจุดตั้งนามสกุล/contentType เป็น jpeg ตายตัว ให้จุดนั้นส่ง `webp` เอง */
export function cropStd(kind) {
  const s = IMG_STD[kind];
  if (!s) throw new Error(`imageStd: ไม่รู้จักกลุ่มรูป "${kind}"`);
  return { aspect: s.aspect, shape: s.shape, outputSize: s.size };
}
