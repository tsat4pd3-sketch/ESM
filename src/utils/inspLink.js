/* 🔗 ลิงก์ลึกไปหน้าตรวจอุปกรณ์ (2026-12-11 · คำสั่ง user "กดจาก popup แผน/สรุปรายเดือนแล้วดูใบที่ผิดปกติได้เลย")
   ทีม AM → `/daily-checker?tab=amcheck` · ทีมช่าง → `/pm?tab=check` · `equip` = เลือกเครื่อง · `insp` = เปิดประวัติใบนั้นทันที
   หน้าปลายทาง (`PMCheckData.jsx`) เปิดใบผ่าน HistoryModal ตัวเดิม ⇒ สิทธิ์อนุมัติ/แก้ไขคิดที่หน้านั้นที่เดียว
   ไม่มีทีม = `undefined` (ห้ามเดาทีม — ปลายทางจะเปิดผิดใบตรวจ) */
import { isAmTeam } from './pmTeams'

export function inspLink(dept, jigId = null, inspId = null) {
  if (!dept) return undefined
  const q = new URLSearchParams({ dept: String(dept) })
  if (jigId) q.set('equip', String(jigId))
  if (jigId && inspId) q.set('insp', String(inspId))   // insp ต้องมากับ equip เสมอ (หน้าปลายทางเปิดใบในบริบทเครื่อง)
  return isAmTeam(dept) ? `/daily-checker?tab=amcheck&${q.toString()}` : `/pm?tab=check&${q.toString()}`
}
