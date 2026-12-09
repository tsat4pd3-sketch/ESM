import { useLocation } from 'react-router-dom';
import useTabParam from '../utils/useTabParam';
import PageHeader from '../components/PageHeader';
import Page, { Hub } from '../components/Page';
import { storeUnitByPath, storeUnitTabs } from '../utils/storeUnits';
import { StoreUnitBody } from './LineStock';
import { tr } from '../utils/i18n';

/* ══ 🏬 Store Raw · Store Semi · Store Purchase · Store EDP — หน้าสโตร์รายหน่วย (2026-12-09 · คำสั่ง user) ══
   user: *"Store : Store Raw, Store Semi, Store Purchase, Store EDP, Store Usage ไม่ใช่หรอ"* · *"เติมคำว่า Store xxx ก่อนด้วย"*
   หน้าเดียว 4 route (`STORE_UNITS.path` ใน utils/storeUnits.js) · แท็บ `?tab=` = Dashboard · Receiving · Issuing · Inventory
   เนื้อหา = ของเดิมใน LineStock.jsx (`StoreUnitBody`) — บอร์ดสโตร์ · เฝ้าระวังสต๊อก · สต๊อกกรองตามเลขพาร์ท · EDP = ยอดที่ร้านชุบ
   สิทธิ์ piggyback `/line-stock` (permissions.js) — ไม่ต้อง seed · ลิงก์เก่า `/line-stock?tab=raw…` พามาที่นี่
   ════════════════════════════════════════════════════════════════════════════════════════ */
export default function StoreUnit() {
  const { pathname } = useLocation();
  const u = storeUnitByPath(pathname);
  const tabs = u ? storeUnitTabs(u) : [];
  const [tab, setTab] = useTabParam(tabs.map(t => t.key), tabs[0]?.key || 'dash');
  if (!u) return null;
  return (
    <Page top="flush">
      <PageHeader layout="std" title={tr(u.title)} icon={u.icon} sub={tr(u.hint)}
        tabs={tabs} tab={tab} onTab={setTab} />
      <Hub>
        <StoreUnitBody key={`${u.key}-${tab}`} unit={u.key} fn={tab} />
      </Hub>
    </Page>
  );
}
