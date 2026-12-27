/* ⏰ e-Workflow SLA (2026-12-23 · user "Start due dates") — สถานะ "ทันเวลา / ใกล้ครบกำหนด / เกินกำหนด" ของงานในใบ
   🔴 กำหนดเสร็จคิดที่ DB ที่เดียว: trigger `trg_wf_tasks_sla` → `wf_work_add()` (ชั่วโมงทำงาน 08:00–17:30 ข้ามวันหยุดตามปฏิทินบริษัท)
      จอแค่อ่าน `due_at`/`warn_at` · ห้ามคิดกำหนดเองในหน้า (จะได้ 2 สูตร)
   · `due_at` ว่าง = ขั้นนี้ไม่มี SLA ⇒ ไม่ตัดสิน (ห้ามโชว์ "ทันเวลา")
   · รับ `now` เป็นพารามิเตอร์ (ด่านเทสนาฬิกา +400 วัน) */

export const SLA_META = {
  ok:      { label: 'ทันเวลา',        color: 'var(--muted)' },
  warn:    { label: 'ใกล้ครบกำหนด',  color: 'var(--amber)' },
  overdue: { label: 'เกินกำหนด',      color: 'var(--red)' },
};

const ms = (v) => {
  if (v == null || v === '') return null;
  const t = v instanceof Date ? v.getTime() : typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(t) ? t : null;
};

/** สถานะ SLA ของงาน 1 ชิ้น · null = ไม่มี SLA / ปิดงานแล้ว / ค่าเวลาอ่านไม่ออก */
export function slaState(task, now = Date.now()) {
  if (!task || (task.status && task.status !== 'open')) return null;
  const due = ms(task.due_at);
  if (due == null) return null;
  const n = ms(now);
  if (n == null) return null;
  if (n >= due) return 'overdue';
  const warn = ms(task.warn_at);
  if (warn != null && n >= warn) return 'warn';
  return 'ok';
}

/** ผลแจ้งหัวหน้า: null = ยังไม่ถึง/ไม่มี SLA · { notified: n } · n = 0 ⇒ "ไล่ผังแล้วไม่พบหัวหน้า" (จอต้องเขียน ห้ามเงียบ) */
export function escalationOf(task) {
  if (!task?.escalated_at) return null;
  return { at: task.escalated_at, notified: Array.isArray(task.escalated_to) ? task.escalated_to.length : 0 };
}

/** งานหลายชิ้นของขั้นเดียวกัน (หลายคนกดได้) → สถานะของขั้น = ชิ้นที่หนักสุด · กำหนดเสร็จ = เร็วสุด */
export function stepSla(tasks, now = Date.now()) {
  const rank = { ok: 1, warn: 2, overdue: 3 };
  let best = null; let due = null; let esc = null;
  for (const t of tasks || []) {
    const s = slaState(t, now);
    if (!s) continue;
    if (!best || rank[s] > rank[best]) best = s;
    const d = ms(t.due_at);
    if (d != null && (due == null || d < due)) due = d;
    const e = escalationOf(t);
    if (e && (!esc || e.notified > esc.notified)) esc = e;
  }
  return best ? { state: best, due: new Date(due).toISOString(), escalation: esc } : null;
}
