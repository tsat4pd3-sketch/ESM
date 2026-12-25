/* ══ 🧮 Store Usage › รวมยอดจอง (25/12 · คำสั่ง user · แทน "ยืนยันยอด · รวมสั่งซื้อ" 09/12) ══
   user: "ถ้ารายการเดียวกันจะมีการรวมและแยกข้อมูลให้ทราบ ถ้ายอดเกิน MAX ผู้ดูแลจะ reject หน่วยงานที่ต้องการกลับคืน"
   · ตารางบน = รวมทุกหน่วยงานต่อรายการ · เลือกแถว = ตารางล่างแยกตามหน่วยงาน + ปุ่มตัดสิน
   · เกิน MAX = ที่มีอยู่ (สด) + ที่จอง (`maxCheck`) · ต้องสั่งซื้อ = `combineBookings` (หักของสโตร์ + สั่งแล้วรอรับ · ปัดตามแพ็ก)
   🔴 ปุ่มตัดสินต้องมีเหตุผลทุกครั้งยกเว้น "ผ่าน" · ใบที่ตัวเองเปิดตัดสินไม่ได้ (DB บังคับ `su_decide_lines`) */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { usePageTools } from '../../components/Page';
import useRowPick from '../../components/RowPick';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import { toast } from '../../components/Toast';
import { askConfirm } from '../../utils/askConfirm';
import { checkWrite } from '../../utils/dbWrite';
import { fetchAllPages, fetchByIds } from '../../utils/fetchByIds';
import { useCostCentersState } from '../../utils/useCostCenters';
import { xlsxDocName } from '../../utils/csvDoc';
import { lineValue } from '../../utils/storeUsage';
import { combineBookings, maxCheck, DECISION_META } from '../../utils/suFlow';
import { tr } from '../../utils/i18n';
import { card, inp, th, td, num, fmt, fmtTs, Chip, Notice, ItemLabel } from './suUi';
import { BOOK_COLS, loadBookingLines, loadRequestLines, loadOnOrder, ccLabel, hit } from './suData';

const ACT = {
  pass: { title: 'ให้ผ่าน', ok: 'ให้ผ่าน' },
  return: { title: 'ตีกลับให้หน่วยงาน', ok: 'ตีกลับ', hint: 'เหตุผลที่ตีกลับ (บังคับ)' },
  reduce: { title: 'ลดจำนวน', ok: 'ลดจำนวน', hint: 'เหตุผลที่ลด (บังคับ)' },
  over: { title: 'อนุมัติเกิน MAX', ok: 'อนุมัติเกิน MAX', hint: 'เหตุผลที่ให้เกิน MAX (บังคับ)' },
};

export default function CombineTab({ month, q, tick, uid, fullName, keeper }) {
  const { rows: ccRows } = useCostCentersState();
  const [n, setN] = useState(0);
  const [data, setData] = useState(null);
  const [act, setAct] = useState(null);      // { l, action, qty, note }
  const [buy, setBuy] = useState(null);      // { item_id: qty } ในป๊อปอัปสั่งซื้อ
  const [busy, setBusy] = useState(false);
  const [redo, setRedo] = useState(null);    // id บรรทัดที่กด "เปลี่ยน" ผลตัดสินเดิม

  useEffect(() => {
    let alive = true;
    setData(d => (d && d.month === month ? d : null));
    (async () => {
      const [mine, open, rq, oo] = await Promise.all([
        fetchAllPages(() => supabase.from('su_bookings').select(BOOK_COLS).eq('month', month)),
        fetchAllPages(() => supabase.from('su_bookings').select(BOOK_COLS).eq('status', 'approved').neq('month', month)),
        fetchAllPages(() => supabase.from('su_requests').select('id').eq('status', 'approved')),
        loadOnOrder(),
      ]);
      const docs = [...mine.rows, ...open.rows];
      const [ln, rl] = await Promise.all([loadBookingLines(docs.filter(d => d.status !== 'draft' && d.status !== 'rejected').map(d => d.id)), loadRequestLines(rq.rows.map(r => r.id))]);
      const items = [...new Set(ln.rows.map(l => l.item_id))];
      const ci = items.length ? await fetchByIds(items, c => supabase.from('su_cc_items').select('id, cost_center, item_id, on_hand, max_qty').in('item_id', c)) : { rows: [], error: null };
      if (!alive) return;
      setData({ month, docs, lines: ln.rows, requests: rl.rows, onOrder: oo.map, cc: new Map(ci.rows.map(c => [`${c.cost_center}|${c.item_id}`, c])),
        err: String(mine.error || open.error || rq.error || oo.error || ln.error || rl.error || ci.error || '') });
    })();
    return () => { alive = false; };
  }, [month, tick, n]);

  const all = useMemo(() => (data ? combineBookings({ month, docs: data.docs, lines: data.lines, requests: data.requests, onOrder: data.onOrder }) : [])
    .map(a => ({ ...a, lines: a.lines.map(l => { const c = data.cc.get(`${l.doc.cost_center}|${l.item_id}`); return { ...l, own: c, chk: maxCheck({ onHand: c?.on_hand ?? 0, max: c?.max_qty, qty: l.qty_confirmed ?? l.qty, issued: l.issued_qty }), full: maxCheck({ onHand: c?.on_hand ?? 0, max: c?.max_qty, qty: l.qty, issued: l.issued_qty }) }; })
      .sort((x, y) => String(x.doc.cost_center).localeCompare(String(y.doc.cost_center), 'en', { numeric: true })) }))
    .sort((x, y) => String(x.it.name).localeCompare(String(y.it.name), 'th')), [data, month]);
  const rows = useMemo(() => all.filter(a => hit(q, a.it.name, a.it.mat_no, ...a.lines.map(l => ccLabel(ccRows, l.doc.cost_center)))), [all, q, ccRows]);
  const [sel, setSel] = useState(null);
  const pick = useRowPick(rows, a => a.item_id);
  const cur = pick.on ? pick.picked : rows.find(a => a.item_id === sel) || null;

  const mineDoc = (l) => !!uid && l.doc.created_by === uid;
  const easy = all.flatMap(a => a.lines).filter(l => l.doc.status === 'approved' && !l.decision && l.chk.over === 0 && !mineDoc(l));
  const need = all.filter(a => a.need > 0);
  const failed = !!data?.err;
  const drafts = (data?.docs || []).filter(d => d.month === month && d.status === 'draft').length;
  const nWait = all.flatMap(a => a.lines).filter(l => l.doc.status === 'approved' && !l.decision).length;

  const decide = async (lines, label) => {
    setBusy(true);
    const res = await supabase.rpc('su_decide_lines', { p_lines: lines });
    setBusy(false);
    if (!checkWrite(res, label)) return false;
    toast.success(`${label} ${lines.length} ${tr('รายการแล้ว')}`); setAct(null); setRedo(null); setN(x => x + 1);
    return true;
  };
  const passEasy = async () => {
    if (await askConfirm({ title: `${tr('ให้ผ่านรายการที่ไม่เกิน MAX')} ${easy.length} ${tr('รายการ')}`, message: `${tr('รอบ')} ${month} · ${new Set(easy.map(l => l.booking_id)).size} ${tr('หน่วยงาน')} · ${tr('ในนามผู้ดูแล:')} ${fullName || '-'}`, okLabel: tr('ให้ผ่าน') }))
      decide(easy.map(l => ({ id: l.id, action: 'pass' })), tr('ให้ผ่าน'));
  };
  const openAct = (l, action) => setAct({ l, action, qty: action === 'reduce' ? String(l.full.room || '') : String(l.qty), note: action === 'return' && l.full.over > 0 ? `${tr('มีอยู่')} ${fmt(l.own?.on_hand ?? 0)} ${tr('รวมแล้ว')} ${fmt(l.full.after)} ${tr('เกิน MAX')} ${fmt(l.own?.max_qty)}${l.full.room > 0 ? ` · ${tr('จองได้ไม่เกิน')} ${fmt(l.full.room)}` : ''}` : '' });
  const openBuy = () => setBuy(Object.fromEntries(need.map(a => [a.item_id, String(a.need)])));
  const doBuy = async () => {
    const lines = need.filter(a => Number(buy[a.item_id]) > 0).map(a => ({ item_id: a.item_id, qty: Number(buy[a.item_id]), need: a.left + a.otherLeft, seen_on_order: a.onOrder }));
    if (!lines.length) { toast.error(tr('ใส่จำนวนที่จะสั่งอย่างน้อย 1 รายการ')); return; }
    setBusy(true);
    const res = await supabase.rpc('su_open_order', { p_month: month, p_lines: lines });
    setBusy(false);
    if (!checkWrite(res, tr('เปิดสั่งซื้อ'))) return;
    toast.success(`${tr('เปิดใบสั่งซื้อ')} ${res.data?.order_no} · ${res.data?.lines} ${tr('รายการ')}`); setBuy(null); setN(x => x + 1);
  };

  /* 📤 ยอดรวม (Excel) — ทุกรายการของรอบ ไม่ขึ้นกับช่องค้นหา · ราคาว่าง = ช่องว่าง ห้ามเป็น 0 */
  const exportXlsx = async () => {
    setBusy(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const v = (a) => (a.need == null ? null : lineValue(a.need, a.it.unit_price));
      const ws = XLSX.utils.aoa_to_sheet([[`รวมยอดจอง Store Usage — รอบ ${month}`],
        ['Material', 'รายการ', 'หน่วย', 'จองรวม', 'รออนุมัติ', 'รอผู้ดูแลตัดสิน', 'ตีกลับ', 'ยอดที่ผ่าน', 'ค้างจ่ายรอบอื่น/เบิกด่วน', 'สโตร์มี', 'สั่งแล้วรอรับ', 'สั่งทีละ', 'ต้องสั่งซื้อ', 'กติกาสั่งซื้อ', 'ราคา/หน่วย', 'มูลค่าสั่งซื้อ'],
        ...all.map(a => [a.it.mat_no || '', a.it.name || '', a.it.uom || '', a.booked, a.sign, a.wait, a.returned, a.passed, a.otherLeft, a.it.store_qty ?? null, a.onOrder, a.it.pack_qty ?? null, a.need, a.it.order_rule || '', a.it.unit_price ?? null, v(a)]),
        [], ['', 'รวมมูลค่าสั่งซื้อ (เฉพาะที่มีราคา)', ...Array(13).fill(''), all.reduce((s, a) => s + (v(a) || 0), 0)]]);
      ws['!cols'] = [12, 44, 8, 9, 9, 12, 8, 10, 14, 9, 11, 9, 11, 16, 11, 14].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws, 'ยอดสั่งซื้อ');
      const det = [['CC', 'หน่วยงาน', 'ผู้จอง', 'Material', 'รายการ', 'หน่วย', 'มีอยู่', 'จอง', 'MAX', 'ผลผู้ดูแล', 'ให้', 'จ่ายแล้ว', 'เหตุผล', 'ผู้ตัดสิน']];
      for (const a of all) for (const l of a.lines) det.push([l.doc.cost_center, ccLabel(ccRows, l.doc.cost_center), l.doc.created_by_name || '', a.it.mat_no || '', a.it.name || '', a.it.uom || '',
        l.own?.on_hand ?? null, Number(l.qty), l.own?.max_qty ?? null, l.doc.status === 'in_review' ? 'รออนุมัติ' : DECISION_META[l.decision]?.label || 'รอตัดสิน', l.qty_confirmed ?? null, Number(l.issued_qty) || 0, l.confirm_note || l.over_reason || '', l.decided_by_name || '']);
      const ws2 = XLSX.utils.aoa_to_sheet(det);
      ws2['!cols'] = [12, 24, 20, 12, 44, 8, 8, 8, 8, 12, 8, 9, 36, 20].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws2, 'แยกหน่วยงาน');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ['รวมยอดจอง', `รอบ ${month} · ส่งออก ${fmtTs(new Date())} โดย ${fullName || '-'}`],
        ['ยอดที่ผ่าน', 'เฉพาะรายการที่ผู้ดูแลตัดสินให้ผ่านแล้ว — รออนุมัติ/รอตัดสิน/ตีกลับ ยังไม่นับ'],
        ['ต้องสั่งซื้อ', '(ค้างจ่ายรอบนี้ + ค้างจ่ายรอบอื่น/เบิกด่วน) − สโตร์มี − สั่งแล้วรอรับ · ปัดขึ้นตามจำนวนต่อแพ็ก'],
        ['ช่องว่าง', 'ยังไม่มีข้อมูล (ไม่ใช่ 0)'],
      ]), 'คำอธิบาย');
      XLSX.writeFile(wb, xlsxDocName('xlsx_su_purchase_sum', `su_purchase_${month}`));
    } catch (e) { toast.error(`${tr('ส่งออก Excel ไม่สำเร็จ')}: ${e?.message || e}`); }
    setBusy(false);
  };

  const ro = !keeper ? 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ ตั้งค่า › ผู้ดูแล)' : failed ? 'โหลดข้อมูลไม่ครบ — ยังไม่ให้ตัดสิน/สั่งซื้อ' : '';
  const tools = [
    { key: 'export', label: 'ส่งออก Excel', disabled: busy || !all.length || failed, onClick: exportXlsx },
    { key: 'su-pass', label: `${tr('ให้ผ่านที่ไม่เกิน MAX')} (${easy.length})`, disabled: busy || !!ro || !easy.length, why: ro || 'ไม่มีรายการที่รอตัดสิน', onClick: passEasy },
    { key: 'su-order', label: `${tr('เปิดสั่งซื้อ')} ${need.length} ${tr('รายการ')}`, primary: true, disabled: busy || !!ro || !need.length, why: ro || 'ไม่มีรายการที่ต้องสั่งซื้อ', onClick: openBuy },
  ];
  const hosted = usePageTools(tools);

  const remark = (a) => [
    a.need == null ? tr('ไม่รู้ยอดในสโตร์ — นับก่อนสั่ง') : a.need === 0 && a.left > 0 ? (Number(a.it.store_qty) >= a.left + a.otherLeft ? tr('สโตร์มีพอ ไม่ต้องสั่ง') : tr('ไม่ต้องสั่งเพิ่ม')) : a.need > 0 && Number(a.it.pack_qty) > 1 ? tr('ปัดขึ้นตามแพ็ก') : '',
    a.onOrder > 0 ? `${tr('สั่งแล้วรอรับ')} ${fmt(a.onOrder)}` : '',
    a.otherLeft > 0 ? `${tr('รวมค้างจ่ายรอบอื่น/เบิกด่วน')} ${fmt(a.otherLeft)}` : '',
    a.sign > 0 ? `${tr('รออนุมัติ')} ${fmt(a.sign)}` : '', a.wait > 0 ? `${tr('รอตัดสิน')} ${fmt(a.wait)}` : '', a.it.order_rule || '',
  ].filter(Boolean).join(' · ');

  if (!data) return <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      {failed && <Notice tone="bad">{tr('โหลดใบจองไม่สำเร็จ:')} {data.err}</Notice>}
      {!keeper && <Notice tone="none">{tr(ro)}</Notice>}
      {!hosted && <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{tools.map(t => <button key={t.key} type="button" className={`pg-btn${t.primary ? ' primary' : ''}`} disabled={t.disabled} onClick={t.onClick}>{tr(t.label)}</button>)}</div>}
      {!rows.length ? !failed && <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{q ? tr('ไม่พบรายการที่ค้นหา') : `${tr('ยังไม่มีใบจองที่ส่งของรอบ')} ${month}`}{drafts ? ` · ${tr('ยังเป็นร่าง')} ${drafts} ${tr('ใบ')}` : ''}</div> : (
        <div className="card" style={{ ...card, padding: 0, overflowX: 'auto' }}>
          <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>{['รายการ (รวมทุกหน่วยงาน)', 'จองรวม', 'ตีกลับ', 'ยอดที่ผ่าน', 'สโตร์มี', 'สั่งทีละ', 'ต้องสั่งซื้อ', 'หมายเหตุ'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
            <tbody>{rows.map(a => (
              <tr key={a.item_id} {...(pick.on ? pick.row(a) : { onClick: () => setSel(s => (s === a.item_id ? null : a.item_id)) })}>
                <td style={td}><ItemLabel it={a.it} /></td>
                <td style={num}>{fmt(a.booked)} {a.it.uom}</td><td style={num}>{fmt(a.returned)}</td>
                <td style={{ ...num, fontWeight: 700 }}>{fmt(a.passed)}</td><td style={num}>{fmt(a.it.store_qty)}</td><td style={num}>{fmt(a.it.pack_qty)}</td>
                <td style={{ ...num, fontWeight: 800 }}>{fmt(a.need)}</td><td style={td} title={remark(a)}>{remark(a)}</td>
              </tr>))}</tbody>
          </table>
        </div>)}
      {rows.length > 0 && !cur && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เลือกรายการเพื่อดูแยกตามหน่วยงานและตัดสิน')}{nWait ? ` · ${tr('รอตัดสิน')} ${nWait} ${tr('รายการ')}` : ''}{drafts ? ` · ${tr('ยังเป็นร่าง')} ${drafts} ${tr('ใบ (ไม่นับ)')}` : ''}</div>}

      {cur && (
        <div style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
          <b>{tr('แยกตามหน่วยงาน')} · {cur.it.name}</b>
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['หน่วยงาน', 'มีอยู่', 'จอง', 'รวมหลังรับ', 'MAX', 'เทียบ MAX', 'ผู้ดูแลตัดสิน', 'เหตุผล'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
              <tbody>{cur.lines.map(l => {
                const dm = DECISION_META[l.decision];
                const can = !ro && l.doc.status === 'approved' && !mineDoc(l) && l.decision !== 'dropped' && Number(l.issued_qty) === 0;
                return (
                  <tr key={l.id}>
                    <td style={td}>{ccLabel(ccRows, l.doc.cost_center)}</td><td style={num}>{fmt(l.own?.on_hand ?? 0)}</td><td style={num}>{fmt(l.qty)}</td>
                    <td style={{ ...num, fontWeight: 700 }}>{fmt(l.chk.after)}</td><td style={num}>{Number(l.own?.max_qty) > 0 ? fmt(l.own.max_qty) : '—'}</td>
                    <td style={td}>{!(Number(l.own?.max_qty) > 0) ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่ได้ตั้ง MAX')}</span> : l.chk.over > 0 ? <Chip tone="bad">{tr('เกิน')} {fmt(l.chk.over)}</Chip> : <Chip tone="good">{tr('ไม่เกิน')}</Chip>}</td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                        {l.doc.status === 'in_review' ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('รอหัวหน้าอนุมัติ')}</span>
                          : dm ? <Chip tone={dm.tone}>{tr(dm.label)}{l.decision === 'reduced' ? ` → ${fmt(l.qty_confirmed)}` : ''}</Chip>
                          : mineDoc(l) ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ใบที่คุณเปิดเอง — ให้ผู้ดูแลอีกคนตัดสิน')}</span> : null}
                        {can && (!dm || redo === l.id) && <>
                          <button type="button" className="pg-btn sm danger" disabled={busy} onClick={() => openAct(l, 'return')}>{tr('ตีกลับ')}</button>
                          {l.full.over > 0 ? <>
                            {l.full.room > 0 && <button type="button" className="pg-btn sm" disabled={busy} onClick={() => openAct(l, 'reduce')}>{tr('ลดเหลือ')} {fmt(l.full.room)}</button>}
                            <button type="button" className="pg-btn sm" disabled={busy} onClick={() => openAct(l, 'over')}>{tr('อนุมัติเกิน MAX')}</button></>
                            : <><button type="button" className="pg-btn sm" disabled={busy} onClick={() => openAct(l, 'reduce')}>{tr('ลดจำนวน')}</button>
                              <button type="button" className="pg-btn sm primary" disabled={busy} onClick={() => openAct(l, 'pass')}>{tr('ให้ผ่าน')}</button></>}
                        </>}
                        {can && dm && redo !== l.id && <button type="button" className="pg-btn sm" disabled={busy} onClick={() => setRedo(l.id)}>{tr('เปลี่ยน')}</button>}
                      </span></td>
                    <td style={td} title={l.confirm_note || l.over_reason || ''}>{l.confirm_note || (l.over_reason ? `${tr('หน่วยงาน:')} ${l.over_reason}` : '')}</td>
                  </tr>);
              })}</tbody>
            </table>
          </div>
        </div>
      )}

      {act && (() => {
        const a = ACT[act.action], v = Number(act.qty);
        const chk = maxCheck({ onHand: act.l.own?.on_hand ?? 0, max: act.l.own?.max_qty, qty: v, issued: act.l.issued_qty });
        const bad = act.action === 'reduce' && (act.qty === '' || !(v > 0) || v > Number(act.l.qty) || chk.over > 0);
        const noNote = act.action !== 'pass' && !act.note.trim() && !(act.action === 'reduce' && v === Number(act.l.qty));
        return (
          <Modal title={tr(a.title)} sub={`${act.l.su_items?.name} · ${ccLabel(ccRows, act.l.doc.cost_center)}`} busy={busy} onClose={() => setAct(null)}
            footer={<>
              <button type="button" className="pg-btn" disabled={busy} onClick={() => setAct(null)}>{tr('ยกเลิก')}</button>
              <BusyButton variant="primary" disabled={busy || bad || noNote} onClick={() => decide([{ id: act.l.id, action: act.action, ...(act.action === 'reduce' ? { qty: v } : {}), note: act.note.trim() }], tr(a.ok))}>{tr(a.ok)}</BusyButton></>}>
            <div style={{ display: 'grid', gap: 12, fontSize: 13 }}>
              <div>{tr('มีอยู่')} <b>{fmt(act.l.own?.on_hand ?? 0)}</b> + {tr('จอง')} <b>{fmt(act.l.qty)}</b> = <b>{fmt(maxCheck({ onHand: act.l.own?.on_hand ?? 0, qty: act.l.qty, issued: act.l.issued_qty }).after)}</b> {act.l.su_items?.uom} · MAX <b>{Number(act.l.own?.max_qty) > 0 ? fmt(act.l.own.max_qty) : tr('ไม่ได้ตั้ง')}</b></div>
              {act.l.over_reason && <Notice tone="none">{tr('หน่วยงานแจ้ง:')} {act.l.over_reason}</Notice>}
              {act.action === 'reduce' && <label style={{ display: 'grid', gap: 4 }}>{tr('ให้จำนวน')}
                <input type="number" min="1" max={act.l.qty} style={inp} value={act.qty} onChange={e => setAct(x => ({ ...x, qty: e.target.value }))} />
                {act.qty !== '' && chk.over > 0 && <span style={{ color: 'var(--red)', fontSize: 12 }}>{tr('ยังเกิน MAX อยู่')} {fmt(chk.over)} — {tr('ลดอีก หรือใช้ปุ่มอนุมัติเกิน MAX')}</span>}
                {v > Number(act.l.qty) && <span style={{ color: 'var(--red)', fontSize: 12 }}>{tr('ให้เกินที่จองไม่ได้')}</span>}</label>}
              {act.action !== 'pass' && <label style={{ display: 'grid', gap: 4 }}>{tr(a.hint)}
                <textarea rows={2} style={{ ...inp, height: 'auto' }} value={act.note} onChange={e => setAct(x => ({ ...x, note: e.target.value }))} /></label>}
              {act.action === 'pass' && <div style={{ color: 'var(--muted)' }}>{tr('ในนามผู้ดูแล:')} {fullName || '-'}</div>}
            </div>
          </Modal>);
      })()}

      {buy && (
        <Modal title={`${tr('เปิดสั่งซื้อ')} · ${tr('รอบ')} ${month}`} sub={tr('ค้างจ่าย − ของในสโตร์ − สั่งแล้วรอรับ ปัดตามแพ็ก · ปรับจำนวนได้ · 0 = ไม่สั่งรายการนี้')} busy={busy} onClose={() => setBuy(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setBuy(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" disabled={busy} onClick={doBuy}>{tr('เปิดสั่งซื้อ')}</BusyButton></>}>
          {nWait > 0 && <div style={{ marginBottom: 10 }}><Notice tone="warn">{tr('ยังมีรายการรอตัดสิน')} {nWait} {tr('รายการ — ยังไม่รวมในยอดสั่งซื้อนี้')}</Notice></div>}
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['รายการ', 'ต้องใช้', 'สโตร์มี', 'รอรับ', 'สั่ง'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
              <tbody>{need.map(a => (
                <tr key={a.item_id}><td style={td}><ItemLabel it={a.it} sub={Number(a.it.pack_qty) > 1 ? `${tr('แพ็กละ')} ${fmt(a.it.pack_qty)}` : ''} /></td>
                  <td style={num}>{fmt(a.left + a.otherLeft)}</td><td style={num}>{fmt(a.it.store_qty)}</td><td style={num}>{fmt(a.onOrder)}</td>
                  <td style={num}><input type="number" min="0" style={{ ...inp, width: 84, textAlign: 'right' }} aria-label={`${tr('จำนวนสั่ง')} ${a.it.name}`} value={buy[a.item_id] ?? ''} onChange={e => setBuy(b => ({ ...b, [a.item_id]: e.target.value }))} /></td></tr>))}</tbody>
            </table>
          </div>
        </Modal>
      )}
    </div>
  );
}
