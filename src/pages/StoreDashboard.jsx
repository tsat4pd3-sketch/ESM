import { useContext, useMemo, useState, Suspense, lazy } from 'react';
import { toast } from '../components/Toast';
import { UserContext } from '../App';
import { canAccessPage } from '../utils/permissions';
import useTabParam from '../utils/useTabParam';
import PageHeader from '../components/PageHeader';
import Page, { Hub } from '../components/Page';
import { tr } from '../utils/i18n';

/* ══ 📊 Dashboard แผนก Store — ภาพรวมทุกสโตร์ (2026-12-09 · คำสั่ง user) ══════════════
   ผัง Std ของ user: ส่วนงาน Inbound › แผนก Store › Dashboard แผนก · Stock Management (หน่วย RAW/SEMI/PURCHASE/EDP) · Store Usage · ขนส่ง
   user เคาะข้อเสนอ "รวม บอร์ดคัมบัง + เฝ้าระวังสต๊อก เป็น Dashboard แผนก · ขนส่งคงเป็นงานกลาง"

   ⚠️ pattern เดียวกับ EquipmentHub — **ฝังหน้าเดิมทั้งดุ้น ไม่แก้ของเดิม** · route เดิม `/heijunka` `/store-monitor` ยังเปิดได้
      (จอ TV ที่ตั้ง URL เดิมไว้ไม่ตาย · ลิงก์ในแอปที่ชี้หน้าเดิมยังใช้ได้)
   ⚠️ แท็บซ้อนแท็บต้องคนละ param — หน้าแม่ `?tab=` · บอร์ดคัมบังใช้ `?view=`/`?store=` (ไม่ชน)
   ⚠️ สิทธิ์: piggyback หน้าเดิม (`canAccessPage('/store-dashboard')` ใน permissions.js) — ไม่ต้อง seed คีย์ใหม่
      แท็บโผล่ตามสิทธิ์หน้าเดิมของแท็บนั้น ⇒ ไม่มีใครเห็นมากกว่าเดิม
   ═════════════════════════════════════════════════════════════════════════════════════ */

const HeijunkaKanban = lazy(() => import('./HeijunkaKanban'));
const StoreMonitor   = lazy(() => import('./StoreMonitor'));

const TABS = [
  { key: 'board',    label: 'บอร์ดคัมบัง (ทุกสโตร์)', page: '/heijunka' },
  { key: 'abnormal', label: 'เฝ้าระวังสต๊อก (Abnormal)', page: '/store-monitor' },
];

const loadingBox = <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>;

export default function StoreDashboard() {
  const { role } = useContext(UserContext);
  const tabs = useMemo(() => TABS.filter(t => canAccessPage(t.page, role)), [role]);
  const [tab, setTab] = useTabParam(tabs.map(t => t.key), tabs[0]?.key || 'board');
  /* 🧰 09/12 Tool Bar แผน-สโตร์ (user "Function นี้ไปอยู่ที่ แผน-สโตร์ ด้วย" · เคาะ "ปุ่มที่ใช้ได้จริงเท่านั้น") — รีเฟรช = โหลดเนื้อหาใหม่ทั้งก้อน (remount) */
  const [tick, setTick] = useState(0);
  const tools = [{ key: 'refresh', label: 'รีเฟรช', onClick: () => { setTick(t => t + 1); toast.success(tr('รีเฟรชข้อมูลแล้ว')); } }];

  return (
    <Page top="flush">
      <PageHeader title={tr('Store Dashboard')} icon="📊"
        sub={tr('ภาพรวมทุกสโตร์ · สัญญาณคัมบัง · ความผิดปกติของสต๊อก')}
        tabs={tabs} tab={tab} onTab={setTab} tools={tools} />
      <Hub>
        <Suspense key={tick} fallback={loadingBox}>
          {tab === 'board'    && <HeijunkaKanban />}
          {tab === 'abnormal' && <StoreMonitor />}
        </Suspense>
      </Hub>
    </Page>
  );
}
