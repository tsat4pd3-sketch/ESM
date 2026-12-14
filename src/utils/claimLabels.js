/* 📮 ป้ายของทะเบียนเคลมลูกค้า (`qa_customer_claims` · Main) — ที่เดียว
   ใช้โดย `components/QaClaims.jsx` (ตาราง/ฟอร์ม · สีอยู่ที่นั่น) และ AskBot สอบกลับ (`lib/askBotQuery.js`)
   แยกออกมา 14/12 — เดิมอยู่ในไฟล์ component (import ฝั่ง lib/เทส node ไม่ได้) · ค่าเดิมเป๊ะ */
export const CLAIM_STATUS_LABEL = {
  open: 'รับเรื่องแล้ว',
  investigating: 'กำลังสอบสวน',
  replied: 'ตอบลูกค้าแล้ว',
  closed: 'ปิดเคลม',
  cancelled: 'ยกเลิก (เปิดผิด)',
};
export const CLAIM_CATEGORY_LABEL = { quality: 'คุณภาพ', delivery: 'การส่งมอบ', packaging: 'บรรจุภัณฑ์', warranty: 'รับประกัน', other: 'อื่นๆ' };
export const CLAIM_SEVERITY_LABEL = { minor: 'เล็กน้อย', major: 'สำคัญ', critical: 'วิกฤต' };
