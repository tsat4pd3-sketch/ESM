# ระบบ ESM ทั้งชุดบน INET — คู่มือติดตั้ง (ทาง 2: ทุกอย่างในรั้ว vFW Dedicate)

📄 เหตุผล/การตัดสินใจ/ผลซ้อม → `docs/modules/inet-migration.md` §12 · สคริปต์ยกข้อมูล → `inet/README.md`
🔴 **ของเดิม (Render + Supabase cloud) ไม่ถูกแตะ** — ระบบนี้เป็นชุดที่ 2 ไว้ลองใช้/ขออนุมัติ

## 🔁 แบบที่ใช้จริง (04/12/2026): **2 ฐาน** บน PostgreSQL ธรรมดาของ INET — ไม่รวมฐาน

INET copy ไว้แล้วที่ `192.168.200.1`: Main → `thai_summit_esm` · DR → `thai_summit_2` (ตรวจนับผ่าน 04/12)

```
มือถือ/คอม ─HTTPS─▶ Route esm-gateway    ─▶ esm-gateway :8080 ─┬─ /             ─▶ esm-web          (หน้าเว็บ)
                                                               ├─ /auth/v1      ─▶ esm-auth         (login)
                                                               ├─ /rest/v1      ─▶ esm-rest         ─┐
                                                               ├─ /realtime/v1  ─▶ esm-realtime     ─┤ thai_summit_esm
                                                               ├─ /storage/v1   ─▶ esm-storage      ─┤ (Main)
                                                               └─ /functions/v1 ─▶ esm-functions    ─┘
              ─HTTPS─▶ Route esm-gateway-dr ─▶ esm-gateway :8081 ─┬─ /rest/v1      ─▶ esm-dr-rest      ─┐
                       (คนละ hostname · CORS)                     ├─ /realtime/v1  ─▶ esm-dr-realtime  ─┤ thai_summit_2
                                                               ├─ /storage/v1   ─▶ esm-dr-storage   ─┤ (DR)
                                                               └─ /functions/v1 ─▶ esm-dr-functions ─┘
```

### ขั้นตอน (ลำดับนี้เท่านั้น · ไม่มีขั้นไหนแตะ Supabase จริง)

| # | ใคร | ทำอะไร | ผ่านเมื่อ |
|---|---|---|---|
| 1 | INET ✅ 04/12 (wal_level · pg_cron · pg_net เฉพาะ thai_summit_esm · ต่อผ่าน VIP — รหัสส่งทางอีเมล) | `wal_level = logical` + ติดตั้ง **wal2json** · (ถ้าได้) **pg_cron** + **pg_net** · pg_hba ให้ช่วง IP container ต่อด้วย role ใน 01 ได้ · restart | `plainpg/90_verify.sql` หมวด "จอสด" ✅ |
| 2 | ผู้ดูแล | `node inet/stack/gen-keys.mjs > inet/stack/.env` (ครั้งเดียว · ห้าม commit/แปะแชท) | ได้ไฟล์ .env |
| 3 | ผู้ดูแล (ผ่านเว็บ INET) | **ทางที่ใช้จริง (07/12): Import `db-setup-job/3-run-from-git.yaml` ไฟล์เดียว** — pod ดึง 01/02/90 + run-setup.sh จาก GitHub (ตรึง commit + sha256) ไม่ต้องมี ConfigMap · ต้องมี Secret `esm-db-admin` + `esm-stack` · ทางเดิม: Job `openshift/db-setup-job/`: Import `1-setup.yaml` → กรอก Secret `esm-db-admin` (VIP + superuser จากอีเมล INET) → Import `2-run.yaml` (`STEP=roles` = 01 ทั้ง 2 ฐาน + 02 + 90) · ต้องมี Secret `esm-stack` (ขั้น 4) ก่อน | `90_verify.sql` หมวด "ต้องมี" ✅ ทั้ง 2 ฐาน |
| 3b | ผู้ดูแล (ผ่านเว็บ INET) | **คืนสิทธิ์ GRANT** — ฐานที่ INET copy มาไม่มี GRANT ของ anon/authenticated/service_role (08/12: login ได้แต่ค้าง "กำลังโหลด..." · Network 403 · `42501 permission denied for table profiles`) ⇒ Job `db-setup-job/5-grants.yaml` รัน `plainpg/04_grants_main.sql` + `04_grants_dr.sql` (รายการอ่านจาก relacl/proacl/attacl ของ Supabase เดิม · revoke 4 กลุ่มแล้ว grant ตามเดิมเป๊ะ · ไม่แตะ RLS/owner) · 🔁 **copy ฐานรอบใหม่ (วันย้ายจริง) ต้องรันซ้ำ + สร้างไฟล์ใหม่จาก Supabase ณ วันนั้น** | "authenticated อ่านได้" หลักร้อย · "ไม่มี RLS แต่ anon อ่านได้" = 0 · ✅ 08/12 (DR 1,155 รายการ · ขาด `fn_dt_qa_hold()` ที่สร้างหลังวัน copy) |
| 4 | INET/ผู้ดูแล | กรอก `openshift/esm-secret.template.yaml` จาก .env → ⊕ Import YAML | Secret `esm-stack` ครบ 7 ค่า |
| 5 | INET/ผู้ดูแล | ⊕ Import YAML `openshift/esm-stack.yaml` → ดู host ของ Route `esm-gateway` / `esm-gateway-dr` → แก้ ① ② ใน ConfigMap + ③ buildArgs ของ BuildConfig `esm-web` → Start build `esm-web` | pod ทุกตัว Running |
| 6 | ผู้ดูแล (ผ่านเว็บ INET) | หลัง `esm-storage` / `esm-dr-storage` ขึ้นครั้งแรก: ลบ Job `esm-db-setup` → Import `db-setup-job/2-run.yaml` ใหม่โดยแก้ `STEP=storage` | bucket 15/6 · policy 55/20 |
| 7 | ผู้ดูแล (ทำเองผ่านเว็บ INET) | ย้ายไฟล์ storage (Main 1,051 ไฟล์ ~131 MB · DR 11,026 ไฟล์ ~611 MB) ด้วย Job `openshift/storage-job/`: Import `1-setup.yaml` → กรอก Secret `esm-storage-source` (secret key ใหม่ของ Supabase ใช้ครั้งเดียว) → **หลัง 17:30** Import `2-run.yaml` → ดู Logs · เสร็จแล้วลบ Secret + revoke key | Logs จบด้วย 🎉 · รันซ้ำได้ (ข้ามไฟล์ที่มีแล้ว) |
| 7′ | ผู้ดูแล (ผ่านเว็บ INET) | **21/12 แทนข้อ 7: ไฟล์เก็บบน INET Object Storage (S3) เริ่มว่าง ไม่ย้ายไฟล์เก่า** — ① INET Object Storage: สร้าง bucket 1 ตัว (ใช้ร่วม Main+DR) + ผูก policy ให้ `esm-00` ② Import Secret `esm-s3` (ท้าย `esm-secret.template.yaml`) ③ กรอก `S3_ENDPOINT`/`S3_BUCKET`/`S3_REGION` ใน ConfigMap `esm-stack-config` ④ Import `esm-stack.yaml` ใหม่ → Restart rollout `esm-storage` + `esm-dr-storage` | อัปรูปในแอปแล้วเห็นไฟล์ใต้ `stub/<bucket>/` ใน bucket · log storage ไม่มี `AccessDenied`/`NoSuchBucket` |
| 8 | ผู้ใช้ | เปิดลิงก์หลัก login ด้วยบัญชีเดิม · ลอง Daily Report (DR) + 4M (Main) | เห็นข้อมูล ณ วันที่ copy |

- 🔴 **ห้ามปิด RLS · ห้ามให้ API ต่อฐานด้วย superuser** — API ต่อด้วย `authenticator` แล้วสลับ role ตาม JWT (`01_roles.sql`)
  · superuser ตัวเดียวคือ `supabase_admin` ของ realtime (แบบเดียวกับ Supabase self-host ทางการ)
- 🔴 **DR ต้องเป็นคนละ hostname** — ห้ามทำเป็น path ใต้ลิงก์หลัก (supabase-js ผูก session กับ hostname ⇒ ผู้ใช้หลุด login)
- 🔴 **ชื่อ replication slot เป็นของทั้งเครื่อง** — realtime 2 ตัวตั้ง `SLOT_NAME_SUFFIX` คนละค่า (`main`/`dr`)
  ตรวจหลังเปิด: `select slot_name, database from pg_replication_slots;` ต้องเห็นคนละชื่อ คนละฐาน
- ⚠️ **ยังไม่ทำงานในชุดทดลอง**: cron 26 งาน + แจ้งเตือน push/4M (ไม่มี pg_cron/pg_net — การบันทึกไม่พัง เพราะมีตัวดัก error) ·
  ฟังก์ชันฝั่ง DR 3 ตัว (`demand-mail-file` `energy-meter-admin` `integration-admin`) ตรวจ login กับ Supabase จริงแบบเขียนตายตัว ⇒ 401 ·
  🚫 Telegram = ไม่ใช้บน INET (user 10/12 · ตัดทั้งใน edge + ล้าง token ในฐาน · `20261210f`)
- 🔌 **ทางเข้าฐาน = VIP `192.168.200.10` พอร์ต `5000` (อ่าน/เขียน)** · `5001` = อ่านอย่างเดียว ห้ามใช้กับระบบนี้ · account ที่ INET ให้: `thaisummit_admin` (ดูแลฐาน · ใช้กับ db-setup-job) /
  `thaisummit_app` (ไม่ได้ใช้ — บริการต่อด้วย role ใน 01_roles.sql) · ⚠️ ถ้าหลัง VIP เป็นคลัสเตอร์สลับเครื่องได้ (5000/5001 แบบ Patroni+HAProxy) ตอนสลับ slot ของ realtime อาจหาย = realtime สร้างใหม่เอง
- 🔢 **ลำดับจริงที่ทำผ่านเว็บ:** ขั้น 4 (Secret esm-stack) → ขั้น 3 (db-setup roles) → ขั้น 5 → ขั้น 6 · ถ้า VIP ไม่ใช่ `192.168.200.1` ให้แก้ `DB_HOST` ใน ConfigMap `esm-stack-config` ให้ตรง
- ⏰ **cron ไม่ได้ติดมากับฐาน** (schema `cron` ไม่ได้ copy) และงานบน cloud เขียน URL `*.supabase.co` ตายตัว (Main 15 งาน · DR 11 งาน · 7 งานของ DR ยิง `net.http_post`)
  🔴 **ห้ามลอกงาน cron จาก cloud มาตรงๆ** = INET ยิงฟังก์ชันของระบบจริง → แจ้งเตือนซ้ำ · ต้องเขียนใหม่ชี้ `esm-functions`/`esm-dr-functions` ·
  ✅ 17/12 ตรวจของจริง: **pg_cron อยู่ฐาน `postgres` · pg_net อยู่ `thai_summit_esm`** · INET ตั้งงาน SQL ล้วน 15 ตัวไว้เองแล้ว ·
  Job 10 (`10_cron_inet.sql` รันที่ฐาน postgres) เติมแค่งาน HTTP 14 ตัว ด้วย `cron.schedule_in_database` ให้ไปรันใน thai_summit_esm
- 📦 **Job ย้ายไฟล์** `openshift/storage-job/`: ต้นทางอ่านอย่างเดียว (ตัวยิงยอมแค่ list/download) · ไม่ทับไฟล์ปลายทาง · ชื่อซ้ำขนาดต่าง = รายงานให้คนตัดสิน ·
  แก้ `copy-storage.mjs` แล้วต้อง `node selftest.mjs` + `node gen.mjs` ใหม่ (ConfigMap = สำเนา)

## แบบเดิม (20/11 · ฐานรวมบน image supabase/postgres) — เก็บไว้อ้างอิง ไม่ได้ใช้

1. **สร้างกุญแจชุดใหม่** (เครื่องที่ไว้ใจได้ · ครั้งเดียว): `node inet/stack/gen-keys.mjs > .env`
2. **VM ฐานข้อมูล**: ลง Docker · copy โฟลเดอร์ `inet/stack/vm/` + `.env` · `docker compose up -d`
3. **ยกข้อมูล**: `inet/10_dump_source.sh` → `inet/20_build_target.sh` (รวมฐาน) → `inet/30_verify.sh` ต้อง ✅
4. **ทดสอบ**: `BASE=<ลิงก์> ANON_KEY=… SERVICE_ROLE_KEY=… DB_URL=… node inet/stack/local/smoke-test.mjs` ต้อง 🎉

## ซ้อมในเครื่อง (ไม่ต่อของจริง · ยังเป็นแบบฐานรวม — ลิงก์ DR :8081 ชี้บริการชุดเดียวกับ Main)
```
cd inet/stack/local && node ../gen-keys.mjs > .env && docker compose up -d --build
BASE=http://localhost:8000 DB_URL=postgresql://postgres:<รหัส>@127.0.0.1:54322/postgres node smoke-test.mjs
```
เครือข่ายที่ออกเน็ตผ่าน proxy: เพิ่ม `-f docker-compose.proxy.yml` (ดูหัวไฟล์)

## กับดักที่เจอตอนซ้อม (แก้แล้วทั้งหมด)
| อาการ | สาเหตุ | แก้ที่ |
|---|---|---|
| realtime ล้มวน `channel name cannot exceed 63 bytes` | `RELEASE_COOKIE` ยาวเกิน | gen-keys สร้างแยก 56 ตัว |
| storage ล้มวน `EACCES mkdir` | ดิสก์ไม่ให้ UID สุ่มเขียน | OpenShift ใส่ fsGroup ให้เอง · ในเครื่องมี `storage-perms` |
| ฟังก์ชันที่ cron/Telegram เรียกโดน 401 | router ทางการตรวจ JWT เหมาทั้งหมด | `FUNCTIONS_VERIFY_JWT` รายชื่อตรงกับ cloud |
| ผู้ใช้เดิม login ไม่ได้ `Database error querying schema` | GoTrue อ่าน NULL ใน `auth.*` ไม่ได้ | ของจริงไม่มี NULL (วัดแล้ว) + ตาข่ายใน `20_build_target.sh` และ `plainpg/01_roles.sql` |
| Import YAML แล้ว ConfigMap ขึ้น `Error:` เปล่า (Secret ผ่าน) | ไฟร์วอลล์หน้าเว็บ INET บล็อกคำขอที่มีคำสั่ง SQL/สคริปต์เป็นข้อความ (04/12) | ConfigMap ทุกตัวใช้ `binaryData` (base64) — gen.mjs ทำให้เอง · 🔴 `01_roles.sql` ถูกบล็อกแม้เป็น base64 ⇒ **ห้ามบีบ/เข้ารหัสเนื้อไฟล์ให้ไฟร์วอลล์อ่านไม่ออก = หลบระบบความปลอดภัยของ INET** · ใช้ `3-run-from-git.yaml` (pod ดึงจากรีโป) หรือให้ INET รันเอง |
| ประตูตอบ 502 หลังรีสตาร์ทบริการ | nginx จำ IP เก่า | เฉพาะ docker ในเครื่อง — OpenShift ใช้ IP ของ Service คงที่ |
