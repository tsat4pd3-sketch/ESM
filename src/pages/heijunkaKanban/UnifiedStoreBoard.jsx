/* 📦 UnifiedStoreBoard ของหน้า /heijunka (แยกจาก `src/pages/HeijunkaKanban.jsx` · refactor แตกไฟล์ใหญ่ 2026-12-04)
   ย้ายข้อความมาตรงตัว ไม่ได้แก้ตรรกะ · ตัวช่วยร่วมอยู่ `./shared.jsx` · หน้าหลัก + สลับมุมมองอยู่ที่ไฟล์เดิม */
import { useState, useCallback, useEffect, useMemo } from 'react';
import { isCoilUom } from '../../utils/coilUom';
import { urlPick, urlBool } from '../../utils/urlInit';
import { Link } from 'react-router-dom';
import { supabaseDR } from '../../supabaseClient';
import useIsMobile from '../../utils/useIsMobile';
import { getRoundStatus } from '../../utils/deliveryRounds';
import { matMatches } from '../../utils/matPrefix';
import StoreCallSiren from '../../components/StoreCallSiren';
import OpenOrderDemandPanel from '../../components/OpenOrderDemandPanel';
import { storeOfMat, WIP_STORES } from '../../utils/storeOps';
import StockReceiptQueue from '../../components/StockReceiptQueue';
import LineIssueGapQueue from '../../components/LineIssueGapQueue';   // 🧾 แท็บย่อยของส่งของเข้าไลน์ (24/11)   // 📥 ขาเข้า: รอรับเข้า (05/11)
import PlatingBoard from '../../components/PlatingBoard';
import { reqSourceMeta, DELIVER_GATES, PICK_GATES, unreceivedAge } from '../../utils/replenishGate';
import { openDemandMatsByLine } from '../../lib/lineDemandSync';
import { lotOrphanRisk } from '../../utils/stockReceipts';
import PageHeader from '../../components/PageHeader';
import FilterBar from '../../components/FilterBar';
import Segmented from '../../components/Segmented';
import SearchInput from '../../components/SearchInput';
import { useToolBarHosted } from '../../components/Page';   // 🧰 09/12 หน้ามี 🔍 ขวาบน ⇒ ช่องค้นหาของบอร์ดซ่อน
import { useLiveBoard } from '../../utils/useLiveBoard';
import InfoMore from '../../components/InfoMore';
import { storeBtn } from '../../utils/storeUi';
import StatusZones from '../../components/StatusZones';
import RawForecastSection from '../../components/RawForecastSection';   // ⏳ Store Raw: ตัวสะสม → ใบเบิกที่จะเกิด (09/12)
import { tr } from '../../utils/i18n';
import { CardsOrRows, LOT_STATUS, LOT_ZONES, PURCHASE_FILTERS, PURCHASE_STATUS, PUR_ZONES, QueueCard, RACK_STATUS, RAW_ZONES, STORE_TABS, WIP_STATUS, WIP_ZONES, isDoneRow, matchQ } from './shared';
import { fmtDateTime } from '../../utils/dateFormat';
import { rawStage, rawStoreOpen } from '../../utils/rawWithdrawStage';
import Icon from '../../components/Icon';
import EmptyState from '../../components/EmptyState';
import BusyButton from '../../components/BusyButton';
import Modal from '../../components/Modal';
import useRowPick from '../../components/RowPick';
import { usePageTools } from '../../components/Page';
import StoreStepTable from '../../components/StoreStepTable';
import SlipSteps from '../../components/SlipSteps';
import FilterMore from '../../components/FilterMore';
import { STORE_UNIT_KEYS } from '../../utils/storeUnits';
import useOpenSlipExtras from '../../utils/useOpenSlipExtras';
import { SLIP_KIND, SLIP_STEPS, STEP_COLS, bySlipOrder, inSlips, inUnit, outSlips, roundRows, slipOpen, stepAt } from '../../utils/storeSlips';

/** ใบที่มีจอทำรายการของตัวเอง (นับรับเป็นกอง · รับกลับจากชุบ) ⇒ เปิดใบ = ไปหน้าย่อยนั้น */
const SLIP_HOME = { receipt: 'receipts', plating: 'plating', plating_in: 'plating_in' };

export function UnifiedStoreBoard({ store, setStore, opsStores = null, readOnly = false, focus = null, direction = null, storeUnit = '', areaOf = () => null, homeOf = () => null, rounds, deliveries, view, onConfirm, confirming, onReceive, imgOf,
  /* pullFail = คิวที่โหลดล้มรอบล่าสุด (HeijunkaKanban) · ลิสต์ยังว่าง ⇒ เขียน "อ่านไม่ได้" ไม่ใช่ "ยังไม่มีใบ" (UI §6.55) · มีของรอบก่อน = โชว์ของเดิม + แถบแดงบนหน้า */
  lotRequests, rawRequests, rackRequests, pkgRequests, wipRequests, purchaseRequests, purchaseErr, pullFail = {}, busy, onAdvanceLot, onIssueRaw, onCancelRaw = null, onAdvanceWip, onCancelWip, onAdvancePurchase, setBulkBuy, fmt, workDate, nowMs, canOperate, lotMats = null, inflowRules = null, accumulator = null, lotSizeMap = null,
  leadFilters = null, leadNote = null, onUnitCounts = null, kpiSlot = null, purpose = null }) {

  const { roundAlloc } = view;
  /* 📋 19/11 (mockup รับ/ส่งของที่ user เคาะ) — ฝังใน Stock Management (`direction`) = หน้าตา "1 หน้า 1 งาน":
     แท็บย่อยจริง (ตัวเลขค้างบนแท็บ) → แถบกรองเดียว → แถบไลน์เรียกของ → ตัวเลขสรุป → ตาราง 1 แถว = 1 ใบ
     /heijunka (ไม่มี direction) = หน้าตาเดิมเป๊ะ · มือถือ = การ์ดเหมือนเดิม (แถวกว้างอ่านไม่ได้บนจอแคบ) */
  const pro = !!direction;
  const searchHosted = useToolBarHosted();
  const isMobileBoard = useIsMobile();
  const zl = pro && !isMobileBoard ? 'table' : 'cards';
  /* ตัวเลขบนแท็บ "รอรับเข้า" — คิวโหลดในคอมโพเนนต์ของมันเองซึ่ง mount เฉพาะตอนเปิดแท็บ
     ⇒ นับหัว (head) แยก · อ่านไม่ได้ = ไม่ขึ้นตัวเลข (ไม่รู้ ≠ 0) */
  const wantReceiptCount = !!opsStores?.includes('receipts');
  const [receiptCount, setReceiptCount] = useState(null);
  const loadReceiptCount = useCallback(async () => {
    if (!wantReceiptCount) return;
    const { count, error } = await supabaseDR.from('stock_receipts').select('id', { count: 'exact', head: true }).eq('status', 'pending');
    setReceiptCount(error ? null : count);
  }, [wantReceiptCount]);
  useLiveBoard(loadReceiptCount, { tables: ['stock_receipts'], topic: 'stock-receipts-count', enabled: wantReceiptCount });
  /* 🧾 แท็บ "ไลน์ใช้แล้ว ยังไม่ลงจ่าย" — นับจากวิวเดียวกับคิว (v_line_issue_gaps) · อ่านไม่ได้ = ไม่ขึ้นเลข (ไม่รู้ ≠ 0) */
  const wantGapCount = !!opsStores?.includes('gap');
  const [gapCount, setGapCount] = useState(null);   // { n, overdue } | null
  const loadGapCount = useCallback(async () => {
    if (!wantGapCount) return;
    const { data, error } = await supabaseDR.from('v_line_issue_gaps').select('overdue').limit(1000);
    setGapCount(error ? null : { n: (data || []).length, overdue: (data || []).filter(r => r.overdue).length });
  }, [wantGapCount]);
  useLiveBoard(loadGapCount, { tables: ['line_stock_transactions'], topic: 'line-issue-gaps-count', enabled: wantGapCount });
  const [buyFilter, setBuyFilter] = useState(() => urlPick('buy', ['3', '5'], ''));   // '' | '3' | '5' · ?buy= (จอวนหน้า)
  const [lotDiff, setLotDiff] = useState(null);   // { id, qty, reason } — การ์ดใบล็อตที่กำลังกรอก "ยอดไม่ตรง" (08/12)
  const [q, setQ] = useState(() => focus?.q || '');   // ค้นหา: รหัส / ชื่อ / ไลน์ปลายทาง
  /* 🧾 05/11 (คำสั่ง user ข้อ B) — ใบเบิกจากใบผลิต (`line_order`) ที่ยังรอหยิบ แต่ไลน์ไม่มีใบผลิตเปิดอยู่ที่ใช้พาร์ทนั้นแล้ว
     (ใบผลิตต้นทางปิด/ยกเลิก) ⇒ เตือนบนการ์ด + ให้คนกดยกเลิกเอง · **ระบบไม่ยกเลิก/ลดยอดเอง**
     คิดใหม่เฉพาะเมื่อชุดใบรอหยิบเปลี่ยน (คีย์ string — กฎ DB ข้อ 9) · อ่านไม่ได้ = ไม่เตือน (ไม่รู้ ≠ ไม่มี) */
  const orderReqKey = wipRequests.filter(w => w.source === 'line_order' && w.status === 'pending')
    .map(w => `${w.id}|${w.line_name}|${w.mat_no}`).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0)).join(',');
  const [demandByLine, setDemandByLine] = useState(() => new Map());
  useEffect(() => {
    if (!orderReqKey) { setDemandByLine(new Map()); return undefined; }
    let alive = true;
    const lines = [...new Set(orderReqKey.split(',').map(x => x.split('|')[1]))];
    openDemandMatsByLine(lines).then(m => { if (alive) setDemandByLine(m); }).catch(() => { if (alive) setDemandByLine(new Map()); });
    return () => { alive = false; };
  }, [orderReqKey]);
  const orphanOrderReq = (w) => {
    if (w.source !== 'line_order' || w.status !== 'pending') return false;
    const set = demandByLine.get(String(w.line_name || '').trim());
    return !!set && !set.has(String(w.mat_no || '').trim());
  };
  useEffect(() => { if (focus?.at) setQ(focus.q || ''); }, [focus?.at, focus?.q]);   // 🔍 กดจากแถบไลน์เรียกของ
  /* 🗺️ 05/11 (คำสั่ง user) — กรองพื้นที่: ขาออก = ปลายทาง (พื้นที่ผลิต) · ขาเข้า = ต้นทาง (พื้นที่ผลิต)
     ฝั่งสโตร์มีคลังเดียวตอนนี้ (STORE → พื้นที่ของมัน) โชว์เป็นป้ายตายตัว · พื้นที่ = รหัส SAP ที่ผูกไลน์ไว้ (slocCodeOfLine) · ไม่ผูก = '—' */
  const [areaSel, setAreaSel] = useState('');
  const areaKey = (line) => areaOf(line) || '—';
  const areaOk = (line) => !direction || !areaSel || areaKey(line) === areaSel;
  /* 🏠 05/11 (คำสั่ง user) — ฝั่งสโตร์ = "ที่จัดเก็บหลัก" ของพาร์ท (parts_master.home_sloc) ไม่ใช่การผูกไลน์
     ยังไม่ตั้ง = '—' (ห้ามเดาจากเลข MAT) */
  const [storeSel, setStoreSel] = useState('');
  const storeKey = (mat) => homeOf(mat) || '—';
  const storeOk = (mat) => !direction || !storeSel || storeKey(mat) === storeSel;
  const [showDone, setShowDone] = useState(() => urlBool('sdone', false));  // ?sdone= · default = เฉพาะงานค้าง (ให้ตรงกับตัวเลขบนแท็บ)
  const confirmedSet = useMemo(() => { const s = new Set(); deliveries.forEach(d => s.add(`${d.line_name}|${d.shift}|${d.round_no}`)); return s; }, [deliveries]);
  const receivedMap  = useMemo(() => { const m = {}; deliveries.forEach(d => { m[`${d.line_name}|${d.shift}|${d.round_no}`] = d; }); return m; }, [deliveries]);

  // แท็บจัดซื้อนับ "พาร์ทที่ต้องสั่ง" ไม่ใช่จำนวนใบ (2,211 ใบ = ~25 พาร์ท — เลขใบไม่ใช่ปริมาณงานจริง)
  const openPurchases = purchaseRequests.filter(p => p.status !== 'received' && p.status !== 'cancelled');
  const counts = {
    fg: rounds.filter(r => !confirmedSet.has(`${r.line_name}|${r.shift}|${r.round_no}`)).length,
    child: lotRequests.filter(l => l.status !== 'done').length,
    purchase: openPurchases.length,
    raw: rawRequests.filter(rawStoreOpen).length,   // 08/12 — รอหยิบ + กำลังเตรียม (เหมือนใบเบิก-ส่งเข้าไลน์)
    rack: rackRequests.filter(r => r.status !== 'received').length + pkgRequests.filter(p => p.status !== 'issued').length,
  };
  /* 08/12 (คำสั่ง user): แท็บ "ใบล็อตผลิต Semi Part" ไม่โชว์ใบ "รอปล่อยเข้าไลน์" — ลูปปล่อยงานเดินปกติอยู่แล้ว
     ⇒ ตัวนับแท็บนับเฉพาะ "อยู่ที่ไลน์ผลิต" (งานที่สโตร์ต้องรับเข้า) */
  counts.lots = lotRequests.filter(l => l.status === 'producing').length;
  const lotsPendingN = lotRequests.filter(l => l.status === 'pending').length;
  if (direction === 'out') counts.child = 0;   // ขาออก: ตู้ Semi Part นับเฉพาะใบเบิก-ส่งเข้าไลน์
  // ใบเบิก-ส่งเข้าไลน์ที่ยังไม่ส่ง นับเข้าตู้ตามเลขพาร์ท
  wipRequests.filter(w => w.status !== 'delivered').forEach(w => { const k = storeOfMat(w.mat_no); counts[k] = (counts[k] || 0) + 1; });

  /* ตัวกรองกลาง — ใช้ทุกแท็บให้เหมือนกัน แล้วรายงานว่าซ่อนอะไรไปบ้าง (ห้ามหายเงียบ)
     ⚠️ ตัวนับต้องแยกต่อแท็บ — นับรวมทุกแท็บแล้วแถบ "ซ่อนอยู่" จะบอกเลขของแท็บอื่นปนมา */
  const tally = { fg: { done: 0, search: 0 }, child: { done: 0, search: 0 }, lots: { done: 0, search: 0 }, raw: { done: 0, search: 0 }, rack: { done: 0, search: 0 }, ext: { done: 0, search: 0 }, other: { done: 0, search: 0 } };
  const sift = (rows, kind, tab, ...fieldsOf) => rows.filter(r => {
    if (!showDone && isDoneRow[kind]?.(r)) { tally[tab].done++; return false; }
    if (!matchQ(q, ...fieldsOf.map(f => f(r)))) { tally[tab].search++; return false; }
    return true;
  });

  const vLots  = sift(lotRequests, 'child', store === 'lots' ? 'lots' : 'child', r => r.child_mat_no, r => r.part_name, r => r.source_line).filter(r => areaOk(r.source_line, 'src') && storeOk(r.child_mat_no));
  const vLotsIn = vLots.filter(r => r.status !== 'pending');   // แท็บ "ใบล็อตผลิต Semi Part" — ไม่โชว์รอปล่อยเข้าไลน์ (08/12)
  const vRaws  = sift(rawRequests, 'raw',   'raw',   r => r.raw_mat_no,   r => r.part_name)
    .filter(r => areaOk(lotRequests.find(l => l.id === r.lot_request_id)?.source_line));
  const vRacks = sift(rackRequests, 'rack', 'rack',  r => r.container_name, r => r.line_name);
  const vPkgs  = sift(pkgRequests, 'pkg',   'rack',  r => r.packaging_code, r => r.packaging_name, r => r.source_line);
  // ใบเบิก-ส่งเข้าไลน์ — กรองแล้วแยกตู้ตามเลขพาร์ท (ตัวนับ "ซ่อนอยู่" ลงตู้ของมันเอง)
  const vWipsBy = {};
  WIP_STORES.forEach(k => { vWipsBy[k] = []; });
  wipRequests.forEach(r => {
    const k = storeOfMat(r.mat_no);
    if (!showDone && isDoneRow.wip?.(r)) { tally[k].done++; return; }
    if (!areaOk(r.line_name) || !storeOk(r.mat_no)) { tally[k].search++; return; }
    if (!matchQ(q, r.mat_no, r.point_name, r.line_name, r.part_name)) { tally[k].search++; return; }
    vWipsBy[k].push(r);
  });
  const wipAllBy = {};
  WIP_STORES.forEach(k => { wipAllBy[k] = wipRequests.filter(r => storeOfMat(r.mat_no) === k).length; });
  const vRounds = rounds.filter(r => {
    if (!matchQ(q, r.line_name, `${tr("รอบ")} ${r.round_no}`) || !areaOk(r.line_name)) { tally.fg.search++; return false; }
    return true;
  });

  /* ของซื้อ: purchaseRequests = แถวสรุป "รายพาร์ท" จากวิว (ไม่ใช่รายใบ) */
  const purGroups = useMemo(() => purchaseRequests.filter(p => {
    if (!showDone && p.status === 'received') return false;
    if (buyFilter && !matMatches(p.mat_no, buyFilter)) return false;
    return matchQ(q, p.mat_no, p.part_name, p.supplier, p.dest_line);
  }), [purchaseRequests, buyFilter, q, showDone]);
  const purShown = purGroups.reduce((a, g) => a + (g.slips || 0), 0);
  /* นับที่ซ่อนแบบเดียวกับแท็บอื่น (กฎข้อ 1: ต้องบอกจำนวนที่ซ่อนเสมอ) — หน่วย = กลุ่มพาร์ท ตรงกับการ์ดที่เห็น */
  tally.purchase = {
    done: showDone ? 0 : purchaseRequests.filter(p => p.status === 'received').length,
    search: purchaseRequests.filter(p => (showDone || p.status !== 'received') && !purGroups.includes(p)).length,
  };

  const hid = tally[store] || { done: 0, search: 0 };
  const hiddenNote = (hid.done || hid.search) ? (
    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10 }}>
      {tr("ซ่อนอยู่")}{hid.done ? ` · ${tr("เสร็จแล้ว")} ${hid.done} ${tr("รายการ")}` : ''}{hid.search ? ` · ${tr("ไม่ตรงคำค้น/ตัวกรอง")} ${hid.search} ${tr("รายการ")}` : ''}
    </div>
  ) : null;

  /* 🃏 การ์ดของใบแต่ละชนิด (ปุ่ม/ด่าน/ขั้นตอนเดิมทุกตัว) — ใช้ทั้งในตู้ และในป๊อปอัปของตาราง "ทุกใบ" (27/12) */
  const wipCard = w => {
            const st = WIP_STATUS[w.status] || tr(WIP_STATUS.pending);
            /* 🔴 2026-10-01 — ใบขอเติมมีรูปแบบเดียว: "ส่งพาร์ทเข้าไลน์" (ชั้น พื้นที่→ไลน์→พาร์ท)
               เลิกใบแบบ "เติมจุด WIP จุดใดจุดหนึ่ง" แล้ว (ไม่เคยถูกใช้จริงสักใบ — ทุกใบในฐานเป็นใบระดับไลน์)
               คอลัมน์ `point_name`/`point_type`/`wip_point_id` ยังอยู่ในตารางเพื่ออ่านประวัติ ห้ามเขียนใหม่ */
            const code = w.mat_no || w.point_name;
            const at = w.requested_at ? new Date(w.requested_at) : null;
            /* 🏷️ ป้าย "ที่มาของใบ" มาจาก `reqSourceMeta()` ที่เดียว (utils/replenishGate.js) —
               ใบ `line_adhoc` = ไลน์ขอเบิกเอง (ไม่ได้มาจากจุดเรียกเติม · 21/10) ห้ามเทียบ source เองในหน้า */
            const src = reqSourceMeta(w.source);
            /* ใบจากไลน์: ขั้น "ถึงไลน์" ต้องผ่านสแกนจุดส่งก่อน (เฟส 4 — DeliverScanModal) ปุ่มจึงต้องบอกล่วงหน้า
               · ใบที่ส่งแล้วโชว์ว่าผ่านด่านทางไหน (สแกน / ไลน์ยังไม่ตั้งจุด / ปลดบล็อก) ห้ามซ่อน override */
            const gate = w.status === 'delivered' && w.delivered_gate ? DELIVER_GATES[w.delivered_gate] : null;
            const gateMeta = gate ? `${w.delivered_gate === 'scanned' ? (w.delivered_point_name || gate.label) : gate.label}${w.delivered_gate === 'override' && w.delivered_override_reason ? ` — ${w.delivered_override_reason}` : ''}` : '';
            const nextLabel = w.status === 'preparing' ? tr("ถึงไลน์แล้ว · สแกนจุดส่ง") : w.status === 'pending' ? tr("เริ่มเตรียม · สแกนพาร์ท") : st.next;
            const pickMeta = w.picked_qty != null && w.status !== 'pending'
              ? `${tr("หยิบ")} ${fmt(w.picked_qty)}${isCoilUom(w.uom) ? ' kg' : ''}${Number(w.picked_qty) < Number(w.request_qty) ? ` / ${fmt(w.request_qty)} (${tr("ไม่ครบ")})` : ''}${w.stock_txn_ids?.length ? tr(' · ตัดสต็อกแล้ว') : (w.stock_txn_note ? ` · ⚠ ${w.stock_txn_note}` : '')}` : '';
            return (
              <QueueCard key={w.id} code={code} showImg img={imgOf(w.mat_no)}
                name={w.part_name || w.point_name || 'ไลน์ขอเบิกเข้าไลน์'}
                qty={fmt(w.request_qty)} unit={isCoilUom(w.uom) ? 'kg · จ่ายเป็นม้วน' : ''} qtyLabel={isCoilUom(w.uom) ? tr("coil ต้องใช้") : tr("จำนวนที่ต้องส่ง")} destination={w.line_name}
                statusLabel={st.label} statusColor={st.color} statusBg={st.bg} statusBorder={st.border}
                actionLabel={canOperate ? nextLabel : null} busy={busy === w.id} onAction={() => onAdvanceWip(w)}
                footerExtra={canOperate && onCancelWip && orphanOrderReq(w) ? (
                  <BusyButton bare onClick={() => onCancelWip(w)} disabled={busy === w.id} style={storeBtn('secondary', { width: '100%', marginTop: 6 })}>{tr('ยกเลิกใบเบิกนี้ (ใบผลิตปิดแล้ว)')}</BusyButton>
                ) : null}
                rows={[{ k: tr("ที่มา"), v: tr(src.label) },
                     { k: w.source === 'store_forecast' ? tr("เปิดใบ") : tr("ไลน์แจ้ง"),
                       v: at ? `${fmtDateTime(at)} ${tr("น.")}` : null },   /* 📅 08/12 user: ต้องเห็นวันเข้าด้วย (วว/ดด/ปป) */
                     /* 👤 20/10 — สโตร์ต้องรู้ว่า "ใครเรียก" ไว้โทรกลับถามเวลาของไม่ตรง/ไลน์เปลี่ยนรุ่น
                        ใบเก่าของไลน์ไม่มีชื่อ (เพิ่ง stamp 20/10 ที่ LinePartCallPanel) ⇒ ไม่มีชื่อ = ไม่โชว์แถว ห้ามเดา */
                     { k: tr(src.who), v: w.requested_by || null },
                     /* 🏠 05/11 — หยิบจากไหน = ที่จัดเก็บหลักของพาร์ท · ไปไหน = พื้นที่ของไลน์ที่ขอ */
                     { k: tr("จาก → ไป"), v: `${homeOf(w.mat_no) || tr('ยังไม่ตั้งที่จัดเก็บหลัก')} → ${areaOf(w.line_name) || tr('ไลน์ยังไม่ผูกพื้นที่')}` },
                     { k: tr("หยิบแล้ว"), v: pickMeta || null },
                     { k: tr("ถึงไลน์"), v: gateMeta || null },
                     /* 📭 05/11 ข้อ D — ส่งแล้วไลน์ยังไม่กดรับ (unreceivedAge · replenishGate.js) */
                     { k: tr("รอไลน์รับ"), v: unreceivedAge(w)?.text || null },
                     { k: tr("⚠️ ใบผลิต"), v: orphanOrderReq(w) ? tr("ไลน์ไม่มีใบผลิตเปิดอยู่ที่ใช้พาร์ทนี้แล้ว (ปิด/ยกเลิก) — ถามไลน์ก่อนเตรียม ถ้าไม่ใช้แล้วกดยกเลิกใบ") : null },
                     /* 🔴 คิวนี้ = "ของที่สโตร์ตัดจ่ายเข้าไลน์" ⇒ ต้องเป็น 2xxx/3xxx/5xxx
                        เลข 1xxx คือ FG ที่ไลน์ "ผลิตออกมา" — สโตร์ไม่มีเลขนี้ให้จ่าย หาในคลังก็ไม่เจอ
                        (user แจ้ง 02/10: "สโตร์จะไม่รู้เลขนี้ จะมองหาเลขที่ต้องตัดจ่ายคือพวก 5xxx 3xxx 2xxx")
                        ต้นเหตุแก้ที่ monitoringSheet.js แล้ว + ปิดทะเบียนที่ผิด 28 แถว — แถวนี้กันใบเก่า/ใบที่
                        คนสร้างเองหลุดมา **เตือนอย่างเดียว ไม่บล็อก** (ดัดค่าที่คนกรอก = เดาแทนคน) */
                     { k: tr("⚠️ เลข MAT"),
                       v: String(w.mat_no || '').trim().charAt(0) === '1'
                         ? tr("เป็น FG (ของที่ไลน์ผลิตออก) — สโตร์ตัดจ่ายไม่ได้ ให้ถามไลน์ว่าต้องการเลข 2xxx/3xxx/5xxx ตัวไหน")
                         : null }]} />
            );
          };
  const roundCard = r => {
            const key = `${r.line_name}|${r.shift}|${r.round_no}`;
            const status = getRoundStatus(r, confirmedSet, receivedMap, workDate, nowMs);
            const isConf = confirmedSet.has(key);
            const isReceived = !!receivedMap[key]?.received_status;
            const alloc = roundAlloc[r.id] || { parts: [], totalKanban: 0 };
            const needAction = !isConf && (status.label === '⏳ กำลังเตรียม' || status.label === '🔴 ค้างส่ง');
            return (
              <QueueCard key={r.id} code={`${r.shift === 'night' ? '' : ''} ${tr("รอบ")} ${r.round_no}`} name={r.line_name}
                qty={alloc.totalKanban} unit={tr("การ์ด")} qtyLabel={tr("คัมบังในรอบนี้")} destination={r.line_name}
                statusLabel={status.label} statusColor={status.top} statusBg={status.bg} statusBorder={status.border}
                actionLabel={canOperate ? (needAction ? tr("✅ ยืนยันส่งแล้ว") : (isConf && !isReceived ? tr("✔️ รับครบ") : null)) : null}
                busy={confirming === r.id}
                onAction={() => needAction ? onConfirm(r, alloc.parts) : onReceive(r, alloc.parts, 'full')}
                rows={[
                  { k: tr("เวลาส่ง"), v: r.delivery_time?.slice(0, 5) || '—' },
                  { k: tr("ตัดยอด"), v: r.cutoff_time?.slice(0, 5) || '—' },
                  { k: tr("พาร์ท"), v: `${alloc.parts.length} ${tr("รายการ")}` },
                ]} />
            );
          };
  const lotCard = lot => {
            const st = LOT_STATUS[lot.status] || tr(LOT_STATUS.pending);
            /* 🔴 27/10 (feedback สโตร์ ข้อ A2): *"ปุ่ม รับของเข้าสโตร์ ให้เอาออก ... ถ้าสโตร์มีการกดรับงาน
               จากหน้า สต็อกในไลน์ > รอรับเข้า"* ⇒ ขั้นสุดท้ายของล็อตมี 2 ความหมาย แล้วแต่ "ของเข้าทางไหน":
               · พาร์ทโหมด 🔧 ปิดล็อต = ปุ่มนี้คือที่ที่ของเข้าคลัง (ข้อความเดิม)
               · พาร์ทโหมด 🟡 ยืนยันรับ = ของเข้าทางคิว "รอรับเข้า" แล้ว ⇒ ปุ่มนี้แค่ **ปิดใบ ไม่ลงสต็อก**
               🔴 อ่านกฎไม่ได้ (`lotMats === null`) = **ไม่รู้** ⇒ เขียนบนการ์ดตรงๆ ห้ามเดาข้างใดข้างหนึ่ง */
            const byLot = lotMats ? lotMats.has(String(lot.child_mat_no || '').trim()) : null;
            const orphan = byLot === false && inflowRules ? lotOrphanRisk(lot, inflowRules) : false;
            const doneLabel = byLot === null ? tr("✔ ปิดใบล็อต (ยังอ่านกฎรับเข้าไม่ได้)")
              : byLot ? st.nextLabel
              : orphan ? tr("⚠️ ปิดใบล็อต (ของจะไม่เข้าคลัง)") : tr("✔ ปิดใบล็อต · ไม่ลงสต็อกที่นี่");
            /* 🔴 ใบที่ออกก่อนสลับโหมด = ไม่มีใบรับเข้ารองรับ ⇒ ปิดแล้วของหายจากบัญชี
               ห้ามบอกว่า "ของเข้าคิวแล้ว" โดยไม่ดูว่าใบนี้ออกตอนไหน (`lotOrphanRisk` ข้างบน) */
            const inflowNote = lot.status !== 'producing' ? null
              : byLot === null ? tr("⚠️ อ่านกฎรับเข้าคลังไม่ได้ — ยังบอกไม่ได้ว่าของเข้าทางไหน")
              : orphan ? tr("🔴 ใบนี้ออกก่อนเปลี่ยนวิธีรับเข้า — ไม่มีใบ \"รอรับเข้า\" รองรับ · ปิดแล้วของจะไม่เข้าคลัง แจ้งแอดมินก่อนกด")
              /* 🔴 เขียนเท่าที่รู้จริง — กฎที่ถูกปิด (⚫) ไม่โผล่ในชุดนี้ (select กรอง is_active) ⇒
                 ห้ามฟันธงว่า "ของเข้าคิวแล้ว" · บอกว่าเข้าตามกฎของพาร์ท แล้วให้ไปดูที่คิวจริง */
              : byLot ? null : tr("ของเข้าคลังตามกฎรับเข้าของพาร์ทนี้ (ดูที่ \"Store › รับเข้า\") — ปุ่มนี้แค่ปิดใบ ไม่ลงสต็อก");
            return (
              <QueueCard key={lot.id} code={lot.child_mat_no} name={lot.part_name} showImg img={imgOf(lot.child_mat_no)}
                /* 🔴 26/10 (feedback สโตร์) — ช่องนี้คือ **ไลน์ที่ผลิตล็อตนี้** ไม่ใช่ "ปลายทาง"
                   ปลายทางจริงของของที่ผลิตเสร็จ = คลังตามกฎรับเข้า (STORE) · ป้ายเดิมอ่านแล้วเข้าใจผิดว่า
                   ของจะไปกองที่ไลน์ ซึ่งตรงกับอาการที่สโตร์แจ้งพอดี */
                qty={fmt(lot.lot_qty)} unit={tr("ชิ้น")} qtyLabel={tr("ขนาดล็อต")} destLabel={tr("ไลน์ผลิต")} destination={lot.source_line || tr("ของซื้อ")}
                statusLabel={st.label} statusColor={st.color} statusBg={st.bg} statusBorder={st.border}
                actionLabel={canOperate ? (st.next === 'done' ? doneLabel : st.nextLabel) : null}
                busy={busy === lot.id} onAction={() => onAdvanceLot(lot, st.next)}
                meta={inflowNote}
                /* 📥 08/12 (คำสั่ง user): ยอดไม่ตรง = ปรับยอดรับเข้า เหมือนแท็บรอรับเข้า/จัดซื้อ
                   · เฉพาะใบที่ปุ่มนี้ลงสต็อกจริง (โหมด 🔧 ปิดล็อต + ผลิตเอง) — โหมด 🟡 ปรับยอดที่คิว "รอรับเข้า" อยู่แล้ว */
                footerExtra={canOperate && lot.status === 'producing' && byLot === true && lot.source_line ? (lotDiff?.id === lot.id ? (
                  <div style={{ display: 'grid', gap: 8 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>
                      {tr('ยอดที่นับได้จริง (ขนาดล็อต')} {fmt(lot.lot_qty)})
                      <input type="number" min="0" inputMode="numeric" value={lotDiff.qty} autoFocus
                        onChange={e => setLotDiff(f => ({ ...f, qty: e.target.value }))}
                        style={{ display: 'block', width: '100%', marginTop: 4, padding: '8px 10px', fontSize: 15, fontWeight: 800,
                          borderRadius: 'var(--radius)', border: '1px solid var(--border2)', background: 'var(--bg2-surf)', color: 'var(--text)', boxSizing: 'border-box' }} />
                    </label>
                    <input placeholder={tr('เหตุผล (บังคับเมื่อยอดไม่ตรง) เช่น ของเสีย 24 / ยังมาไม่ครบ')} value={lotDiff.reason}
                      onChange={e => setLotDiff(f => ({ ...f, reason: e.target.value }))}
                      style={{ padding: '8px 10px', fontSize: 13, borderRadius: 'var(--radius)', border: '1px solid var(--border2)', background: 'var(--bg2-surf)', color: 'var(--text)' }} />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <BusyButton bare type="button" disabled={busy === lot.id} style={storeBtn('primary', { flex: 1 })}
                        onClick={async () => { await onAdvanceLot(lot, 'done', { qty: lotDiff.qty, reason: lotDiff.reason }); setLotDiff(null); }}>
                        {`✅ ${tr('รับเข้า')} ${lotDiff.qty === '' ? '' : fmt(lotDiff.qty)}`}
                      </BusyButton>
                      <button type="button" style={storeBtn('secondary')} onClick={() => setLotDiff(null)}>{tr('ยกเลิก')}</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" disabled={busy === lot.id} style={storeBtn('secondary', { width: '100%' })}
                    onClick={() => setLotDiff({ id: lot.id, qty: String(lot.lot_qty ?? ''), reason: '' })}><Icon glyph="✏️" size="1em" /> {tr('ยอดไม่ตรง')}</button>
                )) : null}
                rows={[{ k: tr("มาจาก FG"), v: lot.source_prod_no || null }]} />
            );
          };
  const buyCard = g => {
                const st = PURCHASE_STATUS[g.status] || tr(PURCHASE_STATUS.pending);
                const many = g.slips > 1;
                const lot = Number(g.min_lot) === Number(g.max_lot)
                  ? `${fmt(g.min_lot)} ${tr("ชิ้น")} × ${fmt(g.slips)} ${tr("ใบ")}`
                  : `${fmt(g.min_lot)}–${fmt(g.max_lot)} ${tr("ชิ้น/ใบ")} × ${fmt(g.slips)} ${tr("ใบ")}`;
                /* ⚠️ วิว group ด้วย (mat_no, status) แล้วเอา min(dest_line)/min(supplier) มาโชว์
                   → กลุ่มที่ใบกระจายหลายไลน์ การ์ดจะโชว์ไลน์เดียว = โกหกเงียบ
                   (วัดจริง 2026-09-02: 8 จาก 25 กลุ่ม · 50031601 = 5 ไลน์ 2 ซัพพลายเออร์)
                   `dest_count`/`supplier_count` มาจาก migration 20260902 — ยังไม่ apply = undefined
                   → ตกกลับพฤติกรรมเดิม (โชว์ไลน์เดียว) ไม่พัง แค่ยังไม่เตือน */
                const multiDest = Number(g.dest_count) > 1;
                const multiSup  = Number(g.supplier_count) > 1;
                return (
                  <QueueCard key={`${g.mat_no}|${g.status}`} code={g.mat_no} name={g.part_name} showImg img={imgOf(g.mat_no)}
                    qty={fmt(g.total_qty)} unit={tr("ชิ้น")} qtyLabel={tr("ยอดรวมทุกใบ")}
                    destination={multiDest ? `${g.dest_count} ${tr("ไลน์ (กางดูในปุ่มรวมยอด")})` : (g.dest_line || '—')}
                    statusLabel={many ? `${st.label} · ${fmt(g.slips)} ${tr("ใบ")}` : st.label}
                    statusColor={st.color} statusBg={st.bg} statusBorder={st.border}
                    actionLabel={canOperate && st.nextLabel ? (many ? `${st.nextLabel} ${tr("รวม")} ${fmt(g.slips)} ${tr("ใบ")}` : st.nextLabel) : null}
                    busy={busy === g.first_id}
                    onAction={() => (many ? setBulkBuy({ g, next: st.next, label: st.nextLabel })
                                          : onAdvancePurchase(g, st.next))}
                    /* 📥 04/12 (คำสั่ง user "งานเข้ามาไม่เต็มจำนวน แต่แก้ยอดไม่ได้"): รอของเข้า = มีปุ่มยอดไม่ตรงเหมือนแท็บรอรับเข้า */
                    footerExtra={canOperate && g.status === 'ordered' ? (
                      <button type="button" disabled={busy === g.first_id} style={storeBtn('secondary', { width: '100%' })}
                        onClick={() => setBulkBuy({ g, next: 'received', label: st.nextLabel, count: true })}><Icon glyph="✏️" size="1em" /> {tr('ยอดไม่ตรง')}</button>
                    ) : null}
                    rows={[
                      { k: tr("แตกเป็นใบ"), v: many ? lot : null },
                      { k: tr("ซัพพลายเออร์"), v: g.supplier ? `${g.supplier}${multiSup ? ` +${tr("อีก")} ${g.supplier_count - 1}` : ''}` : null },
                    ]} />
                );
              };
  const rawCard = r => {
            /* 🧱 08/12 (คำสั่ง user "ฟังก์ชั่นการทำงานจะต้องเหมือนด้านบน") — 3 ขั้น + สแกน + ยกเลิก + แถวรายละเอียดชุดเดียวกับใบเบิก-ส่งเข้าไลน์
               ขั้นตัดสินที่ `rawStage()` ที่เดียว · ใบ issued เก่า (ไม่มี picked_at) = "จ่ายแล้ว" จบเลย */
            const parentLot = lotRequests.find(l => l.id === r.lot_request_id);
            const stage = rawStage(r);
            const st = stage === 'pending' ? WIP_STATUS.pending : stage === 'preparing' ? WIP_STATUS.preparing : WIP_STATUS.delivered;
            const label = stage === 'done' && !r.picked_at ? tr("✔ จ่ายแล้ว") : stage === 'done' ? tr("✔ ไลน์รับแล้ว") : stage === 'delivered' ? tr("ส่งถึงไลน์แล้ว") : tr(st.label);
            const nextLabel = stage === 'pending' ? tr("เริ่มเตรียม · สแกนพาร์ท") : stage === 'preparing' ? tr("ถึงไลน์แล้ว · สแกนจุดส่ง") : null;
            const opened = r.created_at ? `${fmtDateTime(r.created_at)} ${tr("น.")}` : null;
            const gate = r.delivered_gate ? DELIVER_GATES[r.delivered_gate] : null;
            const gateMeta = gate ? `${r.delivered_gate === 'scanned' ? (r.delivered_point_name || gate.label) : gate.label}${r.delivered_gate === 'override' && r.delivered_override_reason ? ` — ${r.delivered_override_reason}` : ''} · ${fmtDateTime(r.delivered_at)}` : (r.delivered_at ? fmtDateTime(r.delivered_at) : '');
            const pickMeta = r.picked_at
              ? `${tr("หยิบ")} ${fmt(r.picked_qty ?? r.qty)}${r.picked_qty != null && Number(r.picked_qty) < Number(r.qty) ? ` / ${fmt(r.qty)} (${tr("ไม่ครบ")})` : ''}${tr(' · ตัดสต็อกแล้ว')} · ${fmtDateTime(r.picked_at)}${r.picked_by_name ? ` · ${r.picked_by_name}` : ''}` : '';
            const recvMeta = r.received_at
              ? `${fmtDateTime(r.received_at)}${r.received_by_name ? ` · ${r.received_by_name}` : ''}${r.received_qty != null && Number(r.received_qty) < Number(r.picked_qty ?? r.qty) ? ` · ⚠ ${tr("รับจริง")} ${fmt(r.received_qty)}${r.received_note ? ` (${r.received_note})` : ''}` : ''}` : '';
            return (
              <QueueCard key={r.id} code={r.raw_mat_no} name={r.part_name} showImg img={imgOf(r.raw_mat_no)}
                qty={fmt(r.qty)} unit="" qtyLabel={tr("จำนวนที่ต้องจ่าย")} destination={parentLot?.source_line || '—'}
                statusLabel={label} statusColor={st.color} statusBg={st.bg} statusBorder={st.border}
                actionLabel={canOperate ? nextLabel : null} busy={busy === r.id} onAction={() => onIssueRaw(r)}
                footerExtra={canOperate && onCancelRaw && stage === 'pending' ? (
                  <BusyButton bare onClick={() => onCancelRaw(r)} disabled={busy === r.id} style={storeBtn('secondary', { width: '100%', marginTop: 6 })}>{tr('ยกเลิกใบเบิกนี้')}</BusyButton>
                ) : null}
                rows={[{ k: tr("ที่มา"), v: tr("ใบล็อตผลิต Semi Part (แตก BOM)") },
                  { k: tr("ใช้กับ"), v: r.lot_request_id ? parentLot?.child_mat_no || null : null },
                  /* 🔧 09/12 (คำสั่ง user) — สถานะใบล็อตแม่ · ใบปิดเก่าโหลดแค่ล่าสุด 100 ใบ ⇒ ไม่เจอ = บอกตรงๆ ไม่เดา */
                  { k: tr("ใบล็อต"), v: !r.lot_request_id ? null : parentLot
                    ? `${tr(LOT_STATUS[parentLot.status]?.label || parentLot.status || '—')} · ${tr("ล็อต")} ${fmt(parentLot.lot_qty)}${parentLot.source_line ? ` · ${parentLot.source_line}` : ''}`
                    : tr("ไม่อยู่ในรายการที่โหลด (ใบปิดไปนานแล้ว)") },
                  { k: tr("เปิดใบ"), v: opened },
                  { k: tr("จาก → ไป"), v: `${homeOf(r.raw_mat_no) || tr('ยังไม่ตั้งที่จัดเก็บหลัก')} → ${areaOf(parentLot?.source_line) || tr('ไลน์ยังไม่ผูกพื้นที่')}` },
                  { k: tr("หยิบแล้ว"), v: pickMeta || null },
                  { k: tr("ถึงไลน์"), v: gateMeta || null },
                  { k: tr("รอไลน์รับ"), v: stage === 'delivered' ? (unreceivedAge({ ...r, status: 'delivered' })?.text || tr('รอไลน์กดรับ')) : null },
                  { k: tr("ไลน์รับ"), v: recvMeta || null }]} />
            );
          };

  /* 🔄 ใบเบิก-ส่งเข้าไลน์ (เดิมแท็บ "คิวเติม WIP") — วาดในทุกตู้ตามเลขพาร์ท (04/11) */
  const wipSection = (k) => {
    const rows = vWipsBy[k] || [];
    if (!wipAllBy[k]) return null;
    return (
      <div style={{ marginBottom: 18 }}>
        <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', margin: '0 0 8px' }}>{tr('ใบเบิก-ส่งเข้าไลน์')} <span style={{ fontWeight: 500, color: 'var(--muted)', fontSize: 12 }}>{tr('· ไลน์เรียก/เปิดใบผลิต → สโตร์หยิบ → ส่งถึงไลน์')}</span></div>
        {rows.length === 0 ? <div style={{ padding: 18, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ไม่มีใบเบิกที่ค้างอยู่')}{q ? ` ${tr("และตรงกับคำค้น")} "${q}"` : ''}</div> : (
        <StatusZones layout={zl} rows={rows} zones={WIP_ZONES(showDone)} renderCard={wipCard} />
        )}
      </div>
    );
  };

  /* ══ 📋 "ทุกใบ" — ใบทุกชนิดของทิศนี้ในตารางเดียว (27/12 · user "เข้าตาเลย") ══
     เดิมสโตร์ต้องไล่เปิดทีละตู้ (Raw · Semi · Purchase · ชุบ) · ตอนนี้แถวเดียวกันหมด เลือกแถวแล้วกด "แก้ไข" = การ์ดใบเดิมในป๊อปอัป */
  const wantAll = !!opsStores?.includes('all');
  const steps = zl === 'table' && !!opsStores;   // จอคอม = ตาราง Step (30/12) · มือถือ = การ์ดเดิม
  const extras = useOpenSlipExtras(opsStores ? direction : null);
  const [openKey, setOpenKey] = useState(null);
  const [kind, setKind] = useState('');            // ประเภทใบที่กรองอยู่ในตาราง "ทุกประเภท"
  const [step, setStep] = useState(() => focus?.step || '');
  useEffect(() => { if (focus?.at) { setStep(focus.step || ''); setKind(''); } }, [focus?.at, focus?.step]);
  const everySlip = !opsStores ? [] : (direction === 'out'
    ? outSlips({ wips: wipRequests, raws: rawRequests, lots: lotRequests, plating: steps ? [] : extras.plating,   /* ของที่อยู่ร้านชุบ = รอที่ รับเข้า ใบเดียว ไม่นับซ้ำ 2 ทิศ */
      rounds: roundRows(rounds, deliveries, workDate, nowMs, rd => roundAlloc[rd.id]?.totalKanban || 0, tr('รอบ')) }, nowMs)
    : inSlips({ receipts: extras.receipts, lots: lotRequests, buys: purchaseRequests, plating: extras.plating }, nowMs, { staleOf: extras.staleOf })
  );
  const allSlips = everySlip.filter(x => inUnit(x, storeUnit)).sort(bySlipOrder);
  const openSlips = allSlips.filter(slipOpen);
  const stepRows = (showDone ? allSlips : openSlips).filter(x => (!kind || x.kind === kind) && matchQ(q, x.mat, x.name, x.place) && areaOk(x.place) && storeOk(x.mat));
  const stepI = steps ? STEP_COLS[direction].findIndex(c => c.key === step) : -1;
  const vSlips = stepI < 0 ? stepRows : stepRows.filter(x => stepAt(x) === stepI);
  counts.all = openSlips.length;
  tally.all = { done: showDone ? 0 : allSlips.length - openSlips.length, search: (showDone ? allSlips : openSlips).length - vSlips.length };
  const openRow = (x) => {
    if (!SLIP_HOME[x.kind]) { setOpenKey(x.key); return; }
    setQ(x.mat || '');
    setStore(SLIP_HOME[x.kind]);
  };
  const openedSlip = openKey ? allSlips.find(x => x.key === openKey) || null : null;
  const slipCard = (x) => (x.kind === 'wip' ? wipCard(x.src) : x.kind === 'raw' ? rawCard(x.src) : x.kind === 'round' ? roundCard(x.src)
    : x.kind === 'lot' ? lotCard(x.src) : x.kind === 'buy' ? buyCard(x.src) : (
      <QueueCard key={x.key} code={x.mat} name={x.name} showImg img={imgOf(x.mat)} qty={fmt(x.qty)} unit={tr('ชิ้น')} destLabel={tr(direction === 'out' ? 'ส่งไปที่' : 'มาจาก')} destination={x.place || '—'}
        statusLabel={tr(x.status)} statusColor="var(--amber)" statusBg="var(--amber-dim)" statusBorder="var(--amber-line)"
        actionLabel={tr('เปิดใบ')} onAction={() => openRow(x)} rows={[{ k: tr('ประเภท'), v: tr(SLIP_KIND[x.kind]) }, { k: tr('จำนวนใบ'), v: x.slips > 1 ? fmt(x.slips) : null }]} />
    ));
  const pick = useRowPick(vSlips, x => x.key);
  usePageTools(store === 'all' ? [pick.tool('edit', openRow)].filter(Boolean) : null);

  /* 🗂️ ตู้ที่โชว์ (เงื่อนไขเดิมทั้งหมด) — ใช้ทั้งแบบปุ่มการ์ด (/heijunka) และแท็บย่อย (pro) */
  const visibleStores = STORE_TABS.filter(t => (opsStores ? opsStores.includes(t.key) || t.key === store : !t.inOnly && !t.outOnly)
    && (t.key !== 'fg' || rounds.length > 0 || wipAllBy.fg > 0)
    && (t.key !== 'other' || wipAllBy.other > 0)
    && (t.key !== 'gap' || (gapCount?.n || 0) > 0 || store === 'gap'));
  const orderOf = (k) => { const i = opsStores.indexOf(k); return i < 0 ? 99 : i; };
  if (opsStores) visibleStores.sort((a, b) => orderOf(a.key) - orderOf(b.key));
  /* ตัวกรองพื้นที่/สโตร์มีผลกับใบเบิก-ส่งเข้าไลน์ + ใบล็อต/ใบเบิกวัตถุดิบเท่านั้น ⇒ แท็บอื่นไม่โชว์ (ช่องที่กดแล้วไม่มีผล = จอโกหก) */
  const areaApplies = ['all', 'child', 'ext', 'raw', 'fg', 'other', 'lots'].includes(store);
  const ownBar = store === 'receipts' || store === 'gap';   // คิวรอรับเข้ามีแถบกรองของตัวเอง (คลังปลายทาง/ต้นทาง/รวมกอง) — แถบเดียวต่อแท็บ
  const anyFilter = !!q || !!areaSel || !!storeSel || showDone || !!kind || !!step;
  const clearFilters = () => { setQ(''); setAreaSel(''); setStoreSel(''); setShowDone(false); setKind(''); setStep(''); };
  const countOf = (k) => (k === 'receipts' ? receiptCount : k === 'gap' ? gapCount?.n : counts[k]);
  const badgeOf = (k) => (k === 'gap' && gapCount?.overdue ? `${gapCount.overdue} · ${gapCount.n}` : (countOf(k) > 0 ? String(countOf(k)) : undefined));

  /* 🧭 30/12 ช่อง "ประเภท" ในแถว 2 — ประเภทที่ทำในตารางได้ = กรองตาราง · ประเภทที่มีเครื่องมือของตัวเอง (นับรับ · ร้านชุบ · ไลน์กำลังจะใช้) = เปิดเครื่องมือนั้น */
  const kindN = (k) => openSlips.filter(x => x.kind === k).length || undefined;
  const kindTabs = !steps || !wantAll ? [] : [
    { key: 'all', label: 'ทุกประเภท', badge: openSlips.length || undefined },   /* ตัวเลือกแปลเองตอนวาด */
    ...(direction === 'out' ? ['wip', 'raw', ...(rounds.length ? ['round'] : [])] : ['lot', 'buy']).map(k => ({ key: `kind:${k}`, label: tr(SLIP_KIND[k]), badge: kindN(k) })),
    ...visibleStores.filter(t => t.key !== 'all').map(t => ({ key: t.key, title: tr(t.desc), badge: badgeOf(t.key) || (t.key.startsWith('plating') && extras.plating?.length) || undefined,
      label: tr({ receipts: SLIP_KIND.receipt, plating: SLIP_KIND.plating, plating_in: SLIP_KIND.plating_in }[t.key] || t.label) }))];
  const slipBroken = [direction === 'out' ? pullFail.wips : null, direction === 'out' ? pullFail.raws : null, direction === 'in' ? pullFail.lots : null, direction === 'in' ? purchaseErr : null, extras.error].filter(Boolean);
  /* จำนวนบนปุ่มเลือกสโตร์ — อ่านคิวไม่ครบ = ไม่โชว์เลข (ไม่รู้ ≠ 0) */
  const unitN = slipBroken.length || !extras.loaded ? '' : ['', ...STORE_UNIT_KEYS].map(k => everySlip.filter(x => slipOpen(x) && inUnit(x, k)).length).join();
  useEffect(() => { if (onUnitCounts) onUnitCounts(unitN ? Object.fromEntries(unitN.split(',').map((n, i) => [['', ...STORE_UNIT_KEYS][i], Number(n)])) : null); }, [unitN, onUnitCounts]);
  const allView = store !== 'all' ? null : (<>
    {direction === 'in' && purchaseErr && <div style={{ fontSize: 12, color: 'var(--red)', fontWeight: 700, marginBottom: 10 }}>{tr('🔴 โหลดคิวจัดซื้อไม่ได้ —')} {purchaseErr}</div>}
    {extras.error && <div style={{ marginBottom: 10 }}><EmptyState kind="error" error={extras.error} /></div>}
    {hiddenNote}
    {steps && stepRows.length > 0
      ? <StoreStepTable rows={vSlips} all={stepRows} direction={direction} step={step} onStep={setStep} onPage={() => pick.set(null)} pageKey={[q, areaSel, storeSel, showDone, kind, step, storeUnit].join('|')} rowProps={x => (pick.on ? pick.row(x, openRow) : { onClick: () => openRow(x), style: { cursor: 'pointer' } })} />
      : vSlips.length === 0
      ? (slipBroken.length ? null : <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{q || areaSel || storeSel || kind || stepI >= 0 ? tr('ไม่มีใบที่ตรงกับตัวกรอง') : tr('ไม่มีใบค้าง')}</div>)
        : <CardsOrRows>{vSlips.slice(0, 60).map(slipCard)}</CardsOrRows>}
    {vSlips.length > 60 && !(steps && stepRows.length > 0) && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>{tr('แสดงใบที่ต้องทำก่อน')} 60 {tr('จาก')} {fmt(vSlips.length)} {tr('ใบ — ค้นหาหรือเลือกสโตร์เพื่อดูใบที่เหลือ')}</div>}
    {direction === 'out' && (!storeUnit || storeUnit === 'raw') && accumulator && <div style={{ marginTop: 18 }}><RawForecastSection accumulator={accumulator} lotSizeMap={lotSizeMap} fmt={fmt} q={q} /></div>}
    {openedSlip && zl === 'table' && (
      <Modal title={`${tr(SLIP_KIND[openedSlip.kind])} · ${openedSlip.mat || openedSlip.name}`} onClose={() => { setOpenKey(null); setLotDiff(null); }} closeOnBackdrop={!lotDiff}>
        <SlipSteps steps={SLIP_STEPS[openedSlip.kind]} at={openedSlip.step} />
        {/* ปุ่มบนการ์ดส่วนใหญ่เปิดหน้าต่างต่อ (สแกนหยิบ/สแกนจุดส่ง/รวมใบ) ⇒ ปิดใบนี้ก่อน ไม่ซ้อน 2 ชั้น · ใบล็อตกรอกยอดในใบเลยจึงไม่ปิด
            🔴 ต้องเป็น onClick (หลังปุ่มทำงาน) ห้าม onClickCapture — จังหวะ capture ใบถูกถอดออกก่อน ปุ่มจึงไม่ทำงานเลย (01/01/2570) */}
        <div onClick={openedSlip.kind === 'lot' ? undefined : (e) => { if (e.target.closest('button')) setOpenKey(null); }}>{slipCard(openedSlip)}</div>
      </Modal>
    )}
  </>);

  const body = (<>
      {allView}
      {store === 'fg' && (<>
        {hiddenNote}
        {wipSection('fg')}
        {rounds.length === 0 && wipAllBy.fg > 0 ? null : rounds.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
          {tr("ทุกไลน์ใช้โหมด \"ส่งตามคำขอ\" (เบิกตอนไหนส่งตอนนั้น) — ไม่มีรอบให้ยืนยัน · ใบเบิก-ส่งงาน FG (1xx) อยู่ด้านบนของตู้นี้ · ชิ้นส่วนอื่นอยู่ตู้ตามเลขพาร์ท")}
        </div> :
        vRounds.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr("ไม่มีรอบที่ตรงกับคำค้น")} "{q}"</div> :
        <CardsOrRows table={zl === 'table'}>
          {vRounds.map(roundCard)}
        </CardsOrRows>}
      </>)}

      {store === 'child' && (<>
        {hiddenNote}
        {wipSection('child') || (direction === 'out' && <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
          {tr('ยังไม่มีใบเบิกชิ้นส่วน Semi Part (2xx) — ใบเกิดจากไลน์กด "เบิก" ใน Daily Report')}
        </div>)}
        {/* ขาออก (/line-stock?tab=out) = เฉพาะใบเบิก-ส่งเข้าไลน์ · ใบล็อตย้ายไปขาเข้า (แท็บ 'lots') */}
        {direction !== 'out' && (<>
        {wipAllBy.child > 0 && <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', margin: '6px 0 8px' }}>{tr('ใบล็อตผลิต Semi Part')}</div>}
        {pullFail.lots && !lotRequests.length ? <EmptyState kind="error" error={pullFail.lots} /> :
        lotRequests.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีใบสั่งผลิตพาร์ทย่อย')}</div> :
        vLots.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ไม่มีใบสั่งผลิตที่ค้างอยู่')}{q ? ` ${tr("และตรงกับคำค้น")} "${q}"` : ''}</div> :
        <StatusZones layout={zl} rows={vLots} zones={LOT_ZONES(showDone)} renderCard={lot => {
            const st = LOT_STATUS[lot.status] || tr(LOT_STATUS.pending);
            /* 🔴 27/10 (feedback สโตร์ ข้อ A2): *"ปุ่ม รับของเข้าสโตร์ ให้เอาออก ... ถ้าสโตร์มีการกดรับงาน
               จากหน้า สต็อกในไลน์ > รอรับเข้า"* ⇒ ขั้นสุดท้ายของล็อตมี 2 ความหมาย แล้วแต่ "ของเข้าทางไหน":
               · พาร์ทโหมด 🔧 ปิดล็อต = ปุ่มนี้คือที่ที่ของเข้าคลัง (ข้อความเดิม)
               · พาร์ทโหมด 🟡 ยืนยันรับ = ของเข้าทางคิว "รอรับเข้า" แล้ว ⇒ ปุ่มนี้แค่ **ปิดใบ ไม่ลงสต็อก**
               🔴 อ่านกฎไม่ได้ (`lotMats === null`) = **ไม่รู้** ⇒ เขียนบนการ์ดตรงๆ ห้ามเดาข้างใดข้างหนึ่ง */
            const byLot = lotMats ? lotMats.has(String(lot.child_mat_no || '').trim()) : null;
            const orphan = byLot === false && inflowRules ? lotOrphanRisk(lot, inflowRules) : false;
            const doneLabel = byLot === null ? tr("✔ ปิดใบล็อต (ยังอ่านกฎรับเข้าไม่ได้)")
              : byLot ? st.nextLabel
              : orphan ? tr("⚠️ ปิดใบล็อต (ของจะไม่เข้าคลัง)") : tr("✔ ปิดใบล็อต · ไม่ลงสต็อกที่นี่");
            /* 🔴 ใบที่ออกก่อนสลับโหมด = ไม่มีใบรับเข้ารองรับ ⇒ ปิดแล้วของหายจากบัญชี
               ห้ามบอกว่า "ของเข้าคิวแล้ว" โดยไม่ดูว่าใบนี้ออกตอนไหน (`lotOrphanRisk` ข้างบน) */
            const inflowNote = lot.status !== 'producing' ? null
              : byLot === null ? tr("⚠️ อ่านกฎรับเข้าคลังไม่ได้ — ยังบอกไม่ได้ว่าของเข้าทางไหน")
              : orphan ? tr("🔴 ใบนี้ออกก่อนเปลี่ยนวิธีรับเข้า — ไม่มีใบ \"รอรับเข้า\" รองรับ · ปิดแล้วของจะไม่เข้าคลัง แจ้งแอดมินก่อนกด")
              /* 🔴 เขียนเท่าที่รู้จริง — กฎที่ถูกปิด (⚫) ไม่โผล่ในชุดนี้ (select กรอง is_active) ⇒
                 ห้ามฟันธงว่า "ของเข้าคิวแล้ว" · บอกว่าเข้าตามกฎของพาร์ท แล้วให้ไปดูที่คิวจริง */
              : byLot ? null : tr("ของเข้าคลังตามกฎรับเข้าของพาร์ทนี้ (ดูที่ \"Store › รับเข้า\") — ปุ่มนี้แค่ปิดใบ ไม่ลงสต็อก");
            return (
              <QueueCard key={lot.id} code={lot.child_mat_no} name={lot.part_name} showImg img={imgOf(lot.child_mat_no)}
                /* 🔴 26/10 (feedback สโตร์) — ช่องนี้คือ **ไลน์ที่ผลิตล็อตนี้** ไม่ใช่ "ปลายทาง"
                   ปลายทางจริงของของที่ผลิตเสร็จ = คลังตามกฎรับเข้า (STORE) · ป้ายเดิมอ่านแล้วเข้าใจผิดว่า
                   ของจะไปกองที่ไลน์ ซึ่งตรงกับอาการที่สโตร์แจ้งพอดี */
                qty={fmt(lot.lot_qty)} unit={tr("ชิ้น")} qtyLabel={tr("ขนาดล็อต")} destLabel={tr("ไลน์ผลิต")} destination={lot.source_line || tr("ของซื้อ")}
                statusLabel={st.label} statusColor={st.color} statusBg={st.bg} statusBorder={st.border}
                actionLabel={canOperate ? (st.next === 'done' ? doneLabel : st.nextLabel) : null}
                busy={busy === lot.id} onAction={() => onAdvanceLot(lot, st.next)}
                meta={inflowNote}
                rows={[{ k: tr("มาจาก FG"), v: lot.source_prod_no || null }]} />
            );
          }} />}
        </>)}
      </>)}

      {/* 📥 ขาเข้า: ใบล็อตผลิต Semi Part (พื้นที่ผลิต → สโตร์) — ปล่อยใบให้ไลน์ผลิต แล้วรับของกลับเข้าสโตร์ */}
      {store === 'lots' && (<>
        {hiddenNote}
        {lotsPendingN > 0 && <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10 }}>{tr('ไม่แสดงใบ "รอปล่อยเข้าไลน์"')} {lotsPendingN} {tr('ใบ (ลูปปล่อยงานเดินเอง)')}</div>}
        {pullFail.lots && !lotRequests.length ? <EmptyState kind="error" error={pullFail.lots} /> :
        lotRequests.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีใบสั่งผลิตพาร์ทย่อย')}</div> :
        vLotsIn.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ไม่มีใบสั่งผลิตที่ค้างอยู่')}{q ? ` ${tr("และตรงกับคำค้น")} "${q}"` : ''}</div> :
        <StatusZones layout={zl} rows={vLotsIn} zones={LOT_ZONES(showDone).filter(z => !z.statuses.includes('pending'))} renderCard={lotCard} />}
      </>)}

      {store === 'purchase' && (
        <>
          <FilterBar bare>
            <Segmented value={buyFilter} onChange={setBuyFilter} label={tr('ประเภทพาร์ทจัดซื้อ')}
              options={PURCHASE_FILTERS.map(f => ({ value: f.key, label: tr(f.label) }))} />
          </FilterBar>
          {purchaseErr && (
            <div style={{ fontSize: 12, color: 'var(--red)', fontWeight: 700, marginBottom: 10 }}>{tr('🔴 โหลดคิวจัดซื้อไม่ได้ —')} {purchaseErr}</div>
          )}
          {purGroups.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
            {purchaseRequests.length === 0 ? tr("ยังไม่มีรายการจัดซื้อ — เกิดอัตโนมัติเมื่อของซื้อ (300/500) ในสโตร์ไม่พอต่อแผนผลิต") : `${tr("ไม่มีรายการที่ตรงกับตัวกรอง")}${q ? ` / ${tr("คำค้น")} "${q}"` : ''}`}
          </div> : (<>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginBottom: 10 }}>
              {tr("รวมยอดตามพาร์ท")} · <b style={{ color: 'var(--text)' }}>{purGroups.length} {tr('พาร์ท')}</b> {tr('จาก')} {fmt(purShown)} {tr("ใบ")}
              {purGroups.some(g => g.slips > 1) && tr(" — ใบซ้ำพาร์ทเดียวกันเกิดจากระบบออกใบละล็อต · กดปุ่มบนการ์ดเพื่อเลื่อนสถานะรวมทีเดียว")}
            </div>
            {hiddenNote}
            <StatusZones layout={zl} rows={purGroups} zones={PUR_ZONES(showDone)} renderCard={buyCard} />
          </>)}
        </>
      )}

      {store === 'raw' && (<>
        {hiddenNote}
        {wipSection('raw')}
        {wipAllBy.raw > 0 && <div style={{ fontSize: 13.5, fontWeight: 800, color: 'var(--text)', margin: '6px 0 8px' }}>{tr('ใบเบิกวัตถุดิบของใบล็อต')}</div>}
        {pullFail.raws && !rawRequests.length ? <EmptyState kind="error" error={pullFail.raws} /> :
        rawRequests.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีใบเบิกวัตถุดิบ')}</div> :
        vRaws.length === 0 ? <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>{tr('ไม่มีใบเบิกที่ค้างอยู่')}{q ? ` ${tr("และตรงกับคำค้น")} "${q}"` : ''}</div> :
        <StatusZones layout={zl} rows={vRaws} zones={RAW_ZONES(showDone)} statusOf={rawStage} renderCard={rawCard} />}
        {accumulator && <RawForecastSection accumulator={accumulator} lotSizeMap={lotSizeMap} fmt={fmt} q={q} />}
      </>)}

      {store === 'rack' && (
        <>
          {hiddenNote}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 10, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('แสดงคิวภาชนะ/Packaging แบบอ่านอย่างเดียว — เลื่อนสถานะ/จ่ายที่หน้า Rack Center (เจ้าของเดียว กันแข่งกันเขียน)')}</span>
            <Link to="/rack-center" style={{ fontSize: 12, fontWeight: 800, color: 'var(--blue)', textDecoration: 'none', padding: '5px 12px', borderRadius: 8, border: '1px solid var(--blue-line)', background: 'var(--blue-dim)', whiteSpace: 'nowrap' }}>
              <Icon glyph="🗃️" size="1em" /> {tr("จัดการที่")} Rack Center →
            </Link>
          </div>
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', marginBottom: 8 }}>{tr('ภาชนะ (แร็ค/ถาด)')}</div>
          {pullFail.racks && !rackRequests.length ? <EmptyState kind="error" error={pullFail.racks} /> : vRacks.length === 0 ? <div style={{ padding: '10px 0 20px', color: 'var(--muted)', fontSize: 13 }}>{rackRequests.length === 0 ? tr('ยังไม่มีการเรียกภาชนะ') : tr('ไม่มีการเรียกภาชนะที่ค้างอยู่')}</div> : (
            <CardsOrRows table={zl === 'table'} style={{ marginBottom: 20 }}>
              {vRacks.map(r => {
                const st = RACK_STATUS[r.status] || RACK_STATUS.requested;
                return (
                  <QueueCard key={r.id} code={r.container_name || tr("ภาชนะ")} name={null}
                    qty={r.qty} unit={tr("ใบ")} qtyLabel={tr("จำนวนที่เรียก")} destination={r.line_name}
                    statusLabel={st.label} statusColor={st.color} statusBg={st.bg} statusBorder={st.border}
                    actionLabel={null} busy={busy === r.id}
                    meta={r.note || ''} />
                );
              })}
            </CardsOrRows>
          )}
          <div style={{ fontSize: 12, fontWeight: 800, color: 'var(--muted)', marginBottom: 8 }}>{tr('Packaging (จากการผลิต)')}</div>
          {pullFail.pkgs && !pkgRequests.length ? <EmptyState kind="error" error={pullFail.pkgs} /> : vPkgs.length === 0 ? <div style={{ padding: '10px 0', color: 'var(--muted)', fontSize: 13 }}>{pkgRequests.length === 0 ? tr('ยังไม่มีใบเบิก packaging') : tr('ไม่มีใบเบิก packaging ที่ค้างอยู่')}</div> : (
            <CardsOrRows table={zl === 'table'}>
              {vPkgs.map(p => {
                const issued = p.status === 'issued';
                return (
                  <QueueCard key={p.id} code={p.packaging_code} name={p.packaging_name}
                    qty={p.qty} unit="" qtyLabel={tr("จำนวนที่เบิก")} destination={p.source_line || '—'}
                    statusLabel={issued ? tr("✔ จ่ายแล้ว") : tr("รอจ่าย")} statusColor={issued ? 'var(--green)' : 'var(--amber)'}
                    statusBg={issued ? 'var(--green-dim)' : 'var(--amber-dim)'} statusBorder={issued ? 'var(--green-line)' : 'var(--amber-line)'}
                    actionLabel={null} busy={busy === p.id}
                    rows={[
                      { k: tr("สินค้า"), v: p.product_name || null },
                      { k: tr("ใบ FG"), v: p.source_prod_no || null },
                    ]} />
                );
              })}
            </CardsOrRows>
          )}
        </>
      )}

      {/* 🧪 งานชุบ — โหลดข้อมูลเอง (ใบส่งชุบ/ยอดคลัง) · ใช้คำค้น + "เฉพาะงานค้าง" ชุดเดียวกับแท็บอื่น */}
      {store === 'plating' && <PlatingBoard q={q} showDone={showDone} readOnly={readOnly} part={direction === 'out' ? 'send' : 'all'} table={zl === 'table'} />}
      {store === 'plating_in' && <PlatingBoard q={q} showDone={showDone} readOnly={readOnly} part="receive" table={zl === 'table'} />}
      {store === 'gap' && <LineIssueGapQueue embedded banner={pro ? <StoreCallSiren variant="inline" here={direction === 'out'} /> : null} />}
      {store === 'receipts' && <StockReceiptQueue key={wantAll ? q : ''} initialQ={wantAll ? q : ''} banner={pro ? <StoreCallSiren variant="inline" here={direction === 'out'} /> : null} table={zl === 'table'} />}

      {store === 'open' && <OpenOrderDemandPanel q={q} />}

      {(store === 'ext' || store === 'other') && (<>
        {hiddenNote}
        {wipSection(store) || <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)', fontSize: 13 }}>
          {tr("ยังไม่มีใบเบิก")}{store === 'ext' ? tr("ชิ้นส่วนซื้อ (3xx)") : tr("ที่เลขพาร์ทไม่เข้ากลุ่ม")} — {tr("ใบเกิดจากไลน์กด \"เบิก\" ใน")} Daily Report
        </div>}
      </>)}
  </>);

  /* พื้นที่สโตร์/พื้นที่ผลิต · วันที่/กะของรอบส่ง — จอคอมพับไว้หลังปุ่ม ตัวกรอง ⇒ แถว 2 ไม่ตกเป็นแถวที่ 3 */
  const moreFilters = (<>
      {leadFilters}
      {areaApplies && (() => {
      const lines = direction === 'out'
        ? [...wipRequests.map(r => r.line_name), ...rounds.map(r => r.line_name), ...lotRequests.map(l => l.source_line)]
        : lotRequests.map(l => l.source_line);
      const opts = [...new Set(lines.filter(Boolean).map(areaKey))].sort();
      const mats = direction === 'out'
        ? [...wipRequests.map(r => r.mat_no), ...lotRequests.map(l => l.child_mat_no)]
        : lotRequests.map(l => l.child_mat_no);
      const storeOpts = [...new Set(mats.filter(Boolean).map(storeKey))].sort();
      const sideLbl = direction === 'out' ? tr("ต้นทาง") : tr("ปลายทาง");
      return (<>
        <select value={storeSel} onChange={e => setStoreSel(e.target.value)} aria-label={`${tr("พื้นที่สโตร์")}${sideLbl}`}>
          <option value="">{sideLbl}{tr(': ทุกพื้นที่สโตร์')}</option>
          {storeOpts.map(a => <option key={a} value={a}>{sideLbl}: {a === '—' ? tr("พาร์ทที่ยังไม่ตั้งที่จัดเก็บหลัก") : a}</option>)}
        </select>
        <select value={areaSel} onChange={e => setAreaSel(e.target.value)} aria-label={direction === 'out' ? tr('พื้นที่ปลายทาง') : tr('พื้นที่ต้นทาง')}>
          <option value="">{direction === 'out' ? tr('ปลายทาง: ทุกพื้นที่ผลิต') : tr('ต้นทาง: ทุกพื้นที่ผลิต')}</option>
          {opts.map(a => <option key={a} value={a}>{direction === 'out' ? tr("ปลายทาง") : tr("ต้นทาง")}: {a === '—' ? tr("ไลน์ที่ยังไม่ผูกพื้นที่ SAP") : a}</option>)}
        </select>
      </>);
    })()}
  </>);

  if (pro) return (
    <div>
      <PageHeader
        tabs={steps && wantAll ? kindTabs : visibleStores.map(t => ({ key: t.key, label: `${tr(t.label)}`, title: tr(t.desc),
          badge: badgeOf(t.key) }))}
        tab={kind && store === 'all' ? `kind:${kind}` : store} liftTabs={steps && wantAll ? 'select' : true}
        onTab={(k) => { const own = String(k).startsWith('kind:'); setKind(own ? k.slice(5) : ''); setStore(own ? 'all' : k); }}
      />
      {/* แถบกรองเดียว · ปุ่มล้างตัวกรอง = ของกลางใน FilterBar (ตัวกรองอยู่ใน state ⇒ ส่ง onClear เมื่อมีค่าค้าง) */}
      {!ownBar && (
        <FilterBar onClear={anyFilter ? clearFilters : undefined} clearKeep={['store']}>

          {steps && (areaApplies || leadFilters) ? <FilterMore id="store-more" label="ตัวกรอง" defaultOpen={!!(areaSel || storeSel)}>{moreFilters}</FilterMore> : moreFilters}
          {leadNote}
          <SearchInput topSearch value={q} onChange={setQ} fields={tr("รหัส / ชื่อพาร์ท / ไลน์")} grow={false} toToolBar={searchHosted} />
          {steps && <select value={showDone ? 'all' : 'open'} onChange={e => setShowDone(e.target.value === 'all')} aria-label={tr('สถานะ')}>
            <option value="open">{tr('ยังไม่เสร็จ')}</option><option value="all">{tr('ทั้งหมด (รวมที่เสร็จแล้ว)')}</option>
          </select>}
          {!steps && <button type="button" aria-pressed={!showDone} onClick={() => setShowDone(v => !v)} style={{
            padding: '7px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'var(--font-body)',
            background: showDone ? 'var(--bg2)' : 'var(--accent)', color: showDone ? 'var(--text2)' : 'var(--accent-ink)',
            border: `1px solid ${showDone ? 'var(--border)' : 'var(--accent)'}`,
          }}>{showDone ? tr('ทั้งหมด (รวมที่เสร็จแล้ว)') : tr('เฉพาะงานค้าง')}</button>}
          {purpose && <><span className="spacer" /><InfoMore label={tr('หน้านี้ทำอะไร')}>{tr(purpose)}</InfoMore></>}
        </FilterBar>
      )}
      {!ownBar && <StoreCallSiren variant="inline" here={direction === 'out'} />}
      {/* ตัดยอดถัดไป · รอบค้างส่ง · คำเตือนตารางรอบ = การแจ้งเตือนของจอจ่ายออก ห้ามซ่อนในแท็บ "ทุกใบ" (27/12 user "แจ้งเตือนอย่าให้หาย") */}
      {!ownBar && kpiSlot}
      {body}
    </div>
  );

  return (
    <div style={{ padding: 16 }}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {/* แท็บ Store FG = รอบส่ง — ไม่มีรอบ active = ไม่มีอะไรให้ทำ ซ่อนไปเลย (โผล่เองเมื่อไลน์ตั้งรอบ) · audit 2026-09-07 */}
        {STORE_TABS.filter(t => (opsStores ? opsStores.includes(t.key) : !t.inOnly && !t.outOnly)
          && (t.key !== 'fg' || rounds.length > 0 || wipAllBy.fg > 0)
          && (t.key !== 'other' || wipAllBy.other > 0)).map(t => (
          <button key={t.key} onClick={() => setStore(t.key)} title={tr(t.desc)}
            style={{ padding: '10px 16px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'var(--font-body)',
              background: store === t.key ? 'var(--accent)' : 'var(--bg2)', color: store === t.key ? 'var(--accent-ink)' : 'var(--text2)',
              border: `1px solid ${store === t.key ? 'var(--accent)' : 'var(--border)'}`, display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2, minWidth: 150 }}>
            <span><Icon glyph={t.icon} size="1em" /> {tr(t.label)} {counts[t.key] > 0 && <span style={{ opacity: 0.8 }}>({counts[t.key]})</span>}</span>
            <span style={{ fontSize: 11, fontWeight: 500, opacity: 0.75 }}>{tr(t.desc)}</span>
          </button>
        ))}
      </div>

      {/* ── ค้นหา + สลับงานค้าง/ทั้งหมด (ใช้ได้ทุกแท็บ) ── */}
      <FilterBar bare style={{ marginBottom: 14 }}>
        <SearchInput topSearch value={q} onChange={setQ} fields={tr("รหัส / ชื่อพาร์ท / ไลน์")} grow={false} toToolBar={searchHosted} />
        {direction && (() => {
          const lines = direction === 'out'
            ? [...wipRequests.map(r => r.line_name), ...rounds.map(r => r.line_name), ...lotRequests.map(l => l.source_line)]
            : lotRequests.map(l => l.source_line);
          const opts = [...new Set(lines.filter(Boolean).map(areaKey))].sort();
          const mats = direction === 'out'
            ? [...wipRequests.map(r => r.mat_no), ...lotRequests.map(l => l.child_mat_no)]
            : lotRequests.map(l => l.child_mat_no);
          const storeOpts = [...new Set(mats.filter(Boolean).map(storeKey))].sort();
          const sideLbl = direction === 'out' ? tr("ต้นทาง") : tr("ปลายทาง");
          return (<>
            <select value={storeSel} onChange={e => setStoreSel(e.target.value)} aria-label={`${tr("พื้นที่สโตร์")}${sideLbl}`}>
              <option value="">{sideLbl}{tr(': ทุกพื้นที่สโตร์')}</option>
              {storeOpts.map(a => <option key={a} value={a}>{sideLbl}: {a === '—' ? tr("พาร์ทที่ยังไม่ตั้งที่จัดเก็บหลัก") : a}</option>)}
            </select>
            <select value={areaSel} onChange={e => setAreaSel(e.target.value)} aria-label={direction === 'out' ? tr('พื้นที่ปลายทาง') : tr('พื้นที่ต้นทาง')}>
              <option value="">{direction === 'out' ? tr('ปลายทาง: ทุกพื้นที่ผลิต') : tr('ต้นทาง: ทุกพื้นที่ผลิต')}</option>
              {opts.map(a => <option key={a} value={a}>{direction === 'out' ? tr("ปลายทาง") : tr("ต้นทาง")}: {a === '—' ? tr("ไลน์ที่ยังไม่ผูกพื้นที่ SAP") : a}</option>)}
            </select>
          </>);
        })()}
        <button onClick={() => setShowDone(v => !v)} style={{
          padding: '7px 14px', borderRadius: 'var(--r-md)', cursor: 'pointer', fontSize: 12, fontWeight: 700, fontFamily: 'var(--font-body)',
          background: showDone ? 'var(--bg2)' : 'var(--accent)', color: showDone ? 'var(--text2)' : 'var(--accent-ink)',
          border: `1px solid ${showDone ? 'var(--border)' : 'var(--accent)'}`,
        }}>{showDone ? tr('ทั้งหมด (รวมที่เสร็จแล้ว)') : tr('เฉพาะงานค้าง')}</button>
      </FilterBar>

      {body}

    </div>
  );
}
