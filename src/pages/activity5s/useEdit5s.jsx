/* ══ ♻️ 5S → Edit Data → ใบตรวจ (29/11 · loop smf01) — คืน { tools, body } ให้หน้าวาง ═══════════════════════════════
   · 24/12 หน้าตรวจสอบ (UI §6.73): แถว = พื้นที่ + สถานะ · กด + (หรือดับเบิลคลิก) = popup ตรวจ/แก้ไข/ลบ (`auditForm.jsx`)
   · เพิ่ม = ใบใหม่ · ลบ = ลบคะแนนก่อนแล้วลบหัวใบ (นับแถวจริง — RLS ปฏิเสธ = 0 แถว) · เขียน = สิทธิ์ act_5s:manage
   · 05/12 รอบ 2: แยกเป็น 2 ส่วน "ตรวจประเมิน: Self" / "ตรวจประเมิน: Committee" (`kind`) — ใบใหม่ได้ประเภทของส่วนนั้น
     · ช่วงวันที่ตามแผน: Self ก่อนวันเริ่มรอบ · Committee อยู่ในช่วง (`auditWindow` ใน dash.js · ตรวจในฟอร์ม)
   · Dashboard อ่านใบตรวจชุดเดียวกัน (act02_audit / act02_audit_score) ⇒ บันทึกแล้วภาพรวม/อันดับ/ผู้ตรวจ อัปเดตทันที */
import { useEffect, useMemo, useState } from 'react';
import useRowPick from '../../components/RowPick';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { fmtDateTime, monthsShort } from '../../utils/dateFormat';
import { fetchAllPages } from '../../utils/fetchByIds';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { Table5s } from './setting';
import { AuditForm } from './auditForm';
import { CheckPlus, CheckState } from '../../components/StdCheck';
import { passOf } from './dash.js';
import ActFilterBar from '../../components/ActFilterBar';

const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };

function useAuditData(year, tick, active) {
  const [got, setGot] = useState({ key: null });
  const key = `${year}|${tick}`;
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const [aud, chk, team, plans, st] = await Promise.all([
        fetchAllPages(() => supabase.from('act02_audit').select('act_audit, audit_no, audit_type, act_area, team, auditors, receivers, audited_at, total_score, percent_score, result, status').eq('year', year), { orderBy: 'act_audit' }),
        supabase.from('act02_checklist').select('act_checklist, item_no, s_group, act_checklist_name, score_max, status').eq('year', year).eq('status', 'Active').order('item_no'),
        fetchAllPages(() => supabase.from('act02_team').select('act_team, employee_code, employee_name, role, team, act_area, status').eq('year', year).eq('status', 'Active'), { orderBy: 'act_team' }),
        supabase.from('act02_audit_plan').select('act_audit_plan, act_area, month, team, year, week, round, start_date, end_date').in('year', [year, year + 1]),   // ปีหน้าด้วย = กำหนดเสร็จ Issue ข้ามปี
        supabase.from('act02_setting').select('setting_key, setting_value'),
      ]);
      if (!alive) return;
      setGot({ key, audits: aud.rows, checklist: chk.data || [], team: team.rows, plans: (plans.data || []).filter(p => p.year === year), duePlans: plans.data || [], pass: passOf(st.data || [], year),
        err: aud.error || chk.error?.message || team.error || plans.error?.message || st.error?.message || '' });
    })();
    return () => { alive = false; };
  }, [key, year, active]);
  return got.key === key ? got : null;
}

/** @param {{ tab: string, kind?: 'SELF'|'COMMITTEE'|null, rights?: any, year: number, yearPick: any, areas: any[], canEdit: boolean, tick: number, q: string, reload: () => void, onLoaded?: (e:string)=>void }} p */
export default function useEdit5s({ tab, kind = null, rights = null, year, yearPick, areas, canEdit: canAll, tick, q, reload, onLoaded }) {
  /* ผู้ตรวจที่ได้รับแต่งตั้งปีนี้ (26/12) = ลงใบ Committee ที่มีชื่อตัวเอง · แก้ใบตัวเอง · ลบไม่ได้ (ตรงกับ act02_auditor_row ฝั่งฐาน) */
  const asAuditor = !canAll && kind === 'COMMITTEE' && !!rights?.auditor && year === new Date().getFullYear();
  /* ผู้รับผิดชอบพื้นที่ (27/12 · user "ให้ผู้รับผิดชอบพื้นที่บันทึก Self Audit ของ 5ส เอง") = ใบ Self ของพื้นที่ตัวเอง ที่มีชื่อตัวเอง (ตรงกับ act02_self_row ฝั่งฐาน) */
  const ownAreas = !canAll && kind === 'SELF' && year === new Date().getFullYear() && rights?.owner_areas?.length ? rights.owner_areas : null;
  const canEdit = canAll || asAuditor || !!ownAreas;
  const inMine = (id) => !ownAreas || ownAreas.includes(id);
  const rowEdit = (r) => canAll || ((asAuditor || ownAreas) && inMine(r.act_area) && (r.auditors || []).map(c => String(c).trim().toUpperCase()).includes(rights.code));
  const rowWhy = ownAreas ? 'แก้ได้เฉพาะใบของพื้นที่คุณที่มีชื่อคุณเป็นผู้ตรวจ' : 'แก้ได้เฉพาะใบที่คุณเป็นผู้ตรวจ';
  const active = tab === 'edit';
  const data = useAuditData(year, tick, active);
  useEffect(() => { if (data) onLoaded?.(data.err || ''); }, [data, onLoaded]);
  const [typePick, setTypeF] = useState('');
  const typeF = kind || typePick;
  const thisMonth = year === new Date().getFullYear() ? new Date().getMonth() + 1 : 0;
  const [monthF, setMonthF] = useState(thisMonth);   // หน้าตรวจสอบ = เปิดมาเห็นเดือนนี้ (UI §6.73)
  const [form, setForm] = useState(null);
  const areaOf = useMemo(() => new Map(areas.map(a => [a.act_area, a])), [areas]);
  const nameOf = useMemo(() => new Map((data?.team || []).map(m => [m.employee_code, m.employee_name || m.employee_code])), [data]);
  const needle = q.trim().toLowerCase();
  const rows = (data?.audits || [])
    .filter(a => (!typeF || a.audit_type === typeF) && (!monthF || new Date(a.audited_at).getMonth() + 1 === monthF)
      && (!needle || `${a.audit_no} ${areaOf.get(a.act_area)?.area_code || ''} ${areaOf.get(a.act_area)?.act_area_name || ''} ${tr(a.result === 'PASS' ? 'ผ่าน' : 'ต้องปรับปรุง')} ${(a.auditors || []).map(c => nameOf.get(c) || c).join(' ')}`.toLowerCase().includes(needle)))
    .sort((a, b) => String(b.audited_at).localeCompare(String(a.audited_at)));
  /* ➕ หน้าตรวจสอบ (24/12 · UI §6.73): แถว = พื้นที่ที่ต้องตรวจ + สถานะ · ตรวจหลายใบ = หลายแถว ·
     พื้นที่ที่ยังไม่มีใบในช่วงที่ดู = 1 แถว "ยังไม่ตรวจ" (Committee ที่เดือนนั้นไม่มีแผน = "ไม่มีแผนเดือนนี้" ไม่นับว่าค้าง) */
  const audited = new Set((data?.audits || []).filter(a => (!typeF || a.audit_type === typeF) && (!monthF || new Date(a.audited_at).getMonth() + 1 === monthF)).map(a => a.act_area));
  const planned = new Set((data?.plans || []).filter(p => !monthF || p.month === monthF).map(p => p.act_area));
  const todo = !data || data.err ? [] : areas
    .filter(a => a.status !== 'Inactive' && !audited.has(a.act_area)
      && (!needle || `${a.area_code} ${a.act_area_name} ${tr('ยังไม่ตรวจ')}`.toLowerCase().includes(needle)))
    .map(a => ({ act_audit: `todo-${a.act_area}`, act_area: a.act_area, todo: true, noPlan: typeF === 'COMMITTEE' && !planned.has(a.act_area) }));
  const list = [...todo.filter(t => !t.noPlan), ...rows, ...todo.filter(t => t.noPlan)];

  const pick = useRowPick(list, r => r.act_audit);
  const cfg = {
    key: 'act_audit',
    columns: [
      { key: 'act_area', label: 'พื้นที่', render: (r) => { const a = areaOf.get(r.act_area); return a ? `${a.area_code} ${a.act_area_name}` : '-'; } },
      { key: 'result', label: 'สถานะ', render: (r) => (r.todo
        ? <CheckState tone={r.noPlan ? 'none' : 'warn'}>{tr(r.noPlan ? 'ไม่มีแผนเดือนนี้' : 'ยังไม่ตรวจ')}</CheckState>
        : <CheckState tone={r.result === 'PASS' ? 'ok' : r.result ? 'bad' : 'none'}>{r.result === 'PASS' ? tr('ผ่าน') : r.result ? tr('ต้องปรับปรุง') : '-'}</CheckState>) },
      { key: 'percent_score', label: '%', align: 'right', render: (r) => (r.todo ? '-' : Number(r.percent_score).toFixed(2)) },
      { key: 'audited_at', label: 'วันที่ตรวจ', render: (r) => (r.todo ? '-' : fmtDateTime(r.audited_at)) },
      ...(kind ? [] : [{ key: 'audit_type', label: 'ประเภท', render: (r) => (r.todo ? '-' : r.audit_type === 'COMMITTEE' ? 'Committee' : 'Self') }]),
      ...(kind === 'SELF' ? [] : [{ key: 'team', label: 'ทีม', render: (r) => r.team || '-' }]),
      { key: 'auditors', label: 'ผู้ตรวจ', render: (r) => (r.auditors || []).map(c => nameOf.get(c) || c).join(', ') || '-' },
      { key: 'audit_no', label: 'เลขที่', mono: true, render: (r) => r.audit_no || '-' },
      ...(pick.on ? [] : [{ key: 'plus', label: '', align: 'right', render: (r) => canEdit && inMine(r.act_area) && (
        <CheckPlus done={!r.todo} name={areaOf.get(r.act_area)?.act_area_name || ''} onClick={(e) => { e.stopPropagation(); openRow(r); }} />) }]),
    ],
  };

  const openEdit = async (r) => {
    const [sc, is] = await Promise.all([
      supabase.from('act02_audit_score').select('act_checklist, score').eq('act_audit', r.act_audit),
      // 05/12 ข้อ ≤ 3 = Issue (รูปปัญหา 16:9 + คำอธิบาย) — อ่านไม่ได้ = ห้ามเปิดฟอร์ม (บันทึกทับจะสร้าง Issue ซ้ำ)
      supabase.from('act02_issue').select('act_issue, act_checklist, description, photo_before, status').eq('act_audit', r.act_audit),
    ]);
    if (sc.error) { toast.error(`${tr('อ่านคะแนนเดิมไม่ได้')}: ${sc.error.message}`); return; }
    if (is.error) { toast.error(`${tr('อ่าน Issue เดิมไม่ได้')}: ${is.error.message}`); return; }
    const map = Object.fromEntries((sc.data || []).map(s => [s.act_checklist, Number(s.score)]));
    const issues = Object.fromEntries((is.data || []).map(i => [i.act_checklist, i]));
    setForm({ edit: r, scores: map, issues });
  };
  const openRow = (r) => (!inMine(r.act_area) ? toast.info(tr('บันทึกได้เฉพาะพื้นที่ที่คุณรับผิดชอบ')) : !r.todo && !rowEdit(r) ? toast.info(tr(rowWhy)) : r.todo ? setForm({ edit: null, area: r.act_area, scores: {}, issues: {} }) : openEdit(r));
  const remove = async (current) => {
    if (!await askConfirm(`${tr('ลบใบตรวจ')} ${current.audit_no} ?`)) return;
    const del = await supabase.from('act02_audit_score').delete().eq('act_audit', current.act_audit);
    if (!checkWrite(del, tr('ลบคะแนน'))) return;
    const res = await supabase.from('act02_audit').delete().eq('act_audit', current.act_audit).select('act_audit');
    if (!checkWriteRows(res, tr('ลบใบตรวจ'))) return;
    toast.success(`${tr('ลบใบตรวจ')} ${current.audit_no} ${tr('แล้ว')}`);
    setForm(null); reload();
  };

  const why = 'ไม่มีสิทธิ์แก้ 5S';
  const tools = active ? [
    /* เลือกพื้นที่ที่ยังไม่ตรวจ = เปิดใบของพื้นที่นั้น · ไม่ได้เลือก / เลือกแถวที่ตรวจแล้ว = ใบเปล่า */
    { key: 'add', label: 'เพิ่ม', onClick: () => (pick.picked?.todo ? openRow(pick.picked) : setForm({ edit: null, scores: {}, issues: {} })), disabled: !canEdit || !data, why },
    ...(pick.on ? [
      { key: 'edit', label: 'แก้ไข', onClick: () => openEdit(pick.picked), disabled: !canEdit || !pick.picked || pick.picked.todo || !rowEdit(pick.picked), why: !canEdit ? why : !pick.picked ? 'เลือกแถวในตารางก่อน' : pick.picked.todo ? 'แถวนี้ยังไม่ตรวจ กดเพิ่ม' : rowWhy },
      { key: 'delete', label: 'ลบ', onClick: () => remove(pick.picked), disabled: !canAll || !pick.picked || pick.picked.todo, why: !canAll ? (canEdit ? 'ลบใบตรวจได้เฉพาะคณะกรรมการ 5S' : why) : !pick.picked ? 'เลือกแถวในตารางก่อน' : 'แถวนี้ยังไม่ตรวจ' },
    ] : []),
  ] : [];

  const mS = monthsShort();
  const body = !active ? null : (
    <>
      <ActFilterBar onClear={monthF !== thisMonth || typePick ? () => { setMonthF(thisMonth); setTypeF(''); } : undefined}>
        {yearPick}
        {!kind && (
          <select style={sel} value={typeF} onChange={e => setTypeF(e.target.value)} aria-label={tr('ประเภทการตรวจ')}>
            <option value="">{tr('ทุกประเภทการตรวจ')}</option><option value="SELF">Self Audit</option><option value="COMMITTEE">Committee Audit</option>
          </select>
        )}
        <select style={sel} value={monthF} onChange={e => setMonthF(Number(e.target.value))} aria-label={tr('เดือน')}>
          <option value={0}>{tr('ทุกเดือน')}</option>
          {mS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
      </ActFilterBar>
      {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ข้อมูล 5S')}</div>}
      {ownAreas && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('บันทึกได้เฉพาะพื้นที่ที่คุณรับผิดชอบ')}: {ownAreas.map(id => areaOf.get(id)?.area_code || '-').join(', ')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      <Table5s cfg={cfg} rows={list} ctx={{}} selected={pick.picked?.act_audit ?? null} onSelect={pick.set} onOpen={(r) => canEdit && openRow(r)}
        empty={data ? tr('ไม่มีรายการ') : tr('กำลังโหลด…')} />
      {form && data && (
        <AuditForm year={year} edit={form.edit} initialArea={form.area} onDelete={form.edit && canAll ? () => remove(form.edit) : undefined} kind={kind} rights={rights} mustInclude={!canAll ? rights?.code || null : null}
          ctx={{ areas: ownAreas ? areas.filter(a => ownAreas.includes(a.act_area)) : areas, checklist: data.checklist, team: data.team, plans: data.plans, duePlans: data.duePlans, pass: data.pass, scoresOf: () => form.scores, issuesOf: () => form.issues || {} }}
          onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />
      )}
    </>
  );
  return { tools, body };
}
