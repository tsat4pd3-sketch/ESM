import { useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase, supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import { fetchAllPages } from '../utils/fetchByIds';
import { useLiveBoard } from '../utils/useLiveBoard';
import { scopedLineNames } from '../utils/sectionScope';
import useProductionLines from '../utils/useProductionLines';
import useOpenSlipExtras from '../utils/useOpenSlipExtras';
import { ageText } from '../utils/stockReceipts';
import { storeSummary } from '../utils/storeSummary';
import { getWorkDate } from '../utils/workDate';
import { mergeParams } from '../utils/useTabParam';
import EmptyState from './EmptyState';
import FilterBar from './FilterBar';
import { tr } from '../utils/i18n';

/* 📋 Store › ภาพรวม › สรุป (30/12 · user "ดำเนินการ") — หน้าสรุปมีแต่ตัวเลข ไม่มีตาราง ไม่มีปุ่มทำรายการ
   แบ่งตามคนที่ต้องลงมือ: สโตร์ทำเองได้ตอนนี้ · รอฝ่ายอื่น · ยอดสต๊อกที่ต้องดู · กดแถว = ไปแท็บที่ทำงานนั้นได้
   · ตัวเลขคิดที่ `utils/storeSummary.js` จากใบชุดเดียวกับตาราง รับเข้า/จ่ายออก · ของจะขาด = วิว `v_store_abnormal`
   · อ่านคิวไหนไม่ได้ = แถวนั้นขึ้น "—" พร้อมบอกชื่อคิว (อ่านไม่ได้ ≠ ไม่มี) */
const NO = [];

export default function StoreTodayBoard({ unit = '', banner = null }) {
  const { role, lineId, sections, scopeIdx } = useContext(UserContext);
  const navigate = useNavigate();
  const lines = useProductionLines();
  const extras = useOpenSlipExtras('both');
  const [d, setD] = useState(null);
  /* เวลาเดินเอง — รอบส่ง/ใบที่เพิ่งเลยกำหนดต้องแดงโดยไม่ต้องรอข้อมูลใหม่ */
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60000); return () => clearInterval(t); }, []);

  const load = useCallback(async () => {
    const workDate = getWorkDate();
    const [lots, raws, wips, buys, short, neg, gaps, rounds, sent] = await Promise.all([
      fetchAllPages(() => supabaseDR.from('child_lot_requests').select('id, child_mat_no, part_name, lot_qty, source_line, status, created_at').in('status', ['pending', 'producing'])),
      fetchAllPages(() => supabaseDR.from('raw_withdrawal_requests').select('id, raw_mat_no, part_name, qty, status, picked_at, delivered_at, received_at, lot_request_id, created_at')
        .or('status.eq.pending,and(status.eq.issued,picked_at.not.is.null,received_at.is.null)')),
      fetchAllPages(() => supabase.from('wip_replenish_requests').select('id, mat_no, part_name, point_name, request_qty, uom, line_name, status, requested_at').in('status', ['pending', 'preparing', 'delivered'])),
      fetchAllPages(() => supabaseDR.from('v_purchase_open_summary').select('*'), { orderBy: ['mat_no', 'status'] }),
      fetchAllPages(() => supabaseDR.from('v_store_abnormal').select('kind, code, line_name, mat_no').eq('kind', 'shortage'), { orderBy: ['code', 'mat_no', 'line_name'] }),
      fetchAllPages(() => supabaseDR.from('line_stock_summary').select('line_name, mat_no, qty_on_hand').lt('qty_on_hand', 0), { orderBy: ['line_name', 'mat_no'] }),
      fetchAllPages(() => supabaseDR.from('v_line_issue_gaps').select('line_name, mat_no, overdue'), { orderBy: ['line_name', 'mat_no'] }),
      fetchAllPages(() => supabaseDR.from('kanban_delivery_rounds').select('*').eq('is_active', true)),
      fetchAllPages(() => supabaseDR.from('kanban_deliveries').select('id, line_name, shift, round_no, received_status').eq('work_date', workDate)),
    ]);
    const named = { lots: ['ใบล็อต', lots], raws: ['ใบเบิกวัตถุดิบ', raws], wips: ['ใบเบิก-ส่งเข้าไลน์', wips], buys: ['จัดซื้อ', buys], short: ['ของจะขาด', short], neg: ['ยอดคงเหลือ', neg],
      gaps: ['ใช้แล้วยังไม่ลงจ่าย', gaps], rounds: ['รอบส่ง', rounds], sent: ['รอบส่ง', sent] };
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

  const cards = useMemo(() => (d ? storeSummary({ ...d, receipts: extras.receipts, plating: extras.plating }, now, {
    unit, lineOk, staleOf: extras.staleOf, bad: [...d.bad, ...(extras.error ? ['extras'] : [])], roundWord: tr('รอบ') }) : null),
  [d, extras.receipts, extras.plating, extras.loaded, extras.error, unit, lineOk, now]);   // eslint-disable-line react-hooks/exhaustive-deps

  const go = ({ tab, fn = null, step = '' }) => navigate(`/line-stock?${mergeParams(mergeParams('', { un: unit }), { tab, fn })}`,
    step ? { state: { storeFocus: { store: 'all', q: '', step, at: Date.now() } } } : undefined);
  const noteOf = (r) => [...(r.notes || []).map(([k, n]) => (n == null ? tr(k) : `${tr(k)} ${n.toLocaleString()}`)), r.oldest != null ? `${tr('เก่าสุด')} ${ageText(r.oldest)}` : ''].filter(Boolean).join(' · ');

  return (
    <div>
      <FilterBar noClear />
      {banner}
      {(d?.err || extras.error) && <div style={{ marginBottom: 10 }}><EmptyState kind="error" error={[d?.err, extras.error].filter(Boolean).join(' · ')} onRetry={load} /></div>}
      {!cards || (!extras.loaded && !extras.error) ? <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 14, alignItems: 'start' }}>
          {cards.map(c => (
            <section key={c.key} aria-label={tr(c.title)} style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: '14px 18px 4px' }}>
              <div style={{ fontSize: 16, fontWeight: 800 }}>{tr(c.title)}</div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 10 }}>{tr(c.sub)}</div>
              {c.rows.map(r => (
                <button key={r.key} type="button" data-sum={r.key} onClick={() => go(r.to)}
                  style={{ display: 'flex', width: '100%', alignItems: 'center', gap: 12, padding: '12px 0', background: 'none', border: 0, borderTop: '1px solid var(--border)', color: 'inherit', textAlign: 'left', fontFamily: 'var(--font-body)', cursor: 'pointer' }}>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <b style={{ display: 'block', fontSize: 14 }}>{tr(r.label)}</b>
                    <span style={{ fontSize: 12, color: 'var(--muted)' }}>{r.n == null ? tr('อ่านข้อมูลไม่ได้') : r.n === 0 ? tr('ไม่มีค้าง') : noteOf(r)}</span>
                  </span>
                  <span style={{ textAlign: 'right', flexShrink: 0 }}>
                    <b style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.2, fontVariantNumeric: 'tabular-nums', color: r.bad && r.n > 0 ? 'var(--red)' : 'var(--text)' }}>{r.n == null ? '—' : r.n.toLocaleString()}</b>
                    {' '}<span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr(r.unit)}</span>
                    <span style={{ display: 'block', fontSize: 12, fontWeight: 700, color: 'var(--accent)' }}>{tr(r.link)} ›</span>
                  </span>
                </button>
              ))}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
