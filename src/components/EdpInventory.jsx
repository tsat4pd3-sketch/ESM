import { useEffect, useMemo, useState } from 'react';
import EqualCols, { eqTable } from './EqualCols';
import { supabaseDR } from '../supabaseClient';
import { fetchAllPages } from '../utils/fetchByIds';
import { outstandingByVendor } from '../utils/plating';
import useSuppliers from '../utils/useSuppliers';
import KpiTile from './KpiTile';
import MatLabel from './MatLabel';
import { tr } from '../utils/i18n';

/* 🧪 Store EDP › Inventory (09/12 · คำสั่ง user "Store EDP ต้องมี Inventory")
   EDP ไม่มีเลขพาร์ทของตัวเอง — ของของ EDP = งานที่ส่งไปร้านชุบแล้วยังไม่กลับ
   ⇒ อ่านใบส่งชุบที่ยังเปิด (`plating_orders` · DR) แล้วรวมผ่าน `outstandingByVendor()` (utils/plating.js เจ้าของสูตร — ตัวเดียวกับบอร์ดงานชุบ)
   · ยอดเดียวกับ ledger ที่เก็บ "ร้านชุบ · <ร้าน>" (RPC plating_* เขียนคู่กัน) · อ่านอย่างเดียว — รับ/ส่งทำที่ Receiving/Issuing */
const ORDER_COLS = 'id, vendor, before_mat, after_mat, part_name, qty_sent, qty_received, qty_written_off, status, sent_at';
const fmt = (n) => Number(n || 0).toLocaleString();
const th = { textAlign: 'left', padding: '6px 8px', fontSize: 12, color: 'var(--muted)', borderBottom: '1px solid var(--border)' };
const td = { padding: '6px 8px', fontSize: 12.5, borderBottom: '1px solid var(--border)', verticalAlign: 'top' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };

export default function EdpInventory() {
  const [state, setState] = useState({ rows: null, err: '', truncated: false });
  const suppliers = useSuppliers();

  useEffect(() => {
    let alive = true;
    (async () => {
      const r = await fetchAllPages(() => supabaseDR.from('plating_orders').select(ORDER_COLS).eq('status', 'open'));
      if (!alive) return;
      setState({ rows: r.rows, err: r.error || '', truncated: r.truncated });
    })();
    return () => { alive = false; };
  }, []);

  const leadOf = useMemo(() => {
    const m = new Map((suppliers || []).map(s => [String(s.name || '').trim(), s.lead_time_days]));
    return (v) => { const d = m.get(String(v || '').trim()); return d == null ? null : Number(d); };
  }, [suppliers]);
  const groups = useMemo(() => (state.rows ? outstandingByVendor(state.rows, { now: new Date(), leadDaysOf: leadOf }) : []), [state.rows, leadOf]);
  const total = groups.reduce((s, g) => s + g.open, 0);
  const orders = groups.reduce((s, g) => s + g.orders, 0);
  const overdue = groups.reduce((s, g) => s + g.items.filter(it => it.overdue).length, 0);

  if (state.rows == null) return <div style={{ padding: 24, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>;

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {state.err && <div style={{ fontSize: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--red-dim)', color: 'var(--red)' }}>{tr('โหลดใบส่งชุบไม่สำเร็จ — ยอดด้านล่างอาจไม่ครบ')}: {state.err}</div>}
      {state.truncated && <div style={{ fontSize: 12, padding: '8px 10px', borderRadius: 8, background: 'var(--amber-dim)', color: 'var(--amber)' }}>{tr('ใบส่งชุบเกินเพดานการดึง — ยอดอาจไม่ครบ')}</div>}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
        <KpiTile label={tr('ค้างอยู่ที่ร้านชุบ')} value={fmt(total)} unit={tr('ชิ้น')} />
        <KpiTile label={tr('ใบส่งชุบที่ยังเปิด')} value={fmt(orders)} unit={tr('ใบ')} />
        <KpiTile label={tr('ร้านชุบ')} value={fmt(groups.length)} unit={tr('ร้าน')} />
        <KpiTile label={tr('เกิน lead time ของร้าน')} value={fmt(overdue)} unit={tr('รายการ')} tone={overdue > 0 ? 'bad' : undefined}
          note={tr('ร้านที่ไม่ได้ตั้ง lead time = ไม่นับ')} />
      </div>
      {groups.length === 0 ? (
        <div style={{ padding: 24, color: 'var(--muted)', fontSize: 13 }}>{tr('ไม่มีงานค้างที่ร้านชุบ — ทุกใบรับกลับครบแล้ว')}</div>
      ) : groups.map(g => (
        <div key={g.vendor} style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', overflowX: 'auto' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
            <b style={{ fontSize: 14 }}>{g.vendor}</b>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{fmt(g.open)} {tr('ชิ้น')} · {g.orders} {tr('ใบ')}{g.leadDays != null ? ` · lead time ${g.leadDays} ${tr('วัน')}` : ''}</span>
          </div>
          <table className="tbl-line" style={eqTable(760)}>
            <EqualCols w={[41, 15, 10, 11, 10, 13]} />
            <thead>
              <tr>
                <th style={th}>{tr('งานหลังชุบ')}</th>
                <th style={th}>{tr('ก่อนชุบ (ที่ส่งไป)')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('ส่งไป')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('รับกลับแล้ว')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('ค้างที่ร้าน')}</th>
                <th style={{ ...th, textAlign: 'right' }}>{tr('ส่งไปนานสุด')}</th>
              </tr>
            </thead>
            <tbody>
              {g.items.map(it => (
                <tr key={it.after}>
                  <td style={td}><MatLabel mat={it.after} name={it.partName} size={12} /></td>
                  <td style={td}><MatLabel mat={it.before} size={12} showPartNo={false} /></td>
                  <td style={num}>{fmt(it.sent)}</td>
                  <td style={num}>{fmt(it.received)}</td>
                  <td style={{ ...num, fontWeight: 700 }}>{fmt(it.open)}</td>
                  <td style={{ ...num, color: it.overdue ? 'var(--red)' : undefined }}>{it.ageDays == null ? '—' : `${it.ageDays} ${tr('วัน')}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </div>
  );
}
