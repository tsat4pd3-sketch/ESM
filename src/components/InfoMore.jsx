import { useState, useRef, useEffect, useLayoutEffect } from 'react';

import { tr } from '../utils/i18n';
/**
 * ⓘ InfoMore — พับคำอธิบายยาวไว้หลังปุ่มเล็ก ๆ
 *
 * ที่มา (user 2026-08-21): *"รายละเอียดที่อธิบายเยอะๆ เป็น hardcode ให้ใช้เครื่องหมาย
 * เพื่ออ่านเพิ่ม"* — หลายหน้าสะสมคำอธิบายจนกลายเป็นกำแพงข้อความคร่อม UI ที่ใช้งานจริง
 * (เคสต้นเรื่อง: การ์ด TEEP ใน /oee-analytics โต 7 บรรทัดจนตัวเลขจริงจมหาย)
 *
 * ⚠️ กฎการใช้ — สิ่งที่ **ห้าม** เอามาพับ:
 *   - ตัวเลข/ที่มาของสูตร (ตัวตั้ง ÷ ตัวหาร = ผล) — คนต้องตรวจได้ทันทีไม่ต้องกด
 *   - คำเตือนสถานะจริง (⚠️ ข้อมูลไม่ครบ · โหลดไม่สำเร็จ · ยังไม่ apply migration)
 *   - ป้ายกำกับที่กันการอ้างเกินจริง (🧪 MOCKUP · "เติมอัตโนมัติครอบแค่ N ข้อ" · ReadOnlyNote)
 *   → พวกนี้ถ้าซ่อน = กลับไปผิดเงียบ ซึ่งเป็นสิ่งที่โปรเจคนี้ห้ามที่สุด
 *   สิ่งที่ **ควร** พับ = วิธีใช้ / เหตุผลเบื้องหลัง / ข้อควรระวังที่อ่านรอบเดียวก็พอ
 *
 * 🚫 **ห้ามใช้กับฝั่งเอกสาร/รายงานทุกกรณี** (คำสั่ง user 2026-08-21 "ยกเว้นพวกรายงานนะ")
 *   — บนกระดาษกดปุ่มไม่ได้ ข้อความที่พับจะหายจากใบพิมพ์โดยไม่มีใครรู้ และหมายเหตุ/legend บนใบ
 *   เป็นส่วนหนึ่งของเอกสารควบคุมที่ทะเบียน `doc_forms` คุมอยู่
 *   ครอบ: `src/lib/*Print.js` / `*ExportExcel.js` / pptx · หน้าที่ผลลัพธ์คือตัวเอกสาร
 *   (/report, /skills-report, ScrapReport, OjtTraining, LPA, QualityBins, VSM เอกสาร, PEDocs, BbsCheck)
 *   · ส่วนที่เป็น preview ของสิ่งที่จะพิมพ์ · ดู UI-CONVENTIONS §6.10
 *
 * 🖱️ 10/12 (คำสั่ง user): ปุ่ม = ⓘ ตัวเดียว ไม่มีข้อความ · hover = popup · กด = ปักค้าง
 *    (จอสัมผัส/จอ TV ไม่มีเมาส์ — ยังต้องกดเปิดได้เสมอ · UI-CONVENTIONS §6.10)
 *    `label` = หัวข้อใน popup + title ของ ⓘ · `id` รับไว้เฉยๆ (ไม่จำสถานะเปิดแล้ว)
 *
 * ใช้:
 *   <InfoMore lead="เลือกได้หลายส่วนงาน">ข้อความยาว…</InfoMore>
 *   <InfoMore label={tr('วิธีใช้')} id="cal_help">ข้อความยาว…</InfoMore>   // id = จำสถานะเปิด/ปิด
 */

/** เครื่องหมายเปิดอ่านเพิ่ม — แก้ที่นี่ที่เดียวทั้งระบบ
 *  ⚠️ ห้ามใช้ ! / ⚠️ — ในระบบนี้สัญลักษณ์เตือนแปลว่า "ผิดปกติ ต้องไปแก้" (Andon)
 *     เอามาใช้กับข้อความอธิบายเฉยๆ คนหน้างานจะเข้าใจผิดว่ามีปัญหา */
export const MORE_MARK = 'ⓘ';

export default function InfoMore({
  lead,                 // ข้อความสั้นที่เห็นตลอด (ไม่ใส่ก็ได้ — จะเหลือแค่ ⓘ)
  children,             // เนื้อหาใน popup
  label = 'อ่านเพิ่ม',  // หัวข้อของ popup (ไม่โชว์บนปุ่มแล้ว · 10/12) + aria-label/title ของ ⓘ
  id,                   // คงไว้ให้ของเดิมเรียกได้ — ไม่จำสถานะเปิดแล้ว (popup ค้างตอนโหลดหน้า = รก)
  tone = 'muted',       // muted | info | warn — สีขอบ popup
  size = 11.5,
  style,
}) {
  /* 🖱️ 10/12 (คำสั่ง user "ไม่อยากให้มีปุ่มกดเพื่อดูในทุก bar · เป็น tooltip hover สัญลักษณ์"):
     ปุ่ม = ⓘ ตัวเดียว · เมาส์วาง = popup ขึ้น · กด = ปักค้าง (จอสัมผัส/จอ TV ไม่มีเมาส์ — §6.10 ยังต้องมีทางกดเปิด)
     · hover นับเฉพาะเครื่องที่ hover ได้จริง (`(hover: hover)`) — บนจอสัมผัส mouseenter ยิงตอนแตะแล้วไม่มี mouseleave ⇒ ค้าง
     · popup เป็น absolute ใต้ ⓘ · เลยขอบจอ = เลื่อนเข้ามาเองให้เห็นครบ · Esc/คลิกนอก = ปิดที่ปักไว้ */
  const [pinned, setPinned] = useState(false);
  const [hover, setHover] = useState(false);
  const [dx, setDx] = useState(0);
  const wrapRef = useRef(null);
  const popRef = useRef(null);
  const open = pinned || hover;
  const canHover = () => { try { return window.matchMedia('(hover: hover)').matches; } catch { return false; } };

  /* 🔴 วัดจากตำแหน่ง ⓘ ไม่ใช่ตำแหน่งกล่องที่เลื่อนไปแล้ว — เดิมวัดจากกล่อง ⇒ เปิดครั้งที่ 2 / กดปัก เห็นว่า "ไม่ล้น" แล้วพลิกกลับไปตกขอบจอ (01/01 user แจ้ง) */
  useLayoutEffect(() => {
    if (!open || !popRef.current || !wrapRef.current) return;
    const x = wrapRef.current.getBoundingClientRect().left;
    const max = document.documentElement.clientWidth - 8 - popRef.current.getBoundingClientRect().width;
    setDx(Math.max(8, Math.min(x, max)) - x);
  }, [open, pinned]);

  useEffect(() => {
    if (!pinned) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') setPinned(false); };
    const onDown = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setPinned(false); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    return () => { document.removeEventListener('keydown', onKey); document.removeEventListener('pointerdown', onDown); };
  }, [pinned]);

  const box = {
    muted: { bd: 'var(--border2)' },
    info: { bd: 'rgba(59,130,246,0.45)' },
    warn: { bd: '#f59e0b' },
  }[tone] || { bd: 'var(--border2)' };
  const fs = Math.max(11, size);

  return (
    <span data-infomore={lead ? 'lead' : '1'} ref={wrapRef}
      style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: size, color: 'var(--text2)', lineHeight: 1.65, ...style }}
      onMouseEnter={() => canHover() && setHover(true)}
      onMouseLeave={() => setHover(false)}>
      {lead}
      <button type="button" onClick={() => setPinned(o => !o)} aria-expanded={open} aria-label={tr(label)} title={tr(label)}
        style={{
          padding: 0, width: 18, height: 18, borderRadius: '50%', cursor: 'pointer', flexShrink: 0,
          border: `1px solid ${pinned ? 'var(--accent)' : 'var(--border2)'}`, background: pinned ? 'var(--accent-dim)' : 'var(--bg3-surf)',
          color: pinned ? 'var(--accent)' : 'var(--muted)', fontSize: 12, fontWeight: 700, lineHeight: 1,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', verticalAlign: 'middle',
        }}>
        {MORE_MARK}
      </button>
      {open && (
        <div ref={popRef} role="tooltip" style={{
          position: 'absolute', top: '100%', left: dx, marginTop: 4, zIndex: 1200,
          width: 'max-content', maxWidth: 'min(380px, calc(100vw - 32px))', padding: '8px 11px',
          borderRadius: 'var(--r-md)', background: 'var(--card-surf)', border: `1px solid ${box.bd}`,
          boxShadow: 'var(--shadow-float)', color: 'var(--text2)', fontSize: fs, lineHeight: 1.6, fontWeight: 400,
          whiteSpace: 'normal', textAlign: 'left',
        }}>
          {label && label !== 'อ่านเพิ่ม' && <div style={{ fontWeight: 800, color: 'var(--text)', marginBottom: 3 }}>{tr(label)}</div>}
          {children}
        </div>
      )}
    </span>
  );
}

/* ── 💬 Why — "สถานะสั้น + วิธีแก้ซ่อนไว้" (2026-11-05 · คำสั่ง user "text ที่เป็น comment ต้องเป็น tooltip ไม่ใช่โชว์ทุกอย่าง รกมาก")
   บรรทัดสถานะในการ์ดเคยเขียน "⚠ ไลน์ยังไม่ตั้ง cost center — กรอกที่หน้าจัดการไลน์ (ไลน์แม่ ตกทอดถึงลูก)" ซ้ำทุกใบ ⇒ การ์ด 3 ใบ = 15 บรรทัดอธิบาย
   กติกา: บนจอเหลือ **สถานะ** (ก่อน " — ") · **วิธีแก้/เหตุผล** (หลัง " — ") อยู่ใน title= + กดเปิดได้ (จอสัมผัสไม่มี hover)
   · ไม่ใช่การพับคำเตือน — สถานะยังเห็นเสมอ (ติด data-warn ให้ textsweep รู้ว่าเป็นของสั้นโดยตั้งใจ)
   ใช้:  <Why msg="ไลน์ยังไม่ตั้ง cost center — กรอกที่หน้าจัดการไลน์" />   // แยกเองที่ " — " ตัวแรก
         <Why what="ยังไม่ได้ตั้งเป้าหมาย" how="กด แก้ไข แล้วกรอกช่อง “เป้าหมาย”" tone="warn" /> */
const WHY_TONE = { warn: 'var(--amber)', bad: 'var(--red)', info: 'var(--blue)', muted: 'var(--muted)' };
export const splitWhy = (msg) => {
  const s = String(msg ?? ''); const i = s.indexOf(' — ');
  return i < 0 ? [s, ''] : [s.slice(0, i), s.slice(i + 3)];
};
export function Why({ msg, what, how, tone = 'warn', size = 11, style }) {
  const [w, h] = msg != null ? splitWhy(msg) : [what, how];
  const [open, setOpen] = useState(false);
  const c = WHY_TONE[tone] || WHY_TONE.warn;
  return (
    <div data-warn="1" style={{ fontSize: size, color: c, lineHeight: 1.5, ...style }}>
      <span title={h || undefined} style={{ cursor: h ? 'help' : 'default', borderBottom: h ? '1px dotted currentColor' : 'none' }}
        onClick={() => h && setOpen(o => !o)}>{w}</span>
      {h && <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} title={h}
        style={{ marginLeft: 5, padding: 0, border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: size, lineHeight: 1 }}>{MORE_MARK}</button>}
      {open && h && <div style={{ color: 'var(--text2)', marginTop: 2 }}>{h}</div>}
    </div>
  );
}

/* ── ⓘ MoreMark — เครื่องหมาย "มีของให้อ่านต่อ" ตัวจิ๋ว ใช้แทรกกลางบรรทัดได้
   (2026-11-18 · คำสั่ง user *"ข้อความสีเทาแบบนั้นอยากให้เป็น tooltip เพื่ออ่านมากกว่าโชว์มาเยอะๆแบบนี้"*)

   ต่างจาก `InfoMore` (กล่องกาง มีหัวข้อ) และ `Why` (บรรทัดสถานะ สีเตือน) —
   ตัวนี้คือ **ⓘ ตัวเดียวต่อท้ายข้อความที่ย่อแล้ว** สำหรับจุดที่ของเดิมเป็นย่อหน้าเทาลอยๆ

   🔴 ทำไมไม่ใช้ `title=` เปล่าๆ: UI-CONVENTIONS §6.10 — **จอสัมผัส/จอ TV ไม่มีเมาส์**
      ⇒ ต้องมี "ทางกดเปิด" ควบคู่ไปกับ tooltip เสมอ ไม่งั้นบนแท็บเล็ตหน้างาน = ข้อความหายไปเลย
   🔴 ของที่ห้ามพับยังห้ามเหมือนเดิม (ตัวเลข/ที่มาสูตร · คำเตือนสถานะจริง · ป้ายกันอ้างเกินจริง)
      — ดูตารางใน §6.10 · ตัวนี้ไม่ได้ผ่อนกฎข้อนั้น

   ใช้:  <span title={rest}>หัวข้อสั้น <MoreMark text={rest} /></span>   // title ที่พ่อ = hover ได้ทั้งบรรทัด
         ...หรือปล่อยให้ MoreMark ถือ title เองก็ได้ (ไม่ส่ง title ที่พ่อ) */
export function MoreMark({ text = '', size = 11 }) {
  const [open, setOpen] = useState(false);
  const t = String(text || '');
  if (!t) return null;
  return (
    <>
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open}
        title={t} aria-label={tr('อ่านเพิ่ม')}
        style={{
          padding: 0, border: 'none', background: 'none', color: 'inherit', opacity: 0.75,
          cursor: 'pointer', fontSize: Math.max(11, size), lineHeight: 1, verticalAlign: 'baseline',
        }}>{open ? '▴' : MORE_MARK}</button>
      {open && <span style={{ color: 'var(--text2)' }}> {t}</span>}
    </>
  );
}
