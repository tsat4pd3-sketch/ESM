import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import { fetchAllPages } from '../utils/fetchByIds';
import { useLiveBoard } from '../utils/useLiveBoard';
import { scopedLineNames } from '../utils/sectionScope';
import useProductionLines from '../utils/useProductionLines';
import useOpenSlipExtras from '../utils/useOpenSlipExtras';
import { bySlipOrder, inSlips, inUnit, outSlips, roundRows, slipDone, unitOfMat } from '../utils/storeSlips';
import { getWorkDate } from '../utils/workDate';
import { mergeParams } from '../utils/useTabParam';
import EmptyState from './EmptyState';
import FilterBar from './FilterBar';
import SearchInput from './SearchInput';
import StoreSlipTable from './StoreSlipTable';
import { tr } from '../utils/i18n';

/* 📋 Store › ภาพรวม › งานค้างวันนี้ (27/12 · user "เข้าตาเลย") — ดูอย่างเดียว ไม่มีปุ่มทำรายการ
   รวมใบของทุกสโตร์ + ของจะขาด + ยอดติดลบ ไว้จอเดียว · กดแถว = พาไปแท็บที่ทำงานนั้นได้ (กรองพาร์ทให้)
   · แถวใบ = `storeSlips.js` ชุดเดียวกับตาราง "ทุกใบ" ⇒ ตัวเลขตรงกับแท็บ รับเข้า/จ่ายออก
   · ของจะขาด = วิว `v_store_abnormal` ตัวเดียวกับหน้า "ของจะขาด" (ห้ามคิดเงื่อนไขเอง) */
const LIMIT = 200;
const NO = [];

export default function StoreTodayBoard({ unit = '', banner = null }) {
  const { role, lineId, sections, scopeIdx } = useContext(UserContext);
  const navigate = useNavigate();
  const lines = useProductionLines();
  const extras = useOpenSlipExtras('both');
  const [d, setD] = useState(null);
  const [show, setShow] = useState('');
  const [q, setQ] = useState('');
  /* เวลาเดินเอง — รอบส่ง/ใบที่เพิ่งเลยกำหนดต้องแดงโดยไม่ต้องรอข้อมูลใหม่ */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);

  const load = useCallback(async () => {
    const workDate = getWorkDate();
    const [lots, raws, wips, buys, short, neg, rounds, sent] = await Promise.all([
      fetchAllPages(() => supabaseDR.from('child_lot_requests').select('id, child_mat_no, part_name, lot_qty, source_line, status, created_at').in('status', ['pending', 'producing'])),
      fetchAllPages(() => supabaseDR.from('raw_withdrawal_requests').select('id, raw_mat_no, part_name, qty, status, picked_at, delivered_at, received_at, lot_request_id, created_at')
        .or('status.eq.pending,and(status.eq.issued,picked_at.not.is.null,received_at.is.null)')),
      fetchAllPages(() => supabase.from('wip_replenish_requests').select('id, mat_no, part_name, point_name, request_qty, uom, line_name, status, requested_at').in('status', ['pending', 'preparing'])),
      fetchAllPages(() => supabaseDR.from('v_purchase_open_summary').select('*'), { orderBy: ['mat_no', 'status'] }),
      fetchAllPages(() => supabaseDR.from('v_store_abnormal').select('kind, code, title, line_name, mat_no, part_name, sev').eq('kind', 'shortage'), { orderBy: ['code', 'mat_no', 'line_name'] }),
      fetchAllPages(() => supabaseDR.from('line_stock_summary').select('line_name, mat_no, part_name, qty_on_hand').lt('qty_on_hand', 0), { orderBy: ['line_name', 'mat_no'] }),
      fetchAllPages(() => supabaseDR.from('kanban_delivery_rounds').select('*').eq('is_active', true)),
      fetchAllPages(() => supabaseDR.from('kanban_deliveries').select('id, line_name, shift, round_no, received_status').eq('work_date', workDate)),
    ]);
    const named = { lots: ['ใบล็อต', lots], raws: ['ใบเบิกวัตถุดิบ', raws], wips: ['ใบเบิก-ส่งเข้าไลน์', wips], buys: ['จัดซื้อ', buys], short: ['ของจะขาด', short], neg: ['ยอดคงเหลือ', neg], rounds: ['รอบส่ง', rounds], sent: ['รอบส่ง', sent] };
    /* คิวที่ล้ม = บอกชื่อบนจอ และตัวเลขของกลุ่มนั้นขึ้น "—" (อ่านไม่ได้ ≠ ไม่มี) */
    const bad = Object.entries(named).filter(([, [, r]]) => r.error || r.truncated);
    setD({ ...Object.fromEntries(Object.entries(named).map(([k, [, r]]) => [k, r.rows])), bad: bad.map(([k]) => k), err: bad.map(([, [n, r]]) => `${tr(n)}: ${r.error || tr('เกินเพดานที่โหลดได้')}`).join(' · '), workDate });
    setNow(Date.now());
  }, []);
  useLiveBoard(load, { tables: ['child_lot_requests', 'raw_withdrawal_requests', 'line_stock_transactions'], mainTables: ['wip_replenish_requests'], topic: 'store-today' });

  /* ขอบเขตไลน์ของบัญชี (กติกาเดียวกับหน้า "ของจะขาด") — คลังกลางผ่านเสมอ */
  const lineOk = useMemo(() => {
    const names = scopedLineNames({ role, lineId, sections: sections || NO, lines: lines || NO, scopeIdx });
    if (!names) return () => true;
    const mine = new Set(names), all = new Set((lines || NO).map(l => l.name));
    return (ln) => !ln || !all.has(ln) || mine.has(ln);
  }, [role, lineId, sections, lines, scopeIdx]);

  const broken = (...ks) => !d || ks.some(k => d.bad.includes(k));
  const rows = useMemo(() => {
    if (!d) return NO;
    const open = (list, go, dirLabel) => list.filter(x => !slipDone(x)).map(x => ({ ...x, go, dirLabel }));
    const flat = (list, go, dirLabel, kindLabel, statusOf, qtyOf) => list.filter(r => lineOk(r.line_name)).map((r, i) => ({
      key: `${go}:${i}:${r.line_name}|${r.mat_no}`, kindLabel, go, dirLabel, mat: r.mat_no || '', name: r.part_name || '', unit: unitOfMat(r.mat_no), qty: qtyOf(r), place: r.line_name, at: null, min: null, late: false, status: statusOf(r), tone: 'red' }));
    return [
      ...open(inSlips({ receipts: extras.receipts, lots: d.lots, buys: d.buys, plating: extras.plating }, now, { staleOf: extras.staleOf }), 'in', 'รับเข้า'),
      /* งานที่อยู่ร้านชุบนับฝั่งรับเข้าอย่างเดียว (ส่งไปแล้ว เหลือรับกลับ) — ใส่ 2 ฝั่ง = ใบเดียวขึ้น 2 แถว */
      ...open(outSlips({ wips: d.wips, raws: d.raws, lots: d.lots, rounds: broken('rounds', 'sent') ? NO : roundRows(d.rounds, d.sent, d.workDate, now, undefined, tr('รอบ')).filter(r => !r.sent) }, now), 'out', 'จ่ายออก'),
      ...flat(d.short, 'short', 'ของจะขาด', 'เตือนสต๊อก', r => r.title, () => null),
      ...flat(d.neg, 'neg', 'ยอดไม่ตรง', 'ยอดคงเหลือ', () => 'ยอดติดลบ', r => r.qty_on_hand),
    ].filter(x => inUnit(x, unit)).sort(bySlipOrder);
  }, [d, extras.receipts, extras.plating, unit, lineOk, now]);   // eslint-disable-line react-hooks/exhaustive-deps

  const n = (k) => rows.filter(r => r.go === k).length;
  const tiles = [
    { key: 'in', label: 'รอรับเข้า', unit: 'ใบ', value: broken('lots', 'buys') || !extras.loaded || extras.error ? null : n('in') },
    { key: 'out', label: 'รอจ่ายออก', unit: 'ใบ', value: broken('wips', 'raws', 'rounds', 'sent') || !extras.loaded || extras.error ? null : n('out') },
    { key: 'short', label: 'ของจะขาด', unit: 'รายการ', value: broken('short') ? null : n('short'), bad: true },
    { key: 'neg', label: 'ยอดไม่ตรง (ติดลบ)', unit: 'รายการ', value: broken('neg') ? null : n('neg'), bad: true },
  ];
  const text = q.trim().toLowerCase();
  const shown = rows.filter(r => (!show || r.go === show) && (!text || [r.mat, r.name, r.place].some(v => String(v || '').toLowerCase().includes(text))));

  const go = (r) => {
    const base = mergeParams('', { un: unit });
    if (r.go === 'short') { navigate(`/line-stock?${mergeParams(base, { fn: 'short' })}`); return; }
    if (r.go === 'neg') { navigate(`/line-stock?${mergeParams(base, { tab: 'stock' })}`, { state: { stockQ: r.mat } }); return; }
    const own = { receipt: 'receipts', plating: 'plating', plating_in: 'plating_in' }[r.kind];
    navigate(`/line-stock?${mergeParams(base, { tab: r.go })}`, { state: { storeFocus: { store: own || 'all', q: r.mat || r.name, at: Date.now() } } });
  };

  return (
    <div>
      <FilterBar onClear={show || q ? () => { setShow(''); setQ(''); } : undefined}>
        <SearchInput value={q} onChange={setQ} fields={tr('รหัส / ชื่อพาร์ท / ไลน์')} grow={false} toToolBar />
      </FilterBar>
      {banner}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 14 }}>
        {tiles.map(t => (
          <button key={t.key} type="button" aria-pressed={show === t.key} onClick={() => setShow(s => (s === t.key ? '' : t.key))}
            style={{ textAlign: 'left', cursor: 'pointer', padding: '10px 14px', borderRadius: 'var(--r-md)', fontFamily: 'var(--font-body)',
              background: show === t.key ? 'var(--core-pick)' : 'var(--card-surf)', border: `1px solid ${show === t.key ? 'var(--accent)' : 'var(--border)'}` }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)' }}>{tr(t.label)}</div>
            <div style={{ fontSize: 24, fontWeight: 800, fontVariantNumeric: 'tabular-nums', color: t.bad && t.value > 0 ? 'var(--red)' : 'var(--text)' }}>
              {t.value == null ? '—' : t.value.toLocaleString()} <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)' }}>{tr(t.unit)}</span>
            </div>
          </button>
        ))}
      </div>
      {(d?.err || extras.error) && <div style={{ marginBottom: 10 }}><EmptyState kind="error" error={[d?.err, extras.error].filter(Boolean).join(' · ')} onRetry={load} /></div>}
      {!d ? <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : shown.length === 0 ? <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{text || show ? tr('ไม่มีรายการที่ตรงกับตัวกรอง') : d.err || extras.error ? '' : tr('ไม่มีงานค้าง')}</div>
          : (<>
            <StoreSlipTable dir rows={shown} limit={LIMIT} place="ไลน์ / ร้าน"
              rowProps={r => ({ className: 'row-pick', tabIndex: 0, onClick: () => go(r), onKeyDown: e => { if (e.key === 'Enter') go(r); } })} />
            {shown.length > LIMIT && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>{tr('แสดงใบที่ต้องทำก่อน')} {LIMIT} {tr('จาก')} {shown.length.toLocaleString()} {tr('รายการ')}</div>}
          </>)}
    </div>
  );
}
