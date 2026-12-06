/* ══ 💰 กิจกรรม 100P & CR (act01 · /activity-100p) — 06/12 · loop smf01 · คำสั่ง user ══
   "แต่ละปีจะมีกิจกรรมลดต้นทุน จะมี TSAT-P4 เป็นโปรเจคที่ขึ้นทะเบียนในปีนั้นๆ ลดต้นทุนต่อเดือน · CR ภายใน คือกิจกรรมที่ทำแล้วลดครั้งเดียว
    ฉะนั้น Setting ต้องทำให้เพิ่ม แก้ไข ลบ กิจกรรมได้ · Edit Data คือ Excel หรือ CSV รูปแบบนี้จะมา import export ข้อมูลสรุปรายเดือน · Dashboard สรุปผล 100P&CR"
   · Setting   = โปรเจค TSAT-P4 · โปรเจค CR ภายใน (เพิ่ม/แก้/ลบ · ตาราง/ฟอร์มของกลาง 5S) · ค่าตั้งต้น (เป้า %) · กลยุทธ์/แผนงาน/ทีม = ของกลาง
   · Edit Data = useEdit100p (ยอดลดรายเดือน · ยอดขาย+CR PUR · Import/Export ไฟล์สรุป)
   · Dashboard = Dashboard100p (สรุป 100P & CR · รายโปรเจค) · สูตร/ตัวแกะไฟล์ = p100.js
   · ข้อมูล: act01_project · act01_saving · act01_month · act01_setting (MAIN · migration 20261206_act01_100p_main.sql) · เขียน = act_100p:manage
   · กลยุทธ์/แผนงาน/ทีม ใช้สิทธิ์ act_5s:manage ตาม RLS ของ act_strategy/act_task/act_team (เหมือนหน้ากิจกรรมอื่น) */
import { useCallback, useContext, useMemo, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import Page from '../../components/Page';
import PageHeader from '../../components/PageHeader';
import { StrategyBook } from '../../components/StrategyBook';
import { toast } from '../../components/Toast';
import { UserContext } from '../../App';
import { supabase } from '../../supabaseClient';
import useTabParam from '../../utils/useTabParam';
import useStrategySetting from '../../utils/useStrategySetting';
import usePlanSetting from '../../utils/usePlanSetting';
import useTeamSetting from '../../utils/useTeamSetting';
import { useNavSubItems } from '../../utils/navSubItems';
import { ACTIVITY_TABS } from '../../utils/activityPages';
import { canSeeded } from '../../utils/permissions';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { yearDisplay } from '../../utils/dateFormat';
import useLang from '../../utils/useLang';
import { FormModal, Table5s } from '../activity5s/setting';
import { missingField, stamp } from '../activity5s/sections';
import { ACT_CODE, DASH_SECTIONS, EDIT_SECTIONS, PERM, SETTING_SECTIONS } from './labels.js';
import { sectionsFor } from './sections.js';
import { projectTotals } from './p100.js';
import use100p from './use100p.js';
import { exportXlsx } from './io.js';
import useEdit100p from './useEdit100p';
import Dashboard100p from './Dashboard100p';

const THIS_YEAR = new Date().getFullYear();
const TITLE = '100P & CR';
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 12, minHeight: '60vh' };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const SECTIONS = sectionsFor();
const SHARED = new Set(['strategy', 'plan', 'team']);

export default function Activity100p() {
  const { tr } = useLang();
  const { pathname } = useLocation();
  const { role } = useContext(UserContext);
  const canEdit = canSeeded(PERM[0], PERM[1], role);
  const canShared = canSeeded('act_5s', 'manage', role);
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
  const reload = useCallback(() => setTick(t => t + 1), []);
  const yearPick = (
    <select style={sel} value={year} onChange={e => setYear(Number(e.target.value))} aria-label={tr('ปี')}>
      {[THIS_YEAR + 1, THIS_YEAR, THIS_YEAR - 1, THIS_YEAR - 2].map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}
    </select>
  );

  /* ของกลาง: กลยุทธ์ · แผนงาน · ทีม */
  const sharedSec = SHARED.has(sec) && tab !== 'edit';
  const st = useStrategySetting(ACT_CODE, TITLE, canShared);
  const planSec = sec === 'plan' && sharedSec;
  const teamSec = sec === 'team' && sharedSec;
  const plan = usePlanSetting({ dbTable: 'act_task', activity: ACT_CODE, year, yearPick, canEdit: canShared, tick, q, reload, active: planSec, view: tab === 'dashboard' ? 'gantt' : 'table' });
  const team = useTeamSetting({ activity: ACT_CODE, year, yearPick, canEdit: canShared, tick, q: '', reload, active: teamSec,
    view: tab === 'dashboard' ? 'chart' : 'table', committeeTitle: `${tr('คณะกรรมการ')} ${TITLE}` });

  /* ข้อมูล 100P ทั้งปี (Setting ตาราง · Edit Data · Dashboard ใช้ชุดเดียวกัน) */
  const needData = !sharedSec;
  const data = use100p(year, tick, needData);
  const totals = useMemo(() => projectTotals(data?.savings || []), [data]);

  const cfg = tab === 'setting' && SECTIONS[sec] ? SECTIONS[sec] : null;
  const rows = useMemo(() => {
    if (!cfg || !data) return [];
    if (cfg.virtual) return cfg.rows(data.settings);
    return data.projects.filter(p => p.kind === cfg.kind);
  }, [cfg, data]);
  const shown = useMemo(() => {
    const n = q.trim().toLowerCase();
    return !cfg || !n ? rows : rows.filter(r => cfg.search(r).toLowerCase().includes(n));
  }, [rows, q, cfg]);
  const [pick, setPick] = useState({ scope: '', id: null });
  const scope = `${sec}|${year}`;
  const picked = pick.scope === scope ? pick.id : null;
  const setPicked = (id) => setPick({ scope, id });
  const current = cfg ? rows.find(r => r[cfg.key] === picked) || null : null;
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);

  const openAdd = () => setForm({ mode: 'add', value: cfg.blank(year, rows) });
  const openEdit = (r) => setForm({ mode: 'edit', value: cfg.toForm(r), id: r[cfg.key] });

  const save = async () => {
    const v = form.value;
    const miss = missingField(cfg, v) || (cfg.check(v) ? tr(cfg.check(v)) : null);
    if (miss) { toast.error(miss); return; }
    const row = cfg.toRow(v, year);
    setBusy(true);
    let res;
    if (cfg.virtual) {
      res = row.value === ''
        ? await supabase.from(cfg.dbTable).delete().eq('key', row.key).select('key')
        : await supabase.from(cfg.dbTable).upsert([row], { onConflict: 'key' }).select('key');
    } else {
      const full = { ...row, ...stamp() };
      res = form.mode === 'add'
        ? await supabase.from(cfg.dbTable).insert([full]).select('id')
        : await supabase.from(cfg.dbTable).update(full).eq('id', form.id).select('id');
    }
    setBusy(false);
    const label = form.mode === 'add' ? tr('เพิ่ม') : tr('บันทึก');
    /* ค่าตั้งต้นที่ยังไม่เคยตั้ง แล้วล้างค่า = ลบ 0 แถว (ถูกต้อง) ⇒ นับแถวเฉพาะแก้โปรเจค */
    if (!(form.mode === 'edit' && !cfg.virtual ? checkWriteRows(res, label) : checkWrite(res, label))) return;
    toast.success(`${label} ${cfg.virtual ? cfg.name(current || row) : cfg.name(row)} ${tr('แล้ว')}`);
    setForm(null);
    setPicked(res.data?.[0]?.[cfg.key] ?? (cfg.virtual ? row.key : null));
    reload();
  };

  /* ลบโปรเจค: ยอดลดรายเดือนของโปรเจคถูกลบไปด้วย (FK cascade) ⇒ บอกจำนวนเดือนก่อนยืนยัน · อยากเก็บประวัติ = แก้สถานะเป็น "ปิด" */
  const remove = async () => {
    if (!current) return;
    if (cfg.virtual) { setForm({ mode: 'edit', value: { ...cfg.toForm(current), value: '' }, id: current.key }); return; }
    const n = (data?.savings || []).filter(s => s.project_id === current.id).length;
    if (!await askConfirm(`${tr('ลบ')} "${cfg.name(current)}" ?${n ? ` — ${tr('ยอดลดรายเดือน')} ${n} ${tr('เดือนจะถูกลบไปด้วย (อยากเก็บไว้ให้แก้สถานะเป็น "ปิด" แทน)')}` : ''}`)) return;
    const res = await supabase.from('act01_project').delete().eq('id', current.id).select('id');
    if (!checkWriteRows(res, tr('ลบ'))) return;
    toast.success(`${tr('ลบ')} ${cfg.name(current)} ${tr('แล้ว')}`);
    setPicked(null); reload();
  };

  /* ตั้งโปรเจค 100P ปีใหม่: คัดลอกโปรเจคที่ใช้งานของปีก่อน (ไม่รวมยอดลด) · ที่มีแล้วข้าม */
  const copyPrev = async () => {
    const prev = year - 1;
    const { data: got, error } = await supabase.from('act01_project')
      .select('kind, grp_no, grp_name, item_no, name, material, material_name, owner, department, plan_month, detail, ptype, target, sort_no')
      .eq('year', prev).eq('kind', cfg.kind).eq('status', 'Active');
    if (error) { toast.error(`${tr('อ่านข้อมูลปีก่อนไม่ได้')}: ${error.message}`); return; }
    if (!got?.length) { toast.info(`${tr('ปี')} ${yearDisplay(prev)} ${tr('ยังไม่มีโปรเจค')}`); return; }
    const key = (r) => `${r.item_no || ''}|${r.material || ''}|${r.name}`.toLowerCase();
    const have = new Set(rows.map(key));
    const add = got.filter(r => !have.has(key(r))).map(r => ({ ...r, year, registered: false, progress: null, status: 'Active', ...stamp() }));
    if (!add.length) { toast.info(tr('ทุกรายการของปีก่อนอยู่ในปีนี้แล้ว')); return; }
    if (!await askConfirm(`${tr('คัดลอกโปรเจคจากปี')} ${yearDisplay(prev)} ${tr('มาปี')} ${yearDisplay(year)} ${add.length} ${tr('รายการ')} (${tr('ไม่รวมยอดลด')}) ?`)) return;
    setBusy(true);
    const res = await supabase.from('act01_project').insert(add).select('id');
    setBusy(false);
    if (!checkWrite(res, tr('คัดลอกจากปีก่อน'))) return;
    toast.success(`${tr('คัดลอกแล้ว')} ${res.data?.length ?? add.length} ${tr('รายการ')}`);
    reload();
  };

  const ed = useEdit100p({ sec, tab, year, yearPick, canEdit, data, q, reload });

  const why = !canEdit ? 'ไม่มีสิทธิ์แก้ 100P & CR' : 'คลิกเลือกแถวในตารางก่อน';
  const refresh = { key: 'refresh', label: 'รีเฟรช', onClick: reload };
  const tools = tab === 'edit' ? [refresh, ...ed.tools]
    : planSec ? [refresh, ...plan.tools]
    : teamSec ? [refresh, ...team.tools]
    : sec === 'strategy' && tab === 'setting' ? [{ key: 'refresh', label: 'รีเฟรช', onClick: st.reload }, ...st.tools]
    : tab === 'dashboard' ? [refresh, ...(sec === 'strategy' ? [] : [{ key: 'export', label: 'Export', onClick: () => data && exportXlsx(data, year), disabled: !data }])]
    : [
      refresh,
      { key: 'add', label: 'เพิ่ม', onClick: openAdd, disabled: !(cfg && !cfg.virtual && canEdit && data), why: cfg?.virtual ? 'ส่วนนี้ไม่มีตารางให้เพิ่ม' : why },
      { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !(cfg && canEdit && current), why },
      { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(cfg && canEdit && current), why },
    ];

  const plain = tab === 'dashboard' || planSec || teamSec;
  return (
    <Page top="flush">
      <PageHeader layout="std" icon="💰" title={TITLE} tabs={ACTIVITY_TABS} tab={tab} onTab={setTab} tools={tools} />
      <input type="search" hidden data-tool-search="1" value={q} onChange={e => setQ(e.target.value)} placeholder={tr('ค้นหา…')} aria-label={tr('ค้นหา')} />
      <div data-activity-card="1" style={plain ? { display: 'flex', flexDirection: 'column', gap: 12 } : card}>
        {tab === 'dashboard' && sec === 'strategy' && <StrategyBook key={tick} code={ACT_CODE} title={TITLE} />}
        {tab === 'dashboard' && !sharedSec && <Dashboard100p sec={sec} year={year} yearPick={yearPick} data={data} q={q} />}
        {tab === 'setting' && sec === 'strategy' && st.body}
        {planSec && plan.body}
        {teamSec && team.body}
        {tab === 'edit' && ed.body}

        {cfg && (
          <>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              {cfg.yearly && yearPick}
              {cfg.yearly && canEdit && (
                <button className="pg-btn" onClick={copyPrev} disabled={busy || !data} title={tr('คัดลอกโปรเจคที่ใช้งานของปีก่อนมาปีนี้ (ไม่รวมยอดลด · ที่มีแล้วข้าม)')}>
                  📋 {tr('คัดลอกจากปีที่แล้ว')}
                </button>
              )}
              <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{!data ? tr('กำลังโหลด…') : `${shown.length} ${tr('รายการ')}`}</span>
              {cfg.kind && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{cfg.kind === '100P' ? tr('TSAT-P4 = โปรเจคที่ขึ้นทะเบียนในปีนี้ ลดต้นทุนต่อเดือน') : tr('CR ภายใน = ทำแล้วลดครั้งเดียว')} · {tr('ยอดลดรายเดือนกรอกที่ Edit Data')}</span>}
            </div>
            {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ 100P & CR (สิทธิ์ "act_100p:manage" · ผู้ดูแลระบบเปิดให้ที่หน้าสิทธิ์)')}</div>}
            {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
            <Table5s cfg={cfg} rows={shown} ctx={{ totals }} selected={picked} onSelect={setPicked}
              onOpen={(r) => canEdit && openEdit(r)} empty={!data ? tr('กำลังโหลด…') : tr('ยังไม่มีรายการ')} />
          </>
        )}
      </div>

      {form && cfg && (
        <FormModal cfg={cfg} mode={form.mode} value={form.value} busy={busy}
          onChange={(next) => setForm(f => ({ ...f, value: typeof next === 'function' ? next(f.value) : next }))}
          onSave={save} onClose={() => setForm(null)} />
      )}
      {ed.modal}
    </Page>
  );
}
