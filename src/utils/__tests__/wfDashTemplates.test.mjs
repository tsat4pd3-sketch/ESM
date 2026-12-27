// 🧩 22/12 แม่แบบตอนสร้างแดชบอร์ด + ค้นในหน้ารายการ (user: หน้ารายการไม่ user friendly)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DASH_TEMPLATES, draftFromTemplate, matchDash, templateOf } from '../wfDashTemplates.js';
import { customError, chartsFor, isHorizontal, stackModeOf } from '../wfDashCustom.js';
import { cardSpan } from '../wfDashLayout.js';

const EMPTY = { id: null, name: '', description: '', cards: [], share_roles: [], share_sections: [], share_users: [], settings: {} };

test('มี 4 แม่แบบตามที่ user เลือก + เปล่า', () => {
  assert.deepEqual(DASH_TEMPLATES.map(t => t.key), ['blank', 'prod', 'wf', 'sensor', 'quality']);
  assert.equal(templateOf('xx').key, 'blank');
});

test('ทุกการ์ดในแม่แบบใช้ได้จริง (ค่าที่ตั้งไม่ถูกแก้ทิ้งตอน normalize) · เซนเซอร์ต้องให้คนเลือกชนิดเอง', () => {
  for (const t of DASH_TEMPLATES) {
    const cards = t.build();
    const ids = new Set(cards.map(c => c.id));
    assert.equal(ids.size, cards.length, `${t.key}: id ซ้ำ`);
    for (const c of cards) {
      assert.equal(c.type, 'custom');
      assert.ok(chartsFor(c).includes(c.chart), `${t.key}/${c.title}: รูปกราฟ ${c.chart} ใช้ไม่ได้`);
      assert.ok(c.title, 'มีชื่อการ์ด');
      assert.ok(cardSpan(c) >= 4 && cardSpan(c) <= 12);
      const err = customError(c);
      if (t.key === 'sensor') assert.match(err || '', /ชนิดข้อมูล/, 'เซนเซอร์: ไม่เดาชนิดข้อมูล');
      else assert.equal(err, null, `${t.key}/${c.title}: ${err}`);
    }
  }
});

test('ตรงกับที่บอก user: ตัวชี้วัด/การแบ่ง/รูปแบบของแต่ละแม่แบบ', () => {
  const sig = (k) => templateOf(k).build().map(c => `${c.src}:${c.dim}${c.dim2 ? '+' + c.dim2 : ''}:${c.measure}:${c.chart}`);
  assert.deepEqual(sig('prod'), ['session:none:oee:kpi', 'session:line:oee:table', 'session:time:produced:bar', 'downtime:dt_type:dt_min:pareto']);
  assert.deepEqual(templateOf('prod').build()[1].cols, ['oee_a', 'oee_p', 'oee_q']);
  assert.deepEqual(sig('wf'), ['wf_open:none:wf_open_n:kpi', 'wf:none:wf_lead_med:kpi', 'wf_open:none:wf_wait_max:kpi',
    'wf_open:wf_person:wf_open_n:bar', 'wf_open:wf_step:wf_open_n:bar', 'wf_open:wf_doc:wf_wait_max:table']);
  assert.ok(templateOf('wf').build().slice(3, 5).every(isHorizontal), 'ค้างที่ใคร/ขั้นไหน = แท่งนอน');
  assert.deepEqual(sig('sensor'), ['sensor_live:point:s_last:gauge', 'sensor_live:s_time+point:s_avg:line']);
  assert.deepEqual(sig('quality'), ['defect:none:ng_qty:kpi', 'defect:defect_type:ng_qty:pareto', 'defect:line+shift:ng_qty:bar']);
  assert.equal(stackModeOf(templateOf('quality').build()[2]), 'pct');
});

test('draftFromTemplate: ร่างใหม่ ยังไม่แชร์ใคร · เปล่า = ชื่อว่าง · สร้าง 2 ครั้ง id การ์ดไม่ซ้ำ', () => {
  const d = draftFromTemplate('prod', EMPTY);
  assert.equal(d.id, null);
  assert.equal(d.name, 'ภาพรวมการผลิต');
  assert.deepEqual(d.share_roles, []);
  assert.equal(d.cards.length, 4);
  assert.deepEqual(draftFromTemplate('blank', EMPTY), EMPTY);
  const d2 = draftFromTemplate('prod', EMPTY);
  assert.ok(d.cards.every(c => !d2.cards.some(x => x.id === c.id)));
});

test('matchDash: ชื่อ/คำอธิบาย/ผู้สร้าง/ชื่อการ์ด · ไม่สนตัวพิมพ์ · หลายคำต้องเจอทุกคำ · ค่าว่าง = ทุกอัน', () => {
  const d = { name: 'Machine Parameter HDF01', description: 'อุณหภูมิ', created_by_name: 'สมชาย', cards: [{ title: 'Vibration MD1' }, {}] };
  assert.equal(matchDash(d, ''), true);
  assert.equal(matchDash(d, 'hdf01'), true);
  assert.equal(matchDash(d, 'อุณหภูมิ'), true);
  assert.equal(matchDash(d, 'สมชาย'), true);
  assert.equal(matchDash(d, 'vibration'), true);
  assert.equal(matchDash(d, 'hdf01 สมชาย'), true);
  assert.equal(matchDash(d, 'hdf01 สมหญิง'), false);
  assert.equal(matchDash({ name: 'x', cards: null }, 'x'), true);
});
