/* ══ ⚙️ Store Usage › คลัง › วัสดุ + MAX/MIN + งบ (26/12 · ปรับจากแท็บ "ตั้งค่า" เดิม) ══
   · วัสดุ      = ทะเบียน su_items (1 แถว = 1 MAT) เพิ่ม/แก้ในป๊อปอัป · ลบ = ปิดใช้ (`is_active=false`) เปิดคืนได้ · รูปอยู่ bucket `su-public`
   · MAX/MIN    = su_cc_items ราย หน่วยงาน × รายการ แก้ในตาราง · ปุ่มแถวบน: งบเดือน · ผู้ดูแล (ป๊อปอัป)
   หน้าจัดการข้อมูล = ไม่แสดงคงเหลือ/สถานะ (UI §6.73 — ดูที่ ภาพรวม / ปรับสต๊อก)
   🔒 ด่านจริง = RLS ฝั่ง DB — จอแค่ปิดปุ่ม + บอกเหตุผล */
import { useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import ImageCropModal from '../../components/ImageCropModal';
import OpenCloseFilter from '../../components/OpenCloseFilter';
import CostCenterSelect from '../../components/CostCenterSelect';
import { cropStd } from '../../utils/imageStd';   // 🖼️ มาตรฐานขนาดรูปกลาง (08/12)
import { AttachImage } from '../../components/ImageLightbox';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts, extOfBlob, withMime } from '../../utils/storageUpload';
import { checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fetchAllPages } from '../../utils/fetchByIds';
import { getWorkDate } from '../../utils/workDate';
import { tr } from '../../utils/i18n';
import BusyButton from '../../components/BusyButton';
import { inp, td, num, fmt, muted, Notice, ItemLabel, Table, QtyInput, SuBar, Body, Blank, useSuPick, useSuTools, PICK_FIRST } from './suUi';
import Field from '../../components/Field';
import { SU_BUCKET, suImageUrl, ccLabel, hit } from './suData';
import { AddDeptItem } from './itemPick';
import KeepersSetting from './keepers';
import SapImport, { exportStockUsage } from './sap';

const thumb = { width: 40, height: 40, borderRadius: 'var(--r-md)', objectFit: 'cover', border: '1px solid var(--border)' };
const SHOWN = 300;
const limitText = (n) => (n > SHOWN ? `${tr('แสดง')} ${SHOWN} ${tr('จาก')} ${n} ${tr('รายการ — ใช้ช่องค้นหา')}` : `${n} ${tr('รายการ')}`);

/* ═════════════ วัสดุ ═════════════
   รูป 1:1 (ครอปสี่เหลี่ยม 640px webp) ผูกกับ MAT ⇒ ทุกหน่วยงานเห็นรูปเดียวกัน · ติ๊กหลายแถวแล้วใส่รูปเดียวพร้อมกันได้ (เช่น ถุงมือ)
   · ไฟล์เดียวหลายแถวชี้ path เดียวกัน ⇒ ลบไฟล์เก่าได้เฉพาะที่ไม่มีแถวอื่นชี้อยู่แล้ว และหลังอัปเดตแถวครบ */
const IMG_CHUNK = 100;
const EMPTY = { mat_no: '', name: '', uom: 'PC', unit_price: '', pack_qty: '1', location: '', order_rule: '' };
export function ItemsSetting({ lead, isStore, tick, q }) {
  const [state, setState] = useState({ rows: null, err: '' });
  const [my, setMy] = useState(0);
  const [closed, setClosed] = useState(false);
  const [picked, setPicked] = useState(() => new Set());
  const [target, setTarget] = useState([]);      // id ที่จะได้รูปจากไฟล์ที่กำลังครอป
  const [crop, setCrop] = useState(null);
  const [form, setForm] = useState(null);        // { id?, ...EMPTY }
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  useEffect(() => {
    let alive = true;
    fetchAllPages(() => supabase.from('su_items').select('id, mat_no, name, uom, unit_price, pack_qty, location, order_rule, store_qty, image_path, is_active'))
      .then(res => { if (alive) setState({ rows: res.error ? [] : res.rows, err: String(res.error || '') }); });
    return () => { alive = false; };
  }, [tick, my]);
  const rows = useMemo(() => state.rows || [], [state.rows]);
  const list = useMemo(() => rows.filter(r => (r.is_active === false) === closed && hit(q, r.name, r.mat_no, r.location)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'th')), [rows, closed, q]);
  const shown = list.slice(0, SHOWN);
  const pick = useSuPick(shown);
  const cur = pick.cur;
  const togglePick = (id) => setPicked(s => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const allPicked = list.length > 0 && list.every(r => picked.has(r.id));
  const ids = picked.size ? [...picked] : cur ? [cur.id] : [];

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

  const num0 = (v) => (String(v).trim() === '' ? null : Number(v));
  const badForm = form && (!form.mat_no.trim() || !form.name.trim() || !form.uom.trim() || (num0(form.unit_price) != null && !(num0(form.unit_price) >= 0)) || !(num0(form.pack_qty) > 0));
  const saveItem = async () => {
    const v = { mat_no: form.mat_no.trim(), name: form.name.trim(), uom: form.uom.trim(), unit_price: num0(form.unit_price), pack_qty: num0(form.pack_qty), location: form.location.trim() || null, order_rule: form.order_rule.trim() || null };
    if (rows.some(r => r.id !== form.id && String(r.mat_no).trim() === v.mat_no)) { toast.error(`${tr('มีเลข MAT นี้ในทะเบียนแล้ว')} (${v.mat_no})`); return; }
    setBusy(true);
    const res = form.id ? await supabase.from('su_items').update(v).eq('id', form.id).select('id') : await supabase.from('su_items').insert(v).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr('บันทึกวัสดุ'))) return;
    toast.success(tr('บันทึกแล้ว')); setForm(null); setMy(x => x + 1);
  };
  const setActive = async (r, on) => {
    if (!on && !await askConfirm({ title: tr('ปิดใช้วัสดุนี้'), message: `${r.name} (MAT ${r.mat_no}) · ${tr('ทุกหน่วยงานจะเบิกและจองไม่ได้ ประวัติยังอยู่ เปิดคืนได้')}`, okLabel: tr('ปิดใช้'), danger: true })) return;
    setBusy(true);
    const res = await supabase.from('su_items').update({ is_active: on }).eq('id', r.id).select('id');
    setBusy(false);
    if (checkWriteRows(res, tr('เปลี่ยนสถานะวัสดุ'))) { toast.success(on ? tr('เปิดใช้แล้ว') : tr('ปิดใช้แล้ว')); setMy(x => x + 1); }
  };
  const openForm = (r) => setForm({ id: r.id, ...Object.fromEntries(Object.keys(EMPTY).map(k => [k, String(r[k] ?? '')])) });
  const NO = 'แก้ทะเบียนวัสดุได้เฉพาะสโตร์ (สิทธิ์ su:store)';
  const toolRow = useSuTools([
    { key: 'add', label: 'เพิ่ม', disabled: busy || !isStore || !!state.err, why: NO, onClick: () => setForm({ ...EMPTY }) },
    { key: 'edit', label: 'แก้ไข', disabled: busy || !isStore || !cur, why: isStore ? PICK_FIRST : NO, onClick: () => openForm(cur) },
    !closed && { key: 'delete', label: 'ลบ', disabled: busy || !isStore || !cur || Number(cur?.store_qty) > 0, why: !isStore ? NO : !cur ? PICK_FIRST : 'สโตร์ยังมีของรายการนี้อยู่ — ปรับยอดเป็น 0 ก่อน', onClick: () => setActive(cur, false) },
    closed && { key: 'su-open', label: 'เปิดใช้', disabled: busy || !isStore || !cur, why: isStore ? PICK_FIRST : NO, onClick: () => setActive(cur, true) },
    { key: 'su-img', label: picked.size > 1 ? `${tr('ใส่รูป')} (${picked.size})` : 'ใส่รูป', disabled: busy || !isStore || !ids.length, why: isStore ? 'เลือกแถว หรือติ๊กหลายแถวก่อน' : NO, onClick: () => startUpload(ids) },
    { key: 'su-img-del', label: 'ลบรูป', disabled: busy || !isStore || !rows.some(r => ids.includes(r.id) && r.image_path), why: isStore ? 'รายการที่เลือกยังไม่มีรูป' : NO, onClick: () => removeImg(ids) },
  ]);
  const F = (k, p) => <input style={inp} value={form[k]} onChange={e => setForm(f => ({ ...f, [k]: e.target.value }))} {...p} />;

  return (
    <Body>
      <SuBar lead={lead} onClear={closed ? () => setClosed(false) : undefined}><OpenCloseFilter closed={closed} onChange={v => { setClosed(v); setPicked(new Set()); }} /></SuBar>
      {toolRow}
      {state.err && <Notice tone="bad">{tr('โหลดทะเบียนวัสดุไม่สำเร็จ:')} {state.err}</Notice>}
      {!isStore && <Notice tone="info">{tr(NO)}</Notice>}
      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
        onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const f = await acceptImageFile(p); if (f) setCrop(f); else setTarget([]); }} />
      {crop && (
        <ImageCropModal file={crop} {...cropStd('item')} webp allowGif={false}
          title={target.length > 1 ? `${tr('จัดรูปให้อยู่ในกรอบ 1:1 — ใช้กับ')} ${target.length} ${tr('รายการ')}` : tr('จัดรูปวัสดุให้อยู่ในกรอบ 1:1')}
          onCancel={() => { setCrop(null); setTarget([]); }} onConfirm={(f) => { setCrop(null); if (f) upload(f); else setTarget([]); }} />
      )}
      {!state.rows ? <Blank>{tr('กำลังโหลด…')}</Blank> : !shown.length ? !state.err && <Blank>{closed && !q ? tr('ไม่มีวัสดุที่ปิดใช้') : tr('ไม่พบรายการ')}</Blank> : <>
        <Table cols={[isStore && 'เลือก', 'รูป', 'วัสดุ', 'หน่วย', 'ราคา', 'สั่งทีละ', 'ที่เก็บ', 'เงื่อนไขสั่ง'].filter(Boolean)}>
          {shown.map(r => (
            <tr key={r.id} {...pick.row(r, isStore ? openForm : undefined)}>
              {isStore && <td style={{ ...td, textAlign: 'center' }}><input type="checkbox" checked={picked.has(r.id)} onChange={() => togglePick(r.id)} aria-label={`${tr('เลือก')} ${r.name}`} /></td>}
              <td style={{ ...td, textAlign: 'center' }}>{r.image_path ? <AttachImage url={suImageUrl(r.image_path)} title={r.name} alt={r.name} maxHeight={40} imgStyle={thumb} /> : <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ไม่มีรูป')}</span>}</td>
              <td style={td}><ItemLabel it={r} /></td><td style={td}>{r.uom}</td><td style={num}>{r.unit_price == null ? tr('ยังไม่มีราคา') : fmt(r.unit_price)}</td><td style={num}>{fmt(r.pack_qty)}</td><td style={td}>{r.location || '—'}</td><td style={td}>{r.order_rule || '—'}</td>
            </tr>))}
        </Table>
        <span style={{ ...muted, display: 'inline-flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>{limitText(list.length)}
          {isStore && <button type="button" className="pg-btn sm" onClick={() => setPicked(allPicked ? new Set() : new Set(list.map(r => r.id)))}>{allPicked ? tr('เลิกเลือกทั้งหมด') : `${tr('ติ๊กทั้งหมดที่ค้นเจอ')} (${list.length})`}</button>}</span>
      </>}
      {form && (
        <Modal title={form.id ? tr('แก้ไขวัสดุ') : tr('เพิ่มวัสดุ')} sub={form.id ? `MAT ${form.mat_no}` : undefined} busy={busy} onClose={() => setForm(null)}
          footer={<><button type="button" className="pg-btn" disabled={busy} onClick={() => setForm(null)}>{tr('ยกเลิก')}</button><BusyButton variant="primary" disabled={busy || badForm} onClick={saveItem}>{tr('บันทึก')}</BusyButton></>}>
          <Body>
            <Field label={tr('เลข MAT (ต้องใส่)')}>{F('mat_no', { disabled: !!form.id })}</Field>
            <Field label={tr('ชื่อวัสดุ (ต้องใส่)')}>{F('name')}</Field>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 10 }}>
              <Field label={tr('หน่วย (ต้องใส่)')}>{F('uom')}</Field><Field label={tr('ราคาต่อหน่วย (บาท)')}>{F('unit_price', { type: 'number', min: 0 })}</Field><Field label={tr('สั่งทีละ')}>{F('pack_qty', { type: 'number', min: 1 })}</Field></div>
            <Field label={tr('ที่เก็บ')}>{F('location')}</Field>
            <Field label={tr('เงื่อนไขสั่ง เช่น ห้ามมีเศษ')}>{F('order_rule')}</Field>
          </Body>
        </Modal>)}
    </Body>
  );
}

/* ═════════════ MAX/MIN ราย หน่วยงาน × รายการ ═════════════
   ไม่เลือกหน่วยงาน = ทุกหน่วยงานเรียงตาม Cost Center · สิทธิ์ตัดสินรายแถว `canRow(cc)` ตรรกะเดียวกับ su_can_minmax() */
export function MinMaxSetting({ lead, cc, ccRows, canRow, canBudget, budgetBlock, canSetting, isStore, keepers, onKeepers, fullName, tick, q }) {
  const [state, setState] = useState({ key: null, rows: [], err: '', truncated: false });
  const [my, setMy] = useState(0);
  const [edit, setEdit] = useState({});        // id → { max, min }
  const [pop, setPop] = useState('');          // add | budget | keepers | import
  const [busy, setBusy] = useState(false);
  const key = cc || '*';
  useEffect(() => {
    let alive = true;
    fetchAllPages(() => { const x = supabase.from('su_cc_items').select('id, cost_center, dept_label, item_id, max_qty, min_qty, on_hand, su_items(mat_no, name, uom, unit_price)'); return cc ? x.eq('cost_center', cc) : x; })
      .then(res => { if (alive) { setState({ key: cc || '*', rows: res.error ? [] : res.rows, err: String(res.error || ''), truncated: !!res.truncated }); setEdit({}); } });
    return () => { alive = false; };
  }, [cc, tick, my]);
  const ready = state.key === key;
  const all = useMemo(() => (ready ? state.rows : []).filter(r => hit(q, r.su_items?.name, r.su_items?.mat_no, r.cost_center, ccLabel(ccRows, r.cost_center), r.dept_label))
    .sort((a, b) => String(a.cost_center).localeCompare(String(b.cost_center)) || String(a.su_items?.name || '').localeCompare(String(b.su_items?.name || ''), 'th')), [state.rows, ready, q, ccRows]);
  const rows = all.slice(0, SHOWN);
  const pick = useSuPick(rows);
  const row = pick.cur;
  const dirty = Object.keys(edit);
  const val = (r, k) => (edit[r.id] ? edit[r.id][k] : String(r[k === 'max' ? 'max_qty' : 'min_qty'] ?? ''));
  const setVal = (r, k, v) => setEdit(m => ({ ...m, [r.id]: { max: val(r, 'max'), min: val(r, 'min'), [k]: v } }));
  const n = (v) => (v === '' ? null : Number(v));
  const isBad = (e) => [e.max, e.min].some(v => v !== '' && !(Number(v) >= 0)) || (e.max !== '' && e.min !== '' && Number(e.min) > Number(e.max));

  const save = async () => {
    setBusy(true);
    let ok = 0;
    for (const id of dirty) {
      const res = await supabase.from('su_cc_items').update({ max_qty: n(edit[id].max), min_qty: n(edit[id].min) }).eq('id', id).select('id');
      if (!checkWriteRows(res, tr('บันทึก MAX/MIN'))) break;
      ok += 1;
    }
    setBusy(false);
    if (ok) toast.success(`${tr('บันทึก MAX/MIN แล้ว')} ${ok} ${tr('รายการ')}`);
    setMy(x => x + 1);
  };
  const remove = async () => {
    if (!await askConfirm({ title: tr('เอารายการออกจากหน่วยงาน'), message: `${row.su_items?.name} · ${ccLabel(ccRows, row.cost_center)}`, okLabel: tr('เอาออก'), danger: true })) return;
    setBusy(true);
    const res = await supabase.from('su_cc_items').delete().eq('id', row.id).select('id');
    setBusy(false);
    if (checkWriteRows(res, tr('เอารายการออก'))) { toast.success(tr('เอาออกแล้ว')); setMy(x => x + 1); }
  };
  const NO = 'หน่วยงานนี้อยู่นอกความดูแลของคุณ', canCc = !!cc && canRow(cc), badEdit = dirty.some(id => isBad(edit[id]));
  const toolRow = useSuTools([
    { key: 'add', label: 'เพิ่ม', disabled: busy || !ready || !canCc, why: cc ? NO : 'เลือกหน่วยงานก่อน', onClick: () => setPop('add') },
    { key: 'delete', label: 'ลบ', disabled: busy || !row || !canRow(row.cost_center) || Number(row.on_hand) > 0, why: !row ? PICK_FIRST : !canRow(row.cost_center) ? NO : 'หน่วยงานยังมีของรายการนี้อยู่ — ปรับสต๊อกเป็น 0 ก่อน', onClick: remove },
    { key: 'import', label: 'อัพโหลด', disabled: busy || !isStore, why: 'นำเข้าไฟล์ได้เฉพาะสโตร์ (สิทธิ์ su:store)', onClick: () => setPop('import') },
    { key: 'export', label: 'ดาวน์โหลด', disabled: busy, onClick: async () => { setBusy(true); await exportStockUsage(fullName); setBusy(false); } },
    { key: 'su-budget', label: 'งบเดือน', onClick: () => setPop('budget') },
    { key: 'su-keepers', label: 'ผู้ดูแล', onClick: () => setPop('keepers') },
    { key: 'su-save', label: 'บันทึก', primary: true, disabled: busy || !dirty.length || badEdit, why: badEdit ? 'MIN ต้องไม่เกิน MAX และไม่ติดลบ' : 'ยังไม่มีการแก้ไข', onClick: save },
  ]);
  const close = () => setPop('');

  return (
    <Body>
      <SuBar lead={lead} />
      {toolRow}
      {state.err && ready && <Notice tone="bad">{tr('โหลดรายการไม่สำเร็จ:')} {state.err}</Notice>}
      {state.truncated && <Notice tone="warn">{tr('ข้อมูลเยอะเกินเพดานการโหลด — เลือกหน่วยงานเพื่อดูให้ครบ')}</Notice>}
      {!ready ? <Blank>{tr('กำลังโหลด…')}</Blank> : !rows.length ? !state.err && <Blank>{q ? tr('ไม่พบรายการ') : tr('หน่วยงานนี้ยังไม่มีรายการ — กดเพิ่มที่แถบเครื่องมือ')}</Blank> : <>
        <Table cols={['หน่วยงาน', 'รายการ', 'หน่วย', 'ราคา', 'MIN', 'MAX']}>
          {rows.map(r => {
            const can = canRow(r.cost_center), bad = edit[r.id] && isBad(edit[r.id]);
            return (
              <tr key={r.id} {...pick.row(r)}><td style={td}>{ccLabel(ccRows, r.cost_center)}</td><td style={td}><ItemLabel it={r.su_items} /></td><td style={td}>{r.su_items?.uom || '—'}</td><td style={num}>{fmt(r.su_items?.unit_price)}</td>
                {['min', 'max'].map(k => <td key={k} style={num}>{can ? <QtyInput bad={bad} value={val(r, k)} onChange={e => setVal(r, k, e.target.value)} aria-label={`${k.toUpperCase()} ${r.su_items?.name}`} style={edit[r.id] && !bad ? { borderColor: 'var(--accent)' } : null} /> : fmt(r[`${k}_qty`])}</td>)}</tr>);
          })}
        </Table>
        <span style={muted}>{limitText(all.length)}{dirty.length ? ` · ${tr('แก้ค้างยังไม่บันทึก')} ${dirty.length}` : ''}</span>
      </>}
      {pop === 'add' && <AddDeptItem cc={cc} dept={ccLabel(ccRows, cc)} have={new Set(state.rows.map(r => r.item_id))} onClose={close} onDone={() => { close(); setMy(x => x + 1); }} />}
      {pop === 'budget' && <BudgetPopup cc={cc} canBudget={canBudget} block={budgetBlock} onClose={close} />}
      {pop === 'keepers' && <KeepersSetting keepers={keepers} canSetting={canSetting} onChanged={onKeepers} onClose={close} />}
      {pop === 'import' && <Modal title={tr('อัพโหลดไฟล์ Stock Usage')} onClose={close}><SapImport onDone={() => setMy(x => x + 1)} /></Modal>}
    </Body>
  );
}

/* ═════════════ งบเดือนของหน่วยงาน ═════════════ */
function BudgetPopup({ cc: cc0, canBudget, block, onClose }) {
  const [cc, setCc] = useState(cc0);
  const [state, setState] = useState({ cc: null, rows: [], err: '' });
  const [my, setMy] = useState(0);
  const [form, setForm] = useState({ month: getWorkDate().slice(0, 7), amount: '' });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!cc) return () => { alive = false; };
    supabase.from('su_budgets').select('cost_center, month, amount').eq('cost_center', cc).order('month', { ascending: false }).limit(24).then(({ data, error }) => { if (alive) setState({ cc, rows: error ? [] : data || [], err: error?.message || '' }); });
    return () => { alive = false; };
  }, [cc, my]);
  const can = !!cc && canBudget(cc), a = Number(form.amount), bad = !/^\d{4}-\d{2}$/.test(form.month) || form.amount === '' || !(a >= 0);
  const save = async () => {
    setBusy(true);
    const res = await supabase.from('su_budgets').upsert({ cost_center: cc, month: form.month, amount: a }, { onConflict: 'cost_center,month' }).select('cost_center');
    setBusy(false);
    if (!checkWriteRows(res, tr('บันทึกงบ'))) return;
    toast.success(tr('บันทึกงบแล้ว')); setForm(f => ({ ...f, amount: '' })); setMy(x => x + 1);
  };
  return (
    <Modal title={tr('งบเดือน')} busy={busy} onClose={onClose}
      footer={<><button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ปิด')}</button><BusyButton variant="primary" disabled={busy || !can || bad} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
      <Body>
        <Field label={tr('หน่วยงาน')}><CostCenterSelect value={cc} onChange={({ code }) => setCc(code || '')} placeholder={tr('เลือกหน่วยงาน')} /></Field>
        {cc && !can && <Notice tone="info">{block}</Notice>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
          <Field label={tr('เดือน')}><input type="month" style={inp} value={form.month} onChange={e => setForm(f => ({ ...f, month: e.target.value }))} /></Field>
          <Field label={tr('งบ (บาท)')}><QtyInput style={{ width: '100%' }} value={form.amount} onChange={e => setForm(f => ({ ...f, amount: e.target.value }))} /></Field></div>
        {state.err && <Notice tone="bad">{tr('โหลดงบไม่สำเร็จ:')} {state.err}</Notice>}
        {cc && state.cc === cc && (state.rows.length ? <Table cols={['เดือน', 'งบ (บาท)']}>{state.rows.map(r => <tr key={r.month} style={{ cursor: 'pointer' }} onClick={() => setForm({ month: r.month, amount: String(r.amount ?? '') })}><td style={{ ...td, textAlign: 'center' }}>{r.month}</td><td style={num}>{fmt(r.amount, 0)}</td></tr>)}</Table>
          : <span style={muted}>{tr('ยังไม่มีงบของหน่วยงานนี้')}</span>)}
      </Body>
    </Modal>
  );
}
