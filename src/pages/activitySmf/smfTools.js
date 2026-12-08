/* 🧰 ปุ่มมาตรฐานบนหัวเพจ (Tool Bar) ของ Smart Factory ⇄ แผงในบอร์ดจุด (08/12 · คำสั่ง user
   "ค้นหา และ Export มันมี Std อยู่แล้วทำไมต้องสร้างเพิ่ม")
   · ค้นหา = ช่องซ่อน `data-tool-search` ของ ActivitySmf (ปุ่ม 🔍 พิมพ์ลงช่องนั้น) → แผงอ่าน `useSmfQuery()`
   · Export = แผงลงทะเบียนด้วย `useSmfExport()` → ActivitySmf วาดเป็นปุ่ม 📤 ของ Tool Bar
   🔴 ห้ามวาดช่องค้นหา/ปุ่ม Export ซ้ำในแผงอีก */
import { createContext, useContext, useEffect, useRef } from 'react';

export const SmfToolsCtx = createContext({ q: '', setExport: () => {} });

/** คำค้นจากปุ่ม 🔍 บนหัวเพจ */
export function useSmfQuery() { return useContext(SmfToolsCtx).q || ''; }

/** ลงทะเบียนปุ่ม Export ของแผงที่เปิดอยู่ · ถอดออกเองเมื่อแผงปิด */
export function useSmfExport(run, { label = 'Export CSV', disabled = false, why = 'ไม่มีข้อมูลให้ส่งออก' } = {}) {
  const { setExport } = useContext(SmfToolsCtx);
  const ref = useRef(run);
  ref.current = run;
  useEffect(() => {
    setExport({ label, disabled, why, run: () => ref.current() });
  }, [setExport, label, disabled, why]);
  useEffect(() => () => setExport(null), [setExport]);
}
