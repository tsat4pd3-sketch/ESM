/* ══ 📦 Store Usage › Receiving › ยืนยันยอด · รวมสั่งซื้อ (09/12 · คำสั่ง user) ══
   user: "หลายหน่วยงานสั่งจอง Usage ตาม Costcenter → ประวัติการจองรวมยอดเพื่อสั่งซื้อ แต่เจ้าหน้าที่ Admin จะตรวจจัดการ
          ยืนยันจำนวนอีกครั้ง เช่น กรณีจำนวนมากอาจ reject"
   เคาะแล้ว: ผู้ยืนยัน = สโตร์ (su:store) · หลังเซ็นครบ 3 ขั้น · ปรับ/ตัดรายบรรทัด + เหตุผล · สายเซ็นคงเดิม
   🔒 ด่านจริง = RPC `su_confirm_booking` (ลดได้อย่างเดียว · ปรับแล้วต้องมีเหตุผล) · จ่ายของได้หลังยืนยันเท่านั้น (`su_issue_booking`)
   🔴 "ยอดสั่งซื้อ" = ยอดที่ยืนยันแล้วเท่านั้น — ใบที่ยังรอเซ็น/รอยืนยัน แยกคอลัมน์ให้เห็น ห้ามบวกรวมเงียบๆ
   🔔 10/12 ยืนยันแล้วแจ้งผู้จองในแอป (`su_booking_confirmed` · ผู้รับ = created_by · ปรับ/ตัดบอกรายการ+เหตุผล · fire-and-forget)
   📤 10/12 ส่งออก Excel ยอดรวมสั่งซื้อ (`xlsx_su_purchase_sum` · ทุกรายการไม่ขึ้นกับช่องค้นหา + ชีตรายใบ + คำอธิบาย) */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { usePageTools } from '../../components/Page';
import { notifyEvent } from '../../utils/notifyEvent';
import { xlsxDocName } from '../../utils/csvDoc';
import { supabase } from '../../supabaseClient';
import KpiTile from '../../components/KpiTile';
import { toast } from '../../components/Toast';
import { checkWrite } from '../../utils/dbWrite';
import { fetchAllPages } from '../../utils/fetchByIds';
import { toneVar } from '../../utils/statusTone';
import { lineValue, DOC_STATUS_META } from '../../utils/storeUsage';
import { tr } from '../../utils/i18n';
import { card, inp, th, td as suTd, fmt, fmtTs, Chip, DocChip, Notice, ItemLabel } from './suUi';
import BusyButton from '../../components/BusyButton';

const td = { ...suTd, verticalAlign: 'top' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const byName = (a, b) => String(a?.name || '').localeCompare(String(b?.name || ''), 'th');
const LINE_COLS = 'id, booking_id, item_id, qty, qty_confirmed, confirm_note, over_reason, on_hand_snap, max_snap, su_items(mat_no, name, uom, unit_price, store_qty, pack_qty, order_rule)';
const BOOK_COLS = 'id, cost_center, month, status, sap_reserv_no, created_by, created_by_name, approved_at, confirmed_at, confirmed_by_name, issued_at';

/** สถานะการยืนยันของใบ (ตัวตัดสิน = หัวใบ `confirmed_at` ไม่ใช่ค่าในบรรทัด) */
const confirmState = (b) => (b.confirmed_at ? 'confirmed' : b.status === 'approved' ? 'wait_confirm' : b.status === 'in_review' ? 'wait_sign' : 'other');

/** แจ้งผู้จองหลังสโตร์ยืนยัน — ปรับ/ตัด = บอกรายการ (สูงสุด 10) + เหตุผล · ไม่มีผู้จอง = ไม่ส่ง extra (ทะเบียนถอยไปหา role เอง) */
function notifyBooker(b, view, actor) {
  const adj = view.filter(v => v.changed);
  const link = `/store-usage?tab=in&sec=booking&cc=${encodeURIComponent(b.cost_center)}&month=${b.month}`;
  const lines = adj.slice(0, 10).map(v => `• ${v.l.su_items?.name || v.l.su_items?.mat_no || '-'}: ${tr('จอง')} ${fmt(v.l.qty)} → ${v.n === 0 ? tr('ตัดออก') : `${tr('ยืนยัน')} ${fmt(v.n)}`} ${v.l.su_items?.uom || ''} · ${v.e.note.trim()}`);
  if (adj.length > 10) lines.push(`… ${tr('และอีก')} ${adj.length - 10} ${tr('รายการ')}`);
  notifyEvent({
    event: 'su_booking_confirmed', type: adj.length ? 'info' : 'success', ref_table: 'su_bookings', ref_id: b.id, actor, link,
    extra_user_ids: b.created_by ? [b.created_by] : [],
    title: adj.length ? `📦 ${tr('ใบจอง')} CC ${b.cost_center} ${b.month} — ${tr('สโตร์ปรับ/ตัด')} ${adj.length} ${tr('รายการ')}`
      : `📦 ${tr('ใบจอง')} CC ${b.cost_center} ${b.month} — ${tr('สโตร์ยืนยันตามที่จองแล้ว')}`,
    lines: [`${view.length} ${tr('รายการ')} · ${tr('ยืนยันโดย')} ${actor || '-'}`, ...lines],
  });
}

export default function ConfirmTab({ month, q, fullName }) {
  const [tick, setTick] = useState(0);
  const [docs, setDocs] = useState(null);
  const [lines, setLines] = useState([]);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState(null);     // id ใบที่กำลังตรวจ
  const [edits, setEdits] = useState({});     // { lineId: { qty, note } } ของใบที่เปิดอยู่
  const [busy, setBusy] = useState(false);
  const [trunc, setTrunc] = useState(false);   // ดึงบรรทัดไม่ครบ (เกินเพดาน) — ไฟล์ส่งออกต้องเขียนบอก

  useEffect(() => {
    let alive = true;
    setDocs(null); setLines([]);
    (async () => {
      const b = await supabase.from('su_bookings').select(BOOK_COLS).eq('month', month).limit(1000);
      const ids = (b.data || []).filter(x => ['in_review', 'approved', 'issued'].includes(x.status)).map(x => x.id);
      let ln = { rows: [], error: null };
      if (ids.length) ln = await fetchAllPages(() => supabase.from('su_booking_lines').select(LINE_COLS).in('booking_id', ids).gt('qty', 0));
      if (!alive) return;
      const e = b.error || (ln.error ? { message: ln.error } : null);
      setErr(e ? (e.message || String(e)) : '');
      setDocs(b.data || []); setLines(ln.rows || ln.data || []); setTrunc(!!ln.truncated);
    })();
    return () => { alive = false; };
  }, [month, tick]);

  const sent = useMemo(() => (docs || []).filter(d => d.status !== 'draft' && d.status !== 'rejected')
    .sort((a, b) => String(a.cost_center).localeCompare(String(b.cost_center), 'en', { numeric: true })), [docs]);
  const byBooking = useMemo(() => {
    const m = {};
    for (const l of lines) (m[l.booking_id] || (m[l.booking_id] = [])).push(l);
    for (const k of Object.keys(m)) m[k].sort((a, b) => byName(a.su_items, b.su_items));
    return m;
  }, [lines]);
  const docById = useMemo(() => Object.fromEntries((docs || []).map(d => [d.id, d])), [docs]);

  /* รวมยอดต่อรายการ — แยก 3 กอง: ยืนยันแล้ว (= ยอดสั่งซื้อ) · รอยืนยัน (เซ็นครบแล้ว) · รอเซ็น · `sum` = กรองตามช่องค้นหา (จอ) · ไฟล์ส่งออกใช้ `sumAll` */
  const sumAll = useMemo(() => {
    const agg = {};
    for (const l of lines) {
      const d = docById[l.booking_id]; if (!d) continue;
      const a = agg[l.item_id] || (agg[l.item_id] = { it: l.su_items || {}, booked: 0, ok: 0, wait: 0, sign: 0, docs: new Set() });
      const st = confirmState(d);
      a.booked += Number(l.qty) || 0; a.docs.add(l.booking_id);
      if (st === 'confirmed') a.ok += Number(l.qty_confirmed) || 0;
      else if (st === 'wait_confirm') a.wait += Number(l.qty) || 0;
      else if (st === 'wait_sign') a.sign += Number(l.qty) || 0;
    }
    return Object.values(agg).sort((x, y) => byName(x.it, y.it));
  }, [lines, docById]);
  const sum = useMemo(() => {
    const kw = String(q || '').trim().toLowerCase();
    return kw ? sumAll.filter(a => `${a.it.name || ''} ${a.it.mat_no || ''}`.toLowerCase().includes(kw)) : sumAll;
  }, [sumAll, q]);

  const nWaitConfirm = sent.filter(d => confirmState(d) === 'wait_confirm').length;
  const nWaitSign = sent.filter(d => confirmState(d) === 'wait_sign').length;
  const nConfirmed = sent.filter(d => confirmState(d) === 'confirmed').length;
  const okValue = sum.reduce((s, a) => s + (a.it.unit_price != null ? a.it.unit_price * a.ok : 0), 0);
  const noPrice = sum.filter(a => a.ok > 0 && a.it.unit_price == null).length;

  const openDoc = (b) => {
    if (open === b.id) { setOpen(null); return; }
    const init = {};
    for (const l of byBooking[b.id] || []) init[l.id] = { qty: String(b.confirmed_at ? (l.qty_confirmed ?? l.qty) : l.qty), note: l.confirm_note || '' };
    setEdits(init); setOpen(b.id);
  };
  const setE = (id, k, v) => setEdits(x => ({ ...x, [id]: { ...x[id], [k]: v } }));

  const cur = open ? (byBooking[open] || []) : [];
  const curView = cur.map(l => {
    const e = edits[l.id] || { qty: String(l.qty), note: '' };
    const n = e.qty === '' ? NaN : Number(e.qty);
    const bad = !Number.isFinite(n) || n < 0 || n > Number(l.qty);
    const changed = !bad && n !== Number(l.qty);
    const overMax = l.max_snap != null && l.on_hand_snap != null && Number(l.on_hand_snap) + Number(l.qty) > Number(l.max_snap);
    return { l, e, n, bad, changed, needNote: changed && !e.note.trim(), overMax };
  });
  const nBad = curView.filter(v => v.bad).length;
  const nNeedNote = curView.filter(v => v.needNote).length;
  const nChanged = curView.filter(v => v.changed).length;

  const save = async (b) => {
    if (nBad || nNeedNote) return;
    setBusy(true);
    const payload = curView.filter(v => v.changed).map(v => ({ id: v.l.id, qty: v.n, note: v.e.note.trim() }));
    const res = await supabase.rpc('su_confirm_booking', { p_id: b.id, p_lines: payload });
    setBusy(false);
    if (!checkWrite(res, tr('ยืนยันจำนวนใบจอง'))) return;
    notifyBooker(b, curView, fullName);
    toast.success(`${tr('ยืนยันแล้ว')} CC ${b.cost_center} · ${res.data?.lines ?? curView.length} ${tr('รายการ')}${res.data?.adjusted ? ` · ${tr('ปรับ/ตัด')} ${res.data.adjusted}` : ''}`);
    setOpen(null); setTick(x => x + 1);
  };

  /* 📤 ยอดรวมสั่งซื้อ (Excel) — ทุกรายการของเดือน (ไม่ขึ้นกับช่องค้นหา) · ราคาว่าง = ช่องว่าง ห้ามเป็น 0 */
  const exportXlsx = async () => {
    if (!docs) return;
    setBusy(true);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.utils.book_new();
      const head = ['Material', 'รายการ', 'หน่วย', 'จองรวม', 'ยอดสั่งซื้อ (ยืนยันแล้ว)', 'รอยืนยัน', 'รอเซ็น', 'จำนวนใบ', 'สโตร์มี', 'กติกาสั่งซื้อ', 'ราคา/หน่วย', 'มูลค่าสั่งซื้อ'];
      const body = sumAll.map(a => [a.it.mat_no || '', a.it.name || '', a.it.uom || '', a.booked, a.ok, a.wait || null, a.sign || null, a.docs.size,
        a.it.store_qty ?? null, a.it.order_rule || (a.it.pack_qty > 1 ? `สั่งทีละ ${a.it.pack_qty}` : ''), a.it.unit_price ?? null,
        a.it.unit_price == null ? null : lineValue(a.ok, a.it.unit_price)]);
      const tot = sumAll.reduce((x, a) => x + (a.it.unit_price != null ? a.it.unit_price * a.ok : 0), 0);
      const ws = XLSX.utils.aoa_to_sheet([[`ยอดรวมสั่งซื้อ Store Usage — เดือน ${month}`], head, ...body, [], ['', 'รวมมูลค่าสั่งซื้อ (เฉพาะที่มีราคา)', '', '', '', '', '', '', '', '', '', tot]]);
      ws['!cols'] = [12, 44, 8, 10, 14, 10, 10, 9, 9, 16, 11, 14].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws, 'ยอดสั่งซื้อ');
      const det = [['CC', 'สถานะใบ', 'ผู้จอง', 'ยืนยันโดย', 'Material', 'รายการ', 'หน่วย', 'จอง', 'ยืนยัน', 'เหตุผลที่ปรับ/ตัด']];
      for (const b of sent) for (const l of byBooking[b.id] || []) {
        det.push([b.cost_center, DOC_STATUS_META[b.status]?.label || b.status, b.created_by_name || '', b.confirmed_by_name || '',
          l.su_items?.mat_no || '', l.su_items?.name || '', l.su_items?.uom || '', Number(l.qty) || 0, b.confirmed_at ? (l.qty_confirmed ?? null) : null, l.confirm_note || '']);
      }
      const ws2 = XLSX.utils.aoa_to_sheet(det);
      ws2['!cols'] = [10, 14, 20, 20, 12, 44, 8, 8, 8, 36].map(wch => ({ wch }));
      XLSX.utils.book_append_sheet(wb, ws2, 'รายใบ');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
        ['ยอดรวมสั่งซื้อ', `เดือน ${month} · ส่งออก ${fmtTs(new Date())} โดย ${fullName || '-'}`],
        ['ยอดสั่งซื้อ', 'นับเฉพาะใบที่สโตร์ยืนยันจำนวนแล้ว (หลังเซ็นครบ 3 ขั้น) — ใช้จำนวนที่ยืนยัน ไม่ใช่จำนวนที่จอง'],
        ['รอยืนยัน / รอเซ็น', `ยังไม่นับเป็นยอดสั่งซื้อ · ตอนส่งออกยังเหลือ ${nWaitConfirm} ใบรอยืนยัน · ${nWaitSign} ใบรอเซ็น`],
        ['ช่องว่าง', 'ยังไม่มีข้อมูล (ไม่ใช่ 0) — ราคาว่าง = ยังไม่มีราคาในทะเบียน ไม่นับในมูลค่ารวม'],
        ...(trunc ? [['⚠', 'ข้อมูลเกินเพดานการดึง — ไฟล์นี้ไม่ครบ']] : []),
      ]), 'คำอธิบาย');
      XLSX.writeFile(wb, xlsxDocName('xlsx_su_purchase_sum', `su_purchase_${month}`));
    } catch (e) {
      toast.error(`${tr('ส่งออก Excel ไม่สำเร็จ')}: ${e?.message || e}`);
    }
    setBusy(false);
  };
  const canExport = docs !== null && sumAll.length > 0;
  const hosted = usePageTools([{ key: 'export', label: 'ส่งออก Excel', onClick: () => exportXlsx(), disabled: busy || !canExport }]);

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
        <KpiTile label={tr('รอสโตร์ยืนยันจำนวน')} value={docs === null ? null : nWaitConfirm} unit={tr('ใบ')} note={tr('เซ็นอนุมัติครบแล้ว')} tone={nWaitConfirm ? 'warn' : undefined} />
        <KpiTile label={tr('ยืนยันแล้ว')} value={docs === null ? null : nConfirmed} unit={tr('ใบ')} note={docs === null ? ' ' : `${tr('จากที่ส่งแล้ว')} ${sent.length} ${tr('ใบ')}`} />
        <KpiTile label={tr('ยังรอเซ็น')} value={docs === null ? null : nWaitSign} unit={tr('ใบ')} note={tr('ยังไม่นับเป็นยอดสั่งซื้อ')} />
        <KpiTile label={tr('มูลค่ายอดสั่งซื้อ (ยืนยันแล้ว)')} value={docs === null ? null : fmt(okValue, 0)} unit={tr('บาท')}
          note={docs === null ? ' ' : noPrice ? `${noPrice} ${tr('รายการยังไม่มีราคา (ไม่นับ)')}` : `${sum.filter(a => a.ok > 0).length} ${tr('รายการ')}`} />
      </div>
      {err && <Notice tone="bad">{tr('โหลดใบจองไม่สำเร็จ:')} {err}</Notice>}

      <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
        <div style={{ padding: '8px 12px', fontWeight: 800 }}>{tr('ใบจองของแต่ละ Cost Center')} <span style={{ fontWeight: 600, color: 'var(--muted)', fontSize: 12 }}>
          ({tr('ตรวจจำนวนหลังเซ็นครบ · ลดหรือตัดรายการได้ พร้อมเหตุผล')})</span></div>
        {docs === null ? <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
          : !sent.length ? <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีใบจองที่ส่งของเดือนนี้')}</div>
          : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>CC</th><th style={th}>{tr('ผู้จอง')}</th><th style={th}>{tr('สถานะใบ')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('รายการ')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('มูลค่าที่จอง')}</th>
                <th style={th}>{tr('การยืนยัน')}</th><th style={th}></th></tr></thead>
              <tbody>{sent.map(b => {
                const ls = byBooking[b.id] || [];
                const st = confirmState(b);
                const val = ls.reduce((s, l) => s + (l.su_items?.unit_price != null ? l.su_items.unit_price * (Number(l.qty) || 0) : 0), 0);
                const cut = ls.filter(l => b.confirmed_at && Number(l.qty_confirmed) !== Number(l.qty)).length;
                const over = ls.filter(l => l.max_snap != null && l.on_hand_snap != null && Number(l.on_hand_snap) + Number(l.qty) > Number(l.max_snap)).length;
                return (
                  <Fragment key={b.id}>
                    <tr>
                      <td style={td}><b>{b.cost_center}</b></td><td style={td}>{b.created_by_name || '—'}</td><td style={td}><DocChip st={b.status} /></td>
                      <td style={num}>{ls.length}{over > 0 && <div><Chip tone="warn">{tr('เกิน MAX')} {over}</Chip></div>}</td>
                      <td style={num}>{fmt(val, 0)}</td>
                      <td style={td}>
                        {st === 'confirmed' && <><Chip tone="good">{tr('ยืนยันแล้ว')}</Chip>{cut > 0 && <span style={{ marginLeft: 6 }}><Chip tone="warn">{tr('ปรับ/ตัด')} {cut}</Chip></span>}
                          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{b.confirmed_by_name || '—'} · {fmtTs(b.confirmed_at)}</div></>}
                        {st === 'wait_confirm' && <Chip tone="warn">{tr('รอยืนยัน')}</Chip>}
                        {st === 'wait_sign' && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('รอเซ็นอนุมัติให้ครบก่อน')}</span>}
                      </td>
                      <td style={{ ...td, textAlign: 'right', whiteSpace: 'nowrap' }}>
                        {b.status === 'approved' && <button className={`pg-btn sm${st === 'wait_confirm' ? ' primary' : ''}`} onClick={() => openDoc(b)}>{open === b.id ? tr('ปิด') : st === 'confirmed' ? tr('แก้การยืนยัน') : tr('ตรวจจำนวน')}</button>}
                        {b.status === 'in_review' && <button className="pg-btn sm" onClick={() => openDoc(b)}>{open === b.id ? tr('ปิด') : tr('ดูรายการ')}</button>}
                        {b.status === 'issued' && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('จ่ายแล้ว')} {fmtTs(b.issued_at)}</span>}
                      </td>
                    </tr>
                    {open === b.id && (
                      <tr><td colSpan={7} style={{ ...td, background: 'var(--bg2)', padding: 12 }}>
                        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                          <thead><tr><th style={th}>{tr('รายการ')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือ')}</th><th style={{ ...th, textAlign: 'right' }}>MAX</th>
                            <th style={{ ...th, textAlign: 'right' }}>{tr('จำนวนที่จอง')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('จำนวนยืนยัน')}</th><th style={th}>{tr('เหตุผลที่ปรับ/ตัด')}</th></tr></thead>
                          <tbody>{curView.map(v => (
                            <tr key={v.l.id}>
                              <td style={td}><ItemLabel it={v.l.su_items || {}} />{v.l.over_reason && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('แผนกแจ้ง:')} {v.l.over_reason}</div>}</td>
                              <td style={num}>{fmt(v.l.on_hand_snap)}</td><td style={num}>{fmt(v.l.max_snap)}</td>
                              <td style={num}>{fmt(v.l.qty)} {v.l.su_items?.uom}{v.overMax && <div><Chip tone="warn">{tr('รับแล้วเกิน MAX')}</Chip></div>}</td>
                              <td style={num}>{b.status === 'approved'
                                ? <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
                                  <input type="number" min="0" max={v.l.qty} value={v.e.qty} onChange={e => setE(v.l.id, 'qty', e.target.value)} aria-label={tr('จำนวนยืนยัน')}
                                    style={{ ...inp, width: 90, textAlign: 'right', border: `1px solid ${v.bad ? toneVar('bad') : v.changed ? toneVar('warn') : 'var(--border2)'}` }} />
                                  <button className="pg-btn sm" onClick={() => setE(v.l.id, 'qty', '0')}>{tr('ตัดออก')}</button>
                                </span> : '—'}
                                {v.bad && <div style={{ fontSize: 12, color: toneVar('bad') }}>{tr('ต้องอยู่ระหว่าง 0 ถึง')} {fmt(v.l.qty)}</div>}</td>
                              <td style={td}>{b.status === 'approved' && v.changed
                                ? <input value={v.e.note} onChange={e => setE(v.l.id, 'note', e.target.value)} placeholder={tr('เหตุผล (บังคับ)')} aria-label={tr('เหตุผลที่ปรับ/ตัด')}
                                  style={{ ...inp, width: '100%', minWidth: 200, border: `1px solid ${v.needNote ? toneVar('bad') : 'var(--border2)'}` }} />
                                : <span style={{ fontSize: 12, color: 'var(--muted)' }}>{b.status === 'approved' ? tr('ตามที่จอง') : ''}</span>}</td>
                            </tr>))}</tbody>
                        </table>
                        {b.status === 'approved' && (
                          <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
                            <BusyButton variant="primary" disabled={busy || nBad > 0 || nNeedNote > 0} onClick={() => save(b)}>
                              {nChanged ? `${tr('ยืนยันจำนวน')} (${tr('ปรับ/ตัด')} ${nChanged})` : tr('ยืนยันตามที่จองทั้งใบ')}</BusyButton>
                            <button className="pg-btn" onClick={() => setOpen(null)}>{tr('ยกเลิก')}</button>
                            {nNeedNote > 0 && <span style={{ fontSize: 12, color: toneVar('bad') }}>{tr('ยังไม่ได้ใส่เหตุผล')} {nNeedNote} {tr('รายการ')}</span>}
                            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ลดหรือตัดได้เท่านั้น — ยอดที่ผู้บริหารเซ็นคือเพดาน · แผนกเห็นจำนวนที่ยืนยันและเหตุผลในใบจองของตัวเอง')}</span>
                          </div>
                        )}
                      </td></tr>
                    )}
                  </Fragment>
                );
              })}</tbody>
            </table>
          )}
      </div>

      <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
        <div style={{ padding: '8px 12px', display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 800 }}>{tr('รวมยอดทุก CC → ยอดสั่งซื้อ')} <span style={{ fontWeight: 600, color: 'var(--muted)', fontSize: 12 }}>
            ({tr('ยอดสั่งซื้อ = เฉพาะที่สโตร์ยืนยันแล้ว')}{nWaitConfirm + nWaitSign > 0 ? ` · ${tr('ยังมีใบที่ไม่ได้นับ')} ${nWaitConfirm + nWaitSign} ${tr('ใบ')}` : ''})</span></span>
          <span style={{ flex: 1 }} />
          {!hosted && <BusyButton type="button" size="sm" disabled={busy || !canExport} onClick={exportXlsx}>{tr('ส่งออก Excel')}</BusyButton>}
        </div>
        {docs === null ? <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
          : !sum.length ? <div style={{ padding: 12, fontSize: 13, color: 'var(--muted)' }}>{q ? tr('ไม่พบรายการที่ค้นหา') : tr('ยังไม่มียอดจองของเดือนนี้')}</div>
          : (
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr><th style={th}>{tr('รายการ')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('จองรวม')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('ยอดสั่งซื้อ (ยืนยันแล้ว)')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('รอยืนยัน')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('รอเซ็น')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('จำนวนใบ')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('สโตร์มี')}</th><th style={th}>{tr('กติกาสั่งซื้อ')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('มูลค่าสั่งซื้อ')}</th></tr></thead>
              <tbody>{sum.map(a => (
                <tr key={a.it.mat_no}>
                  <td style={td}><ItemLabel it={a.it} /></td>
                  <td style={num}>{fmt(a.booked)} {a.it.uom}</td>
                  <td style={{ ...num, fontWeight: 800 }}>{fmt(a.ok)}</td>
                  <td style={num}>{a.wait ? fmt(a.wait) : '—'}</td><td style={num}>{a.sign ? fmt(a.sign) : '—'}</td>
                  <td style={num}>{a.docs.size}</td><td style={num}>{fmt(a.it.store_qty)}</td>
                  <td style={td}>{a.it.order_rule || (a.it.pack_qty > 1 ? `${tr('สั่งทีละ')} ${fmt(a.it.pack_qty)}` : '')}</td>
                  <td style={num}>{fmt(lineValue(a.ok, a.it.unit_price))}</td>
                </tr>))}</tbody>
            </table>
          )}
      </div>
    </div>
  );
}
