/* ══ 🧮 Store Usage › รับเข้า › รวมสั่งซื้อ (26/12 · คำสั่ง user "รวม เพิ่ม แก้ไข จำนวน และสั่งซื้อ สถานะ สั่งซื้อ รอของเข้า ได้รับของ") ══
   · ตารางบน = รวมทุกหน่วยงานต่อรายการ + จำนวนสั่ง (แก้ในช่องได้) + สถานะ · เลือกแถว = แยกตามหน่วยงาน + ปุ่มตัดสินรายการที่เกิน MAX
   · จำนวนสั่งที่เสนอ = `combineBookings` (ค้างจ่ายทุกรอบ − สโตร์มี − สั่งแล้วรอรับ · ปัดตามแพ็ก) · ที่ผู้ดูแลแก้ = ร่างในเครื่องจนกดสั่งซื้อ
   🔴 ตัดสินต้องมีเหตุผลทุกครั้งยกเว้น "ให้ผ่าน" · ใบที่ตัวเองเปิดตัดสินไม่ได้ (DB บังคับ `su_decide_lines`) */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import StepFlow from '../../components/StepFlow';
import { toast } from '../../components/Toast';
import { checkWrite } from '../../utils/dbWrite';
import { fetchAllPages, fetchByIds } from '../../utils/fetchByIds';
import { xlsxDocName } from '../../utils/csvDoc';
import { lineValue } from '../../utils/storeUsage';
import { combineBookings, maxCheck, orderStage, orderSteps, ORDER_META, DECISION_META } from '../../utils/suFlow';
import { tr } from '../../utils/i18n';
import { inp, td, num, fmt, fmtTs, muted, Chip, Notice, ItemLabel, ItemTds, ITEM_COLS, Table, QtyInput, SuBar, Body, Blank, useSuPick, useSuTools, PICK_FIRST } from './suUi';
import Field from '../../components/Field';
import { BOOK_COLS, ORDER_LINE_COLS, loadBookingLines, loadRequestLines, loadOnOrder, orderLeft, ccLabel, hit, NOT_KEEPER } from './suData';
import SuItemPick from './itemPick';

const ACT = {
  pass: { title: 'ให้ผ่าน' }, return: { title: 'ตีกลับ', hint: 'เหตุผลที่ตีกลับ (ต้องใส่)' },
  reduce: { title: 'ลดจำนวน', hint: 'เหตุผลที่ลด (ต้องใส่)' }, over: { title: 'ให้เกิน MAX', hint: 'เหตุผลที่ให้เกิน MAX (ต้องใส่)' },
};
const readPlan = (m) => { try { return JSON.parse(sessionStorage.getItem(`su_plan:${m}`) || '{}') || {}; } catch { return {}; } };

export default function OrderTab({ lead, month, ccRows, q, tick, uid, fullName, keeper }) {
  const [n, setN] = useState(0);
  const [data, setData] = useState(null);
  const [plan, setPlan] = useState(() => readPlan(month));   // item_id → { qty, it? } · it = รายการที่ผู้ดูแลเพิ่มเอง
  const [stF, setStF] = useState('');
  const [pop, setPop] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { try { sessionStorage.setItem(`su_plan:${month}`, JSON.stringify(plan)); } catch { /* โหมดส่วนตัว = ร่างไม่จำ */ } }, [month, plan]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [mine, open, rq, oo, ol] = await Promise.all([
        fetchAllPages(() => supabase.from('su_bookings').select(BOOK_COLS).eq('month', month)),
        fetchAllPages(() => supabase.from('su_bookings').select(BOOK_COLS).eq('status', 'approved').neq('month', month)),
        fetchAllPages(() => supabase.from('su_requests').select('id').eq('status', 'approved')),
        loadOnOrder(),
        fetchAllPages(() => supabase.from('su_order_lines').select(ORDER_LINE_COLS).eq('su_orders.month', month)),
      ]);
      const docs = [...mine.rows, ...open.rows];
      const [ln, rl] = await Promise.all([loadBookingLines(docs.filter(d => !['draft', 'rejected'].includes(d.status)).map(d => d.id)), loadRequestLines(rq.rows.map(r => r.id))]);
      const items = [...new Set(ln.rows.map(l => l.item_id))];
      const ci = items.length ? await fetchByIds(items, c => supabase.from('su_cc_items').select('id, cost_center, item_id, on_hand, max_qty').in('item_id', c)) : { rows: [], error: null };
      if (!alive) return;
      setData({ docs, lines: ln.rows, requests: rl.rows, onOrder: oo.map, openLines: oo.rows, orderLines: ol.rows, cc: new Map(ci.rows.map(c => [`${c.cost_center}|${c.item_id}`, c])),
        err: String(mine.error || open.error || rq.error || oo.error || ol.error || ln.error || rl.error || ci.error || '') });
    })();
    return () => { alive = false; };
  }, [month, tick, n]);

  const all = useMemo(() => {
    if (!data) return [];
    const list = combineBookings({ month, docs: data.docs, lines: data.lines, requests: data.requests, onOrder: data.onOrder, orderLines: data.orderLines });
    const has = new Set(list.map(a => a.item_id));
    for (const [id, p] of Object.entries(plan)) if (p.it && !has.has(id)) list.push({ item_id: id, it: p.it, booked: 0, wait: 0, returned: 0, passed: 0, left: 0, otherLeft: 0, lines: [], orders: [], ordered: 0, received: 0, out: 0, need: 0, onOrder: data.onOrder[id] || 0, extra: true });
    return list.map(a => {
      const pl = plan[a.item_id], expired = pl?.qty != null && pl.base != null && pl.base !== `${a.onOrder ?? 0}|${a.need ?? ''}`;
      const text = (expired ? null : pl?.qty) ?? (a.need > 0 ? String(a.need) : '');
      const bad = text !== '' && !(Number(text) >= 0), qty = bad ? 0 : Number(text) || 0;
      return { ...a, text, expired, bad, qty, stage: orderStage(a, qty), depts: new Set(a.lines.map(l => l.doc.cost_center)).size,
        lines: a.lines.map(l => { const c = data.cc.get(`${l.doc.cost_center}|${l.item_id}`); return { ...l, own: c, chk: maxCheck({ onHand: c?.on_hand ?? 0, max: c?.max_qty, qty: l.qty, issued: l.issued_qty }) }; })
          .sort((x, y) => String(x.doc.cost_center).localeCompare(String(y.doc.cost_center), 'en', { numeric: true })) };
    }).sort((x, y) => String(x.it.name).localeCompare(String(y.it.name), 'th'));
  }, [data, month, plan]);
  const rows = all.filter(a => (!stF || a.stage === stF) && hit(q, a.it.name, a.it.mat_no, ...a.lines.map(l => ccLabel(ccRows, l.doc.cost_center))));
  const pick = useSuPick(rows, a => a.item_id);
  const cur = pick.cur;
  const buy = all.filter(a => a.qty > 0);
  const failed = !!data?.err;
  const nWait = all.reduce((s, a) => s + a.lines.filter(l => l.doc.status === 'approved' && !l.decision).length, 0);
  const drafts = (data?.docs || []).filter(d => d.month === month && d.status === 'draft').length;
  /* ร่างจำนวนจำยอดตอนพิมพ์ไว้ด้วย — มีคนสั่งไปแล้ว/ยอดที่ต้องการเปลี่ยน = ร่างหมดอายุ กลับไปใช้ยอดที่ระบบเสนอ (กันสั่งซ้ำ · 02/01/2027) */
  const baseOf = (a) => `${a.onOrder ?? 0}|${a.need ?? ''}`;
  const setQty = (id, o) => { const a = all.find(x => x.item_id === id); setPlan(p => ({ ...p, [id]: { ...p[id], ...o, base: a ? baseOf(a) : `${data?.onOrder?.[id] || 0}|0` } })); };
  const expired = all.filter(a => a.expired).map(a => a.item_id).join(',');
  useEffect(() => {
    if (!expired) return;
    const ids = expired.split(',');
    setPlan(p => Object.fromEntries(Object.entries(p).filter(([id]) => !ids.includes(id))));
    toast.info(`${ids.length} ${tr('รายการมีการสั่งซื้อหรือยอดจองเปลี่ยนหลังจากที่พิมพ์ไว้ — ใช้จำนวนที่ระบบเสนอใหม่')}`);
  }, [expired]);

  const run = async (fn, args, label, done) => {
    setBusy(true);
    const res = await supabase.rpc(fn, args);
    setBusy(false);
    setN(x => x + 1);
    if (!checkWrite(res, label)) return false;
    toast.success(typeof done === 'function' ? done(res.data) : done); setPop(null);
    return true;
  };
  const order = async () => {
    if (await run('su_open_order', { p_month: month, p_lines: buy.map(a => ({ item_id: a.item_id, qty: a.qty, need: a.left + a.otherLeft, seen_on_order: a.onOrder })) }, tr('สั่งซื้อ'), r => `${tr('สั่งซื้อแล้ว')} ${r?.order_no || ''} · ${r?.lines} ${tr('รายการ')}`)) setPlan({});
  };
  const orders = useMemo(() => { const m = new Map(); for (const l of data?.openLines || []) { if (!m.has(l.order_id)) m.set(l.order_id, { ...l.su_orders, lines: [] }); m.get(l.order_id).lines.push(l); } return [...m.values()].sort((a, b) => String(a.order_no).localeCompare(String(b.order_no))); }, [data]);
  const rcvQty = (o) => Object.fromEntries(o.lines.map(l => [l.id, String(orderLeft(l))]));
  const openRcv = () => { const o = orders.find(x => cur && x.lines.some(l => l.item_id === cur.item_id)) || orders[0]; setPop({ type: 'receive', id: o.id, dn: '', qty: rcvQty(o) }); };
  const act = (l, action) => setPop({ type: 'act', l, action, qty: String(action === 'reduce' ? l.chk.room || '' : l.qty), note: action === 'return' && l.chk.over > 0 ? `${tr('มีอยู่')} ${fmt(l.own?.on_hand ?? 0)} + ${tr('จอง')} ${fmt(l.qty)} ${tr('เกิน MAX')} ${fmt(l.own?.max_qty)}` : '' });

  /* 📤 ยอดรวม (Excel) — ทุกรายการของรอบ ไม่ขึ้นกับช่องค้นหา · ช่องว่าง = ยังไม่มีข้อมูล ห้ามเป็น 0 */
  const exportXlsx = async () => {
    setBusy(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const v = (a) => lineValue(a.qty, a.it.unit_price);
      const ws = XLSX.utils.aoa_to_sheet([[`รวมสั่งซื้อ Store Usage รอบ ${month}`],
        ['Material', 'รายการ', 'หน่วย', 'จากกี่หน่วยงาน', 'จองรวม', 'รอตัดสิน', 'ตีกลับ', 'ยอดที่ผ่าน', 'ค้างจ่ายรอบอื่น/ใบเบิก', 'สโตร์มี', 'สั่งทีละ', 'จะสั่ง', 'สั่งแล้ว', 'ได้รับแล้ว', 'ค้างรับ', 'สถานะ', 'เงื่อนไขสั่ง', 'ราคา/หน่วย', 'มูลค่าที่จะสั่ง'],
        ...all.map(a => [a.it.mat_no || '', a.it.name || '', a.it.uom || '', a.depts, a.booked, a.wait, a.returned, a.passed, a.otherLeft, a.it.store_qty ?? null, a.it.pack_qty ?? null, a.qty, a.ordered, a.received, a.out, ORDER_META[a.stage].label, a.it.order_rule || '', a.it.unit_price ?? null, v(a)]),
        [], ['', 'รวมมูลค่าที่จะสั่ง (เฉพาะที่มีราคา)', ...Array(16).fill(''), all.reduce((s, a) => s + (v(a) || 0), 0)]]);
      ws['!cols'] = [12, 44, 8, 13, 9, 9, 8, 10, 18, 9, 9, 9, 9, 10, 9, 14, 16, 11, 14].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws, 'รวมสั่งซื้อ');
      const det = [['CC', 'หน่วยงาน', 'ผู้จอง', 'Material', 'รายการ', 'หน่วย', 'มีอยู่', 'จอง', 'MAX', 'ผลตัดสิน', 'ให้', 'จ่ายแล้ว', 'เหตุผล', 'ผู้ตัดสิน']];
      for (const a of all) for (const l of a.lines) det.push([l.doc.cost_center, ccLabel(ccRows, l.doc.cost_center), l.doc.created_by_name || '', a.it.mat_no || '', a.it.name || '', a.it.uom || '', l.own?.on_hand ?? null, Number(l.qty), l.own?.max_qty ?? null, DECISION_META[l.decision]?.label || 'รอตัดสิน', l.qty_confirmed ?? null, Number(l.issued_qty) || 0, l.confirm_note || l.over_reason || '', l.decided_by_name || '']);
      const ws2 = XLSX.utils.aoa_to_sheet(det);
      ws2['!cols'] = [12, 24, 20, 12, 44, 8, 8, 8, 8, 12, 8, 9, 36, 20].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws2, 'แยกหน่วยงาน');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['รวมสั่งซื้อ', `รอบ ${month} · ส่งออก ${fmtTs(new Date())} โดย ${fullName || '-'}`],
        ['จะสั่ง', 'ระบบเสนอ = ค้างจ่ายทุกรอบ − สโตร์มี − สั่งแล้วรอรับ ปัดขึ้นตามแพ็ก · ผู้ดูแลแก้ได้'], ['ช่องว่าง', 'ยังไม่มีข้อมูล (ไม่ใช่ 0)']]), 'คำอธิบาย');
      XLSX.writeFile(wb, xlsxDocName('xlsx_su_purchase_sum', `su_purchase_${month}`));
    } catch (e) { toast.error(`${tr('ส่งออก Excel ไม่สำเร็จ')}: ${e?.message || e}`); }
    setBusy(false);
  };

  const ro = !keeper ? NOT_KEEPER : !data ? 'กำลังโหลด…' : failed ? 'โหลดข้อมูลไม่ครบ — ยังไม่ให้สั่งซื้อ' : '';
  const curOut = cur ? cur.orders.filter(l => orderLeft(l) > 0) : [];
  const toolRow = useSuTools([
    { key: 'export', label: 'ดาวน์โหลด', disabled: busy || !all.length || failed, onClick: exportXlsx },
    { key: 'add', label: 'เพิ่ม', disabled: busy || !!ro, why: ro, onClick: () => setPop({ type: 'add', item: null, qty: '' }) },
    { key: 'edit', label: 'แก้ไข', disabled: busy || !!ro || !cur, why: ro || PICK_FIRST, onClick: () => setPop({ type: 'qty', a: cur, qty: cur.text }) },
    { key: 'delete', label: 'ลบ', disabled: busy || !!ro || !cur || !(cur.qty > 0 || cur.extra || curOut.length), why: ro || (!cur ? PICK_FIRST : 'รายการนี้ไม่มียอดที่จะสั่งหรือรอของ'),
      onClick: () => (cur.extra ? setPlan(p => { const x = { ...p }; delete x[cur.item_id]; return x; }) : cur.qty > 0 ? setQty(cur.item_id, { qty: '0' }) : setPop({ type: 'close', a: cur, l: curOut[0], why: '' })) },
    { key: 'su-receive', label: 'รับของ', disabled: busy || !!ro || !orders.length, why: ro || 'ยังไม่มีใบสั่งซื้อที่รอของ', onClick: openRcv },
    { key: 'su-order', label: 'สั่งซื้อ', primary: true, disabled: busy || !!ro || !buy.length || all.some(a => a.bad), why: ro || 'ยังไม่มีจำนวนที่จะสั่ง', onClick: () => setPop({ type: 'order' }) },
  ]);
  const o = pop?.type === 'receive' ? orders.find(x => x.id === pop.id) : null;
  const rv = (l) => (pop.qty[l.id] === '' ? 0 : Number(pop.qty[l.id]));
  const rbad = (l) => !(rv(l) >= 0) || rv(l) > orderLeft(l);
  const cancel = <button type="button" className="pg-btn" disabled={busy} onClick={() => setPop(null)}>{tr('ยกเลิก')}</button>;

  return (
    <Body>
      <SuBar lead={lead} onClear={stF ? () => setStF('') : undefined}>
        <select value={stF} onChange={e => setStF(e.target.value)} aria-label={tr('สถานะสั่งซื้อ')}><option value="">{tr('ทุกสถานะ')}</option>{Object.entries(ORDER_META).map(([k, m]) => <option key={k} value={k}>{tr(m.label)}</option>)}</select>
      </SuBar>
      {toolRow}
      {failed && <Notice tone="bad">{tr('โหลดใบจองไม่สำเร็จ:')} {data.err}</Notice>}
      {!keeper && <Notice tone="info">{tr(NOT_KEEPER)}</Notice>}
      {keeper && nWait > 0 && <Notice tone="warn">{tr('รอตัดสินเกิน MAX')} {nWait} {tr('รายการ — ยังไม่รวมในจำนวนสั่ง')}</Notice>}
      {!data ? <Blank>{tr('กำลังโหลด…')}</Blank> : !rows.length ? !failed && <Blank>{q || stF ? tr('ไม่พบรายการที่ค้นหา') : `${tr('ยังไม่มีหน่วยงานส่งจองรอบ')} ${month}`}{drafts ? ` · ${tr('ยังเป็นร่าง')} ${drafts} ${tr('ใบ')}` : ''}</Blank> : (
        <Table cols={[...ITEM_COLS, 'จากกี่หน่วยงาน', 'จองรวม', 'สโตร์มี', 'จำนวนสั่ง', 'ได้รับแล้ว', 'ค้างรับ', 'สถานะ']} maxHeight={cur ? 380 : undefined}>
          {rows.map(a => (
            <tr key={a.item_id} {...pick.row(a)}>
              <ItemTds it={a.it} unit={Number(a.it.pack_qty) > 1 ? `${tr('แพ็กละ')} ${fmt(a.it.pack_qty)}` : a.it.uom || ''} />
              <td style={num}>{a.extra || !a.depts ? tr('เพิ่มเอง') : a.depts}</td><td style={num}>{fmt(a.booked)}</td><td style={num}>{fmt(a.it.store_qty)}</td>
              <td style={num}>{keeper && !failed && (a.qty > 0 || a.need > 0 || a.extra || a.text !== '')
                ? <QtyInput bad={a.bad} value={a.text} onChange={e => setQty(a.item_id, { qty: e.target.value })} aria-label={`${tr('จำนวนสั่ง')} ${a.it.name}`} /> : a.ordered > 0 ? fmt(a.ordered) : a.need == null ? '—' : fmt(a.qty)}
                {a.ordered > 0 && a.qty > 0 && <div style={muted}>{tr('สั่งแล้ว')} {fmt(a.ordered)}</div>}</td>
              <td style={num}>{a.ordered > 0 || a.received > 0 ? fmt(a.received) : '—'}</td><td style={{ ...num, fontWeight: 700 }}>{a.ordered > 0 ? fmt(a.out) : '—'}</td>
              <td style={{ ...td, textAlign: 'center' }}><Chip tone={ORDER_META[a.stage].tone}>{tr(ORDER_META[a.stage].label)}</Chip></td>
            </tr>))}
        </Table>)}

      {cur && (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'baseline' }}><b>{cur.it.name}</b>
            <span style={muted}>{[cur.otherLeft > 0 && `${tr('รวมค้างจ่ายรอบอื่น/ใบเบิก')} ${fmt(cur.otherLeft)}`, cur.need == null && tr('ไม่รู้ยอดในสโตร์ — นับที่ คลัง › ปรับสต๊อก ก่อน'), cur.it.order_rule, ...cur.orders.map(l => `${l.su_orders.order_no} · ${l.su_orders.created_by_name || ''} ${fmtTs(l.su_orders.created_at)}${l.close_reason ? ` · ${tr('เลิกรอ:')} ${l.close_reason}` : ''}`)].filter(Boolean).join(' · ')}</span></div>
          <StepFlow steps={orderSteps(cur.stage)} waiting={ORDER_META[cur.stage]?.wait && tr(ORDER_META[cur.stage].wait)} />
          {cur.lines.length > 0 && (
            <Table cols={['หน่วยงาน', 'ยกมา', 'จอง', 'MAX', 'จำนวนที่ให้', 'ผลตัดสิน', 'เหตุผล']}>
              {cur.lines.map(l => {
                const dm = DECISION_META[l.decision], own = !!uid && l.doc.created_by === uid, can = keeper && !failed && l.doc.status === 'approved' && !own && !(Number(l.issued_qty) > 0) && l.decision !== 'dropped';
                return (
                  <tr key={l.id}><td style={td}>{ccLabel(ccRows, l.doc.cost_center)}<div style={muted}>{l.doc.created_by_name || ''}</div></td><td style={num}>{fmt(l.own?.on_hand ?? 0)}</td><td style={num}>{fmt(l.qty)}</td><td style={num}>{fmt(l.own?.max_qty)}</td>
                    <td style={{ ...num, fontWeight: 700 }}>{dm && l.decision !== 'returned' ? fmt(l.qty_confirmed) : '—'}</td>
                    <td style={td}><span style={{ display: 'inline-flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      {dm ? <Chip tone={dm.tone}>{tr(dm.label)}</Chip> : l.chk.over > 0 ? <Chip tone="bad">{tr('เกิน MAX')} {fmt(l.chk.over)}</Chip> : <Chip tone="warn">{tr('รอตัดสิน')}</Chip>}
                      {!dm && own && <span style={muted}>{tr('ใบที่คุณเปิดเอง — ให้ผู้ดูแลอีกคนตัดสิน')}</span>}
                      {can && !dm && <><button type="button" className="pg-btn sm danger" disabled={busy} onClick={() => act(l, 'return')}>{tr('ตีกลับ')}</button>
                        {(l.chk.over === 0 || l.chk.room > 0) && <button type="button" className="pg-btn sm" disabled={busy} onClick={() => act(l, 'reduce')}>{l.chk.over > 0 ? `${tr('ลดเหลือ')} ${fmt(l.chk.room)}` : tr('ลดจำนวน')}</button>}
                        <button type="button" className="pg-btn sm" disabled={busy} onClick={() => act(l, l.chk.over > 0 ? 'over' : 'pass')}>{l.chk.over > 0 ? tr('ให้เกิน MAX') : tr('ให้ผ่าน')}</button></>}
                      {can && dm && <button type="button" className="pg-btn sm" disabled={busy} onClick={() => act(l, l.decision === 'returned' ? (l.chk.over > 0 ? 'over' : 'pass') : 'reduce')}>{tr('เปลี่ยน')}</button>}
                    </span></td>
                    <td style={td} title={l.confirm_note || l.over_reason || ''}>{l.confirm_note || l.over_reason || '—'}</td></tr>);
              })}
            </Table>)}
        </div>)}

      {pop?.type === 'act' && (() => {
        const { l, action } = pop, v = Number(pop.qty), after = maxCheck({ onHand: l.own?.on_hand ?? 0, max: l.own?.max_qty, qty: v, issued: l.issued_qty });
        const bad = action === 'reduce' && (!(v > 0) || v > Number(l.qty) || after.over > 0), acts = ['return', 'reduce', l.chk.over > 0 ? 'over' : 'pass'];
        return (
          <Modal title={tr('ตัดสินรายการจอง')} sub={`${l.su_items?.name} · ${ccLabel(ccRows, l.doc.cost_center)}`} busy={busy} onClose={() => setPop(null)}
            footer={<>{cancel}<BusyButton variant="primary" disabled={busy || bad || (action !== 'pass' && !pop.note.trim())} onClick={() => run('su_decide_lines', { p_lines: [{ id: l.id, action, ...(action === 'reduce' ? { qty: v } : null), note: pop.note.trim() }] }, tr(ACT[action].title), `${tr(ACT[action].title)} · ${tr('บันทึกแล้ว')}`)}>{tr(ACT[action].title)}</BusyButton></>}>
            <Body>
              <div style={{ fontSize: 13 }}>{tr('ยกมา')} <b>{fmt(l.own?.on_hand ?? 0)}</b> + {tr('จอง')} <b>{fmt(l.qty)}</b> = <b>{fmt(l.chk.after)}</b> · MAX <b>{fmt(l.own?.max_qty)}</b></div>
              {l.over_reason && <Notice tone="info">{tr('หน่วยงานแจ้ง:')} {l.over_reason}</Notice>}
              <Field label={tr('ผลตัดสิน')}><select value={action} onChange={e => setPop(p => ({ ...p, action: e.target.value, qty: String(e.target.value === 'reduce' ? l.chk.room || '' : l.qty) }))}>{acts.map(k => <option key={k} value={k}>{tr(ACT[k].title)}</option>)}</select></Field>
              {action === 'reduce' && <Field label={tr('จำนวนที่ให้')}><QtyInput style={{ width: '100%' }} bad={bad} value={pop.qty} onChange={e => setPop(p => ({ ...p, qty: e.target.value }))} /></Field>}
              {bad && pop.qty !== '' && <span style={{ fontSize: 12, color: 'var(--red)' }}>{after.over > 0 ? `${tr('ยังเกิน MAX อยู่')} ${fmt(after.over)}` : `${tr('ต้องมากกว่า 0 และไม่เกิน')} ${fmt(l.qty)}`}</span>}
              {action !== 'pass' && <Field label={tr(ACT[action].hint)}><textarea rows={2} style={{ ...inp, height: 'auto' }} value={pop.note} onChange={e => setPop(p => ({ ...p, note: e.target.value }))} /></Field>}
              <span style={muted}>{tr('ในนามผู้ดูแล:')} {fullName || '-'}</span>
            </Body>
          </Modal>);
      })()}
      {pop?.type === 'add' && (
        <Modal title={tr('เพิ่มรายการที่จะสั่ง')} sub={`${tr('รอบ')} ${month}`} onClose={() => setPop(null)}
          footer={<>{cancel}<button type="button" className="pg-btn primary" disabled={!pop.item || !(Number(pop.qty) > 0)} onClick={() => { setQty(pop.item.id, { qty: pop.qty, it: pop.item }); setPop(null); }}>{tr('เพิ่ม')}</button></>}>
          <div style={{ minHeight: 240 }}><Body><Field label={tr('รายการ')}><SuItemPick value={pop.item?.id} skip={new Set(all.map(a => a.item_id))} onPick={item => setPop(p => ({ ...p, item }))} /></Field>
            <Field label={tr('จำนวนสั่ง')}><QtyInput style={{ width: '100%' }} value={pop.qty} onChange={e => setPop(p => ({ ...p, qty: e.target.value }))} /></Field></Body></div>
        </Modal>)}
      {pop?.type === 'qty' && (
        <Modal title={tr('แก้จำนวนสั่ง')} sub={pop.a.it.name} onClose={() => setPop(null)}
          footer={<>{cancel}<button type="button" className="pg-btn primary" disabled={!(Number(pop.qty) >= 0) || pop.qty === ''} onClick={() => { setQty(pop.a.item_id, { qty: pop.qty }); setPop(null); }}>{tr('บันทึก')}</button></>}>
          <Body><Field label={tr(pop.a.ordered > 0 ? 'จำนวนที่จะสั่งเพิ่ม' : 'จำนวนสั่ง')}><QtyInput style={{ width: '100%' }} value={pop.qty} onChange={e => setPop(p => ({ ...p, qty: e.target.value }))} /></Field>
            <span style={muted}>{tr('ระบบเสนอ')} {fmt(pop.a.need)} · {tr('ต้องใช้')} {fmt(pop.a.left + pop.a.otherLeft)} · {tr('สโตร์มี')} {fmt(pop.a.it.store_qty)} · {tr('รอของเข้า')} {fmt(pop.a.onOrder)}</span></Body>
        </Modal>)}
      {pop?.type === 'close' && (
        <Modal title={tr('เลิกรอของรายการนี้')} sub={`${pop.a.it.name} · ${pop.l.su_orders.order_no}`} busy={busy} onClose={() => setPop(null)}
          footer={<>{cancel}<BusyButton variant="primary" disabled={busy || !pop.why.trim()} onClick={() => run('su_close_order_line', { p_id: pop.l.id, p_reason: pop.why.trim() }, tr('เลิกรอของ'), tr('เลิกรอแล้ว — ยอดที่ขาดกลับไปรอสั่งซื้อใหม่'))}>{tr('เลิกรอ')} {fmt(orderLeft(pop.l))}</BusyButton></>}>
          <Body><Field label={tr('เหตุผล (ต้องใส่)')}><textarea rows={2} style={{ ...inp, height: 'auto' }} value={pop.why} onChange={e => setPop(p => ({ ...p, why: e.target.value }))} /></Field></Body>
        </Modal>)}
      {pop?.type === 'order' && (
        <Modal title={`${tr('สั่งซื้อรอบ')} ${month}`} sub={`${buy.length} ${tr('รายการ')} · ${tr('ในนามผู้ดูแล:')} ${fullName || '-'}`} busy={busy} onClose={() => setPop(null)} footer={<>{cancel}<BusyButton variant="primary" disabled={busy} onClick={order}>{tr('ยืนยันสั่งซื้อ')}</BusyButton></>}>
          <Body>{nWait > 0 && <Notice tone="warn">{tr('รอตัดสินเกิน MAX')} {nWait} {tr('รายการ — ยังไม่รวมในจำนวนสั่ง')}</Notice>}
            <Table cols={['รายการ', 'ต้องใช้', 'สโตร์มี', 'จำนวนสั่ง']}>{buy.map(a => <tr key={a.item_id}><td style={td}><ItemLabel it={a.it} /></td><td style={num}>{fmt(a.left + a.otherLeft)}</td><td style={num}>{fmt(a.it.store_qty)}</td><td style={{ ...num, fontWeight: 800 }}>{fmt(a.qty)} {a.it.uom}</td></tr>)}</Table></Body>
        </Modal>)}
      {o && (
        <Modal title={tr('รับของเข้าสโตร์')} sub={`${o.order_no} · ${tr('รอบ')} ${o.month}`} busy={busy} onClose={() => setPop(null)}
          footer={<>{cancel}<BusyButton variant="primary" disabled={busy || o.lines.some(rbad) || !o.lines.some(l => rv(l) > 0)} onClick={() => run('su_receive_order', { p_id: o.id, p_note: pop.dn.trim() ? `ใบส่งของ ${pop.dn.trim()}` : null, p_lines: o.lines.filter(l => rv(l) > 0).map(l => ({ id: l.id, qty: rv(l) })) }, tr('รับของเข้าสโตร์'), r => (r?.left ? `${tr('รับแล้ว — ยังค้างรับ')} ${r.left} ${tr('รายการ')}` : tr('รับครบทั้งใบแล้ว')))}>{tr('รับของ')}</BusyButton></>}>
          <Body>
            {orders.length > 1 && <Field label={tr('ใบสั่งซื้อ')}><select value={o.id} onChange={e => { const x = orders.find(y => y.id === e.target.value); setPop(p => ({ ...p, id: x.id, qty: rcvQty(x) })); }}>{orders.map(x => <option key={x.id} value={x.id}>{x.order_no} · {x.month}</option>)}</select></Field>}
            <Field label={tr('เลขที่ใบส่งของ')}><input style={inp} value={pop.dn} onChange={e => setPop(p => ({ ...p, dn: e.target.value }))} /></Field>
            <Table cols={['รายการ', 'สั่ง', 'ค้างรับ', 'รับครั้งนี้']}>
              {o.lines.filter(l => orderLeft(l) > 0).map(l => <tr key={l.id}><td style={td}><ItemLabel it={l.su_items} sub={l.su_items?.uom} /></td><td style={num}>{fmt(l.qty)}</td><td style={num}>{fmt(orderLeft(l))}</td>
                <td style={num}><QtyInput bad={rbad(l)} value={pop.qty[l.id]} aria-label={`${tr('รับครั้งนี้')} ${l.su_items?.name}`} onChange={e => setPop(p => ({ ...p, qty: { ...p.qty, [l.id]: e.target.value } }))} />{rbad(l) && <div style={{ fontSize: 11, color: 'var(--red)' }}>{tr('เกินที่ค้างรับ')}</div>}</td></tr>)}
            </Table>
          </Body>
        </Modal>)}
    </Body>
  );
}
