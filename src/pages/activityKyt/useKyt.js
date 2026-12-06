/* ══ 🛡️ KYT — ตัวโหลดข้อมูลทั้งปี (ทีม · สมาชิก · ผล KYT) · 06/12 · loop smf01 ══
   · ทีมรายปี ~20-60 ทีม · ผล ≤ ทีม × 12 ⇒ สมาชิก/ผลผ่าน fetchByIds (กันเพดาน 1000 แถว) · เลือกเฉพาะคอลัมน์ที่ใช้ (egress)
   · พลาดชิ้นไหน = err ให้จอเขียนบอก (ห้ามโชว์ "ยังไม่มีทีม" ทั้งที่อ่านไม่ได้) · guard `alive` · deps primitive ล้วน */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchByIds } from '../../utils/fetchByIds';

export const GROUP_COLS = 'id, year, section, department, name, sort_no, status, remark, updated_at, updated_by_name';
export const KYT_COLS = 'id, group_id, year, month, kyt_date, attendees, photo_path, r1_problem, r2_fix, r3_keyword, video_path, video_bytes, remark, created_by, updated_at, updated_by_name';

export default function useKyt(year, tick, active) {
  const key = `${year}|${tick}`;
  const [got, setGot] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const gr = await supabase.from('act04_group').select(GROUP_COLS).eq('year', year)
        .order('section').order('department').order('sort_no').order('name');
      const ids = (gr.data || []).map(g => g.id);
      const [mb, ky] = ids.length ? await Promise.all([
        fetchByIds(ids, (part) => supabase.from('act04_member').select('id, group_id, employee_code, employee_name, role').in('group_id', part)),
        fetchByIds(ids, (part) => supabase.from('act04_kyt').select(KYT_COLS).eq('year', year).in('group_id', part)),
      ]) : [{ rows: [] }, { rows: [] }];
      if (!alive) return;
      const err = gr.error?.message || (mb.error ? String(mb.error) : '') || (ky.error ? String(ky.error) : '')
        || (mb.truncated || ky.truncated ? 'ข้อมูลเยอะเกินเพดาน — โหลดไม่ครบ' : '');
      setGot({ key, err, groups: gr.data || [], members: mb.rows || [], kyts: ky.rows || [] });
    })().catch(e => { if (alive) setGot({ key, err: String(e?.message || e), groups: [], members: [], kyts: [] }); });
    return () => { alive = false; };
  }, [key, year, active]);
  return got.key === key ? got : null;
}

/** signed URL ของไฟล์ใน bucket ส่วนตัว (1 ชม.) — คืน map path → url · ว่าง = ยังโหลด/ไม่มี */
export function useSignedUrls(bucket, paths) {
  const key = [...new Set((paths || []).filter(Boolean))].sort().join('|');
  const [map, setMap] = useState({ key: '', urls: {} });
  useEffect(() => {
    let alive = true;
    if (!key) return undefined;
    supabase.storage.from(bucket).createSignedUrls(key.split('|'), 3600).then(({ data }) => {
      if (alive) setMap({ key, urls: Object.fromEntries((data || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl])) });
    });
    return () => { alive = false; };
  }, [bucket, key]);
  return map.key === key ? map.urls : {};
}
