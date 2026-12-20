/* ══ lineRefs — "ใครยังอ้างไลน์นี้อยู่" ก่อนลบไลน์ที่ /line-setup (2026-12-20 · smf01) ══════════
   คำสั่ง user 20/12: *"ดำเนินการใน Flow ที่ดี การไหลของข้อมูลให้ต่อเนื่อง"*

   🕳️ ช่องโหว่ที่ปิด: `handleDeleteLine` เดิมเช็คแค่ทะเบียน AM รายวัน (`pm_daily_line_targets`) ตารางเดียว
      แต่ไลน์ถูกอ้าง 2 ทาง และการลบแถว `production_lines` ทำให้ข้อมูลขาดตอนเงียบๆ
      · **FK ฝั่ง Main** — `shift_schedules` / `shift_merge_events` / `line_technicians` / `line_calendar` /
        `line_helpers` = **ON DELETE CASCADE** (ตารางกะ/ช่าง/ปฏิทินหายตามไปเลย) ·
        `profiles.line_id` / `org_nodes.ref_line_id` = **SET NULL** (บัญชี/ผังหลุดจากไลน์ ไม่มีใครเตือน) ·
        `employees` / `four_m_logs` / `employee_home_positions` = ไม่มี action ⇒ ลบล้มด้วย FK error กลางทาง
      · **ชื่อไลน์เป็น text ไม่ผูก FK** — Main ~30 ตาราง + DR ~40 ตาราง ⇒ กำพร้าทั้งหมด
   ⇒ กฎ: **ไลน์ที่มีใครอ้างอยู่ ห้ามลบ ให้ "ปลดระวาง" (`is_active=false`) แทน** — ข้อมูลเก่ายังอ่านชื่อได้ครบ
      "ลบ" เหลือไว้สำหรับไลน์ที่สร้างผิดแล้วยังไม่มีข้อมูลเท่านั้น

   🔴 **ลิสต์ปลายทางวัดจากฐานจริง ห้ามเขียนจากความจำ** (กฎเดียวกับ `orgNodeRefs.js` / `masterRefs.js`)
      วิธีวัด 20/12: (Main) `information_schema.columns` คอลัมน์ `line_name`/`line_id` + FK ที่ชี้ `production_lines`
      · (DR) สแกน **ทุกคอลัมน์ text** หาค่าที่เท่ากับชื่อไลน์ active แล้ว**คัดตัวที่คนละความหมายออกเอง**:
        `mtn_orders.work_area` · `scrap_reports.dept` · `mtn_orders.cost_owner_dept` (หน่วยงาน ไม่ใช่ไลน์) ·
        `dr_products.code/process_type` · `part_routings.step_name` · `jig_checkpoints.category` ·
        `pm_checkpoint_categories.code` · `process_types.label` · `downtime_logs.description` (ข้อความอิสระ) ·
        `die_press_lines.code/name` (ทะเบียนกลุ่มเครื่องปั๊ม ชื่อชนกับไลน์ · นับแค่ `ref_production_line`) ·
        `mtn_teams.*` · `transport_nodes.name` · `energy_*.scope_name` นอกจาก `energy_points` (ข้อมูลรายวัน/รายเดือนของจุดวัด)
   ⚠️ ตารางที่ "ลบตามไลน์" อยู่แล้วใน `handleDeleteLine` (ผัง/จุดงาน/จุดเครื่อง/ลิงก์/จุด WIP) **ไม่นับ** — เป็นของไลน์เอง
   ⚠️ `audit_log` = ประวัติ ไม่นับ · ไลน์ลูก (`parent_line_name`) จอจัดการเองอยู่แล้ว (ปลดเป็น standalone)

   🔴 **นับไม่ได้ = `partial: true` ห้ามตอบ 0** — การลบย้อนไม่ได้ ⇒ จอต้องไม่ลบไว้ก่อน (fail-closed)
      (`42P01` ตารางไม่มี / `42703` คอลัมน์ไม่มี = ปลายทางนั้นยังไม่ลงฐาน ⇒ ถือ 0 ได้ · error อื่น = ไม่รู้)
   ══════════════════════════════════════════════════════════════════════════════════════════ */

const SCHEMA_GAP = ['42P01', '42703'];

/** [ตาราง, คอลัมน์, ป้าย, 'id' | 'name'] — 'id' จับคู่ production_lines.id · 'name' จับคู่ชื่อไลน์ */
export const LINE_REF_TARGETS = {
  main: [
    // ── FK (id) ──
    ['employees', 'line_id', 'พนักงาน', 'id'],
    ['profiles', 'line_id', 'บัญชีผู้ใช้', 'id'],
    ['org_nodes', 'ref_line_id', 'ผังองค์กร', 'id'],
    ['shift_schedules', 'line_id', 'ตารางกะ', 'id'],
    ['shift_merge_events', 'line_id', 'ประวัติรวมกะ', 'id'],
    ['line_technicians', 'line_id', 'ช่างประจำไลน์', 'id'],
    ['line_calendar', 'line_id', 'ปฏิทินไลน์', 'id'],
    ['line_helpers', 'to_line_id', 'คนยืมข้ามไลน์', 'id'],
    ['four_m_logs', 'line_id', 'ใบ 4M', 'id'],
    ['employee_home_positions', 'line_id', 'ตำแหน่งประจำ', 'id'],
    ['daily_production_logs', 'emp_line_id', 'ประวัติเช็คชื่อ', 'id'],
    // ── ชื่อไลน์ (text) ──
    ['four_m_logs', 'line_name', 'ใบ 4M', 'name'],
    ['cqi15_event_logs', 'line_name', 'CQI-15', 'name'],
    ['act03_site', 'line_name', 'กิจกรรมหน้างาน', 'name'],
    ['am_monthly_signoffs', 'line_name', 'AM รายเดือน', 'name'],
    ['bbs_sheets', 'line_name', 'BBS', 'name'],
    ['factory_line_regions', 'line_name', 'ผังโรงงาน', 'name'],
    ['lean_studies', 'line_name', 'Lean', 'name'],
    ['line_replenish_scan_blocks', 'line_name', 'สแกนเติมของ', 'name'],
    ['lpa_audits', 'line_name', 'LPA', 'name'],
    ['lpa_plans', 'line_name', 'แผน LPA', 'name'],
    ['lpa_questions', 'line_name', 'คำถาม LPA', 'name'],
    ['meeting_action_items', 'line_name', 'งานจากประชุม', 'name'],
    ['npi_parts', 'line_name', 'NPI', 'name'],
    ['pe_doc_sets', 'line_name', 'เอกสาร PE', 'name'],
    ['pe_processes', 'line_name', 'กระบวนการ PE', 'name'],
    ['pokayoke_devices', 'line_name', 'Poka-yoke', 'name'],
    ['qa_capa', 'line_name', 'CAPA', 'name'],
    ['qa_characteristics', 'line_name', 'คุณลักษณะ QA', 'name'],
    ['qa_customer_claims', 'line_name', 'เคลมลูกค้า', 'name'],
    ['qa_fme_obligations', 'line_name', 'FME', 'name'],
    ['qa_inspection_sheets', 'line_name', 'ใบตรวจ QA', 'name'],
    ['qa_instruments', 'line_name', 'เครื่องมือวัด', 'name'],
    ['qa_ncr', 'line_name', 'NCR', 'name'],
    ['qa_parts', 'line_name', 'พาร์ท QA', 'name'],
    ['safety_events', 'line_name', 'เหตุการณ์ความปลอดภัย', 'name'],
    ['station_assignment_logs', 'line_name', 'ประวัติจัดคนลงจุดงาน', 'name'],
    ['station_output_rollup', 'line_name', 'ยอดรายจุดงาน', 'name'],
    ['wf_grid_sheets', 'line_name', 'e-Workflow', 'name'],
    ['wf_instances', 'line_name', 'e-Workflow', 'name'],
    ['wip_replenish_requests', 'line_name', 'ขอเติม WIP', 'name'],
  ],
  dr: [
    ['production_sessions', 'line_name', 'กะผลิต', 'name'],
    ['production_shots', 'line_name', 'ยอดช็อต', 'name'],
    ['production_plan_lots', 'line_name', 'แผนล็อต', 'name'],
    ['prod_orders', 'closed_from_line', 'ใบผลิต', 'name'],
    ['machines', 'line_name', 'เครื่องจักร/จิ๊ก/แม่พิมพ์', 'name'],
    ['jigs', 'line_name', 'จิ๊ก', 'name'],
    ['die_sets', 'line_name', 'ชุดแม่พิมพ์', 'name'],
    ['die_press_lines', 'ref_production_line', 'กลุ่มเครื่องปั๊ม', 'name'],
    ['dr_products', 'line_name', 'สินค้า', 'name'],
    ['part_routings', 'line_name', 'เส้นทางผลิต', 'name'],
    ['am_stations', 'line_name', 'จุด AM', 'name'],
    ['tpm_am_steps', 'line_name', 'ขั้น AM', 'name'],
    ['tpm_ftags', 'line_name', 'F-tag', 'name'],
    ['pm_daily_line_targets', 'line_name', 'AM รายวัน', 'name'],
    ['pm_daily_alerts', 'line_name', 'แจ้งเตือน PM', 'name'],
    ['pm_coordination_plans', 'line_name', 'แผน PM', 'name'],
    ['pm_org_nodes', 'line_name', 'ผัง PM', 'name'],
    ['break_line_rules', 'line_name', 'เวลาพักรายไลน์', 'name'],
    ['ct_proposals', 'line_name', 'เสนอ CT', 'name'],
    ['mtn_orders', 'line_name', 'ใบแจ้งซ่อม', 'name'],
    ['improvements', 'line_name', 'Kaizen', 'name'],
    ['quality_bin_records', 'line_name', 'ถังเหลือง/แดง', 'name'],
    ['prod_problem_reports', 'line_name', 'ใบปัญหาการผลิต', 'name'],
    ['scrap_reports', 'line_name', 'ใบของเสีย', 'name'],
    ['line_part_levels', 'line_name', 'สต็อกหน้าไลน์', 'name'],
    ['line_stock_transactions', 'line_name', 'ความเคลื่อนไหวสต็อก', 'name'],
    ['stock_discrepancies', 'line_name', 'ผลต่างสต็อก', 'name'],
    ['stock_receipts', 'source_line', 'รับเข้าคลัง', 'name'],
    ['child_lot_requests', 'source_line', 'ขอล็อตลูก', 'name'],
    ['purchase_requests', 'dest_line', 'ใบขอซื้อ', 'name'],
    ['material_requests', 'line_name', 'ใบเบิก', 'name'],
    ['material_request_templates', 'line_name', 'แบบใบเบิก', 'name'],
    ['rack_requests', 'line_name', 'ขอแร็ค', 'name'],
    ['kanban_calc_params', 'line_name', 'พารามิเตอร์คัมบัง', 'name'],
    ['kanban_cards', 'line_name', 'บัตรคัมบัง', 'name'],
    ['kanban_deliveries', 'line_name', 'ส่งคัมบัง', 'name'],
    ['kanban_delivery_rounds', 'line_name', 'รอบส่งคัมบัง', 'name'],
    ['monitor_boards', 'line_name', 'บอร์ด Monitoring', 'name'],
    ['line_flow_links', 'from_line', 'ลิงก์การไหล', 'name'],
    ['line_flow_links', 'to_line', 'ลิงก์การไหล', 'name'],
    ['facility_supply_links', 'line_name', 'สาธารณูปโภค', 'name'],
    ['energy_points', 'scope_name', 'จุดวัดพลังงาน', 'name'],
    ['transport_nodes', 'line_name', 'จุดขนส่ง', 'name'],
  ],
};

/** รวมผลนับ — แยกเป็นฟังก์ชันล้วนให้เทสได้โดยไม่ต้องมีฐาน
 *  @param results [{ label, res: { count, error } }] */
export function summarizeLineRefs(results) {
  let partial = false;
  const byLabel = new Map();
  for (const { label, res } of results || []) {
    if (!res || res.error) {
      if (!res || !SCHEMA_GAP.includes(res.error?.code)) partial = true;
      continue;
    }
    if (res.count == null) { partial = true; continue; }   // ไม่มีตัวเลข = ไม่รู้ ห้ามถือ 0
    if (res.count > 0) byLabel.set(label, (byLabel.get(label) || 0) + res.count);
  }
  const rows = [...byLabel].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
  return { rows, total: rows.reduce((s, r) => s + r.n, 0), partial };
}

/** นับทุกที่ที่อ้างไลน์นี้ใน 2 ฐาน · `line` = { id, name } */
export async function countLineRefs({ main, dr }, line) {
  if (!line || line.id == null || !line.name) return { rows: [], total: 0, partial: true };
  const job = (client, [table, col, label, by]) => {
    if (!client) return Promise.resolve({ label, res: null });
    const val = by === 'id' ? line.id : line.name;
    return Promise.resolve(client.from(table).select('*', { count: 'exact', head: true }).eq(col, val))
      .then(res => ({ label, res }), () => ({ label, res: null }));
  };
  const results = await Promise.all([
    ...LINE_REF_TARGETS.main.map(t => job(main, t)),
    ...LINE_REF_TARGETS.dr.map(t => job(dr, t)),
  ]);
  return summarizeLineRefs(results);
}

/** ข้อความบอกเหตุที่ลบไม่ได้ — คืน null = ลบได้ */
export function lineDeleteBlockText(sum, lineName) {
  if (!sum) return `ตรวจข้อมูลที่อ้างไลน์ ${lineName} ไม่สำเร็จ — ยังลบไม่ได้`;
  if (sum.partial) return `ตรวจข้อมูลที่อ้างไลน์ ${lineName} ได้ไม่ครบ — ยังลบไม่ได้ (กันข้อมูลกำพร้า) · ลองใหม่อีกครั้ง หรือใช้ปุ่มปลดระวาง`;
  if (sum.total > 0) {
    const top = sum.rows.slice(0, 5).map(r => `${r.label} ${r.n.toLocaleString()}`).join(' · ');
    const more = sum.rows.length > 5 ? ` · อีก ${sum.rows.length - 5} รายการ` : '';
    return `ไลน์ ${lineName} มีข้อมูลอ้างอยู่ ${sum.total.toLocaleString()} แถว (${top}${more}) — ลบไม่ได้ ใช้ปุ่ม "ปลดระวาง" แทน ข้อมูลเก่ายังอ่านได้ครบ`;
  }
  return null;
}
