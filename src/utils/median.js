/** ค่ากลาง (มัธยฐาน) — ที่เดียวทั้งระบบ (21/12 รวม 5 สำเนา) · นับเฉพาะตัวเลขจริง · ไม่มีเลย = null ห้ามคืน 0 */
export function median(nums) {
  const a = (nums || []).filter((n) => Number.isFinite(n)).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
