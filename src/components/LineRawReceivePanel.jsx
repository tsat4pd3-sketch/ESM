/* 🧱 ไลน์กดรับ "วัตถุดิบของใบล็อต" ที่สโตร์ส่งถึงไลน์แล้ว (2026-12-08 · คำสั่ง user — ขั้น 3 ของใบเบิกวัตถุดิบล็อต
   ทำงานเหมือนใบเบิก-ส่งเข้าไลน์) · ขั้นของใบตัดสินที่ `rawStage()` (utils/rawWithdrawStage.js)
   ⚠️ ไม่เขียน ledger — วัตถุดิบถูกตัด (consume ที่ไลน์ของล็อต) ตั้งแต่สโตร์ยืนยันหยิบแล้ว ⇒ รับ = ปิดลูปการสื่อสาร
   · ได้ไม่ครบ = จดยอดจริง + หมายเหตุลงใบ (สโตร์เห็นบนการ์ด "ไลน์รับ ⚠ รับจริง …") ห้ามเงียบ
   ไม่มีใบรอรับ = ไม่วาดอะไร (ไม่รกจอผลิต) · โหลดไม่ได้ = เขียนบนจอ */
import { useCallback, useEffect, useState } from 'react';
import { supabaseDR } from '../supabaseClient';
import { countedQty } from '../utils/countedQty';
import { toast } from './Toast';
import { tr } from '../utils/i18n';
import { fmtDateTime } from '../utils/dateFormat';
import { RATE } from '../utils/refreshRates';
import BusyButton from './BusyButton';

const fmtQty = (v) => (v == null ? '—' : Number(v).toLocaleString());

export default function LineRawReceivePanel({ lineName, canReceive = false, fullName }) {
  const [rows, setRows] = useState([]);
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(null);

  const load = useCallback(async () => {
    if (!lineName) return;
    const { data, error } = await supabaseDR.from('raw_withdrawal_requests')
      .select('id, raw_mat_no, part_name, qty, picked_qty, picked_by_name, delivered_at, delivered_by, delivered_point_name, created_at, child_lot_requests!inner(source_line, child_mat_no)')
      .eq('status', 'issued').not('delivered_at', 'is', null).is('received_at', null)
      .eq('child_lot_requests.source_line', lineName)
      .order('delivered_at', { ascending: true });
    // 42703 = ยังไม่ apply 20261208f (DR) = ฟีเจอร์ยังไม่เปิด ไม่ใช่ error ของผู้ใช้
    if (error) { setErr(error.code === '42703' ? null : error.message); return; }
    setErr(null);
    setRows(data || []);
  }, [lineName]);

  useEffect(() => {
    let alive = true;
    const run = () => { if (alive) load(); };
    run();
    const t = setInterval(run, RATE.BOARD);
    return () => { alive = false; clearInterval(t); };
  }, [load]);

  const receive = async (r, full) => {
    const sent = Number(r.picked_qty) > 0 ? Number(r.picked_qty) : (Number(r.qty) || 0);
    let qty = sent;
    let note = null;
    if (!full) {
      const a = window.prompt(`${tr("ได้รับจริงเท่าไหร่")}? (${tr("สโตร์ส่งมา")} ${fmtQty(sent)})`, '');
      if (a === null) return;
      const c = countedQty(a, { max: sent });   // ว่าง ≠ 0 · รับเกินที่ส่งมา = พิมพ์ผิด
      if (!c.ok) {
        toast.error(c.reason === 'blank' ? tr("ยังไม่ได้กรอกจำนวน — ถ้าไม่ได้รับเลยให้ใส่ 0")
          : c.reason === 'over' ? `${tr("รับเกินที่สโตร์ส่งมาไม่ได้")} (${tr("สโตร์ส่งมา")} ${fmtQty(sent)})`
            : tr("จำนวนไม่ถูกต้อง"));
        return;
      }
      qty = c.qty;
      note = window.prompt(tr('หมายเหตุ / ปัญหาที่เจอ (เว้นว่างได้):'), '') || null;
    }
    setBusy(r.id);
    const { data, error } = await supabaseDR.from('raw_withdrawal_requests')
      .update({ received_at: new Date().toISOString(), received_by_name: fullName || null, received_qty: qty, received_note: note })
      .eq('id', r.id).eq('status', 'issued').not('delivered_at', 'is', null).is('received_at', null).select('id');
    setBusy(null);
    if (error) { toast.error(error.message); return; }
    if (!data?.length) { toast.error(tr("ยืนยันรับไม่ได้ — ใบนี้ถูกรับ/เปลี่ยนสถานะไปแล้ว · กด ↻")); load(); return; }
    toast.success(`✅ ${tr("รับวัตถุดิบ")} ${r.raw_mat_no} ${fmtQty(qty)}${qty < sent ? ` · ⚠ ${tr("ขาด")} ${fmtQty(sent - qty)} — ${tr("แจ้งสโตร์แล้วบนการ์ดใบเบิก")}` : ''}`);
    load();
  };

  if (!err && !rows.length) return null;
  const btn = (bg, fg, bd) => ({ fontSize: 11.5, fontWeight: 800, padding: '5px 11px', borderRadius: 7, cursor: 'pointer',
    background: bg, color: fg, border: `1px solid ${bd || bg}`, whiteSpace: 'nowrap' });
  return (
    <div style={{ background: 'var(--card)', border: '1px solid var(--border2)', borderRadius: 12, padding: '14px 16px', marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{tr('วัตถุดิบของใบล็อต — ส่งถึงไลน์แล้ว รอรับ')}</div>
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{lineName} · {rows.length} {tr("รายการ")}</span>
        <button onClick={load} title={tr('รีเฟรช')} style={{ marginLeft: 'auto', ...btn('var(--bg3)', 'var(--text2)', 'var(--border2)') }}>↻</button>
      </div>
      {err && <div style={{ fontSize: 12, color: 'var(--red)', marginBottom: 6 }}>{tr('โหลดใบเบิกวัตถุดิบไม่ได้')}: {err}</div>}
      {rows.map(r => (
        <div key={r.id} style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '8px 0', borderTop: '1px solid var(--border)' }}>
          <div style={{ flex: '1 1 260px', minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)' }}>{r.raw_mat_no} <span style={{ fontWeight: 500, color: 'var(--text2)' }}>{r.part_name || ''}</span></div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              {tr("ส่งมา")} {fmtQty(r.picked_qty ?? r.qty)} · {tr("ใช้กับ")} {r.child_lot_requests?.child_mat_no || '—'} · {tr("ถึงไลน์")} {fmtDateTime(r.delivered_at)}
              {r.delivered_point_name ? ` · ${r.delivered_point_name}` : ''}{r.delivered_by ? ` · ${r.delivered_by}` : ''}
            </div>
          </div>
          {canReceive && (
            <div style={{ display: 'flex', gap: 6 }}>
              <BusyButton bare disabled={busy === r.id} onClick={() => receive(r, true)} style={btn('var(--green-dim)', 'var(--green)', 'var(--green-line)')}>{tr('✔ รับครบ')}</BusyButton>
              <BusyButton bare disabled={busy === r.id} onClick={() => receive(r, false)} style={btn('transparent', 'var(--amber)', 'var(--amber-line)')}>{tr('⚠ ได้ไม่ครบ')}</BusyButton>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}
