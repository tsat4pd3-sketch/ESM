# 🏢 ย้ายทั้งระบบขึ้น INET — ระบบชุดที่ 2 (one stop service) · เริ่ม 18/11/2026

> โหลด**เฉพาะเมื่อแตะงานย้ายขึ้น INET** · ของเดิม (Render + Supabase 2 project) **ยังเป็นระบบจริง** จนกว่า user สั่งสลับ

## 1. โจทย์ + สิ่งที่ user ตัดสินแล้ว (18/11)

| คำถาม | คำตอบ user |
|---|---|
| ย้ายอะไร | **ทั้งระบบ** — หน้าเว็บ + ฐานข้อมูล + login + ไฟล์ + realtime + edge function ไปอยู่ INET ที่เดียว ("one stop service") |
| วิธี | **ยกชุดเดิมไปรันบน INET** (โปรแกรม open source ชุดเดียวกับ Supabase) — **ไม่เขียนหลังบ้านใหม่** |
| ฐานข้อมูล | **รวม Main + DR เป็นฐานเดียว** · ~~04/12: ชุดทดลองใช้ 2 ฐานแยก (§12)~~ · 🔁 **21/12: กลับมารวมเป็นก้อนเดียว ทั้งฐานและไฟล์ (§15)** |
| ของเดิม | **ห้ามแตะ** — รันต่อเหมือนเดิม · ชุด INET มีไว้ลองใช้ + ให้ผู้บริหารเห็นก่อนขออนุมัติย้าย |
| ข้อมูล | ยกของเก่าไป**ครบ ไม่ตกหล่น** |
| จอสดไม่ขยับเอง (ต้องกด back/forward ถึงเปลี่ยน) ทั้งที่ websocket 101 · log realtime `schema "realtime" does not exist` + `MigrationsFailedToRun` (รอบ 2: `role "dashboard_user" does not exist`) | realtime สร้างแค่ตาราง ไม่สร้าง schema `realtime` (Supabase จริง image postgres สร้างให้) | `plainpg/07_realtime_schema.sql` ผ่าน Job `7-realtime-schema.yaml` ทั้ง 2 ฐาน แล้ว Restart rollout esm-realtime + esm-dr-realtime (09/12) |

🔴 **กฎ "ห้ามยุบ 2 project เป็น 1" ใน CLAUDE.md ยังใช้กับระบบเดิม** — การรวมเกิดเฉพาะ**ฐานใหม่บน INET**
เมื่อ user สั่งสลับจริงค่อยแก้กฎใน CLAUDE.md ในคอมมิทเดียวกับการสลับ

## 2. 🔴 กติกาความปลอดภัยของงานนี้ (ห้ามละเมิด)

1. **ต่อฐานเดิมได้แค่ "อ่าน"** — สคริปต์ทุกตัวที่แตะฐานเดิมตั้ง `default_transaction_read_only=on` ·
   ห้าม `apply_migration`/`execute_sql` ที่เขียนกับ project `ewhdfqwfwofivojtsizn` / `eyhclzkifitbhbljgoav`
2. **สคริปต์ที่เขียนต้องปฏิเสธเป้าหมายที่เป็นของเดิม** — ปลายทางมี `supabase.co` หรือ project id เดิม = หยุดทันที
3. **ดึงข้อมูลจากฐานเดิมนอกเวลากะ** (หลัง 17:30 / วันหยุด) — Micro instance โหลดหนักแล้วหน้างานช้า
4. ~~ไม่ merge เข้า `main` จนกว่า user สั่ง~~ → **user สั่ง merge 04/12/2026** (ไม่กระทบเว็บ Render — ไฟล์อยู่ `inet/` `docs/` `deploy/` ที่ build เว็บไม่อ่าน) · BuildConfig ของ INET ดึงจาก `main`
5. ห้ามย้าย Node-RED / เมล demand / Telegram webhook / GitHub Action มาชี้ INET จนกว่าวันสลับ

## 3. ของที่ต้องยก (วัดจากฐานจริง 18/11)

| | Main (`ewhdfqwfwofivojtsizn`) | DR (`eyhclzkifitbhbljgoav`) |
|---|---|---|
| PostgreSQL | 17.6 | 17.6 |
| ขนาดฐาน | 296 MB | 353 MB |
| ตาราง public | 157 | 197 |
| ผู้ใช้ login (`auth.users`) | **132** | 3 (ของเก่าไม่ใช้ — ไม่ยก) |
| bucket ไฟล์ | 13 | 6 (ชื่อไม่ชนกัน) |
| cron | 10 งาน | 10 งาน |
| publication realtime | `supabase_realtime` 19 ตาราง | `supabase_realtime` 21 ตาราง |
| extension เพิ่ม | — | `pg_trgm` · `pgstattuple` |
| vault secrets | 0 | 0 |

ร่วมกัน: `plpgsql` `pg_stat_statements` `uuid-ossp` `pgcrypto` `supabase_vault` `pg_cron` `pg_net` · edge function 25 ตัวใน `supabase/functions/`

## 4. ของที่ชื่อชนกัน — ตรวจครบทุกชนิดแล้ว (18/11 · อ่านอย่างเดียว)

ตรวจ: ตาราง · view · sequence · index · type · ฟังก์ชัน (ชื่อ+อาร์กิวเมนต์) · policy ของ storage · schema `archive`
**ชนจริงแค่ข้างล่างนี้ — นอกนั้นไม่มีชื่อซ้ำ**

| ของที่ชน | Main | DR | วิธีจัดการ |
|---|---|---|---|
| ตาราง `audit_log` (+ seq/pkey/2 index) | 108,452 แถว · id สูงสุด 109,327 · identity | 97,691 แถว · id สูงสุด 154,731 · identity | **รวมเป็นตารางเดียว** — เลื่อน id ฝั่ง DR (+ค่าชดเชย) + เพิ่มคอลัมน์ `src` (`main`/`dr`) ดู §5 |
| ตาราง `notifications` | 19,906 แถว | **0 แถว** | ทิ้งของ DR |
| ตาราง `profiles` | 132 แถว (ตัวจริง) | 3 แถว คนละโครง | ทิ้งของ DR + ฟังก์ชัน `current_user_is_admin`/`current_user_has_department` (ใช้แค่ใน policy ของ `profiles` DR เอง) + trigger `on_auth_user_created`→`handle_new_user` บน `auth.users` ของ DR |
| `fn_audit()` | อ่านชื่อคนจาก `auth.uid()`→`profiles` · trigger 96 ตัว | อ่านชื่อจากคอลัมน์แถว (`updated_by_name`…) + สวิตช์ `app.audit='off'` · trigger 137 ตัว | **เนื้อต่างกัน — เก็บทั้งคู่** เปลี่ยนชื่อของ DR เป็น `fn_audit_dr` (trigger ตามไปเองเพราะผูกด้วย oid) |
| `esm_schema_overview` `esm_schema_table` `fn_set_updated_at` `norm_person_name` | ✅ | ✅ | **md5 เนื้อตรงกันเป๊ะ** → ใช้ตัวเดียว (ข้ามตอน restore ฝั่ง DR) |
| cron `purge-audit-log` | มี | มี | เนื้อเหมือนกัน → เหลือตัวเดียว |
| schema `archive` | 49 ชิ้น | 160 ชิ้น | ชื่อไม่ชนกัน (ตรวจแล้ว) → ยกทั้งคู่ |

## 5. 🔴 กับดักที่เจอระหว่างวิเคราะห์ — ต้องจัดการ ไม่งั้นจอพัง/ข้อมูลรั่ว

### 5.1 สิทธิ์อ่าน `audit_log` ไม่เท่ากัน
- Main: policy `audit_log_read` = **`authenticated` เท่านั้น**
- DR: policy `audit_log_read` = **`anon,authenticated`** — `src/pages/OrderTrace.jsx` + `ProductHistory.jsx`
  อ่านผ่าน `supabaseDR` (= anon เสมอ)
- รวมตรงๆ แล้วใช้ policy ของ Main ⇒ **2 จอนั้นว่างเปล่า** · ใช้ของ DR ⇒ **anon อ่าน audit ของ Main ได้ (พนักงาน/สิทธิ์/4M) = รั่ว**
- ✅ ทางที่เลือก (ทดสอบผ่าน 18/11): **ตัดสินด้วยชื่อตาราง ไม่เพิ่มคอลัมน์ ไม่แก้เนื้อฟังก์ชัน DR**
  · ตาราง `public.audit_anon_tables` = รายชื่อตาราง DR ตอนรวม (ตัด `profiles`/`notifications`/`audit_log` ออก — ชื่อชน Main)
  · policy: `authenticated` อ่านทุกแถว · **`anon` อ่านเฉพาะ `table_name in audit_anon_tables`** = สิทธิ์เท่าเดิมทุกประการ
  · ไม่ใช้คอลัมน์ `src` เพราะ DR มีอีก 2 ฟังก์ชันเขียน audit เอง (`fn_monitoring_orders_replace` ·
    `fn_prod_order_cross_close_audit`) — ต้องไล่แก้เนื้อ = เสี่ยงกว่า
  · 🔴 ตาราง DR ใหม่หลังรวม ที่จออ่าน audit ผ่าน `supabaseDR` → ต้องเติมชื่อใน `audit_anon_tables`

### 5.1b FK ไป `auth.users` ของ DR
`user_signatures.user_id` · `production_shots.created_by` ชี้ `auth.users` — ฐานรวมใช้ผู้ใช้ของ Main
· วัด 18/11 ทั้งคู่ **0 แถว** ⇒ ไม่มีปัญหา · ถ้ามีแถวชี้ผู้ใช้ DR 3 คนเดิม → restore ล้มดังๆ (ไม่หายเงียบ)

### 5.2 งานล้าง audit ฝั่ง DR
`fn_audit_log_sweep()` (cron `audit-log-sweep`) ย้ายแถวเก่าของตารางใน `audit_log_retention` ไป `archive.audit_log_aged`
— ตารางในทะเบียนเป็นของ DR ล้วน (customer_shipping_orders · monitor_cells · stock_receipts · jig_checkpoints)
⇒ ทำงานบนตารางรวมได้เหมือนเดิม · `archive.audit_log_aged` ของ DR ต้องเลื่อน id ด้วยค่าชดเชยเดียวกัน

### 5.3 ที่อยู่เดิมเขียนตายตัว
- cron Main 4 งาน + DR 6 งาน เรียก `net.http_post('https://<ref>.supabase.co/functions/v1/…')` — DR มี header `Authorization` แนบ JWT เดิมด้วย
- `supabase/migrations/` มี URL ตายตัว 28 จุด (18 Main · 10 DR) — ไม่ต้องแก้ไฟล์เก่า แต่ cron ในฐานใหม่ต้องสร้างใหม่ด้วยที่อยู่ INET

### 5.4 หน้าเว็บ — ไม่ต้องแก้โค้ด
> 🔁 04/12 แบบ 2 ฐาน (§12): DR ชี้**ลิงก์ของตัวเอง (คนละ hostname)** ไม่ใช่ที่อยู่เดียวกับ Main — ยังไม่ต้องแก้โค้ดเหมือนเดิม
`src/supabaseClient.js` อ่าน `VITE_SUPABASE_DR_URL`/`VITE_SUPABASE_DR_KEY` อยู่แล้ว ⇒ build ชุด INET ตั้งให้ชี้ที่อยู่เดียวกับ Main
· client DR ยังเป็น anon เหมือนเดิม (กฎเหล็ก supabaseDR ยังจริง) · ตาราง DR ยังเปิด anon เหมือนเดิม — ไม่แย่ลง ไม่ดีขึ้น

## 6. ขั้นตอน (ข้ามขั้นไม่ได้)

| # | งาน | สถานะ |
|---|---|---|
| 1 | หน้าเว็บ ESM บน INET (ต่อ Supabase เดิม) | ✅ 18/11 |
| 2 | วิเคราะห์ของชน + ออกแบบการรวม (ไฟล์นี้) | ✅ 18/11 |
| 3 | สคริปต์ dump (อ่านอย่างเดียว) · รวม · นับเทียบ — `inet/` | ✅ 18/11 ซ้อมผ่านบนฐานจำลอง (`inet/test/run-local-test.sh`) |
| 4 | ซ้อมรวมด้วย**ข้อมูลจริง** (รันบน INET เป็น Job · รหัสฐานเดิมเก็บใน Secret ห้ามแปะแชท) | ⬜ |
| 5 | ตั้ง Supabase stack บน INET (ในรั้ว vFW · §6.1) | 🟡 ชุดติดตั้งพร้อม + ซ้อมในเครื่องผ่าน (20/11 · §9) — รอ INET ส่ง VM + โซน container |
| 6 | ยกข้อมูลรอบซ้อม + นับเทียบ 100% + ไฟล์ทุก bucket | ⬜ |
| 7 | build หน้าเว็บชุด INET ชี้ฐาน INET · ลองใช้ · ให้ผู้บริหารดู | ⬜ |
| 8 | วันสลับ (ถ้าอนุมัติ): หยุดบันทึก → ยกรอบสุดท้าย → นับเทียบ → ย้ายตัวส่งข้อมูลภายนอก | ⬜ |

## 6.1 ✅ โครงเครือข่ายบน INET — ตกลงทาง 2 (20/11 · user + INET เห็นตรงกัน)

INET เสนอ 2 ทาง (19/11) เพราะลูกค้าต้องการให้ **ฐานข้อมูลอยู่ VM แยกจากเว็บ**:
1. ~~VM ฐานข้อมูลในรั้วส่วนตัว (vFW Dedicate) + ต่อสายข้ามมาโซน container รวม (D2D)~~
2. ✅ **ย้าย container ของเราเข้า vFW Dedicate เดียวกับ VM ฐานข้อมูล** — ทุกอย่างอยู่ในรั้วส่วนตัวเดียว

```
             อินเทอร์เน็ต (มือถือ/คอมหน้างาน)
                        │  HTTPS เท่านั้น
               ┌────────▼──────── vFW Dedicate (รั้วส่วนตัว) ────────────┐
               │  container: หน้าเว็บ ESM · API · Login · ไฟล์ · Realtime  │
               │           │ เครือข่ายภายในรั้ว                         │
               │  VM: PostgreSQL 17 (ฐานรวม Main + DR) — ไม่เปิดออกนอกรั้ว │
               └──────────────────────────────────────────────────────────┘
```
🔴 **ฐานข้อมูลห้ามเปิดพอร์ตออกอินเทอร์เน็ต** — เบราว์เซอร์คุยกับ API เท่านั้น API คุยกับฐานข้างในรั้ว
· ~~หน้าเว็บที่ตั้งไว้ 18/11 ต้องตั้งใหม่ในรั้ว — ใช้ `deploy/inet-esm.yaml` เดิม~~ → ⛔ 16/12 เลิกใช้ `deploy/inet-esm.yaml` แล้ว (ต่อ Supabase จริง · §13) · หน้าเว็บชุดทดลอง = `esm-web` ใน `esm-stack.yaml`
· VM = ติดตั้ง PostgreSQL + extension เองได้ (ยืนยันกับ INET อีกครั้ง — §7 ข้อ 1)

## 7. คำถามที่ต้องให้ INET ตอบ (ก่อนขั้น 5)

1. **PostgreSQL** — ใช้บริการของ INET หรือรันเป็น container เอง · เวอร์ชัน (ต้อง **17** ตรงกับของเดิม) ·
   ติดตั้ง extension ได้ไหม: `pg_cron` `pg_net` `pg_trgm` `pgstattuple` `pgcrypto` `uuid-ossp` `supabase_vault` ·
   ได้สิทธิ์สร้าง role/schema เองไหม (ต้องสร้าง `anon` `authenticated` `service_role` + schema `auth` `storage`)
2. **รัน container ที่ต้องการ root ได้ไหม** (image Postgres ของ Supabase บางตัวต้องใช้ — ถ้า INET ให้ Postgres มาเองไม่ต้อง)
3. **ดิสก์ถาวร (Persistent Volume)** ได้กี่ GB · ข้อมูลวันนี้ ~650 MB + ไฟล์ ~400 MB · โตเดือนละ ~300 MB (ขอ ≥100 GB)
4. **ที่เก็บไฟล์แบบ S3** มีไหม (รูป/ไฟล์แนบ 19 bucket)
5. **backup อัตโนมัติ + ซ้อมกู้คืน** ใครทำ ทำบ่อยแค่ไหน
6. CPU/RAM ของ project · **ระบบล่มนอกเวลาทำการ ใครดูแล**
7. ออกอินเทอร์เน็ตได้ไหม (edge function ต้องเรียก Telegram API · Web Push)

## 8. สคริปต์ (`inet/`)

| ไฟล์ | ทำอะไร | แตะฐานเดิม? |
|---|---|---|
| `lib.sh` | ด่านกลาง: ปลายทางห้ามเป็นของเดิม · session ต้นทางบังคับ read-only | — |
| `10_dump_source.sh` | pg_dump 2 ฐาน + นับแถว/checksum **ใน snapshot เดียวกัน** + เก็บ publication/bucket/policy/cron/fn_audit | **อ่านอย่างเดียว** |
| `20_build_target.sh` | สร้างฐานรวมจากไฟล์ (ไม่ต่อฐานเดิม) — ตัดของชน · `fn_audit_dr` · รวม audit · publication · storage policy | ไม่แตะ |
| `sql/merge_audit.sql` | รวม `audit_log` (+1e9) · `archive.audit_log_aged` · policy anon | ไม่แตะ |
| `30_verify.sh` | เทียบจำนวนแถว + checksum ทุกตาราง · audit แยกส่วน Main/DR · auth.users | ไม่แตะ |
| `test/run-local-test.sh` | ซ้อมทั้งท่อบนฐานจำลอง + พิสูจน์ตัวตรวจจับของหายได้ + ด่านปฏิเสธฐานเดิม | ไม่แตะ |

**ผลซ้อม 18/11 (ฐานจำลอง ไม่ใช่ข้อมูลจริง):** ตรวจ 13 ตาราง ผ่านหมด · trigger DR→`fn_audit_dr` · id audit ไม่ชน ·
anon เห็น audit DR แต่ไม่เห็นของ Main · แอบลบ 1 แถวแล้วตัวตรวจจับได้ · ปลายทาง `….supabase.co` ถูกปฏิเสธ
· แก้ 3 จุดที่ซ้อมเจอ: `\copy` ใช้ตัวแปรไม่ได้ · boolean ของ bucket ออกเป็น `t` · ตัวตรวจนับ archive ซ้ำ

**ยังไม่ทำ:** ย้ายตัวไฟล์ storage (ต้องใช้ service key ของเดิม — ใส่เป็น Secret บน INET) ·
cron 20 งานใหม่ด้วยที่อยู่ INET · deploy edge function 25 ตัว · ตั้ง Supabase stack บน INET (รอ §7)

## 9. ชุดติดตั้งระบบบน INET (`inet/stack/` · 20/11/2026)

คู่มือติดตั้ง → `inet/stack/README.md` · เวอร์ชันโปรแกรมตามชุดทางการของ Supabase self-host ณ 20/11
(Postgres **17.6.1.136** = รุ่นเดียวกับของเดิม · GoTrue v2.197.0 · PostgREST v14.18 · Realtime v2.148.3 ·
Storage v1.89.12 · Edge runtime v1.77.9) · ประตูใช้ nginx แทน Envoy (ไม่ใช้ root บน OpenShift)

**ผลซ้อมในเครื่อง 20/11** (ทุก container ของแอปรันด้วย UID สุ่มเหมือน OpenShift):
- smoke test **15/15**: login · REST + RLS · ภาษาไทย · realtime · storage · functions (JWT รายฟังก์ชัน) · หน้าเว็บ + F5
- ยกข้อมูล (ฐานจำลอง) ลง Supabase Postgres จริง → `30_verify.sh` ผ่าน → **ผู้ใช้เดิม login ด้วยรหัสเดิมได้** ·
  สิทธิ์ authenticated/anon เหมือนเดิม · trigger audit ฝั่ง DR ทำงาน → smoke ซ้ำหลังย้ายผ่านหมด

**ข้อมูลจริงที่วัดเพื่อยืนยันว่าการย้าย login ใช้ได้ (อ่านอย่างเดียว 20/11):** `auth.users` 133 คน
ทุกคน `instance_id=0000…` · ยืนยันอีเมลแล้ว · รหัส bcrypt · คอลัมน์ token/เวลา **NULL = 0** · `auth.identities` 133 แถวครบ

**edge functions — `verify_jwt` บน cloud (ใช้เป็นต้นฉบับของ `FUNCTIONS_VERIFY_JWT`):**
ตรวจ JWT = `create-user` `delete-user` `reset-user-password` `integration-admin` `demand-mail-file` · ที่เหลือไม่ตรวจ
· `telegram-webhook` มีในรีโปแต่**ไม่เคย deploy** · `send-notification-router-probe` อยู่บน cloud แต่**ไม่มีในรีโป** (ตัวทดสอบ — ไม่ยก)
· ⚠️ ยังไม่ได้เทียบว่าโค้ดในรีโป = ตัวที่ deploy อยู่บน cloud ทุกตัว (ทำก่อนวันสลับ)
· ฟังก์ชันโหลด library จาก esm.sh/jsr/npm ตอนรัน ⇒ **container ต้องออกอินเทอร์เน็ตได้** (ถาม INET)

**ยังไม่ได้ทำ:** รันบน OpenShift จริง (`openshift/esm-stack.yaml` ตรวจแค่รูปแบบ) · ย้ายตัวไฟล์ storage ·
cron 20 งานด้วยที่อยู่ใหม่ · ความลับของ functions (Telegram ฯลฯ) · Studio/SQL Editor สำหรับแอดมิน

## 10. คำตอบจาก INET (24/11/2026) + ผลต่อแผน

แผนผังจริง = "Project 23 VM" (ทั้งบริษัท) · ESM วาง: **container = VLAN 2 (Kubernetes/Rancher)** ·
**ฐานข้อมูล 3 เครื่อง = VLAN 1 (Cloud AHV)** · **รูป/ไฟล์ = S3 ใน VLAN 4** (INET ยืนยัน)

| คำถาม | INET ตอบ | ผลต่อแผน |
|---|---|---|
| ทางเข้าจากนอก/มือถือ | เข้า IP Public ได้ · ลูกค้า map domain เองได้ | ต้องขอ IT บริษัททำ DNS + ใบรับรอง HTTPS · ❓ยังไม่ได้คำตอบว่าโรงงานอยู่บน MPLS ไหม |
| timeout websocket (จอสด) | ทดสอบแล้วปรับค่าได้ | ทดสอบจอสดค้าง > 1 ชม. ตอน POC |
| PostgreSQL 17 + extension | ได้ · INET ติดตั้ง extension ให้ | ต้องส่งรายการ extension + ข้อกำหนด §10.1 · ใช้ image ของ Supabase บน VM ไม่ได้แล้ว ⇒ ต้องมีสคริปต์สร้าง role/schema ของ Supabase บน Postgres ทั่วไป |
| backup | snapshot ระดับ VM มีให้ · backup รายตาราง = addon เพิ่ม | เสนอ: snapshot + `pg_dump` รายคืนลง S3 ของเราเอง (ไม่ต้องซื้อ addon) + ซ้อมกู้คืน |

### 10.1 ข้อกำหนดฐานข้อมูลที่ต้องส่ง INET
- extension: `pg_cron` `pg_net` `pg_trgm` `pgstattuple` `pgcrypto` `uuid-ossp` (`supabase_vault` ใช้อยู่แต่ไม่มีความลับเก็บ — 0 แถวทั้ง 2 ฐาน วัด 18/11)
- 🔴 **`wal_level = logical`** + replication slot ว่าง ≥ 5 — จอสด (realtime) อ่านการเปลี่ยนแปลงผ่าน logical replication
- 🔴 **ฐาน 3 เครื่องเป็น HA** ⇒ ถามว่าสลับเครื่องอัตโนมัติด้วยอะไร · แอปต่อผ่านที่อยู่เดียว (VIP) · logical slot ตามไปเครื่องใหม่ไหม
  (PG17 มี failover slot — ถ้าไม่ตั้ง หลังสลับเครื่องจอสดเงียบ) · `pg_cron` รันเฉพาะเครื่องหลัก
- role ระดับ superuser หรือสิทธิ์สร้าง role/schema 1 ครั้งตอนตั้ง (role ของ Supabase: `anon` `authenticated` `service_role` `authenticator` `supabase_auth_admin` `supabase_storage_admin` `supabase_admin` ฯลฯ)

## 11. ทาง B — dump จากหน้า INET เอง ไม่ต้องรอวิศวกร (30/11/2026)

`inet/stack/openshift/dump-job/` · ไม่เสียค่า Supabase (ไม่ใช้ Restore to new project — $14.83/เดือน)
- `1-setup.yaml` (วางได้ทุกเวลา): Secret `esm-dump-source` (ผู้ใช้กรอก connection string เองในหน้า INET) ·
  ดิสก์ `esm-dump-work` 5Gi · ConfigMap สคริปต์ · `2-run.yaml` (วางหลัง 17:30) = Job `esm-dump`
- 🔴 ConfigMap = สำเนาของ `inet/lib.sh` + `10_dump_source.sh` + `run-dump.sh` — **แก้สคริปต์แล้วต้องรัน `gen.mjs` ใหม่**
- ด่านใน `run-dump.sh`: เวลา 08:00–17:30 จ–ส = หยุด · ยังไม่กรอก Secret · พอร์ต 6543 · ต่อไม่ได้แยก firewall/รหัสผิด ·
  ไม่พิมพ์ connection string ลง log · `backoffLimit: 0` (ล้มแล้วไม่ยิงฐานจริงซ้ำ)
- ซ้อม 30/11 (UID สุ่ม · สคริปต์ read-only · ฐานจำลอง): ด่าน 4 แบบหยุดถูกต้อง · รันจริงผ่าน
- ⚠️ ยังไม่รู้ว่าโซนนี้ (`cust-tsm-atp-01` = โซนรวม) ต่อออก Supabase พอร์ต 5432 ได้ไหม — Job บอกเองตอนรัน
- ⚠️ Backups ของ Supabase เป็นแบบ PHYSICAL ⇒ **ไม่มีปุ่ม Download** · ปุ่ม Restore ในแท็บ Scheduled = ทับฐานจริง ห้ามกด

## 12. 🔁 เปลี่ยนเป็น "2 ฐาน" สำหรับชุดทดลอง (04/12/2026 · คำสั่ง user "2 ฐานไปก่อน")

**ที่มา:** INET copy เสร็จ 03/12 แบบ**แยก 2 ฐาน** บน PostgreSQL **ธรรมดา** (ไม่ใช่ image supabase/postgres) ที่ `192.168.200.1`:
Main → `thai_summit_esm` (269 ตาราง · ~667k แถว · func/trigger/FK/policy ตรง) · DR → `thai_summit_2` (328 ตาราง · ~647k แถว · ตรง)
ย้ายมาแค่ schema `public` `archive` `auth` · **ไม่มี** `storage` `realtime` `cron` `net` · role ที่ INET สร้าง = `anon` `authenticated` `service_role` (NOLOGIN) เท่านั้น

**ตัดสิน:** ใช้ 2 ฐานตามที่ copy ไว้ — **ไม่รวมฐาน** (§4–5 ยังจริง แต่พักไว้จนกว่าจะตัดสินวันย้ายจริง)
- ข้ามขั้นที่เสี่ยงที่สุด (รวมฐาน · ของชน 8 จุด · audit_log) · โครงเหมือน Supabase วันนี้ 1:1 · โค้ดหน้าเว็บไม่ต้องแก้
- ราคา: บริการฝั่ง DR อีกชุด (rest · realtime · storage · functions) — ตัวเล็ก อยู่ INET ที่เดียวเหมือนกัน

**ชุดติดตั้ง:** `inet/stack/plainpg/` (SQL ให้ INET รัน) + `inet/stack/openshift/esm-stack.yaml` (แก้เป็น 2 ฐานแล้ว) · คู่มือ `inet/stack/README.md`

### 12.1 🔴 กับดักที่เจอตอนออกแบบ 2 ฐาน (ห้ามรื้อ)
1. **DR ต้องคนละ hostname — ห้ามเป็น path ใต้ลิงก์หลัก** — supabase-js (2.105) ตั้งชื่อที่เก็บ session = `sb-<hostname ส่วนแรก>-auth-token`
   ⇒ host เดียวกัน = client DR หยิบ session ของ Main แล้ว refresh token เองที่ `/auth/v1` ของ DR → ล้ม → ลบ session ที่ใช้ร่วม = **ผู้ใช้หลุด login**
   ⇒ ประตูมี 2 พอร์ต (`:8080` Main · `:8081` DR) + 2 Route · ลิงก์ DR ตอบ CORS เอง (บน cloud = Kong)
2. **ฟังก์ชันอ่าน `SUPABASE_URL` = "โปรเจคของตัวเอง"** (cloud deploy แยก 2 โปรเจค) ⇒ container functions **2 ตัว** image เดียวกัน
   (`esm-functions` ชี้ Main · `esm-dr-functions` ชี้ DR) — ตัวเดียว = `ingest-energy` ฯลฯ เขียนลงฐาน Main ผิดที่
3. **replication slot ชื่อซ้ำข้ามฐานไม่ได้** (ชื่อเป็นของทั้งเครื่อง) ⇒ realtime 2 ตัว `SLOT_NAME_SUFFIX` = `main` / `dr`
4. **RLS ไม่ใช่ปัญหา** (INET รายงานว่า "user ที่ไม่ใช่ superuser เห็นข้อมูลว่าง") — แก้ด้วยชั้นบริการ: PostgREST ต่อด้วย
   `authenticator` (NOINHERIT) แล้ว `SET ROLE` ตาม JWT · `01_roles.sql` ลอกคุณสมบัติ role จาก cloud จริง (timeout 3s/8s · service_role bypassrls)
   🔴 **ห้ามปิด RLS · ห้ามให้ API ต่อด้วย superuser** · superuser ตัวเดียว = `supabase_admin` ของ realtime (เหมือน self-host ทางการ)
5. **schema `auth` ต้องเป็นของ `supabase_auth_admin`** (GoTrue alter ตารางตอน migrate) — `01_roles.sql` ย้ายเจ้าของทั้ง schema
6. **storage ไม่ได้ย้ายมา** ⇒ `01` สร้าง schema ว่าง · storage-api สร้างตารางเองตอนเปิดครั้งแรก · แล้ว `03_storage_*.sql`
   ใส่ bucket (Main 15 · DR 6) + policy (55 · 20) ที่ลอกจาก cloud 04/12 · policy อ้าง `has_perm()`/`profiles` ไม่ระบุ schema ⇒ ต้อง `search_path = public` ตอนสร้าง
7. **realtime ต้องมี wal2json** (plugin ของ Postgres ไม่ใช่ extension) — PostgreSQL ธรรมดาไม่มีมาให้ · `90_verify.sql` ลองสร้าง slot ชั่วคราวให้รู้

### 12.2 สิ่งที่ยังไม่ทำงานในชุดทดลอง (รู้แล้ว · ไม่บล็อกการลองใช้)
- **cron 26 งาน + แจ้งเตือน** — VM ไม่มี `pg_cron`/`pg_net` · trigger ที่เรียก `net.http_post` (`fn_notify_push` · `four_m_wf_notify`/`four_m_wf_on_status`)
  → **Job 10 `inet/stack/openshift/db-setup-job/10-cron.yaml`** (17/12):
    · รอบแรก 17/12 ✅ ขั้นล้าง token Telegram (`20261210f`) ผ่าน (token 0 · ห้อง 0) · ❌ ขั้น cron หยุดที่ด่าน ไม่ได้ตั้งงานเลย —
      **ของจริงบน INET (ตรวจด้วย Job อ่านอย่างเดียว): pg_cron อยู่ฐาน `postgres` (`cron.database_name`) · pg_net อยู่ `thai_summit_esm` (`pg_net.database_name`)** ·
      🔴 **INET ตั้งงาน SQL ล้วนไว้แล้ว 15 งาน** (`esm-*` 11 · `ts2-*` 3 · `purge-cron-logs` · ผู้ใช้ `postgres` · ตารางเวลา/คำสั่งตรง cloud ·
      รันสำเร็จทุกรอบตั้งแต่ 10/12 · **ปิดไว้ 5:** สแกน LPA 3 · สแกนกะว่าง · สแกนตำแหน่งประจำ) — ไม่อยู่ในรีโป
    · เขียนใหม่ 17/12: **ไม่แตะ 15 งานนั้น** (ตั้งซ้ำ = ฟาร์ม EXP บวก 2 รอบ/วัน) · เติมแค่ **HTTP 14 งาน** ที่ cloud มีแต่ INET ไม่มี ชื่อแบบ INET (`esm-*` Main · `ts2-*` DR) ·
      ตั้งที่ฐาน `postgres` ด้วย `cron.schedule_in_database(…, 'thai_summit_esm', 'postgres')` (รันในฐานที่มี pg_net · ในนาม postgres เหมือนงานเดิม — ผู้ใช้อื่นต้องใช้รหัสตอน pg_cron ต่อ = ล้มเงียบ) ·
      ด่าน+ทดสอบทางแยกเป็น `plainpg/10_cron_inet_check.sql` (ฐาน thai_summit_esm: token ต้องว่าง · ยิง `/gw-health` ทั้ง 2 ประตู) ·
      มีงานอื่นยิง `/functions/v1/` อยู่แล้ว = หยุด (กันยิงซ้ำ) · ย้อน = ถอด 14 งานด้วย jobid · **ไม่เอา `deploy-tick`** · ไม่แนบ JWT ·
      🔴 pg_net ยิงจาก **VM** ⇒ ใช้ลิงก์ route สาธารณะ · เทส `tests/test-cron.mjs` 27/27 (จำลอง 15 งานของ INET)
    · ✅ **รอบ 2 (`esm-db-cron-2`) ผ่าน:** HTTP 14 · ชี้ Supabase 0 · SQL ของ INET 15 · รวม 29 · `/gw-health` 200 ทั้ง 2 ประตู ⇒ **VM เรียก route ได้ ไม่ต้องขอ INET เปิดทาง** ·
      ⚠️ `cron.job_run_details` = succeeded แปลว่า *เข้าคิว pg_net แล้ว* ไม่ใช่ฟังก์ชันตอบสำเร็จ — ดูผลจริงที่ `net._http_response` (ฐาน thai_summit_esm · เก็บราว 6 ชม.)
    · 5 งานที่ INET ปิดไว้: **ไม่เปิดเอง** — ถาม user/INET ก่อน (สแกนพวกนี้สร้างแจ้งเตือนในแอปจากข้อมูลสำเนา)
  มี `exception when others` ครอบ ⇒ **การบันทึกไม่พัง** แค่แจ้งเตือนไม่ออก (ตรวจจาก migration 04/12)
- **ฟังก์ชันฝั่ง DR 3 ตัว** `demand-mail-file` `energy-meter-admin` `integration-admin` เขียนที่อยู่ Main ของ cloud ตายตัว
  (`MAIN_URL = 'https://ewhdfqwfwofivojtsizn.supabase.co'`) เพื่อตรวจ login ⇒ token ของ INET = 401
  → ✅ **แก้แล้ว 09/12 (`bdefdbcbd`)**: `Deno.env.get('MAIN_URL') || <url เดิม>` (Supabase ไม่ตั้ง = เดิมเป๊ะ · ไม่ต้อง deploy ขึ้น Supabase) · `esm-dr-functions` ตั้ง `MAIN_URL=http://esm-gateway:8080` ใน `esm-stack.yaml` ·
    ด่าน `grpEdgeBlocks.test.mjs` (15/12 ขยายให้จับ URL Supabase ทุกแบบในโค้ด edge ไม่ใช่แค่ `/functions/v1`) · ⏳ **มีผลบน INET เมื่อ build `esm-functions` ใหม่จาก main** (ข้อ 5 ในคิว group-platform)
- **ไฟล์ storage** — มี Job แล้ว (04/12) `inet/stack/openshift/storage-job/` · วัด 04/12: Main 1,051 ไฟล์ ~131 MB · DR 11,026 ไฟล์ ~611 MB (egress ~0.75 GB ครั้งเดียว) ·
  ต้นทางอ่านอย่างเดียว · ไม่ทับ · รันซ้ำข้ามที่มีแล้ว · ไม่ย้าย owner (policy storage ไม่มีตัวไหนอ้าง owner) · ทดสอบด้วยเซิร์ฟเวอร์จำลอง `selftest.mjs`
- Telegram / Web Push — ไม่ได้ใส่ secret

- **07/12 ทางเข้าฐานจาก container ใช้ได้แล้ว** — INET เปิดพอร์ต 5000/5001 · Job ทดสอบต่อทั้ง 2 ฐานผ่าน · `thaisummit_admin` = Superuser (เช็คด้วย `\du`)
- **07/12 ตั้ง role ผ่าน `db-setup-job/3-run-from-git.yaml`** — เว็บ INET บล็อก ConfigMap ที่มี `01_roles.sql` (แม้ base64) ⇒ pod ดาวน์โหลดไฟล์จาก GitHub เอง (ตรึง commit + sha256 · รีโป public) ·
  🔴 **ห้ามบีบ/เข้ารหัสเนื้อไฟล์เพื่อให้ผ่านไฟร์วอลล์ INET** — ถ้าทางดึงจากรีโปใช้ไม่ได้ ให้ INET รัน `01_roles.sql` เอง

### 12.3 ที่ต้องได้จาก INET
> **ผล 04/12:** ✅ wal_level · ✅ pg_cron (03/12) · ✅ pg_net (เฉพาะ `thai_summit_esm` — พอ ดู README) · ✅ ส่ง credential superuser + ที่อยู่ VIP ทางอีเมล ·
> ⏳ wal2json ยังไม่ยืนยัน (`90_verify` จะบอก) · ⏳ ใครเข้าเครื่องได้ · **ข้อ 1 ไม่ต้องให้ INET รันแล้ว** — เรารันเองด้วย Job `inet/stack/openshift/db-setup-job/`
1. รัน SQL ใน `plainpg/` ด้วย superuser (หรือให้สิทธิ์เรารันเอง)
2. `wal_level = logical` + ติดตั้ง wal2json (ไม่ได้ = จอสดไม่อัปเดตเอง แต่ใช้งานได้)
3. ติดตั้ง `pg_cron` + `pg_net` (รับปากไว้ 24/11 §10)
4. container ใน project `cust-tsm-atp-01` ต่อถึง `192.168.200.1:5432` ได้ไหม (pg_hba + firewall) — หรือต้องย้ายไป project ในรั้ว (§6.1)
5. ใครเข้าเครื่อง `192.168.200.1` ได้บ้าง (มีข้อมูลทั้งโรงงาน + รหัสผ่านผู้ใช้แบบเข้ารหัส)

## 13. 🪤 กับดักที่เจอตอนขึ้นระบบจริงบน INET (08–09/12/2026)

| อาการบนจอ | ต้นเหตุ | แก้ที่ |
|---|---|---|
| login ได้แต่ค้างหน้า loading · 403/401 `42501 permission denied for table profiles` | สำเนาฐานไม่พา GRANT ของ anon/authenticated มา | Job `esm-db-grants` (`inet/stack/plainpg/04_grants_*.sql`) — **รันซ้ำทุกครั้งที่ copy ฐานใหม่** |
| แถบแดง "เชื่อมต่อฐานข้อมูลไม่ได้" เป็นพักๆ · log PostgREST `Failed listening … pgrst channel` ทุก ~30 วิ | HAProxy/PgBouncer ตัด connection ว่าง + LISTEN ใช้ไม่ได้ | env `PGRST_DB_CHANNEL_ENABLED=false` + `PGRST_DB_POOL_MAX_IDLETIME=10` (แก้ schema แล้วต้อง restart esm-rest เอง) |
| งาน cron HTTP (Job 10) บางตัวตอบ 500 `prepared statement name is already in use` / `Could not query the database for the schema cache` (21/12) | ⏳ **สมมติฐาน ยังไม่ยืนยันบนของจริง:** `esm-dr-rest` (หรือ `esm-rest`) บน INET ขาด env 3 ตัวที่ `esm-stack.yaml` มีแล้ว (แก้ไฟล์ไม่ได้เปลี่ยน object ที่รันอยู่) | เช็ค/เติม `PGRST_DB_PREPARED_STATEMENTS=false` · `PGRST_DB_CHANNEL_ENABLED=false` · `PGRST_DB_POOL_MAX_IDLETIME=10` ทั้ง 2 deployment แล้วรัน Job อ่านผลซ้ำ |
| `Failed to fetch` ที่คำขอ URL ยาว (`.in(ids)`) | URL เกิน `large_client_header_buffers` 8k ⇒ 414 ไม่มีหัว CORS | `large_client_header_buffers 4 64k` ใน `inet/stack/gateway/nginx.conf` |
| **502 Bad Gateway** ที่คำขอ URL ~4 KB ขึ้นไป (ทั้งที่แบ่งชุดแล้ว) | PostgREST ตอบหัว `Content-Location` = URL ทั้งเส้น ⇒ หัวคำตอบเกิน `proxy_buffer_size` 4k | `proxy_buffer_size 64k` (ระดับ http ใน nginx.conf) |
| CORS บล็อก `x-retry-count` ตอน supabase-js ยิงซ้ำ | หัวนี้ไม่อยู่ใน Allow-Headers ของประตู DR | เติมใน `add_header Access-Control-Allow-Headers` |
| build ค้าง **New** · Events `exceeded quota` | BuildConfig ไม่ตั้ง resources = ได้ค่าเริ่ม 500m/1Gi เกินโควต้า project | ตั้ง `spec.resources.requests` ต่ำใน BuildConfig (`esm-stack.yaml`) · แก้ใน console = แก้บรรทัด `resources: {}` เดิม ห้ามเพิ่มซ้ำ |
| esm-rest ต่อ 5002 แล้วพัง | PostgREST ต้องผ่าน PgBouncer (5000) · 5002 = ต่อ primary ตรง ใช้กับ auth/storage/realtime เท่านั้น | `DB_PORT` vs `DB_PORT_DIRECT` ใน ConfigMap `esm-stack-config` |
| (ไม่มีอาการบนจอ — **รั่วเงียบ**) ทดสอบบน INET แล้ว push/แจ้งเตือนเด้งถึงคนใช้ระบบจริง | ฟังก์ชัน 7 ตัวในฐาน Main (`fn_notify_push` · `four_m_wf_notify` · `fn_*_scan` ฯลฯ) ฝัง URL `https://<project>.supabase.co/functions/v1/…` แล้วยิงด้วย pg_net | Job `esm-db-cut-cloud` (`inet/stack/plainpg/06_cut_cloud_http.sql`) เปลี่ยน host เป็น `127.0.0.1:9` — **รันทุกครั้งที่ copy ฐานใหม่** · 🔴 ตอนย้ายจริงต้องชี้ URL ไปบริการบน INET แทน (ไม่งั้นแจ้งเตือนเงียบทั้งระบบ) · รันแล้ว 09/12 = Main 7 ตัว / DR 0 |
| **(ไม่มีอาการผิด — สับสนว่าเปิดตัวไหน)** หน้าเว็บบน INET เห็นข้อมูลเมื่อวาน ทั้งที่ฐานสำเนาหยุด 03/12 · และเวอร์ชันไม่อัปเดตตาม Render | ลิงก์ `esm-<project>.apps…` = Deployment `esm` ของขั้น 1 (18/11 · `deploy/inet-esm.yaml`) **ต่อ Supabase ตัวจริง** + build จาก branch เก่า ไม่ใช่ชุดทดลอง | 16/12 ปิด Deployment `esm` (0 pod) · หัวไฟล์ yaml เขียนว่าเลิกใช้ · ชุดทดลอง = `esm-gateway-<project>.apps…` (หน้าเว็บ `esm-web` จาก main) · 🔴 **บน INET ไม่มี build อัตโนมัติ** (trigger แค่ ConfigChange) ⇒ อยากได้เวอร์ชันล่าสุดต้องกด Start build `esm-web`/`esm-functions` เอง |
| กดบันทึกที่ `/energy` ตั้งค่าตู้ / `/integrations` แล้วขึ้น **"Failed to send a request to the Edge Function"** (ไม่ใช่ 401) | ประตู DR (`:8081`) ตอบ CORS preflight เอง แต่ Allow-Headers ไม่มี `x-esm-token`/`x-esm-apikey` ที่ฟังก์ชัน DR 3 ตัวใช้ ⇒ เบราว์เซอร์ไม่ยิงคำขอเลย (บน Supabase ฟังก์ชันตอบ OPTIONS เอง จึงไม่เคยพัง) | 16/12 เติมใน `inet/stack/gateway/nginx.conf` + ด่าน `inetGatewayCors.test.mjs` (หัวที่ฟังก์ชันไหนอนุญาต ต้องอยู่ในประตู DR) · มีผลเมื่อ build `esm-gateway` ใหม่ · 🔴 BuildConfig บน INET ทุกตัวต้องมี `resources` (ไม่งั้นติดโควต้า — เจอซ้ำที่ `esm-functions` 16/12) |
| ผ่านประตูแล้ว แต่ฟังก์ชัน DR ตอบ **"ล็อกอินหมดอายุ — ออกแล้วเข้าระบบใหม่"** แม้ login ใหม่ | Deployment `esm-dr-functions` บน INET สร้างก่อนเติม `MAIN_URL` ใน `esm-stack.yaml` (09/12) ⇒ ฟังก์ชันถอยไปตรวจ token กับ Supabase ตัวจริง = ไม่รู้จัก token INET | 16/12 เติม env `MAIN_URL=http://esm-gateway:8080` ที่ Deployment → Environment (บันทึกแล้ว pod ใหม่ขึ้นเอง) → บันทึกผ่าน ✅ · 🔴 **แก้ `esm-stack.yaml` แล้ว ของบน INET ไม่เปลี่ยนตาม** — ต้องไปแก้ใน console เองทุกครั้ง · `esm-dr-functions` เคยถูกตั้ง 0 pod (ตอนโควต้าเต็ม) เปิดคืน 1 แล้ว |
| Job 9 (`9-push-reset.yaml`) — ป้องกันก่อนรัน | Secret `esm-db-admin` ชี้พอร์ต 5000 = PgBouncer ซึ่งไม่รับ startup param `options` ⇒ `PGOPTIONS` ที่ส่งกุญแจ VAPID ไม่ถึงฐาน | 17/12 Job ทับ `PGPORT=5002` (เครื่องหลักตรง) เฉพาะ Job นี้ |
| Job 10 รอบแรก — ขั้น cron หยุดที่ด่าน "pg_cron ติดตั้งที่ฐาน postgres" | เอกสารเขียนว่า pg_cron+pg_net อยู่ `thai_summit_esm` (เดาจาก "pg_net เฉพาะ thai_summit_esm") · ของจริง pg_cron อยู่ `postgres` และ INET ตั้งงาน SQL 15 ตัวไว้แล้วโดยไม่มีในรีโป — ถ้าด่านไม่หยุด งานจะไม่รันเลย และถ้าตั้งที่ postgres ตามไฟล์เดิม ฟาร์ม EXP จะรันซ้ำ | 17/12 Job อ่านอย่างเดียวตรวจค่าตั้ง+`cron.job` ก่อน แล้วเขียนไฟล์ใหม่ให้เติมเฉพาะที่ขาด · **บทเรียน: ก่อนเขียนลง DB ของ INET ให้ตรวจของจริงด้วย Job อ่านอย่างเดียวก่อนเสมอ อย่าเชื่อเอกสาร** |

## 14. ชุดทดลองฐานเปล่าให้โรงงานอื่น (16/12/2026 · คำสั่ง user)
> user: *"แยกเป็นถาดบ้างเลย แบบว่าเหมือนเป็นโปรแกรมเปล่า ๆ ไม่มีข้อมูลอะไรเลย … ให้ยูสเซอร์ที่เขาจะลองใช้ไปลองสร้างข้อมูลเอง"* + *"เก็บไว้ ล้างแค่ข้อมูลโรงงาน"* (เก็บตารางตั้งค่าระบบ) · ฐานสำเนาเดิม `thai_summit_esm`/`thai_summit_2` **ไม่แตะ**
- **รั่วเงียบที่ปิดแล้ว:** หน้าเว็บ 8 จุด (Checkin · DailyReport ×2 · MtnRepair · PMCheckData · PMSchedule · Tpm · `utils/notifyEvent.js`) เขียน URL edge ของ Supabase cloud ตายตัว ⇒ เว็บ INET ยิงแจ้งเตือนเข้าระบบจริง (ตัวส่ง 3 ตัวไม่ตรวจ JWT) ·
  แก้ด้วย `src/utils/edgeFnUrl.js`: build ที่ไม่ใช่ `IS_GROUP` (Render) = URL เดิมตัวต่อตัว · `IS_GROUP` = `VITE_SUPABASE_URL` (ไม่ตั้ง = path ตัวเอง ไม่ถอยไป cloud) · ด่าน `edgeFnUrl.test.mjs` (ห้ามเขียน `*.supabase.co/functions/v1/` ตายตัวใน `src/`)
- **สคริปต์ล้าง:** `inet/stack/plainpg/10_blank_plant.sql` — superuser · ทรานแซกชันเดียว · นับตรวจแล้ว rollback ถ้าเหลือ · **ไม่ส่ง `mode=apply` = ซ้อมอย่างเดียว** (21/12) · 2 ทาง: ฐานใหม่ `confirm=CLEAR_PLANT_DATA` / ฐาน INET เดิม `confirm=CLEAR_TSAT4_ON_INET` · ฐานชื่อ `postgres` (= Supabase) หยุดเสมอ
  · **เก็บ 8 ตาราง:** `role_permissions` `permission_catalog` `nav_groups` `notification_rules` `wf_defs` `wf_versions` `doc_forms` `doc_form_revisions` (คอลัมน์ FK ที่ชี้ตารางที่ถูกล้าง เช่น `created_by` `updated_by` `channel_id` = null)
  · **ล้าง:** public + archive ที่เหลือทั้งหมด (master data รวม) · auth ทั้งหมด (ยกเว้น `schema_migrations`) · `storage.objects` (bucket เก็บไว้)
  · ซ้อม 16/12 บน Postgres 16 ในเครื่องด้วย fixture ของ `inet/test/` + ตารางเก็บจำลอง: ด่านหยุดถูก · ฐานชื่อเดิมไม่ถูกแตะ · ล้างแล้วรันซ้ำได้
  · แยก TRUNCATE/DELETE แบบวนจนนิ่ง: ตารางที่ถูกชี้จากตารางนอกชุด TRUNCATE (ตารางเก็บ · ตาราง DELETE · schema อื่น) = DELETE (เช่น `wf_defs`→`profiles`→`employees`/`org_nodes`) · ตารางนอกรายการที่ชี้มาตารางที่ถูกล้าง = แค่แจ้ง NOTICE ไม่แตะ · ซ้อมซ้ำ 16/12 ด้วยโครง Main จำลอง (profiles ชี้ employees/org_nodes/auth.users) ผ่าน (รีวิว Codex บน PR 49)
- **โหมดกรุ๊ป (16/12 · user: INET = ระบบเดียวใช้ร่วมทั้งเครือ · ล้างข้อมูล TSAT4 ก่อนให้ทุกบริษัทลอง):** สคริปต์รู้เองเมื่อฐานมี schema `grp`
  ① `org_nodes` เก็บเฉพาะชั้นบน `company_group`/`spg`/`company`/`plant` (ส่วน/แผนก/ไลน์ลบ) ② `grp` เก็บตั้งค่า (`settings` `modules` `module_switches` `site_profile` `fn_backup` · `archive.grp_*`) ③ `grp` ล้างคน/ประวัติ (`super_users` `site_admins` `admin_log` `profile_home` `overview_nodes` `storage_object_plant` `template_log`)
  · ตรวจท้าย: แถวที่เก็บไว้ห้ามชี้โหนดที่ถูกลบ (เจอ = rollback ทั้งก้อน) · โหมดเดี่ยว: ขั้น null FK ตอนนี้ null เฉพาะ FK ที่ชี้ตารางที่ถูกล้าง (ซ้อมเทียบสคริปต์เก่า = ผลเท่ากันทุกตาราง)
  · ซ้อม 16/12 บน PG16: org_nodes 44 → 4 · profiles/auth/ประวัติ = 0 · ตั้งค่า grp + 8 ตารางเก็บครบ · รันซ้ำผ่าน · ไม่ใส่ confirm / ชื่อ `thai_summit_esm` = หยุด
  · ✅ **21/12 user เคาะ: เก็บข้อมูล TSAT4 ไว้ก่อน (ใช้พิสูจน์ว่าโรงงานอื่นมองไม่เห็น) แล้วค่อยล้างในฐานเดิม** ⇒ ไม่ต้อง copy ฐานใหม่ ไม่ต้องแก้ด่านชื่อฐานของไฟล์ group · ล้างผ่าน Job `db-setup-job/11-blank-tsat4.yaml` (`ACTION=check` ซ้อม → `wipe`)
    — ต้องรัน **Job 8 พร้อม `SUPER_EMAIL` ก่อน** (ไม่มี super = สคริปต์หยุด) · บัญชี super เก็บไว้ (รหัสผ่านเดิม · ผูกพนักงาน/ไลน์/ส่วนงาน = ว่าง) คนอื่นลบหมด
    — เก็บเพิ่มจากกติกา 16/12: ทะเบียนกลางทั้งเครือ (`grp.shared_tables` เช่น บริษัท · Cost Center · แคตตาล็อก KPI · หน่วยนับ) · ค่ากรุ๊ปของตารางค่าตั้ง (`grp.config_tables`) · `notification_settings` (กุญแจ push)
    — แก้บั๊กที่จะทำให้ฐาน DR ล้างไม่ได้ (มี `grp` แต่ไม่มี `org_nodes`) · FK ตรวจเองทุกเส้นที่ชี้ตารางที่ล้าง · เทส `plainpg/tests/test-blank-plant.mjs`
    — ⚠️ ล้างแล้วย้อนไม่ได้ (ต้อง copy จาก Supabase ใหม่) · ไฟล์จริงบน PVC storage ไม่ถูกลบ แค่เปิดจากแอปไม่ได้
  · 🔴 เฉพาะฐานที่ **ไม่มี** `grp` ตอนล้าง (ทาง ก · ฐานชุดกรุ๊ปเก็บ `cost_centers` ไว้แล้ว 21/12): ล้างแล้ว `cost_centers` ว่าง ⇒ ลำดับต้องเป็น **ล้าง → `20261221a` (ผังชั้นบน) → `20261222a` (Cost Center 707 รหัสใต้ 18 โรงงาน)** · ซ้อม 17/12 บน PG16 แบบ Job 8: ล้าง (cost_centers 2 → 0) → ผัง 8/26/18 → CC 707 ครบ 18 โรงงาน · รันซ้ำได้ · ย้อน E8 ได้ · ย้อน E7 ก่อน E8 = ถูกปฏิเสธ
- **ลำดับบน INET แบบแยกฐานใหม่ (ไม่ใช้แล้ว 21/12 — ใช้ Job 11 ล้างในฐานเดิม · เก็บไว้อ้างอิง):** ① INET copy 2 ฐานเป็นชื่อใหม่ ② รัน `10_blank_plant.sql` ทั้ง 2 ฐาน ③ แก้ `DB_NAME_MAIN`/`DB_NAME_DR` ใน ConfigMap `esm-stack-config` + PVC storage ก้อนใหม่ → `STEP=storage` ④ build `esm-web` ใหม่ + สร้างบัญชี admin คนแรกของโรงงานนั้น
- ⚠️ ยังไม่ได้ดูของจริง: ตารางที่เก็บอาจมีข้อความของโรงงานเดิม (เช่นเลขฟอร์ม FM ใน `doc_forms`)
- 🧹 **22/12 user สั่งรอบใหม่ (แทนรายการเก็บข้างบนในโหมดกรุ๊ป):** *"เวอชั่น inet จะไห้ล้าง ทุกอย่างเลย ยกเว้นเรา user tsat4pd3@… ที่เป็น admin ไห้ปรับเป็น adminระบบที่คุมได้ทุกอย่าง และเก็บแค่ เรื่อง จัดการสิทธิ์ ที่จำค่าปัจจุบันไว้เป็น default ที่เหลือ ล้าง ได้เลย"*
  · **เก็บ:** ชุดสิทธิ์ `role_permissions` `permission_catalog` `nav_groups` (ค่าปัจจุบัน = ค่าตั้งต้น) · บัญชี super คนเดียว (ปรับ `role=admin` + `all_units=true` · ตัวคุมทั้งเครือ = `grp.super_users` จาก Job 8 `SUPER_EMAIL`)
  · **เก็บเพราะเป็นโครงโปรแกรม ไม่ใช่ข้อมูลโรงงาน:** ผังกลุ่ม (`org_nodes` ชั้นบน · `companies` · `cost_centers` — ลงจากไฟล์ในรีโปโดย Job 8) · `notification_settings` (กุญแจ push ล้าง = แจ้งเตือนมือถือใช้ไม่ได้ทั้งเครือ) · `audit_log_retention` (cron กวาด audit อ่าน) · ตั้งค่า `grp`
  · **ล้างเพิ่มจากเดิม:** ทะเบียนกลางอื่นทั้งหมด (KPI · หน่วยนับ · ตำแหน่ง/เกรด/ประเภทลา · ฝ่าย · ชนิดกระบวนการ · ค่าคาร์บอน · เกณฑ์ EXP) · **กฎแจ้งเตือน `notification_rules`** (ล้าง = ระบบไม่ส่งแจ้งเตือนในแอปจนกว่าจะตั้งกฎใหม่) · แม่แบบ workflow · ทะเบียนฟอร์ม · ค่าตั้งต่อไซต์ทุกแถว (รวมค่ากรุ๊ป)
  · 🔁 **22/12 รอบ 2 (user "เก็บกฎแจ้งเตือนกับทะเบียนฟอร์มไว้ด้วย"):** เก็บ `notification_rules` `doc_forms` `doc_form_revisions` ทุกแถว (คอลัมน์ที่ชี้คนที่ถูกลบ = null) · `doc_forms.logo_url` = ว่าง (ไฟล์โลโก้ถูกล้างไปกับ storage ⇒ ใช้โลโก้ค่าเริ่มต้น)
- ⛔ **22/12 user เปลี่ยนใจ: ไม่ล้างแล้ว** — *"เราเปลี่ยนใจจะเอาของเรา ณ ปัจจุบัน ที่รันบนเรนเดอร์ไปใช้ต่อทั้งหมด แต่แค่ต้องไม่ให้ข้ามแพลนต์กันมั่ว"*
  ⇒ **ไม่รัน Job 11** (สคริปต์ล้างยังอยู่ ไม่ได้ลบ) · ลำดับ: Job 16 → Job 12 → Job 13 → build `esm-web` แบบ group → **Job 8 ต้องกรอก `SUPER_EMAIL`** → env hook → Restart `esm-rest`
  · ข้อมูลเดิมทั้งหมดเป็นของ TSAT-P4 (`grp.legacy_plant()` · Job 8 เติม `plant_node_id` ให้ทุกแถวเดิม) · ผู้ใช้เดิม = บ้าน P4
  · 🔴 `SUPER_EMAIL` ว่าง = ทะเบียน super ว่าง ⇒ `central` ถอยไปกติกานำร่อง (ใครแก้ P4 ได้ = แก้ทะเบียนกลางของทั้งเครือได้) — ต้องกรอกเสมอ
  · ทะเบียนกลาง (`grp.shared_tables`) ทุกโรงงานอ่านได้ แก้ได้เฉพาะ super · ผังองค์กรส่งคืนเฉพาะกิ่งโรงงานของบัตร (`20261211a`)
  · สำเนานี้ = ภาพ ณ เวลา dump · ของที่บันทึกบน Render หลังจากนั้นไม่ตามมา ⇒ วันย้ายจริงต้อง dump + Job 16 + Job 12/13/8 ซ้ำอีกรอบ (หยุดเขียนบน Render ก่อน)
  · ทาง ก (ฐานไม่มี `grp`) = รายการเก็บ 8 ตารางเดิมไม่เปลี่ยน · เทส `test-blank-plant.mjs` 43 ข้อผ่าน (PGlite)
  · **Job 11 รูปแบบเดียวกับ Job 12/13** (หน้า INET รับ): ตรรกะอยู่ `plainpg/11_blank_run.sh` · Job 8 ใช้ `plainpg/fetch_verified.sh` วนรายการ `8-group-files.sha256` แทน while-read ใน YAML · ด่าน `inetJobYamlShape.test.mjs`

## 15. 🔁 รวมเป็น "esm" ก้อนเดียว — ฐาน + ไฟล์ (21/12/2026 · คำสั่ง user)
> user: *"ตอนแรก ที่แยก ทั้ง db storeage เพราะ เราลองฟรีtier"* · *"ตอนนี้ จะรวมทั้ง db กับ storeage เป็น ก้อนesmก้อนเดียว"* · *"และจะเริ่มจาก0 ในส่วนของ storageเลย"* · *"เราจะไม่แยกบัคเกตแบบ supabse แล้ว"*
> ใช้กับ**ชุด INET เท่านั้น** — Render + Supabase เดิมยัง 2 project เหมือนเดิม (กฎใน CLAUDE.md ยังจริงกับระบบเดิม)

- 🔴 **พักไว้จนกว่าจะรวมฐานเสร็จ ห้ามรัน:** Job 4 · Job 8 · Job 11 (เขียนสำหรับ 2 ฐาน `thai_summit_esm`/`thai_summit_2`) · `storage-job` (~~ยกเลิก~~ → **ฟื้น 22/12** user "ย้ายรูปด้วย" · ดู §18)
- **ไฟล์:** S3 ของ INET (Object Storage) bucket จริง**ถังเดียว** · Secret `esm-s3` (`S3_ENDPOINT` `S3_ACCESS_KEY` `S3_SECRET_KEY` `S3_BUCKET`) · storage-api v1.89.12 ตั้ง `STORAGE_BACKEND=s3` · `GLOBAL_S3_BUCKET/ENDPOINT/FORCE_PATH_STYLE` · `TENANT_ID=esm`
  · ชื่อหมวดในโค้ด (`jig-images` ฯลฯ 26 หมวด · ไม่ซ้ำกันระหว่าง 2 ฝั่ง) = แค่โฟลเดอร์ `esm/<หมวด>/…` ในถังเดียว ⇒ ไม่ต้องแก้โค้ด (โค้ดชุดเดียวกับระบบเดิม)
  · ⏳ ยังไม่ได้ทดสอบต่อ S3 จริง
- **ฐาน:** รวม DR (`thai_summit_2`) เข้า `thai_summit_esm` — ไม่สร้างฐานชื่อใหม่ เพราะ `pg_net` ผูกกับฐานนี้แล้ว (ย้าย = ให้ INET แก้ค่าเครื่อง + รีสตาร์ท) · `thai_summit_2` เก็บไว้เป็นทางถอย
  · วัดของชนใหม่ 21/12 (public ของ Supabase 2 ฝั่ง): ตาราง `audit_log` ตัวเดียว · ฟังก์ชัน `fn_audit` `fn_set_updated_at` `esm_benefits_rollup` `esm_schema_overview` `esm_schema_table` `norm_person_name` · bucket ไม่ชน (ของชนอื่นใน §4 ถูกถอดไปแล้ว 20/12) — ⏳ ต้องเช็คซ้ำบนฐาน INET จริง (สำเนา 03/12 ยังมีตารางเก่า)
- **ลำดับ:** ① ต่อ S3 (✅ 22/12 ผ่าน `S3 OK` · เหลือ DNS) ② สคริปต์รวมฐาน + ซ้อม (✅ 22/12) ③ (✅ ไฟล์ 23/12 · `group-platform.md` §ฐานเดียว · ⏳ ยังไม่รัน Job 8 บน INET) แก้ไฟล์กรุ๊ปให้เป็นฐานเดียว (ไม่ต้องมี Job 4 แยก) ④ (✅ ไฟล์ 23/12 · §16 · ⏳ ยังไม่รันบน INET) ยุบ service ฝั่ง DR · cron · ประตู ⑤ เปิดระบบกรุ๊ป ⑥ ล้าง TSAT4 เมื่อ user สั่ง
- **② สคริปต์รวมฐาน ✅ เขียน + ซ้อมบน PostgreSQL 17.6 และ 18.7 ในเครื่องแล้ว (ข้อมูลปลอม · 21-22/12) · ✅ **รวมจริงบน INET แล้ว 22/12 02:00** (ซ้อม 01:48 ผ่าน → `merge` `DONE` · 298 ตาราง + audit · 543,169 แถว · audit DR 66,791 แถวต่อจาก Main id สูงสุด 196,636 · โครงสร้าง/สิทธิ์ต่าง 0 · ใช้เวลารวม ~1 นาที) · ⇒ ตั้งแต่นี้ **`thai_summit_esm` = ฐานรวม** แต่ service ฝั่ง DR บน INET ยังชี้ `thai_summit_2` จนกว่าขั้น ④** · 🔴 **ฐานบน INET = Percona PostgreSQL 18.7 ⇒ Job ที่เรียก pg_dump/pg_restore ต้องใช้ image postgres:18** (pg_dump 17 คัดลอกฐาน 18 ไม่ได้ · ซ้อมรอบแรก 22/12 หยุดที่ขั้น 6 ก่อนแตะฐาน) · Job ที่ใช้แค่ psql ใช้ 17 ต่อได้ — `inet/stack/plainpg/12_merge_dr.sh` (+`12a_fingerprint.sql` `12b_merge_finish.sql` `12c_merge_undo.sql`) · เทส `inet/test/run-merge-dr-test.sh` · Job `db-setup-job/12-merge-dr.yaml`
  · `ACTION`: `check` อ่านอย่างเดียว → `rehearse` รวมจริงในทรานแซกชันเดียว ตรวจ แล้วคืนทั้งหมด → `merge` + `CONFIRM=MERGE_DR_INTO_ESM` → (ถอย) `undo` + `CONFIRM=UNDO_DR_MERGE`
  · ตรวจก่อนบันทึก: จำนวนแถว + checksum ทุกตาราง · โครงสร้าง/สิทธิ์/RLS/policy/trigger/ฟังก์ชันทุกชิ้น · ของเดิมฝั่ง Main ไม่เปลี่ยน — ไม่ตรงข้อเดียว = คืนทั้งก้อน · เจอชื่อชนที่ยังไม่ได้ตัดสิน = หยุดก่อนแตะฐาน
  · `thai_summit_2` อ่านอย่างเดียวเสมอ · 🔴 `undo` ลบข้อมูลที่บันทึกในตาราง DR หลังรวมด้วย ⇒ ใช้ก่อนเปิดให้คนใช้เท่านั้น · หลังรันไฟล์กรุ๊ปแล้วต้องย้อนไฟล์กรุ๊ปก่อน
  · ฟังก์ชันชื่อซ้ำแต่เนื้อต่าง: ของ DR ต่อท้าย `_dr` (`fn_audit_dr` · `esm_benefits_rollup_dr` — `LiveBenefits.jsx` เรียกชื่อใหม่เมื่อ `IS_GROUP`)
  · audit: id ของ DR +1,000,000,000 · ตัวนับของ Main เดินต่อเลขเดิม · 🔁 **ต่างจาก §5.1:** ไม่เปิดให้ anon อ่าน audit (ระบบกรุ๊ปส่ง JWT ผู้ใช้เสมอ) ⇒ ไม่มี `audit_anon_tables` · เว็บที่ build แบบไม่ใช่ group จะเห็น audit ฝั่งผลิตว่าง
  · 🔴 สร้างของด้วย role ชั่วคราว เพราะ "สิทธิ์ตั้งต้นของตารางใหม่" ในฐาน Main จะแถมสิทธิ์ anon ให้ตารางที่ยกมา (เช่น คอลัมน์ลับของ `integration_sources`)
  · ไม่รวมในสคริปต์นี้: bucket/policy ไฟล์ (ทำตอนต่อ S3) · งานตั้งเวลา `ts2-*` (ทำในขั้น ④)
- **ตรวจ S3:** `inet/stack/s3-check.sh` (Job `esm-s3-check3` · ต้องขึ้น `S3 OK`)
  · 22/12 ผลบน INET: DNS ใน cluster resolve `s3th-api-a.inet.co.th` ไม่ได้ (DNS สาธารณะได้ 203.154.134.129 · ทดสอบด้วย `hostAliases` ชั่วคราว · **ระยะยาวรอ INET ให้ endpoint/DNS ภายใน ห้ามฝัง IP ถาวร**) → ต่อติดแล้วตอบ `NoSuchBucket esm-00` — **bucket จริงชื่อ `esm`** (`esm-00` คือชื่อ project ในหน้า INET ไม่ใช่ bucket) · ถ้าไม่แน่ใจชื่อ bucket ให้รัน `inet/stack/s3-list.sh` (พิมพ์แค่ชื่อ bucket) · แก้เป็น `esm` แล้วผ่าน `S3 OK` (put 200 · get 200 · ไม่มี key = 404 · delete 204) · 🔴 Secret `S3_BUCKET` ยังมีขึ้นบรรทัดท้ายแม้พิมพ์ใหม่ (ฟอร์ม INET เติมเอง) ⇒ **storage-api ใส่ชื่อ bucket `esm` ตรงใน YAML ห้ามอ่านจาก Secret** (ชื่อ bucket ไม่ใช่ความลับ)

## 16. ④ ชี้บริการ DR + cron เข้าฐานรวม (23/12/2026 · คำสั่ง user "ย้าย cron กับชี้บริการ DR")
- **ประตู:** ลิงก์ DR (`:8081` · Route `esm-gateway-dr`) **ยังอยู่** (เว็บต้องคนละ hostname — §12) แต่ env ของ `esm-gateway`
  `DR_REST_HOST`/`DR_REALTIME_HOST`/`DR_STORAGE_HOST`/`DR_FUNCTIONS_HOST` = `esm-rest`/`esm-realtime`/`esm-storage`/`esm-functions` (ฐานรวม)
  · `esm-dr-*` 4 ตัว = `replicas: 0` เก็บไว้เป็นทางถอย · **ไม่แก้ nginx.conf / ไม่ build ประตูใหม่** (ปลายทางมาจาก env)
  · ทำไมไม่เปลี่ยน `DB_NAME_DR` เป็นฐานรวมแทน: realtime 2 ตัวบนฐานเดียว = tenant ชุดเดียวกันใน `_realtime` ถูก 2 ตัวจัดการ ·
    storage 2 ตัว = แถว `storage.objects` ตารางเดียวแต่ไฟล์อยู่คนละดิสก์ ⇒ ใช้บริการชุดเดียว
  · ฟังก์ชันฝั่ง DR (downtime-open-scan ฯลฯ) รันใน `esm-functions` (`SUPABASE_URL` = ประตู Main = ฐานรวม · มีตาราง DR ครบ)
  · cron HTTP `ts2-*` 10 ตัว ยิง `dr_fn` (ลิงก์ DR) ต่อได้เลย — ประตูส่งต่อให้ `esm-functions`
- **ไฟล์ (bucket/policy DR):** รวมฐานยกแค่ `public`/`archive` ⇒ `inet/stack/plainpg/15_storage_dr_merged.sql` เติม bucket DR 6 + policy 20 ในฐานรวม
  · 🔴 **ห้ามใช้ `03_storage_dr.sql` / `03_storage_main.sql` กับฐานรวม** — 2 ไฟล์นั้นลบ policy ทั้งตาราง (ล้าง policy Main 55 + ด่านโรงงานกรุ๊ป `grp_plant_*`) · `03_storage_main.sql` ปฏิเสธเองแล้วเมื่อเจอ `archive.dr_merge_log`
  · ย้อน `15_storage_dr_merged.rollback.sql` (bucket ที่มีไฟล์แล้วไม่ลบ) · เทส `tests/test-storage-merged.mjs`
- **cron SQL `ts2-*` 3 ตัว** (INET ตั้งให้รันใน `thai_summit_2` — ฐานนั้นไม่ได้ตั้งอ่านอย่างเดียว ⇒ ยังรันอยู่ทุกวัน):
  `14_cron_merged.sql` (ฐาน `postgres`) ย้ายด้วย `cron.alter_job(jobid, database := 'thai_summit_esm')` คงชื่อ/เวลา/คำสั่ง
  · `ts2-audit-log-sweep` + `ts2-pm-refresh-plans` → ฐานรวม · `ts2-purge-audit-log` → ฐานรวมแต่ **ปิด** (ซ้ำกับ `esm-purge-audit-log` — audit_log ตารางเดียวแล้ว · ไม่มีตัว Main ที่เปิดอยู่ = เปิดไว้)
  · ด่าน: `14_cron_merged_check.sql` (ฐานรวมมี `fn_audit_log_sweep(integer)` `pm_refresh_all_plans()` `audit_log_retention` `archive.audit_log_aged`) ·
    มีงานอื่นใน `thai_summit_2` = หยุด · ฐานรวมมีงานเรียกฟังก์ชันเดียวกัน = หยุด · pg_cron ไม่มี `alter_job(database)` = หยุด
  · ⚠️ `alter_job` งานของผู้ใช้ `postgres` ต้องต่อด้วยผู้ใช้ที่มีสิทธิ์ superuser — ไม่มี = ล้มทั้งก้อน ไม่แตะงาน
  · ย้อน `14_cron_merged.rollback.sql` (คืน 3 ตัวไป `thai_summit_2` เปิดอยู่ = สภาพ 17/12) · เทส `tests/test-cron-merged.mjs`
- **Job 13** `db-setup-job/13-merged-services.yaml` รัน check → storage → cron · `ACTION=rollback` ย้อน cron → storage
- **ลำดับบน INET:** ① Job 13 → ② แก้ env 4 ตัวของ `esm-gateway` (Deployment → Environment) → ③ scale `esm-dr-rest`/`realtime`/`storage`/`functions` = 0
  → ④ ลองเปิดหน้า DR (downtime/MTN/PM) บนเว็บ INET · **ถอย:** env กลับ `esm-dr-*` + scale 1 → Job 13 rollback → (ถ้าถอยการรวมฐาน) Job 8 rollback → Job 12 undo
  · ระหว่างนี้เว็บ INET ยังเป็นแบบเดิม (DR = anon) ใช้ได้ เพราะตาราง DR ในฐานรวมยังเปิด anon จนกว่า Job 8 (`20261223a`)

## 17. 🔄 ดึงสำเนาใหม่จาก Supabase ทั้งชุด (22/12/2026 · คำสั่ง user "เอาแบบดึงสำเนาใหม่ทั้งชุด")
> ที่มา: build `esm-web` จาก main แล้วหน้าแดชบอร์ดขึ้น `Could not find the table 'public.wf_dashboards'` — ฐาน INET = สำเนา 03/12 · migration หลังจากนั้น ~107 ไฟล์ยังไม่ลง ⇒ เลือก "ดึงใหม่ทั้งชุด" แทนไล่ลง migration ทีละไฟล์ (ข้อมูลจะถูกล้างอยู่แล้ว แต่โครงสร้างได้ตรง Render 100%)
- **ขั้น dump (อ่านอย่างเดียว · ไม่แตะฐาน INET) ✅ ไฟล์พร้อม:** `dump-job/3-secret-disk.yaml` (Secret `esm-dump-source` + ดิสก์ `esm-dump-work` · ไม่มี ConfigMap) → `dump-job/4-run-from-git.yaml` (รูปแบบ Job 12 · ดึง `inet/lib.sh` `inet/10_dump_source.sh` `dump-job/run-dump.sh` จาก GitHub ตรึง sha · image `postgres:18`) · หลัง 17:30 เท่านั้น
  · ⏳ ยังไม่เคยลองว่าโซน INET ต่อออก Supabase พอร์ต 5432 ได้ (§11) — Job บอกเองตอนรัน
- **ขั้นนำกลับเข้าฐาน INET ✅ เขียน + ซ้อมแล้ว 22/12 (PostgreSQL 18.7 ในเครื่อง · `inet/test/run-refresh-test.sh` 28 ข้อผ่าน · ต่อด้วย Job 12 rehearse ผ่าน):** Job `db-setup-job/16-refresh-from-dump.yaml` → `plainpg/16_refresh_run.sh` (+`16_refresh_pre/auth/post.sql` · รายการไฟล์ `16-refresh-files.sha256`)
  · **ทับในฐานเดิม ไม่ drop ฐาน** (`pg_net` + cron ของ INET ผูกชื่อฐาน) · ฐานละ 1 ทรานแซกชัน: ลบ `public`+`archive` → restore → นับแถวเทียบ `*_counts.tsv` ของ dump → ไม่ตรง = คืนทั้งก้อน · `ACTION=check` ซ้อมก่อนเสมอ · `restore` + `CONFIRM=REFRESH_INET_FROM_DUMP`
  · ของนอก public/archive ที่ผูกอยู่: trigger (เช่นบน `auth.users`) + policy = จดแล้วใส่คืน · storage = `03_storage_*` · publication = `02_realtime_*` · ของอื่นที่จะหายไปกับการลบ (เช่นวิวใน schema อื่น) = **หยุดทั้งก้อน + บอกชื่อ**
  · บัญชี: GoTrue บน INET migrate โครง `auth` แล้ว ⇒ ไม่ restore ทับ — โหลดเข้าตารางพัก (ทุกคอลัมน์ text) แล้ว**เพิ่มเฉพาะคนที่ INET ยังไม่มี** ด้วยคอลัมน์ที่ตรงกัน · บัญชีเดิมไม่แตะ (รหัสผ่านเดิม)
  · สิทธิ์ (GRANT) มาจาก dump เอง (ไม่ใช้ `04_grants_*` ที่เป็นรายการวันที่ 08/12) · บรรทัดที่อ้าง role ภายในของ Supabase ที่ INET ไม่มี = ตัด + นับใน log
  · 🔴 ของลับจาก Supabase ห้ามค้างหลังจบทรานแซกชัน: `push_subscriptions` ลบ · กุญแจ push = คืนกุญแจของ INET (ไม่มี = ว่าง + ต้องรัน Job 9) · token Telegram ล้าง (`20261210f`) · URL cloud ในฟังก์ชันตัด (`06`)
  · มีระบบกรุ๊ป (schema `grp`) แล้ว = หยุด (ถอย Job 8 ก่อน) · ลำดับหลังจบ: Job 12 → Job 13 → Job 8 → Job 11 → Restart rollout `esm-rest`
  · ⏳ ฝั่ง DR: `auth` ของ `thai_summit_2` ไม่ได้เติม (dump ไม่มี) — ถ้าตาราง DR ชี้ผู้ใช้ใหม่ restore จะล้มทั้งก้อน (ซ้อม `check` บอกก่อน)

## 18. ย้ายรูปจาก Supabase เข้า INET (22/12/2026 · user "ย้ายรูปด้วย")

> เปลี่ยนจากการตัดสินใจ 21/12 (ไฟล์เริ่มจากศูนย์) — user เก็บข้อมูลเดิมทั้งหมด (§17 ⛔) จึงย้ายรูปด้วย
- **ขนาด (วัด 22/12 อ่านอย่างเดียว):** Main 1,177 ไฟล์ ~126 MB (employee-photos 58 · ojt-files 17 · signatures 15) · DR 11,637 ไฟล์ ~700 MB (mtn-images 352 · jig-images 264 · demand-mail 30) · egress ~0.8 GB ครั้งเดียว
- **ปลายทาง:** `esm-storage` ตัวเดียว (ฐานรวม · ชื่อถัง 2 ฝั่งไม่ซ้ำ) · ตอนนี้ backend = ดิสก์ PVC `esm-storage-data` 20Gi ⇒ **ย้ายได้ไม่ต้องรอ DNS ของ S3** · วันเปลี่ยนเป็น S3 = ย้ายจากดิสก์ INET → S3 (ไม่กิน egress Supabase)
- **ขั้น 1/3** `storage-job/3-secret.yaml` — Secret `esm-storage-source` (secret key ใหม่ของ Supabase ใช้ครั้งเดียว · ย้ายเสร็จ = ลบ Secret + Revoke)
- **ขั้น 1.5 — Job 18** `db-setup-job/18-storage-main.yaml` → `plainpg/18_storage_main_sync.sql` (23/12 · เจอตอน DRY_RUN บน INET: ถัง act-cfo/act-kyt/act-kaizen/act-qcc/su-public "ปลายทางไม่มีถัง")
  · เหตุ: **Job 16 ดึงใหม่แค่ public/archive/auth — schema `storage` (bucket/policy) ไม่ถูกดึง** ⇒ INET ยังเป็นชุด 03/12 (policy 55 · Supabase 77 · ตัวเลข "ต้อง 55" ใน log Job 16 = ค่าเก่า)
  · ทำ: upsert bucket Main 20 + drop/create policy Main 77 (ลอกจาก Supabase 23/12 อ่านอย่างเดียว) · ลบ policy Main เก่าที่ Supabase เลิกแล้ว · ไม่แตะ policy DR 20 + `grp_*` · ไม่ลบ bucket
  · `check` → `apply` (`CONFIRM=SYNC_MAIN_STORAGE`) · ผลไม่ตรง (bucket 20/policy 77/นอกรายชื่อ 0/DR+กรุ๊ปเปลี่ยน 0) = ล้มทั้งก้อน · เทส `inet/test/run-storage-main-test.sh`
  · 🔴 วันย้ายจริง: Supabase เพิ่ม bucket/policy หลัง 23/12 ⇒ ต้องลอกใหม่ใส่ไฟล์นี้ก่อนรัน (เทียบ `select count(*) from pg_policies where schemaname='storage'` ฝั่ง Main)
- **ขั้น 2/3** `storage-job/4-copy-from-git.yaml` → `copy-storage.mjs` (ของเดิม 04/12) · ต้นทางอ่านอย่างเดียว · ไม่ทับ · รันซ้ำข้ามที่มีแล้ว · `DRY_RUN=1` นับก่อน · ต้องหลัง Job 13 (ถัง DR ในฐานรวม) · ถอด `gen.mjs` + YAML ConfigMap base64 แล้ว (ผิดกฎไฟร์วอลล์) · `selftest.mjs` ผ่าน
- **ขั้น 3/3** `db-setup-job/17-storage-urls.yaml` → `plainpg/17_storage_urls_run.sh` + `17_storage_urls.sql` — **ลิงก์เต็มในฐาน** (แอปเก็บผล `getPublicUrl()`):
  วัด 22/12 Main ~2.5k แถว (lpa_audits.auditor_sig_url 1,280 · employees.image_url 391 …) · DR ~20k ช่อง (mtn_orders ลายเซ็น/รูป/snapshot …)
  · แทน `https://<2 project>.supabase.co/storage/v1/` → `<PUBLIC_URL>/storage/v1/` ทุกคอลัมน์ text/varchar/json/jsonb/text[] ของตารางจริงใน public
  · ปิด trigger ระหว่างแก้ (ไม่เกิด audit · updated_at ไม่ขยับ) · ไม่แตะ `archive` + `audit_log` · ลิงก์ supabase ของ project อื่นไม่แตะ · เหลือ = ย้อนทั้งก้อน · ต้องรวมฐานแล้ว (`archive.dr_merge_log`)
  · ซ้อม `inet/test/run-storage-urls-test.sh` บน PG18: 21 ข้อผ่าน (รวม jsonb/array/generated/trigger/รันซ้ำ = 0)
- 🔴 **dump + Job 16 รอบใหม่ (วันย้ายจริง) = ลิงก์กลับเป็น Supabase + ไฟล์ใหม่ที่อัปหลัง dump ยังไม่ย้าย** ⇒ รันขั้น 2/3 (ข้ามไฟล์ที่มีแล้ว) + Job 17 ซ้ำทุกครั้ง
- ⏳ ลิงก์แบบ signed (`/object/sign/…?token=`) ใช้กับ INET ไม่ได้ (คนละ JWT secret) — ระบบไม่ได้เก็บแบบนี้ (เก็บ public URL) แต่ถ้าเจอใน log ให้รู้ว่าเป็นเหตุนี้

