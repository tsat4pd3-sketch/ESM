/* ══ 🧑‍🔧 Store Usage › ตั้งค่า › ผู้ดูแล (`su_keepers` · 25/12 · คำสั่ง user "จะมีการกำหนดผู้ดูแล Store usage") ══
   ผู้ดูแล = คนที่ตัดสิน MAX · เปิดสั่งซื้อ · รับเข้า · จ่ายของ · ยังไม่ตั้งใครเลย = ทุกคนที่มีสิทธิ์สโตร์ทำได้ (จอต้องเขียนบอก)
   🔴 รายชื่อ "จำกัด" คนที่มี su:store เท่านั้น ไม่ได้แจกสิทธิ์ — คนที่ไม่มี su:store เพิ่มไม่ได้ (`su_is_keeper()`) */
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import PersonSelect from '../../components/PersonSelect';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import { usePageTools } from '../../components/Page';
import useRowPick from '../../components/RowPick';
import { toast } from '../../components/Toast';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { can } from '../../utils/permissions';
import { tr } from '../../utils/i18n';
import { card, th, td, Chip, Notice } from './suUi';

export default function KeepersSetting({ keepers, canSetting, q, onChanged }) {
  const [form, setForm] = useState(null);   // { person, backup }
  const [busy, setBusy] = useState(false);
  const rows = keepers.rows.filter(k => !q || String(k.profiles?.full_name || '').toLowerCase().includes(q.trim().toLowerCase()));
  const pick = useRowPick(rows, k => k.user_id);

  const add = async () => {
    const p = form.person;
    if (!p?.uid) { toast.error(tr('เลือกชื่อจากทะเบียนผู้ใช้ก่อน (ต้องมีบัญชีเข้าระบบ)')); return; }
    if (keepers.rows.some(k => k.user_id === p.uid)) { toast.error(`${p.name} ${tr('อยู่ในรายชื่อแล้ว')}`); return; }
    const personId = p.uid;   // คนที่ถูกเลือก ไม่ใช่ผู้ล็อกอิน
    setBusy(true);
    const pr = await supabase.from('profiles').select('full_name, role').eq('id', personId).maybeSingle();
    if (pr.error || !pr.data) { setBusy(false); toast.error(`${tr('ตรวจสิทธิ์ของคนนี้ไม่ได้')}${pr.error ? `: ${pr.error.message}` : ''}`); return; }
    if (!can('su', 'store', pr.data.role)) { setBusy(false); toast.error(`${p.name} ${tr('ยังไม่มีสิทธิ์สโตร์ (su:store) — ให้ผู้ดูแลระบบเปิดสิทธิ์ก่อน')}`); return; }
    const res = await supabase.from('su_keepers').insert({ user_id: p.uid, is_backup: form.backup }).select('user_id');
    setBusy(false);
    if (!checkWrite(res, tr('เพิ่มผู้ดูแล'))) return;
    toast.success(`${tr('เพิ่ม')} ${p.name} ${tr('แล้ว')}`); setForm(null); onChanged();
  };
  const flip = async (k) => {
    setBusy(true);
    const res = await supabase.from('su_keepers').update({ is_backup: !k.is_backup }).eq('user_id', k.user_id).select('user_id');
    setBusy(false);
    if (checkWriteRows(res, tr('แก้ผู้ดูแล'))) onChanged();
  };
  const remove = async (k) => {
    const last = keepers.rows.length === 1;
    if (!await askConfirm({ title: tr('เอาออกจากผู้ดูแล'), message: `${k.profiles?.full_name || k.user_id}${last ? `\n⚠ ${tr('เป็นคนสุดท้ายในรายชื่อ — หลังลบ ทุกคนที่มีสิทธิ์สโตร์จะทำได้เหมือนเดิม')}` : ''}`, okLabel: tr('เอาออก'), danger: true })) return;
    setBusy(true);
    const res = await supabase.from('su_keepers').delete().eq('user_id', k.user_id).select('user_id');
    setBusy(false);
    if (checkWriteRows(res, tr('เอาออกจากผู้ดูแล'))) onChanged();
  };
  const hosted = usePageTools(canSetting ? [
    { key: 'add', label: 'เพิ่มผู้ดูแล', disabled: busy || !!keepers.err, onClick: () => setForm({ person: null, backup: false }) },
    pick.tool('edit', flip, { label: 'สลับ หลัก / สำรอง', disabled: busy }),
    pick.tool('delete', remove, { label: 'เอาออกจากผู้ดูแล', disabled: busy }),
  ].filter(Boolean) : null);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      {keepers.err && <Notice tone="bad">{tr('อ่านรายชื่อผู้ดูแลไม่สำเร็จ:')} {keepers.err}</Notice>}
      {!keepers.err && !keepers.loading && !keepers.rows.length && <Notice tone="none">{tr('ยังไม่ได้ตั้งผู้ดูแล — ตอนนี้ทุกคนที่มีสิทธิ์สโตร์ตัดสิน/สั่งซื้อ/รับเข้า/จ่ายได้ · เพิ่มคนแรกแล้วจะเหลือเฉพาะคนในรายชื่อ')}</Notice>}
      {keepers.rows.length === 1 && <Notice tone="warn">{tr('มีผู้ดูแลคนเดียว — ใบจองที่คนนี้เปิดเองจะไม่มีใครตัดสินได้ ควรตั้งผู้ดูแลสำรองอีกคน')}</Notice>}
      {!hosted && canSetting && <div><button type="button" className="pg-btn" onClick={() => setForm({ person: null, backup: false })}>{tr('เพิ่ม')}</button></div>}
      {rows.length > 0 && (
        <div className="card" style={{ ...card, padding: 0, overflowX: 'auto' }}>
          <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['ชื่อ', 'ส่วนงาน', 'บทบาท'].map(h => <th key={h} style={th}>{tr(h)}</th>)}{!pick.on && canSetting && <th style={th} />}</tr></thead>
            <tbody>{rows.map(k => (
              <tr key={k.user_id} {...pick.row(k)}>
                <td style={{ ...td, fontWeight: 600 }}>{k.profiles?.full_name || k.user_id}</td><td style={td}>{k.profiles?.section || '—'}</td>
                <td style={td}><Chip tone={k.is_backup ? 'none' : 'good'}>{k.is_backup ? tr('ผู้ดูแลสำรอง') : tr('ผู้ดูแลหลัก')}</Chip></td>
                {!pick.on && canSetting && <td style={td}><span style={{ display: 'inline-flex', gap: 6 }}><button type="button" className="pg-btn sm" disabled={busy} onClick={() => flip(k)}>{tr('สลับ')}</button><button type="button" className="pg-btn sm" disabled={busy} onClick={() => remove(k)}>{tr('ลบ')}</button></span></td>}
              </tr>))}</tbody>
          </table>
        </div>)}
      {form && (
        <Modal title={tr('เพิ่มผู้ดูแล Store Usage')} busy={busy} onClose={() => setForm(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setForm(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" disabled={busy || !form.person} onClick={add}>{tr('บันทึก')}</BusyButton></>}>
          <div style={{ display: 'grid', gap: 12, minHeight: 220, alignContent: 'start' }}>
            <PersonSelect source="profiles" allowFree={false} value={form.person?.name || ''} onChange={p => setForm(f => ({ ...f, person: p?.uid ? p : null }))} />
            <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={form.backup} onChange={e => setForm(f => ({ ...f, backup: e.target.checked }))} />{tr('เป็นผู้ดูแลสำรอง')}</label>
          </div>
        </Modal>)}
    </div>
  );
}
