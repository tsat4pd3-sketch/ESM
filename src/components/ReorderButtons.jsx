import { useState } from 'react';
import useBusyAction from '../utils/useBusyAction';
import Icon from './Icon';
import { tr } from '../utils/i18n';

/* ══ ↕️ ReorderButtons — ปุ่มเลื่อนลำดับ ↑↓ ของกลาง (2026-12-17 · UI-CONVENTIONS §6.62 · ต้นแบบ เส้นทางผลิต `RoutingPanel`) ══
   ปัญหาเดิม: ~25 ไฟล์วาด ▲▼/↑↓ เองคนละแบบ — ตัว 13px กดยากบน handheld · ไม่มี aria-label (โปรแกรมอ่านจอได้ยินแค่ "▲")
   · ปุ่มที่เขียน DB ไม่มีตัวกันกดซ้ำ ⇒ แตะเบิ้ลระหว่างสลับเลขลำดับ = ยิงสลับ 2 รอบพร้อมกัน ลำดับเพี้ยน

   กติกา:
   1. `onMove(dir)` — dir = -1 (ขึ้น) / +1 (ลง) · คืน Promise ได้ → ปุ่มคู่นั้นล็อก + วงหมุนจนกว่าจะจบ (useBusyAction)
   2. ตัวกันทั้งลิสต์ (สลับแถว 1 กับแถว 2 พร้อมกัน) = หน้าห่อ `useBusyAction(move)` แล้วส่ง `disabled={moving}` ทุกแถว
   3. แถวแรกปิด ↑ · แถวสุดท้ายปิด ↓ (คำนวณจาก `index`/`total` ให้เอง)
   4. `label` = ชื่อรายการ → aria-label "เลื่อน <ชื่อ> ขึ้น/ลง" · กล่อง 30×30 ตระกูลเดียวกับ `<IconButton>`/`<DeleteButton>` (`.icon-btn` · จอทัช 44 ด้วย `.tbtn`) วางเรียงกันได้ไม่เหลื่อม */
export default function ReorderButtons({ index, total, onMove, label, disabled = false }) {
  const [run, busy] = useBusyAction((dir) => onMove?.(dir));
  const [lastDir, setLastDir] = useState(0);   // ปุ่มที่กด = โชว์วงหมุนแทนลูกศร (ความกว้างไม่กระโดด)
  const name = label ? `${label} ` : '';
  const btn = (dir) => {
    const edge = dir < 0 ? index <= 0 : index >= total - 1;
    const word = dir < 0 ? tr('ขึ้น') : tr('ลง');
    return (
      <button type="button" className="icon-btn tbtn reorder-btn" disabled={disabled || busy || edge}
        aria-busy={busy || undefined}
        aria-label={`${tr('เลื่อน')} ${name}${word}`} title={`${tr('เลื่อน')}${word}`}
        onClick={(e) => { e.stopPropagation(); setLastDir(dir); run(dir); }}>
        {busy && lastDir === dir
          ? <span className="busy-spin" aria-hidden="true" />
          : <Icon name={dir < 0 ? 'ArrowUp' : 'ArrowDown'} size={16} />}
      </button>
    );
  };
  return (
    <span className="reorder-btns" role="group" aria-label={tr('เลื่อนลำดับ')}>
      {btn(-1)}{btn(1)}
    </span>
  );
}
