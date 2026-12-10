/* 📦 ตัวโหลดแท็บเจาะปัญหา 1 กะ (loadDeepDive · 4M) ของหน้า /adoption-outlook (แยกจาก `src/pages/AdoptionOutlook.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-10)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { supabaseDR, supabase } from '../../supabaseClient';
import { getWorkDate, addDaysStr as dayAdd } from '../../utils/workDate';
import { cnt, dtMinOf, inChunks } from './data';

/* ══ 🔬 เจาะปัญหา 1 กะจริง — OEE → 4M → ย้อนกลับหาเอกสารออกแบบ ═══════════════════════════
   ทำไมต้องมี: 3 แท็บแรกตอบ "ภาพรวมมองเห็นอะไรได้" แต่ผู้บริหารมักถามต่อว่า
   "แล้วมันช่วยแก้ของจริงยังไง" → แท็บนี้เดินให้ดูทีละชั้นบน **กะที่แย่ที่สุดที่เกิดขึ้นจริง**

   ชั้น 1 กะนี้เสียหายเท่าไหร่ (A/P/Q)  → ชั้น 2 เสียไปกับ 4M ตัวไหน
   → ชั้น 3 ย้อนกลับไปถามเอกสารออกแบบ (PFC → FMEA → Control Plan) ว่า "เคยคาดไว้มั้ย"
   → ชั้น 4 สรุปว่าต้องไปแก้ที่ไหน

   กฎที่ยึด:
   • **ไม่ hardcode กะตัวอย่าง** — เลือกกะแย่สุดใน 45 วันล่าสุดสดทุกครั้งที่เปิด
     (hardcode ไว้ = พอข้อมูลเดินหน้า ตัวอย่างจะเน่าและกลายเป็นข้อมูลเท็จ)
   • **ชั้น 1-2 = ของจริงล้วน** ป้ายเขียว · ชั้น 3 อ่านจากโมดูล PE Core Tools (`/pe-docs`)
     **เช็คแบบผูกกับพาร์ท/ไลน์ของกะนั้น ห้ามนับรวมทั้งระบบ** — ทั้งระบบมี FMEA แล้วก็จริง
     แต่ถ้าเป็นของคนละพาร์ท การขึ้นว่า "มีข้อมูลแล้ว" คือตอบผิดคำถาม
     (พาร์ทนี้ยังไม่มี → บอกตรงๆ + ชี้ทางไปลง · โหมดสาธิตค่อยเติมตัวอย่างคำตอบ พร้อมป้ายม่วง)
   • **โหลดตอนเปิดแท็บเท่านั้น** (lazy) — ไม่ถ่วงหน้าแรกที่คนส่วนใหญ่เปิดดู
   ═══════════════════════════════════════════════════════════════════════════════════════ */
const DEEP_DAYS = 45;            // หน้าต่างหากะตัวอย่าง — กว้างพอให้เจอกะที่มีทั้ง DT และของเสีย

/* ⚠️ 2 แกนนี้ทำคนละหน้าที่ ห้ามสลับกันใช้ (คำสั่ง user 2026-08-13):
     • **6 Big Losses** = จัดประเภท "เวลาที่หายไป" → ผูกกับ A/P/Q ตรงตัว · มาจาก **master ที่หัวหน้าตั้งเอง**
       (`dr_downtime_types.six_big_loss`) → แม่นกว่า ไม่ต้องเดา · ใช้ `groupLean()` จาก utils/oee.js
     • **4M** = แกน "หาสาเหตุ" ของปัญหา **คุณภาพ** (คน/เครื่อง/วิธี/วัสดุ) + Changing Point ที่เปลี่ยนวันนั้น
   เคยเอา 4M มาจัดประเภทเวลาที่หาย แล้วพลาดจริง: "ระบบ PLC มีปัญหา — HDF **รีเซ็ต**ไม่หาย"
   ถูกจับเป็น Method เพราะคำว่า "เซ็ต" ทั้งที่ master ระบุว่าเป็น breakdown

   ⚠️ ระบบ**ยังไม่มีแกน 4M** ที่ master ของ downtime/defect (มีแต่ six_big_loss / waste_type)
   → ต้องเดาจากข้อความที่พนักงานพิมพ์ · เรียงจากเจาะจงไปกว้าง ตัวแรกที่ match ชนะ
   หน้าจอจึงต้อง (ก) ติดป้ายว่าเป็นการจัดกลุ่มจากข้อความ (ข) โชว์ข้อความจริงใต้ทุกกลุ่มให้คนตรวจได้
   (ค) โชว์รายการที่จัดไม่ได้ ห้ามยัดมั่วเข้ากลุ่มใดกลุ่มหนึ่ง */
const FOUR_M_WORDS = [
  { k: 'man', w: ['ขาดคน', 'คนไม่พอ', 'พนักงานลา', 'รอคน', 'อบรม', 'สกิล', 'พนักงาน'] },
  { k: 'material', w: ['material', 'วัตถุดิบ', 'รอของ', 'ของหมด', 'พาร์ท', 'ชิ้นส่วน', 'เหล็ก', 'คอยล์'] },
  { k: 'method', w: ['qa', 'ตรวจสอบ', 'เปลี่ยนรุ่น', 'setup', 'เซ็ต', 'ปรับตั้ง', 'ประชุม', '5ส', 'นับสต', 'ไม่มีแผน', 'เอกสาร', 'รออนุมัติ'] },
  { k: 'machine', w: ['robot', 'โรบอท', 'plc', 'เครื่อง', 'แม่พิมพ์', 'die', 'jig', 'จิ๊ก', 'ไฟฟ้า', 'ลมรั่ว', 'สายลม', 'ไฮดรอ', 'มอเตอร์', 'เซนเซอร์', 'alarm', 'error', 'สายไฟ', 'กิ๊บ', 'ชำรุด', 'หัก', 'รั่ว'] },
];

/* กลุ่มคำเรียกอุปกรณ์เดียวกันที่คนพิมพ์ต่างกัน (ไทย/อังกฤษ/รหัส) — ใช้จับว่า
   "ของเสีย" กับ "เครื่องที่เสีย" ในกะเดียวกัน พูดถึงอุปกรณ์ตัวเดียวกันหรือเปล่า
   ⚠️ เป็นการจับคู่จาก **ข้อความ** ไม่ใช่ความสัมพันธ์ที่ระบบยืนยัน → จอต้องเขียนกำกับเสมอ */
export const EQUIP_SYN = [
  { name: 'โรบอท', w: ['robot', 'โรบอท', 'หุ่นยนต์', 'rb_', 'rb-'] },
  { name: 'แม่พิมพ์', w: ['แม่พิมพ์', 'die-', 'die '] },
  { name: 'จิ๊ก', w: ['jig', 'จิ๊ก'] },
  { name: 'PLC / ระบบควบคุม', w: ['plc', 'ระบบควบคุม'] },
  { name: 'เซนเซอร์', w: ['sensor', 'เซนเซอร์'] },
  { name: 'มอเตอร์', w: ['motor', 'มอเตอร์'] },
];

/* คืน key ของ 4M · 'quality' = เป็นการสูญเสียฝั่งคุณภาพ (ไปรวมกับของเสีย) · null = จัดไม่ได้ */
export function fourMOf(row) {
  const sbl = row.six_big_loss || null;
  if (sbl === 'defect' || sbl === 'startup') return 'quality';
  const txt = `${row.dt_type || ''} ${row.description || ''}`.toLowerCase();
  for (const g of FOUR_M_WORDS) if (g.w.some(w => txt.includes(w))) return g.k;
  /* master ที่หัวหน้าตั้งไว้เอง เชื่อถือได้กว่าการเดาคำ — ใช้เป็นตาข่ายรับท้าย */
  if (sbl === 'breakdown') return 'machine';
  if (sbl === 'setup') return 'method';
  return null;
}

/* หา "กะที่ควรเอามาเจาะ" = OEE ต่ำสุด แต่ต้องมีเนื้อให้เจาะจริง (มี DT หลายรายการ + มีของเสีย)
   กะที่ OEE 0 เพราะลง DT ก้อนเดียวทั้งกะ ไม่มีอะไรให้เรียนรู้ → ให้คะแนนต่ำกว่า */
function pickDeepSession(cands, dtBy, defBy) {
  return [...cands].map(s => {
    const dt = dtBy[s.id] || [], df = defBy[s.id] || [];
    const kinds = new Set(dt.map(d => fourMOf(d)).filter(Boolean)).size;
    return { s, dt, df, score: (dt.length >= 3 ? 4 : 0) + (df.length > 0 ? 3 : 0) + kinds };
  }).sort((a, b) => b.score - a.score || (+a.s.oee) - (+b.s.oee))[0];
}

export async function loadDeepDive() {
  const today = getWorkDate();
  const from = dayAdd(today, -DEEP_DAYS);

  const { data: cands, error } = await supabaseDR.from('production_sessions')
    .select('id, line_name, work_date, shift, shift_min, oee, oee_a, oee_p, oee_q, actual_qty, target_qty')
    .eq('status', 'closed').not('oee', 'is', null)
    .gte('work_date', from).lte('work_date', today)
    .order('oee', { ascending: true }).limit(25);
  if (error) throw new Error(error.message);
  if (!cands?.length) return { empty: true, from, to: today };

  const ids = cands.map(s => s.id);
  const [dtRaw, defRaw] = await Promise.all([
    inChunks(ids, c => supabaseDR.from('downtime_logs')
      .select('session_id, duration_min, started_at, ended_at, machine_no, description, dt_category, dt_planned_cap_min, dr_downtime_types(name_th, category, planned_cap_min, six_big_loss, waste_type)')
      .in('session_id', c)),
    inChunks(ids, c => supabaseDR.from('defect_logs')
      .select('session_id, qty_ng, qty_suspect, description, dr_defect_types(name_th, six_big_loss)')
      .in('session_id', c)),
  ]);

  /* เก็บ "แถวดิบ" ไว้ด้วย — groupLean() ใน utils/oee.js กินโครงสร้าง nested ตรงๆ
     (ห้ามเขียนตัวจัดกลุ่ม 6 Big Losses เองซ้ำ) */
  const rawDtBy = {}, rawDefBy = {};
  dtRaw.forEach(d => (rawDtBy[d.session_id] ||= []).push(d));
  defRaw.forEach(f => (rawDefBy[f.session_id] ||= []).push(f));

  /* แบนโครงสร้าง nested ให้ fourMOf อ่านง่าย + คิดนาทีด้วยกฎเดียวกับที่อื่น */
  const dtBy = {}, defBy = {};
  dtRaw.forEach(d => {
    const t = d.dr_downtime_types || {};
    (dtBy[d.session_id] ||= []).push({
      min: dtMinOf(d), machine_no: d.machine_no, description: d.description,
      dt_type: t.name_th, category: t.category, six_big_loss: t.six_big_loss, waste_type: t.waste_type,
    });
  });
  defRaw.forEach(f => {
    const t = f.dr_defect_types || {};
    (defBy[f.session_id] ||= []).push({
      qty: (+f.qty_ng || 0) + (+f.qty_suspect || 0), description: f.description,
      def_type: t.name_th, six_big_loss: t.six_big_loss,
    });
  });

  const best = pickDeepSession(cands, dtBy, defBy);
  const S = best.s;

  /* ใบผลิต + CT ของสินค้าที่วิ่งในกะนั้น (ใช้บอกว่า "ควรได้เท่าไหร่")
     dr_products ไม่มี FK กับ prod_orders → ต้องดึงแยกแล้ว map ด้วย mat_no เอง */
  const { data: ords } = await supabaseDR.from('prod_orders')
    .select('prod_no, mat_no, qty, qty_target, qty_ok, qty_actual, status, machine_no')
    .eq('session_id', S.id);
  const mats = [...new Set((ords || []).map(o => o.mat_no).filter(Boolean))];
  const { data: prods } = mats.length
    ? await supabaseDR.from('dr_products').select('mat_no, name, cycle_time_sec, line_name').in('mat_no', mats)
    : { data: [] };
  const pByMat = Object.fromEntries((prods || []).map(p => [p.mat_no, p]));

  /* ── สถานะเอกสารออกแบบของ "พาร์ทที่ผลิตในกะนี้" (โมดูล PE Core Tools · Main) ──
     ⚠️ ต้องเช็คแบบ **ผูกกับพาร์ท/ไลน์ของกะนี้** ห้ามนับรวมทั้งระบบ —
     ทั้งระบบมี FMEA อยู่แล้วก็จริง แต่ถ้าเป็นของคนละพาร์ท การขึ้นว่า "มีข้อมูลแล้ว"
     คือการตอบผิดคำถาม (คำถามคือ "อาการของกะ *นี้* เคยคาดไว้มั้ย")
     จับคู่ด้วย mat_no ก่อน (ตรงตัวที่สุด) แล้วค่อย fallback ไปชื่อไลน์ — pe_doc_sets.mat_no
     ยังว่างได้ในข้อมูลจริง จึงพึ่ง mat_no อย่างเดียวไม่ได้ */
  const { data: allSets } = await supabase.from('pe_doc_sets')
    .select('id, part_no, mat_no, part_name, line_name, status').limit(500);
  const norm = (x) => (x || '').trim().toLowerCase();
  const matSet = new Set(mats.map(norm));
  const mySet = (allSets || []).find(s => s.mat_no && matSet.has(norm(s.mat_no)))
    || (allSets || []).find(s => norm(s.line_name) === norm(S.line_name))
    || null;

  let peScoped = { proc: 0, fmea: 0, cp: 0 };
  if (mySet) {
    const { data: procs } = await supabase.from('pe_processes').select('id').eq('set_id', mySet.id);
    const pids = (procs || []).map(p => p.id);
    const [f, c] = pids.length
      ? await Promise.all([
        cnt(supabase, 'pe_fmea_items', q => q.in('process_id', pids)),
        cnt(supabase, 'pe_cp_items', q => q.in('process_id', pids)),
      ])
      : [0, 0];
    peScoped = { proc: pids.length, fmea: f, cp: c };
  }

  /* 4M ที่ "เปลี่ยนวันนั้น" (Changing Point · ฝั่ง Main) — 4M เป็นแกนหาสาเหตุของคุณภาพ
     ไม่ใช่แกนจัดประเภทเวลาที่หาย (นั่นเป็นงานของ 6 Big Losses) */
  const { data: fourM } = await supabase.from('four_m_logs')
    .select('category, description, status, requires_qa, work_date')
    .eq('work_date', S.work_date).eq('line_name', S.line_name).limit(30);

  return {
    empty: false, from, to: today,
    sess: S, dt: best.dt, def: best.df,
    rawDt: rawDtBy[S.id] || [], rawDef: rawDefBy[S.id] || [],
    fourM: fourM || [],
    orders: (ords || []).map(o => ({ ...o, prod: pByMat[o.mat_no] || null })),
    /* set = ชุดเอกสารของพาร์ทนี้ (null = ยังไม่มี) · totalSets = ทั้งระบบมีกี่พาร์ทแล้ว (ใช้บอกบริบท) */
    pe: { set: mySet, totalSets: (allSets || []).length, ...peScoped },
  };
}
