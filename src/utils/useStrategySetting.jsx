/* ══ 📘 Setting → กลยุทธ์ (ทุกกิจกรรม · 28/11 · 30/11 ประวัติรายปี) — คืน { tools, body, reload } ให้หน้าวาง (ดู `src/components/StrategyBook.jsx`) ══
   30/11 (คำสั่ง user "ถ้าอัพปีถัดไปละ มันต้องเป็นประวัติไว้ด้วยว่าแต่ละปีกลยุทธ์เป็นยังไง · เพิ่ม แก้ไข ลบ ดาวน์โหลด อัพโหลด"):
   · 1 แถว / กิจกรรม / ปี (act_strategy คีย์ activity+year) · ตารางประวัติทุกปี + พรีวิว e-book ของปีที่เลือก
   · Tool Bar: ➕ เพิ่ม = ปีใหม่ (เลือกปี → เลือก PDF) · ✏️ แก้ไข = เปลี่ยนไฟล์ของปีที่เลือก · 🗑 ลบ = ลบปีที่เลือก
     · 📤 ดาวน์โหลด (ปุ่ม export) = PDF ของปีที่เลือก · 📥 อัปโหลด (ปุ่ม import) = เลือกปี → PDF (ปีที่มีแล้ว = ถามก่อนทับ)
   · ตรวจไฟล์เดิม: PDF · ≤ 20 MB · 1–5 หน้า · 16:9 · ไฟล์เก่าของปีเดียวกันลบหลังแถวใหม่บันทึกสำเร็จเท่านั้น
   · ✂️ 06/12 ไฟล์เกิน 5 หน้า / มีหน้าไม่ใช่ 16:9 ⇒ เปิด `PdfPagePicker` ให้เลือก ≤ 5 หน้า แล้วอัป PDF ที่ประกอบใหม่ (`buildPdfFromPages`) */
import { useRef, useState } from 'react';
import SortTable from '../components/SortTable';
import { supabase } from '../supabaseClient';
import { toast } from '../components/Toast';
import { Book } from '../components/StrategyBook';
import PdfPagePicker from '../components/PdfPagePicker';
import Modal from '../components/Modal';
import { tr } from './i18n';
import { uploadOpts, withMime } from './storageUpload';
import { checkWrite, checkWriteRows } from './dbWrite';
import { askConfirm } from './askConfirm';
import { actorFields } from './actorStamp';
import { fmtDateTime, yearDisplay } from './dateFormat';
import { STRATEGY_BUCKET as BUCKET, STRATEGY_MAX_PAGES, assertStrategyPdf, buildPdfFromPages, closePdf, inspectPdf, needsPagePick, defaultStrategyYear, downloadStrategy, pageImagePaths, uploadStrategyPages, useStrategies } from './strategyPdf';
import ActFilterBar from '../components/ActFilterBar';

/* ขนาด/ระยะ/หัว sticky ของเซลล์มาจาก `table.rec-list` (UI-CONVENTIONS §6.25 · 17/12) — ที่นี่เหลือแค่เส้นคั่นกับการจัดชิด */
const th = { textAlign: 'left', borderBottom: '1px solid var(--border)' };
const td = { borderTop: '1px solid var(--border)' };
const sel = { width: 'auto', padding: '6px 10px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 13 };

export default /** Setting → กลยุทธ์ · คืน { tools, body, reload } — หน้าเอา tools ไปวางที่ Tool Bar */
function useStrategySetting(code, title, canEdit, extra) {
  /* `extra` (26/12 · ตั้งค่ารายปีของกิจกรรมที่ตรวจพื้นที่) = { rows: [{ year, … }], cols: [{ label, width, get }], open(year|null) }
     ⇒ 1 ตารางต่อปี: ปีที่มีไฟล์หรือมีค่าอย่างใดอย่างหนึ่ง · เพิ่ม/แก้ไข เปิด popup ของผู้เรียก */
  const s = useStrategies(code);
  const file = useRef(null);
  const target = useRef(null);            // ปีที่กำลังจะอัปโหลด (ตั้งก่อนเปิดหน้าต่างเลือกไฟล์)
  const [busy, setBusy] = useState(false);
  const [pick, setPick] = useState(null);
  const [ask, setAsk] = useState(null);   // { year, label } = หน้าต่างเลือกปีก่อนอัปโหลด
  const [picker, setPicker] = useState(null);   // { file, year, pdf, pages } = หน้าต่างเลือกหน้า
  const thisYear = new Date().getFullYear();
  const list = extra ? [...new Set([...s.rows, ...extra.rows].map(r => r.year))].sort((a, b) => b - a)
    .map(y => s.rows.find(r => r.year === y) || { year: y }) : s.rows;
  const year = list.some(r => r.year === pick) ? pick : defaultStrategyYear(list);
  const row = s.rows.find(r => r.year === year) || null;

  const remove = async () => {
    if (!row || !await askConfirm(`${tr('ลบเอกสารกลยุทธ์')} ${title} ${tr('ปี')} ${yearDisplay(row.year)} "${row.file_name || 'PDF'}" ?`)) return;
    const res = await supabase.from('act_strategy').delete().eq('activity', code).eq('year', row.year).select('activity');
    if (!checkWriteRows(res, tr('ลบกลยุทธ์'))) return;
    if (row.file_path) { const rm = await supabase.storage.from(BUCKET).remove([row.file_path, ...pageImagePaths(row)]); checkWrite(rm, tr('ลบไฟล์ PDF')); }
    toast.success(`${tr('ลบเอกสารกลยุทธ์ปี')} ${yearDisplay(row.year)} ${tr('แล้ว')}`);
    setPick(null); s.reload();
  };

  const upload = async (f, y) => {
    setBusy(true);
    try {
      const ok = await assertStrategyPdf(f);
      if (ok.error) { toast.error(tr(ok.error)); return; }
      const old = s.rows.find(r => r.year === y) || null;
      const path = `strategy/${code}/${y}-${Date.now()}.pdf`;
      // MIME ต้องอยู่ที่ blob.type — PDF ที่ type ว่าง (ตัวจัดการไฟล์ Windows/Android) ถังจะเห็น octet-stream แล้วปฏิเสธ
      const up = await supabase.storage.from(BUCKET).upload(path, withMime(f, path), uploadOpts());
      if (up.error) { toast.error(`${tr('อัปโหลดไม่สำเร็จ')}: ${up.error.message}`); return; }
      const url = supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
      const a = actorFields();
      const res = await supabase.from('act_strategy').upsert([{
        activity: code, year: y, url, file_path: path, file_name: f.name.slice(0, 200), pages: ok.pages, updated_at: new Date().toISOString(),
        ...(a.updated_by_name ? { updated_by_name: a.updated_by_name } : {}), ...(a.updated_by_uid ? { updated_by: a.updated_by_uid } : {}),
      }], { onConflict: 'activity,year' }).select('activity');
      if (!checkWriteRows(res, tr('บันทึกกลยุทธ์'))) { await supabase.storage.from(BUCKET).remove([path]); return; }
      /* ไฟล์เก่าของปีเดียวกัน: ลบหลังแถวใหม่บันทึกสำเร็จแล้วเท่านั้น (ลบพลาด = ไฟล์ค้าง ไม่กระทบจอ) */
      if (old?.file_path && old.file_path !== path) await supabase.storage.from(BUCKET).remove([old.file_path, ...pageImagePaths(old)]);
      /* 📺 รูปหน้าสำเร็จสำหรับจอ TV (Cr94 รัน pdfjs ไม่ได้) — ล้ม = จอคอมยังเปิดได้ · ผู้ดูแลเปิดดูครั้งถัดไประบบอัปให้อีกรอบ */
      const img = await uploadStrategyPages(path, await f.arrayBuffer());
      if (!img.ok) toast.error(`${tr('เตรียมรูปสำหรับจอ TV ไม่สำเร็จ (จอคอมเปิดได้ปกติ)')}: ${img.err}`);
      toast.success(`${tr('บันทึกกลยุทธ์ปี')} ${yearDisplay(y)} · ${ok.pages} ${tr('หน้า')}`);
      setPick(y); s.reload();
    } finally { setBusy(false); }
  };

  /* ไฟล์ที่เลือกมา: ≤ 5 หน้าและ 16:9 ทุกหน้า = อัปเลย · ไม่งั้นเปิดหน้าต่างเลือกหน้า */
  const prepare = async (f, y) => {
    setBusy(true);
    let r;
    try { r = await inspectPdf(f); } finally { setBusy(false); }
    if (r.error) { toast.error(tr(r.error)); return; }
    if (!needsPagePick(r.pages)) { closePdf(r.pdf); upload(f, y); return; }
    if (!r.pages.some(p => p.wide)) { closePdf(r.pdf); toast.error(tr('PDF นี้ไม่มีหน้าสัดส่วน 16:9 (แนวนอน) เลย')); return; }
    setPicker({ file: f, year: y, pdf: r.pdf, pages: r.pages });
  };
  const closePicker = () => { closePdf(picker?.pdf); setPicker(null); };
  const confirmPick = async (nums) => {
    if (!picker) return;
    setBusy(true);
    let out;
    try { out = await buildPdfFromPages(picker.pdf, nums, picker.file.name); }
    catch (e) { toast.error(`${tr('สร้าง PDF จากหน้าที่เลือกไม่สำเร็จ')}: ${e?.message || e}`); setBusy(false); return; }
    const y = picker.year;
    closePicker();
    setBusy(false);
    upload(out, y);
  };

  /* เลือกไฟล์ให้ปี y · ปีที่มีเอกสารแล้วจากปุ่มเพิ่ม/อัปโหลด = ถามก่อนทับ */
  const chooseFile = async (y, confirmReplace) => {
    if (confirmReplace && s.rows.some(r => r.year === y)
      && !await askConfirm(`${tr('ปี')} ${yearDisplay(y)} ${tr('มีเอกสารกลยุทธ์แล้ว — อัปโหลดไฟล์ใหม่ทับ?')}`)) return;
    target.current = y;
    file.current?.click();
  };
  const nextYear = list.some(r => r.year === thisYear) ? Math.max(...list.map(r => r.year)) + 1 : thisYear;
  const download = async () => {
    if (!row) return;
    try { await downloadStrategy(row); } catch (e) { toast.error(`${tr('ดาวน์โหลดไม่สำเร็จ')}: ${e.message}`); }
  };

  const why = !canEdit ? 'ไม่มีสิทธิ์แก้กลยุทธ์' : busy ? 'กำลังอัปโหลด…' : null;
  /* ป้ายเป็นไทยล้วน — ToolBar แปลตอนวาด */
  const tools = [
    ...(extra ? [
      { key: 'add', label: 'เพิ่ม', onClick: () => extra.open(nextYear, true), disabled: busy, why: why || '' },
      { key: 'edit', label: 'แก้ไข', onClick: () => extra.open(year, false), disabled: busy || !year, why: why || 'ยังไม่มีรายการ กดเพิ่ม' },
    ] : [
    { key: 'add', label: 'เพิ่มกลยุทธ์ปีใหม่', onClick: () => setAsk({ year: nextYear, label: 'เพิ่มกลยุทธ์ปีใหม่' }), disabled: !canEdit || busy, why: why || '' },
    { key: 'edit', label: 'เปลี่ยนไฟล์ของปีที่เลือก', onClick: () => row && chooseFile(row.year, false), disabled: !canEdit || busy || !row, why: why || 'ยังไม่มีเอกสาร — ใช้ปุ่มเพิ่ม' },
    ]),
    { key: 'delete', label: 'ลบกลยุทธ์ปีที่เลือก', onClick: remove, disabled: !canEdit || busy || !row, why: why || 'ยังไม่มีเอกสาร' },
    { key: 'export', label: 'ดาวน์โหลด PDF ปีที่เลือก', onClick: download, disabled: !row, why: 'ยังไม่มีเอกสาร' },
    { key: 'import', label: 'อัปโหลด PDF', onClick: () => setAsk({ year: row?.year ?? thisYear, label: 'อัปโหลด PDF' }), disabled: !canEdit || busy, why: why || '' },
  ];

  const years = Array.from({ length: 9 }, (_, i) => thisYear + 2 - i);   // ปีหน้า 2 ปี → ย้อนหลัง 6 ปี
  const body = (
    <>
      <ActFilterBar />
      <input ref={file} type="file" accept="application/pdf,.pdf" hidden aria-label={tr('ไฟล์ PDF กลยุทธ์')}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f && target.current) prepare(f, target.current); }} />
      {s.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{s.err}</div>}
      {busy && <div style={{ fontSize: 13, color: 'var(--blue)' }}>{tr('กำลังตรวจและอัปโหลด PDF…')}</div>}
      {picker && <PdfPagePicker pdf={picker.pdf} pages={picker.pages} fileName={picker.file.name} max={STRATEGY_MAX_PAGES} busy={busy} onCancel={closePicker} onConfirm={confirmPick} />}
      {!canEdit && <div style={{ fontSize: 12, color: 'var(--amber)' }}>{tr('ดูอย่างเดียว — บัญชีนี้ยังไม่มีสิทธิ์แก้กลยุทธ์')}</div>}
      {/* ประวัติรายปี (คลิกแถว/Enter = เลือกปี · ดับเบิลคลิก = ดาวน์โหลด) · ตาราง `.rec-list` ใช้ร่วมทุกหน้ากิจกรรม
          ไม่มีช่องค้นหาโดยตั้งใจ: 1 แถวต่อปี (เลือกปีได้ 9 ปี) — ค้นหาในลิสต์ขนาดนี้ไม่ช่วยอะไร */}
      <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: extra ? 'auto' : 'hidden', flexShrink: 0 }}>
        <SortTable className="rec-list" style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead><tr>
            <th style={{ ...th, width: 90 }}>{tr('ปี')}</th><th style={th}>{tr('ไฟล์')}</th><th style={{ ...th, width: 70, textAlign: 'right' }}>{tr('หน้า')}</th>
            {extra ? extra.cols.map(c => <th key={c.label} style={{ ...th, width: c.width }}>{tr(c.label)}</th>) : <><th style={{ ...th, width: 150 }}>{tr('อัปเดตล่าสุด')}</th><th style={{ ...th, width: 200 }}>{tr('โดย')}</th></>}
          </tr></thead>
          <tbody>
            {s.loading ? <tr><td colSpan={3 + (extra ? extra.cols.length : 2)} style={{ ...td, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</td></tr>
              : !list.length ? <tr><td colSpan={3 + (extra ? extra.cols.length : 2)} style={{ ...td, color: 'var(--muted)' }}>{tr('ยังไม่มีเอกสารกลยุทธ์ — กด เพิ่ม บน Tool Bar เพื่ออัปโหลด PDF (16:9 · ไม่เกิน 10 หน้า · ไม่เกิน 20 MB · เกิน 5 หน้าเลือกหน้าได้)')}</td></tr>
              : list.map(r => {
                const on = r.year === year;
                return (
                  <tr key={r.year} onClick={() => setPick(r.year)} onDoubleClick={extra ? () => extra.open(r.year, false) : download} aria-selected={on} tabIndex={0}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setPick(r.year); } }}
                    style={{ cursor: 'pointer', background: on ? 'var(--accent-dim)' : undefined, boxShadow: on ? 'inset 3px 0 0 var(--accent)' : undefined }}>
                    <td style={{ ...td, fontWeight: 700 }}>{yearDisplay(r.year)}</td>
                    <td style={td}>{r.url ? r.file_name || tr("กลยุทธ์.pdf") : '-'}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{r.pages}</td>
                    {extra ? extra.cols.map(c => <td key={c.label} style={{ ...td, textAlign: 'center' }}>{c.get(extra.rows.find(x => x.year === r.year))}</td>)
                      : <><td style={td}>{fmtDateTime(r.updated_at)}</td><td style={td}>{r.updated_by_name || '-'}</td></>}
                  </tr>
                );
              })}
          </tbody>
        </SortTable>
      </div>
      {row && <Book key={row.url} row={row} title={`${title} ${yearDisplay(row.year)}`} />}
      {ask && (
        <Modal title={tr(ask.label)} width={380} onClose={() => setAsk(null)}
          footer={<>
              <button type="button" className="pg-btn" onClick={() => setAsk(null)}>{tr('ยกเลิก')}</button>
              <button type="button" className="pg-btn" style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }} onClick={() => { const y = ask.year; setAsk(null); chooseFile(y, true); }}>{tr('เลือกไฟล์ PDF')}</button>
          </>}>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13 }}>
              {tr('กลยุทธ์ของปี')}
              <select style={sel} value={ask.year} onChange={e => setAsk(a => ({ ...a, year: Number(e.target.value) }))}>
                {years.map(y => <option key={y} value={y}>{yearDisplay(y)}{s.rows.some(r => r.year === y) ? ` · ${tr('มีเอกสารแล้ว')}` : ''}</option>)}
              </select>
            </label>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>{tr('PDF สัดส่วน 16:9 · ไม่เกิน 10 หน้า · ไม่เกิน 20 MB · เกิน 5 หน้า = เลือกหน้าที่จะใช้ (ไม่เกิน 5 หน้า)')}</div>
        </Modal>
      )}
    </>
  );
  return { tools, body, reload: s.reload, rows: s.rows, prepare };
}
