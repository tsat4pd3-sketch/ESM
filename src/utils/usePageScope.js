import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { mergeParams } from './useTabParam';
import { parseScopeKey } from './orgScope';
import { getAncestorNames } from './lineHierarchy';

/* ══ usePageScope — "หน้านี้กำลังดูขอบเขตไหน" เก็บที่ URL ที่เดียว (2026-11-30 · คำสั่ง user) ══════
 *
 * ที่มา: user ทัก *"dropdown มันควรจะลิ้งกันไม่ต้องมาเลือกทั้งสองที่สิ"* แล้วตามด้วย
 *        *"ดูหน้าอื่นด้วยว่ามี dropdown ซ้ำซ้อนแบบนี้อีกมั้ย"* → *"แก้ให้ลิ้งกันทั้งหมดเลย"*
 *   วัดก่อนแก้ (harness `audit/dupfilter.mjs` + คลิกจริง):
 *     · ช่องซ้ำ "บนจอเดียวกัน" ทั้งระบบ = เหลือ 0 (เคส /oee-analytics แก้ไปแล้ว)
 *     · ของจริงที่เหลือคือ **สลับแท็บแล้วตัวกรองขอบเขตหาย** — แต่ละแท็บถือ state ของตัวเอง
 *       `/oee-analytics` 3 ชุด · `/report` 6 ชุด · `/line-stock` 3 ชุด · `/quality-control` 3 ชุด
 *       แย่สุดคือ `/report`: แท็บ unmount แล้ว state หาย ⇒ **กลับมาแท็บเดิมก็ยังต้องเลือกใหม่**
 *
 * 🔴 กติกา (เหมือน `useTimeRange` / `useTabParam` เป๊ะ):
 *    **สิ่งที่ผู้ใช้เห็นว่า "ตัวเองกำลังดูอะไรอยู่" ต้องอยู่ใน URL** ⇒ สลับแท็บ/รีเฟรช/แชร์ลิงก์แล้วอยู่ที่เดิม
 *    ห้ามเก็บใน `useState` ของแท็บ (แท็บ unmount = หาย) และห้ามมี state ขอบเขตชุดที่ 2 ในหน้าเดียวกัน
 *
 * param ที่ใช้: `?section=` `?dept=` `?line=` `?unit=` (ชุดเดิมของ /oee-analytics — ลิงก์เก่าจากบอร์ดอื่นยังใช้ได้)
 *   · `?scope=<kind>:<value>` (รูปของ `/report` · `parseScopeKey`) อ่านเป็น **ค่าตั้งต้น** ให้ด้วย
 *   · `dept` = **ไลน์แม่/กลุ่มไลน์** (ไม่ใช่แผนกองค์กร) · `unit` = แผนกตามผังองค์กร — คนละแกน
 *
 * 🔴 `set()` รับรูปเดียวกับ `onChange` ของ `<LineScopeSelect>` เป๊ะ — ห้ามเขียนกติกาแปลงชุดที่ 2
 *    (เขียนเองในหน้า = ช่องขอบเขตโชว์ไม่ตรงกับที่การ์ด/ตารางกรองจริง · บั๊กที่เพิ่งแก้ไปรอบ 27-30/11)
 */
export default function usePageScope(opts = {}) {
  const { param = {} } = opts;
  const P = { section: 'section', dept: 'dept', line: 'line', unit: 'unit', part: 'part', scope: 'scope', ...param };
  const [sp, setSp] = useSearchParams();

  /* `?scope=kind:value` = รูปที่บอร์ดอื่นเจาะเข้ามา (จอวนหน้า · /dept-dashboard) — แปลงเป็น 4 ช่อง
     🔴 ใช้เฉพาะตอน 4 ช่องยังว่าง: ถ้าคนเลือกเองแล้ว ค่าที่เลือกต้องชนะลิงก์เดิมเสมอ */
  const seed = useMemo(() => {
    const raw = sp.get(P.scope);
    if (!raw) return null;
    const sc = parseScopeKey(raw);
    if (sc?.kind === 'section') return { section: sc.value, dept: '', line: '', unit: '' };
    if (sc?.kind === 'department') return { section: '', dept: '', line: '', unit: sc.value };
    if (sc?.kind === 'line' || sc?.kind === 'line_group') return { section: '', dept: sc.value, line: '', unit: '' };
    return null;
  }, [sp, P.scope]);

  const raw = {
    section: sp.get(P.section) || '', dept: sp.get(P.dept) || '',
    line: sp.get(P.line) || '', unit: sp.get(P.unit) || '',
    /* 🔎 ชิ้นงานที่กรองอยู่ (30/11) — เป็น "ตัวกรองของหน้า" เหมือนขอบเขต ⇒ อยู่ชุดเดียวกัน
       ไม่ใช่ขอบเขตองค์กร จึงไม่เข้า `any`/`seed` (ลิงก์ `?scope=` ไม่เคยพาพาร์ทมา) */
    part: sp.get(P.part) || '',
  };
  const empty = !raw.section && !raw.dept && !raw.line && !raw.unit;
  const cur = empty && seed ? { ...seed, part: raw.part } : raw;

  /* 🔴 รับได้ทั้งก้อนค่าใหม่ และฟังก์ชัน (ค่าปัจจุบันใน URL) → ก้อนใหม่
     **ต้องอ่านค่าปัจจุบันจาก `prev` ของ setter ไม่ใช่จาก closure ของ render**
     ไม่งั้นเรียกเขียน 2 ครั้งติดกันในจังหวะเดียว (เช่น เคลียร์ไลน์แล้วเคลียร์แผนก)
     ตัวหลังจะอ่านค่าเก่าแล้วทับตัวหน้าเงียบๆ — คลาสบั๊กเดียวกับ `setState` ที่ไม่ใช้ updater */
  const write = useCallback((patchOrFn) => {
    setSp(prev => {
      const c = new URLSearchParams(prev);
      const base = {
        section: c.get(P.section) || '', dept: c.get(P.dept) || '',
        line: c.get(P.line) || '', unit: c.get(P.unit) || '', part: c.get(P.part) || '',
      };
      const next = typeof patchOrFn === 'function' ? patchOrFn(base) : patchOrFn;
      return mergeParams(c, {
        [P.section]: next.section || null, [P.dept]: next.dept || null,
        [P.line]: next.line || null, [P.unit]: next.unit || null, [P.part]: next.part || null,
        /* ล้าง `?scope=` ที่เจาะเข้ามา — ไม่ล้าง = เลือก "ทั้งโรงงาน" แล้วเด้งกลับค่าลิงก์เดิมทันที */
        [P.scope]: null,
      });
    }, { replace: true });   /* replace = กด Back ครั้งเดียวต้องออกจากหน้า ไม่ใช่ย้อนตัวกรองทีละครั้ง */
  }, [setSp, P.section, P.dept, P.line, P.unit, P.part, P.scope]);

  /** รูปเดียวกับ `onChange` ของ `<LineScopeSelect>`: (section, line, { kind, root, lines, unit }) */
  const set = useCallback((sec, ln, info) => {
    const unit = info?.unit || '';
    if (!ln) { write({ section: sec || '', dept: '', line: '', unit }); return; }
    const root = info?.root || '';
    if (root && root !== ln) write({ section: sec || '', dept: root, line: ln, unit: '' });
    else write({ section: sec || '', dept: ln, line: '', unit: '' });
  }, [write]);

  /** เจาะจาก "ชื่อไลน์" ตรงๆ (กดกรอบบนผัง / ช่องบนการ์ด) — หาไลน์แม่บนสุดให้เอง · '' = ถอยขึ้นหนึ่งชั้น */
  const setLineName = useCallback((name, lines) => {
    if (!name) { write(b => ({ ...b, dept: '', line: '' })); return; }
    const l = (lines || []).find(x => x.name === name);
    if (!l) return;
    const root = getAncestorNames(lines, name).slice(-1)[0] || name;
    set(l.section || '', name, { root });
  }, [set, write]);

  return {
    ...cur,
    /** ไลน์เดียวที่เจาะอยู่ (ไลน์ลูกชนะไลน์แม่) · '' = ยังไม่เจาะไลน์ */
    lineName: cur.line || cur.dept || '',
    /** มีการกรองอะไรอยู่ไหม (ไว้ให้จอเขียนว่า "กรองอยู่" / ปุ่มล้างตัวกรอง) */
    any: !!(cur.section || cur.dept || cur.line || cur.unit),
    set, setLineName,
    clear: useCallback(() => write({ section: '', dept: '', line: '', unit: '', part: '' }), [write]),
    /** ตั้งทีละช่อง (หน้าที่ยังแปลงไม่หมด) — ห้ามใช้แทน `set()` ในช่องขอบเขตปกติ */
    patch: useCallback((p) => write(b => ({ ...b, ...p })), [write]),
  };
}
