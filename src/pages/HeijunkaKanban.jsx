import { useMemo, useEffect, useContext, useState, useCallback, useRef } from 'react';
import Modal from '../components/Modal';
import { HEIJUNKA_VIEW_META } from '../utils/navSubTabs';
import KanbanCabinet from '../components/KanbanCabinet';
import { urlPick, urlParam, urlBool } from '../utils/urlInit';
import { lineScope } from '../utils/sectionScope';
import { canWriteUnit, writeBlockText } from '../utils/writeScope';
import ReadOnlyNote from '../components/ReadOnlyNote';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { supabaseDR, supabase } from '../supabaseClient';
import { useLiveBoard } from '../utils/useLiveBoard';   // 📡 10/12 บอร์ดสโตร์ต้องสด — เดิมไม่มี realtime/poll เลย เลขค้างจนกว่าจะเปิดหน้าใหม่
import { loadLinesRes } from '../utils/useProductionLines';
import { loadStorageLocations } from '../utils/useStorageLocations';
import { loadDeliveryPoints } from '../utils/useDeliveryPoints';
import { UserContext } from '../App';
import { cachedMaster, mrows } from '../utils/masterCache';
import { can } from '../utils/permissions';
import { toast } from '../components/Toast';
import { dayFrameMs, getRoundStatus, timeStrToMs, roundDeliveryMin } from '../utils/deliveryRounds';
import { MAT_CLASSES, matColor, matMatches } from '../utils/matPrefix';
import ProdProgressStrip from '../components/ProdProgressStrip';
import StoreTimeChart from '../components/StoreTimeChart';
import StoreCallSiren from '../components/StoreCallSiren';
import PurchaseBulkModal from '../components/PurchaseBulkModal';
import { isFgMat, FG_NO_LINE_REQUEST, storeOfMat } from '../utils/storeOps';
import { shortReceiptRows } from '../utils/stockDiscrepancy';   // ⚠️ รับไม่ครบ = ย้ายไปคลังพัก ไม่ตัดทิ้ง (05/11)
import DeliverScanModal from '../components/DeliverScanModal';
import { rawStage, rawAsRequest, rawGatePayload } from '../utils/rawWithdrawStage';
import PickScanModal from '../components/PickScanModal';
import { slocCodeOfLine, homeSlocOf } from '../utils/storageLoc';
import { loadHomeSlocs } from '../utils/homeSloc';   // 🏠 ที่จัดเก็บหลักของพาร์ท (05/11)
import { RECEIPT_LINE, buildReceiptRows, STORE_NEG_NOTE } from '../utils/stockReceipt';
import { splitRawConsume, rawSourceLocOf, inflowDestOf } from '../utils/partRefStock';   // 📤 ตัดวัตถุดิบล็อตจากคลังที่ของอยู่จริง (2026-10-12)   // 📥 ของซื้อเข้าคลัง ไม่ใช่เข้าไลน์ (2026-10-01)   // 🏬 ชั้นบัญชี SAP — tag ใบ/ledger ตอนเขียน (2026-09-08)
import { lotMatsOf } from '../utils/stockReceipts';
import { releaseDueRows, openLotMats } from '../utils/kanbanReleaseDue';   // 📉 สต็อก ≤ min = ถึงจุดต้องปล่อยคัมบัง (26/10 · feedback สโตร์)
import { loadProductsMaster } from '../utils/useProducts';
import { notifyEvent } from '../utils/notifyEvent';
import PageHeader from '../components/PageHeader';
import Page, { PageToolsContext, usePageTools } from '../components/Page';   // 🧰 09/12 Export → Tool Bar ขวาบนของหน้าที่ฝัง
import FilterBar from '../components/FilterBar';
import FilterMore from '../components/FilterMore';
import LineScopeSelect from '../components/LineScopeSelect';
import Segmented from '../components/Segmented';
import { ALL } from '../utils/filterLabels';
import useTabParam from '../utils/useTabParam';
import MatLabel from '../components/MatLabel';
import { openPlusHistory, fetchByIds, fetchAllPages } from '../utils/fetchByIds';
import { halfDayBreakBands, breakBandName } from '../utils/oee';
import { SPENT_STATUSES } from '../utils/shiftCapacity';
import PartCard from '../components/PartCard';
import TvCardGrid from '../components/TvCardGrid';   // 📺 จอ TV: การ์ดใหญ่ + หมุนหน้าเอง (UI §6.31.1)
import PartThumb from '../components/PartThumb';
import { partImageOf, loadPartImages } from '../utils/partImages';
import { loadDocForms } from '../utils/docForms';
import { downloadCsvDoc } from '../utils/csvDoc';
import { tr } from '../utils/i18n';
import useIsMobile from '../utils/useIsMobile';
import { directSheetRows } from '../utils/bomTree';   // 🌳 ลูกตรงแบบ SAP (19/11)
import { tint } from '../utils/statusTone';   // สี token ต่อ alpha-hex ไม่ได้ ⇒ ย่อยเป็น -dim/-line (UI §6.17)
import { getWorkDate } from '../utils/workDate';
import { card, chip } from './heijunkaKanban/shared';
import { UnifiedStoreBoard } from './heijunkaKanban/UnifiedStoreBoard';
import { StoreBoardView } from './heijunkaKanban/StoreBoardView';
import { DeliveryRoundsPanel, DeliveryTimelineBoard } from './heijunkaKanban/DeliveryBoards';
import { PullBoard } from './heijunkaKanban/PullBoard';
import Icon from '../components/Icon';
import EmptyState from '../components/EmptyState';
import BusyButton from '../components/BusyButton';

/* 🧭 ทะเบียนมุมมองของบอร์ดสโตร์ (2026-09-25 · คำสั่ง user *"สับสนการใช้งาน แต่ละ tab มากๆ"*)

   เดิม 7 ปุ่มเรียงเป็นแถวเดียวกลางหน้า **ใต้แถบสรุป 3 ชั้น** ไม่มีคำอธิบายว่าปุ่มไหนทำอะไร
   และไม่ผูก URL ⇒ (ก) คนเลื่อนลงมาเจอเนื้อหาก่อนเจอปุ่ม เลยนึกว่าหน้านี้มีแค่ตารางเดียว
   (ข) refresh/แชร์ลิงก์แล้วเด้งกลับแท็บแรกเสมอ (ค) ป้าย "การ์ด"/"ตาราง" ไม่ได้บอกว่าต่างกันตรงไหน
   — จริงๆ เป็น *ข้อมูลชุดเดียวกัน คนละหน้าตา* จึงยุบเป็นแท็บเดียวแล้วสลับการแสดงผลข้างใน

   กติกา: `purpose` = "แท็บนี้ตอบคำถามอะไร" เขียนบนจอเสมอ **ห้ามปล่อยให้ป้ายแท็บอธิบายตัวเอง**
   · `act: true` = แท็บที่ "มีปุ่มให้กดทำงาน" · false = ดูอย่างเดียว (ป้ายบอกไว้ให้ไม่ต้องเดา) */
/* 24/11 — มุมมองย้ายไปทะเบียนกลาง (แผงเมนูวาดเป็นข้อย่อย) · `src/utils/navSubTabs.js` */
const VIEW_META = HEIJUNKA_VIEW_META;

const SHIFT_LABEL = { day: 'กะเช้า', night: 'กะดึก' };

/* ประเภทพาร์ทจากเลขตัวแรกของ MAT — นิยามกลางที่ src/utils/matPrefix.js
   ⚠️ เดิมเทียบ 3 ตัวแรก ('200'/'300'/'500') ซึ่งพังเมื่อเลขรันทะลุช่วง
      (FG เจอจริงแล้ว: 100xxxxx → 101xxxxx) — ห้ามกลับไปเทียบหลายหลักอีก */
const MAT_PREFIXES = MAT_CLASSES.filter(c => c.digit !== '1').map(c => ({ prefix: c.digit, label: c.short, get color() { return c.color; } }));

/* ─── helpers ───────────────────────────────────────────────────────────────
   addMinutes/timeStrToMs/dayFrameMs/roundDeliveryMin/getRoundStatus ย้ายไป
   src/utils/deliveryRounds.js (single source of truth — เดิมซ้ำกับ LineStock) */

/* ─── Store Board View ───────────────────────────────────────────────────── */
/* ── 🚚 แถบสถานการณ์โหมดส่งตามคำขอ — แทน PlannerStrip (ซึ่งเป็นของโหมดรอบ) เมื่อไม่มีรอบ (audit 2026-09-07)
   ตอบ 3 อย่างที่สโตร์ต้องรู้ตอนเปิดหน้า: ค้างกี่ใบแยกสถานะ · ใบไหนรอนานสุด · ใบที่ส่งแล้วแต่ไลน์ยังไม่กดรับ */
function OnDemandStrip({ wipRequests = [], nowMs, onGo }) {
  const tk = wipRequests;
  const n = (s) => tk.filter(w => w.status === s).length;
  const oldest = tk.filter(w => w.status === 'pending' && w.requested_at)
    .map(w => ({ w, min: Math.round((nowMs - new Date(w.requested_at).getTime()) / 60000) }))
    .sort((a, b) => b.min - a.min)[0];
  const tile = (icon, label, val, sub, color) => (
    <div style={{ flex: '1 1 150px', background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '8px 12px' }}>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}><Icon glyph={icon} size="1em" /> {label}</div>
      <div style={{ fontSize: 20, fontWeight: 900, color: color || 'var(--text)', lineHeight: 1.1 }}>{val}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{sub}</div>}
    </div>
  );
  return (
    <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12, alignItems: 'stretch' }}>
      {tile('', tr("โหมดส่งตามคำขอ"), tr("เบิกตอนไหนส่งตอนนั้น"), tr("ไม่มีไลน์ไหนใช้รอบ · คิวเรียงตามเวลาแจ้ง"))}
      {tile('', tr("รอหยิบ"), n('pending'), oldest ? `${tr("รอนานสุด")} ${oldest.min} ${tr("นาที")} · ${oldest.w.mat_no} → ${oldest.w.line_name}` : tr("ไม่มีใบรอ"), oldest && oldest.min > 60 ? 'var(--red)' : undefined)}
      {tile('', tr("กำลังเตรียม"), n('preparing'), tr("สแกนพาร์ทแล้ว · ตัดสต็อกแล้ว"))}
      {tile('', tr("ส่งแล้ว รอไลน์รับ"), n('delivered'), tr("ไลน์กดรับใน Daily Report → ใบจบ"))}
      <button onClick={onGo} style={{ alignSelf: 'center', padding: '9px 14px', borderRadius: 'var(--r-md)', border: '1px solid var(--accent)', background: 'var(--accent-dim)', color: 'var(--accent)', fontSize: 12.5, fontWeight: 800, cursor: 'pointer', fontFamily: 'var(--font-body)' }}>
        {tr('เปิดตู้งานสโตร์')}
      </button>
    </div>
  );
}

/* ─── Smart Scheduling Planner Strip — รอบถัดไป / ค้างส่ง / การ์ดคงเหลือ / เตือนตารางชนกัน ── */
function PlannerStrip({ rounds, deliveries, roundAlloc, workDate, breakPolicies, nowMs }) {
  const confirmedSet = useMemo(() => {
    const s = new Set();
    deliveries.forEach(d => s.add(`${d.line_name}|${d.shift}|${d.round_no}`));
    return s;
  }, [deliveries]);
  const receivedMap = useMemo(() => {
    const m = {};
    deliveries.forEach(d => { m[`${d.line_name}|${d.shift}|${d.round_no}`] = d; });
    return m;
  }, [deliveries]);

  if (!rounds.length) return null;
  const { startMs, endMs } = dayFrameMs(workDate);
  const isToday = nowMs >= startMs && nowMs < endMs;

  const pending = rounds.filter(r => !confirmedSet.has(`${r.line_name}|${r.shift}|${r.round_no}`));
  const overdue = pending.filter(r => getRoundStatus(r, confirmedSet, receivedMap, workDate, nowMs).label === '🔴 ค้างส่ง');
  const cardsLeft = pending.reduce((s, r) => s + (roundAlloc[r.id]?.totalKanban || 0), 0);
  const confirmedCount = rounds.length - pending.length;

  // รอบถัดไป = รอบที่ยังไม่ยืนยัน และช่วงส่งยังไม่จบ (เรียงตามเวลาบนกรอบ 08:00→08:00 ของ workDate)
  const next = isToday
    ? pending
        .map(r => ({ r, ms: timeStrToMs(workDate, r.delivery_time) }))
        .filter(x => x.ms != null && x.ms + roundDeliveryMin(x.r) * 60000 > nowMs)
        .sort((a, b) => a.ms - b.ms)[0] || null
    : null;
  const nextMins = next ? Math.round((next.ms - nowMs) / 60000) : null;

  // ตัดยอดถัดไป = หน้าต่าง demand ที่กำลังจะปิด — สโตร์ต้องรู้ก่อนเพื่อเตรียมของทัน
  const nextCut = isToday
    ? pending
        .map(r => ({ r, ms: timeStrToMs(workDate, r.cutoff_time) }))
        .filter(x => x.ms != null && x.ms > nowMs)
        .sort((a, b) => a.ms - b.ms)[0] || null
    : null;
  const nextCutMins = nextCut ? Math.round((nextCut.ms - nowMs) / 60000) : null;

  // ⚠️ ตรวจตารางรอบ: cutoff ต้องมาก่อนเวลาส่ง + ช่วงส่งไม่ควรชนช่วงพักของกะนั้น
  /* 🔴 ช่วงพักต่อกะผ่าน halfDayBreakBands (QC 05/10) — เดิม timeStrToMs(workDate, 00:30) วางพักกะดึก
     หลังเที่ยงคืนไว้ "เช้าวันงาน" (ผิดวัน) + ไม่กรอง ot_scope */
  const fStart = dayFrameMs(workDate).startMs;
  /* 🏭 ชื่อพักมาจาก `band.policies` — เดิมจับคู่จาก `start_time` ⇒ พัก `anchor='shift_end'`
     (start_time = null) จับไม่ติด แล้วคำเตือนเขียนแค่ "พัก" บอกไม่ได้ว่าชนรายการไหน
     ⚠️ ตัวนี้ตรวจ**ตารางรอบของทุกไลน์รวมกัน** ⇒ ใช้ค่ากลาง (ไม่ส่ง lineName) โดยตั้งใจ —
        เตือนด้วยค่ากลางดีกว่าไม่เตือน · ไลน์ที่ตั้งพักเองอาจไม่ชนจริง จึงเขียนว่า "ตามค่ากลาง" */
  const breakIvs = [['day', 'am', fStart], ['night', 'pm', fStart + 12 * 3600000]].flatMap(([shift, key, startMs]) =>
    halfDayBreakBands({ policies: breakPolicies, half: { key, startMs } }).map(b => ({ s: b.s, e: b.e, name: breakBandName(b), shift })));
  const warnings = [];
  rounds.forEach(r => {
    const cut = timeStrToMs(workDate, r.cutoff_time);
    const dlv = timeStrToMs(workDate, r.delivery_time);
    if (cut != null && dlv != null && cut >= dlv)
      warnings.push(`${r.line_name} ${tr("รอบ")} ${r.round_no}: ${tr("เวลาตัดยอด")} ${r.cutoff_time?.slice(0, 5)} ${tr("ต้องมาก่อนเวลาส่ง")} ${r.delivery_time?.slice(0, 5)}`);
    if (dlv != null) {
      const fin = dlv + roundDeliveryMin(r) * 60000;
      const hit = breakIvs.find(b => (b.shift === 'both' || b.shift === r.shift) && dlv < b.e && fin > b.s);
      if (hit) warnings.push(`${r.line_name} ${tr("รอบ")} ${r.round_no}: ${tr("ช่วงส่ง")} ${r.delivery_time?.slice(0, 5)} ${tr("ชนช่วง")} "${hit.name}" (${tr("ตามเวลาพักค่ากลาง) — ควรเลื่อนเวลาส่ง")}`);
    }
  });

  // ⚖️ ตรวจสมดุลโหลด (heijunka): รอบไหนแบกการ์ดเกิน 2 เท่าของค่าเฉลี่ยไลน์|กะ → แนะนำขยับเวลาตัดยอด/เพิ่มรอบ
  const loadByLS = {};
  rounds.forEach(r => {
    const k = `${r.line_name}|${r.shift}`;
    (loadByLS[k] = loadByLS[k] || []).push({ r, cards: roundAlloc[r.id]?.totalKanban || 0 });
  });
  Object.values(loadByLS).forEach(list => {
    if (list.length < 2) return;
    const total = list.reduce((s, x) => s + x.cards, 0);
    if (!total) return;
    const avg = total / list.length;
    list.forEach(({ r, cards }) => {
      if (cards >= avg * 2 && cards >= 4)
        warnings.push(`${r.line_name} ${tr("รอบ")} ${r.round_no}: ${tr("โหลด")} ${cards} ${tr("การ์ด สูงกว่าค่าเฉลี่ย")} ${avg.toFixed(1)} ${tr("มาก — พิจารณาขยับเวลาตัดยอดหรือเพิ่มรอบเพื่อเกลี่ยโหลด")} (heijunka)`);
    });
  });

  const tile = (icon, label, value, sub, color) => (
    <div key={label} style={{ flex: '1 1 150px', minWidth: 150, background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)', padding: '10px 14px' }}>
      <div style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 700 }}><Icon glyph={icon} size="1em" /> {label}</div>
      <div style={{ fontSize: 20, fontWeight: 900, fontFamily: 'var(--font-display)', color: color || 'var(--text)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{value}</div>
      {sub && <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{sub}</div>}
    </div>
  );

  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        {tile('⏱', tr("ตัดยอดถัดไป"),
          nextCut ? `${tr("อีก")} ${nextCutMins} ${tr("นาที")}` : isToday ? '—' : '—',
          nextCut ? `${nextCut.r.line_name} ${tr("รอบ")} ${nextCut.r.round_no} · ${tr("ตัดยอด")} ${nextCut.r.cutoff_time?.slice(0, 5)}` : (isToday ? tr("ไม่มีรอบที่รอตัดยอด") : tr("นอกกรอบวันงานที่เลือก")),
          nextCut && nextCutMins <= 15 ? 'var(--amber)' : 'var(--text)')}
        {tile('', tr("รอบส่งถัดไป"),
          next ? (nextMins > 0 ? `${tr("อีก")} ${nextMins} ${tr("นาที")}` : tr("กำลังส่ง")) : isToday ? tr("ครบทุกรอบแล้ว") : '—',
          next ? `${next.r.line_name} ${tr("รอบ")} ${next.r.round_no} · ${tr("ส่ง")} ${next.r.delivery_time?.slice(0, 5)}` : (isToday ? '' : tr("นอกกรอบวันงานที่เลือก")),
          next && nextMins <= 15 ? 'var(--amber)' : 'var(--text)')}
        {tile('🔴', tr("รอบค้างส่ง"), overdue.length,
          overdue.length ? overdue.slice(0, 2).map(r => `${r.line_name} ${tr("รอบ")} ${r.round_no}`).join(' · ') + (overdue.length > 2 ? ` +${overdue.length - 2}` : '') : tr("ไม่มี"),
          overdue.length ? 'var(--red)' : 'var(--green)')}
        {tile('', tr("การ์ดรอเตรียมส่ง"), cardsLeft, `${pending.length} ${tr("รอบที่ยังไม่ยืนยันส่ง")}`, cardsLeft > 0 ? 'var(--amber)' : 'var(--green)')}
        {tile('✅', tr("ยืนยันส่งแล้ว"), `${confirmedCount}/${rounds.length}`, isToday ? tr("รอบของวันนี้ทั้งหมด") : `${tr("รอบของ")} ${workDate} ${tr("ทั้งหมด")}`, confirmedCount === rounds.length ? 'var(--green)' : 'var(--text)')}
      </div>
      {warnings.length > 0 && (
        <div style={{ marginTop: 10, padding: '10px 14px', background: 'var(--red-dim)', border: '1px solid var(--red-line)', borderRadius: 'var(--radius-lg)' }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--red)', marginBottom: 4 }}>{tr('⚠️ ตารางรอบจัดส่งมีจุดที่ควรแก้ (')}{warnings.length})</div>
          {warnings.map((w, i) => (
            <div key={i} style={{ fontSize: 11, color: 'var(--text2)', lineHeight: 1.8 }}>• {w}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ─── Kanban Card Grid ──────────────────────────────────────────────────── */
/* การ์ดความต้องการรายพาร์ท — `<PartCard>` ตัวเดียวกับคิวสโตร์ (2026-09-25)
   หน้าเดียวกันมีการ์ด 2 ภาษา = ตัวบอก "ประกอบกันมา" ที่ชัดที่สุด ⇒ ใช้ของกลางตัวเดียว */
function KanbanCardGrid({ rowList, kanbanStd, fmt, imgOf, hideStock = false }) {
  if (!rowList.length) return null;
  return (
    <TvCardGrid style={{ padding: 16 }} dataKey={`kb|${rowList.length}`}>
      {rowList.map(r => {
        const per = kanbanStd[r.mat_no];
        /* 22/12 (user ตัดสินข้อ 8 แบบ ข) ดูย้อนวัน = ไม่มีสต็อก ณ วันนั้น ⇒ ไม่โชว์สต็อก/NET/คัมบัง (เลขจากสต็อกวันนี้ = ผิด) */
        const covered = !hideStock && r.netTotal === 0;
        /* 3 สถานะของแถว: สต็อกพอแล้ว · ต้องเบิกและรู้ว่ากี่ใบ · ไม่มี std คิดใบไม่ได้ */
        const tone = hideStock
          ? { c: 'var(--muted)', bg: 'var(--bg3)', bd: 'var(--border)', label: tr("ดูย้อนวัน") }
          : covered
          ? { c: 'var(--green)', bg: 'var(--green-dim)',  bd: 'var(--green-line)',  label: tr("สต็อกพอ") }
          : per
            ? { c: 'var(--amber)', bg: 'var(--amber-dim)', bd: 'var(--amber-line)', label: tr("ต้องเบิก") }
            : { c: 'var(--red)', bg: 'var(--red-dim)',  bd: 'var(--red-line)',  label: tr("ไม่มี std") };
        return (
          <PartCard key={r.mat_no}
            code={r.mat_no} name={r.part_name} sub={r.supplier} img={imgOf?.(r.mat_no)} matTone={matColor(r.mat_no)}
            status={{ label: tone.label, color: tone.c, bg: tone.bg, border: tone.bd }}
            metric={hideStock ? { label: tr("ใช้ทั้งวัน"), value: fmt(r.grossTotal), unit: r.uom }
              : { label: covered ? tr("ต้องเบิกเพิ่ม") : tr("ต้องเบิก (NET)"), value: covered ? '0' : fmt(r.netTotal), unit: r.uom }}
            aside={!hideStock && !covered && per ? { label: tr("คัมบัง"), value: `${Math.ceil(r.netTotal / per)} ${tr("ใบ ×")} ${fmt(per)}` } : null}
            rows={[
              { k: tr("ใช้ทั้งวัน"), v: `${fmt(r.grossTotal)} ${r.uom || ''}`.trim() },
              // 🔴 "ไม่มีข้อมูล" ≠ "0" — พาร์ทที่ยังไม่เคยตั้งยอดที่คลัง ห้ามแสดงเป็นศูนย์
              { k: tr("มีในสต็อก"), v: hideStock ? '—' : r.totalStock > 0 ? fmt(r.totalStock) : tr("ยังไม่มีข้อมูล") },
            ]}
            dim={covered} />
        );
      })}
    </TvCardGrid>
  );
}

/* ใบค้าง (ทุกหน้า) + ประวัติล่าสุด N ใบ → `openPlusHistory()` ของกลางใน utils/fetchByIds.js (ย้าย 06/10) */

/* 🔀 04/11 (คำสั่ง user) — "หน้าตู้ heijunka ยอดงานจะต้องไม่วิ่งผ่านหน้านี้ หน้านี้เป็นแค่ monitor เรื่องสัญญาณ KANBAN"
   · `mode='monitor'` (route /heijunka · ค่าเริ่ม) = ดูอย่างเดียว — ปุ่มที่ขยับสถานะ/ยอดสต็อกทุกตัวผูกกับ `canOperate` ⇒ บังคับ false
   · `mode='ops'` = ฝังใน `/line-stock` แท็บ 🏬 งานสโตร์ / 🛒 จัดซื้อ (ที่เดียวที่กดทำรายการได้) · สิทธิ์ปุ่มยังเป็น `heijunka:operate` เหมือนเดิม
   · `opsStores` = ตู้ที่แท็บนั้นโชว์ (`utils/storeOps.js` · จัดซื้อแยกแท็บ — ขาสั่งของ supplier + รับเข้าสโตร์) */
/** `storeUnit` = สโตร์ที่เลือกในหน้า Store · `sideTabs` = แท็บพี่น้องของหน้าแม่ `{ before, after, onTab }` ⇒ มือถือ: มุมมองของบอร์ดอยู่แถวเดียวกัน ไม่ซ้อนอีกชั้น (27/12) · จอคอม: เป็นช่องเลือกในแถว 2 (30/12)
 *  `onUnitCounts` = ส่งจำนวนใบค้างต่อสโตร์ให้ปุ่มเลือกสโตร์ของหน้าแม่ */
export default function HeijunkaKanban({ mode = 'monitor', opsStores = null, direction = null, storeUnit = '', sideTabs = null, onUnitCounts = null }) {
  const isMobile = useIsMobile();
  const isOps = mode === 'ops';
  // ทะเบียนเอกสาร — ชื่อไฟล์ CSV อ่านเลขฟอร์มจาก cache นี้ (lazy chunk ต้องโหลดเอง)
  useEffect(() => { loadDocForms(); }, []);
  const { fullName, role, lineId: myLineId, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx } = useContext(UserContext);
  const navigate = useNavigate();
  const location = useLocation();
  const storeFocus = location.state?.storeFocus || null;   // 🔍 มาจากปุ่ม "ไปเตรียมงาน" บนแถบไลน์เรียกของ (StoreCallSiren)
  const canOperate = isOps && can('heijunka', 'operate', role);   // 🔴 monitor = ห้ามกดทำรายการ (มีด่าน heijunka-monitor-only)
  const canOverride = can('wip_request', 'override', role);
  /* ด่านชั้นเขียนจริง (ไม่พึ่งการซ่อนปุ่ม) — ทุกฟังก์ชันที่ขยับสถานะ/ยอดในหน้านี้เรียกตัวนี้ก่อน (มีด่าน heijunka-monitor-only) */
  const opsGuard = () => {
    if (isOps) return true;
    toast.error(tr("หน้านี้ดูสัญญาณอย่างเดียว — ทำรายการที่ Store › จ่ายออก / รับเข้า"));
    return false;
  };   // ปลดบล็อกสแกนจุดส่ง — "ระดับหัวหน้า ไม่ใช่คนที่ถูกบล็อก" (§4.6 ข้อ 5)
  const [workDate, setWorkDate]   = useState(getWorkDate());
  const [shiftFilter, setShiftFilter] = useState(() => urlPick('shift', ['all', 'day', 'night'], 'all'));   // ?shift= ?mat= ?sec= ?fline= ?store= (จอวนหน้า · 15/10)
  const [matFilter, setMatFilter] = useState(() => urlPick('mat', ['200', '300', '500'], ''));            // '' | '200' | '300' | '500' — กรอง view เดียวกันทั้งฝั่งผลิต/store
  /* ผูก `?view=` (ไม่ใช่ `?tab=` — หน้านี้อาจถูกฝังใต้หน้าแม่ที่ถือ ?tab= อยู่ · UI §6.8 ข้อ 2.4)
     ค่าที่ไม่รู้จักใน URL ตกกลับ 'unified' เอง (useTabParam จัดการให้) ห้ามจอว่าง */
  const [viewMode, setViewMode]   = useTabParam(Object.keys(VIEW_META), 'unified', 'view');
  // ops (ฝังใน /line-stock) มีแต่ตู้งาน — ?view= อื่นที่ติดมากับลิงก์ ตกกลับ unified (ห้ามจอว่าง/ห้ามโผล่มุมมองที่ไม่ได้ตั้งใจ)
  useEffect(() => { if (isOps && viewMode !== 'unified') setViewMode('unified'); }, [isOps, viewMode, setViewMode]);
  const [demandFmt, setDemandFmt] = useState(() => urlPick('dfmt', ['cards', 'table'], 'cards'));   // ?dfmt= (จอวนหน้า)
  /* ปุ่ม "เลือกพาร์ทไปส่ง" จากแท็บอื่น = ต้องพาไปถึงแผงติ๊กพาร์ท ไม่ใช่แค่สลับแท็บแล้วปล่อยไว้หัวหน้า
     (feedback หน้างาน 25/09 — หน้า chart สูง 3,285px แผงงานจริงอยู่ต่ำกว่าขอบจอ 2.5 จอ) */
  const [focusPick, setFocusPick] = useState(0);
  const goPickParts = useCallback(() => { setViewMode('chart'); setFocusPick(n => n + 1); }, [setViewMode]);        // แท็บ 📋 ความต้องการวันนี้: 'cards' | 'table'
  const [loading, setLoading]     = useState(false);
  const [sessions, setSessions]   = useState([]);
  const [demands, setDemands]     = useState([]);
  const [bomMap, setBomMap]       = useState({});
  const [kanbanStd, setKanbanStd] = useState({});
  const [lineStock, setLineStock] = useState({});
  const [storeStock, setStoreStock] = useState({});   // mat_no → qty ในคลัง STORE (ของที่จะหยิบไปส่งไลน์)
  const [rounds, setRounds]       = useState([]);
  const [deliveries, setDeliveries] = useState([]);
  const [transport, setTransport] = useState({ assigns: [], carriers: [], vehicles: [] }); // มอบหมายคนขับ+ความจุรถ (คำนวณเที่ยว)
  const [confirming, setConfirming] = useState(null);
  const [receiveModal, setReceiveModal] = useState(null); // { round, parts, mode }
  const [receiving, setReceiving] = useState(false);
  // ── Pull system (ใบสั่งผลิตล็อต + ใบเบิกวัตถุดิบ + ตัวสะสม demand) ──
  const [lotRequests, setLotRequests] = useState([]);
  const [rawRequests, setRawRequests] = useState([]);
  const [accumulator, setAccumulator] = useState([]);
  const [lotSizeMap, setLotSizeMap]   = useState({});   // mat_no → lot_size
  const [stdRows,    setStdRows]      = useState([]);   // kanban_standards (min/max/lot) — ฐานของ "ถึงจุดต้องปล่อย"
  /* 📉 ของอ้างอิงสำหรับ "ถึงจุดต้องปล่อยคัมบัง" — null = ยังโหลดไม่เสร็จ/ไม่ได้ (คนละความหมายกับ "ไม่มีของต้องปล่อย") */
  const [dueRef,     setDueRef]       = useState(null); // { products, rules, stockIdx } | { failed }
  /* กฎรับเข้าคลัง — ใช้ **ติดป้ายบนการ์ด** ว่าพาร์ทนี้ของเข้าทางไหน · null = ยังไม่รู้ (ห้ามเดา) */
  const [inflowRules, setInflowRules] = useState(null);
  const [pullBusy, setPullBusy]       = useState(null);
  const [lineMap,   setLineMap]       = useState({});   // name → { parent_line_name, ... }
  /* ขอบเขตไลน์ — ช่องเดียวมาตรฐานเดียวกับทุกหน้า (QC audit 06/10 · user: "เอาให้เป็นมาตรฐาน")
     🔴 เป็น **ตัวกรองมุมมอง** ไม่ใช่การจำกัดสิทธิ์ — เลือก "ทั้งโรงงาน" เองได้เสมอ
     เหตุ: สโตร์/วางแผนป้อนของให้ทั้งโรงงาน และหน่วยงานสนับสนุนไม่มีไลน์ผลิตสังกัด
     ⇒ ถ้าบังคับด้วย profiles.sections จะเหลือ 0 แถวทันที (กับดักที่ operator.jsx เตือนไว้)
     🔭 **ค่าเริ่มต้น** (09/11 · user: "ถ้าเป็น user จอของส่วนงานไหนก็ควรจะแสดงแค่แผนกหรือส่วนงานตัวเอง")
        บัญชีที่ถูกจำกัด (`lineScope()` ไม่ใช่ `unlimited`) และลิงก์ไม่มี ?sec=/?fline= ⇒ เปิดมาที่
        **ส่วนงานแรกในขอบเขต** (leader ที่ไม่มีส่วนงานกำกับ = ไลน์ตัวเอง) · ช่องขอบเขตบนจอบอกว่ากำลังดูอะไร
        · admin/ไม่จำกัด/ทะเบียนยังไม่โหลด = ทั้งโรงงานเหมือนเดิม · ตัดไม่ได้ (`unsure`) = คงทั้งโรงงาน + เขียนเตือน
        · ตั้งค่าเริ่มต้นครั้งเดียวต่อการเปิดหน้า — เลือกเองแล้ว (รวม "ทั้งโรงงาน") ระบบไม่ทับ */
  const [scopeSec,  setScopeSec]      = useState(() => urlParam('sec') || '');
  const [scopeLine, setScopeLine]     = useState(() => urlParam('fline') || '');
  const [scopeSet,  setScopeSet]      = useState(null);   // null = ไม่กรอง
  const linesArr = useMemo(() => Object.values(lineMap), [lineMap]);   // รูป array สำหรับ helper ลำดับชั้น (slocOfLine ฯลฯ)
  const myScopeKey = (mySections || []).join('|');
  const acctScope = useMemo(() => lineScope({ role, lineId: myLineId, sections: mySections || [], lines: linesArr, scopeIdx }),
    [role, myLineId, myScopeKey, linesArr, scopeIdx]); // eslint-disable-line react-hooks/exhaustive-deps
  const scopeDefaulted = useRef(!!(urlParam('sec') || urlParam('fline')));   // ลิงก์ระบุขอบเขตมาแล้ว = ไม่ตั้งค่าเริ่มต้นทับ
  useEffect(() => {
    if (scopeDefaulted.current || !linesArr.length) return;
    scopeDefaulted.current = true;
    if (acctScope.unlimited) return;                     // admin / ไม่จำกัด / ตัดไม่ได้ = ทั้งโรงงานเหมือนเดิม
    const inScope = new Set(acctScope.names);
    const secs = (mySections || []).filter(Boolean);
    if (secs.length) {
      /* ส่วนงานแรกที่ "มีไลน์ในขอบเขตจริง" — ช่องขอบเขตเลือกได้ทีละส่วนงาน
         หลายส่วนงาน = เปิดที่ตัวแรก แล้วเลือกตัวอื่น/ทั้งโรงงานเองได้ */
      for (const sec of secs) {
        const r = lineScope({ role: 'viewer', sections: [sec], lines: linesArr, scopeIdx });
        if (r.unlimited) continue;
        const names = r.names.filter(n => inScope.has(n));
        if (!names.length) continue;
        setScopeSec(sec); setScopeLine(''); setScopeSet(new Set(names));
        return;
      }
    }
    // leader ที่ไม่มีส่วนงานกำกับ (หรือส่วนงานไม่มีไลน์) = ไลน์ตัวเอง (ครอบครัวไลน์ตาม lineScope)
    const me = linesArr.find(l => String(l.id) === String(myLineId));
    if (me && inScope.size) { setScopeSec(me.section || ''); setScopeLine(me.name); setScopeSet(inScope); }
  }, [linesArr, acctScope]); // eslint-disable-line react-hooks/exhaustive-deps
  /* ══ 🔐 "ดูได้ทั้งโรงงาน แต่สั่งงานได้เฉพาะไลน์ของส่วนงานตัวเอง" (15/10 · คำสั่ง user) ══════
     คิวบนจอ **ยังโชว์ทุกไลน์เหมือนเดิม** (สโตร์/วางแผนต้องเห็นภาพรวมทั้งโรงงาน — คอมเมนต์ข้างบน)
     แต่ "ปุ่มเดินสถานะ/ยืนยันส่ง/รับของ" ที่ขยับยอดคงเหลือจริง ต้องเป็นไลน์ของเรา
     🔴 สโตร์/วางแผน/คลัง ถือ `scope:all_units` ⇒ **งานจริงของเขาไม่กระทบเลย**
        ที่ปิดคือ leader/supervisor/qa/document_control ที่บังเอิญถือ `heijunka:operate` ด้วย
     🔴 ไลน์ที่ไม่อยู่ในทะเบียน = ตัดสินไม่ได้ ⇒ ไม่บล็อก (กติกาเดิมของหน้านี้) */
  const opCtx = useMemo(() => ({ role, section: homeSection, sections: mySections, allUnits, respCostCenters, scopeIdx }),
    [role, homeSection, mySections, allUnits, respCostCenters, scopeIdx]);
  const lineWrite = useCallback(
    (lineName) => canWriteUnit(opCtx, lineMap[lineName]?.section),
    [opCtx, lineMap]);
  /** ด่านของทุกปุ่มที่สั่งงานในคิว — คืน true = ผ่าน · false = เตือนแล้ว หยุดตรงนั้น */
  const okToOperate = useCallback((lineName, what, { store = false } = {}) => {
    const w = lineWrite(lineName);
    if (w.ok) return true;
    // `store` = งานที่สโตร์เป็นคนทำ (รับล็อต/สั่งซื้อ/รับของเข้าคลัง) ⇒ คนของหน่วยที่ดูแลคลังทำได้แม้ไม่ใช่ไลน์ตัวเอง
    if (store && lineMap[RECEIPT_LINE]?.section && lineWrite(RECEIPT_LINE).ok) return true;
    toast.info(writeBlockText(w, { what: what || tr("ใบของไลน์นี้") }));
    return false;
  }, [lineWrite, lineMap]);
  const [parentChildrenMap, setParentChildrenMap] = useState({}); // parent → [children]
  // ── ตู้ Kanban รวม: Rack Center (ภาชนะ + packaging) ──
  const [rackRequests, setRackRequests] = useState([]);
  const [pkgRequests, setPkgRequests]   = useState([]);
  const [wipRequests, setWipRequests]   = useState([]);
  // 🎯 จุดส่งงาน (DR) — ทะเบียนที่ด่านขั้น 7 ใช้เทียบ · โหลดทั้ง active+ปิดแล้ว เพื่อให้ป้ายเก่าสแกนแล้วได้คำตอบ "จุดนี้ปิดแล้ว"
  const [deliveryPoints, setDeliveryPoints] = useState([]);
  /* 🏬 ทะเบียนรหัสคลัง SAP (DR) — ใบขอเติม/ledger ต้องแปะ storage_location ตอนเขียน (derive จากไลน์ผ่าน slocCodeOfLine)
     ไลน์ที่ยังไม่ผูก = null ไม่เดา · ตารางยังไม่มีคอลัมน์ line_names (ยังไม่ apply 20260908) = ทุกไลน์ยังไม่ผูก */
  const [slocs, setSlocs] = useState([]);
  /* 🏠 ที่จัดเก็บหลักของพาร์ท (05/11) — master แทบไม่เปลี่ยน โหลดครั้งเดียวตอนเปิดหน้า (ไม่ผูกกับรอบ poll) */
  const [homeSloc, setHomeSloc] = useState({ map: new Map(), error: null });
  useEffect(() => {
    let alive = true;
    loadHomeSlocs().then(r => {
      if (!alive) return;
      setHomeSloc(r);
      if (r.error && r.error !== 'not_ready') toast.error(`${tr("โหลดที่จัดเก็บหลักของพาร์ทไม่ได้")} — ${r.error}`);
    });
    return () => { alive = false; };
  }, []);
  const [deliverModal, setDeliverModal] = useState(null);   // ใบจากไลน์ที่กำลังจะมาร์ก delivered (รอสแกนจุดส่ง)
  const [pickModal, setPickModal] = useState(null);         // ใบจากไลน์ที่กำลังจะมาร์ก preparing (รอสแกนพาร์ท+จำนวน · ขั้น 5)
  const [purchaseRequests, setPurchaseRequests] = useState([]);   // ของซื้อ 300/500 — สรุป "รายพาร์ท" จากวิว ไม่ใช่รายใบ
  const [purchaseErr, setPurchaseErr]           = useState('');
  /* 🕳️ 15/12 คิวที่โหลดไม่ได้ ค้างบนจอจนโหลดผ่าน (เดิมแค่ toast หายไป ⇒ รอบแรกล้ม = จอเขียนว่า "ไม่มีใบ" · UI §6.55) */
  const [pullErr, setPullErr]                   = useState('');
  const [pullFail, setPullFail]                 = useState({});   // คิวไหนล้ม → ช่องว่างของคิวนั้นเขียน "อ่านไม่ได้" (UnifiedStoreBoard)
  const [bulkBuy, setBulkBuy]                   = useState(null);   // {g, next, label} — เลื่อนสถานะรวมทั้งพาร์ท
  // default = คิวเติม WIP (งานจริงของสโตร์) — เดิม 'fg' คือแท็บรอบส่งซึ่งว่างเปล่าตลอดเมื่อไม่มีรอบ (audit 2026-09-07)
  /* ?store=wip (ลิงก์เก่า ก่อน 04/11) = ตกกลับตู้แรก — แท็บ "คิวเติม WIP" ถูกแยกเข้าตู้ตามเลขพาร์ทแล้ว */
  const [unifiedStore, setUnifiedStore] = useState(() => urlPick('store', opsStores || ['child', 'ext', 'raw', 'fg', 'open', 'purchase', 'rack', 'plating', 'other'], (opsStores || ['child'])[0]));
  /* ตู้ที่ไม่ได้อยู่ในหน้านี้ (หน้า Store รวมเป็น "ทุกใบ") = ไปตู้แรก */
  const homeCabinet = (k) => (opsStores && !opsStores.includes(k) ? opsStores[0] : k);
  useEffect(() => {
    if (!storeFocus?.store) return;
    setViewMode('unified');
    setUnifiedStore(homeCabinet(storeFocus.store));
  // eslint-disable-next-line react-hooks/exhaustive-deps -- เปลี่ยนเฉพาะตอนมีการกดใหม่ (at)
  }, [storeFocus?.at]);
  const [showNoBom, setShowNoBom]       = useState(() => urlBool('nobom', false));   // ?nobom= // รายชื่อ product ที่ไม่มี BOM — พับไว้ ตัวเลขยังเห็นบนแถบสรุป
  const [breakPolicies, setBreakPolicies] = useState([]);
  /* 🖼️ รูปชิ้นงาน (2026-09-25 · คำสั่ง user "ควรจะมีรูปภาพชิ้นงานด้วยนะ")
     โหลดครั้งเดียวตอนเปิดหน้า — ทะเบียนรูปเปลี่ยนไม่บ่อย ไม่ต้องรีเฟรชตามวัน/ไลน์
     (2 ตาราง × 2 คอลัมน์ หลักร้อยแถว — ถูกกว่าไป join ในคิวรีบอร์ดทุกครั้งที่เปลี่ยนวัน) */
  const [partImgs, setPartImgs] = useState({});
  const imgOf = useCallback((mat) => partImageOf(partImgs, mat), [partImgs]);

  useEffect(() => {
    supabaseDR.from('break_policies').select('*').eq('is_active', true)
      .then(({ data }) => setBreakPolicies(data || []));
  }, []);

  useEffect(() => {
    let alive = true;
    loadPartImages(supabaseDR).then(({ map, error }) => {
      if (!alive) return;
      // รูปโหลดไม่ได้ = จอยังใช้งานได้ (ตกไปเป็นกล่อง "ยังไม่มีรูป") — ไม่ต้อง toast ขัดจังหวะสโตร์
      if (error) console.warn('[heijunka] โหลดทะเบียนรูปชิ้นงานไม่สำเร็จ:', error.message);
      setPartImgs(map);
    });
    return () => { alive = false; };
  }, []);

  // นาฬิกาภายใน — สถานะรอบ (รอ/กำลังเตรียม/ค้างส่ง) และ countdown ต้องเดินเองแม้ไม่มีการโหลดข้อมูลใหม่
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  /* ⚠️ วันงานต้องกลิ้งตามเวลาจริง — จอสโตร์เปิดค้างข้ามคืนได้ (audit 2026-09-02)
     เดิม workDate ล็อกไว้ตอน mount แต่ nowMs เดินทุก 30 วิ → พอผ่าน 08:00 ของวันถัดไป
     `nowMs >= endMs` ของกรอบวันเก่าเป็นจริงทันที ⇒ **ทุกรอบที่ยังไม่ยืนยันพลิกเป็น 🔴 ค้างส่ง
     พร้อมกันหมด** ขณะที่หัวเพจยังเขียน "ตามแผนผลิตวันนี้" และการ์ดยังเขียน "รอบของวันนี้ทั้งหมด"
     = จอยืนยันสิ่งที่ไม่จริง ซึ่งแย่กว่าจอที่ว่าง
     เลื่อนให้ **เฉพาะคนที่ยังอยู่บน "วันนี้"** — คนที่เลือกวันย้อนหลังไว้เองต้องไม่ถูกดึงออก
     (pattern เดียวกับ Dashboard / MtnAndonBoard) */
  const liveWorkDate = useMemo(() => {
    const d = new Date(nowMs);
    if (d.getHours() < 8) d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }, [nowMs]);
  const prevLiveWdRef = useRef(liveWorkDate);
  useEffect(() => {
    const prev = prevLiveWdRef.current;
    if (prev === liveWorkDate) return;
    prevLiveWdRef.current = liveWorkDate;
    setWorkDate(d => (d === prev ? liveWorkDate : d));
  }, [liveWorkDate]);
  const isBackDate = workDate !== liveWorkDate;

  const loadPull = useCallback(async () => {
    // ⚠️ กรอง cancelled ตั้งแต่ query — ใบยกเลิกไม่ใช่งานค้าง แต่เดิมถูก render เต็มบอร์ด
    //    (2026-08-25: child_lot cancelled 100 ใบ / purchase cancelled 984 ใบ จากบั๊กหน่วย lot_size
    //     ทำให้แท็บ Store Child ขึ้น 158 การ์ด · จัดซื้อขึ้น 300 การ์ด — user: "ดูรก อะไรเยอะไปหมด")
    //    precedent เดียวกับ rackRequests ที่กรอง cancelled อยู่แล้ว
    const [{ data: lots, error: eLots }, { data: raws, error: eRaws }, { data: acc, error: eAcc }, { data: ks, error: eKs }, { data: racks, error: eRacks }, { data: pkgs, error: ePkgs }, { data: wips, error: eWips }, { data: dps, error: dpErr }, { data: purchases, error: purErr }, { data: slocRows, error: slocErr }, { data: inflowRows, error: inflowErr }] = await Promise.all([
      /* 🔴 QC 05/10 — "งานค้าง" ต้องโหลดครบทุกใบ (แบ่งหน้า) · "ประวัติ" ค่อยตัดล่าสุด N ใบ
         เดิม: ใบเบิก = ล่าสุด 400 ใบ**ไม่กรองสถานะ** ⇒ ปนใบ cancelled 700 ใบ (ขึ้นเป็น "รอจ่าย" มีปุ่มจ่าย)
               แล้วใบรอจ่ายเก่า 172 ใบหลุดหน้าต่างหายจากจอสโตร์ (วัด 05/10: pending 482 · issued 290 · cancelled 700)
               ใบ child = ล่าสุด 200 ใบ (ตอนนี้ 164 — โตอีกนิดใบค้างเก่าก็หลุดแบบเดียวกัน) */
      openPlusHistory(
        () => supabaseDR.from('child_lot_requests').select('*').in('status', ['pending', 'producing']),
        () => supabaseDR.from('child_lot_requests').select('*').eq('status', 'done'), 100),
      openPlusHistory(
        /* 🧱 08/12 — 3 ขั้น: ใบที่หยิบแล้วแต่ไลน์ยังไม่กดรับ = ยังเป็นงานค้าง (rawStage · utils/rawWithdrawStage.js) */
        () => supabaseDR.from('raw_withdrawal_requests').select('*').or('status.eq.pending,and(status.eq.issued,picked_at.not.is.null,received_at.is.null)'),
        () => supabaseDR.from('raw_withdrawal_requests').select('*').eq('status', 'issued'), 200),
      supabaseDR.from('child_demand_accumulator').select('*').gt('pending_qty', 0).order('pending_qty', { ascending: false }),
      supabaseDR.from('kanban_standards').select('mat_no, lot_size, min_qty, max_qty').eq('is_active', true),
      /* 🔴 06/10 (ช่องโหว่สโตร์ข้อ 7) — rack/บรรจุภัณฑ์ เดิม "ล่าสุด 200 ใบ ไม่กรองสถานะ" แบบเดียวกับใบเบิกเดิม
         ⇒ ใบค้างเก่าหลุดหน้าต่างเมื่อใบโตขึ้น · ใบค้าง = ทุกใบ · ประวัติ = ล่าสุด N ใบ (rack ไม่มี created_at → requested_at) */
      openPlusHistory(
        () => supabaseDR.from('rack_requests').select('*').not('status', 'in', '(received,cancelled)'),
        () => supabaseDR.from('rack_requests').select('*').eq('status', 'received'), 100, 'requested_at'),
      openPlusHistory(
        () => supabaseDR.from('packaging_withdrawal_requests').select('*').not('status', 'in', '(issued,cancelled)'),
        () => supabaseDR.from('packaging_withdrawal_requests').select('*').eq('status', 'issued'), 100),
      /* ⚠️⚠️ กรอง `suggested`/`hold` ออกเสมอ — 2 สถานะนี้ยัง "ไม่ใช่คำสั่ง"
         suggested = ระบบเสนอแต่หัวหน้าไลน์ยังไม่ตัดสิน · hold = หัวหน้าเลือกพักไว้ก่อน
         สโตร์เห็น = ไปหยิบของที่ยังไม่มีใครสั่ง (docs/STORE-PULL-LOOP-DESIGN.md §4.1)
         `received` ก็ตัดออก — ปิดลูปแล้ว สโตร์ไปรายการถัดไป */
      /* 01/01/2027: ดึงครบทุกใบที่ยังไม่จบ — เดิม 200 ใบล่าสุด ใบเก่าที่รอนานสุดหายจากคิว */
      fetchAllPages(() => supabase.from('wip_replenish_requests').select('*').in('status', ['pending', 'preparing', 'delivered']))
        .then(r => ({ data: r.rows.sort((a, b) => String(b.requested_at || '').localeCompare(String(a.requested_at || ''))), error: r.error ? { message: r.error } : null })),
      loadDeliveryPoints().then(data => ({ data })),   // ทะเบียนจุดส่ง = master → cache กลาง (01/10)
      // ⚠️ อ่านจาก "วิวสรุปรายพาร์ท" ไม่ใช่แถวดิบ — คิวจริง 2,211 ใบแต่เป็นแค่ ~25 พาร์ท
      //    ดึงดิบแล้วตัด limit = ยอดรวมต่อพาร์ทไม่ใช่ยอดจริง (คนเอาไปสั่งซื้อผิด) · ดึงครบ = ~550KB ต่อรอบ poll
      supabaseDR.from('v_purchase_open_summary').select('*').order('total_qty', { ascending: false }),
      // master → cache กลาง (ชุดคอลัมน์นี้คือ superset ที่ loader ถืออยู่แล้ว · ห้ามยิงตรง)
      loadStorageLocations().then(rows => ({ data: rows, error: null })),
      // กฎรับเข้าคลัง — ตอบ "พาร์ทนี้ของเข้าทางปิดล็อต หรือทางคิวรอรับเข้า"
      supabaseDR.from('stock_inflow_rules').select('match_type, match_value, dest_line_name, is_active, mode').eq('is_active', true),
    ]);
    // ทะเบียนรหัสคลังยังไม่ apply (42P01/42703) = ยังไม่ผูก SLoc ทั้งระบบ (tag เป็น null ตรงความจริง) · error อื่นห้ามกลืน
    if (slocErr && !['42P01', '42703'].includes(slocErr.code)) toast.error((tr('โหลดทะเบียนรหัสคลังไม่ได้') + ': ') + slocErr.message);
    setSlocs(slocErr ? [] : (slocRows || []));
    // ยังไม่ apply migration (42P01) = บอกบนจอ ห้ามโชว์ว่างเปล่าเหมือนไม่มีของต้องสั่ง
    setPurchaseErr(purErr ? (purErr.code === '42P01'
      ? 'ยังไม่ได้ apply migration 20260825_v_purchase_open_summary.sql (แจ้ง admin)'
      : purErr.message) : '');
    /* 🔴 โหลดคิวไม่ได้ ห้ามกลายเป็น "ยังไม่มีรายการ" (audit 05/10 — เดิมกลืน error ทั้ง 7 คิว)
       คิวที่ล้ม = คงข้อมูลรอบก่อนไว้ + บอกบนจอว่าคิวไหนโหลดไม่ได้ (ห้ามเขียนทับด้วยลิสต์ว่าง) */
    const failed = [['Store Child', eLots], ['ใบเบิกวัตถุดิบ', eRaws], ['ยอดสะสม child', eAcc], ['ขนาดล็อต', eKs],
      ['แร็ค', eRacks], ['ภาชนะ', ePkgs], ['ใบเบิก-ส่งเข้าไลน์', eWips]].filter(([, e]) => e);
    if (failed.length) toast.error(`${tr("โหลดคิวสโตร์ไม่ได้")}: ${failed.map(([n, e]) => `${n} (${e.message})`).join(' · ')} — ${tr("จอแสดงข้อมูลรอบก่อน")}`);
    setPullFail({ lots: eLots || null, raws: eRaws || null, racks: eRacks || null, pkgs: ePkgs || null, wips: eWips || null });
    setPullErr(failed.length ? failed.map(([n, e]) => `${tr(n)}: ${e.message}`).join(' · ') : '');
    if (!eLots) setLotRequests(lots || []);
    if (!eRaws) setRawRequests(raws || []);
    if (!eAcc) setAccumulator(acc || []);
    // กรองใบยกเลิกออก — ให้เห็นชุดเดียวกับบอร์ดหน้า Rack Center เป๊ะ (เคยโชว์ใบ cancelled เป็น "เรียกแล้ว" หลอกตา)
    if (!eRacks) setRackRequests((racks || []).filter(r => r.status !== 'cancelled'));
    if (!ePkgs) setPkgRequests(pkgs || []);
    if (!eWips) setWipRequests(wips || []);
    /* ทะเบียนจุดส่งยังไม่ apply (42P01) = ทุกไลน์ยังไม่มีจุด → ด่านผ่านแบบ no_point ซึ่งตรงความจริง
       แต่ error อื่นห้ามกลืน — โหลดไม่ได้แล้วเงียบ = ด่านหายไปโดยไม่มีใครรู้ */
    if (dpErr && dpErr.code !== '42P01') toast.error((tr('โหลดทะเบียนจุดส่งไม่ได้') + ': ') + dpErr.message);
    setDeliveryPoints(dpErr ? [] : (dps || []));
    setPurchaseRequests(purchases || []);
    /* 🔴 อ่านกฎไม่ได้ = **ไม่รู้** ว่าพาร์ทไหนเข้าทางไหน ⇒ null ให้การ์ดเขียนว่ายังตอบไม่ได้ ห้ามเดา */
    setInflowRules(inflowErr ? null : (inflowRows || []));
    if (!eKs) {
      const lm = {};
      (ks || []).forEach(s => { if (s.lot_size != null) lm[s.mat_no] = s.lot_size; });
      setLotSizeMap(lm);
      setStdRows(ks || []);
    }
  }, []);

  /* 📉 "ถึงจุดต้องปล่อยคัมบัง" — โหลดของอ้างอิง (ทะเบียนสินค้า · กฎรับเข้า · ยอดคงเหลือ) 1 รอบต่อชุด MAT
     🔴 deps เป็น **สตริง** ไม่ใช่ array (กฎเหล็กเขียน DB ข้อ 9 — array ใน deps = ยิงซ้ำทุก render)
     🔴 โหลดไม่ได้ = `{ failed }` ไม่ใช่ลิสต์ว่าง — "ไม่รู้" กับ "ไม่มีของต้องปล่อย" คนละเรื่อง (ข้อ 12) */
  const stdSig = useMemo(
    () => stdRows.filter(r => r?.min_qty != null).map(r => r.mat_no).sort().join('|'),
    [stdRows]);
  /* 📡 10/12 (user: "ยอดตัวเลขไม่เปลี่ยนเวลาเกิด transaction ทั้ง + และ −") — เดิมโหลดครั้งเดียวต่อชุด MAT
     ⇒ ปิดล็อต/จ่ายของแล้ว "คงเหลือ" ของแผง ⓪ ค้างจนกว่าจะเปิดหน้าใหม่ · ตอนนี้ผูก realtime กับ
     `line_stock_transactions` (คิวรีเล็ก: เฉพาะ MAT ที่ตั้ง min · ไม่ใช่ loadPull ทั้งก้อน — งบ egress)
     · ผลรอบเก่าทับรอบใหม่กันด้วย request id (กฎเหล็กเขียน DB ข้อ 4) */
  const dueReq = useRef(0);
  const loadDueRef = useCallback(async () => {
    const my = ++dueReq.current;
    const mats = stdSig ? stdSig.split('|') : [];
    if (!mats.length) { setDueRef({ products: [], rules: [], stockIdx: new Map() }); return; }
    const [products, rr, st] = await Promise.all([
      loadProductsMaster().catch(() => null),
      supabaseDR.from('stock_inflow_rules').select('match_type, match_value, dest_line_name, is_active, mode').eq('is_active', true),
      /* ยอดคงเหลือของ MAT ที่เฝ้าอยู่ — ทุกคลัง (STORE / FG WAREHOUSE / ไลน์) แล้วค่อยให้
         `refStockOf` เลือกว่าอ่านคลังไหน · แบ่งก้อนเสมอ (`.in()` ยาว = URL เกินเพดาน · ข้อ 5) */
      fetchByIds(mats, (part) => supabaseDR.from('line_stock_summary')
        .select('line_name, mat_no, qty_on_hand').in('mat_no', part), { orderBy: 'mat_no' }),
    ]);
    if (my !== dueReq.current) return;
    if (!products || rr.error || st.error || st.truncated) {
      setDueRef({ failed: products ? (rr.error?.message || st.error?.message || tr('ยอดคงเหลือโหลดได้ไม่ครบ')) : tr('อ่านทะเบียนสินค้าไม่ได้') });
      return;
    }
    const idx = new Map();
    for (const r of st.rows || []) idx.set(`${r.line_name}|${r.mat_no}`, Number(r.qty_on_hand) || 0);
    setDueRef({ products, rules: rr.data || [], stockIdx: idx });
  }, [stdSig]);
  useLiveBoard(loadDueRef, { tables: ['line_stock_transactions'], topic: 'heijunka-release-due' });

  /* พาร์ทที่ "ของเข้าคลังทางปิดล็อตทางเดียว" — null = อ่านกฎไม่ได้ ⇒ การ์ดต้องเขียนว่ายังตอบไม่ได้ */
  const lotMats = useMemo(() => (inflowRules ? lotMatsOf(inflowRules) : null), [inflowRules]);

  /* คำนวณล้วน — กติกาอยู่ `utils/kanbanReleaseDue.js` ที่เดียว ห้ามคิดเองในหน้า */
  const releaseDue = useMemo(() => {
    if (!dueRef || dueRef.failed) return null;
    return releaseDueRows({
      stds: stdRows, products: dueRef.products, rules: dueRef.rules,
      openMats: openLotMats(lotRequests),
      stockAt: (loc, mat) => (dueRef.stockIdx.has(`${loc}|${mat}`) ? dueRef.stockIdx.get(`${loc}|${mat}`) : null),
    });
  }, [dueRef, stdRows, lotRequests]);

  /* 📤 คลังที่ต้องตัดวัตถุดิบ/ชิ้นส่วนของล็อต (12/10 · audit SSOT ยอดสต็อก · user เคาะ "หักจากคลังที่ของอยู่จริง")
     เดิมตัดที่ `source_line` (ไลน์ที่ใช้) ซึ่งไม่เคยมีใครจ่ายของเข้า ⇒ ไลน์ที่ใช้ติดลบ · คลังจริงไม่ลด
     กติกาอยู่ `rawSourceLocOf` (partRefStock.js) · 🔴 โหลดทะเบียนไม่ได้ = throw ⇒ คืนสถานะ ห้ามถอยไปตัดผิดคลังเงียบๆ */
  const loadRawLocOf = async (mats, consumingLine) => {
    const list = [...new Set((mats || []).map(m => String(m || '').trim()).filter(Boolean))];
    if (!list.length) return (m, qty) => [{ loc: consumingLine, qty: Number(qty) || 0 }];
    const [pr, rr, sr] = await Promise.all([
      supabaseDR.from('dr_products').select('mat_no, line_name, is_active, is_operation').in('mat_no', list),
      // `updated_at` = ตอนที่โหมดถูกสลับ — ใช้จับใบล็อตที่ออกก่อนสลับ (`lotOrphanRisk`) ห้ามถอด
      supabaseDR.from('stock_inflow_rules').select('match_type, match_value, dest_line_name, is_active, mode, updated_at').eq('is_active', true),
      supabaseDR.from('line_stock_summary').select('mat_no, qty_on_hand').eq('line_name', consumingLine).in('mat_no', list),
    ]);
    const err = pr.error || rr.error || sr.error;
    if (err) throw new Error(`อ่านทะเบียนคลังของวัตถุดิบไม่ได้ (${err.message})`);
    const ctx = {
      consumingLine, products: pr.data || [], rules: rr.data || [], receiptLine: RECEIPT_LINE,
      // ยอดเข้าทางปิดล็อต = กฎ MAT โหมด 🔧 (ตัวเดียวกับ trigger) ไม่ใช่ "เคยมีใบล็อต" (19/10)
    };
    /* ของที่จ่ายเข้าไลน์ที่ใช้แล้ว (ยอดบวก) ใช้ก่อน — หักออกระหว่างแบ่งหลายใบในล็อตเดียว */
    const have = new Map((sr.data || []).map(r => [String(r.mat_no || '').trim(), parseFloat(r.qty_on_hand) || 0]));
    return (m, qty) => {
      const k = String(m || '').trim();
      const parts = splitRawConsume(qty, { consumingLine, sourceLoc: rawSourceLocOf(k, ctx), lineHave: have.get(k) || 0 });
      const usedHere = parts.filter(x => x.loc === consumingLine).reduce((t, x) => t + x.qty, 0);
      if (usedHere) have.set(k, (have.get(k) || 0) - usedHere);
      return parts;
    };
  };
  /* หมายเหตุ ledger บอกไลน์ที่ใช้เสมอเมื่อคลังที่ตัดเป็นคนละที่ — สอบกลับได้ว่าของไปใช้ที่ไหน */
  const usedAtNote = (loc, line) => (line && loc !== line ? ` · ${tr("ใช้ที่")} ${line}` : '');

  /* 📥 08/12 (คำสั่ง user "มีปุ่ม ยอดไม่ตรง เพื่อปรับยอด เหมือน รอรับเข้า, จัดซื้อ"):
     `adj = { qty, reason }` = ยอดที่นับได้จริงตอนรับเข้าสโตร์ (ไม่ส่ง = ขนาดล็อตเต็ม เหมือนเดิม)
     · เปลี่ยนเฉพาะแถว `issue` เข้าคลัง · ตัดวัตถุดิบตามใบเบิกเหมือนเดิม (ใช้ไปแล้วจริงไม่ว่าได้ของกี่ชิ้น)
     · เหตุผลบังคับเมื่อยอดต่างจากล็อต · เก็บไว้ใน note ของ ledger (ไม่มีคอลัมน์ใหม่) */
  const advanceLot = async (lot, next, adj = null) => {
    if (!opsGuard()) return;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    if (lot.status === next) return;
    const lotQty = Number(lot.lot_qty) || 0;
    const recvQty = adj ? Number(adj.qty) : lotQty;
    if (adj) {
      if (next !== 'done') return;
      if (adj.qty === '' || !Number.isFinite(recvQty) || recvQty < 0 || !Number.isInteger(recvQty)) { toast.error(tr('กรอกยอดที่นับได้เป็นจำนวนเต็ม 0 ขึ้นไป')); return; }
      if (recvQty !== lotQty && !String(adj.reason || '').trim()) { toast.error(tr('ยอดไม่ตรงกับขนาดล็อต — ต้องใส่เหตุผล')); return; }
    }
    const diffNote = adj && recvQty !== lotQty ? ` · ${tr("ยอดไม่ตรง")}: ${tr("ล็อต")} ${lotQty} ${tr("นับได้")} ${recvQty} — ${String(adj.reason).trim()}` : '';
    if (!okToOperate(lot?.source_line, 'ใบล็อตของไลน์นี้', { store: true })) return;
    setPullBusy(lot.id);
    try {
      /* compare-and-swap: เดินหน้าได้เฉพาะจากสถานะที่เราเห็นตอนกดเท่านั้น
         ⚠️ เดิมเป็น .neq('status', next) ซึ่งหลวมเกินไป (บั๊กเดียวกับที่ advancePurchase แก้ไปแล้ว):
            - ใบที่ถูก "ยกเลิก" ไปแล้วยังถูกกดเป็น done ได้ = ชุบชีวิตใบขยะ แล้ว **เติมสต็อกปลอม**
              (ข้อมูลจริง 2026-09-03: child_lot_requests cancelled 100 ใบ ซึ่งคือใบล็อต ≤1 ชิ้น
               ที่ void ไปตอนแก้บั๊กหน่วย lot_size — กดจากจอที่ค้างอยู่ = ของที่ไม่มีจริงเข้าสโตร์)
            - ข้ามขั้น pending → done ได้เลยจากจอค้าง (ข้าม producing)
         กัน double-click / สองแท็บ ไม่ให้ insert stock (issue/consume) ซ้ำตอนปิดล็อตด้วย */
      const { data: updated, error } = await supabaseDR.from('child_lot_requests')
        .update({ status: next }).eq('id', lot.id).eq('status', lot.status).select('id');
      if (error) throw error;
      if (!updated || updated.length === 0) {
        toast.info(`${tr("ล็อต")} ${lot.child_mat_no} ${tr("ถูกเปลี่ยนสถานะโดยคนอื่นไปแล้ว — รีเฟรชให้ใหม่")}`);
        await loadPull(); setPullBusy(null); return;
      }
      // ── รับของเข้าสโตร์ = ปิด loop (ของที่ไลน์ทำเสร็จ กลับเข้าสต็อกคลังปลายทาง + ตัดวัตถุดิบที่ใช้) ──
      /* 🔴 ประกาศนอกบล็อก — toast ท้ายฟังก์ชันต้องอ่านค่านี้ได้ (ประกาศใน try = ReferenceError) */
      let destLoc = null;
      if (next === 'done') {
        /* 🔴 claim สถานะไปแล้ว = กดซ้ำไม่ได้อีก (compare-and-swap ข้างบนจะคืน 0 แถว)
           ⇒ ถ้าเขียน ledger ไม่สำเร็จแล้วปล่อยไว้เฉยๆ ใบจะค้างสถานะ "ผลิตเสร็จ" ตลอดกาล
              โดยที่สต็อกไม่เคยขยับ และ **ไม่มีทางกดใหม่ให้ระบบเขียนให้**
           → ล้มเหลวเมื่อไหร่ต้องคืนสถานะกลับที่เดิมเสมอ แล้วให้คนกดใหม่ได้ */
        let claimedRawIds = [];
        try {
          const wd = lot.work_date || getWorkDate();
          const txns = [];
          // (1) ของที่ผลิตได้ กลับเข้าเติมสต็อก **คลังปลายทางตามกฎรับเข้า** — ของซื้อ (ไม่มี source_line) ข้าม
          if (lot.source_line) {
            /* 🔁 26/10 (คำสั่ง user · feedback สโตร์ ใบ E-Production TSAT P4)
               เดิมลงที่ `lot.source_line` = **ชื่อไลน์ผลิต** ทั้งที่ปุ่มเขียนว่า "รับของเข้าสโตร์"
               ⇒ สโตร์เปิดดูยอดของตัวเองไม่เจอของที่เพิ่งรับ (วัด 26/10: 70 แถวลงไลน์ · STORE 0 แถว)
               ⇒ ย้ายมาใช้คลังปลายทางของกฎ `stock_inflow_rules` ตัวเดียวกับทั้งระบบ (`inflowDestOf`)
               🔴 ไม่มีกฎ = **ไม่เดา ไม่ลงสต็อก** (คืนสถานะล็อตให้กดใหม่ได้) — ลงผิดคลังกู้ยากกว่ารอคนตั้งกฎ */
            const { data: rulesRows, error: eRules } = await supabaseDR.from('stock_inflow_rules')
              .select('match_type, match_value, dest_line_name, is_active, mode').eq('is_active', true);
            if (eRules) throw eRules;
            /* 🔴🔴 27/10 (feedback สโตร์ ข้อ A2) — **ลงสต็อกที่นี่ได้เฉพาะพาร์ทที่ยังอยู่โหมด 🔧 ปิดล็อต**
               พาร์ทที่ย้ายไปโหมด 🟡 ยืนยันรับแล้ว ของเข้าทางคิว "📥 รอรับเข้า" (trigger สร้างใบให้ตอนปิดใบผลิต)
               ⇒ ถ้าปิดล็อตแล้วลงสต็อกอีก = **เข้าคลัง 2 เด้ง** ซึ่งคือสิ่งที่สโตร์แจ้งมาตั้งแต่แรก
               (*"ถ้ามีปุ่มนี้จะเหมือนเป็นการรับงานซ้ำ 2 รอบ"*) · อ่านกฎสดตอนกด ไม่ใช่จาก state
               เพราะคนอาจเพิ่งสลับโหมดที่ /line-stock · **ส่วนตัดวัตถุดิบข้างล่างทำเหมือนเดิมทุกกรณี** */
            if (lotMatsOf(rulesRows || []).has(String(lot.child_mat_no || '').trim())) {
              destLoc = inflowDestOf(lot.child_mat_no, rulesRows || []);
              if (!destLoc) {
                throw new Error(`ยังไม่ได้ตั้งคลังปลายทางของ ${lot.child_mat_no} — ไปตั้งที่ Store › ตั้งค่า › กฎรับเข้า แล้วกดรับใหม่`);
              }
              if (recvQty > 0) txns.push({ line_name: destLoc, mat_no: lot.child_mat_no, part_name: lot.part_name, qty: recvQty,
                type: 'issue', work_date: wd, note: `auto: ${tr("รับ child เข้า")} ${destLoc} (${tr("ล็อต")} ${lot.lot_qty} · ${tr("ผลิตที่")} ${lot.source_line})${diffNote}`, created_by: fullName || 'สโตร์' });
            }
            // (2) ตัดสต็อกวัตถุดิบตามใบเบิก **ที่ยังไม่ถูกจ่าย** — query สดจาก DB ห้ามใช้ state
            //    (state เคยโหลดแค่ 400 แถวล่าสุด: ใบเบิกของล็อตเก่าหลุดหน้าต่าง = ถูกมาร์ค issued
            //     โดยไม่มีแถว consume แล้วสต็อกวัตถุดิบสูงเกินจริงเงียบๆ · QC flow-audit #40)
            /* 🔴 06/10 — claim ใบเบิก (pending → issued) **ก่อน** เขียน ledger แล้วตัดเฉพาะแถวที่ claim ได้
               ใบที่สโตร์กด "จ่ายวัตถุดิบ" ไปก่อนแล้ว = issued + ตัดสต็อกไปแล้วตอนจ่าย (`issueRaw`) ⇒ ข้าม
               ⇒ ใบเบิก 1 ใบถูกตัดสต็อกครั้งเดียวเสมอ ไม่ว่ากดลำดับไหน หรือ 2 จอกดพร้อมกัน
               (เดิม: ตัดแค่ใบ pending แต่ "จ่ายวัตถุดิบ" ไม่เขียน ledger ⇒ จ่ายก่อนปิดล็อต = วัตถุดิบไม่เคยลด) */
            const { data: lotRaws, error: eRaw } = await supabaseDR.from('raw_withdrawal_requests')
              .update({ status: 'issued' }).eq('lot_request_id', lot.id).eq('status', 'pending')
              .select('id, raw_mat_no, part_name, qty');
            if (eRaw) throw eRaw;
            claimedRawIds = (lotRaws || []).map(r => r.id);
            const splitOf = await loadRawLocOf((lotRaws || []).map(r => r.raw_mat_no), lot.source_line);
            (lotRaws || []).forEach(r => {
              splitOf(r.raw_mat_no, r.qty).forEach(({ loc, qty }) => {
                txns.push({ line_name: loc, mat_no: r.raw_mat_no, part_name: r.part_name, qty,
                  type: 'consume', work_date: wd, note: `auto: ${tr("ใช้ผลิต")} ${lot.child_mat_no} (${tr("ล็อต")})${usedAtNote(loc, lot.source_line)}`, created_by: fullName || 'สโตร์' });
              });
            });
          }
          if (txns.length) {
            const { error: e2 } = await supabaseDR.from('line_stock_transactions').insert(txns);
            if (e2) throw e2;
          }
          /* ล็อตของซื้อ (ไม่มี source_line) ไม่ตัดวัตถุดิบ — แค่ปิดใบเบิกที่ผูกไว้ไม่ให้ค้างในคิวสโตร์
             ⚠️ ถึงตรงนี้ stock ลงไปแล้ว **ห้าม rollback** (จะได้แถวซ้ำตอนกดใหม่) แต่ห้ามเงียบ */
          if (!lot.source_line) {
            const { error: e3 } = await supabaseDR.from('raw_withdrawal_requests')
              .update({ status: 'issued' }).eq('lot_request_id', lot.id).eq('status', 'pending');
            if (e3) toast.error(`${tr("ปิดล็อต")} ${lot.child_mat_no} ${tr("เรียบร้อย แต่ปิดใบเบิกวัตถุดิบไม่สำเร็จ — ไปปิดเองที่คิวใบเบิก")} (${e3.message})`);
          }
        } catch (ledgerErr) {
          /* ใบเบิกที่ claim ไว้ต้องคืน pending ด้วย — ไม่งั้นกดใหม่แล้ววัตถุดิบไม่ถูกตัด (กฎข้อ 6 · claim แล้ว ledger ล้ม = คืน) */
          const { error: eRawBack } = claimedRawIds.length
            ? await supabaseDR.from('raw_withdrawal_requests').update({ status: 'pending' }).in('id', claimedRawIds).eq('status', 'issued')
            : { error: null };
          if (eRawBack) toast.error(`${tr("คืนสถานะใบเบิกวัตถุดิบของล็อต")} ${lot.child_mat_no} ${tr("ไม่สำเร็จ — แจ้ง")} admin (${eRawBack.message})`);
          const { error: eBack } = await supabaseDR.from('child_lot_requests')
            .update({ status: lot.status }).eq('id', lot.id).eq('status', next);
          throw new Error(eBack
            ? `เขียนสต็อกไม่สำเร็จ และคืนสถานะเดิมไม่ได้ด้วย — ใบ ${lot.child_mat_no} ค้างสถานะ "${next}" ทั้งที่สต็อกยังไม่เข้า แจ้ง admin ทันที (${ledgerErr.message})`
            : `เขียนสต็อกไม่สำเร็จ — คืนสถานะล็อต ${lot.child_mat_no} กลับเป็น "${lot.status}" แล้ว ลองกดใหม่อีกครั้ง (${ledgerErr.message})`);
        }
      }
      // toast ตามจริง: เติมสต็อกเฉพาะเมื่อมี source_line (ผลิตเองแล้วของกลับเข้าสโตร์)
      /* ข้อความต้องตรงกับสิ่งที่เกิดขึ้นจริง — ปิดล็อตโดยไม่ลงสต็อก ห้ามขึ้นว่า "สต็อก +N" */
      toast.success(next === 'done'
        ? (destLoc ? `${tr("รับเข้า")} ${destLoc} · ${lot.child_mat_no} ${tr("สต็อก")} +${recvQty}${recvQty !== lotQty ? ` (${tr("ล็อต")} ${lotQty})` : ''}`
          : `✅ ${tr("ปิดใบล็อต")} ${lot.child_mat_no} — ${tr("ของเข้าคลังทางคิว \"รอรับเข้า\" ไม่ลงสต็อกซ้ำที่นี่")}`)
        : (next === 'producing' ? `${tr("ปล่อย")} ${lot.child_mat_no} ${tr("เข้าไลน์")} ${lot.source_line || ''} ${tr("แล้ว")}` : `${tr("อัปเดตล็อต")} ${lot.child_mat_no} → ${next}`));
      await loadPull();
      await load();
    } catch (err) { toast.error(err.message); }
    setPullBusy(null);
  };

  // จัดซื้อ (ของ 300/500): pending → ordered (สั่งซื้อแล้ว) → received (รับเข้า = เติม stock ที่ dest_line)
  /* g = แถวสรุปรายพาร์ทจากวิว (mat_no/status/slips/first_id) — เลื่อนสถานะ "ใบเก่าสุด 1 ใบ"
     ⚠️ ต้องดึงใบจริงมาก่อน: qty ของแต่ละใบไม่เท่ากันได้ (50031601 มีตั้งแต่ 100 ถึง 1,000)
        เดาจาก min/max แล้วโพสต์ stock = ยอดเข้าคลังผิด */
  const advancePurchase = async (g, next) => {
    if (!opsGuard()) return;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    if (!g?.first_id || g.status === next) return;
    setPullBusy(g.first_id);
    const { data: pr, error: eFetch } = await supabaseDR.from('purchase_requests')
      .select('*').eq('id', g.first_id).maybeSingle();
    if (eFetch || !pr) { toast.error(eFetch?.message || tr("ไม่พบใบสั่งซื้อใบนี้แล้ว")); setPullBusy(null); await loadPull(); return; }
    // ตัดสินจาก dest_line ของใบจริง — การ์ดรวมหลายใบ ไลน์บนการ์ดเป็นแค่ตัวอย่าง
    if (!okToOperate(pr.dest_line, 'ใบขอซื้อของไลน์นี้', { store: true })) { setPullBusy(null); return; }
    try {
      const patch = { status: next };
      if (next === 'ordered')  { patch.ordered_by = fullName || 'จัดซื้อ'; patch.ordered_at = new Date().toISOString(); }
      if (next === 'received') { patch.received_by = fullName || 'สโตร์'; patch.received_at = new Date().toISOString(); }
      // อัปเดตแบบ compare-and-swap: เดินหน้าได้เฉพาะจากสถานะที่เราเห็นตอนกดเท่านั้น
      // (เดิม .neq(next) อย่างเดียว → ใบที่ถูก "ยกเลิก" ไปแล้วยังถูกกดเดินหน้าเป็น ordered/received ได้ = ชุบชีวิตใบขยะ)
      const { data: updated, error } = await supabaseDR.from('purchase_requests')
        .update(patch).eq('id', pr.id).eq('status', pr.status).select('id');
      if (error) throw error;
      if (!updated || updated.length === 0) { await loadPull(); setPullBusy(null); return; }
      if (next === 'received') {
        /* 🔴 2026-10-01 — ของที่รับเข้าลงที่ **คลัง** ไม่ใช่ `dest_line`
           `dest_line` = "ไลน์ไหนจะใช้" ไม่ใช่ "ของอยู่ที่ไหน" · ใช้เป็น line_name = ของทั้ง PO
           เด้งไปกองหน้าไลน์ทันที (วัดจริง 10 แถว 1.34 ล้านชิ้น = 76% ของยอดค้างทั้งระบบ)
           ⇒ ไลน์ได้ของจากการเบิกจริงเท่านั้น (deductStockForPick: STORE −qty · ไลน์ +qty)
           ตัวสร้างแถว + เหตุผลเต็ม → src/utils/stockReceipt.js (มีเทส) */
        const { error: e2 } = await supabaseDR.from('line_stock_transactions').insert(
          buildReceiptRows({ matNo: pr.mat_no, partName: pr.part_name,
            slips: [{ qty: pr.qty, dest_line: pr.dest_line, work_date: pr.work_date }],
            supplier: pr.supplier, workDate: getWorkDate(), by: fullName }));
        // claim สถานะไปแล้ว = กดซ้ำไม่ได้ (compare-and-swap จะคืน 0 แถว) → ต้องคืนสถานะเดิมเสมอเมื่อ ledger ล้ม
        // ไม่งั้นใบค้าง "รับเข้าแล้ว" ตลอดกาลโดยของไม่เคยเข้าคลัง และไม่มีทางกดใหม่
        if (e2) {
          const { error: eBack } = await supabaseDR.from('purchase_requests')
            .update({ status: pr.status, received_by: pr.received_by ?? null, received_at: pr.received_at ?? null })
            .eq('id', pr.id).eq('status', next);
          throw new Error(eBack
            ? `รับเข้าคลังไม่สำเร็จ และคืนสถานะเดิมไม่ได้ด้วย — ใบ ${pr.mat_no} ค้างสถานะ "รับเข้าแล้ว" ทั้งที่สต็อกยังไม่เข้า แจ้ง admin ทันที (${e2.message})`
            : `รับเข้าคลังไม่สำเร็จ — คืนสถานะใบ ${pr.mat_no} กลับเป็น "${pr.status}" แล้ว ลองกดใหม่อีกครั้ง (${e2.message})`);
        }
      }
      /* ⚠️ เดิม: `dest_line` ว่าง = ข้าม ไม่เติมสต็อกเลย (QC flow-audit #42) — ตอนนี้รับเข้าคลังได้เสมอ
         เพราะ "ไม่รู้ว่าไลน์ไหนจะใช้" ไม่ได้แปลว่า "ของไม่ได้มา" · ไลน์ที่รอของไปอยู่ในหมายเหตุแทน */
      toast.success(next === 'ordered'
        ? `${tr("บันทึกสั่งซื้อ")} ${pr.mat_no}`
        : `✅ ${tr("รับเข้าคลัง")} ${pr.mat_no} +${pr.qty} — ${tr("ไลน์เบิกจากคลังอีกที")}`);
      await loadPull();
      await load();
    } catch (err) { toast.error(err.message); }
    setPullBusy(null);
  };

  // เรียงคิวผลิต: สลับลำดับใน list ของไลน์นั้นแล้วเขียน seq_no = ตำแหน่งใหม่ทั้งชุด
  const reorderLot = async (lineLots, lot, dir) => {
    if (!opsGuard()) return;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    const arr = [...lineLots];
    const i = arr.findIndex(l => l.id === lot.id);
    const j = dir === 'up' ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= arr.length) return;
    [arr[i], arr[j]] = [arr[j], arr[i]];
    setPullBusy(lot.id);
    try {
      // supabase-js คืน {error} ไม่ throw — ต้องเช็คผลรายตัว ไม่งั้น seq เขียนไม่ครบแบบเงียบ (2 ล็อต seq ซ้ำ)
      const rs = await Promise.all(arr.map((l, k) =>
        supabaseDR.from('child_lot_requests').update({ seq_no: k + 1 }).eq('id', l.id)
      ));
      const bad = rs.find(r => r.error);
      if (bad) throw bad.error;
      await loadPull();
    } catch (err) { toast.error((tr('เรียงคิวไม่สำเร็จ (ลำดับอาจเขียนไม่ครบ — รีเฟรชแล้วลองใหม่') + '): ') + err.message); }
    setPullBusy(null);
  };

  /* 🧱 ใบเบิกวัตถุดิบของใบล็อต — 3 ขั้นเหมือนใบเบิก-ส่งเข้าไลน์ (08/12 · คำสั่ง user "ทำงานเหมือนด้านบน")
     pending → (PickScanModal สแกนวัตถุดิบ+จำนวน) status='issued' + picked_* + ตัดสต็อก (consume ที่ไลน์ของล็อต เหมือนเดิม)
             → (DeliverScanModal สแกนจุดส่ง) delivered_* → ไลน์กดรับ (LineRawReceivePanel)
     🔴 status ในฐานยังเป็น pending/issued/cancelled — ขั้นย่อยดูจาก timestamp ผ่าน `rawStage()` เท่านั้น
     ⚠️ ส่งถึง/ไลน์รับ ไม่เขียน ledger (ตัดไปแล้วตอนหยิบ) — เหมือนลูปด้านบน */
  const lotOfRaw = (raw) => lotRequests.find(l => l.id === raw?.lot_request_id) || null;
  /* ขั้น 2 ของใบวัตถุดิบ: สแกนจุดส่งแล้ว → delivered_* (CAS: ยังไม่เคยส่ง) · ไม่เขียน ledger */
  const deliverRaw = async (raw, gate, lot0, now) => {
        const { data: upd, error } = await supabaseDR.from('raw_withdrawal_requests')
          .update({ ...rawGatePayload(gate.payload), delivered_at: now, delivered_by: fullName || 'สโตร์' })
          .eq('id', raw.id).eq('status', 'issued').is('delivered_at', null).select('id');
        if (error) throw error;
        if (!upd?.length) { setDeliverModal(null); toast.info(tr("ใบนี้ถูกอัปเดตจากเครื่องอื่นแล้ว — โหลดคิวใหม่")); await loadPull(); setPullBusy(null); return; }
        if (gate.event) await logScanBlock(rawAsRequest(raw, lot0), gate.event, 'deliver');
        setDeliverModal(null);
        toast.success(`${tr("ส่ง")} ${raw.raw_mat_no} ${tr("แล้ว — รอไลน์")} ${lot0?.source_line || ''} ${tr("กดยืนยันรับ")}`);
    await loadPull();
  };
  const issueRaw = async (raw, gate) => {
    if (!opsGuard()) return;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    const stage = rawStage(raw);
    if (stage !== 'pending' && stage !== 'preparing') return;
    const lot0 = lotOfRaw(raw);
    if (!okToOperate(lot0?.source_line, 'ใบเบิกวัตถุดิบของไลน์นี้')) return;
    if (!gate) { (stage === 'pending' ? setPickModal : setDeliverModal)(rawAsRequest(raw, lot0)); return; }
    setPullBusy(raw.id);
    try {
      const now = new Date().toISOString();
      if (stage === 'preparing') { await deliverRaw(raw, gate, lot0, now); setPullBusy(null); return; }
      // ขั้นหยิบ: CAS pending → issued พร้อมผลสแกน · นับแถวที่เขียนจริง (ใบที่ถูกจ่าย/ยกเลิกไปแล้ว = 0 แถว ห้ามขึ้นเขียว)
      const pick = { ...rawGatePayload(gate.payload), picked_at: now, picked_by_name: fullName || 'สโตร์' };
      const { data: done, error } = await supabaseDR.from('raw_withdrawal_requests')
        .update({ status: 'issued', ...pick }).eq('id', raw.id).eq('status', 'pending').select('id');
      if (error) throw error;
      if (!done?.length) {
        setPickModal(null);
        toast.info(`${tr("ใบเบิก")} ${raw.raw_mat_no} ${tr("ถูกจ่ายไปแล้ว — รีเฟรชให้ใหม่")}`);
        await loadPull(); setPullBusy(null); return;
      }
      if (gate.event) await logScanBlock(rawAsRequest(raw, lot0), gate.event, 'pick');
      /* 🔴 06/10 — จ่าย = วัตถุดิบออกจากสต็อกจริง ⇒ ตัดสต็อกตอนนี้ (consume ที่ไลน์ผลิตของล็อต · แถวเดียวกับที่ปิดล็อตเคยเขียน)
         ปิดล็อต claim เฉพาะใบ pending ⇒ ใบที่จ่ายแล้วไม่ถูกตัดซ้ำ
         · ล็อตของซื้อ (ไม่มี source_line) ไม่ตัด — ตรงกับตอนปิดล็อต
         · ยอดตัด = ยอดที่หยิบจริง (picked_qty) · ไม่มี = ยอดใบ
         · ledger ล้ม = คืนใบเป็น pending + ล้างผลหยิบ (กฎข้อ 6) ให้กดใหม่ได้ */
      const qty = Number(pick.picked_qty) > 0 ? Number(pick.picked_qty) : Number(raw.qty) || 0;
      try {
        const { data: lot, error: eLot } = await supabaseDR.from('child_lot_requests')
          .select('source_line, child_mat_no').eq('id', raw.lot_request_id).maybeSingle();
        if (eLot) throw eLot;
        if (lot?.source_line) {
          const parts = (await loadRawLocOf([raw.raw_mat_no], lot.source_line))(raw.raw_mat_no, qty);
          const { error: eTx } = !parts.length ? { error: null } : await supabaseDR.from('line_stock_transactions').insert(parts.map(({ loc, qty: q }) => ({
            line_name: loc, mat_no: raw.raw_mat_no, part_name: raw.part_name, qty: q,
            type: 'consume', work_date: getWorkDate(), note: `auto: ${tr("ใช้ผลิต")} ${lot.child_mat_no} (${tr("ล็อต · จ่ายวัตถุดิบ")})${usedAtNote(loc, lot.source_line)}`,
            created_by: fullName || 'สโตร์' })));
          if (eTx) throw eTx;
        }
      } catch (ledgerErr) {
        const clear = Object.fromEntries(Object.keys(pick).map(k => [k, null]));
        const { error: eBack } = await supabaseDR.from('raw_withdrawal_requests')
          .update({ status: 'pending', ...clear }).eq('id', raw.id).eq('status', 'issued');
        throw new Error(eBack
          ? `ตัดสต็อกวัตถุดิบไม่สำเร็จ และคืนสถานะใบเบิกไม่ได้ — ใบ ${raw.raw_mat_no} เป็น "จ่ายแล้ว" ทั้งที่สต็อกยังไม่ลด แจ้ง admin (${ledgerErr.message})`
          : `ตัดสต็อกวัตถุดิบไม่สำเร็จ — คืนใบเบิก ${raw.raw_mat_no} เป็น "รอจ่าย" แล้ว ลองกดใหม่ (${ledgerErr.message})`);
      }
      setPickModal(null);
      toast.success(`${tr("เริ่มเตรียม")} ${raw.raw_mat_no} — ${tr("ตัดสต็อกให้แล้ว")} ${qty.toLocaleString()} · ${tr("ไปวางที่ไลน์แล้วกด \"ถึงไลน์แล้ว\"")}`);
      await loadPull();
    } catch (err) { toast.error(err.message); }
    setPullBusy(null);
  };
  /* ✕ ยกเลิกใบเบิกวัตถุดิบที่ยังไม่หยิบ — เหตุผลบังคับ · CAS เฉพาะ pending (หยิบแล้ว = ตัดสต็อกแล้ว ห้ามยกเลิกทางนี้) */
  const cancelRaw = async (raw) => {
    if (!opsGuard()) return;
    const lot0 = lotOfRaw(raw);
    if (!okToOperate(lot0?.source_line, 'ใบเบิกวัตถุดิบของไลน์นี้')) return;
    const reason = window.prompt(`${tr("ยกเลิกใบเบิกวัตถุดิบ")} ${raw.raw_mat_no} × ${fmt(raw.qty)} → ${lot0?.source_line || '—'}\n\n${tr("เหตุผล (บังคับ")}):`, '');
    if (reason === null) return;
    if (!reason.trim()) { toast.error(tr("ต้องใส่เหตุผลการยกเลิก")); return; }
    setPullBusy(raw.id);
    const res = await supabaseDR.from('raw_withdrawal_requests')
      .update({ status: 'cancelled', cancel_reason: reason.trim(), cancelled_at: new Date().toISOString(), cancelled_by_name: fullName || null })
      .eq('id', raw.id).eq('status', 'pending').select('id');
    setPullBusy(null);
    if (res.error) { toast.error(`${tr("ยกเลิกไม่สำเร็จ")}: ${res.error.message}`); return; }
    if (!res.data?.length) { toast.info(tr("ใบนี้ถูกหยิบ/เปลี่ยนสถานะจากเครื่องอื่นแล้ว — โหลดคิวใหม่")); await loadPull(); return; }
    toast.success(`${tr("ยกเลิกใบเบิกวัตถุดิบ")} ${raw.raw_mat_no} ${tr("แล้ว")}`);
    await loadPull();
  };

  // rack_requests + packaging_withdrawal_requests: เลื่อนสถานะ/จ่าย = ทำที่หน้า Rack Center เท่านั้น
  // (เดิม advanceRack/issuePkg ซ้ำที่นี่ด้วย → แข่งกันเขียน + พฤติกรรมต่าง · ยุบให้ RackCenter เป็นเจ้าของเดียว 2026-07-21)
  // บอร์ดนี้แสดงคิว rack/packaging แบบอ่านอย่างเดียว + ลิงก์ไป /rack-center

  // ใบส่งพาร์ทเข้าไลน์: pending → preparing (สแกนพาร์ท · ตัดสต็อก) → delivered (สแกนจุดส่ง) → ไลน์กดรับ
  /* บันทึกครั้งที่ด่านบล็อก/override — ไม่บันทึกครั้งที่ผ่าน (docs §4.6) · best-effort: ล้มแล้วห้ามขวางการส่งของ แต่ต้องบอก */
  const logScanBlock = async (w, evt, step = 'deliver') => {
    if (!evt) return;
    // "Alert in Smart Fac / Mobile Phone" (Smart Withdraw Kanban) — หยิบผิดพาร์ทขึ้น Telegram ห้อง logistic ด้วย (rule wip_pick_blocked · fire-and-forget)
    const isRaw = w?.__kind === 'raw';   // 🧱 08/12 ใบวัตถุดิบล็อต (DR) — request_id ผูก FK ใบ wip ⇒ ใส่เลขใบใน reason แทน
    if (step === 'pick' && evt.outcome === 'blocked') {
      notifyEvent({ event: 'wip_pick_blocked', type: 'error', ref_table: isRaw ? 'raw_withdrawal_requests' : 'wip_replenish_requests', ref_id: w.id, line_name: w.line_name, actor: fullName,
        lines: [`🏭 ${tr("ไลน์")}: ${w.line_name}`, `🔩 ${tr("ใบต้องการ")} ${w.mat_no} · ${tr("ที่ยิงมา")} ${evt.actual || evt.scanned_raw || '—'}`, `👤 ${fullName || tr('สโตร์')} — ${tr("ระบบบล็อกไว้ รอแก้ให้ถูกแล้วสแกนใหม่")}`] });
    }
    const { error } = await supabase.from('line_replenish_scan_blocks').insert({
      request_id: isRaw ? null : w.id, line_name: w.line_name, mat_no: w.mat_no, step, check_kind: step === 'pick' ? 'part' : 'point',
      outcome: evt.outcome, status_code: evt.status_code || null, scanned_raw: evt.scanned_raw || null,
      expected: evt.expected || null, actual: evt.actual || null, actor_name: fullName || null,
      reason: isRaw ? `[${tr("ใบเบิกวัตถุดิบล็อต")} ${String(w.id).slice(0, 8)}]${evt.reason ? ' ' + evt.reason : ''}` : (evt.reason || null),
    });
    // 42P01 = ยังไม่ apply migration Main → ฟีเจอร์บันทึกยังไม่เปิด (ด่านฝั่งจอยังทำงาน) · error อื่นต้องเห็น
    if (error && error.code !== '42P01') toast.error((tr('บันทึกเหตุการณ์ด่านสแกนไม่สำเร็จ') + ': ') + error.message);
  };

  /* 🏬 สโตร์เลือกพาร์ทจาก Store Time Chart → สร้างใบเข้าคิวเติม WIP เอง (2026-09-07 · คำสั่ง user)
     ⚠️ เข้าคิวเดียวกับใบที่ไลน์เรียก ห้ามแตกคิว · `source = 'store_forecast'` ไว้แยกที่มา
     ⚠️ items[].line ต้องเป็นไลน์ย่อยที่สุด (StoreTimeChart หาให้จากใบผลิตที่กินพาร์ทนั้น)
     ⚠️ 1 พาร์ท/ไลน์ มีใบค้างได้ใบเดียว (unique index) → 23505 = มีอยู่แล้ว รายงานเป็นรายการ ไม่ใช่ error รวม
     ⚠️ ไม่ยิง notify ให้สโตร์เอง (คนกดคือสโตร์) — ไลน์เห็นใบในแผง 📦 ของ Daily Report เมื่อของถึง */
  const createStoreRequests = async (items) => {
    if (!opsGuard()) return false;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    if (!items?.length) return false;
    const now = new Date().toISOString();
    let ok = 0, dup = 0, noSourceCol = false, noSlocCol = false;
    const errs = [];
    const noSlocLines = new Set();
    const fgSkip = [];   // 🚫 ไม่มี FG เข้าไลน์ (13/11 · utils/storeOps.js)
    for (const it of items) {
      if (isFgMat(it.mat_no)) { fgSkip.push(it.mat_no); continue; }
      const row = {
        line_name: it.line, mat_no: it.mat_no, part_name: it.part_name || null,
        request_qty: it.qty, status: 'pending',
        requested_at: now, requested_by: fullName || 'สโตร์', decided_by_name: fullName || null,
        on_hand_at_req: it.wipNow ?? null, source: 'store_forecast',
        // 🏬 มุม SAP ของใบเดียวกัน (P411 ทั้ง Apron Assy) — ไลน์ยังไม่ผูก = null ไม่เดา
        storage_location: slocCodeOfLine(slocs, linesArr, it.line),
      };
      if (!row.storage_location) noSlocLines.add(it.line);
      let { error } = await supabase.from('wip_replenish_requests').insert(row);
      // 42703 = ยังไม่ apply migration — ถอดทีละคอลัมน์ (storage_location 20260908 → source 20260907) บันทึกให้ได้ก่อน แล้วบอกบนจอ ห้ามเงียบ
      if (error?.code === '42703') { noSlocCol = true; const { storage_location, ...rest } = row; void storage_location; ({ error } = await supabase.from('wip_replenish_requests').insert(rest));
        if (error?.code === '42703') { noSourceCol = true; const { source, ...rest2 } = rest; void source; ({ error } = await supabase.from('wip_replenish_requests').insert(rest2)); } }
      if (!error) ok++;
      else if (error.code === '23505') dup++;
      else errs.push(`${it.mat_no}: ${error.message}`);
    }
    if (ok) toast.success(`${tr("สร้างใบส่ง")} ${ok} ${tr("รายการ เข้าตู้งานสโตร์แล้ว")}${dup ? ` · ${dup} ${tr("รายการมีใบค้างอยู่แล้ว")}` : ''}`);
    else if (dup && !errs.length) toast.error(`${tr("ทุกรายการมีใบค้างอยู่ในคิวแล้ว")} (${dup}) — ${tr("ดูที่ตู้งานสโตร์ตามเลขพาร์ท")}`);
    if (errs.length) toast.error(`${tr("สร้างไม่สำเร็จ")} ${errs.length} ${tr("รายการ")}: ${errs[0]}`);
    if (fgSkip.length) toast.error(`${tr("ไม่ได้สร้างใบ")} ${fgSkip.length} ${tr("รายการ")} (${fgSkip.slice(0, 3).join(', ')}${fgSkip.length > 3 ? '…' : ''}) — ${FG_NO_LINE_REQUEST}`);
    if (noSourceCol) toast.error(tr("บันทึกใบแล้ว แต่ยังไม่ได้ apply migration 20260907_wip_replenish_source (Main) — ใบไม่ถูกมาร์กว่ามาจากสโตร์"));
    if (noSlocCol) toast.error(tr("บันทึกใบแล้ว แต่ยังไม่ได้ apply migration 20260908_wip_replenish_storage_location (Main) — ใบไม่ถูกแปะรหัสคลัง SAP"));
    else if (ok && noSlocLines.size) toast.info(`${[...noSlocLines].join(', ')} ${tr("ยังไม่ผูกรหัสคลัง SAP — ใบไม่มีมุม SAP (ผูกที่ Line Stock → แท็บ โซนคลัง → ทะเบียนรหัสคลัง")})`);
    await loadPull();
    if (ok) { setViewMode('unified'); setUnifiedStore(storeOfMat(items[0]?.mat_no)); }   // พาไปเห็นใบที่เพิ่งสร้าง — ทำงานต่อได้ทันที
    return ok > 0 || (dup > 0 && !errs.length);
  };

  /* 💾 ตัดสต็อกตอนยืนยันเตรียม (ขั้น "Scan for SAP update" ใน Smart Withdraw Kanban · 2026-09-07)
     เขียน ledger ฝั่ง DR 2 แถว: STORE −qty (type consume) · ไลน์ปลายทาง +qty (type issue) — สูตร view line_stock_summary
     · 🔴 19/11 (คำสั่ง user "ตัดเต็มและติดลบ") — **หัก STORE เต็มจำนวนเสมอ** แม้ STORE ไม่มีแถว/ยอดไม่พอ
       (เดิมไม่หัก ⇒ ยอดค้าง STORE สูงเกินจริงสะสม) · ติดลบรอลงรับเข้า STORE หักล้าง · จดเหตุผลบนใบ + toast ห้ามเงียบ
     · id แถวเก็บที่ใบ (stock_txn_ids) — มีแล้วไม่ตัดซ้ำ · ledger ล้ม = ใบยังเป็น preparing แต่ stock_txn_note บอกว่ายังไม่ได้ตัด
     ⚠️ เปลี่ยนกฎเหล็ก 5 เดิม (ลูปไม่ตัดสต็อก) — สโตร์ห้ามไปบันทึก "จ่ายพาร์ทเข้าไลน์" ซ้ำสำหรับใบเหล่านี้ */
  /* คืน true = ตัดแล้ว (หรือเคยตัดไปแล้ว) · false = ยังไม่ได้ตัด
     🔴 QC 05/10 — ตัดล้มแล้วใบเดินต่อเป็น "กำลังเตรียม → ส่งแล้ว" โดยไม่มีใครตัดสต็อกซ้ำ ⇒ advanceWip
        เรียกตัวนี้อีกรอบก่อน "ถึงไลน์แล้ว" เมื่อใบยังไม่มี stock_txn_ids · กันตัดซ้ำด้วยการหาแถว ledger
        ของใบนี้ก่อน (note ฝังเลขใบ) — ใช้ได้แม้ผูก id กลับใบไม่ติด/ยังไม่มีคอลัมน์ stock_txn_ids */
  const deductStockForPick = async (w, qty) => {
    if (!opsGuard()) return false;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    if (w.stock_txn_ids?.length) return true;
    const wd = getWorkDate();
    /* 🔴 ตัวค้นต้องไม่ผ่าน tr() — คนละภาษา = หาแถวเดิมไม่เจอ แล้วตัดสต็อกซ้ำ (ค้นด้วยเลขใบล้วน เจอทั้งแถวเก่า 2 ภาษา) */
    const refKey = `${String(w.id).slice(0, 8)})`;
    const tag = `ใบ ${refKey}`;
    const base = { mat_no: w.mat_no, part_name: w.part_name || null, status: 'approved', work_date: wd, created_by: fullName || 'สโตร์',
      note: `auto: ${tr("ใบขอเติม")} ${w.mat_no} → ${w.line_name} (${tr("ยืนยันเตรียม")} · ${tag}` };
    const { data: prior, error: priorErr } = await supabaseDR.from('line_stock_transactions')
      .select('id').eq('mat_no', w.mat_no).like('note', `%${refKey}%`);
    if (priorErr) { toast.error(`${tr("เช็คว่าเคยตัดสต็อกใบนี้แล้วหรือยังไม่ได้ — ยังไม่ตัด (กันตัดซ้ำ")}): ${priorErr.message}`); return false; }
    if (prior?.length) {
      const { error: eb } = await supabase.from('wip_replenish_requests').update({ stock_txn_ids: prior.map(r => r.id) }).eq('id', w.id);
      if (eb && eb.code !== '42703') toast.error((tr('ผูกเลข ledger กับใบไม่สำเร็จ') + ': ') + eb.message);
      return true;
    }
    const { data: st, error: stErr } = await supabaseDR.from('line_stock_summary').select('qty_on_hand').eq('line_name', 'STORE').eq('mat_no', w.mat_no).maybeSingle();
    let note = null;
    /* 🏬 มุม SAP ของรายการเดียวกัน: ไลน์ → P4xx (ตกทอดจากไลน์แม่) · STORE → S401 — tag ตอนเขียน ไม่เดา
       ใบมี storage_location อยู่แล้ว (snapshot ตอนสร้าง) ใช้ตัวนั้นก่อน กันทะเบียนถูกแก้ระหว่างทางแล้วใบกับ ledger ไม่ตรงกัน */
    const lineSloc  = w.storage_location || slocCodeOfLine(slocs, linesArr, w.line_name);
    const storeSloc = homeSlocOf(homeSloc.map, w.mat_no);   // 🏠 05/11 — ที่จัดเก็บหลักของพาร์ท (ไม่ตั้ง = null ไม่เดา)
    const rows = [{ ...base, line_name: w.line_name, qty, type: 'issue', storage_location: lineSloc }];
    rows.push({ ...base, line_name: 'STORE', qty, type: 'consume', storage_location: storeSloc });
    if (stErr) note = `${tr("เช็คสต็อก STORE ไม่ได้")} (${stErr.message}) — ${tr("หัก STORE เต็มจำนวนแล้ว อาจติดลบ")}`;
    else if ((parseFloat(st?.qty_on_hand) || 0) < qty) note = `${STORE_NEG_NOTE} (${tr("มี")} ${(parseFloat(st?.qty_on_hand) || 0).toLocaleString()} ${tr("จ่าย")} ${Number(qty).toLocaleString()})`;
    if (!lineSloc) note = `${note ? note + ' · ' : ''}${tr("ไลน์")} ${w.line_name} ${tr("ยังไม่ผูกรหัสคลัง SAP — ledger ไม่มีมุม SAP (ผูกที่ Line Stock → แท็บ โซนคลัง → ทะเบียนรหัสคลัง")})`;
    let { data: ins, error } = await supabaseDR.from('line_stock_transactions').insert(rows).select('id');
    // 42703 = ยังไม่ apply 20260908_storage_locations_line_map (DR) → ตัดสต็อกแบบไม่ tag (ห้ามให้การตัดสต็อกล้มเพราะชั้นบัญชี)
    if (error?.code === '42703') {
      ({ data: ins, error } = await supabaseDR.from('line_stock_transactions').insert(rows.map(({ storage_location, ...r }) => { void storage_location; return r; })).select('id'));
      if (!error) note = `${note ? note + ' · ' : ''}${tr("ยังไม่ apply migration 20260908_storage_locations_line_map (DR) — ledger ไม่ถูกแปะรหัสคลัง")}`;
    }
    if (error) {
      toast.error(`${tr("ตัดสต็อกไม่สำเร็จ (ใบยังเป็น \"กำลังเตรียม")}"): ${error.message}`);
      const { error: en } = await supabase.from('wip_replenish_requests').update({ stock_txn_note: `${tr("ตัดสต็อกไม่สำเร็จ")}: ${error.message}` }).eq('id', w.id);
      if (en && en.code !== '42703') toast.error((tr('จดเหตุผลตัดสต็อกไม่สำเร็จลงใบไม่ได้') + ': ') + en.message);
      return false;
    }
    if (note) toast.error(`⚠ ${note}`);
    const { error: e2 } = await supabase.from('wip_replenish_requests').update({ stock_txn_ids: (ins || []).map(r => r.id), stock_txn_note: note }).eq('id', w.id);
    if (e2 && e2.code !== '42703') toast.error((tr('ผูกเลข ledger กับใบไม่สำเร็จ') + ': ') + e2.message);
    return true;
  };

  // gate = { payload, event } จาก DeliverScanModal / PickScanModal
  /* ✕ ยกเลิกใบเบิกที่ยังรอหยิบ (05/11 ข้อ B) — เหตุผลบังคับ · CAS เฉพาะใบ pending (หยิบแล้ว = ตัดสต็อกแล้ว ห้ามยกเลิกทางนี้) */
  const cancelWip = async (w) => {
    if (!opsGuard()) return;
    if (!okToOperate(w?.line_name, 'คิวเติมของไลน์นี้')) return;
    const reason = window.prompt(`${tr("ยกเลิกใบเบิก")} ${w.mat_no} × ${fmt(w.request_qty)} → ${w.line_name}\n\n${tr("เหตุผล (บังคับ")}):`, 'ใบผลิตต้นทางปิด/ยกเลิกแล้ว');
    if (reason === null) return;
    if (!reason.trim()) { toast.error(tr("ต้องใส่เหตุผลการยกเลิก")); return; }
    setPullBusy(w.id);
    const res = await supabase.from('wip_replenish_requests')
      .update({ status: 'cancelled', cancel_reason: reason.trim(), cancelled_at: new Date().toISOString(), cancelled_by_name: fullName || null })
      .eq('id', w.id).eq('status', 'pending').select('id');
    setPullBusy(null);
    if (res.error) { toast.error(`${tr("ยกเลิกไม่สำเร็จ")}: ${res.error.message}`); return; }
    if (!res.data?.length) { toast.info(tr("ใบนี้ถูกหยิบ/เปลี่ยนสถานะจากเครื่องอื่นแล้ว — โหลดคิวใหม่")); await loadPull(); return; }
    toast.success(`${tr("ยกเลิกใบเบิก")} ${w.mat_no} ${tr("แล้ว")}`);
    await loadPull();
  };

  const advanceWip = async (w, gate) => {
    if (!opsGuard()) return;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    const next = { pending: 'preparing', preparing: 'delivered' }[w.status];
    if (!next) return;
    if (!okToOperate(w?.line_name, 'คิวเติมของไลน์นี้')) return;
    /* เฟส 4 (ขั้น 7): ต้องสแกน QR จุดส่งก่อนมาร์กว่าถึงไลน์ — เปิดโมดัลแทนการเลื่อนสถานะทันที
       🔴 ทุกใบผ่านด่านนี้ (เลิกใบแบบ "เติมจุด WIP" ที่เคยข้ามด่านไปแล้ว — 2026-10-01) */
    if (next === 'delivered' && !gate) { setDeliverModal(w); return; }
    /* ขั้น 5 (Smart Withdraw Kanban): ต้องสแกนยืนยันพาร์ท + จำนวน ก่อนเป็น "กำลังเตรียม" — และยืนยันแล้วตัดสต็อกให้เลย */
    if (next === 'preparing' && !gate) { setPickModal(w); return; }
    setPullBusy(w.id);
    try {
      /* 🔴 ตัดสต็อกตอนเตรียมเคยล้ม ⇒ ลองตัดอีกรอบก่อนมาร์ก "ส่งแล้ว" · ยังล้ม = ห้ามส่ง
         (ใบ "ส่งแล้ว" ที่ไม่มี ledger = ของออกจาก STORE แต่ยอดไม่ขยับ ไม่มีจุดให้ตามแก้อีก) */
      if (next === 'delivered' && Number(w.picked_qty) > 0 && !w.stock_txn_ids?.length) {
        const dOk = await deductStockForPick(w, Number(w.picked_qty));
        if (!dOk) throw new Error('ยังตัดสต็อกของใบนี้ไม่สำเร็จ — มาร์ก "ถึงไลน์แล้ว" ไม่ได้จนกว่าจะตัดได้ (กดลองอีกครั้ง)');
      }
      const payload = { status: next, ...(gate?.payload || {}) };
      /* 4 หมุดเวลาต้องครบ ไม่งั้นตอบได้แค่ "ช้า" แต่ตอบไม่ได้ว่า **ช้าตรงไหน**
         (รอสโตร์หยิบ? รอรถ? รอผลิตมาเซ็นรับ?) — docs/STORE-PULL-LOOP-DESIGN.md §4.1
         requested_at (ไลน์กด) → picked_at (เริ่มจัด) → delivered_at (ส่งถึง) → received_at (ผลิตเซ็นรับ) */
      if (next === 'preparing') { payload.picked_at = new Date().toISOString(); payload.picked_by_name = fullName || 'สโตร์'; }
      if (next === 'delivered') { payload.delivered_by = fullName || 'สโตร์'; payload.delivered_at = new Date().toISOString(); }
      // compare-and-swap กันกดซ้ำ/2 เครื่อง — ไม่งั้นใบเดียวถูกมาร์ก "ส่งแล้ว" 2 รอบจาก 2 เครื่อง
      let { data: updated, error } = await supabase.from('wip_replenish_requests')
        .update(payload).eq('id', w.id).eq('status', w.status).select('id');
      /* 42703 = คอลัมน์ delivered_* ยังไม่มี (ยังไม่ apply 20260903_wip_replenish_deliver_gate.sql)
         → บันทึกแบบเดิมให้งานเดินต่อ แต่ต้องบอกว่าผลสแกนถูกทิ้ง (tolerant ได้ แต่ห้ามเงียบ — ENGINEERING-PRINCIPLES §6) */
      if (error?.code === '42703' && gate) {
        ({ data: updated, error } = await supabase.from('wip_replenish_requests')
          .update(next === 'preparing'
            ? { status: next, picked_at: payload.picked_at, picked_by_name: payload.picked_by_name }
            : { status: next, delivered_by: payload.delivered_by, delivered_at: payload.delivered_at })
          .eq('id', w.id).eq('status', w.status).select('id'));
        if (!error) toast.error(`${tr("บันทึกแล้ว แต่ผลสแกนยังไม่ถูกเก็บ — ยังไม่ได้")} apply migration ${next === 'preparing' ? '20260907_wip_replenish_pick_gate' : '20260903_wip_replenish_deliver_gate'} (Main) ${tr("แจ้ง")} admin`);
      }
      if (error) throw error;
      // CAS ไม่ติด = อีกเครื่องขยับใบนี้ไปแล้ว → ปิดโมดัลด้วย ไม่งั้นค้างอยู่กับใบที่ไม่มีอยู่ในสถานะนั้นแล้ว
      if (!updated || updated.length === 0) { await loadPull(); setPullBusy(null); setDeliverModal(null); toast.info(tr("ใบนี้ถูกอัปเดตจากเครื่องอื่นแล้ว — โหลดคิวใหม่")); return; }
      if (gate?.event) await logScanBlock(w, gate.event, next === 'preparing' ? 'pick' : 'deliver');
      setDeliverModal(null);
      setPickModal(null);
      // ขั้น "Scan for SAP update (Deduct stock)" — ยืนยันเตรียมแล้วตัดสต็อกให้เลย (STORE −qty · ไลน์ +qty)
      const deducted = (next === 'preparing' && gate?.payload?.picked_qty > 0)
        ? await deductStockForPick(w, gate.payload.picked_qty) : true;
      const what = w.mat_no || w.part_name || 'รายการนี้';
      /* ⚠️ ลูปนี้เป็น "การสื่อสาร" ไม่ใช่ ledger — ไม่บวกสต็อกให้เองตอนส่งถึง
         (เขียนเองด้วย = สต็อกโผล่ 2 ที่ เพราะตัดไปแล้วตอนสโตร์ยืนยันเตรียม ขั้น 5)
         ⇒ ต้องเตือนบนจอ ห้ามให้เข้าใจว่ายอดขยับให้แล้ว */
      toast.success(next === 'delivered'
        ? `${tr("ส่ง")} ${what} ${tr("แล้ว — รอไลน์")} ${w.line_name} ${tr("กดยืนยันรับ")}`
        : next === 'preparing'
          ? (deducted
            ? `${tr("เริ่มเตรียม")} ${what} — ${tr("ตัดสต็อกให้แล้ว หยิบเสร็จไปวางที่ไลน์แล้วกด \"ถึงไลน์แล้ว")}"`
            : `${tr("เริ่มเตรียม")} ${what} — ⚠ ${tr("ยังไม่ได้ตัดสต็อก ระบบจะลองตัดอีกครั้งตอนกด \"ถึงไลน์แล้ว")}"`)
          : `${tr("อัปเดต")} ${what} → ${next}`);
      await loadPull();
    } catch (err) { toast.error(err.message); }
    setPullBusy(null);
  };

  /* ── load & explode ── */
  const load = useCallback(async () => {
    setLoading(true);
    try {
      // 0) production line hierarchy
      const { data: linesData } = await loadLinesRes();
      const lm = {};
      const pcm = {};
      (linesData || []).forEach(l => {
        lm[l.name] = l;
        if (l.parent_line_name) {
          if (!pcm[l.parent_line_name]) pcm[l.parent_line_name] = [];
          pcm[l.parent_line_name].push(l.name);
        }
      });
      setLineMap(lm);
      setParentChildrenMap(pcm);

      // 1) sessions ของวันนั้น
      const { data: sess, error: e1 } = await supabaseDR.from('production_sessions')
        .select('id, line_name, shift, status, product_id, dr_products(id, name, mat_no)')
        .eq('work_date', workDate)
        .order('line_name');
      if (e1) throw e1;
      setSessions(sess || []);
      if (!sess?.length) { setDemands([]); setBomMap({}); setLoading(false); return; }
      const sessIds = sess.map(s => s.id);

      // 2) แผนผลิต: prod_orders + kanban_targets ของ sessions เหล่านี้
   // ⚠️ ตัวที่ผ่าน cachedMaster คืน **array ตรงๆ** (ไม่ใช่ { data }) — destructure ต้องไม่ห่อ { data: … }
      /* 🔴 QC 05/10 — เดิม `.in(sessIds)` ดิบ: ติดเพดาน 1000 แถว + error ถูกกลืน ⇒ demand พาร์ทหายเงียบ
         → fetchByIds (แบ่งก้อน+หน้า) · ล้ม = throw (จอขึ้น error ไม่ใช่ demand 0) */
      const [ordRes, tgtRes, products] = await Promise.all([
        // qty_ok/qty_actual/confirmed_at → ใช้หัก WIP ด้วยของที่ผลิตไปแล้ว (forecast runout · utils/wipRunout.js)
        fetchByIds(sessIds, part => supabaseDR.from('prod_orders').select('id, session_id, mat_no, part_name, qty, qty_ok, qty_actual, status, opened_at, confirmed_at').in('session_id', part)),
        fetchByIds(sessIds, part => supabaseDR.from('kanban_targets').select('id, session_id, mat_no, part_name, qty_target').in('session_id', part)),
        // cycle_time_sec → ใช้แปลง "ยอดที่เหลือ" เป็น "เวลา" บนไทม์ไลน์
        /* cache master (2026-09-16) — ทะเบียนเปลี่ยนเดือนละไม่กี่ครั้ง · ล้างด้วย invalidateTable() ที่หน้าแก้ทะเบียน */
        cachedMaster('dr_products:heijunka', async () => mrows(await supabaseDR.from('dr_products').select('id, name, mat_no, cycle_time_sec').eq('is_active', true))),
      ]);
      if (ordRes.error) throw new Error(`โหลดใบผลิตของวันไม่ได้: ${ordRes.error}`);
      if (tgtRes.error) throw new Error(`โหลดเป้าคัมบังของวันไม่ได้: ${tgtRes.error}`);
      const orders = ordRes.rows, targets = tgtRes.rows;
      const prodByMat = {};
      (products || []).forEach(p => { if (p.mat_no) prodByMat[p.mat_no] = p; });

      // demand ระดับ parent ต่อ session: ใช้ prod_orders ก่อน, session ไหนไม่มี order → fallback kanban_targets
      // opened_at ใช้จัดสรร demand เข้ารอบจัดส่ง (targets ไม่มีเวลาสแกน → เกลี่ยทุกรอบแบบ heijunka)
      /* 🔴 สถานะ "ใช้ไปแล้ว" ตาม SPENT_STATUSES (utils/shiftCapacity.js) — QC 05/10
         · cancelled = ไม่ใช่ demand
         · carry_over / imported = ยอดที่เหลือถูกยกไปเป็นใบใหม่ (กะถัดไป/ใบที่รับเข้า) แล้ว
           ⇒ ใบนี้นับเฉพาะที่ทำไปจริงในกะนี้ (`qty_actual`) — กติกาเดียวกับ obeyaYear/DailyReport
           เดิมนับเต็ม qty ⇒ ยอดที่เหลือถูกนับ 2 ที่ (ใบนี้ + ใบใหม่) · วัด 05/10: carry_over 10 ใบ qty 1,130 ทำจริง 854 · imported 919 ใบ qty 66,254 ทำจริง 3,932 */
      const partialStatus = (st) => st === 'carry_over' || st === 'imported';
      const activeOrders = (orders || []).filter(o => partialStatus(o.status) || !SPENT_STATUSES.includes(o.status));
      const sessionsWithOrders = new Set(activeOrders.map(o => o.session_id));
      const dem = [];
      activeOrders.forEach(o => {
        const q = partialStatus(o.status) ? (Number(o.qty_actual) || 0) : o.qty;
        if (!q) return;
        dem.push({
          session_id: o.session_id, mat_no: o.mat_no, part_name: o.part_name, qty: q,
          opened_at: o.opened_at, product: prodByMat[o.mat_no] || null,
          qty_ok: o.qty_ok, qty_actual: o.qty_actual, confirmed: o.status === 'confirmed',
        });
      });
      (targets || []).forEach(t => {
        if (sessionsWithOrders.has(t.session_id) || !t.qty_target) return;
        dem.push({
          session_id: t.session_id, mat_no: t.mat_no, part_name: t.part_name, qty: t.qty_target,
          opened_at: null, product: prodByMat[t.mat_no] || null,
          qty_ok: null, qty_actual: null, confirmed: false,
        });
      });
      setDemands(dem);

      // 3) BOM ของ product ที่เกี่ยวข้อง + kanban standards ของพาร์ทย่อย
      const productIds = [...new Set(dem.map(d => d.product?.id).filter(Boolean))];
      if (productIds.length === 0) { setBomMap({}); setLoading(false); return; }
      const { data: bomsRaw, error: bomErr } = await supabaseDR.from('bom_items')
        .select('*').in('product_id', productIds).eq('is_active', true);
      // 11/12 — อ่าน BOM/สต็อกไม่ได้ ≠ ไม่มีลูก/สต็อก 0 (กฎเหล็ก DB ข้อ 12) · เดิมกลืน ⇒ NET = ยอดเต็ม เงียบๆ
      if (bomErr) throw new Error(`BOM: ${bomErr.message}`);
      // 🌳 19/11: ใบผลิตของสินค้าใช้แค่ "ลูกตรง" (กติกาเดียวกับตอน confirm) — หลานให้ใบของลูกเรียกเอง
      //    ไม่กรอง = 100→200→500 ขอ 500 ตามใบของ 100 อีกรอบ (ซ้ำ + qty ต่อ 1 ลูก ไม่ใช่ต่อ 1 แม่)
      const boms = directSheetRows(bomsRaw || [], dem.map(d => d.product).filter(Boolean));
      const bm = {};
      (boms || []).forEach(b => { (bm[b.product_id] = bm[b.product_id] || []).push(b); });
      setBomMap(bm);

      const childMats = [...new Set((boms || []).map(b => b.mat_no))];
      // + 'STORE' — ต้องรู้ว่า "ของที่จะส่งเข้าไลน์ มีอยู่ในสโตร์ไหม" (Store Time Chart)
      //   คนละตัวกับ stock ในไลน์: stock ในไลน์ = หักออกจาก demand · stock ในสโตร์ = ของที่จะหยิบไปส่ง
      const lineNames = [...new Set([...(sess || []).map(s => s.line_name), 'STORE'])];
      if (childMats.length) {
        const [{ data: stds, error: stdErr }, { data: stockRows, error: stockErr }] = await Promise.all([
          supabaseDR.from('kanban_standards').select('mat_no, qty_per_kanban').in('mat_no', childMats).eq('is_active', true),
          supabaseDR.from('line_stock_summary').select('line_name, mat_no, qty_on_hand').in('mat_no', childMats).in('line_name', lineNames),
        ]);
        if (stdErr) throw new Error(`kanban_standards: ${stdErr.message}`);
        if (stockErr) throw new Error(`${tr('สต็อก')}: ${stockErr.message}`);
        const ks = {};
        (stds || []).forEach(s => { ks[s.mat_no] = s.qty_per_kanban; });
        setKanbanStd(ks);
        const ls = {}, ss = {};
        (stockRows || []).forEach(r => {
          const q = parseFloat(r.qty_on_hand) || 0;
          if (r.line_name === 'STORE') ss[r.mat_no] = q;
          else ls[`${r.line_name}|${r.mat_no}`] = q;
        });
        setLineStock(ls);
        setStoreStock(ss);   // mat ที่ไม่มีคีย์ = "ไม่มีข้อมูลสต็อก" ≠ "ของหมด" (จอต้องแยกให้ออก)
      } else { setKanbanStd({}); setLineStock({}); setStoreStock({}); }
    } catch (err) {
      toast.error((tr('โหลดข้อมูลไม่สำเร็จ') + ': ') + err.message);
    }
    setLoading(false);
  }, [workDate]);

  useEffect(() => { load(); }, [load]);

  const [dlvErr, setDlvErr] = useState('');   // อ่านรอบส่งไม่สำเร็จ
  const dlvDateRef = useRef(workDate);
  dlvDateRef.current = workDate;
  const loadDeliveries = useCallback(async () => {
    const reqDate = workDate;
    const res = await Promise.all([
      supabaseDR.from('kanban_delivery_rounds').select('*').eq('is_active', true).order('line_name').order('round_no'),
      supabaseDR.from('kanban_deliveries').select('*').eq('work_date', workDate),
      // ฝั่ง Transport (มอบหมายคนขับ + ความจุรถ) — ใช้คำนวณ load กี่เที่ยวต่อรอบ (best-effort)
      supabaseDR.from('transport_round_assignments').select('round_id, carrier_id').eq('work_date', workDate),
      supabaseDR.from('transport_carriers').select('id, vehicles').eq('is_active', true),
      supabaseDR.from('transport_vehicles').select('*').eq('is_active', true).order('sort_order'),
    ]);
    if (dlvDateRef.current !== reqDate) return;   // เปลี่ยนวันระหว่างรอ = ทิ้งผลของวันเก่า
    /* อ่านไม่ได้ ≠ ไม่มีรอบส่ง (ข้อ 119) — บอกบนจอ + คงรอบเดิมไว้ · เที่ยวของวันอื่นล้าง ห้ามค้าง */
    const bad = res.find(r => r.error)?.error?.message || '';
    setDlvErr(bad);
    const [{ data: rds }, { data: dlvs }, { data: asg }, { data: car }, { data: veh }] = res;
    if (!res[0].error) setRounds(rds || []);
    if (!res[1].error) setDeliveries(dlvs || []);
    else setDeliveries(cur => cur.filter(d => d.work_date === reqDate));
    setTransport({ assigns: asg || [], carriers: car || [], vehicles: veh || [] });
  }, [workDate]);

  // load รอบส่ง: การ์ด kanban N ใบ (1 การ์ด = 1 กล่อง/packaging) ÷ ความจุรถ = กี่เที่ยว
  // รถที่ใช้คิด: รอบที่มอบหมายคนขับแล้ว (หน้า /transport) = รถของคนขับคนนั้น · ยังไม่มอบหมาย = รถที่จุมากสุดในระบบ
  // ยังไม่ตั้งความจุรถเลย (migration 20260803 / ช่อง "จุ กล่อง/เที่ยว" ใน /transport) = ไม่แสดง
  const tripsFor = useCallback((roundId, cards) => {
    if (!cards || !transport.vehicles.length) return null;
    const asg = transport.assigns.find(a => a.round_id === roundId);
    const carrier = asg?.carrier_id ? transport.carriers.find(c => c.id === asg.carrier_id) : null;
    const codes = carrier?.vehicles?.length ? carrier.vehicles : transport.vehicles.map(v => v.code);
    let cand = codes.map(c => transport.vehicles.find(v => v.code === c)).filter(v => v && Number(v.capacity_pkg) > 0);
    let capFallback = false;
    // รถของคนขับที่มอบหมายไม่มีคันไหนตั้งจุเลย → fallback ไปรถจุมากสุดในระบบ + หมายเหตุ
    // (เดิม return null = บรรทัดเที่ยวหายทั้งก้อน "เฉพาะรอบที่มอบหมายแล้ว" — สวนสัญชาตญาณ · QC flow-audit #44)
    if (!cand.length && carrier) {
      cand = transport.vehicles.filter(v => Number(v.capacity_pkg) > 0);
      capFallback = true;
    }
    if (!cand.length) return null;
    const veh = cand.reduce((b, v) => (Number(v.capacity_pkg) > Number(b.capacity_pkg) ? v : b), cand[0]);
    const cap = Number(veh.capacity_pkg);
    return { trips: Math.ceil(cards / cap), veh, cap, assigned: !!carrier && !capFallback, capFallback };
  }, [transport]);

  useEffect(() => { loadDeliveries(); }, [loadDeliveries]);
  /* 📡 10/12 — คิวใบล็อต/ใบเบิกวัตถุดิบ/แร็ค (DR) + ใบเบิก-ส่งเข้าไลน์ (Main) ที่เครื่องอื่นแตะ = บอร์ดนี้โหลดใหม่เอง
     (เพดาน LIVE.BOARD · poll กันเหนียวข้ามรอบเมื่อไม่มี event · เดิม = โหลดตอนเปิด + หลังกดปุ่มของตัวเองเท่านั้น)
     ⚠️ ตั้งใจ**ไม่**ผูก child_demand_accumulator / packaging_withdrawal_requests / purchase_requests
        (ไม่อยู่ใน publication · ตัวสะสมขยับทุกครั้งที่ปิดใบผลิต = loadPull 11 คิวรีซ้ำทั้งวัน) — 3 คิวนี้ยังพึ่งปุ่ม/รีเฟรช/poll */
  useLiveBoard(loadPull, { tables: ['child_lot_requests', 'raw_withdrawal_requests', 'rack_requests'], mainTables: ['wip_replenish_requests'], topic: 'heijunka-pull' });

  const confirmRound = async (r, parts) => {
    if (!opsGuard()) return;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    if (confirming) return;
    if (!okToOperate(r?.line_name, 'รอบส่งของไลน์นี้')) return;
    setConfirming(r.id);
    try {
      // กันยืนยันซ้ำแบบ atomic: insert แถวยืนยันด้วย ON CONFLICT DO NOTHING (ignoreDuplicates)
      // — 2 เครื่องสโตร์ (บัญชีร่วม) กดยืนยันรอบเดียวกันพร้อมกัน มีแค่ตัวเดียวที่ insert สำเร็จ (คืนแถว)
      // ตัวที่ชน conflict คืน [] → ข้าม issueRows · เดิมเป็น read-then-write ทำให้ stock ถูก issue ซ้ำถาวร
      const { data: claimed, error } = await supabaseDR.from('kanban_deliveries').upsert({
        work_date: workDate, line_name: r.line_name, shift: r.shift, round_no: r.round_no,
        confirmed_at: new Date().toISOString(), confirmed_by: fullName || 'Store',
      }, { onConflict: 'work_date,line_name,shift,round_no', ignoreDuplicates: true }).select('id');
      if (error) throw error;
      if (!claimed || claimed.length === 0) {
        toast.info(`${tr("รอบ")} ${r.round_no} ${tr("ยืนยันส่งไปแล้ว — ไม่บันทึกซ้ำ")}`);
        await loadDeliveries();
        setConfirming(null);
        return;
      }
      // เข้าสต็อกในไลน์ทันที (รอผลิตกด confirm รับของอีกที)
      const issueRows = (parts || []).filter(p => p.netTotal > 0).map(p => ({
        line_name: r.line_name, mat_no: p.mat_no, part_name: p.part_name, qty: p.netTotal,
        type: 'issue', work_date: workDate,
        note: `Kanban ${r.line_name} ${tr("รอบ")} ${r.round_no} (${tr("รอผลิตยืนยันรับ")})`,
        created_by: fullName || 'Store',
      }));
      /* 🔴 02/11 (feedback ประชุม "ยอดสโตร์-ผลิตยังไม่ถูกหัก"): รอบคัมบังเดิมบวกเข้าไลน์อย่างเดียว ไม่เคยหัก STORE
         ⇒ ทำแบบเดียวกับใบขอเติม (deductStockForPick)
         🔴 19/11 (คำสั่ง user "ตัดเต็มและติดลบ") — หัก STORE **ทุกรายการ** แม้ไม่มีแถว/ยอดไม่พอ (ติดลบรอลงรับหักล้าง)
         แต่ต้องบอกบนจอว่าตัวไหนติดลบ ห้ามเงียบ */
      let storeMissing = [];
      if (issueRows.length) {
        const mats = [...new Set(issueRows.map(x => x.mat_no))];
        const { data: st, error: stErr } = await supabaseDR.from('line_stock_summary').select('mat_no, qty_on_hand')
          .eq('line_name', 'STORE').in('mat_no', mats);
        const have = new Map((st || []).map(x => [x.mat_no, parseFloat(x.qty_on_hand) || 0]));
        const need = new Map();
        issueRows.forEach(x => need.set(x.mat_no, (need.get(x.mat_no) || 0) + (Number(x.qty) || 0)));
        storeMissing = stErr ? mats : mats.filter(m => (have.get(m) || 0) < need.get(m));
        issueRows.slice().forEach(x => issueRows.push({
          ...x, line_name: 'STORE', type: 'consume', note: `Kanban ${r.line_name} ${tr("รอบ")} ${r.round_no} — ${tr("จ่ายออกจาก")} STORE`,
        }));
      }
      if (issueRows.length) {
        const { error: e2 } = await supabaseDR.from('line_stock_transactions').insert(issueRows);
        if (e2) {
          // ledger ล้ม ⇒ คืนแถวยืนยัน (กฎเขียน DB ข้อ 6) — ไม่งั้นรอบนี้ขึ้น "ส่งแล้ว" ทั้งที่ไม่มีของเข้าสต็อก
          // แล้วกดซ้ำไม่ได้อีกเลย (ชน claim ⇒ "ไม่บันทึกซ้ำ")
          const { error: eUndo } = await supabaseDR.from('kanban_deliveries').delete().eq('id', claimed[0].id);
          throw new Error(`บันทึกสต็อกไม่สำเร็จ: ${e2.message}${eUndo ? ' · คืนสถานะรอบไม่สำเร็จ แจ้ง admin' : ' · ยกเลิกการยืนยันแล้ว กดใหม่ได้'}`);
        }
      }
      toast.success(`✅ ${tr("ยืนยันส่งแล้ว")}: ${r.line_name} ${tr("รอบ")} ${r.round_no}`);
      if (storeMissing.length) toast.error(`⚠ STORE ${tr("ติดลบ")} ${storeMissing.length} ${tr("รายการ (ยอดในระบบไม่พอ · หักเต็มแล้ว รอลงรับเข้า STORE หักล้าง")}): ${storeMissing.slice(0, 5).join(', ')}${storeMissing.length > 5 ? ' …' : ''}`);
      await loadDeliveries();
    } catch (err) { toast.error(err.message); }
    setConfirming(null);
  };

  const openReceive = (round, parts, mode) => setReceiveModal({ round, parts, mode });

  const submitReceive = async (actualQtyByMat) => {
    if (!opsGuard()) return;   // 🔴 /heijunka = monitor · เขียนได้เฉพาะโหมด ops (/line-stock)
    const { round, parts, mode } = receiveModal;
    if (!okToOperate(round?.line_name, 'การรับของไลน์นี้')) return;
    setReceiving(true);
    try {
      let shortageNote = '';
      let shortRows = [];
      const shortCases = [];
      if (mode === 'partial') {
        // ตรวจค่าที่กรอกก่อนคิด shortfall — ช่องว่าง ('') coerce เป็น 0 = ตีความว่า "รับ 0 ชิ้น"
        // แล้ว consume เต็มจำนวนเงียบๆ · ค่าลบ/เกินยอดส่ง ก็บล็อกก่อน (QC flow-audit #41)
        for (const p of parts.filter(p => p.netTotal > 0)) {
          const raw = actualQtyByMat[p.mat_no];
          if (raw === '' || raw == null) continue;             // ไม่กรอก = รับครบตามยอด (default เดิม)
          const n = Number(raw);
          if (!Number.isFinite(n) || n < 0) throw new Error(`จำนวนรับจริงของ ${p.mat_no} ไม่ถูกต้อง (${raw})`);
          if (n > p.netTotal) throw new Error(`จำนวนรับจริงของ ${p.mat_no} (${n}) มากกว่ายอดส่ง (${p.netTotal}) — ตรวจตัวเลขอีกครั้ง`);
        }
        parts.filter(p => p.netTotal > 0).forEach(p => {
          const raw = actualQtyByMat[p.mat_no];
          const actual = (raw === '' || raw == null) ? p.netTotal : Number(raw);
          const shortfall = p.netTotal - actual;
          if (shortfall > 0) {
            /* ⚠️ 05/11 — ส่วนที่ขาดย้ายไปคลังพัก (ไม่ตัดทิ้ง) + เปิดเคสผลต่าง · `utils/stockDiscrepancy.js` */
            shortRows.push(...shortReceiptRows({ line: round.line_name, mat: p.mat_no, part: p.part_name, short: shortfall,
              workDate, by: fullName || 'ผลิต', ref: `Kanban ${round.line_name} ${tr("รอบ")} ${round.round_no} ${tr("ส่ง")} ${p.netTotal} ${tr("รับจริง")} ${actual}` }));
            shortCases.push({ source: 'kanban_round', line_name: round.line_name, mat_no: p.mat_no, part_name: p.part_name || null,
              sent_qty: p.netTotal, received_qty: actual, short_qty: shortfall, work_date: workDate, reported_by: fullName || null });
          }
        });
        shortageNote = shortCases.map(s => `${s.mat_no} ${tr("ขาด")} ${s.short_qty}`).join(', ');
      }
      // claim สถานะก่อนแล้วค่อยเขียน consume — 2 เครื่องกดพร้อมกันมีแค่คนเดียวที่ claim ได้
      // (เดิม insert consume ก่อน update = กดซ้ำ consume shortfall สองรอบ · pattern เดียวกับ confirmRound)
      const { data: claimed, error } = await supabaseDR.from('kanban_deliveries').update({
        received_at: new Date().toISOString(), received_by: fullName || 'ผลิต',
        received_status: mode, received_note: shortageNote || null,
      }).match({ work_date: workDate, line_name: round.line_name, shift: round.shift, round_no: round.round_no })
        .is('received_status', null).select('id');
      if (error) throw error;
      if (!claimed || claimed.length === 0) {
        toast.error(tr("รอบนี้ถูกบันทึกรับของโดยคนอื่นไปแล้ว — รีเฟรชให้ใหม่"));
        setReceiveModal(null);
        await loadDeliveries();
        setReceiving(false);
        return;
      }
      if (shortRows.length) {
        const { error: eShort } = await supabaseDR.from('line_stock_transactions').insert(shortRows);
        /* 🔴 QC 05/10 (กฎเขียน DB ข้อ 6) — claim แล้ว ledger ล้ม ⇒ ต้องคืน claim ไม่งั้นรอบขึ้น "รับแล้ว"
           แต่ยอดของที่ขาดไม่ถูกหัก และกดซ้ำไม่ได้อีก (ล็อก received_status ไว้แล้ว) */
        if (eShort) {
          const { data: back, error: eBack } = await supabaseDR.from('kanban_deliveries')
            .update({ received_at: null, received_by: null, received_status: null, received_note: null })
            .in('id', claimed.map(c => c.id)).eq('received_status', mode).select('id');
          const reverted = !eBack && (back?.length || 0) === claimed.length;
          throw new Error(reverted
            ? `ปรับยอดของที่ขาดไม่สำเร็จ — ยกเลิกการบันทึกรับแล้ว กดยืนยันรับอีกครั้ง: ${eShort.message}`
            : `บันทึกสถานะรับแล้ว แต่ปรับยอดของที่ขาดไม่สำเร็จ และคืนสถานะไม่ได้ — แจ้ง admin: ${eShort.message}`);
        }
      }
      if (shortCases.length) {
        const { error: eCase } = await supabaseDR.from('stock_discrepancies').insert(shortCases.map(c => ({ ...c, ref_id: String(claimed[0].id) })));
        if (eCase) toast.error(`${tr("ย้ายส่วนที่ขาดไปคลังพักแล้ว แต่เปิดเคสผลต่างไม่สำเร็จ")}: ${eCase.message} — ${tr("แจ้ง admin (ยอดยังอยู่ที่คลังพัก ไม่หาย")})`);
      }
      toast.success(mode === 'full' ? tr("✔️ ยืนยันรับครบแล้ว") : tr("⚠️ บันทึกรับไม่ครบแล้ว — ส่วนที่ขาดอยู่คลังพัก รอผลิต+สโตร์เคลียร์"));
      setReceiveModal(null);
      await loadDeliveries();
    } catch (err) { toast.error(err.message); }
    setReceiving(false);
  };

  /* ── explode เป็น demand พาร์ทย่อย + จัดสรรเข้ารอบจัดส่ง (smart scheduling) ── */
  const view = useMemo(() => {
    const sessById = Object.fromEntries(sessions.map(s => [s.id, s]));
    const groupOf = (line) => lineMap[line]?.parent_line_name || line;
    const visibleSessions = sessions.filter(s => (shiftFilter === 'all' || s.shift === shiftFilter)
      && (!scopeSet || scopeSet.has(s.line_name)));
    const visibleIds = new Set(visibleSessions.map(s => s.id));

    // columns = ไลน์·กะ ที่มี demand
    const cols = visibleSessions.map(s => ({ id: s.id, line: s.line_name, shift: s.shift, status: s.status }));

    const { startMs: dayStartMs, endMs: dayEndMs } = dayFrameMs(workDate);

    // ── รอบจัดส่งต่อ กลุ่มไลน์|กะ + หน้าต่างตัดยอด [cutoff รอบก่อนหน้า, cutoff รอบนี้) ──
    const roundsByGS = {};
    rounds.forEach(r => {
      const k = `${groupOf(r.line_name)}|${r.shift}`;
      (roundsByGS[k] = roundsByGS[k] || []).push(r);
    });
    const roundWindows = {};
    Object.values(roundsByGS).forEach(list => {
      list.sort((a, b) =>
        (timeStrToMs(workDate, a.cutoff_time || a.delivery_time) ?? dayEndMs) -
        (timeStrToMs(workDate, b.cutoff_time || b.delivery_time) ?? dayEndMs));
      let prev = dayStartMs;
      list.forEach((r, i) => {
        const cut = timeStrToMs(workDate, r.cutoff_time || r.delivery_time) ?? dayEndMs;
        roundWindows[r.id] = { startMs: prev, endMs: i === list.length - 1 ? dayEndMs : cut };
        prev = cut;
      });
    });
    // order ที่สแกนเปิดตกหน้าต่างไหน → เข้ารอบนั้น · เปิดก่อนวันงาน (carry-over) → รอบแรก · หลังรอบสุดท้าย → รอบสุดท้าย
    const roundIdForOrder = (gsKey, openedAtIso) => {
      const list = roundsByGS[gsKey];
      if (!list?.length || !openedAtIso) return null;
      let ms = new Date(openedAtIso).getTime();
      if (Number.isNaN(ms)) return null;
      if (ms < dayStartMs) ms = dayStartMs;
      for (const r of list) {
        const w = roundWindows[r.id];
        if (ms >= w.startMs && ms < w.endMs) return r.id;
      }
      return list[list.length - 1].id;
    };

    // rows: child mat_no → gross demand ต่อ col + stock ต่อไลน์ → net demand
    const rows = {};
    const noBom = new Map();
    const grossByRound = {};  // roundId → { mat_no: gross qty ที่ตกในรอบนั้น }
    const evenPool = {};      // gsKey  → { mat_no: qty } demand ไม่มีเวลาสแกน (kanban_targets) → เกลี่ยทุกรอบ
    demands.forEach(d => {
      if (!visibleIds.has(d.session_id)) return;
      const sess = sessById[d.session_id];
      const bomItems = d.product ? bomMap[d.product.id] : null;
      if (!bomItems?.length) {
        const key = d.mat_no || d.part_name;
        noBom.set(key, { name: d.part_name || d.mat_no, mat_no: d.mat_no, qty: (noBom.get(key)?.qty || 0) + d.qty });
        return;
      }
      const gsKey = sess ? `${groupOf(sess.line_name)}|${sess.shift}` : null;
      const hasRounds = !!(gsKey && roundsByGS[gsKey]?.length);
      const rid = hasRounds ? roundIdForOrder(gsKey, d.opened_at) : null;
      bomItems.forEach(b => {
        const r = rows[b.mat_no] = rows[b.mat_no] || {
          mat_no: b.mat_no, part_name: b.part_name, uom: b.uom, supplier: b.supplier,
          perCol: {}, grossTotal: 0,
          stockPerLine: {},    // line_name → stock qty_on_hand (เก็บไว้แสดง)
        };
        const need = d.qty * Number(b.qty_per_unit);
        r.perCol[d.session_id] = (r.perCol[d.session_id] || 0) + need;
        r.grossTotal += need;
        // เก็บ stock per line (สำหรับแสดงใน tooltip / column)
        if (sess) {
          const stockKey = `${sess.line_name}|${b.mat_no}`;
          // ยอดติดลบ (ตัดเกินรอรับเข้า) = ไม่มีของให้หัก · ห้ามปล่อยค่าลบไปบวกยอดที่ต้องเบิกเพิ่ม
          r.stockPerLine[sess.line_name] = Math.max(0, lineStock[stockKey] || 0);
        }
        if (rid) {
          const g = grossByRound[rid] = grossByRound[rid] || {};
          g[b.mat_no] = (g[b.mat_no] || 0) + need;
        } else if (hasRounds) {
          const g = evenPool[gsKey] = evenPool[gsKey] || {};
          g[b.mat_no] = (g[b.mat_no] || 0) + need;
        }
      });
    });

    // เกลี่ย demand ที่ไม่มีเวลาสแกนให้ทุกรอบของกะนั้นเท่า ๆ กัน (heijunka leveling — ผลรวมคงเดิม)
    Object.entries(evenPool).forEach(([gsKey, mats]) => {
      const list = roundsByGS[gsKey];
      Object.entries(mats).forEach(([mat, qty]) => {
        let acc = 0;
        list.forEach((r, i) => {
          const target = Math.round((qty * (i + 1)) / list.length);
          const give = target - acc;
          acc = target;
          if (give <= 0) return;
          const g = grossByRound[r.id] = grossByRound[r.id] || {};
          g[mat] = (g[mat] || 0) + give;
        });
      });
    });

    // คำนวณ net = gross - total stock ที่มีในทุกไลน์ที่เกี่ยวข้อง
    let rowList = Object.values(rows).map(r => {
      const totalStock = Object.values(r.stockPerLine).reduce((s, v) => s + v, 0);
      const netTotal   = Math.max(0, r.grossTotal - totalStock);
      return { ...r, totalStock, netTotal };
    }).sort((a, b) => a.mat_no.localeCompare(b.mat_no));

    // กรองตามประเภทพาร์ท (mat_no prefix) — ใช้กับมุมมองวิเคราะห์ (การ์ด/ตาราง/CSV)
    // ส่วน roundAlloc/groupDemand ไม่กรอง เพราะเป็นยอดปฏิบัติงานจริงของสโตร์ (การยืนยันส่งต้องครบทุกพาร์ท)
    if (matFilter) rowList = rowList.filter(r => matMatches(r.mat_no, matFilter));

    const totalKanban = rowList.reduce((s, r) => {
      const per = kanbanStd[r.mat_no];
      return s + (per ? Math.ceil(r.netTotal / per) : 0);
    }, 0);

    // ── NET ต่อรอบ: เรียงทุกรอบของกลุ่มตามเวลา แล้วไล่หักสต็อกในกลุ่มแบบ FIFO (รอบแรกใช้สต็อกก่อน) ──
    const allRows = Object.values(rows);
    const roundAlloc = {};
    const roundsByGroup = {};
    rounds.forEach(r => { const g = groupOf(r.line_name); (roundsByGroup[g] = roundsByGroup[g] || []).push(r); });
    Object.entries(roundsByGroup).forEach(([g, list]) => {
      list.sort((a, b) =>
        (timeStrToMs(workDate, a.delivery_time || a.cutoff_time) ?? dayEndMs) -
        (timeStrToMs(workDate, b.delivery_time || b.cutoff_time) ?? dayEndMs));
      const stockLeft = {};
      allRows.forEach(row => {
        stockLeft[row.mat_no] = Object.entries(row.stockPerLine)
          .filter(([ln]) => groupOf(ln) === g)
          .reduce((s, [, v]) => s + v, 0);
      });
      list.forEach(r => {
        const mats = grossByRound[r.id] || {};
        const parts = Object.entries(mats)
          .filter(([, qty]) => qty > 0)
          .map(([mat, qty]) => {
            const row = rows[mat];
            const used = Math.min(stockLeft[mat] || 0, qty);
            stockLeft[mat] = (stockLeft[mat] || 0) - used;
            const net = qty - used;
            const per = kanbanStd[mat];
            return {
              mat_no: mat, part_name: row?.part_name, uom: row?.uom, supplier: row?.supplier,
              qty, stockUsed: used, netTotal: net,
              cards: per && net > 0 ? Math.ceil(net / per) : 0,
            };
          })
          .sort((a, b) => a.mat_no.localeCompare(b.mat_no));
        roundAlloc[r.id] = {
          parts,
          totalKanban: parts.reduce((s, p) => s + p.cards, 0),
          netParts: parts.filter(p => p.netTotal > 0).length,
        };
      });
    });

    // ── demand ระดับกลุ่มไลน์ (รวมไลน์ลูกใต้ parent) — NET จากสต็อกภายในกลุ่มจริง ──
    const groupDemand = {};
    const colGroup = {};
    cols.forEach(c => { colGroup[c.id] = groupOf(c.line); });
    allRows.forEach(row => {
      const qtyByGroup = {};
      Object.entries(row.perCol).forEach(([cid, v]) => {
        const g = colGroup[cid];
        if (g && v > 0) qtyByGroup[g] = (qtyByGroup[g] || 0) + v;
      });
      Object.entries(qtyByGroup).forEach(([g, qty]) => {
        const stockInGroup = Object.entries(row.stockPerLine)
          .filter(([ln]) => groupOf(ln) === g).reduce((s, [, v]) => s + v, 0);
        const net = Math.max(0, qty - stockInGroup);
        const per = kanbanStd[row.mat_no];
        const cards = per && net > 0 ? Math.ceil(net / per) : 0;
        const gd = groupDemand[g] = groupDemand[g] || { parts: [], totalKanban: 0 };
        gd.parts.push({ mat_no: row.mat_no, part_name: row.part_name, uom: row.uom, qty, netTotal: net, cards });
        gd.totalKanban += cards;
      });
    });
    Object.values(groupDemand).forEach(gd => gd.parts.sort((a, b) => a.mat_no.localeCompare(b.mat_no)));

    /* ── วัตถุดิบสำหรับ forecast "ไลน์จะขาดของเมื่อไหร่" (utils/wipRunout.js) ────
       ⚠️ คำนวณ runout ที่จอ ไม่ใช่ที่นี่ — สูตรพึ่ง `nowMs` ซึ่งเดินทุกนาที
          ยัดเข้า memo ก้อนนี้ = คำนวณ demand/BOM/รอบ ใหม่ทั้งชุดทุกนาที (แพงและไม่จำเป็น)
       ⚠️ `wipByGroup[g][mat] === null` = **ไม่มีแถวสต็อกที่ไลน์ในกลุ่มนี้เลย = ไม่รู้**
          ต่างจาก 0 (มีแถวแต่ของหมดจริง) — ห้ามยุบเป็นค่าเดียวกัน */
    const groupOrders = {}, bomByMat = {}, ctByMat = {}, wipByGroup = {};
    const linesOfGroup = {};
    visibleSessions.forEach(s => {
      const g = groupOf(s.line_name);
      (linesOfGroup[g] = linesOfGroup[g] || new Set()).add(s.line_name);
    });
    demands.forEach(d => {
      if (!visibleIds.has(d.session_id)) return;
      const sess = sessById[d.session_id];
      if (!sess) return;
      const g = groupOf(sess.line_name);
      (groupOrders[g] = groupOrders[g] || []).push({
        matNo: d.mat_no, qty: d.qty, qtyOk: d.qty_ok, qtyActual: d.qty_actual,
        confirmed: !!d.confirmed, openedAt: d.opened_at,
        lineName: sess.line_name,   // ไลน์ย่อยที่เปิดใบ — ใบส่งของสโตร์ต้องลง leaf ไม่ใช่กลุ่ม (กฎหน่วยย่อยที่สุด)
      });
      if (d.product) {
        if (!(d.mat_no in bomByMat)) bomByMat[d.mat_no] = bomMap[d.product.id] || [];
        if (d.product.cycle_time_sec) ctByMat[d.mat_no] = Number(d.product.cycle_time_sec);
      }
    });
    Object.entries(linesOfGroup).forEach(([g, lns]) => {
      const w = wipByGroup[g] = {};
      Object.keys(rows).forEach(mat => {
        let sum = null;
        lns.forEach(ln => {
          const v = lineStock[`${ln}|${mat}`];
          if (v !== undefined) sum = (sum ?? 0) + (Number(v) || 0);
        });
        w[mat] = sum;                       // null = ไม่มีแถวเลย (ไม่รู้)
      });
    });

    return {
      cols, rowList, noBom: [...noBom.values()], sessById, totalKanban, roundAlloc, groupDemand,
      groupOrders, bomByMat, ctByMat, wipByGroup,
      linesOfGroup: Object.fromEntries(Object.entries(linesOfGroup).map(([g, s]) => [g, [...s]])),
    };
  }, [sessions, demands, bomMap, kanbanStd, lineStock, shiftFilter, matFilter, rounds, lineMap, workDate, scopeSet]);

  /* ⚠️ ต้อง guard null — เป็น fmt ตัวเดียวใน 14 ตัวทั้งโปรเจคที่เคยไม่ guard
     (ที่เหลือใช้ `n == null ? '—'` หรือ `Number(n || 0)` หมด)
     วันนี้ยังพังไม่ได้เพราะ pending_qty/lot_qty/qty เป็น NOT NULL ในฐานทั้ง 3 ตัว
     แต่ `null.toLocaleString()` = TypeError ทำจอขาวทั้งแท็บ 🔄 Pull จากแถวเดียว
     → guard ไว้ก่อน ถูกกว่าไปพึ่ง constraint ที่ session อื่นอาจผ่อนทีหลัง
     "ไม่รู้ ≠ 0" → คืน '—' ไม่ใช่ 0 (0 อ่านว่า "ไม่มีของ" ซึ่งคนละเรื่อง) */
  const fmt = (n) => {
    if (n == null || Number.isNaN(Number(n))) return '—';
    const v = Number(n);
    return Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 2 });
  };

  /* ── CSV export ── */
  /* แท็บที่แสดง: 📊 Heijunka Board โผล่เฉพาะเมื่อมีรอบส่ง (ไม่มีรอบ = กริดว่างทั้งจอ · audit 2026-09-07)
     badge = จำนวน "งานค้าง" ของแท็บนั้น — สโตร์จะได้รู้ว่าต้องเข้าแท็บไหนก่อนโดยไม่ต้องกดไล่ทีละอัน
     (นับเฉพาะใบที่ยังไม่จบ ให้ตรงกับตัวเลขบนแท็บย่อยข้างใน — กฎบอร์ดสโตร์ข้อ 1) */
  const viewTabs = useMemo(() => {
    const openWip  = wipRequests.filter(w => w.status !== 'delivered').length;
    const openLot  = lotRequests.filter(l => l.status !== 'done').length;
    const openRaw  = rawRequests.filter(r => r.status === 'pending').length;
    const openBuy  = purchaseRequests.filter(r => r.status !== 'received' && r.status !== 'cancelled').length;
    const badgeOf  = { unified: openWip + openLot + openRaw + openBuy, pull: openLot + openRaw };
    return Object.entries(VIEW_META)
      .filter(([k]) => !isOps || k === 'unified')   // ops (ฝังใน /line-stock) = ตู้งานอย่างเดียว · มุมมองสัญญาณอยู่ /heijunka
      .filter(([k]) => k !== 'timeline' || rounds.length > 0)
      .map(([k, m]) => ({ key: k, label: m.label, badge: badgeOf[k] ? String(badgeOf[k]) : undefined }));
  }, [wipRequests, lotRequests, rawRequests, purchaseRequests, rounds.length, isOps]);

  const viewAct = isOps && !!VIEW_META[viewMode]?.act;   // monitor = ดูอย่างเดียวทุกมุมมอง
  const exportCSV = () => {
    if (!view.rowList.length) { toast.info(tr("ไม่มีข้อมูลให้ export")); return; }
    const head = ['Mat No.', 'Part Name', 'UOM', 'Supplier', ...view.cols.map(c => `${c.line} (${c.shift})`), 'Gross', 'Stock in Line', 'Net', 'Qty/Kanban', 'Kanban'];
    const lines = view.rowList.map(r => {
      const per = kanbanStd[r.mat_no];
      return [r.mat_no, `"${r.part_name}"`, r.uom, r.supplier || '', ...view.cols.map(c => r.perCol[c.id] || 0), r.grossTotal, ...(isBackDate ? ['', '', per || '', ''] : [r.totalStock, r.netTotal, per || '', per ? Math.ceil(r.netTotal / per) : ''])].join(',');   // ดูย้อนวัน = ไม่มีสต็อก ณ วันนั้น
    });
    // CSV = เอกสาร ⇒ ชื่อไฟล์ผ่านทะเบียน /doc-forms (06/10) · ยังไม่ตั้งเลขฟอร์ม = ชื่อเดิมเป๊ะ
    downloadCsvDoc('csv_heijunka_kanban',
      `heijunka_kanban_${workDate}${shiftFilter !== 'all' ? '_' + shiftFilter : ''}${matFilter ? '_' + matFilter : ''}`,
      [head.join(','), ...lines].join('\n'));
  };

  /* 🧰 09/12 ฝังใน Store Dashboard (Hub) ⇒ หัวเพจตัวเองไม่วาด Tool Bar — ส่ง Export ขึ้นหัวเพจจริง · ปุ่ม CSV ในแถบกรองซ่อนเมื่อขึ้นแล้ว */
  const inHub = !!useContext(PageToolsContext);   // เปิดเดี่ยว = ปุ่มอยู่ที่ `tools=` ของหัวเพจเองแล้ว
  const csvHosted = usePageTools(isOps ? [] : [{ key: 'export', label: 'Export CSV', onClick: () => exportCSV() }]);
  return (
    <Page width="full" top="flush">
      {/* 🔊📦 ไซเรน "ไลน์เรียกของ" — บอร์ดนี้คือจอทำงานของสโตร์ (24/10 · คำสั่ง user)
          ดังเฉพาะใบที่ "ไลน์เรียก" และยังไม่มีใครรับทราบ · ใบที่สโตร์สร้างเองไม่ดัง (ไม่เตือนตัวเอง)
          🔴 หน้านี้ไม่มี <DowntimeSiren> ⇒ slot=0 ได้ · ถ้าวันหลังเพิ่มไซเรนอื่นในหน้านี้ ต้องแยก slot */}
      {/* 19/11 ops (Stock Management) = แถบในเนื้อหน้า ไม่ลอยทับ — วาดใน UnifiedStoreBoard ใต้แถบกรอง */}
      {!isOps && !sideTabs && <StoreCallSiren />}
      {/* ⚠️ heijunka:operate seed ตั้งแต่ 2026-07-08 = ทุก role ณ ตอนนั้น — mtn/dept_admin ที่เพิ่มทีหลังไม่มีแถว */}
      <ReadOnlyNote show={isOps && !canOperate} role={role} what={tr("สั่งงาน/จัดคิวบนบอร์ด")}
        permKey="heijunka:operate" />
      {/* Header — UI-STANDARD 2026-09-24: คำอธิบาย+ป้ายดูวันย้อนหลังอยู่ใน sub · ตัวกรองรวมเป็นแถบเดียว */}
      <PageHeader title={tr('บอร์ดคัมบัง (ทุกสโตร์) — Heijunka')} icon="🎴"
        tabs={isOps ? undefined : sideTabs && isMobile ? [...sideTabs.before, ...viewTabs, ...sideTabs.after] : viewTabs} tab={viewMode}
        onTab={(k) => (VIEW_META[k] ? setViewMode(k) : sideTabs?.onTab(k))} liftTabs={!!sideTabs}
        tools={[{ key: 'refresh', label: tr("รีเฟรช"), onClick: () => load() }, { key: 'export', label: 'Export CSV', onClick: exportCSV }]}   /* Tool Bar มาตรฐาน (27/11) */
        sub={isBackDate ? (
          <div style={{
            display: 'inline-flex', alignItems: 'center', gap: 8, padding: '4px 10px',
            borderRadius: 'var(--r-pill)', fontSize: 12, fontWeight: 700, fontFamily: 'var(--font-body)',
            background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', color: 'var(--amber)',
          }}>
            {tr("กำลังดูวันที่")} {workDate} ({tr("ไม่ใช่วันงานปัจจุบัน")})
            <span style={{ fontWeight: 600 }}>· {tr("ดูย้อนวัน: ไม่แสดงสต็อก/ต้องเบิก (NET) — ไม่มียอดสต็อก ณ วันนั้น")}</span>
            <button type="button" onClick={() => setWorkDate(liveWorkDate)} style={{
              padding: '2px 8px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 11, fontWeight: 700,
              fontFamily: 'var(--font-body)', background: 'var(--bg2-surf)', border: '1px solid var(--border)', color: 'var(--text2)',
            }}>{tr('⟳ กลับวันนี้')}</button>
          </div>
        ) : undefined} />
      {/* 📋 19/11 (mockup รับ/ส่งของที่ user เคาะ) — ops = "1 หน้า 1 งาน": แถบกรองแผน/สรุป demand/คำอธิบาย
          ไม่วาดที่นี่ · ตัวกรองที่มีผลกับคิวจริง (วันที่/กะ — รอบส่ง) ย้ายไปแถบเดียวใน UnifiedStoreBoard
          ขอบเขตไลน์/ชิปประเภท/CSV มีผลกับตาราง demand เท่านั้น ⇒ อยู่ที่ /heijunka (จอดูสัญญาณ) */}
      {!isOps && (<>
      <FilterBar>
        <LineScopeSelect lines={Object.values(lineMap)} section={scopeSec} line={scopeLine}
          onChange={(sec, ln, meta) => {
            setScopeSec(sec); setScopeLine(ln);
            setScopeSet(meta?.lines?.length ? new Set(meta.lines) : null);
          }} />
        {acctScope.unsure && (linesArr.length > 0 || !loading) && (
          <span data-tip={tr('ตัดขอบเขตของบัญชีนี้ไม่ได้ (ทะเบียนไลน์ยังไม่โหลด/ส่วนงานไม่ตรงผัง) — ค่าเริ่มต้นจึงเป็นทั้งโรงงาน')}
            style={{ fontSize: 12, fontWeight: 700, color: 'var(--amber)', background: 'var(--amber-dim)',
              border: '1px solid var(--amber-line)', borderRadius: 999, padding: '4px 10px', whiteSpace: 'nowrap' }}>
            ⚠ {tr("ตัดขอบเขตไม่ได้")}
          </span>
        )}
        <input type="date" value={workDate} onChange={e => setWorkDate(e.target.value)} />
        <Segmented value={shiftFilter} onChange={setShiftFilter} label={tr('กะ')}
          options={[{ value: 'all', label: ALL.shift }, { value: 'day', label: tr(SHIFT_LABEL.day) }, { value: 'night', label: tr(SHIFT_LABEL.night) }]} />
        <span className="sep" />
        {/* 🧰 18/11 (audit Choice overload): ชิปประเภทพาร์ท 5 ตัวพับหลัง "ตัวกรองเพิ่มเติม" — ตั้งค่าไว้ = กางเอง + ปุ่มบอกค่า */}
        <FilterMore id="hk-more-filters" defaultOpen={!!matFilter}>
        <button type="button" onClick={() => setMatFilter('')} style={{
          padding: '8px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'var(--font-body)',
          background: matFilter === '' ? 'var(--accent)' : 'var(--bg2)',
          color: matFilter === '' ? 'var(--accent-ink)' : 'var(--text2)',
          border: `1px solid ${matFilter === '' ? 'var(--accent)' : 'var(--border)'}`,
        }}>{ALL.type}</button>
        {MAT_PREFIXES.map(m => (
          <button key={m.prefix} aria-pressed={matFilter === m.prefix} onClick={() => setMatFilter(matFilter === m.prefix ? '' : m.prefix)} style={{
            padding: '8px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'var(--font-body)',
            background: matFilter === m.prefix ? `${tint(m.color, 'dim')}` : 'var(--bg2)',
            color: matFilter === m.prefix ? m.color : 'var(--text2)',
            border: `1px solid ${matFilter === m.prefix ? m.color : 'var(--border)'}`,
          }}>{tr(m.label)}</button>
        ))}
        </FilterMore>
        <span className="spacer" />
        {inHub && !csvHosted && <button onClick={exportCSV} style={{
          padding: '8px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 12, fontWeight: 700,
          background: 'var(--bg2-surf)', border: '1px solid var(--border)', color: 'var(--text)', fontFamily: 'var(--font-body)',
        }}>CSV</button>}
      </FilterBar>

      {/* Summary — แถบเดียว ไม่ใช่การ์ดใหญ่ 4 ใบ (2026-08-25: หัวหน้าสโตร์ทักว่าหัวหน้าเพจกินครึ่งจอ
          กว่าจะถึงคิวงานจริงต้องเลื่อนลงไปเยอะ — ตัวเลขชุดเดิมครบ แค่ไม่กินที่) */}
      <div style={{ ...card, padding: '9px 14px', marginBottom: 10, display: 'flex', gap: 18, flexWrap: 'wrap', alignItems: 'baseline' }}>
        {[
          { label: tr("ไลน์ที่มีแผนผลิต"), value: view.cols.length, icon: '🏭' },
          { label: tr("พาร์ทย่อยที่ต้องใช้"), value: view.rowList.length, icon: '🔩' },
          { label: 'Kanban NET', value: isBackDate ? '—' : view.totalKanban, icon: '🎴' },
        ].map(c => (
          <span key={c.label} style={{ fontSize: 12, color: 'var(--muted)', fontWeight: 700 }}>
            <Icon glyph={c.icon} size="1em" /> {tr(c.label)} <b style={{ fontSize: 17, fontFamily: 'var(--font-display)', color: 'var(--text)', marginLeft: 2 }}>{c.value}</b>
          </span>
        ))}
        {view.noBom.length > 0 && (
          <span onClick={() => setShowNoBom(v => !v)} style={{ fontSize: 12, fontWeight: 800, color: 'var(--amber)', cursor: 'pointer', marginLeft: 'auto' }}>
            {showNoBom ? '▾' : '▸'} {tr('⚠️ Product ไม่มี BOM')} <b style={{ fontSize: 17, fontFamily: 'var(--font-display)' }}>{view.noBom.length}</b>
          </span>
        )}
      </div>

      {/* No-BOM warning — พับไว้ (12 ชิป 2 แถวดันเนื้อหาลงไปฟรีๆ) แต่ตัวเลขบนแถบสรุปยังเห็นเสมอ */}
      {view.noBom.length > 0 && showNoBom && (
        <div style={{ ...card, borderColor: 'var(--amber-line)', background: 'var(--amber-dim)', marginBottom: 12, padding: '12px 16px' }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: 'var(--amber)', marginBottom: 6 }}>{tr('⚠️ มีแผนผลิตที่ยังแตกพาร์ทย่อยไม่ได้ — product เหล่านี้ยังไม่มี BOM')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {view.noBom.map(p => (
              <span key={p.mat_no || p.name} style={chip('var(--amber-dim)', 'var(--amber)')}>
                {p.name} {tr('· แผน')} {fmt(p.qty)} {tr("ชิ้น")}
              </span>
            ))}
          </div>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>{tr('→ ไปเพิ่ม BOM ที่หน้า BOM ก่อน แล้วข้อมูลจะแตกให้อัตโนมัติ')}</div>
        </div>
      )}

      </>)}

      {/* Smart Scheduling Planner */}
      {/* ในหน้า Store = แถบในเนื้อหน้า ไม่ลอยทับแท็บ (แบบเดียวกับ รับเข้า/จ่ายออก) */}
      {!isOps && sideTabs && <StoreCallSiren variant="inline" here />}
      {!isOps && (<>
      <PlannerStrip rounds={rounds} deliveries={deliveries} roundAlloc={view.roundAlloc} workDate={workDate} breakPolicies={breakPolicies} nowMs={nowMs} />
      {/* ไม่มีรอบ = แถบสถานการณ์ของโหมดส่งตามคำขอ (PlannerStrip ซ่อนตัวเอง) — งานค้างตามสถานะ + ใบที่รอนานสุด · audit 2026-09-07 */}
      {!rounds.length && <OnDemandStrip wipRequests={wipRequests} nowMs={nowMs} onGo={() => { setViewMode('unified'); setUnifiedStore('child'); }} />}

      {/* Store ต้องเห็นด้วยว่า "สั่งผลิตไปไลน์ไหน ทำได้ตามที่มอบหมายไหม" ไม่ใช่เห็นแค่ฝั่งเบิก-ส่ง
          (สรุปยอดเท่านั้น — บอร์ดตัวจริงอยู่ที่ฝ่ายผลิต กดชื่อไลน์แล้วเด้งไป ห้าม render ซ้ำที่นี่) */}
      <ProdProgressStrip workDate={workDate}
        onOpenLine={(ln) => navigate(`/management?line=${encodeURIComponent(ln)}&view=heijunka`)} />

      {/* 🧭 แท็บย้ายขึ้น PageHeader แล้ว (UI-STANDARD: ชื่อหน้า → แท็บ → แถบกรอง → เนื้อหา)
          เหลือไว้ที่นี่แค่บรรทัดบอกว่า "แท็บที่เปิดอยู่ตอบคำถามอะไร" — ป้ายแท็บสั้นเกินกว่าจะอธิบายตัวเอง */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8,
        padding: '6px 12px', borderRadius: 'var(--r-md)', background: 'var(--bg2-surf)', border: '1px solid var(--border)',
      }}>
        <span style={{
          fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 'var(--r-pill)', whiteSpace: 'nowrap',
          background: viewAct ? 'var(--green-dim)' : 'var(--bg3)',
          color: viewAct ? 'var(--green)' : 'var(--muted)',
        }}>{viewAct ? <><Icon glyph="🖐" size="1em" /> {tr('กดทำงานได้')}</> : <><Icon glyph="👁️" size="1em" /> {tr('ดูอย่างเดียว')}</>}</span>
        <span style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 600 }}>
          {isOps ? tr(VIEW_META[viewMode]?.purpose) : (tr(VIEW_META[viewMode]?.monitor) || tr(VIEW_META[viewMode]?.purpose))}
        </span>
        {/* 👁 04/11 — /heijunka ดูสัญญาณอย่างเดียว · บอกทางไปจอทำรายการทุกมุมมอง */}
        {!isOps && (
          <span style={{ fontSize: 12, color: 'var(--text2)' }}>
            → {tr("ทำรายการที่")} <Link to="/line-stock?tab=out" style={{ color: 'var(--accent)', fontWeight: 700 }}>{<><Icon glyph="📤" size="1em" /> {tr('จ่ายออก')}</>}</Link> · <Link to="/line-stock?tab=in" style={{ color: 'var(--accent)', fontWeight: 700 }}>{<><Icon glyph="📥" size="1em" /> {tr('รับเข้า')}</>}</Link>
          </span>
        )}
        {viewMode === 'demand' && (
          <span style={{ marginLeft: 'auto' }}>
            <Segmented value={demandFmt} onChange={setDemandFmt} label={tr('รูปแบบการแสดงผล')}
              options={[{ value: 'cards', label: tr("การ์ด") }, { value: 'table', label: tr("ตาราง") }]} />
          </span>
        )}
      </div>
      </>)}

      {!loading && dlvErr && (
        <div style={{ marginBottom: 10 }}>
          <EmptyState kind="error" error={`${tr('รอบส่งที่โหลดไม่ได้')} — ${dlvErr}`} onRetry={loadDeliveries} />
        </div>
      )}
      {!loading && pullErr && (
        <div style={{ marginBottom: 10 }}>
          <EmptyState kind="error" error={`${tr('คิวที่โหลดไม่ได้ (จอแสดงข้อมูลรอบก่อน/ว่าง)')} — ${pullErr}`} onRetry={loadPull} />
        </div>
      )}
      {/* Demand board — ops ไม่มีกรอบการ์ดครอบ (ตู้งานมีหัวแท็บย่อย/แถบกรอง/ตารางของตัวเอง) */}
      <div style={isOps ? undefined : { ...card, padding: 0, overflow: 'hidden' }}>
        {loading ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด...')}</div>
        ) : viewMode === 'unified' ? (
          <UnifiedStoreBoard
            store={unifiedStore} setStore={setUnifiedStore} opsStores={opsStores} readOnly={!isOps} focus={storeFocus}
            direction={direction} storeUnit={storeUnit} areaOf={(ln) => slocCodeOfLine(slocs, linesArr, ln)} homeOf={(mat) => homeSlocOf(homeSloc.map, mat)}
            rounds={rounds} deliveries={deliveries} view={view}
            onConfirm={confirmRound} confirming={confirming} onReceive={openReceive}
            lotRequests={lotRequests} rawRequests={rawRequests} rackRequests={rackRequests} pkgRequests={pkgRequests} wipRequests={wipRequests} purchaseRequests={purchaseRequests} purchaseErr={purchaseErr} pullFail={pullFail} setBulkBuy={setBulkBuy}
            busy={pullBusy} onAdvanceLot={advanceLot} onIssueRaw={issueRaw} onCancelRaw={cancelRaw} onAdvanceWip={advanceWip} onCancelWip={cancelWip} onAdvancePurchase={advancePurchase}
            lotMats={lotMats}
            inflowRules={inflowRules}
            accumulator={accumulator} lotSizeMap={lotSizeMap}
            leadFilters={isOps && direction === 'out' ? (<>
              <input type="date" value={workDate} onChange={e => setWorkDate(e.target.value)} aria-label={tr('วันที่ (รอบส่ง)')} />
              <Segmented value={shiftFilter} onChange={setShiftFilter} label={tr('กะ')}
                options={[{ value: 'all', label: ALL.shift }, { value: 'day', label: tr(SHIFT_LABEL.day) }, { value: 'night', label: tr(SHIFT_LABEL.night) }]} />
            </>) : null}
            leadNote={isOps && direction === 'out' && isBackDate ? (
              <button type="button" onClick={() => setWorkDate(liveWorkDate)} data-tip={`${tr('กำลังดูวันที่ไม่ใช่วันงานปัจจุบัน')} · ${tr("ดูย้อนวัน: ไม่แสดงสต็อก/ต้องเบิก (NET) — ไม่มียอดสต็อก ณ วันนั้น")}`}
                style={{ fontSize: 12, fontWeight: 700, color: 'var(--amber)', background: 'var(--amber-dim)', border: '1px solid var(--amber-line)',
                  borderRadius: 999, padding: '4px 10px', cursor: 'pointer', whiteSpace: 'nowrap' }}>
                ⚠ {tr("ดูวันที่")} {workDate} · {tr("ไม่แสดงสต็อก")} · ⟳ {tr("กลับวันนี้")}
              </button>
            ) : null}
            onUnitCounts={onUnitCounts}
            kpiSlot={isOps && direction === 'out' ? (<>
              <PlannerStrip rounds={rounds} deliveries={deliveries} roundAlloc={view.roundAlloc} workDate={workDate} breakPolicies={breakPolicies} nowMs={nowMs} />
              {/* ตาราง Step (จอคอม · ทุกประเภท) บอกจำนวนต่อขั้นและใบที่รอนานสุดอยู่แล้ว ⇒ ไม่วาดตัวเลขชุดเดิมซ้ำ */}
              {!rounds.length && (isMobile || unifiedStore !== 'all') && <OnDemandStrip wipRequests={wipRequests} nowMs={nowMs} onGo={() => setUnifiedStore(homeCabinet('child'))} />}
              <ProdProgressStrip workDate={workDate}
                onOpenLine={(ln) => navigate(`/management?line=${encodeURIComponent(ln)}&view=heijunka`)} />
            </>) : null}
            purpose={isOps ? tr(VIEW_META.unified?.purpose) : null}
            fmt={fmt} workDate={workDate} nowMs={nowMs} canOperate={canOperate} imgOf={imgOf}
          />
        ) : viewMode === 'chart' ? (
          /* ฝาแฝดของ Shipping Time Chart แต่เป็นขาสโตร์ → ไลน์ (user 2026-08-26) */
          <StoreTimeChart
            rounds={rounds} deliveries={deliveries} view={view}
            storeStock={storeStock} kanbanStd={kanbanStd} lineMap={lineMap}
            workDate={workDate} breakPolicies={breakPolicies} nowMs={nowMs} fmt={fmt}
            canOperate={canOperate} onConfirm={confirmRound} confirming={confirming} onReceive={openReceive}
            onOpenLine={(ln) => navigate(`/management?line=${encodeURIComponent(ln)}&view=heijunka`)}
            openRequests={wipRequests} onCreateRequests={createStoreRequests} focusPick={focusPick}
            slocs={slocs} lines={linesArr}
          />
        ) : viewMode === 'board' ? (
          <StoreBoardView
            rounds={rounds} deliveries={deliveries} view={view}
            kanbanStd={kanbanStd} onConfirm={confirmRound} confirming={confirming}
            onReceive={openReceive} fmt={fmt} lineMap={lineMap} workDate={workDate} nowMs={nowMs} canOperate={canOperate}
            wipRequests={wipRequests} onGoChart={goPickParts} onGoQueue={() => { setViewMode('unified'); setUnifiedStore('child'); }}
          />
        ) : viewMode === 'timeline' ? (
          <DeliveryTimelineBoard
            rounds={rounds} deliveries={deliveries} view={view} kanbanStd={kanbanStd} fmt={fmt} lineMap={lineMap}
            workDate={workDate} breakPolicies={breakPolicies} nowMs={nowMs}
          />
        ) : viewMode === 'cards' ? (
          /* 🎴 ตู้ e-Kanban — แผงของตัวเอง ไม่พึ่ง state ของบอร์ดเดิม (คนละข้อมูล คนละงาน) */
          <KanbanCabinet role={role} />
        ) : viewMode === 'pull' ? (
          <PullBoard
            lotRequests={lotRequests} rawRequests={rawRequests} accumulator={accumulator}
            lotSizeMap={lotSizeMap} releaseDue={releaseDue} busy={pullBusy} onAdvanceLot={advanceLot} onIssueRaw={issueRaw}
            onReorder={reorderLot} fmt={fmt} canOperate={canOperate}
          />
        ) : view.cols.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ไม่มีกะ/แผนผลิตในวันที่')} {workDate}</div>
        ) : view.rowList.length === 0 ? (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
            {tr("ยังไม่มี demand พาร์ทย่อย — ตรวจว่าไลน์เปิด order แล้ว และ product มี")} BOM
          </div>
        ) : demandFmt === 'cards' ? (
          <KanbanCardGrid rowList={view.rowList} kanbanStd={kanbanStd} fmt={fmt} imgOf={imgOf} hideStock={isBackDate} />
        ) : (
          <div className="table-sticky" style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', minWidth: 700 }}>
              <thead>
                <tr style={{ background: 'var(--core-head)' }}>
                  <th style={{ padding: '9px 12px', fontSize: 12, fontWeight: 700, color: 'var(--text)', textAlign: 'left', position: 'sticky', top: 0, left: 0, background: 'var(--core-head)', zIndex: 3, boxShadow: 'inset 0 -1px 0 var(--core-head-line), inset -1px 0 0 var(--core-grid)' }}>{tr('พาร์ทย่อย')}</th>
                  {view.cols.map(c => (
                    <th key={c.id} style={{ padding: '9px 12px', fontSize: 12, fontWeight: 700, color: 'var(--text)', textAlign: 'center', whiteSpace: 'nowrap', position: 'sticky', top: 0, background: 'var(--core-head)', zIndex: 2, boxShadow: 'inset 0 -1px 0 var(--core-head-line), inset -1px 0 0 var(--core-grid)' }}>
                      {c.line}<br />
                      <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>{SHIFT_LABEL[c.shift] || c.shift}</span>
                    </th>
                  ))}
                  <th style={{ padding: '9px 12px', fontSize: 12, fontWeight: 700, color: 'var(--text)', textAlign: 'right', position: 'sticky', top: 0, background: 'var(--core-head)', zIndex: 2, boxShadow: 'inset 0 -1px 0 var(--core-head-line), inset -1px 0 0 var(--core-grid)' }}>Gross</th>
                  <th style={{ padding: '9px 12px', fontSize: 12, fontWeight: 700, color: 'var(--green)', textAlign: 'right', position: 'sticky', top: 0, background: 'var(--core-head)', zIndex: 2, boxShadow: 'inset 0 -1px 0 var(--core-head-line), inset -1px 0 0 var(--core-grid)' }}>Stock</th>
                  <th style={{ padding: '9px 12px', fontSize: 12, fontWeight: 700, color: 'var(--accent)', textAlign: 'right', position: 'sticky', top: 0, background: 'var(--core-head)', zIndex: 2, boxShadow: 'inset 0 -1px 0 var(--core-head-line), inset -1px 0 0 var(--core-grid)' }}>NET</th>
                  <th style={{ padding: '9px 12px', fontSize: 12, fontWeight: 700, color: 'var(--amber)', textAlign: 'right', position: 'sticky', top: 0, background: 'var(--core-head)', zIndex: 2, boxShadow: 'inset 0 -1px 0 var(--core-head-line)' }}>KANBAN</th>
                </tr>
              </thead>
              <tbody>
                {view.rowList.map(r => {
                  const per = kanbanStd[r.mat_no];
                  const stockCovered = !isBackDate && r.netTotal === 0;   // ดูย้อนวัน = ไม่ตัดสิน "พอ" จากสต็อกวันนี้
                  return (
                    <tr key={r.mat_no} style={{ opacity: stockCovered ? 0.55 : 1 }}>
                      <td style={{ padding: '8px 12px', borderTop: '1px solid var(--border)', position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1, boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <PartThumb url={imgOf(r.mat_no)} alt={`${r.part_name || ''} MAT ${r.mat_no}`} size={34} radius={6} />
                          <div style={{ minWidth: 0 }}>
                            <MatLabel mat={r.mat_no} name={r.part_name} />
                            {r.supplier && <div style={{ fontSize: 11, color: 'var(--muted)' }}>{r.supplier}</div>}
                            {stockCovered && <div style={{ fontSize: 11, color: 'var(--green)', fontWeight: 700 }}>{tr('✓ stock พอ')}</div>}
                          </div>
                        </div>
                      </td>
                      {view.cols.map(c => (
                        <td key={c.id} style={{ padding: '8px 12px', borderTop: '1px solid var(--border)', textAlign: 'center', fontSize: 13, fontVariantNumeric: 'tabular-nums', boxShadow: 'inset -1px 0 0 var(--core-grid)', color: r.perCol[c.id] ? 'var(--text)' : 'var(--muted)', fontWeight: r.perCol[c.id] ? 700 : 400 }}>
                          {r.perCol[c.id] ? fmt(r.perCol[c.id]) : '—'}
                        </td>
                      ))}
                      <td style={{ padding: '8px 12px', borderTop: '1px solid var(--border)', textAlign: 'right', fontSize: 13, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums', boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>
                        {fmt(r.grossTotal)}
                      </td>
                      <td style={{ padding: '8px 12px', borderTop: '1px solid var(--border)', textAlign: 'right', fontSize: 13, fontWeight: 700, color: 'var(--green)', fontVariantNumeric: 'tabular-nums', boxShadow: 'inset -1px 0 0 var(--core-grid)' }}>
                        {!isBackDate && r.totalStock > 0 ? fmt(r.totalStock) : '—'}
                      </td>
                      <td style={{ padding: '8px 12px', borderTop: '1px solid var(--border)', textAlign: 'right', fontSize: 15, fontWeight: 900, fontVariantNumeric: 'tabular-nums', boxShadow: 'inset -1px 0 0 var(--core-grid)', color: stockCovered ? 'var(--green)' : 'var(--accent)' }}>
                        {isBackDate ? '—' : stockCovered ? tr("✓ พอ") : fmt(r.netTotal)} <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 600 }}>{r.uom}</span>
                      </td>
                      <td style={{ padding: '8px 12px', borderTop: '1px solid var(--border)', textAlign: 'right' }}>
                        {isBackDate ? <span style={{ fontSize: 11, color: 'var(--muted)' }}>—</span>
                          : stockCovered
                          ? <span style={chip('var(--green-dim)', 'var(--green)')}>{tr('ไม่ต้องเบิก')}</span>
                          : per
                            ? <span style={chip('var(--amber-dim)', 'var(--amber)')}>{Math.ceil(r.netTotal / per)} {tr('ใบ ×')} {per}</span>
                            : <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ไม่มี std')}</span>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Delivery Rounds Panel — only for cards/table view, board has it built-in */}
      {(viewMode === 'chart' || viewMode === 'timeline' || viewMode === 'demand') && (
        <DeliveryRoundsPanel rounds={rounds} deliveries={deliveries} onConfirm={confirmRound} confirming={confirming}
          onReceive={openReceive} roundAlloc={view.roundAlloc} workDate={workDate} nowMs={nowMs} canOperate={canOperate} tripsFor={tripsFor} />
      )}

      {receiveModal && (
        <ReceiveModal
          round={receiveModal.round} parts={receiveModal.parts} mode={receiveModal.mode}
          fmt={fmt} saving={receiving}
          onCancel={() => setReceiveModal(null)}
          onSubmit={submitReceive}
        />
      )}

      {/* 📍 เฟส 4 ลูปสโตร์ — ใบจากไลน์ต้องสแกน QR จุดส่งก่อนมาร์ก delivered (docs/STORE-PULL-LOOP-DESIGN.md §4.5/4.6) */}
      {/* 🔍 ขั้น 5 — สแกนยืนยันพาร์ท+จำนวน ก่อน "กำลังเตรียม" + ตัดสต็อก (Smart Withdraw Kanban 2026-09-07) */}
      {pickModal && (
        <PickScanModal
          request={pickModal} canOverride={canOverride} fullName={fullName}
          busy={pullBusy === pickModal.id}
          onLogEvent={(evt) => logScanBlock(pickModal, evt, 'pick')}
          onConfirm={(payload, event) => (pickModal.__kind === 'raw'
            ? issueRaw(pickModal, { payload, event })
            : advanceWip(pickModal, { payload: { ...payload, picked_at: new Date().toISOString(), picked_by_name: fullName || 'สโตร์' }, event }))}
          onClose={() => setPickModal(null)}
        />
      )}

      {deliverModal && (
        <DeliverScanModal
          request={deliverModal} points={deliveryPoints} canOverride={canOverride} fullName={fullName}
          busy={pullBusy === deliverModal.id}
          onLogEvent={(evt) => logScanBlock(deliverModal, evt)}
          onConfirm={(payload, event) => (deliverModal.__kind === 'raw' ? issueRaw(deliverModal, { payload, event }) : advanceWip(deliverModal, { payload, event }))}
          onClose={() => setDeliverModal(null)}
        />
      )}

      {/* 🛒 เลื่อนสถานะรวมทั้งพาร์ท — คิวจัดซื้อออกใบละล็อต (384 ใบ/พาร์ท กดทีละใบไม่ไหว) */}
      {bulkBuy && (
        <PurchaseBulkModal
          group={bulkBuy.g} next={bulkBuy.next} nextLabel={bulkBuy.label} count={!!bulkBuy.count}
          fullName={fullName} workDate={workDate}
          okToOperate={line => okToOperate(line, 'ใบขอซื้อของไลน์นี้', { store: true })}
          onClose={() => setBulkBuy(null)}
          onDone={async () => { await loadPull(); await load(); }}
        />
      )}
    </Page>
  );
}

/* ─── Receive Modal — ฝ่ายผลิตยืนยันรับของจาก Store ──────────────────────── */
function ReceiveModal({ round, parts, mode, fmt, saving, onCancel, onSubmit }) {
  const netParts = parts.filter(p => p.netTotal > 0);
  const [actual, setActual] = useState(() => Object.fromEntries(netParts.map(p => [p.mat_no, p.netTotal])));

  return (
    <Modal title={mode === 'full' ? tr("✔️ ยืนยันรับของครบ") : tr("⚠️ บันทึกรับของไม่ครบ")} width={560} busy={!!(saving)} onClose={onCancel}
      footer={<><button type="button" className="pg-btn" onClick={onCancel}>{tr('ยกเลิก')}</button>
          <BusyButton variant="primary" onClick={() => onSubmit(actual)} busy={saving}>
            {mode === 'full' ? tr('ยืนยันรับครบ') : tr('บันทึกรับไม่ครบ')}
          </BusyButton></>}>
        <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 16 }}>{round.line_name} {tr('· รอบ')} {round.round_no}</div>

        {mode === 'full' ? (
          <div style={{ fontSize: 13, color: 'var(--text2)' }}>
            {tr("ยืนยันว่าได้รับพาร์ททั้งหมด")} {netParts.length} {tr("รายการ ตามจำนวนที่ Store แจ้งครบถูกต้อง")}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr("กรอกจำนวนที่ได้รับจริงต่อพาร์ท (ค่าเริ่มต้น = จำนวนที่ Store แจ้งส่ง")})</div>
            {netParts.map(p => (
              <div key={p.mat_no} style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ flex: 1, overflow: 'hidden' }}>
                  <MatLabel mat={p.mat_no} name={p.part_name} />
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('แจ้งส่ง')} {fmt(p.netTotal)} {p.uom}</div>
                </div>
                <input type="number" min="0" step="any"
                  value={actual[p.mat_no]}
                  onChange={e => setActual(a => ({ ...a, [p.mat_no]: e.target.value === '' ? '' : parseFloat(e.target.value) }))}
                  style={{ width: 90, padding: '6px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg2-surf)', color: 'var(--text)', fontSize: 13, fontWeight: 700, textAlign: 'center' }}
                />
              </div>
            ))}
          </div>
        )}


      </Modal>
  );
}
