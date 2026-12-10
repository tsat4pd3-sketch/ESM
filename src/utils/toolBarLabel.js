/* 🧰 Tool Bar — "ปุ่มนี้โชว์ข้อความ หรือไอคอนล้วน" (เจ้าของกฎที่เดียว · PageHeader.jsx เรียกใช้)
   🔴 10/12 หน้างานแจ้งเช้า "ปุ่มอัพโหลดหาย" ที่ /customer-demand (อัพไฟล์ e-SMART ไม่ได้)
      ต้นเหตุ: 09/12 ย้ายปุ่มนำเข้าขึ้น Tool Bar + หมวด inbound/outbound เข้า `STD_LAYOUT_GROUPS`
      ⇒ โหมดไอคอนตัดข้อความทิ้ง เหลือ 📥 เปล่าที่บอกไม่ได้ว่า "นำเข้าไฟล์อะไร" (รู้ได้ต่อเมื่อชี้ค้างอ่าน title)
   กฎ: ไอคอนแทนข้อความได้เฉพาะปุ่มที่ **ความหมายตายตัวจากคีย์** และเหมือนกันทุกหน้า
        ปุ่มนำเข้า/ส่งออกเจาะจงไฟล์ (e-SMART · EDI · SAP MB52 · Excel) ต้องคงข้อความบนจอคอม
   📱 มือถือยังไอคอนล้วนทุกปุ่มเหมือนเดิม — แถวแคบจริง (เหตุผลเดิมของ 25/11) */
export const FIXED_MEANING = new Set(['refresh', 'search', 'add', 'edit', 'delete']);

/** @param {string} key ปุ่ม · @param {boolean} iconOnly หมวด std หรือมือถือ · @param {boolean} keepLabels จอคอม */
export const toolShowsLabel = (key, iconOnly, keepLabels) =>
  !iconOnly || (keepLabels && !FIXED_MEANING.has(key));
