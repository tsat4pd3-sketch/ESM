/* ══ 🔀 WfFlowBuilder — ผังขั้นอนุมัติแบบลากวาง + แยกทางตามเงื่อนไข (2026-12-03) ═══════════════════
   user: "อยากให้ e-workflow สร้าง workflow ใหม่ๆ ง่ายๆ แบบ Mendix" → "A + แตกทางตามเงื่อนไข" → "ทำชิ้น ① ต่อเลย"
   3 ส่วนตาม UI §6.50: 🧰 กล่องของ (ขั้นอนุมัติ · ขั้นรับทราบ · แยกทาง) → 🗺️ ผัง (เริ่ม → ขั้น/กล่องแยกทาง → จบ) → ⚙️ ตั้งค่าขั้นที่เลือก
   🔴 ข้อมูลที่เก็บ = `flow_schema.steps` เส้นตรงเดิม · ขั้นในทางแยก = ขั้นที่มี `when: { field, op:'eq', value }`
      ผังวาดจาก `flowNodes()` · ย้าย/เพิ่ม = `placeStep()` (utils/wfSchema.js) — ห้ามคิดตำแหน่ง/เงื่อนไขเองในคอมโพเนนต์
   🔴 engine ฝั่ง DB เลือกขั้นถัดไปด้วย `wf_next_step()` ตรรกะเดียวกับ `nextStep()` (migration 20261203_wf_branch_when_main.sql)
   · `fixed` (ใบระบบ 4M/WI) = โครงขั้นตายตัว: ไม่มีกล่องของ ไม่ลาก — คลิกขั้นเพื่อตั้งผู้อนุมัติได้อย่างเดียว
   · `allowBranch=false` (ใบรอบเอกสาร/ใบระบบ) = ไม่มี "แยกทาง" (ข้อมูลใบไม่มีช่องให้ตัดสิน)
   📱 มือถือ: แตะของในกล่อง = เพิ่มท้ายผัง · ในทางแยกมีปุ่ม "+ ขั้นในทางนี้" · แผงตั้งค่าเปิดใต้ขั้นที่แตะ · เลื่อนด้วย ↑ ↓
   ═══════════════════════════════════════════════════════════════════════════════════════════════ */
import { useState } from 'react';
import { ghost, inp } from './NpiUi';
import { flowNodes, placeStep, assigneeLabel, whenValues, WHEN_FIELD_TYPES, WHEN_OPS, hasWhen } from '../utils/wfSchema';
import useIsMobile from '../utils/useIsMobile';
import { tr } from '../utils/i18n';
import { askConfirm } from '../utils/askConfirm';
import Icon from './Icon';

const DT = 'application/x-wf-step';
const PALETTE = [
  { id: 'approve', icon: '✅', label: 'ขั้นอนุมัติ', hint: 'อนุมัติ · ตีกลับ · ส่งกลับแก้' },
  { id: 'ack', icon: '👁', label: 'ขั้นรับทราบ', hint: 'กดรับทราบอย่างเดียว' },
  { id: 'branch', icon: '🔀', label: 'แยกทางตามเงื่อนไข', hint: 'ทางไหนเดินตามค่าที่ผู้เปิดใบกรอก' },
];

/**
 * @param steps  flow_schema.steps · @param fields form_schema.fields (หาช่องที่ใช้แยกทางได้)
 * @param onChange(steps) · readOnly · fixed (ใบระบบ: โครงตายตัว) · allowBranch
 * @param errsAt(i) ข้อผิดของขั้นที่ i · renderEditor(i) ตัวแก้ขั้น (จากหน้าแม่) · newStep(kind) ขั้นเปล่า
 */
export default function WfFlowBuilder({ steps, fields, onChange, readOnly, fixed, allowBranch, errsAt, renderEditor, newStep }) {
  const isMobile = useIsMobile();
  const [sel, setSel] = useState(steps.length ? 0 : -1);
  const [drag, setDrag] = useState(null);   // { from } | { kind }
  const [over, setOver] = useState(null);   // คีย์เป้าวาง
  const editable = !readOnly && !fixed;
  const canDrag = editable && !isMobile;
  const nodes = flowNodes(steps);
  const branchFields = fields.filter(f => WHEN_FIELD_TYPES.includes(f.type) && whenValues(f).length);
  const fieldOf = (key) => fields.find(f => f.key === key);
  const fieldLabel = (key) => fieldOf(key)?.label || key;
  const valueLabel = (key, v) => whenValues(fieldOf(key)).find(o => o.value === v)?.label ?? v;

  /* ── การวาง (ตัดสินด้วย placeStep เท่านั้น) ── */
  const apply = (r) => { if (r.index < 0) return; onChange(r.steps); setSel(r.index); };
  const freshFor = (kind) => newStep(kind === 'ack' ? 'ack' : 'approve');
  const addAt = (target, kind) => {
    if (kind === 'branch') {
      const f = branchFields[0];
      if (!f) return;
      const first = whenValues(f)[0].value;
      const g = Number.isInteger(target?.main) ? target.main : nodes.length;
      const r = placeStep(steps, null, { main: g }, freshFor('approve'));
      if (r.index < 0) return;
      apply({ steps: r.steps.map((x, k) => (k === r.index ? { ...x, when: { field: f.key, op: 'eq', value: first } } : x)), index: r.index });
      return;
    }
    apply(placeStep(steps, null, target, freshFor(kind)));
  };
  const dropOn = (target) => {
    if (drag?.from != null) apply(placeStep(steps, drag.from, target));
    else if (drag?.kind) addAt(target, drag.kind);
    setDrag(null); setOver(null);
  };
  const startDrag = (e, d) => { e.dataTransfer.setData(DT, '1'); e.dataTransfer.effectAllowed = 'move'; setDrag(d); };
  const endDrag = () => { setDrag(null); setOver(null); };
  const tkey = (t) => (Number.isInteger(t.main) ? `m${t.main}` : `b${t.branch}:${t.value}:${t.at}`);
  /* ช่องวาง: เส้นหลัก/ในทางแยก · กล่องแยกทางลากไปวางในทางแยกไม่ได้ (ซ้อนทางไม่รองรับ) */
  const dropProps = (target) => {
    const ok = canDrag && drag && !(drag.kind === 'branch' && Number.isInteger(target.branch));
    return {
      ok,
      on: ok && over === tkey(target),
      onDragOver: (e) => { if (!ok) return; e.preventDefault(); if (over !== tkey(target)) setOver(tkey(target)); },
      onDrop: (e) => { if (!ok) return; e.preventDefault(); dropOn(target); },
    };
  };
  const slot = (target) => {
    if (!canDrag) return null;
    const { on, onDragOver, onDrop } = dropProps(target);
    return (
      <div key={tkey(target)} onDragOver={onDragOver} onDrop={onDrop}
        style={{ height: drag ? 22 : 10, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div style={{ width: on ? '100%' : 2, height: on ? 4 : '100%', borderRadius: 2, background: on ? 'var(--accent)' : 'var(--border)' }} />
      </div>
    );
  };

  /* ── ย้ายขึ้น/ลงในกล่องเดียวกัน (ทางเลือกของคนที่ลากไม่ได้) ── */
  const nudge = (i, d) => {
    const ni = nodes.findIndex(n => (n.kind === 'step' ? n.i === i : i >= n.start && i <= n.end));
    const n = nodes[ni];
    if (!n) return;
    if (n.kind === 'step') { const g = d < 0 ? ni - 1 : ni + 2; if (g >= 0 && g <= nodes.length) apply(placeStep(steps, i, { main: g })); return; }
    const items = n.paths.find(p => p.value === steps[i].when.value)?.items || [];
    const j = items.indexOf(i);
    const at = d < 0 ? j - 1 : j + 2;
    if (at < 0 || at > items.length) return;
    apply(placeStep(steps, i, { branch: ni, value: steps[i].when.value, at }));
  };
  const remove = (i) => { onChange(steps.filter((_, k) => k !== i)); setSel(-1); };
  const setBranchField = (n, key) => {
    const vals = whenValues(fieldOf(key)).map(o => o.value);
    const old = n.paths.map(p => p.value);
    onChange(steps.map((x, k) => {
      if (k < n.start || k > n.end) return x;
      const at = Math.max(0, old.indexOf(x.when.value));
      return { ...x, when: { field: key, op: 'eq', value: vals[Math.min(at, vals.length - 1)] } };
    }));
  };
  const removeBranch = async (n) => {
    const cnt = n.end - n.start + 1;
    if (cnt > 0 && !(await askConfirm(tr(`ลบกล่องแยกทางนี้ และขั้นข้างใน ${cnt} ขั้น?`)))) return;
    onChange(steps.filter((_, k) => k < n.start || k > n.end)); setSel(-1);
  };

  /* ── การ์ดขั้น ── */
  const stepCard = (i) => {
    const st = steps[i];
    const on = i === sel;
    const errs = errsAt(i);
    const who = assigneeLabel(st.assignee);
    const condLone = hasWhen(st) && st.when.op !== 'eq';
    return (
      <div key={`s${i}:${st.key}`}>
        <div draggable={canDrag} onDragStart={(e) => startDrag(e, { from: i })} onDragEnd={endDrag} onClick={() => setSel(i)}
          style={{ background: 'var(--card)', borderRadius: 10, padding: '8px 10px', cursor: 'pointer', minWidth: 0,
            border: `1px solid ${errs.length ? 'var(--red)' : on ? 'var(--accent)' : 'var(--border)'}`,
            boxShadow: on ? '0 0 0 2px var(--accent-dim)' : 'none', opacity: drag?.from === i ? 0.4 : 1 }}>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
            {canDrag && <span aria-hidden style={{ color: 'var(--muted)', cursor: 'grab', userSelect: 'none' }}>⠿</span>}
            <span style={{ fontSize: 11, fontWeight: 800, padding: '1px 6px', borderRadius: 6, background: 'var(--bg3)', color: st.kind === 'ack' ? 'var(--muted)' : 'var(--accent)' }}>
              {st.kind === 'ack' ? tr('รับทราบ') : tr('อนุมัติ')}</span>
            <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {st.label || <span style={{ color: 'var(--muted)', fontWeight: 400 }}>{tr('ยังไม่ตั้งชื่อขั้น')}</span>}</span>
          </div>
          <div style={{ fontSize: 12, color: who ? 'var(--text2)' : 'var(--amber)', marginTop: 3 }}><Icon glyph="👤" size="1em" /> {who ? tr(who) : tr('ยังไม่ได้เลือกผู้อนุมัติ')}</div>
          {condLone && <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 3 }}>↷ {tr('ทำเมื่อ')} {fieldLabel(st.when.field)} {tr(WHEN_OPS.find(o => o.op === st.when.op)?.label || '')} {valueLabel(st.when.field, st.when.value)}</div>}
          {st.skip_if && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>↷ {tr('ข้ามขั้นนี้เมื่อใบไม่ต้องผ่าน QA')}</div>}
          {errs.length > 0 && <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 3 }}>⚠ {errs[0]}{errs.length > 1 ? ` (+${errs.length - 1})` : ''}</div>}
        </div>
        {isMobile && on && <div style={{ minWidth: 0, marginTop: 6, padding: 10, borderRadius: 8, border: '1px solid var(--accent)', background: 'var(--card)' }}>{inspectorBody()}</div>}
      </div>
    );
  };

  /* ── กล่องแยกทาง ── */
  const branchBox = (n, ni) => {
    const f = fieldOf(n.field);
    const vals = whenValues(f);
    const known = new Set(vals.map(o => o.value));
    const cols = [...vals.map(o => o.value), ...n.paths.map(p => p.value).filter(v => !known.has(v))];
    return (
      <div key={`b${n.start}`} style={{ border: '1px dashed var(--amber)', borderRadius: 12, padding: 10, background: 'var(--bg2)' }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 8 }}>
          <span style={{ fontWeight: 800, fontSize: 13 }}><Icon glyph="🔀" size="1em" /> {tr('แยกทางตาม')}</span>
          {editable
            ? <select value={n.field} onChange={e => setBranchField(n, e.target.value)} style={{ ...inp, width: 'auto', minWidth: 140 }}>
                {[...new Set([n.field, ...branchFields.map(x => x.key)])].map(k => <option key={k} value={k}>{fieldLabel(k)}</option>)}
              </select>
            : <b style={{ fontSize: 13 }}>{fieldLabel(n.field)}</b>}
          <span style={{ fontSize: 11, color: 'var(--muted)', flex: '1 1 180px' }}>{tr('ทางที่ไม่มีขั้น = ข้ามไปขั้นถัดไปเลย')}</span>
          {editable && <button type="button" style={{ ...ghost, color: 'var(--red)' }} onClick={() => removeBranch(n)}>✕ {tr('ลบกล่องแยกทาง')}</button>}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : `repeat(${cols.length}, minmax(0, 1fr))`, gap: 10, alignItems: 'start' }}>
          {cols.map(v => {
            const items = n.paths.find(p => p.value === v)?.items || [];
            const bad = !known.has(v);
            return (
              <div key={v} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', alignContent: 'start', minWidth: 0 }}>
                <div style={{ fontSize: 12, fontWeight: 800, textAlign: 'center', padding: '3px 6px', borderRadius: 6, marginBottom: 4,
                  background: 'var(--card)', color: bad ? 'var(--red)' : 'var(--amber)', border: `1px solid ${bad ? 'var(--red)' : 'var(--amber)'}` }}>
                  {tr('ถ้า')} = {valueLabel(n.field, v)}{bad ? ` · ${tr('ไม่มีในตัวเลือกแล้ว')}` : ''}</div>
                {slot({ branch: ni, value: v, at: 0 })}
                {items.map((i, j) => <div key={i}>{stepCard(i)}{slot({ branch: ni, value: v, at: j + 1 })}</div>)}
                {!items.length && (() => {   /* ทางว่าง: วางลงบนข้อความได้เลย (ช่องวางเส้นบางเล็งยาก) */
                  const d = dropProps({ branch: ni, value: v, at: 0 });
                  return <div onDragOver={d.onDragOver} onDrop={d.onDrop} style={{ fontSize: 11, textAlign: 'center', padding: 6, borderRadius: 8,
                    color: d.on ? 'var(--accent)' : 'var(--muted)', border: `1px dashed ${d.ok ? (d.on ? 'var(--accent)' : 'var(--border)') : 'transparent'}` }}>
                    {d.ok ? tr('วางที่นี่') : tr('ไม่มีขั้นเพิ่ม → ไปต่อ')}</div>;
                })()}
                {editable && <button type="button" style={{ ...ghost, fontSize: 12, marginTop: 4 }} onClick={() => addAt({ branch: ni, value: v }, 'approve')}>+ {tr('ขั้นในทางนี้')}</button>}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const pill = (txt) => <div style={{ justifySelf: 'center', fontSize: 12, fontWeight: 800, padding: '4px 14px', borderRadius: 999, background: 'var(--bg3)', color: 'var(--text2)', border: '1px solid var(--border)' }}>{txt}</div>;
  const arrow = (k) => (canDrag ? null : <div key={k} style={{ justifySelf: 'center', width: 2, height: 12, background: 'var(--border)' }} />);

  const canvas = (
    <div style={{ border: '1px dashed var(--border)', borderRadius: 10, padding: 12, background: 'var(--bg2)', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', alignContent: 'start', minWidth: 0 }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', marginBottom: 8 }}><Icon glyph="🗺️" size="1em" /> {tr('ผังขั้นของใบ (เดินจากบนลงล่าง)')}</div>
      {pill(`▶ ${tr('ผู้เปิดใบยื่นใบ')}`)}
      {arrow('a0')}
      {slot({ main: 0 })}
      {!steps.length && <div style={{ padding: 18, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>{editable ? tr('ลากขั้นจากด้านซ้ายมาวางตรงนี้') : tr('ยังไม่มีขั้น')}</div>}
      {nodes.map((n, ni) => (
        <div key={n.kind === 'step' ? `n${n.i}` : `nb${n.start}`} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', alignContent: 'start', minWidth: 0 }}>
          {n.kind === 'step' ? stepCard(n.i) : branchBox(n, ni)}
          {arrow(`a${ni + 1}`)}
          {slot({ main: ni + 1 })}
        </div>
      ))}
      {pill(`■ ${tr('จบ — อนุมัติครบ')}`)}
    </div>
  );

  const paletteBox = !editable ? null : (
    <div style={{ display: 'grid', gap: 6, alignContent: 'start' }}>
      <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)' }}><Icon glyph="🧰" size="1em" /> {tr('ชิ้นส่วนผัง')}</div>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{isMobile ? tr('แตะเพื่อเพิ่มท้ายผัง') : tr('ลากไปวางในผัง หรือคลิกเพื่อเพิ่มท้ายผัง')}</div>
      <div style={{ display: isMobile ? 'flex' : 'grid', flexWrap: 'wrap', gap: 6 }}>
        {PALETTE.filter(p => p.id !== 'branch' || allowBranch).map(p => {
          const off = p.id === 'branch' && !branchFields.length;
          return (
            <button key={p.id} type="button" disabled={off} draggable={canDrag && !off}
              onDragStart={(e) => startDrag(e, { kind: p.id })} onDragEnd={endDrag} onClick={() => addAt({ main: nodes.length }, p.id)}
              title={off ? tr('ต้องมีช่อง "ตัวเลือก" หรือ "ใช่/ไม่ใช่" ในฟอร์มก่อน') : tr(p.hint)}
              style={{ ...ghost, display: 'grid', gap: 2, textAlign: 'left', cursor: off ? 'not-allowed' : 'grab', opacity: off ? 0.55 : 1 }}>
              <span style={{ fontSize: 12, fontWeight: 800 }}><Icon glyph={p.icon} size="1em" /> {tr(p.label)}</span>
              <span style={{ fontSize: 11, color: 'var(--muted)' }}>{off ? tr('ต้องมีช่องตัวเลือก/ใช่-ไม่ใช่ในฟอร์มก่อน') : tr(p.hint)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );

  function inspectorBody() {
    const st = steps[sel];
    if (!st) return <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('คลิกขั้นในผังเพื่อตั้งค่า')}</div>;
    return (
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10, alignContent: 'start', minWidth: 0 }}>
        {hasWhen(st) && (
          <div style={{ fontSize: 12, padding: '6px 8px', borderRadius: 8, background: 'var(--bg2)', border: '1px solid var(--amber)' }}>
            <Icon glyph="🔀" size="1em" /> {tr('ทำขั้นนี้เมื่อ')} <b>{fieldLabel(st.when.field)}</b> {tr(WHEN_OPS.find(o => o.op === st.when.op)?.label || '')}
            {editable ? (
              <select value={st.when.value} onChange={e => apply(placeStep(steps, sel, { branch: nodes.findIndex(n => n.kind === 'branch' && sel >= n.start && sel <= n.end), value: e.target.value }))}
                style={{ ...inp, width: 'auto', minWidth: 110, marginLeft: 6, display: st.when.op === 'eq' ? 'inline-block' : 'none' }}>
                {whenValues(fieldOf(st.when.field)).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : <b> {valueLabel(st.when.field, st.when.value)}</b>}
          </div>)}
        {renderEditor(sel)}
        {editable && (
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <button type="button" style={ghost} onClick={() => nudge(sel, -1)} aria-label={tr('เลื่อนขึ้น')}>↑ {tr('ขึ้น')}</button>
            <button type="button" style={ghost} onClick={() => nudge(sel, 1)} aria-label={tr('เลื่อนลง')}>↓ {tr('ลง')}</button>
            {hasWhen(st) && <button type="button" style={ghost} onClick={() => apply(placeStep(steps, sel, { main: nodes.findIndex(n => n.kind === 'branch' && sel >= n.start && sel <= n.end) + 1 }))}>{tr('ย้ายออกจากทางแยก')}</button>}
            <button type="button" style={{ ...ghost, color: 'var(--red)' }} onClick={() => remove(sel)} aria-label={tr('ลบขั้น')}>✕ {tr('ลบขั้น')}</button>
          </div>)}
      </div>
    );
  }

  if (isMobile) return <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, alignContent: 'start', minWidth: 0 }}>{paletteBox}{canvas}</div>;
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `${editable ? '190px ' : ''}minmax(0, 1fr) 340px`, gap: 14, alignItems: 'start' }}>
      {paletteBox}{canvas}
      <div style={{ position: 'sticky', top: 12, display: 'grid', gap: 8, alignContent: 'start' }}>
        <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)' }}><Icon glyph="⚙️" size="1em" /> {tr('ตั้งค่าขั้นที่เลือก')}</div>
        {inspectorBody()}
      </div>
    </div>
  );
}

