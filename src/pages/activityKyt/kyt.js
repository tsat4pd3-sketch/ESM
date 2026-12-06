/* ══ 🛡️ KYT (act04) — ตรรกะล้วน (ไม่แตะ DB · มีเทส) · 06/12 · loop smf01 ══
   · ทีม KYT รายแผนก ทำ KYT เดือนละครั้ง (คำสั่ง user 06/12) ⇒ 1 ทีม × 1 เดือน = ช่องเดียว
   · สถานะช่อง: done = ส่งแล้ว · missing = เดือนผ่านไปแล้ว/เดือนนี้ยังไม่ส่ง · future = ยังไม่ถึงเดือน · off = ทีมปิดแล้ว (ไม่นับ)
   · % ส่ง = ช่อง done ÷ ช่องที่ "ถึงกำหนดแล้ว" (เดือนที่ผ่านมา + เดือนนี้) ของทีมที่ใช้งาน — เดือนอนาคตไม่นับ
     ไม่มีช่องถึงกำหนด = null (ห้ามโชว์ 0%)
   · `now` รับเป็นพารามิเตอร์เสมอ (เทสตรึงเวลา · ด่านนาฬิกา +400 วัน) */

export const VIDEO_MAX_BYTES = 10 * 1024 * 1024;      // user 06/12 "จำกัดวิดีโอถูกแล้ว" (10 MB ตามฟอร์มเดิม)
export const VIDEO_TYPES = ['video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'];

/** ตรวจไฟล์วิดีโอก่อนอัป (วิดีโอบีบในเบราว์เซอร์ไม่ได้ ⇒ คุมที่ขนาด + ชนิด · bucket ตั้งเพดานเดียวกันไว้อีกชั้น)
 * @returns {{ error?: string, bytes?: number }} */
export function assertKytVideo(file) {
  if (!file) return { error: 'ยังไม่ได้เลือกไฟล์' };
  const type = String(file.type || '').toLowerCase();
  const ext = String(file.name || '').toLowerCase().split('.').pop();
  const okType = VIDEO_TYPES.includes(type) || (!type && ['mp4', 'mov', 'webm', '3gp'].includes(ext));
  if (!okType) return { error: 'เลือกไฟล์วิดีโอ (mp4 · mov · webm · 3gp)' };
  if (file.size > VIDEO_MAX_BYTES) return { error: `วิดีโอใหญ่ ${(file.size / 1048576).toFixed(1)} MB · ได้ไม่เกิน 10 MB — ถ่ายใหม่ให้สั้นลง หรือตั้งกล้องเป็น 720p` };
  return { bytes: file.size };
}

export const videoExt = (file) => {
  const t = String(file?.type || '').toLowerCase();
  if (t === 'video/quicktime') return 'mov';
  if (t === 'video/webm') return 'webm';
  if (t === 'video/3gpp') return '3gp';
  const e = String(file?.name || '').toLowerCase().split('.').pop();
  return ['mp4', 'mov', 'webm', '3gp'].includes(e) ? e : 'mp4';
};

/** ช่องของเดือน (year, month 1-12) เทียบกับวันนี้ */
export function monthPhase(year, month, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth() + 1;
  if (year < y || (year === y && month < m)) return 'past';
  if (year === y && month === m) return 'current';
  return 'future';
}

/** ตาราง ทีม × 12 เดือน
 * @param {{ groups: any[], kyts: any[], year: number, now?: Date }} p
 * @returns {{ rows: {group:any, cells:{state:string, kyt:any}[], done:number, due:number}[], byMonth: {done:number, due:number, pct:number|null}[], total: {done:number, due:number, pct:number|null} }} */
export function kytMatrix({ groups, kyts, year, now = new Date() }) {
  const byKey = new Map((kyts || []).filter(k => k.year === year).map(k => [`${k.group_id}|${k.month}`, k]));
  const byMonth = Array.from({ length: 12 }, () => ({ done: 0, due: 0, pct: null }));
  const rows = (groups || []).map(g => {
    let done = 0, due = 0;
    const active = g.status !== 'Inactive';
    const cells = Array.from({ length: 12 }, (_, i) => {
      const kyt = byKey.get(`${g.id}|${i + 1}`) || null;
      const phase = monthPhase(year, i + 1, now);
      if (kyt) {
        /* ส่งแล้วนับเสมอ (ทีมที่ปิดภายหลังก็ยังเห็นผลงานเดิม) · ส่งล่วงหน้าเดือนอนาคตนับเข้าตัวหาร 1 ช่อง */
        if (active) { done++; due++; byMonth[i].done++; byMonth[i].due++; }
        return { state: 'done', kyt };
      }
      if (!active) return { state: 'off', kyt: null };
      if (phase === 'future') return { state: 'future', kyt: null };
      due++; byMonth[i].due++;
      return { state: 'missing', kyt: null };
    });
    return { group: g, cells, done, due };
  });
  for (const b of byMonth) b.pct = b.due ? (b.done / b.due) * 100 : null;
  const tDone = rows.reduce((s, r) => s + r.done, 0), tDue = rows.reduce((s, r) => s + r.due, 0);
  return { rows, byMonth, total: { done: tDone, due: tDue, pct: tDue ? (tDone / tDue) * 100 : null } };
}

/** รวมตามแผนก (ส่วนงาน › แผนก) — ใช้ทำตารางสรุปรายแผนก */
export function byDepartment(matrix) {
  const map = new Map();
  for (const r of matrix.rows) {
    const k = `${r.group.section}|${r.group.department || ''}`;
    const cur = map.get(k) || { section: r.group.section, department: r.group.department || '', groups: 0, done: 0, due: 0 };
    if (r.group.status !== 'Inactive') cur.groups++;
    cur.done += r.done; cur.due += r.due;
    map.set(k, cur);
  }
  return [...map.values()].map(d => ({ ...d, pct: d.due ? (d.done / d.due) * 100 : null }));
}

/** ป้ายหน่วยงานของทีม: "ส่วนงาน › แผนก" */
export const unitLabel = (g) => (g ? (g.department ? `${g.section} › ${g.department}` : g.section) : '');

/** รายชื่อผู้เข้าร่วมตั้งต้น = สมาชิกทีม (หัวหน้าก่อน) */
export function defaultAttendees(members) {
  return [...(members || [])]
    .sort((a, b) => (a.role === 'leader' ? 0 : 1) - (b.role === 'leader' ? 0 : 1) || String(a.employee_code).localeCompare(String(b.employee_code)))
    .map(m => ({ code: m.employee_code, name: m.employee_name || '' }));
}

/** ตรวจฟอร์มส่ง KYT — คืนข้อความเหตุผล (ไทย) หรือ null */
export function checkKyt(f) {
  if (!f.group_id) return 'เลือกทีม KYT';
  if (!f.kyt_date) return 'ใส่วันที่ทำ KYT';
  if (!(f.attendees || []).length) return 'ต้องมีผู้เข้าร่วมอย่างน้อย 1 คน';
  if (!String(f.r1_problem || '').trim()) return 'กรอก R1 รายละเอียดของปัญหา';
  if (!String(f.r2_fix || '').trim()) return 'กรอก R2 รายละเอียดการแก้ไข';
  if (!String(f.r3_keyword || '').trim()) return 'กรอก R3 KYT Keyword';
  return null;
}
