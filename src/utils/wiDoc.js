/* ══ 📘 wiDoc — กฎกลางของ WI การใช้โปรแกรม (`/wi-builder` · 2026-12-01) ═════════════════════════════
   pure ทั้งไฟล์ (ไม่แตะ DB/DOM) · จอแก้ไข + ตัวอย่างบนจอ + ใบพิมพ์ (`src/lib/wiPrint.js`) อ่านจากที่นี่ที่เดียว
   · 1 ขั้นตอน = แหล่งเดียวของทั้ง "กล่องภาพ" และ "แถวตารางล่าง" ⇒ ลำดับ/เลขกรอบไม่มีวันไม่ตรงกัน
   · กรอบแดงเก็บเป็น % ของรูป ⇒ ย่อ/ขยายรูปบนใบพิมพ์แล้วกรอบยังอยู่จุดเดิม
   · เลขกรอบ = `<ลำดับขั้น>.<ลำดับหัวข้อย่อย>` คิดตอนวาด ไม่เก็บ (ย้ายขั้น = เลขตามให้เอง)
   ═══════════════════════════════════════════════════════════════════════════════════════════════ */

export const WI_STATUS = {
  draft:     { label: 'ร่าง',          tone: 'none' },
  in_review: { label: 'รอเซ็น',        tone: 'warn' },
  approved:  { label: 'อนุมัติแล้ว',    tone: 'good' },
  rejected:  { label: 'ตีกลับ — แก้ได้', tone: 'bad' },
};

/** แก้ได้ไหม (สถานะ) — ด่านจริงอยู่ที่ trigger `wi_documents_guard` ฝั่ง DB */
export const wiEditable = (status) => status === 'draft' || status === 'rejected';

const num = (v) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? n : 0; };
const clampPct = (v) => Math.min(100, Math.max(0, num(v)));

let seq = 0;
export const newKey = () => `k${Date.now().toString(36)}${(seq++).toString(36)}`;

/** กรอบที่ใช้ได้ (% ของรูป · ต้องมีขนาด) หรือ null */
export function cleanBox(b) {
  if (!b || typeof b !== 'object') return null;
  const x = clampPct(b.x), y = clampPct(b.y);
  const w = Math.min(100 - x, clampPct(b.w)), h = Math.min(100 - y, clampPct(b.h));
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** ทำความสะอาดขั้นตอนที่อ่านจาก DB/จอ — ช่องหาย = ค่าว่าง ไม่ล้ม (ข้อมูลเก่า/แก้มือ) */
export function normalizeSteps(raw) {
  return (Array.isArray(raw) ? raw : []).map((s) => ({
    key: String(s?.key || newKey()),
    head: String(s?.head ?? ''),
    image: s?.image ? String(s.image) : null,
    marks: (Array.isArray(s?.marks) ? s.marks : []).map(m => ({ key: String(m?.key || newKey()), text: String(m?.text ?? ''), box: cleanBox(m?.box) })),
    detail: String(s?.detail ?? ''),
    minutes: num(s?.minutes),
    keyPoint: String(s?.keyPoint ?? ''),
    S: !!s?.S, Q: !!s?.Q,
  }));
}

export const blankStep = () => normalizeSteps([{ minutes: 0.1 }])[0];

/** รวมเวลา (นาที) — Actual time ท้ายตาราง */
export const totalMinutes = (steps) => (steps || []).reduce((a, s) => a + num(s.minutes), 0);
export const fmtMin = (n) => num(n).toFixed(2);

/** ป้าย S/Q ของแถว — เรียง Q ก่อน S ตามใบจริง */
export const symText = (s) => [s?.Q && 'Q', s?.S && 'S'].filter(Boolean).join(',');

/** ข้อผิดที่ต้องแก้ก่อนส่งเซ็น (ว่าง = ส่งได้) — ด่าน DB เช็คแค่ "มีขั้นตอน" · ที่เหลือเป็นการช่วยคนเขียน */
export function submitProblems(doc) {
  const out = [];
  if (!String(doc?.title || '').trim()) out.push('ยังไม่ได้ใส่ชื่อเรื่อง');
  const steps = doc?.steps || [];
  if (!steps.length) out.push('ยังไม่มีขั้นตอน');
  steps.forEach((s, i) => {
    if (!String(s.head || '').trim()) out.push(`ขั้นที่ ${i + 1}: ยังไม่มีหัวข้อ`);
    if (!String(s.detail || '').trim()) out.push(`ขั้นที่ ${i + 1}: ยังไม่มีข้อความในตาราง "ขั้นตอนการปฏิบัติงาน"`);
  });
  return out;
}

/** หัวข้อย่อยที่ยังไม่มีกรอบบนรูป (มีรูปแล้ว) — เตือน ไม่บล็อก */
export function unplacedMarks(steps) {
  const out = [];
  (steps || []).forEach((s, i) => {
    if (!s.image) return;
    s.marks.forEach((m, k) => { if (!m.box) out.push(`${i + 1}.${k + 1}`); });
  });
  return out;
}

/**
 * ช่องเซ็นของใบ WI 3 ช่อง (ผู้จัดทำ · ขั้นของใบงาน e-Workflow) จากประวัติใบงาน
 * @param flow    flow_schema ของเวอร์ชันที่ใบงานตรึงไว้ (null = ยังไม่ส่ง)
 * @param actions wf_actions ของใบงาน
 * ผู้จัดทำ = คนกดส่งครั้งล่าสุด (`submit`) · ขั้นอื่น = คนกด `approve` ล่าสุดของขั้นนั้น
 */
export function wiSignRows(flow, actions = []) {
  const acts = Array.isArray(actions) ? actions : [];
  const latest = (pred) => acts.filter(pred).sort((p, q) => String(q.acted_at).localeCompare(String(p.acted_at)))[0] || null;
  const sub = latest(a => a.action === 'submit');
  const rows = [{ label: 'ผู้จัดทำ', name: sub?.actor_name || null, at: sub?.acted_at || null, actorId: sub?.actor_id || null }];
  const steps = flow?.steps?.length ? flow.steps : [{ sig_label: 'ผู้ตรวจสอบ' }, { sig_label: 'ผู้อนุมัติ' }];
  steps.forEach((st, i) => {
    const a = latest(x => x.action === 'approve' && x.step_index === i && (!sub || String(x.acted_at) >= String(sub.acted_at)));
    rows.push({ label: st.sig_label || st.label || `ขั้นที่ ${i + 1}`, name: a?.actor_name || null, at: a?.acted_at || null, actorId: a?.actor_id || null });
  });
  return rows;
}
