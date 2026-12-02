/* ═══════════════════════════════════════════════════════════════════════════════
   🧩 ตารางตรวจ (คน × วัน) — ของกลางของ "ใบตรวจแบบตาราง" ที่ออกแบบในหน้าออกแบบใบงาน (2026-11-26)
   คำสั่ง user: "สร้างใบตรวจแบบตารางได้ทุกแบบ · อนาคตไม่อยากให้มีฟอร์มที่เขียนด้วยโค้ดสด"

   · นิยามอยู่ในช่องชนิด `checkgrid` ของฟอร์มใบงาน (`wf_versions.form_schema.fields[]`) — แช่แข็งตอนเผยแพร่
     { key, type:'checkgrid', label, rows, recordPerm, docKey, marks[], items[], itemsTitle, autofill, alertEvent, rowNote }
   · ข้อมูลอยู่ `wf_grid_sheets` / `wf_grid_cells` / `wf_grid_row_notes` (Main · migration 20261126)
   · จอ = `src/components/WfGridSheet.jsx` · ใบพิมพ์ = `src/lib/gridPrint.js` · สายเซ็น = ขั้นของใบงานเดียวกัน
   🔴 "แหล่งแถว" กับ "ตัวเติมอัตโนมัติ" = โปรแกรมเมอร์ลงทะเบียนที่นี่ (เลือกในหน้าออกแบบ) — ห้ามให้ user เขียนสูตร
   🔴 ไม่มีข้อมูล = ไม่เติม ("ไม่รู้" ≠ "ไม่ได้ตรวจ" ≠ "ผ่าน") · ห้ามทับช่องที่คนกรอกเอง
   Pure — ไม่แตะ supabase
   ═══════════════════════════════════════════════════════════════════════════════ */

/** BBS ใช้ตารางกลาง (ใบงาน `bbs_grid`) **ทุกเดือน** — 02/12 user "ย้ายข้อมูลเก่าเข้าจอใหม่ในรอบนี้"
 *  ข้อมูล ส.ค.–พ.ย. 2569 ถูกคัดลอกจาก bbs_* เข้า wf_grid_* แล้ว (migration 20261202b · id ใน archive.bbs_grid_migrated_20261202)
 *  · `BBS_GRID_FROM` = เดือนแรกที่มีข้อมูล BBS (เดิม '2026-12' = เดือนที่เริ่มใช้ตารางกลาง) */
export const BBS_GRID_KEY = 'bbs_grid';
export const BBS_GRID_FROM = '2026-08';
export const isBbsGridMonth = (monthKey) => /^\d{4}-\d{2}$/.test(String(monthKey || ''));

/** 🕗 BBS "ช่องนี้เขียนได้ไหม" (02/12 · Daily Checker มาตรฐาน รอบ 3 · user เคาะ)
 *  · ติ๊กมือ (`source:'manual'`) / ล้างช่อง = **วันนี้เท่านั้น**
 *  · ตัวเติม PPE (source อื่น) = เดือนเดียวกับวันนี้ และไม่เกินวันนี้
 *  🔴 ตรรกะต้องตรงกับ trigger `trg_wf_grid_cells_bbs_today` (migration 20261202b) · `today` = getWorkDate() ของจอ
 *  @returns {{ ok:boolean, code:'ok'|'past'|'future'|'other_month'|'bad_input', text:string }} */
export function bbsCellGate({ month, day, source = 'manual', today }) {
  const d = Number(day);
  if (!/^\d{4}-\d{2}$/.test(String(month || '')) || !(d >= 1 && d <= 31) || !/^\d{4}-\d{2}-\d{2}$/.test(String(today || ''))) {
    return { ok: false, code: 'bad_input', text: 'ระบุวันของช่องไม่ได้' };
  }
  const ds = `${month}-${String(d).padStart(2, '0')}`;
  if (ds > today) return { ok: false, code: 'future', text: `ห้ามลงล่วงหน้า — วันนี้คือ ${today}` };
  if (source === 'manual') {
    if (ds === today) return { ok: true, code: 'ok', text: '' };
    return { ok: false, code: 'past', text: `ติ๊ก BBS ได้เฉพาะวันนี้ (${today}) — วันที่ ${ds} ปิดรับแล้ว` };
  }
  if (month !== today.slice(0, 7)) return { ok: false, code: 'other_month', text: `เติมอัตโนมัติได้เฉพาะเดือนนี้ (${today.slice(0, 7)})` };
  return { ok: true, code: 'ok', text: '' };
}

/** สีของสัญลักษณ์ — ชื่อ token เท่านั้น (ห้ามสีดิบ) · `print` = สีบนกระดาษ (ใบพิมพ์ไม่มี CSS variable) */
export const GRID_COLORS = Object.freeze({
  green: { css: 'var(--green)', dim: 'var(--green-dim)', print: '#15803d', label: 'เขียว' },
  red:   { css: 'var(--red)',   dim: 'var(--red-dim)',   print: '#b91c1c', label: 'แดง' },
  blue:  { css: 'var(--blue)',  dim: 'var(--blue-dim)',  print: '#1d4ed8', label: 'น้ำเงิน' },
  amber: { css: 'var(--amber)', dim: 'var(--amber-dim)', print: '#b45309', label: 'เหลือง' },
  muted: { css: 'var(--muted)', dim: 'var(--bg3)',       print: '#6b7280', label: 'เทา' },
});
export const colorOf = (c) => GRID_COLORS[c] || GRID_COLORS.muted;

/** แหล่งแถว (ใครอยู่ในตาราง) */
export const GRID_ROW_SOURCES = Object.freeze([
  { key: 'line_employees', label: 'พนักงานในไลน์ (รวมไลน์ลูก)' },
  /* 📋 01/12 (user: ใบ "หน้าที่หัวหน้างานประจำวัน") — แถว = หัวข้อหน้าที่ที่พิมพ์เอง แบ่งกลุ่มตามระดับ (`cfg.groups`)
     · คนติ๊กได้ = กลุ่มของตัวเอง + กลุ่มระดับต่ำกว่า (ทดแทนวันที่คนระดับต่ำกว่าไม่มา) · ตัดสินที่ `canWriteGroup()` ↔ DB `wf_grid_can_write_row()` */
  { key: 'items', label: 'หัวข้อหน้าที่ (พิมพ์เอง · แบ่งกลุ่มตามระดับ)' },
]);

/* ══ 📋 แถว = หัวข้อหน้าที่ (rows: 'items') ═══════════════════════════════════════════
   cfg.groups = [{ key, title, tier, positions: [positions.key], note: bool, rows: [{ key, text }] }]
   · `tier` = ระดับ (ตัวเลขมาก = สูง) · ไม่ใช่ลำดับบนใบ (บนใบ หัวหน้าส่วนอยู่ล่างสุดแต่ระดับสูงสุด)
   · row_key ในฐาน = `<กลุ่ม>.<แถว>` · หมายเหตุของกลุ่ม = row_key `note:<กลุ่ม>` (ตาราง wf_grid_row_notes)
   🔴 ตรรกะ "ใครติ๊กกลุ่มไหนได้" ต้องตรงกับ `wf_grid_can_write_row()` ฝั่ง DB (migration 20261201) — เทสคู่ใน checkGrid.test.mjs */
export const isItemGrid = (cfg) => cfg?.rows === 'items';
export const itemRowKey = (g, r) => `${g.key}.${r.key}`;
export const groupNoteKey = (g) => `note:${g.key}`;
export const groupOfRowKey = (cfg, rowKey) => {
  const k = String(rowKey || '');
  const gk = k.startsWith('note:') ? k.slice(5) : k.split('.')[0];
  return (cfg?.groups || []).find(g => g.key === gk) || null;
};
/** แถวทั้งใบเรียงตามกลุ่ม — รูปเดียวกับแถวพนักงาน ({ id, name, employee_id_code }) ให้จอ/ใบพิมพ์/มือถือใช้ตัวเดิม */
export function itemRows(cfg) {
  if (!isItemGrid(cfg)) return [];
  const out = [];
  (cfg.groups || []).forEach(g => (g.rows || []).forEach((r, i) => out.push({ id: itemRowKey(g, r), name: r.text, employee_id_code: `${g.title} · ${i + 1}`, group: g })));
  return out;
}
/** 🤖 ตัวเติมรายหัวข้อ (01/12 · user "ทำเติมอัตโนมัติ 4 ข้อ") — หัวข้อที่ตั้ง `row.auto` = คีย์ในชุดนี้
 *  หลักฐาน = "ระบบมีบันทึกของงานนั้นในวันนั้น" ของ **ทั้งครอบครัวไลน์** (แม่ + ลูก) · จอเป็นคนอ่านฐาน (`WfGridSheet`)
 *  🔴 มีหลักฐาน = เติมสัญลักษณ์ "ทำแล้ว" เท่านั้น · ไม่มีหลักฐาน = เว้นว่างให้คนติ๊ก **ห้ามเติม × (ไม่มีข้อมูล ≠ ไม่ได้ทำ)**
 *  🔴 ไม่ทับช่องที่คนกรอกเอง · ไม่เติมวันอนาคต */
export const GRID_ITEM_AUTO = Object.freeze([
  { key: 'session_close', label: 'หัวหน้าอนุมัติปิดกะของไลน์ (รายงานการผลิตประจำวัน)' },
  { key: 'four_m',        label: 'มีใบ 4M ของไลน์บันทึกในวันนั้น' },   // 01/12 user เปลี่ยนจาก "มีการอนุมัติ/ตีกลับ" (ได้แค่ 3 วัน/เดือน)
  { key: 'pokayoke',      label: 'บันทึกผลตรวจ Poka-Yoke ของไลน์' },
  { key: 'ppe',           label: 'เช็คชื่อ + ตรวจ PPE พนักงานของไลน์' },
  /* 01/12 user: "ถ้ามีข้อมูล QA ก็แปลว่าตรวจแล้ว" · "หลายข้อใช้หลักการนี้ได้ ถ้ามีข้อมูลก็ถือว่าทำแล้ว" */
  { key: 'qa_sheet',      label: 'มีใบตรวจ QA ของไลน์ (ทุกขั้น รวมชิ้นแรก)' },
  { key: 'session_open',  label: 'เปิดกะผลิตของไลน์ (รายงานการผลิตประจำวัน)' },
  { key: 'quality_problem', label: 'มีรายงานปัญหาการผลิต หรือของเข้าถังเหลือง/แดง ของไลน์' },
  { key: 'am',            label: 'บันทึกผลตรวจ AM ของเครื่อง/JIG ในไลน์' },
]);
export const itemAutoOf = (k) => GRID_ITEM_AUTO.find(a => a.key === k) || null;
/** สัญลักษณ์ "ทำแล้ว" ที่ตัวเติมใช้ — `cfg.autofillMap.pass` ก่อน · ไม่ตั้ง = `ok` ถ้ามีในฟอร์ม · ไม่มีเลย = null (ไม่เติม) */
export function itemPassMark(cfg) {
  const k = cfg?.autofillMap?.pass || 'ok';
  return markOf(cfg, k) ? k : null;
}
/** หลักฐานรายวัน → แถวที่จะ upsert (pure) · `evidence = { <auto key>: Set<วันที่ 1..31> }` (ไม่มีคีย์ = อ่านไม่ได้/ไม่ได้อ่าน → ข้าม)
 *  คืน { rows, skipManual } */
export function itemAutoCells(cfg, evidence, cells, { sheetId, maxDay = 31, by = null } = {}) {
  const pass = itemPassMark(cfg);
  const out = []; let skipManual = 0;
  if (!pass || !isItemGrid(cfg)) return { rows: out, skipManual };
  (cfg.groups || []).forEach(g => (g.rows || []).forEach(r => {
    const days = r.auto ? evidence?.[r.auto] : null;
    if (!days) return;
    const rk = itemRowKey(g, r);
    days.forEach(d => {
      if (!(d >= 1 && d <= maxDay)) return;
      const cur = cells?.[`${rk}|${d}`];
      if (cur && cur.source === 'manual') { skipManual += 1; return; }
      if (cur && cur.mark === pass && cur.source === r.auto) return;
      out.push({ sheet_id: sheetId, row_key: rk, col: d, mark: pass, item_seq: null, note: null, source: r.auto, updated_by_name: by });
    });
  }));
  return { rows: out, skipManual };
}
/** หัวข้อที่ระบบเติมได้ (ใช้บอกบนจอ/ใบพิมพ์ว่าเติมได้กี่ข้อจากทั้งหมด) */
export const itemAutoRows = (cfg) => itemRows(cfg).filter(r => {
  const g = r.group; const row = (g.rows || []).find(x => itemRowKey(g, x) === r.id);
  return !!itemAutoOf(row?.auto);
});

/** ระดับของฉัน = ระดับสูงสุดของกลุ่มที่ตำแหน่งฉันอยู่ · ไม่อยู่กลุ่มไหน = null */
export function myGridTier(cfg, positionKey) {
  const tiers = (cfg?.groups || []).filter(g => (g.positions || []).includes(positionKey)).map(g => Number(g.tier) || 0);
  return tiers.length ? Math.max(...tiers) : null;
}
/** ติ๊กกลุ่มนี้ได้ไหม (ชั้นตำแหน่ง · สิทธิ์บันทึก/ขอบเขตไลน์/ล็อกตรวจแยก) — ใบแถวพนักงาน = ได้เสมอ (พฤติกรรมเดิม)
 *  คืน { ok, why } · ไม่มี role ไหนข้าม (แม้ admin — ตรงกับ DB) · ไม่รู้ตำแหน่ง/ตำแหน่งไม่อยู่กลุ่มไหน = ไม่ได้ (บอกเหตุผล) */
export function canWriteGroup(cfg, group, { position = null } = {}) {
  if (!isItemGrid(cfg)) return { ok: true };
  if (!group) return { ok: false, why: 'ไม่รู้ว่าแถวนี้อยู่กลุ่มไหน' };
  const mine = myGridTier(cfg, position);
  if (mine == null) return { ok: false, why: position ? 'ตำแหน่งของคุณไม่ได้อยู่ในกลุ่มไหนของใบนี้' : 'บัญชีของคุณยังไม่ได้ตั้งตำแหน่ง (ตั้งที่ /add-user)' };
  if ((Number(group.tier) || 0) > mine) return { ok: false, why: `กลุ่ม "${group.title}" เป็นระดับสูงกว่าคุณ` };
  return { ok: true };
}

/** ตัวเติมอัตโนมัติ — หัวข้อที่ตั้ง `auto` = คีย์ในชุดนี้จะถูกเติมให้ */
export const GRID_AUTOFILL = Object.freeze([
  { key: 'ppe_daily', label: 'ผลตรวจ PPE รายวัน (เช็คชื่อ)', source: 'ppe',
    autoKeys: [{ key: 'helmet', label: 'หมวกนิรภัย' }, { key: 'boots', label: 'รองเท้านิรภัย' }, { key: 'gloves', label: 'ถุงมือ' }] },
]);
export const autofillOf = (k) => GRID_AUTOFILL.find(a => a.key === k) || null;

/** ช่อง checkgrid ของฟอร์ม (ใบละ 1 ช่อง) */
export function gridOf(form) {
  return (form?.fields || []).find(f => f?.type === 'checkgrid') || null;
}
export const markOf = (cfg, key) => (cfg?.marks || []).find(m => m.key === key) || null;

/** ตัวอักษรในช่อง — สัญลักษณ์ที่ต้องระบุข้อ แสดง "เลขข้อ" (ตามใบกระดาษ BBS) */
export function cellGlyph(cfg, cell) {
  if (!cell?.mark) return '';
  const m = markOf(cfg, cell.mark);
  if (!m) return '?';
  if (m.needsItem) return cell.item_seq != null ? String(cell.item_seq) : '!';
  return m.glyph || '';
}

/** วันในรอบรายเดือน (คอลัมน์) */
export function daysOfMonth(monthKey) {
  const [y, m] = String(monthKey || '').split('-').map(Number);
  if (!y || !m) return 0;
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * ตัวเติม "ผลตรวจ PPE รายวัน" → ช่อง (กติกาเดียวกับ `ppeToMark` ของ BBS เดิม)
 *   ไม่มีแถว = null · ไม่มาทำงาน = สัญลักษณ์ "ไม่ได้ตรวจ" · ขาดชิ้นไหน = สัญลักษณ์ที่ต้องระบุข้อ + เลขข้อแรก · ครบ = "เหมาะสม"
 * สัญลักษณ์ที่ใช้: `cfg.autofillMap = { pass, missing, absent }` · ไม่ตั้ง = เดา ok/ng/na **เฉพาะถ้ามีคีย์นั้นในฟอร์ม**
 */
export function ppeToGridCell(log, cfg) {
  if (!log) return null;
  const has = (k) => (markOf(cfg, k) ? k : null);
  const map = { pass: has('ok'), missing: has('ng'), absent: has('na'), ...(cfg?.autofillMap || {}) };
  const bySrc = {};
  (cfg?.items || []).forEach(it => { if (it.auto && bySrc[it.auto] == null) bySrc[it.auto] = it.seq; });
  if (log.is_present === false) return map.absent ? { mark: map.absent, source: 'ppe', item_seq: null, note: null } : null;
  const miss = [];
  const names = { helmet: 'หมวก', boots: 'รองเท้า', gloves: 'ถุงมือ' };
  ['helmet', 'boots', 'gloves'].forEach(k => {
    if (bySrc[k] != null && log[`has_${k}`] === false) miss.push({ seq: bySrc[k], name: names[k] });
  });
  if (miss.length) {
    if (!map.missing) return null;
    return { mark: map.missing, item_seq: miss[0].seq, source: 'ppe',
      note: miss.length > 1 ? `ขาด ${miss.map(m => m.name).join(' + ')} (ข้อ ${miss.map(m => m.seq).join(',')})` : null };
  }
  return map.pass ? { mark: map.pass, source: 'ppe', item_seq: null, note: null } : null;
}

/** ตรวจนิยามช่อง checkgrid ในหน้าออกแบบ — คืน [ข้อความ] (ว่าง = ผ่าน) · ตรงกับด่านใน `wf_request_publish` */
export function validateGrid(cfg) {
  const errs = [];
  if (!cfg) return errs;
  if (!cfg.recordPerm) errs.push('ตารางตรวจ: ยังไม่ได้เลือกคีย์สิทธิ์บันทึก');
  if (!GRID_ROW_SOURCES.some(r => r.key === cfg.rows)) errs.push('ตารางตรวจ: ยังไม่ได้เลือกแหล่งแถว');
  if (isItemGrid(cfg)) {
    const gs = cfg.groups || [];
    if (!gs.length) errs.push('ตารางตรวจ: แถวแบบหัวข้อหน้าที่ต้องมีอย่างน้อย 1 กลุ่ม');
    const gk = new Set();
    gs.forEach((g, i) => {
      const at = `กลุ่มที่ ${i + 1}`;
      if (!/^[a-z][a-z0-9_]{0,19}$/.test(String(g.key || ''))) errs.push(`${at}: รหัสต้องเป็นอังกฤษตัวเล็ก`);
      else if (gk.has(g.key)) errs.push(`${at}: รหัส "${g.key}" ซ้ำ`);
      gk.add(g.key);
      if (!g.title) errs.push(`${at}: ต้องมีชื่อกลุ่ม`);
      if (!Number.isInteger(Number(g.tier)) || Number(g.tier) < 1) errs.push(`${at}: ระดับต้องเป็นเลขจำนวนเต็มตั้งแต่ 1`);
      if (!(g.positions || []).length) errs.push(`${at}: ยังไม่ได้เลือกตำแหน่งที่ติ๊กกลุ่มนี้`);
      if (!(g.rows || []).length) errs.push(`${at}: ยังไม่มีหัวข้อ`);
      const rk = new Set();
      (g.rows || []).forEach((r, j) => {
        if (!/^[a-z0-9_]{1,20}$/.test(String(r.key || '')) || rk.has(r.key)) errs.push(`${at} หัวข้อที่ ${j + 1}: รหัสซ้ำ/ไม่ถูกต้อง`);
        rk.add(r.key);
        if (!r.text) errs.push(`${at} หัวข้อที่ ${j + 1}: ต้องมีข้อความ`);
        if (r.auto && !itemAutoOf(r.auto)) errs.push(`${at} หัวข้อที่ ${j + 1}: ตัวเติมอัตโนมัติไม่รู้จัก`);
      });
    });
    if ((cfg.marks || []).some(m => m.needsItem)) errs.push('ตารางตรวจ: แถวแบบหัวข้อหน้าที่ใช้สัญลักษณ์ "ต้องระบุข้อ" ไม่ได้');
    if (cfg.autofill) errs.push('ตารางตรวจ: แถวแบบหัวข้อหน้าที่ยังไม่มีตัวเติมอัตโนมัติ');
  }
  const marks = cfg.marks || [];
  if (!marks.length) errs.push('ตารางตรวจ: ต้องมีสัญลักษณ์อย่างน้อย 1 ตัว');
  const seen = new Set();
  marks.forEach((m, i) => {
    if (!/^[a-z][a-z0-9_]{0,19}$/.test(String(m.key || ''))) errs.push(`สัญลักษณ์ที่ ${i + 1}: รหัสต้องเป็นอังกฤษตัวเล็ก`);
    else if (seen.has(m.key)) errs.push(`สัญลักษณ์ที่ ${i + 1}: รหัส "${m.key}" ซ้ำ`);
    seen.add(m.key);
    if (!m.label) errs.push(`สัญลักษณ์ที่ ${i + 1}: ต้องมีคำอธิบาย`);
    if (!m.needsItem && !m.glyph) errs.push(`สัญลักษณ์ที่ ${i + 1}: ต้องมีตัวอักษรที่แสดงในช่อง`);
  });
  const items = cfg.items || [];
  if (marks.some(m => m.needsItem) && !items.length) errs.push('ตารางตรวจ: มีสัญลักษณ์ที่ต้องระบุข้อ แต่ยังไม่มีหัวข้อ');
  const seqs = new Set();
  items.forEach((it, i) => {
    if (!Number.isInteger(it.seq) || it.seq < 1) errs.push(`หัวข้อที่ ${i + 1}: เลขข้อต้องเป็นจำนวนเต็มบวก`);
    else if (seqs.has(it.seq)) errs.push(`หัวข้อที่ ${i + 1}: เลขข้อ ${it.seq} ซ้ำ`);
    seqs.add(it.seq);
    if (!it.text) errs.push(`หัวข้อที่ ${i + 1}: ต้องมีข้อความ`);
  });
  const af = cfg.autofill ? autofillOf(cfg.autofill) : null;
  if (cfg.autofill && !af) errs.push('ตารางตรวจ: ตัวเติมอัตโนมัติไม่รู้จัก');
  if (af && !items.some(it => it.auto)) errs.push('ตารางตรวจ: เลือกตัวเติมอัตโนมัติแล้ว แต่ยังไม่มีหัวข้อที่ผูกกับมัน');
  return errs;
}

/** แม่แบบช่องตารางตรวจเปล่า (ปุ่ม "+ ตารางตรวจ" ในหน้าออกแบบ) */
export function emptyGrid() {
  return {
    key: 'grid', type: 'checkgrid', label: 'ตารางตรวจ', rows: 'line_employees', recordPerm: '', docKey: '',
    rowNote: true, autofill: '', alertEvent: '', itemsTitle: 'หัวข้อตรวจ',
    marks: [
      { key: 'ok', glyph: '✓', label: 'ผ่าน', color: 'green' },
      { key: 'ng', glyph: '#', label: 'ไม่ผ่าน (ใส่เลขข้อ)', color: 'red', needsItem: true, alert: true },
      { key: 'na', glyph: '✗', label: 'ไม่ได้ตรวจ', color: 'muted' },
    ],
    items: [],
  };
}

/** สรุปจำนวนช่องต่อสัญลักษณ์ + ที่มา (เติมเอง/อัตโนมัติ) */
export function gridTally(cfg, cells) {
  const by = Object.fromEntries((cfg?.marks || []).map(m => [m.key, 0]));
  let auto = 0, manual = 0;
  Object.values(cells || {}).forEach(c => {
    by[c.mark] = (by[c.mark] || 0) + 1;
    if (c.source && c.source !== 'manual') auto += 1; else manual += 1;
  });
  return { by, auto, manual };
}
