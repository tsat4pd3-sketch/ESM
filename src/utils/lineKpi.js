/* 🎯 KPI ของไลน์บนจอรายไลน์ (ผังรวมโรงงาน ฯลฯ) — 2026-12-04 · คำสั่ง user
   "ให้ตัดสินตาม KPI — ผ่าน Target เขียว · ผ่าน Commitment เหลือง · ตก แดง"

   KPI ทางการตั้งไว้ระดับส่วนงาน/แผนก (บางตัวลึกถึงไลน์) ⇒ ไลน์หนึ่งต้องหา "นิยามที่ครอบไลน์นี้
   และแคบที่สุด" ตามลำดับ ไลน์ → กลุ่มไลน์ → แผนก → ส่วนงาน → โรงงาน
   · เลือก KPI ตัวไหนด้วย `kpi_catalog.board_slot` (ทะเบียนบอกเอง · ห้ามจับคู่ด้วยชื่อ — kpiSetup §boardSlotOf)
   · การครอบใช้ `scopeCovers()` (รู้เรื่อง CC → หน่วยเจ้าของ · การปิดตกทอด) — ห้ามเขียนไล่ผังเองที่นี่
   · แถวที่ไม่มีทั้ง Target และ Commitment = "ยังไม่ตั้งเป้า" ไม่นับเป็นนิยาม
   · 🔴 ระดับเดียวกันมีหลายแถวและบาร์ไม่เท่ากัน = `conflict` **ห้ามเดาว่าตัวไหนถูก** (จอต้องเขียนบอก)
   · การตัดสินสีทำที่ผู้เรียกด้วย `scoreDef(value, def)` (kpiSetup.js) — ที่นี่แค่หานิยาม */
import { scopeCovers, scopeOfDef, canonicalScope, isPlant } from './orgScope.js';
import { scopeLevel, boardSlotOf, defBars } from './kpiSetup.js';

/** ไลน์/กลุ่มไลน์ในผัง → ขอบเขต · ไม่อยู่ในผัง = null (ผู้เรียกต้องเขียนบอก ไม่ใช่เทียบกับโรงงานเงียบๆ) */
export function lineScopeOf(index, name) {
  if (!index?.has || !name) return null;
  if (index.has('line', name)) return { kind: 'line', value: name };
  if (index.has('line_group', name)) return { kind: 'line_group', value: name };
  return null;
}

const hasBars = (d) => { const b = defBars(d); return b.target_value != null || b.commit_value != null; };
const barsKey = (d) => { const b = defBars(d); return [b.target_compare, b.target_value, b.commit_compare, b.commit_value].join('|'); };
/* ความลึกของขอบเขตนิยาม — CC ที่มีหน่วยเจ้าของ = ความลึกของหน่วยเจ้าของ · CC ลอย = null (เทียบความลึกไม่ได้) */
const depthOf = (index, d) => {
  const sc = canonicalScope(index, scopeOfDef(d));
  if (isPlant(sc)) return 0;
  return scopeLevel(sc.kind)?.depth ?? null;
};

/**
 * หานิยาม KPI ของไลน์สำหรับช่องบอร์ดหนึ่ง (`board_slot` เช่น 'oee' · 'ppm')
 * @returns {{ def: object|null, state: 'ok'|'none'|'conflict'|'no_scope'|'unreadable', candidates?: object[] }}
 *   none = ไม่มีนิยามที่ตั้งเป้าแล้วครอบไลน์นี้ · no_scope = ไลน์ไม่อยู่ในผังองค์กร · unreadable = โหลดนิยาม/ผังไม่ได้
 */
export function kpiDefForLine({ defs, index, lineName, slot }) {
  if (!index || !Array.isArray(defs)) return { def: null, state: 'unreadable' };
  const sel = lineScopeOf(index, lineName);
  if (!sel) return { def: null, state: 'no_scope' };
  const cand = defs.filter(d => d && d.is_active !== false && boardSlotOf(d) === slot && hasBars(d)
    && scopeCovers(index, scopeOfDef(d), sel));
  if (!cand.length) return { def: null, state: 'none' };
  const depths = cand.map(d => depthOf(index, d));
  const known = depths.filter(x => x != null);
  const maxD = known.length ? Math.max(...known) : null;
  // ระดับลึกสุด + CC ลอย (เทียบความลึกไม่ได้ ⇒ ต้องตรงกับตัวที่เลือกด้วย ไม่งั้นถือว่าขัดกัน)
  const top = cand.filter((d, i) => depths[i] == null || depths[i] === maxD);
  if (new Set(top.map(barsKey)).size > 1) return { def: null, state: 'conflict', candidates: top };
  return { def: top[0], state: 'ok' };
}

/** ป้ายสั้นบอกว่าทำไมตัดสินไม่ได้ — ให้ทุกจอเขียนเหมือนกัน */
export const LINE_KPI_STATE_TEXT = {
  none: 'ยังไม่ตั้ง KPI',
  conflict: 'KPI ซ้ำ (เป้าไม่ตรงกัน)',
  no_scope: 'ไลน์ไม่อยู่ในผังองค์กร',
  unreadable: 'โหลด KPI ไม่ได้',
};
