/* 👥 สิทธิ์กิจกรรมจากการแต่งตั้งทีมประจำปี (26/12) — กติกา + คู่กับไฟล์ฐาน */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { KEY_ACT, NO_APPOINT, appointedFor } from '../appointments.js';

const lv = (o = {}) => ({ committee: false, lead: [], auditor: false, ...o });
const ap = (acts, o = {}) => ({ ...NO_APPOINT, acts, ...o });

test('ได้รับแต่งตั้งระดับไหนก็เปิดหน้ากิจกรรมนั้นได้ กิจกรรมอื่นไม่ได้', () => {
  const m = ap({ act02: lv() });
  assert.equal(appointedFor(m, 'page:/activity-5s'), true);
  assert.equal(appointedFor(m, 'page:/activity-lean'), false);
  assert.equal(appointedFor(NO_APPOINT, 'page:/activity-5s'), false);
  assert.equal(appointedFor(m, 'page:/users'), false);
});
test('เฉพาะคณะกรรมการได้คีย์จัดการ · ไม่ข้ามกิจกรรม · ไม่ได้คีย์เห็นชื่อผู้แจ้ง/คีย์ลบ', () => {
  const c = ap({ act02: lv({ committee: true }) });
  assert.equal(appointedFor(c, 'act_5s:manage'), true);
  assert.equal(appointedFor(c, 'act_smf:manage'), false);
  assert.equal(appointedFor(c, 'act_5s:reporter_view'), false);
  assert.equal(appointedFor(c, 'products:manage'), false);
  for (const x of [{ lead: ['pr'] }, { auditor: true }, {}]) assert.equal(appointedFor(ap({ act02: lv(x) }), 'act_5s:manage'), false);
});
test('KYT = Safety: แต่งตั้งใน Safety เห็น KYT · คนในทีม KYT เห็นเฉพาะ KYT', () => {
  assert.equal(appointedFor(ap({ act11: lv({ committee: true }) }), 'act_kyt:manage'), true);
  const k = ap({}, { kyt: true, kyt_lead: [1] });
  assert.equal(appointedFor(k, 'page:/activity-kyt'), true);
  assert.equal(appointedFor(k, 'page:/activity-safety'), false);
  assert.equal(appointedFor(k, 'act_kyt:manage'), false);
});
test('แผนที่คีย์ ↔ กิจกรรม ตรงกับ has_perm ในไฟล์ฐาน', () => {
  const sql = readFileSync(new URL('../../../supabase/migrations/20261226c_act_appointed_rights_main.sql', import.meta.url), 'utf8');
  const got = Object.fromEntries([...sql.matchAll(/when '(act_\w+)'\s+then public\.act_is_committee\('(act\d+)'\)/g)].map(m => [m[1], m[2]]));
  assert.deepEqual(got, KEY_ACT);
});
test('ของใช้ร่วมทุกกิจกรรมต้องไม่ถาม act_5s:manage ตรงๆ (คณะกรรมการ 5S จะเห็นปุ่มของกิจกรรมอื่น)', () => {
  for (const f of ['pages/Activity.jsx', 'pages/LogisticStrategy.jsx', 'pages/activityCfo/ActivityCfo.jsx', 'pages/activitySmf/ActivitySmf.jsx', 'utils/useActivityPage.jsx', 'components/StrategyBook.jsx'])
    assert.doesNotMatch(readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8'), /canSeeded\('act_5s', 'manage'/, f);
});
