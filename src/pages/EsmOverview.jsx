import { useContext, Suspense, lazy } from 'react';
import { UserContext } from '../App';
import { canAccessPage } from '../utils/permissions';
import useTabParam from '../utils/useTabParam';
import PageHeader from '../components/PageHeader';
import Page, { Hub } from '../components/Page';
import WhatIsEsm from './esmOverview/WhatIsEsm';
import FactoryTour from './esmOverview/FactoryTour';
import { tr } from '../utils/i18n';

/* ══ 🧭 ESM Overview — หน้าหลักนำเสนอภาพรวมโปรแกรม 4 ขั้น (2026-12-11 · คำสั่ง user) ══════════════
   *"ไล่สเต็ปแต่ละหน้า 1. ESM คืออะไร ทำอะไรได้บ้าง ทำงานยังไง แผนกไหนบ้าง เป็น workflow diagram
     2. ผลลัพธ์ของระบบ = หน้าประโยชน์ 3. ภาพที่จะเป็นในอนาคต = ภาพเมื่อข้อมูลรวมทั้งกลุ่มโรงงาน
     4. layout โรงงานที่จะพาเดิน tour ฟังการนำเสนอการใช้งานของแต่ละจุด"*

   ⚠️ pattern hub เดียวกับ `EquipmentHub` — **embed หน้าเดิมทั้งดุ้น** (`LiveBenefits` · `GroupOverview`)
      route เดิม `/live-benefits` · `/group-overview` redirect เข้าแท็บที่ตรงกัน (ลิงก์ใน Run of Show ไม่ตาย)
   ⚠️ แท็บซ้อนแท็บคนละ param — หน้าแม่ `?tab=` · LiveBenefits ใช้ `?lb=` (UI §6.8 ข้อ 2.4)
   ⚠️ สิทธิ์ piggyback หน้าเดิม (`permissions.js` → `/esm-overview`) — ไม่ต้อง seed คีย์ใหม่
      แท็บ ② ③ โผล่ตามสิทธิ์หน้าเดิม · แท็บ ① ④ = เนื้อหานำเสนอ ไม่มีข้อมูลที่ต้องกันเพิ่ม (ผังโรงงาน = ข้อมูลชุดเดียวกับ /factory-map)
   📄 docs/modules/esm-overview.md */

const LiveBenefits = lazy(() => import('./LiveBenefits'));
const GroupOverview = lazy(() => import('./GroupOverview'));

const STEPS = [
  { key: 'what', label: '① ESM คืออะไร · ทำงานยังไง', hint: 'ทำอะไรได้บ้าง · 6 โมดูลเชื่อมกันตรงไหน · workflow รายโมดูล · แผนกไหนใช้อะไร' },
  { key: 'results', label: '② ผลลัพธ์ (Live)', page: '/live-benefits', hint: 'ประโยชน์ที่ได้แล้ว นับสดจากข้อมูลจริง — กระดาษที่ทดแทน · ขั้นตอน/เวลาที่ลด' },
  { key: 'future', label: '③ ภาพอนาคต: ทั้งกลุ่ม (Mockup)', page: '/group-overview', hint: 'เมื่อข้อมูลรวมทั้งกลุ่มโรงงาน — TSAT4 = ข้อมูลจริง · บริษัทอื่น = ตัวเลขจำลอง' },
  { key: 'tour', label: '④ ทัวร์ผังโรงงาน', hint: 'เส้นทางเดินชมหน้างาน และจอที่โชว์ในแต่ละจุด' },
];

export default function EsmOverview() {
  const { role } = useContext(UserContext);
  const available = STEPS.filter(s => !s.page || canAccessPage(s.page, role));
  const [active, setActive] = useTabParam(available.map(s => s.key), available[0]?.key);
  const idx = available.findIndex(s => s.key === active);
  const cur = available[idx];
  const prev = available[idx - 1], next = available[idx + 1];
  const go = (k) => { setActive(k); window.scrollTo({ top: 0, behavior: 'smooth' }); };

  return (
    <Page width={active === 'future' || active === 'tour' ? 'full' : undefined}>
      <PageHeader title={tr('ESM Overview — ภาพรวมโปรแกรม')} icon="🧭"
        sub={tr(cur?.hint)}
        tabs={available.map(s => ({ key: s.key, label: tr(s.label) }))} tab={active} onTab={go} />
      <Hub>
        <Suspense fallback={<div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>}>
          {active === 'what' && <WhatIsEsm />}
          {active === 'results' && <LiveBenefits />}
          {active === 'future' && <GroupOverview />}
          {active === 'tour' && <FactoryTour onGoStep={(k) => available.some(s => s.key === k) && go(k)} />}
        </Suspense>
      </Hub>
      {/* เดินหน้า/ถอยหลังทีละขั้น — ใช้ตอนนำเสนอ (คลิกเดียวไปขั้นถัดไป ไม่ต้องเลื่อนกลับขึ้นไปหาแท็บ) */}
      {(prev || next) && (
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, marginTop: 18, flexWrap: 'wrap' }}>
          <span>{prev && <button type="button" className="pg-btn" onClick={() => go(prev.key)}>← {tr(prev.label)}</button>}</span>
          <span>{next && <button type="button" className="pg-btn" onClick={() => go(next.key)}>{tr(next.label)} →</button>}</span>
        </div>
      )}
    </Page>
  );
}
