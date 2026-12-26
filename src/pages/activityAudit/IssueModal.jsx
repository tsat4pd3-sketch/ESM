/* ══ 🛠 Issue ของตรวจประเมินกลาง — ผู้รับผิดชอบพื้นที่ (หรือคณะกรรมการ) ส่งผลแก้ → ผู้ตรวจปิดหรือตีกลับ
   · ห้ามปิดของพื้นที่ตัวเอง (ฐานกันคนที่ส่งผลแก้เองอีกชั้น) · ปุ่มบนจอ = ความสะดวก ด่านจริงอยู่ใน `chk_issue_fix` / `chk_issue_verify` */
import { useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import { CheckState } from '../../components/StdCheck';
import { checkWrite } from '../../utils/dbWrite';
import { actorFields } from '../../utils/actorStamp';
import { fmtDate } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { ISSUE_STATE } from './chk.js';
import { PhotoBox, inp, names, uploadPhoto } from './parts';

const box = { border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 12, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 8 };
const row = { display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' };
const text = { flex: '1 1 200px', minWidth: 0, fontSize: 13, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' };

/** @param {{ issue: any, state: string, area: string, rights: any, onClose: () => void, onDone: () => void }} p */
export default function IssueModal({ issue, state, area, rights, onClose, onDone }) {
  const mine = rights.owner_areas.includes(issue.act_area);
  const canFix = (rights.manage || mine) && issue.status !== 'CLOSED';
  const canVerify = rights.audit && !mine && issue.status === 'WAIT_VERIFY';
  const [desc, setDesc] = useState(issue.action_description || '');
  const [file, setFile] = useState(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [cropping, setCropping] = useState(false);
  const changed = !!file || desc.trim() !== String(issue.action_description || '').trim();
  const fixBlock = !(file || issue.photo_after) ? tr('แนบรูปหลังแก้') : !desc.trim() ? tr('พิมพ์รายละเอียดการแก้') : !changed ? tr('ยังไม่มีอะไรเปลี่ยน') : '';
  const by = actorFields().updated_by_name || null;

  const send = async (fn, args, label, done) => {
    const res = await supabase.rpc(fn, args);
    if (!checkWrite(res, label)) return;
    toast.success(`${issue.issue_no} · ${done}`);
    onDone();
  };
  const fix = async () => {
    setBusy(true);
    try {
      const url = file ? await uploadPhoto('action', issue.year, file) : issue.photo_after;
      await send('chk_issue_fix', { p_issue: issue.chk_issue, p_desc: desc.trim(), p_photo: url, p_by_name: by }, tr('ส่งผลแก้ไข'), tr('ส่งผลแก้ไขแล้ว รอผู้ตรวจยืนยัน'));
    } catch (e) { toast.error(`${tr('อัปโหลดรูปไม่สำเร็จ ยังไม่ได้บันทึก')}: ${e?.message || e}`); } finally { setBusy(false); }
  };
  const verify = async (ok) => {
    setBusy(true);
    try { await send('chk_issue_verify', { p_issue: issue.chk_issue, p_ok: ok, p_note: note.trim() || null, p_by_name: by }, tr(ok ? 'ปิด Issue' : 'ตีกลับ Issue'), tr(ok ? 'ปิดแล้ว' : 'ตีกลับให้แก้ใหม่แล้ว')); } finally { setBusy(false); }
  };

  return (
    <Modal width={560} busy={busy || cropping} onClose={onClose}
      title={<span style={{ display: 'inline-flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>{issue.issue_no}<CheckState tone={ISSUE_STATE[state].tone}>{tr(ISSUE_STATE[state].label)}</CheckState></span>}
      footer={<>
        <button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ยกเลิก')}</button>
        {canVerify && <BusyButton disabled={busy || !note.trim()} title={note.trim() ? undefined : tr('พิมพ์เหตุผลก่อนตีกลับ')} onClick={() => verify(false)}>{tr('ตีกลับ')}</BusyButton>}
        {canVerify && <BusyButton variant="primary" disabled={busy || changed} onClick={() => verify(true)}>{tr('ปิด Issue')}</BusyButton>}
        {canFix && (!canVerify || changed) && <BusyButton variant="primary" disabled={busy || !!fixBlock} title={fixBlock || undefined} busyLabel={tr('กำลังบันทึก…')} onClick={fix}>{tr('ส่งผลแก้ไข')}</BusyButton>}
      </>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 12, fontSize: 13 }}>
        <div style={{ display: 'grid', gap: 4 }}>
          <span>{tr('พื้นที่')}: <b>{area}</b></span>
          <span>{tr('ข้อตรวจ')}: <b>{issue.item_name}</b> · {tr('คะแนน')} <b style={{ color: 'var(--red)' }}>{issue.score}</b></span>
          <span>{tr('ผู้รับผิดชอบ')}: <b>{names(issue.owners)}</b> · {tr('กำหนดเสร็จ')} <b style={{ color: state === 'OVERDUE' ? 'var(--red)' : undefined }}>{fmtDate(issue.due_date)}</b></span>
        </div>
        <div style={box}><b>{tr('ปัญหาที่พบ')}</b>
          <div style={row}><PhotoBox url={issue.photo_before} label={tr('รูปปัญหา')} /><div style={text}>{issue.description}</div></div>
        </div>
        {issue.status === 'OPEN' && issue.verify_note && <div style={{ ...box, borderColor: 'var(--red)', background: 'var(--red-dim)', color: 'var(--red)' }}>{tr('ผู้ตรวจตีกลับ')}{issue.verified_by_name ? ` (${issue.verified_by_name})` : ''}: {issue.verify_note}</div>}
        <div style={box}><b>{tr('การแก้ไข')}{issue.action_date ? ` · ${fmtDate(issue.action_date)}${issue.action_by_name ? ` · ${issue.action_by_name}` : ''}` : ''}</b>
          <div style={row}>
            <PhotoBox url={issue.photo_after} file={file} label={tr('รูปหลังแก้')} disabled={busy} onCropping={setCropping} onFile={canFix ? setFile : undefined} />
            {canFix ? <textarea rows={5} aria-label={tr('รายละเอียดการแก้')} style={{ ...inp, flex: '1 1 200px', minWidth: 0, width: 'auto', resize: 'vertical' }} value={desc} placeholder={tr('แก้อะไร อย่างไร')} onChange={e => setDesc(e.target.value)} />
              : <div style={text}>{issue.action_description || tr('ยังไม่ได้ส่งผลแก้ไข')}</div>}
          </div>
          {!canFix && issue.status === 'OPEN' && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ส่งผลแก้ได้เฉพาะผู้รับผิดชอบพื้นที่นี้หรือคณะกรรมการ')}</span>}
        </div>
        {canVerify && <label style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('หมายเหตุผู้ตรวจ (ตีกลับต้องพิมพ์เหตุผล)')}
          <textarea rows={2} style={{ ...inp, marginTop: 4, resize: 'vertical' }} value={note} onChange={e => setNote(e.target.value)} /></label>}
        {mine && rights.audit && issue.status === 'WAIT_VERIFY' && <span style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('พื้นที่ของคุณเอง ต้องให้ผู้ตรวจคนอื่นปิด')}</span>}
        {issue.status === 'CLOSED' && <span style={{ color: 'var(--green)' }}>{tr('ปิดแล้ว')} · {issue.verified_by_name || '-'} · {fmtDate(issue.verified_at)}{issue.verify_note ? ` · ${issue.verify_note}` : ''}</span>}
      </div>
    </Modal>
  );
}
