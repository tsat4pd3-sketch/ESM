/* 📦 แผง BOM (`BOMPanel` + `OpStepsPanel`) ของหน้า /products (แยกจาก `src/pages/ProductMaster.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · แท็บสินค้า + สลับแท็บอยู่ที่ ProductMaster.jsx */
import { wrongFileText, ImportButton, importTool } from '../../components/ImportKit';   // 📥 ปุ่มนำเข้ามาตรฐาน (UI §6.44)
import { rowsFromText, whichImport, importLabel } from '../../utils/importRegistry';
import { useMemo, useState, useRef, useCallback, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { supabaseDR } from '../../supabaseClient';
import { loadStorageLocations } from '../../utils/useStorageLocations';
import { invalidateTable } from '../../utils/masterInvalidate';
import { toast } from '../../components/Toast';
import useIsMobile from '../../utils/useIsMobile';
import { loadOpInfo, opInfoSync } from '../../utils/opItems';
import LineSelect from '../../components/LineSelect';
import useProductionLines from '../../utils/useProductionLines';
import { useUomUnitsState } from '../../utils/useUomUnits';
import { buildUomIndex, DEFAULT_UOM, normUom } from '../../utils/uom';
import BomTreeView from '../../components/BomTreeView';
import { decodeSapExport, parseSapBom, splitSapBySheet, diffSapBom, missingInPartsMaster } from '../../utils/sapBomImport';
import { learnPartNoVocab, proposePartNos } from '../../utils/partNoExtract';
import { buildBomIndex, byItemNo, explodeBom, directSheetRows, moveBomLine, nextItemNo, itemNoLabel, uomLabel } from '../../utils/bomTree';
import { slocLabel, slocValid, SLOC_FORMAT_HINT, slocKindMeta } from '../../utils/storageLoc';
import { checkWriteRows, checkWrite } from '../../utils/dbWrite';
import { opInputsOf, isFirstOpInChain, opDriftAgainstSap } from '../../utils/opInputs';   // 🔩 ขั้น OP กินอะไร (08/11)
import { opFamilyKey } from '../../utils/partGroup';
import { bomKidsOf } from '../../lib/lineDemandSync';
import SearchInput from '../../components/SearchInput';
import { usePageTools } from '../../components/Page';
import Segmented from '../../components/Segmented';
import { ALL } from '../../utils/filterLabels';
import { DeleteButton } from '../../components/IconButton';
import NoticeBar from '../../components/NoticeBar';
import { tr, dateLocale } from '../../utils/i18n';
import { statusColor, tint } from '../../utils/statusTone';
import { fetchAllPages } from '../../utils/fetchByIds';            // คิวรีที่ต้องการ shape เอง (bom_items)
import { askConfirm } from '../../utils/askConfirm';
import { PartsPickModal, TD, TH, btnPrimary, btnSecondary, inputSt } from './shared';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

/** คีย์ MAT มาตรฐานของหน้านี้ — ตัดช่องว่าง + ตัวพิมพ์ใหญ่ (ใช้ร่วมหลายฟังก์ชัน) */
const upMat = (m) => String(m ?? '').trim().toUpperCase();

/* ═══════════════════════════════════════════════════════════════
   BOM PANEL — ฝัง tab ใน Product Master
   Add mode: picker จาก parts_master → กรอกแค่ qty_per_unit
   Edit mode: แก้ qty_per_unit / qty_per_pkg ของ bom row
═══════════════════════════════════════════════════════════════ */
const EMPTY_BOM = { qty_per_unit: 1, qty_per_pkg: '', note: '', source_line: '', item_no: '', storage_location: '', op_no: '' };

/* 🔩 ขั้น OP ของพาร์ทนี้ — โชว์ในหน้า BOM ของแม่ (08/11 · คำสั่ง user "ต้องไม่แยกกับบอมหลัก" · เลือกทาง ก)
   · ข้อมูลยังเก็บที่ "ใบของขั้น" (`bom_items.product_id` = แถว OP) เหมือนกฎ 15/09 — ใบแม่ = BOM SAP ไม่แตะ
   · ของที่ขั้นกิน = ใบของขั้น → ไม่มี + แม่มีลูกตัวเดียว = ลูกตัวนั้น → ไม่งั้น "ยังไม่ผูก" (`opInputsOf` · utils/opInputs.js)
   · เพิ่ม/ลบได้จากหน้านี้ (สิทธิ์ `products:edit` = PE + supervisor ขึ้นไป) · เลือกได้เฉพาะลูกชั้น 1 ของแม่
     ของที่ขั้นใส่เพิ่มนอก BOM แม่ (delta เช่นนัทของขั้น) → ปุ่มเปิดใบของขั้น */
/* 🔐 `guard` = กฎชั้น ③ ของหน้าแม่ที่ผูกไลน์ของพาร์ทไว้แล้ว — **ส่งแค่ `canEdit` ไม่พอ**
   (แผงลูกจะเขียน `bom_items` ข้ามหน่วยงานได้ · กฎ "หน้าแม่ที่มีกฎแล้วต้องส่งกฎลงแผงลูก")
   เงื่อนไข render ปุ่มไม่ใช่ด่าน — ต้องเช็คในฟังก์ชันที่เขียน DB จริง (QC audit 09/11) */
function OpStepsPanel({ parent, products, bomIx, parentKids, canEdit, guard, fullName, onChanged, onOpenSheet }) {
  const up = (m) => String(m ?? '').trim().toUpperCase();
  const ops = useMemo(() => (products || [])
    .filter(p => p._op && p.is_active !== false && up(p._op.parent) === up(parent?.mat_no))
    .sort((a, b) => (a._op.seq ?? 1e9) - (b._op.seq ?? 1e9) || String(a.mat_no).localeCompare(String(b.mat_no))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [products, parent?.mat_no]);
  const [adding, setAdding] = useState(null);   // op.id ที่กำลังเลือกของ
  const [pick, setPick] = useState({});          // mat → qty
  const [busy, setBusy] = useState(false);
  if (!parent?.mat_no || !ops.length) return null;
  const save = async (op) => {
    const rows = Object.entries(pick).filter(([, q]) => Number(q) > 0).map(([mat, q]) => {
      const k = parentKids.find(x => up(x.mat_no) === up(mat));
      return { product_id: op.id, mat_no: k?.mat_no || mat, part_name: k?.part_name || null, part_no: k?.part_no || null,
        uom: k?.uom || null, qty_per_unit: Number(q), is_active: true, created_by: fullName, updated_at: new Date().toISOString() };
    });
    if (!rows.length) { toast.error(tr("เลือกของที่ขั้นนี้กินอย่างน้อย 1 รายการ")); return; }
    if (!guard?.(`${tr("ของที่ขั้น")} ${op.mat_no} ${tr("กิน")}`)) return;
    setBusy(true);
    const res = await supabaseDR.from('bom_items').insert(rows).select('id');
    setBusy(false);
    if (!checkWriteRows(res, `${tr("ผูกของที่ขั้น")} ${op.mat_no} ${tr("กิน")}`)) return;
    toast.success(`${op.mat_no}: ${tr("ผูกของที่ขั้นนี้กิน")} ${rows.length} ${tr("รายการแล้ว")}`);
    setAdding(null); setPick({});
    onChanged?.();
  };
  const remove = async (op, row) => {
    if (!guard?.(`${tr("ของที่ขั้น")} ${op.mat_no} ${tr("กิน")}`)) return;
    if (!await askConfirm(`${tr("เอา")} ${row.mat_no} ${tr("ออกจาก \"ของที่ขั้น")} ${op.mat_no} ${tr("กิน\"?\\n\\n(ไม่แตะ BOM ของแม่")} ${parent.mat_no})`)) return;
    setBusy(true);
    const res = await supabaseDR.from('bom_items').delete().eq('id', row.id).select('id');
    setBusy(false);
    if (!checkWriteRows(res, `${tr("เอา")} ${row.mat_no} ${tr("ออกจากขั้น")} ${op.mat_no}`)) return;
    onChanged?.();
  };
  const fmtQ = (q) => Number(q).toLocaleString(dateLocale(), { maximumFractionDigits: 3 });
  return (
    <div style={{ background: 'var(--bg2-surf)', border: '1px solid var(--blue-line)', borderRadius: 'var(--r-md)', padding: '10px 12px', marginBottom: 12 }}>
      <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text)' }}>{<><Icon glyph="🔩" size="1em" /> {tr('ขั้น OP ของพาร์ทนี้ (')}</>}{ops.length})
        <span style={{ fontWeight: 400, fontSize: 11.5, color: 'var(--muted)' }}> · {tr("ขั้นที่ SAP มองไม่เห็น — เปิดใบขั้นนี้ = เบิกของที่ขั้นกิน · เปิดใบ")} {parent.mat_no} = {tr("ไม่เบิกของที่ขั้นกินไปแล้วซ้ำ · BOM SAP ของแม่ไม่ถูกแก้")}</span>
      </div>
      {ops.map(op => {
        const own = bomIx.bomOf(op.mat_no, op.id);
        const r = opInputsOf({ ownKids: own, parentKids, firstInChain: isFirstOpInChain({ op_seq: op._op.seq }, ops.map(o => ({ op_seq: o._op.seq }))) });
        const ownSet = new Set(own.map(x => up(x.mat_no)));
        const choices = parentKids.filter(k => !ownSet.has(up(k.mat_no)));
        return (
          <div key={op.id} style={{ marginTop: 8, padding: '8px 10px', borderRadius: 'var(--r-md)', background: 'var(--card-surf)', border: '1px solid var(--border)' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}>
              <b style={{ color: 'var(--blue)' }}><Icon glyph="🔩" size="1em" /> {op.mat_no}</b>
              <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{op.name || ''}{op.line_name ? ` · ${op.line_name}` : ''}{op._op.seq != null ? ` · ${tr("ลำดับ")} ${op._op.seq}` : ''}</span>
              <span style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
                {canEdit && choices.length > 0 && adding !== op.id && (
                  <button className="pg-btn" disabled={busy} onClick={() => { setAdding(op.id); setPick({}); }}>{tr('+ เลือกของที่ขั้นนี้กิน')}</button>
                )}
                <button className="pg-btn" onClick={() => onOpenSheet?.(op.mat_no)} title={tr('ของที่ขั้นใส่เพิ่มนอก BOM แม่ (เช่นนัทของขั้น) แก้ที่ใบของขั้น')}>{tr('เปิดใบของขั้น')}</button>
              </span>
            </div>
            <div style={{ marginTop: 5, fontSize: 12, lineHeight: 1.7 }}>
              {r.via === 'op_bom' && own.map(x => (
                <div key={x.id || x.mat_no} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <span>└ {x.part_name ? `${x.part_name} · ` : ''}<span style={{ fontFamily: 'monospace' }}>MAT {x.mat_no}</span> × {fmtQ(x.qty_per_unit)}</span>
                  {canEdit && x.id && <BusyButton disabled={busy} onClick={() => remove(op, x)} title={tr('เอาออกจากขั้นนี้ (ไม่แตะ BOM แม่)')}>✕</BusyButton>}
                </div>
              ))}
              {r.via === 'auto_single' && (
                <div style={{ color: 'var(--text2)' }}>└ {r.kids[0].part_name ? `${r.kids[0].part_name} · ` : ''}<span style={{ fontFamily: 'monospace' }}>MAT {r.kids[0].mat_no}</span> × {fmtQ(r.kids[0].qty_per_unit)}
                  <span style={{ color: 'var(--muted)' }}> {tr('— อัตโนมัติ (แม่มีลูกตัวเดียว)')}</span></div>
              )}
              {r.via === 'from_prev' && (
                <div style={{ color: 'var(--muted)' }}>└ {tr("รับชิ้นงานต่อจากขั้นก่อนหน้าในโซ่ (ลำดับน้อยกว่า) — ไม่กินลูกของแม่เพิ่ม · ถ้าขั้นนี้ใส่ของเพิ่ม กด \"เปิดใบของขั้น")}"</div>
              )}
              {r.via === 'unset' && (
                <div style={{ color: 'var(--red)', fontWeight: 700 }}>{tr('⚠ ยังไม่ได้ผูกว่าขั้นนี้กินอะไร — เปิดใบขั้นนี้จะไม่เบิกของให้ (แม่มีลูก')} {parentKids.length} {tr("ตัว ระบบไม่เดา")})</div>
              )}
            </div>
            {adding === op.id && (
              <div style={{ marginTop: 6, padding: '8px 10px', borderRadius: 'var(--r-md)', background: 'var(--bg3)' }}>
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 4 }}>{tr('เลือกจากลูกชั้น 1 ของ')} {parent.mat_no} · {tr("จำนวนต่อชิ้นตั้งต้น = ตาม BOM แม่")}</div>
                {choices.map(k => {
                  const on = pick[k.mat_no] != null;
                  return (
                    <label key={k.mat_no} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12, padding: '2px 0' }}>
                      <input type="checkbox" checked={on} style={{ width: 'auto' }}
                        onChange={e => setPick(p => { const n = { ...p }; if (e.target.checked) n[k.mat_no] = k.qty_per_unit ?? 1; else delete n[k.mat_no]; return n; })} />
                      <span style={{ flex: 1 }}>{k.part_name ? `${k.part_name} · ` : ''}<span style={{ fontFamily: 'monospace' }}>MAT {k.mat_no}</span></span>
                      {on && <input type="number" min="0" step="any" value={pick[k.mat_no]} style={{ width: 90 }}
                        onChange={e => setPick(p => ({ ...p, [k.mat_no]: e.target.value }))} />}
                    </label>
                  );
                })}
                <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
                  <BusyButton disabled={busy} onClick={() => save(op)}>{<><Icon glyph="💾" size="1em" /> {tr('บันทึก')}</>}</BusyButton>
                  <button className="pg-btn" disabled={busy} onClick={() => { setAdding(null); setPick({}); }}>{tr('ยกเลิก')}</button>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* `guard(lineName, what)` = กฎชั้น ③ จากหน้าแม่ (`pGuard`) — แผงนี้ส่งต่อให้ `OpStepsPanel`
   (BOM ของพาร์ทเองยังเป็น legacy ที่ไม่มีชั้น ③ · บันทึกไว้ใน permission-scope-audit.md) */
export function BOMPanel({ canCreate, canEdit, mayDelete, fullName, guard }) {
  /* 📏 ทะเบียนหน่วยนับ — ทุกจุดที่เขียนหน่วยลงฐานผ่าน normUom (EA/pcs → PC · utils/uom.js) */
  const uomState = useUomUnitsState();
  const uomIdx = useMemo(() => buildUomIndex(uomState.rows), [uomState.rows]);
  const isMobile = useIsMobile(); // ≤768px: two-pane ยุบเป็นคอลัมน์เดียว (desktop ไม่เปลี่ยน)
  const plLines = useProductionLines(); // ทะเบียนไลน์ (LINE_COLUMNS) สำหรับ <LineSelect> ช่อง source_line (2026-09-07)
  const [products, setProducts]     = useState([]);
  const [selProduct, setSelProduct] = useState(null);
  const [items, setItems]           = useState([]);
  const [counts, setCounts]         = useState({});
  /* 🌳 index ของต้นไม้ BOM ทั้งฐาน (จาก buildBomIndex) — เก็บทั้งก้อน ไม่แบนเป็น map เอง
     เพราะ `parent_mat` ต้องรู้ "ใบไหน" ด้วย (sheetFor) ไม่งั้นข้ามใบแล้วต้นไม้ระเบิด (21/09) */
  const [bomIx, setBomIx] = useState(() => buildBomIndex([], {}));
  const [slocs, setSlocs]           = useState([]);     // ทะเบียนรหัสคลัง (storage_locations)
  const [slocUsed, setSlocUsed]     = useState([]);     // รหัสที่ถูกใช้ใน BOM จริง (เผื่อมีที่ยังไม่ลงทะเบียน)
  const [showTree, setShowTree]     = useState(true);   // 🌳 กางโครงแบบ SAP
  /* 🔍 "มุมมองพาร์ทนี้" — กดเลข MAT ที่ **ยังไม่มีใบ BOM ของตัวเอง** แล้วกางเป็นตัวตั้งต้น
     ลูกของมันถูกกรอกไว้ในใบอื่น (เคสจริง 14/10: 20058483 ลูกอยู่ในใบ 20058498)
     ⚠️ ไม่ใช่ "ใบ" — แก้ไม่ได้จากตรงนี้ ต้องไปแก้ที่ใบที่กรอกไว้ (จอต้องเขียนบอกให้ชัด) */
  const [partView, setPartView]     = useState(null);   // { mat, sheetId, sheets:[{sheetId,count,isOwn}] }
  const [borrowSheet, setBorrowSheet] = useState(null);  // ใบที่เลือกดู ตอน "ใบนี้ว่าง แต่ใบอื่นกรอกลูกไว้" 
  const [partsMaster, setPartsMaster] = useState([]);   // catalog กลาง
  const [search, setSearch]         = useState('');
  const [loading, setLoading]       = useState(false);
  const [showPicker, setShowPicker] = useState(false);  // modal เลือกพาร์ท
  const [pickerQ, setPickerQ]       = useState('');     // ค้นหาใน picker
  const [pickerSel, setPickerSel]   = useState([]);     // รายการที่เลือก [{part, qty_per_unit}]
  /* 🌳 เพิ่มเข้าไป "ใต้ตัวไหน" ('' = ชั้น 1) — จำเป็นตั้งแต่ BOM มีชั้น (2026-09-21)
     เคสจริงที่หน้างานแจ้ง: คอยล์ 50027085 ต้องอยู่ใต้ทั้ง 20058490 (RH) และ 20058491 (LH)
     ข้างละ 0.321 KG ตาม SAP — ถ้าไม่เลือกแม่ได้ ก็เพิ่มตัวที่ 2 ไม่ได้เลย */
  const [pickerParent, setPickerParent] = useState('');
  const [showEdit, setShowEdit]     = useState(false);  // modal แก้ไข bom row
  const [slocFree, setSlocFree]     = useState(false);  // true = พิมพ์รหัสคลังเอง (ไม่เลือกจากทะเบียน)
  const [editItem, setEditItem]     = useState(null);
  const [form, setForm]             = useState(EMPTY_BOM);
  const [saving, setSaving]         = useState(false);
  const [showCopyBom, setShowCopyBom] = useState(false);
  const [copySource, setCopySource]   = useState('');
  const [copying, setCopying]         = useState(false);
  /* 📥 นำเข้า BOM จาก SAP (2026-10-01) — ไฟล์ที่ SAP คายมาเป็น TSV UTF-16LE ตั้งนามสกุล .xls
     กฎ/ตัวแกะอยู่ `src/utils/sapBomImport.js` ที่เดียว (pure + มีเทส) ห้ามแกะเองในหน้า */
  const sapFileRef = useRef(null);
  const [sapImp, setSapImp]   = useState(null);   // { parsed, diff, miss, target, curRows }
  const [sapBusy, setSapBusy] = useState(false);
  /* 🏷️ Part No. ที่ "ระบบเสนอ" จากข้อความชื่อ — { [MAT]: { value, use, hit } }
     user 05/10: SAP ไม่มีคอลัมน์ part no. เบอร์ลูกค้าถูกพิมพ์ปนอยู่ใน Object description
     🔴 เป็นแค่ข้อเสนอ — ไม่ติ๊ก = ไม่เขียน · แก้ค่าในช่องได้ (กฎ "ระบบเสนอ คนตัดสิน") */
  const [sapPn, setSapPn] = useState({});
  /* ✅ 19/11: ติ๊กเลือกทีละบรรทัด (user: "PE ไล่ตัดสินทีละบรรทัด") — { [`${sheet_id}|${MAT}`]: bool }
     แถวใหม่ = ติ๊กให้ · แถวที่ ESM เขียนไม่ตรง SAP = **ไม่ติ๊ก** ต้องมีคนเลือกเอง */
  const [sapPick, setSapPick] = useState({});
  /* 🧩 มาจากปุ่มลัด/worklist ฝั่งแท็บสินค้า (?tab=bom&mat=…) — เลือกแถวให้เลย ไม่ต้องไล่หาในลิสต์ 100+ แถว
     ใช้ mat_no เป็นคีย์ (ไม่ใช่ id) เพราะ mat คือสิ่งที่คนเห็นบนใบของเสีย/หน้าจออื่น */
  const [sp, setSp] = useSearchParams();
  const focusMat = sp.get('mat');
  /* 🔩 แยกชั้นขั้นตอน (OP) ออกจากลิสต์พาร์ท (user 2026-09-16: "ยังปนอยู่ใน BOM เลย")
     default = 'part' เพราะคนส่วนใหญ่มาแก้ BOM ของพาร์ทจริง · OP ยังเข้าถึงได้จากชิป 🔩
     ⚠️ ห้ามกรอง OP ทิ้งถาวร — ขั้นตอนต้องมีสูตรของตัวเอง ไม่งั้นตัดของเสียเป็นเลข SAP ไม่ได้
        (ดู src/utils/scrapExplode.js) · worklist/ลิงก์ ?mat= ที่ชี้ OP จะสลับชิปให้เอง */
  const [kind, setKind] = useState('part');

  const loadAll = useCallback(async () => {
    /* ดึง BOM ทั้งฐาน (459 แถว) ไม่ใช่แค่ product ที่เลือก — ต้องใช้ไล่โครงหลายชั้น
       (ลูกที่เป็น product เองมี BOM ของตัวเอง = ชั้นถัดไป)
       item_no/storage_location เป็นคอลัมน์ใหม่ → ยังไม่ apply migration ต้องถอยไปชุดเดิม ห้ามให้ทั้งแท็บพัง */
    // ⚠️ ต้องมี `id` — ปุ่มลบ "แถวนับซ้ำ" ในจอต้นไม้ลบด้วย id ของบรรทัด (ไม่มี id = ปุ่มหายเงียบ)
    const BOM_FULL = 'id, product_id, mat_no, part_name, qty_per_unit, uom, item_no, storage_location, parent_mat, op_no';
    const BOM_SLIM = 'id, product_id, mat_no, part_name, qty_per_unit, uom';
    /* 🔴 ต้องแบ่งหน้า — วัดจริง 15/10: bom_items = **653 แถว** (ก.ย. 506) โตเข้าใกล้เพดาน 1,000
       ทะลุแล้ว = ต้นไม้ BOM ขาดแถวเงียบๆ แล้วจอ "แถวนับซ้ำ"/ชิปจำนวนพาร์ทตอบผิดตามกัน */
    const bomPaged = (cols) => fetchAllPages(() => supabaseDR.from('bom_items').select(cols).eq('is_active', true));
    const fetchBom = async () => {
      const r = await bomPaged(BOM_FULL);
      /* คอลัมน์ใหม่ยังไม่ apply migration = 42703 ⇒ ถอยไปชุดคอลัมน์พื้นฐาน (พฤติกรรมเดิม) */
      const r2 = /column .* does not exist|42703/.test(r.error || '') ? await bomPaged(BOM_SLIM) : r;
      return { data: r2.rows, error: r2.error ? { message: r2.error } : null };
    };
    const [{ data: prods }, { data: boms }, { data: parts }, opMap, { data: locs }] = await Promise.all([
      // is_operation = ต้องรู้ว่า "ใบนี้เป็นขั้นงานไหม" (ใบขั้นงานห้ามเอาไปเทียบกับใบพาร์ท)
      supabaseDR.from('dr_products').select('id, name, code, mat_no, p_no, customer, line_name, is_operation').eq('is_active', true).order('line_name').order('name'),
      fetchBom(),
      supabaseDR.from('parts_master').select('*').eq('is_active', true).order('part_name'),
      loadOpInfo(),
      // ทะเบียนรหัสคลัง = master → cache กลาง (ห้ามยิงตรง · ดู utils/useStorageLocations.js)
      //   loader คืน "ทุกแถว" รวม inactive แล้วเรียงมาให้ ⇒ กรอง is_active ฝั่งนี้เอง
      //   (ตารางยังไม่ apply migration = loader คืน [] เอง ลิสต์ว่างแต่ยังพิมพ์รหัสเองได้ ไม่ตัน)
      loadStorageLocations(),
    ]);
    setSlocs((locs || []).filter(l => l.is_active));
    // รหัสที่ถูกใช้ใน BOM จริง — เอาไว้เทียบว่ามีตัวไหน "ยังไม่ลงทะเบียน" (ห้ามซ่อน)
    setSlocUsed([...new Set((boms || []).map(b => slocLabel(b.storage_location)).filter(Boolean))].sort());
    /* 🔩 รายการขั้นตอน (OP) อยู่ในลิสต์ด้วย — **เปลี่ยนกฎ 2026-09-15 (คำสั่ง user)**
       เดิมกรองทิ้งเพราะ "OP ไม่ใช่พาร์ทจริง ห้ามมี BOM" แต่พอของเสียหลุดที่ขั้นนั้น ใบ scrap
       พิมพ์เลขขั้นที่ SAP ไม่มี → สโตร์ตัดสต๊อกไม่ได้ และจะตัดตัวมันเองก็ไม่ได้ (ยังไม่เคยเข้าคลัง)
       ⇒ ขั้นต้องบอกได้ว่า "กินอะไรเข้าไป" · ดู src/utils/scrapExplode.js + docs/modules/scrap-report.md
       ⚠️ กฎที่ยังอยู่เหมือนเดิม: **ห้ามเอา OP ไปเป็น "ลูก" ในสูตรของใครอีกที** (picker ลูกอ่านจาก
          parts_master ซึ่งไม่มีแถว OP อยู่แล้ว) — ขั้นก่อนหน้าใช้วิธีไล่สายจาก op_seq ไม่ใช่ผูกเป็นลูก */
    setProducts((prods || []).map(p => (opMap[p.mat_no] ? { ...p, _op: opMap[p.mat_no] } : p)));
    setPartsMaster(parts || []);
    const c = {};
    (boms || []).forEach(b => { c[b.product_id] = (c[b.product_id] || 0) + 1; });
    setCounts(c);
    /* ต้นไม้ BOM — **ผ่าน buildBomIndex เท่านั้น** (utils/bomTree · 2026-09-16)
       ห้ามประกอบต้นไม้เองในหน้า และห้ามแบน index เป็น map ธรรมดา (ทิ้งขอบเขต "ใบ" = ระเบิด) */
    const matOf = {}; (prods || []).forEach(p => { matOf[p.id] = p.mat_no; });
    setBomIx(buildBomIndex(boms || [], matOf));
  }, []);

  const loadItems = useCallback(async (productId) => {
    if (!productId) { setItems([]); return; }
    setLoading(true);
    const { data, error } = await supabaseDR.from('bom_items')
      .select('*').eq('product_id', productId).eq('is_active', true).order('mat_no');
    setLoading(false);
    if (error) { toast.error(error.message); return; }
    /* 📍 เรียงตาม "เลขรายการ" แบบใบ BOM ของ SAP (0010/0020/…) แล้วค่อย mat_no
       ⚠️ เรียงฝั่ง client ไม่ใช่ .order('item_no') — ยังไม่ apply migration = ไม่มีคอลัมน์ = query พังทั้งใบ
       byItemNo ดันแถวที่ยังไม่ตั้งเลขไปท้าย (ไม่ใช่ขึ้นก่อนเพราะ null) */
    setItems([...(data || [])].sort(byItemNo));
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);
  useEffect(() => { loadItems(selProduct?.id); }, [selProduct, loadItems]);
  // เปลี่ยนใบ = ปิด "มุมมองพาร์ท" เสมอ (ไม่งั้นค้างข้ามใบ แล้วคนอ่านว่าเป็นของใบใหม่)
  useEffect(() => { setPartView(null); setBorrowSheet(null); }, [selProduct?.id]);
  /* เลือกแถวตาม ?mat= แล้วล้าง param ทิ้ง (กันค้าง — กดแถวอื่นแล้ว refresh จะเด้งกลับตัวเก่า)
     ⚠️ หาไม่เจอต้องบอก ห้ามเงียบ: mat ที่ปิด is_active อยู่จะไม่อยู่ในลิสต์นี้ (loadAll กรอง is_active) */
  useEffect(() => {
    if (!focusMat || !products.length) return;
    const k = focusMat.trim().toUpperCase();
    const hit = products.find(p => (p.mat_no || '').trim().toUpperCase() === k);
    // ลิงก์จาก worklist ชี้ขั้นตอน (OP) — ชิป 'พาร์ท' จะซ่อนมันไว้ ต้องสลับให้ ไม่งั้นกดแล้ว "หาย"
    if (hit) { setSelProduct(hit); setSearch(focusMat); if (hit._op) setKind('op'); }
    else toast.error(`${tr("ไม่พบ")} "${focusMat}" ${tr("ในลิสต์ BOM — อาจถูกปิดใช้งาน (is_active=false) อยู่")}`);
    const next = new URLSearchParams(sp);
    next.delete('mat');
    setSp(next, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusMat, products.length]);

  // picker: filter parts_master
  /* 🏭 ของที่เลือกเข้ามาใน BOM ได้ = **ทะเบียนชิ้นส่วน + พาร์ทที่เราผลิตเอง**
     user 21/09: *"BOM ยังเพิ่มพาร์ทหลักไม่ได้"* — เดิม picker อ่านแค่ `parts_master`
     ⇒ พาร์ทที่เป็นสินค้าผลิตเอง (2xxxx ใน dr_products) ที่ยังไม่ได้ลงทะเบียน **เลือกไม่ได้เลย**
     วัดจริง 21/09: 20 สินค้าไม่อยู่ใน parts_master ⇒ เอาไปเป็นลูกใน BOM ของใครไม่ได้สักใบ
     ⚠️ ชั้น OP (`_op`) ไม่เข้าลิสต์ — กฎเหล็ก "OP ห้ามเป็นลูกใน BOM ของใคร" (docs/modules/oee.md) */
  const pickerSource = useMemo(() => {
    const k = (m) => (m || '').trim().toUpperCase();
    const inPm = new Set(partsMaster.map(x => k(x.mat_no)));
    const made = products
      .filter(pr => pr.mat_no && !pr._op && !inPm.has(k(pr.mat_no)) && pr.id !== selProduct?.id)
      .map(pr => ({
        id: `made:${pr.id}`, mat_no: pr.mat_no, part_name: pr.name || '',   // 🔴 ไม่มีชื่อ = ว่าง ห้ามเติมเลข MAT แทนชื่อ (ด่าน regressionGuards)
        part_no: pr.p_no || '', supplier: pr.customer || '', uom: DEFAULT_UOM, qty_per_pkg: null,
        _made: true,                       // ← ยังไม่อยู่ในทะเบียน ลงให้ตอนบันทึก
      }));
    return [...partsMaster, ...made];
  }, [partsMaster, products, selProduct?.id]);

  /* 🔴 กันซ้ำที่ต้นทาง (step 2 ของ workflow · user 21/09)
     user อธิบายต้นเหตุ: *"สมมติ 10011 มีลูก 20011 30011 ไปสร้าง product เบอร์ 10011 ก่อน ก็จะมีบอม
     2 ตัว และพอไปสร้าง product เบอร์ 20011 ก็จะมีบอม 30011 เป็นลูกซ้ำ ซึ่งผิด"*
     ⇒ ของที่อยู่ใน "ชั้นลึก" ของใบนี้อยู่แล้ว ถ้าเอามาใส่ชั้น 1 อีก = นับซ้ำ
     เดิมระบบรู้ตัวตอน**กางต้นไม้ทีหลัง** (แถบแดง + ปุ่มลบ) ⇒ ตามเก็บไม่ทัน
     ตอนนี้บอกตั้งแต่ตอนเลือก — **เตือน ไม่บล็อก** (ของบางตัวใช้ทั้งใน sub-assy และที่ FG ตรงๆ ได้จริง) */
  const deepMats = useMemo(() => {
    if (!selProduct?.mat_no) return new Map();
    const t = explodeBom(selProduct.mat_no, bomIx.bomOf, { sheetFor: bomIx.sheetFor });
    const m = new Map();
    t.rows.forEach(r => {
      if (r.level <= 1 || !r.mat_no) return;
      const k = (r.mat_no || '').trim().toUpperCase();
      if (!m.has(k)) m.set(k, r.parent);
    });
    return m;
  }, [selProduct?.mat_no, bomIx]);

  const pickerFiltered = useMemo(() => {
    const q = pickerQ.trim().toLowerCase();
    /* ซ่อนเฉพาะที่มีอยู่ "ใต้ตัวแม่เดียวกัน" แล้ว — ตัวเดียวกันใต้แม่คนละตัวเพิ่มได้ (ตรงกับ SAP)
       ⚠️ เดิมซ่อนทั้งใบ ⇒ หน้างานแจ้ง "เพิ่ม 50027085 ใต้ 20058491 ไม่ได้ เลข Mat ซ้ำ" */
    const pk = (m) => (m || '').trim().toUpperCase();
    const usedMats = new Set(items.filter(i => pk(i.parent_mat) === pk(pickerParent)).map(i => pk(i.mat_no)));
    const base = pickerSource.filter(p => !usedMats.has(pk(p.mat_no)));
    if (!q) return base;
    return base.filter(p =>
      p.mat_no.toLowerCase().includes(q) ||
      p.part_name.toLowerCase().includes(q) ||
      (p.part_no || '').toLowerCase().includes(q) ||
      (p.supplier || '').toLowerCase().includes(q));
  }, [pickerSource, pickerQ, items, pickerParent]);

  const togglePick = (part) => setPickerSel(prev => {
    const has = prev.find(x => x.part.id === part.id);
    return has ? prev.filter(x => x.part.id !== part.id) : [...prev, { part, qty_per_unit: 1 }];
  });
  const setPickQty = (partId, qty) => setPickerSel(prev => prev.map(x => x.part.id === partId ? { ...x, qty_per_unit: qty } : x));

  /* ═══ 🏬 ตัวเลือกรหัสคลังในโมดัลแก้ไข ═══
     ทะเบียน + รหัสที่เคยถูกใช้ใน BOM แต่ยังไม่ลงทะเบียน (**ห้ามซ่อน** ไม่งั้นหาตัวที่ต้องแก้ไม่เจอ) */
  const slocChoices = useMemo(() => {
    const reg = new Map(slocs.map(s => [slocLabel(s.code), { code: slocLabel(s.code), name: s.name }]));
    slocUsed.forEach(c => { if (!reg.has(c)) reg.set(c, { code: c, name: '⚠ ยังไม่ลงทะเบียน' }); });
    return [...reg.values()];
  }, [slocs, slocUsed]);
  const slocCode      = slocLabel(form.storage_location);
  const slocInList    = slocChoices.some(s => s.code === slocCode);
  const slocBadFormat = slocCode !== '' && !slocValid(slocCode);
  const slocRegistered = slocs.some(s => slocLabel(s.code) === slocCode);
  const slocUnregistered = slocCode !== '' && !slocRegistered;

  /* 🔴 ห้ามรับ argument ดิบ — `onClick={openPicker}` ส่ง **click event** เข้ามาเป็น arg ตัวแรก
     เคยพังจริง 22/09: event ถูกเก็บลง `pickerParent` → `(m || '').trim()` ระเบิดทั้งจอ
     ("(e || \"\").trim is not a function") ⇒ รับเฉพาะ string เท่านั้น ที่เหลือตีเป็นชั้น 1 */
  /* ➕ step 2 ของ workflow: พาร์ทในทะเบียนต้อง "มีใบ BOM ของตัวเอง" ได้
     user 22/09: *"ในพาร์ท BOM ก็ยังเพิ่มพาร์ทหลักที่จะสร้าง BOM step ถัดไปไม่ได้"*
     ข้อจำกัดจริง: `bom_items.product_id` → `dr_products.id` ⇒ **ของที่จะเป็นหัวใบต้องมีแถวใน
     dr_products** · พาร์ทที่อยู่แค่ `parts_master` จึงเปิดใบ BOM ของตัวเองไม่ได้เลย
     ⇒ ปุ่มนี้สร้างแถว dr_products ขั้นต่ำให้ (mat_no + ชื่อ) แล้วเลือกให้เลย
     ⚠️ ไม่ตั้ง `line_name`/CT/เป้า = **ไม่โผล่บนบอร์ดผลิต** (ทุกจอกรองด้วยไลน์) — ค่าผลิตไปเติมที่แท็บ 3️⃣
     ⚠️ ไม่ติดธง OP — นี่คือพาร์ทจริง (ชั้น OP ต้องติ๊กเองที่แท็บ Products ตามเดิม) */
  const [headBusy, setHeadBusy] = useState(false);
  const [headPick, setHeadPick] = useState(false);
  const [bomBack, setBomBack] = useState([]);   // เส้นทางที่กดเข้ามา (ใบแม่ → ใบลูก) สำหรับปุ่มย้อนกลับ
  const makeBomHead = async (part) => {
    const mat = String(part?.mat_no ?? '').trim().toUpperCase();
    if (!mat) { toast.error(tr("พาร์ทนี้ไม่มี MAT")); return; }
    const exist = products.find(pr => String(pr.mat_no ?? '').trim().toUpperCase() === mat);
    if (exist) { setSelProduct(exist); setSearch(exist.mat_no); toast.info(`${mat} ${tr("มีใบ BOM อยู่แล้ว — เลือกให้แล้ว")}`); return; }
    /* 🔴 ชื่อว่าง = ไม่เปิดใบให้ ห้ามเอาเลข MAT มาเป็นชื่อ (เคสจริง 02/10 — ชื่อเป็นเลขแล้วดูเหมือนปกติ) */
    const headName = String(part?.part_name ?? '').trim();
    if (!headName) { toast.error(`${mat} ${tr("ยังไม่มีชื่อพาร์ทในทะเบียน — ใส่ชื่อที่แท็บ Material Master ก่อน")}`); return; }
    setHeadBusy(true);
    const { data, error } = await supabaseDR.from('dr_products')
      .insert({ mat_no: mat, name: headName, p_no: part.part_no || null, is_active: true })
      /* 🔴 ห้ามส่ง created_by — dr_products ไม่มีคอลัมน์นี้ (PostgREST ปฏิเสธทั้งแถว · เคสจริง 05/10 เปิดใบ 306 FVL ไม่ได้)
         ผู้แก้ถูกประทับให้เองที่ updated_by_name/uid (dr_products อยู่ใน DR_AUDIT_TABLES) */
      .select('id, name, code, mat_no, p_no, customer, line_name').single();
    setHeadBusy(false);
    if (error) { toast.error(`${tr("เปิดใบ BOM ไม่สำเร็จ")}: ${error.message}`); return; }
    toast.success(`${tr("เปิดใบ BOM ของ")} ${mat} ${tr("แล้ว — ใส่ค่าการผลิต (ไลน์/CT/เป้า) ที่แท็บ")} Production`);
    await loadAll();
    setSelProduct(data); setSearch(mat);
  };

  /* ── 📥 นำเข้า BOM จาก SAP ──────────────────────────────────────────────────────────
     ① แกะไฟล์ → ② หาใบปลายทางจากเลข Material ในไฟล์ → ③ ดึงแถวปัจจุบันของใบนั้นมาเทียบ
     ④ โชว์ "จะเพิ่ม/จะแก้/เหมือนเดิม/ของที่ SAP ไม่มี" ให้คนดูก่อน แล้วค่อยกดยืนยัน
     🔴 ไม่ลบแถวที่ SAP ไม่มีให้เอง — ชั้น OP ที่หน้างานเพิ่มเองก็อยู่ในกลุ่มนั้น (คนตัดสิน) */
  const handleSapFile = async (e) => {
    const f = e.target.files?.[0];
    if (e.target) e.target.value = '';
    if (!f) return;
    setSapBusy(true);
    let parsed, sapSheets = [];
    try {
      const buf = await f.arrayBuffer();
      const b = new Uint8Array(buf);
      /* 📗 CS12 → "Spreadsheet" ได้ .XLSX จริง (zip ขึ้นต้น "PK") — ส่วน "Local file" ได้ TSV UTF-16 ที่ตั้งชื่อ .xls
         แปลง .XLSX เป็นข้อความคั่น tab แล้วเข้าตัวแกะตัวเดียวกัน (กฎอยู่ที่ sapBomImport.js ที่เดียว) */
      let text;
      if (b.length > 3 && b[0] === 0x50 && b[1] === 0x4b) {
        const XLSX = await import('xlsx');
        const wb = XLSX.read(buf, { type: 'array' });
        text = XLSX.utils.sheet_to_csv(wb.Sheets[wb.SheetNames[0]], { FS: '\t', blankrows: false });
        sapSheets = wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, defval: '' }) }));
      } else { text = decodeSapExport(buf); sapSheets = [{ name: f.name, rows: rowsFromText(text) }]; }
      parsed = parseSapBom(text, { uomIndex: uomIdx });
    }
    catch (err) { setSapBusy(false); toast.error(`${tr("อ่านไฟล์ไม่สำเร็จ")}: ${err?.message || err}`); return; }
    if (!parsed.rows.length) {
      setSapBusy(false);
      const other = whichImport(sapSheets, 'sap_bom');   // 📥 ไฟล์ของจุดนำเข้าอื่น = บอกทางไป
      toast.error(other ? wrongFileText(other, 'sap_bom') : (parsed.warnings[0] || tr("ไม่พบบรรทัด component ในไฟล์นี้")));
      return;
    }

    const up = upMat;
    const fileMat = up(parsed.root.mat_no);
    const target = products.find(pr => up(pr.mat_no) === fileMat) || (fileMat ? null : selProduct);
    if (!target) {
      setSapBusy(false);
      toast.error(fileMat
        ? `${tr("ไฟล์นี้เป็น BOM ของ")} ${parsed.root.mat_no} — ${tr("ยังไม่มีใบ BOM ในระบบ กดปุ่ม \"เปิดใบ BOM ให้พาร์ทจากทะเบียน\" ก่อน")}`
        : tr("ไฟล์ไม่ได้บอกเลข Material ของหัวใบ — เลือกใบ BOM ปลายทางจากลิสต์ซ้ายก่อน แล้วนำเข้าใหม่"));
      return;
    }
    /* 🏛️ 19/11 แบบ SAP: แตกไฟล์หลายชั้นเป็น "1 MAT = 1 ใบ" — ชั้น 1 ลงใบหัว · ชั้นลึกลงใบของตัวแม่
       ใบที่ยังไม่มีในทะเบียนสินค้า = ข้าม แล้วบอกบนจอ (ห้ามเปิดใบให้เองเงียบๆ) */
    const split = splitSapBySheet(parsed.rows, target.mat_no);
    const prodByMat = new Map(products.map(pr => [up(pr.mat_no), pr]));
    const sheets = [], noSheet = [];
    for (const sh of split.sheets) {
      const pr = up(sh.mat) === up(target.mat_no) ? target : prodByMat.get(up(sh.mat));
      if (pr) sheets.push({ ...sh, product: pr }); else noSheet.push(sh);
    }
    const { data: curRows, error } = await supabaseDR.from('bom_items')
      .select('id, product_id, mat_no, parent_mat, qty_per_unit, uom, item_no, storage_location')
      .in('product_id', sheets.map(sh => sh.product.id)).eq('is_active', true);
    setSapBusy(false);
    if (error) { toast.error(`${tr("อ่าน BOM เดิมไม่สำเร็จ")}: ${error.message}`); return; }

    const opMap = opInfoSync();
    const diff = { add: [], update: [], same: [], extra: [] };
    for (const sh of sheets) {
      const pr = sh.product;
      /* เทียบกับ "ลูกตรง" ของใบนั้นเท่านั้น (ตัวกลาง directSheetRows) — แถวหลานที่ยังนอนอยู่ไม่ใช่คู่เทียบ */
      const own = directSheetRows((curRows || []).filter(r => r.product_id === pr.id), [pr])
        .map(r => ({ ...r, parent_mat: null }));
      const d = diffSapBom(sh.rows, own, { isOpMat: (m) => !!opMap[m], uomIndex: uomIdx });
      const tag = (r) => ({ ...r, sheet_id: pr.id, sheet_mat: pr.mat_no });
      diff.add.push(...d.add.map(tag)); diff.update.push(...d.update.map(tag));
      diff.same.push(...d.same.map(tag)); diff.extra.push(...d.extra.map(tag));
    }
    /* ⚠️ 20/11 — ขั้น OP กินของที่ BOM SAP ใหม่ไม่มีแล้ว (SAP เปลี่ยนเบอร์ แต่ BOM ขั้น OP ยังกินเบอร์เก่า) · อ่านไม่ได้ = บอกบนจอ */
    const opsOf = new Map();
    products.forEach(p => {
      if (p?.is_active === false || !p?.is_operation || !up(p.op_parent_mat)) return;
      opsOf.set(up(p.op_parent_mat), [...(opsOf.get(up(p.op_parent_mat)) || []), up(p.mat_no)]);
    });
    let opDrift = [], opDriftErr = null;
    const opMats = [...new Set([...opsOf.values()].flat())];
    if (opMats.length) {
      const { kidsOf, error: kErr } = await bomKidsOf(opMats);
      if (kErr) opDriftErr = kErr;
      else opDrift = opDriftAgainstSap({ sheets, opsOf, opKidsOf: kidsOf,
        familyOf: (m) => opFamilyKey(prodByMat.get(up(m))?.p_no), isOpMat: (m) => !!opMap[m] || !!prodByMat.get(up(m))?.is_operation });
    }
    const miss = missingInPartsMaster(sheets.flatMap(sh => sh.rows), partsMaster.map(x => x.mat_no));
    setSapPick(Object.fromEntries([
      ...diff.add.map(r => [`${r.sheet_id}|${up(r.mat_no)}`, true]),
      ...diff.update.map(r => [`${r.sheet_id}|${up(r.mat_no)}`, false]),
    ]));

    /* 🏷️ เสนอ Part No. จากข้อความชื่อ — เรียนคำนำหน้าจากทะเบียนจริงทั้ง 2 ฝั่ง ไม่ hardcode
       ค่าตั้งต้นของช่องติ๊ก: **ตรงทะเบียน = ติ๊กให้ · ถอดด้วยรูปแบบ = ไม่ติ๊ก (ให้คนดูก่อน)**
       แถวที่มีเบอร์เดิมอยู่แล้วแต่ไม่ตรง (`conflict`) = ไม่ติ๊ก ห้ามทับเงียบ */
    const vocab = learnPartNoVocab([
      ...partsMaster.map(x => x.part_no), ...products.map(x => x.p_no),
    ].filter(Boolean));
    const pmPn = new Map(partsMaster.map(x => [up(x.mat_no), x.part_no || '']));
    const pnRows = [...diff.add, ...diff.update].map(r => ({
      mat_no: r.mat_no, part_name: r.part_name, part_no: pmPn.get(up(r.mat_no)) || '',
    }));
    const prop = proposePartNos(pnRows, vocab);
    const seed = {};
    for (const [mat, hit] of prop.byMat) {
      seed[mat] = { value: hit.partNo, use: hit.confidence === 'high' && !hit.conflict, hit };
    }
    setSapPn(seed);
    setSapImp({ parsed, diff, miss, target, curRows: curRows || [], prop, pmPn,
      sheets: sheets.map(sh => ({ mat: sh.mat, name: sh.product.name, n: sh.rows.length })),
      noSheet: noSheet.map(sh => ({ mat: sh.mat, n: sh.rows.length })), conflicts: split.conflicts, opDrift, opDriftErr });
  };

  const applySapImport = async () => {
    if (!sapImp) return;
    const { parsed, miss, target } = sapImp;
    /* ✅ เฉพาะบรรทัดที่ติ๊ก (PE ตัดสินทีละบรรทัด · 19/11) */
    const picked = (r) => !!sapPick[`${r.sheet_id}|${upMat(r.mat_no)}`];
    const diff = { ...sapImp.diff, add: sapImp.diff.add.filter(picked), update: sapImp.diff.update.filter(picked) };
    setSapBusy(true);

    /* 🔴 ชื่อพาร์ทห้ามตกเป็นเลข MAT (บั๊กจริง 02/10 — ตัวแกะอ่านคอลัมน์ชื่อไม่ออก แล้วโค้ดนี้
       เขียน `part_name || mat_no` ⇒ ทั้งใบขึ้นเป็นเลข 7 แถว โดยไม่มีใครรู้ว่าเพี้ยน)
       ลำดับที่ยอมรับได้: ชื่อจากไฟล์ → ชื่อในทะเบียน (คนดูแลเอง ชนะ SAP) → **ไม่มี = ไม่นำเข้า** */
    const up = upMat;
    const pmName = new Map(partsMaster.map(p => [up(p.mat_no), p.part_name]));
    const nameOf = (r) => String(r.part_name || '').trim() || String(pmName.get(String(r.mat_no).trim().toUpperCase()) || '').trim();
    const noName = [...diff.add, ...diff.update, ...miss].filter(r => !nameOf(r));
    if (noName.length) {
      setSapBusy(false);
      toast.error(`${tr("ไม่นำเข้าให้")} — ${noName.length} ${tr("แถวไม่มีชื่อพาร์ททั้งในไฟล์และในทะเบียน")} (${noName.slice(0, 3).map(r => r.mat_no).join(', ')}${noName.length > 3 ? ' …' : ''}) · ${tr("ลงชื่อในแท็บ Material Master ก่อน แล้วนำเข้าใหม่")}`);
      return;
    }

    /* ① ลงทะเบียนพาร์ทที่ยังไม่มีใน Material Master ก่อน (step 1 ของ workflow — BOM หยิบจากทะเบียน) */
    if (miss.length) {
      const pmErr = (await supabaseDR.from('parts_master').upsert(
        miss.map(m => ({ mat_no: m.mat_no, part_name: nameOf(m), part_no: pnOf(m) ?? m.part_no, uom: m.uom || 'PC', is_active: true, created_by: fullName })),
        { onConflict: 'mat_no', ignoreDuplicates: true })).error;
      if (pmErr) { setSapBusy(false); toast.error(`${tr("ลงทะเบียน Material Master ไม่สำเร็จ")}: ${pmErr.message} — ${tr("ยังไม่ได้แตะ")} BOM`); return; }
    }

    /* 🏷️ Part No. = **เฉพาะที่คนติ๊กยืนยัน** → ถ้าไม่ติ๊ก ใช้ค่าในทะเบียน → ไม่มีเลย = ไม่แตะ
       🔴 ห้ามส่ง `part_no: null` ลงไปเวลาอัปเดต — ไฟล์ SAP ไม่มีคอลัมน์นี้ ส่ง null = **ลบเบอร์เดิมทิ้ง** */
    const pnOf = (r) => {
      const sel = sapPn[up(r.mat_no)];
      const v = sel?.use ? String(sel.value || '').trim() : '';
      return v || String(sapImp.pmPn?.get(up(r.mat_no)) || '').trim() || null;
    };
    /* 📦 QTY/PKG ไม่มีในไฟล์ SAP เลย (user 05/10 ถามว่าทำไมไม่มา) — เป็นข้อมูลของทะเบียน
       เติมให้เฉพาะ **แถวใหม่** จากค่าที่ทะเบียนมีอยู่ · แถวเดิมไม่แตะ (อาจมีคนตั้งค่าเฉพาะใบไว้) */
    const pmPkg = new Map(partsMaster.map(x => [up(x.mat_no), x.qty_per_pkg]));
    const payload = (r, { fresh = false } = {}) => {
      const o = {
        mat_no: r.mat_no, part_name: nameOf(r),
        qty_per_unit: r.qty_per_unit ?? 1, uom: r.uom || 'PC',
        item_no: r.item_no ?? null, parent_mat: r.parent_mat || null,
        storage_location: r.storage_location || null, prod_sloc: r.prod_sloc || null,
      };
      const pn = pnOf(r);
      if (pn) o.part_no = pn;
      if (fresh) { const q = pmPkg.get(up(r.mat_no)); if (q) o.qty_per_pkg = q; }
      return o;
    };
    /* คอลัมน์ prod_sloc เพิ่งเพิ่ม — ยังไม่ apply migration (42703) ให้ถอยไปชุดเดิม **แล้วบอกบนจอ** ห้ามเงียบ */
    const retry = async (fn) => {
      const r1 = await fn(false);
      if (r1.error?.code !== '42703') return r1;
      const r2 = await fn(true);
      if (!r2.error) toast.info(tr("นำเข้าแล้ว แต่ยังไม่ได้ apply migration 20261001_bom_items_prod_sloc_dr (DR) — ช่อง Prod.SLoc ยังไม่ถูกเก็บ"));
      return r2;
    };
    const strip = (o) => { const { prod_sloc, ...rest } = o; void prod_sloc; return rest; };

    let added = 0, changed = 0;
    /* 🔴 unique index (ใบ, ตัวแม่, mat) ไม่สนใจ is_active — ใบที่เคยปิดแถวไว้ (05/11) insert ซ้ำ = 23505
       ⇒ แถว "เพิ่ม" ที่มีแถวปิดค้างคีย์เดียวกัน = เปิดแถวเดิมคืนด้วยค่าจาก SAP แทน (นับเป็น "เพิ่ม") */
    if (diff.add.length) {
      const { data: closed, error: cErr } = await supabaseDR.from('bom_items').select('id, product_id, mat_no')
        .in('product_id', [...new Set(diff.add.map(r => r.sheet_id))]).eq('is_active', false).is('parent_mat', null);
      if (cErr) { setSapBusy(false); toast.error(`${tr("อ่านแถวที่ปิดไว้ไม่สำเร็จ")}: ${cErr.message} — ${tr("ยังไม่ได้นำเข้า")}`); return; }
      const closedBy = new Map((closed || []).map(c => [`${c.product_id}|${upMat(c.mat_no)}`, c.id]));
      const reopen = diff.add.filter(r => closedBy.has(`${r.sheet_id}|${upMat(r.mat_no)}`));
      for (const r of reopen) {
        const res = await retry((legacy) => supabaseDR.from('bom_items')
          .update({ ...(legacy ? strip(payload(r)) : payload(r)), is_active: true })
          .eq('id', closedBy.get(`${r.sheet_id}|${upMat(r.mat_no)}`)).select('id'));
        if (!checkWrite(res, `${tr("เปิดแถว")} ${r.mat_no} ${tr("คืน")}`)) { setSapBusy(false); return; }
        added += (res.data || []).length;
      }
      diff.add = diff.add.filter(r => !closedBy.has(`${r.sheet_id}|${upMat(r.mat_no)}`));
    }
    if (diff.add.length) {
      const rows = diff.add.map(r => ({ ...payload(r, { fresh: true }), product_id: r.sheet_id, is_active: true, created_by: fullName }));
      const res = await retry((legacy) => supabaseDR.from('bom_items').insert(legacy ? rows.map(strip) : rows).select('id'));
      /* ชน unique index = ข้อความ postgres ดิบอ่านไม่รู้เรื่องสำหรับคนหน้างาน → แปลเป็นสิ่งที่ทำต่อได้
         (เคสจริง 01/10: index เก่าเป็น (product_id,item_no) ไม่มีมิติตัวแม่ · แก้ด้วย migration 20261001b แล้ว) */
      if (res.error?.code === '23505') {
        setSapBusy(false);
        toast.error(res.error.message.includes('item_uniq')
          ? tr("เลขรายการ (ITEM) ชนกันในใบนี้ — ยังไม่ได้ apply migration 20261001b_bom_item_no_uniq_per_parent_dr (DR) หรือใบนี้มีแถวเลขซ้ำใต้ตัวแม่เดียวกัน")
          : `${tr("มีแถวซ้ำกับของเดิมในใบนี้")} (${res.error.message}) — ${tr("ลองกดนำเข้าใหม่อีกครั้ง ระบบจะเทียบใหม่ให้")}`);
        return;
      }
      if (!checkWrite(res, tr("นำเข้าแถว BOM ใหม่"))) { setSapBusy(false); return; }
      added += (res.data || []).length;
    }
    for (const r of diff.update) {
      const res = await retry((legacy) => supabaseDR.from('bom_items')
        .update(legacy ? strip(payload(r)) : payload(r)).eq('id', r.id).select('id'));
      if (!checkWrite(res, `${tr("แก้แถว")} ${r.mat_no}`)) { setSapBusy(false); return; }
      changed += (res.data || []).length;        // RLS ปฏิเสธ UPDATE = 0 แถว ไม่มี error ⇒ ต้องนับแถว
    }
    setSapBusy(false);
    if (diff.update.length && !changed) { toast.error(tr("แก้ไขไม่สำเร็จสักแถว — สิทธิ์เขียน BOM อาจไม่พอ")); return; }
    toast.success(`${tr("นำเข้าจาก SAP แล้ว · เพิ่ม")} ${added} · ${tr("แก้")} ${changed}${miss.length ? ` · ${tr("ลงทะเบียนพาร์ทใหม่")} ${miss.length}` : ''}`);
    setSapImp(null);
    invalidateTable('bom_items');
    setSelProduct(target); setSearch(target.mat_no || '');
    await loadAll(); await loadItems(target.id);
    void parsed;
  };

  /* 📄 กดเลข MAT ในต้นไม้ → เปิด "ใบของพาร์ทตัวนั้น" + จำใบเดิมไว้ให้กดย้อนกลับ
     (user 06/10: เข้าใจว่าต้องสร้างใบแยกกันเอง ที่จริงใบนั้นคือการนิยามครั้งเดียวที่ใบ FG ยืมมากาง) */
  const openSheetOfMat = useCallback((mat) => {
    const k = upMat(mat);
    /* 🔴 ต้องค้นจาก `products` (= dr_products) **ห้ามค้นจาก `items`** (= bom_items ของใบที่เปิดอยู่)
       บั๊กจริง 06/10: ค้นจาก items แล้วเจอ "บรรทัด BOM" ที่มี mat ตรงกัน → setSelProduct(bom row)
       ⇒ `selProduct.id` กลายเป็น id ของบรรทัด BOM ⇒ โหลดใบด้วย product_id ที่ไม่มีจริง = **ใบเปล่า**
       (ไม่มี error ไม่มี toast — กดแล้วเจอใบว่าง เงียบๆ) */
    const target = products.find(p => upMat(p.mat_no) === k);
    if (!target) {
      /* 🔍 ไม่มีใบของตัวเอง — แต่ "ลูกของมัน" อาจถูกกรอกไว้ในใบอื่นแล้ว (ใบ FG / ใบ sub ที่กางอยู่)
         เดิมจบที่ toast ⇒ ของอย่าง 20058483 ที่เห็นลูกอยู่ตรงหน้า กดดูเป็นตัวตั้งต้นไม่ได้เลย (user 14/10)
         ⚠️ เปิดเป็น "มุมมอง" เท่านั้น ไม่ใช่ใบ — ห้ามสร้างใบให้เองเงียบๆ (ใบใหม่ = ของจริงในฐาน PE ตัดสิน) */
      const where = bomIx.sheetsWithKidsOf(mat);
      if (where.length) { setPartView({ mat: upMat(mat), sheetId: where[0].sheetId, sheets: where }); return; }
      toast.info(`${mat} ${tr("ยังไม่มีใบ BOM ของตัวเอง และยังไม่มีใบไหนกรอกลูกของมันไว้ — กด \"เปิดใบ BOM ให้พาร์ทจากทะเบียน\" ได้")}`);
      return;
    }
    setPartView(null);
    setBomBack(prev => (selProduct ? [...prev, { id: selProduct.id, mat_no: selProduct.mat_no, name: selProduct.name }] : prev));
    setSelProduct(target); setSearch(target.mat_no || '');
  }, [products, selProduct, bomIx]);

  /* 📄 เปิด "ใบ" ตาม id ของใบตรงๆ — ใช้กับปุ่มที่รู้ว่าความสัมพันธ์นั้นถูกนิยามไว้ในใบไหน
     🔴 ชื่อแม่ตัวเดียวอยู่ได้หลายใบ ⇒ เปิดด้วยชื่อแม่อย่างเดียวจะไปใบเดิมเสมอ (ปุ่มซ้ำกดแล้วไปที่เดียวกัน)
        เคสจริง 04/11: 20058490 อยู่ใต้ 20070036 ทั้งในใบ 20070036 และใบ 10105772 */
  const openSheetById = useCallback((sheetId, fallbackMat) => {
    const target = products.find(p => p.id === sheetId);
    if (!target) { if (fallbackMat) openSheetOfMat(fallbackMat); return; }
    setPartView(null);
    setBomBack(prev => (selProduct ? [...prev, { id: selProduct.id, mat_no: selProduct.mat_no, name: selProduct.name }] : prev));
    setSelProduct(target); setSearch(target.mat_no || '');
  }, [products, selProduct, openSheetOfMat]);

  /* ชื่อ/ป้ายของ mat และของ "ใบ" — ไม่รู้ = ปล่อยว่าง **ห้ามเอาเลข MAT มาแทนชื่อ** (ด่าน regressionGuards) */
  const nameOfMat = useCallback((mat) => {
    const k = upMat(mat);
    return products.find(p => upMat(p.mat_no) === k)?.name
      || partsMaster.find(p => upMat(p.mat_no) === k)?.part_name
      || items.find(i => upMat(i.mat_no) === k)?.part_name || '';
  }, [products, partsMaster, items]);
  const sheetLabel = useCallback((sheetId) => {
    const sh = products.find(p => p.id === sheetId);
    return sh ? [sh.mat_no, sh.name].filter(Boolean).join(' — ') : 'ใบที่ไม่อยู่ในลิสต์';
  }, [products]);

  /* ⬆️ แถบ "ของชิ้นนี้ถูกใช้เป็นลูกของใครบ้าง" (user ขอ 14/10) — กดเข้าไปที่แม่ได้เลย
     🔴 แม่ตัวเดียวที่อยู่หลายใบ ต้องขึ้นหลายปุ่ม **ห้ามยุบ** (คนละใบ = คนละการนิยาม)
     · ไม่มีแม่เลย = เขียนบอกว่าเป็นตัวบนสุด **ห้ามซ่อนแถบเงียบ** (ซ่อน = คนอ่านไม่ออกว่า "ไม่มี" หรือ "จอไม่รู้") */
  const parentsBar = useCallback((mat) => {
    const m = upMat(mat);
    if (!m) return null;
    const ps = bomIx.parentsOfMat(m);
    /* 🔴 แถวที่ "ชี้ใบไม่ได้" ไม่ได้แปลว่าไม่มีแม่ — `parentsOfMat` แกะชื่อแม่จาก `matOfProduct`
       ซึ่งมีเฉพาะใบที่จอโหลดมา (`is_active` เท่านั้น) ⇒ แถวที่อยู่ใน**ใบที่ปิดใช้งาน** ตกไปอยู่ใน
       `bomIx.orphans` แล้วหายจากแถบนี้เงียบๆ · เคสจริง 04/11: 20058490 มีแม่จริง 7 ที่ จอขึ้น 4
       (หาย 3 เพราะใบ 10100333 / 10100379 / 20066630 ปิดใช้งาน) ⇒ ต้องนับแล้วเขียนบอก */
    const hidden = (bomIx.orphans || []).filter(r => upMat(r?.mat_no) === m).length;
    /* 🔴 แม่ชื่อเดียวกันแต่คนละใบ = คนละการนิยาม ⇒ ปุ่มต้องเขียนใบกำกับ ไม่งั้นเห็นปุ่มซ้ำกันเป๊ะ */
    const dupMat = new Set(ps.map(x => x.mat).filter((v, i, a) => a.indexOf(v) !== i));
    const total = ps.length + hidden;
    return (
      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
        <span style={{ fontSize: 11.5, color: 'var(--muted)', fontWeight: 700 }}>
          ⬆ {tr("ถูกใช้เป็นลูกของ")}{total ? ` ${total} ${tr("ที่")}:` : ':'}
        </span>
        {total === 0 && (
          <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('— ไม่มี (เป็นตัวบนสุดของสาย)')}</span>
        )}
        {ps.map((x, i) => {
          const sh = products.find(p => p.id === x.sheetId);
          return (
            <button key={`${x.mat}|${x.sheetId}|${i}`} type="button"
              onClick={() => openSheetById(x.sheetId, x.mat)}
              title={`${x.mat} ${tr("ใช้")} ${m} ×${x.qty} · ${tr("นิยามไว้ในใบ")} ${sheetLabel(x.sheetId)}`}
              style={{ ...btnSecondary, padding: '2px 9px', fontSize: 11, fontFamily: 'monospace' }}>
              {x.mat}{dupMat.has(x.mat) && sh ? ` · ${tr("ในใบ")} ${sh.mat_no}` : ''} ↗
            </button>
          );
        })}
        {/* 🔴 มีแม่อีกแต่ชี้ชื่อไม่ได้ (ใบปิดใช้งาน/ไม่อยู่ในลิสต์) — เขียนบอก ห้ามหายเงียบ */}
        {hidden > 0 && (
          <span title={tr('แถวเหล่านี้อยู่ในใบที่จอไม่ได้โหลด (ส่วนใหญ่ = ใบที่ปิดใช้งาน) จึงชี้ชื่อแม่ไม่ได้')}
            style={{ fontSize: 11, fontWeight: 700, color: statusColor('warn') }}>
            +{hidden} {tr("ที่ชี้ชื่อไม่ได้ (ใบปิดใช้งาน")})
          </span>
        )}
      </div>
    );
  }, [bomIx, openSheetById, sheetLabel, products]);

  /* 📄 เปิดใบนี้แล้วว่าง — "ลูกของพาร์ทนี้" ถูกกรอกไว้ในใบอื่นหรือเปล่า
     🔴 ต้องถามแยกจาก `items` — `items` = บรรทัดของ **ใบนี้** เท่านั้น ⇒ ว่าง ≠ ไม่มีลูก
     (เคสจริง 14/10: ใบ 20058495 ว่าง แต่ใบ FG 10086024 กรอกลูกของมันไว้แล้ว → จอบอก "ยังไม่มีพาร์ทย่อย" = โกหก) */
  const kidsElsewhere = useMemo(() => {
    if (!selProduct?.mat_no) return [];
    return bomIx.sheetsWithKidsOf(selProduct.mat_no).filter(x => x.sheetId !== selProduct.id);
  }, [selProduct?.mat_no, selProduct?.id, bomIx]);

  /* ใบไหนเป็น "ขั้นงาน (OP)" — ใบขั้นงานตอบ "ขั้นนี้กินอะไร" คนละคำถามกับใบพาร์ท
     ⇒ ห้ามเอามาเทียบว่าชุดลูกต่างกัน (เตือนผิด 5 คู่จาก 19 · วัดจริง 06/10) */
  const opSheetIds = useMemo(
    () => new Set(products.filter(p => p.is_operation).map(p => p.id)),
    [products]);
  const isOpSheet = useCallback((sheetId) => opSheetIds.has(sheetId), [opSheetIds]);

  const openPicker = (parentMat) => {
    setPickerQ(''); setPickerSel([]);
    setPickerParent(typeof parentMat === 'string' ? parentMat : '');
    setShowPicker(true);
  };
  const openEdit_  = (it) => {
    setEditItem(it);
    setForm({ qty_per_unit: it.qty_per_unit, qty_per_pkg: it.qty_per_pkg || '', note: it.note || '', source_line: it.source_line || '', item_no: it.item_no ?? '', storage_location: it.storage_location || '', op_no: it.op_no || '',
      part_name: it.part_name || '', part_no: it.part_no || '' });
    // รหัสเดิมที่ไม่มีในลิสต์ (ทะเบียน+ที่เคยใช้) = เปิดโหมดพิมพ์เอง ไม่งั้น select จะแสดงว่าง = ค่าหายเงียบ
    const c = slocLabel(it.storage_location);
    setSlocFree(!!c && !slocChoices.some(s => s.code === c));
    setShowEdit(true);
  };

  /* ⤵ ย้ายบรรทัดไปเป็นลูกของบรรทัดอื่นในใบเดียวกัน = "เลเวลควบคุม" แบบ SAP (2026-09-16 · คำสั่ง user)
     กฎกันต้นไม้พัง (ย้ายใต้ตัวเอง/ใต้ลูกหลานตัวเอง) อยู่ใน moveBomLine (utils/bomTree · มีเทส)
     ⚠️ RLS ปฏิเสธ UPDATE = 0 แถว ไม่มี error ⇒ ต้อง .select('id') แล้วนับแถว (กฎเหล็กข้อ 2) */
  /* 🔐 ชั้น ③ — BOM ของพาร์ทไหน = ของไลน์นั้น (กฎชั้น ③ ส่งมาจากหน้าแม่ผ่าน prop `guard`)
     ไม่ส่ง `guard` มา = ไม่บล็อก (พฤติกรรมเดิมของผู้เรียกเก่า) · QC audit 09/11 */
  const bomGuard = () => (guard ? guard(selProduct?.line_name, `BOM ${tr("ของ")} ${selProduct?.mat_no || tr('พาร์ทนี้')}`) : true);

  const doMoveLine = async (it, toMat) => {
    if (!bomGuard()) return;
    const ix = buildBomIndex(items, { [selProduct?.id]: selProduct?.mat_no });
    const r = moveBomLine(it, toMat, ix.bomOf);
    if (!r.ok) { toast.error(r.reason); return; }
    const { data, error } = await supabaseDR.from('bom_items')
      .update({ ...r.patch, updated_at: new Date().toISOString() }).eq('id', it.id).select('id');
    if (error) {
      toast.error(error.code === '42703'
        ? tr("ยังเก็บชั้นไม่ได้ — ยังไม่ได้ apply migration 20260916_bom_level_parent_mat (แจ้งผู้ดูแลระบบ)")
        // ซ้ำระดับ "ใต้ตัวแม่เดียวกัน" (unique index 20260921) — บอกให้รู้ว่าต้องรวม qty ไม่ใช่ย้ายมาซ้อน
        : error.code === '23505'
          ? `${tr("ย้ายไม่ได้ — ใต้")} ${toMat || selProduct?.mat_no} ${tr("มี")} ${it.mat_no} ${tr("อยู่แล้ว (รวม QTY ที่บรรทัดนั้นแทน")})`
          : error.message);
      return;
    }
    if (!data?.length) { toast.error(tr("ย้ายไม่สำเร็จ — สิทธิ์ไม่พอ (0 แถวถูกแก้)")); return; }
    toast.success(toMat ? `${tr("ย้าย")} ${it.mat_no} ${tr("ไปอยู่ใต้")} ${toMat} ${tr("แล้ว")} ✓` : `${tr("คืน")} ${it.mat_no} ${tr("กลับชั้น 1 แล้ว")} ✓`);
    loadItems(selProduct.id); loadAll();
  };

  const handlePickerSave = async () => {
    if (!bomGuard()) return;
    if (!pickerSel.length) { toast.error(tr("เลือกพาร์ทอย่างน้อย 1 รายการ")); return; }
    const invalid = pickerSel.find(x => !parseFloat(x.qty_per_unit) || parseFloat(x.qty_per_unit) <= 0);
    if (invalid) { toast.error(`QTY ${tr("ของ")} ${invalid.part.part_name} ${tr("ต้องมากกว่า")} 0`); return; }
    setSaving(true);
    // re-fetch existing mat_nos to avoid stale state duplicates
    let { data: existing, error: exErr } = await supabaseDR.from('bom_items')
      .select('mat_no, item_no, parent_mat').eq('product_id', selProduct.id);
    if (exErr?.code === '42703') {                       // ยังไม่ apply migration parent_mat
      ({ data: existing } = await supabaseDR.from('bom_items')
        .select('mat_no, item_no').eq('product_id', selProduct.id));
    }
    const pkey = (m) => (m || '').trim().toUpperCase();
    // กันซ้ำระดับ "ใต้ตัวแม่เดียวกัน" ให้ตรงกับ unique index ใหม่ (20260921_bom_items_unique_per_parent)
    const usedMats = new Set((existing || [])
      .filter(r => pkey(r.parent_mat) === pkey(pickerParent)).map(r => pkey(r.mat_no)));
    /* 📍 ตั้งเลขรายการต่อจากของเดิม เว้นทีละ 10 แบบ SAP (0010/0020/…) เพื่อให้แทรกกลางได้
       เลขนี้เป็น "ลำดับในใบ" ไม่ใช่ข้อมูลธุรกิจ → เติมให้เลยได้ · แก้ทีหลังที่ปุ่ม ✏️ */
    let seq = nextItemNo(existing || []);
    const rows = pickerSel
      .filter(x => !usedMats.has(pkey(x.part.mat_no)))
      .map(x => ({
        product_id:   selProduct.id,
        parent_mat:   pickerParent || null,
        mat_no:       x.part.mat_no,
        part_name:    x.part.part_name,
        part_no:      x.part.part_no || null,
        qty_per_unit: parseFloat(x.qty_per_unit),
        qty_per_pkg:  x.part.qty_per_pkg || null,
        uom:          normUom(x.part.uom, uomIdx) || DEFAULT_UOM,
        supplier:     x.part.supplier || null,
        item_no:      (() => { const v = seq; seq = Math.min(9999, seq + 10); return v; })(),
        created_by:   fullName,
        updated_at:   new Date().toISOString(),
        is_active:    true,
      }));
    if (!rows.length) { setSaving(false); toast.info(tr("พาร์ทที่เลือกมีอยู่ใน BOM แล้วทั้งหมด")); return; }

    /* ถามย้ำเมื่อกำลังใส่ของที่อยู่ชั้นลึกของใบนี้แล้วเข้าชั้น 1 (เคส 10011/20011/30011 ของ user)
       ⚠️ ถามหลังกรอง rows แล้ว เพื่อไม่ถามถึงตัวที่ถูกตัดออกไปอยู่ดี */
    if (!pickerParent) {
      const willDup = rows.map(r => ({ mat: r.mat_no, under: deepMats.get((r.mat_no || '').trim().toUpperCase()) }))
        .filter(x => x.under);
      if (willDup.length && !await askConfirm(
        `⚠️ ${willDup.length} ${tr("รายการนี้อยู่ในชั้นลึกของใบนี้อยู่แล้ว")}:\n\n` +
        willDup.map(x => `• ${x.mat} — ${tr("อยู่ใต้")} ${x.under}`).join('\n') +
        `\n\n${tr("ใส่ที่ชั้น 1 อีก = ยอดต่อ 1 FG ถูกนับ 2 รอบ")}\n` +
        `(${tr("ถ้าจะใส่จริง ให้เลือก \"เพิ่มเข้าไปใต้:\" เป็นตัวแม่ที่ถูกต้องแทน)\\n\\nยืนยันใส่ที่ชั้น")} 1?`
      )) { setSaving(false); return; }
    }

    /* 🗂 step 1 ของ workflow: ทุกอย่างต้องอยู่ในทะเบียนชิ้นส่วน (user 21/09)
       พาร์ทผลิตเองที่หลุดทะเบียน ลงให้เลยตอนนี้ — ไม่งั้นทะเบียนโหว่ต่อไปเรื่อยๆ (20 ตัวที่ค้างอยู่)
       ⚠️ ทะเบียนล้มไม่ล้ม BOM: ขึ้น toast เตือนแล้วไปต่อ (กฎ "ห้ามล้มเหลวเงียบ" — แต่ห้ามบล็อกงานหลัก) */
    const newToRegister = pickerSel
      .filter(x => x.part._made && rows.some(r => r.mat_no === x.part.mat_no))
      .map(x => ({ mat_no: x.part.mat_no, part_name: x.part.part_name, part_no: x.part.part_no || null,
                   uom: normUom(x.part.uom, uomIdx) || DEFAULT_UOM, supplier: x.part.supplier || null,
                   is_active: true, created_by: fullName }));
    if (newToRegister.length) {
      const { error: pmErr } = await supabaseDR.from('parts_master')
        .upsert(newToRegister, { onConflict: 'mat_no', ignoreDuplicates: true });
      if (pmErr) toast.info(`${tr("เพิ่มใน BOM ได้ แต่ลงทะเบียนชิ้นส่วนไม่สำเร็จ")} (${pmErr.message}) — ${tr("ไปเพิ่มเองที่ แท็บ")} Material Master`);
      else toast.info(`${tr("ลงทะเบียนชิ้นส่วนให้")} ${newToRegister.length} ${tr("รายการ (พาร์ทผลิตเองที่ยังไม่อยู่ในทะเบียน")})`);
    }
    let { error } = await supabaseDR.from('bom_items').insert(rows);
    // ยังไม่ apply migration (42703) = เพิ่มพาร์ทได้ปกติ แค่ไม่มีเลขรายการ **ห้ามให้ทั้งใบพัง**
    if (error?.code === '42703') {
      ({ error } = await supabaseDR.from('bom_items')
        .insert(rows.map(({ item_no, parent_mat, ...r }) => r)));
      if (!error) toast.info(tr("เพิ่มพาร์ทแล้ว — แต่ยังตั้งเลขรายการ/ชั้นไม่ได้ (ยังไม่ได้ apply migration)"));
    }
    setSaving(false);
    if (error) { toast.error(error.code === '23505'
      ? tr("ซ้ำ — พาร์ทนี้มีอยู่ใต้ตัวแม่เดียวกันแล้ว หรือมีคนแก้ BOM นี้พร้อมกัน กดโหลดใหม่แล้วลองอีกครั้ง")
      : error.message); return; }
    toast.success(`${tr("เพิ่ม")} ${rows.length} ${tr("พาร์ท")}${pickerParent ? ` ${tr("ใต้")} ${pickerParent}` : ''} ${tr("ใน BOM แล้ว")}`);
    setShowPicker(false);
    loadItems(selProduct.id);
    loadAll();
  };

  const handleEditSave = async () => {
    if (!bomGuard()) return;
    const qty = parseFloat(form.qty_per_unit);
    if (!qty || qty <= 0) { toast.error(tr("QTY ต้องมากกว่า 0")); return; }
    const itemNo = String(form.item_no).trim() === '' ? null : parseInt(form.item_no, 10);
    if (itemNo !== null && (!Number.isFinite(itemNo) || itemNo < 1 || itemNo > 9999)) {
      toast.error(tr("เลขรายการต้องเป็น 1–9999 (SAP ใช้ 4 หลัก เช่น 0010) หรือเว้นว่างถ้ายังไม่ตั้ง")); return;
    }
    // รูปแบบรหัสคลังผิด = บล็อก (DB มี check ด้วย — บอกก่อนจะได้ไม่เจอ error ดิบ)
    if (!slocValid(form.storage_location)) { toast.error(`${tr("รหัสคลังไม่ถูกรูปแบบ")} — ${SLOC_FORMAT_HINT}`); return; }
    setSaving(true);
    const partName = String(form.part_name ?? '').trim();
    if (!partName) { toast.error(tr("ชื่อพาร์ทต้องไม่ว่าง")); setSaving(false); return; }
    const base = {
      qty_per_unit: qty,
      qty_per_pkg:  form.qty_per_pkg ? parseFloat(form.qty_per_pkg) : null,
      note:         form.note.trim() || null,
      source_line:  form.source_line.trim() || null,
      part_name:    partName,
      part_no:      String(form.part_no ?? '').trim() || null,
      updated_at:   new Date().toISOString(),
    };
    let { error } = await supabaseDR.from('bom_items').update({
      ...base,
      item_no:          itemNo,
      storage_location: slocLabel(form.storage_location) || null,
      op_no:            form.op_no.trim() || null,   // ขั้นตอนที่ชิ้นนี้ถูกใส่เข้าไป (PFC)
    }).eq('id', editItem.id);
    // ยังไม่ apply migration = แก้ qty/note ได้เหมือนเดิม แต่ต้องบอกว่าอะไรไม่ถูกบันทึก **ห้ามเงียบ**
    if (error?.code === '42703') {
      ({ error } = await supabaseDR.from('bom_items').update(base).eq('id', editItem.id));
      if (!error) toast.info(tr("บันทึกแล้ว — แต่เลขรายการ/คลัง/ขั้นตอน ยังเก็บไม่ได้ (ยังไม่ได้ apply migration)"));
    }
    setSaving(false);
    if (error) {
      toast.error(
        error.code === '23505' ? `${tr("เลขรายการ")} ${itemNoLabel(itemNo)} ${tr("ถูกใช้ในใบนี้แล้ว — เลือกเลขอื่น")}`
        : error.code === '23514' ? `${tr("ค่าไม่ผ่านเงื่อนไขของฐานข้อมูล")} — ${SLOC_FORMAT_HINT}`
        : error.message);
      return;
    }
    toast.success(tr("แก้ไขแล้ว"));
    setShowEdit(false);
    loadItems(selProduct.id);
  };

  const handleDelete = async (it) => {
    if (!bomGuard()) return;
    if (!await askConfirm(`${tr("ลบ")} ${it.part_name || ''} · MAT ${it.mat_no} ${tr("ออกจาก")} BOM?`)) return;
    const { error } = await supabaseDR.from('bom_items').delete().eq('id', it.id);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("ลบพาร์ทแล้ว"));
    loadItems(selProduct.id);
    loadAll();
  };

  /* 🧹 ลบ "แถวชั้น 1 ที่นับซ้ำ" จากจอต้นไม้ (user 2026-09-16: "ใช้ตัวเดียวได้ไม่งง เราไม่รู้จะลบยังไง")
     เคสต้นแบบ 10100381: คอยล์ 50027085 ถูกเขียนไว้ 3 ที่ — 0.642 ที่ชั้น 1 + 0.3205 ใต้ 20058490
     + 0.3205 ใต้ 20058491 (แผ่นเดียวปั๊มได้ RH+LH จึงหารครึ่ง) ⇒ กางแล้วได้ 1.283 KG ทั้งที่จริง 0.642
     ลบแถวชั้น 1 ทิ้ง = เหลือเส้นทางเดียว ยอดตรงของจริงทันที

     ⚠️ ปิด is_active ไม่ลบจริง — ถอยได้ (ต่างจากปุ่ม 🗑 รายแถวในตารางที่ลบจริงมาแต่เดิม)
        เป็นการลบแบบ "ทีละหลายแถว" ถ้าพลาดแล้วกู้ไม่ได้ = ความต้องการวัตถุดิบหายเงียบ
     ⚠️ RLS ปฏิเสธ UPDATE = 0 แถว ไม่มี error (กฎเหล็กข้อ 2) ⇒ ต้อง .select('id') แล้วนับ */
  const handleDeleteDupes = async (rows) => {
    if (!bomGuard()) return;
    const ids = [...new Set(rows.map(r => r.id).filter(Boolean))];
    if (!ids.length) return;
    const list = rows.map(r => `• ${r.part_name || ''} — MAT ${r.mat_no} ×${r.qty} ${uomLabel(r.uom) || ''}`).join('\n');
    if (!await askConfirm(
      `${tr("ลบแถวชั้น 1 ที่นับซ้ำ")} ${ids.length} ${tr("รายการ ออกจาก BOM ของ")} ${selProduct?.mat_no}?\n\n${list}\n\n` +
      `${tr("ของพวกนี้ยังอยู่ในชั้นลึก — ยอด \"ต่อ 1 FG\" จะไม่หาย แค่เลิกนับซ้ำ\\n(ปิดใช้งานเท่านั้น ไม่ลบทิ้งถาวร")})`
    )) return;
    const { data, error } = await supabaseDR.from('bom_items')
      .update({ is_active: false }).in('id', ids).select('id');
    if (error) { toast.error(`${tr("ลบไม่สำเร็จ")}: ${error.message}`); return; }
    if (!data?.length) { toast.error(tr("ลบไม่สำเร็จ — ไม่มีแถวไหนถูกแก้ (สิทธิ์ไม่พอ/แถวถูกลบไปแล้ว)")); return; }
    if (data.length < ids.length) toast.info(`${tr("ลบได้")} ${data.length} ${tr("จาก")} ${ids.length} ${tr("แถว — ที่เหลือแก้ไม่ได้")}`);
    else toast.success(`${tr("ลบแถวนับซ้ำแล้ว")} ${data.length} ${tr("รายการ")}`);
    loadItems(selProduct.id);
    loadAll();
  };

  const handleCopyBom = async () => {
    if (!bomGuard()) return;
    if (!copySource) { toast.error(tr("เลือก product ต้นฉบับก่อน")); return; }
    setCopying(true);
    try {
      const { data: srcItems, error: e1 } = await supabaseDR.from('bom_items')
        .select('*').eq('product_id', copySource).eq('is_active', true);
      if (e1) throw e1;
      if (!srcItems || srcItems.length === 0) { toast.error(tr("Product ต้นฉบับไม่มีพาร์ทใน BOM")); return; }
      const usedMats = new Set(items.map(i => i.mat_no));
      const toInsert = srcItems
        .filter(i => !usedMats.has(i.mat_no))
        .map(({ id, created_at, ...rest }) => ({
          ...rest,
          product_id: selProduct.id,
          created_by: fullName,
          updated_at: new Date().toISOString(),
        }));
      if (toInsert.length === 0) { toast.info(tr("ทุกพาร์ทมีอยู่ใน BOM นี้แล้ว")); return; }
      const { error: e2 } = await supabaseDR.from('bom_items').insert(toInsert);
      if (e2) throw e2;
      toast.success(`${tr("คัดลอก")} ${toInsert.length} ${tr("พาร์ทเข้า BOM แล้ว")}`);
      setShowCopyBom(false);
      setCopySource('');
      loadItems(selProduct.id);
      loadAll();
    } catch(e) { toast.error(e?.message || tr("เกิดข้อผิดพลาด")); }
    finally { setCopying(false); }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const byKind = kind === 'all' ? products
      : products.filter(p => (kind === 'op' ? !!p._op : !p._op));
    if (!q) return byKind;
    return byKind.filter(p =>
      (p.name || '').toLowerCase().includes(q) ||
      (p.mat_no || '').toLowerCase().includes(q) ||
      (p.customer || '').toLowerCase().includes(q) ||
      (p.line_name || '').toLowerCase().includes(q));
  }, [products, search, kind]);
  const opCount = useMemo(() => products.filter(p => p._op).length, [products]);

  /* 🔎 ค้นแล้ว "ไม่พบ product" ≠ ของชิ้นนั้นไม่มีลูก — พาร์ทที่ยังไม่มีใบของตัวเอง
     แต่ถูกกรอกลูกไว้ในใบอื่น ต้องหาเจอและกดดูได้ (user 14/10: ค้น 20058483 แล้วขึ้น "ไม่พบ product"
     ทั้งที่ใบ 20058498 กรอกลูกของมันไว้แล้ว) · ตะกร้ารับท้ายลิสต์ ห้ามให้หายจากจอ */
  const noSheetHits = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q || filtered.length > 0) return [];
    const have = new Set(products.map(p => upMat(p.mat_no)));
    const seen = new Set();
    const out = [];
    partsMaster.forEach(pm => {
      const k = upMat(pm.mat_no);
      if (!k || have.has(k) || seen.has(k)) return;
      if (!k.toLowerCase().includes(q) && !(pm.part_name || '').toLowerCase().includes(q)) return;
      const where = bomIx.sheetsWithKidsOf(pm.mat_no);
      if (!where.length) return;
      seen.add(k);
      out.push({ mat: k, name: pm.part_name || '', sheets: where });
    });
    return out.slice(0, 20);
  }, [search, filtered.length, partsMaster, products, bomIx]);

  const hosted = usePageTools(canCreate ? [{ ...importTool('sap_bom'), onClick: () => sapFileRef.current?.click(), disabled: sapBusy, why: 'กำลังอ่านไฟล์…' }] : null);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(240px, 300px) 1fr', gap: 16, alignItems: 'start' }}>
      {/* left: product list */}
      <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 12 }}>
        <SearchInput value={search} onChange={setSearch} fields={tr("product / mat no. / ลูกค้า")} />
        {/* ➕ เปิดใบ BOM ให้พาร์ทในทะเบียนที่ยังไม่มีใบของตัวเอง (step 2 → 3) */}
        {canCreate && (
          <button type="button" className="pg-btn sm" onClick={() => setHeadPick(true)} disabled={headBusy}
            style={{ marginTop: 8, width: '100%' }}>
            {headBusy ? tr('กำลังเปิดใบ…') : tr('เปิดใบ BOM ให้พาร์ทจากทะเบียน')}
          </button>
        )}
        {/* 📥 นำเข้าจาก SAP — **อยู่แผงซ้าย ไม่ใช่ในหัวใบที่เลือก** (user 01/10: "ควรมีตั้งแต่ยังไม่กดที่พาร์ท")
            ใบปลายทางมาจากเลข Material ในไฟล์อยู่แล้ว ⇒ ไม่ต้องเลือกพาร์ทก่อน
            ไฟล์ที่ SAP คายมาเป็น .xls แต่เนื้อเป็น TSV UTF-16LE (รับ .txt/.tsv/.csv ด้วย) */}
        {canCreate && !hosted && (
          <ImportButton k="sap_bom" onClick={() => sapFileRef.current?.click()} busy={sapBusy} tone="quiet"
            title={tr('Display Multilevel BOM (CS12 · .xls หรือ .XLSX) หรือ BOM & Routing Report ที่ export จาก SAP — แตกลงใบละชั้นแบบ SAP · ไฟล์ .XLSX ไม่มีเลขหัวใบ ให้เลือกใบจากลิสต์ซ้ายก่อน')}
            style={{ marginTop: 6, width: '100%', justifyContent: 'center', fontSize: 12, padding: '5px 10px' }} />
        )}
        <input ref={sapFileRef} type="file" accept=".xls,.xlsx,.txt,.tsv,.csv" style={{ display: 'none' }} onChange={handleSapFile} />
        {/* 🔩 ชิปแยกพาร์ทจริง / ขั้นตอน (OP) — ไม่ปนกันในลิสต์เดียว */}
        {/* UI-STANDARD 2026-09-24: 3 ตัวเลือกเท่ากัน → Segmented · "ทุก…" ซ้ายสุด */}
        <Segmented size="sm" label={tr('ชนิด')} value={kind} onChange={setKind} style={{ marginTop: 8 }}
          options={[{ value: 'all', label: ALL.kind }, { value: 'part', label: `${tr("พาร์ท")} (${products.length - opCount})` },
            { value: 'op', label: `${tr("ขั้นตอน")} (${opCount})` }]} />
        <div style={{ marginTop: 10, maxHeight: '65vh', overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6 }}>
          {filtered.map(p => {
            const active = selProduct?.id === p.id;
            const n = counts[p.id] || 0;
            return (
              <div key={p.id} onClick={() => { setSelProduct(p); setBomBack([]); }} style={{ padding: '10px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: active ? 'rgba(61,214,92,0.1)' : 'var(--bg2)', border: `1px solid ${active ? 'rgba(61,214,92,0.4)' : 'var(--border)'}` }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 700, color: active ? 'var(--accent)' : 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {p._op && <span title={tr('รายการขั้นตอน (OP) — สูตรที่นี่คือ \'ขั้นนี้กินอะไรเข้าไป\' ใช้ตอนตัดของเสีย')} style={{ color: 'var(--blue)', marginRight: 4 }}><Icon glyph="🔩" size="1em" /></span>}
                    {p.name}
                  </span>
                  <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 7px', borderRadius: 'var(--r-md)', flexShrink: 0, background: n > 0 ? 'rgba(61,214,92,0.15)' : 'rgba(255,255,255,0.06)', color: n > 0 ? 'var(--accent)' : 'var(--muted)' }}>{n > 0 ? `${n} ${tr("พาร์ท")}` : tr("ยังไม่มี")}</span>
                </div>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{[p.mat_no, p.line_name, p.customer].filter(Boolean).join(' · ')}</div>
              </div>
            );
          })}
          {filtered.length === 0 && (
            <div style={{ padding: 20, textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
              {tr("ไม่พบ")} product
              {noSheetHits.length > 0 && <div style={{ marginTop: 4, fontSize: 11.5 }}>{tr('แต่เจอพาร์ทที่')} <b>{tr('ยังไม่มีใบของตัวเอง')}</b> {tr('ด้านล่าง')}</div>}
            </div>
          )}
          {/* 🔍 พาร์ทที่ไม่มีใบของตัวเอง แต่มีคนกรอกลูกไว้ในใบอื่น — กดแล้วกางเป็นตัวตั้งต้น (อ่านอย่างเดียว) */}
          {noSheetHits.map(h => (
            <div key={h.mat} onClick={() => setPartView({ mat: h.mat, sheetId: h.sheets[0].sheetId, sheets: h.sheets })}
              style={{ padding: '10px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer', background: 'var(--bg2-surf)', border: '1px dashed var(--blue-line)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {h.name || h.mat}
                </span>
                <span style={{ fontSize: 11, fontWeight: 800, padding: '2px 7px', borderRadius: 'var(--r-md)', flexShrink: 0, background: 'var(--blue-dim)', color: 'var(--blue)' }}>
                  {h.sheets.reduce((n, x) => n + x.count, 0)} {tr("ลูก")}
                </span>
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>
                {h.mat} {tr('· ยังไม่มีใบของตัวเอง — ลูกถูกกรอกไว้ในใบ')} {h.sheets.length > 1 ? `${h.sheets.length} ${tr("ใบ")}` : sheetLabel(h.sheets[0].sheetId)}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* right: BOM detail */}
      <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: 16 }}>
          {/* 🔍 มุมมองพาร์ทที่ "ยังไม่มีใบของตัวเอง" — กางจากใบที่กรอกลูกของมันไว้
              ⚠️ อ่านอย่างเดียว (ไม่ส่ง onDeleteDupes) — ลบแถวของ *ใบอื่น* จากหน้าต่างนี้ = ลบผิดใบเงียบๆ */}
          {partView && (
            <div style={{ background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', borderRadius: 'var(--r-md)', padding: '10px 12px', marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
                <span style={{ fontSize: 13, fontWeight: 800, color: 'var(--blue)' }}>{tr('มุมมองพาร์ท')} {partView.mat}</span>
                <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{nameOfMat(partView.mat)}</span>
                <button type="button" onClick={() => setPartView(null)}
                  style={{ ...btnSecondary, padding: '3px 10px', fontSize: 11.5, marginLeft: 'auto' }}>{tr('ปิดมุมมองนี้')}</button>
              </div>
              {parentsBar(partView.mat)}
              <div style={{ fontSize: 11.5, color: 'var(--text2)', lineHeight: 1.7, margin: '8px 0' }}>
                {tr("พาร์ทนี้")}<b>{tr('ยังไม่มีใบ BOM ของตัวเอง')}</b> {tr('— ลูกที่เห็นด้านล่างถูกกรอกไว้ในใบ')} <b>{sheetLabel(partView.sheetId)}</b>
                <br />{tr('เพิ่ม/แก้ลูกของพาร์ทนี้ ต้องไปแก้ที่ใบนั้น · อยากให้มันมีใบของตัวเอง กด')} <b>{tr('“เปิดใบ BOM ให้พาร์ทจากทะเบียน”')}</b> {tr("ทางซ้าย")}
                {partView.sheets?.length > 1 && (
                  <div style={{ marginTop: 5 }}>
                    ⚠️ <b>{tr('ลูกของพาร์ทนี้ถูกกรอกไว้')} {partView.sheets.length} {tr('ใบ')}</b> — {tr("เลือกดูทีละใบ (ระบบไม่รวมให้ รวม = นับซ้ำ")})
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      {partView.sheets.map(x => (
                        <button key={x.sheetId} type="button" onClick={() => setPartView(v => ({ ...v, sheetId: x.sheetId }))}
                          style={{ ...btnSecondary, padding: '3px 9px', fontSize: 11,
                            background: x.sheetId === partView.sheetId ? 'var(--blue-dim)' : 'var(--bg2)',
                            color: x.sheetId === partView.sheetId ? 'var(--blue)' : 'var(--text2)' }}>
                          {sheetLabel(x.sheetId)} ({x.count})
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
              <BomTreeView rootMat={partView.mat} rootName={nameOfMat(partView.mat)}
                bomOf={bomIx.bomOf} sheetFor={bomIx.sheetFor} ownSheetOf={bomIx.ownSheetOf}
                isOpSheet={isOpSheet} startSheet={partView.sheetId} onOpenSheet={openSheetOfMat} />
            </div>
          )}

        {!selProduct ? (
          !partView && <div style={{ padding: '60px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>{tr('← เลือก product เพื่อดู / แก้ไข BOM')}</div>
        ) : (
          <>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 16, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)' }}>{selProduct.name}</div>
                <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 2 }}>{[selProduct.p_no && `P/No: ${selProduct.p_no}`, selProduct.mat_no && `Mat: ${selProduct.mat_no}`, selProduct.line_name, selProduct.customer].filter(Boolean).join(' · ')}</div>
                {/* ↩ เส้นทางที่กดเข้ามาจากต้นไม้ (ใบ FG → ใบ sub-assembly) — ย้อนกลับได้ทีละชั้น */}
                {selProduct.mat_no && parentsBar(selProduct.mat_no)}
                {bomBack.length > 0 && (
                  <button type="button"
                    onClick={() => { const prev = bomBack[bomBack.length - 1];
                      const back = items.find(i => i.id === prev.id);
                      setBomBack(b => b.slice(0, -1));
                      if (back) { setSelProduct(back); setSearch(back.mat_no || ''); }
                      else toast.info(tr("ใบเดิมไม่อยู่ในลิสต์แล้ว — เลือกจากด้านซ้ายได้")); }}
                    style={{ ...btnSecondary, padding: '3px 10px', fontSize: 11.5, marginTop: 6 }}>
                    {tr("กลับไปใบ")} {bomBack[bomBack.length - 1].mat_no || bomBack[bomBack.length - 1].name}
                  </button>
                )}
                {/* กติกาการคีย์สูตรของขั้น — ผิดข้อนี้แล้วของเสียถูกตัดเบิ้ล (ดู scrapExplode.js ข้อ 1) */}
                {selProduct._op && (
                  <div style={{ marginTop: 6, fontSize: 11.5, lineHeight: 1.6, padding: '7px 10px', borderRadius: 'var(--r-md)', background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', color: 'var(--blue)', maxWidth: 620 }}>
                    <Icon glyph="🔩" size="1em" /> <b>{tr('รายการขั้นตอน (OP)')}</b>{selProduct._op.parent ? ` · ${tr("เป็นขั้นของ")} ${selProduct._op.parent}` : tr(" · ยังไม่ผูกพาร์ทจริง")}
                    {selProduct._op.seq != null && ` · ${tr("ลำดับขั้น")} ${selProduct._op.seq}`}
                    <br />{tr("สูตรที่นี่")} = <b>{tr("ของที่ \"ขั้นนี้\" ใส่เข้าไป (delta) เท่านั้น — ห้ามคีย์แบบสะสม")}</b>
                    {' '}{tr("ขั้นก่อนหน้าในสายเดียวกัน (พาร์ทจริงเดียวกัน + ลำดับขั้นน้อยกว่า) ระบบไล่ให้เองตอนตัดของเสีย")}
                    <br />{tr('ใช้ที่: ใบรายงานของเสีย')} <b>/scrap-report</b> → {tr("ปุ่ม ระเบิดขั้นตอน (เลขขั้นไม่มีใน SAP ตัดสต๊อกไม่ได้")})
                  </div>
                )}
              </div>
              {canCreate && (
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button type="button" className="pg-btn sm primary" onClick={() => openPicker('')}>{tr('+ เพิ่มพาร์ทย่อย')}</button>
                  <button type="button" className="pg-btn sm" onClick={() => { setCopySource(''); setShowCopyBom(true); }}>{tr('คัดลอก BOM จาก...')}</button>

                </div>
              )}
            </div>
            {/* 🔩 08/11 — ขั้น OP ของพาร์ทนี้ (ข้อมูลอยู่ใบของขั้น · โชว์/แก้จากหน้านี้) */}
            {selProduct?.mat_no && !selProduct._op && (
              <OpStepsPanel parent={selProduct} products={products} bomIx={bomIx}
                parentKids={items.filter(i => !String(i.parent_mat || '').trim())}
                canEdit={canEdit} guard={(what) => (guard ? guard(selProduct?.line_name, what) : true)}
                fullName={fullName} onChanged={loadAll} onOpenSheet={openSheetOfMat} />
            )}
            {/* 🌳 โครงหลายชั้นแบบ SAP (CS12) — ตารางด้านล่างเป็นชั้น 1 อย่างเดียว
                ต้องมีตัวกางถึงจะเห็นว่าของตัวไหนถูกนับซ้ำ (BOM ถูกแบนมาจาก SAP) */}
            {!loading && items.length > 0 && selProduct?.mat_no && (
              <div style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '10px 12px', marginBottom: 12 }}>
                <div onClick={() => setShowTree(v => !v)}
                  style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 800, color: 'var(--text)' }}>
                  {tr("โครงหลายชั้น (แบบ")} SAP Display Multilevel BOM)
                  <span style={{ marginLeft: 'auto', fontSize: 11, color: 'var(--muted)' }}>{showTree ? '▾' : '▸'}</span>
                </div>
                {showTree && (
                  <div style={{ marginTop: 10 }}>
                    <BomTreeView rootMat={selProduct.mat_no} rootName={selProduct.name}
                      bomOf={bomIx.bomOf} sheetFor={bomIx.sheetFor} ownSheetOf={bomIx.ownSheetOf}
                      isOpSheet={isOpSheet}
                      onDeleteDupes={mayDelete ? handleDeleteDupes : undefined}
                      onOpenSheet={openSheetOfMat} />
                  </div>
                )}
              </div>
            )}

            {loading ? (
              <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด...')}</div>
            ) : items.length === 0 ? (
              /* 🔴 ใบนี้ว่าง ≠ พาร์ทนี้ไม่มีลูก — ถ้ามีใบอื่นกรอกลูกของมันไว้ ต้องบอก ห้ามขึ้น "ยังไม่มีพาร์ทย่อย"
                 (เคสจริง 14/10: ใบ 20058495 ว่าง ทั้งที่ใบ FG 10086024 กรอกลูกของมันไว้แล้ว — user เรียกว่า "มั่ว") */
              kidsElsewhere.length > 0 ? (() => {
                const showId = kidsElsewhere.some(x => x.sheetId === borrowSheet) ? borrowSheet : kidsElsewhere[0].sheetId;
                return (
                  <div style={{ background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', borderRadius: 'var(--r-md)', padding: '10px 12px' }}>
                    <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--amber)', marginBottom: 4 }}>
                      ⚠️ {tr("ใบนี้ยังไม่มีพาร์ทย่อยของตัวเอง — แต่ลูกของ")} {selProduct.mat_no} {tr("ถูกกรอกไว้ในใบอื่นแล้ว")}
                    </div>
                    <div style={{ fontSize: 11.5, color: 'var(--text2)', lineHeight: 1.7 }}>
                      {tr("ของที่เห็นด้านล่าง")} <b>{tr('ไม่ใช่ของใบนี้')}</b> {tr('— มาจากใบ')} <b>{sheetLabel(showId)}</b> ·
                      {tr("ระบบ")}<b>{tr('ไม่ย้ายให้เอง')}</b> ({tr("ย้ายผิด = ความต้องการวัตถุดิบเพี้ยน PE/Planning ตัดสิน")})
                      {canCreate && tr(" · จะกรอกให้ใบนี้มีของตัวเอง กด \"+ เพิ่มพาร์ทย่อย\" ด้านบน")}
                    </div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', margin: '7px 0' }}>
                      {kidsElsewhere.map(x => (
                        <button key={x.sheetId} type="button" onClick={() => setBorrowSheet(x.sheetId)}
                          style={{ ...btnSecondary, padding: '3px 9px', fontSize: 11,
                            background: x.sheetId === showId ? 'var(--amber-dim)' : 'var(--bg2)',
                            color: x.sheetId === showId ? 'var(--amber)' : 'var(--text2)' }}>
                          {sheetLabel(x.sheetId)} ({x.count})
                        </button>
                      ))}
                      <button type="button" onClick={() => openSheetOfMat(products.find(pr => pr.id === showId)?.mat_no || '')}
                        disabled={!products.find(pr => pr.id === showId)?.mat_no}
                        style={{ ...btnSecondary, padding: '3px 9px', fontSize: 11 }}>{tr('ไปเปิดใบนั้น')}</button>
                    </div>
                    <BomTreeView rootMat={selProduct.mat_no} rootName={selProduct.name}
                      bomOf={bomIx.bomOf} sheetFor={bomIx.sheetFor} ownSheetOf={bomIx.ownSheetOf}
                      isOpSheet={isOpSheet} startSheet={showId} onOpenSheet={openSheetOfMat} />
                  </div>
                );
              })() : (
                <div style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 13, background: 'var(--bg2-surf)', borderRadius: 'var(--r-md)', border: '1px dashed var(--border)' }}>
                  {tr("ยังไม่มีพาร์ทย่อยใน BOM นี้")}{canCreate && tr(" — กด \"+ เพิ่มพาร์ทย่อย\" เพื่อเริ่ม")}
                </div>
              )
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ background: 'var(--bg2)' }}>
                      <TH w={62}>Item</TH><TH w={150}>{tr('ชั้น / ขั้นตอน')}</TH><TH>Part Name</TH><TH>Part No.</TH><TH>Mat SAP</TH><TH w={90}>{tr('ใช้/ชิ้น')}</TH><TH w={90}>Qty/Pkg</TH><TH w={60}>{tr('หน่วย')}</TH><TH w={70}>{tr('คลัง')}</TH><TH>{tr('ผลิตที่ไลน์')}</TH><TH>Supplier</TH>
                      {(canEdit || mayDelete) && <TH w={90}> </TH>}
                    </tr>
                  </thead>
                  <tbody>
                    {items.map(it => (
                      <tr key={it.id}>
                        {/* 📍 เลขรายการในใบ BOM ของตัวแม่นี้ (SAP Item) — **นับใหม่ทุกตัวแม่**
                            ยังไม่ตั้ง = "—" ห้ามโชว์ 0000 (ไม่ใช่รายการแรก แต่คือยังไม่ระบุ) */}
                        <TD style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 700, color: it.item_no ? 'var(--text2)' : 'var(--muted)' }}>
                          {itemNoLabel(it.item_no) || '—'}
                        </TD>
                        {/* 🌳 ชั้นของบรรทัดนี้ + ขั้นตอนที่ใส่เข้าไป (2026-09-16)
                            เดิมทุกบรรทัดถูกตรึงชั้น 1 เพราะตัวแม่ต้องเป็น dr_products — ตอนนี้เลือกได้
                            ⚠️ ตัวเลือกคือ "บรรทัดอื่นในใบนี้" เท่านั้น (ข้ามใบ = คนละ BOM ห้ามย้าย) */}
                        <TD>
                          {canEdit ? (
                            <select value={it.parent_mat || ''} onChange={e => doMoveLine(it, e.target.value)}
                              title={tr('ย้ายบรรทัดนี้ไปเป็นลูกของบรรทัดอื่นในใบเดียวกัน')}
                              style={{ ...inputSt, width: 140, padding: '4px 6px', fontSize: 11.5 }}>
                              <option value="">{tr('— ชั้น 1 (ใต้')} {selProduct.mat_no || 'FG'}) —</option>
                              {items.filter(o => o.id !== it.id && o.mat_no).map(o => (
                                <option key={o.id} value={o.mat_no}>{tr('ใต้')} {o.mat_no}</option>
                              ))}
                            </select>
                          ) : (
                            <span style={{ fontSize: 11.5, color: it.parent_mat ? 'var(--blue)' : 'var(--muted)' }}>
                              {it.parent_mat ? `↳ ${tr("ใต้")} ${it.parent_mat}` : tr("ชั้น 1")}
                            </span>
                          )}
                          {it.op_no && (
                            <span title={tr('ขั้นตอน (PFC) ที่ชิ้นนี้ถูกใส่เข้าไป')} style={{ marginLeft: 4, fontSize: 11, fontWeight: 700, padding: '1px 6px', borderRadius: 'var(--r-md)', background: 'var(--blue-dim)', color: 'var(--blue)', whiteSpace: 'nowrap' }}>
                              OP {it.op_no}
                            </span>
                          )}
                        </TD>
                        <TD style={{ fontWeight: 600 }}>{it.part_name}</TD>
                        <TD style={{ fontFamily: 'monospace', fontSize: 12, color: 'var(--text2)' }}>{it.part_no || '—'}</TD>
                        <TD style={{ fontWeight: 700, fontFamily: 'monospace', color: 'var(--blue)' }}>{it.mat_no}</TD>
                        {/* ⚠️ จำนวนต้องมีหน่วยติดตัว (user 2026-09-02) — coil เป็น KG ไม่ใช่ชิ้น
                            "0.341" กับ "5" ดูเหมือนหน่วยเดียวกันถ้าไม่บอก */}
                        <TD style={{ fontWeight: 800, color: 'var(--accent)', textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {Number(it.qty_per_unit)}
                          <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', marginLeft: 3 }}>{uomLabel(it.uom) || '⚠'}</span>
                        </TD>
                        <TD style={{ fontWeight: 700, color: 'var(--amber)', textAlign: 'right' }}>{it.qty_per_pkg ? Number(it.qty_per_pkg) : '—'}</TD>
                        {/* PC / EA / pcs ในฐานเป็นของเดียวกัน 3 สะกด — แสดงให้เป็นมาตรฐานเดียว (ไม่แก้ค่าใน DB) */}
                        <TD style={{ color: it.uom ? 'var(--muted)' : 'var(--amber)', fontWeight: it.uom ? 400 : 700 }}>
                          {uomLabel(it.uom) || tr("⚠ ไม่ระบุ")}
                        </TD>
                        {/* 🏬 คลังที่เบิกชิ้นส่วนบรรทัดนี้ (SAP Stor.Loc.)
                            ไม่ระบุ = "—" → ระบบยังเบิกตามพฤติกรรมเดิม (line_name/STORE) ไม่ใช่ error */}
                        <TD style={{ fontFamily: 'monospace', fontSize: 12 }}>
                          {(() => {
                            const c = slocLabel(it.storage_location);
                            if (!c) return <span style={{ color: 'var(--muted)' }}>—</span>;
                            const reg = slocs.find(s => slocLabel(s.code) === c);
                            const meta = slocKindMeta(reg?.kind);
                            // รหัสที่ยังไม่ลงทะเบียน = ส้ม + ⚠ (ห้ามแสดงเหมือนรหัสปกติ อาจพิมพ์ผิด)
                            return (
                              <span title={reg ? `${reg.name}` : tr("ยังไม่อยู่ในทะเบียนรหัสคลัง")}
                                style={{ fontWeight: 700, padding: '2px 7px', borderRadius: 'var(--r-md)', whiteSpace: 'nowrap',
                                  background: reg ? `${tint(meta.color, 'dim')}` : 'var(--amber-dim)',
                                  color: reg ? meta.color : 'var(--amber)' }}>
                                {reg ? '' : '⚠ '}{c}
                              </span>
                            );
                          })()}
                        </TD>
                        <TD>{it.source_line
                          ? <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 8px', borderRadius: 'var(--r-md)', background: 'var(--blue-dim)', color: 'var(--blue)' }}>{it.source_line}</span>
                          : <span style={{ color: 'var(--muted)' }}>—</span>}</TD>
                        <TD style={{ color: 'var(--muted)', fontSize: 12 }}>{it.supplier || '—'}</TD>
                        {(canEdit || mayDelete) && (
                          <TD>
                            <div style={{ display: 'flex', gap: 6 }}>
                              {canEdit && <button type="button" className="pg-btn sm" onClick={() => openEdit_(it)}><Icon glyph="✏️" size="1em" /></button>}
                              {mayDelete && <DeleteButton onClick={() => handleDelete(it)} title={tr('ลบ')} />}
                            </div>
                          </TD>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {/* ══ เลือกพาร์ทจากทะเบียน มาเปิดเป็น "หัวใบ BOM" ══ */}
      {headPick && (
        <PartsPickModal parts={partsMaster} onClose={() => setHeadPick(false)}
          onPick={(pt) => { setHeadPick(false); makeBomHead(pt); }} />
      )}

      {/* ══ PICKER MODAL — เลือกพาร์ทจาก Material Master ══ */}
      {showPicker && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', width: 'min(700px,100%)', maxHeight: '88vh', display: 'flex', flexDirection: 'column' }}>
            {/* header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)', marginBottom: 2 }}>{<><Icon glyph="➕" size="1em" /> {tr('เพิ่มพาร์ทย่อยใน BOM')}</>}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>{selProduct?.name} · {tr("เลือกหลายรายการได้ แล้วกรอก QTY ก่อนกด \"เพิ่ม")}"</div>
              {/* 🌳 เลือกชั้นที่จะเพิ่มเข้าไป — mat เดียวกันอยู่ใต้ตัวแม่คนละตัวได้ (ตรงกับ SAP)
                  เคสจริง 21/09: คอยล์ 50027085 อยู่ใต้ทั้ง 20058490 (RH) และ 20058491 (LH) ข้างละ 0.321 KG */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{tr('เพิ่มเข้าไปใต้:')}</span>
                <select value={pickerParent} onChange={e => { setPickerParent(e.target.value); setPickerSel([]); }}
                  style={{ ...inputSt, width: 260, padding: '5px 8px', fontSize: 12, background: 'var(--bg2)' }}>
                  <option value="">{tr('— ชั้น 1 (ใต้')} {selProduct?.mat_no || 'FG'}) —</option>
                  {[...new Map(items.filter(o => o.mat_no).map(o => [o.mat_no, o])).values()].map(o => (
                    <option key={o.id} value={o.mat_no}>{tr('ใต้')} {o.part_name || o.mat_no}{o.part_name ? ` · MAT ${o.mat_no}` : ''}</option>
                  ))}
                </select>
                {pickerParent && (
                  <span style={{ fontSize: 11, color: 'var(--blue)' }}>
                    {tr("พาร์ทที่มีอยู่ใต้ตัวอื่นแล้ว ยังเลือกซ้ำมาใส่ตรงนี้ได้ (คนละชั้น = คนละบรรทัด")})
                  </span>
                )}
              </div>
            </div>

            {/* search */}
            <div style={{ padding: '10px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
              <SearchInput autoFocus value={pickerQ} onChange={setPickerQ}
                fields="Part Name / Mat SAP / Part No. / Supplier" inputStyle={{ ...inputSt, background: 'var(--bg2)' }} />
            </div>

            {/* list */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px', display: 'flex', flexDirection: 'column', gap: 4 }}>
              {pickerFiltered.length === 0 && (
                <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
                  {pickerSource.length === 0 ? tr("ยังไม่มีพาร์ทในทะเบียน — ไปเพิ่มที่ แท็บ Material Master ก่อน") : tr("ไม่พบพาร์ทที่ตรงเงื่อนไข")}
                </div>
              )}
              {pickerFiltered.map(p => {
                const sel = pickerSel.find(x => x.part.id === p.id);
                return (
                  <div key={p.id} onClick={() => togglePick(p)} style={{
                    padding: '10px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                    background: sel ? 'rgba(61,214,92,0.08)' : 'var(--bg2)',
                    border: `1px solid ${sel ? 'rgba(61,214,92,0.45)' : 'var(--border)'}`,
                    display: 'flex', alignItems: 'center', gap: 12,
                  }}>
                    <div style={{ width: 20, height: 20, borderRadius: 'var(--r-xs)', border: `2px solid ${sel ? 'var(--accent)' : 'var(--border)'}`, background: sel ? 'var(--accent)' : 'transparent', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, color: '#08130a' }}>{sel ? '✓' : ''}</div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--text)' }}>
                        {!pickerParent && deepMats.has((p.mat_no || '').trim().toUpperCase()) && (
                          <span title={`${p.mat_no} ${tr("อยู่ใต้")} ${deepMats.get((p.mat_no || '').trim().toUpperCase())} ${tr("ในใบนี้แล้ว — ใส่ชั้น 1 อีกจะกลายเป็นนับซ้ำ")}`}
                            style={{ marginRight: 5, fontSize: 11, fontWeight: 800, padding: '1px 6px', borderRadius: 'var(--r-md)',
                              background: 'var(--red-dim)', color: 'var(--red)' }}>
                            🔴 {tr("อยู่ใต้")} {deepMats.get((p.mat_no || '').trim().toUpperCase())} {tr("แล้ว")}
                          </span>
                        )}
                        {p._made && (
                          <span title={tr('พาร์ทที่เราผลิตเอง — ยังไม่อยู่ในทะเบียนชิ้นส่วน ระบบจะลงทะเบียนให้ตอนบันทึก')}
                            style={{ marginRight: 5, fontSize: 11, fontWeight: 800, padding: '1px 6px', borderRadius: 'var(--r-md)',
                              background: 'var(--amber-dim)', color: 'var(--amber)' }}>{tr('ผลิตเอง')}</span>
                        )}
                        {p.part_name}
                      </div>
                      <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 1 }}>
                        {/* ลำดับ Part No. → MAT (UI §6.21) */}
                        {p.part_no && <span style={{ fontFamily: 'monospace', color: 'var(--blue)', fontWeight: 700 }}>{p.part_no}</span>}
                        <span style={{ fontFamily: 'monospace', color: p.part_no ? 'var(--muted)' : 'var(--blue)', fontWeight: p.part_no ? 400 : 700 }}>{p.part_no ? ' · ' : ''}MAT {p.mat_no}</span>
                        {p.supplier && <span> · {p.supplier}</span>}
                        <span> · {p.uom}</span>
                        {p.qty_per_pkg && <span> · {p.qty_per_pkg}/pkg</span>}
                      </div>
                    </div>
                    {sel && (
                      <div onClick={e => e.stopPropagation()} style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                        <label style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, whiteSpace: 'nowrap' }}>{tr('QTY/ชิ้น')}</label>
                        <input type="number" min="0.001" step="any" value={sel.qty_per_unit}
                          onChange={e => setPickQty(p.id, e.target.value)}
                          style={{ ...inputSt, width: 72, textAlign: 'center', fontSize: 14, fontWeight: 800, padding: '4px 8px', background: 'var(--bg)' }} />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* selected summary + action */}
            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', flexShrink: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                {pickerSel.length > 0
                  ? <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{tr('✓ เลือกแล้ว')} {pickerSel.length} {tr('รายการ')}</span>
                  : tr("คลิกพาร์ทเพื่อเลือก")}
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setShowPicker(false)} style={btnSecondary}>{tr('ยกเลิก')}</button>
                <BusyButton bare onClick={handlePickerSave} busy={saving} disabled={!pickerSel.length}
                  style={{ ...btnPrimary, opacity: (saving || !pickerSel.length) ? 0.5 : 1 }}>
                  {`${tr("เพิ่ม")} ${pickerSel.length || ''} ${tr("พาร์ท")}`}
                </BusyButton>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ══ EDIT MODAL — แก้ QTY ของ BOM row ══ */}
      {showEdit && editItem && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(380px,100%)' }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)', marginBottom: 2 }}>{<><Icon glyph="✏️" size="1em" /> {tr('แก้ไข BOM')}</>}</div>
            {/* ลำดับ ชื่องาน → MAT (UI §6.21) */}
            <div style={{ fontSize: 12, color: 'var(--blue)', fontFamily: 'monospace', marginBottom: 12 }}>MAT {editItem.mat_no}</div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              {/* 🔴 02/10 (feedback user "กดปุ่มดินสอแก้ไขก็ไม่ได้"): เดิมชื่อพาร์ทเป็นข้อความอ่านอย่างเดียว
                  ⇒ แถวที่ชื่อเข้ามาผิด (เช่นนำเข้าแล้วได้เลข MAT เป็นชื่อ) **แก้ในจอไม่ได้เลย**
                  SAP ยัด "ชื่อ + Part No." ไว้ในคอลัมน์ Object description ช่องเดียว ⇒ ต้องแยกเองได้ */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('ชื่อพาร์ท (Part Name) *')}</label>
                <input style={inputSt} value={form.part_name} onChange={e => setForm(f => ({ ...f, part_name: e.target.value }))}
                  placeholder={tr('เช่น PACK SUPT ASY RAD-FVL')} />
                {String(form.part_name).trim() === String(editItem.mat_no).trim() && (
                  <div style={{ fontSize: 11, color: 'var(--amber)', fontWeight: 700, marginTop: 3 }}>{tr('⚠ ชื่อยังเป็นเลข MAT — แถวนี้นำเข้ามาตอนตัวแกะยังอ่านคอลัมน์ชื่อไม่ได้ (แก้แล้ว 02/10) · นำเข้าไฟล์เดิมซ้ำจะเติมชื่อให้เอง')}</div>
                )}
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('Part No. (ลูกค้า)')}</label>
                <input style={{ ...inputSt, fontFamily: 'monospace' }} value={form.part_no} onChange={e => setForm(f => ({ ...f, part_no: e.target.value }))}
                  placeholder={tr('SAP ไม่มีคอลัมน์นี้แยก — อยู่ในชื่อ เช่น …-MB3B-8A297-CB')} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('QTY / ชิ้นงาน *')}</label>
                <input autoFocus type="number" min="0.001" step="any" style={{ ...inputSt, fontSize: 22, fontWeight: 900, textAlign: 'center' }} value={form.qty_per_unit} onChange={e => setForm(f => ({ ...f, qty_per_unit: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>QTY / Packaging</label>
                <input type="number" min="1" step="any" style={inputSt} value={form.qty_per_pkg} onChange={e => setForm(f => ({ ...f, qty_per_pkg: e.target.value }))} placeholder={tr('จำนวนต่อกล่อง/แพ็ค')} />
              </div>
              {/* 🏭 ขั้นตอนที่ชิ้นนี้ถูกใส่เข้าไป (PFC) — จุดที่ **เหนือ SAP** (2026-09-16 · คำสั่ง user
                  "ถ้าทำเลเวล bom ได้แบบ pfc … เหนือกว่า sap ตรงที่เรามี OP")
                  SAP แยก BOM (ต้นไม้วัสดุ) กับ Routing (ขั้นตอน) แล้วการผูก component→operation
                  เป็น optional ที่แทบไม่มีใคร maintain · ของเราบรรทัดเดียวตอบทั้งสองคำถาม */}
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>
                  {tr('ขั้นตอนที่ใส่เข้าไป (เลข OP ตาม PFC)')}
                </label>
                <input style={{ ...inputSt, fontFamily: 'monospace' }} maxLength={20}
                  value={form.op_no} onChange={e => setForm(f => ({ ...f, op_no: e.target.value }))}
                  placeholder={tr('เช่น 190 — ไม่รู้ปล่อยว่าง ห้ามเดา')} />
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3, lineHeight: 1.4 }}>
                  {tr("ใช้ตอบ \"ของเสียหลุดขั้นไหน ตัดอะไร\" · \"สโตร์ต้องส่งของนี้ไปขั้นไหน\" — ว่าง = ยังไม่ระบุ (ไม่ใช่")} error)
                </div>
              </div>
              {/* 📍 2 ช่องนี้เทียบกับ SAP โดยตรง (user ทัก 2026-09-02 ว่าเรายังไม่มี) */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('เลขรายการ (Item)')}</label>
                  <input type="number" min="1" max="9999" step="10" style={{ ...inputSt, fontFamily: 'monospace' }}
                    value={form.item_no} onChange={e => setForm(f => ({ ...f, item_no: e.target.value }))}
                    placeholder={String(nextItemNo(items))} />
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3, lineHeight: 1.4 }}>
                    {itemNoLabel(form.item_no) ? <>{tr('จะบันทึกเป็น')} <b style={{ color: 'var(--text2)' }}>{itemNoLabel(form.item_no)}</b> · </> : null}
                    {tr("นับใหม่ทุกตัวแม่ · เว้นทีละ 10 เพื่อแทรกกลางได้")}
                  </div>
                </div>
                <div>
                  <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('คลังที่เบิก (Stor.Loc.)')}</label>
                  {/* เลือกจากทะเบียนเป็นหลัก — รหัสต้องนิ่ง ไม่งั้นจับคู่ไม่ได้
                      แต่ต้องพิมพ์เองได้ด้วย (PE อาจไม่มีสิทธิ์แก้ทะเบียน = ห้ามทางตัน) */}
                  {slocFree ? (
                    <input autoFocus style={{ ...inputSt, fontFamily: 'monospace', textTransform: 'uppercase' }} maxLength={6}
                      value={form.storage_location} onChange={e => setForm(f => ({ ...f, storage_location: e.target.value }))}
                      placeholder={tr('เช่น S401')} />
                  ) : (
                    <select style={{ ...inputSt, fontFamily: 'monospace' }} value={slocInList ? slocLabel(form.storage_location) : ''}
                      onChange={e => {
                        if (e.target.value === '__free') { setSlocFree(true); setForm(f => ({ ...f, storage_location: '' })); return; }
                        setForm(f => ({ ...f, storage_location: e.target.value }));
                      }}>
                      <option value="">{tr('— ยังไม่ระบุ —')}</option>
                      {slocChoices.map(s => (
                        <option key={s.code} value={s.code}>{s.code} · {s.name}</option>
                      ))}
                      <option value="__free">{tr('พิมพ์รหัสเอง (ยังไม่ลงทะเบียน)')}</option>
                    </select>
                  )}
                  <div style={{ fontSize: 11, marginTop: 3, lineHeight: 1.45 }}>
                    {slocFree && (
                      <div style={{ marginBottom: 2 }}>
                        <span style={{ color: 'var(--muted)' }}>{SLOC_FORMAT_HINT} · </span>
                        <span onClick={() => { setSlocFree(false); setForm(f => ({ ...f, storage_location: '' })); }}
                          style={{ color: 'var(--blue)', cursor: 'pointer', fontWeight: 700 }}>{tr('เลือกจากทะเบียนแทน')}</span>
                      </div>
                    )}
                    {/* ⚠ ต้องบอกทั้ง 2 กรณี: รูปแบบผิด (บันทึกไม่ได้) กับ ยังไม่ลงทะเบียน (บันทึกได้แต่ควรไปเพิ่ม) */}
                    {slocBadFormat && <div style={{ color: 'var(--red)', fontWeight: 700 }}>{tr('🔴 รูปแบบไม่ถูก —')} {SLOC_FORMAT_HINT}</div>}
                    {!slocBadFormat && slocUnregistered && (
                      <div style={{ color: 'var(--amber)', fontWeight: 700 }}>{tr('⚠ รหัสนี้ยังไม่อยู่ในทะเบียน — บันทึกได้ แต่ควรไปเพิ่มที่ Line Stock → โซนคลัง')}</div>
                    )}
                    <div style={{ color: 'var(--muted)' }}>{tr('ยังไม่ผูกกับการตัดสต็อก — ระบบยังเบิกตามไลน์เหมือนเดิม')}</div>
                  </div>
                </div>
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('ผลิตที่ไลน์ (source line — พาร์ทผลิตเอง 200)')}</label>
                {/* 2026-09-07: source_line เป็น join key (Heijunka/StoreLotQueue/FlowTower/VSM จัดกลุ่มด้วยชื่อนี้) → เลือกจากทะเบียนไลน์
                    ผ่าน <LineSelect> ห้ามพิมพ์เอง (HDF-1 vs HDF1 = ไลน์ผีเงียบๆ) · ว่าง = ของซื้อ/วัตถุดิบ */}
                <LineSelect lines={plLines} value={form.source_line} onChange={v => setForm(f => ({ ...f, source_line: v }))}
                  placeholder={tr('เว้นว่าง = ของซื้อ/วัตถุดิบ (ดึงจากสโตร์)')} style={inputSt} />
              </div>
              <div>
                <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 4 }}>{tr('หมายเหตุ')}</label>
                <input style={inputSt} value={form.note} onChange={e => setForm(f => ({ ...f, note: e.target.value }))} />
              </div>
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 18 }}>
              <button onClick={() => setShowEdit(false)} style={btnSecondary}>{tr('ยกเลิก')}</button>
              <BusyButton bare onClick={handleEditSave} busy={saving} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1 }}>{tr('บันทึก')}</BusyButton>
            </div>
          </div>
        </div>
      )}

      {/* ══ COPY BOM MODAL ══ */}
      {/* 📥 พรีวิวก่อนนำเข้า — คนต้องเห็นว่าจะเปลี่ยนอะไรก่อนกด (ห้าม import เงียบ) */}
      {sapImp && (() => {
        const { parsed, diff, miss, target } = sapImp;
        const cell = { padding: '4px 8px', borderBottom: '1px solid var(--border)', fontSize: 11.5 };
        const pickKey = (r) => `${r.sheet_id}|${upMat(r.mat_no)}`;
        const nAdd = diff.add.filter(r => sapPick[pickKey(r)]).length;
        const nUpd = diff.update.filter(r => sapPick[pickKey(r)]).length;
        const setAllPick = (v) => setSapPick(m => Object.fromEntries(Object.keys(m).map(k => [k, v])));
        const pnPicked = Object.values(sapPn).filter(v => v.use && String(v.value || '').trim()).length;
        const pkgOf = (mat) => partsMaster.find(x => upMat(x.mat_no) === upMat(mat))?.qty_per_pkg || null;
        const pkgMissing = [...diff.add, ...diff.update].filter(r => !pkgOf(r.mat_no)).length;
        const pill = (bg, fg, txt) => <span style={{ fontSize: 12, fontWeight: 800, padding: '3px 10px', borderRadius: 'var(--r-pill)', background: bg, color: fg, border: `1px solid ${tint(fg, 'dim')}` }}>{txt}</span>;
        return (
          <div style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 2000, padding: 16 }}
            onClick={() => !sapBusy && setSapImp(null)}>
            <div onClick={e => e.stopPropagation()} style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 18, width: 'min(96vw, 880px)', maxHeight: '88vh', overflow: 'auto' }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)' }}><Icon glyph="📥" size="1em" /> {tr(importLabel('sap_bom'))}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', margin: '4px 0 12px' }}>
                {tr("หัวใบ")} <b style={{ color: 'var(--text)', fontFamily: 'monospace' }}>{parsed.root.mat_no || '—'}</b> {parsed.root.description}
                {parsed.root.plant && ` · Plant ${parsed.root.plant}`} {tr('· รูปแบบไฟล์')} {parsed.layout === 'multilevel' ? 'Display Multilevel BOM' : 'BOM & Routing Report'}
                <br />{tr('ใบหัว')} <b style={{ color: 'var(--accent)' }}>{target.mat_no} {target.name}</b> {tr('· ไฟล์มี')} {parsed.rows.length} {tr('บรรทัด · ลึกสุด')} {Math.max(...parsed.rows.map(r => r.depth))} {tr("ชั้น")}
                {/* 🏛️ 19/11 แบบ SAP: 1 MAT = 1 ใบ — ไฟล์หลายชั้นถูกแตกลงใบของตัวแม่แต่ละตัว */}
                <br />{tr('แตกเป็นใบละชั้นแบบ SAP')} {sapImp.sheets?.length || 0} {tr('ใบ')}:{' '}
                <span style={{ fontFamily: 'monospace', color: 'var(--text2)' }}>{(sapImp.sheets || []).map(sh => `${sh.mat} (${sh.n})`).join(' · ')}</span>
              </div>
              {(sapImp.noSheet?.length > 0 || sapImp.conflicts?.length > 0) && (
                <NoticeBar tone="warn" style={{ marginBottom: 10 }}>
                  {sapImp.noSheet?.length > 0 && <div>
                    <b style={{ color: 'var(--amber)' }}>{tr('ข้าม')} {sapImp.noSheet.length} {tr('ใบ — ยังไม่มีในทะเบียนสินค้า')}</b>{' '}
                    <span style={{ fontFamily: 'monospace' }}>{sapImp.noSheet.map(x => `${x.mat} (${x.n})`).join(' · ')}</span>
                    {' '}{tr('· กด "เปิดใบ BOM ให้พาร์ทจากทะเบียน" ก่อน แล้วนำเข้าไฟล์นี้ใหม่')}
                  </div>}
                  {(sapImp.conflicts || []).map(c => <div key={c.mat}>⚠️ {c.detail}</div>)}
                </NoticeBar>
              )}
              {(sapImp.opDrift?.length > 0 || sapImp.opDriftErr) && (
                <NoticeBar tone="warn" style={{ marginBottom: 10 }}>
                  {sapImp.opDriftErr
                    ? <div>⚠️ {tr('ตรวจขั้น OP เทียบ BOM ใหม่ไม่ได้')} — {sapImp.opDriftErr}</div>
                    : <>
                        <b style={{ color: 'var(--amber)' }}><Icon glyph="🔩" size="1em" /> {tr('ขั้น OP กินของที่ BOM SAP ใหม่ไม่มีแล้ว')} {sapImp.opDrift.length} {tr('รายการ')}</b>
                        {sapImp.opDrift.map(d => (
                          <div key={`${d.sheet}|${d.op}|${d.mat}`} style={{ fontFamily: 'monospace' }}>
                            {d.sheet}{d.parent !== d.sheet ? ` (OP ${tr("ของ")} ${d.parent})` : ''}: {tr('ขั้น')} {d.op} {tr('กิน')} {d.mat}
                          </div>
                        ))}
                        <div>{tr('· นำเข้าได้ แต่ต้องแก้ BOM ของขั้น OP ให้กินเบอร์ใหม่ (แท็บ BOM ของรหัสขั้น) ไม่งั้นขั้น OP จะตัดเบอร์เก่าต่อ')}</div>
                      </>}
                </NoticeBar>
              )}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
                {pill('rgba(61,214,92,0.10)', 'var(--accent)', `${tr("เพิ่ม")} ${diff.add.length}`)}
                {pill('var(--amber-dim)', 'var(--amber)', `${tr("แก้")} ${diff.update.length}`)}
                {pill('rgba(107,114,128,0.10)', 'var(--muted)', `= ${tr("เหมือนเดิม")} ${diff.same.length}`)}
                {pill('var(--blue-dim)', 'var(--blue)', `${tr("ลงทะเบียนพาร์ทใหม่")} ${miss.length}`)}
                {diff.extra.length > 0 && pill('var(--red-dim)', 'var(--red)', `⚠ ESM ${tr("มี แต่ SAP ไม่มี")} ${diff.extra.length}`)}
                {pnPicked > 0 && pill('var(--blue-dim)', 'var(--blue)', `Part No. ${tr("ที่ติ๊กไว้")} ${pnPicked}`)}
              </div>
              {/* 🏷️ SAP ไม่มีคอลัมน์ part no. — เบอร์ลูกค้าถูกพิมพ์ปนอยู่ใน Object description
                  ระบบถอดให้ดู **แต่ไม่เขียนเองจนกว่าจะติ๊ก** (user 05/10) */}
              <div style={{ fontSize: 11.5, color: 'var(--text2)', background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', borderRadius: 'var(--r-md)', padding: '8px 10px', marginBottom: 10, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <span>
                  <b style={{ color: 'var(--blue)' }}>Part No.</b> {tr("ไฟล์ SAP ไม่มีคอลัมน์นี้ — ระบบถอดจากข้อความชื่อให้ (เรียนรูปแบบจากทะเบียนที่ใช้อยู่จริง")}) · <b>{tr('ติ๊กเท่านั้นจึงจะบันทึก')}</b> · {tr("พิมพ์แก้ในช่องได้")}
                  {sapImp.prop?.conflict > 0 && <> · <b style={{ color: 'var(--red)' }}>{tr('ไม่ตรงกับทะเบียนเดิม')} {sapImp.prop.conflict} {tr('แถว')}</b> {tr('(ไม่ติ๊กให้ ต้องดูเอง)')}</>}
                </span>
                <span style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
                  <button type="button" onClick={() => setSapPn(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, use: true }])))}
                    style={{ ...btnSecondary, padding: '3px 10px', fontSize: 11 }}>{tr('ติ๊กทั้งหมด')}</button>
                  <button type="button" onClick={() => setSapPn(m => Object.fromEntries(Object.entries(m).map(([k, v]) => [k, { ...v, use: false }])))}
                    style={{ ...btnSecondary, padding: '3px 10px', fontSize: 11 }}>{tr('ล้างทั้งหมด')}</button>
                </span>
              </div>
              {pkgMissing > 0 && (
                <NoticeBar tone="warn" style={{ marginBottom: 10 }}>
                  <b style={{ color: 'var(--amber)' }}>{tr('QTY/PKG ยังไม่มีค่า')} {pkgMissing} {tr('แถว')}</b> — {tr("จำนวนต่อกล่อง")}
                  <b> {tr('ไม่มีอยู่ในไฟล์ SAP เลย')}</b> {tr("เป็นข้อมูลของทะเบียนพาร์ท ต้องมีคนกรอก (แถวที่ทะเบียนมีค่าแล้ว ระบบเติมให้เอง) · กรอกได้ที่แท็บ Material Master หรือปุ่มดินสอของแต่ละแถว")}
                </NoticeBar>
              )}
              {parsed.warnings.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--amber)', background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', borderRadius: 'var(--r-md)', padding: '8px 10px', marginBottom: 10 }}>
                  {parsed.warnings.map((w, i) => <div key={i}>⚠️ {w}</div>)}
                </div>
              )}
              {diff.extra.length > 0 && (
                <div style={{ fontSize: 11.5, color: 'var(--text2)', background: 'var(--red-dim)', border: '1px solid var(--red-line)', borderRadius: 'var(--r-md)', padding: '8px 10px', marginBottom: 10 }}>
                  <b style={{ color: 'var(--red)' }}>{tr('ไม่ลบให้')}</b> {tr('— แถวที่ SAP ไม่มี อาจเป็นของที่หน้างานเพิ่มเอง ให้คนตัดสิน:')}{' '}
                  <span style={{ fontFamily: 'monospace' }}>{diff.extra.map(r => `${r.sheet_mat} → ${r.mat_no}`).join(' · ')}</span>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text2)', marginBottom: 6 }}>
                <span><b>{tr('ติ๊กเลือกทีละบรรทัด')}</b> {tr('— แถวใหม่ติ๊กให้ · แถวที่ ESM เขียนไม่ตรง SAP () ไม่ติ๊ก ต้องเลือกเอง')}</span>
                <span style={{ display: 'flex', gap: 6, marginLeft: 'auto' }}>
                  <button type="button" onClick={() => setAllPick(true)} style={{ ...btnSecondary, padding: '3px 10px', fontSize: 11 }}>{tr('เลือกทุกบรรทัด')}</button>
                  <button type="button" onClick={() => setAllPick(false)} style={{ ...btnSecondary, padding: '3px 10px', fontSize: 11 }}>{tr('ไม่เลือกเลย')}</button>
                </span>
              </div>
              <div style={{ maxHeight: '38vh', overflow: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead><tr style={{ position: 'sticky', top: 0, background: 'var(--bg2)' }}>
                    {/* ลำดับคอลัมน์ตามกฎ 30/09: Part Name ก่อน MAT SAP (เลข MAT เป็นรหัสภายใน) */}
                    {['', tr("ชั้น"), 'ITEM', tr("รายละเอียด"), tr("Part No. (เสนอ)"), 'MAT SAP', tr("จำนวน"), tr("หน่วย"), 'QTY/PKG', tr("ลงใบ"), 'Prod.SLoc', 'Stor.Loc'].map(h =>
                      <th key={h} style={{ ...cell, textAlign: 'left', fontWeight: 700, color: 'var(--muted)' }}>{tr(h)}</th>)}
                  </tr></thead>
                  <tbody>
                    {[...diff.add.map(r => ({ ...r, _k: '' })), ...diff.update.map(r => ({ ...r, _k: '' }))].map((r, i) => (
                      <tr key={i} style={{ opacity: sapPick[pickKey(r)] ? 1 : 0.55 }}>
                        <td style={{ ...cell, whiteSpace: 'nowrap' }}>
                          <label style={{ display: 'inline-flex', gap: 4, alignItems: 'center', cursor: 'pointer' }}>
                            <input type="checkbox" checked={!!sapPick[pickKey(r)]} style={{ accentColor: 'var(--accent)' }}
                              onChange={e => setSapPick(m => ({ ...m, [pickKey(r)]: e.target.checked }))} />
                            {r._k}
                          </label>
                        </td>
                        <td style={{ ...cell, color: 'var(--muted)' }}>{'·'.repeat(r.depth - 1)}{r.depth}</td>
                        <td style={{ ...cell, fontFamily: 'monospace' }}>{r.item_no ?? '—'}</td>
                        <td style={cell}>{r.part_name}{r.diffs?.length ? <span style={{ color: 'var(--amber)' }}> · {r.diffs.join(' · ')}</span> : null}</td>
                        {(() => {
                          const key = upMat(r.mat_no), sel = sapPn[key], hit = sel?.hit;
                          const old = sapImp.pmPn?.get(key) || '';
                          if (!sel) return (
                            <td style={{ ...cell, color: 'var(--muted)' }} title={tr('ชื่อบรรทัดนี้ไม่มีเบอร์ที่ถอดได้ — ระบบไม่เดาให้')}>
                              {old ? <span style={{ fontFamily: 'monospace', color: 'var(--text2)' }}>{old}</span> : '—'}
                            </td>
                          );
                          return (
                            <td style={{ ...cell, minWidth: 190 }}>
                              <label style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
                                <input type="checkbox" checked={!!sel.use} style={{ accentColor: 'var(--accent)' }}
                                  onChange={e => setSapPn(m => ({ ...m, [key]: { ...m[key], use: e.target.checked } }))} />
                                <input value={sel.value} onChange={e => setSapPn(m => ({ ...m, [key]: { ...m[key], value: e.target.value, use: true } }))}
                                  style={{ flex: 1, minWidth: 0, fontFamily: 'monospace', fontSize: 11.5, padding: '2px 6px', borderRadius: 'var(--ctl-r)',
                                    border: `1px solid ${hit?.conflict ? 'var(--red)' : 'var(--border)'}`, background: 'var(--bg2-surf)', color: 'var(--text)' }} />
                              </label>
                              <div style={{ fontSize: 11, color: hit?.conflict ? 'var(--red)' : hit?.confidence === 'high' ? 'var(--accent)' : 'var(--amber)', marginTop: 2 }}>
                                {hit?.conflict ? `⚠ ${tr("ทะเบียนเดิมคือ")} ${hit.current}` : hit?.confidence === 'high' ? '✓ ' + hit.reason : '~ ' + hit?.reason}
                              </div>
                            </td>
                          );
                        })()}
                        <td style={{ ...cell, fontFamily: 'monospace', color: 'var(--blue)', fontWeight: 700 }}>{r.mat_no}</td>
                        <td style={{ ...cell, textAlign: 'right' }}>{r.qty_per_unit ?? '—'}</td>
                        <td style={cell}>{r.uom || '—'}</td>
                        <td style={{ ...cell, textAlign: 'right', color: pkgOf(r.mat_no) ? 'var(--amber)' : 'var(--muted)', fontWeight: pkgOf(r.mat_no) ? 700 : 400 }}>
                          {pkgOf(r.mat_no) || <span title={tr('ทะเบียนยังไม่ได้ตั้งจำนวนต่อกล่อง — ไฟล์ SAP ไม่มีข้อมูลนี้')}>{tr('ยังไม่ตั้ง')}</span>}
                        </td>
                        <td style={{ ...cell, fontFamily: 'monospace', color: 'var(--muted)' }}>{r.sheet_mat || '—'}</td>
                        <td style={{ ...cell, fontFamily: 'monospace', color: 'var(--blue)' }}>{r.prod_sloc || '—'}</td>
                        <td style={{ ...cell, fontFamily: 'monospace', color: 'var(--blue)' }}>{r.storage_location || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>
                <button onClick={() => setSapImp(null)} disabled={sapBusy} style={{ ...btnSecondary, padding: '8px 16px' }}>{tr('ยกเลิก')}</button>
                <button type="button" className="pg-btn sm primary" onClick={applySapImport} disabled={sapBusy || (!nAdd && !nUpd && !miss.length)}
                  style={{ opacity: sapBusy ? 0.6 : 1 }}>
                  {sapBusy ? tr("กำลังนำเข้า…") : `${tr("นำเข้าที่ติ๊ก (เพิ่ม")} ${nAdd} · ${tr("แก้")} ${nUpd})`}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {showCopyBom && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(420px,100%)' }}>
            <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)', marginBottom: 4 }}>{tr('คัดลอก BOM จาก Product อื่น')}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}>
              {tr("คัดลอกพาร์ทจาก BOM ของ product ที่เลือก เข้ามาใน")} <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{selProduct?.name}</span>
              <br/>({tr("พาร์ทที่มีอยู่แล้วจะถูกข้าม")})
            </div>
            <label style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', display: 'block', marginBottom: 6 }}>{tr('เลือก Product ต้นฉบับ')}</label>
            <select style={{ ...inputSt, marginBottom: 20 }} value={copySource} onChange={e => setCopySource(e.target.value)}>
              <option value="">{tr('— เลือก product —')}</option>
              {products
                .filter(p => p.id !== selProduct?.id && (counts[p.id] || 0) > 0)
                .map(p => (
                  <option key={p.id} value={p.id}>
                    {p.name}{p.customer ? ` [${p.customer}]` : ''}{p.line_name ? ` · ${p.line_name}` : ''} — {counts[p.id]} {tr('พาร์ท')}
                  </option>
                ))}
            </select>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={() => setShowCopyBom(false)} style={btnSecondary}>{tr('ยกเลิก')}</button>
              <button onClick={handleCopyBom} disabled={copying || !copySource} style={{ ...btnPrimary, opacity: (copying || !copySource) ? 0.5 : 1 }}>
                {copying ? '...' : tr('คัดลอก BOM')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
