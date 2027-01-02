/* 📦 NCRTab ของหน้า /qa (แยกจาก `src/pages/QualityControl.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-07)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับแท็บอยู่ที่ไฟล์เดิม */
import { useContext, useState, useMemo, useEffect, useCallback, useRef, useImperativeHandle } from 'react';
import { usePageTools } from '../../components/Page';
import useRowPick from '../../components/RowPick';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { UserContext } from '../../App';
import { qaViewScope } from '../../utils/qaViewScope';
import { checkWriteRows } from '../../utils/dbWrite';
import { QA_DONE_IN, ncrFlow, isOpenQaDoc } from '../../utils/qaDocStatus';
import StepFlow from '../../components/StepFlow';
import LineSelect from '../../components/LineSelect';
import PartSelect from '../../components/PartSelect';
import useColumnHistory from '../../utils/useColumnHistory';
import { loadLinesRes } from '../../utils/useProductionLines';
import { nextDocNo } from '../../utils/qaDocNo';
import { notifyEvent } from '../../utils/notifyEvent';
import StdFilterBar from '../../components/StdFilterBar';
import SearchInput from '../../components/SearchInput';
import { RegSortTh } from '../../components/RegistryTable';
import { NO_SORT, sortRows, matchesSearch } from '../../utils/tableSort';
import { CheckPlus } from '../../components/StdCheck';
import Segmented from '../../components/Segmented';
import { tr as trI18n } from '../../utils/i18n';
import { getWorkDate } from '../../utils/workDate';
import { Chip, Field, Modal, STATUS_SEG, btnSt, cardSt, fmtD, ghostBtn, inputSt, tdSt } from './shared';
import { useFieldCheck } from '../../components/Field';

/* กฎค่าผิด/ถูก (UI §6.63) — step = บังคับเฉพาะปุ่มของขั้นนั้น */
const NCR_RULES = { defect_desc: { required: true }, qty_found: { int: true, min: 0 }, qty_ng: { int: true, min: 0 } };
const NCR_STEP_RULES = { containment: { required: true, step: true, msg: 'กรอกมาตรการกักกันก่อน' }, disposition: { required: true, step: true, msg: 'เลือก disposition ก่อน' } };

// NCR มีสถานะ "ยกเลิก (เปิดผิด)" เพิ่ม (19/10 · utils/qaDocStatus) — CAPA ไม่มี จึงแยกชุด
const NCR_STATUS_SEG = [...STATUS_SEG, { value: 'cancelled', label: 'ยกเลิก' }];

/* ════════════════════════════════════════════════════════════════════════
   TAB 3 — NCR (Nonconformance Report)
   ════════════════════════════════════════════════════════════════════════ */
const NCR_STATUS = {
  open:        { label: 'เปิดใหม่',        color: 'var(--red)' },
  containment: { label: 'กักกันแล้ว',      color: 'var(--amber)' },
  disposition: { label: 'ตัดสินแล้ว',      color: 'var(--blue)' },
  closed:      { label: 'ปิดรายการ',       color: 'var(--green)' },
  cancelled:   { label: 'ยกเลิก (เปิดผิด)', color: '#6b7280' },
};
const NCR_SOURCE = { incoming: 'รับเข้า (Incoming)', inprocess: 'ในกระบวนการ', final: 'ตรวจสุดท้าย (Final)', customer: 'ลูกค้าเคลม' };
const NCR_SEV = { minor: { label: 'Minor', color: '#4d9fff' }, major: { label: 'Major', color: '#f59e0b' }, critical: { label: 'Critical', color: '#ef4444' } };
const SEV_ORDER = ['minor', 'major', 'critical'];   // เรียงตามความรุนแรง ไม่ใช่ตัวอักษร
const DISPO = { use_as_is: 'ใช้ตามสภาพ (Use as-is)', rework: 'ซ่อมแก้ (Rework)', sort: 'คัดแยก (Sort)', scrap: 'ทำลาย (Scrap)', return_supplier: 'คืน Supplier' };
const EMPTY_NCR = { report_date: '', line_name: '', part_no: '', part_name: '', source: 'inprocess', severity: 'minor', defect_desc: '', qty_found: '', qty_ng: '' };

const NCR_LIMIT = 300;

export function NCRTab({ newRef, lineObjs, canRecord, canManage, onOpenCapa, partOpts = [] }) {
  const { fullName, role, lineId, sections, scopeIdx } = useContext(UserContext);
  // 📜 part_no ที่เคยบันทึกใน qa_ncr (Main) — พาร์ทที่ทะเบียนยังไม่มี ยังเลือกซ้ำได้ (2026-09-07)
  const partHist = useColumnHistory(supabase, 'qa_ncr', 'part_no', { upper: true });
  const [list, setList] = useState([]);
  const [filter, setFilter] = useState('active'); // active | all | closed
  const [q, setQ] = useState('');
  const [sort, setSort] = useState(NO_SORT);
  const [createModal, setCreateModal] = useState(null);
  /* ปุ่ม "เพิ่ม" อยู่บน Tool Bar ของหน้าแม่ (UI §6.69) — หน้าแม่เรียก `newRef.current.open()` */
  useImperativeHandle(newRef, () => ({ open: () => setCreateModal({ ...EMPTY_NCR, report_date: getWorkDate() }) }), []);
  const [detail, setDetail] = useState(null);   // NCR ที่เปิดดู
  const [edit, setEdit] = useState({});          // field แก้ไขใน detail
  const newFc = useFieldCheck(createModal, NCR_RULES);
  const stepFc = useFieldCheck(detail ? edit : null, NCR_STEP_RULES);
  const [allLines, setAllLines] = useState([]);

  // leader → เห็น NCR เฉพาะครอบครัวไลน์ตัวเอง · role จำกัด sections → เฉพาะส่วนงาน · qa/mgr/admin → ทั้งหมด
  // 👁 ขอบเขตที่เห็น — ตัวเดียวทุกแท็บ (utils/qaViewScope · ส่วนงานที่ไม่มีไลน์ผลิต เช่น QA = ทั้งโรงงาน)
  const scopedLineNames = useMemo(() => {
    const v = qaViewScope(allLines, { role, lineId, sections, scopeIdx });
    return v.names ? [...v.names] : null;
  }, [role, lineId, sections, allLines]);
  useEffect(() => { loadLinesRes().then(({ data }) => setAllLines(data || [])); }, []);

  const load = useCallback(async () => {
    if (scopedLineNames && scopedLineNames.length === 0) { setList([]); return; }
    let q = supabase.from('qa_ncr').select('*').order('created_at', { ascending: false }).limit(NCR_LIMIT);
    if (filter === 'active') q = q.not('status', 'in', QA_DONE_IN);   // ยกเลิก (เปิดผิด) ไม่ใช่งานค้าง
    if (filter === 'closed') q = q.eq('status', 'closed');
    if (filter === 'cancelled') q = q.eq('status', 'cancelled');
    // จำกัดตามไลน์ — 🔴 ใบที่ไม่ระบุไลน์ต้องเห็นด้วย (`IN` ไม่จับ NULL ⇒ เปิดแล้วหายจากรายการ · audit 19/10)
    if (scopedLineNames) q = q.or(`line_name.is.null,line_name.in.(${scopedLineNames.map(n => `"${n.replace(/"/g, '\\"')}"`).join(',')})`);
    const { data, error } = await q;
    if (error) toast.error(`${trI18n("โหลด NCR ไม่สำเร็จ")}: ${error.message}`);
    setList(data || []);
  }, [filter, scopedLineNames]);
  useEffect(() => { load(); }, [load]);

  /* 🔒 กดเบิ้ล = ออกเลข NCR 2 ใบ — กันด้วย ref (state ยังไม่ทันอัปเดตระหว่าง await) */
  const creatingRef = useRef(false);
  const createNCR = async () => {
    if (creatingRef.current) return;
    creatingRef.current = true;
    try { await createNCRInner(); } finally { creatingRef.current = false; }
  };
  const createNCRInner = async () => {
    /* ด่านชั้น 2 — ซ่อนปุ่มไม่ใช่ด่าน (โมดัลเปิดค้างตอนสิทธิ์เปลี่ยน / ยิงตรง) · NCR = บันทึกคุณภาพมีเลขที่ */
    if (!canRecord) { toast.error(trI18n("เปิด/แก้ NCR ต้องมีสิทธิ์ qa:record")); return; }
    const f = createModal;
    if (!newFc.attempt()) return;
    /* ✏️ แก้หัวใบที่เปิดผิด (19/10 · หน้างานแจ้ง "เปิดผิดแก้ไม่ได้") — ฟอร์มเดียวกับตอนเปิด ไม่ออกเลขใหม่ */
    if (f.id) {
      const ok = checkWriteRows(await supabase.from('qa_ncr').update({
        report_date: f.report_date || getWorkDate(),
        line_name: f.line_name || null, part_no: (f.part_no || '').trim() || null, part_name: (f.part_name || '').trim() || null,
        source: f.source, severity: f.severity, defect_desc: f.defect_desc.trim(),
        qty_found: parseInt(f.qty_found) || 0, qty_ng: parseInt(f.qty_ng) || 0,
      }).eq('id', f.id).select('id'), `${trI18n("แก้")} ${f.ncr_no}`);
      if (!ok) return;
      toast.success(`${trI18n("แก้")} ${f.ncr_no} ${trI18n("แล้ว")} ✓`);
      setCreateModal(null);
      await load();
      const { data } = await supabase.from('qa_ncr').select('*').eq('id', f.id).single();
      if (data) setDetail(data);
      return;
    }
    const ncr_no = await nextDocNo('qa_ncr', 'ncr_no', 'NCR');
    if (!ncr_no) { toast.error(trI18n("ออกเลขที่ NCR ไม่สำเร็จ — ยังไม่ได้บันทึก ลองใหม่อีกครั้ง")); return; }
    const ins = await supabase.from('qa_ncr').insert({
      ncr_no, report_date: f.report_date || getWorkDate(),
      line_name: f.line_name || null, part_no: f.part_no.trim() || null, part_name: f.part_name.trim() || null,
      source: f.source, severity: f.severity, defect_desc: f.defect_desc.trim(),
      qty_found: parseInt(f.qty_found) || 0, qty_ng: parseInt(f.qty_ng) || 0,
      created_by: fullName || null,
    }).select('id');
    if (!checkWriteRows(ins, `${trI18n("สร้าง")} ${ncr_no}`)) return;
    notifyEvent({
      event: 'qa_ncr_opened', type: 'error', ref_table: 'qa_ncr',
      line_name: f.line_name || null, actor: fullName,
      lines: [
        `📄 ${ncr_no} · ${f.severity === 'critical' ? '🔴 critical' : f.severity === 'major' ? '🟠 major' : '🟡 minor'}`,
        `🏭 ${trI18n("ไลน์")}: ${f.line_name || '—'} · ${trI18n("พาร์ท")}: ${f.part_no.trim() || '—'}`,
        `🚫 NG ${parseInt(f.qty_ng) || 0} / ${trI18n("ตรวจ")} ${parseInt(f.qty_found) || 0}`,
        `📝 ${f.defect_desc.trim()}`,
      ],
    });
    toast.success(`${trI18n("เปิด")} ${ncr_no} ${trI18n("แล้ว")} ✓`);
    setCreateModal(null);
    load();
  };

  /* ❌ ยกเลิก NCR ที่เปิดผิด/ใบซ้ำ — ไม่ลบ (เลขที่ต้องสอบย้อนได้) · เหตุผลบังคับ (DB check) · ผูก 8D แล้ว = ห้าม */
  const cancelNCR = async (n) => {
    if (!canManage) { toast.error(trI18n("ยกเลิกใบ NCR ต้องมีสิทธิ์ qa:manage")); return; }
    const { count, error: eC } = await supabase.from('qa_capa').select('id', { count: 'exact', head: true }).eq('ncr_id', n.id);
    if (eC || count == null) { toast.error(trI18n("ตรวจใบ 8D ที่ผูกอยู่ไม่สำเร็จ — ยังยกเลิกไม่ได้")); return; }
    if (count > 0) { toast.error(`${n.ncr_no} ${trI18n("มีใบ 8D ผูกอยู่")} ${count} ${trI18n("ใบ — ยกเลิกไม่ได้ (ปิดผ่านขั้นตอนปกติแทน")})`); return; }
    const reason = window.prompt(`${trI18n("ยกเลิก")} ${n.ncr_no} — ${trI18n("เหตุผล (เช่น เปิดซ้ำกับ NCR-xxx / ควรเป็นเคลมลูกค้า")}):`);
    if (reason == null) return;
    if (!reason.trim()) { toast.error(trI18n("ต้องใส่เหตุผลการยกเลิก")); return; }
    const ok = checkWriteRows(await supabase.from('qa_ncr').update({
      status: 'cancelled', cancel_reason: reason.trim(), cancelled_by: fullName || null, cancelled_at: new Date().toISOString(),
    }).eq('id', n.id).select('id'), `${trI18n("ยกเลิก")} ${n.ncr_no}`);
    if (!ok) return;
    toast.success(`${trI18n("ยกเลิก")} ${n.ncr_no} ${trI18n("แล้ว (ดูได้ที่ตัวกรอง \"ยกเลิก")}")`);
    setDetail(null); load();
  };

  const updateNCR = async (id, patch, msg) => {
    if (!canRecord) { toast.error(trI18n("แก้ใบ NCR ต้องมีสิทธิ์ qa:record")); return false; }
    // นับแถวที่เขียนจริง (กฎเขียน DB ข้อ 2) — RLS ปฏิเสธ UPDATE = 0 แถวไม่มี error
    if (!checkWriteRows(await supabase.from('qa_ncr').update(patch).eq('id', id).select('id'), msg || trI18n("บันทึกใบ NCR"))) return false;
    toast.success(msg);
    await load();
    const { data } = await supabase.from('qa_ncr').select('*').eq('id', id).single();
    setDetail(data);
    return true;
  };

  const openDetail = (n) => {
    setDetail(n);
    setEdit({ containment: n.containment || '', root_cause: n.root_cause || '', disposition: n.disposition || '', disposition_note: n.disposition_note || '' });
  };

  const sevText = (n) => trI18n(NCR_SEV[n.severity]?.label) || n.severity;
  const statusText = (n) => trI18n(NCR_STATUS[n.status]?.label) || n.status;
  const srcText = (n) => NCR_SOURCE[n.source] || n.source;
  const shown = sortRows(
    list.filter(n => matchesSearch(q, [n.ncr_no, fmtD(n.report_date), n.line_name, n.part_no, n.part_name, n.defect_desc, n.qty_ng, srcText(n), sevText(n), statusText(n)])),
    sort,
    { no: n => n.ncr_no, date: n => n.report_date, line: n => n.line_name, part: n => n.part_no, defect: n => n.defect_desc,
      ng: n => (n.qty_ng == null ? null : Number(n.qty_ng)), source: srcText, sev: n => SEV_ORDER.indexOf(n.severity), status: statusText });

  const pick = useRowPick(shown);
  usePageTools([pick.tool('edit', n => openDetail(n))].filter(Boolean));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* แถวเดียวตาม ui-standard §5 (24/12) · ค้นหา/เรียงทำกับใบที่โหลดมา (ล่าสุด 300) ⇒ ชนเพดานต้องบอกบนจอ */}
      <StdFilterBar crumbs={[{ label: 'ของเสีย / ปัญหา' }, { label: 'NCR ของเสีย' }]}>
        <SearchInput value={q} onChange={setQ} fields={trI18n('ทุกคอลัมน์ในตาราง')} />
        <span className="filter-count">{shown.length} {trI18n('ใบ')}{list.length >= NCR_LIMIT ? ` · ${trI18n('จากใบล่าสุด')} ${NCR_LIMIT} ${trI18n('ใบ')}` : ''}</span>
        <Segmented label={trI18n('สถานะ')} value={filter} onChange={setFilter} options={NCR_STATUS_SEG} />
      </StdFilterBar>

      <div className="table-sticky" style={{ ...cardSt, padding: 0, overflowX: 'auto' }}>
        <table className="m-cards tbl-line" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
          <thead><tr>
            <RegSortTh k="no" sort={sort} onSort={setSort}>{trI18n('เลขที่')}</RegSortTh><RegSortTh k="date" sort={sort} onSort={setSort}>{trI18n('วันที่')}</RegSortTh><RegSortTh k="line" sort={sort} onSort={setSort}>{trI18n('ไลน์')}</RegSortTh><RegSortTh k="part" sort={sort} onSort={setSort}>Part</RegSortTh>
            <RegSortTh k="defect" sort={sort} onSort={setSort}>{trI18n('ปัญหา')}</RegSortTh><RegSortTh k="ng" sort={sort} onSort={setSort}>NG</RegSortTh><RegSortTh k="source" sort={sort} onSort={setSort}>{trI18n('ที่มา')}</RegSortTh><RegSortTh k="sev" sort={sort} onSort={setSort}>{trI18n('ระดับ')}</RegSortTh><RegSortTh k="status" sort={sort} onSort={setSort}>{trI18n('สถานะ')}</RegSortTh>{!pick.on && <th style={{ width: 52 }} aria-label={trI18n('ตรวจสอบ')} />}
          </tr></thead>
          <tbody>
            {shown.map(n => (
              <tr key={n.id} {...(pick.on ? pick.row(n, openDetail) : { onClick: () => openDetail(n) })} style={{ cursor: 'pointer' }}
                onMouseEnter={e => e.currentTarget.style.background = 'var(--bg3)'}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                <td style={{ ...tdSt, fontWeight: 700, whiteSpace: 'nowrap' }}>{n.ncr_no}</td>
                <td style={{ ...tdSt, whiteSpace: 'nowrap' }}>{fmtD(n.report_date)}</td>
                <td style={tdSt}>{n.line_name || '—'}</td>
                <td style={tdSt}>{n.part_no || '—'}</td>
                <td style={{ ...tdSt, maxWidth: 260, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{n.defect_desc}</td>
                <td style={{ ...tdSt, textAlign: 'right', fontWeight: 700, color: n.qty_ng ? 'var(--red)' : undefined }}>{n.qty_ng}</td>
                <td style={tdSt}>{NCR_SOURCE[n.source] || n.source}</td>
                <td style={tdSt}><Chip label={trI18n(NCR_SEV[n.severity]?.label) || n.severity} color={NCR_SEV[n.severity]?.color || '#6b7280'} /></td>
                <td style={tdSt}><Chip label={trI18n(NCR_STATUS[n.status]?.label) || n.status} color={NCR_STATUS[n.status]?.color || '#6b7280'} /></td>
                {!pick.on && <td style={{ ...tdSt, textAlign: 'center' }}><CheckPlus done name={n.ncr_no || ''} onClick={e => { e.stopPropagation(); openDetail(n); }} /></td>}
              </tr>
            ))}
            {shown.length === 0 && <tr><td style={tdSt} colSpan={10}><span style={{ color: 'var(--muted)' }}>{list.length ? `${trI18n('ไม่พบใบที่ตรงกับคำค้น')} (${trI18n('จากทั้งหมด')} ${list.length} ${trI18n('ใบ')})` : trI18n('ไม่มีรายการ')}</span></td></tr>}
          </tbody>
        </table>
      </div>

      {createModal && (
        <Modal title={createModal.id ? `${trI18n("แก้ข้อมูล")} ${createModal.ncr_no}` : trI18n("เปิด NCR ใหม่")} onClose={() => setCreateModal(null)} width={560}>
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <Field label={trI18n('วันที่พบ')}><input type="date" style={inputSt} value={createModal.report_date} onChange={e => setCreateModal(f => ({ ...f, report_date: e.target.value }))} /></Field>
            <Field label={trI18n('ไลน์ผลิต')}>
              {/* <LineSelect> กรอง scope (leader = ครอบครัวไลน์ · sections) ให้เอง — ถอด filter ที่เขียนเองออก (2026-09-07) */}
              <LineSelect lines={lineObjs} value={createModal.line_name || ''} placeholder={trI18n('— ไม่ระบุ —')} style={inputSt}
                role={role} lineId={lineId} sections={sections}
                onChange={v => setCreateModal(f => ({ ...f, line_name: v }))} />
            </Field>
            {/* part_no ของ NCR ถูกก๊อปเข้า CAPA (กุญแจหาเอกสาร PE) → ต้องมาจากทะเบียนพาร์ท (2026-09-07) */}
            <Field label="Part No.">
              <PartSelect value={createModal.part_no} options={partOpts} history={partHist}
                onChange={({ part_no, part_name }) => setCreateModal(f => ({ ...f, part_no, ...(part_name != null ? { part_name } : {}) }))} />
            </Field>
            <Field label="Part Name"><input style={inputSt} value={createModal.part_name} onChange={e => setCreateModal(f => ({ ...f, part_name: e.target.value }))} /></Field>
            <Field label={trI18n('ที่มา')}>
              <select style={inputSt} value={createModal.source} onChange={e => setCreateModal(f => ({ ...f, source: e.target.value }))}>
                {Object.entries(NCR_SOURCE).map(([v, l]) => <option key={v} value={v}>{trI18n(l)}</option>)}
              </select>
            </Field>
            <Field label={trI18n('ระดับความรุนแรง')}>
              <select style={inputSt} value={createModal.severity} onChange={e => setCreateModal(f => ({ ...f, severity: e.target.value }))}>
                {Object.entries(NCR_SEV).map(([v, s]) => <option key={v} value={v}>{trI18n(s.label)}</option>)}
              </select>
            </Field>
            <Field label={trI18n('จำนวนที่ตรวจพบ/กักกัน (ชิ้น)')} fc={newFc} name="qty_found"><input type="number" style={inputSt} value={createModal.qty_found} onChange={e => setCreateModal(f => ({ ...f, qty_found: e.target.value }))} /></Field>
            <Field label={trI18n('จำนวน NG (ชิ้น)')} fc={newFc} name="qty_ng"><input type="number" style={inputSt} value={createModal.qty_ng} onChange={e => setCreateModal(f => ({ ...f, qty_ng: e.target.value }))} /></Field>
            <Field label={trI18n('รายละเอียดของเสีย / สิ่งที่ไม่เป็นไปตามข้อกำหนด')} fc={newFc} name="defect_desc" span>
              <textarea rows={3} style={{ ...inputSt, resize: 'vertical' }} value={createModal.defect_desc} onChange={e => setCreateModal(f => ({ ...f, defect_desc: e.target.value }))} />
            </Field>
          </div>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
            <button style={ghostBtn} onClick={() => setCreateModal(null)}>{trI18n('ยกเลิก')}</button>
            <button style={btnSt('var(--red)')} onClick={createNCR}>{createModal.id ? trI18n('บันทึกการแก้ไข') : trI18n('เปิด NCR')}</button>
          </div>
        </Modal>
      )}

      {detail && (
        <Modal title={`${detail.ncr_no}`} onClose={() => setDetail(null)} width={560}>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            <Chip label={trI18n(NCR_STATUS[detail.status]?.label) || detail.status} color={NCR_STATUS[detail.status]?.color || '#6b7280'} />
            <Chip label={trI18n(NCR_SEV[detail.severity]?.label) || detail.severity} color={NCR_SEV[detail.severity]?.color || '#6b7280'} />
            <Chip label={NCR_SOURCE[detail.source] || detail.source} color="var(--blue)" />
          </div>
          {/* 🪜 ถึงขั้นไหน — กฎ ncrFlow() (utils/qaDocStatus.js) · UI §6.30 */}
          {(() => { const f = ncrFlow(detail); return <div style={{ marginBottom: 12 }}><StepFlow steps={f.steps} waiting={f.waiting} unknown={!f.known} /></div>; })()}
          <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 13, marginBottom: 12 }}>
            <div><b>{trI18n('วันที่พบ:')}</b> {fmtD(detail.report_date)}</div>
            <div><b>{trI18n('ไลน์:')}</b> {detail.line_name || '—'}</div>
            <div><b>Part:</b> {detail.part_no || '—'} {detail.part_name || ''}</div>
            <div><b>{trI18n('พบ/NG:')}</b> {detail.qty_found} / <span style={{ color: 'var(--red)', fontWeight: 700 }}>{detail.qty_ng}</span> {trI18n('ชิ้น')}</div>
            <div style={{ gridColumn: '1 / -1' }}><b>{trI18n('ปัญหา:')}</b> {detail.defect_desc}</div>
            <div style={{ gridColumn: '1 / -1', color: 'var(--muted)', fontSize: 11.5 }}>{trI18n('เปิดโดย')} {detail.created_by || '—'}{detail.closed_at ? ` · ${trI18n("ปิดเมื่อ")} ${fmtD(detail.closed_at.slice(0, 10))} ${trI18n("โดย")} ${detail.closed_by || '—'}` : ''}</div>
            {detail.status === 'cancelled' && (
              <div style={{ gridColumn: '1 / -1', color: '#6b7280', fontSize: 12.5 }}>{trI18n('❌ ยกเลิกโดย')} {detail.cancelled_by || '—'} — {detail.cancel_reason}</div>
            )}
          </div>
          {/* ✏️ / ❌ ใบที่เปิดผิด — แก้หัวใบได้จนกว่าจะปิด · ยกเลิกได้ถ้ายังไม่ผูก 8D (เลขที่คงอยู่ ไม่ลบเอกสาร) */}
          {isOpenQaDoc(detail) && canRecord && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
              <button style={ghostBtn} onClick={() => setCreateModal({ ...EMPTY_NCR, ...detail, part_no: detail.part_no || '', part_name: detail.part_name || '' })}>{trI18n('แก้ข้อมูลใบ (ไลน์/พาร์ท/อาการ/จำนวน)')}</button>
              <button style={ghostBtn} onClick={() => cancelNCR(detail)}>{trI18n('ยกเลิกใบนี้ (เปิดผิด)')}</button>
            </div>
          )}

          {isOpenQaDoc(detail) && canRecord ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label={trI18n('1) มาตรการกักกันชั่วคราว (Containment)')} fc={stepFc} name="containment">
                <textarea rows={2} style={{ ...inputSt, resize: 'vertical' }} value={edit.containment} onChange={e => setEdit(x => ({ ...x, containment: e.target.value }))} />
              </Field>
              <Field label={trI18n('2) สาเหตุเบื้องต้น (Root Cause)')}>
                <textarea rows={2} style={{ ...inputSt, resize: 'vertical' }} value={edit.root_cause} onChange={e => setEdit(x => ({ ...x, root_cause: e.target.value }))} />
              </Field>
              {canManage && (
                <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <Field label={trI18n('3) Disposition (เฉพาะ qa:manage)')} fc={stepFc} name="disposition">
                    <select style={inputSt} value={edit.disposition} onChange={e => setEdit(x => ({ ...x, disposition: e.target.value }))}>
                      <option value="">{trI18n('— เลือก —')}</option>
                      {Object.entries(DISPO).map(([v, l]) => <option key={v} value={v}>{trI18n(l)}</option>)}
                    </select>
                  </Field>
                  <Field label={trI18n('หมายเหตุ disposition')}>
                    <input style={inputSt} value={edit.disposition_note} onChange={e => setEdit(x => ({ ...x, disposition_note: e.target.value }))} />
                  </Field>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                <button style={ghostBtn} onClick={() => onOpenCapa(detail)}>{trI18n('เปิด 8D CAPA จาก NCR นี้')}</button>
                <button style={btnSt('var(--amber)')} onClick={() => {
                  if (!stepFc.attempt(['containment'])) return;
                  updateNCR(detail.id, {
                    containment: edit.containment.trim(), root_cause: edit.root_cause.trim() || null,
                    status: detail.status === 'open' ? 'containment' : detail.status,
                  }, 'บันทึกมาตรการกักกันแล้ว ✓');
                }}>{trI18n('บันทึกกักกัน')}</button>
                {canManage && (
                  <>
                    <button style={btnSt('var(--blue)')} onClick={() => {
                      if (!stepFc.attempt(['disposition'])) return;
                      updateNCR(detail.id, {
                        containment: edit.containment.trim() || null, root_cause: edit.root_cause.trim() || null,
                        disposition: edit.disposition, disposition_note: edit.disposition_note.trim() || null,
                        disposition_by: fullName || null, status: 'disposition',
                      }, 'บันทึก disposition แล้ว ✓');
                    }}>{trI18n('บันทึก Disposition')}</button>
                    <button style={btnSt('var(--green)')} onClick={() => {
                      if (!stepFc.attempt(['containment', ...(detail.disposition ? [] : ['disposition'])])) return;
                      updateNCR(detail.id, {
                        status: 'closed', closed_at: new Date().toISOString(), closed_by: fullName || null,
                        ...(edit.disposition ? { disposition: edit.disposition, disposition_note: edit.disposition_note.trim() || null, disposition_by: fullName || null } : {}),
                        containment: edit.containment.trim() || null, root_cause: edit.root_cause.trim() || null,
                      }, `${trI18n("ปิด")} ${detail.ncr_no} ${trI18n("แล้ว")} ✓`);
                    }}>{trI18n('ปิด NCR')}</button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, fontSize: 13 }}>
              <div><b>{trI18n('กักกัน:')}</b> {detail.containment || '—'}</div>
              <div><b>Root cause:</b> {detail.root_cause || '—'}</div>
              <div><b>Disposition:</b> {DISPO[detail.disposition] || '—'} {detail.disposition_note ? `(${detail.disposition_note})` : ''} {detail.disposition_by ? `· ${trI18n("โดย")} ${detail.disposition_by}` : ''}</div>
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
