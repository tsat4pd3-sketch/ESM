/* ══ 📋 เปิดใบตรวจแบบตาราง (ทุกใบที่ออกแบบใน /workflow-designer) — /workflows แท็บ `grid` (2026-12-01) ══
   เดิมใบตารางมีจอเฉพาะ BBS (`BbsCheck.jsx`) ⇒ ใบที่ user ออกแบบเองไม่มีที่ให้กรอก
   · เลือกใบงาน (`?def=`) → ไลน์ → เดือน → `<WfGridSheet embedded>` (ตัวเดียวกับ BBS · สิทธิ์/ล็อก/สายเซ็นเหมือนกัน)
   · รายการใบ = ใบงานที่ใช้งานอยู่ซึ่งผูกเอกสาร "ใบตรวจแบบตาราง" (`binding.subject = 'grid'`)
   · อ่านไม่ได้ = เขียนบนจอ ห้ามโชว์ "ไม่มีใบ" */
import { useContext, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { UserContext } from '../App';
import FilterBar from './FilterBar';
import LineSelect, { scopeLines } from './LineSelect';
import NoticeBar from './NoticeBar';
import WfGridSheet from './WfGridSheet';
import { loadLinesRes } from '../utils/useProductionLines';
import { getWorkDate } from '../utils/workDate';
import { tr } from '../utils/i18n';

export default function WfGridPicker() {
  const { role, lineId, sections = [], scopeIdx } = useContext(UserContext);
  const [sp, setSp] = useSearchParams();
  const [defs, setDefs] = useState(null);      // null = กำลังโหลด
  const [err, setErr] = useState('');
  const [lines, setLines] = useState([]);
  const [lineErr, setLineErr] = useState('');
  const [selLine, setSelLine] = useState(null);
  const [month, setMonth] = useState(() => (/^\d{4}-\d{2}$/.test(sp.get('month') || '') ? sp.get('month') : getWorkDate().slice(0, 7)));
  const defKey = sp.get('def') || '';

  useEffect(() => {
    let alive = true;
    supabase.from('wf_defs').select('key, name, status, owner_section, wf_versions!wf_defs_current_version_fk(flow_schema)').eq('status', 'active')
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) { setErr(error.message); setDefs([]); return; }
        setDefs((data || []).filter(d => d.wf_versions?.flow_schema?.binding?.subject === 'grid')
          .sort((a, b) => String(a.name).localeCompare(String(b.name), 'th')));
      });
    loadLinesRes().then(({ data, error }) => {
      if (!alive) return;
      if (error) setLineErr(error.message || String(error));
      setLines(data || []);
      /* deep-link `?line=<ชื่อไลน์>` (ลิงก์แจ้งเตือน/คิวงาน) — ไม่พบชื่อ = ไม่เลือกให้ (ห้ามเดา) */
      const want = new URLSearchParams(window.location.search).get('line');
      const hit = want ? (data || []).find(l => l.name === want) : null;
      if (hit) setSelLine(hit.id);
    });
    return () => { alive = false; };
  }, []);

  const scoped = useMemo(() => scopeLines(lines, { role, lineId, sections, scopeIdx }), [lines, role, lineId, sections, scopeIdx]);
  const lineObj = useMemo(() => lines.find(l => String(l.id) === String(selLine)) || null, [lines, selLine]);
  const pickDef = (k) => setSp(p => { const n = new URLSearchParams(p); if (k) n.set('def', k); else n.delete('def'); return n; }, { replace: true });

  if (defs === null) return <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>;
  const filters = (
    <FilterBar style={{ marginBottom: 12 }}>
      <span className="filter-label">{tr('ใบตรวจ')}</span>
      <select value={defKey} onChange={e => pickDef(e.target.value)}>
        <option value="">{tr('— เลือกใบตรวจ —')}</option>
        {defs.map(d => <option key={d.key} value={d.key}>{d.name}</option>)}
      </select>
      <span className="filter-label">{tr('พื้นที่ / ไลน์')}</span>
      <LineSelect lines={scoped} value={selLine} valueKey="id" placeholder={tr('— เลือกไลน์ —')} onChange={setSelLine} includeSupport />
      <span className="filter-label">{tr('เดือน')}</span>
      <input type="month" value={month} onChange={e => setMonth(e.target.value)} />
    </FilterBar>
  );
  return (
    <div>
      {err && <NoticeBar tone="bad" style={{ marginBottom: 12 }}>{tr('โหลดรายการใบตรวจไม่สำเร็จ')}: {err}</NoticeBar>}
      {lineErr && <NoticeBar tone="bad" style={{ marginBottom: 12 }}>{tr('โหลดทะเบียนไลน์ไม่สำเร็จ')}: {lineErr}</NoticeBar>}
      {!err && !defs.length && <NoticeBar tone="info" style={{ marginBottom: 12 }}>{tr('ยังไม่มีใบตรวจแบบตารางที่เปิดใช้ — สร้างที่หน้าออกแบบใบงาน (ผูกเอกสาร "ใบตรวจแบบตาราง")')}</NoticeBar>}
      {defKey && lineObj && month
        ? <WfGridSheet key={defKey} defKey={defKey} lineObj={lineObj} lines={lines} month={month} filters={filters} embedded />
        : <>{filters}<div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('เลือกใบตรวจ ไลน์ และเดือน')}</div></>}
    </div>
  );
}
