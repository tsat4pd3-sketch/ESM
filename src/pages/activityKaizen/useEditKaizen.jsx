/* ══ 💡 Kaizen → Edit Data › ใบ Kaizen (06/12 · loop smf01) ══
   · ตารางใบ Kaizen ทั้งปี + กรองสถานะ · ปุ่มมาตรฐาน เพิ่ม/แก้/ลบ + ปุ่มเกินมาตรฐาน "ประเมิน" ต่อท้ายขวาบน (UI-CONVENTIONS 06/12)
   · สิทธิ์ (ชั้น ③ ที่ส่วนงานของผู้เสนอ · DB ตัดสินซ้ำ act05_can_write/act05_can_eval + trigger act05_guard):
     submit = ส่ง/แก้/ลบใบที่ยังไม่ประเมิน · approve = ประเมินใบของส่วนงานตัวเอง (ผจก.ต้นสังกัด) · manage = ทุกส่วนงาน + ใบที่ประเมินแล้ว */
import { useContext, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { fmtDate } from '../../utils/dateFormat';
import { getWorkDate } from '../../utils/workDate';
import { canWriteUnit } from '../../utils/writeScope';
import { checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { Table5s } from '../activity5s/setting';
import { BUCKET } from './labels.js';
import { KINDS, STATUS, unitLabel } from './kaizen.js';
import KaizenSheet, { StatusChip } from './KaizenSheet';
import { useSignedUrls } from '../activityKyt/useKyt.js';
import KaizenModal from './KaizenModal';
import ReviewModal from './ReviewModal';

const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const OPEN = new Set(['submitted', 'returned']);

/** สิทธิ์รายส่วนงาน — ใช้ทั้งปุ่มและในฟอร์ม (ห้ามถือแค่การซ่อนปุ่มเป็นด่าน · DB เช็คซ้ำ) */
export function useKaizenGate(canManage, canSubmit, canApprove, canCheck = false) {
  const { role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits } = useContext(UserContext) || {};
  return useMemo(() => {
    const wctx = { role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits };
    const inScope = (s) => !!s && canWriteUnit(wctx, s, { unknownTarget: 'block' }).ok;
    const canWriteSec = (s) => canManage || ((canSubmit || canCheck || canApprove) && inScope(s));
    const canEvalSec = (s) => canManage || (canApprove && inScope(s));
    const canCheckSec = (s) => canEvalSec(s) || (canCheck && inScope(s));
    return {
      canWriteSec, canEvalSec, canCheckSec,
      /* หัวหน้างานตรวจได้เฉพาะใบ "รอตรวจ" · ผจก.ประเมินได้ทุกสถานะ (หน่วยที่ไม่มีหัวหน้างาน ห้ามค้าง) */
      checkable: (k) => !!k && k.status === 'submitted' && canCheckSec(k.section),
      editable: (k) => !!k && canWriteSec(k.section) && (OPEN.has(k.status) || canEvalSec(k.section)),
      deletable: (k) => !!k && canWriteSec(k.section) && (OPEN.has(k.status) || canManage),
      evaluable: (k) => !!k && canEvalSec(k.section),
    };
  }, [canManage, canSubmit, canApprove, canCheck, role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits]);
}

function ViewModal({ k, onClose }) {
  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 900px)', maxWidth: 900, maxHeight: '94vh', overflowY: 'auto' }}>
        <ViewBody k={k} />
        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 14 }}><button className="pg-btn" onClick={onClose}>{tr('ปิด')}</button></div>
      </div>
    </div>
  );
}
function ViewBody({ k }) {
  const urls = useSignedUrls(BUCKET, [k.before_path, k.after_path]);
  return <KaizenSheet k={k} urls={urls} />;
}

const CFG = {
  key: 'id',
  columns: [
    { key: 'reg_no', label: 'เลขทะเบียน', width: 110, mono: true, render: (r) => r.reg_no || '-' },
    { key: 'kaizen_date', label: 'วันที่', width: 96, render: (r) => fmtDate(r.kaizen_date) },
    { key: 'emp', label: 'ผู้เสนอ', render: (r) => `${r.employee_name} (${r.employee_code})` },
    { key: 'unit', label: 'ส่วนงาน › แผนก', render: (r) => unitLabel(r) },
    { key: 'title', label: 'เรื่อง', render: (r) => r.title },
    { key: 'kind', label: 'ประเภท', width: 80, render: (r) => tr(KINDS.find(x => x.value === r.kind)?.label || r.kind) + (r.kind !== 'individual' ? ` +${(r.members || []).length}` : '') },
    { key: 'status', label: 'สถานะ', width: 130, render: (r) => <StatusChip status={r.status} /> },
    { key: 'grade', label: 'เกรด / รางวัล', width: 100, render: (r) => (r.grade ? `${r.grade} · ${r.reward_baht} ฿` : '-') },
    { key: 'by', label: 'แก้ล่าสุด', render: (r) => r.updated_by_name || '-' },
  ],
};

/** @param {{ sec: string, tab: string, year: number, yearPick: any, canManage: boolean, canSubmit: boolean, canApprove: boolean, data: any, q: string, reload: () => void }} p */
export default function useEditKaizen({ sec, tab, year, yearPick, canManage, canSubmit, canApprove, canCheck, data, q, reload }) {
  const active = tab === 'edit' && sec === 'kaizen';
  const gate = useKaizenGate(canManage, canSubmit, canApprove, canCheck);
  const [status, setStatus] = useState('');
  const [pick, setPick] = useState(null);
  const [modal, setModal] = useState(null);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (data?.kaizens || [])
      .filter(k => !status || (status === 'mine_check' ? gate.checkable(k) && !gate.canEvalSec(k.section)
        : status === 'mine' ? (k.status === 'checked' || k.status === 'submitted') && gate.evaluable(k) : k.status === status))
      .filter(k => !n || `${k.reg_no || ''} ${k.ref_code || ''} ${k.employee_name} ${k.employee_code} ${unitLabel(k)} ${k.title} ${k.before_text} ${k.after_text}`.toLowerCase().includes(n))
      .sort((a, b) => String(b.kaizen_date).localeCompare(String(a.kaizen_date)) || b.id - a.id);
  }, [data, status, q, gate]);
  const current = rows.find(r => r.id === pick) || null;
  const pendingMine = (data?.kaizens || []).filter(k => (k.status === 'checked' || k.status === 'submitted') && gate.evaluable(k)).length;
  const checkMine = (data?.kaizens || []).filter(k => gate.checkable(k) && !gate.canEvalSec(k.section)).length;

  const openAdd = () => {
    const today = getWorkDate();
    setModal({ kind: 'form', mode: 'add', init: {
      employee_code: '', employee_name: '', section: '', department: '', phone: '', title: '',
      kaizen_date: Number(today.slice(0, 4)) === year ? today : `${year}-01-01`, kind: 'individual', members: [],
      before_text: '', after_text: '', categories: [], category_other: '', cost_baht: '', return_baht: '', payback_months: '', non_money_result: '',
    } });
  };
  const openEdit = (k) => setModal({ kind: 'form', mode: 'edit', init: { ...k, members: k.members || [], categories: k.categories || [],
    cost_baht: k.cost_baht ?? '', return_baht: k.return_baht ?? '', payback_months: k.payback_months ?? '' } });
  const openReview = (k) => setModal({ kind: 'review', k, stage: 'eval' });
  const openCheck = (k) => setModal({ kind: 'review', k, stage: 'check' });
  const print = async () => {
    if (!current) return;
    const paths = [current.before_path, current.after_path].filter(Boolean);
    const { data: su } = paths.length ? await supabase.storage.from(BUCKET).createSignedUrls(paths, 600) : { data: [] };
    const urls = Object.fromEntries((su || []).filter(x => x.signedUrl).map(x => [x.path, x.signedUrl]));
    const { printKaizen } = await import('../../lib/kaizenPrint.js');
    if (!await printKaizen({ k: current, urls, today: getWorkDate() })) toast.error(tr('เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — อนุญาต pop-up ให้เว็บนี้ก่อน'));
  };

  const remove = async () => {
    if (!current) return;
    if (!await askConfirm(`${tr('ลบใบ Kaizen')} "${current.title}" ${tr('ของ')} ${current.employee_name} ${tr('(รวมรูปก่อน/หลัง)')} ?`)) return;
    const res = await supabase.from('act05_kaizen').delete().eq('id', current.id).select('id');
    if (!checkWriteRows(res, tr('ลบใบ Kaizen'))) return;
    const files = [current.before_path, current.after_path].filter(Boolean);
    if (files.length) await supabase.storage.from(BUCKET).remove(files);    // ลบไฟล์หลังนับแถว > 0 แล้วเท่านั้น
    toast.success(`${tr('ลบใบ Kaizen')} "${current.title}" ${tr('แล้ว')}`);
    setPick(null); reload();
  };

  const noPerm = !(canManage || canSubmit || canApprove);
  const whyRow = !current ? 'คลิกเลือกแถวในตารางก่อน' : 'ใบนี้อยู่นอกส่วนงานของบัญชีนี้ หรือประเมินแล้ว (แก้ได้เฉพาะ ผจก.ต้นสังกัด)';
  const tools = !active ? [] : [
    { key: 'add', label: 'ส่ง Kaizen', onClick: openAdd, disabled: !data || noPerm, why: 'ไม่มีสิทธิ์ส่ง Kaizen (act_kaizen:submit)' },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !gate.editable(current), why: whyRow },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !gate.deletable(current), why: !current ? whyRow : 'ใบที่ประเมินแล้วลบได้เฉพาะผู้ดูแล (act_kaizen:manage) · หรือใบอยู่นอกส่วนงาน' },
    { key: 'check', glyph: '🔎', label: `ตรวจ (หัวหน้างาน)${checkMine ? ` · รอ ${checkMine}` : ''}`, onClick: () => current && openCheck(current),
      disabled: !gate.checkable(current), why: !current ? 'คลิกเลือกใบที่จะตรวจก่อน' : 'ตรวจได้เฉพาะใบ "รอหัวหน้างานตรวจ" ของส่วนงานตัวเอง (act_kaizen:check)' },
    { key: 'review', glyph: '✅', label: `ประเมิน (ผจก.ต้นสังกัด)${pendingMine ? ` · รอ ${pendingMine}` : ''}`, onClick: () => current && openReview(current),
      disabled: !gate.evaluable(current), why: !current ? 'คลิกเลือกใบที่จะประเมินก่อน' : 'ประเมินได้เฉพาะ ผจก.ต้นสังกัดของส่วนงานนี้ (act_kaizen:approve)' },
    { key: 'print', glyph: '🖨️', label: 'พิมพ์ใบ Kaizen', onClick: print, disabled: !current, why: 'คลิกเลือกใบที่จะพิมพ์ก่อน' },
  ];

  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <select style={sel} value={status} onChange={e => { setStatus(e.target.value); setPick(null); }} aria-label={tr('สถานะ')}>
          <option value="">{tr('ทุกสถานะ')}</option>
          {canCheck && !canApprove && !canManage && <option value="mine_check">{tr('รอฉันตรวจ')} ({checkMine})</option>}
          {(canApprove || canManage) && <option value="mine">{tr('รอฉันประเมิน')} ({pendingMine})</option>}
          {Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{tr(s.label)}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{!data ? tr('กำลังโหลด…') : `${rows.length} ${tr('ใบ')} · ${tr('ดับเบิลคลิกแถว = เปิดใบ')}`}</span>
      </div>
      {data && noPerm && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์ส่ง Kaizen (สิทธิ์ "act_kaizen:submit")')}</div>}
      {data && checkMine > 0 && status !== 'mine_check' && <div style={{ fontSize: 12, color: 'var(--amber)' }}>⏳ {tr('มีใบรอคุณตรวจ')} {checkMine} {tr('ใบ — เลือกสถานะ "รอฉันตรวจ"')}</div>}
      {data && pendingMine > 0 && status !== 'mine' && <div style={{ fontSize: 12, color: 'var(--amber)' }}>⏳ {tr('มีใบรอคุณประเมิน')} {pendingMine} {tr('ใบ — เลือกสถานะ "รอฉันประเมิน"')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      <Table5s cfg={CFG} rows={rows} ctx={{}} selected={pick} onSelect={setPick}
        onOpen={(k) => ((k.status === 'submitted' || k.status === 'checked') && gate.evaluable(k) ? openReview(k)
          : gate.checkable(k) ? openCheck(k) : gate.editable(k) ? openEdit(k) : gate.evaluable(k) ? openReview(k) : setModal({ kind: 'view', k }))}
        empty={!data ? tr('กำลังโหลด…') : tr('ยังไม่มีใบ Kaizen ในช่วงนี้')} />
    </>
  );
  const done = (id) => { setModal(null); setPick(id); reload(); };
  const modalEl = !modal ? null
    : modal.kind === 'form' ? <KaizenModal mode={modal.mode} init={modal.init} employees={data?.employees || []} canWriteSec={gate.canWriteSec} onClose={() => setModal(null)} onSaved={done} />
    : modal.kind === 'review' ? <ReviewModal k={modal.k} stage={modal.stage} onClose={() => setModal(null)} onSaved={done} />
    : <ViewModal k={modal.k} onClose={() => setModal(null)} />;
  return { tools, body, modal: modalEl };
}
