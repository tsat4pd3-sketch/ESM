/* 🧭 30/11 (คำสั่ง user "เรียงชื่อเมนูหน้า Setting ให้ตรงกับ Dashboard · ขยายผลไปหน้าอื่นๆ")
   เมนูที่มีทั้ง Dashboard และ Setting (ชื่อเดียวกัน เช่น กลยุทธ์ · แผนงาน · ทีม) ต้องเรียงลำดับเดียวกันทั้ง 2 ฝั่ง
   · เมนูเฉพาะ Setting (พื้นที่ · หัวข้อตรวจ · โครงการ · ค่าตั้งต้น …) แทรกได้ แต่ห้ามทำให้ลำดับของที่ซ้ำสลับกัน */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ACTIVITY_DASH_SECTIONS, ACTIVITY_SETTING_SECTIONS } from '../activityPages.js';
import * as s5 from '../../pages/activity5s/labels.js';
import * as smf from '../../pages/activitySmf/labels.js';
import * as cfo from '../../pages/activityCfo/labels.js';

const sets = {
  'กิจกรรมทั่วไป': [ACTIVITY_DASH_SECTIONS, ACTIVITY_SETTING_SECTIONS],
  '5S': [s5.DASH_SECTIONS, s5.SETTING_SECTIONS],
  'Smart Factory': [smf.DASH_SECTIONS, smf.SETTING_SECTIONS],
  'CFO': [cfo.DASH_SECTIONS, cfo.SETTING_SECTIONS],
};

for (const [name, [dash, setting]] of Object.entries(sets)) {
  test(`${name}: เมนูที่ชื่อตรงกันเรียงลำดับเดียวกัน Dashboard ↔ Setting`, () => {
    const dl = dash.map(s => s.label);
    /* 27/12 หัวข้อ strategy ฝั่ง Setting ที่รวมเกณฑ์ผ่านไว้แถวเดียว ใช้ชื่อ "ตั้งค่ารายปี" = คู่ของ "กลยุทธ์" ฝั่ง Dashboard */
    const sl = setting.map(s => (s.key === 'strategy' && s.label === 'ตั้งค่ารายปี' ? 'กลยุทธ์' : s.label));
    const shared = dl.filter(l => sl.includes(l));
    assert.ok(shared.length >= 3, `${name}: ควรมีอย่างน้อย กลยุทธ์ · แผนงาน · ทีม`);
    assert.deepEqual(sl.filter(l => shared.includes(l)), shared, `${name}: ลำดับ Setting ไม่ตรง Dashboard`);
    assert.equal(sl[0], 'กลยุทธ์', `${name}: Setting ต้องเริ่มที่กลยุทธ์`);
  });
}
