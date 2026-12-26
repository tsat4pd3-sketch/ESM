/* ══ 👥 QCC → Edit Data › โครงการ QCC (06/12 · loop smf01) ══
   · ตารางโครงการทั้งปี + กรองสถานะ · ปุ่มมาตรฐาน เพิ่ม/แก้/ลบ + ปุ่มเกินมาตรฐาน "พิจารณา" ต่อท้ายขวาบน (UI-CONVENTIONS 06/12)
   · สิทธิ์ (DB ตัดสินซ้ำ: act06_can_write / act06_can_review + trigger act06_guard):
     submit = สร้าง/แก้/ส่ง/ลบร่าง ของส่วนงานที่แก้ได้ (ชั้น ③ ที่ส่วนงานของกลุ่ม) · ส่งแล้วล็อก แก้ได้อีกเมื่อ "ไม่ผ่าน"
     พิจารณา = คณะกรรมการ QCC ของปี (Setting › ทีม) หรือ act_qcc:approve · ห้ามพิจารณากลุ่มที่ตัวเองเป็นหัวหน้ากลุ่ม (ยกเว้น manage)
   · จอรายการไม่ดึง forms — เปิดใบค่อยดึงทีละใบ (loadQccFull) */
import { useContext, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { tr } from '../../utils/i18n';
import { canWriteUnit } from '../../utils/writeScope';
import { checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { Table5s } from '../activity5s/setting';
import { BUCKET } from './labels.js';
import { PHOTO_SLOTS, STATUS, unitLabel } from './qcc.js';
import { loadQccFull } from './useQcc.js';
import QccModal, { StatusChip } from './QccModal';

const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const OPEN = new Set(['draft', 'rejected']);
const mon = (d) => String(d || '').slice(0, 7);
const baht = (n) => (n ? Number(n).toLocaleString('en-US', { maximumFractionDigits: 0 }) : '-');

/** สิทธิ์รายแถว — ใช้ทั้งปุ่มและในฟอร์ม (ห้ามถือแค่การซ่อนปุ่มเป็นด่าน · DB เช็คซ้ำ) */
export function useQccGate(canManage, canSubmit, canApprove, committee, myCode) {
  const { role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits } = useContext(UserContext) || {};
  return useMemo(() => {
    const wctx = { role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits };
    const canWriteSec = (s) => canManage || (canSubmit && !!s && canWriteUnit(wctx, s, { unknownTarget: 'block' }).ok);
    const reviewer = canManage || canApprove || committee;
    return {
      canWriteSec, reviewer,
      editable: (r) => !!r && (canWriteSec(r.section) || (!!myCode && r.leader_code === myCode)) &&   // หัวหน้ากลุ่ม = แก้โครงการของกลุ่มตัวเอง (26/12)
        (OPEN.has(r.status) || canManage),
      deletable: (r) => !!r && canWriteSec(r.section) && (r.status === 'draft' || canManage),
      reviewable: (r) => !!r && reviewer && r.status !== 'draft' && (canManage || !myCode || r.leader_code !== myCode),
    };
  }, [canManage, canSubmit, canApprove, committee, myCode, role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits]);
}

const CFG = {
  key: 'id',
  columns: [
    { key: 'reg_no', label: 'เลขทะเบียน', width: 120, mono: true, render: (r) => r.reg_no || '-' },
    { key: 'group_name', label: 'ชื่อกลุ่ม', render: (r) => r.group_name },
    { key: 'topic', label: 'เรื่อง', render: (r) => r.topic },
    { key: 'unit', label: 'ส่วนงาน › แผนก', render: (r) => unitLabel(r) },
    { key: 'leader', label: 'หัวหน้ากลุ่ม', render: (r) => `${r.leader_name} · ${1 + (r.members || []).length} ${tr('คน')}` },
    { key: 'period', label: 'ระยะเวลา', width: 130, render: (r) => `${mon(r.start_month)} → ${mon(r.end_month)}` },
    { key: 'progress', label: 'คืบหน้า', width: 70, render: (r) => `${r.progress_pct || 0}%` },
    { key: 'money', label: 'ลงทุน / ผลตอบแทน·เดือน', width: 150, render: (r) => `${baht(r.cost_total)} / ${baht(r.return_month)}` },
    { key: 'status', label: 'สถานะ', width: 150, render: (r) => <StatusChip status={r.status} /> },
  ],
};

/** @param {{ sec: string, tab: string, year: number, yearPick: any, canManage: boolean, canSubmit: boolean, canApprove: boolean, data: any, q: string, reload: () => void }} p */
export default function useEditQcc({ sec, tab, year, yearPick, canManage, canSubmit, canApprove, data, q, reload }) {
  const active = tab === 'edit' && sec === 'qcc';
  const gate = useQccGate(canManage, canSubmit, canApprove, !!data?.committee, data?.myCode || '');
  const [status, setStatus] = useState('');
  const [pick, setPick] = useState(null);
  const [modal, setModal] = useState(null);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (data?.rows || [])
      .filter(r => !status || (status === 'mine' ? r.status === 'submitted' && gate.reviewable(r) : r.status === status))
      .filter(r => !n || `${r.reg_no || ''} ${r.ref_code || ''} ${r.group_name} ${r.topic} ${r.leader_name} ${r.leader_code} ${unitLabel(r)}`.toLowerCase().includes(n))
      .sort((a, b) => b.id - a.id);
  }, [data, status, q, gate]);
  const current = rows.find(r => r.id === pick) || null;
  const pendingMine = (data?.rows || []).filter(r => r.status === 'submitted' && gate.reviewable(r)).length;

  const open = async (r, mode) => {
    const { data: full, error } = await loadQccFull(r.id);
    if (error || !full) { toast.error(`${tr('เปิดโครงการ QCC ไม่สำเร็จ')}${error ? `: ${error.message}` : ''}`); return; }
    setModal({ mode, init: full });
  };
  const openAdd = () => setModal({ mode: 'add', init: {
    group_name: '', reg_no: '', topic: '', leader_code: '', leader_name: '', section: '', department: '', manager_code: null, manager_name: null,
    members: [], start_month: `${year}-01-01`, end_month: `${year}-12-01`, forms: {}, photos: {},
  } });
  const remove = async () => {
    if (!current) return;
    if (!await askConfirm(`${tr('ลบโครงการ QCC')} "${current.group_name}" (${current.topic}) ${tr('รวมรูปทั้งหมด')} ?`)) return;
    const { data: full } = await loadQccFull(current.id);
    const res = await supabase.from('act06_qcc').delete().eq('id', current.id).select('id');
    if (!checkWriteRows(res, tr('ลบโครงการ QCC'))) return;
    const files = PHOTO_SLOTS.map(s => full?.photos?.[s]).filter(Boolean);
    if (files.length) await supabase.storage.from(BUCKET).remove(files);    // ลบไฟล์หลังนับแถว > 0 แล้วเท่านั้น
    toast.success(`${tr('ลบโครงการ QCC')} "${current.group_name}" ${tr('แล้ว')}`);
    setPick(null); reload();
  };

  const whyRow = !current ? 'คลิกเลือกแถวในตารางก่อน' : 'โครงการส่งแล้ว (แก้ได้อีกเมื่อ "ไม่ผ่าน") หรืออยู่นอกส่วนงานของบัญชีนี้';
  const tools = !active ? [] : [
    { key: 'add', label: 'สร้างโครงการ', onClick: openAdd, disabled: !data || !(canManage || canSubmit), why: 'ไม่มีสิทธิ์สร้างโครงการ QCC (act_qcc:submit)' },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && open(current, 'edit'), disabled: !gate.editable(current), why: whyRow },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !gate.deletable(current), why: !current ? whyRow : 'ลบได้เฉพาะโครงการร่างของส่วนงานตัวเอง (หรือผู้ดูแล act_qcc:manage)' },
    { key: 'review', glyph: '✅', label: `พิจารณา (คณะกรรมการ)${pendingMine ? ` · รอ ${pendingMine}` : ''}`, onClick: () => current && open(current, 'review'),
      disabled: !gate.reviewable(current), why: !current ? 'คลิกเลือกโครงการที่จะพิจารณาก่อน' : !gate.reviewer ? 'พิจารณาได้เฉพาะคณะกรรมการ QCC ของปีนี้ (Setting › ทีม) หรือ act_qcc:approve' : 'พิจารณาได้เฉพาะโครงการที่ส่งแล้ว และไม่ใช่กลุ่มที่คุณเป็นหัวหน้า' },
  ];

  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <select style={sel} value={status} onChange={e => { setStatus(e.target.value); setPick(null); }} aria-label={tr('สถานะ')}>
          <option value="">{tr('ทุกสถานะ')}</option>
          {gate.reviewer && <option value="mine">{tr('รอฉันพิจารณา')} ({pendingMine})</option>}
          {Object.entries(STATUS).map(([v, s]) => <option key={v} value={v}>{tr(s.label)}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{!data ? tr('กำลังโหลด…') : `${rows.length} ${tr('โครงการ')} · ${tr('ดับเบิลคลิกแถว = เปิด')}`}</span>
      </div>
      {data && !(canManage || canSubmit) && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์สร้างโครงการ QCC (สิทธิ์ "act_qcc:submit")')}</div>}
      {data && pendingMine > 0 && status !== 'mine' && <div style={{ fontSize: 12, color: 'var(--amber)' }}>⏳ {tr('มีโครงการรอคุณพิจารณา')} {pendingMine} {tr('โครงการ — เลือกสถานะ "รอฉันพิจารณา"')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      <Table5s cfg={CFG} rows={rows} ctx={{}} selected={pick} onSelect={setPick}
        onOpen={(r) => open(r, r.status === 'submitted' && gate.reviewable(r) ? 'review' : gate.editable(r) ? 'edit' : 'view')}
        empty={!data ? tr('กำลังโหลด…') : tr('ยังไม่มีโครงการ QCC ในปีนี้')} />
    </>
  );
  const done = (id) => { setModal(null); setPick(id); reload(); };
  const modalEl = !modal ? null
    : <QccModal mode={modal.mode} init={modal.init} year={modal.init.year || year} canWriteSec={(s) => gate.canWriteSec(s) || (s === modal.init.section && gate.editable(modal.init))} onClose={() => setModal(null)} onSaved={done} />;
  return { tools, body, modal: modalEl };
}
