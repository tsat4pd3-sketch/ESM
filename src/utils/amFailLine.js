/* 🔧 AM fails รายไลน์ — ให้แท็บ M/C status › AM fails ของ /factory-map (2026-12-15 · user เคาะ)
   กติกา: **ผล AM ที่ไม่ผ่าน "กะนี้" + ใบซ่อม (MO) ที่ผูก** · ใบซ่อมค้างจากวันก่อน (`carry`) ไม่นับ
   · แดง = มี NG ที่ยังไม่เปิด MO (`no_mo` · MO ถูกยกเลิก/ตีกลับ `mo_void` = เท่ากับยังไม่มี MO)
   · เหลือง = NG ทุกจุดเปิด MO แล้ว แต่ยังมี MO ค้าง (`mo_open`) — หรืออ่านสถานะใบซ่อมไม่ได้ (`unknown` · ห้ามเดาว่าไม่มี MO)
   · เขียว = ไม่มี NG กะนี้ / NG ทุกจุด MO ปิดแล้ว (`mo_closed`) หรือยกเว้น (`waived`)
   · เทา = ไลน์ไม่เดินกะนี้ (ไม่มีกะเปิด + ยังไม่มีผลตรวจ) / ไม่มีจุดตรวจ AM รายวัน
   อินพุต = แถวของ `dailyAmLineStatus()` (lib/pmDailyStatus.js) ของทุกไลน์ในกรอบ (แม่-ลูก) */

const NO_MO = new Set(['no_mo', 'mo_void']);

/**
 * @param {object[]|null} rows  แถว `dailyAmLineStatus()[line]` ของไลน์ในกรอบ · `null` = ยังไม่ได้โหลด
 * @returns {null | { ng, noMo, moOpen, done, unknown, checked, total, running, items, cat }}
 */
export function amFailLineState(rows) {
  if (rows == null) return null;
  const seen = new Map();
  let checked = 0, total = 0, running = false;
  for (const r of rows) {
    if (!r) continue;
    checked += r.checked || 0;
    total += r.total || 0;
    if (r.hasSession) running = true;
    for (const n of r.ng || []) {
      const k = n.inspection_id ?? `${n.jig_id}|${n.name}`;
      if (!seen.has(k)) seen.set(k, n);
    }
  }
  const items = [...seen.values()];
  let noMo = 0, moOpen = 0, done = 0, unknown = 0;
  for (const n of items) {
    const st = n.follow?.state || 'unknown';
    if (NO_MO.has(st)) noMo++;
    else if (st === 'mo_open') moOpen++;
    else if (st === 'mo_closed' || st === 'waived') done++;
    else unknown++;
  }
  if (items.length || checked) running = true;
  const cat = noMo ? 'bad'
    : (moOpen || unknown) ? 'ok'
    : items.length ? 'good'
    : !total ? (rows.some(r => r?.registeredN) ? 'idle' : 'noam')   // ลงทะเบียนแต่ไม่มีเครื่องเดินกะนี้ = ไม่มีอะไรให้ตรวจ
    : running ? 'good' : 'idle';
  return { ng: items.length, noMo, moOpen, done, unknown, checked, total, running, items, cat };
}
