/* ── 🏊 mapPool — ทำงานกับรายการแบบขนาน "จำกัดจำนวนพร้อมกัน" (2026-12-05) ──
 *
 * ใช้แทน `for (const x of list) { await db…(x) }` เมื่อแต่ละรอบ **ไม่ขึ้นต่อกัน**
 * (เช่น update ตำแหน่งบนผังทีละแถวด้วย id) — ทีละแถวต่อกัน = รอ N รอบ round-trip
 *
 * - ผลลัพธ์เรียงตามลำดับรายการเดิมเสมอ
 * - `fn` โยน error ⇒ หยุดหยิบรายการใหม่ · รอตัวที่วิ่งอยู่จบ · แล้วโยน error ตัวแรกออกไป
 *   (ใกล้กับลูปเดิมที่ `throw` ตอนเจอ error แรก — ต่างแค่ตัวที่วิ่งไปแล้วพร้อมกันจะเขียนเสร็จด้วย)
 * - 🔴 ห้ามใช้กับงานที่ลำดับมีผล (รอบถัดไปอ่านค่าที่รอบก่อนเขียน · เลขรันนิ่ง · CAS ต่อเนื่อง)
 * - limit default 6 = ไม่ทุบ PostgREST/RLS จนช้าทั้งระบบ
 */
export async function mapPool(items, fn, limit = 6) {
  const list = Array.from(items || []);
  const out = new Array(list.length);
  let next = 0;
  let failed = null;
  const worker = async () => {
    while (failed === null && next < list.length) {
      const i = next++;
      try {
        out[i] = await fn(list[i], i);
      } catch (e) {
        if (failed === null) failed = { e };
      }
    }
  };
  const n = Math.max(1, Math.min(Number(limit) || 1, list.length));
  await Promise.all(Array.from({ length: n }, worker));
  if (failed) throw failed.e;
  return out;
}
