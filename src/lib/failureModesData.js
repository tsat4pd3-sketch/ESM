/* ══ 🔧 โหลดทะเบียนอาการเสีย `mtn_failure_modes` (DR) — 2026-12-10 ══
   กฎทั้งหมดอยู่ `utils/failureModes.js` · ไฟล์นี้แค่โหลด
   🔴 อ่านไม่ได้ / ตารางยังไม่มี (migration ยังไม่ลง) = `failed` ⇒ ด่านไม่บังคับ + จอเขียนบอก (ห้ามโชว์ลิสต์ว่างเฉยๆ) */
import { useEffect, useState } from 'react';
import { supabaseDR } from '../supabaseClient';

export async function loadFailureModes({ includeInactive = false } = {}) {
  let q = supabaseDR.from('mtn_failure_modes').select('id, key, label, hint, keywords, sort_order, is_active');
  if (!includeInactive) q = q.eq('is_active', true);
  const { data, error } = await q.order('sort_order').order('label');
  if (error) return { modes: null, error: error.message || String(error) };
  return { modes: data || [], error: null };
}

/** @returns {{ modes: object[]|null, loading: boolean, failed: boolean, message: string }} */
export function useFailureModes(dep = 0) {
  const [st, setSt] = useState({ modes: null, loading: true, failed: false, message: '' });
  useEffect(() => {
    let alive = true;
    setSt(s => ({ ...s, loading: true }));
    loadFailureModes().then(r => {
      if (!alive) return;
      setSt({ modes: r.modes, loading: false, failed: !!r.error || !r.modes?.length, message: r.error || (r.modes?.length ? '' : 'ทะเบียนอาการเสียยังว่าง') });
    }).catch(e => { if (alive) setSt({ modes: null, loading: false, failed: true, message: e?.message || String(e) }); });
    return () => { alive = false; };
  }, [dep]);
  return st;
}
