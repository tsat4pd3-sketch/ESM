/* ══ 🛠 5S → Edit Data → Issue ติดตามแก้ไข (05/12 · คำสั่ง user · loop smf01) ════════════════════════════════════
   ใบตรวจให้ข้อ ≤ 3 = Issue (OPEN · `auditForm.jsx`) → **เจ้าของพื้นที่ขึ้นไป** แนบรูปหลังแก้ 16:9 + รายละเอียด → รอยืนยัน
   → **ผู้ตรวจรอบถัดไป** ปิด หรือ ตีกลับ (ต้องมีเหตุผล) · กำหนดเสร็จ = วันก่อนสัปดาห์ตรวจรอบถัดไปตามแผน (`dueByNextPlan`)
   · เขียนผ่าน RPC `act02_issue_action` / `act02_issue_verify` เท่านั้น — ฟังก์ชันตรวจสิทธิ์รายแถวเอง (เจ้าของพื้นที่ไม่มีสิทธิ์เขียนตาราง)
     จอซ่อน/โชว์ปุ่มตาม `act02_issue_rights(ปี)` เพื่อความสะดวก ไม่ใช่ด่าน
   · "เกินกำหนด" คิดสดจาก due_date (`issueState`) ไม่เก็บในฐาน
   · รูปหลังแก้ → `act-public/5s/action/<ปี>/` (policy อัปให้เจ้าของพื้นที่/คณะกรรมการ · migration 20261205_act02_issue_followup_main) */
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { UserContext } from '../../App';
import { roleHas } from '../../utils/permissions';
import StdFilterBar from '../../components/StdFilterBar';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import ImageCropModal from '../../components/ImageCropModal';
import Modal from '../../components/Modal';
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { checkWrite } from '../../utils/dbWrite';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts } from '../../utils/storageUpload';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';
import { actorFields } from '../../utils/actorStamp';
import { Table5s } from './setting';
import { ISSUE_STATE, issueState } from './dash.js';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

const BUCKET = 'act-public';
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
const box = { border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 };
const fmtD = (d) => { if (!d) return '-'; const [y, m, dd] = String(d).slice(0, 10).split('-'); return `${dd}/${m}/${Number(y) + 543}`; };
export const ISSUE_COLS = 'act_issue, issue_no, act_audit, act_area, act_checklist, score, description, photo_before, photo_after, issue_date, due_date, responsible_code, action_description, action_date, status, verify_note, verified_at, verified_by_name, verify_audit_no, act02_audit!inner(audit_no, year, audit_type, audited_at), act02_checklist(item_no, act_checklist_name)';
const NO_RIGHTS = { admin: false, committee: false, auditor: false, owner_areas: [],
  /* 05/12 รอบ 2 (migration 20261205b): ผู้ประสานงาน · วางแผนทุกทีม/ทีมตัวเอง · ทีมมาตรฐาน · ทีมวิชาการ · สมาชิกทีม 5ส */
  roles: [], coordinator: false, plan_all: false, plan_teams: [], std: false, academic: false, member: false };

/** สิทธิ์ของผู้ใช้ในปีหนึ่ง — ใช้ซ่อน/โชว์ปุ่ม (ด่านจริงอยู่ใน RPC) · อ่านไม่ได้ = ไม่มีปุ่ม (fail-closed) */
export function useIssueRights(year) {
  const [got, setGot] = useState({ year: null, r: NO_RIGHTS });
  useEffect(() => {
    let alive = true;
    supabase.rpc('act02_issue_rights', { p_year: year }).then(({ data, error }) => {
      if (alive) setGot({ year, r: error || !data ? NO_RIGHTS : { ...NO_RIGHTS, ...data }, err: error?.message || '' });
    });
    return () => { alive = false; };
  }, [year]);
  return got.year === year ? got.r : NO_RIGHTS;
}
export const canActionOn = (rights, iss) => !!(rights.admin || rights.committee || (rights.owner_areas || []).includes(iss?.act_area));
export const canVerifyAny = (rights) => !!(rights.admin || rights.committee || rights.auditor);

export function StateChip({ st }) {
  const m = ISSUE_STATE[st] || ISSUE_STATE.OPEN;
  return <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', color: `var(--${m.tone})`, background: `var(--${m.tone}-dim)`, border: `1px solid var(--${m.tone})` }}>{tr(m.label)}</span>;
}

/** หน้าต่าง Issue: ปัญหา (อ่านอย่างเดียว) · ส่งผลแก้ไข (เจ้าของพื้นที่ขึ้นไป) · ยืนยัน (ผู้ตรวจ)
 * @param {{ issue: any, areaName: (id:string)=>string, rights: any, auditNo?: string|null, onClose: ()=>void, onDone: ()=>void }} p */
export function IssueModal({ issue, areaName, rights, auditNo = null, onClose, onDone }) {
  const today = getWorkDate();
  const st = issueState(issue, today);
  const canAct = canActionOn(rights, issue) && ['OPEN', 'OVERDUE', 'WAIT_VERIFY', 'ON_PLAN'].includes(issue.status || 'OPEN');
  const { role } = useContext(UserContext) || {};
  /* ปิด Issue ของพื้นที่ตัวเองไม่ได้ (26/12 · ฐานกันซ้ำใน act02_issue_verify) — ยกเว้นสิทธิ์ตามตำแหน่งงาน */
  const ownArea = (rights.owner_areas || []).includes(issue.act_area) && !roleHas('act_5s:manage', role);
  const canVerify = canVerifyAny(rights) && !ownArea && issue.status === 'WAIT_VERIFY';
  const [desc, setDesc] = useState(issue.action_description || '');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [crop, setCrop] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const photo = preview || issue.photo_after?.[0] || null;
  const changed = !!file || desc.trim() !== String(issue.action_description || '').trim();
  const actBlock = !photo ? tr('ยังไม่ได้แนบรูปหลังแก้ไข') : !desc.trim() ? tr('ยังไม่ได้พิมพ์รายละเอียดการแก้ไข') : '';
  const year = issue.act02_audit?.year;
  const byName = actorFields().updated_by_name || null;

  const submit = async () => {
    if (actBlock) { toast.error(actBlock); return; }
    setBusy(true);
    let url = issue.photo_after?.[0] || null;
    if (file) {
      const ext = file.type === 'image/webp' ? 'webp' : 'jpg';
      const path = `5s/action/${year}/${issue.act_issue}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const up = await supabase.storage.from(BUCKET).upload(path, file, uploadOpts({ contentType: file.type }));
      if (up.error) { setBusy(false); toast.error(`${tr('อัปโหลดรูปหลังแก้ไม่สำเร็จ')}: ${up.error.message}`); return; }
      url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
    }
    const res = await supabase.rpc('act02_issue_action', { p_issue: issue.act_issue, p_desc: desc.trim(), p_photo: url, p_by_name: byName });
    setBusy(false);
    if (!checkWrite(res, tr('ส่งผลแก้ไข'))) return;
    toast.success(`${issue.issue_no} · ${tr('ส่งผลแก้ไขแล้ว — รอผู้ตรวจยืนยัน')}`);
    onDone();
  };
  const verify = async (ok) => {
    if (!ok && !note.trim()) { toast.error(tr('ตีกลับต้องพิมพ์เหตุผล')); return; }
    setBusy(true);
    const res = await supabase.rpc('act02_issue_verify', { p_issue: issue.act_issue, p_ok: ok, p_note: note.trim() || null, p_audit_no: auditNo, p_by_name: byName });
    setBusy(false);
    if (!checkWrite(res, tr(ok ? 'ปิด Issue' : 'ตีกลับ Issue'))) return;
    toast.success(`${issue.issue_no} · ${tr(ok ? 'ปิดแล้ว' : 'ตีกลับให้แก้ใหม่แล้ว')}`);
    onDone();
  };

  const img16 = { width: 256, height: 144, objectFit: 'cover', borderRadius: 'var(--r-sm)' };
  const ph = (text, tone) => (
    <div style={{ width: 256, height: 144, border: `1px dashed var(--${tone})`, borderRadius: 'var(--r-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: `var(--${tone})`, background: 'var(--card)' }}>{text}</div>
  );
  return (
    /* busy || crop: ระหว่างครอปรูป (ImageCropModal ไม่มี Esc ของตัวเอง) ห้าม Esc/✕ ปิดใบทิ้ง */
    <Modal width={760} busy={busy || !!crop} onClose={onClose}
      title={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <span>Issue <span style={{ fontFamily: 'monospace', fontSize: 14 }}>{issue.issue_no}</span></span>
        <StateChip st={st} />
      </span>}
      footer={<>
          <span style={{ fontSize: 12, color: 'var(--red)', marginRight: 'auto' }}>{canAct && changed && actBlock ? `⚠ ${actBlock}` : ''}</span>
            <button className="pg-btn" onClick={onClose} disabled={busy}>{tr(canAct || canVerify ? 'ยกเลิก' : 'ปิด')}</button>
            {canVerify && (
              <>
                <BusyButton type="button" onClick={() => verify(false)} disabled={busy || !note.trim()} title={note.trim() ? undefined : tr('พิมพ์เหตุผลในหมายเหตุก่อน')}>↩ {tr('ตีกลับ')}</BusyButton>
                <BusyButton type="button" variant="primary" onClick={() => verify(true)} disabled={busy || changed}
                  title={changed ? tr('มีการแก้ผลที่ยังไม่ได้ส่ง') : undefined}>✓ {tr('ยืนยัน ปิด Issue')}</BusyButton>
              </>
            )}
            {canAct && (!canVerify || changed) && (
              <BusyButton variant="primary" onClick={submit} busyLabel={tr('กำลังบันทึก…')} disabled={busy || !!actBlock || !changed} title={actBlock || (!changed ? tr('ยังไม่มีอะไรเปลี่ยน') : undefined)}>
                {tr(issue.status === 'WAIT_VERIFY' ? 'ส่งผลแก้ไขใหม่' : 'ส่งผลแก้ไข')}
              </BusyButton>
            )}
      </>}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 8, fontSize: 13, color: 'var(--text2)' }}>
            <span>{tr('พื้นที่')}: <b style={{ color: 'var(--text)' }}>{areaName(issue.act_area)}</b></span>
            <span>{tr('ข้อ')} {issue.act02_checklist?.item_no}: <b style={{ color: 'var(--text)' }}>{issue.act02_checklist?.act_checklist_name || '-'}</b> · {tr('คะแนน')} <b style={{ color: 'var(--red)' }}>{Number(issue.score)}</b></span>
            <span>{tr('ใบตรวจ')}: <span style={{ fontFamily: 'monospace' }}>{issue.act02_audit?.audit_no || '-'}</span> · {fmtD(issue.issue_date)}</span>
            <span>{tr('กำหนดเสร็จ')}: <b style={{ color: st === 'OVERDUE' ? 'var(--red)' : 'var(--text)' }}>{issue.due_date ? fmtD(issue.due_date) : tr('ยังไม่มีแผนตรวจครั้งถัดไป')}</b></span>
          </div>

          <div style={box}>
            <b style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ปัญหาที่พบ')}</b>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              {issue.photo_before?.[0] ? <AttachImage url={issue.photo_before[0]} title={`${tr('รูปปัญหา')} · ${issue.issue_no}`} alt={tr('รูปปัญหา')} maxHeight={144} imgStyle={img16} lazy={false} /> : ph(tr('ไม่มีรูปปัญหา'), 'muted')}
              <div style={{ flex: 1, minWidth: 200, fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{issue.description || '-'}</div>
            </div>
          </div>

          {issue.verify_note && issue.status !== 'CLOSED' && (
            <div style={{ ...box, borderColor: 'var(--red)', background: 'var(--red-dim)' }}>
              <span style={{ fontSize: 13, color: 'var(--red)' }}>↩ {tr('ผู้ตรวจตีกลับ')}{issue.verified_by_name ? ` (${issue.verified_by_name})` : ''}: <b>{issue.verify_note}</b></span>
            </div>
          )}

          <div style={box}>
            <b style={{ fontSize: 13, color: 'var(--text)' }}>{tr('การแก้ไข (เจ้าของพื้นที่)')}{issue.action_date ? <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · {tr('ส่งเมื่อ')} {fmtD(issue.action_date)}</span> : null}</b>
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
              <div style={{ width: 256, flexShrink: 0 }}>
                {photo ? <AttachImage url={photo} title={`${tr('รูปหลังแก้ไข')} · ${issue.issue_no}`} alt={tr('รูปหลังแก้ไข')} maxHeight={144} imgStyle={img16} lazy={false} />
                  : ph(tr(canAct ? 'ยังไม่มีรูปหลังแก้ไข (16:9)' : 'ยังไม่ได้ส่งผลแก้ไข'), canAct ? 'red' : 'muted')}
                {canAct && (
                  <button type="button" className="pg-btn" style={{ marginTop: 6, width: '100%' }} onClick={() => fileRef.current?.click()} disabled={busy}>
                    <Icon glyph="📷" size="1em" /> {tr(photo ? 'เปลี่ยนรูป' : 'แนบรูปหลังแก้ไข')}
                  </button>
                )}
              </div>
              {canAct ? (
                <label style={{ flex: 1, minWidth: 200 }}>
                  <span style={{ ...lab, color: desc.trim() ? 'var(--muted)' : 'var(--red)' }}>{tr('รายละเอียดการแก้ไข')} *</span>
                  <textarea rows={5} style={{ ...inp, resize: 'vertical', borderColor: desc.trim() ? 'var(--border)' : 'var(--red)' }} value={desc}
                    placeholder={tr('แก้อะไร อย่างไร เมื่อไร')} onChange={e => setDesc(e.target.value)} />
                </label>
              ) : (
                <div style={{ flex: 1, minWidth: 200, fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{issue.action_description || '-'}</div>
              )}
            </div>
            {!canAct && issue.status !== 'CLOSED' && issue.status !== 'WAIT_VERIFY' && (
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ส่งผลแก้ไขได้เฉพาะเจ้าของพื้นที่นี้ (ตั้งที่ Setting → ทีม) หรือคณะกรรมการ 5S')}</span>
            )}
          </div>

          {(canVerify || issue.status === 'CLOSED') && (
            <div style={box}>
              <b style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ยืนยันผล (ผู้ตรวจ)')}</b>
              {issue.status === 'CLOSED' ? (
                <span style={{ fontSize: 13, color: 'var(--green)' }}>✓ {tr('ปิดแล้ว')}{issue.verified_by_name ? ` · ${issue.verified_by_name}` : ''}{issue.verified_at ? ` · ${fmtD(String(issue.verified_at).slice(0, 10))}` : ''}{issue.verify_audit_no ? ` · ${issue.verify_audit_no}` : ''}{issue.verify_note ? ` · ${issue.verify_note}` : ''}</span>
              ) : (
                <>
                  <label>
                    <span style={lab}>{tr('หมายเหตุ (ตีกลับต้องพิมพ์เหตุผล)')}</span>
                    <textarea rows={2} style={{ ...inp, resize: 'vertical' }} value={note} onChange={e => setNote(e.target.value)} placeholder={tr('ดูรูปหลังแก้ไขแล้ว …')} />
                  </label>
                  <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ดูรูปหลังแก้ไขแล้วกดปุ่มที่แถบล่าง: ✓ ยืนยัน ปิด Issue หรือ ↩ ตีกลับ (ต้องพิมพ์เหตุผล)')}</span>
                </>
              )}
            </div>
          )}

          <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
            onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const f = await acceptImageFile(p); if (f) setCrop(f); }} />
          {crop && (
            <ImageCropModal file={crop} aspect={16 / 9} outputSize={1280} webp allowGif={false} title={tr('จัดรูปหลังแก้ไขให้อยู่ในกรอบ 16:9')}
              onCancel={() => setCrop(null)} onConfirm={(f) => { setCrop(null); if (!f) return; if (preview) URL.revokeObjectURL(preview); setFile(f); setPreview(URL.createObjectURL(f)); }} />
          )}
        </div>
    </Modal>
  );
}

const STATE_FILTERS = [
  { value: '', label: 'ทุกสถานะ' },
  { value: 'todo', label: 'ยังไม่ปิด' },
  { value: 'OPEN', label: 'รอแก้ไข' },
  { value: 'OVERDUE', label: 'เกินกำหนด' },
  { value: 'WAIT_VERIFY', label: 'รอยืนยัน' },
  { value: 'CLOSED', label: 'ปิดแล้ว' },
];

/** Edit Data → Issue — คืน { tools, body } ให้หน้าวาง (แบบเดียวกับ useEdit5s)
 * @param {{ active: boolean, year: number, yearPick: any, areas: any[], tick: number, q: string, onLoaded?: (e:string)=>void }} p */
export default function useIssues5s({ active, year, yearPick, areas, tick, q, onLoaded }) {
  const rights = useIssueRights(year);
  const [got, setGot] = useState({ key: null, rows: [], err: '' });
  const [bump, setBump] = useState(0);
  const key = `${year}|${tick}|${bump}`;
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    fetchAllPages(() => supabase.from('act02_issue').select(ISSUE_COLS).eq('act02_audit.year', year), { orderBy: 'act_issue' })
      .then(({ rows, error }) => { if (alive) setGot({ key, rows: rows || [], err: error ? (error.message || String(error)) : '' }); });
    return () => { alive = false; };
  }, [key, year, active]);
  const data = got.key === key ? got : null;
  useEffect(() => { if (data) onLoaded?.(data.err || ''); }, [data, onLoaded]);

  const mine = rights.owner_areas || [];
  const [stF, setStF] = useState('todo');
  const [areaF, setAreaF] = useState('');
  const [onlyMine, setOnlyMine] = useState(null);   // null = ค่าเริ่ม: เจ้าของพื้นที่ (ที่ไม่ใช่คณะกรรมการ) เห็นเฉพาะของตัวเอง
  const mineOn = onlyMine ?? (mine.length > 0 && !rights.admin && !rights.committee && !rights.auditor);
  const [pick, setPick] = useState(null);
  const [open, setOpen] = useState(null);
  const today = getWorkDate();
  const areaOf = useMemo(() => new Map(areas.map(a => [a.act_area, a])), [areas]);
  const areaName = (id) => { const a = areaOf.get(id); return a ? `${a.area_code} ${a.act_area_name}` : '-'; };
  const needle = q.trim().toLowerCase();
  const all = (data?.rows || []).map(r => ({ ...r, _st: issueState(r, today) }));
  const rows = all
    .filter(r => (!stF || (stF === 'todo' ? r._st !== 'CLOSED' : r._st === stF)) && (!areaF || r.act_area === areaF) && (!mineOn || mine.includes(r.act_area))
      && (!needle || `${r.issue_no} ${areaName(r.act_area)} ${r.description || ''} ${r.act02_checklist?.act_checklist_name || ''}`.toLowerCase().includes(needle)))
    .sort((a, b) => String(a.due_date || '9999').localeCompare(String(b.due_date || '9999')) || String(a.issue_no).localeCompare(String(b.issue_no)));
  const count = (st) => all.filter(r => r._st === st && (!mineOn || mine.includes(r.act_area))).length;
  const current = rows.find(r => r.act_issue === pick) || null;

  const cfg = {
    key: 'act_issue',
    columns: [
      { key: 'issue_no', label: 'เลขที่ Issue', mono: true, width: 170 },
      { key: 'act_area', label: 'พื้นที่', render: (r) => areaName(r.act_area) },
      { key: 'item', label: 'ข้อ', render: (r) => `${r.act02_checklist?.item_no ?? ''} ${r.act02_checklist?.act_checklist_name || ''}` },
      { key: 'score', label: 'คะแนน', align: 'right', width: 60, render: (r) => Number(r.score) },
      { key: 'due_date', label: 'กำหนดเสร็จ', width: 110, render: (r) => <span style={{ color: r._st === 'OVERDUE' ? 'var(--red)' : undefined, fontWeight: r._st === 'OVERDUE' ? 700 : undefined }}>{r.due_date ? fmtD(r.due_date) : tr('ไม่มีแผน')}</span> },
      { key: 'status', label: 'สถานะ', width: 110, render: (r) => <StateChip st={r._st} /> },
      { key: 'action_date', label: 'ส่งแก้เมื่อ', width: 100, render: (r) => fmtD(r.action_date) },
    ],
  };

  const tools = active ? [
    { key: 'edit', label: 'เปิด Issue', onClick: () => current && setOpen(current), disabled: !current, why: 'คลิกเลือก Issue ในตารางก่อน' },
  ] : [];
  const body = !active ? null : (
    <>
      <StdFilterBar crumbs={[{ label: 'Issue' }]}>
        {yearPick}
        <select style={sel} value={stF} onChange={e => setStF(e.target.value)} aria-label={tr('สถานะ')}>
          {STATE_FILTERS.map(s => <option key={s.value} value={s.value}>{tr(s.label)}</option>)}
        </select>
        <select style={sel} value={areaF} onChange={e => setAreaF(e.target.value)} aria-label={tr('พื้นที่')}>
          <option value="">{tr('ทุกพื้นที่')}</option>
          {areas.map(a => <option key={a.act_area} value={a.act_area}>{a.area_code} {a.act_area_name}</option>)}
        </select>
        {mine.length > 0 && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text2)', cursor: 'pointer' }}>
            <input type="checkbox" checked={mineOn} onChange={e => setOnlyMine(e.target.checked)} /> {tr('เฉพาะพื้นที่ของฉัน')} ({mine.length})
          </label>
        )}
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          {data ? <>{rows.length} {tr('รายการ')} · <span style={{ color: 'var(--red)' }}>{tr('เกินกำหนด')} {count('OVERDUE')}</span> · {tr('รอแก้ไข')} {count('OPEN')} · {tr('รอยืนยัน')} {count('WAIT_VERIFY')}</> : tr('กำลังโหลด…')}
        </span>
      </StdFilterBar>
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{tr('อ่าน Issue ไม่ได้')}: {data.err}</div>}
      <Table5s cfg={cfg} rows={rows} ctx={{}} selected={pick} onSelect={setPick} onOpen={(r) => setOpen(r)}
        empty={data ? tr(all.length ? 'ไม่มี Issue ตามตัวกรอง' : 'ยังไม่มี Issue ของปีนี้ (ใบตรวจที่มีข้อได้ ≤ 3 จะสร้างให้เอง)') : tr('กำลังโหลด…')} />
      {open && (
        <IssueModal issue={open} areaName={areaName} rights={rights} onClose={() => setOpen(null)}
          onDone={() => { setOpen(null); setBump(b => b + 1); }} />
      )}
    </>
  );
  return { tools, body };
}
