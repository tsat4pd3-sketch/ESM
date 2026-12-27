/* 🔤 ค่าจริงของช่องตารางจากข้อความที่คนเห็น — ใช้กับ `<SortTable>` (2026-12-26 · ui-standard §5 "เรียงด้วยค่าจริง ห้ามเรียงตามตัวหนังสือ")
   คืน `null` (ช่องว่าง) หรือ `[ชนิด, ค่า]` · ชนิด 0 = ตัวเลข/ระยะเวลา · 1 = วันที่ · 2 = ข้อความ */
import { naturalCompare } from './listOrder.js';
import { MONTHS_SHORT_TH as TH, MONTHS_SHORT_EN as EN } from './dateFormat.js';

const monthNo = (s) => (TH.indexOf(s) + 1) || (EN.indexOf(s) + 1);
const when = (y, m, d, hh = 0, mi = 0) => [1, (((Number(y) || 0) * 100 + Number(m)) * 100 + Number(d)) * 10000 + Number(hh) * 100 + Number(mi)];
const HM = '(?:\\s+(\\d{1,2}):(\\d{2}))?';
const DMY = new RegExp(`^(\\d{1,2})/(\\d{1,2})/(\\d{4}|\\d{2})${HM}`);
const DM = new RegExp(`^(\\d{2})/(\\d{2})${HM}$`);
const DMON = new RegExp(`^(\\d{1,2})\\s+(\\S+?)(?:\\s+(\\d{4}|\\d{2}))?${HM}$`);
const ISO = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2}))?/;
const DUR = /^(?:([\d,.]+)\s*วัน)?\s*(?:([\d,.]+)\s*ชม\.?)?\s*(?:([\d,.]+)\s*(?:นาที|น\.))?$/;
const NUM = /^([+\-−]?)\s*[฿$]?\s*(\d[\d,]*(?:\.\d+)?)\s*([^\d\s/:.\-][^\d]*)?$/;
const n = (s) => Number(String(s || 0).replace(/,/g, ''));

export function parseCell(raw) {
  const s = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!s || /^[-–—]+$/.test(s)) return null;
  let m;
  if ((m = ISO.exec(s))) return when(m[1], m[2], m[3], m[4], m[5]);
  if ((m = DMY.exec(s)) && m[2] <= 12) return when(m[3], m[2], m[1], m[4], m[5]);
  if ((m = DM.exec(s)) && m[2] <= 12 && m[2] > 0) return when(0, m[2], m[1], m[3], m[4]);
  if ((m = DMON.exec(s)) && monthNo(m[2])) return when(m[3], monthNo(m[2]), m[1], m[4], m[5]);
  if ((m = DUR.exec(s))) return [0, n(m[1]) * 1440 + n(m[2]) * 60 + n(m[3])];
  if ((m = NUM.exec(s))) return [0, n(m[2]) * (m[1] && m[1] !== '+' ? -1 : 1)];
  return [2, s];
}

/** เทียบค่าจาก `parseCell` · `dir` 1 = น้อย→มาก · -1 = มาก→น้อย · ช่องว่างอยู่ท้ายเสมอทั้งสองทิศ */
export function compareCells(a, b, dir = 1) {
  if (!a || !b) return a ? -1 : b ? 1 : 0;
  if (a[0] !== b[0]) return (a[0] - b[0]) * dir;
  return (a[0] === 2 ? naturalCompare(a[1], b[1]) : a[1] - b[1]) * dir;
}
