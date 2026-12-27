/* ══ 🛡️ KYT (act04) — กิจกรรมย่อยใน Safety (`/activity-safety?tab=kyt`) · 06/12 · ย้ายเข้า Safety 26/12 (คำสั่ง user) ══
   "ฟอร์ม KYT ออกแบบฟอร์ม แต่ละแผนกจะแต่งตั้งทีม ทำ KYT เดือนละครั้ง" (แทน Google Form "KYT Form Online")
   user เคาะ 06/12: วิดีโออัปเข้า ESM ≤ 10 MB · ไม่มีขั้นตรวจ (ส่ง = นับ) · เริ่มใหม่ในระบบ (ไม่นำเข้าคำตอบเก่า)
   · หัวข้อ (`SAFETY_SUBS`): ภาพรวม · ผลงาน KYT (DashboardKyt) · บันทึก KYT รายเดือน (useEditKyt) · ทีม KYT รายแผนก (useGroupSetting)
   · กลยุทธ์ / แผนงาน / คณะกรรมการ = ของ Safety ชุดเดียว · ลิงก์เดิม /activity-kyt เด้งมาที่นี่
   · ข้อมูล: act04_group · act04_member · act04_kyt + bucket act-kyt (MAIN · migration 20261206b_act04_kyt_main.sql)
   · สิทธิ์: page:/activity-kyt (เห็นเมนู) · act_kyt:manage (ตั้งทีม + ทุกแผนก) · act_kyt:submit (ส่งของทีมในส่วนงานตัวเอง) */
import { useCallback, useContext, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { UserContext } from '../../App';
import Page from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import { yearDisplay } from '../../utils/dateFormat';
import { useNavSubItems } from '../../utils/navSubItems';
import { canSeeded } from '../../utils/permissions';
import useLang from '../../utils/useLang';
import { PERM_MANAGE, PERM_SUBMIT } from './labels.js';
import useKyt from './useKyt.js';
import useGroupSetting from './useGroupSetting';
import useEditKyt from './useEditKyt';
import DashboardKyt from './DashboardKyt';

const THIS_YEAR = new Date().getFullYear();
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };

/** @param {{ tabs: any[], tab: string, onTab: (k: string) => void, sections: { key: string, label: string }[] }} p */
export default function ActivityKyt({ tabs, tab, onTab, sections: list }) {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const { role } = useContext(UserContext);
  const [sp] = useSearchParams();
  const sections = useMemo(() => list.map(s => ({ key: s.key, label: tr(s.label) })), [list, tr]);
  useNavSubItems(pathname, tab, 'sec', sections, { all: false });
  const sec = (sections.find(s => s.key === sp.get('sec')) || sections[0]).key;

  const [year, setYear] = useState(THIS_YEAR);
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const yearPick = (
    <select style={sel} value={year} onChange={e => setYear(Number(e.target.value))} aria-label={tr('ปี')}>
      {[THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2].map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}
    </select>
  );
  const canManage = canSeeded(PERM_MANAGE[0], PERM_MANAGE[1], role);
  const canSubmit = canSeeded(PERM_SUBMIT[0], PERM_SUBMIT[1], role);

  const data = useKyt(year, tick, true);
  const grp = useGroupSetting({ year, yearPick, canEdit: canManage, data, q, reload, active: sec === 'groups' });
  const ed = useEditKyt({ active: sec === 'record', year, yearPick, canManage, canSubmit, data, q, reload });
  const show = sec === 'summary' || sec === 'works';
  const tools = [{ key: 'refresh', label: 'รีเฟรช', onClick: reload }, ...(sec === 'record' ? ed.tools : sec === 'groups' ? grp.tools : [])];

  return (
    <Page top="flush">
      <PageHeader layout="std" icon="🦺" title="Safety" tabs={tabs} tab={tab} onTab={onTab} tools={tools} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={show ? { display: 'flex', flexDirection: 'column', gap: 12 } : card}>
        {show && <DashboardKyt sec={sec} year={year} yearPick={yearPick} data={data} q={q} />}
        {grp.body}
        {ed.body}
      </div>
      {ed.modal}
    </Page>
  );
}
