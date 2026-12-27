/* ══ 🧩 WfFormFields — วาดช่องกรอกของใบ e-Workflow ตาม form_schema (2026-11-13) ══════════════
   ชนิดช่อง = ทะเบียน `FIELD_TYPES` ใน utils/wfSchema.js
   🔴 ช่องคน/เครื่อง/MAT/ไลน์ = picker กลางเท่านั้น (UI §5.1.2) — ห้ามแตกเป็น <input> เปล่า
   readOnly = โชว์ค่า (ใบที่ส่งแล้ว / ตัวอย่างในหน้าออกแบบ)
   ═══════════════════════════════════════════════════════════════════════════════════ */
import { useCallback } from 'react';
import { inp } from './NpiUi';
import Field, { useFieldCheck } from './Field';
import PersonSelect from './PersonSelect';
import MachineSelect from './MachineSelect';
import ProductSelect from './ProductSelect';
import LineSelect from './LineSelect';
import CostCenterSelect from './CostCenterSelect';
import useProductionLines from '../utils/useProductionLines';
import { FIELD_TYPE_MAP, dataIssues } from '../utils/wfSchema';
import { tr } from '../utils/i18n';

const show = (f, v) => {
  if (Array.isArray(v)) { const xs = v.filter(x => x != null && String(x).trim() !== ''); return xs.length ? xs.join(' · ') : '—'; }
  if (v == null || v === '') return '—';
  if (f.type === 'yesno') return v === 'yes' ? tr('ใช่') : v === 'no' ? tr('ไม่ใช่') : String(v);
  return String(v);
};

/** ตรวจช่องของใบตาม form_schema (กฎเดียวกับฝั่ง DB · dataIssues) — data = null = ยังไม่เปิดฟอร์ม */
export function useWfFieldCheck(form, data) {
  const cross = useCallback((d) => Object.fromEntries(dataIssues(form, d).map(x => [x.key, { level: 'error',
    msg: x.kind === 'required' ? tr('ต้องกรอกช่องนี้') : x.kind === 'number' ? tr('ต้องเป็นตัวเลข') : tr('ค่าที่เลือกไม่อยู่ในตัวเลือก') }])), [form]);
  return useFieldCheck(data, null, cross);
}

export default function WfFormFields({ form, data = {}, onChange, readOnly = false, fc }) {
  const lines = useProductionLines();
  const set = (k, v) => onChange?.({ ...data, [k]: v });
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12, alignContent: 'start' }}>
      {(form?.fields || []).map(f => {
        const meta = FIELD_TYPE_MAP[f.type];
        if (meta?.display) {
          return <div key={f.key} style={{ gridColumn: '1 / -1', fontSize: 13, fontWeight: 800, color: 'var(--text)', borderBottom: '1px solid var(--border)', paddingBottom: 4, marginTop: 4 }}>{f.label}</div>;
        }
        const wide = f.type === 'textarea';
        const v = data[f.key] ?? '';
        let input;
        if (readOnly) input = <div style={{ fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap', minHeight: 20 }}>{show(f, data[f.key])}</div>;
        else if (!meta) input = <div style={{ fontSize: 12, color: 'var(--red)' }}>{tr('ชนิดช่องไม่รู้จัก')}: {f.type}</div>;
        else if (f.type === 'textarea') input = <textarea value={v} onChange={e => set(f.key, e.target.value)} rows={3} style={{ ...inp, resize: 'vertical' }} />;
        else if (f.type === 'number') input = <input type="text" inputMode="decimal" value={v} onChange={e => set(f.key, e.target.value)} style={inp} />;
        else if (f.type === 'date') input = <input type="date" value={v} onChange={e => set(f.key, e.target.value)} style={inp} />;
        else if (f.type === 'yesno') input = (
          <select value={v} onChange={e => set(f.key, e.target.value)} style={inp}>
            <option value="">{tr('— เลือก —')}</option><option value="yes">{tr('ใช่')}</option><option value="no">{tr('ไม่ใช่')}</option>
          </select>);
        else if (f.type === 'select') input = (
          <select value={v} onChange={e => set(f.key, e.target.value)} style={inp}>
            <option value="">{tr('— เลือก —')}</option>
            {(f.options || []).filter(Boolean).map(o => <option key={o} value={o}>{o}</option>)}
          </select>);
        else if (f.type === 'person') input = <PersonSelect value={v} onChange={(p) => set(f.key, p?.name || '')} />;
        else if (f.type === 'machine') input = <MachineSelect value={v} onChange={(m) => set(f.key, m?.machine_no ?? m?.value ?? '')} />;
        else if (f.type === 'mat') input = <ProductSelect value={v} onChange={(p) => set(f.key, p?.mat_no || '')} />;
        else if (f.type === 'cost_center') input = <CostCenterSelect value={v} onChange={(c) => set(f.key, c?.code || '')} />;
        else if (f.type === 'machine_multi') input = <MultiMachine value={Array.isArray(data[f.key]) ? data[f.key] : []} onChange={(arr) => set(f.key, arr)} />;
        else if (f.type === 'line') input = <LineSelect lines={lines} value={v} onChange={(x) => set(f.key, typeof x === 'string' ? x : (x?.target?.value ?? ''))} />;
        else input = <input type="text" value={v} onChange={e => set(f.key, e.target.value)} style={inp} />;
        return <div key={f.key} style={wide ? { gridColumn: '1 / -1' } : undefined}><Field label={f.label} required={!!f.required} fc={readOnly ? undefined : fc} name={f.key}>{input}</Field></div>;
      })}
    </div>
  );
}

/* เครื่องจักรหลายเครื่อง (30/11 · ร่างจริง "PM Machine" สร้างช่องเครื่องจักรซ้ำ 4 ช่อง) — เก็บเป็น array ของ machine_no
   แต่ละแถว = picker กลาง `MachineSelect` · แถวว่างท้ายสุดไว้เพิ่มเครื่องถัดไป */
function MultiMachine({ value, onChange }) {
  const rows = [...value, ''];
  const setAt = (i, mno) => {
    const next = rows.map((x, j) => (j === i ? mno : x)).filter(x => String(x || '').trim() !== '');
    onChange([...new Set(next)]);
  };
  return (
    <div style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
      {rows.map((m, i) => (
        <div key={`${i}:${m}`} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <MachineSelect value={m} placeholder={i === rows.length - 1 ? tr('+ เพิ่มเครื่อง — ค้นเลขเครื่อง…') : undefined}
              onChange={(x) => setAt(i, x?.machine_no ?? '')} />
          </div>
          {m && <button type="button" className="tbtn" aria-label={tr('ลบเครื่องนี้')} onClick={() => setAt(i, '')}
            style={{ padding: '4px 9px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--bg2)', color: 'var(--text)', cursor: 'pointer' }}>✕</button>}
        </div>
      ))}
    </div>
  );
}
