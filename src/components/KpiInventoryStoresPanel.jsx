/* ══ 📦 สต็อกรายคลัง (Sloc SAP) — ตารางใต้แผงตัวเลขฐาน (2026-12-14 · user: "inventory … ดึงรายละเอียดให้ครบ · ลงแยกตามพื้นที่") ════
   ชีท "8.1 Inventory by Store" ของบัญชี = แถวละคลัง · แต่ละคลังเป็นของคนละหน่วย ⇒ ตัวนำเข้าเดิม (ชีทละหน่วย) ใช้ไม่ได้
   · ทะเบียน `kpi_inventory_stores` (sloc → หน่วยในผัง · คนเคาะครั้งแรก แล้วจำ) · ค่ารายเดือน `kpi_inventory_store_values` · เป้า `kpi_inventory_store_targets`
   · 🔁 trigger ฝั่ง DB `kpi_inv_store_rollup` รวมเป็น `kpi_base_inputs.inventory_baht` ของหน่วยที่ผูก + หน่วยแม่ + ทั้งโรงงาน — แผงนี้ไม่รวมเอง
     (ผลรวมที่โชว์ท้ายตาราง = ของแถวที่เห็น ใช้เทียบกับชีทเท่านั้น · `sumStores` ใน utils/kpiInventoryStores.js)
   · ขอบเขตที่ดู: ทั้งโรงงาน = ทุกคลัง (รวมที่ยังไม่ผูก — ต้องเขียนบอกว่าค้างกี่คลัง) · หน่วย = คลังที่ผูกกับหน่วยนี้/หน่วยลูก (`scopeUnder`)
   · สิทธิ์: kpi:manage + ชั้น ③ ของขอบเขตที่ดู (`canManage` จากแผงแม่) · ผูกหน่วย/เป้า/นำเข้า = ที่ขอบเขต ทั้งโรงงาน เท่านั้น
     🔴 ด่านอยู่ในฟังก์ชันที่เขียนจริง (saveAmount/saveTarget/saveLink/doImport) ไม่ใช่แค่ซ่อนปุ่ม · ทุกการเขียนนับแถว (checkWriteRows)
   · unique ทั้ง 3 ตารางเป็นคอลัมน์ล้วน ⇒ upsert ได้ · ช่องว่าง = ลบแถว (ห้ามเขียน 0) */
import { useState, useEffect, useMemo, useContext, useCallback } from 'react';
import { UserContext } from '../App';
import { supabase } from '../supabaseClient';
import { toast } from './Toast';
import { checkWriteRows } from '../utils/dbWrite';
import { isPlant, scopeUnder, sameScope } from '../utils/orgScope';
import { parseInventoryStoreRows, isInventoryStoreSheet, storeLinked, sumStores, unlinkedSummary } from '../utils/kpiInventoryStores';
import { whichImport, importLabel } from '../utils/importRegistry';
import { ImportButton, ImportInfo, WrongFileNote } from './ImportKit';
import Modal from './Modal';
import InfoMore from './InfoMore';
import Icon from './Icon';
import { tr, dateLocale } from '../utils/i18n';
import { monthsShort } from '../utils/dateFormat';
import BusyButton from './BusyButton';

const fmt = (v) => (v == null ? '' : Number(v).toLocaleString(dateLocale(), { maximumFractionDigits: 2 }));
const K = 'kpi_inv_store';

function NumCell({ value, disabled, title, onCommit }) {
  const [v, setV] = useState(value == null ? '' : String(value));
  useEffect(() => { setV(value == null ? '' : String(value)); }, [value]);
  if (disabled) {
    return <span title={title} style={{ display: 'inline-block', minWidth: 72, textAlign: 'right', fontSize: 12, color: value == null ? 'var(--muted)' : 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value == null ? '–' : fmt(value)}</span>;
  }
  return (
    <input value={v} onChange={e => setV(e.target.value)} onBlur={() => onCommit(v.trim())} onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); }}
      inputMode="decimal" title={title}
      style={{ width: 96, padding: '3px 5px', fontSize: 12, textAlign: 'right', borderRadius: 'var(--ctl-r)', background: 'var(--bg2-surf)', border: '1px solid var(--border)',
        color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }} />
  );
}

/**
 * @param scope   ขอบเขตที่ดู (canonical แล้ว)
 * @param canManage  kpi:manage + ชั้น ③ ที่ขอบเขตนี้ (จากแผงแม่)
 * @param onChanged  แจ้งแผงแม่ให้โหลด kpi_base_inputs ใหม่ (trigger เขียน inventory_baht ให้แล้ว)
 */
export default function KpiInventoryStoresPanel({ year, scope, org, canManage = false, onChanged, blockText = '' }) {
  const { fullName } = useContext(UserContext);
  const plant = isPlant(scope);
  const [stores, setStores] = useState([]);
  const [values, setValues] = useState([]);
  const [targets, setTargets] = useState([]);
  const [loadFail, setLoadFail] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState('');
  const [importing, setImporting] = useState(false);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick(t => t + 1), []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [s, v, t] = await Promise.all([
        supabase.from('kpi_inventory_stores').select('id, sloc, name, manager_name, scope_kind, scope_value, sort_order, is_active').order('sort_order').limit(1000),
        // cap-ok: kpi_inventory_store_values วัด 2026-12-14 = 25 แถว (ทะเบียน 30 คลัง × 12 เดือน ≤ 360 แถว/ปี)
        supabase.from('kpi_inventory_store_values').select('id, month, sloc, amount').eq('year', year).limit(1000),
        supabase.from('kpi_inventory_store_targets').select('id, sloc, commit_amount, commit_days, target_amount, target_days').eq('year', year).limit(1000),
      ]);
      if (!alive) return;
      const fail = !!(s.error || v.error || t.error);
      setLoadFail(fail);
      setStores(fail ? [] : (s.data || []).filter(x => x.is_active !== false));
      setValues(fail ? [] : (v.data || []));
      setTargets(fail ? [] : (t.data || []));
      setLoaded(true);
    })();
    return () => { alive = false; };
  }, [year, tick]);

  const stamp = async () => ({ created_by: (await supabase.auth.getUser()).data?.user?.id ?? null, created_by_name: fullName || null });
  const valuesBySloc = useMemo(() => {
    const m = {};
    values.forEach(v => { (m[v.sloc] ||= {})[v.month] = Number(v.amount); });
    return m;
  }, [values]);
  const targetBySloc = useMemo(() => Object.fromEntries(targets.map(t => [t.sloc, t])), [targets]);
  const linkOf = (s) => (storeLinked(s) ? { kind: s.scope_kind, value: s.scope_value } : null);
  /** คลังนี้อยู่ในขอบเขตที่ดูไหม — ทั้งโรงงาน = ทุกคลัง · หน่วย = ผูกกับหน่วยนี้หรือหน่วยลูก */
  const inScope = (s) => {
    if (plant) return true;
    const l = linkOf(s);
    return !!l && (sameScope(l, scope) || scopeUnder(org, l, scope));
  };
  const shown = stores.filter(inScope);
  const months = monthsShort();
  const unlinked = unlinkedSummary(stores, valuesBySloc, 1);
  const unitOptions = useMemo(() => (org?.options || []).filter(o => o.kind === 'section' || o.kind === 'department'), [org]);
  const unitLabel = (s) => (storeLinked(s) ? (org?.labelOf ? org.labelOf(s.scope_kind, s.scope_value) : `${s.scope_kind}: ${s.scope_value}`) : '');

  /* ── เขียน DB — ด่านอยู่ที่นี่ ── */
  const canEditStore = (s) => canManage && inScope(s);
  const saveAmount = async (s, month, raw) => {
    if (!canEditStore(s)) { toast.error(blockText || tr('ไม่มีสิทธิ์แก้สต็อกของคลังนี้')); return; }
    const value = raw === '' ? null : Number(raw);
    if (raw !== '' && !Number.isFinite(value)) { toast.error(tr('กรอกเป็นตัวเลขเท่านั้น')); return; }
    const prev = valuesBySloc[s.sloc]?.[month] ?? null;
    if (prev === value) return;
    const tag = `${tr('สต็อก')} ${s.sloc} ${months[month - 1]}`;
    setBusy(`${s.sloc}|${month}`);
    const ok = value == null
      ? checkWriteRows(await supabase.from('kpi_inventory_store_values').delete().eq('year', year).eq('month', month).eq('sloc', s.sloc).select('id'), tag)
      : checkWriteRows(await supabase.from('kpi_inventory_store_values').upsert({ year, month, sloc: s.sloc, amount: value, source: 'manual', ...(await stamp()) }, { onConflict: 'year,month,sloc' }).select('id'), tag);
    setBusy('');
    if (ok) { reload(); onChanged?.(); }
  };
  const saveTarget = async (s, field, raw) => {
    if (!canManage || !plant) { toast.error(blockText || tr('นำเข้าสต็อกรายคลังได้ที่ขอบเขต "ทั้งโรงงาน" + สิทธิ์ kpi:manage เท่านั้น')); return; }
    const value = raw === '' ? null : Number(raw);
    if (raw !== '' && !Number.isFinite(value)) { toast.error(tr('กรอกเป็นตัวเลขเท่านั้น')); return; }
    const cur = targetBySloc[s.sloc] || {};
    if ((cur[field] ?? null) === value) return;
    const tag = `${tr('เป้า Commit/Target')} ${s.sloc}`;
    setBusy(`${s.sloc}|${field}`);
    const ok = checkWriteRows(await supabase.from('kpi_inventory_store_targets').upsert({ year, sloc: s.sloc, [field]: value, ...(await stamp()) }, { onConflict: 'year,sloc' }).select('id'), tag);
    setBusy('');
    if (ok) reload();
  };
  const saveLink = async (s, key) => {
    if (!canManage || !plant) { toast.error(blockText || tr('นำเข้าสต็อกรายคลังได้ที่ขอบเขต "ทั้งโรงงาน" + สิทธิ์ kpi:manage เท่านั้น')); return; }
    const o = key ? unitOptions.find(x => x.key === key) : null;
    if (key && !o) { toast.error(tr('ไม่พบหน่วยในผัง')); return; }
    const tag = `${tr('หน่วยในผัง')} ${s.sloc}`;
    setBusy(`${s.sloc}|link`);
    const ok = checkWriteRows(await supabase.from('kpi_inventory_stores').update({ scope_kind: o ? o.kind : null, scope_value: o ? o.value : null }).eq('id', s.id).select('id'), tag);
    setBusy('');
    if (ok) { reload(); onChanged?.(); }
  };
  /** นำเข้าจากโมดัล — คลังใหม่ (ไม่ทับลิงก์ของเดิม) · เป้า · ค่ารายเดือน · คืนจำนวนค่าที่เขียน */
  const doImport = async (parsed, fileName = '') => {
    if (!canManage || !plant) { toast.error(blockText || tr('นำเข้าสต็อกรายคลังได้ที่ขอบเขต "ทั้งโรงงาน" + สิทธิ์ kpi:manage เท่านั้น')); return 0; }
    if (parsed.year != null && Number(parsed.year) !== Number(year)) { toast.error(`${tr('ไฟล์เป็นปี')} ${parsed.year} ${tr('แต่กำลังดูปี')} ${year} — ${tr('สลับปีก่อน')}`); return 0; }
    const st = await stamp();
    const have = new Set(stores.map(s => s.sloc));
    const fresh = parsed.stores.filter(s => !have.has(s.sloc));
    if (fresh.length) {
      const base = stores.length ? Math.max(...stores.map(s => s.sort_order || 0)) + 1 : 0;
      const ok = checkWriteRows(await supabase.from('kpi_inventory_stores').insert(fresh.map((s, i) => ({ sloc: s.sloc, name: s.name, manager_name: s.manager || null, sort_order: base + i, ...st }))).select('id'), tr('คลังใหม่ (ยังไม่มีในทะเบียน)'));
      if (!ok) return 0;
    }
    let n = 0;
    const tRows = Object.entries(parsed.targets).map(([sloc, t]) => ({ year, sloc, ...t, ...st }));
    if (tRows.length) {
      const ok = checkWriteRows(await supabase.from('kpi_inventory_store_targets').upsert(tRows, { onConflict: 'year,sloc' }).select('id'), tr('เป้า Commit/Target'));
      if (!ok) return 0;
      n += tRows.length;
    }
    const vRows = [];
    for (const [sloc, by] of Object.entries(parsed.values)) for (const [m, amount] of Object.entries(by)) vRows.push({ year, month: Number(m), sloc, amount, source: 'import', source_file: fileName || null, ...st });
    for (let i = 0; i < vRows.length; i += 200) {
      const part = vRows.slice(i, i + 200);
      const ok = checkWriteRows(await supabase.from('kpi_inventory_store_values').upsert(part, { onConflict: 'year,month,sloc' }).select('id'), `${tr('ค่ารายเดือน')} ${i / 200 + 1}`);
      if (!ok) break;
      n += part.length;
    }
    if (n || fresh.length) { reload(); onChanged?.(); }
    return n;
  };

  const td = { padding: '3px 4px', borderBottom: '1px solid var(--border)', textAlign: 'right', whiteSpace: 'nowrap', fontSize: 12 };
  const th = { ...td, fontSize: 11, color: 'var(--muted)', fontWeight: 700, textAlign: 'center' };
  const left = { ...td, textAlign: 'left' };
  const sel = { fontSize: 11.5, padding: '2px 4px', borderRadius: 'var(--ctl-r)', background: 'var(--bg2-surf)', border: '1px solid var(--border)', color: 'var(--text)', maxWidth: 190 };

  return (
    <div style={{ marginTop: 10 }}>
      <div style={{ fontSize: 12.5, fontWeight: 800, color: 'var(--text)', display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <Icon glyph="📦" size="1em" /> {tr('สต็อกรายคลัง (Sloc SAP) — ต้นทางของ Inventory รายหน่วย')}
        <span style={{ fontSize: 11.5, fontWeight: 500, color: 'var(--muted)' }}>{shown.length} {tr('คลัง')}</span>
        {canManage && plant && (
          <ImportButton k={K} tone="quiet" onClick={() => setImporting(true)} style={{ padding: '3px 10px', fontSize: 12 }}
            title={tr('วางตารางจาก Excel (Ctrl+V) หรือเลือกไฟล์ .xlsx')} />
        )}
        <InfoMore id="kpi-inv-store-howto" size={11.5} label={tr('ตัวเลขฐานใช้ยังไง')}>
          {tr('ระบบรวมเป็น Inventory (บาท) ของหน่วยที่ผูก + หน่วยแม่ + ทั้งโรงงาน ให้เอง · เลขวัน (DSI) คิดจาก COGS กลางของโรงงาน อาจต่างจากชีทถ้าฐาน COGS คนละชุด')}
        </InfoMore>
      </div>
      {loadFail && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--red)' }}>⚠ {tr('อ่านทะเบียนคลังไม่ได้ — แสดงไม่ได้ (ไม่ใช่ว่าไม่มีคลัง)')}</div>}
      {!loadFail && loaded && !stores.length && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>{tr('ยังไม่มีคลังในทะเบียน — อัพโหลดชีท 8.1 ที่ขอบเขต ทั้งโรงงาน')}</div>}
      {!loadFail && loaded && stores.length > 0 && !shown.length && <div style={{ marginTop: 6, fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่มีคลังที่ผูกกับขอบเขตนี้')}</div>}
      {plant && unlinked.n > 0 && (
        <div style={{ marginTop: 6, fontSize: 12, color: 'var(--amber)' }}>
          ⚠ {tr('คลังที่ยังไม่ผูกหน่วย')}: <b>{unlinked.n}</b> — {tr('เข้าแค่ยอดรวมโรงงาน — ผูกหน่วยที่ช่อง "หน่วยในผัง"')}
        </div>
      )}
      {shown.length > 0 && (
        <div style={{ overflowX: 'auto', marginTop: 6 }}>
          <table className="tbl-line" style={{ borderCollapse: 'collapse', width: '100%' }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: 'left' }}>{tr('คลัง')}</th>
                <th style={{ ...th, textAlign: 'left' }}>{tr('ชื่อคลัง')}</th>
                {plant && <th style={{ ...th, textAlign: 'left' }}>{tr('ผู้ดูแล')}</th>}
                <th style={{ ...th, textAlign: 'left' }}>{tr('หน่วยในผัง')}</th>
                <th style={th}>Commit</th>
                <th style={th}>Target</th>
                {months.map(m => <th key={m} style={th}>{tr(m)}</th>)}
              </tr>
            </thead>
            <tbody>
              {shown.map(s => {
                const t = targetBySloc[s.sloc] || {};
                const linked = storeLinked(s);
                return (
                  <tr key={s.id} style={{ opacity: busy.startsWith(`${s.sloc}|`) ? 0.5 : 1 }}>
                    <td style={{ ...left, fontWeight: 700 }}>{s.sloc}</td>
                    <td style={{ ...left, whiteSpace: 'normal', minWidth: 120 }}>{s.name}</td>
                    {plant && <td style={{ ...left, color: 'var(--muted)', whiteSpace: 'normal', minWidth: 120 }}>{s.manager_name || ''}</td>}
                    <td style={left}>
                      {plant && canManage ? (
                        <select style={{ ...sel, color: linked ? 'var(--text)' : 'var(--amber)' }} value={linked ? `${s.scope_kind}:${s.scope_value}` : ''} onChange={e => saveLink(s, e.target.value)}>
                          <option value="">— {tr('ยังไม่ผูก')} —</option>
                          {unitOptions.map(o => <option key={o.key} value={o.key}>{'  '.repeat(Math.max(0, (o.depth || 1) - 1))}{o.label}</option>)}
                        </select>
                      ) : (
                        <span style={{ fontSize: 11.5, color: linked ? 'var(--text2)' : 'var(--amber)' }}>{linked ? unitLabel(s) : `— ${tr('ยังไม่ผูก')} —`}</span>
                      )}
                    </td>
                    <td style={td} title={t.commit_days != null ? `${tr('ชีทบอกวัน')} ${t.commit_days}` : undefined}>
                      <NumCell value={t.commit_amount ?? null} disabled={!(plant && canManage)} onCommit={raw => saveTarget(s, 'commit_amount', raw)} />
                    </td>
                    <td style={td} title={t.target_days != null ? `${tr('ชีทบอกวัน')} ${t.target_days}` : undefined}>
                      <NumCell value={t.target_amount ?? null} disabled={!(plant && canManage)} onCommit={raw => saveTarget(s, 'target_amount', raw)} />
                    </td>
                    {months.map((_, i) => (
                      <td key={i} style={td}>
                        <NumCell value={valuesBySloc[s.sloc]?.[i + 1] ?? null} disabled={!canEditStore(s)} onCommit={raw => saveAmount(s, i + 1, raw)} />
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={plant ? 4 : 3} style={{ ...left, fontWeight: 800 }}>{tr('รวมที่แสดง')}</td>
                <td style={{ ...td, fontWeight: 700 }}>{fmt(shown.reduce((a, s) => a + (targetBySloc[s.sloc]?.commit_amount || 0), 0) || null)}</td>
                <td style={{ ...td, fontWeight: 700 }}>{fmt(shown.reduce((a, s) => a + (targetBySloc[s.sloc]?.target_amount || 0), 0) || null)}</td>
                {months.map((_, i) => { const v = sumStores(shown, valuesBySloc, i + 1); return <td key={i} style={{ ...td, fontWeight: 700 }}>{v == null ? '–' : fmt(v)}</td>; })}
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {importing && <InvStoreImportModal year={year} onSave={doImport} onClose={() => setImporting(false)} />}
    </div>
  );
}

/* ── โมดัลนำเข้า — วางข้อความ (tab-separated จาก Excel) หรือเลือกไฟล์ .xlsx · ตรวจก่อนบันทึก ── */
function InvStoreImportModal({ year, onSave, onClose }) {
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState('');
  const [parsed, setParsed] = useState(null);
  const [wrong, setWrong] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const months = monthsShort();

  const read = (rows, name = '') => {
    setErr(''); setWrong(null); setParsed(null);
    if (!isInventoryStoreSheet(rows)) {
      const other = whichImport([{ name: name || 'paste', rows }], K);
      if (other) { setWrong(other); return; }
      setErr(tr('ไม่พบชีท 8.1 Inventory by Store ในไฟล์')); return;
    }
    const r = parseInventoryStoreRows(rows, { year });
    setParsed(r);
    if (!r.stores.length) setErr(r.warnings.join(' · '));
  };
  /* ข้อความที่วางจาก Excel = tab-separated ทุกแถว (rowsFromText ของทะเบียนตัด 60 แถวแรกไว้ตรวจชนิดไฟล์ — ที่นี่ต้องครบทุกแถว) */
  const readText = () => read(String(text).replace(/^\ufeff/, '').split(/\r?\n/).map(l => l.split('\t').map(c => c.replace(/^"|"$/g, '').trim())), fileName);
  const pick = async (f) => {
    if (!f) return;
    setFileName(f.name); setErr(''); setWrong(null); setParsed(null);
    try {
      const XLSX = await import('xlsx');
      const book = XLSX.read(await f.arrayBuffer(), { type: 'array', cellDates: true });
      const grids = {};
      book.SheetNames.forEach((nm) => { grids[nm] = XLSX.utils.sheet_to_json(book.Sheets[nm], { header: 1, raw: true, defval: null, blankrows: false }); });
      const hit = book.SheetNames.find(nm => isInventoryStoreSheet(grids[nm]));
      if (!hit) {
        const other = whichImport(book.SheetNames.map(nm => ({ name: nm, rows: grids[nm] })), K);
        if (other) { setWrong(other); return; }
        setErr(tr('ไม่พบชีท 8.1 Inventory by Store ในไฟล์')); return;
      }
      read(grids[hit], f.name);
    } catch (e) { setErr(tr('อ่านไฟล์ไม่ได้: ') + (e?.message || e)); }
  };
  const nValues = parsed ? Object.values(parsed.values).reduce((a, x) => a + Object.keys(x).length, 0) : 0;
  const save = async () => {
    if (!parsed?.stores.length) { toast.error(tr('ไม่มีแถวที่จะนำเข้า')); return; }
    setBusy(true);
    const n = await onSave(parsed, fileName);
    setBusy(false);
    if (n > 0) { toast.success(`${tr('นำเข้าแล้ว')} ${n} ${tr('ค่า')} · ${parsed.stores.length} ${tr('คลัง')}`); onClose?.(); }
  };
  const td = { padding: '2px 6px', fontSize: 11.5, borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', textAlign: 'right' };
  return (
    <Modal title={<><Icon glyph="📥" size="1em" /> {tr(importLabel(K))} — {tr('ปี')} {year + 543}</>} width={1100} busy={busy} dirty={!!text || !!parsed} onClose={onClose}
      footer={<>
        <button type="button" className="pg-btn" onClick={onClose} disabled={busy}>{tr('ปิด')}</button>
        <BusyButton type="button" variant="primary" onClick={save} disabled={!parsed?.stores.length} busy={busy}>{tr('บันทึก')}</BusyButton>
      </>}>
      <ImportInfo k={K} compact />
      <div style={{ marginTop: 8, fontSize: 11.5, color: 'var(--muted)' }}>{tr('ลิงก์คลัง→หน่วยที่มีอยู่แล้วจะไม่ถูกเปลี่ยน · คลังใหม่ต้องมาผูกหน่วยเองหลังนำเข้า')}</div>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', marginTop: 8 }}>
        <input type="file" accept=".xlsx,.xlsm,.xls" onChange={e => pick(e.target.files?.[0] || null)} style={{ fontSize: 12 }} />
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('หรือ')}</span>
        <button type="button" className="pg-btn sm" onClick={readText} disabled={!text.trim()}>{tr('อ่านตาราง')}</button>
      </div>
      <textarea value={text} onChange={e => setText(e.target.value)} placeholder={tr('วางข้อความที่คัดลอกจากชีท 8.1 ที่นี่…')} rows={5}
        style={{ width: '100%', marginTop: 6, fontSize: 11.5, fontFamily: 'inherit', padding: 6, borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg2-surf)', color: 'var(--text)', boxSizing: 'border-box' }} />
      {err && <div style={{ marginTop: 6, color: 'var(--red)', fontSize: 12.5 }}>{err}</div>}
      {wrong && <div style={{ marginTop: 6 }}><WrongFileNote k={wrong} here={K} onGo={onClose} /></div>}
      {parsed?.warnings?.length > 0 && parsed.warnings.map((w, i) => <div key={i} style={{ marginTop: 4, fontSize: 12, color: 'var(--amber)' }}><Icon glyph="ℹ️" size="1em" /> {w}</div>)}
      {parsed && parsed.stores.length > 0 && (
        <>
          <div style={{ marginTop: 8, fontSize: 12.5, color: 'var(--text)' }}>
            <b>{parsed.stores.length}</b> {tr('คลัง')} · <b>{Object.keys(parsed.targets).length}</b> {tr('เป้า Commit/Target')} · <b>{nValues}</b> {tr('ค่ารายเดือน')}
            {parsed.months.length > 0 && <> ({parsed.months.map(m => tr(months[m - 1])).join(', ')})</>}
            {parsed.summary && !parsed.warnings.some(w => w.includes('≠')) && <span style={{ marginLeft: 8, color: 'var(--green)' }}>✓ {tr('ผลรวมตรงกับแถว Summary ของชีท')}</span>}
          </div>
          <div style={{ overflowX: 'auto', marginTop: 6, maxHeight: '42vh', overflowY: 'auto' }}>
            <table className="tbl-line" style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr>
                <th style={{ ...td, textAlign: 'left', color: 'var(--muted)' }}>{tr('คลัง')}</th><th style={{ ...td, textAlign: 'left', color: 'var(--muted)' }}>{tr('ชื่อคลัง')}</th>
                <th style={{ ...td, textAlign: 'left', color: 'var(--muted)' }}>{tr('ผู้ดูแล')}</th>
                <th style={{ ...td, color: 'var(--muted)' }}>Commit</th><th style={{ ...td, color: 'var(--muted)' }}>Target</th>
                {parsed.months.map(m => <th key={m} style={{ ...td, color: 'var(--muted)' }}>{tr(months[m - 1])}</th>)}
              </tr></thead>
              <tbody>
                {parsed.stores.map(s => (
                  <tr key={s.sloc}>
                    <td style={{ ...td, textAlign: 'left', fontWeight: 700 }}>{s.sloc}</td>
                    <td style={{ ...td, textAlign: 'left' }}>{s.name}</td>
                    <td style={{ ...td, textAlign: 'left', color: 'var(--muted)' }}>{s.manager}</td>
                    <td style={td}>{fmt(parsed.targets[s.sloc]?.commit_amount ?? null) || '–'}</td>
                    <td style={td}>{fmt(parsed.targets[s.sloc]?.target_amount ?? null) || '–'}</td>
                    {parsed.months.map(m => <td key={m} style={td}>{fmt(parsed.values[s.sloc]?.[m] ?? null) || '–'}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Modal>
  );
}
