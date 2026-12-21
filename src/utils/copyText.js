/* 📋 copyText — คัดลอกข้อความลงคลิปบอร์ด จุดเดียวทั้งแอป (2026-12-21 · UI-CONVENTIONS §6.65)
   คืน true/false · ไม่ throw — ผู้เรียกต้องบอกผลบนจอเสมอ (ปุ่มใช้ <CopyButton> ซึ่งบอกให้เอง)
   🔴 `navigator.clipboard` ไม่มีเลยเมื่อเปิดผ่าน http:// ธรรมดา (เซิร์ฟเวอร์ในบริษัท/IP ในวง LAN) และบนจอ TV เก่า
      ⇒ ต้องถอยไปวิธีเลือกข้อความ + execCommand ห้ามเรียก clipboard API ตรงในหน้า (ด่าน `copy-via-copytext`) */
export default async function copyText(text, { nav = globalThis.navigator, doc = globalThis.document } = {}) {
  const s = String(text ?? '');
  if (!s) return false;
  try {
    if (nav?.clipboard?.writeText) { await nav.clipboard.writeText(s); return true; }
  } catch { /* เบราว์เซอร์ไม่อนุญาต → ลองวิธีสำรองข้างล่าง */ }
  return copyBySelection(s, doc);
}

function copyBySelection(s, doc) {
  if (!doc?.createElement || !doc.execCommand) return false;
  const back = doc.activeElement;
  // วางในโมดัลที่เปิดอยู่ (ถ้ามี) — โมดัลที่ดักโฟกัสจะดึงโฟกัสออกจากกล่องที่อยู่นอกตัวมัน = คัดลอกได้ค่าว่าง
  const host = back?.closest?.('[role="dialog"]') || doc.body;
  const ta = doc.createElement('textarea');
  ta.value = s;
  ta.readOnly = true;   // กันแป้นพิมพ์มือถือเด้ง
  ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
  host.appendChild(ta);
  try {
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, s.length);
    return !!doc.execCommand('copy');
  } catch { return false; }
  finally { ta.remove(); back?.focus?.({ preventScroll: true }); }
}
