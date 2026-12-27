/* ══ ⚙️ Smart Factory › Setting › ประเภทงานเสีย / ประเภท Breakdown (07/12 · คำสั่ง user · loop smf01) ══
   🔴 ทะเบียนชุดเดียวกับ Daily Report › Setup (`dr_defect_types` / `dr_downtime_types` ฝั่ง Product DB) — วางแผงตัวเดียวกัน ห้ามมีชุดที่ 2
   · สิทธิ์แก้ = daily_report:setup เหมือนเดิม (ของเจ้าของทะเบียน · act_smf:manage ไม่ได้แจกสิทธิ์แก้ทะเบียนนี้)
   · Breakdown 3 กลุ่มตามจอเดิม: Break on plan = หมวด "ในแผน" · Break unplan = "นอกแผน" · Break line Alarm = รอสัญญาณ PLC (user เคาะ 07/12 "รอ PLC") */
import { useContext } from 'react';
import { UserContext } from '../../App';
import { tr } from '../../utils/i18n';
import { can } from '../../utils/permissions';
import { DefectTypeSetup, DowntimeTypeSetup } from '../dailyReport/SetupTab';
import ActFilterBar from '../../components/ActFilterBar';

const note = { fontSize: 12, color: 'var(--muted)' };
const groupCard = (tone) => ({ flex: '1 1 220px', padding: '8px 10px', borderRadius: 'var(--r-md)', border: `1px solid var(--${tone}-line)`, background: `var(--${tone}-dim)` });

function EditNote({ role }) {
  return can('daily_report', 'setup', role) ? null
    : <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — แก้ทะเบียนนี้ต้องมีสิทธิ์ตั้งค่า Daily Report (daily_report:setup)')}</div>;
}

export function SmfDefectSetting() {
  const { role } = useContext(UserContext);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <ActFilterBar />
      <div style={note}>{tr('ทะเบียนเดียวกับ Daily Report › ตั้งค่า › ประเภทงานเสีย — แก้ที่นี่หรือที่นั่นก็เห็นเหมือนกัน · ใช้ทั้งการลงของเสีย, %Q และพาเรโต NG ของ Smart OEE')}</div>
      <EditNote role={role} />
      <DefectTypeSetup role={role} />
    </div>
  );
}

export const BREAK_GROUPS = { planned: 'Break on plan · ในแผน', unplanned: 'Break unplan · นอกแผน' };

export function SmfBreakdownSetting() {
  const { role } = useContext(UserContext);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <ActFilterBar />
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <div style={groupCard('blue')}><b style={{ color: 'var(--blue)' }}>Break on plan</b><div style={note}>{tr('ประเภท downtime หมวด "ในแผน" (พัก · ประชุม · Set up ตามแผน)')}</div></div>
        <div style={groupCard('red')}><b style={{ color: 'var(--red)' }}>Break unplan</b><div style={note}>{tr('ประเภท downtime หมวด "นอกแผน" (เครื่องเสีย · แม่พิมพ์ · รอของ)')}</div></div>
        <div style={groupCard('amber')}><b style={{ color: 'var(--amber)' }}>Break line Alarm</b><div style={note}>{tr('มาจากสัญญาณ PLC (Node-RED) — จะขึ้นเมื่อเชื่อม PLC · ยังไม่มีประเภทให้ตั้ง')}</div></div>
      </div>
      <div style={note}>{tr('ทะเบียนเดียวกับ Daily Report › ตั้งค่า › ประเภท Downtime — หมวด ในแผน/นอกแผน ใช้คิด %A ของ OEE')}</div>
      <EditNote role={role} />
      <DowntimeTypeSetup role={role} catLabels={BREAK_GROUPS} />
    </div>
  );
}
