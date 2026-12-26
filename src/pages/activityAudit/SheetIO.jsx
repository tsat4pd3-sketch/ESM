/* ══ 📥📤 ดาวน์โหลดแม่แบบ / อัพโหลด Excel ของแบบตรวจและทีม (26/12) — เทียบกับของในระบบให้ดูก่อน กดบันทึกแล้วจึงเขียน ══
   ตรรกะอ่าน/เทียบ = `auditSheets.js` · ปุ่มเปิดจาก ดาวน์โหลด / อัพโหลด บนแถบเครื่องมือ */
import { useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { toast } from '../../components/Toast';
import Modal from '../../components/Modal';
import BusyButton from '../../components/BusyButton';
import NoticeBar from '../../components/NoticeBar';
import { ImportButton, ImportInfo, WrongFileNote } from '../../components/ImportKit';
import { whichImport } from '../../utils/importRegistry';
import { checkWriteRows } from '../../utils/dbWrite';
import { xlsxDocName } from '../../utils/csvDoc';
import { loadDocForms } from '../../utils/docForms';
import { fetchByIds } from '../../utils/fetchByIds';
import { yearDisplay } from '../../utils/dateFormat';
import { tr } from '../../utils/i18n';
import { COMMITTEE, SUB, TEAM_STATUS } from '../../utils/teamRoles.js';
import { stamp } from '../activity5s/sections';
import { Body, Table, num, td } from '../storeUsage/suUi';
import { areaLabel } from './parts';
import { FORM_HEAD, TEAM_HEAD, formAoa, planForm, planTeam, sheetOrigin, teamAoa, teamCodes } from './auditSheets.js';

const SPARE = 300;   // แถวว่างที่มีตัวเลือกให้กด

/** สร้างไฟล์: ชีทข้อมูล (มีตัวเลือกในช่อง) + ชีท "วิธีกรอก" */
async function writeBook({ docKey, file, sheet, aoa, widths, textCols = [], lists, guide, activity, year }) {
  try {
    const ExcelJS = (await import('exceljs')).default;
    await loadDocForms().catch(() => null);   // ไม่ได้ = ชื่อไฟล์เดิม
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(sheet, { views: [{ state: 'frozen', ySplit: 1 }] });
    aoa.forEach(r => ws.addRow(r));
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; });
    ws.getRow(1).eachCell(c => { c.font = { bold: true }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD8E2DC' } }; });
    const help = wb.addWorksheet('วิธีกรอก');
    [['ที่มาของไฟล์', activity.code, activity.name, year], [], ...guide].forEach(r => help.addRow(r));
    [26, 60, 24, 10].forEach((w, i) => { help.getColumn(i + 1).width = w; });
    const opt = wb.addWorksheet('ตัวเลือก', { state: 'hidden' });
    const last = aoa.length + SPARE;
    lists.forEach(([col, values], i) => {
      values.forEach((v, k) => { opt.getCell(k + 1, i + 1).value = v; });
      const L = String.fromCharCode(65 + i);
      const C = String.fromCharCode(64 + col);   // ใส่เป็นช่วงเดียว — ใส่ทีละช่อง exceljs เขียนช่วงซ้อนกัน (E2:E310 + E10:E310)
      ws.dataValidations.add(`${C}2:${C}${last}`, { type: 'list', allowBlank: true, formulae: [`'ตัวเลือก'!$${L}$1:$${L}$${values.length}`] });
    });
    textCols.forEach(c => { for (let r = 2; r <= last; r++) ws.getCell(r, c).numFmt = '@'; });
    const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    const a = document.createElement('a');
    a.href = url; a.download = xlsxDocName(docKey, file); a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  } catch (e) { toast.error(`${tr('ดาวน์โหลดไม่สำเร็จ')}: ${e?.message || e}`); }
}

export const downloadForm = ({ activity, year, topics, items, plan, weeks }) => writeBook({
  docKey: 'xlsx_chk_form', file: `${activity.name}_แบบตรวจ_${year + 543}`, sheet: 'แบบตรวจ', activity, year,
  aoa: formAoa(topics, items, plan, weeks), widths: [14, 32, 10, 60, 12, 12, 34], textCols: [7], lists: [[5, [5, 4, 3, 2, 1]], [6, ['เปิด', 'ปิด']]],
  guide: [
    ['คอลัมน์', 'วิธีใส่'],
    [FORM_HEAD[0], 'เลข 1 ถึง 99 · หัวข้อเดียวกันใช้เลขเดียวกันทุกแถว'],
    [FORM_HEAD[1], 'ชื่อหัวข้อย่อย ไม่เกิน 120 ตัวอักษร'],
    [FORM_HEAD[2], 'เลข 1 ถึง 99 เริ่มใหม่ทุกหัวข้อ'],
    [FORM_HEAD[3], 'ข้อความที่ผู้ตรวจจะเห็น ไม่เกิน 300 ตัวอักษร · กี่ข้อก็ได้'],
    [FORM_HEAD[4], '1 ถึง 5 · เว้นว่าง = 5'],
    [FORM_HEAD[5], 'เปิด หรือ ปิด · เว้นว่าง = เปิด'],
    [FORM_HEAD[6], 'เลขสัปดาห์คั่นด้วยจุลภาค ใส่ที่แถวแรกของหัวข้อ · 1 สัปดาห์ = 1 หัวข้อ · เว้นว่าง = ไม่เปลี่ยน'],
    [], ['ตัวอย่าง', '1 | อุปกรณ์ป้องกัน | 1 | สวมอุปกรณ์ป้องกันครบตามจุดงาน | 5 | เปิด | 1, 7, 13'],
    ['การอัพโหลด', 'เลขเดิม = แก้ · เลขใหม่ = เพิ่ม · แถวที่ไม่อยู่ในไฟล์ไม่ถูกลบ'],
  ],
});
export const downloadTeam = ({ activity, year, team, areas }) => writeBook({
  docKey: 'xlsx_act_team', file: `${activity.name}_ทีม_${year + 543}`, sheet: 'ทีม', activity, year,
  aoa: teamAoa(team, areas), widths: [14, 28, 24, 22, 28, 16, 12], textCols: [1],
  lists: [[4, [...COMMITTEE, ...SUB].map(r => r.label)], [5, areas.map(areaLabel)], [7, TEAM_STATUS.map(x => x.label)]],
  guide: [
    ['คอลัมน์', 'วิธีใส่'],
    [TEAM_HEAD[0], 'เลข 7 หลัก ต้องมีในทะเบียนพนักงาน'],
    [TEAM_HEAD[1], 'ไม่ต้องใส่ ระบบใช้ชื่อจากทะเบียนพนักงาน'],
    [TEAM_HEAD[2], 'คณะกรรมการ หรือชื่อทีมย่อย เช่น ทีมตรวจประเมิน'],
    [`${TEAM_HEAD[3]} (คณะกรรมการ)`, COMMITTEE.map(r => r.label).join(' · ')],
    [`${TEAM_HEAD[3]} (ทีมย่อย)`, SUB.map(r => r.label).join(' · ')],
    [TEAM_HEAD[4], 'ใส่เฉพาะผู้รับผิดชอบพื้นที่ · 1 คนหลายพื้นที่ = หลายแถว'],
    [TEAM_HEAD[5], 'เช่น PD1 · เว้นว่างได้'],
    [TEAM_HEAD[6], 'ใช้งาน หรือ ปิด · เว้นว่าง = ใช้งาน'],
    [], ['การอัพโหลด', 'คนเดิมตำแหน่งเดิม = แก้ · นอกนั้น = เพิ่ม · แถวที่ไม่อยู่ในไฟล์ไม่ถูกลบ'],
  ],
});

const readForm = (ctx) => async (sheets) => planForm(sheets, ctx);
const readTeam = (ctx) => async (sheets) => {
  const codes = teamCodes(sheets);
  if (!codes) return null;
  const r = await fetchByIds(codes, (c) => supabase.from('employees').select('id, name, employee_id_code').in('employee_id_code', c));
  if (r.error) throw new Error(r.error);
  return planTeam(sheets, { ...ctx, activity: ctx.activity.code, people: new Map(r.rows.map(e => [String(e.employee_id_code), e.name])) });
};
/* หัวข้อก่อน แล้วข้อ — ล้มกลางทาง = อัพโหลดไฟล์เดิมซ้ำได้ (เขียนทับด้วยลำดับเดิม ไม่เกิดแถวซ้ำ) */
const saveForm = ({ activity, year, topics }) => async (plan) => {
  const id = new Map(topics.map(t => [t.topic_no, t.chk_topic]));
  if (plan.topics.length) {
    const res = await supabase.from('chk_topic').upsert(plan.topics.map(t => ({ ...t, activity: activity.code, year, ...stamp() })), { onConflict: 'activity,year,topic_no' }).select('chk_topic, topic_no');
    if (!checkWriteRows(res, tr('บันทึกหัวข้อย่อย'))) return false;
    (res.data || []).forEach(t => id.set(t.topic_no, t.chk_topic));
  }
  for (let i = 0; i < plan.items.length; i += 500) {
    const rows = plan.items.slice(i, i + 500).map(({ topic_no, ...x }) => ({ ...x, chk_topic: id.get(topic_no), ...stamp() }));
    if (!checkWriteRows(await supabase.from('chk_item').upsert(rows, { onConflict: 'chk_topic,item_no' }).select('chk_item'), tr('บันทึกข้อตรวจ'))) return false;
  }
  if (plan.plan.length) {
    const rows = plan.plan.map(p => ({ week_start: p.week_start, chk_topic: id.get(p.topic_no), activity: activity.code, year, ...stamp() }));
    if (!checkWriteRows(await supabase.from('chk_plan').upsert(rows, { onConflict: 'activity,year,week_start' }).select('week_start'), tr('บันทึกแผน'))) return false;
  }
  return true;
};
const saveTeam = () => async (plan) => checkWriteRows(await supabase.from('act_team').upsert(plan.save.map(r => ({ ...r, ...stamp() })), { onConflict: 'team_key' }).select('act_team'), tr('บันทึกทีม'));

const KIND = {
  form: { k: 'chk_form', title: 'อัพโหลดแบบตรวจ', read: readForm, save: saveForm, sample: downloadForm },
  team: { k: 'act_team', title: 'อัพโหลดทีม', read: readTeam, save: saveTeam, sample: downloadTeam },
};

/** @param {{ kind: 'form'|'team', ctx: any, onClose: () => void, onDone: () => void }} p  ctx = { activity: {code,name}, year, … } ตามชนิด */
export default function SheetUpload({ kind, ctx, onClose, onDone }) {
  const K = KIND[kind];
  const ref = useRef(null);
  const [got, setGot] = useState(null);     // { name, plan, from }
  const [wrong, setWrong] = useState(null);
  const [busy, setBusy] = useState(false);
  const { activity, year } = ctx;

  const read = async (file) => {
    if (!file) return;
    setBusy(true); setGot(null); setWrong(null);
    try {
      const XLSX = await import('xlsx');
      const wb = XLSX.read(await file.arrayBuffer());
      const sheets = wb.SheetNames.map(name => ({ name, rows: XLSX.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: '', blankrows: true }) }));
      const plan = await K.read(ctx)(sheets);
      if (plan) setGot({ name: file.name, plan, from: sheetOrigin(sheets) });
      else { const other = whichImport(sheets, K.k); if (other) setWrong(other); else toast.error(tr('ไม่พบหัวคอลัมน์ในไฟล์นี้ ใช้ไฟล์ที่ดาวน์โหลดจากหน้านี้')); }
    } catch (e) { toast.error(`${tr('อ่านไฟล์ไม่สำเร็จ')}: ${e?.message || e}`); }
    setBusy(false);
  };
  const save = async () => {
    setBusy(true);
    const ok = await K.save(ctx)(got.plan);
    setBusy(false);
    if (ok) { toast.success(`${tr('บันทึกแล้ว')} ${got.plan.rows.length} ${tr('รายการ')}`); onDone(); }
  };
  const p = got?.plan;
  const n = (kd) => p.rows.filter(r => r.kind === kd).length;
  const moved = got?.from && (got.from.code !== activity.code || got.from.year !== year);
  return (
    <Modal width={560} busy={busy} dirty={!!p?.rows.length} onClose={onClose} title={`${tr(K.title)} ${activity.name} ${yearDisplay(year)}`}
      footer={<><button type="button" className="pg-btn" disabled={busy} onClick={onClose}>{tr('ยกเลิก')}</button>
        <BusyButton variant="primary" busy={busy} disabled={!p || !!p.errors.length || !p.rows.length} onClick={save}>{tr('บันทึก')}</BusyButton></>}>
      <Body>
        {!p && <ImportInfo k={K.k} compact sample={{ label: 'ดาวน์โหลดไฟล์ปีนี้ (ใช้เป็นแม่แบบ)', onClick: () => K.sample(ctx) }} />}
        <div><ImportButton k={K.k} disabled={busy} onClick={() => ref.current?.click()} />
          <input ref={ref} type="file" accept=".xlsx,.xls" style={{ display: 'none' }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; read(f); }} /></div>
        {wrong && <WrongFileNote k={wrong} here={K.k} onGo={onClose} />}
        {moved && <NoticeBar tone="warn">{tr('ไฟล์นี้มาจาก')} {got.from.name} {got.from.year ? yearDisplay(got.from.year) : ''} {tr('กำลังใส่ใน')} {activity.name} {yearDisplay(year)}</NoticeBar>}
        {p && <div style={{ fontSize: 13 }}><b>{got.name}</b><br />{tr('เพิ่ม')} <b>{n('add')}</b> · {tr('แก้ไข')} <b>{n('edit')}</b>{p.keep ? <> · {tr('มีในระบบแต่ไม่อยู่ในไฟล์ (ไม่ลบ)')} <b>{p.keep}</b></> : null}</div>}
        {p?.errors.length ? <>
          <NoticeBar tone="bad">{tr('ยังบันทึกไม่ได้ แก้ในไฟล์แล้วอัพโหลดใหม่')} ({p.errors.length} {tr('แถว')})</NoticeBar>
          <Table cols={['แถวใน Excel', 'ต้องแก้']}>{p.errors.slice(0, 100).map((e, i) => <tr key={i}><td style={{ ...num, width: 90, textAlign: 'center' }}>{e.n}</td><td style={{ ...td, whiteSpace: 'normal' }}>{tr(e.msg)}{e.ref ? ` ${e.ref}` : ''}</td></tr>)}</Table>
        </> : p?.rows.length ? (
          <Table cols={['แถวใน Excel', 'ทำอะไร', 'รายการ']}>{p.rows.slice(0, 200).map((r, i) => <tr key={i}><td style={{ ...num, width: 90, textAlign: 'center' }}>{r.n}</td><td style={{ ...td, width: 70 }}>{tr(r.kind === 'add' ? 'เพิ่ม' : 'แก้ไข')}</td><td style={{ ...td, width: '70%' }} className="tbl-grow">{r.text}</td></tr>)}</Table>
        ) : p ? <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('ข้อมูลในไฟล์ตรงกับในระบบแล้ว ไม่มีอะไรต้องบันทึก')}</div> : null}
        {p && !p.errors.length && p.rows.length > 200 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('… และอีก')} {p.rows.length - 200}</div>}
      </Body>
    </Modal>
  );
}
