/* ══ 🔔 แจ้งเตือนการ์ดแดชบอร์ดไม่ถึงเป้า (เฟส C ข้อ 20 · 2026-12-22) ══════════════════════════════
 *
 * วิธีที่ user เลือก ("ทำตามที่เสนอ" 22/12): เช็คเกณฑ์ตอนมีคนเปิดแดชบอร์ดอยู่ (สูตรกลางคิดฝั่งจอ)
 *   + ฐานข้อมูลกันซ้ำ + ส่งผ่านระบบแจ้งเตือนเดิม (notifyEvent → notification_rules)
 *
 * ⚠️ กติกา
 *   1. ต้องได้ "สิทธิ์ส่ง" จาก RPC `wf_dash_alert_claim` ก่อนทุกครั้ง (MAIN · 1 แถว/แดชบอร์ด/การ์ด/วัน)
 *      จอหลายเครื่องเปิดแดชบอร์ดเดียวกัน = เครื่องแรกที่ claim ได้ส่ง เครื่องอื่นเงียบ
 *   2. RPC ล้ม/ยังไม่มีฟังก์ชัน = **ไม่ส่ง** (ไม่มีตัวกันซ้ำ = Telegram ถี่ทุกรอบรีเฟรช ทุกจอ)
 *   3. fire-and-forget — แจ้งเตือนพลาดห้ามทำให้แดชบอร์ดพัง
 *   4. ผู้รับ = ผู้สร้างแดชบอร์ด (extra_user_ids) + ผู้รับที่ admin ตั้งที่ /notification-config · ห้ามฮาร์ดโค้ดเพิ่ม
 */
import { supabase } from '../supabaseClient';
import { notifyEvent } from './notifyEvent';

export const DASH_ALERT_EVENT = 'wf_dash_threshold';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/* กันยิง RPC ซ้ำจากจอเดียว (render/รีเฟรชอัตโนมัติ) — รอบละ 1 ครั้งต่อการ์ดต่อวัน */
const asked = new Set();
export function _resetDashAlertMemo() { asked.clear(); }

/**
 * @returns {Promise<'skip'|'dup'|'error'|'sent'>}
 *   skip = ข้อมูลไม่พอ/ถามไปแล้ววันนี้ · dup = จออื่นส่งไปแล้ว · error = RPC ล้ม (ไม่ส่ง) · sent = ส่งแล้ว
 */
export async function fireDashAlert({ dashId, cardId, day, value, target, owner, title, lines, link }, deps = {}) {
  const rpc = deps.rpc || ((n, a) => supabase.rpc(n, a));
  const notify = deps.notify || notifyEvent;
  if (!dashId || !UUID_RE.test(String(dashId)) || !cardId || !day) return 'skip';
  const k = `${dashId}|${cardId}|${day}`;
  if (asked.has(k)) return 'skip';
  asked.add(k);
  let res;
  try { res = await rpc('wf_dash_alert_claim', { p_dash: dashId, p_card: String(cardId), p_day: day, p_value: value ?? null, p_target: target ?? null }); }
  catch (e) { res = { error: e }; }
  if (res?.error) { console.warn('wf_dash_alert_claim', res.error?.message || res.error); return 'error'; }
  if (res?.data !== true) return 'dup';
  notify({
    event: DASH_ALERT_EVENT, title, lines, type: 'error',
    ref_table: 'wf_dashboards', ref_id: dashId, link,
    ...(owner && UUID_RE.test(String(owner)) ? { extra_user_ids: [owner] } : {}),
  });
  return 'sent';
}
