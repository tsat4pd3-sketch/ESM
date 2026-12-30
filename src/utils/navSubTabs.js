/* 27/11: ทะเบียนนี้ = เฉพาะหน้าที่ param ไม่ใช่ `tab` หรืออยากให้ข้อย่อยโผล่ก่อนเคยเปิดหน้า — หน้าอื่นได้ข้อย่อยอัตโนมัติจาก `navTabsLive.js` (PageHeader ประกาศ)
/* ══ 🗂️ ข้อย่อยของเมนูใน Sub bar = แท็บของหน้านั้น (2026-11-24 · คำสั่ง user "ย้าย Detail bar ไป Sub bar เป็นข้อย่อย") ══
   **ที่เดียว** ของรายชื่อแท็บของหน้าที่ย้ายแท็บไปไว้ในแผงเมนู — หน้าเอาลิสต์จากที่นี่ไปใช้ด้วย (ห้ามพิมพ์ซ้ำในหน้า = ดริฟต์)
   · `param` = query param ของแท็บ (`useTabParam(..., param)`) · `perm` (ไม่ใส่ = ใช้สิทธิ์หน้า) กรองด้วย `hasPermission`
   · `PageHeader` โหมดกะทัดรัด (หมวดใน `STICKY_TAB_GROUPS`) **ไม่วาดแถบแท็บ** ของหน้าที่อยู่ในทะเบียนนี้ — เปลี่ยนแท็บที่แผงเมนู
     หน้าที่ไม่อยู่ในทะเบียน = ยังมีแถบแท็บในหน้าเหมือนเดิม (ไม่มีทางที่แท็บจะหายไปเฉยๆ)
   · ไฟล์นี้ต้องเป็นข้อมูลล้วน (App.jsx import ตอนโหลดแอป — ห้าม import หน้า/ของหนัก)                                   */

/* 📦 /line-stock — 16/11: Stock ขึ้นแท็บแรก · `perm` = สิทธิ์หน้าเดิมของแท็บนั้น (หน้ารวม piggyback 2 คีย์ใน canAccessPage) */
/* 🏬 08/12 (คำสั่ง user "เริ่มจาก Costcenter ส่วนงาน แผนก หน่วยงาน จากใหญ่ไปเล็ก") — แท็บ = **หน่วยของแผนก Store**
   แต่ละหน่วยแตก In / Location / Out (`?fn=` · ทะเบียน `utils/storeUnits.js`) · ของที่ไม่เข้าหน่วยไหน = "อื่นๆ"
   · ลิงก์เก่า `?tab=out|in|stock|count|sap…` พาไปที่ใหม่ (`legacyLineStockTarget`) */
/* 09/12 (คำสั่ง user) `/line-stock` = **Store ส่วนกลาง** — หน่วย Raw/Semi/Purchase/EDP แยกเป็นเมนูของตัวเอง (`STORE_UNITS.path`)
   ลิงก์เก่า `?tab=raw|semi|pur|edp` พาไปหน้าสโตร์นั้นให้เอง (LineStock.jsx) */
/* 27/12 (user "Store หน้าต่างมันซับซ้อน" → "เข้าตาเลย") รวมทุกสโตร์กลับเป็นเมนูเดียว แท็บ = งาน 6 อย่าง · สโตร์ = ตัวเลือก `?un=`
   · หน้าย่อย `?fn=` อยู่ `STORE_SUBS` · `perm` เป็นชุด = มีข้อใดข้อหนึ่งก็เห็น */
export const LINE_STOCK_TABS = [
  { key: 'home',     label: 'ภาพรวม',   perm: ['page:/line-stock', 'page:/heijunka'] },
  { key: 'in',       label: 'รับเข้า',    perm: 'page:/line-stock' },
  { key: 'out',      label: 'จ่ายออก',   perm: 'page:/line-stock' },
  { key: 'stock',    label: 'สต๊อก',     perm: ['page:/line-stock', 'page:/monitoring', 'page:/store-monitor'] },
  { key: 'check',    label: 'ตรวจสอบ',  perm: 'page:/line-stock' },
  { key: 'settings', label: 'ตั้งค่า',    perm: 'page:/line-stock' },
];

/* 🎴 /heijunka — มุมมองของบอร์ดคัมบัง (`?view=`) — ย้ายมาจาก HeijunkaKanban.jsx ทั้งก้อน (24/11)
   ⚠️ แต่ละตู้มีขั้นไม่เหมือนกัน (FG เตรียม→ส่ง→รับ · Child ปล่อยเข้าไลน์→รับเข้าสโตร์ ·
      จัดซื้อ สั่งซื้อ→รับเข้า) ⇒ ห้ามเขียนลำดับขั้นเดียวครอบทุกตู้ คนจะหาปุ่มที่ไม่มีอยู่จริง */
export const HEIJUNKA_VIEW_META = {
  unified:  { label: 'ตู้ Kanban รวม',   act: true,  purpose: 'คิวงานของสโตร์ทุกตู้ — สโตร์เป็นคนกดบันทึกสถานะ (แต่ละตู้มีขั้นของตัวเอง ดูคำบนปุ่ม)',
              monitor: 'สัญญาณ Kanban ทุกตู้ — ดูสถานะอย่างเดียว' },
  chart:    { label: 'Store Time Chart', act: true,  purpose: 'ไลน์ไหนจะขาดของกี่โมง — เลือกพาร์ทแล้วกดสร้างใบส่งได้จากที่นี่',
              monitor: 'ไลน์ไหนจะขาดของกี่โมง — ดูอย่างเดียว' },
  board:    { label: 'Store Board',      act: false, purpose: 'สรุปรายไลน์ว่ามีใบค้างกี่ใบ — เป็นทางลัดเข้าไปทำงานต่อ ไม่มีปุ่มทำงานเอง' },
  timeline: { label: 'Heijunka Board',   act: false, purpose: 'กริดรอบส่ง 24 ชม. — ดูว่ารอบไหนส่งอะไรบ้าง (มีเฉพาะไลน์ที่ใช้รอบ)' },
  pull:     { label: 'Pull / ใบสั่งผลิต', act: true,  purpose: 'ระบบดึง: demand สะสมครบล็อตแล้วออกใบสั่งผลิต + ใบเบิกวัตถุดิบ',
              monitor: 'ระบบดึง: demand สะสมครบล็อตแล้วออกใบสั่งผลิต + ใบเบิกวัตถุดิบ — ดูอย่างเดียว' },
  demand:   { label: 'ความต้องการวันนี้', act: false, purpose: 'ต้องใช้พาร์ทอะไร กี่ชิ้น กี่ใบคัมบัง — สลับดูแบบการ์ดหรือตารางได้' },
  /* 🎴 ใบคัมบังบนจอ แทนใบที่ต้องวนกลับสโตร์ (25/11 · user "ไม่ต้องส่งใบจริง" + "ลดการเดิน")
     🔴 แทนเฉพาะใบสัญญาณ — แท็ก one-way จาก SAP ที่ติดกล่องยังใช้เหมือนเดิม */
  cards:    { label: 'ตู้ e-Kanban',     act: true,  purpose: 'ใบคัมบังบนจอ — ไลน์กด "ใช้หมดแล้ว" แทนการเดินไปวางการ์ดที่ตู้ · สโตร์เห็นคิวหยิบเรียงตามโซน ไม่ต้องเดินเก็บการ์ด',
              monitor: 'ใบคัมบังบนจอ — ดูว่าใบไหนอยู่ที่ไลน์ ใบไหนรอสโตร์ (ดูอย่างเดียว)' },
};

export const TRANSPORT_TABS = [
  { key: 'assign',   label: 'มอบหมายวันนี้' },
  { key: 'route',    label: 'เส้นทางรอบส่ง' },
  { key: 'carriers', label: 'คนขับ/ยานพาหนะ' },
];

/* 📈 /planner-sales = "Sale & Marketing" (03/12 · คำสั่ง user) — เหลือแท็บอัพโหลดของ Sales อย่างเดียว
   แท็บ Forecast Planner · คำนวณ Kanban · Monitoring ย้ายไปหน้า Planning (`/production-plan` ↓) ·
   ลิงก์เก่า `/planner-sales?tab=planner|kanban|monitoring` พาไปหน้าใหม่ให้เอง (`PLANNER_MOVED_TABS`) */
export const PLANNER_SALES_TABS = [
  /* 🏷️ 09/12 คำสั่ง user — หน่วยของ Sale & Marketing = กลุ่มลูกค้า (`?grp=` · `SalesGroupDashboard`) */
  { key: 'dashboard',  label: 'Dashboard รายกลุ่มลูกค้า' },
  { key: 'upload',     label: 'อัพโหลด (Sales)' },
];
/** แท็บเดิมของ /planner-sales → แท็บใหม่ใน /production-plan · ค่า = key ของ `PlannerSalesBody` */
export const PLANNER_MOVED_TABS = { planner: 'forecast', kanban: 'kanban', monitoring: 'monitoring' };
export const PLANNING_PLANNER_TABS = { forecast: 'planner', kanban: 'kanban', monitoring: 'monitoring' };

/* 🗓️ /production-plan = "Planning" (03/12 · คำสั่ง user "วางแผนการผลิต เปลี่ยนชื่อเป็น Planning · Forecast/Kanban/Monitoring ย้ายไป Planning")
   · `perm` รายแท็บ = สิทธิ์หน้าเดิมของแท็บนั้น (หน้า piggyback 2 คีย์ใน canAccessPage) — คนที่เคยเข้า Planner & Sales ได้ ยังเข้าแท็บเดิมได้ ไม่ต้อง seed ใหม่
   · แท็บแรกที่มีสิทธิ์ = ค่าตั้งต้น (ฝั่งผลิตยังเปิดมาเจอ "กำลังการผลิต" เหมือนเดิม) */
export const PRODUCTION_PLAN_TABS = [
  { key: 'plan',       label: 'กำลังการผลิต',          perm: 'page:/production-plan' },
  /* 📋 แท็บเดียวของแผนผลิตที่ **เขียน DB** — แท็บกำลังการผลิตวิเคราะห์อย่างเดียว
     (งาน lot size ที่ไม่ได้เดินตามคัมบัง ต้องมีคนวางคิวให้ ไม่ใช่ first come first serve) */
  { key: 'lots',       label: 'แผนสั่งงาน (ล็อต)',      perm: 'page:/production-plan' },
  { key: 'forecast',   label: 'Forecast Planner',       perm: 'page:/planner-sales' },
  { key: 'kanban',     label: 'คำนวณ Kanban',           perm: 'page:/planner-sales' },
  { key: 'monitoring', label: 'Monitoring (Planning)',  perm: 'page:/planner-sales' },
  /* 📉 27/12 บอร์ดไลน์ปั๊ม/รายสัปดาห์ ย้ายมาจาก Store › Monitoring (เป็นงานวางแผน ไม่ใช่งานสโตร์) */
  { key: 'boards',     label: 'บอร์ดแผน-สต๊อก',         perm: 'page:/monitoring' },
  { key: 'settings',   label: 'ตั้งค่า',                perm: 'page:/production-plan' },
];

import { ACTIVITIES, ACTIVITY_TABS, LEAN_PATH, LEAN_TABS, SAFETY_PATH, SAFETY_TABS } from './activityPages.js';

/* 🧰 /store-usage (06/12 · คำสั่ง user "มันจะต้องคล้ายกิจกรรม") — ส่วนเดียวกับกิจกรรม + History · ส่วนย่อย ?sec= อยู่ในหน้า (pages/StoreUsage.jsx SECTIONS) */
/* 07/12 แท็บ History ยุบเข้า Dashboard (คำสั่ง user "History ก็ต้องไปอยู่ Dashboard · อย่ากระจายหลายหน้า") — ?tab=history เด้งเข้า Dashboard */
/* 🧰 Store Usage (09/12 · ผัง Std ของ user) — Dashboard · Receiving (นำเข้าไฟล์ Export จาก SAP) · Issuing (เบิก/จอง/ขอเบิก/จ่ายตามใบ)
   · Inventory (วัสดุ · MAX/MIN) · ตั้งค่า (ผู้เบิก · งบ CC) — key `edit`/`setting` คงเดิมให้ลิงก์เก่าใช้ได้ */
/* 26/12 (คำสั่ง user "ภาพรวม เบิก รับเข้า คลัง ซึ่งก็จะมีหน้าย่อยๆ"): 4 แท็บตามลูป ผู้เบิก > ผู้จ่าย > ผู้รับ > ตัดยอด
   หน้าย่อย (`?sec=`) = STORE_USAGE_SECS ใน pages/StoreUsage.jsx · ลิงก์เดิมเด้งไปที่ใหม่ (`OLD_LINK`) */
export const STORE_USAGE_TABS = [
  { key: 'dashboard', label: 'ภาพรวม' },
  { key: 'issue',     label: 'เบิก' },
  { key: 'receive',   label: 'รับเข้า' },
  { key: 'stock',     label: 'คลัง' },
];

/* path → { param, tabs } · แท็บแรก = ค่าตั้งต้นของหน้า (ตรงกับ default ของ useTabParam ในหน้า) */
export const NAV_SUB_TABS = {
  '/line-stock':      { param: 'tab',  tabs: LINE_STOCK_TABS },
  '/transport':       { param: 'tab',  tabs: TRANSPORT_TABS },
  '/planner-sales':   { param: 'tab',  tabs: PLANNER_SALES_TABS },
  '/production-plan': { param: 'tab',  tabs: PRODUCTION_PLAN_TABS },
  /* 🎯 หมวดกิจกรรม (25/11) — 9 กิจกรรม × Dashboard · Edit Data · Setting (`src/utils/activityPages.js`) */
  ...Object.fromEntries(ACTIVITIES.map(a => [a.path, { param: 'tab', tabs: ACTIVITY_TABS }])),
  [LEAN_PATH]: { param: 'tab', tabs: LEAN_TABS },   // 🧰 10/12 Lean มีเมนูย่อย VSM (ทับแถวบน · perm รายแท็บ)
  [SAFETY_PATH]: { param: 'tab', tabs: SAFETY_TABS },   // 🦺 26/12 Safety + กิจกรรมย่อย (KYT …)
  '/store-usage':    { param: 'tab',  tabs: STORE_USAGE_TABS },
};
