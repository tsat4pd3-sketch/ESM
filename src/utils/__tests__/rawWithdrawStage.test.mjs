import assert from 'node:assert/strict';
import { rawStage, rawStoreOpen, rawAsRequest, rawGatePayload } from '../rawWithdrawStage.js';

assert.equal(rawStage({ status: 'pending' }), 'pending');
assert.equal(rawStage({ status: 'cancelled' }), 'cancelled');
// ใบเก่า: issued ไม่มี picked_at = จบแล้ว
assert.equal(rawStage({ status: 'issued' }), 'done');
assert.equal(rawStage({ status: 'issued', picked_at: 't' }), 'preparing');
assert.equal(rawStage({ status: 'issued', picked_at: 't', delivered_at: 't' }), 'delivered');
assert.equal(rawStage({ status: 'issued', picked_at: 't', delivered_at: 't', received_at: 't' }), 'done');

assert.equal(rawStoreOpen({ status: 'pending' }), true);
assert.equal(rawStoreOpen({ status: 'issued', picked_at: 't' }), true);
assert.equal(rawStoreOpen({ status: 'issued', picked_at: 't', delivered_at: 't' }), false);

const q = rawAsRequest({ id: 'a', raw_mat_no: '50012345', qty: 40, part_name: 'COIL' }, { source_line: 'Line 61' });
assert.equal(q.mat_no, '50012345');
assert.equal(q.request_qty, 40);
assert.equal(q.line_name, 'Line 61');
assert.equal(q.__kind, 'raw');
assert.equal(rawAsRequest({ raw_mat_no: 'x', qty: 1 }, null).line_name, null);

assert.deepEqual(rawGatePayload({ picked_qty: 5, picked_gate: 'scanned', status: 'x', foo: 1 }), { picked_qty: 5, picked_gate: 'scanned' });
console.log('rawWithdrawStage ok');
