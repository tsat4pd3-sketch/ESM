/* ══ 🛒 Store Usage › Edit Data › เบิกสินค้า (07/12 · คำสั่ง user · loop smf01) ══
   user: "ควรเป็นตาราง ตามลิงค์ (ชีต ms_usage) เพราะหน่วยงาน/Costcenter เขาจะมาเบิกสินค้า … มีลิสสินค้า และหยิบใส่ตะกร้า
          และกดยืนยัน ต้องออกแบบหน้าคล้ายเดินช้อปปิ้งและซื้อของ" · "กรอบแดง (การ์ดตัวเลข) ไม่ควรมี เพราะอยู่ในหน้าเบิกจ่าย ไม่ใช่ Dashboard"
   · ตาราง = รายการของ CC (`su_cc_items` · คอลัมน์แบบชีต: รูป · Material · รายละเอียด · BUN · ราคา · MIN · คงเหลือ · MAX · สถานะ)
   · หยิบใส่ตะกร้า → ยืนยัน = **ใบขอเบิกเดิม** (`su_requests` + `su_request_lines` → RPC `su_submit_request` → หัวหน้าอนุมัติ → สโตร์จ่าย)
     ไม่มีตาราง/สูตรใหม่ · ด่านจริง = RLS + RPC ฝั่ง DB (จอแค่ซ่อนปุ่ม + บอกเหตุผล)
   · ตะกร้าจำไว้ต่อ CC ใน sessionStorage (เปลี่ยนแท็บ/รีเฟรชไม่หาย · ปิดเบราว์เซอร์ = ล้าง)
   · กดชื่อรายการ = แผงรายละเอียด (รูปใหญ่ · บันทึกใช้ · ตั้งยอดนับจริง — ของเดิมจากแท็บสต็อกแผนก) */
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import NoticeBar from '../../components/NoticeBar';
import { AttachImage } from '../../components/ImageLightbox';
import { checkWrite } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fetchAllPages } from '../../utils/fetchByIds';
import { lineValue, stockStatus } from '../../utils/storeUsage';
import { toneDim, toneVar } from '../../utils/statusTone';
import useIsMobile from '../../utils/useIsMobile';
import { tr } from '../../utils/i18n';
import { suImageUrl } from './setting';

const COLS = 'id, cost_center, item_id, max_qty, min_qty, on_hand, dept_label, su_items(mat_no, name, uom, unit_price, order_rule, image_path)';
const ST = {
  over: { label: 'เกิน MAX', tone: 'warn' }, short: { label: 'หมด', tone: 'bad' }, risk: { label: 'ต่ำกว่า MIN', tone: 'bad' },
  wait_pr: { label: 'ถึง MIN รอ PR', tone: 'warn' }, normal: { label: 'ปกติ', tone: 'good' },
};
const inp = { padding: '6px 9px', borderRadius: 8, border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 13 };
const card = { border: '1px solid var(--border)', borderRadius: 12, background: 'var(--card)', padding: 14 };
const th = { textAlign: 'left', padding: '7px 8px', fontSize: 12, color: 'var(--muted)', fontWeight: 800, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap', background: 'var(--bg2)' };
const td = { padding: '6px 8px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const fmt = (n, d = 2) => (n == null || n === '' || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
const thumb = { width: 40, height: 40, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border)', display: 'block' };
const Chip = ({ st }) => (st ? <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)', background: toneDim(ST[st].tone), color: toneVar(ST[st].tone), whiteSpace: 'nowrap' }}>{tr(ST[st].label)}</span> : <span style={{ color: 'var(--muted)' }}>—</span>);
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
 * @param {{ cc:string, q:string, stF:string, canReq:boolean, reqBlock:string, canMove:boolean, moveBlock:string,
 *   homeSection:string, fullName:string, onNotify:(d:object)=>void, onSent:()=>void }} p
 */
export default function ShopTab({ cc, q, stF, canReq, reqBlock, canMove, moveBlock, homeSection, fullName, onNotify, onSent }) {
  const isMobile = useIsMobile();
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
    <div style={{ ...card, display: 'grid', gap: 10, alignContent: 'start', ...(isMobile ? null : { position: 'sticky', top: 12 }) }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <b style={{ fontSize: 15 }}>🛒 {tr('ตะกร้าเบิก')}</b>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>CC {cc}</span>
        <span style={{ flex: 1 }} />
        {lines.length > 0 && <button type="button" className="pg-btn" style={{ height: 26, fontSize: 12 }} onClick={() => setCart({})}>{tr('ล้าง')}</button>}
      </div>
      {!lines.length ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีของในตะกร้า — กด "หยิบ" ที่รายการในตาราง')}</div> : (
        <div style={{ display: 'grid', gap: 8, maxHeight: isMobile ? 'none' : 360, overflowY: 'auto' }}>
          {lines.map(({ r, id, qty }) => {
            const after = r.on_hand != null && qty !== '' ? Number(r.on_hand) + Number(qty) : null;
            const overMax = r.max_qty != null && after != null && after > Number(r.max_qty);
            return (
              <div key={id} style={{ display: 'grid', gap: 4, paddingBottom: 8, borderBottom: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{r.it.name}</div>
                    <div style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'var(--font-mono, monospace)' }}>MAT {r.it.mat_no}</div>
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
      <button type="button" className="pg-btn primary" style={{ height: 38, fontSize: 14 }} disabled={busy || !canReq || !picked.length} onClick={confirm}>{tr('ยืนยันเบิก')}</button>
      {!canReq && reqBlock && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{reqBlock}</span>}
      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ยืนยันแล้ว = ใบขอเบิก → หัวหน้าอนุมัติ → สโตร์จ่าย')} · <Link to="?tab=edit&sec=request">{tr('ดูใบขอเบิก')}</Link></span>
    </div>
  );

  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(0, 1fr) 320px', gap: 12, alignItems: 'start' }}>
      {isMobile && cartBox}
      <div style={{ display: 'grid', gap: 10, minWidth: 0 }}>
        {state.err && <NoticeBar tone="bad" style={{ marginBottom: 0 }}>{tr('โหลดรายการของ CC ไม่สำเร็จ:')} {state.err}</NoticeBar>}
        {sel && (
          <div style={{ ...card, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
            {sel.it.image_path ? <AttachImage url={suImageUrl(sel.it.image_path)} title={sel.it.name} alt={sel.it.name} maxHeight={120} lazy={false} /> : null}
            <div style={{ display: 'grid', gap: 6, flex: 1, minWidth: 220 }}>
              <div style={{ fontWeight: 800 }}>{sel.it.name} · <span style={{ fontFamily: 'var(--font-mono, monospace)', fontWeight: 600 }}>MAT {sel.it.mat_no}</span>
                <span style={{ color: 'var(--muted)', fontWeight: 600 }}> ({tr('คงเหลือ')} {fmt(sel.on_hand)} {sel.it.uom})</span></div>
              {canMove ? (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                  <input style={{ ...inp, width: 100 }} type="number" min="0" value={mvQty} onChange={e => setMvQty(e.target.value)} placeholder={tr('จำนวน')} />
                  <button className="pg-btn" disabled={busy} onClick={() => move('use')}>{tr('บันทึกใช้')}</button>
                  <button className="pg-btn" disabled={busy} onClick={() => move('count_cc')}>{tr('ตั้งยอดนับจริง')}</button>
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
                      <td style={{ ...td, fontFamily: 'var(--font-mono, monospace)', whiteSpace: 'nowrap' }}>{r.it.mat_no}</td>
                      <td style={td}>
                        <button type="button" onClick={() => { setSel(r); setMvQty(''); }} style={{ all: 'unset', cursor: 'pointer', fontWeight: 600 }}>{r.it.name || '—'}</button>
                        {r.it.order_rule && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.it.order_rule}</div>}
                      </td>
                      <td style={td}>{r.it.uom}</td>
                      <td style={num}>{r.it.unit_price == null ? '—' : fmt(r.it.unit_price)}</td>
                      <td style={num}>{fmt(r.min_qty)}</td>
                      <td style={{ ...num, fontWeight: 800 }}>{fmt(r.on_hand)}</td>
                      <td style={num}>{fmt(r.max_qty)}</td>
                      <td style={td}><Chip st={r.st} /></td>
                      <td style={{ ...td, textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {inCart ? <Stepper value={cart[r.item_id]} onChange={v => setQty(r.item_id, v)} disabled={busy} />
                          : <button type="button" className="pg-btn primary" style={{ height: 28 }} disabled={!canReq} title={canReq ? '' : reqBlock}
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
      {!isMobile && cartBox}
    </div>
  );
}
