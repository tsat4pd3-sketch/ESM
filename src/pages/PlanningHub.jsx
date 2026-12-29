/* ══ 🗓️ Planning (`/production-plan`) — 03/12 · คำสั่ง user ══════════════════════════════════════════════
   "วางแผนการผลิต เปลี่ยนชื่อเป็น Planning · Forecast Planner, คำนวณ Kanban, Monitoring (Planning) ย้ายไป Planning"
   · หน้าเดียว 2 ชุดแท็บ: แผนผลิต (กำลังการผลิต · แผนสั่งงานล็อต · ตั้งค่า = ProductionPlan) +
     ฝั่งวางแผนจาก Forecast (Forecast Planner · คำนวณ Kanban · Monitoring = PlannerSalesBody)
   · 🔴 โหลดเฉพาะชุดที่เปิดอยู่ — ProductionPlan ดึงข้อมูลชุดใหญ่ตอนเปิดทุกครั้ง (forecast/BOM/กะ 90 วัน)
     ห้ามยัด PlannerSalesBody เข้าไปในนั้น = เปิดแท็บ Forecast ก็โหลดแผนผลิตทิ้งเปล่า (egress)
   · สิทธิ์: เข้าหน้า = page:/production-plan หรือ page:/planner-sales (canAccessPage) · แท็บกรองตาม `perm` รายแท็บ */
import { lazy, Suspense, useContext, useMemo } from 'react';
import { UserContext } from '../App';
import { hasPermission } from '../utils/permissions';
import { PRODUCTION_PLAN_TABS, PLANNING_PLANNER_TABS } from '../utils/navSubTabs';
import useTabParam from '../utils/useTabParam';
import Page, { Hub } from '../components/Page';
import PageHeader from '../components/PageHeader';
import { tr } from '../utils/i18n';

const ProductionPlan = lazy(() => import('./ProductionPlan'));
const PlannerSalesBody = lazy(() => import('./PlannerSales').then(m => ({ default: m.PlannerSalesBody })));

const Monitoring = lazy(() => import('./Monitoring'));   // 📉 บอร์ดแผนผลิต (ย้ายมาจาก Store · 27/12)

const wait = <div style={{ padding: 24, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>;

export default function PlanningHub() {
  const { role } = useContext(UserContext);
  const tabs = useMemo(() => PRODUCTION_PLAN_TABS.filter(t => hasPermission(t.perm, role)), [role]);
  const [tab, setTab] = useTabParam(tabs.map(t => t.key), tabs[0]?.key || 'plan');
  const plannerTab = PLANNING_PLANNER_TABS[tab];
  /* หัวเพจ + แท็บ = ของ hub ตัวเดียว · หน้าลูกครอบ <Hub> ⇒ ไม่วาดชื่อหน้า/แท็บซ้ำ (UI-STANDARD §2 · แบบเดียวกับ PmHub) */
  return (
    <Page top="flush">
      <PageHeader title={tr('Planning')} icon="🗓️" tabs={tabs} tab={tab} onTab={setTab} />
      <Hub>
        <Suspense fallback={wait}>
          {tab === 'boards' ? <Monitoring group="plan" /> : plannerTab ? <PlannerSalesBody tab={plannerTab} /> : <ProductionPlan tabs={tabs} />}
        </Suspense>
      </Hub>
    </Page>
  );
}
