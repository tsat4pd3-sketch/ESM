/* ══ 🛡️ กิจกรรม KYT (act04 · /activity-kyt) — 06/12 · loop smf01 · คำสั่ง user ══
   "ฟอร์ม KYT ออกแบบฟอร์ม แต่ละแผนกจะแต่งตั้งทีม ทำ KYT เดือนละครั้ง" (แทน Google Form "KYT Form Online")
   user เคาะ 06/12: วิดีโออัปเข้า ESM ≤ 10 MB · ทีมตั้งใน Setting · ไม่มีขั้นตรวจ (ส่ง = นับ) · เริ่มใหม่ในระบบ (ไม่นำเข้าคำตอบเก่า)
   · Setting   = กลยุทธ์ · ทีม KYT รายแผนก (useGroupSetting) · แผนงาน · ทีม (คณะกรรมการ = ของกลาง)
   · Edit Data = บันทึก KYT รายเดือน (useEditKyt · รูป + R1-R3 + วิดีโอ)
   · Dashboard = กลยุทธ์ · ภาพรวม (ส่งแล้ว/ยังไม่ส่ง รายทีม × เดือน) · ผลงาน KYT · แผนงาน · ทีม
   · ข้อมูล: act04_group · act04_member · act04_kyt + bucket act-kyt (MAIN · migration 20261206b_act04_kyt_main.sql)
   · สิทธิ์: act_kyt:manage (ตั้งทีม + ทุกแผนก) · act_kyt:submit (ส่งของทีมในส่วนงานตัวเอง) · กลยุทธ์/แผนงาน/ทีม = act_5s:manage เหมือนหน้ากิจกรรมอื่น */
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
import { ACT_CODE, DASH_SECTIONS, EDIT_SECTIONS, PERM_MANAGE, PERM_SUBMIT, SETTING_SECTIONS } from './labels.js';
import useKyt from './useKyt.js';
import useGroupSetting from './useGroupSetting';
import useEditKyt from './useEditKyt';
import DashboardKyt from './DashboardKyt';

const THIS_YEAR = new Date().getFullYear();
const TITLE = 'KYT';
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const SHARED = new Set(['strategy', 'plan', 'team']);

export default function ActivityKyt() {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const { role } = useContext(UserContext);
  const canManage = canSeeded(PERM_MANAGE[0], PERM_MANAGE[1], role);
  const canSubmit = canSeeded(PERM_SUBMIT[0], PERM_SUBMIT[1], role);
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

  const data = useKyt(year, tick, !sharedSec);
  const grp = useGroupSetting({ year, yearPick, canEdit: canManage, data, q, reload, active: tab === 'setting' && sec === 'groups' });
  const ed = useEditKyt({ sec, tab, year, yearPick, canManage, canSubmit, data, q, reload });

  const refresh = { key: 'refresh', label: 'รีเฟรช', onClick: reload };
  const tools = tab === 'edit' ? [refresh, ...ed.tools]
    : planSec ? [refresh, ...plan.tools]
    : teamSec ? [refresh, ...team.tools]
    : sec === 'strategy' && tab === 'setting' ? [{ key: 'refresh', label: 'รีเฟรช', onClick: st.reload }, ...st.tools]
    : tab === 'setting' ? [refresh, ...grp.tools]
    : [refresh];

  const plain = tab === 'dashboard' || planSec || teamSec;
  return (
    <Page top="flush">
      <PageHeader layout="std" icon="🛡️" title={TITLE} tabs={ACTIVITY_TABS} tab={tab} onTab={setTab} tools={tools} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={plain ? { display: 'flex', flexDirection: 'column', gap: 12 } : card}>
        {tab === 'dashboard' && sec === 'strategy' && <StrategyBook key={tick} code={ACT_CODE} title={TITLE} />}
        {tab === 'dashboard' && !sharedSec && <DashboardKyt sec={sec} year={year} yearPick={yearPick} data={data} q={q} />}
        {tab === 'setting' && sec === 'strategy' && st.body}
        {grp.body}
        {planSec && plan.body}
        {teamSec && team.body}
        {ed.body}
      </div>
      {ed.modal}
    </Page>
  );
}
