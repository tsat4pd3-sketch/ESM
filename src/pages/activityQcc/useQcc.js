/* ══ 👥 QCC — ตัวโหลดโครงการทั้งปี + สิทธิ์พิจารณาของบัญชีนี้ · 06/12 · loop smf01 ══
   · จอรายการไม่ดึง forms/photos (ก้อนใหญ่ · egress) — เปิดใบค่อยดึงเต็มทีละใบ (`loadQccFull`)
   · `committee` = บัญชีนี้เป็นคณะกรรมการ QCC ของปีไหม (RPC act06_is_committee · ฝั่ง DB ตัดสินซ้ำตอนเขียน)
   · `myCode` = รหัสพนักงานของบัญชีนี้ (กันพิจารณากลุ่มของตัวเอง) · พลาดชิ้นไหน = err ให้จอเขียนบอก */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchAllPages } from '../../utils/fetchByIds';

export const QCC_LIST_COLS = 'id, year, reg_no, ref_code, status, group_name, section, department, topic, leader_code, leader_name, manager_code, manager_name, '
  + 'members, start_month, end_month, cost_total, return_month, progress_pct, submitted_at, review_note, reviewed_by_name, reviewed_at, created_by, updated_at, updated_by_name';

export async function loadQccFull(id) {
  return supabase.from('act06_qcc').select(`${QCC_LIST_COLS}, forms, photos`).eq('id', id).maybeSingle();
}

export default function useQcc(year, tick, active) {
  const key = `${year}|${tick}`;
  const [got, setGot] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const [rows, com, me] = await Promise.all([
        fetchAllPages(() => supabase.from('act06_qcc').select(QCC_LIST_COLS).eq('year', year), { orderBy: 'id' }),
        supabase.rpc('act06_is_committee', { p_year: year }),
        supabase.rpc('act06_my_code'),
      ]);
      if (!alive) return;
      const err = (rows.error ? `${'โหลดโครงการ QCC ไม่สำเร็จ'}: ${rows.error}` : '') || (rows.truncated ? 'ข้อมูลเยอะเกินเพดาน — โหลดไม่ครบ' : '')
        || (com.error ? `${'อ่านรายชื่อคณะกรรมการ QCC ไม่ได้'}: ${com.error.message}` : '');
      setGot({ key, err, rows: rows.rows || [], committee: com.data === true, myCode: me.data ? String(me.data) : '' });
    })().catch(e => { if (alive) setGot({ key, err: String(e?.message || e), rows: [], committee: false, myCode: '' }); });
    return () => { alive = false; };
  }, [key, year, active]);
  return got.key === key ? got : null;
}
