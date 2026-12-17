/* ══ 📊 ตัวโหลด Summary Daily / Monthly / Summary Type ของจุด OEE (1 ไลน์ · ช่วงวันที่) — 07/12 · loop smf01 ══
   · DR (anon): production_sessions ที่ปิดแล้ว (ค่า OEE ตรึงตอนปิดกะ) → downtime_logs / prod_orders / defect_logs ผ่าน fetchByIds
   · ช่วงสูงสุด = 1 ปี (Monthly) · เลือกเฉพาะคอลัมน์ที่ใช้ (egress) · ใช้ร่วมสูตร `lineBuckets()` (oeeLine.js)
   · กะที่ยังเปิด = ไม่อยู่ในสรุป (ยังไม่มีค่า OEE ตรึง) + เขียนบอกจำนวน · พลาดชิ้นไหน = เขียนบอก ห้ามโชว์ 0 เงียบ
   · guard `alive` กันผลเก่าทับ · deps เป็น primitive ล้วน */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabaseDR } from '../../supabaseClient';
import { SESSION_STATUSES_REAL } from '../../utils/sessionStatus';
import { fetchAllPages, fetchByIds } from '../../utils/fetchByIds';
import { loadPairMap, loadProductsMaster } from '../../utils/useProducts';

const SESS_COLS = 'id, work_date, shift, shift_min, status, oee, oee_a, oee_p, oee_q, actual_qty, qty_ng, qty_suspect, qty_repair';

export default function useProdTrend(lineName, from, to) {
  const [st, setSt] = useState({ key: null });
  /* 🕳️ 15/12 (UI §6.55) — `reload` ให้แถบแดง "อ่านไม่สำเร็จ" มีปุ่มลองใหม่ · nonce เป็น primitive ใน deps */
  const [nonce, setNonce] = useState(0);
  const reload = useCallback(() => { setSt({ key: null }); setNonce(n => n + 1); }, []);
  const key = `${lineName}|${from}|${to}`;
  useEffect(() => {
    let alive = true;
    const k = `${lineName}|${from}|${to}`;
    if (!lineName) { setSt({ key: k, error: 'จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค' }); return () => { alive = false; }; }
    (async () => {
      const sess = await fetchAllPages(() => supabaseDR.from('production_sessions').select(SESS_COLS)
        .eq('line_name', lineName).in('status', SESSION_STATUSES_REAL).gte('work_date', from).lte('work_date', to), { orderBy: 'id', maxPages: 1000 });
      if (!alive) return;
      if (sess.error) { setSt({ key: k, error: `โหลดกะผลิตไม่ได้: ${sess.error}` }); return; }
      const notes = [];
      const openN = sess.rows.filter(s => s.status === 'open').length;
      /* 08/12 user ตัดคำเตือน "กะที่ยังเปิด…" ออก — รายงานนับเฉพาะกะที่ปิดแล้ว (กะสดดูที่ Line Monitor OEE) · openN ยังส่งออกไปให้จออ่านได้ */
      const sessions = sess.rows.filter(s => s.status !== 'open');
      const ids = sessions.map(s => s.id);
      const [dt, od, df, pairMap, master] = await Promise.all([
        fetchByIds(ids, (c) => supabaseDR.from('downtime_logs')
          .select('id, session_id, duration_min, machine_no, type:dr_downtime_types(name_th, six_big_loss)').in('session_id', c)),
        fetchByIds(ids, (c) => supabaseDR.from('prod_orders').select('id, session_id, mat_no, qty_actual').in('session_id', c)),
        fetchByIds(ids, (c) => supabaseDR.from('defect_logs').select('id, session_id, qty_ng, qty_suspect, prod_orders(mat_no), dr_defect_types(name_th)').in('session_id', c)),
        loadPairMap(),
        loadProductsMaster().catch(() => null),
      ]);
      if (!alive) return;
      if (dt.error || dt.truncated) notes.push(`โหลด downtime ไม่ครบ${dt.error ? `: ${dt.error}` : ''}`);
      if (od.error || od.truncated) notes.push(`โหลดใบผลิตไม่ครบ — SPH อาจต่ำกว่าจริง${od.error ? `: ${od.error}` : ''}`);
      if (df.error || df.truncated) notes.push(`โหลดของเสียไม่ครบ${df.error ? `: ${df.error}` : ''}`);
      if (sess.truncated) notes.push('กะผลิตเยอะเกินเพดาน — โหลดไม่ครบ');
      if (!pairMap) notes.push('โหลดทะเบียนพาร์ทคู่ไม่ได้ — SPH ยังไม่ยุบงานคู่ RH/LH (อาจสูงกว่าจริง)');
      if (master == null) notes.push('โหลดชื่อพาร์ทไม่ได้');
      const names = new Map((master || []).map(p => [p.mat_no, p]));
      /* 🕳️ errs = ชิ้นที่ "อ่านไม่ได้" (ไม่ใช่แค่ไม่ครบ) — จอหัวข้อที่พึ่งชิ้นนั้นต้องเป็นแถบแดง ไม่ใช่กราฟ 0 (UI §6.55) */
      const errs = { dt: dt.error || null, od: od.error || null, df: df.error || null };
      setSt({ key: k, notes, openN, sessions, downtimes: dt.rows || [], orders: od.rows || [], defects: df.rows || [], pairMap, names, errs });
    })().catch(e => { if (alive) setSt({ key: k, error: String(e?.message || e) }); });
    return () => { alive = false; };
  }, [lineName, from, to, nonce]);
  return useMemo(() => (st.key === key ? { ...st, reload } : null), [st, key, reload]);
}
