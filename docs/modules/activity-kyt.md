# 🛡️ KYT (`/activity-safety?tab=kyt` · act04)

> 🦺 26/12 ย้ายเป็นกิจกรรมย่อยใน Safety (คำสั่ง user "KYT คือหนึ่งในกิจกรรม Safety") — ลิงก์เดิม `/activity-kyt` เด้งมาที่ใหม่ · กลยุทธ์/แผนงาน/คณะกรรมการใช้ของ Safety · สิทธิ์เห็นเมนูยังเป็น `page:/activity-kyt`
> เพิ่มกิจกรรมย่อยอื่น: 1 แถวใน `SAFETY_SUBS` (`utils/activityPages.js`) + 1 บรรทัดใน `BODY` (`pages/activitySafety/ActivitySafety.jsx`) + คีย์สิทธิ์ใน PAGE_GROUPS

> 2026-12-06 · loop smf01 · คำสั่ง user: *"ฟอร์ม KYT ออกแบบฟอร์ม แต่ละแผนกจะแต่งตั้งทีม ทำ KYT เดือนละครั้ง"*
> แทน Google Form "KYT Form Online" (แผนก · ชื่อกลุ่ม · รายชื่อสมาชิก · รูปแสดงการทำงาน · R1 รายละเอียดของปัญหา · R2 รายละเอียดการแก้ไข · R3 KYT Keyword · วิดีโอ ≤ 10 MB)

## สิ่งที่ user เคาะ (06/12)
- วิดีโอ **อัปเข้า ESM** จำกัด **10 MB** (user: "จำกัดวิดีโอถูกแล้ว") — ไม่ใช่วางลิงก์
- ความยาววิดีโอ: ฟอร์มเดิมเขียน **"ประมาณ 5 วินาที"** (user ยืนยัน 06/12 ว่าวินาทีจริง) ⇒ คลิป 5 วิ ≈ 2-5 MB เพดาน 10 MB เหลือเฟือ ไม่ต้องบีบ/ตัดคลิป
- ทีม KYT **ตั้งใน Setting** (แผนก + ชื่อกลุ่ม + สมาชิกจากทะเบียนพนักงาน) · ส่งรายเดือนแค่เลือกทีม รายชื่อขึ้นเอง แก้ได้
- **ไม่มีขั้นตรวจ/ให้คะแนน** — ส่ง = นับ
- **ไม่นำเข้าคำตอบเก่า** จาก Google Form — เริ่มในระบบ (ปีหน้าจะขยายพื้นที่)

## โครงหน้า (Safety › KYT)
| หัวข้อ (`?sec=`) | ไฟล์ |
|---|---|
| ภาพรวม (`summary`) · ผลงาน KYT (`works`) | `DashboardKyt.jsx` |
| บันทึก KYT รายเดือน (`record`) | `useEditKyt.jsx` |
| ทีม KYT รายแผนก (`groups`) | `useGroupSetting.jsx` |

ตรรกะล้วน (มีเทส) = `src/pages/activityKyt/kyt.js` · ตัวโหลด = `useKyt.js` · หน้าหลัก = `ActivityKyt.jsx`

## ฐานข้อมูล (MAIN · `20261206b_act04_kyt_main.sql`)
- `act04_group` — ทีมรายปี · `section` + `department` = **orgKey ของผัง (ข้อความ ไม่ผูก FK)** แบบ `employees.department`
  · 🔴 **ขึ้นทะเบียนใน `ORG_TEXT_REF` (`src/utils/orgNodeRefs.js`) แล้ว** — ลบ/เปลี่ยนชื่อส่วนงาน/แผนกที่ /org-setup นับ + ไล่แก้ทีม KYT ด้วย
  · unique (ปี, ส่วนงาน, แผนก, ชื่อกลุ่ม) · ทีมที่มีผล KYT **ลบไม่ได้** (FK restrict) → ให้ "ปิด"
- `act04_member` — สมาชิก (leader/member) · unique (ทีม, รหัสพนักงาน) · หายตามทีม (cascade)
- `act04_kyt` — **1 ทีม × 1 เดือน = 1 ใบ** (unique) · `attendees` = snapshot ผู้เข้าร่วม `[{code,name}]` · CHECK วันที่ต้องตรงปี/เดือน
- bucket **`act-kyt` ส่วนตัว** (รูปคน/หน้างาน) เพดาน 10 MB · `photo/<ปี>/…` · `video/<ปี>/…` · จอเปิดด้วย signed URL

## สิทธิ์ (3 ชั้น)
- `act_kyt:manage` (manager) = ตั้งทีม + แก้ผลได้ทุกแผนก
- `act_kyt:submit` (manager · supervisor · leader · dept_admin) = ส่ง KYT ของ **ทีมในส่วนงานที่แก้ได้**
  · จอ: `useKytWriteGate` → `canWriteUnit(ctx, group.section, { unknownTarget: 'block' })`
  · DB: `act04_can_write_group()` = `has_perm` + `app_all_units()` / `app_write_units()` (แหล่งเดียวกับ `UserContext.writeUnits`)

## กฎของโมดูล
- **% ส่ง = ครั้งที่ส่ง ÷ ครั้งที่ถึงกำหนด** (ทีมใช้งาน × เดือนที่ผ่านมาถึงเดือนนี้ · `kytMatrix`) · เดือนอนาคตไม่นับ · ทีมปิดไม่นับแต่ผลงานเดิมยังโชว์ · ไม่มีตัวหาร = "-" ห้าม 0%
- **ไฟล์**: รูป = `ImageCropModal` 16:9 1280px webp · วิดีโอบีบในเบราว์เซอร์ไม่ได้ ⇒ `assertKytVideo` ตรวจชนิด + ≤ 10 MB ก่อนอัป (ขึ้นทะเบียน `UPLOAD_SITES`)
  · ไฟล์ใหม่ = path ใหม่เสมอ · ไฟล์เก่าลบ **หลังบันทึกแถวสำเร็จ (นับแถว)** · บันทึกไม่ผ่าน = ลบไฟล์ที่เพิ่งอัป (ไม่ทิ้งไฟล์กำพร้า)
- **วิดีโอโหลดเฉพาะตอนกดเล่น** (ขอ signed URL ตอนกด) — ห้ามใส่ `<video src>` ตั้งแต่เปิดหน้า (egress 10 MB/ใบ × ทุกคนที่เปิด)
- Dashboard → ภาพรวม = การ์ด 4 ใบ → `StdBarChart` % ส่งรายเดือน (เป้า 100%) → ตาราง ทีม × 12 เดือน (✓/✗/·) → สรุปรายแผนก

## ยังไม่ทำ
- Export Excel ผล KYT (ยังไม่ได้ขอ · ถ้าทำต้องขึ้น `/doc-forms`)
- แจ้งเตือนทีมที่ยังไม่ส่งปลายเดือน (ในแอป · `notification_rules`)
