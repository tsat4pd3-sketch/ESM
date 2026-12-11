/* 📺 TvCardGrid — กริดการ์ด `<PartCard>` ที่ "ขยายใหญ่ + แบ่งหน้าหมุนเอง" เมื่อเปิดบนจอ TV (2026-12-11 · คำสั่ง user)
   user: *"หน้าที่เป็นการ์ดรูปแบบนี้ พอเปิดในทีวี จะไม่เอา column เยอะแบบนี้ เพื่อให้ได้ภาพที่ใหญ่
   อาจจะมีแค่ 2 row ที่เห็น และเลื่อนสไลด์อัตโนมัติไปเอง"*

   · จอคอม/มือถือ = `<div style={partCardGrid()}>` เดิมเป๊ะ (ห้ามต่างแม้พิกเซลเดียว)
   · จอ TV (`useTvShell`) = การ์ดขยาย `scale` เท่า + คอลัมน์กว้างขั้นต่ำ `colMin` (จอ 1920 = 3 คอลัมน์)
     + ตัดหน้าตามแถวการ์ดแล้วหมุนเองด้วย `useTvPager` + `<TvPagerBar>` (UI §6.31 · ห้ามเขียนตัวหมุนเอง)
   🔴 ขยายด้วย `zoom` ที่ **การ์ดข้างใน** ส่วนกล่องที่ติด `data-tv-item` ไม่ zoom —
      ตัวแบ่งหน้าวัด `offsetTop/offsetHeight` ของกล่องนอก ⇒ ค่าที่วัดตรงทั้ง Chromium 94 (จอ TV) และรุ่นใหม่
      (zoom ที่ตัวที่ถูกวัดเอง = Cr94 คืนขนาดหารด้วย zoom ⇒ ตัดหน้าผิด) · ไม่แตะ PartCard (ของกลาง)
   🔴 children = การ์ดทีละใบ (ตัวที่ `map` ออกมา) — ห่อทีละใบด้วย `data-tv-item`
   ⚠️ modal/ของ `position:fixed` ห้ามอยู่ในกริดนี้ (กล่องแบ่งหน้าเลื่อนด้วย scrollTop) */
import { Children, useRef } from 'react';
import useTvShell from '../utils/useTvShell';
import useIsMobile from '../utils/useIsMobile';
import useTvPager from '../utils/useTvPager';
import TvPagerBar from './TvPagerBar';
import { partCardGrid, PART_CARD_MIN } from './PartCard';

export const TV_CARD_SCALE = 1.8;     // ขยาย 1.8 เท่า (11/12 user เลือกแบบคงชาร์ตไว้ + "ขยายการ์ดให้สูงขึ้น") ⇒ 1 แถวเต็มที่ว่างใต้ชาร์ต
export const TV_CARD_COL_MIN = 560;   // คอลัมน์กว้างขั้นต่ำ ⇒ จอ 1920 ได้ 3 คอลัมน์ (เดิม 5)
export const TV_CARD_FLIP_SEC = 8;    // หมุนหน้าทุก 8 วิ (user: 15 ช้าไป · 5 = อ่านการ์ด 3 ใบไม่ทัน)

export default function TvCardGrid({ children, dataKey = '', scale = TV_CARD_SCALE, colMin = TV_CARD_COL_MIN, intervalSec = TV_CARD_FLIP_SEC }) {
  const tv = useTvShell();
  const isMobile = useIsMobile();
  const on = tv && !isMobile;
  const boxRef = useRef(null);
  const pager = useTvPager(boxRef, { enabled: on, intervalSec, dataKey: `${dataKey}|${scale}` });

  if (!on) return <div style={partCardGrid()}>{children}</div>;

  const items = Children.toArray(children).filter(Boolean);
  return (
    <>
      <div ref={boxRef} data-tv-nofit="">
        <div style={{ ...partCardGrid(Math.max(colMin, Math.round(PART_CARD_MIN * scale))), gap: 16 }}>
          {items.map((c, i) => (
            <div key={c.key ?? i} data-tv-item="" style={{ minWidth: 0 }}>
              <div style={{ zoom: scale }}>{c}</div>
            </div>
          ))}
        </div>
      </div>
      <TvPagerBar pager={pager} intervalSec={intervalSec} />
    </>
  );
}
