/* ══ 👥 กิจกรรม QCC (act06 · /activity-qcc) — 06/12 · loop smf01 · user "ถัดไปเลย" (ต่อจาก Kaizen) ══
   สเปกเดิมที่ user สั่ง 28/10 (QCC.xlsx 10 ชีต FM-QMR-022 … 031) — 1 โครงการ = 1 กลุ่ม 1 เรื่อง
   · Setting   = กลยุทธ์ · แผนงาน · ทีม (คณะกรรมการ QCC = ผู้พิจารณา · ของกลาง)
   · Edit Data = โครงการ QCC (สร้าง/แก้/ส่ง · ✅ พิจารณา (คณะกรรมการ) · useEditQcc)
   · Dashboard = กลยุทธ์ · ภาพรวม (กลุ่ม · ความคืบหน้า · เงินลงทุน/ผลตอบแทน) · แผนงาน · ทีม
   · ข้อมูล: act06_qcc + bucket act-qcc (MAIN · migration 20261206e_act06_qcc_main.sql)
   · สิทธิ์: act_qcc:submit · act_qcc:approve (+ คณะกรรมการของปี) · act_qcc:manage · กลยุทธ์/แผนงาน/ทีม = act_5s:manage */
import useActivityPage from '../../utils/useActivityPage';
import Page from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import { StrategyBook } from '../../components/StrategyBook';
import { ACTIVITY_TABS } from '../../utils/activityPages';
import { canSeeded } from '../../utils/permissions';
import { ACT_CODE, DASH_SECTIONS, EDIT_SECTIONS, PERM_APPROVE, PERM_MANAGE, PERM_SUBMIT, SETTING_SECTIONS } from './labels.js';
import useQcc from './useQcc.js';
import useEditQcc from './useEditQcc';
import DashboardQcc from './DashboardQcc';

const TITLE = 'QCC';
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };

export default function ActivityQcc() {
  const { tr, role, tab, setTab, sec, year, yearPick, q, setQ, tick, reload, sharedSec, planSec, teamSec, st, plan, team } = useActivityPage(
    { code: ACT_CODE, title: TITLE, setting: SETTING_SECTIONS, dashboard: DASH_SECTIONS, edit: EDIT_SECTIONS });
  const canManage = canSeeded(PERM_MANAGE[0], PERM_MANAGE[1], role);
  const canSubmit = canSeeded(PERM_SUBMIT[0], PERM_SUBMIT[1], role);
  const canApprove = canSeeded(PERM_APPROVE[0], PERM_APPROVE[1], role);

  const data = useQcc(year, tick, !sharedSec);
  const ed = useEditQcc({ sec, tab, year, yearPick, canManage, canSubmit, canApprove, data, q, reload });

  const refresh = { key: 'refresh', label: 'รีเฟรช', onClick: reload };
  const tools = tab === 'edit' ? [refresh, ...ed.tools]
    : planSec ? [refresh, ...plan.tools]
    : teamSec ? [refresh, ...team.tools]
    : sec === 'strategy' && tab === 'setting' ? [{ key: 'refresh', label: 'รีเฟรช', onClick: st.reload }, ...st.tools]
    : [refresh];

  const plain = tab === 'dashboard' || planSec || teamSec;
  return (
    <Page top="flush">
      <PageHeader layout="std" icon="👥" title={TITLE} tabs={ACTIVITY_TABS} tab={tab} onTab={setTab} tools={tools} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={plain ? { display: 'flex', flexDirection: 'column', gap: 12 } : card}>
        {tab === 'dashboard' && sec === 'strategy' && <StrategyBook key={tick} code={ACT_CODE} title={TITLE} />}
        {tab === 'dashboard' && !sharedSec && <DashboardQcc sec={sec} year={year} yearPick={yearPick} data={data} q={q} />}
        {tab === 'setting' && sec === 'strategy' && st.body}
        {planSec && plan.body}
        {teamSec && team.body}
        {ed.body}
      </div>
      {ed.modal}
    </Page>
  );
}
