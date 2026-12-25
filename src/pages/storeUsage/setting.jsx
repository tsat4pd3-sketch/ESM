/* ══ ⚙️ Store Usage › Setting (06/12 คำสั่ง user "การตั้งค่าระบบ เช่น ปรับ Max Min สิทธิ์ ผู้เบิก") ══
   ส่วน (?sec=):
     items    วัสดุ + รูป       — ทะเบียน su_items · รูปอยู่ bucket `su-public` (su_items.image_path) · อัป/ลบรูป = su:store
     minmax   MAX/MIN ราย CC   — เจ้าหน้าที่ดูแลของ CC (แต่งตั้งที่ส่วน "สมาชิก") + สโตร์ · CC ที่ยังไม่แต่งตั้ง = ผู้มี su:book ที่ CC อยู่ในขอบเขต
     members  สมาชิก           — เจ้าหน้าที่ดูแล / ผู้เบิก (เบิก·จอง) ราย CC (`su_members`) · แต่งตั้งเจ้าหน้าที่ดูแล = su:setting · เจ้าหน้าที่ดูแลของ CC ตั้งผู้เบิกได้
     budget   งบ CC            — su_budgets รายเดือน · su:budget + ขอบเขต CC
   🔒 ด่านจริง = RLS/ฟังก์ชันฝั่ง DB (migration 20261206k_su_members_setting_main.sql) — จอแค่ซ่อนปุ่ม + บอกเหตุผล */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import PersonSelect from '../../components/PersonSelect';
import CostCenterSelect from '../../components/CostCenterSelect';
import ImageCropModal from '../../components/ImageCropModal';
import { cropStd } from '../../utils/imageStd';   // 🖼️ มาตรฐานขนาดรูปกลาง (08/12)
import { AttachImage } from '../../components/ImageLightbox';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts, extOfBlob, withMime } from '../../utils/storageUpload';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fetchAllPages } from '../../utils/fetchByIds';
import { stockStatus, STOCK_STATUS_META } from '../../utils/storeUsage';
import { toneVar } from '../../utils/statusTone';
import { getWorkDate } from '../../utils/workDate';
import { tr } from '../../utils/i18n';
import { card, inp, th, td, num, fmt, muted, mono, Notice as Note } from './suUi';
import BusyButton from '../../components/BusyButton';
import useRowPick from '../../components/RowPick';
import { usePageTools } from '../../components/Page';

export const SU_BUCKET = 'su-public';
export const suImageUrl = (path) => (path ? supabase.storage.from(SU_BUCKET).getPublicUrl(path).data.publicUrl : null);

/* สไตล์/ตัวจัดรูป/แถบแจ้ง = ./suUi.jsx · ป้ายสถานะ = STOCK_STATUS_META (08/12 · ห้ามประกาศซ้ำ) */
const thumb = { width: 44, height: 44, borderRadius: 'var(--r-md)', objectFit: 'cover', border: '1px solid var(--border)' };
const NoImg = () => <div style={{ ...thumb, display: 'grid', placeItems: 'center', fontSize: 11, color: 'var(--muted)', background: 'var(--bg2)' }}>{tr('ไม่มีรูป')}</div>;
const imgCell = { ...td, width: 64, textAlign: 'center' };
const imgBox = { display: 'flex', justifyContent: 'center' };
const MAX_SHOWN = 300;

/* ═════════════ วัสดุ + รูป ═════════════
   รูป 1:1 (ครอปสี่เหลี่ยม 640px webp) · รูปผูกกับ "รายการวัสดุ" (MAT) ⇒ ทุก CC ที่ใช้ MAT เดียวกันเห็นรูปเดียวกันเอง
   06/12 (user "มีแบบเลือกหลายรายการ แล้วอัปรูปได้ไหม เช่น ถุงมือ"): ติ๊กหลายแถว / "เลือกทั้งหมดที่ค้นเจอ" → อัปรูปเดียวใช้ร่วมกัน
   · ไฟล์เดียวหลายแถวชี้ path เดียวกัน ⇒ ลบไฟล์เก่าได้เฉพาะที่ไม่มีแถวอื่นชี้อยู่แล้ว และหลังอัปเดตแถวครบ */
const IMG_CHUNK = 100;
export function ItemsSetting({ isStore, tick, q, onLoaded, viewOnly = false }) {   // `viewOnly` (09/12) = แท็บ Inventory: ดูอย่างเดียว · งานแก้อยู่ ตั้งค่า › วัสดุ + รูป
  const [state, setState] = useState({ rows: null, err: '' });
  const [use, setUse] = useState({ map: null, err: '' });   // item_id → { ccs, onHand } จาก su_cc_items
  const [my, setMy] = useState(0);
  const [sel, setSel] = useState(null);
  const [picked, setPicked] = useState(() => new Set());
  const [target, setTarget] = useState([]);      // id ที่จะได้รูปจากไฟล์ที่กำลังครอป
  const [crop, setCrop] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  useEffect(() => {
    let alive = true;
    fetchAllPages(() => supabase.from('su_items').select('id, mat_no, name, uom, unit_price, location, image_path, is_active')).then(res => {
      if (!alive) return;
      setState({ rows: res.error ? [] : res.rows, err: res.error || '' });
      onLoaded?.(res.error);
    });
    return () => { alive = false; };
  }, [tick, my, onLoaded]);
  // 07/12 (user "ชนิด" ซ้ำทุกแถว — เอาคอลัมน์ที่มีประโยชน์มาแทน): ทะเบียน = รายการวัสดุไม่ซ้ำ (1 แถว = 1 MAT) · การใช้ราย CC อยู่ su_cc_items
  useEffect(() => {
    let alive = true;
    fetchAllPages(() => supabase.from('su_cc_items').select('id, item_id, cost_center, on_hand')).then(res => {
      if (!alive) return;
      if (res.error) { setUse({ map: null, err: String(res.error) }); return; }
      const m = new Map();
      for (const r of res.rows || []) {
        const u = m.get(r.item_id) || { ccs: [], onHand: null };
        u.ccs.push(r.cost_center);
        if (r.on_hand != null && Number.isFinite(Number(r.on_hand))) u.onHand = (u.onHand || 0) + Number(r.on_hand);
        m.set(r.item_id, u);
      }
      setUse({ map: m, err: '' });
    });
    return () => { alive = false; };
  }, [tick]);
  const rows = state.rows || [];
  const n = q.trim().toLowerCase();
  const hit = useMemo(() => (n ? rows.filter(r => `${r.name} ${r.mat_no} ${r.location || ''}`.toLowerCase().includes(n)) : rows)
    .slice().sort((a, b) => String(a.name).localeCompare(String(b.name), 'th')), [rows, n]);
  const shown = hit.slice(0, MAX_SHOWN);
  const withImg = rows.filter(r => r.image_path).length;
  const ccCount = use.map ? new Set([...use.map.values()].flatMap(u => u.ccs)).size : null;
  const noCc = use.map ? rows.filter(r => !use.map.has(r.id)).length : null;
  const cur = sel ? rows.find(r => r.id === sel) : null;
  const pickedRows = rows.filter(r => picked.has(r.id));
  const togglePick = (id) => setPicked(s => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const allShownPicked = shown.length > 0 && shown.every(r => picked.has(r.id));

  /** ลบไฟล์เก่าที่ไม่มีแถวไหนชี้แล้ว (หลังอัปเดตแถวสำเร็จเท่านั้น) */
  const dropOrphans = async (ids, oldPaths) => {
    const idSet = new Set(ids);
    const still = new Set(rows.filter(r => !idSet.has(r.id) && r.image_path).map(r => r.image_path));
    const orphan = [...new Set(oldPaths)].filter(p => p && !still.has(p));
    if (orphan.length) await supabase.storage.from(SU_BUCKET).remove(orphan);
  };
  /** เขียน image_path ให้หลายแถว (ทีละก้อน) · คืนจำนวนแถวที่อัปเดตได้จริง */
  const setPathFor = async (ids, path, label) => {
    let done = 0;
    for (let i = 0; i < ids.length; i += IMG_CHUNK) {
      const part = ids.slice(i, i + IMG_CHUNK);
      const res = await supabase.from('su_items').update({ image_path: path }).in('id', part).select('id');
      if (!checkWriteRows(res, label)) return done;
      done += (res.data || []).length;
    }
    return done;
  };

  const startUpload = (ids) => { setTarget(ids); fileRef.current?.click(); };
  const upload = async (file) => {
    const ids = target.filter(id => rows.some(r => r.id === id));
    if (!ids.length || !file) return;
    const first = rows.find(r => r.id === ids[0]);
    setBusy(true);
    const path = `items/${first.mat_no}-${Date.now()}.${extOfBlob(file, 'webp')}`;   // นามสกุลจากชนิดจริง (23/12)
    const up = await supabase.storage.from(SU_BUCKET).upload(path, withMime(file, path), uploadOpts());
    if (up.error) { setBusy(false); toast.error(`${tr('อัปโหลดรูปไม่สำเร็จ')}: ${up.error.message}`); return; }
    const oldPaths = rows.filter(r => ids.includes(r.id)).map(r => r.image_path);
    const done = await setPathFor(ids, path, tr('บันทึกรูปวัสดุ'));
    setBusy(false);
    if (done === ids.length) {
      await dropOrphans(ids, oldPaths);
      toast.success(ids.length === 1 ? `${tr('บันทึกรูป')} ${first.name} ${tr('แล้ว')}` : `${tr('บันทึกรูปให้')} ${ids.length} ${tr('รายการแล้ว')}`);
      setPicked(new Set());
    } else if (done > 0) {
      toast.error(`${tr('บันทึกรูปได้')} ${done} ${tr('จาก')} ${ids.length} ${tr('รายการ — ที่เหลือลองใหม่')}`);
    }
    setTarget([]);
    setMy(x => x + 1);
  };
  const removeImg = async (ids) => {
    const list = rows.filter(r => ids.includes(r.id) && r.image_path);
    if (!list.length) return;
    if (!await askConfirm({ title: tr('ลบรูปวัสดุ'), message: list.length === 1 ? `${list[0].name} (MAT ${list[0].mat_no})` : `${list.length} ${tr('รายการ')}`, okLabel: tr('ลบรูป'), danger: true })) return;
    setBusy(true);
    const lid = list.map(r => r.id);
    const done = await setPathFor(lid, null, tr('ลบรูปวัสดุ'));
    setBusy(false);
    if (done === lid.length) {
      await dropOrphans(lid, list.map(r => r.image_path));
      toast.success(`${tr('ลบรูปแล้ว')} ${lid.length} ${tr('รายการ')}`);
      setPicked(new Set());
    }
    setMy(x => x + 1);
  };

  const loading = state.rows === null;
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {state.err && <Note tone="bad">{tr('โหลดทะเบียนวัสดุไม่สำเร็จ:')} {state.err}</Note>}
      {use.err && <Note tone="bad">{tr('โหลดการใช้ราย CC ไม่สำเร็จ — คอลัมน์ "ใช้ใน CC / คงเหลือรวม" ขึ้น ?:')} {use.err}</Note>}
      {!isStore && <Note>{viewOnly ? tr('ดูอย่างเดียว — เพิ่ม/เปลี่ยน/ลบรูปวัสดุ และตั้ง MAX/MIN ที่แท็บ ตั้งค่า') : tr('ดูอย่างเดียว — อัป/ลบรูปวัสดุได้เฉพาะสโตร์ (สิทธิ์ su:store)')}</Note>}
      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const f = await acceptImageFile(p); if (f) setCrop(f); else setTarget([]); }} />
      {crop && (
        <ImageCropModal file={crop} {...cropStd('item')} webp allowGif={false}
          title={target.length > 1 ? `${tr('จัดรูปให้อยู่ในกรอบ 1:1 — ใช้กับ')} ${target.length} ${tr('รายการ')}` : tr('จัดรูปวัสดุให้อยู่ในกรอบ 1:1')}
          onCancel={() => { setCrop(null); setTarget([]); }} onConfirm={(f) => { setCrop(null); if (f) upload(f); else setTarget([]); }} />
      )}
      {isStore && (
        <div style={{ ...card, padding: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 13 }}>{tr('เลือกแล้ว')} {picked.size} {tr('รายการ')}</b>
          <button className="pg-btn primary" disabled={busy || !picked.size} onClick={() => startUpload([...picked])}>{tr('อัปรูปให้ที่เลือก (1:1)')}</button>
          <BusyButton disabled={busy || !pickedRows.some(r => r.image_path)} onClick={() => removeImg([...picked])}>{tr('ลบรูปที่เลือก')}</BusyButton>
          <button className="pg-btn" disabled={busy || !hit.length} onClick={() => setPicked(s => new Set([...s, ...hit.map(r => r.id)]))}>
            {n ? `${tr('เลือกทั้งหมดที่ค้นเจอ')} (${hit.length})` : tr('เลือกทั้งหมด')}
          </button>
          {picked.size > 0 && <button className="pg-btn" disabled={busy} onClick={() => setPicked(new Set())}>{tr('ล้างที่เลือก')}</button>}
          <span style={muted}>{tr('เช่น ค้นคำว่า "ถุงมือ" ด้วยปุ่ม → เลือกทั้งหมดที่ค้นเจอ → อัปรูปครั้งเดียว · รูปผูกกับรายการวัสดุ ทุก CC ที่ใช้รายการนั้นเห็นรูปเดียวกัน')}</span>
        </div>
      )}
      {cur && (
        <div style={{ ...card, padding: 12, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          {cur.image_path ? <AttachImage url={suImageUrl(cur.image_path)} title={cur.name} alt={cur.name} maxHeight={140} lazy={false} /> : <div style={{ ...thumb, width: 140, height: 140, display: 'grid', placeItems: 'center', ...muted }}>{tr('ไม่มีรูป')}</div>}
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={{ fontWeight: 800 }}>{cur.name}</div>
            <div style={muted}><span style={{ ...mono }}>MAT {cur.mat_no}</span> · {cur.uom} · {tr('ราคา')} {fmt(cur.unit_price)}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isStore && <button className="pg-btn primary" disabled={busy} onClick={() => startUpload([cur.id])}>{cur.image_path ? tr('เปลี่ยนรูป') : tr('เพิ่มรูป')}</button>}
              {isStore && cur.image_path && <BusyButton disabled={busy} onClick={() => removeImg([cur.id])}>{tr('ลบรูป')}</BusyButton>}
              <button className="pg-btn" onClick={() => setSel(null)}>{tr('ปิด')}</button>
            </div>
          </div>
        </div>
      )}
      <div style={muted}>
        {loading ? tr('กำลังโหลด…') : `${hit.length} ${tr('รายการวัสดุ (ไม่ซ้ำ · 1 แถว = 1 MAT)')}${ccCount != null ? ` · ${tr('ใช้อยู่ใน')} ${ccCount} Cost Center${noCc ? ` · ${tr('ยังไม่ผูก CC')} ${noCc}` : ''}` : ''} · ${tr('มีรูปแล้ว')} ${withImg}${hit.length > MAX_SHOWN ? ` · ${tr('แสดง')} ${MAX_SHOWN} ${tr('แรก — ใช้ปุ่มค้นหา เพื่อหาที่เหลือ')}` : ''}`}
        {isStore ? ` · ${tr('ติ๊กช่องหน้าแถวเพื่อเลือกหลายรายการ · กดแถวเพื่อดู/เปลี่ยนรูปทีละรายการ')}` : ''}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            {isStore && (
              <th style={{ ...th, width: 36 }}>
                <input type="checkbox" checked={allShownPicked} aria-label={tr('เลือกทุกแถวที่แสดง')}
                  onChange={() => setPicked(s => { const x = new Set(s); shown.forEach(r => (allShownPicked ? x.delete(r.id) : x.add(r.id))); return x; })} />
              </th>
            )}
            <th style={{ ...th, textAlign: 'center' }}>{tr('รูป')}</th><th style={th}>{tr('วัสดุ')}</th><th style={th}>{tr('หน่วย')}</th>
            <th style={{ ...th, textAlign: 'right' }}>{tr('ราคา/หน่วย')}</th>
            <th style={{ ...th, textAlign: 'right' }} title={tr('จำนวน Cost Center ที่มีรายการนี้ในทะเบียน MAX/MIN')}>{tr('ใช้ใน CC')}</th>
            <th style={{ ...th, textAlign: 'right' }} title={tr('ยอดคงเหลือรวมทุก CC (ตามทะเบียน MAX/MIN)')}>{tr('คงเหลือรวม')}</th>
          </tr></thead>
          <tbody>{shown.map(r => (
            <tr key={r.id} onClick={() => setSel(r.id)} aria-selected={sel === r.id}
              style={{ cursor: 'pointer', background: sel === r.id ? 'var(--accent-dim)' : picked.has(r.id) ? 'var(--bg2)' : undefined }}>
              {isStore && (
                <td style={td} onClick={(e) => e.stopPropagation()}>
                  <input type="checkbox" checked={picked.has(r.id)} onChange={() => togglePick(r.id)} aria-label={`${tr('เลือก')} ${r.name}`} />
                </td>
              )}
              <td style={imgCell}><div style={imgBox}>{r.image_path ? <img src={suImageUrl(r.image_path)} alt={r.name} loading="lazy" style={thumb} /> : <NoImg />}</div></td>
              <td style={td}><div style={{ fontWeight: 600 }}>{r.name}</div><div style={{ ...muted, fontSize: 11, ...mono }}>MAT {r.mat_no}{r.location ? ` · ${tr('ที่เก็บ')} ${r.location}` : ''}</div></td>
              <td style={td}>{r.uom}</td>
              <td style={num}>{r.unit_price == null ? <span style={{ color: toneVar('warn') }}>{tr('ยังไม่มีราคา')}</span> : fmt(r.unit_price)}</td>
              {(() => {
                if (!use.map) return <><td style={{ ...num, color: 'var(--muted)' }}>{use.err ? '?' : '…'}</td><td style={{ ...num, color: 'var(--muted)' }}>{use.err ? '?' : '…'}</td></>;
                const u = use.map.get(r.id);
                return <>
                  <td style={num} title={u ? u.ccs.join(', ') : ''}>{u ? u.ccs.length : <span style={{ color: toneVar('warn') }}>{tr('ยังไม่ผูก')}</span>}</td>
                  <td style={num}>{u?.onHand == null ? '—' : `${fmt(u.onHand)} ${r.uom || ''}`}</td>
                </>;
              })()}
            </tr>))}</tbody>
        </table>
      </div>
    </div>
  );
}

/* ═════════════ MAX/MIN (06/12 รอบ 3 · user ส่งรูปชีต ms_usage "ตารางต้องจัดแบบนี้ จัดแบบ costcenter ไม่ได้งง") ═════════════
   ไม่ต้องเลือก CC ก่อน — 1 แถว = CC × รายการ เรียงตาม Cost Center แล้วชื่อรายการ · คอลัมน์ตามชีต: section · costcenter · material ·
   รายละเอียด · หน่วย · ราคา · MIN · คงเหลือ · MAX · สถานะ · เลือก CC ด้านบน = กรองเหลือ CC นั้น
   สิทธิ์ตัดสินรายแถว (CC ของแถว) — `canRow(cc)` จากหน้าแม่ ตรรกะเดียวกับ su_can_minmax() */
const MM_SHOWN = 300;
export function MinMaxSetting({ cc, canRow, tick, q, onLoaded }) {
  const [state, setState] = useState({ key: null, rows: [], err: '', truncated: false });
  const [my, setMy] = useState(0);
  const [edit, setEdit] = useState({});        // id → { max, min }
  const [busy, setBusy] = useState(false);
  const key = cc || '*';
  useEffect(() => {
    let alive = true;
    fetchAllPages(() => {
      let qy = supabase.from('su_cc_items').select('id, cost_center, dept_label, item_id, max_qty, min_qty, on_hand, su_items(mat_no, name, uom, unit_price)');
      if (cc) qy = qy.eq('cost_center', cc);
      return qy;
    }).then(res => {
      if (!alive) return;
      setState({ key, rows: res.error ? [] : res.rows, err: res.error || '', truncated: !!res.truncated });
      setEdit({});
      onLoaded?.(res.error);
    });
    return () => { alive = false; };
  }, [key, cc, tick, my, onLoaded]);
  const loading = state.key !== key;
  const n = q.trim().toLowerCase();
  const all = useMemo(() => (loading ? [] : state.rows)
    .filter(r => !n || `${r.su_items?.name} ${r.su_items?.mat_no} ${r.cost_center} ${r.dept_label || ''}`.toLowerCase().includes(n))
    .sort((a, b) => String(a.cost_center).localeCompare(String(b.cost_center)) || String(a.su_items?.name || '').localeCompare(String(b.su_items?.name || ''), 'th')),
  [state.rows, loading, n]);
  const rows = all.slice(0, MM_SHOWN);
  const dirty = Object.keys(edit);
  const anyEdit = rows.some(r => canRow(r.cost_center));

  const save = async () => {
    const bad = [];
    const jobs = dirty.map(id => {
      const r = state.rows.find(x => x.id === id);
      const e = edit[id];
      const mx = e.max === '' ? null : Number(e.max), mn = e.min === '' ? null : Number(e.min);
      if ((mx != null && (!Number.isFinite(mx) || mx < 0)) || (mn != null && (!Number.isFinite(mn) || mn < 0)) || (mx != null && mn != null && mn > mx)) bad.push(`${r?.su_items?.mat_no} · CC ${r?.cost_center}`);
      return { id, mx, mn };
    });
    if (bad.length) { toast.error(`${tr('MAX/MIN ไม่ถูกต้อง (ต้องเป็นตัวเลขไม่ติดลบ · MIN ไม่เกิน MAX):')} ${bad.join(', ')}`); return; }
    setBusy(true);
    let ok = 0;
    for (const j of jobs) {
      const res = await supabase.from('su_cc_items').update({ max_qty: j.mx, min_qty: j.mn }).eq('id', j.id).select('id');
      if (!checkWriteRows(res, tr('บันทึก MAX/MIN'))) break;
      ok += 1;
    }
    setBusy(false);
    if (ok) toast.success(`${tr('บันทึก MAX/MIN แล้ว')} ${ok} ${tr('รายการ')}`);
    setMy(x => x + 1);
  };

  const val = (r, k) => (edit[r.id] ? edit[r.id][k] : (r[k === 'max' ? 'max_qty' : 'min_qty'] ?? ''));
  const setVal = (r, k, v) => setEdit(m => ({ ...m, [r.id]: { max: val(r, 'max'), min: val(r, 'min'), ...m[r.id], [k]: v } }));
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {state.err && <Note tone="bad">{tr('โหลดรายการไม่สำเร็จ:')} {state.err}</Note>}
      {state.truncated && <Note tone="warn">{tr('ข้อมูลเยอะเกินเพดานการโหลด — เลือก Cost Center ด้านบนเพื่อดูให้ครบ')}</Note>}
      {!loading && !anyEdit && rows.length > 0 && <Note>{tr('ดูอย่างเดียว — แก้ MAX/MIN ได้: สโตร์ · เจ้าหน้าที่ดูแลของ CC (ตั้งค่า › สมาชิก) · CC ที่ยังไม่แต่งตั้งเจ้าหน้าที่ดูแล = ผู้มีสิทธิ์ su:book ที่ CC อยู่ในขอบเขต')}</Note>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={muted}>
          {loading ? tr('กำลังโหลด…') : `${all.length} ${tr('แถว (CC × รายการ)')}${all.length > MM_SHOWN ? ` · ${tr('แสดง')} ${MM_SHOWN} ${tr('แรก — ค้นด้วย (ชื่อ / MAT / CC) หรือเลือก CC')}` : ''}`}
          {dirty.length ? ` · ${tr('แก้ค้าง')} ${dirty.length}` : ''}
        </span>
        {anyEdit && <BusyButton variant="primary" disabled={busy || !dirty.length} onClick={save}>{tr('บันทึก MAX/MIN')}</BusyButton>}
        {dirty.length > 0 && <button className="pg-btn" disabled={busy} onClick={() => setEdit({})}>{tr('ยกเลิกที่แก้')}</button>}
      </div>
      <div style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={th}>Section</th><th style={th}>Cost Center</th><th style={th}>Material</th><th style={th}>{tr('รายละเอียด')}</th>
            <th style={th}>{tr('หน่วย')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('ราคา')}</th>
            <th style={{ ...th, textAlign: 'right' }}>MIN</th><th style={{ ...th, textAlign: 'right' }}>{tr('คงเหลือ')}</th>
            <th style={{ ...th, textAlign: 'right' }}>MAX</th><th style={th}>{tr('สถานะ')}</th>
          </tr></thead>
          <tbody>{rows.map((r, i) => {
            const newCc = i === 0 || rows[i - 1].cost_center !== r.cost_center;
            const can = canRow(r.cost_center);
            const mx = val(r, 'max'), mn = val(r, 'min');
            const st = stockStatus({ onHand: r.on_hand, max: mx === '' ? null : Number(mx), min: mn === '' ? null : Number(mn) });
            const cell = newCc ? { ...td, borderTop: '2px solid var(--border2)' } : td;
            return (
              <tr key={r.id} style={{ background: edit[r.id] ? 'var(--amber-dim)' : undefined }}>
                <td style={{ ...cell, ...muted }}>{r.dept_label || '—'}</td>
                <td style={{ ...cell, fontWeight: 600, ...mono }}>{r.cost_center}</td>
                <td style={{ ...cell, ...mono }}>{r.su_items?.mat_no || '—'}</td>
                <td style={cell}>{r.su_items?.name || '—'}</td>
                <td style={cell}>{r.su_items?.uom || '—'}</td>
                <td style={{ ...num, ...(newCc ? { borderTop: '2px solid var(--border2)' } : null) }}>{r.su_items?.unit_price == null ? '—' : fmt(r.su_items.unit_price)}</td>
                <td style={{ ...num, ...(newCc ? { borderTop: '2px solid var(--border2)' } : null) }}>{can ? <input style={{ ...inp, width: 72, textAlign: 'right' }} type="number" min="0" value={mn} onChange={e => setVal(r, 'min', e.target.value)} aria-label="MIN" /> : fmt(r.min_qty)}</td>
                <td style={{ ...num, ...(newCc ? { borderTop: '2px solid var(--border2)' } : null) }}>{fmt(r.on_hand)}</td>
                <td style={{ ...num, ...(newCc ? { borderTop: '2px solid var(--border2)' } : null) }}>{can ? <input style={{ ...inp, width: 72, textAlign: 'right' }} type="number" min="0" value={mx} onChange={e => setVal(r, 'max', e.target.value)} aria-label="MAX" /> : fmt(r.max_qty)}</td>
                <td style={{ ...cell, ...muted }}>{st ? `${STOCK_STATUS_META[st].file} · ${tr(STOCK_STATUS_META[st].label)}` : '—'}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

/* ═════════════ สมาชิก — เจ้าหน้าที่ดูแล · ผู้เบิก (06/12 · 09/12 รอบ 2) ═════════════
   09/12 user: "usage จะต้องเพิ่ม เจ้าหน้าที่ดูแล, สมาชิก ผู้เบิก · รายการสมาชิกผู้เบิกอาจตั้งสิทธิ์ให้ เบิก จอง หลาย Costcenter ได้"
   เคาะ: "เจ้าหน้าที่ดูแล" = ชื่อใหม่ของ Admin งาน (ค่าในฐาน `role='admin'` เดิม) · ผู้เบิกแยกติ๊ก เบิก/จอง ราย CC
         (`can_request`/`can_book` · ด่านจริง `su_can_request`/`su_can_book`) · เพิ่มหลาย CC ทีเดียว = หลายแถว
   ตั้งได้: su:setting ทุกสิทธิ์ทุก CC · เจ้าหน้าที่ดูแลของ CC ตั้ง "ผู้เบิก" ของ CC ตัวเองได้ (ด่าน RLS su_members_*)
   มุมมอง: ตาม CC (เดิม) · ตามคน (คนนี้ถือ CC ไหนบ้าง) */
const ROLE_ADMIN = 'admin';
const isCcAdminRow = (r) => r.role === ROLE_ADMIN;
const ROLE_META = {
  requester: { label: 'ผู้เบิก', hint: 'ติ๊ก เบิก (ตะกร้า/ใบขอเบิก) และ/หรือ จอง (ใบจองรายเดือน) ของ CC ที่เลือก' },
  admin: { label: 'เจ้าหน้าที่ดูแล', hint: 'ดูแล CC นั้น: แก้ MAX/MIN + ตั้งรายชื่อผู้เบิก + เบิก/จองได้' },
};
const chip = { display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 4px 2px 9px', borderRadius: 'var(--r-pill)', background: 'var(--bg3)', border: '1px solid var(--border)', fontSize: 12, fontWeight: 600 };
const chipX = { border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', padding: '0 4px', fontSize: 13, lineHeight: 1 };
/** ป้ายสิทธิ์ของแถว — เจ้าหน้าที่ดูแล = ป้ายเดียว · ผู้เบิก = เบิก / จอง ตามที่ติ๊ก */
const rightsText = (r) => (isCcAdminRow(r) ? tr('เบิก + จอง (ในฐานะผู้ดูแล)')
  : [r.can_request !== false && tr('เบิก'), r.can_book !== false && tr('จอง')].filter(Boolean).join(' · ') || tr('ไม่มีสิทธิ์ (ติ๊กอย่างน้อย 1)'));

export function MembersSetting({ cc, all, canSetting, uid, onChanged }) {
  const [form, setForm] = useState({ ccs: cc ? [cc] : [], person: null, mk: 'requester', req: true, book: true });
  const [pick, setPick] = useState('');
  const [view, setView] = useState('cc');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (cc) setForm(f => (f.ccs.includes(cc) ? f : { ...f, ccs: [...f.ccs, cc] })); }, [cc]);
  const rows = all.rows;
  const adminOf = (c) => !!uid && rows.some(r => r.cost_center === c && isCcAdminRow(r) && r.user_id === uid);
  const canSet = (c, mk) => canSetting || (mk === 'requester' && adminOf(c));
  const canAddAny = canSetting || rows.some(r => isCcAdminRow(r) && r.user_id === uid);
  const shown = rows.filter(r => !cc || r.cost_center === cc)
    .sort((a, b) => String(a.cost_center).localeCompare(String(b.cost_center), 'en', { numeric: true }) || (a.role === b.role ? 0 : isCcAdminRow(a) ? -1 : 1)
      || String(a.profiles?.full_name || '').localeCompare(String(b.profiles?.full_name || ''), 'th'));
  const people = useMemo(() => {
    const m = new Map();
    for (const r of shown) {
      const p = m.get(r.user_id) || { uid: r.user_id, name: r.profiles?.full_name || '', section: r.profiles?.section || '', rows: [] };
      p.rows.push(r); m.set(r.user_id, p);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, 'th'));
  }, [shown]);
  const ccsWithReq = new Set(rows.filter(r => r.role === 'requester').map(r => r.cost_center));

  const addCc = (code) => { const c = String(code || '').trim(); if (c) setForm(f => (f.ccs.includes(c) ? f : { ...f, ccs: [...f.ccs, c] })); setPick(''); };
  const add = async () => {
    const p = form.person, mk = form.mk;
    if (!form.ccs.length) { toast.error(tr('เลือก Cost Center อย่างน้อย 1 รหัส')); return; }
    if (!p?.uid) { toast.error(tr('เลือกชื่อจากทะเบียนผู้ใช้ก่อน (ต้องมีบัญชีเข้าระบบ)')); return; }
    if (mk === 'requester' && !form.req && !form.book) { toast.error(tr('ติ๊ก เบิก หรือ จอง อย่างน้อย 1 อย่าง')); return; }
    const denied = form.ccs.filter(c => !canSet(c, mk));
    if (denied.length) { toast.error(mk === 'admin' ? tr('แต่งตั้งเจ้าหน้าที่ดูแลได้เฉพาะผู้มีสิทธิ์ su:setting') : `${tr('คุณไม่ใช่เจ้าหน้าที่ดูแลของ CC')} ${denied.join(', ')}`); return; }
    const already = form.ccs.filter(c => rows.some(r => r.cost_center === c && r.role === mk && r.user_id === p.uid));
    const todo = form.ccs.filter(c => !already.includes(c));
    if (!todo.length) { toast.error(`${p.name} ${tr('มีสิทธิ์นี้ครบทุก CC ที่เลือกแล้ว — แก้ติ๊กในตารางแทน')}`); return; }
    const firstReq = mk === 'requester' ? todo.filter(c => !ccsWithReq.has(c)) : [];
    if (!await askConfirm({
      title: `${tr('เพิ่ม')} ${p.name} ${tr('เป็น')} ${tr(ROLE_META[mk].label)} · ${todo.length} CC`,
      message: [
        `CC: ${todo.join(', ')}`,
        mk === 'requester' ? `${tr('สิทธิ์')}: ${rightsText({ role: mk, can_request: form.req, can_book: form.book })}` : tr('ดูแล CC: แก้ MAX/MIN + ตั้งผู้เบิก + เบิก/จอง'),
        already.length ? `${tr('ข้าม (มีอยู่แล้ว)')}: ${already.join(', ')}` : '',
        firstReq.length ? `⚠ ${tr('CC เหล่านี้ยังไม่มีผู้เบิก — หลังบันทึกจะเบิก/จองได้เฉพาะคนในรายชื่อ')}: ${firstReq.join(', ')}` : '',
      ].filter(Boolean).join('\n'),
      okLabel: tr('เพิ่ม'),
    })) return;
    setBusy(true);
    const res = await supabase.from('su_members').insert(todo.map(c => ({ cost_center: c, user_id: p.uid, role: mk,
      ...(mk === 'requester' ? { can_request: form.req, can_book: form.book } : {}) }))).select('id');
    setBusy(false);
    if (!checkWrite(res, tr('เพิ่มรายชื่อ'))) return;
    toast.success(`${tr('เพิ่ม')} ${p.name} ${tr('เป็น')} ${tr(ROLE_META[mk].label)} ${res.data?.length ?? todo.length} CC ${tr('แล้ว')}`);
    setForm(f => ({ ...f, person: null }));
    onChanged();
  };
  const setFlag = async (r, k, v) => {
    const other = k === 'can_request' ? 'can_book' : 'can_request';
    if (!v && r[other] === false) { toast.error(tr('ต้องเหลืออย่างน้อย 1 สิทธิ์ — ถ้าไม่ให้ทั้งคู่ ให้กด เอาออก')); return; }
    setBusy(true);
    const res = await supabase.from('su_members').update({ [k]: v }).eq('id', r.id).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('แก้สิทธิ์ผู้เบิก'))) return;
    onChanged();
  };
  const remove = async (r) => {
    const name = r.profiles?.full_name || r.user_id;
    if (!await askConfirm({ title: `${tr('เอาออกจาก')} ${tr(ROLE_META[r.role]?.label || r.role)}`, message: `${name} · CC ${r.cost_center}`, okLabel: tr('เอาออก'), danger: true })) return;
    setBusy(true);
    const res = await supabase.from('su_members').delete().eq('id', r.id).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('เอาออกจากรายชื่อ'))) return;
    toast.success(`${tr('เอา')} ${name} ${tr('ออกแล้ว')}`);
    onChanged();
  };
  /* มุมมอง "ตาม CC" = 1 แถว 1 สิทธิ์ ⇒ เลือกแถวแล้วกดลบด้านบน (UI §6.75) · "ตามคน" 1 แถวมีหลายสิทธิ์ ⇒ ปุ่มอยู่ที่แต่ละสิทธิ์ */
  const rowPick = useRowPick(view === 'cc' ? shown : []);
  usePageTools(view === 'cc' && canAddAny ? [rowPick.tool('delete', remove, { label: 'เอาออกจากรายชื่อ', disabled: busy || (!!rowPick.picked && !canSet(rowPick.picked.cost_center, rowPick.picked.role)), why: 'คุณไม่มีสิทธิ์แก้รายชื่อของ CC นี้' })].filter(Boolean) : null);
  const flagBoxes = (r) => {
    if (isCcAdminRow(r)) return <span style={muted}>{rightsText(r)}</span>;
    const ok = canSet(r.cost_center, r.role);
    return (
      <span style={{ display: 'inline-flex', gap: 12 }}>
        {[['can_request', 'เบิก'], ['can_book', 'จอง']].map(([k, l]) => (
          <label key={k} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 13 }}>
            <input type="checkbox" checked={r[k] !== false} disabled={!ok || busy} onChange={e => setFlag(r, k, e.target.checked)} />{tr(l)}
          </label>))}
      </span>
    );
  };
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {all.err && <Note tone="bad">{tr('อ่านรายชื่อไม่สำเร็จ:')} {all.err}</Note>}
      <Note tone="info">{tr('CC ที่ยังไม่มีผู้เบิกในรายชื่อ = ทุกคนที่มีสิทธิ์ su:book และ CC อยู่ในขอบเขต เบิก/จองได้ (ตามเดิม) · เพิ่มผู้เบิกคนแรกของ CC = เริ่มจำกัดเฉพาะคนในรายชื่อ (ผู้เบิก + เจ้าหน้าที่ดูแล) · ผู้เบิกแยกติ๊กได้ว่า เบิก / จอง')}</Note>
      {canAddAny ? (
        <div style={{ ...card, padding: 12, display: 'grid', gap: 10 }}>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="filter-label">{tr('ชื่อ')}</span>
            <div style={{ minWidth: 260, flex: '0 1 320px' }}>
              <PersonSelect source="profiles" allowFree={false} value={form.person?.name || ''} onChange={(p) => setForm(f => ({ ...f, person: p?.uid ? p : null }))} />
            </div>
            <span className="filter-label">{tr('บทบาท')}</span>
            <select style={{ width: 'auto' }} value={form.mk} onChange={e => setForm(f => ({ ...f, mk: e.target.value }))} aria-label={tr('บทบาท')}>
              {Object.entries(ROLE_META).map(([k, m]) => <option key={k} value={k} disabled={k === 'admin' && !canSetting}>{tr(m.label)}</option>)}
            </select>
            {form.mk === 'requester' && [['req', 'เบิก'], ['book', 'จอง']].map(([k, l]) => (
              <label key={k} style={{ display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 13 }}>
                <input type="checkbox" checked={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.checked }))} />{tr(l)}
              </label>))}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <span className="filter-label">{tr('Cost Center')}</span>
            <div style={{ minWidth: 240 }}><CostCenterSelect value={pick} onChange={({ code }) => addCc(code)} placeholder={tr('เพิ่ม CC — เลือกได้หลายรหัส')} /></div>
            {form.ccs.map(c => (
              <span key={c} style={chip}>{c}<button type="button" style={chipX} onClick={() => setForm(f => ({ ...f, ccs: f.ccs.filter(x => x !== c) }))} aria-label={`${tr('เอาออก')} ${c}`}>✕</button></span>))}
            {!form.ccs.length && <span style={muted}>{tr('ยังไม่ได้เลือก CC')}</span>}
            <span style={{ flex: 1 }} />
            <BusyButton variant="primary" disabled={busy || !form.ccs.length || !form.person?.uid} onClick={add}>
              {form.ccs.length > 1 ? `${tr('เพิ่ม')} ${form.ccs.length} CC` : tr('เพิ่ม')}</BusyButton>
          </div>
          <span style={muted}>{tr(ROLE_META[form.mk].hint)}</span>
        </div>
      ) : <Note>{tr('ดูอย่างเดียว — แต่งตั้งเจ้าหน้าที่ดูแลได้เฉพาะผู้มีสิทธิ์ su:setting · เจ้าหน้าที่ดูแลของ CC ตั้งผู้เบิกของ CC ตัวเองได้')}</Note>}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={muted}>{all.loading ? tr('กำลังโหลด…') : `${shown.length} ${tr('สิทธิ์')} · ${people.length} ${tr('คน')}${cc ? ` · CC ${cc}` : ` · ${tr('ทุก Cost Center')}`}`}</span>
        <span style={{ flex: 1 }} />
        <span className="seg" role="group" aria-label={tr('มุมมอง')} style={{ display: 'inline-flex', gap: 4 }}>
          {[['cc', 'ตาม CC'], ['person', 'ตามคน']].map(([k, l]) => (
            <button key={k} type="button" className={`pg-btn sm${view === k ? ' primary' : ''}`} aria-pressed={view === k} onClick={() => setView(k)}>{tr(l)}</button>))}
        </span>
      </div>
      {!all.loading && !shown.length ? <div style={muted}>{cc ? tr('CC นี้ยังไม่ตั้งรายชื่อ') : tr('ยังไม่มีรายชื่อเลย')}</div> : view === 'cc' ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Cost Center</th><th style={th}>{tr('บทบาท')}</th><th style={th}>{tr('ชื่อ')}</th><th style={th}>{tr('สิทธิ์')}</th><th style={th}>{tr('ส่วนงาน')}</th>{!rowPick.on && <th style={th} />}</tr></thead>
            <tbody>{shown.map(r => (
              <tr key={r.id} {...rowPick.row(r)}>
                <td style={{ ...td, fontWeight: 600 }}>{r.cost_center}</td>
                <td style={{ ...td, fontWeight: 700, color: isCcAdminRow(r) ? 'var(--accent)' : 'var(--text)' }}>{tr(ROLE_META[r.role]?.label || r.role)}</td>
                <td style={td}>{r.profiles?.full_name || <span style={muted}>{tr('ไม่พบชื่อในทะเบียน')}</span>}</td>
                <td style={td}>{flagBoxes(r)}</td>
                <td style={td}>{r.profiles?.section || '—'}</td>
                {!rowPick.on && <td style={{ ...td, textAlign: 'right' }}>{canSet(r.cost_center, r.role) && <BusyButton disabled={busy} onClick={() => remove(r)}>{tr('เอาออก')}</BusyButton>}</td>}
              </tr>))}</tbody>
          </table>
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>{tr('ชื่อ')}</th><th style={th}>{tr('ส่วนงาน')}</th><th style={th}>{tr('Cost Center · บทบาท · สิทธิ์')}</th></tr></thead>
            <tbody>{people.map(p => (
              <tr key={p.uid}>
                <td style={{ ...td, fontWeight: 600, verticalAlign: 'top' }}>{p.name || <span style={muted}>{tr('ไม่พบชื่อในทะเบียน')}</span>}
                  <div style={muted}>{p.rows.length} CC</div></td>
                <td style={{ ...td, verticalAlign: 'top' }}>{p.section || '—'}</td>
                <td style={td}><div style={{ display: 'grid', gap: 6 }}>{p.rows.map(r => (
                  <div key={r.id} style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                    <b style={{ minWidth: 70 }}>{r.cost_center}</b>
                    <span style={{ fontWeight: 700, color: isCcAdminRow(r) ? 'var(--accent)' : 'var(--text2)', minWidth: 110 }}>{tr(ROLE_META[r.role]?.label || r.role)}</span>
                    {flagBoxes(r)}
                    {canSet(r.cost_center, r.role) && <BusyButton size="sm" disabled={busy} onClick={() => remove(r)}>{tr('เอาออก')}</BusyButton>}
                  </div>))}</div></td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ═════════════ งบ CC รายเดือน ═════════════ */
export function BudgetSetting({ cc, canBudget, block, tick, onLoaded }) {
  const [state, setState] = useState({ cc: null, rows: [], err: '' });
  const [my, setMy] = useState(0);
  const [form, setForm] = useState({ month: getWorkDate().slice(0, 7), amount: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!cc) return () => { alive = false; };
    supabase.from('su_budgets').select('cost_center, month, amount').eq('cost_center', cc).order('month', { ascending: false }).limit(120).then(({ data, error }) => {
      if (!alive) return;
      setState({ cc, rows: error ? [] : (data || []), err: error ? error.message : '' });
      onLoaded?.(error?.message);
    });
    return () => { alive = false; };
  }, [cc, tick, my, onLoaded]);
  const editRow = (r) => setForm({ month: r.month, amount: String(r.amount ?? '') });
  const pick = useRowPick(state.cc === cc ? state.rows : [], r => r.month);
  usePageTools(canBudget ? [pick.tool('edit', editRow)].filter(Boolean) : null);
  if (!cc) return <Note>{tr('เลือก Cost Center ด้านบนก่อน')}</Note>;
  const loading = state.cc !== cc;
  const save = async () => {
    const a = Number(form.amount);
    if (!/^\d{4}-\d{2}$/.test(form.month) || form.amount === '' || !Number.isFinite(a) || a < 0) { toast.error(tr('ใส่เดือนและงบ (บาท) ให้ถูกต้องก่อน')); return; }
    setBusy(true);
    const res = await supabase.from('su_budgets').upsert({ cost_center: cc, month: form.month, amount: a }, { onConflict: 'cost_center,month' }).select('cost_center');
    setBusy(false);
    if (!checkWriteRows(res, tr('บันทึกงบ'))) return;
    toast.success(`${tr('บันทึกงบ')} ${form.month} CC ${cc} ${tr('แล้ว')}`);
    setForm(f => ({ ...f, amount: '' }));
    setMy(x => x + 1);
  };
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {state.err && <Note tone="bad">{tr('โหลดงบไม่สำเร็จ:')} {state.err}</Note>}
      {canBudget ? (
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span style={muted}>{tr('เดือน')}</span>
          <input type="month" value={form.month} onChange={e => setForm(f => ({ ...f, month: e.target.value }))} aria-label={tr('เดือน')} />
          <span style={muted}>{tr('งบ (บาท)')}</span>
          <input style={{ ...inp, width: 140 }} type="number" min="0" value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} />
          <BusyButton variant="primary" disabled={busy} onClick={save}>{tr('บันทึกงบ')}</BusyButton>
          <span style={muted}>{tr('เดือนที่มีงบแล้ว = ทับค่าเดิม')}</span>
        </div>
      ) : <Note>{block}</Note>}
      <div style={muted}>{loading ? tr('กำลังโหลด…') : `${state.rows.length} ${tr('เดือน')}`}</div>
      {!loading && !state.rows.length ? <div style={muted}>{tr('ยังไม่มีงบของ CC นี้')}</div> : (
        <table style={{ width: '100%', maxWidth: 520, borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>{tr('เดือน')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('งบ (บาท)')}</th>{!pick.on && <th style={th} />}</tr></thead>
          <tbody>{(loading ? [] : state.rows).map(r => (
            <tr key={r.month} {...pick.row(r, canBudget ? editRow : undefined)}>
              <td style={td}>{r.month}</td><td style={num}>{fmt(r.amount, 0)}</td>
              {!pick.on && <td style={{ ...td, textAlign: 'right' }}>{canBudget && <button className="pg-btn" onClick={() => editRow(r)}>{tr('แก้')}</button>}</td>}
            </tr>))}</tbody>
        </table>
      )}
    </div>
  );
}
