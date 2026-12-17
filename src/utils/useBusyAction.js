import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

/* ⏳ useBusyAction — ตัวกันกดซ้ำของ `<BusyButton>` (UI-CONVENTIONS §6.58 · 15/12)
   ref = กันทันที (ไม่รอ render) · state = ให้จอโชว์ · หน้าใช้ตรงได้เมื่อต้องส่ง `busy` ไปที่อื่นด้วย (เช่น `<Modal busy>`) */
/** ห่อฟังก์ชัน async ให้รันทีละครั้ง — คืน [run, busy] · เรียก run ซ้ำตอนยังไม่จบ = คืน undefined ไม่เรียก fn */
export default function useBusyAction(fn) {
  const inFlight = useRef(false);
  const alive = useRef(true);
  const fnRef = useRef(fn);
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => { fnRef.current = fn; });
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const run = useCallback(async (...args) => {
    if (inFlight.current) return undefined;
    inFlight.current = true;
    setBusy(true);
    try {
      return await fnRef.current?.(...args);
    } finally {
      inFlight.current = false;
      if (alive.current) setBusy(false);
    }
  }, []);
  return [run, busy];
}

