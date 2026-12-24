/* 🎨 ธีมของแอป — ที่เดียวที่ตัดสินว่าเปิดธีมไหน (24/12 · คำสั่ง user "ต้องการธีมกลาง ตั้งเป็น Std")
 *
 * มาตรฐาน `C:\Work\ui-standard\UI_STANDARD.md`: งานสำนักงาน/เว็บ = `data-theme="light"` เป็นค่าตั้งต้น · `dark` เป็นตัวเลือก
 * เดิม ESM ตั้งต้นเป็นมืด และเขียน `4m-theme` ลงเครื่องทุกครั้งที่เปิดแอป ⇒ แยกไม่ออกว่าใครเลือกเองกับใครแค่ได้ค่าตั้งต้น
 * ⇒ ใช้ธงใหม่ `4m-theme-chosen` = "ผู้ใช้กดสลับเอง" · ไม่มีธง = ใช้ค่าตั้งต้นตามมาตรฐาน (ทุกคนย้ายมาธีมกลาง 1 ครั้ง)
 *
 * ยกเว้น: บัญชีจอ TV (`role display`) ตั้งต้นธีมมืด — จอลอยกลางไลน์ ถ้าเปลี่ยนเป็นพื้นขาวทั้งจอจะแสบตา/ไม่ใช่งานสำนักงาน
 *
 * 🔴 สคริปต์ก่อนวาดจอใน `index.html` ต้องตัดสินแบบเดียวกัน (ไม่รู้ role ⇒ ใช้ `4m-theme-auto` ที่จำไว้รอบก่อน) — แก้ที่นี่ต้องแก้ที่นั่น
 *    ด่าน: `src/utils/__tests__/theme.test.mjs`
 */
export const DEFAULT_THEME = 'light';
export const TV_THEME = 'dark';
export const THEMES = ['light', 'dark'];

const KEY = '4m-theme';
const CHOSEN = '4m-theme-chosen';
const AUTO = '4m-theme-auto';

/** ธีมที่ควรเปิด · `chosen` = ผู้ใช้กดสลับเองหลังวันย้าย · `role` = role ที่รู้แล้ว (ยังไม่ login = null) */
export function resolveTheme({ saved, chosen, role }) {
  if (chosen && THEMES.includes(saved)) return saved;
  return role === 'display' ? TV_THEME : DEFAULT_THEME;
}

/** อ่านจาก localStorage (ปิด/เต็ม/โหมดส่วนตัว = ค่าตั้งต้น ไม่พัง) */
export function readTheme(ls, role = null) {
  try {
    return resolveTheme({ saved: ls.getItem(KEY), chosen: ls.getItem(CHOSEN) === '1', role });
  } catch {
    return role === 'display' ? TV_THEME : DEFAULT_THEME;
  }
}

/** ผู้ใช้กดสลับธีมเอง ⇒ จำไว้ทั้งค่าและธง */
export function saveChosenTheme(ls, theme) {
  try { ls.setItem(KEY, theme); ls.setItem(CHOSEN, '1'); } catch { /* localStorage ปิด */ }
}

/** ธีมที่ระบบเลือกให้ (ไม่ใช่ผู้ใช้เลือก) ⇒ จำไว้ให้สคริปต์ก่อนวาดจอใน index.html ใช้รอบหน้า (จอ TV ไม่กะพริบขาว) */
export function rememberAutoTheme(ls, theme) {
  try { if (ls.getItem(CHOSEN) !== '1') ls.setItem(AUTO, theme); } catch { /* localStorage ปิด */ }
}

/** สลับมืด ↔ สว่าง */
export const nextTheme = (t) => (t === 'dark' ? 'light' : 'dark');
