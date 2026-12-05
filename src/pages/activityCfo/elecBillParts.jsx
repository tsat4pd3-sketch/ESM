/* ══ ⚡ CFO → Edit Data → บิลค่าไฟ — ชิ้นส่วนจอ (ฟอร์มบิล + สแกน OCR · นำเข้า Excel) · hook อยู่ elecBillUi.jsx (05/12) ══ */
import { useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import ImageCropModal from '../../components/ImageCropModal';
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { acceptImageFile } from '../../utils/acceptImageFile';
import { uploadOpts } from '../../utils/storageUpload';
import { xlsxDocName } from '../../utils/csvDoc';
import { whichImport } from '../../utils/importRegistry';
import { ImportButton, ImportInfo, WrongFileNote } from '../../components/ImportKit';
import { stamp } from '../activity5s/sections';
import { BILL_COLS, checkBill, ocrToForm, parseImport } from './elecBill.js';
import { inp, lab } from './editUtil.js';

export const BUCKET = 'act-cfo';
/* path รูปบิล: bill/<ปี>/<มิเตอร์>-<YYYY-MM>-<เวลา>.<นามสกุล> (ไม่ทับไฟล์เดิม — แทนรูป = ลบไฟล์เก่าหลังเขียนแถวสำเร็จ) */
const billPath = (meterId, month, type) =>
  `bill/${month.slice(0, 4)}/${meterId}-${month.slice(0, 7)}-${Date.now()}.${type === 'image/jpeg' ? 'jpg' : type === 'image/png' ? 'png' : 'webp'}`;

const toB64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1] || '');
  r.onerror = () => rej(r.error);
  r.readAsDataURL(blob);
});

async function ocrBill(file) {
  const { data, error } = await supabase.functions.invoke('cfo-bill-ocr', { body: { image: await toB64(file), media_type: file.type || 'image/webp' } });
  if (error) {
    let msg = error.message;
    try { msg = (await error.context.json()).error || msg; } catch { /* ไม่ใช่ JSON */ }
    throw new Error(msg);
  }
  if (!data?.ok) throw new Error(data?.error || 'อ่านบิลไม่สำเร็จ');
  return data.fields;
}

/* ── ฟอร์มบิล 1 ใบ (เพิ่ม/แก้ไข · สแกน) ── */
export function BillForm({ init, meters, defMonth, onClose, onSaved }) {
  const edit = !!init?.id;
  const meterOf = (id) => meters.find(m => m.id === Number(id));
  const [v, setV] = useState(() => {
    const m = init ? meterOf(init.meter_id) : null;
    const s = (x) => (x == null ? '' : String(x));
    return {
      meter_id: m ? String(m.id) : '', month: (init?.month || defMonth).slice(0, 7),
      ...Object.fromEntries(BILL_COLS.filter(c => !['ca_no', 'month'].includes(c.key)).map(c => [c.key, s(init?.[c.key])])),
    };
  });
  const [photo, setPhoto] = useState(null);          // File ใหม่ (ครอปแล้ว)
  const [preview, setPreview] = useState(init?.photoUrl || null);
  const [ocr, setOcr] = useState(null);              // { raw, notes }
  const [crop, setCrop] = useState(null);
  const [busy, setBusy] = useState('');
  const fileRef = useRef(null);
  const set = (k) => (e) => setV(x => ({ ...x, [k]: e.target.value }));
  const meter = meterOf(v.meter_id);
  const chk = checkBill({ ...v, ca_no: meter?.ca_no || '' });

  const onCropped = async (f) => {
    setCrop(null); setPhoto(f);
    setPreview(URL.createObjectURL(f));
    setBusy('ocr');
    try {
      const fields = await ocrBill(f);
      const r = ocrToForm(fields, { meters, fallbackMonth: `${v.month || defMonth.slice(0, 7)}-01` });
      if (!r.value) { setOcr({ raw: fields, notes: r.notes }); toast.error(tr(r.notes[0])); return; }
      setV(x => ({ ...x, ...Object.fromEntries(Object.entries(r.value).filter(([k]) => k !== 'ca_no')), meter_id: r.meter ? String(r.meter.id) : x.meter_id }));
      setOcr({ raw: fields, notes: r.notes });
      toast.success(tr('อ่านบิลแล้ว — ตรวจตัวเลขก่อนกดบันทึก'));
    } catch (e) {
      toast.error(`${tr('อ่านบิลอัตโนมัติไม่ได้')}: ${e.message} — ${tr('รูปยังแนบอยู่ กรอกเองได้')}`);
    } finally { setBusy(''); }
  };

  const save = async () => {
    if (!meter) { toast.error(tr('เลือกมิเตอร์')); return; }
    if (chk.error) { toast.error(tr(chk.error)); return; }
    setBusy('save');
    const row = { ...chk.row };
    delete row.ca_no;
    /* เพิ่มใหม่: กันบิลซ้ำมิเตอร์ × เดือน ก่อนอัปรูป */
    if (!edit || Number(v.meter_id) !== init.meter_id || row.month !== init.month) {
      const ex = await supabase.from('act08_elec_bill').select('id').eq('meter_id', meter.id).eq('month', row.month).maybeSingle();
      if (ex.error) { setBusy(''); toast.error(`${tr('ตรวจบิลเดิมไม่ได้')}: ${ex.error.message}`); return; }
      if (ex.data && ex.data.id !== init?.id) { setBusy(''); toast.error(tr('มิเตอร์นี้มีบิลเดือนนี้แล้ว — เลือกแถวแล้วกดแก้ไข')); return; }
    }
    let path = init?.photo || null;
    if (photo) {
      path = billPath(meter.id, row.month, photo.type);
      const up = await supabase.storage.from(BUCKET).upload(path, photo, uploadOpts({ contentType: photo.type }));
      if (up.error) { setBusy(''); toast.error(`${tr('อัปรูปบิลไม่สำเร็จ')}: ${up.error.message}`); return; }
    }
    const full = { ...row, meter_id: meter.id, photo: path, ...stamp(),
      ...(ocr ? { source: 'OCR', ocr: ocr.raw } : edit ? {} : { source: 'MANUAL' }) };
    const res = edit
      ? await supabase.from('act08_elec_bill').update(full).eq('id', init.id).select('id')
      : await supabase.from('act08_elec_bill').insert([full]).select('id');
    if (edit ? !checkWriteRows(res, tr('บันทึกบิล')) : !checkWrite(res, tr('บันทึกบิล'))) { setBusy(''); return; }
    /* รูปเก่าถูกแทน — ลบหลังนับแถวที่แก้ได้ > 0 เท่านั้น */
    if (edit && photo && init.photo && init.photo !== path) await supabase.storage.from(BUCKET).remove([init.photo]);
    setBusy('');
    if (chk.warn) toast.info(tr(chk.warn));
    toast.success(`${tr('บันทึกบิล')} ${meter.name} ${row.month.slice(0, 7)} ${tr('แล้ว')}`);
    onSaved();
  };

  const field = (c, extra = {}) => (
    <label key={c.key}><span style={lab}>{tr(c.head)}</span>
      <input style={inp} value={v[c.key]} onChange={set(c.key)} inputMode={c.num ? 'decimal' : undefined} type={c.date ? 'date' : 'text'} {...extra} />
    </label>
  );
  const col = (k) => BILL_COLS.find(c => c.key === k);
  const opts = meters.filter(m => m.status === 'Active' || m.id === init?.meter_id);
  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 760px)', maxWidth: 760, maxHeight: '94vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)', flex: 1 }}>{tr(edit ? 'แก้ไขบิลค่าไฟ' : 'เพิ่มบิลค่าไฟ')}</div>
          <button className="pg-btn" disabled={!!busy} onClick={() => fileRef.current?.click()} title={tr('ถ่าย/เลือกรูปบิล → AI อ่านตัวเลขให้ แล้วตรวจก่อนบันทึก')}>
            📷 {tr(busy === 'ocr' ? 'กำลังอ่านบิล…' : 'สแกนรูปบิล')}
          </button>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: preview ? 'minmax(0, 1fr) 200px' : '1fr', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 10, alignContent: 'start' }}>
            <label style={{ gridColumn: '1 / -1' }}><span style={lab}>{tr('มิเตอร์ / บัญชีผู้ใช้ไฟ')}</span>
              <select style={inp} value={v.meter_id} onChange={set('meter_id')}>
                <option value="">— {tr('เลือก')} —</option>
                {opts.map(m => <option key={m.id} value={m.id}>{m.ca_no} · {m.name}</option>)}
              </select>
            </label>
            <label><span style={lab}>{tr('เดือนของบิล')}</span>
              <input style={inp} type="month" value={v.month} onChange={set('month')} />
            </label>
            {field(col('kwh'))}
            {field(col('kwh_on_peak'))}{field(col('kwh_off_peak'))}
            {field(col('kw_demand'))}{field(col('ft_rate'))}
            {field(col('amount'))}{field(col('invoice_no'))}
            {field(col('period_start'))}{field(col('period_end'))}
            <div style={{ gridColumn: '1 / -1' }}>{field(col('remark'))}</div>
          </div>
          {preview && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <AttachImage url={preview} title={tr('รูปบิล')} alt={tr('รูปบิล')} maxHeight={260} lazy={false} />
              {photo && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('รูปใหม่ — อัปตอนกดบันทึก')}</span>}
            </div>
          )}
        </div>
        {!meters.length && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ยังไม่มีทะเบียนมิเตอร์ — เพิ่มที่ Setting → มิเตอร์ไฟฟ้า ก่อน')}</div>}
        {ocr?.notes?.length > 0 && (
          <div style={{ fontSize: 12, color: 'var(--amber)', background: 'var(--amber-dim)', borderRadius: 'var(--r-md)', padding: '6px 10px' }}>
            {ocr.notes.map(n => <div key={n}>⚠ {n.startsWith('AI: ') ? `AI: ${n.slice(4)}` : tr(n)}</div>)}
          </div>
        )}
        {meter && !chk.error && chk.warn && <div style={{ fontSize: 12, color: 'var(--amber)' }}>⚠ {tr(chk.warn)}</div>}
        {meter && !meter.activity_id && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('มิเตอร์นี้ยังไม่ผูกกิจกรรม Scope 2 — kWh จะยังไม่ถูกลงบันทึกรายเดือน (ตั้งที่ Setting → มิเตอร์ไฟฟ้า)')}</div>}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="pg-btn" onClick={onClose} disabled={busy === 'save'}>{tr('ยกเลิก')}</button>
          <button className="pg-btn primary" onClick={save} disabled={!!busy || !meter || !!chk.error} title={chk.error ? tr(chk.error) : undefined}>
            {busy === 'save' ? tr('กำลังบันทึก…') : tr('บันทึก')}
          </button>
        </div>
        <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={async (e) => { const p = e.target.files?.[0]; e.target.value = ''; const f = await acceptImageFile(p, { allowGif: false }); if (f) setCrop(f); }} />
        {crop && (
          <ImageCropModal file={crop} aspect={3 / 4} outputSize={1200} webp allowGif={false}
            title={tr('จัดบิลให้เต็มกรอบ (แนวตั้ง 3:4) — ตัวเลขต้องอ่านออก')} onCancel={() => setCrop(null)} onConfirm={onCropped} />
        )}
      </div>
    </div>
  );
}

/* ── นำเข้า Excel ── */
export function ImportModal({ meters, year, onClose, onDone }) {
  const [res, setRes] = useState(null);   // { rows, errors, name }
  const [wrong, setWrong] = useState(null);   // ไฟล์ของจุดนำเข้าอื่น (whichImport)
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const template = async () => {
    const XLSX = await import('xlsx');
    const ex = meters.find(m => m.status === 'Active');
    const ws = XLSX.utils.aoa_to_sheet([BILL_COLS.map(c => c.head),
      BILL_COLS.map(c => (c.key === 'ca_no' ? ex?.ca_no || '020000000000' : c.key === 'month' ? `${year}-01` : c.key === 'kwh' ? 0 : ''))]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'bill');
    XLSX.writeFile(wb, xlsxDocName('xlsx_cfo_elec_bill_template', 'cfo_elec_bill_template'));
  };
  const read = async (file) => {
    if (!file) return;
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: false });   // วันที่เป็นเลข serial → แปลงด้วย UTC ล้วนใน elecBill.js
      const matrix = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: '' });
      const r = parseImport(matrix, meters);
      const other = !r.rows.length ? whichImport(wb.SheetNames.map(n => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) })), 'cfo_elec_bill') : null;
      setWrong(other);
      setRes(other ? null : { ...r, name: file.name });
    } catch (e) { toast.error(`${tr('อ่านไฟล์ไม่ได้')}: ${e.message}`); }
  };
  const run = async () => {
    if (!res?.rows.length) return;
    if (res.errors.length && !await askConfirm(`${tr('มีแถวผิด')} ${res.errors.length} ${tr('แถว (จะข้าม)')} — ${tr('นำเข้าเฉพาะแถวที่ถูก')} ${res.rows.length} ${tr('แถว')} ?`)) return;
    setBusy(true);
    const ex = await supabase.from('act08_elec_bill').select('meter_id, month').in('meter_id', [...new Set(res.rows.map(r => r.meter_id))]).in('month', [...new Set(res.rows.map(r => r.month))]);
    if (ex.error) { setBusy(false); toast.error(`${tr('ตรวจบิลเดิมไม่ได้')}: ${ex.error.message}`); return; }
    const have = new Set((ex.data || []).map(r => `${r.meter_id}|${r.month}`));
    const replace = res.rows.filter(r => have.has(`${r.meter_id}|${r.month}`)).length;
    if (replace && !await askConfirm(`${tr('ทับบิลเดิม')} ${replace} ${tr('ใบ')} · ${tr('เพิ่มใหม่')} ${res.rows.length - replace} ${tr('ใบ')} ?`)) { setBusy(false); return; }
    const s = stamp();
    const up = await supabase.from('act08_elec_bill').upsert(res.rows.map(r => ({ ...r, ...s })), { onConflict: 'meter_id,month' }).select('id');
    setBusy(false);
    if (!checkWrite(up, tr('นำเข้าบิล'))) return;
    toast.success(`${tr('นำเข้าแล้ว')} ${up.data?.length ?? res.rows.length} ${tr('ใบ')}`);
    onDone();
  };
  return (
    <div className="overlay">
      <div className="modal" style={{ width: 'min(96vw, 560px)', maxWidth: 560, maxHeight: '90vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--text)' }}>{tr('นำเข้าบิลค่าไฟจาก Excel')}</div>
        <ImportInfo k="cfo_elec_bill" sample={{ label: 'ดาวน์โหลดแม่แบบ', onClick: template }} />
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>
          {tr('ชีทแรก · สลับลำดับคอลัมน์ได้ · เลข CA ต้องอยู่ในทะเบียนมิเตอร์ · มิเตอร์+เดือนที่มีบิลแล้ว = ทับ · ไฟล์ที่ส่งออกจากหน้านี้นำเข้ากลับได้เลย')}
        </div>
        {wrong && <WrongFileNote k={wrong} here="cfo_elec_bill" onGo={onClose} />}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <ImportButton k="cfo_elec_bill" onClick={() => fileRef.current?.click()} disabled={busy} />
          <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; read(f); }} />
        </div>
        {res && (
          <div style={{ fontSize: 13, color: 'var(--text)' }}>
            <div>{res.name}: <b style={{ color: 'var(--green)' }}>{res.rows.length}</b> {tr('แถวพร้อมนำเข้า')}{res.errors.length ? <> · <b style={{ color: 'var(--red)' }}>{res.errors.length}</b> {tr('แถวผิด')}</> : null}</div>
            {res.errors.length > 0 && (
              <div style={{ marginTop: 6, maxHeight: 180, overflow: 'auto', fontSize: 12, color: 'var(--red)', background: 'var(--red-dim)', borderRadius: 'var(--r-md)', padding: '6px 10px' }}>
                {res.errors.map(e => <div key={e}>{e}</div>)}
              </div>
            )}
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
          <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ปิด')}</button>
          <button className="pg-btn primary" onClick={run} disabled={busy || !res?.rows.length}>{busy ? tr('กำลังนำเข้า…') : tr('นำเข้า')}</button>
        </div>
      </div>
    </div>
  );
}

