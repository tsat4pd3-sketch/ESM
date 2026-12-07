/* ══ 💡 Kaizen — ตัวโหลดข้อมูลทั้งปี (ใบ Kaizen + ทะเบียนพนักงานที่ยังทำงาน) · 06/12 · loop smf01 ══
   · ใบ Kaizen ต่อปี ≈ จำนวนพนักงานประจำ (หลักร้อย) ⇒ fetchAllPages (กันเพดาน 1000 แถว) · เลือกเฉพาะคอลัมน์ที่ใช้ (egress)
   · พนักงาน = ฐาน % ร่วมกิจกรรม + หาส่วนงาน/แผนกของผู้เสนอตอนส่ง (PersonSelect ไม่ส่งแผนกมา)
   · พลาดชิ้นไหน = err ให้จอเขียนบอก (ห้ามโชว์ 0% ทั้งที่อ่านไม่ได้) · guard `alive` · deps primitive ล้วน */
import { useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { fetchAllPages } from '../../utils/fetchByIds';

export const KAIZEN_COLS = 'id, year, reg_no, ref_code, status, employee_code, employee_name, phone, section, department, title, kaizen_date, kind, members, '
  + 'before_path, after_path, before_text, after_text, categories, category_other, cost_baht, return_baht, payback_months, non_money_result, '
  + 'eligible, ineligible_reasons, implemented_on, eval_method, hours_saved, baht_saved, scores, score_total, grade, reward_baht, review_note, '
  + 'reviewed_by_name, reviewed_at, check_ok, check_note, checked_by_name, checked_at, created_by, updated_at, updated_by_name';

export default function useKaizen(year, tick, active) {
  const key = `${year}|${tick}`;
  const [got, setGot] = useState({ key: null });
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const [kz, em] = await Promise.all([
        fetchAllPages(() => supabase.from('act05_kaizen').select(KAIZEN_COLS).eq('year', year), { orderBy: 'id' }),
        fetchAllPages(() => supabase.from('employees').select('employee_id_code, name, section, department').eq('is_active', true), { orderBy: 'employee_id_code' }),
      ]);
      if (!alive) return;
      const err = (kz.error ? `${'โหลดใบ Kaizen ไม่สำเร็จ'}: ${kz.error}` : '') || (em.error ? `${'โหลดทะเบียนพนักงานไม่สำเร็จ'}: ${em.error}` : '')
        || (kz.truncated || em.truncated ? 'ข้อมูลเยอะเกินเพดาน — โหลดไม่ครบ' : '');
      setGot({ key, err, kaizens: kz.rows || [], employees: em.rows || [], empErr: !!em.error });
    })().catch(e => { if (alive) setGot({ key, err: String(e?.message || e), kaizens: [], employees: [], empErr: true }); });
    return () => { alive = false; };
  }, [key, year, active]);
  return got.key === key ? got : null;
}
