/* ══ 🧩 ส่วนที่หน้ากิจกรรมทุกหน้าเหมือนกัน (100P · Kaizen · KYT · QCC) — 21/12 รวม 4 สำเนา ══
   แท็บ 3 ใบ · เมนูย่อย `?sec=` · ปี · คำค้น · รีเฟรช · ของกลาง 3 ส่วน (กลยุทธ์ · แผนงาน · ทีม)
   หน้าใหม่ = เรียกตัวนี้ แล้วเขียนเฉพาะข้อมูล/ฟอร์มของกิจกรรมนั้น */
import { useCallback, useContext, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { UserContext } from '../App';
import { ACTIVITY_TABS } from './activityPages';
import { yearDisplay } from './dateFormat';
import { useNavSubItems } from './navSubItems';
import { canSeeded } from './permissions';
import useLang from './useLang';
import usePlanSetting from './usePlanSetting';
import useStrategySetting from './useStrategySetting';
import useTabParam from './useTabParam';
import useTeamSetting from './useTeamSetting';

const THIS_YEAR = new Date().getFullYear();
const SHARED = new Set(['strategy', 'plan', 'team']);
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };

/** @param {{ code, title, setting, dashboard, edit }} cfg — รหัส/ชื่อกิจกรรม + ส่วนย่อยของแต่ละแท็บ */
export default function useActivityPage({ code, title, setting, dashboard, edit }) {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const { role } = useContext(UserContext);
  const canShared = canSeeded('act_5s', 'manage', role);
  const [tab, setTab] = useTabParam(ACTIVITY_TABS.map(t => t.key), ACTIVITY_TABS[0].key);
  const [sp] = useSearchParams();

  const sections = useMemo(() => {
    const list = tab === 'setting' ? setting : tab === 'dashboard' ? dashboard : edit;
    return list.map(s => ({ key: s.key, label: tr(s.label) }));
  }, [tab, tr, setting, dashboard, edit]);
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

  const sharedSec = SHARED.has(sec) && tab !== 'edit';
  const planSec = sec === 'plan' && sharedSec;
  const teamSec = sec === 'team' && sharedSec;
  const st = useStrategySetting(code, title, canShared);
  const plan = usePlanSetting({ dbTable: 'act_task', activity: code, year, yearPick, canEdit: canShared, tick, q, reload, active: planSec, view: tab === 'dashboard' ? 'gantt' : 'table' });
  const team = useTeamSetting({ activity: code, year, yearPick, canEdit: canShared, tick, q: '', reload, active: teamSec,
    view: tab === 'dashboard' ? 'chart' : 'table', committeeTitle: `${tr('คณะกรรมการ')} ${title}` });

  return { tr, role, tab, setTab, sec, year, yearPick, q, setQ, tick, reload, sharedSec, planSec, teamSec, st, plan, team };
}
