/* ══ 🧩 ออกแบบใบงาน e-Workflow — /workflow-designer (2026-11-13 · เฟส 1) ══════════════════════
   📄 docs/E-WORKFLOW-DESIGN.md §9.4 · docs/modules/e-workflow.md
   แท็บ: ใบงานทั้งหมด (list) · แก้ไข (edit) · รอเผยแพร่ (review — admin)
   ขั้นตอน: Key User (flag แอดมินหน่วยงาน · คีย์ wf:design) ร่าง → "ส่งขอเผยแพร่" → admin (wf:publish) กดเผยแพร่/ส่งกลับ
   🔴 แก้ได้เฉพาะใบของส่วนงานบ้านตัวเอง (ตัดสินฝั่ง DB `wf_can_own`) · เวอร์ชันที่เผยแพร่แล้วแก้ไม่ได้ (แก้ = เวอร์ชันใหม่)
   🔴 บันทึกทุกอย่างผ่าน RPC (wf_save_draft / wf_request_publish / wf_review_publish / wf_set_def_status)
   🔀 07/12 เคยฝังเป็นแท็บใน /workflows → 08/12 (user เลือกข้อ 2 "แยก 2 เมนู") กลับเป็นหน้าของตัวเองในหมวดตั้งค่า
      + แท็บ "ออกแบบแดชบอร์ด" (`dash` · WfDashboardTab mode="design" · คีย์ wf:dash_design) — ตัวจัดหน้าแดชบอร์ดมีที่นี่ที่เดียว
      แท็บใบงาน (list/edit/review) โผล่ตามสิทธิ์ออกแบบใบงาน · แท็บแดชบอร์ดโผล่ตาม wf:dash_design (คนละสิทธิ์กัน)
      · `embedded` ไม่มีผู้เรียกแล้ว (คงไว้ไม่ให้พังลิงก์/ของเก่า)
   ═══════════════════════════════════════════════════════════════════════════════════════════ */
import { useContext, useEffect, useMemo, useState } from 'react';
import SortTable from '../components/SortTable';
import WfDashboardTab from '../components/WfDashboardTab';
import { supabase } from '../supabaseClient';
import { UserContext } from '../App';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import StepFlow from '../components/StepFlow';
import PersonSelect from '../components/PersonSelect';
import SearchSelect from '../components/SearchSelect';
import Segmented from '../components/Segmented';
import WfFormFields from '../components/WfFormFields';
/* <SearchSelect> ส่ง id ว่างทันทีที่เริ่มพิมพ์ (ยังไม่เลือก) ⇒ ห้ามเขียนทับค่าเดิมระหว่างพิมพ์ ·
   ลบช่องจนว่าง = ตั้งใจล้าง (เท่าตัวเลือก "— เลือก —" เดิม) · 23/12 รับช่วงจาก gemini */
const INSTANCE_UNIT_LABEL = 'ส่วนงานของผู้เปิดใบ';   // แปลที่จุดวาด (ด่าน i18n-map-label-at-declaration)
const pickOnly = (fn) => ({ id, text }) => { if (!id && String(text || '').trim()) return; fn(id || ''); };
import WfFormBuilder from '../components/WfFormBuilder';   // 🧲 ลากวางออกแบบฟอร์ม · 03/12
import WfFlowBuilder from '../components/WfFlowBuilder';   // 🔀 ผังขั้นลากวาง + แยกทาง · 03/12
import { WarnBar, btn, ghost, card, inp, thSt, tdSt, Field } from '../components/NpiUi';
import { toast } from '../components/Toast';
import useTabParam, { useMergeParams } from '../utils/useTabParam';
import { hasPermission } from '../utils/permissions';
import { checkWrite } from '../utils/dbWrite';
import { notifyEvent } from '../utils/notifyEvent';
import { useOrgSections } from '../utils/useOrgSections';
import { ROLE_OPTIONS, roleLabel } from '../utils/roleMeta';
import { STEP_KINDS, ASSIGNEE_RULES, APPROVER_PRESETS, presetOf, stepKindWarning, validateDefDetailed, nextKey, autoDefKey, dedupeFieldKeys, TEMPLATE_4M, isRecordFlow } from '../utils/wfSchema';
import CollapseCard from '../components/CollapseCard';
import { wfFlow } from '../utils/wfFlow';
import { BOUND_SUBJECTS, PERIODS } from '../utils/wfBound';   // 🔗 ใบรอบเอกสาร (โหมดผูกเอกสาร · 25/11)
import { useSearchParams } from 'react-router-dom';
import { tr } from '../utils/i18n';
import { askConfirm } from '../utils/askConfirm';
import useProductionLines from '../utils/useProductionLines';
import useIsMobile from '../utils/useIsMobile';
import { productionUnits } from '../utils/unitKind';
import Icon from '../components/Icon';
import BusyButton from '../components/BusyButton';
import { useFieldCheck } from '../components/Field';

const REVIEW_RULES = { note: { required: true, step: true, msg: 'ส่งกลับต้องใส่เหตุผล' } };   // บังคับเฉพาะปุ่ม "ส่งกลับ"

export const DESIGN_TABS = [
  { key: 'list', label: 'ใบงานทั้งหมด' },
  { key: 'edit', label: '✎ ออกแบบ' },
  { key: 'review', label: 'รอเผยแพร่' },
];
const VSTATUS = { draft: 'ร่าง', pending_publish: 'รอ admin เผยแพร่', published: 'เผยแพร่แล้ว' };
const DSTATUS = { draft: 'ยังไม่เคยเผยแพร่', active: 'ใช้งาน', retired: 'เลิกใช้' };
const EMPTY = { defId: null, key: '', name: '', description: '', ownerSection: '', numberPrefix: '', fields: [], steps: [], startRoles: [], onReturn: 'first', binding: null };

function fire(res) {
  for (const n of res?.notify || []) {
    const users = (n.users || []).filter(Boolean);
    if (users.length) notifyEvent({ event: n.event, lines: [n.text], extra_user_ids: users.slice(0, 20) });
  }
}

const TABS = DESIGN_TABS;
const DASH_TAB = { key: 'dash', label: 'ออกแบบแดชบอร์ด' };

/** `embedded` = ฝังเป็นแท็บใน /workflows (หน้าแม่วาดหัวเพจ/แถบแท็บ/ปุ่ม "+ ใบงานใหม่") · `onPending(n)` = จำนวนรอเผยแพร่ให้หน้าแม่ติดป้ายแท็บ */
export default function WorkflowDesigner({ embedded = false, onPending } = {}) {
  const { role, section } = useContext(UserContext);
  const canDesign = hasPermission('wf:design', role);
  const canPublish = hasPermission('wf:publish', role);
  /* แท็บใบงาน = สิทธิ์ฝั่งใบงาน (ตรงกับ canAccessPage เดิมก่อน 08/12) · แท็บแดชบอร์ด = wf:dash_design */
  const canWfTabs = hasPermission('page:/workflow-designer', role) || canDesign || canPublish;
  const canDash = hasPermission('wf:dash_design', role);
  const tabKeys = [...(canWfTabs ? TABS.filter(t => t.key !== 'review' || canPublish).map(t => t.key) : []), ...(canDash ? [DASH_TAB.key] : [])];
  const [tab, setTab] = useTabParam(tabKeys, tabKeys[0] || 'list');
  const [me, setMe] = useState(null);
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setMe(data?.session?.user?.id || null); });
    return () => { alive = false; };
  }, []);
  const isMobile = useIsMobile();   // 📱 แท็บออกแบบ (ลากวาง) ใช้บนคอมเท่านั้น · 04/12 คำสั่ง user
  const [params] = useSearchParams();
  const merge = useMergeParams();
  const defParam = params.get('def') || '';
  const [defs, setDefs] = useState([]);
  const [vers, setVers] = useState([]);
  const [loadErr, setLoadErr] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([
      supabase.from('wf_defs').select('id, key, name, description, owner_section, number_prefix, status, current_version_id, updated_at').order('name'),
      supabase.from('wf_versions').select('id, def_id, version_no, status, form_schema, flow_schema, start_roles, review_note, submitted_at').order('version_no', { ascending: false }),
    ]).then(([d, v]) => {
      if (!alive) return;
      const e = d.error || v.error;
      setLoadErr(e ? `${tr("โหลดใบงานไม่สำเร็จ")}: ${e.message}` : '');
      setDefs(d.data || []); setVers(v.data || []);
    });
    return () => { alive = false; };
  }, [reload]);

  const latestOf = useMemo(() => {
    const m = {};
    for (const v of vers) if (!m[v.def_id]) m[v.def_id] = v;
    return m;
  }, [vers]);
  const pending = vers.filter(v => v.status === 'pending_publish');
  const tabs = [...TABS, DASH_TAB].filter(t => tabKeys.includes(t.key)).map(t => (t.key === 'review' && pending.length ? { ...t, label: `${tr(t.label)} (${pending.length})` } : t));
  const openDef = (id) => { merge({ tab: 'edit', def: id || null }); };
  const refresh = () => setReload(x => x + 1);
  const pendingN = canPublish ? pending.length : 0;
  useEffect(() => { onPending?.(pendingN); }, [onPending, pendingN]);

  const body = (
    <>
      {loadErr && <WarnBar>{loadErr}</WarnBar>}
      {!canDesign && tab !== 'dash' && <WarnBar color="var(--amber)">{tr('คุณดูได้อย่างเดียว — การออกแบบใบงานต้องมีสิทธิ์ wf:design (admin หรือ Key User = แอดมินหน่วยงาน)')}</WarnBar>}

      {tab === 'list' && (
        <div className="table-sticky" style={{ ...card, padding: 0, overflowX: 'auto' }}>
          {!defs.length ? <div style={{ padding: 14, fontSize: 13, color: 'var(--muted)' }}>{tr('ยังไม่มีใบงาน — กด "+ ใบงานใหม่"')}</div> : (
            <SortTable className="rec-list" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 640 }}>
              <thead><tr style={{ background: 'var(--core-head, var(--bg3))' }}><th style={thSt}>{tr('ใบงาน')}</th><th style={thSt}>{tr('รหัส')}</th><th style={thSt}>{tr('เจ้าของ')}</th><th style={thSt}>{tr('สถานะ')}</th><th style={thSt}>{tr('เวอร์ชันล่าสุด')}</th></tr></thead>
              <tbody>{defs.map(d => {
                const lv = latestOf[d.id];
                return (
                  <tr key={d.id} onClick={() => openDef(d.id)} style={{ cursor: 'pointer' }}>
                    <td style={{ ...tdSt, fontWeight: 800, color: 'var(--text)' }}>{d.name}</td>
                    <td style={tdSt}>{d.key}</td><td style={tdSt}>{d.owner_section}</td>
                    <td style={tdSt}>{tr(DSTATUS[d.status] || d.status)}</td>
                    <td style={tdSt}>{lv ? `v${lv.version_no} · ${tr(VSTATUS[lv.status] || lv.status)}` : '—'}{lv?.review_note && lv.status === 'draft' ? ` · ↩ ${lv.review_note}` : ''}</td>
                  </tr>
                );
              })}</tbody>
            </SortTable>
          )}
        </div>
      )}

      {tab === 'edit' && isMobile && (
        <div style={{ ...card, textAlign: 'center', padding: '28px 16px' }}>
          <div style={{ fontSize: 32 }}><Icon glyph="🖥️" size="1em" /></div>
          <div style={{ fontSize: 15, fontWeight: 800, marginTop: 8 }}>{tr('ฟีเจอร์นี้ไม่รองรับมือถือ')}</div>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 6 }}>{tr('กรุณาเปิดใช้งานบนคอมพิวเตอร์')}</div>
        </div>
      )}

      {tab === 'edit' && !isMobile && <Editor key={`${defParam || 'new'}:${latestOf[defParam]?.id || (defs.length ? "x" : "")}`} def={defs.find(d => d.id === defParam) || null} latest={latestOf[defParam] || null}
        canDesign={canDesign} canPublish={canPublish} mySection={section} onSaved={(id) => { refresh(); if (id && id !== defParam) merge({ def: id }); }} />}

      {tab === 'dash' && canDash && <WfDashboardTab me={me} mode="design" />}

      {tab === 'review' && canPublish && (
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          {!pending.length && <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{tr('ไม่มีใบงานรอเผยแพร่')}</div>}
          {pending.map(v => <ReviewCard key={v.id} v={v} def={defs.find(d => d.id === v.def_id)} onDone={refresh} />)}
        </div>
      )}
    </>
  );
  if (embedded) return body;

  return (
    <Page>
      <PageHeader title={tr('ออกแบบ e-Workflow')}
        tabs={tabs} tab={tab} onTab={(k) => merge({ tab: k, def: k === 'edit' ? defParam || null : null })}
        tools={[
          { key: 'refresh', onClick: refresh },
          ...(canDesign && tab !== 'dash' ? [{ key: 'add', label: 'ใบงานใหม่', onClick: () => openDef(null) }] : []),
        ]} />
      {body}
    </Page>
  );
}

/* ══ ✎ Editor — จัดใหม่ 30/11 (user "ใช้งานยาก เข้าใจยาก ต้องแกะเอง" → "ทำทุกข้อเลย")
   ลำดับ: ① ชื่อใบ → ② ช่องกรอก → ③ ผู้อนุมัติ → ④ ใครเปิดได้ + ตรวจก่อนส่ง · ⚙️ ตั้งค่าขั้นสูง (รหัส/เลขที่/ผูกเอกสาร) พับไว้
   · รหัสใบ/รหัสช่อง ระบบตั้งเอง (autoDefKey · nextKey · dedupeFieldKeys) — แก้ได้ในตั้งค่าขั้นสูงเท่านั้น
   · ผู้อนุมัติเลือกจาก APPROVER_PRESETS (ภาษาคน) — ค่าที่เก็บยังเป็น assignee เดิม · กำหนดเอง = สิทธิ์ + ส่วนงานแบบเดิม
   · ทุกขั้นพรีวิว "ส่งถึงใคร กี่คน" จาก RPC wf_preview_step (ตรรกะเดียวกับ wf_resolve) · ข้อผิดพลาดขึ้นใต้ส่วนที่ผิด
   📄 docs/modules/e-workflow.md §ปรับหน้าออกแบบ 30/11 */
function Editor({ def, latest, canDesign, canPublish, mySection, onSaved }) {
  const sections = useOrgSections();
  const published = !!def?.current_version_id;
  const [s, setS] = useState(() => {
    if (def && latest) {
      const raw = latest.form_schema?.fields || [];
      const fx = !published && latest.status !== 'published' ? dedupeFieldKeys(raw) : { fields: raw, changed: 0 };
      return {
        defId: def.id, key: def.key, name: def.name, description: def.description || '', ownerSection: def.owner_section,
        numberPrefix: def.number_prefix || '', fields: fx.fields, steps: latest.flow_schema?.steps || [],
        startRoles: latest.start_roles || [], onReturn: latest.flow_schema?.onReturn || 'first', binding: latest.flow_schema?.binding || null,
        record: latest.flow_schema?.record || null,   // 🔗 ใบงานระบบผูกตัวเอกสาร (4M · 30/11) — ปรับได้เฉพาะผู้อนุมัติ
        fixedKeys: fx.changed,
      };
    }
    return { ...EMPTY, key: autoDefKey(), numberPrefix: 'WF', ownerSection: mySection || '', fixedKeys: 0 };
  });
  const [perms, setPerms] = useState([]);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState({});
  useEffect(() => {
    let alive = true;
    supabase.from('permission_catalog').select('resource, action, label').order('sort').then(({ data, error }) => {
      if (!alive) return;
      if (error) toast.error(`${tr("โหลดรายการสิทธิ์ไม่สำเร็จ")}: ${error.message}`);
      setPerms((data || []).filter(p => p.resource !== 'page' && p.resource !== 'wf').map(p => ({ key: `${p.resource}:${p.action}`, label: p.label })));
    });
    return () => { alive = false; };
  }, []);

  const locked = latest?.status === 'pending_publish';
  const readOnly = !canDesign || locked;
  const record = isRecordFlow(s);
  const [sampleSec, setSampleSec] = useState('');   // ใบ 4M: ส่วนงานตัวอย่างของพรีวิว "ส่งถึงใคร" (ผู้อนุมัติขึ้นกับไลน์ของใบ ไม่ใช่ส่วนงานเจ้าของ)
  const detailed = validateDefDetailed({ key: s.key, name: s.name, ownerSection: s.ownerSection, form: { fields: s.fields }, flow: { steps: s.steps, binding: s.binding, record: s.record }, startRoles: s.startRoles });
  const errs = detailed.map(e => e.msg);
  const errsAt = (where, i = null) => detailed.filter(e => e.where === where && (i == null ? e.i == null : e.i === i)).map(e => e.msg);
  const sectionHasErr = (w) => detailed.some(e => e.where === w);
  const up = (patch) => setS(x => ({ ...x, ...patch }));
  const setStep = (i, patch) => up({ steps: s.steps.map((f, j) => (j === i ? { ...f, ...patch } : f)) });
  const payload = () => ({
    def_id: s.defId, key: s.key.trim(), name: s.name, description: s.description, owner_section: s.ownerSection, number_prefix: s.numberPrefix,
    form_schema: { fields: s.fields }, flow_schema: { steps: s.steps, onReturn: s.onReturn, ...(s.binding ? { binding: s.binding } : {}), ...(s.record ? { record: s.record } : {}) }, start_roles: s.startRoles,
  });
  const save = async () => {
    setBusy(true);
    const res = await supabase.rpc('wf_save_draft', { p: payload() });
    setBusy(false);
    if (!checkWrite(res, tr("บันทึกร่าง"))) return null;
    toast.success(tr('บันทึกร่างแล้ว'));
    up({ defId: res.data.def_id });
    onSaved(res.data.def_id);
    return res.data;
  };
  const requestPublish = async () => {
    if (errs.length) { toast.error(errs[0]); return; }
    const saved = await save();
    if (!saved) return;
    setBusy(true);
    const res = await supabase.rpc('wf_request_publish', { p_version: saved.version_id });
    setBusy(false);
    if (!checkWrite(res, tr("ส่งขอเผยแพร่"))) return;
    fire(res.data);
    toast.success(tr('ส่งขอเผยแพร่แล้ว — รอ admin'));
    onSaved(saved.def_id);
  };
  const setDefStatus = async (st) => {
    setBusy(true);
    const res = await supabase.rpc('wf_set_def_status', { p_def: def.id, p_status: st });
    setBusy(false);
    if (checkWrite(res, st === 'retired' ? tr("เลิกใช้ใบงาน") : tr("เปิดใช้ใบงาน"))) { toast.success(tr('บันทึกแล้ว')); onSaved(def.id); }
  };
  const previewFlow = wfFlow({ status: 'in_progress', current_step: 0 }, { steps: s.steps });
  /* แถบ 4 ขั้นด้านบน — ขั้นที่ยังมีข้อผิด = "กำลังทำ" · ผ่านแล้ว = ✓ (ของกลาง StepFlow · ไม่ใช่ pattern ใหม่) */
  const parts = record ? [
    { label: 'ชื่อใบงาน', ok: !sectionHasErr('info') },
    { label: 'ผู้อนุมัติ', ok: !sectionHasErr('step') },
  ] : [
    { label: 'ชื่อใบงาน', ok: !sectionHasErr('info') },
    { label: 'ช่องกรอก', ok: !sectionHasErr('field') },
    { label: 'ผู้อนุมัติ', ok: !sectionHasErr('step') },
    { label: 'ใครเปิดได้ · ส่ง', ok: !sectionHasErr('roles') && !sectionHasErr('binding') && !sectionHasErr('advanced') },
  ];
  const firstOpen = parts.findIndex(p => !p.ok);
  const guide = parts.map((p, i) => ({ n: i + 1, label: p.label, state: p.ok ? 'done' : i === firstOpen ? 'current' : 'todo' }));
  const errList = (list) => list.length ? <div style={{ marginTop: 6 }}>{list.map(m => <div key={m} style={{ fontSize: 12, color: 'var(--red)' }}>⚠ {m}</div>)}</div> : null;
  const hint = (txt) => <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>{txt}</div>;

  /* ✎ ตัวแก้ขั้นที่ i (ชื่อ · ใครทำ · อนุมัติ/รับทราบ · พรีวิวผู้รับ) — วาดในแผงตั้งค่าของผังขั้น (WfFlowBuilder · 03/12) */
  const stepEditor = (i) => {
    const st = s.steps[i];
    if (!st) return null;
    const a = st.assignee || {};
    const setA = (patch) => setStep(i, { assignee: { ...a, ...patch } });
    const preset = presetOf(a);
    const kindMeta = STEP_KINDS.find(k => k.kind === (st.kind || 'approve'));
    const kw = stepKindWarning(st);
    return (
      <div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(190px, 100%), 1fr))', gap: 8, alignItems: 'end' }}>
          <Field label={`${tr('ขั้นที่')} ${i + 1} · ${tr('ชื่อขั้น')}`}><input value={st.label || ''} disabled={readOnly} placeholder={tr('เช่น หัวหน้างานอนุมัติ')} onChange={e => setStep(i, { label: e.target.value })} style={inp} /></Field>
          <Field label={tr('ใครทำขั้นนี้')}>
            <SearchSelect value={preset} disabled={readOnly} placeholder={tr('— เลือก —')} inputStyle={inp}
              options={APPROVER_PRESETS.filter(p => (record ? p.id !== 'creator' && (!p.recordOnly || s.record === 'four_m') : !p.recordOnly) || p.id === preset).map(p => ({ id: p.id, label: tr(p.label) }))}
              onChange={pickOnly((id) => {
                const p = APPROVER_PRESETS.find(x => x.id === id);
                if (!p) return setStep(i, { assignee: {} });
                const byLine = !!s.binding || s.record === 'four_m';
                if (p.custom) return setStep(i, { assignee: { rule: byLine ? 'perm_in_line' : 'perm_in_unit', unit: byLine ? undefined : 'instance', match: byLine ? (record ? 'scope' : 'line') : undefined } });
                setStep(i, { assignee: { ...p.assignee }, ...(p.id === 'creator' ? { kind: 'ack' } : {}) });
              })} /></Field>
          <Field label={tr('ผู้รับทำอะไรได้')}>
            <SearchSelect value={st.kind || 'approve'} disabled={readOnly || record} inputStyle={inp}
              options={STEP_KINDS.map(k => ({ id: k.kind, label: tr(k.label) }))}
              onChange={({ id }) => { if (id) setStep(i, { kind: id }); }} /></Field>
          {/* ⏰ SLA ต่อขั้น (23/12) — DB คิดกำหนดเสร็จเองตอนเปิดงาน (trigger trg_wf_tasks_sla) · ว่าง = ไม่มีกำหนด
              ใบระบบ (record) ปรับได้เฉพาะผู้อนุมัติ ⇒ ล็อกเหมือนช่อง "ผู้รับทำอะไรได้" */}
          <Field label={tr('SLA (ชั่วโมงทำงาน)')} hint={tr('ว่าง = ไม่มีกำหนด · นับ 08:00–17:30 ข้ามวันหยุด · เตือนที่ 75% · เกินกำหนดแจ้งหัวหน้า')}>
            <input type="number" min="0.5" step="0.5" inputMode="decimal" value={st.sla?.hours ?? ''} disabled={readOnly || record}
              placeholder={tr('เช่น 8')} style={inp}
              onChange={e => { const n = Number(e.target.value); setStep(i, { sla: e.target.value !== '' && n > 0 ? { hours: n } : undefined }); }} /></Field>
          {preset === 'person' && <Field label={tr('คน')}>
            <PersonSelect value={a.profile_name || ''} allowFree={false} disabled={readOnly} onChange={(p) => setA({ profile_id: p?.uid || null, profile_name: p?.name || '' })} /></Field>}
        </div>
        {preset === 'custom' && (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(190px, 100%), 1fr))', gap: 8, alignItems: 'end', marginTop: 8, padding: 8, borderRadius: 8, background: 'var(--bg2)' }}>
            <Field label={tr('สิทธิ์ที่ผู้อนุมัติต้องมี')}>
              <SearchSelect value={a.perm || ''} disabled={readOnly} placeholder={tr('— เลือก —')} inputStyle={inp}
                options={[...new Set([a.perm, ...perms.map(p => p.key)].filter(Boolean))].map(k => ({ id: k, label: perms.find(p => p.key === k)?.label || k }))}
                onChange={pickOnly((id) => setA({ perm: id }))} /></Field>
            {a.rule === 'perm_in_line' ? (
              <Field label={tr('จับคนจาก')}>
                <SearchSelect value={a.match || 'line'} disabled={readOnly} inputStyle={inp}
                  options={[
                    ['scope', 'คนที่ผูกไลน์นี้/ไลน์แม่ + หัวหน้าระดับส่วนงาน'],
                    ['line', 'คนที่ผูกไลน์นี้/ไลน์แม่ (ไม่เจอ = ทั้งส่วนงาน)'],
                    ['section', 'ทุกคนในส่วนงานของไลน์'],
                  ].map(([id, th]) => ({ id, label: tr(th) }))}
                  onChange={({ id }) => { if (id) setA({ match: id }); }} /></Field>
            ) : a.rule === 'perm_in_unit' ? (
              <Field label={tr('ในส่วนงาน')}>
                <SearchSelect value={a.unit || 'instance'} disabled={readOnly} inputStyle={inp}
                  options={[
                    { id: 'instance', label: tr(INSTANCE_UNIT_LABEL) },
                    ...[...new Set([a.unit !== 'instance' ? a.unit : null, ...sections].filter(Boolean))].map(x => ({ id: x, label: x })),
                  ]}
                  onChange={({ id }) => { if (id) setA({ unit: id }); }} /></Field>
            ) : a.rule === 'creator_head' ? (
              <Field label={tr('หัวหน้าชั้นที่')}>
                <Segmented size="sm" value={String(a.levels || 1)}
                  onChange={v => { if (!readOnly) setA({ levels: Number(v) }); }}
                  options={[1, 2, 3].map(n => ({ value: String(n), label: String(n), disabled: readOnly }))} /></Field>
            ) : null}
          </div>
        )}
        <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
          {tr(kindMeta?.hint || '')}{preset && preset !== 'custom' && APPROVER_PRESETS.find(p => p.id === preset)?.hint ? ` · ${tr(APPROVER_PRESETS.find(p => p.id === preset).hint)}` : ''}
        </div>
        {kw && <div style={{ fontSize: 12, color: 'var(--amber)', marginTop: 4 }}>⚠ {tr(kw)}</div>}
        {st.skip_if && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 4 }}>↷ {tr('ข้ามขั้นนี้เมื่อใบไม่ต้องผ่าน QA')}</div>}
        <StepPreview step={st} section={s.record === 'four_m' ? sampleSec : s.ownerSection} />
        {errList(errsAt('step', i))}
      </div>
    );
  };

  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {locked && <WarnBar color="var(--amber)">{tr('เวอร์ชันนี้รอ admin เผยแพร่ — แก้ไม่ได้จนกว่าจะได้ผล')}</WarnBar>}
      {latest?.status === 'draft' && latest?.review_note && <WarnBar color="var(--amber)">↩ {tr('admin ส่งกลับ')}: {latest.review_note}</WarnBar>}
      {published && latest?.status === 'published' && !readOnly && <WarnBar color="var(--accent)">{tr('ใบนี้เผยแพร่แล้ว — บันทึกครั้งถัดไปจะเป็นเวอร์ชันใหม่ (ใบที่เปิดไปแล้วยังเดินตามเวอร์ชันเดิม)')}</WarnBar>}
      {s.fixedKeys > 0 && !readOnly && <WarnBar color="var(--accent)">{tr('ระบบตั้งรหัสช่องที่ซ้ำกันให้ใหม่')} {s.fixedKeys} {tr('ช่อง — กด "บันทึกร่าง" เพื่อเก็บ')}</WarnBar>}

      <div style={card}><StepFlow steps={guide}
        waiting={firstOpen >= 0 ? `${tr('กรอกส่วน')} "${tr(parts[firstOpen].label)}" ${tr('ให้ครบ (ดู ⚠ ในส่วนนั้น)')}` : tr('คุณ — กด "ส่งขอเผยแพร่" ด้านล่าง')} /></div>

      {s.record === 'four_m' && <RecordRolloutCard canPublish={canPublish} sampleSec={sampleSec} onSample={setSampleSec} />}

      {!s.defId && !readOnly && (
        <div style={{ ...card, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={{ fontSize: 13 }}>{tr('เริ่มจากแม่แบบ:')}</span>
          <button type="button" style={ghost} onClick={() => up({ name: tr(TEMPLATE_4M.name), fields: TEMPLATE_4M.form.fields, steps: TEMPLATE_4M.flow.steps, onReturn: TEMPLATE_4M.flow.onReturn, startRoles: TEMPLATE_4M.startRoles })}>
            {<><Icon glyph="🧪" size="1em" /> {tr('4M Change (ทดลอง)')}</>}
          </button>
          <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ใบทดลองในตัวสร้าง — ไม่ใช่ใบ 4M จริงที่หน้า /report')}</span>
        </div>
      )}

      <div style={card}>
        <div style={{ fontWeight: 800, marginBottom: 4 }}>① {tr('ชื่อใบงาน')}</div>
        {hint(tr('ตั้งชื่อให้คนเปิดใบเข้าใจว่าใบนี้ใช้ทำอะไร · ส่วนงานเจ้าของ = ส่วนงานที่ดูแลแบบฟอร์มนี้'))}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))', gap: 10 }}>
          <Field label={tr('ชื่อใบงาน')} required><input value={s.name} disabled={readOnly} placeholder={tr('เช่น ใบขอเข้าทำ PM เครื่องจักร')} onChange={e => up({ name: e.target.value })} style={inp} /></Field>
          <Field label={tr('ส่วนงานเจ้าของ')} required hint={tr('แก้ได้เฉพาะส่วนงานของคุณ')}>
            <SearchSelect value={s.ownerSection} disabled={readOnly} placeholder={tr('— เลือก —')} inputStyle={inp}
              options={[...new Set([s.ownerSection, ...sections].filter(Boolean))].map(x => ({ id: x, label: x }))}
              onChange={pickOnly((id) => up({ ownerSection: id }))} /></Field>
          <div style={{ gridColumn: '1 / -1' }}><Field label={tr('ใช้ทำอะไร (คำอธิบาย)')}><input value={s.description} disabled={readOnly} onChange={e => up({ description: e.target.value })} style={inp} /></Field></div>
        </div>
        {errList(errsAt('info'))}
      </div>

      {!record && <div style={card}>
        <div style={{ fontWeight: 800, marginBottom: 4 }}>② {tr('ช่องกรอกในฟอร์ม')}{s.binding && <span style={{ fontWeight: 400, fontSize: 12, color: 'var(--muted)' }}> · {tr('ใบรอบเอกสารไม่ต้องมีช่องกรอก (ข้อมูลอยู่ที่ตัวเอกสาร)')}</span>}</div>
        {hint(tr('ช่องละ 1 เรื่องที่ผู้เปิดใบต้องกรอก · เรื่องที่มีในทะเบียน (คน · เครื่องจักร · MAT · ไลน์ · Cost Center) ให้เลือกชนิด "(ทะเบียน)" ผู้กรอกจะได้เลือกจากรายการ ไม่ต้องพิมพ์'))}
        {errList(errsAt('field'))}
        {/* 🧲 ลากวางออกแบบฟอร์ม (03/12) — ข้อมูลยังเป็น s.fields ชุดเดิม · ตัวย้าย/แทรกอยู่ utils/wfSchema.js */}
        <WfFormBuilder fields={s.fields} onChange={(fields) => up({ fields })} readOnly={readOnly}
          gridAllowed={s.binding?.subject === 'grid'} perms={perms} errsAt={(i) => errsAt('field', i)}
          preview={preview} onPreview={setPreview} />
      </div>}

      <div style={card}>
        <div style={{ fontWeight: 800, marginBottom: 4 }}>{record ? '②' : '③'} {tr('ผู้อนุมัติ (ผังขั้น)')}</div>
        {hint(s.record === 'su_booking'
          ? tr('ใบจอง Asset Usage: 3 ขั้นตายตัว หัวหน้าแผนก → ผู้จัดการแผนก → ผู้จัดการทั่วไป (ผู้จอง = คนกดส่งที่ /store-usage) · ปรับได้เฉพาะ "ใครทำขั้นนี้"')
          : s.record === 'su_request'
          ? tr('ใบขอเบิก Store Usage: 1 ขั้นตายตัว หัวหน้าอนุมัติ แล้วสโตร์จ่ายของ · ปรับได้เฉพาะ "ใครทำขั้นนี้"')
          : s.record === 'wi_doc'
          ? tr('ใบ WI การใช้โปรแกรม: 2 ขั้นตายตัว ผู้ตรวจสอบ → ผู้อนุมัติ (ผู้จัดทำ = คนกดส่งเซ็นที่ /wi-builder) · ปรับได้เฉพาะ "ใครทำขั้นนี้" · คนที่เซ็นขั้นแรกแล้วจะไม่ได้งานขั้นถัดไปของใบเดียวกัน')
          : record
          ? tr('ใบ 4M: 2 ขั้นตายตัว SV → QA (ใบที่ไม่ต้องผ่าน QA ระบบข้ามขั้น QA เอง) · ปรับได้เฉพาะ "ใครทำขั้นนี้" · คนที่อนุมัติขั้น SV แล้วจะไม่ได้งานขั้น QA ของใบเดียวกัน')
          : tr('ใบจะเดินทีละขั้นจากบนลงล่าง · ใต้แต่ละขั้นบอกว่าขั้นนั้นจะส่งถึงใคร — ถ้าขึ้น ⛔ แปลว่าเผยแพร่แล้วใบจะค้าง'))}
        {errList(errsAt('step'))}
        {/* 🔀 ผังขั้นลากวาง + แยกทางตามเงื่อนไข (03/12) — ข้อมูลยังเป็น s.steps เส้นตรง · ตำแหน่ง/เงื่อนไขตัดสินที่ placeStep (utils/wfSchema.js) */}
        <WfFlowBuilder steps={s.steps} fields={s.fields} onChange={(steps) => up({ steps })} readOnly={readOnly} fixed={record}
          allowBranch={!record && !s.binding} errsAt={(i) => errsAt('step', i)} renderEditor={stepEditor}
          newStep={(kind) => ({ key: nextKey('s', s.steps), label: '', kind, assignee: {} })} />
        {!record && <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginTop: 10, flexWrap: 'wrap' }}>
          <Field label={tr('ถ้าถูกส่งกลับให้แก้ เมื่อส่งใหม่เริ่มที่')}>
            <Segmented size="sm" value={s.onReturn}
              onChange={v => { if (!readOnly) up({ onReturn: v }); }}
              options={[
                { value: 'first', label: 'ขั้นแรก (อนุมัติใหม่ทั้งหมด)', disabled: readOnly },   // <Segmented> แปลเอง
                { value: 'same', label: 'ขั้นที่ส่งกลับ', disabled: readOnly },
              ]} /></Field>
        </div>}
        {!!s.steps.length && <StepFlow steps={previewFlow.steps} style={{ marginTop: 12 }} />}
      </div>

      {!record && <div style={card}>
        <div style={{ fontWeight: 800, marginBottom: 4 }}>④ {tr('ใครเปิดใบนี้ได้')}</div>
        {s.binding
          ? hint(tr('ใบรอบเอกสาร: ระบบเปิดใบเองทุกรอบ (คนบันทึกเอกสารเปิดรอบได้จากหน้าจอเอกสาร) — ไม่ต้องเลือก'))
          : hint(tr('ติ๊กกลุ่มผู้ใช้ที่ให้เปิดใบนี้ได้ (กลุ่มผู้ใช้ = role ที่ตั้งให้บัญชีที่ /add-user)'))}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
          {ROLE_OPTIONS.filter(r => r.value !== 'display').map(r => (
            <label key={r.value} style={{ fontSize: 12, display: 'flex', gap: 5, alignItems: 'center' }}>
              <input type="checkbox" disabled={readOnly} checked={s.startRoles.includes(r.value)}
                onChange={e => up({ startRoles: e.target.checked ? [...s.startRoles, r.value] : s.startRoles.filter(x => x !== r.value) })} />
              {roleLabel(r.value)}
            </label>
          ))}
        </div>
        {errList(errsAt('roles'))}
      </div>}

      <CollapseCard id="wf-designer-advanced" storePrefix="wfd" title={tr("ตั้งค่าขั้นสูง (รหัสใบ · เลขที่ใบ · ผูกกับเอกสารในระบบ)")}
        defaultOpen={!!s.binding || sectionHasErr('advanced') || sectionHasErr('binding')}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(220px, 100%), 1fr))', gap: 10, alignItems: 'end' }}>
          <Field label={tr('รหัสใบงาน (ระบบตั้งให้)')} hint={tr('ใช้ภายในระบบ ไม่ใช่เลข Revision · เปลี่ยนไม่ได้หลังเผยแพร่')}>
            <input value={s.key} disabled={readOnly || published} onChange={e => up({ key: e.target.value.toLowerCase() })} style={inp} /></Field>
          <Field label={tr('คำนำหน้าเลขที่ใบ')} hint={tr('เลขที่ใบ = คำนำหน้า-ปีเดือน-ลำดับ')}>
            <input value={s.numberPrefix} disabled={readOnly} onChange={e => up({ numberPrefix: e.target.value.toUpperCase() })} style={inp} /></Field>
        </div>
        {errList(errsAt('advanced'))}
        {/* 🔗 25/11 ผูกใบงานกับเอกสารในระบบ ⇒ 1 ใบ = 1 รอบ (ไลน์ × ช่วงวัน × กะ) · ระบบเปิดใบเอง · เซ็นครบ = ล็อกข้อมูลรอบนั้น
            (ย้ายมาอยู่ตั้งค่าขั้นสูง 30/11 · พฤติกรรมเดิมเป๊ะ) */}
        {!record && <>
        <div style={{ fontWeight: 800, margin: '14px 0 4px', fontSize: 13 }}><Icon glyph="🔗" size="1em" /> {tr('ผูกกับเอกสารในระบบ (ใบรอบ)')}</div>
        {hint(tr('ไม่ผูก = ใบฟอร์มทั่วไป (คนกดเปิดใบเอง) · ผูก = ระบบเปิดใบให้ทุกรอบตามความถี่ แล้วส่งให้ผู้เซ็นตามขั้นด้านบน'))}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(200px, 100%), 1fr))', gap: 8, alignItems: 'end' }}>
          <Field label={tr('เอกสาร')}>
            <SearchSelect value={s.binding?.subject || ''} disabled={readOnly} placeholder={tr('— ไม่ผูก (ใบฟอร์มทั่วไป) —')} inputStyle={inp}
              options={BOUND_SUBJECTS.map(b => ({ id: b.subject, label: b.label }))}
              onChange={pickOnly((id) => up({ binding: id ? { period: 'day', perShift: false, ...(s.binding || {}), subject: id } : null }))} /></Field>
          {s.binding && <>
            <Field label={tr('ความถี่การเซ็น')}>
              <SearchSelect value={s.binding.period || ''} disabled={readOnly} inputStyle={inp}
                options={PERIODS.map(p => ({ id: p.period, label: tr(p.label) }))}
                onChange={({ id }) => { if (id) up({ binding: { ...s.binding, period: id } }); }} /></Field>
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" disabled={readOnly} checked={!!s.binding.perShift} onChange={e => up({ binding: { ...s.binding, perShift: e.target.checked } })} />
              {tr('แยกใบตามกะ (เช้า/ดึก)')}</label>
          </>}
          {s.binding && (() => {
            const dk = BOUND_SUBJECTS.find(b => b.subject === s.binding.subject)?.docKey || s.fields.find(f => f.type === 'checkgrid')?.docKey;
            return (
              <div style={{ gridColumn: '1 / -1', fontSize: 12, color: 'var(--muted)' }}>
                <Icon glyph="📄" size="1em" /> {tr('ทะเบียนเอกสาร')}: {dk
                  ? <><a href="/doc-forms">{dk}</a> · {tr('เลขฟอร์ม/Rev/โลโก้ แก้ที่ /doc-forms · ช่องเซ็นบนใบพิมพ์ = ขั้นในสายอนุมัติด้านบน')}</>
                  : tr('เอกสารนี้ยังไม่มีใบพิมพ์ในทะเบียน')}
              </div>
            );
          })()}
          {s.binding && s.steps.length > 0 && (
            <div style={{ gridColumn: '1 / -1', display: 'grid', gap: 6 }}>
              <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)' }}><Icon glyph="✍️" size="1em" /> {tr('ชื่อช่องเซ็นบนใบพิมพ์ (ว่าง = ใช้ชื่อขั้น)')}</div>
              {s.steps.map((st, i) => (
                <Field key={i} label={`${tr('ขั้นที่')} ${i + 1} · ${st.label || '—'}`}>
                  <input value={st.sig_label || ''} disabled={readOnly} placeholder={tr('เช่น ตรวจสอบโดย')} onChange={e => setStep(i, { sig_label: e.target.value || undefined })} style={inp} /></Field>
              ))}
            </div>
          )}
        </div>
        {errList(errsAt('binding'))}
        </>}
      </CollapseCard>

      {!!errs.length && !readOnly && (
        <div style={{ ...card, borderColor: 'var(--amber)' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--amber)', marginBottom: 4 }}>{tr('ยังส่งขอเผยแพร่ไม่ได้ — เหลือ')} {errs.length} {tr('เรื่อง (ดูเครื่องหมาย ⚠ ใต้แต่ละส่วนด้านบน)')}</div>
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
        {canPublish && def?.current_version_id && (def.status === 'active'
          ? <BusyButton bare type="button" style={ghost} disabled={busy} onClick={() => setDefStatus('retired')}>{tr('เลิกใช้ใบนี้')}</BusyButton>
          : <BusyButton bare type="button" style={ghost} disabled={busy} onClick={() => setDefStatus('active')}>{tr('เปิดใช้อีกครั้ง')}</BusyButton>)}
        {!readOnly && <BusyButton bare type="button" style={ghost} disabled={busy} onClick={save}>{tr('บันทึกร่าง')}</BusyButton>}
        {!readOnly && <BusyButton bare type="button" style={btn()} disabled={busy || !!errs.length} onClick={requestPublish}>{tr('ส่งขอเผยแพร่')}</BusyButton>}
      </div>
    </div>
  );
}

/* 🔗 ใบงานระบบ 4M (30/11) — เปิดใช้ทีละส่วนงาน (`wf_engine_rollout` · RPC `wf_set_rollout` · คีย์ wf:publish)
   · ยังไม่เปิด = ใบ 4M ส่วนงานนั้นเดินปุ่มเดิมทุกอย่าง (แจ้ง Telegram เหมือนเดิม)
   · เปิดแล้ว = ใบที่เข้าคิวหลังจากนี้ใช้ผู้อนุมัติตามหน้านี้ + แจ้งเตือนในแอปเท่านั้น · ใบที่ค้างคิวอยู่ก่อนเปิด เดินแบบเดิมจนจบ
   · เลือก "ตัวอย่าง" = ส่วนงานที่ใช้พรีวิว "ส่งถึงใคร" ใต้แต่ละขั้น (ผู้อนุมัติขึ้นกับไลน์ของใบ) */
function RecordRolloutCard({ canPublish, sampleSec, onSample }) {
  const sections = useOrgSections();
  const lines = useProductionLines();
  const [on, setOn] = useState(null);       // null = กำลังโหลด · 'err' = อ่านไม่ได้
  const [busy, setBusy] = useState('');
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    supabase.from('wf_engine_rollout').select('section, enabled_by_name, enabled_at').eq('subject', 'four_m').then(({ data, error }) => {
      if (!alive) return;
      setOn(error ? 'err' : new Map((data || []).map(r => [r.section, r])));
    });
    return () => { alive = false; };
  }, [tick]);
  const lineSecs = new Set(productionUnits(lines).map(l => String(l.section || '').trim()).filter(Boolean));
  const list = sections.filter(x => lineSecs.has(x));
  useEffect(() => { if (!sampleSec && list.length) onSample(list[0]); }, [sampleSec, list.join('|')]);   // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = async (sec, next) => {
    if (!await askConfirm(next
      ? `${tr('เปิดใช้ e-Workflow กับใบ 4M ของส่วนงาน')} ${sec}?\n${tr('ใบ 4M ที่เข้าคิวหลังจากนี้ จะส่งถึงผู้อนุมัติตามหน้านี้ + แจ้งเตือนในแอปแทน Telegram · ใบที่ค้างคิวอยู่ เดินแบบเดิมจนจบ')}`
      : `${tr('ปิด e-Workflow ของใบ 4M ส่วนงาน')} ${sec}?\n${tr('ใบใหม่กลับไปใช้ปุ่มเดิม · ใบที่เปิดใบงานไปแล้ว ยังเดินใน e-Workflow จนจบ')}`)) return;
    setBusy(sec);
    const res = await supabase.rpc('wf_set_rollout', { p_subject: 'four_m', p_section: sec, p_on: next });
    setBusy('');
    if (checkWrite(res, tr("สวิตช์ e-Workflow 4M"))) { toast.success(tr('บันทึกแล้ว')); setTick(t => t + 1); }
  };
  return (
    <div style={card}>
      <div style={{ fontWeight: 800, marginBottom: 4 }}><Icon glyph="🔗" size="1em" /> {tr('ใบงานระบบ: สายอนุมัติใบ 4M')}</div>
      <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 8 }}>
        {tr('ตัวใบ 4M ยังอยู่ที่ /report แท็บ 4M เหมือนเดิม — หน้านี้ตั้งแค่ "ใครอนุมัติ" · ระบบเปิดใบงานเองเมื่อใบ 4M เข้าคิวรออนุมัติ · เปิดใช้ทีละส่วนงาน')}
      </div>
      {on === null && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>}
      {on === 'err' && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('อ่านสวิตช์รายส่วนงานไม่ได้ — ลองโหลดหน้าใหม่')}</div>}
      {on instanceof Map && (
        <div style={{ display: 'grid', gap: 6 }}>
          {!list.length && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่มีส่วนงานที่มีไลน์ผลิต')}</div>}
          {list.map(sec => {
            const r = on.get(sec);
            return (
              <div key={sec} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
                <span style={{ minWidth: 90, fontWeight: 700 }}>{sec}</span>
                <span style={{ fontSize: 12, color: r ? 'var(--green)' : 'var(--muted)' }}>
                  {r ? `✅ ${tr('ใช้ e-Workflow')} · ${r.enabled_by_name || '—'}` : tr('ปุ่มเดิม (ยังไม่เปิด)')}
                </span>
                {canPublish && <BusyButton bare type="button" style={ghost} disabled={!!busy && busy !== sec} busy={busy === sec} onClick={() => toggle(sec, !r)}>{r ? tr('ปิด') : tr('เปิดใช้')}</BusyButton>}
                <label style={{ fontSize: 12, display: 'flex', gap: 4, alignItems: 'center', color: 'var(--muted)' }}>
                  <input type="radio" name="wf-sample-sec" checked={sampleSec === sec} onChange={() => onSample(sec)} /> {tr('ใช้เป็นตัวอย่างพรีวิว')}
                </label>
              </div>
            );
          })}
          {!canPublish && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('เปิด/ปิดได้เฉพาะผู้ถือสิทธิ์เผยแพร่ใบงาน (admin)')}</div>}
        </div>
      )}
    </div>
  );
}

/* 👥 "ขั้นนี้จะส่งถึงใคร" — RPC wf_preview_step (ตรรกะเดียวกับ wf_resolve · ใช้ส่วนงานเจ้าของใบเป็นตัวอย่างผู้เปิด)
   🔴 deps เป็น string ล้วน (กฎ DB ข้อ 9) · มี alive guard (ข้อ 4) · อ่านไม่ได้ = เขียนบอก ไม่เงียบ */
function StepPreview({ step, section }) {
  const sig = JSON.stringify({ a: step?.assignee || {}, k: step?.kind || 'approve' });
  const [res, setRes] = useState(null);
  useEffect(() => {
    let alive = true;
    const { a, k } = JSON.parse(sig);
    if (!a.rule) { setRes(null); return undefined; }
    const t = setTimeout(() => {
      supabase.rpc('wf_preview_step', { p_step: { assignee: a, kind: k }, p_section: section || null }).then(({ data, error }) => {
        if (!alive) return;
        setRes(error ? { err: error.message } : data);
      });
    }, 300);
    return () => { alive = false; clearTimeout(t); };
  }, [sig, section]);
  if (!res) return null;
  if (res.err) return <div style={{ fontSize: 12, color: 'var(--amber)', marginTop: 6 }}>{tr('ตรวจผู้รับงานไม่สำเร็จ')}: {res.err}</div>;
  if (!res.count) return <div style={{ fontSize: 12.5, color: 'var(--red)', fontWeight: 700, marginTop: 6 }}>⛔ {tr('ไม่มีใครรับงานขั้นนี้')} — {res.reason}</div>;
  const names = (res.names || []).join(', ');
  return (
    <div style={{ fontSize: 12.5, color: 'var(--green)', marginTop: 6 }}>
      <Icon glyph="👥" size="1em" /> {tr('ส่งถึง')} {res.count} {tr('คน')}{names ? `: ${names}${res.count > (res.names || []).length ? ' …' : ''}` : ''}
      {res.note && <span style={{ color: 'var(--muted)' }}> · {res.note}</span>}
    </div>
  );
}

function ReviewCard({ v, def, onDone }) {
  const [note, setNote] = useState('');
  const fc = useFieldCheck({ note }, REVIEW_RULES);
  const [busy, setBusy] = useState(false);
  const steps = v.flow_schema?.steps || [];
  const f = wfFlow({ status: 'in_progress', current_step: 0 }, v.flow_schema);
  const act = async (approve) => {
    if (!approve && !fc.attempt(['note'])) return;
    setBusy(true);
    const res = await supabase.rpc('wf_review_publish', { p_version: v.id, p_approve: approve, p_note: note || null });
    setBusy(false);
    if (!checkWrite(res, approve ? tr("เผยแพร่") : tr("ส่งกลับ"))) return;
    fire(res.data);
    toast.success(approve ? tr('เผยแพร่แล้ว') : tr('ส่งกลับแล้ว'));
    onDone();
  };
  return (
    <div style={card}>
      <div style={{ fontWeight: 800, fontSize: 14 }}>{def?.name || '?'} · v{v.version_no} <span style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>({def?.key} · {tr('เจ้าของ')} {def?.owner_section})</span></div>
      <div style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 8px' }}>
        {tr('ช่องกรอก')} {(v.form_schema?.fields || []).length} · {tr('ขั้นอนุมัติ')} {steps.length} · {tr('เปิดใบได้')}: {(v.start_roles || []).map(roleLabel).join(', ') || '—'}
      </div>
      <StepFlow steps={f.steps} style={{ marginBottom: 8 }} />
      {steps.map((s, i) => <div key={s.key || i} style={{ fontSize: 12, color: 'var(--text2)' }}>{i + 1}. {s.label} — {tr(ASSIGNEE_RULES.find(r => r.rule === s.assignee?.rule)?.label) || '?'} {s.assignee?.perm ? `(${s.assignee.perm} · ${s.assignee.unit === 'instance' ? tr('ส่วนงานผู้เปิด') : s.assignee.unit})` : ''}{s.assignee?.profile_name ? `(${s.assignee.profile_name})` : ''}</div>)}
      <div style={{ marginTop: 10 }}><WfFormFields form={v.form_schema} data={{}} readOnly /></div>
      <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'end' }}>
        <div style={{ flex: '1 1 240px' }}><Field label={tr('หมายเหตุ / เหตุผลส่งกลับ')} fc={fc} name="note"><input value={note} onChange={e => setNote(e.target.value)} style={inp} /></Field></div>
        <BusyButton bare type="button" style={ghost} disabled={busy} onClick={() => act(false)}>{tr('↩ ส่งกลับ')}</BusyButton>
        <BusyButton bare type="button" style={btn()} disabled={busy} onClick={() => act(true)}>{tr('✓ เผยแพร่')}</BusyButton>
      </div>
    </div>
  );
}
