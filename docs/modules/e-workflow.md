# 🧩 e-Workflow — ใบงานที่ user สร้างเอง (`/workflows` · `/workflow-designer`)

> เฟส 1 ลงแล้ว 2026-11-13 (คำสั่ง user "เอ้าทำสิ จะได้ลองใช้" · "ลองอย่าง flow ของ 4M")
> ออกแบบ + เหตุผล → `docs/E-WORKFLOW-DESIGN.md` · ขอบเขต role/scope ที่ยังค้าง → `docs/ROLE-SCOPE-AUDIT-2026-11-13.md`

## ไฟล์
| เรื่อง | ไฟล์ |
|---|---|
| ตาราง + RPC + RLS + สิทธิ์ + แจ้งเตือน (Main) | `supabase/migrations/20261113b_e_workflow_phase1_main.sql` (**apply แล้ว 13/11** · ทดสอบจำลอง JWT แล้ว rollback) |
| ชนิดช่อง/ขั้น/กฎหาผู้อนุมัติ + ตัวตรวจ + แม่แบบ 4M | `src/utils/wfSchema.js` |
| แถบขั้น (StepFlow) ของใบ | `src/utils/wfFlow.js` |
| วาดช่องกรอกตามฟอร์ม (picker กลาง) | `src/components/WfFormFields.jsx` |
| หน้าใช้งาน (รอฉัน · ใบของฉัน · เปิดใบใหม่) | `src/pages/Workflows.jsx` |
| หน้าออกแบบ (ใบทั้งหมด · ออกแบบ · รอเผยแพร่) | `src/pages/WorkflowDesigner.jsx` |
| เทส | `src/utils/__tests__/wfSchema.test.mjs` · ด่าน `wf-tables-write-via-rpc` ใน `regressionGuards` |

## ตาราง (Main)
`wf_defs` (นิยาม · `owner_section` = ส่วนงานเจ้าของ) → `wf_versions` (ฟอร์ม+ขั้น · แช่แข็งเมื่อ `published` ด้วย trigger) →
`wf_instances` (ใบ · ตรึง `version_id` · `step_rev` กันกดซ้อน · `blocked_reason` = หาผู้อนุมัติไม่ได้) →
`wf_tasks` (งานรอทำรายคน · คนใดคนหนึ่งกดได้ ที่เหลือ `cancelled`) · `wf_actions` (ประวัติ append-only)

## 🔴 กฎ
1. **client เขียนตาราง `wf_*` ตรงไม่ได้** — ไม่มี policy INSERT/UPDATE/DELETE + revoke แล้ว · ทุกอย่างผ่าน RPC (มีด่าน)
   `wf_save_draft` · `wf_request_publish` · `wf_review_publish` · `wf_set_def_status` · `wf_start` · `wf_act` · `wf_resubmit` · `wf_cancel`
2. **ตัวตรวจฟอร์มมี 2 ฝั่ง ตรรกะต้องตรงกัน**: `checkData()` (จอ) ↔ `wf_check_data()` (DB · ตัวตัดสิน) · กฎหาผู้อนุมัติ `ASSIGNEE_RULES` ↔ `wf_resolve()`
3. **หาผู้อนุมัติไม่เจอ = fail-closed** → ใบค้าง + `blocked_reason` แดงบนจอ · ห้ามข้ามขั้น/โยนให้ admin เงียบ · ไม่ตัดจำนวนผู้รับ (แจ้งเตือนจำกัด 20 คนที่ตัวยิงเท่านั้น)
4. **ผู้เปิดใบอนุมัติใบตัวเองไม่ได้** · บัญชีกลาง (`account_kind='shared'`) ไม่ถูกเลือกเป็นผู้อนุมัติ
5. **ขอบเขตแก้นิยาม = `wf_can_own()`** — admin หรือ `profiles.section` (บ้านจริง) ตรงกับ `owner_section` ·
   🔴 ไม่ใช้ `sections` (ขอบเขตที่เห็น) · ไม่ใช้ `scope:all_units` (ยังแจกราย role — audit 13/11 P1-1) · ย้ายเจ้าของ = เช็คทั้งต้นทาง+ปลายทาง
6. **Key User = flag แอดมินหน่วยงานเดิม** (`is_dept_admin` → bucket `dept_admin` ได้ `wf:design`) · ไม่สร้าง role ใหม่ ·
   เข้าหน้า `/workflow-designer` ผ่าน piggyback `wf:design` ใน `canAccessPage()`
7. **เผยแพร่ = admin เท่านั้น** (`wf:publish`) — Key User "ส่งขอเผยแพร่" → แจ้ง admin → เผยแพร่/ส่งกลับ (ต้องมีเหตุผล)
   เผยแพร่แล้ว RPC seed `wf:start:<key>` ให้ role ที่เลือก (role ที่ไม่เลือก = `allowed=false`) + แถวใน `permission_catalog`
8. **เวอร์ชันที่เผยแพร่แล้วแก้ไม่ได้** — บันทึกครั้งถัดไป = เวอร์ชันใหม่ · ใบที่เปิดแล้วเดินตามเวอร์ชันเดิมจนจบ
9. ปุ่มอนุมัติ/รับทราบถามยืนยันผ่าน `confirmSign` · ตีกลับ/ส่งกลับ/ยกเลิกมีช่องเหตุผลแล้ว ไม่ถามซ้ำ · **ห้าม delete ใบ** (ยกเลิก = สถานะ)
10. แจ้งเตือนในแอปเท่านั้น (`wf.task_assigned` · `wf.returned` · `wf.closed` · `wf.publish_requested` · `wf.publish_reviewed`) ·
    ผู้รับ = เจ้าของงานตรง (`extra_user_ids`) · RPC คืน `notify` แล้วจอยิง `notifyEvent` (fire-and-forget)

## แม่แบบ 4M (ทดลอง)
ปุ่ม "🧪 4M Change (ทดลอง)" ในหน้าออกแบบ = ใบทดลองในตัวสร้าง (หมวด 4M · ไลน์ · MAT · รายละเอียด → SV ส่วนงานผู้เปิด `four_m:approve_sv` → QA `four_m:approve_qa`)
🔴 **ไม่ใช่ใบ 4M จริง** — ใบ 4M จริงยังเดินที่ `/report` · การเอา flow เดิมเข้าตัวสร้างให้แต่ละโรงงาน config ได้ = งานถัดไป (ต้องออกแบบโหมด `bound` E-WORKFLOW-DESIGN §7.5)

## ผลจำลองบนฐานจริง (13/11 · transaction rollback ทั้งก้อน)
แม่แบบ 4M · ผู้เปิด leader PD3: ช่องบังคับขาด = ปฏิเสธ · ขั้น SV ได้ผู้รับ 20 คน (ทุกคนใน PD3 ที่ถือ `four_m:approve_sv` รวม leader) ·
คนอื่นกด = "งานนี้ไม่ได้มอบให้คุณ" · กดซ้ำ = "งานนี้ปิดไปแล้ว" · ขั้น QA ได้ผู้รับ 20+ คน · จบ `approved` · RLS: leader PD1 เห็นใบ 0 · insert/update ตรง = 42501
⚠️ **ข้อสังเกต:** `four_m:approve_sv` ถือโดย leader ด้วย ⇒ "คนที่ถือคีย์" กว้างกว่าที่คนออกแบบอาจคาด — หน้าออกแบบควรโชว์ "ขั้นนี้จะได้ผู้รับกี่คน" (เฟส 2)

## 🔗 โหมดผูกเอกสาร (bound) + รอบการเซ็น (2026-11-25 · คำสั่ง user · migration `20261125b_e_workflow_bound_main.sql` apply แล้ว)
> user: *"ทุกเอกสารในระบบ เรื่อง issued/checked/approved ควรคุมด้วย e-workflow"* · *"ความถี่ในการเซ็นแต่ละเอกสารต่างกัน"* · *"ตั้งในหน้าจอได้"*

| เรื่อง | ที่อยู่ |
|---|---|
| การผูก = `flow_schema.binding = { subject, period, perShift }` (อยู่ในเวอร์ชัน ⇒ แช่แข็งตอนเผยแพร่) | ตั้งที่ `/workflow-designer` การ์ด 🔗 |
| เอกสารที่ผูกได้ (โปรแกรมเมอร์ลงทะเบียน) | `wf_bound_subjects()` (DB) ↔ `BOUND_SUBJECTS` (`src/utils/wfBound.js`) — เทสคู่ `wfBound.test.mjs` |
| ช่วงวันของรอบ (day / week บล็อก 1-7·8-14·15-21·22-สิ้นเดือน / month / quarter) | `wf_period_range()` ↔ `wfPeriodRange()` — เทสคู่ · บล็อกสัปดาห์ = LPA |
| เปิดใบรอบ | `wf_bound_ensure(key, line, date, shift)` (จอเอกสาร) · `wf_bound_scan()` cron `wf-bound-scan` 08:45 ไทย (เปิดรอบของเมื่อวานที่มีข้อมูล) |
| หาผู้เซ็นตามไลน์ | กฎ `perm_in_line` (`match: line` = ผูกไลน์นี้/ไลน์แม่ · ไม่เจอ = ทั้งส่วนงาน · `section` = ทั้งส่วนงาน) · `wf_line_candidates()` |
| แผงเซ็นบนจอเอกสาร | `src/components/WfRoundPanel.jsx` (ตัวเดียวทุกเอกสาร) |
| ล็อกข้อมูลรอบที่เซ็นแล้ว | trigger ฝั่งตารางเอกสาร (`pokayoke_checks_wf_lock` → `wf_bound_locked()`) · แก้ = `wf_revoke` (เหตุผล ≥5 ตัว · คนถือสิทธิ์ขั้นสุดท้ายของไลน์) |
| คิวงานของฉัน | `wf_tasks` ที่เปิดรอฉัน → ชั้น `unit` บรรทัดเดียวต่อใบงาน (ไม่ขึ้น badge) |

🔴 กฎ:
1. **ใบรอบระบบเปิด (`created_by` ว่าง)** — ผู้กดเปิดบันทึกแค่ใน `wf_actions` (ไม่งั้นกฎ "ผู้เปิดอนุมัติใบตัวเองไม่ได้" ตัด leader ที่บันทึกผลออกจากขั้นของตัวเอง) ⇒ ใบรอบห้ามใช้กฎ `creator`/`creator_head` (ด่านทั้ง 2 ฝั่ง)
2. **1 รอบ = 1 ใบที่มีผล** (unique `def_id + subject_key` เมื่อ in_progress/returned/approved) · ตีกลับ/เพิกถอน = เปิดรอบใหม่ได้
3. **รอบหลายวันเปิด/อนุมัติได้หลังจบรอบเท่านั้น** (เซ็นก่อนข้อมูลครบ = ลายเซ็นรับรองของที่ยังไม่เกิด) · รอบรายวันเปิดเมื่อมีข้อมูลแล้ว
4. **ใบรอบส่งกลับแก้ไม่ได้** (ไม่มีผู้เปิดให้ส่งใหม่) — ตีกลับพร้อมเหตุผล
5. **เซ็นครบ = ล็อก** ที่ DB (ไม่ใช่แค่ซ่อนปุ่ม) · เอกสารใหม่ที่จะผูก ต้องเพิ่ม: แถวใน `wf_bound_subjects()` + `BOUND_SUBJECTS` · trigger ล็อก · ตัวสแกนใน `wf_bound_scan()` · ฝัง `<WfRoundPanel subject="…">`
6. ใบรอบเห็นได้ทุกคนที่ login (`wf_can_see` · สถานะการเซ็นของใบตรวจไม่ใช่ความลับ)

**ใช้แล้ว:** Poka-Yoke — `pokayoke_daily` (Leader รับทราบ · รายวัน · แยกกะ · `pokayoke:ack` ตามไลน์) + `pokayoke_weekly` (Supervisor อนุมัติ · รายสัปดาห์ · `pokayoke:approve` ทั้งส่วนงาน)
**จำลองบนฐานจริง 25/11 (rollback):** ใบรายวัน Line 60 ได้ผู้รับ 5 (ตามไลน์) · เปิดซ้ำ = ใบเดิม · สัปดาห์ปัจจุบัน = `period_open` · สัปดาห์ 15–21/11 ผู้รับ 11 (SV PD3) · scan เปิด 4 ใบ · เซ็นแล้วแก้ผลตรวจ = ถูกบล็อก
### 🦺 BBS — เอกสารนำร่อง "สายเซ็นทั้งใบคุมด้วย e-workflow" (2026-11-25 · migration `20261125c_e_workflow_bbs_monthly_main.sql` apply แล้ว)
> user: *"ระบบเอกสารกับ e-workflow แยกกัน อยากให้รวม · อยากสร้างเอกสารอะไรก็ใช้ e-workflow สร้าง"* ·
> *"ลองทำจาก BBS ก่อน แล้วทยอยเอาที่เหลือเข้า · อนาคตไม่อยากให้มีฟอร์มที่เขียนด้วยโค้ดสด"* ·
> *"ไม่ได้หมายความว่าตรวจแล้วยังต้องออกใบมาทำ e-workflow อีก"* ⇒ **เซ็นบนใบเอกสารเอง** (แผง `WfRoundPanel`) ไม่มีใบแยก · **LPA ไม่แตะ** (การตรวจแต่ละชั้น = การเซ็นอยู่แล้ว)

| เรื่อง | ที่อยู่ |
|---|---|
| ใบงาน `bbs_monthly` (BBS) — รายเดือน ไม่แยกกะ | ผู้ตรวจ `bbs:record` ตามไลน์ (ack · ช่อง "ออกโดย") → Supervisor `bbs:check` ทั้งส่วนงาน ("ตรวจสอบโดย") → Manager `bbs:approve` ทั้งส่วนงาน ("อนุมัติโดย") |
| ผูกทะเบียนเอกสาร | `wf_bound_subjects().bbs.doc_key = 'bbs_observation'` ↔ `BOUND_SUBJECTS[].docKey` · เลขฟอร์ม/Rev/โลโก้ยังอยู่ `/doc-forms` · **ช่องเซ็นบนใบพิมพ์ = ขั้นของใบงาน** (`step.sig_label` → `signoffRows()` → `loadRoundSignoff()` `src/lib/wfSignoff.js`) |
| ใบพิมพ์ | `printBbsSheet({ signoff })` — มีใบงานผูก = ช่องเซ็นตามขั้น + ชื่อ/วันที่/ลายเซ็นโปรไฟล์ของคนที่กดเซ็นเอง · ยังเซ็นไม่ครบ = แถบเตือนบนใบ · ไม่มีใบงาน = ช่อง "ผู้ตรวจสอบ" เดิม · อ่านไม่ได้ = toast + ช่องเดิม |
| ล็อก | 🔴 **ล็อกตั้งแต่มีคนเซ็นขั้นแรก** (`wf_bound_locked` เปลี่ยน 25/11: approved **หรือ** in_progress ที่มี approve ≥1) — หลายขั้นต้องตรวจของชุดเดียวกัน · Poka-Yoke 1 ขั้นไม่เปลี่ยนพฤติกรรม · trigger `bbs_wf_lock` บน `bbs_observations`/`bbs_row_notes`/`bbs_sheets` · จอเช็คซ้ำใน `ensureSheet` (`wfLock`) |
| เปิดรอบ | หลังจบเดือน (กฎ 3) · จอ BBS ของเดือนที่ผ่านแล้ว + มีข้อมูล (`openOnlyWithData`) · cron `wf-bound-scan` เปิดเดือนก่อนที่มีผลสังเกต |
| หน้า /doc-forms | แถวที่มีใบงานคุมสายเซ็นขึ้นป้าย "✍️ สายเซ็นคุมโดย e-Workflow" + ลิงก์ไปหน้าออกแบบ |
| หน้าออกแบบ | ขั้นมีช่อง "ช่องเซ็นบนใบพิมพ์" (`sig_label`) · การ์ด 🔗 โชว์ doc_key ที่ผูก |

🔴 **ใบรอบ: 1 คนเซ็นได้ขั้นเดียวต่อใบ** (25/11 · user เคาะ · migration `20261125d_wf_bound_distinct_signer_main.sql` apply แล้ว) —
`wf_open_step()` ตัดคนที่เซ็นขั้นก่อนหน้าของใบนี้แล้วออกจากผู้รับงาน · ตัดแล้วไม่เหลือใคร = ใบค้าง + `blocked_reason` (ห้ามข้ามขั้น) ·
ใบฟอร์มทั่วไป (ไม่ผูกเอกสาร) ไม่เปลี่ยน · จำลอง: SV เซ็นขั้นผู้ตรวจ → ขั้น SV เหลือ 10 จาก 11 (ไม่มีคนนั้น)
· `owner_section` ของ `bbs_monthly` = PD3 (ตาม Poka-Yoke · admin แก้ได้)
**จำลองบนฐานจริง 25/11 (rollback):** Line 60 ต.ค. — ขั้นผู้ตรวจ 8 คน · SV PD3 11 คน · Manager PD3 1 คน (+admin) · ก่อนเซ็นแก้ได้ · เซ็นขั้นแรกแล้วแก้ = ถูกบล็อก · พ.ย. (ยังไม่จบเดือน) = `period_open` · scan เปิดรอบ ต.ค. 18 ไลน์
🐞 cron `wf-bound-scan` ของ 20261125b **ไม่ได้ลงจริง** (บรรทัด `cron.schedule` อยู่นอก transaction ตอน apply) — ลงแล้วใน 20261125c (ตรวจ `cron.job`)

### 🧩 ขั้น 2 — "ใบตรวจแบบตาราง (คน × วัน)" ออกแบบได้ในหน้าออกแบบใบงาน (2026-11-26 · migration `20261126_wf_checkgrid_main.sql` apply แล้ว)
> user: *"สร้างใบตรวจแบบตารางได้ทุกแบบ"* · *"ข้อ 1 เริ่มตารางใหม่ 1 ธ.ค."* · *"พอขึ้นตารางใหม่ค่อยย้าย data เก่ามาใส่ย้อนหลังให้ แล้วลบตารางเดิมทิ้ง"*

| เรื่อง | ที่อยู่ |
|---|---|
| ใบงาน = ผูกเอกสาร `binding.subject = 'grid'` + ช่องชนิด `checkgrid` 1 ช่อง | ตั้งที่ `/workflow-designer` (ตัวตั้งค่า `src/components/WfGridFieldEditor.jsx`) |
| นิยามช่อง: แหล่งแถว · คีย์สิทธิ์บันทึก (`recordPerm`) · ทะเบียนเอกสาร (`docKey` → `/doc-forms`) · สัญลักษณ์ (`marks[]` รหัส/ตัวในช่อง/ความหมาย/สี token/ต้องระบุข้อ/แจ้ง) · หัวข้อ (`items[]` + `auto`) · ตัวเติม (`autofill`) · แจ้งเตือน (`alertEvent` = event_key ใน notification_rules) · หมายเหตุท้ายแถว | ของกลาง `src/utils/checkGrid.js` (`validateGrid` · `ppeToGridCell` · `GRID_ROW_SOURCES` · `GRID_AUTOFILL` · `GRID_COLORS`) |
| ข้อมูล (Main) | `wf_grid_sheets` (ใบงาน × ไลน์ × รอบ) · `wf_grid_cells` (row_key × col) · `wf_grid_row_notes` — RLS เขียน = `wf_grid_can_write(def_key)` = has_perm(`recordPerm` ของฟอร์มเวอร์ชันที่ใช้อยู่) · ไม่มีใบงาน/ไม่ตั้งคีย์ = เขียนไม่ได้ |
| ล็อก | trigger `wf_grid_lock` ทั้ง 3 ตาราง → `wf_grid_locked(def_key, line, from)` (มีคนเซ็นแล้ว = ล็อก) |
| จอ | `src/components/WfGridSheet.jsx` (ตาราง desktop + การ์ดรายวันมือถือ + หมายเหตุ + เติมอัตโนมัติ + ตัวหาร/วันหยุด/ไลน์ไม่เดิน + แผงเซ็น `WfRoundPanel defKey`) |
| ใบพิมพ์ | `src/lib/gridPrint.js` (หัว = /doc-forms · ช่องเซ็น = ขั้น · ข้อความบังคับ "ระบบเติมได้ N จาก M ข้อ") |
| ด่านเผยแพร่ | `wf_request_publish` (DB) ↔ `validateDef` (จอ): grid ต้องมี checkgrid 1 ช่อง + คีย์บันทึก · ไม่แยกกะ · checkgrid ห้ามอยู่ในใบที่ไม่ใช่ grid |
| ตัวสแกน | `wf_bound_scan` เปิดใบรอบของใบที่มีข้อมูล + รอบจบแล้วภายใน 40 วัน |

🦺 **BBS = ใบงาน `bbs_grid` ทุกเดือน** (02/12 ย้าย ส.ค.–พ.ย. เข้า `wf_grid_*` แล้ว · ติ๊กมือวันนี้เท่านั้น + สแกนบัตร — `WfGridSheet` props `todayOnly`/`badgeScan` · 📄 `bbs-safety.md` §รอบ 3) · หัวข้อ 13 ข้อยกจาก `bbs_agreements` ณ 26/11 ·
แก้หัวข้อ/สัญลักษณ์ = หน้าออกแบบ → เวอร์ชันใหม่ → admin เผยแพร่ (ไม่ใช่ปุ่ม 📋 ข้อตกลงบนจอ BBS เดิม)
· ผู้ตรวจรายช่อง = สแกนบัตรก่อนติ๊ก (02/12 · `wf_grid_cells.updated_by_code`) · ผู้เซ็น "ออกโดย" ในสายเซ็น = ลายเซ็นโปรไฟล์ของคนกดเซ็น
· ⏳ **ค้าง (คำสั่ง user):** ย้ายข้อมูล ต.ค.–พ.ย. จาก `bbs_*` เข้า `wf_grid_*` (สำเนาเก่าเก็บ `archive`) → ตรวจนับตรง → ลบตาราง `bbs_*` + ใบงาน `bbs_monthly` — **ทำหลังใบใหม่ขึ้นใช้จริง · ถาม user ยืนยันก่อนลบ**
· ฮาร์เนส: `?wfgrid=1` = ใบงานตัวอย่าง (`audit/mockSupabase.js`)

### 📋 ขั้น 3 — แถว = "หัวข้อหน้าที่" แบ่งกลุ่มตามระดับ + แท็บเปิดใบตาราง (2026-12-01 · user ส่งรูปใบ "หน้าที่และความรับผิดชอบของหัวหน้างานประจำวัน" APRON ASSY · migration `20261201_wf_grid_item_rows_main.sql` apply แล้ว)
user เคาะ: ① ติ๊กได้ **ส่วนของตัวเอง + ทดแทนระดับต่ำกว่า** (วันที่ต่ำกว่าไม่มา) ② เป็นแค่บันทึกว่าทำหรือยัง (ไม่มีแจ้งเตือน/บังคับเหตุผลเมื่อ ×) ③ คล้าย LPA แต่ทำเป็นใบ e-Workflow ก่อน

| เรื่อง | ที่อยู่ |
|---|---|
| นิยาม | ช่อง checkgrid `rows: 'items'` + `groups[] = { key, title, tier, positions[], note, rows[{key,text}] }` · ตั้งที่ตัวตั้งค่าตารางตรวจ (`WfGridFieldEditor`) · `tier` = ระดับ (เลขมาก = สูง) ไม่ใช่ลำดับบนใบ |
| row_key | `<กลุ่ม>.<แถว>` · บันทึกของกลุ่ม (ทั้งเดือน) = `note:<กลุ่ม>` ใน `wf_grid_row_notes` |
| ใครติ๊กได้ | `canWriteGroup()` (`src/utils/checkGrid.js`) ↔ DB `wf_grid_can_write_row(def_key, row_key)` ใน policy เขียนของ `wf_grid_cells`/`wf_grid_row_notes` — ตำแหน่ง (`profiles.position`) อยู่กลุ่มระดับ ≥ กลุ่มนั้น · **ไม่มี role ไหนข้าม (แม้ admin)** · ไม่มีตำแหน่ง/ไม่อยู่กลุ่มไหน = ไม่ได้ (จอเขียนเหตุผลที่หัวกลุ่ม) · ใบแถวพนักงาน (BBS) = ฟังก์ชันคืน true (เดิมเป๊ะ) · ยังต้องผ่าน `recordPerm` + ขอบเขตไลน์ + ล็อกเซ็นเหมือนเดิม |
| ⚠️ ตำแหน่งเป็นด่านจริงที่นี่ | ข้อยกเว้นที่ 3 ของ "ตำแหน่งเป็นแค่คำแนะนำ" (`positions.js`) — user สั่งให้แยกส่วนตามระดับ |
| จอ | `WfGridSheet` (หัวกลุ่ม → หัวข้อ → บันทึกการตรวจสอบ · `embedded` = ไม่วาดหัวเพจซ้อน) · ใบพิมพ์ `gridPrint.js` แบบเดียวกัน |
| เปิดใบ | **`/workflows?tab=grid&def=<key>`** (`src/components/WfGridPicker.jsx`) = ทุกใบตารางที่ผูก `binding.subject='grid'` (เดิมมีจอเฉพาะ BBS) · deep-link `&line=<ชื่อไลน์>&month=YYYY-MM` |
| ใบแรก | `supv_duty_daily` (เจ้าของ PD3 · `DUTY-` · บันทึก `lpa:record` · `/doc-forms` แถว `supv_duty_daily` A4 แนวตั้ง) · กลุ่ม: หัวหน้ากลุ่ม (ระดับ 1 · ตำแหน่ง `line_leader`/`t1`) → หัวหน้าแผนก (2 · `dept_head`) → หัวหน้าส่วน (3 · `section_head`) · สายเซ็น จัดทำโดย (รับทราบ · `lpa:record` ตามไลน์) → อนุมัติโดย (`lpa:manage` ตามส่วนงาน) |
| ผลจำลอง 01/12 (rollback) | หัวหน้าไลน์ PD3: กลุ่ม ✓ แผนก ✗ ส่วน ✗ · หัวหน้าแผนก PD3: กลุ่ม ✓ แผนก ✓ ส่วน ✗ · ผู้จัดการ: ✗ ทั้งหมด (ไม่อยู่กลุ่มไหน) · BBS ไม่เปลี่ยน · ⚠️ PD3 ยังไม่มีบัญชีตำแหน่ง `section_head` |
| 🤖 เติมจากระบบ (01/12 · user "ทำเติมอัตโนมัติ 4 ข้อ") | หัวข้อตั้ง `row.auto` ∈ `GRID_ITEM_AUTO` (`checkGrid.js`): `session_close` (DR `production_sessions` status closed + `closed_by_uid` = หัวหน้าอนุมัติปิดกะ) · `four_m` (มีใบ 4M ของไลน์ `work_date` วันนั้น ทุกสถานะ · 01/12 user เปลี่ยนจาก "มีการอนุมัติ/ตีกลับ" ที่ได้แค่ 3 วัน/เดือน) · `pokayoke` (`pokayoke_checks` ของอุปกรณ์ในไลน์) · `ppe` (`daily_production_logs.is_present` ของพนักงานในไลน์) · `qa_sheet` (`qa_inspection_sheets` ทุกขั้น — stage ส่วนใหญ่ว่าง มีแค่บางใบ `setup_first`) · `session_open` (DR เปิดกะ สถานะ `SESSION_STATUSES_REAL`) · `quality_problem` (DR `prod_problem_reports`/`quality_bin_records` active) · `am` (DR `inspections` ของ `jigs.line_name` · ตามวันทำงาน) — user 01/12 *"ถ้ามีข้อมูล QA ก็แปลว่าตรวจแล้ว"* · *"หลายข้อใช้หลักการนี้ได้ ถ้ามีข้อมูลก็ถือว่าทำแล้ว"* — **ทั้งครอบครัวไลน์ (แม่+ลูก)** · ปุ่ม "เติมจากระบบ" ในจอ · ตัวรวม `itemAutoCells()` (pure · เทส) |
| 🔴 กติกาตัวเติม | มีบันทึก = เติม "ทำแล้ว" เท่านั้น · ไม่มี = เว้นว่าง (**ห้ามเติม ×** — ไม่มีข้อมูล ≠ ไม่ได้ทำ) · ไม่ทับที่กรอกเอง · ไม่เติมวันอนาคต · เติมได้เฉพาะกลุ่มที่ผู้กดติ๊กได้ (ที่เหลือบอกบนจอ) · อ่านแหล่งไหนไม่ได้ = ข้ามหัวข้อนั้น + บอก · ใบพิมพ์มี ◆ + ข้อความ "เติมได้ N จาก M ข้อ" |
| ผลจำลอง พ.ย. (ครอบครัว LINE APRON ASSY · ใบ v5 เติมได้ 10/14 ข้อ) | เปิดกะ 27 วัน · ปิดกะ 27 · ใบ QA 26 · Poka-Yoke 26 · PPE 27 · ปัญหา/ถัง 7 · AM 2 · **4M 3** (ใบ 114 ใบแต่มีการกดอนุมัติจริงแค่ 3 วัน) · คนติ๊กเอง 4 ข้อ: ประชุม · เตรียมวัสดุ · OJT/สอนงาน (บันทึกระดับส่วนงาน ผูกไลน์ไม่ได้) · หัวหน้าส่วน |
| ⚠️ สำรวจ 14 ข้อ (ครอบครัวไลน์ 30 วัน) | ระบบมีบันทึกเพิ่ม: ใบตรวจ QA ชิ้นแรก (`qa_inspection_sheets` stage `setup_first` 27 วัน) · รายงานปัญหา 5 · ถัง 15 · AM 2–4 วัน · ไม่มีเลย: แผนล็อต · Action ประชุมเช้า — ยังไม่ทำเป็นตัวเติม (user สั่ง 4 ข้อ) |
| ฮาร์เนส | `?wfgrid=duty` (`audit/mockSupabase.js`) |

### 🚪 2 หน้า: ออกแบบ vs ใช้งาน · แท็บ "เปิดใบใหม่" (2026-12-04 · user "หน้าในภาพรวมไม่เข้าใจว่าใช้งานยังไง")
`/workflow-designer` = สร้าง/แก้แบบฟอร์ม (key user/admin) · `/workflows` = ใช้งาน (รอฉัน · ใบของฉัน · เปิดใบใหม่ · ใบตรวจแบบตาราง)
🔴 **แท็บ "เปิดใบใหม่" = ใบที่คนเปิดเองเท่านั้น** — ใบ `binding` (Poka-Yoke/BBS/ใบตรวจแบบตาราง) + `record` (4M/WI) ระบบเปิดเอง ⇒ ไม่โชว์ (เขียนบอกใต้แท็บว่ามีใบไหนบ้างและไปทำที่ไหน)
· ต้นเหตุ: admin ถือทุกคีย์ `wf:start:*` ⇒ เห็นหมด กด "ยื่นใบ" = ได้ใบลอยไม่ผูกรอบ (วัด 04/12 = 0 ใบ) · DB `wf_start` ปฏิเสธ `binding` แล้ว (migration `20261204_wf_start_block_bound_main.sql` · สำรองตัวเดิม `archive.bk_fn_20261204_wf_start`)

**ยังไม่ย้าย:** LPA (ตั้งใจ — ตรวจแล้ว = เซ็น) · AM · (4M ย้ายแล้วแบบ "ผูกตัวเอกสาร" 30/11 ↓)

## ✎ ปรับหน้าออกแบบให้ใช้ง่าย (2026-11-30 · user 27/11 "ใช้งานยาก เข้าใจยาก ต้องแกะเอง" → "ทำทุกข้อเลย")
**ที่มา = ร่างจริงที่ user สร้างแล้วค้าง:** PM Machine (รหัสช่อง `f1` ซ้ำ · ช่องเครื่องจักรซ้ำ 4 ช่อง · ไม่ได้ตั้งสายอนุมัติ/role) ·
IO-GL (ตั้งรหัสใบ `rev00` เพราะเข้าใจว่าเป็นเลข Rev · Costcenter = ช่องตัวเลข · ขั้น "หัวหน้างานอนุมัติ" แต่ตั้งชนิดรับทราบ ·
เลือกหัวหน้าตามผังซึ่งตอนนั้นผังตั้งหัวหน้าไว้น้อยมาก)
| # | แก้ | ของกลาง |
|---|---|---|
| 1 | รหัสใบ/รหัสช่อง/คำนำหน้าเลขที่ **ระบบตั้งเอง** ซ่อนใน "⚙️ ตั้งค่าขั้นสูง" (`CollapseCard`) · ร่างที่ไม่เคยเผยแพร่และมีรหัสช่องซ้ำ = ตั้งใหม่ให้ตอนเปิด + แถบบอก | `autoDefKey()` · `dedupeFieldKeys()` (`utils/wfSchema.js`) |
| 2 | **พรีวิวผู้รับงานทุกขั้น** "👥 ส่งถึง N คน: …" / "⛔ ไม่มีใครรับ — เหตุผล" ก่อนเผยแพร่ · ใช้ส่วนงานเจ้าของใบเป็นตัวอย่างผู้เปิด · หัวหน้าตามผัง = ไล่ผังให้ทุกคนในส่วนงาน แล้วบอก "เจอ x จาก y คน" | RPC `wf_preview_step` (Main · ต้องถือ `wf:design`/`wf:publish`) |
| 3 | ผู้อนุมัติเลือกจาก **ตัวเลือกภาษาคน** (หัวหน้างานส่วนงานผู้เปิด · QA · หัวหน้าตามผัง 1/2 ชั้น · ระบุชื่อ · ผู้เปิดใบ · กำหนดเอง) — ค่าที่เก็บยังเป็น `assignee` เดิม **ไม่แตะ `wf_resolve`** · ป้ายในแถบขั้น/จอ `/workflows` ใช้ชื่อเดียวกัน | `APPROVER_PRESETS` · `presetOf()` · `assigneeLabel()` |
| 4 | คำอธิบายใต้ "อนุมัติ"/"รับทราบ" + เตือนเมื่อชื่อขั้นมีคำว่าอนุมัติแต่ตั้งรับทราบ (เตือน ไม่บล็อก) | `STEP_KINDS[].hint` · `stepKindWarning()` |
| 5 | จัดหน้า ① ชื่อใบ → ② ช่องกรอก (+ตัวอย่างฟอร์ม) → ③ ผู้อนุมัติ → ④ ใครเปิดได้ · แถบ 4 ขั้นบนสุด (`StepFlow`) · **ข้อผิดขึ้นใต้ส่วน/ช่อง/ขั้นที่ผิด** · "ผูกเอกสาร" + ชื่อช่องเซ็นบนใบพิมพ์ ย้ายไปตั้งค่าขั้นสูง (เปิดเองเมื่อใบผูกเอกสาร · พฤติกรรมเดิม) | `validateDefDetailed()` (`validateDef()` = ข้อความเท่าเดิม) |
| 6 | ชนิดช่องใหม่ **Cost Center (ทะเบียน)** = `CostCenterSelect` (เก็บ code) · **เครื่องจักร หลายเครื่อง** = แถว `MachineSelect` ต่อกัน (เก็บ array ของ machine_no) | `WfFormFields.jsx` · `wf_check_data` รับ array (ว่าง = ยังไม่กรอก) |

🔴 ตัวตรวจช่องหลายค่าต้องตรงกัน 2 ฝั่ง: `checkData()` ↔ `wf_check_data()` (migration `20261130_e_workflow_designer_ux_main.sql` · apply แล้ว 30/11)
🔴 ตัวเลือกผู้อนุมัติเป็น "ทางลัด" ของกฎเดิมเท่านั้น — เพิ่มตัวเลือกใหม่ = เพิ่มใน `APPROVER_PRESETS` ห้ามเพิ่มกฎใหม่ในหน้า
⚠️ ตัวเลือก "QA" ผูกส่วนงานชื่อ `QA` — โรงงานที่ไม่มีส่วนงานชื่อนี้ พรีวิวจะขึ้น ⛔ (ไม่เงียบ) ให้ใช้ "กำหนดเอง"

## 🧲 ลากวางออกแบบฟอร์ม (2026-12-03 · user "อยากให้สร้าง workflow ใหม่ๆ ง่ายๆ แบบ Mendix" → "drag&drop ออกแบบหน้าฟอร์ม" · เคาะ "เอาเลย")
ส่วน ② ช่องกรอกของ `/workflow-designer` = `src/components/WfFormBuilder.jsx` (กล่องชนิดช่อง → ฟอร์มจริง → ตั้งค่าช่องที่เลือก · UI §6.50)
· 🔴 **ไม่แตะ DB / รูปข้อมูล** — ยังเป็น `form_schema.fields` ชุดเดิม (ไม่มีคีย์ใหม่) · ใบเก่าเปิดแก้ได้เหมือนเดิม
· สูตรย้าย/แทรก = `moveItem` · `movedIndex` · `insertField` (`utils/wfSchema.js` · เทสใน `wfSchema.test.mjs`) — ตารางตรวจใส่ได้ใบละ 1 ตาราง (เหมือนเดิม)
· แผนต่อ (user 03/12 เรียง): ② ฟอร์ม ✅ → ① ผังขั้น ✅ (ข้างล่าง) → ③ **dashboard ลากวางจากคลังการ์ด** (ตัวเลขผ่านสูตรกลางเดิมเท่านั้น · ห้ามคิด KPI เอง)
· 📱 **แท็บ ✎ ออกแบบ ใช้บนคอมเท่านั้น** (04/12 คำสั่ง user "ไม่เหมาะกับมือถือ") — มือถือขึ้นการ์ด "ฟีเจอร์นี้ไม่รองรับมือถือ · กรุณาเปิดใช้งานบนคอมพิวเตอร์"
  (`WorkflowDesigner.jsx` · `useIsMobile`) · แท็บ 📋 ใบงานทั้งหมด / 🛂 รอเผยแพร่ ยังใช้บนมือถือได้ · โค้ดมือถือใน `WfFormBuilder`/`WfFlowBuilder` ยังอยู่ (ไม่ถูกเรียกจากหน้านี้แล้ว)

## 🔀 ผังขั้นลากวาง + แตกทางตามเงื่อนไข (ชิ้น ① · 2026-12-04 · user เคาะ "ลง SQL แล้ว merge ได้เลย")
ส่วน ③ ผู้อนุมัติของ `/workflow-designer` = `src/components/WfFlowBuilder.jsx` (กล่อง: ขั้นอนุมัติ · ขั้นรับทราบ · แยกทาง → ผัง ▶เริ่ม → ■จบ → ตั้งค่าขั้น)
· 🔴 **รูปข้อมูล: ยังเป็น `flow_schema.steps` เส้นตรงเดิม** — ขั้นในทางแยกมี `when: { field, op:'eq'|'ne', value }` (ไม่มีตาราง/คอลัมน์ใหม่)
  ผังวาดจาก `flowNodes()` (ขั้น `eq` ติดกันบนช่องเดียวกัน = 1 กล่องแยกทาง) · ย้าย/เพิ่ม = `placeStep()` · ห้ามคิดเองในคอมโพเนนต์
· เงื่อนไขใช้ได้กับช่อง `select`/`yesno` เท่านั้น · เฉพาะใบฟอร์มทั่วไป (ใบระบบ record / ใบรอบ binding ไม่ได้)
· 🔴 **ต้องมีอย่างน้อย 1 ขั้นที่ไม่มีเงื่อนไข** (ทุกใบผ่านคนอย่างน้อย 1 คน) · ค่าไม่เข้าขั้นใดเลย = `wf_start` ไม่ให้เปิดใบ (fail-closed)
· 🔴 **ส่งกลับแก้แล้วแก้ค่าช่องเงื่อนไข = อนุมัติใหม่ตั้งแต่ขั้นแรกเสมอ** (กันเปลี่ยนทางหนีขั้นที่ส่งกลับ · `wf_resubmit`)
· ฝั่งจอ: `stepApplies`/`nextStep`/`whenError` (`utils/wfSchema.js`) **ตรรกะต้องตรงกับ** DB `wf_step_applies`/`wf_next_step`/`wf_check_when`
  · `wfFlow()` วาดขั้นที่ไม่เข้าเงื่อนไขเป็น ⏭ ข้าม (เมื่อมี `inst.data` · ใบ 4M ที่ไม่ต้องผ่าน QA ก็เห็น ⏭ ด้วย)
· migration `20261203_wf_branch_when_main.sql` (Main · **apply แล้ว 04/12**) — แก้ `wf_act`/`wf_start`/`wf_resubmit` + แทรกด่านใน `wf_request_publish`
  · สำรองที่ `archive.bk_fn_20261203_wf_branch` · ก่อนลง: จำลองบนฐานจริง 19/19 (ใบจริง 93 ใบ/267 คู่ ได้ขั้นถัดไปเท่าเดิม)
  · หลังลง: ใบที่เผยแพร่อยู่ไม่ติดด่านใหม่ 0 ใบ · ใบ in_progress ทุกใบยังอยู่ขั้นเดิม · วิธีย้อนอยู่หัวไฟล์ migration

## 📊 แดชบอร์ดใบงานลากวาง (ชิ้น ③ · 2026-12-04 · user "ออกแบบ dashboard เอง แบบ drag&drop low code nocode")
เคาะ: การ์ดใบงาน e-Workflow ก่อน · สร้างแล้วแชร์ให้ role/ส่วนงาน · **จัดหน้าบนคอม ดูบนมือถือได้** · แท็บใหม่ `/workflows?tab=dash` (`?dash=<id>`)
- ตาราง **`wf_dashboards`** (Main · migration `20261204b_wf_dashboards_main.sql` **apply แล้ว 04/12** · GRANT เฉพาะ 4 cmd ให้ authenticated · anon ไม่มี) เก็บ **ผังการ์ดเท่านั้น** `cards=[{id,type,def,field,w,title}]` · `share_roles[]` · `share_sections[]`
  · เห็น = `wf_dash_can_see()` (ผู้สร้าง · admin · มีสิทธิ์ `wf:dash_design` · role อยู่ใน share_roles · `profiles.section` อยู่ใน share_sections)
  · สร้าง = ต้องมี `wf:dash_design` (seed admin/dept_admin · **+supervisor · +manager 07/12** migration `20261207_wf_dash_design_supervisor_main.sql` · `20261207b_wf_dash_design_manager_main.sql` ลงแล้ว) · แก้/ลบ = ผู้สร้างที่ยังมีสิทธิ์ หรือ admin · เปลี่ยนผู้สร้างไม่ได้ (trigger) · audit + updated_at
- 🔴 **แชร์ผัง ≠ แชร์ใบ** — ตัวเลขคิดสดจาก `wf_instances` ที่ผู้ดูเห็นตาม RLS `wf_can_see` เดิม ⇒ คนละคนเห็นเลขต่างกันได้ **จอเขียนบอกเสมอ**
- 🔴 **สูตรทุกการ์ด = `src/utils/wfDash.js` ที่เดียว** (เทส `wfDash.test.mjs`) · การ์ด 7 ชนิด: จำนวนตามสถานะ · ค้างที่ขั้นไหน · ค้างที่ใคร · ใบค้างนานสุด · เวลาอนุมัติ (มัธยฐาน) · ใบเปิดใหม่ตามช่วง · นับตามค่าในช่อง (select/yesno)
  · การ์ดติดป้าย **"ตามช่วงที่เลือก" vs "ณ ตอนนี้"** · ไม่มีข้อมูล = เขียนเหตุผล ห้าม 0 · ค่าไม่กรอก/ตัวเลือกที่ถูกถอด นับแยกให้เห็น
  · ใบงานที่การ์ดชี้หาย/ช่องถูกถอด = การ์ดขอบแดง + เหตุผล (`cardError`) · ห้ามถอยไปนับทุกใบ
- คิวรี: ใบที่เปิดในช่วง ∪ ใบค้าง ∪ ใบที่อนุมัติครบในช่วง (`fetchAllPages`) · ดึง `data` เฉพาะเมื่อมีการ์ดนับตามช่อง · `wf_tasks` เฉพาะเมื่อมีการ์ด "ค้างที่ใคร"
- ตัวจัดหน้า = แบบ UI §6.50 (คลังการ์ด → ผืนงานข้อมูลจริง → ตั้งค่า) · 📱 มือถือกด "จัดหน้า" = การ์ด "ฟีเจอร์นี้ไม่รองรับมือถือ"
- ฮาร์เนส: `?p=Workflows&tab=dash&wfdash=1` (fixture ใน `audit/mockSupabase.js`)
- ⏭️ ต่อไป (user 04/12): ขยายตัวจัดหน้าเดียวกันไปข้อมูลการเชื่อมต่อ Node-RED/เครื่องจักร — ยังไม่ทำ

## 🔁 ชื่อไลน์เปลี่ยนแล้วใบรอบค้าง (2026-11-30 · user "ไล่แก้ใบ BBS ที่ค้างก่อน")
**อาการ:** ใบ BBS ต.ค. 4 ใบ (BBS-2611-001/002/009/012) ค้างขั้นแรก "ไม่พบไลน์ … ในทะเบียนไลน์" ตั้งแต่ 26/11
**ต้นเหตุ:** ใบรอบเก็บ `line_name` เป็นข้อความ · เปลี่ยนชื่อไลน์ที่ /linesetup ไม่ได้ไล่แก้ `wf_grid_sheets`/`wf_instances`/`bbs_sheets`
(id 9: LINE ASSY TSRA → ASSEMBLY 1 → Assembly Line D - GWM&RA · id 54: TSRA-1 → Line D4 · id 21: Rework - PD1 → Finishing - PD1)
**แก้ (user เคาะรายใบ):** Rework - PD1 → ย้ายเป็น Finishing - PD1 (ใบเดินต่อ ได้ผู้รับ 13 คน) · ASSEMBLY 1 / LINE ASSY TSRA →
เติม 2 ช่องที่ใบ Assembly Line D ต.ค. ยังไม่มี (8 ช่องที่ต่างกันใช้ค่าในใบใหม่ที่บันทึกทีหลัง) แล้วยกเลิก ·
TSRA-1 → ไม่ใช่ไลน์เดียวกับ D4 ยกเลิก · ใบตารางเก่า 3 ใบย้ายออกจาก public (สำรอง `archive.bk_wf_bbsfix_20261130_*`)
🔴 **ยกเลิกใบรอบอย่างเดียวไม่พอ** — `wf_bound_scan` เปิดรอบใหม่ให้ใบตารางที่ไม่มีใบงาน in_progress/returned/approved
(ยกเลิกไม่นับ) ทุกคืนจนครบ 40 วันหลังปิดรอบ ⇒ ใบตารางที่ไม่ใช้แล้วต้องย้ายออก ไม่งั้นใบค้างเกิดใหม่ทุกวัน
**กันเกิดซ้ำ:** `handleRenameLine` เรียก RPC `wf_rename_line_refs` (migration `20261130b_wf_bbs_line_rename_fix_main.sql` · apply แล้ว)

## 🔗 4M เข้า e-Workflow — ใบงานผูก "ตัวเอกสาร" ทีละใบ (record · 2026-11-30 · คำสั่ง user "ทำ 4M เข้า e-workflow ต่อเลย")
migration `20261130c_four_m_wf_engine_main.sql` (**apply แล้วผ่าน MCP** · ฟังก์ชันเดิม 5 ตัวสำรองที่ `archive.bk_fn_20261130c_four_m_wf`)

**user เคาะ 4 ข้อ:** ① ปรับได้เฉพาะ "ใครอนุมัติ" 2 ขั้นตายตัว SV → QA ② ส่วนงานที่เปิด = แจ้งเตือน **ในแอปอย่างเดียว**
③ **เปิดทีละส่วนงาน** (ยังไม่เปิด = เดิมทุกอย่าง · ใบที่ค้างคิวก่อนเปิดเดินแบบเดิมจนจบ) ④ `pending_doc` ไม่เข้า engine — เริ่มเมื่อใบเข้า `pending`

| เรื่อง | ที่อยู่ |
|---|---|
| ใบงานระบบ | `wf_defs.key='four_m'` (เจ้าของ QA · prefix `4M`) · `flow_schema.record='four_m'` · ขั้น `sv` (perm_in_line `four_m:approve_sv` match **`scope`** = คนผูกไลน์/ไลน์แม่ ∪ หัวหน้าระดับส่วนงานที่ไม่ผูกไลน์) → `qa` (perm_in_unit `four_m:approve_qa` ส่วนงาน QA · `skip_if {requires_qa:false}`) |
| สวิตช์ | ตาราง `wf_engine_rollout(subject, section)` · เขียนผ่าน RPC `wf_set_rollout` (คีย์ `wf:publish`) · จอ = การ์ดบนสุดของใบ 4M ใน `/workflow-designer` |
| เปิดใบงาน | trigger `trg_four_m_wf_on_status` (four_m_logs → `pending` ทั้ง insert/แนบเอกสาร/รีเซ็ต) → `four_m_wf_open` · รีเซ็ต = ใบงานเก่า cancel/revoke แล้วเปิดใหม่ · เปิดไม่ได้ = warning + ใบเดินปุ่มเดิม (ไม่ลากการบันทึก 4M ล้ม) |
| ผลกลับ four_m_logs | trigger `trg_wf_four_m_sync` (wf_instances) · CAS สถานะเดิม · ไม่ตรง = **ล้มทั้งธุรกรรม** · ผ่านด่าน `protect_four_m_status` ด้วย `esm.wf_sync` (ตั้งได้เฉพาะในฟังก์ชัน definer) |
| ปุ่มเดิมถูกบล็อก | `protect_four_m_status`: มีใบงาน in_progress = ห้ามเดินสถานะ/ลงลายเซ็นทางเดิม (ยกเว้นรีเซ็ตด้วยคีย์ reset) — **อยู่ก่อน admin bypass** |
| กดจากหน้า 4M | RPC `four_m_wf_act(task, action, comment, rev, qa_image_url)` = แนบรูป QA + `wf_act` ธุรกรรมเดียว · จอ `Report.jsx` แท็บ 4M อ่านใบงานผ่าน `loadFourMEngine`/`fourMEngineRow` (`src/utils/fourMEngine.js`) |
| ข้ามขั้น | `wf_act` อ่าน `skip_if {field, eq}` ของขั้นถัดไปเทียบ `wf_instances.data` (ใช้ได้ทุกใบ · ใบที่ไม่มี skip_if = เดิมเป๊ะ) |
| ส่งกลับแก้ | ใบ record ส่งกลับไม่ได้ (4M เดิมมีแต่ตีกลับ) |
| แจ้งเตือน | เปิดใบงาน = DB ยิง `wf.task_assigned` ถึงผู้รับผ่าน pg_net (`four_m_wf_notify` · ลิงก์ `/report?tab=4&focus=`) · กดอนุมัติ = จอยิงตาม `notify` ของ RPC · **Telegram `new_4m`/รีเซ็ต ผ่าน `notifyFourMTelegram()` เท่านั้น** (ด่าน `four-m-new-telegram-via-gate`) — ไฟล์ edge `send-notification` 62 KB ห้าม deploy ผ่าน MCP จึงกันที่ตัวเรียก |
| คิวงานของฉัน | ใบ 4M ที่มีใบงาน = ตัดออกจากแถว "4M รออนุมัติ" (ขึ้นเป็นงานที่มอบถึงตัวแทน · ลิงก์ไปหน้า 4M) |
| เปิดใบเองไม่ได้ | `wf_start` ปฏิเสธใบ record · `/workflows` แท็บเปิดใบใหม่ไม่โชว์ (`RECORD_DEF_KEYS`) |
| หน้าออกแบบ | ใบ record: ซ่อนช่องกรอก/role/ผูกรอบ · ห้ามเพิ่ม/ลบ/สลับขั้น · ชนิดขั้นล็อก · พรีวิว "ส่งถึงใคร" ใช้ส่วนงานตัวอย่างที่เลือกในการ์ดสวิตช์ · ด่านเดียวกันใน `wf_request_publish` |

**ผลจำลองบนฐานจริง (30/11 · DO block ที่ raise ท้าย = rollback ทั้งก้อน · ไลน์ SUB APRON PD3):**
เปิดใบงานเอง ผู้รับขั้น SV 11 คน (ไม่มีผู้เปิดใบ) · ปุ่มเดิมโดนบล็อก · SV อนุมัติ → log `pending_qa` + ผู้รับ QA 26 คน ไม่มี SV คนเดิม ·
QA อนุมัติ + รูป → `approved` · รีเซ็ต → ใบงานเก่า `revoked` + เปิดใหม่ · ใบไม่ต้อง QA → SV อนุมัติแล้วปิดเลย (sv = approved_by) ·
ส่งกลับแก้ถูกบล็อก · ตีกลับ → `rejected` + เหตุผล · ส่วนงานที่ยังไม่เปิด (PD1) → ไม่มีใบงาน
⚠️ **ต่างจากปุ่มเดิม:** QA ค่าเริ่มต้น = เฉพาะคนในส่วนงาน QA (ปุ่มเดิม = ทุกคนที่ถือคีย์ทั้งโรงงาน เช่น manager PD) — ปรับได้ที่หน้าออกแบบ

**ย้อนกลับ:** ชั้น 1 ปิดสวิตช์ (`delete from wf_engine_rollout where subject='four_m'`) · ชั้น 2-3 ดูหัวไฟล์ migration

## 📘 WI การใช้โปรแกรม — ใบงานระบบ record ตัวที่ 2 (`wi_doc` · 2026-12-01)
ผูกตัวเอกสาร `wi_documents` ทีละเล่ม · 2 ขั้นตายตัว `check` → `approve` (ค่าเริ่มต้น `creator_head` 1/2 ชั้น) · ผู้จัดทำ = คนกดส่ง (`wi_submit`) ·
ผลกลับผ่าน trigger `wf_wi_sync` · `wf_request_publish` รู้จัก record 2 ชนิด (`four_m` · `wi_doc` — key ของใบงาน = ชนิดเอกสาร) ·
หน้าออกแบบ: การ์ดสวิตช์รายส่วนงาน + ตัวเลือก "หัวหน้าของไลน์" เฉพาะ 4M · `RECORD_DEF_KEYS`/`RECORD_STEP_KEYS` ใน `wfSchema.js` · 📄 `wi-builder.md`

## 📦 Store Usage — record ตัวที่ 3-4 (`su_booking` · `su_request` · 2026-12-04)
ใบจองรายเดือน `su_bookings` (3 ขั้น `head` → `mgr` → `gm` · `creator_head` 1/2/3 ชั้น) · ใบขอเบิกด่วน `su_requests` (ขั้นเดียว `head` · 1 ชั้น) ·
ส่งผ่าน RPC `su_submit_booking`/`su_submit_request` · ผลกลับผ่าน trigger `wf_su_sync` · `wf_request_publish` รู้จัก record 4 ชนิด
(migration `20261204_store_usage_main.sql` แทนที่ข้อความบนนิยามตัวจริง — **คงด่าน `wf_check_when`** · ตัวเดิมสำรองใน `archive.bk_fn_20261204_su`) · 📄 `store-usage.md`

## ⏳ ยังไม่ทำ (ตั้งใจ — ตาม E-WORKFLOW-DESIGN §13)
- โหมด `bound` ทำแล้วสำหรับ "ใบรอบเอกสาร" (25/11 ↑) · 4M ผูกแล้วแบบ record (30/11 ↓) · ใบเสนอราคายังไม่ผูก
- `when` ข้ามขั้น · ขั้นขนาน · ช่องตาราง · SLA + escalation (`pg_cron`) · มอบอำนาจ (§9.5) · ทดลองรัน `is_test` · ใบพิมพ์ + `doc_forms`
- ~~พรีวิวจำนวนผู้รับต่อขั้นในหน้าออกแบบ~~ (ทำแล้ว 30/11) · ~~คิวงานของฉันยังไม่ดึง `wf_tasks`~~ (ดึงแล้ว 25/11)
- `wf:view_all:<key>` มีในตัวตัดสินการเห็นแล้ว แต่ยังไม่มีจอแจกคีย์ (ตั้งที่ `/permissions` เองได้)

## ประวัติ
- 2026-12-01 ใบตารางแถว = หัวข้อหน้าที่ (กลุ่มตามระดับ) + แท็บ /workflows?tab=grid + ใบ supv_duty_daily
- 2026-11-30 4M เข้า e-Workflow แบบ record (สวิตช์รายส่วนงาน · ยังไม่เปิดส่วนงานไหน)
- 2026-11-30 แก้ใบ BBS ต.ค. 4 ใบค้าง (ชื่อไลน์เก่า) + RPC `wf_rename_line_refs` ต่อเข้ากับการเปลี่ยนชื่อไลน์
- 2026-11-30 ปรับหน้าออกแบบให้ใช้ง่าย 6 ข้อ (§ปรับหน้าออกแบบ) · RPC `wf_preview_step` · `wf_check_data` รับช่องหลายค่า
- 2026-11-13 เฟส 1: ตาราง/RPC/หน้าใช้งาน/หน้าออกแบบ/แม่แบบ 4M
