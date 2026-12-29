/* ══ 🗂️ MasterTable — ทะเบียนเล็ก: ตารางเดียว + ปุ่มบน + popup 560 (2026-12-29 · คำสั่ง user · UI §6.78) ══
   แทน "แถวการ์ดที่แก้ในช่อง + แถวกรอกเพิ่มในหน้า" ของ /mtn-repair › ข้อมูลหลัก
   · หน้าถือกติกา/คำสั่งเขียนทั้งหมด (`onSave` `onDelete` `lockOf`) — ตัวนี้วาดอย่างเดียว ห้ามเขียนฐานข้อมูลที่นี่
   · จอคอม: คลิกแถว → ปุ่มบน · มือถือ: ปุ่มท้ายแถว (กติกาของ `useRowPick`)
   cols   [{ k, label, render?, text?, align?, grow? }]          text = ค่าที่ใช้ค้นหา (ไม่ส่ง = r[k])
   form   [{ k, label, type?, options?, required? (true | 'add'), placeholder?, readOnly?, span?, help? }]
          type: text | number | select | chips (หลายค่า) · options/readOnly รับ (row|null, draft) ได้
   🌐 label/placeholder/help ส่งเป็นไทยดิบ — ตัวนี้แปลที่จุดวาดเอง (ห้ามครอบ tr() ที่ map)
   draftOf(row|null, filterValue) → ค่าเริ่มของฟอร์ม · onSave(draft, row|null) → true = ปิด popup
   lockOf(row) → เหตุผลที่แก้/ลบไม่ได้ | null · rowTools [{ key, label(row), glyph, run(row), lock?(row) }]
   filter { all, options, apply(rows, v) } */
import { useState } from 'react';
import { tr } from '../utils/i18n';
import { matchesSearch } from '../utils/tableSort';
import useRowPick from './RowPick';
import { usePageTools } from './Page';
import { RegTable, regTh, regTd } from './RegistryTable';
import FilterBar from './FilterBar';
import SearchInput from './SearchInput';
import Modal from './Modal';
import Field, { useFieldCheck } from './Field';

const val = (x, ...a) => (typeof x === 'function' ? x(...a) : x);
const inp = { width: '100%', boxSizing: 'border-box' };

export default function MasterTable({ rows, cols, form = [], draftOf, filter, note, canAdd = false, addWhy, canEdit = true, lockOf = () => null,
  onSave, onDelete, deleteLabel = 'ลบ', rowTools = [], addTitle, editTitle, emptyText = 'ยังไม่มีรายการ', onRefresh, minWidth = 720 }) {
  const [q, setQ] = useState('');
  const [f, setF] = useState('');
  const [edit, setEdit] = useState(null);   // { row|null, d, d0 }
  const [busy, setBusy] = useState(false);
  /* required: 'add' = บังคับเฉพาะตอนเพิ่ม (แถวเก่าที่ช่องนี้ว่างต้องยังแก้ช่องอื่นได้) */
  const req = (x) => x.required === true || (x.required === 'add' && !edit?.row);
  const fc = useFieldCheck(edit?.d || null, Object.fromEntries(form.filter(req).map(x => [x.k, { required: true }])));

  const inFilter = filter && f ? filter.apply(rows, f) : rows;
  const shown = inFilter.filter(r => matchesSearch(q, cols.map(c => (c.text ? c.text(r) : r[c.k]))));
  const open = (row) => { const d = draftOf(row, f); setEdit({ row, d, d0: JSON.stringify(d) }); };
  const set = (k, v) => setEdit(e => ({ ...e, d: { ...e.d, [k]: v } }));
  const save = async () => {
    if (busy || !fc.attempt()) return;
    setBusy(true);
    try { if (await onSave(edit.d, edit.row)) setEdit(null); } finally { setBusy(false); }
  };

  const pick = useRowPick(shown);
  const lock = pick.picked ? lockOf(pick.picked) : null;
  const lockable = (extra) => ({ disabled: !!(lock || extra), why: lock || extra });
  const hosted = usePageTools([
    onRefresh && { key: 'refresh', label: 'รีเฟรช', onClick: onRefresh },
    canAdd ? { key: 'add', label: addTitle, onClick: () => open(null) } : { key: 'add', label: 'เพิ่ม', disabled: true, why: addWhy },
    canEdit && pick.tool('edit', open, lockable()),
    canEdit && onDelete && pick.tool('delete', onDelete, { label: deleteLabel, ...lockable() }),
    ...(canEdit ? rowTools.map(t => pick.tool(t.key, t.run, { label: tr(val(t.label, pick.picked)), ...lockable(pick.picked && t.lock?.(pick.picked)) })) : []),
  ].filter(Boolean));
  const ends = canEdit && !pick.on;

  const input = (x) => {
    const v = edit.d[x.k]; const ro = !!val(x.readOnly, edit.row, edit.d); const opts = val(x.options, edit.row, edit.d) || [];
    if (x.type === 'select') return <select value={v} disabled={ro} onChange={e => set(x.k, e.target.value)} style={inp}>{opts.map(o => <option key={o.value} value={o.value}>{tr(o.label)}</option>)}</select>;
    if (x.type === 'chips') return (
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {opts.map(o => { const on = v.includes(o.value); return (
          <button key={o.value} type="button" className="pg-btn" aria-pressed={on} onClick={() => set(x.k, on ? v.filter(y => y !== o.value) : [...v, o.value])}
            style={on ? { borderColor: 'var(--accent)', background: 'var(--accent-dim)', color: 'var(--accent)' } : undefined}>{on ? '✓ ' : ''}{tr(o.label)}</button>); })}
      </div>);
    return <input type={x.type === 'number' ? 'number' : 'text'} min={x.type === 'number' ? 0 : undefined} value={v} readOnly={ro} placeholder={tr(x.placeholder)} onChange={e => set(x.k, e.target.value)} style={inp} />;
  };

  return (
    <div>
      <FilterBar onClear={f || q ? () => { setF(''); setQ(''); } : undefined}>
        <SearchInput value={q} onChange={setQ} fields={tr('ทุกคอลัมน์ในตาราง')} />
        {filter && (
          <select value={f} onChange={e => setF(e.target.value)} aria-label={filter.all}>
            <option value="">{filter.all}</option>
            {filter.options.map(o => <option key={o.value} value={o.value}>{tr(o.label)}</option>)}
          </select>
        )}
        {canAdd && !hosted && <button type="button" className="pg-btn primary" onClick={() => open(null)}>{addTitle}</button>}
      </FilterBar>
      {note && <div style={{ fontSize: 12.5, color: 'var(--text2)', margin: '0 0 10px', lineHeight: 1.6 }}>{note}</div>}
      <div className="card" style={{ padding: 14 }}>
        <RegTable minWidth={minWidth} sortable>
          <thead><tr>
            {cols.map(c => <th key={c.k} style={regTh}>{tr(c.label)}</th>)}
            {ends && <th style={regTh} aria-label={tr('คำสั่ง')} />}
          </tr></thead>
          <tbody>
            {shown.map(r => {
              const why = lockOf(r);
              return (
                <tr key={r.id} {...(canEdit ? pick.row(r, why ? undefined : open) : null)}>
                  {cols.map(c => <td key={c.k} className={c.grow ? 'tbl-grow' : undefined} style={{ ...regTd, textAlign: c.align || 'left' }}>{c.render ? c.render(r) : (r[c.k] || '—')}</td>)}
                  {ends && <td className="tbl-free" style={{ ...regTd, whiteSpace: 'nowrap' }}>
                    {why ? <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ดูอย่างเดียว')}</span> : <span style={{ display: 'inline-flex', gap: 6 }}>
                      <button type="button" className="pg-btn" onClick={() => open(r)}>{tr('แก้ไข')}</button>
                      {rowTools.filter(t => !t.lock?.(r)).map(t => <button key={t.key} type="button" className="pg-btn" onClick={() => t.run(r)}>{tr(val(t.label, r))}</button>)}
                      {onDelete && <button type="button" className="pg-btn" style={{ color: 'var(--red)' }} onClick={() => onDelete(r)}>{tr(deleteLabel)}</button>}
                    </span>}
                  </td>}
                </tr>);
            })}
            {!shown.length && <tr><td colSpan={cols.length + (ends ? 1 : 0)} style={regTd}><span style={{ color: 'var(--muted)' }}>{rows.length ? `${tr('ไม่พบรายการที่ตรงกับที่เลือก')} (${tr('จากทั้งหมด')} ${rows.length} ${tr('รายการ')})` : tr(emptyText)}</span></td></tr>}
          </tbody>
        </RegTable>
      </div>

      {edit && (
        <Modal title={edit.row ? editTitle : addTitle} onClose={() => setEdit(null)} busy={busy} dirty={JSON.stringify(edit.d) !== edit.d0}
          footer={<>
            <button type="button" className="pg-btn" disabled={busy} onClick={() => setEdit(null)}>{tr('ยกเลิก')}</button>
            <button type="button" className="pg-btn primary" disabled={busy} onClick={save}>{tr('บันทึก')}</button>
          </>}>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {form.map(x => <Field key={x.k} label={tr(x.label)} required={req(x)} span={x.span} help={tr(val(x.help, edit.row, edit.d))} fc={req(x) ? fc : undefined} name={req(x) ? x.k : undefined}>{input(x)}</Field>)}
          </div>
        </Modal>
      )}
    </div>
  );
}
