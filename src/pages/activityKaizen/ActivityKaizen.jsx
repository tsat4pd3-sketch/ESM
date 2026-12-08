/* ══ 💡 กิจกรรม Kaizen (act05 · /activity-kaizen) — 06/12 · loop smf01 · คำสั่ง user ══
   "kaizen คือ ทุกๆปี พนักงานประจำจะต้องร่วมกิจกรรม 1 เรื่องต่อคน … จะทำใส่ ฟอร์ม แนบรูป Std เลยกำหนด 16:9 พิมพ์รายละเอียด
    และผ่านการตรวจประเมินจาก ผจก ต้นสังกัด" (แทนฟอร์มกระดาษ FM-QSM-039 Rev.01 · ตัวอย่าง Kaizen-2026.xlsx)
   · Setting   = กลยุทธ์ · เกณฑ์ประเมิน (ตารางเกรด อ่านอย่างเดียว) · แผนงาน · ทีม (ของกลาง)
   · Edit Data = ใบ Kaizen (ส่ง/แก้ · 🔎 ตรวจ (หัวหน้างาน) · ✅ ประเมิน (ผจก.ต้นสังกัด) · 🖨️ พิมพ์ FM-QSM-039 · useEditKaizen)
   · Dashboard = กลยุทธ์ · ภาพรวม (% คนประจำที่ร่วม · รายแผนก) · ผลงาน Kaizen · แผนงาน · ทีม
   · ข้อมูล: act05_kaizen + bucket act-kaizen (MAIN · migration 20261206c_act05_kaizen_main.sql)
   · 🚀 Kaizen 2.0 เฟส 1 (08/12 · คำสั่ง user): ส่วน "โปรเจคปรับปรุง" = หน้า /improvements ฝังทั้งดุ้น (ข้อมูลยังอยู่ DR)
     Dashboard = mode view (ดูอย่างเดียว) · Edit Data = mode edit (➕ จาก toolbar std) · เลขโปรเจค UNIT-YY-NNN (utils/kaizenProjectNo.js)
     หน้า /improvements เดิมยังอยู่ — user ลองใช้แล้วโอเคจะลบของเก่า
   · สิทธิ์: act_kaizen:submit · act_kaizen:check (หัวหน้างาน) · act_kaizen:approve (ผจก.ต้นสังกัด) · act_kaizen:manage · กลยุทธ์/แผนงาน/ทีม = act_5s:manage */
import { useCallback, useContext, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Page from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import { StrategyBook } from '../../components/StrategyBook';
import { UserContext } from '../../App';
import useTabParam from '../../utils/useTabParam';
import useStrategySetting from '../../utils/useStrategySetting';
import usePlanSetting from '../../utils/usePlanSetting';
import useTeamSetting from '../../utils/useTeamSetting';
import { useNavSubItems } from '../../utils/navSubItems';
import { ACTIVITY_TABS } from '../../utils/activityPages';
import { canSeeded } from '../../utils/permissions';
import { yearDisplay } from '../../utils/dateFormat';
import useLang from '../../utils/useLang';
import { ACT_CODE, DASH_SECTIONS, EDIT_SECTIONS, PERM_APPROVE, PERM_CHECK, PERM_MANAGE, PERM_SUBMIT, SETTING_SECTIONS } from './labels.js';
import useKaizen from './useKaizen.js';
import useEditKaizen from './useEditKaizen';
import DashboardKaizen, { KaizenCriteria } from './DashboardKaizen';
import Improvements from '../Improvements';

const THIS_YEAR = new Date().getFullYear();
const TITLE = 'Kaizen';
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const SHARED = new Set(['strategy', 'plan', 'team']);

export default function ActivityKaizen() {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const { role } = useContext(UserContext);
  const canManage = canSeeded(PERM_MANAGE[0], PERM_MANAGE[1], role);
  const canSubmit = canSeeded(PERM_SUBMIT[0], PERM_SUBMIT[1], role);
  const canApprove = canSeeded(PERM_APPROVE[0], PERM_APPROVE[1], role);
  const canCheck = canSeeded(PERM_CHECK[0], PERM_CHECK[1], role);
  const canShared = canSeeded('act_5s', 'manage', role);
  const [tab, setTab] = useTabParam(ACTIVITY_TABS.map(t => t.key), ACTIVITY_TABS[0].key);
  const [sp] = useSearchParams();

  const sections = useMemo(() => {
    const list = tab === 'setting' ? SETTING_SECTIONS : tab === 'dashboard' ? DASH_SECTIONS : EDIT_SECTIONS;
    return list.map(s => ({ key: s.key, label: tr(s.label) }));
  }, [tab, tr]);
  useNavSubItems(pathname, tab, 'sec', sections, { all: false });
  const sec = sections.find(s => s.key === sp.get('sec'))?.key || sections[0]?.key || null;

  const [year, setYear] = useState(THIS_YEAR);
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);
  const [projTools, setProjTools] = useState(null);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const yearPick = (
    <select style={sel} value={year} onChange={e => setYear(Number(e.target.value))} aria-label={tr('ปี')}>
      {[THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2].map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}
    </select>
  );

  /* ของกลาง: กลยุทธ์ · แผนงาน · ทีม (คณะกรรมการ) */
  const sharedSec = SHARED.has(sec) && tab !== 'edit';
  const st = useStrategySetting(ACT_CODE, TITLE, canShared);
  const planSec = sec === 'plan' && sharedSec;
  const teamSec = sec === 'team' && sharedSec;
  const plan = usePlanSetting({ dbTable: 'act_task', activity: ACT_CODE, year, yearPick, canEdit: canShared, tick, q, reload, active: planSec, view: tab === 'dashboard' ? 'gantt' : 'table' });
  const team = useTeamSetting({ activity: ACT_CODE, year, yearPick, canEdit: canShared, tick, q: '', reload, active: teamSec,
    view: tab === 'dashboard' ? 'chart' : 'table', committeeTitle: `${tr('คณะกรรมการ')} ${TITLE}` });

  const projSec = sec === 'project' && tab !== 'setting';
  const data = useKaizen(year, tick, !sharedSec && sec !== 'criteria' && sec !== 'project');
  const ed = useEditKaizen({ sec, tab, year, yearPick, canManage, canSubmit, canApprove, canCheck, data, q, reload });

  const refresh = { key: 'refresh', label: 'รีเฟรช', onClick: reload };
  const tools = projSec && tab === 'edit' ? [refresh, { key: 'add', label: 'เพิ่ม', onClick: () => projTools?.add?.(), disabled: !projTools?.canAdd, why: 'ไม่มีสิทธิ์เปิดโปรเจค (improvements:manage)' }]
    : tab === 'edit' ? [refresh, ...ed.tools]
    : planSec ? [refresh, ...plan.tools]
    : teamSec ? [refresh, ...team.tools]
    : sec === 'strategy' && tab === 'setting' ? [{ key: 'refresh', label: 'รีเฟรช', onClick: st.reload }, ...st.tools]
    : [refresh];

  const plain = tab === 'dashboard' || planSec || teamSec || projSec;
  return (
    <Page top="flush">
      <PageHeader layout="std" icon="💡" title={TITLE} tabs={ACTIVITY_TABS} tab={tab} onTab={setTab} tools={tools} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={plain ? { display: 'flex', flexDirection: 'column', gap: 12 } : card}>
        {tab === 'dashboard' && sec === 'strategy' && <StrategyBook key={tick} code={ACT_CODE} title={TITLE} />}
        {projSec && <Improvements key={`${tab}-${tick}`} embed mode={tab === 'edit' ? 'edit' : 'view'} q={q} onTools={tab === 'edit' ? setProjTools : null} />}
        {tab === 'dashboard' && !sharedSec && !projSec && <DashboardKaizen sec={sec} year={year} yearPick={yearPick} data={data} q={q} />}
        {tab === 'setting' && sec === 'strategy' && st.body}
        {tab === 'setting' && sec === 'criteria' && <KaizenCriteria />}
        {planSec && plan.body}
        {teamSec && team.body}
        {ed.body}
      </div>
      {ed.modal}
    </Page>
  );
}
