/* ══ 🔗 fourMEngine — ใบ 4M ที่เดินอนุมัติผ่าน e-Workflow (2026-11-30 · คำสั่ง user "ทำ 4M เข้า e-workflow") ══
   โหมดผสม: ตัวใบ/สถานะ/ลายเซ็น ยังอยู่ `four_m_logs` (ทุกจอนับเหมือนเดิม) · engine ตัดสิน "ใครกดได้"
   · ใบงาน 1 ใบต่อใบ 4M: `wf_instances.subject_kind='four_m'` + `subject_key = four_m_logs.id`
   · DB เปิดใบงานเองเมื่อใบเข้า `pending` และส่วนงานของไลน์เปิดสวิตช์ (`wf_engine_rollout`) — จอไม่ต้องเปิด
   · ปุ่มเดิมถูกบล็อกที่ DB เมื่อใบมีใบงานเปิดอยู่ (`protect_four_m_status`) ⇒ จอต้องพาไปกดผ่าน `four_m_wf_act`
   🔴 อ่านไม่ได้ = `null` (ไม่รู้) ห้ามถือว่า "ไม่มีใบงาน" แล้วโชว์ปุ่มเดิม — กดไปก็โดน DB บล็อก (จอโกหก)
   🔴 แจ้งเตือน: ส่วนงานที่เปิดสวิตช์ = ในแอปอย่างเดียว ⇒ ห้ามยิง `send-notification` (Telegram) ของใบนั้น
      ตัดสินด้วย `fourMTelegramAllowed()` ที่เดียว (ไฟล์ edge 62 KB ห้าม deploy ผ่าน MCP — กันที่ตัวเรียกแทน)
   ═══════════════════════════════════════════════════════════════════════════════════════ */
import { supabase } from '../supabaseClient';
import { fetchByIds } from './fetchByIds';
import { loadProductionLines } from './useProductionLines';

/** ใบงานที่เปิดอยู่ของใบ 4M ชุดนี้ → Map(logId → { inst, tasks }) · อ่านไม่ครบ = null (ไม่รู้) */
export async function loadFourMEngine(logIds) {
  const ids = Array.from(new Set((logIds || []).filter(Boolean).map(String)));
  if (!ids.length) return new Map();
  const r = await fetchByIds(ids, (part) => supabase.from('wf_instances')
    .select('id, subject_key, status, current_step, step_rev, blocked_reason, doc_no, wf_tasks(id, assignee_id, status, step_key)')
    .eq('subject_kind', 'four_m').eq('status', 'in_progress').in('subject_key', part));
  if (r.error || r.truncated) return null;
  const m = new Map();
  for (const row of r.rows) {
    const tasks = (row.wf_tasks || []).filter(t => t.status === 'open');
    m.set(String(row.subject_key), { inst: row, tasks });
  }
  return m;
}

/** สถานะปุ่มของแถว (pure) · `eng` = ค่าจาก Map ข้างบน (undefined = ใบนี้ไม่มีใบงาน = ปุ่มเดิม) */
export function fourMEngineRow(eng, myUid) {
  if (!eng) return { engine: false };
  const mine = (eng.tasks || []).find(t => t.assignee_id && t.assignee_id === myUid) || null;
  return {
    engine: true,
    mine,
    waiting: (eng.tasks || []).length,
    blocked: eng.inst?.blocked_reason || null,
    rev: eng.inst?.step_rev,
    docNo: eng.inst?.doc_no || null,
  };
}

/** ส่วนงานที่เปิดสวิตช์ · อ่านไม่ได้ = null */
export async function loadFourMRollout() {
  const { data, error } = await supabase.from('wf_engine_rollout').select('section').eq('subject', 'four_m');
  if (error) return null;
  return new Set((data || []).map(r => String(r.section || '').trim()).filter(Boolean));
}

/** ยิง Telegram (send-notification) ของใบ 4M ไลน์นี้ได้ไหม — ส่วนงานเปิดสวิตช์ = ไม่ได้ (แจ้งในแอปแทน)
    อ่านไม่ได้ = ได้ (ส่งเกินดีกว่าเงียบ — พฤติกรรมเดิม) */
export async function fourMTelegramAllowed(lineName) {
  try {
    const [on, lines] = await Promise.all([loadFourMRollout(), loadProductionLines()]);
    if (!on || !on.size) return true;
    const ln = (lines || []).find(l => String(l.name || '').trim() === String(lineName || '').trim());
    const sec = String(ln?.section || '').trim();
    return !(sec && on.has(sec));
  } catch {
    return true;
  }
}

/** ยิง `send-notification` ของใบ 4M ผ่านด่านนี้เท่านั้น (fire-and-forget เหมือนเดิม) */
export function notifyFourMTelegram(body) {
  (async () => {
    if (!(await fourMTelegramAllowed(body?.log?.line_name))) return;
    await supabase.functions.invoke('send-notification', { body });
  })().catch(() => {});
}
