/* ══ 🛒 Store Usage › เบิก › เลือกของ (25/12 · ปรับ 26/12 คำสั่ง user "หลักการเหมือนซื้อของออนไลน์หยิบใส่ตะกร้า") ══
   ใบเบิกรายครั้ง (`su_requests` → RPC `su_submit_request`) — สโตร์เตรียมของ → ส่ง → ผู้รับกดรับ · ไม่มีขั้นหัวหน้าเซ็น
   · การ์ดบอก "มีอยู่" ของหน่วยงาน + "ขอไว้ยังไม่ได้รับ" (กันขอซ้ำ) · จองรอบเดือนอยู่ที่ รับเข้า › จองรอบเดือน
   · `?req=` = แก้ใบร่าง/ตีกลับ · ตะกร้าจำใน sessionStorage แยกตามหน่วยงาน (ปิดเบราว์เซอร์ = ล้าง)
   🔒 ด่านจริง = RLS + RPC ฝั่ง DB (จอแค่ปิดปุ่ม + บอกเหตุผล) */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { AttachImage } from '../../components/ImageLightbox';
import Segmented from '../../components/Segmented';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { lineValue, stockStatus, STOCK_STATUS_META } from '../../utils/storeUsage';
import { itemFlow } from '../../utils/suFlow';
import { toneVar } from '../../utils/statusTone';
import useIsMobile from '../../utils/useIsMobile';
import { tr } from '../../utils/i18n';
import { card, inp, td, num, fmt, mono, muted, Chip, StockChip, Notice, Table, ItemLabel, SuBar, Body, Blank } from './suUi';
import { loadCcItems, loadDocs, loadOnOrder, suImageUrl, hit } from './suData';

const load = (k) => { try { const v = JSON.parse(sessionStorage.getItem(k) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const save = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* โหมดส่วนตัว = ตะกร้าไม่จำ */ } };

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

/** เปลี่ยนหน่วยงาน/ใบ = หน้าแม่ remount ด้วย key (ตะกร้าไม่ทับกัน) */
export default function ShopTab({ lead, cc, dept, reqId, q, tick, can, block, homeSection, fullName, onSent }) {
  const isMobile = useIsMobile();
  const key0 = `su_cart:${cc}${reqId ? `:req:${reqId}` : ''}`;
  const cartRef = useRef(null);
  const [n, setN] = useState(0);
  const [stF, setStF] = useState('');
  const [view, setView] = useState('card');
  const [state, setState] = useState({ rows: null, flow: {}, err: '' });
  const [cart, setCart] = useState(() => load(key0));
  const [doc, setDoc] = useState({ loading: !!reqId, d: null, lines: [], err: '' });
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { save(key0, cart); }, [key0, cart]);

  useEffect(() => {
    let alive = true;
    if (!cc) return () => { alive = false; };
    Promise.all([loadCcItems(cc), loadDocs({ cc, hist: 0 }), loadOnOrder()]).then(([it, d, oo]) => {
      if (alive) setState({ rows: it.rows, flow: itemFlow(d.docs, oo.map), err: String(it.error || d.error || oo.error || '') });
    });
    return () => { alive = false; };
  }, [cc, tick, n]);
  /* ใบเบิกที่กำลังแก้ — ตะกร้าว่าง + ใบยังแก้ได้ = เติมจากใบให้ */
  useEffect(() => {
    let alive = true;
    if (!reqId) return () => { alive = false; };
    (async () => {
      const h = await supabase.from('su_requests').select('id, doc_no, status, reason, reject_reason, updated_at').eq('id', reqId).eq('cost_center', cc).maybeSingle();
      const ln = h.data ? await supabase.from('su_request_lines').select('id, item_id, qty').eq('request_id', h.data.id).limit(1000) : { data: [], error: null };
      if (!alive) return;
      const err = h.error?.message || ln.error?.message || (!h.data ? tr('ไม่พบใบเบิกนี้') : '');
      setDoc({ loading: false, d: h.data || null, lines: ln.data || [], err });
      if (err || !['draft', 'rejected'].includes(h.data.status)) return;
      setCart(c => (Object.keys(c).length ? c : Object.fromEntries((ln.data || []).filter(l => Number(l.qty) > 0).map(l => [l.item_id, Number(l.qty)]))));
      setReason(r => r || h.data.reason || '');
    })();
    return () => { alive = false; };
  }, [cc, reqId, n]);
  const locked = !!doc.d && !['draft', 'rejected'].includes(doc.d.status);
  const canPick = can && !locked && !doc.loading && !doc.err;

  const rows = useMemo(() => (state.rows || []).filter(r => r.su_items?.is_active !== false).map(r => ({ ...r, it: r.su_items || {}, st: stockStatus({ onHand: r.on_hand, max: r.max_qty, min: r.min_qty }), wait: state.flow[r.item_id]?.left || 0 }))
    .sort((a, b) => String(a.it.name || '').localeCompare(String(b.it.name || ''), 'th')), [state]);
  const byItem = useMemo(() => new Map(rows.map(r => [r.item_id, r])), [rows]);
  const shown = rows.filter(r => (!stF || r.st === stF) && hit(q, r.it.mat_no, r.it.name));
  const lines = Object.entries(cart).map(([id, qty]) => ({ r: byItem.get(id), id, qty })).filter(x => x.r);
  const gone = state.rows ? Object.keys(cart).length - lines.length : 0;   // รายการที่ไม่อยู่ในหน่วยงานแล้ว (ทะเบียนเปลี่ยน)
  const picked = lines.filter(l => Number(l.qty) > 0);
  const total = picked.reduce((s, l) => s + (lineValue(Number(l.qty), l.r.it.unit_price) || 0), 0);
  const noPrice = picked.filter(l => l.r.it.unit_price == null).length;
  const setQty = (id, v) => setCart(c => ({ ...c, [id]: v }));
  const drop = (id) => setCart(c => { const x = { ...c }; delete x[id]; return x; });

  const send = async () => {
    let id = doc.d?.id;
    if (id) {
      /* ใบนี้ถูกคนอื่นแก้ระหว่างที่ตะกร้าเปิดอยู่ = ไม่ทับ ให้โหลดใหม่ */
      const f = await supabase.from('su_requests').select('updated_at').eq('id', id).maybeSingle();
      if (f.error || !f.data) { toast.error(`${tr('ตรวจใบเดิมไม่สำเร็จ')}${f.error ? `: ${f.error.message}` : ''}`); return null; }
      if (f.data.updated_at !== doc.d.updated_at) { toast.error(tr('มีคนแก้ใบนี้ระหว่างที่คุณเลือกของ — โหลดใบล่าสุดให้แล้ว ตรวจแล้วกดส่งอีกครั้ง')); setN(x => x + 1); return null; }
      if (!checkWriteRows(await supabase.from('su_requests').update({ reason: reason.trim() }).eq('id', id).select('id'), tr('แก้ใบเบิก'))) return null;
      if (!checkWrite(await supabase.from('su_request_lines').upsert(picked.map(x => ({ request_id: id, item_id: x.id, qty: Number(x.qty) })), { onConflict: 'request_id,item_id' }), tr('บันทึกรายการเบิก'))) return null;
      const has = new Set(picked.map(l => l.id));
      const off = doc.lines.filter(l => !has.has(l.item_id)).map(l => l.id);
      if (off.length && !checkWriteRows(await supabase.from('su_request_lines').delete().in('id', off).select('id'), tr('เอารายการออก'))) return null;
    } else {
      const { data: u } = await supabase.auth.getUser();
      const h = await supabase.from('su_requests').insert({ cost_center: cc, section: homeSection || null, created_by: u?.user?.id, created_by_name: fullName || null, reason: reason.trim() }).select('id').single();
      if (!checkWrite(h, tr('สร้างใบ'))) return null;
      id = h.data.id;
      if (!checkWrite(await supabase.from('su_request_lines').insert(picked.map(x => ({ request_id: id, item_id: x.id, qty: Number(x.qty) }))), tr('เพิ่มรายการขอเบิก'))) { toast.error(tr('ใบร่างค้างอยู่ที่ เบิก › ใบเบิก — เปิดแก้แล้วส่งต่อได้')); return null; }
    }
    const res = await supabase.rpc('su_submit_request', { p_id: id, p_expected_updated: null });
    if (!checkWrite(res, tr('ส่งใบขอเบิก'))) { toast.error(tr('ใบร่างค้างอยู่ที่ เบิก › ใบเบิก — เปิดแก้แล้วส่งต่อได้')); return null; }
    return res.data;
  };
  const confirm = async () => {
    if (!await askConfirm({ title: `${tr('ส่งใบเบิก')} · ${dept}`, message: `${picked.length} ${tr('รายการ')} · ${fmt(total)} ${tr('บาท')} · ${tr('ในนามผู้เบิก:')} ${fullName || '-'}`, okLabel: tr('ส่งใบเบิก') })) return;
    setBusy(true);
    const res = await send();
    setBusy(false);
    if (!res) return;
    toast.success(`${tr('ส่งแล้ว —')} ${res.doc_no || ''} · ${tr('รอสโตร์เตรียมของ')}`);
    try { sessionStorage.removeItem(key0); } catch { /* ไม่มี storage */ }
    onSent();
  };

  const waitText = (r) => r.wait > 0 && <span style={{ color: toneVar('info') }}>{tr('ขอไว้ยังไม่ได้รับ')} {fmt(r.wait)}</span>;
  const pickBtn = (r) => (cart[r.item_id] !== undefined ? <Stepper value={cart[r.item_id]} onChange={v => setQty(r.item_id, v)} disabled={busy || locked} />
    : <button type="button" className="pg-btn sm" style={{ justifyContent: 'center' }} disabled={!canPick} title={can ? undefined : block} onClick={() => setQty(r.item_id, 1)}>{tr('หยิบใส่ตะกร้า')}</button>);
  const pic = (r, h) => (r.it.image_path ? <AttachImage url={suImageUrl(r.it.image_path)} title={r.it.name} alt={r.it.name} maxHeight={h} /> : <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ไม่มีรูป')}</span>);

  const cartBox = (
    <div ref={cartRef} style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, alignContent: 'start', ...(isMobile ? null : { position: 'sticky', top: 12 }) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 15 }}><Icon glyph="🛒" size="1em" /> {tr('ตะกร้า')}</b>
        {doc.d && <span style={muted}>{tr('แก้ใบ')} {doc.d.doc_no || tr('ร่าง')}</span>}
        <span style={{ flex: 1 }} />
        {lines.length > 0 && <button type="button" className="pg-btn sm" disabled={locked} onClick={() => setCart({})}>{tr('ล้างตะกร้า')}</button>}
      </div>
      {!lines.length ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีของในตะกร้า')}</div> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8, maxHeight: isMobile ? 'none' : 380, overflowY: 'auto' }}>
          {lines.map(({ r, id, qty }) => (
            <div key={id} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                <div style={{ flex: 1, minWidth: 0 }}><ItemLabel it={r.it} sub={`${tr('มีอยู่')} ${fmt(r.on_hand)}`} /></div>
                <button type="button" className="pg-btn" style={{ height: 24, width: 24, padding: 0 }} onClick={() => drop(id)} aria-label={`${tr('เอาออก')} ${r.it.name}`}>✕</button>
              </div>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                <Stepper value={qty} onChange={v => setQty(id, v)} disabled={busy || locked} />
                <span style={muted}>{r.it.uom}</span><span style={{ flex: 1 }} />
                <b style={{ fontSize: 13 }}>{r.it.unit_price == null ? tr('ยังไม่มีราคา') : `${fmt(lineValue(Number(qty) || 0, r.it.unit_price))} ${tr('บาท')}`}</b>
              </div>
              {r.it.store_qty != null && Number(qty) > Number(r.it.store_qty) && <span style={{ fontSize: 12, color: toneVar('warn') }}>{tr('สโตร์มี')} {fmt(r.it.store_qty)} — {tr('จ่ายได้ไม่ครบในครั้งเดียว')}</span>}
            </div>))}
        </div>)}
      {gone > 0 && <span style={{ fontSize: 12, color: toneVar('warn') }}>{gone} {tr('รายการในตะกร้าไม่อยู่ในหน่วยงานนี้แล้ว (ไม่ส่ง)')}</span>}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>{picked.length} {tr('รายการ')}</span><b>{fmt(total)} {tr('บาท')}</b></div>
      {noPrice > 0 && <span style={{ fontSize: 12, color: toneVar('warn') }}>{noPrice} {tr('รายการยังไม่มีราคา (ไม่นับในยอด)')}</span>}
      <input style={{ ...inp, width: '100%' }} value={reason} onChange={e => setReason(e.target.value)} placeholder={tr('เหตุผลการเบิก (ต้องใส่)')} aria-label={tr('เหตุผลการเบิก (ต้องใส่)')} disabled={!canPick} />
      <BusyButton type="button" variant="primary" style={{ justifyContent: 'center' }} disabled={busy || !canPick || !picked.length || !reason.trim()} onClick={confirm}>{tr('ส่งใบเบิก')}</BusyButton>
      {!can && block && <span style={muted}>{block}</span>}
    </div>
  );

  return (
    <Body>
      <SuBar lead={lead} onClear={stF ? () => setStF('') : undefined}>
        <select value={stF} onChange={e => setStF(e.target.value)} aria-label={tr('สถานะสต็อก')}>
          <option value="">{tr('ทุกสถานะ')}</option>{Object.entries(STOCK_STATUS_META).map(([k, m]) => <option key={k} value={k}>{tr(m.label)}</option>)}
        </select>
        <Segmented label={tr('มุมมอง')} value={view} onChange={setView} options={[{ value: 'card', label: 'การ์ด' }, { value: 'table', label: 'ตาราง' }]} />
      </SuBar>
      {!cc ? <Blank>{tr('เลือกหน่วยงานก่อน แล้วรายการของหน่วยงานนั้นจะขึ้นให้หยิบ')}</Blank> : (
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 320px', gap: 12, alignItems: 'start' }}>
          {/* แถบตะกร้ามือถือต้องอยู่ในกล่อง block (ไม่ใช่ลูกตรงของ grid) — sticky ในช่อง grid ขยับไม่ได้ */}
          <div style={{ minWidth: 0 }}>
            <Body>
              {state.err && <Notice tone="bad">{tr('โหลดรายการของหน่วยงานไม่สำเร็จ:')} {state.err}</Notice>}
              {doc.err && <Notice tone="bad">{tr('อ่านใบเดิมไม่สำเร็จ — ยังไม่ให้ส่ง กันใบซ้ำ:')} {doc.err}</Notice>}
              {locked && <Notice tone="info">{tr('ใบเบิกนี้ส่งแล้ว แก้ไม่ได้')}</Notice>}
              {doc.d?.status === 'rejected' && <Notice tone="bad">{tr('ใบถูกตีกลับ:')} {doc.d.reject_reason || '—'} — {tr('แก้ในตะกร้าแล้วส่งใหม่')}</Notice>}
              {!state.rows ? <Blank>{tr('กำลังโหลด…')}</Blank>
                : !shown.length ? !state.err && <Blank>{rows.length ? tr('ไม่พบสินค้าตามที่กรอง/ค้นหา') : tr('หน่วยงานนี้ยังไม่มีรายการ — เพิ่มที่ คลัง › MAX/MIN + งบ')}</Blank>
                : view === 'card' ? (
                  <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fill, minmax(${isMobile ? 150 : 190}px, 1fr))`, gap: 10, alignContent: 'start' }}>
                    {shown.map(r => (
                      <div key={r.id} style={{ ...card, padding: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', borderColor: cart[r.item_id] !== undefined ? 'var(--accent)' : 'var(--border)' }}>
                        <div style={{ background: 'var(--bg2)', height: 130, display: 'grid', placeItems: 'center', overflow: 'hidden' }}>{pic(r, 130)}</div>
                        <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 5, flex: 1 }}>
                          <div style={{ fontSize: 13, fontWeight: 700, lineHeight: 1.3, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }} title={r.it.name}>{r.it.name || '—'}</div>
                          <div style={{ ...mono, fontSize: 11, color: 'var(--muted)' }}>MAT {r.it.mat_no}</div>
                          <div style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>{tr('มีอยู่')} <b>{fmt(r.on_hand)}</b> {r.it.uom} {r.st !== 'normal' && <StockChip st={r.st} />}</div>
                          <div style={{ fontSize: 12, minHeight: 16 }}>{waitText(r)}</div>
                          <div style={{ marginTop: 'auto', display: 'grid', gap: 6 }}><b style={{ fontSize: 13 }}>{r.it.unit_price == null ? tr('ยังไม่มีราคา') : `${fmt(r.it.unit_price)} ${tr('บาท')}`}</b>{pickBtn(r)}</div>
                        </div>
                      </div>))}
                  </div>
                ) : (
                  <Table cols={['รูป', 'รายการ', 'มีอยู่', 'MIN', 'MAX', 'ขอไว้ยังไม่ได้รับ', 'ราคา', 'สต็อก', 'เบิก']}>
                    {shown.map(r => (
                      <tr key={r.id}>
                        <td style={{ ...td, textAlign: 'center' }}>{pic(r, 36)}</td><td style={td}><ItemLabel it={r.it} sub={r.it.uom} /></td>
                        <td style={{ ...num, fontWeight: 800 }}>{fmt(r.on_hand)}</td><td style={num}>{fmt(r.min_qty)}</td><td style={num}>{fmt(r.max_qty)}</td>
                        <td style={num}>{r.wait > 0 ? fmt(r.wait) : '—'}</td><td style={num}>{fmt(r.it.unit_price)}</td><td style={td}>{r.st ? <StockChip st={r.st} /> : <Chip>—</Chip>}</td>
                        <td style={{ ...td, textAlign: 'center' }}>{pickBtn(r)}</td>
                      </tr>))}
                  </Table>)}
            </Body>
            {isMobile && picked.length > 0 && (
              <div className="m-stickfoot" style={{ position: 'sticky', bottom: 0, zIndex: 5, marginTop: 10, display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px', background: 'var(--card)', border: '1px solid var(--accent)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-float)' }}>
                <span style={{ fontSize: 14 }}><Icon glyph="🛒" size="1em" /> <b>{picked.length}</b> {tr('รายการ')}</span><b style={{ fontSize: 14 }}>{fmt(total)} {tr('บาท')}</b><span style={{ flex: 1 }} />
                <button type="button" className="pg-btn primary" onClick={() => cartRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{tr('ไปที่ตะกร้า')}</button>
              </div>)}
          </div>
          {cartBox}
        </div>)}
    </Body>
  );
}
