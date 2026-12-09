import test from 'node:test';
import assert from 'node:assert/strict';
import { makeGroupOf, groupList } from '../customerGroups.js';

const customers = [
  { code: 'FTM', name: 'FTM', customer_group: 'FORD' },
  { code: 'ARGEN', name: 'Argen', aliases: ['ARG.'], customer_group: 'FORD ARGENTINA' },
  { code: 'TSPK', name: 'TSPK', customer_group: 'ในเครือ TSG' },
  { code: 'ACS', name: 'ACS', customer_group: null },   // ชื่อพาร์ทที่หลุดเข้าทะเบียน = ไม่เข้ากลุ่ม
];
const shipTos = [{ code: 'GBL9A', customer_name: 'FTM' }, { code: 'ZZZ', customer_name: 'ไม่มีในทะเบียน' }];

test('customerGroups: ชื่อ · alias · รหัส ship-to → กลุ่ม · ไม่รู้ = null', () => {
  const g = makeGroupOf(customers, shipTos);
  assert.equal(g('ftm'), 'FORD');
  assert.equal(g('GBL9A'), 'FORD');          // ship-to → ชื่อลูกค้า → กลุ่ม
  assert.equal(g('arg.'), 'FORD ARGENTINA');  // alias
  assert.equal(g('ACS'), null);
  assert.equal(g('ZZZ'), null);
  assert.equal(g(''), null);
});

test('customerGroups: รายชื่อกลุ่มไม่ซ้ำ ตามลำดับทะเบียน', () => {
  assert.deepEqual(groupList(customers), ['FORD', 'FORD ARGENTINA', 'ในเครือ TSG']);
});
