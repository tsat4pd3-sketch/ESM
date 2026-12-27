/* 🔔 เฟส C ข้อ 20 (22/12 · user "ทำตามที่เสนอ") — แจ้งเตือนการ์ดไม่ถึงเป้า
   ตัดสิน = dashAlertDue (wfDashCustom) · ส่ง = fireDashAlert (ต้อง claim จากฐานได้ก่อน · RPC ล้ม = ไม่ส่ง) */
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { dashAlertDue } from '../wfDashCustom.js';

const STUB_DB = `export const supabase = { rpc() { throw new Error('no db in test'); } }; export const supabaseDR = supabase;`;
const STUB_NOTIFY = `export function notifyEvent() { throw new Error('ต้องส่งผ่าน deps.notify ในเทส'); } export default notifyEvent;`;
let fireDashAlert, _resetDashAlertMemo, DASH_ALERT_EVENT;
before(async () => {
  const { rolldown } = await import('rolldown');
  const bundle = await rolldown({
    input: 'src/utils/wfDashAlert.js',
    plugins: [{
      name: 'stub',
      resolveId(id) { return /supabaseClient$/.test(id) ? '\0db' : /notifyEvent(\.js)?$/.test(id) ? '\0notify' : null; },
      load(id) { return id === '\0db' ? STUB_DB : id === '\0notify' ? STUB_NOTIFY : null; },
    }],
  });
  const out = join(tmpdir(), `wfdashalert-under-test-${process.pid}.mjs`);
  await bundle.write({ format: 'esm', file: out, codeSplitting: false });
  ({ fireDashAlert, _resetDashAlertMemo, DASH_ALERT_EVENT } = await import(pathToFileURL(out).href));
});

const CARD = { id: 'u1', type: 'custom', src: 'session', measure: 'oee', target: '85', better: 'high', alert: true };
const OK = { ready: true, to: '2026-12-22', today: '2026-12-22' };

test('dashAlertDue — แจ้งเมื่อครบทุกข้อเท่านั้น', () => {
  assert.equal(dashAlertDue(CARD, 70, OK), true);                         // ต่ำกว่าเป้า (สูงกว่า = ดี)
  assert.equal(dashAlertDue(CARD, 85, OK), false);                        // เท่าเป้า = ถึงเป้า
  assert.equal(dashAlertDue(CARD, 90, OK), false);
  assert.equal(dashAlertDue({ ...CARD, better: 'low', target: '30' }, 45, OK), true);   // ต่ำกว่า = ดี · 45 เกิน
  assert.equal(dashAlertDue({ ...CARD, better: 'low', target: '30' }, 30, OK), false);
  assert.equal(dashAlertDue({ ...CARD, alert: false }, 70, OK), false);   // ไม่ได้ติ๊ก
  assert.equal(dashAlertDue({ ...CARD, target: '' }, 70, OK), false);     // ไม่ตั้งเป้า
  assert.equal(dashAlertDue({ ...CARD, type: 'oee_line' }, 70, OK), false);   // การ์ดสำเร็จรูป ไม่อยู่ในข้อ 20
  assert.equal(dashAlertDue(CARD, null, OK), false);                      // ไม่มีค่า = ไม่ตัดสิน (ห้ามเดา)
  assert.equal(dashAlertDue(CARD, 70, { ...OK, ready: false }), false);   // ยังโหลดไม่จบ/มี error
  assert.equal(dashAlertDue(CARD, 70, { ...OK, to: '2026-12-21' }), false);   // ดูย้อนหลัง ไม่รวมวันนี้
  assert.equal(dashAlertDue(CARD, 70, { ...OK, to: '2026-12-31' }), true);    // ช่วงเลยวันนี้ไป = รวมวันนี้
  assert.equal(dashAlertDue(CARD, 70, { ...OK, today: '' }), false);
});

const DASH = '11111111-1111-1111-1111-111111111111';
const OWNER = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const MSG = { dashId: DASH, cardId: 'u1', day: '2026-12-22', value: 70, target: 85, owner: OWNER, title: 't', lines: ['a'], link: `/workflows?tab=dash&dash=${DASH}` };

test('fireDashAlert — claim ได้ = ส่งครั้งเดียว · จอเดิมไม่ถาม RPC ซ้ำในวันเดียว', async () => {
  _resetDashAlertMemo();
  const calls = []; const sent = [];
  const deps = { rpc: async (n, a) => { calls.push([n, a]); return { data: true, error: null }; }, notify: (p) => sent.push(p) };
  assert.equal(await fireDashAlert(MSG, deps), 'sent');
  assert.equal(await fireDashAlert(MSG, deps), 'skip');
  assert.equal(calls.length, 1);
  assert.deepEqual(calls[0], ['wf_dash_alert_claim', { p_dash: DASH, p_card: 'u1', p_day: '2026-12-22', p_value: 70, p_target: 85 }]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].event, DASH_ALERT_EVENT);
  assert.deepEqual(sent[0].extra_user_ids, [OWNER]);
  assert.equal(sent[0].ref_id, DASH);
  assert.equal(sent[0].link, `/workflows?tab=dash&dash=${DASH}`);
  /* วันใหม่ = ถามใหม่ */
  assert.equal(await fireDashAlert({ ...MSG, day: '2026-12-23' }, deps), 'sent');
  assert.equal(sent.length, 2);
});

test('fireDashAlert — จออื่น claim ไปแล้ว / RPC ล้ม / ข้อมูลไม่พอ = ไม่ส่ง', async () => {
  _resetDashAlertMemo();
  const sent = [];
  const notify = (p) => sent.push(p);
  assert.equal(await fireDashAlert(MSG, { rpc: async () => ({ data: false, error: null }), notify }), 'dup');
  _resetDashAlertMemo();
  assert.equal(await fireDashAlert(MSG, { rpc: async () => ({ data: null, error: { message: 'function not found' } }), notify }), 'error');
  _resetDashAlertMemo();
  assert.equal(await fireDashAlert(MSG, { rpc: async () => { throw new Error('net'); }, notify }), 'error');
  _resetDashAlertMemo();
  assert.equal(await fireDashAlert({ ...MSG, dashId: 'wdb-1' }, { rpc: async () => ({ data: true }), notify }), 'skip');   // id ไม่ใช่ uuid
  assert.equal(await fireDashAlert({ ...MSG, day: '' }, { rpc: async () => ({ data: true }), notify }), 'skip');
  assert.equal(sent.length, 0);
  /* เจ้าของไม่ใช่ uuid = ไม่แนบ extra_user_ids (edge ตัดเองอยู่แล้ว แต่ไม่ส่งของเสียไป) */
  _resetDashAlertMemo();
  assert.equal(await fireDashAlert({ ...MSG, owner: 'audit-user' }, { rpc: async () => ({ data: true }), notify }), 'sent');
  assert.equal(sent[0].extra_user_ids, undefined);
});
