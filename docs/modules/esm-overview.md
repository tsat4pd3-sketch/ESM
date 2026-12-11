# ESM Overview — 🧭 หน้าหลักนำเสนอภาพรวมโปรแกรม (`/esm-overview` · 2026-12-11)

> คำสั่ง user 11/12 (ก่อนเยี่ยมชม TCM Smart Factory 14/12): *"เอาหน้าประโยชน์ + ภาพรวมกลุ่มโรงงาน รวมเป็นหน้าหลัก ESM overview ·
> ไล่สเต็ป 1.ESM คืออะไร ทำอะไรได้ ทำงานยังไง แผนกไหน (workflow diagram) 2.ผลลัพธ์ = หน้าประโยชน์ 3.ภาพอนาคต = ข้อมูลรวมทั้งกลุ่ม
> 4.layout โรงงานที่พาเดินทัวร์"* · *"จุดนำเสนอ เดี๋ยวเราปักหมุดเอง ทำระบบปักหมุดแบบบอลลูน · ใช้คล้ายๆ หน้าผังโรงงาน"*

## โครง
| แท็บ `?tab=` | เนื้อหา | ไฟล์ |
|---|---|---|
| `what` ① | 4 เสา · **Workflow แยกตาม Loop** (swimlane 6 แผนก · ตามภาพที่ session ก่อนทำไว้) · ขั้นตอน 8 ขั้น/โมดูล · เหตุการณ์ข้ามแผนก · 10 แผนก | `esmOverview/WhatIsEsm.jsx` · `SwimlaneMap.jsx` · เนื้อหา `esmStory.js` |
| `results` ② | `LiveBenefits` ทั้งหน้า (แท็บย่อย `?lb=`) | `LiveBenefits.jsx` · 📄 `live-benefits.md` |
| `future` ③ | `GroupOverview` ทั้งหน้า (MOCKUP) | `GroupOverview.jsx` · 📄 `group-overview.md` |
| `tour` ④ | ผังโรงงาน + หมุดบอลลูนจุดนำเสนอ | `esmOverview/FactoryTour.jsx` |

- route เดิม `/live-benefits` → `?tab=results` · `/group-overview` → `?tab=future` (`LegacyTabRedirect`) · เมนูเหลือ 1 แถว
- **สิทธิ์ piggyback** — `canAccessPage('/esm-overview')` = มี `page:/esm-overview` **หรือ** `page:/live-benefits` **หรือ** `page:/group-overview`
  · แท็บ ② ③ โผล่ตามสิทธิ์หน้าเดิมของมัน (`permissions.js`)
- เนื้อหาขั้น ① = ค่าคงที่ใน `esmStory.js` ที่เดียว (ไม่ยิง DB) · ลิงก์ไปหน้าจริงโผล่เฉพาะหน้าที่ผู้ดูเปิดได้ (`canAccessPage`)
  · กล่องใน swimlane ชี้ route จริงทุกตัว (ตรวจ 11/12) — **เปลี่ยน route ของโมดูลใด ต้องแก้ `SWIM_NODES`/`SWIM_HANDOFFS` ด้วย**

## หมุดบอลลูน (ขั้น ④)
- ตาราง **`esm_tour_pins` (Main)** — `sort_order` · `label` (เลขบนหมุด ≤4 ตัว) · `title` · `note` · `pages` jsonb `[{to,label}]` ·
  `minutes` (0–240) · `is_alt` (ทางเลือก ไม่นับเวลารวม · บอลลูนฟ้าเส้นประ) · **`x`/`y` = % ของรูปผัง (null คู่กัน = ยังไม่ปัก)**
  · migration `20261211b_esm_tour_pins_main.sql` (seed 6 จุดตาม run of show 14/12 · ยังไม่มีพิกัด — user ปักเอง)
- RLS: อ่าน = `has_perm` 3 คีย์หน้า (เหมือน piggyback) · เขียน/ลบ = **`esm_overview:tour_edit`** (admin+manager ใน seed · ตั้งที่ /permissions)
  · ผูก `fn_audit` · GRANT ครบ 4 cmd
- ผัง = `<FactoryMiniMap>` ตัวกลาง (ผังเดียวกับ /factory-map) — เพิ่ม prop **`overlay`** (วาดทับกรอบรูป) + **`onMapClick(x%,y%)`**
  ค่า default = พฤติกรรมเดิมทุกจอ · กรอบรูปมี `data-minimap-box` ให้ลากหมุดคิดพิกัดได้
- ทุกการเขียนผ่าน `checkWriteRows(… .select('id'))` · ลบถาม `askConfirm` · จุดที่ยังไม่ปัก **เขียนบนจอว่ากี่จุด** ห้ามเดาตำแหน่ง
- harness: `audit/mockSupabase.js` มีตัวแต่งแถว `esm_tour_pins` ให้มีพิกัด (บอลลูนถูกวาดจริง · บางแถวยังไม่ปัก)
