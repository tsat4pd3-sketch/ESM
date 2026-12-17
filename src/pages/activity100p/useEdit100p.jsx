/* ══ 💰 100P & CR → Edit Data (06/12 · loop smf01 · คำสั่ง user "Edit Data คือ จะเป็นไฟล์ Excel หรือ CSV รูปแบบนี้จะมา import export ข้อมูลสรุปรายเดือน") — คืน { tools, body, modal } ══
   · saving = ตารางโปรเจค × 12 เดือน (เลือกชนิด 100P / CR) · ดับเบิลคลิก/แก้ไข = กรอกยอดลดรายเดือนของโปรเจคนั้น
   · month  = ยอดขาย (Sales from Product) + CR PUR รายเดือน
   · Import = ไฟล์สรุป 3 ชีท (หรือ CSV ทีละชีท) → จับคู่โปรเจคเดิม (ชนิด+Item+MAT+ชื่อ) แก้ทับ · ไม่เจอ = เพิ่มใหม่ · ที่ไม่อยู่ในไฟล์ไม่แตะ
     ยอดลดของโปรเจคที่อยู่ในไฟล์ = ตามไฟล์ทั้ง 12 เดือน (เดือนที่ไฟล์ว่าง/0 = ลบแถวเดิม) · ยอดขาย/CR PUR = ทับเฉพาะเดือนที่ไฟล์มีตัวเลข
   · Export = Excel 3 ชีทรูปแบบเดิม (นำเข้ากลับได้) · CSV = ชีทที่ดูอยู่ · เขียน = สิทธิ์ act_100p:manage (RLS) */
import { useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import { ImportButton, ImportInfo, WrongFileNote } from '../../components/ImportKit';
import Modal from '../../components/Modal';
import ProgressBar from '../../components/ProgressBar';
import { tr } from '../../utils/i18n';
import { yearDisplay, monthsShort } from '../../utils/dateFormat';
import { checkWrite, checkWriteRows } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { whichImport } from '../../utils/importRegistry';
import { stamp } from '../activity5s/sections';
import { MONTH_HEAD, numOrNull, parseWorkbook, planImport, savingRows } from './p100.js';
import { baht } from './sections.js';
import { exportCsv, exportXlsx } from './io.js';
import Icon from '../../components/Icon';
import BusyButton from '../../components/BusyButton';

const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '8px 10px', textAlign: 'left', whiteSpace: 'nowrap', zIndex: 1 };
const td = { padding: '6px 10px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)' };
const num = { textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' };
const inp = { width: '100%', padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };
const lab = { fontSize: 12, color: 'var(--muted)', marginBottom: 4, display: 'block' };
const isNum = (v) => String(v ?? '').trim() === '' || Number.isFinite(numOrNull(v));

/* ── กรอกยอดลด 12 เดือนของโปรเจคเดียว ── */
function SavingModal({ project, savings, onClose, onDone }) {
  const mine = savings.filter(s => s.project_id === project.id);
  const [v0] = useState(() => MONTH_HEAD.map((_, i) => { const s = mine.find(x => Number(x.month) === i + 1); return s ? String(s.amount) : ''; }));
  const [v, setV] = useState(v0);
  const [busy, setBusy] = useState(false);
  const dirty = v.some((x, i) => x !== v0[i]);   // 12 ช่อง = ฟอร์มยาว ⇒ ✕/Esc ถามก่อนทิ้ง (UI §5)
  const total = v.reduce((t, x) => t + (numOrNull(x) || 0), 0);
  const save = async () => {
    if (!v.every(isNum)) { toast.error(tr('ช่องตัวเลขใส่ได้เฉพาะตัวเลข')); return; }
    const up = savingRows(project.id, v.map(numOrNull)).map(r => ({ ...r, ...stamp() }));
    const keep = new Set(up.map(r => r.month));
    const drop = mine.filter(s => !keep.has(Number(s.month))).map(s => s.id);
    setBusy(true);
    if (up.length) {
      const res = await supabase.from('act01_saving').upsert(up, { onConflict: 'project_id,month' }).select('id');
      if (!checkWrite(res, tr('บันทึกยอดลด'))) { setBusy(false); return; }
    }
    if (drop.length) {
      const res = await supabase.from('act01_saving').delete().in('id', drop).select('id');
      if (!checkWriteRows(res, tr('ล้างเดือนที่ว่าง'))) { setBusy(false); return; }
    }
    setBusy(false);
    toast.success(`${tr('บันทึกยอดลด')} ${project.name} ${tr('แล้ว')}`);
    onDone();
  };
  const tgt = project.kind === 'CR' && Number(project.target) > 0 ? Number(project.target) : null;
  return (
    <Modal title={tr('ยอดลดรายเดือน (บาท)')} width={620} dirty={dirty} busy={busy} onClose={onClose}
      sub={<>{project.kind === 'CR' ? tr('CR ภายใน') : 'TSAT-P4'} · {project.item_no ? `${project.item_no} · ` : ''}{project.name}{project.material ? ` · ${project.material}` : ''}</>}
      footer={<>
        <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
        <BusyButton variant="primary" onClick={save} busy={busy} busyLabel={tr('กำลังบันทึก…')}>{tr('บันทึก')}</BusyButton>
      </>}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(130px, 100%), 1fr))', gap: 10 }}>
        {monthsShort().map((m, i) => (
          <div key={m}>
            <label style={lab}>{m}</label>
            <input style={{ ...inp, textAlign: 'right', borderColor: isNum(v[i]) ? undefined : 'var(--red)' }} inputMode="decimal" value={v[i]}
              onChange={e => setV(a => a.map((x, j) => (j === i ? e.target.value : x)))} />
          </div>
        ))}
      </div>
      <div style={{ fontSize: 13, color: 'var(--text2)', marginTop: 12 }}>
        {tr('รวมทั้งปี')} <b style={{ color: 'var(--text)' }}>{baht(total)}</b> {tr('บาท')} · {tr('ช่องว่าง/0 = ไม่มียอดลดเดือนนั้น')}
      </div>
      {/* CR ภายในมีเป้า (บาท) ⇒ แถบเทียบเป้า · สีฟ้า = ข้อมูล (ตัวแถบไม่ตัดสินผ่าน/ไม่ผ่าน) */}
      {tgt != null && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 8, fontSize: 13, color: 'var(--text2)' }}>
          <span style={{ whiteSpace: 'nowrap' }}>{tr('เทียบเป้า')} {baht(tgt)}</span>
          <ProgressBar value={(total / tgt) * 100} target={100} />
        </div>
      )}
    </Modal>
  );
}

/* ── ยอดขาย + CR PUR ของ 1 เดือน ── */
function MonthModal({ year, month, row, onClose, onDone }) {
  const [f, setF] = useState({ cr_pur: row?.cr_pur ?? '', remark: row?.remark ?? '' });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!isNum(f.cr_pur)) { toast.error(tr('ช่องตัวเลขใส่ได้เฉพาะตัวเลข')); return; }
    setBusy(true);
    const res = await supabase.from('act01_month').upsert([{ year, month, cr_pur: numOrNull(f.cr_pur), remark: String(f.remark || '').trim() || null, ...stamp() }],
      { onConflict: 'year,month' }).select('month');
    setBusy(false);
    if (!checkWrite(res, tr('บันทึก'))) return;
    toast.success(`${tr('บันทึก')} ${monthsShort()[month - 1]} ${yearDisplay(year)} ${tr('แล้ว')}`);
    onDone();
  };
  /* 3 ช่อง = ฟอร์มสั้น ⇒ ไม่ถามก่อนปิด (UI §5 ห้ามถามพร่ำเพรื่อ) · Esc/✕ ปิดได้เลย */
  return (
    <Modal title={`${monthsShort()[month - 1]} ${yearDisplay(year)}`} width={480} busy={busy} onClose={onClose}
      footer={<>
        <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ยกเลิก')}</button>
        <BusyButton variant="primary" onClick={save} busy={busy} busyLabel={tr('กำลังบันทึก…')}>{tr('บันทึก')}</BusyButton>
      </>}>
      <div style={{ display: 'grid', gap: 12 }}>
        {/* 🔗 08/12 ยอดขาย = KPI ตัวเลขฐาน (sale_product · ทั้งโรงงาน) แหล่งเดียว — ที่นี่อ่านอย่างเดียว */}
        <div><label style={lab}>{tr('Sales from Product (บาท)')}</label>
          <div style={{ ...inp, textAlign: 'right', color: row?.sales == null ? 'var(--muted)' : 'var(--text)', background: 'var(--bg3)' }}>{row?.sales == null ? tr('ยังไม่กรอก') : baht(row.sales)}</div>
          <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 4 }}>{tr('มาจาก KPI → ตัวเลขฐาน (ทั้งโรงงาน) — แก้ที่นั่นที่เดียว')}</div></div>
        <div><label style={lab}>{tr('CR PUR (บาท)')}</label><input style={{ ...inp, textAlign: 'right' }} inputMode="decimal" value={f.cr_pur} onChange={e => setF({ ...f, cr_pur: e.target.value })} /></div>
        <div><label style={lab}>{tr('หมายเหตุ')}</label><input style={inp} value={f.remark} onChange={e => setF({ ...f, remark: e.target.value })} /></div>
      </div>
    </Modal>
  );
}

/** เดือนที่ยอดขายในไฟล์ ≠ ยอดขายจาก KPI (ต่างเกิน 1 บาท · ไฟล์ว่าง = ไม่เทียบ) */
const salesDiff = (fileSales, months) => (fileSales || []).map((v, i) => {
  if (v == null) return null;
  const k = (months || []).find(r => Number(r.month) === i + 1)?.sales;
  return k == null || Math.abs(Number(k) - Number(v)) > 1 ? i + 1 : null;
}).filter(Boolean);

/* ── นำเข้าไฟล์สรุป ── */
function ImportModal({ year, data, onClose, onDone, onSample }) {
  const [res, setRes] = useState(null);
  const [wrong, setWrong] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const read = async (file) => {
    if (!file) return;
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer(), { cellDates: false });
      const sheets = wb.SheetNames.map(n => ({ name: n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) }));
      const r = parseWorkbook(sheets);
      if (!r.found.length) { setRes(null); setWrong(whichImport(sheets, 'p100_cr')); if (!whichImport(sheets, 'p100_cr')) toast.error(tr('ไม่พบชีท TSAT-P4 / CR ภายใน / 100P&CR ในไฟล์นี้')); return; }
      const head = sheets.flatMap(s => s.rows.slice(0, 3).flat()).map(String).join(' ');
      const fy = /(?:FY|Plan)\s*(20\d{2})/i.exec(head)?.[1];
      setWrong(null);
      setRes({ ...r, name: file.name, fileYear: fy ? Number(fy) : null, plan: planImport(r.projects, data.projects) });
    } catch (e) { toast.error(`${tr('อ่านไฟล์ไม่ได้')}: ${e.message}`); }
  };
  const run = async () => {
    if (!res) return;
    const { plan } = res;
    const nCrPur = (res.crPur || []).filter(v => v != null).length;
    if (res.fileYear && res.fileYear !== year && !await askConfirm(`${tr('ไฟล์นี้เป็นของปี')} ${yearDisplay(res.fileYear)} ${tr('แต่กำลังนำเข้าปี')} ${yearDisplay(year)} — ${tr('ทำต่อ')} ?`)) return;
    if (!await askConfirm(`${tr('นำเข้าปี')} ${yearDisplay(year)}: ${tr('แก้โปรเจคเดิม')} ${plan.update.length} · ${tr('เพิ่มใหม่')} ${plan.insert.length}${nCrPur ? ` · CR PUR ${nCrPur} ${tr('เดือน')}` : ''} — ${tr('ยอดลดรายเดือนของโปรเจคในไฟล์จะเป็นตามไฟล์')} ?`)) return;
    setBusy(true);
    const s = stamp();
    const fields = (p) => {
      const { months: _m, ...rest } = p;
      return { ...rest, year, ...s };
    };
    const fail = (msg) => { setBusy(false); toast.error(msg); };
    /* ① โปรเจคเดิม = upsert ด้วย id (คำสั่งเดียว) */
    if (plan.update.length) {
      const up = await supabase.from('act01_project').upsert(plan.update.map(u => ({ id: u.id, ...fields(u.p) })), { onConflict: 'id' }).select('id');
      if (!checkWrite(up, tr('แก้โปรเจคเดิม'))) { setBusy(false); return; }
    }
    /* ② โปรเจคใหม่ = insert แล้วจับ id ตามลำดับที่ส่ง (RETURNING ตามลำดับ VALUES) */
    let newIds = [];
    if (plan.insert.length) {
      const ins = await supabase.from('act01_project').insert(plan.insert.map(fields)).select('id, kind, item_no, name');
      if (!checkWrite(ins, tr('เพิ่มโปรเจค'))) { setBusy(false); return; }
      const got = ins.data || [];
      if (got.length !== plan.insert.length || got.some((g, i) => g.name !== plan.insert[i].name || g.kind !== plan.insert[i].kind)) {
        fail(tr('เพิ่มโปรเจคแล้วแต่จับคู่ id ไม่ได้ — ยอดรายเดือนยังไม่ได้ลง กดรีเฟรชแล้วนำเข้าไฟล์เดิมซ้ำ (โปรเจคจะจับคู่เป็น "แก้" ไม่ซ้ำ)'));
        onDone();
        return;
      }
      newIds = got.map(g => g.id);
    }
    /* ③ ยอดลดรายเดือน: upsert เดือนที่มีตัวเลข · ลบแถวเดิมของเดือนที่ไฟล์ว่าง */
    const pairs = [...plan.update.map(u => ({ id: u.id, months: u.p.months })), ...plan.insert.map((p, i) => ({ id: newIds[i], months: p.months }))];
    const rows = pairs.flatMap(x => savingRows(x.id, x.months)).map(r => ({ ...r, ...s }));
    const keep = new Set(rows.map(r => `${r.project_id}|${r.month}`));
    const touched = new Set(pairs.map(x => x.id));
    const drop = data.savings.filter(sv => touched.has(sv.project_id) && !keep.has(`${sv.project_id}|${sv.month}`)).map(sv => sv.id);
    for (let i = 0; i < rows.length; i += 500) {
      const up = await supabase.from('act01_saving').upsert(rows.slice(i, i + 500), { onConflict: 'project_id,month' }).select('id');
      if (!checkWrite(up, tr('ลงยอดลดรายเดือน'))) { setBusy(false); onDone(); return; }
    }
    for (let i = 0; i < drop.length; i += 200) {
      const del = await supabase.from('act01_saving').delete().in('id', drop.slice(i, i + 200)).select('id');
      if (!checkWrite(del, tr('ล้างเดือนที่ไฟล์ว่าง'))) { setBusy(false); onDone(); return; }
    }
    /* ④ CR PUR (เฉพาะเดือนที่ไฟล์มีตัวเลข) · 🔗 ยอดขายในไฟล์ไม่ลง — แหล่งเดียวคือ KPI ตัวเลขฐาน (พรีวิวบอกเดือนที่ไม่ตรง) */
    const mRows = MONTH_HEAD.map((_, i) => ({ year, month: i + 1, cr_pur: res.crPur?.[i] ?? null }))
      .filter(r => r.cr_pur != null).map(r => ({ ...r, ...s }));
    if (mRows.length) {
      const up = await supabase.from('act01_month').upsert(mRows, { onConflict: 'year,month' }).select('month');
      if (!checkWrite(up, tr('ลง CR PUR'))) { setBusy(false); onDone(); return; }
    }
    setBusy(false);
    toast.success(`${tr('นำเข้าแล้ว')}: ${tr('โปรเจค')} ${pairs.length} · ${tr('ยอดลด')} ${rows.length} ${tr('เดือน-โปรเจค')}${mRows.length ? ` · CR PUR ${mRows.length} ${tr('เดือน')}` : ''}`);
    onDone(true);
  };
  const n100 = res?.projects.filter(p => p.kind === '100P').length || 0;
  const nCr = res?.projects.filter(p => p.kind === 'CR').length || 0;
  /* พรีวิวผลอ่านไฟล์แล้ว = นับเป็นฟอร์ม (UI §5 "เลือกไว้เยอะ") ⇒ ✕/Esc ถามก่อนทิ้ง */
  return (
    <Modal title={`${tr('นำเข้าไฟล์สรุป 100P & CR')} · ${yearDisplay(year)}`} width={620} dirty={!!res} busy={busy} onClose={onClose}
      footer={<>
        <button className="pg-btn" onClick={onClose} disabled={busy}>{tr('ปิด')}</button>
        <BusyButton variant="primary" onClick={run} busy={busy} busyLabel={tr('กำลังนำเข้า…')} disabled={!res}>{tr('นำเข้า')}</BusyButton>
      </>}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <ImportInfo k="p100_cr" sample={{ label: 'ดาวน์โหลดไฟล์ปีนี้ (ใช้เป็นแม่แบบ)', onClick: onSample }} />
        <div style={{ fontSize: 12, color: 'var(--text2)' }}>
          {tr('อ่านทุกชีทตามหัวคอลัมน์ (แถว/คอลัมน์ขยับได้) · CSV = ทีละชีท · โปรเจคจับคู่ด้วย ชนิด + Item + Material + ชื่อ — ตรง = แก้ · ไม่ตรง = เพิ่มใหม่ · โปรเจคที่ไม่อยู่ในไฟล์ไม่ถูกแตะ · แถว TOTAL / หัวหมวดไม่ถูกนำเข้า (ระบบรวมเอง)')}
        </div>
        {wrong && <WrongFileNote k={wrong} here="p100_cr" onGo={onClose} />}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <ImportButton k="p100_cr" onClick={() => fileRef.current?.click()} disabled={busy} />
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; read(f); }} />
        </div>
        {res && (
          <div style={{ fontSize: 13, color: 'var(--text)', display: 'grid', gap: 4 }}>
            <div><b>{res.name}</b>{res.fileYear ? ` · FY${res.fileYear}` : ''}</div>
            <div style={{ color: 'var(--text2)' }}>{res.found.join(' · ')}</div>
            <div>TSAT-P4 <b>{n100}</b> · {tr('CR ภายใน')} <b>{nCr}</b> {tr('โปรเจค')} → {tr('แก้ของเดิม')} <b>{res.plan.update.length}</b> · {tr('เพิ่มใหม่')} <b style={{ color: 'var(--green)' }}>{res.plan.insert.length}</b>
              {res.plan.untouched ? <> · {tr('ในระบบแต่ไม่อยู่ในไฟล์ (ไม่แตะ)')} <b>{res.plan.untouched}</b></> : null}</div>
            <div>CR PUR {(res.crPur || []).filter(v => v != null).length} {tr('เดือน')}</div>
            {salesDiff(res.sales, data.months).length > 0 && (
              <div style={{ color: 'var(--amber)' }}>⚠ {tr('ยอดขายในไฟล์ไม่ตรงกับ KPI ตัวเลขฐาน')} {salesDiff(res.sales, data.months).map(m => monthsShort()[m - 1]).join(' · ')} — {tr('ระบบใช้ค่าใน KPI (ไม่ลงจากไฟล์) · ถ้าไฟล์ถูก ให้แก้ที่ KPI → ตัวเลขฐาน')}</div>
            )}
            {res.fileYear && res.fileYear !== year && <div style={{ color: 'var(--amber)' }}>⚠ {tr('ไฟล์นี้เป็นของปี')} {yearDisplay(res.fileYear)} — {tr('เลือกปีให้ตรงก่อนนำเข้า')}</div>}
          </div>
        )}
      </div>
    </Modal>
  );
}

/** @param {{ sec: string, tab: string, year: number, yearPick: any, canEdit: boolean, data: any, q: string, reload: () => void }} p */
export default function useEdit100p({ sec, tab, year, yearPick, canEdit, data, q, reload }) {
  const active = tab === 'edit' && (sec === 'saving' || sec === 'month');
  const [kind, setKind] = useState('100P');
  const [pick, setPick] = useState(null);
  const [modal, setModal] = useState(null);   // { type: 'saving'|'month'|'import', ... }
  const mS = monthsShort();

  const savMap = useMemo(() => {
    const m = new Map();
    for (const s of data?.savings || []) m.set(`${s.project_id}|${s.month}`, Number(s.amount));
    return m;
  }, [data]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return (data?.projects || []).filter(p => p.kind === kind)
      .filter(p => !n || `${p.item_no || ''} ${p.name} ${p.material || ''} ${p.material_name || ''} ${p.owner || ''} ${p.department || ''}`.toLowerCase().includes(n));
  }, [data, kind, q]);
  const monthRow = (m) => (data?.months || []).find(r => Number(r.month) === m) || null;

  const current = sec === 'saving' ? list.find(p => p.id === pick) || null : null;
  const curMonth = sec === 'month' && pick >= 1 && pick <= 12 ? pick : null;
  const why = !canEdit ? 'ไม่มีสิทธิ์แก้ 100P & CR' : sec === 'saving' ? 'คลิกเลือกโปรเจคในตารางก่อน' : 'คลิกเลือกเดือนในตารางก่อน';
  const done = () => { setModal(null); reload(); };
  const sample = () => data && exportXlsx(data, year);

  const tools = !active ? [] : [
    { key: 'export', label: 'Export', onClick: sample, disabled: !data },
    { key: 'import', label: 'Import', onClick: () => setModal({ type: 'import' }), disabled: !(canEdit && data), why: 'ไม่มีสิทธิ์แก้ 100P & CR' },
    { key: 'edit', label: 'แก้ไข', onClick: () => (current ? setModal({ type: 'saving', project: current }) : curMonth && setModal({ type: 'month', month: curMonth })),
      disabled: !(canEdit && (current || curMonth)), why },
    /* ปุ่มเกินมาตรฐาน 7 ปุ่ม = ต่อท้ายขวาบน (06/12 คำสั่ง user · ห้ามวางปุ่มในเนื้อหน้า) */
    { key: 'csv', label: 'Export CSV (ชีทที่ดูอยู่ · นำเข้ากลับได้)', glyph: '📄', disabled: !data,
      onClick: () => data && exportCsv(data, year, sec === 'month' ? '100P&CR' : kind === 'CR' ? 'CR ภายใน' : 'TSAT-P4') },
  ];

  const tbl = (head, rows) => (
    <div style={{ overflow: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', maxHeight: '66vh' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead><tr>{head}</tr></thead>
        <tbody>{rows}</tbody>
      </table>
    </div>
  );
  const rowStyle = (on) => ({ cursor: 'pointer', background: on ? 'var(--accent-dim)' : undefined });

  let content = null;
  if (active && data && sec === 'saving') {
    const colTot = mS.map((_, i) => list.reduce((t, p) => t + (savMap.get(`${p.id}|${i + 1}`) || 0), 0));
    content = tbl(
      <>
        <th style={th}>Item</th><th style={th}>Project Name</th>
        {kind === '100P' ? <th style={th}>Material</th> : <th style={{ ...th, ...num }}>{tr('Target')}</th>}
        {mS.map(m => <th key={m} style={{ ...th, ...num }}>{m}</th>)}
        <th style={{ ...th, ...num }}>{tr('รวม')}</th>
      </>,
      <>
        {list.map(p => {
          const ms = mS.map((_, i) => savMap.get(`${p.id}|${i + 1}`));
          const t = ms.reduce((a, v) => a + (v || 0), 0);
          return (
            <tr key={p.id} style={rowStyle(pick === p.id)} onClick={() => setPick(p.id)} onDoubleClick={() => canEdit && setModal({ type: 'saving', project: p })}>
              <td style={{ ...td, whiteSpace: 'nowrap' }}>{p.item_no || '-'}</td>
              <td style={{ ...td, minWidth: 220 }}>{p.name}{p.status === 'Inactive' ? <span style={{ color: 'var(--muted)' }}> ({tr('ปิด')})</span> : null}</td>
              {kind === '100P' ? <td style={{ ...td, fontFamily: 'monospace' }}>{p.material || '-'}</td> : <td style={{ ...td, ...num }}>{baht(p.target)}</td>}
              {ms.map((v, i) => <td key={i} style={{ ...td, ...num, color: v == null ? 'var(--muted)' : undefined }}>{v == null ? '·' : baht(v)}</td>)}
              <td style={{ ...td, ...num, fontWeight: 700 }}>{baht(t)}</td>
            </tr>
          );
        })}
        {list.length > 0 && (
          <tr>
            <td style={{ ...td, fontWeight: 700 }} colSpan={3}>TOTAL ({list.length} {tr('โปรเจค')})</td>
            {colTot.map((v, i) => <td key={i} style={{ ...td, ...num, fontWeight: 700 }}>{baht(v)}</td>)}
            <td style={{ ...td, ...num, fontWeight: 700 }}>{baht(colTot.reduce((a, b) => a + b, 0))}</td>
          </tr>
        )}
        {!list.length && <tr><td style={{ ...td, color: 'var(--muted)' }} colSpan={16}>{tr('ยังไม่มีโปรเจค — เพิ่มที่ Setting หรือกด Import ไฟล์สรุป')}</td></tr>}
      </>,
    );
  } else if (active && data && sec === 'month') {
    content = tbl(
      <>
        <th style={th}>{tr('เดือน')}</th><th style={{ ...th, ...num }} title={tr('มาจาก KPI → ตัวเลขฐาน (ทั้งโรงงาน) — แก้ที่นั่นที่เดียว')}>Sales from Product <Icon glyph="🔗" size="1em" /> KPI</th><th style={{ ...th, ...num }}>CR PUR</th>
        <th style={th}>{tr('หมายเหตุ')}</th><th style={th}>{tr('แก้ล่าสุด')}</th>
      </>,
      <>
        {mS.map((m, i) => {
          const r = monthRow(i + 1);
          return (
            <tr key={m} style={rowStyle(pick === i + 1)} onClick={() => setPick(i + 1)} onDoubleClick={() => canEdit && setModal({ type: 'month', month: i + 1 })}>
              <td style={td}>{m}</td>
              <td style={{ ...td, ...num }}>{r?.sales == null ? <span style={{ color: 'var(--muted)' }}>{tr('ยังไม่กรอก')}</span> : baht(r.sales)}</td>
              <td style={{ ...td, ...num }}>{r?.cr_pur == null ? <span style={{ color: 'var(--muted)' }}>-</span> : baht(r.cr_pur)}</td>
              <td style={td}>{r?.remark || ''}</td>
              <td style={{ ...td, fontSize: 12, color: 'var(--muted)' }}>{r?.updated_by_name || ''}</td>
            </tr>
          );
        })}
      </>,
    );
  }

  const body = !active ? null : (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        {sec === 'saving' && (
          <select style={sel} value={kind} onChange={e => { setKind(e.target.value); setPick(null); }} aria-label={tr('ชนิดโปรเจค')}>
            <option value="100P">TSAT-P4 (100P)</option>
            <option value="CR">{tr('CR ภายใน')}</option>
          </select>
        )}
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>
          {!data ? tr('กำลังโหลด…') : sec === 'saving' ? `${list.length} ${tr('โปรเจค')} · ${tr('ดับเบิลคลิกแถว = กรอกยอดลด 12 เดือน')}` : tr('ดับเบิลคลิกเดือน = กรอก CR PUR · ยอดขายแก้ที่ KPI → ตัวเลขฐาน (ทั้งโรงงาน)')}
        </span>
      </div>
      {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้ 100P & CR (สิทธิ์ "act_100p:manage" · ผู้ดูแลระบบเปิดให้ที่หน้าสิทธิ์)')}</div>}
      {data?.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      {content}
    </>
  );

  const modalEl = !modal || !data ? null
    : modal.type === 'saving' ? <SavingModal project={modal.project} savings={data.savings} onClose={() => setModal(null)} onDone={done} />
    : modal.type === 'month' ? <MonthModal year={year} month={modal.month} row={monthRow(modal.month)} onClose={() => setModal(null)} onDone={done} />
    : <ImportModal year={year} data={data} onClose={() => setModal(null)} onDone={done} onSample={sample} />;

  return { tools, body, modal: modalEl };
}
