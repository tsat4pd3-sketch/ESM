import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { toast } from './Toast';
import Modal from './Modal';

import { tr } from '../utils/i18n';
import Icon from './Icon';
import PasswordInput from './PasswordInput';
/* forced = บัญชีที่ admin สร้างบน INET ต้องเปลี่ยนรหัสก่อนใช้ (user 17/12) · ไม่มี ✕/ยกเลิก · ปุ่มรองคือออกจากระบบ
   บันทึกแล้วล้างธง must_change_password ใน user_metadata · 📄 docs/modules/group-platform.md §ขั้น E6 */
export default function ChangePasswordModal({ open, onClose, userEmail, forced = false }) {
  const [current,  setCurrent]  = useState('');
  const [next,     setNext]     = useState('');
  const [confirm,  setConfirm]  = useState('');
  const [loading,  setLoading]  = useState(false);
  const [showCur,  setShowCur]  = useState(false);
  const [showNew,  setShowNew]  = useState(false);

  if (!open) return null;

  const reset = () => { setCurrent(''); setNext(''); setConfirm(''); setLoading(false); };
  const handleClose = () => { reset(); onClose(); };

  const validate = () => {
    if (!current) return 'กรุณากรอกรหัสผ่านเดิม';
    if (next.length < 6) return 'รหัสผ่านใหม่ต้องมีอย่างน้อย 6 ตัวอักษร';
    if (next !== confirm) return 'รหัสผ่านใหม่ไม่ตรงกัน';
    if (next === current) return 'รหัสผ่านใหม่ต้องไม่ซ้ำกับเดิม';
    return null;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    const err = validate();
    if (err) { toast.error(err); return; }

    setLoading(true);

    // Step 1: verify current password by re-signing in
    const { error: authErr } = await supabase.auth.signInWithPassword({
      email:    userEmail,
      password: current,
    });
    if (authErr) {
      toast.error(tr("รหัสผ่านเดิมไม่ถูกต้อง"));
      setLoading(false);
      return;
    }

    // Step 2: update to new password
    const { error: updErr } = await supabase.auth.updateUser(forced ? { password: next, data: { must_change_password: false } } : { password: next });
    if (updErr) {
      toast.error((tr('เปลี่ยนรหัสผ่านไม่สำเร็จ') + ': ') + updErr.message);
      setLoading(false);
      return;
    }

    toast.success(tr("เปลี่ยนรหัสผ่านสำเร็จแล้ว"));
    handleClose();
  };

  const match  = confirm.length > 0 && next === confirm;
  const noMatch = confirm.length > 0 && next !== confirm;
  const weak   = next.length > 0 && next.length < 6;

  return (
    <Modal
      title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><span style={{ fontSize: 20 }}><Icon glyph="🔐" size="1em" /></span>{tr("เปลี่ยนรหัสผ่าน")}</span>}
      sub={userEmail}
      onClose={forced ? () => {} : handleClose}
      busy={loading}
      width={440}
      hideClose={forced}
    >
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {forced && (
            <div style={{ fontSize: 13, color: 'var(--text2)', background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-md)', padding: '10px 12px' }}>
              {tr('บัญชีนี้สร้างโดยผู้ดูแลระบบ กรุณาตั้งรหัสผ่านใหม่ของคุณเองก่อนเริ่มใช้งาน')}
            </div>
          )}

          {/* Current password */}
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 5 }}>
              {tr('รหัสผ่านเดิม')}
            </label>
            <PasswordInput
              shown={showCur} onShownChange={setShowCur}
              value={current}
              onChange={e => setCurrent(e.target.value)}
              placeholder={tr('กรอกรหัสผ่านปัจจุบัน')}
              autoComplete="current-password"
              disabled={loading}
            />
          </div>

          <div style={{ height: 1, background: 'var(--border)' }} />

          {/* New password */}
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 5 }}>
              {tr('รหัสผ่านใหม่')}
            </label>
            {/* รหัสใหม่ + ยืนยัน แสดง/ซ่อนพร้อมกัน (shown คุมจากข้างนอก · UI §6.60 ข้อ 3) */}
            <PasswordInput
              shown={showNew} onShownChange={setShowNew}
              value={next}
              onChange={e => setNext(e.target.value)}
              placeholder={tr('อย่างน้อย 6 ตัวอักษร')}
              autoComplete="new-password"
              style={{ borderColor: weak ? '#ef4444' : next.length >= 6 ? 'var(--accent)' : undefined }}
              disabled={loading}
            />
            {weak && (
              <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 4 }}>{tr('⚠ ต้องมีอย่างน้อย 6 ตัวอักษร')}</div>
            )}
          </div>

          {/* Confirm password */}
          <div>
            <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 5 }}>
              {tr('ยืนยันรหัสผ่านใหม่')}
            </label>
            <PasswordInput
              shown={showNew} onShownChange={setShowNew}
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              placeholder={tr('กรอกรหัสผ่านใหม่อีกครั้ง')}
              autoComplete="new-password"
              style={{
                borderColor: match ? 'var(--accent)' : noMatch ? '#ef4444' : undefined,
              }}
              disabled={loading}
            />
            {match   && <div style={{ fontSize: 11, color: 'var(--accent)', marginTop: 4 }}>{tr('✓ รหัสผ่านตรงกัน')}</div>}
            {noMatch && <div style={{ fontSize: 11, color: 'var(--red)',       marginTop: 4 }}>{tr('✗ รหัสผ่านไม่ตรงกัน')}</div>}
          </div>

          {/* Strength bar */}
          {next.length > 0 && (
            <div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>
                {tr("ความแข็งแกร่ง")}: {next.length < 6 ? tr("⚠ อ่อน") : next.length < 10 ? tr("🟡 พอใช้") : tr("🟢 แข็งแกร่ง")}
              </div>
              <div style={{ height: 3, borderRadius: 'var(--r-xs)', background: 'var(--border2)', overflow: 'hidden' }}>
                <div style={{
                  height: '100%', borderRadius: 'var(--r-xs)',
                  width: `${Math.min((next.length / 14) * 100, 100)}%`,
                  background: next.length < 6 ? '#ef4444' : next.length < 10 ? '#f59e0b' : 'var(--accent)',
                  transition: 'width 0.3s, background 0.3s',
                }} />
              </div>
            </div>
          )}

          {/* Buttons */}
          <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
            <button
              type="button"
              onClick={forced ? () => { reset(); supabase.auth.signOut(); } : handleClose}
              disabled={loading}
              style={{
                flex: 1, padding: '10px 0', borderRadius: 'var(--r-md)',
                border: '1px solid var(--border2)', background: 'var(--bg3-surf)',
                color: 'var(--text2)', fontWeight: 600, fontSize: 13,
              }}
            >{forced ? tr('ออกจากระบบ') : tr('ยกเลิก')}</button>
            <button
              type="submit"
              disabled={loading || !current || next.length < 6 || next !== confirm}
              style={{
                flex: 2, padding: '10px 0', borderRadius: 'var(--r-md)',
                border: 'none',
                background: loading || !current || next.length < 6 || next !== confirm
                  ? 'var(--muted2)' : 'var(--accent)',
                color: '#fff', fontWeight: 700, fontSize: 13,
                transition: 'background 0.2s',
              }}
            >
              {loading ? tr('⏳ กำลังบันทึก...') : <><Icon glyph="🔐" size="1em" /> {tr('เปลี่ยนรหัสผ่าน')}</>}
            </button>
          </div>
        </form>
    </Modal>
  );
}
