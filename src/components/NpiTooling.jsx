/* ═══ NpiTooling — แผนพัฒนาเครื่องมือ (แม่พิมพ์/จิ๊ก/CF/เกจ) เป็น Gantt ต่อพาร์ท ═══
   · สร้างแผน → ระบบเสนอขั้นงานจากแม่แบบ npi_tooling_step_templates (คนแก้/ลบ/เพิ่มได้)
   · ไฟสี = utils/npi (stepLight/toolingRollup — เจ้าของกฎ) · กราฟ = ของกลาง `<PlanGantt axis>` (08/12 · ตัวอย่างให้ user เคาะ)
     คลิกแถว = เลือก → แถบปุ่ม [+ แผน tooling] [แก้ไข] ⋯ · ดับเบิลคลิก = แก้ไข (แบบแผนงานกิจกรรม) · ชี้แถว = การ์ดรายละเอียด (PlanTip)
   · transfer แล้วผูก die_set_code (die_sets ฝั่ง DR) — จากนั้น die maintenance รับช่วงต่อ */
import { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { toast } from './Toast';
import { npiBlockForPart } from '../utils/npiScope';
import { TOOL_KIND, TOOL_STATUS, STEP_STATUS, LIGHT, LIGHT_TONE, toolingRollup, stepLight, proposeSteps } from '../utils/npi';
import { inp, card, btn, ghost, Field, MetaSelect, Modal } from './NpiUi';
import PersonSelect from './PersonSelect';
import SearchSelect from './SearchSelect';
import SupplierSelect from './SupplierSelect'; // ผู้ทำ tooling = ทะเบียน DR suppliers (แม่พิมพ์/จิ๊ก · ผลิตเอง ขึ้นก่อน) — 2026-09-08
import useColumnHistory from '../utils/useColumnHistory';
import { appendHistoryOptions } from '../utils/pickerOptions';
import { ALL } from '../utils/filterLabels';
import PlanGantt from './PlanGantt';
import OverflowMenu from './OverflowMenu';
import useRowPick from './RowPick';
import { usePageTools } from './Page';
import { monthRange } from '../utils/planGantt.js';

import { tr } from '../utils/i18n';
import { askConfirm } from '../utils/askConfirm';
import Icon from './Icon';
import BusyButton from './BusyButton';
import { useFieldCheck } from './Field';

const PLAN_RULES = { part_id: { required: true }, tool_name: { required: true } };
const STEP_RULES = { name: { required: true } };
export default function NpiTooling({ parts, tooling, steps, stepTemplates, dieSets, canEdit, today, onChanged, partWriteOf }) {
  /* 🔐 ชั้นที่ 3 — แผน tooling ผูกพาร์ท · ขั้นงานผูกแผน ⇒ ไล่หาไลน์ของพาร์ทแล้วตัดสิน (utils/npiScope.js)
     🔴 ย้ายแผนข้ามพาร์ทได้ (ช่อง "พาร์ท" ในโมดัล) ⇒ เช็คทั้งพาร์ทเดิมและพาร์ทที่เลือกใหม่ */
  const planOf = (id) => (tooling || []).find(t => String(t.id) === String(id));
  const rowBlocked = (ref, what = 'แผน tooling ของพาร์ทนี้') => {
    const msg = npiBlockForPart(partWriteOf, parts, ref, what);
    if (msg) { toast.info(msg); return true; }
    return false;
  };
  // ตัวเลือกชุดแม่พิมพ์ (DR die_sets) สำหรับ SearchSelect — die_set_code เป็น join key กับ /die-registry ห้ามพิมพ์เอง (2026-09-07)
  const dieBase = useMemo(() => (dieSets || []).map(d => ({
    id: d.set_code, label: d.set_code, sub: [d.part_no, d.model].filter(Boolean).join(' · '), keywords: `${d.part_no || ''} ${d.model || ''}`,
  })), [dieSets]);
  // 📜 die_set_code ที่เคยบันทึกไว้ (Main npi_tooling_plans) — ชุดที่ /die-registry ยังไม่ลง/รหัสเก่า ยังเลือกซ้ำได้ ไม่ถูกล้างเงียบ
  // (SearchSelect ไม่ allowFree ล้างค่านอกลิสต์เมื่อปิด) · ยังเก็บเป็น text เหมือนเดิม (2026-09-07)
  const dieHist = useColumnHistory(supabase, 'npi_tooling_plans', 'die_set_code', { upper: true });
  const ownerHist = useColumnHistory(supabase, 'npi_tooling_plans', 'owner_name');
  const respHist = useColumnHistory(supabase, 'npi_tooling_steps', 'responsible_name');
  const [planModal, setPlanModal] = useState(null);
  const dieOpts = useMemo(() => appendHistoryOptions(dieBase, { history: dieHist, current: planModal?.die_set_code || '', keyOf: (v) => String(v || '').trim().toUpperCase() }), [dieBase, dieHist, planModal?.die_set_code]);
  // รหัสที่เก็บจริงของ option (history = label · ทะเบียน = id) — ใช้ทั้งตอนหา value ที่เลือกอยู่และตอนเขียนกลับ state
  const dieCodeOf = (o) => (o.history ? o.label : o.id);
  const [stepModal, setStepModal] = useState(null);
  const planFc = useFieldCheck(planModal, PLAN_RULES);
  const stepFc = useFieldCheck(stepModal, STEP_RULES);
  const [saving, setSaving] = useState(false);
  const [sel, setSel] = useState(null);   // แถวที่เลือก: 'p:<id>' แผน · 's:<id>' ขั้นงาน
  const [filterPart, setFilterPart] = useState('');
  const navigate = useNavigate();

  const rows = useMemo(() => tooling.filter(t => !filterPart || t.part_id === filterPart), [tooling, filterPart]);
  /* แกน = เต็มเดือนที่ครอบทุกวันแผน/จริง + วันนี้ (ข้ามปีได้) */
  const axis = useMemo(() => monthRange([...tooling, ...steps].flatMap(r => [r.plan_start, r.plan_end, r.actual_start, r.actual_end]), today), [tooling, steps, today]);
  /* แถวของกราฟแผนงานกลาง: แผน = ข้อหลัก (ค่าของตัวเอง · % = toolingRollup) · ขั้นงาน = ข้อย่อย */
  const gRows = useMemo(() => rows.flatMap((t, i) => {
    const st = steps.filter(s => s.tooling_id === t.id).sort((a, b) => a.seq - b.seq);
    const r = toolingRollup(t, st, today);
    const kind = TOOL_KIND[t.tool_kind] || TOOL_KIND.other;
    return [
      { act_task: `p:${t.id}`, parent_id: null, sort_no: i + 1, title: `${t.tool_name}`, start_date: t.plan_start, end_date: t.plan_end,
        actual_start: t.actual_start, done_on: t.actual_end, progress: r.pct, owner_name: t.owner_name, _light: r.light, _plan: t, _roll: r },
      ...st.map((s, j) => ({ act_task: `s:${s.id}`, parent_id: `p:${t.id}`, sort_no: j + 1, title: s.name, start_date: s.plan_start, end_date: s.plan_end,
        actual_start: s.actual_start, done_on: s.actual_end, progress: s.progress_pct, owner_name: s.responsible_name, note: s.note, _light: stepLight(s, today), _step: s })),
    ];
  }), [rows, steps, today]);
  const statusOf = (g) => ({ tone: LIGHT_TONE[g._light] || 'muted',
    text: g._roll?.delayed ? `${tr('ล่าช้า')} ${g._roll.delayed} ${tr('ขั้น')}` : (LIGHT[g._light] || LIGHT.grey).label });
  const tipRows = (g) => {
    if (g._step) return [[tr('แผน tooling'), tooling.find(t => t.id === g._step.tooling_id)?.tool_name || '—'], [tr('สถานะ'), tr(STEP_STATUS[g._step.status]?.label || '—')]];
    const t = g._plan, p = parts.find(x => x.id === t.part_id), r = g._roll;
    const die = t.die_set_code ? dieSets.find(d => d.set_code === t.die_set_code) : null;
    return [
      [tr('พาร์ท'), p ? `${p.part_no}${p.part_name ? ` · ${p.part_name}` : ''}` : '—'],
      [tr('ชนิด'), tr((TOOL_KIND[t.tool_kind] || TOOL_KIND.other).label)],
      [tr('ผู้ทำ'), `${t.maker_name || '—'} (${t.maker_kind === 'internal' ? tr('ภายใน') : tr('ภายนอก')})`],
      [tr('สถานะแผน'), tr(TOOL_STATUS[t.status]?.label || '—')],
      [tr('ขั้นงาน'), `${r.done}/${r.total}${r.delayed ? ` · ${tr('ล่าช้า')} ${r.delayed}` : ''}`],
      ...(t.die_set_code ? [[tr('Die set'), die ? t.die_set_code : `${t.die_set_code} ${tr('(ไม่พบในทะเบียน)')}`]] : []),
      ...(t.po_no ? [['P/O', t.po_no]] : []),
    ];
  };
  const LEGEND = ['green', 'amber', 'red', 'grey'].map(k => ({ tone: LIGHT_TONE[k], label: LIGHT[k].label }));

  const savePlan = async () => {
    const m = planModal;
    if (!planFc.attempt()) return;
    if (rowBlocked({ part_id: m.part_id })) return;
    if (m.id && rowBlocked(planOf(m.id))) return;
    setSaving(true);
    const row = { part_id: m.part_id, tool_name: m.tool_name.trim(), tool_kind: m.tool_kind, maker_name: m.maker_name?.trim() || null, maker_kind: m.maker_kind,
      po_no: m.po_no?.trim() || null, die_set_code: m.die_set_code?.trim() || null, plan_start: m.plan_start || null, plan_end: m.plan_end || null,
      actual_start: m.actual_start || null, actual_end: m.actual_end || null, status: m.status, owner_name: m.owner_name?.trim() || null, note: m.note?.trim() || null };
    let res;
    if (m.id) res = await supabase.from('npi_tooling_plans').update(row).eq('id', m.id).select().single();
    else res = await supabase.from('npi_tooling_plans').insert(row).select().single();
    if (res.error) { setSaving(false); return toast.error(`${tr("บันทึกไม่สำเร็จ")}: ${res.error.message}`); }
    if (!m.id && m._seedSteps) {
      const st = proposeSteps(stepTemplates, m.tool_kind, m.plan_start || null).map(s => ({ ...s, tooling_id: res.data.id }));
      if (st.length) {
        const { error } = await supabase.from('npi_tooling_steps').insert(st);
        if (error) toast.error(`${tr("สร้างแผนแล้ว แต่เพิ่มขั้นงานจากแม่แบบไม่สำเร็จ")}: ${error.message}`);
        /* เพิ่มขั้นงานสำเร็จ → เติม "วันจบแผน" จากขั้นสุดท้าย ถ้ายังไม่ได้กรอก
           🔴 ต้องอ่าน error (QC audit 06/10) — เดิมทิ้งผล `await` ⇒ ล้มแล้วเงียบ =
           แผน tooling ไม่มีวันจบ ⇒ ไฟสี/สรุป NPI คำนวณจากข้อมูลไม่ครบ ทั้งที่จอบอก "บันทึกแผนแล้ว"
           (branch `if (error)` บรรทัดบนอ่าน error ถูกอยู่แล้ว = ตกหล่นข้างเดียว) */
        else if (!m.plan_end && st[st.length - 1].plan_end) {
          const r = await supabase.from('npi_tooling_plans')
            .update({ plan_end: st[st.length - 1].plan_end }).eq('id', res.data.id);
          if (r.error) toast.error(`${tr("บันทึกแผนแล้ว แต่ตั้งวันจบแผนไม่สำเร็จ")}: ${r.error.message}`);
        }
      } else toast.info(`${tr("ไม่มีแม่แบบขั้นงานของชนิด")} "${TOOL_KIND[m.tool_kind]?.label}" — ${tr("เพิ่มขั้นเองได้")}`);
    }
    setSaving(false);
    toast.success(tr("บันทึกแผนแล้ว")); setPlanModal(null);
    setSel(`p:${res.data.id}`);
    onChanged();
  };
  const delPlan = async (t) => {
    if (rowBlocked(t)) return;
    if (!await askConfirm(`${tr("ลบแผน")} "${t.tool_name}" ${tr("พร้อมขั้นงานทั้งหมด")}?`)) return;
    const { error } = await supabase.from('npi_tooling_plans').delete().eq('id', t.id);
    if (error) return toast.error(error.message);
    setSel(null); onChanged();
  };
  const saveStep = async () => {
    const m = stepModal;
    if (!stepFc.attempt()) return;
    if (rowBlocked(planOf(m.tooling_id), 'ขั้นงานของแผนนี้')) return;
    setSaving(true);
    const pct = Math.max(0, Math.min(100, Number(m.progress_pct) || 0));
    const status = pct >= 100 ? 'completed' : m.status === 'completed' ? 'in_progress' : m.status;
    const row = { name: m.name.trim(), seq: Number(m.seq) || 0, plan_start: m.plan_start || null, plan_end: m.plan_end || null,
      actual_start: m.actual_start || null, actual_end: status === 'completed' ? (m.actual_end || today) : (m.actual_end || null),
      progress_pct: status === 'completed' ? 100 : pct, responsible_name: m.responsible_name?.trim() || null, status, note: m.note?.trim() || null };
    let res;
    if (m.id) res = await supabase.from('npi_tooling_steps').update(row).eq('id', m.id);
    else res = await supabase.from('npi_tooling_steps').insert({ ...row, tooling_id: m.tooling_id });
    setSaving(false);
    if (res.error) return toast.error(res.error.message);
    setStepModal(null); onChanged();
  };
  const delStep = async (s) => {
    if (rowBlocked(planOf(s?.tooling_id), 'ขั้นงานของแผนนี้')) return;
    if (!await askConfirm(`${tr("ลบขั้น")} "${s.name}"?`)) return;
    const { error } = await supabase.from('npi_tooling_steps').delete().eq('id', s.id);
    if (error) return toast.error(error.message);
    setSel(null); onChanged();
  };

  const openPlan = (t) => setPlanModal({ ...t, plan_start: t.plan_start || '', plan_end: t.plan_end || '', actual_start: t.actual_start || '', actual_end: t.actual_end || '', maker_name: t.maker_name || '', po_no: t.po_no || '', die_set_code: t.die_set_code || '', owner_name: t.owner_name || '', note: t.note || '' });
  const openStep = (s) => setStepModal({ ...s, plan_start: s.plan_start || '', plan_end: s.plan_end || '', actual_start: s.actual_start || '', actual_end: s.actual_end || '', responsible_name: s.responsible_name || '', note: s.note || '' });
  const newStep = (t) => {
    const st = steps.filter(s => s.tooling_id === t.id).sort((a, b) => a.seq - b.seq);
    setStepModal({ tooling_id: t.id, name: '', seq: (st[st.length - 1]?.seq || 0) + 10, plan_start: '', plan_end: '', actual_start: '', actual_end: '', progress_pct: 0, responsible_name: '', status: 'not_started', note: '' });
  };
  const cur = gRows.find(g => g.act_task === sel) || null;
  const curPlan = cur ? (cur._plan || tooling.find(t => t.id === cur._step.tooling_id)) : null;
  const curDie = curPlan?.die_set_code ? dieSets.find(d => d.set_code === curPlan.die_set_code) : null;
  const edit = (g) => { if (!canEdit || !g) return; if (g._plan) openPlan(g._plan); else openStep(g._step); };
  const del = () => cur && (cur._plan ? delPlan(cur._plan) : delStep(cur._step));
  const newPlan = () => setPlanModal({ part_id: filterPart || parts[0]?.id || '', tool_name: '', tool_kind: 'die', maker_name: '', maker_kind: 'external', po_no: '', die_set_code: '', plan_start: today, plan_end: '', actual_start: '', actual_end: '', status: 'planned', owner_name: '', note: '', _seedSteps: true });
  /* 🧰 25/12 เลือกแท่งในกราฟแล้วสั่งจาก Tool Bar (UI §6.75) · มือถือ = ปุ่มในการ์ดแบบเดิม */
  const { on: rowBar } = useRowPick([]);
  const noRow = { disabled: !cur, why: 'เลือกแถวก่อน' };
  const byBar = usePageTools(canEdit && rowBar ? [
    { key: 'add', label: 'เพิ่มแผน tooling', onClick: newPlan },
    { key: 'edit', ...noRow, onClick: () => edit(cur) },
    { key: 'delete', label: cur?._step ? 'ลบขั้นงานที่เลือก' : 'ลบแผนที่เลือก (พร้อมขั้นงาน)', ...noRow, onClick: del },
    { key: 'step', label: 'เพิ่มขั้นงาน', glyph: '➕', disabled: !curPlan, why: 'เลือกแผนก่อน', onClick: () => newStep(curPlan) },
  ] : null) && rowBar;

  return (
    <div style={card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 14, fontWeight: 800 }}>{tr('แผนพัฒนาเครื่องมือ (')}{rows.length})</div>
          <select value={filterPart} onChange={e => { setFilterPart(e.target.value); setSel(null); }} style={{ ...inp, width: 'auto', minWidth: 160 }}>
            <option value="">{tr(ALL.part)}</option>{parts.map(p => <option key={p.id} value={p.id}>{tr(p.part_no)}</option>)}
          </select>
          {cur && <span style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('เลือก')}: <b style={{ color: 'var(--text)' }}>{cur.title}</b></span>}
        </div>
        {/* §6.35 ปุ่มตายตัว ≤ 2 + ⋯ · แก้ไข/ลบ ทำกับแถวที่เลือก (ดับเบิลคลิก = แก้ไข) */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {canEdit && !byBar && <button type="button" className="pg-btn primary" onClick={newPlan}>{tr('+ แผน tooling')}</button>}
          {canEdit && !byBar && <button type="button" className="pg-btn" disabled={!cur} title={cur ? undefined : tr('เลือกแถวก่อน')} onClick={() => edit(cur)}>{tr('แก้ไข')}</button>}
          <OverflowMenu items={[
            { key: 'step', label: '+ ขั้นงาน (ในแผนที่เลือก)', onClick: () => curPlan && newStep(curPlan), hidden: !canEdit || byBar, disabled: !curPlan, title: curPlan ? undefined : tr('เลือกแผนก่อน') },
            { key: 'die', label: 'เปิดทะเบียนแม่พิมพ์', badge: curPlan?.die_set_code || null, onClick: () => navigate('/equipment?tab=die&die=registry'), hidden: !curDie },
            { key: 'del', label: cur?._step ? 'ลบขั้นงานที่เลือก' : 'ลบแผนที่เลือก (พร้อมขั้นงาน)', danger: true, hidden: !canEdit || byBar, disabled: !cur, onClick: del },
          ]} />
        </div>
      </div>
      {!parts.length && <div style={{ color: 'var(--muted)', fontSize: 12.5 }}>{tr('เพิ่มพาร์ทในโปรเจคก่อน')}</div>}
      {parts.length > 0 && !rows.length && <div style={{ color: 'var(--muted)', fontSize: 12.5 }}>{tr('ยังไม่มีแผน tooling — กด + แผน tooling (ระบบเสนอขั้นงานตามชนิดให้)')}</div>}

      {rows.length > 0 && (
        <PlanGantt rows={gRows} axis={axis || Number(String(today).slice(0, 4))} today={today} derive={false} defaultClosed
          ownerOf={(g) => g.owner_name || '-'} statusOf={statusOf} tipRows={tipRows} noDateText={tr('ยังไม่มีวันแผน')}
          legend={LEGEND} legendNote={tr('แท่งบน (อ่อน) = แผน · แท่งล่าง (เข้ม) = ทำจริง เริ่มจริง → ส่งมอบ/วันนี้ · แดง = เลยแผน · เส้นแดง = วันนี้ · กด ▸ ดูขั้นงาน')}
          selected={sel} onSelect={setSel} onOpen={canEdit ? edit : undefined} />
      )}

      {planModal && (
        <Modal title={planModal.id ? `${tr("แก้ไขแผน")} ${planModal.tool_name}` : tr("เพิ่มแผน tooling")} onClose={() => setPlanModal(null)} width={680}
          footer={<><button style={ghost} onClick={() => setPlanModal(null)}>{tr('ยกเลิก')}</button><BusyButton bare style={btn()} busy={saving} busyLabel={tr('กำลังบันทึก…')} onClick={savePlan}><><Icon glyph="💾" size="1em" /> {tr('บันทึก')}</></BusyButton></>}>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, alignItems: 'start' }}>
            <Field label={tr('พาร์ท')} fc={planFc} name="part_id"><select style={inp} value={planModal.part_id} onChange={e => setPlanModal({ ...planModal, part_id: e.target.value })}><option value="">—</option>{parts.map(p => <option key={p.id} value={p.id}>{p.part_no} · {p.part_name || ''}</option>)}</select></Field>
            <Field label={tr('ชนิด')}><select style={inp} value={planModal.tool_kind} onChange={e => setPlanModal({ ...planModal, tool_kind: e.target.value })}>{Object.entries(TOOL_KIND).map(([k, m]) => <option key={k} value={k}>{tr(m.label)}</option>)}</select></Field>
            <Field label={tr('ชื่อเครื่องมือ')} fc={planFc} name="tool_name" span={2}><input style={inp} value={planModal.tool_name} onChange={e => setPlanModal({ ...planModal, tool_name: e.target.value })} placeholder="OP10 DRAW DIE / CHECKING FIXTURE RH" /></Field>
            {/* 2026-09-08: maker_name เก็บชื่อ text เหมือนเดิม (npi_* อยู่ Main · suppliers อยู่ DR — คนละ project ผูก FK ไม่ได้) */}
            <Field label={tr('ผู้ทำ (maker)')} hint={tr('เลือกจากทะเบียน supplier (/products แท็บ) — พิมพ์เองได้พร้อมป้าย')}><SupplierSelect value={planModal.maker_name || ''} kinds={['tooling', 'internal']} onChange={r => setPlanModal({ ...planModal, maker_name: r.supplier })} inputStyle={inp} /></Field>
            <Field label={tr('ทำที่')}><select style={inp} value={planModal.maker_kind} onChange={e => setPlanModal({ ...planModal, maker_kind: e.target.value })}><option value="external">{tr('ภายนอก')}</option><option value="internal">{tr('ภายใน (JIG/DIE shop)')}</option></select></Field>
            <Field label="P/O"><input style={inp} value={planModal.po_no} onChange={e => setPlanModal({ ...planModal, po_no: e.target.value })} /></Field>
            <Field label={tr('สถานะ')}><MetaSelect value={planModal.status} onChange={v => setPlanModal({ ...planModal, status: v })} meta={TOOL_STATUS} /></Field>
            <Field label={tr('แผนเริ่ม')}><input type="date" style={inp} value={planModal.plan_start} onChange={e => setPlanModal({ ...planModal, plan_start: e.target.value })} /></Field>
            <Field label={tr('แผนส่งมอบ')} hint={tr('เว้นว่าง = ใช้วันจบขั้นสุดท้าย')}><input type="date" style={inp} value={planModal.plan_end} onChange={e => setPlanModal({ ...planModal, plan_end: e.target.value })} /></Field>
            <Field label={tr('เริ่มจริง')}><input type="date" style={inp} value={planModal.actual_start} onChange={e => setPlanModal({ ...planModal, actual_start: e.target.value })} /></Field>
            <Field label={tr('ส่งมอบจริง')}><input type="date" style={inp} value={planModal.actual_end} onChange={e => setPlanModal({ ...planModal, actual_end: e.target.value })} /></Field>
            <Field label={tr('ผูกชุดแม่พิมพ์ (die_sets) หลัง transfer')} hint={tr('ทะเบียนที่ /die-registry')}>
              <SearchSelect value={dieOpts.find(o => dieCodeOf(o) === planModal.die_set_code)?.id || ''} text={planModal.die_set_code || ''}
                options={dieOpts} placeholder={tr('ค้น set_code / part / model…')} emptyText={tr('ไม่พบชุดแม่พิมพ์ — ลงทะเบียนที่ /die-registry ก่อน')}
                inputStyle={{ fontFamily: 'monospace' }}
                onChange={({ text, opt }) => setPlanModal({ ...planModal, die_set_code: opt ? dieCodeOf(opt) : text })} />
            </Field>
            {/* ผู้รับผิดชอบ = user ระบบ → PersonSelect แทน datalist npi-users (2026-09-07) */}
            <Field label={tr('ผู้รับผิดชอบ')}><PersonSelect value={planModal.owner_name || ''} history={ownerHist} onChange={r => setPlanModal({ ...planModal, owner_name: r.name })} /></Field>
            <Field label={tr('หมายเหตุ')} span={2}><input style={inp} value={planModal.note} onChange={e => setPlanModal({ ...planModal, note: e.target.value })} /></Field>
          </div>
          {!planModal.id && (
            <label style={{ fontSize: 12.5, display: 'flex', gap: 6, alignItems: 'center', marginTop: 10 }}>
              <input type="checkbox" checked={!!planModal._seedSteps} onChange={e => setPlanModal({ ...planModal, _seedSteps: e.target.checked })} />
              {tr("สร้างขั้นงานจากแม่แบบชนิด")} "{tr(TOOL_KIND[planModal.tool_kind]?.label)}" ({stepTemplates.filter(s => s.tool_kind === planModal.tool_kind).length} {tr('ขั้น · วันแผนต่อเนื่องจากวันเริ่ม — แก้ทีหลังได้)')}
            </label>
          )}
        </Modal>
      )}

      {stepModal && (
        <Modal title={stepModal.id ? `${tr("ขั้น")} ${stepModal.name}` : tr("เพิ่มขั้นงาน")} onClose={() => setStepModal(null)} width={600}
          footer={<><button style={ghost} onClick={() => setStepModal(null)}>{tr('ยกเลิก')}</button><BusyButton bare style={btn()} busy={saving} onClick={saveStep}>{tr('บันทึก')}</BusyButton></>}>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, alignItems: 'start' }}>
            <Field label={tr('ชื่อขั้นงาน')} fc={stepFc} name="name" span={2}><input style={inp} value={stepModal.name} onChange={e => setStepModal({ ...stepModal, name: e.target.value })} /></Field>
            <Field label={tr('ลำดับ')}><input type="number" style={inp} value={stepModal.seq} onChange={e => setStepModal({ ...stepModal, seq: e.target.value })} /></Field>
            <Field label={tr('ความคืบหน้า %')} hint={tr('100 = เสร็จ')}><input type="number" min={0} max={100} style={inp} value={stepModal.progress_pct} onChange={e => setStepModal({ ...stepModal, progress_pct: e.target.value })} /></Field>
            <Field label={tr('แผนเริ่ม')}><input type="date" style={inp} value={stepModal.plan_start} onChange={e => setStepModal({ ...stepModal, plan_start: e.target.value })} /></Field>
            <Field label={tr('แผนจบ')}><input type="date" style={inp} value={stepModal.plan_end} onChange={e => setStepModal({ ...stepModal, plan_end: e.target.value })} /></Field>
            <Field label={tr('เริ่มจริง')}><input type="date" style={inp} value={stepModal.actual_start} onChange={e => setStepModal({ ...stepModal, actual_start: e.target.value })} /></Field>
            <Field label={tr('จบจริง')}><input type="date" style={inp} value={stepModal.actual_end} onChange={e => setStepModal({ ...stepModal, actual_end: e.target.value })} /></Field>
            <Field label={tr('สถานะ')}><MetaSelect value={stepModal.status} onChange={v => setStepModal({ ...stepModal, status: v, progress_pct: v === 'completed' ? 100 : stepModal.progress_pct })} meta={STEP_STATUS} /></Field>
            <Field label={tr('ผู้รับผิดชอบ')}><PersonSelect value={stepModal.responsible_name || ''} history={respHist} onChange={r => setStepModal({ ...stepModal, responsible_name: r.name })} /></Field>
            <Field label={tr('หมายเหตุ')} span={2}><input style={inp} value={stepModal.note} onChange={e => setStepModal({ ...stepModal, note: e.target.value })} /></Field>
          </div>
        </Modal>
      )}
    </div>
  );
}
