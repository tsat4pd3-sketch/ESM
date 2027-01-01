/* ══ 📋 Store Usage › เบิก › ใบเบิก (26/12 · รวม "ใบของฉัน" + "จ่ายของ") ══
   ลูปเดียวกับเบิกชิ้นงาน: ผู้เบิก → สโตร์เตรียมของ (ตัดยอด) → ส่งของ → ผู้รับกดรับ / แจ้งขาด
   · ใบเบิกทุกสถานะ + ใบจองรอบเดือนเฉพาะที่มีของให้เตรียม/ส่ง/รับแล้ว (ที่ยังรอสั่งซื้อดูที่ รับเข้า)
   · ปุ่มเดินขั้นอยู่กับใบที่เลือก · Tool Bar = แก้ไข/ลบ ใบร่าง + พิมพ์ + เลข SAP
   🔒 ด่านจริง = RPC `su_issue_lines` `su_deliver` `su_return_request` `su_confirm_receipt` `su_short_*` */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import Segmented from '../../components/Segmented';
import StepFlow from '../../components/StepFlow';
import { toast } from '../../components/Toast';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { fetchAllPages } from '../../utils/fetchByIds';
import { docActs, docFlow, dueQty, issueNow, leftQty, toReceive } from '../../utils/suFlow';
import { printSuDoc } from '../../lib/suPrint';
import { tr } from '../../utils/i18n';
import { inp, td, num, fmt, fmtTs, muted, Chip, Notice, ItemLabel, ItemTds, ITEM_COLS, Table, QtyInput, SuBar, Body, Blank, useSuPick, useSuTools, PICK_FIRST } from './suUi';
import Field from '../../components/Field';
import { loadDocs, ccLabel, hit, NOT_KEEPER } from './suData';

const HIST = 100;
const storeOf = (l) => l.su_items?.store_qty;
const kindText = (d) => (d.kind === 'booking' ? `${tr('จองรอบ')} ${d.month}` : tr('ใบเบิก'));
const OUTCOME = { returned: 'ของยังอยู่สโตร์ (คืนเข้าสต็อกสโตร์)', written_off: 'ของหาย (ตัดออก)' };

export default function DocsTab({ lead, cc, ccRows, q, tick, uid, keeper, canRow, onEditDoc }) {
  const [n, setN] = useState(0);
  const [todo, setTodo] = useState(false);
  const [state, setState] = useState({ docs: null, shorts: [], capped: false, err: '' });
  const [pop, setPop] = useState(null);     // { type:'prepare'|'receive'|'back'|'sap'|'short', d, qty:{}, text, c }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    Promise.all([loadDocs({ cc, hist: HIST }), fetchAllPages(() => {
      const x = supabase.from('su_shorts').select('*').in('status', ['open', 'proposed']);
      return cc ? x.eq('cost_center', cc) : x;
    })]).then(([r, s]) => { if (alive) setState({ docs: r.docs, shorts: s.rows, capped: r.capped, err: String(r.error || s.error || '') }); });
    return () => { alive = false; };
  }, [cc, tick, n]);

  const rows = useMemo(() => {
    const shortOf = {};
    for (const s of state.shorts) (shortOf[s.ref_id] ||= []).push(s);
    return (state.docs || []).map(d => {
      const acts = docActs(d.kind, d, d.lines, storeOf), mine = canRow(d.cost_center), shorts = shortOf[d.id] || [];
      const caseMine = shorts.some(s => (s.status === 'open' ? keeper || mine : s.proposed_by !== uid && (s.proposed_side === 'store' ? mine : keeper)));
      return { ...d, acts, mine, shorts, flow: docFlow(d.kind, d, d.lines, storeOf), todo: (keeper && (acts.prepare || acts.deliver)) || (mine && (acts.receive || (d.kind === 'request' && acts.edit))) || caseMine };
    }).filter(d => d.kind === 'request' || d.acts.prepare || d.received_at || d.lines.some(l => Number(l.issued_qty) > 0))
      .sort((a, b) => Number(!!a.received_at) - Number(!!b.received_at) || String(b.received_at || b.updated_at || '').localeCompare(String(a.received_at || a.updated_at || '')));
  }, [state, keeper, uid, canRow]);
  const shown = rows.filter(d => (!todo || d.todo) && hit(q, d.doc_no, d.sap_reserv_no, ccLabel(ccRows, d.cost_center), d.created_by_name, d.reason, ...d.lines.map(l => `${l.su_items?.name} ${l.su_items?.mat_no}`)));
  const key = (d) => `${d.kind}:${d.id}`;
  const pick = useSuPick(shown, key);
  const doc = pick.cur;
  const lines = (doc?.lines || []).filter(l => doc.kind === 'request' || dueQty('booking', l) > 0);

  const call = async (fn, args, label, done) => {
    setBusy(true);
    const res = await supabase.rpc(fn, args);
    setBusy(false);
    setN(x => x + 1);
    if (!checkWrite(res, label)) return;
    toast.success(typeof done === 'function' ? done(res.data) : done); setPop(null);
  };
  const deliver = async (d) => {
    if (await askConfirm({ title: `${tr('ส่งของ')} ${d.doc_no || ''}`, message: `${ccLabel(ccRows, d.cost_center)} · ${tr('ส่งของที่เตรียมไว้ทั้งหมดของใบนี้')}`, okLabel: tr('ส่งของแล้ว') }))
      call('su_deliver', { p_kind: d.kind, p_id: d.id }, tr('ส่งของ'), tr('ส่งของแล้ว — รอผู้รับกดรับ'));
  };
  const del = async (d) => {
    if (!await askConfirm({ title: tr('ลบใบร่างนี้?'), message: `${ccLabel(ccRows, d.cost_center)} · ${d.lines.length} ${tr('รายการ')}`, okLabel: tr('ลบ'), danger: true })) return;
    setBusy(true);
    const res = await supabase.from('su_requests').delete().eq('id', d.id).select('id');
    setBusy(false);
    if (checkWriteRows(res, tr('ลบใบ'))) { toast.success(tr('ลบแล้ว')); setN(x => x + 1); }
  };
  const print = async (d) => { if (!await printSuDoc({ doc: d, lines, dept: ccLabel(ccRows, d.cost_center) })) toast.error(tr('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — อนุญาตป๊อปอัปแล้วลองใหม่')); };
  const editable = !!doc && doc.kind === 'request' && doc.acts.edit && doc.mine;
  const why = !doc ? PICK_FIRST : 'แก้หรือลบได้เฉพาะใบเบิกที่ยังเป็นร่างหรือถูกตีกลับ';
  const toolRow = useSuTools([
    { key: 'edit', label: 'แก้ไข', disabled: busy || !editable, why, onClick: () => onEditDoc(doc) },
    { key: 'delete', label: 'ลบ', disabled: busy || !editable || doc.status !== 'draft', why, onClick: () => del(doc) },
    keeper && { key: 'su-sap', label: 'เลข SAP', disabled: busy || doc?.kind !== 'booking', why: !doc ? PICK_FIRST : 'ใส่ได้เฉพาะใบจองรอบเดือน', onClick: () => setPop({ type: 'sap', d: doc, text: doc.sap_reserv_no || '' }) },
    { key: 'print', label: 'พิมพ์', disabled: !doc, why: PICK_FIRST, onClick: () => print(doc) },
  ]);

  const openPrep = (d) => setPop({ type: 'prepare', d, lines: d.lines.filter(l => leftQty(d.kind, l) > 0), cap: l => issueNow(d.kind, l, storeOf(l)), qty: Object.fromEntries(d.lines.map(l => [l.id, String(issueNow(d.kind, l, storeOf(l)))])) });
  const openRcv = (d) => setPop({ type: 'receive', d, text: '', lines: d.lines.filter(l => toReceive(l) > 0), cap: toReceive, qty: Object.fromEntries(d.lines.map(l => [l.id, String(toReceive(l))])) });
  const val = (l) => (pop.qty[l.id] === '' ? NaN : Number(pop.qty[l.id]));
  const bad = (l) => !(val(l) >= 0) || val(l) > pop.cap(l);
  const isQty = pop?.type === 'prepare' || pop?.type === 'receive';
  const isShort = pop?.type === 'receive' && pop.lines.some(l => val(l) < pop.cap(l));
  const POP = !pop ? null : {
    prepare: { title: 'เตรียมของ', ok: 'เตรียมแล้ว ตัดยอด', off: () => !pop.lines.some(l => val(l) > 0),
      run: () => call('su_issue_lines', { p_kind: pop.d.kind, p_id: pop.d.id, p_lines: pop.lines.filter(l => val(l) > 0).map(l => ({ id: l.id, qty: val(l) })) }, tr('เตรียมของ'), r => (r?.done ? tr('เตรียมครบแล้ว — กดส่งของเมื่อนำส่ง') : tr('เตรียมแล้ว — ที่เหลือรอของเข้า'))) },
    receive: { title: 'รับของ', ok: isShort ? 'รับตามจำนวนจริง' : 'ได้รับครบ', off: () => isShort && !pop.text.trim(),
      run: () => call('su_confirm_receipt', { p_kind: pop.d.kind, p_id: pop.d.id, p_lines: pop.lines.filter(l => val(l) < pop.cap(l)).map(l => ({ id: l.id, qty: val(l) })), p_note: pop.text.trim() || null }, tr('รับของ'), r => (r?.short ? tr('รับแล้ว — แจ้งส่วนที่ขาดให้ผู้ดูแลแล้ว') : tr('รับของแล้ว'))) },
    back: { title: 'ตีกลับใบเบิก', ok: 'ตีกลับ', off: () => !pop.text.trim(), run: () => call('su_return_request', { p_id: pop.d.id, p_reason: pop.text.trim() }, tr('ตีกลับ'), tr('ตีกลับแล้ว')) },
    sap: { title: 'เลข SAP Reservation', ok: 'บันทึก', off: () => false, run: () => call('su_set_reserv', { p_id: pop.d.id, p_no: pop.text.trim() }, tr('บันทึกเลข SAP'), tr('บันทึกแล้ว')) },
    short: { title: 'สรุปของที่ขาด', ok: 'เสนอ', off: () => !pop.text, run: () => call('su_short_propose', { p_id: pop.c.id, p_side: keeper ? 'store' : 'dept', p_outcome: pop.text }, tr('เสนอผล'), tr('เสนอแล้ว — รออีกฝ่ายยืนยัน')) },
  }[pop.type];

  const caseRow = (c) => {
    const l = lines.find(x => x.item_id === c.item_id), other = c.proposed_by !== uid && (c.proposed_side === 'store' ? doc.mine : keeper);
    return (
      <div key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
        <Chip tone="bad">{tr('ขาด')} {fmt(c.short_qty)}</Chip><b>{l?.su_items?.name || '—'}</b><span style={muted}>{c.note} · {c.reported_by_name || '—'}</span><span style={{ flex: 1 }} />
        {c.status === 'open' ? (keeper || doc.mine) && <button type="button" className="pg-btn sm" disabled={busy} onClick={() => setPop({ type: 'short', d: doc, c, text: '' })}>{tr('สรุปผล')}</button>
          : <><span>{tr('เสนอ:')} {tr(OUTCOME[c.outcome])} · {c.proposed_by_name || '—'}</span>
            {other ? <><BusyButton variant="primary" disabled={busy} onClick={() => call('su_short_confirm', { p_id: c.id, p_ok: true }, tr('ยืนยันผล'), tr('ปิดเรื่องของขาดแล้ว'))}>{tr('ยืนยัน')}</BusyButton>
              <BusyButton disabled={busy} onClick={() => call('su_short_confirm', { p_id: c.id, p_ok: false }, tr('ไม่เห็นด้วย'), tr('ส่งกลับไปสรุปใหม่แล้ว'))}>{tr('ไม่เห็นด้วย')}</BusyButton></>
              : <span style={muted}>{tr('รออีกฝ่ายยืนยัน')}</span>}</>}
      </div>);
  };

  return (
    <Body>
      <SuBar lead={lead} onClear={todo ? () => setTodo(false) : undefined}>
        <Segmented label={tr('แสดง')} value={todo ? 'todo' : ''} onChange={v => setTodo(!!v)} options={[{ value: '', label: 'ทุกใบ' }, { value: 'todo', label: 'รอฉันทำ' }]} />
      </SuBar>
      {toolRow}
      {state.err && <Notice tone="bad">{tr('โหลดใบไม่สำเร็จ:')} {state.err}</Notice>}
      {!state.docs ? <Blank>{tr('กำลังโหลด…')}</Blank> : !shown.length ? !state.err && <Blank>{todo ? tr('ไม่มีใบที่รอคุณทำ') : q ? tr('ไม่พบใบที่ค้นหา') : tr('ยังไม่มีใบเบิก')}</Blank> : (
        <Table cols={['เลขที่', 'หน่วยงาน', 'ประเภท', 'ผู้เบิก', 'รายการ', 'ขั้น', 'สถานะ']} maxHeight={doc ? 340 : undefined}>
          {shown.map(d => (
            <tr key={key(d)} {...pick.row(d)}>
              <td style={{ ...td, fontWeight: 700 }}>{d.doc_no || tr('ร่าง')}</td><td style={td}>{ccLabel(ccRows, d.cost_center)}</td><td style={td}>{kindText(d)}</td>
              <td style={td}>{d.created_by_name || '—'}</td><td style={num}>{d.lines.length}</td>
              <td style={{ ...td, textAlign: 'center' }}><StepFlow compact steps={d.flow.steps} unknown={!d.flow.known} style={{ display: 'inline-block', verticalAlign: 'middle' }} /></td>
              <td style={{ ...td, textAlign: 'center' }}><Chip tone={d.shorts.length ? 'bad' : d.flow.tone}>{d.shorts.length ? tr('ของขาด รอสรุป') : tr(d.flow.label)}</Chip></td>
            </tr>))}
        </Table>)}
      {state.capped && <span style={muted}>{tr('ใบที่จบแล้วแสดงล่าสุด')} {HIST} {tr('ใบต่อประเภท — เลือกหน่วยงานเพื่อดูใบเก่ากว่านี้')}</span>}

      {doc && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <b>{doc.doc_no || tr('ร่าง')} · {ccLabel(ccRows, doc.cost_center)}</b><span style={muted}>{doc.reason || kindText(doc)}{doc.sap_reserv_no ? ` · SAP ${doc.sap_reserv_no}` : ''}</span><span style={{ flex: 1 }} />
            {doc.acts.back && keeper && <button type="button" className="pg-btn danger" disabled={busy} onClick={() => setPop({ type: 'back', d: doc, text: '' })}>{tr('ตีกลับ')}</button>}
            {doc.acts.prepare && <button type="button" className={`pg-btn${doc.acts.deliver ? '' : ' primary'}`} disabled={busy || !keeper} title={keeper ? undefined : tr(NOT_KEEPER)} onClick={() => openPrep(doc)}>{tr('เตรียมของ')}</button>}
            {doc.acts.deliver && <BusyButton variant="primary" disabled={busy || !keeper} onClick={() => deliver(doc)}>{tr('ส่งของ')}</BusyButton>}
            {doc.acts.receive && <button type="button" className="pg-btn primary" disabled={busy || !doc.mine} title={doc.mine ? undefined : tr('กดรับได้เฉพาะผู้เบิกของหน่วยงานนี้')} onClick={() => openRcv(doc)}>{tr('รับของ')}</button>}
          </div>
          <StepFlow unknown={!doc.flow.known} waiting={doc.flow.waiting && tr(doc.flow.waiting)}
            steps={doc.flow.steps.map((s, i) => ({ ...s, note: [doc.approved_at, doc.issued_at, doc.delivered_at, doc.received_at][i] && s.state !== 'todo' ? fmtTs([doc.approved_at, doc.issued_at, doc.delivered_at, doc.received_at][i]) : null }))} />
          {doc.status === 'rejected' && <Notice tone="bad">{tr('ใบถูกตีกลับ:')} {doc.reject_reason || '—'}</Notice>}
          {doc.shorts.map(caseRow)}
          <Table cols={[...ITEM_COLS, 'ขอ', 'เตรียมแล้ว', 'ส่งแล้ว', 'รับแล้ว', 'ขาด', 'ค้างจ่าย', 'สโตร์มี']}>
            {lines.map(l => (
              <tr key={l.id}><ItemTds it={l.su_items} unit={l.su_items?.uom || ''} /><td style={num}>{fmt(doc.kind === 'booking' ? dueQty('booking', l) : l.qty)}</td>
                <td style={num}>{fmt(l.issued_qty)}</td><td style={num}>{fmt(l.delivered_qty)}</td><td style={num}>{fmt(l.received_qty)}</td>
                <td style={{ ...num, color: Number(l.short_qty) > 0 ? 'var(--red)' : undefined }}>{fmt(l.short_qty)}</td><td style={num}>{doc.acts.edit ? '—' : fmt(leftQty(doc.kind, l))}</td><td style={num}>{fmt(storeOf(l))}</td></tr>))}
          </Table>
          {(doc.delivered_by_name || doc.received_by_name) && <span style={muted}>{doc.delivered_by_name ? `${tr('ผู้จ่าย')} ${doc.delivered_by_name}` : ''}{doc.received_by_name ? ` · ${tr('ผู้รับ')} ${doc.received_by_name}` : ''}</span>}
        </div>)}

      {pop && (
        <Modal title={tr(POP.title)} sub={`${pop.d.doc_no || ''} · ${ccLabel(ccRows, pop.d.cost_center)}`} busy={busy} onClose={() => setPop(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setPop(null)}>{tr('ยกเลิก')}</button>
            <BusyButton variant="primary" disabled={busy || (isQty && pop.lines.some(bad)) || POP.off()} onClick={POP.run}>{tr(POP.ok)}</BusyButton></>}>
          <Body>
            {isQty && (
              <Table cols={pop.type === 'prepare' ? ['รายการ', 'ค้างจ่าย', 'สโตร์มี', 'เตรียมครั้งนี้'] : ['รายการ', 'ส่งมา', 'ได้รับจริง']}>
                {pop.lines.map(l => (
                  <tr key={l.id}><td style={td}><ItemLabel it={l.su_items} sub={l.su_items?.uom} /></td>
                    {pop.type === 'prepare' ? <><td style={num}>{fmt(leftQty(pop.d.kind, l))}</td><td style={num}>{fmt(storeOf(l))}</td></> : <td style={num}>{fmt(toReceive(l))}</td>}
                    <td style={num}><QtyInput bad={bad(l)} max={pop.cap(l)} value={pop.qty[l.id]} aria-label={`${tr(pop.type === 'prepare' ? 'เตรียมครั้งนี้' : 'ได้รับจริง')} ${l.su_items?.name}`} onChange={e => setPop(p => ({ ...p, qty: { ...p.qty, [l.id]: e.target.value } }))} />
                      {bad(l) && <div style={{ fontSize: 11, color: 'var(--red)' }}>{tr('ต้องอยู่ระหว่าง 0 ถึง')} {fmt(pop.cap(l))}</div>}</td></tr>))}
              </Table>)}
            {isShort && <Field label={tr('รายละเอียดของที่ขาด (ต้องใส่)')}><textarea rows={2} style={{ ...inp, height: 'auto' }} value={pop.text} onChange={e => setPop(p => ({ ...p, text: e.target.value }))} /></Field>}
            {pop.type === 'back' && <Field label={tr('เหตุผลที่ตีกลับ (ต้องใส่)')}><textarea rows={2} style={{ ...inp, height: 'auto' }} value={pop.text} onChange={e => setPop(p => ({ ...p, text: e.target.value }))} /></Field>}
            {pop.type === 'sap' && <Field label={tr('เลข SAP Reservation')}><input style={inp} value={pop.text} onChange={e => setPop(p => ({ ...p, text: e.target.value }))} /></Field>}
            {pop.type === 'short' && <Field label={tr('ของที่ขาดอยู่ที่ไหน')}><select value={pop.text} onChange={e => setPop(p => ({ ...p, text: e.target.value }))}><option value="">{tr('เลือก')}</option>{Object.entries(OUTCOME).map(([k, v]) => <option key={k} value={k}>{tr(v)}</option>)}</select></Field>}
          </Body>
        </Modal>)}
    </Body>
  );
}
