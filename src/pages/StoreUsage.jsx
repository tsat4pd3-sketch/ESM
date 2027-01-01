/* ══ 📦 Store Usage — วัสดุสิ้นเปลือง + PPE ราย Cost Center (`/store-usage` · 2026-12-04 · โครง 4 หน้า 26/12 คำสั่ง user) ══
   ภาพรวม (ดูอย่างเดียว) · เบิก: เลือกของ / ใบเบิก · รับเข้า: จองรอบเดือน / รวมสั่งซื้อ · คลัง: ปรับสต๊อก / วัสดุ / MAX-MIN + งบ
   ลูปเบิก = ผู้เบิก → ผู้จ่าย → ผู้รับ → ตัดยอด (มาตรฐานเดียวกับเบิกชิ้นงาน · ไม่มีขั้นหัวหน้าเซ็น) · ขั้น/กฎ = src/utils/suFlow.js
   ไฟล์นี้ = เปลือก (แท็บ · หน้าย่อย · หน่วยงาน · สิทธิ์) — เนื้อหน้าอยู่ pages/storeUsage/*.jsx
   🔒 ด่านจริงอยู่ฝั่ง DB (RLS + RPC `su_*`) — จอแค่ปิดปุ่ม + บอกเหตุผล · 📄 docs/modules/store-usage.md */
import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { UserContext } from '../App';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import CostCenterSelect from '../components/CostCenterSelect';
import Segmented from '../components/Segmented';
import { toast } from '../components/Toast';
import useTabParam from '../utils/useTabParam';
import { useCostCentersState } from '../utils/useCostCenters';
import { can } from '../utils/permissions';
import { canWriteScope, ccBlockText } from '../utils/ccScope';
import { loadDocForms } from '../utils/docForms';
import { getWorkDate } from '../utils/workDate';
import { bookingWindow } from '../utils/storeUsage';
import { isKeeper } from '../utils/suFlow';
import { STORE_USAGE_TABS } from '../utils/navSubTabs';
import { tr } from '../utils/i18n';
import { useMyUid, useSuKeepers, ccLabel } from './storeUsage/suData';
import { Notice, SuBar } from './storeUsage/suUi';
import StoreDashboard from './storeUsage/dashboard';
import DeptView from './storeUsage/deptView';
import ShopTab from './storeUsage/shop';
import DocsTab from './storeUsage/docs';
import BookingTab from './storeUsage/booking';
import useIsMobile from '../utils/useIsMobile';
import OrderTab from './storeUsage/order';
import CountTab from './storeUsage/count';
import { ItemsSetting, MinMaxSetting } from './storeUsage/setting';

/* หน้าย่อยของแต่ละแท็บ (`?sec=`) — ตัวแรก = ค่าตั้งต้น */
const STORE_USAGE_SECS = {
  issue: [{ value: 'shop', label: 'เลือกของ' }, { value: 'docs', label: 'ใบเบิก' }],
  receive: [{ value: 'booking', label: 'จองรอบเดือน' }, { value: 'order', label: 'รวมสั่งซื้อ' }],
  stock: [{ value: 'count', label: 'ปรับสต๊อก' }, { value: 'items', label: 'วัสดุ' }, { value: 'minmax', label: 'MAX/MIN + งบ' }],
};
/* ลิงก์เดิม `tab` หรือ `tab/sec` → [tab, sec] (แจ้งเตือน/บุ๊กมาร์กเก่ายังใช้ได้) */
const OLD_LINK = {
  history: ['dashboard'], shop: ['issue', 'shop'], mine: ['issue', 'docs'], request: ['issue', 'docs'], store: ['issue', 'docs'],
  booking: ['receive', 'booking'], combine: ['receive', 'order'],
  in: ['receive', 'booking'], 'in/confirm': ['receive', 'order'], 'in/sap': ['stock', 'minmax'],
  edit: ['stock', 'count'], 'edit/booking': ['receive', 'booking'], 'edit/request': ['issue', 'docs'], 'edit/store': ['issue', 'docs'],
  inv: ['stock', 'items'], 'inv/minmax': ['stock', 'minmax'],
  setting: ['stock', 'items'], 'setting/minmax': ['stock', 'minmax'], 'setting/members': ['stock', 'minmax'], 'setting/keepers': ['stock', 'minmax'], 'setting/budget': ['stock', 'minmax'], 'setting/sap': ['stock', 'minmax'],
};
const isMonth = (m) => /^\d{4}-\d{2}$/.test(m || '');

export default function StoreUsage() {
  const isMobile = useIsMobile();
  const [sp, setSp] = useSearchParams();
  const { role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits, fullName } = useContext(UserContext);
  const ctx = useMemo(() => ({ role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits }),
    [role, homeSection, mySections, allUnits, respCostCenters, scopeIdx, writeUnits]);
  const isStore = can('su', 'store', role), canBook = can('su', 'book', role), canBudget = can('su', 'budget', role), canSetting = can('su', 'setting', role);
  const [tab, setTab] = useTabParam(STORE_USAGE_TABS.map(t => t.key), STORE_USAGE_TABS[0].key);
  const { rows: ccRows } = useCostCentersState();
  const uid = useMyUid();
  const [tick, setTick] = useState(0);
  const [q, setQ] = useState('');
  const respKey = (respCostCenters || []).join(',');
  const [cc, setCc] = useState(() => sp.get('cc') || (respCostCenters || [])[0] || '');   // ?cc= = ลิงก์ตรงไปหน่วยงาน
  const [month, setMonth] = useState(() => (isMonth(sp.get('month')) ? sp.get('month') : bookingWindow(getWorkDate())?.month || getWorkDate().slice(0, 7)));

  /* ลิงก์เดิม → หน้าใหม่ */
  const rawTab = sp.get('tab');
  useEffect(() => {
    const to = OLD_LINK[`${rawTab}/${sp.get('sec')}`] || OLD_LINK[rawTab];
    if (!to) return;
    const next = new URLSearchParams(sp);
    next.set('tab', to[0]); next.delete('mode'); next.delete('view');
    if (to[1]) next.set('sec', to[1]); else next.delete('sec');
    setSp(next, { replace: true });
  }, [rawTab, sp, setSp]);
  /* ตั้งหน่วยงานเริ่มต้นเมื่อรายการที่ดูแลโหลดเสร็จ — ไม่ผูก cc ใน deps (ผูกแล้วกดดูทุกหน่วยงานจะเด้งกลับเอง) */
  useEffect(() => { if (respKey) setCc(c => c || respKey.split(',')[0]); }, [respKey]);
  useEffect(() => { loadDocForms(); }, []);

  const secs = STORE_USAGE_SECS[tab] || [];
  const sec = secs.find(s => s.value === sp.get('sec'))?.value || secs[0]?.value || '';
  const patchSp = (o) => { const n = new URLSearchParams(sp); Object.entries(o).forEach(([k, v]) => { if (v) n.set(k, v); else n.delete(k); }); setSp(n, { replace: true }); };

  /** หน่วยงานนี้อยู่ในความดูแลของฉันไหม — ชั้น ③ แกน Cost Center (ด่านจริง = `su_can_write_cc`) */
  const scopeOf = useCallback((c) => {
    if (!c) return { ok: false, code: 'unknown_target' };
    if (role === 'admin' || allUnits === true) return { ok: true, code: 'all_units' };
    if (!scopeIdx) return { ok: false, code: 'loading' };
    if (scopeIdx.failed) return { ok: false, code: 'scope_unreadable' };
    return canWriteScope(scopeIdx, ctx, { kind: 'cost_center', value: c });
  }, [role, allUnits, scopeIdx, ctx]);
  const canDept = useCallback((c) => canBook && scopeOf(c).ok, [canBook, scopeOf]);           // เบิก · จอง · รับของ (su:book + ขอบเขต)
  const canMinMax = useCallback((c) => isStore || canDept(c), [isStore, canDept]);             // ตรงกับ su_can_minmax()
  const why = (c, okRole, noRole) => {
    if (!okRole) return tr(noRole);
    const r = scopeOf(c);
    if (r.ok || !c) return '';
    return r.code === 'loading' ? tr('กำลังโหลดผังองค์กร…') : r.code === 'scope_unreadable' ? tr('อ่านผังองค์กรไม่สำเร็จ — ยังไม่ให้แก้ (โหลดหน้าใหม่)') : ccBlockText(r, { what: tr('ของหน่วยงานนี้'), unitText: c });
  };

  /* 🧑‍🔧 ผู้ดูแล (ตัดสิน MAX · สั่งซื้อ · รับเข้า · จ่าย) */
  const [keepTick, setKeepTick] = useState(0);
  const keepers = useSuKeepers(`${tick}|${keepTick}`, tab !== 'dashboard');
  const keeper = isKeeper({ isStore, keepers: keepers.rows, uid });

  const store = tab === 'stock' && sec === 'count' && sp.get('at') === 'store';
  const shopPhone = isMobile && tab === 'issue' && sec === 'shop';   // มือถือ: รีเฟรชย้ายไปอยู่แถวเดียวกับตัวกรอง (การ์ดพอดีจอ)
  const reqId = tab === 'issue' && sec === 'shop' ? sp.get('req') || '' : '';
  const stat = tab === 'dashboard' && !!cc && sp.get('view') === 'stat';
  const pickCc = (c) => { setCc(c); if (sp.get('req') || sp.get('cc')) patchSp({ req: '', cc: '' }); };
  const changeTab = (t) => { setTab(t); setQ(''); };
  const refresh = () => { setTick(t => t + 1); toast.success(tr('รีเฟรชข้อมูลแล้ว')); };

  const needCc = tab === 'dashboard' || (tab === 'issue' && sec !== 'shop') || (tab === 'receive' && sec === 'booking') || (tab === 'stock' && (sec === 'minmax' || (sec === 'count' && !store)));
  const mustCc = (tab === 'receive' && sec === 'booking') || (tab === 'stock' && sec === 'count');
  const lead = (
    <>
      {secs.length > 0 && <Segmented label={tr('หน้าย่อย')} value={sec} onChange={v => patchSp({ sec: v, req: '', at: '' })} options={secs} />}
      {tab === 'stock' && sec === 'count' && <Segmented label={tr('คลังของ')} value={store ? 'store' : ''} onChange={v => patchSp({ at: v })} options={[{ value: '', label: 'หน่วยงาน' }, { value: 'store', label: 'สโตร์กลาง' }]} />}
      {needCc && <div style={{ minWidth: 240 }}><CostCenterSelect topSearch value={cc} onChange={({ code, opt }) => { if (opt || !code) pickCc(code || ''); }} placeholder={mustCc ? tr('เลือกหน่วยงาน') : tr('ทุกหน่วยงาน')} /></div>}
      {needCc && !mustCc && cc && <button type="button" className="pg-btn" onClick={() => pickCc('')}>{tr('ทุกหน่วยงาน')}</button>}
      {tab === 'dashboard' && cc && <Segmented label={tr('มุมมอง')} value={stat ? 'stat' : ''} onChange={v => patchSp({ view: v })} options={[{ value: '', label: 'ของในหน่วยงาน' }, { value: 'stat', label: 'สถิติย้อนหลัง' }]} />}
      {tab === 'receive' && <input type="month" value={month} onChange={e => isMonth(e.target.value) && setMonth(e.target.value)} aria-label={tr('รอบเดือน')} />}
    </>
  );
  const dept = cc ? ccLabel(ccRows, cc) : '';
  const c = { lead, cc, dept, q, tick, homeSection, fullName };
  /* 🛒 เลือกของ: หน่วยงานที่ "เบิกให้ได้" (ตะกร้า) แยกจากหน่วยงานที่ "เปิดดู" (แถบกรองของหน้านั้น) — ใครก็ดูได้ทุกหน่วยงาน */
  const units = useMemo(() => [...new Set([...(respCostCenters || []), ...(ccRows || []).filter(r => r.is_active !== false).map(r => String(r.code).trim())])].filter(x => canDept(x)), [respCostCenters, ccRows, canDept]);
  const shopCc = reqId ? cc : (units.includes(cc) && cc) || (respCostCenters || []).find(x => units.includes(x)) || (units.length === 1 ? units[0] : '') || (respCostCenters || [])[0] || '';
  const shopBlock = shopCc || !canBook ? why(shopCc, canBook, 'หัวหน้ากลุ่มขึ้นไปเท่านั้นที่เบิก/จองได้ (สิทธิ์ su:book)') : units.length ? '' : tr('ยังไม่ได้ตั้งหน่วยงานของคุณ — แจ้งผู้ดูแลระบบให้ตั้ง Cost Center ที่ดูแล');
  const deptBlock = why(cc, canBook, 'หัวหน้ากลุ่มขึ้นไปเท่านั้นที่เบิก/จองได้ (สิทธิ์ su:book)');
  const editDoc = (d) => { setCc(d.cost_center); patchSp({ tab: 'issue', sec: 'shop', req: d.id, cc: '' }); };

  return (
    <Page top="flush">
      <PageHeader title="Store Usage" tabs={STORE_USAGE_TABS} tab={tab} onTab={changeTab} tools={shopPhone ? [] : [{ key: 'refresh', label: 'รีเฟรช', onClick: refresh }]} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
        {tab !== 'dashboard' && keepers.err && <Notice tone="warn">{tr('อ่านรายชื่อผู้ดูแลไม่ได้ — ฐานข้อมูลยังตัดสินสิทธิ์ตามปกติ')}</Notice>}
        {tab === 'dashboard' && (cc && !stat ? <DeptView {...c} /> : <StoreDashboard {...c} setCc={pickCc} />)}

        {tab === 'issue' && sec === 'shop' && <ShopTab {...c} onRefresh={shopPhone ? refresh : null} cc={shopCc} dept={shopCc ? ccLabel(ccRows, shopCc) : ''} units={units} onUnit={pickCc} linkCc={sp.get('cc') || ''} ccRows={ccRows} reqId={reqId}
          can={shopCc ? canDept(shopCc) : units.length > 0} block={shopBlock} onMade={() => { if (cc && cc !== shopCc) setCc(shopCc); }} onSent={() => patchSp({ sec: 'docs', req: '' })} />}
        {tab === 'issue' && sec === 'docs' && <DocsTab {...c} ccRows={ccRows} uid={uid} keeper={keeper} canRow={canDept} onEditDoc={editDoc} />}

        {tab === 'receive' && sec === 'booking' && <BookingTab {...c} month={month} can={canDept(cc)} block={deptBlock} />}
        {tab === 'receive' && sec === 'order' && (isStore ? <OrderTab key={month} {...c} month={month} ccRows={ccRows} uid={uid} keeper={keeper} />
          : <><SuBar lead={lead} /><Notice tone="info">{tr('รวมสั่งซื้อเป็นงานของสโตร์ (สิทธิ์ su:store) — ดูว่าของที่จองถึงไหนแล้วได้ที่ ภาพรวม')}</Notice></>)}

        {tab === 'stock' && sec === 'count' && <CountTab {...c} store={store} can={store ? isStore : canMinMax(cc)} block={store ? tr('ปรับยอดสโตร์กลางได้เฉพาะสโตร์ (สิทธิ์ su:store)') : deptBlock} />}
        {tab === 'stock' && sec === 'items' && <ItemsSetting {...c} isStore={isStore} />}
        {tab === 'stock' && sec === 'minmax' && (
          <MinMaxSetting {...c} ccRows={ccRows} canRow={canMinMax} canBudget={x => canBudget && scopeOf(x).ok} budgetBlock={tr('ตั้งงบได้เฉพาะผู้มีสิทธิ์ตั้งงบของหน่วยงานที่ดูแล (su:budget)')}
            canSetting={canSetting} isStore={isStore} keepers={keepers} onKeepers={() => setKeepTick(x => x + 1)} />)}
      </div>
    </Page>
  );
}
