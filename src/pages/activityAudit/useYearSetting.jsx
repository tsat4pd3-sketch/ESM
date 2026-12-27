/* ══ ⚙️ Setting › ตั้งค่ารายปี (26/12 · คำสั่ง user "รวมตาราง … ลดตาราง") — 1 แถวต่อปี = ไฟล์กลยุทธ์ + เกณฑ์ของการตรวจพื้นที่ ══
   ตาราง/ปุ่ม/ตัวตรวจ PDF = ของกลาง `useStrategySetting` (ส่ง `extra`) · กิจกรรมที่ไม่ตรวจพื้นที่ (`audit` = false) = หน้ากลยุทธ์เดิมทุกอย่าง
   สิทธิ์ 2 ชุดใน popup เดียว: ไฟล์ = `act_5s:manage` · เกณฑ์ = คณะกรรมการของปีนั้น (`chk_rights`) — แก้ได้เฉพาะส่วนที่มีสิทธิ์ */
import { useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import Field from '../../components/Field';
import BusyButton from '../../components/BusyButton';
import NoticeBar from '../../components/NoticeBar';
import useStrategySetting from '../../utils/useStrategySetting';
import { askConfirm } from '../../utils/askConfirm';
import { checkWriteRows } from '../../utils/dbWrite';
import { yearDisplay } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { stamp } from '../activity5s/sections';
import { Body } from '../storeUsage/suUi';
import { useLoad } from './useChk.js';
import { inp } from './parts';

const CFG = 'year, pass_percent, issue_score, due_days';
const int = (v, a, b) => v !== '' && Number.isInteger(Number(v)) && Number(v) >= a && Number(v) <= b;
const read = async (activity, year) => {
  const [c, r] = await Promise.all([
    supabase.from('chk_config').select(CFG).eq('activity', activity).eq('year', year).maybeSingle(),
    supabase.rpc('chk_rights', { p_activity: activity, p_year: year }),
  ]);
  if (c.error || r.error) throw new Error((c.error || r.error).message);
  return { cfg: c.data, manage: !!r.data?.manage };
};

/** ช่องไฟล์กลยุทธ์ใน popup ตั้งค่ารายปี (ใช้ร่วมกับ 5S) · `old` = ไฟล์เดิมของปี · `file` = ไฟล์ที่เพิ่งเลือก */
export function StrategyFileField({ can, busy, old, file, onFile }) {
  const pick = useRef(null);
  return (
    <Field label={tr('ไฟล์กลยุทธ์ (PDF 16:9)')}>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
        <span title={file?.name || old?.file_name || ''} style={{ flex: 1, minWidth: 0, fontSize: 13, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{file?.name || (old ? old.file_name || 'PDF' : tr('ยังไม่มีไฟล์'))}</span>
        <button type="button" className="pg-btn" disabled={!can || busy} title={can ? undefined : tr('ไม่มีสิทธิ์แก้กลยุทธ์')} onClick={() => pick.current?.click()}>{tr(old || file ? 'เปลี่ยนไฟล์' : 'เลือกไฟล์ PDF')}</button>
        <input ref={pick} type="file" accept="application/pdf,.pdf" hidden aria-label={tr('ไฟล์ PDF กลยุทธ์')} onChange={e => { const x = e.target.files?.[0]; e.target.value = ''; if (x) onFile(x); }} />
      </div>
    </Field>
  );
}

/** popup ของ 1 ปี · `pdf` = { can, rows, save(file, year) } — ไม่ส่ง = ตั้งเฉพาะเกณฑ์ (เปิดจาก แบบตรวจ หลังคัดลอกปีก่อน) */
export function YearModal({ activity, year: first, isNew = false, pdf, onClose, onDone }) {
  const [year, setYear] = useState(first);
  const [typed, setTyped] = useState({});   // { pass, issue, days } เฉพาะช่องที่แก้
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const l = useLoad(`${activity.code}|${year}`, 0, () => read(activity.code, year));
  const cfg = l.data?.cfg, manage = !!l.data?.manage;
  const f = l.data && { pass: cfg?.pass_percent ?? '', issue: cfg?.issue_score ?? 3, days: cfg?.due_days ?? '', ...typed };
  const touched = !!f && (String(f.pass) !== String(cfg?.pass_percent ?? '') || Number(f.issue) !== (cfg?.issue_score ?? 3) || String(f.days) !== String(cfg?.due_days ?? ''));
  const good = !!f && f.pass !== '' && Number(f.pass) >= 0 && Number(f.pass) <= 100 && int(f.days, 1, 365);
  const old = pdf?.rows.find(r => r.year === year);
  const set = (k) => (e) => setTyped(x => ({ ...x, [k]: e.target.value }));

  const save = async () => {
    if (file && old && !await askConfirm(`${tr('ปี')} ${yearDisplay(year)} ${tr('มีเอกสารกลยุทธ์แล้ว — อัปโหลดไฟล์ใหม่ทับ?')}`)) return;
    if (touched) {
      setBusy(true);
      const res = await supabase.from('chk_config').upsert({ activity: activity.code, year, pass_percent: Number(f.pass), issue_score: Number(f.issue), due_days: Number(f.days), ...stamp() }).select('activity');
      setBusy(false);
      if (!checkWriteRows(res, tr('บันทึกเกณฑ์'))) return;
      toast.success(tr('บันทึกแล้ว'));
    }
    onDone();
    if (file) pdf.save(file, year);   // ตรวจหน้า/สัดส่วน/ขนาด และเลือกหน้า = ตัวเดิม
  };
  const now = new Date().getFullYear();
  return (
    <Modal width={560} busy={busy} dirty={touched || !!file} onClose={onClose} title={`${tr('ตั้งค่ารายปี')} ${activity.name} ${yearDisplay(year)}`}
      footer={<><button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ยกเลิก')}</button>
        <BusyButton variant="primary" busy={busy} disabled={!(touched || file) || (touched && !good)} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
      <Body>
        {isNew && <Field label={tr('ปี')}><select style={inp} value={year} onChange={e => { setTyped({}); setFile(null); setYear(Number(e.target.value)); }}>
          {Array.from({ length: 9 }, (_, i) => now + 2 - i).map(y => <option key={y} value={y}>{yearDisplay(y)}</option>)}</select></Field>}
        {pdf && <StrategyFileField can={pdf.can} busy={busy} old={old} file={file} onFile={setFile} />}
        {l.err ? <NoticeBar tone="bad">{tr('อ่านข้อมูลไม่สำเร็จ')}: {l.err}</NoticeBar> : !f ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div> : <>
          {!manage && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('แก้เกณฑ์ได้เฉพาะคณะกรรมการของกิจกรรมนี้')}</div>}
          <Field label={tr('เกณฑ์ผ่าน (%)')}><input type="number" min="0" max="100" style={inp} disabled={!manage} value={f.pass} onChange={set('pass')} /></Field>
          <Field label={tr('เปิด Issue เมื่อคะแนนไม่เกิน')}><select style={inp} disabled={!manage} value={f.issue} onChange={set('issue')}>{[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}</select></Field>
          <Field label={tr('ให้เวลาแก้ (วัน)')}><input type="number" min="1" max="365" style={inp} disabled={!manage} value={f.days} onChange={set('days')} /></Field>
        </>}
      </Body>
    </Modal>
  );
}

const COLS = [
  { label: 'เกณฑ์ผ่าน', width: 110, get: c => (c ? `${Number(c.pass_percent)}%` : '-') },
  { label: 'เปิด Issue เมื่อคะแนนไม่เกิน', width: 210, get: c => c?.issue_score ?? '-' },
  { label: 'ให้เวลาแก้ (วัน)', width: 130, get: c => c?.due_days ?? '-' },
];

/** คืน { tools, body, reload } รูปเดียวกับ `useStrategySetting` */
export default function useYearSetting(activity, canPdf, audit) {
  const [open, setOpen] = useState(null);   // { year, isNew }
  const [tick, setTick] = useState(0);
  const l = useLoad(audit ? activity.code : null, tick, async () => {
    const r = await supabase.from('chk_config').select(CFG).eq('activity', activity.code).order('year', { ascending: false });
    if (r.error) throw new Error(r.error.message);
    return r.data;
  });
  const st = useStrategySetting(activity.code, activity.name, canPdf, audit ? { rows: l.data || [], cols: COLS, open: (year, isNew) => setOpen({ year, isNew }) } : undefined);
  if (!audit) return st;
  return { ...st, reload: () => { setTick(t => t + 1); st.reload(); }, body: <>
    {l.err && <NoticeBar tone="bad">{tr('อ่านข้อมูลไม่สำเร็จ')}: {l.err}</NoticeBar>}
    {st.body}
    {open && <YearModal activity={activity} {...open} pdf={{ can: canPdf, rows: st.rows, save: st.prepare }} onClose={() => setOpen(null)} onDone={() => { setOpen(null); setTick(t => t + 1); }} />}
  </> };
}
