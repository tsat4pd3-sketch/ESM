/* ══ 🧲 WfFormBuilder — ลากวางออกแบบฟอร์มของใบ e-Workflow (2026-12-03) ══════════════════════════
   user: "อยากให้ e-workflow ของเราสร้าง workflow ใหม่ๆ ง่ายๆ แบบนี้ (Mendix)" → "drag&drop ออกแบบหน้าฟอร์ม"
   3 ส่วน: 🧰 กล่องชนิดช่อง (ลากออก/คลิกเพิ่ม) → 📄 ฟอร์มจริง (ลากสลับลำดับ · คลิกเลือก) → ⚙️ ตั้งค่าช่องที่เลือก
   🔴 ข้อมูลที่เก็บ = `fields` ชุดเดิมเป๊ะ (ไม่มีคีย์ใหม่ · ไม่แตะ DB) — ตัวย้าย/แทรก = `moveItem`/`insertField` (utils/wfSchema.js)
   🔴 ช่องตัวอย่างในฟอร์มวาดด้วย `WfFormFields` ตัวเดียวกับที่ผู้เปิดใบเห็น (picker กลาง) — ห้ามวาดช่องเอง
   ✏️/👁 สลับโหมด: ออกแบบ (การ์ดลากได้ · ช่องกดไม่ได้) ↔ ลองกรอก (ช่องใช้ได้จริง · ไม่บันทึก · ลากไม่ได้)
   📱 จอสัมผัสลาก HTML5 ไม่ได้ ⇒ คลิกชนิดช่อง = เพิ่มท้ายฟอร์ม · เลื่อนด้วยปุ่ม ↑ ↓ ในแผงตั้งค่า (ใช้ได้ทุกจอ)
      · แผงตั้งค่าบนมือถือเปิดใต้ช่องที่แตะ (user 03/12) · จอคอม = คอลัมน์ขวา sticky
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
import { useState } from 'react';
import Segmented from './Segmented';
import WfFormFields from './WfFormFields';
import WfGridFieldEditor from './WfGridFieldEditor';
import { ghost, inp, Field } from './NpiUi';
import { FIELD_TYPES, FIELD_TYPE_MAP, moveItem, movedIndex, insertField } from '../utils/wfSchema';
import { emptyGrid } from '../utils/checkGrid';
import useIsMobile from '../utils/useIsMobile';
import { tr } from '../utils/i18n';
import Icon from './Icon';

const ICON = {
  text: 'Aa', textarea: '¶', number: '#', date: '', yesno: '☑', select: '▾', person: '', machine: '',
  mat: '', line: '', cost_center: '', machine_multi: '⁺', heading: 'H', checkgrid: '▦',
};
const DT = 'application/x-wf-field';   // ชนิดข้อมูลที่ลาก — กันของจากที่อื่น (ข้อความ/ไฟล์) ตกลงในฟอร์ม

/**
 * @param {object[]} fields  ช่องของฟอร์ม (form_schema.fields)
 * @param {(fields:object[])=>void} onChange
 * @param {boolean} readOnly
 * @param {boolean} gridAllowed  ใบผูกเอกสาร "ใบตรวจแบบตาราง" (ใช้ชนิดตารางตรวจได้)
 * @param {object[]} perms  รายการสิทธิ์ (ให้ตัวแก้ตารางตรวจ)
 * @param {(i:number)=>string[]} errsAt  ข้อผิดของช่องที่ i
 * @param {object} preview / onPreview  ค่าทดลองกรอก (ไม่บันทึก)
 */
export default function WfFormBuilder({ fields, onChange, readOnly, gridAllowed, perms, errsAt, preview, onPreview }) {
  const isMobile = useIsMobile();
  const [sel, setSel] = useState(fields.length ? 0 : -1);
  const [drag, setDrag] = useState(null);     // { kind:'new', type } | { kind:'move', from }
  const [over, setOver] = useState(null);     // ตำแหน่งช่องว่างที่จะวาง (0..n)
  const [modeSel, setMode] = useState('design'); // design | try · อ่านอย่างเดียว = ลองกรอกเสมอ
  const mode = readOnly ? 'try' : modeSel;
  const designing = mode === 'design';
  const palette = FIELD_TYPES.filter(t => !t.gridOnly || gridAllowed || fields.some(f => f.type === t.type));
  const cur = sel >= 0 && sel < fields.length ? fields[sel] : null;

  const add = (type, at) => {
    if (type === 'checkgrid' && fields.some(f => f.type === 'checkgrid')) return;   // ใบตารางมีตารางเดียว
    const r = insertField(fields, type, at, type === 'checkgrid' ? emptyGrid : undefined);
    if (r.index < 0) return;
    onChange(r.fields); setSel(r.index);
  };
  const move = (from, to) => {
    const next = moveItem(fields, from, to);
    if (next === fields) return;
    onChange(next);
    if (sel === from) setSel(movedIndex(fields.length, from, to));
    else if (sel >= 0) setSel(next.indexOf(fields[sel]));
  };
  const setCur = (patch) => onChange(fields.map((f, j) => (j === sel ? { ...f, ...patch } : f)));
  const remove = () => { onChange(fields.filter((_, j) => j !== sel)); setSel(Math.min(sel, fields.length - 2)); };
  const endDrag = () => { setDrag(null); setOver(null); };
  const drop = (at) => {
    if (drag?.kind === 'new') add(drag.type, at);
    else if (drag?.kind === 'move') move(drag.from, at);
    endDrag();
  };
  const startDrag = (e, d) => { e.dataTransfer.setData(DT, '1'); e.dataTransfer.effectAllowed = d.kind === 'new' ? 'copy' : 'move'; setDrag(d); };
  /* ช่องว่างระหว่างการ์ด = เป้าวาง · โชว์เส้นสีเมื่อลากผ่าน (ลากทับการ์ด = ครึ่งบนวางก่อน · ครึ่งล่างวางหลัง) */
  const gap = (at) => {
    if (!designing) return null;
    const on = drag && over === at;
    return (
      <div key={`gap${at}`} onDragOver={(e) => { if (!drag) return; e.preventDefault(); if (over !== at) setOver(at); }}
        onDrop={(e) => { e.preventDefault(); drop(at); }}
        style={{ height: drag ? 18 : 6, display: 'flex', alignItems: 'center', transition: 'height .1s' }}>
        <div style={{ flex: 1, height: on ? 3 : 0, borderRadius: 2, background: 'var(--accent)' }} />
      </div>
    );
  };

  const paletteBox = (
    <div style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)' }}><Icon glyph="🧰" size="1em" /> {tr('ชนิดช่อง')}</div>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{isMobile ? tr('แตะเพื่อเพิ่มท้ายฟอร์ม') : tr('ลากไปวางในฟอร์ม หรือคลิกเพื่อเพิ่มท้ายฟอร์ม')}</div>
      <div style={{ display: isMobile ? 'flex' : 'grid', flexWrap: 'wrap', gap: 6, alignContent: 'start' }}>
        {palette.map(t => (
          <button key={t.type} type="button" disabled={readOnly} draggable={!readOnly && !isMobile}
            onDragStart={(e) => startDrag(e, { kind: 'new', type: t.type })} onDragEnd={endDrag}
            onClick={() => add(t.type)}
            style={{ ...ghost, display: 'flex', alignItems: 'center', gap: 8, textAlign: 'left', cursor: readOnly ? 'default' : 'grab', fontSize: 12 }}>
            <span style={{ width: 22, textAlign: 'center', fontWeight: 800, color: 'var(--accent)' }}>{ICON[t.type] || '•'}</span>
            <span>{tr(t.label)}</span>
          </button>
        ))}
      </div>
    </div>
  );

  const meta = cur ? FIELD_TYPE_MAP[cur.type] : null;
  const inspector = (
    <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)' }}><Icon glyph="⚙️" size="1em" /> {tr('ตั้งค่าช่องที่เลือก')}</div>
      {!cur ? <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('คลิกช่องในฟอร์มเพื่อตั้งค่า')}</div> : (<>
        <div style={{ fontSize: 12 }}><b>{sel + 1}.</b> {tr(meta?.label || cur.type)}</div>
        <Field label={tr('ชื่อช่อง')}>
          <input value={cur.label || ''} disabled={readOnly} autoFocus={!isMobile} placeholder={tr('เช่น เหตุผลที่ขอ')} onChange={e => setCur({ label: e.target.value })} style={inp} /></Field>
        {cur.type !== 'checkgrid' && (
          <Field label={tr('ชนิด')}>
            <select value={cur.type} disabled={readOnly} onChange={e => setCur({ type: e.target.value })} style={inp}>
              {FIELD_TYPES.filter(t => !t.gridOnly).map(t => <option key={t.type} value={t.type}>{tr(t.label)}</option>)}
            </select></Field>)}
        {meta?.hasOptions && (
          <Field label={tr('ตัวเลือก (คั่นด้วย ,)')}>
            <input value={(cur.options || []).join(',')} disabled={readOnly} onChange={e => setCur({ options: e.target.value.split(',').map(x => x.trim()) })} style={inp} /></Field>)}
        {!meta?.display && (
          <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
            <input type="checkbox" checked={!!cur.required} disabled={readOnly} onChange={e => setCur({ required: e.target.checked })} /> {tr('บังคับกรอก')}</label>)}
        {cur.type === 'checkgrid' && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ตั้งค่าตารางตรวจอยู่ใต้ช่องในฟอร์ม')}</div>}
        {!readOnly && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" style={ghost} disabled={sel === 0} onClick={() => move(sel, sel - 1)} aria-label={tr('เลื่อนขึ้น')}>↑ {tr('ขึ้น')}</button>
            <button type="button" style={ghost} disabled={sel === fields.length - 1} onClick={() => move(sel, sel + 2)} aria-label={tr('เลื่อนลง')}>↓ {tr('ลง')}</button>
            <button type="button" style={{ ...ghost, color: 'var(--red)' }} onClick={remove} aria-label={tr('ลบช่อง')}>✕ {tr('ลบช่อง')}</button>
          </div>)}
      </>)}
    </div>
  );

  const canvas = (
    <div onDragOver={(e) => { if (drag && !fields.length) e.preventDefault(); }}
      onDrop={(e) => { if (!fields.length) { e.preventDefault(); drop(0); } }}
      style={{ border: '1px dashed var(--border)', borderRadius: 10, padding: 10, minHeight: 160, background: 'var(--bg2)', alignContent: 'start', display: 'grid' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 4 }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', flex: 1 }}><Icon glyph="📄" size="1em" /> {tr('ฟอร์มที่ผู้เปิดใบจะเห็น')}</span>
        {!!fields.length && <Segmented value={mode} onChange={setMode} options={[
          ...(readOnly ? [] : [{ value: 'design', label: `${tr('ออกแบบ')}` }]),
          { value: 'try', label: `${tr('ลองกรอก (ไม่บันทึก)')}` }]} />}
      </div>
      {!fields.length && (
        <div style={{ padding: 28, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
          {readOnly ? tr('ยังไม่มีช่องกรอก') : tr('ลากชนิดช่องจากด้านซ้ายมาวางตรงนี้ เพื่อเริ่มสร้างฟอร์ม')}
        </div>)}
      {gap(0)}
      {fields.map((f, i) => {
        const on = i === sel;
        const errs = errsAt(i);
        return (
          <div key={`${f.key}:${i}`}>
            <div draggable={designing && !isMobile}
              onDragStart={(e) => startDrag(e, { kind: 'move', from: i })} onDragEnd={endDrag}
              onDragOver={(e) => { if (!drag || !designing) return; e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); const at = e.clientY < r.top + r.height / 2 ? i : i + 1; if (over !== at) setOver(at); }}
              onDrop={(e) => { if (!drag || !designing) return; e.preventDefault(); drop(over ?? i); }}
              onClick={() => setSel(i)}
              style={{ position: 'relative', background: 'var(--card)', borderRadius: 8, padding: '8px 10px 10px 28px', cursor: 'pointer',
                border: `1px solid ${errs.length ? 'var(--red)' : on ? 'var(--accent)' : 'var(--border)'}`,
                boxShadow: on ? '0 0 0 2px var(--accent-dim)' : 'none', opacity: drag?.kind === 'move' && drag.from === i ? 0.4 : 1 }}>
              {designing && <span aria-hidden style={{ position: 'absolute', left: 8, top: 10, color: 'var(--muted)', cursor: isMobile ? 'pointer' : 'grab', fontSize: 14, userSelect: 'none' }}>⠿</span>}
              <div style={{ fontSize: 11, color: 'var(--muted)', marginBottom: 4 }}>
                {i + 1}. {tr(FIELD_TYPE_MAP[f.type]?.label || f.type)}{!f.label && !FIELD_TYPE_MAP[f.type]?.display ? ` · ${tr('ยังไม่ตั้งชื่อช่อง')}` : ''}
              </div>
              {/* โหมดออกแบบ: ช่องเป็นภาพตัวอย่าง (กด/พิมพ์ไม่ได้ · ลากการ์ดได้ทั้งใบ) · โหมดลองกรอก: ใช้ได้จริง */}
              <div aria-hidden={designing || undefined} style={designing ? { pointerEvents: 'none' } : undefined}>
                <WfFormFields form={{ fields: [{ ...f, label: f.label || '—' }] }} data={preview} onChange={onPreview} />
              </div>
              {errs.map(m => <div key={m} style={{ fontSize: 12, color: 'var(--red)', marginTop: 4 }}>⚠ {m}</div>)}
            </div>
            {/* 📱 มือถือ: แผงตั้งค่าเปิดใต้ช่องที่แตะ (user 03/12) — ไม่ต้องเลื่อนลงไปท้ายฟอร์ม */}
            {isMobile && on && !readOnly && (
              <div style={{ marginTop: 6, padding: 10, borderRadius: 8, border: '1px solid var(--accent)', background: 'var(--card)' }}>{inspector}</div>)}
            {f.type === 'checkgrid' && on && (
              <div style={{ marginTop: 8 }}>
                <WfGridFieldEditor value={f} readOnly={readOnly} perms={perms} onChange={(g) => onChange(fields.map((x, j) => (j === i ? g : x)))} />
              </div>)}
            {gap(i + 1)}
          </div>
        );
      })}
    </div>
  );

  if (isMobile) return <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>{paletteBox}{canvas}</div>;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '190px minmax(0, 1fr) 260px', gap: 14, alignItems: 'start' }}>
      {paletteBox}{canvas}
      <div style={{ position: 'sticky', top: 12 }}>{inspector}</div>
    </div>
  );
}
