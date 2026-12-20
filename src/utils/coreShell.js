/* 🧭 โครงหน้าแบบ Core (แถบบน + Tool Bar 6 ปุ่มคงที่) — ต้นแบบ 20/12 · รอ user เคาะรูปก่อนเปิดทั้งระบบ (UI §0.1)
   เปิดดูเฉพาะเครื่องตัวเอง: ต่อท้าย URL `?shell=core` (จำไว้ในเครื่อง) · ปิด `?shell=off`
   ไม่เปิด = แอปเหมือนเดิมเป๊ะทุกพิกเซล · อ่านครั้งเดียวตอนโหลดแอป (สลับแล้วรีโหลด) */
const KEY = 'esm_shell';

export function readCoreShell(search = typeof window !== 'undefined' ? window.location.search : '', store = typeof localStorage !== 'undefined' ? localStorage : null) {
  try {
    const q = new URLSearchParams(search || '').get('shell');
    if (store) {
      if (q === 'core') store.setItem(KEY, 'core');
      else if (q === 'off') store.removeItem(KEY);
      return store.getItem(KEY) === 'core';
    }
    return q === 'core';
  } catch {
    return false;   // อ่าน storage ไม่ได้ = โครงเดิม (ห้ามพังทั้งแอปเพราะสวิตช์ต้นแบบ)
  }
}

export const CORE_SHELL = readCoreShell();

/* 🧰 Tool Bar 6 ปุ่มคงที่ (UI_STANDARD §4) — ลำดับตายตัว · ปุ่มที่หน้าไม่ได้ส่งมา = หรี่ไว้ ไม่ซ่อน */
export const CORE_TOOL_KEYS = ['refresh', 'export', 'import', 'add', 'edit', 'delete'];

/** เติมช่องที่ขาดให้ครบ 6 ปุ่ม (ช่องที่ขาด = disabled) · ปุ่มนอก 6 ตัว (พิมพ์/โหมด TV ฯลฯ) ต่อท้ายตามลำดับที่หน้าส่ง
 *  `search` ถูกตัดออก — ค้นหาอยู่ที่แถบบนช่องเดียว */
export function fillCoreTools(tools = []) {
  const byKey = new Map(tools.map(t => [t.key, t]));
  const fixed = CORE_TOOL_KEYS.map(k => byKey.get(k) || { key: k, disabled: true, why: 'หน้านี้ไม่มีคำสั่งนี้' });
  const extra = tools.filter(t => !CORE_TOOL_KEYS.includes(t.key) && t.key !== 'search');
  return [...fixed, ...extra];
}

/** วันที่ + เวลาไทย (Asia/Bangkok ไม่ขึ้นกับนาฬิกาเครื่อง) — คืนส่วนประกอบให้จอแปลภาษาเอง */
export function bangkokParts(now = new Date()) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', year: 'numeric', month: 'numeric', day: 'numeric',
    weekday: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
  const p = Object.fromEntries(f.formatToParts(now).map(x => [x.type, x.value]));
  const WD = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return { y: Number(p.year), m: Number(p.month) - 1, d: Number(p.day), wd: WD[p.weekday] ?? 0,
    time: `${p.hour === '24' ? '00' : p.hour}:${p.minute}:${p.second}` };
}
