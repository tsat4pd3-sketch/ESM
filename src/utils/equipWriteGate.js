/* ═══ ใครเพิ่ม/แก้ "เครื่องจักร" ได้ — แยก equipment ออกจาก machine (2026-12-08 · คำสั่ง user) ══════
   user: "ประเภทเครื่องจักร ตอนนี้ใครก็เพิ่มได้และกลายเป็นเพิ่มมั่ว · แยก equip ออกจาก machine
          เฉพาะ admin กับทีมซ่อมบำรุงเท่านั้นที่จะเพิ่มเครื่องจักรของตัวเองได้
          แต่พวก equipment ที่แผนกอื่นเพิ่ม จะไม่สามารถลงไปเครื่องจักรได้"

   🔴 ด่านนี้คุม **ชนิด `machine` เท่านั้น** — `die`/`jig`/`facility` พฤติกรรมเดิมเป๊ะ
      (ทีมแม่พิมพ์/จิ๊ก และแผนกอื่นยังเพิ่มอุปกรณ์ของตัวเองได้เหมือนเดิม ไม่มีใครเสียทางเพิ่มของเดิม)

   🔴🔴 **ด่านนี้เป็นฝั่งจอเท่านั้น ยังไม่ใช่ด่านจริง** — ตาราง `machines` / `machine_types` อยู่ DR
      ซึ่งทุกคำสั่งวิ่งด้วย role `anon` ไม่มี JWT ⇒ RLS เช็คสิทธิ์ไม่ได้เลย (known gap ใน
      CLAUDE.md §Supabase Projects) · policy ของจริงวันนี้คือ `using(true) / check(true)` ต่อ `public`
      จะคุมฝั่ง server จริงต้องผ่าน Edge Function ที่ validate เอง — **ยังไม่ได้ทำ**
      ⇒ ห้ามเขียนที่ไหนว่า "คุมที่ DB แล้ว" และห้ามถอดการเช็คซ้ำในฟังก์ชันที่เขียน DB จริง
      (กฎโปรเจค: ช่องเลือก/ปุ่มที่ซ่อน = ตัวกรองการดู ไม่ใช่ด่าน)

   🔴 ไฟล์นี้ pure — **ห้าม import อะไรเลย** (รับ role / teams / seeded เป็นพารามิเตอร์) ⇒ เทสเรียกตรงได้
   ═══════════════════════════════════════════════════════════════════════════════════════════════ */
/** ชนิดอุปกรณ์ที่ถือว่าเป็น "เครื่องจักร" — ชนิดเดียวที่ด่านนี้คุม */
export const MACHINE_KIND = 'machine';

/** ทีมช่างที่เป็นเจ้าของเครื่องจักร — เพิ่มทีมใหม่แก้ที่นี่ที่เดียว
 *  🔴 ไม่เรียก `teamKeyOf()` จาก `mtnTeams.js` **โดยเจตนา** — ไฟล์นั้น import `supabaseDR`
 *     (ผ่าน `pmTeams.js`) ⇒ ไฟล์นี้จะไม่ pure และเทสเรียกตรงไม่ได้
 *     จึงเทียบเอง 2 ค่า: `key` ที่เก็บจริงวันนี้ (`maintenance`) + `dept_name` เดิมก่อน
 *     migration 20260806_unify_team_encoding (`MTN`) · ทั้งคู่หมายถึงทีมเดียวกัน ไม่ใช่การขยายสิทธิ์ */
export const MACHINE_OWNER_TEAMS = ['maintenance', 'mtn'];

/** คีย์สิทธิ์ใหม่ **ตัวเดียว** (ทะเบียน `permission_catalog` + `role_permissions` ฝั่ง Main)
 *  คุมทั้ง "เพิ่ม/แก้แถวชนิด machine" และ "แก้ทะเบียนประเภทเครื่องจักร" — ทะเบียนประเภทเป็นของเครื่องจักร
 *  🔴 ห้ามแตกเป็น 2 คีย์: ถือคีย์เดียวแต่แก้ทะเบียนไม่ได้ = ตั้งประเภทให้เครื่องที่เพิ่งเพิ่มไม่ได้ */
export const PERM_KIND_MACHINE = { resource: 'machines', action: 'kind_machine' };

const isOwnerTeam = (t) => MACHINE_OWNER_TEAMS.includes(String(t || '').trim().toLowerCase());

/**
 * "คนนี้เพิ่ม/แก้แถวชนิด `machine` ได้ไหม"
 *
 * 🔑 **deploy-safe**: `seeded=false` (คีย์ยังไม่ลงทะเบียน = โค้ดขึ้นก่อน migration) ⇒ คืนค่า `fallback`
 *    = สิทธิ์เดิม (`machines:create`/`edit`) ⇒ ไม่มีใครถูกล็อกออกระหว่างรอ migration
 *    ห้ามสลับเป็น fail-closed ตอนยังไม่ seed — จะล็อกทีมช่างออกจากทะเบียนเครื่องจักรทั้งโรงงาน
 *
 * @param {{ role?: string, teams?: string[], seeded?: boolean, fallback?: boolean,
 *           hasPerm?: boolean }} p
 *   `teams`    = ทีมช่างของคน (`UserContext.mtnTeams`) · `hasPerm` = ถือ `machines:kind_machine` ไหม
 *   `fallback` = สิทธิ์เดิมที่เคยคุมเรื่องนี้ (ใช้เฉพาะตอนยังไม่ seed)
 * @returns {{ ok: boolean, code: 'admin'|'not_seeded'|'ok'|'no_perm'|'wrong_team', text: string }}
 */
export function mayWriteMachineKind({ role = '', teams = [], seeded = false, fallback = false, hasPerm = false } = {}) {
  if (role === 'admin') return { ok: true, code: 'admin', text: '' };
  if (!seeded) {
    return { ok: !!fallback, code: 'not_seeded',
      text: fallback ? '' : 'ไม่มีสิทธิ์แก้ทะเบียนเครื่องจักร' };
  }
  if (!hasPerm) {
    return { ok: false, code: 'no_perm',
      text: 'เพิ่ม/แก้ “เครื่องจักร” ได้เฉพาะแอดมินและทีมซ่อมบำรุง — อุปกรณ์อื่น (จิ๊ก · แม่พิมพ์ · facility) เพิ่มได้ตามเดิม' };
  }
  const list = Array.isArray(teams) ? teams : [];
  if (!list.some(isOwnerTeam)) {
    return { ok: false, code: 'wrong_team',
      text: 'คุณถือสิทธิ์เครื่องจักร แต่ยังไม่ได้ผูกทีมซ่อมบำรุง — ตั้งทีมช่างที่ /add-user ก่อน' };
  }
  return { ok: true, code: 'ok', text: '' };
}

/**
 * "คนนี้แก้ทะเบียน **ประเภทเครื่องจักร** (`machine_types`) ได้ไหม"
 * กติกาเดียวกับข้างบน — ทะเบียนนี้เป็นของเครื่องจักร ไม่ใช่ของทุกแผนก
 */
export function mayManageMachineTypes(p = {}) {
  const v = mayWriteMachineKind(p);
  if (v.ok || v.code !== 'no_perm') return v;
  return { ...v, text: 'แก้ทะเบียนประเภทเครื่องจักรได้เฉพาะแอดมินและทีมซ่อมบำรุง' };
}

/** ชนิดนี้ถูกด่านนี้คุมไหม — ใช้ตัดสินในฟอร์ม/ตอนบันทึก (ห้ามเทียบ `=== 'machine'` เองในหน้า) */
export const kindNeedsMachinePerm = (kind) => String(kind || '').trim() === MACHINE_KIND;
