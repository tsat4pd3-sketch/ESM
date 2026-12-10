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

## ยังไม่ทำ (รอ user สั่ง)
- ใบพิมพ์ PDF/Excel (FM-JIG-003) ยังไม่มีป้าย
