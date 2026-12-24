# 🏭 ระบบกรุ๊ป (multi-plant) บน INET — ออกแบบ + สถานะ

> เริ่ม 2026-12-07 · คำสั่ง user: *"ลุยทำทั้ง 4 ข้อ เราจะทำบนเว็บใหม่ ให้รองรับทั้งกรุ๊ปได้"*
> ต่อจาก `docs/ORG-SCALE-GLOBAL-DESIGN.md` §7 (ออกแบบไว้ 20/11 · ตอนนี้ **สั่งลงมือแล้ว เฉพาะบน INET**)
> ระบบชุดที่ 2 บน INET → `docs/modules/inet-migration.md` · คู่มือขึ้นระบบ → `inet/stack/README.md`

## 🔀 22-23/12/2026 — ฐานเดียว (DR รวมเข้า `thai_summit_esm` แล้ว · user สั่ง)
> **ข้อความ "ทั้ง 2 ฐาน / ฐาน DR / Job 4" ในเอกสารนี้ = ประวัติ** — ตั้งแต่ 22/12 ไฟล์กรุ๊ปทุกตัวรันที่ `thai_summit_esm` ที่เดียว
- รวมฐานแล้วบน INET 22/12 (Job 12 · `inet-migration.md` §15) · `thai_summit_2` = สำเนาเก่าเก็บเป็นทางถอย **ห้ามรันไฟล์กรุ๊ป/ล้างข้อมูลที่ฐานนั้น** (ทุกไฟล์ปฏิเสธเอง)
- ไฟล์ `*_both.sql`: ด่านรับเฉพาะ `thai_summit_esm` · แถวทะเบียน (`grp.shared_tables` · `plant_unique` · `plant_pkey` · `config_tables`) ของตาราง DR ใช้ `db_name = 'thai_summit_esm'`
  ⇒ รันครั้งเดียวครอบทั้งตาราง Main และตารางที่ยกมาจาก DR · กิ่ง `if current_database() = 'thai_summit_esm'` ทำงานเสมอ (ตาราง DR ได้ไซต์จากผังสดเหมือน Main)
- **ขั้น A ใหม่ = `20261223a_dr_close_anon_merged.sql`** (แทน `20261207_dr_close_anon_dr.sql` ที่เลิกใช้) — ถอน anon **เฉพาะของในทะเบียนการรวม `archive.dr_merge_log`**
  (ของ Main ไม่แตะ · ไม่เปลี่ยน default privileges) · สำรองลง `archive.grp_merged_dr_anon_backup` แยก "anon ตรง / PUBLIC" · ย้อน `20261223_dr_close_anon_merged.rollback.sql`
  · เทส `tests/test-close-anon-merged.mjs` (PGlite) + รันกับ PostgreSQL 18.7 ในเครื่องแล้ว
- **Job 8 = ฐานเดียว** (ปิด anon ของ DR อยู่ขั้นแรกของ Job 8 · Job 4 เลิกใช้) · **Job 11 / `10_blank_plant.sql` = ฐานเดียว** (`thai_summit_2` = หยุด)
- 🔴 **ถอยการรวมฐาน (Job 12 `undo`) หลังรัน Job 8 แล้ว = ต้องรัน Job 8 `rollback` ก่อน** (ของกรุ๊ปผูกตาราง DR · undo ไม่ใช้ cascade จะล้มทั้งก้อน)

## ▶️ ทำต่อจากตรงนี้ (ส่งต่องาน 10/12/2026 · user ย้ายเครื่อง)
- **สถานะ:** หลังบ้านขั้น A + B + B+ + B++ เขียนครบ · **ยังไม่รันบน INET สักไฟล์** (user 09/12 "ทำหลังบ้านให้พร้อมก่อน") · งานทั้งหมดอยู่ `main` แล้ว
  · Job 8 (`inet/stack/openshift/db-setup-job/8-group-plant-scope.yaml`) ตรึง commit `21f197fc` · sha256 21 ไฟล์ (11/12 · เพิ่มขั้น C) · แก้ไฟล์ SQL ใดๆ = ต้องอัปเดต REF + sha256 ใน Job 8 ด้วย
  · ฝั่ง Supabase เดิม: รันแล้วอย่างเดียวคือ `supabase/migrations/20261210d_lpa_mgmt_scan_revoke_main.sql` (MAIN · ตรวจผลแล้ว)
- **คิวถัดไป (เรียงตามที่ตกลง):**
  1. ✅ 11/12 ซ่อนส่วนตั้งค่า Telegram ใน `/notification-config` เมื่อ `IS_GROUP` — `TG_ON = !IS_GROUP` ใน `NotificationConfig.jsx`:
     ไม่วาดช่อง Bot Token · ส่วนห้อง · ชิปห้องรายเรื่อง · ไม่ยิง `telegram_channels`/`bot_token_status` · แถบ info บอก "แจ้งในแอปเท่านั้น" ·
     ข้อความที่อ้าง Telegram เปลี่ยนตาม · ระบบเดิมเหมือนเดิม (ด่านใน `appPlatformGate.test.mjs`)
  2. ✅ 11/12 ขั้น C — ไฟล์ `20261211a_grp_org_tree_scope_main.sql` + เทส PGlite ✅ · รอรันบน INET (อยู่ใน Job 8 แล้ว) · §ขั้น C ข้างล่าง
  2.5 **ขั้น E ร่างแล้ว 11/12 → `docs/GROUP-ADMIN-DESIGN.md` · รอ user เคาะ D1–D6 ก่อนลงโค้ด (เริ่มที่ E1)**
  3. ✅ **รันแล้ว 17/12** (ลบ subscription ที่ติดมา 55 แถว · ลายนิ้วมือกุญแจ c2618fee6fe9 · Job ทับ PGPORT=5002 เพราะ PgBouncer ไม่รับ PGOPTIONS) ก่อนเปิด push บน INET: VAPID คู่ใหม่ + ล้าง `push_subscriptions` ที่ copy มา — **Job 9** `inet/stack/openshift/db-setup-job/9-push-reset.yaml`
     (initContainer node สร้างกุญแจด้วย `inet/stack/plainpg/vapid-keygen.mjs` ลง emptyDir หน่วยความจำ → psql ส่งทาง `PGOPTIONS` → `09_push_reset_main.sql` ·
     กุญแจลับไม่อยู่ใน git/log · log เก็บแค่ลายนิ้วมือ sha256 ใน `archive.grp_push_reset_log` · รันซ้ำ = ข้าม · หมุนใหม่ = `VAPID_FORCE=yes` · ไม่มีไฟล์ย้อนโดยตั้งใจ ·
     หลังรัน restart `esm-functions` (send-push จำกุญแจ ≤10 นาที) · คนที่เปิดแจ้งเตือนไว้ เบราว์เซอร์สมัครใหม่เองตอนเปิดแอป (`utils/webpush.js`) ·
     เทส `inet/stack/plainpg/tests/test-push-reset.mjs` (PGlite) · ⚠️ push ยังไม่เด้งจนกว่าจะชี้ URL ใน trigger (Job 6 ตัดไว้) ไปบริการบน INET = งานวันย้าย
  4. copy ไฟล์ storage → INET + ตั้ง backup
  5. นอกโค้ด (§5): โควต้า INET · พอร์ตตรง 5002 (storage/realtime) · ✅ 16/12 build `esm-functions` ใหม่ (+ เติม MAIN_URL ที่ esm-dr-functions · ฟังก์ชัน DR 3 ตัวบันทึกผ่าน) · apply `esm-stack.yaml` → ขั้น D นำร่อง
  6. cron — **Job 10** `db-setup-job/10-cron.yaml` · 17/12 ✅ ล้าง token Telegram แล้ว · INET ตั้งงาน SQL 15 ตัวไว้เองแล้ว (pg_cron อยู่ฐาน `postgres`) ⇒ Job เขียนใหม่เติมแค่ HTTP 14 ตัว · ✅ รอบ 2 ผ่าน (14 + เดิม 15 = 29 งาน · เครื่อง DB เรียกประตูทั้ง 2 ได้ 200) · ⏳ ยังไม่ได้ยืนยันว่าฟังก์ชันที่ cron ยิงตอบสำเร็จ · 📄 inet-migration §12.2
- **ข้อจำกัดที่ตั้งใจ:** ตารางตั้งค่าแถวเดียว (`id=1`) ไม่แยกโรงงาน — โรงงาน 2 ใช้ค่าของโรงงานเดิม (หมายเหตุหัวไฟล์ `20261210g`)
- **วิธีทดสอบ:** `node scripts/run-tests.mjs` (ทั้งโปรเจค) · ฐานจำลอง PGlite: copy `inet/migrations/group/tests/test-grp.mjs` ไปโฟลเดอร์ที่มี `@electric-sql/pglite` แล้ว `node test-grp.mjs <repo>/inet/migrations/group` (ล่าสุดผ่าน 144) · ด่าน edge `src/utils/__tests__/grpEdgeBlocks.test.mjs` (17 · บล็อก `GRP_MODE` ทุกฟังก์ชันต้องเหมือนกัน · ไม่ตั้ง env = ไม่มีผล)
- **กฎที่ยังมีผล:** migration กรุ๊ปห้ามลง Supabase · ห้ามปิด RLS/ต่อฐานด้วย superuser · Supabase เดิมอ่านอย่างเดียวผ่าน MCP (ส่ง SQL เต็ม + ระบุ MAIN/Product DB) · ห้ามกด Restore ในหน้า Backups ของ Supabase · ข้อมูลบน INET = สำเนา ห้ามใช้จริงก่อนวันย้าย · งดอัปเดตระบบ (deploy freeze) 12/12 17:30 → เย็น 14/12 · ค้างจาก user: reset รหัสฐานข้อมูลบน Supabase ทั้ง 2 โปรเจค (หลัง 17:30) + ถาม INET ว่าใครเข้าเครื่อง 192.168.200.1 ได้บ้าง

## 1. เป้าหมาย + ทำไม

- **เป้า:** เว็บบน INET เป็นระบบเดียวของทั้งกรุ๊ป — แต่ละโรงงานเห็น/แก้เฉพาะของตัวเอง ·
  คนที่ถือกิ่งสูงกว่า (ผจก.บริษัท · director SPG เช่น AMF 7 บริษัท) เห็นทุกโรงงานใต้กิ่งตัวเองบนจอเดียว
- **ทำไมระบบเดียว ไม่แยกฐานต่อโรงงาน:** director ต้องเจาะลงถึงไลน์ได้ · คนข้ามโรงงานใช้บัญชีเดียว ·
  สูตร KPI ชุดเดียว (`oee.js`) — แยกฐาน = ต้อง ETL รวมยอด + สูตรเพี้ยนต่างฐาน (§7.3 ของเอกสารออกแบบ)
- **เป้าแรก (การตัดสินของผู้ทำ · user แก้ได้):** นำร่องให้โรงงานที่ 2 ลงงานจริงได้ ⇒ **ความปลอดภัย/การแยกข้อมูลมาก่อนความเร็ว**

## 2. เงื่อนไขบังคับ (user 07/12)

- 🔴 **ระบบเดิม (Render + GitHub + Supabase) ต้องไม่เปลี่ยนเลย**
- 🔴 โค้ดกรุ๊ปอยู่ใน `main` แต่ทำงานเฉพาะ build ที่ `IS_GROUP` (`src/appPlatform.js`) — Render ไม่ส่ง `VITE_ESM_PLATFORM`
- 🔴 migration ของกรุ๊ปอยู่ **`inet/migrations/group/`** ลงเฉพาะฐาน INET (ผ่าน Job ดึงไฟล์จาก GitHub) — **ห้ามลง Supabase**
- 🔴 ทุกจุด: **อ่านของใหม่ก่อน ไม่มีให้ถอยไปของเดิม** · ตัวตัดสินสิทธิ์จริง = RLS ฝั่ง DB ไม่ใช่การซ่อนบนจอ
- ข้อมูลบน INET = สำเนา TSAT P4 ⇒ เป็น "โรงงานที่ 1" ของระบบกรุ๊ป · ยังห้ามใช้เป็นของจริงจนถึงวันย้าย
- copy ฐานจาก Supabase มาใหม่ = migration กรุ๊ปหาย ⇒ **ทุกไฟล์ใน `inet/migrations/group/` ต้องรันซ้ำได้ไม่พัง**

## 3. ทางที่พิจารณา (เรื่องกั้นไม่ให้กระทบระบบเดิม)

| | เลือก? | เหตุผล |
|---|---|---|
| **ก. สวิตช์ใน `main` (`appPlatform`)** | ✅ user เลือก 07/12 | โค้ดชุดเดียว · INET ได้ของใหม่จากทุก session · วันขึ้นทั้งกรุ๊ป = เปลี่ยนสวิตช์ |
| ข. branch `group` แยกให้ INET build | ❌ | Render เสี่ยงศูนย์ แต่ `main` เปลี่ยนวันละหลายสิบ commit ⇒ ชนตลอด · รวมทีหลังเป็นก้อนใหญ่เสี่ยงสูง |
| ค. แยกฐาน/เว็บต่อโรงงาน + ETL รวมยอด | ❌ | ขัดเป้า (director เจาะลงไม่ได้ · หลายบัญชี · สูตรเพี้ยน) — ใช้ได้แค่เป็น sandbox ชั่วคราว |

## 4. แผน (แต่ละขั้นย้อนกลับได้ · ลงเฉพาะ INET) — ลำดับใหม่ A→B→C→D (user 07/12 "เอาลำดับใหม่ ลุยเลย")

> 🔴 **การเห็นโรงงาน มาจาก "โหนดในผังที่คนนั้นถูกผูก" เท่านั้น — ไม่ใช่ role** (user 07/12 แก้ตัวอย่างที่ผิด:
> *"qa manager เห็นทุกโรงงาน ไม่ถูก"*) · ค่าเริ่มต้น = **โรงงานบ้านโรงงานเดียว** ·
> เห็นหลายโรงงานได้เฉพาะคนที่ถูกผูกไว้ที่โหนดบริษัท/SPG ชัดๆ (เช่น director AMF ผูกที่โหนด SPG ⇒ เห็น 7 บริษัทใต้กิ่ง)
> · role ยังเป็น "ชุดสิทธิ์ใช้ระบบ" ตามเดิม (กดปุ่มอะไรได้) **ไม่ขยายกิ่งที่เห็น**

### ขั้น 0 — สวิตช์ + ที่วาง migration + ด่าน ✅ 07/12
- `src/appPlatform.js` (`PLATFORM`/`IS_GROUP`) · Dockerfile `ARG VITE_ESM_PLATFORM` · BuildConfig `esm-web` ส่ง `group`
- ด่าน `src/utils/__tests__/appPlatformGate.test.mjs`: Render ไม่ส่งค่า · อ่านค่าที่ไฟล์เดียว · migration กรุ๊ปห้ามอยู่ `supabase/migrations`

### ขั้น A — ปิด DR anon (บน INET) · โค้ด+ไฟล์ ✅ 07/12 · ⛔ 22/12 แทนด้วย `20261223a` (ฐานรวม · หัวเอกสาร §ฐานเดียว)
- **ทางลัดเฉพาะ INET:** Main/DR ใช้ `JWT_SECRET` เดียวกัน ⇒ ใน `IS_GROUP` `supabaseDR` ส่ง access token ของผู้ใช้ที่ login ฝั่ง Main
  (`accessToken` ใน `src/supabaseClient.js` · กิ่งเท็จ = `{}` ตัวเลือกเดิมเป๊ะ · มีด่านใน `appPlatformGate`)
- **ไม่ต้องแก้ policy สักตัว** (วัด Supabase DR 07/12: RLS ครบ 197/197 · authenticated มีสิทธิ์ตารางเท่า anon ·
  policy `TO public` 152 + `TO anon,authenticated` 74) ⇒ แค่ถอนสิทธิ์ anon:
  `inet/migrations/group/20261207_dr_close_anon_dr.sql` (สำรองสิทธิ์ลง `archive.grp_dr_anon_grants_backup` ก่อน · รันซ้ำได้ ·
  ด่าน `current_database()='thai_summit_2'`) · ย้อน = `…rollback.sql`
- 🔴 **ลำดับบน INET:** build `esm-web` แบบ `group` ให้เสร็จ **ก่อน** รันไฟล์ปิด anon — build เก่าส่ง anon = เว็บ INET อ่าน DR ไม่ได้ทันที
- ยังเหลือ: storage ฝั่ง DR (bucket policy ของ anon) · เครื่องภายนอก (Node-RED/edge ingest) ที่ใช้ anon key ต้องมี key ของตัวเอง
- ⚠️ ใช้ไม่ได้กับ Supabase เดิม (คนละ secret ต่อ project) — สอดคล้องกับเงื่อนไข "ไม่แตะของเดิม"

### ขั้น B — คอลัมน์โรงงาน + RLS ตามกิ่งผัง (+ claim ใน JWT)
**ไฟล์ SQL ✅ 08/12 · ผ่านเทส PGlite 30 ข้อ (`inet/migrations/group/tests/test-grp.mjs`) · รอรันบน INET (หลัง login ได้)**

> 🔴 **แก้ได้ = เฉพาะโรงงานที่โหนดอยู่ "ในโรงงาน"** — ผูกเหนือโรงงาน (บริษัท/SPG · ระดับเหนือ GM) = **ดูอย่างเดียว**
> (user 08/12: *"ระดับสูงกว่า GM ขึ้นไป คงดูอย่างเดียวไม่แก้อะไร"*) · แก้ข้ามโรงงานได้เฉพาะมอบหมาย (`org_assignments`) ที่โหนดในโรงงานนั้น

| ไฟล์ (`inet/migrations/group/`) | ฐาน | ทำอะไร |
|---|---|---|
| `20261208a_grp_core_both.sql` | ทั้ง 2 | schema `grp` · ตัวอ่านบัตร `grp.see()/write()/home()` · `grp.default_plant()` · โรงงานเดิม = TSAT-P4 `…2140` (`grp.settings`) |
| `20261208b_grp_claims_main.sql` | Main | ไต่ผัง `grp.plant_of/plants_under` · `grp.compute(profile)` · hook `grp.access_token_hook` · บัญชีเดิมไม่ผูกโหนด = คน P4 (`grp.profile_home` ครั้งเดียว) · ด่านแก้ผัง/มอบหมาย |
| `20261208c_grp_plant_scope_both.sql` | ทั้ง 2 | ทุกตาราง public ที่เปิด RLS: คอลัมน์ `plant_node_id` + ด่าน AS RESTRICTIVE 4 ตัว · ทะเบียนกลาง (`grp.shared_tables`) แก้ได้เฉพาะ `grp.is_central()` · วิว = security_invoker |
| `20261208_grp_plant_scope.rollback_both.sql` | ทั้ง 2 | ถอดด่าน `grp_*` ทั้งหมด · คืนวิวเฉพาะตัวที่เปลี่ยน · คงคอลัมน์ไว้ |

- **บัตรผ่าน** = claim `grp` ใน JWT `{v, home, see[], write[]}` · GoTrue ใส่ตอน login ผ่าน hook · DR อ่านบัตรใบเดียวกัน (secret เดียวกัน)
  · hook พัง = ใส่ `err` + see ว่าง **ไม่ทำ login ล่ม** · บัตรอายุ 1 ชม. ⇒ ย้ายโหนด/มอบหมายใหม่ มีผลเมื่อ token ต่ออายุ
- **ไม่มีบัตร** (service_role · cron · token เก่าก่อนเปิด hook) ⇒ เห็น/แก้ผ่าน RLS ไม่ได้ (service_role ข้าม RLS อยู่แล้ว) · แถวใหม่ = P4
- **ไม่แก้ policy เดิมสักตัว** — ด่านโรงงานซ้อนเป็น AS RESTRICTIVE · ตารางใหม่ในอนาคต: `select grp.scope_table('public.x')`
- **ลำดับบน INET:** a → b (Main) → a → c (DR) → c (Main) → **09a ทั้ง 2 ฐาน (ขั้น B+)** → เปิด env hook ใน esm-auth (บรรทัด comment ใน `esm-stack.yaml`) → login ใหม่
- 🔴 **ช่องที่ยังรั่ว ต้องไล่ก่อนนำร่อง (ขั้น D):** ฟังก์ชัน SECURITY DEFINER (RPC rollup ฯลฯ — วิ่งด้วยสิทธิ์เจ้าของ ข้ามด่าน) ·
  materialized view · edge function ที่ใช้ service_role ทำงานแทนคนโรงงาน 2 (แถวจะลง P4) · storage bucket ·
  unique index ที่หมายถึง "ไม่ซ้ำในโรงงาน" (เช่นชื่อไลน์) ต้องเติม `plant_node_id` · แจ้งเตือนข้ามโรงงาน

### ขั้น B+ — ทะเบียนช่องรั่ว (สำรวจจากฐานจริงแบบอ่านอย่างเดียว 09/12 · ฐาน INET = สำเนาโครงเดียวกัน)
> user 09/12: *"ทำหลังบ้านให้พร้อมก่อน ค่อยขอ INET และให้โรงอื่นทดลอง"* ⇒ ปิดรายการนี้ให้ครบก่อนขั้น D · ยังไม่เปิดให้โรงงานอื่นทดลอง

| ช่องรั่ว | Main | DR | ทางปิด (สถานะ) |
|---|---|---|---|
| ฟังก์ชัน SECURITY DEFINER ที่ client เรียกได้ | 120 / 136 | 28 / 30 | 🟡 **ไฟล์ `20261209a_grp_definer_both.sql` + เทส PGlite ✅ 09/12 · รอรันบน INET** — ย้ายเจ้าของไป role `grp_definer` (ไม่ข้าม RLS · ผ่าน policy เดิมด้วย permissive `grp_definer_all` = `true` ซึ่ง Postgres พับ OR ทิ้ง ⇒ policy เดิมไม่ถูกประเมิน ไม่วน) ⇒ ด่านโรงงานบังคับทุกครั้ง · ระบบเรียก (ไม่มีผู้ใช้/service_role) = `grp.is_system()` ผ่าน · จำลองกับฐานจริง: Main ย้าย 79 · คงเดิม 46 (ตัวช่วยสิทธิ์) + 11 (แตะ auth.users/net) · DR ย้าย 25 · คงเดิม 4 + 1 · **ต้องไล่มือ 7 ตัว (Main · คืนแถว+แตะ schema ระบบ):** `get_auth_users` `fn_profile_ref_blockers` `fn_profile_reassign_refs` `fn_home_position_scan` `fn_lpa_mgmt_scan` `fn_lpa_missed_scan` `fn_shift_schedule_scan` · กองตัวช่วยที่ยังวิ่งทั้งฐาน (งานระบบ): `fn_skill_exp_rebuild` `fn_weekly_skill_update` `fn_daily_skill_farm` · เลข running `mtn_assign_mo_no/pr_no` `su_next_doc_no` = ไปรวมข้อ unique index · เดิม: ① ตัวช่วยใน policy (คืน boolean/text · อ่านแค่สิทธิ์ของคนเรียก) = ไม่รั่ว คงเดิม ② ตัวคืนแถว/ยอดรวม (`*_rollup` · `pm_usage_daily*` · `mtn_orders_by_machine` · `esm_benefits_rollup` · `push_coverage` · `notif_rule_reach` · `list_mention_users` · `get_auth_users` …) = **รั่วข้ามโรงงาน** ③ ตัวเขียนที่รับ id จาก client (`su_*` · `wf_*` · `act02_*` · `mtn_stock_move` · `pm_issue_spares` …) = แก้แถวโรงงานอื่นได้ถ้ารู้ id · แถวที่ INSERT ใหม่ไม่รั่ว (ค่า default อ่านบัตรคนเรียกได้แม้อยู่ใน DEFINER) |
| materialized view | 0 | 0 | ✅ ไม่มี |
| วิว | 4 | 8 | ✅ ขั้น B เปลี่ยนเป็น security_invoker แล้ว |
| unique index ที่ไม่ใช่ pk | 133 | 82 | 🟡 **10c + เว็บ (เทส ✅ · รอรัน)** — แปลง 59 + 48 ตัวเป็น (plant_node_id, …) · upsert ของเว็บ INET เติม plant_node_id ใน on_conflict ที่ `guardedFetch` · ฟังก์ชัน DB ที่ `on conflict` ชี้ = แก้ให้ (Main `su_import` · DR `fn_child_lot_register_inflow`) · เลข running = ตัวนับร่วม ไม่ชนแค่เลขกระโดด |
| storage bucket | 20 (public 14) | 6 (public 5) | 🟡 10/12 `20261210e` (เทส ✅ · รอรัน) — ทะเบียนโรงงานของไฟล์ + ด่าน RESTRICTIVE บน storage.objects: ลิสต์/อ่านผ่าน API = โรงงานที่เห็น · ทับ/ลบ = โรงงานที่แก้ได้ · ไม่ต้องแก้ path/จอ · ⚠️ ลิงก์ public ตรงยังเปิดได้ทุกคนที่มีลิงก์ (เหมือนเดิม) |
| edge function ที่เขียนด้วย service_role | 23 / 30 | — | 🟡 10/12 (env `GRP_MODE=1` เท่านั้น · รอรัน) — user admin 3 ตัว (`create-user` ลง profile โรงงานคนสร้าง · `delete-user`/`reset-user-password` เฉพาะบัญชีโรงงานตัวเอง) · `integration-admin`/`energy-meter-admin` = เฉพาะคนโรงงานเดิม (`GRP_LEGACY_PLANT`) · ตัวส่งแจ้งเตือน 5 ตัวแนบ header `x-esm-plant` · งานสแกน 11 ตัววนรายโรงงาน (`grpScan` · `GRP_PLANTS`) · แถวที่ edge INSERT ลงโรงงานตาม header (10d) · `sync-station-output` = งานสแกนตัวที่ 12 · `spc-equip-scan` = ตัวที่ 13 (11/12 · สรุป SPC อุปกรณ์รายวัน) · ตัวรับเข้า `ingest-energy`/`ingest-demand-mail` รันใต้ "โรงงานของต้นทาง/token" (secret กลาง `INGEST_SECRET` = โรงงานเดิม) · `demand-mail-file` หาแถวด้วยบัตรผู้ใช้ · `telegram-webhook` ปิด (410) · ไม่ต้องแก้: `askbot-ai`/`cfo-bill-ocr` (บัตรผู้ใช้) · `send-push` (รายผู้ใช้) · `cleanup-orphan-photos` (ต้องมองทุกโรงงาน ไม่งั้นลบรูปที่โรงงานอื่นใช้) |
| cron | 15 | 13 | 🟡 งานในฐาน: ตัววน `grp.run_per_plant('public.fn_x(…)')` พร้อม (10a · เทส ✅) · ตอนเปิด cron บน INET ให้เรียกผ่านตัวนี้ทุกงานที่อ่านข้อมูลโรงงาน · งานสแกนที่เป็น edge function = วนเองใน `grpScan` (cron ยิงครั้งเดียวพอ) |
| แจ้งเตือนข้ามโรงงาน | `notify_recipients` | — | 🟡 10a+10b + ตัวส่ง 5 ตัว (เทส ✅ · รอรัน) — trigger ตัดผู้รับคนละโรงงานกับ header `x-esm-plant` (service_role เท่านั้น) — ฐานติด `plant_node_id` ใน body ของ net.http_post ทุกตัว (Main 7 ตัว) · edge ส่ง `p_plant` เมื่อ env `GRP_MODE=1` · ตัวกรองอยู่ overload `notify_recipients(…, p_plant)` · แถว notifications ลงโรงงานของผู้รับ (trigger) |
| ฟังก์ชัน DR ชี้ Main ตายตัว (401 บน INET) | — | 4 ตัว | ✅ 09/12 อ่าน `MAIN_URL`/`MAIN_ANON_KEY` จาก env (INET ตั้งใน `esm-dr-functions` · Supabase ไม่ตั้ง = ค่าเดิม) |

### ขั้น B++ — ไล่มือ + งานระบบวนรายโรงงาน + แจ้งเตือนไม่ข้ามโรงงาน (10/12 · ไฟล์ `20261210a` ทั้ง 2 ฐาน · `20261210b` Main · ยังไม่รัน)
- **ไล่มือ 7 ตัว (Main):** `get_auth_users` → เห็นเฉพาะบัญชีที่ profile อยู่โรงงานที่ตัวเองเห็น (บัญชีค้างไม่มี profile = ของโรงงานเดิม) ·
  `fn_profile_reassign_refs` → ห้ามโอนประวัติไปบัญชีคนละโรงงาน · `fn_profile_ref_blockers` = เรียกได้เฉพาะ service_role (นับแถวของบัญชีเดียว) ไม่แก้ ·
  ตัวสแกน 4 ตัว (`fn_home_position_scan` `fn_lpa_mgmt_scan` `fn_lpa_missed_scan` `fn_shift_schedule_scan`) ติดแค่ `net.` ⇒ ให้ grp_definer ใช้ net แล้วย้ายเจ้าของ (DR ไม่มี pg_net = ข้าม) ·
  `fn_lpa_mgmt_scan` บน INET ถอดสิทธิ์ anon/authenticated (บน Supabase เดิมปิดแล้วด้วย `supabase/migrations/20261210d_lpa_mgmt_scan_revoke_main.sql` · user สั่ง 10/12)
- **แก้เนื้อฟังก์ชัน = เก็บ `pg_get_functiondef` เดิมใน `grp.fn_backup` ก่อนเสมอ** (คีย์ fn+kind) · ย้อน = `20261210_grp_system_jobs.rollback_both.sql` สั่ง definition เดิมกลับ
- **งานระบบวนรายโรงงาน:** `grp.run_per_plant(call)` ตั้งบัตรชั่วคราวของแต่ละโรงงาน (`grp.as_plant` · role authenticated ⇒ `is_system()` = false) แล้วเรียกฟังก์ชัน ·
  โรงงานที่วน = `grp.active_plants()` (Main = โหนด plant ในผัง · DR = โรงงานที่มีเครื่องจักร ∪ โรงงานเดิม) · ผู้ใช้เรียกไม่ได้ · ฟังก์ชันที่ไม่ใช่ของ grp_definer = เตือน (ข้าม RLS)
- **แจ้งเตือน:** body ของ `net.http_post` ทุกตัวติด `'plant_node_id', grp.home()` (ไม่มีบัตร = null = ทุกโรงงานเหมือนเดิม) ·
  `send-event-notification` (env `GRP_MODE=1` เท่านั้น · Supabase ไม่ตั้ง = โค้ดเดิมเป๊ะ): โรงงาน = token ผู้เรียก (ตรวจกับ auth → profile) ชนะ ถอยไป body ·
  ส่ง `p_plant` ให้ overload `notify_recipients(…,uuid)` / `qa_line_recipients(…,uuid)` (เรียกได้เฉพาะ service_role) · หาไลน์ด้วยชื่อ = กรองโรงงานด้วย
  · ⚠️ ข้อจำกัดนำร่อง: director ที่ผูกเหนือโรงงาน profile อยู่แถวโรงงานเดิม ⇒ ได้แจ้งเตือนของโรงงานเดิมเท่านั้น
  · **ตัวส่งเลือกผู้รับตาม role ทั้งฐาน ⇒ ตัดที่ DB ที่เดียว:** ตัวส่ง 5 ตัว (`send-notification` `send-mtn-notification` `send-store-notification`
    `send-cqi15-notification` `send-event-notification`) ครอบ handler ด้วย `grpServe` + client `grpClient` (บล็อกเดียวกันทุกไฟล์ · inline เพราะ deploy ทีละไฟล์)
    ⇒ ทุกคำขอเข้าฐานของรอบนั้นแนบ `x-esm-plant` = โรงงานของคนกด → `body.plant_node_id` → `GRP_LEGACY_PLANT` ·
    trigger `grp_stamp_recipient` (10b): บัตร service_role + ผู้รับคนละโรงงานกับ header = **ไม่เขียนแถวนั้น** · ไม่มี header = ถือเป็นโรงงานเดิม (fail-closed) ·
    คน login เขียนเอง/งานในฐาน = ไม่เข้าข้อนี้ · ⚠️ **ตัวสแกน cron 11 ตัวยังไม่แนบ header ⇒ แจ้งเตือนจากสแกนถึงแค่คนโรงงานเดิม** (นำร่องรับได้ · ทำตอนวนรายโรงงาน)
- **edge ทำแทนคน (GRP_MODE เท่านั้น):** `create-user` = profile ใหม่ลงโรงงานของคนสร้าง (คนสร้างไม่มีโรงงาน = 403) · `delete-user`/`reset-user-password` =
  คนเรียก·บัญชีเป้าหมาย·บัญชีรับโอน ต้องโรงงานเดียวกัน · `integration-admin`/`energy-meter-admin` (DR) = เฉพาะคนโรงงานเดิม เพราะทะเบียนยังไม่แยกโรงงาน ·
  env: `GRP_MODE` + `GRP_LEGACY_PLANT` ใส่ทั้ง `esm-functions` และ `esm-dr-functions` (บรรทัด comment ใน esm-stack.yaml)
- **ห้ามซ้ำภายในโรงงาน (`20261210c` ทั้ง 2 ฐาน):** ทะเบียนเดียว `PLANT_UNIQUE` ใน `src/utils/grpPlantUnique.js` = VALUES ใน SQL (ด่าน `grpPlantUnique.test.mjs`) ·
  คัด = unique ที่ไม่ใช่ pk บนตารางแยกโรงงาน ที่ไม่มีคอลัมน์ uuid/FK (มี = แม่อยู่โรงงานเดียวอยู่แล้ว ไม่ต้องแปลง) ·
  **ไม่แปลง (ตั้งใจ):** push endpoint · Telegram update_id · token/message_id อีเมล · index ที่ FK ชี้ (`doc_forms.doc_key` · DR `dr_products`/`lot_post_configs.mat_no` = ยังชนข้ามโรงงาน · ต้องรื้อ FK เป็นงานแยก) · ตารางทะเบียนกลาง
  · 🔴 **upsert ที่ชี้ index ในรายการต้องเติม `plant_node_id` ใน on_conflict ไม่งั้น 42P10 (ไม่เขียนทั้งก้อน)** — เว็บ INET ทำที่ `guardedFetch` (IS_GROUP เท่านั้น · ระบบเดิม = ตัวเดิมเป๊ะ) ·
    ฟังก์ชัน DB แก้ให้ (เก็บของเดิมใน `grp.fn_backup` kind `conflict`) · edge function: `qa-fme-scan` upsert `qa_fme_obligations` (เดิมเขียนไว้ว่าไม่มี = ผิด · แก้ 10/12) ⇒ เติมใน `GRP_PLANT_CONFLICT` ของบล็อก `grpScan` · ด่าน `grpEdgeBlocks.test.mjs` จับ upsert ใหม่ที่ชี้ unique รายโรงงานในทุก edge function
  · เลข running (`mtn_assign_mo_no/pr_no` · `su_next_doc_no`) ใช้ตัวนับ/ค่าสูงสุดทั้งฐาน (เจ้าของเดิม ข้าม RLS) ⇒ ไม่ชน แต่เลขของแต่ละโรงงานกระโดด (ยอมรับช่วงนำร่อง)
  · lot-post (`lot_post_accumulations` pk = mat_no) ยังชนข้ามโรงงาน = งานแยก
  · rollback: ข้อมูลซ้ำข้ามโรงงานแล้ว = คืน index นั้นไม่ได้ (ข้าม + warning ไม่ล้มทั้งก้อน)
- **งานสแกนวนรายโรงงาน (edge · GRP_MODE เท่านั้น):** 11 ตัว (`daily-4m-summary` `downtime-open-scan` `downtime-qa-hold-scan` `kanban-round-scan` `mtn-daily-summary`
  `mtn-pr-weekly` `pm-daily-scan` `pm-plan-reminder` `qa-fme-scan` `shipping-phase-scan` `store-daily-scan`) ครอบ handler ด้วย `grpScan` (บล็อกเดียวกันทุกไฟล์ · ด่านเทียบสำเนา) ·
  cron ยิงครั้งเดียว → วนทีละโรงงานใน `GRP_PLANTS` (ไม่ตั้ง = `GRP_LEGACY_PLANT` · body ระบุ `plant_node_id` = รอบเดียว) · รอบไหนล้ม = ตอบ 500 ทั้งงาน ·
  รอบของโรงงาน P: คำขอ /rest/v1/<ตาราง> ที่มีคอลัมน์ `plant_node_id` (อ่านจาก OpenAPI ของฐานนั้น · อ่านไม่ได้ = ล้มรอบ ไม่ปล่อยอ่านข้ามโรงงาน) ถูกเติม `plant_node_id=eq.P`
  (GET/PATCH/DELETE · INSERT ใช้ค่า default ผ่าน 10d) · ทุกคำขอแนบ `x-esm-plant` · เรียกตัวส่ง = ใส่ `plant_node_id` ใน body ·
  **view ที่ไม่มีคอลัมน์โรงงาน (`GRP_RLS_VIEWS`: `v_kanban_round_due` `v_store_abnormal`)** = อ่านด้วยบัตรชั่วคราวของโรงงานนั้น (เซ็นด้วย `JWT_SECRET` ของ pod ·
  role authenticated · `grp.see=[P]` · `write=[]` · ไม่มี sub · 5 นาที) ⇒ view เป็น security_invoker (08c) ⇒ ด่านโรงงานของตารางใต้ view กรองให้ (ยอดรวม/รายการคิดในโรงงานเดียว) ·
  ไม่มี `JWT_SECRET` = ล้มรอบ · view ใหม่ที่งานสแกนอ่านและไม่มีคอลัมน์โรงงาน ⇒ **ต้องเติมชื่อใน `GRP_RLS_VIEWS` ทุกสำเนา** (ไม่เติม = service key อ่านทั้งก้อน = ข้ามโรงงาน) · Telegram ของงานสแกนส่ง 1 ข้อความต่อโรงงาน
- **แถวที่ edge (service key) เขียนลงโรงงานของรอบนั้น (`20261210d` ทั้ง 2 ฐาน):** `grp.default_plant()` = บัตรผู้ใช้ → home · service_role + header `x-esm-plant` (uuid) → โรงงานนั้น ·
  อื่นๆ → โรงงานเดิมเหมือนเดิม · คน login ส่ง header เองไม่มีผล · ของเดิมเก็บใน `grp.fn_backup` kind `service_plant` (rollback 10a ไม่แตะ)
- **🔴 URL ตัวส่งของ Supabase ฝังตายตัวใน 7 งานสแกน (แก้ 10/12 · มีผลทุกที่):** เดิม `'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1/…'` + anon key จริง ⇒ ถ้างานสแกนรันบน INET
  = **ข้อมูลฐานสำเนาเด้งแจ้งเตือนถึงคนใช้ระบบจริง** · ตอนนี้อ่าน `MAIN_URL`/`MAIN_ANON_KEY` ก่อน (Supabase ไม่ตั้ง = ค่าเดิมเป๊ะ · INET ตั้งทั้ง 2 deployment) · ด่านห้ามฝังใหม่
- **คีย์อ่าน DR ฝั่ง server (`DR_ANON_KEY`) บน INET = SERVICE_ROLE_KEY** — Job 4 ปิด anon ของ DR ⇒ ใช้ anon = mtn-daily-summary/qa-fme-scan/telegram-webhook/sync-station-output อ่าน DR ไม่ได้ (คีย์อยู่ใน pod เท่านั้น)
- **ไฟล์ storage แยกโรงงาน (`20261210e` ทั้ง 2 ฐาน):** ทะเบียน `grp.storage_object_plant` (id ไฟล์ → โรงงาน) · trigger **ก่อน** INSERT ลงโรงงาน = `grp.default_plant()` ของคนอัปโหลด
  (ต้องก่อน + `grp.object_plant()` ต้อง volatile — storage-api ใช้ `insert … returning` ซึ่งเช็ค policy อ่านในคำสั่งเดียวกัน · เคยพังใน PGlite) · ลบไฟล์ = trigger หลัง DELETE ลบทะเบียน ·
  ไฟล์เดิมก่อนรัน = โรงงานเดิม · ด่าน RESTRICTIVE 3 ตัว (อ่าน/แก้/ลบ) ซ้อนบน policy เดิม · อัปโหลดใหม่ไม่จำกัด (ลงโรงงานตัวเองเสมอ) ·
  ⚠️ bucket public เปิดด้วยลิงก์ตรง ไม่ผ่าน RLS = เหมือนเดิม (กันได้แค่ลิสต์/ทับ/ลบ) · ยังไม่มี storage.objects (container ยังไม่ขึ้น) = ข้าม + รันซ้ำทีหลังได้
- **🚫 INET ไม่ใช้ Telegram (user 10/12 · Supabase เดิมยังส่งเหมือนเดิม) — ปิด 3 ชั้น:**
  ① edge 9 ไฟล์ที่ยิง `api.telegram.org` มีบล็อกตัด (`GRP_MODE=1` เท่านั้น · ตอบ 403 แบบ Telegram ⇒ โค้ดเดิมถือว่าส่งไม่สำเร็จ แจ้งเตือนในแอปเดินต่อ) ·
  `telegram-webhook` ตอบ 410 ทั้งตัว (บน INET ไม่มี `TELEGRAM_WEBHOOK_SECRET` = เดิมใครก็ยิง update ปลอมเข้ามาเขียนฐานได้) · ด่าน `grpEdgeBlocks.test.mjs`
  (ไฟล์ edge ใหม่ที่ยิง Telegram ไม่มีบล็อก = build ล่ม) ② `20261210f` (Main) ล้าง `notification_settings.bot_token` (ฐานสำเนามี token จริง ⇒ ส่งเข้ากลุ่มจริงได้
  ทั้งที่ไม่ใส่ secret) · ปิดห้อง `telegram_channels` · ถอดสิทธิ์ `set_bot_token(text)` · **ไม่มีไฟล์ย้อนโดยตั้งใจ** ③ `esm-secret.template.yaml` ไม่มีช่อง `TELEGRAM_*` แล้ว
  · ✅ 11/12 ซ่อนส่วนตั้งค่า Telegram บนหน้า `/notification-config` เมื่อ `IS_GROUP` (คิวข้อ 1)
  · ⚠️ `vapid_private_key` (กุญแจ web push จริง) ติดมากับฐานสำเนาด้วย — push ไม่ออกเพราะ Job 6 ตัด URL แล้ว · ก่อนเปิด push บน INET ต้องออกกุญแจใหม่ + ล้าง `push_subscriptions` ของเดิม → **Job 9** (คิวข้อ 3)
- **pk ที่เป็นคีย์ธุรกิจ (`20261210g` ทั้ง 2 ฐาน · ภาค 2 ของ 10c):** 10c แปลงแค่ unique index — ตารางที่ pk เป็นชื่อ/รหัส/วันที่ (37 ตัว · Main 11 · DR 26:
  `station_output_rollup` · `company_calendar` · `customers`/`suppliers` · `energy_*` · `kanban_calc_params` · ตัวนับเลข `mtn_mo_counter`/`mtn_mo_seq`/`mtn_pr_seq` ฯลฯ) ยังห้ามซ้ำทั้งเครือ
  ⇒ โรงงาน 2 ตั้งชื่อซ้ำ = ชนแถวโรงงานเดิม · ออกเลข MO/PR ไม่ได้ (แถวตัวนับเป็นของโรงงานเดิม) · ทำ: pk = (plant_node_id, <เดิม>) · ลงทะเบียน `grp.plant_unique` ร่วมกับ 10c
  (เว็บเติม on_conflict ผ่าน `PLANT_UNIQUE` · edge ผ่าน `GRP_PLANT_CONFLICT` · ฟังก์ชันใน DB แก้ `on conflict` ให้ เก็บของเดิม kind `conflict_pk`)
  · **ไม่แปลง (ตั้งใจ):** ตารางตั้งค่าแถวเดียว `id=1` (`notification_settings` · `qa_fme_config` · `kanban_calc_settings` · `transport_settings` · `dt_alert_config` ฯลฯ — แยกโรงงาน = 2 แถว
    โค้ดที่ `.eq('id',1).maybeSingle()` พัง) ⇒ **โรงงาน 2 ใช้ค่าตั้งของโรงงานเดิม แก้ไม่ได้ (ด่าน RLS) = ข้อจำกัดนำร่อง** · ตัวตนระดับโลก · `su_budgets` (CC ไม่ซ้ำทั้งเครือ)
  · 🔴 ย้อน: `20261210_grp_plant_pkey.rollback_both` **ก่อน** `20261210_grp_plant_unique.rollback_both` (ตัวหลังข้าม pk ที่ค้างได้แล้ว แต่ไม่คืนให้)
- ลำดับ rollback: `20261210_grp_storage_plant.rollback_both` → `20261210_grp_plant_pkey.rollback_both` → `20261210_grp_service_plant.rollback_both` → `20261210_grp_plant_unique.rollback_both` → `20261210_grp_notify.rollback_main` (ถอด env GRP_MODE ก่อน) → `20261210_grp_system_jobs.rollback_both` → `20261209_grp_definer.rollback` → `20261208_grp_plant_scope.rollback`

### ขั้น C — คีย์ขอบเขตแบบ "ชื่อ" ไม่ชนข้ามโรงงาน ✅ ไฟล์+เทส 11/12 · รอรันบน INET
- ปัญหา: `profiles.section`/`sections[]`/`employees.section`/`production_lines.section` เก็บ `'QA'`,`'PD1'` — ทุกโรงงานมี QA
- **วิเคราะห์ใหม่ 11/12 (เปลี่ยนทางจากแผนเดิม "เพิ่มคอลัมน์ id คู่ text"):** ตารางที่เก็บชื่อพวกนี้แยกโรงงานด้วย RLS แล้วตั้งแต่ขั้น B ⇒
  ชื่อจากแถวไม่ปนข้ามโรงงาน · **ตัวที่ชนจริงคือ `org_nodes` ซึ่งอ่านร่วมทั้งกลุ่ม** — จอหาโหนดจากชื่อ (~100+ จุดใน sectionScope/writeScope/ccScope/orgScope
  · `from('org_nodes')` ตรง 24 ไฟล์) ⇒ โหลดผังทั้งเครือ = 'QA' ของ P4/P5 ชนกันเงียบ
- **ทาง:** `20261211a` ด่านอ่าน AS RESTRICTIVE บน `org_nodes` = เห็นเฉพาะ **กิ่งใต้โรงงานใน `grp.see()` + สายหัวเหนือโรงงานนั้น** (`grp.visible_nodes()`)
  · `org_assignments` = เห็นของโหนดในกิ่ง + ของตัวเองเสมอ · งานระบบ (`grp.is_system()`) / service_role = ทั้งผัง · ไม่มีบัตร = ไม่เห็นผัง
  ⇒ ในโรงงานเดียวชื่อหน่วยไม่ชน (เหมือนระบบเดิม) · **โค้ดจอไม่ต้องแก้สักบรรทัด** · ตัวตัดสินอยู่ฝั่ง DB
- **คนดูหลายโรงงาน** (ผูกเหนือโรงงาน = ดูอย่างเดียว): ได้กิ่งทุกโรงงานใต้ตัวเอง ⇒ `sections:['QA']` = QA ทุกโรงงานใต้กิ่ง (ตั้งใจ · ORG-SCALE §7.2)
  · ป้าย "ทั้งโรงงาน" (`PLANT` ใน orgScope) ของคนกลุ่มนี้ = ทุกโรงงานที่เห็น · ไม่แก้ในขั้นนี้
- **พิสูจน์กับผังจริง** (Supabase MAIN อ่านอย่างเดียว 11/12): 116 โหนด = ใต้ TSAT-P4 หรือสายหัวของ P4 ทั้งหมด (หลุดกิ่ง 0) ⇒ คน P4 เห็นผังเท่าเดิม ·
  ท้ายไฟล์มีคอลัมน์ "โหนดหลุดกิ่ง (ควร 0)" ให้เช็คตอนรันจริง
- ไฟล์ต้องรันด้วยผู้ใช้ที่ข้าม RLS ได้ (superuser/bypassrls/เจ้าของ org_nodes · ตรวจเองก่อนทำ) — `grp.visible_nodes()` เป็น DEFINER ที่อ่าน org_nodes เอง
- ย้อน = `20261211_grp_org_tree_scope.rollback_main.sql` (ถอดด่านอ่าน 2 ตัว · ไฟล์ย้อนขั้น B ก็ถอดให้ด้วยเพราะชื่อขึ้นต้น `grp_`)
- ยังไม่ทำ (ไม่จำเป็นต่อการแยกโรงงาน): ย้ายคีย์ text → id ในตารางธุรกรรม · `cost_centers` ยังอ่านทั้งเครือ (รหัส unique ทั้งเครืออยู่แล้ว ·
  ติ๊ก CC โรงงานอื่นให้คนในโรงงาน = หาโหนดไม่เจอ ⇒ ccScope fail-closed + RLS เขียนตีกลับ)

### ขั้น E — ชั้น admin + ค่าตั้งต่อไซต์ (user 11/12 · เคาะครบ 12/12 · E1 ✅ · E2 ✅ · E3 ✅ · E4 ✅ · E5 ✅ · E6 ✅ · E7 ✅ · E8 ✅ · E9 ✅ ไฟล์+เทส รอรัน)
- **E1 ลงแล้ว (12/12):** `20261212a` (ทั้ง 2 ฐาน: `grp.is_super/admin_sites/can_admin` · `is_central` อ่านช่อง `central` ในบัตร) ·
  `20261212b` (Main: `grp.site_of` · ทะเบียน `grp.super_users`/`grp.site_admins`/`grp.admin_log` · hook บัตร v2 · backfill role admin P4 → admin ไซต์ P4 ·
  RPC `public.grp_*` = ตัวห่อ INVOKER ⇒ 09a รันซ้ำไม่ย้าย) · ย้อน `20261212_grp_site_admin.rollback_both.sql`
  · 🔴 **`can_admin(ไซต์)` = ตรงตัว ไม่ไล่ลงลูก** (TSAT ≠ P4) · super user ไม่ได้เห็นข้อมูลงานเพิ่ม · ถอด super คนสุดท้ายไม่ได้
  · ⏳ ทะเบียน super user ว่าง = แก้ทะเบียนกลางตามกติกานำร่องเดิม · ลงชื่อ: `select grp.super_seed('<อีเมล>')` (Main · คนรันฐาน)
  · 🔴 รัน 08b ซ้ำเดี่ยวๆ = hook กลับเป็น v1 (ไม่มีใครเป็นผู้ดูแล · fail-closed) ⇒ รันผ่าน Job 8 ทั้งชุดเสมอ
- **E1 จอ `/group-admin` (12/12):** `src/pages/GroupAdmin.jsx` · ทางเข้า = **เมนูโปรไฟล์** (ไม่อยู่ `NAV_ITEMS` · ไม่ seed `page:`)
  โผล่เฉพาะบัตร grp มี `su` หรือ `adm` (`utils/grpAdminClaims.js` แกะบัตร · `utils/grpAdmin.js` hook) · route/lazy หลัง `IS_GROUP`
  · 🔴 **ด่านจริง = RPC ฝั่งฐาน** (จอแค่ซ่อนปุ่ม) · มอบ/ถอดมีผลเมื่อผู้นั้น login ใหม่ หรือ ≤ ~1 ชม. (อายุบัตร)
  · บันเดิล Render มีไฟล์ chunk นี้แต่ `IS_GROUP` = false ⇒ ไม่โหลด ไม่มีเมนู ไม่มี route · Job 8 ตรึง `8e6bf411` (รวม E2 + E3 + E4 + E5 + D4 + จอแม่แบบ 18a + รหัสเอกสาร 19a)
- **E2 สิทธิ์ต่อไซต์ (13/12):** `20261213a` (Main) — `role_permissions.scope_node_id` (null = แม่แบบกรุ๊ป · แถวเดิมทั้งหมด) + `scope_key` (generated)
  ⇒ unique ใหม่ `(scope_key, role, permission_key)` (ถอด unique เดิม) · ตัวตัดสินแหล่งเดียว **`grp.perm_for(uid, key)`** = ไซต์ของคนนั้นก่อน ไม่มีแถวไซต์ = แม่แบบ
  (`has_perm` + `wf_profile_has_perm` เรียกตัวนี้ · เนื้อเดิมเก็บ `grp.fn_backup` kind `site_perm`) · role admin/บัญชีกลาง/bucket dept_admin กติกาเดิม
  · แก้แถวแม่แบบ = super user (`is_central`) · แก้แถวไซต์ = `grp.can_admin(ไซต์)` **ไม่ต้องถือ permissions:manage** · คีย์ระดับกรุ๊ป `grp.perm_su_only` ไซต์ทับไม่ได้ (trigger)
  · จอ: `loadPermissions()` ใน IS_GROUP อ่าน RPC `grp_my_permissions` (ชุดที่ตัดสินแล้ว) · `/permissions` มีช่อง "ตั้งให้: แม่แบบกรุ๊ป / ไซต์" (`filters=` หลัง IS_GROUP)
    ช่องจาง = ตามแม่แบบ · ↺ = คืนตามแม่แบบ (ลบแถวไซต์) · รวมแถวด้วย `utils/sitePerms.js` · 🔴 **upsert role_permissions ต้องใช้ `RP_CONFLICT`** (`utils/permissions.js` · ด่าน `sitePerms.test.mjs`)
  · ⚠️ `wf_review_publish` ไม่แตะ = เผยแพร่ใบงานตั้งคีย์ `wf:start:*` ทุกไซต์เหมือนกัน · รัน 08c ซ้ำ = ด่านทะเบียนกลางเดิมกลับมาที่ตารางนี้ (fail-closed) ⇒ รัน Job 8 ทั้งชุด
  · ย้อน `20261213_grp_site_perms.rollback_main.sql` (แถวไซต์ → `archive.grp_role_permissions_site`) · 🔴 **ต้องย้อน 13 ก่อน 12** (ไฟล์ 12 ปฏิเสธเองถ้า E2 ยังอยู่)
- **E4 ค่าตั้งต่อไซต์ (14/12):** `20261214a` (ทั้ง 2 ฐาน) — ทะเบียน `grp.config_tables` 5 ตาราง: Main `qa_fme_config` `obeya_cost_settings` · DR `dt_alert_config` `kanban_calc_settings` `transport_settings`
  ⇒ เพิ่ม `scope_node_id` (null = **ค่ากรุ๊ป**) + `scope_key` (trigger) · pk `(id)` → `(scope_key, id)` · ย้ายครั้งเดียว: แถวเดิม = ค่าของโรงงานเดิม + สำเนาเป็นค่ากรุ๊ป (ธง `grp.settings` `cfg_split:<ตาราง>`)
  · **อ่าน = คิวรีเดิม `.eq('id',…).maybeSingle()` ไม่ต้องแก้** — RLS `grp_cfg_sel` ให้เห็นแถวเดียว: ของไซต์ตัวเอง → ไม่มี = ค่ากรุ๊ป · ไซต์ = `grp.my_site()` (ช่อง `site` ในบัตร → Main ไล่ผังสด → โรงงานบ้าน)
  · **เขียน = `saveSiteConfig()` (`src/utils/siteConfig.js`) เท่านั้น** → RPC `grp_cfg_save` (มีแถวไซต์ = แก้ · ไม่มี = สร้างจากค่ากรุ๊ป · copy-on-write) · ระบบเดิม = คิวรีเดิมที่ส่งเป็น `legacy` เป๊ะ
    🔴 update ตรงบน INET ตอนไซต์ยังไม่มีแถว = ไปโดนแถวค่ากรุ๊ป · upsert `onConflict:'id'` = 42P10 (ด่าน `siteConfig.test.mjs` จับทุกไฟล์ที่เขียนตารางในทะเบียน)
  · คืนตามค่ากรุ๊ป = `grp_cfg_reset` · ค่ากรุ๊ป = super user ผ่าน `grp_cfg_save_group` · สิทธิ์แก้แถวไซต์ = สิทธิ์เดิมของตาราง (`qa:manage` / `kpi:manage` / DR เปิดตามเดิม) · ไซต์อื่น = `can_admin`
  · ป้าย "ค่านี้มาจากไหน" + ปุ่ม "ใช้ค่ากรุ๊ป" = `<SiteConfigNote>` (QA FME · OT Obeya · เกณฑ์ downtime ที่ /notification-config · ค่ากลางคัมบัง · จอขนส่งแท็บเส้นทาง 16/12)
  · 🔴 **edge งานสแกนอ่านตารางพวกนี้ด้วยบัตรรายโรงงาน (`GRP_RLS_VIEWS`)** — service key + กรอง `plant_node_id` = ได้ 2 แถว (ค่ากรุ๊ปถูกสำเนาจากโรงงานเดิม) ⇒ `maybeSingle` ล้ม (ด่าน `grpEdgeBlocks`)
  · บัตร: Main `compute_admin` เพิ่มช่อง `site` (เนื้อเดิมเก็บ `grp.fn_backup` kind `site_cfg`) · ฐาน DR ไม่มีผัง ⇒ อ่านจากบัตรอย่างเดียว
  · ไม่เข้าข่าย (ตั้งใจ): `notification_settings` `skill_exp_config` (กลาง) · act0x/`company_calendar`/`energy_panel_settings`/`tpm_settings` (รายโรงงานแล้วตั้งแต่ 10c/10g)
  · ✅ **D4 ปฏิทินถอยใช้ของกรุ๊ป (16/12 · `20261217a` Main):** แม่แบบ = `grp.settings` `calendar_template` (ตั้งเป็นโรงงานเดิมครั้งแรก) ·
    policy `grp_plant_sel` ของ `company_calendar` เพิ่มเงื่อนไข "แถวแม่แบบ เมื่อโรงงานบ้านยังไม่มีปฏิทินเลย" (`grp.plant_has_calendar`) ⇒ คิวรีเดิมของ `companyCalendar.js` ใช้ต่อไม่ต้องแก้
    · ไซต์ที่ยังไม่มีปฏิทิน **แก้ไม่ได้** (จะไปโดนแถวแม่แบบ) — จอ `/company-calendar` ขึ้นป้าย + ปุ่ม "เริ่มปฏิทินของไซต์" = `grp_calendar_adopt` (สำเนาแม่แบบเข้าโรงงานบ้าน · ต้อง `company_calendar:edit` · log `calendar_adopt`)
    · ที่มา = `grp_calendar_source` · ย้อน `20261217_grp_calendar_fallback.rollback_main.sql` (คืน policy 08c · แถวที่ adopt แล้วคงไว้) · 🔴 รัน 08c ซ้ำ = ต้องรัน 17a ซ้ำ (Job 8 ทั้งชุด)
  · รัน 08c ซ้ำ = ด่านโรงงานเดิมกลับมา (fail-closed) ⇒ Job 8 ทั้งชุด · ย้อน `20261214_grp_site_config.rollback_both.sql` (ค่าโรงงานเดิมกลับเป็นแถวเดียว · ค่ากรุ๊ป/ไซต์อื่น → `archive.grp_site_config_rows`) · 🔴 **ต้องย้อน 14 ก่อน 12**
- **E5 ทะเบียนเอกสาร + โลโก้ต่อไซต์ (15/12):** `20261215a` (Main) — 🔴 ก่อนหน้านี้ 08c ติดด่านโรงงานที่ `doc_forms` ⇒ **โรงงานอื่นมองไม่เห็นทะเบียนเลย** (ใบพิมพ์ใช้ค่าในโค้ด)
  ⇒ ถอดด่านนั้น + ใช้กลไก E4 (`grp.config_tables` แถว `custom` · id = `doc_key` · ลูปของ 14a ข้าม) · แถวเดิม 102 ใบ = **แม่แบบกรุ๊ป** (ไม่แยกให้ P4) · ไซต์ทับรายใบทั้งแถว
  · unique `doc_key` → `(scope_key, doc_key)` + ถอด FK `doc_form_scopes_doc_key_fkey` (ย้อนใส่คืน) · `doc_form_scopes`/`doc_form_revisions` ไม่แตะ (รายโรงงานจาก 08c)
  · เขียน = `saveSiteConfig(supabase, 'doc_forms', doc_key, …)` (`DocFormsRegistry` · `FourMTab`) · 14a เพิ่มช่อง `custom`/`copy_skip`/`copy_null` ในทะเบียน (แถวไซต์ไม่ก๊อป `id` · โลโก้เริ่มว่าง)
  · 🔴 **โลโก้ใบพิมพ์ตัดสินที่ `pickDocLogo()` ที่เดียว** (`src/utils/siteConfig.js` · เรียกจาก `docForms.js` merge): ใบที่ไซต์ทับ → `grp.site_profile.logo_url` → แม่แบบ → โลโก้ในโค้ด · ระบบเดิม = `logo_url` ของแถวเป๊ะ (ด่าน `siteConfig.test.mjs`)
  · 🏢 **ชื่อบริษัทบนหัวใบ = `siteCompanyName('<ชื่อเดิม>', 'th'|'en'|'short')`** (`utils/docForms.js` · 16/12) — ระบบเดิมคืนชื่อเดิมเป๊ะ · กรุ๊ปใช้ `name_th/name_en/short_name` ของไซต์ (ว่าง = ชื่อเดิม) · ต้องโหลด `loadDocForms()`/`getDocForm()` ก่อนพิมพ์
    ครอบแล้ว: ใบ MO/ประวัติเครื่อง · ใบลา/OT (Checkin PDF) · เบี้ยทักษะ · ใบเช็คชื่อ · Scrap พิมพ์+Excel · ใบเบิก · PM JIG Excel+PDF · PE PFMEA/CP (ตัวแปร `coName`) · KPI Excel · Monthly Review · ด่าน `siteCompanyName.test.mjs` (ข้อความชื่อบริษัทนอกคอมเมนต์ต้องอยู่บรรทัดเดียวกับ helper)
    🔢 **รหัสเอกสารต่อไซต์ (19/12 · `20261219a` Main เท่านั้น):** `grp.site_profile.doc_code` (A-Z/0-9 2–12 ตัว · **unique ข้ามไซต์** · โรงงานเดิม seed `TSAT4`) ตั้งที่แผง 🏢 ช่อง "รหัสเอกสาร" · จออ่านผ่าน **`siteDocCode(legacy)`** (ป้าย/ค่าตั้งต้น — ระบบเดิมคืน legacy เป๊ะ · กรุ๊ปยังไม่ตั้ง = `null`) / **`await siteDocCodeReady(legacy)`** (ออกเลข — อ่าน RPC สด · อ่านไม่ได้/ยังไม่ตั้ง = throw) ใน `utils/docForms.js` · ใช้ที่ Scrap: เลขที่ใบ `<รหัส>-PDX nnnn/MM-YY` (running นับเฉพาะรหัสนั้น) · ช่อง "ฝ่าย" · ท้ายใบ "BU <รหัส>" (พิมพ์+Excel) · 🔴 **กรุ๊ปห้ามถอยไป TSAT4** (2 โรงงานได้เลขซ้ำ) · เปลี่ยนรหัส = ใบเก่าคงเลขเดิม ใบใหม่เริ่ม 0001 · ด่าน `siteDocCode.test.mjs` · ย้อน `20261219_…rollback_main.sql` (**ก่อน 15** — 15 ปฏิเสธเอง · รหัสสำเนาไป `archive.grp_site_doc_code` · คอลัมน์คงไว้) · เลขรันตัวอื่น (PR/RFQ/NPI/ปัญหาการผลิต) ไม่มีรหัสหน่วยในเลข = นับแยกโรงงานด้วยด่าน RLS อยู่แล้ว
     · แบรนด์ "Thai Summit Group" = ชื่อกรุ๊ป ตั้งใจคงไว้
  · 📤 ปุ่มอัปโลโก้ในแผงข้อมูลไซต์ `/group-admin` (16/12): bucket สาธารณะ `employee-photos` path `site-logos/<site>/…` · บีบด้วย **`compressLogoImage()` = PNG ≤600px** (`utils/layoutImage.js`) — 🔴 **ห้าม WebP** เพราะ Excel (exceljs) / PDF (`addImage 'PNG'`) ฝังไม่ได้ · อัปแล้วแค่เติมช่อง ต้องกดบันทึก (ด่านสิทธิ์ยังอยู่ที่ `grp_site_profile_save`)
  · ข้อมูลไซต์ (`grp.site_profile` ชื่อ/ที่อยู่/เลขภาษี/โลโก้) แก้ที่ `/group-admin` → การ์ดไซต์ → 🏢 · RPC `grp_site_profile` (ใครก็อ่าน) / `grp_site_profile_save` (super / admin ไซต์นั้น · ผูกได้เฉพาะ company/plant)
  · ย้อน `20261215_grp_site_docs.rollback_main.sql` (ใบที่ P4 ทับชนะแม่แบบ · ที่เหลือ → `archive.grp_site_docs_rows` · ด่านโรงงานเดิมกลับ · คง `site_profile`) · 🔴 **ต้องย้อน 15 ก่อน 14** (14 ปฏิเสธเอง)
  · ✅ ทำแล้ว 16–19/12: ชื่อบริษัทหัวใบ (`siteCompanyName`) · ปุ่มอัปโลโก้ · จอแม่แบบกรุ๊ป (ดูหัวข้อ 📐) · รหัสเอกสารต่อไซต์ (🔢 ข้างบน)
- **📐 จอแม่แบบกรุ๊ป (18/12 · `20261218a` ทั้ง 2 ฐาน):** `/group-admin` การ์ด "แม่แบบกรุ๊ป" (super user เท่านั้น · `src/pages/groupAdmin/GroupTemplates.jsx`)
  · ค่ากรุ๊ปของตารางใน `grp.config_tables` (ไม่รวม `custom` = doc_forms มีจอของตัวเอง) ทั้ง Main + DR — อ่าน `grp_cfg_template_list` (DEFINER: super ที่ไซต์ตัวเองทับไว้ก็ยังเห็นค่ากรุ๊ปจริง · บอกไซต์ที่ทับ) · บันทึก `grp_cfg_template_save` (= `rpc_cfg_save_group` เดิม + ก่อน/หลังลง `grp.template_log` ของฐานนั้น)
  · ช่องที่แก้ได้/patch = `src/utils/groupTemplates.js` (ตัดช่อง `updated_*` · ชนิดจาก `pg_attribute` · ป้ายไทยในไฟล์นั้น) · 🔴 **จอห้าม `.from(ตาราง)` ตรง** — update ตรงไปโดนแถวไซต์ (ด่าน `groupTemplates.test.mjs`)
  · ปฏิทินแม่แบบ (Main): `grp_calendar_template_info/_set` — ต้องเป็น `kind='plant'` ที่มีปฏิทินแล้ว · ลง `admin_log` `calendar_template`
  · สิทธิ์ role แม่แบบ = `/permissions` (ตั้งให้: แม่แบบกรุ๊ป · E2) · ย้อน `20261218_grp_template_admin.rollback_both.sql` (ประวัติคงไว้) · 🔴 **ต้องย้อน 18 ก่อน 17 และก่อน 14** (2 ไฟล์นั้นปฏิเสธเอง)
- **E3 โมดูลต่อไซต์ (16/12):** `20261216a` (Main) — ทะเบียน `grp.modules` ↔ **`src/utils/modules.js` ตัวต่อตัว** (ด่าน `modules.test.mjs`) · สวิตช์ `grp.module_switches` (ไม่มีแถว = เปิด)
  2 ชั้น `licensed` (super user) + `enabled` (admin ไซต์) · เปิดจริง = ครบทั้งคู่ · ข้อมูลไม่ลบ
  · 🔴 **ปิดแล้วไม่มีใครข้าม รวม role admin** — ฐาน `has_perm`/`wf_profile_has_perm` = `perm_for(…) and not module_blocked(…)` · จอ `canAccessPage`/`hasPermission`/`canSeeded`/`canDelete` เช็ค `moduleOn`/`permModuleOn` **ก่อน** admin bypass
  · คีย์ของโมดูล = ส่วนหน้าก่อน `:` ตรงตัว + `page:<หน้า>` · 🔴 **หน้า/คีย์ที่จอแกนใช้ห้ามเข้าทะเบียน** (`qa:*` ใช้ใน Daily Report ⇒ ไม่ผูก) · หน้าไม่อยู่ในทะเบียน = แกน เปิดเสมอ
  · เข้าทาง URL = `ModuleOffNotice` (App.jsx `RoleRoute`) ไม่เด้งเงียบ · ตั้งที่ `/group-admin` → การ์ดไซต์ → 🧩 · RPC `grp_my_modules` / `grp_module_matrix` / `grp_module_set` (ลง `admin_log`)
  · ย้อน `20261216_grp_site_modules.rollback_main.sql` (สวิตช์ → `archive.grp_module_switches`) · 🔴 **ต้องย้อน 16 ก่อน 13** (13 ปฏิเสธเอง) · ✅ **7 กลุ่มตาม business flow (user เคาะ 16/12):** จัดหา & สโตร์ · จัดส่ง & ลูกค้า · คุณภาพ & วิศวกรรม · ซ่อมบำรุง & TPM · พัฒนาพาร์ทใหม่ · ปรับปรุง & คน · ผู้บริหาร & เดโม · 🔴 **e-Workflow/WI = แกน** (4M) · ถอดโมดูลที่ไซต์ยังตั้งสวิตช์ = 16a หยุด
- **E6 super ทำได้ทุกโรงงาน + ผู้บริหารดูภาพรวม + สร้างบัญชีให้ไซต์อื่น (16/12 · แก้ 17/12 · `20261220a` Main เท่านั้น · ✅ อยู่ใน Job 8 แล้ว 21/12 · รอรันบน INET):**
  > user 08/12: *"ระดับสูงกว่า GM ขึ้นไป คงดูอย่างเดียวไม่แก้อะไร"* · user 16/12: เป็น super ที่บริหารได้ทุกบริษัทในเครือตามผัง
  > user 17/12: *"super adminทำได้หมดดิ ไม่ใช่ ที่เหนือ gm หมายถึง director evp,svp"* + *"แก้ทั้ง 2 เรื่อง"*
  · **super user:** `grp.compute` ใส่ทุกโรงงานที่ใช้งาน (`org_nodes.kind='plant' and is_active`) ทั้ง `see` และ `write` · `home` คงเดิม · ถอด super = กลับเป็นโรงงานบ้าน (`compute` เช็ค `live_is_super`)
    ⚠ แถวใหม่ที่ super เพิ่มจากจอยังลงโรงงานบ้านของ super (จอยังไม่มีช่องเลือกโรงงานตอนบันทึก) · แถวเดิมของทุกโรงงานแก้ได้ · สร้างโหนดชั้นบนจาก client ยังไม่ได้ (เหมือนเดิม)
  · **ผู้บริหารดูภาพรวม (director/EVP/SVP):** ทะเบียน `grp.overview_nodes(profile_id, node_id)` — ผูกได้เฉพาะโหนด `company_group`/`spg`/`company`/`plant` (trigger) · ผู้ถูกผูกเป็นบัญชีใดก็ได้ (ไม่ต้องเป็น super) · ผู้ผูกต้องเป็น super
    `compute` เพิ่ม `see` ของโรงงานใต้โหนดนั้น · 🔴 **ไม่เพิ่ม `write`** (เทส: D ผูก TSG แล้วอ่าน P9 ได้ · แก้/เพิ่มแถว P5/P9 ไม่ได้)
  · RPC (super เท่านั้น): `grp_overview_list` (โหนดชั้นบนเรียง กรุ๊ป→SPG→บริษัท→โรงงาน + การผูกพร้อม `full_name`) · `grp_overview_set(profile, node, on, note)` (ลง `admin_log` `overview_on`/`overview_off`)
  · จอ: `/group-admin` การ์ด "super user ทั้งกรุ๊ป" (เพิ่ม/ถอด super) + การ์ด "ผู้บริหารดูภาพรวม" (เลือกไซต์ → คน → โหนด → ยืนยัน · × = ถอด)
  · **edge ลบบัญชี / รีเซ็ตรหัส (`GRP_MODE=1`):** ข้ามโรงงานไม่ได้เหมือนเดิม เว้นแต่ผู้เรียกเป็น super (`public.grp_live_is_super` · service_role เท่านั้น) · ห้ามลบ/รีเซ็ตบัญชี role admin คงเดิม · ผู้เรียกยังต้องเป็น role admin
  · **บังคับเปลี่ยนรหัสผ่านครั้งแรก (INET เท่านั้น):** edge `create-user` (`GRP_MODE=1`) ตั้ง `user_metadata.must_change_password = true` · จอ (`IS_GROUP`) เจอธงนี้ = แสดงเฉพาะหน้าเปลี่ยนรหัสผ่าน (`ChangePasswordModal forced` · ไม่มี ✕/ยกเลิก · ปุ่มรอง = ออกจากระบบ) · บันทึกสำเร็จ = ล้างธง · Render/Supabase ไม่ตั้งธง + `IS_GROUP=false` = เหมือนเดิม
    ⚠ ธงนี้เป็นด่านของจอ ไม่ใช่ด่านความปลอดภัยของฐาน (ผู้ใช้แก้ metadata ของตัวเองผ่าน API ได้) · บัญชีที่สร้างก่อนแก้นี้ไม่มีธง
  · **สร้างบัญชีให้ไซต์อื่น:** `grp.user_target(caller, node)` → `{site, plant}` (โหนดต้องอยู่ใต้โรงงาน · ผู้เรียกต้อง `live_can_admin` ไซต์นั้น · service_role เท่านั้น)
    edge `create-user`: **เฉพาะ `GRP_MODE=1` + ส่ง `org_node_id`** → เรียก `grp_user_target` → ผิด = 403 · ไม่ส่ง = กติกาเดิม (โรงงานของผู้สร้าง) · 🔴 **ไม่ตั้ง `GRP_MODE` (Supabase) = ไม่อ่านช่องนี้เลย** (จำลองเทียบโค้ดเก่า = เหมือนเดิม)
    จอ `AddUser` (หลัง `IS_GROUP` · ช่องอยู่ใน `src/pages/addUser/UserModal.jsx` หลัง main แยกไฟล์ 17/12): ช่อง "โรงงานของบัญชีนี้" โผล่เมื่อผู้สร้างดูแลไซต์ระดับโรงงานอื่นด้วย · เลือกไซต์อื่น = ไม่ส่งแผนก/ทีม/ไลน์ (admin ไซต์นั้นตั้งเอง) · ผู้สร้างยังต้องเป็น role admin (ด่านเดิมของ edge)
  · ย้อน `20261220_grp_overview.rollback_main.sql` (คืน `compute` ของ 08b ตัวต่อตัว + ถอดตัวเช็ค super ของ edge · ทะเบียนคงไว้) · เทส PGlite บล็อก E6 (ชุดกรุ๊ปผ่าน 489 ข้อ)
  · ✅ 21/12 PR 51 merge แล้ว + ไฟล์อยู่ใน Job 8 (ตรึง commit + sha256) · โหนดชั้นบนของบริษัทอื่นรอชื่อ/รหัสจริงจาก user (ห้ามเดา)
- **E7 ผังชั้นบนทุกบริษัทในเครือ (17/12 · แก้ 17/12 รวมชั้นบริษัทกับโรงงาน · `20261221a` Main เท่านั้น · ✅ อยู่ใน Job 8 แล้ว 21/12 · รอรันบน INET):**
  > user 17/12: *"ในrepoจะมี comcodeแล้วนะ"* + *"รหัสพนักงานกับชื่อพนักงาน ไว้ให้เค้าไปใส่เองหลังเราสร้างuser admin plant ให้เค้าไปใช้"*
  > user 17/12: *"ชั้นบริษัทกับชั้นโรงงานเอาไห้อยู่ชั้นเดียวเลย อย่าง TSAT ไม่มี มีเป็น TSAT1 3 4 แยก3บริษัท"* + เลือก *"รวมใน PR 51"*
  · ลง **โหนดผังเท่านั้น** (ไม่ลงพนักงาน/บัญชี/ส่วนงาน — admin โรงงานลงเอง) · SPG 8 · โรงงาน 18 (อยู่ใต้ SPG ตรง = ชั้นเดียวกับบริษัท) · บริษัทที่ยังไม่มีโรงงาน 15
  · ผัง: TSG → SPG → โรงงาน (เช่น AMF → TSAT-P1 · TSAT-P3 · TSAT-P4 · TSLA …) · บริษัทที่มีโรงงาน 11 แห่ง **ไม่มีโหนดบริษัทคั่น** · ชื่อบริษัทของรหัสอยู่ที่ `cost_centers.company`
  · แหล่ง: SPG/บริษัท = seed ของ `supabase/migrations/20261125_companies_registry_main.sql` · โรงงาน = คู่ company|plant ใน `20261103_cost_centers_sap_2027_main.sql`
  · ชื่อบริษัท = ชื่อย่อ (ทะเบียนยังไม่มีชื่อเต็ม) · code บริษัท = SAP 4 หลัก (บริษัท SAP B1 = รหัส B1 3 หลัก) · โรงงาน = plant_code ตามไฟล์ (TSAP 2900)
  · โหนดเดิม: TSG · AMF · TSAT-P4 ไม่ลบ ไม่เปลี่ยน id/ชื่อ · TSAT-P4 ย้ายพ่อจากบริษัท TSAT ไปใต้ AMF · โหนดบริษัท TSAT 2100 = ปิด (`is_active=false` ไม่ลบ)
    🔴 ถ้าโหนดบริษัทเดิมยังมีลูกอื่นหรือแถวไหนชี้อยู่ (FK ทุกตาราง รวม `grp.site_admins`) = หยุดทั้งก้อน ไม่แตะอะไร · เช็ค Supabase แบบอ่านอย่างเดียว 17/12: TSAT มีลูกแค่ TSAT-P4 · ไม่มีแถวชี้
    การย้าย/ปิดจดใน `grp.org_flatten_log` (client อ่าน/เขียนไม่ได้) · id ใหม่ `a0000000-0000-4000-8<1|2|3>00-<code>` (1 SPG · 2 บริษัท · 3 โรงงาน)
  · 🔴 **บริษัทที่ไฟล์บัญชีไม่มีโรงงาน 15 แห่ง** (TSA TSESA ITSA TSSA TSISVN TSISIN ITSP ITSPP1 ITSPP2 TSVN TSAI TSVT FOTS CTSO CAC) = มีแค่โหนดบริษัท ⇒ สร้างบัญชีให้ยังไม่ได้จนกว่าจะเพิ่มโรงงาน · SPG 9000 ไม่มีบริษัท = ไม่ลง
  · สคริปต์ล้าง `10_blank_plant.sql` โหมดกรุ๊ปเก็บโหนดชุดนี้ไว้ (เก็บตามชนิดโหนด · ซ้อม PG16 ก่อนรวมชั้น: 93 → ชั้นบน 53)
  · ย้อน `20261221_grp_org_upper_seed.rollback_main.sql` (คืน TSAT-P4 ใต้ TSAT + เปิด TSAT ตาม `org_flatten_log` แล้วลบเฉพาะ id ชุดนี้ · มีแถว/ลูกชี้อยู่ = ปฏิเสธทั้งก้อน ไม่คืนครึ่งทาง) · 🔴 ยังมี Cost Center ของ E8 = ปฏิเสธ (ย้อน E8 ก่อน) · เทส PGlite บล็อก E7
- **E8 Cost Center ใต้โรงงาน (17/12 · `20261222a` Main เท่านั้น · ✅ อยู่ใน Job 8 แล้ว 21/12 · รอรันบน INET):**
  > user 17/12: *"ไม่ใช่14นี้สิ หา ที่เป็น com code cost center ตามผังองกรค์"* → เลือก *"เพิ่ม cost center ใต้โรงงาน"*
  · ลง **ทะเบียน `cost_centers`** 707 รหัส · 12 บริษัท · 18 โรงงาน ก๊อปตรงตัวจาก `20261103_cost_centers_sap_2027_main.sql` (เทส PGlite เทียบทุกบรรทัด) · กติกาชุดเดียวกับ 20261103
  · "ใต้โรงงาน" = `plant_code` ตรงกับโหนดโรงงานของ E7 (TSAP รหัส 2910… อยู่ใต้โรงงาน 2900 · ห้ามแกะจากรหัส) · ไม่มีโหนดโรงงานครบ = ปฏิเสธทั้งก้อน
  · 🔴 **ไม่สร้างโหนดส่วน/แผนก/ไลน์** — รหัสบอกลำดับชั้นไม่ได้ (`ccScope.js` กับดัก ①) ⇒ admin โรงงานสร้างผังเองแล้วเลือกรหัสจากทะเบียน
  · รันหลัง E7 · ล้างข้อมูลทีหลังได้ (21/12: `10_blank_plant.sql` โหมดกรุ๊ปเก็บ `cost_centers` ไว้แล้ว) · รหัสที่มีอยู่แล้วไม่ทับ · จดรหัสที่ลงเองใน `grp.cost_center_seed`
  · TSAT-P4 ได้ 29 รหัสตามไฟล์บัญชี (บน Supabase มี 68 — ส่วนต่างเป็นรหัสหน้างานของ P4 ที่ไม่อยู่ในไฟล์บัญชี)
  · ข้อจำกัด: ทะเบียนเป็นตารางกลางทั้งกรุ๊ป ⇒ ช่องเลือก Cost Center ยังโชว์ทุกโรงงาน (ไม่ได้กรองตามโรงงานของผู้ใช้)
  · ย้อน `20261222_grp_cost_centers_seed.rollback_main.sql` (ลบเฉพาะรหัสใน `grp.cost_center_seed` · มีแถวใช้รหัสอยู่ = ปฏิเสธทั้งก้อน — ตรวจทุกคอลัมน์ชื่อ `*cost_center*` และ `scope_value`) · เทส PGlite บล็อก E8 (ชุดกรุ๊ป 470 ข้อ)
- 📄 **เอกสารออกแบบเต็ม → `docs/GROUP-ADMIN-DESIGN.md`** (ลำดับ E1 ผู้ดูแล → E2 สิทธิ์ · E3 โมดูล · E4 ค่าตั้ง · E5 ฟอร์ม/โลโก้)
- user: *"เวอร์ชัน INET ต้อง flexible · config ด้วย super user, admin ของบริษัทนั้นได้เยอะกว่าเวอร์ชันปัจจุบัน"*
- 🔴 user 11/12: *"บริษัทกับโรงงานไม่เหนือกัน มันเท่ากัน"* ⇒ **2 ชั้น: super user (ทั้งกรุ๊ป · แม่แบบ) → admin ไซต์** ·
  ไซต์ = โหนด `company` หรือ `plant` ศักดิ์เท่ากัน · **ค่าตั้งไม่ไล่จากบริษัทลงโรงงาน** · ผูกด้วยโหนดในผัง ไม่ใช่ role
- ตั้งค่าต่อไซต์ได้ทั้ง 4 เรื่อง: **สิทธิ์ของแต่ละ role** (`role_permissions` ต่อไซต์) · **เปิด/ปิดโมดูล** (ไม่ต้อง build แยก) ·
  **ค่าตั้งระบบ** (ตารางแถวเดียว `id=1` → ต่อไซต์) · **ฟอร์มเอกสาร + โลโก้** (`/doc-forms`)
- ⚠️ ขัดกับของที่ลงแล้ว: `grp.is_central()` วันนี้ = "แก้ P4 ได้" (นำร่อง) ⇒ ต้องแยกเป็น super user จริงในขั้นนี้

- **E9 super user จัดการผังชั้นบนจากหน้าจอ (24/12 · `20261225a` Main เท่านั้น · อยู่ในลำดับ Job 8 แล้ว · รอรันบน INET):**
  (user 22/12 "ควรเห็นภาพกว้าง … จัดการได้ตั้งแต่ไทยซัมมิทกรุ๊ปแตกออกมา" + "เอาบน inet ให้จบก่อน")
  · แก้ 3 จุดที่วัดเจอบนฐานจำลอง: ① super user เห็นแค่สายโรงงานในบัตร (SPG/บริษัทที่ยังไม่มีโรงงานหาย) ② ชั้นบนแก้จากจอไม่ได้ทุกคน
  ③ `insert(...).select('id')` ของ `/org-setup` ถูกตีกลับทุกครั้ง (ฟังก์ชัน STABLE ใน policy ไม่เห็นแถวที่คำสั่งเดียวกันเพิ่งเพิ่ม)
  · กติกา: `company_group/spg/company/plant` เพิ่ม/แก้/ลบ = **super user เท่านั้น** (`grp.live_is_super` เช็คทะเบียนสด) · แม่ต้องถูกชั้น (`grp.upper_shape_ok` = `UPPER_PARENT_KINDS` ใน `orgUpper.js` · มีเทสเทียบ)
  · admin โรงงาน / ผู้ดูภาพรวม / คนทั่วไป = เห็นและแก้ได้เท่าเดิมทุกโหนด · **ข้อมูลงาน**ของโรงงานไม่เปิดเพิ่ม (โรงงานใหม่ตามบัตรรอบใหม่)
  · จอ: `useOrgRegistry` คืน `seesAll` (super user หรือระบบเดิม) ⇒ คนอื่นบน INET ไม่เห็นปุ่มชั้นบน + ไม่เห็นแถว "ยังไม่ลงผัง" ในผัง
  · ⏳ คอลัมน์ "ในผัง" ของแท็บบริษัทในกลุ่ม (`TreeStatus` ใน `OrgSetup.jsx`) ยังขึ้น "ยังไม่ลงผัง" กับ admin โรงงานบน INET ทั้งที่แค่มองไม่เห็น — แก้หลัง gemini ปล่อยไฟล์
  · 🔴 รัน 08b / 11a ซ้ำเดี่ยวๆ = policy กลับเป็นแบบเดิม ⇒ รันผ่าน Job 8 ทั้งชุดเสมอ · ย้อน `20261225_grp_org_upper_manage.rollback_main.sql` (ก่อน 20261212 / 20261211 · ไม่แตะข้อมูล)

### ขั้น D — นำร่องโรงงานที่ 2
- สร้างโหนด plant ใหม่ใต้บริษัท/SPG ในผัง INET · ไลน์ · พนักงาน · บัญชี
- ทดสอบการแยกด้วย 3 บัญชี: คนโรงงาน 1 · คนโรงงาน 2 · director ที่โหนด SPG ⇒ ต้องเห็นตรงตามกิ่งทุกจอ + เรียก API ตรงก็ต้องโดน RLS ตัด

## 5. สิ่งที่ยังติด (นอกโค้ด)
- พอร์ต 5000 ของ INET = pooler โหมด transaction ⇒ storage + realtime ใช้ไม่ได้ · auth/rest แก้ด้วยปิด prepared statement แล้ว (07/12) · รอ INET ให้พอร์ตตรง
  · 08/12 INET แจ้งเปิด 5002 แล้ว แต่ทดสอบจาก pod: 5000 ต่อได้ทั้ง VIP+3 node · 5002 no response ทุกตัว ⇒ รอ INET เช็ค firewall/HAProxy
  · slot ของ realtime น่าจะเป็นแบบชั่วคราว (สร้างใหม่เองหลัง failover · รอ INET ยืนยันคอลัมน์ `temporary`) ⇒ ไม่ต้องให้ Patroni sync แต่ **wal2json ต้องมีครบ 3 node**
- โควต้า project 1 core / 2 GB เต็มตั้งแต่ระบบเดียว ⇒ ขอ INET เพิ่มก่อนนำร่องโรงงานที่ 2
- login ด้วยรหัสพนักงาน + SSO ออฟฟิศ (§7.3) — ต้องคุย IT กลุ่มก่อน · ไม่อยู่ในขั้น 0–4

## 6. ไม่ทำ / ห้ามทำ
- ไม่ทำบน Supabase/Render · ไม่ทำ branch แยก · ไม่กรองโรงงานด้วยการซ่อนบนจออย่างเดียว
- ❌ ล้มเหลวแม้ "ใช้ได้": เว็บเดิมเปลี่ยนแม้พิกเซลเดียว · คนโรงงานหนึ่งเรียก API แล้วได้แถวของอีกโรงงาน

### 🏭 จอจัดการผู้ใช้ `/add-user` รองรับหลายโรงงาน (2026-12-23 · คำสั่ง user "แก้จอจัดการผู้ใช้ให้รองรับหลายโรงงาน")
- ของกลาง **`src/utils/userPlant.js`** (`plantsOf` · `isMultiPlant` · `plantName` · `plantCell` · `matchPlant` · `ccRowsForPlant`) · เทส `userPlant.test.mjs`
- "หลายโรงงาน" = `IS_GROUP` + ผังที่ผู้ใช้**เห็น**มีโรงงานเปิดใช้ > 1 (RLS `org_nodes` ตัดกิ่งให้แล้ว) ⇒ admin ไซต์ / ระบบเดิม = จอเหมือนเดิมทุกอย่าง
- โรงงานของบัญชี = `profiles.plant_node_id` (ฐาน INET · trigger `grp_stamp_plant` ตั้งจาก `org_node_id`) · 🔴 ขอคอลัมน์เฉพาะ `IS_GROUP` (ด่าน `plant-col-only-group`)
- ที่ได้: ① ตัวกรอง "ทุกโรงงาน / รายโรงงาน / ไม่รู้โรงงาน" (ตัวนับงานค้าง · คิวตัวตน · คิวทบทวน · ตาราง คิดเฉพาะโรงงานที่เลือก) ·
  ② **ตารางแตกชั้นผังเป็นคอลัมน์** (24/12 · คำสั่ง user · แทนคอลัมน์โรงงาน 2 บรรทัดของ 23/12) — ชื่อ · ตำแหน่ง · ชุดสิทธิ์ · **SPG · บริษัท** (หัวคอลัมน์ "บริษัท" ตาม user 24/12 "เปลี่ยนเป็นบริษัทเลย" · 2 ช่องนี้เฉพาะตอนเห็นหลายโรงงาน · บริษัทกับโรงงาน = ชั้นเดียวกันตามกฎ 17/12 ⇒ คอลัมน์เดียว ค่า = โรงงาน ถอยไปบริษัท · user 24/12 "บริษัทกับโรงงานคืออันเดียวกัน") · **ส่วนงาน · แผนก · ไลน์ · ทีม** — 🔴 หัวคอลัมน์ใช้ชื่อชั้นของระบบ (user: "เอาตามระบบ เราเรียกผิดเอง" — division/section/group ที่เคยเรียก = ส่วนงาน/แผนก/ไลน์) · ทีม = ทีมกะ A/B/C ไม่ใช่โหนดทีมในผัง · ค่าจาก `orgChainOf()` (ไล่จาก `plant_node_id`/`org_node_id` · ไม่มี = "—" · ไม่รู้โรงงาน = เขียนว่าไม่รู้) · คอลัมน์ "แผนก" ขึ้นทั้ง 2 ระบบ · คอลัมน์ Authorization ยังไม่ทำ (user: ต้องคุยรายละเอียดก่อน) · ③ แก้ไขบัญชี → **โรงงานของบัญชี = อ่านอย่างเดียว** (24/12 · user "ไม่ควรมีให้เลือกย้ายโรงงานแบบนี้" — เดิม 23/12 มีช่องย้ายโรงงาน ถอดแล้ว) — โรงงานตามสังกัดในผัง (`org_node_id` → trigger `grp_stamp_plant`) · ย้าย = ทำที่ทะเบียนพนักงาน/ผังองค์กร 🔴 ห้ามเพิ่มช่องลัดย้ายโรงงานในจอนี้ ·
  ⑤ (24/12 · user "ชื่อพนักงานควรกรองหลังเลือกบริษัท รวมถึง CC") **ตัวเลือกพนักงาน + ช่องติ๊ก CC กรองตามโรงงานเป้าหมาย** (แก้ไข = โรงงานของบัญชี · สร้างให้โรงงานอื่น = ที่เลือก · ปกติ = ของตัวเอง · ใช้ `employees.plant_node_id`) · เปลี่ยนโรงงานที่เลือก = ล้างพนักงาน/CC/ส่วนงาน/ไลน์/ทีมในฟอร์ม · สร้างให้โรงงานอื่น**บันทึก CC/ส่วนงาน/ทีม/ผูกพนักงานแล้ว** เว้นไลน์ (ตัวเลือกไลน์ยังรวมทุกโรงงาน) · รายชื่อพนักงานดึงครบทุกหน้า (`fetchAllPages`)
  ④ ช่องติ๊ก Cost Center โชว์เฉพาะหน่วยใต้โรงงานของบัญชีที่แก้ (ไม่รู้โรงงาน = ทุกแถวเหมือนเดิม)
- ทั้งระบบเดิมและกรุ๊ป: รายชื่อบัญชีดึงครบทุกหน้า (`fetchAllPages` · เดิมตัดที่ 1,000 เงียบ) + อ่านไม่ครบ = แถบเตือน
- ⏳ ยังไม่ทำ: ช่อง "ส่วนงาน" ในแถบกรองยังเป็นรายชื่อรวม (ชื่อซ้ำข้ามโรงงานได้) — ผลกรองถูกเพราะ AND กับโรงงาน · ย้ายพนักงานที่ผูกอยู่ (`employees`) ข้ามโรงงานยังต้องทำที่ทะเบียนพนักงาน · ทดสอบจริงหลัง Job 8 (ต้องมี super user ถึงเห็นหลายโรงงาน)

### 🔐 4 แกนของผู้ใช้ — Role · Position · Authorization · Responsible (2026-12-24 · คำสั่ง user "ต้องแยกให้ชัดเจน ตอนนี้ปนมั่ว")
**ระยะ 1 ✅ ไฟล์+เทส (INET เท่านั้น) · รอรันผ่าน Job 8** — `20261224a_grp_user_access_main.sql` · ย้อน `20261224_grp_user_access.rollback_main.sql`

| แกน | ตอบคำถาม | เก็บที่ | ห้าม |
|---|---|---|---|
| **Role** | กดปุ่มอะไรได้ | `profiles.role` + `role_permissions` | ห้ามใช้ตัดสินขอบเขต ("admin" = ปุ่มครบ **เฉพาะที่ได้รับอนุญาต**) |
| **Position** | เป็นใครในผัง HR | `employees` / ตำแหน่ง / เกรด | ไม่แจกสิทธิ์อะไรเลย |
| **Authorization** | ทำที่ไหน ระดับไหน | **`grp.user_access`** (view ⊂ edit ⊂ admin · มีวันเริ่ม-หมด) | 🔴 ห้ามเขียน `grp.site_admins`/`grp.overview_nodes` ตรงใน migration ใหม่ (ด่าน `grp-authorization-single-source`) |
| **Responsible** | เป็นหัวหน้า/รักษาการหน่วยไหน | `org_assignments` | ได้ "แก้" หน่วยนั้นอัตโนมัติผ่าน `grp.compute` (ไม่ต้องลง Authorization ซ้ำ) |

- โรงงานบ้าน (`profiles.plant_node_id`) = Authorization "แก้ ถาวร" โดยปริยาย
- `grp.access_live(profile)` = แถวที่มีผลวันนี้ · `grp.compute` อ่านจากที่นี่ (view → เห็นทั้งกิ่ง · edit/admin → เห็น+แก้ทุกโรงงานใต้โหนด) · `live_admin_sites` = แถว admin
- edit/admin ลงได้เฉพาะชั้นบริษัท/โรงงาน (trigger `user_access_check`) · view ลงชั้นบนได้ทุกชั้น
- RPC เดิม (`rpc_site_admin_*` · `rpc_overview_*` · `rpc_admin_overview`) ชื่อ/รูปคืนค่าเดิม แต่อ่าน-เขียน `user_access` · ใหม่: `grp_user_access` / `grp_user_access_set` / `grp_user_access_remove` (SECURITY INVOKER · ไม่ใช่ super ห้ามตั้งให้ตัวเอง · ตั้งได้เฉพาะไซต์ที่ตนเป็น admin)
- 🔴 รัน Job 8 แล้วต้อง **Restart rollout `esm-rest`** — ไม่งั้นแผงขึ้น "Could not find the function public.grp_user_access … in the schema cache" (PostgREST ปิด LISTEN เพราะผ่าน PgBouncer · เจอจริง 24/12)
- จอ: `/add-user` แก้ไขบัญชี → แผง **🔐 สิทธิ์เข้าถึง** (`src/pages/addUser/UserAccessPanel.jsx` · เฉพาะ `IS_GROUP`) — แถวบ้าน + แถวมอบสิทธิ์ + "รับผิดชอบ" (อ่านอย่างเดียว)
- ย้อน: rollback sync แถว admin→`site_admins` · view→`overview_nodes` แล้วคืนฟังก์ชันจาก `grp.fn_backup` (ตาราง `user_access` เก็บไว้)
- บริษัทที่ยังไม่มีโหนดโรงงาน (15 แห่ง) = ตามกฎ 17/12 "บริษัทกับโรงงานชั้นเดียวกัน ไม่เพิ่มชั้น" — ถือ admin/ค่าตั้งได้ แต่ยังมีบัญชี/ข้อมูลไม่ได้จนกว่าจะเพิ่มโหนดโรงงาน (ไม่สร้างโรงงาน HQ ให้)
- ⏳ ระยะ 2: ย้าย `sections`/`all_units`/`resp_cost_centers`/`is_dept_admin` เข้า Authorization ระดับหน่วย · ระยะ 3: Position อ่านจากทะเบียนพนักงานที่เดียว เลิก `profiles.position`

### 📥 นำเข้าบัญชีผู้ใช้จาก CSV — 1 ไฟล์ต่อบริษัท (2026-12-24 · คำสั่ง user · เคาะ "ให้ระบบสุ่มรหัส และต้องมีในทะเบียนพนักงานก่อน")
- จอ: `/add-user` ปุ่ม **⬆️ อัพโหลด บัญชีผู้ใช้** (เฉพาะ `IS_GROUP`) → `src/pages/addUser/UserImportPanel.jsx` · กฎทั้งหมด `src/utils/userImport.js` (pure · เทส `userImport.test.mjs`) · ทะเบียนนำเข้า `importRegistry` คีย์ `user_accounts`
- คอลัมน์: **รหัสพนักงาน · ชื่อ-สกุล (ช่วยอ่าน ไม่ใช้ตัดสิน) · อีเมล login · ตำแหน่งที่ปฏิบัติงาน (ว่างได้) · ชุดสิทธิ์** — หัวไทย/อังกฤษได้
- 🔴 **สังกัด (บริษัท/ส่วนงาน/แผนก/ไลน์/ทีมกะ) มาจากทะเบียนพนักงานเท่านั้น ไฟล์ไม่มีช่องให้ใส่** (ไม่มี 2 แหล่ง · 4 แกน) · พนักงานต้องมีในทะเบียน + มี `org_node_id` ก่อน — ไม่สร้างพนักงานให้
- 🔴 ตำแหน่งในไฟล์ = `profiles.position` (ตำแหน่งที่ปฏิบัติงาน) **ไม่ใช่** `employees.position` (identitySync.js §2 ชั้น) · ว่าง = ตอนสร้างใช้ของทะเบียน · ตอนแก้ไม่แตะ
- ตรวจก่อนเขียน: สร้างใหม่ / แก้ / ไม่เปลี่ยน / ผิด(ข้ามพร้อมเหตุผล) — ผิดเมื่อ: ไม่มีในทะเบียน · ไม่มีสังกัด · อยู่โรงงานที่ผู้นำเข้าไม่ได้ดูแล (`grp_admin_overview`) · ชุดสิทธิ์ไม่รู้จัก/**admin** · leader ไม่มีไลน์+ทีม · supervisor ไม่มีส่วนงาน · อีเมล/รหัสซ้ำในไฟล์ · พนักงานมีบัญชีอื่นแล้ว · อีเมลผูกพนักงานคนอื่น · บัญชีเดิมเป็น admin
- สร้าง = edge `create-user` ตัวเดิม (ส่ง `org_node_id` ของพนักงาน ⇒ ด่าน `grp_user_target` ฝั่ง server) แล้วผูก `employee_id` + `syncPatch()` · แก้ = `profiles.update` นับแถว
- รหัสผ่าน: สุ่ม 10 ตัว (`genPassword` · ตัดตัวสับสน) · INET บังคับเปลี่ยนตอนเข้าครั้งแรก · โชว์ครั้งเดียว → **ไฟล์ผล** `csv_user_import_result` (ระบบไม่ส่งอีเมล) · ไฟล์ต้นแบบ `csv_user_import_template` · seed `/doc-forms` = `20261224b_grp_user_import_docs_main.sql` (Job 8)
- ไม่อยู่ในไฟล์โดยตั้งใจ: Authorization · Responsible · admin
