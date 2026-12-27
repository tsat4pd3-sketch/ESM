import { useState, useEffect, useCallback, useMemo, useContext } from 'react';
import useRowPick from '../components/RowPick';
import { supabase, supabaseDR } from '../supabaseClient';
import { loadLinesRes } from '../utils/useProductionLines';
import { UserContext } from '../App';
import { toast } from '../components/Toast';
import { can, isActionSeeded } from '../utils/permissions';
import { mayWriteMachineKind, PERM_KIND_MACHINE } from '../utils/equipWriteGate';
import { inSectionScope, scopedLines as scopedLinesOf } from '../utils/sectionScope';
import { getLineFamilyNames } from '../utils/lineHierarchy';
import { normMat, baseOfPart } from '../utils/matResolve';
import { fetchByIds } from '../utils/fetchByIds';
import { todayLocal } from '../utils/dateFormat';
import cachedMaster from '../utils/masterCache';
import PageHeader from '../components/PageHeader';
import Page, { usePageTools } from '../components/Page';
import StdFilterBar from '../components/StdFilterBar';
import StdOverview from '../components/StdOverview';
import OpenCloseFilter from '../components/OpenCloseFilter';
import { NO_SORT, matchesSearch, sortRows } from '../utils/tableSort';
import RowFold from '../components/RowFold';
import Switch from '../components/Switch';
import { RegTable, RegSortTh, regTh, regTd, regIconBtn } from '../components/RegistryTable';   // 🗂️ ตารางทะเบียนชุดเดียวกับแท็บคลังอะไหล่ (14/12)
import SearchInput from '../components/SearchInput';
import SearchSelect from '../components/SearchSelect';
import ReadOnlyNote from '../components/ReadOnlyNote';
import useTabParam from '../utils/useTabParam';
import FixtureClassify from '../components/FixtureClassify';
import FixtureShimPanel from '../components/FixtureShimPanel';
import SpinAnnotator from '../components/SpinAnnotator';
import { Link } from 'react-router-dom';
import { saveShimPointPin } from '../utils/fixtureShimApi';
import {
  DEFAULT_POINT_KINDS, resolveFixtureParts, shotsFromPieces,
  shimStack, pointDueStatus, toolLifeStatus, n0, pointPin,
} from '../utils/fixturePoints';

import NoticeBar from '../components/NoticeBar';
import { tr } from '../utils/i18n';
import { askConfirm } from '../utils/askConfirm';
import Icon from '../components/Icon';
import Field, { useFieldCheck } from '../components/Field';

/* กฎค่าผิด/ถูกของฟอร์ม (UI §6.63) — เดิมพิมพ์ตัวหนังสือในช่องเลข = เก็บเป็นว่างเงียบๆ */
const POINT_RULES = { point_no: { required: true }, baseline_shim_mm: { num: true }, max_shim_mm: { num: true, min: 0 },
  interval_days: { int: true, min: 0 }, interval_cycles: { int: true, min: 0 }, expected_life_cycles: { int: true, min: 0 } };
const TPL_RULES = { kind: { required: true }, n: { required: true, int: true, min: 1, max: 60 } };
const jigImgUrl = (path) => supabaseDR.storage.from('jig-images').getPublicUrl(path).data.publicUrl;

/* ═══════════════════════════════════════════════════════════════
   🧩 ทะเบียนจิ๊ก/ฟิกเจอร์ + Shim Record — /fixture
   ออกแบบเต็ม + กฎเหล็ก 11 ข้อ: docs/FIXTURE-SHIM-DESIGN.md

   4 แท็บ (useTabParam):
     📋 ทะเบียนจุด — จุดปรับ/จุดอ้างอิงของฟิกเจอร์ + baseline + เกณฑ์ + ความถี่ 2 แกน
     🔧 บันทึกชิม  — งานประจำวันของช่าง (ค่ารวมคือความจริง)
     📊 สถานะ      — จุดที่ถึงกำหนด/ใกล้ตัน ทุกฟิกเจอร์ใน scope
     ⚙️ จัดชนิด    — เฟส 0: ติ๊กเครื่องที่จริงๆ เป็นจิ๊กให้เป็น equipment_kind='jig'

   ⚠️ ตัวตนฟิกเจอร์อยู่ `machines` (equipment_kind='jig') — **ห้ามสร้างทะเบียนใหม่**
      หน้านี้ต่อยอดด้วย fixture_points / fixture_shim_events (pattern เดียวกับ equipment_die)

   ⚠️ shot สะสม = **ค่าประมาณจากยอดผลิตของพาร์ทที่ฟิกเจอร์จับ** ไม่ใช่ตัวนับที่เครื่อง
      ต้องเขียนกำกับบนจอเสมอ · จับคู่พาร์ทไม่ได้ = null (ไม่รู้) ห้ามตีเป็น 0
═══════════════════════════════════════════════════════════════ */

const TABS = [
  { k: 'status',   icon: '📊', label: 'ภาพรวม' },   // 24/12 ui-standard §4 — รวมแท็บ "สถานะ" เดิม (คีย์เดิม ลิงก์เก่าใช้ได้)
  { k: 'points',   icon: '📋', label: 'ทะเบียนจุด' },
  { k: 'shim',     icon: '🔧', label: 'บันทึกชิม' },
  { k: 'classify', icon: '⚙️', label: 'จัดชนิดอุปกรณ์' },
];

const inp = {
  width: '100%', padding: '7px 10px', borderRadius: 8, border: '1px solid var(--border)',
  background: 'var(--bg)', color: 'var(--text)', fontSize: 13, boxSizing: 'border-box',
};
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 10, padding: 14 };
const Blank = () => <span style={{ color: 'var(--amber)', fontWeight: 700 }} data-tip={tr('ยังไม่ได้กรอก')}>—</span>;

const emptyPoint = {
  id: null, point_no: '', kind_code: 'locator_pin', name: '',
  baseline_shim_mm: '', baseline_at: '', max_shim_mm: '',
  interval_days: '', interval_cycles: '', expected_life_cycles: '', note: '',
};

export default function FixtureRegistry() {
  const { role, lineId: userLineId, sections: scopeSecs, fullName, scopeIdx, mtnTeams } = useContext(UserContext);
  const canManage = can('fixture_point', 'manage', role);
  const canRecord = can('fixture_shim', 'record', role);
  const canApprove = can('fixture_shim', 'approve', role);
  const canClassify = can('machines', 'edit', role);
  /* 🔒 09/12 — แท็บ "เปลี่ยนชนิด" เขียน `machines.equipment_kind` เป็นชุด ⇒ ตั้งเป็น `machine` ได้
     ต้องผ่านด่านเดียวกับหน้าทะเบียนเครื่องจักร (ของกลาง `utils/equipWriteGate.js`)
     ไม่งั้นด่านที่ MachineDatabase เป็นด่านหลอก — เลี่ยงได้ด้วยการมาตั้งชนิดที่หน้านี้แทน */
  const mcGate = useMemo(() => mayWriteMachineKind({
    role, teams: mtnTeams, seeded: isActionSeeded(PERM_KIND_MACHINE.resource, PERM_KIND_MACHINE.action),
    hasPerm: can(PERM_KIND_MACHINE.resource, PERM_KIND_MACHINE.action, role), fallback: canClassify,
  }), [role, mtnTeams, canClassify]);
  /* ⚠️ param ชื่อ `fx` ไม่ใช่ `tab` — หน้านี้ถูก embed เป็นแท็บใน `/equipment` (2026-09-22)
     ซึ่งกิน `?tab=` ไปแล้ว · แท็บซ้อนแท็บต้องคนละ param (UI-CONVENTIONS §6.8)
     ลิงก์เก่า `/fixture?tab=shim` ยังใช้ได้ — App.jsx แปลงให้ตอน redirect */
  const [tab, setTab] = useTabParam(TABS.map(t => t.k), 'status', 'fx');

  const [lines, setLines] = useState([]);
  const [machines, setMachines] = useState([]);   // ทุกชนิด (ใช้แท็บจัดชนิด)
  const [jigsShadow, setJigsShadow] = useState([]);
  const [imgJigIds, setImgJigIds] = useState(() => new Set());   // jigs.id ที่มีรูปเครื่อง (ปักหมุดได้)
  const [closed, setClosed] = useState(false);   // 🔀 ทะเบียนกรองแค่ เปิด/ปิด (UI §6.73) · ความครบของข้อมูลอยู่แท็บสถานะ
  const [closedMc, setClosedMc] = useState([]);  // JIG ที่ปิดใช้งาน — โหลดเมื่อกด "ปิด" เท่านั้น
  const [sort, setSort] = useState(NO_SORT);   // 🔤 เรียงจากหัวคอลัมน์
  const [mapKeys, setMapKeys] = useState(() => new Set());
  const [products, setProducts] = useState([]);
  const [kinds, setKinds] = useState(DEFAULT_POINT_KINDS);
  // ฟอร์ม "สร้างจุดจากแม่แบบ" — แทน window.prompt 3 ชั้นที่ต้องพิมพ์รหัสชนิดเอง (audit #31 · 2026-09-07) · null = ปิด
  const [tpl, setTpl] = useState(null);
  const [points, setPoints] = useState([]);
  const [allPoints, setAllPoints] = useState([]);  // ทุกฟิกเจอร์ (แท็บสถานะ)
  const [loading, setLoading] = useState(true);
  const [dataWarn, setDataWarn] = useState('');
  const [fxId, setFxId] = useState('');
  const [pointId, setPointId] = useState('');
  const [shot, setShot] = useState({ shots: null, assumed: false, note: '' });
  const [editing, setEditing] = useState(null);
  const ptFc = useFieldCheck(editing, POINT_RULES);
  const tplFc = useFieldCheck(tpl, TPL_RULES);
  const [q, setQ] = useState('');
  /* 📍 หมุดจุดชิมบนรูปเครื่อง (2026-09-08) — รูปเป็นของ PM Setup (jig_images ผูกกับแถวเงา jigs.id)
     ที่นี่แค่ "ปักหมุด" ลง fixture_points.x_pos/y_pos/image_id · จุดที่ผูก checkpoint_id ไว้ยืมหมุดของจุดตรวจ PM ได้ (pointPin) */
  const [frames, setFrames] = useState([]);       // [{ _key:id, _preview:url }]
  const [frameIdx, setFrameIdx] = useState(0);
  const [armPoint, setArmPoint] = useState('');   // point id ที่กำลังรอคลิกวางตำแหน่ง
  const [cpById, setCpById] = useState({});       // jig_checkpoints ของ fixture นี้ที่มีหมุด (สำหรับจุดที่ผูก checkpoint_id)

  // ── โหลด master ──────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    const warn = [];
    const [ln, mc, jg, mp, pr, kd, fp, ji] = await Promise.all([
      loadLinesRes(),   // 25/09: เดิม cachedMaster('fx_lines') คีย์ของตัวเอง → ใช้ cache ไลน์กลางร่วมทั้งแอป
      supabaseDR.from('machines')
        .select('id, machine_no, machine_name, line_name, equipment_kind, equipment_category, is_active, pieces_per_cycle')
        .eq('is_active', true).order('machine_no'),
      supabaseDR.from('jigs').select('id, machine_id, part_no, part_name, line_name'),
      supabase.from('machine_points').select('machine_no'),
      cachedMaster('fx_products', () => supabaseDR.from('dr_products')
        .select('mat_no, p_no, name, line_name, is_active').eq('is_active', true)),
      supabaseDR.from('fixture_point_kinds').select('*').eq('is_active', true).order('sort_order'),
      supabaseDR.from('fixture_points').select('*').eq('is_active', true).order('sort_order'),
      supabaseDR.from('jig_images').select('jig_id'),   // แค่รู้ว่าตัวไหนมีรูป — ป้าย 📷 ให้เลือกตัวที่ปักหมุดได้ก่อน
    ]);

    if (ln.error) warn.push(tr("ไลน์"));
    if (mc.error) warn.push(tr("เครื่องจักร"));
    if (pr.error) warn.push(tr("สินค้า"));
    if (fp.error) warn.push(tr("ทะเบียนจุด"));
    setLines(ln.data || []);
    setMachines(mc.data || []);
    setJigsShadow(jg.data || []);
    setMapKeys(new Set((mp.data || []).map(r => String(r.machine_no ?? '').trim().toUpperCase())));
    setProducts(pr.data || []);
    if (kd.data?.length) setKinds(kd.data);
    setAllPoints(fp.data || []);
    setImgJigIds(new Set((ji.data || []).map(r => r.jig_id)));
    setDataWarn(warn.length ? `${tr("โหลดไม่สำเร็จ")}: ${warn.join(' · ')} — ${tr("ตัวเลขบางส่วนอาจไม่ครบ")}` : '');
    setLoading(false);
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    if (!closed) return undefined;
    let alive = true;
    supabaseDR.from('machines')
      .select('id, machine_no, machine_name, line_name, equipment_kind, equipment_category, is_active, pieces_per_cycle')
      .eq('is_active', false).eq('equipment_kind', 'jig').order('machine_no')
      .then(({ data, error }) => {
        if (!alive) return;
        if (error) { toast.error(`${tr('โหลดไม่สำเร็จ')}: ${error.message}`); return; }
        setClosedMc(data || []);
      });
    return () => { alive = false; };
  }, [closed]);

  // ── scope (pattern มาตรฐาน) ──────────────────────────────────────────────
  /* 🔴 ชื่อ const ห้ามชนกับฟังก์ชันที่ import มา แล้วเรียกตัวนั้นข้างใน = **TDZ จอขาวทั้งหน้า**
     (`ReferenceError: Cannot access 'scopedLines' before initialization` — เกิดจริง 25-26/10
      กับทุกบัญชีที่ไม่ใช่ leader และมีขอบเขตส่วนงาน · crashsweep จับไม่ได้เพราะ mock ใช้ `sections: []`)
     ⇒ เรียกของกลางผ่านชื่อ alias เสมอ · มีด่าน `no-shadowed-import-call` */
  /* 🔭 ของกลาง `scopedLines()` ตัวเดียว (QC audit 09/11) — สูตรที่เคยก๊อปไว้ที่นี่ให้ leader
     เห็นแค่ครอบครัวไลน์ตัวเอง = แคบกว่าที่ `profiles` ตั้ง (กฎ 26/10: ไลน์ตัวเอง ∪ ส่วนงานที่กำกับ) */
  const scopedLines = useMemo(() => {
    const out = scopedLinesOf({ role, lineId: userLineId, sections: scopeSecs, lines, scopeIdx });
    return out.length ? out : lines;   // กรองแล้วไม่เหลือ = ไม่กรอง (หน่วยงานสนับสนุนไม่มีไลน์)
  }, [lines, role, userLineId, scopeSecs, scopeIdx]);
  const scopeNames = useMemo(() => new Set(scopedLines.map(l => l.name)), [scopedLines]);
  const scopeOn = scopedLines.length !== lines.length;
  const inScope = useCallback((n) => !scopeOn || scopeNames.has(n), [scopeOn, scopeNames]);

  const fixtures = useMemo(
    () => machines.filter(m => m.equipment_kind === 'jig' && inScope(m.line_name)),
    [machines, inScope],
  );
  const closedFixtures = useMemo(() => closedMc.filter(m => inScope(m.line_name)), [closedMc, inScope]);
  const shadowByMachine = useMemo(() => Object.fromEntries(jigsShadow.map(j => [j.machine_id, j])), [jigsShadow]);
  const hasImg = useCallback((f) => { const sh = shadowByMachine[f.id]; return !!(sh && imgJigIds.has(sh.id)); }, [shadowByMachine, imgJigIds]);
  /* 📍 "ฟิกเจอร์ตัวไหนลงจุดชิมแล้ว" (20/11 · user ทัก "ทำไม jig/fixture ข้อมูลไม่ขึ้นเลย")
     วัดจริงตอนนั้น: ฟิกเจอร์ 217 ตัว **ลงจุดแล้วแค่ 6 ตัว** (จุดที่เปิดใช้ 18 จุด)
     ⇒ คนเปิดมาเจอ "ยังไม่มีจุด" เกือบทุกตัว แล้วนึกว่าจอพัง ทั้งที่จอบอกความจริง
     🔴 จอต้องบอก **ความครบของทะเบียนทั้งระบบ** ไม่ใช่ปล่อยให้ไล่เลือกทีละตัวเอง
        (กฎความซื่อสัตย์ของจอ — "ว่าง" 2 ความหมาย: ยังไม่ลง vs เลือกผิดตัว) */
  const ptsCountOf = useCallback((f) => allPoints.filter(p => p.machine_id === f.id).length, [allPoints]);
  const hasPts = useCallback((f) => ptsCountOf(f) > 0, [ptsCountOf]);
  const withPtsCount = useMemo(() => fixtures.filter(hasPts).length, [fixtures, hasPts]);
  const shownFixtures = useMemo(() => {
    /* ช่องค้นหาเดียวเทียบทุกคอลัมน์ในตาราง (ui-standard §5 · 24/12) */
    const out = (closed && tab === 'points' ? closedFixtures : fixtures)
      .filter(f => matchesSearch(q, [f.machine_no, f.machine_name, f.line_name, ptsCountOf(f)]));
    /* ลำดับเดิมของหน้า: ตัวที่ลงจุดแล้วขึ้นก่อน → แล้วตัวที่มีรูป (ปักหมุดได้ทันที) — ไม่ตัดตัวอื่นทิ้ง */
    const base = [...out].sort((a, b) => (hasPts(b) - hasPts(a)) || (hasImg(b) - hasImg(a))
      || String(a.machine_no).localeCompare(String(b.machine_no)));
    return sortRows(base, sort, {
      no: f => f.machine_no, name: f => f.machine_name, line: f => f.line_name,
      pts: ptsCountOf,
    });
  }, [fixtures, closedFixtures, closed, tab, q, sort, hasImg, hasPts, ptsCountOf]);
  const withImgCount = useMemo(() => fixtures.filter(hasImg).length, [fixtures, hasImg]);
  /* 📷📍 ตัวกรอง "เฉพาะที่มีรูป / ลงจุดแล้ว" อยู่แท็บภาพรวม (25/12) — แท็บทะเบียนกรองแค่ เปิด/ปิด (UI §6.73) */
  const openPoints = (f) => { setFxId(f.id); setTab('points'); };
  const [onlyWithImg, setOnlyWithImg] = useState(false);
  const [onlyWithPts, setOnlyWithPts] = useState(false);
  const readyFixtures = useMemo(() => fixtures.filter(f => (!onlyWithImg || hasImg(f)) && (!onlyWithPts || hasPts(f)))
    .sort((a, b) => (hasPts(b) - hasPts(a)) || (hasImg(b) - hasImg(a)) || String(a.machine_no).localeCompare(String(b.machine_no))),
  [fixtures, onlyWithImg, onlyWithPts, hasImg, hasPts]);

  const fx = useMemo(() => fixtures.find(f => f.id === fxId) || closedFixtures.find(f => f.id === fxId) || null, [fixtures, closedFixtures, fxId]);
  const shadow = useMemo(() => jigsShadow.find(j => j.machine_id === fxId) || null, [jigsShadow, fxId]);
  const partInfo = useMemo(
    () => resolveFixtureParts(shadow?.part_no, products, { normMat, baseOfPart }),
    [shadow, products],
  );

  // จุดของฟิกเจอร์ที่เลือก
  useEffect(() => {
    setPoints(allPoints.filter(p => p.machine_id === fxId));
    setPointId('');
  }, [allPoints, fxId]);

  // รูปเครื่อง + จุดตรวจ PM ที่มีหมุด ของ fixture ที่เลือก (ผ่านแถวเงา jigs)
  useEffect(() => {
    let dead = false;
    setFrames([]); setFrameIdx(0); setArmPoint(''); setCpById({});
    if (!shadow?.id) return;
    (async () => {
      const [{ data: imgs }, { data: cls }] = await Promise.all([
        supabaseDR.from('jig_images').select('id, image_path, sort').eq('jig_id', shadow.id).order('sort'),
        supabaseDR.from('checklists').select('id').eq('equipment_id', shadow.id),
      ]);
      if (dead) return;
      setFrames((imgs || []).map(im => ({ _key: im.id, _preview: jigImgUrl(im.image_path) })));
      const clIds = (cls || []).map(c => c.id);
      if (clIds.length) {
        const { data: cps } = await supabaseDR.from('jig_checkpoints').select('id, name, x_pos, y_pos, image_id').in('checklist_id', clIds).not('x_pos', 'is', null);
        if (!dead) setCpById(Object.fromEntries((cps || []).map(c => [c.id, c])));
      }
    })();
    return () => { dead = true; };
  }, [shadow?.id]);

  const placePin = async (x, y) => {
    if (!armPoint) return;
    const imageId = frames[frameIdx]?._key ?? null;
    const res = await saveShimPointPin(armPoint, { x, y, imageId }, fullName);
    if (!res.ok) return toast.error(`${tr("ปักหมุดไม่สำเร็จ")}: ${res.error}`);
    toast.success(tr("ปักหมุดแล้ว"));
    setArmPoint('');
    load();
  };
  const removePin = async (pid) => {
    if (!await askConfirm(tr("ถอนหมุดของจุดนี้ออกจากรูป? (ข้อมูลชิมไม่หาย)"))) return;
    const res = await saveShimPointPin(pid, null, fullName);
    if (!res.ok) return toast.error(`${tr("ถอนหมุดไม่สำเร็จ")}: ${res.error}`);
    load();
  };

  // ── shot สะสม (ค่าประมาณจากยอดผลิตของพาร์ทที่จับ) ────────────────────────
  useEffect(() => {
    let dead = false;
    (async () => {
      if (!fx || !partInfo.mats.length) {
        setShot({ shots: null, assumed: false,
                  note: !fx ? '' : partInfo.status === 'empty'
                    ? 'ยังไม่ได้ระบุพาร์ทที่ฟิกเจอร์นี้จับ (ตั้งที่ทะเบียนอุปกรณ์ PM)'
                    : 'จับคู่พาร์ทกับระบบสินค้าไม่ได้ — ยังนับ shot ไม่ได้' });
        return;
      }
      const { rows, error, truncated } = await fetchByIds(
        partInfo.mats,
        (part) => supabaseDR.from('prod_orders')
          .select('mat_no, qty, qty_ok, qty_actual, status')
          .in('mat_no', part).eq('status', 'confirmed'),
      );
      if (dead) return;
      if (error) {
        setShot({ shots: null, assumed: false, note: `${tr("นับ shot ไม่ได้")}: ${error}` });
        return;
      }
      const pieces = rows.reduce((s, o) => s + Number(o.qty_ok ?? o.qty ?? 0), 0);
      const { shots, assumed } = shotsFromPieces(pieces, fx.pieces_per_cycle);
      setShot({
        shots, assumed,
        note: [
          `ประมาณจากยอดผลิต ${pieces.toLocaleString()} ชิ้น`,
          partInfo.status === 'partial' ? '⚠ จับคู่พาร์ทได้บางส่วน' : '',
          truncated ? '⚠ ข้อมูลถูกตัด ยอดอาจต่ำกว่าจริง' : '',
        ].filter(Boolean).join(' · '),
      });
    })();
    return () => { dead = true; };
  }, [fx, partInfo]);

  // ── บันทึกจุด ────────────────────────────────────────────────────────────
  const savePoint = async () => {
    if (!editing || !fx) return;
    const no = editing.point_no.trim();
    if (!ptFc.attempt()) return;
    const payload = {
      machine_id: fx.id, point_no: no, kind_code: editing.kind_code || null,
      name: editing.name.trim() || null,
      baseline_shim_mm: n0(editing.baseline_shim_mm),
      baseline_at: editing.baseline_at || null,
      max_shim_mm: n0(editing.max_shim_mm),
      interval_days: n0(editing.interval_days),
      interval_cycles: n0(editing.interval_cycles),
      expected_life_cycles: n0(editing.expected_life_cycles),
      note: editing.note.trim() || null,
      updated_by_name: fullName || null,
    };
    if (!editing.id && payload.baseline_shim_mm != null && !payload.baseline_at) {
      payload.baseline_at = todayLocal();   // ⚠️ ห้าม toISOString().slice(0,10) — UTC ทำให้ 00:00-06:59 ไทยได้วันก่อนหน้า
      payload.baseline_by = fullName || null;
      payload.current_shim_mm = payload.baseline_shim_mm;   // เริ่มต้น = baseline
    }
    const q2 = editing.id
      ? supabaseDR.from('fixture_points').update(payload).eq('id', editing.id).select('id')
      : supabaseDR.from('fixture_points').insert(payload).select('id');
    const { data, error } = await q2;
    if (error) {
      return toast.error(error.code === '23505'
        ? `${tr("เลขจุด")} "${no}" ${tr("ซ้ำกับจุดที่มีอยู่แล้วในฟิกเจอร์นี้")}`
        : `${tr("บันทึกไม่สำเร็จ")}: ${error.message}`);
    }
    if (!data?.length) return toast.error(tr("บันทึกไม่สำเร็จ — ไม่มีแถวถูกเขียน"));
    toast.success(tr("บันทึกจุดแล้ว"));
    setEditing(null);
    load();
  };

  // เปิดฟอร์มแม่แบบ — ชนิดจุดเลือกจาก fixture_point_kinds (select เดียวกับฟอร์มจุด) ไม่ต้องพิมพ์รหัสเอง
  const genTemplate = () => {
    if (!fx) return;
    const kind = kinds.some(k => k.code === 'locator_pin') ? 'locator_pin' : (kinds[0]?.code || '');
    setTpl({ kind, n: 6, prefix: kind === 'locator_pin' ? 'L' : 'P' });
  };
  const runTemplate = async () => {
    if (!fx || !tpl) return;
    if (!tplFc.attempt()) return;
    const kind = tpl.kind;
    const k = kinds.find(x => x.code === kind);
    if (!k) return toast.error(tr("เลือกชนิดจุด"));
    const n = Number(tpl.n);
    const prefix = String(tpl.prefix || '').trim() || 'P';

    const exist = new Set(points.map(p => p.point_no));
    const rows = [];
    for (let i = 1; i <= n; i++) {
      const no = `${prefix}${i}`;
      if (exist.has(no)) continue;
      rows.push({
        machine_id: fx.id, point_no: no, kind_code: kind,
        interval_days: k.default_interval_days ?? null,
        interval_cycles: k.default_interval_cycles ?? null,
        expected_life_cycles: k.default_life_cycles ?? null,
        sort_order: i, updated_by_name: fullName || null,
      });
    }
    if (!rows.length) return toast.info(tr("มีจุดเหล่านี้อยู่แล้วทั้งหมด"));
    const { data, error } = await supabaseDR.from('fixture_points').insert(rows).select('id');
    if (error) return toast.error(`${tr("สร้างไม่สำเร็จ")}: ${error.message}`);
    toast.success(`${tr("สร้าง")} ${data?.length ?? 0} ${tr("จุด — อย่าลืมกรอก baseline ของแต่ละจุด")}`);
    setTpl(null);
    load();
  };

  const copyFrom = async () => {
    if (!fx) return;
    const others = fixtures.filter(f => f.id !== fx.id && allPoints.some(p => p.machine_id === f.id));
    if (!others.length) return toast.error(tr("ยังไม่มีฟิกเจอร์ตัวอื่นที่ลงจุดไว้"));
    const pick = window.prompt(
      `${tr("คัดลอกชุดจุดจากฟิกเจอร์ไหน? (พิมพ์เลขเครื่อง")})\n\n${others.map(o => o.machine_no).join(', ')}`,
      others[0].machine_no,
    );
    const src = others.find(o => o.machine_no === String(pick || '').trim());
    if (!src) return;
    const exist = new Set(points.map(p => p.point_no));
    const rows = allPoints.filter(p => p.machine_id === src.id && !exist.has(p.point_no)).map(p => ({
      machine_id: fx.id, point_no: p.point_no, kind_code: p.kind_code, name: p.name,
      max_shim_mm: p.max_shim_mm, interval_days: p.interval_days,
      interval_cycles: p.interval_cycles, expected_life_cycles: p.expected_life_cycles,
      sort_order: p.sort_order, updated_by_name: fullName || null,
      // ⚠️ ไม่คัดลอก baseline/current — เป็นค่าเฉพาะตัวของฟิกเจอร์แต่ละตัว ต้องวัดเอง
    }));
    if (!rows.length) return toast.info(tr("ไม่มีจุดใหม่ให้คัดลอก"));
    const { data, error } = await supabaseDR.from('fixture_points').insert(rows).select('id');
    if (error) return toast.error(`${tr("คัดลอกไม่สำเร็จ")}: ${error.message}`);
    toast.success(`${tr("คัดลอก")} ${data?.length ?? 0} ${tr("จุด (ไม่รวม baseline — ต้องวัดของตัวเอง")})`);
    load();
  };

  const removePoint = async (p) => {
    if (!await askConfirm(`${tr("ปิดใช้งานจุด")} ${p.point_no}?\n${tr("ประวัติชิมยังอยู่ครบ")}`)) return;
    // ⚠️ RLS ปฏิเสธ UPDATE = 0 แถว ไม่มี error (กฎเหล็กข้อ 2) → ต้อง .select() แล้วนับแถว
    const { data, error } = await supabaseDR.from('fixture_points')
      .update({ is_active: false, updated_by_name: fullName || null }).eq('id', p.id).select('id');
    if (error) return toast.error(`${tr("ลบไม่สำเร็จ")}: ${error.message}`);
    if (!data?.length) return toast.error(tr("ลบไม่สำเร็จ — ไม่มีแถวถูกเขียน (สิทธิ์ไม่พอ?)"));
    toast.success(tr("ปิดใช้งานจุดแล้ว"));
    load();
  };

  // ── สถานะรวม (แท็บ 📊) ───────────────────────────────────────────────────
  const statusRows = useMemo(() => {
    const byId = new Map(fixtures.map(f => [f.id, f]));
    return allPoints
      .filter(p => byId.has(p.machine_id))
      .map(p => {
        const st = shimStack(p);
        const due = pointDueStatus(p, { nowMs: Date.now() });
        return { p, fx: byId.get(p.machine_id), st, due };
      })
      .filter(r => r.st.level === 'over' || r.st.level === 'warn' || r.due.due || r.due.level === 'soon')
      .sort((a, b) => {
        const rank = (r) => (r.st.level === 'over' ? 0 : r.due.due ? 1 : r.st.level === 'warn' ? 2 : 3);
        return rank(a) - rank(b);
      });
  }, [allPoints, fixtures]);
  const overCount = statusRows.filter(r => r.st.level === 'over').length;

  const pick = useRowPick(shownFixtures);
  usePageTools(!fx && (tab === 'points' || tab === 'shim') ? [pick.tool('edit', f => setFxId(f.id))].filter(Boolean) : null);

  const kindMeta = useCallback((c) => kinds.find(k => k.code === c) || { label: c || '—', icon: '•' }, [kinds]);

  return (
    <Page>
      {/* 🧩 embedded — เป็นแท็บของ `/equipment` · อยู่ใน <Hub> ⇒ PageHeader ไม่วาดชื่อหน้าซ้ำ เหลือแถบแท็บย่อย `?fx=`
          🔴 prop ชื่อ `tab` ไม่ใช่ `activeTab` — เดิมส่งผิดชื่อ ⇒ **แท็บไม่เคยไฮไลต์เลยสักอัน**
             (PageHeader ไม่มี `activeTab` มันเลยอ่าน `tab` ได้ undefined เงียบๆ · แก้ 22/09) */}
      <PageHeader title="JIG / Fixture"
        tabs={TABS.map(t => ({ key: tr(t.k), label: `${tr(t.label)}` }))}
        tab={tab} onTab={setTab}
        tools={[
          { key: 'refresh', onClick: load },
          ...(canManage && fx && tab === 'points' ? [{ key: 'add', label: 'เพิ่มจุด', onClick: () => setEditing({ ...emptyPoint }) }] : []),
        ]}
      />

      {/* เลือกฟิกเจอร์ — ใช้ร่วม 2 แท็บแรก
          🔴 แถบกรองต้องเป็น **การ์ดของตัวเอง เป็นลูกตัวแรกใต้แถบแท็บ** (UI-STANDARD §2.1 ระยะ 16px
             + §3.1 "แถบกรอง = การ์ด 1 แถบ") — เดิมซ้อนอยู่ในการ์ดเดียวกับรายละเอียดฟิกเจอร์
             ⇒ stdsweep วัดระยะแท็บ→แถบกรองได้ 75px (มาตรฐาน 16) · แก้ 08/10 */}
      {(tab === 'points' || tab === 'shim') && (
        <>
          {/* 🗂️ 14/12 (คำสั่ง user "jig list ควรขึ้นตารางแบบ spare part") — เลิก dropdown เลือกทีละตัว
              ยังไม่เลือก = ตารางรายชื่อ JIG (ข้างล่าง) · เลือกแล้ว = แถบบอกตัวที่เปิดอยู่ + ปุ่มกลับไปรายการ */}
          <StdFilterBar crumbs={[
            { label: 'JIG / Fixture' },
            { label: TABS.find(t => t.k === tab)?.label, onClick: () => setFxId('') },
            ...(fx ? [{ label: [fx.machine_no, fx.machine_name, fx.line_name && `(${fx.line_name})`].filter(Boolean).join(' '), keep: true }] : []),
          ]}>
            {fx ? (
              <button type="button" className="pg-btn" onClick={() => setFxId('')}>{tr('‹ รายการ JIG')}</button>
            ) : (
              <>
                <SearchInput value={q} onChange={setQ} fields={tr('ทุกคอลัมน์ในตาราง')} />
                {scopeOn && <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>{tr('เห็นเฉพาะส่วนงานของคุณ')}</span>}
                {tab === 'points' && <OpenCloseFilter closed={closed} onChange={setClosed} />}
              </>
            )}
          </StdFilterBar>

          {!fx && !loading && (fixtures.length > 0 || closed) && (
            <>
              <RegTable sortable minWidth={760}>
                <thead><tr>
                  <RegSortTh k="no" sort={sort} onSort={setSort}>{tr('หมายเลข')}</RegSortTh>
                  <RegSortTh k="name" sort={sort} onSort={setSort}>{tr('ชื่อ')}</RegSortTh>
                  <RegSortTh k="line" sort={sort} onSort={setSort}>{tr('ไลน์')}</RegSortTh>
                  <RegSortTh k="pts" sort={sort} onSort={setSort} align="right">{tr('จุดชิม')}</RegSortTh>
                  {!pick.on && <th style={{ ...regTh, width: 60 }}></th>}
                </tr></thead>
                <tbody>
                  {/* เรียง: ลงจุดแล้วขึ้นก่อน → มีรูป → เลข (ลำดับเดิมของ dropdown) · กดแถว = เปิดจุดชิมของตัวนั้น */}
                  <RowFold rows={shownFixtures} max={50} unit={tr('รายการ')} colSpan={5}>{f => {
                    const n = ptsCountOf(f);
                    return (
                      <tr key={f.id} {...(pick.on ? pick.row(f, x => setFxId(x.id)) : { onClick: () => setFxId(f.id) })} style={{ cursor: 'pointer' }}>
                        <td style={{ ...regTd, fontWeight: 800, fontFamily: 'monospace', fontSize: 13.5, whiteSpace: 'nowrap' }}>{f.machine_no || <span style={{ color: 'var(--muted)', fontWeight: 400 }}>—</span>}</td>
                        <td style={regTd}>{f.machine_name || <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                        <td style={{ ...regTd, fontSize: 11.5 }}>{f.line_name || <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                        <td style={{ ...regTd, textAlign: 'right' }}>{n}</td>
                        {!pick.on && <td style={{ ...regTd, whiteSpace: 'nowrap' }}>
                          <button className="tbtn" data-tip={tr('เปิดจุดชิมของตัวนี้')} onClick={(e) => { e.stopPropagation(); setFxId(f.id); }} style={regIconBtn}>{tr('เปิด ›')}</button>
                        </td>}
                      </tr>
                    );
                  }}</RowFold>
                  {!shownFixtures.length && (
                    <tr><td colSpan={5} style={{ ...regTd, textAlign: 'center', color: 'var(--muted)', padding: 24 }}>{tr('ไม่พบ JIG ตามเงื่อนไขที่กรอง')}</td></tr>
                  )}
                </tbody>
              </RegTable>
            </>
          )}

          {fx && (
            <div style={{ ...card, marginBottom: 12, display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 12, color: 'var(--muted)' }}>
              <span>{tr('พาร์ทที่จับ:')} {shadow?.part_no ? <b style={{ color: 'var(--text)' }}>{shadow.part_no}</b> : <Blank />}</span>
              <span>
                shot {tr("สะสม")}: {shot.shots == null
                  ? <span style={{ color: 'var(--amber)', fontWeight: 700 }}>{tr('ยังนับไม่ได้')}</span>
                  : <b style={{ color: 'var(--text)' }}>{shot.shots.toLocaleString()}</b>}
                {shot.note && <span style={{ marginLeft: 6 }}>· {shot.note}</span>}
              </span>
              <span>{tr('ชิ้นต่อ 1 ครั้ง:')} {fx.pieces_per_cycle ?? <span style={{ color: 'var(--amber)' }}>{tr('ยังไม่ตั้ง (ถือว่า 1)')}</span>}</span>
            </div>
          )}
        </>
      )}

      {/* 🔴 ลำดับมาตรฐาน: ชื่อหน้า → แท็บ → แถบกรอง → **เนื้อหา** (UI-STANDARD §2.1)
          แถบเตือน "โหลดไม่ครบ" เป็นเนื้อหา ⇒ อยู่ใต้แถบกรอง · เดิมอยู่ระหว่างแท็บกับแถบกรอง
          ⇒ stdsweep วัดระยะแท็บ→แถบกรองได้ 75px เวลาที่แถบเตือนโผล่ (แก้ 08/10)
          ⚠️ ยังอยู่บนสุดของเนื้อหา — คนต้องเห็นก่อนเชื่อตัวเลขด้านล่าง */}
      {dataWarn && (
        <NoticeBar tone="bad" style={{ marginBottom: 12 }}>
          {dataWarn}
        </NoticeBar>
      )}

      {loading ? (
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>
      ) : tab === 'classify' ? (
        <>
          <ReadOnlyNote show={!canClassify} role={role} what={tr("เปลี่ยนชนิดอุปกรณ์")} permKey="machines:edit" />
          <FixtureClassify machines={machines} mapKeys={mapKeys} canEdit={canClassify}
                           machineKindOk={mcGate.ok} machineKindBlockText={mcGate.text}
                           lines={lines} onSaved={load} />
        </>
      ) : tab === 'status' ? (
        <>
          <StdFilterBar crumbs={[{ label: 'JIG / Fixture' }, { label: 'ภาพรวม' }]} />
          <StdOverview heading={tr("จุดที่ต้องดูแล — เกินเพดานชิม · ถึงกำหนดตรวจ · ใกล้ครบ · จากทุกฟิกเจอร์ในขอบเขตของคุณ")} tiles={[
            { label: 'JIG / Fixture', value: fixtures.length, unit: tr('ตัว') },
            { label: 'ลงจุดชิมแล้ว', value: withPtsCount, unit: tr('ตัว'),
              ...(fixtures.length ? { note: `${Math.floor(withPtsCount / fixtures.length * 100)}% ${tr('ของทั้งหมด')}`, tone: withPtsCount < fixtures.length ? 'warn' : 'ok' } : null) },
            { label: 'มีรูปเครื่อง', value: withImgCount, unit: tr('ตัว') },
            { label: 'จุดที่ต้องดูแล', value: statusRows.length, unit: tr('จุด'),
              ...(overCount ? { note: `${tr('เกินเพดาน')} ${overCount} ${tr('จุด')}`, tone: 'bad' } : null) },
          ]}>
          {!statusRows.length ? (
            <div style={{ background: 'var(--green-dim)', border: '1px solid var(--green-line)',
                          borderRadius: 'var(--r-md)', padding: '14px 16px', fontSize: 13 }}>
              ✅ {tr("ไม่มีจุดที่ต้องดูแลตอนนี้")}
              {!allPoints.length && (
                <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 6 }}>
                  ({tr("ยังไม่มีจุดในทะเบียนเลย — เริ่มที่แท็บ ทะเบียนจุด")})
                </div>
              )}
            </div>
          ) : (
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'auto' }}>
              <table className="rec-list table-sticky tbl-line" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ textAlign: 'left' }}>
                    {[tr("ฟิกเจอร์"), tr("จุด"), tr("ชิม (รวม/เพดาน)"), tr("กำหนดตรวจ"), tr("สิ่งที่ต้องทำ")].map(h =>
                      <th key={h} style={{ padding: '8px 10px', background: 'var(--core-head)', boxShadow: 'inset 0 -1px 0 var(--border2)' }}>{tr(h)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {statusRows.map(({ p, fx: f, st, due }) => (
                    <tr key={p.id} style={{ borderTop: '1px solid var(--border)' }}>
                      <td style={{ padding: '7px 10px' }}>
                        <b>{f.machine_no}</b>
                        <div style={{ fontSize: 11, color: 'var(--muted)' }}>{f.line_name || '—'}</div>
                      </td>
                      <td style={{ padding: '7px 10px' }}>
                        <Icon glyph={kindMeta(p.kind_code).icon} size="1em" /> {p.point_no}
                      </td>
                      <td style={{ padding: '7px 10px', color: st.level === 'over' ? 'var(--red)' : st.level === 'warn' ? 'var(--amber)' : 'inherit' }}>
                        {st.current ?? '—'} / {p.max_shim_mm ?? '—'} mm
                      </td>
                      <td style={{ padding: '7px 10px', color: due.due ? 'var(--red)' : due.level === 'soon' ? 'var(--amber)' : 'var(--muted)' }}>
                        {due.text}
                      </td>
                      <td style={{ padding: '7px 10px' }}>
                        {st.level === 'over' ? tr("🔴 เกินเพดาน — เปิดใบซ่อมเปลี่ยนชิ้นส่วน")
                          : due.due ? tr("🟠 ถึงกำหนดตรวจ")
                          : st.level === 'warn' ? tr("🟠 ใกล้เพดานชิม") : tr("⏳ ใกล้ครบกำหนด")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {fixtures.length > 0 && <>
            <h2 className="std-overview-h" style={{ marginTop: 24 }}>{tr('ความครบของทะเบียน JIG / Fixture')}</h2>
            <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'center', marginBottom: 10 }}>
              <Switch checked={onlyWithImg} onChange={setOnlyWithImg} data-tip={tr('มีรูปเครื่องจาก PM Setup แล้ว = ปักตำแหน่งจุดบนรูปได้ทันที')}>{tr('เฉพาะที่มีรูป')} ({withImgCount})</Switch>
              <Switch checked={onlyWithPts} onChange={setOnlyWithPts} data-tip={tr('ลงจุดชิมในทะเบียนแล้ว')}>{tr('เฉพาะที่ลงจุดแล้ว')} ({withPtsCount})</Switch>
              <span className="filter-count">{readyFixtures.length} {tr('รายการ')}</span>
            </div>
            <RegTable minWidth={680}>
              <thead><tr>
                <th style={regTh}>{tr('หมายเลข')}</th><th style={regTh}>{tr('ชื่อ')}</th><th style={regTh}>{tr('ไลน์')}</th>
                <th style={regTh}>{tr('จุดชิม')}</th><th style={regTh}>{tr('รูปเครื่อง')}</th>
              </tr></thead>
              <tbody>
                <RowFold rows={readyFixtures} max={50} unit={tr('รายการ')} colSpan={5}>{f => (
                  <tr key={f.id} tabIndex={0} style={{ cursor: 'pointer' }} data-tip={tr('เปิดจุดชิมของตัวนี้')}
                    onClick={() => openPoints(f)} onKeyDown={e => { if (e.key === 'Enter') openPoints(f); }}>
                    <td style={{ ...regTd, fontWeight: 700, fontFamily: 'monospace' }}>{f.machine_no || '—'}</td>
                    <td className="tbl-grow" style={regTd}>{f.machine_name || '—'}</td>
                    <td style={regTd}>{f.line_name || '—'}</td>
                    <td style={{ ...regTd, textAlign: 'right' }}>{ptsCountOf(f) || <span style={{ color: 'var(--muted)' }}>{tr('ยังไม่ลง')}</span>}</td>
                    <td style={{ ...regTd, textAlign: 'center' }}>{hasImg(f) ? tr('มี') : <span style={{ color: 'var(--muted)' }}>—</span>}</td>
                  </tr>
                )}</RowFold>
                {!readyFixtures.length && <tr><td colSpan={5} style={{ ...regTd, textAlign: 'center', color: 'var(--muted)', padding: 24 }}>{tr('ไม่พบ JIG ตามเงื่อนไขที่กรอง')}</td></tr>}
              </tbody>
            </RegTable>
          </>}
          </StdOverview>
        </>
      ) : !fx ? (
        <div style={{ fontSize: 13, color: 'var(--muted)' }}>
          {!fixtures.length && (
            <div data-warn="1" style={{ marginTop: 8, color: 'var(--amber)' }}>
              ⚠️ {tr("ยังไม่มีอุปกรณ์ที่เป็นชนิด “จิ๊ก / ฟิกเจอร์” ในขอบเขตของคุณ — ไปที่แท็บ")} <b>{tr('จัดชนิดอุปกรณ์')}</b> {tr("เพื่อติ๊กเครื่องที่จริงๆ เป็นจิ๊กก่อน")}
            </div>
          )}
        </div>
      ) : tab === 'shim' ? (
        <>
          <ReadOnlyNote show={!canRecord} role={role} what={tr("บันทึกการใส่/ถอดชิม")} permKey="fixture_shim:record" />
          <FixtureShimPanel
            points={points} pointId={pointId} onPickPoint={setPointId}
            canRecord={canRecord} canApprove={canApprove} canManage={canManage}
            fullName={fullName} currentShot={shot.shots} shotAssumed={shot.assumed}
            onSaved={load}
          />
        </>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          <ReadOnlyNote show={!canManage} role={role} what={tr("จัดการทะเบียนจุด/baseline/เกณฑ์")}
                        permKey="fixture_point:manage" />
          {canManage && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button type="button" className="pg-btn sm primary" onClick={() => setEditing({ ...emptyPoint })}
                     >
                {tr('เพิ่มจุด')}
              </button>
              <button type="button" className="pg-btn sm" onClick={genTemplate}
                     >
                {tr('สร้างจากแม่แบบ')}
              </button>
              <button type="button" className="pg-btn sm" onClick={copyFrom}
                     >
                {tr('⧉ คัดลอกจากฟิกเจอร์อื่น')}
              </button>
            </div>
          )}

          {/* 📍 ผังวางหมุด — รูปชุดเดียวกับใบตรวจ PM: ปักตรงไหน คนตรวจเห็นหมุดม่วงตรงนั้น */}
          {points.length > 0 && (
            frames.length ? (
              /* 📌 ตรึงรูปไว้ตอนเลื่อนดูตารางจุด (user 23/09 — จอที่ต้องใช้รูปอ้างอิงตอนตรวจ
                 ทุกจอควรตรึงรูป) · พื้นหลังทึบบังคับ ไม่งั้นตารางเลื่อนทะลุใต้รูป
                 ⚠️ sticky ในหน้า (ไม่ใช่ modal) เกาะ document ได้ก็เพราะ `<main>` ใน App.jsx
                    เป็น overflowX:'clip' — ห้ามเปลี่ยนเป็น hidden/auto (กับดักใน CLAUDE.md) */
              <div style={{ ...card, display: 'grid', gap: 8, position: 'sticky', top: 0, zIndex: 3 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <b style={{ fontSize: 13 }}>{tr('ตำแหน่งจุดชิมบนรูปเครื่อง')}</b>
                  <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
                    {tr("ปักแล้ว")} {points.filter(p => pointPin(p, cpById)).length}/{points.length} {tr("จุด · รูปชุดเดียวกับใบตรวจ PM — เปลี่ยนรูปที่")} PM Setup
                  </span>
                  {armPoint && <span style={{ fontSize: 11.5, color: 'var(--accent)', fontWeight: 700 }}>
                    {tr("กำลังวาง")} {points.find(p => p.id === armPoint)?.point_no} {tr('— คลิกบนรูป ·')} <span onClick={() => setArmPoint('')} style={{ cursor: 'pointer', textDecoration: 'underline' }}>{tr('ยกเลิก')}</span>
                  </span>}
                </div>
                <SpinAnnotator readOnlyFrames
                  frames={frames} frameIdx={frameIdx} setFrameIdx={setFrameIdx}
                  arming={!!armPoint}
                  pins={points.map(p => ({ p, pin: pointPin(p, cpById) }))
                    .filter(({ pin }) => pin && (pin.imageId ?? frames[0]?._key) === frames[frameIdx]?._key)
                    .map(({ p, pin }) => ({ key: p.id, x: pin.x, y: pin.y, label: p.point_no,
                      label_dx: p.label_dx, label_dy: p.label_dy,
                      selected: armPoint === p.id,
                      color: armPoint === p.id ? 'var(--accent)' : 'var(--blue)' }))}
                  onPlace={canManage ? placePin : undefined}
                  onRemovePin={canManage ? (key) => { const p = points.find(x => x.id === key); if (p && pointPin(p, cpById)?.source === 'own') removePin(key); else toast.info(tr("หมุดนี้ยืมจากจุดตรวจ PM — แก้ที่ PM Setup")); } : undefined} />
              </div>
            ) : (
              <div style={{ background: 'var(--amber-dim)', border: '1px solid var(--amber-line)', borderRadius: 'var(--r-md)', padding: '10px 14px', fontSize: 12.5, lineHeight: 1.6 }}>
                {tr("ยังไม่มีรูปเครื่องของ")} <b>{fx.machine_no}</b> {tr("จึงยังปักตำแหน่งจุดบนรูปไม่ได้ — อัปโหลดรูป (หลายมุมได้) ที่")} <Link to="/pm?tab=setup" style={{ color: 'var(--accent)', fontWeight: 700 }}>{tr('PM Setup → ตั้งค่าจุดตรวจ')}</Link> {tr("แล้วกลับมาปักที่นี่")}
                {!shadow && <div style={{ marginTop: 4, color: 'var(--muted)' }}>{tr('(เครื่องนี้ยังไม่มีแถวลงทะเบียนอุปกรณ์ PM — สร้างที่ PM Setup ก่อน)')}</div>}
              </div>
            )
          )}

          {!points.length ? (
            <div style={{ fontSize: 13, color: 'var(--muted)' }}>
              {tr("ยังไม่มีจุดในทะเบียนของฟิกเจอร์ตัวนี้")}
              {canManage && tr(" — กด “สร้างจากแม่แบบ” เพื่อเริ่มเร็วที่สุด")}
            </div>
          ) : (
            <div style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', overflow: 'auto' }}>
              <table className="rec-list table-sticky tbl-line" style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                <thead>
                  <tr style={{ textAlign: 'left' }}>
                    {[tr("จุด"), tr("ชนิด"), tr("บนรูป"), 'baseline', tr("ปัจจุบัน"), tr("เพดาน"), tr("ความถี่ตรวจ"), tr("อายุชิ้นส่วน"), ''].map(h =>
                      <th key={h} style={{ padding: '8px 10px', background: 'var(--core-head)', boxShadow: 'inset 0 -1px 0 var(--border2)' }}>{tr(h)}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {points.map(p => {
                    const st = shimStack(p);
                    const due = pointDueStatus(p, { nowMs: Date.now(), currentShot: shot.shots });
                    const life = toolLifeStatus(p, shot.shots);
                    return (
                      <tr key={p.id} style={{ borderTop: '1px solid var(--border)' }}>
                        <td style={{ padding: '7px 10px', fontWeight: 700 }}>
                          {p.point_no}
                          {p.name && <div style={{ fontSize: 11, fontWeight: 400, color: 'var(--muted)' }}>{p.name}</div>}
                        </td>
                        <td style={{ padding: '7px 10px' }}><Icon glyph={kindMeta(p.kind_code).icon} size="1em" /> {kindMeta(p.kind_code).label}</td>
                        <td style={{ padding: '7px 10px', whiteSpace: 'nowrap', fontSize: 11.5 }}>
                          {(() => { const pin = pointPin(p, cpById); return pin
                            ? <span style={{ color: 'var(--blue)', fontWeight: 700 }} data-tip={pin.source === 'checkpoint' ? tr('ยืมหมุดจากจุดตรวจ PM') : tr('หมุดของจุดนี้เอง')}>{pin.source === 'checkpoint' ? tr("จาก PM") : `${tr("เฟรม")} ${Math.max(1, frames.findIndex(f => f._key === (pin.imageId ?? frames[0]?._key)) + 1)}`}</span>
                            : <span style={{ color: 'var(--muted)' }}>—</span>; })()}
                          {canManage && frames.length > 0 && (
                            <button onClick={() => setArmPoint(a => a === p.id ? '' : p.id)} data-tip={tr('วางตำแหน่งบนรูป')}
                              style={{ marginLeft: 6, background: armPoint === p.id ? 'var(--accent)' : 'var(--bg2)', color: armPoint === p.id ? 'var(--accent-ink)' : 'var(--text)', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', padding: '2px 7px', fontSize: 11, cursor: 'pointer' }}>
                              {armPoint === p.id ? tr('คลิกรูป…') : (pointPin(p, cpById)?.source === 'own' ? tr('ย้าย') : tr('วาง'))}
                            </button>
                          )}
                        </td>
                        <td style={{ padding: '7px 10px' }}>{p.baseline_shim_mm ?? <Blank />}</td>
                        <td style={{ padding: '7px 10px',
                                     color: st.level === 'over' ? 'var(--red)' : st.level === 'warn' ? 'var(--amber)' : 'inherit',
                                     fontWeight: st.level === 'over' || st.level === 'warn' ? 700 : 400 }}>
                          {st.current ?? <Blank />}
                        </td>
                        <td style={{ padding: '7px 10px' }}>
                          {p.max_shim_mm ?? <span style={{ color: 'var(--muted)' }} data-tip={tr('ไม่ตั้ง = ไม่เตือน')}>{tr('ไม่ตั้ง')}</span>}
                        </td>
                        <td style={{ padding: '7px 10px', fontSize: 11.5,
                                     color: due.due ? 'var(--red)' : due.level === 'soon' ? 'var(--amber)' : 'var(--muted)' }}>
                          {due.text}
                        </td>
                        <td style={{ padding: '7px 10px', fontSize: 11.5 }}>
                          {life.pct == null ? <span style={{ color: 'var(--muted)' }}>—</span>
                            : <span style={{ color: life.level === 'over' ? 'var(--red)' : life.level === 'warn' ? 'var(--amber)' : 'inherit' }}>
                                {Math.round(life.pct)}%
                              </span>}
                        </td>
                        <td style={{ padding: '7px 10px', whiteSpace: 'nowrap' }}>
                          {canManage && (
                            <>
                              <button type="button" className="pg-btn sm" onClick={() => setEditing({
                                ...emptyPoint, ...p,
                                baseline_shim_mm: p.baseline_shim_mm ?? '', baseline_at: p.baseline_at ?? '',
                                max_shim_mm: p.max_shim_mm ?? '', interval_days: p.interval_days ?? '',
                                interval_cycles: p.interval_cycles ?? '',
                                expected_life_cycles: p.expected_life_cycles ?? '',
                                name: p.name ?? '', note: p.note ?? '',
                              })}
                               ><Icon glyph="✏️" size="1em" /></button>
                              <button type="button" className="pg-btn sm" onClick={() => removePoint(p)}
                                style={{ marginLeft: 4 }}><Icon glyph="🚫" size="1em" /></button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {points.some(p => p.baseline_shim_mm == null) && (
            <NoticeBar tone="warn" style={{ marginBottom: 0 }}>
              {tr("ยังไม่ได้วัด")} baseline <b>{points.filter(p => p.baseline_shim_mm == null).length}</b> {tr("จุด — ถ้าไม่มี baseline ระบบจะตอบได้แค่ “ใส่ชิมไปกี่ครั้ง” แต่ตอบไม่ได้ว่า")}
              <b> {tr('ห่างจากตอนรับมอบเท่าไหร่แล้ว')}</b> {tr("ซึ่งเป็นคำถามที่ลูกค้าถามจริง")}
            </NoticeBar>
          )}
        </div>
      )}

      {/* ── modal แก้ไขจุด ── */}
      {/* ฟอร์มสร้างจุดจากแม่แบบ — ชนิดจุดเลือกจาก fixture_point_kinds (แทน window.prompt ที่ต้องพิมพ์รหัสเอง) · 2026-09-07 */}
      {tpl && (
        <div className="modal-scroll" /* modal-scroll = เลื่อนถึงปุ่มล่างได้เมื่อจอเตี้ย/คีย์บอร์ดเด้ง (UI-CONVENTIONS §4 · index.css) */ style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 3100,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)',
                        padding: 18, width: 'min(560px,100%)' }}>
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 12 }}>{<><Icon glyph="✨" size="1em" /> {tr('สร้างจุดจากแม่แบบ ·')}</>} {fx?.machine_no}</div>
            <div style={{ display: 'grid', gap: 10 }}>
              <Field label={tr('ชนิดจุด')} fc={tplFc} name="kind">
                <SearchSelect
                  options={kinds.map(k => ({ id: k.code, label: tr(k.label) }))}
                  value={tpl.kind}
                  onChange={({ id }) => { if (id) setTpl(t => ({ ...t, kind: id, prefix: id === 'locator_pin' ? 'L' : 'P' })); }}
                  placeholder={tr('เลือกชนิดจุด')}
                />
              </Field>
              <Field label={tr('สร้างกี่จุด')} fc={tplFc} name="n" hint="1–60">
                <input type="number" min="1" max="60" value={tpl.n} onChange={e => setTpl(t => ({ ...t, n: e.target.value }))} style={inp} />
              </Field>
              <Field label={tr('ตัวนำหน้าเลขจุด')} hint={`${tpl.prefix || 'P'}1, ${tpl.prefix || 'P'}2, …`}>
                <input value={tpl.prefix} onChange={e => setTpl(t => ({ ...t, prefix: e.target.value }))} style={inp} />
              </Field>
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
              <button type="button" className="pg-btn sm" onClick={() => setTpl(null)}
                     >{tr('ยกเลิก')}</button>
              <button type="button" className="pg-btn sm primary" onClick={runTemplate}
                     >{tr('สร้างจุด')}</button>
            </div>
          </div>
        </div>
      )}
      {editing && (
        <div style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 3000,
                      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
          <div style={{ background: 'var(--card-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)',
                        padding: 18, width: 'min(560px,100%)', maxHeight: '90vh', overflow: 'auto' }}>
            <div style={{ fontSize: 15, fontWeight: 800, marginBottom: 12 }}>
              {editing.id ? `${tr("แก้ไขจุด")} ${editing.point_no}` : tr("เพิ่มจุดใหม่")} · {fx?.machine_no}
            </div>
            <div className="mgrid" style={{ display: 'grid', gap: 10,
                                            gridTemplateColumns: 'repeat(auto-fit,minmax(min(220px,100%),1fr))' }}>
              <Field label={tr('เลขจุด (ตาม drawing)')} fc={ptFc} name="point_no" hint="L1, C3, RP2">
                <input value={editing.point_no} onChange={e => setEditing(p => ({ ...p, point_no: e.target.value }))} style={inp} />
              </Field>
              <Field label={tr('ชนิดจุด')}>
                <SearchSelect
                  options={kinds.map(k => ({ id: k.code, label: tr(k.label) }))}
                  value={editing.kind_code || ''}
                  onChange={({ id }) => {
                    if (!id) return;
                    const k = kinds.find(x => x.code === id);
                    setEditing(p => ({
                      ...p, kind_code: id,
                      // เติมค่าเริ่มต้นของชนิดให้เฉพาะจุดใหม่ที่ยังไม่กรอก (เสนอ — แก้ทับได้)
                      interval_days: p.id || p.interval_days !== '' ? p.interval_days : (k?.default_interval_days ?? ''),
                      interval_cycles: p.id || p.interval_cycles !== '' ? p.interval_cycles : (k?.default_interval_cycles ?? ''),
                      expected_life_cycles: p.id || p.expected_life_cycles !== '' ? p.expected_life_cycles : (k?.default_life_cycles ?? ''),
                    }));
                  }}
                  placeholder={tr('เลือกชนิดจุด')}
                />
              </Field>
              <Field label={tr('คำอธิบายจุด')} hint={tr('ถ้ามี')}>
                <input value={editing.name} onChange={e => setEditing(p => ({ ...p, name: e.target.value }))} style={inp} />
              </Field>
              <Field label="baseline (mm)" fc={ptFc} name="baseline_shim_mm" hint={editing.id ? tr('⚠️ แก้ = เปลี่ยนจุดอ้างอิง') : tr('ค่า ณ วันรับมอบ')}>
                <input value={editing.baseline_shim_mm} inputMode="decimal"
                       onChange={e => setEditing(p => ({ ...p, baseline_shim_mm: e.target.value }))} style={inp} />
              </Field>
              <Field label={tr('วันที่วัด baseline')}>
                <input type="date" value={editing.baseline_at || ''}
                       onChange={e => setEditing(p => ({ ...p, baseline_at: e.target.value }))} style={inp} />
              </Field>
              <Field label={tr('เพดานชิม (mm)')} fc={ptFc} name="max_shim_mm" hint={tr('เว้นว่าง = ไม่เตือน')}>
                <input value={editing.max_shim_mm} inputMode="decimal"
                       onChange={e => setEditing(p => ({ ...p, max_shim_mm: e.target.value }))} style={inp} />
              </Field>
              <Field label={tr('ตรวจทุกกี่วัน')} fc={ptFc} name="interval_days" hint={tr('เว้นว่าง = ตามเช็คลิสต์')}>
                <input value={editing.interval_days} inputMode="numeric"
                       onChange={e => setEditing(p => ({ ...p, interval_days: e.target.value }))} style={inp} />
              </Field>
              <Field label={tr('ตรวจทุกกี่ shot')} fc={ptFc} name="interval_cycles" hint={tr('เว้นว่าง = ไม่ใช้แกนนี้')}>
                <input value={editing.interval_cycles} inputMode="numeric"
                       onChange={e => setEditing(p => ({ ...p, interval_cycles: e.target.value }))} style={inp} />
              </Field>
              <Field label={tr('อายุชิ้นส่วน (shot)')} fc={ptFc} name="expected_life_cycles" hint={tr('tool life — ปรับได้เมื่อมีประวัติจริง')}>
                <input value={editing.expected_life_cycles} inputMode="numeric"
                       onChange={e => setEditing(p => ({ ...p, expected_life_cycles: e.target.value }))} style={inp} />
              </Field>
              <Field label={tr('หมายเหตุ')}>
                <input value={editing.note} onChange={e => setEditing(p => ({ ...p, note: e.target.value }))} style={inp} />
              </Field>
            </div>
            <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 10, lineHeight: 1.6 }}>
              • {tr("ไม่ตั้งเพดาน = ระบบจะไม่เตือนเรื่องชิมของจุดนี้ (ตั้งทีหลังได้เมื่อมีข้อมูลพอ")})<br />
              • {tr("ไม่ตั้งความถี่ทั้ง 2 แกน = ใช้ความถี่ของเช็คลิสต์ PM เหมือนเดิม")}
            </div>
            <div style={{ display: 'flex', gap: 8, marginTop: 14, justifyContent: 'flex-end' }}>
              <button type="button" className="pg-btn sm" onClick={() => setEditing(null)}
                     >{tr('ยกเลิก')}</button>
              <button type="button" className="pg-btn sm primary" onClick={savePoint}
                     >{tr('บันทึก')}</button>
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}
