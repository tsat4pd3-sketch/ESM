import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { UserContext } from '../../App';
import { supabase } from '../../supabaseClient';
import { can, canAccessPage } from '../../utils/permissions';
import { checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { toast } from '../../components/Toast';
import FactoryMiniMap from '../../components/FactoryMiniMap';
import NoticeBar from '../../components/NoticeBar';
import { tr } from '../../utils/i18n';
import useIsMobile from '../../utils/useIsMobile';
import BusyButton from '../../components/BusyButton';
import ReorderButtons from '../../components/ReorderButtons';
import useBusyAction from '../../utils/useBusyAction';

/* ══ ขั้น ④ ทัวร์ผังโรงงาน — หมุดบอลลูนจุดนำเสนอ (2026-12-11 · คำสั่ง user) ══════════════════════════════
   *"เรื่องจุดนำเสนอ เดี๋ยวเราปักหมุดเอง ทำระบบปักหมุดแบบบอลลูน · ใช้คล้ายๆ หน้าผังโรงงานก็ได้"*
   · ผัง = `<FactoryMiniMap>` (factory_map + factory_line_regions ชุดเดียวกับ /factory-map — ไม่มีผังชุดที่ 2)
     หน้าตาเหมือนผังรวม: ผังซ้าย + แผงรายการขวา
   · หมุด = ตาราง `esm_tour_pins` (Main) · x/y = % ของรูปผังจริง · ว่าง = ยังไม่ปัก (จอเขียนบอก ห้ามเดาตำแหน่ง)
   · ปัก/ลาก/แก้/ลบ = `can('esm_overview','tour_edit')` (RLS has_perm คีย์เดียวกัน) · คนอื่นดูอย่างเดียว
   · ทุกการเขียนนับแถว (`checkWriteRows`) — RLS ปฏิเสธ UPDATE/DELETE = 0 แถว ไม่มี error
   📄 docs/modules/esm-overview.md */

const COLS = 'id, sort_order, label, title, note, pages, minutes, is_alt, x, y, updated_at';
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 12, boxShadow: 'var(--shadow-sm)' };
const inp = { width: '100%', fontSize: 13, padding: '6px 8px', borderRadius: 'var(--r-sm)', border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)' };
const btn = (tone = 'var(--accent)') => ({ fontSize: 12, padding: '4px 10px', borderRadius: 'var(--r-sm)', border: `1px solid ${tone}`, color: tone, background: 'none', cursor: 'pointer' });
const clamp = (v) => Math.max(0, Math.min(100, Math.round(v * 100) / 100));
const pagesToText = (p) => (Array.isArray(p) ? p : []).map(x => `${x.to} | ${x.label || ''}`).join('\n');
const textToPages = (t) => String(t || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
  const [to, ...rest] = l.split('|');
  return { to: to.trim(), label: rest.join('|').trim() || to.trim() };
}).filter(x => x.to.startsWith('/'));

/* 🎈 บอลลูน = หัวกลมมีเลข + หางแหลม (ปลายหาง = ตำแหน่งจริงบนผัง) + ป้ายชื่อใต้ปลายหาง (UI §1 วงกลม + ป้ายใต้) */
function Balloon({ pin, on, editable, onPick, onDragStart }) {
  const c = on ? 'var(--amber)' : (pin.is_alt ? 'var(--blue)' : 'var(--red)');
  return (
    <div onClick={(e) => { e.stopPropagation(); onPick(pin.id); }}
      onPointerDown={editable ? (e) => onDragStart(e, pin) : undefined}
      title={pin.title}
      style={{ position: 'absolute', left: `${pin.x}%`, top: `${pin.y}%`, transform: `translate(-50%, -100%)${on ? ' scale(1.15)' : ''}`,
        transformOrigin: '50% 100%', zIndex: on ? 3 : 2, cursor: editable ? 'grab' : 'pointer', touchAction: editable ? 'none' : undefined,
        display: 'flex', flexDirection: 'column', alignItems: 'center', transition: 'transform .12s' }}>
      <svg width="34" height="46" viewBox="0 0 34 46" style={{ display: 'block', overflow: 'visible' }}>
        <path d="M17 45 C 13 34, 2 27, 2 17 A 15 15 0 1 1 32 17 C 32 27, 21 34, 17 45 Z"
          style={{ fill: c, stroke: 'var(--bg)', strokeWidth: 1.5, strokeDasharray: pin.is_alt ? '3 2' : undefined }} />
        <circle cx="17" cy="17" r="10.5" style={{ fill: 'var(--bg)' }} />
        <text x="17" y="21.5" textAnchor="middle" fontSize="13" fontWeight="800" style={{ fill: 'var(--text)' }}
          {...(String(pin.label || '').length > 2 ? { textLength: 18, lengthAdjust: 'spacingAndGlyphs' } : {})}>{pin.label || '•'}</text>
      </svg>
      <div style={{ position: 'absolute', top: '100%', marginTop: 3, maxWidth: 170, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
        fontSize: 11, fontWeight: 800, color: 'var(--text)', background: 'var(--card)', boxShadow: 'var(--shadow-float)', border: `1px solid ${c}`, borderRadius: 'var(--r-pill)', padding: '1px 8px',
        pointerEvents: 'none' }}>{pin.title}</div>
    </div>
  );
}

export default function FactoryTour({ onGoStep }) {
  const { role, fullName } = useContext(UserContext);
  const isMobile = useIsMobile();
  const canEdit = can('esm_overview', 'tour_edit', role);
  const [pins, setPins] = useState([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState(null);
  const [sel, setSel] = useState(null);
  const [edit, setEdit] = useState(false);       // โหมดแก้ (ผู้มีสิทธิ์) — ปิด = โหมดนำเสนอ
  const [placing, setPlacing] = useState(null);  // id หมุดที่รอคลิกบนผังเพื่อปัก
  const [draftRaw, setDraftRaw] = useState(null); // ฟอร์มแก้หมุดที่เลือก (ดู dkey ข้างล่าง)
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(null);        // { id, x, y } ระหว่างลาก
  /* ขยายผัง = ซ่อนแผงรายการจุด + ปุ่มแก้หมุด (14/12 · คำสั่ง user · default = ซ่อนแผง)
     มือถือไม่มีปุ่มสลับ ⇒ ต้องเห็นแผงเสมอ (wide มีผลเฉพาะจอคอม) */
  const [wideRaw, setWide] = useState(true);
  const wide = wideRaw && !isMobile;
  const reqRef = useRef(0);

  const load = useCallback(async () => {
    const my = ++reqRef.current;
    const { data, error } = await supabase.from('esm_tour_pins').select(COLS).order('sort_order').order('created_at');
    if (my !== reqRef.current) return;   // คำตอบเก่ากลับมาทีหลัง — ทิ้ง (กฎเหล็กข้อ 4)
    setErr(error ? error.message : null);
    setPins(error ? [] : (data || []));
    setLoading(false);
  }, []);
  useEffect(() => {
    const r = reqRef;
    load();
    return () => { r.current++; };
  }, [load]);

  const cur = pins.find(p => p.id === sel) || null;
  /* ฟอร์มแก้ผูกกับ "หมุดนี้ ณ เวอร์ชันนี้" — เปลี่ยนหมุด/มีคนบันทึก = ฟอร์มรีเซ็ตเป็นค่าจากฐานเอง (คิดตอน render ไม่ใช้ effect) */
  const dkey = cur ? `${cur.id}@${cur.updated_at}` : null;
  const draft = draftRaw && draftRaw.key === dkey ? draftRaw
    : (cur ? { key: dkey, label: cur.label || '', title: cur.title, note: cur.note || '', minutes: cur.minutes ?? '', is_alt: !!cur.is_alt, pagesText: pagesToText(cur.pages) } : null);
  const setDraft = (fn) => setDraftRaw(fn(draft));

  const mainMin = pins.filter(p => !p.is_alt).reduce((a, p) => a + (Number(p.minutes) || 0), 0);
  const unplaced = pins.filter(p => p.x == null);
  const placed = pins.filter(p => p.x != null);

  const save = useCallback(async (id, patch, label) => {
    setBusy(true);
    const ok = checkWriteRows(await supabase.from('esm_tour_pins')
      .update({ ...patch, updated_at: new Date().toISOString(), updated_by_name: fullName || null }).eq('id', id).select('id'), label);
    setBusy(false);
    if (ok) await load();
    return ok;
  }, [fullName, load]);

  const onMapClick = useCallback(async (x, y) => {
    if (!placing) return;
    const id = placing;
    setPlacing(null);
    if (await save(id, { x: clamp(x), y: clamp(y) }, tr('ปักหมุด'))) { setSel(id); toast.success(tr('ปักหมุดแล้ว')); }
  }, [placing, save]);

  /* ลากหมุด — ติดตามบนกรอบรูป (`data-minimap-box`) · ปล่อยแล้วค่อยบันทึกครั้งเดียว */
  const onDragStart = useCallback((e, pin) => {
    const box = e.currentTarget.closest('[data-minimap-box]');
    if (!box) return;
    e.preventDefault(); e.stopPropagation();
    const rc = box.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    let last = { x: pin.x, y: pin.y }, moved = false;
    const mv = (ev) => {
      if (Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) > 3) moved = true;
      if (!moved) return;
      last = { x: clamp(((ev.clientX - rc.left) / rc.width) * 100), y: clamp(((ev.clientY - rc.top) / rc.height) * 100) };
      setDrag({ id: pin.id, ...last });
    };
    const up = async () => {
      window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up);
      if (!moved) { setDrag(null); setSel(pin.id); return; }
      const ok = await save(pin.id, last, tr('ย้ายหมุด'));
      setDrag(null);
      if (ok) setSel(pin.id);
    };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
  }, [save]);

  const addPin = async () => {
    setBusy(true);
    const nextSort = (pins.reduce((m, p) => Math.max(m, p.sort_order || 0), 0) || 0) + 10;
    const res = await supabase.from('esm_tour_pins')
      .insert({ sort_order: nextSort, label: String(pins.filter(p => !p.is_alt).length), title: tr('จุดนำเสนอใหม่'), updated_by_name: fullName || null })
      .select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('เพิ่มจุดนำเสนอ'))) return;
    await load();
    const id = res.data[0].id;
    setSel(id); setPlacing(id);
    toast.info(tr('คลิกบนผังตรงที่จะปักหมุด'));
  };

  const saveDraft = async () => {
    if (!cur || !draft) return;
    if (!draft.title.trim()) { toast.error(tr('ต้องมีชื่อจุด')); return; }
    const m = draft.minutes === '' ? null : Number(draft.minutes);
    if (m != null && (!Number.isFinite(m) || m < 0 || m > 240)) { toast.error(tr('เวลาต้องอยู่ระหว่าง 0–240 นาที')); return; }
    if (await save(cur.id, { label: draft.label.trim(), title: draft.title.trim(), note: draft.note.trim() || null, minutes: m,
      is_alt: draft.is_alt, pages: textToPages(draft.pagesText) }, tr('บันทึกจุดนำเสนอ'))) toast.success(tr('บันทึกแล้ว'));
  };

  const move = async (pin, dir) => {
    const i = pins.findIndex(p => p.id === pin.id), j = i + dir;
    if (j < 0 || j >= pins.length) return;
    const other = pins[j];
    const a = pin.sort_order, b = other.sort_order === a ? a + dir : other.sort_order;
    if (!await save(pin.id, { sort_order: b }, tr('เลื่อนลำดับ'))) return;
    await save(other.id, { sort_order: a }, tr('เลื่อนลำดับ'));
  };
  const [runMove, moving] = useBusyAction(move);

  const removePin = async () => {
    if (!cur) return;
    if (!await askConfirm(`${tr('ลบจุดนำเสนอ')} "${cur.title}" ?`)) return;
    setBusy(true);
    const ok = checkWriteRows(await supabase.from('esm_tour_pins').delete().eq('id', cur.id).select('id'), tr('ลบจุดนำเสนอ'));
    setBusy(false);
    if (ok) { setSel(null); await load(); }
  };

  const shown = useMemo(() => placed.map(p => (drag?.id === p.id ? { ...p, x: drag.x, y: drag.y } : p)), [placed, drag]);
  const overlay = (
    <>
      {shown.map(p => (
        <Balloon key={p.id} pin={p} on={p.id === sel} editable={edit && canEdit && !busy} onPick={setSel} onDragStart={onDragStart} />
      ))}
    </>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, color: 'var(--text2)', flex: 1, minWidth: 260 }}>
          {tr('เส้นทางเยี่ยมชมหน้างาน')} · {pins.filter(p => !p.is_alt).length} {tr('จุด')} · {tr('ประมาณ')} {mainMin} {tr('นาที')} ·
          {' '}{tr('ทุกจุดชี้กลับประโยคเดียว:')} <b>{tr('"บันทึกครั้งเดียวที่หน้างาน แล้วข้อมูลไหลต่อกันเอง"')}</b>
        </div>
        {!isMobile && (
          <button type="button" className="pg-btn" aria-pressed={wide}
            onClick={() => { setWide(v => !v); setEdit(false); setPlacing(null); }}>
            {wide ? tr('แสดงแผงตั้งหมุด') : tr('ขยายผัง (ซ่อนแผงตั้งหมุด)')}
          </button>
        )}
        {canEdit && !wide && (
          <button type="button" className="pg-btn" onClick={() => { setEdit(v => !v); setPlacing(null); }}>
            {edit ? tr('เสร็จ (โหมดนำเสนอ)') : tr('แก้หมุด / ปักหมุด')}
          </button>
        )}
        {canEdit && edit && !wide && <BusyButton type="button" variant="primary" disabled={busy} onClick={addPin}>{tr('+ เพิ่มจุด')}</BusyButton>}
      </div>

      {err && <NoticeBar tone="bad">{tr('โหลดจุดนำเสนอไม่สำเร็จ')} · {err}</NoticeBar>}
      {!loading && !err && unplaced.length > 0 && (
        <NoticeBar tone="warn">
          {unplaced.length} {tr('จุดยังไม่ได้ปักบนผัง')} ({unplaced.map(p => p.label || p.title).join(' · ')})
          {canEdit ? ` — ${tr('กด "แก้หมุด / ปักหมุด" แล้วกด "ปักบนผัง" ที่จุดนั้น')}` : ` — ${tr('ให้ผู้มีสิทธิ์แก้หมุดเป็นคนปัก')}`}
        </NoticeBar>
      )}
      {placing && <NoticeBar tone="info">{tr('คลิกบนผังตรงที่จะปักหมุด')} · <button type="button" style={btn('var(--muted)')} onClick={() => setPlacing(null)}>{tr('ยกเลิก')}</button></NoticeBar>}

      <div style={{ display: 'grid', gridTemplateColumns: isMobile || wide ? '1fr' : 'minmax(0, 1fr) minmax(300px, 400px)', gap: 12, alignItems: 'start' }}>
        <div style={card}>
          <FactoryMiniMap stateOf={null} height={isMobile ? 320 : wide ? null : 600} bottomReserve={56} overlay={overlay}
            onMapClick={placing ? onMapClick : undefined} />
          <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 6 }}>
            {wide ? tr('โหมดขยายผัง · กด "แสดงแผงตั้งหมุด" เพื่อดูรายละเอียดแต่ละจุด · บอลลูนประสีฟ้า = ทางเลือก')
              : edit && canEdit ? tr('ลากบอลลูนเพื่อย้าย · กดบอลลูน = เลือกจุด') : tr('กดบอลลูน = ดูว่าจุดนั้นโชว์อะไร · บอลลูนประสีฟ้า = ทางเลือก')}
          </div>
        </div>

        {!wide && <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {loading && <div style={{ ...card, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>}
          {!loading && !err && !pins.length && (
            <div style={{ ...card, color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีจุดนำเสนอ')}{canEdit ? ` — ${tr('กด "แก้หมุด / ปักหมุด" แล้ว "+ เพิ่มจุด"')}` : ''}</div>
          )}
          {pins.map((p, i) => {
            const on = p.id === sel;
            const pages = Array.isArray(p.pages) ? p.pages : [];
            return (
              <div key={p.id} onClick={() => setSel(on ? null : p.id)} role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter') setSel(on ? null : p.id); }}
                style={{ ...card, padding: 10, cursor: 'pointer', borderColor: on ? 'var(--amber)' : 'var(--border)', borderStyle: p.is_alt ? 'dashed' : 'solid',
                  background: on ? 'var(--amber-dim)' : 'var(--card)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ minWidth: 26, height: 26, padding: '0 6px', borderRadius: 'var(--r-pill)', flex: 'none', display: 'grid', placeItems: 'center', fontSize: 12, fontWeight: 800, whiteSpace: 'nowrap',
                    border: `1.5px solid ${p.is_alt ? 'var(--blue)' : 'var(--red)'}`, color: 'var(--text)' }}>{p.label || '•'}</span>
                  <span style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', flex: 1 }}>{p.title}</span>
                  {p.minutes != null && <span style={{ fontSize: 12, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{p.minutes} {tr('นาที')}</span>}
                  {/* ↕️ ของกลาง (UI §6.62) — อยู่แถวหัวของจุด (ไม่ปนแถวปุ่มคำสั่งตัวหนังสือที่สูงไม่เท่ากัน)
                      สลับ sort_order ลง DB ⇒ ล็อกทั้งลิสต์ (moving) · คลิกไม่ทะลุไปพับการ์ด (stopPropagation ในตัวปุ่ม) */}
                  {on && edit && canEdit && (
                    <ReorderButtons index={i} total={pins.length} label={p.title} onMove={(d) => runMove(p, d)} disabled={busy || moving} />
                  )}
                </div>
                {p.x == null && <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4 }}>{tr('ยังไม่ได้ปักบนผัง')}</div>}
                {on && !(edit && canEdit) && (
                  <div style={{ marginTop: 6, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {p.note && <div style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.55 }}>{p.note}</div>}
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                      {pages.map((pg, k) => (canAccessPage(pg.to, role)
                        ? <Link key={pg.to + k} to={pg.to} onClick={(e) => e.stopPropagation()}
                            style={{ fontSize: 12, padding: '3px 9px', borderRadius: 'var(--r-sm)', border: '1px solid var(--accent)', color: 'var(--accent)', textDecoration: 'none' }}>
                            {pages.length > 1 ? `${k + 1}. ` : ''}{pg.label} ↗
                          </Link>
                        : <span key={pg.to + k} title={tr('บัญชีนี้ไม่มีสิทธิ์เปิดหน้านี้')}
                            style={{ fontSize: 12, padding: '3px 9px', borderRadius: 'var(--r-sm)', border: '1px solid var(--border2)', color: 'var(--muted)' }}>{pg.label}</span>))}
                      {!pages.length && onGoStep && (
                        <button type="button" style={btn()} onClick={(e) => { e.stopPropagation(); onGoStep('results'); }}>{tr('เปิดขั้น ② ผลลัพธ์ (ตัวเลขสด)')}</button>
                      )}
                    </div>
                  </div>
                )}
                {on && edit && canEdit && draft && (
                  <div onClick={(e) => e.stopPropagation()} style={{ marginTop: 8, display: 'flex', flexDirection: 'column', gap: 6, cursor: 'default' }}>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input style={{ ...inp, width: 64 }} value={draft.label} maxLength={4} placeholder={tr('เลข')} aria-label={tr('เลขบนหมุด')}
                        onChange={e => setDraft(d => ({ ...d, label: e.target.value }))} />
                      <input style={inp} value={draft.title} placeholder={tr('ชื่อจุด')} aria-label={tr('ชื่อจุด')}
                        onChange={e => setDraft(d => ({ ...d, title: e.target.value }))} />
                    </div>
                    <textarea style={{ ...inp, minHeight: 70 }} value={draft.note} placeholder={tr('จะพูด/โชว์อะไรที่จุดนี้')} aria-label={tr('รายละเอียด')}
                      onChange={e => setDraft(d => ({ ...d, note: e.target.value }))} />
                    <textarea style={{ ...inp, minHeight: 54, fontFamily: 'monospace', fontSize: 12 }} value={draft.pagesText} aria-label={tr('จอที่เปิดโชว์')}
                      placeholder={'/daily-report | รายงานผลิตรายวัน'} onChange={e => setDraft(d => ({ ...d, pagesText: e.target.value }))} />
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('จอที่เปิดโชว์ — บรรทัดละ 1 จอ: ที่อยู่หน้า | ชื่อที่แสดง')}</div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                      <input style={{ ...inp, width: 80 }} type="number" min={0} max={240} value={draft.minutes} aria-label={tr('นาที')}
                        onChange={e => setDraft(d => ({ ...d, minutes: e.target.value }))} />
                      <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('นาที')}</span>
                      <label style={{ fontSize: 12, color: 'var(--text2)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <input type="checkbox" checked={draft.is_alt} onChange={e => setDraft(d => ({ ...d, is_alt: e.target.checked }))} />
                        {tr('ทางเลือก (ไม่นับเวลารวม)')}
                      </label>
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      <BusyButton type="button" variant="primary" disabled={busy} onClick={saveDraft}>{tr('บันทึก')}</BusyButton>
                      <button type="button" style={btn()} disabled={busy} onClick={() => setPlacing(p.id)}>{p.x == null ? tr('ปักบนผัง') : tr('ปักใหม่')}</button>
                      {p.x != null && <BusyButton bare type="button" style={btn('var(--muted)')} disabled={busy}
                        onClick={async () => { if (await save(p.id, { x: null, y: null }, tr('ถอนหมุดออกจากผัง'))) toast.success(tr('ถอนหมุดแล้ว')); }}>{tr('ถอนจากผัง')}</BusyButton>}
                      <BusyButton bare type="button" style={btn('var(--red)')} disabled={busy} onClick={removePin}>{tr('ลบ')}</BusyButton>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>}
      </div>
    </div>
  );
}
