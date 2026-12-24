/**
 * QualityControl — Quality Control Center (QA/QC)
 *
 * โมดูลควบคุมคุณภาพสำหรับงานประกันคุณภาพโรงงานผลิตชิ้นส่วนยานยนต์:
 *   1. Dashboard คุณภาพ — PPM / FTT / Pareto ของเสีย (อ่านจาก DR project ผ่าน supabaseDR)
 *   2. SPC / Cp-Cpk    — X̄-R chart, ค่า process capability ตาม AIAG SPC manual
 *   3. NCR             — ใบรายงานของเสีย + disposition workflow (open→containment→disposition→closed)
 *   4. CAPA / 8D       — corrective action D1-D8 + ติดตามกำหนดปิด + ตรวจประสิทธิผล
 *   5. เครื่องมือวัด    — ทะเบียน + กำหนดสอบเทียบ (แจ้งใกล้ครบกำหนด/เกินกำหนด)
 *
 * ตาราง qa_* อยู่ MAIN project (client `supabase`, authenticated + RLS has_perm)
 * ข้อมูลผลิต/ของเสียรายกะ อยู่ DR project (client `supabaseDR`, อ่านอย่างเดียว)
 * สิทธิ์: qa:record = บันทึกผลวัด/เปิด NCR/CAPA, qa:manage = master + disposition + ปิดรายการ
 */
import { useContext, useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { supabase } from '../supabaseClient';
import { UserContext } from '../App';
import { usePerms } from '../utils/usePerms';
import { qaViewScope } from '../utils/qaViewScope';
import { loadLinesRes } from '../utils/useProductionLines';
import usePartOptions from '../utils/usePartOptions';
import PageHeader from '../components/PageHeader';
import useTabParam, { useMergeParams } from '../utils/useTabParam';
import MaterialRequests from '../components/MaterialRequests';
import QaCheckSheet from '../components/QaCheckSheet';
import QaFmeQueue from '../components/QaFmeQueue';
import QaClaims from '../components/QaClaims';
import QualityBins from '../components/QualityBins';
import QaMoPending from '../components/QaMoPending';
import QaDtRelease from '../components/QaDtRelease';   // 🔒 ดาวไทม์รอ QA ปล่อย — 2026-12-07   // 🔧 ใบซ่อมรอ QA ตรวจหลังซ่อม — 2026-10-22
import Page from '../components/Page';
import { tr as trI18n } from '../utils/i18n';
import { QualityDashboard } from './qualityControl/QualityDashboard';
import { SPCTab } from './qualityControl/SPCTab';
import { NCRTab } from './qualityControl/NCRTab';
import { CAPATab } from './qualityControl/CAPATab';
import { InstrumentTab } from './qualityControl/InstrumentTab';

/* ════════════════════════════════════════════════════════════════════════
   หน้าหลัก
   ════════════════════════════════════════════════════════════════════════ */
const TABS = [
  { key: 'dashboard',   icon: '📊', label: 'Dashboard คุณภาพ' },
  // ใบตรวจ = หน้า "ใช้งาน" ของมาตรฐานที่ตั้งไว้ใน /qa-setup (2026-08-04) — วางถัดจาก Dashboard
  // เพราะเป็นงานประจำวันที่ QC เปิดบ่อยสุด ส่วน SPC/NCR/CAPA เป็นงานตามหลัง
  { key: 'sheet',       icon: '✅', label: 'ใบตรวจ (Check Sheet)' },
  /* 📅 18/11 แยกจากแท็บใบตรวจ (user "คิวตรวจถีบฟอร์มลงไปข้างล่าง") — กดเปิดใบตรวจ = เด้งไป ?tab=sheet&fme=<id> */
  { key: 'fme',         icon: '📅', label: 'แผนตรวจ (ผลิตเรียก)' },
  { key: 'spc',         icon: '📐', label: 'SPC / Cp-Cpk' },
  { key: 'ncr',         icon: '🚨', label: 'NCR ของเสีย' },
  // เคลมลูกค้า = ของเสียที่หลุดออกไปถึงลูกค้า — วางคู่ NCR เพราะอ่านด้วยกัน (2026-08-17)
  /* 🟡 ถังเหลือง = **คิวรออนุมัติของแผนก** เท่านั้น (คำสั่ง user 06/11)
     *"หลักๆอันนี้ต้องอยู่หมวดของผลิตนะ qa จะไปโชว์แค่พวกงานค้างอนุมัติของแผนก เพราะ หลักๆเอกสารอยู่ที่ผลิต"*
     ⇒ ทะเบียน/ใบเต็มอยู่ `/scrap-report?tab=bins` (หมวดฝ่ายผลิต) · ที่นี่ `mode="queue"` ห้ามเอาทะเบียนกลับมา */
  /* 🔧 ใบซ่อมรอ QA ตรวจหลังซ่อม (2026-10-22 · คำสั่ง user *"QA จะรู้ได้ยังไงว่ามี MO ค้างรอ QA กี่ใบ"*)
     วัด 22/10: มีจริง 92 ใบ เก่าสุด 36 วัน แต่หน้านี้ไม่เคยมีที่ไหนพูดถึงใบซ่อมเลย
     วางถัดจากใบตรวจเพราะเป็น "งานตรวจที่มีคนรออยู่" เหมือนกัน (ใบตรวจ = ตามแผน · อันนี้ = ตามเหตุ) */
  { key: 'morepair',    icon: '🔧', label: 'ใบซ่อมรอตรวจ' },
  /* 🔒 ดาวไทม์ประเภท "รอ QA ปล่อย" + รายการที่ลงย้อนหลังรอ QA รับทราบ (07/12 · เฟส 3) */
  { key: 'dtrelease',   icon: '🔒', label: 'ดาวไทม์รอ QA ปล่อย' },
  { key: 'bins',        icon: '🟡', label: 'ถังเหลืองรอตัดสิน' },
  { key: 'claims',      icon: '📮', label: 'เคลมลูกค้า' },
  // ใบเบิกชิ้นงานไปทดสอบ (FM-STO-003) — ของที่ทดสอบแล้วถูกดึงเข้าใบรายงานของเสีย (2026-08-24)
  { key: 'matreq',      icon: '📦', label: 'ใบเบิกทดสอบ' },
  { key: 'capa',        icon: '🛠', label: 'CAPA / 8D' },
  { key: 'instruments', icon: '📏', label: 'เครื่องมือวัด' },
];

/* 🗂 13/11: 10 แท็บ → 6 ช่องบน (กฎ ≤7 · UI §6.8 ข้อ 6) — คีย์ลูก = ?tab= เดิม (TABS) · กลุ่มตามชนิดงาน:
   งานรอตรวจ = มีคนรอผล QA อยู่ · ของเสีย/ปัญหา = ไล่ย้อนหาสาเหตุ */
const qcTab = (k) => { const t = TABS.find(x => x.key === k); return { key: t.key, label: `${t.label}` }; };
const QC_TAB_GROUPS = [
  qcTab('dashboard'), qcTab('fme'), qcTab('sheet'),
  { key: 'queue',   label: 'งานรอตรวจ',     children: ['morepair', 'dtrelease', 'bins', 'matreq'].map(qcTab) },
  { key: 'problem', label: 'ของเสีย / ปัญหา', children: ['ncr', 'claims', 'capa'].map(qcTab) },
  qcTab('spc'), qcTab('instruments'),
];

export default function QualityControl() {
  const { can } = usePerms();
  const { role, lineId, sections, scopeIdx } = useContext(UserContext);
  const canRecord = can('qa', 'record');
  const canManage = can('qa', 'manage');
  /* 📥 ดาวน์โหลด CSV = คีย์เดียวกับปุ่ม export ทั้งระบบ (`report:export` — "Export รายงาน (PDF/CSV)")
     ไม่ผูกกับ qa:record เพราะไฟล์เป็นการ "อ่าน" ไม่ได้เขียนอะไร · ห้าม hardcode role array */
  const canExport = can('report', 'export');
  const [tab, setTab] = useTabParam(TABS.map(t => t.key), 'dashboard');
  const [allLines, setAllLines] = useState([]);
  const [capaPrefill, setCapaPrefill] = useState(null); // NCR → เปิด 8D

  // LINE_COLUMNS ครบ (is_active) ให้ <LineSelect> ตัดไลน์ปลดระวาง/จัดลำดับชั้นได้ (2026-09-07)
  useEffect(() => {
    loadLinesRes()
      .then(({ data }) => setAllLines(data || []));
  }, []);
  // ทะเบียนพาร์ท (pe_doc_sets ∪ qa_parts ∪ dr_products) + เครื่องมือวัด — โหลดครั้งเดียวส่งลงทุกแท็บ (2026-09-07)
  const partOpts = usePartOptions();
  const [instruments, setInstruments] = useState([]);
  useEffect(() => {
    let alive = true;
    supabase.from('qa_instruments').select('id, code, name, inst_type, brand, line_name, status').order('code')
      .then(({ data }) => { if (alive) setInstruments(data || []); });
    return () => { alive = false; };
  }, []);
  // ลิสต์ไลน์ที่ส่งให้ทุกแท็บ (SPC/NCR/Instrument) ต้อง scope ด้วย — ไม่งั้น leader/supervisor
  // เลือกไลน์นอกส่วนงานแล้วสร้าง NCR/characteristic ข้ามส่วนงานได้ (กฎ dropdown-scope · QC audit 2026-08-03)
  // lineObjs = object array (id/name/parent_line_name) สำหรับ render dropdown แบบจัดชั้น (§5.3 ข้อ 8)
  // (QaClaims รับ lineObjs เต็มแถวแล้ว — 2026-09-07 — ให้ <LineSelect> จัดลำดับชั้น/ปลดระวางเหมือนแท็บอื่น)
  // 👁 utils/qaViewScope — ส่วนงานที่ไม่มีไลน์ผลิต (QA/Planning) เห็นทั้งโรงงาน (เดิมได้ 0 ไลน์ = ทุกแท็บว่าง · 19/10)
  const viewScope = useMemo(() => qaViewScope(allLines, { role, lineId, sections, scopeIdx }), [allLines, role, lineId, sections, scopeIdx]);
  const lineObjs = viewScope.lines;
  // คิวเรียกตรวจกรองตามไลน์ที่ดูได้ (null = ทั้งโรงงาน) — useMemo ให้ array นิ่ง (กฎ deps ข้อ 9)
  const fmeLineNames = useMemo(() => (viewScope.names ? [...viewScope.names] : null), [viewScope]);
  const setParams = useMergeParams();

  const openCapaFromNcr = useCallback((ncr) => {
    setCapaPrefill(ncr);
    setTab('capa');
  }, [setTab]);

  /* ปุ่มเพิ่มของแท็บอยู่บน Tool Bar (UI §6.69) — แท็บลูกถือฟอร์มเอง หน้าแม่แค่สั่งเปิด */
  const newRef = useRef(null);
  const newLabel = (canRecord && { ncr: 'เปิด NCR', claims: 'รับเคลม', capa: 'เปิด CAPA' }[tab])
    || (canManage && tab === 'instruments' && 'เพิ่ม') || '';

  return (
    <Page>
      <PageHeader
        title="Quality Control Center" icon="🔍"
        sub={trI18n('ใบตรวจตามมาตรฐาน · SPC · Process Capability · NCR · 8D CAPA · เครื่องมือวัด — งานประกันคุณภาพตามแนวทาง IATF 16949')}
        tabs={QC_TAB_GROUPS} tab={tab} onTab={setTab}
        tools={newLabel ? [{ key: 'add', label: newLabel, onClick: () => newRef.current?.open() }] : []}
      />

      {tab === 'dashboard' && <QualityDashboard />}
      {tab === 'morepair' && <QaMoPending />}
      {tab === 'dtrelease' && <QaDtRelease />}
      {tab === 'fme' && <QaFmeQueue scopedLineNames={fmeLineNames} onOpen={(ob) => setParams({ tab: 'sheet', fme: ob.id })} />}
      {tab === 'sheet' && <QaCheckSheet canRecord={canRecord} />}
      {tab === 'spc' && <SPCTab lineObjs={lineObjs} canRecord={canRecord} canManage={canManage} canExport={canExport} partOpts={partOpts} instruments={instruments} />}
      {tab === 'ncr' && <NCRTab newRef={newRef} lineObjs={lineObjs} canRecord={canRecord} canManage={canManage} onOpenCapa={openCapaFromNcr} partOpts={partOpts} />}
      {tab === 'capa' && <CAPATab newRef={newRef} canRecord={canRecord} canManage={canManage} prefill={capaPrefill} onPrefillDone={() => setCapaPrefill(null)} lineObjs={lineObjs} partOpts={partOpts} />}
      {/* 🗑️ ชิ้นเดียวกับแท็บถังเหลือง/แดงใน /scrap-report (ฝ่ายผลิต) — ข้อมูลชุดเดียว ไม่ได้ก๊อป
          user 19/10: ผลิตเป็นคนลงบันทึก (ไหลมาจาก Daily Report) · QA เป็นคนพิจารณาผล */}
      {/* 🏭 บ้านของเอกสาร = ฝ่ายผลิต ⇒ ที่นี่เห็นแค่คิวรอพิจารณา (ด่าน `qa-bins-queue-only`) */}
      {tab === 'bins' && <QualityBins mode="queue" />}
      {tab === 'matreq' && <MaterialRequests />}
      {tab === 'claims' && <QaClaims newRef={newRef} lines={lineObjs} scopeNames={viewScope.names} role={role} lineId={lineId} sections={sections} partOpts={partOpts} canRecord={canRecord} canManage={canManage} onOpenCapa={openCapaFromNcr} />}
      {tab === 'instruments' && <InstrumentTab newRef={newRef} lineObjs={lineObjs} canManage={canManage} />}
    </Page>
  );
}
