/* 🔎 ช่องเลือกวัสดุจากทะเบียน su_items (26/12) — ใช้ที่ "เพิ่มรายการ" ของหน่วยงาน และของใบสั่งซื้อ · skip = id ที่มีอยู่แล้ว */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import SearchSelect from '../../components/SearchSelect';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import { fetchAllPages } from '../../utils/fetchByIds';
import { checkWrite } from '../../utils/dbWrite';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { QtyInput } from './suUi';
import Field from '../../components/Field';

export default function SuItemPick({ value, onPick, skip }) {
  const [st, setSt] = useState({ rows: [], err: '', loading: true });
  useEffect(() => {
    let alive = true;
    fetchAllPages(() => supabase.from('su_items').select('id, mat_no, name, uom, unit_price, store_qty, pack_qty, order_rule').eq('is_active', true))
      .then(r => { if (alive) setSt({ rows: r.rows, err: r.error ? String(r.error) : '', loading: false }); });
    return () => { alive = false; };
  }, []);
  const options = useMemo(() => st.rows.filter(r => !skip?.has(r.id)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'th'))
    .map(r => ({ id: r.id, label: r.name, code: r.mat_no, sub: r.uom, keywords: r.mat_no, item: r })), [st.rows, skip]);
  return <SearchSelect value={value || ''} options={options} onChange={({ opt }) => onPick(opt?.item || null)} placeholder={st.loading ? tr('กำลังโหลด…') : tr('ค้นชื่อ หรือเลข MAT')}
    emptyText={tr('ไม่พบในทะเบียน — เพิ่มได้ที่ คลัง › วัสดุ')} loadFail={st.err ? `${tr('โหลดทะเบียนวัสดุไม่สำเร็จ:')} ${st.err}` : ''} />;
}

/** ป๊อปอัป "เพิ่มรายการของหน่วยงาน" → su_cc_items (คงเหลือเริ่มที่ 0 · นับจริงที่ คลัง › ปรับสต๊อก) */
export function AddDeptItem({ cc, dept, item = null, have, onClose, onDone }) {
  const [f, setF] = useState({ item, max: '', min: '' });
  const [busy, setBusy] = useState(false);
  const n = (v) => (v === '' ? null : Number(v));
  const bad = [f.max, f.min].some(v => v !== '' && !(Number(v) >= 0)) || (f.max !== '' && f.min !== '' && Number(f.min) > Number(f.max));
  const save = async () => {
    setBusy(true);
    const res = await supabase.from('su_cc_items').insert({ cost_center: cc, item_id: f.item.id, max_qty: n(f.max), min_qty: n(f.min) }).select('id');
    setBusy(false);
    if (!checkWrite(res, tr('เพิ่มรายการของหน่วยงาน'))) return;
    toast.success(`${tr('เพิ่มแล้ว')} · ${f.item.name}`); onDone();
  };
  return (
    <Modal title={tr('เพิ่มรายการของหน่วยงาน')} sub={dept} busy={busy} onClose={onClose}
      footer={<><button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ยกเลิก')}</button><BusyButton variant="primary" disabled={busy || !f.item || bad} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, minHeight: 260, alignContent: 'start' }}>
        <Field label={tr('รายการ')}><SuItemPick value={f.item?.id} skip={have} onPick={item => setF(x => ({ ...x, item }))} /></Field>
        <Field label={tr('MAX')}><QtyInput value={f.max} onChange={e => setF(x => ({ ...x, max: e.target.value }))} style={{ width: '100%' }} /></Field>
        <Field label={tr('MIN')}><QtyInput bad={bad} value={f.min} onChange={e => setF(x => ({ ...x, min: e.target.value }))} style={{ width: '100%' }} /></Field>
        {bad && <span style={{ fontSize: 12, color: 'var(--red)' }}>{tr('MIN ต้องไม่เกิน MAX และไม่ติดลบ')}</span>}
      </div>
    </Modal>
  );
}
