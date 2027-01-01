import { useLayoutEffect, useState } from 'react';
import useIsMobile from './useIsMobile';
import { CORE_SHELL } from './coreShell';
import { TOP_SEARCH_ID } from './pageSearch';

/** จอนี้มีช่องค้นหาบนสุดให้ใช้จริงไหม — มือถือ · โหมดจอ TV · `?shell=off` ไม่มีแถบบน ⇒ false (ช่องในหน้าต้องยังอยู่ ไม่งั้นค้นไม่ได้เลย) */
export default function useTopSearch(want = true) {
  const isMobile = useIsMobile();
  const [there, setThere] = useState(false);
  // ไม่มี deps โดยตั้งใจ: สลับโหมด TV แล้วแถบบนหาย/กลับมาระหว่างเปิดหน้าอยู่ · ค่าเท่าเดิม = ไม่ render ซ้ำ
  useLayoutEffect(() => { setThere(!!document.getElementById(TOP_SEARCH_ID)); });
  return want && CORE_SHELL && !isMobile && there;
}
