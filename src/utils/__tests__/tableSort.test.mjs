/* 🔤 เรียง/ค้นหาตารางแบบ ui-standard §5 (24/12) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NO_SORT, matchesSearch, nextSort, sortRows } from '../tableSort.js';

const rows = [{ n: 'D-10', q: 10 }, { n: '', q: null }, { n: 'D-9', q: 9 }, { n: 'D-100', q: 100 }];
const get = { n: r => r.n, q: r => r.q };
const ns = (key, dir) => sortRows(rows, { key, dir }, get).map(r => r.n);

test('กดซ้ำ: ขึ้น → ลง → ลำดับเดิม · กดคอลัมน์อื่น = เริ่มขึ้นใหม่', () => {
  const a = nextSort(NO_SORT, 'n'); assert.deepEqual(a, { key: 'n', dir: 1 });
  const z = nextSort(a, 'n'); assert.deepEqual(z, { key: 'n', dir: -1 });
  assert.deepEqual(nextSort(z, 'n'), NO_SORT);
  assert.deepEqual(nextSort(z, 'q'), { key: 'q', dir: 1 });
  assert.equal(sortRows(rows, NO_SORT, get), rows);
});

test('เรียงตามค่าจริง และค่าว่างอยู่ท้ายทั้งสองทิศ', () => {
  for (const k of ['n', 'q']) {
    assert.deepEqual(ns(k, 1), ['D-9', 'D-10', 'D-100', '']);
    assert.deepEqual(ns(k, -1), ['D-100', 'D-10', 'D-9', '']);
  }
});

test('ค้นหา: ไม่สนตัวพิมพ์ · ข้ามช่องว่าง · ไม่พิมพ์ = ผ่านทุกแถว', () => {
  assert.ok(matchesSearch(' d-9 ', ['D-9', null]));
  assert.ok(matchesSearch('', []));
  assert.ok(!matchesSearch('null', [null, undefined, '']));
  assert.ok(matchesSearch('12', [12]));
});

test('ค้นหา: หลายคำ = ต้องเจอทุกคำ คนละคอลัมน์ก็ได้', () => {
  assert.ok(matchesSearch('line a รอซ่อม', ['LINE A ( 800 Ton )', 'รอซ่อม']));
  assert.ok(matchesSearch('รอซ่อม  800', ['LINE A ( 800 Ton )', 'รอซ่อม']));
  assert.ok(!matchesSearch('line a รอซ่อม', ['LINE A ( 800 Ton )', 'พร้อมใช้']));
});
