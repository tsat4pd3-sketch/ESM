import { useContext } from 'react';
import ReadOnlyNote from '../components/ReadOnlyNote';
import { useLocation } from 'react-router-dom';
import { UserContext } from '../App';
import { loadDocForms } from '../utils/docForms';
import { can } from '../utils/permissions';
import { loadPositions } from '../utils/positions';
import PageHeader from '../components/PageHeader';
import useTabParam from '../utils/useTabParam';
import Page from '../components/Page';
import { tr as trI18n } from '../utils/i18n';
import { DailyTab } from './report/DailyTab';
import { PerEmployeeTab } from './report/PerEmployeeTab';
import { StationLogTab } from './report/StationLogTab';
import { RangeTab } from './report/RangeTab';
import { FourMTab } from './report/FourMTab';
import { SkillMatrixTab } from './report/SkillMatrixTab';
import { SkillAllowanceTab } from './report/SkillAllowanceTab';
import { AttendanceFormTab } from './report/AttendanceFormTab';
import { MultiSkillFormTab } from './report/MultiSkillFormTab';
import { OtTransportBookingTab } from './report/OtTransportBookingTab';
// recharts ไม่ต้อง import ที่นี่แล้ว — radar ย้ายไปอยู่ใน SkillRadarPanel (2026-08-06)

/* 📂 แต่ละแท็บอยู่ไฟล์ของตัวเองใน `src/pages/report/` · ตัวช่วยร่วม `report/shared.jsx` (refactor รอบ D 2026-12-04) */

// แท็บจองรถ: ตัดคำ "พรุ่งนี้" ออก — หน้าเลือกดูวันไหนก็ได้ (default = วันงานวันนี้)
const TABS = ['รายวัน', 'รายพนักงาน', '📍 Log จุดงาน', 'สรุปช่วงเวลา', '🚨 4M Changes', '📊 Skill Matrix', '💰 ค่าฝีมือ', '📋 ใบบันทึก', '🏅 Multi-Skill Form', '🚐 จองรถ OT'];
// ⚠️ ?tab= ของหน้านี้เป็น "เลข index ของ TABS" (สัญญาเดิม — bookmark/ลิงก์ข้างนอกอ้างเลขนี้)
//    ⇒ **สลับลำดับ TABS = ลิงก์ข้างนอกพาไปผิดแท็บเงียบๆ** · ที่อ้างอยู่ตอนนี้: `?tab=4` (4M Changes)
//    จาก /dept-dashboard (คิวอนุมัติ 4M) — ย้ายลำดับเมื่อไหร่ต้องตามแก้ที่นั่นด้วย

/* สเกลสกิล/หมวด/gauge ย้ายไป src/utils/skillLevels.js แล้ว (2026-08-06) — import ด้านบน
   ห้ามนิยามซ้ำที่นี่อีก (เดิมซ้ำกับ operator.jsx แล้ว desc/หมวดค่าฝีมือ drift กัน) */

loadDocForms(); // ทะเบียนเอกสาร — ฟอร์ม Multi-Skill / ใบประเมินรายบุคคล อ่านผ่าน docFormSync
loadPositions(); // master ตำแหน่งงาน — position เก็บเป็น key ต้องแปลงเป็นชื่อตอนแสดง/พิมพ์

// useOrgSections/useOrgDepts ย้ายไป src/utils/useOrgSections.js แล้ว (2026-09 — เมื่อหน้าที่สองต้องใช้ตัวเดียวกัน
// ตามกฎ single source of truth) — import จากด้านบนแทน ห้ามนิยามซ้ำที่นี่

// แท็บสกิล (index ใน TABS) แยกไปหน้า /skills-report (หมวด พนักงาน & ทักษะ — 2026-07-20)
// component/helper ทั้งหมดยังอยู่ไฟล์นี้ — /skills-report คือ <Report mode="skills" /> กรองแท็บเท่านั้น
const SKILL_TAB_IDXS = [5, 6, 8];

export default function Report({ mode = 'report' }) {
  const location = useLocation();
  const initialParams = new URLSearchParams(location.search);
  const tabIdxs = mode === 'skills' ? SKILL_TAB_IDXS : TABS.map((_, i) => i).filter(i => !SKILL_TAB_IDXS.includes(i));
  // ⚠️ ?tab= เป็น "เลข index" มาแต่เดิม (ลิงก์/bookmark เก่าอ้างเลขนี้) — คงสัญญาเดิมไว้ ไม่เปลี่ยนเป็นชื่อ
  //    ต่างจากเดิมตรงที่ตอนนี้ "เขียนกลับ" URL ด้วย (กดแท็บ → ลิงก์เปลี่ยน → refresh/Back อยู่แท็บเดิม)
  const [tabStr, setTabStr] = useTabParam(tabIdxs.map(String), String(tabIdxs[0]));
  const activeTab = Number(tabStr);
  const autoOpenMaster = initialParams.get('master') === '1';
  // deep-link เข้าคิวอนุมัติ 4M ใบใดใบหนึ่ง (มาจาก /dept-dashboard) — ?tab=4&status=&from=&focus=<id>
  const fourMDeepLink = {
    focusId: initialParams.get('focus') || '',
    initStatus: initialParams.get('status') || '',
    initFrom: initialParams.get('from') || '',
  };

  return (
    <Page>
      <PageHeader
        title={mode === 'skills' ? trI18n('Skill Matrix & ค่าฝีมือ') : trI18n('รายงาน')}
        icon={mode === 'skills' ? '🏅' : '📋'}
        tabs={tabIdxs.map(i => ({ key: String(i), label: TABS[i] }))}
        tab={String(activeTab)} onTab={setTabStr}
      />
      <ExportNote />
      {activeTab === 0 && <DailyTab />}
      {activeTab === 1 && <PerEmployeeTab />}
      {activeTab === 2 && <StationLogTab />}
      {activeTab === 3 && <RangeTab />}
      {activeTab === 4 && <FourMTab {...fourMDeepLink} />}
      {activeTab === 5 && <SkillMatrixTab />}
      {activeTab === 6 && <SkillAllowanceTab />}
      {activeTab === 7 && <AttendanceFormTab />}
      {activeTab === 8 && <MultiSkillFormTab />}
      {activeTab === 9 && <OtTransportBookingTab autoOpenMaster={autoOpenMaster} />}
    </Page>
  );
}

/* ⚠️ `report:export` seed ไว้ตั้งแต่ 2026-07-08 = "ทุก role ณ ตอนนั้น" (7 role)
   role ที่เพิ่มทีหลัง (mtn / engineer / planner_store / dept_admin) ไม่มีแถว = fail-closed
   → เปิดหน้ารายงานได้ แต่ปุ่ม CSV/พิมพ์หายทุกแท็บ **โดยหน้าจอไม่บอกอะไรเลย** */
function ExportNote() {
  const { role } = useContext(UserContext);
  return <ReadOnlyNote show={!can('report', 'export', role)} role={role}
    what={trI18n("ส่งออก/พิมพ์รายงาน")} permKey="report:export"
    hint={trI18n('ดูตัวเลขบนหน้าจอได้ตามปกติ — ที่ปิดคือปุ่ม CSV / Excel / พิมพ์')} />;
}
