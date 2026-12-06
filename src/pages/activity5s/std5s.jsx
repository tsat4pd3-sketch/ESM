/* ══ 📐 5S → Edit Data → แจ้งปัญหามาตรฐาน (05/12 · คำสั่ง user · loop smf01) ═══════════════════════════════════
   "พบเอกสารรายการ A ไม่มีมาตรฐาน ถ่ายรูป 16:9 พิมพ์รายละเอียด เพื่อให้ทีมมาตรฐาน อัพเดทหรือแก้ไข · สมาชิกในทีม 5ส ทั้งหมด เปิดได้"
   · เปิด (สมาชิกทีม 5ส ปีนั้น) → ทีมมาตรฐาน "รับเรื่อง" (กำลังแก้) → ปิด: รูปหลังแก้ 16:9 + รายละเอียด · ผู้แจ้งเห็นผลในหน้านี้ ("เฉพาะที่ฉันแจ้ง")
   · ตาราง `act02_std_issue` · เขียนผ่าน RPC `act02_std_open` / `act02_std_progress` / `act02_std_close` เท่านั้น (ตรวจสิทธิ์ทีมในฟังก์ชัน)
     จอซ่อน/โชว์ปุ่มตาม `act02_issue_rights(ปี)` (member · std) เพื่อความสะดวก ไม่ใช่ด่าน
   · รูป → `act-public/5s/std/<ปี>/` (policy `act_public_std_write` = สมาชิกทีม 5ส) · อัปก่อนเรียก RPC (อัปล้ม = ไม่มีอะไรถูกบันทึก)
   · 🔒 05/12 (คำสั่ง user) ไม่เปิดเผยผู้แจ้งต่อทีม — ฐานถอดสิทธิ์อ่านคอลัมน์ reported_* / updated_by (`20261205g_act02_std_anonymous_main.sql`)
     ⇒ COLS ห้ามมีคอลัมน์ผู้แจ้ง (ขอ = 42501 ทั้งคิวรี) · "เฉพาะที่ฉันแจ้ง" = rpc `act02_std_mine` · ผู้พัฒนา (`act_5s:reporter_view`) = rpc `act02_std_reporters` */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import ImageCropModal from '../../components/ImageCropModal';
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { checkWrite } from '../../utils/dbWrite';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts } from '../../utils/storageUpload';
import { fetchAllPages } from '../../utils/fetchByIds';
import { actorFields } from '../../utils/actorStamp';
import { Table5s } from './setting';
import { getWorkDate } from '../../utils/workDate';
import { DUE_STATE, bkkDay, judgeDue } from './kpiCut.js';

const BUCKET = 'act-public';
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
const box = { border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: 12, display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 };
const img16 = { width: 256, height: 144, objectFit: 'cover', borderRadius: 'var(--r-sm)' };
const fmtAt = (iso) => { if (!iso) return '-'; const d = new Date(iso); return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear() + 543}`; };
const COLS = 'act_std_issue, issue_no, year, title, description, photo, act_area, status, reported_at, progress_note, progress_at, fix_note, fix_photo, closed_at, handled_name';   // 🔒 ห้ามเติม reported_* / updated_by

function DueCell({ start, done, year, today }) {
  const j = judgeDue({ start, done, year, today });
  const m = DUE_STATE[j.state] || DUE_STATE.unknown;
  return <span style={{ color: `var(--${m.tone})`, fontWeight: 700, whiteSpace: 'nowrap' }}>{tr(m.label)}{j.daysLeft != null && j.daysLeft >= 0 ? ` · ${tr('เหลือ')} ${j.daysLeft} ${tr('วัน')}` : ''}</span>;
}

export const STD_STATE = {
  OPEN: { label: 'เปิด', tone: 'amber' },
  IN_PROGRESS: { label: 'กำลังแก้', tone: 'blue' },
  CLOSED: { label: 'ปิดแล้ว', tone: 'green' },
};
function Chip({ st }) {
  const m = STD_STATE[st] || STD_STATE.OPEN;
  return <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap', color: `var(--${m.tone})`, background: `var(--${m.tone}-dim)`, border: `1px solid var(--${m.tone})` }}>{tr(m.label)}</span>;
}
const ph = (text, tone) => (
  <div style={{ width: 256, height: 144, border: `1px dashed var(--${tone})`, borderRadius: 'var(--r-sm)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, color: `var(--${tone})`, background: 'var(--card)', textAlign: 'center', padding: 8 }}>{text}</div>
);

/** อัปรูป 16:9 → URL สาธารณะ · ล้ม = null (toast แล้ว) */
async function uploadStd(file, year, tag) {
  const ext = file.type === 'image/webp' ? 'webp' : 'jpg';
  const path = `5s/std/${year}/${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const up = await supabase.storage.from(BUCKET).upload(path, file, uploadOpts({ contentType: file.type }));
  if (up.error) { toast.error(`${tr('อัปโหลดรูปไม่สำเร็จ')}: ${up.error.message}`); return null; }
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

/** หน้าต่าง: ใหม่ (item = null) = ฟอร์มแจ้ง · มีแล้ว = ดู + รับเรื่อง/ปิด (ทีมมาตรฐาน)
 * @param {{ item: any|null, year: number, areas: any[], areaName: (id:string)=>string, rights: any, reporter: string|null, onClose: ()=>void, onDone: ()=>void }} p */
function StdModal({ item, year, areas, areaName, rights, reporter, onClose, onDone }) {
  const isNew = !item;
  const canHandle = !isNew && !!rights.std && item.status !== 'CLOSED';
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [area, setArea] = useState('');
  const [note, setNote] = useState('');
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [crop, setCrop] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const byName = actorFields().updated_by_name || null;

  const newBlock = !title.trim() ? tr('ยังไม่ได้พิมพ์เรื่อง/รายการเอกสาร') : !desc.trim() ? tr('ยังไม่ได้พิมพ์รายละเอียด') : !file ? tr('ยังไม่ได้แนบรูป 16:9') : '';
  const closeBlock = !note.trim() ? tr('ยังไม่ได้พิมพ์รายละเอียดการแก้ไข') : !file ? tr('ยังไม่ได้แนบรูปหลังแก้ 16:9') : '';

  const open = async () => {
    if (newBlock) { toast.error(newBlock); return; }
    setBusy(true);
    const url = await uploadStd(file, year, 'open');
    if (!url) { setBusy(false); return; }
    const res = await supabase.rpc('act02_std_open', { p_year: year, p_title: title.trim(), p_desc: desc.trim(), p_photo: url, p_area: area || null, p_by_name: byName });
    setBusy(false);
    if (!checkWrite(res, tr('แจ้งปัญหามาตรฐาน'))) return;
    toast.success(`${res.data?.issue_no || ''} · ${tr('แจ้งทีมมาตรฐานแล้ว')}`);
    onDone();
  };
  const progress = async () => {
    setBusy(true);
    const res = await supabase.rpc('act02_std_progress', { p_id: item.act_std_issue, p_note: note.trim() || null, p_by_name: byName });
    setBusy(false);
    if (!checkWrite(res, tr('รับเรื่อง'))) return;
    toast.success(`${item.issue_no} · ${tr('รับเรื่องแล้ว — กำลังแก้')}`);
    onDone();
  };
  const close = async () => {
    if (closeBlock) { toast.error(closeBlock); return; }
    setBusy(true);
    const url = await uploadStd(file, item.year, item.act_std_issue);
    if (!url) { setBusy(false); return; }
    const res = await supabase.rpc('act02_std_close', { p_id: item.act_std_issue, p_note: note.trim(), p_photo: url, p_by_name: byName });
    setBusy(false);
    if (!checkWrite(res, tr('ปิดเรื่อง'))) return;
    toast.success(`${item.issue_no} · ${tr('ปิดแล้ว')}`);
    onDone();
  };

  const picker = (label) => (
    <div style={{ width: 256, flexShrink: 0 }}>
      {preview ? <AttachImage url={preview} title={tr(label)} alt={tr(label)} maxHeight={144} imgStyle={img16} lazy={false} /> : ph(`${tr(label)} (16:9)`, 'red')}
      <button type="button" className="pg-btn" style={{ marginTop: 6, width: '100%' }} onClick={() => fileRef.current?.click()} disabled={busy}>📷 {tr(preview ? 'เปลี่ยนรูป' : 'แนบรูป')}</button>
    </div>
  );
  const block = isNew ? newBlock : canHandle ? closeBlock : '';
  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 760px)', maxWidth: 760, maxHeight: '94vh', overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: 0 }}>
        <div style={{ flexShrink: 0, padding: '18px 24px 12px', borderBottom: '1px solid var(--border)', display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>{tr(isNew ? 'แจ้งปัญหามาตรฐาน' : 'ปัญหามาตรฐาน')} {!isNew && <span style={{ fontFamily: 'monospace', fontSize: 14 }}>{item.issue_no}</span>}</span>
          {!isNew && <Chip st={item.status} />}
        </div>
        <div className="m-scroll-host" style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '14px 24px', display: 'flex', flexDirection: 'column', gap: 12 }}>
          {isNew ? (
            <>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('พบเอกสาร/จุดที่ยังไม่มีมาตรฐาน หรือมาตรฐานไม่ถูกต้อง — ถ่ายรูป 16:9 + พิมพ์รายละเอียด ส่งให้ทีมมาตรฐานอัปเดตหรือแก้ไข')}</div>
              <div style={{ fontSize: 12, color: 'var(--green)' }}>🔒 {tr('ไม่เปิดเผยชื่อผู้แจ้ง — ทีม 5ส และทีมมาตรฐานไม่เห็นว่าใครแจ้ง (ระบบเก็บไว้ให้ผู้ดูแลระบบเท่านั้น)')}</div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))', gap: 10 }}>
                <label><span style={{ ...lab, color: title.trim() ? 'var(--muted)' : 'var(--red)' }}>{tr('เรื่อง / รายการเอกสาร')} *</span>
                  <input style={inp} value={title} onChange={e => setTitle(e.target.value)} placeholder={tr('เช่น เอกสาร A ไม่มีมาตรฐาน')} />
                </label>
                <label><span style={lab}>{tr('พื้นที่ (ถ้ามี)')}</span>
                  <select style={inp} value={area} onChange={e => setArea(e.target.value)}>
                    <option value="">-</option>
                    {areas.map(a => <option key={a.act_area} value={a.act_area}>{a.area_code} {a.act_area_name}</option>)}
                  </select>
                </label>
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                {picker('รูปปัญหา')}
                <label style={{ flex: 1, minWidth: 200 }}>
                  <span style={{ ...lab, color: desc.trim() ? 'var(--muted)' : 'var(--red)' }}>{tr('รายละเอียด')} *</span>
                  <textarea rows={6} style={{ ...inp, resize: 'vertical' }} value={desc} onChange={e => setDesc(e.target.value)} placeholder={tr('พบอะไร ที่ไหน ควรแก้อย่างไร')} />
                </label>
              </div>
            </>
          ) : (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 200px), 1fr))', gap: 8, fontSize: 13, color: 'var(--text2)' }}>
                <span>{tr('เรื่อง')}: <b style={{ color: 'var(--text)' }}>{item.title}</b></span>
                <span>{tr('พื้นที่')}: <b style={{ color: 'var(--text)' }}>{item.act_area ? areaName(item.act_area) : '-'}</b></span>
                <span>{tr('ผู้แจ้ง')}: {reporter ? <b style={{ color: 'var(--text)' }}>🔓 {reporter}</b> : <span style={{ color: 'var(--muted)' }}>🔒 {tr('ไม่เปิดเผย')}</span>} · {fmtAt(item.reported_at)}</span>
              </div>
              <div style={box}>
                <b style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ปัญหาที่แจ้ง')}</b>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                  <AttachImage url={item.photo} title={`${tr('รูปปัญหา')} · ${item.issue_no}`} alt={tr('รูปปัญหา')} maxHeight={144} imgStyle={img16} lazy={false} />
                  <div style={{ flex: 1, minWidth: 200, fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>{item.description}</div>
                </div>
              </div>
              <div style={box}>
                <b style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ผลการแก้ไข (ทีมมาตรฐาน)')}</b>
                {item.status === 'CLOSED' ? (
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    {item.fix_photo ? <AttachImage url={item.fix_photo} title={`${tr('รูปหลังแก้')} · ${item.issue_no}`} alt={tr('รูปหลังแก้')} maxHeight={144} imgStyle={img16} lazy={false} /> : ph(tr('ไม่มีรูป'), 'muted')}
                    <div style={{ flex: 1, minWidth: 200, fontSize: 13, color: 'var(--text)', whiteSpace: 'pre-wrap' }}>
                      {item.fix_note}
                      <div style={{ marginTop: 6, fontSize: 12, color: 'var(--green)' }}>✓ {tr('ปิดแล้ว')} · {item.handled_name || '-'} · {fmtAt(item.closed_at)}</div>
                    </div>
                  </div>
                ) : canHandle ? (
                  <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
                    {picker('รูปหลังแก้')}
                    <label style={{ flex: 1, minWidth: 200 }}>
                      <span style={lab}>{tr('รายละเอียดการแก้ไข (ปิดเรื่องต้องมี) / หมายเหตุตอนรับเรื่อง')}</span>
                      <textarea rows={6} style={{ ...inp, resize: 'vertical' }} value={note} onChange={e => setNote(e.target.value)} placeholder={tr('อัปเดต/ออกมาตรฐานใหม่อะไร เลขเอกสาร …')} />
                    </label>
                  </div>
                ) : (
                  <span style={{ fontSize: 13, color: 'var(--muted)' }}>
                    {item.status === 'IN_PROGRESS' ? `${tr('ทีมมาตรฐานรับเรื่องแล้ว')}${item.handled_name ? ` (${item.handled_name})` : ''} · ${fmtAt(item.progress_at)}${item.progress_note ? ` · ${item.progress_note}` : ''}` : tr('รอทีมมาตรฐานรับเรื่อง')}
                  </span>
                )}
              </div>
            </>
          )}
          <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
            onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const f = await acceptImageFile(p); if (f) setCrop(f); }} />
          {crop && (
            <ImageCropModal file={crop} aspect={16 / 9} outputSize={1280} webp allowGif={false} title={tr('จัดรูปให้อยู่ในกรอบ 16:9')}
              onCancel={() => setCrop(null)} onConfirm={(f) => { setCrop(null); if (!f) return; if (preview) URL.revokeObjectURL(preview); setFile(f); setPreview(URL.createObjectURL(f)); }} />
          )}
        </div>
        <div className="m-stickfoot" style={{ flexShrink: 0, borderTop: '1px solid var(--border)', padding: '10px 24px 14px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 12, color: 'var(--red)' }}>{block && (isNew || file || note.trim()) ? `⚠ ${block}` : ''}</span>
          <span style={{ display: 'flex', gap: 8 }}>
            <button className="pg-btn" onClick={onClose} disabled={busy}>{tr(isNew || canHandle ? 'ยกเลิก' : 'ปิด')}</button>
            {isNew && <button className="pg-btn primary" onClick={open} disabled={busy || !!newBlock} title={newBlock || undefined}>{busy ? tr('กำลังบันทึก…') : tr('แจ้งทีมมาตรฐาน')}</button>}
            {canHandle && item.status === 'OPEN' && <button className="pg-btn" onClick={progress} disabled={busy}>🛠 {tr('รับเรื่อง (กำลังแก้)')}</button>}
            {canHandle && <button className="pg-btn primary" onClick={close} disabled={busy || !!closeBlock} title={closeBlock || undefined}>✓ {tr('แก้แล้ว ปิดเรื่อง')}</button>}
          </span>
        </div>
      </div>
    </div>
  );
}

const STATE_FILTERS = [
  { value: 'todo', label: 'ยังไม่ปิด' },
  { value: '', label: 'ทุกสถานะ' },
  { value: 'OPEN', label: 'เปิด' },
  { value: 'IN_PROGRESS', label: 'กำลังแก้' },
  { value: 'CLOSED', label: 'ปิดแล้ว' },
];

/** Edit Data → แจ้งปัญหามาตรฐาน — คืน { tools, body }
 * @param {{ active: boolean, year: number, yearPick: any, areas: any[], rights: any, tick: number, q: string, onLoaded?: (e:string)=>void }} p */
export default function useStd5s({ active, year, yearPick, areas, rights, seeReporter, tick, q, onLoaded }) {
  const [got, setGot] = useState({ key: null, rows: [], err: '' });
  const [bump, setBump] = useState(0);
  const key = `${year}|${tick}|${bump}|${seeReporter ? 1 : 0}`;
  useEffect(() => {
    let alive = true;
    if (!active) return undefined;
    (async () => {
      const [list, mine, who] = await Promise.all([
        fetchAllPages(() => supabase.from('act02_std_issue').select(COLS).eq('year', year), { orderBy: 'act_std_issue' }),
        rights.code ? supabase.rpc('act02_std_mine', { p_year: year }) : Promise.resolve({ data: [], error: null }),
        seeReporter ? supabase.rpc('act02_std_reporters', { p_year: year }) : Promise.resolve({ data: null, error: null }),
      ]);
      if (!alive) return;
      /* rpc คืน setof uuid → [uuid] หรือ [{act02_std_mine: uuid}] แล้วแต่เวอร์ชัน PostgREST — รับทั้ง 2 แบบ */
      const mineIds = new Set((mine.data || []).map(x => (typeof x === 'string' ? x : x?.act02_std_mine)).filter(Boolean));
      const whoMap = new Map((who.data || []).map(r => [r.act_std_issue, [r.reported_code, r.reported_name].filter(Boolean).join(' ') || '-']));
      setGot({ key, rows: list.rows || [], err: list.error ? (list.error.message || String(list.error)) : '',
        mine: mine.error ? null : mineIds, mineErr: mine.error?.message || '',
        who: who.data ? whoMap : null, whoErr: who.error?.message || '' });
    })();
    return () => { alive = false; };
  }, [key, year, active, rights.code, seeReporter]);
  const data = got.key === key ? got : null;
  useEffect(() => { if (data) onLoaded?.(data.err || ''); }, [data, onLoaded]);

  const [stF, setStF] = useState('todo');
  const [mineOnly, setMineOnly] = useState(false);
  const [pick, setPick] = useState(null);
  const [open, setOpen] = useState(undefined);   // undefined = ปิด · null = แจ้งใหม่ · แถว = ดู/จัดการ
  const areaOf = useMemo(() => new Map(areas.map(a => [a.act_area, a])), [areas]);
  const areaName = (id) => { const a = areaOf.get(id); return a ? `${a.area_code} ${a.act_area_name}` : '-'; };
  const needle = q.trim().toLowerCase();
  const today = getWorkDate();
  const whoOf = (r) => data?.who?.get(r.act_std_issue) || null;   // ผู้พัฒนาเท่านั้น · คนอื่น = null เสมอ
  const all = data?.rows || [];
  const rows = all
    .filter(r => (!stF || (stF === 'todo' ? r.status !== 'CLOSED' : r.status === stF)) && (!mineOnly || !!data?.mine?.has(r.act_std_issue))
      && (!needle || `${r.issue_no} ${r.title} ${r.description} ${whoOf(r) || ''}`.toLowerCase().includes(needle)))
    .sort((a, b) => String(b.reported_at).localeCompare(String(a.reported_at)));
  const count = (st) => all.filter(r => r.status === st).length;
  const current = rows.find(r => r.act_std_issue === pick) || null;

  const cfg = {
    key: 'act_std_issue',
    columns: [
      { key: 'issue_no', label: 'เลขที่', mono: true, width: 130 },
      { key: 'reported_at', label: 'วันที่แจ้ง', width: 100, render: (r) => fmtAt(r.reported_at) },
      { key: 'title', label: 'เรื่อง / รายการเอกสาร' },
      { key: 'act_area', label: 'พื้นที่', render: (r) => (r.act_area ? areaName(r.act_area) : '-') },
      ...(data?.who ? [{ key: '_who', label: '🔓 ผู้แจ้ง (เฉพาะผู้พัฒนา)', render: (r) => whoOf(r) || '-' }] : []),
      ...(data?.mine ? [{ key: '_mine', label: 'ของฉัน', width: 70, render: (r) => (data.mine.has(r.act_std_issue) ? '✓' : '') }] : []),
      { key: 'status', label: 'สถานะ', width: 100, render: (r) => <Chip st={r.status} /> },
      { key: 'closed_at', label: 'ปิดเมื่อ', width: 100, render: (r) => fmtAt(r.closed_at) },
      { key: '_due', label: 'กำหนด KPI (10 ธ.ค.)', width: 170, render: (r) => <DueCell start={bkkDay(r.reported_at)} done={r.status === 'CLOSED' ? bkkDay(r.closed_at) : null} year={r.year} today={today} /> },
    ],
  };

  const tools = active ? [
    { key: 'add', label: 'แจ้งปัญหา', onClick: () => setOpen(null), disabled: !rights.member, why: 'แจ้งได้เฉพาะสมาชิกทีม 5ส ของปีนี้ (ตั้งที่ Setting → ทีม)' },
    { key: 'edit', label: 'เปิดดู', onClick: () => current && setOpen(current), disabled: !current, why: 'คลิกเลือกรายการในตารางก่อน' },
  ] : [];
  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <select style={sel} value={stF} onChange={e => setStF(e.target.value)} aria-label={tr('สถานะ')}>
          {STATE_FILTERS.map(s => <option key={s.value} value={s.value}>{tr(s.label)}</option>)}
        </select>
        {rights.code && data?.mine && (
          <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 12, color: 'var(--text2)', cursor: 'pointer' }}>
            <input type="checkbox" checked={mineOnly} onChange={e => setMineOnly(e.target.checked)} /> {tr('เฉพาะที่ฉันแจ้ง')}
          </label>
        )}
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          {data ? <>{rows.length} {tr('รายการ')} · {tr('เปิด')} {count('OPEN')} · {tr('กำลังแก้')} {count('IN_PROGRESS')} · {tr('ปิดแล้ว')} {count('CLOSED')}</> : tr('กำลังโหลด…')}
        </span>
      </div>
      <div style={{ fontSize: 12, color: data?.who ? 'var(--amber)' : 'var(--muted)' }}>
        {data?.who ? `🔓 ${tr('คุณเห็นชื่อผู้แจ้งเพราะมีสิทธิ์ผู้พัฒนา — ห้ามเปิดเผยให้ทีม')}` : `🔒 ${tr('ไม่เปิดเผยชื่อผู้แจ้ง — ผู้แจ้งเห็นเฉพาะเรื่องของตัวเอง (คอลัมน์ "ของฉัน")')}`}
      </div>
      {data?.mineErr && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('อ่านรายการ "ของฉัน" ไม่ได้')}: {data.mineErr}</div>}
      {data?.whoErr && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('อ่านชื่อผู้แจ้งไม่ได้')}: {data.whoErr}</div>}
      {!rights.member && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — แจ้งปัญหาได้เฉพาะสมาชิกทีม 5ส ของปีนี้ (บัญชีต้องผูกรหัสพนักงานที่อยู่ใน Setting → ทีม)')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{tr('อ่านรายการไม่ได้')}: {data.err}</div>}
      <Table5s cfg={cfg} rows={rows} ctx={{}} selected={pick} onSelect={setPick} onOpen={(r) => setOpen(r)}
        empty={data ? tr(all.length ? 'ไม่มีรายการตามตัวกรอง' : 'ยังไม่มีการแจ้งปัญหามาตรฐานของปีนี้') : tr('กำลังโหลด…')} />
      {open !== undefined && (
        <StdModal item={open} year={year} areas={areas} areaName={areaName} rights={rights} reporter={open ? whoOf(open) : null} onClose={() => setOpen(undefined)}
          onDone={() => { setOpen(undefined); setBump(b => b + 1); }} />
      )}
    </>
  );
  return { tools, body };
}
