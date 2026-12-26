/* ══ ♻️ กิจกรรม 5S (/activity-5s) — ยกจากระบบ Core (2026-11-27 · คำสั่ง user "ยก 5ส ที่เราสร้าง ก๊อปไปสร้างใน ESM" · loop smf01) ══
   โครงเดียวกับหน้ากิจกรรมอื่น (`pages/Activity.jsx`): ส่วน Dashboard / Edit Data / Setting สลับที่ Sub Bar (`?tab=`) ·
   Detail Bar = ส่วนย่อย (`?sec=`) · Tool Bar ตำแหน่งตายตัว (รีเฟรช · เพิ่ม · แก้ไข · ลบ — 🔍 ของ Tool Bar หาช่องค้นหาในการ์ดเอง)
   · รอบ 1 (27/11): Setting = พื้นที่ · ทีม · หัวข้อตรวจ · แผนตรวจ · เกณฑ์ผ่าน
   · รอบ 2 (27/11): Dashboard = กลยุทธ์ · ภาพรวม · อันดับ · ผู้ตรวจ · แผนงาน · ทีม (`Dashboard.jsx` + สูตร `dash.js`) · Edit Data = รอบถัดไป
   · ข้อมูล: ตาราง act02_* (MAIN · migration 20261127_act02_5s_main.sql) · เขียน = สิทธิ์ `act_5s:manage` (RLS has_perm คีย์เดียวกัน)
   · ปีเลือกในการ์ด (ไม่ใช้ `filters=` — มี filters แล้ว Tool Bar/Detail Bar ไม่ค้าง ตามกติกา PageHeader std) */
import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Page from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import { toast } from '../../components/Toast';
import { UserContext } from '../../App';
import { supabase } from '../../supabaseClient';
import useTabParam from '../../utils/useTabParam';
import { useNavSubItems } from '../../utils/navSubItems';
import { ACTIVITY_TABS } from '../../utils/activityPages';
import { canSeeded, myAppointment } from '../../utils/permissions';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { yearDisplay } from '../../utils/dateFormat';
import useLang from '../../utils/useLang';
import { ACT_CODE, AUDIT_SEC_TYPE, AUDIT_TEAMS, DASH_SECTIONS, EDIT_SECTIONS, PERM, SETTING_SECTIONS, TEAM_UNITS, teamKey } from './labels';
import Dashboard5s from './Dashboard';
import { FormModal, Table5s } from './setting';
import useStrategySetting from '../../utils/useStrategySetting';
import usePlanSetting from '../../utils/usePlanSetting';
import useEdit5s from './useEdit5s';
import { exportCommitteeSummary } from './committeeExport';
import useIssues5s, { useIssueRights } from './issues5s';
import useStd5s from './std5s';
import useTraining5s from './training5s';
import { shiftYear, weekOfDate } from './dash.js';
import { SECTIONS, missingField, stamp } from './sections';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

const THIS_YEAR = new Date().getFullYear();
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };

export default function Activity5s() {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const { role } = useContext(UserContext);
  const canEdit = canSeeded(PERM[0], PERM[1], role);
  const st = useStrategySetting(ACT_CODE, '5S', canEdit);   // Setting → กลยุทธ์ (PDF) · ของกลางเดียวกับกิจกรรมอื่น
  const [tab, setTab] = useTabParam(ACTIVITY_TABS.map(t => t.key), ACTIVITY_TABS[0].key);
  const [sp] = useSearchParams();

  const sections = useMemo(() => {
    const list = tab === 'setting' ? SETTING_SECTIONS : tab === 'dashboard' ? DASH_SECTIONS : tab === 'edit' ? EDIT_SECTIONS : [];
    return list.map(s => ({ key: s.key, label: tr(s.label) }));
  }, [tab, tr]);
  useNavSubItems(pathname, tab, 'sec', sections, { all: false });
  /* Dashboard เปิดมาที่ "ภาพรวม" (กลยุทธ์อยู่ซ้ายสุดแต่ไม่ใช่หน้าแรก — แบบเดียวกับ Core) */
  const sec = sections.find(s => s.key === sp.get('sec'))?.key || (tab === 'dashboard' ? 'summary' : sections[0]?.key) || null;
  const cfg = tab === 'setting' && sec ? SECTIONS[sec] : null;

  const [year, setYear] = useState(THIS_YEAR);
  const [q, setQ] = useState('');
  const scope = cfg ? `${sec}|${cfg.yearly ? year : ''}` : '';
  const [got, setGot] = useState({ scope: null, rows: [], err: '' });   // แถวของส่วน/ปีที่โหลดเสร็จล่าสุด
  const [areas, setAreas] = useState([]);
  const [areaErr, setAreaErr] = useState('');
  const [pick, setPick] = useState({ scope: '', id: null });            // แถวที่เลือก (ของส่วน/ปีนี้เท่านั้น)
  const [form, setForm] = useState(null);      // { mode: 'add' | 'edit', value }
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  /* รีเฟรชจากปุ่ม Tool Bar = บอกเมื่อโหลดเสร็จจริง (28/11 คำสั่ง user "กดรีเฟรชแล้วไม่รู้ว่ากด") · บันทึก/ลบ ไม่ต้องบอกซ้ำ (มี toast ของมันแล้ว) */
  const askedRefresh = useRef(false);
  const reload = useCallback(() => setTick(t => t + 1), []);
  const refresh = useCallback(() => { askedRefresh.current = true; setTick(t => t + 1); }, []);
  const doneRefresh = useCallback((err) => {
    if (!askedRefresh.current) return;
    askedRefresh.current = false;
    if (err) toast.error(`${tr('รีเฟรชไม่สำเร็จ')}: ${err}`); else toast.success(tr('รีเฟรชข้อมูลแล้ว'));
  }, [tr]);

  /* พื้นที่ใช้ทุกส่วน (ชื่อพื้นที่ในทีม / แผนตรวจ · ตัวเลือกในฟอร์ม) */
  useEffect(() => {
    let alive = true;
    supabase.from('act02_area').select('act_area, area_code, act_area_name, area_type, status').order('area_code').then(({ data, error }) => {
      if (!alive) return;
      setAreaErr(error ? error.message : '');
      setAreas(data || []);
    });
    return () => { alive = false; };
  }, [tick]);

  useEffect(() => {
    let alive = true;
    if (!cfg) return undefined;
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
  const loading = !!cfg && got.scope !== scope;
  const rows = useMemo(() => (got.scope === scope ? got.rows : []), [got, scope]);
  const err = areaErr || (got.scope === scope ? got.err : '');
  const picked = pick.scope === scope ? pick.id : null;
  const setPicked = (id) => setPick({ scope, id });

  const ctx = useMemo(() => {
    const m = new Map(areas.map(a => [a.act_area, `${a.area_code} ${a.act_area_name}`]));
    return { areaName: (id) => (id ? m.get(id) || '-' : '-') };
  }, [areas]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!cfg || !n) return rows;
    return rows.filter(r => cfg.search(r, ctx).toLowerCase().includes(n));
  }, [rows, q, cfg, ctx]);
  const current = rows.find(r => cfg && r[cfg.key] === picked) || null;

  /* 05/12 รอบ 2: แผนตรวจ — หัวหน้า/รองหัวหน้าทีมตรวจ A–I แก้ได้เฉพาะทีมตัวเอง · ประธาน/รอง/ผู้ประสานงาน/หัวหน้าทีมตรวจประเมิน = ทุกทีม
     (สิทธิ์จาก `act02_issue_rights` · ด่านจริง = policy `act02_audit_plan_team_write` · อ่านสิทธิ์ไม่ได้ = เหลือแค่ act_5s:manage) */
  const rights5 = useIssueRights(year);
  const planSec = sec === 'plan' && tab === 'setting';
  const planTeams = canEdit || rights5.plan_all ? AUDIT_TEAMS : (rights5.plan_teams || []);
  const limitTeams = !canEdit && !rights5.plan_all ? planTeams : null;   // null = ไม่จำกัดทีม
  const secEdit = canEdit || (planSec && planTeams.length > 0);
  const rowEdit = (r) => !!r && (canEdit || (planSec && planTeams.includes(r.team)));
  const noRight = planSec && planTeams.length ? `${tr('วางแผนได้เฉพาะทีม')} ${planTeams.join(', ')}` : 'ไม่มีสิทธิ์แก้ 5S';
  const withTeams = (v) => (planSec && limitTeams ? { ...v, _teams: limitTeams, team: limitTeams.includes(v.team) ? v.team : limitTeams[0] } : v);
  const openAdd = () => setForm({ mode: 'add', value: withTeams(cfg.blank(year, rows)) });
  const openEdit = (r) => {
    const v = Object.fromEntries(Object.entries(r).map(([k, x]) => [k, x == null ? '' : String(x)]));
    setForm({ mode: 'edit', value: withTeams(cfg.toForm ? cfg.toForm(v) : v), id: r[cfg.key] });
  };

  const save = async () => {
    const v = form.value;
    const bad = cfg.check(v, rows);
    const miss = missingField(cfg, v) || (bad ? tr(bad) : null);
    if (miss) { toast.error(miss); return; }
    const row = { ...cfg.toRow(v), ...stamp() };
    setBusy(true);
    const res = form.mode === 'add'
      ? await supabase.from(cfg.dbTable).insert([row]).select(cfg.key)
      : await supabase.from(cfg.dbTable).update(row).eq(cfg.key, form.id).select(cfg.key);
    setBusy(false);
    const label = form.mode === 'add' ? tr('เพิ่ม') : tr('บันทึก');
    if (form.mode === 'add' ? !checkWrite(res, label) : !checkWriteRows(res, label)) return;
    toast.success(`${label} ${cfg.name(cfg.toRow(v), ctx)} ${tr('แล้ว')}`);
    setForm(null); setPicked(res.data?.[0]?.[cfg.key] ?? null); reload();
  };

  /* 📋 ตั้งปีใหม่ — คัดลอกจากปีก่อน: ทีม (28/11 "แต่ละปีมีการจัดตั้งทีม") · หัวข้อตรวจ + แผนตรวจ (05/12 คำสั่ง user)
     · ทีม/หัวข้อตรวจ = เฉพาะที่ "ใช้งาน" · ของที่ปีนี้มีแล้ว (คีย์เดียวกับ unique ของตาราง) ข้าม — ไม่ทับของที่แก้ไว้
     · ถามยืนยันพร้อมจำนวนก่อนเขียน · ตารางปีนี้อ่านไม่ได้ = ไม่คัดลอก (ไม่รู้ว่ามีอะไรแล้ว) · แก้/ลบรายแถวต่อได้ตามปกติ */
  const COPY_PREV = {
    team: { name: 'ทีม', unit: 'คน', cols: 'employee_code, employee_name, role, team, act_area, unit, status', activeOnly: true,
      key: (r) => r.team_key, prep: (r) => ({ ...r, team_key: teamKey(r) }) },
    checklist: { name: 'หัวข้อตรวจ', unit: 'ข้อ', cols: 'item_no, s_group, act_checklist_name, score_max, status', activeOnly: true,
      key: (r) => String(r.item_no) },   // unique (year, item_no)
    /* แผนตรวจ: เลื่อนช่วงวันที่ไป 1 ปี (วันเดียวกัน · 29 ก.พ. → 28) แล้วคิดเดือน/สัปดาห์ใหม่ */
    plan: { name: 'แผนตรวจ', unit: 'รายการ', cols: 'act_area, month, week, round, team, start_date, end_date',
      key: (r) => `${r.act_area}|${r.month}|${r.week}`,   // unique (year, act_area, month, week)
      prep: (r) => {
        const start_date = shiftYear(r.start_date, 1);
        return { ...r, start_date, end_date: shiftYear(r.end_date, 1), month: Number(start_date.slice(5, 7)), week: weekOfDate(start_date) };
      } },
  };
  const copyDef = COPY_PREV[sec] || null;
  const copyPrev = async () => {
    if (!copyDef || !cfg) return;
    if (err) { toast.error(`${tr('อ่านข้อมูลปีนี้ไม่ได้ — ยังคัดลอกไม่ได้')}: ${err}`); return; }
    const prev = year - 1;
    let qy = supabase.from(cfg.dbTable).select(copyDef.cols).eq('year', prev);
    if (copyDef.activeOnly) qy = qy.eq('status', 'Active');
    const { data, error } = await qy;
    if (error) { toast.error(`${tr('อ่าน')}${tr(copyDef.name)}${tr('ปีก่อนไม่ได้')}: ${error.message}`); return; }
    if (!data?.length) { toast.info(`${tr('ปี')} ${yearDisplay(prev)} ${tr('ยังไม่มี')}${tr(copyDef.name)}`); return; }
    const have = new Set(rows.map(copyDef.key));
    const add = data.map(r => (copyDef.prep ? copyDef.prep({ ...r, year }) : { ...r, year })).filter(r => !have.has(copyDef.key(r))).map(r => ({ ...r, ...stamp() }));
    if (!add.length) { toast.info(`${tr('ทุกรายการของปีก่อนอยู่ในปีนี้แล้ว')}`); return; }
    const skip = data.length - add.length;
    if (!await askConfirm(`${tr('คัดลอก')}${tr(copyDef.name)}${tr('จากปี')} ${yearDisplay(prev)} ${tr('มาปี')} ${yearDisplay(year)} ${add.length} ${tr(copyDef.unit)}${skip ? ` (${tr('มีแล้ว ข้าม')} ${skip})` : ''} ?`)) return;
    setBusy(true);
    const res = await supabase.from(cfg.dbTable).insert(add).select(cfg.key);
    setBusy(false);
    if (!checkWrite(res, `${tr('คัดลอก')}${tr(copyDef.name)}`)) return;
    toast.success(`${tr('คัดลอก')}${tr(copyDef.name)}${tr('แล้ว')} ${res.data?.length ?? add.length} ${tr(copyDef.unit)}`);
    reload();
  };

  const remove = async () => {
    if (!current) return;
    if (!await askConfirm(`${tr('ลบ')} "${cfg.name(current, ctx)}" ?`)) return;
    const res = await supabase.from(cfg.dbTable).delete().eq(cfg.key, current[cfg.key]).select(cfg.key);
    if (!checkWriteRows(res, tr('ลบ'))) return;
    toast.success(`${tr('ลบ')} ${cfg.name(current, ctx)} ${tr('แล้ว')}`);
    setPicked(null); reload();
  };

  const years = [THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2];
  const yearPick = (
    <select style={sel} value={year} onChange={e => setYear(Number(e.target.value))} aria-label={tr('ปี')}>
      {years.map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}
    </select>
  );
  /* Setting → แผนงาน (act02_task) — ของกลาง usePlanSetting (ตาราง + ฟอร์ม) */
  /* 29/11: Dashboard → แผนงาน = Gantt ที่ เพิ่ม/แก้ไข/ลบ/คัดลอกจากปีก่อน ได้เลย (ตารางเดียวกับ Setting) */
  const ganttSec = tab === 'dashboard' && sec === 'schedule';
  const taskSec = (tab === 'setting' && sec === 'task') || ganttSec;
  const plan = usePlanSetting({ dbTable: 'act02_task', year, yearPick, canEdit, leadUnits: myAppointment(ACT_CODE).lead, tick, q, reload, onLoaded: taskSec ? doneRefresh : undefined, active: taskSec, noPermText: 'ไม่มีสิทธิ์แก้ 5S', view: ganttSec ? 'gantt' : 'table',
    /* 03/12 (คำสั่ง user): แผนงาน 5 ส่วน = Master Plan + แผนรายทีม (มาตรฐาน · วิชาการ · ประชาสัมพันธ์ · ตรวจประเมิน) · ข้อหลักผูกทีมด้วยคอลัมน์ unit */
    unitOptions: TEAM_UNITS, unitLabel: 'ทีม', planTabs: 'Master Plan' });

  /* Tool Bar: ปุ่มที่ใช้ไม่ได้ในส่วนนี้ = จาง (ไม่ส่ง / disabled) · ไม่มีสิทธิ์ = จาง */
  const tableSec = !!cfg;
  /* ป้ายเป็นไทยล้วน — ToolBar แปลตอนวาดเอง (กฎ i18n-map-label-at-declaration: ห้าม label: tr('…') ที่จุดประกาศ) */
  const strategySec = tab === 'setting' && sec === 'strategy';
  /* Edit Data → ตรวจประเมิน Self | Committee (29/11 · แยกส่วน 05/12) — `useEdit5s.jsx` + ฟอร์ม `auditForm.jsx` */
  const auditKind = tab === 'edit' ? AUDIT_SEC_TYPE[sec] || null : null;
  const issueSec = tab === 'edit' && sec === 'issue';
  const stdSec = tab === 'edit' && sec === 'std';
  const trainSec = tab === 'edit' && sec === 'training';
  const ed = useEdit5s({ tab: auditKind ? 'edit' : '', kind: auditKind, rights: rights5, year, yearPick, areas, canEdit, tick, q, reload, onLoaded: auditKind ? doneRefresh : undefined });
  /* 05/12 Edit Data → Issue ติดตามแก้ไข (`issues5s.jsx`) — เปิดได้ทุกคนที่เข้าหน้า · ปุ่มส่ง/ยืนยันตามสิทธิ์ใน RPC */
  const iss = useIssues5s({ active: issueSec, year, yearPick, areas, tick, q, onLoaded: issueSec ? doneRefresh : undefined });
  /* 05/12 Edit Data → แจ้งปัญหามาตรฐาน (`std5s.jsx`) · อบรมพนักงานใหม่ (`training5s.jsx`) — เขียนผ่าน RPC ตามสิทธิ์ทีม 5S */
  const std = useStd5s({ active: stdSec, year, yearPick, areas, rights: rights5, seeReporter: canSeeded('act_5s', 'reporter_view', role), tick, q, onLoaded: stdSec ? doneRefresh : undefined });
  const trn = useTraining5s({ active: trainSec, rights: rights5, canEdit, tick, q, onLoaded: trainSec ? doneRefresh : undefined });
  const editHook = issueSec ? iss : stdSec ? std : trainSec ? trn : auditKind ? ed : null;
  /* 📑 08/12 Export ฟอร์ม "สรุปผลการตรวจประเมินพื้นที่ 5ส โดยคณะกรรมการ" (Excel + ลายเซ็น) — ปุ่ม Export มาตรฐานของ Dashboard */
  const [exporting, setExporting] = useState(false);
  const exportCommittee = async () => {
    setExporting(true);
    try {
      const r = await exportCommitteeSummary(year);
      if (r.notes.length) toast.info(`${tr('ออกไฟล์แล้ว — มีหมายเหตุท้ายไฟล์')}: ${r.notes.join(' · ')}`);
      else toast.success(tr('ออกไฟล์สรุปผลคณะกรรมการแล้ว'));
    } catch (e) {
      toast.error(`${tr('ออกไฟล์ไม่สำเร็จ')}: ${e?.message || e}`);
    } finally { setExporting(false); }
  };
  const exportTool = tab === 'dashboard'
    ? [{ key: 'export', label: 'Export สรุปผลคณะกรรมการ (Excel)', onClick: exportCommittee, disabled: exporting, why: 'กำลังออกไฟล์…' }] : [];
  const tools = editHook ? [{ key: 'refresh', label: 'รีเฟรช', onClick: refresh }, ...editHook.tools] : taskSec ? [{ key: 'refresh', label: 'รีเฟรช', onClick: refresh }, ...exportTool, ...plan.tools] : strategySec ? [{ key: 'refresh', label: 'รีเฟรช', onClick: st.reload }, ...st.tools] : [
    { key: 'refresh', label: 'รีเฟรช', onClick: refresh },
    ...exportTool,
    /* ปุ่มจาง = บอกเหตุผลที่ title เสมอ (28/11: user กดแล้วไม่รู้ว่าทำไมแก้ไม่ได้ — ที่จริงคือไม่มีสิทธิ์) */
    { key: 'add', label: 'เพิ่ม', onClick: openAdd, disabled: !(tableSec && secEdit), why: !tableSec ? 'ส่วนนี้ไม่มีตารางให้เพิ่ม' : noRight },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !(tableSec && rowEdit(current)), why: !current ? 'คลิกเลือกแถวในตารางก่อน' : noRight },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(tableSec && rowEdit(current)), why: !current ? 'คลิกเลือกแถวในตารางก่อน' : noRight },
  ];


  return (
    <Page top="flush">
      <PageHeader layout="std" icon="♻️" title="5S" tabs={ACTIVITY_TABS} tab={tab} onTab={setTab} tools={tools} />
      {/* 🔍 ช่องค้นหาของหน้า = ซ่อน (28/11 คำสั่ง user "ค้นหาไม่ต้องมีในหน้า ใช้ปุ่ม 🔍 บน Tool Bar") · ปุ่ม 🔍 พิมพ์ลงช่องนี้ (data-tool-search) */}
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      {/* Dashboard = การ์ดย่อยวางบนพื้นหน้าเลย (28/11 คำสั่ง user "ตัดพื้นหลังการ์ด") · Setting/Edit Data = การ์ดเดิม */}
      <div data-activity-card="1" style={tab === 'dashboard' || taskSec ? { display: 'flex', flexDirection: 'column', gap: 12 } : card}>
        {tab === 'dashboard' && sec && !ganttSec && (
          <Dashboard5s sec={sec} year={year} yearPick={yearPick} areas={areas} tick={tick} q={q} onLoaded={doneRefresh} />
        )}

        {editHook?.body}

        {tab === 'setting' && sec === 'strategy' && st.body}
        {taskSec && plan.body}

        {cfg && (
          <>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {cfg.yearly && yearPick}
              {copyDef && canEdit && (
                <BusyButton onClick={copyPrev} disabled={busy || loading || !!err}
                  title={`${tr('คัดลอก')}${tr(copyDef.name)}${tr('ของปีก่อนมาปีนี้ (ที่มีแล้วข้าม)')}`}>
                  <Icon glyph="📋" size="1em" /> {tr('คัดลอกจากปีที่แล้ว')}
                </BusyButton>
              )}
              <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{loading ? tr('กำลังโหลด…') : `${shown.length} ${tr('รายการ')}`}</span>
            </div>
            {!canEdit && (secEdit ? (
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>
                {`${tr('วางแผนตรวจได้เฉพาะทีม')} ${planTeams.join(', ')} (${tr('หัวหน้า/รองหัวหน้าทีมตรวจ')})`}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--amber)' }}>
                {tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ข้อมูล 5S (สิทธิ์ "act_5s:manage" · ผู้ดูแลระบบเปิดให้ที่หน้าสิทธิ์)')}
              </div>
            ))}
            {err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{err}</div>}
            <Table5s cfg={cfg} rows={shown} ctx={ctx} selected={picked} onSelect={setPicked}
              onOpen={(r) => rowEdit(r) && openEdit(r)} empty={loading ? tr('กำลังโหลด…') : tr('ยังไม่มีรายการ')} />
          </>
        )}
      </div>

      {form && cfg && (
        <FormModal cfg={cfg} mode={form.mode} value={form.value} busy={busy} areas={areas}
          onChange={(next) => setForm(f => ({ ...f, value: typeof next === 'function' ? next(f.value) : next }))}
          onSave={save} onClose={() => setForm(null)} />
      )}
    </Page>
  );
}
