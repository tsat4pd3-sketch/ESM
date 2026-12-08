import assert from 'node:assert/strict';
import { detailTab } from '../navSubItems.js';

const a = detailTab({ key: 'S401', label: 'S401 · พื้นที่สโตร์ภายใน SUZUKI,GWM,GM' });
assert.equal(a.label, 'S401');
assert.equal(a.title, 'S401 · พื้นที่สโตร์ภายใน SUZUKI,GWM,GM');
assert.equal(a.key, 'S401');
// มีไอคอนนำหน้า (slocGroupTitle)
assert.equal(detailTab({ key: 'S403', label: '🏬 S403 · พื้นที่สโตร์ก่อนชุบ' }).label, 'S403');
// ไม่มีรหัสนำ = ป้ายเดิม
assert.equal(detailTab({ key: 'x', label: 'ส่วนงาน PD1' }).label, 'ส่วนงาน PD1');
// หน้าส่ง short/hint เอง
const c = detailTab({ key: 1, label: 'ยาว', short: 'สั้น', hint: 'คำอธิบาย' });
assert.deepEqual(c, { key: '1', label: 'สั้น', title: 'คำอธิบาย' });
console.log('detailTab ok');
