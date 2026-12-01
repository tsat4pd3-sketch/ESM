# 📘 WI การใช้โปรแกรม — `/wi-builder` (2026-12-01 · คำสั่ง user)

> user: *"อยากให้ทำแบบฟอร์มนี้ไว้เพื่อสร้าง WI ในการใช้โปรแกรมแต่ละฟังก์ชัน"* (ต้นแบบ = ใบ WORK INSTRUCTION
> "ขั้นตอนการบันทึก Check PM เครื่องจักรผ่าน Application ESM" หน่วยงาน Hydroform) → mockup ผ่าน → *"ทำต่อเลย ช่องเซ็นใช้ e-workflow"*
> เคาะ: สร้าง/แก้ = admin + manager + supervisor · เมนูหมวดภาพรวม · ผู้เซ็นเริ่มต้น = ตามผังองค์กร

## ไฟล์
| เรื่อง | ไฟล์ |
|---|---|
| หน้า (ทะเบียน · แก้ไข · ตัวอย่าง/พิมพ์) | `src/pages/WiBuilder.jsx` |
| กฎกลาง (ขั้นตอน/เวลา/S-Q/ข้อผิดก่อนส่ง/ช่องเซ็น) | `src/utils/wiDoc.js` + เทส `wiDoc.test.mjs` |
| ใบพิมพ์ A4 แนวนอน | `src/lib/wiPrint.js` (ทะเบียน `/doc-forms` แถว `wi_program`) |
| DB (Main) | `supabase/migrations/20261201b_wi_builder_main.sql` (**apply แล้ว 01/12 ผ่าน MCP**) |

## โครงข้อมูล (Main · `wi_documents`)
1 แถว = 1 เล่ม 1 Rev · `steps` jsonb = `[{ key, head, image, marks:[{key,text,box:{x,y,w,h}%}], detail, minutes, keyPoint, S, Q }]`
· **1 ขั้นตอน = แหล่งเดียวของกล่องภาพ + แถวตารางล่าง** · เลขกรอบ `n.k` คิดตอนวาด ไม่เก็บ · กรอบเป็น % ของรูป
· รูป = bucket `wi-images` (public read · เขียน `wi:edit` · **ไม่มี policy DELETE โดยตั้งใจ** — Rev เก่าอ้างรูปเดิม) · บีบด้วย `compressScreenshotImage` (1920px/0.5MB)

## สถานะ + ด่าน
`draft` → (ส่งเซ็น `wi_submit`) → `in_review` → `approved` | `rejected` (แก้แล้วส่งใหม่) · ยกเลิกการส่งที่ /workflows (ก่อนมีคนเซ็น) = กลับเป็น `draft`
- 🔒 **แก้เนื้อหาได้เฉพาะ draft/rejected · สถานะ/Rev/ใบงานเปลี่ยนได้ทาง RPC/engine เท่านั้น** — trigger `wi_documents_guard` (`esm.wf_sync`)
- อนุมัติแล้วแก้ = **ออก Rev ใหม่** (แถวใหม่ `prev_id` · rev+1 · ร่าง) ฉบับเดิมยังอยู่
- ลบได้เฉพาะร่างที่ยังไม่เคยส่ง (`wf_instance_id is null`)
- ขอบเขตแก้ (ชั้น ③) = ผู้สร้าง ∪ admin ∪ ส่วนงานอยู่ใน `app_write_units()` (จอ: `canWriteUnit`) · อ่าน = ทุกคนที่ login
- บันทึกกันชน `.eq('updated_at', เดิม)` + `checkWriteRows` — 0 แถว = มีคนแก้ก่อน

## ✍️ ช่องเซ็น = e-Workflow ใบงานระบบ `wi_doc` (record)
- ขั้นตายตัว `check` (ผู้ตรวจสอบ) → `approve` (ผู้อนุมัติ) · ค่าเริ่มต้น `creator_head` 1 ชั้น / 2 ชั้น · **ผู้จัดทำ = คนกดส่ง** (`created_by` ของใบงาน)
- ปรับผู้เซ็นได้ที่ `/workflow-designer` (owner_section `ระบบ` ⇒ admin เท่านั้น) · ด่าน `wf_request_publish` บังคับโครง 2 ขั้น
- กดเซ็นที่ `/workflows` (modal มีลิงก์ "เปิดดู WI ฉบับนี้ก่อนเซ็น") · ผล → trigger `wf_wi_sync` (CAS · ไม่ตรง = ล้มทั้งก้อน)
- หาผู้เซ็นไม่เจอ = ใบค้าง + จอเขียนเหตุผล (fail-closed เดิมของ engine) — เช่นผังไม่มีหัวหน้าชั้นที่ 2
- ช่องเซ็นบนจอ/ใบพิมพ์ = `wiSignRows()` (ผู้จัดทำ = submit ล่าสุด · ลายเซ็นก่อนส่งรอบใหม่ไม่นับ) + `profiles.signature_url`

## ผลจำลองบนฐานจริง (01/12 · DO block raise ท้าย = rollback)
supervisor PD3 สร้าง → แก้สถานะเอง = ถูกบล็อก · ส่ง = `WI-2612-001` ผู้ตรวจสอบ 1 คน · แก้ระหว่างเซ็น = ถูกบล็อก ·
ผู้ตรวจสอบอนุมัติ → ขั้นผู้อนุมัติ **ค้าง "ไม่พบหัวหน้าชั้นที่ 2"** (ผังของคนนี้มีหัวหน้าแค่ชั้นเดียว — ต้องตั้งที่ /org-setup) ·
ตีกลับ → `rejected` + เหตุผล → แก้ได้ → ส่งใหม่ → ยกเลิก → `draft` · ลบหลังเคยส่ง = 0 แถว · leader insert = ถูกบล็อก

## ⏳ ยังไม่ทำ (ตั้งใจ)
- 🔗 **ลิงก์กับ PFMEA / Control Plan** (user 01/12 "ต่อไปจะต้องไปลิงก์กับ fmea, cnp ด้วย") — ยังไม่ออกแบบ ต้องถาม user ว่าผูกระดับไหน (ทั้งเล่ม / รายขั้น / รายบรรทัด CP) ก่อนเพิ่ม schema
- ยกเลิกการส่งจากหน้า WI เอง (ตอนนี้ทำที่ /workflows) · พนักงานทั่วไปเปิดอ่าน (สิทธิ์หน้า seed แค่ 3 role — เปิดเพิ่มที่ /permissions)
