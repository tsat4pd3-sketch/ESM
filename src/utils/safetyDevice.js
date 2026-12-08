/* 🛡️ Safety device — ธงรายหัวข้อตรวจ AM/PM (2026-12-08 · คำสั่ง user)
   คอลัมน์ `jig_checkpoints.is_safety_device` (DR · default false · migration 20261208e)
   ติ๊กที่ PM Setup (การ์ดจุดตรวจ) · ใบตรวจ/ประวัติขึ้นป้ายเล็กๆ — **ไม่เปลี่ยนวิธีตรวจ/บันทึก/ตัดสินผลใดๆ**
   ผู้ใช้ต่อ: แท็บ Safety ของ /factory-map (ยังไม่ต่อ) — ถามจากไฟล์นี้ ห้ามเช็คคอลัมน์ตรงๆ ในหน้า
   📄 docs/modules/safety-device-check.md */

/** หัวข้อตรวจนี้เป็น safety device ไหม — ค่าว่าง/ไม่รู้จัก = ไม่ใช่ (เท่าพฤติกรรมเดิม) */
export const isSafetyDevice = (cp) => cp?.is_safety_device === true

export const SAFETY_DEVICE_LABEL = 'Safety device'
export const SAFETY_DEVICE_HINT = 'หัวข้อนี้ตรวจอุปกรณ์ความปลอดภัย เช่น ม่านแสง · ปุ่มหยุดฉุกเฉิน · ประตู interlock'
