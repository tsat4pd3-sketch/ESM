/* ══ 📘 กลยุทธ์ของกิจกรรม — ตัวช่วย PDF + อ่านแถว act_strategy (2026-11-28 · ดูคำอธิบายเต็มที่ `src/components/StrategyBook.jsx`) ══ */
import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../supabaseClient';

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

/* ทุกหน้าเป็นรูป (≤ 5 หน้า) จำต่อ url — กลับมาแท็บเดิมไม่ต้องวาดใหม่ */
const pageCache = new Map();
export function pagesOf(url) {
  if (!pageCache.has(url)) {
    pageCache.set(url, (async () => {
      /* 02/12 user จอ "เปิดเอกสาร PDF ไม่ได้" — โหลดทั้งไฟล์เองก่อน (ไม่ให้ pdfjs ยิง Range request ไปที่ storage)
         + แยกสาเหตุให้จอบอกได้: ไม่พบไฟล์ / โหลดไม่ได้ / ไฟล์เปิดไม่ได้ (ห้ามล้มเงียบ) */
      let res;
      try { res = await fetch(url, { cache: 'no-store' }); } catch { throw new Error('net'); }
      if (!res.ok) throw new Error(res.status === 404 || res.status === 400 ? 'missing' : `http ${res.status}`);
      let pdf;
      try { pdf = await openPdf(new Uint8Array(await res.arrayBuffer())); } catch (e) { console.error('[strategyPdf]', e); throw new Error('parse'); }
      const out = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const base = page.getViewport({ scale: 1 });
        const viewport = page.getViewport({ scale: 1600 / base.width });
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(viewport.width); canvas.height = Math.round(viewport.height);
        await page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport }).promise;
        out.push(canvas.toDataURL('image/jpeg', 0.9));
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
