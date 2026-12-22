/* ── useOrgRegistry — ทะเบียนบริษัท + โรงงานของกลุ่ม เทียบกับผังองค์กร (2026-12-22) ──
   ให้ทั้ง 4 แท็บของ /org-setup พูดตรงกันว่า "กลุ่มเรามีอะไรบ้าง · ลงผังแล้วหรือยัง" จากแหล่งเดียว
   · บริษัท/SPG = Main `companies` (loadCompanies เดิม) · โรงงาน = `cost_centers.company + plant_code` (ไฟล์บัญชี SAP)
   · กฎเทียบทั้งหมดอยู่ `orgUpper.js` (pure · มีเทส) ไฟล์นี้แค่โหลด
   🔴 อ่านทะเบียนไม่ได้ = `failed` ⇒ จอต้องเขียนบอก ห้ามปล่อยให้ดูเหมือน "ลงผังครบแล้ว" */
import { useMemo } from 'react';
import { supabase } from '../supabaseClient';
import { cachedMaster, mrows } from './masterCache';
import { fetchAllRows } from './fetchAllRows';
import useMasterRows from './useMasterRows.js';
import { useCompaniesState } from './useCompanies';
import { plantsOfCostCenters, registryGaps } from './orgUpper.js';

const KEY = 'cost_centers:group-plants';
/** โรงงานไม่ซ้ำจากทะเบียน Cost Center — อ่าน 3 คอลัมน์ แบ่งหน้าให้ครบ (ทะเบียนใกล้ 1,000 แถว) */
export async function loadGroupPlants() {
  return cachedMaster(KEY, async () => plantsOfCostCenters(mrows(
    await fetchAllRows(supabase, 'cost_centers', 'company, plant_code, note',
      (q) => q.not('plant_code', 'is', null).order('code')))));
}

/** `{ companies, plants, gaps, loading, failed, reload }` — gaps = แถว "ยังไม่ลงผัง" (id `reg:…`) */
export default function useOrgRegistry(nodes) {
  const co = useCompaniesState();
  const pl = useMasterRows(KEY, loadGroupPlants);
  const loading = co.loading || pl.loading;
  const failed = co.failed || pl.failed;
  /* โหลดไม่ครบสองทะเบียน = ไม่คำนวณ (โรงงานหาย ⇒ บริษัทที่มีโรงงานจะโผล่ผิดชั้น) */
  const gaps = useMemo(
    () => (loading || failed ? [] : registryGaps({ nodes, companies: co.rows, plants: pl.rows })),
    [nodes, co.rows, pl.rows, loading, failed]);
  return { companies: co.rows, plants: pl.rows, gaps, loading, failed,
    reload: () => { co.reload(); pl.reload(); } };
}
