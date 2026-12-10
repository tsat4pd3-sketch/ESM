/* ══ 👥 รายชื่อราย CC ของ Store Usage (`su_members` · 06/12 คำสั่ง user) ══
   ผู้เบิก (requester) = "ตั้งรายชื่อต่อ CC" — CC ที่ตั้งแล้ว: ไม่อยู่ในรายชื่อ = เปิดใบจอง/ใบขอเบิกไม่ได้ แม้ role จะมี su:book
   Admin (admin) = "ทีมแต่งตั้ง Admin งานนั้นๆ" — แก้ MAX/MIN + ตั้งผู้เบิกของ CC ตัวเอง
   · CC ที่ยังไม่ตั้งรายชื่อ/ยังไม่แต่งตั้ง Admin = พฤติกรรมเดิม (จอต้องเขียนบอก)
   · ด่านจริงอยู่ DB: su_can_request() / su_can_minmax() (migration 20261206k) — ตรรกะที่นี่ต้องตรงกัน
   · อ่านไม่ได้ = `err` (ห้ามตีเป็น "ยังไม่ตั้ง" เงียบ ๆ — จอเขียนบอก แล้วปล่อยให้ DB ตัดสิน) */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchAllPages } from '../../utils/fetchByIds';

export const MEMBER_COLS = 'id, cost_center, user_id, role, can_request, can_book, note, created_at, profiles(full_name, section, role)';

export { memberRights, canEditMinMax } from '../../utils/storeUsage';

export function useMyUid() {
  const [uid, setUid] = useState(null);
  useEffect(() => {
    let alive = true;
    supabase.auth.getUser().then(({ data }) => { if (alive) setUid(data?.user?.id || null); });
    return () => { alive = false; };
  }, []);
  return uid;
}

/** แถว su_members ของ CC เดียว (cc ว่าง = ไม่โหลด) */
export default function useSuMembers(cc, tick) {
  const [state, setState] = useState({ cc: null, rows: [], err: '' });
  useEffect(() => {
    let alive = true;
    if (!cc) { setState({ cc: '', rows: [], err: '' }); return () => { alive = false; }; }
    supabase.from('su_members').select(MEMBER_COLS).eq('cost_center', cc).limit(1000).then(({ data, error }) => {
      if (alive) setState({ cc, rows: error ? [] : (data || []), err: error ? error.message : '' });
    });
    return () => { alive = false; };
  }, [cc, tick]);
  const loading = !!cc && state.cc !== cc;
  return { rows: loading ? [] : state.rows, err: loading ? '' : state.err, loading };
}

/** su_members ทุก CC (ตารางเล็ก · ใช้ที่ Setting › ผู้เบิก และตัดสินสิทธิ์ MAX/MIN รายแถว) — active=false = ไม่โหลด */
export function useAllSuMembers(tick, active = true) {
  const [state, setState] = useState({ rows: [], err: '', loading: true });
  useEffect(() => {
    let alive = true;
    if (!active) return () => { alive = false; };
    setState(s => ({ ...s, loading: true }));
    fetchAllPages(() => supabase.from('su_members').select(MEMBER_COLS)).then(res => {
      if (alive) setState({ rows: res.error ? [] : res.rows, err: res.error || '', loading: false });
    });
    return () => { alive = false; };
  }, [tick, active]);
  return state;
}
