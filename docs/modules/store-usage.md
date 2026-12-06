# 📦 Store Usage — วัสดุสิ้นเปลือง + PPE (`/store-usage` · 2026-12-04)

สโตร์กลางถือของ → จ่ายให้หน่วยงาน → **ตัดค่าใช้จ่ายตาม Cost Center** · แผนกถือสต็อกของตัวเองตาม MAX/MIN
แทนไฟล์ Excel "Stock Usage <เดือน>'<ปี>.xlsx" ที่สโตร์คุมอยู่

## การตัดสินใจของ user (04/12)
- ตัดตาม **Cost Center** · PPE ตัดตาม CC เท่านั้น (**ไม่เก็บรายคน** — ชีต "ทรัพย์สินส่วนบุคคล" ไม่นำเข้า)
- ราคา = ทะเบียน (`su_items.unit_price`) · ไม่มีราคา = จอเขียน "ยังไม่มีราคา" ห้ามโชว์ 0 บาท (`lineValue()`)
- **สต็อกแผนก = ระบบคิดเอง**: รับจากสโตร์ − บันทึกใช้ ± ตรวจนับ ⇒ หน่วยงานต้องบันทึกการใช้
- เอกสาร 2 ใบ **คนละใบ**:
  - **ใบจองล่วงหน้า 1 เดือน** "รายการสั่งซื้อ Asset Usage" (`su_bookings` · ต่อ CC ต่อเดือน 1 ใบ) — ผู้จอง → หัวหน้าแผนก → ผู้จัดการแผนก → ผู้จัดการทั่วไป
  - **ใบขอเบิกด่วน** (`su_requests`) — ต้องมีเหตุผล → หัวหน้า 1 ขั้น → สโตร์จ่าย
- **งบรายเดือน** ต่อ CC = แอดมินของ CC กรอกเอง (`su_budgets` · สิทธิ์ `su:budget`) · ไม่มีงบ = `no_budget` ห้ามตีเป็นงบ 0

## สูตรกลาง (pure · มีเทส)
`src/utils/storeUsage.js` — **ห้ามคิดซ้ำในหน้า**
- `bookingWindow(workDate)` — จองวันที่ **1–7** ของเดือน M = ของเข้าเดือน M+1 (`DEFAULT_CUTOFF_DAY = 7` ตามป้ายรอบในไฟล์จริง "จองผ่านระบบ 01 - 07 …") · ส่ง `getWorkDate()` เข้าไป ไม่อ่านนาฬิกาเอง
- `stockStatus({onHand,max,min})` — ถอดสูตร Status ของไฟล์จริง **ลำดับเช็คตรงสูตร**: >MAX `over` · =0 `short` · <MIN `risk` · =MIN `wait_pr` · นอกนั้น `normal` · ไม่รู้ยอด = `null`
- `topUpQty` (เสนอเติมถึง MAX) · `usageLineState` (คงเหลือหลังรับ · เกิน MAX ต้องใส่เหตุผล) · `budgetState` · `bookingFlag` · `suggestOrderQty`

## ฐานข้อมูล (Main · `supabase/migrations/20261204_store_usage_main.sql`)
ตาราง `su_items` · `su_cc_items` · `su_budgets` · `su_bookings`/`su_booking_lines` · `su_requests`/`su_request_lines` · `su_txns` (ledger) · `su_monthly` (ประวัติรายเดือน · อ่านอย่างเดียว)
- 🔴 **ยอดคงเหลือ (`su_items.store_qty` · `su_cc_items.on_hand`) ขยับผ่าน RPC `su_move` เท่านั้น** — `FOR UPDATE` · ห้ามติดลบ · ลง `su_txns` ในทรานแซกชันเดียวกัน · trigger `su_stock_guard` บล็อกการแก้ตรง (ปลดเฉพาะเมื่อ `esm.su_move=on`)
- ชนิด ledger: `receive` · `issue` (**ตัดค่าใช้จ่ายเข้า CC ตอนนี้**) · `use` · `count_store` · `count_cc`
- สถานะใบเปลี่ยนได้ทาง e-Workflow เท่านั้น (`su_doc_guard`/`su_line_guard` · `esm.wf_sync=on`) — ใบผูก record `su_booking` (ขั้น head/mgr/gm) · `su_request` (ขั้น head) · `wf_request_publish()` ถูก patch แบบแทนที่ข้อความบนตัวจริง (**คงด่าน `wf_check_when`**) · สำรองตัวเดิมใน `archive.bk_fn_20261204_su`
- ขอบเขตเขียน: `su_can_write_cc(cc)` ฝั่ง DB (CC ไม่รู้จัก = ปฏิเสธ) · ฝั่งจอ `canWriteScope(scopeIdx, ctx, {kind:'cost_center', value})`
- สิทธิ์: `page:/store-usage` · `su:store` (สโตร์: รับ/จ่าย/นับ/นำเข้า) · `su:book` (จอง/ขอเบิก/บันทึกใช้) · `su:budget` (ตั้งงบ CC)
- เอกสารส่งออก: `xlsx_store_usage` (ลง `/doc-forms` แล้ว)

## นำเข้า/ส่งออกไฟล์ Stock Usage (แท็บ สโตร์)
ตัวแกะ `src/utils/storeUsageImport.js` (pure · มีเทส) → RPC `su_import` (เฉพาะ `su:store` · ≤ 5000 แถว/ครั้ง · จอแบ่งชุดละ 1000)
ลงทะเบียน ImportKit คีย์ `store_usage` (`src/utils/importRegistry.js` · `isStockUsageSheet`)
- ใช้ชีต "Stock Usage …" **ล่าสุด** · แต่ละรอบ "จองผ่านระบบ 01 - 07 <เดือน> <ปี พ.ศ. 2 หลัก>" = 1 เดือน (รับคำสะกดผิด `เม.ษ.`)
- ยอดคงเหลือตั้งต้น = "คงเหลือ" **ต้นเดือนถัดไป** ของรอบล่าสุด · ตั้งยอดผ่าน ledger `count_cc`/`count_store` (ติ๊กไม่ตั้งยอดได้ = อัพเดทแค่ทะเบียน/MAX/MIN/ประวัติ)
- 🔴 **ยอดติดลบในไฟล์ → ลง 0 + ขึ้นรายการให้ไปตรวจนับ** (ห้ามเก็บค่าติดลบ)
- 🔴 **CC + Material ซ้ำหลายแถว → รวมแถวเดียว**: คงเหลือบวกกัน · MAX/MIN ใช้ค่าสูงกว่า · ขึ้นรายการ
- ราคาไม่ตรงกันระหว่างแถว = ใช้แถวแรก + ขึ้นรายการ · ประวัติเก็บเฉพาะเดือนที่มีสั่ง/เบิก + เดือนล่าสุด (เก็บตามไฟล์ ไม่แต่ง)
- Store Hub: หน่วย "PACK (100 PC)" คูณเป็นชิ้น · ไม่มียอด = ขึ้นรายการ ไม่เดา 0 · ชีต "สั่งซื้อจำกัดจำนวน" → `pack_qty`/`order_rule`
- ไฟล์จริง Nov'26 (ทดสอบตัวแกะ 04/12): ทะเบียน 1,424 · CC-รายการ 5,839 · ประวัติ 15,289 · Store Hub 55 · ติดลบ 135 · ซ้ำ 27 กลุ่ม
- ส่งออก = หัวคอลัมน์เดิมของไฟล์สโตร์ (`stockUsageAoa`) · ไม่รู้ราคา = ช่องว่าง

## สถานะ
- 04/12: โค้ด + migration อยู่ branch `claude/store-usage` · migration apply ที่ MAIN แล้ว 04/12 (user รันใน SQL Editor · เช็ค 9 ตาราง · RLS ครบ · `wf_check_when` คงอยู่) · หน้า `StoreUsageMockup.jsx` = ภาพตัวอย่างจากใบจริง

## หน้าตา (04/12 · user "ux/ui ไม่เหมือนหน้าอื่น" → แก้ตาม UI-CONVENTIONS §6.35 / UI-STANDARD)
- การ์ดตัวเลขทุกแท็บ = `<KpiTile>` · แถบแจ้ง = `<NoticeBar>` · ปุ่ม = `.pg-btn` ไม่มี emoji · แท็บไม่มี emoji
- ชิปสถานะ = พื้น `toneDim` + ตัวสี (แบบ `/line-stock`) · **ป้ายไทย** หมด / ต่ำกว่า MIN / ถึง MIN รอ PR / เกิน MAX / ปกติ
  (คำในไฟล์สโตร์ Short/Risk/Wait PR/Over/Normal อยู่ใน tooltip + บรรทัดคำอธิบาย — สูตร `stockStatus` เดิม)
- **ไม่เลือก CC = ภาพรวมทุก CC** (`StockOverview` / `DocOverview`) กดแถว = ลงไปที่ CC นั้น · ห้ามกลับไปเป็นจอว่าง "เลือก CC ก่อน"
- แถบกรองเดียว: CC · เดือน (แท็บใบจอง/สโตร์) · สถานะ + ค้นหา (แท็บสต็อก) — state อยู่ที่หน้าแม่
- รายการ = **ชื่อก่อน · `MAT xxx` ตามหลัง** (`ItemLabel`) · เรียงตามชื่อ
