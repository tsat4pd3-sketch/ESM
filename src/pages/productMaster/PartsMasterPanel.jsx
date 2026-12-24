/* 📦 แผง Material Master (`PartsMasterPanel`) ของหน้า /products (แยกจาก `src/pages/ProductMaster.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บสินค้า + สลับแท็บอยู่ที่ ProductMaster.jsx */
import { wrongFileText, ImportButton } from '../../components/ImportKit';   // 📥 ปุ่มนำเข้ามาตรฐาน (UI §6.44)
import { whichImport, rowsFromText } from '../../utils/importRegistry';
import { useMemo, useState, useRef, useCallback, useEffect } from 'react';
import { useObjectUrl } from '../../utils/useObjectUrl';
import { supabaseDR } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import ImageCropModal from '../../components/ImageCropModal';
import { cropStd } from '../../utils/imageStd';   // 🖼️ มาตรฐานขนาดรูปกลาง (08/12)
import { MAT_CLASSES, matMatches, matColor, matClassOf, matLabel, isSapMat } from '../../utils/matPrefix';
import SupplierSelect from '../../components/SupplierSelect';
import { useUomUnitsState } from '../../utils/useUomUnits';
import { DEFAULT_UOM, buildUomIndex, normUom, uomOptions } from '../../utils/uom';
import { registryFailText } from '../../utils/useMasterRows.js';
import { buildEcIndex, ecOf, countSuperseded } from '../../utils/ecRevisions';
import { slocLabel, STORE_SLOC_KINDS } from '../../utils/storageLoc';
import StorageLocSelect from '../../components/StorageLocSelect';   // 🏠 ที่จัดเก็บหลักของพาร์ท (05/11)
import { checkWriteRows } from '../../utils/dbWrite';
import { uploadOpts } from '../../utils/storageUpload';
import FilterBar from '../../components/FilterBar';
import SearchInput from '../../components/SearchInput';
import { ALL } from '../../utils/filterLabels';
import { downloadCsvDoc } from '../../utils/csvDoc';
import { tr } from '../../utils/i18n';
import { tint } from '../../utils/statusTone';   // สีสถานะชุดเดียวทั้งระบบ (ห้ามตั้ง hex เอง)
import { askConfirm } from '../../utils/askConfirm';
import { btnPrimary, btnSecondary, inputSt } from './shared';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/* ═══════════════════════════════════════════════════════════════
   MATERIAL MASTER PANEL — ฐานข้อมูลกลางของพาร์ทย่อย
   ประเภทพาร์ทแยกด้วย "เลขตัวแรก" ของ MAT SAP — นิยามอยู่ที่ src/utils/matPrefix.js
   (1=FG · 2=Child ผลิตเอง · 3=Child ซื้อนอก · 5=Raw · 9=เลขภายใน)
   ⚠️ ห้ามกลับไปเทียบ 3 ตัวแรก — เลข FG รันทะลุ 100xxxxx ไปเป็น 101xxxxx แล้ว
═══════════════════════════════════════════════════════════════ */
const EMPTY_PART = {
  mat_no: '', part_name: '', part_no: '', uom: DEFAULT_UOM,
  qty_per_pkg: '', supplier: '', note: '', is_active: true, image_url: '',
  home_sloc: '',   // 🏠 ที่จัดเก็บหลัก (05/11) — สโตร์จ่ายออกจากที่นี่ · ว่าง = ยังไม่ตั้ง
  // ต้นทุน/ชิ้น (cost saving ใน /improvements · 2026-08-11): standard_cost (บช. รวม mat+DL+OH+DP) ชนะ material_cost เสมอ
  material_cost: '', standard_cost: '',
};

const MAT_PREFIXES = MAT_CLASSES.map(c => ({ prefix: c.digit, label: `${c.digit}xxxxxxx — ${c.label}`, get color() { return c.color; } }));

export function PartsMasterPanel({ canCreate, canEdit, fullName, setCsvPreview, reloadKey }) {
  /* 📏 ทะเบียนหน่วยนับ — ทุกจุดที่เขียนหน่วยลงฐานผ่าน normUom (EA/pcs → PC · utils/uom.js) */
  const uomState = useUomUnitsState();
  const uomIdx = useMemo(() => buildUomIndex(uomState.rows), [uomState.rows]);
  const [parts, setParts]         = useState([]);
  const [search, setSearch]       = useState('');
  const [prefixFilter, setPFilter] = useState('');
  const [loading, setLoading]     = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editPart, setEditPart]   = useState(null);
  const [form, setForm]           = useState(EMPTY_PART);
  const [saving, setSaving]       = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const imagePreview = useObjectUrl(imageFile);   // blob URL สร้างครั้งเดียวต่อไฟล์ + revoke เอง (ห้าม createObjectURL ใน render)
  const [cropFile, setCropFile] = useState(null);
  const [imageUploading, setImageUploading] = useState(false);
  const [csvImporting, setCsvImporting] = useState(false);
  const csvRef = useRef(null);
  /* 🔄 EC: ของจริงอยู่ที่ `dr_products` (superseded_by/at) — ทะเบียนแค่ "อ่าน" ไม่เก็บซ้ำ
     user 05/10: *"part master ไม่มีระบบ ecn หรอ … หรืออยู่ที่ product"* → อยู่ที่ Products
     แต่ทะเบียนไม่เคยรู้ ⇒ rev เก่ากับใหม่ขึ้น "ใช้งาน" เท่ากัน (วัดจริง: 23 กลุ่ม · 91 แถว active) */
  const [ecIx, setEcIx] = useState(() => new Map());
  const [hideOld, setHideOld] = useState(false);

  // material_cost/standard_cost (บาท/ชิ้น — cost saving ใน /improvements): ไฟล์เก่าที่ไม่มี 2 คอลัมน์นี้ยังนำเข้าได้
  // และจะไม่ล้างค่าต้นทุนเดิม (อัพเดทเฉพาะฟิลด์ที่มีค่าในไฟล์)
  const PARTS_CSV_HEADER = 'mat_no,part_name,part_no,uom,qty_per_pkg,supplier,note,material_cost,standard_cost';
  const PARTS_CSV_EXAMPLE = [
    'EXAMPLE-300001234,[ตัวอย่าง-ลบแถวนี้ก่อนนำเข้าจริง] NUT WELD M8,NW-M8-001,EA,500,THAI SUMMIT PARTS,สำหรับ APRON ASSY,0.85,1.2',
    'EXAMPLE-500009876,[ตัวอย่าง-ลบแถวนี้ก่อนนำเข้าจริง] STEEL PLATE 1.0MM,SP-1.0-A,KG,,ABC STEEL,,32.5,',
  ].join('\n');

  const downloadPartsTemplate = () => {
    downloadCsvDoc('csv_parts_template', 'parts_master_template', `${PARTS_CSV_HEADER}\n${PARTS_CSV_EXAMPLE}`);
  };

  const handlePartsCsvUpload = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setCsvImporting(true);
    const text = await file.text();
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
    const header = lines[0].split(',').map(h => h.trim().replace(/^﻿/, ''));
    /* 📥 ไม่ใช่หัวแม่แบบพาร์ท + เป็นไฟล์ของจุดนำเข้าอื่น = บอกทางไป (importRegistry) */
    const otherM = header.includes('mat_no') && header.includes('part_name') ? null : whichImport([{ name: file.name, rows: rowsFromText(text) }], 'parts_csv');
    if (otherM) { setCsvImporting(false); toast.error(wrongFileText(otherM, 'parts_csv')); return; }
    const allRows = lines.slice(1).map(line => {
      const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
      const obj = {};
      header.forEach((h, i) => { obj[h] = vals[i] ?? ''; });
      return obj;
    });
    setCsvImporting(false);

    if (!allRows.length) { toast.error(tr("ไม่พบข้อมูลในไฟล์ หรือ format ไม่ถูกต้อง")); return; }

    const exampleCount = allRows.filter(r => r.mat_no?.startsWith('EXAMPLE-')).length;
    const rows = allRows.filter(r => !r.mat_no?.startsWith('EXAMPLE-'));
    if (exampleCount) toast.info(`${tr("ข้ามแถวตัวอย่าง")} ${exampleCount} ${tr("รายการอัตโนมัติ")}`);
    if (!rows.length) { toast.error(tr("ไม่พบข้อมูลจริงในไฟล์ (มีแต่แถวตัวอย่าง)")); return; }

    const existingMatNos = new Set(parts.map(p => p.mat_no).filter(Boolean));
    const newRows = [], dupRows = [], invalidRows = [];
    rows.forEach(r => {
      if (!r.part_name || !r.mat_no) { invalidRows.push(r); return; }
      if (existingMatNos.has(r.mat_no)) {
        const existing = parts.find(p => p.mat_no === r.mat_no);
        dupRows.push({ row: r, existing, include: true });
      } else {
        newRows.push(r);
      }
    });
    setCsvPreview({ type: 'parts', newRows, dupRows, invalidRows, overwriteAll: false });
  };

  const load = useCallback(async () => {
    setLoading(true);
    const [pm, pr] = await Promise.all([
      supabaseDR.from('parts_master').select('*').order('mat_no'),
      // คอลัมน์เท่าที่ใช้สร้างดัชนี EC (egress คิดเป็นไบต์ — ห้าม select('*') ที่นี่)
      supabaseDR.from('dr_products').select('id, mat_no, superseded_by, superseded_at'),
    ]);
    setParts(pm.data || []);
    setEcIx(buildEcIndex(pr.data || []));
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const filtered = useMemo(() => {
    let r = parts;
    if (prefixFilter) r = r.filter(p => matMatches(p.mat_no, prefixFilter));
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter(p =>
        p.part_name?.toLowerCase().includes(q) ||
        p.mat_no?.toLowerCase().includes(q) ||
        p.part_no?.toLowerCase().includes(q) ||
        p.supplier?.toLowerCase().includes(q)
      );
    }
    if (hideOld) r = r.filter(p => !ecOf(ecIx, p.mat_no)?.supersededByMat);
    return r;
  }, [parts, search, prefixFilter, hideOld, ecIx]);

  /* นับจากชุดที่ "ผ่านตัวกรองอื่นแล้ว" เพื่อให้เลขบนปุ่มตรงกับที่จะถูกซ่อนจริง */
  const supersededCount = useMemo(() => {
    let r = parts;
    if (prefixFilter) r = r.filter(p => matMatches(p.mat_no, prefixFilter));
    if (search.trim()) {
      const q = search.toLowerCase();
      r = r.filter(p => p.part_name?.toLowerCase().includes(q) || p.mat_no?.toLowerCase().includes(q)
        || p.part_no?.toLowerCase().includes(q) || p.supplier?.toLowerCase().includes(q));
    }
    return countSuperseded(ecIx, r.map(p => p.mat_no));
  }, [parts, search, prefixFilter, ecIx]);

  function openNew() { setEditPart(null); setForm(EMPTY_PART); setImageFile(null); setShowModal(true); }
  function openEdit(p) { setEditPart(p); setForm({ ...EMPTY_PART, ...p }); setImageFile(null); setShowModal(true); }

  async function handleSave() {
    if (!form.mat_no.trim() || !form.part_name.trim()) { toast.error(tr("กรอก Mat SAP และ Part Name")); return; }
    setSaving(true);
    try {
      let imageUrl = form.image_url || null;
      if (imageFile) {
        setImageUploading(true);
        const fileExt = imageFile.name.split('.').pop();
        const fileName = `${Date.now()}.${fileExt}`;
        const { error: uploadError } = await supabaseDR.storage.from('product-images').upload(fileName, imageFile, uploadOpts());
        setImageUploading(false);
        if (uploadError) { toast.error(`${tr("อัปโหลดรูปไม่สำเร็จ")}: ${uploadError.message}`); return; }
        const { data: pub } = supabaseDR.storage.from('product-images').getPublicUrl(fileName);
        imageUrl = pub.publicUrl;
      }
      const payload = {
        mat_no: form.mat_no.trim(), part_name: form.part_name.trim(),
        part_no: (form.part_no || '').trim() || null, uom: normUom(form.uom, uomIdx) || DEFAULT_UOM,
        qty_per_pkg: form.qty_per_pkg !== '' ? Number(form.qty_per_pkg) : null,
        supplier: (form.supplier || '').trim() || null, note: (form.note || '').trim() || null,
        home_sloc: slocLabel(form.home_sloc) || null,
        is_active: form.is_active, image_url: imageUrl,
        material_cost: form.material_cost !== '' && form.material_cost != null ? Number(form.material_cost) : null,
        standard_cost: form.standard_cost !== '' && form.standard_cost != null ? Number(form.standard_cost) : null,
      };
      let err;
      if (editPart) {
        ({ error: err } = await supabaseDR.from('parts_master').update(payload).eq('id', editPart.id));
      } else {
        ({ error: err } = await supabaseDR.from('parts_master').insert(payload));
      }
      if (err) { toast.error(err.message); return; }
      // อัปโหลดรูปใหม่ + DB update สำเร็จแล้ว ค่อยลบไฟล์รูปเดิมทิ้ง กันไฟล์กำพร้าใน storage (best-effort)
      if (imageFile && editPart?.image_url && editPart.image_url !== imageUrl && editPart.image_url.includes('/product-images/')) {
        const stillUsed = parts.some(p => p.id !== editPart.id && p.image_url === editPart.image_url);
        const oldPath = decodeURIComponent(editPart.image_url.split('/product-images/')[1] || '');
        if (!stillUsed && oldPath) {
          // URL รูปแชร์ข้ามตารางกับ dr_products ได้ (backfill/sync 2026-08-06) — เช็คฝั่ง product ก่อนลบไฟล์เสมอ
          supabaseDR.from('dr_products').select('id', { count: 'exact', head: true }).eq('image_url', editPart.image_url)
            .then(({ count }) => { if (!count) supabaseDR.storage.from('product-images').remove([oldPath]).catch(() => {}); });
        }
      }
      // ทะเบียนกลางเป็นเจ้าของรูป — เติมให้ product ของ mat เดียวกันที่ยังไม่มีรูป (ไม่ทับรูปที่ product ตั้งไว้เอง)
      if (imageFile && imageUrl && payload.mat_no) {
        const { data: dps } = await supabaseDR.from('dr_products').select('id, image_url').eq('mat_no', payload.mat_no);
        const emptyIds = (dps || []).filter(d => !d.image_url).map(d => d.id);
        /* เติมรูปให้สินค้าที่ยังไม่มี — งานหลักสำเร็จแล้ว ⇒ ล้มตรงนี้ไม่ล้มทั้ง flow
         แต่**ห้ามเงียบ** (QC audit 06/10) ไม่งั้นรูปไม่ขึ้นบนจอที่อ่าน dr_products โดยไม่มีร่องรอย */
      if (emptyIds.length) {
        const r = await supabaseDR.from('dr_products').update({ image_url: imageUrl }).in('id', emptyIds);
        if (r.error) toast.error(`${tr("บันทึกแล้ว แต่เติมรูปให้สินค้าไม่สำเร็จ")}: ${r.error.message}`);
      }
      }
      toast.success(editPart ? tr("อัปเดตสำเร็จ") : tr("เพิ่มพาร์ทสำเร็จ"));
      setShowModal(false);
      load();
    } catch (err) {
      toast.error((tr('เกิดข้อผิดพลาด') + ': ') + err.message);
    } finally {
      setSaving(false);
      setImageUploading(false);
    }
  }

  async function toggleActive(p) {
    // ยืนยันเฉพาะตอน "ปิดใช้งาน" พาร์ท — เปิดกลับไม่ต้องถาม
    if (p.is_active && !await askConfirm(`${tr("ปิดใช้งานพาร์ท")} "${p.part_no || p.mat_no || ''}" ?\n\n${tr("จะหายจากการเลือกใช้ (ข้อมูลเดิมยังอยู่ เปิดกลับได้")})`)) return;
    /* นับแถว — ปุ่มสลับสถานะ: 0 แถวแล้ว load() จะวาดค่าเดิมกลับมา = ดูเหมือนปุ่มกดไม่ติดโดยไม่มีคำอธิบาย */
    checkWriteRows(await supabaseDR.from('parts_master').update({ is_active: !p.is_active }).eq('id', p.id).select('id'), tr("เปิด/ปิดใช้งานพาร์ท"));
    load();
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* legend */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '10px 14px', background: 'var(--bg2-surf)', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', fontSize: 11 }}>
        {MAT_PREFIXES.map(m => (
          <span key={m.prefix} style={{ padding: '2px 10px', borderRadius: 'var(--r-lg)', background: `${tint(m.color, 'dim')}`, color: m.color, fontWeight: 700, fontFamily: 'monospace' }}>{tr(m.label)}</span>
        ))}
      </div>

      {/* toolbar */}
      <FilterBar>
        {supersededCount > 0 && (
          <button type="button" onClick={() => setHideOld(v => !v)}
            title={tr('rev เก่าที่ถูก EC แทนแล้ว — ของจริงอยู่ที่แท็บ Production')}
            style={{ ...btnSecondary, padding: '6px 12px', fontSize: 12, whiteSpace: 'nowrap',
              borderColor: hideOld ? 'var(--accent)' : 'var(--border)', color: hideOld ? 'var(--accent)' : 'var(--text2)' }}>
            {hideOld ? '☑' : '☐'} {tr('ซ่อน rev ที่ถูกแทนแล้ว (')}{supersededCount})
          </button>
        )}
        <select value={prefixFilter} onChange={e => setPFilter(e.target.value)}>
          <option value="">{tr(ALL.type)}</option>
          {MAT_PREFIXES.map(m => <option key={m.prefix} value={m.prefix}>{tr(m.label)}</option>)}
        </select>
        <SearchInput value={search} onChange={setSearch} fields="Part Name / Mat SAP / Part No. / Supplier" />
        <span className="spacer" />
        {canCreate && <>
          <button onClick={downloadPartsTemplate} style={{ ...btnSecondary, fontSize: 12 }}>CSV Template</button>
          <ImportButton k="parts_csv" tone="quiet" busy={csvImporting} onClick={() => csvRef.current?.click()} style={{ fontSize: 12 }} />
          <input ref={csvRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={handlePartsCsvUpload} />
          <button onClick={openNew} style={btnPrimary}>{tr('เพิ่มพาร์ท')}</button>
        </>}
      </FilterBar>

      {loading && <div style={{ textAlign: 'center', color: 'var(--muted)', padding: 30 }}>{tr('⏳ กำลังโหลด...')}</div>}

      {/* table */}
      {!loading && (
        <div className="table-sticky" style={{ overflowX: 'auto', borderRadius: 'var(--r-md)', border: '1px solid var(--border)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
            <thead style={{ background: 'var(--bg2)' }}>
              <tr>
                <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left' }}></th>
                <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left', whiteSpace: 'nowrap' }}>Mat SAP</th>
                <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left' }}>{tr('ชื่อพาร์ท')}</th>
                <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left' }}>Part No.</th>
                <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left' }}>UOM</th>
                <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'right' }}>Qty/Pkg</th>
                <th title={tr('ที่จัดเก็บหลัก (05/11) — สโตร์หยิบจากพื้นที่นี้')} style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left', whiteSpace: 'nowrap' }}>{tr('ที่จัดเก็บ')}</th>
                <th title={tr('Material Cost บาท/ชิ้น (raw mat)')} style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'right', whiteSpace: 'nowrap' }}>{tr('Mat ฿')}</th>
                <th title={tr('Standard Cost บาท/ชิ้น จากบัญชี (รวม mat+DL+OH+DP) — ใช้คิด cost saving')} style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'right', whiteSpace: 'nowrap' }}>{tr('Std ฿')}</th>
                <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'left' }}>Supplier</th>
                <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)', textAlign: 'center' }}>{tr('สถานะ')}</th>
                {canEdit && <th style={{ padding: '8px 12px', fontSize: 11, fontWeight: 800, color: 'var(--muted)' }}></th>}
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 && (
                <tr><td colSpan={canEdit ? 13 : 12} style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
                  {parts.length === 0 ? tr("ยังไม่มีข้อมูล — กด เพิ่มพาร์ท เพื่อเริ่มต้น") : tr("ไม่พบรายการที่ตรงเงื่อนไข")}
                </td></tr>
              )}
              {filtered.map(p => (
                <tr key={p.id} style={{ opacity: p.is_active ? 1 : 0.45, background: 'var(--card)' }}>
                  <td style={{ padding: '8px 12px', borderTop: '1px solid var(--border)' }}>
                    {p.image_url
                      ? <img src={p.image_url} alt="" loading="lazy" style={{ width: 32, height: 32, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)' }} />
                      : <div style={{ width: 32, height: 32, borderRadius: 'var(--r-md)', background: 'var(--bg2-surf)', border: '1px solid var(--border)' }} />
                    }
                  </td>
                  <td style={{ padding: '8px 12px', borderTop: '1px solid var(--border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: 800, color: matColor(p.mat_no) }}>{p.mat_no}</span>
                      {matClassOf(p.mat_no) && <span style={{ fontSize: 11, padding: '1px 6px', borderRadius: 'var(--r-md)', background: `${tint(matColor(p.mat_no), 'dim')}`, color: matColor(p.mat_no), fontWeight: 700 }}>{matLabel(p.mat_no)}</span>}
                    </div>
                    {/* 🔄 สถานะ revision — อ่านจาก dr_products (ของจริง) ไม่ได้เก็บซ้ำในทะเบียน
                        ไม่รู้จัก (ไม่มีใน Products) = ไม่พูดอะไร ห้ามเดาว่า "ล่าสุด" */}
                    {(() => {
                      const e = ecOf(ecIx, p.mat_no);
                      if (!e) return null;
                      if (e.supersededByMat) return (
                        <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 2, fontWeight: 700 }}
                          title={`${tr("ทำ EC ที่แท็บ")} Production${e.supersededAt ? ` · ${tr("มีผล")} ${e.supersededAt}` : ''}`}>
                          <Icon glyph="🔄" size="1em" /> {tr("ถูกแทนโดย")} <span style={{ fontFamily: 'monospace' }}>{e.supersededByMat}</span>
                          {e.supersededAt && ` · ${e.supersededAt}`}
                          {e.latestMat && e.latestMat !== e.supersededByMat &&
                            <> {tr('· ล่าสุด')} <span style={{ fontFamily: 'monospace' }}>{e.latestMat}</span></>}
                          {e.chainBroken && <span style={{ color: 'var(--muted)' }}> {tr('· ไล่สายต่อไม่ได้')}</span>}
                        </div>
                      );
                      if (e.replacesMat) return (
                        <div style={{ fontSize: 11, color: 'var(--accent)', marginTop: 2, fontWeight: 700 }}>
                          rev {tr("ล่าสุด · แทน")} <span style={{ fontFamily: 'monospace' }}>{e.replacesMat}</span>
                        </div>
                      );
                      return null;
                    })()}
                  </td>
                  <td style={{ padding: '8px 12px', fontSize: 13, color: 'var(--text)', fontWeight: 600, borderTop: '1px solid var(--border)' }}>{p.part_name}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text2)', fontFamily: 'monospace', borderTop: '1px solid var(--border)' }}>{p.part_no || '-'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12, color: 'var(--muted)', borderTop: '1px solid var(--border)' }}>{p.uom}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text2)', textAlign: 'right', fontFamily: 'monospace', borderTop: '1px solid var(--border)' }}>{p.qty_per_pkg ?? '-'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12, fontFamily: 'monospace', borderTop: '1px solid var(--border)', color: p.home_sloc ? 'var(--text2)' : 'var(--muted)' }}>{p.home_sloc || tr('ยังไม่ตั้ง')}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text2)', textAlign: 'right', fontFamily: 'monospace', borderTop: '1px solid var(--border)' }}>{p.material_cost != null ? Number(p.material_cost).toLocaleString() : '-'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12, color: p.standard_cost != null ? 'var(--accent)' : 'var(--text2)', fontWeight: p.standard_cost != null ? 700 : 400, textAlign: 'right', fontFamily: 'monospace', borderTop: '1px solid var(--border)' }}>{p.standard_cost != null ? Number(p.standard_cost).toLocaleString() : '-'}</td>
                  <td style={{ padding: '8px 12px', fontSize: 12, color: 'var(--text2)', borderTop: '1px solid var(--border)' }}>{p.supplier || '-'}</td>
                  <td style={{ padding: '8px 12px', textAlign: 'center', borderTop: '1px solid var(--border)' }}>
                    <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 'var(--r-md)', fontWeight: 700, background: p.is_active ? 'var(--green-dim)' : 'var(--red-dim)', color: p.is_active ? 'var(--green)' : 'var(--red)' }}>
                      {p.is_active ? tr("ใช้งาน") : tr("ปิดใช้")}
                    </span>
                  </td>
                  {canEdit && (
                    <td style={{ padding: '8px 12px', borderTop: '1px solid var(--border)', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button className="tbtn" onClick={() => openEdit(p)} style={{ ...btnSecondary, padding: '4px 10px', fontSize: 12 }}><Icon glyph="✏️" size="1em" /></button>
                        <button onClick={() => toggleActive(p)} title={p.is_active ? tr('ปิดใช้งาน') : tr('เปิดใช้งาน')}
                          style={{ ...btnSecondary, padding: '4px 10px', fontSize: 12, color: p.is_active ? 'var(--red)' : 'var(--green)' }}>
                          {p.is_active ? <><Icon glyph="🚫" size="1em" /></> : '✅'}
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ fontSize: 11, color: 'var(--muted)', textAlign: 'right' }}>
        {tr("แสดง")} {filtered.length} / {parts.length} {tr("รายการ")}
      </div>

      {/* ══ ADD / EDIT MODAL ══ */}
      {showModal && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(560px,100%)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)', marginBottom: 16 }}>
              {editPart ? <><Icon glyph="✏️" size="1em" /> {tr("แก้ไขพาร์ท")}</> : <><Icon glyph="➕" size="1em" /> {tr("เพิ่มพาร์ทใหม่")}</>}
            </div>

            {/* prefix hint */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
              {MAT_PREFIXES.map(m => (
                <button key={m.prefix} onClick={() => setForm(f => ({ ...f, mat_no: f.mat_no.startsWith(m.prefix) ? f.mat_no : m.prefix }))}
                  style={{ fontSize: 11, padding: '2px 10px', borderRadius: 'var(--r-md)', border: `1px solid ${m.color}`, background: form.mat_no.startsWith(m.prefix) ? `${tint(m.color, 'dim')}` : 'transparent', color: m.color, cursor: 'pointer', fontWeight: 700 }}>
                  {m.prefix}…
                </button>
              ))}
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Mat SAP * <span style={{ fontWeight: 500 }}>{tr('(ตัวเลข 8 หลัก)')}</span></label>
                  <input style={{ ...inputSt, fontFamily: 'monospace', color: matColor(form.mat_no) }}
                    value={form.mat_no} onChange={e => setForm(f => ({ ...f, mat_no: e.target.value }))}
                    placeholder={tr('เช่น 30051864')} />
                  {/* ทะเบียนกลางเก็บเฉพาะเลข SAP จริง (ชั้น OP ห้ามเข้าที่นี่) → เตือนได้โดยไม่มี false positive
                      ⚠️ เตือน ไม่บล็อก — ข้อมูลเก่า/เคสยกเว้นต้องยังบันทึกได้ */}
                  {form.mat_no.trim() && !isSapMat(form.mat_no) && (
                    <div style={{ fontSize: 11, color: 'var(--accent2)', marginTop: 4 }}>
                      ⚠ {tr("ไม่ใช่รูปแบบเลข MAT SAP (ตัวเลขล้วน 8 หลัก) — บันทึกได้ แต่ระบบจะไม่ติดป้ายประเภทวัสดุให้")}
                      {' '}· {tr("ถ้าเป็นขั้นตอนการผลิต ให้ไปติ๊ก รายการขั้นตอน ที่ฟอร์มสินค้า ไม่ใช่เพิ่มในทะเบียนนี้")}
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Part No.</label>
                  <input style={{ ...inputSt, fontFamily: 'monospace' }}
                    value={form.part_no} onChange={e => setForm(f => ({ ...f, part_no: e.target.value }))}
                    placeholder="Drawing / Internal No." />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Part Name *</label>
                <input autoFocus={!editPart} style={inputSt}
                  value={form.part_name} onChange={e => setForm(f => ({ ...f, part_name: e.target.value }))}
                  placeholder={tr('ชื่อพาร์ท')} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('รูปภาพพาร์ท')}</label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  {(imagePreview || form.image_url) && (
                    <img loading="lazy" src={imagePreview || form.image_url} alt="" style={{ width: 56, height: 56, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)' }} />
                  )}
                  <input type="file" accept="image/*" onChange={e => {
                    const f = e.target.files?.[0];
                    e.target.value = '';
                    if (f) setCropFile(f);
                  }} style={{ fontSize: 12, color: 'var(--text2)' }} />
                </div>
              </div>
              {cropFile && (
                <ImageCropModal file={cropFile} {...cropStd('item')} allowGif={false}
                  title={tr('จัดตำแหน่งรูปพาร์ทให้ตรงกรอบ')}
                  onCancel={() => setCropFile(null)}
                  onConfirm={f => { setImageFile(f); setCropFile(null); }} />
              )}
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>UOM</label>
                  <select style={inputSt} value={form.uom || ''} onChange={e => setForm(f => ({ ...f, uom: e.target.value }))}>
                    {/* ลิสต์จากทะเบียน `uom_units` (/products แท็บ 📏 หน่วยนับ) · ค่าเดิมนอกทะเบียนโชว์เป็น "ค่าเดิม" ไม่ขึ้นตัวแรกแทน */}
                    {uomOptions(uomIdx, form.uom).map(o => <option key={o.value} value={o.value}>{tr(o.label)}</option>)}
                  </select>
                  {uomState.failed && <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 3 }}>{registryFailText(tr("ทะเบียนหน่วยนับ"), uomState.stale)}</div>}
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Qty / Packaging</label>
                  <input type="number" min="1" step="any" style={inputSt}
                    value={form.qty_per_pkg} onChange={e => setForm(f => ({ ...f, qty_per_pkg: e.target.value }))}
                    placeholder={tr('จำนวนต่อกล่อง')} />
                </div>
              </div>
              {/* ต้นทุน/ชิ้น — ใช้คิด cost saving ของเสียใน /improvements (standard ชนะ material เสมอ) */}
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('Material Cost (บาท/ชิ้น)')}</label>
                  <input type="number" min="0" step="any" style={inputSt}
                    value={form.material_cost ?? ''} onChange={e => setForm(f => ({ ...f, material_cost: e.target.value }))}
                    placeholder={tr('ต้นทุนวัตถุดิบ (raw mat)')} />
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('Standard Cost (บาท/ชิ้น)')}</label>
                  <input type="number" min="0" step="any" style={inputSt}
                    value={form.standard_cost ?? ''} onChange={e => setForm(f => ({ ...f, standard_cost: e.target.value }))}
                    placeholder={tr('จากบัญชี (รวม mat+DL+OH+DP)')} />
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>Supplier</label>
                {/* 2026-09-08: เลือกจากทะเบียน suppliers (วัตถุดิบ/ผลิตเองขึ้นก่อน) — พิมพ์เองได้พร้อมป้าย · ค่าที่เก็บยังเป็นชื่อ text */}
                <SupplierSelect value={form.supplier || ''} kinds={['material', 'internal']}
                  onChange={r => setForm(f => ({ ...f, supplier: r.supplier }))}
                  placeholder={tr('ชื่อ Supplier / ผู้ผลิต')} inputStyle={inputSt} />
              </div>
              <div>
                {/* 🏠 05/11 (คำสั่ง user) — "ที่จัดเก็บหลัก" ของพาร์ท ≠ ไลน์ที่ผลิต · สโตร์หยิบจากที่นี่ แล้วส่งไปพื้นที่ของไลน์ที่เปิดใบผลิตแม่
                    เลือกได้เฉพาะรหัสสโตร์/คลัง (S/R/W) · ว่าง = ยังไม่ตั้ง (ระบบไม่เดาจากเลข MAT) */}
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('ที่จัดเก็บหลัก (สโตร์/คลัง)')}</label>
                <StorageLocSelect value={form.home_sloc || ''} kinds={STORE_SLOC_KINDS} allowFree={false}
                  onChange={v => setForm(f => ({ ...f, home_sloc: typeof v === 'string' ? v : (v?.code || '') }))}
                  placeholder={tr('เช่น S402 · R401 · W401')} inputStyle={inputSt} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('หมายเหตุ')}</label>
                <input style={inputSt}
                  value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
                <input type="checkbox" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                {tr('เปิดใช้งาน')}
              </label>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20 }}>
              <button onClick={() => setShowModal(false)} style={btnSecondary}>{tr('ยกเลิก')}</button>
              <BusyButton bare onClick={handleSave} busy={saving} busyLabel={imageUploading ? tr('กำลังอัปโหลดรูป...') : undefined} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>{tr('บันทึก')}</BusyButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
