/* ══ 🦺 กิจกรรม Safety (act11) — Dashboard · Edit Data · Setting + กิจกรรมย่อย (26/12 · คำสั่ง user) ══
   "KYT คือหนึ่งในกิจกรรม Safety" · "มันจะมีกิจกรรมอื่นๆ ใน Safety อีก" — รูปแบบเดียวกับ VSM ใน Lean
   · 3 ส่วนแรก = หน้ากิจกรรมของกลาง (`pages/Activity.jsx`) · กิจกรรมย่อย = `BODY` ข้างล่าง (ทะเบียน `SAFETY_SUBS` ใน `utils/activityPages.js`)
   · แท็บกรองด้วย `perm` — คนที่มีแค่สิทธิ์ KYT เห็นเฉพาะ KYT */
import { Suspense, lazy, useContext, useMemo } from 'react';
import { UserContext } from '../../App';
import useTabParam from '../../utils/useTabParam';
import { hasPermission } from '../../utils/permissions';
import { SAFETY_SUBS, SAFETY_TABS } from '../../utils/activityPages';
import { tr } from '../../utils/i18n';
import Activity from '../Activity';

const Kyt = lazy(() => import('../activityKyt/ActivityKyt'));
const BODY = { kyt: (p) => <Kyt {...p} /> };

export default function ActivitySafety() {
  const { role } = useContext(UserContext);
  const tabs = useMemo(() => SAFETY_TABS.filter(t => hasPermission(t.perm, role)), [role]);
  const [tab, setTab] = useTabParam(tabs.map(t => t.key), tabs[0]?.key);
  const sub = SAFETY_SUBS.find(s => s.key === tab);
  return sub
    ? <Suspense fallback={<div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>}>{BODY[sub.key]({ tabs, tab, onTab: setTab, sections: sub.sections })}</Suspense>
    : <Activity tabs={tabs} />;
}
