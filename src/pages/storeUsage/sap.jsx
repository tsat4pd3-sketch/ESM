/* ══ 📥 Store Usage — นำเข้า / ส่งออกไฟล์ "Stock Usage" (Excel จาก SAP) · 26/12 ย้ายออกจาก StoreUsage.jsx ══
   เปิดจากปุ่ม อัพโหลด / ดาวน์โหลด ที่ คลัง › MAX/MIN + งบ · ตัวแกะไฟล์ = utils/storeUsageImport.js · เขียนผ่าน RPC `su_import`
   🔴 หมายเหตุใน ledger ต้องขึ้นต้นด้วย `IMPORT_NOTE` (ภาษาไทยเสมอ) — `monthStock()` ใช้แยก "ยอดตั้งต้นจากไฟล์" ออกจาก "การใช้" */
import { useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import BusyButton from '../../components/BusyButton';
import { ImportButton, ImportInfo, WrongFileNote } from '../../components/ImportKit';
import { checkWrite } from '../../utils/dbWrite';
import { askConfirm } from '../../utils/askConfirm';
import { fetchAllPages } from '../../utils/fetchByIds';
import { xlsxDocName } from '../../utils/csvDoc';
import { whichImport } from '../../utils/importRegistry';
import { addMonthsKey, stockStatus } from '../../utils/storeUsage';
import { buildStoreUsageImport, chunkRows, stockUsageAoa } from '../../utils/storeUsageImport';
import { IMPORT_NOTE } from '../../utils/suFlow';
import { toneVar } from '../../utils/statusTone';
import { tr } from '../../utils/i18n';
import { fmt, fmtTs } from './suUi';

/** 📤 ส่งออกตาราง Stock Usage ทุกหน่วยงาน (Excel) */
export async function exportStockUsage(fullName) {
  try {
    const res = await fetchAllPages(() => supabase.from('su_cc_items').select('id, cost_center, item_id, max_qty, min_qty, on_hand, dept_label, su_items(mat_no, name, uom, unit_price)'));
    if (res.error) { toast.error(`${tr('โหลดข้อมูลส่งออกไม่สำเร็จ')}: ${res.error}`); return; }
    const rows = res.rows.map(r => ({ dept_label: r.dept_label, mat_no: r.su_items?.mat_no, name: r.su_items?.name, uom: r.su_items?.uom,
      unit_price: r.su_items?.unit_price, max_qty: r.max_qty, min_qty: r.min_qty, cost_center: r.cost_center, on_hand: r.on_hand,
      status: stockStatus({ onHand: r.on_hand, max: r.max_qty, min: r.min_qty }) }))
      .sort((a, b) => String(a.dept_label || '').localeCompare(String(b.dept_label || ''), 'th') || String(a.mat_no).localeCompare(String(b.mat_no)));
    const XLSX = await import('xlsx');
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(stockUsageAoa(rows));
    ws['!cols'] = [18, 12, 44, 8, 10, 6, 12, 9, 7, 7, 13, 10].map(wch => ({ wch }));
    XLSX.utils.book_append_sheet(wb, ws, 'Stock Usage');
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
      ['Stock Usage', `${tr('ส่งออก')} ${fmtTs(new Date())} ${tr('โดย')} ${fullName || '-'}`],
      ['คงเหลือ', 'ยอดที่ระบบคิด (รับจากสโตร์ − บันทึกใช้ ± ตรวจนับ)'],
      ['Status', 'เกิน MAX = Over · 0 = Short · ต่ำกว่า MIN = Risk · เท่ากับ MIN = Wait PR · นอกนั้น Normal'],
      ['ช่องว่าง', 'ยังไม่มีข้อมูล (ไม่ใช่ 0)'],
      ...(res.truncated ? [['⚠', 'ข้อมูลเกินเพดานการดึง — ไฟล์นี้ไม่ครบ']] : []),
    ]), 'คำอธิบาย');
    XLSX.writeFile(wb, xlsxDocName('xlsx_store_usage', 'stock_usage'));
  } catch (e) {
    toast.error(`${tr('ส่งออก Excel ไม่สำเร็จ')}: ${e?.message || e}`);
  }
}

/** 📥 ป๊อปอัปนำเข้า — ดูผลแกะไฟล์ก่อนกดนำเข้าจริง */
export default function SapImport({ onDone }) {
  const fileRef = useRef(null);
  const [pv, setPv] = useState(null);           // ผลแกะไฟล์
  const [fileName, setFileName] = useState('');
  const [setOnHand, setSetOnHand] = useState(true);
  const [prog, setProg] = useState(null);       // { done, total }
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState(null);     // ไฟล์ผิดช่อง → คีย์ของจุดที่ถูก

  const onFile = async (e) => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setBusy(true); setPv(null); setWrong(null); setFileName(f.name);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await f.arrayBuffer());
      const sheets = {};
      for (const n of wb.SheetNames) sheets[n] = XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, defval: '', raw: true });
      const r = buildStoreUsageImport(sheets);
      const other = r.ok ? null : whichImport(Object.entries(sheets).map(([name, rows]) => ({ name, rows })), 'store_usage');
      if (other) setWrong(other);
      else if (!r.ok) toast.error(`${tr('อ่านไฟล์ไม่ได้')}: ${r.reason === 'no_stock_sheet' ? tr('ไม่พบชีต "Stock Usage …" หรือ "ms_usage"') : r.reason === 'no_month_blocks' ? tr('ไม่พบป้ายรอบ "จองผ่านระบบ …"') : tr('ไม่พบแถวหัวคอลัมน์ Material/MAX/MIN')}`);
      else setPv(r);
    } catch (err) {
      toast.error(`${tr('อ่านไฟล์ไม่สำเร็จ')}: ${err?.message || err}`);
    }
    setBusy(false);
  };

  const run = async () => {
    if (!pv) return;
    if (!await askConfirm({ title: `${tr('นำเข้า')} ${fileName}`,
      message: `${tr('ทะเบียน')} ${pv.items.length} · ${tr('สต็อกแผนก')} ${pv.cc.length} · ${tr('ประวัติ')} ${pv.hist.length} · Store Hub ${pv.store.length}\n${setOnHand && (pv.kind !== 'master' || pv.hasOnHand)
        ? tr('⚠ ยอดคงเหลือในระบบจะถูกตั้งตามไฟล์ (ลง ledger เป็น "ตรวจนับ")') : tr('ไม่แตะยอดคงเหลือ — อัพเดทเฉพาะทะเบียน/MAX/MIN/ประวัติ')}`, okLabel: tr('นำเข้า') })) return;
    const strip = (rows) => rows.map(r => { const { on_hand, ...rest } = r; return setOnHand ? r : rest; });
    const jobs = [
      ...chunkRows(pv.items, 1000).map(p => ({ p_items: p })),
      ...chunkRows(strip(pv.cc), 1000).map(p => ({ p_cc: p })),
      ...chunkRows(pv.hist, 1000).map(p => ({ p_hist: p })),
      ...(setOnHand ? chunkRows(pv.store, 1000).map(p => ({ p_store: p })) : []),
    ];
    setBusy(true);
    const tot = { items: 0, cc_rows: 0, balances_set: 0, history: 0, store_set: 0 };
    for (let i = 0; i < jobs.length; i++) {
      setProg({ done: i, total: jobs.length });
      const res = await supabase.rpc('su_import', { p_items: [], p_cc: [], p_hist: [], p_store: [], ...jobs[i], p_note: `${IMPORT_NOTE} ${fileName}` });
      if (!checkWrite(res, `${tr('นำเข้าชุดที่')} ${i + 1}/${jobs.length}`)) {
        toast.error(`${tr('หยุดที่ชุด')} ${i + 1}/${jobs.length} — ${tr('ชุดก่อนหน้าบันทึกไปแล้ว · แก้แล้วนำเข้าไฟล์เดิมซ้ำได้ (ทับค่าเดิม)')}`);
        setBusy(false); setProg(null); onDone?.(); return;
      }
      Object.keys(tot).forEach(k => { tot[k] += Number(res.data?.[k]) || 0; });
    }
    setBusy(false); setProg(null); setPv(null);
    toast.success(`${tr('นำเข้าแล้ว — ทะเบียน')} ${tot.items} · ${tr('สต็อกแผนก')} ${tot.cc_rows} (${tr('ตั้งยอด')} ${tot.balances_set}) · ${tr('ประวัติ')} ${tot.history} · Store Hub ${tot.store_set}`);
    onDone?.();
  };

  const iss = pv?.issues;
  const List = ({ title, rows, render, tone = 'warn' }) => rows?.length ? (
    <details style={{ fontSize: 13 }}>
      <summary style={{ cursor: 'pointer', color: toneVar(tone), fontWeight: 700 }}>{title} ({rows.length})</summary>
      <div style={{ maxHeight: 200, overflowY: 'auto', padding: '4px 0 4px 14px' }}>
        {rows.slice(0, 300).map((r, i) => <div key={i}>{render(r)}</div>)}
        {rows.length > 300 && <div style={{ color: 'var(--muted)' }}>{tr('… และอีก')} {rows.length - 300}</div>}
      </div>
    </details>) : null;

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 10 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <b>{tr('ไฟล์ Stock Usage (Excel)')}</b>
        <input ref={fileRef} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={onFile} />
        <ImportButton k="store_usage" busy={busy} onClick={() => fileRef.current?.click()} />
        {prog && <span style={{ fontSize: 12 }}>{tr('กำลังนำเข้า')} {prog.done}/{prog.total}…</span>}
      </div>
      {!pv && <ImportInfo k="store_usage" />}
      {wrong && <WrongFileNote k={wrong} here="store_usage" />}
      {pv && (
        <div style={{ display: 'grid', gap: 6 }}>
          <div style={{ fontSize: 13 }}>
            <b>{fileName}</b> · {tr('ชีต')} "{pv.sheetName}" · {pv.kind === 'master' ? tr('ไฟล์ทะเบียน MAX/MIN') : <>{tr('รอบ')} {pv.months[0]} → {pv.latestMonth}</>}
            <br />{tr('ทะเบียน')} {pv.items.length} · {tr('สต็อกแผนก')} {pv.cc.length} {tr('แถว')} ({new Set(pv.cc.map(c => c.cc)).size} CC){pv.kind !== 'master' && <> · {tr('ประวัติรายเดือน')} {pv.hist.length} · Store Hub {pv.store.length}</>}
            <br /><span style={{ color: 'var(--muted)' }}>{pv.kind === 'master'
              ? `${pv.hasOnHand ? tr('มียอดคงเหลือ (current) ในไฟล์') : tr('ไฟล์ไม่มียอดคงเหลือ (current ว่าง) — ไม่แตะยอดคงเหลือในระบบ')} · ${tr('รายการที่อยู่ในระบบแต่ไม่อยู่ในไฟล์ = คงไว้ ไม่ลบ')}`
              : `${tr('ยอดคงเหลือตั้งต้น = "คงเหลือ" ต้นเดือนถัดจากรอบล่าสุด')} (${addMonthsKey(pv.latestMonth, 1)})`} · {tr('ไม่นำเข้าชีต:')} {pv.skippedSheets.join(', ') || '—'}</span>
          </div>
          <List title={tr('คงเหลือติดลบในไฟล์ → ลงเป็น 0 (ต้องตรวจนับ)')} rows={iss.negative} render={r => `CC ${r.cc} · ${r.mat_no} ${r.name || ''} · ${tr('ไฟล์')} ${fmt(r.value)}`} tone="bad" />
          <List title={tr('CC + Material ซ้ำหลายแถว → รวมเป็นแถวเดียว (คงเหลือบวกกัน · MAX/MIN ใช้ค่าสูงกว่า)')} rows={iss.merged} render={r => `CC ${r.cc} · ${r.mat_no} · ${tr('แถว')} ${r.lines.join(', ')} · ${r.depts.join(' / ')}`} />
          <List title={tr('ราคาไม่ตรงกันระหว่างแถว → ใช้ราคาแถวแรก')} rows={iss.priceConflict} render={r => `${r.mat_no} ${r.name} · ${tr('ใช้')} ${fmt(r.kept)} (${tr('อีกแถว')} ${fmt(r.other)})`} />
          <List title={tr('Store Hub นับเป็นแพ็ค → แปลงเป็นชิ้น')} rows={iss.hubConverted} render={r => `${r.mat_no} ${r.name} · ${fmt(r.packs)} × ${fmt(r.factor)} = ${fmt(r.qty)} ${r.uom}`} tone="none" />
          <List title={tr('Store Hub ไม่มียอด → ข้าม (ไม่เดา 0)')} rows={iss.hubNoQty} render={r => `${r.mat_no} ${r.name}`} />
          <List title={tr('ไม่มี Cost Center → ข้าม')} rows={iss.noCc} render={r => `${tr('แถว')} ${r.line} · ${r.mat_no} · ${r.dept}`} tone="bad" />
          <List title={tr('MIN มากกว่า MAX → นำเข้าตามไฟล์ (ควรแก้ในไฟล์)')} rows={iss.minOverMax} render={r => `CC ${r.cc} · ${r.mat_no} ${r.name || ''} · MIN ${fmt(r.min)} / MAX ${fmt(r.max)}`} />
          {(pv.kind !== 'master' || pv.hasOnHand) && (
            <label style={{ fontSize: 13, display: 'flex', gap: 6, alignItems: 'center' }}>
              <input type="checkbox" checked={setOnHand} onChange={e => setSetOnHand(e.target.checked)} />
              {tr('ตั้งยอดคงเหลือ (แผนก + Store Hub) ตามไฟล์ — ใช้ตอนเริ่มระบบ/เทียบกับไฟล์ · หลังเริ่มใช้ระบบจริงให้เอาติ๊กออก')}
            </label>)}
          <div style={{ display: 'flex', gap: 8 }}>
            <BusyButton variant="primary" disabled={busy} onClick={run}>{tr('นำเข้า')}</BusyButton>
            <button className="pg-btn" disabled={busy} onClick={() => setPv(null)}>{tr('ยกเลิก')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
