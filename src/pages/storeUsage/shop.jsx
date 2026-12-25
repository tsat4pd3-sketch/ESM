/* ══ 🛒 Store Usage › เลือกของ (25/12 · คำสั่ง user "หลักการ MO แต่เหมือนซื้อของออนไลน์หยิบใส่ตะกร้า") ══
   · ยังไม่เลือก CC = หน้าเลือก CC (`ShopCcPicker` — การ์ด CC ที่ฉันเป็นสมาชิก/ดูแล · บอกของค้างตะกร้า)
   · จองรอบเดือน (ค่าเริ่ม) = ใบจองของรอบ (`su_bookings` 1 ใบต่อ CC ต่อเดือน) → RPC `su_submit_booking`
       เกิน MAX (ที่มีอยู่ + ที่จอง) = ส่งได้แต่ต้องใส่เหตุผลรายรายการ · ใบของรอบส่งไปแล้ว = ตะกร้าปิด (ชี้ไปใบของฉัน)
   · เบิกด่วน (`?mode=urgent`) = ใบเบิกรายครั้ง (`su_requests` → `su_submit_request`) จ่ายจากของที่สโตร์มี · `?req=` = แก้ใบร่าง/ตีกลับ
   · ตะกร้าจำใน sessionStorage แยกตาม CC + รอบ (ปิดเบราว์เซอร์ = ล้าง) · กดรูป/ชื่อ = รายละเอียด (รูปใหญ่ · บันทึกใช้ · ตั้งยอดนับจริง)
   🔒 ด่านจริง = RLS + RPC ฝั่ง DB (จอแค่ปิดปุ่ม + บอกเหตุผล) */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import NoticeBar from '../../components/NoticeBar';
import { AttachImage } from '../../components/ImageLightbox';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fetchAllPages } from '../../utils/fetchByIds';
import { lineValue, stockStatus, isSuCcAdmin, bookingWindow, isLateBooking, budgetState } from '../../utils/storeUsage';
import { docFlow, maxCheck } from '../../utils/suFlow';
import { getWorkDate } from '../../utils/workDate';
import StepFlow from '../../components/StepFlow';
import CostCenterSelect from '../../components/CostCenterSelect';
import { useCostCentersState } from '../../utils/useCostCenters';
import { toneVar } from '../../utils/statusTone';
import useIsMobile from '../../utils/useIsMobile';
import { tr } from '../../utils/i18n';
import { suImageUrl } from './setting';
import { card, inp, th as suTh, td, num, fmt, mono, muted, linkBtn, linkStyle, Chip, StockChip } from './suUi';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

const COLS = 'id, cost_center, item_id, max_qty, min_qty, on_hand, dept_label, su_items(mat_no, name, uom, unit_price, order_rule, image_path, store_qty)';
/* ป้ายสถานะ/สไตล์/ตัวจัดรูป = ./suUi.jsx (08/12 · ห้ามประกาศซ้ำ) · หัวตารางสินค้าทึบ (เลื่อนแล้วไม่โปร่ง) */
const th = { ...suTh, background: 'var(--bg2)' };
const thumb = { width: 40, height: 40, borderRadius: 'var(--r-md)', objectFit: 'cover', border: '1px solid var(--border)', display: 'block' };
const load = (k) => { try { const v = JSON.parse(sessionStorage.getItem(k) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const save = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* โหมดส่วนตัว = ตะกร้าไม่จำ */ } };
/* คีย์ตะกร้า: เบิกด่วน `su_cart:<cc>` · แก้ใบเบิก `…:req:<id>` · จอง `…:book:<รอบ>` (เหตุผลเกิน MAX = ต่อท้าย `:why`) */
const cartKey = (cc, mode, month, reqId) => `su_cart:${cc}${mode === 'book' ? `:book:${month}` : reqId ? `:req:${reqId}` : ''}`;
/** จำนวนรายการค้างตะกร้าของ CC (ทุกรอบรวมเบิกด่วน) */
const cartCount = (cc) => {
  try {
    return Object.keys(sessionStorage).filter(k => (k === `su_cart:${cc}` || k.startsWith(`su_cart:${cc}:`)) && !k.endsWith(':why'))
      .reduce((n, k) => n + Object.values(load(k)).filter(v => Number(v) > 0).length, 0);
  } catch { return 0; }
};

/** ปุ่ม − จำนวน + (ตะกร้า) */
function Stepper({ value, onChange, disabled }) {
  const n = Number(value) || 0;
  const b = { width: 28, height: 28, padding: 0, display: 'grid', placeItems: 'center', fontWeight: 800 };
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
      <button type="button" className="pg-btn" style={b} disabled={disabled} onClick={() => onChange(Math.max(0, n - 1))} aria-label={tr('ลด')}>−</button>
      <input style={{ ...inp, width: 56, textAlign: 'right', padding: '4px 6px' }} type="number" min="0" value={value} disabled={disabled}
        onChange={e => onChange(e.target.value === '' ? '' : Math.max(0, Number(e.target.value)))} aria-label={tr('จำนวน')} />
      <button type="button" className="pg-btn" style={b} disabled={disabled} onClick={() => onChange(n + 1)} aria-label={tr('เพิ่ม')}>+</button>
    </span>
  );
}

/**
 * @param {{ cc:string, mode:'book'|'urgent', month:string, reqId:string, q:string, stF:string, view:'card'|'table', canReq:boolean, reqBlock:string,
 *   canMove:boolean, moveBlock:string, homeSection:string, fullName:string, onNotify:(d:object)=>void, onSent:()=>void }} p
 *   เปลี่ยน CC/รอบ/ใบ = หน้าแม่ remount ด้วย key (ตะกร้าไม่ทับกัน)
 */
export default function ShopTab({ cc, mode, month, reqId, q, stF, view, canReq, reqBlock, canMove, moveBlock, homeSection, fullName, onNotify, onSent }) {
  const isMobile = useIsMobile();
  const book = mode === 'book';
  const key0 = cartKey(cc, mode, month, reqId);
  const cartRef = useRef(null);
  const [tick, setTick] = useState(0);
  const [state, setState] = useState({ key: '', rows: [], err: '' });
  const [cart, setCart] = useState(() => load(key0));
  const [why, setWhy] = useState(() => load(`${key0}:why`));   // เหตุผลเกิน MAX รายรายการ (จองรอบเดือน)
  const [doc, setDoc] = useState({ loading: book || !!reqId, d: null, lines: [], err: '', budget: null });   // ใบของรอบ / ใบเบิกที่กำลังแก้
  const [reason, setReason] = useState('');
  const [sel, setSel] = useState(null);
  const [mvQty, setMvQty] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { save(key0, cart); }, [key0, cart]);
  useEffect(() => { save(`${key0}:why`, why); }, [key0, why]);
  /* ใบเดิมของรอบนี้ / ใบเบิกที่กำลังแก้ — ตะกร้าว่าง + ใบยังแก้ได้ = เติมจากใบให้ */
  useEffect(() => {
    let alive = true;
    if (!book && !reqId) return () => { alive = false; };
    (async () => {
      const h = book
        ? await supabase.from('su_bookings').select('id, status, reject_reason, updated_at, created_by').eq('cost_center', cc).eq('month', month).maybeSingle()
        : await supabase.from('su_requests').select('id, status, reason, reject_reason, updated_at, created_by').eq('id', reqId).eq('cost_center', cc).maybeSingle();
      const bud = book ? await supabase.from('su_budgets').select('amount').eq('cost_center', cc).eq('month', month).maybeSingle() : { data: null, error: null };
      const ln = !h.data ? { data: [], error: null } : book
        ? await supabase.from('su_booking_lines').select('id, item_id, qty, over_reason').eq('booking_id', h.data.id).limit(1000)
        : await supabase.from('su_request_lines').select('id, item_id, qty').eq('request_id', h.data.id).limit(1000);
      if (!alive) return;
      const err = h.error?.message || ln.error?.message || (reqId && !h.data ? tr('ไม่พบใบเบิกนี้') : '');
      setDoc({ loading: false, d: h.data || null, lines: ln.data || [], err, budget: bud.error ? undefined : bud.data?.amount ?? null });
      if (err || !h.data || !['draft', 'rejected'].includes(h.data.status)) return;
      const ls = (ln.data || []).filter(l => Number(l.qty) > 0);
      setCart(c => (Object.keys(c).length ? c : Object.fromEntries(ls.map(l => [l.item_id, Number(l.qty)]))));
      setWhy(w => (Object.keys(w).length ? w : Object.fromEntries(ls.filter(l => l.over_reason).map(l => [l.item_id, l.over_reason]))));
      if (!book) setReason(r => r || h.data.reason || '');
    })();
    return () => { alive = false; };
  }, [book, cc, month, reqId, tick]);
  const locked = !!doc.d && !['draft', 'rejected'].includes(doc.d.status);
  const canPick = canReq && !locked && !doc.loading && !doc.err;
  useEffect(() => {
    let alive = true;
    const key = `${cc}|${tick}`;
    fetchAllPages(() => supabase.from('su_cc_items').select(COLS).eq('cost_center', cc)).then(res => {
      if (alive) setState({ key, rows: res.error ? [] : res.rows, err: res.error ? String(res.error) : '' });
    });
    return () => { alive = false; };
  }, [cc, tick]);
  const loading = state.key !== `${cc}|${tick}`;

  const rows = useMemo(() => state.rows.map(r => ({ ...r, it: r.su_items || {}, st: stockStatus({ onHand: r.on_hand, max: r.max_qty, min: r.min_qty }) }))
    .sort((a, b) => String(a.it.name || '').localeCompare(String(b.it.name || ''), 'th')), [state.rows]);
  const byItem = useMemo(() => new Map(rows.map(r => [r.item_id, r])), [rows]);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return rows.filter(r => (!stF || r.st === stF) && (!s || `${r.it.mat_no} ${r.it.name}`.toLowerCase().includes(s)));
  }, [rows, q, stF]);
  const lines = useMemo(() => Object.entries(cart).map(([id, qty]) => ({ r: byItem.get(id), id, qty })).filter(x => x.r), [cart, byItem]);
  const gone = Object.keys(cart).filter(id => !byItem.has(id)).length;   // รายการที่ไม่อยู่ใน CC แล้ว (ทะเบียนเปลี่ยน)
  const picked = lines.filter(l => Number(l.qty) > 0);
  const total = picked.reduce((s, l) => s + (lineValue(Number(l.qty), l.r.it.unit_price) || 0), 0);
  const noPrice = picked.filter(l => l.r.it.unit_price == null).length;
  const chkOf = (r, qty) => maxCheck({ onHand: r.on_hand ?? 0, max: r.max_qty, qty: Number(qty) || 0 });
  const needWhy = book ? picked.filter(l => chkOf(l.r, l.qty).over > 0 && !String(why[l.id] || '').trim()) : [];
  const bs = budgetState(total, doc.budget);
  const win = bookingWindow(getWorkDate());
  const late = book && isLateBooking(month, getWorkDate());
  const flow = docFlow(book ? 'booking' : 'request', { ...doc.d, status: doc.d?.status || 'draft' }, []);
  const setQty = (id, v) => setCart(c => ({ ...c, [id]: v }));
  const drop = (id) => setCart(c => { const x = { ...c }; delete x[id]; return x; });

  /* ใบนี้ถูกคนอื่นแก้ระหว่างที่ตะกร้าเปิดอยู่ไหม — แก้แล้ว = ไม่ทับ ให้โหลดใหม่ */
  const fresh = async (table) => {
    const f = await supabase.from(table).select('updated_at, status').eq('id', doc.d.id).maybeSingle();
    if (f.error || !f.data) { toast.error(`${tr('ตรวจใบเดิมไม่สำเร็จ')}${f.error ? `: ${f.error.message}` : ''}`); return false; }
    if (f.data.updated_at !== doc.d.updated_at) { toast.error(tr('มีคนแก้ใบนี้ระหว่างที่คุณเลือกของ — โหลดใบล่าสุดให้แล้ว ตรวจแล้วกดส่งอีกครั้ง')); setTick(x => x + 1); return false; }
    return true;
  };
  const confirm = async () => {
    if (!picked.length) { toast.error(tr('ตะกร้ายังว่าง — หยิบรายการก่อน')); return; }
    if (needWhy.length) { toast.error(`${tr('ใส่เหตุผลรายการที่เกิน MAX ก่อน:')} ${needWhy.slice(0, 3).map(l => l.r.it.name).join(', ')}`); return; }
    if (!book && !reason.trim()) { toast.error(tr('ใส่เหตุผลการเบิกก่อน')); return; }
    const overs = picked.filter(l => chkOf(l.r, l.qty).over > 0).length;
    if (!await askConfirm({ title: book ? `${tr('ส่งจองรอบ')} ${month} · CC ${cc}` : `${tr('ส่งเบิกด่วน')} · CC ${cc}`,
      message: `${picked.length} ${tr('รายการ')} · ${fmt(total)} ${tr('บาท')}${overs ? ` · ${tr('เกิน MAX')} ${overs} ${tr('รายการ (ผู้ดูแลอาจตีกลับ)')}` : ''} · ${tr('ในนามผู้ขอ: คุณ')} · ${tr('ส่งแล้วแก้ไม่ได้จนกว่าจะได้ผลอนุมัติ')}`, okLabel: book ? tr('ส่งจอง') : tr('ส่งเบิก') })) return;
    setBusy(true);
    const res = book ? await sendBook() : await sendUrgent();
    setBusy(false);
    if (!res) return;
    onNotify?.(res);
    if (res.blocked) toast.error(`${tr('ส่งแล้ว (')}${res.doc_no}${tr(') แต่หาผู้เซ็นไม่ได้:')} ${res.blocked}`);
    else toast.success(`${tr('ส่งแล้ว —')} ${res.doc_no || ''} · ${tr('ดูขั้นที่ ใบของฉัน')}`);
    try { sessionStorage.removeItem(key0); sessionStorage.removeItem(`${key0}:why`); } catch { /* ไม่มี storage */ }
    onSent?.();
  };
  const header = async (table, extra) => {
    const { data: u } = await supabase.auth.getUser();
    const h = await supabase.from(table).insert({ cost_center: cc, section: homeSection || null, created_by: u?.user?.id, created_by_name: fullName || null, ...extra }).select('id').single();
    return checkWrite(h, tr('สร้างใบ')) ? h.data.id : null;
  };
  /* ล้มกลางทาง = ใบร่างค้างไว้ โหลดใหม่ให้เห็นใบนั้น (กดส่งซ้ำ = ใช้ใบเดิม ไม่สร้างซ้ำ) */
  const fail = () => { setTick(x => x + 1); return null; };
  const sendBook = async () => {
    if (doc.d && !await fresh('su_bookings')) return null;
    const id = doc.d?.id || await header('su_bookings', { month });
    if (!id) return fail();
    const has = new Set(picked.map(l => l.id));
    const rowsUp = [...picked.map(l => ({ booking_id: id, item_id: l.id, qty: Number(l.qty), over_reason: chkOf(l.r, l.qty).over > 0 ? String(why[l.id]).trim() : null })),
      ...doc.lines.filter(l => !has.has(l.item_id) && Number(l.qty) > 0).map(l => ({ booking_id: id, item_id: l.item_id, qty: 0, over_reason: null }))];   // เอาออกจากตะกร้า = 0
    if (!checkWriteRows(await supabase.from('su_booking_lines').upsert(rowsUp, { onConflict: 'booking_id,item_id' }).select('id'), tr('บันทึกรายการจอง'))) return fail();
    const h = await supabase.from('su_bookings').select('updated_at').eq('id', id).single();
    if (!checkWrite(h, tr('อ่านใบจอง'))) return fail();
    const res = await supabase.rpc('su_submit_booking', { p_id: id, p_expected_updated: h.data.updated_at });
    return checkWrite(res, tr('ส่งใบจอง')) ? res.data : fail();
  };
  const sendUrgent = async () => {
    let id = doc.d?.id;
    if (id) {
      if (!await fresh('su_requests')) return null;
      if (!checkWriteRows(await supabase.from('su_requests').update({ reason: reason.trim() }).eq('id', id).select('id'), tr('แก้ใบเบิก'))) return fail();
      if (!checkWrite(await supabase.from('su_request_lines').upsert(picked.map(x => ({ request_id: id, item_id: x.id, qty: Number(x.qty) })), { onConflict: 'request_id,item_id' }), tr('บันทึกรายการเบิก'))) return fail();
      const has = new Set(picked.map(l => l.id));
      const off = doc.lines.filter(l => !has.has(l.item_id)).map(l => l.id);
      if (off.length && !checkWriteRows(await supabase.from('su_request_lines').delete().in('id', off).select('id'), tr('เอารายการออก'))) return fail();
    } else {
      id = await header('su_requests', { reason: reason.trim() });
      if (!id) return null;
      if (!checkWrite(await supabase.from('su_request_lines').insert(picked.map(x => ({ request_id: id, item_id: x.id, qty: Number(x.qty) }))), tr('เพิ่มรายการขอเบิก'))) {
        toast.error(tr('ใบร่างค้างอยู่ที่ ใบของฉัน — เปิดแก้แล้วส่งต่อได้')); return null;
      }
    }
    const res = await supabase.rpc('su_submit_request', { p_id: id, p_expected_updated: null });
    if (!checkWrite(res, tr('ส่งใบขอเบิก'))) { if (!doc.d) toast.error(tr('ใบร่างค้างอยู่ที่ ใบของฉัน — เปิดแก้แล้วส่งต่อได้')); return null; }
    return res.data;
  };

  const move = async (kind) => {
    const n = Number(mvQty);
    if (mvQty === '' || !Number.isFinite(n) || n < 0 || (kind === 'use' && n === 0)) { toast.error(tr('ใส่จำนวนให้ถูกต้องก่อน')); return; }
    if (kind === 'count_cc' && !await askConfirm({ title: `${tr('ตั้งยอดนับจริง')} ${sel.it.mat_no}`,
      message: `${tr('คงเหลือในระบบ')} ${fmt(sel.on_hand)} → ${tr('นับได้')} ${fmt(n)} ${sel.it.uom || ''} (CC ${cc})`, okLabel: tr('บันทึกยอดนับ') })) return;
    setBusy(true);
    const res = await supabase.rpc('su_move', { p_kind: kind, p_item: sel.item_id, p_qty: n, p_cc: cc, p_note: kind === 'use' ? tr('บันทึกใช้') : tr('ตรวจนับแผนก') });
    setBusy(false);
    if (!checkWrite(res, kind === 'use' ? tr('บันทึกใช้') : tr('ตรวจนับ'))) return;
    toast.success(`${tr('บันทึกแล้ว — คงเหลือ')} ${fmt(res.data?.cc_bal)} ${sel.it.uom || ''}`);
    setSel(null); setMvQty(''); setTick(x => x + 1);
  };

  const cartBox = (
    <div ref={cartRef} style={{ ...card, display: 'grid', gap: 10, alignContent: 'start', ...(isMobile ? null : { position: 'sticky', top: 12 }) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 15 }}><Icon glyph="🛒" size="1em" /> {tr('ตะกร้า')}</b>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>CC {cc} · {book ? `${tr('รอบ')} ${month}` : reqId ? tr('แก้ใบเบิกด่วน') : tr('เบิกด่วน')}</span>
        <span style={{ flex: 1 }} />
        {lines.length > 0 && <button type="button" className="pg-btn sm" disabled={locked} onClick={() => { setCart({}); setWhy({}); }}>{tr('ล้าง')}</button>}
      </div>
      {!lines.length ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีของในตะกร้า — กด "หยิบใส่ตะกร้า" ที่สินค้า')}</div> : (
        <div style={{ display: 'grid', gap: 8, maxHeight: isMobile ? 'none' : 360, overflowY: 'auto' }}>
          {lines.map(({ r, id, qty }) => {
            const chk = chkOf(r, qty), short = !book && r.it.store_qty != null && Number(qty) > Number(r.it.store_qty);
            return (
              <div key={id} style={{ display: 'grid', gap: 4, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{r.it.name}</div>
                    <div style={{ ...mono, fontSize: 11, color: 'var(--muted)' }}>MAT {r.it.mat_no}</div>
                  </div>
                  <button type="button" className="pg-btn" style={{ height: 24, width: 24, padding: 0 }} onClick={() => drop(id)} aria-label={`${tr('เอาออก')} ${r.it.name}`}>✕</button>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Stepper value={qty} onChange={v => setQty(id, v)} disabled={busy || locked} />
                  <span style={{ fontSize: 12, color: 'var(--text2)' }}>{r.it.uom}</span>
                  <span style={{ flex: 1 }} />
                  <b style={{ fontSize: 13 }}>{r.it.unit_price == null ? tr('ยังไม่มีราคา') : `${fmt(lineValue(Number(qty) || 0, r.it.unit_price))} ฿`}</b>
                </div>
                {chk.over > 0 && <span style={{ fontSize: 12, color: toneVar('bad') }}>{tr('รวมแล้ว')} {fmt(chk.after)} {tr('เกิน MAX')} {fmt(r.max_qty)} {tr('อยู่')} {fmt(chk.over)}{book ? ` · ${tr('ต้องใส่เหตุผล')}` : ''}</span>}
                {chk.over > 0 && book && <input style={{ ...inp, width: '100%' }} value={why[id] || ''} disabled={busy || locked} onChange={e => setWhy(w => ({ ...w, [id]: e.target.value }))} placeholder={tr('เหตุผลที่จองเกิน MAX')} aria-label={`${tr('เหตุผลที่จองเกิน MAX')} ${r.it.name}`} />}
                {short && <span style={{ fontSize: 12, color: toneVar('warn') }}>{tr('สโตร์มี')} {fmt(r.it.store_qty)} — {tr('จ่ายได้ไม่ครบในครั้งเดียว')}</span>}
              </div>
            );
          })}
        </div>
      )}
      {gone > 0 && <span style={{ fontSize: 11, color: toneVar('warn') }}>{gone} {tr('รายการในตะกร้าไม่อยู่ในสต็อกของ CC นี้แล้ว (ไม่ส่ง)')}</span>}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}>
        <span>{picked.length} {tr('รายการ')}</span><b>{fmt(total)} {tr('บาท')}</b>
      </div>
      {noPrice > 0 && <span style={{ fontSize: 11, color: toneVar('warn') }}>{noPrice} {tr('รายการยังไม่มีราคา (ไม่นับในยอด)')}</span>}
      {book && doc.budget === undefined && <span style={{ fontSize: 12, color: toneVar('bad') }}>{tr('อ่านงบไม่สำเร็จ')}</span>}
      {book && doc.budget !== undefined && (bs.state === 'no_budget' ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่ได้ตั้งงบเดือนนี้')}</span>
        : <span style={{ fontSize: 12, color: toneVar(bs.state === 'over' ? 'bad' : bs.state === 'near' ? 'warn' : 'good') }}>{tr('งบ')} {fmt(doc.budget)} · {tr('ใช้')} {Math.round(bs.pct * 100)}%</span>)}
      {!book && <input style={{ ...inp, width: '100%' }} value={reason} onChange={e => setReason(e.target.value)} placeholder={tr('เหตุผลการเบิก เช่น ของหมด / งานด่วน (บังคับ)')} disabled={!canPick} />}
      <BusyButton type="button" variant="primary" style={{ justifyContent: 'center' }} disabled={busy || !canPick || !picked.length} onClick={confirm}>{book ? tr('ส่งจอง') : tr('ส่งเบิกด่วน')}</BusyButton>
      {!canReq && reqBlock && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{reqBlock}</span>}
      {book && win && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('รอบที่เปิดอยู่')} {win.month} · {tr('ปิดรับ')} {win.deadline}</span>}
    </div>
  );

  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 320px', gap: 12, alignItems: 'start' }}>
      {/* แถบตะกร้ามือถือต้องอยู่ในกล่อง block (ไม่ใช่ลูกตรงของ grid) — sticky ในช่อง grid ขยับไม่ได้เพราะกรอบ = ช่องของตัวเอง */}
      <div style={{ minWidth: 0 }}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, minWidth: 0 }}>
        <div style={{ ...card, padding: '10px 14px' }}><StepFlow steps={flow.steps} unknown={!flow.known} waiting={flow.waiting && tr(flow.waiting)} /></div>
        {doc.err && <NoticeBar tone="bad" style={{ marginBottom: 0 }}>{tr('อ่านใบเดิมไม่สำเร็จ — ยังไม่ให้ส่ง กันใบซ้ำ:')} {doc.err}</NoticeBar>}
        {locked && <NoticeBar tone="info" style={{ marginBottom: 0 }}>{book ? `${tr('หน่วยงานนี้ส่งจองรอบ')} ${month} ${tr('แล้ว — ของเพิ่มให้ใช้ เบิกด่วน หรือเลือกรอบถัดไป')}` : tr('ใบเบิกนี้ส่งแล้ว แก้ไม่ได้')} · <Link to="?tab=mine" style={linkStyle}>{tr('ดูใบของฉัน')}</Link></NoticeBar>}
        {doc.d?.status === 'rejected' && <NoticeBar tone="bad" style={{ marginBottom: 0 }}>{tr('ใบถูกตีกลับ:')} {doc.d.reject_reason || '—'} — {tr('แก้ในตะกร้าแล้วส่งใหม่')}</NoticeBar>}
        {late && !locked && <NoticeBar tone="warn" style={{ marginBottom: 0 }}>{tr('เลยรอบจองของเดือนนี้แล้ว (จองวันที่ 1–7 ของเดือนก่อนหน้า) — ยังส่งได้ แต่สโตร์อาจสั่งของไม่ทัน')}</NoticeBar>}
        {state.err && <NoticeBar tone="bad" style={{ marginBottom: 0 }}>{tr('โหลดรายการของ CC ไม่สำเร็จ:')} {state.err}</NoticeBar>}
        {sel && (
          <div style={{ ...card, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            {sel.it.image_path ? <AttachImage url={suImageUrl(sel.it.image_path)} title={sel.it.name} alt={sel.it.name} maxHeight={120} lazy={false} /> : null}
            <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 220 }}>
              <div style={{ fontWeight: 800 }}>{sel.it.name} · <span style={{ ...mono, fontWeight: 600 }}>MAT {sel.it.mat_no}</span>
                <span style={{ color: 'var(--muted)', fontWeight: 600 }}> ({tr('คงเหลือ')} {fmt(sel.on_hand)} {sel.it.uom})</span></div>
              {canMove ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input style={{ ...inp, width: 100 }} type="number" min="0" value={mvQty} onChange={e => setMvQty(e.target.value)} placeholder={tr('จำนวน')} />
                  <BusyButton disabled={busy} onClick={() => move('use')}>{tr('บันทึกใช้')}</BusyButton>
                  <BusyButton disabled={busy} onClick={() => move('count_cc')}>{tr('ตั้งยอดนับจริง')}</BusyButton>
                </div>
              ) : <div style={{ fontSize: 12, color: 'var(--muted)' }}>{moveBlock}</div>}
            </div>
            <button className="pg-btn" onClick={() => setSel(null)}>{tr('ปิด')}</button>
          </div>
        )}
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
          {loading ? tr('กำลังโหลด…') : `${shown.length}${shown.length < rows.length ? ` / ${rows.length}` : ''} ${tr('รายการของ CC')} ${cc} · ${tr('กดชื่อเพื่อดูรูป / บันทึกใช้ / ตรวจนับ')}`}
        </div>
        {!loading && !rows.length && !state.err ? (
          <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{tr('CC นี้ยังไม่มีรายการ — ตั้งรายการ + MAX/MIN ที่ Setting › MAX/MIN หรือให้สโตร์นำเข้าไฟล์')}</div>
        ) : view === 'card' ? (
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile ? 150 : 190}px, 1fr))`, gap: 10, alignContent: 'start' }}>
            {shown.map(r => {
              const inCart = cart[r.item_id] !== undefined;
              return (
                <div key={r.id} style={{ ...card, padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column',
                  border: `1px solid ${inCart ? 'var(--accent)' : 'var(--border)'}`, boxShadow: inCart ? '0 0 0 1px var(--accent)' : 'none' }}>
                  <button type="button" onClick={() => { setSel(r); setMvQty(''); }} aria-label={`${tr('ดูรายละเอียด')} ${r.it.name || r.it.mat_no || ''}`}
                    style={{ border: 'none', padding: 0, background: 'var(--bg2)', cursor: 'pointer', aspectRatio: '1 / 1', display: 'grid', placeItems: 'center', position: 'relative' }}>
                    {r.it.image_path ? <img src={suImageUrl(r.it.image_path)} alt={r.it.name} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                      : <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่มีรูป')}</span>}
                    {r.st && r.st !== 'normal' && <span style={{ position: 'absolute', top: 6, left: 6 }}><StockChip st={r.st} /></span>}
                    {inCart && <span style={{ position: 'absolute', top: 6, right: 6 }}><Chip tone="good">{tr('ในตะกร้า')} {fmt(cart[r.item_id])}</Chip></span>}
                  </button>
                  <div style={{ padding: '8px 10px', display: 'grid', gap: 4, flex: 1, alignContent: 'start' }}>
                    <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.35, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', minHeight: '2.7em' }} title={r.it.name || ''}>{r.it.name || '—'}</div>
                    <div style={{ ...mono, fontSize: 11, color: 'var(--muted)' }}>MAT {r.it.mat_no || '—'}</div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
                      <b style={{ fontSize: 15, color: 'var(--accent)' }}>{r.it.unit_price == null ? tr('ยังไม่มีราคา') : `฿${fmt(r.it.unit_price)}`}</b>
                      <span style={muted}>/ {r.it.uom || '—'}</span>
                    </div>
                    <div style={muted}>{tr('หน่วยงานมี')} <b style={{ color: 'var(--text)' }}>{fmt(r.on_hand)}</b>{r.max_qty != null ? ` / MAX ${fmt(r.max_qty)}` : ''}</div>
                    <div style={muted}>{tr('สโตร์มี')} {r.it.store_qty == null ? tr('ยังไม่นับ') : fmt(r.it.store_qty)}</div>
                  </div>
                  <div style={{ padding: '0 10px 10px' }}>
                    {inCart ? <div style={{ display: 'flex', justifyContent: 'center' }}><Stepper value={cart[r.item_id]} onChange={v => setQty(r.item_id, v)} disabled={busy || locked} /></div>
                      : <button type="button" className="pg-btn primary" style={{ width: '100%' }} disabled={!canPick} title={canReq ? '' : reqBlock}
                        onClick={() => setQty(r.item_id, 1)}>{tr('หยิบใส่ตะกร้า')}</button>}
                  </div>
                </div>
              );
            })}
            {!shown.length && <div style={{ ...card, gridColumn: '1 / -1', fontSize: 13, color: 'var(--muted)' }}>{tr('ไม่พบสินค้าตามที่กรอง/ค้นหา')}</div>}
          </div>
        ) : (
          <div style={{ ...card, padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>
                <th style={{ ...th, textAlign: 'center' }}>{tr('รูป')}</th><th style={th}>Material</th><th style={th}>{tr('รายละเอียด')}</th><th style={th}>BUN</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('ราคา')}</th><th style={{ ...th, textAlign: 'right' }}>MIN</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือ')}</th><th style={{ ...th, textAlign: 'right' }}>MAX</th>
                <th style={th}>{tr('สถานะ')}</th><th style={{ ...th, textAlign: 'center' }}>{tr('เบิก')}</th>
              </tr></thead>
              <tbody>
                {shown.map(r => {
                  const inCart = cart[r.item_id] !== undefined;
                  return (
                    <tr key={r.id} style={{ background: inCart ? 'var(--accent-dim)' : sel?.id === r.id ? 'var(--bg2)' : undefined }}>
                      <td style={{ ...td, width: 56 }}><div style={{ display: 'flex', justifyContent: 'center' }}>
                        {r.it.image_path ? <img src={suImageUrl(r.it.image_path)} alt={r.it.name} loading="lazy" style={thumb} />
                          : <div style={{ ...thumb, display: 'grid', placeItems: 'center', fontSize: 11, color: 'var(--muted)', background: 'var(--bg2)' }}>{tr('ไม่มีรูป')}</div>}
                      </div></td>
                      <td style={{ ...td, ...mono, whiteSpace: 'nowrap' }}>{r.it.mat_no}</td>
                      <td style={td}>
                        <button type="button" onClick={() => { setSel(r); setMvQty(''); }} style={{ ...linkBtn, color: 'var(--text)', fontWeight: 600 }}>{r.it.name || '—'}</button>
                        {r.it.order_rule && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.it.order_rule}</div>}
                      </td>
                      <td style={td}>{r.it.uom}</td>
                      <td style={num}>{r.it.unit_price == null ? '—' : fmt(r.it.unit_price)}</td>
                      <td style={num}>{fmt(r.min_qty)}</td>
                      <td style={{ ...num, fontWeight: 800 }}>{fmt(r.on_hand)}</td>
                      <td style={num}>{fmt(r.max_qty)}</td>
                      <td style={td}><StockChip st={r.st} /></td>
                      <td style={{ ...td, textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {inCart ? <Stepper value={cart[r.item_id]} onChange={v => setQty(r.item_id, v)} disabled={busy || locked} />
                          : <button type="button" className="pg-btn sm" disabled={!canPick} title={canReq ? '' : reqBlock}
                            onClick={() => setQty(r.item_id, 1)}>{tr('หยิบ')} +</button>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      {isMobile && picked.length > 0 && (
        <div className="m-stickfoot" style={{ position: 'sticky', bottom: 0, zIndex: 5, marginTop: 10, display: 'flex', alignItems: 'center', gap: 10,
          padding: '10px 12px', background: 'var(--card)', border: '1px solid var(--accent)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-float)' }}>
          <span style={{ fontSize: 14 }}><Icon glyph="🛒" size="1em" /> <b>{picked.length}</b> {tr('รายการ')}</span>
          <b style={{ fontSize: 14 }}>{`${fmt(total)} ฿`}</b>
          <span style={{ flex: 1 }} />
          <button type="button" className="pg-btn primary" onClick={() => cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{tr('ไปที่ตะกร้า')}</button>
        </div>
      )}
      </div>
      {cartBox}
    </div>
  );
}

/* ① เลือก CC ก่อนเข้าร้าน — CC ที่ฉันเป็นสมาชิก (ผู้เบิกที่ติ๊ก "เบิก" · เจ้าหน้าที่ดูแล) + CC ที่ดูแลตามโปรไฟล์ (`resp_cost_centers`)
   · ไม่มีเลย = ช่องค้นหา CC อย่างเดียว (สิทธิ์จริงตัดสินที่ร้าน + DB เหมือนเดิม) · การ์ดบอกของค้างตะกร้า (sessionStorage) */
export function ShopCcPicker({ uid, respCostCenters, onPick }) {
  const { rows: ccRows } = useCostCentersState();
  const [mine, setMine] = useState({ rows: [], err: '', loading: true });
  useEffect(() => {
    let alive = true;
    if (!uid) { setMine({ rows: [], err: '', loading: !uid }); return () => { alive = false; }; }
    supabase.from('su_members').select('user_id, cost_center, role, can_request, can_book').eq('user_id', uid).limit(500).then(({ data, error }) => {
      if (alive) setMine({ rows: error ? [] : (data || []).filter(r => r.user_id === uid), err: error ? error.message : '', loading: false });
    });
    return () => { alive = false; };
  }, [uid]);
  const cards = useMemo(() => {
    const m = new Map();
    const put = (c, tag) => { const k = String(c || '').trim(); if (!k) return; const x = m.get(k) || { cc: k, tags: new Set() }; x.tags.add(tag); m.set(k, x); };
    for (const r of mine.rows) {
      if (isSuCcAdmin(r)) put(r.cost_center, 'ดูแล');
      else { if (r.can_request !== false) put(r.cost_center, 'เบิก'); if (r.can_book !== false) put(r.cost_center, 'จอง'); }
    }
    for (const c of respCostCenters || []) put(c, 'ในความรับผิดชอบ');
    const nameOf = (c) => (ccRows || []).find(r => String(r.code).trim() === c)?.name || '';
    return [...m.values()].map(x => ({ ...x, name: nameOf(x.cc), cart: cartCount(x.cc) }))
      .sort((a, b) => (b.cart - a.cart) || a.cc.localeCompare(b.cc, 'en', { numeric: true }));
  }, [mine.rows, respCostCenters, ccRows]);
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <div style={{ fontSize: 16, fontWeight: 800 }}>{tr('เลือกหน่วยงานที่จะจอง / เบิก')}</div>
      {mine.err && <NoticeBar tone="bad" style={{ marginBottom: 0 }}>{tr('อ่านรายชื่อสมาชิกไม่สำเร็จ:')} {mine.err}</NoticeBar>}
      {mine.loading ? <div style={muted}>{tr('กำลังโหลด…')}</div> : cards.length > 0 && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 10 }}>
          {cards.map(c => (
            <button key={c.cc} type="button" onClick={() => onPick(c.cc)}
              style={{ ...card, textAlign: 'left', cursor: 'pointer', display: 'grid', gap: 6, color: 'var(--text)', font: 'inherit' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <b style={{ fontSize: 16 }}>{c.cc}</b>
                <span style={{ flex: 1 }} />
                {c.cart > 0 && <Chip tone="good"><Icon glyph="🛒" size="1em" /> {c.cart}</Chip>}
              </div>
              <div style={{ fontSize: 13, color: 'var(--text2)', minHeight: '1.3em' }}>{c.name || '—'}</div>
              <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>{[...c.tags].map(t => <Chip key={t}>{tr(t)}</Chip>)}</div>
            </button>))}
        </div>
      )}
      {!mine.loading && !cards.length && <div style={muted}>{tr('คุณยังไม่อยู่ในรายชื่อสมาชิกของ CC ไหน — ค้นหา CC ด้านล่าง (ระบบตรวจสิทธิ์ตอนยืนยันเบิก)')}</div>}
      <div style={{ ...card, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span className="filter-label">{cards.length ? tr('CC อื่น') : tr('Cost Center')}</span>
        <div style={{ minWidth: 280 }}><CostCenterSelect value="" onChange={({ code }) => { if (code) onPick(code); }} placeholder={tr('พิมพ์รหัส/ชื่อ Cost Center')} /></div>
      </div>
    </div>
  );
}
