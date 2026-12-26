/* ══ ✅ ตรวจประเมินกลาง (/activity-audit · 2026-12-26 · คำสั่ง user) ══
   "มีกิจกรรมอื่นๆ อยากนำไปใช้ เช่น Lean อยากไปตรวจตามพื้นที่ Safety … ออกแบบตารางกลาง และเลือกกิจกรรม หัวข้อย่อย"
   · กิจกรรม → หัวข้อย่อย → ข้อตรวจ (กี่ข้อก็ได้) · คะแนน 1–5 · 5S ยังใช้หน้าของตัวเอง
   · สิทธิ์มาจากทีมของปี (`act_team`) ผ่าน `chk_rights` · 📄 docs/modules/activity-audit.md */
import { useState } from 'react';
import Page from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import NoticeBar from '../../components/NoticeBar';
import { supabase } from '../../supabaseClient';
import useTabParam from '../../utils/useTabParam';
import { yearDisplay } from '../../utils/dateFormat';
import { localDateStr } from '../../utils/workDate';
import { tr } from '../../utils/i18n';
import { Blank } from '../storeUsage/suUi';
import { NOT_CENTRAL, PAGE_TABS } from './chk.js';
import { loadBase, useLoad } from './useChk.js';
import { sel } from './parts';
import { CheckTab, IssueTab, PeopleTab, ResultTab } from './tabs';
import FormTab from './FormTab';

const THIS_YEAR = Number(localDateStr().slice(0, 4));
const loadActs = async () => {
  const { data, error } = await supabase.from('act_activity').select('code, name, sort_order').eq('is_active', true).order('sort_order');
  if (error) throw new Error(error.message);
  return data;
};

export default function ActivityAudit() {
  const [tab, setTab] = useTabParam(PAGE_TABS.map(t => t.key), 'check');
  const [q, setQ] = useState('');
  const [year, setYear] = useState(THIS_YEAR);
  const [code, setCode] = useState('act07');
  const [tick, setTick] = useState(0);
  const reload = () => setTick(t => t + 1);
  const acts = useLoad('acts', tick, loadActs);
  const list = (acts.data || []).filter(a => !NOT_CENTRAL.includes(a.code));
  const activity = list.find(a => a.code === code) || list[0];
  const scope = activity ? `${activity.code}|${year}` : null;
  const base = useLoad(scope, tick, () => loadBase(activity.code, year));
  const err = acts.err || base.err;

  const yearPick = (
    <select style={sel} value={year} onChange={e => setYear(Number(e.target.value))} aria-label={tr('ปี')}>
      {[THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1].map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}
    </select>);
  const lead = <>
    <select style={sel} value={activity?.code || ''} onChange={e => setCode(e.target.value)} aria-label={tr('กิจกรรม')}>
      {list.map(a => <option key={a.code} value={a.code}>{a.name}</option>)}
    </select>{yearPick}</>;
  const Tab = { check: CheckTab, issue: IssueTab, result: ResultTab, form: FormTab }[tab];

  return (
    <Page top="flush">
      <PageHeader layout="std" icon="✅" title={tr('ตรวจประเมิน')} tabs={PAGE_TABS} tab={tab} onTab={setTab} tools={[{ key: 'refresh', label: 'รีเฟรช', onClick: reload }]} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      {err ? <NoticeBar tone="bad">{tr('อ่านข้อมูลไม่สำเร็จ')}: {err}</NoticeBar>
        : tab === 'people' ? (acts.data ? <PeopleTab year={year} yearPick={yearPick} acts={acts.data} q={q} tick={tick} /> : <Blank>{tr('กำลังโหลด…')}</Blank>)
          : base.data ? <Tab key={scope} activity={activity} year={year} base={base.data} lead={lead} q={q} tick={tick} reload={reload} /> : <Blank>{tr('กำลังโหลด…')}</Blank>}
    </Page>
  );
}
