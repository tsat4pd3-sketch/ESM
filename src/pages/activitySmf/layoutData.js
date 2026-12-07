/* ══ 🏭 Smart Factory Layout — ตัวโหลดข้อมูล (05/12 · loop smf01) ══
   · useFactoryMapImage = รูปผังรวมโรงงาน + กรอบไลน์ (ของ /factory-map · อ่านอย่างเดียว)
   · useLayoutData      = จุดโปรเจค (act03_site) + Action + KPI รายเดือน ของปีนั้น · ตารางที่โตได้ดึงผ่าน fetchAllPages (เพดาน 1000 แถว)
   · ทุก effect มี guard `alive` (กฎ DB ข้อ 4) · อ่านไม่ได้ = err (จอต้องเขียนบอก ห้ามโชว์ "ไม่มีข้อมูล") */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchAllPages } from '../../utils/fetchByIds';

export function useFactoryMapImage() {
  const [got, setGot] = useState({ loading: true, url: null, regions: [], err: '' });
  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from('factory_map').select('image_url').order('updated_at', { ascending: false }).limit(1).maybeSingle(),
      supabase.from('factory_line_regions').select('line_name, points'),
    ]).then(([m, r]) => {
      if (!alive) return;
      setGot({ loading: false, url: m.data?.image_url || null, regions: r.data || [], err: m.error?.message || r.error?.message || '' });
    });
    return () => { alive = false; };
  }, []);
  return got;
}

export function useLayoutData(year, tick) {
  const [got, setGot] = useState({ key: null });
  const key = `${year}|${tick}`;
  useEffect(() => {
    let alive = true;
    (async () => {
      const [sites, actions, kpis] = await Promise.all([
        supabase.from('act03_site').select('*').eq('year', year).order('sort_no').order('name'),
        fetchAllPages(() => supabase.from('act03_action')
          .select('act_action, act_site, title, detail, owner_code, owner_name, due_date, status, done_on, result, updated_at, updated_by_name, act03_site!inner(year)')
          .eq('act03_site.year', year), { orderBy: 'act_action' }),
        fetchAllPages(() => supabase.from('act03_site_kpi')
          .select('act_site, month, value, note, updated_at, updated_by_name, act03_site!inner(year)')
          .eq('act03_site.year', year), { orderBy: ['act_site', 'month'] }),
      ]);
      if (!alive) return;
      setGot({
        key, sites: sites.data || [], actions: actions.rows, kpis: kpis.rows,
        err: sites.error?.message || actions.error || kpis.error || '',
      });
    })();
    return () => { alive = false; };
  }, [year, key]);
  return got.key === key ? got : null;
}
