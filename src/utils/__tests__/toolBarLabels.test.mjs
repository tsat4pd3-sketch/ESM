/* 🔴 10/12 หน้างานแจ้งเช้า: "ปุ่มอัพโหลดหาย" ที่ /customer-demand (อัพไฟล์ e-SMART ไม่ได้)
   ต้นเหตุ: 09/12 ย้ายปุ่มนำเข้าขึ้น Tool Bar + หมวด outbound/inbound เข้า STD_LAYOUT_GROUPS
   ⇒ `iconOnly` ตัดข้อความทิ้ง เหลือ 📥 เปล่า ที่บอกไม่ได้ว่า "นำเข้าอะไร" (มีแค่ title ตอนชี้ค้าง)
   กฎ: ไอคอนล้วนได้เฉพาะปุ่มที่ความหมายตายตัวจากคีย์ · ปุ่มนำเข้า/ส่งออกเจาะจงไฟล์ต้องคงข้อความบนจอคอม */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { toolShowsLabel, FIXED_MEANING } from '../toolBarLabel.js';

test('🔴 ปุ่มนำเข้า/ส่งออก ต้องคงข้อความบนจอคอม แม้หมวดเป็น std (ไอคอน 📥 เปล่า = หน้างานหาไม่เจอ)', () => {
  for (const k of ['import', 'export', 'import-plan', 'fg-sync']) {
    assert.equal(toolShowsLabel(k, true, true), true, `${k} บนจอคอม std ต้องมีข้อความ`);
  }
});

test('ปุ่มที่ความหมายตายตัวจากคีย์ ยังเป็นไอคอนล้วนในหมวด std (ของเดิม ห้ามเปลี่ยน)', () => {
  for (const k of ['refresh', 'search', 'add', 'edit', 'delete']) {
    assert.ok(FIXED_MEANING.has(k), `${k} ต้องอยู่ในชุดความหมายตายตัว`);
    assert.equal(toolShowsLabel(k, true, true), false, `${k} ต้องเป็นไอคอน`);
  }
});

test('📱 มือถือ = ไอคอนล้วนทุกปุ่มเหมือนเดิม (แถวแคบ · ห้ามให้ข้อความดันจนล้น)', () => {
  for (const k of ['import', 'export', 'refresh', 'search']) {
    assert.equal(toolShowsLabel(k, true, false), false, `${k} บนมือถือต้องเป็นไอคอน`);
  }
});

test('หน้าที่ไม่ใช่ std (ไม่ iconOnly) = ข้อความทุกปุ่มเหมือนเดิม', () => {
  for (const k of ['import', 'refresh']) {
    assert.equal(toolShowsLabel(k, false, true), true);
    assert.equal(toolShowsLabel(k, false, false), true);
  }
});
