/* 📋 ของกลางของหน้า /report + /skills-report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ตัวช่วยที่ใช้ตั้งแต่ 2 แท็บขึ้นไป — ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ */
import { useContext, useMemo, useState, useEffect } from 'react';
import { sortLike } from '../../utils/listOrder';
import { UserContext } from '../../App';
import { toast } from '../../components/Toast';
import { docFormSync } from '../../utils/docForms';
import { downloadCsvDoc, csvText } from '../../utils/csvDoc';
import { can } from '../../utils/permissions';
import { lineScope, inSectionScope } from '../../utils/sectionScope';
import tsLogoUrl from '../../assets/TS logo.png';
import LineScopeSelect from '../../components/LineScopeSelect';
import { useOrgTeams, useOrgSections, useOrgDepts } from '../../utils/useOrgSections';
import { SHIFT_OPTIONS, ALL } from '../../utils/filterLabels';
import { urlParam, urlPick } from '../../utils/urlInit';
import NoticeBar from '../../components/NoticeBar';
import { tr as trI18n } from '../../utils/i18n';
import { usePageTools } from '../../components/Page';   // 🧰 11/12 CSV/PDF → Tool Bar ขวาบน
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)

/* โลโก้สำหรับฝังในใบพิมพ์ — cache ต่อ "url" ไม่ใช่ตัวเดียวตายตัว (QC audit 08/10)
   🔴 ต้องรับ url ได้ เพราะ doc_control อัปโลโก้ทับรายฟอร์มได้ (`doc_forms.logo_url`)
      เดิมไม่รับพารามิเตอร์ ⇒ 3 ใบ (changing_point · skill_pay_summary · attendance_record)
      พิมพ์โลโก้เดิมตลอดแม้ตั้งใหม่แล้ว ส่วนใบ multi_skill ทำถูกอยู่แล้ว (ดูที่ `urlToDataUrl(
      docFormSync('multi_skill', {}).logo_url || tsLogoUrl)`) = ตกหล่น 3 จาก 4 ใบ
   · `src/pages/DailyReport.jsx` ใช้ pattern เดียวกันนี้ */
const tsLogoDataUrlCache = new Map();
function getTsLogoDataUrl(url) {
  const key = url || tsLogoUrl;
  if (!tsLogoDataUrlCache.has(key)) tsLogoDataUrlCache.set(key, urlToDataUrl(key));
  return tsLogoDataUrlCache.get(key);
}
/** โลโก้ของฟอร์มนี้ — ทะเบียนชนะ แล้วค่อยถอยไปโลโก้ TS ทางการ */
export const formLogo = (docKey) => getTsLogoDataUrl(docFormSync(docKey, {}).logo_url);

/* ══ 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวสำหรับทุกแท็บในไฟล์นี้ (QC audit 09/11 · กวาดรอบ 3) ══
   เดิมแต่ละแท็บเขียนสูตรเอง (21 จุด) แล้วตอบไม่เหมือนกัน และทุกจุดแคบกว่าที่ `profiles` ตั้งไว้:
   `leader` ได้ครอบครัวไลน์ (บางจุดได้ไลน์เดียว!) โดยไม่รวมส่วนงานที่ถูกกำกับไว้ (กฎ 26/10)
   และไม่มีจุดไหนส่ง `scopeIdx` ⇒ แกน Cost Center / ขอบเขตระดับแผนก-กลุ่ม ตกหมด
   🔴 ความหมายที่ทุกแท็บใช้ร่วมกัน:
     `unlimited` = ไม่จำกัด · `names`/`ids` = Set ของไลน์ที่เห็นได้ (null เมื่อไม่จำกัด)
     `empOk(emp)` = พนักงานคนนี้อยู่ในขอบเขตไหม (ไม่ผูกไลน์ = ถอยไปตัดด้วยส่วนงาน)
     `sectionsIn(all)` = ลิสต์ส่วนงานที่เลือกได้ (กรองแล้วไม่เหลือ = ไม่กรอง — ช่องเลือกห้ามตาย) */
export function useScopeOf(lines) {
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  return useMemo(() => {
    const r = lineScope({ role, lineId: userLineId, sections: scopeSecs, lines: lines || [], scopeIdx });
    const names = r.unlimited ? null : new Set(r.names);
    const linesIn = r.unlimited ? (lines || []) : (lines || []).filter(l => names.has(l.name));
    const ids = r.unlimited ? null : new Set(linesIn.map(l => String(l.id)));
    /* 🔴 จำกัดขอบเขตอยู่ แต่ไม่เหลือไลน์ให้ตัด (ไลน์ของบัญชีไม่อยู่ในทะเบียน ฯลฯ) = "ตัดขอบเขตไม่ได้"
       · ยังมีส่วนงานกำกับ ⇒ ถอยไปตัดด้วยส่วนงาน · ไม่มีเลย ⇒ `blocked` = fail-closed (ไม่มีแถว)
       ห้ามปล่อยให้คิวรีวิ่งทั้งโรงงาน (09/11) · จอต้องเขียนบอก (`<ScopeUnresolvedNote>`) */
    const unresolved = !r.unlimited && !(ids && ids.size);
    return {
      ...r, names, ids, linesIn, scopeSecs,
      unresolved, blocked: unresolved && !scopeSecs.length,
      lineIds: ids ? [...ids] : null,
      empOk: (emp) => {
        if (!ids) return true;
        const lid = emp?.line_id;
        if (lid != null) return ids.has(String(lid));
        return scopeSecs.length ? inSectionScope(scopeSecs, emp?.section) : false;
      },
      sectionsIn: (all) => {
        if (r.unlimited) return all;
        const secs = new Set(linesIn.map(l => l.section).filter(Boolean));
        const keep = (all || []).filter(x => secs.has(x) || (scopeSecs.length && inSectionScope(scopeSecs, x)));
        return keep.length ? keep : all;
      },
    };
  }, [role, userLineId, scopeSecs, lines, scopeIdx]);
}

export function useWidth() {
  const [w, setW] = useState(() => window.innerWidth);
  useEffect(() => {
    const fn = () => setW(window.innerWidth);
    window.addEventListener('resize', fn);
    return () => window.removeEventListener('resize', fn);
  }, []);
  return w;
}



/* ── Signature URL to DataURL helper ── */
export async function urlToDataUrl(url) {
  if (!url) return null;
  try {
    const res = await fetch(url);
    const blob = await res.blob();
    return await new Promise(resolve => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/* ── ดึงข้อมูลเกินเพดาน ~1000 แถว/request ของ Supabase — วนทีละหน้า จนหน้าที่ได้ไม่เต็ม
   (เดิมใช้ .limit(10000) ซึ่งโดน server cap ตัดเหลือ 1000 เงียบๆ — รายงานช่วงยาว/ส่วนงานใหญ่ขาดข้อมูล)
   buildQuery ต้องคืน query "ตัวใหม่" ทุกครั้ง (builder ใช้ซ้ำไม่ได้) และใส่ order คงที่ให้หน้าไม่สลับ ── */
export async function fetchAllRows(buildQuery, pageSize = 1000, maxRows = 50000) {
  const { rows, error } = await fetchAllRowsRes(buildQuery, pageSize, maxRows);
  if (error) toast.error((trI18n('โหลดข้อมูลไม่สำเร็จ') + ': ') + error.message);
  return rows;
}

/* 🕳️ 14/12 — แบบคืน error ให้จอ (`<EmptyState kind="error">` · UI §6.55) · `fetchAllRows` ข้างบนกลืน error เป็น toast
   ⇒ จอแยก "อ่านไม่ได้" กับ "ไม่มี" ไม่ออก · error = หยุดอ่านต่อ (fetchAllRows เดิมพฤติกรรมไม่เปลี่ยน) */
export async function fetchAllRowsRes(buildQuery, pageSize = 1000, maxRows = 50000) {
  const out = [];
  for (let i = 0; i < maxRows; i += pageSize) {
    const { data, error } = await buildQuery().range(i, i + pageSize - 1);
    if (error) return { rows: out, error };   // คืนเท่าที่อ่านได้ (เหมือน fetchAllRows เดิม) — จอที่ใช้ตัวนี้ต้องเช็ค error ก่อนเชื่อ rows
    out.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return { rows: out, error: null };
}

/* ── CSV export → ทะเบียนเอกสาร ─────────────────────────────────────────────
   CLAUDE.md §doc-forms: *"เอกสาร export ใหม่ทุกตัว … CSV — ไม่มีข้อยกเว้น ต้อง register"*
   🔴 เดิมไฟล์นี้เขียนตัวดาวน์โหลดเอง (ก๊อป logic ของ `utils/csvDoc.js` มาทั้งดุ้น) ⇒ 10 ปุ่มนี้
   doc_control แก้เลขฟอร์ม/Rev ไม่ได้เลย · escape/BOM/กัน formula injection ก็เป็นสำเนาที่
   ต้องไปตามแก้ 2 ที่ทุกครั้ง (QC audit 08/10) ⇒ ยุบไปใช้ของกลาง
   · เลขฟอร์มอยู่ที่ **ชื่อไฟล์** (`csvDocName`) ห้ามแทรกบรรทัดในเนื้อ CSV — คอลัมน์จะเลื่อนทั้งไฟล์
   · `loadDocForms()` ถูกเรียกที่หัวไฟล์แล้ว (บรรทัด ~162) ⇒ `docFormSync` มี cache ตอนกด */
export function downloadCSV(docKey, filename, headers, rows) {
  downloadCsvDoc(docKey, filename, csvText(headers, rows));
}

/* 🧰 11/12 (โน้ต smf01 09/12 "Tool Bar ขวาบนทั้งระบบ" · UI §6.8.1) — ปุ่ม CSV/PDF ระดับแท็บขึ้น Tool Bar ขวาบนของหน้า
   เมื่อหัวเพจมี Tool Bar (`usePageTools` คืน true) แล้ว**ไม่วาดในแถบกรองซ้ำ** · ไม่มี Tool Bar (มือถือนอกหมวด) = ปุ่มเดิมเป๊ะ
   · แก้ที่ของกลางนี้ที่เดียว ทุกแท็บของ /report + /skills-report ได้ด้วยกัน (UI §0.1) · PDF = `export` · CSV = `export-csv` (ต่อท้าย)
   · ไม่มีสิทธิ์ export = ไม่ลงทะเบียนปุ่ม (ส่งลิสต์ว่าง) — hook ต้องเรียกก่อน early return */
export function CsvBtn({ onClick, style = {} }) {
  const { role } = useContext(UserContext);
  const allowed = can('report', 'export', role);
  const hosted = usePageTools(allowed ? [{ key: 'export-csv', glyph: '📄', label: 'Export CSV', onClick }] : []);
  if (!allowed || hosted) return null;
  return (
    <button onClick={onClick} style={{
      padding: '7px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
      background: 'var(--green-dim)', color: 'var(--green)',
      border: '1px solid var(--green-line)', display: 'flex', alignItems: 'center', gap: 5,
      ...style,
    }}>
      CSV
    </button>
  );
}

/** ปุ่ม PDF/พิมพ์ ระดับแท็บ (แถบกรอง) — กฎเดียวกับ `CsvBtn` · หน้าเช็ค `canExport` เองก่อนวาดเหมือนเดิม
 *  ปุ่มที่ผูกกับใบบนจอ (หัวการ์ดใบฟอร์ม) ไม่ใช้ตัวนี้ — อยู่ที่เดิม (UI §6.8.1 "ปุ่มที่ผูกกับแถว/ฟอร์ม") */
export function PdfBtn({ onClick, disabled = false, label = 'PDF', toolLabel = 'Export PDF', title, tone = 'blue', children }) {
  const hosted = usePageTools([{ key: 'export', label: toolLabel, onClick, disabled, why: title }]);
  if (hosted) return null;
  return (
    <button onClick={onClick} disabled={disabled} title={title} style={{
      padding: '7px 14px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700, cursor: disabled ? 'not-allowed' : 'pointer',
      background: `var(--${tone}-dim)`, color: `var(--${tone})`, border: `1px solid var(--${tone}-line)`,
      display: 'flex', alignItems: 'center', gap: 5, opacity: disabled ? 0.5 : 1,
    }}>
      {children ?? label}
    </button>
  );
}

// UI-STANDARD 2026-09-24 — กะใน /report: state เดิมใช้ 'all' = ทุกกะ ⇒ map ค่าแรกของ SHIFT_OPTIONS ('' → 'all')
export const SHIFT_SEG_ALL = SHIFT_OPTIONS.map(o => (o.value === '' ? { ...o, value: 'all' } : o));

/* ══ ค่าตั้งต้นตัวกรองจากลิงก์ (?scope= ?team= ?shift= …) — จอวนหน้า /display-rotation (2026-10-20) ══
   อ่านครั้งเดียวตอน mount (src/utils/urlInit.js) · ไม่มีพารามิเตอร์ = ค่าเดิมของแท็บเป๊ะ · ไม่เขียนกลับลงลิงก์
   คีย์ต้องลงทะเบียนใน DISPLAY_PAGE_PARAMS (utils/displayRotation.js) ด้วย ไม่งั้นตั้งจากจอไม่ได้
   🔑 ?scope= = คีย์ผังองค์กร (`section:PD3` · `department:…` · `line_group:…` · `line:…` — scopeKey() ตัวเดียวกับ OBEYA)
      แปลงเป็น state ของแท็บ (ส่วนงาน / แผนก / ชื่อไลน์) แบบเดียวกับที่ <LineScopeSelect> onChange ทำ
      · แท็บที่เก็บไลน์เป็น id (รายวัน/สรุปช่วง/Skill Matrix/Multi-Skill) แปลงชื่อ→id หลังโหลดทะเบียนไลน์
      · ฝ่าย / Cost Center = ไม่รองรับ (ตัวเลือกของแท็บไม่มี) ⇒ ไม่สนใจ */
/** เติมชุดไลน์ของแผนกที่ตั้งชื่อไว้แล้ว — เนื้อเดิม = คืนตัวเดิม (ไม่ re-render วน) */
export function fillUnitLines(u, names) {
  if (!u.name) return u;
  const next = names || [];
  return next.length === u.lines.length && next.every((n, i) => n === u.lines[i]) ? u : { ...u, lines: next };
}

/** 🔭 แจ้งบนจอเมื่อตัดขอบเขตของบัญชีไม่ได้ — ห้ามเงียบ (ทั้งกรณี fail-closed และกรณีถอยไปทั้งโรงงาน) */
export function ScopeUnresolvedNote({ scope, linesLoaded }) {
  if (!scope || !linesLoaded) return null;
  if (scope.blocked) return (
    <NoticeBar tone="warn" style={{ marginBottom: 12 }}>
      {trI18n("ตัดขอบเขตไลน์ของบัญชีนี้ไม่ได้ (ไลน์ของบัญชีไม่อยู่ในทะเบียน และไม่มีส่วนงานกำกับ) — ไม่แสดงรายชื่อเพื่อไม่ให้เห็นข้ามหน่วยงาน · แจ้งผู้ดูแลระบบให้ตั้งขอบเขตที่")} /add-user
    </NoticeBar>
  );
  if (scope.unresolved) return (
    <NoticeBar tone="warn" style={{ marginBottom: 12 }}>
      {trI18n("ตัดขอบเขตด้วยไลน์ไม่ได้ (ไลน์ของบัญชีไม่ตรงทะเบียน) — แสดงตามส่วนงานที่ตั้งไว้")}: {scope.scopeSecs.join(' · ')}
    </NoticeBar>
  );
  if (scope.unsure) return (
    <NoticeBar tone="warn" style={{ marginBottom: 12 }}>
      {trI18n("ตัดขอบเขตของบัญชีนี้ไม่ได้ (ส่วนงานที่ตั้งไว้ไม่ตรงผัง) — กำลังแสดงทั้งโรงงาน")}
    </NoticeBar>
  );
  return null;
}

/* ขอบเขตตั้งต้นของแท็บ — อ่านจาก URL (2026-11-30 · คำสั่ง user "แก้ให้ลิ้งกันทั้งหมดเลย")
   🔴 แต่ละแท็บของหน้านี้ unmount เมื่อสลับ ⇒ state ในแท็บหายทุกครั้ง **กลับมาแท็บเดิมก็ต้องเลือกใหม่**
      แก้โดยให้ "ค่าที่เลือก" ไปอยู่ที่ URL (`?section=&dept=&unit=`) แล้วทุกแท็บ seed จากที่เดียวกัน
   · `?scope=kind:value` (ลิงก์เจาะมาจากบอร์ดอื่น) ยังอ่านได้เหมือนเดิม — ใช้เมื่อ URL ยังไม่มีค่าที่คนเลือก
   · ชื่อช่องในหน้านี้: `dept` ของ seed = **แผนกตามผังองค์กร** (ตรงกับ `?unit=` ของชุดกลาง)
     ส่วนไลน์/กลุ่มไลน์ที่เลือกอยู่ที่ `?dept=` ของชุดกลาง (ชื่อไลน์) */
export const scopeSeedOf = (ps) => (ps?.any
  ? { section: ps.section, dept: ps.unit, line: ps.lineName }   // `dept` ของ seed = แผนกผังองค์กร (= `?unit=`)
  : null);
/** ชื่อไลน์จากค่าในช่อง (อาจเป็น id เมื่อแท็บนั้นใช้ `valueKey="id"`) — ไม่เจอ = คืนค่าเดิม */
export const lineNameOf = (lines, v) => (!v ? '' :
  ((lines || []).find(l => String(l.id) === String(v) || l.name === v)?.name || String(v)));
/** ชื่อไลน์จากลิงก์ → id (เป็น string) · ไม่เจอ = null */
export const seedLineId = (seed, lines) => {
  if (!seed?.line) return null;
  const l = (lines || []).find(x => x.name === seed.line);
  return l ? String(l.id) : null;
};
export const urlTeam = () => urlParam('team') ?? '';
export const urlPeriod = (fallback) => Number(urlPick('period', ['1', '2'], String(fallback)));
const IND_SIG_DEFAULTS = ['พนักงานผู้ถูกประเมิน', 'ผู้ประเมิน', 'ผู้รับรอง'];

/* การ์ดสรุปทักษะรายบุคคล (radar + ปุ่มพิมพ์ใบประเมิน) ย้ายไปเป็น component กลาง
   src/components/SkillRadarPanel.jsx แล้ว (2026-08-06) — /operator ใช้ตัวเดียวกัน */

/* ── Shared scope filters for employee tabs ──
   UI-STANDARD 2026-09-24: คืนเป็นชุดช่อง (fragment) ให้ผู้เรียกวางใน <FilterBar> มาตรฐาน
   (เดิมชื่อ FilterBar ซ้ำกับของกลาง + ใส่ขนาด inline เอง) */

export function EmpScopeFilters({ lines, filterSection, setFilterSection, filterLine, setFilterLine, filterTeam, setFilterTeam, filterDept, setFilterDept }) {
  const pageScope = usePageScope();   // 🔗 แผงนี้ใช้ร่วม 2 แท็บ (Skill Matrix / ค่าฝีมือ) — เขียนขอบเขตลง URL ชุดเดียวกัน
  const teams = useOrgTeams(); // 2026-09-07 ทีม A/B/C จาก org_nodes (fallback A/B/C)
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  const orgSectionList = useOrgSections();
  const deptsOf        = useOrgDepts();
  // dropdown เหลือเฉพาะใน scope — ข้อมูลจริงถูกบังคับ scope ที่ query ของแต่ละแท็บแล้ว
  // (เดิมโชว์ทุกส่วนงาน/ไลน์ เลือกนอก scope ได้ผลว่างเปล่า ทำให้ผู้ใช้สับสน)
  const scope = useScopeOf(lines);            // 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวทั้งไฟล์
  const scopedLines = scope.linesIn;
  const sections = useMemo(() => {
    const all = orgSectionList.length ? orgSectionList : sortLike(lines.map(l => l.section), orgSectionList);
    return scope.sectionsIn(all);
  }, [lines, orgSectionList, scope]);
  return (
    <>
      {/* ขอบเขต = ช่องเดียว ส่วนงาน → กลุ่มไลน์ → ไลน์ (<LineScopeSelect> · 2026-10-02) — เลือกไลน์ = กรองตามไลน์อย่างเดียวเหมือนเดิม (ส่วนงานว่าง) */}
      {/* + แผนก (org department) อยู่ในต้นไม้เดียวกัน (02/10 · user: "ให้เลือกระดับแผนกได้") — เดิมเป็นช่องแยกถัดไป */}
      <LineScopeSelect lines={scopedLines} sections={sections} section={filterSection} line={filterLine} valueKey="id"
        unit={setFilterDept ? (filterDept || '') : ''} pickDept={!!setFilterDept}
        onChange={(sec, ln, info) => { const { unit } = info; setFilterSection(ln || unit ? '' : sec); setFilterLine(ln); setFilterDept && setFilterDept(unit || '');
          pageScope.set(sec, lineNameOf(scopedLines, ln), info); }} />
      <select value={filterTeam} onChange={e => setFilterTeam(e.target.value)}>
        <option value="">{trI18n(ALL.team)}</option>
        {teams.map(t => <option key={t} value={t}>Team {t}</option>)}{/* 2026-09-07 ทีมจากผังองค์กร (useOrgTeams) */}
      </select>
    </>
  );
}

// (ลบ AttendancePrint/OTPrint ที่เป็น dead code ~230 บรรทัดออก 2026-07-14 — ไม่ถูกเรียกจากที่ใด
//  ฟอร์มจริงใช้ handlePrint ของ AttendanceFormTab ที่สร้าง HTML เอง)

export const Loader = () => (
  <div style={{ textAlign: 'center', padding: '30px 0', color: 'var(--muted)', fontSize: 13 }}>{trI18n('กำลังโหลด...')}</div>
);

export const EmptyRow = ({ cols }) => (
  <tr><td colSpan={cols} style={{ textAlign: 'center', padding: '20px 0', color: 'var(--muted)', fontSize: 12 }}>{trI18n('ไม่มีข้อมูล')}</td></tr>
);

// รูปพนักงาน — ไม่มีรูป (image_url null) หรือไฟล์โหลดไม่ได้ ให้แสดง placeholder 👤 ในเครื่อง
// ห้าม fallback เป็น URL ภายนอก (เดิมใช้ via.placeholder.com ซึ่งบริการถูกปิด → รูปแตกทุกคนที่ไม่มีรูป)
export const Thumb = ({ src }) => {
  const [failed, setFailed] = useState(false);
  const box = { width: 38, height: 38, borderRadius: 8, border: '1px solid var(--border2)', flexShrink: 0 };
  if (!src || failed) {
    return <div style={{ ...box, background: 'var(--bg3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>👤</div>;
  }
  /* loading="lazy" — Thumb อยู่ในตารางยาว (รายการเช็คชื่อ/ทักษะ) · วัดจริง 02/10: bucket
     employee-photos ถูกดึง 1,213 ครั้ง/วัน = 22.7 MB ทั้งที่มีรูปจริงแค่ 226 ใบ (เฉลี่ย 5.4 รอบ/ใบ)
     เปิดหน้าทีเดียวโหลดทุกแถวทั้งที่คนเห็นบนจอ ~10 แถว — ดู docs/EGRESS-AUDIT-2026-09-17.md */
  return <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} style={{ ...box, objectFit: 'cover' }} />;
};

export const StatusBadge = ({ ok, label }) => (
  <span style={{
    display: 'inline-block', fontSize: 11, borderRadius: 'var(--r-xs)', padding: '1px 5px', marginRight: 3,
    background: ok ? 'var(--green-dim)' : 'var(--red-dim)',
    color: ok ? 'var(--green)' : 'var(--red)',
    border: `1px solid ${ok ? 'var(--green-line)' : 'var(--red-line)'}`,
  }}>{ok ? '✓' : '✗'} {label}</span>
);

/* ══════════════════════════════════════════════════════════════
   💰 SkillAllowanceTab — ใบสรุปค่าฝีมือ
   ══════════════════════════════════════════════════════════════ */
export const THAI_MONTHS = ['', 'มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน',
  'กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
