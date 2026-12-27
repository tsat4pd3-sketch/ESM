/* ══ 🏭 Smart Factory → Setting › Layout (06/12 · คำสั่ง user · loop smf01) ══
   user: "หน้า Setting : Layout ซึ่งจะเพิ่มจุดสัญลักษณ์ OEE, Energy, Vision" · เคาะ "ย้ายการวางหมุดไป Setting › Layout"
         + "อัปรูปไลน์ + ปักจุดเครื่อง" (สถานะไฟ = downtime ที่เปิดอยู่ตอนนี้ · PLC ทีหลัง)
   ① หมุดบนผังรวมโรงงาน: เลือกจุด (เฉพาะ OEE · Energy · Vision) → คลิกบนผัง · เอาออกได้ (ย้ายมาจาก Dashboard › Layout โรงงาน)
   ② รูปไลน์ของจุด: อัปรูป (07/12 ครอปสัดส่วน LINE_IMG_RATIO:1 · บีบ WebP 2560px ผ่าน compressLayoutImage · bucket act-public/smf/line/) → act03_site.line_image
   ③ จุดเครื่องบนรูปไลน์: เลือกเครื่องจากทะเบียน DR machines ของไลน์นั้น → คลิกบนรูป → act03_site_point (upsert คีย์ act_site+machine_no)
   · เขียน = act_smf:manage (RLS คีย์เดียวกัน) · ทุกการเขียนผ่าน checkWrite/checkWriteRows · ลบถามยืนยัน · ลบไฟล์เก่าหลังเขียนแถวสำเร็จเท่านั้น */
import { useEffect, useMemo, useRef, useState } from 'react';
import { toast } from '../../components/Toast';
import { supabase, supabaseDR } from '../../supabaseClient';
import { tr } from '../../utils/i18n';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { compressLayoutImage } from '../../utils/layoutImage';
import { uploadOpts } from '../../utils/storageUpload';
import { stamp } from '../activity5s/sections';
import { useFactoryMapImage, useLayoutData } from './layoutData.js';
import { pctFromClick, projectIcon } from './sites.js';
import { LINE_IMG_RATIO, LINE_IMG_W, isPinProject } from './stdOee.js';
import ImageCropModal from '../../components/ImageCropModal';
import SiteMap from './siteMap';
import BusyButton from '../../components/BusyButton';
import ActFilterBar from '../../components/ActFilterBar';

const BUCKET = 'act-public';
const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 16, display: 'flex', flexDirection: 'column', gap: 10 };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const KINDS = [{ value: 'press', label: 'Press' }, { value: 'robot', label: 'Robot' }, { value: 'other', label: 'อื่นๆ' }];
const guessKind = (m) => (/^RB|robot|yaskawa|fanuc|abb|kuka/i.test(`${m.machine_no} ${m.machine_name || ''}`) ? 'robot' : 'press');
/** path ในบัคเก็ตจาก public URL (เฉพาะไฟล์ใต้ smf/ ของเรา — ไม่ใช่ = null ห้ามลบ) */
const pathOf = (url) => { const m = /\/object\/public\/act-public\/(smf\/[^?]+)/.exec(String(url || '')); return m ? decodeURIComponent(m[1]) : null; };

export default function LayoutSetting({ year, yearPick, tick, projects, canEdit, reload }) {
  const map = useFactoryMapImage();
  const data = useLayoutData(year, tick);
  const sites = useMemo(() => (data?.sites || []).filter(s => isPinProject(s.project_code)), [data]);
  const projName = (code) => projects.find(p => p.code === code)?.name || code;
  const [placeId, setPlaceId] = useState('');
  const [lineSiteId, setLineSiteId] = useState('');
  const [busy, setBusy] = useState(false);
  const why = canEdit ? '' : tr('ไม่มีสิทธิ์แก้ Smart Factory (act_smf:manage)');

  /* ── ① หมุดบนผังรวมโรงงาน ── */
  const placeSite = sites.find(s => s.act_site === placeId) || null;
  const pins = sites.filter(s => s.x != null).map(s => ({ id: s.act_site, x: Number(s.x), y: Number(s.y), label: s.name, code: s.project_code,
    sub: projName(s.project_code), tone: s.act_site === placeId ? 'blue' : 'green', active: s.act_site === placeId }));
  const writeXY = async (xy, label) => {
    if (!placeSite) return;
    setBusy(true);
    const res = await supabase.from('act03_site').update({ ...xy, ...stamp() }).eq('act_site', placeSite.act_site).select('act_site');
    setBusy(false);
    if (!checkWriteRows(res, tr(label))) return;
    toast.success(`${tr(label)} ${placeSite.name} ${tr('แล้ว')}`);
    setPlaceId(''); reload();
  };

  /* ── ②③ รูปไลน์ + จุดเครื่อง ── */
  const lineSite = sites.find(s => s.act_site === lineSiteId) || sites.find(s => s.project_code === 'oee' && s.line_name) || null;
  const [pts, setPts] = useState({ key: '', rows: [], err: '' });
  const [machines, setMachines] = useState({ key: '', rows: [], err: '' });
  const ptKey = `${lineSite?.act_site || ''}|${tick}`;
  const mKey = lineSite?.line_name || '';
  useEffect(() => {
    let alive = true;
    if (!lineSite) return undefined;
    supabase.from('act03_site_point').select('act_point, machine_no, label, kind, x, y, sort_no').eq('act_site', lineSite.act_site).order('sort_no').order('machine_no')
      .then(({ data: d, error }) => { if (alive) setPts({ key: ptKey, rows: d || [], err: error?.message || '' }); });
    return () => { alive = false; };
  }, [ptKey, lineSite]);
  useEffect(() => {
    let alive = true;
    if (!mKey) return undefined;
    supabaseDR.from('machines').select('machine_no, machine_name, sort_order').eq('line_name', mKey).eq('equipment_kind', 'machine').eq('is_active', true).order('sort_order')
      .then(({ data: d, error }) => { if (alive) setMachines({ key: mKey, rows: d || [], err: error?.message || '' }); });
    return () => { alive = false; };
  }, [mKey]);
  const points = pts.key === ptKey ? pts.rows : [];
  const mlist = machines.key === mKey ? machines.rows : [];
  const [pick, setPick] = useState({ machine: '', kind: 'press' });
  const placed = new Set(points.map(p => p.machine_no));
  const notInRegistry = points.filter(p => mlist.length && !mlist.some(m => m.machine_no === p.machine_no));
  const imgRef = useRef(null);
  const fileRef = useRef(null);

  /* 07/12 รูปไลน์สัดส่วนคงที่ LINE_IMG_RATIO:1 (กรอบ Live machine status) — เลือกไฟล์ → ครอป → บีบ WebP → อัป */
  const [cropFile, setCropFile] = useState(null);
  const pickFile = async (e) => {
    const f = await acceptImageFile(e.target.files?.[0], { allowGif: false });
    e.target.value = '';
    if (f && lineSite) setCropFile(f);
  };
  const upload = async (f) => {
    setCropFile(null);
    if (!f || !lineSite) return;
    setBusy(true);
    try {
      const { blob, ext } = await compressLayoutImage(f);
      const path = `smf/line/${lineSite.act_site}/${Date.now()}.${ext}`;
      const up = await supabase.storage.from(BUCKET).upload(path, blob, uploadOpts());
      if (up.error) throw up.error;
      const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      const res = await supabase.from('act03_site').update({ line_image: url, ...stamp() }).eq('act_site', lineSite.act_site).select('act_site');
      if (!checkWriteRows(res, tr('บันทึกรูปไลน์'))) { await supabase.storage.from(BUCKET).remove([path]); return; }
      const old = pathOf(lineSite.line_image);
      if (old) await supabase.storage.from(BUCKET).remove([old]);
      toast.success(tr('อัปรูปไลน์แล้ว'));
      reload();
    } catch (err) {
      toast.error(`${tr('อัปรูปไลน์ไม่สำเร็จ')}: ${err?.message || err}`);
    } finally { setBusy(false); }
  };

  const clickImage = async (ev) => {
    if (!canEdit || !pick.machine || busy || !lineSite) return;
    const p = pctFromClick(ev.clientX, ev.clientY, imgRef.current?.getBoundingClientRect());
    if (!p) return;
    const m = mlist.find(x => x.machine_no === pick.machine);
    const prev = points.find(x => x.machine_no === pick.machine);
    setBusy(true);
    const res = await supabase.from('act03_site_point').upsert([{ act_site: lineSite.act_site, machine_no: pick.machine, kind: pick.kind,
      label: prev?.label ?? null, x: p.x, y: p.y, sort_no: m?.sort_order ?? prev?.sort_no ?? 1, ...stamp() }], { onConflict: 'act_site,machine_no' }).select('act_point');
    setBusy(false);
    if (!checkWrite(res, tr('ปักจุดเครื่อง'))) return;
    toast.success(`${tr('ปักจุด')} ${pick.machine} ${tr('แล้ว')}`);
    const next = mlist.find(x => !placed.has(x.machine_no) && x.machine_no !== pick.machine);
    setPick(next ? { machine: next.machine_no, kind: guessKind(next) } : { machine: '', kind: 'press' });
    reload();
  };
  const removePoint = async (pt) => {
    if (!await askConfirm(`${tr('เอาจุด')} ${pt.machine_no} ${tr('ออกจากรูปไลน์')} ?`)) return;
    const res = await supabase.from('act03_site_point').delete().eq('act_point', pt.act_point).select('act_point');
    if (!checkWriteRows(res, tr('ลบจุดเครื่อง'))) return;
    toast.success(`${tr('ลบจุด')} ${pt.machine_no} ${tr('แล้ว')}`);
    reload();
  };

  if (!data) return <div style={{ ...panel, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <ActFilterBar>{yearPick}</ActFilterBar>
      {!canEdit && <div style={{ ...panel, color: 'var(--amber)', fontSize: 12 }}>{tr('ดูอย่างเดียว')} — {why}</div>}
      {data.err && <div style={{ ...panel, color: 'var(--red)', fontSize: 13 }}>⚠️ {tr('โหลดจุดโปรเจคไม่สำเร็จ')}: {data.err}</div>}

      <div style={panel}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 14 }}>📍 {tr('หมุดบนผังโรงงาน')}</b>
          <select style={sel} value={placeId} onChange={e => setPlaceId(e.target.value)} disabled={!canEdit} title={why} aria-label={tr('วางหมุด')}>
            <option value="">{tr('เลือกจุดที่จะวาง/ย้าย…')}</option>
            {sites.map(s => <option key={s.act_site} value={s.act_site}>{projectIcon(s.project_code)} {s.name}{s.x == null ? ` — ${tr('ยังไม่วาง')}` : ''}</option>)}
          </select>
          {placeSite && <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>{tr('คลิกบนผังตรงตำแหน่งของจุดนี้')}</span>}
          {placeSite?.x != null && <BusyButton onClick={() => writeXY({ x: null, y: null }, 'เอาหมุดออกจากผัง')} disabled={busy}>{tr('เอาออกจากผัง')}</BusyButton>}
          {placeSite && <button className="pg-btn" onClick={() => setPlaceId('')}>{tr('ยกเลิก')}</button>}
        </div>
        <div style={{ fontSize: 12, color: 'var(--muted)' }}>
          {tr('หมุดมีเฉพาะโครงการ OEE · Energy · Vision — เพิ่มจุดที่ Setting → จุดโปรเจค')} · {sites.length} {tr('จุด')} · {tr('ยังไม่วาง')} {sites.filter(s => s.x == null).length}
        </div>
        <SiteMap map={map} pins={pins} placing={canEdit && !!placeSite && !busy} onPick={(id) => canEdit && setPlaceId(id)} onPlace={(xy) => writeXY(xy, 'วางหมุด')} />
      </div>

      <div style={panel}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 14 }}>🏭 {tr('รูปไลน์ + จุดเครื่อง')}</b>
          <select style={sel} value={lineSite?.act_site || ''} onChange={e => setLineSiteId(e.target.value)} aria-label={tr('จุดโปรเจค')}>
            {!lineSite && <option value="">{tr('ยังไม่มีจุดที่ผูกไลน์')}</option>}
            {sites.filter(s => s.line_name).map(s => <option key={s.act_site} value={s.act_site}>{projectIcon(s.project_code)} {s.name} · {s.line_name}</option>)}
          </select>
          {lineSite && (
            <>
              <input ref={fileRef} type="file" accept="image/*" hidden onChange={pickFile} />
              <button className="pg-btn" onClick={() => fileRef.current?.click()} disabled={!canEdit || busy} title={why}>🖼️ {lineSite.line_image ? tr('เปลี่ยนรูปไลน์') : tr('อัปรูปไลน์')}</button>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('สัดส่วน')} {LINE_IMG_RATIO}:1 · {LINE_IMG_W}×{LINE_IMG_W / LINE_IMG_RATIO} px ({tr('ระบบครอปให้ตอนอัป')})</span>
              {cropFile && <ImageCropModal file={cropFile} aspect={LINE_IMG_RATIO} outputSize={LINE_IMG_W} quality={0.92} allowGif={false}
                title={tr('จัดรูปไลน์ให้ตรงกรอบ')} onConfirm={upload} onCancel={() => setCropFile(null)} />}
            </>
          )}
        </div>
        {lineSite && (
          <>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <select style={sel} value={pick.machine} disabled={!canEdit || !lineSite.line_image} title={why || (!lineSite.line_image ? tr('อัปรูปไลน์ก่อน') : '')}
                onChange={e => { const m = mlist.find(x => x.machine_no === e.target.value); setPick({ machine: e.target.value, kind: m ? guessKind(m) : 'press' }); }} aria-label={tr('เครื่อง')}>
                <option value="">{tr('เลือกเครื่องที่จะปัก/ย้าย…')}</option>
                {mlist.map((m, i) => <option key={`${m.machine_no}|${i}`} value={m.machine_no}>{m.machine_no} · {m.machine_name || ''}{placed.has(m.machine_no) ? ` — ${tr('ปักแล้ว')}` : ''}</option>)}
              </select>
              <select style={sel} value={pick.kind} onChange={e => setPick(p => ({ ...p, kind: e.target.value }))} disabled={!pick.machine} aria-label={tr('ชนิด')}>
                {KINDS.map(k => <option key={k.value} value={k.value}>{tr(k.label)}</option>)}
              </select>
              {pick.machine && <span style={{ fontSize: 12, color: 'var(--accent)', fontWeight: 700 }}>{tr('คลิกบนรูปไลน์ตรงตำแหน่งเครื่อง')} {pick.machine}</span>}
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ปักแล้ว')} {points.length}/{mlist.length} {tr('เครื่อง')}</span>
            </div>
            {machines.err && <div style={{ color: 'var(--red)', fontSize: 12 }}>{tr('โหลดทะเบียนเครื่องไม่ได้')}: {machines.err}</div>}
            {pts.err && <div style={{ color: 'var(--red)', fontSize: 12 }}>{tr('โหลดจุดเครื่องไม่ได้')}: {pts.err}</div>}
            {machines.key === mKey && !machines.err && !mlist.length && <div style={{ color: 'var(--amber)', fontSize: 12 }}>{tr('ไลน์นี้ยังไม่มีเครื่องจักรในทะเบียน (machines) — เพิ่มที่ทะเบียนเครื่องจักรก่อน')}</div>}
            {notInRegistry.length > 0 && <div style={{ color: 'var(--amber)', fontSize: 12 }}>{tr('จุดที่ไม่อยู่ในทะเบียนเครื่องของไลน์แล้ว')}: {notInRegistry.map(p => p.machine_no).join(', ')}</div>}
            {lineSite.line_image ? (
              <div ref={imgRef} onClick={clickImage}
                style={{ position: 'relative', width: '100%', borderRadius: 'var(--r-md)', overflow: 'hidden', cursor: pick.machine && canEdit ? 'crosshair' : 'default', border: pick.machine ? '2px dashed var(--accent)' : '1px solid var(--border)' }}>
                <img src={lineSite.line_image} alt={tr('รูปไลน์')} draggable={false} style={{ display: 'block', width: '100%', height: 'auto', userSelect: 'none' }} />
                {points.map((pt, i) => (
                  <span key={pt.act_point || i} title={`${pt.machine_no} · ${pt.kind}`}
                    style={{ position: 'absolute', left: `${pt.x}%`, top: `${pt.y}%`, transform: 'translate(-50%, -50%)', display: 'grid', justifyItems: 'center', pointerEvents: 'none' }}>
                    <span style={{ width: 18, height: 18, borderRadius: '50%', background: pt.machine_no === pick.machine ? 'var(--accent)' : 'var(--muted)', border: '2px solid var(--card)' }} />
                    <span style={{ fontSize: 11, fontWeight: 700, padding: '0 4px', borderRadius: 4, background: 'var(--card)', color: 'var(--text)', whiteSpace: 'nowrap' }}>{pt.label || pt.machine_no}</span>
                  </span>
                ))}
              </div>
            ) : (
              <div style={{ color: 'var(--amber)', fontSize: 12 }}>{tr('ยังไม่มีรูปไลน์ — กด "อัปรูปไลน์" (รูปวาด/รูปถ่ายไลน์ แนวนอน) แล้วค่อยปักจุดเครื่อง')} · {tr('สัดส่วน')} {LINE_IMG_RATIO}:1</div>
            )}
            {points.length > 0 && (
              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                {points.map((pt, i) => (
                  <span key={pt.act_point || i} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 12, padding: '2px 4px 2px 8px', borderRadius: 999, background: 'var(--bg3)' }}>
                    <button type="button" className="pg-btn" style={{ padding: '0 6px', fontSize: 12 }} disabled={!canEdit} onClick={() => setPick({ machine: pt.machine_no, kind: pt.kind })} title={tr('ย้ายจุดนี้')}>{pt.machine_no} · {pt.kind}</button>
                    <button type="button" className="pg-btn" style={{ padding: '0 6px', fontSize: 12 }} disabled={!canEdit} onClick={() => removePoint(pt)} aria-label={`${tr('ลบ')} ${pt.machine_no}`}>✕</button>
                  </span>
                ))}
              </div>
            )}
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('สถานะไฟบนจอ Std OEE = downtime ที่ยังเปิดอยู่ของเครื่องนั้น (ตอนนี้) · ต่อ PLC ผ่าน Node-RED แล้วจะมาจากเครื่องจริง')}</div>
          </>
        )}
      </div>
    </div>
  );
}
