/* ══ 📥 Store Usage › รับเข้า (25/12 · คำสั่ง user) ══
   ใบสั่งซื้อที่เปิดจาก "รวมยอดจอง" → รับของเข้าสโตร์ (บางส่วนได้) · ปิดใบที่ของไม่ครบต้องมีเหตุผล (ยอดค้างกลับไปนับเป็น "ต้องสั่งซื้อ")
   · เลือกแถว → เพิ่ม = รับเข้า · ลบ = ปิดใบที่ของไม่ครบ
   🔒 ด่านจริง = RPC `su_receive_order` (รับเกินค้างไม่ได้ · ลง ledger ทุกครั้ง) · `su_close_order` */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { usePageTools } from '../../components/Page';
import useRowPick from '../../components/RowPick';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import { toast } from '../../components/Toast';
import { checkWrite } from '../../utils/dbWrite';
import { fetchByIds } from '../../utils/fetchByIds';
import { tr } from '../../utils/i18n';
import { card, inp, th, td, num, fmt, fmtTs, Chip, Notice, ItemLabel } from './suUi';
import { ITEM_EMBED, hit } from './suData';

const ST = { open: { label: 'รอของเข้า', tone: 'warn' }, received: { label: 'รับครบแล้ว', tone: 'good' }, closed: { label: 'ปิดทั้งที่ไม่ครบ', tone: 'none' } };
const HIST = 100;

export default function ReceiveTab({ q, tick, keeper }) {
  const [n, setN] = useState(0);
  const [state, setState] = useState({ rows: null, err: '' });
  const [rcv, setRcv] = useState(null);     // { o, qty:{ lineId }, dn }
  const [close, setClose] = useState(null); // { o, why }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const cols = 'id, order_no, month, status, close_reason, created_by_name, created_at';
      const [op, hi] = await Promise.all([
        supabase.from('su_orders').select(cols).eq('status', 'open').order('created_at', { ascending: false }).limit(1000),
        supabase.from('su_orders').select(cols).neq('status', 'open').order('created_at', { ascending: false }).limit(HIST),
      ]);
      const os = [...new Map([...(op.data || []), ...(hi.data || [])].map(o => [o.id, o])).values()];
      const ln = os.length ? await fetchByIds(os.map(o => o.id), c => supabase.from('su_order_lines').select(`id, order_id, item_id, need_qty, qty, received_qty, ${ITEM_EMBED}`).in('order_id', c)) : { rows: [], error: null };
      if (!alive) return;
      const by = {};
      for (const l of ln.rows) (by[l.order_id] ||= []).push(l);
      setState({ rows: os.map(o => ({ ...o, lines: (by[o.id] || []).sort((a, b) => String(a.su_items?.name).localeCompare(String(b.su_items?.name), 'th')) })), err: String(op.error?.message || hi.error?.message || ln.error || '') });
    })();
    return () => { alive = false; };
  }, [tick, n]);

  const rows = useMemo(() => (state.rows || []).filter(o => hit(q, o.order_no, o.month, ...o.lines.map(l => `${l.su_items?.name} ${l.su_items?.mat_no}`))), [state.rows, q]);
  const left = (l) => Math.max(0, Number(l.qty) - Number(l.received_qty));
  const openRcv = (o) => setRcv({ o, dn: '', qty: Object.fromEntries(o.lines.map(l => [l.id, String(left(l))])) });
  const pick = useRowPick(rows, o => o.id);
  const [tapped, setTapped] = useState(null);
  const cur = pick.on ? pick.picked : rows.find(o => o.id === tapped) || null;
  const off = !keeper || busy || !!state.err || (!!cur && cur.status !== 'open');
  const why = !keeper ? 'เฉพาะผู้ดูแล Store Usage (ตั้งรายชื่อที่ ตั้งค่า › ผู้ดูแล)' : 'ใบนี้รับครบหรือปิดไปแล้ว';
  usePageTools([pick.tool('add', openRcv, { label: 'รับของเข้าตามใบสั่ง', disabled: off, why }), pick.tool('delete', o => setClose({ o, why: '' }), { label: 'ปิดใบที่ของไม่ครบ', disabled: off, why })].filter(Boolean));

  const bad = rcv ? rcv.o.lines.some(l => { const v = Number(rcv.qty[l.id] || 0); return !Number.isFinite(v) || v < 0 || v > left(l); }) : false;
  const none = rcv ? !rcv.o.lines.some(l => Number(rcv.qty[l.id]) > 0) : true;
  const save = async () => {
    setBusy(true);
    const res = await supabase.rpc('su_receive_order', { p_id: rcv.o.id, p_note: rcv.dn.trim() ? `${tr('ใบส่งของ')} ${rcv.dn.trim()}` : null,
      p_lines: rcv.o.lines.filter(l => Number(rcv.qty[l.id]) > 0).map(l => ({ id: l.id, qty: Number(rcv.qty[l.id]) })) });
    setBusy(false);
    if (!checkWrite(res, tr('รับเข้าสโตร์'))) return;
    toast.success(`${tr('รับเข้าแล้ว')} ${res.data?.lines} ${tr('รายการ')}${res.data?.left ? ` · ${tr('ยังค้างรับ')} ${res.data.left} ${tr('รายการ')}` : ` · ${tr('ครบทั้งใบ')}`}`);
    setRcv(null); setN(x => x + 1);
  };
  const doClose = async () => {
    setBusy(true);
    const res = await supabase.rpc('su_close_order', { p_id: close.o.id, p_reason: close.why.trim() });
    setBusy(false);
    if (!checkWrite(res, tr('ปิดใบสั่งซื้อ'))) return;
    toast.success(tr('ปิดใบสั่งซื้อแล้ว')); setClose(null); setN(x => x + 1);
  };

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start' }}>
      {state.err && <Notice tone="bad">{tr('โหลดใบสั่งซื้อไม่สำเร็จ:')} {state.err}</Notice>}
      {!keeper && <Notice tone="none">{tr(why)}</Notice>}
      {state.rows === null ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
        : !rows.length ? !state.err && <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{q ? tr('ไม่พบใบที่ค้นหา') : tr('ยังไม่มีใบสั่งซื้อ — เปิดจากแท็บ รวมยอดจอง')}</div>
        : (
          <div className="card" style={{ ...card, padding: 0, overflowX: 'auto' }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['เลขที่สั่งซื้อ', 'รอบ', 'ผู้เปิด', 'วันที่เปิด', 'รายการ', 'ค้างรับ', 'สถานะ'].map(h => <th key={h} style={th}>{tr(h)}</th>)}{!pick.on && <th style={th} />}</tr></thead>
              <tbody>{rows.map(o => (
                <tr key={o.id} {...(pick.on ? pick.row(o, x => keeper && x.status === 'open' && openRcv(x)) : { onClick: () => setTapped(t => (t === o.id ? null : o.id)) })}>
                  <td style={{ ...td, fontWeight: 700 }}>{o.order_no}</td><td style={td}>{o.month}</td><td style={td}>{o.created_by_name || '—'}</td><td style={td}>{fmtTs(o.created_at)}</td>
                  <td style={num}>{o.lines.length}</td><td style={num}>{o.lines.filter(l => left(l) > 0).length} {tr('รายการ')}</td>
                  <td style={td} title={o.close_reason || ''}><Chip tone={ST[o.status]?.tone}>{tr(ST[o.status]?.label || 'สถานะไม่รู้จัก')}</Chip></td>
                  {!pick.on && <td style={td}>{keeper && o.status === 'open' && <button type="button" className="pg-btn sm" onClick={() => openRcv(o)}>{tr('รับเข้า')}</button>}</td>}
                </tr>))}</tbody>
            </table>
          </div>)}
      {cur && (
        <div style={{ ...card, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
          <b>{cur.order_no}{cur.close_reason ? ` · ${tr('ปิดเพราะ')} ${cur.close_reason}` : ''}</b>
          <div style={{ overflowX: 'auto' }}>
            <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['รายการ', 'สั่ง', 'รับแล้ว', 'ค้างรับ', 'สโตร์มีตอนนี้'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
              <tbody>{cur.lines.map(l => <tr key={l.id}><td style={td}><ItemLabel it={l.su_items} /></td><td style={num}>{fmt(l.qty)} {l.su_items?.uom}</td><td style={num}>{fmt(l.received_qty)}</td><td style={{ ...num, fontWeight: 700 }}>{fmt(left(l))}</td><td style={num}>{fmt(l.su_items?.store_qty)}</td></tr>)}</tbody>
            </table>
          </div>
        </div>)}

      {rcv && (
        <Modal title={tr('รับเข้าสโตร์')} sub={rcv.o.order_no} busy={busy} onClose={() => setRcv(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setRcv(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" disabled={busy || bad || none} onClick={save}>{tr('บันทึกรับเข้า')}</BusyButton></>}>
          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12 }}>
            <label style={{ display: 'grid', gap: 4, fontSize: 13 }}>{tr('เลขที่ใบส่งของ')}<input style={inp} value={rcv.dn} onChange={e => setRcv(x => ({ ...x, dn: e.target.value }))} /></label>
            <div style={{ overflowX: 'auto' }}>
              <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse' }}>
                <thead><tr>{['รายการ', 'สั่ง', 'รับแล้ว', 'รับครั้งนี้', 'ค้างรับ'].map(h => <th key={h} style={th}>{tr(h)}</th>)}</tr></thead>
                <tbody>{rcv.o.lines.map(l => { const v = Number(rcv.qty[l.id] || 0), over = v > left(l); return (
                  <tr key={l.id}><td style={td}><ItemLabel it={l.su_items} /></td><td style={num}>{fmt(l.qty)}</td><td style={num}>{fmt(l.received_qty)}</td>
                    <td style={num}><input type="number" min="0" max={left(l)} disabled={left(l) === 0} style={{ ...inp, width: 84, textAlign: 'right', ...(over ? { borderColor: 'var(--red)' } : null) }} aria-label={`${tr('รับครั้งนี้')} ${l.su_items?.name}`} value={rcv.qty[l.id]} onChange={e => setRcv(x => ({ ...x, qty: { ...x.qty, [l.id]: e.target.value } }))} /></td>
                    <td style={num}>{over ? <span style={{ color: 'var(--red)' }}>{tr('เกินที่สั่ง')}</span> : fmt(left(l) - v)}</td></tr>); })}</tbody>
              </table>
            </div>
          </div>
        </Modal>)}
      {close && (
        <Modal title={tr('ปิดใบที่ของไม่ครบ')} sub={close.o.order_no} busy={busy} onClose={() => setClose(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setClose(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" disabled={busy || !close.why.trim()} onClick={doClose}>{tr('ปิดใบ')}</BusyButton></>}>
          <div style={{ display: 'grid', gap: 10, fontSize: 13 }}>
            <div>{tr('ค้างรับ')} {close.o.lines.filter(l => left(l) > 0).length} {tr('รายการ — ปิดแล้วยอดที่ค้างจะกลับไปขึ้นเป็น "ต้องสั่งซื้อ" ในรวมยอดจอง')}</div>
            <label style={{ display: 'grid', gap: 4 }}>{tr('เหตุผล (บังคับ)')}<textarea rows={2} style={{ ...inp, height: 'auto' }} value={close.why} onChange={e => setClose(x => ({ ...x, why: e.target.value }))} /></label>
          </div>
        </Modal>)}
    </div>
  );
}
