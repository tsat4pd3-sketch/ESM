# 📊 ไฟล์นำเสนอ/ประชุม

สไลด์ที่สร้างจาก**ข้อมูลจริงในฐาน** เพื่อใช้ประชุมมอบหมายงาน — เก็บไว้ที่นี่เพื่อให้ session อื่นรู้ว่า
เคยนำเสนอตัวเลขอะไรไปแล้ว และ**ตัวเลขนั้นวัดเมื่อไหร่** (ตัวเลขในสไลด์คือ snapshot ไม่ใช่ค่าสด)

🔴 **กติกา:** สไลด์ทุกใบต้องเขียนวันที่วัดข้อมูลไว้บนสไลด์ · ห้ามใส่ตัวเลขที่ไม่ได้มาจากคิวรีจริง ·
ธีม/สี/ฟอนต์ใช้ skill `tsg-presentation-theme` (Tahoma · เขียวเข้ม-ส้ม)

| ไฟล์ | วันประชุม | เรื่อง | ข้อมูล ณ |
|---|---|---|---|
| `TSAT_Production_Store_Coordination_2026-09-25.pptx` | 25/09/2026 | การประสานงาน ผลิต ↔ สโตร์ · ลูปเรียกงานจากสโตร์ยังไม่ครบ + มอบหมายงาน 7 ข้อ | 24/09/2026 |
| `TSAT_Production_Pull_Loop_Flow_2026-09-25.pptx` | 25/09/2026 (บ่าย) | **โฟลว์การเรียกงาน ผลิต ➜ สโตร์** · swimlane 7 ขั้น + หน้าจอ/ปุ่มรายขั้น + ตัวขวาง min/max + มอบหมาย 6 ข้อ | 25/09/2026 |
| `TSAT_ESM_Department_Roadshow_2026-10.pptx` | roadshow ปลาย ต.ค. 2026 | **ร่าง 1** — แต่ละส่วนงานนำเสนอ ก่อน (manual) / หลัง (ESM) / ลดอะไร + การส่งต่องานข้ามแผนกที่วัดได้ · 19 สไลด์ **TSG R01** (12/10 เปลี่ยนจาก R00) · โน้ตผู้พูดภาษาไทย · สร้างจาก `roadshow_build/build_roadshow.py` | 06/10/2026 (ผลิต→MTN · ปิดกะ) · ตัวเลข "ก่อน" = ช่องให้ส่วนงานกรอก |
| `TSAT_ESM_Program_Overview_2026-10_EN.pptx` · `…_TH.pptx` | roadshow ปลาย ต.ค. 2026 · ภาพรวมโปรแกรม | 23 สไลด์ **ธีม TSG R01 (พื้นขาวทุกหน้า รวมปก/ปิด)** · ฉบับอังกฤษ + ฉบับไทยจากเนื้อหาชุดเดียว — แผนกไหนใช้อะไร (10 แผนก) · 2 สายงานข้ามแผนก · 4 เสา เห็นทันที / ลดงาน / ใช้ง่าย / ลดต้นทุน · **ไม่มีตัวเลขเงินบาท** · โน้ตผู้พูดไทยบอกสถานะจริงรายแผนก · สร้างจาก `roadshow_build/build_overview.py` | 06/10/2026 |
| `TSAT_ESM_Roadshow_Prep_2026-10-12.pptx` | 12/10/2026 15:00 ประชุมเตรียมความพร้อม | 11 สไลด์ไทย **TSG R01** — วาระ 60 นาที · ไทม์ไลน์ถึงวันงาน · โครงนำเสนอ 3 นาที + ตัวอย่าง MTN · ตาราง 10 ส่วนงาน (workflow · จอเดโม · ตัวเลข · ต้องระวัง) · กติกาการพูด · มอบหมายงาน · สร้างจาก `roadshow_build/build_prep_meeting.py` | 06/10/2026 |
| `TSAT_ESM_IT_Server_Migration_2026-10-20.pptx` | 20/10/2026 15:00 คุยกับไอที ย้ายระบบเข้าเซิร์ฟเวอร์บริษัท | 7 สไลด์ไทย **TSG R01** — ระบบตอนนี้ (ภาษาหน้างาน↔คำไอที) · ทางเลือก A/B/C · สิ่งที่ต้องเตรียม + ความปลอดภัย · **ผังขยายหลายโรงงาน (ศูนย์กลาง INET + company_id) · ขยาย 3 ขั้น / ใช้ร่วม-แยกต่อโรงงาน** · คำถามถึงไอที · สร้างจาก `roadshow_build/build_it_migration.py` | 20/10/2026 |
| `TSAT_ESM_Cost_Summary_2026-10-20.pptx` | สรุปต้นทุน ESM ก่อน/หลังย้ายไป INET | 5 สไลด์ไทย **TSG R01** — ใช้ไปแล้ว ~32,000 บาท (พ.ค.–ต.ค. · ไม่รวมค่าแรง) · ต่อปีตอนนี้ ~102,000 vs หลังย้าย INET ~204,000 · ได้อะไรกลับมา + ค่า INET ต่อโรงงาน · คำถามยืนยันราคา + สมมติฐาน · สร้างจาก `roadshow_build/build_cost_summary.py` | 20/10/2026 |
| `TSAT_ECM_EVP_BuildVsBuy_2026-11-11.pptx` | ประชุม EVP เรื่อง ECM (ยังไม่กำหนดวัน) | **โครงการ Automation & Paperless (ECM) · Build vs Buy** · 14 สไลด์ไทย **TSG R01** — สิ่งที่ขอให้ตัดสิน · ขอบเขตทับซ้อน ECM/SFM/OT/OM · ข้อเท็จจริง SFM · 4 ทางเลือก · Decision Matrix (ค่าตั้งต้นจากบันทึกเชิญ) · TCO · Infra · Integration · คน · Governance + RACI · Roadmap · ขออนุมัติ 4 ข้อ · **ไม่มีราคา vendor (รอใบเสนอราคา)** · สร้างจาก `roadshow_build/build_ecm_evp.py` | ต.ค.–11/11/2026 |
| `TSAT_ECM_TCO_5Y_Template_2026-11-11.xlsx` | ใช้คู่กับเด็คด้านบน | แม่แบบ TCO 5 ปี (Opt1–5: In-house · ต่อยอด SFM · Bendix · OutSystems · VR) + Decision Matrix ถ่วงน้ำหนัก · ช่องเหลือง = กรอก · นับช่องว่างแล้วขึ้น "ห้ามเทียบ" · Opt2 ใส่แค่ INET + เครื่องมือ AI (มีที่มา) · สร้างจาก `roadshow_build/build_ecm_tco.py` | 11/11/2026 |
| `ECM-PMO_SFM-Facts_2026-11-11.md` · `ECM-PMO_Project-Charter-RACI_2026-11-11.md` | ใช้คู่กับเด็คด้านบน | ข้อเท็จจริง SFM (ทุกตัวเลขมีที่มา + ประกาศผลประโยชน์ทับซ้อน) · ร่าง Charter + RACI เต็ม | 11/11/2026 |
| `TSAT_ECM_Project_Team_2026-11-12.pptx` | ใช้ภายในทีม + อยู่ในเด็ค EVP หน้า 12 | ผังทีมงานโครงการ ECM (ร่าง) 1 หน้า **TSG R01** — PMO กำกับ ทีม IT · ทีม OT · ตัวแทนหน่วยงาน 7 หน่วย (Qnex · IEC · MTN · HR · F&A · QSM · ผลิต) · ชื่อคนทุกช่อง [รอระบุ] · สร้างจาก `roadshow_build/build_ecm_team.py` (เด็ค EVP เรียกฟังก์ชันเดียวกัน) | 12/11/2026 |
| `TSAT_SPG_PMO_Prep_2026-11-24.pptx` · `SPG-PMO_Prep-Pack_2026-11-24.md` | เตรียมความพร้อม PMO สาย SPG ใน TSOS | 11 สไลด์ไทย **TSG R01** + เอกสารฉบับเต็ม — ผัง TSOS (Holding Biz Plan 2027 Draft1 หน้า 70) · **จุดชน Holding ↔ SPG (OEE · TPM · HR · New model · E-Workflow · ML/Interlock) + หลักแบ่งตามชั้นข้อมูล** · คำถามให้ที่ประชุมตัดสิน 5 ข้อ · เงื่อนไขก่อนรับบริษัทที่ 2 · Key User 6 หน่วย · Dev 6 คน + onboarding · ขอ Shared Support · Roadmap · RACI · ชื่อคน [รอระบุ] · สร้างจาก `roadshow_build/build_spg_pmo.py` | 24/11/2026 |
| `TSAT_ESM_Platform_Team_2026-12-01.pptx` | ทีม ESM Platform ทั้งกลุ่ม (~40 บริษัท · ถึงปี 2030) | 7 สไลด์ไทย **TSG R01** — โจทย์ · ผังทีม (ทีมแกน 4–5 คน + Claude 5 seat · IT/OT ซัพพอร์ต · Special User บริษัทละ 1 คน) · JD ทีมแกน · Special User · แบ่งงาน IT/OT · ที่ยังต้องตกลง 5 ข้อ · ชื่อคน/ชั่วโมง/% เวลา = [รอระบุ] · สร้างจาก `roadshow_build/build_platform_team.py` | 01/12/2026 (ข้อมูลจาก user) |
| `TSAT_ESM_Platform_Plan_KPI_2026-12-03.pptx` · `TSAT_ESM_Platform_OnePager_2026-12-03.pptx` · `ESM-Platform_Plan-KPI_2027-2030.md` | 3 ธ.ค. 2569 · บางนา · ประชุมกับ TSOS PM เรื่องแผนปีหน้า + KPI | 8 สไลด์ไทย **TSG R01** + สรุป 1 หน้า (ฟังก์ชันเดียวกับหน้า 2) + เอกสาร — แผนรายไตรมาส 2027–2030 (gate G1/G2 · บริษัทสะสม ~4/16/28/40 = สมมติฐาน ~1/เดือน) · ปี 2027 รายไตรมาส · ร่าง KPI 11 ตัวตามโครง KPI Online (เป้า/น้ำหนัก = [รอตกลง]) · คำถาม 12 ข้อ · สร้างจาก `roadshow_build/build_platform_plan_kpi.py` | 01/12/2026 (แผน = ข้อเสนอ) |
| `TSAT_ESM_Workflow_Rollout_2026-12-03.pptx` · `TSAT_ESM_Rollout_Data_Template_2026-12-03.xlsx` | ขยาย ESM ทั้งกลุ่ม (นายขอดู workflow + ข้อมูลที่ทุกโรงงานต้องเตรียม) | เด็ค 12 สไลด์ **TSG R01**: แผนที่ 6 โมดูล + จุดตัดข้ามโมดูล 14 จุด (เลขเดียวกันทั้งเด็ค) · workflow 8 ขั้น × 5 โมดูล (ผลิต · ซ่อม · โลจิสติกส์ · คุณภาพ · คน — ต่อยอดจาก `ESM_Workflow_By_Function_TH`) · ลำดับเตรียมข้อมูล A→E · ใครเตรียม · นอก Excel · กติกาข้อมูล — Excel 34 ชีท (30 ชีทข้อมูล + README · ลำดับ/สถานะ · ไฟล์แนบ · เลขฟอร์มบริษัท): **ชื่อช่อง + dropdown ตรวจจาก information_schema / CHECK constraint ของฐานจริง 3 ธ.ค.** · ชีท C05/D02/D03 ใช้หัวคอลัมน์เดียวกับหน้านำเข้าที่มีในระบบ · สร้างจาก `roadshow_build/build_rollout_workflow.py` + `build_rollout_templates.py` | 03/12/2026 |
| `TSAT_ESM_Plan_2027_Rollout_2026-12-04.pptx` | แผนงานปี 2027 (ที่ประชุมยังไม่ชัด ขอดูแผนปีหน้า) | 11 สไลด์ **TSG R01** — สรุป 1 หน้า (4 งาน: ตั้งทีม · ฐานราก · ชุดขึ้นระบบ · นำร่อง 3 โรงงาน) · ทีม: Dev 5 คน IT กลาง + Special User ~30 คน 7 กลุ่มธุรกิจ (ข้อมูลจาก user 04/12) · แผนรายเดือน 2 สาย + ด่าน G1/G2 · **playbook ขึ้นระบบโรงงานใหม่ (เริ่มนับ 1) 6 phase P0–P5** + ลำดับเปิดโมดูล + ด่านผ่าน + RACI · ต่างจาก TSAT4 ตรงไหน · ความเสี่ยง — **ระยะเวลาราย phase = ประมาณการตั้งต้น ยืนยันหลังนำร่อง** · สร้างจาก `roadshow_build/build_plan_2027.py` (ผ่าน `pptx_check.py`) | 04/12/2026 |
| `TSAT_TSIA_OT_Digitalization_Split_2026-12-07.pptx` | คุยกับทีม OT (คุณ Nikorn) + คุณ Theerayut | 1 สไลด์ **TSG R01** — แบ่งหน้าที่ตามเส้นทางข้อมูล: OT = Machine Connectivity (ต่อเครื่อง ส่งค่าขึ้น server) · จุดส่งมอบ = ค่าลงฐานข้อมูลบน server · Digitalization = ใช้ข้อมูล (OEE/TPM/Utility · สูตรที่เดียว) · คนบันทึกสาเหตุ/ของเสีย · ข้อตกลง 4 ข้อ — user ยืนยันหลักนี้ 07/12 · สร้างจาก `roadshow_build/build_ot_digital_split.py` | 07/12/2026 |
| `TSAT_TSIA_Plan_2027_2026-12-07.pptx` | แผนปี 2027 ฉบับปรับตามผัง TSIA (แทนฉบับ 04/12 `TSAT_ESM_Plan_2027_Rollout_2026-12-04.pptx`) | 13 สไลด์ **TSG R01** — **08/12 เพิ่มสไลด์ Rollout Roadmap 2027–2029** (user: นับเป็นบริษัท ~40 · ต้องจบภายใน 2029 ไม่ถึง 2030): 3 นำร่อง (2027) → ~16 (2028) → ~21 (2029) · เริ่ม P0 ~2 บริษัท/เดือน ต.ค. 2027–มิ.ย. 2029 · ทำพร้อมกัน ~10 · ด่าน G3/G4 — ตัวเลขคิดจาก playbook ~6 เดือน/บริษัท ยืนยันหลังนำร่อง · **08/12 user ตอบข้อตัดสินใจ 3 ข้อ:** SPG Support ตั้งตาม 5 SPG (รวม 30–50 คน) · นำร่อง TSAT4 (Automotive metal forming) · TSPT4 (Plastech) · TSGP1 (MOCY) · MAT แยกรายบริษัท (อ้างคู่ comcode) · รหัสพนักงานมี comcode นำหน้าไม่ซ้ำข้ามบริษัท — **10/12 user:** นำร่องคือ **TSAT4** (แก้จาก TSA4) · **MAT + BOM ต้องครบก่อน go-live** (ข้อมูลพาร์ทเป็นฐาน — สไลด์ 6/7/8 + เทมเพลตชีท D04 เปลี่ยนเป็น "ต้องมี") — ยังเปิด: ผัง Solution #1/PMO · งบ 2027 — ทีมตามผัง TSIA (Steering → Holding/SPG Project → Digitalization & OT → Digitalization + OT · Shared Support · ERP) · ขอบเขต Digitalization 6 เรื่อง × ESM มีแล้ว × ปี 2027 · Dev 5 คนตามชื่อในผัง (จับคู่บทบาท = รอระบุ) · SPG Support Team 6–10 คน/SPG · แผนรายเดือนเพิ่มแถวงานร่วม (ข้อตกลง OT · กติกา Holding↔SPG · Build vs Buy E-workflow/HCM) · RACI เพิ่ม Infra/Security/OT/ERP · ความเสี่ยงใหม่ (Security ยังไม่มีผู้จัดการ · 2 ผู้ให้โจทย์แย่ง Dev) — **ไม่ใช้คำว่า PMO เพราะผังไม่มี · ถามไว้ในสไลด์สุดท้าย** · สร้างจาก `roadshow_build/build_plan_2027.py` | 07/12/2026 |
| `TSAT_ESM_Workflow_Roadshow_2026-11-05.pptx` | Workflow หลักที่ใช้ทุกวัน (roadshow ผู้บริหาร · ช่วงพูด 15 นาที) + วิดีโอพากย์ไทย | 17 สไลด์ไทย **TSG R01** — ทำไมต้องมี ESM (ก่อน/หลัง) · วงจรหนึ่งวัน · เช็คชื่อ+PPE · เปิดกะ+สแกนใบงาน · ตรวจ AM · แจ้งซ่อม MO · ใบตรวจ QA+พิมพ์ · 4M · คัมบัง · วางแผน · ไทม์ไลน์ · OBEYA · ก้าวต่อไป · ถาม-ตอบ · ภาพหน้าจอ = **ข้อมูลจำลอง** (harness `audit/`) · บทพากย์อยู่ใน notes + `roadshow_build/workflow_narration.json` · วิดีโอ ~10.5 นาที (เหลือ ~4 นาทีถาม-ตอบ · พูดสดตาม notes ~13 นาที) ทำซ้ำด้วย `roadshow_build/render_workflow_video.sh` (เสียง MMS-TTS ไทย offline · ไฟล์วิดีโอไม่เก็บใน git) · สร้างจาก `roadshow_build/build_workflow_video.py` | 05/11/2026 |
| `TSAT_ESM_Workflow_OnePage_2026-11-11.pptx` | สรุปหน้าเดียว ESM แบบเน้นภาพ (ขมวดจากเด็ค workflow) | 1 สไลด์ **TSG R01** — ภาพหน้าจอ 8 ภาพ (4 กลุ่ม × 2) + แถบข้อมูลไหลต่อกัน (สแกนใบงาน → ยอด/OEE → สต็อก → BOM → KPI) · ข้อมูลจำลอง · สร้างจาก `roadshow_build/build_workflow_onepage.py` | 11/11/2026 |
| `TSAT_ESM_Trial_Evaluation_A4_2026-11-23.{png,pdf}` | วิธีประเมินผล ESM หลังทดลองใช้ทั้งโรงงาน 1–2 เดือน (A4 แนวนอน 1 หน้า) | หลักฐาน 3 แบบ (ระบบ · ก่อน/หลัง · ผู้ใช้) · 6 ด้านที่วัด · กับดักที่ต้องกำกับ · แผน 2 สัปดาห์ · ต้นฉบับ `roadshow_build/eval_framework_a4.html` (render ด้วย playwright) | 23/11/2026 |
| `TSAT_ESM_Trial_Week1_Metrics_2026-11-23.xlsx` | ตัวเลขประเมินผลสัปดาห์ 1 (ดึงจากระบบ · ข้อ 1/2/4/5/6) | รายสัปดาห์ 31/08–16/11 · ชีทสรุป ก.ย. vs พ.ย. + 4 ชีทรายละเอียด · นับจำนวนล้วน ไม่มีชื่อคน · ดึงจาก DR + Main 23/11 | 23/11/2026 |
| `TSAT_ESM_Benefits_Report_2026-11-23.pdf` | รายงานประโยชน์ ESM หลังทดลองใช้ทั้งโรงงาน (A4 · 4 หน้า) | เรียงตาม user: ไร้กระดาษ → e-Workflow → วิเคราะห์ได้ทันที (OEE/PPM/TPM/ตรวจสอบ) → แจ้งเตือน/งานค้าง/สรุปแผนก → เรื่องที่ยังต้องแก้ · ป้าย วัดจริง/ประมาณการ/เชิงคุณภาพ ทุกตัวเลข · **กระดาษนับตามหน่วยของใบจริง** (เช็คชีทรายเดือน AM/LPA/BBS/Poka-yoke = 1 แผ่นต่อเครื่อง·ไลน์ ต่อกะ ต่อเดือน) แยกจาก "ครั้งที่บันทึก" (งานคีย์ Excel) · ต้นฉบับ `roadshow_build/benefits_report.html` | 23/11/2026 |
| `TSAT_ESM_Benefits_2026-11-23.pptx` | เด็คสรุปประโยชน์ ESM (ธีม TSG R01 · 9 สไลด์) | ตัวเลขชุดเดียวกับรายงาน PDF · ต้นฉบับ `roadshow_build/build_benefits_deck.py` | 23/11/2026 |
| `TCM_SmartFactory_RunOfShow_2026-12-14.pdf` | กำหนดการ + สคริปต์เดโม + ผลตรวจความพร้อม เยี่ยมชม Smart Factory ของ TCM (Director ทุกธุรกิจ · 35 นาที) | Factory Map → Line 60/61 golden thread → AM → QA (ทางเลือก B สโตร์/คัมบัง) · จอภาษาอังกฤษ พูดไทย · ตัวเลขดึง 1/12 ต้องดึงซ้ำ 12/12 · ต้นฉบับ `roadshow_build/tcm_runofshow.html` | 01/12/2026 |

## ตัวเลขหลักที่นำเสนอ 25/09 (เก็บไว้เทียบรอบหน้า)

ที่มา: DR project (`eyhclzkifitbhbljgoav`)

| ตัววัด | ค่า ณ 24/09 |
|---|---|
| ใบเรียกผลิตพาร์ทลูกค้าง (`child_lot_requests` pending) | 108 ใบ · ปิดจบ 18 · เก่าสุด 76 วัน |
| ใบเบิกวัตถุดิบค้าง (`raw_withdrawal_requests` pending) | 748 ใบ · จ่ายจริง 16 |
| ใบขอซื้อค้าง (`purchase_requests` pending) | 5,626 ใบ · สั่งจริง 213 · เก่าสุด 75 วัน |
| ใบเบิกบรรจุภัณฑ์ (`packaging_withdrawal_requests`) | 0 ใบ (ทะเบียน `product_packaging` มี 2 แถว) |
| อัตรา backflush (`consume` auto ÷ `issue` auto) | 2,247 ÷ 12,038 = **19%** |
| พาร์ทลูกที่ไม่มีแถวสต็อกที่ STORE | 145 จาก 155 ตัว |
| `kanban_standards` ที่ยังไม่ตั้ง `lot_size` | 193 แถว |
| ปิดใบผลิต / ระเบิด BOM สำเร็จ | 15,094 ใบ / 15,185 ครั้ง |

**ข้อสรุปของรอบนี้:** ขาที่ระบบทำเองทำงานครบ 100% — ที่ขาดคือ**ขาที่ต้องมีคนกด** (สโตร์รับใบ · บันทึกจ่ายของเข้าไลน์)


---

## โฟลว์การเรียกงาน ผลิต ➜ สโตร์ (นำเสนอ 25/09 บ่าย)

สร้างด้วย `build_flow_pull_loop.py` (อยู่โฟลเดอร์นี้ · `python3 build_flow_pull_loop.py` ต้องมี
`tsg_theme.py` + `tsg_assets/` จาก skill `tsg-presentation-theme` วางข้างกัน) —
**แก้สไลด์ให้แก้ที่สคริปต์แล้ว build ใหม่ ห้ามแก้ pptx มือ** (ไม่งั้นรอบหน้าตัวเลขไม่ตรงกับฐาน)

### ตัวเลขหลักที่นำเสนอ (ณ 25/09/2569)

| ตัววัด | ค่า | ที่มา |
|---|---|---|
| ใบขอเติม WIP ทั้งระบบ | **19 ใบ** | Main `wip_replenish_requests` |
| — ใบที่ **ไลน์กดเบิกเอง** (`source='line'`) | **1 ใบ** | ← ตัวเลขสำคัญที่สุดของสไลด์ |
| — ใบที่สโตร์สร้างเองจาก forecast | 18 ใบ | `source='store_forecast'` |
| ใบที่เดินครบลูป (picked+delivered+received) | 4 ใบ (07/09) | พิสูจน์ว่าโฟลว์ใช้งานได้จริง |
| ใบค้างรอสโตร์ | 14 ใบ · เก่าสุด 08/09 | `status='pending'` |
| `line_part_levels` ที่ตั้งแล้ว | 60 พาร์ท / 6 ไลน์ปั๊ม (23/09) | DR |
| พาร์ทที่ **ต่ำกว่า min ตอนนี้** | **14 พาร์ท / 4 ไลน์** | LINE D 7 · B 4 · A 2 · LASER E50 1 |
| ไลน์ประกอบที่ยังไม่ตั้ง min/max เลย | GOR · LWR · SUB APRON · LINE ASSY TSRA · Line 60/61 | ใช้พาร์ท 14–21 ตัว/ไลน์ |

### ข้อสรุปของรอบนี้

**โฟลว์ไม่ได้พัง — คนเริ่มลูปผิดฝั่ง** · ระบบเสนอให้เบิกอยู่แล้ว 14 พาร์ทแต่ไม่มีใครกดยืนยัน
และไลน์ประกอบยังไม่ตั้ง min/max เลย ⇒ แผงเรียกของว่างเปล่า ⇒ กลับไปเบิกทางไลน์แชท

🔴 **ข้อควรระวังเวลาเล่าเรื่องนี้รอบหน้า:** โฟลว์ที่ตกลงกันไว้ 27/08 มี **8 ขั้น** —
ขั้น "สแกน lot / id no." **ยังไม่มีในระบบ** (ทั้งระบบยังไม่เก็บ `lot_no`) สไลด์จึงวาด 7 ขั้น
พร้อมเชิงอรรถกำกับ **ห้ามวาดให้ดูเหมือนมีครบแล้ว**


> 🎨 **ธีมเด็ค = TSG Revision 01** (12/10 · user แจ้ง "หน้าปกกะหน้าท้ายต้องสีขาว revision ล่าสุด") — `roadshow_build/tsg_theme.py` ถอดจาก `Presentation_template_VX_R01.pptx` ชุดเดียวกับ `src/lib/monthlyReviewPptx.js` (พื้นขาวทุกหน้า · เขียว 068734 · ส้ม D95323 · เขียวเข้ม 0D3D14 เฉพาะ headline box/หัวตาราง · โลโก้ R01) · ⚠️ skill `tsg-presentation-theme` ที่ sync มาใน session ยังเป็น R00 (ปก/ปิดพื้นเขียว) **ห้ามเอามาทับ `tsg_theme.py`**
> · 12/10 เคลียร์ R00 หมดแล้ว: ลบ asset R00 ออกจาก `tsg_assets/` · เด็คเก่า 3 ไฟล์ (`ESM_Work_Instruction_TSG.pptx` · 2 เด็คประชุม 25/09) แปลงเป็น R01 ด้วย `roadshow_build/retheme_r01.py` (Pull Loop สร้างใหม่จาก `build_flow_pull_loop.py`) · เด็ค HTML `ESM_Work_Instruction_Presentation.html` ปก/หน้าคั่นพื้นขาวแล้ว · ด่าน `pptx-theme-r01` ใน `regressionGuards` กันไม่ให้ตัวสร้างสไลด์กลับไปใช้ R00 · infographic A4 (`build_infographic.py` · `build_workflow_infographics.py`) ยังเป็นสี R00 — ไม่ใช่สไลด์ ยังไม่ได้รับคำสั่งให้เปลี่ยน

---

## 🩹 PowerPoint ขึ้น "found a problem with content" ต้องกด Repair (แก้ 03/12/2569)

**สาเหตุ:** `tsg_theme.rect(shadow=True)` เขียน `<a:effectLst>` ซ้ำ 2 ตัวต่อ shape (python-pptx สร้างตัวว่างไว้แล้วตอน
`shadow.inherit = False` แล้วเรายังเพิ่มอีกตัว) — LibreOffice เปิดได้ปกติ จึงไม่เคยเห็นตอนตรวจด้วยภาพ ·
เด็ค workflow มีอีกจุด: ลูกศร 2 หัวเขียน `tailEnd` ก่อน `headEnd` (schema บังคับ head ก่อน tail)
**แก้แล้ว:** `tsg_theme.py` ใช้ effectLst ตัวเดิม · ลูกศรใน `build_rollout_workflow.py` เรียงใหม่ ·
เด็คเดิมทุกไฟล์ในโฟลเดอร์นี้ซ่อมด้วย `roadshow_build/pptx_fix.py` (แก้เฉพาะ XML จุดนั้น เนื้อหา/จำนวนสไลด์/เงาเท่าเดิม)
🔴 **สร้างเด็คใหม่แล้วต้องรัน `python3 roadshow_build/pptx_check.py <ไฟล์>.pptx` ให้ขึ้น OK ก่อนส่ง** —
ภาพจาก LibreOffice ไม่พอ เพราะ LibreOffice ไม่ฟ้อง XML ผิด schema แบบที่ PowerPoint ฟ้อง

---

## 📐 ตรวจเทียบ template จริง (`Presentation_template_VX_R01.pptx`) — 08/12/2569

**พบ (ทุกเด็คเป็นแบบเดียวกัน เพราะใช้ `tsg_theme.py` ตัวเดียว):** สร้างจาก template เปล่าของ python-pptx ⇒ theme Calibri ·
footer วาดเอง ("THAI SUMMIT GROUP" เป็น Tahoma แต่ template = **Arial Rounded** · x 0.62 แต่ template 0.505) ·
เลขหน้าเป็นข้อความตาย (template = field slidenum) · ปก: แถบรูปเลื่อนขวา 2.5" + บรรทัด/ขนาดไม่ตรง · divider ใช้รูปทรงคนละแบบ ·
เงา + มุมมน (template ไม่มี) · ข้อความรองสี 555555 / กรอบ D9D9D9 อยู่นอก palette · รูปเป็นสำเนาบีบใหม่ (`photo_robots.png` ไม่ได้มาจาก template)

**แก้แล้ว (ต้นเหตุ):** `build_base_template.py` ตัดฐานจาก template จริง → `tsg_assets/tsg_template_r01_base.pptx` (243 KB ·
master/layout/theme/ฟอนต์ฝัง/footer เดิมเป๊ะ) + รูปต้นฉบับ `tsg_assets/tpl_*` · `tsg_theme.py` เปิดจากฐานนี้ · ปก/divider/ปิด/
หัวเรื่อง/เลขหน้า ตำแหน่งตามตัวเลขที่ถอดจาก template · ไม่มีเงา/มุมมน · กรอบการ์ด = 0D3D14 1pt (แบบกล่อง Explanations ของ template) ·
ข้อความรอง 0D0D0D · เส้น/แท่งอ่อน 80BF9B · ด่าน `pptx-built-on-template` ใน `regressionGuards`
**สร้างใหม่แล้ว 9 เด็ค (พ.ย.–ธ.ค.):** ECM EVP · ECM Team · SPG PMO Prep · Platform Team · Platform Plan KPI + One-pager ·
Workflow Rollout · TSIA Plan 2027 · TSIA OT↔Digitalization — **ผ่าน `pptx_check.py` + คำทุกคำในสไลด์เหมือนเดิม (ตรวจแบบนับคำ)**

**ยังไม่ได้ทำ (รอตัดสิน):**
- เด็ค ก.ย.–ต.ค. (Roadshow · Overview EN/TH · Prep · IT Migration · Cost Summary · Pull Loop · Store Coordination) + แผน 2027 ฉบับ 04/12
  ยังเป็นธีมเดิม — เป็นฉบับที่นำเสนอไปแล้ว ยังไม่สร้างใหม่ · Store Coordination ไม่มีสคริปต์
- **ขนาดฟอนต์:** template ใช้ เนื้อหา 16 · คำอธิบาย 14 · กราฟ 10–11 — เด็คเรายังมีข้อความ < 14pt ราว 60–85% ของข้อความ (ต่ำสุด 11)
  แก้ได้ด้วยการลดเนื้อหาต่อหน้า/แตกหน้า ไม่ใช่ขยายฟอนต์ตรงๆ (จะล้นกล่อง)
- **กติกาในหน้า Check list ของ template:** "ต้องเป็นภาษาอังกฤษ" · "ข้อความ ≤30–40% ของพื้นที่" — เนื้อหาย่อยยังเป็นไทย (คำสั่ง user 08/12) และข้อความแน่น

**หัวข้อเป็นอังกฤษแล้ว (08/12 · คำสั่ง user "topic/header/subtitle/tile english หมด ไทยได้แค่เนื้อหาย่อย"):** 9 เด็คข้างบน —
หัวเรื่อง · subtitle · ปก · หัวการ์ด/tile · หัวตาราง · หัวกล่องในผัง · ป้ายเดือน/ระยะเวลา = อังกฤษ ·
**ไทยเหลือเฉพาะ** bullet · ช่องในตาราง (รวมคอลัมน์แรก) · แถบสรุป · ป้ายนำหน้าบรรทัด (เช่น "หลัก:") · speaker notes ·
คำประกาศคุณภาพบรรทัดไทยบนปก (มีใน template เอง) · ตรวจด้วยสคริปต์หาข้อความไทยในตำแหน่งหัวข้อ = 0 · ไฟล์ Excel ไม่ได้แตะ
- palette ในหน้า Check list เขียนเขียว `#038C3E` แต่ข้อความทุกหน้าตัวอย่างใช้ `068734` — คงใช้ `068734` ตามของจริงในสไลด์
