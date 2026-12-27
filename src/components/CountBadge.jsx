/* 🔴 <CountBadge> — ป้ายตัวเลขมุมปุ่ม (คิวงาน/กระดิ่ง) ตัวเดียวทั้งแอป (2026-12-21 · UI §6.64)
     <CountBadge n={q.badge} known={q.known} title="มีงานรอคุณ 3 รายการ" ring="var(--bg3)" style={{ top:-4, right:-4 }} />
   · n = 0 ไม่วาด · เกิน 99 = "99+" · เลขเพิ่ม = เด้ง 1 ครั้ง (กฎอยู่ `utils/badgeBump.js`)
   · 🔴 ต้องเรนเดอร์ไว้ตลอด ห้ามครอบ `n > 0 && <CountBadge>` — ถอดออกตอน 0 = ลืมค่าเดิม งานแรกที่เข้ามาไม่เด้ง
   · `known={false}` = เลขยังเชื่อไม่ได้ (กำลังโหลด/โหลดไม่ครบ)
   · `bump={false}` = เลขที่เปลี่ยนตามตัวกรอง/ผังที่เลือก (เปลี่ยนมุมมอง ≠ มีงานใหม่)
   · แท็บเบราว์เซอร์ซ่อนอยู่ = รอเด้งตอนกลับมาดู */
import { useEffect, useRef, useState } from 'react';
import { bumpStep, badgeText } from '../utils/badgeBump';

export default function CountBadge({ n = 0, known = true, bump = true, title, color, ring, style }) {
  const seen = useRef(null);
  const [turn, setTurn] = useState(0);   // เปลี่ยนเลข = เล่นแอนิเมชันใหม่ (ใช้เป็น key)
  const [on, setOn] = useState(false);   // เล่นจบต้องปลดคลาส — ป้ายหายตอน 0 แล้ววาดใหม่พร้อมคลาสเดิม = เด้งซ้ำทั้งที่เลขไม่เพิ่ม

  useEffect(() => {
    const play = () => { setTurn(t => t + 1); setOn(true); };
    const r = bumpStep(seen.current, n, known);
    seen.current = r.seen;
    if (!r.bump || !bump) { setOn(false); return; }
    if (!document.hidden) { play(); return; }
    const onShow = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', onShow);
      play();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
  }, [n, known, bump]);

  if (!(n > 0)) return null;
  return (
    <span key={turn} title={title} className={`count-badge${on ? ' bump' : ''}`}
      style={{ ...(color ? { background: color } : null), ...(ring ? { '--badge-ring': ring } : null), ...style }}>
      {badgeText(n)}
    </span>
  );
}
