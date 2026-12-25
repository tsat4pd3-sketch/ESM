/* ══ 📤 Store Usage › จ่ายของ (25/12 · คำสั่ง user) ══
   ใบจองที่มีรายการผ่านแล้ว + ใบเบิกด่วนที่หัวหน้าอนุมัติ และยังจ่ายไม่ครบ (ทุกรอบ) + ใบที่จ่ายครบล่าสุด
   · เลือกแถว → เพิ่ม = จ่ายของ (ขาดบางรายการ = จ่ายที่มีก่อน ที่เหลือค้างจ่าย) · แก้ไข = เลข SAP Reserv. (ใบจอง) · พิมพ์ใบจ่าย
   🔒 ด่านจริง = RPC `su_issue_lines` (จ่ายเกินค้าง/เกินของในสโตร์ไม่ได้) · `su_set_reserv` */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { usePageTools } from '../../components/Page';
import useRowPick from '../../components/RowPick';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import { toast } from '../../components/Toast';
import { checkWrite } from '../../utils/dbWrite';
import { openPlusHistory } from '../../utils/fetchByIds';
import { useCostCentersState } from '../../utils/useCostCenters';
import { dueQty, leftQty, issueNow } from '../../utils/suFlow';
import { printSuDoc } from '../../lib/suPrint';
import { tr } from '../../utils/i18n';
import { card, inp, th, td, num, fmt, fmtTs, Chip, Notice, ItemLabel } from './suUi';
import { BOOK_COLS, REQ_COLS, loadBookingLines, loadRequestLines, loadDocNos, ccLabel, hit } from './suData';

const HIST = 50;
export default function IssueTab({ q, tick, keeper }) {
  const { rows: ccRows } = useCostCentersState();
  const [n, setN] = useState(0);
  const [state, setState] = useState({ rows: null, err: '', wait: 0 });
  const [iss, setIss] = useState(null);    // { d, qty:{ lineId } }
  const [sap, setSap] = useState(null);    // { d, no }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const load = (t, cols) => openPlusHistory(() => supabase.from(t).select(cols).eq('status', 'approved'), () => supabase.from(t).select(cols).eq('status', 'issued'), HIST, 'issued_at');
      const [bk, rq] = await Promise.all([load('su_bookings', BOOK_COLS), load('su_requests', REQ_COLS)]);
      const [bl, rl, wf] = await Promise.all([loadBookingLines(bk.data.map(x => x.id)), loadRequestLines(rq.data.map(x => x.id)), loadDocNos([...bk.data, ...rq.data])]);
      if (!alive) return;
      const by = {};
      for (const l of bl.rows) (by[l.booking_id] ||= []).push(l);
      for (const l of rl.rows) (by[l.request_id] ||= []).push(l);
      const make = (kind) => (d) => {
        const lines = (by[d.id] || []).filter(l => dueQty(kind, l) > 0).sort((a, b) => String(a.su_items?.name).localeCompare(String(b.su_items?.name), 'th'));
        const lefts = lines.filter(l => leftQty(kind, l) > 0);
        return { ...d, kind, lines, no: wf.map[d.wf_instance_id]?.doc_no || '', left: lefts.length, ready: lefts.filter(l => issueNow(kind, l, l.su_items?.store_qty) > 0).length, some: lines.some(l => Number(l.issued_qty) > 0) };
      };
      const all = [...bk.data.map(make('booking')), ...rq.data.map(make('request'))];
      const rows = all.filter(d => d.lines.length)
        .sort((a, b) => (a.status === 'issued') - (b.status === 'issued') || (b.ready > 0) - (a.ready > 0) || String(b.issued_at || b.approved_at || '').localeCompare(String(a.issued_at || a.approved_at || '')));
      setState({ rows, wait: all.filter(d => d.kind === 'booking' && d.status === 'approved' && !d.left).length, err: String(bk.error?.message || rq.error?.message || bl.error || rl.error || wf.error || '') });
    })();
    return () => { alive = false; };
  }, [tick, n]);

  const rows = useMemo(() => (state.rows || []).filter(d => hit(q, d.no, d.sap_reserv_no, ccLabel(ccRows, d.cost_center), d.created_by_name, ...d.lines.map(l => `${l.su_items?.name} ${l.su_items?.mat_no}`))), [state.rows, q, ccRows]);
  const key = (d) => `${d.kind}:${d.id}`;
  const pick = useRowPick(rows, key);
  const [tapped, setTapped] = useState('');
  const doc = pick.on ? pick.picked : rows.find(d => key(d) === tapped) || null;
  const openIss = (d) => setIss({ d, qty: Object.fromEntries(d.lines.map(l => [l.id, String(issueNow(d.kind, l, l.su_items?.store_qty))])) });
  const print = async (d) => { if (!await printSuDoc({ kind: 'issue', doc: d, lines: d.lines, dept: ccLabel(ccRows, d.cost_center) })) toast.error(tr('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — อนุญาตป๊อปอัปแล้วลองใหม่')); };
  const NO = 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ ตั้งค่า › ผู้ดูแล)';
  usePageTools([
    pick.tool('add', openIss, { label: 'จ่ายของตามใบ', disabled: !keeper || busy || !!state.err || (!!doc && !doc.left), why: keeper ? 'ใบนี้ไม่มีรายการค้างจ่าย' : NO }),
    pick.tool('edit', d => setSap({ d, no: d.sap_reserv_no || '' }), { label: 'เลข SAP Reserv.', disabled: !keeper || busy || (!!doc && doc.kind !== 'booking'), why: keeper ? 'ใส่ได้เฉพาะใบจอง' : NO }),
    pick.on ? { key: 'print', label: 'พิมพ์ใบจ่าย', disabled: !doc, why: 'เลือกใบในตารางก่อน', onClick: () => print(doc) } : null,
  ].filter(Boolean));

  const val = (l) => Number(iss?.qty[l.id] || 0);
  const lineBad = (d, l) => !Number.isFinite(val(l)) || val(l) < 0 || val(l) > issueNow(d.kind, l, l.su_items?.store_qty);
  const save = async () => {
    const { d } = iss;
    setBusy(true);
    const res = await supabase.rpc('su_issue_lines', { p_kind: d.kind, p_id: d.id, p_lines: d.lines.filter(l => val(l) > 0).map(l => ({ id: l.id, qty: val(l) })) });
    setBusy(false);
    if (!checkWrite(res, tr('จ่ายของ'))) { setN(x => x + 1); return; }
    toast.success(res.data?.done ? tr('จ่ายครบทั้งใบแล้ว — รอหน่วยงานยืนยันรับ') : `${tr('จ่ายแล้ว')} ${res.data?.lines} ${tr('รายการ · ที่เหลือค้างจ่ายไว้')}`);
    setIss(null); setN(x => x + 1);
  };
  const saveSap = async () => {
    setBusy(true);
    const res = await supabase.rpc('su_set_reserv', { p_id: sap.d.id, p_no: sap.no.trim() });
    setBusy(false);
    if (!checkWrite(res, tr('บันทึกเลข Reserv.'))) return;
    toast.success(tr('บันทึกเลข Reserv. แล้ว')); setSap(null); setN(x => x + 1);
  };
  const chip = (d) => (d.status === 'issued' ? (d.received_at ? <Chip tone="good">{tr('รับของแล้ว')}</Chip> : <Chip tone="info">{tr('รอกดรับของ')}</Chip>)
    : !d.left ? <Chip tone="none">{tr('รอรายการอื่น')}</Chip> : d.ready === 0 ? <Chip tone="none">{tr('รอของเข้า')}</Chip> : d.ready < d.left ? <Chip tone="warn">{tr('จ่ายได้บางส่วน')}</Chip> : <Chip tone="warn">{d.some ? tr('จ่ายส่วนที่ค้าง') : tr('รอจ่าย')}</Chip>);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      {state.err && <Notice tone="bad">{tr('โหลดใบไม่สำเร็จ:')} {state.err}</Notice>}
      {!keeper && <Notice tone="none">{tr(NO)}</Notice>}
      {state.rows === null ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : !rows.length ? !state.err && <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{q ? tr('ไม่พบใบที่ค้นหา') : tr('ยังไม่มีใบที่รอจ่าย')}{state.wait ? ` · ${tr('ใบจองที่รอตัดสินในแท็บ รวมยอดจอง')} ${state.wait} ${tr('ใบ')}` : ''}</div>
        : (
          <div className="card" style={{ ...card, padding: 0, overflowX: 'auto' }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['เลขที่', 'หน่วยงาน', 'ประเภท', 'ผู้ขอ', 'ค้างจ่าย', 'พร้อมจ่าย', 'SAP Reserv.No.', 'สถานะ'].map(h => <th key={h} style={th}>{tr(h)}</th>)}{!pick.on && <th style={th} />}</tr></thead>
              <tbody>{rows.map(d => (
                <tr key={key(d)} {...(pick.on ? pick.row(d, x => keeper && x.left > 0 && openIss(x)) : { onClick: () => setTapped(t => (t === key(d) ? '' : key(d))) })}>
                  <td style={{ ...td, fontWeight: 700 }}>{d.no || '—'}</td><td style={td}>{ccLabel(ccRows, d.cost_center)}</td><td style={td}>{d.kind === 'booking' ? `${tr('จองรอบ')} ${d.month}` : tr('เบิกด่วน')}</td>
                  <td style={td}>{d.created_by_name || '—'}</td><td style={num}>{d.left} / {d.lines.length}</td><td style={num}>{d.ready}</td><td style={td}>{d.sap_reserv_no || '—'}</td><td style={td}>{chip(d)}</td>
                  {!pick.on && <td style={td}>{keeper && d.left > 0 && <button type="button" className="pg-btn sm" onClick={() => openIss(d)}>{tr('จ่าย')}</button>}</td>}
                </tr>))}</tbody>
            </table>
          </div>)}
      {doc && (
        <div style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
          <div><b>{doc.no || '—'} · {ccLabel(ccRows, doc.cost_center)}</b> <span style={{ fontSize: 12, color: 'var(--muted)' }}>{doc.reason || ''}{doc.issued_at ? ` · ${tr('จ่ายครบ')} ${fmtTs(doc.issued_at)}` : ''}{doc.received_at ? ` · ${tr('รับโดย')} ${doc.received_by_name || '—'} ${fmtTs(doc.received_at)}` : ''}</span></div>
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['รายการ', 'ต้องจ่าย', 'จ่ายแล้ว', 'ค้างจ่าย', 'สโตร์มี'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
              <tbody>{doc.lines.map(l => <tr key={l.id}><td style={td}><ItemLabel it={l.su_items} /></td><td style={num}>{fmt(dueQty(doc.kind, l))} {l.su_items?.uom}</td><td style={num}>{fmt(l.issued_qty)}</td><td style={{ ...num, fontWeight: 700 }}>{fmt(leftQty(doc.kind, l))}</td><td style={num}>{fmt(l.su_items?.store_qty)}</td></tr>)}</tbody>
            </table>
          </div>
        </div>)}

      {iss && (
        <Modal title={`${tr('จ่ายให้')} ${ccLabel(ccRows, iss.d.cost_center)}`} sub={`${iss.d.no} · ${tr('ของขาดบางรายการ จ่ายที่มีก่อน ที่เหลือค้างจ่ายไว้')}`} busy={busy} onClose={() => setIss(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setIss(null)}>{tr('ยกเลิก')}</button>
            <BusyButton variant="primary" disabled={busy || iss.d.lines.some(l => lineBad(iss.d, l)) || !iss.d.lines.some(l => val(l) > 0)} onClick={save}>{tr('บันทึกจ่าย')}</BusyButton></>}>
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['รายการ', 'ค้างอยู่', 'สโตร์มี', 'จ่ายครั้งนี้', 'ค้างจ่าย'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
              <tbody>{iss.d.lines.filter(l => leftQty(iss.d.kind, l) > 0).map(l => { const b = lineBad(iss.d, l); return (
                <tr key={l.id}><td style={td}><ItemLabel it={l.su_items} /></td><td style={num}>{fmt(leftQty(iss.d.kind, l))}</td><td style={num}>{fmt(l.su_items?.store_qty)}</td>
                  <td style={num}><input type="number" min="0" style={{ ...inp, width: 84, textAlign: 'right', ...(b ? { borderColor: 'var(--red)' } : null) }} aria-label={`${tr('จ่ายครั้งนี้')} ${l.su_items?.name}`} value={iss.qty[l.id]} onChange={e => setIss(x => ({ ...x, qty: { ...x.qty, [l.id]: e.target.value } }))} /></td>
                  <td style={num}>{b ? <span style={{ color: 'var(--red)' }}>{tr('เกินที่จ่ายได้')}</span> : fmt(leftQty(iss.d.kind, l) - val(l))}</td></tr>); })}</tbody>
            </table>
          </div>
        </Modal>)}
      {sap && (
        <Modal title="SAP Reserv.No." sub={`${sap.d.no} · CC ${sap.d.cost_center}`} busy={busy} onClose={() => setSap(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setSap(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" disabled={busy} onClick={saveSap}>{tr('บันทึก')}</BusyButton></>}>
          <input style={{ ...inp, width: '100%' }} value={sap.no} onChange={e => setSap(x => ({ ...x, no: e.target.value }))} aria-label="SAP Reserv.No." />
        </Modal>)}
    </div>
  );
}
