/* ══ 🕘 Store Usage › History (06/12 คำสั่ง user "ประวัติการเบิกจ่าย") ══
   ส่วน (?sec=):
     txns  ความเคลื่อนไหว — ledger `su_txns` (รับเข้า · สโตร์จ่าย · บันทึกใช้ · ตรวจนับ) ราย CC / ทั้งโรงงาน · ตามเดือน
     docs  ใบที่จบแล้ว   — ใบจอง + ใบขอเบิก สถานะ จ่ายของแล้ว / ตีกลับ ของเดือนนั้น
   อ่านอย่างเดียว · เพดาน 1000 แถว/คิวรี ⇒ บอกบนจอเมื่อชนเพดาน (ห้ามตัดเงียบ) */
import { useEffect, useMemo, useState } from 'react';
import SortTable from '../../components/SortTable';
import { supabase } from '../../supabaseClient';
import KpiTile from '../../components/KpiTile';
import FilterBar from '../../components/FilterBar';
import { ALL } from '../../utils/filterLabels';
import { addMonthsKey } from '../../utils/storeUsage';
import { tr } from '../../utils/i18n';
import { th, td as suTd, muted, fmt, fmtTs, Notice as Note, DocChip, ItemTds } from './suUi';
import TableBox from '../../components/TableBox';

const LIMIT = 1000;
/* สไตล์/ตัวจัดรูป/ชิป = ./suUi.jsx (08/12 · ห้ามประกาศซ้ำ) · ตารางประวัติจัดชิดบน */
const td = { ...suTd, verticalAlign: 'top' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const signed = (n) => (Number(n) > 0 ? `+${fmt(n)}` : fmt(n));

const TXN_KIND = {
  receive: 'สโตร์รับเข้า', issue: 'สโตร์จ่ายเข้าแผนก', use: 'แผนกบันทึกใช้', count_store: 'ปรับสต๊อกสโตร์', count_cc: 'ปรับสต๊อกหน่วยงาน',
  short: 'รับขาด (หักออกจากหน่วยงาน)', short_back: 'ของที่ขาดคืนสโตร์',
};
/** ช่วงเวลาของเดือน (ไทย) เป็น timestamptz — ขอบเขตเดือนตามเวลาไทย ไม่ใช่ UTC */
const monthRange = (m) => [`${m}-01T00:00:00+07:00`, `${addMonthsKey(m, 1)}-01T00:00:00+07:00`];

export function TxnHistory({ cc, month, tick, q, onLoaded, plain }) {
  const [state, setState] = useState({ key: null, rows: [], err: '' });
  const [kind, setKind] = useState('');
  const key = `${cc}|${month}`;
  useEffect(() => {
    let alive = true;
    const [from, to] = monthRange(month);
    let qy = supabase.from('su_txns')
      .select('id, kind, cost_center, store_delta, cc_delta, store_bal, cc_bal, unit_price, value, ref_kind, note, by_name, created_at, su_items(mat_no, name, uom)')
      .gte('created_at', from).lt('created_at', to).order('created_at', { ascending: false }).limit(LIMIT);
    if (cc) qy = qy.eq('cost_center', cc);
    qy.then(({ data, error }) => {
      if (!alive) return;
      setState({ key, rows: error ? [] : (data || []), err: error ? error.message : '' });
      onLoaded?.(error?.message);
    });
    return () => { alive = false; };
  }, [key, cc, month, tick, onLoaded]);
  const loading = state.key !== key;
  const all = loading ? [] : state.rows;
  const n = q.trim().toLowerCase();
  const rows = useMemo(() => all.filter(r => (!kind || r.kind === kind)
    && (!n || `${r.su_items?.name} ${r.su_items?.mat_no} ${r.cost_center || ''} ${r.by_name || ''}`.toLowerCase().includes(n))), [all, kind, n]);
  const issued = all.filter(r => r.kind === 'issue');
  const issueValue = issued.reduce((t, r) => t + (Number(r.value) || 0), 0);
  const noPrice = issued.filter(r => r.value == null).length;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      {state.err && <Note tone="bad">{tr('โหลดประวัติไม่สำเร็จ:')} {state.err}</Note>}
      {!loading && all.length >= LIMIT && <Note tone="warn">{`${tr('แสดง')} ${LIMIT} ${tr('รายการล่าสุดของเดือน — เลือก Cost Center เพื่อดูให้ครบ')}`}</Note>}
      {!plain && <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
        <KpiTile label={tr('ความเคลื่อนไหว')} value={loading ? null : all.length} unit={tr('รายการ')} note={cc ? `CC ${cc}` : tr('ทุก Cost Center')} />
        <KpiTile label={tr('สโตร์จ่ายเข้าแผนก')} value={loading ? null : issued.length} unit={tr('ครั้ง')} note=" " />
        <KpiTile label={tr('มูลค่าที่จ่าย (ตัดเข้า CC)')} value={loading ? null : fmt(issueValue, 0)} unit={tr('บาท')} note={noPrice ? `${noPrice} ${tr('ครั้งไม่มีราคา (ไม่นับ)')}` : ' '} tone={noPrice ? 'warn' : undefined} />
        <KpiTile label={tr('บันทึกใช้')} value={loading ? null : all.filter(r => r.kind === 'use').length} unit={tr('ครั้ง')} note=" " />
      </div>}
      {/* ตัวกรองชนิด = <FilterBar bare> (08/12 · เดิม select ใน div เปล่ายืดเต็มแถว 1514px) */}
      <FilterBar bare style={{ marginBottom: 0 }} onClear={kind ? () => setKind('') : undefined}>
        <select value={kind} onChange={e => setKind(e.target.value)} aria-label={tr('ชนิด')}>
          <option value="">{ALL.kind}</option>
          {Object.entries(TXN_KIND).map(([k, l]) => <option key={k} value={k}>{tr(l)}</option>)}
        </select>
        <span style={muted}>{loading ? tr('กำลังโหลด…') : `${rows.length} ${tr('รายการ')}${rows.length < all.length ? ` (${tr('ตัวกรองซ่อน')} ${all.length - rows.length})` : ''}`}</span>
      </FilterBar>
      {!loading && !rows.length ? <div style={muted}>{tr('ไม่มีความเคลื่อนไหวในเดือนนี้')}</div> : (
        <TableBox>
          <SortTable className="m-cards tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>{tr('เวลา')}</th><th style={th}>{tr('ชนิด')}</th><th style={th}>{tr('วัสดุ')}</th><th className="mat-col" style={th}>MAT</th><th className="mat-col" style={th}>{tr('หน่วย')}</th><th style={th}>Cost Center</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('สโตร์ ±')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('แผนก ±')}</th>
              <th style={{ ...th, textAlign: 'right' }}>{tr('มูลค่า')}</th><th style={th}>{tr('โดย')}</th><th style={th}>{tr('หมายเหตุ')}</th>
            </tr></thead>
            <tbody>{rows.map(r => (
              <tr key={r.id}>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtTs(r.created_at)}</td>
                <td style={td}>{tr(TXN_KIND[r.kind] || r.kind)}{r.ref_kind ? <div style={{ ...muted, fontSize: 11 }}>{r.ref_kind === 'booking' ? tr('ตามใบจอง') : tr('ตามใบขอเบิก')}</div> : null}</td>
                <ItemTds it={r.su_items} unit={r.su_items?.uom || ''} />
                <td style={td}>{r.cost_center || '—'}</td>
                <td style={num}>{Number(r.store_delta) ? signed(r.store_delta) : '—'}</td>
                <td style={num}>{Number(r.cc_delta) ? signed(r.cc_delta) : '—'}</td>
                <td style={num}>{r.kind === 'issue' ? fmt(r.value, 0) : '—'}</td>
                <td style={td}>{r.by_name || '—'}</td>
                <td style={{ ...td, ...muted }}>{r.note || ''}</td>
              </tr>))}</tbody>
          </SortTable>
        </TableBox>
      )}
    </div>
  );
}

export function DocHistory({ cc, month, tick, q, onLoaded }) {
  const [state, setState] = useState({ key: null, rows: [], err: '' });
  const key = `${cc}|${month}`;
  useEffect(() => {
    let alive = true;
    const [from, to] = monthRange(month);
    let b = supabase.from('su_bookings').select('id, cost_center, month, status, created_by_name, reject_reason, updated_at')
      .eq('month', month).in('status', ['issued', 'rejected']).limit(LIMIT);
    let r = supabase.from('su_requests').select('id, cost_center, status, reason, created_by_name, reject_reason, updated_at')
      .in('status', ['issued', 'rejected']).gte('updated_at', from).lt('updated_at', to).limit(LIMIT);
    if (cc) { b = b.eq('cost_center', cc); r = r.eq('cost_center', cc); }
    Promise.all([b, r]).then(([bb, rr]) => {
      if (!alive) return;
      const err = bb.error?.message || rr.error?.message || '';
      const rows = [
        ...(bb.data || []).map(x => ({ ...x, doc: 'booking' })),
        ...(rr.data || []).map(x => ({ ...x, doc: 'request' })),
      ].sort((x, y) => String(y.updated_at).localeCompare(String(x.updated_at)));
      setState({ key, rows, err });
      onLoaded?.(err || undefined);
    });
    return () => { alive = false; };
  }, [key, cc, month, tick, onLoaded]);
  const loading = state.key !== key;
  const n = q.trim().toLowerCase();
  const rows = (loading ? [] : state.rows).filter(r => !n || `${r.cost_center} ${r.created_by_name || ''} ${r.reason || ''}`.toLowerCase().includes(n));
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      {state.err && <Note tone="bad">{tr('โหลดใบไม่สำเร็จ:')} {state.err}</Note>}
      <div style={muted}>{loading ? tr('กำลังโหลด…') : `${rows.length} ${tr('ใบ')} · ${tr('ใบจอง = ของเดือนที่เลือก · ใบขอเบิก = ที่จบในเดือนที่เลือก')}`}</div>
      {!loading && !rows.length ? <div style={muted}>{tr('ยังไม่มีใบที่จบแล้วในเดือนนี้')}</div> : (
        <TableBox>
          <SortTable className="m-cards tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={th}>{tr('ใบ')}</th><th style={th}>Cost Center</th><th style={th}>{tr('ผู้เปิดใบ')}</th>
              <th style={th}>{tr('สถานะ')}</th><th style={th}>{tr('เหตุผล / ตีกลับเพราะ')}</th><th style={th}>{tr('อัปเดตล่าสุด')}</th>
            </tr></thead>
            <tbody>{rows.map(r => (
              <tr key={`${r.doc}-${r.id}`}>
                <td style={td}>{r.doc === 'booking' ? `${tr('ใบจอง')} ${r.month}` : tr('ใบขอเบิก')}</td>
                <td style={{ ...td, fontWeight: 600 }}>{r.cost_center}</td>
                <td style={td}>{r.created_by_name || '—'}</td>
                <td style={td}><DocChip st={r.status} /></td>
                <td style={{ ...td, ...muted }}>{r.status === 'rejected' ? (r.reject_reason || '—') : (r.reason || '—')}</td>
                <td style={{ ...td, whiteSpace: 'nowrap' }}>{fmtTs(r.updated_at)}</td>
              </tr>))}</tbody>
          </SortTable>
        </TableBox>
      )}
    </div>
  );
}
