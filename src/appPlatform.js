/* ══ 🏭 "เว็บนี้รันบนแพลตฟอร์มไหน" (platform) — 2026-12-07 · คำสั่ง user ═══════════════════════
   *"ลุยทำทั้ง 4 ข้อ เราจะทำบนเว็บใหม่ ให้รองรับทั้งกรุ๊ปได้"* + *"ต้องไม่กระทบระบบเดิม (Render + GitHub + Supabase)"*

   `supabase` = ระบบเดิมที่หน้างานใช้ (Render + Supabase 2 project) — ค่าเริ่มต้นของทุก build
   `group`    = ระบบกรุ๊ปบน INET (ฐาน Postgres ของ INET · หลายโรงงาน · กรองตามกิ่งผังองค์กร)

   กลไก: Vite แทนค่า `import.meta.env.VITE_ESM_PLATFORM` ตอน build เป็นตัวอักษรตายตัว
   ⇒ build ของ Render ไม่ได้ส่งค่านี้ ⇒ `IS_GROUP === false` ⇒ โค้ดใต้ `if (IS_GROUP)` ถูกตัดทิ้งจากบันเดิล
   ⇒ **เว็บเดิมได้ไฟล์ JS ที่ทำงานเหมือนเดิมเป๊ะ** (ด่าน `appPlatformGate.test.mjs`)
   INET ส่งค่าผ่าน BuildConfig `esm-web` → Dockerfile ARG `VITE_ESM_PLATFORM=group`

   🔴 **platform ≠ edition ≠ สิทธิ์** — 3 แกนแยกกัน:
      · edition (`appEdition.js`) = "เว็บนี้มีหน้าอะไร" (ESM เต็ม / New Model)
      · platform (ไฟล์นี้) = "ต่อฐานแบบไหน · มีชั้นโรงงานไหม" (Supabase เดิม / กรุ๊ปบน INET)
      · สิทธิ์ (`role_permissions` + RLS) = "คนนี้ทำอะไรได้"
   🔴 **ห้ามใช้ IS_GROUP แทนการตรวจสิทธิ์/RLS** — client ล้วน · ตัวตัดสินจริงอยู่ฝั่ง DB
   🔴 โค้ดกรุ๊ปทุกจุด: **อ่านของใหม่ก่อน ไม่มีให้ถอยไปของเดิม** และอยู่หลัง `IS_GROUP` เท่านั้น
   📄 docs/modules/group-platform.md
   ═══════════════════════════════════════════════════════════════════════════════════════ */

// เขียนเต็ม `import.meta.env.VITE_ESM_PLATFORM` ให้ Vite แทนค่าแบบตายตัวได้ · typeof กันพังตอน `node --test` (ไม่มี Vite)
const RAW = typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_ESM_PLATFORM : undefined;

/** ค่าที่รู้จัก — ค่าอื่น/ว่าง = `supabase` (fail-safe: ไม่มีทางเปิดโหมดกรุ๊ปเพราะพิมพ์ผิด) */
export const PLATFORMS = Object.freeze(['supabase', 'group']);

/** แพลตฟอร์มของ build นี้ */
export const PLATFORM = RAW === 'group' ? 'group' : 'supabase';

/** true เฉพาะ build ของระบบกรุ๊ปบน INET */
export const IS_GROUP = PLATFORM === 'group';
