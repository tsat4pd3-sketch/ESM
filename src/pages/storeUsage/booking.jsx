/* ══ 🗓️ Store Usage › รับเข้า › จองรอบเดือน (26/12 · คำสั่ง user "หน่วยงานตน จองรอบเดือน … จะไปหา Store Usage") ══
   ของที่ใช้ไม่หมดยกมาบวกเพิ่ม: ยกมา (คงเหลือตอนนี้) + จอง เทียบ MAX · เกิน MAX ส่งได้แต่ต้องใส่เหตุผล (ผู้ดูแลเป็นคนตัดสิน)
   · กรอก 2 แบบบนข้อมูลชุดเดียวกัน (`grid`): ตารางกรอกแบบ SAP วางจาก Excel ได้ (`bookGrid.jsx` · ค่าเริ่ม) / รายการของหน่วยงาน
   · 1 ใบต่อหน่วยงานต่อรอบ (`su_bookings`) · ส่งแล้ว = ดูสถานะรายรายการที่หน้านี้ · รายการที่ตีกลับแก้แล้วส่งใหม่ได้ทีละรายการ
   🔒 ด่านจริง = RLS + RPC `su_submit_booking` / `su_resubmit_line` */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import Segmented from '../../components/Segmented';
import { toast } from '../../components/Toast';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { bookingWindow, budgetState, isLateBooking, lineValue, padGrid, putGridQty, resolveGrid, topUpQty } from '../../utils/storeUsage';
import { LINE_META, lineStage, maxCheck, DECISION_META } from '../../utils/suFlow';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';
import { toneVar } from '../../utils/statusTone';
import { tr } from '../../utils/i18n';
import { inp, td, num, fmt, muted, Chip, Notice, ItemTds, ITEM_COLS, Table, QtyInput, SuBar, Body, Blank, useSuPick, useSuTools, PICK_FIRST } from './suUi';
import Field from '../../components/Field';
import { BOOK_COLS, loadBookingLines, loadCcItems, loadOnOrder, hit } from './suData';
import { AddDeptItem } from './itemPick';
import BookGrid from './bookGrid';

const BAD_ROWS = (n) => `${tr('มีแถวที่ต้องแก้หรือลบก่อน')} ${n} ${tr('แถว')}`;

export default function BookingTab({ lead, cc, dept, month, q, tick, can, block, homeSection, fullName }) {
  const [n, setN] = useState(0);
  const key = `${cc}|${month}`;
  const [state, setState] = useState({ key: '', items: [], doc: null, lines: [], onOrder: {}, budget: null, err: '' });
  const [grid, setGrid] = useState(() => padGrid([]));   // [{ mat, qty }] = จำนวนที่จองทั้งใบ (ทั้ง 2 มุมมองอ่าน/เขียนที่นี่)
  const [touched, setTouched] = useState(false);
  const [edits, setEdits] = useState({});     // item_id → { why }
  const [view, setView] = useState('grid');
  const [reg, setReg] = useState({ rows: null, err: '' });   // ทะเบียนวัสดุทั้งหมด — โหลดเมื่อมี MAT ที่หน่วยงานไม่มี
  const [pop, setPop] = useState(null);       // { type:'add'|'fix', … }
  const [busy, setBusy] = useState(false);

  const saved = useRef({});   // หัวใบที่สร้างไปแล้วแต่รายการยังบันทึกไม่ติด { key, id, at }
  useEffect(() => {
    let alive = true;
    if (!cc) return () => { alive = false; };
    (async () => {
      const [it, bk, bud, oo] = await Promise.all([loadCcItems(cc), supabase.from('su_bookings').select(BOOK_COLS).eq('cost_center', cc).eq('month', month).maybeSingle(),
        supabase.from('su_budgets').select('amount').eq('cost_center', cc).eq('month', month).maybeSingle(), loadOnOrder()]);
      const ln = bk.data ? await loadBookingLines([bk.data.id]) : { rows: [], error: null };
      if (!alive) return;
      saved.current = {};
      setEdits({}); setTouched(false);
      setGrid(padGrid(ln.rows.filter(l => Number(l.qty) > 0).map(l => ({ mat: l.su_items?.mat_no || '', qty: String(l.qty) }))));
      setState({ key: `${cc}|${month}`, items: it.rows, doc: bk.data || null, lines: ln.rows, onOrder: oo.map, budget: bud.error ? undefined : bud.data?.amount ?? null, err: String(it.error || bk.error?.message || ln.error || oo.error || '') });
    })();
    return () => { alive = false; };
  }, [cc, month, tick, n]);
  const ready = state.key === key;
  const doc = ready ? state.doc : null;
  const open = !doc || ['draft', 'rejected'].includes(doc.status);
  const editable = ready && open && can && !state.err;

  const base = useMemo(() => {
    const own = new Map(state.items.filter(r => r.su_items?.is_active !== false).map(r => [r.item_id, r])), ln = new Map(state.lines.map(l => [l.item_id, l]));
    const ids = [...new Set([...own.keys(), ...ln.keys()])];
    return { own, ln, ids, items: ids.map(id => ({ id, mat_no: (own.get(id)?.su_items || ln.get(id)?.su_items)?.mat_no })) };
  }, [state.items, state.lines]);
  const parsed = useMemo(() => resolveGrid(grid, base.items, reg.rows), [grid, base, reg.rows]);
  const needReg = open && ready && !reg.rows && !reg.err && parsed.rows.some(r => r.state === 'wait');
  useEffect(() => {
    let alive = true;
    if (!needReg) return () => { alive = false; };
    fetchAllPages(() => supabase.from('su_items').select('id, mat_no, name, uom').eq('is_active', true))
      .then(r => { if (alive) setReg(r.error ? { rows: null, err: String(r.error) } : { rows: r.rows, err: '' }); });
    return () => { alive = false; };
  }, [needReg]);
  const all = useMemo(() => {
    const { own, ln, ids } = base;
    return ids.map(id => {
      const c = own.get(id), l = ln.get(id), e = edits[id] || {}, it = c?.su_items || l?.su_items || {};
      const qty = open ? parsed.qty.get(id) ?? '' : l && Number(l.qty) > 0 ? String(l.qty) : '';
      const have = open ? c?.on_hand ?? 0 : l?.on_hand_snap ?? c?.on_hand ?? 0, max = open ? c?.max_qty : l?.max_snap ?? c?.max_qty;
      const chk = maxCheck({ onHand: have, max, qty: Number(qty) || 0 });
      return { id, l, it, qty, have, max, min: c?.min_qty, chk, room: Number(max) > 0 ? Math.max(0, Number(max) - Number(have)) : null, why: e.why ?? l?.over_reason ?? '', bad: qty !== '' && !(Number(qty) >= 0),
        stage: l && Number(l.qty) > 0 && !open ? lineStage('booking', doc, l, { store: it.store_qty, onOrder: state.onOrder[id] }) : null };
    }).sort((a, b) => String(a.it.name).localeCompare(String(b.it.name), 'th'));
  }, [base, state.onOrder, parsed, edits, open, doc]);
  const byId = useMemo(() => new Map(all.map(r => [r.id, r])), [all]);
  const itemOf = useCallback((id) => byId.get(id), [byId]);
  const asGrid = open && view === 'grid';
  const rows = all.filter(r => (open || Number(r.qty) > 0) && hit(q, r.it.name, r.it.mat_no));
  const gridRows = useMemo(() => grid.map((_, i) => ({ i })), [grid]);
  const pick = useSuPick(asGrid ? gridRows : rows, asGrid ? r => r.i : r => r.id);
  const cur = asGrid ? null : pick.cur, curRow = asGrid ? pick.cur : null;
  const booked = all.filter(r => Number(r.qty) > 0);
  const total = booked.reduce((s, r) => s + (lineValue(Number(r.qty), r.l?.price_snap ?? r.it.unit_price) || 0), 0);
  const noPrice = booked.filter(r => (r.l?.price_snap ?? r.it.unit_price) == null).length;
  const bs = budgetState(total, state.budget);
  const needWhy = booked.filter(r => r.chk.over > 0 && !String(r.why).trim());
  const dirty = touched || Object.keys(edits).length > 0;
  const win = bookingWindow(getWorkDate());
  const setE = (id, o) => setEdits(x => ({ ...x, [id]: { ...x[id], ...o } }));
  const putGrid = (rows) => { setGrid(rows); setTouched(true); };
  const setQty = (r, qty) => putGrid(padGrid(putGridQty(grid, r.it.mat_no, qty)));
  /* เพิ่มรายการเข้าหน่วยงานระหว่างกรอก — โหลดเฉพาะรายการของหน่วยงาน (โหลดทั้งใบ = ที่กรอกไว้ยังไม่บันทึกหาย) */
  const reloadItems = async () => {
    const it = await loadCcItems(cc);
    if (it.error) { toast.error(`${tr('โหลดใบจองไม่สำเร็จ:')} ${it.error}`); return; }
    setState(s => (s.key === key ? { ...s, items: it.rows } : s));
  };

  /** บันทึกร่าง → id + updated_at ของใบ (null = ไม่สำเร็จ) */
  const saveDraft = async () => {
    if (parsed.bad) { toast.error(BAD_ROWS(parsed.bad)); return null; }
    /* ใบที่สร้าง/แก้หัวไปแล้วในหน้านี้ — บันทึกรายการล้มแล้วกดซ้ำต้องต่อใบเดิม ไม่ใช่สร้างใบใหม่ชนกัน (01/01/2027) */
    const cur = saved.current.key === key ? saved.current : { id: doc?.id, at: doc?.updated_at };
    let id = cur.id;
    if (id) {
      const f = await supabase.from('su_bookings').select('updated_at').eq('id', id).maybeSingle();
      if (f.error || !f.data) { toast.error(`${tr('ตรวจใบเดิมไม่สำเร็จ')}${f.error ? `: ${f.error.message}` : ''}`); return null; }
      if (f.data.updated_at !== cur.at) { toast.error(tr('มีคนแก้ใบนี้ระหว่างที่คุณเปิดอยู่ — โหลดใบล่าสุดให้แล้ว')); setN(x => x + 1); return null; }
    } else {
      const { data: u } = await supabase.auth.getUser();
      const h = await supabase.from('su_bookings').insert({ month, cost_center: cc, section: homeSection || null, created_by: u?.user?.id, created_by_name: fullName || null }).select('id, updated_at').single();
      if (!checkWrite(h, tr('สร้างใบจอง'))) return null;
      id = h.data.id;
      saved.current = { key, id, at: h.data.updated_at };
    }
    const up = all.filter(r => Number(r.qty) > 0 || r.l).map(r => ({ booking_id: id, item_id: r.id, qty: Number(r.qty) || 0, over_reason: r.chk.over > 0 ? String(r.why).trim() || null : null }));
    if (up.length && !checkWriteRows(await supabase.from('su_booking_lines').upsert(up, { onConflict: 'booking_id,item_id' }).select('id'), tr('บันทึกรายการจอง'))) return null;
    const h2 = await supabase.from('su_bookings').select('updated_at').eq('id', id).single();
    return checkWrite(h2, tr('อ่านใบจอง')) ? { id, at: h2.data.updated_at } : null;
  };
  const draft = async () => {
    setBusy(true);
    const r = await saveDraft();
    setBusy(false);
    if (r) { toast.success(tr('บันทึกร่างแล้ว')); setN(x => x + 1); }
  };
  const submit = async () => {
    if (needWhy.length) { toast.error(`${tr('ใส่เหตุผลรายการที่เกิน MAX ก่อน:')} ${needWhy.slice(0, 3).map(r => r.it.name).join(', ')}`); return; }
    const overs = booked.filter(r => r.chk.over > 0).length;
    if (!await askConfirm({ title: `${tr('ส่งจองรอบ')} ${month} · ${dept}`, message: `${booked.length} ${tr('รายการ')} · ${fmt(total)} ${tr('บาท')}${overs ? ` · ${tr('เกิน MAX')} ${overs} ${tr('รายการ (ผู้ดูแลอาจตีกลับ)')}` : ''} · ${tr('ในนามผู้จอง:')} ${fullName || '-'} · ${tr('ส่งแล้วแก้จำนวนเองไม่ได้')}`, okLabel: tr('ส่งจอง') })) return;
    setBusy(true);
    const r = await saveDraft();
    const res = r ? await supabase.rpc('su_submit_booking', { p_id: r.id, p_expected_updated: r.at }) : null;
    setBusy(false);
    if (!r) return;
    setN(x => x + 1);
    if (checkWrite(res, tr('ส่งใบจอง'))) toast.success(`${tr('ส่งจองแล้ว —')} ${res.data?.doc_no || ''}`);
  };
  const resend = async (l, qty, why) => {
    setBusy(true);
    const res = await supabase.rpc('su_resubmit_line', { p_line: l.id, p_qty: qty, p_reason: why || null });
    setBusy(false);
    if (!checkWrite(res, tr('แก้รายการที่ตีกลับ'))) return;
    toast.success(qty > 0 ? tr('ส่งใหม่แล้ว') : tr('ยกเลิกรายการแล้ว')); setPop(null); setN(x => x + 1);
  };
  const back = cur?.l?.decision === 'returned' && !open;
  const remove = async () => {
    if (curRow) { putGrid(padGrid(grid.filter((_, i) => i !== curRow.i))); pick.set(null); return; }
    if (editable) { setQty(cur, ''); setE(cur.id, { why: '' }); return; }
    if (await askConfirm({ title: tr('ยกเลิกรายการที่ถูกตีกลับ'), message: `${cur.it.name} × ${fmt(cur.l.qty)} · ${tr('รายการอื่นในใบเดินต่อตามเดิม')}`, okLabel: tr('ยกเลิกรายการ'), danger: true })) resend(cur.l, 0, '');
  };
  const fill = () => {
    const low = all.filter(r => r.qty === '' && r.it.mat_no && r.min != null && Number(r.have) <= Number(r.min) && topUpQty({ max: r.max, onHand: r.have }) > 0);
    if (!low.length) { toast.info(tr('ไม่มีรายการที่ถึง MIN และยังไม่ได้จอง')); return; }
    putGrid(padGrid(low.reduce((g, r) => putGridQty(g, r.it.mat_no, String(topUpQty({ max: r.max, onHand: r.have }))), grid)));
    toast.success(`${tr('เติมถึง MAX ให้')} ${low.length} ${tr('รายการที่ถึง MIN — ตรวจแล้วกดส่งจอง')}`);
  };
  const clear = async () => {
    if (await askConfirm({ title: tr('ล้างตารางจอง'), message: `${tr('เอาออกทุกแถวในตาราง — ใบที่บันทึกไว้ยังไม่เปลี่ยนจนกว่าจะบันทึกร่างหรือส่งจอง')}`, okLabel: tr('ล้าง'), danger: true })) putGrid(padGrid([]));
  };
  const ro = !cc ? 'เลือกหน่วยงานก่อน' : !can ? block : !ready ? 'กำลังโหลด…' : state.err ? 'โหลดข้อมูลไม่ครบ' : 'รอบนี้ส่งจองแล้ว';
  const toolRow = useSuTools([
    { key: 'add', label: 'เพิ่ม', disabled: busy || !editable, why: ro, onClick: () => setPop({ type: 'add' }) },
    { key: 'edit', label: 'แก้ไข', disabled: busy || !can || !back, why: !cur ? PICK_FIRST : 'แก้ได้เฉพาะรายการที่ถูกตีกลับ', onClick: () => setPop({ type: 'fix', l: cur.l, it: cur.it, qty: String(cur.l.qty), why: cur.l.over_reason || '' }) },
    { key: 'delete', label: 'ลบ', disabled: busy || !can || !(back || (editable && (curRow ? grid[curRow.i]?.mat || grid[curRow.i]?.qty : cur && cur.qty !== ''))), why: !cur && !curRow ? PICK_FIRST : 'รายการนี้ยังไม่ได้จอง', onClick: remove },
    open && { key: 'su-clear', label: 'ล้างตาราง', disabled: busy || !editable || !grid.some(r => r.mat || r.qty), why: editable ? 'ตารางว่างอยู่แล้ว' : ro, onClick: clear },
    open && { key: 'su-fill', label: 'เติมถึง MAX', disabled: busy || !editable, why: ro, onClick: fill },
    open && { key: 'su-draft', label: 'บันทึกร่าง', disabled: busy || !editable || !dirty || parsed.bad > 0, why: !editable ? ro : parsed.bad ? 'มีแถวที่ต้องแก้หรือลบก่อน' : 'ยังไม่มีการแก้ไข', onClick: draft },
    open && { key: 'su-send', label: 'ส่งจอง', primary: true, disabled: busy || !editable || !booked.length || parsed.bad > 0, why: !editable ? ro : parsed.bad ? 'มีแถวที่ต้องแก้หรือลบก่อน' : 'ใส่จำนวนที่จะจองก่อน', onClick: submit },
  ]);

  const status = (r) => {
    if (r.stage) { const m = LINE_META[r.stage]; return <><Chip tone={m.tone} title={r.l.confirm_note || undefined}>{tr(m.label)}</Chip>{r.l.confirm_note && !['done'].includes(r.stage) && <div style={{ ...muted, maxWidth: 260, margin: '0 auto' }} title={r.l.confirm_note}>{r.l.decision === 'reduced' ? `${tr(DECISION_META.reduced.label)} ${tr('เหลือ')} ${fmt(r.l.qty_confirmed)} · ` : ''}{r.l.confirm_note}</div>}</>; }
    if (r.chk.over > 0) return <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4, justifyItems: 'center' }}><Chip tone="bad">{tr('เกิน MAX')} {fmt(r.chk.over)}</Chip>{editable && <input style={{ ...inp, width: 220, padding: '4px 6px', fontSize: 12 }} value={r.why} onChange={e => setE(r.id, { why: e.target.value })} placeholder={tr('เหตุผลที่เกิน MAX (ต้องใส่)')} aria-label={`${tr('เหตุผลที่เกิน MAX (ต้องใส่)')} ${r.it.name}`} />}</div>;
    return Number(r.qty) > 0 ? <Chip tone="good">{tr('ไม่เกิน MAX')}</Chip> : <span style={muted}>—</span>;
  };

  return (
    <Body>
      <SuBar lead={lead}>
        {cc && open && <Segmented label={tr('วิธีกรอก')} value={view} onChange={setView} options={[{ value: 'grid', label: 'ตารางกรอก' }, { value: 'list', label: 'รายการของหน่วยงาน' }]} />}
      </SuBar>
      {toolRow}
      {!cc ? <Blank>{tr('เลือกหน่วยงานก่อน เพื่อเปิดใบจองของรอบนี้')}</Blank> : <>
        {state.err && ready && <Notice tone="bad">{tr('โหลดใบจองไม่สำเร็จ:')} {state.err}</Notice>}
        {ready && !can && <Notice tone="info">{block}</Notice>}
        {ready && doc?.status === 'rejected' && <Notice tone="bad">{tr('ใบถูกตีกลับ:')} {doc.reject_reason || '—'}</Notice>}
        {ready && open && isLateBooking(month, getWorkDate()) && <Notice tone="warn">{tr('เลยวันจองของรอบนี้แล้ว (วันที่ 1–7 ของเดือนก่อนหน้า) — ยังส่งได้ แต่ของอาจมาไม่ทัน')}</Notice>}
        {ready && (
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 13 }}>
            {doc && !open ? <Chip tone="good">{doc.doc_no} · {tr('ส่งจองแล้ว')}</Chip> : <Chip tone="none">{doc ? tr('ร่าง') : tr('ยังไม่ส่ง')}</Chip>}
            <span>{tr('จอง')} <b>{booked.length}</b> {tr('รายการ')} · <b>{fmt(total)}</b> {tr('บาท')}{noPrice ? ` · ${noPrice} ${tr('รายการยังไม่มีราคา')}` : ''}</span>
            {state.budget === undefined ? <span style={{ color: toneVar('bad') }}>{tr('อ่านงบไม่สำเร็จ')}</span> : bs.state !== 'no_budget' && <span style={{ color: toneVar(bs.state === 'over' ? 'bad' : bs.state === 'near' ? 'warn' : 'good') }}>{tr('งบ')} {fmt(state.budget)} {tr('บาท')} · {Math.round(bs.pct * 100)}%</span>}
            {open && win && <span style={muted}>{tr('รอบที่เปิดอยู่')} {win.month} · {tr('ปิดรับ')} {win.deadline}</span>}
          </div>)}
        {ready && open && parsed.bad > 0 && <Notice tone="warn">{BAD_ROWS(parsed.bad)}{!asGrid ? ` · ${tr('ดูที่ ตารางกรอก')}` : ''}</Notice>}
        {ready && reg.err && <Notice tone="bad">{tr('โหลดทะเบียนวัสดุไม่สำเร็จ:')} {reg.err}</Notice>}
        {ready && asGrid && editable && <span style={muted}>{tr('คัดลอกเลข MAT และจำนวนจาก Excel แล้ววางที่ช่อง Material แถวแรก (Ctrl+V)')}</span>}
        {!ready ? <Blank>{tr('กำลังโหลด…')}</Blank> : asGrid ? (
          <BookGrid key={key} rows={grid} info={parsed.rows} itemOf={itemOf} known={[...base.items, ...(reg.rows || [])].map(i => i.mat_no).filter(Boolean)} editable={editable && !busy} onRows={putGrid} pick={pick} statusOf={status}
            onAddDept={item => setPop({ type: 'add', item })} />
        ) : !rows.length ? !state.err && <Blank>{q ? tr('ไม่พบรายการที่ค้นหา') : tr('หน่วยงานนี้ยังไม่มีรายการ — กดเพิ่มที่แถบเครื่องมือ')}</Blank> : (
          <Table cols={open ? [...ITEM_COLS, 'ยกมา', 'MAX', 'จองได้ไม่เกิน', 'จอง', 'ยกมา + จอง', 'สถานะ'] : [...ITEM_COLS, 'ยกมา', 'MAX', 'จอง', 'ให้', 'ได้รับแล้ว', 'สถานะ']}>
            {rows.map(r => (
              <tr key={r.id} {...pick.row(r)}>
                <ItemTds it={r.it} unit={r.it.uom || ''} /><td style={{ ...num, fontWeight: 700 }}>{fmt(r.have)}</td><td style={num}>{fmt(r.max)}</td>
                {open ? <><td style={num}>{fmt(r.room)}</td>
                  <td style={num}>{editable ? <QtyInput bad={r.bad || r.chk.over > 0} value={r.qty} onChange={e => setQty(r, e.target.value)} aria-label={`${tr('จอง')} ${r.it.name}`} /> : fmt(r.qty)}</td>
                  <td style={{ ...num, color: r.chk.over > 0 ? 'var(--red)' : undefined }}>{Number(r.qty) > 0 ? fmt(r.chk.after) : '—'}</td></>
                  : <><td style={num}>{fmt(r.qty)}</td><td style={num}>{r.l?.decision && r.l.decision !== 'returned' ? fmt(r.l.qty_confirmed) : '—'}</td><td style={num}>{fmt(r.l?.received_qty)}</td></>}
                <td style={{ ...td, textAlign: 'center' }}>{status(r)}</td>
              </tr>))}
          </Table>)}
        {ready && !open && <span style={muted}>{tr('รอบนี้ส่งแล้ว — ของเพิ่มระหว่างเดือนใช้ เบิก › เลือกของ หรือจองรอบถัดไป')}</span>}
      </>}

      {pop?.type === 'add' && <AddDeptItem cc={cc} dept={dept} item={pop.item} have={new Set(all.map(r => r.id))} onClose={() => setPop(null)} onDone={() => { setPop(null); reloadItems(); }} />}
      {pop?.type === 'fix' && (() => { const v = Number(pop.qty), bad = !(v > 0) || v > Number(pop.l.qty); return (
        <Modal title={tr('แก้รายการที่ตีกลับ')} sub={pop.it.name} busy={busy} onClose={() => setPop(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setPop(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" disabled={busy || bad} onClick={() => resend(pop.l, v, pop.why.trim())}>{tr('ส่งใหม่')}</BusyButton></>}>
          <Body><Notice tone="bad">{tr('ผู้ดูแลแจ้ง:')} {pop.l.confirm_note || '—'}</Notice>
            <Field label={tr('จำนวนใหม่')}><QtyInput style={{ width: '100%' }} bad={bad} max={pop.l.qty} value={pop.qty} onChange={e => setPop(p => ({ ...p, qty: e.target.value }))} /></Field>
            {bad && <span style={{ fontSize: 12, color: 'var(--red)' }}>{tr('ต้องมากกว่า 0 และไม่เกิน')} {fmt(pop.l.qty)}</span>}
            <Field label={tr('เหตุผล (ถ้ายังเกิน MAX)')}><input style={inp} value={pop.why} onChange={e => setPop(p => ({ ...p, why: e.target.value }))} /></Field></Body>
        </Modal>); })()}
    </Body>
  );
}
