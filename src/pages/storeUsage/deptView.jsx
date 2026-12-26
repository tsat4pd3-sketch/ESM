/* ══ 📊 Store Usage › ภาพรวม ของหน่วยงาน (26/12 · user "Current จะดูตรงไหน … สถานะสั่งซื้อ ของเข้ายัง") ══
   ดูอย่างเดียว: ของที่มี (Current) เทียบ MIN/MAX + ของที่ขอไว้ถึงขั้นไหน · เลือกแถว = แถบขั้นพร้อมวันที่ของแต่ละใบ
   ขั้น/ยอดค้าง = `itemFlow` / `lineSteps` (utils/suFlow.js) — ยึดขั้นที่ช้าที่สุดของรายการ */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import KpiTile from '../../components/KpiTile';
import Segmented from '../../components/Segmented';
import StepFlow from '../../components/StepFlow';
import { fetchAllPages } from '../../utils/fetchByIds';
import { budgetState, stockStatus } from '../../utils/storeUsage';
import { IMPORT_NOTE, itemFlow, lineSteps, LINE_META, dueQty } from '../../utils/suFlow';
import { getWorkDate } from '../../utils/workDate';
import { fmtDate } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { card, td, num, fmt, muted, Chip, StockChip, Notice, ItemLabel, Table, SuBar, Body, Blank, useSuPick } from './suUi';
import { loadCcItems, loadDocs, loadOnOrder, monthStart, hit } from './suData';
import { TxnHistory } from './history';

const day = (v) => (v ? fmtDate(v) : null);
export default function DeptView({ lead, cc, q, tick }) {
  const month = getWorkDate().slice(0, 7);
  const [f, setF] = useState('');
  const [state, setState] = useState({ cc: null, rows: [], err: '' });
  useEffect(() => {
    let alive = true;
    Promise.all([loadCcItems(cc), loadDocs({ cc }), loadOnOrder(), supabase.from('su_budgets').select('amount').eq('cost_center', cc).eq('month', month).maybeSingle(),
      fetchAllPages(() => supabase.from('su_txns').select('id, item_id, kind, cc_delta, note').eq('cost_center', cc).in('kind', ['use', 'count_cc']).gte('created_at', monthStart(month)))]).then(([it, d, oo, bud, tx]) => {
      if (!alive) return;
      /* นับใบที่ยังไม่จบทั้งหมด + ใบจองของเดือนนี้เป็นต้นไปที่รับครบแล้ว */
      const flow = itemFlow(d.docs.filter(x => !x.received_at || (x.kind === 'booking' && x.month >= month)), oo.map);
      const price = new Map(it.rows.map(r => [r.item_id, r.su_items?.unit_price]));
      const used = tx.rows.filter(t => !String(t.note || '').startsWith(IMPORT_NOTE)).reduce((s, t) => s - (Number(t.cc_delta) || 0) * (Number(price.get(t.item_id)) || 0), 0);
      setState({ cc, flow, orders: oo.rows, used, budget: bud.error ? undefined : bud.data?.amount ?? null, err: String(it.error || d.error || oo.error || tx.error || bud.error?.message || ''),
        rows: it.rows.map(r => ({ ...r, it: r.su_items || {}, st: stockStatus({ onHand: r.on_hand, max: r.max_qty, min: r.min_qty }) })).sort((a, b) => String(a.it.name).localeCompare(String(b.it.name), 'th')) });
    });
    return () => { alive = false; };
  }, [cc, month, tick]);
  const ready = state.cc === cc;
  const all = useMemo(() => (ready ? state.rows.map(r => ({ ...r, fl: state.flow[r.item_id] })) : []), [ready, state]);
  const low = (r) => ['short', 'risk', 'wait_pr'].includes(r.st);
  const wait = (r) => (r.fl?.left || 0) > 0;
  const rows = all.filter(r => (!f || (f === 'low' ? low(r) : wait(r))) && hit(q, r.it.name, r.it.mat_no));
  const pick = useSuPick(rows);
  const cur = pick.cur;
  const value = all.reduce((s, r) => s + (Number(r.on_hand) || 0) * (Number(r.it.unit_price) || 0), 0), noPrice = all.filter(r => r.it.unit_price == null).length;
  const bs = budgetState(state.used || 0, state.budget);
  const steps = ({ d, l, key }) => {
    const o = (state.orders || []).filter(x => x.item_id === l.item_id).sort((a, b) => String(b.su_orders.created_at).localeCompare(String(a.su_orders.created_at)))[0];
    const st = lineSteps(key, [day(d.approved_at), day(l.decided_at), day(o?.su_orders.created_at), null, day(d.delivered_at), day(d.received_at)]);
    /* ใบเบิกไม่มีขั้นตรวจ MAX (ลูปเบิก = ผู้เบิก → ผู้จ่าย → ผู้รับ) */
    return (d.kind === 'request' ? st.filter(s => s.n !== 2) : st).map((s, i) => ({ ...s, n: i + 1, note: s.state === 'done' ? s.note : null, label: d.kind === 'request' && i === 0 ? 'ส่งใบเบิกแล้ว' : s.label }));
  };

  return (
    <Body>
      <SuBar lead={lead} onClear={f ? () => setF('') : undefined}>
        <Segmented label={tr('แสดง')} value={f} onChange={setF} options={[{ value: '', label: 'ทุกรายการ' }, { value: 'low', label: 'ใกล้หมด' }, { value: 'wait', label: 'มีของค้างสั่ง' }]} />
      </SuBar>
      {ready && state.err && <Notice tone="bad">{tr('โหลดข้อมูลไม่ครบ:')} {state.err}</Notice>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
        <KpiTile label={tr('ใกล้หมด')} value={ready ? all.filter(low).length : null} unit={tr('รายการ')} note={`${tr('จากทั้งหมด')} ${all.length}`} tone={all.some(low) ? 'bad' : undefined} onClick={() => setF('low')} />
        <KpiTile label={tr('มีของค้างสั่ง')} value={ready ? all.filter(wait).length : null} unit={tr('รายการ')} note={tr('ขอไว้แล้วยังได้รับไม่ครบ')} onClick={() => setF('wait')} />
        <KpiTile label={tr('มูลค่าของที่มี')} value={ready ? fmt(value, 0) : null} unit={tr('บาท')} note={noPrice ? `${noPrice} ${tr('รายการยังไม่มีราคา')}` : ' '} />
        <KpiTile label={tr('ใช้ไปเดือนนี้')} value={ready ? fmt(state.used, 0) : null} unit={tr('บาท')} tone={bs.state === 'over' ? 'bad' : bs.state === 'near' ? 'warn' : undefined}
          note={state.budget === undefined ? tr('อ่านงบไม่สำเร็จ') : bs.state === 'no_budget' ? tr('ยังไม่ได้ตั้งงบเดือนนี้') : `${tr('งบ')} ${fmt(state.budget, 0)} · ${Math.round(bs.pct * 100)}%`} />
      </div>
      {!ready ? <Blank>{tr('กำลังโหลด…')}</Blank> : !rows.length ? !state.err && <Blank>{all.length ? tr('ไม่พบรายการ') : tr('หน่วยงานนี้ยังไม่มีรายการ — เพิ่มที่ คลัง › MAX/MIN + งบ')}</Blank> : (
        <Table cols={['รายการ', 'Current', 'MIN', 'MAX', 'สต็อก', 'สถานะสั่งซื้อ', 'ขอไว้', 'ได้รับแล้ว', 'ค้าง']} maxHeight={cur ? 380 : undefined}>
          {rows.map(r => { const m = LINE_META[r.fl?.key]; return (
            <tr key={r.id} {...pick.row(r)}><td style={td}><ItemLabel it={r.it} sub={r.it.uom} /></td><td style={{ ...num, fontWeight: 800 }}>{fmt(r.on_hand)}</td><td style={num}>{fmt(r.min_qty)}</td><td style={num}>{fmt(r.max_qty)}</td>
              <td style={{ ...td, textAlign: 'center' }}><StockChip st={r.st} /></td><td style={{ ...td, textAlign: 'center' }}>{m ? <Chip tone={m.tone}>{tr(m.label)}</Chip> : <span style={muted}>—</span>}</td>
              <td style={num}>{r.fl ? fmt(r.fl.want) : '—'}</td><td style={num}>{r.fl ? fmt(r.fl.got) : '—'}</td><td style={{ ...num, fontWeight: 700 }}>{r.fl ? fmt(r.fl.left) : '—'}</td></tr>); })}
        </Table>)}
      {cur && (
        <div style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 14 }}>
          <b>{cur.it.name}</b>
          {!cur.fl ? <span style={muted}>{tr('ยังไม่มีใบเบิกหรือใบจองของรายการนี้')}</span> : cur.fl.rows.map(x => (
            <div key={x.l.id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 }}>
              <span style={{ fontSize: 13 }}><b>{x.d.doc_no}</b> · {x.d.kind === 'booking' ? `${tr('จองรอบ')} ${x.d.month}` : tr('ใบเบิก')} · {tr('ขอ')} {fmt(x.l.qty)}{x.l.decision === 'reduced' ? ` · ${tr('ได้')} ${fmt(dueQty('booking', x.l))}` : ''} · {tr('รับแล้ว')} {fmt(x.l.received_qty)}{x.l.confirm_note ? ` · ${x.l.confirm_note}` : ''}</span>
              <StepFlow steps={steps(x)} waiting={LINE_META[x.key]?.wait && tr(LINE_META[x.key].wait)} />
            </div>))}
        </div>)}
      <div style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
        <b style={{ fontSize: 14 }}>{tr('ความเคลื่อนไหวเดือนนี้')}</b>
        <TxnHistory cc={cc} month={month} tick={tick} q={q} plain />
      </div>
    </Body>
  );
}
