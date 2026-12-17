/* 🤖 ปุ่ม "AI ช่วย…" ของกลาง (ผู้ช่วย AI ฟรี · 2026-12-15) · 📄 docs/modules/ai-assist.md
   ทำอะไร: กดแล้วเรียก Edge Function `ai-assist` งาน `task` ด้วย `getInput()` → ส่งผลให้ `onResult(result)`
   · โชว์เฉพาะคนที่มีสิทธิ์ `ai:assist` (canSeeded · ไม่ seed role = admin เท่านั้น — ต้นแบบ)
   · ⓘ ข้างปุ่มบอกว่าส่งอะไรออกไป Google (AI_PRIVACY_NOTE + `sends`)
   · ล้ม = เขียนเหตุผลใต้ปุ่ม (ห้ามเงียบ) · งานหลักของหน้าทำต่อได้เสมอ
   🔴 ห้ามเขียนผลลงฐานใน onResult — ผลต้องไปเป็น "ข้อเสนอ" ให้คนกดใช้เอง */
import { useContext, useState } from 'react';
import { UserContext } from '../App';
import { canSeeded } from '../utils/permissions';
import { tr } from '../utils/i18n';
import { AI_PRIVACY_NOTE } from '../utils/aiAssist';
import { aiAssist } from '../lib/aiAssist';
import InfoMore from './InfoMore';
import BusyButton from './BusyButton';

/** ใช้ที่จออื่นที่อยากรู้ว่าจะวาดส่วน AI ไหม */
export function useCanAi() {
  const { role } = useContext(UserContext) || {};
  return canSeeded('ai', 'assist', role);
}

export default function AiDraftButton({ task, getInput, onResult, label = 'AI ช่วยร่าง', sends = '', disabled = false, disabledWhy = '' }) {
  const ok = useCanAi();
  const [err, setErr] = useState('');
  if (!ok) return null;

  const run = async () => {
    setErr('');
    const r = await aiAssist(task, getInput());
    if (!r.ok) { setErr(r.error); return; }
    if (r.result == null || typeof r.result !== 'object') { setErr(tr('AI ไม่ได้ตอบผลกลับมา — ลองใหม่')); return; }   // ห้ามเงียบ
    onResult(r.result);
  };

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
      <BusyButton size="sm" onClick={run} disabled={disabled} busyLabel={tr('AI กำลังคิด…')}
        title={disabled ? tr(disabledWhy) : undefined}>
        🤖 {tr(label)}
      </BusyButton>
      <InfoMore label={tr('ส่งอะไรออกไป')}>
        {tr(AI_PRIVACY_NOTE)}{sends ? <><br />{tr('ที่ส่งครั้งนี้')}: {tr(sends)}</> : null}
        <br />{tr('ผลเป็นแค่ข้อเสนอ ยังไม่ถูกบันทึก — ตรวจ/แก้ก่อนกดบันทึกของฟอร์ม')}
      </InfoMore>
      {disabled && disabledWhy && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr(disabledWhy)}</span>}
      {err && <span style={{ fontSize: 12, color: 'var(--amber)' }}>⚠ {err}</span>}
    </span>
  );
}
