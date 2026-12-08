/* ══ 🌍 CFO → Edit Data — ชิ้นส่วนจอ (กรอบตารางเต็มจอ · ฟอร์มบันทึกรายเดือน) · hook อยู่ useEditCfo.jsx ══ */
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { yearDisplay } from '../../utils/dateFormat';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { actorFields } from '../../utils/actorStamp';
import useFitHeight from '../../utils/useFitHeight';
import { stamp } from '../activity5s/sections';
import { CALCS, labelOf } from './labels.js';
import { CALC_FIELDS, calcQty, tco2eOf } from './dash.js';
import { f4, inp, lab, monthKey, monthsLong } from './editUtil.js';

export function FillBox({ children }) {
  const [ref, h] = useFitHeight(0, 240);
  return <div ref={ref} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'auto', ...(h != null ? { height: h } : { maxHeight: '62vh' }) }}>{children(h != null)}</div>;
}

/* ── ฟอร์มบันทึก 1 กิจกรรม × 1 เดือน (ไม่ปิดเมื่อคลิกพื้นหลัง — มีช่องกรอก) ── */
export function EntryForm({ row, ctx, year, month, onClose, onSaved }) {
  const fields = CALC_FIELDS[row.calc] || [{ key: 'qty', label: `ปริมาณ (${row.unit || '-'})` }];
  const [m, setM] = useState(month);
  const cur = m === month ? row.entry : null;
  const [inputs, setInputs] = useState(() => (row.entry ? (row.calc && row.entry.inputs ? { ...row.entry.inputs } : { qty: String(row.entry.qty) }) : {}));
  const [remark, setRemark] = useState(row.entry?.remark || '');
  const [busy, setBusy] = useState(false);
  const { qty, error } = calcQty(row.calc, inputs, ctx.settings);
  const t = tco2eOf({ qty, calc: row.calc, kgco2e: row.kgco2e, gwpCh4: row.gwpCh4, kg3: row.kg3 });
  const locked = cur?.status === 'CONFIRMED';

  const save = async () => {
    if (error) { toast.error(tr(error)); return; }
    if (locked) { toast.error(tr('เดือนนี้ยืนยันแล้ว — กด "เปิดให้แก้" ก่อน')); return; }
    setBusy(true);
    /* เดือนอื่นที่เลือกในฟอร์ม: เช็คของเดิมก่อน (unique กิจกรรม × เดือน) */
    let target = cur;
    if (m !== month) {
      const ex = await supabase.from('act08_entry').select('id, status').eq('activity_id', row.id).eq('month', monthKey(year, m)).maybeSingle();
      if (ex.error) { setBusy(false); toast.error(`${tr('ตรวจข้อมูลเดือนนั้นไม่ได้')}: ${ex.error.message}`); return; }
      if (ex.data?.status === 'CONFIRMED') { setBusy(false); toast.error(tr('เดือนที่เลือกยืนยันแล้ว — เปิดให้แก้ก่อน')); return; }
      target = ex.data;
    }
    const base = {
      qty, inputs: row.calc ? Object.fromEntries((CALC_FIELDS[row.calc] || []).map(f => [f.key, Number(inputs[f.key])])) : null,
      remark: remark.trim() || null, ef_id: row.ef_id, ef3_id: row.ef3_off ? null : (row.ef3_id || null), gwp_code: row.gwp_code || 'AR5', ...stamp(),
    };
    const res = target
      ? await supabase.from('act08_entry').update(base).eq('id', target.id).select('id')
      : await supabase.from('act08_entry').insert([{ ...base, activity_id: row.id, month: monthKey(year, m), created_by: actorFields().updated_by_name || null }]).select('id');
    setBusy(false);
    if (target ? !checkWriteRows(res, tr('บันทึก')) : !checkWrite(res, tr('บันทึก'))) return;
    toast.success(`${tr('บันทึก')} ${row.department} · ${row.name} ${tr('เดือน')} ${monthsLong()[m - 1]} ${tr('แล้ว')}`);
    onSaved();
  };

  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 520px)', maxWidth: 520, maxHeight: '94vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>{tr('บันทึกข้อมูลรายเดือน')}</div>
          <div style={{ fontSize: 13, color: 'var(--text2)' }}>{row.department} · {row.name}{row.detail ? ` · ${row.detail}` : ''}</div>
          <div style={{ fontSize: 12, color: 'var(--muted)' }}>{row.scope_code} · EF {row.source} = {f4(row.kgco2e)} kgCO₂e/{row.unit}{row.kg3 ? ` · 3-3 ${f4(row.kg3)}` : ''} · {tr(labelOf(CALCS, row.calc || ''))}</div>
        </div>
        <label><span style={lab}>{tr('เดือน')}</span>
          <select style={inp} value={m} onChange={e => setM(Number(e.target.value))}>
            {monthsLong().map((n, i) => <option key={n} value={i + 1}>{n} {yearDisplay(year)}</option>)}
          </select>
        </label>
        <div style={{ display: 'grid', gridTemplateColumns: `repeat(${fields.length}, minmax(0, 1fr))`, gap: 10 }}>
          {fields.map(f => (
            <label key={f.key}><span style={lab}>{tr(f.label)}</span>
              <input style={inp} type="number" inputMode="decimal" min="0" step="any" value={inputs[f.key] ?? ''} onChange={e => setInputs(v => ({ ...v, [f.key]: e.target.value }))} />
            </label>
          ))}
        </div>
        <label><span style={lab}>{tr('หมายเหตุ')}</span>
          <input style={inp} value={remark} onChange={e => setRemark(e.target.value)} />
        </label>
        <div style={{ background: 'var(--bg3)', borderRadius: 'var(--r-md)', padding: '8px 12px', fontSize: 13, color: 'var(--text2)' }}>
          {error ? <span style={{ color: 'var(--amber)' }}>{tr(error)}</span> : (
            <>{tr('ปริมาณ')} <b style={{ color: 'var(--text)' }}>{f4(qty)}</b> {row.unit} → <b style={{ color: 'var(--text)' }}>{f4(t.total)}</b> tCO₂e
              {t.up ? <span style={{ color: 'var(--muted)' }}> ({tr('หลัก')} {f4(t.main)} + 3-3 {f4(t.up)})</span> : null}</>
          )}
        </div>
        {locked && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('เดือนนี้ยืนยันแล้ว — แก้ไม่ได้จนกว่าจะกด "เปิดให้แก้"')}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
          <button className="pg-btn primary" onClick={save} disabled={busy || !!error || locked}>{busy ? tr('กำลังบันทึก…') : tr('บันทึก')}</button>
        </div>
      </div>
    </div>
  );
}

