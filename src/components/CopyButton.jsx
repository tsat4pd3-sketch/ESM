/* 📋 <CopyButton> — ปุ่มคัดลอกตัวเดียวทั้งแอป (2026-12-21 · UI-CONVENTIONS §6.65)
     <CopyButton text={url}>คัดลอกลิงก์</CopyButton>
     <CopyButton text={async () => …} okMsg="คัดลอกแล้ว — วางใน …" failMsg="… ใช้ปุ่มดาวน์โหลดแทน">…</CopyButton>
   · สำเร็จ = ป้ายบนปุ่มเปลี่ยนเป็น "✓ คัดลอกแล้ว" 2 วิ (ตรงที่คนมองอยู่) · ไม่สำเร็จ = ป้าย + toast แดงบอกทางออก ห้ามเงียบ
   · ความกว้างจองไว้ตามป้ายที่ยาวสุด ⇒ ปุ่มข้างๆ ไม่ขยับตอนป้ายเปลี่ยน
   · `text` เป็นฟังก์ชันได้ (async ได้) · คืน null = หน้าแจ้งเหตุผลเองแล้ว ปุ่มไม่ทำอะไรต่อ
   · `okMsg` ใส่เฉพาะเมื่อมี "ขั้นถัดไป" ให้บอก (เอาไปวางที่ไหน) — แค่ "คัดลอกแล้ว" ปุ่มบอกเองอยู่แล้ว ห้ามซ้ำ
   · `bare` = คงหน้าตาเดิมของหน้า (ส่ง `style` เอง) แบบเดียวกับ <BusyButton bare> */
import { useEffect, useRef, useState } from 'react';
import copyText from '../utils/copyText';
import useBusyAction from '../utils/useBusyAction';
import { tr } from '../utils/i18n';
import { toast } from './Toast';
import Icon from './Icon';

const SHOW_MS = 2000;

export default function CopyButton({
  text, okMsg, failMsg, failLabel, bare = false, size, className = '', disabled = false, children, ...rest
}) {
  const [face, setFace] = useState('idle');   // idle | ok | fail
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const [run, busy] = useBusyAction(async () => {
    const s = typeof text === 'function' ? await text() : text;
    if (s == null) return;
    if (!s) { toast.info(tr('ไม่มีข้อความให้คัดลอก')); return; }   // ว่าง ≠ เบราว์เซอร์คัดลอกไม่ได้
    const ok = await copyText(s);
    setFace(ok ? 'ok' : 'fail');
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setFace('idle'), ok ? SHOW_MS : SHOW_MS * 2);
    if (!ok) toast.error(failMsg || tr('คัดลอกไม่ได้ — เลือกข้อความแล้วคัดลอกเอง'));
    else if (okMsg) toast.success(okMsg);
  });

  const okText = tr('คัดลอกแล้ว');
  const failText = failLabel || tr('คัดลอกไม่ได้');
  const cls = [bare ? '' : 'pg-btn', !bare && size === 'sm' ? 'sm' : '', className].filter(Boolean).join(' ');
  return (
    <button type="button" className={cls || undefined} disabled={disabled} aria-busy={busy || undefined} onClick={() => { run(); }} {...rest}>
      <span className="copy-faces">
        <span className={face === 'idle' ? 'on' : ''}>{children}</span>
        <span className={face === 'ok' ? 'on' : ''}><Icon glyph="✅" size="1em" /> {okText}</span>
        <span className={face === 'fail' ? 'on' : ''}><Icon name="TriangleAlert" size="1em" /> {failText}</span>
      </span>
      <span className="copy-say" role="status">{face === 'ok' ? okText : face === 'fail' ? failText : ''}</span>
    </button>
  );
}
