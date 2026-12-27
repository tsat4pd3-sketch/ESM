/* 🖼️ PlanSlipFrame — กรอบ "คิวตามอุดมคติ" ของใบคัมบัง 1 ใบ (ที่เดียวทั้งระบบ · 2026-11-13)
 *
 * 🔴 **ไม่ใช่แผนของแพลนนิ่ง** — แผนจริงอยู่แถว `<PlanFrameRow>` (เส้นประม่วง · `production_plan_lots`)
 *    ตัวนี้คือ "ถ้าไล่ใบที่เปิดไว้แล้วชนกันรวดเดียว ใบนี้ควรตกช่วงไหน" (`utils/heijunkaQueue.js`)
 *
 * กติกาการวาด (ภาพร่าง user 30/09 · ทีมปั๊ม → ปรับตามคำสั่ง user 22/12 — **ห้ามเปลี่ยนโดยไม่ถาม**):
 *  · **วาดทุกใบ** — กรอบคือเส้นอ้างอิงที่ต้องอยู่เสมอ คนถึงเทียบได้ว่าแท่งจริงล้นออกขวาเท่าไหร่
 *    (ใบที่ตรงแผน กรอบทับแท่งพอดี = เหมือนเส้นขอบ)
 *  · 22/12: **กรอบต้องมองเห็น ไม่จาง** — ทั้ง 2 แบบวาดทับแท่ง (z=2)
 *    · กรอบประ "ขาว" (`--text`) = ใบนี้ยังอยู่ในแผน
 *    · กรอบประ "แดง" (`--red`) หนากว่า = ใบนี้หลุดแผน ⇒ ส่วนที่แท่งยื่นพ้นกรอบ = ขนาดที่หลุด
 *  · สีแท่งเป็นอีกเรื่อง — ตัดสินที่ `barStateOf()` (`utils/heijunkaQueue.js`) ห้ามตั้งในหน้า
 *
 * 🔴 **สีต้องมาจาก token เท่านั้น** — ของเดิม `Management.jsx` ฮาร์ดโค้ด `#e5e7eb`
 *    (= สีตัวหนังสือของธีม**มืด**) ⇒ บนธีมสว่างที่หน้างานใช้ กรอบของใบที่หลุดแผน**แทบมองไม่เห็น**
 *    ส่วนใบที่ตรงแผนกลับเห็นชัด = สัญญาณกับสิ่งรบกวนสลับที่กัน (เจอ 13/11 จากภาพหน้าจอ user)
 */
import React from 'react';
import { tr } from '../utils/i18n';

export default function PlanSlipFrame({
  planLeftPct = 0, planWidthPct = 0, planSlipped = false, planUnknown = false,
  leftPct = null,
  planStartMs, plannedEndMs, startMs, realEndMs, occupiedEndMs, fmtMs = (v) => v,
}) {
  /* 🔴 24/11 · "ระบบคำนวณคิวอุดมคติไม่ได้" ต้องเห็นบนจอ ห้ามเงียบ (กฎความซื่อสัตย์)
     เดิมคืน null ทั้งกรณีนี้และกรณี "อยู่ในกรอบ" ⇒ user แยกไม่ออกว่าเป็นอันไหน
     วาดเป็นขีดประจางที่ขอบซ้ายของแท่ง — ไม่ใช่กรอบ (เพราะไม่รู้ว่ากรอบควรยาวเท่าไหร่) */
  if (planUnknown) {
    if (leftPct == null) return null;
    return (
      <div title={tr("ระบบคำนวณกรอบคิวอุดมคติของใบนี้ไม่ได้ — ยังไม่รู้ cycle time\n")
        + tr("— ไม่ใช่ \"อยู่ในกรอบ\" และไม่ใช่ \"ไม่มีแผน\" · ไปกรอก CT ที่ Product Master")}
        style={{
          position: 'absolute', top: 1, bottom: 1, left: `${leftPct}%`, width: 0,
          borderLeft: '2px dotted var(--muted)', opacity: 0.8, zIndex: 1, pointerEvents: 'none',
        }} />
    );
  }
  if (!(planWidthPct > 0)) return null;
  const lateStartMin = Math.max(0, Math.round((startMs - planStartMs) / 60000));
  const lateEndMin = Math.max(0, Math.round((Math.max(realEndMs, occupiedEndMs || realEndMs) - plannedEndMs) / 60000));
  const tip = `${tr("กรอบคิวตามอุดมคติของใบนี้")}: ${fmtMs(planStartMs)}–${fmtMs(plannedEndMs)}`
    + (planSlipped ? ` · ${tr("หลุดกรอบ (เริ่มช้า")} ${lateStartMin} ${tr("น. · จบช้า")} ${lateEndMin} ${tr("น.")})` : ' · อยู่ในกรอบ')
    + '\n— คิวที่ระบบไล่ให้จากใบที่เปิดไว้แล้ว ไม่ใช่แผนของทีมวางแผน';
  return (
    <div title={tip}
      style={{
        position: 'absolute', top: 1, bottom: 1,
        left: `${planLeftPct}%`, width: `${planWidthPct}%`,
        border: `${planSlipped ? 2 : 1.5}px dashed ${planSlipped ? 'var(--red)' : 'var(--text)'}`,
        borderRadius: 'var(--r-xs)',
        opacity: planSlipped ? 1 : 0.8, zIndex: 2, pointerEvents: 'none',
      }} />
  );
}
