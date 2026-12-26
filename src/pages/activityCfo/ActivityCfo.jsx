/* ══ 🌍 กิจกรรม CFO — Carbon Footprint for Organization (/activity-cfo) · ยกจากเว็บ TSAT4 Activity "CFO" (2026-11-29 · คำสั่ง user · loop smf01) ══
   โครงเดียวกับ 5S / Smart Factory: Dashboard / Edit Data / Setting สลับที่ Sub Bar (`?tab=`) · Detail Bar = `?sec=`
   · รอบ 1: Dashboard = กลยุทธ์ · ภาพรวม (tCO₂e ต่อ Scope เทียบปีฐาน) · ความครบรายกิจกรรม · แผนงาน (Gantt แก้ได้) · ทีม
            Setting = กลยุทธ์ · ทีม · แผนงาน · กิจกรรม · ค่าตั้งต้น
   · รอบถัดไป: Edit Data (บันทึกรายเดือน + ยืนยันเดือน + Import SAP) · Emission Factor (ตารางอ้างอิง TGO/CFP) · ฟอร์ม TGO Fr-01…Fr-04.2
   · 05/12: Setting → มิเตอร์ไฟฟ้า (act08_meter) · Edit Data → บิลค่าไฟ Scope 2 (elecBillUi.jsx · คีย์มือ + แนบรูปบิล · Import/Export Excel)
   · ข้อมูล: ตาราง act08_* + view act08_v_entry (MAIN · migration 20261129_act08_cfo_main.sql) · เขียน = สิทธิ์ `act_cfo:manage`
   · ตาราง/ฟอร์มใช้ของ 5S (`Table5s` · `FormModal`) · แผนงาน = `usePlanSetting` (act_task · activity act08) — ห้ามก๊อปแยก */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Page from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import { toast } from '../../components/Toast';
import { UserContext } from '../../App';
import { supabase } from '../../supabaseClient';
import useTabParam from '../../utils/useTabParam';
import useStrategySetting from '../../utils/useStrategySetting';
import usePlanSetting from '../../utils/usePlanSetting';
import { useNavSubItems } from '../../utils/navSubItems';
import { ACTIVITY_TABS } from '../../utils/activityPages';
import { canActShared, canSeeded } from '../../utils/permissions';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { yearDisplay } from '../../utils/dateFormat';
import useLang from '../../utils/useLang';
import { FormModal, Table5s } from '../activity5s/setting';
import { missingField, stamp } from '../activity5s/sections';
import { ACT_CODE, DASH_SECTIONS, EDIT_SECTIONS, PERM, SETTING_SECTIONS, teamKey } from './labels.js';
import { sectionsFor } from './sections.js';
import DashboardCfo from './Dashboard';
import useEditCfo from './useEditCfo';
import useElecBill from './elecBillUi';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

const THIS_YEAR = new Date().getFullYear();
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };

export default function ActivityCfo() {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const { role } = useContext(UserContext);
  const canEdit = canSeeded(PERM[0], PERM[1], role);
  /* กลยุทธ์ใช้สิทธิ์เดียวกับ RLS ของ act_strategy (act_5s:manage ชั่วคราวทุกกิจกรรม) */
  const st = useStrategySetting(ACT_CODE, 'CFO', canActShared(ACT_CODE, role));
  const [tab, setTab] = useTabParam(ACTIVITY_TABS.map(t => t.key), ACTIVITY_TABS[0].key);
  const [sp] = useSearchParams();

  const sections = useMemo(() => {
    const list = tab === 'setting' ? SETTING_SECTIONS : tab === 'dashboard' ? DASH_SECTIONS : EDIT_SECTIONS;
    return list.map(s => ({ key: s.key, label: tr(s.label) }));
  }, [tab, tr]);
  useNavSubItems(pathname, tab, 'sec', sections, { all: false });
  const sec = sections.find(s => s.key === sp.get('sec'))?.key || sections[0]?.key || null;

  const [year, setYear] = useState(THIS_YEAR);
  const [q, setQ] = useState('');
  const [tick, setTick] = useState(0);
  const askedRefresh = useRef(false);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const refresh = useCallback(() => { askedRefresh.current = true; setTick(t => t + 1); }, []);
  const doneRefresh = useCallback((err) => {
    if (!askedRefresh.current) return;
    askedRefresh.current = false;
    if (err) toast.error(`${tr('รีเฟรชไม่สำเร็จ')}: ${err}`); else toast.success(tr('รีเฟรชข้อมูลแล้ว'));
  }, [tr]);

  /* ตัวเลือกในฟอร์ม (Setting): EF ที่มี · EF SAP · ค่าตั้งต้น */
  const [opts, setOpts] = useState({ key: null, efs: [], usageEfs: [], settings: {}, activities: [], err: '' });
  const optKey = `${tick}`;
  const needOpts = tab === 'setting' && (sec === 'activity' || sec === 'config' || sec === 'meter');
  useEffect(() => {
    let alive = true;
    if (!needOpts) return undefined;
    Promise.all([
      supabase.from('act08_ef').select('id, scope_code, name, unit, kgco2e, status').order('scope_code').order('id'),
      supabase.from('act08_usage_ef').select('id, name, unit, status').order('id'),
      supabase.from('act08_setting').select('key, value'),
      supabase.from('act08_activity').select('id, department, name, ef_id, calc, status').order('department').order('id'),
    ]).then(([e, u, s, a]) => {
      if (alive) setOpts({ key: optKey, efs: e.data || [], usageEfs: u.data || [], settings: Object.fromEntries((s.data || []).map(r => [r.key, r.value])), activities: a.data || [], err: e.error?.message || u.error?.message || s.error?.message || a.error?.message || '' });
    });
    return () => { alive = false; };
  }, [optKey, needOpts]);
  const SECTIONS = useMemo(() => sectionsFor({ efs: opts.efs, usageEfs: opts.usageEfs, settings: opts.settings, activities: opts.activities }), [opts.efs, opts.usageEfs, opts.settings, opts.activities]);
  const planSec = sec === 'plan' && (tab === 'setting' || tab === 'dashboard');
  const cfg = tab === 'setting' && sec && !planSec ? SECTIONS[sec] || null : null;

  const scope = cfg ? `${sec}|${cfg.yearly ? year : '-'}` : '';
  const [got, setGot] = useState({ scope: null, rows: [], err: '' });
  const [pick, setPick] = useState({ scope: '', id: null });
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!cfg || cfg.virtual) return undefined;
    let qy = supabase.from(cfg.dbTable).select(cfg.select);
    if (cfg.yearly) qy = qy.eq('year', year);
    for (const [col, asc] of cfg.order) qy = qy.order(col, { ascending: asc, nullsFirst: false });
    qy.then(({ data, error }) => {
      if (!alive) return;
      setGot({ scope, rows: error ? [] : (data || []), err: error ? error.message : '' });
      doneRefresh(error?.message);
    });
    return () => { alive = false; };
  }, [cfg, year, tick, scope, doneRefresh]);
  const loading = !!cfg && (cfg.virtual ? opts.key !== optKey : got.scope !== scope);
  const rows = useMemo(() => (cfg?.virtual ? cfg.rows() : got.scope === scope ? got.rows : []), [got, scope, cfg]);
  const err = (needOpts ? opts.err : '') || (got.scope === scope ? got.err : '');
  const picked = pick.scope === scope ? pick.id : null;
  const setPicked = (id) => setPick({ scope, id });

  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!cfg || !n) return rows;
    return rows.filter(r => cfg.search(r).toLowerCase().includes(n));
  }, [rows, q, cfg]);
  const current = rows.find(r => cfg && r[cfg.key] === picked) || null;

  const openAdd = () => setForm({ mode: 'add', value: cfg.blank(year, rows) });
  const openEdit = (r) => setForm({ mode: 'edit', value: Object.fromEntries(Object.entries(r).map(([k, v]) => [k, v == null ? '' : String(v)])), id: r[cfg.key] });

  const save = async () => {
    const v = form.value;
    const bad = cfg.check(v, rows);
    const miss = missingField(cfg, v) || (bad ? tr(bad) : null);
    if (miss) { toast.error(miss); return; }
    const row = cfg.toRow(v);
    setBusy(true);
    let res;
    if (cfg.virtual) {
      /* ค่าตั้งต้น: ว่าง = ลบคีย์ (กลับไปใช้ค่าเดิมของระบบ) · มีค่า = upsert ด้วย pk key */
      res = row.value === ''
        ? await supabase.from(cfg.dbTable).delete().eq('key', row.key).select('key')
        : await supabase.from(cfg.dbTable).upsert([row], { onConflict: 'key' }).select('key');
    } else {
      const full = { ...row, ...(cfg.dbTable === 'act08_activity' ? {} : stamp()) };
      res = form.mode === 'add'
        ? await supabase.from(cfg.dbTable).insert([full]).select(cfg.key)
        : await supabase.from(cfg.dbTable).update(full).eq(cfg.key, form.id).select(cfg.key);
    }
    setBusy(false);
    const label = form.mode === 'add' ? tr('เพิ่ม') : tr('บันทึก');
    if (cfg.virtual && row.value === '' ? !checkWrite(res, label) : form.mode === 'add' ? !checkWrite(res, label) : !checkWriteRows(res, label)) return;
    toast.success(`${label} ${cfg.name(cfg.virtual ? current || row : cfg.toRow(v))} ${tr('แล้ว')}`);
    setForm(null); setPicked(res.data?.[0]?.[cfg.key] ?? (cfg.virtual ? row.key : null)); reload();
  };

  /* ตั้งทีมปีใหม่: คัดลอกทีมที่ใช้งานของปีก่อน · ที่มีแล้วข้าม · ถามยืนยันพร้อมจำนวน */
  const copyPrevTeam = async () => {
    const prev = year - 1;
    const { data, error } = await supabase.from('act08_team').select('employee_code, employee_name, role, department, status').eq('year', prev).eq('status', 'Active');
    if (error) { toast.error(`${tr('อ่านข้อมูลปีก่อนไม่ได้')}: ${error.message}`); return; }
    if (!data?.length) { toast.info(`${tr('ปี')} ${yearDisplay(prev)} ${tr('ยังไม่มีทีม')}`); return; }
    const have = new Set(rows.map(r => r.team_key));
    const add = data.map(r => ({ ...r, year })).map(r => ({ ...r, team_key: teamKey(r), ...stamp() })).filter(r => !have.has(r.team_key));
    if (!add.length) { toast.info(tr('ทุกรายการของปีก่อนอยู่ในปีนี้แล้ว')); return; }
    if (!await askConfirm(`${tr('คัดลอกทีมจากปี')} ${yearDisplay(prev)} ${tr('มาปี')} ${yearDisplay(year)} ${add.length} ${tr('รายการ')} ?`)) return;
    setBusy(true);
    const res = await supabase.from('act08_team').insert(add).select('act_team');
    setBusy(false);
    if (!checkWrite(res, tr('คัดลอกจากปีก่อน'))) return;
    toast.success(`${tr('คัดลอกแล้ว')} ${res.data?.length ?? add.length} ${tr('รายการ')}`);
    reload();
  };

  /* ลบ: กิจกรรมที่มีข้อมูลรายเดือนแล้วลบไม่ได้ (FK) ⇒ บอกให้ปิด (Inactive) แทน · ค่าตั้งต้น = ล้างค่า */
  const remove = async () => {
    if (!current) return;
    if (cfg.virtual) { setForm({ mode: 'edit', value: { ...current, value: '' }, id: current.key }); return; }
    if (cfg.dbTable === 'act08_activity') {
      const used = await supabase.from('act08_entry').select('id', { count: 'exact', head: true }).eq('activity_id', current.id);
      if (used.error) { toast.error(`${tr('ตรวจข้อมูลรายเดือนไม่ได้')}: ${used.error.message}`); return; }
      if (used.count) { toast.error(`${tr('กิจกรรมนี้มีข้อมูลรายเดือนแล้ว')} ${used.count} ${tr('เดือน — ลบไม่ได้ ให้แก้สถานะเป็น "ปิด" แทน')}`); return; }
    }
    if (cfg.dbTable === 'act08_meter') {
      const used = await supabase.from('act08_elec_bill').select('id', { count: 'exact', head: true }).eq('meter_id', current.id);
      if (used.error) { toast.error(`${tr('ตรวจบิลของมิเตอร์ไม่ได้')}: ${used.error.message}`); return; }
      if (used.count) { toast.error(`${tr('มิเตอร์นี้มีบิลแล้ว')} ${used.count} ${tr('ใบ — ลบไม่ได้ ให้แก้สถานะเป็น "ปิด" แทน')}`); return; }
    }
    if (!await askConfirm(`${tr('ลบ')} "${cfg.name(current)}" ?`)) return;
    const res = await supabase.from(cfg.dbTable).delete().eq(cfg.key, current[cfg.key]).select(cfg.key);
    if (!checkWriteRows(res, tr('ลบ'))) return;
    toast.success(`${tr('ลบ')} ${cfg.name(current)} ${tr('แล้ว')}`);
    setPicked(null); reload();
  };

  const years = [THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2];
  const yearPick = (
    <select style={sel} value={year} onChange={e => setYear(Number(e.target.value))} aria-label={tr('ปี')}>
      {years.map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}
    </select>
  );

  /* แผนงาน = ของกลาง (act_task · activity act08) · Setting = ตาราง · Dashboard = Gantt แก้ได้ */
  const plan = usePlanSetting({ dbTable: 'act_task', activity: ACT_CODE, year, yearPick, canEdit: canActShared(ACT_CODE, role), tick, q, reload,
    onLoaded: planSec ? doneRefresh : undefined, active: planSec, noPermText: 'ไม่มีสิทธิ์แก้แผนงาน', view: tab === 'dashboard' ? 'gantt' : 'table' });

  /* Edit Data → บันทึกรายเดือน (29/11) */
  const ed = useEditCfo({ sec, tab, year, yearPick, canEdit, tick, q, reload, onLoaded: tab === 'edit' && sec === 'entry' ? doneRefresh : undefined });
  /* Edit Data → บิลค่าไฟ Scope 2 (05/12) */
  const eb = useElecBill({ sec, tab, year, yearPick, canEdit, tick, q, reload, onLoaded: tab === 'edit' && sec === 'bill' ? doneRefresh : undefined });

  const tableSec = !!cfg;
  const strategySec = tab === 'setting' && sec === 'strategy';
  const why = !canEdit ? 'ไม่มีสิทธิ์แก้ CFO' : 'คลิกเลือกแถวในตารางก่อน';
  /* ป้ายเป็นไทยล้วน — ToolBar แปลตอนวาด · ปุ่มจาง = บอกเหตุผลที่ title */
  const tools = tab === 'edit' ? [{ key: 'refresh', label: 'รีเฟรช', onClick: refresh }, ...ed.tools, ...eb.tools]
    : planSec ? [{ key: 'refresh', label: 'รีเฟรช', onClick: refresh }, ...plan.tools]
    : strategySec ? [{ key: 'refresh', label: 'รีเฟรช', onClick: st.reload }, ...st.tools]
    : [
      { key: 'refresh', label: 'รีเฟรช', onClick: refresh },
      { key: 'add', label: 'เพิ่ม', onClick: openAdd, disabled: !(tableSec && !cfg?.virtual && canEdit), why: !tableSec || cfg?.virtual ? 'ส่วนนี้ไม่มีตารางให้เพิ่ม' : why },
      { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !(tableSec && canEdit && current), why },
      { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(tableSec && canEdit && current), why },
    ];

  return (
    <Page top="flush">
      <PageHeader layout="std" icon="🌍" title="CFO" tabs={ACTIVITY_TABS} tab={tab} onTab={setTab} tools={tools} />
      {/* 🔍 ช่องค้นหาซ่อน — ปุ่ม 🔍 บน Tool Bar พิมพ์ลงช่องนี้ (data-tool-search · แบบเดียวกับ 5S) */}
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={tab === 'dashboard' || planSec ? { display: 'flex', flexDirection: 'column', gap: 12 } : card}>
        {tab === 'dashboard' && sec && !planSec && <DashboardCfo sec={sec} year={year} yearPick={yearPick} tick={tick} q={q} onLoaded={doneRefresh} />}

        {tab === 'edit' && ed.body}
        {tab === 'edit' && eb.body}

        {strategySec && st.body}
        {planSec && plan.body}

        {cfg && (
          <>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {cfg.yearly && yearPick}
              {sec === 'team' && canEdit && (
                <BusyButton onClick={copyPrevTeam} disabled={busy || loading} title={tr('คัดลอกคนที่ใช้งานของปีก่อนมาปีนี้ (ที่มีแล้วข้าม)')}>
                  <Icon glyph="📋" size="1em" /> {tr('คัดลอกจากปีที่แล้ว')}
                </BusyButton>
              )}
              <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{loading ? tr('กำลังโหลด…') : `${shown.length} ${tr('รายการ')}`}</span>
              {sec === 'activity' && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('EF เลือกจากที่มีอยู่ · เพิ่ม EF ใหม่จากตาราง TGO / CFP = หน้า Emission Factor (รอบถัดไป)')}</span>}
            </div>
            {!canEdit && (
              <div style={{ fontSize: 12, color: 'var(--amber)' }}>
                {tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ข้อมูล CFO (สิทธิ์ "act_cfo:manage" · ผู้ดูแลระบบเปิดให้ที่หน้าสิทธิ์)')}
              </div>
            )}
            {err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{err}</div>}
            <Table5s cfg={cfg} rows={shown} ctx={{}} selected={picked} onSelect={setPicked}
              onOpen={(r) => canEdit && openEdit(r)} empty={loading ? tr('กำลังโหลด…') : tr('ยังไม่มีรายการ')} />
          </>
        )}
      </div>

      {form && cfg && (
        <FormModal cfg={cfg} mode={form.mode} value={form.value} busy={busy}
          onChange={(next) => setForm(f => ({ ...f, value: typeof next === 'function' ? next(f.value) : next }))}
          onSave={save} onClose={() => setForm(null)} />
      )}
    </Page>
  );
}
