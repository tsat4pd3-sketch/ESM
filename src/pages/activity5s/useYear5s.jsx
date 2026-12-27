/* ══ ⚙️ 5S › Setting › ตั้งค่ารายปี (27/12 · คำสั่ง user "เกณฑ์ผ่านของแต่ละปี ประธานจะตั้ง target") — 1 แถวต่อปี = ไฟล์กลยุทธ์ + เกณฑ์ผ่าน 4 ค่า ══
   รูปเดียวกับ Lean/Safety (`activityAudit/useYearSetting.jsx`) ต่างที่ 5S เก็บใน `act02_setting` และแยก Self/Committee × โรงงาน/สำนักงาน (`passOf` ใน dash.js อ่านคีย์ชุดเดียวกัน)
   เขียนได้ = ประธาน · รองประธาน · ผู้ประสานงานของปี หรือสิทธิ์ `act_5s:manage` (policy `act02_setting_write`) */
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import Field from '../../components/Field';
import BusyButton from '../../components/BusyButton';
import NoticeBar from '../../components/NoticeBar';
import useStrategySetting from '../../utils/useStrategySetting';
import { askConfirm } from '../../utils/askConfirm';
import { checkWriteRows } from '../../utils/dbWrite';
import { yearDisplay } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { Body } from '../storeUsage/suUi';
import { useLoad } from '../activityAudit/useChk.js';
import { StrategyFileField } from '../activityAudit/useYearSetting';
import { inp } from '../activityAudit/parts';
import { PASS_FIELDS, passKey, passRows } from './dash.js';
import { ACT_CODE } from './labels';
import { stamp } from './sections';

function Year5sModal({ year: first, isNew, targets, pdf, onClose, onDone }) {
  const [year, setYear] = useState(first);
  const [typed, setTyped] = useState({});
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const saved = targets.find(t => t.year === year) || {};
  const val = (k) => typed[k] ?? saved[k] ?? '';
  const changed = PASS_FIELDS.filter(f => String(val(f.key)) !== String(saved[f.key] ?? ''));
  const good = PASS_FIELDS.every(f => val(f.key) !== '' && Number(val(f.key)) > 0 && Number(val(f.key)) <= 100);
  const old = pdf.rows.find(r => r.year === year);
  const save = async () => {
    if (file && old && !await askConfirm(`${tr('ปี')} ${yearDisplay(year)} ${tr('มีเอกสารกลยุทธ์แล้ว — อัปโหลดไฟล์ใหม่ทับ?')}`)) return;
    if (changed.length) {
      setBusy(true);
      const res = await supabase.from('act02_setting').upsert(changed.map(f => ({ setting_key: passKey(f.key, year), setting_value: String(Number(val(f.key))), ...stamp() })), { onConflict: 'setting_key' }).select('setting_key');
      setBusy(false);
      if (!checkWriteRows(res, tr('บันทึกเกณฑ์'))) return;
      toast.success(tr('บันทึกแล้ว'));
    }
    onDone();
    if (file) pdf.save(file, year);
  };
  const now = new Date().getFullYear();
  return (
    <Modal width={560} busy={busy} dirty={changed.length > 0 || !!file} onClose={onClose} title={`${tr('ตั้งค่ารายปี')} 5S ${yearDisplay(year)}`}
      footer={<><button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ยกเลิก')}</button>
        <BusyButton variant="primary" busy={busy} disabled={!(changed.length || file) || (changed.length > 0 && !good)} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
      <Body>
        {isNew && <Field label={tr('ปี')}><select style={inp} value={year} onChange={e => { setTyped({}); setFile(null); setYear(Number(e.target.value)); }}>
          {Array.from({ length: 9 }, (_, i) => now + 2 - i).map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}</select></Field>}
        <StrategyFileField can={pdf.can} busy={busy} old={old} file={file} onFile={setFile} />
        {PASS_FIELDS.map(f => (
          <Field key={f.key} label={`${tr('เกณฑ์ผ่าน (%)')} ${tr(f.label)}`}><input type="number" min="1" max="100" style={inp} value={val(f.key)} onChange={e => { const v = e.target.value; setTyped(x => ({ ...x, [f.key]: v })); }} /></Field>
        ))}
      </Body>
    </Modal>
  );
}

const COLS = PASS_FIELDS.map(f => ({ label: f.label, width: 170, get: (t) => (t?.[f.key] == null ? '-' : `${t[f.key]}%`) }));

/** คืน { tools, body, reload } รูปเดียวกับ `useStrategySetting` */
export default function useYear5s(canEdit, active) {
  const [open, setOpen] = useState(null);   // { year, isNew }
  const [tick, setTick] = useState(0);
  const l = useLoad(active ? ACT_CODE : null, tick, async () => {
    const r = await supabase.from('act02_setting').select('setting_key, setting_value').like('setting_key', 'pass_%');
    if (r.error) throw new Error(r.error.message);
    return passRows(r.data);
  });
  const targets = l.data || [];
  const st = useStrategySetting(ACT_CODE, '5S', canEdit, { rows: targets, cols: COLS, open: (year, isNew) => canEdit && l.data && setOpen({ year, isNew }) });
  return { ...st, reload: () => { setTick(t => t + 1); st.reload(); }, tools: st.tools.map(t => (!canEdit && ['add', 'edit'].includes(t.key) ? { ...t, disabled: true, why: 'ไม่มีสิทธิ์แก้ 5S' } : t)), body: <>
    {l.err && <NoticeBar tone="bad">{tr('อ่านข้อมูลไม่สำเร็จ')}: {l.err}</NoticeBar>}
    {st.body}
    {open && <Year5sModal {...open} targets={targets} pdf={{ can: canEdit, rows: st.rows, save: st.prepare }} onClose={() => setOpen(null)} onDone={() => { setOpen(null); setTick(t => t + 1); }} />}
  </> };
}
