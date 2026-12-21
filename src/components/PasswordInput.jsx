import { useState } from 'react';
import Icon from './Icon';
import { tr } from '../utils/i18n';

/* ══ 👁 PasswordInput — ช่องรหัสผ่าน + ปุ่มแสดง/ซ่อน (2026-12-16 · UI-CONVENTIONS §6.60) ══════════════
   เดิม: Login ไม่มีปุ่มแสดงรหัส (พิมพ์ผิดบนมือถือ/จอหน้างาน = เดาไม่ได้ว่าผิดตรงไหน) ·
   ChangePasswordModal เขียนปุ่มเอง 2 ชุด ไม่มี aria-label (โปรแกรมอ่านจอไม่รู้ว่าปุ่มคืออะไร) ไม่บอกสถานะ

   กติกา:
   1. ช่องรหัสผ่านทุกช่องใช้ตัวนี้ — ห้ามวาดปุ่ม 👁 เองในหน้า
   2. ปุ่ม = `type="button"` (ไม่ submit ฟอร์ม) · `aria-label` บอกว่ากดแล้วจะเกิดอะไร · `aria-pressed` = กำลังแสดงอยู่ไหม
   3. คุมจากข้างนอกได้ (`shown`/`onShownChange`) — ใช้เมื่อหลายช่องต้องแสดง/ซ่อนพร้อมกัน (รหัสใหม่ + ยืนยัน)
   4. props อื่นทั้งหมดส่งต่อให้ `<input>` (value · onChange · autoComplete · disabled · style · required …)
   ═══════════════════════════════════════════════════════════════════════════════════════════ */

export default function PasswordInput({ shown: extShown, onShownChange, style, wrapStyle, ...rest }) {
  const [selfShown, setSelfShown] = useState(false);
  const shown = extShown ?? selfShown;
  const toggle = () => { const v = !shown; if (onShownChange) onShownChange(v); else setSelfShown(v); };
  return (
    <div className="pw-wrap" style={wrapStyle}>
      <input {...rest} type={shown ? 'text' : 'password'} style={{ ...style, paddingRight: 40 }} />
      <button type="button" className="pw-toggle" onClick={toggle} disabled={rest.disabled}
        aria-label={shown ? tr('ซ่อนรหัสผ่าน') : tr('แสดงรหัสผ่าน')} aria-pressed={shown}
        title={shown ? tr('ซ่อนรหัสผ่าน') : tr('แสดงรหัสผ่าน')}>
        <Icon glyph={shown ? '🙈' : '👁'} size="1em" />
      </button>
    </div>
  );
}
