/* ══ 🛒 Store Usage › เบิก › เลือกของ (25/12 · ปรับ 26/12 คำสั่ง user "หลักการเหมือนซื้อของออนไลน์หยิบใส่ตะกร้า") ══
   ใบเบิกรายครั้ง (`su_requests` → RPC `su_submit_request`) — สโตร์เตรียมของ → ส่ง → ผู้รับกดรับ · ไม่มีขั้นหัวหน้าเซ็น
   · **01/01/2570 แบบร้านค้าออนไลน์** (user "ออกแบบให้เหมือนร้านค้าที่เราจะเลือกช๊อปออนไลน์"): เปิดมาเห็นของทั้งทะเบียนทันที ของหน่วยงานฉันขึ้นก่อน ·
     ทุกคนดูของทุกหน่วยงานได้ แต่หยิบได้เฉพาะของที่อยู่ในรายการของ "หน่วยงานที่เบิกให้" (อยู่ในตะกร้า · คนละช่องกับ "ดูหน่วยงานอื่น" ในแถบกรอง)
   · **01/01/2570 การ์ดเล็กเต็ม 1 จอพอดี ไม่เลื่อนขึ้นลง** (user · UI §6.87): `<FitCards>` คิดจำนวนต่อหน้าเอง · จอ ≥1200 ตะกร้าอยู่ขวา · แคบกว่านั้น = แถบล่าง กด "ดูตะกร้า"
   · การ์ดบอก "มีอยู่" ของหน่วยงาน + "ขอไว้ยังไม่ได้รับ" (กันขอซ้ำ) · จองรอบเดือนอยู่ที่ รับเข้า › จองรอบเดือน
   · `?req=` = แก้ใบร่าง/ตีกลับ · ตะกร้าจำใน sessionStorage แยกตามหน่วยงาน (ปิดเบราว์เซอร์ = ล้าง)
   🔒 ด่านจริง = RLS + RPC ฝั่ง DB (จอแค่ปิดปุ่ม + บอกเหตุผล) */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import CostCenterSelect from '../../components/CostCenterSelect';
import FitCards from '../../components/FitCards';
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
import useFitHeight from '../../utils/useFitHeight';
import { tr } from '../../utils/i18n';
import { card, inp, linkBtn, td, num, fmt, mono, muted, Chip, StockChip, Notice, Table, ItemLabel, SuBar, Body, Blank } from './suUi';
import { ccLabel, loadCatalog, loadCcItems, loadDocs, loadItemUnits, loadOnOrder, suImageUrl, hit } from './suData';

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

/** ป๊อปอัป "หน่วยงานไหนมีของนี้บ้าง" — ดูอย่างเดียว + หยิบให้หน่วยงานของฉัน */
function UnitsPopup({ r, cc, ccRows, pick, onClose }) {
  const [s, setS] = useState({ rows: null, err: '' });
  useEffect(() => {
    let alive = true;
    loadItemUnits(r.item_id).then(x => { if (alive) setS({ rows: x.rows, err: String(x.error || '') }); });
    return () => { alive = false; };
  }, [r.item_id]);
  const rows = [...(s.rows || [])].sort((a, b) => (b.cost_center === cc) - (a.cost_center === cc) || Number(b.on_hand) - Number(a.on_hand) || String(a.cost_center).localeCompare(String(b.cost_center)));
  return (
    <Modal title={r.it.name || '—'} closeOnBackdrop onClose={onClose} footer={pick}>
      <Body>
        <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
          {r.it.image_path && <div style={{ width: 110, flexShrink: 0 }}><AttachImage url={suImageUrl(r.it.image_path)} title={r.it.name} alt={r.it.name} maxHeight={100} /></div>}
          <div style={{ display: 'grid', gap: 4, fontSize: 13 }}><span style={{ ...mono, color: 'var(--muted)' }}>MAT {r.it.mat_no}</span><Price it={r.it} size={18} /><StoreQty it={r.it} /></div>
        </div>
        {s.err ? <Notice tone="bad">{tr('อ่านยอดของหน่วยงานอื่นไม่สำเร็จ:')} {s.err}</Notice> : !s.rows ? <Blank>{tr('กำลังโหลด…')}</Blank> : !rows.length ? <Blank>{tr('ยังไม่มีหน่วยงานใช้')}</Blank> : (
          <Table cols={['หน่วยงาน', 'มีอยู่', 'MAX']} pageSize={25}>
            {rows.map(x => (
              <tr key={x.id} style={x.cost_center === cc ? { background: 'var(--accent-dim)', fontWeight: 700 } : undefined}>
                <td style={td}>{ccLabel(ccRows, x.cost_center)}{x.cost_center === cc && ` (${tr('ของฉัน')})`}</td><td style={num}>{fmt(x.on_hand)}</td><td style={num}>{fmt(x.max_qty)}</td>
              </tr>))}
          </Table>)}
        <span style={muted}>{tr('ดูยอดของหน่วยงานอื่นได้ แต่เบิกให้ได้เฉพาะหน่วยงานของคุณ')}</span>
      </Body>
    </Modal>
  );
}
const oneLine = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' };
const Price = ({ it, size = 16 }) => (it.unit_price == null ? <b style={{ fontSize: 13 }}>{tr('ยังไม่มีราคา')}</b>
  : <span><b style={{ fontSize: size }}>{fmt(it.unit_price)}</b> <span style={muted}>{tr('บาท')} / {it.uom || '—'}</span></span>);
const StoreQty = ({ it }) => (it.store_qty == null ? <span style={muted}>{tr('ไม่รู้ยอดสโตร์')}</span>
  : <span style={{ fontSize: 12, color: toneVar(Number(it.store_qty) > 0 ? 'good' : 'bad') }}>{Number(it.store_qty) > 0 ? `${tr('สโตร์มี')} ${fmt(it.store_qty)}` : tr('สโตร์หมด รอของเข้า')}</span>);

/** ตัวกรองที่พับได้บนมือถือ (FilterBar โชว์ <Segmented> ตรงๆ เสมอ ⇒ ห่อไว้ให้พับรวมแถวเดียว) */
const Fold = ({ children }) => children;

/** หน้าร้าน: ทะเบียนสินค้า + ตัวกรองการดู อยู่ชั้นนี้ · ตะกร้าอยู่ <Shop> ที่ remount ตามหน่วยงาน/ใบ (ตะกร้าไม่ทับกัน · ของไม่ต้องโหลดซ้ำ) */
export default function ShopTab({ linkCc, ...p }) {
  const [cat, setCat] = useState({ rows: null, err: '' });
  const [asked, setView] = useState(null);           // null = ยังไม่เลือก · 'all' · 'mine' · รหัสหน่วยงานอื่น
  const [stF, setStF] = useState('');
  const [mode, setMode] = useState('card');
  const [pg, setPg] = useState({ key: '', at: 0 });
  const [other, setOther] = useState({ cc: '', rows: null, err: '' });
  /* ลิงก์ ?cc= ไปหน่วยงานที่ฉันเบิกให้ไม่ได้ = เปิดดูของหน่วยงานนั้น */
  const view = asked ?? (linkCc && linkCc !== p.cc ? linkCc : 'all');
  const unit = view === 'all' || view === 'mine' || view === p.cc ? '' : view;
  useEffect(() => {
    let alive = true;
    loadCatalog().then(r => { if (alive) setCat({ rows: r.rows, err: String(r.error || '') }); });
    return () => { alive = false; };
  }, [p.tick]);
  useEffect(() => {
    let alive = true;
    if (!unit) return () => { alive = false; };
    loadCcItems(unit).then(r => { if (alive) setOther({ cc: unit, rows: r.rows, err: String(r.error || '') }); });
    return () => { alive = false; };
  }, [unit, p.tick]);
  return <Shop key={`${p.cc}|${p.reqId}`} {...p} cat={cat} view={view} setView={setView} unit={unit} other={other.cc === unit ? other : { rows: null, err: '' }}
    stF={stF} setStF={setStF} mode={mode} setMode={setMode} pg={pg} setPg={setPg} />;
}

function Shop({ lead, onRefresh, cc, units, onUnit, ccRows, dept, reqId, q, tick, can, block, homeSection, fullName, onMade, onSent, cat, view, setView, unit, other, stF, setStF, mode, setMode, pg, setPg }) {
  const isMobile = useIsMobile();
  const key0 = `su_cart:${cc}${reqId ? `:req:${reqId}` : ''}`;
  const narrow = useIsMobile(1199);                 // ไม่มีที่ให้ตะกร้าด้านขวา ⇒ แถบล่าง + ป๊อปอัป
  const [fitRef, fitH] = useFitHeight(0, 250);
  const cartRef = useRef(null);
  const [open, setOpen] = useState(false);           // ป๊อปอัปตะกร้า (จอแคบ)
  const [n, setN] = useState(0);
  const [look, setLook] = useState(null);            // ของที่เปิดดูว่าใครมีบ้าง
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
  /* ของที่โชว์ = ทะเบียนทั้งหมด (ของหน่วยงานฉันขึ้นก่อน) · หรือเฉพาะรายการของหน่วยงานที่เลือกดู */
  const list = useMemo(() => {
    if (view === 'mine' || view === cc) return rows.map(r => ({ ...r, my: r }));
    const as = (item_id, it, x) => { const my = byItem.get(item_id); return { id: item_id, item_id, it, my, st: x ? stockStatus({ onHand: x.on_hand, max: x.max_qty, min: x.min_qty }) : my?.st || null, wait: my?.wait || 0, at: x }; };
    const ls = unit ? (other.rows || []).filter(x => x.su_items?.is_active !== false).map(x => as(x.item_id, x.su_items || {}, x)) : (cat.rows || []).map(i => as(i.id, i));
    return ls.sort((a, b) => !!b.my - !!a.my || String(a.it.name || '').localeCompare(String(b.it.name || ''), 'th'));
  }, [view, unit, cc, rows, byItem, other.rows, cat.rows]);
  const nUnits = useMemo(() => new Map((cat.rows || []).map(i => [i.id, i.su_cc_items?.[0]?.count ?? null])), [cat.rows]);
  const shown = list.filter(r => (!stF || r.st === stF) && hit(q, r.it.mat_no, r.it.name));
  const mine = view === 'mine' || view === cc;
  const loading = (mine || (cc && !unit)) && !state.rows && !!cc ? true : unit ? !other.rows : !mine && !cat.rows;
  const viewErr = mine ? '' : unit ? other.err : cat.err;
  const pgKey = `${view}|${stF}|${q}|${cc}`;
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
      if (f.data.updated_at !== doc.d.updated_at) { toast.error(tr('มีคนแก้ใบนี้ระหว่างที่คุณเลือกของ — โหลดใบล่าสุดให้แล้ว ตรวจแล้วกดส่งอีกครั้ง')); setCart({}); setN(x => x + 1); return null; }   // ล้างตะกร้าให้เติมจากใบล่าสุด — ไม่งั้นกดส่งซ้ำ = ทับของที่คนอื่นแก้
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
      onMade();   // หน้าใบเบิกต้องเปิดที่หน่วยงานของใบนี้ — ไม่งั้นค้างที่หน่วยงานที่เปิดดูไว้ หาใบ/ใบร่างไม่เจอ แล้วส่งซ้ำ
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

  const toCart = () => { setLook(null); if (narrow) setOpen(true); else cartRef.current?.querySelector('select, input')?.focus(); };
  const unitsBtn = (r, short) => <button type="button" style={{ ...linkBtn, fontSize: 12, textDecoration: 'underline' }} onClick={() => setLook(r)}>{nUnits.get(r.item_id) != null ? `${tr('ดู')} ${nUnits.get(r.item_id)} ${short ? tr('หน่วยงาน') : tr('หน่วยงานที่มี')}` : tr('ดูหน่วยงานที่มี')}</button>;
  const bad = (r) => !!r.st && r.st !== 'normal' && <StockChip st={r.st} />;
  const pickBtn = (r) => (cart[r.item_id] !== undefined && r.my ? <Stepper value={cart[r.item_id]} onChange={v => setQty(r.item_id, v)} disabled={busy || locked} />
    : can && !cc ? <button type="button" className="pg-btn sm" style={{ justifyContent: 'center' }} onClick={toCart}>{tr('เลือกหน่วยงานก่อน')}</button>
    : cc && state.rows && !r.my ? <button type="button" className="pg-btn sm" style={{ justifyContent: 'center' }} disabled title={tr('ไม่อยู่ในรายการของหน่วยงานที่เบิกให้ — ดูได้ แต่เบิกไม่ได้')}>{tr('ไม่มีในหน่วยงานฉัน')}</button>
    : <button type="button" className={`pg-btn sm${canPick ? ' primary' : ''}`} style={{ justifyContent: 'center' }} disabled={!canPick || !r.my} title={can ? undefined : block} onClick={() => setQty(r.item_id, 1)}>{tr('หยิบใส่ตะกร้า')}</button>);
  const pic = (r, h, imgStyle) => (r.it.image_path ? <AttachImage url={suImageUrl(r.it.image_path)} title={r.it.name} alt={r.it.name} maxHeight={h} imgStyle={imgStyle} /> : <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ไม่มีรูป')}</span>);

  const editing = doc.d && `${tr('แก้ใบ')} ${doc.d.doc_no || tr('ร่าง')}`;
  const clearBtn = lines.length > 0 && <button type="button" className="pg-btn sm" disabled={locked} onClick={() => setCart({})}>{tr('ล้างตะกร้า')}</button>;
  const cartUnit = (
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 4 }}>
        <span style={muted}>{tr('เบิกให้หน่วยงาน')}</span>
        {reqId || units.length < 2 ? <b style={{ fontSize: 13 }}>{cc ? dept : tr('ยังไม่ได้ตั้งหน่วยงานของคุณ')}</b>
          : units.length <= 30 ? <select style={{ ...inp, width: '100%' }} value={cc} disabled={busy} onChange={e => onUnit(e.target.value)} aria-label={tr('เบิกให้หน่วยงาน')}>
            {!cc && <option value="">{tr('เลือกหน่วยงาน')}</option>}{units.map(u => <option key={u} value={u}>{ccLabel(ccRows, u)}</option>)}</select>
          : <CostCenterSelect value={cc} disabled={busy} onChange={({ code, opt }) => { if (opt && units.includes(code)) onUnit(code); }} placeholder={tr('เลือกหน่วยงาน')} />}
        {cc && state.rows && !rows.length && !state.err && <span style={{ fontSize: 12, color: toneVar('warn') }}>{tr('หน่วยงานนี้ยังไม่มีรายการ — เพิ่มที่ คลัง › MAX/MIN + งบ')}</span>}
      </div>
  );
  const cartLines = (
    <>
      {!lines.length ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีของในตะกร้า')}</div> : (
        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8, alignContent: 'start', ...(narrow ? null : fitH ? { flex: '1 1 0', minHeight: 80, overflowY: 'auto' } : { maxHeight: 380, overflowY: 'auto' }) }}>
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
              {r.it.store_qty != null && Number(qty) > Number(r.it.store_qty) && <span style={{ fontSize: 12, color: toneVar('warn') }}>{Number(r.it.store_qty) > 0 ? <>{tr('สโตร์มี')} {fmt(r.it.store_qty)} — {tr('จ่ายได้ไม่ครบในครั้งเดียว')}</> : tr('สโตร์หมด ส่งใบได้ แต่ต้องรอของเข้า')}</span>}
            </div>))}
        </div>)}
    </>
  );
  const cartFoot = (
    <>
      {gone > 0 && <span style={{ fontSize: 12, color: toneVar('warn') }}>{gone} {tr('รายการในตะกร้าไม่อยู่ในหน่วยงานนี้แล้ว (ไม่ส่ง)')}</span>}
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 14 }}><span>{picked.length} {tr('รายการ')}</span><b>{fmt(total)} {tr('บาท')}</b></div>
      {noPrice > 0 && <span style={{ fontSize: 12, color: toneVar('warn') }}>{noPrice} {tr('รายการยังไม่มีราคา (ไม่นับในยอด)')}</span>}
      <input style={{ ...inp, width: '100%' }} value={reason} onChange={e => setReason(e.target.value)} placeholder={tr('เหตุผลการเบิก (ต้องใส่)')} aria-label={tr('เหตุผลการเบิก (ต้องใส่)')} disabled={!canPick} />
      <BusyButton type="button" variant="primary" style={{ justifyContent: 'center' }} disabled={busy || !canPick || !picked.length || !reason.trim()} onClick={confirm}>{tr('ส่งใบเบิก')}</BusyButton>
      {!can && block && <span style={muted}>{block}</span>}
    </>
  );
  /* การ์ดเล็ก: รูปซ้าย · ชื่อ/MAT/ราคา/ยอด/ปุ่ม ขวา — ทุกบรรทัดบรรทัดเดียว ยาวเกินตัด "…" ชี้แล้วเห็นเต็ม */
  const shopCard = (r, h) => {
    const sq = r.it.store_qty, has = Number(sq) > 0;
    const parts = [
      r.at && { k: 'at', t: `${tr('หน่วยงานที่ดูมี')} ${fmt(r.at.on_hand)}`, c: 'var(--text)' },
      { k: 'store', t: sq == null ? tr('ไม่รู้ยอดสโตร์') : has ? `${tr('สโตร์มี')} ${fmt(sq)}` : tr('สโตร์หมด'), c: sq == null ? 'var(--muted)' : toneVar(has ? 'good' : 'bad') },
      cc && r.my && { k: 'my', t: `${tr('ฉันมี')} ${fmt(r.my.on_hand)}`, c: 'var(--text)' },
      r.wait > 0 && { k: 'wait', t: `${tr('รอรับ')} ${fmt(r.wait)}`, c: toneVar('info'), full: `${tr('ขอไว้ยังไม่ได้รับ')} ${fmt(r.wait)}` },
    ].filter(Boolean);
    return (
      <div key={r.id} data-shop-card="1" style={{ ...card, padding: 10, display: 'flex', gap: 10, minWidth: 0, overflow: 'hidden', boxSizing: 'border-box', borderColor: cart[r.item_id] !== undefined && r.my ? 'var(--accent)' : 'var(--border)' }}>
        <div style={{ width: 80, flexShrink: 0, padding: 4, boxSizing: 'border-box', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--bg2)', display: 'grid', placeItems: 'center', overflow: 'hidden' }}>{pic(r, h - 32, { border: 'none', borderRadius: 4 })}</div>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <div style={{ ...oneLine, fontSize: 13, fontWeight: 700, lineHeight: 1.3 }} title={r.it.name}>{r.it.name || '—'}</div>
          <div style={{ ...oneLine, ...mono, fontSize: 11, color: 'var(--muted)' }}>MAT {r.it.mat_no}</div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <span style={{ ...oneLine, minWidth: 0 }}><Price it={r.it} size={15} /></span>
            <span style={{ flexShrink: 0 }} title={r.at ? tr('สถานะของหน่วยงานที่ดู') : tr('สถานะของหน่วยงานฉัน')}>{bad(r)}</span>
          </div>
          <div style={{ ...oneLine, fontSize: 12 }} title={parts.map(p => p.full || p.t).join(' · ')}>{parts.map((p, i) => <span key={p.k} style={{ color: p.c }}>{i > 0 && <span style={{ color: 'var(--muted)' }}> · </span>}{p.t}</span>)}</div>
          <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6, whiteSpace: 'nowrap' }}>{unitsBtn(r, true)}{pickBtn(r)}</div>
        </div>
      </div>
    );
  };

  return (
    <Body>
      <SuBar className="one-row" lead={lead} onClear={stF || view !== 'all' ? () => { setStF(''); setView('all'); } : undefined}>
        <Fold><Segmented label={tr('ของที่ดู')} value={mine ? 'mine' : view} onChange={setView} options={[{ value: 'all', label: 'ของทั้งหมด' }, { value: 'mine', label: 'ของหน่วยงานฉัน', disabled: !cc }]} /></Fold>
        <div style={{ minWidth: 220 }}><CostCenterSelect topSearch value={unit} onChange={({ code, opt }) => { if (opt) setView(code); else if (!code && unit) setView('all'); }} placeholder={tr('ดูหน่วยงานอื่น')} /></div>
        <select value={stF} onChange={e => setStF(e.target.value)} aria-label={tr('สถานะสต็อก')}>
          <option value="">{tr('ทุกสถานะ')}</option>{Object.entries(STOCK_STATUS_META).map(([k, m]) => <option key={k} value={k}>{tr(m.label)}</option>)}
        </select>
        <Fold><Segmented label={tr('มุมมอง')} value={mode} onChange={setMode} options={[{ value: 'card', label: 'การ์ด' }, { value: 'table', label: 'ตาราง' }]} /></Fold>
        {onRefresh && <button type="button" className="pg-btn" style={{ width: 40, height: 40, padding: 0, justifyContent: 'center' }} onClick={onRefresh} title={tr('รีเฟรช')} aria-label={tr('รีเฟรช')}><Icon glyph="🔄" size={16} /></button>}
      </SuBar>
      {/* สูงเท่าที่ว่างของจอพอดี — หน้าไม่เลื่อน · จอเตี้ยเกิน (fitH = null) ถอยไปเลื่อนตามปกติ */}
      <div ref={fitRef} style={{ display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 320px', gridTemplateRows: fitH ? 'minmax(0, 1fr)' : undefined, gap: 12, alignItems: fitH ? 'stretch' : 'start', height: fitH || undefined }}>
        <div style={{ minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', gap: isMobile ? 8 : 10 }}>
          {state.err && <Notice tone="bad">{tr('โหลดรายการของหน่วยงานไม่สำเร็จ:')} {state.err}</Notice>}
          {viewErr && <Notice tone="bad">{tr('โหลดรายการสินค้าไม่สำเร็จ:')} {viewErr}</Notice>}
          {doc.err && <Notice tone="bad">{tr('อ่านใบเดิมไม่สำเร็จ — ยังไม่ให้ส่ง กันใบซ้ำ:')} {doc.err}</Notice>}
          {locked && <Notice tone="info">{tr('ใบเบิกนี้ส่งแล้ว แก้ไม่ได้')}</Notice>}
          {doc.d?.status === 'rejected' && <Notice tone="bad">{tr('ใบถูกตีกลับ:')} {doc.d.reject_reason || '—'} — {tr('แก้ในตะกร้าแล้วส่งใหม่')}</Notice>}
          {loading ? <Blank>{tr('กำลังโหลด…')}</Blank>
            : !shown.length ? !state.err && !viewErr && <Blank>{list.length ? tr('ไม่พบสินค้าตามที่กรอง/ค้นหา') : tr('หน่วยงานนี้ยังไม่มีรายการ — เพิ่มที่ คลัง › MAX/MIN + งบ')}</Blank>
          : mode === 'card' ? <FitCards items={shown} render={shopCard} at={pg.key === pgKey ? pg.at : 0} onAt={at => setPg({ key: pgKey, at })} rows={fitH ? 0 : 3} />
          : (
            /* ตารางเลื่อนในกรอบของตัวเอง หน้าไม่เลื่อน · มือถือกรอบเลื่อน = กล่องนี้ (<span> คั่นไว้ไม่ให้ MobileCardsHost ถอดการเลื่อนออก) */
            <div style={fitH ? { flex: '1 1 0', minHeight: 130, ...(isMobile ? { overflowY: 'auto' } : { display: 'grid', alignContent: 'start', gridTemplateRows: 'minmax(0, max-content)' }) } : undefined}>
              {isMobile && <span hidden />}
              <Table cols={['รูป', 'รายการ', 'มีอยู่', 'MIN', 'MAX', 'ขอไว้ยังไม่ได้รับ', 'ราคา', 'สโตร์', 'สต็อก', 'หน่วยงานที่มี', 'เบิก']} pageSize={25} pageKey={pgKey} maxHeight={fitH && !isMobile ? '100%' : undefined}>
                {shown.map(r => (
                  <tr key={r.id}>
                    <td style={{ ...td, textAlign: 'center' }}>{pic(r, 36)}</td><td style={td}><ItemLabel it={r.it} sub={r.it.uom} /></td>
                    <td style={{ ...num, fontWeight: 800 }}>{fmt((r.at || r.my)?.on_hand)}</td><td style={num}>{fmt((r.at || r.my)?.min_qty)}</td><td style={num}>{fmt((r.at || r.my)?.max_qty)}</td>
                    <td style={num}>{r.wait > 0 ? fmt(r.wait) : '—'}</td><td style={num}>{fmt(r.it.unit_price)}</td><td style={num}>{fmt(r.it.store_qty)}</td><td style={td}>{r.st ? <StockChip st={r.st} /> : <Chip>—</Chip>}</td>
                    <td style={{ ...td, textAlign: 'center' }}>{unitsBtn(r)}</td><td style={{ ...td, textAlign: 'center' }}>{pickBtn(r)}</td>
                  </tr>))}
              </Table>
            </div>)}
          {narrow && (
            <div data-cart-bar="1" style={{ marginTop: 'auto', flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: isMobile ? '4px 10px' : '7px 12px', background: 'var(--card)', border: '1px solid var(--accent)', borderRadius: 'var(--r-lg)' }}>
              <span style={{ ...oneLine, flex: 1, minWidth: 0, fontSize: 14 }}><Icon glyph="🛒" size="1em" /> {editing || tr('ตะกร้า')} <b>{picked.length}</b> {tr('รายการ')} · <b>{fmt(total)}</b> {tr('บาท')}</span>
              <button type="button" className="pg-btn primary" onClick={toCart}>{tr('ดูตะกร้า')}</button>
            </div>)}
        </div>
        {!narrow && (
          <div ref={cartRef} style={{ ...card, minHeight: 0, display: 'flex', flexDirection: 'column', gap: 10, boxSizing: 'border-box', ...(fitH ? { overflowY: 'auto' } : { position: 'sticky', top: 12 }) }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <b style={{ fontSize: 15 }}><Icon glyph="🛒" size="1em" /> {tr('ตะกร้า')}</b>{editing && <span style={muted}>{editing}</span>}<span style={{ flex: 1 }} />{clearBtn}
            </div>
            {cartUnit}{cartLines}{fitH && !lines.length && <span style={{ flex: 1 }} />}{cartFoot}
          </div>)}
      </div>
      {narrow && open && (
        <Modal title={tr('ตะกร้า')} sub={editing || undefined} closeOnBackdrop busy={busy} onClose={() => setOpen(false)}
          footer={<div style={{ flex: '1 1 100%', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 }}>{cartFoot}</div>}>
          <Body>{cartUnit}{cartLines}{clearBtn && <div>{clearBtn}</div>}</Body>
        </Modal>)}
      {look && <UnitsPopup r={list.find(x => x.item_id === look.item_id) || look} cc={cc} ccRows={ccRows} onClose={() => setLook(null)} pick={pickBtn(list.find(x => x.item_id === look.item_id) || look)} />}
    </Body>
  );
}
