/* ══ 🔔 "ดาวไทม์ประเภทนี้ ต้องให้ QA รู้/ปล่อยไหม" ══════════════════════  2026-12-04
   คำสั่ง user: *"ทุกการลงดาวไทม์ที่เกี่ยวข้องกับคุณภาพ จะต้องแจ้งเตือนไป QA ด้วย และต้องมี workflow
   อนุมัติให้ผลิตงานต่อได้หลังจากเกิดดาวไทม์ประเภทนี้ · ตอน set ประเภทดาวไทม์ในข้อมูลหลัก
   ต้องมีเลือกว่าแบบไหนแจ้ง QA แบบไหนไม่แจ้ง"*

   ── เจ้าของกฎ = ไฟล์นี้ที่เดียว ───────────────────────────────────────────────
   ค่าอยู่ที่ `dr_downtime_types.qa_policy` (DR · text · nullable · CHECK 3 ค่า)
   admin ตั้งในทะเบียนประเภท downtime ครั้งเดียว แล้วทุกจอถามไฟล์นี้ — ห้ามเทียบสตริงเองในหน้า

   ── 🔴 4 สถานะ ห้ามยุบ ─────────────────────────────────────────────────────────
     `none`   = ไม่เกี่ยว QA
     `notify` = แจ้ง QA อย่างเดียว — ไลน์ผลิตต่อได้ทันที
     `hold`   = แจ้ง QA + **ปิดดาวไทม์ไม่ได้จนกว่า QA จะกดปล่อย** (user 04/12 ข้อ 1 ก · ปล่อยได้แต่ QA)
     `unset`  = (null) **ยังไม่มีใครตั้ง ≠ ไม่เกี่ยว QA** — พฤติกรรมเหมือนเดิม (ไม่แจ้ง ไม่ล็อก)
                แต่จอทะเบียนต้องนับให้เห็นว่ายังไม่ตั้งกี่ประเภท
   🔴 **ห้าม seed ค่าเดาจากชื่อประเภท** ("แก้ไขปัญหาคุณภาพ" ฟังดูเกี่ยว แต่คนตัดสินคือ admin)
   🔴 ค่าแปลก/คิวรีไม่ได้ select คอลัมน์มา = `unset` — ห้ามเดาเป็น `none`/`hold`             */

/** 4 สถานะ — ลำดับนี้คือลำดับบนจอ */
export const QA_POLICIES = Object.freeze([
  { key: 'none',   value: 'none',   icon: '➖', label: 'ไม่เกี่ยว QA',                     short: 'ไม่เกี่ยว QA',
    hint: 'ลงดาวไทม์ประเภทนี้แล้วไม่แจ้ง QA' },
  { key: 'notify', value: 'notify', icon: '🔔', label: 'แจ้ง QA อย่างเดียว',               short: 'แจ้ง QA',
    hint: 'แจ้ง QA ให้รับรู้ · ไลน์ผลิตต่อได้ทันทีไม่ต้องรอ' },
  { key: 'hold',   value: 'hold',   icon: '🔒', label: 'แจ้ง QA + รอ QA ปล่อยก่อนผลิตต่อ', short: 'รอ QA ปล่อย',
    hint: 'แจ้ง QA และปิดดาวไทม์ไม่ได้จนกว่า QA จะกดปล่อยพร้อมหมายเหตุ' },
  { key: 'unset',  value: null,     icon: '❓', label: 'ยังไม่ระบุ',                        short: 'QA ยังไม่ระบุ',
    hint: 'ยังไม่มีใครตั้ง — ระบบทำเหมือนเดิม (ไม่แจ้ง QA ไม่ล็อก)' },
]);

/** ค่าที่ฐานยอมรับ (ตรงกับ CHECK ใน migration 20261204_dt_type_qa_policy_dr.sql) */
export const QA_POLICY_DB_VALUES = Object.freeze(['none', 'notify', 'hold']);

export const qaPolicyMeta = (key) => QA_POLICIES.find(p => p.key === key) || QA_POLICIES[3];

/**
 * นโยบาย QA ของประเภท downtime หนึ่งแถว
 * @param {object|null} dtType แถวจาก `dr_downtime_types`
 * @returns {'none'|'notify'|'hold'|'unset'}
 */
export function qaPolicyOf(dtType) {
  const v = dtType?.qa_policy;
  return QA_POLICY_DB_VALUES.includes(v) ? v : 'unset';
}

/** ค่าที่จะเก็บลงฐานจากคีย์บนจอ — `unset`/คีย์แปลก = `null` (ห้ามเก็บ 'none' แทน) */
export function qaPolicyValueForDb(key) {
  return QA_POLICY_DB_VALUES.includes(key) ? key : null;
}

/** ต้องแจ้ง QA ไหม — `notify` และ `hold` */
export const notifiesQa = (dtType) => {
  const p = qaPolicyOf(dtType);
  return p === 'notify' || p === 'hold';
};

/** ต้องรอ QA ปล่อยก่อนปิดดาวไทม์ไหม — `hold` เท่านั้น */
export const requiresQaRelease = (dtType) => qaPolicyOf(dtType) === 'hold';

/** นับประเภทที่ยังไม่ตั้ง (เฉพาะที่ยังใช้งาน) — ใช้ทำป้าย "ยังไม่ระบุ N ประเภท" ในทะเบียน */
export function countQaPolicyUnset(types = []) {
  return (Array.isArray(types) ? types : [])
    .filter(t => t && t.is_active !== false && qaPolicyOf(t) === 'unset').length;
}

/* ══ 🔔 เฟส 2 (07/12) — แจ้ง QA ในแอปตอนลงดาวไทม์ ═══════════════════════════════
   2 เรื่องใน `notification_rules` (Main) แยกกันเพราะ "ปิดเองได้ไหม" ต่างกัน:
     `downtime_qa_notify` = แจ้งให้รู้ (ผู้รับปิดเองได้)
     `downtime_qa_hold`   = รอ QA ปล่อย = คิวงานที่ต้องลงมือ (`can_mute=false`)
   ผู้รับตั้งที่ `/notification-config` — ห้ามฮาร์ดโค้ดผู้รับในหน้า                         */
export const QA_NOTIFY_EVENTS = Object.freeze({ notify: 'downtime_qa_notify', hold: 'downtime_qa_hold' });

/** คีย์เรื่องแจ้งเตือนของประเภทนี้ — `null` = ไม่แจ้ง (none/unset) */
export function qaNotifyEventOf(dtType) {
  return QA_NOTIFY_EVENTS[qaPolicyOf(dtType)] || null;
}

/**
 * บันทึกครั้งนี้ต้องแจ้ง QA ไหม — คืนคีย์เรื่อง หรือ `null`
 * · รายการใหม่ของประเภทที่แจ้ง QA = แจ้ง
 * · แก้รายการเดิม = แจ้งเฉพาะตอน **เปลี่ยนประเภท** แล้วนโยบายใหม่ "หนักขึ้น"
 *   (ไม่แจ้ง → แจ้ง · แจ้ง → รอปล่อย) — แก้เวลา/รายละเอียดเฉยๆ ไม่แจ้งซ้ำ
 * @param {{ isNew:boolean, oldType?:object|null, newType?:object|null }} p
 */
export function qaNotifyOnSave({ isNew, oldType = null, newType = null } = {}) {
  const ev = qaNotifyEventOf(newType);
  if (!ev) return null;
  if (isNew) return ev;
  if (!oldType || oldType.id === newType?.id) return null;
  const rank = { none: 0, unset: 0, notify: 1, hold: 2 };
  return rank[qaPolicyOf(newType)] > rank[qaPolicyOf(oldType)] ? ev : null;
}

/* ══ 🔒 เฟส 3 (07/12) — สถานะ "รอ QA ปล่อย" รายแถว ═══════════════════════════════
   ฝั่ง DB: `downtime_logs.qa_policy_snap` (trigger `trg_dt_qa_hold` stamp ตอนลง/เปลี่ยนประเภท
   — client เขียนทับไม่ได้) + `qa_release_*` · trigger บล็อกการปิดแถว hold ที่ยังไม่ปล่อยด้วย
   ⇒ ฟังก์ชันชุดนี้คือ "ด่านชั้นจอ" ที่ต้องตอบตรงกับ trigger
   🔴 อ่านจาก snapshot ของแถว ไม่ใช่ทะเบียนวันนี้ (กฎ snapshot) · แถวก่อน 07/12 = null = ไม่ล็อก
   คำสั่ง user 07/12: ลงย้อนหลังแบบปิดแล้วได้ แต่เข้าคิว QA ตรวจย้อนหลัง · ปิดกะ = ส่งต่อได้อย่างเดียว */

const isOpenRow = (d) => !d?.ended_at && d?.duration_min == null;

/**
 * สถานะ QA ของแถว downtime
 * @returns {'none'|'waiting'|'released'|'carried'|'retro'|'retro_ack'}
 *   none      = ไม่ใช่แถว "รอ QA ปล่อย"
 *   waiting   = ยังเปิดอยู่ รอ QA ปล่อย (ปิดไม่ได้)
 *   released  = QA ปล่อยแล้ว (ก่อนปิด)
 *   carried   = ส่งต่อกะถัดไปโดยยังไม่ปล่อย — แถวต่อเนื่องในกะใหม่รอแทน (ไม่เข้าคิว)
 *   retro     = ปิดไปแล้วโดยไม่มีการปล่อย (ลงย้อนหลัง) — รอ QA รับทราบ
 *   retro_ack = QA รับทราบย้อนหลังแล้ว
 */
export function qaHoldState(d) {
  if (d?.qa_policy_snap !== 'hold') return 'none';
  if (d.qa_release_at) return d.qa_release_kind === 'retro' ? 'retro_ack' : 'released';
  if (isOpenRow(d)) return 'waiting';
  return d.carry_over ? 'carried' : 'retro';
}

/** แถวนี้อยู่ในคิวของ QA ไหม (รอปล่อย หรือ รอรับทราบย้อนหลัง) */
export const inQaQueue = (d) => ['waiting', 'retro'].includes(qaHoldState(d));

/**
 * บันทึกครั้งนี้ (แก้แถวเดิม) จะ "ปิดแถว hold ที่ยังไม่ปล่อย" ไหม — ตรงกับเงื่อนไขของ trigger
 * · เปลี่ยนประเภท = นโยบายตามประเภทใหม่ (trigger อ่านทะเบียนใหม่) · ไม่เปลี่ยน = snapshot เดิมของแถว
 * @param {{ orig:object|null, newType?:object|null, closing:boolean, carry?:boolean }} p
 */
export function qaCloseBlocked({ orig, newType = null, closing, carry = false } = {}) {
  if (!orig || !closing || carry || !isOpenRow(orig) || orig.qa_release_at) return false;
  const typeChanged = newType && newType.id !== orig.downtime_type_id;
  const snap = typeChanged ? qaPolicyOf(newType) : orig.qa_policy_snap;
  return snap === 'hold';
}

/**
 * 🔒 เปลี่ยนประเภทออกจาก "รอ QA ปล่อย" ต้องพิมพ์เหตุผลไหม (08/12 · คำตัดสิน user ข้อ 3 แบบ ข)
 * ตรงกับ trigger DR `fn_dt_qa_hold` (ด่านจริง · raise 'DT_QA_TYPE_CHANGE'):
 *   แถวเดิมเป็น hold (snapshot) · QA ยังไม่ปล่อย · เปลี่ยนประเภท · ประเภทใหม่ไม่ใช่ hold
 * เปลี่ยนไปประเภท hold อีกตัว = ไม่ต้อง (ยังรอ QA อยู่) · QA ปล่อยแล้ว = ไม่ต้อง
 * @param {{ orig:object|null, newType?:object|null }} p
 */
export function qaTypeChangeNeedsReason({ orig, newType = null } = {}) {
  if (!orig || orig.qa_policy_snap !== 'hold' || orig.qa_release_at) return false;
  if (!newType || newType.id === orig.downtime_type_id) return false;
  return qaPolicyOf(newType) !== 'hold';
}

/** เรื่องแจ้งเตือนเมื่อเปลี่ยนประเภทออกจาก "รอ QA ปล่อย" (ทะเบียน notification_rules · migration 20261208b) */
export const QA_TYPE_CHANGE_EVENT = 'downtime_qa_type_change';

/** รายการใหม่ที่ลงแบบ "ปิดแล้ว" ของประเภท hold = เข้าคิว QA ตรวจย้อนหลัง (บอกคนลงหลังบันทึก) */
export const qaRetroOnInsert = ({ newType, closed }) => !!closed && requiresQaRelease(newType);

/** คอลัมน์ที่คิวของ QA ต้องอ่าน (ห้าม select('*') บนตาราง downtime ที่โต — กฎเหล็กข้อ 11) */
export const DT_QA_COLS = 'qa_policy_snap, qa_release_at, qa_release_by, qa_release_note, qa_release_kind';

/* ══ 🟡 เฟส 4 (07/12) — ส่งของสงสัยเข้าถังเหลืองจากดาวไทม์เกี่ยวคุณภาพ ═══════════════
   คำตัดสิน user 07/12: **เปิดฟอร์มลงงานเสียเดิม เติม "สงสัย" ให้** — ไม่สร้างใบถังตรงๆ
   ⇒ ไหลผ่านทางเดิมทั้งหมด (แท็กเหลืองอัตโนมัติ · %Q/OEE ตามกฎของสงสัย) · ระบบแค่เติมฟอร์ม
   🔴 จำนวนสงสัย **ห้ามเดา** — เว้นว่างให้คนกรอก · MAT เติมเฉพาะที่ชี้ได้แน่ (ตรงใบที่เปิดอยู่ / มีใบเดียว) */

/** แถวนี้ "เกี่ยว QA" ไหม (แจ้ง/รอปล่อย) — อ่านจาก snapshot ของแถว · แถวก่อน 07/12 = ไม่ */
export const dtIsQaRelated = (d) => d?.qa_policy_snap === 'notify' || d?.qa_policy_snap === 'hold';

/**
 * ช่องที่เติมให้ในฟอร์มงานเสียเมื่อกด "ส่งของสงสัยเข้าถังเหลือง" จากแถวดาวไทม์
 * คืนเฉพาะ 3 ช่องที่เติม — ผู้เรียกเอาไปทับฟอร์มว่างของตัวเอง (ช่องพาร์ทลูกยังเป็นของ `defectPart.js`)
 * @param {object} d          แถว downtime
 * @param {string[]} openMatNos MAT ของใบผลิตที่ยังเปิดในกะนี้
 * @param {string} [typeLabel]  ชื่อประเภทดาวไทม์ที่จะเขียนในรายละเอียด (ผู้เรียกส่ง `dtBucketName(d)`)
 */
export function suspectDefectPrefill(d, openMatNos = [], typeLabel = '') {
  const mats = (openMatNos || []).filter(Boolean);
  const mat = d?.mat_no && mats.includes(d.mat_no) ? d.mat_no : (mats.length === 1 ? mats[0] : '');
  const desc = [`ของสงสัยจากดาวไทม์${typeLabel ? ` ${typeLabel}` : ''}`, d?.machine_no ? `เครื่อง ${d.machine_no}` : '', d?.description || '']
    .filter(Boolean).join(' · ');
  return { mat_no: mat, qty_suspect: '', description: desc };
}

/* ══ ⏰ เฟส 4 (07/12) — แจ้ง QA ซ้ำเมื่อรอปล่อยนาน ══════════════════════════════════
   คำตัดสิน user 07/12: **ทุก 30 นาที สูงสุด 3 ครั้ง** (30/60/90 นาทีนับจาก started_at)
   ตัวส่งจริง = edge `downtime-qa-hold-scan` (DR · cron ทุก 5 นาที) — ค่าคงที่ชุดเดียวกับไฟล์นี้ (มีเทสคุม) */
export const QA_RENOTIFY_EVERY_MIN = 30;
export const QA_RENOTIFY_MAX = 3;

/** ครบรอบแจ้งซ้ำครั้งถัดไปหรือยัง — `count` = แจ้งซ้ำไปแล้วกี่ครั้ง · `nowMs` ต้องส่ง (เทสตรึงเวลา) */
export function qaRenotifyDue(d, nowMs) {
  if (qaHoldState(d) !== 'waiting') return false;
  const n = Number(d?.qa_renotify_count) || 0;
  if (n >= QA_RENOTIFY_MAX) return false;
  const st = d?.started_at ? Date.parse(d.started_at) : NaN;
  if (!Number.isFinite(st) || !Number.isFinite(nowMs)) return false;
  if (nowMs - st < (n + 1) * QA_RENOTIFY_EVERY_MIN * 60000) return false;
  const last = d?.qa_renotified_at ? Date.parse(d.qa_renotified_at) : NaN;   // ห่างจากครั้งก่อน ≥ 30 นาที
  return !(Number.isFinite(last) && nowMs - last < QA_RENOTIFY_EVERY_MIN * 60000);
}
