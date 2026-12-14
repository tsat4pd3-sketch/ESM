/* ══ ⚙️ SiteConfigNote — "ค่าตั้งนี้มาจากไหน" บนแผงตั้งค่า (ระบบกรุ๊ปบน INET · ขั้น E4 · 2026-12-14) ══
   ระบบเดิม (`IS_GROUP` false) = ไม่วาดอะไรเลย · INET = แถบเดียว (NoticeBar info) + ปุ่ม "ใช้ค่ากรุ๊ป" เมื่อไซต์ทับไว้
   ใช้:  <SiteConfigNote client={supabase} table="qa_fme_config" id={1} version={cfgVer} onReset={load} />
   · version = เลขที่จอ bump หลังบันทึก (สถานะเปลี่ยนจาก "ค่ากรุ๊ป" → "ค่าของไซต์")
   📄 src/utils/siteConfig.js */
import { useEffect, useState } from 'react';
import { IS_GROUP } from '../appPlatform';
import NoticeBar from './NoticeBar';
import { toast } from './Toast';
import { askConfirm } from '../utils/askConfirm';
import { tr } from '../utils/i18n';
import { siteConfigState, siteConfigLabel, resetSiteConfig } from '../utils/siteConfig';

export default function SiteConfigNote({ client, table, id, version = 0, onReset, canEdit = true, style }) {
  const [state, setState] = useState(null);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!IS_GROUP) return undefined;
    let alive = true;
    siteConfigState(client, table, id).then((s) => { if (alive) setState(s); });
    return () => { alive = false; };
  }, [client, table, id, version, tick]);

  if (!IS_GROUP || !state) return null;
  const reset = async () => {
    if (!(await askConfirm({ title: tr('ใช้ค่ากรุ๊ปแทนค่าของไซต์นี้?'), message: tr('ค่าที่ไซต์นี้ตั้งไว้จะถูกลบ แล้วใช้ค่ากรุ๊ปล่าสุดแทน'), okLabel: tr('ใช้ค่ากรุ๊ป') }))) return;
    setBusy(true);
    const { data, error } = await resetSiteConfig(client, table, id);
    setBusy(false);
    if (error) { toast.error(`${tr('คืนค่าไม่สำเร็จ')}: ${error.message}`); return; }
    if (!data) { toast.error(tr('ไม่มีแถวของไซต์ให้ลบ หรือไม่มีสิทธิ์')); return; }
    toast.success(tr('กลับไปใช้ค่ากรุ๊ปแล้ว'));
    setTick((t) => t + 1);
    onReset?.();
  };
  const action = state.from === 'site' && canEdit && !busy ? { label: 'ใช้ค่ากรุ๊ป', onClick: reset, title: tr('ลบค่าของไซต์นี้ แล้วใช้ค่ากรุ๊ป') } : null;
  return (
    <NoticeBar tone={state.from === 'none' ? 'warn' : 'info'} icon="🏢" action={action} style={style}>
      {siteConfigLabel(state)}
    </NoticeBar>
  );
}
