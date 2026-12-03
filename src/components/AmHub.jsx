/* ══ 🔧 AM ใน /daily-checker — แท็บเดียว แท็บย่อย `?sub=` (03/12 · Daily Checker มาตรฐาน รอบ 4) ══
   ทะเบียนแท็บย่อย/สิทธิ์ = `utils/amHubTabs.js` · เนื้อหาแต่ละแท็บ = หน้าเดิมทั้งดุ้น (ไม่ก๊อปตรรกะ)
   · ลงผล/งานช่าง = <PMCheckData mode> · สถานะ/รายเดือน/ทะเบียน/สถานี = <DailyPM view> (ไม่วาดแถบแท็บซ้ำ)
   · แยก component ต่อแท็บ ⇒ เปิดแท็บลงผลไม่โหลดบอร์ดทั้งโรงงาน (egress) */
import { useContext, Suspense, lazy } from 'react';
import { UserContext } from '../App';
import { canAccessPage } from '../utils/permissions';
import useTabParam from '../utils/useTabParam';
import PageHeader from './PageHeader';
import { AM_SUBS } from '../utils/amHubTabs';
import { tr } from '../utils/i18n';

const DailyPM     = lazy(() => import('../pages/DailyPM'));
const PMCheckData = lazy(() => import('../pages/PMCheckData'));

export default function AmHub() {
  const { role } = useContext(UserContext);
  const subs = AM_SUBS.filter(s => canAccessPage(s.page, role));
  const [sub, setSub] = useTabParam(subs.map(s => s.key), subs[0]?.key, 'sub');
  const cur = subs.find(s => s.key === sub);
  return (
    <>
      <PageHeader title="Autonomous Maintenance (AM)" icon="🔧"
        tabs={subs.map(s => ({ key: s.key, label: tr(s.label) }))} tab={sub} onTab={setSub} />
      <Suspense fallback={<div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด...')}</div>}>
        {!cur ? <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('ยังไม่มีสิทธิ์เข้าระบบ AM')}</div>
          : cur.mode ? <PMCheckData key={cur.mode} mode={cur.mode} />
          : <DailyPM view={cur.view} />}
      </Suspense>
    </>
  );
}
