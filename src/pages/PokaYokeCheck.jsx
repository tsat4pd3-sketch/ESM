import { useState, useEffect, useContext, useMemo, useCallback } from 'react';
import BusyButton from '../components/BusyButton';
import { supabase } from '../supabaseClient';
import { UserContext } from '../App';
import { can } from '../utils/permissions';
import { toast } from '../components/Toast';
import { ngReasonCheck } from '../utils/ngReason';   // 🚩 "ไม่ผ่านต้องมีเหตุผล" — กฎเดียวกับใบตรวจ AM/PM (23/11)
import { inSectionScope, scopedLines } from '../utils/sectionScope';
// picker กลาง (single-source audit 2026-09-07) — ไลน์/คน อ่านจากทะเบียน · สถานีจาก workstations ของไลน์
import LineSelect, { scopeLines as pickerLines } from '../components/LineSelect';
import InspectorCodeField from '../components/InspectorCodeField';   // 🪪 ผู้ตรวจ = สแกนบัตร (user เคาะ 01/12)
import { amBadgeGate } from '../utils/amApproval';
import { findByBadge, normBadgeCode } from '../utils/badgeCheckin';
import SelectOrFree from '../components/SelectOrFree';
import { loadLinesRes, LINE_COLUMNS } from '../utils/useProductionLines';
import PageHeader from '../components/PageHeader';
import StdFilterBar from '../components/StdFilterBar';
import useRowPick from '../components/RowPick';
import Page from '../components/Page';
import { DeleteButton, IconButton } from '../components/IconButton';
/* 🔴 "ยังไม่ได้ทดสอบ" ต้องแยกจาก "กะนี้ไม่ได้ผลิต" (13/10 · คำสั่ง user) */
import { loadRunDays, ranOn } from '../utils/runDays';
import Modal from '../components/Modal';
import { RegTable, regTd, regTh } from '../components/RegistryTable';
import OpenCloseFilter from '../components/OpenCloseFilter';
import { CheckPlus, CheckState } from '../components/StdCheck';
import NoticeBar from '../components/NoticeBar';
import { tr } from '../utils/i18n';
import { tint } from '../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { askConfirm } from '../utils/askConfirm';
import { notifyEvent } from '../utils/notifyEvent';
import WfRoundPanel from '../components/WfRoundPanel';   // ✍️ การเซ็นของรอบ (e-Workflow โหมดผูกเอกสาร · 25/11)   // 🔔 N3 (24/11): ทดสอบไม่ผ่าน = แจ้ง (เดิมเงียบ)
import { checkWriteRows } from '../utils/dbWrite';
import useTabParam from '../utils/useTabParam';
import { getWorkDate, getCurrentShift } from '../utils/workDate';   // วันทำงาน/กะ = ของกลาง (เลิกก๊อปเอง 01/12)
import { visibleInterval } from '../utils/usePolling';
import { RATE } from '../utils/refreshRates';
import { pokayokeShiftGate } from '../lib/pokayokeMonthly';
import PokaYokeMonthly from '../components/PokaYokeMonthly';
import { canWriteLine, writeBlockText } from '../utils/writeScope';
import Icon from '../components/Icon';   // 🔐 ชั้น ③ (19/11 · ออดิท check sheet)

/* ── Poka-Yoke Check — ทดสอบอุปกรณ์ error-proofing รายวัน/กะ (TPM · 2026-07-23) ──────
   ทะเบียนอุปกรณ์ต่อไลน์ (pokayoke_devices) + บันทึกทดสอบด้วยชิ้น master NG (pokayoke_checks)
   แท็บที่ 3 ใน Daily Checker · scope ไลน์ตามมาตรฐาน (leader→family · role อื่น→sections · admin/qa→ทั้งหมด)
   สิทธิ์: record = pokayoke:record · จัดการทะเบียน = pokayoke:manage · migration 20260723_pokayoke_check.sql

   🧭 ต้นแบบมาตรฐาน Daily Checker (2026-12-01 · user เคาะหลังไล่ UX ทุกแท็บ — "procedure ไม่เหมือนกัน งงไปหมด")
     แท็บย่อย `?sub=` 3 ตัว: ① ลงผลกะนี้ (`today`) · ② ตารางรายเดือน (`monthly` · `components/PokaYokeMonthly.jsx`)
     · ③ อุปกรณ์ (`devices` · เฉพาะ pokayoke:manage)
     · 🔴 **ห้ามลงย้อนหลัง/ล่วงหน้า** — วัน+กะ = กะปัจจุบันเสมอ (ไม่มีช่องเลือก) · ด่านตอนกด `pokayokeShiftGate()`
       + DB trigger `trg_pokayoke_checks_current_shift` (migration 20261201b) — ตรรกะเดียวกัน
     · 🔴 **ผู้ตรวจ = สแกนบัตร** (บังคับ · กฎตัดสิน `amBadgeGate` ตัวเดียวกับใบ AM) — บัญชีกลาง PDA บอกไม่ได้ว่าใครตรวจ
       เก็บ `checker_name` (ชื่อตามบัตร) + `checker_code` (รหัสบัตร)
     · 📄 docs/modules/check-sheet-audit.md §ต้นแบบมาตรฐาน
*/
/* แท็บย่อยมาตรฐาน Daily Checker — ไทยเก็บที่นี่ แปลตอนวาด (ด่าน i18n-map-label-at-declaration) */
const SUB_TABS = [
  { key: 'today', label: 'ลงผลกะนี้' },
  { key: 'monthly', label: 'ตารางรายเดือน' },
  { key: 'devices', label: 'อุปกรณ์', manage: true },
];
const SHIFT_LABEL = { day: 'กะเช้า (Shift 01)', night: 'กะดึก (Shift 02)' };

export default function PokaYokeCheck() {
  const { role, lineId: userLineId, sections: scopeSecs, fullName,
          section: homeSection, allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  const canRecord = can('pokayoke', 'record', role);
  const canManage = can('pokayoke', 'manage', role);
  const [tab, setTab] = useTabParam(canManage ? ['today', 'monthly', 'devices'] : ['today', 'monthly'], 'today', 'sub');

  const [lines, setLines] = useState([]);
  const [selLine, setSelLine] = useState('');
  /* 🕗 วัน+กะ = กะปัจจุบันเสมอ (ไม่มีช่องเลือก · user 01/12 "ห้ามย้อนวันเลย")
     นาฬิกาเดินทุกนาที (คำนวณในเครื่อง ไม่ยิงฐาน) — ข้ามกะแล้วจอตามเอง ไม่ค้างใบของกะที่ปิดไปแล้ว */
  const [cur, setCur] = useState(() => ({ date: getWorkDate(), shift: getCurrentShift() }));
  useEffect(() => visibleInterval(() => {
    const d = getWorkDate(), sh = getCurrentShift();
    setCur(c => (c.date === d && c.shift === sh ? c : { date: d, shift: sh }));
  }, RATE.METER), []);
  const selDate = cur.date, selShift = cur.shift;
  const [devices, setDevices] = useState([]);
  const [checks, setChecks] = useState({});   // device_id → check row
  /* 🪪 รหัสบัตรผู้ตรวจ — สแกนครั้งเดียวใช้ทั้งกะ · ผูกกับกะที่สแกน ⇒ ข้ามกะ = ว่างเอง
     (กะใหม่มักเป็นคนใหม่ — ห้ามใช้บัตรคนกะก่อนลงผลแทน) */
  const curKey = `${cur.date}|${cur.shift}`;
  const [badge, setBadge] = useState({ code: '', at: '' });
  const inspectorCode = badge.at === curKey ? badge.code : '';
  const setInspectorCode = (code) => setBadge({ code, at: curKey });
  const [loading, setLoading] = useState(true);
  const [dEditing, setDEditing] = useState(null); // อุปกรณ์ที่กำลังเพิ่ม/แก้

  useEffect(() => {
    loadLinesRes() // LINE_COLUMNS = ครบตามสัญญา <LineSelect> (2026-09-07)
      .then(({ data }) => setLines(data || []));
  }, []);

  /* สถานีของไลน์ที่กำลังแก้อุปกรณ์ (Main `workstations`) — จุดงานเลือกจากทะเบียน ไม่พิมพ์เอง (audit #24 · 2026-09-07)
     <SelectOrFree> = ระบุเองสำหรับอุปกรณ์ที่ไม่ได้อยู่ประจำสถานี · guard alive กัน stale-response ตอนสลับไลน์ */
  const [stations, setStations] = useState([]);
  const editLine = dEditing?.line_name || '';
  useEffect(() => {
    if (!editLine) { setStations([]); return; }
    let alive = true;
    supabase.from('workstations').select('station_name').eq('line_name', editLine).order('station_name')
      .then(({ data }) => { if (alive) setStations([...new Set((data || []).map(w => w.station_name).filter(Boolean))]); });
    return () => { alive = false; };
  }, [editLine]);

  // scope ไลน์มาตรฐาน
  /* 🔴 ลิสต์ของ picker ต้อง "ไม่ตาย" — ส่วนงานที่ไม่มีไลน์ผลิตสังกัด (QA · Planning&Store · ฝั่งช่าง)
     กรองแล้วเหลือ 0 ⇒ dropdown ว่าง = ใช้ฟีเจอร์ไม่ได้ทั้งหน้า (เคสจริง 26/10 · ด่าน line-picker-never-dead)
     ⇒ ผ่าน `scopeLines()` ของกลาง (components/LineSelect.jsx) = "กรองแล้วไม่เหลือ = ไม่กรอง" */
  const visibleLines = useMemo(() => {
    const arr = pickerLines(lines, { role, lineId: userLineId, sections: scopeSecs, scopeIdx });
    return [...arr].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [lines, role, userLineId, scopeSecs, scopeIdx]);

  useEffect(() => { if (!selLine && visibleLines.length) setSelLine(visibleLines[0].name); }, [visibleLines, selLine]);

  /* วันนี้/กะนี้ไลน์นี้เปิดกะไหม — `null` ระหว่างโหลด · `{ok:false}` = อ่านไม่ได้ (⇒ เขียนบนจอว่าไม่รู้) */
  const [runs, setRuns] = useState(null);

  const load = useCallback(async () => {
    if (!selLine) { setDevices([]); setChecks({}); setRuns(null); setLoading(false); return; }
    setLoading(true);
    // กะนี้ไลน์นี้เปิดกะจริงไหม (DR · คนละ project) — ล้ม = "ไม่รู้" ห้ามแปลว่าไม่ได้ผลิต
    loadRunDays({ lineNames: [selLine], from: selDate, to: selDate }).then(setRuns);
    const { data: devs } = await supabase.from('pokayoke_devices').select('*').eq('line_name', selLine).order('sort').order('id');
    const list = devs || [];
    setDevices(list);
    if (list.length) {
      const { data: chk } = await supabase.from('pokayoke_checks')
        .select('*').in('device_id', list.map(d => d.id)).eq('check_date', selDate).eq('shift', selShift);
      const m = {}; (chk || []).forEach(c => { m[c.device_id] = c; });
      setChecks(m);
    } else setChecks({});
    setLoading(false);
  }, [selLine, selDate, selShift]);
  useEffect(() => { load(); }, [load]);

  /* 🔐 ชั้น ③ (19/11 · ออดิท check sheet) — `pokayoke:record/manage` บอกแค่ "กดเป็นไหม"
     ไม่ได้บอกว่า "อุปกรณ์ของไลน์นี้เป็นของหน่วยงานเราไหม" ⇒ เดิมเลือกไลน์ส่วนงานอื่นแล้วลงผล/แก้ทะเบียนได้
     · ต้นแบบเดียวกับ LPA · ตรวจข้อมูลจริงก่อนใส่ด่าน: 13 คู่ (ผู้บันทึก × ไลน์) ของ 1,296 ผลทดสอบ ผ่านหมด
     · เช็คที่ไลน์ของ "ตัวอุปกรณ์" ไม่ใช่ไลน์ที่เลือกบนจอ (ตัวเลือกบนจอเป็นตัวกรองการดู ไม่ใช่ด่าน) */
  const wCtx = { role, section: homeSection, sections: scopeSecs, allUnits, respCostCenters, scopeIdx };
  const lineWrite = canWriteLine(wCtx, selLine, lines);
  const lineGuard = (lineName, what) => {
    const w = canWriteLine(wCtx, lineName, lines);
    if (w.ok) return true;
    const sec = lines.find(l => l.name === lineName)?.section || '';
    toast.error(writeBlockText(w, { what: `${what}${tr("ของไลน์")} ${lineName}`, unit: sec }));
    return false;
  };

  /* 🚩 "ไม่ผ่าน" ต้องมีเหตุผล (23/11 · คำสั่ง user — ขยายจากใบตรวจ AM/PM)
     ทำไม: ปุ่มนี้ **กดครั้งเดียวเขียนฐานทันที** (upsert) ⇒ กดพลาดคือบันทึกไปแล้ว
     เคสเดียวกับที่หน้างานเจอกับใบตรวจ AM/PM (*"เกิดการกดผิดและพนักงานไม่รู้ตัว"*)
     🔴 กด "ไม่ผ่าน" แล้ว **ยังไม่เขียน** — เปิดช่องเหตุผลก่อน ต้องกดยืนยันถึงบันทึก
     🔴 ตัดสินด้วย `ngReasonCheck()` ตัวเดียวกับใบตรวจ ห้ามเขียนเกณฑ์ชุดที่ 2
        (`fail` ของจอนี้ = `ng` ของกฎนั้น) · "ผ่าน" ไม่บังคับเหมือนเดิม */
  const [pendFail, setPendFail] = useState({});   // deviceId → ข้อความเหตุผลที่กำลังพิมพ์
  const askFail = (d) => setPendFail(m => ({ ...m, [d.id]: checks[d.id]?.note || '' }));
  const dropFail = (id) => setPendFail(m => { const n = { ...m }; delete n[id]; return n; });

  // บันทึกผลทดสอบ 1 อุปกรณ์ (upsert)
  const saveCheck = async (device, patch) => {
    if (!canRecord) { toast.error(tr("ไม่มีสิทธิ์บันทึก")); return; }
    if (!lineGuard(device.line_name, 'ผลทดสอบ Poka-Yoke ')) return;
    /* 🕗 ด่านกะปัจจุบัน — คิดใหม่ "ตอนกด" (เปิดจอค้างข้ามกะ = จอยังโชว์ใบกะเก่า) · DB ปฏิเสธซ้ำอีกชั้น */
    const gate = pokayokeShiftGate({ date: selDate, shift: selShift });
    if (!gate.ok) { toast.error(gate.text); setCur(gate.cur); return; }
    /* 🪪 ผู้ตรวจ = คนตามบัตร (อ่านทะเบียนพนักงาน "ตอนกด" · ไม่พบ/ซ้ำ/อ่านไม่ได้ = ไม่บันทึก — ไม่รู้ว่าใครตรวจ) */
    const raw = inspectorCode.trim();
    let badgeEmp = null;
    {
      let hits = 0, loadError = false;
      if (normBadgeCode(raw)) {
        const { data: rows, error: eEmp } = await supabase.from('employees')
          .select('id, employee_id_code, name').in('employee_id_code', [...new Set([raw, normBadgeCode(raw)])]);
        loadError = !!eEmp;
        hits = (rows ?? []).filter(e => normBadgeCode(e.employee_id_code) === normBadgeCode(raw)).length;
        badgeEmp = findByBadge(rows ?? [], raw);
      }
      const bg = amBadgeGate({ code: raw, employee: badgeEmp, hits, loadError, kind: 'Poka-Yoke' });
      if (!bg.ok) { toast.error(bg.code === 'no_code' ? tr('สแกนบัตรผู้ตรวจก่อนบันทึก (คนที่ทดสอบจริง — หัวหน้าทดสอบแทน = สแกนบัตรตัวเอง)') : bg.text); return; }
    }
    const prev = checks[device.id] || {};
    /* 🔴 ด่านตอนเขียนจริง ไม่ใช่แค่ซ่อนปุ่ม — ช่องหมายเหตุเดิมลบข้อความทิ้งได้ */
    {
      const willResult = patch.result ?? prev.result ?? 'pass';
      const willNote = patch.note ?? prev.note ?? '';
      const chk = ngReasonCheck({ attr: willResult === 'fail' ? 'ng' : 'ok', text: willNote });
      if (!chk.ok) {
        toast.error(`${device.code ? `${device.code} · ` : ''}${device.name}: ${chk.blockText}`);
        askFail(device);
        return;
      }
    }
    const { data: { user } } = await supabase.auth.getUser();
    const row = {
      device_id: device.id, check_date: selDate, shift: selShift,
      result: patch.result ?? prev.result ?? 'pass',
      detected: patch.detected ?? prev.detected ?? null,
      note: patch.note ?? prev.note ?? null,
      checker_name: badgeEmp.name || null,
      checker_code: raw,
      created_by: user?.id || null,
    };
    const { data, error } = await supabase.from('pokayoke_checks')
      .upsert(row, { onConflict: 'device_id,check_date,shift' }).select().single();
    if (error) { toast.error((tr('บันทึกไม่สำเร็จ') + ': ') + error.message); return; }
    setChecks(m => ({ ...m, [device.id]: data }));
    dropFail(device.id);
    /* 🔔 N3 (24/11 · คำสั่ง user): อุปกรณ์กันผิดพลาด "จับของเสียไม่ได้" = ของต้องสงสัยไหลต่อ ⇒ แจ้งทันที
       ผู้รับตามทะเบียน `pokayoke_fail` (supervisor + QA ของส่วนงานไลน์ · แก้ที่ /notification-config)
       · แจ้งเฉพาะตอนเปลี่ยนเป็น "ไม่ผ่าน" (บันทึกซ้ำ/แก้โน้ตของใบที่ไม่ผ่านอยู่แล้ว = ไม่ยิงซ้ำ) */
    if (row.result === 'fail' && prev.result !== 'fail') notifyEvent({
      event: 'pokayoke_fail', type: 'error', ref_table: 'pokayoke_checks', ref_id: data?.id,
      line_name: device.line_name, actor: row.checker_name || fullName,
      link: `/daily-checker?tab=pokayoke`,
      lines: [
        `🏭 ${tr("ไลน์")}: ${device.line_name} · ${selShift === 'night' ? tr('กะดึก') : tr('กะเช้า')} · 📅 ${selDate}`,
        `🛡️ ${device.code ? `${device.code} · ` : ''}${device.name}${device.station ? ` (${device.station})` : ''}`,
        `❌ ${tr("ทดสอบไม่ผ่าน")}: ${row.note || '-'}`,
      ],
    });
    return true;
  };

  const [devClosed, setDevClosed] = useState(false);   // แท็บอุปกรณ์ = หน้าจัดการ: กรองแค่ เปิด/ปิด (UI §6.73)
  const devShown = devices.filter(d => !!d.is_active !== devClosed);
  /* ➕ popup ลงผล (UI §6.73) — เปิดทีละอุปกรณ์ · บันทึกสำเร็จ (checks เปลี่ยน) = ปิดเอง · ไม่สำเร็จ = เปิดค้างให้แก้ */
  const [openId, setOpenId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [noteDraft, setNoteDraft] = useState({ id: null, text: '' });
  const openDev = tab === 'today' ? devices.find(d => d.id === openId) || null : null;
  const openCheck = openDev ? checks[openDev.id] : null;
  const openNote = openDev && noteDraft.id === openDev.id ? noteDraft.text : (openCheck?.note || '');
  const closeCheck = () => { if (openId != null) dropFail(openId); setNoteDraft({ id: null, text: '' }); setOpenId(null); };
  const saveIn = async (d, patch) => {
    setSaving(true);
    try { if (await saveCheck(d, patch)) closeCheck(); } finally { setSaving(false); }
  };
  /* ลบ = เฉพาะผลของกะปัจจุบัน (กะที่ปิดแล้วเป็นหลักฐาน — ลบไม่ได้) · นับแถวจริง (RLS/ใบล็อกแล้ว = ไม่ขึ้นว่าสำเร็จ) */
  const deleteCheck = async (d) => {
    const c = checks[d.id];
    if (!c || !canRecord || !lineGuard(d.line_name, 'ผลทดสอบ Poka-Yoke ')) return;
    const gate = pokayokeShiftGate({ date: c.check_date, shift: c.shift });
    if (!gate.ok) { toast.error(gate.text); setCur(gate.cur); return; }
    if (!await askConfirm(`${tr('ลบผลทดสอบ')} "${d.name}"?`)) return;
    setSaving(true);
    try {
      if (!checkWriteRows(await supabase.from('pokayoke_checks').delete().eq('id', c.id).select('id'), tr('ลบผลทดสอบ'))) return;
      setChecks(m => { const n = { ...m }; delete n[d.id]; return n; });
      closeCheck();
    } finally { setSaving(false); }
  };

  // ── ทะเบียนอุปกรณ์ ──
  const saveDevice = async () => {
    if (!dEditing.name?.trim()) { toast.error(tr("กรอกชื่ออุปกรณ์")); return; }
    // ย้ายของต้องเช็ค 2 ฝั่ง: ไลน์เดิมของแถว (ต้นทาง) + ไลน์ที่กำลังจะเขียน (ปลายทาง)
    const orig = dEditing.id ? devices.find(x => x.id === dEditing.id) : null;
    if (orig && !lineGuard(orig.line_name, 'อุปกรณ์ Poka-Yoke ')) return;
    if (!lineGuard(dEditing.line_name || selLine, 'อุปกรณ์ Poka-Yoke ')) return;
    const row = {
      ...(dEditing.id ? { id: dEditing.id } : {}),
      line_name: dEditing.line_name || selLine,
      code: dEditing.code?.trim() || null, name: dEditing.name.trim(),
      station: dEditing.station?.trim() || null, test_method: dEditing.test_method?.trim() || null,
      master_ref: dEditing.master_ref?.trim() || null, sort: Number(dEditing.sort) || 0,
      is_active: dEditing.is_active !== false,
    };
    const { error } = await supabase.from('pokayoke_devices').upsert(row, { onConflict: 'id' });
    if (error) { toast.error((tr('บันทึกไม่สำเร็จ') + ': ') + error.message); return; }
    toast.success(tr("บันทึกอุปกรณ์แล้ว")); setDEditing(null); load();
  };
  /* 🗑️ ลบอุปกรณ์ (19/11 · ออดิท check sheet ข้อ 3) — เดิม FK `on delete cascade` ⇒ ลบอุปกรณ์ =
     **ผลทดสอบย้อนหลังทั้งหมดหายถาวร** (หลักฐานการตรวจ error-proofing) ⇒
     · มีประวัติ = ห้ามลบ เสนอ "ปิดใช้งาน" แทน (`is_active=false` · หายจากใบตรวจ แต่ประวัติยังอยู่)
     · ไม่มีประวัติ (เพิ่มผิด) = ลบได้ · นับประวัติไม่ได้ = ห้ามลบ (fail-closed)
     · ฝั่ง DB เปลี่ยน FK เป็น `restrict` แล้ว (migration 20261119_pokayoke_checks_fk_restrict) = ตาข่ายชั้นสุดท้าย */
  const deleteDevice = async (d) => {
    if (!lineGuard(d.line_name, 'อุปกรณ์ Poka-Yoke ')) return;
    const { count, error: cErr } = await supabase.from('pokayoke_checks')
      .select('id', { count: 'exact', head: true }).eq('device_id', d.id);
    if (cErr || count == null) { toast.error(`${tr("นับประวัติผลทดสอบไม่สำเร็จ — ยังไม่ลบ")}${cErr ? `: ${cErr.message}` : ''}`); return; }
    if (count > 0) {
      if (!await askConfirm(`"${d.name}" ${tr("มีผลทดสอบย้อนหลัง")} ${count} ${tr("ครั้ง — ลบไม่ได้เพราะจะทำให้ประวัติการตรวจหาย\\n\\nปิดใช้งานแทนไหม? (หายจากใบตรวจ แต่ผลทดสอบย้อนหลังยังอยู่ครบ")})`)) return;
      if (!checkWriteRows(await supabase.from('pokayoke_devices').update({ is_active: false })
        .eq('id', d.id).select('id'), tr("ปิดใช้งานอุปกรณ์"))) return;
      toast.success(`${tr("ปิดใช้งาน")} "${d.name}" ${tr("แล้ว")}`); load(); return;
    }
    if (!await askConfirm(`${tr("ลบอุปกรณ์")} "${d.name}"? (${tr("ยังไม่มีผลทดสอบ")})`)) return;
    if (!checkWriteRows(await supabase.from('pokayoke_devices').delete().eq('id', d.id).select('id'), tr("ลบอุปกรณ์"))) return;
    load();
  };

  const ran = ranOn(runs, selDate, selShift);   // true ผลิต · false ไม่ผลิต · null ไม่รู้
  const activeDevs = devices.filter(d => d.is_active);
  const done = activeDevs.filter(d => checks[d.id]).length;
  const failN = activeDevs.filter(d => checks[d.id]?.result === 'fail').length;

  const shiftChip = `${selDate} · ${tr(SHIFT_LABEL[selShift])}`;

  const pick = useRowPick(devShown);
  const cpick = useRowPick(activeDevs);
  const checkTools = cpick.check(d => !!checks[d.id], d => setOpenId(d.id));

  return (
    <Page>
      <PageHeader title="Poka-Yoke Check" icon="🛡️"
        sub={tr("ทดสอบ error-proofing ด้วยชิ้น master NG ทุกกะ — จับ NG ได้ = ผ่าน")}
        tabs={SUB_TABS.filter(t => !t.manage || canManage).map(t => ({ key: t.key, label: tr(t.label) }))}
        tab={tab} onTab={setTab}
        tools={tab === 'devices' && canManage ? [pick.tool('edit', d => setDEditing({ ...d })), pick.tool('delete', d => deleteDevice(d)), { key: 'add', label: tr('เพิ่มอุปกรณ์'), onClick: () => setDEditing({ line_name: selLine, name: '', is_active: true, sort: (Math.max(0, ...devices.map(d => d.sort || 0)) + 1) }) }].filter(Boolean) : tab === 'devices' ? undefined : tab === 'today' ? checkTools || undefined : undefined} />

      {tab === 'monthly' && <PokaYokeMonthly visibleLines={visibleLines} selLine={selLine} onLine={setSelLine} />}

      {tab === 'devices' && canManage && (
        <>
          <StdFilterBar crumbs={[{ label: 'Poka-Yoke Check' }, { label: 'อุปกรณ์' }]}>
            <LineSelect lines={visibleLines} value={selLine} onChange={setSelLine} placeholder={null} />
            <OpenCloseFilter closed={devClosed} onChange={setDevClosed} />
          </StdFilterBar>
          {selLine && !lineWrite.ok && (
            <NoticeBar tone="warn" style={{ marginBottom: 10 }}><Icon glyph="🔒" size="1em" /> {writeBlockText(lineWrite, { what: `${tr("ทะเบียน Poka-Yoke ของไลน์")} ${selLine}`, unit: lines.find(l => l.name === selLine)?.section || '' })}</NoticeBar>
          )}
          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด...')}</div>
          ) : devices.length === 0 ? (
            <div style={emptyBox}>{tr("ยังไม่มีอุปกรณ์ poka-yoke ของไลน์")} {selLine} — {tr("กด \"เพิ่มอุปกรณ์\"")}</div>
          ) : (
            <RegTable cards sortable minWidth={820}>
              <thead><tr>
                <th style={regTh}>{tr('อุปกรณ์')}</th><th style={regTh}>{tr('จุดงาน/ตำแหน่ง')}</th>
                <th style={regTh}>{tr('วิธีทดสอบ')}</th><th style={regTh}>master NG</th>{!pick.on && <th style={regTh} />}
              </tr></thead>
              <tbody>
                {devShown.length === 0 && <tr><td colSpan={5} style={{ ...regTd, textAlign: 'center', color: 'var(--muted)', padding: 28 }}>{tr('ไม่มีรายการ')}</td></tr>}
                {devShown.map(d => (
                  <tr key={d.id} {...pick.row(d, x => setDEditing({ ...x }))}>
                    <td className="tbl-grow" style={{ ...regTd, width: '30%', fontWeight: 700 }}>{d.code ? `${d.code} · ` : ''}{d.name}</td>
                    <td style={regTd}>{d.station || '—'}</td>
                    <td className="tbl-grow" style={{ ...regTd, width: '30%', color: 'var(--text2)' }}>{d.test_method || '—'}</td>
                    <td style={regTd}>{d.master_ref || '—'}</td>
                    {!pick.on && <td className="tbl-free" style={{ ...regTd, textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', gap: 6 }}>
                        <IconButton onClick={() => setDEditing({ ...d })} title={tr('แก้ไข')}><Icon glyph="✏️" size="1em" /></IconButton>
                        <DeleteButton onClick={() => deleteDevice(d)} title={tr('ลบ')} />
                      </span>
                    </td>}
                  </tr>
                ))}
              </tbody>
            </RegTable>
          )}
        </>
      )}

      {tab === 'today' && (
        <>
          {/* วัน+กะ ไม่มีช่องเลือก — ลงผลได้เฉพาะกะปัจจุบัน (user 01/12 · ด่านซ้ำฝั่ง DB) */}
          <StdFilterBar crumbs={[{ label: 'Poka-Yoke Check' }, { label: 'ลงผลกะนี้' }]}>
            <LineSelect lines={visibleLines} value={selLine} onChange={setSelLine} placeholder={null} />
            <span style={{ ...chip('var(--accent)'), fontSize: 12.5, fontWeight: 800 }} title={tr('ลงผลได้เฉพาะกะปัจจุบัน — ย้อนหลัง/ล่วงหน้าไม่ได้ · ดูวันก่อนหน้าที่แท็บ "ตารางรายเดือน"')}>
              {shiftChip} · {tr('กะปัจจุบัน')}
            </span>
          </StdFilterBar>

          {(canRecord || canManage) && selLine && !lineWrite.ok && (
            <NoticeBar tone="warn" style={{ marginBottom: 10 }}><Icon glyph="🔒" size="1em" /> {writeBlockText(lineWrite, { what: `${tr("ใบ Poka-Yoke ของไลน์")} ${selLine}`, unit: lines.find(l => l.name === selLine)?.section || '' })}</NoticeBar>
          )}

          {/* 🔴 "ยังไม่ทดสอบ" กับ "กะนี้ไม่ได้ผลิต" คนละเรื่อง (utils/dailyCheckDay.js) */}
          {ran === false && (
            <NoticeBar tone="info" icon="⚪" style={{ marginBottom: 10 }}>
              <b>{selLine}</b> {tr('ยังไม่ได้เปิดกะใน')} {tr(SHIFT_LABEL[selShift])} — <b>{tr('ยังไม่ต้องทดสอบ')}</b> · {tr("อุปกรณ์ที่ยังว่างอยู่ไม่นับเป็นขาดตรวจ")}
            </NoticeBar>
          )}
          {ran == null && runs && (
            <NoticeBar tone="warn" style={{ marginBottom: 10 }}>
              {tr("อ่านข้อมูลการเปิดกะไม่สำเร็จ — บอกไม่ได้ว่ากะนี้ไลน์นี้เดินหรือไม่ ⇒ ที่ว่างอยู่อาจเป็น \"ไม่ได้ผลิต\" ไม่ใช่ \"ขาดตรวจ")}"
            </NoticeBar>
          )}

          {/* ✍️ การเซ็นของกะนี้ — รอบที่จบไปแล้ว (เช่น รายสัปดาห์) เซ็นได้ที่แท็บ "ตารางรายเดือน" */}
          <WfRoundPanel subject="pokayoke" line={selLine} date={selDate} shift={selShift}
            hasData={done > 0} summary={`${tr('ทดสอบแล้ว')} ${done}/${activeDevs.length}${failN ? ` · ${tr('ไม่ผ่าน')} ${failN}` : ''}`} />

          {activeDevs.length > 0 && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10, fontSize: 12, fontWeight: 700 }}>
              <span style={chip('var(--text2)')}>{tr('ทดสอบแล้ว')} {done}/{activeDevs.length}</span>
              {failN > 0 && <span style={chip('var(--red)')}>{tr('❌ ไม่ผ่าน')} {failN}</span>}
              {done - failN > 0 && <span style={chip('var(--green)')}>{tr('✅ ผ่าน')} {done - failN}</span>}
              {done < activeDevs.length && ran !== false && <span style={chip('var(--amber)')}>{tr('รอทดสอบ')} {activeDevs.length - done}</span>}
              {done < activeDevs.length && ran === false && <span style={chip('var(--muted)')}>{tr('ไม่ต้องทดสอบ (ไม่ได้ผลิต)')} {activeDevs.length - done}</span>}
            </div>
          )}

          {loading ? (
            <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)' }}>{tr('กำลังโหลด...')}</div>
          ) : activeDevs.length === 0 ? (
            <div style={emptyBox}>
              {tr("ยังไม่มีอุปกรณ์ poka-yoke ของไลน์")} {selLine} — {canManage ? tr("เพิ่มได้ที่แท็บ \"อุปกรณ์\"") : tr("ให้หัวหน้าลงทะเบียนอุปกรณ์ก่อน")}
            </div>
          ) : (
            <RegTable cards sortable minWidth={760}>
              <thead><tr>
                <th style={regTh}>{tr('อุปกรณ์')}</th><th style={regTh}>{tr('จุดงาน/ตำแหน่ง')}</th>
                <th style={regTh}>{tr('สถานะ')}</th><th style={regTh}>{tr('ผู้ตรวจ')}</th><th style={regTh}>{tr('หมายเหตุ')}</th>{!cpick.on && <th style={regTh} />}
              </tr></thead>
              <tbody>
                {activeDevs.map(d => {
                  const c = checks[d.id];
                  return (
                    <tr key={d.id} {...cpick.row(d, x => setOpenId(x.id))}>
                      <td className="tbl-grow" style={{ ...regTd, width: '34%', fontWeight: 700 }}>{d.code ? `${d.code} · ` : ''}{d.name}</td>
                      <td style={regTd}>{d.station || '—'}</td>
                      <td style={regTd}>
                        <CheckState tone={c?.result === 'fail' ? 'bad' : c?.result === 'pass' ? 'ok' : ran === false ? 'none' : 'warn'}>
                          {c?.result === 'fail' ? tr('ไม่ผ่าน') : c?.result === 'pass' ? tr('ผ่าน') : ran === false ? tr('ไม่ต้องทดสอบ') : tr('รอทดสอบ')}
                        </CheckState>
                      </td>
                      <td style={regTd}>{c?.checker_name || '—'}</td>
                      <td className="tbl-grow" style={{ ...regTd, color: 'var(--text2)' }}>{c?.note || '—'}</td>
                      {!cpick.on && <td className="tbl-free" style={{ ...regTd, textAlign: 'right' }}><CheckPlus done={!!c} name={d.name} onClick={() => setOpenId(d.id)} /></td>}
                    </tr>
                  );
                })}
              </tbody>
            </RegTable>
          )}
        </>
      )}

      {/* ➕ popup ลงผล/แก้ไข/ลบ ของอุปกรณ์ที่กด + (UI §6.73) */}
      {openDev && (
        <Modal title={`${openDev.code ? `${openDev.code} · ` : ''}${openDev.name}`} sub={[openDev.station, shiftChip].filter(Boolean).join(' · ')}
          busy={!!saving} onClose={closeCheck}
          footer={<>
            {canRecord && openCheck && <DeleteButton onClick={() => deleteCheck(openDev)} disabled={!!saving} title={tr('ลบผลทดสอบ')} style={{ marginRight: 'auto' }} />}
            <button type="button" className="pg-btn" onClick={closeCheck} disabled={!!saving}>{tr('ปิด')}</button>
            {pendFail[openDev.id] != null ? (
              <button type="button" className="pg-btn primary" disabled={!canRecord || !!saving || !pendFail[openDev.id].trim()}
                onClick={() => saveIn(openDev, { result: 'fail', detected: false, note: pendFail[openDev.id].trim() })}>{tr('ยืนยันไม่ผ่าน')}</button>
            ) : openCheck && openNote !== (openCheck.note || '') ? (
              <button type="button" className="pg-btn primary" disabled={!canRecord || !!saving} onClick={() => saveIn(openDev, { note: openNote })}>{tr('บันทึก')}</button>
            ) : null}
          </>}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {(openDev.test_method || openDev.master_ref) && (
              <div style={{ fontSize: 12.5, color: 'var(--text2)', lineHeight: 1.6 }}>
                {openDev.test_method && <div>{tr('วิธี')}: {openDev.test_method}</div>}
                {openDev.master_ref && <div>master NG: {openDev.master_ref}</div>}
              </div>
            )}
            {canRecord && (
              <InspectorCodeField value={inspectorCode} onChange={setInspectorCode} required
                label={tr('ผู้ตรวจ — สแกนบัตรพนักงาน (คนที่ทดสอบจริง)')} />
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              <button disabled={!canRecord || !!saving} onClick={() => saveIn(openDev, { result: 'pass', detected: true })}
                style={{ ...resBtn(openCheck?.result === 'pass' && pendFail[openDev.id] == null, 'var(--green)', canRecord), flex: 1, minHeight: 44 }}>{tr('ผ่าน (จับ NG ได้)')}</button>
              {/* 🚩 ไม่เขียนทันที — เปิดช่องเหตุผลก่อน (กดพลาด = ยังไม่บันทึก) */}
              <button disabled={!canRecord || !!saving} onClick={() => askFail(openDev)}
                style={{ ...resBtn(openCheck?.result === 'fail' || pendFail[openDev.id] != null, 'var(--red)', canRecord), flex: 1, minHeight: 44 }}>{tr('ไม่ผ่าน')}</button>
            </div>
            {pendFail[openDev.id] != null ? (
              <textarea autoFocus rows={3} value={pendFail[openDev.id]} disabled={!canRecord}
                onChange={e => setPendFail(m => ({ ...m, [openDev.id]: e.target.value }))}
                placeholder={tr('เหตุผลที่ไม่ผ่าน (บังคับ) — เจออะไร / ทำอะไรต่อ')}
                style={{ width: '100%', borderColor: pendFail[openDev.id].trim() ? undefined : 'var(--amber)' }} />
            ) : openCheck && (
              <textarea rows={2} value={openNote} disabled={!canRecord} onChange={e => setNoteDraft({ id: openDev.id, text: e.target.value })}
                placeholder={tr('หมายเหตุ / การแก้ไข (ถ้าไม่ผ่าน)')} style={{ width: '100%' }} />
            )}
            {openCheck && <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ผู้ตรวจ:')} {openCheck.checker_name || '—'}{openCheck.checker_code ? ` (${openCheck.checker_code})` : ''}</div>}
          </div>
        </Modal>
      )}

      {/* modal ทะเบียนอุปกรณ์ */}
      {dEditing && (
        <div className="modal-scroll" style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 3000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
          <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', padding: 18, width: 'min(96vw, 560px)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 12 }}>
              <div style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{dEditing.id ? <><Icon glyph="✏️" size="1em" /> {tr("แก้ไข")}</> : <><Icon glyph="➕" size="1em" /> {tr("เพิ่ม")}</>}{tr('อุปกรณ์ Poka-Yoke —')} {dEditing.line_name}</div>
              <button onClick={() => setDEditing(null)} style={{ background: 'none', border: 'none', fontSize: 20, color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', gap: 10 }}>
                <div><div style={lb}>{tr('รหัส')}</div><input value={dEditing.code || ''} onChange={e => setDEditing(p => ({ ...p, code: e.target.value }))} style={{ width: '100%' }} /></div>
                <div><div style={lb}>{tr('ชื่อ/หน้าที่ *')}</div><input value={dEditing.name || ''} onChange={e => setDEditing(p => ({ ...p, name: e.target.value }))} style={{ width: '100%' }} /></div>
              </div>
              <div><div style={lb}>{tr('จุดงาน/ตำแหน่ง')}</div>
                {/* เลือกจาก workstations ของไลน์ (ทะเบียนสถานี) — "ระบุเอง" เฉพาะอุปกรณ์ที่ไม่อยู่ประจำสถานี · ค่าเก่าที่ไม่ตรงทะเบียนโชว์ในโหมดระบุเอง · 2026-09-07 */}
                <SelectOrFree value={dEditing.station || ''} options={stations} placeholder={tr('— ไม่ระบุสถานี —')} freeLabel={tr("ระบุเอง (ไม่อยู่ประจำสถานี)")} freePlaceholder={tr("ระบุเอง (อุปกรณ์ที่ไม่ได้อยู่ประจำสถานี)")}
                  onChange={v => setDEditing(p => ({ ...p, station: v }))} style={{ width: '100%' }} />
              </div>
              <div><div style={lb}>{tr('วิธีทดสอบ')}</div><input value={dEditing.test_method || ''} onChange={e => setDEditing(p => ({ ...p, test_method: e.target.value }))} style={{ width: '100%' }} placeholder={tr('เช่น ใส่ชิ้น NG แล้วเครื่องต้อง alarm/ไม่ปล่อยผ่าน')} /></div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 90px', gap: 10 }}>
                <div><div style={lb}>{tr('ชิ้น master NG ที่ใช้')}</div><input value={dEditing.master_ref || ''} onChange={e => setDEditing(p => ({ ...p, master_ref: e.target.value }))} style={{ width: '100%' }} /></div>
                <div><div style={lb}>{tr('ลำดับ')}</div><input type="number" value={dEditing.sort ?? 0} onChange={e => setDEditing(p => ({ ...p, sort: e.target.value }))} style={{ width: '100%' }} /></div>
              </div>
              <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: 'var(--text2)' }}>
                <input type="checkbox" checked={dEditing.is_active !== false} onChange={e => setDEditing(p => ({ ...p, is_active: e.target.checked }))} style={{ width: 'auto' }} /> {tr('ใช้งาน')}
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 4 }}>
                <button onClick={() => setDEditing(null)} style={btnGray}>{tr('ยกเลิก')}</button>
                <BusyButton bare onClick={saveDevice} style={btnAccent}>{tr('บันทึก')}</BusyButton>
              </div>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}

const emptyBox = { padding: 40, textAlign: 'center', color: 'var(--muted)', background: 'var(--card-surf)', border: '1px dashed var(--border2)', borderRadius: 'var(--r-lg)' };
const lb = { fontSize: 11, color: 'var(--muted)', marginBottom: 3, fontWeight: 600 };
const chip = (c) => ({ display: 'inline-flex', alignItems: 'center', gap: 5, color: c, background: `${tint(c, 'dim')}`, border: `1px solid ${tint(c, 'line')}`, padding: '3px 10px', borderRadius: 20 });
const btnAccent = { padding: '9px 16px', borderRadius: 9, fontSize: 13, fontWeight: 800, cursor: 'pointer', background: 'var(--accent)', color: 'var(--accent-ink)', border: 'none' };
const btnGray = { padding: '9px 14px', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: 'pointer', background: 'var(--bg3)', color: 'var(--text2)', border: '1px solid var(--border2)' };
const resBtn = (on, color, enabled) => ({
  padding: '7px 12px', borderRadius: 8, fontSize: 12.5, fontWeight: 800, cursor: enabled ? 'pointer' : 'not-allowed',
  border: `1px solid ${on ? color : 'var(--border2)'}`, background: on ? color : 'var(--bg3)', color: on ? '#fff' : 'var(--text2)', opacity: enabled ? 1 : 0.5,
});
