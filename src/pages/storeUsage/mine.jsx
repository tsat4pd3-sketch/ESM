/* ══ 📄 Store Usage › ใบของฉัน (25/12 · คำสั่ง user "มีลำดับขั้น UI หลักการ MO") ══
   ใบจองรอบเดือน + ใบเบิกด่วน ในตารางเดียว · เลือกแถว = เห็นแถบขั้น + ผลรายรายการด้านล่าง
   · แก้ไข = ใบร่าง/ตีกลับทั้งใบ → กลับไปที่ตะกร้า · รายการที่ผู้ดูแลตีกลับ → ปรับจำนวนแล้วส่งใหม่ (ไม่ต้องเซ็นใหม่ · ห้ามเกินที่หัวหน้าอนุมัติ)
   · ลบ = ใบร่างที่ยังไม่เคยส่ง / รายการที่ถูกตีกลับ (ยกเลิก)
   · ยืนยันรับของ = ขั้นสุดท้าย โดยหน่วยงาน
   🔒 ด่านจริง = RLS + RPC `su_resubmit_line` `su_confirm_receipt` */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import { usePageTools } from '../../components/Page';
import useRowPick from '../../components/RowPick';
import StepFlow from '../../components/StepFlow';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import { toast } from '../../components/Toast';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { useCostCentersState } from '../../utils/useCostCenters';
import { lineValue } from '../../utils/storeUsage';
import { docFlow, DECISION_META, dueQty, leftQty } from '../../utils/suFlow';
import { printSuDoc } from '../../lib/suPrint';
import { tr } from '../../utils/i18n';
import { card, inp, th, td, num, fmt, fmtTs, linkStyle, Chip, Notice, ItemLabel } from './suUi';
import { BOOK_COLS, REQ_COLS, loadBookingLines, loadRequestLines, loadOnOrder, loadDocNos, ccLabel, hit } from './suData';

const CAP = 200;   // ใบล่าสุดต่อชนิด (จอเขียนบอกเมื่อชนเพดาน)
const signSteps = { booking: ['หัวหน้าแผนก', 'ผู้จัดการแผนก', 'ผู้จัดการทั่วไป'], request: ['หัวหน้า'] };

export default function MineTab({ cc, month, q, tick, canWrite, block, onEditDoc, onDone }) {
  const { rows: ccRows } = useCostCentersState();
  const [state, setState] = useState({ rows: null, err: '', capped: false, supply: {}, wf: {} });
  const [n, setN] = useState(0);
  const [fix, setFix] = useState(null);        // บรรทัดที่กำลังปรับ { l, qty, why }
  const [busy, setBusy] = useState(false);
  const reload = useCallback(() => setN(x => x + 1), []);

  useEffect(() => {
    let alive = true;
    (async () => {
      let b = supabase.from('su_bookings').select(BOOK_COLS).order('month', { ascending: false }).order('updated_at', { ascending: false }).limit(CAP);
      let r = supabase.from('su_requests').select(REQ_COLS).order('created_at', { ascending: false }).limit(CAP);
      if (cc) { b = b.eq('cost_center', cc); r = r.eq('cost_center', cc); }
      if (month) {
        const [y, m] = month.split('-').map(Number);
        const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
        b = b.eq('month', month); r = r.gte('created_at', `${month}-01T00:00:00+07:00`).lt('created_at', `${next}-01T00:00:00+07:00`);
      }
      const [bk, rq, oo] = await Promise.all([b, r, loadOnOrder()]);
      const bks = bk.data || [], rqs = rq.data || [];
      const [bl, rl, wf] = await Promise.all([loadBookingLines(bks.map(x => x.id)), loadRequestLines(rqs.map(x => x.id)), loadDocNos([...bks, ...rqs])]);
      if (!alive) return;
      const by = {};
      for (const l of bl.rows) (by[l.booking_id] ||= []).push(l);
      for (const l of rl.rows) (by[l.request_id] ||= []).push(l);
      const err = bk.error?.message || rq.error?.message || bl.error || rl.error || oo.error || wf.error || '';
      const rows = [...bks.map(d => ({ ...d, kind: 'booking', at: d.updated_at })), ...rqs.map(d => ({ ...d, kind: 'request', at: d.updated_at || d.created_at }))]
        .map(d => ({ ...d, lines: (by[d.id] || []).sort((x, y) => String(x.su_items?.name).localeCompare(String(y.su_items?.name), 'th')) }))
        .sort((x, y) => String(y.at || '').localeCompare(String(x.at || '')));
      setState({ rows, err: String(err), capped: bks.length >= CAP || rqs.length >= CAP, supply: oo.map, wf: wf.map });
    })();
    return () => { alive = false; };
  }, [cc, month, tick, n]);

  const rows = useMemo(() => (state.rows || []).map(d => {
    const supply = (id) => ({ store: d.lines.find(l => l.item_id === id)?.su_items?.store_qty, onOrder: state.supply[id] || 0 });
    const val = d.lines.reduce((s, l) => s + (lineValue(Number(l.qty), l.price_snap ?? l.su_items?.unit_price) || 0), 0);
    return { ...d, no: state.wf[d.wf_instance_id]?.doc_no || '', wf: state.wf[d.wf_instance_id], flow: docFlow(d.kind, d, d.lines, supply), val };
  }), [state]);
  const shown = useMemo(() => rows.filter(d => hit(q, d.no, d.cost_center, ccLabel(ccRows, d.cost_center), d.created_by_name, ...d.lines.map(l => `${l.su_items?.name} ${l.su_items?.mat_no}`))), [rows, q, ccRows]);

  const pick = useRowPick(shown, d => `${d.kind}:${d.id}`);
  const [tapped, setTapped] = useState('');                      // มือถือ = แตะแถวเพื่อเปิดรายละเอียด
  const doc = pick.on ? pick.picked : shown.find(d => `${d.kind}:${d.id}` === tapped) || null;
  const lines = doc?.lines || [];
  const linePick = useRowPick(lines, l => l.id);
  const line = linePick.picked;
  const lineBack = line?.decision === 'returned';
  const docOpen = !!doc && ['draft', 'rejected'].includes(doc.status);
  const docDel = doc?.status === 'draft' && !doc.wf_instance_id;

  const openFix = (l) => setFix({ l, qty: String(l.qty), why: l.over_reason || '' });
  const send = async (l, qty, why, label) => {
    setBusy(true);
    const res = await supabase.rpc('su_resubmit_line', { p_line: l.id, p_qty: qty, p_reason: why || null });
    setBusy(false);
    if (!checkWrite(res, label)) return;
    toast.success(qty > 0 ? tr('ส่งให้ผู้ดูแลตรวจใหม่แล้ว') : tr('ยกเลิกรายการแล้ว'));
    setFix(null); reload();
  };
  const drop = async (l) => {
    if (await askConfirm({ title: `${tr('ยกเลิกรายการที่ถูกตีกลับ')}`, message: `${l.su_items?.name} × ${fmt(l.qty)} ${l.su_items?.uom || ''} · ${tr('รายการอื่นในใบเดินต่อตามเดิม')}`, okLabel: tr('ยกเลิกรายการ'), danger: true })) send(l, 0, '', tr('ยกเลิกรายการ'));
  };
  const delDoc = async (d) => {
    if (!await askConfirm({ title: tr('ลบใบร่างนี้?'), message: `${d.kind === 'booking' ? `${tr('ใบจองรอบ')} ${d.month}` : tr('ใบเบิกด่วน')} · CC ${d.cost_center} · ${d.lines.length} ${tr('รายการ')}`, okLabel: tr('ลบ'), danger: true })) return;
    setBusy(true);
    const res = await supabase.from(d.kind === 'booking' ? 'su_bookings' : 'su_requests').delete().eq('id', d.id).select('id');
    setBusy(false);
    if (checkWriteRows(res, tr('ลบใบ'))) { toast.success(tr('ลบแล้ว')); reload(); }
  };
  const receive = async (d) => {
    if (!await askConfirm({ title: `${tr('ยืนยันรับของ')} ${d.no}`, message: `CC ${d.cost_center} · ${d.lines.filter(l => Number(l.issued_qty) > 0).length} ${tr('รายการ')} · ${tr('ในนามผู้รับ: คุณ')}`, okLabel: tr('ได้รับครบแล้ว') })) return;
    setBusy(true);
    const res = await supabase.rpc('su_confirm_receipt', { p_kind: d.kind, p_id: d.id });
    setBusy(false);
    if (checkWrite(res, tr('ยืนยันรับของ'))) { toast.success(tr('ยืนยันรับของแล้ว')); reload(); onDone?.(); }
  };

  const edit = () => (lineBack ? openFix(line) : docOpen ? onEditDoc(doc) : null);
  const del = () => (lineBack ? drop(line) : docDel ? delDoc(doc) : null);
  const whyNot = !doc ? 'เลือกใบในตารางก่อน' : !canWrite(doc) ? block : 'เลือกรายการที่ถูกตีกลับ หรือใบที่ยังเป็นร่าง/ตีกลับทั้งใบ';
  const can = !!doc && canWrite(doc);
  usePageTools(pick.on ? [
    { key: 'edit', label: 'แก้ไข', disabled: busy || !can || !(lineBack || docOpen), why: whyNot, onClick: edit },
    { key: 'delete', label: 'ลบ', disabled: busy || !can || !(lineBack || docDel), why: whyNot, onClick: del },
    { key: 'print', label: 'พิมพ์', disabled: !doc, why: 'เลือกใบในตารางก่อน', onClick: async () => { if (!await printSuDoc({ kind: doc.kind, doc, lines, dept: ccLabel(ccRows, doc.cost_center) })) toast.error(tr('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — อนุญาตป๊อปอัปแล้วลองใหม่')); } },
  ] : null);

  const signer = doc?.status === 'in_review' && doc.wf ? signSteps[doc.kind][doc.wf.current_step] : null;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      {state.err && <Notice tone="bad">{tr('โหลดใบไม่สำเร็จ:')} {state.err}</Notice>}
      {state.rows === null ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : !shown.length ? !state.err && <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{q ? tr('ไม่พบใบที่ค้นหา') : tr('ยังไม่มีใบ — หยิบของที่แท็บ เลือกของ')}</div>
        : (
          <div className="card" style={{ ...card, padding: 0, overflowX: 'auto', maxHeight: doc ? 320 : undefined }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['เลขที่', 'หน่วยงาน', 'ประเภท', 'รายการ', 'ถึงขั้นไหน', 'สถานะ'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
              <tbody>{shown.map(d => (
                <tr key={`${d.kind}:${d.id}`} {...(pick.on ? pick.row(d) : { onClick: () => setTapped(t => (t === `${d.kind}:${d.id}` ? '' : `${d.kind}:${d.id}`)) })}>
                  <td style={{ ...td, fontWeight: 700 }}>{d.no || tr('ยังไม่ส่ง')}</td>
                  <td style={td}>{ccLabel(ccRows, d.cost_center)}</td>
                  <td style={td}>{d.kind === 'booking' ? `${tr('จองรอบ')} ${d.month}` : tr('เบิกด่วน')}</td>
                  <td style={td}>{d.lines.length} {tr('รายการ')} · {fmt(d.val, 0)} {tr('บาท')}</td>
                  <td style={td}><StepFlow compact steps={d.flow.steps} unknown={!d.flow.known} /></td>
                  <td style={td}><Chip tone={d.flow.tone}>{tr(d.flow.label)}</Chip></td>
                </tr>))}</tbody>
            </table>
          </div>)}
      {state.capped && <Notice tone="warn">{tr('แสดงเฉพาะ 200 ใบล่าสุดต่อประเภท — เลือกหน่วยงานหรือรอบเพื่อดูใบเก่ากว่านี้')}</Notice>}

      {doc && (
        <div style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
            <b>{doc.no || tr('ใบร่าง')} · {ccLabel(ccRows, doc.cost_center)}</b>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{doc.created_by_name || '—'} · {fmtTs(doc.at)}{doc.reason ? ` · ${doc.reason}` : ''}</span>
            <span style={{ flex: 1 }} />
            {doc.wf_instance_id && <Link to="/workflows" style={{ ...linkStyle, fontSize: 12 }}>{tr('ดูสายเซ็น')}</Link>}
            {doc.flow.key === 'receive' && <BusyButton variant="primary" disabled={busy || !can} onClick={() => receive(doc)}>{tr('ยืนยันรับของ')}</BusyButton>}
            {!pick.on && docOpen && can && <button type="button" className="pg-btn" onClick={() => onEditDoc(doc)}>{tr('แก้ไข')}</button>}
            {!pick.on && docDel && can && <button type="button" className="pg-btn" onClick={() => delDoc(doc)}>{tr('ลบ')}</button>}
          </div>
          <StepFlow steps={doc.flow.steps} unknown={!doc.flow.known} waiting={signer ? `${tr(signer)} — ${tr('อนุมัติใบ')}` : doc.flow.waiting && tr(doc.flow.waiting)} />
          {doc.status === 'in_review' && doc.wf?.blocked_reason && <Notice tone="bad">{tr('ใบนี้หาผู้อนุมัติไม่ได้:')} {doc.wf.blocked_reason} — {tr('แจ้งผู้ดูแลระบบตั้งผู้อนุมัติ')}</Notice>}
          {doc.status === 'rejected' && <Notice tone="bad">{tr('ใบถูกตีกลับ:')} {doc.reject_reason || '—'}</Notice>}
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{(doc.kind === 'booking' ? ['รายการ', 'จอง', 'ผลจากผู้ดูแล', 'ให้', 'จ่ายแล้ว', 'ค้างจ่าย', 'เหตุผล'] : ['รายการ', 'ขอ', 'จ่ายแล้ว', 'ค้างจ่าย']).map(h => <th key={h} style={th}>{tr(h)}</th>)}{!linePick.on && <th style={th} />}</tr></thead>
              <tbody>{lines.map(l => {
                const dm = DECISION_META[l.decision];
                return (
                  <tr key={l.id} {...(doc.kind === 'booking' ? linePick.row(l, x => x.decision === 'returned' && can && openFix(x)) : null)}>
                    <td style={td}><ItemLabel it={l.su_items} /></td>
                    <td style={num}>{fmt(l.qty)} {l.su_items?.uom}</td>
                    {doc.kind === 'booking' && <td style={td}>{dm ? <Chip tone={dm.tone}>{tr(dm.label)}</Chip> : <span style={{ color: 'var(--muted)', fontSize: 12 }}>{tr('รอตรวจ')}</span>}</td>}
                    {doc.kind === 'booking' && <td style={num}>{l.decision && l.decision !== 'returned' ? fmt(dueQty('booking', l)) : '—'}</td>}
                    <td style={num}>{fmt(l.issued_qty)}</td>
                    <td style={num}>{doc.status === 'approved' && (doc.kind === 'request' || dueQty('booking', l) > 0) ? fmt(leftQty(doc.kind, l)) : '—'}</td>
                    {doc.kind === 'booking' && <td style={td} title={l.confirm_note || l.over_reason || ''}>{l.confirm_note || (l.over_reason ? `${tr('หน่วยงาน:')} ${l.over_reason}` : '')}</td>}
                    {!linePick.on && <td style={td}>{l.decision === 'returned' && can && <span style={{ display: 'inline-flex', gap: 6 }}>
                      <button type="button" className="pg-btn sm" onClick={() => openFix(l)}>{tr('แก้ไข')}</button><button type="button" className="pg-btn sm" onClick={() => drop(l)}>{tr('ลบ')}</button></span>}</td>}
                  </tr>);
              })}</tbody>
            </table>
          </div>
          {doc.flow.key === 'returned' && pick.on && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เลือกรายการที่ตีกลับ แล้วกด แก้ไข เพื่อปรับจำนวนและส่งใหม่ หรือกด ลบ เพื่อยกเลิกรายการนั้น · รายการที่ผ่านแล้วเดินต่อ ไม่ต้องรอ')}</div>}
          {doc.received_at && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('รับของโดย')} {doc.received_by_name || '—'} · {fmtTs(doc.received_at)}</div>}
        </div>
      )}

      {fix && (() => {
        const v = Number(fix.qty), bad = fix.qty === '' || !Number.isFinite(v) || v <= 0 || v > Number(fix.l.qty);
        return (
          <Modal title={tr('แก้รายการที่ตีกลับ')} sub={fix.l.su_items?.name} busy={busy} onClose={() => setFix(null)}
            footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setFix(null)}>{tr('ยกเลิก')}</button>
              <BusyButton variant="primary" disabled={busy || bad} onClick={() => send(fix.l, v, fix.why.trim(), tr('ส่งรายการใหม่'))}>{tr('ส่งใหม่')}</BusyButton></>}>
            <div style={{ display: 'grid', gap: 12 }}>
              <Notice tone="bad">{tr('ผู้ดูแลแจ้ง:')} {fix.l.confirm_note || '—'}</Notice>
              <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>{tr('จำนวนใหม่')} ({tr('ไม่เกิน')} {fmt(fix.l.qty)} {fix.l.su_items?.uom} {tr('ที่หัวหน้าอนุมัติ')})
                <input type="number" min="1" max={fix.l.qty} style={inp} value={fix.qty} onChange={e => setFix(f => ({ ...f, qty: e.target.value }))} /></label>
              <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>{tr('เหตุผล (ถ้ายังเกิน MAX)')}
                <input style={inp} value={fix.why} onChange={e => setFix(f => ({ ...f, why: e.target.value }))} /></label>
            </div>
          </Modal>);
      })()}
    </div>
  );
}
