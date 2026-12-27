/* ══ 📘 กลยุทธ์ แผน-สโตร์ (/logistic-strategy) — 2026-11-29 · คำสั่ง user "ใน แผน-สโตร์ เพิ่ม กลยุทธ์ ก่อน Sale & Marketing" ══
   · หัวข้อ "กลยุทธ์" อยู่หน้าสุดของ Sub Bar หมวดแผน-สโตร์ (`NAV_SUB_ORDER` ใน App.jsx)
   · ของกลางชุดเดียวกับกลยุทธ์กิจกรรม: PDF 16:9 ไม่เกิน 5 หน้า · เปิดแบบ e-book (`StrategyBook`) · อัปโหลด/เปลี่ยน/ลบ (`useStrategySetting`)
   · ข้อมูล = ตาราง `act_strategy` รหัส `act90` (แถว act_activity "แผน-สโตร์" · ไม่ใช่กิจกรรม ไม่อยู่ในเมนูกิจกรรม)
   · แท็บ: กลยุทธ์ (ดู) · Setting (อัปโหลด) · สิทธิ์เขียน = `act_5s:manage` ชั่วคราว (ตรงกับ RLS ของ act_strategy) */
import { useContext, useState } from 'react';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import { StrategyBook } from '../components/StrategyBook';
import { UserContext } from '../App';
import useTabParam from '../utils/useTabParam';
import useStrategySetting from '../utils/useStrategySetting';
import { canActShared } from '../utils/permissions';
import useLang from '../utils/useLang';

const CODE = 'act90';
const TABS = [{ key: 'view', label: 'กลยุทธ์' }, { key: 'setting', label: 'Setting' }];

export default function LogisticStrategy() {
  const { tr } = useLang();
  const { role } = useContext(UserContext);
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), TABS[0].key);
  const title = tr('กลยุทธ์ แผน-สโตร์');
  const canEdit = canActShared(CODE, role);
  const st = useStrategySetting(CODE, title, canEdit);
  const [tick, setTick] = useState(0);
  const tools = tab === 'setting'
    ? [{ key: 'refresh', label: 'รีเฟรช', onClick: st.reload }, ...st.tools]
    : [{ key: 'refresh', label: 'รีเฟรช', onClick: () => setTick(t => t + 1) }];
  const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg, 12px)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 };
  return (
    <Page top="flush">
      <PageHeader layout="std" icon="📘" title={title} tabs={TABS.map(t => ({ ...t, label: tr(t.label) }))} tab={tab} onTab={setTab} tools={tools} />
      {tab === 'setting'
        ? <div style={card}>{st.body}</div>
        : <StrategyBook row2={false} key={tick} code={CODE} title={title} />}
    </Page>
  );
}
