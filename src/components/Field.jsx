/* ══════════════════════════════════════════════════════════════════════════
   ✍️ <Field> + useFieldCheck — ช่องกรอกที่ "บอกผิดใต้ช่อง ตอนออกจากช่อง" (2026-12-17 · UI §6.63)

   ใช้:
     const RULES = { part_name: { required: true }, op_total: { int: true, min: 1 } };  // ⚠️ ประกาศนอก component
     const fc = useFieldCheck(form, RULES);            // form = null ตอนปิด modal ⇒ ล้างสถานะเอง
     <Field label="ชื่อพาร์ท" fc={fc} name="part_name"><input … /></Field>
     const save = async () => { if (!fc.attempt()) return; … };

   จังหวะ (กติกาเดียวทั้งระบบ — ห้ามแต่งเองในหน้า):
     · ระหว่างพิมพ์ครั้งแรก = ยังไม่ว่า (อย่าดุคนที่ยังพิมพ์ไม่จบ)
     · ออกจากช่อง (blur) = ตรวจ ⇒ ผิดขึ้นข้อความแดงใต้ช่อง + ขอบแดง
     · แก้จนถูก = ข้อความหายทันทีระหว่างพิมพ์ (ไม่ต้องรอออกจากช่องอีกรอบ)
     · กดบันทึก = ทุกช่องโชว์ผล · ยังผิด ⇒ เลื่อนไป + โฟกัสช่องแรกที่ผิด (ไม่ toast ซ้ำ)
     · `warn` (เหลือง) = เตือนเฉยๆ ไม่บล็อก
   ช่องที่ "ไม่ได้วาดอยู่" (ถูกซ่อนตามเงื่อนไข) ไม่บล็อกการบันทึก — คนแก้ไม่ได้ในสิ่งที่มองไม่เห็น

   ไม่ใช้ hook ก็ได้: `<Field label error="ข้อความ">` / `warn="ข้อความ"` วาดหน้าตาเดียวกัน
   📄 กฎค่าผิด/ถูก = `src/utils/fieldCheck.js`
   ══════════════════════════════════════════════════════════════════════════ */
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { checkForm, blockingFields } from '../utils/fieldCheck';
import Icon from './Icon';

const namesOf = (name) => (Array.isArray(name) ? name : name ? [name] : []);

/* 🔴 กดปุ่มบันทึกครั้งแรกแล้ว "หาย" (เจอจริงตอนทำต้นแบบ 17/12 · จอมือถือ)
   ออกจากช่อง = ข้อความแดงโผล่ใต้ช่อง ⇒ ฟอร์มสูงขึ้น ⇒ ปุ่มบันทึกเลื่อนลง **ระหว่างนิ้ว/เมาส์ยังกดค้าง**
   ⇒ ปล่อยนอกปุ่ม = ไม่เกิด click (มือถือเลื่อน ~20px เกินครึ่งปุ่ม · จอคอม modal อยู่กลางจอเลยเลื่อนน้อย รอดฟลุ๊ก)
   แก้: ออกจากช่อง "ระหว่างกดค้าง" = รอ mouseup (+ click ทำงานจบ) ค่อยโชว์ · Tab ด้วยคีย์บอร์ด = โชว์ทันที
   ⚠️ ต้องดู `mousedown/mouseup` ไม่ใช่แค่ pointer — จอสัมผัสส่ง pointerup **ก่อน** mousedown (ตัวที่ย้ายโฟกัส)
      ลำดับจริง: แตะ = pointerdown → pointerup → mousedown(blur) → mouseup → click · เมาส์ = pointerdown → mousedown(blur) → pointerup → mouseup → click */
let pressing = false;
if (typeof document !== 'undefined') {
  const down = () => { pressing = true; };
  const up = () => { pressing = false; };
  document.addEventListener('pointerdown', down, true);
  document.addEventListener('mousedown', down, true);
  document.addEventListener('mouseup', up, true);
  document.addEventListener('pointercancel', up, true);
}
function afterPress(fn) {
  if (!pressing) { fn(); return; }
  let fired = false;
  const run = () => {
    if (fired) return;
    fired = true;
    document.removeEventListener('mouseup', done, true);
    document.removeEventListener('pointercancel', done, true);
    fn();
  };
  const done = () => setTimeout(run, 0);   // click ถูกส่งต่อจาก mouseup ใน task เดียวกัน ⇒ ให้ click ทำงานก่อน
  document.addEventListener('mouseup', done, true);
  document.addEventListener('pointercancel', done, true);
  setTimeout(run, 1500);   // กันค้าง: กดแล้วลากออก/ไม่มี mouseup ตามมา
}
const cssEsc = (s) => String(s).replace(/["\\]/g, '\\$&');

export function useFieldCheck(values, rules, cross) {
  const formId = useId();
  const [touched, setTouched] = useState({});   // { [ชื่อช่อง]: true } · '*' = กดบันทึกแล้ว (โชว์ทุกช่อง)
  const result = useMemo(() => checkForm(values, rules, cross), [values, rules, cross]);
  const open = values != null;
  useEffect(() => { if (!open) setTouched({}); }, [open]);   // ปิดฟอร์ม = เริ่มใหม่ครั้งหน้า

  const show = useCallback((name) => {
    for (const n of namesOf(name)) {
      if ((touched['*'] || touched[n]) && result[n]) return result[n];
    }
    return null;
  }, [touched, result]);

  const blur = useCallback((name) => () => afterPress(() => setTouched(t => {
    const ns = namesOf(name).filter(n => !t[n]);
    return ns.length ? { ...t, ...Object.fromEntries(ns.map(n => [n, true])) } : t;
  })), []);

  /** กดบันทึก — คืน true = ผ่าน · false = โชว์ทุกช่อง + โฟกัสช่องแรกที่ผิด (เฉพาะช่องที่วาดอยู่) */
  const attempt = useCallback(() => {
    setTouched(t => (t['*'] ? t : { ...t, '*': true }));
    const bad = new Set(blockingFields(result));
    if (!bad.size) return true;
    const els = typeof document === 'undefined' ? [] : [...document.querySelectorAll(`[data-fc="${cssEsc(formId)}"]`)];
    const shown = els.filter(el => (el.dataset.field || '').split(' ').some(n => bad.has(n)));
    if (!shown.length) return true;   // ช่องที่ผิดถูกซ่อนอยู่ทั้งหมด = ไม่บล็อก (ดูหัวไฟล์)
    const first = shown[0];
    first.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    first.querySelector('input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])')?.focus({ preventScroll: true });
    /* ไม่ toast ซ้ำ (17/12): ข้อความแดงอยู่ใต้ทุกช่องแล้ว + จอเลื่อน/โฟกัสไปช่องแรกให้
       toast บนมือถือลอยทับช่องที่มันพูดถึงพอดี และกดซ้ำ = ซ้อน 2 ใบ */
    return false;
  }, [result, formId]);

  const isRequired = useCallback((name) => namesOf(name).some(n => rules?.[n]?.required), [rules]);
  return { formId, show, blur, attempt, isRequired, result };
}

export default function Field({ label, hint, required, error, warn, fc, name, children, style, labelStyle }) {
  const msgId = useId();
  const wrap = useRef(null);
  const fromFc = fc && name ? fc.show(name) : null;
  const msg = fromFc || (error ? { level: 'error', msg: error } : warn ? { level: 'warn', msg: warn } : null);
  const req = required ?? (fc && name ? fc.isRequired(name) : false);
  const invalid = msg?.level === 'error';

  // บอกโปรแกรมอ่านหน้าจอ: ช่องในกล่องนี้ผิด + ข้อความอยู่ไหน (ช่องข้างในเป็นของหน้า — ตั้งแอตทริบิวต์ให้)
  useEffect(() => {
    const ctl = wrap.current?.querySelectorAll('input, select, textarea') || [];
    ctl.forEach(el => {
      if (invalid) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', msgId); }
      else if (el.getAttribute('aria-describedby') === msgId) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
    });
  }, [invalid, msgId]);

  const cls = 'field' + (msg ? (invalid ? ' field-invalid' : ' field-warn') : '');
  return (
    <div ref={wrap} className={cls} style={style}
      data-fc={fc?.formId} data-field={fc && name ? namesOf(name).join(' ') : undefined}
      onBlur={fc && name ? fc.blur(name) : undefined}>
      {label != null && (
        <label className="field-label" style={labelStyle}>
          {label}{req && <span className="field-req" aria-hidden="true">*</span>}
          {hint && <span className="field-hint"> · {hint}</span>}
        </label>
      )}
      {children}
      {msg && (
        <div id={msgId} className={`field-msg ${invalid ? 'err' : 'warn'}`} role={invalid ? 'alert' : undefined}>
          <Icon name="TriangleAlert" size={13} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{msg.msg}</span>
        </div>
      )}
    </div>
  );
}
