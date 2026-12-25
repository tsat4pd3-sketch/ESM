/* ══ ☑️ เลือกแถวในตาราง แล้วสั่งจาก Tool Bar (2026-12-25 · คำสั่ง user · UI §6.74) ══════════════════
   *"เรากดเลือก แถว แล้วไปกด เพิ่ม แก้ไข ลบ เครื่องมือด้านบน"*
   · จอคอมที่มี Tool Bar = คลิกแถวเพื่อเลือก (คลิกซ้ำ = ยกเลิก · ดับเบิลคลิก = คำสั่งหลัก) · ไม่มีปุ่มท้ายแถว
   · มือถือ / `?shell=off` = `on:false` ⇒ หน้าวาดปุ่มท้ายแถวแบบเดิม
   const pick = useRowPick(rows, r => r.id);
   <tr {...pick.row(r)}> · tools={[pick.tool('edit', r => openEdit(r)), pick.tool('delete', r => del(r))]}  */
import { useState } from 'react';
import { CORE_SHELL } from '../utils/coreShell';
import useIsMobile from '../utils/useIsMobile';

export default function useRowPick(rows, keyOf = r => r.id) {
  const isMobile = useIsMobile();
  const on = CORE_SHELL && !isMobile;
  const [key, setKey] = useState(null);
  // แถวที่เลือกถูกกรองออก/ถูกลบไปแล้ว = ไม่มีแถวที่เลือก (ห้ามสั่งกับแถวที่มองไม่เห็น)
  const picked = on && key != null ? (rows || []).find(r => String(keyOf(r)) === String(key)) ?? null : null;
  const row = (r, onDouble) => {
    if (!on) return {};
    const k = keyOf(r);
    const sel = picked != null && String(k) === String(key);
    const toggle = () => setKey(sel ? null : k);
    return {
      className: `row-pick${sel ? ' picked' : ''}`, 'aria-selected': sel, tabIndex: 0,
      onClick: (e) => { if (!e.target.closest('button, a, input, select, label')) toggle(); },
      /* แถวที่แก้ค่าในช่องได้เลย: กำลังพิมพ์แถวไหน = เลือกแถวนั้น */
      onFocus: (e) => { if (e.target.closest('input, select, textarea')) setKey(k); },
      onDoubleClick: onDouble ? (e) => { if (!e.target.closest('button, a, input, select, label')) { setKey(k); onDouble(r); } } : undefined,
      onKeyDown: (e) => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } },
    };
  };
  /** ปุ่มบน Tool Bar ที่ทำกับแถวที่เลือก · ไม่ได้เลือก = จาง พร้อมบอกเหตุผล · `label` = ชื่อเต็มในป้ายลอย */
  const tool = (toolKey, run, { label, disabled = false, why } = {}) => (on ? {
    key: toolKey, label, disabled: !picked || disabled, why: !picked ? 'เลือกแถวในตารางก่อน' : why, onClick: () => picked && run(picked),
  } : null);
  /** หน้าตรวจสอบ: ยังไม่ตรวจ = ปุ่ม "เพิ่ม" · ตรวจแล้ว = ปุ่ม "แก้ไข" (เปิด popup ตัวเดียวกัน) */
  const check = (isDone, open) => (on ? [
    tool('add', open, { disabled: !!picked && isDone(picked), why: 'แถวนี้ตรวจแล้ว กดแก้ไข' }),
    tool('edit', open, { disabled: !!picked && !isDone(picked), why: 'แถวนี้ยังไม่ตรวจ กดเพิ่ม' }),
  ] : null);
  return { on, picked, row, tool, check, set: setKey };
}
