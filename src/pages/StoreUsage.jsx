/* ══ 📦 Store Usage — วัสดุสิ้นเปลือง + PPE ราย Cost Center (`/store-usage` · เฟส ① · 2026-12-04 คำสั่ง user) ══
   แผนกถือของเองตาม MAX/MIN · ยอดคงเหลือ = ระบบคิด (รับจากสโตร์ − บันทึกใช้ ± ตรวจนับ) · ตัดค่าใช้จ่ายตาม CC
   ส่วน Edit Data (?tab=edit&sec=) — โครงแบบหน้ากิจกรรม Dashboard · Edit Data · History · Setting (06/12 · ดูหัวคอมเมนต์ของ StoreUsage())
     stock    สต็อกแผนก — สถานะ Over/Short/Risk/Wait PR/Normal (สูตรเดียวกับไฟล์สโตร์ `stockStatus`) · บันทึกใช้ · ตรวจนับ (MAX/MIN ย้ายไป Setting 06/12)
     booking  ใบจอง Asset Usage รายเดือน (จอง 1–7 ของเดือน → ของเข้าเดือนหน้า) → เซ็น 3 ขั้นผ่าน e-Workflow `su_booking`
     request  ใบขอเบิกรายครั้ง (นอกใบจอง) → หัวหน้าอนุมัติ (`su_request`) → สโตร์จ่าย
     store    ฝั่งสโตร์ — 📥 นำเข้าไฟล์ "Stock Usage" · 📤 ส่งออก · เลข SAP Reserv. · จ่ายของตามใบ · รวมยอดจองทั้งเดือน
   🔒 ด่านจริงอยู่ฝั่ง DB (RLS `su_can_write_cc` + RPC `su_move`/`su_submit_*`/`su_issue_*`/`su_import`) — จอแค่ซ่อนปุ่ม + บอกเหตุผล
   สูตร: src/utils/storeUsage.js · ตัวแกะไฟล์: src/utils/storeUsageImport.js · 📄 docs/modules/store-usage.md
   ═══════════════════════════════════════════════════════════════════════════════════════════════════════ */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { UserContext } from '../App';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import SearchInput from '../components/SearchInput';
import CostCenterSelect from '../components/CostCenterSelect';
import KpiTile from '../components/KpiTile';
import NoticeBar from '../components/NoticeBar';
import { ALL } from '../utils/filterLabels';
import { toast } from '../components/Toast';
import useTabParam from '../utils/useTabParam';
import { can } from '../utils/permissions';
import { canWriteScope, ccBlockText } from '../utils/ccScope';
import { checkWrite, checkWriteRows } from '../utils/dbWrite';
import { askConfirm } from '../utils/askConfirm';
import { notifyEvent } from '../utils/notifyEvent';
import { toneVar, toneDim } from '../utils/statusTone';
import { fetchAllPages } from '../utils/fetchByIds';
import { loadDocForms } from '../utils/docForms';
import { xlsxDocName } from '../utils/csvDoc';
import { getWorkDate } from '../utils/workDate';
import { dateLocale, tr } from '../utils/i18n';
import {
  bookingWindow, isLateBooking, addMonthsKey, topUpQty, usageLineState, budgetState, lineValue, stockStatus,
} from '../utils/storeUsage';
import { buildStoreUsageImport, chunkRows, stockUsageAoa } from '../utils/storeUsageImport';
import { ImportButton, ImportInfo, WrongFileNote } from '../components/ImportKit';
import { whichImport } from '../utils/importRegistry';
import { useNavSubItems } from '../utils/navSubItems';
import { STORE_USAGE_TABS } from '../utils/navSubTabs';
import useSuMembers, { memberRights, useAllSuMembers, useMyUid } from './storeUsage/useSuMembers';
import { BudgetSetting, ItemsSetting, MembersSetting, MinMaxSetting } from './storeUsage/setting';
import { DocHistory, TxnHistory } from './storeUsage/history';

/* 🎨 หน้าตาตาม UI-CONVENTIONS §6.35 / UI-STANDARD (04/12 · user "ux/ui ไม่เหมือนหน้าอื่น"):
   การ์ดตัวเลข = <KpiTile> · แถบแจ้ง = <NoticeBar> · ปุ่ม = .pg-btn (ไม่มี emoji) · ชิปสถานะ = พื้น -dim แบบ /line-stock ·
   ชื่อรายการมาก่อนเลข MAT · ไม่เลือก CC = เห็นภาพรวมทุก CC ก่อน (กดแถวเพื่อลงไปที่ CC) */
/* ป้ายไทย · ชื่อในวงเล็บ = คำในไฟล์ Stock Usage ของสโตร์ (สูตรเดียวกัน `stockStatus`) */
const ST_META = {
  over: { label: 'เกิน MAX', file: 'Over', tone: 'warn' }, short: { label: 'หมด', file: 'Short', tone: 'bad' },
  risk: { label: 'ต่ำกว่า MIN', file: 'Risk', tone: 'bad' }, wait_pr: { label: 'ถึง MIN รอ PR', file: 'Wait PR', tone: 'warn' },
  normal: { label: 'ปกติ', file: 'Normal', tone: 'good' },
};
const DOC_ST = {
  draft: { label: 'ร่าง', tone: 'none' }, in_review: { label: 'รอเซ็น', tone: 'warn' }, approved: { label: 'อนุมัติแล้ว', tone: 'good' },
  rejected: { label: 'ตีกลับ', tone: 'bad' }, issued: { label: 'จ่ายของแล้ว', tone: 'good' },
};
const CC_ITEM_COLS = 'id, cost_center, item_id, max_qty, min_qty, on_hand, dept_label, su_items(mat_no, name, uom, unit_price, kind, pack_qty, order_rule)';
const AVG_MONTHS = 6;

const inp = { padding: '6px 9px', borderRadius: 8, border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 13 };
const card = { border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)', padding: 14 };
const th = { textAlign: 'left', padding: '7px 8px', fontSize: 12, color: 'var(--muted)', fontWeight: 800, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const td = { padding: '6px 8px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'top' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const fmt = (n, d = 2) => (n == null || n === '' || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
const fmtTs = (ts) => (ts ? new Date(ts).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' }) : '—');

/* ชิปสถานะ = พื้น -dim + ตัวสี (หน้าตาเดียวกับชิปสถานะใน /line-stock) */
function Chip({ tone = 'none', children, title }) {
  return <span title={title} style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)', background: toneDim(tone), color: toneVar(tone), whiteSpace: 'nowrap' }}>{children}</span>;
}
/* แถบแจ้ง = ของกลาง NoticeBar · 'none'/'good' ของหน้านี้ → info/ok */
const NB_TONE = { none: 'info', good: 'ok', warn: 'warn', bad: 'bad' };
const Notice = ({ tone = 'warn', children }) => <NoticeBar tone={NB_TONE[tone] || tone} style={{ marginBottom: 0 }}>{children}</NoticeBar>;
const StatusChip = ({ st }) => (st ? <Chip tone={ST_META[st].tone} title={`${tr('ในไฟล์สโตร์:')} ${ST_META[st].file}`}>{tr(ST_META[st].label)}</Chip> : <span style={{ color: 'var(--muted)', fontSize: 12 }}>—</span>);
const DocChip = ({ st }) => <Chip tone={DOC_ST[st]?.tone}>{tr(DOC_ST[st]?.label || st)}</Chip>;
/* ชื่อรายการมาก่อน · เลข MAT ตามหลัง (mono · มีคำว่า MAT นำ) — ลำดับเดียวกับ <MatLabel> ทั้งระบบ */
const ItemLabel = ({ it, sub }) => (
  <div>
    <div style={{ fontWeight: 600 }}>{it?.name || '—'}</div>
    <div style={{ fontSize: 11, color: 'var(--muted)' }}><span style={{ fontFamily: 'var(--font-mono, monospace)' }}>MAT {it?.mat_no || '—'}</span>{sub ? <> · {sub}</> : null}</div>
  </div>
);
const KpiRow = ({ children }) => <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>{children}</div>;
const byName = (a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), 'th');

/** ส่งแจ้งเตือนตามที่ RPC คืน (ผู้รับแคบ = คนที่ต้องเซ็นขั้นนั้น) */
function fireNotify(data) {
  for (const n of data?.notify || []) {
    const users = (n.users || []).filter(Boolean);
    if (users.length) notifyEvent({ event: n.event, lines: [n.text], extra_user_ids: users.slice(0, 20), ref_table: 'wf_instances', ref_id: data.id });
  }
}

/* ═════════════ หน้า ═════════════
   06/12 (คำสั่ง user "มันจะต้องคล้ายกิจกรรม"): ส่วน Dashboard · Edit Data · History · Setting สลับที่ Sub Bar (`?tab=` · ทะเบียน
   `STORE_USAGE_TABS` ใน utils/navSubTabs.js) · Detail Bar = ส่วนย่อย (`?sec=`) · Tool Bar = รีเฟรช · ค้นหา (🔍 พิมพ์ลงช่องซ่อน data-tool-search)
   · ลิงก์เดิม `?tab=stock|booking|request|store` = เด้งเข้า Edit Data ส่วนนั้น (replace) */
const SECTIONS = {
  dashboard: [{ key: 'stock', label: 'สถานะสต็อก' }, { key: 'booking', label: 'ใบจอง' }, { key: 'request', label: 'ใบขอเบิก' }],
  edit: [{ key: 'stock', label: 'สต็อกแผนก' }, { key: 'booking', label: 'ใบจอง' }, { key: 'request', label: 'ใบขอเบิก' }, { key: 'store', label: 'สโตร์', store: true }],
  history: [{ key: 'txns', label: 'เบิก-จ่าย' }, { key: 'docs', label: 'ใบที่จบแล้ว' }],
  setting: [{ key: 'items', label: 'วัสดุ + รูป' }, { key: 'minmax', label: 'MAX/MIN' }, { key: 'members', label: 'ผู้เบิก' }, { key: 'budget', label: 'งบ CC' }],
};
const OLD_TABS = ['stock', 'booking', 'request', 'store'];
const pageCard = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };

export default function StoreUsage() {
  const { pathname } = useLocation();
  const [sp, setSp] = useSearchParams();
  const { role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits, fullName } = useContext(UserContext);
  const ctx = useMemo(() => ({ role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits }),
    [role, homeSection, mySections, allUnits, respCostCenters, scopeIdx, writeUnits]);
  const [tab, setTab] = useTabParam(STORE_USAGE_TABS.map(t => t.key), STORE_USAGE_TABS[0].key);
  const isStore = can('su', 'store', role);
  const canBook = can('su', 'book', role);
  const canBudget = can('su', 'budget', role);
  const canSetting = can('su', 'setting', role);
  const respKey = (respCostCenters || []).join(',');
  const [cc, setCc] = useState(() => (respCostCenters || [])[0] || '');

  /* ลิงก์เดิม (?tab=stock …) → Edit Data ส่วนเดิม */
  const rawTab = sp.get('tab');
  useEffect(() => {
    if (!OLD_TABS.includes(rawTab)) return;
    const next = new URLSearchParams(sp);
    next.set('tab', 'edit'); next.set('sec', rawTab);
    setSp(next, { replace: true });
  }, [rawTab, sp, setSp]);

  const sections = useMemo(() => (SECTIONS[tab] || []).filter(s => !s.store || isStore).map(s => ({ key: s.key, label: tr(s.label) })), [tab, isStore]);
  useNavSubItems(pathname, tab, 'sec', sections, { all: false });
  const sec = sections.find(s => s.key === sp.get('sec'))?.key || sections[0]?.key || null;
  const goSec = (t, s, nextCc) => {
    const next = new URLSearchParams(sp);
    next.set('tab', t); next.set('sec', s);
    setSp(next);
    if (nextCc !== undefined) setCc(nextCc);
  };

  useEffect(() => { if (!cc && respKey) setCc(respKey.split(',')[0]); }, [respKey, cc]);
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

  /* 👥 รายชื่อราย CC (ผู้เบิก/Admin) — ตรรกะเดียวกับ su_can_request / su_can_minmax ฝั่ง DB */
  const [tick, setTick] = useState(0);
  const [memTick, setMemTick] = useState(0);
  const uid = useMyUid();
  const members = useSuMembers(cc, `${tick}|${memTick}`);
  const rights = useMemo(() => memberRights(members.rows, uid), [members.rows, uid]);
  const reqBlock = !rights.canRequest ? `${tr('คุณไม่อยู่ในรายชื่อผู้เบิกของ CC')} ${cc} — ${tr('ให้ Admin ของ CC เพิ่มชื่อที่ Setting › ผู้เบิก')}` : '';
  const canReq = canBook && ccRes.ok && rights.canRequest;
  const reqBlockText = (what) => (!canBook ? `${tr('คุณไม่มีสิทธิ์')}${what} (su:book)` : ccBlock || reqBlock);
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
  const reports = tab === 'history' || (tab === 'setting' && sec !== 'members');
  const refresh = () => {
    askedRefresh.current = reports;
    setTick(t => t + 1);
    if (!reports) toast.success(tr('รีเฟรชข้อมูลแล้ว'));
  };
  const tools = [{ key: 'refresh', label: 'รีเฟรช', onClick: refresh }];

  const [q, setQ] = useState('');
  const [stF, setStF] = useState('');
  const [month, setMonth] = useState(() => bookingWindow(getWorkDate())?.month || getWorkDate().slice(0, 7));
  const [hMonth, setHMonth] = useState(() => getWorkDate().slice(0, 7));

  const needCc = tab === 'edit' ? sec !== 'store' : tab === 'history' || (tab === 'setting' && sec !== 'items');
  const ccRequired = tab === 'setting' && sec === 'budget';
  const showMonth = (tab === 'edit' && (sec === 'booking' || sec === 'store')) || (tab === 'dashboard' && sec === 'booking');
  const showStatus = (tab === 'edit' || tab === 'dashboard') && sec === 'stock';
  const controls = (needCc || showMonth || showStatus || tab === 'history') && (
    <div className="filter-bar" style={{ marginBottom: 0 }}>
      {needCc && (
        <>
          <span className="filter-label">{tr('Cost Center')}</span>
          <div style={{ minWidth: 280 }}><CostCenterSelect value={cc} onChange={({ code }) => setCc(code || '')} placeholder={ccRequired ? tr('เลือก Cost Center') : tr('ทุก Cost Center — พิมพ์รหัส/ชื่อเพื่อเลือก')} /></div>
          {cc && !ccRequired && <button type="button" className="pg-btn" onClick={() => setCc('')}>{tr('ดูทุก Cost Center')}</button>}
        </>
      )}
      {showMonth && (
        <>
          <span className="filter-label">{sec === 'store' ? tr('ใบจองของเดือน') : tr('จองของเดือน')}</span>
          <input type="month" value={month} onChange={e => setMonth(e.target.value)} aria-label={tr('เดือน')} />
        </>
      )}
      {tab === 'history' && (
        <>
          <span className="filter-label">{tr('เดือน')}</span>
          <input type="month" value={hMonth} onChange={e => setHMonth(e.target.value)} aria-label={tr('เดือน')} />
        </>
      )}
      {showStatus && (
        <select value={stF} onChange={e => setStF(e.target.value)} aria-label={tr('สถานะ')}>
          <option value="">{ALL.status}</option>
          {Object.keys(ST_META).map(k => <option key={k} value={k}>{tr(ST_META[k].label)}</option>)}
        </select>
      )}
      {cc && needCc && members.err && <span style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('อ่านรายชื่อผู้เบิกไม่ได้ — ระบบฝั่งฐานข้อมูลยังตัดสินสิทธิ์ตามปกติ')}</span>}
    </div>
  );

  return (
    <Page top="flush">
      <PageHeader layout="std" icon="📦" title="Store Usage" tabs={STORE_USAGE_TABS} tab={tab} onTab={setTab} tools={tools} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={tab === 'dashboard' ? { display: 'flex', flexDirection: 'column', gap: 12 } : pageCard}>
        {controls}
        <div key={tick} style={{ display: 'contents' }}>
          {tab === 'dashboard' && sec === 'stock' && <StockOverview stF={stF} onPick={(c) => goSec('edit', 'stock', c)} />}
          {tab === 'dashboard' && sec === 'booking' && <DocOverview kind="booking" month={month} onPick={(c) => goSec('edit', 'booking', c)} />}
          {tab === 'dashboard' && sec === 'request' && <DocOverview kind="request" onPick={(c) => goSec('edit', 'request', c)} />}

          {tab === 'edit' && sec === 'stock' && (cc
            ? <StockTab cc={cc} q={q} stF={stF} setStF={setStF} canWrite={canBook && ccRes.ok} block={canBook ? ccBlock : tr('คุณไม่มีสิทธิ์บันทึกของแผนก (su:book)')} />
            : <StockOverview stF={stF} onPick={setCc} />)}
          {tab === 'edit' && sec === 'booking' && (cc
            ? <BookingTab cc={cc} month={month} canWrite={canReq} canBudget={canBudget && ccRes.ok}
              block={reqBlockText(tr('จอง'))} homeSection={homeSection} fullName={fullName} />
            : <DocOverview kind="booking" month={month} onPick={setCc} />)}
          {tab === 'edit' && sec === 'request' && (cc
            ? <RequestTab cc={cc} canWrite={canReq} block={reqBlockText(tr('ขอเบิก'))} homeSection={homeSection} fullName={fullName} />
            : <DocOverview kind="request" onPick={setCc} />)}
          {tab === 'edit' && sec === 'store' && (isStore ? <StoreTab fullName={fullName} month={month} /> : <Notice tone="bad">{tr('ส่วนนี้สำหรับสโตร์ (สิทธิ์ su:store)')}</Notice>)}

          {tab === 'history' && sec === 'txns' && <TxnHistory cc={cc} month={hMonth} tick={tick} q={q} onLoaded={doneRefresh} />}
          {tab === 'history' && sec === 'docs' && <DocHistory cc={cc} month={hMonth} tick={tick} q={q} onLoaded={doneRefresh} />}

          {tab === 'setting' && sec === 'items' && <ItemsSetting isStore={isStore} tick={tick} q={q} onLoaded={doneRefresh} />}
          {tab === 'setting' && sec === 'minmax' && <MinMaxSetting cc={cc} canRow={canRow} tick={tick} q={q} onLoaded={doneRefresh} />}
          {tab === 'setting' && sec === 'members' && <MembersSetting cc={cc} all={allMembers} canSetting={canSetting} uid={uid} onChanged={() => setMemTick(x => x + 1)} />}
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

/* ═════════════ 🏭 ภาพรวมทุก CC (ยังไม่เลือก CC) — เห็นทั้งโรงงานก่อน แล้วกดแถวลงไปที่ CC ═════════════ */
function StockOverview({ stF, onPick }) {
  const [state, setState] = useState({ rows: null, err: '' });
  useEffect(() => {
    let alive = true;
    (async () => {
      const res = await fetchAllPages(() => supabase.from('su_cc_items').select('cost_center, dept_label, on_hand, max_qty, min_qty, su_items(unit_price)'));
      if (!alive) return;
      setState({ rows: res.error ? [] : (res.rows || res.data || []), err: res.error ? String(res.error) : '' });
    })();
    return () => { alive = false; };
  }, []);
  const byCc = useMemo(() => {
    const m = {};
    for (const r of state.rows || []) {
      const a = m[r.cost_center] || (m[r.cost_center] = { cc: r.cost_center, dept: r.dept_label || '', items: 0, st: {}, value: 0, noPrice: 0 });
      const st = stockStatus({ onHand: r.on_hand, max: r.max_qty, min: r.min_qty });
      a.items += 1; if (st) a.st[st] = (a.st[st] || 0) + 1;
      const p = r.su_items?.unit_price;
      if (p == null) a.noPrice += 1; else a.value += p * (Number(r.on_hand) || 0);
    }
    return Object.values(m).sort((x, y) => ((y.st.short || 0) + (y.st.risk || 0)) - ((x.st.short || 0) + (x.st.risk || 0)) || String(x.cc).localeCompare(String(y.cc)));
  }, [state.rows]);
  const tot = byCc.reduce((t, a) => ({ items: t.items + a.items, short: t.short + (a.st.short || 0), risk: t.risk + (a.st.risk || 0), over: t.over + (a.st.over || 0), value: t.value + a.value, noPrice: t.noPrice + a.noPrice }),
    { items: 0, short: 0, risk: 0, over: 0, value: 0, noPrice: 0 });
  const shown = stF ? byCc.filter(a => a.st[stF]) : byCc;
  const loading = state.rows === null;
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {state.err && <Notice tone="bad">{tr('โหลดสต็อกไม่สำเร็จ:')} {state.err}</Notice>}
      <KpiRow>
        <KpiTile label={tr('Cost Center ที่มีสต็อก')} value={loading ? null : byCc.length} unit="CC" note={loading ? tr('กำลังโหลด…') : `${fmt(tot.items, 0)} ${tr('รายการ')}`} />
        <KpiTile label={tr('หมด')} value={loading ? null : tot.short} unit={tr('รายการ')} note={tr('คงเหลือ = 0')} tone={tot.short ? 'bad' : undefined} />
        <KpiTile label={tr('ต่ำกว่า MIN')} value={loading ? null : tot.risk} unit={tr('รายการ')} note={tr('ควรจอง/ขอเบิก')} tone={tot.risk ? 'bad' : undefined} />
        <KpiTile label={tr('เกิน MAX')} value={loading ? null : tot.over} unit={tr('รายการ')} note={tr('ของล้นแผนก')} tone={tot.over ? 'warn' : undefined} />
        <KpiTile label={tr('มูลค่าคงเหลือ')} value={loading ? null : fmt(tot.value, 0)} unit={tr('บาท')} note={tot.noPrice ? `${fmt(tot.noPrice, 0)} ${tr('รายการยังไม่มีราคา (ไม่นับ)')}` : ' '} tone={tot.noPrice ? 'warn' : undefined} />
      </KpiRow>
      {loading ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : !byCc.length ? <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีสต็อกของ CC ไหนเลย — สโตร์นำเข้าไฟล์ "Stock Usage" ที่แท็บ สโตร์')}</div>
        : (
          <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
            <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--muted)' }}>
              {tr('กดแถวเพื่อดู/บันทึกของ CC นั้น')}{shown.length < byCc.length ? ` · ${tr('แสดง')} ${shown.length} ${tr('จาก')} ${byCc.length} CC (${tr('ตัวกรองสถานะซ่อนที่เหลือ')})` : ''}
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>Cost Center</th><th style={{ ...th, textAlign: 'right' }}>{tr('รายการ')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('หมด')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('ต่ำกว่า MIN')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('เกิน MAX')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('มูลค่าคงเหลือ')}</th>
              </tr></thead>
              <tbody>{shown.map(a => (
                <tr key={a.cc} onClick={() => onPick(a.cc)} style={{ cursor: 'pointer' }}>
                  <td style={td}><div style={{ fontWeight: 600 }}>{a.cc}</div>{a.dept && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{a.dept}</div>}</td>
                  <td style={num}>{fmt(a.items, 0)}</td>
                  <td style={num}>{a.st.short ? <Chip tone="bad">{a.st.short}</Chip> : '—'}</td>
                  <td style={num}>{a.st.risk ? <Chip tone="bad">{a.st.risk}</Chip> : '—'}</td>
                  <td style={num}>{a.st.over ? <Chip tone="warn">{a.st.over}</Chip> : '—'}</td>
                  <td style={num}>{fmt(a.value, 0)}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
    </div>
  );
}

/* ใบจอง/ใบขอเบิก ของทุก CC — เดือนนี้ (ใบจอง) / 50 ใบล่าสุด (ใบขอเบิก) */
function DocOverview({ kind, month, onPick }) {
  const [state, setState] = useState({ rows: null, err: '' });
  useEffect(() => {
    let alive = true;
    setState({ rows: null, err: '' });
    const qy = kind === 'booking'
      ? supabase.from('su_bookings').select('id, cost_center, month, status, created_by_name, updated_at').eq('month', month).order('cost_center').limit(1000)
      : supabase.from('su_requests').select('id, cost_center, status, reason, created_by_name, created_at').order('created_at', { ascending: false }).limit(50);
    qy.then(({ data, error }) => { if (alive) setState({ rows: data || [], err: error ? error.message : '' }); });
    return () => { alive = false; };
  }, [kind, month]);
  const rows = state.rows || [];
  const cnt = (s) => rows.filter(r => r.status === s).length;
  const loading = state.rows === null;
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {state.err && <Notice tone="bad">{tr('โหลดใบไม่สำเร็จ:')} {state.err}</Notice>}
      <KpiRow>
        <KpiTile label={kind === 'booking' ? tr('ใบจองเดือนนี้') : tr('ใบขอเบิกล่าสุด')} value={loading ? null : rows.length} unit={tr('ใบ')} note={kind === 'booking' ? `${tr('ยังเป็นร่าง')} ${cnt('draft')}` : tr('50 ใบล่าสุด')} />
        <KpiTile label={tr('รอเซ็น')} value={loading ? null : cnt('in_review')} unit={tr('ใบ')} note=" " tone={cnt('in_review') ? 'warn' : undefined} />
        <KpiTile label={tr('อนุมัติแล้ว รอสโตร์จ่าย')} value={loading ? null : cnt('approved')} unit={tr('ใบ')} note=" " tone={cnt('approved') ? 'warn' : undefined} />
        <KpiTile label={tr('ตีกลับ')} value={loading ? null : cnt('rejected')} unit={tr('ใบ')} note=" " tone={cnt('rejected') ? 'bad' : undefined} />
      </KpiRow>
      {loading ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : !rows.length ? <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{kind === 'booking' ? tr('ยังไม่มีใบจองของเดือนนี้ — เลือก Cost Center ด้านบนเพื่อสร้างใบจอง') : tr('ยังไม่มีใบขอเบิก — เลือก Cost Center ด้านบนเพื่อขอเบิก')}</div>
        : (
          <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
            <div style={{ padding: '8px 12px', fontSize: 12, color: 'var(--muted)' }}>{tr('กดแถวเพื่อเปิดใบของ CC นั้น')}</div>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>Cost Center</th><th style={th}>{kind === 'booking' ? tr('ผู้จอง') : tr('ผู้ขอ')}</th>
                {kind === 'request' && <th style={th}>{tr('เหตุผล')}</th>}
                <th style={th}>{tr('สถานะ')}</th><th style={th}>{tr('อัปเดตล่าสุด')}</th>
              </tr></thead>
              <tbody>{rows.map(r => (
                <tr key={r.id} onClick={() => onPick(r.cost_center)} style={{ cursor: 'pointer' }}>
                  <td style={{ ...td, fontWeight: 600 }}>{r.cost_center || '—'}</td><td style={td}>{r.created_by_name || '—'}</td>
                  {kind === 'request' && <td style={td}>{r.reason || '—'}</td>}
                  <td style={td}><DocChip st={r.status} /></td><td style={td}>{fmtTs(r.updated_at || r.created_at)}</td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
    </div>
  );
}

/* ═════════════ 📦 สต็อกแผนก ═════════════ */
function StockTab({ cc, q, stF, setStF, canWrite, block }) {
  const [tick, setTick] = useState(0);
  const { rows, err, avg, histErr, hasHist } = useCcStock(cc, tick);
  const [sel, setSel] = useState(null);
  const [qty, setQty] = useState('');
  const [busy, setBusy] = useState(false);

  const enriched = useMemo(() => (rows || []).map(r => ({ ...r, it: r.su_items || {}, status: stockStatus({ onHand: r.on_hand, max: r.max_qty, min: r.min_qty }) })), [rows]);
  const counts = useMemo(() => enriched.reduce((m, r) => { m[r.status] = (m[r.status] || 0) + 1; return m; }, {}), [enriched]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return enriched.filter(r => (!stF || r.status === stF) && (!s || `${r.it.mat_no} ${r.it.name}`.toLowerCase().includes(s)))
      .sort((a, b) => String(a.it.name).localeCompare(String(b.it.name), 'th'));
  }, [enriched, q, stF]);
  const totalVal = enriched.reduce((s, r) => s + (r.it.unit_price != null ? r.it.unit_price * r.on_hand : 0), 0);
  const noPrice = enriched.filter(r => r.it.unit_price == null).length;
  const pick = (r) => { setSel(r); setQty(''); };

  const move = async (kind) => {
    const n = Number(qty);
    if (qty === '' || !Number.isFinite(n) || n < 0 || (kind === 'use' && n === 0)) { toast.error(tr('ใส่จำนวนให้ถูกต้องก่อน')); return; }
    if (kind === 'count_cc' && !await askConfirm({ title: `${tr('ตั้งยอดนับจริง')} ${sel.it.mat_no}`,
      message: `${tr('คงเหลือในระบบ')} ${fmt(sel.on_hand)} → ${tr('นับได้')} ${fmt(n)} ${sel.it.uom || ''} (CC ${cc})`, okLabel: tr('บันทึกยอดนับ') })) return;
    setBusy(true);
    const res = await supabase.rpc('su_move', { p_kind: kind, p_item: sel.item_id, p_qty: n, p_cc: cc, p_note: kind === 'use' ? tr('บันทึกใช้') : tr('ตรวจนับแผนก') });
    setBusy(false);
    if (!checkWrite(res, kind === 'use' ? tr('บันทึกใช้') : tr('ตรวจนับ'))) return;
    toast.success(`${tr('บันทึกแล้ว — คงเหลือ')} ${fmt(res.data?.cc_bal)} ${sel.it.uom || ''}`);
    setSel(null); setTick(x => x + 1);
  };

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {!canWrite && block && <Notice tone="none">{block}</Notice>}
      {err && <Notice tone="bad">{tr('โหลดสต็อกไม่สำเร็จ:')} {err}</Notice>}
      {histErr && <Notice tone="warn">{tr('โหลดประวัติการใช้ไม่สำเร็จ — คอลัมน์ "ใช้เฉลี่ย" ว่าง:')} {histErr}</Notice>}
      <KpiRow>
        <KpiTile label={tr('รายการในสต็อก')} value={rows === null ? null : enriched.length} unit={tr('รายการ')} note={`CC ${cc}`} />
        <KpiTile label={tr('หมด')} value={rows === null ? null : (counts.short || 0)} unit={tr('รายการ')} note={tr('คงเหลือ = 0')} tone={counts.short ? 'bad' : undefined}
          onClick={() => setStF(stF === 'short' ? '' : 'short')} title={tr('กดเพื่อกรอง')} />
        <KpiTile label={tr('ต่ำกว่า MIN')} value={rows === null ? null : (counts.risk || 0)} unit={tr('รายการ')} note={`${tr('ถึง MIN รอ PR')} ${counts.wait_pr || 0}`} tone={counts.risk ? 'bad' : undefined}
          onClick={() => setStF(stF === 'risk' ? '' : 'risk')} title={tr('กดเพื่อกรอง')} />
        <KpiTile label={tr('เกิน MAX')} value={rows === null ? null : (counts.over || 0)} unit={tr('รายการ')} note={tr('ของล้นแผนก')} tone={counts.over ? 'warn' : undefined}
          onClick={() => setStF(stF === 'over' ? '' : 'over')} title={tr('กดเพื่อกรอง')} />
        <KpiTile label={tr('มูลค่าคงเหลือ')} value={rows === null ? null : fmt(totalVal, 0)} unit={tr('บาท')} note={noPrice ? `${noPrice} ${tr('รายการยังไม่มีราคา (ไม่นับ)')}` : ' '} tone={noPrice ? 'warn' : undefined} />
      </KpiRow>

      {sel && (
        <div style={{ ...card, display: 'grid', gap: 10 }}>
          <div style={{ fontWeight: 800 }}>{sel.it.name} · <span style={{ fontFamily: 'var(--font-mono, monospace)', fontWeight: 600 }}>MAT {sel.it.mat_no}</span> <span style={{ color: 'var(--muted)', fontWeight: 600 }}>({tr('คงเหลือ')} {fmt(sel.on_hand)} {sel.it.uom})</span></div>
          {canWrite ? (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <input style={{ ...inp, width: 110 }} type="number" min="0" value={qty} onChange={e => setQty(e.target.value)} placeholder={tr('จำนวน')} />
              <button className="pg-btn primary" disabled={busy} onClick={() => move('use')}>{tr('บันทึกใช้')}</button>
              <button className="pg-btn" disabled={busy} onClick={() => move('count_cc')}>{tr('ตั้งยอดนับจริง')}</button>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('แก้ MAX/MIN ที่ Setting › MAX/MIN')}</span>
              <button className="pg-btn" onClick={() => setSel(null)}>{tr('ปิด')}</button>
            </div>
          ) : <div style={{ fontSize: 13, color: 'var(--muted)' }}>{block}</div>}
        </div>
      )}

      {rows === null ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : !enriched.length ? <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{tr('CC นี้ยังไม่มีรายการในสต็อก — สโตร์นำเข้าไฟล์ "Stock Usage" ที่แท็บ สโตร์ หรือรับของตามใบจอง')}</div>
        : (
          <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
            {shown.length < enriched.length && <div style={{ padding: '6px 10px', fontSize: 12, color: 'var(--muted)' }}>{tr('แสดง')} {shown.length} {tr('จาก')} {enriched.length} {tr('รายการ (ตัวกรอง/คำค้นซ่อนที่เหลือ)')}</div>}
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={th}>{tr('รายการ')}</th><th style={th}>BUN</th>
                <th style={{ ...th, textAlign: 'right' }}>MAX</th><th style={{ ...th, textAlign: 'right' }}>MIN</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือ')}</th><th style={th}>{tr('สถานะ')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('ใช้เฉลี่ย/เดือน')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('ราคา')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('มูลค่า')}</th>
              </tr></thead>
              <tbody>
                {shown.map(r => (
                  <tr key={r.id} onClick={() => pick(r)} style={{ cursor: 'pointer', background: sel?.id === r.id ? 'var(--accent-dim)' : undefined }}>
                    <td style={td}><ItemLabel it={r.it} sub={r.it.order_rule} /></td>
                    <td style={td}>{r.it.uom}</td>
                    <td style={num}>{fmt(r.max_qty)}</td><td style={num}>{fmt(r.min_qty)}</td>
                    <td style={{ ...num, fontWeight: 800 }}>{fmt(r.on_hand)}</td>
                    <td style={td}><StatusChip st={r.status} /></td>
                    <td style={num}>{hasHist ? fmt(avg[r.item_id] || 0, 1) : '—'}</td>
                    <td style={num}>{r.it.unit_price == null ? tr('ยังไม่มีราคา') : fmt(r.it.unit_price)}</td>
                    <td style={num}>{fmt(lineValue(r.on_hand, r.it.unit_price))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('สถานะใช้สูตรเดียวกับไฟล์ของสโตร์: เกิน MAX (Over) · คงเหลือ 0 = หมด (Short) · ต่ำกว่า MIN (Risk) · เท่ากับ MIN = ถึง MIN รอ PR (Wait PR) · นอกนั้น ปกติ (Normal)')}
        {' · '}{tr('ใช้เฉลี่ย = ยอดเบิกใช้')} {AVG_MONTHS} {tr('เดือนล่าสุด ÷')} {AVG_MONTHS}{!hasHist && rows?.length ? ` (${tr('ยังไม่มีประวัติ')})` : ''}
      </div>
    </div>
  );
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

  useEffect(() => {
    let alive = true;
    setBk(undefined); setLines([]); setEdits({}); setErr('');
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
      </div>
      <KpiRow>
        <KpiTile label={tr('สถานะใบ')} value={bk === undefined ? null : bk ? tr(DOC_ST[bk.status]?.label || bk.status) : tr('ยังไม่มีใบ')}
          note={bk?.updated_at ? `${tr('แก้ล่าสุด')} ${fmtTs(bk.updated_at)}` : ' '} tone={bk ? (DOC_ST[bk.status]?.tone === 'none' ? undefined : DOC_ST[bk.status]?.tone) : undefined} />
        <KpiTile label={tr('ยอดรวมใบนี้')} value={bk ? fmt(total, 0) : null} unit={tr('บาท')} note={noPrice ? `${noPrice} ${tr('รายการยังไม่มีราคา (ไม่นับ)')}` : `${view.filter(v => Number(v.qty) > 0).length} ${tr('รายการที่สั่ง')}`} tone={noPrice ? 'warn' : undefined} />
        <KpiTile label={tr('งบเดือน')} value={budget === undefined || budget == null ? null : fmt(budget, 0)} unit={tr('บาท')}
          note={budget === undefined ? tr('อ่านงบไม่สำเร็จ') : bs.state === 'no_budget' ? tr('ยังไม่ได้ตั้งงบเดือนนี้') : `${tr('ใช้')} ${Math.round(bs.pct * 100)}%`}
          tone={budget === undefined ? 'bad' : bs.state === 'over' ? 'bad' : bs.state === 'near' ? 'warn' : bs.state === 'no_budget' ? undefined : 'ok'} />
        <KpiTile label={tr('ปิดรับรอบจอง')} value={win ? win.daysLeft : null} unit={tr('วัน')} note={win ? `${win.month} · ${tr('ปิดรับ')} ${win.deadline}` : tr('นอกรอบจอง (วันที่ 1–7)')} tone={late ? 'warn' : undefined} />
      </KpiRow>
      {!canWrite && block && <Notice tone="none">{block}</Notice>}
      {(err || stockErr) && <Notice tone="bad">{tr('โหลดใบจองไม่สำเร็จ:')} {err || stockErr}</Notice>}
      {late && <Notice tone="warn">{tr('เลยรอบจองของเดือนนี้แล้ว (จองวันที่ 1–7 ของเดือนก่อนหน้า) — ยังส่งได้ แต่สโตร์อาจสั่งของไม่ทัน')}</Notice>}
      {bk?.status === 'rejected' && <Notice tone="bad">{tr('ใบถูกตีกลับ:')} {bk.reject_reason || '—'} — {tr('แก้แล้วส่งใหม่ได้')}</Notice>}
      {bk?.wf_instance_id && <div style={{ fontSize: 12 }}><Link to="/workflows">{tr('ดูสายเซ็นที่หน้าใบงาน (e-Workflow) →')}</Link></div>}

      {bk === undefined ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : bk === null ? (
          <div style={{ ...card, display: 'grid', gap: 8 }}>
            <div style={{ fontSize: 13 }}>{tr('ยังไม่มีใบจองของ CC')} {cc} {tr('เดือน')} {month}</div>
            {canWrite && <div><button className="pg-btn primary" disabled={busy || stock === null} onClick={create}>{tr('สร้างใบจอง (เติมรายการของ CC ให้อัตโนมัติ)')}</button></div>}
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
                {editable && <button className="pg-btn" disabled={busy || !Object.keys(edits).length} onClick={() => save()}>{tr('บันทึกร่าง')}</button>}
                {editable && <button className="pg-btn primary" disabled={busy} onClick={submit}>{tr('ส่งเข้าสายเซ็น')}</button>}
              </div>
              {bs.state !== 'no_budget' && (
                <div style={{ height: 8, borderRadius: 99, background: 'var(--bg3)', overflow: 'hidden' }}>
                  <div style={{ width: `${Math.min(100, bs.pct * 100)}%`, height: '100%', background: toneVar(bs.state === 'over' ? 'bad' : bs.state === 'near' ? 'warn' : 'good') }} />
                </div>
              )}
            </div>
            <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>
                  <th style={th}>{tr('รายการ')}</th>
                  <th style={{ ...th, textAlign: 'right' }}>MAX</th><th style={{ ...th, textAlign: 'right' }}>MIN</th>
                  <th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือ')}</th><th style={th}>{tr('ใช้งาน/เดือน')}</th>
                  <th style={{ ...th, textAlign: 'right' }}>{tr('จำนวนสั่ง')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือหลังรับ')}</th>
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
                        {editable ? <input style={{ ...inp, width: 80, textAlign: 'right' }} type="number" min="0" value={v.qty} onChange={e => setE(v.id, 'qty', e.target.value)} /> : fmt(v.qty)}
                        {editable && v.sug != null && Number(v.qty) !== v.sug && (
                          <div><button className="pg-btn" style={{ height: 24, padding: '0 8px', fontSize: 11, marginTop: 3 }} onClick={() => setE(v.id, 'qty', String(v.sug))}>{tr('เสนอ')} {fmt(v.sug)}</button></div>)}
                      </td>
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

/* ═════════════ 🧾 ใบขอเบิกรายครั้ง ═════════════ */
function RequestTab({ cc, canWrite, block, homeSection, fullName }) {
  const [tick, setTick] = useState(0);
  const { rows: stock } = useCcStock(cc, 0);
  const [list, setList] = useState(null);
  const [err, setErr] = useState('');
  const [reason, setReason] = useState('');
  const [picks, setPicks] = useState({});      // item_id → qty
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');

  useEffect(() => {
    let alive = true;
    setList(null);
    if (!cc) { setList([]); return () => { alive = false; }; }
    supabase.from('su_requests').select('id, status, reason, reject_reason, created_at, created_by_name, issued_at, su_request_lines(qty, su_items(mat_no, name, uom))')
      .eq('cost_center', cc).order('created_at', { ascending: false }).limit(50)
      .then(({ data, error }) => { if (!alive) return; setErr(error ? error.message : ''); setList(data || []); });
    return () => { alive = false; };
  }, [cc, tick]);

  const opts = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (stock || []).filter(r => !s || `${r.su_items?.mat_no} ${r.su_items?.name}`.toLowerCase().includes(s)).slice(0, 30);
  }, [stock, q]);

  const send = async () => {
    const lines = Object.entries(picks).filter(([, v]) => Number(v) > 0);
    if (!lines.length) { toast.error(tr('เลือกรายการและจำนวนก่อน')); return; }
    if (!reason.trim()) { toast.error(tr('ใส่เหตุผลการขอเบิก (นอกใบจองรายเดือน)')); return; }
    if (!await askConfirm({ title: `${tr('ส่งใบขอเบิก')} CC ${cc}`, message: `${lines.length} ${tr('รายการ · ในนามผู้ขอ: คุณ · หัวหน้าอนุมัติแล้วสโตร์จ่าย')}`, okLabel: tr('ส่งใบขอเบิก') })) return;
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const h = await supabase.from('su_requests').insert({ cost_center: cc, reason: reason.trim(), section: homeSection || null, created_by: u?.user?.id, created_by_name: fullName || null }).select('id, updated_at').single();
    if (!checkWrite(h, tr('สร้างใบขอเบิก'))) { setBusy(false); return; }
    const l = await supabase.from('su_request_lines').insert(lines.map(([item_id, qty]) => ({ request_id: h.data.id, item_id, qty: Number(qty) })));
    if (!checkWrite(l, tr('เพิ่มรายการขอเบิก'))) { setBusy(false); setTick(x => x + 1); return; }
    const res = await supabase.rpc('su_submit_request', { p_id: h.data.id, p_expected_updated: null });
    setBusy(false);
    if (!checkWrite(res, tr('ส่งใบขอเบิก'))) { setTick(x => x + 1); return; }
    fireNotify(res.data);
    toast.success(`${tr('ส่งใบขอเบิกแล้ว —')} ${res.data?.doc_no}`);
    setPicks({}); setReason(''); setTick(x => x + 1);
  };

  const rc = (st) => (list || []).filter(r => r.status === st).length;
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <KpiRow>
        <KpiTile label={tr('ใบขอเบิกของ CC นี้')} value={list === null ? null : list.length} unit={tr('ใบ')} note={tr('50 ใบล่าสุด')} />
        <KpiTile label={tr('รอหัวหน้าอนุมัติ')} value={list === null ? null : rc('in_review')} unit={tr('ใบ')} note=" " tone={rc('in_review') ? 'warn' : undefined} />
        <KpiTile label={tr('อนุมัติแล้ว รอสโตร์จ่าย')} value={list === null ? null : rc('approved')} unit={tr('ใบ')} note=" " tone={rc('approved') ? 'warn' : undefined} />
        <KpiTile label={tr('ตีกลับ')} value={list === null ? null : rc('rejected')} unit={tr('ใบ')} note=" " tone={rc('rejected') ? 'bad' : undefined} />
      </KpiRow>
      {!canWrite && block && <Notice tone="none">{block}</Notice>}
      {canWrite && (
        <div style={{ ...card, display: 'grid', gap: 8 }}>
          <b>{tr('ขอเบิกใหม่ (นอกใบจองรายเดือน)')}</b>
          <input style={{ ...inp, width: '100%' }} value={reason} onChange={e => setReason(e.target.value)} placeholder={tr('เหตุผล เช่น ของหมดก่อนรอบจอง / งานด่วน')} />
          <SearchInput value={q} onChange={setQ} fields={tr('ชื่อ / MAT ในสต็อกของ CC นี้')} />
          <div style={{ display: 'grid', gap: 4, maxHeight: 260, overflowY: 'auto' }}>
            {opts.map(r => (
              <div key={r.item_id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13 }}>
                <input style={{ ...inp, width: 70 }} type="number" min="0" value={picks[r.item_id] || ''} onChange={e => setPicks(p => ({ ...p, [r.item_id]: e.target.value }))} />
                <span>{r.su_items?.name} · <span style={{ fontFamily: 'var(--font-mono, monospace)' }}>MAT {r.su_items?.mat_no}</span> <span style={{ color: 'var(--muted)' }}>({tr('คงเหลือ')} {fmt(r.on_hand)} {r.su_items?.uom})</span></span>
              </div>
            ))}
          </div>
          <div><button className="pg-btn primary" disabled={busy} onClick={send}>{tr('ส่งให้หัวหน้าอนุมัติ')}</button></div>
        </div>
      )}
      {err && <Notice tone="bad">{tr('โหลดใบขอเบิกไม่สำเร็จ:')} {err}</Notice>}
      {list === null ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : !list.length ? <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีใบขอเบิกของ CC นี้')}</div>
        : (
          <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>{tr('วันที่')}</th><th style={th}>{tr('ผู้ขอ')}</th><th style={th}>{tr('รายการ')}</th><th style={th}>{tr('เหตุผล')}</th><th style={th}>{tr('สถานะ')}</th></tr></thead>
              <tbody>{list.map(r => (
                <tr key={r.id}>
                  <td style={td}>{fmtTs(r.created_at)}</td><td style={td}>{r.created_by_name || '—'}</td>
                  <td style={td}>{(r.su_request_lines || []).map((l, i) => <div key={i}>{l.su_items?.name} · <span style={{ fontFamily: 'var(--font-mono, monospace)', color: 'var(--muted)' }}>MAT {l.su_items?.mat_no}</span> × {fmt(l.qty)} {l.su_items?.uom}</div>)}</td>
                  <td style={td}>{r.reason}{r.reject_reason && <div style={{ color: toneVar('bad'), fontSize: 12 }}>{tr('ตีกลับ:')} {r.reject_reason}</div>}</td>
                  <td style={td}><DocChip st={r.status} /></td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
    </div>
  );
}

/* ═════════════ 🏬 สโตร์ — นำเข้า/ส่งออก · ใบที่อนุมัติแล้ว · รวมยอดจองทั้งเดือน ═════════════ */
function StoreTab({ fullName, month }) {
  const [tick, setTick] = useState(0);
  const [docs, setDocs] = useState(null);
  const [reqs, setReqs] = useState([]);
  const [sum, setSum] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [reserv, setReserv] = useState({});

  useEffect(() => {
    let alive = true;
    setDocs(null); setSum(null);
    (async () => {
      const b = await supabase.from('su_bookings').select('id, cost_center, month, status, sap_reserv_no, created_by_name, approved_at, issued_at').eq('month', month).limit(1000);
      const r = await supabase.from('su_requests').select('id, cost_center, reason, created_by_name, approved_at, su_request_lines(qty, su_items(mat_no, name, uom))').eq('status', 'approved').limit(200);
      const ids = (b.data || []).filter(x => ['in_review', 'approved', 'issued'].includes(x.status)).map(x => x.id);
      let ln = { data: [], error: null };
      if (ids.length) ln = await fetchAllPages(() => supabase.from('su_booking_lines').select('id, booking_id, item_id, qty, su_items(mat_no, name, uom, unit_price, store_qty, pack_qty, order_rule)').in('booking_id', ids).gt('qty', 0));
      if (!alive) return;
      const e = b.error || r.error || (ln.error ? { message: ln.error } : null);
      setErr(e ? e.message : '');
      setDocs(b.data || []); setReqs(r.data || []);
      const agg = {};
      for (const l of (ln.rows || ln.data || [])) {
        const a = agg[l.item_id] || (agg[l.item_id] = { it: l.su_items || {}, qty: 0, ccs: new Set() });
        a.qty += Number(l.qty) || 0; a.ccs.add(l.booking_id);
      }
      setSum(Object.values(agg).sort((x, y) => byName(x.it, y.it)));
    })();
    return () => { alive = false; };
  }, [month, tick]);

  const setNo = async (b) => {
    const no = (reserv[b.id] ?? b.sap_reserv_no ?? '').trim();
    const res = await supabase.rpc('su_set_reserv', { p_id: b.id, p_no: no });
    if (!checkWrite(res, tr('บันทึกเลข Reserv.'))) return;
    toast.success(tr('บันทึกเลข Reserv. แล้ว')); setTick(x => x + 1);
  };
  const issue = async (kind, row) => {
    if (!await askConfirm({ title: `${tr('จ่ายของให้')} CC ${row.cost_center}`,
      message: kind === 'booking' ? `${tr('ตามใบจองเดือน')} ${row.month} · ${tr('ตัดสต็อกสโตร์และเพิ่มสต็อกแผนกทั้งใบ (ขาดตัวไหน = ไม่จ่ายเลยทั้งใบ)')}`
        : tr('ตามใบขอเบิก · ตัดสต็อกสโตร์และเพิ่มสต็อกแผนกทั้งใบ'), okLabel: tr('จ่ายของ') })) return;
    setBusy(true);
    const res = await supabase.rpc(kind === 'booking' ? 'su_issue_booking' : 'su_issue_request', { p_id: row.id });
    setBusy(false);
    if (!checkWrite(res, tr('จ่ายของ'))) return;
    toast.success(`${tr('จ่ายแล้ว')} ${res.data?.lines} ${tr('รายการ')}`); setTick(x => x + 1);
  };

  const notBooked = (docs || []).filter(d => d.status === 'draft').length;
  const sent = (docs || []).filter(d => d.status !== 'draft');
  const waitIssue = sent.filter(d => d.status === 'approved').length;
  const totalVal = (sum || []).reduce((s, a) => s + (a.it.unit_price != null ? a.it.unit_price * a.qty : 0), 0);
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <KpiRow>
        <KpiTile label={tr('ใบจองที่ส่งแล้ว')} value={docs === null ? null : sent.length} unit={tr('ใบ')} note={docs === null ? ' ' : `${tr('ยังเป็นร่าง')} ${notBooked}`} />
        <KpiTile label={tr('อนุมัติแล้ว รอจ่าย')} value={docs === null ? null : waitIssue} unit={tr('ใบ')} note={tr('ใบจอง')} tone={waitIssue ? 'warn' : undefined} />
        <KpiTile label={tr('ใบขอเบิกรอจ่าย')} value={docs === null ? null : reqs.length} unit={tr('ใบ')} note={tr('หัวหน้าอนุมัติแล้ว')} tone={reqs.length ? 'warn' : undefined} />
        <KpiTile label={tr('มูลค่ายอดจองรวม')} value={sum === null ? null : fmt(totalVal, 0)} unit={tr('บาท')} note={sum === null ? ' ' : `${sum.length} ${tr('รายการที่ต้องสั่ง')}`} />
      </KpiRow>
      {err && <Notice tone="bad">{tr('โหลดข้อมูลสโตร์ไม่สำเร็จ:')} {err}</Notice>}
      <ImportExport fullName={fullName} onDone={() => setTick(x => x + 1)} />

      <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
        <div style={{ padding: '8px 12px', fontWeight: 800 }}>{tr('ใบจองที่ส่งแล้ว')}</div>
        {docs === null ? <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
          : !docs.filter(d => d.status !== 'draft').length ? <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีใบจองที่ส่งของเดือนนี้')}</div>
          : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>CC</th><th style={th}>{tr('ผู้จอง')}</th><th style={th}>{tr('สถานะ')}</th><th style={th}>SAP Reserv.No.</th><th style={th}></th></tr></thead>
              <tbody>{docs.filter(d => d.status !== 'draft').map(b => (
                <tr key={b.id}>
                  <td style={td}>{b.cost_center}</td><td style={td}>{b.created_by_name || '—'}</td><td style={td}><DocChip st={b.status} /></td>
                  <td style={td}>{['approved', 'issued'].includes(b.status) ? (
                    <span style={{ display: 'inline-flex', gap: 6 }}>
                      <input style={{ ...inp, width: 130 }} value={reserv[b.id] ?? b.sap_reserv_no ?? ''} onChange={e => setReserv(x => ({ ...x, [b.id]: e.target.value }))} />
                      <button className="pg-btn" onClick={() => setNo(b)}>{tr('บันทึก')}</button>
                    </span>) : '—'}</td>
                  <td style={td}>{b.status === 'approved' && <button className="pg-btn primary" disabled={busy} onClick={() => issue('booking', b)}>{tr('จ่ายของตามใบ')}</button>}
                    {b.status === 'issued' && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{fmtTs(b.issued_at)}</span>}</td>
                </tr>))}</tbody>
            </table>
          )}
      </div>

      {reqs.length > 0 && (
        <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
          <div style={{ padding: '8px 12px', fontWeight: 800 }}>{tr('ใบขอเบิกที่หัวหน้าอนุมัติแล้ว — รอจ่าย')}</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <tbody>{reqs.map(r => (
              <tr key={r.id}>
                <td style={td}>{r.cost_center}</td><td style={td}>{r.created_by_name || '—'}</td>
                <td style={td}>{(r.su_request_lines || []).map((l, i) => <div key={i}>{l.su_items?.name} · <span style={{ fontFamily: 'var(--font-mono, monospace)', color: 'var(--muted)' }}>MAT {l.su_items?.mat_no}</span> × {fmt(l.qty)} {l.su_items?.uom}</div>)}</td>
                <td style={td}>{r.reason}</td>
                <td style={td}><button className="pg-btn primary" disabled={busy} onClick={() => issue('request', r)}>{tr('จ่ายของ')}</button></td>
              </tr>))}</tbody>
          </table>
        </div>
      )}

      <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
        <div style={{ padding: '8px 12px', fontWeight: 800 }}>{tr('รวมยอดจองทุก CC → ต้องสั่ง')} <span style={{ fontWeight: 600, color: 'var(--muted)', fontSize: 12 }}>
          ({tr('นับใบที่ส่งแล้ว · มูลค่ารวม')} {fmt(totalVal)} {tr('บาท')})</span></div>
        {sum === null ? <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
          : !sum.length ? <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มียอดจองของเดือนนี้')}</div>
          : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>{tr('รายการ')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('ยอดจองรวม')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('จำนวนใบ')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('สโตร์มี')}</th>
                <th style={th}>{tr('กติกาสั่งซื้อ')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('มูลค่า')}</th></tr></thead>
              <tbody>{sum.map(a => (
                <tr key={a.it.mat_no}>
                  <td style={td}><ItemLabel it={a.it} /></td>
                  <td style={num}>{fmt(a.qty)} {a.it.uom}</td><td style={num}>{a.ccs.size}</td><td style={num}>{fmt(a.it.store_qty)}</td>
                  <td style={td}>{a.it.order_rule || (a.it.pack_qty > 1 ? `${tr('สั่งทีละ')} ${fmt(a.it.pack_qty)}` : '')}</td>
                  <td style={num}>{fmt(lineValue(a.qty, a.it.unit_price))}</td>
                </tr>))}</tbody>
            </table>
          )}
      </div>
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
        ['Stock Usage', `${tr('ส่งออก')} ${new Date().toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok' })} ${tr('โดย')} ${fullName || '-'}`],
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

  return (
    <div style={{ ...card, display: 'grid', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>{tr('ไฟล์ Stock Usage (Excel)')}</b>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onFile} />
        <ImportButton k="store_usage" busy={busy} onClick={() => fileRef.current?.click()} />
        <button className="pg-btn" disabled={busy} onClick={exportXlsx}>{tr('ส่งออก Excel')}</button>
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
            <button className="pg-btn primary" disabled={busy} onClick={run}>{tr('ยืนยันนำเข้า')}</button>
            <button className="pg-btn" disabled={busy} onClick={() => setPv(null)}>{tr('ยกเลิก')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
