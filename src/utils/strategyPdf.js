/* ══ 📘 กลยุทธ์ของกิจกรรม — ตัวช่วย PDF + อ่านแถว act_strategy (2026-11-28 · ดูคำอธิบายเต็มที่ `src/components/StrategyBook.jsx`) ══ */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';
import { uploadOpts } from './storageUpload';

export const STRATEGY_BUCKET = 'act-public';
export const STRATEGY_MAX_PAGES = 5;
const MAX_BYTES = 20 * 1024 * 1024;
const RATIO = 16 / 9;

export async function openPdf(src) {
  const pdfjs = await import('pdfjs-dist');
  if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
  return pdfjs.getDocument(typeof src === 'string' ? { url: src } : { data: src }).promise;
}

/** ตรวจไฟล์ก่อนอัป → { pages } หรือ { error } (ข้อความไทยพร้อมโชว์) */
export async function assertStrategyPdf(file) {
  if (file.type && file.type !== 'application/pdf') return { error: 'เลือกไฟล์ PDF' };
  if (file.size > MAX_BYTES) return { error: 'ไฟล์ใหญ่เกิน 20 MB' };
  let pdf;
  try { pdf = await openPdf(await file.arrayBuffer()); } catch { return { error: 'เปิดไฟล์ PDF นี้ไม่ได้' }; }
  if (pdf.numPages > STRATEGY_MAX_PAGES) return { error: `PDF มี ${pdf.numPages} หน้า · ได้ไม่เกิน ${STRATEGY_MAX_PAGES} หน้า` };
  for (let n = 1; n <= pdf.numPages; n++) {
    const v = (await pdf.getPage(n)).getViewport({ scale: 1 });
    if (Math.abs(v.width / v.height - RATIO) > RATIO * 0.02) return { error: `หน้า ${n} ไม่ใช่สัดส่วน 16:9 (แนวนอน)` };
  }
  return { pages: pdf.numPages };
}

/* ══ ✂️ เลือกหน้า (06/12 · loop smf01 · user "อัพโหลด PDF อ่านหน้าแล้วแสดง เพื่อให้เลือกอัพได้แค่ 5 หน้า") ══
   ไฟล์ต้นทางเกิน 5 หน้า / มีหน้าที่ไม่ใช่ 16:9 ⇒ จอโชว์ภาพย่อทุกหน้า (`PdfPagePicker`) ให้เลือก ≤ 5 หน้า
   แล้วประกอบ PDF ใหม่จากหน้าที่เลือก (jspdf · หน้าละรูป 1920px — ไม่ได้เพิ่ม lib ใหม่ ⇒ ข้อความใน PDF ใหม่เลือก/ค้นไม่ได้ จอแสดงผลเหมือนเดิม)
   · ต้นทาง ≤ 20 MB · ≤ 10 หน้า (06/12 user "ไฟล์ไม่ต้องใหญ่ขนาดนั้น บางที 10 หน้า ถ้าเกินก็ไม่ได้") — เกิน = ไม่รับ */
export const STRATEGY_SRC_MAX_PAGES = 10;
const OUT_W = 1920;
const isWide = (v) => Math.abs(v.width / v.height - RATIO) <= RATIO * 0.02;

/** ปิดไฟล์ที่เปิดด้วย `inspectPdf` (คืนหน่วยความจำ · pdfjs 6 ปิดที่ loadingTask) */
export const closePdf = (pdf) => { try { pdf?.loadingTask?.destroy?.(); } catch { /* ปิดไม่ได้ = ปล่อยให้ GC */ } };

/** เปิดไฟล์ต้นทาง → { pdf, pages: [{ n, wide }] } หรือ { error } · ผู้เรียกต้อง `closePdf(pdf)` เมื่อเลิกใช้ */
export async function inspectPdf(file) {
  if (file.type && file.type !== 'application/pdf') return { error: 'เลือกไฟล์ PDF' };
  if (file.size > MAX_BYTES) return { error: 'ไฟล์ใหญ่เกิน 20 MB' };
  let pdf;
  try { pdf = await openPdf(await file.arrayBuffer()); } catch { return { error: 'เปิดไฟล์ PDF นี้ไม่ได้' }; }
  if (pdf.numPages > STRATEGY_SRC_MAX_PAGES) {
    const n = pdf.numPages; closePdf(pdf);
    return { error: `PDF มี ${n} หน้า · รับไฟล์ไม่เกิน ${STRATEGY_SRC_MAX_PAGES} หน้า (แล้วเลือกใช้ได้ ${STRATEGY_MAX_PAGES} หน้า)` };
  }
  const pages = [];
  for (let n = 1; n <= pdf.numPages; n++) pages.push({ n, wide: isWide((await pdf.getPage(n)).getViewport({ scale: 1 })) });
  return { pdf, pages };
}

/** ต้องให้เลือกหน้าไหม (เกิน 5 หน้า หรือมีหน้าที่ไม่ใช่ 16:9) */
export const needsPagePick = (pages) => pages.length > STRATEGY_MAX_PAGES || pages.some(p => !p.wide);

/** ภาพย่อ 1 หน้า (data URL) */
export async function renderThumb(pdf, n, width = 320) {
  const page = await pdf.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: width / base.width });
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
  await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.8);
}

/** ประกอบ PDF ใหม่จากหน้าที่เลือก (เรียงตามเลขหน้าเดิม) → File */
export async function buildPdfFromPages(pdf, nums, fileName) {
  const { default: JsPDF } = await import('jspdf');
  const sorted = [...nums].sort((a, b) => a - b);
  let doc = null;
  for (const n of sorted) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: OUT_W / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    const fmt = [base.width, base.height];
    if (!doc) doc = new JsPDF({ orientation: 'landscape', unit: 'pt', format: fmt, compress: true });
    else doc.addPage(fmt, 'landscape');
    doc.addImage(canvas.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, base.width, base.height);
  }
  const stem = String(fileName || 'กลยุทธ์.pdf').replace(/\.pdf$/i, '').slice(0, 150);
  return new File([doc.output('blob')], `${stem} (หน้า ${sorted.join(',')}).pdf`, { type: 'application/pdf' });
}

/* ══ 📺 รูปหน้าสำเร็จ (05/12 · loop smf01 · ตอบเรื่อง "หน้า 5S บน webOS" ใน WORK-CLAIMS) ══════════════════════════
   pdfjs 6 ใช้ `Promise.withResolvers` (Cr119) · `structuredClone` (Cr98) ฯลฯ ⇒ จอ TV Chromium 94 เปิด PDF ไม่ได้
   (`color-mix()` ในชังก์ pdf เป็นแค่ style ของ popup คำอธิบายประกอบ — ไม่ได้ใช้ ไม่ใช่ตัวปัญหา)
   ⇒ ตอนอัปโหลด (คอมผู้ดูแล) เรนเดอร์ทุกหน้าเป็น JPEG 1600px เก็บข้าง PDF: `<file_path ไม่มี .pdf>-p<n>.jpg`
     จอดูโหลดรูปก่อน (ไม่ต้องโหลด pdfjs เลย) · ไม่มีรูป (ไฟล์เก่า) = ถอยไป pdfjs แล้ว "ซ่อม" (อัปรูปให้) ถ้าผู้ดูมีสิทธิ์เขียน
     · เบราว์เซอร์เก่า + ยังไม่มีรูป = เขียนบอกตรงๆ ว่าต้องให้ผู้ดูแลเปิดบนคอม 1 ครั้ง (ห้ามบอกว่า "ไฟล์เสีย") */
const IMG_W = 1600;
export const pageImagePath = (filePath, n) => `${String(filePath).replace(/\.pdf$/i, '')}-p${n}.jpg`;
export const pageImagePaths = (row) => (row?.file_path && row.pages > 0 ? Array.from({ length: row.pages }, (_, i) => pageImagePath(row.file_path, i + 1)) : []);
/** เบราว์เซอร์นี้รัน pdfjs ได้ไหม (จอ TV webOS = ไม่ได้) */
export const canRunPdfjs = () => typeof Promise.withResolvers === 'function' && typeof globalThis.structuredClone === 'function';

async function renderPages(pdf, as) {
  const out = [];
  for (let n = 1; n <= pdf.numPages; n++) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: IMG_W / base.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
    await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
    out.push(as === 'blob' ? await new Promise((ok, bad) => canvas.toBlob(b => (b ? ok(b) : bad(new Error('toBlob'))), 'image/jpeg', 0.85)) : canvas.toDataURL('image/jpeg', 0.85));
  }
  return out;
}

/** เรนเดอร์ PDF → JPEG ทุกหน้า แล้วอัปข้าง PDF · คืน { ok, err } (ไม่ toast เอง) */
export async function uploadStrategyPages(filePath, src) {
  try {
    const pdf = src?.numPages ? src : await openPdf(src);
    const blobs = await renderPages(pdf, 'blob');
    for (let i = 0; i < blobs.length; i++) {
      const up = await supabase.storage.from(STRATEGY_BUCKET).upload(pageImagePath(filePath, i + 1), blobs[i], uploadOpts({ contentType: 'image/jpeg', mutable: true, upsert: true }));
      if (up.error) return { ok: false, err: up.error.message };
    }
    return { ok: true, err: '' };
  } catch (e) { return { ok: false, err: String(e?.message || e) }; }
}

const imgLoads = (url) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(true); im.onerror = () => ok(false); im.src = url; });

/* ทุกหน้าเป็นรูป (≤ 5 หน้า) จำต่อ url — กลับมาแท็บเดิมไม่ต้องวาดใหม่
   @param row แถว act_strategy (url · file_path · pages) · @param heal ผู้ดูมีสิทธิ์เขียน = อัปรูปให้ถ้ายังไม่มี */
const pageCache = new Map();
export function pagesOf(row, { heal = false } = {}) {
  const url = row.url;
  if (!pageCache.has(url)) {
    pageCache.set(url, (async () => {
      const imgs = pageImagePaths(row).map(p => supabase.storage.from(STRATEGY_BUCKET).getPublicUrl(p).data.publicUrl);
      if (imgs.length && await imgLoads(imgs[0])) return imgs;
      if (!canRunPdfjs()) throw new Error('old');
      /* 02/12 user จอ "เปิดเอกสาร PDF ไม่ได้" — โหลดทั้งไฟล์เองก่อน (ไม่ให้ pdfjs ยิง Range request ไปที่ storage)
         + แยกสาเหตุให้จอบอกได้: ไม่พบไฟล์ / โหลดไม่ได้ / ไฟล์เปิดไม่ได้ (ห้ามล้มเงียบ) */
      let res;
      try { res = await fetch(url, { cache: 'no-store' }); } catch { throw new Error('net'); }
      if (!res.ok) throw new Error(res.status === 404 || res.status === 400 ? 'missing' : `http ${res.status}`);
      let pdf;
      try { pdf = await openPdf(new Uint8Array(await res.arrayBuffer())); } catch (e) { console.error('[strategyPdf]', e); throw new Error('parse'); }
      const out = await renderPages(pdf, 'url');
      if (heal && row.file_path) {
        uploadStrategyPages(row.file_path, pdf).then(r => { if (!r.ok) console.warn('[strategyPdf] เตรียมรูปสำหรับจอ TV ไม่สำเร็จ', r.err); });
      }
      return out;
    })().catch((e) => { pageCache.delete(url); throw e; }));
  }
  return pageCache.get(url);
}

/** ข้อความบนจอตามสาเหตุที่ `pagesOf` โยนมา */
export function strategyErrText(e) {
  const m = String(e?.message || '');
  if (m === 'missing') return 'ไม่พบไฟล์ PDF ในคลังเอกสาร · อัปโหลดใหม่ที่ Setting → กลยุทธ์';
  if (m === 'old') return 'จอนี้เป็นเบราว์เซอร์รุ่นเก่า (เช่น TV) เปิด PDF เองไม่ได้ และยังไม่มีรูปที่เตรียมไว้ · ให้ผู้ดูแลกิจกรรมเปิดหน้ากลยุทธ์นี้บนคอม 1 ครั้ง ระบบจะเตรียมรูปให้จอนี้อัตโนมัติ';
  if (m === 'net') return 'โหลดไฟล์ PDF ไม่ได้ · ตรวจการเชื่อมต่อแล้วกด รีเฟรช';
  if (m.startsWith('http ')) return `โหลดไฟล์ PDF ไม่ได้ (HTTP ${m.slice(5)})`;
  return 'ไฟล์ PDF นี้เปิดไม่ได้ · อัปโหลดไฟล์ใหม่ที่ Setting → กลยุทธ์';
}

/** กลยุทธ์ของกิจกรรม **ทุกปี** (30/11 · ประวัติรายปี · user "แต่ละปีกลยุทธ์เป็นยังไง") — { rows (ปีใหม่ → เก่า), err, loading, reload } */
export function useStrategies(code) {
  const [got, setGot] = useState({ key: null, rows: [], err: '' });
  const [tick, setTick] = useState(0);
  const key = `${code}|${tick}`;
  useEffect(() => {
    let alive = true;
    supabase.from('act_strategy').select('activity, year, url, file_path, file_name, pages, updated_at, updated_by_name').eq('activity', code).order('year', { ascending: false })
      .then(({ data, error }) => { if (alive) setGot({ key, rows: error ? [] : (data || []), err: error ? error.message : '' }); });
    return () => { alive = false; };
  }, [code, key]);
  const reload = useCallback(() => setTick(t => t + 1), []);
  return { rows: got.key === key ? got.rows : [], err: got.key === key ? got.err : '', loading: got.key !== key, reload };
}

/** ปีที่ควรเปิดก่อน: ปีนี้ถ้ามี · ไม่มี = ปีล่าสุดที่ไม่เกินปีนี้ · ไม่มีอีก = ปีแรกในรายการ */
export function defaultStrategyYear(rows, thisYear = new Date().getFullYear()) {
  if (!rows.length) return null;
  return (rows.find(r => r.year === thisYear) || rows.find(r => r.year < thisYear) || rows[0]).year;
}

/** ดาวน์โหลด PDF ด้วยชื่อไฟล์เดิม (ข้ามโดเมน storage ⇒ ต้องดึงเป็น blob ก่อน — <a download> ข้ามโดเมนไม่ทำงาน) */
export async function downloadStrategy(row) {
  const res = await fetch(row.url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const blob = await res.blob();
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = row.file_name || `strategy-${row.activity}-${row.year}.pdf`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
