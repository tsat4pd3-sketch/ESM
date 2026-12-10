/* เทส `utils/equipWriteGate.js` — ใครเพิ่ม/แก้ "เครื่องจักร" ได้ (08/12 · คำสั่ง user)
   โจทย์: เฉพาะ admin + ทีมซ่อมบำรุง · แผนกอื่นเพิ่มอุปกรณ์ได้แต่ลงชนิด machine ไม่ได้
   ⚠️ ไฟล์กฎต้อง pure (ไม่ import อะไรเลย) — เทสนี้ import ตรง ไม่ผ่าน bundler */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  mayWriteMachineKind, mayManageMachineTypes, kindNeedsMachinePerm,
  MACHINE_KIND, MACHINE_OWNER_TEAMS, PERM_KIND_MACHINE,
} from '../equipWriteGate.js';

const SEEDED = { seeded: true };

test('admin ผ่านเสมอ — ไม่ว่าจะ seed คีย์แล้วหรือยัง / มีทีมหรือไม่', () => {
  for (const seeded of [true, false]) {
    const v = mayWriteMachineKind({ role: 'admin', teams: [], seeded, hasPerm: false, fallback: false });
    assert.equal(v.ok, true, `seeded=${seeded}`);
    assert.equal(v.code, 'admin');
  }
});

test('ยังไม่ seed คีย์ = พฤติกรรมเดิม (deploy-safe) — ห้ามล็อกทีมช่างออกระหว่างรอ migration', () => {
  /* โค้ดขึ้นก่อน migration: ทีมช่างที่เคยถือ machines:create/edit ต้องยังทำงานได้ */
  const keep = mayWriteMachineKind({ role: 'supervisor', teams: [], seeded: false, fallback: true });
  assert.equal(keep.ok, true);
  assert.equal(keep.code, 'not_seeded');
  /* คนที่ไม่เคยมีสิทธิ์เดิมก็ยังไม่ได้ — fallback เป็นตัวตัดสิน ไม่ใช่เปิดให้ทุกคน */
  const blocked = mayWriteMachineKind({ role: 'viewer', teams: [], seeded: false, fallback: false });
  assert.equal(blocked.ok, false);
  assert.ok(blocked.text, 'บล็อกแล้วต้องมีข้อความบอกเหตุผล ห้ามเงียบ');
});

test('seed แล้ว: ไม่ถือคีย์ = บล็อก + ข้อความต้องบอกว่าอุปกรณ์ชนิดอื่นยังเพิ่มได้', () => {
  const v = mayWriteMachineKind({ role: 'supervisor', teams: ['production'], ...SEEDED, hasPerm: false, fallback: true });
  assert.equal(v.ok, false);
  assert.equal(v.code, 'no_perm');
  /* 🔴 ข้อความต้องบอกทางออก ไม่ใช่แค่ "ไม่มีสิทธิ์" — หน้างานจะไปยัดเครื่องจักรลงชนิดอื่นแทน */
  assert.match(v.text, /จิ๊ก|แม่พิมพ์|facility/);
  /* fallback=true ต้องไม่ลากให้ผ่านเมื่อ seed แล้ว (fallback ใช้เฉพาะตอนยังไม่ seed) */
  assert.equal(v.ok, false);
});

test('seed แล้ว: ถือคีย์ + อยู่ทีมซ่อมบำรุง = ผ่าน (รับทั้ง key ใหม่และชื่อเดิม)', () => {
  for (const t of ['maintenance', 'MTN', ' Maintenance ']) {
    const v = mayWriteMachineKind({ role: 'mtn', teams: [t], ...SEEDED, hasPerm: true });
    assert.equal(v.ok, true, `teams=${JSON.stringify(t)}`);
    assert.equal(v.code, 'ok');
  }
});

test('seed แล้ว: ถือคีย์แต่ไม่ได้ผูกทีมซ่อมบำรุง = บล็อก + บอกให้ไปตั้งทีม', () => {
  for (const teams of [[], ['jig_maintenance'], ['die_maintenance', 'production'], null, undefined]) {
    const v = mayWriteMachineKind({ role: 'mtn', teams, ...SEEDED, hasPerm: true });
    assert.equal(v.ok, false, `teams=${JSON.stringify(teams)}`);
    assert.equal(v.code, 'wrong_team');
    assert.match(v.text, /ทีม/);
  }
});

test('ทะเบียนประเภทเครื่องจักร = กติกาเดียวกัน แต่ข้อความของตัวเอง', () => {
  const blocked = mayManageMachineTypes({ role: 'supervisor', teams: [], ...SEEDED, hasPerm: false });
  assert.equal(blocked.ok, false);
  assert.match(blocked.text, /ทะเบียนประเภทเครื่องจักร/);
  /* เคสที่ผ่าน / เคสทีมผิด ต้องตอบเหมือน mayWriteMachineKind เป๊ะ (ห้ามมีกฎชุดที่ 2) */
  const ok = mayManageMachineTypes({ role: 'mtn', teams: ['maintenance'], ...SEEDED, hasPerm: true });
  assert.deepEqual(ok, mayWriteMachineKind({ role: 'mtn', teams: ['maintenance'], ...SEEDED, hasPerm: true }));
  const wt = mayManageMachineTypes({ role: 'mtn', teams: ['production'], ...SEEDED, hasPerm: true });
  assert.deepEqual(wt, mayWriteMachineKind({ role: 'mtn', teams: ['production'], ...SEEDED, hasPerm: true }));
});

test('ด่านคุมเฉพาะชนิด machine — die/jig/facility ต้องไม่ถูกคุม', () => {
  assert.equal(kindNeedsMachinePerm('machine'), true);
  assert.equal(kindNeedsMachinePerm(MACHINE_KIND), true);
  for (const k of ['die', 'jig', 'facility']) assert.equal(kindNeedsMachinePerm(k), false, k);
  /* 🔴 ว่าง/null ต้อง **ไม่** เข้าด่าน ตรงนี้ — ตัวเรียกส่ง `kindOf()` มาแล้ว (ว่าง = 'machine')
     ถ้าไฟล์นี้เดาเองด้วย จะกลายเป็น 2 ที่ที่ตีความค่าว่าง แล้ว drift กัน */
  for (const k of ['', null, undefined, ' ']) assert.equal(kindNeedsMachinePerm(k), false, JSON.stringify(k));
});

test('คีย์สิทธิ์ + ทะเบียนทีม ต้องตรงกับที่ migration seed ไว้', () => {
  assert.deepEqual(PERM_KIND_MACHINE, { resource: 'machines', action: 'kind_machine' });
  assert.ok(MACHINE_OWNER_TEAMS.includes('maintenance'));
  /* ทีมแม่พิมพ์/จิ๊กไม่ใช่เจ้าของเครื่องจักร — เผลอเติมเข้ามา = สิทธิ์กว้างกว่าที่ user สั่ง */
  for (const t of ['die_maintenance', 'jig_maintenance', 'production']) {
    assert.equal(MACHINE_OWNER_TEAMS.includes(t), false, t);
  }
});
