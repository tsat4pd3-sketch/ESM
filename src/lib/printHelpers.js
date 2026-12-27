/* ══ 🖨️ ตัวช่วยใบพิมพ์ — ของกลางที่เดียว (2026-12-21) ══
   เดิม `esc` ถูกก๊อป ~20 ไฟล์ และ `urlToDataUrl` 20 ไฟล์ (16 ไฟล์ไม่เช็ค `res.ok`
   ⇒ รูปที่หายไปแล้วกลายเป็นหน้า error ฝังในใบ = รูปแตก) · ห้ามประกาศซ้ำในหน้า (ด่าน printHelpers.test.mjs) */

const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** ข้อความ → ใส่ใน HTML ได้ปลอดภัย · null/undefined = '' */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

/** รูปจาก url → data URL ฝังในใบ · ไม่มี url / โหลดไม่ได้ / ตอบ error = '' (ผู้เรียกเว้นช่องเอง) */
export async function urlToDataUrl(url) {
  if (!url) return '';
  if (String(url).startsWith('data:')) return url;
  try {
    const res = await fetch(url);
    if (!res.ok) return '';
    const blob = await res.blob();
    return await new Promise((resolve) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => resolve('');
      fr.readAsDataURL(blob);
    });
  } catch {
    return '';
  }
}
