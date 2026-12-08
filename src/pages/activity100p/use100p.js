/* ══ 💰 100P & CR — ตัวโหลดข้อมูลทั้งปี (โปรเจค · ยอดลดรายเดือน · ยอดขาย/CR PUR · ค่าตั้งต้น) — 06/12 · loop smf01 ══
   · ปีเดียว ~100 โปรเจค × 12 เดือน ⇒ ยอดลดผ่าน fetchByIds (กันเพดาน 1000 แถว / URL ยาว) · เลือกเฉพาะคอลัมน์ที่ใช้ (egress)
   · พลาดชิ้นไหน = err ของชิ้นนั้นให้จอเขียนบอก (ห้ามโชว์ 0 เงียบ) · guard `alive` · deps primitive ล้วน
   · 🔗 08/12 single source (user: "100P มันจะมีอยู่ใน kpi ค่าต้อง single source"): **ยอดขาย = `kpi_base_inputs` sale_product ระดับ ทั้งโรงงาน**
     (บัญชีกรอกที่เดียวที่ KPI ตัวเลขฐาน) — `act01_month.sales` เลิกอ่าน/เขียนแล้ว · CR PUR/หมายเหตุ ยังอยู่ `act01_month` */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchByIds } from '../../utils/fetchByIds';
import { salesByMonth } from './p100.js';

export const PROJECT_COLS = 'id, year, kind, grp_no, grp_name, item_no, name, material, material_name, owner, department, plan_month, detail, ptype, target, progress, registered, remark, sort_no, status, updated_at, updated_by_name';

export default function use100p(year, tick, active) {
  const key = `${year}|${tick}`;
  const [got, setGot] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const [pj, mo, st, kb] = await Promise.all([
        supabase.from('act01_project').select(PROJECT_COLS).eq('year', year).order('kind').order('sort_no').order('id'),
        supabase.from('act01_month').select('year, month, cr_pur, remark, updated_at, updated_by_name').eq('year', year).order('month'),
        supabase.from('act01_setting').select('key, value'),
        supabase.from('kpi_base_inputs').select('month, value').eq('year', year).eq('var_key', 'sale_product').eq('scope_kind', 'plant'),
      ]);
      const ids = (pj.data || []).map(p => p.id);
      const sv = ids.length
        ? await fetchByIds(ids, (part) => supabase.from('act01_saving').select('id, project_id, month, amount').in('project_id', part))
        : { rows: [], error: null };
      if (!alive) return;
      const err = pj.error?.message || mo.error?.message || st.error?.message || (sv.error ? String(sv.error) : '')
        || (kb.error ? `อ่านยอดขายจาก KPI ตัวเลขฐานไม่ได้ (${kb.error.message})` : '')
        || (sv.truncated ? 'ยอดลดรายเดือนเยอะเกินเพดาน — โหลดไม่ครบ' : '');
      setGot({
        key, err, projects: pj.data || [], months: salesByMonth(mo.data || [], kb.error ? null : (kb.data || [])), savings: sv.rows || [],
        settings: Object.fromEntries((st.data || []).map(r => [r.key, r.value])),
      });
    })().catch(e => { if (alive) setGot({ key, err: String(e?.message || e), projects: [], months: [], savings: [], settings: {} }); });
    return () => { alive = false; };
  }, [key, year, active]);
  return got.key === key ? got : null;
}
