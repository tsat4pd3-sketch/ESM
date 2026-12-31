/* 📋 แท็บ `SkillMatrixTab` ของหน้า /report (แยกจาก `src/pages/Report.jsx` · refactor รอบ D 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · สลับแท็บอยู่ที่ Report.jsx */
import { useContext, useState, useRef, useEffect } from 'react';
import { supabase } from '../../supabaseClient';
import { onlyShopfloorStaff } from '../../utils/staffKind';   // 👥 นับคน = เฉพาะพนักงานหน้างาน (กฎ staffKind.js)
import { UserContext } from '../../App';
import { withDocFoot } from '../../utils/docForms';
import { can } from '../../utils/permissions';
import { getLineFamilyIds } from '../../utils/lineHierarchy';
import { groupSkillsByCategory, SKILL_LEVELS, getLevel } from '../../utils/skillLevels';
import SkillRadarPanel from '../../components/SkillRadarPanel';
import { mergeBorrowedEmployees } from '../../utils/lineHelpers';
import { loadLinesRes } from '../../utils/useProductionLines';
import FilterBar from '../../components/FilterBar';
import { tr as trI18n, dateLocale } from '../../utils/i18n';
import { toast } from '../../components/Toast';
import { tint } from '../../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { pinCols } from '../../utils/pinCols';   // คอลัมน์ตรึงซ้ายหลายคอลัมน์ = วัดความกว้างจริง
import usePageScope from '../../utils/usePageScope';   // 🔗 ขอบเขตของหน้า = URL ที่เดียว ทุกแท็บใช้ร่วม (30/11)
import { localDateStr as toLocalDateStr } from '../../utils/workDate';
import EmptyState from '../../components/EmptyState';
import { emptyKindOf } from '../../utils/emptyState';
import { CsvBtn, PdfBtn, EmpScopeFilters, ScopeUnresolvedNote, downloadCSV, scopeSeedOf, seedLineId, urlTeam, useScopeOf, useWidth } from './shared';

export function SkillMatrixTab() {
  const { role, lineId: userLineId, sections: scopeSecs = [], scopeIdx } = useContext(UserContext);
  const canExport = can('report', 'export', role);
  const vw = useWidth();
  const [skillDefs,      setSkillDefs]      = useState([]);
  const [employees,      setEmployees]      = useState([]);
  const [loading,        setLoading]        = useState(false);
  const [loadErr,        setLoadErr]        = useState(null);   // 🕳️ อ่านไม่ได้ ≠ ไม่มีพนักงาน (EmptyState · UI §6.55)
  /* 🔗 แท็บนี้ส่ง state ให้ <EmpScopeFilters> เขียนลง URL — ตัวเองแค่ "อ่านค่าเริ่มต้น" จากที่เดียวกัน */
  const pageScope = usePageScope();
  const [scopeSeed] = useState(() => scopeSeedOf(pageScope));
  const [filterLine,     setFilterLine]     = useState('');
  const [filterSection,  setFilterSection]  = useState(scopeSeed?.section ?? '');
  const [filterTeam,     setFilterTeam]     = useState(urlTeam);
  const [filterDept,     setFilterDept]     = useState(scopeSeed?.dept ?? '');
  const [lines,          setLines]          = useState([]);
  const scope = useScopeOf(lines);            // 🔭 ขอบเขตของบัญชี — ของกลางตัวเดียวทั้งไฟล์
  const [selectedEmp,    setSelectedEmp]    = useState(null);
  const [subItemsByskill, setSubItemsByskill] = useState({});
  /* กันคำตอบเก่าทับจอใหม่ (กฎเหล็กข้อ 4 ใน CLAUDE.md) — load() ยิงทุกครั้งที่เปลี่ยน filter
     และมี await หลายจังหวะ (คนยืมตัวเพิ่มมาอีกจังหวะ) สลับ filter เร็วๆ คำตอบเก่ากลับมาทีหลังได้ */
  const reqIdRef = useRef(0);

  useEffect(() => {
    loadLinesRes().then(({ data }) => {
      setLines(data || []); // 2026-09-07 ครบคอลัมน์ให้ <LineSelect>
      const sid = seedLineId(scopeSeed, data); if (sid) setFilterLine(sid);
    });
    supabase.from('skill_sub_items').select('skill_name, seq, label, wi_ref').order('seq')
      .then(({ data }) => {
        const map = {};
        (data || []).forEach(r => { (map[r.skill_name] ||= []).push(r); });
        setSubItemsByskill(map);
      });
    load();
  }, []);

  // lines อยู่ใน deps ด้วย — scope ครอบครัวไลน์ของ leader ต้อง re-apply หลัง lines โหลดเสร็จ
  useEffect(() => { load(); }, [filterLine, filterSection, filterTeam, filterDept, lines]);

  // กรองด้วยไลน์ = ทั้งครอบครัวไลน์ (ตัวเอง + ไลน์หลัก + ไลน์ย่อย) — fallback id เดิมถ้า lines ยังไม่โหลด
  const lineFamilyIdsOf = (lineId) => {
    const ids = getLineFamilyIds(lines, Number(lineId));
    return ids.size ? [...ids] : [lineId];
  };

  const load = async () => {
    const myReq = ++reqIdRef.current;
    setLoading(true); setLoadErr(null);
    const baseSelect = 'id, name, employee_id_code, image_url, group_name, line_id, section, department, team, employee_skills(skill_name, score)';
    let q = onlyShopfloorStaff(supabase.from('employees').select(baseSelect).eq('is_active', true));
    // leader/supervisor เห็นเฉพาะไลน์/ส่วนงานตัวเองเสมอ ไม่ว่า filter ที่เลือกไว้จะเป็นอะไร —
    // บังคับ scope นี้เพิ่มเติมจาก filter อิสระ กันดูข้ามไลน์/ส่วนงานที่ตัวเองไม่ได้ดูแล
    /* 🔭 ขอบเขตจากของกลาง (hook ด้านบน) — leader = ไลน์ตัวเอง ∪ ส่วนงานที่กำกับ · รู้จัก scopeIdx */
    if (scope.lineIds?.length) q = q.in('line_id', scope.lineIds);
    else if (!scope.unlimited && scopeSecs.length) q = q.in('section', scopeSecs);
    if (filterLine) q = q.in('line_id', lineFamilyIdsOf(filterLine));
    else if (filterSection) q = q.eq('section', filterSection);
    if (filterTeam) q = q.eq('team', filterTeam);
    if (filterDept) q = q.eq('department', filterDept);
    q = q.order('name');
    /* 🔴 จำกัดขอบเขตแต่ตัดไม่ได้ (ไม่มีไลน์ ไม่มีส่วนงาน) = fail-closed ห้ามคิวรีทั้งโรงงาน (จอเขียนบอก) */
    const [{ data: defs, error: defsErr }, { data: emps, error: empsErr }] = await Promise.all([
      supabase.from('skill_definitions').select('*').order('sort_order'),
      scope.blocked ? Promise.resolve({ data: [] }) : q,
    ]);
    /* 🤝 ต่อท้ายด้วยคนที่ "ยืมตัว" มาช่วยไลน์ใน scope กะนี้ (line_helpers · src/utils/lineHelpers.js)
       ใบประเมินทักษะรายบุคคล F-PRS-P1-119 พิมพ์จากจอนี้ — หัวหน้าไลน์ปลายทางที่เห็นเขาทำงานจริง
       ต้องประเมินเขาได้ ไม่งั้นคนยืมข้ามส่วนงานหายจากจอทั้งที่ยืนอยู่ในไลน์
       scope ที่ใช้ = filter ที่เลือกอยู่ (ถ้ามี) ไม่ใช่ scope ดิบ — เลือกไลน์ตัวเอง = เห็นคนที่มาช่วยไลน์นั้น */
    const effLineIds = filterLine ? lineFamilyIdsOf(filterLine) : (scope.lineIds || null);
    const effSecs    = filterSection ? [filterSection] : scopeSecs;
    let list = scope.blocked ? [] : await mergeBorrowedEmployees(emps || [], {
      lines, lineIds: effLineIds, scopeSecs: effSecs,
      columns: baseSelect,
    });
    // filter ทีม/แผนกถูกใส่ไว้ใน query (ฝั่ง server) — คนยืมมาทางอื่น ต้องกรองซ้ำฝั่ง client ให้ตรงกัน
    if (filterTeam || filterDept) {
      list = list.filter(e => !e._isHelper
        || ((!filterTeam || e.team === filterTeam) && (!filterDept || e.department === filterDept)));
    }
    if (myReq !== reqIdRef.current) return;   // มีคำขอใหม่กว่าแล้ว — ทิ้งคำตอบนี้
    const err = defsErr || empsErr || null;   // 🔴 ห้ามกลืน — เดิมจอขึ้น "ไม่มีข้อมูล" ทั้งที่อ่านไม่ได้
    setLoadErr(err);
    setSkillDefs(err ? [] : (defs || []));
    setEmployees(err ? [] : list);
    setLoading(false);
  };

  return (
    <div>
      {selectedEmp && (
        <SkillRadarPanel
          emp={selectedEmp}
          skillDefs={skillDefs}
          subItemsByskill={subItemsByskill}
          lines={lines}
          onClose={() => setSelectedEmp(null)}
        />
      )}

      <ScopeUnresolvedNote scope={scope} linesLoaded={lines.length > 0} />
      <FilterBar style={{ marginBottom: 16 }}>
        <EmpScopeFilters lines={lines} filterSection={filterSection} setFilterSection={setFilterSection} filterLine={filterLine} setFilterLine={setFilterLine} filterTeam={filterTeam} setFilterTeam={setFilterTeam} filterDept={filterDept} setFilterDept={setFilterDept} />
        <span className="spacer" />
        <span className="filter-count">{loadErr ? '—' : employees.length} {trI18n('คน ·')} {loadErr ? '—' : skillDefs.length} {trI18n('สกิล')}</span>
        {/* 🔴 กฎความซื่อสัตย์ของจอ — จอนี้กรองช่าง/สายสนับสนุนออก (กำลังคนของไลน์เท่านั้น)
            ต้องเขียนไว้ ไม่งั้นคนเทียบกับใบเช็คชื่อ (เห็นครบทุกกลุ่มตั้งแต่ 14/10) แล้วงงว่าทำไมหัวไม่ตรง */}
        <span className="filter-count" title={trI18n('สกิล/กำลังคน นับเฉพาะพนักงานหน้างาน — ช่างและสายสนับสนุนไม่เข้าสูตร (กฎ staffKind.js)')}>
          · {trI18n("ไม่รวม 🔧 ช่าง / 🗂️ สายสนับสนุน")}
        </span>
        <span className="filter-count">{trI18n('· คลิกที่พนักงานเพื่อดู Radar Chart')}</span>
        {canExport && (
        <PdfBtn onClick={() => {
          const groups = groupSkillsByCategory(skillDefs);
          const ordered = groups.flatMap(g => g.skills);
          const todayStr = new Date().toLocaleDateString(dateLocale(), { dateStyle: 'long' });
          const headerCells = ordered.map(s => `<th style="border:1px solid #ccc;padding:3px 2px;font-size:9px;text-align:center;writing-mode:vertical-rl;transform:rotate(180deg);height:80px;white-space:nowrap">${s.label}</th>`).join('');
          const rowsHtml = employees.map((emp, i) => {
            const sm = Object.fromEntries((emp.employee_skills || []).map(s => [s.skill_name, s.score]));
            const scores = ordered.map(s => sm[s.name]);
            // นิยามเดียวกับหน้าจอ (บรรทัด ~2500): เฉลี่ยเฉพาะคะแนน > 0 และคะแนน 0 แสดง "—"
            const defined = scores.filter(v => v !== undefined && v > 0);
            const avg = defined.length ? Math.round(defined.reduce((a,b)=>a+b,0)/defined.length) : null;
            const cells = ordered.map((s) => {
              const v = sm[s.name];
              return `<td style="border:1px solid #ccc;text-align:center;padding:2px">${v !== undefined && v > 0 ? v : '—'}</td>`;
            }).join('');
            return `<tr><td style="border:1px solid #ccc;text-align:center;padding:2px">${i+1}</td><td style="border:1px solid #ccc;padding:2px 4px">${emp.employee_id_code || ''}</td><td style="border:1px solid #ccc;padding:2px 4px">${emp.name || ''}${emp._isHelper ? ' 🤝' : ''}</td><td style="border:1px solid #ccc;padding:2px 4px">${emp.section || ''}${emp._isHelper ? ` (${trI18n("ยืมมาช่วย")} ${emp._helperTo || ''})` : ''}</td><td style="border:1px solid #ccc;padding:2px 4px;text-align:center">${emp.team || ''}</td>${cells}<td style="border:1px solid #ccc;text-align:center;font-weight:700;padding:2px">${avg !== null ? avg : '—'}</td></tr>`;
          }).join('');
          const catHeaderCells = groups.map(g => `<th colspan="${g.skills.length}" style="border:1px solid #ccc;background:${g.color}18;color:${g.color};padding:3px 2px;font-size:9px;font-weight:800;text-align:center">${g.icon} ${g.label}</th>`).join('');
          const html = `<!DOCTYPE html><html lang="th"><head><meta charset="UTF-8"/><title>Skill Matrix</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Sarabun:wght@400;700&display=swap');
body{font-family:'Sarabun',sans-serif;font-size:10px;color:#000;background:#fff}
table{border-collapse:collapse;width:100%}
@media print{@page{size:A3 landscape;margin:8mm}body{-webkit-print-color-adjust:exact}}</style>
</head><body style="padding:8mm">
<h2 style="margin:0 0 4px;font-size:14px">Skill Matrix</h2>
<p style="color:#666;margin:0 0 8px;font-size:9px">พิมพ์วันที่: ${todayStr} · รวม ${employees.length} คน${employees.some(e => e._isHelper) ? trI18n(' · 🤝 = ยืมตัวมาช่วยกะนี้ (ต้นสังกัดอยู่ไลน์อื่น)') : ''}</p>
<table><thead>
<tr style="background:#f3f4f6">
<th rowspan="2" style="border:1px solid #ccc;padding:3px">#</th>
<th rowspan="2" style="border:1px solid #ccc;padding:3px">${trI18n('รหัส')}</th>
<th rowspan="2" style="border:1px solid #ccc;padding:3px">${trI18n('ชื่อ')}</th>
<th rowspan="2" style="border:1px solid #ccc;padding:3px">${trI18n('ส่วนงาน')}</th>
<th rowspan="2" style="border:1px solid #ccc;padding:3px">Team</th>
${catHeaderCells}
<th rowspan="2" style="border:1px solid #ccc;padding:3px;background:#d1fae5;color:#16a34a">${trI18n('เฉลี่ย')}</th>
</tr>
<tr style="background:#e5e7eb">${headerCells}</tr>
</thead><tbody>${rowsHtml}</tbody></table>
<script>window.onload = () => window.print();</script></body></html>`;
          const w = window.open('', '_blank'); if (!w) { toast.error(trI18n("เบราว์เซอร์บล็อก popup — อนุญาต popup สำหรับเว็บนี้ก่อนพิมพ์")); return; } w.document.write(withDocFoot(html, 'skill_matrix')); w.document.close();
        }} disabled={employees.length === 0} title={trI18n('ไม่มีข้อมูล')} />
        )}
        <CsvBtn onClick={() => {
          const groups = groupSkillsByCategory(skillDefs);
          const ordered = groups.flatMap(g => g.skills);
          downloadCSV(
            'csv_skill_matrix',
            `skill_matrix_${toLocalDateStr(new Date())}.csv`,
            ['รหัส', 'ชื่อ', trI18n("ส่วนงาน"), 'Team', ...ordered.map(s => s.label), 'เฉลี่ย'],
            employees.map(emp => {
              const sm = Object.fromEntries((emp.employee_skills || []).map(s => [s.skill_name, s.score]));
              // นิยามเดียวกับหน้าจอ: คะแนน 0 = ยังไม่มีสกิล (ช่องว่าง) และไม่ถูกนำมาเฉลี่ย
              const scores = ordered.map(s => (sm[s.name] !== undefined && sm[s.name] > 0) ? sm[s.name] : '');
              const defined = ordered.map(s => sm[s.name]).filter(v => v !== undefined && v > 0);
              const avg = defined.length ? Math.round(defined.reduce((a,b)=>a+b,0)/defined.length) : '';
              // 🤝 กำกับคนยืมตัวใน export ด้วย — ไฟล์ที่ส่งต่อไม่มีบริบทบนจอ อ่านผิดว่าเป็นคนในไลน์ได้
              return [emp.employee_id_code, emp.name + (emp._isHelper ? ' 🤝' : ''), emp.section || '', emp.team || '', ...scores, avg];
            })
          );
        }} />
      </FilterBar>

      <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
        {SKILL_LEVELS.filter(lv => lv.min > 0).map(lv => (
          <span key={trI18n(lv.label)} style={{ fontSize: 11, padding: '2px 8px', borderRadius: 'var(--r-xs)', background: lv.bg, color: lv.color, border: `1px solid ${tint(lv.color, 'line')}` }}>
            {trI18n(lv.label)} ≥{lv.min}
          </span>
        ))}
        <span style={{ fontSize: 11, padding: '2px 8px', borderRadius: 'var(--r-xs)', background: 'var(--bg3-surf)', color: 'var(--muted)', border: '1px solid var(--border)' }}>{trI18n('— ยังไม่ประเมิน')}</span>
      </div>

      {loading ? <EmptyState kind="loading" rows={6} /> : (() => {
        const groups = groupSkillsByCategory(skillDefs);
        const orderedDefs = groups.flatMap(g => g.skills);

        // Only show columns where at least one employee has a skill record
        const visibleDefs = orderedDefs.filter(s =>
          employees.some(emp => {
            const sm = {};
            (emp.employee_skills || []).forEach(sk => { sm[sk.skill_name] = sk.score; });
            return sm[s.name] !== undefined;
          })
        );
        const visibleGroups = groups
          .map(g => ({ ...g, skills: g.skills.filter(s => visibleDefs.find(v => v.name === s.name)) }))
          .filter(g => g.skills.length > 0);

        // Mobile card view
        if (vw < 768) {
          return (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {employees.map(emp => {
                const skillMap = {};
                (emp.employee_skills || []).forEach(s => { skillMap[s.skill_name] = s.score; });
                const mySkills = visibleDefs.filter(s => skillMap[s.name] !== undefined && skillMap[s.name] > 0);
                if (mySkills.length === 0) return null;
                return (
                  <div key={emp.id} className="card" style={{ padding: '10px 12px', cursor: 'pointer' }} onClick={() => setSelectedEmp(emp)}>
                    <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 8 }}>
                      {emp.image_url
                        ? <img loading="lazy" src={emp.image_url} alt="" style={{ width: 40, height: 40, borderRadius: 10, objectFit: 'cover' }} />
                        : <div style={{ width: 40, height: 40, borderRadius: 'var(--r-md)', background: 'var(--bg3)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 800, fontSize: 16 }}>{(emp.name || '?')[0]}</div>
                      }
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>{emp.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{emp.employee_id_code}
                          {emp._isHelper && <span style={{ marginLeft: 5, color: 'var(--blue)', fontWeight: 700 }}>{trI18n('ยืมจาก')} {emp._helperFrom}</span>}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {mySkills.map(s => {
                        const score = skillMap[s.name];
                        const lv = getLevel(score);
                        return (
                          <span key={s.name} style={{ fontSize: 11, padding: '2px 7px', borderRadius: 'var(--r-xs)', background: lv.bg, color: lv.color, border: `1px solid ${tint(lv.color, 'dim')}` }}>
                            {trI18n(s.label)} {score}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        }

        return (
          <div className="card" ref={pinCols} style={{ padding: 0 /* sticky เกาะหลัง padding ⇒ คะแนนที่เลื่อนผ่านโผล่ซ้ายรูป */, overflowX: 'auto', position: 'relative' }}>
            <table style={{ minWidth: 220 + visibleDefs.length * 44 }}>
              <thead>
                {/* Category group row */}
                <tr>
                  <th colSpan={2} style={{ borderBottom: 'none', background: 'var(--card)', position: 'sticky', left: 0, zIndex: 4 }} />
                  {visibleGroups.map(g => (
                    <th key={g.key} colSpan={g.skills.length}
                      style={{ textAlign: 'center', color: g.color,
                        background: `${tint(g.color, 'dim')}`, borderBottom: `2px solid ${tint(g.color, 'line')}`,
                        padding: '5px 4px', borderLeft: `2px solid ${tint(g.color, 'dim')}` }}>
                      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: '0.06em' }}>{g.icon} {trI18n(g.label)}</div>
                      {g.desc && <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.75, marginTop: 1 }}>{trI18n(g.desc)}</div>}
                    </th>
                  ))}
                </tr>
                {/* Skill name row */}
                <tr>
                  <th style={{ minWidth: 44, textAlign: 'center', position: 'sticky', left: 0, zIndex: 3, background: 'var(--card)' }}>{trI18n('รูป')}</th>
                  <th style={{ minWidth: 130, textAlign: 'left', position: 'sticky', left: 'var(--pin-1, 49px)', zIndex: 3, background: 'var(--card)' }}>{trI18n('พนักงาน')}</th>
                  {visibleGroups.map(g => g.skills.map((s, si) => (
                    <th key={s.name} style={{
                      minWidth: 56,
                      maxWidth: 70,
                      textAlign: 'center',
                      fontSize: 11,
                      verticalAlign: 'bottom',
                      padding: '4px 3px 6px',
                      borderLeft: si === 0 ? `2px solid ${tint(g.color, 'dim')}` : undefined,
                    }}>
                      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                        <span style={{ display: 'inline-block', width: 6, height: 6, borderRadius: '50%', background: s.color || g.color, flexShrink: 0 }} />
                        <span style={{ wordBreak: 'break-word', lineHeight: 1.3, whiteSpace: 'normal' }}>{trI18n(s.label)}</span>
                      </div>
                    </th>
                  )))}
                </tr>
              </thead>
              <tbody>
                {employees.length === 0 ? (
                  /* กรองฝั่ง server ⇒ นับ "ซ่อนกี่คน" ไม่ได้ถ้าไม่คิวรีเพิ่ม — บอกว่าตัวกรองอาจตัดหมด ไม่ใช่ "ไม่มีพนักงาน" */
                  <EmptyState row cols={2 + visibleDefs.length} unit="คน"
                    kind={emptyKindOf({ error: loadErr, total: 0, shown: 0 })} error={loadErr} onRetry={load}
                    noneText={(filterLine || filterSection || filterTeam || filterDept) ? 'ไม่พบพนักงานตามตัวกรองที่เลือก — ลองปลดตัวกรองในแถบด้านบน' : 'ไม่มีพนักงานในขอบเขตนี้'} />
                ) : employees.map(emp => {
                  const skillMap = {};
                  (emp.employee_skills || []).forEach(s => { skillMap[s.skill_name] = s.score; });
                  const assignedScores = visibleDefs.map(s => skillMap[s.name]).filter(s => s !== undefined && s > 0);
                  const avg = assignedScores.length ? Math.round(assignedScores.reduce((a, b) => a + b, 0) / assignedScores.length) : null;
                  const avgLv = avg !== null ? getLevel(avg) : { color: 'var(--border2)', bg: 'var(--bg3)', label: '' };

                  return (
                    <tr key={emp.id} onClick={() => setSelectedEmp(emp)}
                      style={{ cursor: 'pointer', transition: 'background 0.15s' }}
                      onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
                      onMouseLeave={e => e.currentTarget.style.background = ''}>
                      <td style={{ textAlign: 'center', padding: '8px 6px', position: 'sticky', left: 0, zIndex: 2, background: 'var(--bg)' }}>
                        {emp.image_url
                          ? <img loading="lazy" src={emp.image_url} alt="" style={{ width: 38, height: 38, borderRadius: 10, objectFit: 'cover', border: `2px solid ${tint(avgLv.color, 'line')}`, display: 'block', margin: '0 auto' }} />
                          : <div style={{ width: 38, height: 38, borderRadius: 'var(--r-md)', margin: '0 auto', background: `${tint(avgLv.color, 'dim')}`, border: `2px solid ${tint(avgLv.color, 'line')}`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 800, color: avgLv.color }}>{(emp.name || '?')[0]}</div>
                        }
                      </td>
                      <td style={{ position: 'sticky', left: 'var(--pin-1, 49px)', zIndex: 2, background: 'var(--bg)' }}>
                        <div style={{ fontWeight: 600, fontSize: 13 }}>{emp.name}</div>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{emp.employee_id_code}</div>
                        {/* 🤝 ยืมมาช่วยกะนี้ — ต้นสังกัดยังเป็นไลน์เดิม (ห้ามอ่านว่าย้ายสังกัดแล้ว) */}
                        {emp._isHelper && (
                          <div title={`${trI18n("ยืมมาจาก")} ${emp._helperFrom} ${trI18n("มาช่วย")} ${emp._helperTo || trI18n('ไลน์นี้')} ${trI18n("เฉพาะกะนี้")}`}
                            style={{ marginTop: 3, display: 'inline-block', fontSize: 11, fontWeight: 700,
                              color: 'var(--blue)', background: 'var(--blue)18', border: '1px solid var(--blue)44',
                              borderRadius: 'var(--r-xs)', padding: '0 5px', whiteSpace: 'nowrap' }}>
                            {trI18n("ยืมจาก")} {emp._helperFrom}
                          </div>
                        )}
                        {avg !== null && (
                          <div style={{ marginTop: 3, display: 'inline-block', fontSize: 11, fontWeight: 700, color: avgLv.color, background: avgLv.bg, borderRadius: 'var(--r-xs)', padding: '1px 5px' }}>
                            avg {avg}
                          </div>
                        )}
                      </td>
                      {visibleGroups.map(g => g.skills.map((s, si) => {
                        const score = skillMap[s.name];
                        if (score === undefined || score === 0) return (
                          <td key={s.name} style={{ textAlign: 'center', borderLeft: si === 0 ? `2px solid ${tint(g.color, 'dim')}` : undefined }}>
                            <span style={{ color: 'var(--muted)', fontSize: 11 }}>—</span>
                          </td>
                        );
                        const lv = getLevel(score);
                        return (
                          <td key={s.name} style={{ textAlign: 'center', padding: '6px 4px', borderLeft: si === 0 ? `2px solid ${tint(g.color, 'dim')}` : undefined }}>
                            <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', background: lv.bg, borderRadius: 'var(--r-xs)', padding: '3px 4px', minWidth: 36 }}>
                              <span style={{ fontSize: 12, fontWeight: 700, color: lv.color }}>{score}</span>
                              <span style={{ fontSize: 11, color: lv.color }}>{trI18n(lv.label)}</span>
                            </div>
                          </td>
                        );
                      }))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })()}
    </div>
  );
}
