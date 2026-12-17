# ESM Overview — 🧭 หน้าหลักนำเสนอภาพรวมโปรแกรม (`/esm-overview` · 2026-12-11)

> คำสั่ง user 11/12 (ก่อนเยี่ยมชม TCM Smart Factory 14/12): *"เอาหน้าประโยชน์ + ภาพรวมกลุ่มโรงงาน รวมเป็นหน้าหลัก ESM overview ·
> ไล่สเต็ป 1.ESM คืออะไร ทำอะไรได้ ทำงานยังไง แผนกไหน (workflow diagram) 2.ผลลัพธ์ = หน้าประโยชน์ 3.ภาพอนาคต = ข้อมูลรวมทั้งกลุ่ม
> 4.layout โรงงานที่พาเดินทัวร์"* · *"จุดนำเสนอ เดี๋ยวเราปักหมุดเอง ทำระบบปักหมุดแบบบอลลูน · ใช้คล้ายๆ หน้าผังโรงงาน"*

## โครง
| แท็บ `?tab=` | เนื้อหา | ไฟล์ |
|---|---|---|
| `what` ① | **สไลด์ธีม TSG R01** — ปก · วาระ · 4 เสา · Workflow แยกตาม Loop (swimlane) · e-Workflow · Dashboard Customize (**เนื้อหา 4 หน้า** · 14/12) | `esmOverview/WhatIsEsm.jsx` · `SwimlaneMap.jsx` (`SwimlaneSvg`) · เนื้อหา `esmStory.js` (`EWF_DECK`/`DASH_DECK`) · ธีม `src/lib/tsgDeckTheme.js` |
| `results` ② | `LiveBenefits` ทั้งหน้า (แท็บย่อย `?lb=`) | `LiveBenefits.jsx` · 📄 `live-benefits.md` |
| `future` ③ | `GroupOverview` ทั้งหน้า (MOCKUP) | `GroupOverview.jsx` · 📄 `group-overview.md` |
| `tour` ④ | ผังโรงงาน + หมุดบอลลูนจุดนำเสนอ | `esmOverview/FactoryTour.jsx` |

- route เดิม `/live-benefits` → `?tab=results` · `/group-overview` → `?tab=future` (`LegacyTabRedirect`) · เมนูเหลือ 1 แถว
- **สิทธิ์ piggyback** — `canAccessPage('/esm-overview')` = มี `page:/esm-overview` **หรือ** `page:/live-benefits` **หรือ** `page:/group-overview`
  · แท็บ ② ③ โผล่ตามสิทธิ์หน้าเดิมของมัน (`permissions.js`)
- เนื้อหาขั้น ① = ค่าคงที่ใน `esmStory.js` ที่เดียว (ไม่ยิง DB) · ลิงก์ไปหน้าจริงโผล่เฉพาะหน้าที่ผู้ดูเปิดได้ (`canAccessPage`)
- **ขั้น ① = เด็คสไลด์ธีม TSG Revision 01** (13/12 · คำสั่ง user "ใช้เทมเพลท TSG version ล่าสุด ทำเป็นรูปแบบนำเสนอ พาร์ท ESM คืออะไร")
  · 1 สไลด์ = `<svg viewBox="0 0 1333 750" data-theme="light">` (หน่วย 1/100 นิ้ว = สเปคเดียวกับ PPTX R01) · ข้อความใน `foreignObject`
  · สี/ฟอนต์/ตำแหน่งหัวเรื่อง-footer จาก `src/lib/tsgDeckTheme.js` (สีแบรนด์อยู่ใน src/lib ⇒ ไม่โดนด่าน colorRatchet · colorsweep ข้าม svg)
  · พื้นขาวทุกหน้ารวมปก/ปิด · เขียวเข้มเฉพาะ headline box/หัวตาราง · footer โลโก้ + THAI SUMMIT GROUP + เลขหน้า (ปกไม่มี · ปิดไม่มีเลขหน้า)
  · ลำดับสไลด์ = `SLIDES` · **14/12 user สั่งย่อ "เนื้อหาเยอะไป อยากให้จบ 4-5 หน้า ไม่รวมปก/วาระ · ตัดหน้าสุดท้าย"** ⇒ ตัดหน้าจุดส่งต่อ · ขั้นตอน 5 Loop · เหตุการณ์ข้ามแผนก · 10 แผนก · หน้าปิด
    เพิ่ม e-Workflow + Dashboard Customize (ถอดจาก `e-workflow.md` ของที่ลงจริง) · ข้อมูลเก่า (`WORKFLOWS`/`DEPARTMENTS`/`STORY_FLOWS`/`SWIM_HANDOFFS`) ยังอยู่ใน `esmStory.js` · ข้อความล้นกรอบ = ห้ามลดฟอนต์ต่ำกว่า 11pt
  · คุม: ◀ ▶ · ลูกศร/PageUp/PageDown/Home/End · เลขสไลด์ · ปุ่มเต็มจอ (Fullscreen API) · กดกล่อง swimlane/รายการ Loop = ไฮไลต์ Loop นั้น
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
- **ปุ่ม "ขยายผัง (ซ่อนแผงตั้งหมุด)"** (14/12 · คำสั่ง user) — ซ่อนคอลัมน์รายการจุด + ปุ่มแก้หมุด/เพิ่มจุด แล้วผังกินเต็มกว้าง สูงเท่าที่เหลือของจอ (`height=null`)
  · **default = ซ่อนแผง (ขยายผัง)** เฉพาะจอคอม · มือถือเห็นแผงเสมอ · กดแล้วออกจากโหมดแก้อัตโนมัติ · state ในหน้า ไม่จำข้ามการเปิดหน้า · มือถือไม่มีปุ่มนี้ (เป็นคอลัมน์เดียวอยู่แล้ว)
- harness: `audit/mockSupabase.js` มีตัวแต่งแถว `esm_tour_pins` ให้มีพิกัด (บอลลูนถูกวาดจริง · บางแถวยังไม่ปัก)
