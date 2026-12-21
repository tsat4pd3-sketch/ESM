/* ══ 🛡️ กิจกรรม KYT (act04 · /activity-kyt) — 06/12 · loop smf01 · คำสั่ง user ══
   "ฟอร์ม KYT ออกแบบฟอร์ม แต่ละแผนกจะแต่งตั้งทีม ทำ KYT เดือนละครั้ง" (แทน Google Form "KYT Form Online")
   user เคาะ 06/12: วิดีโออัปเข้า ESM ≤ 10 MB · ทีมตั้งใน Setting · ไม่มีขั้นตรวจ (ส่ง = นับ) · เริ่มใหม่ในระบบ (ไม่นำเข้าคำตอบเก่า)
   · Setting   = กลยุทธ์ · ทีม KYT รายแผนก (useGroupSetting) · แผนงาน · ทีม (คณะกรรมการ = ของกลาง)
   · Edit Data = บันทึก KYT รายเดือน (useEditKyt · รูป + R1-R3 + วิดีโอ)
   · Dashboard = กลยุทธ์ · ภาพรวม (ส่งแล้ว/ยังไม่ส่ง รายทีม × เดือน) · ผลงาน KYT · แผนงาน · ทีม
   · ข้อมูล: act04_group · act04_member · act04_kyt + bucket act-kyt (MAIN · migration 20261206b_act04_kyt_main.sql)
   · สิทธิ์: act_kyt:manage (ตั้งทีม + ทุกแผนก) · act_kyt:submit (ส่งของทีมในส่วนงานตัวเอง) · กลยุทธ์/แผนงาน/ทีม = act_5s:manage เหมือนหน้ากิจกรรมอื่น */
import useActivityPage from '../../utils/useActivityPage';
import Page from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import { StrategyBook } from '../../components/StrategyBook';
import { ACTIVITY_TABS } from '../../utils/activityPages';
import { canSeeded } from '../../utils/permissions';
import { ACT_CODE, DASH_SECTIONS, EDIT_SECTIONS, PERM_MANAGE, PERM_SUBMIT, SETTING_SECTIONS } from './labels.js';
import useKyt from './useKyt.js';
import useGroupSetting from './useGroupSetting';
import useEditKyt from './useEditKyt';
import DashboardKyt from './DashboardKyt';

const TITLE = 'KYT';
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };

export default function ActivityKyt() {
  const { tr, role, tab, setTab, sec, year, yearPick, q, setQ, tick, reload, sharedSec, planSec, teamSec, st, plan, team } = useActivityPage(
    { code: ACT_CODE, title: TITLE, setting: SETTING_SECTIONS, dashboard: DASH_SECTIONS, edit: EDIT_SECTIONS });
  const canManage = canSeeded(PERM_MANAGE[0], PERM_MANAGE[1], role);
  const canSubmit = canSeeded(PERM_SUBMIT[0], PERM_SUBMIT[1], role);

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
