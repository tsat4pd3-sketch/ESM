# ปิด anon บนฐาน DR ของ Supabase (แผนชั่วคราว · 2026-12-17)

ทำไม: anon key ของ DR อยู่ในหน้าเว็บและใน repo ที่เป็น public · DR ให้ anon อ่าน เขียน ลบได้เกือบทุกตาราง
⇒ ใครมี key ก็แก้ข้อมูลได้โดยไม่ต้องล็อกอิน · หน้าเว็บทุกหน้า (ยกเว้น /login) ต้องล็อกอินอยู่แล้ว
จึงให้เว็บส่งตัวตนของคนที่ล็อกอินฝั่ง Main ไป DR แทน แล้วค่อยปิด anon

ผลหลังทำครบ: คนไม่มี user เข้า DR ไม่ได้ · คนที่ล็อกอินได้ยังแก้ได้ทุกตารางเหมือนเดิม (policy ส่วนใหญ่เปิดทั้งหมด ไม่ได้แก้ในงานนี้)

## ลำดับ (ห้ามสลับ)

| ขั้น | ทำที่ | ของในงานนี้ |
|---|---|---|
| 1 | Supabase (ทดลองบน 2 โปรเจกต์ทดลองก่อน) | ให้ DR เชื่อ JWT ของ Main: Main ย้ายไป JWT signing keys แบบ asymmetric · DR เพิ่ม Third-party auth แบบ Custom OIDC ชี้ issuer ของ Main · **ยังไม่ได้ยืนยันว่าใช้กับโปรเจกต์ Supabase ด้วยกันได้** |
| 2 | Supabase Main → Edge Functions → Secrets | ตั้ง `DR_SERVICE_ROLE_KEY` (service_role ของ DR แบบ JWT) · qa-fme-scan, sync-station-output, telegram-webhook, mtn-daily-summary ใช้ตัวนี้ก่อน `DR_ANON_KEY` · deploy ฟังก์ชัน 4 ตัวใหม่ |
| 3 | GitHub → Settings → Secrets → Actions | ตั้ง `DR_SERVICE_ROLE_KEY` · scheduled-deploy ใช้อ่าน break_policies |
| 4 | Render (4mmanagement, 4mmanagement-nm) | env `VITE_DR_USER_TOKEN=1` แล้ว deploy · ล็อกอินลองหน้าที่อ่าน/เขียน DR + หน้าที่อัปเดตข้อมูลสด |
| 5 | SQL Editor "Product DB" (eyhclzkifitbhbljgoav) | รัน `supabase/migrations/20261217_dr_close_anon_product_db_dr.sql` ห่อด้วย `begin; set local esm.dr_close_anon_confirm = 'product-db';` … `commit;` · ผลทั้ง 3 ช่องที่เขียนว่า "ต้อง 0" ต้องเป็น 0 |
| 6 | ทดสอบ | เรียก DR ด้วย anon key ต้องได้ permission denied · ล็อกอินแล้วทุกหน้าใช้ได้ · สคริปต์ใน scripts/ ต้องรันพร้อม env `DR_SERVICE_ROLE_KEY` |

## ย้อนกลับ

1. Product DB: รัน `20261217_dr_close_anon_product_db_dr.rollback.sql` (คืนสิทธิ์ anon จาก `archive.dr_anon_grants_backup`)
2. Render: ลบ `VITE_DR_USER_TOKEN` แล้ว deploy = เว็บกลับไปใช้ anon key กับ DR เหมือนเดิม
3. Secret `DR_SERVICE_ROLE_KEY` ทิ้งไว้ได้ ไม่กระทบ (ไม่ตั้ง = ใช้ `DR_ANON_KEY` ตามเดิม)

## แก้ตามรีวิว Codex (2026-12-19)

- ไฟล์ปิด anon แตะเฉพาะฟังก์ชันที่ anon เรียกได้อยู่ · ฟังก์ชันที่ตั้งใจปิดไว้ (`fn_audit_log_sweep(int)`, `deploy_tick()`) ไม่ถูกเปิดให้ authenticated
- สำรองเพิ่มว่าฟังก์ชันไหนเคยให้ PUBLIC (`obj_kind = 'function_public'`) · ไฟล์ rollback คืน PUBLIC เฉพาะตัวเหล่านั้น ไม่ grant ทั้ง schema
- Realtime ของ DR: ฟังการเปลี่ยน session ฝั่ง Main แล้วส่ง token ใหม่ให้ `supabaseDR.realtime` (supabase-js 2.105.4 ไม่ถาม accessToken ซ้ำเอง · จำลองแล้ว)
- ชื่อคอลัมน์ผลลัพธ์ย่อให้ไม่เกิน 63 ไบต์ (ของเดิมถูก Postgres ตัดท้าย คำว่า "ต้อง 0" หาย)
- ฟังก์ชันที่สร้างใหม่ใน schema public หลังรันไฟล์ปิด anon: ไฟล์ถอน PUBLIC ออกจากค่าเริ่มต้นของฟังก์ชัน (default privileges) · schema อื่นยังได้ PUBLIC เหมือนเดิม (ไฟล์ตั้งให้ทีละ schema ก่อนถอน) · ท้ายไฟล์สร้างฟังก์ชันทดลองใน public แล้วเช็กว่า anon เรียกไม่ได้ authenticated เรียกได้ ถ้าไม่ผ่าน ทั้งไฟล์ยกเลิก (ไม่มีอะไรเปลี่ยน) แล้วลบฟังก์ชันทดลองทิ้ง
  - ครอบคลุมเฉพาะฟังก์ชันที่ role ที่รันไฟล์เป็นผู้สร้าง (ปกติ `postgres` เมื่อรันใน SQL Editor) · ฟังก์ชันที่ role อื่นสร้าง (เช่น `supabase_admin`) ไม่ครอบคลุม
  - ไฟล์ rollback ต้องรันด้วย role เดียวกับตอนปิด anon ถึงจะคืนค่าเริ่มต้นได้ครบ

## สิ่งที่ยังไม่ได้ตรวจ

- ขั้น 1 ใช้ได้จริงไหม (Main ต้องเปิด OIDC discovery `/.well-known/openid-configuration` ให้ DR อ่านได้)
- edge function ที่อยู่บน DR เอง และเครื่องภายนอก (Node-RED, outlook-mail-ingest) เรียก DR ด้วย key อะไร
- ไฟล์ด่านใน SQL ถือว่า "มี profiles = Main" · ถ้า DR มีตาราง profiles ด้วย ไฟล์จะไม่ยอมรัน (หยุดเฉยๆ ไม่เสียหาย)
