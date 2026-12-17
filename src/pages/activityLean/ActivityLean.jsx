/* ══ 🧰 กิจกรรม Lean (act07) — 4 เมนูย่อย: Dashboard · Edit Data · Setting · VSM (2026-12-10 · คำสั่ง user) ══
   "ย้ายหน้า VSM เข้าไปอยู่ใน activity lean · สร้างเครื่องมือ lean tools ใน sub menu ของ vsm"
   · 3 ส่วนเดิม = หน้ากิจกรรมของกลาง (`pages/Activity.jsx` — ไม่แตะ) · VSM = `LeanVsm` ข้างล่าง
   · ทะเบียนแท็บ/Detail Bar = `LEAN_TABS` / `LEAN_VSM_SECTIONS` (`utils/activityPages.js`)
   · สิทธิ์: แท็บกรองด้วย `perm` (คนที่มีแค่ `page:/vsm` เห็นเฉพาะ VSM · piggyback ใน `canAccessPage`)
   · Detail Bar ของ VSM: เอกสาร/สายธารสด = หน้า VSM เดิมทั้งดุ้น (`embedTab`) · ที่เหลือ = เครื่องมือ Lean (`LeanSections.jsx`) */
import { Suspense, lazy, useContext, useMemo } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Page, { Hub } from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import { UserContext } from '../../App';
import useTabParam from '../../utils/useTabParam';
import { useNavSubItems } from '../../utils/navSubItems';
import { hasPermission } from '../../utils/permissions';
import { LEAN_TABS, LEAN_VSM_SECTIONS } from '../../utils/activityPages';
import { tr } from '../../utils/i18n';
import useLeanStudy from './useLeanStudy';
import { TaktSection, StudySection, ProcSection, BalanceSection, YamazumiSection, DetailSection, StdWorkSection, SummarySection } from './LeanSections';
import Activity from '../Activity';
import Icon from '../../components/Icon';

const VSM = lazy(() => import('../VSM'));
const BODY = { takt: TaktSection, study: StudySection, proc: ProcSection, balance: BalanceSection, yamazumi: YamazumiSection, detail: DetailSection, stdwork: StdWorkSection, summary: SummarySection };

export default function ActivityLean() {
  const { role } = useContext(UserContext);
  const tabs = useMemo(() => LEAN_TABS.filter(t => hasPermission(t.perm, role)), [role]);
  const [tab] = useTabParam(tabs.map(t => t.key), tabs[0]?.key);
  return tab === 'vsm' ? <LeanVsm tabs={tabs} /> : <Activity />;
}

function LeanVsm({ tabs }) {
  const { pathname } = useLocation();
  const [tab, setTab] = useTabParam(tabs.map(t => t.key), tabs[0]?.key);
  const [sp] = useSearchParams();
  const sections = useMemo(() => LEAN_VSM_SECTIONS.map(s => ({ key: s.key, label: tr(s.label) })), []);
  useNavSubItems(pathname, 'vsm', 'sec', sections, { all: false });
  const sec = (sections.find(s => s.key === sp.get('sec')) || sections[0]).key;
  const isVsmDoc = sec === 'doc' || sec === 'live';
  const s = useLeanStudy({ active: !isVsmDoc });
  const Body = BODY[sec];

  const picker = isVsmDoc ? null : (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span className="filter-label">{tr('งานศึกษา')}</span>
      <select value={s.studyId} onChange={e => s.pick(e.target.value)} aria-label={tr('งานศึกษา')} style={{ width: 'auto', minWidth: 260 }}>
        <option value="">{s.list.length ? tr('— เลือกงานศึกษา —') : tr('— ยังไม่มีงานศึกษา —')}</option>
        {s.list.map(r => <option key={r.id} value={r.id}>{r.title}{r.part_no ? ` · ${r.part_no}` : ''}</option>)}
        {s.studyId && !s.list.some(r => r.id === s.studyId) && <option value={s.studyId}>{s.title || s.studyId}</option>}
      </select>
      {s.dirty && <span style={{ fontSize: 12, color: 'var(--amber)', fontWeight: 700 }}>● {tr('ยังไม่บันทึก')}</span>}
      {!s.canEdit && <span style={{ fontSize: 12, color: 'var(--muted)' }}><Icon glyph="🔒" size="1em" /> {tr('ดูอย่างเดียว — สร้าง/แก้ต้องมีสิทธิ์ vsm:manage')}</span>}
    </div>
  );

  return (
    <Page top="flush" width="full">
      <PageHeader layout="std" icon="🎯" title="Lean" tabs={tabs} tab={tab} onTab={setTab}
        tools={isVsmDoc ? undefined : s.tools} filters={picker} />
      {isVsmDoc ? (
        <Hub>
          <Suspense fallback={<div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>}>
            <VSM embedTab={sec} />
          </Suspense>
        </Hub>
      ) : s.listErr ? (
        <Msg tone="var(--red)">{tr('โหลดรายการงานศึกษาไม่สำเร็จ')}: {s.listErr}</Msg>
      ) : !s.studyId ? (
        <Msg>{s.list.length
          ? tr('เลือกงานศึกษาจากช่อง "งานศึกษา" ด้านบน')
          : s.canEdit ? tr('ยังไม่มีงานศึกษา — กด งานศึกษาใหม่ (ขวาบน) แล้วเริ่มที่ Demand & Takt → จับเวลา')
            : tr('ยังไม่มีงานศึกษา (ผู้มีสิทธิ์ vsm:manage เป็นคนสร้าง)')}</Msg>
      ) : s.loadErr ? (
        <Msg tone="var(--red)">{s.loadErr}</Msg>
      ) : !s.data ? (
        <Msg>{tr('กำลังโหลด…')}</Msg>
      ) : Body ? <Body s={s} /> : null}
    </Page>
  );
}

function Msg({ children, tone }) {
  return (
    <div data-activity-card="1" style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg, 12px)', boxShadow: 'var(--shadow-sm)', padding: 24, minHeight: '40vh', fontSize: 13, color: tone || 'var(--muted)' }}>
      {children}
    </div>
  );
}
