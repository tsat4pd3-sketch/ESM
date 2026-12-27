/* ══ 🧑‍🔧 Store Usage › คลัง › MAX/MIN + งบ › ผู้ดูแล (ป๊อปอัป · 25/12) ══
   ผู้ดูแล = คนที่ตัดสิน MAX · สั่งซื้อ · รับเข้า · เตรียม/ส่งของ (`su_keepers`) · ยังไม่ตั้ง = ทุกคนที่มี su:store
   ควรมี 2 คนขึ้นไป — ใบจองที่ผู้ดูแลเปิดเอง ต้องให้อีกคนตัดสิน (DB บังคับ) · ตั้งได้เฉพาะ su:setting */
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import PersonSelect from '../../components/PersonSelect';
import { toast } from '../../components/Toast';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { can } from '../../utils/permissions';
import { tr } from '../../utils/i18n';
import { td, Chip, Notice, Table, Body } from './suUi';
import Field from '../../components/Field';

export default function KeepersSetting({ keepers, canSetting, onChanged, onClose }) {
  const [form, setForm] = useState({ person: null, backup: false });
  const [busy, setBusy] = useState(false);
  const rows = keepers.rows;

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
    toast.success(`${tr('เพิ่ม')} ${p.name} ${tr('แล้ว')}`); setForm({ person: null, backup: false }); onChanged();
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

  return (
    <Modal title={tr('ผู้ดูแล Store Usage')} sub={tr('คนที่ตัดสิน MAX สั่งซื้อ รับเข้า และจ่ายของ')} busy={busy} onClose={onClose}
      footer={<><button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ปิด')}</button>{canSetting && <BusyButton variant="primary" disabled={busy || !form.person || !!keepers.err} onClick={add}>{tr('เพิ่ม')}</BusyButton>}</>}>
      <div style={{ minHeight: 260 }}><Body>
        {keepers.err && <Notice tone="bad">{tr('อ่านรายชื่อผู้ดูแลไม่สำเร็จ:')} {keepers.err}</Notice>}
        {!keepers.err && !keepers.loading && !rows.length && <Notice tone="info">{tr('ยังไม่ได้ตั้งผู้ดูแล — ตอนนี้ทุกคนที่มีสิทธิ์สโตร์ทำได้ เพิ่มคนแรกแล้วจะเหลือเฉพาะคนในรายชื่อ')}</Notice>}
        {rows.length === 1 && <Notice tone="warn">{tr('มีผู้ดูแลคนเดียว — ใบจองที่คนนี้เปิดเองจะไม่มีใครตัดสินได้ ควรตั้งผู้ดูแลสำรองอีกคน')}</Notice>}
        {canSetting ? <>
          <Field label={tr('เพิ่มผู้ดูแล')}><PersonSelect source="profiles" allowFree={false} value={form.person?.name || ''} onChange={p => setForm(f => ({ ...f, person: p?.uid ? p : null }))} /></Field>
          <label style={{ display: 'inline-flex', gap: 6, alignItems: 'center', fontSize: 13 }}><input type="checkbox" checked={form.backup} onChange={e => setForm(f => ({ ...f, backup: e.target.checked }))} />{tr('เป็นผู้ดูแลสำรอง')}</label>
        </> : <Notice tone="info">{tr('ตั้งผู้ดูแลได้เฉพาะผู้มีสิทธิ์ตั้งค่า (su:setting)')}</Notice>}
        {rows.length > 0 && (
          <Table cols={['ชื่อ', 'ส่วนงาน', 'บทบาท', canSetting && 'จัดการ'].filter(Boolean)}>
            {rows.map(k => (
              <tr key={k.user_id}><td style={{ ...td, fontWeight: 600 }}>{k.profiles?.full_name || k.user_id}</td><td style={td}>{k.profiles?.section || '—'}</td>
                <td style={{ ...td, textAlign: 'center' }}><Chip tone={k.is_backup ? 'none' : 'good'}>{k.is_backup ? tr('สำรอง') : tr('หลัก')}</Chip></td>
                {canSetting && <td style={{ ...td, whiteSpace: 'nowrap' }}><button type="button" className="pg-btn sm" disabled={busy} onClick={() => flip(k)}>{k.is_backup ? tr('ตั้งเป็นหลัก') : tr('ตั้งเป็นสำรอง')}</button> <button type="button" className="pg-btn sm" disabled={busy} onClick={() => remove(k)}>{tr('ลบ')}</button></td>}</tr>))}
          </Table>)}
      </Body></div>
    </Modal>
  );
}
