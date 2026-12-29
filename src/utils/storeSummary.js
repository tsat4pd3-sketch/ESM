/* 📋 ตัวเลขหน้า Store › ภาพรวม › สรุป (30/12) — ฟังก์ชันล้วน ไม่ยิง DB ไม่อ่านนาฬิกาเอง
   3 การ์ดแบ่งตาม "ใครต้องลงมือ" · 1 ใบ/1 ยอดอยู่ได้แถวเดียว ห้ามนับซ้ำข้ามแถว
   · ใบ: ขั้นจาก `stepAt` ชุดเดียวกับตาราง Step ของแท็บ รับเข้า/จ่ายออก
   · ของจะขาด: รหัสเคสจากวิว v_store_abnormal — A = ต่ำกว่า MIN · C รอบส่งเลยเวลา/E สั่งซื้อค้าง นับที่ใบแล้ว
     · F ไลน์ใช้แล้วยังไม่ลงจ่าย = คิวเดียวกับ v_line_issue_gaps · เคสอื่น (เช่น D รับไม่ครบ) = แถว "เคสอื่น" ขึ้นเมื่อมี
   · `bad` = คิวที่อ่านไม่ได้ ⇒ แถวที่พึ่งคิวนั้น `n: null` (ห้ามเป็น 0) */
import { inSlips, inUnit, outSlips, roundRows, slipBad, stepAt, unitOfMat } from './storeSlips.js';

const pair = (r) => `${r.line_name}|${r.mat_no}`;
const uniq = (list) => [...new Map(list.map(r => [pair(r), r])).values()];

export function storeSummary(d, now, { unit = '', lineOk = () => true, staleOf, bad = [], roundWord = 'รอบ' } = {}) {
  const broken = (...ks) => ks.some(k => bad.includes(k));
  const mine = (list) => (list || []).filter(r => lineOk(r.line_name) && (!unit || unitOfMat(r.mat_no) === unit));
  const ins = inSlips({ receipts: d.receipts, lots: d.lots, buys: d.buys, plating: d.plating }, now, staleOf ? { staleOf } : undefined).filter(x => inUnit(x, unit));
  /* งานที่อยู่ร้านชุบนับฝั่งรับเข้าอย่างเดียว (ใบเดียวอยู่ทั้ง 2 ทิศ) */
  const outs = outSlips({ wips: d.wips, raws: d.raws, lots: d.lots, rounds: roundRows(d.rounds, d.sent, d.workDate, now, undefined, roundWord) }, now).filter(x => inUnit(x, unit));
  const slips = (key, label, list, isBroken, link, to, unitWord = 'ใบ') => {
    const late = list.filter(slipBad).length, mins = list.map(x => x.min).filter(m => m != null);
    return { key, label, link, to, unit: unitWord, n: isBroken ? null : list.length, bad: late > 0, oldest: mins.length ? Math.max(...mins) : null, notes: late ? [['ค้างนาน', late]] : [] };
  };
  const out = broken('wips', 'raws', 'rounds', 'sent');
  const low = uniq(mine(d.short).filter(r => r.code === 'A')), other = mine(d.short).filter(r => !['A', 'C', 'E', 'F'].includes(r.code));
  const asked = new Set((d.buys || []).filter(b => b.status === 'pending' || b.status === 'ordered').map(b => b.mat_no));
  const gaps = uniq(mine(d.gaps)), gapKeys = new Set(gaps.map(pair)), overdue = gaps.filter(r => r.overdue).length;
  const neg = uniq(mine(d.neg)).filter(r => !gapKeys.has(pair(r)));
  const lowAsked = low.filter(r => asked.has(r.mat_no)).length;
  return [
    { key: 'store', title: 'สโตร์ต้องทำ', sub: 'งานที่คนสโตร์ลงมือได้ตอนนี้', rows: [
      slips('prep', 'เตรียมของ', outs.filter(x => stepAt(x) === 0), out, 'จ่ายออก', { tab: 'out', step: 'prep' }),
      slips('send', 'ส่งของถึงไลน์', outs.filter(x => stepAt(x) === 1), out, 'จ่ายออก', { tab: 'out', step: 'send' }),
      slips('in', 'นับและรับเข้า', ins.filter(x => stepAt(x) === 2), broken('extras'), 'รับเข้า', { tab: 'in', step: 'count' }),
    ] },
    { key: 'wait', title: 'รอฝ่ายอื่น', sub: 'สโตร์ตามได้ แต่คนอื่นต้องกด', rows: [
      slips('order', 'รอจัดซื้อสั่งของ', ins.filter(x => stepAt(x) === 0), broken('buys'), 'รับเข้า', { tab: 'in', step: 'order' }, 'พาร์ท'),
      slips('arrive', 'รอของมา (ผู้ขาย ไลน์ ร้านชุบ)', ins.filter(x => stepAt(x) === 1), broken('buys', 'lots', 'extras'), 'รับเข้า', { tab: 'in', step: 'wait' }, 'รายการ'),
      slips('take', 'ส่งถึงไลน์แล้ว รอไลน์กดรับ', outs.filter(x => stepAt(x) === 2), out, 'จ่ายออก', { tab: 'out', step: 'take' }),
    ] },
    { key: 'stock', title: 'ยอดสต๊อกที่ต้องดู', sub: 'นับพาร์ทละครั้งต่อไลน์ ไม่ซ้ำกันข้ามแถว', rows: [
      { key: 'low', label: 'ต่ำกว่า MIN', unit: 'รายการ', n: broken('short') ? null : low.length, bad: true, link: 'ของจะขาด', to: { tab: 'stock', fn: 'short' },
        notes: broken('buys') ? [] : [['มีใบขอซื้อแล้ว', lowAsked]] },
      { key: 'gap', label: 'ไลน์ใช้แล้ว สโตร์ยังไม่ลงจ่าย', unit: 'รายการ', n: broken('gaps') ? null : gaps.length, bad: true, link: 'ตรวจสอบ', to: { tab: 'check', fn: 'gap' }, notes: overdue ? [['เกิน 1 กะ', overdue]] : [] },
      { key: 'neg', label: 'ยอดติดลบจากสาเหตุอื่น', unit: 'รายการ', n: broken('neg', 'gaps') ? null : neg.length, bad: true, link: 'ยอดคงเหลือ', to: { tab: 'stock' }, notes: [['ยอดในระบบน้อยกว่าของที่ใช้จริง', null]] },
      ...(other.length ? [{ key: 'other', label: 'เคสอื่นที่ต้องเฝ้าระวัง', unit: 'รายการ', n: other.length, bad: true, link: 'ของจะขาด', to: { tab: 'stock', fn: 'short' }, notes: [['เช่น ไลน์รับของไม่ครบ', null]] }] : []),
    ] },
  ];
}
