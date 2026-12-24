/* 🔀 ตัวกรองเดียวของ "หน้าจัดการข้อมูล" (2026-12-24 · คำสั่ง user · UI §6.73)
   *"หน้า Edit คือจัดการข้อมูล ห้ามมีแสดง สถานะ รวม คงเหลือ ขาด … กรองแค่ เปิด ปิด"*
   เปิด = รายการที่ใช้งานอยู่ · ปิด = รายการที่ปิดใช้งาน/ยกเลิก · ไม่มี "ทั้งหมด" และไม่มีตัวเลขบนปุ่ม */
import Segmented from './Segmented';
import useLang from '../utils/useLang';

export default function OpenCloseFilter({ closed, onChange, style }) {
  const { tr } = useLang();
  return (
    <Segmented value={closed ? 'closed' : 'open'} onChange={v => onChange(v === 'closed')} label={tr('เปิด/ปิด')} style={style}
      options={[{ value: 'open', label: 'เปิด' }, { value: 'closed', label: 'ปิด' }]} />
  );
}
