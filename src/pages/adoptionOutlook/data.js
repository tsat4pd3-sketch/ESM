/* 📦 ค่าคงที่ + ตัวนับ + ตัวโหลดภาพรวม (loadAll) ของหน้า /adoption-outlook (แยกจาก `src/pages/AdoptionOutlook.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-10)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { supabaseDR, supabase } from '../../supabaseClient';
import { fetchAllPages } from '../../utils/fetchByIds';
import { loadProductionLines } from '../../utils/useProductionLines';
import { dtCategoryOf } from '../../utils/oee';
import { getWorkDate, addDaysStr as dayAdd } from '../../utils/workDate';

export const WINDOW_DAYS = 30;                 // หน้าต่างวัด loss — 1 เดือนเต็ม เทียบกับ "บาท/เดือน" ตรงๆ
export const DEFAULT_RATE = 500;               // บาท/ชม. สมมติฐานตั้งต้นเมื่อยังไม่มี rate จริงในระบบ
export const DEFAULT_CUT_PCT = 20;             // % ที่คาดว่าจะลดได้ — ผู้ใช้ปรับเอง (ไม่ใช่ตัวเลขที่ระบบยืนยัน)
const IN_CHUNK = 120;                   // จำนวน id ต่อ .in() — กัน URL ยาวเกินจนโดน proxy ตัด

export const fmtNum = (n) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'));
export const pct = (a, b) => (b > 0 ? Math.min(100, (a / b) * 100) : null);
/* นาทีของ downtime 1 แถว — รองรับทั้งโหมดกรอกนาที และโหมดมีเวลาเริ่ม-จบ (กฎเดียวกับ DeptDashboard) */
export const dtMinOf = (d) => d.duration_min != null ? (Number(d.duration_min) || 0)
  : (d.started_at && d.ended_at ? Math.max(0, (new Date(d.ended_at) - new Date(d.started_at)) / 60000) : 0);

/* นับแถวแบบไม่ดึงข้อมูล (head:true) — ไม่ติดเพดาน 1000 แถว และถูกกว่า select ทั้งตาราง
   error → คืน null เพื่อให้จอแยก "โหลดไม่ได้" ออกจาก "มี 0 รายการ" ได้ */
export async function cnt(client, table, build) {
  try {
    let q = client.from(table).select('*', { count: 'exact', head: true });
    if (build) q = build(q);
    const { count, error } = await q;
    if (error) { console.warn(`[adoption] count ${table}:`, error.message); return null; }
    return count ?? 0;
  } catch (e) { console.warn(`[adoption] count ${table}:`, e?.message); return null; }
}

/* ยิง .in() เป็นก้อนแล้วรวมผล — id ทั้งเดือนมีหลายร้อยตัว ใส่ทีเดียว URL ยาวเกิน */
export async function inChunks(ids, run) {
  const out = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { data, error } = await run(ids.slice(i, i + IN_CHUNK));
    if (error) { console.warn('[adoption] chunk:', error.message); continue; }
    out.push(...(data || []));
  }
  return out;
}

/* ── โหลดข้อมูลทั้งหมด (นับจริงทุกตัว) ────────────────────────────────────────────────── */
export async function loadAll() {
  const today = getWorkDate();
  const from = dayAdd(today, -(WINDOW_DAYS - 1));

  const [
    sess, sessClosed, ord, ordConfirmed, mo, pmPlans, inspections, spare, improvements,
    shipOrders, shipped, stockAll, stockConsume, machinesProd, dies, jigsReal, prodAll, prodWithCt,
    partsAll, partsWithCost,
    fourM, lpaAudits, qaSheets, qaMeas, qaNcr, qaParts, linesAll, linesWithCc, empActive, checkinLogs,
  ] = await Promise.all([
    cnt(supabaseDR, 'production_sessions'),
    cnt(supabaseDR, 'production_sessions', q => q.eq('status', 'closed')),
    cnt(supabaseDR, 'prod_orders'),
    cnt(supabaseDR, 'prod_orders', q => q.eq('status', 'confirmed')),
    cnt(supabaseDR, 'mtn_orders'),
    cnt(supabaseDR, 'pm_plans'),
    cnt(supabaseDR, 'inspections'),
    cnt(supabaseDR, 'mtn_spare_parts'),
    cnt(supabaseDR, 'improvements'),
    cnt(supabaseDR, 'customer_shipping_orders'),
    cnt(supabaseDR, 'customer_shipping_orders', q => q.eq('status', 'shipped')),
    cnt(supabaseDR, 'line_stock_transactions'),
    cnt(supabaseDR, 'line_stock_transactions', q => q.eq('type', 'consume')),
    cnt(supabaseDR, 'machines', q => q.eq('is_active', true).eq('equipment_kind', 'machine')),
    cnt(supabaseDR, 'machines', q => q.eq('is_active', true).eq('equipment_kind', 'die')),
    cnt(supabaseDR, 'jigs', q => q.is('machine_id', null)),
    cnt(supabaseDR, 'dr_products'),
    cnt(supabaseDR, 'dr_products', q => q.gt('cycle_time_sec', 0)),
    cnt(supabaseDR, 'parts_master'),
    cnt(supabaseDR, 'parts_master', q => q.or('standard_cost.gt.0,material_cost.gt.0')),
    cnt(supabase, 'four_m_logs'),
    cnt(supabase, 'lpa_audits'),
    cnt(supabase, 'qa_inspection_sheets'),
    cnt(supabase, 'qa_measurements'),
    cnt(supabase, 'qa_ncr'),
    cnt(supabase, 'qa_parts'),
    cnt(supabase, 'production_lines'),
    cnt(supabase, 'production_lines', q => q.not('cost_center', 'is', null).neq('cost_center', '')),
    cnt(supabase, 'employees', q => q.eq('is_active', true)),
    cnt(supabase, 'daily_production_logs'),
  ]);
  /* 2 ตัวนี้ใช้เฉพาะแท็บ "มิติที่มองเห็นได้" (สายข้อมูลพยากรณ์/คน) — แยกออกมาให้อ่านง่าย */
  const [forecasts, skills, ojt] = await Promise.all([
    cnt(supabaseDR, 'customer_forecasts'),
    cnt(supabase, 'employee_skills'),
    cnt(supabase, 'ojt_trainings'),
  ]);

  /* ── ชื่อจริงสำหรับ "โหมดสาธิต" ────────────────────────────────────────────────────
     จำลองเฉพาะ *ตัวเลข* แต่ใช้ **ชื่อไลน์/เครื่อง/สินค้า/ลูกค้าของจริง** เพื่อให้ตัวอย่าง
     ที่โชว์หัวหน้าดูเป็นโรงงานเรา ไม่ใช่ demo ลอยๆ ของ vendor
     ⚠️ ล้มเหลวต้องไม่ทำหน้าพัง → .catch คืน [] แล้วตัวจำลองใช้ค่า fallback แทน */
  const arr = (p, f) => p.then(r => (r.data || []).map(f).filter(Boolean)).catch(() => []);
  const [eLines, eMachines, eProducts, eCustomers, eDt, eDef] = await Promise.all([
    loadProductionLines().then(ls => (ls || []).slice(0, 40).map(l => l.name).filter(Boolean)).catch(() => []),
    arr(supabaseDR.from('machines').select('machine_no').eq('is_active', true).eq('equipment_kind', 'machine').limit(60), x => x.machine_no),
    supabaseDR.from('dr_products').select('mat_no, name, line_name').limit(40).then(r => r.data || []).catch(() => []),
    arr(supabaseDR.from('customer_shipping_orders').select('customer').not('customer', 'is', null).limit(300), x => x.customer)
      .then(v => [...new Set(v)]),
    arr(supabaseDR.from('dr_downtime_types').select('name_th').eq('is_active', true).limit(40), x => x.name_th),
    arr(supabaseDR.from('dr_defect_types').select('name_th').eq('is_active', true).limit(40), x => x.name_th),
  ]);
  const ents = { lines: eLines, machines: eMachines, products: eProducts, customers: eCustomers, dtTypes: eDt, defTypes: eDef };

  /* ── loss ที่วัดได้จริงในหน้าต่าง 30 วัน (ใช้คิดเงินในแท็บ ROI) ── */
  /* 🔴 เพดาน 1,000 แถว — ทุกสถานะ ทุกไลน์ 30 วัน วัดจริง 11/11/26 = **989 แถว เหลือที่ 11**
     `ids` ชุดนี้เป็นตัวตั้งของ loss/ROI (บาท/เดือน) ⇒ ชนเมื่อไหร่ตัวเลขเงินต่ำกว่าจริงแบบเงียบ
     (เดิมยัง `const { data } = await …` กลืน error ด้วย — ผิดกฎเขียน DB ข้อ 1) */
  const winPage = await fetchAllPages(
    () => supabaseDR.from('production_sessions').select('id, work_date').gte('work_date', from).lte('work_date', today),
    { orderBy: ['work_date', 'id'] },
  );
  const winSess = winPage.rows;
  const sessLoadErr = winPage.error || (winPage.truncated ? 'กะในหน้าต่าง 30 วันเยอะเกินกว่าจะโหลดครบ' : null);
  const ids = (winSess || []).map(s => s.id);

  const [dts, defs, rates] = await Promise.all([
    ids.length ? inChunks(ids, c => supabaseDR.from('downtime_logs')
      .select('session_id, duration_min, started_at, ended_at, dt_category, dt_planned_cap_min, dr_downtime_types(category, planned_cap_min)').in('session_id', c)) : [],
    ids.length ? inChunks(ids, c => supabaseDR.from('defect_logs')
      .select('session_id, qty_ng, qty_suspect').in('session_id', c)) : [],
    supabase.from('cost_center_rates').select('*')   // ก้อน rate มาจาก RATE_COMPONENTS — เพิ่มก้อนใหม่แล้วไม่ต้องมาแก้ select
      .then(r => r.data || []).catch(() => []),
  ]);

  let unplannedMin = 0, plannedMin = 0;
  dts.forEach(d => {
    const m = dtMinOf(d);
    if (dtCategoryOf(d) === 'planned') plannedMin += m; else unplannedMin += m;
  });
  const ngQty = defs.reduce((a, d) => a + (+d.qty_ng || 0) + (+d.qty_suspect || 0), 0);
  const sessWithNg = new Set(defs.map(d => d.session_id)).size;

  return {
    c: {
      sess, sessClosed, ord, ordConfirmed, mo, pmPlans, inspections, spare, improvements,
      shipOrders, shipped, stockAll, stockConsume, machinesProd, dies, jigsReal, prodAll, prodWithCt,
      partsAll, partsWithCost, fourM, lpaAudits, qaSheets, qaMeas, qaNcr, qaParts,
      linesAll, linesWithCc, empActive, checkinLogs, forecasts, skills, ojt,
      rateRows: rates?.length || 0,   // มี Activity Rate กี่ cost center — สายข้อมูล "คิดเป็นเงิน" ขาดตรงนี้
      /* ตัวหาร/ตัวตั้งที่ต้องนับจากหน้าต่างเดียวกัน (ไม่ใช่ทั้งฐาน) */
      sessWin: ids.length, sessWithNg, dtUnplannedRows: dts.filter(d => dtCategoryOf(d) !== 'planned').length,
    },
    loss: { unplannedMin, plannedMin, ngQty, sessWin: ids.length, from, to: today },
    rates, ents,
  };
}
