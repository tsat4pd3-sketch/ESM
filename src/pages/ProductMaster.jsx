import { wrongFileText, ImportButton } from '../components/ImportKit';   // 📥 ปุ่มนำเข้ามาตรฐาน (UI §6.44)
import { whichImport, rowsFromText } from '../utils/importRegistry';
import { useState, useRef, useEffect, useMemo, useContext, useCallback, Fragment } from 'react';
import { lineNameCompare } from '../utils/lineHierarchy';
import { useObjectUrl } from '../utils/useObjectUrl';
import ReadOnlyNote from '../components/ReadOnlyNote';
import { Link, useSearchParams } from 'react-router-dom';
import { supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import { canWriteLine, writeBlockText } from '../utils/writeScope';   // 🔐 ชั้นที่ 3 — สินค้าของไลน์ส่วนงานอื่น (20/10)
import { invalidateTable } from '../utils/masterInvalidate';
import { toast } from '../components/Toast';
import { loadProcessTypes, procColor, procDisplay, activeProcessTypes } from '../utils/processTypes';
import ImageCropModal from '../components/ImageCropModal';
import { cropStd } from '../utils/imageStd';   // 🖼️ มาตรฐานขนาดรูปกลาง (08/12)
import { can, canDelete as canDeleteUtil } from '../utils/permissions';
import RoutingPanel from '../components/RoutingPanel';
import useTabParam from '../utils/useTabParam';
import CtReview from '../components/CtReview';
import { rawAsOutputWarning } from '../utils/matPrefix';
import { pairBlockReason } from '../utils/pairOrder';
import LineSelect from '../components/LineSelect';
import CustomerSelect from '../components/CustomerSelect';
import ProductSelect from '../components/ProductSelect';
import useColumnHistory from '../utils/useColumnHistory'; // 📜 MAT ที่เคยบันทึกใน kanban_standards — Product Master ไม่มีก็ยังเลือกซ้ำได้ (2026-09-07)
import { loadLinesRes } from '../utils/useProductionLines';
import { masterDeleteGuard } from '../utils/masterRefs'; // ด่านนับปลายทางก่อนลบทะเบียนที่จับคู่ด้วยข้อความ — 2026-10-18
import SimpleMasterPanel from '../components/SimpleMasterPanel';
import { invalidateCustomers } from '../utils/useCustomers';
import { invalidateSuppliers, SUPPLIER_KINDS } from '../utils/useSuppliers';
import { useUomUnitsState, invalidateUomUnits } from '../utils/useUomUnits'; // 📏 ทะเบียนหน่วยนับ (05/11)
import { buildUomIndex, normUom, DEFAULT_UOM } from '../utils/uom';
import InfoMore from '../components/InfoMore';
import BomDupPanel from '../components/BomDupPanel';
import BomPhantomPanel from '../components/BomPhantomPanel';
import { opDoubleCountRisk, opLinkIssues } from '../utils/opLink';
import { READINESS_COLOR, productReadiness } from '../utils/productReadiness';
import { checkWriteRows, checkWrite } from '../utils/dbWrite';
import { uploadOpts } from '../utils/storageUpload';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import FilterBar from '../components/FilterBar';
import SearchInput from '../components/SearchInput';
import { ALL } from '../utils/filterLabels';
import { loadDocForms } from '../utils/docForms';
import { downloadCsvDoc } from '../utils/csvDoc';
import { loadFamilyQtyTotals, familyQtyChip } from '../utils/familyTotals';
import { tr } from '../utils/i18n';
import { tint, toneVar } from '../utils/statusTone';
import { fetchAllRows } from '../utils/fetchAllRows';          // ทะเบียนที่โตได้ ห้าม select() เปล่า (เพดาน 1000 แถว)
import TabBar from '../components/TabBar';   // แถบเลือกมุมมอง = แท็บเส้นใต้มาตรฐาน (UI §6.36 ข้อ 0)
import { askConfirm } from '../utils/askConfirm';
import { localDateStr } from '../utils/workDate';
import { PartsPickModal, btnPrimary, btnSecondary, inputSt } from './productMaster/shared';
import { BOMPanel } from './productMaster/BomPanel';
import { PackagingPanel } from './productMaster/PackagingPanel';
import { PartsMasterPanel } from './productMaster/PartsMasterPanel';
import { KanbanStdPanel } from './productMaster/KanbanStdPanel';
import { ExportPanel } from './productMaster/ExportPanel';
import Icon from '../components/Icon';
import BusyButton from '../components/BusyButton';
import Field, { useFieldCheck } from '../components/Field';
import Switch from '../components/Switch';

/* กฎค่าผิด/ถูกของฟอร์ม (UI §6.63) · EC = ช่องที่ติดดาวเดิมแต่ไม่เคยเช็คจริง (MAT ใหม่ว่าง = ได้พาร์ทไม่มีเลข) */
const PRODUCT_RULES = { name: { required: true }, cycle_time_sec: { num: true, min: 0 }, target_per_shift: { int: true, min: 0 },
  lot_accumulate_threshold: { int: true, min: 1 } };
const EC_RULES = { ...PRODUCT_RULES, mat_no: { required: true }, p_no: { required: true }, effective_from: { required: true } };
const lotCross = (f) => (f.posting_mode === 'lot_accumulate' && !(Number(f.lot_accumulate_threshold) > 0)
  ? { lot_accumulate_threshold: { level: 'error', msg: tr("กรอกจำนวนสะสมขั้นต่ำ (เช่น 800, 1000) สำหรับโหมดสะสม lot") } } : {});
const KANBAN_RULES = { mat_no: { required: true }, qty_per_kanban: { required: true, int: true, min: 1 } };
// ทะเบียนลูกค้า/Supplier (DR customers · suppliers — 2026-09-08 single-source audit): แผง CRUD กลาง + picker กลาง
loadProcessTypes(); // master กระบวนการ data-driven

// แปล error DB ตอนเซฟสินค้าเป็นภาษาคน — เคสจริง: สร้างรายการ OP แล้วใส่เลขพาร์ทจริงในช่อง MAT.NO
// (2026-08-17 user เจอ "duplicate key ... dr_products_mat_no_key" แล้วอ่านไม่ออกว่าต้องแก้ยังไง)
const friendlySaveError = (error, matNo, isOperation) => {
  if (error?.code === '23505' && String(error.message || '').includes('mat_no')) {
    return isOperation
      ? `MAT.NO "${matNo}" ${tr("มีสินค้าอยู่แล้ว — รายการขั้นตอน (OP) ต้องตั้งเลข/ชื่อของขั้นเองไม่ซ้ำใคร (เช่น \"332 ขับนัท M6\") ส่วนเลขพาร์ทจริงใส่เฉพาะช่อง \"เป็นขั้นของพาร์ทจริง")} (MAT)"`
      : `MAT.NO "${matNo}" ${tr("มีสินค้าอยู่แล้วในระบบ — ค้นหาแล้วแก้ไขตัวเดิมแทน (สินค้าที่ปิดใช้งานอยู่ก็นับ")})`;
  }
  return error?.message || 'เกิดข้อผิดพลาด';
};

/* ─── PRODUCT MASTER ─────────────────────────────────────────────────────────
   ฐานข้อมูลกลางของ Product/Model ที่ใช้ร่วมกันในทุกโมดูล
   - Daily Report  → เลือก product ตอนเปิดกะ
   - BOM           → แตก subcomponent ต่อ product
   - Heijunka      → คำนวณ demand พาร์ทย่อยตามแผนผลิต
   - OEE Analytics → ดึง cycle_time_sec, target_per_shift
   - Dashboard     → KPI target vs actual
   ─────────────────────────────────────────────────────────────────────────── */

const BLANK = () => ({ name: '', code: '', mat_no: '', p_no: '', customer: '', line_name: '', cycle_time_sec: '', target_per_shift: '', process_type: 'welding_assembly', posting_mode: 'immediate', lot_accumulate_threshold: '', is_active: true, effective_from: '', image_url: '', pair_mat_no: '', is_operation: false, op_parent_mat: '', op_seq: '' });

/* ── ช่องเลือก MAT แบบพิมพ์ค้นหา (แทน <select> ยาวเป็นร้อยตัวที่ user ทัก "ตาลาย" 2026-08-17) ──
   พิมพ์เลข/ชื่อบางส่วน → กรองลิสต์ให้ · คลิกเลือก · ล้างช่อง = ไม่เลือก
   pattern เดียวกับช่องเครื่องจักรใน PmCoordination (input+ลิสต์กรอง) — ไม่ใช้ datalist เพราะ
   บาง browser ไม่กรองจาก label (ชื่อสินค้า) และบังคับพิมพ์ค่าเป๊ะ */
function MatSearchField({ value, onChange, options, placeholder, hint }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  useEffect(() => {
    const onDoc = (e) => { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);
  // เรียงตาม rank ก่อน (option ไม่มี rank = 0 เท่ากันหมด → ได้พฤติกรรมเรียงเลขเดิม) แล้วค่อยตามเลข
  const sorted = useMemo(
    () => [...options].sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)
      || String(a.mat_no).localeCompare(String(b.mat_no), undefined, { numeric: true })),
    [options]);
  // จัดอันดับผลค้น: เลขขึ้นต้นตรง → เลขมีคำนั้น → ชื่อมีคำนั้น (2026-08-17 — user พิมพ์ "30"
  // แล้วเจอแต่ตัวที่ชื่อมี "306" ขึ้นก่อน ส่วนเบอร์ 30xxxxx จมท้ายลิสต์จนคิดว่า "หาพาร์ทไม่เจอ")
  const nq = q.trim().toLowerCase();
  let filtered = sorted;
  if (nq) {
    const starts = [], inMat = [], inName = [];
    for (const o of sorted) {
      const m = String(o.mat_no).toLowerCase();
      if (m.startsWith(nq)) starts.push(o);
      else if (m.includes(nq)) inMat.push(o);
      else if (String(o.name || '').toLowerCase().includes(nq)) inName.push(o);
    }
    filtered = [...starts, ...inMat, ...inName];
  }
  const sel = value ? options.find(o => o.mat_no === value) : null;
  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      {sel ? (
        <div style={{ ...inputSt, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
            <b style={{ fontFamily: 'monospace' }}>{sel.mat_no}</b> — {sel.name}
          </span>
          <button type="button" onClick={() => { onChange(''); setQ(''); setOpen(true); }}
            style={{ border: 'none', background: 'none', color: 'var(--muted)', cursor: 'pointer', fontSize: 14, padding: 0, flexShrink: 0 }}
            data-tip={tr('ล้าง — เลือกใหม่')}>✕</button>
        </div>
      ) : (
        <input value={q} onChange={e => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)}
          placeholder={placeholder || tr('พิมพ์เลข MAT หรือชื่อ เพื่อค้นหา…')} style={inputSt} />
      )}
      {open && !sel && (
        <div style={{ position: 'absolute', zIndex: 30, top: '100%', left: 0, right: 0, marginTop: 4, maxHeight: 260, overflowY: 'auto', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', boxShadow: 'var(--shadow-float)' }}>
          {filtered.length === 0 && <div style={{ padding: '10px 12px', fontSize: 12, color: 'var(--muted)' }}>{tr("ไม่พบ")} "{q}" {tr("ในลิสต์")}</div>}
          {filtered.slice(0, 60).map(o => (
            <div key={o.mat_no} onClick={() => { onChange(o.mat_no); setOpen(false); setQ(''); }}
              style={{ padding: '7px 12px', fontSize: 12.5, cursor: 'pointer', borderBottom: '1px solid var(--border)', display: 'flex', gap: 8 }}
              onMouseEnter={e => e.currentTarget.style.background = 'var(--bg2)'}
              onMouseLeave={e => e.currentTarget.style.background = ''}>
              <b style={{ fontFamily: 'monospace', flexShrink: 0 }}>{o.mat_no}</b>
              <span style={{ color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1, minWidth: 0 }}>{o.name}</span>
              {o.tag && <span style={{ fontSize: 11, color: 'var(--muted)', flexShrink: 0 }}>{o.tag}</span>}
            </div>
          ))}
          {filtered.length > 60 && <div style={{ padding: '7px 12px', fontSize: 11, color: 'var(--muted)' }}>{tr('…อีก')} {filtered.length - 60} {tr('รายการ — พิมพ์เพิ่มเพื่อกรอง')}</div>}
        </div>
      )}
      {hint && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{hint}</div>}
    </div>
  );
}

/* ── Quick-link chips to connected modules ── */
function RelatedLinks({ matNo, productId }) {
  return (
    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
      <Link to="/heijunka" data-tip={tr('ดู Heijunka Kanban demand')} style={{ fontSize: 11, padding: '2px 9px', borderRadius: 10, background: 'var(--amber-dim)', color: 'var(--amber)', textDecoration: 'none', fontWeight: 700 }}><Icon glyph="🎴" size="1em" /> Kanban</Link>
      <Link to="/daily-report" data-tip={tr('บันทึกการผลิต')} style={{ fontSize: 11, padding: '2px 9px', borderRadius: 10, background: 'var(--blue-dim)', color: 'var(--blue)', textDecoration: 'none', fontWeight: 700 }}><Icon glyph="📊" size="1em" /> Daily Report</Link>
    </div>
  );
}

/* ✅ ชิปแถบความครบของสินค้า 1 ตัว — "งานใหม่มา ยังขาดอะไร จอบอกเอง" (2026-09-22)
   สถานะ/สี มาจาก `src/utils/productReadiness.js` ห้ามตั้งเองที่นี่
   🔴 เหลือง "…" = Routing/Packaging ที่ **อนาคตต้องบังคับ** (คำสั่ง user 22/09) — เตือน ไม่บล็อก
   กดชิปแล้วเด้งไปแท็บที่ต้องไปเติม (บทเรียน worklist: บอกเฉยๆ ว่าขาด = ไม่มีใครไปเติม) */

function ReadyChips({ ready, onGo, compact }) {
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
      {ready.steps.map(st => {
        const c = READINESS_COLOR[st.status];
        const fg = c.fg;
        const go = onGo && st.status !== 'na' ? () => onGo(st.key) : undefined;
        const title = st.hint ? `${st.label}: ${st.hint}`
          : st.status === 'ok' ? `${st.label}: ${tr("มีแล้ว")}`
          : st.status === 'na' ? `${st.label}: ${tr("ไม่เกี่ยวกับของชิ้นนี้")}`
          : st.status === 'wait' ? `${st.label}: ${tr("ยังไม่ได้ลง — อนาคตต้องบังคับ (ตอนนี้ยังไม่บล็อก")})`
          : `${st.label}: ${tr("ยังไม่ได้ลง — ต้องมี")}`;
        return (
          <button key={st.key} type="button" onClick={go} disabled={!go} data-tip={title}
            style={{ fontSize: 11, fontWeight: 700, padding: compact ? '1px 6px' : '2px 8px', borderRadius: 'var(--r-md)',
              background: tint(fg, 'dim'), color: fg, border: `1px solid ${tint(fg, 'dim')}`, cursor: go ? 'pointer' : 'default',
              fontFamily: 'var(--font-body)', lineHeight: 1.5 }}>
            <Icon glyph={st.icon} size="1em" /> {compact ? '' : tr(st.label) + ' '}{c.mark}{tr(st.hint) ? '*' : ''}
          </button>
        );
      })}
    </div>
  );
}

export default function ProductMaster() {
  /* 📏 ทะเบียนหน่วยนับ — ทุกจุดที่เขียนหน่วยลงฐานผ่าน normUom (EA/pcs → PC · utils/uom.js) */
  const uomState = useUomUnitsState();
  const uomIdx = useMemo(() => buildUomIndex(uomState.rows), [uomState.rows]);
  // ทะเบียนเอกสาร — ชื่อไฟล์ CSV อ่านเลขฟอร์มจาก cache นี้ (lazy chunk ต้องโหลดเอง)
  useEffect(() => { loadDocForms(); }, []);
  const { role, fullName, isDeptAdmin, section: homeSection, sections: scopeSecs,
          allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  // อ้าง isDeptAdmin เพื่อผูก re-render — can() อ่าน flag จาก module var (_deptAdmin) ที่โหลด async
  // ถ้าไม่ consume ค่านี้จาก context ปุ่มแก้ไขจะไม่โผล่จนกว่าจะ re-render ด้วยเหตุอื่น (แอดมินหน่วยงานติ๊กแล้วแต่แก้ไม่ได้)
  void isDeptAdmin;
  const canCreate = can('products', 'create', role);
  const canEdit   = can('products', 'edit', role);
  /* 🖥️🔴 ต้องผ่าน `canDelete()` ของกลาง (utils/permissions.js) — เดิมประกาศตัวแปรชื่อ `canDelete`
     ทับ util แล้วเรียกแค่ `can(...)` ⇒ อ่านโค้ดเหมือนมีด่าน แต่ **ด่าน "บัญชีกลางห้ามลบ" ไม่ทำงาน**
     (ออดิท 13/10 เจอแบบนี้ 5 หน้า) · เปลี่ยนชื่อตัวแปรเป็น `mayDelete` + เรียก util ผ่าน alias
     ⚠️ ห้ามตั้งชื่อตัวแปรท้องถิ่นว่า `canDelete` อีก — มีด่าน `no-shadow-candelete` */
  const mayDelete = canDeleteUtil('products', 'create', role);
  // ผูกแท็บกับ URL ตาม UI-CONVENTIONS §6.8 (2026-08-20 — worklist ใน /vsm ต้อง deep-link มาที่ ?tab=routing ได้)
  const [mainTab, setMainTab] = useTabParam(['products', 'bom', 'bomdup', 'phantom', 'packaging', 'parts', 'kanban', 'routing', 'ct', 'customers', 'suppliers', 'uom', 'export'], 'products');
  /* 🧩 เด้งไปแท็บ BOM แล้วเลือกแถวนั้นให้เลย (?tab=bom&mat=…) — ลิสต์ BOM ยาว 100+ แถว
     บอกให้ "ไปหาเอง" = คนไม่ไป (บทเรียนเดียวกับ worklist ที่ต้องกดได้ ไม่ใช่แค่บอกว่ามีปัญหา) */
  const [searchParams, setSearchParams] = useSearchParams();
  const openBomFor = (mat) => {
    const next = new URLSearchParams(searchParams);
    next.set('tab', 'bom');
    if (mat) next.set('mat', mat); else next.delete('mat');
    setSearchParams(next);
  };

  /* ✅ กดชิป "ยังไม่ครบ" แล้วพาไปแท็บที่ต้องไปเติมเลย (BOM เลือกแถวให้ด้วย) */
  const goFixStep = (it) => (key) => { if (key === 'bom') openBomFor(it.mat_no); else setMainTab(key); };

  /* ── state ── */
  const [items,   setItems]   = useState([]);
  const [lines,   setLines]   = useState([]);
  /* 🔐 ชั้นที่ 3 ของทะเบียนสินค้า (`dr_products.line_name`) — audit §14 · 20/10
     เดิมมีแค่ชั้น ② (`products:edit`) ⇒ หัวหน้าส่วนงานหนึ่งแก้ CT / โหมดลงยอด / ปิดใช้งาน
     สินค้าของไลน์อีกส่วนงานได้ (CT = ฐานของ %P ทุกกะ · ปิดใช้งาน = ไลน์เขาเปิดงานไม่ได้)
     · วัดจากข้อมูลจริง 20/10: 166 แถวที่มีผู้แก้ ทุกคนแก้เฉพาะไลน์ส่วนงานตัวเอง
       (หัวหน้า PD1-PD4 คนละ 4-6 ไลน์ · ที่เหลือถือใบผ่านข้ามหน่วย) ⇒ ด่านนี้ไม่กระทบงานจริงเลย
     🔴 สินค้าที่ยังไม่ผูกไลน์ (`line_name` ว่าง · วัดได้ 5 แถว) = ของกลาง ยังแก้ได้ตาม default
        — ถ้าบล็อกจะเพิ่มสินค้าใหม่ที่ยังไม่รู้ไลน์ไม่ได้เลย */
  const pCtx = { role, section: homeSection, sections: scopeSecs, allUnits, respCostCenters, scopeIdx };
  const pWrite = (lineName) => canWriteLine(pCtx, lineName, lines);
  const pGuard = (lineName, what) => {
    const w = pWrite(lineName);
    if (w.ok) return true;
    toast.error(writeBlockText(w, { what, unit: lineName || '' }));
    return false;
  };
  const [kanbanStds, setKanbanStds] = useState([]);
  // 📜 MAT ที่เคยบันทึกใน kanban_standards (DR) — แถวจาก Kanban Auto-Calc (product_id null) ยังเลือกแก้ qty ซ้ำได้ (2026-09-07)
  const kanbanMatHist = useColumnHistory(supabaseDR, 'kanban_standards', 'mat_no', { upper: true });
  const [familyTotals, setFamilyTotals] = useState({});
  /* 🔴 "อ่านยอดสะสมไม่ได้" ≠ "ยังไม่เคยผลิต" — ต้องเขียนบนจอ ห้ามซ่อนชิป (utils/familyTotals.js) */
  const [famTotalsFail, setFamTotalsFail] = useState(false);
  const [bomCounts, setBomCounts] = useState({});          // product_id → bom count
  const [bomRows, setBomRows] = useState([]);              // {product_id, mat_no, parent_mat} — จัดอันดับ parent ของ OP + หาลูกที่ใบอื่นกรอกไว้
  /* ✅ ความครบของข้อมูลต่อสินค้า (2026-09-22) — ดึงแค่คีย์ 2 ตาราง (ตัวเล็กมาก) ไม่ใช่ทั้งแถว (กฎเหล็ก 11 egress)
     routing ผูกด้วย mat_no · packaging ผูกด้วย product_id — คนละคีย์ ห้ามสลับ */
  const [routingMats, setRoutingMats] = useState(() => new Set());
  const [packagedIds, setPackagedIds] = useState(() => new Set());

  const [editing,  setEditing]  = useState(null);          // id | 'new' | null
  const [ecSource, setEcSource] = useState(null);
  const [form,     setForm]     = useState(BLANK());
  const [saving,   setSaving]   = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const imagePreview = useObjectUrl(imageFile);   // blob URL สร้างครั้งเดียวต่อไฟล์ + revoke เอง (ห้าม createObjectURL ใน render)
  const [cropFile, setCropFile] = useState(null);
  const [imageUploading, setImageUploading] = useState(false);

  const [kanbanEditing, setKanbanEditing] = useState(null);
  const [kanbanForm,    setKanbanForm]    = useState({ product_id: '', mat_no: '', qty_per_kanban: 1, is_active: true });
  const fc = useFieldCheck(editing ? form : null, ecSource ? EC_RULES : PRODUCT_RULES, lotCross);
  const kbFc = useFieldCheck(kanbanEditing ? kanbanForm : null, KANBAN_RULES);
  const [kanbanSaving,  setKanbanSaving]  = useState(false);

  // ทะเบียนกลาง Material Master — โมเดล material master: ตัวตนสินค้า (mat_no/ชื่อ/UOM) อยู่ parts_master ที่เดียว
  // ฟอร์มมุมมองอื่น (Product/Kanban) "เลือก" จากทะเบียน ไม่พิมพ์เลขใหม่เอง
  const [pmParts, setPmParts] = useState([]);
  const [partsPickFor, setPartsPickFor] = useState(null); // 'product' | 'kanban' | null

  const [search,      setSearch]      = useState('');
  const [lineFilter,  setLineFilter]  = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const [readyFilter, setReadyFilter] = useState('');   // '' ทั้งหมด · 'req' ขาดของบังคับ · 'any' ขาดอะไรก็ได้ (รวมที่อนาคตบังคับ)
  const [expandedFamilies, setExpandedFamilies] = useState({});
  const [expandedNameGroups, setExpandedNameGroups] = useState({});
  /* 🗂️ 22/12 รายการสินค้าเป็นตารางมาตรฐาน (UI §6.25) — กดแถว/Enter กางการ์ดรายละเอียดเดิมใต้แถว */
  const [openProdRows, setOpenProdRows] = useState({});
  const [csvImporting, setCsvImporting] = useState(false);
  const csvInputRef = useRef(null);
  const [csvPreview, setCsvPreview] = useState(null);
  const [partsReloadKey, setPartsReloadKey] = useState(0);
  const newPartRef = useRef(null);   // ปุ่ม "เพิ่มพาร์ท" บน Tool Bar → เปิดฟอร์มในแผง Material Master
  // { type: 'products'|'parts', newRows: [], dupRows: [{row, existing, include}], invalidRows: [], overwriteAll: false }

  /* ── load ── */
  const load = useCallback(async () => {
    /* 🔴 2026-09-15 — หน้านี้เป็น "ตัวแก้ทะเบียน" โดยตรง: ทุก save/delete เรียก load() ต่อทันที
       ⇒ ล้าง cache master ที่นี่จุดเดียว = ครอบคลุมทุกปุ่มบันทึกในหน้า ไม่ต้องไล่แปะทีละจุด
       (ไล่แปะทีละจุดคือวิธีที่ทำให้ `invalidateProducts()` เดิมตกหล่นจนไม่มีใครเรียกเลยสักหน้า)
       ดูทะเบียน "ตาราง → คีย์" ที่ src/utils/masterInvalidate.js */
    invalidateTable('dr_products', 'kanban_standards');   // ทะเบียนสินค้า + kanban อยู่หน้าเดียวกัน
    const [{ data: pr }, lnRes, { data: stds }, { data: boms }, famRes, { data: pm }, { data: rt }, { data: pkg }] = await Promise.all([
      supabaseDR.from('dr_products').select('*').order('name').order('effective_from', { ascending: false }),
      // 2026-09-07: ต้องครบ LINE_COLUMNS (section/is_active) — <LineSelect> ใช้กรอง scope + ตัดไลน์ปลดระวาง
      loadLinesRes(),
      /* 457 / 430 แถว — ยังไม่ทะลุ แต่เป็นทะเบียนที่โตตามพาร์ทใหม่ ⇒ แบ่งหน้าไว้ก่อน (กฎเหล็ก DB ข้อ 5) */
      fetchAllRows(supabaseDR, 'kanban_standards', '*', q => q.order('mat_no')),
      supabaseDR.from('bom_items').select('product_id, mat_no, parent_mat').eq('is_active', true),
      /* 📦 ยอดผลิตสะสมต่อ family — รวมฝั่ง DB ผ่าน RPC (utils/familyTotals.js)
         เดิมลาก `production_sessions` ทั้งตารางมาบวกในหน้า ซึ่งผิด 2 ชั้น:
         ติดเพดาน 1,000 แถว (วัด 15/10 = 1,675 แถว) **และ** join ด้วย `product_id`
         ที่เป็น NULL ทั้งตาราง ⇒ ยอดเป็น {} ตลอด แล้วชิปถูกซ่อนเงียบ */
      loadFamilyQtyTotals(),
      // ทะเบียนกลาง Material Master (material master) — ใช้เป็น picker + เช็คเลขหลุดทะเบียนในฟอร์มสินค้า/kanban
      fetchAllRows(supabaseDR, 'parts_master', 'id, mat_no, part_name, part_no, uom, qty_per_pkg, supplier, image_url', q => q.eq('is_active', true).order('mat_no')),
      // ✅ แถบความครบ — เอาแค่คีย์พอ (มี/ไม่มี) ไม่ดึงรายละเอียดขั้นตอน/กล่อง
      supabaseDR.from('part_routings').select('mat_no').eq('is_active', true),
      supabaseDR.from('product_packaging').select('product_id').eq('is_active', true),
    ]);
  /* 🔴 30/10 — เดิมแกะแค่ `{ data }` ⇒ ทะเบียนไลน์โหลดไม่สำเร็จแล้วได้ลิสต์ว่าง **เงียบ**
     (หน้างาน PD1 แจ้ง "MO ไม่มีให้เลือกไลน์" ทั้งที่ฐานข้อมูลมีครบ) · เก็บผลทั้งก้อนไว้อ่าน error ได้ */
  const ln = lnRes?.error ? null : lnRes.data;
    setItems(pr || []);
    setLines(ln || []);
    setKanbanStds(stds || []);
    setPmParts(pm || []);
    setRoutingMats(new Set((rt || []).map(r => String(r.mat_no || '').trim().toUpperCase()).filter(Boolean)));
    setPackagedIds(new Set((pkg || []).map(r => r.product_id).filter(Boolean)));

    const bc = {};
    (boms || []).forEach(b => { bc[b.product_id] = (bc[b.product_id] || 0) + 1; });
    setBomRows(boms || []);
    setBomCounts(bc);

    setFamilyTotals(famRes?.totals || {});
    setFamTotalsFail(!!famRes?.fail);
  }, []);

  useEffect(() => { load(); }, [load, partsReloadKey]); // เพิ่มพาร์ทใน tab Material Master แล้ว picker เห็นทันที

  /* ── ทะเบียนกลาง: เช็ค mat อยู่ใน parts_master มั้ย + เลือกจากทะเบียนมาเติมฟอร์ม ── */
  const pmMatSet = useMemo(() => new Set(pmParts.map(p => (p.mat_no || '').trim().toUpperCase())), [pmParts]);
  const matInRegistry = (m) => !m || pmMatSet.has(String(m).trim().toUpperCase());
  const handlePartPick = (p) => {
    const mat = (p.mat_no || '').trim().toUpperCase();
    if (partsPickFor === 'product') {
      // parts_master เป็นเจ้าของ "ชื่อ + รูป" — เลือกแล้วเติมชื่อจากทะเบียนทับเสมอ (กันชื่อ drift)
      // รูปเติมเฉพาะเมื่อฟอร์มยังไม่มี (ไม่ทับรูปที่ผู้ใช้เพิ่งเลือก)
      setForm(f => ({ ...f, mat_no: mat, name: p.part_name || f.name, image_url: f.image_url || p.image_url || '' }));
      toast.info(tr("เติม MAT + ชื่อจากทะเบียนกลางแล้ว — กรอกรายละเอียดฝั่งผลิต (ไลน์/CT/ลูกค้า) ต่อได้เลย"));
    }
    setPartsPickFor(null);
  };

  /* ── product CRUD ── */
  const openEdit = (item = null) => {
    setEcSource(null);
    setEditing(item?.id || 'new');
    setImageFile(null);
    // ชิ้นงานเดียวกัน (ชื่อตรงกัน) ต่างแค่ customer/mat — ใช้รูปร่วมกัน ไม่ต้องอัปโหลดซ้ำ
    const sharedImage = item && !item.image_url
      ? items.find(i => i.id !== item.id && i.image_url && i.name?.trim().toUpperCase() === item.name?.trim().toUpperCase())?.image_url
      : null;
    setForm(item ? {
      name: item.name, code: item.code || '', mat_no: item.mat_no || '', p_no: item.p_no || '',
      customer: item.customer || '', line_name: item.line_name || '',
      cycle_time_sec: item.cycle_time_sec || '', target_per_shift: item.target_per_shift || '',
      process_type: item.process_type || 'welding_assembly',
      posting_mode: item.posting_mode || 'immediate', lot_accumulate_threshold: item.lot_accumulate_threshold || '',
      is_active: item.is_active, effective_from: item.effective_from || '',
      image_url: item.image_url || sharedImage || '', pair_mat_no: item.pair_mat_no || '',
      is_operation: !!item.is_operation, op_parent_mat: item.op_parent_mat || '', op_seq: item.op_seq ?? '',
    } : BLANK());
  };

  const openEC = (item) => {
    setEcSource(item);
    setEditing('new');
    setImageFile(null);
    setForm({
      name: item.name, code: item.code || '', mat_no: '', p_no: '',
      customer: item.customer || '', line_name: item.line_name || '',
      cycle_time_sec: item.cycle_time_sec || '', target_per_shift: item.target_per_shift || '',
      process_type: item.process_type || 'welding_assembly',
      posting_mode: item.posting_mode || 'immediate', lot_accumulate_threshold: item.lot_accumulate_threshold || '',
      is_active: true,
      effective_from: localDateStr(),
      image_url: item.image_url || '',
      is_operation: !!item.is_operation, op_parent_mat: item.op_parent_mat || '', op_seq: item.op_seq ?? '',
    });
  };

  const handleSave = async () => {
    if (!fc.attempt()) return;
    /* 🔐 ชั้นที่ 3 — เช็ค **2 ฝั่ง** (กฎ "ย้ายของ" 19/10): แถวเดิม/ต้นฉบับ EC + ไลน์ที่กำลังจะเขียนลง
       เช็คฝั่งเดียว = ย้ายสินค้าของไลน์เราไปให้ส่วนงานอื่น หรือดึงสินค้าเขามาเป็นของเรา ยังทำได้ */
    {
      const orig = editing !== 'new' ? items.find(i => i.id === editing) : null;
      if (orig && !pGuard(orig.line_name, `${tr("สินค้า")} ${orig.mat_no || orig.name}`)) return;
      if (ecSource && !pGuard(ecSource.line_name, `${tr("สินค้าต้นฉบับ")} ${ecSource.mat_no || ecSource.name}`)) return;
      if (!pGuard(form.line_name, 'สินค้าของไลน์นี้')) return;
    }
    // 🚫 คู่ RH/LH ต้องอยู่ไลน์เดียวกัน (เคสจริง 13/10 GOR 297 ก่อนชุบ↔หลังชุบ → Daily Report สลับ MAT ทั้งกะ · utils/pairOrder.js)
    //    เช็คก่อนอัปโหลดรูป — ไม่งั้นบล็อกแล้วรูปค้างใน storage
    if (form.pair_mat_no) {
      const me = { mat_no: (form.mat_no || '').trim().toUpperCase(), line_name: form.line_name || null };
      const pairWhy = pairBlockReason(me, items.find(i => i.mat_no === form.pair_mat_no) || { mat_no: form.pair_mat_no });
      if (pairWhy) { toast.error(`${tr("ตั้งคู่ RH/LH ไม่ได้")}: ${pairWhy}`); return; }
    }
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
        name: form.name.trim(), code: (form.code || '').trim() || null,
        mat_no: (form.mat_no || '').trim().toUpperCase() || null, p_no: (form.p_no || '').trim() || null,
        customer: (form.customer || '').trim() || null, line_name: form.line_name || null,
        cycle_time_sec: form.cycle_time_sec ? parseFloat(form.cycle_time_sec) : null,
        target_per_shift: form.target_per_shift ? parseInt(form.target_per_shift) : null,
        process_type: form.process_type || 'welding_assembly',
        posting_mode: form.posting_mode || 'immediate',
        lot_accumulate_threshold: form.posting_mode === 'lot_accumulate' && form.lot_accumulate_threshold
          ? parseInt(form.lot_accumulate_threshold) : null,
        is_active: form.is_active,
        effective_from: form.effective_from || null,
        image_url: imageUrl,
        pair_mat_no: form.pair_mat_no || null,
      };
      let savedId = editing;
      if (editing === 'new') {
        if (ecSource) payload.family_id = ecSource.family_id;
        const { data: inserted, error } = await supabaseDR.from('dr_products').insert(payload).select().single();
        if (error) { toast.error(friendlySaveError(error, payload.mat_no, form.is_operation)); return; }
        savedId = inserted.id;
        if (ecSource) {
          /* นับแถว — ปิดเลขเดิมไม่ติด = พาร์ทเดียวมี 2 เลข active พร้อมกัน (CT/kanban/แผนหยิบผิดเลข) */
          checkWriteRows(await supabaseDR.from('dr_products').update({
            is_active: false,
            superseded_at: form.effective_from || localDateStr(),
            superseded_by: inserted.id,
          }).eq('id', ecSource.id).select('id'), tr("ปิดใช้งานสินค้าเลขเดิม (EC)"),
            { zeroMsg: `${tr("บันทึกเลขใหม่แล้ว แต่ปิดเลขเดิม")} ${ecSource.mat_no || ''} ${tr("ไม่ได้ (0 แถว) — ไปปิดเองที่ทะเบียนสินค้า ไม่งั้นมี 2 เลขใช้งานพร้อมกัน")}` });
          // EC = พาร์ทเดิม revision ใหม่ → ลงทะเบียน MAT ใหม่เข้าทะเบียนกลาง parts_master ให้อัตโนมัติ
          // สืบทอดเฉพาะ "คุณสมบัติทางกายภาพ" จากเลขเดิม (uom/จำนวนต่อกล่อง/supplier/รูป) —
          // ต้นทุน (material/standard) ไม่สืบทอด: rev ใหม่ต้นทุนเปลี่ยนได้ ให้บัญชีเติมเอง ห้ามเดา
          if (payload.mat_no) {
            try {
              const effDate = form.effective_from || localDateStr();
              const { data: exist } = await supabaseDR.from('parts_master').select('id').eq('mat_no', payload.mat_no).limit(1);
              /* 🔴 แถวทะเบียนของ "เลขเดิม" ต้องถูกติดหมายเหตุเสมอ — ไม่ว่าเลขใหม่จะลงทะเบียนไว้ก่อนแล้วหรือยัง
                 (บั๊กจริง 05/10: ทั้งก้อนนี้เคยอยู่ใน `if (!exist?.length)` ⇒ พอเลขใหม่มีในทะเบียนอยู่แล้ว
                  ซึ่งเป็นเรื่องปกติ มันข้ามทั้งบล็อก **รวมถึงการติดหมายเหตุที่แถวเก่า**
                  วัดจริง: ทะเบียน 370 แถว มีโน้ตที่พูดถึง EC = 0 แถว ทั้งที่ทำ EC ไปแล้ว 4 ครั้ง) */
              /* 🔴 อ่านแถวของ "เลขเดิม" ไม่สำเร็จ ≠ "เลขเดิมไม่มีในทะเบียน" (2026-10-13)
                 เดิมแกะแค่ `{ data }` ⇒ คิวรีล้ม = `oldPm` null เงียบ แล้วเสียไป **2 อย่างพร้อมกัน**:
                   1. MAT ใหม่ไม่ได้สืบทอด uom / จำนวนต่อกล่อง / supplier (จอบอกว่า "เลขเดิมไม่มีในทะเบียน" = โกหก)
                   2. **แถวของเลขเดิมไม่ถูกติดหมายเหตุ EC** — ซึ่งคือบั๊กที่วัดเจอเมื่อ 05/10 เป๊ะ
                      (ทะเบียน 370 แถว มีโน้ต EC = 0 แถว ทั้งที่ทำ EC ไปแล้ว 4 ครั้ง · ดูคอมเมนต์ 🔴 ข้างบน)
                 ⇒ แยก "ไม่มีจริง" ออกจาก "อ่านไม่ได้" แล้วบอกให้ไปทำมือ ห้ามเงียบ */
              let oldPm = null;
              let oldPmUnread = false;
              if (ecSource.mat_no) {
                const oldRes = await supabaseDR.from('parts_master').select('*').eq('mat_no', ecSource.mat_no).limit(1);
                oldPmUnread = !!oldRes.error;
                oldPm = oldRes.data?.[0] || null;
                if (oldPmUnread) {
                  toast.error(`${tr("อ่านทะเบียนของเลขเดิม")} ${ecSource.mat_no} ${tr("ไม่สำเร็จ — MAT ใหม่จะไม่สืบทอด uom/จำนวนต่อกล่อง")}/supplier `
                    + `${tr("และแถวของเลขเดิมจะไม่ถูกติดหมายเหตุ EC · ไปทำมือที่ แท็บ")} Material Master (${oldRes.error.message})`);
                }
              }
              if (!exist?.length) {
                const { error: pmErr } = await supabaseDR.from('parts_master').insert({
                  mat_no: payload.mat_no, part_name: payload.name, part_no: payload.p_no,
                  uom: oldPm?.uom || null, qty_per_pkg: oldPm?.qty_per_pkg ?? null, supplier: oldPm?.supplier || null,
                  image_url: imageUrl || oldPm?.image_url || null, is_active: true,
                  note: `EC ${tr("ต่อจาก")} ${ecSource.mat_no || ecSource.name} · ${tr("มีผล")} ${effDate}` + (oldPm ? ' · สืบทอด uom/จำนวนต่อกล่อง/supplier จากเลขเดิม — ต้นทุนให้บัญชีเติม' : ''),
                });
                if (pmErr) toast.error((tr('ลงทะเบียน Material Master ไม่สำเร็จ') + ': ') + pmErr.message + (' — ' + tr('ไปเพิ่มเองที่ แท็บ') + ' Material Master'));
                else if (oldPm) toast.info(tr("ลงทะเบียน MAT ใหม่ใน Material Master แล้ว (สืบทอดข้อมูลจากเลขเดิม · ต้นทุนให้บัญชีเติม)"));
                else if (!oldPmUnread) toast.info(tr("ลงทะเบียน MAT ใหม่ใน Material Master แล้ว — เลขเดิมไม่มีในทะเบียน ไปเติม จำนวนต่อกล่อง/supplier/ต้นทุน ที่ แท็บ Material Master"));
              }
              /* ฝากรอยไว้ที่แถวทะเบียนของเลขเดิม (นอกเงื่อนไขข้างบน — ดูคอมเมนต์ 🔴)
                 ไม่ปิด `is_active`: ของ rev เก่ายังไหลอยู่ในคลัง/รอบส่งช่วงเปลี่ยนผ่าน การเลิกใช้เป็นการตัดสินใจของคน
                 ⚠️ โน้ตเป็นแค่ "ร่องรอยให้คนอ่าน" — จอใช้ `buildEcIndex()` อ่านของจริงจาก dr_products ไม่ได้พึ่งโน้ตนี้ */
              if (oldPm) {
                const tag = `${tr("ถูกแทนโดย")} EC → ${payload.mat_no} ${tr("มีผล")} ${effDate}`;
                if (!String(oldPm.note || '').includes(tag)) {
                  checkWriteRows(await supabaseDR.from('parts_master').update({ note: oldPm.note ? `${oldPm.note} · ${tag}` : tag }).eq('id', oldPm.id).select('id'), tr("ติดหมายเหตุทะเบียนกลางเดิม"));
                }
              }
            } catch (e) { console.warn('EC → parts_master:', e); }
          }
        }
      } else {
        const { error } = await supabaseDR.from('dr_products').update(payload).eq('id', editing);
        if (error) { toast.error(friendlySaveError(error, payload.mat_no, form.is_operation)); return; }
      }
      // อัปโหลดรูปใหม่ + DB update สำเร็จแล้ว ค่อยลบไฟล์รูปเดิมทิ้ง กันไฟล์กำพร้าสะสมใน storage (best-effort)
      // ลบเฉพาะเมื่อ URL เดิมชี้ bucket product-images และไม่มีสินค้าอื่นใช้รูปเดียวกันอยู่ (สินค้าชื่อเดียวกันแชร์รูปกัน)
      if (imageFile && editing !== 'new') {
        const oldUrl = items.find(i => i.id === editing)?.image_url;
        if (oldUrl && oldUrl !== imageUrl && oldUrl.includes('/product-images/')) {
          const stillUsed = items.some(i => i.id !== editing && i.image_url === oldUrl);
          const oldPath = decodeURIComponent(oldUrl.split('/product-images/')[1] || '');
          if (!stillUsed && oldPath) {
            // URL รูปแชร์ข้ามตารางกับทะเบียนกลาง parts_master ได้ (backfill/sync 2026-08-06) — เช็คอีกฝั่งก่อนลบไฟล์เสมอ
            supabaseDR.from('parts_master').select('id', { count: 'exact', head: true }).eq('image_url', oldUrl)
              .then(({ count }) => { if (!count) supabaseDR.storage.from('product-images').remove([oldPath]).catch(() => {}); });
          }
        }
      }
      // 🔩 ฟิลด์ชั้น Operation (รายการขั้นตอน เช่นงานขับนัท) — เขียนแยก best-effort เพราะคอลัมน์มาจาก
      // migration 20260817_operation_items_dr ที่อาจยังไม่ apply (ห้ามยัดลง payload หลัก = save พังทั้งฟอร์ม)
      // อัพเดทเฉพาะเมื่อเกี่ยวข้อง (ติ๊กอยู่ / เคยติ๊ก) — ไม่งั้นทุก save จะเด้ง error ตอน migration ยังไม่มา
      const wasOp = editing !== 'new' && !!items.find(i => i.id === editing)?.is_operation;
      if (form.is_operation || wasOp) {
        const { error: opErr } = await supabaseDR.from('dr_products').update({
          is_operation: !!form.is_operation,
          op_parent_mat: form.is_operation ? ((form.op_parent_mat || '').trim().toUpperCase() || null) : null,
          op_seq: form.is_operation && form.op_seq !== '' && form.op_seq != null ? parseInt(form.op_seq) : null,
        }).eq('id', savedId);
        if (opErr) toast.error(tr("บันทึกสินค้าสำเร็จ แต่ฟิลด์ \"รายการขั้นตอน (OP)\" ยังไม่ถูกบันทึก — ยังไม่ได้ apply migration 20260817_operation_items_dr (แจ้ง admin)"));
      }
      // ผูกคู่ RH/LH สองทาง — ถ้าเปลี่ยน/ยกเลิกคู่เดิม ให้เลิกผูกฝั่งคู่เดิมด้วย
      const oldPairMatNo = editing !== 'new' ? items.find(i => i.id === editing)?.pair_mat_no : null;
      // ⚠️ ต้องเช็คผล — คู่ตั้งข้างเดียว = OEE/บอร์ด/เปิดเป้าคู่ มองไม่เห็นว่าเป็นงานคู่ (พังเงียบทั้งสาย)
      if (oldPairMatNo && oldPairMatNo !== payload.pair_mat_no) {
        const { error: unErr } = await supabaseDR.from('dr_products').update({ pair_mat_no: null }).eq('mat_no', oldPairMatNo);
        if (unErr) toast.error(`${tr("บันทึกแล้ว แต่ปลดคู่เดิม")} ${oldPairMatNo} ${tr("ไม่สำเร็จ — ไปแก้ที่ตัวนั้นเอง")}: ` + unErr.message);
      }
      if (payload.pair_mat_no) {
        const { data: paired, error: prErr } = await supabaseDR.from('dr_products').update({ pair_mat_no: payload.mat_no }).eq('mat_no', payload.pair_mat_no).select('id');
        if (prErr) toast.error(`${tr("บันทึกแล้ว แต่ผูกคู่ฝั่ง")} ${payload.pair_mat_no} ${tr("ไม่สำเร็จ (คู่จะชี้ข้างเดียว")}): ` + prErr.message);
        else if (!paired?.length) toast.error(`${tr("ไม่พบ MAT คู่")} ${payload.pair_mat_no} ${tr("ในทะเบียน — คู่ชี้ข้างเดียว ตรวจเลขคู่อีกครั้ง")}`);
      }
      // ชิ้นงานเดียวกัน (ชื่อตรงกัน) ต่างแค่ customer/mat — sync รูปให้ทุก variant อัตโนมัติ
      if (imageFile && payload.name) {
        // ⚠️ ไม่นับแถว: พาร์ทที่ไม่มี variant ชื่อเดียวกัน = 0 แถว ถูกต้องแล้ว
        checkWrite(await supabaseDR.from('dr_products').update({ image_url: imageUrl })
          .eq('name', payload.name).neq('id', savedId), tr("sync รูปให้ variant"));  // eq ไม่ใช่ ilike — กันชื่อที่มี % _ ไปแมตช์ผิดตัว
      }
      // รูป = ตัวตนพาร์ท (โมเดลทะเบียนกลาง) — เติมเข้า parts_master เมื่อทะเบียนยังไม่มีรูปของ mat นี้ (ไม่ทับของเดิม)
      if (imageFile && imageUrl && payload.mat_no) {
        const { data: pmRows } = await supabaseDR.from('parts_master').select('id, image_url').eq('mat_no', payload.mat_no).limit(1);
        if (pmRows?.[0] && !pmRows[0].image_url) {
          checkWriteRows(await supabaseDR.from('parts_master').update({ image_url: imageUrl }).eq('id', pmRows[0].id).select('id'), tr("sync รูปไปทะเบียนกลาง"));
        }
      }
      toast.success(ecSource ? tr("Engineering Change บันทึกสำเร็จ") : tr("บันทึกสำเร็จ"));
      setEditing(null); setEcSource(null);
      load();
    } catch (err) {
      toast.error((tr('เกิดข้อผิดพลาด') + ': ') + err.message);
    } finally {
      setSaving(false);
      setImageUploading(false);
    }
  };

  // "ลบ" = ปิดใช้งาน (soft-delete) ไม่ลบถาวร — dr_products.id ถูกอ้างโดยประวัติผลิต
  // (production_sessions/prod_orders/kanban_standards/bom_items) ถ้าลบจริงประวัติจะกำพร้า/ดึงชื่อ-รูปไม่ได้
  // ปิดใช้งานแล้วซ่อนจากรายการ (โผล่เมื่อกด "แสดงประวัติ") + เปิดกลับได้ · เก็บรูปไว้ (สินค้ายังอยู่)
  const handleDelete = async (id) => {
    const row = items.find(i => i.id === id);
    if (!pGuard(row?.line_name, `${tr("สินค้า")} ${row?.mat_no || row?.name || ''}`)) return;   // ชั้นที่ 3
    if (!await askConfirm(tr("ปิดใช้งานสินค้านี้?\n\nสินค้าจะถูกซ่อนจากรายการ แต่เก็บประวัติไว้ (เปิดกลับได้จากปุ่ม \"แสดงประวัติ\")"))) return;
    const { error } = await supabaseDR.from('dr_products').update({ is_active: false }).eq('id', id);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("ปิดใช้งานสินค้าแล้ว"));
    load();
  };

  const handleReactivate = async (id) => {
    const row = items.find(i => i.id === id);
    if (!pGuard(row?.line_name, `${tr("สินค้า")} ${row?.mat_no || row?.name || ''}`)) return;   // ชั้นที่ 3
    const { error } = await supabaseDR.from('dr_products').update({ is_active: true }).eq('id', id);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("เปิดใช้งานสินค้าแล้ว"));
    load();
  };

  /* ── kanban CRUD ── */
  const openKanbanEdit = (std = null, defaultProductId = '', defaultMatNo = '') => {
    setKanbanEditing(std?.id || 'new');
    setKanbanForm(std
      ? { product_id: std.product_id || '', mat_no: std.mat_no || '', qty_per_kanban: std.qty_per_kanban || 1, is_active: std.is_active }
      // ดึง MAT.NO มาจาก product เดิม (เลขเดียวกันอยู่แล้ว) กันพิมพ์ผิดซ้ำเวลาเพิ่ม kanban standard ใหม่
      : { product_id: defaultProductId, mat_no: defaultMatNo || '', qty_per_kanban: 1, is_active: true });
  };
  const handleKanbanSave = async () => {
    if (!kbFc.attempt()) return;
    setKanbanSaving(true);
    const payload = { product_id: kanbanForm.product_id || null, mat_no: kanbanForm.mat_no.trim().toUpperCase(), qty_per_kanban: parseInt(kanbanForm.qty_per_kanban), is_active: kanbanForm.is_active };
    // upsert on mat_no (unique key) แทน insert ตรงๆ — MAT.NO อาจมีแถวค้างอยู่แล้วจาก
    // Kanban Auto-Calc (Planner&Sales) ที่ product_id=null (ไม่โชว์ในลิสต์สินค้าเพราะกรอง product_id)
    // insert เฉยๆ จะชน unique constraint → "duplicate key" ทั้งที่จอโชว์ (0) · upsert = adopt แถวเดิม + ผูก product_id
    const { error } = kanbanEditing === 'new'
      ? await supabaseDR.from('kanban_standards').upsert(payload, { onConflict: 'mat_no' })
      : await supabaseDR.from('kanban_standards').update(payload).eq('id', kanbanEditing);
    if (!error) invalidateTable('kanban_standards');   // ล้าง cache master (2026-09-15)
    setKanbanSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success(tr("บันทึกสำเร็จ"));
    setKanbanEditing(null);
    load();
  };
  const handleKanbanDelete = async (id) => {
    if (!await askConfirm(tr("ลบ Kanban Standard นี้?"))) return;
    const { error } = await supabaseDR.from('kanban_standards').delete().eq('id', id);
    if (error) { toast.error(error.message); return; }
    if (!error) invalidateTable('kanban_standards');   // ล้าง cache master (2026-09-15)
    load();
  };

  /* ── group into families ── */
  const families = useMemo(() => {
    const map = new Map();
    [...items].sort((a, b) => (a.name || '').localeCompare(b.name || '', 'th')).forEach(item => {
      const fid = item.family_id || item.id;
      if (!map.has(fid)) map.set(fid, { family_id: fid, members: [] });
      map.get(fid).members.push(item);
    });
    map.forEach(f => f.members.sort((a, b) => (b.effective_from || '0000') > (a.effective_from || '0000') ? 1 : -1));
    return [...map.values()];
  }, [items]);

  /* ✅ แถบความครบต่อสินค้า (2026-09-22 · คำสั่ง user "อนาคตต้องบังคับ" สำหรับ Routing/Packaging)
     กฎครบ/ไม่ครบอยู่ `src/utils/productReadiness.js` จุดเดียว — ห้ามตัดสินเองในหน้า */
  const kanbanByProduct = useMemo(() => {
    const m = {};
    kanbanStds.filter(s => s.is_active && s.product_id).forEach(s => { m[s.product_id] = (m[s.product_id] || 0) + 1; });
    return m;
  }, [kanbanStds]);
  /* 🔴 MAT → จำนวนลูกที่ **ใบอื่น** กรอกไว้ให้ (`parent_mat`) — "ใบของตัวเองว่าง" ≠ "ไม่มี BOM"
     ไม่นับตรงนี้ = พาร์ทที่แม่สร้าง BOM ไว้ให้แล้วขึ้น "BOM ✗" (user แจ้ง 04/11 · วัดได้ 31 พาร์ท) */
  const bomElsewhere = useMemo(() => {
    const m = new Map();
    for (const b of bomRows) {
      const pm = String(b?.parent_mat || '').trim().toUpperCase();
      if (pm) m.set(pm, (m.get(pm) || 0) + 1);
    }
    return m;
  }, [bomRows]);
  const bomAwayOf = useCallback(
    (it) => bomElsewhere.get(String(it?.mat_no || '').trim().toUpperCase()) || 0, [bomElsewhere]);

  const readyOf = useCallback((it) => productReadiness(it, {
    bom:          bomCounts[it.id] || 0,
    bomElsewhere: bomAwayOf(it),
    routing:   routingMats.has(String(it.mat_no || '').trim().toUpperCase()),
    packaging: packagedIds.has(it.id),
    kanban:    kanbanByProduct[it.id] || 0,
  }), [bomCounts, bomAwayOf, routingMats, packagedIds, kanbanByProduct]);

  /* ── filtered ── */
  const visibleFamilies = useMemo(() => {
    const q = search.trim().toLowerCase();
    return families
      .filter(f => showHistory || f.members.some(m => m.is_active))
      .filter(f => !lineFilter || f.members.some(m => m.line_name === lineFilter))
      .filter(f => {
        if (!readyFilter) return true;
        // ดูเฉพาะ revision ที่ยังใช้งาน — rev เก่าที่ถูก EC แทนที่ไปแล้ว ไม่ต้องไล่เติมข้อมูล
        return f.members.some(m => {
          if (!m.is_active || m.superseded_by) return false;
          const r = readyOf(m);
          return readyFilter === 'req' ? r.missingRequired.length > 0 : r.missing.length > 0;
        });
      })
      .filter(f => {
        if (!q) return true;
        return f.members.some(m =>
          (m.name || '').toLowerCase().includes(q) ||
          (m.mat_no || '').toLowerCase().includes(q) ||
          (m.p_no || '').toLowerCase().includes(q) ||
          (m.customer || '').toLowerCase().includes(q) ||
          (m.code || '').toLowerCase().includes(q));
      });
  }, [families, search, lineFilter, showHistory, readyFilter, readyOf]);

  const activeCount = items.filter(i => i.is_active).length;
  const uniqueLines = [...new Set(items.map(i => i.line_name).filter(Boolean))].sort(lineNameCompare);
  // ชื่อไลน์ที่สินค้าใช้อยู่แต่ไม่มีในทะเบียนไลน์ — ต้องยังกรองได้ (ห้ามหายเงียบ) แยกกลุ่ม ⚠ ใน <LineSelect> (2026-09-07)
  const orphanLineOpts = uniqueLines.filter(n => !lines.some(l => l.name === n)).map(n => ({ value: n, label: n }));

  /* ── group visibleFamilies by part name to collapse same-name/diff-customer ── */
  const visibleGroups = useMemo(() => {
    const map = new Map();
    visibleFamilies.forEach(fam => {
      const rep = fam.members.find(m => m.is_active && !m.superseded_by) || fam.members[0];
      const key = rep?.name?.trim().toUpperCase() || fam.family_id;
      if (!map.has(key)) map.set(key, { key, name: rep?.name || '', families: [] });
      map.get(key).families.push(fam);
    });
    return [...map.values()];
  }, [visibleFamilies]);

  /* ── CSV helpers ── */
  const PRODUCT_CSV_COLS = ['name','code','mat_no','p_no','customer','line_name','cycle_time_sec','target_per_shift','process_type','qty_per_kanban'];
  const PRODUCT_CSV_HEADER = 'name,code,mat_no,p_no,customer,line_name,cycle_time_sec,target_per_shift,process_type,qty_per_kanban';
  const PRODUCT_CSV_EXAMPLE = [
    '[ตัวอย่าง-ลบแถวนี้ก่อนนำเข้าจริง] REINF FRT SD BDY INR RH,RH-001,EXAMPLE-10100384,RB3B-16E060-BA,FORD,LINE APRON ASSY,45,800,welding_assembly,20',
    '[ตัวอย่าง-ลบแถวนี้ก่อนนำเข้าจริง] REINF FRT SD BDY INR LH,LH-001,EXAMPLE-10100335,RB3B-16E061-BA,FORD,LINE APRON ASSY,45,800,welding_assembly,20',
  ].join('\n');

  const downloadProductTemplate = () => {
    downloadCsvDoc('csv_product_template', 'product_template', `${PRODUCT_CSV_HEADER}\n${PRODUCT_CSV_EXAMPLE}`);
  };

  const handleProductCsvUpload = async (e) => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setCsvImporting(true);
    const text = await file.text();
    const rawLines = text.replace(/\r/g, '').split('\n').filter(l => l.trim());
    const header = rawLines[0].split(',').map(h => h.trim().replace(/^﻿/, ''));
    /* 📥 ไม่ใช่หัวแม่แบบสินค้า + เป็นไฟล์ของจุดนำเข้าอื่น = บอกทางไป (importRegistry) */
    const otherP = header.includes('mat_no') && header.includes('name') ? null : whichImport([{ name: file.name, rows: rowsFromText(text) }], 'product_csv');
    if (otherP) { setCsvImporting(false); toast.error(wrongFileText(otherP, 'product_csv')); return; }
    const allRows = rawLines.slice(1).map(line => {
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

    const existingMatNos = new Set(items.map(i => i.mat_no).filter(Boolean));
    const newRows = [], dupRows = [], invalidRows = [];
    rows.forEach(r => {
      if (!r.name || !r.mat_no) { invalidRows.push(r); return; }
      if (existingMatNos.has(r.mat_no)) {
        const existing = items.find(i => i.mat_no === r.mat_no);
        dupRows.push({ row: r, existing, include: true });
      } else {
        newRows.push(r);
      }
    });
    setCsvPreview({ type: 'products', newRows, dupRows, invalidRows, overwriteAll: false });
  };

  const confirmCsvImport = async () => {
    if (!csvPreview) return;
    const { type, newRows, dupRows, invalidRows: _iv, overwriteAll } = csvPreview;
    const selectedDups = dupRows.filter(d => overwriteAll || d.include).map(d => d.row);
    const toImport = [...newRows, ...selectedDups];
    if (!toImport.length) { toast.error(tr("ไม่มีรายการที่จะนำเข้า")); return; }

    if (type === 'products') {
      /* 🔐 ชั้นที่ 3 — CSV คือทางเขียนทะเบียนสินค้าที่ "เร็วและเงียบที่สุด" (ทีละหลายสิบแถว)
         ⇒ ต้องกรองแถวที่ไลน์อยู่นอกขอบเขตออก **แล้วเขียนบนจอว่าข้ามกี่แถว** (ห้ามข้ามเงียบ)
         🔴 กรองก่อนทำ payload — ไม่งั้น kanban_standards ยังถูกเขียนตามแถวที่ถูกตัดไปแล้ว */
      const inScope = toImport.filter(r => pWrite(r.line_name).ok);
      const outRows = toImport.length - inScope.length;
      if (outRows) toast.error(`${tr("ข้าม")} ${outRows} ${tr("แถวที่ไลน์อยู่นอกขอบเขตของคุณ (นำเข้าได้เฉพาะไลน์ที่คุณดูแล")})`);
      if (!inScope.length) return;
      const payload = inScope.map(r => ({
        name: r.name, code: r.code || null, mat_no: r.mat_no || null,
        p_no: r.p_no || null, customer: r.customer || null, line_name: r.line_name || null,
        cycle_time_sec: r.cycle_time_sec ? Number(r.cycle_time_sec) : null,
        target_per_shift: r.target_per_shift ? Number(r.target_per_shift) : null,
        process_type: r.process_type || 'welding_assembly', is_active: true,
      }));
      const { data: savedProducts, error } = await supabaseDR.from('dr_products')
        .upsert(payload, { onConflict: 'mat_no', ignoreDuplicates: false }).select('id, mat_no');
      if (error) { toast.error(error.message); return; }

      const kanbanRows = inScope.filter(r => r.qty_per_kanban && Number(r.qty_per_kanban) > 0);
      if (kanbanRows.length) {
        const idByMatNo = new Map((savedProducts || []).map(p => [p.mat_no, p.id]));
        const kanbanPayload = kanbanRows.map(r => ({
          product_id: idByMatNo.get(r.mat_no) || null,
          mat_no: r.mat_no, qty_per_kanban: Math.trunc(Number(r.qty_per_kanban)), is_active: true,
        }));
        const { error: kanbanError } = await supabaseDR.from('kanban_standards')
          .upsert(kanbanPayload, { onConflict: 'mat_no', ignoreDuplicates: false });
        if (kanbanError) { toast.error(`${tr("บันทึก Kanban Standard ไม่สำเร็จ")}: ${kanbanError.message}`); }
      }
      toast.success(`${tr("นำเข้า")} ${payload.length} ${tr("รายการสำเร็จ")}`);
    } else {
      // ต้นทุน/ชิ้น: ไฟล์ไม่มีคอลัมน์/เซลล์ว่าง = คงค่าเดิม (upsert ทับทั้งแถว — ต้องเติมค่าเดิมกลับเอง)
      // ⚠️ PostgREST บังคับทุก object ใน bulk upsert มี key ชุดเดียวกัน — ห้าม spread รายแถวตามเซลล์
      const existingByMat = new Map(dupRows.map(d => [d.row.mat_no, d.existing]));
      const costVal = (cell, oldVal) => (cell !== undefined && cell !== '' ? (Number(cell) || null) : (oldVal ?? null));
      const payload = toImport.map(r => {
        const ex = existingByMat.get(r.mat_no);
        return {
          mat_no: r.mat_no, part_name: r.part_name,
          part_no: r.part_no || null, uom: normUom(r.uom, uomIdx) || DEFAULT_UOM,
          qty_per_pkg: r.qty_per_pkg ? Number(r.qty_per_pkg) : null,
          supplier: r.supplier || null, note: r.note || null, is_active: true,
          material_cost: costVal(r.material_cost, ex?.material_cost),
          standard_cost: costVal(r.standard_cost, ex?.standard_cost),
        };
      });
      const { error } = await supabaseDR.from('parts_master').upsert(payload, { onConflict: 'mat_no', ignoreDuplicates: false });
      if (error) { toast.error(error.message); return; }
      toast.success(`${tr("นำเข้า")} ${payload.length} ${tr("รายการสำเร็จ")}`);
    }
    setCsvPreview(null);
    load();
    if (type === 'parts') setPartsReloadKey(k => k + 1);
  };

  return (
    <Page>
      <ReadOnlyNote show={!canEdit && !canCreate} role={role} what={tr("แก้ข้อมูลหลักสินค้า")}
        permKey="products:edit, products:create"
        hint={tr('แอดมินหน่วยงาน (dept_admin) ก็เปิดสิทธิ์นี้ได้ — ติ๊กที่ /add-user แล้วเปิด action ให้ bucket ที่ /permissions')} />
      {/* ── หัวเพจ + แท็บ (UI-STANDARD 2026-09-24 — เดิมแถบแท็บวาดเองวางเหนือชื่อหน้า และชื่อโผล่เฉพาะแท็บ Products) ──
          🔢 เรียงแท็บตาม **ลำดับงานจริง** ที่ user วางไว้ (21/09) — ไม่ใช่ตามที่ทำฟีเจอร์มาก่อนหลัง
            1️⃣ ทะเบียนชิ้นส่วน → 2️⃣ ประกอบ BOM → 3️⃣ เปิดเป็นสินค้าที่ผลิต
            เหตุผล: ของที่ผ่านมาคนเริ่มจากแท็บ Products (แท็บแรก) แล้วคีย์ BOM แยกใบของใครของมัน
            ⇒ ของชิ้นเดียวถูกคีย์ซ้ำหลายใบ = ต้นเหตุ "แถวนับซ้ำ" ทั้งฐาน (ดู docs/modules/bom-levels.md)
            ⚠️ default ของ `useTabParam` ยังเป็น 'products' — ลิงก์เก่า/บุ๊กมาร์กไม่เปลี่ยนปลายทาง
          🧱 6 แท็บแรก = ลำดับงาน (จบที่ 🎴 Kanban Std) · ที่เหลือ (ลูกค้า/Supplier/ทบทวน CT/Export) = ทะเบียนย่อย/เครื่องมือ
            → PageHeader พับเข้า "⋯ เพิ่มเติม" ให้เอง (แทนขีดคั่นเดิม 2026-09-22 — user ถามว่าลูกค้า/supplier
            ควรย้ายไป setup program มั้ย: ไม่ย้าย เพราะ 2 ทะเบียนนี้ถูกแก้ "ระหว่างคีย์ข้อมูลสินค้า") */}
      <PageHeader title="Product Master" icon="🔩"
        tabs={[   /* 🗂 13/11: 13 แท็บ → 5 กลุ่ม (กฎ ≤7 · UI §6.8 ข้อ 6) — คีย์ลูก = ?tab= เดิมทุกตัว
                     20/11: ถอด 1️⃣/emoji — stripIcon() ตัดได้แค่ emoji นำหน้า เลข keycap ขวางไว้ ⇒ ไอคอนหลุดมาโชว์ (UI §6.36 ข้อ 2)
                     20/11: ชื่อแบบ SAP (คำสั่ง user) — Material Master · BOM · Routing (ยกขึ้นหลัก) · Production · Reference
                            คำที่คนโรงงานรู้จักจาก SAP คือ material / BOM / routing · "Product" กำกวม (คนอ่านเป็น FG ที่ขาย) */
          { key:'parts', label:'Material Master' },
          { key:'bomgrp', label:'BOM', children: [{ key:'bom', label:'BOM' }, { key:'bomdup', label: tr("BOM ซ้ำ 2 ใบ") }, { key:'phantom', label: tr("ของลม (phantom)") }] },
          { key:'routing', label: 'Routing' },
          { key:'prodgrp', label:'Production', children: [{ key:'products', label:'Production Data' }, { key:'packaging', label: 'Packaging' }, { key:'kanban', label: 'Kanban Std' }, { key:'ct', label: tr("ทบทวน CT") }] },
          { key:'refgrp', label:'Reference', children: [{ key:'customers', label: tr("ลูกค้า") }, { key:'suppliers', label: 'Supplier' }, { key:'uom', label: tr("หน่วยนับ") }] },
          { key:'export', label: tr("ส่งออก") }]}
        tab={mainTab} onTab={setMainTab}
        tools={mainTab === 'parts' && canCreate ? [{ key: 'add', label: 'เพิ่มพาร์ท', onClick: () => newPartRef.current?.open() }] : undefined} />

      {mainTab === 'products' && (<>
      {/* ── Callout: แนะนำ Material Master สำหรับ 300/500 ── */}
      <div data-page-note="1" style={{ marginBottom: 16, padding: '10px 14px', borderRadius: 'var(--r-md)', background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ fontSize: 13, color: 'var(--text2)', flex: 1 }}>
          <span style={{ fontWeight: 700, color: 'var(--amber)' }}>{tr('ชิ้นส่วนที่ซื้อจาก Supplier')}</span>
          {' '}{tr('(ขึ้นต้น')} <strong>3</strong> · <strong>5</strong>) {tr("เพิ่มได้ที่")} tab{' '}
          <strong style={{ color: 'var(--text)' }}>Material Master</strong>
          {' '}{tr('— หน้านี้รองรับเฉพาะเลขขึ้นต้น')} <strong>1</strong> {tr('(FG ส่งลูกค้า) และ')} <strong>2</strong> (Child Part {tr("ผลิตเอง")})
        </div>
        <button onClick={() => setMainTab('parts')} style={{ ...btnPrimary, background: 'var(--amber)', fontSize: 12, padding: '6px 14px', whiteSpace: 'nowrap' }}>
          {tr('ไปที่ Material Master →')}
        </button>
      </div>

      {/* ── Toolbar ── (UI-STANDARD 2026-09-24: FilterBar — ขอบเขต → ตัวกรอง → ค้นหา → จำนวน/ปุ่ม) */}
      <FilterBar style={{ marginBottom: 16 }}>
        {/* 2026-09-07: กรองไลน์ผ่าน <LineSelect> (ลำดับชั้น/ตัดปลดระวาง) แทนลิสต์แบนจากแถวสินค้า */}
        <LineSelect lines={lines} value={lineFilter} onChange={setLineFilter} placeholder={ALL.line}
          extraGroups={[{ label: tr("ไม่มีในทะเบียนไลน์"), options: orphanLineOpts }]} />
        {/* ✅ ตัวกรองความครบ (2026-09-22) — แยก "บังคับแล้ว" กับ "อนาคตบังคับ" คนละตัวเลือก
            ถ้ารวมเป็นตัวเดียว = เกือบทั้งฐานเด้งขึ้นมา (101 ตัวยังไม่มี routing · 106 ยังไม่มี packaging)
            ⇒ ตัวกรองที่ไม่เคยกรองอะไรออก = คนเลิกใช้ */}
        <span className="filter-label">{tr('ความครบ')}</span>
        <select value={readyFilter} onChange={e => setReadyFilter(e.target.value)}
          data-tip={tr('กรองตามความครบของข้อมูล — Routing/Packaging ยังไม่บังคับวันนี้ (อนาคตบังคับ)')}>
          <option value="">{tr(ALL.status)}</option>
          <option value="req">{tr('ยังไม่ครบ (ที่บังคับแล้ว)')}</option>
          <option value="any">{tr('… ยังไม่ครบ (รวมที่อนาคตบังคับ)')}</option>
        </select>
        <Switch checked={showHistory} onChange={setShowHistory}>{tr('แสดงประวัติ EC')}</Switch>
        <SearchInput value={search} onChange={setSearch} fields={tr("ชื่อ / MAT.NO / P.NO / ลูกค้า")} />
        <span className="spacer" />
        <span className="filter-count">{visibleGroups.length} part · {visibleFamilies.length} variant · {activeCount} {tr('ใช้งาน')}</span>
        {canCreate && <>
          <button onClick={downloadProductTemplate} style={{ ...btnSecondary, fontSize: 12 }}>CSV Template</button>
          <ImportButton k="product_csv" tone="quiet" busy={csvImporting} onClick={() => csvInputRef.current?.click()} style={{ fontSize: 12 }} />
          <input ref={csvInputRef} type="file" accept=".csv" style={{ display: 'none' }} onChange={handleProductCsvUpload} />
        </>}
        {canCreate && <button onClick={() => openEdit()} style={btnPrimary}>{tr('+ เพิ่มสินค้า')}</button>}
      </FilterBar>

      {/* 🔩 worklist — ขั้นตอน (OP) ที่ "เสี่ยงนับซ้ำจริง" (2026-09-16 · เปลี่ยนเกณฑ์ตามคำสั่ง user)
          เดิมเตือนทุกขั้นที่ช่อง parent ว่าง ⇒ ขั้นที่ประกอบจากหลายชิ้น (291+088) ถูกไล่ให้หาอะไรมาใส่
          จนได้ค่าผิด · ตอนนี้เตือนเฉพาะเมื่อ **ในสูตรของขั้นมีของที่มีใบผลิตของตัวเอง**
          = ชิ้นเดียวกันถูกนับ 2 รอบจริง · ไม่เข้าข่าย = เงียบ (ห้ามซ่อน แต่ก็ห้ามเตือนพร่ำเพรื่อ —
          แถบที่ไม่มีวันหาย = คนเลิกอ่านแถบเตือนทั้งหมด) */}
      {(() => {
        const key = (m) => (m || '').trim().toUpperCase();
        const counted = new Set(items.filter(i => i.is_active && !i.is_operation && i.mat_no).map(i => key(i.mat_no)));
        const risky = items.filter(i => i.is_active).map(i => {
          const own = bomRows.filter(b => b.product_id === i.id).map(b => b.mat_no);
          const r = opDoubleCountRisk(i, own, (m) => counted.has(key(m)));
          return r ? { item: i, ...r } : null;
        }).filter(Boolean);
        if (!risky.length) return null;
        return (
          <div data-page-note="1" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', marginBottom: 12, background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', borderRadius: 'var(--r-md)' }}>
            <span style={{ fontSize: 13, color: 'var(--amber)', fontWeight: 700 }}>
              {tr("ขั้นตอน (OP) ที่ยอดกำลังถูกนับซ้ำ")} {risky.length} {tr("รายการ")}
            </span>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>
              {tr("ของที่ขั้นพวกนี้รับมา")} <b>{tr('มีใบผลิตของตัวเองอยู่แล้ว')}</b> ⇒ {tr("ชิ้นเดียวกันถูกนับ 2 รอบในยอดรวม — กด \"แก้ไข\" แล้วใส่ช่อง")} <b>"{tr("ยอดของขั้นนี้ไปรวมกับพาร์ทจริงตัวไหน")}"</b>
            </span>
            <span style={{ fontSize: 11, color: 'var(--muted)', fontFamily: 'monospace' }}>
              ({risky.map(r => `${r.item.mat_no} → ${r.candidates.join('/')}`).join(' · ')})
            </span>
          </div>
        );
      })()}

      {/* 🧩 worklist — ขั้นตอน (OP) ที่ยังไม่ผูก component = ใบของเสียของขั้นนั้นตัดสต๊อก SAP ไม่ได้ (2026-09-15)
          pattern เดียวกับแถบ 🔩 ด้านบน · ห้ามซ่อน (UI-CONVENTIONS §5.5 ข้อ 3 — ข้อมูลผิดที่ต้องมีคนไปแก้) */}
      {(() => {
        const opNoBom = items.filter(i => i.is_active && i.is_operation
          && !(bomCounts[i.id] > 0) && !(bomAwayOf(i) > 0));
        if (!opNoBom.length) return null;
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', padding: '10px 14px', marginBottom: 12, background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', borderRadius: 'var(--r-md)' }}>
            <span style={{ fontSize: 13, color: 'var(--amber)', fontWeight: 700 }}>
              {tr("ขั้นตอน (OP) ที่ยังไม่ผูก")} component {opNoBom.length} {tr("รายการ")}
            </span>
            <InfoMore label={tr('ทำไมต้องผูก')} size={11.5}>
              {tr("เลขของขั้นไม่มีใน SAP ⇒ ของเสียที่หลุดขั้นนี้")} <b>{tr('ตัดสต๊อกไม่ได้')}</b> {tr("จนกว่าจะบอกว่า \"ขั้นนี้กินอะไรเข้าไป")}"
              {' '}{tr('· ผูกเฉพาะของที่')}<b>{tr('ขั้นนั้น')}</b>{tr("ใส่เข้าไป (ขั้นก่อนหน้าระบบไล่ให้เอง")})
            </InfoMore>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {opNoBom.map(i => (
                <button key={i.id} onClick={() => openBomFor(i.mat_no)}
                  data-tip={`${tr("ตั้ง component ของ")} ${i.mat_no}${i.line_name ? ` · ${i.line_name}` : ''}`}
                  style={{ fontSize: 11, fontWeight: 700, padding: '3px 9px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                    background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', color: 'var(--amber)' }}>
                  {i.mat_no} →
                </button>
              ))}
            </div>
          </div>
        );
      })()}

      {/* ✅ สรุปความครบทั้งฐาน + ความหมายของชิป (2026-09-22)
          กฎความซื่อสัตย์ของจอ: บอกว่านับจากกี่ตัว และแยกให้ชัดว่าอะไร "ขาด" อะไร "รอ(อนาคตบังคับ)" */}
      {(() => {
        const act = items.filter(i => i.is_active && !i.superseded_by);
        if (!act.length) return null;
        const rs = act.map(readyOf);
        const need = rs.filter(r => r.missingRequired.length > 0).length;
        const wait = rs.filter(r => r.missingRequired.length === 0 && r.missing.length > 0).length;
        const full = rs.length - need - wait;
        const pill = (bg, fg, txt, val, onClick) => (
          <button type="button" onClick={onClick} disabled={!onClick}
            style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--r-md)', background: bg, color: fg,
              border: `1px solid ${tint(fg, 'dim')}`, cursor: onClick ? 'pointer' : 'default', fontFamily: 'var(--font-body)' }}>
            {txt} {val}
          </button>
        );
        return (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 14px', marginBottom: 12,
            background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{tr('✅ ความครบข้อมูล (')}{rs.length} {tr("สินค้าที่ใช้งาน")})</span>
            <TabBar size="sm" value={readyFilter || ''} onChange={k => setReadyFilter(k)} style={{ flex: 1, minWidth: 260 }}
              tabs={[{ key: '', label: tr("ทั้งหมด") }, { key: 'req', label: tr("ยังขาด (บังคับแล้ว)"), badge: need }, { key: 'any', label: tr("รอ Routing/Packaging"), badge: wait }]} />
            <span style={{ fontSize: 12, color: 'var(--green)', fontWeight: 700 }}>{tr('ครบ')} {full}</span>
            <InfoMore label={tr('ลำดับที่ต้องทำ')} size={11.5}>
              {tr("ลำดับที่ต้องทำ")}: Material Master → BOM → Production → Routing → Packaging → Kanban
              {' '}· <b>{tr('Routing / Packaging ยังไม่บังคับวันนี้')}</b> ({tr("อนาคตบังคับ) · กดชิปบนการ์ดเพื่อไปเติมได้เลย")}
            </InfoMore>
          </div>
        );
      })()}

      {/* ── Name Groups → Family cards ── */}
      <div className="table-sticky" style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)' }}>
        <table className="rec-list" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 980 }}>
          <thead style={{ background: 'var(--bg2)' }}>
            <tr>
              <th style={{ width: 28 }} />
              {['Part No.', tr('ชื่อพาร์ท'), 'MAT', tr('ลูกค้า'), tr('ไลน์'), 'CT', tr('ความครบ'), tr('ยอดผลิต'), 'Kanban'].map(h => (
                <th key={h} style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
        {visibleGroups.length === 0 && (
          <tr><td colSpan={10} style={{ padding: '40px 20px', textAlign: 'center', color: 'var(--muted)', fontSize: 14 }}>
            {tr("ไม่พบ product ที่ตรงเงื่อนไข")}
          </td></tr>
        )}
        {visibleGroups.map(({ key: nameKey, name: partName, families: nameFamilies }) => {
          const isMulti   = nameFamilies.length > 1;
          const isExpGroupExpanded = expandedNameGroups[nameKey] !== false;
          const repItem   = (nameFamilies[0].members.find(m => m.is_active && !m.superseded_by) || nameFamilies[0].members[0]);
          const totalBomAll = isMulti ? nameFamilies.reduce((s, fam) => s + fam.members.reduce((ss, m) => ss + (bomCounts[m.id] || 0), 0), 0) : 0;
          let detail;

          /* helper — renders one family's detail card */
          const FamilyCard = ({ family_id, members, indented }) => {
            const active   = members.find(m => m.is_active && !m.superseded_by);
            const archived = members.filter(m => !m.is_active || m.superseded_by);
            const item     = active || members[0];
            const qtyChip  = familyQtyChip(familyTotals, family_id, famTotalsFail);
            const isExpandedKanban = expandedFamilies[family_id] !== false;
            const familyProductIds = new Set(members.map(m => m.id));
            const stds = kanbanStds.filter(s => s.product_id && familyProductIds.has(s.product_id));
            const totalBom = members.reduce((s, m) => s + (bomCounts[m.id] || 0), 0);
            return (
              <div style={{ background: 'var(--card-surf)', border: `1px solid var(--border)`, borderRadius: indented ? 8 : 12, overflow: 'hidden', marginLeft: indented ? 16 : 0, marginRight: indented ? 16 : 0, marginBottom: indented ? 8 : 0 }}>
                <div style={{ padding: '14px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  {item.image_url && (
                    <img src={item.image_url} alt="" loading="lazy" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)', flexShrink: 0 }} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {!indented && (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>{item.name}</span>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: `${tint(procColor(item.process_type, 'var(--green)'), 'dim')}`, color: procColor(item.process_type, 'var(--green)') }}>
                          {procDisplay(item.process_type)}
                        </span>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: item.posting_mode === 'lot_accumulate' ? 'var(--blue-dim)' : 'var(--blue-dim)', color: item.posting_mode === 'lot_accumulate' ? 'var(--blue)' : 'var(--blue)' }}>
                          {item.posting_mode === 'lot_accumulate' ? `${tr("สะสม")} Lot ≥${item.lot_accumulate_threshold ?? '?'}` : <><Icon glyph="📌" size="1em" /> {tr("มีกัมบังก็ผลิต")}</>}
                        </span>
                        {members.length > 1 && <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', color: 'var(--blue)', fontWeight: 700 }}>{members.length} revisions</span>}
                        {!active && <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'rgba(107,114,128,0.15)', color: 'var(--muted)', fontWeight: 700 }}>{tr('ปิดใช้งาน')}</span>}
                      </div>
                    )}
                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', marginBottom: 4 }}>
                      {item.mat_no && <span style={{ fontSize: 11, fontFamily: 'monospace', fontWeight: 700, color: 'var(--blue)' }}>{item.mat_no}</span>}
                      {item.is_operation && (
                        <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 'var(--r-pill)', background: item.op_parent_mat ? 'var(--blue-dim)' : 'var(--amber-dim)', color: item.op_parent_mat ? 'var(--blue)' : 'var(--amber)', fontWeight: 700 }}
                          data-tip={item.op_parent_mat ? tr('รายการขั้นตอน — ยอดรวมภาพใหญ่นับที่พาร์ทจริง ไม่บวกซ้ำ') : tr('รายการขั้นตอนที่ยังไม่ผูกพาร์ทจริง — ยอดยังนับซ้ำได้ กดแก้ไขแล้วเลือกพาร์ทจริง')}>
                          OP{item.op_seq ? ` ${item.op_seq}` : ''}{item.op_parent_mat ? ` · ${tr("ของ")} ${item.op_parent_mat}` : tr(" · ยังไม่ผูกพาร์ทจริง")}
                        </span>
                      )}
                      {/* 🚫 เลขวัตถุดิบ (5xx) ที่ยังไม่ได้ตั้งเป็นชั้น OP — เตือนให้ PE แก้ ห้ามบล็อก (utils/matPrefix.js) */}
                      {rawAsOutputWarning(item.mat_no, item.is_operation) && (
                        <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 'var(--r-pill)', background: 'var(--red-dim)', color: 'var(--red)', fontWeight: 700 }}
                          data-tip={rawAsOutputWarning(item.mat_no, item.is_operation)}>
                          ⚠ {tr("วัตถุดิบ ไม่ใช่ของที่ผลิตได้")}
                        </span>
                      )}
                      {item.p_no   && <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'var(--text2)' }}>P.NO: {item.p_no}</span>}
                      {item.customer && <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', color: 'var(--blue)' }}>{item.customer}</span>}
                      {item.code && <span style={{ fontSize: 11, padding: '1px 7px', borderRadius: 'var(--r-pill)', background: 'var(--bg2)', color: 'var(--muted)' }}>{item.code}</span>}
                      {members.length > 1 && indented && <span style={{ fontSize: 11, padding: '1px 5px', borderRadius: 'var(--r-md)', background: 'var(--blue-dim)', color: 'var(--blue)', fontWeight: 700 }}>{members.length} rev</span>}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {[item.line_name && `${item.line_name}`, item.cycle_time_sec && `CT ${item.cycle_time_sec}s`, item.target_per_shift && `Target ${item.target_per_shift}${tr("/กะ")}`, !indented && item.effective_from && `${tr("ใช้ตั้งแต่")} ${item.effective_from}`].filter(Boolean).join(' · ')}
                    </div>
                    <div style={{ display: 'flex', gap: 8, marginTop: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                      {/* 3 สถานะ ห้ามยุบ: ผลิตแล้ว N / ยังไม่เคยผลิต / อ่านไม่ได้ (เดิม `totalQty > 0 &&` ซ่อน 2 อันหลัง) */}
                      <span style={{ fontSize: 11, color: toneVar(qtyChip.tone), fontWeight: qtyChip.tone === 'good' ? 700 : 600 }}>{qtyChip.text}</span>
                      {/* ✅ แถบความครบ — แทนชิป BOM/Kanban เดิม (เดิมบอกแค่ 2 ขั้น คนยังต้องไล่เปิดแท็บอื่นเอง) */}
                      <ReadyChips ready={readyOf(item)} onGo={goFixStep(item)} />
                      {totalBom > 0 && <span style={{ fontSize: 11, color: 'var(--muted)' }}>({totalBom} {tr("พาร์ทใน")} BOM)</span>}
                    </div>
                    <RelatedLinks matNo={item.mat_no} productId={item.id} />
                  </div>
                  {(canEdit || mayDelete) && (
                    <div style={{ display: 'flex', gap: 6, flexShrink: 0, alignItems: 'flex-start' }}>
                      {canEdit && active && <button type="button" className="pg-btn sm" onClick={() => openEC(active)} data-tip="Engineering Change">EC</button>}
                      {canEdit && <button type="button" className="pg-btn sm" onClick={() => openEdit(item)}>{tr('แก้ไข')}</button>}
                      {/* สินค้าที่ปิดใช้งาน (ไม่ใช่ superseded โดย EC) → ปุ่มเปิดกลับ · สินค้าที่ยัง active → ✕ ปิดใช้งาน */}
                      {mayDelete && !item.is_active && !item.superseded_by && <button type="button" className="pg-btn sm" onClick={() => handleReactivate(item.id)} data-tip={tr('เปิดใช้งานสินค้ากลับ')}>{tr('เปิดใช้งาน')}</button>}
                      {mayDelete && item.is_active && <button className="tbtn" onClick={() => handleDelete(item.id)} data-tip={tr('ปิดใช้งานสินค้า (เก็บประวัติ)')} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 14 }}>✕</button>}
                    </div>
                  )}
                </div>
                {showHistory && archived.length > 0 && (
                  <div style={{ borderTop: '1px solid var(--border)', background: 'var(--bg2)', padding: '8px 16px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700, marginBottom: 2 }}>{tr('ประวัติ Revision')}</div>
                    {archived.map(rev => (
                      <div key={rev.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 11, color: 'var(--muted)', opacity: 0.75 }}>
                        {/* ลำดับ Part No. → MAT (UI §6.21) */}
                        {rev.p_no && <span style={{ fontFamily: 'monospace', color: 'var(--muted)' }}>{rev.p_no}</span>}
                        <span style={{ fontFamily: 'monospace', color: 'var(--muted)' }}>MAT {rev.mat_no || '—'}</span>
                        <span>{rev.effective_from || '?'} → {rev.superseded_at || '?'}</span>
                        <span style={{ fontSize: 11, padding: '1px 5px', borderRadius: 'var(--r-md)', background: 'rgba(107,114,128,0.15)', color: 'var(--muted)' }}>superseded</span>
                      </div>
                    ))}
                  </div>
                )}
                <div style={{ borderTop: '1px solid var(--border)' }}>
                  <button onClick={() => setExpandedFamilies(prev => ({ ...prev, [family_id]: !isExpandedKanban }))}
                    style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px', background: 'var(--bg2)', border: 'none', cursor: 'pointer', color: 'var(--text2)', fontSize: 12, fontWeight: 700 }}>
                    <span>Kanban Standards ({stds.length})</span>
                    <span style={{ fontSize: 11, color: 'var(--muted)' }}>{isExpandedKanban ? '▲' : '▼'}</span>
                  </button>
                  {isExpandedKanban && (
                    <div style={{ padding: '8px 12px', background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {stds.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)', padding: '6px 4px' }}>{tr('ยังไม่มี Kanban Standard')}</div>}
                      {stds.map(std => {
                        const linkedProd = members.find(m => m.id === std.product_id);
                        const isOldRev   = linkedProd && !linkedProd.is_active;
                        return (
                          <div key={std.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', opacity: std.is_active ? 1 : 0.5 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 13, fontWeight: 800, fontFamily: 'monospace', color: isOldRev ? 'var(--muted)' : 'var(--blue)' }}>{std.mat_no}</span>
                                {isOldRev && <span style={{ fontSize: 11, padding: '1px 5px', borderRadius: 'var(--r-md)', background: 'rgba(107,114,128,0.12)', color: 'var(--muted)' }}>{tr('rev เก่า')}</span>}
                                {!std.is_active && <span style={{ fontSize: 11, color: 'var(--red)' }}>{tr('ปิด')}</span>}
                              </div>
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                              <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--blue)', lineHeight: 1 }}>{std.qty_per_kanban}</span>
                              <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 3 }}>{tr('ชิ้น/ใบ')}</span>
                            </div>
                            {(canEdit || mayDelete) && (
                              <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                {canEdit && <button onClick={() => openKanbanEdit(std)} style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '3px 8px', fontSize: 11, cursor: 'pointer', color: 'var(--text)' }}>{tr('แก้ไข')}</button>}
                                {mayDelete && <button className="tbtn" onClick={() => handleKanbanDelete(std.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 13 }}>✕</button>}
                              </div>
                            )}
                          </div>
                        );
                      })}
                      {canCreate && (
                        <button type="button" className="pg-btn sm" onClick={() => openKanbanEdit(null, active?.id || members[0]?.id || '', item.mat_no || '')}
                          style={{ alignSelf: 'flex-start', marginTop: 2 }}>
                          {tr('+ เพิ่ม MAT.NO')}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          };

          /* ── multi-customer group card ──
             1 part = 1 การ์ด แม้จะแยก MAT.NO ตามลูกค้า (AAT/FTM/FVL) — ตัวแปรลูกค้าแสดงเป็นรายการ
             ในรายละเอียดของการ์ดเดียว และ Kanban Standards รวมเป็นรายการเดียวแท็กลูกค้า ไม่แยกเป็นการ์ดย่อยซ้ำ */
          if (isMulti) {
            const allVariants = nameFamilies.map(fam => {
              const m = fam.members.find(x => x.is_active && !x.superseded_by) || fam.members[0];
              const revCount = fam.members.length;
              return { ...m, family_id: fam.family_id, revCount };
            });
            const familyProductIds = new Set(nameFamilies.flatMap(fam => fam.members.map(m => m.id)));
            const variantById = new Map(allVariants.map(v => [v.id, v]));
            const stds = kanbanStds.filter(s => s.product_id && familyProductIds.has(s.product_id));
            const isExpandedKanban = expandedFamilies[nameKey] !== false;
            const heroImage = repItem.image_url || allVariants.find(v => v.image_url)?.image_url;
            detail = (
              <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', overflow: 'hidden' }}>
                {/* Compact group header */}
                <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                  {heroImage && (
                    <img src={heroImage} alt="" loading="lazy" style={{ width: 64, height: 64, objectFit: 'cover', borderRadius: 8, border: '1px solid var(--border)', flexShrink: 0 }} />
                  )}
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 6 }}>
                      <span style={{ fontSize: 14, fontWeight: 800, color: 'var(--text)' }}>{partName}</span>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: `${tint(procColor(repItem.process_type, 'var(--green)'), 'dim')}`, color: procColor(repItem.process_type, 'var(--green)') }}>
                        {procDisplay(repItem.process_type)}
                      </span>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: repItem.posting_mode === 'lot_accumulate' ? 'var(--blue-dim)' : 'var(--blue-dim)', color: repItem.posting_mode === 'lot_accumulate' ? 'var(--blue)' : 'var(--blue)' }}>
                        {repItem.posting_mode === 'lot_accumulate' ? `${tr("สะสม")} Lot ≥${repItem.lot_accumulate_threshold ?? '?'}` : <><Icon glyph="📌" size="1em" /> {tr("มีกัมบังก็ผลิต")}</>}
                      </span>
                      <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', color: 'var(--blue)', fontWeight: 700 }}>{nameFamilies.length} {tr('ลูกค้า')}</span>
                      {totalBomAll > 0 && <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: 'rgba(61,214,92,0.1)', color: 'var(--accent)', fontWeight: 700 }}>BOM: {totalBomAll}</span>}
                      <span style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-pill)', background: stds.filter(s => s.is_active).length > 0 ? 'var(--amber-dim)' : 'rgba(107,114,128,0.08)', color: stds.filter(s => s.is_active).length > 0 ? 'var(--amber)' : 'var(--muted)', fontWeight: 700 }}>Kanban: {stds.filter(s => s.is_active).length > 0 ? `${stds.filter(s => s.is_active).length} mat` : tr("ยังไม่มี")}</span>
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                      {[repItem.line_name && `${repItem.line_name}`, repItem.cycle_time_sec && `CT ${repItem.cycle_time_sec}s`, repItem.target_per_shift && `Target ${repItem.target_per_shift}${tr("/กะ")}`].filter(Boolean).join(' · ')}
                    </div>
                    <RelatedLinks matNo={repItem.mat_no} productId={repItem.id} />
                  </div>
                  <button onClick={() => setExpandedNameGroups(p => ({ ...p, [nameKey]: !isExpGroupExpanded }))}
                    style={{ ...btnSecondary, fontSize: 11, padding: '4px 10px', flexShrink: 0 }}>
                    {isExpGroupExpanded ? tr('ย่อ') : tr('ขยาย')}
                  </button>
                </div>

                {isExpGroupExpanded && <>
                  {/* ตัวแปรตามลูกค้า / MAT.NO — รายการเดียว ไม่ใช่การ์ดซ้อนการ์ด */}
                  <div style={{ borderTop: '1px solid var(--border)', padding: '10px 16px', display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)' }}>{tr('ตัวแปรตามลูกค้า / MAT.NO (')}{allVariants.length})</div>
                    {allVariants.map(v => (
                      <div key={v.family_id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', background: 'var(--bg)', borderRadius: 'var(--r-md)', flexWrap: 'wrap' }}>
                        {v.image_url
                          ? <img src={v.image_url} alt="" loading="lazy" style={{ width: 28, height: 28, objectFit: 'cover', borderRadius: 6, border: '1px solid var(--border)', flexShrink: 0 }} />
                          : <div style={{ width: 28, height: 28, borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg2-surf)', flexShrink: 0 }} />}
                        <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', color: 'var(--blue)', fontWeight: 700, flexShrink: 0 }}>{v.customer || '—'}</span>
                        {/* ลำดับ Part No. → MAT (UI §6.21) */}
                        {v.p_no && <span style={{ fontSize: 13, fontWeight: 800, fontFamily: 'monospace', color: 'var(--blue)' }}>{v.p_no}</span>}
                        <span style={{ fontSize: v.p_no ? 11 : 13, fontWeight: v.p_no ? 400 : 800, fontFamily: 'monospace', color: v.p_no ? 'var(--text2)' : 'var(--blue)' }}>MAT {v.mat_no}</span>
                        {v.line_name && <span style={{ fontSize: 11, color: 'var(--muted)' }}>{v.line_name}</span>}
                        {v.revCount > 1 && <span style={{ fontSize: 11, padding: '1px 5px', borderRadius: 'var(--r-md)', background: 'var(--blue-dim)', color: 'var(--blue)', fontWeight: 700 }}>{v.revCount} rev</span>}
                        {/* ✅ แถบความครบแบบย่อ (ไอคอน+เครื่องหมาย) — แถวตัวแปรมีของเยอะแล้ว ใส่ชื่อขั้นเต็มจะล้น */}
                        <ReadyChips ready={readyOf(v)} onGo={goFixStep(v)} compact />
                        {(canEdit || mayDelete) && (
                          <div style={{ display: 'flex', gap: 4, marginLeft: 'auto', flexShrink: 0 }}>
                            {canEdit && <button type="button" className="pg-btn sm" onClick={() => openEC(v)} data-tip="Engineering Change">EC</button>}
                            {canEdit && <button type="button" className="pg-btn sm" onClick={() => openEdit(v)}>{tr('แก้ไข')}</button>}
                            {mayDelete && <button className="tbtn" onClick={() => handleDelete(v.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 13 }}>✕</button>}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Kanban Standards รวมทุกลูกค้าไว้รายการเดียว แท็กลูกค้าต่อแถว */}
                  <div style={{ borderTop: '1px solid var(--border)' }}>
                    <button onClick={() => setExpandedFamilies(prev => ({ ...prev, [nameKey]: !isExpandedKanban }))}
                      style={{ width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 16px', background: 'var(--bg2)', border: 'none', cursor: 'pointer', color: 'var(--text2)', fontSize: 12, fontWeight: 700 }}>
                      <span>Kanban Standards ({stds.length})</span>
                      <span style={{ fontSize: 11, color: 'var(--muted)' }}>{isExpandedKanban ? '▲' : '▼'}</span>
                    </button>
                    {isExpandedKanban && (
                      <div style={{ padding: '8px 12px', background: 'var(--bg)', display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {stds.length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)', padding: '6px 4px' }}>{tr('ยังไม่มี Kanban Standard')}</div>}
                        {stds.map(std => {
                          const v = variantById.get(std.product_id);
                          return (
                            <div key={std.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '7px 10px', background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', opacity: std.is_active ? 1 : 0.5 }}>
                              {v?.customer && <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 'var(--r-pill)', background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', color: 'var(--blue)', fontWeight: 700, flexShrink: 0 }}>{v.customer}</span>}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <span style={{ fontSize: 13, fontWeight: 800, fontFamily: 'monospace', color: 'var(--blue)' }}>{std.mat_no}</span>
                                {!std.is_active && <span style={{ fontSize: 11, color: 'var(--red)', marginLeft: 6 }}>{tr('ปิด')}</span>}
                              </div>
                              <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                <span style={{ fontSize: 18, fontWeight: 900, color: 'var(--blue)', lineHeight: 1 }}>{std.qty_per_kanban}</span>
                                <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 3 }}>{tr('ชิ้น/ใบ')}</span>
                              </div>
                              {(canEdit || mayDelete) && (
                                <div style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                                  {canEdit && <button onClick={() => openKanbanEdit(std)} style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '3px 8px', fontSize: 11, cursor: 'pointer', color: 'var(--text)' }}>{tr('แก้ไข')}</button>}
                                  {mayDelete && <button className="tbtn" onClick={() => handleKanbanDelete(std.id)} style={{ background: 'none', border: 'none', color: 'var(--red)', cursor: 'pointer', fontSize: 13 }}>✕</button>}
                                </div>
                              )}
                            </div>
                          );
                        })}
                        {canCreate && allVariants.filter(v => !stds.some(s => s.product_id === v.id)).map(v => (
                          <button type="button" className="pg-btn sm" key={v.id} onClick={() => openKanbanEdit(null, v.id, v.mat_no)}
                            style={{ alignSelf: 'flex-start', marginTop: 2 }}>
                            {tr('+ เพิ่ม MAT.NO (')}{v.customer || v.mat_no})
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </>}
              </div>
            );
          }

          /* ── single customer — การ์ดเต็มเดิม ── */
          if (!isMulti) {
            const { family_id, members } = nameFamilies[0];
            detail = <FamilyCard family_id={family_id} members={members} indented={false} />;
          }

          /* ── แถวสรุปในตาราง — กด/Enter กางการ์ดรายละเอียดเดิม ── */
          const isOpen = !!openProdRows[nameKey];
          const toggle = () => setOpenProdRows(p => ({ ...p, [nameKey]: !p[nameKey] }));
          const groupIds = new Set(nameFamilies.flatMap(fam => fam.members.map(m => m.id)));
          const stdCount = kanbanStds.filter(s => s.product_id && groupIds.has(s.product_id) && s.is_active).length;
          const custs = [...new Set(nameFamilies.map(fam => (fam.members.find(m => m.is_active && !m.superseded_by) || fam.members[0]).customer).filter(Boolean))];
          const qtyChip = isMulti ? null : familyQtyChip(familyTotals, nameFamilies[0].family_id, famTotalsFail);
          const muted = { color: 'var(--muted)' };
          return (
            <Fragment key={nameKey}>
              <tr tabIndex={0} aria-expanded={isOpen} onClick={toggle}
                onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); toggle(); } }}>
                <td style={{ ...muted, width: 28 }}>{isOpen ? '▼' : '▶'}</td>
                <td style={{ fontFamily: 'monospace', whiteSpace: 'nowrap', color: 'var(--text2)' }}>
                  {isMulti ? <span style={muted}>{nameFamilies.length} {tr('แบบ')}</span> : (repItem.p_no || <span style={muted}>—</span>)}
                </td>
                <td className="tbl-grow" style={{ fontWeight: 700 }}>
                  {partName}
                  {!nameFamilies.some(f => f.members.some(m => m.is_active && !m.superseded_by)) && <span style={{ ...muted, fontSize: 11, marginLeft: 6 }}>{tr('ปิดใช้งาน')}</span>}
                </td>
                <td style={{ fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                  {isMulti ? <span style={muted}>{nameFamilies.length} MAT</span>
                    : <span style={{ color: 'var(--blue)', fontWeight: 700 }}>{repItem.mat_no || '—'}</span>}
                </td>
                <td>{custs.length ? custs.join(', ') : <span style={muted}>—</span>}</td>
                <td style={{ color: 'var(--text2)' }}>{repItem.line_name || <span style={muted}>—</span>}</td>
                <td style={{ whiteSpace: 'nowrap' }}>{repItem.cycle_time_sec ? `${repItem.cycle_time_sec}s` : <span style={muted}>—</span>}</td>
                <td onClick={e => e.stopPropagation()} style={{ minWidth: 290 }}>
                  {isMulti ? <span style={{ ...muted, fontSize: 12 }}>{tr('แยกตาม MAT — กดดู')}</span>
                    : <ReadyChips ready={readyOf(repItem)} onGo={goFixStep(repItem)} compact />}
                </td>
                <td style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                  {qtyChip ? <span style={{ color: toneVar(qtyChip.tone) }}>{qtyChip.text}</span> : <span style={muted}>—</span>}
                </td>
                <td style={{ whiteSpace: 'nowrap' }}>{stdCount ? `${stdCount} ${tr('ใบ')}` : <span style={muted}>—</span>}</td>
              </tr>
              {isOpen && (
                <tr className="rec-detail" style={{ cursor: 'default' }}>
                  <td colSpan={10} style={{ padding: 10, background: 'var(--bg)' }}>{detail}</td>
                </tr>
              )}
            </Fragment>
          );
        })}
          </tbody>
        </table>
      </div>

      {/* ════ Add / Edit / EC modal ════ */}
      {editing && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: `1px solid ${ecSource ? 'var(--blue-line)' : 'var(--border2)'}`, borderRadius: 'var(--r-lg)', padding: 24, width: 'min(95vw,560px)', maxHeight: '90vh', overflowY: 'auto' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 4, color: 'var(--text)', fontFamily: 'var(--font-display)' }}>
              {ecSource ? <><Icon glyph="🔄" size="1em" /> {'Engineering Change'}</> : editing === 'new' ? tr("+ เพิ่มสินค้า") : tr("แก้ไขสินค้า")}
            </div>
            {ecSource && (
              <div style={{ fontSize: 12, color: 'var(--blue)', marginBottom: 16, padding: '8px 12px', background: 'var(--blue-dim)', borderRadius: 'var(--r-md)', border: '1px solid var(--blue-dim)' }}>
                {tr("ต่อจาก")}: <strong>{ecSource.p_no || ecSource.mat_no}</strong> {ecSource.p_no && `/ MAT ${ecSource.mat_no}`}<br />
                <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('MAT.NO เดิมถูก mark เป็น superseded อัตโนมัติ · MAT ใหม่ถูกลงทะเบียน Material Master ให้เอง (สืบทอด uom/จำนวนต่อกล่อง/supplier — ต้นทุนให้บัญชีเติม)')}</span>
              </div>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Field label={tr('ชื่อสินค้า / Model')} fc={fc} name="name">
                <input autoFocus value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} style={inputSt} />
              </Field>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label={ecSource ? tr('MAT.NO ใหม่ (SAP)') : form.is_operation ? tr('เลข/ชื่อของขั้น (ตั้งเอง — ไม่ใช่เลข SAP)') : 'MAT.NO (SAP)'} fc={fc} name="mat_no">
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input value={form.mat_no} onChange={e => setForm(f => ({ ...f, mat_no: e.target.value.toUpperCase() }))} placeholder={form.is_operation ? tr('เช่น 332 ขับนัท M6') : tr('เช่น 10100399')} style={{ ...inputSt, flex: 1, minWidth: 0, fontFamily: 'monospace', fontWeight: 700, borderColor: ecSource ? 'var(--blue-line)' : undefined }} />
                    <button type="button" onClick={() => setPartsPickFor('product')} data-tip={tr('เลือกจากทะเบียนกลาง Material Master')}
                      style={{ ...btnSecondary, padding: '6px 10px', flexShrink: 0 }}><Icon glyph="🗂" size="1em" /></button>
                  </div>
                  {/* คำใบ้เคส OP (user ขอ 2026-08-17): SAP ไม่มีตัวตนของขั้น — ตั้งชื่อเอง ห้ามใช้เลขพาร์ทจริงซ้ำ */}
                  {form.is_operation && (
                    <div style={{ fontSize: 11, color: 'var(--blue)', marginTop: 4 }}>
                      {tr("รายการ OP ไม่ใช้เลข MAT SAP — ตั้งเลข/ชื่อของขั้นเองไม่ซ้ำใคร (เลขพาร์ทจริงใส่ช่อง \"เป็นขั้นของพาร์ทจริง\" ด้านล่างเท่านั้น")})
                    </div>
                  )}
                  {/* เตือนเลขซ้ำตั้งแต่ตอนพิมพ์ — ไม่ต้องรอชน unique constraint ตอนกดบันทึก */}
                  {form.mat_no && items.some(i => i.mat_no === form.mat_no.trim() && i.id !== editing) && (
                    <div style={{ fontSize: 11, color: 'var(--red)', marginTop: 4, fontWeight: 700 }}>
                      ⚠ {tr("เลขนี้มีสินค้าอยู่แล้วในระบบ — บันทึกไม่ผ่านแน่นอน")}{form.is_operation ? tr(" · รายการ OP ต้องตั้งเลข/ชื่อใหม่ของตัวเอง") : tr(" · ค้นหาแล้วแก้ไขตัวเดิมแทน")}
                    </div>
                  )}
                  {form.mat_no && !form.is_operation && pmParts.length > 0 && !matInRegistry(form.mat_no) && (
                    ecSource ? (
                      <div style={{ fontSize: 11, color: 'var(--blue)', marginTop: 4 }}>
                        MAT {tr("ใหม่ — ระบบจะลงทะเบียน Material Master ให้อัตโนมัติตอนบันทึก")} EC
                      </div>
                    ) : (
                      <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4 }}>
                        ⚠ MAT {tr("นี้ยังไม่มีในทะเบียนกลาง Material Master — แนะนำเพิ่มที่ แท็บ Material Master ก่อน กันเลขหลุดทะเบียน")}
                      </div>
                    )
                  )}
                </Field>
                <Field label={ecSource ? tr('P.NO ใหม่') : 'P.NO'} fc={fc} name="p_no">
                  <input value={form.p_no} onChange={e => setForm(f => ({ ...f, p_no: e.target.value }))} placeholder={tr('เช่น RC3B16E061BB')} style={{ ...inputSt, borderColor: ecSource ? 'var(--blue-line)' : undefined }} />
                </Field>
              </div>
              {ecSource && (
                <Field label={tr('วันที่มีผล (effective_from)')} fc={fc} name="effective_from">
                  <input type="date" value={form.effective_from} onChange={e => setForm(f => ({ ...f, effective_from: e.target.value }))} style={inputSt} />
                </Field>
              )}
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="Customer">
                  {/* 2026-09-07: เลือกจากรายชื่อลูกค้าที่ derive จาก Product Master ∪ ship_to_plants (<CustomerSelect>) —
                      EDI/forecast/claim/NPI join ด้วยสตริงนี้ สะกดต่างตัวเดียว = ลูกค้าแตกเป็น 2 ราย · ลูกค้าใหม่ยังพิมพ์ได้พร้อมป้าย */}
                  <CustomerSelect value={form.customer} onChange={({ customer }) => setForm(f => ({ ...f, customer }))}
                    placeholder={tr('เช่น FORD')} inputStyle={{ background: 'var(--bg)', fontFamily: 'var(--font-body)' }} />
                </Field>
                <Field label={tr('รหัสสินค้า (Code)')}><input value={form.code} onChange={e => setForm(f => ({ ...f, code: e.target.value }))} placeholder={tr('เช่น HDF-001')} style={inputSt} /></Field>
              </div>
              <Field label={tr('ประเภทกระบวนการ')} required>
                <select value={form.process_type} onChange={e => setForm(f => ({ ...f, process_type: e.target.value }))} style={inputSt}>
                  {activeProcessTypes().map(pt => <option key={pt.key} value={pt.key}>{`${pt.label}`.trim()}</option>)}
                </select>
              </Field>
              <Field label={tr('รูปแบบขึ้นกัมบัง')} required>
                <select value={form.posting_mode} onChange={e => setForm(f => ({ ...f, posting_mode: e.target.value }))} style={inputSt}>
                  <option value="immediate">{tr('มีกัมบังก็ผลิต (ขึ้น Order ทุกครั้งที่ scan)')}</option>
                  <option value="lot_accumulate">{tr('สะสม Lot ก่อนขึ้น Order (Lot Post)')}</option>
                </select>
              </Field>
              {form.posting_mode === 'lot_accumulate' && (
                <Field label={tr('จำนวนสะสมขั้นต่ำก่อนขึ้น Order (ชิ้น)')} required fc={fc} name="lot_accumulate_threshold">
                  <input type="number" min="1" value={form.lot_accumulate_threshold}
                    onChange={e => setForm(f => ({ ...f, lot_accumulate_threshold: e.target.value }))}
                    placeholder={tr('เช่น 800, 1000')} style={inputSt} />
                </Field>
              )}
              <Field label={tr('ไลน์ผลิตหลัก')}>
                {/* 2026-09-07: ผ่าน <LineSelect> (ลำดับชั้น §5.3 ข้อ 8 · ไลน์ปลดระวางไม่โผล่แต่ค่าที่ตั้งไว้ยังเห็น)
                    — ไลน์แม่ยังเลือกได้ (HYDROFORM มีสินค้าผูกตัวแม่) */}
                <LineSelect lines={lines} value={form.line_name} onChange={v => setForm(f => ({ ...f, line_name: v }))} placeholder={tr('ไม่ระบุ')} style={inputSt} />
              </Field>
              <Field label={tr('MAT.NO คู่ (RH/LH) — สแกนคู่ 2 ครั้ง เปิด/ปิดอิสระต่อข้าง')}>
                <MatSearchField value={form.pair_mat_no} onChange={v => setForm(f => ({ ...f, pair_mat_no: v }))}
                  options={items.filter(i => i.mat_no && i.mat_no !== form.mat_no && i.is_active)}
                  placeholder={tr('พิมพ์เลข MAT หรือชื่อ เพื่อค้นหาคู่… (ว่าง = ไม่มีคู่)')}
                  hint={tr('ลิสต์เรียงตามเลข · แสดงเฉพาะสินค้าที่ใช้งานอยู่')} />
              </Field>
              {/* 🔩 ชั้น Operation — รายการที่เป็น "ขั้นตอน" ของพาร์ทจริง (เช่นงานขับนัท SUB APRON 1 รายการ/1 OP)
                  ใบงานยังเปิด/ปิดรายเครื่องได้ตามเดิม (หัวหน้าไลน์มอนิเตอร์รายขั้น) แต่ยอดรวมภาพใหญ่
                  จะนับที่พาร์ทจริงตัวเดียว ไม่บวกซ้ำ (collapseOps · migration 20260817_operation_items_dr) */}
              <div style={{ border: '1px solid var(--blue-line)', borderRadius: 'var(--r-md)', padding: '10px 12px', background: 'var(--blue-dim)' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={!!form.is_operation} onChange={e => setForm(f => ({ ...f, is_operation: e.target.checked }))} />
                  <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--blue)' }}>{tr('รายการขั้นตอน (OP) — ไม่ใช่พาร์ทจริง')}</span>
                </label>
                <InfoMore size={11} style={{ marginTop: 4 }} id="pm_op"
                  lead={<>{tr('เช่น งานขับนัทแต่ละสเต็ปของชิ้นเดียวกัน')}</>}>
                  {tr("ช่องบนสุดตั้งเลข/ชื่อของขั้นเอง (ไม่ใช้เลข")} SAP)
                  <br />{tr('ยอดรวมภาพใหญ่จะนับที่')}<b>{tr('พาร์ทจริง')}</b> {tr('ไม่บวกซ้ำ · ห้ามเอารายการ OP ไปเป็น')}<b>{tr('ลูก')}</b>{tr("ใน BOM ของใคร/คัมบัง")}
                  <br />{tr('แต่ตัวขั้นเอง')} <b>{tr("ควรผูกสูตรว่า \"กินอะไรเข้าไป")}"</b> {tr("ที่แท็บ BOM — ไม่งั้นของเสียที่หลุดขั้นนี้ตัดสต๊อก SAP ไม่ได้")} (2026-09-15)
                </InfoMore>
                {form.is_operation && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 8 }}>
                    {/* 🔩 คำถามเดียวที่ระบบต้องการคำตอบ: "ยอดของขั้นนี้ไปซ้ำกับใบผลิตของใคร"
                        **ไม่บังคับ** — user 2026-09-16 "ทุกขั้นก็มองเป็นพาร์ทตัวใหม่ได้ ไม่อยากให้มีหลายแบบ"
                        (เคยแยก op_kind sequence/assembly แล้วถอดออกวันเดียวกัน — ถามคำถามผิด) */}
                    <Field label={tr('ยอดของขั้นนี้ไปรวมกับพาร์ทจริงตัวไหน — MAT SAP (ว่างได้)')}>
                      {/* parent เป็นได้ทั้งสินค้าที่ผลิตในไลน์ และพาร์ทซื้อนอก (เบอร์ 3/5) จากทะเบียนกลาง —
                          เคสจริง: ขั้นขับนัทบนพาร์ทซื้อนอกที่ตัวตนยังเป็นเลขเดิม (user ทัก 2026-08-17 "เบอร์ 3 หาไม่เจอ") */}
                      <MatSearchField value={form.op_parent_mat} onChange={v => setForm(f => ({ ...f, op_parent_mat: v }))}
                        options={(() => {
                          // จัดอันดับจากข้อมูลที่ระบบรู้ (user ขอ 2026-08-17 "ควรดูจาก BOM"):
                          // ① พาร์ทจริงในไลน์เดียวกับ OP ตัวนี้ ② พาร์ทใน BOM ของสินค้าไลน์นี้ (ของที่ถูกส่งเข้าไลน์)
                          // ③ พาร์ทจริงไลน์อื่น ④ ทะเบียน Material Master (ซื้อนอก) ที่เหลือ
                          const norm = (m) => (m || '').trim().toUpperCase();
                          const lineProdIds = new Set(items.filter(i => i.line_name && i.line_name === form.line_name).map(i => i.id));
                          const bomMats = new Set(bomRows.filter(b => lineProdIds.has(b.product_id)).map(b => norm(b.mat_no)));
                          const real = items.filter(i => i.mat_no && i.id !== editing && i.is_active && !i.is_operation)
                            .map(i => ({ mat_no: i.mat_no, name: i.name,
                              rank: i.line_name === form.line_name ? 0 : bomMats.has(norm(i.mat_no)) ? 1 : 2,
                              tag: i.line_name === form.line_name ? tr("ไลน์นี้") : bomMats.has(norm(i.mat_no)) ? tr("BOMไลน์นี้") : null }));
                          const seen = new Set(real.map(o => norm(o.mat_no)));
                          const bought = pmParts
                            .filter(p => p.mat_no && !seen.has(norm(p.mat_no)))
                            .map(p => ({ mat_no: p.mat_no, name: `${p.part_name || ''} ${tr("· ทะเบียน/ซื้อนอก")}`,
                              rank: bomMats.has(norm(p.mat_no)) ? 1 : 3,
                              tag: bomMats.has(norm(p.mat_no)) ? tr("BOMไลน์นี้") : tr("ทะเบียน") }));
                          return [...real, ...bought];
                        })()}
                        placeholder={tr('พิมพ์เลข MAT หรือชื่อพาร์ทจริง เพื่อค้นหา… (ว่าง = ไม่มีพาร์ทจริงให้ยอดไปซ้ำ)')}
                        hint={tr('ชิ้นงานเดียวกันถูกนับ 2 รอบ (ใบของขั้น + ใบของพาร์ทจริง) — ชี้ว่าไปซ้ำกับตัวไหน ระบบจะยุบยอดขั้นเข้าพาร์ทนั้น · **ปลายทางต้องเป็นพาร์ทจริงที่มีใบผลิต (1xxx FG / 2xxx ผลิตเอง)** · เป็น sub ของ sub = ชี้ไปที่ขั้นอื่นก่อนได้ แต่สุดท้ายต้องจบที่ 1xxx/2xxx · ของซื้อนอก (3xxx) / วัตถุดิบ (5xxx) ไม่มีใบผลิต ⇒ ผูกไปก็ไม่มีผล · ไม่มีตัวให้ซ้ำ = ปล่อยว่าง (ถูกแล้ว ไม่ใช่กรอกไม่ครบ) · เรียง:ไลน์นี้ →ตาม BOM ของไลน์ → ที่เหลือ')} />
                    </Field>
                    <Field label={tr('ลำดับขั้น (เลข OP ตาม Process Flow เช่น 190, 200 — ไม่รู้ปล่อยว่าง ห้ามเดา)')}>
                      <input type="number" min="0" value={form.op_seq} onChange={e => setForm(f => ({ ...f, op_seq: e.target.value }))} placeholder={tr('เช่น 190')} style={inputSt} />
                    </Field>
                    {/* ⚠️ บอกเมื่อค่าไม่สอดคล้องกับสูตรจริง ห้ามเงียบ
                        (แต่ห้ามเตือนว่า "parent เป็น component ของตัวเอง" — นั่นคือเรื่องปกติ) */}
                    {(() => {
                      /* ไล่สาย "ขั้น → ขั้น → พาร์ทจริง" ให้ด้วย (sub ของ sub · user 05/10) */
                      const opOf = (m) => items.find(i => i.is_operation
                        && String(i.mat_no ?? '').trim().toUpperCase() === String(m ?? '').trim().toUpperCase())?.op_parent_mat;
                      const issues = opLinkIssues({ ...form, is_operation: true }, { parentOf: opOf });
                      if (!issues.length) return null;
                      return (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                          {issues.map((w, i) => (
                            <div key={i} style={{ fontSize: 11, lineHeight: 1.5, color: w.level === 'crit' ? 'var(--red)' : 'var(--amber)' }}>
                              {w.level === 'crit' ? '🔴' : '⚠️'} {w.text}
                            </div>
                          ))}
                        </div>
                      );
                    })()}
                    {/* 🧩 component ของขั้นเก็บใน BOM (ไม่ได้อยู่ในฟอร์มนี้) — ไม่มีปุ่มลัด คนหาไม่เจอ
                        ปุ่มโผล่เฉพาะตอนแก้ของที่บันทึกแล้ว (ของใหม่ยังไม่มีแถวให้ผูก) */}
                    {editing !== 'new' && form.mat_no && (() => {
                      const cur = items.find(i => i.id === editing);
                      const n = cur ? (bomCounts[cur.id] || 0) : 0;
                      return (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 2 }}>
                          <button type="button" onClick={() => { setEditing(null); setEcSource(null); openBomFor(form.mat_no); }}
                            style={{ fontSize: 12, fontWeight: 700, padding: '6px 12px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                              background: n > 0 ? 'var(--bg3)' : 'var(--amber-dim)',
                              border: `1px solid ${n > 0 ? 'var(--border2)' : 'var(--amber-line)'}`,
                              color: n > 0 ? 'var(--text2)' : 'var(--amber)' }}>
                            {n > 0 ? `component ${tr("ของขั้นนี้")} (${n} ${tr("รายการ")})` : tr("ตั้ง component ของขั้นนี้")} →
                          </button>
                          <span style={{ fontSize: 11, color: n > 0 ? 'var(--muted)' : 'var(--amber)' }}>
                            {n > 0
                              ? tr("ขั้นนี้บอกได้แล้วว่ากินอะไร — ใบของเสียระเบิดเป็นเลข SAP ได้")
                              : tr("ยังไม่ผูก = ของเสียที่หลุดขั้นนี้ตัดสต๊อก SAP ไม่ได้")}
                            {' '}{tr('(ปิดฟอร์มนี้แล้วไปแท็บ BOM ·')} <b>{tr('บันทึกก่อนกด')}</b> {tr("ถ้าเพิ่งแก้ค่าอื่น")})
                          </span>
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label={tr('Cycle Time (วินาที)')} fc={fc} name="cycle_time_sec"><input type="number" min="0" step="0.1" value={form.cycle_time_sec} onChange={e => setForm(f => ({ ...f, cycle_time_sec: e.target.value }))} placeholder={tr('เช่น 45.5')} style={inputSt} /></Field>
                <Field label={tr('Target ต่อกะ (ชิ้น)')} fc={fc} name="target_per_shift"><input type="number" min="0" value={form.target_per_shift} onChange={e => setForm(f => ({ ...f, target_per_shift: e.target.value }))} placeholder={tr('เช่น 500')} style={inputSt} /></Field>
              </div>
              <Field label={tr('รูปภาพ Product (แสดงที่ตู้ Kanban)')}>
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
              </Field>
              {cropFile && (
                <ImageCropModal file={cropFile} {...cropStd('item')} allowGif={false}
                  title={tr('จัดตำแหน่งรูป Product ให้ตรงกรอบ')}
                  onCancel={() => setCropFile(null)}
                  onConfirm={f => { setImageFile(f); setCropFile(null); }} />
              )}
              {!ecSource && (
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                  <input type="checkbox" checked={form.is_active} onChange={e => setForm(f => ({ ...f, is_active: e.target.checked }))} />
                  <span style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ใช้งานอยู่')}</span>
                </label>
              )}
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button onClick={() => { setEditing(null); setEcSource(null); }} style={btnSecondary}>{tr('ยกเลิก')}</button>
              <BusyButton bare onClick={handleSave} busy={saving} busyLabel={imageUploading ? tr('กำลังอัปโหลดรูป...') : undefined} style={{ ...btnPrimary, opacity: saving ? 0.6 : 1, background: ecSource ? 'var(--blue)' : undefined }}>
                {ecSource ? tr('บันทึก EC') : tr('บันทึก')}
              </BusyButton>
            </div>
          </div>
        </div>
      )}

      {/* ════ Kanban Standard modal ════ */}
      {kanbanEditing && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 2100, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--blue-line)', borderRadius: 'var(--r-lg)', padding: 24, width: 'min(95vw,380px)' }}>
            <div style={{ fontSize: 16, fontWeight: 800, marginBottom: 20, color: 'var(--text)', fontFamily: 'var(--font-display)' }}>
              {kanbanEditing === 'new' ? tr("+ เพิ่ม Kanban Standard") : tr("แก้ไข Kanban Standard")}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div className="mgrid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                <Field label="MAT.NO" fc={kbFc} name="mat_no">
                  {/* 2026-09-07: เลือกจาก Product Master ผ่าน <ProductSelect> (ไม่ allowFree — Kanban Std ของสินค้าที่ไม่มีจริงไม่มีความหมาย)
                      เดิมพิมพ์เอง + ปุ่ม 🗂 parts_master · เลือกแล้วเติม qty ตั้งต้นจาก qty_per_pkg ของ Material Master เหมือนเดิม */}
                  <ProductSelect value={kanbanForm.mat_no} products={items} placeholder={tr('ค้น MAT / ชื่อ / P/N…')} history={kanbanMatHist}
                    inputStyle={{ background: 'var(--bg)', fontWeight: 700 }}
                    onChange={({ mat_no }) => setKanbanForm(f => {
                      const pm = pmParts.find(p => (p.mat_no || '').trim().toUpperCase() === mat_no);
                      // ค่าตั้งต้น 1 ใบ Kanban = 1 packaging (qty_per_pkg) — ถ้าผู้ใช้กรอกค่าอื่นไว้แล้วไม่ทับ
                      const qty = (!f.qty_per_kanban || Number(f.qty_per_kanban) === 1) && pm?.qty_per_pkg > 0 ? pm.qty_per_pkg : f.qty_per_kanban;
                      return { ...f, mat_no, qty_per_kanban: qty };
                    })} />
                  {kanbanForm.mat_no && pmParts.length > 0 && !matInRegistry(kanbanForm.mat_no) && (
                    <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4 }}>{tr('⚠ ยังไม่มีในทะเบียนกลาง Material Master')}</div>
                  )}
                </Field>
                <Field label="Qty / Kanban Card" fc={kbFc} name="qty_per_kanban">
                  <input type="number" min="1" value={kanbanForm.qty_per_kanban} onChange={e => setKanbanForm(f => ({ ...f, qty_per_kanban: e.target.value }))} style={{ ...inputSt, fontSize: 18, fontWeight: 800, textAlign: 'center' }} />
                </Field>
              </div>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input type="checkbox" checked={kanbanForm.is_active} onChange={e => setKanbanForm(f => ({ ...f, is_active: e.target.checked }))} />
                <span style={{ fontSize: 13, color: 'var(--text)' }}>{tr('ใช้งานอยู่')}</span>
              </label>
            </div>
            <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
              <button onClick={() => setKanbanEditing(null)} style={btnSecondary}>{tr('ยกเลิก')}</button>
              <BusyButton bare onClick={handleKanbanSave} busy={kanbanSaving} style={{ ...btnPrimary, opacity: kanbanSaving ? 0.5 : 1 }}>
                {tr('บันทึก')}
              </BusyButton>
            </div>
          </div>
        </div>
      )}

      {/* picker ทะเบียนกลาง — ลอยเหนือ modal สินค้า/kanban (zIndex 2300) */}
      {partsPickFor && <PartsPickModal parts={pmParts} onPick={handlePartPick} onClose={() => setPartsPickFor(null)} />}
      </>)}

      {/* 🔐 ส่งกฎชั้น ③ ของหน้าแม่ลงแผงลูกด้วย — ส่งแค่ canEdit = แผงลูกเขียนข้ามหน่วยงานได้ */}
      {mainTab === 'bom'   && <BOMPanel canCreate={canCreate} canEdit={canEdit} mayDelete={mayDelete}
        fullName={fullName} guard={pGuard} />}
      {/* 🔁 คู่ที่ "ของชิ้นเดียวถูกนิยามไว้ 2 ใบ" — กดแล้วเด้งไปเปิดใบนั้นในแท็บ BOM (ใช้ `openBomFor` ตัวเดิม
          ที่ worklist ของ /vsm ใช้อยู่ — ลิสต์ยาว บอกให้ "ไปหาเอง" = คนไม่ไป) */}
      {mainTab === 'bomdup' && <BomDupPanel onOpenSheet={openBomFor} />}
      {mainTab === 'phantom' && <BomPhantomPanel onOpenSheet={openBomFor} />}
      {mainTab === 'packaging' && <PackagingPanel canCreate={canCreate} canEdit={canEdit} mayDelete={mayDelete} fullName={fullName} />}
      {mainTab === 'parts' && <PartsMasterPanel newRef={newPartRef} canCreate={canCreate} canEdit={canEdit} fullName={fullName} setCsvPreview={setCsvPreview} reloadKey={partsReloadKey} />}
      {mainTab === 'kanban' && <KanbanStdPanel canEdit={canEdit} fullName={fullName} />}
      {mainTab === 'routing' && <RoutingPanel canEdit={can('routing','manage',role) || canEdit} lines={lines} />}
      {/* ⏱ ทบทวน CT — ระบบเสนอจาก actual วิศวกรตัดสิน · %P ยังหารด้วย CT มาตรฐานเสมอ (2026-09-18) */}
      {mainTab === 'ct' && <CtReview lines={lines} />}
      {/* ทะเบียนลูกค้า/Supplier (2026-09-08): คอลัมน์ปลายทาง (dr_products.customer · parts_master.supplier ฯลฯ) ยังเก็บ name เป็น text
          — ทะเบียนนี้เป็นเจ้าของ "สะกดหลัก" ให้ picker กลาง (CustomerSelect/SupplierSelect) · code สร้างจากชื่อ normalize อัตโนมัติ */}
      {mainTab === 'customers' && (
        <SimpleMasterPanel client={supabaseDR} table="customers" keyCol="code" canManage={canEdit}
          /* ด่านนับปลายทางก่อนลบ (fail-closed) — ใบผลิต/ใบซ่อม/สินค้า/คัมบัง ฯลฯ เก็บชื่อนี้เป็น text ไม่ผูก FK */
          onBeforeDelete={masterDeleteGuard(supabaseDR, 'customers')}
          stampCol="updated_by_name" stampName={fullName} onChanged={invalidateCustomers}
          title={tr('ทะเบียนลูกค้า')}
          help={tr('คอลัมน์ customer ของสินค้า/เอกสารเก็บชื่อนี้เป็น text · alias ใช้แม็ปสะกดเก่าเข้าชื่อหลัก · ปิดใช้ = ไม่โผล่ให้เลือกใหม่')}
          keyFrom={r => String(r.name || '').trim().toUpperCase().replace(/\s+/g, ' ')}
          fields={[
            { key: 'name', label: tr("ชื่อลูกค้า (สะกดหลัก)"), required: true },
            { key: 'aliases', label: tr("สะกดอื่นที่เคยใช้"), type: 'tags', placeholder: tr("คั่นด้วย , เช่น FVL, F.V.L.") },
            /* 🏷️ 09/12 กลุ่มลูกค้า = หน่วยของ Sale & Marketing (utils/customerGroups.js) · ว่าง = ไม่เข้ากลุ่ม (เช่น ชื่อพาร์ทที่หลุดเข้ามา) */
            { key: 'customer_group', label: tr("กลุ่มลูกค้า (Sale & Marketing)"), placeholder: tr("เช่น FORD · GWM · ในเครือ TSG") },
            { key: 'note', label: tr("หมายเหตุ") },
          ]} />
      )}
      {mainTab === 'suppliers' && (
        <SimpleMasterPanel client={supabaseDR} table="suppliers" keyCol="code" canManage={canEdit}
          onBeforeDelete={masterDeleteGuard(supabaseDR, 'suppliers')}
          stampCol="updated_by_name" stampName={fullName} onChanged={invalidateSuppliers}
          title={tr('ทะเบียน Supplier / ผู้รับจ้าง')}
          help={tr('ใช้กับช่อง Supplier ใน Material Master · Packaging · Routing (จ้างนอก) · คลังอะไหล่ · NPI Tooling — คอลัมน์ปลายทางเก็บชื่อเป็น text · ชนิด (kind) ช่วยจัดลำดับตัวเลือกให้ตรงงาน · ปิดใช้ = ไม่โผล่ให้เลือกใหม่')}
          keyFrom={r => String(r.name || '').trim().toUpperCase().replace(/\s+/g, ' ')}
          fields={[
            { key: 'name', label: tr("ชื่อ Supplier"), required: true },
            { key: 'kind', label: tr("ชนิด"), type: 'select', required: true, options: Object.entries(SUPPLIER_KINDS).map(([value, k]) => ({ value, label: `${k.label}` })), width: 150 },
            { key: 'contact', label: tr("ผู้ติดต่อ") },
            { key: 'phone', label: tr("โทร"), width: 120 },
            { key: 'lead_time_days', label: tr("Lead time (วัน)"), type: 'number', width: 100 },
            { key: 'note', label: tr("หมายเหตุ") },
          ]} />
      )}
      {/* 📏 ทะเบียนหน่วยนับ (05/11 · คำสั่ง user) — parts_master.uom / bom_items.uom / material_request_items.unit
          เก็บ code (text ไม่ผูก FK) · alias = สะกดอื่นที่ import แม็ปเข้ารหัสนี้ (EA/pcs → PC) · กฎ `utils/uom.js` */}
      {mainTab === 'uom' && (
        <SimpleMasterPanel client={supabaseDR} table="uom_units" keyCol="code" canManage={canEdit}
          onBeforeDelete={masterDeleteGuard(supabaseDR, 'uom_units')}
          stampCol="updated_by_name" stampName={fullName} onChanged={invalidateUomUnits}
          title={tr('ทะเบียนหน่วยนับ (UOM)')}
          help={tr('ใช้กับช่องหน่วยใน Material Master · นำเข้า BOM จาก SAP · ใบเบิกวัสดุ — คอลัมน์ปลายทางเก็บรหัสนี้เป็น text · สะกดอื่น (เช่น EA, PCS ของ PC) ถูกแม็ปเข้ารหัสหลักตอนบันทึก/นำเข้า')}
          /* รหัสกรอกเอง (PC/KG…) — DB บังคับตัวพิมพ์ใหญ่ไม่มีช่องว่าง (CHECK uom_units_code_upper) */
          fields={[
            { key: 'name', label: tr("ชื่อหน่วย"), required: true },
            { key: 'aliases', label: tr("สะกดอื่นที่แม็ปเข้ารหัสนี้"), type: 'tags', placeholder: tr("คั่นด้วย , เช่น EA, PCS") },
            { key: 'note', label: tr("หมายเหตุ") },
          ]} />
      )}
      {mainTab === 'export' && <ExportPanel />}

      {/* ════ CSV Preview / Duplicate Detection Modal ════ */}
      {csvPreview && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)', width: 'min(600px,100%)', maxHeight: '80vh', display: 'flex', flexDirection: 'column' }}>
            {/* header */}
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)', fontFamily: 'var(--font-display)', marginBottom: 8 }}>
                {tr("ตรวจสอบข้อมูลก่อนนำเข้า")}
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--r-pill)', background: 'var(--green-dim)', color: 'var(--green)' }}>
                  ✅ {tr("ใหม่")} {csvPreview.newRows.length} {tr("รายการ")}
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--r-pill)', background: 'var(--amber-dim)', color: 'var(--amber)' }}>
                  ⚠️ {tr("ซ้ำ")} {csvPreview.dupRows.length} {tr("รายการ")}
                </span>
                <span style={{ fontSize: 12, fontWeight: 700, padding: '3px 10px', borderRadius: 'var(--r-pill)', background: 'var(--red-dim)', color: 'var(--red)' }}>
                  ❌ {tr("ไม่สมบูรณ์")} {csvPreview.invalidRows.length} {tr("รายการ")}
                </span>
              </div>
            </div>

            {/* overwrite toggle */}
            {csvPreview.dupRows.length > 0 && (
              <div style={{ padding: '10px 20px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                  <input type="checkbox" checked={csvPreview.overwriteAll}
                    onChange={e => setCsvPreview(p => ({ ...p, overwriteAll: e.target.checked }))} />
                  <span style={{ color: 'var(--text)', fontWeight: 600 }}>{tr('เขียนทับรายการซ้ำทั้งหมด')}</span>
                  <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('(ถ้าปิด จะข้ามรายการซ้ำ เว้นแต่เลือกแต่ละรายการด้านล่าง)')}</span>
                </label>
              </div>
            )}

            {/* scrollable body */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 20px', display: 'flex', flexDirection: 'column', gap: 8 }}>
              {/* new rows */}
              {csvPreview.newRows.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--green)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tr('ใหม่ — จะ INSERT')}</div>
                  {csvPreview.newRows.map((r, i) => (
                    <div key={i} style={{ padding: '8px 12px', borderRadius: 'var(--r-md)', background: 'var(--green-dim)', border: '1px solid var(--green-line)', marginBottom: 4, fontSize: 12, display: 'flex', flexWrap: 'wrap', gap: 6, wordBreak: 'break-word', overflowWrap: 'anywhere' }}>
                      {/* ลำดับ ชื่องาน → MAT (UI §6.21) */}
                      <span style={{ color: 'var(--text)', fontWeight: 700 }}>{r.name || r.part_name}</span>
                      <span style={{ fontFamily: 'monospace', color: 'var(--blue)', flexShrink: 0 }}>MAT {r.mat_no}</span>
                    </div>
                  ))}
                </div>
              )}
              {/* dup rows */}
              {csvPreview.dupRows.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--amber)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tr('ซ้ำ — จะ UPDATE ถ้าเลือก')}</div>
                  {csvPreview.dupRows.map((d, i) => (
                    <div key={i} style={{ display: 'grid', gridTemplateColumns: '20px 1fr', columnGap: 8, width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 'var(--r-md)', background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', marginBottom: 6 }}>
                      <input type="checkbox" checked={d.include}
                        onChange={e => setCsvPreview(p => ({ ...p, dupRows: p.dupRows.map((x, xi) => xi === i ? { ...x, include: e.target.checked } : x) }))}
                        style={{ marginTop: 2, cursor: 'pointer' }} />
                      <div style={{ width: '100%', overflow: 'hidden' }}>
                        <div style={{ fontSize: 12, marginBottom: 4 }}>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--blue)' }}>{d.row.mat_no}</span>
                        </div>
                        <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.6, wordBreak: 'break-word' }}>
                          <div>{tr('ปัจจุบัน:')} <span style={{ color: 'var(--text2)' }}>{d.existing?.name || d.existing?.part_name || '—'}</span></div>
                          <div>{tr('ใหม่:')} <span style={{ color: 'var(--amber)' }}>{d.row.name || d.row.part_name}</span></div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {/* invalid rows */}
              {csvPreview.invalidRows.length > 0 && (
                <div>
                  <div style={{ fontSize: 11, fontWeight: 800, color: 'var(--red)', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.05em' }}>{tr('ไม่สมบูรณ์ — จะถูกข้าม')}</div>
                  {csvPreview.invalidRows.map((r, i) => (
                    <div key={i} style={{ padding: '8px 12px', borderRadius: 'var(--r-md)', background: 'var(--red-dim)', border: '1px solid var(--red-dim)', marginBottom: 4, fontSize: 12, color: 'var(--muted)' }}>
                      {r.mat_no || tr("(ไม่มี mat_no)")} — {r.name || r.part_name || tr("(ไม่มีชื่อ)")}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* footer */}
            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border)', flexShrink: 0, display: 'flex', justifyContent: 'flex-end', gap: 10 }}>
              <button onClick={() => setCsvPreview(null)} style={btnSecondary}>{tr('ยกเลิก')}</button>
              <button onClick={confirmCsvImport} style={btnPrimary}>
                {(() => {
                  const selectedDups = csvPreview.dupRows.filter(d => csvPreview.overwriteAll || d.include).length;
                  const total = csvPreview.newRows.length + selectedDups;
                  return `${tr("นำเข้า")} ${total} ${tr("รายการ")}`;
                })()}
              </button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
