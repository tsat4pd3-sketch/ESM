/* ══ 📦 Store Usage — วัสดุสิ้นเปลือง + PPE ราย Cost Center (`/store-usage` · เฟส ① · 2026-12-04 คำสั่ง user) ══
   แผนกถือของเองตาม MAX/MIN · ยอดคงเหลือ = ระบบคิด (รับจากสโตร์ − บันทึกใช้ ± ตรวจนับ) · ตัดค่าใช้จ่ายตาม CC
   ลำดับงาน (25/12): เลือกของใส่ตะกร้า → หัวหน้าอนุมัติ (e-Workflow `su_booking` / `su_request`) → ผู้ดูแลตรวจ MAX → รวมยอดสั่งซื้อ → รับเข้า → จ่ายของ → หน่วยงานยืนยันรับ
     ขั้น/กฎ = src/utils/suFlow.js · หน้าย่อย = pages/storeUsage/{shop,mine,combine,receive,issue,keepers,setting,dashboard}.jsx
   🔒 ด่านจริงอยู่ฝั่ง DB (RLS `su_can_write_cc` + RPC `su_move`/`su_submit_*`/`su_issue_*`/`su_import`) — จอแค่ซ่อนปุ่ม + บอกเหตุผล
   สูตร: src/utils/storeUsage.js · ตัวแกะไฟล์: src/utils/storeUsageImport.js · 📄 docs/modules/store-usage.md
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════ */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { UserContext } from '../App';
import Page, { usePageTools } from '../components/Page';   // 🧰 09/12 usePageTools = ปุ่มนำเข้า/ส่งออก → Tool Bar ขวาบน
import PageHeader from '../components/PageHeader';
import CostCenterSelect from '../components/CostCenterSelect';
import { toast } from '../components/Toast';
import useTabParam from '../utils/useTabParam';
import { can } from '../utils/permissions';
import { canWriteScope, ccBlockText } from '../utils/ccScope';
import { checkWrite, checkWriteRows } from '../utils/dbWrite';
import { askConfirm } from '../utils/askConfirm';
import { notifyEvent } from '../utils/notifyEvent';
import { toneVar } from '../utils/statusTone';
import { fetchAllPages } from '../utils/fetchByIds';
import { loadDocForms } from '../utils/docForms';
import { xlsxDocName } from '../utils/csvDoc';
import { getWorkDate } from '../utils/workDate';
import { tr } from '../utils/i18n';
import {
  STOCK_STATUS_META, bookingWindow, isLateBooking, addMonthsKey, topUpQty, usageLineState, budgetState, lineValue, stockStatus, parseUsagePaste,
} from '../utils/storeUsage';
import { buildStoreUsageImport, chunkRows, stockUsageAoa } from '../utils/storeUsageImport';
import { ImportButton, ImportInfo, WrongFileNote, importTool } from '../components/ImportKit';
import { whichImport } from '../utils/importRegistry';
import { useNavSubItems } from '../utils/navSubItems';
import { STORE_USAGE_TABS } from '../utils/navSubTabs';
import useSuMembers, { memberRights, useAllSuMembers, useMyUid } from './storeUsage/useSuMembers';
import { BudgetSetting, ItemsSetting, MembersSetting, MinMaxSetting } from './storeUsage/setting';
import StoreDashboard from './storeUsage/dashboard';
import ShopTab, { ShopCcPicker } from './storeUsage/shop';
import MineTab from './storeUsage/mine';
import CombineTab from './storeUsage/combine';
import ReceiveTab from './storeUsage/receive';
import IssueTab from './storeUsage/issue';
import KeepersSetting from './storeUsage/keepers';
import { useSuKeepers } from './storeUsage/suData';
import { isKeeper } from '../utils/suFlow';
import Segmented from '../components/Segmented';
import { card, inp, th, td as suTd, fmt, fmtTs, linkStyle, Chip, DocChip, Notice, ItemLabel } from './storeUsage/suUi';
import FilterBar from '../components/FilterBar';
import BusyButton from '../components/BusyButton';

/* 🎨 หน้าตาตาม UI-CONVENTIONS §6.35 / UI-STANDARD (04/12 · user "ux/ui ไม่เหมือนหน้าอื่น"):
   การ์ดตัวเลข = <KpiTile> · แถบแจ้ง = <NoticeBar> · ปุ่ม = .pg-btn (ไม่มี emoji) · ชิปสถานะ = พื้น -dim แบบ /line-stock ·
   ชื่อรายการมาก่อนเลข MAT · ไม่เลือก CC = เห็นภาพรวมทุก CC ก่อน (กดแถวเพื่อลงไปที่ CC) */
const CC_ITEM_COLS = 'id, cost_center, item_id, max_qty, min_qty, on_hand, dept_label, su_items(mat_no, name, uom, unit_price, kind, pack_qty, order_rule)';
const AVG_MONTHS = 6;
/* ชิป/ป้ายสถานะ/สไตล์ตาราง/ตัวจัดรูป = ของร่วมของโมดูล `./storeUsage/suUi.jsx` (08/12 · ห้ามประกาศซ้ำในหน้า) · ตารางในหน้านี้จัดชิดบน */
const td = { ...suTd, verticalAlign: 'top' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const byName = (a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), 'th');

/** ส่งแจ้งเตือนตามที่ RPC คืน (ผู้รับแคบ = คนที่ต้องเซ็นขั้นนั้น) */
function fireNotify(data) {
  for (const n of data?.notify || []) {
    const users = (n.users || []).filter(Boolean);
    if (users.length) notifyEvent({ event: n.event, lines: [n.text], extra_user_ids: users.slice(0, 20), ref_table: 'wf_instances', ref_id: data.id });
  }
}

/* ═════════════ หน้า ═════════════
   25/12 (คำสั่ง user "มีลำดับขั้น UI หลักการ MO แต่เหมือนซื้อของออนไลน์"): แท็บเรียงตามขั้นงาน (`STORE_USAGE_TABS` ใน utils/navSubTabs.js)
     shop เลือกของ (จองรอบเดือน / เบิกด่วน) · mine ใบของฉัน · combine รวมยอดจอง · receive รับเข้า · issue จ่ายของ (3 แท็บหลัง = สโตร์) · setting
   · Tool Bar = รีเฟรช · ค้นหา (🔍 พิมพ์ลงช่องซ่อน data-tool-search) · ลิงก์เดิมทุกแบบเด้งเข้าแท็บใหม่ (`OLD_LINK`) */
const SETTING_SECS = [{ key: 'items', label: 'วัสดุ + รูป' }, { key: 'minmax', label: 'MAX/MIN' }, { key: 'members', label: 'ผู้จอง-ผู้เบิก' }, { key: 'keepers', label: 'ผู้ดูแล' }, { key: 'budget', label: 'งบ CC' }, { key: 'sap', label: 'นำเข้าจาก SAP', store: true }];
/* ลิงก์เดิม `tab` หรือ `tab/sec` → แท็บใหม่ [tab, sec] (แจ้งเตือน/บุ๊กมาร์กเก่ายังใช้ได้) */
const OLD_LINK = {
  history: ['dashboard'], inv: ['setting', 'items'], 'inv/minmax': ['setting', 'minmax'],
  in: ['shop'], 'in/booking': ['shop'], 'in/confirm': ['combine'], 'in/sap': ['setting', 'sap'],
  edit: ['shop'], 'edit/stock': ['shop'], 'edit/booking': ['shop'], 'edit/request': ['mine'], 'edit/store': ['issue'],
  stock: ['shop'], booking: ['mine'], request: ['mine'], store: ['issue'],
};
const STORE_TABS = ['combine', 'receive', 'issue'];
const pageCard = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };

export default function StoreUsage() {
  const { pathname } = useLocation();
  const [sp, setSp] = useSearchParams();
  const { role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits, fullName } = useContext(UserContext);
  const ctx = useMemo(() => ({ role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits }),
    [role, homeSection, mySections, allUnits, respCostCenters, scopeIdx, writeUnits]);
  const isStore = can('su', 'store', role);
  const tabs = useMemo(() => STORE_USAGE_TABS.filter(t => !t.perm || isStore), [isStore]);
  const [tab, setTab] = useTabParam(STORE_USAGE_TABS.map(t => t.key), STORE_USAGE_TABS[0].key);
  const canBook = can('su', 'book', role);
  const canBudget = can('su', 'budget', role);
  const canSetting = can('su', 'setting', role);
  const respKey = (respCostCenters || []).join(',');
  const [cc, setCc] = useState(() => sp.get('cc') || (respCostCenters || [])[0] || '');   // ?cc= = ลิงก์ตรงไป CC (07/12)

  /* ลิงก์เดิม → แท็บใหม่ */
  const rawTab = sp.get('tab');
  useEffect(() => {
    const to = OLD_LINK[`${rawTab}/${sp.get('sec')}`] || OLD_LINK[rawTab];
    if (!to) return;
    const next = new URLSearchParams(sp);
    next.set('tab', to[0]);
    if (to[1]) next.set('sec', to[1]); else next.delete('sec');
    setSp(next, { replace: true });
  }, [rawTab, sp, setSp]);

  const sections = useMemo(() => (tab === 'setting' ? SETTING_SECS : []).filter(s => !s.store || isStore).map(s => ({ key: s.key, label: tr(s.label) })), [tab, isStore]);
  useNavSubItems(pathname, tab, 'sec', sections, { all: false });
  const sec = sections.find(s => s.key === sp.get('sec'))?.key || sections[0]?.key || null;

  /* ตั้ง CC เริ่มต้นเมื่อรายการ CC ที่ดูแลโหลดเสร็จ — ไม่ผูก cc ใน deps (ผูกแล้วกด "ดูทุก CC" จะเด้งกลับเอง) */
  useEffect(() => { if (respKey) setCc(c => c || respKey.split(',')[0]); }, [respKey]);
  useEffect(() => { loadDocForms(); }, []);

  /** แก้ของ CC นี้ได้ไหม — ชั้น ③ แกน Cost Center (ด่านจริง = RLS su_can_write_cc) */
  const ccRes = useMemo(() => {
    if (!cc) return { ok: false, code: 'unknown_target' };
    if (role === 'admin' || allUnits === true) return { ok: true, code: 'all_units' };
    if (!scopeIdx) return { ok: false, code: 'loading' };
    if (scopeIdx.failed) return { ok: false, code: 'scope_unreadable' };
    return canWriteScope(scopeIdx, ctx, { kind: 'cost_center', value: cc });
  }, [cc, role, allUnits, scopeIdx, ctx]);
  const ccBlock = ccRes.ok ? '' : ccRes.code === 'loading' ? tr('กำลังโหลดผังองค์กร…')
    : ccRes.code === 'scope_unreadable' ? tr('อ่านผังองค์กรไม่สำเร็จ — ยังไม่ให้แก้ (โหลดหน้าใหม่)')
    : ccBlockText(ccRes, { what: tr('สต็อกของ CC นี้'), unitText: cc });

  /* 👥 สมาชิกราย CC (เจ้าหน้าที่ดูแล / ผู้เบิก เบิก·จอง) — ตรรกะเดียวกับ su_can_request / su_can_minmax ฝั่ง DB */
  const [tick, setTick] = useState(0);
  const [memTick, setMemTick] = useState(0);
  const uid = useMyUid();
  const members = useSuMembers(cc, `${tick}|${memTick}`);
  const rights = useMemo(() => memberRights(members.rows, uid), [members.rows, uid]);
  const memberBlock = (k) => `${tr('คุณไม่มีสิทธิ์')}${k === 'book' ? tr('จอง') : tr('เบิก')}${tr('ของ CC')} ${cc} — ${tr('ให้เจ้าหน้าที่ดูแลของ CC เพิ่มชื่อ/ติ๊กสิทธิ์ที่ ตั้งค่า › สมาชิก')}`;
  const canReq = canBook && ccRes.ok && rights.canRequest;        // เบิก = ตะกร้า / ใบขอเบิก (su_can_request)
  const canBookCc = canBook && ccRes.ok && rights.canBook;        // จอง = ใบจองรายเดือน (su_can_book · 09/12)
  const reqBlockText = (what, k = 'request') => (!canBook ? `${tr('คุณไม่มีสิทธิ์')}${what} (su:book)` : ccBlock || ((k === 'book' ? rights.canBook : rights.canRequest) ? '' : memberBlock(k)));
  /* MAX/MIN ตัดสินรายแถว (CC ของแถว) — ตรรกะเดียวกับ su_can_minmax(): สโตร์ · Admin ของ CC · CC ที่ยังไม่แต่งตั้ง Admin = su:book + ขอบเขต CC */
  const allMembers = useAllSuMembers(`${tick}|${memTick}`, tab === 'setting' && (sec === 'minmax' || sec === 'members'));
  const canRow = useCallback((c) => {
    if (isStore) return true;
    const ms = allMembers.rows.filter(r => r.cost_center === c && r.role === 'admin');
    if (uid && ms.some(r => r.user_id === uid)) return true;
    if (ms.length) return false;
    if (!canBook) return false;
    if (role === 'admin' || allUnits === true) return true;
    if (!scopeIdx || scopeIdx.failed) return false;
    return !!canWriteScope(scopeIdx, ctx, { kind: 'cost_center', value: c }).ok;
  }, [isStore, allMembers.rows, uid, canBook, role, allUnits, scopeIdx, ctx]);

  /* รีเฟรชจาก Tool Bar = บอกเมื่อโหลดเสร็จจริง (แบบหน้ากิจกรรม) · ส่วนเดิมที่ไม่รายงาน = remount แล้วบอกทันที */
  const askedRefresh = useRef(false);
  const doneRefresh = useCallback((err) => {
    if (!askedRefresh.current) return;
    askedRefresh.current = false;
    if (err) toast.error(`${tr('รีเฟรชไม่สำเร็จ')}: ${err}`); else toast.success(tr('รีเฟรชข้อมูลแล้ว'));
  }, []);
  const reports = tab === 'setting' && !['members', 'keepers', 'sap'].includes(sec);
  const refresh = () => {
    askedRefresh.current = reports;
    setTick(t => t + 1);
    if (!reports) toast.success(tr('รีเฟรชข้อมูลแล้ว'));
  };
  const tools = [{ key: 'refresh', label: 'รีเฟรช', onClick: refresh }];

  const [q, setQ] = useState('');
  /* ?month=YYYY-MM = ลิงก์จากแจ้งเตือน (สโตร์ยืนยันใบจอง · 10/12) · รูปแบบผิด = ค่าเดิม */
  const [month, setMonth] = useState(() => (/^\d{4}-\d{2}$/.test(sp.get('month') || '') ? sp.get('month') : null) || bookingWindow(getWorkDate())?.month || getWorkDate().slice(0, 7));

  /* 🧑‍🔧 ผู้ดูแล (ตัดสิน MAX · สั่งซื้อ · รับเข้า · จ่าย) — อ่านรายชื่อไม่ได้ = ให้ DB ตัดสิน (จอแจ้งเตือนไว้) */
  const [keepTick, setKeepTick] = useState(0);
  const keepers = useSuKeepers(`${tick}|${keepTick}`, STORE_TABS.includes(tab) || (tab === 'setting' && sec === 'keepers'));
  const keeper = isKeeper({ isStore, keepers: keepers.rows, uid });

  /* 🛒 เลือกของ: จองรอบเดือน (ค่าเริ่ม) / เบิกด่วน (`?mode=urgent`) · `?req=` = แก้ใบเบิกด่วนที่ร่าง/ตีกลับ · `?view=table` + จอง = ใบจองแบบตารางเดิม */
  const urgent = sp.get('mode') === 'urgent';
  const reqId = urgent ? sp.get('req') || '' : '';
  const tableView = sp.get('view') === 'table';
  const patchSp = (o) => { const n = new URLSearchParams(sp); Object.entries(o).forEach(([k, v]) => { if (v) n.set(k, v); else n.delete(k); }); setSp(n, { replace: true }); };
  const [stF, setStF] = useState('');
  const [mineMonth, setMineMonth] = useState('');          // ใบของฉัน: ว่าง = ทุกรอบ
  const pickCc = (c) => { setCc(c); if (reqId) patchSp({ req: '' }); };
  const openDoc = (d) => {
    setCc(d.cost_center);
    const n = new URLSearchParams(sp);
    n.set('tab', 'shop'); n.delete('req'); n.delete('view');
    if (d.kind === 'booking') { setMonth(d.month); n.delete('mode'); } else { n.set('mode', 'urgent'); n.set('req', d.id); }
    setSp(n);
  };
  /* แก้ใบได้ไหม (หน้าใบของฉัน) — เลือก CC อยู่ = ตัดสินตามขอบเขตของ CC นั้น · ดูทุก CC = มีสิทธิ์จองแล้วให้ DB ตัดสินราย CC */
  const canDoc = useCallback((d) => canBook && (role === 'admin' || allUnits === true
    || (!!scopeIdx && !scopeIdx.failed && !!canWriteScope(scopeIdx, ctx, { kind: 'cost_center', value: d.cost_center }).ok)), [canBook, role, allUnits, scopeIdx, ctx]);

  const needCc = (tab === 'shop' && !!cc) || tab === 'mine' || (tab === 'setting' && ['minmax', 'members', 'budget'].includes(sec));
  const ccRequired = tab === 'shop' || (tab === 'setting' && sec === 'budget');
  const monthOf = tab === 'combine' || (tab === 'shop' && !!cc && !urgent) ? [month, setMonth] : tab === 'mine' ? [mineMonth, setMineMonth] : null;
  const controls = (needCc || monthOf) && (
    <FilterBar style={{ marginBottom: 0 }} clearKeep={['sec', 'cc', 'mode', 'req', 'view']}>
      {needCc && (
        <>
          <span className="filter-label">{tr('หน่วยงาน')}</span>
          <div style={{ minWidth: 240 }}><CostCenterSelect value={cc} onChange={({ code }) => pickCc(code || '')} placeholder={ccRequired ? tr('เลือก Cost Center') : tr('ทุก Cost Center')} /></div>
          {cc && (tab === 'shop' || !ccRequired) && <button type="button" className="pg-btn" onClick={() => pickCc('')}>{tab === 'shop' ? tr('เลือกใหม่') : tr('ทุกหน่วยงาน')}</button>}
        </>
      )}
      {tab === 'shop' && !!cc && <Segmented label={tr('แบบ')} value={urgent ? 'urgent' : ''} onChange={v => patchSp({ mode: v, req: '' })} options={[{ value: '', label: 'จองรอบเดือน' }, { value: 'urgent', label: 'เบิกด่วน' }]} />}
      {monthOf && (
        <>
          <span className="filter-label">{tr('รอบ')}</span>
          <input type="month" value={monthOf[0]} onChange={e => monthOf[1](e.target.value || (tab === 'mine' ? '' : month))} aria-label={tr('รอบเดือน')} />
        </>
      )}
      {tab === 'shop' && !!cc && (
        <>
          {(urgent || !tableView) && <select value={stF} onChange={e => setStF(e.target.value)} aria-label={tr('สถานะสต็อก')}>
            <option value="">{tr('ทุกสถานะ')}</option>{Object.entries(STOCK_STATUS_META).map(([k, m]) => <option key={k} value={k}>{tr(m.label)}</option>)}</select>}
          <Segmented label={tr('มุมมอง')} value={tableView ? 'table' : ''} onChange={v => patchSp({ view: v })} options={[{ value: '', label: 'การ์ด' }, { value: 'table', label: 'ตาราง' }]} />
        </>
      )}
      {cc && needCc && members.err && <span style={{ fontSize: 12, color: toneVar('warn') }}>{tr('อ่านรายชื่อผู้เบิกไม่ได้ — ระบบฝั่งฐานข้อมูลยังตัดสินสิทธิ์ตามปกติ')}</span>}
    </FilterBar>
  );
  const shopCan = urgent ? canReq : canBookCc;
  const shopBlock = urgent ? reqBlockText(tr('เบิก')) : reqBlockText(tr('จอง'), 'book');

  return (
    <Page top="flush">
      <PageHeader title="Store Usage" tabs={tabs} tab={tab} onTab={setTab} tools={tools} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={tab === 'dashboard' ? { display: 'flex', flexDirection: 'column', gap: 12 } : pageCard}>
        {controls}
        <div key={tick} style={{ display: 'contents' }}>
          {tab === 'dashboard' && <StoreDashboard cc={cc} setCc={setCc} tick={tick} q={q} />}

          {tab === 'shop' && (!cc ? <ShopCcPicker uid={uid} respCostCenters={respCostCenters} onPick={pickCc} />
            : !urgent && tableView
              ? <BookingTab cc={cc} month={month} canWrite={canBookCc} canBudget={canBudget && ccRes.ok} block={shopBlock} homeSection={homeSection} fullName={fullName} />
              : <ShopTab key={`${cc}|${urgent ? `u${reqId}` : month}`} cc={cc} mode={urgent ? 'urgent' : 'book'} month={month} reqId={reqId} q={q} stF={stF} view={tableView ? 'table' : 'card'}
                canReq={shopCan} reqBlock={shopBlock} canMove={canBook && ccRes.ok} moveBlock={canBook ? ccBlock : tr('คุณไม่มีสิทธิ์บันทึกของแผนก (su:book)')}
                homeSection={homeSection} fullName={fullName} onNotify={fireNotify} onSent={() => { const n = new URLSearchParams(sp); n.set('tab', 'mine'); n.delete('req'); setSp(n); }} />)}
          {tab === 'mine' && <MineTab cc={cc} month={mineMonth} q={q} tick={tick} canWrite={canDoc} block={canBook ? tr('ใบนี้เป็นของหน่วยงานที่คุณไม่ได้ดูแล') : tr('คุณไม่มีสิทธิ์จอง/เบิก (su:book)')} onEditDoc={openDoc} />}
          {STORE_TABS.includes(tab) && !isStore && <Notice tone="bad">{tr('ส่วนนี้สำหรับสโตร์ (สิทธิ์ su:store)')}</Notice>}
          {STORE_TABS.includes(tab) && isStore && keepers.err && <Notice tone="warn">{tr('อ่านรายชื่อผู้ดูแลไม่ได้ — ฐานข้อมูลยังตัดสินสิทธิ์ตามปกติ')}</Notice>}
          {tab === 'combine' && isStore && <CombineTab month={month} q={q} tick={tick} uid={uid} fullName={fullName} keeper={keeper} />}
          {tab === 'receive' && isStore && <ReceiveTab q={q} tick={tick} keeper={keeper} />}
          {tab === 'issue' && isStore && <IssueTab q={q} tick={tick} keeper={keeper} />}

          {tab === 'setting' && sec === 'items' && <ItemsSetting isStore={isStore} tick={tick} q={q} onLoaded={doneRefresh} />}
          {tab === 'setting' && sec === 'minmax' && <MinMaxSetting cc={cc} canRow={canRow} tick={tick} q={q} onLoaded={doneRefresh} />}
          {tab === 'setting' && sec === 'members' && <MembersSetting cc={cc} all={allMembers} canSetting={canSetting} uid={uid} onChanged={() => setMemTick(x => x + 1)} />}
          {tab === 'setting' && sec === 'keepers' && <KeepersSetting keepers={keepers} canSetting={canSetting} q={q} onChanged={() => setKeepTick(x => x + 1)} />}
          {tab === 'setting' && sec === 'sap' && isStore && <ImportExport fullName={fullName} onDone={() => setTick(x => x + 1)} />}
          {tab === 'setting' && sec === 'budget' && <BudgetSetting cc={cc} canBudget={canBudget && ccRes.ok} block={canBudget ? ccBlock : tr('คุณไม่มีสิทธิ์ตั้งงบ (su:budget)')} tick={tick} onLoaded={doneRefresh} />}
        </div>
      </div>
    </Page>
  );
}

/* ── โหลดสต็อกแผนกของ CC + ยอดใช้เฉลี่ย (ประวัติจากไฟล์ + การบันทึกใช้ในระบบ) ── */
function useCcStock(cc, tick) {
  const [state, setState] = useState({ rows: null, err: '', avg: {}, histErr: '' });
  useEffect(() => {
    let alive = true;
    if (!cc) { setState({ rows: [], err: '', avg: {}, histErr: '' }); return () => { alive = false; }; }
    setState(s => ({ ...s, rows: null, err: '' }));
    (async () => {
      const res = await supabase.from('su_cc_items').select(CC_ITEM_COLS).eq('cost_center', cc).limit(1000);
      const from = addMonthsKey(getWorkDate().slice(0, 7), -AVG_MONTHS);
      const hist = await supabase.from('su_monthly').select('item_id, month, used').eq('cost_center', cc).gte('month', from).limit(1000);
      if (!alive) return;
      const avg = {};
      if (!hist.error) {
        (hist.data || []).forEach(h => { avg[h.item_id] = (avg[h.item_id] || 0) + (Number(h.used) || 0); });
        Object.keys(avg).forEach(k => { avg[k] = avg[k] / AVG_MONTHS; });
      }
      setState({ rows: res.error ? [] : (res.data || []), err: res.error ? res.error.message : '', avg, histErr: hist.error ? hist.error.message : '', hasHist: !hist.error && (hist.data || []).length > 0 });
    })();
    return () => { alive = false; };
  }, [cc, tick]);
  return state;
}

/* ═════════════ 📝 ใบจองรายเดือน (ถอดแบบใบ "รายการสั่งซื้อ Asset Usage") ═════════════ */
function BookingTab({ cc, month, canWrite, canBudget, block, homeSection, fullName }) {
  const workDate = getWorkDate();
  const win = bookingWindow(workDate);
  const [tick, setTick] = useState(0);
  const { rows: stock, err: stockErr } = useCcStock(cc, tick);
  const [bk, setBk] = useState(undefined);      // undefined = กำลังโหลด · null = ยังไม่มีใบ
  const [lines, setLines] = useState([]);
  const [edits, setEdits] = useState({});
  const [budget, setBudget] = useState(null);
  const [budgetIn, setBudgetIn] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState(null);     // null = ปิด · string = ข้อความที่วางจาก Excel
  const [zeroRest, setZeroRest] = useState(true);

  useEffect(() => {
    let alive = true;
    setBk(undefined); setLines([]); setEdits({}); setErr(''); setPaste(null);
    if (!cc || !month) { setBk(null); return () => { alive = false; }; }
    (async () => {
      const b = await supabase.from('su_bookings').select('*').eq('cost_center', cc).eq('month', month).maybeSingle();
      const bud = await supabase.from('su_budgets').select('amount').eq('cost_center', cc).eq('month', month).maybeSingle();
      let ln = { data: [], error: null };
      if (b.data) ln = await supabase.from('su_booking_lines').select('*').eq('booking_id', b.data.id).limit(1000);
      if (!alive) return;
      if (b.error || ln.error) { setErr((b.error || ln.error).message); setBk(null); return; }
      setBk(b.data || null); setLines(ln.data || []);
      setBudget(bud.error ? undefined : (bud.data?.amount ?? null)); setBudgetIn(bud.data?.amount ?? '');
    })();
    return () => { alive = false; };
  }, [cc, month, tick]);

  const editable = !!bk && ['draft', 'rejected'].includes(bk.status) && canWrite;
  const byItem = useMemo(() => Object.fromEntries((stock || []).map(s => [s.item_id, s])), [stock]);
  const view = useMemo(() => lines.map(l => {
    const s = byItem[l.item_id] || {}; const it = s.su_items || {};
    const e = edits[l.id] || {};
    const frozen = bk && !['draft', 'rejected'].includes(bk.status);
    const onHand = frozen ? l.on_hand_snap : s.on_hand ?? null;
    const max = frozen ? l.max_snap : s.max_qty ?? null;
    const min = frozen ? l.min_snap : s.min_qty ?? null;
    const price = frozen ? l.price_snap : it.unit_price ?? null;
    const qty = e.qty !== undefined ? e.qty : l.qty;
    const st = usageLineState({ max, min, onHand, qty: qty === '' ? '' : Number(qty) });
    return { ...l, it, onHand, max, min, price, qty, use_note: e.use_note ?? l.use_note ?? '', over_reason: e.over_reason ?? l.over_reason ?? '',
      remark: e.remark ?? l.remark ?? '', st, sug: topUpQty({ max, onHand }), value: lineValue(Number(qty) || 0, price) };
  }).sort((a, b) => byName(a.it, b.it)), [lines, byItem, edits, bk]);
  const total = view.reduce((s, v) => s + (v.value || 0), 0);
  const noPrice = view.filter(v => Number(v.qty) > 0 && v.price == null).length;
  const bs = budgetState(total, budget);
  const late = bk?.status === 'draft' && isLateBooking(month, workDate);
  const setE = (id, k, v) => setEdits(x => ({ ...x, [id]: { ...x[id], [k]: v } }));
  /* 📋 วางจาก Excel (08/12) — แผนกก๊อปคอลัมน์ MAT + จำนวน มาวาง (แบบหน้าจอง SAP) · ผลวาง = แก้ร่างในจอ ยังไม่เขียน DB จนกด "บันทึกร่าง" */
  const pasted = useMemo(() => (paste ? parseUsagePaste(paste, view.map(v => v.it.mat_no).filter(Boolean)) : null), [paste, view]);
  const restCount = pasted ? view.filter(v => !pasted.qty.has(v.it.mat_no) && Number(v.qty) > 0).length : 0;
  const applyPaste = () => {
    if (!pasted?.qty.size) { toast.error(tr('ไม่พบรายการที่ตรงกับใบนี้ในข้อความที่วาง')); return; }
    setEdits(x => {
      const nx = { ...x };
      for (const v of view) {
        const q = pasted.qty.get(v.it.mat_no);
        if (q != null) nx[v.id] = { ...nx[v.id], qty: String(q) };
        else if (zeroRest && Number(v.qty) > 0) nx[v.id] = { ...nx[v.id], qty: '0' };
      }
      return nx;
    });
    toast.success(`${tr('ใส่จำนวนจาก Excel แล้ว')} ${pasted.qty.size} ${tr('รายการ — ตรวจแล้วกด บันทึกร่าง')}`);
    setPaste(null);
  };
  const onQtyPaste = (e) => {   // วางหลายช่อง/หลายแถวลงช่องจำนวน = เปิดแผงวางให้เอง
    const t = e.clipboardData?.getData('text') || '';
    if (/[\t\n]/.test(t.trim())) { e.preventDefault(); setPaste(t); }
  };

  const create = async () => {
    if (!stock?.length) { toast.error(tr('CC นี้ยังไม่มีรายการในสต็อก — ให้สโตร์นำเข้าไฟล์ก่อน')); return; }
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const res = await supabase.from('su_bookings').insert({ month, cost_center: cc, section: homeSection || null, created_by: u?.user?.id, created_by_name: fullName || null }).select('id').single();
    if (!checkWrite(res, tr('สร้างใบจอง'))) { setBusy(false); return; }
    // เติมรายการทุกตัวของ CC · จำนวนเสนอ = เติมถึง MAX เฉพาะตัวที่ ≤ MIN (คนแก้ได้)
    const rowsIns = stock.map(s => {
      const need = s.min_qty != null && s.on_hand <= s.min_qty ? topUpQty({ max: s.max_qty, onHand: s.on_hand }) : 0;
      return { booking_id: res.data.id, item_id: s.item_id, qty: need || 0 };
    });
    for (const part of chunkRows(rowsIns, 500)) {
      const r2 = await supabase.from('su_booking_lines').insert(part);
      if (!checkWrite(r2, tr('เติมรายการใบจอง'))) break;
    }
    setBusy(false); setTick(x => x + 1);
  };
  const save = async ({ quiet } = {}) => {
    const ids = Object.keys(edits);
    if (!ids.length) return bk.updated_at;
    for (const id of ids) {
      const v = view.find(x => x.id === id); if (!v) continue;
      const q = v.qty === '' ? 0 : Number(v.qty);
      if (!Number.isFinite(q) || q < 0) { toast.error(`${v.it.mat_no}: ${tr('จำนวนไม่ถูกต้อง')}`); return null; }
    }
    setBusy(true);
    const payload = ids.map(id => { const v = view.find(x => x.id === id); return { id, booking_id: bk.id, item_id: v.item_id, qty: v.qty === '' ? 0 : Number(v.qty), use_note: v.use_note || null, over_reason: v.over_reason || null, remark: v.remark || null }; });
    const res = await supabase.from('su_booking_lines').upsert(payload, { onConflict: 'id' }).select('id');
    if (!checkWriteRows(res, tr('บันทึกใบจอง'))) { setBusy(false); return null; }
    const h = await supabase.from('su_bookings').select('updated_at').eq('id', bk.id).single();
    setBusy(false); setEdits({});
    if (!quiet) { toast.success(tr('บันทึกใบจองแล้ว')); setTick(x => x + 1); }
    return h.data?.updated_at || bk.updated_at;
  };
  const submit = async () => {
    const bad = view.filter(v => v.st.flag === 'over_max' && !String(v.over_reason).trim());
    if (bad.length) { toast.error(`${tr('ใส่เหตุผลรายการที่เกิน MAX ก่อน:')} ${bad.slice(0, 4).map(v => v.it.mat_no).join(', ')}`); return; }
    if (!view.some(v => Number(v.qty) > 0)) { toast.error(tr('ยังไม่มีรายการที่สั่ง')); return; }
    if (!await askConfirm({ title: `${tr('ส่งใบจอง Asset Usage')} ${month} · CC ${cc}`,
      message: `${tr('ยอดรวม')} ${fmt(total)} ${tr('บาท')} · ${tr('ในนามผู้จอง: คุณ')} · ${tr('ส่งแล้วแก้ไม่ได้จนกว่าจะได้ผลเซ็น (หัวหน้าแผนก → ผู้จัดการแผนก → ผู้จัดการทั่วไป)')}`, okLabel: tr('ส่งเข้าสายเซ็น') })) return;
    const upd = await save({ quiet: true });
    if (!upd) return;
    setBusy(true);
    const res = await supabase.rpc('su_submit_booking', { p_id: bk.id, p_expected_updated: upd });
    setBusy(false);
    if (!checkWrite(res, tr('ส่งใบจอง'))) { setTick(x => x + 1); return; }
    fireNotify(res.data);
    if (res.data?.blocked) toast.error(`${tr('ส่งแล้ว (')}${res.data.doc_no}${tr(') แต่หาผู้เซ็นไม่ได้:')} ${res.data.blocked}`);
    else toast.success(`${tr('ส่งเซ็นแล้ว — ใบงาน')} ${res.data?.doc_no}`);
    setTick(x => x + 1);
  };
  const saveBudget = async () => {
    const a = Number(budgetIn);
    if (budgetIn === '' || !Number.isFinite(a) || a < 0) { toast.error(tr('งบต้องเป็นตัวเลขไม่ติดลบ')); return; }
    const res = await supabase.from('su_budgets').upsert({ cost_center: cc, month, amount: a }, { onConflict: 'cost_center,month' }).select('cost_center');
    if (!checkWriteRows(res, tr('บันทึกงบเดือน'))) return;
    toast.success(tr('บันทึกงบเดือนแล้ว')); setTick(x => x + 1);
  };

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <div style={{ ...card, display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center' }}>
        {win && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('รอบที่เปิดอยู่:')} {win.month} · {tr('ปิดรับ')} {win.deadline} ({win.daysLeft} {tr('วัน')})</span>}
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>Cost Element 64211010 · MvT 907</span>
        {bk && <DocChip st={bk.status} />}
        {bk?.sap_reserv_no && <span style={{ fontSize: 12 }}>SAP Reserv.No. <b>{bk.sap_reserv_no}</b></span>}
        {bk?.status === 'approved' && (bk.confirmed_at
          ? <Chip tone="good">{tr('สโตร์ยืนยันจำนวนแล้ว')} · {fmtTs(bk.confirmed_at)}</Chip>
          : <Chip tone="warn">{tr('รอสโตร์ยืนยันจำนวน')}</Chip>)}
      </div>
      {!canWrite && block && <Notice tone="none">{block}</Notice>}
      {(err || stockErr) && <Notice tone="bad">{tr('โหลดใบจองไม่สำเร็จ:')} {err || stockErr}</Notice>}
      {late && <Notice tone="warn">{tr('เลยรอบจองของเดือนนี้แล้ว (จองวันที่ 1–7 ของเดือนก่อนหน้า) — ยังส่งได้ แต่สโตร์อาจสั่งของไม่ทัน')}</Notice>}
      {bk?.status === 'rejected' && <Notice tone="bad">{tr('ใบถูกตีกลับ:')} {bk.reject_reason || '—'} — {tr('แก้แล้วส่งใหม่ได้')}</Notice>}
      {bk?.wf_instance_id && <div style={{ fontSize: 12 }}><Link to="/workflows" style={linkStyle}>{tr('ดูสายเซ็นที่หน้าใบงาน (e-Workflow) →')}</Link></div>}

      {bk === undefined ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : bk === null ? (
          <div style={{ ...card, display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 13 }}>{tr('ยังไม่มีใบจองของ CC')} {cc} {tr('เดือน')} {month}</div>
            {canWrite && <div><BusyButton variant="primary" disabled={busy || stock === null} onClick={create}>{tr('สร้างใบจอง (เติมรายการของ CC ให้อัตโนมัติ)')}</BusyButton></div>}
          </div>
        ) : (
          <>
            <div style={{ ...card, display: 'grid', gap: 8 }}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <b>{tr('ยอดรวม')} {fmt(total)} {tr('บาท')}</b>
                {noPrice > 0 && <span style={{ fontSize: 12, color: toneVar('warn') }}>{noPrice} {tr('รายการยังไม่มีราคา (ไม่นับในยอด)')}</span>}
                {bs.state === 'no_budget' ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่ได้ตั้งงบเดือนนี้')}</span>
                  : <span style={{ fontSize: 12, color: toneVar(bs.state === 'over' ? 'bad' : bs.state === 'near' ? 'warn' : 'good') }}>
                    {tr('งบ')} {fmt(budget)} · {tr('ใช้')} {Math.round(bs.pct * 100)}%</span>}
                {budget === undefined && <span style={{ fontSize: 12, color: toneVar('bad') }}>{tr('อ่านงบไม่สำเร็จ')}</span>}
                {canBudget && (
                  <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                    <input style={{ ...inp, width: 110 }} type="number" min="0" value={budgetIn} onChange={e => setBudgetIn(e.target.value)} placeholder={tr('งบเดือน')} />
                    <button className="pg-btn" onClick={saveBudget}>{tr('ตั้งงบ')}</button>
                  </span>
                )}
                <span style={{ flex: 1 }} />
                {editable && <button className="pg-btn" disabled={busy} onClick={() => setPaste(p => (p == null ? '' : null))} aria-expanded={paste != null}>{tr('วางจาก Excel')}</button>}
                {editable && <BusyButton disabled={busy || !Object.keys(edits).length} onClick={() => save()}>{tr('บันทึกร่าง')}</BusyButton>}
                {editable && <BusyButton variant="primary" disabled={busy} onClick={submit}>{tr('ส่งเข้าสายเซ็น')}</BusyButton>}
              </div>
              {bs.state !== 'no_budget' && (
                <div style={{ height: 8, borderRadius: 'var(--r-pill)', background: 'var(--bg3)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, bs.pct * 100)}%`, height: '100%', background: toneVar(bs.state === 'over' ? 'bad' : bs.state === 'near' ? 'warn' : 'good') }} />
                </div>
              )}
            </div>
            {editable && paste != null && (
              <div style={{ ...card, display: 'grid', gap: 8 }}>
                <div style={{ fontSize: 13 }}><b>{tr('วางรายการจาก Excel')}</b> — {tr('ก๊อปแถวจาก Excel ที่มีคอลัมน์ MAT และจำนวน (แบบหน้าจอง SAP) แล้ววางในช่องนี้ · คอลัมน์อื่นปนมาได้ · ระบบหยิบตัวเลขแรกหลังช่อง MAT เป็นจำนวน')}</div>
                <textarea autoFocus value={paste} onChange={e => setPaste(e.target.value)} rows={6}
                  placeholder={tr('เช่น  10001234 ⇥ ถุงมือ ⇥ 120 ⇥ PC')}
                  style={{ ...inp, width: '100%', height: 'auto', minHeight: 120, fontFamily: 'var(--font-mono, monospace)', whiteSpace: 'pre', resize: 'vertical' }} />
                {pasted && paste.trim() && (
                  <div style={{ display: 'grid', gap: 4, fontSize: 12 }}>
                    <div><Chip tone="good">{tr('ตรงกับใบ')} {pasted.qty.size} {tr('รายการ')}</Chip>
                      {pasted.skipped > 0 && <span style={{ marginLeft: 8, color: 'var(--muted)' }}>{tr('ข้ามหัวตาราง/บรรทัดไม่มีตัวเลข')} {pasted.skipped} {tr('แถว')}</span>}</div>
                    {pasted.unknown.length > 0 && <div style={{ color: toneVar('bad') }}>{tr('MAT ไม่อยู่ในรายการของ CC นี้')} {pasted.unknown.length} {tr('แถว (ไม่ใส่)')}: {pasted.unknown.slice(0, 8).map(u => `${tr('แถว')} ${u.line} ${u.mat}`).join(' · ')}{pasted.unknown.length > 8 ? ' …' : ''} — {tr('ให้สโตร์เพิ่มเข้าทะเบียน CC ก่อน')}</div>}
                    {pasted.bad.length > 0 && <div style={{ color: toneVar('bad') }}>{tr('จำนวนอ่านไม่ได้/ติดลบ')} {pasted.bad.length} {tr('แถว (ไม่ใส่)')}: {pasted.bad.slice(0, 8).map(b => `${tr('แถว')} ${b.line} ${b.mat}`).join(' · ')}</div>}
                    {pasted.dup.length > 0 && <div style={{ color: toneVar('warn') }}>{tr('MAT ซ้ำในที่วาง — รวมจำนวนให้แล้ว')}: {pasted.dup.slice(0, 8).join(', ')}</div>}
                  </div>
                )}
                <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
                  <input type="checkbox" checked={zeroRest} onChange={e => setZeroRest(e.target.checked)} />
                  {tr('รายการที่ไม่อยู่ในที่วาง ตั้งจำนวนเป็น 0')}{pasted && restCount > 0 ? ` (${restCount} ${tr('รายการที่ตอนนี้มีจำนวน')})` : ''}
                </label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="pg-btn primary" disabled={!pasted?.qty.size} onClick={applyPaste}>{tr('ใส่จำนวนลงใบ')}</button>
                  <button className="pg-btn" onClick={() => setPaste(null)}>{tr('ยกเลิก')}</button>
                </div>
              </div>
            )}
            <div className="card table-sticky" style={{ ...card, padding: 0, overflowX: 'auto' }}>
              <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={th}>{tr('รายการ')}</th>
                  <th style={{ ...th, textAlign: 'right' }}>MAX</th><th style={{ ...th, textAlign: 'right' }}>MIN</th>
                  <th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือ')}</th><th style={th}>{tr('ใช้งาน/เดือน')}</th>
                  <th style={{ ...th, textAlign: 'right' }}>{tr('จำนวนสั่ง')}</th>{bk?.confirmed_at && <th style={{ ...th, textAlign: 'right' }}>{tr('สโตร์ยืนยัน')}</th>}<th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือหลังรับ')}</th>
                  <th style={th}>EUn</th><th style={{ ...th, textAlign: 'right' }}>{tr('ราคา')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('รวม')}</th>
                  <th style={th}>{tr('หมายเหตุ')}</th>
                </tr></thead>
                <tbody>
                  {view.map(v => (
                    <tr key={v.id} style={{ opacity: Number(v.qty) > 0 ? 1 : 0.6 }}>
                      <td style={td}><ItemLabel it={v.it} /></td>
                      <td style={num}>{fmt(v.max)}</td><td style={num}>{fmt(v.min)}</td><td style={num}>{fmt(v.onHand)}</td>
                      <td style={td}>{editable ? <input style={{ ...inp, width: 100 }} value={v.use_note} onChange={e => setE(v.id, 'use_note', e.target.value)} /> : (v.use_note || '—')}</td>
                      <td style={num}>
                        {editable ? <input style={{ ...inp, width: 80, textAlign: 'right' }} type="number" min="0" value={v.qty} onChange={e => setE(v.id, 'qty', e.target.value)} onPaste={onQtyPaste} /> : fmt(v.qty)}
                        {editable && v.sug != null && Number(v.qty) !== v.sug && (
                          <div><button className="pg-btn" style={{ height: 24, padding: '0 8px', fontSize: 11, marginTop: 3 }} onClick={() => setE(v.id, 'qty', String(v.sug))}>{tr('เสนอ')} {fmt(v.sug)}</button></div>)}
                      </td>
                      {bk?.confirmed_at && <td style={num}>{fmt(v.qty_confirmed)}{v.qty_confirmed != null && Number(v.qty_confirmed) !== Number(v.qty) && (
                        <div style={{ fontSize: 12, color: toneVar('warn'), maxWidth: 180, whiteSpace: 'normal' }}>{Number(v.qty_confirmed) === 0 ? tr('ตัดออก') : tr('ปรับลด')}{v.confirm_note ? ` — ${v.confirm_note}` : ''}</div>)}</td>}
                      <td style={num}>{fmt(v.st.after)}{v.st.flag === 'over_max' && <div><Chip tone="warn">{tr('เกิน MAX')}</Chip></div>}
                        {v.st.flag === 'under_min' && <div><Chip tone="bad">{tr('ยังต่ำกว่า MIN')}</Chip></div>}</td>
                      <td style={td}>{v.it.uom}</td>
                      <td style={num}>{v.price == null ? tr('ยังไม่มีราคา') : fmt(v.price)}</td>
                      <td style={num}>{fmt(v.value)}</td>
                      <td style={td}>
                        {v.st.flag === 'over_max' && (editable
                          ? <input style={{ ...inp, width: 160, borderColor: toneVar('warn') }} value={v.over_reason} onChange={e => setE(v.id, 'over_reason', e.target.value)} placeholder={tr('เหตุผลที่เกิน MAX (บังคับ)')} />
                          : <div style={{ fontSize: 12 }}>{tr('เหตุผลเกิน MAX:')} {v.over_reason || '—'}</div>)}
                        {editable ? <input style={{ ...inp, width: 160, marginTop: 3 }} value={v.remark} onChange={e => setE(v.id, 'remark', e.target.value)} /> : (v.remark || '')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
    </div>
  );
}

/* ── 📥 นำเข้า / 📤 ส่งออก ไฟล์ "Stock Usage" ── */
function ImportExport({ fullName, onDone }) {
  const fileRef = useRef(null);
  const [pv, setPv] = useState(null);           // ผลแกะไฟล์
  const [fileName, setFileName] = useState('');
  const [setOnHand, setSetOnHand] = useState(true);
  const [prog, setProg] = useState(null);       // { done, total }
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(null);     // ไฟล์ผิดช่อง → คีย์ของจุดที่ถูก

  const onFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setBusy(true); setPv(null); setWrong(null); setFileName(f.name);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer());
      const sheets = {};
      for (const n of wb.SheetNames) sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true });
      const r = buildStoreUsageImport(sheets);
      const other = r.ok ? null : whichImport(Object.entries(sheets).map(([name, rows]) => ({ name, rows })), 'store_usage');
      if (other) setWrong(other);
      else if (!r.ok) toast.error(`${tr('อ่านไฟล์ไม่ได้')}: ${r.reason === 'no_stock_sheet' ? tr('ไม่พบชีต "Stock Usage …" หรือ "ms_usage"') : r.reason === 'no_month_blocks' ? tr('ไม่พบป้ายรอบ "จองผ่านระบบ …"') : tr('ไม่พบแถวหัวคอลัมน์ Material/MAX/MIN')}`);
      else setPv(r);
    } catch (err) {
      toast.error(`${tr('อ่านไฟล์ไม่สำเร็จ')}: ${err?.message || err}`);
    }
    setBusy(false);
  };

  const run = async () => {
    if (!pv) return;
    if (!await askConfirm({ title: `${tr('นำเข้า')} ${fileName}`,
      message: `${tr('ทะเบียน')} ${pv.items.length} · ${tr('สต็อกแผนก')} ${pv.cc.length} · ${tr('ประวัติ')} ${pv.hist.length} · Store Hub ${pv.store.length}\n${setOnHand && (pv.kind !== 'master' || pv.hasOnHand)
        ? tr('⚠ ยอดคงเหลือในระบบจะถูกตั้งตามไฟล์ (ลง ledger เป็น "ตรวจนับ")') : tr('ไม่แตะยอดคงเหลือ — อัพเดทเฉพาะทะเบียน/MAX/MIN/ประวัติ')}`, okLabel: tr('นำเข้า') })) return;
    const strip = (rows) => rows.map(r => { const { on_hand, ...rest } = r; return setOnHand ? r : rest; });
    const jobs = [
      ...chunkRows(pv.items, 1000).map(p => ({ p_items: p })),
      ...chunkRows(strip(pv.cc), 1000).map(p => ({ p_cc: p })),
      ...chunkRows(pv.hist, 1000).map(p => ({ p_hist: p })),
      ...(setOnHand ? chunkRows(pv.store, 1000).map(p => ({ p_store: p })) : []),
    ];
    setBusy(true);
    const tot = { items: 0, cc_rows: 0, balances_set: 0, history: 0, store_set: 0 };
    for (let i = 0; i < jobs.length; i++) {
      setProg({ done: i, total: jobs.length });
      const res = await supabase.rpc('su_import', { p_items: [], p_cc: [], p_hist: [], p_store: [], ...jobs[i], p_note: `${tr('นำเข้าไฟล์')} ${fileName}` });
      if (!checkWrite(res, `${tr('นำเข้าชุดที่')} ${i + 1}/${jobs.length}`)) {
        toast.error(`${tr('หยุดที่ชุด')} ${i + 1}/${jobs.length} — ${tr('ชุดก่อนหน้าบันทึกไปแล้ว · แก้แล้วนำเข้าไฟล์เดิมซ้ำได้ (ทับค่าเดิม)')}`);
        setBusy(false); setProg(null); onDone?.(); return;
      }
      Object.keys(tot).forEach(k => { tot[k] += Number(res.data?.[k]) || 0; });
    }
    setBusy(false); setProg(null); setPv(null);
    toast.success(`${tr('นำเข้าแล้ว — ทะเบียน')} ${tot.items} · ${tr('สต็อกแผนก')} ${tot.cc_rows} (${tr('ตั้งยอด')} ${tot.balances_set}) · ${tr('ประวัติ')} ${tot.history} · Store Hub ${tot.store_set}`);
    onDone?.();
  };

  const exportXlsx = async () => {
    setBusy(true);
    try {
      const res = await fetchAllPages(() => supabase.from('su_cc_items').select(CC_ITEM_COLS));
      if (res.error) { toast.error(`${tr('โหลดข้อมูลส่งออกไม่สำเร็จ')}: ${res.error}`); setBusy(false); return; }
      const rows = res.rows.map(r => ({ dept_label: r.dept_label, mat_no: r.su_items?.mat_no, name: r.su_items?.name, uom: r.su_items?.uom,
        unit_price: r.su_items?.unit_price, max_qty: r.max_qty, min_qty: r.min_qty, cost_center: r.cost_center, on_hand: r.on_hand,
        status: stockStatus({ onHand: r.on_hand, max: r.max_qty, min: r.min_qty }) }))
        .sort((a, b) => String(a.dept_label || '').localeCompare(String(b.dept_label || ''), 'th') || String(a.mat_no).localeCompare(String(b.mat_no)));
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const ws = XLSX.utils.aoa_to_sheet(stockUsageAoa(rows));
      ws['!cols'] = [18, 12, 44, 8, 10, 6, 12, 9, 7, 7, 13, 10].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws, 'Stock Usage');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ['Stock Usage', `${tr('ส่งออก')} ${fmtTs(new Date())} ${tr('โดย')} ${fullName || '-'}`],
        ['คงเหลือ', 'ยอดที่ระบบคิด (รับจากสโตร์ − บันทึกใช้ ± ตรวจนับ)'],
        ['Status', 'เกิน MAX = Over · 0 = Short · ต่ำกว่า MIN = Risk · เท่ากับ MIN = Wait PR · นอกนั้น Normal'],
        ['ช่องว่าง', 'ยังไม่มีข้อมูล (ไม่ใช่ 0)'],
        ...(res.truncated ? [['⚠', 'ข้อมูลเกินเพดานการดึง — ไฟล์นี้ไม่ครบ']] : []),
      ]), 'คำอธิบาย');
      XLSX.writeFile(wb, xlsxDocName('xlsx_store_usage', 'stock_usage'));
    } catch (e) {
      toast.error(`${tr('ส่งออก Excel ไม่สำเร็จ')}: ${e?.message || e}`);
    }
    setBusy(false);
  };

  const iss = pv?.issues;
  const List = ({ title, rows, render, tone = 'warn' }) => rows?.length ? (
    <details style={{ fontSize: 13 }}>
      <summary style={{ cursor: 'pointer', color: toneVar(tone), fontWeight: 700 }}>{title} ({rows.length})</summary>
      <div style={{ maxHeight: 200, overflowY: 'auto', padding: '4px 0 4px 14px' }}>
        {rows.slice(0, 300).map((r, i) => <div key={i}>{render(r)}</div>)}
        {rows.length > 300 && <div style={{ color: 'var(--muted)' }}>{tr('… และอีก')} {rows.length - 300}</div>}
      </div>
    </details>) : null;

  const hosted = usePageTools([importTool('store_usage', () => fileRef.current?.click()), { key: 'export', label: 'ส่งออก Excel', onClick: () => exportXlsx(), disabled: busy }]);
  return (
    <div style={{ ...card, display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>{tr('ไฟล์ Stock Usage (Excel)')}</b>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onFile} />
        {!hosted && <ImportButton k="store_usage" busy={busy} onClick={() => fileRef.current?.click()} />}
        {!hosted && <BusyButton disabled={busy} onClick={exportXlsx}>{tr('ส่งออก Excel')}</BusyButton>}
        {prog && <span style={{ fontSize: 12 }}>{tr('กำลังนำเข้า')} {prog.done}/{prog.total}…</span>}
      </div>
      {!pv && <ImportInfo k="store_usage" />}
      {wrong && <WrongFileNote k={wrong} here="store_usage" />}
      {pv && (
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ fontSize: 13 }}>
            <b>{fileName}</b> · {tr('ชีต')} "{pv.sheetName}" · {pv.kind === 'master' ? tr('ไฟล์ทะเบียน MAX/MIN') : <>{tr('รอบ')} {pv.months[0]} → {pv.latestMonth}</>}
            <br />{tr('ทะเบียน')} {pv.items.length} · {tr('สต็อกแผนก')} {pv.cc.length} {tr('แถว')} ({new Set(pv.cc.map(c => c.cc)).size} CC){pv.kind !== 'master' && <> · {tr('ประวัติรายเดือน')} {pv.hist.length} · Store Hub {pv.store.length}</>}
            <br /><span style={{ color: 'var(--muted)' }}>{pv.kind === 'master'
              ? `${pv.hasOnHand ? tr('มียอดคงเหลือ (current) ในไฟล์') : tr('ไฟล์ไม่มียอดคงเหลือ (current ว่าง) — ไม่แตะยอดคงเหลือในระบบ')} · ${tr('รายการที่อยู่ในระบบแต่ไม่อยู่ในไฟล์ = คงไว้ ไม่ลบ')}`
              : `${tr('ยอดคงเหลือตั้งต้น = "คงเหลือ" ต้นเดือนถัดจากรอบล่าสุด')} (${addMonthsKey(pv.latestMonth, 1)})`} · {tr('ไม่นำเข้าชีต:')} {pv.skippedSheets.join(', ') || '—'}</span>
          </div>
          <List title={tr('คงเหลือติดลบในไฟล์ → ลงเป็น 0 (ต้องตรวจนับ)')} rows={iss.negative} render={r => `CC ${r.cc} · ${r.mat_no} ${r.name || ''} · ${tr('ไฟล์')} ${fmt(r.value)}`} tone="bad" />
          <List title={tr('CC + Material ซ้ำหลายแถว → รวมเป็นแถวเดียว (คงเหลือบวกกัน · MAX/MIN ใช้ค่าสูงกว่า)')} rows={iss.merged} render={r => `CC ${r.cc} · ${r.mat_no} · ${tr('แถว')} ${r.lines.join(', ')} · ${r.depts.join(' / ')}`} />
          <List title={tr('ราคาไม่ตรงกันระหว่างแถว → ใช้ราคาแถวแรก')} rows={iss.priceConflict} render={r => `${r.mat_no} ${r.name} · ${tr('ใช้')} ${fmt(r.kept)} (${tr('อีกแถว')} ${fmt(r.other)})`} />
          <List title={tr('Store Hub นับเป็นแพ็ค → แปลงเป็นชิ้น')} rows={iss.hubConverted} render={r => `${r.mat_no} ${r.name} · ${fmt(r.packs)} × ${fmt(r.factor)} = ${fmt(r.qty)} ${r.uom}`} tone="none" />
          <List title={tr('Store Hub ไม่มียอด → ข้าม (ไม่เดา 0)')} rows={iss.hubNoQty} render={r => `${r.mat_no} ${r.name}`} />
          <List title={tr('ไม่มี Cost Center → ข้าม')} rows={iss.noCc} render={r => `${tr('แถว')} ${r.line} · ${r.mat_no} · ${r.dept}`} tone="bad" />
          <List title={tr('MIN มากกว่า MAX → นำเข้าตามไฟล์ (ควรแก้ในไฟล์)')} rows={iss.minOverMax} render={r => `CC ${r.cc} · ${r.mat_no} ${r.name || ''} · MIN ${fmt(r.min)} / MAX ${fmt(r.max)}`} />
          {(pv.kind !== 'master' || pv.hasOnHand) && (
            <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={setOnHand} onChange={e => setSetOnHand(e.target.checked)} />
              {tr('ตั้งยอดคงเหลือ (แผนก + Store Hub) ตามไฟล์ — ใช้ตอนเริ่มระบบ/เทียบกับไฟล์ · หลังเริ่มใช้ระบบจริงให้เอาติ๊กออก')}
            </label>)}
          <div style={{ display: 'flex', gap: 8 }}>
            <BusyButton variant="primary" disabled={busy} onClick={run}>{tr('ยืนยันนำเข้า')}</BusyButton>
            <button className="pg-btn" disabled={busy} onClick={() => setPv(null)}>{tr('ยกเลิก')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
