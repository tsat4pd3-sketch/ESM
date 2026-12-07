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
