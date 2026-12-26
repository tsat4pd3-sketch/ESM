/* ══ 👥 ทีมกิจกรรม (กิจกรรมที่ใช้ตารางกลาง act_team · 29/11) — Setting = ตาราง + เพิ่ม/แก้ไข/ลบ/คัดลอกปีก่อน · Dashboard = ผังทีม (ดูอย่างเดียว) ══
   โครงทีมเดียวกันทุกกิจกรรม (คำสั่ง user 29/11): ส่วน 1 คณะกรรมการ (ทีมว่าง) = ประธาน · รองประธาน · ผู้ประสานงาน · ที่ปรึกษา
   ส่วน 2 ทีมย่อย (ชื่อทีม) = หัวหน้าทีม · รองหัวหน้าทีม · สมาชิก · ผังวาดด้วย <TeamOrgChart> + `buildTeamChart` ของกลาง
   · คนเลือกจากทะเบียนพนักงาน (FormModal type person) · ชื่อทีมพิมพ์เอง (มีรายการทีมที่ใช้อยู่ให้เลือก) */
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import { toast } from '../components/Toast';
import TeamOrgChart from '../components/TeamOrgChart';
import { tr } from './i18n';
import { yearDisplay } from './dateFormat';
import { checkWrite, checkWriteRows } from './dbWrite';
import { askConfirm } from './askConfirm';
import { buildTeamChart } from './teamChart';
import { FormModal, Table5s } from '../pages/activity5s/setting';
import { missingField, stamp } from '../pages/activity5s/sections';

const COMMITTEE = [
  { value: 'chairman', label: 'ประธาน' }, { value: 'vice', label: 'รองประธาน' },
  { value: 'admin', label: 'ผู้ประสานงาน' }, { value: 'advisor', label: 'ที่ปรึกษา' },
];
const SUB = [{ value: 'chairman', label: 'หัวหน้าทีม' }, { value: 'vice', label: 'รองหัวหน้าทีม' }, { value: 'member', label: 'สมาชิก' },
  { value: 'auditor', label: 'ผู้ตรวจ' }, { value: 'owner', label: 'ผู้รับผิดชอบพื้นที่' }];   // 26/12 ใช้กับตรวจประเมินกลาง (/activity-audit)
const STATUS = [{ value: 'Active', label: 'ใช้งาน' }, { value: 'Inactive', label: 'ปิด' }];
const roleLabel = (role, unit) => (unit ? SUB : COMMITTEE).find(r => r.value === role)?.label || role;
const txt = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
const keyOf = (r) => [r.activity, r.year, r.employee_code, r.role, r.unit || '-', ...(r.act_area ? [r.act_area] : [])].join('|');
const areaName = (areas, id) => { const a = areas.find(x => x.act_area === id); return a ? `${a.area_code} ${a.act_area_name}` : ''; };

function teamCfg(activity, units, areas) {
  return {
    dbTable: 'act_team', key: 'act_team',
    columns: [
      { key: 'employee_code', label: 'รหัส', mono: true, width: 90 },
      { key: 'employee_name', label: 'ชื่อ', render: (r) => r.employee_name || '-' },
      { key: 'unit', label: 'ทีม', render: (r) => r.unit || tr('คณะกรรมการ') },
      { key: 'role', label: 'บทบาท', render: (r) => tr(roleLabel(r.role, r.unit)) },
      { key: 'act_area', label: 'พื้นที่', render: (r) => areaName(areas, r.act_area) || '-' },
      { key: 'department', label: 'หน่วยงาน', render: (r) => r.department || '-' },
      { key: 'status', label: 'สถานะ', render: (r) => tr(STATUS.find(s => s.value === r.status)?.label || r.status) },
    ],
    fields: [
      { key: 'employee_code', label: 'พนักงาน', type: 'person', required: true, wide: true },
      { key: 'unit', label: 'ทีม', type: 'select', allowEmpty: true, required: true,
        options: (f) => [{ value: '', label: 'คณะกรรมการ' }, ...[...new Set([...units, ...(f.unit ? [f.unit] : [])])].map(u => ({ value: u, label: u })), { value: '__new', label: 'ทีมใหม่…' }] },
      { key: 'new_unit', label: 'ชื่อทีมใหม่', placeholder: 'เช่น ทีมตรวจประเมิน', showIf: (f) => f.unit === '__new', required: true },
      { key: 'role', label: 'บทบาท', type: 'select', required: true, options: (f) => (f.unit ? SUB : COMMITTEE) },
      { key: 'act_area', label: 'พื้นที่', type: 'area', showIf: (f) => f.role === 'owner', required: true },
      { key: 'department', label: 'หน่วยงาน', placeholder: 'เช่น PD1' },
      { key: 'status', label: 'สถานะ', type: 'select', options: STATUS, required: true },
    ],
    blank: (year) => ({ year, employee_code: '', employee_name: '', unit: '', new_unit: '', role: 'chairman', act_area: '', department: '', status: 'Active' }),
    toRow: (f) => {
      const unit = f.unit === '__new' ? txt(f.new_unit) : txt(f.unit);
      const row = { activity, year: Number(f.year), employee_code: f.employee_code.trim(), employee_name: txt(f.employee_name), role: f.role, unit, act_area: f.role === 'owner' ? txt(f.act_area) : null, department: txt(f.department), status: f.status };
      return { ...row, team_key: keyOf(row) };
    },
    check: (f) => {
      if (!/^\d{7}$/.test(String(f.employee_code).trim())) return 'เลือกพนักงานจากทะเบียน (รหัส 7 หลัก)';
      if (f.unit === '__new' && !txt(f.new_unit)) return 'ใส่ชื่อทีมใหม่';
      if (f.role === 'owner' && !txt(f.act_area)) return 'เลือกพื้นที่ที่รับผิดชอบ';
      const unit = f.unit === '__new' ? f.new_unit : f.unit;
      return (unit ? SUB : COMMITTEE).some(r => r.value === f.role) ? null : 'บทบาทไม่ตรงกับทีมที่เลือก — เลือกบทบาทใหม่';
    },
    name: (r) => `${r.employee_code} ${r.employee_name || ''}`.trim(),
    search: (r) => `${r.employee_code} ${r.employee_name || ''} ${r.unit || ''} ${tr(roleLabel(r.role, r.unit))} ${areaName(areas, r.act_area)} ${r.department || ''}`,
  };
}

/** @param {{ activity: string, year: number, yearPick: any, canEdit: boolean, tick: number, q: string, reload: () => void, active: boolean, view?: 'table'|'chart', committeeTitle?: string }} p */
export default function useTeamSetting({ activity, year, yearPick, canEdit: canAll, tick, q, reload, active, view = 'table', committeeTitle }) {
  const key = `${activity}|${year}|${tick}`;
  const [got, setGot] = useState({ key: null, rows: [], err: '' });
  const [pick, setPick] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!active || !activity) return undefined;
    supabase.from('act_team').select('*').eq('activity', activity).eq('year', year).order('unit', { nullsFirst: true }).order('role').order('employee_code')
      .then(({ data, error }) => { if (alive) setGot({ key, rows: error ? [] : (data || []), err: error ? error.message : '' }); });
    return () => { alive = false; };
  }, [activity, year, key, active]);
  /* 26/12 คณะกรรมการแก้ทีมของกิจกรรมตัวเองได้ (ปีนี้ หรือปีถัดไปที่ยังไม่มีทีม) — ด่านจริง = policy `act_team_committee_write` */
  const [ext, setExt] = useState({ scope: null, manage: false, areas: [] });
  const scope = `${activity}|${year}`;
  useEffect(() => {
    let alive = true;
    if (!active || !activity) return undefined;
    Promise.all([supabase.rpc('chk_rights', { p_activity: activity, p_year: year }), supabase.from('act02_area').select('act_area, area_code, act_area_name').eq('status', 'Active').order('area_code')])
      .then(([r, a]) => { if (alive) setExt({ scope, manage: !r.error && !!r.data?.manage, areas: a.data || [] }); });
    return () => { alive = false; };
  }, [activity, year, scope, active]);
  const canEdit = canAll || (ext.scope === scope && ext.manage);
  const areas = ext.areas;
  const rows = useMemo(() => (got.key === key ? got.rows : []), [got, key]);
  const loading = active && got.key !== key;
  const units = useMemo(() => [...new Set(rows.map(r => r.unit).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'th')), [rows]);
  const cfg = useMemo(() => teamCfg(activity, units, areas), [activity, units, areas]);
  const needle = q.trim().toLowerCase();
  const shown = needle ? rows.filter(r => cfg.search(r).toLowerCase().includes(needle)) : rows;
  const current = rows.find(r => r.act_team === pick) || null;

  const openAdd = () => setForm({ mode: 'add', value: cfg.blank(year) });
  const openEdit = (r) => setForm({ mode: 'edit', id: r.act_team, value: { ...Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? '' : String(v)])), new_unit: '' } });
  const save = async () => {
    const v = form.value;
    const miss = missingField(cfg, v) || (cfg.check(v) ? tr(cfg.check(v)) : null);
    if (miss) { toast.error(miss); return; }
    const row = { ...cfg.toRow(v), ...stamp() };
    setBusy(true);
    const res = form.mode === 'add'
      ? await supabase.from('act_team').insert([row]).select('act_team')
      : await supabase.from('act_team').update(row).eq('act_team', form.id).select('act_team');
    setBusy(false);
    const label = form.mode === 'add' ? tr('เพิ่ม') : tr('บันทึก');
    if (form.mode === 'add' ? !checkWrite(res, label) : !checkWriteRows(res, label)) return;
    toast.success(`${label} ${cfg.name(row)} ${tr('แล้ว')}`);
    setForm(null); setPick(res.data?.[0]?.act_team ?? null); reload();
  };
  const remove = async () => {
    if (!current) return;
    if (!await askConfirm(`${tr('ลบ')} "${cfg.name(current)}" ${tr('ออกจากทีม')} ?`)) return;
    const res = await supabase.from('act_team').delete().eq('act_team', current.act_team).select('act_team');
    if (!checkWriteRows(res, tr('ลบ'))) return;
    toast.success(`${tr('ลบ')} ${cfg.name(current)} ${tr('แล้ว')}`);
    setPick(null); reload();
  };
  /* ตั้งทีมปีใหม่ = คัดลอกคนที่ใช้งานของปีก่อน (ที่มีแล้วข้าม) */
  const copyPrev = async () => {
    const prev = year - 1;
    const { data, error } = await supabase.from('act_team').select('employee_code, employee_name, role, unit, act_area, department, status').eq('activity', activity).eq('year', prev).eq('status', 'Active');
    if (error) { toast.error(`${tr('อ่านทีมปีก่อนไม่ได้')}: ${error.message}`); return; }
    if (!data?.length) { toast.info(`${tr('ปี')} ${yearDisplay(prev)} ${tr('ยังไม่มีทีม')}`); return; }
    const have = new Set(rows.map(r => r.team_key));
    const add = data.map(r => ({ ...r, activity, year })).map(r => ({ ...r, team_key: keyOf(r), ...stamp() })).filter(r => !have.has(r.team_key));
    if (!add.length) { toast.info(tr('ทุกคนของปีก่อนอยู่ในปีนี้แล้ว')); return; }
    if (!await askConfirm(`${tr('คัดลอกทีมจากปี')} ${yearDisplay(prev)} ${tr('มาปี')} ${yearDisplay(year)} ${add.length} ${tr('คน')} ?`)) return;
    setBusy(true);
    const res = await supabase.from('act_team').insert(add).select('act_team');
    setBusy(false);
    if (checkWrite(res, tr('คัดลอกทีม'))) toast.success(`${tr('คัดลอกแล้ว')} ${res.data?.length ?? add.length} ${tr('คน')}`);
    reload();
  };

  const why = !canEdit ? 'ไม่มีสิทธิ์แก้ทีม' : 'คลิกเลือกแถวก่อน';
  /* ป้ายไทยล้วน — ToolBar แปลตอนวาด · Dashboard (view chart) = ดูอย่างเดียว ไม่มีปุ่มแก้ */
  const tools = view === 'chart' ? [] : [
    { key: 'add', label: 'เพิ่ม', onClick: openAdd, disabled: !canEdit, why },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !(canEdit && current), why },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(canEdit && current), why },
    { key: 'import', label: 'คัดลอกทีมจากปีที่แล้ว', onClick: copyPrev, disabled: !canEdit || busy, why: !canEdit ? why : 'กำลังทำงาน…' },
  ];

  const chart = useMemo(() => buildTeamChart(shown.filter(r => r.status === 'Active'), {
    teams: units.map(u => ({ key: u, label: u })), sub: (r) => (r.act_area ? areaName(areas, r.act_area) : r.department || ''), memberTitle: (r) => roleLabel(r.role, r.unit),
  }), [shown, units, areas]);

  const body = (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{loading ? tr('กำลังโหลด…') : `${shown.length} ${tr('คน')}`}</span>
      </div>
      {got.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{got.err}</div>}
      {view === 'chart'
        ? (loading ? null : <TeamOrgChart committee={chart.committee} teams={chart.teams} committeeTitle={committeeTitle} />)
        : <>
          {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ทีม')}</div>}
          <Table5s cfg={cfg} rows={shown} ctx={{}} selected={pick} onSelect={setPick} onOpen={(r) => canEdit && openEdit(r)}
            empty={loading ? tr('กำลังโหลด…') : tr(canEdit ? 'ยังไม่มีทีมของปีนี้ — กด เพิ่ม หรือ คัดลอกทีมจากปีที่แล้ว' : 'ยังไม่มีทีมของปีนี้')} />
        </>}
      {form && view !== 'chart' && (
        <FormModal cfg={cfg} mode={form.mode} value={form.value} busy={busy} areas={areas}
          onChange={(next) => setForm(f => ({ ...f, value: typeof next === 'function' ? next(f.value) : next }))}
          onSave={save} onClose={() => setForm(null)} />
      )}
    </>
  );
  return { tools, body, rows, loading };
}
