/* ══ 🎯 หน้ากิจกรรม (100P · Smart Factory · Kaizen · QCC · Lean · CFO · CFP) — 2026-11-25 ══
   หน้าเดียววาดทุกกิจกรรม (ตาม path) · ทะเบียน + เหตุผลโครง → `src/utils/activityPages.js` · 5S มีหน้าของตัวเอง (`pages/activity5s`)
   · ส่วน (Dashboard/Edit Data/Setting) เปลี่ยนที่ Sub Bar (`NAV_SUB_TABS`) — หัวเพจไม่วาดแถบแท็บ
   · Detail Bar = `useNavSubItems(..., { all:false })` · Tool Bar = `tools` ของ PageHeader (ตำแหน่งตายตัว)
   · 28/11 (คำสั่ง user "กิจกรรมหน้าอื่นๆ จะมี 2 หน้าก่อน กลยุทธ์ ภาพรวม · Setting กลยุทธ์อัปโหลด PDF 16:9 ≤ 5 หน้า"):
     Dashboard = กลยุทธ์ (PDF e-book) · ภาพรวม (ยังไม่มีข้อมูล) · Setting = กลยุทธ์ (อัปโหลด/เปลี่ยน/ลบ) ·
     Edit Data = โครงตัวอย่างเดิม · ข้อมูลกลยุทธ์ = `act_strategy` ผ่าน `<StrategyBook>` / `useStrategySetting` (ของกลาง)
   · สิทธิ์แก้กลยุทธ์ = `act_5s:manage` ชั่วคราวทุกกิจกรรม (ตรงกับ RLS ของ act_strategy) จนกว่ากิจกรรมนั้นมีคีย์ของตัวเอง */
import { useContext, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import { StrategyBook } from '../components/StrategyBook';
import { toast } from '../components/Toast';
import { UserContext } from '../App';
import useTabParam from '../utils/useTabParam';
import usePlanSetting from '../utils/usePlanSetting';
import useTeamSetting from '../utils/useTeamSetting';
import { yearDisplay } from '../utils/dateFormat';
import { useNavSubItems } from '../utils/navSubItems';
import { canActShared } from '../utils/permissions';
import { ACTIVITY_TABS, activityByPath, activitySections } from '../utils/activityPages';
import useLang from '../utils/useLang';
import useYearSetting from './activityAudit/useYearSetting';
import AuditSection from './activityAudit/AuditSection';   // ✅ ใบตรวจตามพื้นที่ (26/12 · กิจกรรมที่ `audit: true`)
import ActFilterBar from '../components/ActFilterBar';

const TOOL_TH = { refresh: 'รีเฟรช', search: 'ค้นหา', export: 'Export', import: 'Import', add: 'เพิ่ม', edit: 'แก้ไข', delete: 'ลบ' };

/** `tabs` = เมนูย่อยทั้งหมดของหน้า (Safety มีกิจกรรมย่อยต่อท้าย) · ไม่ส่ง = 3 ส่วนมาตรฐาน */
export default function Activity({ tabs = ACTIVITY_TABS } = {}) {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const { role } = useContext(UserContext);
  const act = activityByPath(pathname);
  const code = act?.code || '';
  const title = act ? act.label : tr('กิจกรรม');
  const [tab, setTab] = useTabParam(tabs.map(t => t.key), ACTIVITY_TABS[0].key);
  const [sp] = useSearchParams();
  const sections = useMemo(() => activitySections(act, tab).map(s => ({ key: s.key, label: tr(s.label), audit: s.audit })), [act, tab, tr]);
  useNavSubItems(pathname, tab, 'sec', sections, { all: false });
  /* Dashboard เปิดมาที่ "กลยุทธ์" (28/11: user อัป PDF แล้วเปิด Dashboard ไม่เห็น — ภาพรวมของกิจกรรมพวกนี้ยังไม่มีข้อมูล ⇒ หน้าแรกต้องเป็นของที่มีจริง)
     · 5S เปิดที่ภาพรวม (มีข้อมูลใบตรวจ) — หน้าของ 5S แยกไฟล์ */
  const sec = sections.find(s => s.key === sp.get('sec')) || sections[0];
  const tabMeta = ACTIVITY_TABS.find(t => t.key === tab) || ACTIVITY_TABS[0];
  const canEdit = canActShared(code, role);
  const strategySetting = tab === 'setting' && sec.key === 'strategy';
  const st = useYearSetting({ code, name: title }, canEdit, !!act?.audit);   // กลยุทธ์ (PDF) · กิจกรรมที่ตรวจพื้นที่ = มีเกณฑ์ของปีในแถวเดียวกัน
  const [bookTick, setBookTick] = useState(0);   // รีเฟรชกลยุทธ์ฝั่ง Dashboard = วาดใหม่ (อ่านแถวใหม่)

  /* แผนงาน (28/11): Setting = ตาราง + ฟอร์ม · Dashboard = Gantt · ตาราง act_task กรองด้วยรหัสกิจกรรม */
  const THIS_YEAR = new Date().getFullYear();
  const [year, setYear] = useState(THIS_YEAR);
  const [planTick, setPlanTick] = useState(0);
  const planSec = sec.key === 'plan' && (tab === 'setting' || tab === 'dashboard');
  const yearPick = (
    <select value={year} onChange={e => setYear(Number(e.target.value))} aria-label={tr('ปี')}
      style={{ width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 }}>
      {[THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2].map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}
    </select>
  );
  /* ทีม (29/11): Setting = ตาราง + เพิ่ม/แก้/ลบ · Dashboard = ผังทีม (ดูอย่างเดียว) · ตาราง act_team กรองด้วยรหัสกิจกรรม */
  const [teamTick, setTeamTick] = useState(0);
  const teamSec = sec.key === 'team' && (tab === 'setting' || tab === 'dashboard');
  const team = useTeamSetting({ activity: code, year, yearPick, canEdit, tick: teamTick, q: '', reload: () => setTeamTick(t => t + 1), active: teamSec && !!code,
    view: tab === 'dashboard' ? 'chart' : 'table', committeeTitle: `${tr('คณะกรรมการ')} ${title}`, sheetName: act?.audit ? title : undefined });
  const plan = usePlanSetting({ dbTable: 'act_task', activity: code, year, yearPick, canEdit, tick: planTick, q: '', reload: () => setPlanTick(t => t + 1), active: planSec && !!code, view: tab === 'dashboard' ? 'gantt' : 'table' });

  const notYet = (what) => () => toast.info(`${tr(what)} — ${tr('ยังไม่เชื่อมฐานข้อมูล (หน้ากิจกรรมยังเป็นโครง)')}`);
  /* 🧰 Tool Bar ตามหน้าที่ของแต่ละส่วน (27/11 · คำสั่ง user): Dashboard = รีเฟรช · ค้นหา · Export · Edit Data = ครบ 7 ปุ่ม (ยังเป็นโครง)
     · Setting → กลยุทธ์ = รีเฟรช + เพิ่ม (อัปโหลด) · แก้ไข (เปลี่ยนไฟล์) · ลบ ของจริง */
  const planTools = [{ key: 'refresh', label: TOOL_TH.refresh, onClick: () => setPlanTick(t => t + 1) }];
  const [auditTick, setAuditTick] = useState(0);
  const auditReload = () => setAuditTick(t => t + 1);
  const tools = sec.audit ? [{ key: 'refresh', label: TOOL_TH.refresh, onClick: auditReload }]   /* ปุ่มอื่นส่งขึ้นมาจาก AuditSection */
    : teamSec ? [{ key: 'refresh', label: TOOL_TH.refresh, onClick: () => setTeamTick(t => t + 1) }, ...team.tools]
    : planSec ? [...planTools, ...plan.tools]
    : strategySetting
    ? [{ key: 'refresh', label: TOOL_TH.refresh, onClick: st.reload }, ...st.tools]
    : tab === 'dashboard' && sec.key === 'strategy'
      ? [{ key: 'refresh', label: TOOL_TH.refresh, onClick: () => setBookTick(t => t + 1) }]
      : (tab === 'dashboard' ? ['refresh', 'search', 'export'] : ['refresh', 'search', 'export', 'import', 'add', 'edit', 'delete'])
        .map(k => ({ key: k, label: TOOL_TH[k], onClick: notYet(TOOL_TH[k]) }));

  const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg, 12px)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12 };

  return (
    <Page top="flush">
      <PageHeader layout="std" icon="🎯" title={title} tabs={tabs} tab={tab} onTab={setTab} tools={tools} />
      {sec.audit ? (
        <AuditSection key={sec.audit} code={code} name={title} part={sec.audit} year={year} yearPick={yearPick} tick={auditTick} reload={auditReload} />
      ) : teamSec ? (
        tab === 'setting'
          ? <div data-activity-card="1" style={card}>{team.body}</div>
          : <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{team.body}</div>
      ) : planSec ? (
        /* แผนงาน (29/11): Setting = ตาราง · Dashboard = Gantt — เพิ่ม/แก้ไข/ลบ/คัดลอกจากปีก่อน ได้ทั้ง 2 ที่ */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>{plan.body}</div>   /* 30/11 Setting = หน้าตาเดียวกับ Dashboard (Gantt ไม่มีการ์ด) */
      ) : tab === 'dashboard' && sec.key === 'strategy' ? (
        <StrategyBook key={bookTick} code={code} title={title} />
      ) : strategySetting ? (
        <div data-activity-card="1" style={card}>{st.body}</div>
      ) : (
        /* ③ ยังไม่มีข้อมูล: เขียนบนจอตรงๆ (กฎความซื่อสัตย์ของจอ · ห้ามโชว์ 0) */
        <div data-activity-card="1" style={{ ...card, minHeight: '60vh', padding: 24 }}>
          <ActFilterBar />
          <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>
            {title} · {tr(tabMeta.label)} · {sec.label}
          </div>
          <div style={{ fontSize: 13, color: 'var(--muted)' }}>
            {tr('ยังไม่มีข้อมูล — หน้านี้เป็นโครงหน้าจอ ยังไม่เชื่อมฐานข้อมูล')}
          </div>
        </div>
      )}
    </Page>
  );
}
