/* ══ URL ของ edge function ฝั่ง Main ที่หน้าเว็บยิงตรง (แจ้งเตือน) — 2026-12-16 ══════════════
   ที่มา: หน้าเว็บ 8 จุดเขียน URL ของ Supabase cloud ตายตัว ⇒ เว็บบน INET (ฐาน/Storage ของ INET)
   ก็ยังยิงแจ้งเตือนเข้าระบบจริงบน cloud (send-notification · send-mtn-notification ·
   send-event-notification ไม่ตรวจ JWT) = แจ้งเตือนจากระบบทดลองเด้งถึงคนใช้ระบบจริง

   · ระบบเดิม (Render · `IS_GROUP` เท็จ) = URL เดิมเป๊ะ ตัวอักษรต่อตัวอักษร
   · ระบบกรุ๊ปบน INET = ประตูของ INET จาก `VITE_SUPABASE_URL` (BuildConfig `esm-web`)
     ไม่ได้ตั้งค่า = path ใต้โดเมนเว็บตัวเอง (ยิงไม่ถึง cloud แน่นอน · ไม่ถอยไปของเดิม)
   ═══════════════════════════════════════════════════════════════════════════════════════ */
import { IS_GROUP } from '../appPlatform.js';

/** URL ฐานของระบบเดิม (Supabase "MAIN") — ใช้เฉพาะ build ที่ไม่ใช่กรุ๊ป */
export const CLOUD_MAIN_URL = 'https://ewhdfqwfwofivojtsizn.supabase.co';

// เขียนเต็ม `import.meta.env.VITE_SUPABASE_URL` ให้ Vite แทนค่าตายตัว · typeof กันพังตอน `node --test`
const GROUP_BASE = typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_SUPABASE_URL : undefined;

/** ฐาน URL ของ edge ตามแพลตฟอร์ม (แยกออกมาให้เทสได้) */
export function edgeFnBase(isGroup = IS_GROUP, groupBase = GROUP_BASE) {
  if (!isGroup) return CLOUD_MAIN_URL;
  return String(groupBase || '').replace(/\/+$/, '');
}

/** URL เต็มของ edge function ชื่อ `name` */
export function edgeFnUrl(name, isGroup = IS_GROUP, groupBase = GROUP_BASE) {
  return `${edgeFnBase(isGroup, groupBase)}/functions/v1/${name}`;
}
