/* 🏭 Planning แบ่งหน่วยตาม "พื้นที่ผลิต" (2026-12-09 · คำสั่ง user — ผัง Std Inbound: Planning › พื้นที่ผลิต P4xx)
   แหล่งเดียว = ทะเบียนรหัสคลัง SAP (`storage_locations` ชนิด production) ที่ผูก `line_names` ไว้แล้ว — ห้ามพิมพ์รายชื่อพื้นที่เองในหน้า
   · พื้นที่ที่ยังไม่ผูกไลน์ = ไม่เป็นหน่วย (หน่วยว่าง = จอโกหก) จนกว่าจะผูกที่ /line-stock › ตั้งค่า › พื้นที่ SAP
   · ไลน์ลูกตกทอดพื้นที่จากไลน์แม่ (`parent_line_name`) — ทะเบียนมักผูกแค่ชื่อแม่ */
import { slocKindGuess } from './storageLoc.js';

/** พื้นที่ผลิตที่ใช้เป็นหน่วยได้ — `[{ code, name, lineNames:Set }]` เรียงตามทะเบียน */
export function productionAreas(slocs = []) {
  return (slocs || [])
    .filter(s => s && s.is_active !== false)
    .filter(s => (s.kind || slocKindGuess(s.code)) === 'production')
    .map(s => ({ code: String(s.code), name: s.name || '', lineNames: new Set((s.line_names || []).map(n => String(n).trim()).filter(Boolean)) }))
    .filter(a => a.lineNames.size > 0);
}

/** ไลน์ (จากทะเบียนไลน์) ที่อยู่ในพื้นที่ — ตรงชื่อ หรือไลน์แม่ตรงชื่อ · area null = ทุกไลน์ */
export function linesInArea(area, lines = []) {
  if (!area) return lines;
  return lines.filter(l => area.lineNames.has(String(l.name || '').trim())
    || (l.parent_line_name && area.lineNames.has(String(l.parent_line_name).trim())));
}

/** ป้ายหน่วย "P401 · พื้นที่ผลิต 1" */
export const areaLabel = (a) => (a.name ? `${a.code} · ${a.name}` : a.code);
