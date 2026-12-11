/* 📺 TvCardGrid — กริดการ์ด `<PartCard>` ของกลาง ที่ "ขยายใหญ่ + แบ่งหน้าหมุนเอง" เมื่อเปิดบนจอ TV
   (2026-12-11 · คำสั่ง user · UI §6.31.1)
   user: *"หน้าที่เป็นการ์ดรูปแบบนี้ พอเปิดในทีวี จะไม่เอา column เยอะแบบนี้ เพื่อให้ได้ภาพที่ใหญ่ … เลื่อนสไลด์อัตโนมัติ"*
   → เลือกแบบ "คงชาร์ต/หัวเรื่องไว้ + ขยายการ์ดให้สูงขึ้น" · หมุนทุก 8 วิ · *"ใส่ทุกหน้าเลย"*

   · จอคอม/มือถือ = `<div style={{ ...partCardGrid(), ...style }}>` เดิมเป๊ะ (ห้ามต่างแม้พิกเซลเดียว)
   · จอ TV (`useTvShell`) = การ์ดขยาย `scale` เท่า + คอลัมน์กว้างขั้นต่ำ `colMin` (จอ 1920 = 3 คอลัมน์)
     + ตัดหน้าตามแถวการ์ดแล้วหมุนเองด้วย `useTvPager` + `<TvPagerBar>` (UI §6.31 · ห้ามเขียนตัวหมุนเอง)
   🔴 ขยายด้วย `zoom` ที่ **การ์ดข้างใน** ส่วนกล่องที่ติด `data-tv-item` ไม่ zoom —
      ตัวแบ่งหน้าวัด `offsetTop/offsetHeight` ของกล่องนอก ⇒ ค่าที่วัดตรงทั้ง Chromium 94 (จอ TV) และรุ่นใหม่
      (zoom ที่ตัวที่ถูกวัดเอง = Cr94 คืนขนาดหารด้วย zoom ⇒ ตัดหน้าผิด) · ไม่แตะ PartCard (ของกลาง)
   🔴 **ตัวหมุนหน้ามีได้ตัวเดียวต่อจอ** — หน้าที่มีหลายกริด (โซนสถานะ `StatusZones` · หลายบอร์ดในหน้าเดียว)
      กริดแรกที่ mount ได้ตัวหมุน (`claimPager`) · กริดอื่นแค่ขยาย แล้วปล่อยให้ตัววนจอแบ่ง "ส่วน" เอง (§6.33)
      ไม่งั้นแถบหน้าซ้อนกันกลางล่าง + กล่องที่ 2 ถูกตั้งสูงถึงขอบจอ = หลุดจอ
   🔴 children = การ์ดทีละใบ (ตัวที่ `map` ออกมา) — ห่อทีละใบด้วย `data-tv-item`
   ⚠️ modal/ของ `position:fixed` ห้ามอยู่ในกริดนี้ (กล่องแบ่งหน้าเลื่อนด้วย scrollTop) */
import { Children, useEffect, useRef, useState } from 'react';
import useTvShell from '../utils/useTvShell';
import useIsMobile from '../utils/useIsMobile';
import useTvPager from '../utils/useTvPager';
import TvPagerBar from './TvPagerBar';
import { partCardGrid, PART_CARD_MIN } from './PartCard';

export const TV_CARD_SCALE = 1.8;     // ขยาย 1.8 เท่า (11/12 user เลือกแบบคงชาร์ตไว้ + "ขยายการ์ดให้สูงขึ้น") ⇒ 1 แถวเต็มที่ว่างใต้ชาร์ต
export const TV_CARD_COL_MIN = 560;   // คอลัมน์กว้างขั้นต่ำ ⇒ จอ 1920 ได้ 3 คอลัมน์ (เดิม 5)
export const TV_CARD_FLIP_SEC = 8;    // หมุนหน้าทุก 8 วิ (user: 15 ช้าไป · 5 = อ่านการ์ด 3 ใบไม่ทัน)

/* ── เจ้าของตัวหมุนหน้า (หนึ่งตัวต่อจอ) ── */
let pagerOwner = null;
const claimants = new Set();   // ฟังก์ชัน "ลองรับตำแหน่ง" ของกริดที่รออยู่
function usePagerOwnership(enabled) {
  const me = useRef({});
  const [own, setOwn] = useState(false);
  useEffect(() => {
    if (!enabled) { setOwn(false); return undefined; }
    const tryClaim = () => {
      if (!pagerOwner) pagerOwner = me.current;
      setOwn(pagerOwner === me.current);
    };
    claimants.add(tryClaim);
    tryClaim();
    return () => {
      claimants.delete(tryClaim);
      if (pagerOwner === me.current) {
        pagerOwner = null;
        claimants.forEach(fn => fn());   // ตัวที่รออยู่รับต่อ (ตัวแรกที่เหลือ)
      }
    };
  }, [enabled]);
  return own;
}

export default function TvCardGrid({ children, dataKey = '', style, scale = TV_CARD_SCALE, colMin = TV_CARD_COL_MIN, intervalSec = TV_CARD_FLIP_SEC }) {
  const tv = useTvShell();
  const isMobile = useIsMobile();
  const on = tv && !isMobile;
  const owner = usePagerOwnership(on);
  const boxRef = useRef(null);
  const pager = useTvPager(boxRef, { enabled: on && owner, intervalSec, dataKey: `${dataKey}|${scale}` });

  if (!on) return <div style={{ ...partCardGrid(), ...style }}>{children}</div>;

  const items = Children.toArray(children).filter(Boolean);
  return (
    <>
      <div ref={boxRef} data-tv-nofit={owner ? '' : undefined}>
        <div style={{ ...partCardGrid(Math.max(colMin, Math.round(PART_CARD_MIN * scale))), ...style, gap: 16 }}>
          {items.map((c, i) => (
            <div key={c.key ?? i} data-tv-item="" style={{ minWidth: 0 }}>
              <div style={{ zoom: scale }}>{c}</div>
            </div>
          ))}
        </div>
      </div>
      {owner && <TvPagerBar pager={pager} intervalSec={intervalSec} />}
    </>
  );
}
