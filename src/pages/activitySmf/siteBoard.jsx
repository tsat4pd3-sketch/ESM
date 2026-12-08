/* ══ 🏭 Smart Factory Layout → Dashboard ย่อยของจุดโปรเจค (กดหมุดบนผัง) · Monitor | Action (05/12 · loop smf01) ══
   · Monitor = ข้อมูลจุด + KPI รายเดือนเทียบเป้า (`kpiJudge`) + สรุป Action (`actionSummary`) + ทางลัดไปจอสดของไลน์
   · Action  = เพิ่ม/แก้ไข/ลบ Action ของจุด (ตาราง/ฟอร์มของกลาง Table5s / FormModal)
   · เขียน = act_smf:manage (RLS คีย์เดียวกัน) · ทุกการเขียนผ่าน checkWrite/checkWriteRows · ลบถามยืนยันก่อน */
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from '../../components/Toast';
import { supabase } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fmtDate, monthsShort } from '../../utils/dateFormat';
import { FormModal, Table5s } from '../activity5s/setting';
import { stamp } from '../activity5s/sections';
import { labelOf } from './labels.js';
import OeeLinePanel from './oeeLinePanel';
import StdOeePanel, { StdOeeControls } from './stdOeePanel';
import { BreakdownPanel, DieChangePanel, ProdSummaryPanel, RangeControls, SummaryOverallPanel } from './prod800Panel';
import ProdTrendPanel from './prodTrendPanel';
import { ACTION_STATUS, SITE_STATUS, actionSummary, checkAction, isOverdue, kpiJudge, latestKpi, pinState, projectIcon, toneOf } from './sites.js';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16 };
const Chip = ({ tone, children }) => (
  <span style={{ fontSize: 12, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-sm, 6px)', background: `var(--${tone}-dim, var(--bg3))`, color: tone === 'muted' ? 'var(--muted)' : `var(--${tone})`, whiteSpace: 'nowrap' }}>{children}</span>
);
const txt = (v) => (v == null || String(v).trim() === '' ? null : String(v).trim());
const fmtNum = (v) => (v == null ? '–' : Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 }));

const ACTION_CFG = {
  key: 'act_action',
  columns: [
    { key: 'title', label: 'Action', render: (r) => r.title },
    { key: 'owner_name', label: 'ผู้รับผิดชอบ', render: (r) => r.owner_name || r.owner_code || '-' },
    { key: 'due_date', label: 'กำหนดเสร็จ', width: 110, render: (r) => (r.due_date ? fmtDate(r.due_date) : '-') },
    { key: 'status', label: 'สถานะ', width: 120, render: (r, c) => `${tr(labelOf(ACTION_STATUS, r.status))}${isOverdue(r, c.today) ? ` · ⚠ ${tr('เกินกำหนด')}` : ''}` },
    { key: 'done_on', label: 'เสร็จเมื่อ', width: 110, render: (r) => (r.done_on ? fmtDate(r.done_on) : '-') },
  ],
  fields: [
    { key: 'title', label: 'หัวข้อ Action', required: true, wide: true },
    { key: 'detail', label: 'รายละเอียด', wide: true },
    { key: 'owner_code', label: 'ผู้รับผิดชอบ', type: 'person', codeKey: 'owner_code', nameKey: 'owner_name', wide: true },
    { key: 'due_date', label: 'กำหนดเสร็จ', type: 'date' },
    { key: 'status', label: 'สถานะ', type: 'select', options: ACTION_STATUS, required: true },
    { key: 'done_on', label: 'วันที่เสร็จ', type: 'date', required: true, showIf: (f) => f.status === 'Done' },
    { key: 'result', label: 'ผลที่ได้', wide: true, showIf: (f) => f.status === 'Done' || f.status === 'Cancel' },
  ],
};
const KPI_CFG = {
  fields: [
    { key: 'month', label: 'เดือน', type: 'month', required: true },
    { key: 'value', label: 'ค่า KPI', type: 'number', required: true },
    { key: 'note', label: 'หมายเหตุ', wide: true },
  ],
};

export default function SiteBoard({ site, projectName, actions, kpis, canEdit, today, year, reload, onBack }) {
  const [sp, setSp] = useSearchParams();
  /* 06/12 จุด OEE: กดหมุดแล้วเปิดจอ Std OEE ก่อน (user "คลิกเข้าไปจะเป็น OEE") · Monitor = ตัวชี้วัดรายเดือน/ปี · Action เหมือนเดิม */
  const isOee = site.project_code === 'oee';
  /* 06/12 user "มีหน้าตามหัวข้อ power point" — เมนู Production - 800Ton: Line Monitor OEE · Production-Summary · Dies Change Time Standard · Breakdown · Summary Overall (ครบ 5 หน้าใน PowerPoint) */
  const views = [...(isOee ? [{ value: 'oee', label: 'Line Monitor OEE' }, { value: 'summary', label: 'Production-Summary' }, { value: 'dies', label: 'Dies Change Time Standard' },
      { value: 'breakdown', label: 'Breakdown' }, { value: 'overall', label: 'Summary Overall' },
      /* 07/12 Scope of work Smart OEE Stamping › Summary: Downtime · NG · SPH · Die change · OEE × Daily/Monthly/Summary Type */
      { value: 'trend', label: 'Summary Daily/Monthly' }] : []),
    { value: 'monitor', label: 'Monitor' }, { value: 'action', label: 'Action' }];
  const view = views.some(v => v.value === sp.get('view')) ? sp.get('view') : views[0].value;
  const setView = (v) => { const n = new URLSearchParams(sp); n.set('view', v); setSp(n, { replace: true }); };
  const [picked, setPicked] = useState(null);
  const [form, setForm] = useState(null);     // { kind: 'action'|'kpi', mode, value, id }
  const [busy, setBusy] = useState(false);

  const sum = useMemo(() => actionSummary(actions, today), [actions, today]);
  const last = useMemo(() => latestKpi(kpis), [kpis]);
  const pin = pinState(site, sum, last);
  const byMonth = useMemo(() => new Map(kpis.map(k => [Number(String(k.month).slice(5, 7)), k])), [kpis]);
  const current = actions.find(a => a.act_action === picked) || null;
  const why = canEdit ? '' : tr('ไม่มีสิทธิ์แก้ Smart Factory (act_smf:manage)');

  const openAction = (a) => setForm(a
    ? { kind: 'action', mode: 'edit', id: a.act_action, value: Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v == null ? '' : String(v)])) }
    : { kind: 'action', mode: 'add', value: { title: '', detail: '', owner_code: '', owner_name: '', due_date: '', status: 'Open', done_on: '', result: '' } });
  const openKpi = () => {
    const m = Number(today.slice(5, 7));
    const cur = byMonth.get(m);
    setForm({ kind: 'kpi', mode: cur ? 'edit' : 'add', value: { month: String(m), value: cur ? String(cur.value) : '', note: cur?.note || '' } });
  };

  const save = async () => {
    const v = form.value;
    if (form.kind === 'action') {
      const bad = checkAction(v);
      if (bad) { toast.error(tr(bad)); return; }
      const row = {
        act_site: site.act_site, title: v.title.trim(), detail: txt(v.detail), owner_code: txt(v.owner_code), owner_name: txt(v.owner_name),
        due_date: v.due_date || null, status: v.status, done_on: v.status === 'Done' ? v.done_on : null, result: txt(v.result), ...stamp(),
      };
      setBusy(true);
      const res = form.mode === 'add'
        ? await supabase.from('act03_action').insert([row]).select('act_action')
        : await supabase.from('act03_action').update(row).eq('act_action', form.id).select('act_action');
      setBusy(false);
      const label = form.mode === 'add' ? tr('เพิ่ม Action') : tr('บันทึก Action');
      if (form.mode === 'add' ? !checkWrite(res, label) : !checkWriteRows(res, label)) return;
      toast.success(`${label} ${tr('แล้ว')}`);
      setPicked(res.data?.[0]?.act_action ?? null);
    } else {
      const n = Number(v.value);
      if (v.value === '' || !Number.isFinite(n)) { toast.error(tr('ใส่ค่า KPI เป็นตัวเลข')); return; }
      const month = `${year}-${String(v.month).padStart(2, '0')}-01`;
      setBusy(true);
      const res = await supabase.from('act03_site_kpi').upsert([{ act_site: site.act_site, month, value: n, note: txt(v.note), ...stamp() }], { onConflict: 'act_site,month' }).select('act_site');
      setBusy(false);
      if (!checkWriteRows(res, tr('บันทึกค่า KPI'))) return;
      toast.success(tr('บันทึกค่า KPI แล้ว'));
    }
    setForm(null); reload();
  };

  const removeAction = async () => {
    if (!current || !await askConfirm(`${tr('ลบ Action')} "${current.title}" ?`)) return;
    const res = await supabase.from('act03_action').delete().eq('act_action', current.act_action).select('act_action');
    if (!checkWriteRows(res, tr('ลบ Action'))) return;
    toast.success(tr('ลบ Action แล้ว')); setPicked(null); reload();
  };

  const judgeChip = (val) => {
    const j = kpiJudge(val, site.kpi_target, site.kpi_better);
    return j === 'good' ? <Chip tone="green">{tr('ถึงเป้า')}</Chip> : j === 'bad' ? <Chip tone="red">{tr('ไม่ถึงเป้า')}</Chip> : <Chip tone="muted">{site.kpi_target == null ? tr('ยังไม่ตั้งเป้า') : tr('ยังไม่มีค่า')}</Chip>;
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...panel, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="pg-btn" onClick={onBack}>← {tr('กลับผัง')}</button>
        <span style={{ fontSize: 26 }} aria-hidden>{projectIcon(site.project_code)}</span>
        {/* 08/12 user "ข้อมูลมีแถวเดียว Smart OEE : PD1 Line A" — โครงการ : ชื่อจุด บรรทัดเดียว */}
        <div style={{ minWidth: 0, fontSize: 18, fontWeight: 800, color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
          {projectName && <span style={{ color: 'var(--text2)' }}>{projectName} : </span>}{site.name}
        </div>
        <Chip tone={toneOf(SITE_STATUS, site.status)}>{tr(labelOf(SITE_STATUS, site.status))}</Chip>
        {pin.reason && <Chip tone={pin.tone}>⚠ {tr(pin.reason)}</Chip>}
        <div style={{ flex: 1 }} />
        {/* 07/12 user: วัน/กะของ Line Monitor ขึ้นมาอยู่ข้าง dropdown (ประหยัดพื้นที่) · มุมมอง = dropdown (เดิมปุ่มเรียง 8 ปุ่ม) */}
        {view === 'oee' && <StdOeeControls />}
        {/* 08/12 user: ช่วงวันที่ของรายงานย้ายขึ้นมาข้าง dropdown เหมือนวัน/กะของ Line Monitor */}
        {['summary', 'dies', 'breakdown', 'overall'].includes(view) && <RangeControls />}
        <select value={view} onChange={e => setView(e.target.value)} aria-label={tr('มุมมอง')}
          style={{ width: 'auto', minWidth: 220, padding: '6px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--accent)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 14, fontWeight: 700 }}>
          {views.map(v => <option key={v.value} value={v.value}>{tr(v.label)}</option>)}
        </select>
      </div>

      {view === 'oee' && <StdOeePanel site={site} />}
      {view === 'summary' && <ProdSummaryPanel site={site} />}
      {view === 'dies' && <DieChangePanel site={site} />}
      {view === 'breakdown' && <BreakdownPanel site={site} />}
      {view === 'overall' && <SummaryOverallPanel site={site} />}
      {view === 'trend' && <ProdTrendPanel site={site} />}

      {/* 📈 06/12 จุดโปรเจค OEE ที่ผูกไลน์ = แผง 5 ตัวชี้วัดบริษัทจากข้อมูลผลิตจริง (Man Power · SPH · Downtime · Quality · SMED) */}
      {view === 'monitor' && site.project_code === 'oee' && site.line_name && <OeeLinePanel lineName={site.line_name} year={year} />}

      {view === 'monitor' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(320px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
          <div style={panel}>
            <div style={{ fontWeight: 800, marginBottom: 8 }}>{tr('ข้อมูลจุด')}</div>
            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '6px 12px', fontSize: 13 }}>
              <span style={{ color: 'var(--muted)' }}>{tr('ไลน์')}</span><span>{site.line_name || '-'}</span>
              <span style={{ color: 'var(--muted)' }}>{tr('ผู้รับผิดชอบ')}</span><span>{site.owner_name || site.owner_code || '-'}</span>
              <span style={{ color: 'var(--muted)' }}>{tr('ตัวชี้วัด')}</span><span>{site.kpi_name ? `${site.kpi_name}${site.kpi_unit ? ` (${site.kpi_unit})` : ''}` : tr('ยังไม่ตั้ง')}</span>
              <span style={{ color: 'var(--muted)' }}>{tr('เป้า')}</span><span>{site.kpi_target == null ? tr('ยังไม่ตั้ง') : `${fmtNum(site.kpi_target)} · ${tr(site.kpi_better === 'down' ? 'ยิ่งน้อยยิ่งดี' : 'ยิ่งมากยิ่งดี')}`}</span>
              <span style={{ color: 'var(--muted)' }}>{tr('หมายเหตุ')}</span><span>{site.note || '-'}</span>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12 }}>
              {site.line_name && <Link className="pg-btn" to={`/line-oee?line=${encodeURIComponent(site.line_name)}`}>📟 {tr('OEE สดของไลน์')}</Link>}
              <Link className="pg-btn" to="/factory-map">🗺️ {tr('ผังรวมโรงงาน')}</Link>
            </div>
          </div>

          <div style={panel}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ fontWeight: 800 }}>{tr('KPI รายเดือน')}</span>
              <div style={{ flex: 1 }} />
              <button className="pg-btn" onClick={openKpi} disabled={!canEdit} title={why}>✏️ {tr('บันทึกค่า KPI')}</button>
            </div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 28, fontWeight: 900 }}>{last ? fmtNum(last.value) : '–'}</span>
              <span style={{ color: 'var(--muted)', fontSize: 12 }}>{last ? `${tr('ล่าสุด')} ${monthsShort()[Number(String(last.month).slice(5, 7)) - 1]}` : tr('ยังไม่มีค่า KPI ของปีนี้')}</span>
              {last && judgeChip(last.value)}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
              {monthsShort().map((m, i) => {
                const k = byMonth.get(i + 1);
                const j = k ? kpiJudge(k.value, site.kpi_target, site.kpi_better) : 'none';
                const tone = j === 'good' ? 'green' : j === 'bad' ? 'red' : null;
                return (
                  <div key={m} title={k?.note || ''} style={{ textAlign: 'center', padding: '6px 2px', borderRadius: 'var(--r-sm, 6px)', border: `1px solid ${tone ? `var(--${tone}-line)` : 'var(--border)'}`, background: tone ? `var(--${tone}-dim)` : 'transparent' }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{m}</div>
                    <div style={{ fontSize: 13, fontWeight: 700, color: tone ? `var(--${tone})` : 'var(--muted)' }}>{k ? fmtNum(k.value) : '–'}</div>
                  </div>
                );
              })}
            </div>
          </div>

          <div style={panel}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <span style={{ fontWeight: 800 }}>{tr('Action')}</span>
              <div style={{ flex: 1 }} />
              <button className="pg-btn" onClick={() => setView('action')}>{tr('จัดการ Action')} →</button>
            </div>
            {sum.total === 0 ? <div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มี Action ของจุดนี้')}</div> : (
              <>
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 10 }}>
                  <Chip tone="muted">{tr('ยังไม่เริ่ม')} {sum.open}</Chip>
                  <Chip tone="blue">{tr('กำลังทำ')} {sum.doing}</Chip>
                  <Chip tone="green">{tr('เสร็จ')} {sum.done}</Chip>
                  {sum.overdue > 0 && <Chip tone="amber">⚠ {tr('เกินกำหนด')} {sum.overdue}</Chip>}
                  <Chip tone="muted">{tr('เสร็จ')} {sum.pct == null ? '–' : `${sum.pct}%`}</Chip>
                </div>
                {actions.filter(a => a.status === 'Open' || a.status === 'Doing').sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999'))).slice(0, 5).map(a => (
                  <div key={a.act_action} style={{ display: 'flex', gap: 8, fontSize: 13, padding: '5px 0', borderTop: '1px solid var(--border)' }}>
                    <span style={{ flex: 1, minWidth: 0 }}>{a.title}</span>
                    <span style={{ color: isOverdue(a, today) ? 'var(--amber)' : 'var(--muted)', whiteSpace: 'nowrap' }}>{a.due_date ? fmtDate(a.due_date) : '-'}</span>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {view === 'action' && (
        <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <button className="pg-btn" onClick={() => openAction(null)} disabled={!canEdit} title={why}>＋ {tr('เพิ่ม Action')}</button>
            <button className="pg-btn" onClick={() => current && openAction(current)} disabled={!canEdit || !current} title={why || (!current ? tr('คลิกเลือกแถวก่อน') : '')}>✏️ {tr('แก้ไข')}</button>
            <button className="pg-btn" onClick={removeAction} disabled={!canEdit || !current} title={why || (!current ? tr('คลิกเลือกแถวก่อน') : '')}>🗑 {tr('ลบ')}</button>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{actions.length} {tr('รายการ')}</span>
          </div>
          {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ข้อมูล Smart Factory (สิทธิ์ "act_smf:manage")')}</div>}
          <Table5s cfg={ACTION_CFG} rows={actions} ctx={{ today }} selected={picked} onSelect={setPicked}
            onOpen={(r) => canEdit && openAction(r)} empty={tr('ยังไม่มี Action ของจุดนี้')} />
        </div>
      )}

      {form && (
        <FormModal cfg={form.kind === 'action' ? ACTION_CFG : KPI_CFG} mode={form.mode} value={form.value} busy={busy}
          onChange={(next) => setForm(f => ({ ...f, value: typeof next === 'function' ? next(f.value) : next }))}
          onSave={save} onClose={() => setForm(null)} />
      )}
    </div>
  );
}
