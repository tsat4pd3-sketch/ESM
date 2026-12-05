/* ══ ♻️ 5S → Edit Data → ใบตรวจ (29/11 · loop smf01) — คืน { tools, body } ให้หน้าวาง ═══════════════════════════════
   · รายการใบตรวจของปี (กรอง ประเภท · พื้นที่ · เดือน) · คลิกแถว = เลือก · ดับเบิลคลิก/แก้ไข = ฟอร์ม (`auditForm.jsx`)
   · เพิ่ม = ใบใหม่ · ลบ = ลบคะแนนก่อนแล้วลบหัวใบ (นับแถวจริง — RLS ปฏิเสธ = 0 แถว) · เขียน = สิทธิ์ act_5s:manage
   · 05/12 รอบ 2: แยกเป็น 2 ส่วน "ตรวจประเมิน: Self" / "ตรวจประเมิน: Committee" (`kind`) — ใบใหม่ได้ประเภทของส่วนนั้น
     · ช่วงวันที่ตามแผน: Self ก่อนวันเริ่มรอบ · Committee อยู่ในช่วง (`auditWindow` ใน dash.js · ตรวจในฟอร์ม)
   · Dashboard อ่านใบตรวจชุดเดียวกัน (act02_audit / act02_audit_score) ⇒ บันทึกแล้วภาพรวม/อันดับ/ผู้ตรวจ อัปเดตทันที */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { monthsShort } from '../../utils/dateFormat';
import { fetchAllPages } from '../../utils/fetchByIds';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { Table5s } from './setting';
import { AuditForm } from './auditForm';
import { passOf } from './dash.js';

const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const fmtAt = (iso) => { const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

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
export default function useEdit5s({ tab, kind = null, rights = null, year, yearPick, areas, canEdit, tick, q, reload, onLoaded }) {
  const active = tab === 'edit';
  const data = useAuditData(year, tick, active);
  useEffect(() => { if (data) onLoaded?.(data.err || ''); }, [data, onLoaded]);
  const [typePick, setTypeF] = useState('');
  const typeF = kind || typePick;
  const [areaF, setAreaF] = useState('');
  const [monthF, setMonthF] = useState(0);
  const [pick, setPick] = useState(null);
  const [form, setForm] = useState(null);
  const areaOf = useMemo(() => new Map(areas.map(a => [a.act_area, a])), [areas]);
  const nameOf = useMemo(() => new Map((data?.team || []).map(m => [m.employee_code, m.employee_name || m.employee_code])), [data]);
  const needle = q.trim().toLowerCase();
  const rows = (data?.audits || [])
    .filter(a => (!typeF || a.audit_type === typeF) && (!areaF || a.act_area === areaF) && (!monthF || new Date(a.audited_at).getMonth() + 1 === monthF)
      && (!needle || `${a.audit_no} ${areaOf.get(a.act_area)?.act_area_name || ''} ${(a.auditors || []).map(c => nameOf.get(c) || c).join(' ')}`.toLowerCase().includes(needle)))
    .sort((a, b) => String(b.audited_at).localeCompare(String(a.audited_at)));
  const current = rows.find(r => r.act_audit === pick) || null;

  const cfg = {
    key: 'act_audit',
    columns: [
      { key: 'audit_no', label: 'เลขที่', mono: true, width: 150 },
      { key: 'audited_at', label: 'วันที่ตรวจ', width: 100, render: (r) => fmtAt(r.audited_at) },
      ...(kind ? [] : [{ key: 'audit_type', label: 'ประเภท', width: 100, render: (r) => (r.audit_type === 'COMMITTEE' ? 'Committee' : 'Self') }]),
      { key: 'act_area', label: 'พื้นที่', render: (r) => { const a = areaOf.get(r.act_area); return a ? `${a.area_code} ${a.act_area_name}` : '-'; } },
      ...(kind === 'SELF' ? [] : [{ key: 'team', label: 'ทีม', width: 56, render: (r) => r.team || '-' }]),
      { key: 'auditors', label: 'ผู้ตรวจ', render: (r) => (r.auditors || []).map(c => nameOf.get(c) || c).join(', ') || '-' },
      { key: 'total_score', label: 'คะแนน', align: 'right', width: 70, render: (r) => Number(r.total_score).toFixed(2) },
      { key: 'percent_score', label: '%', align: 'right', width: 70, render: (r) => Number(r.percent_score).toFixed(2) },
      { key: 'result', label: 'ผล', width: 100, render: (r) => (r.result === 'PASS' ? tr('ผ่าน') : r.result ? tr('ต้องปรับปรุง') : '-') },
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
  const remove = async () => {
    if (!current) return;
    if (!await askConfirm(`${tr('ลบใบตรวจ')} ${current.audit_no} ?`)) return;
    const del = await supabase.from('act02_audit_score').delete().eq('act_audit', current.act_audit);
    if (!checkWrite(del, tr('ลบคะแนน'))) return;
    const res = await supabase.from('act02_audit').delete().eq('act_audit', current.act_audit).select('act_audit');
    if (!checkWriteRows(res, tr('ลบใบตรวจ'))) return;
    toast.success(`${tr('ลบใบตรวจ')} ${current.audit_no} ${tr('แล้ว')}`);
    setPick(null); reload();
  };

  const why = !canEdit ? 'ไม่มีสิทธิ์แก้ 5S' : 'คลิกเลือกใบตรวจในตารางก่อน';
  const tools = active ? [
    { key: 'add', label: 'เพิ่ม', onClick: () => setForm({ edit: null, scores: {}, issues: {} }), disabled: !canEdit || !data, why },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !(canEdit && current), why },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(canEdit && current), why },
  ] : [];

  const mS = monthsShort();
  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        {!kind && (
          <select style={sel} value={typeF} onChange={e => setTypeF(e.target.value)} aria-label={tr('ประเภทการตรวจ')}>
            <option value="">{tr('ทุกประเภทการตรวจ')}</option><option value="SELF">Self Audit</option><option value="COMMITTEE">Committee Audit</option>
          </select>
        )}
        <select style={sel} value={areaF} onChange={e => setAreaF(e.target.value)} aria-label={tr('พื้นที่')}>
          <option value="">{tr('ทุกพื้นที่')}</option>
          {areas.map(a => <option key={a.act_area} value={a.act_area}>{a.area_code} {a.act_area_name}</option>)}
        </select>
        <select style={sel} value={monthF} onChange={e => setMonthF(Number(e.target.value))} aria-label={tr('เดือน')}>
          <option value={0}>{tr('ทุกเดือน')}</option>
          {mS.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{data ? `${rows.length} ${tr('ใบ')}` : tr('กำลังโหลด…')}</span>
      </div>
      {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ข้อมูล 5S')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      <Table5s cfg={cfg} rows={rows} ctx={{}} selected={pick} onSelect={setPick} onOpen={(r) => canEdit && openEdit(r)}
        empty={data ? tr(canEdit ? 'ยังไม่มีใบตรวจตามตัวกรอง — กด ➕ เพิ่ม' : 'ยังไม่มีใบตรวจตามตัวกรอง') : tr('กำลังโหลด…')} />
      {form && data && (
        <AuditForm year={year} edit={form.edit} kind={kind} rights={rights}
          ctx={{ areas, checklist: data.checklist, team: data.team, plans: data.plans, duePlans: data.duePlans, pass: data.pass, scoresOf: () => form.scores, issuesOf: () => form.issues || {} }}
          onClose={() => setForm(null)} onSaved={() => { setForm(null); reload(); }} />
      )}
    </>
  );
  return { tools, body };
}
