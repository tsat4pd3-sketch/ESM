/* 🎯 แถวที่ 2 ของหน้ากิจกรรมทุกหน้า (2026-12-27 · user "ทำไมหน้า UI ไม่เป็น STD" · ui-standard §5, §14.7)
   = `StdFilterBar` ที่ใส่ชื่อหัวข้อที่เปิดอยู่ท้ายเส้นทางให้เอง (อ่านจากแถวแท็บ `useNavSubItems`)
   ซ้าย = หน้าหลัก / กิจกรรม / หน้า / หัวข้อ · ขวา = ช่วงที่ดู (ปี เดือน) + ปุ่มสถานะ + ปุ่มเฉพาะหน้า
   · หาพื้นที่/หน่วยงาน/สถานะย่อย = ช่องค้นหาบนแถบบน ไม่มี dropdown ให้ซ้ำ
   · `onClear` = คืนค่าเริ่มของตัวเลือกในแถวนี้ ส่งเฉพาะตอนที่ไม่ใช่ค่าเริ่ม (ปุ่มอยู่ที่ Tool Bar)
   · ไม่เว้นระยะล่างเอง — กล่องของหน้ากิจกรรมเว้น `gap` ให้แล้ว */
import { useLocation, useSearchParams } from 'react-router-dom';
import { useNavSubItemsStore } from '../utils/navSubItems';
import ClearFiltersBtn from './ClearFiltersBtn';
import StdFilterBar from './StdFilterBar';

const KEEP = ['sec', 'plan'];   // หัวข้อ/แผนที่เปิดอยู่ ไม่ใช่ตัวกรอง

export default function ActFilterBar({ onClear, children }) {
  const { pathname } = useLocation();
  const [sp] = useSearchParams();
  const store = useNavSubItemsStore();
  const bar = Object.entries(store).find(([k]) => k.startsWith(`${pathname}|`))?.[1];
  const items = bar?.items || [];
  const cur = items.find(i => i.key === sp.get(bar?.query)) || items[0];
  return (
    <StdFilterBar flush crumbs={cur ? [{ label: cur.label }] : []}>
      {children}
      <ClearFiltersBtn keep={KEEP} onClear={onClear} />
    </StdFilterBar>
  );
}
