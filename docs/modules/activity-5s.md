# ♻️ กิจกรรม 5S (`/activity-5s` · act02 · Main project)

> โค้ด `src/pages/activity5s/**` · ตาราง `act02_*` (Main) · สิทธิ์เขียนตารางตรง = `act_5s:manage`
> คนที่ไม่มีสิทธิ์นั้น (เจ้าของพื้นที่ · ทีมมาตรฐาน · ทีมวิชาการ · หัวหน้าทีมตรวจ) เขียนผ่าน **ฟังก์ชัน security definer** ที่ตรวจสิทธิ์จากทีม 5S ของปี (`act02_team` ↔ `profiles.employee_id → employees.employee_id_code`)

## สิทธิ์ตามทีม — `act02_issue_rights(ปี)` (jsonb · จอใช้ซ่อน/โชว์ปุ่ม · ด่านจริงอยู่ในฟังก์ชันเขียน)
| คีย์ | ใคร |
|---|---|
| `owner_areas` | owner ของพื้นที่ (ส่งผลแก้ Issue) |
| `auditor` | auditor · audit_lead · audit_deputy (ยืนยัน/ตีกลับ Issue) |
| `committee` | admin · chairman · vice · advisor (ทุก unit) |
| `coordinator` | role admin unit ว่าง = ผู้ประสานงาน 5S (บันทึกใบตรวจนอกช่วงแผนได้) |
| `plan_all` / `plan_teams` | วางแผนทุกทีม: act_5s:manage · ประธาน/รอง/ผู้ประสานงาน · หัวหน้า/รองหัวหน้าทีมตรวจประเมิน (unit audit) · ทีมตัวเอง: audit_lead/audit_deputy (คอลัมน์ team A–I) |
| `std` | ทีมมาตรฐาน (role standard หรือ unit standard) · ประธาน/รอง/ผู้ประสานงาน · act_5s:manage |
| `academic` | ทีมวิชาการ (role academic หรือ unit academic) · ประธาน/รอง/ผู้ประสานงาน · act_5s:manage |
| `member` | ใครก็ได้ในทีม 5S ปีนั้น (Active) · act_5s:manage |

## แผนตรวจ = ช่วงวันที่ (2026-12-05)
- `act02_audit_plan.start_date/end_date` (not null) · `month/week` ยังอยู่ — trigger `act02_audit_plan_dates` คิดจากวันเริ่มเสมอ (จอเก่าแก้เดือน/สัปดาห์ = คิดช่วงใหม่ 7 วัน)
- เขียน: policy เดิม (act_5s:manage) **หรือ** `act02_audit_plan_team_write` = `act02_can_plan(year, team)` (ตรวจทั้งแถวเดิม + แถวใหม่)
- จอ: ฟอร์มเลือกทีมได้เฉพาะที่มีสิทธิ์ (`_teams`) · ช่วงทับรอบอื่นของพื้นที่เดียวกัน/รอบซ้ำ/ยาวเกิน 31 วัน = บันทึกไม่ได้ (`SECTIONS.plan.check`)
- คัดลอกจากปีที่แล้ว = เลื่อนวันที่ไป 1 ปี (`shiftYear`)

## ใบตรวจตามช่วงแผน — `auditWindow()` ใน `dash.js`
- Committee: วันที่ตรวจต้องอยู่ในช่วงของพื้นที่นั้น + ทีมตรงแผน (ฟอร์มสลับทีมให้เองเมื่อช่วงนั้นมีทีมเดียว) · ผูก `act_audit_plan` ของรอบนั้น
- Self: วันที่ตรงช่วง Committee ของพื้นที่นั้น = ช้าไปแล้ว (ต้องก่อนวันเริ่มรอบ) · นอกช่วง = ได้
- นอกช่วง = บันทึกไม่ได้ + บอกช่วงที่ถูก · ผู้ประสานงาน 5S / role admin ของแอป ติ๊ก "บันทึกนอกช่วงแผน" ได้ · **ตรวจที่จอเท่านั้น** (คนบันทึกใบตรวจทุกคนถือ act_5s:manage — ฝั่ง DB แยกไม่ได้)
- ใบเดิมที่ไม่เปลี่ยนวันที่ ไม่ตรวจซ้ำ (ประวัติที่นำเข้าก่อนมีช่วงวันที่)
- Edit Data แยก 2 ส่วน: ตรวจประเมิน: Self / ตรวจประเมิน: Committee (`EDIT_SECTIONS` · `AUDIT_SEC_TYPE`)

## Issue ติดตามแก้ไข (2026-12-05) — `issues5s.jsx`
ข้อ ≤ 3 → Issue OPEN · กำหนดเสร็จ = วันก่อนวันเริ่มรอบถัดไปตามแผน (`dueByNextPlan` · ใช้ `start_date`) · owner ส่งผล (`act02_issue_action`) → ผู้ตรวจยืนยัน/ตีกลับ (`act02_issue_verify`) · เกินกำหนดคิดสด (`issueState`)

## แจ้งปัญหามาตรฐาน (2026-12-05) — `std5s.jsx` · ตาราง `act02_std_issue`
OPEN → IN_PROGRESS → CLOSED · เลข `STD-<พ.ศ.>-NNN` (advisory lock) · `act02_std_open` (member · รูป 16:9 + รายละเอียด) · `act02_std_progress` / `act02_std_close` (std · ปิดต้องมีรูปหลังแก้ + รายละเอียด) · รูป `act-public/5s/std/<ปี>/` (policy `act_public_std_write` = `act02_is_member()`)

## อบรมพนักงานใหม่ (2026-12-05) — `training5s.jsx` · ตาราง `act02_training` (1 แถว/พนักงาน)
รายชื่อ = `employees.is_active` และ `start_date` ≥ `act02_setting.training_since` (ไม่มี = 1 ม.ค. ปีนี้) · ไม่มีวันเริ่มงาน = ไม่ขึ้น แต่จอบอกจำนวน · `act02_training_mark` / `_unmark` (academic)

## Dashboard → สถานะติดตาม — `follow5s.jsx`
รอบตรวจ (`roundStats`: Self ก่อนรอบ · Committee ตรวจแล้ว · ค้างพ้นช่วง) · Issue · ปัญหามาตรฐาน · อบรม — อ่านไม่ได้ = เขียนบนการ์ด

Migration: `20261205_act02_issue_followup_main.sql` · `20261205b_act02_plan_range_std_training_main.sql` (ย้อนกลับอยู่หัวไฟล์)

## 🧹 ตรวจความถูกต้องของข้อมูล 05/12 (5S + Smart Factory · คำสั่ง user)
ตรวจข้อความทุกคอลัมน์ของ `act02_*`/`act03_*` (ช่องว่างหัว-ท้าย · เว้นวรรคซ้อน · สระ/วรรณยุกต์ลอย · ค่าที่ต่างแค่ตัวพิมพ์) + ตรรกะวันที่/ความคืบหน้า/คะแนน — **สะอาด**
- แก้ 1 จุด: ประธาน 5S รหัส 1100487 ช่องชื่อว่าง → เติมชื่อจาก `act02_task` (`20261205f_act02_data_fix_main.sql` · ย้อนกลับอยู่หัวไฟล์)
- ไม่แก้ (ตั้งใจ): คนเดียวหลายบทบาท = ถูกต้อง · ชื่อต่างจาก `employees` แค่คำนำหน้า/เว้นวรรค · `act08_revision.ref` ยังเป็น "ีUsage" = ประวัติ ห้ามแก้ย้อน
- ⚠️ ให้เจ้าของทะเบียนพนักงานดู: หลายรหัสในทีมกิจกรรมไม่มีใน `employees` (พนักงานสำนักงาน) · รหัส 2103895 (ทีมพื้นที่ A07 HRM EXT) ไม่มีชื่อที่ไหนเลย · 2103570 อยู่ใน `employees` เป็นรหัส `TECH-JIG-04`
