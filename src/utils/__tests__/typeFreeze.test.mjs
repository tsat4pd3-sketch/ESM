/* ══ 📸 snapshot ที่ 4 — ตรึงคำตัดสินของทะเบียนประเภทลงรายแถว (01/12) ════════════════════
 *
 * กันคลาสบั๊ก: แก้ `dr_downtime_types` / `dr_defect_types` วันนี้ แล้ว %A/%Q ของกะที่ปิดแล้วขยับ
 * (วัดจริง: ทะเบียน DT 92 แถว แก้ 63 แถวใน 90 วัน · กระทบ downtime ของกะเก่า 3,604 แถว)
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dtCategoryOf, dtPlannedCapOf, exclFromQOf, trialState, isTrialDefect,
  dtPlannedSplit, sessionDowntimeMin, typeFreezePatches,
  DT_FREEZE_COLS, DFT_FREEZE_COLS,
} from '../oee.js';

/* ── ① ตัวอ่าน: ค่าที่ตรึงชนะทะเบียนสด · ว่าง = ถอยไปทะเบียนสด ───────────────────────── */
test('dtCategoryOf — ค่าที่ตรึงชนะทะเบียนสด', () => {
  assert.equal(dtCategoryOf({ dt_category: 'planned', dr_downtime_types: { category: 'unplanned' } }), 'planned');
  assert.equal(dtCategoryOf({ dt_category: 'unplanned', dr_downtime_types: { category: 'planned' } }), 'unplanned');
});

test('dtCategoryOf — ยังไม่ตรึง (null/ว่าง) = ถอยไปทะเบียนสดเป๊ะ', () => {
  assert.equal(dtCategoryOf({ dt_category: null, dr_downtime_types: { category: 'planned' } }), 'planned');
  assert.equal(dtCategoryOf({ dt_category: '',   dr_downtime_types: { category: 'planned' } }), 'planned');
  assert.equal(dtCategoryOf({ dr_downtime_types: { category: 'planned' } }), 'planned');
});

test('dtCategoryOf — ไม่รู้ทั้งคู่ = null (ตอบไม่ได้ ห้ามเดาว่า unplanned)', () => {
  assert.equal(dtCategoryOf({}), null);
  assert.equal(dtCategoryOf(null), null);
  assert.equal(dtCategoryOf({ dr_downtime_types: null }), null);
});

test('dtPlannedCapOf — เพดานที่ตรึงชนะทะเบียน · 0 ใช้ได้ (ไม่ใช่ "ไม่มีเพดาน")', () => {
  assert.equal(dtPlannedCapOf({ dt_planned_cap_min: 30, dr_downtime_types: { planned_cap_min: 99 } }), 30);
  assert.equal(dtPlannedCapOf({ dt_planned_cap_min: 0,  dr_downtime_types: { planned_cap_min: 99 } }), 0);
  assert.equal(dtPlannedCapOf({ dt_planned_cap_min: null, dr_downtime_types: { planned_cap_min: 99 } }), 99);
  assert.equal(dtPlannedCapOf({}), null);
});

/* ── ② %A: แก้ทะเบียนทีหลังแล้วนาทีของกะที่ตรึงไว้ต้องไม่ขยับ ───────────────────────── */
test('dtPlannedSplit — ใบที่ตรึงไว้: แก้หมวด/เพดานในทะเบียนแล้วเลขไม่ขยับ', () => {
  /* ใบเปลี่ยนรุ่น 50 นาที · ตอนปิดกะ: planned เพดาน 30 ⇒ planned 30 / unplanned 20 */
  const frozen = { dt_category: 'planned', dt_planned_cap_min: 30,
    dr_downtime_types: { category: 'unplanned', planned_cap_min: null } };   // ทะเบียนถูกแก้ทีหลัง
  const r = dtPlannedSplit(frozen, 50);
  assert.deepEqual(r, { planned: 30, unplanned: 20, overMin: 20 });

  /* ใบเดียวกันแต่ยังไม่ตรึง = ตามทะเบียนวันนี้ (unplanned ทั้งใบ) — พฤติกรรมเดิมเป๊ะ */
  const live = { dr_downtime_types: { category: 'unplanned', planned_cap_min: null } };
  assert.deepEqual(dtPlannedSplit(live, 50), { planned: 0, unplanned: 50, overMin: 0 });
});

test('sessionDowntimeMin — ชุดใบที่ตรึงแล้ว ให้ผลเท่ากันแม้ทะเบียนเปลี่ยนหมวดทั้งก้อน', () => {
  const mk = (min, frozenCat, liveCat) => ({
    started_at: '2026-11-17T02:00:00.000Z', ended_at: new Date(Date.parse('2026-11-17T02:00:00.000Z') + min * 60000).toISOString(),
    duration_min: min, dt_category: frozenCat, dt_planned_cap_min: null,
    dr_downtime_types: { category: liveCat, planned_cap_min: null },
  });
  /* 3 ใบที่ตอนปิดกะเป็น planned ทั้งหมด — วันนี้ทะเบียนถูกจัดใหม่เป็น unplanned */
  const rows = [mk(20, 'planned', 'unplanned'), mk(10, 'planned', 'unplanned'), mk(15, 'unplanned', 'planned')];
  const got = sessionDowntimeMin({ downtimes: rows });
  assert.equal(got.planned, 30);      // 20 + 10 ตามค่าที่ตรึง
  assert.equal(got.unplanned, 15);
  /* ถ้าถอดค่าที่ตรึงออก (= กะเก่าที่ไม่มี snapshot) เลขพลิกตามทะเบียนวันนี้ — คือสิ่งที่เรากันอยู่ */
  const bare = rows.map(({ dt_category, dt_planned_cap_min, ...r }) => r);
  const now = sessionDowntimeMin({ downtimes: bare });
  assert.equal(now.planned, 15);
  assert.equal(now.unplanned, 30);
});

/* ── ③ %Q: ธงงานทดลอง ───────────────────────────────────────────────────────────── */
test('exclFromQOf — ตรึงแล้วชนะ · null = ไปดูทะเบียนต่อ · ไม่มีทะเบียน = null', () => {
  assert.equal(exclFromQOf({ excl_from_q: true,  dr_defect_types: { excl_from_q: false } }), true);
  assert.equal(exclFromQOf({ excl_from_q: false, dr_defect_types: { excl_from_q: true } }),  false);
  assert.equal(exclFromQOf({ excl_from_q: null,  dr_defect_types: { excl_from_q: true } }),  true);
  assert.equal(exclFromQOf({ dr_defect_types: null }), false);     // ไม่มีประเภทผูกไว้ = ตอบได้ว่าไม่ใช่
  assert.equal(exclFromQOf({ qty_ng: 3 }), null);                  // ไม่ได้ขอทะเบียนมา = ตอบไม่ได้
});

test('trialState — แถวที่ select(*) ได้ excl_from_q=null ห้ามกลายเป็น line เงียบๆ', () => {
  /* คลาสบั๊กที่กันไว้: เดิมเช็ค `!== undefined` ⇒ null (ทุกแถวที่ปิดก่อน 01/12) = "ไม่ทดลอง" */
  assert.equal(trialState({ excl_from_q: null, dr_defect_types: { excl_from_q: true } }), 'trial');
  assert.equal(trialState({ excl_from_q: null }), 'unknown');
  assert.equal(trialState({ excl_from_q: true }), 'trial');
  assert.equal(trialState({ excl_from_q: false }), 'line');
  assert.equal(trialState({ is_trial: true, excl_from_q: false }), 'trial');   // รายใบชนะเสมอ
  assert.equal(trialState({ dr_defect_types: { excl_from_q: false } }), 'line');
  assert.equal(trialState({ dr_defect_types: null }), 'line');
  assert.equal(trialState({}), 'unknown');
});

test('isTrialDefect — ใช้กฎเดียวกับ trialState (ห้ามมี 2 สูตร)', () => {
  assert.equal(isTrialDefect({ excl_from_q: true, dr_defect_types: { excl_from_q: false } }), true);
  assert.equal(isTrialDefect({ excl_from_q: false, dr_defect_types: { excl_from_q: true } }), false);
  assert.equal(isTrialDefect({ dr_defect_types: { excl_from_q: true } }), true);
  assert.equal(isTrialDefect({ is_trial: true }), true);
  assert.equal(isTrialDefect({}), false);
});

/* ── ④ ตัวสร้างแพตช์: ตรึงเฉพาะที่ยังว่าง · ตอบไม่ได้ = ข้าม ───────────────────────── */
test('typeFreezePatches — จัดกลุ่มตามค่าที่จะตรึง + ข้ามแถวที่ตรึงแล้ว', () => {
  const { dt } = typeFreezePatches({ downtimes: [
    { id: 'a', dr_downtime_types: { category: 'planned', planned_cap_min: 30 } },
    { id: 'b', dr_downtime_types: { category: 'planned', planned_cap_min: 30 } },
    { id: 'c', dr_downtime_types: { category: 'unplanned', planned_cap_min: null } },
    { id: 'd', dt_category: 'planned', dr_downtime_types: { category: 'unplanned' } },   // ตรึงแล้ว
  ] });
  assert.equal(dt.length, 2);
  const g30 = dt.find(g => g.patch.dt_planned_cap_min === 30);
  assert.deepEqual(g30.ids, ['a', 'b']);
  assert.deepEqual(g30.patch, { dt_category: 'planned', dt_planned_cap_min: 30 });
  const gUn = dt.find(g => g.patch.dt_category === 'unplanned');
  assert.deepEqual(gUn.ids, ['c']);
  assert.equal(gUn.patch.dt_planned_cap_min, null);
});

test('typeFreezePatches — ตอบไม่ได้ = ข้ามแถว (ห้ามเขียน null ทับ ห้ามเดา)', () => {
  const { dt, dft } = typeFreezePatches({
    downtimes: [
      { id: 'x' },                                              // ไม่ได้ embed ทะเบียนมา
      { id: 'y', dr_downtime_types: { category: null } },        // ทะเบียนไม่ได้ตั้งหมวด
      { id: 'z', dr_downtime_types: { name_th: 'ซ่อม' } },       // ไม่ได้ขอ category มา
      { dr_downtime_types: { category: 'planned' } },            // ไม่มี id
    ],
    defects: [{ id: 'p' }, { id: 'q', dr_defect_types: { name_th: 'รอยบุบ' } }],
  });
  assert.deepEqual(dt, []);
  assert.deepEqual(dft, []);
});

test('typeFreezePatches — ของเสีย: ตรึง true/false · ไม่มีประเภทผูก = false · ตรึงแล้วข้าม', () => {
  const { dft } = typeFreezePatches({ defects: [
    { id: 'a', dr_defect_types: { excl_from_q: true } },
    { id: 'b', dr_defect_types: { excl_from_q: false } },
    { id: 'c', dr_defect_types: null },
    { id: 'd', excl_from_q: false, dr_defect_types: { excl_from_q: true } },   // ตรึงแล้ว
  ] });
  assert.equal(dft.length, 2);
  assert.deepEqual(dft.find(g => g.patch.excl_from_q === true).ids, ['a']);
  assert.deepEqual(dft.find(g => g.patch.excl_from_q === false).ids, ['b', 'c']);
});

/* ── ⑤ คอลัมน์ที่ต้องต่อในคิวรี — ชื่อต้องตรงกับที่ migration สร้าง ───────────────── */
test('คอนสแตนต์ชื่อคอลัมน์ตรงกับ migration 20261201d', () => {
  assert.equal(DT_FREEZE_COLS, 'dt_category, dt_planned_cap_min');
  assert.equal(DFT_FREEZE_COLS, 'excl_from_q');
});
