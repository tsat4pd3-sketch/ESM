import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import SortTable from '../components/SortTable';
import { Link, useSearchParams } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { UserContext } from '../App';
import Page from '../components/Page';
import PageHeader from '../components/PageHeader';
import FilterBar from '../components/FilterBar';
import SectionScopeSelect from '../components/SectionScopeSelect';
import SearchInput from '../components/SearchInput';
import { toast } from '../components/Toast';
import useTabParam from '../utils/useTabParam';
import useIsMobile from '../utils/useIsMobile';
import useProductionLines from '../utils/useProductionLines';
import { can } from '../utils/permissions';
import { canWriteUnit, writeBlockText } from '../utils/writeScope';
import { checkWrite, checkWriteRows } from '../utils/dbWrite';
import { askConfirm } from '../utils/askConfirm';
import { notifyEvent } from '../utils/notifyEvent';
import { acceptImageFile } from '../utils/acceptImageFile';
import { compressScreenshotImage } from '../utils/layoutImage';
import { uploadOpts } from '../utils/storageUpload';
import { toneVar, tint } from '../utils/statusTone';
import { loadDocForms } from '../utils/docForms';
import { dateLocale, tr } from '../utils/i18n';
import { WI_STATUS, wiEditable, normalizeSteps, blankStep, newKey, totalMinutes, fmtMin, symText, submitProblems, unplacedMarks, wiSignRows } from '../utils/wiDoc';
import { printWi } from '../lib/wiPrint';
import tsLogo from '../assets/TS logo.png';
import Icon from '../components/Icon';
import BusyButton from '../components/BusyButton';
import ReorderButtons from '../components/ReorderButtons';
import { DeleteButton } from '../components/IconButton';

/* ══ 📘 WI การใช้โปรแกรม (`/wi-builder` · 2026-12-01 · คำสั่ง user) ═══════════════════════════════════════
   ต้นแบบ = ใบ WORK INSTRUCTION "ขั้นตอนการบันทึก Check PM เครื่องจักรผ่าน Application ESM" (Hydroform)
   3 แท็บ: ทะเบียน WI · แก้ไข (ขั้นตอน + รูปหน้าจอ + กรอบแดง n.k + แถวตาราง) · ตัวอย่างใบ/พิมพ์
   · กฎกลาง (ขั้นตอน/เวลา/S-Q/ช่องเซ็น) = `utils/wiDoc.js` · ใบพิมพ์ = `lib/wiPrint.js` (ทะเบียน /doc-forms `wi_program`)
   · ✍️ ช่องเซ็น = e-Workflow ใบงานระบบ `wi_doc` (record): ผู้จัดทำ = คนกดส่ง → ผู้ตรวจสอบ → ผู้อนุมัติ
     (ค่าเริ่มต้น = หัวหน้าตามผังองค์กร 1/2 ชั้น · ปรับที่ /workflow-designer) · กดเซ็นที่ /workflows
   · 🔒 แก้ได้เฉพาะร่าง/ตีกลับ — ด่านจริงอยู่ที่ trigger `wi_documents_guard` (จอแค่ซ่อนปุ่ม + บอกเหตุผล)
   · บันทึกแบบกันชน: `.eq('updated_at', เดิม)` นับแถว 0 = มีคนแก้ก่อน (ไม่ทับงานคนอื่นเงียบๆ)
   · รูปไม่ถูกลบจาก storage โดยตั้งใจ (Rev เก่าที่อนุมัติแล้วอ้างรูปเดิม) — ไม่มี policy DELETE ของ bucket
   ═══════════════════════════════════════════════════════════════════════════════════════════════ */

const TABS = [
  { key: 'list', label: 'ทะเบียน WI' },
  { key: 'edit', label: 'แก้ไขขั้นตอน' },
  { key: 'preview', label: 'ตัวอย่างใบ / พิมพ์' },
];
const LIST_COLS = 'id, title, wi_code, rev, section, unit, status, created_by, created_by_name, updated_at, approved_at, prev_id';
const BUCKET = 'wi-images';

const inp = { width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)', fontSize: 13 };
const btn = { padding: '6px 12px', borderRadius: 8, fontSize: 12, fontWeight: 700, background: 'var(--bg2)', color: 'var(--text)', border: '1px solid var(--border2)', cursor: 'pointer' };
const btnPrimary = { ...btn, background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none', fontSize: 13, padding: '8px 16px' };
const lbl = { fontSize: 12, color: 'var(--muted)', fontWeight: 700, marginBottom: 4 };
const card = { border: '1px solid var(--border)', borderRadius: 'var(--r-lg, 12px)', background: 'var(--card-surf, var(--card))', padding: 14 };
const fmtTs = (ts) => (ts
  ? new Date(ts).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', year: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false })
  : '—');

function StatusChip({ status }) {
  const m = WI_STATUS[status];
  const c = toneVar(m?.tone || 'none');
  return (
    <span style={{
      display: 'inline-flex', alignItems: 'center', justifyContent: 'center', minWidth: 74,
      fontSize: 11.5, fontWeight: 700, padding: '2px 10px', borderRadius: 999,
      color: c, background: tint(c, 'dim'), border: `1px solid ${tint(c, 'line')}`, whiteSpace: 'nowrap',
    }}>
      {m?.label || status}
    </span>
  );
}

const codeChip = {
  display: 'inline-flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 6,
  border: '1px solid var(--border2)', background: 'var(--bg2)', color: 'var(--text)',
  fontFamily: 'var(--font-mono, monospace)', fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
};
const STATUS_FILTERS = [
  ['all', 'ทั้งหมด'],
  ['draft', 'ร่าง'],
  ['in_review', 'รอเซ็น'],
  ['approved', 'อนุมัติแล้ว'],
  ['rejected', 'ตีกลับ'],
];

function Notice({ tone = 'warn', children }) {
  const c = toneVar(tone);
  return <div style={{ border: `1px solid ${c}`, borderLeft: `4px solid ${c}`, borderRadius: 8, padding: '8px 12px', fontSize: 13, color: 'var(--text)', background: 'var(--card)' }}>{children}</div>;
}

/* ── วงกลมเลขขั้น ── */
const StepNo = ({ n, size = 30 }) => (
  <span style={{ width: size, height: size, borderRadius: '50%', flex: '0 0 auto', display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
    background: 'var(--amber)', color: 'var(--accent-ink)', fontWeight: 900, fontSize: Math.max(12, size * 0.5), border: '2px solid var(--text)' }}>{n}</span>
);

/* ── รูป + กรอบแดง · `editable` = ลากบนรูปเพื่อวาดกรอบใหม่ ── */
function ShotWithMarks({ step: s, no, editable, onAddBox, height }) {
  const ref = useRef(null);
  const [draft, setDraft] = useState(null);
  const pct = (e) => {
    const r = ref.current.getBoundingClientRect();
    return { x: Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100)), y: Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100)) };
  };
  const down = (e) => { if (!editable) return; e.preventDefault(); ref.current.setPointerCapture?.(e.pointerId); const p = pct(e); setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y }); };
  const move = (e) => { if (draft) { const p = pct(e); setDraft(d => ({ ...d, x1: p.x, y1: p.y })); } };
  const up = () => {
    if (!draft) return;
    const box = { x: Math.min(draft.x0, draft.x1), y: Math.min(draft.y0, draft.y1), w: Math.abs(draft.x1 - draft.x0), h: Math.abs(draft.y1 - draft.y0) };
    setDraft(null);
    if (box.w > 2 && box.h > 2) onAddBox(box);   // กดจิ้มเฉยๆ ไม่นับ (กันกรอบจิ๋วโดยไม่ตั้งใจ)
  };
  return (
    <div ref={ref} onPointerDown={down} onPointerMove={move} onPointerUp={up}
      style={{ position: 'relative', display: 'inline-block', lineHeight: 0, cursor: editable ? 'crosshair' : 'default', touchAction: editable ? 'none' : 'auto', userSelect: 'none' }}>
      <img src={s.image} alt="" draggable={false} style={{ height, maxWidth: '100%', borderRadius: 6, display: 'block' }} />
      {s.marks.map((m, i) => m.box && (
        <div key={m.key} style={{ position: 'absolute', left: `${m.box.x}%`, top: `${m.box.y}%`, width: `${m.box.w}%`, height: `${m.box.h}%`, border: '3px solid var(--red)', borderRadius: 4, pointerEvents: 'none' }}>
          <span style={{ position: 'absolute', right: -6, bottom: -14, lineHeight: 1.2, padding: '1px 6px', borderRadius: 6, background: 'var(--card)', border: '2px solid var(--red)', color: 'var(--text)', fontWeight: 900, fontSize: 12 }}>{no}.{i + 1}</span>
        </div>
      ))}
      {draft && <div style={{ position: 'absolute', left: `${Math.min(draft.x0, draft.x1)}%`, top: `${Math.min(draft.y0, draft.y1)}%`, width: `${Math.abs(draft.x1 - draft.x0)}%`, height: `${Math.abs(draft.y1 - draft.y0)}%`, border: '2px dashed var(--red)', pointerEvents: 'none' }} />}
    </div>
  );
}

/* ═════════════════ การ์ดแก้ 1 ขั้นตอน ═════════════════ */
function StepEditor({ s, no, total, ro, uploading, isMobile, onChange, onMove, onDelete, onPickImage }) {
  const set = (patch) => onChange({ ...s, ...patch });
  const setMark = (i, patch) => set({ marks: s.marks.map((m, k) => (k === i ? { ...m, ...patch } : m)) });
  /* วาดกรอบใหม่ = ผูกกับหัวข้อย่อยตัวแรกที่ยังไม่มีกรอบ · ไม่มีเหลือ = เพิ่มหัวข้อย่อยใหม่ */
  const addBox = (box) => {
    const i = s.marks.findIndex(m => !m.box);
    if (i >= 0) setMark(i, { box }); else set({ marks: [...s.marks, { key: newKey(), text: '', box }] });
  };
  return (
    <div style={{ ...card, display: 'grid', gap: 12 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <StepNo n={no} />
        <input style={{ ...inp, fontWeight: 700 }} value={s.head} disabled={ro} placeholder={tr('หัวข้อขั้นตอน (ข้อความในกล่องภาพ)')} onChange={e => set({ head: e.target.value })} />
        {/* ↕️ ของกลาง (UI §6.62) — แก้ในร่างเอกสาร (กดบันทึกทีหลัง) ⇒ ไม่ต้องล็อก */}
        {!ro && <span className="row-actions">
          <ReorderButtons index={no - 1} total={total} label={s.head || `${tr('ขั้นตอน')} ${no}`} onMove={onMove} />
          <DeleteButton onClick={onDelete} title={tr("ลบขั้นตอน")} />
        </span>}
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'minmax(220px, 300px) 1fr', gap: 14, alignItems: 'start' }}>
        <div>
          <div style={lbl}>{tr("รูปหน้าจอ")} {s.image && !ro ? tr("· ลากบนรูปเพื่อวาดกรอบแดง") : ''}</div>
          {s.image
            ? <ShotWithMarks step={s} no={no} editable={!ro} height={360} onAddBox={addBox} />
            : <button type="button" style={{ ...btn, width: '100%', height: 160, borderStyle: 'dashed', color: 'var(--muted)' }} disabled={ro || uploading} onClick={onPickImage}>
                {uploading ? tr("กำลังอัปโหลด…") : ro ? tr("ไม่มีรูป") : <><Icon glyph="📷" size="1em" /> {tr("เพิ่มรูปหน้าจอ")}</>}</button>}
          {s.image && !ro && (
            <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
              <button type="button" style={btn} disabled={uploading} onClick={onPickImage}>{uploading ? tr("กำลังอัปโหลด…") : tr("เปลี่ยนรูป")}</button>
              <button type="button" style={btn} onClick={() => set({ image: null, marks: s.marks.map(m => ({ ...m, box: null })) })}>{tr("เอารูปออก")}</button>
            </div>
          )}
        </div>
        <div style={{ display: 'grid', gap: 12 }}>
          <div>
            <div style={lbl}>{tr("หัวข้อย่อย (เลขกรอบแดงบนรูป)")}</div>
            <div style={{ display: 'grid', gap: 6 }}>
              {s.marks.map((m, i) => (
                <div key={m.key} style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span style={{ minWidth: 38, textAlign: 'center', fontWeight: 900, fontSize: 12, padding: '3px 0', borderRadius: 6, border: '2px solid var(--red)', color: 'var(--text)' }}>{no}.{i + 1}</span>
                  <input style={inp} value={m.text} disabled={ro} placeholder={tr('คำอธิบายของกรอบนี้')} onChange={e => setMark(i, { text: e.target.value })} />
                  {s.image && <span style={{ fontSize: 11, color: m.box ? 'var(--green)' : 'var(--muted)', whiteSpace: 'nowrap' }}>{m.box ? tr("● มีกรอบ") : tr("○ ยังไม่วาด")}</span>}
                  {!ro && m.box && <button type="button" style={btn} onClick={() => setMark(i, { box: null })} data-tip={tr("ลบกรอบ (เก็บข้อความไว้)")} aria-label={tr("ลบกรอบ (เก็บข้อความไว้)")}>{tr("ลบกรอบ")}</button>}
                  {!ro && <button type="button" style={{ ...btn, color: 'var(--red)' }} onClick={() => set({ marks: s.marks.filter((_, k) => k !== i) })} data-tip={tr("ลบหัวข้อย่อย")} aria-label={tr("ลบหัวข้อย่อย")}>✕</button>}
                </div>
              ))}
              {!ro && <button type="button" style={{ ...btn, justifySelf: 'start' }} onClick={() => set({ marks: [...s.marks, { key: newKey(), text: '', box: null }] })}>{tr("+ หัวข้อย่อย")}</button>}
            </div>
          </div>
          <div>
            <div style={lbl}>{tr("แถวในตาราง \"ขั้นตอนการปฏิบัติงาน\"")}</div>
            <textarea style={{ ...inp, minHeight: 54, resize: 'vertical' }} value={s.detail} disabled={ro} onChange={e => set({ detail: e.target.value })} />
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '110px 1fr auto', gap: 10, alignItems: 'end' }}>
            <div>
              <div style={lbl}>{tr("เวลา (นาที)")}</div>
              <input style={inp} type="number" step="0.05" min="0" value={s.minutes} disabled={ro} onChange={e => set({ minutes: e.target.value })} />
            </div>
            <div>
              <div style={lbl}>{tr("จุดสำคัญในการปฏิบัติงาน")}</div>
              <input style={inp} value={s.keyPoint} disabled={ro} onChange={e => set({ keyPoint: e.target.value })} />
            </div>
            <div style={{ display: 'flex', gap: 10, paddingBottom: 6, fontSize: 13 }}>
              <label><input type="checkbox" checked={s.S} disabled={ro} onChange={e => set({ S: e.target.checked })} /> S</label>
              <label><input type="checkbox" checked={s.Q} disabled={ro} onChange={e => set({ Q: e.target.checked })} /> Q</label>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ═════════════════ ตัวอย่างใบบนจอ (ใบพิมพ์จริง = lib/wiPrint.js) ═════════════════ */
const cell = { border: '1px solid var(--border2)', padding: '4px 8px', fontSize: 12, verticalAlign: 'top' };

function WiSheet({ doc, signRows }) {
  const unit = doc.unit || doc.section || '—';
  return (
    <div style={{ border: '2px solid var(--text)', borderRadius: 4, background: 'var(--card)', color: 'var(--text)' }}>
      <div style={{ display: 'grid', gridTemplateColumns: '90px 1fr 150px repeat(3, 110px)', borderBottom: '2px solid var(--text)' }}>
        <div style={{ ...cell, display: 'flex', alignItems: 'center', justifyContent: 'center' }}><img src={tsLogo} alt="" style={{ height: 44 }} /></div>
        <div style={{ ...cell, textAlign: 'center' }}>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 2 }}>WORK INSTRUCTION</div>
          <div style={{ fontSize: 13, marginTop: 2 }}>{tr("ชื่อ:")} {doc.title || '—'}</div>
        </div>
        <div style={{ ...cell, fontSize: 12, lineHeight: 1.6 }}>{tr("หน่วยงาน:")} {unit}<br />{tr("เลขที่:")} {doc.wi_code || '—'}<br />Rev.{doc.rev}</div>
        {signRows.map((r) => (
          <div key={r.label} style={{ ...cell, padding: 0, display: 'grid', gridTemplateRows: 'auto 1fr auto' }}>
            <div style={{ textAlign: 'center', fontWeight: 700, borderBottom: '1px solid var(--border2)', padding: 3 }}>{r.label}</div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: 34 }}>
              {r.sigUrl ? <img src={r.sigUrl} alt="" style={{ maxHeight: 30, maxWidth: '90%' }} /> : null}
            </div>
            <div style={{ textAlign: 'center', fontSize: 11, color: r.name ? 'var(--text)' : 'var(--muted)', borderTop: '1px dotted var(--border2)', padding: 2 }}>
              {r.name || tr("ยังไม่เซ็น")}{r.at ? ` · ${fmtTs(r.at)}` : ''}
            </div>
          </div>
        ))}
      </div>
      <div style={{ padding: '4px 10px', fontSize: 12, borderBottom: '2px solid var(--text)' }}><b>SAFETY SYMBOL</b> · S = SAFETY · Q = QUALITY</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', alignContent: 'start' }}>
        {doc.steps.map((s, i) => (
          <div key={s.key} style={{ border: '1px solid var(--border2)', padding: 8, display: 'grid', gap: 6, alignContent: 'start' }}>
            <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}><StepNo n={i + 1} size={26} /><div style={{ fontSize: 12, fontWeight: 700 }}>{s.head}</div></div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
              {s.image
                ? <ShotWithMarks step={s} no={i + 1} height={190} />
                : <div style={{ width: 96, height: 170, flex: '0 0 auto', border: '1px dashed var(--border2)', borderRadius: 6, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, color: 'var(--muted)' }}>{tr("ไม่มีรูป")}</div>}
              <div style={{ display: 'grid', gap: 4, fontSize: 11 }}>{s.marks.map((m, k) => <div key={m.key}><b>{i + 1}.{k + 1}</b> {m.text}</div>)}</div>
            </div>
          </div>
        ))}
      </div>
      <table style={{ width: '100%', borderCollapse: 'collapse', borderTop: '2px solid var(--text)' }}>
        <thead><tr style={{ background: 'var(--green-dim)' }}>{[tr("ลำดับ"), tr("ขั้นตอนการปฏิบัติงาน"), tr("เวลา (นาที)"), tr("จุดสำคัญในการปฏิบัติงาน"), 'S/Q'].map(h => <th key={h} style={{ ...cell, fontWeight: 800 }}>{tr(h)}</th>)}</tr></thead>
        <tbody>
          {doc.steps.map((s, i) => (
            <tr key={s.key}>
              <td style={{ ...cell, textAlign: 'center', width: 50 }}>{i + 1}</td>
              <td style={cell}>{s.detail}</td>
              <td style={{ ...cell, textAlign: 'center', width: 80 }}>{fmtMin(s.minutes)}</td>
              <td style={{ ...cell, width: '28%' }}>{s.keyPoint}</td>
              <td style={{ ...cell, textAlign: 'center', width: 60 }}>{symText(s)}</td>
            </tr>
          ))}
          <tr>
            <td style={{ ...cell, textAlign: 'right', fontWeight: 800 }} colSpan={2}>Actual time</td>
            <td style={{ ...cell, textAlign: 'center', fontWeight: 800 }}>{fmtMin(totalMinutes(doc.steps))} {tr("นาที")}</td>
            <td style={cell} colSpan={2} />
          </tr>
        </tbody>
      </table>
    </div>
  );
}

/* ═════════════════ หน้า ═════════════════ */
export default function WiBuilder() {
  const { role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits } = useContext(UserContext);
  const ctx = useMemo(() => ({ role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx, writeUnits }),
    [role, homeSection, mySections, allUnits, respCostCenters, scopeIdx, writeUnits]);
  const canEditPerm = can('wi', 'edit', role);
  const lines = useProductionLines();
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), 'list');
  const isMobile = useIsMobile();
  const [sp, setSp] = useSearchParams();
  const docId = sp.get('id') || '';   // ?id= — ลิงก์จากใบงาน /workflows เปิดตรงได้
  const [me, setMe] = useState(null);
  const [list, setList] = useState(null);        // null = กำลังโหลด
  const [listErr, setListErr] = useState('');
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [selectedId, setSelectedId] = useState(null);
  const [doc, setDoc] = useState(null);          // แถวที่เปิด (steps ผ่าน normalize แล้ว)
  const [docErr, setDocErr] = useState('');
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploadingKey, setUploadingKey] = useState(null);
  const [sign, setSign] = useState({ rows: wiSignRows(null, []), docNo: null, status: null, blocked: null, error: '' });
  const [tick, setTick] = useState(0);
  const fileRef = useRef(null);
  const pickFor = useRef(null);

  useEffect(() => { supabase.auth.getUser().then(({ data }) => setMe(data?.user?.id || null)); loadDocForms(); }, []);

  /* ทะเบียน — เฉพาะคอลัมน์ที่ใช้ (ไม่ดึง steps ทั้งก้อน) */
  useEffect(() => {
    let alive = true;
    supabase.from('wi_documents').select(LIST_COLS).order('updated_at', { ascending: false }).limit(500).then(({ data, error }) => {
      if (!alive) return;
      if (error) { setListErr(`โหลดทะเบียน WI ไม่สำเร็จ: ${error.message}`); setList([]); return; }
      setListErr(''); setList(data || []);
    });
    return () => { alive = false; };
  }, [tick]);

  /* ใบที่เปิด + สายเซ็น */
  useEffect(() => {
    let alive = true;
    if (!docId) { setDoc(null); setDocErr(''); return undefined; }
    (async () => {
      const r = await supabase.from('wi_documents').select('*').eq('id', docId).maybeSingle();
      if (!alive) return;
      if (r.error || !r.data) { setDocErr(r.error ? `โหลด WI ไม่สำเร็จ: ${r.error.message}` : 'ไม่พบ WI นี้ (อาจถูกลบไปแล้ว)'); setDoc(null); return; }
      setDocErr(''); setDirty(false);
      const d = { ...r.data, steps: normalizeSteps(r.data.steps) };
      setDoc(d);
      if (!d.wf_instance_id) { setSign({ rows: wiSignRows(null, []), docNo: null, status: null, blocked: null, error: '' }); return; }
      const i = await supabase.from('wf_instances').select('id, doc_no, status, blocked_reason, version_id, wf_actions(action, step_index, actor_id, actor_name, acted_at)').eq('id', d.wf_instance_id).maybeSingle();
      const v = i.data ? await supabase.from('wf_versions').select('flow_schema').eq('id', i.data.version_id).maybeSingle() : null;
      if (!alive) return;
      const err = i.error?.message || v?.error?.message || (!i.data ? 'ไม่พบใบงานเซ็น' : '');
      if (err) { setSign({ rows: wiSignRows(null, []), docNo: null, status: null, blocked: null, error: err }); return; }
      const rows = wiSignRows(v.data?.flow_schema, i.data.wf_actions || []);
      const ids = [...new Set(rows.map(x => x.actorId).filter(Boolean))];
      let sig = {};
      if (ids.length) {
        const p = await supabase.from('profiles').select('id, signature_url').in('id', ids);
        if (!alive) return;
        if (!p.error) sig = Object.fromEntries((p.data || []).map(x => [x.id, x.signature_url || null]));
      }
      setSign({ rows: rows.map(x => ({ ...x, sigUrl: x.actorId ? sig[x.actorId] || null : null })), docNo: i.data.doc_no, status: i.data.status, blocked: i.data.blocked_reason, error: '' });
    })();
    return () => { alive = false; };
  }, [docId, tick]);

  const scope = doc ? canWriteUnit(ctx, doc.section) : { ok: false };
  const isOwner = !!doc && !!me && doc.created_by === me;
  const canEditDoc = !!doc && canEditPerm && wiEditable(doc.status) && (isOwner || scope.ok);
  const ro = !canEditDoc;
  const roReason = !doc ? '' : !canEditPerm ? 'บัญชีนี้ไม่มีสิทธิ์สร้าง/แก้ WI (wi:edit) — ดูอย่างเดียว'
    : !wiEditable(doc.status) ? (doc.status === 'approved' ? 'ฉบับนี้อนุมัติแล้ว — แก้ไม่ได้ ถ้าต้องปรับให้กด "ออก Rev ใหม่"' : 'อยู่ระหว่างเซ็น — แก้ไม่ได้จนกว่าจะได้ผล (ตีกลับ = แก้ได้)')
    : !(isOwner || scope.ok) ? writeBlockText(scope, { what: 'WI นี้', unit: doc.section }) : '';

  const patchDoc = (patch) => { setDoc(d => ({ ...d, ...patch })); setDirty(true); };
  const setStep = (key, next) => patchDoc({ steps: doc.steps.map(s => (s.key === key ? next : s)) });
  const moveStep = (i, d) => { const a = [...doc.steps]; [a[i], a[i + d]] = [a[i + d], a[i]]; patchDoc({ steps: a }); };

  const openDoc = (id, t = 'edit') => { const n = new URLSearchParams(sp); n.set('id', id); if (t === 'list') n.delete('tab'); else n.set('tab', t); setSp(n); };

  const createNew = async () => {
    setBusy(true);
    const res = await supabase.from('wi_documents').insert({ title: 'WI ใหม่ (แก้ชื่อเรื่อง)', section: homeSection || null, steps: [blankStep()], created_by: me }).select('id').single();
    setBusy(false);
    if (!checkWrite(res, tr("สร้าง WI"))) return;
    setTick(x => x + 1); openDoc(res.data.id);
  };

  const save = useCallback(async ({ quiet = false } = {}) => {
    if (!doc || ro) return null;
    setBusy(true);
    const steps = normalizeSteps(doc.steps).map(s => ({ ...s, minutes: Number(s.minutes) || 0 }));
    const res = await supabase.from('wi_documents')
      .update({ title: doc.title, wi_code: doc.wi_code || null, section: doc.section || null, unit: doc.unit || null, steps })
      .eq('id', doc.id).eq('updated_at', doc.updated_at).select('id, updated_at');
    setBusy(false);
    if (!checkWriteRows(res, tr("บันทึก WI"))) {
      if (!res.error) toast.error(tr("มีคนแก้ WI นี้ก่อนคุณ — โหลดใหม่แล้วแก้อีกครั้ง (งานที่ยังไม่บันทึกจะหาย)"));
      return null;
    }
    setDoc(d => ({ ...d, updated_at: res.data[0].updated_at })); setDirty(false);
    if (!quiet) toast.success(tr("บันทึกแล้ว"));
    setTick(x => x + 1);
    return res.data[0].updated_at;
  }, [doc, ro]);

  const submit = async () => {
    const probs = submitProblems(doc);
    if (probs.length) { toast.error(`${tr("ยังส่งเซ็นไม่ได้:")} ${probs.slice(0, 3).join(' · ')}${probs.length > 3 ? ` ${tr("· และอีก")} ${probs.length - 3} ${tr("ข้อ")}` : ''}`); return; }
    const miss = unplacedMarks(doc.steps);
    if (!await askConfirm({ title: `${tr("ส่ง WI \"")}${doc.title}" Rev.${doc.rev} ${tr("ให้ตรวจสอบ/อนุมัติ")}`,
      message: `${tr("ในนามผู้จัดทำ: คุณ · ส่งแล้วแก้ไม่ได้จนกว่าจะได้ผล")}${miss.length ? `\n${tr("⚠ หัวข้อย่อยที่มีรูปแต่ยังไม่วาดกรอบ:")} ${miss.join(', ')}` : ''}`, okLabel: tr("ส่งเซ็น") })) return;
    const upd = dirty ? await save({ quiet: true }) : doc.updated_at;
    if (!upd) return;
    setBusy(true);
    const res = await supabase.rpc('wi_submit', { p_id: doc.id, p_expected_updated: upd });
    setBusy(false);
    if (!checkWrite(res, tr("ส่งเซ็น WI"))) { setTick(x => x + 1); return; }
    for (const n of res.data?.notify || []) {
      const users = (n.users || []).filter(Boolean);
      if (users.length) notifyEvent({ event: n.event, lines: [n.text], extra_user_ids: users.slice(0, 20), ref_table: 'wf_instances', ref_id: res.data.id });
    }
    if (res.data?.blocked) toast.error(`${tr("ส่งแล้ว (")}${res.data.doc_no}${tr(") แต่หาผู้เซ็นไม่ได้:")} ${res.data.blocked}`);
    else toast.success(`${tr("ส่งเซ็นแล้ว — ใบงาน")} ${res.data?.doc_no}`);
    setTick(x => x + 1);
  };

  const newRev = async () => {
    if (!await askConfirm({ title: `${tr("ออก Rev.")}${doc.rev + 1} ${tr("ของ \"")}${doc.title}"`, message: tr("คัดลอกฉบับที่อนุมัติแล้วเป็นร่างใหม่ให้แก้ · ฉบับเดิมยังอยู่ในทะเบียน"), okLabel: tr("ออก Rev ใหม่") })) return;
    setBusy(true);
    const res = await supabase.from('wi_documents').insert({ title: doc.title, wi_code: doc.wi_code, rev: doc.rev + 1, prev_id: doc.id, section: doc.section, unit: doc.unit, steps: doc.steps, created_by: me }).select('id').single();
    setBusy(false);
    if (!checkWrite(res, tr("ออก Rev ใหม่"))) return;
    toast.success(`${tr("สร้าง Rev.")}${doc.rev + 1} ${tr("(ร่าง) แล้ว")}`);
    setTick(x => x + 1); openDoc(res.data.id);
  };

  const removeDraft = async () => {
    if (!await askConfirm({ title: `${tr("ลบร่าง WI \"")}${doc.title}"`, message: tr("ลบได้เฉพาะร่างที่ยังไม่เคยส่งเซ็น · ลบแล้วกู้คืนไม่ได้"), okLabel: tr("ลบ") })) return;
    setBusy(true);
    const res = await supabase.from('wi_documents').delete().eq('id', doc.id).select('id');
    setBusy(false);
    if (!checkWriteRows(res, tr("ลบร่าง WI"))) return;
    toast.success(tr("ลบร่างแล้ว"));
    const n = new URLSearchParams(sp); n.delete('id'); n.delete('tab'); setSp(n); setTick(x => x + 1);
  };

  const onFile = async (e) => {
    const picked = e.target.files?.[0];
    e.target.value = '';
    const f = await acceptImageFile(picked);
    const key = pickFor.current;
    if (!f || !key) return;
    setUploadingKey(key);
    try {
      const { blob, ext } = await compressScreenshotImage(f);   // สกรีนช็อต: ≤1920px/0.5MB · ตัวหนังสือยังอ่านออก
      const path = `${crypto.randomUUID()}.${ext}`;
      const up = await supabase.storage.from(BUCKET).upload(path, blob, uploadOpts({ contentType: blob.type || `image/${ext}` }));
      if (up.error) { toast.error(`${tr("อัปโหลดรูปไม่สำเร็จ:")} ${up.error.message}`); return; }
      const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      setDoc(d => ({ ...d, steps: d.steps.map(s => (s.key === key ? { ...s, image: url, marks: s.marks.map(m => ({ ...m, box: null })) } : s)) }));
      setDirty(true);
    } catch (err) {
      toast.error(`${tr("ย่อรูปไม่สำเร็จ:")} ${err?.message || err} ${tr("— ลองเลือกรูปใหม่")}`);
    } finally { setUploadingKey(null); }
  };

  const doPrint = async () => {
    if (dirty) { toast.error(tr("มีการแก้ที่ยังไม่บันทึก — บันทึกก่อนพิมพ์")); return; }
    const ok = await printWi(doc, sign.error ? { error: sign.error } : { rows: sign.rows, docNo: sign.docNo, status: sign.status });
    if (!ok) toast.error(tr("เบราว์เซอร์บล็อกหน้าต่างพิมพ์ — อนุญาต pop-up ของเว็บนี้แล้วลองใหม่"));
  };

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (list || []).filter(r => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      return !t || [r.title, r.wi_code, r.section, r.unit, r.created_by_name].some(v => String(v || '').toLowerCase().includes(t));
    });
  }, [list, q, statusFilter]);
  const selectedRow = useMemo(() => (list || []).find(r => r.id === selectedId) || null, [list, selectedId]);

  const needDoc = tab !== 'list';
  /* 25/12 (UI §6.74): เพิ่ม/แก้ไข = ปุ่มมาตรฐานบน Tool Bar · ใบที่ส่งเซ็นแล้วแก้ไม่ได้ ⇒ ปุ่ม "เปิดดู" แยก */
  const canOpenEdit = !!selectedRow && wiEditable(selectedRow.status);
  const listTools = tab !== 'list' ? [] : [
    canEditPerm && { key: 'add', label: tr('เพิ่ม'), disabled: busy || !me, onClick: createNew },
    { key: 'edit', disabled: !canOpenEdit, onClick: () => openDoc(selectedRow.id, 'edit') },
    selectedRow && !canOpenEdit && { key: 'view', glyph: '👁️', label: tr('เปิดดู'), onClick: () => openDoc(selectedRow.id, 'preview') },
  ].filter(Boolean);
  const actions = !needDoc || !doc ? null : (
    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
      {needDoc && doc && !ro && <BusyButton bare type="button" style={dirty ? btnPrimary : btn} disabled={busy || !dirty} onClick={() => save()}>{dirty ? <><Icon glyph="💾" size="1em" /> {tr("บันทึก")}</> : tr("บันทึกแล้ว")}</BusyButton>}
      {needDoc && doc && !ro && <BusyButton bare type="button" style={btnPrimary} disabled={busy} onClick={submit}>{<><Icon glyph="✍️" size="1em" /> {tr('ส่งเซ็น')}</>}</BusyButton>}
      {needDoc && doc && doc.status === 'approved' && canEditPerm && <BusyButton bare type="button" style={btn} disabled={busy} onClick={newRev}>{tr('ออก Rev ใหม่')}</BusyButton>}
      {needDoc && doc && <button type="button" style={btn} disabled={busy} onClick={doPrint}>{<><Icon glyph="🖨️" size="1em" /> {tr('พิมพ์')}</>}</button>}
      {needDoc && doc && !ro && doc.status === 'draft' && !doc.wf_instance_id && <BusyButton bare type="button" style={{ ...btn, color: 'var(--red)' }} disabled={busy} onClick={removeDraft}>{tr('ลบร่าง')}</BusyButton>}
    </div>
  );

  return (
    <Page>
      <PageHeader icon="📘" title={tr("WI การใช้โปรแกรม")}
        tabs={TABS} tab={tab} onTab={setTab} actions={actions}
        tools={[{ key: 'refresh', label: tr('รีเฟรช'), onClick: () => setTick(x => x + 1) }, ...listTools]} />

      <input ref={fileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={onFile} />

      {tab === 'list' && (
        <div style={{ display: 'grid', gap: 10, alignContent: 'start' }}>
          <FilterBar>
            <SearchInput value={q} onChange={setQ} placeholder={tr('ค้นหาชื่อเรื่อง / เลขที่ / หน่วยงาน / ผู้จัดทำ')} />
            <span className="spacer" />
            <div style={{ display: 'inline-flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
              {STATUS_FILTERS.map(([k, label]) => {
                const active = statusFilter === k;
                return (
                  <button key={k} type="button" onClick={() => setStatusFilter(k)} style={{
                    padding: '4px 11px', borderRadius: 6, fontSize: 12, fontWeight: active ? 700 : 600, cursor: 'pointer',
                    border: active ? '1px solid var(--accent)' : '1px solid transparent',
                    background: active ? 'var(--accent)' : 'transparent',
                    color: active ? 'var(--accent-ink)' : 'var(--text2)',
                  }}>{tr(label)}</button>
                );
              })}
            </div>
          </FilterBar>
          {listErr && <Notice tone="bad">{listErr}</Notice>}
          {list === null ? <div style={{ fontSize: 13, color: 'var(--muted)', padding: '12px 2px' }}>{tr("กำลังโหลด…")}</div>
            : (
              <div style={{ ...card, padding: 0, overflow: 'hidden' }}>
                <div style={{ overflowX: 'auto' }}>
                  <SortTable className="m-cards" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                    <thead>
                      <tr style={{ background: 'var(--core-head)' }}>
                        {[
                          [tr("เลขที่"), 'center'],
                          [tr("ชื่อเรื่อง"), 'left'],
                          ['Rev', 'center'],
                          [tr("หน่วยงาน"), 'center'],
                          [tr("ผู้จัดทำ"), 'left'],
                          [tr("แก้ล่าสุด"), 'center'],
                          [tr("สถานะ"), 'center'],
                        ].map(([h, align], idx, arr) => (
                          <th key={h} style={{
                            position: 'sticky', top: 0, zIndex: 2, background: 'var(--core-head)',
                            textAlign: align, padding: '9px 11px', fontSize: 12, fontWeight: 700, color: 'var(--text)',
                            whiteSpace: 'nowrap',
                            boxShadow: idx < arr.length - 1
                              ? 'inset 0 -1px 0 var(--core-head-line), inset -1px 0 0 var(--core-grid)'
                              : 'inset 0 -1px 0 var(--core-head-line)',
                          }}>{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {shown.length === 0 ? (
                        <tr>
                          <td colSpan={7} style={{ padding: '24px 14px', textAlign: 'center', fontSize: 13, color: 'var(--muted)' }}>
                            {list.length ? tr("ไม่พบรายการที่ตรงเงื่อนไข") : tr("ยังไม่มีข้อมูล")}
                          </td>
                        </tr>
                      ) : shown.map(r => {
                        const picked = selectedId === r.id;
                        return (
                          <tr key={r.id}
                            onClick={() => setSelectedId(r.id)}
                            onDoubleClick={() => openDoc(r.id, wiEditable(r.status) ? 'edit' : 'preview')}
                            style={{
                              cursor: 'pointer',
                              borderBottom: '1px solid var(--border)',
                              background: picked ? 'var(--core-pick)' : undefined,
                            }}>
                            <td style={{ padding: '9px 11px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>
                              {r.wi_code ? <span style={codeChip}>{r.wi_code}</span> : <span style={{ color: 'var(--muted)' }}>—</span>}
                            </td>
                            <td style={{ padding: '9px 11px', fontWeight: 600, color: 'var(--text)', boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>{r.title}</td>
                            <td style={{ padding: '9px 11px', textAlign: 'center', fontVariantNumeric: 'tabular-nums', color: 'var(--text2)', boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>{r.rev}</td>
                            <td style={{ padding: '9px 11px', textAlign: 'center', color: 'var(--text2)', boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>{r.unit || r.section || '—'}</td>
                            <td style={{ padding: '9px 11px', color: 'var(--text2)', boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>{r.created_by_name || '—'}</td>
                            <td style={{ padding: '9px 11px', textAlign: 'center', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: 'var(--text2)', boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>{fmtTs(r.updated_at)}</td>
                            <td style={{ padding: '9px 11px', textAlign: 'center' }}><StatusChip status={r.status} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </SortTable>
                </div>
                <div style={{ padding: '8px 14px', fontSize: 12, color: 'var(--muted)', borderTop: '1px solid var(--border)', fontVariantNumeric: 'tabular-nums' }}>
                  {tr('แสดง')} {shown.length} {tr('จาก')} {list.length} {tr('รายการ')}
                </div>
              </div>
            )}
        </div>
      )}

      {needDoc && !docId && <div style={{ ...card, fontSize: 13, color: 'var(--muted)' }}>{tr("ยังไม่ได้เลือก WI — เลือกจากแท็บ \"ทะเบียน WI\" หรือสร้างใหม่")}</div>}
      {needDoc && docErr && <Notice tone="bad">{docErr}</Notice>}
      {needDoc && docId && !doc && !docErr && <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr("กำลังโหลด…")}</div>}

      {needDoc && doc && (
        <div style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', fontSize: 13 }}>
            <StatusChip status={doc.status} />
            <span style={{ color: 'var(--muted)' }}>Rev.{doc.rev} {tr("· ผู้สร้าง")} {doc.created_by_name || '—'} {tr("· แก้ล่าสุด")} {fmtTs(doc.updated_at)}{dirty ? tr(" · ⚠ มีการแก้ที่ยังไม่บันทึก") : ''}</span>
            {sign.docNo && <Link to="/workflows?tab=mine" style={{ fontSize: 12 }}>{tr("ใบงานเซ็น")} {sign.docNo} ↗</Link>}
          </div>
          {roReason && <Notice tone="none">{roReason}</Notice>}
          {doc.status === 'rejected' && doc.reject_reason && <Notice tone="bad">{tr("ตีกลับ:")} {doc.reject_reason} {tr("— แก้แล้วกด \"ส่งเซ็น\" อีกครั้ง")}</Notice>}
          {doc.status === 'in_review' && sign.blocked && <Notice tone="bad">{tr("⛔ หาผู้เซ็นขั้นนี้ไม่ได้:")} {sign.blocked} {tr("— ตั้งหัวหน้าที่ /org-setup หรือให้ admin ปรับผู้เซ็นที่ /workflow-designer (ใบงาน \"WI การใช้โปรแกรม\")")}</Notice>}
          {sign.error && <Notice tone="bad">{tr("อ่านสายเซ็นไม่สำเร็จ:")} {sign.error} {tr("— ช่องเซ็นที่ว่างไม่ได้แปลว่ายังไม่มีใครเซ็น")}</Notice>}

          {tab === 'edit' && (
            <>
              <div style={{ ...card, display: 'grid', gridTemplateColumns: isMobile ? '1fr' : '1fr 1fr', gap: 14 }}>
                <div style={{ gridColumn: isMobile ? undefined : '1 / -1' }}><div style={lbl}>{tr("ชื่อเรื่อง WI")}</div><input style={inp} value={doc.title} disabled={ro} onChange={e => patchDoc({ title: e.target.value })} /></div>
                <div><div style={lbl}>{tr("เลขที่ WI (ถ้ามี)")}</div><input style={inp} value={doc.wi_code || ''} disabled={ro} placeholder={tr('เช่น WI-PD3-070')} onChange={e => patchDoc({ wi_code: e.target.value })} /></div>
                <div>
                  <div style={lbl}>{tr("หน่วยงาน")}</div>
                  <SectionScopeSelect lines={lines} value={doc.section || ''} dept={doc.unit || ''} pickDept width="100%" disabled={ro}
                    allLabel={tr("— เลือกหน่วยงาน —")}
                    onChange={(section, info) => patchDoc({ section: section || null, unit: info?.kind === 'department' ? info.unit : null })} />
                </div>
              </div>
              {doc.steps.map((s, i) => (
                <StepEditor key={s.key} s={s} no={i + 1} total={doc.steps.length} ro={ro} uploading={uploadingKey === s.key} isMobile={isMobile}
                  onChange={(n) => setStep(s.key, n)} onMove={(d) => moveStep(i, d)}
                  onDelete={() => patchDoc({ steps: doc.steps.filter(x => x.key !== s.key) })}
                  onPickImage={() => { pickFor.current = s.key; fileRef.current?.click(); }} />
              ))}
              {!ro && <button type="button" style={{ ...btn, justifySelf: 'start', padding: '8px 16px' }} onClick={() => patchDoc({ steps: [...doc.steps, blankStep()] })}>{tr("+ เพิ่มขั้นตอน")}</button>}
            </>
          )}

          {tab === 'preview' && <WiSheet doc={doc} signRows={sign.rows} />}
        </div>
      )}
    </Page>
  );
}
