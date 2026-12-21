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
     · ปุ่มที่บังคับคนละชุด (ส่งตรวจ / ปฏิเสธ / ปิดใบ) = กฎ `step: true` + `fc.attempt(['ช่อง', …])` เช็คเฉพาะช่องที่ระบุ
     · ฟอร์มที่ไม่ปิดหลังบันทึก (ล้างช่องแล้วกรอกต่อ) = เรียก `fc.reset()` หลังล้าง ไม่งั้นช่องว่างแดงทันที
   ช่องที่ "ไม่ได้วาดอยู่" (ถูกซ่อนตามเงื่อนไข) ไม่บล็อกการบันทึก — คนแก้ไม่ได้ในสิ่งที่มองไม่เห็น

   `hint` = คำสั้นๆ ต่อท้ายป้าย · `help` = คำอธิบายยาว อยู่ใต้ช่อง · `span` = กินกี่คอลัมน์ในกริด (true = เต็มแถว)
   🔢 ช่องข้างในมี `maxLength` ≥ 40 = มีตัวนับให้เองตอนใกล้เต็ม (ท้ายป้าย) · วางเกิน = บอกว่าตัดไปกี่ตัว (§6.66)
   ไม่ใช้ hook ก็ได้: `<Field label error="ข้อความ">` / `warn="ข้อความ"` วาดหน้าตาเดียวกัน
   📄 กฎค่าผิด/ถูก = `src/utils/fieldCheck.js`
   ══════════════════════════════════════════════════════════════════════════ */
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { checkForm, blockingFields } from '../utils/fieldCheck';
import { limitState, pasteLoss } from '../utils/charLimit';
import { tr } from '../utils/i18n';
import Icon from './Icon';

const TEXTY = ['text', 'textarea', 'search', 'url', 'tel', 'email', 'password'];   // ชนิดที่ maxLength มีผลจริง
const limited = (el) => !!el && TEXTY.includes(el.type) && el.maxLength > 0 && !el.disabled && !el.readOnly;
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
  const [touched, setTouched] = useState({});   // { [ชื่อช่อง]: true } · '*' = กดบันทึกแล้ว (โชว์ทุกช่อง) · '#ช่อง' = ถูกเช็คด้วย attempt([ช่อง])
  const result = useMemo(() => checkForm(values, rules, cross), [values, rules, cross]);
  const open = values != null;
  useEffect(() => { if (!open) setTouched({}); }, [open]);   // ปิดฟอร์ม = เริ่มใหม่ครั้งหน้า

  const show = useCallback((name) => {
    for (const n of namesOf(name)) {
      const seen = touched[`#${n}`] || (!rules?.[n]?.step && (touched['*'] || touched[n]));
      if (seen && result[n]) return result[n];
    }
    return null;
  }, [touched, result, rules]);

  const blur = useCallback((name) => (e) => {
    if (e?.currentTarget?.contains?.(e.relatedTarget)) return;   // ย้ายไปปุ่ม/ช่องในกล่องเดียวกัน = ยังไม่ได้ออกจากช่อง
    afterPress(() => setTouched(t => {
    const ns = namesOf(name).filter(n => !t[n]);
    return ns.length ? { ...t, ...Object.fromEntries(ns.map(n => [n, true])) } : t;
    }));
  }, []);
  const reset = useCallback(() => setTouched({}), []);

  /** กดบันทึก — คืน true = ผ่าน · false = โชว์ทุกช่อง + โฟกัสช่องแรกที่ผิด (เฉพาะช่องที่วาดอยู่)
   *  `only` = เช็คเฉพาะช่องพวกนี้ (ปุ่มที่บังคับคนละชุด) · ไม่ส่ง = ทุกช่องที่ไม่ใช่ step */
  const attempt = useCallback((only) => {
    const pick = Array.isArray(only) ? only : null;
    setTouched(t => (pick ? { ...t, ...Object.fromEntries(pick.map(n => [`#${n}`, true])) } : t['*'] ? t : { ...t, '*': true }));
    const bad = new Set(blockingFields(result).filter(n => (pick ? pick.includes(n) : !rules?.[n]?.step)));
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
  }, [result, formId, rules]);

  const isRequired = useCallback((name) => namesOf(name).some(n => rules?.[n]?.required && !rules[n].step), [rules]);
  return { formId, show, blur, attempt, reset, isRequired, result };
}

export default function Field({ label, hint, help, required, error, warn, fc, name, children, span, style, labelStyle }) {
  const msgId = useId();
  const wrap = useRef(null);
  const lab = useRef(null);
  const fromFc = fc && name ? fc.show(name) : null;
  const msg = fromFc || (error ? { level: 'error', msg: error } : warn ? { level: 'warn', msg: warn } : null);
  const req = required ?? (fc && name ? fc.isRequired(name) : false);
  const invalid = msg?.level === 'error';

  /* ช่องข้างในเป็นของหน้า (อาจถูกสร้างใหม่ตอนไหนก็ได้) ⇒ ตั้งแอตทริบิวต์ให้ทุกครั้งที่วาด · ทำซ้ำได้ไม่มีผลเสีย
     ① ผิด = aria-invalid + ชี้ข้อความ  ② มีช่องเดียวในกล่อง = กดที่ป้ายแล้วโฟกัสช่อง (ติ๊ก/ไฟล์/สี ไม่ทำ — กดป้ายแล้วเผลอเปลี่ยนค่า) */
  useEffect(() => {
    const ctl = [...(wrap.current?.querySelectorAll('input, select, textarea') || [])];
    const solo = ctl.length === 1 && !['checkbox', 'radio', 'file', 'color', 'hidden'].includes(ctl[0].type) ? ctl[0] : null;
    if (solo && !solo.id) solo.id = `${msgId}-c`;
    if (solo) lab.current?.setAttribute('for', solo.id); else lab.current?.removeAttribute('for');
    ctl.forEach(el => {
      if (invalid) { el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', msgId); }
      else if (el.getAttribute('aria-describedby') === msgId) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
    });
  });

  /* 📏 ป้าย + hint ยาวเกินความกว้างช่อง = ป้ายขึ้น 2 บรรทัด ⇒ ช่องกรอกตกต่ำกว่าเพื่อนในแถวเดียวกัน
     (วัดจริงตอนกวาด 21/12: RFQ เหลื่อม 36px · โปรเจค NPI 18px) ⇒ ย้าย hint ลงใต้ช่องเอง ไม่ต้องไล่แก้รายหน้า
     ย้ายแล้วไม่ย้ายกลับจนกว่าข้อความจะเปลี่ยน — กันสลับไปมาไม่จบ */
  const hintKey = `${typeof label === 'string' ? label : ''}|${typeof hint === 'string' ? hint : ''}`;
  const [below, setBelow] = useState(null);
  const hintBelow = !!hint && below === hintKey;
  useLayoutEffect(() => {
    const el = lab.current;
    if (!hint || hintBelow || !el) return;
    if (el.offsetHeight > parseFloat(getComputedStyle(el).fontSize) * 2.4) setBelow(hintKey);
  }, [hint, hintBelow, hintKey]);

  /* 🔢 ตัวนับ — อ่านจากช่องจริง (หน้าไม่ต้องส่งความยาวมา) · เช็คทั้งตอนวาดและตอนพิมพ์ (ช่องที่เก็บค่าเองไม่ทำให้ Field วาดใหม่) */
  const [count, setCount] = useState('');        // '' = ไม่โชว์ · 'เหลือ|0/1|ตัดไป|เพดาน' (string กันวาดซ้ำไม่จบ)
  const cut = useRef(0);
  const recount = useCallback(() => {
    const ctl = wrap.current?.querySelectorAll('input, select, textarea') || [];
    const el = ctl.length === 1 && limited(ctl[0]) ? ctl[0] : null;
    const s = el && limitState(el.value.length, el.maxLength);
    if (!s?.full) cut.current = 0;
    setCount(s ? `${s.left}|${s.full ? 1 : 0}|${cut.current}|${el.maxLength}` : '');
  }, []);
  useEffect(recount);
  const onPaste = (e) => {
    const el = e.target;
    if (!limited(el)) return;
    const raw = e.clipboardData?.getData('text') || '';
    const pasted = (el.type === 'textarea' ? raw.replace(/\r\n/g, '\n') : raw.replace(/[\r\n]/g, '')).length;
    cut.current = pasteLoss({ len: el.value.length, selected: (el.selectionEnd || 0) - (el.selectionStart || 0), pasted, max: el.maxLength });
  };
  const onInput = (e) => {
    if (e.nativeEvent?.inputType !== 'insertFromPaste') cut.current = 0;
    recount();
  };
  const [left, full, lost, max] = count.split('|').map(Number);
  const countText = !count ? '' : lost ? `${tr('วางเกิน — ตัดไป')} ${lost} ${tr('ตัวอักษร')}`
    : full ? `${tr('เต็มแล้ว')} ${max}/${max}` : `${tr('เหลือ')} ${left}`;
  // ท้ายป้ายไม่พอ (ป้ายขึ้น 2 บรรทัด = ช่องกระโดดลง) ⇒ ย้ายลงใต้ช่อง
  const countKey = `${hintKey}|${countText}`;
  const [countLow, setCountLow] = useState(null);
  const countBelow = !!count && (label == null || countLow === countKey);
  useLayoutEffect(() => {
    const el = lab.current;
    if (!count || countBelow || !el) return;
    if (el.offsetHeight > parseFloat(getComputedStyle(el).fontSize) * 2.4) setCountLow(countKey);
  }, [count, countBelow, countKey]);
  const countEl = count ? <span className={`field-count${full ? ' full' : ''}`} aria-hidden="true">{countText}</span> : null;

  const cls = 'field' + (msg ? (invalid ? ' field-invalid' : ' field-warn') : '');
  return (
    <div ref={wrap} className={cls} style={span ? { gridColumn: span === true ? '1 / -1' : `span ${span}`, ...style } : style}
      data-fc={fc?.formId} data-field={fc && name ? namesOf(name).join(' ') : undefined}
      onPaste={onPaste} onInput={onInput}
      onBlur={fc && name ? fc.blur(name) : undefined}>
      {label != null && (
        <label ref={lab} className="field-label" style={labelStyle}>
          {!countBelow && countEl}
          {label}{req && <span className="field-req" aria-hidden="true">*</span>}
          {hint && !hintBelow && <span className="field-hint"> · {hint}</span>}
        </label>
      )}
      {children}
      {countBelow && <div className="field-help" style={{ textAlign: 'right' }}>{countEl}</div>}
      {!!full && <span className="copy-say" role="status">{countText}</span>}
      {hintBelow && <div className="field-help">{hint}</div>}
      {help && <div className="field-help">{help}</div>}
      {msg && (
        <div id={msgId} className={`field-msg ${invalid ? 'err' : 'warn'}`} role={invalid ? 'alert' : undefined}>
          <Icon name="TriangleAlert" size={13} style={{ flexShrink: 0, marginTop: 1 }} />
          <span>{msg.msg}</span>
        </div>
      )}
    </div>
  );
}
