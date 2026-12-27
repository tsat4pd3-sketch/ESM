/* ทีม PM อย่างเดียว (PD TECH · ไม่รับ MO · 2026-12-22 · คำสั่ง user "เฉพาะคนที่ติ๊ก")
   จำลองช่างผลิตที่ติ๊ก 2 ทีม: production (AM · รับ MO) + pd_tech (PM อย่างเดียว) */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isMoKey, dropNonMoKeys, pmTeamKeysForUser } from '../pmOnlyTeams.js';
import { actorSideOf } from '../mtnStepPerm.js';

const MO = ['jig_maintenance', 'die_maintenance', 'maintenance', 'production'];
const isAm = (k) => k === 'production';

test('ทีมรับ MO = ชุด MTN_TEAMS เท่านั้น', () => {
  assert.equal(isMoKey('production', MO), true);
  assert.equal(isMoKey('pd_tech', MO), false);
  assert.equal(isMoKey('', MO), false);
});

test('ฝั่ง PM: คนที่ติ๊ก pd_tech ได้ทีมนี้เพิ่ม · คนที่ไม่ติ๊กเหมือนเดิมเป๊ะ', () => {
  assert.deepEqual(pmTeamKeysForUser(['production', 'pd_tech'], ['production'], MO), ['production', 'pd_tech']);
  assert.deepEqual(pmTeamKeysForUser(['production'], ['production'], MO), ['production']);
  assert.deepEqual(pmTeamKeysForUser(['maintenance'], ['maintenance'], MO), ['maintenance']);
  assert.deepEqual(pmTeamKeysForUser([], [], MO), [], 'ไม่ผูกทีม = ว่างเหมือนเดิม (canWriteTeam ไม่บล็อก)');
});

test('ฝั่ง MO: ตัด pd_tech ออก ลำดับเดิม', () => {
  assert.deepEqual(dropNonMoKeys(['production', 'pd_tech'], (v) => v, MO), ['production']);
  assert.deepEqual(dropNonMoKeys(['pd_tech'], (v) => v, MO), []);
  assert.deepEqual(dropNonMoKeys(['maintenance', 'jig_maintenance'], (v) => v, MO), ['maintenance', 'jig_maintenance']);
});

test('🔴 ช่างผลิตที่ติ๊ก PD TECH ยังเป็นฝั่ง "both" ในใบซ่อม (ไม่เปลี่ยนเป็น mtn)', () => {
  const raw = ['production', 'pd_tech'];
  // ถ้าไม่ตัด = ระบบมองเป็นฝั่งช่าง — นี่คือสิ่งที่ต้องกันไว้
  assert.equal(actorSideOf({ mtnTeams: raw, role: 'supervisor', isAm }), 'mtn');
  assert.equal(actorSideOf({ mtnTeams: dropNonMoKeys(raw, (v) => v, MO), role: 'supervisor', isAm }), 'both');
  // คนที่ไม่ติ๊ก = เหมือนเดิม
  assert.equal(actorSideOf({ mtnTeams: dropNonMoKeys(['production'], (v) => v, MO), role: 'leader', isAm }), 'both');
});
