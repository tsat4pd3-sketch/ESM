/* ══ ⚙️ Store Usage › Setting (06/12 คำสั่ง user "การตั้งค่าระบบ เช่น ปรับ Max Min สิทธิ์ ผู้เบิก") ══
   ส่วน (?sec=):
     items    วัสดุ + รูป       — ทะเบียน su_items · รูปอยู่ bucket `su-public` (su_items.image_path) · อัป/ลบรูป = su:store
     minmax   MAX/MIN ราย CC   — Admin ของ CC (แต่งตั้งที่ส่วน "ผู้เบิก") + สโตร์ · CC ที่ยังไม่แต่งตั้ง Admin = su:book + ขอบเขต CC (เดิม)
     members  ผู้เบิก / Admin  — รายชื่อต่อ CC (`su_members`) · แต่งตั้ง Admin = su:setting · Admin ของ CC ตั้งผู้เบิกของ CC ตัวเองได้
     budget   งบ CC            — su_budgets รายเดือน · su:budget + ขอบเขต CC
   🔒 ด่านจริง = RLS/ฟังก์ชันฝั่ง DB (migration 20261206k_su_members_setting_main.sql) — จอแค่ซ่อนปุ่ม + บอกเหตุผล */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import NoticeBar from '../../components/NoticeBar';
import PersonSelect from '../../components/PersonSelect';
import CostCenterSelect from '../../components/CostCenterSelect';
import ImageCropModal from '../../components/ImageCropModal';
import { AttachImage } from '../../components/ImageLightbox';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts } from '../../utils/storageUpload';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fetchAllPages } from '../../utils/fetchByIds';
import { stockStatus } from '../../utils/storeUsage';
import { getWorkDate } from '../../utils/workDate';
import { tr } from '../../utils/i18n';

export const SU_BUCKET = 'su-public';
export const suImageUrl = (path) => (path ? supabase.storage.from(SU_BUCKET).getPublicUrl(path).data.publicUrl : null);

const inp = { padding: '6px 9px', borderRadius: 8, border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 13 };
const th = { textAlign: 'left', padding: '7px 8px', fontSize: 12, color: 'var(--muted)', fontWeight: 800, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const td = { padding: '6px 8px', fontSize: 13, borderBottom: '1px solid var(--border)', verticalAlign: 'middle' };
const num = { ...td, textAlign: 'right', fontVariantNumeric: 'tabular-nums' };
const fmt = (n, d = 2) => (n == null || n === '' || !Number.isFinite(Number(n)) ? '—' : Number(n).toLocaleString('en-US', { maximumFractionDigits: d }));
const muted = { fontSize: 12, color: 'var(--muted)' };
const thumb = { width: 44, height: 44, borderRadius: 8, objectFit: 'cover', border: '1px solid var(--border)' };
const NoImg = () => <div style={{ ...thumb, display: 'grid', placeItems: 'center', fontSize: 11, color: 'var(--muted)', background: 'var(--bg2)' }}>{tr('ไม่มีรูป')}</div>;
const imgCell = { ...td, width: 64, textAlign: 'center' };
const imgBox = { display: 'flex', justifyContent: 'center' };
const MAX_SHOWN = 300;
const ST_LABEL = { over: 'เกิน MAX', short: 'หมด', risk: 'ต่ำกว่า MIN', wait_pr: 'ถึง MIN รอ PR', normal: 'ปกติ' };
const ST_FILE = { over: 'Over', short: 'Short', risk: 'Risk', wait_pr: 'Wait PR', normal: 'Normal' };   // คำในชีตสโตร์ (สูตรเดียวกัน stockStatus)
const Note = ({ tone = 'info', children }) => <NoticeBar tone={tone} style={{ marginBottom: 0 }}>{children}</NoticeBar>;

/* ═════════════ วัสดุ + รูป ═════════════
   รูป 1:1 (ครอปสี่เหลี่ยม 640px webp) · รูปผูกกับ "รายการวัสดุ" (MAT) ⇒ ทุก CC ที่ใช้ MAT เดียวกันเห็นรูปเดียวกันเอง
   06/12 (user "มีแบบเลือกหลายรายการ แล้วอัปรูปได้ไหม เช่น ถุงมือ"): ติ๊กหลายแถว / "เลือกทั้งหมดที่ค้นเจอ" → อัปรูปเดียวใช้ร่วมกัน
   · ไฟล์เดียวหลายแถวชี้ path เดียวกัน ⇒ ลบไฟล์เก่าได้เฉพาะที่ไม่มีแถวอื่นชี้อยู่แล้ว และหลังอัปเดตแถวครบ */
const IMG_CHUNK = 100;
export function ItemsSetting({ isStore, tick, q, onLoaded }) {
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
    const path = `items/${first.mat_no}-${Date.now()}.webp`;
    const up = await supabase.storage.from(SU_BUCKET).upload(path, file, uploadOpts({ contentType: file.type }));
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
      {!isStore && <Note>{tr('ดูอย่างเดียว — อัป/ลบรูปวัสดุได้เฉพาะสโตร์ (สิทธิ์ su:store)')}</Note>}
      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const f = await acceptImageFile(p); if (f) setCrop(f); else setTarget([]); }} />
      {crop && (
        <ImageCropModal file={crop} aspect={1} outputSize={640} webp allowGif={false}
          title={target.length > 1 ? `${tr('จัดรูปให้อยู่ในกรอบ 1:1 — ใช้กับ')} ${target.length} ${tr('รายการ')}` : tr('จัดรูปวัสดุให้อยู่ในกรอบ 1:1')}
          onCancel={() => { setCrop(null); setTarget([]); }} onConfirm={(f) => { setCrop(null); if (f) upload(f); else setTarget([]); }} />
      )}
      {isStore && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <b style={{ fontSize: 13 }}>{tr('เลือกแล้ว')} {picked.size} {tr('รายการ')}</b>
          <button className="pg-btn primary" disabled={busy || !picked.size} onClick={() => startUpload([...picked])}>{tr('อัปรูปให้ที่เลือก (1:1)')}</button>
          <button className="pg-btn" disabled={busy || !pickedRows.some(r => r.image_path)} onClick={() => removeImg([...picked])}>{tr('ลบรูปที่เลือก')}</button>
          <button className="pg-btn" disabled={busy || !hit.length} onClick={() => setPicked(s => new Set([...s, ...hit.map(r => r.id)]))}>
            {n ? `${tr('เลือกทั้งหมดที่ค้นเจอ')} (${hit.length})` : tr('เลือกทั้งหมด')}
          </button>
          {picked.size > 0 && <button className="pg-btn" disabled={busy} onClick={() => setPicked(new Set())}>{tr('ล้างที่เลือก')}</button>}
          <span style={muted}>{tr('เช่น ค้นคำว่า "ถุงมือ" ด้วยปุ่ม 🔍 → เลือกทั้งหมดที่ค้นเจอ → อัปรูปครั้งเดียว · รูปผูกกับรายการวัสดุ ทุก CC ที่ใช้รายการนั้นเห็นรูปเดียวกัน')}</span>
        </div>
      )}
      {cur && (
        <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12, display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          {cur.image_path ? <AttachImage url={suImageUrl(cur.image_path)} title={cur.name} alt={cur.name} maxHeight={140} lazy={false} /> : <div style={{ ...thumb, width: 140, height: 140, display: 'grid', placeItems: 'center', ...muted }}>{tr('ไม่มีรูป')}</div>}
          <div style={{ display: 'grid', gap: 6 }}>
            <div style={{ fontWeight: 800 }}>{cur.name}</div>
            <div style={muted}><span style={{ fontFamily: 'var(--font-mono, monospace)' }}>MAT {cur.mat_no}</span> · {cur.uom} · {tr('ราคา')} {fmt(cur.unit_price)}</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {isStore && <button className="pg-btn primary" disabled={busy} onClick={() => startUpload([cur.id])}>{cur.image_path ? tr('เปลี่ยนรูป') : tr('เพิ่มรูป')}</button>}
              {isStore && cur.image_path && <button className="pg-btn" disabled={busy} onClick={() => removeImg([cur.id])}>{tr('ลบรูป')}</button>}
              <button className="pg-btn" onClick={() => setSel(null)}>{tr('ปิด')}</button>
            </div>
          </div>
        </div>
      )}
      <div style={muted}>
        {loading ? tr('กำลังโหลด…') : `${hit.length} ${tr('รายการวัสดุ (ไม่ซ้ำ · 1 แถว = 1 MAT)')}${ccCount != null ? ` · ${tr('ใช้อยู่ใน')} ${ccCount} Cost Center${noCc ? ` · ${tr('ยังไม่ผูก CC')} ${noCc}` : ''}` : ''} · ${tr('มีรูปแล้ว')} ${withImg}${hit.length > MAX_SHOWN ? ` · ${tr('แสดง')} ${MAX_SHOWN} ${tr('แรก — ใช้ปุ่มค้นหา 🔍 เพื่อหาที่เหลือ')}` : ''}`}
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
              <td style={td}><div style={{ fontWeight: 600 }}>{r.name}</div><div style={{ ...muted, fontSize: 11, fontFamily: 'var(--font-mono, monospace)' }}>MAT {r.mat_no}{r.location ? ` · ${tr('ที่เก็บ')} ${r.location}` : ''}</div></td>
              <td style={td}>{r.uom}</td>
              <td style={num}>{r.unit_price == null ? <span style={{ color: 'var(--amber)' }}>{tr('ยังไม่มีราคา')}</span> : fmt(r.unit_price)}</td>
              {(() => {
                if (!use.map) return <><td style={{ ...num, color: 'var(--muted)' }}>{use.err ? '?' : '…'}</td><td style={{ ...num, color: 'var(--muted)' }}>{use.err ? '?' : '…'}</td></>;
                const u = use.map.get(r.id);
                return <>
                  <td style={num} title={u ? u.ccs.join(', ') : ''}>{u ? u.ccs.length : <span style={{ color: 'var(--amber)' }}>{tr('ยังไม่ผูก')}</span>}</td>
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
      {!loading && !anyEdit && rows.length > 0 && <Note>{tr('ดูอย่างเดียว — แก้ MAX/MIN ได้: สโตร์ · Admin ของ CC (Setting › ผู้เบิก) · CC ที่ยังไม่แต่งตั้ง Admin = ผู้มีสิทธิ์ su:book ที่ CC อยู่ในขอบเขต')}</Note>}
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <span style={muted}>
          {loading ? tr('กำลังโหลด…') : `${all.length} ${tr('แถว (CC × รายการ)')}${all.length > MM_SHOWN ? ` · ${tr('แสดง')} ${MM_SHOWN} ${tr('แรก — ค้นด้วย 🔍 (ชื่อ / MAT / CC) หรือเลือก CC')}` : ''}`}
          {dirty.length ? ` · ${tr('แก้ค้าง')} ${dirty.length}` : ''}
        </span>
        {anyEdit && <button className="pg-btn primary" disabled={busy || !dirty.length} onClick={save}>{tr('บันทึก MAX/MIN')}</button>}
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
                <td style={{ ...cell, fontWeight: 600, fontFamily: 'var(--font-mono, monospace)' }}>{r.cost_center}</td>
                <td style={{ ...cell, fontFamily: 'var(--font-mono, monospace)' }}>{r.su_items?.mat_no || '—'}</td>
                <td style={cell}>{r.su_items?.name || '—'}</td>
                <td style={cell}>{r.su_items?.uom || '—'}</td>
                <td style={{ ...num, ...(newCc ? { borderTop: '2px solid var(--border2)' } : null) }}>{r.su_items?.unit_price == null ? '—' : fmt(r.su_items.unit_price)}</td>
                <td style={{ ...num, ...(newCc ? { borderTop: '2px solid var(--border2)' } : null) }}>{can ? <input style={{ ...inp, width: 72, textAlign: 'right' }} type="number" min="0" value={mn} onChange={e => setVal(r, 'min', e.target.value)} aria-label="MIN" /> : fmt(r.min_qty)}</td>
                <td style={{ ...num, ...(newCc ? { borderTop: '2px solid var(--border2)' } : null) }}>{fmt(r.on_hand)}</td>
                <td style={{ ...num, ...(newCc ? { borderTop: '2px solid var(--border2)' } : null) }}>{can ? <input style={{ ...inp, width: 72, textAlign: 'right' }} type="number" min="0" value={mx} onChange={e => setVal(r, 'max', e.target.value)} aria-label="MAX" /> : fmt(r.max_qty)}</td>
                <td style={{ ...cell, ...muted }}>{st ? `${ST_FILE[st] || st} · ${tr(ST_LABEL[st] || st)}` : '—'}</td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
    </div>
  );
}

/* ═════════════ ผู้เบิก / Admin (06/12 รอบ 2 · user "ผู้เบิก เลือก Costcenter สิทธิ์ผู้เบิก") ═════════════
   ฟอร์มเพิ่ม = เลือก Cost Center · ชื่อ · สิทธิ์ (ผู้เบิก / Admin งาน) · ตาราง = ทุก CC (เลือก CC ด้านบน = กรอง)
   ตั้งได้: su:setting ทุกสิทธิ์ทุก CC · Admin ของ CC ตั้ง "ผู้เบิก" ของ CC ตัวเอง */
/* แถว Admin งานของ CC (คอลัมน์ su_members.role = ชนิดรายชื่อ ไม่ใช่ role ระบบ) */
const ROLE_ADMIN = 'admin';
const isCcAdminRow = (r) => r.role === ROLE_ADMIN;
const ROLE_META = {
  requester: { label: 'ผู้เบิก', hint: 'เปิดใบจอง/ใบขอเบิกของ CC นั้นได้' },
  admin: { label: 'Admin งาน', hint: 'แก้ MAX/MIN ของ CC นั้น + ตั้งรายชื่อผู้เบิก' },
};
export function MembersSetting({ cc, all, canSetting, uid, onChanged }) {
  const [form, setForm] = useState({ cc: cc || '', person: null, mk: 'requester' });
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (cc) setForm(f => ({ ...f, cc })); }, [cc]);
  const rows = all.rows;
  const adminOf = (c) => !!uid && rows.some(r => r.cost_center === c && isCcAdminRow(r) && r.user_id === uid);
  const canSet = (c, mk) => canSetting || (mk === 'requester' && adminOf(c));
  const canAddAny = canSetting || rows.some(r => isCcAdminRow(r) && r.user_id === uid);
  const shown = rows.filter(r => !cc || r.cost_center === cc)
    .sort((a, b) => String(a.cost_center).localeCompare(String(b.cost_center)) || (a.role === b.role ? 0 : isCcAdminRow(a) ? -1 : 1)
      || String(a.profiles?.full_name || '').localeCompare(String(b.profiles?.full_name || ''), 'th'));
  const ccsWithReq = new Set(rows.filter(r => r.role === 'requester').map(r => r.cost_center));

  const add = async () => {
    const c = String(form.cc || '').trim(), p = form.person, mk = form.mk;
    if (!c) { toast.error(tr('เลือก Cost Center ก่อน')); return; }
    if (!p?.uid) { toast.error(tr('เลือกชื่อจากทะเบียนผู้ใช้ก่อน (ต้องมีบัญชีเข้าระบบ)')); return; }
    if (!canSet(c, mk)) { toast.error(mk === 'admin' ? tr('แต่งตั้ง Admin ได้เฉพาะผู้มีสิทธิ์ su:setting') : `${tr('คุณไม่ใช่ Admin ของ CC')} ${c}`); return; }
    if (rows.some(r => r.cost_center === c && r.role === mk && r.user_id === p.uid)) { toast.error(`${p.name} ${tr('มีสิทธิ์นี้ใน CC')} ${c} ${tr('อยู่แล้ว')}`); return; }
    if (mk === 'requester' && !ccsWithReq.has(c) && !await askConfirm({
      title: `${tr('เริ่มจำกัดผู้เบิกของ CC')} ${c}`,
      message: tr('นี่คือผู้เบิกคนแรกของ CC นี้ — หลังบันทึก CC นี้จะเบิกได้เฉพาะคนในรายชื่อ (ผู้เบิก + Admin) เท่านั้น'),
      okLabel: tr('เพิ่มและเริ่มจำกัด'),
    })) return;
    setBusy(true);
    const res = await supabase.from('su_members').insert({ cost_center: c, user_id: p.uid, role: mk }).select('id');
    setBusy(false);
    if (!checkWrite(res, tr('เพิ่มรายชื่อ'))) return;
    toast.success(`${tr('เพิ่ม')} ${p.name} ${tr('เป็น')} ${tr(ROLE_META[mk].label)} CC ${c} ${tr('แล้ว')}`);
    setForm(f => ({ ...f, person: null }));
    onChanged();
  };
  const remove = async (r) => {
    const name = r.profiles?.full_name || r.user_id;
    if (!await askConfirm({ title: `${tr('เอาออกจาก')} ${tr(ROLE_META[r.role].label)}`, message: `${name} · CC ${r.cost_center}`, okLabel: tr('เอาออก'), danger: true })) return;
    setBusy(true);
    const res = await supabase.from('su_members').delete().eq('id', r.id).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('เอาออกจากรายชื่อ'))) return;
    toast.success(`${tr('เอา')} ${name} ${tr('ออกแล้ว')}`);
    onChanged();
  };
  return (
    <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {all.err && <Note tone="bad">{tr('อ่านรายชื่อไม่สำเร็จ:')} {all.err}</Note>}
      <Note tone="info">{tr('CC ที่ยังไม่มีผู้เบิกในรายชื่อ = ทุกคนที่มีสิทธิ์ su:book และ CC อยู่ในขอบเขต เบิกได้ (ตามเดิม) · เพิ่มผู้เบิกคนแรกเมื่อไหร่ CC นั้นเริ่มจำกัดทันที · CC ที่ยังไม่แต่งตั้ง Admin = MAX/MIN แก้ได้ตามเดิม')}</Note>
      {canAddAny ? (
        <div style={{ border: '1px solid var(--border)', borderRadius: 12, padding: 12, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span className="filter-label">{tr('Cost Center')}</span>
          <div style={{ minWidth: 220 }}><CostCenterSelect value={form.cc} onChange={({ code }) => setForm(f => ({ ...f, cc: code || '' }))} placeholder={tr('เลือก Cost Center')} /></div>
          <span className="filter-label">{tr('ชื่อ')}</span>
          <div style={{ minWidth: 260, flex: '0 1 320px' }}>
            <PersonSelect source="profiles" allowFree={false} value={form.person?.name || ''} onChange={(p) => setForm(f => ({ ...f, person: p?.uid ? p : null }))} />
          </div>
          <span className="filter-label">{tr('สิทธิ์')}</span>
          <select style={{ width: 'auto' }} value={form.mk} onChange={e => setForm(f => ({ ...f, mk: e.target.value }))} aria-label={tr('สิทธิ์')}>
            {Object.entries(ROLE_META).map(([k, m]) => <option key={k} value={k} disabled={k === 'admin' && !canSetting}>{tr(m.label)}</option>)}
          </select>
          <button className="pg-btn primary" disabled={busy || !form.cc || !form.person?.uid} onClick={add}>{tr('เพิ่ม')}</button>
          <span style={muted}>{tr(ROLE_META[form.mk].hint)}</span>
        </div>
      ) : <Note>{tr('ดูอย่างเดียว — แต่งตั้ง Admin ได้เฉพาะผู้มีสิทธิ์ su:setting · Admin ของ CC ตั้งผู้เบิกของ CC ตัวเองได้')}</Note>}
      <div style={muted}>{all.loading ? tr('กำลังโหลด…') : `${shown.length} ${tr('รายชื่อ')}${cc ? ` · CC ${cc}` : ` · ${tr('ทุก Cost Center')}`}`}</div>
      {!all.loading && !shown.length ? <div style={muted}>{cc ? tr('CC นี้ยังไม่ตั้งรายชื่อ') : tr('ยังไม่มีรายชื่อเลย')}</div> : (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={th}>Cost Center</th><th style={th}>{tr('สิทธิ์')}</th><th style={th}>{tr('ชื่อ')}</th><th style={th}>{tr('ส่วนงาน')}</th><th style={th} /></tr></thead>
            <tbody>{shown.map(r => (
              <tr key={r.id}>
                <td style={{ ...td, fontWeight: 600 }}>{r.cost_center}</td>
                <td style={{ ...td, fontWeight: 700, color: isCcAdminRow(r) ? 'var(--accent)' : 'var(--text)' }}>{tr(ROLE_META[r.role]?.label || r.role)}</td>
                <td style={td}>{r.profiles?.full_name || <span style={muted}>{tr('ไม่พบชื่อในทะเบียน')}</span>}</td>
                <td style={td}>{r.profiles?.section || '—'}</td>
                <td style={{ ...td, textAlign: 'right' }}>{canSet(r.cost_center, r.role) && <button className="pg-btn" disabled={busy} onClick={() => remove(r)}>{tr('เอาออก')}</button>}</td>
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
          <button className="pg-btn primary" disabled={busy} onClick={save}>{tr('บันทึกงบ')}</button>
          <span style={muted}>{tr('เดือนที่มีงบแล้ว = ทับค่าเดิม')}</span>
        </div>
      ) : <Note>{block}</Note>}
      <div style={muted}>{loading ? tr('กำลังโหลด…') : `${state.rows.length} ${tr('เดือน')}`}</div>
      {!loading && !state.rows.length ? <div style={muted}>{tr('ยังไม่มีงบของ CC นี้')}</div> : (
        <table style={{ width: '100%', maxWidth: 520, borderCollapse: 'collapse' }}>
          <thead><tr><th style={th}>{tr('เดือน')}</th><th style={{ ...th, textAlign: 'right' }}>{tr('งบ (บาท)')}</th><th style={th} /></tr></thead>
          <tbody>{(loading ? [] : state.rows).map(r => (
            <tr key={r.month}>
              <td style={td}>{r.month}</td><td style={num}>{fmt(r.amount, 0)}</td>
              <td style={{ ...td, textAlign: 'right' }}>{canBudget && <button className="pg-btn" onClick={() => setForm({ month: r.month, amount: String(r.amount ?? '') })}>{tr('แก้')}</button>}</td>
            </tr>))}</tbody>
        </table>
      )}
    </div>
  );
}
