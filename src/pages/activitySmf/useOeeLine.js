/* ══ 📈 ตัวโหลดข้อมูล OEE รายไลน์ (ทั้งปี) ให้จุดโปรเจค OEE — สูตรอยู่ oeeLine.js (06/12 · loop smf01) ══
   · DR (anon): production_sessions ของไลน์ (ไม่ใช่ void) → downtime_logs + prod_orders ผ่าน fetchByIds (กันเพดาน 1000 แถว/URL ยาว)
   · Main: จุดงาน (workstations) ของไลน์ → เช็คชื่อที่ "มา" (daily_production_logs.assigned_line = id จุดงาน)
   · เลือกเฉพาะคอลัมน์ที่ใช้ (egress) · ปีเดียว ไลน์เดียว (~700 กะ/ปี)
   · พลาดชิ้นไหน = คืน error ของชิ้นนั้นให้จอเขียนบอก ห้ามโชว์ 0 เงียบ · Man Power โหลดไม่ได้ = presence null (ไม่ใช่ [])
   · guard `alive` กันผลเก่าทับ (เปลี่ยนไลน์/ปีเร็วๆ) · deps เป็น primitive ล้วน */
import { useEffect, useState } from 'react';
import { supabase, supabaseDR } from '../../supabaseClient';
import { SESSION_STATUSES_REAL } from '../../utils/sessionStatus';
import { fetchAllPages, fetchByIds } from '../../utils/fetchByIds';
import { loadPairMap } from '../../utils/useProducts';

const SESS_COLS = 'id, work_date, shift, shift_min, status, oee, oee_a, oee_p, oee_q, actual_qty, qty_ng, qty_suspect, qty_repair';

export default function useOeeLine(lineName, lineId, year) {
  const [st, setSt] = useState({ loading: true, error: null, sessions: [], downtimes: [], orders: [], presence: null, presenceError: null, pairMap: null });
  useEffect(() => {
    let alive = true;
    if (!lineName) { setSt(s => ({ ...s, loading: false, error: 'จุดนี้ยังไม่ผูกไลน์' })); return () => { alive = false; }; }
    setSt(s => ({ ...s, loading: true, error: null }));
    (async () => {
      const from = `${year}-01-01`, to = `${year}-12-31`;
      const sess = await fetchAllPages(() => supabaseDR.from('production_sessions').select(SESS_COLS)
        .eq('line_name', lineName).in('status', SESSION_STATUSES_REAL).gte('work_date', from).lte('work_date', to), { orderBy: 'id' });
      if (!alive) return;
      if (sess.error) { setSt(s => ({ ...s, loading: false, error: `โหลดกะผลิตไม่ได้: ${sess.error}` })); return; }
      const ids = sess.rows.map(r => r.id);
      const [dt, od, pairMap, pres] = await Promise.all([
        fetchByIds(ids, (part) => supabaseDR.from('downtime_logs')
          .select('id, session_id, duration_min, machine_no, type:dr_downtime_types(name_th, six_big_loss)').in('session_id', part)),
        fetchByIds(ids, (part) => supabaseDR.from('prod_orders').select('id, session_id, mat_no, qty_actual').in('session_id', part)),
        loadPairMap(),
        (async () => {
          if (lineId == null) return { rows: null, error: 'ไม่รู้ id ไลน์ในทะเบียน' };
          const ws = await supabase.from('workstations').select('id').eq('line_id', lineId);
          if (ws.error) return { rows: null, error: ws.error.message };
          const wsIds = (ws.data || []).map(w => String(w.id));
          if (!wsIds.length) return { rows: null, error: 'ไลน์นี้ยังไม่มีจุดงานในทะเบียน — นับคนไม่ได้' };
          const r = await fetchAllPages(() => supabase.from('daily_production_logs').select('id, work_date, shift')
            .in('assigned_line', wsIds).eq('is_present', true).gte('work_date', from).lte('work_date', to), { orderBy: 'id' });
          return r.error ? { rows: null, error: r.error } : { rows: r.rows, error: r.truncated ? 'เช็คชื่อเยอะเกินเพดาน — โหลดไม่ครบ' : null };
        })(),
      ]);
      if (!alive) return;
      const err = dt.error ? `โหลด downtime ไม่ได้: ${dt.error}` : od.error ? `โหลดใบผลิตไม่ได้: ${od.error}`
        : (dt.truncated || od.truncated || sess.truncated) ? 'ข้อมูลเยอะเกินเพดาน — โหลดไม่ครบ ตัวเลขอาจต่ำกว่าจริง' : null;
      setSt({ loading: false, error: err, sessions: sess.rows, downtimes: dt.rows, orders: od.rows,
        presence: pres.rows, presenceError: pres.error, pairMap });
    })().catch(e => { if (alive) setSt(s => ({ ...s, loading: false, error: String(e?.message || e) })); });
    return () => { alive = false; };
  }, [lineName, lineId, year]);
  return st;
}
