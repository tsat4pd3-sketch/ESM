import { useCallback, useContext, useMemo, useState } from 'react';
import { supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import { can } from '../utils/permissions';
import { fetchAllPages } from '../utils/fetchByIds';
import { useLiveBoard } from '../utils/useLiveBoard';
import { canWriteLine, writeBlockText } from '../utils/writeScope';
import { checkWriteRows } from '../utils/dbWrite';
import { filterRowsByLineScope, scopedLineNames } from '../utils/sectionScope';
import useProductionLines from '../utils/useProductionLines';
import { WAREHOUSE_LOCATIONS } from '../utils/storageZones';
import { inUnit, unitOfMat } from '../utils/storeSlips';
import { moveRows, movePlace, moveProblem } from '../utils/storeMove';
import { askConfirm } from '../utils/askConfirm';
import { fmtDateTime } from '../utils/dateFormat';
import { getWorkDate } from '../utils/workDate';
import { toast } from './Toast';
import { usePageTools } from './Page';
import BusyButton from './BusyButton';
import EmptyState from './EmptyState';
import FilterBar from './FilterBar';
import LineSelect from './LineSelect';
import Modal from './Modal';
import SearchInput from './SearchInput';
import SearchSelect from './SearchSelect';
import SortTable from './SortTable';
import TableBox from './TableBox';
import { tr } from '../utils/i18n';

/* 🔀 Store › สต๊อก › ย้ายของ (27/12 · user "เข้าตาเลย") — ย้ายพาร์ทจากที่หนึ่งไปอีกที่ ยอดรวมทั้งโรงงานไม่เปลี่ยน
   เดิมต้องลงมือ 2 ครั้ง (ออก/เข้า) หรือย้ายได้เฉพาะไลน์แม่ → ไลน์ลูก (`StockMoveToChild`)
   · เขียนคู่เดียวกับของเดิม (`moveRows` · issue ติดลบ + issue บวก ใน insert เดียว = ได้ทั้งคู่หรือไม่ได้เลย) · ไม่มีตารางใหม่
   · สิทธิ์ = `line_stock:issue` + ขอบเขตไลน์ทั้งต้นทางและปลายทาง (ด่านเดียวกับฟอร์มจ่ายพาร์ท) */
const DAYS = 90;
const EMPTY = { mat: '', from: '', to: '', qty: '', note: '' };
const fmt = (n) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const box = { width: '100%', padding: '8px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border2)', background: 'var(--bg2-surf)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };

export default function StoreTransfer({ unit = '' }) {
  const { role, fullName, lineId, section, sections, allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  const canMove = can('line_stock', 'issue', role);
  const lines = useProductionLines();
  const [stock, setStock] = useState([]);
  const [log, setLog] = useState(null);
  const [err, setErr] = useState('');
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');

  const load = useCallback(async () => {
    const since = new Date(Date.now() - DAYS * 86400000).toISOString();
    const [st, tx] = await Promise.all([
      fetchAllPages(() => supabaseDR.from('line_stock_summary').select('line_name, mat_no, part_name, qty_on_hand'), { orderBy: ['line_name', 'mat_no'] }),
      fetchAllPages(() => supabaseDR.from('line_stock_transactions').select('id, line_name, mat_no, part_name, qty, note, created_by, created_at')
        .eq('type', 'issue').gt('qty', 0).like('note', 'ย้าย%').gte('created_at', since)),
    ]);
    setErr([st, tx].map(r => r.error || (r.truncated ? tr('เกินเพดานที่โหลดได้') : '')).filter(Boolean).join(' · '));
    if (!st.error) setStock(st.rows);
    if (!tx.error) setLog(tx.rows.filter(r => movePlace(r.note)).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))));
  }, []);
  useLiveBoard(load, { tables: ['line_stock_transactions'], topic: 'store-transfer' });

  const hosted = usePageTools(canMove ? [{ key: 'add', label: 'ย้ายของ', onClick: () => setForm(EMPTY) }] : null);

  const text = q.trim().toLowerCase();
  const scopedNames = scopedLineNames({ role, lineId, sections: sections || [], lines: lines || [], scopeIdx });
  const rows = filterRowsByLineScope(log || [], { scopedNames, lineNames: (lines || []).map(l => l.name) }).rows
    .filter(r => inUnit({ unit: unitOfMat(r.mat_no) }, unit) && (!text || [r.mat_no, r.part_name, r.note, r.created_by].some(v => String(v || '').toLowerCase().includes(text))));

  const mats = useMemo(() => {
    const m = new Map();
    stock.forEach(s => {
      if (!(Number(s.qty_on_hand) > 0) || !inUnit({ unit: unitOfMat(s.mat_no) }, unit)) return;
      const o = m.get(s.mat_no) || { name: s.part_name || '', total: 0 };
      o.total += Number(s.qty_on_hand); m.set(s.mat_no, o);
    });
    return [...m].map(([mat, o]) => ({ id: mat, label: mat, title: o.name, lead: mat, sub: `${tr('คงเหลือรวม')} ${fmt(o.total)}`, keywords: o.name }));
  }, [stock, unit]);
  const places = form?.mat ? stock.filter(s => s.mat_no === form.mat && Number(s.qty_on_hand) !== 0).sort((a, b) => b.qty_on_hand - a.qty_on_hand) : [];
  const onHand = (ln) => Number(places.find(p => p.line_name === ln)?.qty_on_hand) || 0;
  const set = (p) => setForm(f => ({ ...f, ...p }));

  const save = async () => {
    const bad = moveProblem(form);
    if (bad) { toast.error(tr(bad)); return; }
    const ctx = { role, section, sections, allUnits, respCostCenters, scopeIdx };
    for (const ln of [form.from, form.to]) {
      const w = canWriteLine(ctx, ln, lines || []);
      if (!w.ok) { toast.info(writeBlockText(w, { what: `${tr('สต็อกของ')} ${ln}` })); return; }
    }
    const qty = Number(form.qty), left = onHand(form.from) - qty;
    if (left < 0 && !await askConfirm(`${form.from} ${tr('มีคงเหลือ')} ${fmt(onHand(form.from))} — ${tr('ย้ายแล้วยอดจะติดลบ')} ${fmt(left)}\n${tr('ยืนยันย้ายต่อไหม?')}`)) return;
    setBusy(true);
    const name = stock.find(s => s.mat_no === form.mat && s.part_name)?.part_name || null;
    const res = await supabaseDR.from('line_stock_transactions')
      .insert(moveRows({ ...form, qty, name, workDate: getWorkDate(), by: fullName })).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('ย้ายของ'), { min: 2 })) return;
    toast.success(`${tr('ย้าย')} ${form.mat} ${fmt(qty)} : ${form.from} → ${form.to}`);
    setForm(null);
    load();
  };

  return (
    <div>
      <FilterBar onClear={q ? () => setQ('') : undefined}>
        <SearchInput value={q} onChange={setQ} fields={tr('รหัส / ชื่อพาร์ท / ที่เก็บ')} grow={false} toToolBar />
        {canMove && !hosted && <button type="button" className="pg-btn primary" onClick={() => setForm(EMPTY)}>{tr('เพิ่ม')}</button>}
      </FilterBar>
      {err && <div style={{ marginBottom: 10 }}><EmptyState kind="error" error={err} onRetry={load} /></div>}
      {!log ? (err ? null : <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>)
        : rows.length === 0 ? <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{text ? tr('ไม่มีรายการที่ตรงกับตัวกรอง') : `${tr('ยังไม่มีการย้ายของใน')} ${DAYS} ${tr('วันนี้')}`}</div>
          : (
            <TableBox>
              <SortTable className="m-cards tbl-line" limit={300} style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead><tr><th>{tr('วันที่')}</th><th>{tr('พาร์ท')}</th><th>MAT SAP</th><th>{tr('จำนวน')}</th><th>{tr('จาก')}</th><th>{tr('ไป')}</th><th>{tr('หมายเหตุ')}</th><th>{tr('ผู้ทำ')}</th></tr></thead>
                <tbody>
                  {rows.map(r => {
                    const p = movePlace(r.note);
                    return (
                      <tr key={r.id}>
                        <td data-sort={r.created_at}>{fmtDateTime(r.created_at)}</td>
                        <td>{r.part_name || '—'}</td><td><b>{r.mat_no}</b></td>
                        <td data-sort={r.qty} style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmt(r.qty)}</td>
                        <td>{p.from}</td><td>{r.line_name}</td><td>{p.note || '—'}</td><td>{r.created_by || '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </SortTable>
            </TableBox>
          )}
      {rows.length > 300 && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>{tr('แสดง 300 รายการล่าสุด จาก')} {fmt(rows.length)}</div>}

      {form && (
        <Modal title={tr('ย้ายของ')} onClose={() => setForm(null)} dirty={!!(form.mat || form.qty)} busy={busy}
          footer={<><button type="button" className="pg-btn" onClick={() => setForm(null)}>{tr('ยกเลิก')}</button>
            <BusyButton bare className="pg-btn primary" busy={busy} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
          <div style={{ display: 'grid', gap: 12 }}>
            <div><div className="field-label">{tr('พาร์ท')} *</div>
              <SearchSelect options={mats} value={form.mat} placeholder={tr('เลือกพาร์ทที่มีของ')} onChange={({ id, opt }) => set({ mat: opt ? id : '', from: '' })} /></div>
            <label><span className="field-label">{tr('จาก')} *</span>
              <select value={form.from} disabled={!form.mat} onChange={e => set({ from: e.target.value })} style={box}>
                <option value="">{form.mat ? tr('— เลือกที่เก็บ —') : tr('เลือกพาร์ทก่อน')}</option>
                {places.map(p => <option key={p.line_name} value={p.line_name}>{p.line_name} · {tr('คงเหลือ')} {fmt(p.qty_on_hand)}</option>)}
              </select></label>
            <div><div className="field-label">{tr('ไป')} *</div>
              <LineSelect lines={lines || []} value={form.to} onChange={v => set({ to: v })} role={role} lineId={lineId} sections={sections} placeholder={tr('— เลือกปลายทาง —')} style={box}
                extraGroups={[{ label: tr('คลัง'), options: [...WAREHOUSE_LOCATIONS].map(n => ({ value: n })) }]} /></div>
            <label><span className="field-label">{tr('จำนวน')} *</span>
              <input type="number" min="0" step="any" inputMode="decimal" value={form.qty} onChange={e => set({ qty: e.target.value })} style={box} /></label>
            {form.from && form.to && Number(form.qty) > 0 && (
              <div style={{ fontSize: 12.5, color: 'var(--text2)' }}>
                {form.from}: {fmt(onHand(form.from))} → <b>{fmt(onHand(form.from) - Number(form.qty))}</b> · {form.to}: {fmt(onHand(form.to))} → <b>{fmt(onHand(form.to) + Number(form.qty))}</b>
              </div>
            )}
            <label><span className="field-label">{tr('หมายเหตุ')}</span>
              <input value={form.note} onChange={e => set({ note: e.target.value })} maxLength={200} style={box} /></label>
          </div>
        </Modal>
      )}
    </div>
  );
}
