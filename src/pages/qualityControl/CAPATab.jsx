/* 📦 CAPATab ของหน้า /qa (แยกจาก `src/pages/QualityControl.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useContext, useMemo, useCallback, useState, useRef, useEffect, useImperativeHandle } from 'react';
import { usePageTools } from '../../components/Page';
import useRowPick from '../../components/RowPick';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { UserContext } from '../../App';
import { qaWriteCtx } from '../../utils/qaViewScope';
import { capaFlow } from '../../utils/qaDocStatus';
import StepFlow from '../../components/StepFlow';
import { writableRows, canWriteLine, writeBlockText } from '../../utils/writeScope';
import LineSelect from '../../components/LineSelect';
import PersonSelect from '../../components/PersonSelect';
import PartSelect from '../../components/PartSelect';
import useColumnHistory from '../../utils/useColumnHistory';
import { nextDocNo } from '../../utils/qaDocNo';
import PeChangeRequests from '../../components/PeChangeRequests';
import CapaEffectiveness from '../../components/CapaEffectiveness';
import { VERDICTS as EFF_V } from '../../utils/capaEffect';
import { notifyEvent } from '../../utils/notifyEvent';
import StdFilterBar from '../../components/StdFilterBar';
import SearchInput from '../../components/SearchInput';
import { RegSortTh } from '../../components/RegistryTable';
import { NO_SORT, sortRows, matchesSearch } from '../../utils/tableSort';
import { CheckPlus } from '../../components/StdCheck';
import Segmented from '../../components/Segmented';
import { tr as trI18n } from '../../utils/i18n';
import { askConfirm } from '../../utils/askConfirm';
import { getWorkDate } from '../../utils/workDate';
import { Chip, Field, Modal, STATUS_SEG, btnSt, cardSt, fmtD, ghostBtn, inputSt, tdSt } from './shared';
import AiDraft8D from '../../components/AiDraft8D';
import { useFieldCheck } from '../../components/Field';

/* กฎค่าผิด/ถูก (UI §6.63) — step = บังคับเฉพาะปุ่มของขั้นนั้น (ส่งตรวจ / ปิดใบ) บันทึกระหว่างทางได้ตามเดิม */
const CAPA_RULES = {
  title: { required: true },
  d5_corrective: { required: true, step: true, msg: 'กรอก D5 มาตรการแก้ไขถาวรก่อนส่งตรวจหรือปิดใบ' },
  effectiveness: { required: true, step: true, msg: 'กรอกผลตรวจประสิทธิผลก่อนปิด' },
  pe_review_status: { step: true }, pe_review_note: { step: true },
};
const capaCross = (d) => {
  const pe = d.pe_review_status || 'pending';
  if (pe === 'pending') return { pe_review_status: { level: 'error', msg: trI18n("ก่อนปิด ต้องสรุปเรื่องเอกสาร PE ก่อน — เลือกว่า \"แก้แล้ว\" หรือ \"ไม่ต้องแก้ (พร้อมเหตุผล)\"") } };
  if (pe === 'na' && !d.pe_review_note?.trim()) return { pe_review_note: { level: 'error', msg: trI18n("เลือก \"ไม่ต้องแก้\" ต้องระบุเหตุผล — auditor จะถามข้อนี้") } };
  return {};
};

/* ════════════════════════════════════════════════════════════════════════
   TAB 4 — CAPA / 8D
   ════════════════════════════════════════════════════════════════════════ */
const CAPA_STATUS = {
  open:        { label: 'เปิดใหม่',          color: 'var(--red)' },
  in_progress: { label: 'กำลังดำเนินการ',    color: 'var(--amber)' },
  verify:      { label: 'รอตรวจประสิทธิผล',  color: 'var(--blue)' },
  closed:      { label: 'ปิดแล้ว',            color: 'var(--green)' },
};
const D_FIELDS = [
  ['d1_team',        'D1 — ทีมงาน (Team)'],
  ['d2_problem',     'D2 — อธิบายปัญหา (Problem Description)'],
  ['d3_containment', 'D3 — มาตรการชั่วคราว (Interim Containment)'],
  ['d4_root_cause',  'D4 — วิเคราะห์สาเหตุราก (Root Cause: 5-Why / Fishbone)'],
  ['d5_corrective',  'D5 — มาตรการแก้ไขถาวร (Permanent Corrective Action)'],
  ['d6_implement',   'D6 — การนำไปปฏิบัติและติดตามผล (Implement & Validate)'],
  ['d7_prevent',     'D7 — การป้องกันการเกิดซ้ำ (Prevent Recurrence: อัปเดต FMEA/Control Plan/WI)'],
  ['d8_closure',     'D8 — สรุปปิดและขอบคุณทีม (Closure)'],
];

const CAPA_LIMIT = 300;

export function CAPATab({ newRef, canRecord, canManage, prefill, onPrefillDone, lineObjs = [], partOpts = [] }) {
  const { fullName, role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  /* 🔐 ใบ 8D ผูกกับไลน์ ⇒ แก้/ปิดได้เฉพาะไลน์ในส่วนงานตัวเอง (audit 15/10 — เดิมลิสต์ทั้งโรงงาน)
     ขา QA จริงถือคีย์ `scope:all_units` จึงไม่กระทบ · ที่ปิดคือคนนอกสายคุณภาพที่ถือ qa:record */
  // ✍️ QA ใหญ่สุด — คนฝ่ายคุณภาพแก้ได้ทุกไลน์ (utils/qaViewScope.qaWriteCtx · 19/10)
  const wctx = useMemo(() => qaWriteCtx({ role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx }, lineObjs),
    [role, homeSection, mySections, allUnits, respCostCenters, scopeIdx, lineObjs]);
  const capaLineOf = useCallback((c) => c?.line_name || c?.qa_ncr?.line_name || '', []);
  // 📜 ค่าที่เคยบันทึกใน qa_capa (Main) — พาร์ท/ชื่อผู้รับผิดชอบที่ทะเบียนยังไม่มี ยังเลือกซ้ำได้ (2026-09-07)
  const partHist = useColumnHistory(supabase, 'qa_capa', 'part_no', { upper: true });
  const ownerHist = useColumnHistory(supabase, 'qa_capa', 'owner_name');
  const [list, setList] = useState([]);
  const [filter, setFilter] = useState('active');
  const [q, setQ] = useState('');
  const [sort, setSort] = useState(NO_SORT);
  const [detail, setDetail] = useState(null); // { ...capa } (id=null = สร้างใหม่)
  /* ปุ่ม "เพิ่ม" อยู่บน Tool Bar ของหน้าแม่ (UI §6.69) — หน้าแม่เรียก `newRef.current.open()` */
  useImperativeHandle(newRef, () => ({ open: () => setDetail({
      id: null, capa_no: '', ncr_id: null, title: '', owner_name: fullName || '', due_date: '',
      part_no: '', line_name: '',
      d1_team: '', d2_problem: '', d3_containment: '', d4_root_cause: '', d5_corrective: '',
      d6_implement: '', d7_prevent: '', d8_closure: '', effectiveness: '', status: 'open',
  }) }), [fullName]);
  const fc = useFieldCheck(detail, CAPA_RULES, capaCross);
  /* ผลวัดประสิทธิผลล่าสุดจากแผง CapaEffectiveness — เก็บใน ref ไม่ใช่ state
     (ใช้ตอนกดปิดใบเท่านั้น ถ้าเป็น state จะ re-render โมดัลทุกครั้งที่คำนวณเสร็จ) */
  const effRef = useRef(null);
  useEffect(() => { effRef.current = null; }, [detail?.id]);

  const load = useCallback(async () => {
    let q = supabase.from('qa_capa').select('*, qa_ncr(ncr_no, source, part_no, line_name)').order('created_at', { ascending: false }).limit(CAPA_LIMIT);
    if (filter === 'active') q = q.neq('status', 'closed');
    if (filter === 'closed') q = q.eq('status', 'closed');
    const { data, error } = await q;
    if (error) toast.error(`${trI18n("โหลด CAPA ไม่สำเร็จ")}: ${error.message}`);
    setList(data || []);
  }, [filter]);
  useEffect(() => { load(); }, [load]);

  /* 🔴 ซ่อนแล้วต้องบอกว่าซ่อนกี่ใบ — "ไม่มีใบ" กับ "ไม่ใช่ของเรา" คนละเรื่อง
     ใบที่ไม่ระบุไลน์ = ตัดสินไม่ได้ ⇒ ไม่ซ่อน (ไม่งั้นใบเก่าที่ยังไม่ผูกไลน์หายทั้งหมด) */
  const visible = useMemo(
    () => writableRows(wctx, list, (c) => lineObjs.find(l => l.name === capaLineOf(c))?.section),
    [wctx, list, lineObjs, capaLineOf]);
  const hiddenCount = list.length - visible.length;

  // เปิดจากปุ่มใน NCR / เคลมลูกค้า
  useEffect(() => {
    if (!prefill) return;
    /* เคลมลูกค้าสร้างใบ 8D ไว้แล้ว ส่งมาแค่ id — ดึงใบจริงมาเปิด (ไม่สร้างใบใหม่ซ้ำ) */
    if (prefill._openId) {
      supabase.from('qa_capa').select('*, qa_ncr(ncr_no, source, part_no, line_name)').eq('id', prefill._openId).single()
        .then(({ data, error }) => {
          if (error || !data) { toast.error(trI18n("เปิดใบ 8D ไม่สำเร็จ")); return; }
          setDetail({
            ...data, ncr_no: data.qa_ncr?.ncr_no,
            ncr_source: data.qa_ncr?.source || 'customer',   // มาจากเคลม = หลุดถึงลูกค้าเสมอ
            part_no: data.part_no || data.qa_ncr?.part_no || '',
            line_name: data.line_name || data.qa_ncr?.line_name || '',
          });
          load();
        });
      onPrefillDone();
      return;
    }
    setDetail({
      id: null, capa_no: '', ncr_id: prefill.id, ncr_no: prefill.ncr_no,
      /* พาเลขพาร์ท/ไลน์มาด้วย — เป็นกุญแจหาชุดเอกสาร PE ในลูปปิด 8D */
      part_no: prefill.part_no || '', line_name: prefill.line_name || '',
      ncr_source: prefill.source || null,
      title: `${trI18n("แก้ไขปัญหา")} ${prefill.defect_desc?.slice(0, 60) || ''} (${prefill.ncr_no})`,
      owner_name: fullName || '', due_date: '',
      d1_team: '', d2_problem: prefill.defect_desc || '', d3_containment: prefill.containment || '',
      d4_root_cause: prefill.root_cause || '', d5_corrective: '', d6_implement: '', d7_prevent: '', d8_closure: '',
      effectiveness: '', status: 'open',
    });
    onPrefillDone();
  }, [prefill, onPrefillDone, fullName]);

  /* 🔒 กดเบิ้ล = ออกเลข CAPA 2 ใบ (await nextDocNo ระหว่างทาง) — กันด้วย ref ไม่ใช่ state (state ยังไม่ทันอัปเดต) */
  const savingRef = useRef(false);
  const save = async (...args) => {
    if (savingRef.current) return;
    savingRef.current = true;
    try { await saveInner(...args); } finally { savingRef.current = false; }
  };
  const saveInner = async (extra = {}, msg = 'บันทึกแล้ว ✓') => {
    const f = { ...detail, ...extra };
    if (!fc.attempt(['title'])) return;
    /* 🔐 ด่านซ้ำตอนกดจริง (ซ่อนปุ่มอย่างเดียวไม่พอ — เปิดใบตรงจาก NCR/เคลมได้) */
    const w = canWriteLine(wctx, capaLineOf(f), lineObjs);
    if (!w.ok) { toast.info(writeBlockText(w, { what: trI18n("ใบ 8D ของไลน์นี้") })); return; }
    const payload = {
      ncr_id: f.ncr_id || null, title: f.title.trim(),
      owner_name: f.owner_name?.trim() || null, due_date: f.due_date || null,
      d1_team: f.d1_team?.trim() || null, d2_problem: f.d2_problem?.trim() || null,
      d3_containment: f.d3_containment?.trim() || null, d4_root_cause: f.d4_root_cause?.trim() || null,
      d5_corrective: f.d5_corrective?.trim() || null, d6_implement: f.d6_implement?.trim() || null,
      d7_prevent: f.d7_prevent?.trim() || null, d8_closure: f.d8_closure?.trim() || null,
      effectiveness: f.effectiveness?.trim() || null, status: f.status,
      part_no: f.part_no?.trim() || null, line_name: f.line_name?.trim() || null,
      ...(f.pe_review_status ? { pe_review_status: f.pe_review_status } : {}),
      ...(f.pe_review_note !== undefined ? { pe_review_note: f.pe_review_note?.trim() || null } : {}),
      /* ตัวแปรการวัดประสิทธิผล (เฟส 4) — ส่งเฉพาะที่มีค่า เผื่อยังไม่ apply migration */
      ...(f.d6_effective_from !== undefined ? { d6_effective_from: f.d6_effective_from || null } : {}),
      ...(f.eff_window_days ? { eff_window_days: Number(f.eff_window_days) } : {}),
      ...(f.eff_defect_type_id !== undefined ? { eff_defect_type_id: f.eff_defect_type_id || null, eff_defect_type_label: f.eff_defect_type_label || null } : {}),
      ...(extra._eff ? extra._eff : {}),
      ...(f.status === 'closed' && !f.closed_at ? { closed_at: new Date().toISOString() } : {}),
    };
    /* คอลัมน์ของเฟส 4 อาจยังไม่ apply migration → ลองเต็มก่อน เจอ 42703 ค่อยตัดทิ้งแล้วลองใหม่
       ⚠️ ต้องบอกผู้ใช้ว่าอะไรไม่ถูกบันทึก ห้ามเงียบ (กฎ best-effort ของโปรเจค) */
    const EFF_COLS = ['d6_effective_from', 'eff_window_days', 'eff_defect_type_id', 'eff_defect_type_label', 'eff_verdict', 'eff_measured_at', 'eff_snapshot'];
    // ใบใหม่: ออกเลขครั้งเดียวก่อนเขียน — ออกไม่ได้ = ไม่บันทึก (ห้าม insert capa_no null/เลขซ้ำ)
    const newCapaNo = f.id ? null : await nextDocNo('qa_capa', 'capa_no', 'CAPA');
    if (!f.id && !newCapaNo) { toast.error(trI18n("ออกเลขที่ CAPA ไม่สำเร็จ — ยังไม่ได้บันทึก ลองใหม่อีกครั้ง")); return; }
    const write = async (p) => (f.id
      ? supabase.from('qa_capa').update(p).eq('id', f.id).eq('status', detail.status).select('id')   // สถานะต้องยังเป็นตัวที่เปิดดูอยู่ (กันทับใบที่คนอื่นปิด/ส่งตรวจไปแล้ว)
      : supabase.from('qa_capa').insert({ ...p, capa_no: newCapaNo, created_by: fullName || null }));
    let { data: wrote, error } = await write(payload);
    if (error?.code === '42703' && EFF_COLS.some((c) => c in payload)) {
      const slim = { ...payload };
      EFF_COLS.forEach((c) => delete slim[c]);
      ({ data: wrote, error } = await write(slim));
      if (!error && (!f.id || wrote?.length)) toast.error(trI18n("บันทึกแล้ว แต่ยังเก็บ \"ผลวัดประสิทธิผล\" ไม่ได้ — ยังไม่ได้ apply migration 20260818_capa_effectiveness (แจ้ง admin)"));
    }
    if (error) { toast.error(`${trI18n("บันทึกไม่สำเร็จ")}: ${error.message}`); return; }
    if (f.id && !wrote?.length) { toast.error(trI18n('ยังไม่ได้บันทึก — ใบนี้ถูกคนอื่นเปลี่ยนสถานะไปแล้ว หรือคุณไม่มีสิทธิ์แก้ · ปิดแล้วเปิดใบใหม่')); load(); return; }
    // แจ้งเฉพาะตอน "เปิดใบใหม่" — แก้ระหว่างทาง/ปิดใบไม่ต้องเด้งซ้ำ
    if (!f.id) notifyEvent({
      event: 'qa_capa_opened', type: 'info', ref_table: 'qa_capa',
      line_name: f.line_name || null, actor: fullName,
      lines: [
        `🏭 ${trI18n("ไลน์")}: ${f.line_name || '—'} · ${trI18n("พาร์ท")}: ${f.part_no || '—'}`,
        f.d2_problem ? `📝 ${String(f.d2_problem).slice(0, 300)}` : '',
        f.owner_name ? `🙋 ${trI18n("ผู้รับผิดชอบ")}: ${f.owner_name}` : '',
        f.due_date ? `📅 ${trI18n("กำหนดเสร็จ")}: ${f.due_date}` : '',
      ],
    });
    toast.success(msg);
    setDetail(null);
    load();
  };

  const today = getWorkDate();

  const statusText = (c) => trI18n(CAPA_STATUS[c.status]?.label) || c.status;
  const shown = sortRows(
    visible.filter(c => matchesSearch(q, [c.capa_no, c.title, c.qa_ncr?.ncr_no, c.owner_name, fmtD(c.due_date), statusText(c),
      c.eff_verdict && trI18n(EFF_V[c.eff_verdict]?.short), c.part_no || c.qa_ncr?.part_no, capaLineOf(c)])),
    sort,
    { no: c => c.capa_no, title: c => c.title, ncr: c => c.qa_ncr?.ncr_no, owner: c => c.owner_name, due: c => c.due_date, status: statusText });

  const openRow = (c) => setDetail({
      ...c, ncr_no: c.qa_ncr?.ncr_no, ncr_source: c.qa_ncr?.source,
      /* CAPA เก่าที่ยังไม่มีพาร์ท/ไลน์ของตัวเอง — ยืมจาก NCR ต้นเรื่องให้หาเอกสารได้ */
      part_no: c.part_no || c.qa_ncr?.part_no || '',
      line_name: c.line_name || c.qa_ncr?.line_name || '',
    });
  const pick = useRowPick(shown);
  usePageTools([pick.tool('edit', c => openRow(c))].filter(Boolean));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* แถวเดียวตาม ui-standard §5 (24/12) · ค้นหา/เรียงทำกับใบที่โหลดมา (ล่าสุด 300) ⇒ ชนเพดานต้องบอกบนจอ */}
      <StdFilterBar crumbs={[{ label: 'ของเสีย / ปัญหา' }, { label: 'CAPA / 8D' }]}>
        <SearchInput value={q} onChange={setQ} fields={trI18n('ทุกคอลัมน์ในตาราง')} />
        {/* 🔒 ตัวนับที่ถูกกรองออก — ต้องอยู่เหนือ fold (UI-STANDARD §3.1) ไม่ใช่ท้ายตาราง
            และต้องบอกปลายทางที่ "ดูได้จริง" (ที่นี่กางกลับไม่ได้ ⇒ ชี้ไปบอร์ดคุณภาพ) */}
        {hiddenCount > 0 && (
          <span className="filter-count" title={trI18n('ใบของส่วนงานอื่น — ดูรายละเอียดได้ที่บอร์ดคุณภาพ แต่แก้/ปิดไม่ได้')}>
            {trI18n("ไม่แสดง")} {hiddenCount} {trI18n("ใบของส่วนงานอื่น")}
          </span>
        )}
        <span className="filter-count">{shown.length} {trI18n('ใบ')}{list.length >= CAPA_LIMIT ? ` · ${trI18n('จากใบล่าสุด')} ${CAPA_LIMIT} ${trI18n('ใบ')}` : ''}</span>
        <Segmented label={trI18n('สถานะ')} value={filter} onChange={setFilter} options={STATUS_SEG} />
      </StdFilterBar>

      <div className="table-sticky" style={{ ...cardSt, padding: 0, overflowX: 'auto' }}>
        <table className="m-cards tbl-line" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
          <thead><tr>
            <RegSortTh k="no" sort={sort} onSort={setSort}>{trI18n('เลขที่')}</RegSortTh><RegSortTh k="title" sort={sort} onSort={setSort}>{trI18n('หัวข้อ')}</RegSortTh><RegSortTh k="ncr" sort={sort} onSort={setSort}>{trI18n('NCR อ้างอิง')}</RegSortTh>
            <RegSortTh k="owner" sort={sort} onSort={setSort}>{trI18n('ผู้รับผิดชอบ')}</RegSortTh><RegSortTh k="due" sort={sort} onSort={setSort}>{trI18n('กำหนดปิด')}</RegSortTh><RegSortTh k="status" sort={sort} onSort={setSort}>{trI18n('สถานะ')}</RegSortTh>{!pick.on && <th style={{ width: 52 }} aria-label={trI18n('ตรวจสอบ')} />}
          </tr></thead>
          <tbody>
            {shown.map(c => {
              const overdue = c.status !== 'closed' && c.due_date && c.due_date < today;
              return (
                <tr key={c.id} {...(pick.on ? pick.row(c, openRow) : { onClick: () => openRow(c) })} style={{ cursor: 'pointer' }}
                  onMouseEnter={e => e.currentTarget.style.background = 'var(--bg3)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                  <td style={{ ...tdSt, fontWeight: 700, whiteSpace: 'nowrap' }}>{c.capa_no}</td>
                  <td style={{ ...tdSt, maxWidth: 300, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.title}</td>
                  <td style={tdSt}>{c.qa_ncr?.ncr_no || '—'}</td>
                  <td style={tdSt}>{c.owner_name || '—'}</td>
                  <td style={{ ...tdSt, whiteSpace: 'nowrap', color: overdue ? 'var(--red)' : undefined, fontWeight: overdue ? 800 : 400 }}>
                    {fmtD(c.due_date)}{overdue ? ' ⚠️' : ''}
                  </td>
                  <td style={tdSt}>
                    <Chip label={trI18n(CAPA_STATUS[c.status]?.label) || c.status} color={CAPA_STATUS[c.status]?.color || '#6b7280'} />
                    {/* ผลวัดจริงตอนปิด — ปิดทั้งที่ของเสียไม่ลด ต้องเห็นจากลิสต์ ไม่ใช่ซ่อนอยู่ในใบ */}
                    {c.eff_verdict && EFF_V[c.eff_verdict] && (
                      <span style={{ marginLeft: 5 }}><Chip label={trI18n(EFF_V[c.eff_verdict].short)} color={EFF_V[c.eff_verdict].color} /></span>
                    )}
                  </td>
                  {!pick.on && <td style={{ ...tdSt, textAlign: 'center' }}><CheckPlus done name={c.capa_no || ''} onClick={e => { e.stopPropagation(); openRow(c); }} /></td>}
                </tr>
              );
            })}
            {visible.length > 0 && shown.length === 0 && <tr><td style={tdSt} colSpan={7}><span style={{ color: 'var(--muted)' }}>
              {trI18n('ไม่พบใบที่ตรงกับคำค้น')} ({trI18n('จากทั้งหมด')} {visible.length} {trI18n('ใบ')})</span></td></tr>}
            {visible.length === 0 && <tr><td style={tdSt} colSpan={7}><span style={{ color: 'var(--muted)' }}>
              {hiddenCount > 0 ? `${trI18n("ไม่มีใบ 8D ของส่วนงานคุณ (มี")} ${hiddenCount} ${trI18n("ใบของส่วนงานอื่น — ดูได้ที่บอร์ดคุณภาพ")})` : trI18n("ไม่มีรายการ")}
            </span></td></tr>}

          </tbody>
        </table>
      </div>

      {detail && (
        <Modal title={detail.id ? `${detail.capa_no}` : trI18n("เปิด CAPA / 8D ใหม่")} onClose={() => setDetail(null)} width={560}>
          {/* 🪜 ถึงขั้นไหน — กฎ capaFlow() (utils/qaDocStatus.js) · UI §6.30 · ใบใหม่ยังไม่มีสถานะ = ไม่วาด */}
          {detail.id && (() => { const f = capaFlow(detail); return <div style={{ marginBottom: 12 }}><StepFlow steps={f.steps} waiting={f.waiting} unknown={!f.known} /></div>; })()}
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            <Field label={trI18n('หัวข้อ')} fc={fc} name="title" span><input style={inputSt} value={detail.title} onChange={e => setDetail(f => ({ ...f, title: e.target.value }))} disabled={!canRecord} /></Field>
            {/* ผู้รับผิดชอบ = user ระบบ (profiles) — เลือกจากทะเบียนคน เผื่อแจ้งเตือนรายคนภายหลัง (2026-09-07) */}
            <Field label={trI18n('ผู้รับผิดชอบ')}>
              <PersonSelect value={detail.owner_name || ''} history={ownerHist} onChange={r => setDetail(f => ({ ...f, owner_name: r.name }))} disabled={!canRecord} />
            </Field>
            <Field label={trI18n('กำหนดปิด (due date)')}><input type="date" style={inputSt} value={detail.due_date || ''} onChange={e => setDetail(f => ({ ...f, due_date: e.target.value }))} disabled={!canRecord} /></Field>
          </div>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
            {/* 🔴 part_no + line_name คือ join key ของลูปปิด 8D (matchDocSet · CapaEffectiveness .eq('line_name'))
                — อ่านจากทะเบียนแทนพิมพ์เอง (2026-09-07) */}
            <Field label={trI18n('เลขพาร์ท (ใช้หาเอกสาร PFMEA/Control Plan)')}>
              <PartSelect value={detail.part_no || ''} options={partOpts} history={partHist} disabled={!canRecord}
                onChange={({ part_no }) => setDetail(f => ({ ...f, part_no }))} />
            </Field>
            <Field label={trI18n('ไลน์ผลิต')}>
              <LineSelect lines={lineObjs} value={detail.line_name || ''} placeholder={trI18n('— ไม่ระบุ —')} style={inputSt}
                disabled={!canRecord} onChange={v => setDetail(f => ({ ...f, line_name: v }))} />
            </Field>
          </div>
          {detail.ncr_no && <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>{trI18n('อ้างอิง NCR:')} <b>{detail.ncr_no}</b></div>}

          {/* D1-D8 เรียงคอลัมน์เดียว — ป๊อปอัปทุกใบกว้าง 560px ตามที่ user เลือก (2026-12-24) */}
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(420px, 100%), 1fr))', gap: 10 }}>
            {D_FIELDS.map(([key, label]) => (
              <Field key={key} label={label} fc={fc} name={key}>
                <textarea rows={3} style={{ ...inputSt, resize: 'vertical' }} value={detail[key] || ''}
                  onChange={e => setDetail(f => ({ ...f, [key]: e.target.value }))} disabled={!canRecord || detail.status === 'closed'} />
              </Field>
            ))}
            {/* 🤖 AI ช่วยร่าง D3-D5 จาก D2 (ข้อเสนอ · คนกดใช้เอง · 15/12) — โชว์เฉพาะสิทธิ์ ai:assist */}
            {canRecord && detail.status !== 'closed' && <AiDraft8D detail={detail} setDetail={setDetail} />}
            <Field label={trI18n('ผลตรวจติดตามประสิทธิผล (Effectiveness Verification)')} fc={fc} name="effectiveness">
              <textarea rows={2} style={{ ...inputSt, resize: 'vertical' }} value={detail.effectiveness || ''}
                onChange={e => setDetail(f => ({ ...f, effectiveness: e.target.value }))} disabled={!canManage || detail.status === 'closed'} />
            </Field>
          </div>

          {/* ── เฟส 4: ตัวเลขจริงคู่กับข้อความข้างบน — IATF §10.2.4 ──
              ข้อความที่คนพิมพ์เองอย่างเดียว ตอบ auditor ไม่ได้ว่า "รู้ได้ยังไงว่าได้ผล" */}
          {detail.id && (
            <CapaEffectiveness
              capa={detail}
              canEdit={canRecord && detail.status !== 'closed'}
              /* ช่อง "ผลตรวจติดตามประสิทธิผล" gate ด้วย canManage → ปุ่มเติมผลต้องตรงกัน
                 ไม่งั้นคนที่มีแค่ qa:record เขียนทับช่องนั้นได้ผ่านปุ่ม */
              canWriteResult={canManage && detail.status !== 'closed'}
              onChange={(patch) => setDetail(f => ({ ...f, ...patch }))}
              onResult={(j, m, busy) => { effRef.current = { j, m, busy }; }}
            />
          )}

          {/* ── ลูปปิด: D7 บอกให้ "อัปเดต FMEA/Control Plan" อยู่แล้ว แต่ไม่เคยมีที่ให้ทำจริง ──
              แผงนี้คือที่ทำจริง · ระบบเสนอให้ ทีม PE เป็นคนตัดสิน (docs/CLOSED-LOOP-8D-PE.md) */}
          {detail.id && (
            <div style={{ marginTop: 14 }}>
              <PeChangeRequests
                mode="source"
                canPropose={canRecord && detail.status !== 'closed'}
                canDecide={false}
                source={{
                  kind: 'capa', id: detail.id, label: detail.capa_no,
                  partNo: detail.part_no, lineName: detail.line_name,
                  symptom: detail.d2_problem || '', rootCause: detail.d4_root_cause || '',
                  corrective: detail.d5_corrective || '',
                  isCustomer: detail.ncr_source === 'customer',
                }}
              />
              {detail.status !== 'closed' && (
                <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10, marginTop: 10 }}>
                  <Field label={trI18n('สรุปเรื่องเอกสาร PE (ตอบก่อนปิด)')} fc={fc} name="pe_review_status">
                    <select style={inputSt} value={detail.pe_review_status || 'pending'} disabled={!canRecord}
                      onChange={e => setDetail(f => ({ ...f, pe_review_status: e.target.value }))}>
                      <option value="pending">{trI18n('ยังไม่ได้ตรวจสอบ')}</option>
                      <option value="done">{trI18n('ทบทวน/แก้เอกสารแล้ว')}</option>
                      <option value="na">{trI18n('พิจารณาแล้วว่าไม่ต้องแก้')}</option>
                    </select>
                  </Field>
                  <Field label={trI18n('หมายเหตุ (บังคับเมื่อเลือก \'ไม่ต้องแก้\')')} fc={fc} name="pe_review_note">
                    <input style={inputSt} value={detail.pe_review_note || ''} disabled={!canRecord}
                      placeholder={trI18n('เช่น อาการนี้เป็น special cause ครั้งเดียว ไม่กระทบการควบคุมประจำ')}
                      onChange={e => setDetail(f => ({ ...f, pe_review_note: e.target.value }))} />
                  </Field>
                </div>
              )}
            </div>
          )}
          {!detail.id && (
            <div style={{ marginTop: 12, padding: '8px 11px', borderRadius: 'var(--r-md)', border: '1px dashed var(--border2)', fontSize: 11.5, color: 'var(--muted)' }}>
              {trI18n("บันทึกก่อน แล้วแผง")} <b>{trI18n('เอกสารที่ต้องตามแก้')}</b> (PFMEA / Control Plan) {trI18n("จะขึ้นให้ใช้งาน")}
            </div>
          )}

          {detail.status !== 'closed' && (
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 16, flexWrap: 'wrap' }}>
              <button style={ghostBtn} onClick={() => setDetail(null)}>{trI18n('ยกเลิก')}</button>
              {canRecord && <button style={btnSt('var(--amber)')} onClick={() => save({ status: detail.id ? (detail.status === 'open' ? 'in_progress' : detail.status) : 'open' })}>{trI18n('บันทึก')}</button>}
              {canRecord && detail.id && detail.status !== 'verify' && (
                <button style={btnSt('var(--blue)')} onClick={() => {
                  if (!fc.attempt(['title', 'd5_corrective'])) return;
                  /* ไม่ตั้งวันที่มาตรการมีผล = ระบบวัดผลไม่ได้ และจะไม่มีวันเตือนว่าถึงเวลาสรุป
                     → เตือนแบบไม่บล็อก (ยังไม่ apply migration ก็ต้องส่งตรวจได้ตามปกติ) */
                  if (!detail.d6_effective_from) toast.info(trI18n("แนะนำ: กรอก \"วันที่มาตรการมีผลจริง\" ในแผง ประสิทธิผล ไม่งั้นระบบวัดผลให้ไม่ได้"));
                  save({ status: 'verify' }, 'ส่งตรวจประสิทธิผลแล้ว ✓');
                }}>{trI18n('ส่งตรวจประสิทธิผล')}</button>
              )}
              {canManage && detail.id && (
                <button style={btnSt('var(--green)')} onClick={async () => {
                  if (!fc.attempt(['title', 'd5_corrective', 'effectiveness', 'pe_review_status', 'pe_review_note'])) return;
                  /* ด่านเรื่องเอกสาร PE — IATF §10.2.3/10.2.4 บังคับให้ทบทวน PFMEA/Control Plan
                     ⚠️ soft gate โดยตั้งใจ: บังคับให้ "ตอบ" ไม่ได้บังคับให้ "แก้เสร็จ"
                        (แข็งเกินไปคนจะเลี่ยงด้วยการไม่เปิด CAPA เลย ซึ่งแย่กว่า) */

                  /* ── ด่านประสิทธิผล (IATF §10.2.4) — เตือนดัง แต่ไม่บล็อก ──
                     ตัวเลขบอกว่ายังไม่ลด = ปิดได้ถ้าคนยืนยัน แต่ต้อง stamp ไว้ให้เห็นตลอดไป
                     (บล็อกแข็ง คนจะเลี่ยงด้วยการไม่ตั้งค่าการวัดเลย ซึ่งแย่กว่า) */
                  const { j, m, busy } = effRef.current || {};
                  if (busy && !await askConfirm(trI18n("ตัวเลขประสิทธิผลยังคำนวณไม่เสร็จ — ปิดใบเลยไหม? (ผลที่บันทึกอาจไม่ใช่ค่าล่าสุด)"))) return;
                  const n = (v) => (Math.round((v || 0) * 10) / 10).toFixed(1);
                  if (j && (j.verdict === 'not_effective' || j.verdict === 'worse')) {
                    if (!await askConfirm(
                      `⚠️ ${trI18n("ตัวเลขจริงบอกว่าของเสียยังไม่ลด")}\n\n`
                      + `${trI18n("ก่อนแก้")} ${n(m?.beforePerDay)} ${trI18n("ชิ้น/วัน → หลังแก้")} ${n(m?.afterPerDay)} ${trI18n("ชิ้น/วัน")}\n`
                      + `${j.reason}\n\n${trI18n("ปกติควรกลับไปทบทวน D4 (สาเหตุราก) ก่อน\\nยืนยันจะปิดใบนี้เลยไหม? (ผลนี้จะถูกบันทึกไว้ในใบ")})`
                    )) return;
                  } else if (j && (j.verdict === 'too_early' || j.verdict === 'no_pivot' || j.verdict === 'no_data' || j.verdict === 'no_baseline')) {
                    if (!await askConfirm(
                      `${trI18n("ระบบยังวัดประสิทธิผลจากข้อมูลจริงไม่ได้")}\n(${j.reason})\n\n`
                      + `${trI18n("ปิดใบโดยอ้างอิงแค่ข้อความที่กรอกไว้ ใช่ไหม")}?`
                    )) return;
                  }
                  const stamp = j ? { _eff: { eff_verdict: j.verdict, eff_measured_at: new Date().toISOString(), eff_snapshot: m ? { ...m, reason: j.reason } : null } } : {};
                  save({ status: 'closed', ...stamp }, `${trI18n("ปิด")} ${detail.capa_no} ${trI18n("แล้ว")} ✓`);
                }}>{trI18n('ปิด CAPA')}</button>
              )}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
