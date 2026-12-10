# 🛡️ Safety device — ธงรายหัวข้อตรวจ AM/PM (2026-12-08 · คำสั่ง user)

## ที่มา
`/factory-map` จะจัดแท็บหลักใหม่ แท็บ **Safety = BBS + "Safety device check ใน AM/PM check sheet"**
แต่เดิมระบบแยกไม่ได้ว่าหัวข้อไหนในใบตรวจ AM/PM เป็นอุปกรณ์ความปลอดภัย ⇒ งานนี้ทำให้ **"ติ๊กได้" เท่านั้น**
(การต่อเข้าผังโรงงานเป็นงานอีก session — ยังไม่ต่อ)

## ที่เก็บ
- **DR** (`eyhclzkifitbhbljgoav` · ชื่อในจอ "Product DB") · `jig_checkpoints.is_safety_device boolean not null default false`
  · migration `supabase/migrations/20261208e_jig_checkpoints_safety_device_dr.sql`
- ต่อ **หัวข้อตรวจ** (ไม่ใช่ต่ออุปกรณ์) — เพราะใบเดียวมีทั้งข้อความปลอดภัยและข้อทั่วไป
- ใช้ได้ทั้งใบ AM (ทีม AM) และใบ PM ของช่าง · ทุกชนิดหัวข้อ (ค่าวัด/OK-NG/หมายเหตุ)
- RLS/GRANT ไม่แตะ (ตารางเดิม · anon-open ฝั่ง DR ตามกฎเหล็ก) · audit trigger เดิมครอบอยู่แล้ว

## กฎ
- 🔴 **อ่านผ่าน `isSafetyDevice(cp)` (`src/utils/safetyDevice.js`) เท่านั้น** — ค่าว่าง/ไม่รู้จัก = ไม่ใช่ (เท่าพฤติกรรมเดิม)
- 🔴 **ธงนี้เป็นป้ายอย่างเดียว — ไม่เปลี่ยนวิธีตรวจ · การบันทึก · การตัดสิน OK/NG · รอบตรวจ** ห้ามเอาไปบังคับอะไรเพิ่มโดยไม่ถาม user
- ติ๊กที่ PM Setup → การ์ดจุดตรวจ (`src/pages/pmSetup/CheckpointCard.jsx`) · บันทึกใน `cpRow()` ของ `EquipmentModal.jsx`
  · ปุ่ม "⧉ อีกแกน" ยกธงไปด้วย (จุดเดียวกัน = อุปกรณ์ตัวเดิม)
- ป้าย `🛡 Safety device` = `<SafetyDeviceChip cp>` (`src/pages/pmCheckData/shared.jsx`) ขึ้นที่ใบตรวจ (`CheckRows.jsx` ทั้ง 3 แบบ
  → ใช้ทั้ง `/pm` ข้อมูลการตรวจ · Daily Checker (ฝังหน้าเดิม) · ใบสถานี AM) และประวัติ (`HistoryModal.jsx`)
- คัดลอกจุดตรวจข้ามเครื่อง (`checkpointCopyRow` ใน `utils/pmCheckpointCopy.js`) ยกธงไปเอง (copy `...rest`)

## สถานะรายไลน์ (ของกลางให้แท็บ Safety ของ `/factory-map` · 2026-12-08)
- ตัวตัดสิน (pure) **`src/utils/safetyDeviceLine.js`** — `safetyDeviceByLine()` · `safetyLineState(summary, line)` · `SAFETY_LINE_META`
- ตัวโหลด (DR) **`src/lib/safetyDeviceLoad.js`** — `loadSafetyDeviceByLine()` คืน `{ summary, error, truncated }`
- กติกาสี (user เลือก 08/12 "ผลตรวจล่าสุดต่อข้อ"):
  🔴 ข้อใดผลล่าสุด NG · 🟡 ยังไม่เคยตรวจ / ตรวจแต่ไม่ได้ตอบ / แผนของใบเลยรอบ (`planDueBucket` = overdue) ·
  🟢 ทุกข้อล่าสุด OK · ⚪ ไลน์ไม่มีข้อที่ติ๊ก (**ห้ามตีเป็นปกติ**)
- 🔴 "ผลล่าสุด" ข้ามใบที่ถูกตีกลับ · `final_status` (ผลตรวจซ้ำ) ชนะผลแรก · ข้อที่ไม่รู้ไลน์ → `orphan` (จอต้องเขียนบอก ห้ามทิ้งเงียบ)
- 🔴 โหลดไม่ได้ = `error` ไม่ใช่ผลว่าง ⇒ ผู้เรียกคงค่าเดิม + เขียนบนจอ (ผลว่าง = ทุกไลน์เทา = คำตอบผิด)
- ไลน์ของใบตรวจตัดสินแบบเดียวกับ `loadPM` ใน `FactoryMap.jsx` (`jigs.line_name` ก่อน → ไลน์ของเครื่องที่ผูก)
- ⚠️ ข้อ AM แผนแบบ run_day ไม่มี "วันครบกำหนด" ⇒ ไม่เคยขึ้นเหลืองเพราะเลยรอบ — ดูจากผลล่าสุดอย่างเดียว
  (ยังไม่ผูกกับ `am_check_freq` รายข้อ — ถ้าจะให้ "ไม่ได้ตรวจตามรอบ AM" ขึ้นเหลือง ต้องถาม user ก่อน)
- **ต่อเข้า `/factory-map` แท็บ Safety → Safety device แล้ว (10/12)** — metric `safetydev` ใน `FactoryMap.jsx` · ผังใช้หมวดสีของผัง (`bad` แดงนิ่งแบบเดียวกับ PM เลยกำหนด · `ok` เหลือง · `good` · `nosd` เทา) · ชิปบนหัวผังเมื่อโหลดไม่ได้/มีข้อไม่รู้ไลน์

## ข้อมูลที่ลงแล้ว (พาร์ทต้นแบบ Line 60/61)
- **2026-12-10 · user ยืนยัน** — เพิ่มหัวข้อ AM ใหม่ 2 ข้อ × โรบอต 19 ตัวที่มีใบ AM (Line 60: RB-114/116/119/122/126/127/132 · Line 61: RB-79/113/115/117/118/121/123/124/125/131/141/142) = **38 ข้อ** ติ๊ก `is_safety_device`
  · `ปุ่ม E-Stop ที่รีโมท (Teach Pendant)` · `ปุ่ม E-Stop ที่ตู้คอนโทรล` — **ตรวจด้วยตา ไม่กด** (user: "จะไม่ลองกด แค่ visual") · OK/NG · พนักงาน · ทุกกะ · Control/visual
  · แทรกต่อจาก "เช็คปุ่มกด และหน้าจอ" ในกลุ่มเดิม (ใบตรวจเรียงด้วย `sort_order` ล้วน ⇒ เลื่อนข้อถัดไป +2 · 95 แถว แตะแค่ลำดับ) · ไม่รวม SW-10 (ไม่ใช่โรบอต)
  · ทำไมไม่รวมกับ "เช็คปุ่มกด และหน้าจอ": ธงติดทั้งข้อ (จอร้าว = แดง Safety) + ผลตรวจเก่าจะนับเป็นเขียวทั้งที่ไม่ได้ตรวจ E-Stop
  · ↩️ ย้อน (ก่อนมีผลตรวจเท่านั้น · DR "Product DB"): `delete from jig_checkpoints where is_safety_device and name like 'ปุ่ม E-Stop ที่%';` — ลำดับที่เลื่อนไว้ไม่ต้องคืน (มีช่องว่างได้) · มีผลตรวจแล้ว = ลบผ่าน PM Setup (ถามยืนยันเพราะประวัติหาย)

## ยังไม่ทำ (รอ user สั่ง)
- ใบพิมพ์ PDF/Excel (FM-JIG-003) ยังไม่มีป้าย
