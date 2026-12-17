/* ══ 🛒 Store Usage › Edit Data › เบิกสินค้า (07/12 · คำสั่ง user · loop smf01) ══
   user: "ควรเป็นตาราง ตามลิงค์ (ชีต ms_usage) เพราะหน่วยงาน/Costcenter เขาจะมาเบิกสินค้า … มีลิสสินค้า และหยิบใส่ตะกร้า
          และกดยืนยัน ต้องออกแบบหน้าคล้ายเดินช้อปปิ้งและซื้อของ" · "กรอบแดง (การ์ดตัวเลข) ไม่ควรมี เพราะอยู่ในหน้าเบิกจ่าย ไม่ใช่ Dashboard"
   · ตาราง = รายการของ CC (`su_cc_items` · คอลัมน์แบบชีต: รูป · Material · รายละเอียด · BUN · ราคา · MIN · คงเหลือ · MAX · สถานะ)
   · หยิบใส่ตะกร้า → ยืนยัน = **ใบขอเบิกเดิม** (`su_requests` + `su_request_lines` → RPC `su_submit_request` → หัวหน้าอนุมัติ → สโตร์จ่าย)
     ไม่มีตาราง/สูตรใหม่ · ด่านจริง = RLS + RPC ฝั่ง DB (จอแค่ซ่อนปุ่ม + บอกเหตุผล)
   · ตะกร้าจำไว้ต่อ CC ใน sessionStorage (เปลี่ยนแท็บ/รีเฟรชไม่หาย · ปิดเบราว์เซอร์ = ล้าง)
   · กดชื่อรายการ = แผงรายละเอียด (รูปใหญ่ · บันทึกใช้ · ตั้งยอดนับจริง — ของเดิมจากแท็บสต็อกแผนก) */
/* 🛍️ 09/12 (user: "Issuing คือ อยากได้ คอนเวปเหมือนซื้อของออนไลน์ใน ซ้อปปี้ หยิบเลือกใส่ตะกร้าแล้วค่อย ยืนยัน เลือก Costcenter ก่อน"):
   ① ยังไม่เลือก CC = หน้าเลือก CC (`ShopCcPicker` — การ์ด CC ที่ฉันเป็นสมาชิก/ดูแล + ช่องค้น CC อื่น · การ์ดบอกของค้างตะกร้า)
   ② เลือกแล้ว = ร้าน: แถบ "เบิกให้ CC …  เปลี่ยน CC" · ชิปกรองสถานะ · การ์ดสินค้า (รูป · ชื่อ · คงเหลือ/MAX · ราคา · หยิบ)
      สลับเป็นตาราง (แบบชีต ms_usage เดิม · user 07/12) ได้ที่ปุ่ม การ์ด/ตาราง (`?view=table`)
   · ตะกร้า/การยืนยัน/ใบขอเบิก = ของเดิมทั้งหมด (ไม่มีตาราง/RPC ใหม่) · มือถือ = แถบตะกร้าติดล่าง (sticky) กดแล้วเลื่อนไปที่ตะกร้า */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import NoticeBar from '../../components/NoticeBar';
import { AttachImage } from '../../components/ImageLightbox';
import { checkWrite } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fetchAllPages } from '../../utils/fetchByIds';
import { lineValue, stockStatus, STOCK_STATUS_META, isSuCcAdmin } from '../../utils/storeUsage';
import CostCenterSelect from '../../components/CostCenterSelect';
import { useCostCentersState } from '../../utils/useCostCenters';
import { toneVar } from '../../utils/statusTone';
import useIsMobile from '../../utils/useIsMobile';
import { tr } from '../../utils/i18n';
import { suImageUrl } from './setting';
import { card, inp, th as suTh, td, num, fmt, mono, muted, linkBtn, linkStyle, Chip, StockChip } from './suUi';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

const COLS = 'id, cost_center, item_id, max_qty, min_qty, on_hand, dept_label, su_items(mat_no, name, uom, unit_price, order_rule, image_path)';
/* ป้ายสถานะ/สไตล์/ตัวจัดรูป = ./suUi.jsx (08/12 · ห้ามประกาศซ้ำ) · หัวตารางสินค้าทึบ (เลื่อนแล้วไม่โปร่ง) */
const th = { ...suTh, background: 'var(--bg2)' };
const thumb = { width: 40, height: 40, borderRadius: 'var(--r-md)', objectFit: 'cover', border: '1px solid var(--border)', display: 'block' };
const cartKey = (cc) => `su_cart:${cc}`;
const readCart = (cc) => { try { const v = JSON.parse(sessionStorage.getItem(cartKey(cc)) || '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };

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
 * @param {{ cc:string, q:string, canReq:boolean, reqBlock:string, canMove:boolean, moveBlock:string,
 *   homeSection:string, fullName:string, onNotify:(d:object)=>void, onSent:()=>void, onChangeCc?:()=>void }} p
 */
export default function ShopTab({ cc, q, canReq, reqBlock, canMove, moveBlock, homeSection, fullName, onNotify, onSent, onChangeCc }) {
  const isMobile = useIsMobile();
  const [sp, setSp] = useSearchParams();
  const view = sp.get('view') === 'table' ? 'table' : 'card';
  const setView = (v) => { const n = new URLSearchParams(sp); if (v === 'table') n.set('view', 'table'); else n.delete('view'); setSp(n, { replace: true }); };
  const [stF, setStF] = useState('');
  const cartRef = useRef(null);
  const { rows: ccRows } = useCostCentersState();
  const ccName = useMemo(() => (ccRows || []).find(r => String(r.code).trim() === cc)?.name || '', [ccRows, cc]);
  const [tick, setTick] = useState(0);
  const [state, setState] = useState({ key: '', rows: [], err: '' });
  const [cart, setCart] = useState(() => readCart(cc));
  const [reason, setReason] = useState('');
  const [sel, setSel] = useState(null);
  const [mvQty, setMvQty] = useState('');
  const [busy, setBusy] = useState(false);

  // เปลี่ยน CC = หน้าแม่ remount ด้วย key={cc} (ตะกร้าของ CC เก่าไม่ทับ CC ใหม่)
  useEffect(() => { try { sessionStorage.setItem(cartKey(cc), JSON.stringify(cart)); } catch { /* โหมดส่วนตัว = ตะกร้าไม่จำ */ } }, [cc, cart]);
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
  const stCount = useMemo(() => rows.reduce((m, r) => { if (r.st) m[r.st] = (m[r.st] || 0) + 1; return m; }, {}), [rows]);
  const lines = useMemo(() => Object.entries(cart).map(([id, qty]) => ({ r: byItem.get(id), id, qty })).filter(x => x.r), [cart, byItem]);
  const gone = Object.keys(cart).filter(id => !byItem.has(id)).length;   // รายการที่ไม่อยู่ใน CC แล้ว (ทะเบียนเปลี่ยน)
  const picked = lines.filter(l => Number(l.qty) > 0);
  const total = picked.reduce((s, l) => s + (lineValue(Number(l.qty), l.r.it.unit_price) || 0), 0);
  const noPrice = picked.filter(l => l.r.it.unit_price == null).length;
  const setQty = (id, v) => setCart(c => ({ ...c, [id]: v }));
  const drop = (id) => setCart(c => { const x = { ...c }; delete x[id]; return x; });

  const confirm = async () => {
    if (!picked.length) { toast.error(tr('ตะกร้ายังว่าง — หยิบรายการก่อน')); return; }
    if (!reason.trim()) { toast.error(tr('ใส่เหตุผลการเบิกก่อน')); return; }
    if (!await askConfirm({ title: `${tr('ยืนยันเบิกสินค้า')} · CC ${cc}`,
      message: `${picked.length} ${tr('รายการ')} · ${tr('มูลค่า')} ${fmt(total)} ${tr('บาท')} · ${tr('ในนามผู้เบิก: คุณ')} · ${tr('ส่งให้หัวหน้าอนุมัติ แล้วสโตร์จ่ายของ')}`, okLabel: tr('ยืนยันเบิก') })) return;
    setBusy(true);
    const { data: u } = await supabase.auth.getUser();
    const h = await supabase.from('su_requests').insert({ cost_center: cc, reason: reason.trim(), section: homeSection || null, created_by: u?.user?.id, created_by_name: fullName || null }).select('id').single();
    if (!checkWrite(h, tr('สร้างใบขอเบิก'))) { setBusy(false); return; }
    const l = await supabase.from('su_request_lines').insert(picked.map(x => ({ request_id: h.data.id, item_id: x.id, qty: Number(x.qty) })));
    if (!checkWrite(l, tr('เพิ่มรายการขอเบิก'))) { setBusy(false); return; }
    const res = await supabase.rpc('su_submit_request', { p_id: h.data.id, p_expected_updated: null });
    setBusy(false);
    if (!checkWrite(res, tr('ส่งใบขอเบิก'))) return;
    onNotify?.(res.data);
    toast.success(`${tr('ส่งเบิกแล้ว —')} ${res.data?.doc_no || ''} · ${tr('ดูสถานะที่ ใบขอเบิก')}`);
    setCart({}); setReason(''); onSent?.();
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
        <b style={{ fontSize: 15 }}><Icon glyph="🛒" size="1em" /> {tr('ตะกร้าเบิก')}</b>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>CC {cc}</span>
        <span style={{ flex: 1 }} />
        {lines.length > 0 && <button type="button" className="pg-btn sm" onClick={() => setCart({})}>{tr('ล้าง')}</button>}
      </div>
      {!lines.length ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีของในตะกร้า — กด "หยิบใส่ตะกร้า" ที่สินค้า')}</div> : (
        <div style={{ display: 'grid', gap: 8, maxHeight: isMobile ? 'none' : 360, overflowY: 'auto' }}>
          {lines.map(({ r, id, qty }) => {
            const after = r.on_hand != null && qty !== '' ? Number(r.on_hand) + Number(qty) : null;
            const overMax = r.max_qty != null && after != null && after > Number(r.max_qty);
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
                  <Stepper value={qty} onChange={v => setQty(id, v)} disabled={busy} />
                  <span style={{ fontSize: 12, color: 'var(--text2)' }}>{r.it.uom}</span>
                  <span style={{ flex: 1 }} />
                  <b style={{ fontSize: 13 }}>{r.it.unit_price == null ? tr('ยังไม่มีราคา') : `${fmt(lineValue(Number(qty) || 0, r.it.unit_price))} ฿`}</b>
                </div>
                {overMax && <span style={{ fontSize: 11, color: toneVar('warn') }}>{tr('รับแล้วจะเกิน MAX')} ({fmt(after)} / {fmt(r.max_qty)})</span>}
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
      <input style={{ ...inp, width: '100%' }} value={reason} onChange={e => setReason(e.target.value)} placeholder={tr('เหตุผลการเบิก เช่น ของหมด / งานด่วน (บังคับ)')} disabled={!canReq} />
      <BusyButton type="button" variant="primary" disabled={busy || !canReq || !picked.length} onClick={confirm}>{tr('ยืนยันเบิก')}</BusyButton>
      {!canReq && reqBlock && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{reqBlock}</span>}
      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ยืนยันแล้ว = ใบขอเบิก → หัวหน้าอนุมัติ → สโตร์จ่าย')} · <Link to="?tab=edit&sec=request" style={linkStyle}>{tr('ดูใบขอเบิก')}</Link></span>
    </div>
  );

  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 320px', gap: 12, alignItems: 'start' }}>
      {/* แถบตะกร้ามือถือต้องอยู่ในกล่อง block (ไม่ใช่ลูกตรงของ grid) — sticky ในช่อง grid ขยับไม่ได้เพราะกรอบ = ช่องของตัวเอง */}
      <div style={{ minWidth: 0 }}>
      <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
        <div style={{ ...card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px' }}>
          <span style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('เบิกให้')}</span>
          <b style={{ fontSize: 16 }}>CC {cc}</b>
          {ccName && <span style={{ fontSize: 13, color: 'var(--text2)' }}>{ccName}</span>}
          {onChangeCc && <button type="button" className="pg-btn sm" onClick={onChangeCc}>{tr('เปลี่ยน CC')}</button>}
          <span style={{ flex: 1 }} />
          <span role="group" aria-label={tr('มุมมอง')} style={{ display: 'inline-flex', gap: 4 }}>
            {[['card', 'การ์ด'], ['table', 'ตาราง']].map(([k, l]) => (
              <button key={k} type="button" className={`pg-btn sm${view === k ? ' primary' : ''}`} aria-pressed={view === k} onClick={() => setView(k)}>{tr(l)}</button>))}
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }} role="group" aria-label={tr('กรองสถานะ')}>
          {[['', tr('ทั้งหมด'), rows.length], ...Object.keys(STOCK_STATUS_META).filter(k => stCount[k]).map(k => [k, tr(STOCK_STATUS_META[k].label), stCount[k]])].map(([k, l, n]) => (
            <button key={k || 'all'} type="button" className={`pg-btn sm${stF === k ? ' primary' : ''}`} aria-pressed={stF === k} onClick={() => setStF(k)}>{l} <span style={{ opacity: 0.75 }}>{n}</span></button>))}
        </div>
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
                    <div style={muted}>{tr('คงเหลือ')} <b style={{ color: 'var(--text)' }}>{fmt(r.on_hand)}</b>{r.max_qty != null ? ` / MAX ${fmt(r.max_qty)}` : ''}</div>
                  </div>
                  <div style={{ padding: '0 10px 10px' }}>
                    {inCart ? <div style={{ display: 'flex', justifyContent: 'center' }}><Stepper value={cart[r.item_id]} onChange={v => setQty(r.item_id, v)} disabled={busy} /></div>
                      : <button type="button" className="pg-btn primary" style={{ width: '100%' }} disabled={!canReq} title={canReq ? '' : reqBlock}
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
                        {inCart ? <Stepper value={cart[r.item_id]} onChange={v => setQty(r.item_id, v)} disabled={busy} />
                          : <button type="button" className="pg-btn sm" disabled={!canReq} title={canReq ? '' : reqBlock}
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
    return [...m.values()].map(x => ({ ...x, name: nameOf(x.cc), cart: Object.values(readCart(x.cc)).filter(v => Number(v) > 0).length }))
      .sort((a, b) => (b.cart - a.cart) || a.cc.localeCompare(b.cc, 'en', { numeric: true }));
  }, [mine.rows, respCostCenters, ccRows]);
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      <div style={{ fontSize: 16, fontWeight: 800 }}>{tr('เลือก Cost Center ที่จะเบิก')}</div>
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
