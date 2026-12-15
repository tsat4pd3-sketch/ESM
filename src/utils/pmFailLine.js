/* 🔧 PM fails รายไลน์ — ให้แท็บ M/C status › PM fails ของ /factory-map (2026-12-15 · user เคาะ)
   กติกา: **ผลตรวจ PM ล่าสุดของแต่ละแผน (checklist)** ตัดสิน — fail ค้างจนกว่าจะมีผล pass ใหม่กว่า
   · สีเหมือน AM fails: แดง = ผลล่าสุด fail ยังไม่เปิด MO (MO ยกเลิก/ตีกลับ = เท่ากับยังไม่เปิด) ·
     เหลือง = fail เปิด MO แล้วยังค้าง หรืออ่านสถานะใบซ่อมไม่ได้ (ห้ามเดาว่าไม่มี MO) ·
     เขียว = ผลล่าสุดผ่านทุกแผน / fail ที่ MO ปิดแล้ว·ยกเว้น · เทา = ไลน์ไม่มีแผน PM (`nopm`)
   · ผล `pending` (ยังไม่จบ) ไม่ใช่ผลตัดสิน — ข้ามไปใช้ผลก่อนหน้า
   สถานะใบซ่อม (`follow`) คิดที่ตัวโหลด (`amNgFollowState` · lib/pmDailyStatus.js) — ไฟล์นี้ pure */

const NO_MO = new Set(['no_mo', 'mo_void']);

/** ผลตรวจล่าสุดต่อแผน (เฉพาะ pass/fail) — `{ [checklist_id]: inspection }` */
export function latestPmResults(insps) {
  const out = {};
  for (const i of insps || []) {
    if (!i?.checklist_id || (i.status !== 'pass' && i.status !== 'fail')) continue;
    const cur = out[i.checklist_id];
    if (!cur || String(i.inspected_at || '') > String(cur.inspected_at || '')) out[i.checklist_id] = i;
  }
  return out;
}

/**
 * สรุปกรอบ (รวมไลน์แม่-ลูก) — `parts` = รายไลน์ `{ plans:number, fails:[{ inspection_id, name, follow }] }`
 * @returns {null | { plans, ng, noMo, moOpen, done, unknown, items, cat }}  `null` = ยังไม่ได้โหลด
 */
export function pmFailLineState(parts) {
  if (parts == null) return null;
  const seen = new Map();
  let plans = 0;
  for (const p of parts) {
    if (!p) continue;
    plans += p.plans || 0;
    for (const f of p.fails || []) if (!seen.has(f.inspection_id)) seen.set(f.inspection_id, f);
  }
  const items = [...seen.values()];
  let noMo = 0, moOpen = 0, done = 0, unknown = 0;
  for (const f of items) {
    const st = f.follow?.state || 'unknown';
    if (NO_MO.has(st)) noMo++;
    else if (st === 'mo_open') moOpen++;
    else if (st === 'mo_closed' || st === 'waived') done++;
    else unknown++;
  }
  const cat = noMo ? 'bad' : (moOpen || unknown) ? 'ok' : (plans || items.length) ? 'good' : 'nopm';
  return { plans, ng: items.length, noMo, moOpen, done, unknown, items, cat };
}
