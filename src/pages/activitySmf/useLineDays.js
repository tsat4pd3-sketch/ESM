/* ══ 🗓️ วันหยุดของไลน์ในช่วงวันที่ — ปฏิทินบริษัท + ปฏิทินไลน์ (`line_calendar`) ตัดสินที่ `lineDayState()` (07/12 · loop smf01) ══
   คืน { off:Set<'YYYY-MM-DD'>, err, loaded } · อ่านไม่ได้ = err (จอเขียนบอก · ห้ามตีเป็น "ไม่มีวันหยุด" เงียบ) */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { loadCompanyCalendar } from '../../utils/companyCalendar';
import { indexLineCalendar, lineOffDays, loadLineCalendar } from '../../utils/lineCalendar';
import useProductionLines from '../../utils/useProductionLines';
import { addDaysStr } from '../../utils/workDate';

export default function useLineDays(lineName, from, to) {
  const lines = useProductionLines();
  const [got, setGot] = useState({ key: '', rows: [], map: null, err: '' });
  const key = `${from}|${to}`;
  useEffect(() => {
    let alive = true;
    if (!from || !to) return () => { alive = false; };
    Promise.all([loadLineCalendar(supabase, from, to), loadCompanyCalendar().catch(() => null)]).then(([r, map]) => {
      if (alive) setGot({ key, rows: r.rows, map, err: r.error || (map ? '' : 'โหลดปฏิทินบริษัทไม่ได้') });
    });
    return () => { alive = false; };
  }, [from, to, key]);
  return useMemo(() => {
    if (got.key !== key) return { off: new Set(), err: '', loaded: false };
    const dates = [];
    for (let d = from, i = 0; d && d <= to && i < 400; d = addDaysStr(d, 1), i += 1) dates.push(d);
    return { off: lineOffDays(dates, { lineName, index: indexLineCalendar(got.rows), lines: lines || [], dayTypeMap: got.map }), err: got.err, loaded: true };
  }, [got, key, from, to, lineName, lines]);
}
