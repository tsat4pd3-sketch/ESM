import { useContext, useMemo, useState, useCallback, useEffect, useRef } from 'react';
import TimeRangeBar from '../components/TimeRangeBar';
import useTimeRange from '../utils/useTimeRange';
import { getWorkDate } from '../utils/workDate';
import { supabase } from '../supabaseClient';
import { loadLinesRes } from '../utils/useProductionLines';
import { fetchAllPages } from '../utils/fetchByIds';
import { UserContext } from '../App';
import { toast } from '../components/Toast';
import { can } from '../utils/permissions';
import { lineScope } from '../utils/sectionScope';
import { loadDocForms } from '../utils/docForms';
import StdFilterBar from '../components/StdFilterBar';
import PageHeader from '../components/PageHeader';
import useTabParam from '../utils/useTabParam';
import Page from '../components/Page';
import { tr } from '../utils/i18n';
import { ROLE_META } from './eventLog/shared';
import { CreateEventForm } from './eventLog/CreateEventForm';
import { EventList } from './eventLog/EventList';
import { EventOverview } from './eventLog/EventOverview';
import { EventDetailModal } from './eventLog/EventDetailModal';
loadDocForms(); // ทะเบียนเอกสาร — ใบพิมพ์/Excel CQI-15 อ่านเลขฟอร์มผ่าน docFormSync (2026-07-30)

/* ─── Main Component ─────────────────────────────────────────── */
export default function EventLog() {
  const { role, fullName, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  // คีย์เนื้อหาแทน array ใน deps ของตัวโหลด (กฎข้อ 9) — เหตุผลเต็ม: ด่าน no-unstable-ref-in-db-effect-deps
  const scopeKey = useMemo(() => [...scopeSecs].sort().join('|'), [scopeSecs]);
  const [tab, setTab] = useTabParam(['overview', 'list', 'create'], 'overview');   // ภาพรวม · รายการ (⇄ ฟอร์มบันทึก) ผูก ?tab=
  const [logs, setLogs]           = useState([]);
  const [eventDefs, setEventDefs] = useState([]);
  const [checkItems, setCheckItems] = useState([]);
  const [matrixErr, setMatrixErr] = useState('');
  const [matrix, setMatrix]       = useState([]);   // cqi15_event_check_matrix
  const [lines, setLines]         = useState([]);
  const [loading, setLoading]     = useState(true);
  const [selectedLog, setSelectedLog] = useState(null);  // for detail modal

  /* ⏱️ 11/12 แถบเวลามาตรฐาน (กฎ "ตัวกรองเดียวกัน ข้อมูลชุดเดียวกัน") — เดิมดึงทุกใบทั้งประวัติ แล้วกรอง "วันเดียว"
     ฝั่งจอ ⇒ ไม่ใช่แถบกลาง + โหลดโตไม่มีเพดาน · ตอนนี้ช่วง work_date ดันเข้าคิวรี · การ์ด/ตาราง/export = ชุดเดียวกัน */
  const trg = useTimeRange({ finest: 'day' });
  const loadSeq = useRef(0);   // กันคำตอบเก่าทับช่วงใหม่ (กฎข้อ 4)

  // Create form state — work_date = getWorkDate() ของกลาง (ก่อน 08:00 นับเป็นวันก่อนหน้า)
  const today = getWorkDate();
  const [form, setForm] = useState({
    work_date: today,
    event_time: new Date().toTimeString().slice(0,5),
    line_name: '',
    station_number: '',
    weld_cell_operator: '',
    event_no: '',
    issue_description: '',
    qty_total: 0, qty_ok: 0, qty_ng: 0, qty_rework: 0, qty_scrap: 0,
    remark: '',
  });
  const [submitting, setSubmitting] = useState(false);

  const canCreate = can('event_log', 'create', role);

  const { from: rFrom, to: rTo } = trg;
  const fetchAll = useCallback(async () => {
    const seq = ++loadSeq.current;
    setLoading(true);
    const norm = (s) => (s || '').trim().toLowerCase();
    // ดึงไลน์ก่อน เพื่อคิดขอบเขต (family/section) แล้ว "ดัน scope เข้า query" ก่อน limit —
    // เดิม limit(200) ทั้งโรงงานก่อนกรอง scope ฝั่ง client ทำให้ leader/section เห็น event ตัวเองน้อย/0
    // (200 ใบล่าสุดถูกไลน์อื่นกินหมด) — bug เดียวกับที่ CLAUDE.md เตือนไว้
    const { data: lineData } = await loadLinesRes();
    let scopedNames = null; // null = ไม่จำกัด (admin/qa/manager ที่ไม่ถูก scope)
    let visibleLines = lineData || [];
    /* 🔭 ของกลาง `lineScope()` (QC audit 09/11 · กวาดรอบ 2) — สูตรเดิมในหน้าให้ leader เห็นแค่
       ครอบครัวไลน์ตัวเอง = แคบกว่าที่ `profiles` ตั้งไว้ (กฎ 26/10) และไม่รู้จัก `scopeIdx` */
    const sc = lineScope({ role, lineId: userLineId, sections: scopeSecs, lines: lineData || [], scopeIdx });
    if (!sc.unlimited) {
      const okSet = new Set(sc.names.map(norm));
      scopedNames = sc.names;
      visibleLines = visibleLines.filter(l => okSet.has(norm(l.name)));
    }
    /* 09/12 (คำสั่ง user "ตัวกรองเดียวกัน ข้อมูลต้องตรงกัน") — เดิม `.limit(200)` ใบล่าสุด แล้วตัวกรองวันที่ + การ์ด KPI
       กรองฝั่งจอจากชุดที่ถูกตัด ⇒ เลือกวันเก่ากว่า 200 ใบล่าสุด = "0 รายการ" ทั้งที่มีใบ · ตอนนี้ดึงครบทุกหน้า (ยอมช้า) */
    const logQ = fetchAllPages(() => {
      let q = supabase.from('cqi15_event_logs')
        .select(`*, cqi15_event_definitions(*), cqi15_event_approvals(*, profiles(full_name)), profiles!cqi15_event_logs_reported_by_fkey(full_name)`)
        .order('created_at', { ascending: false });
      if (rFrom) q = q.gte('work_date', rFrom);
      if (rTo) q = q.lte('work_date', rTo);
      if (scopedNames) q = scopedNames.length ? q.in('line_name', scopedNames) : q.eq('line_name', '__none__');
      return q;
    }, { maxPages: 1000 }).then(r => ({ data: r.rows, error: r.error ? { message: r.error } : (r.truncated ? { message: tr('โหลดไม่ครบ') } : null) }));
    const [
      { data: logData, error: logErr },
      { data: defData },
      { data: chkData },
      { data: matData, error: matErr },
    ] = await Promise.all([
      logQ,
      supabase.from('cqi15_event_definitions').select('*').order('event_no'),
      supabase.from('cqi15_check_items').select('*').order('check_no'),
      supabase.from('cqi15_event_check_matrix').select('*'),
    ]);
    if (seq !== loadSeq.current) return;   // ผู้ใช้เลื่อนช่วงไปแล้ว — คำตอบนี้เก่า
    // อ่านไม่สำเร็จ ≠ ไม่มีใบ (กฎเหล็กข้อ 1/12) — บอกบนจอ
    if (logErr) toast.error(`${tr('โหลดรายการ Event ไม่สำเร็จ')}: ${logErr.message}`);
    // safety net: กรองซ้ำฝั่ง client เผื่อ line_name มีช่องว่าง/ตัวพิมพ์ต่าง (query .in เทียบ exact)
    let visibleLogs = logData || [];
    if (scopedNames) {
      const okSet = new Set(scopedNames.map(norm));
      visibleLogs = visibleLogs.filter(l => okSet.has(norm(l.line_name)));
    }
    setLogs(visibleLogs);
    setEventDefs(defData || []);
    setCheckItems(chkData || []);
    setMatrix(matData || []);
    setMatrixErr(matErr?.message || '');
    setLines(visibleLines);
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- scopeKey (string) แทน scopeSecs
  }, [role, userLineId, scopeKey, rFrom, rTo]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  /* ── Submit new event ── */
  const handleSubmit = async () => {
    if (!canCreate) {
      toast.error(tr("คุณไม่มีสิทธิ์บันทึก Event ใหม่"));
      return;
    }
    if (!form.line_name || !form.event_no) {
      toast.error(tr("กรุณาเลือก ไลน์ผลิต และ Event ให้ครบ"));
      return;
    }
    /* 🔴 อ่านตารางผู้อนุมัติไม่ได้ ≠ ไม่ต้องอนุมัติ — เดิมใบถูกตั้ง approved ทันทีโดยไม่มีใครเซ็น */
    if (matrixErr) {
      toast.error(`${tr("อ่านรายการผู้อนุมัติของ Event ไม่ได้ — ยังไม่บันทึก กดรีเฟรชแล้วลองใหม่")} (${matrixErr})`);
      return;
    }
    setSubmitting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();

      // 1. Insert event log
      const { data: newLog, error: logErr } = await supabase
        .from('cqi15_event_logs')
        .insert({
          work_date: form.work_date,
          event_time: form.event_time || null,
          line_name: form.line_name,
          station_number: form.station_number,
          weld_cell_operator: form.weld_cell_operator,
          reported_by: user.id,
          event_no: parseInt(form.event_no),
          issue_description: form.issue_description,
          qty_total: parseInt(form.qty_total) || 0,
          qty_ok: parseInt(form.qty_ok) || 0,
          qty_ng: parseInt(form.qty_ng) || 0,
          qty_rework: parseInt(form.qty_rework) || 0,
          qty_scrap: parseInt(form.qty_scrap) || 0,
          overall_status: 'pending',
          remark: form.remark,
          created_by: user.id,
        })
        .select()
        .single();

      if (logErr) throw logErr;

      // 2. Determine which roles are needed for this event
      const eventChecks = matrix.filter(m => m.event_no === parseInt(form.event_no));
      const rolesNeeded = new Set();
      eventChecks.forEach(ch => {
        ch.responsible.split('/').forEach(r => {
          const key = r.replace('*','').trim();
          if (ROLE_META[key]) rolesNeeded.add(key);
        });
      });

      // 3. Insert approval records for each needed role
      if (rolesNeeded.size > 0) {
        // supabase-js ไม่ throw — ถ้าไม่เช็ค ใบจะถูกสร้างแล้วตั้ง in_progress โดยไม่มีแถวอนุมัติ = ปิดไม่ได้ตลอดกาล
        const { error: apErr } = await supabase.from('cqi15_event_approvals').insert(
          [...rolesNeeded].map(rk => ({
            event_log_id: newLog.id,
            role_key: rk,
            status: 'pending',
          }))
        );
        if (apErr) throw new Error('บันทึกใบแล้ว แต่สร้างรายการอนุมัติไม่สำเร็จ (ใบจะค้างไม่มีผู้อนุมัติ — แจ้ง admin): ' + apErr.message);
      }

      // 4. Initialize check completions
      if (eventChecks.length > 0) {
        const { error: ckErr } = await supabase.from('cqi15_check_completions').insert(
          eventChecks.map(ch => ({
            event_log_id: newLog.id,
            check_no: ch.check_no,
            result: 'pending',
          }))
        );
        if (ckErr) throw new Error('บันทึกใบแล้ว แต่สร้างรายการเช็คไม่สำเร็จ: ' + ckErr.message);
      }

      // 5. Update status — ถ้าไม่มี role ต้องอนุมัติเลย (definition ไม่มี matrix) ให้ปิดเป็น approved เลย
      // ไม่งั้นค้าง in_progress ตลอดกาล (handleApprove ต้องมี approval ≥1 ถึงจะปิดได้)
      const { error: stErr } = await supabase.from('cqi15_event_logs')
        .update({ overall_status: rolesNeeded.size > 0 ? 'in_progress' : 'approved' }).eq('id', newLog.id);
      if (stErr) throw new Error('บันทึกใบแล้ว แต่ตั้งสถานะไม่สำเร็จ (ใบจะค้าง pending): ' + stErr.message);

      // 6. Send notification via edge function
      const evDef = eventDefs.find(d => d.event_no === parseInt(form.event_no));
      try {
        await supabase.functions.invoke('send-cqi15-notification', {
          body: {
            event: 'new_event',
            log: { ...newLog, overall_status: 'in_progress' },
            event_def: evDef,
            roles_needed: [...rolesNeeded],
          },
        });
      } catch (_) { /* notification failure is non-critical */ }

      toast.success(tr("บันทึก Event สำเร็จ"));
      setTab('list', { replace: true });   // ระบบสั่งเด้งเอง — ไม่ push ไม่งั้นกด Back ย้อนเข้าฟอร์มที่บันทึกไปแล้ว
      setForm({ work_date: today, event_time: new Date().toTimeString().slice(0,5), line_name: '', station_number: '', weld_cell_operator: '', event_no: '', issue_description: '', qty_total: 0, qty_ok: 0, qty_ng: 0, qty_rework: 0, qty_scrap: 0, remark: '' });
      fetchAll();
    } catch (e) {
      console.error(e);
      toast.error((tr('บันทึกไม่สำเร็จ') + ': ') + e.message);
    } finally {
      setSubmitting(false);
    }
  };

  const groupedEvents = { A: [], B: [], C: [] };
  eventDefs.forEach(e => { if (groupedEvents[e.category]) groupedEvents[e.category].push(e); });

  return (
    <Page>
      <PageHeader
        title="CQI-15 Event Log" icon="⚡"
        sub={tr('งานเชื่อม · บันทึกเหตุการณ์ตาม Welding Event Matrix')}
        tabs={[
          { key: 'overview', label: tr("ภาพรวม") },
          { key: 'list', label: tr("รายการ Event") },
        ]}
        tab={tab === 'create' ? 'list' : tab} onTab={setTab}
        tools={canCreate && tab === 'list' ? [{ key: 'add', label: 'บันทึก Event', onClick: () => setTab('create') }] : []}
      />

      {tab === 'create' && canCreate ? (<>
        <StdFilterBar crumbs={[{ label: 'รายการ Event', onClick: () => setTab('list') }, { label: 'บันทึก Event ใหม่' }]}>
          <button type="button" className="pg-btn" onClick={() => setTab('list')}>{tr('กลับรายการ')}</button>
        </StdFilterBar>
        <CreateEventForm
          form={form} setForm={setForm}
          groupedEvents={groupedEvents} lines={lines}
          matrix={matrix} checkItems={checkItems} eventDefs={eventDefs}
          onSubmit={handleSubmit} submitting={submitting}
        />
      </>) : (<>
        <TimeRangeBar scale={trg.scale} from={trg.from} to={trg.to} today={trg.today} scales={null}
          onFrom={trg.setFrom} onTo={trg.setTo} onView={trg.setView} onReload={fetchAll} loading={loading}
          style={{ marginBottom: 12 }} />
        {tab === 'overview'
          ? <EventOverview logs={logs} loading={loading} onOpen={setSelectedLog} />
          : <EventList logs={logs} loading={loading} onSelect={setSelectedLog} role={role} eventDefs={eventDefs} />}
      </>)}

      {selectedLog && (
        <EventDetailModal
          log={selectedLog}
          matrix={matrix}
          checkItems={checkItems}
          eventDefs={eventDefs}
          role={role}
          onClose={() => setSelectedLog(null)}
          onRefresh={() => { fetchAll(); setSelectedLog(null); }}
        />
      )}
    </Page>
  );
}
