/* ══ 🛡️ KYT → Edit Data › บันทึก KYT รายเดือน (06/12 · แทน Google Form "KYT Form Online") ══
   ช่องตามฟอร์มเดิม: แผนก + ชื่อกลุ่ม (= เลือกทีมที่ตั้งไว้ใน Setting) · รายชื่อสมาชิก (ตั้งต้นจากทีม แก้ได้) · รูปแสดงการทำงาน
   · R1 รายละเอียดของปัญหา · R2 รายละเอียดการแก้ไข · R3 KYT Keyword · วิดีโอการทำ KYT ของกลุ่ม (≤ 10 MB)
   · 1 ทีม × 1 เดือน = 1 ใบ (unique ฝั่ง DB) ⇒ ส่งซ้ำเดือนเดิม = แก้ใบเดิม
   · สิทธิ์: manage = ทุกทีม · submit = ทีมในส่วนงานที่แก้ได้ (ชั้น ③ `canWriteUnit` · DB ตัดสินซ้ำด้วย act04_can_write_group)
   · ไฟล์: รูป = ครอป 16:9 + บีบ 1280px webp (`ImageCropModal`) · วิดีโอ = ตรวจชนิด/ขนาดก่อนอัป (`assertKytVideo`)
     bucket ส่วนตัว act-kyt · ไฟล์ใหม่ = path ใหม่เสมอ · ไฟล์เก่าลบหลังบันทึกแถวสำเร็จ (นับแถวแล้ว) */
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import PersonSelect from '../../components/PersonSelect';
import ImageCropModal from '../../components/ImageCropModal';
import Modal from '../../components/Modal';
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { monthsShort, fmtDate } from '../../utils/dateFormat';
import { getWorkDate } from '../../utils/workDate';
import { canWriteUnit } from '../../utils/writeScope';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { myKytGroups } from '../../utils/permissions';
import { askConfirm } from '../../utils/askConfirm';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts, withMime } from '../../utils/storageUpload';
import { Table5s } from '../activity5s/setting';
import { stamp } from '../activity5s/sections';
import { BUCKET } from './labels.js';
import { assertKytVideo, checkKyt, defaultAttendees, unitLabel, videoExt } from './kyt.js';
import { useSignedUrls } from './useKyt.js';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

const inp = { width: '100%', padding: '7px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box' };
const lab = { display: 'block', fontSize: 12, fontWeight: 600, color: 'var(--text2)', marginBottom: 4 };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const rnd = () => Math.random().toString(36).slice(2, 8);
const mb = (b) => (b == null ? '' : `${(b / 1048576).toFixed(1)} MB`);

/** สิทธิ์เขียนรายทีม — ใช้ทั้งปุ่ม แก้/ลบ และลิสต์ทีมในฟอร์ม (ห้ามถือแค่การซ่อนปุ่มเป็นด่าน · DB เช็คซ้ำ) */
export function useKytWriteGate(canManage, canSubmit) {
  const { role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits } = useContext(UserContext) || {};
  const leads = myKytGroups();   // ทีมที่ฉันเป็นหัวหน้า (แต่งตั้งปีนี้)
  return useMemo(() => {
    const wctx = { role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits };
    return (group) => !!group && group.status !== 'Inactive'
      && (canManage || leads.includes(group.id) || (canSubmit && canWriteUnit(wctx, group.section, { unknownTarget: 'block' }).ok));
  }, [canManage, canSubmit, leads, role, section, sections, allUnits, respCostCenters, scopeIdx, writeUnits]);
}

function KytModal({ mode, init, groups, members, writable, existing, onClose, onSaved }) {
  const [f, setF] = useState(init);
  const [photo, setPhoto] = useState(null);         // File ที่ครอปแล้ว (ยังไม่อัป)
  const [preview, setPreview] = useState(null);
  const [crop, setCrop] = useState(null);
  const [video, setVideo] = useState(null);
  const [busy, setBusy] = useState(false);
  const photoRef = useRef(null), videoRef = useRef(null);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const urls = useSignedUrls(BUCKET, [init.photo_path]);
  const set = (k, v) => setF(x => ({ ...x, [k]: v }));
  const group = groups.find(g => g.id === Number(f.group_id)) || null;
  const pickGroup = (id) => {
    const g = groups.find(x => x.id === Number(id));
    setF(x => ({ ...x, group_id: id, attendees: g ? defaultAttendees(members.filter(m => m.group_id === g.id)) : [] }));
  };
  const addPerson = (p) => {
    if (!p?.employee_code) return;
    if (f.attendees.some(a => a.code === p.employee_code)) { toast.info(`${p.name} ${tr('อยู่ในรายชื่อแล้ว')}`); return; }
    set('attendees', [...f.attendees, { code: p.employee_code, name: p.name }]);
  };
  const pickVideo = (file) => {
    if (!file) return;
    const chk = assertKytVideo(file);
    if (chk.error) { toast.error(tr(chk.error)); return; }
    setVideo(file);
  };

  const save = async () => {
    const miss = checkKyt(f);
    if (miss) { toast.error(tr(miss)); return; }
    if (!writable(group)) { toast.error(tr('ทีมนี้ไม่อยู่ในส่วนงานที่บัญชีนี้ส่ง KYT ได้')); return; }
    const [y, m] = f.kyt_date.split('-').map(Number);
    const dup = existing.find(k => k.group_id === group.id && k.year === y && k.month === m && k.id !== init.id);
    if (dup) { toast.error(`${group.name} ${tr('ส่ง KYT เดือน')} ${monthsShort()[m - 1]} ${tr('แล้ว — เปิดใบเดิมแก้แทน')}`); return; }
    setBusy(true);
    const uploaded = [];
    const put = async (folder, file, ext) => {
      const path = `${folder}/${y}/${group.id}-${m}-${Date.now()}-${rnd()}.${ext}`;
      /* MIME ต้องอยู่ที่ blob.type (supabase-js ทิ้ง contentType เมื่อส่ง File) — วิดีโอที่ type ว่างจาก Android
         เดิมผ่านด่าน assertKytVideo (ดูนามสกุล) แต่ถังเห็น octet-stream แล้วปฏิเสธ (ตรวจ 23/12) */
      const up = await supabase.storage.from(BUCKET).upload(path, withMime(file, path), uploadOpts());
      if (up.error) throw new Error(`${tr(folder === 'photo' ? 'อัปโหลดรูปไม่สำเร็จ' : 'อัปโหลดวิดีโอไม่สำเร็จ')}: ${up.error.message}`);
      uploaded.push(path);
      return path;
    };
    try {
      const photo_path = photo ? await put('photo', photo, photo.type === 'image/webp' ? 'webp' : 'jpg') : init.photo_path || null;
      const video_path = video ? await put('video', video, videoExt(video)) : init.video_path || null;
      const row = {
        group_id: group.id, year: y, month: m, kyt_date: f.kyt_date, attendees: f.attendees,
        r1_problem: f.r1_problem.trim(), r2_fix: f.r2_fix.trim(), r3_keyword: f.r3_keyword.trim(), remark: f.remark?.trim() || null,
        photo_path, video_path, video_bytes: video ? video.size : (init.video_bytes ?? null), ...stamp(),
      };
      const res = mode === 'add'
        ? await supabase.from('act04_kyt').insert([row]).select('id')
        : await supabase.from('act04_kyt').update(row).eq('id', init.id).select('id');
      const label = mode === 'add' ? tr('ส่ง KYT') : tr('บันทึก KYT');
      if (!(mode === 'add' ? checkWrite(res, label) : checkWriteRows(res, label))) throw new Error('');
      /* แถวบันทึกแล้ว (นับแถว) ⇒ ลบไฟล์เก่าที่ถูกแทนได้ */
      const old = [photo && init.photo_path, video && init.video_path].filter(Boolean);
      if (old.length) await supabase.storage.from(BUCKET).remove(old);
      setBusy(false);
      toast.success(`${label} ${group.name} · ${monthsShort()[m - 1]} ${tr('แล้ว')}`);
      onSaved(res.data[0].id);
    } catch (e) {
      if (uploaded.length) await supabase.storage.from(BUCKET).remove(uploaded);   // บันทึกไม่ผ่าน = ไม่ทิ้งไฟล์กำพร้า
      setBusy(false);
      if (e?.message) toast.error(e.message);
    }
  };

  const photoUrl = preview || (init.photo_path ? urls[init.photo_path] : null);
  return (
    /* busy || crop: ระหว่างครอปรูป (ImageCropModal ไม่มี Esc ของตัวเอง) ห้าม Esc/✕ ปิดใบทิ้ง */
    <Modal title={<><Icon glyph="🛡️" size="1em" /> {mode === 'add' ? tr('ส่ง KYT') : tr('แก้ไข KYT')}</>} sub={tr('ทีมละ 1 ครั้งต่อเดือน · ช่อง * ต้องกรอก')} width={680} busy={busy || !!crop} onClose={onClose}
      footer={<>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
          <BusyButton bare className="pg-btn" onClick={save} busy={busy} busyLabel={tr('กำลังบันทึก…')} style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}>{tr(mode === 'add' ? 'ส่ง KYT' : 'บันทึก')}</BusyButton>
      </>}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(240px, 100%), 1fr))', gap: 12 }}>
          <div>
            <label style={lab}>{tr('ทีม KYT (แผนก · ชื่อกลุ่ม)')} *</label>
            <select style={inp} value={f.group_id} onChange={e => pickGroup(e.target.value)} disabled={mode === 'edit'}>
              <option value="">{tr('— เลือกทีม —')}</option>
              {groups.filter(g => writable(g) || g.id === Number(init.group_id)).map(g => <option key={g.id} value={g.id}>{unitLabel(g)} · {g.name}</option>)}
            </select>
          </div>
          <div>
            <label style={lab}>{tr('วันที่ทำ KYT')} *</label>
            <input style={inp} type="date" value={f.kyt_date} onChange={e => set('kyt_date', e.target.value)} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>{tr('รายชื่อสมาชิกที่เข้าร่วม')} * <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({f.attendees.length} {tr('คน · ตั้งต้นจากรายชื่อทีม')})</span></label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
              {f.attendees.map(a => (
                <span key={a.code} style={{ display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 4px 2px 8px', borderRadius: 999, border: '1px solid var(--border2)', fontSize: 12 }}>
                  {a.name || a.code}
                  <button type="button" onClick={() => set('attendees', f.attendees.filter(x => x.code !== a.code))} aria-label={tr('เอาออก')} title={tr('เอาออก')}
                    style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', padding: '0 4px' }}>✕</button>
                </span>
              ))}
            </div>
            <PersonSelect source="employees" allowFree={false} value="" onChange={addPerson} placeholder={tr('เพิ่มผู้เข้าร่วม (ค้นชื่อ / รหัส)…')} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>{tr('รูปแสดงการทำงาน')}</label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
              {photoUrl && <AttachImage url={photoUrl} maxHeight={110} title={tr('รูปแสดงการทำงาน')} />}
              <button type="button" className="pg-btn" onClick={() => photoRef.current?.click()}><Icon glyph="📷" size="1em" /> {tr(photoUrl ? 'เปลี่ยนรูป' : 'เพิ่มรูป')}</button>
            </div>
            <input ref={photoRef} type="file" accept="image/*" style={{ display: 'none' }}
              onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const x = await acceptImageFile(p, { allowGif: false }); if (x) setCrop(x); }} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>R1 {tr('รายละเอียดของปัญหา')} *</label>
            <textarea style={{ ...inp, minHeight: 64, resize: 'vertical' }} value={f.r1_problem} onChange={e => set('r1_problem', e.target.value)} placeholder={tr('อันตรายที่ซ่อนอยู่ในงานนี้คืออะไร')} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>R2 {tr('รายละเอียดการแก้ไข')} *</label>
            <textarea style={{ ...inp, minHeight: 64, resize: 'vertical' }} value={f.r2_fix} onChange={e => set('r2_fix', e.target.value)} placeholder={tr('มาตรการ / วิธีป้องกัน')} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>R3 KYT Keyword *</label>
            <input style={inp} value={f.r3_keyword} onChange={e => set('r3_keyword', e.target.value)} placeholder={tr('คำขวัญ / คำชี้นิ้วยืนยัน เช่น "ใส่ถุงมือ โอเค!"')} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>{tr('วิดีโอการทำ KYT ของกลุ่ม')} <span style={{ fontWeight: 400, color: 'var(--muted)' }}>({tr('ไม่เกิน 10 MB')})</span></label>
            <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 12, color: 'var(--text2)' }}>
              <button type="button" className="pg-btn" onClick={() => videoRef.current?.click()}><Icon glyph="🎬" size="1em" /> {tr(video || init.video_path ? 'เปลี่ยนวิดีโอ' : 'เพิ่มวิดีโอ')}</button>
              {video ? <span>{video.name} · {mb(video.size)}</span> : init.video_path ? <span>✅ {tr('มีวิดีโอแล้ว')} {mb(init.video_bytes)}</span> : <span style={{ color: 'var(--muted)' }}>{tr('ยังไม่มีวิดีโอ')}</span>}
            </div>
            <input ref={videoRef} type="file" accept="video/*" style={{ display: 'none' }} onChange={(e) => { const v = e.target.files?.[0]; e.target.value = ''; pickVideo(v); }} />
          </div>
          <div style={{ gridColumn: '1 / -1' }}>
            <label style={lab}>{tr('หมายเหตุ')}</label>
            <input style={inp} value={f.remark || ''} onChange={e => set('remark', e.target.value)} />
          </div>
        </div>
        {crop && (
          <ImageCropModal file={crop} aspect={16 / 9} outputSize={1280} webp allowGif={false} title={tr('จัดรูปแสดงการทำงานให้อยู่ในกรอบ 16:9')}
            onCancel={() => setCrop(null)} onConfirm={(x) => { setCrop(null); if (!x) return; if (preview) URL.revokeObjectURL(preview); setPhoto(x); setPreview(URL.createObjectURL(x)); }} />
        )}
    </Modal>
  );
}

const CFG = {
  key: 'id',
  columns: [
    { key: 'month', label: 'เดือน', width: 60, render: (r) => monthsShort()[r.month - 1] },
    { key: 'kyt_date', label: 'วันที่', width: 96, render: (r) => fmtDate(r.kyt_date) },
    { key: 'unit', label: 'แผนก', render: (r, c) => unitLabel(c.group.get(r.group_id)) || '-' },
    { key: 'group', label: 'ชื่อกลุ่ม', render: (r, c) => c.group.get(r.group_id)?.name || '-' },
    { key: 'r3', label: 'R3 KYT Keyword', render: (r) => r.r3_keyword },
    { key: 'n', label: 'ผู้เข้าร่วม', align: 'right', width: 80, render: (r) => (r.attendees || []).length },
    { key: 'files', label: 'รูป / วิดีโอ', width: 90, render: (r) => `${r.photo_path ? '' : '-'} ${r.video_path ? '' : '-'}` },
    { key: 'by', label: 'แก้ล่าสุด', render: (r) => r.updated_by_name || '-' },
  ],
};

/** @param {{ active: boolean, year: number, yearPick: any, canManage: boolean, canSubmit: boolean, data: any, q: string, reload: () => void }} p */
export default function useEditKyt({ active, year, yearPick, canManage, canSubmit, data, q, reload }) {
  const writable = useKytWriteGate(canManage, canSubmit);
  const [month, setMonth] = useState(0);        // 0 = ทุกเดือน
  const [pick, setPick] = useState(null);
  const [modal, setModal] = useState(null);
  const groups = useMemo(() => data?.groups || [], [data]);
  const ctx = useMemo(() => ({ group: new Map(groups.map(g => [g.id, g])) }), [groups]);
  const rows = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (data?.kyts || [])
      .filter(k => !month || k.month === month)
      .filter(k => !n || `${unitLabel(ctx.group.get(k.group_id))} ${ctx.group.get(k.group_id)?.name || ''} ${k.r1_problem} ${k.r2_fix} ${k.r3_keyword} ${(k.attendees || []).map(a => a.name).join(' ')}`.toLowerCase().includes(n))
      .sort((a, b) => b.month - a.month || unitLabel(ctx.group.get(a.group_id)).localeCompare(unitLabel(ctx.group.get(b.group_id)), 'th'));
  }, [data, month, q, ctx]);
  const current = rows.find(r => r.id === pick) || null;
  const curGroup = current ? ctx.group.get(current.group_id) : null;
  const myGroups = groups.filter(g => writable(g));

  const openAdd = () => {
    const today = getWorkDate();
    const d = Number(today.slice(0, 4)) === year ? today : `${year}-${String(month || 1).padStart(2, '0')}-01`;
    setModal({ mode: 'add', init: { group_id: myGroups.length === 1 ? String(myGroups[0].id) : '', kyt_date: d,
      attendees: myGroups.length === 1 ? defaultAttendees((data?.members || []).filter(m => m.group_id === myGroups[0].id)) : [],
      r1_problem: '', r2_fix: '', r3_keyword: '', remark: '' } });
  };
  const openEdit = (k) => setModal({ mode: 'edit', init: { ...k, group_id: String(k.group_id), attendees: k.attendees || [], remark: k.remark || '' } });

  const remove = async () => {
    if (!current) return;
    if (!await askConfirm(`${tr('ลบ KYT')} ${curGroup?.name || ''} · ${monthsShort()[current.month - 1]} ${tr('(รวมรูป/วิดีโอ)')} ?`)) return;
    const res = await supabase.from('act04_kyt').delete().eq('id', current.id).select('id');
    if (!checkWriteRows(res, tr('ลบ KYT'))) return;
    const files = [current.photo_path, current.video_path].filter(Boolean);
    if (files.length) await supabase.storage.from(BUCKET).remove(files);    // ลบไฟล์หลังนับแถว > 0 แล้วเท่านั้น
    toast.success(`${tr('ลบ KYT')} ${curGroup?.name || ''} ${tr('แล้ว')}`);
    setPick(null); reload();
  };

  const whyAdd = !(canManage || canSubmit) ? 'ไม่มีสิทธิ์ส่ง KYT' : 'ยังไม่มีทีม KYT ในส่วนงานของบัญชีนี้ (ตั้งทีมที่ ทีม KYT รายแผนก)';
  const whyRow = !current ? 'คลิกเลือกแถวในตารางก่อน' : 'KYT นี้เป็นของทีมนอกส่วนงานของบัญชีนี้';
  const tools = !active ? [] : [
    { key: 'add', label: 'ส่ง KYT', onClick: openAdd, disabled: !(data && myGroups.length), why: whyAdd },
    { key: 'edit', label: 'แก้ไข', onClick: () => current && openEdit(current), disabled: !(current && writable(curGroup)), why: whyRow },
    { key: 'delete', label: 'ลบ', onClick: remove, disabled: !(current && writable(curGroup)), why: whyRow },
  ];

  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <select style={sel} value={month} onChange={e => setMonth(Number(e.target.value))} aria-label={tr('เดือน')}>
          <option value={0}>{tr('ทุกเดือน')}</option>
          {monthsShort().map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{!data ? tr('กำลังโหลด…') : `${rows.length} ${tr('รายการ')} · ${tr('ดับเบิลคลิกแถว = แก้ไข')}`}</span>
      </div>
      {data && !(canManage || canSubmit || myGroups.length) && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์ส่ง KYT (สิทธิ์ "act_kyt:submit")')}</div>}
      {data && (canManage || canSubmit) && !myGroups.length && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ยังไม่มีทีม KYT ที่ใช้งานในส่วนงานของบัญชีนี้ปีนี้ — ให้ผู้ดูแลตั้งทีมที่หัวข้อ ทีม KYT รายแผนก')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      <Table5s cfg={CFG} rows={rows} ctx={ctx} selected={pick} onSelect={setPick}
        onOpen={(k) => writable(ctx.group.get(k.group_id)) && openEdit(k)} empty={!data ? tr('กำลังโหลด…') : tr('ยังไม่มี KYT ในช่วงนี้')} />
    </>
  );
  const modalEl = modal && (
    <KytModal mode={modal.mode} init={modal.init} groups={groups} members={data?.members || []} writable={writable} existing={data?.kyts || []}
      onClose={() => setModal(null)} onSaved={(id) => { setModal(null); setPick(id); reload(); }} />
  );
  return { tools, body, modal: modalEl };
}
