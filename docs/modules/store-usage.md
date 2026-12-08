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

### ไฟล์ทะเบียน MAX/MIN แบบใหม่ (06/12 · Drive "Store_usage" · คำสั่ง user)
ช่องนำเข้าเดิม (แท็บ สโตร์) รับได้ทั้ง 2 แบบ — ไม่มีชีต "Stock Usage …" ⇒ `buildMasterImport()` (ไฟล์เดียวกัน · มีเทส)
- ชีต `ms_usage`: section · objectname · costcenter · material · material_description · bun · price · **min** · current · **max** · status (หัวมีช่องว่างนำหน้าได้)
- ชีต `ms_ordermin`: material · order_min → `pack_qty` · remark → `order_rule` (ของที่ไม่อยู่ใน ms_usage ไม่สร้างใหม่)
- `dept_label` = `section` (ACC · PD1 · DIE MTN …) · `status` ในไฟล์ **ไม่นำเข้า** (ระบบคิดเองด้วย `stockStatus`)
- 🔴 **`current` ว่าง = ไม่ส่ง `on_hand` ⇒ `su_import` ไม่แตะยอดคงเหลือ** (ห้ามตีเป็น 0) · มีตัวเลข = ตั้งยอดผ่าน ledger `count_cc` เหมือนเดิม (ติดลบ → 0 + ลิสต์)
- CC+MAT ซ้ำ = รวมแถว MAX/MIN สูงกว่า (กฎเดิม) · ราคาไม่ตรง = แถวแรก · MIN > MAX = ขึ้นลิสต์ (นำเข้าตามไฟล์)
- 🔴 **นำเข้า = upsert ไม่ลบ** — คู่ CC×MAT ที่อยู่ในระบบแต่ไม่อยู่ในไฟล์ คงไว้ (จอเขียนบอก)
- ไฟล์จริง 06/12: ms_usage 5,439 แถว → ทะเบียน 1,348 · CC-รายการ 5,427 (72 CC) · ซ้ำ 12 กลุ่ม · ราคาไม่ตรง 86 · กติกาสั่งซื้อ 141 ·
  เทียบของในระบบ (จากไฟล์ Nov'26): ตรงคู่ 5,227 · ใหม่ 200 · ไม่อยู่ในไฟล์ 612 · MIN/MAX เปลี่ยน 799 · current ว่างทั้งไฟล์

## เมนู (06/12 · คำสั่ง user "แผน-สโตร์ : Usage ต่อจากหมวด Store")
แผน-สโตร์ › หัวข้อย่อย **Usage** (ต่อจาก Store · `NAV_SUB_ORDER` ใน `src/App.jsx`) › **Store Usage** (ชื่อเมนู + หัวเพจ · 06/12 คำสั่ง user "ตั้งชื่อเป็น Store Usage")

## โครงหน้าแบบกิจกรรม (06/12 · คำสั่ง user "มันจะต้องคล้ายกิจกรรม")
ส่วน `?tab=` สลับที่ Sub Bar (ทะเบียน `STORE_USAGE_TABS` ใน `src/utils/navSubTabs.js`) · ส่วนย่อย `?sec=` = Detail Bar (`SECTIONS` ใน `src/pages/StoreUsage.jsx`) · Tool Bar = รีเฟรช + 🔍

| ส่วน | ส่วนย่อย | ไฟล์ |
|---|---|---|
| Dashboard | สถานะสต็อก (ทุก CC · มูลค่า) · ใบจอง · ใบขอเบิก (รอเซ็น/รอจ่าย/ตีกลับ) — กดแถว = ไป Edit Data ของ CC นั้น | `StoreUsage.jsx` (`StockOverview`/`DocOverview`) |
| Edit Data | สต็อกแผนก · ใบจอง · ใบขอเบิก · สโตร์ (su:store) | `StoreUsage.jsx` |
| History | เบิก-จ่าย (ledger `su_txns` ตามเดือนไทย · ชนเพดาน 1000 แถว = เขียนบอกบนจอ) · ใบที่จบแล้ว (จ่ายแล้ว/ตีกลับ) | `src/pages/storeUsage/history.jsx` |
| Setting | วัสดุ + รูป · MAX/MIN · ผู้เบิก (ผู้เบิก + Admin ราย CC) · งบ CC | `src/pages/storeUsage/setting.jsx` |

- 06/12 รอบ 2 (user ส่งรูป "กรอบสีเทาตัดออก · Costcenter ค่า Max Min ต้อง Set ตามค่ารายการ · ผู้เบิก เลือก Costcenter สิทธิ์ผู้เบิก"):
  วัสดุ + รูป ตัดการ์ดตัวเลขออก (เหลือบรรทัดนับ) · **MAX/MIN = ตาราง "รายการ × CC" ทั้งโรงงาน เรียงตามรายการ ไม่ต้องเลือก CC ก่อน** (เลือก CC = กรอง · แสดง 300 แถวแรก ค้นด้วย 🔍) สิทธิ์ตัดสินรายแถวตาม CC ของแถว (`canRow` ใน `StoreUsage.jsx` = ตรรกะ `su_can_minmax`) ·
  **ผู้เบิก = ฟอร์ม เลือก Cost Center · ชื่อ · สิทธิ์ (ผู้เบิก / Admin งาน)** + ตารางรายชื่อทุก CC · เพิ่มผู้เบิกคนแรกของ CC = ถามยืนยัน (เริ่มจำกัดทันที)
- 06/12 รอบ 3:
  · **MAX/MIN เรียงตาม Cost Center แล้วชื่อรายการ** (user ส่งรูปชีต `ms_usage` "ตารางต้องจัดแบบนี้ จัดแบบ costcenter ไม่ได้งง" — **ห้ามกลับไปเรียงตามรายการ**) · คอลัมน์ตามชีต Section · Cost Center · Material · รายละเอียด · หน่วย · ราคา · MIN · คงเหลือ · MAX · สถานะ (คำในชีต Short/Normal… + ไทย) · เส้นคั่นหนาเมื่อขึ้น CC ใหม่
  · **วัสดุ + รูป เลือกหลายรายการได้** (user "มีแบบเลือกหลายรายการ แล้วอัปรูปได้ไหม เช่น ถุงมือ"): ติ๊กแถว / "เลือกทั้งหมดที่ค้นเจอ" → อัปรูปเดียว (ครอป 1:1) ให้ทุกแถวที่เลือก = ไฟล์เดียว หลายแถวชี้ path เดียวกัน ⇒ ลบไฟล์เก่าเฉพาะที่ไม่มีแถวอื่นชี้แล้ว และหลังอัปเดตแถวครบเท่านั้น · รูปผูกกับรายการวัสดุ (MAT) ทุก CC เห็นรูปเดียวกัน
- **08/12 Dashboard แก้ตาม user** — ตัดแถบเลือก Cost Center บนแท็บ Dashboard (ซ้ำกับ 🔍 หัวเพจ) · เลือกหน่วย = กดแถวตาราง CC · ปุ่ม ✕ ดูทั้งโรงงาน · 🔍 กรองตาราง CC ด้วย · 🔴 **บั๊ก `su_monthly.id does not exist`**: `fetchAllPages` เรียงด้วย `id` เป็นค่าเริ่มต้น แต่ `su_monthly` ไม่มี id (PK = cost_center+item_id+month) ⇒ ส่ง `orderBy` 3 คอลัมน์ · การ์ด Top 10 ตัวเลขล้นขอบ ⇒ คอลัมน์ `minmax(0,1fr)` + ราคา nowrap
  · **07/12 วัสดุ + รูป: คอลัมน์ที่มีประโยชน์แทน "ชนิด"** (user "จะบอกทำไม วัสดุสิ้นเปลือง ในเมื่อมันคือ Store Usage อยู่แล้ว") — ทะเบียน `su_items` ทั้งหมดเป็น `consumable` และ `location` ว่างทุกแถว ⇒ ถอดคอลัมน์ ชนิด/ที่เก็บ (ที่เก็บถ้ามีค่าโชว์ใต้ MAT) · เพิ่ม **ใช้ใน CC** (นับแถว `su_cc_items` ต่อรายการ · hover = รายชื่อ CC · ไม่มี = "ยังไม่ผูก") + **คงเหลือรวม** (ผลรวม `on_hand` ทุก CC · ไม่มีค่า = —) · บรรทัดนับบอกชัดว่า **1 แถว = 1 MAT ไม่ซ้ำ** + ใช้อยู่ในกี่ CC (ข้อมูล MAIN 07/12: 1,425 รายการ · `su_cc_items` 6,039 แถว / 77 CC · ใช้ CC เดียว 564 รายการ) · โหลดการใช้ไม่ได้ = คอลัมน์ขึ้น `?` + แถบแดง · รูปจัดกลางช่อง
  · **07/12 Edit Data › "เบิกสินค้า" แบบช้อปปิ้ง** (user: "หน่วยงาน/Costcenter เขาจะมาเบิกสินค้า … มีลิสสินค้า และหยิบใส่ตะกร้า และกดยืนยัน · คล้ายเดินช้อปปิ้ง" + "การ์ดตัวเลขไม่ควรมี เพราะเป็นหน้าเบิกจ่าย ไม่ใช่ Dashboard") — `src/pages/storeUsage/shop.jsx` แทนแท็บ "สต็อกแผนก" (key `stock` เดิม · ลิงก์เก่าใช้ได้) · ตารางคอลัมน์แบบชีต `ms_usage` (รูป · Material · รายละเอียด · BUN · ราคา · MIN · คงเหลือ · MAX · สถานะ · ปุ่ม **หยิบ +** / ตัวปรับ −/+) · ตะกร้าขวา (มือถือ = บนตาราง) จำต่อ CC ใน `sessionStorage` · **ยืนยันเบิก = ใบขอเบิกเดิม** (`su_requests` + `su_request_lines` → `su_submit_request` → หัวหน้าอนุมัติ → สโตร์จ่าย) ต้องใส่เหตุผล · ไม่มีตาราง/RPC ใหม่ · กดชื่อรายการ = รูปใหญ่ + บันทึกใช้/ตั้งยอดนับจริง (ของเดิม) · ยังไม่เลือก CC = บอกให้เลือก (ไม่โชว์ภาพรวมทุก CC — อยู่ที่ Dashboard) · `?cc=` = ลิงก์ตรงไป CC · แท็บ "ใบขอเบิก" เหลือรายการใบ + ปุ่มไปหน้าเบิกสินค้า (ฟอร์มขอเบิกเดิมถอด — ทางเดียว)
  · **07/12 Dashboard หน้าเดียว + ยุบแท็บ History** (user: "Dashboard คือแสดงข้อมูลสรุปผลหัวข้อหลัก กดเลือกหน่วยงานย่อยได้ · สถานะเบิก-จ่าย · toplist สินค้า มาก น้อย แพง ถูก · Max Min sort Over … จำนวนครั้งที่เกิด ต่อเดือน ต่อปี · History ต้องไปอยู่ Dashboard · อย่ากระจายหลายหน้า") — `src/pages/storeUsage/dashboard.jsx` · แท็บเหลือ Dashboard · Edit Data · Setting (`?tab=history` เด้งเข้า Dashboard) · Dashboard ไม่มี Detail Bar · ช่อง CC บน (ว่าง = ทั้งโรงงาน) + ช่วง ปี/เดือน(ทั้งปี) · ลำดับ: ① การ์ดสรุป (รายการ · หมด · ต่ำกว่า MIN · เกิน MAX · มูลค่าคงเหลือ · ใช้ไปในช่วง) ② สถานะเบิก-จ่าย (ใบขอเบิก/ใบจองนับตามสถานะ + 6 ใบล่าสุด) ③ Top 10 ใช้มาก/ใช้น้อย (มูลค่าใช้จาก `su_monthly.used`) · แพง/ถูก (`unit_price`) ④ **MAX/MIN ย้อนหลัง** = นับเดือนที่ คงเหลือปลายเดือน (`su_monthly.closing`) ผ่าน `stockStatus()` เป็น เกิน MAX/หมด/ต่ำกว่า MIN ต่อ CC×รายการ · เรียงตามได้ · แถบสี 12 เดือน + กราฟจำนวนรายการต่อเดือน · 🔴 **เทียบ MAX/MIN ปัจจุบัน (ระบบยังไม่เก็บ MAX/MIN ย้อนหลัง) — เขียนบอกบนจอ** ⑤ ตารางหน่วยงาน กดแถว = เลือก CC ทั้งหน้า (ไม่เด้งไป Edit) ⑥ ประวัติ (`TxnHistory`/`DocHistory` เดิม · ทีละเดือน ตามเดือนที่เลือก/เดือนนี้) · อ่านอย่างเดียว · ไม่มี migration · แก้ด้วย: CC เริ่มต้นไม่เด้งกลับหลังกด "ดูทุก CC"

- ลิงก์เดิม `?tab=stock|booking|request|store` เด้งเข้า Edit Data ส่วนเดิม (replace) · **แก้ MAX/MIN ย้ายจากแท็บสต็อกไป Setting › MAX/MIN แล้ว**

## ผู้เบิก + Admin ราย CC · รูปวัสดุ (06/12 · migration `20261206k_su_members_setting_main.sql` · ✅ ลง MAIN แล้ว 06/12 ผ่าน claude.ai/code · เช็ค policy 4 · fn 3 · su_submit_* มีด่านแล้ว · bucket 1)
- ตาราง `su_members (cost_center, user_id → profiles, role requester|admin)` · RLS ครบ 4 cmd + GRANT + audit
- **ผู้เบิก** (user เลือก "ตั้งรายชื่อต่อ CC"): CC ที่มีผู้เบิก ≥1 คน ⇒ ต้องมีชื่อ (ผู้เบิก หรือ Admin ของ CC) จึงเปิดใบจอง/ใบขอเบิกได้ แม้ role มี su:book — ด่าน `su_can_request()` ที่ policy insert ของ `su_bookings`/`su_requests` + แทรกใน `su_submit_booking`/`su_submit_request` (แพตช์ต่อจากด่าน `su_can_write_cc` · ของเดิมสำรองที่ `archive.bk_fn_20261206k_su`)
  🔴 **CC ที่ยังไม่ตั้งรายชื่อ = พฤติกรรมเดิม** (จอเขียนบอกที่ Setting › ผู้เบิก) — กันทั้งโรงงานเบิกไม่ได้ทันทีที่ลง migration
- **Admin งาน** (user: "ทีมจะแต่งตั้ง Admin งานนั่นๆ"): แก้ MAX/MIN + ตั้งผู้เบิกของ CC ตัวเอง · ด่าน `su_can_minmax()` ที่ policy insert/update ของ `su_cc_items` = สโตร์ (su:store) · Admin ของ CC · CC ที่ยังไม่แต่งตั้ง Admin = su:book + ขอบเขต CC (เดิม) · แต่งตั้ง Admin = คีย์ใหม่ **`su:setting`** (seed admin + planner_store)
- ฝั่งจอ: `src/pages/storeUsage/useSuMembers.js` (`memberRights`/`canEditMinMax` ตรรกะเดียวกับ DB) · อ่านรายชื่อไม่ได้ = เขียนบอก แล้วให้ DB ตัดสิน
- **รูปวัสดุ** = `su_items.image_path` · bucket `su-public` (อ่านสาธารณะ · เขียน su:store · ≤2 MB webp/jpeg/png) · อัปผ่าน `ImageCropModal` 1:1 640px webp (ขึ้นทะเบียน `UPLOAD_SITES`) · เปลี่ยนรูป = ลบไฟล์เก่าหลังอัปเดตแถวสำเร็จ

## สถานะ
- 04/12: โค้ด + migration อยู่ branch `claude/store-usage` · migration apply ที่ MAIN แล้ว 04/12 (user รันใน SQL Editor · เช็ค 9 ตาราง · RLS ครบ · `wf_check_when` คงอยู่) · หน้า `StoreUsageMockup.jsx` = ภาพตัวอย่างจากใบจริง
- 06/12: ข้อมูลใน MAIN = จากไฟล์ Nov'26 (ทะเบียน 1,424 · CC-รายการ 5,839) · ตัวแกะรับไฟล์ `ms_usage` แล้ว · 06/12 ลงเฉพาะแถวที่ยังไม่มีแล้ว (migration `20261206j_su_master_new_rows_main.sql` · user สั่ง "เพิ่มแถวที่ยังไม่มี" · 200 คู่ + วัสดุ 1 ตัว · เช็ค 6039/1425) · **MIN/MAX ที่ต่างจากไฟล์ 799 คู่ยังเป็นค่าเดิม (ไม่ทับ)** — จะทับให้นำเข้าไฟล์ผ่านจอ (แท็บ สโตร์)

## หน้าตา (04/12 · user "ux/ui ไม่เหมือนหน้าอื่น" → แก้ตาม UI-CONVENTIONS §6.35 / UI-STANDARD)
- การ์ดตัวเลขทุกแท็บ = `<KpiTile>` · แถบแจ้ง = `<NoticeBar>` · ปุ่ม = `.pg-btn` ไม่มี emoji · แท็บไม่มี emoji
- ชิปสถานะ = พื้น `toneDim` + ตัวสี (แบบ `/line-stock`) · **ป้ายไทย** หมด / ต่ำกว่า MIN / ถึง MIN รอ PR / เกิน MAX / ปกติ
  (คำในไฟล์สโตร์ Short/Risk/Wait PR/Over/Normal อยู่ใน tooltip + บรรทัดคำอธิบาย — สูตร `stockStatus` เดิม)
- **ไม่เลือก CC = ภาพรวมทุก CC** (`StockOverview` / `DocOverview`) กดแถว = ลงไปที่ CC นั้น · ห้ามกลับไปเป็นจอว่าง "เลือก CC ก่อน"
- แถบกรองเดียว: CC · เดือน (แท็บใบจอง/สโตร์) · สถานะ + ค้นหา (แท็บสต็อก) — state อยู่ที่หน้าแม่
- รายการ = **ชื่อก่อน · `MAT xxx` ตามหลัง** (`ItemLabel`) · เรียงตามชื่อ
