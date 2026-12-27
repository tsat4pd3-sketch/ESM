import { useState, useEffect, useMemo, useCallback, useContext } from 'react';
import { usePageTools } from './Page';
import useRowPick from './RowPick';
import { supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import { can } from '../utils/permissions';
import { toast } from '../components/Toast';
import { checkWriteRows } from '../utils/dbWrite';
import StdFilterBar from './StdFilterBar';
import { RegSortTh } from './RegistryTable';
import { NO_SORT, sortRows, matchesSearch } from '../utils/tableSort';
import SearchInput from './SearchInput';
import Segmented from './Segmented';
import InfoMore from './InfoMore';
import NoticeBar from './NoticeBar';
import Modal from './Modal';
import { CheckPlus } from './StdCheck';
import { matColor, matLabel } from '../utils/matPrefix';
import { statusColor } from '../utils/statusTone';
import MatLabel from './MatLabel';
import {
  classifyIntermediate, phantomCounts, sortIntermediates, PHANTOM_VERDICTS,
} from '../utils/bomPhantom';

import { tr } from '../utils/i18n';
import BusyButton from './BusyButton';
/* ═══ 🫧 ของลม (phantom) — ทะเบียนให้ PE คุม "คอนเฟิมแม่ ตัดลูก ไม่ตัดหลาน" ═══════════
   แท็บ 🫧 ใน /products (?tab=phantom) · 4/11 · คำสั่ง user (หลัก SAP)

   ตัดสต็อกจริง = trigger `fn_explode_child_demand` (DR) → `fn_bom_direct_demand(mat)`
   ตัด **ลูกตรงชั้นเดียว** · ของลมไม่ถูกตัดเอง แต่ลูกของมันถูกดึงขึ้นมาตัดที่ชั้นแม่แทน

   🔴 จอนี้แก้ได้แค่ "ทะเบียนของลม" (`bom_phantom_mats`) — **ห้ามแตะ `bom_items`** (PE แก้เอง)
   🔴 เกณฑ์ตีป้ายอยู่ `src/utils/bomPhantom.js` (pure · มีเทส) ห้ามคิดเองในจอนี้
   🔴 โหลดไม่ได้ = เขียนบนจอ ห้ามโชว์ลิสต์ว่างแล้วให้คนเข้าใจว่า "ไม่มีปัญหา"
   สิทธิ์: อ่าน = ใครเข้า /products ได้ · ติ๊ก = `products:edit` (piggyback ไม่ seed คีย์ใหม่)
   ═══════════════════════════════════════════════════════════════════════════════════ */

const WARN = statusColor('warn');
const toneOf = (v) => statusColor(PHANTOM_VERDICTS[v]?.tone || 'warn');
const fmtQty = (n) => {
  if (n == null) return '–';
  const v = Number(n) || 0;
  return Number.isInteger(v) ? v.toLocaleString() : v.toLocaleString(undefined, { maximumFractionDigits: 3 });
};

const th = { textAlign: 'left', padding: '6px 8px', fontSize: 11.5, fontWeight: 700,
             color: 'var(--muted)', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap' };
const td = { padding: '6px 8px', fontSize: 12, borderBottom: '1px solid var(--border)', verticalAlign: 'top' };

export default function BomPhantomPanel({ onOpenSheet }) {
  const { role } = useContext(UserContext);
  const canEdit = can('products', 'edit', role);

  const [rows, setRows]   = useState([]);
  const [reg, setReg]     = useState([]);
  const [gaps, setGaps]   = useState([]);     // mat ที่ไม่มีใบไหนตัดมันเลย (โซ่ขาด)
  const [loading, setLoading] = useState(true);
  const [loadFail, setLoadFail] = useState('');     // ลิสต์ว่างมี 2 ความหมาย — ต้องแยกให้เห็น
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(NO_SORT);
  const [filter, setFilter] = useState('all');
  const [busy, setBusy]   = useState('');
  const [openMat, setOpenMat] = useState('');
  const [showGaps, setShowGaps] = useState(false);

  const load = useCallback(async (alive = () => true) => {
    setLoading(true);
    const [a, b, g] = await Promise.all([
      supabaseDR.rpc('fn_bom_intermediates'),
      supabaseDR.from('bom_phantom_mats').select('mat_no, seeded, note'),
      supabaseDR.rpc('fn_bom_deduct_gaps'),
    ]);
    if (!alive()) return;
    if (a.error || b.error || g.error) {
      setLoadFail(a.error?.message || b.error?.message || g.error?.message || 'อ่านข้อมูลไม่สำเร็จ');
      setRows([]); setReg([]); setGaps([]);
    } else {
      setLoadFail('');
      setRows(a.data || []);
      setReg(b.data || []);
      setGaps(g.data || []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    let on = true;                                   // stale-response guard
    load(() => on);
    return () => { on = false; };
  }, [load]);

  const list = useMemo(() => {
    const regMap = new Map((reg || []).map(r => [String(r.mat_no || '').trim().toUpperCase(), r]));
    return sortIntermediates((rows || []).map(r => {
      const key = String(r.mat_no || '').trim().toUpperCase();
      const hit = regMap.get(key);
      return {
        ...r,
        mat_no: key,
        verdict: classifyIntermediate({
          inRegistry:  !!hit || !!r.in_registry,
          seeded:      hit ? !!hit.seeded : !!r.seeded,
          isOperation: !!r.is_operation,
          ownOrders:   r.own_orders == null ? null : Number(r.own_orders),
        }),
      };
    }));
  }, [rows, reg]);

  const counts = useMemo(() => phantomCounts(list), [list]);

  /* ค้นหาช่องเดียวเทียบทุกคอลัมน์ที่เห็น · เรียงที่หัวคอลัมน์ (UI §6.69) · ไม่เลือกเรียง = ลำดับเดิมจาก `sortIntermediates` */
  const shown = useMemo(() => {
    const label = (r) => tr(PHANTOM_VERDICTS[r.verdict]?.label) || r.verdict;
    const num = (v) => (v == null || v === '' ? null : Number(v));
    return sortRows(list.filter(r => (filter === 'all' || r.verdict === filter)
      && matchesSearch(search, [r.mat_no, r.part_name, matLabel(r.mat_no), label(r), r.own_orders, r.on_hand, r.used_in, r.kid_rows])), sort, {
      part: r => r.mat_no, status: label, orders: r => num(r.own_orders), hand: r => num(r.on_hand), used: r => num(r.used_in), kids: r => num(r.kid_rows),
    });
  }, [list, search, filter, sort]);

  const hidden = list.length - shown.length;
  const opened = openMat ? list.find(x => x.mat_no === openMat) : null;

  /* ── เขียนทะเบียน — RLS ปฏิเสธ UPDATE/DELETE = "สำเร็จ 0 แถว ไม่มี error" ⇒ ต้องนับแถว ── */
  const setPhantom = async (mat, on) => {
    if (!canEdit) return;
    setBusy(mat);
    try {
      if (on) {
        /* 🔑 upsert ด้วย primary key คอลัมน์ล้วน (mat_no) · ต่อ .select() แล้วนับแถว
           🔴 RLS ปฏิเสธ UPDATE/DELETE = "สำเร็จ 0 แถว ไม่มี error" ⇒ ต้อง checkWriteRows */
        const ok = checkWriteRows(await supabaseDR.from('bom_phantom_mats').upsert({
          mat_no: mat, seeded: false, created_by: tr("จอ /products?tab=phantom"),
        }, { onConflict: 'mat_no' }).select('mat_no'), tr("ติ๊กเป็นของลม"));
        if (!ok) return;
      } else {
        const ok = checkWriteRows(await supabaseDR.from('bom_phantom_mats').delete()
          .eq('mat_no', mat).select('mat_no'), tr("เอาออกจากทะเบียนของลม"));
        if (!ok) return;
      }
      toast.success(on ? `${mat} = ${tr("ของลม — ลูกของมันจะถูกตัดที่ชั้นแม่")}` : `${mat} = ${tr("ของจริง — ใบของมันตัดลูกเอง")}`);
      setOpenMat('');
      await load();
    } finally { setBusy(''); }
  };

  const confirmSeeded = async (mat) => {
    if (!canEdit) return;
    setBusy(mat);
    try {
      const ok = checkWriteRows(await supabaseDR.from('bom_phantom_mats')
        .update({ seeded: false }).eq('mat_no', mat).select('mat_no'), tr("ยืนยันของลม"));
      if (!ok) return;
      toast.success(`${tr("ยืนยัน")} ${mat} ${tr("เป็นของลมแล้ว")}`);
      setOpenMat('');
      await load();
    } finally { setBusy(''); }
  };

  const sth = (k, label, align) => <RegSortTh k={k} sort={sort} onSort={setSort} align={align}>{label}</RegSortTh>;

  const pick = useRowPick(shown, r => r.mat_no);
  usePageTools(pick.check(r => r.verdict !== 'seeded', r => setOpenMat(r.mat_no)));

  return (
    <div>
      {/* 09/11: ลำดับมาตรฐาน แท็บ → แถบกรอง → เนื้อหา (stdsweep เคยฟ้อง "ของแทรก ~733px") —
          คำอธิบาย 3 ย่อหน้าพับเป็น ⓘ ท้ายแถบกรอง · การ์ดสรุป/โซ่ขาด อยู่ใต้แถบกรอง (โซ่ขาดยังโชว์เสมอ ห้ามซ่อน) */}
      <StdFilterBar crumbs={[{ label: 'BOM' }, { label: 'ของลม (phantom)' }]}>
        <SearchInput value={search} onChange={setSearch} fields={tr('ทุกคอลัมน์ในตาราง')} />
        <Segmented label={tr('สถานะ')} value={filter} onChange={setFilter} options={[
          { value: 'all',       label: `${tr("ทั้งหมด")} (${counts.total})` },
          { value: 'gap',       label: `🔴 ${tr("โซ่ขาด")} (${counts.gap})` },
          { value: 'seeded',    label: `🟡 ${tr("รอยืนยัน")} (${counts.seeded})` },
          { value: 'confirmed', label: `${tr("ของลม")} (${counts.confirmed})` },
          { value: 'real',      label: `${tr("ของจริง")} (${counts.real})` },
        ]} />
        <InfoMore label={tr('กฎการตัดสต็อก / ของลมคืออะไร')} id="bom_phantom_help">
          <b>{tr('กฎการตัดสต็อก')}</b> {tr('— คอนเฟิมใบไหน ตัด')}<b>{tr('ลูกที่ติดตัวใบนั้น')}</b>{tr('เท่านั้น ·')} <b>{tr('ลูกมีหน้าที่ไปตัดหลาน')}</b>{tr("เมื่อใบของลูกถูกคอนเฟิม · ผัง BOM สร้าง")}<b>{tr('ใบเดียว')}</b> {tr("ลูก/หลานไม่ต้องมีใบแยก")}
          <div style={{ marginTop: 4 }}><b>{tr('ของลม (phantom)')}</b> = <b>{tr('ข้อยกเว้น')}</b> {tr("สำหรับชิ้นที่ไม่มีวันเปิดใบผลิตเอง — ติ๊กแล้วระบบจะข้ามตัวมัน ไปตัดลูกของมันที่ชั้นแม่แทน (ขั้น OP เป็นของลมอัตโนมัติ")})</div>
          <div style={{ marginTop: 4 }}>{tr('จอนี้แก้ได้แค่ทะเบียนของลม —')} <b>{tr('ไม่แก้ BOM ให้')}</b> {tr('(PE เป็นเจ้าของข้อมูล)')}</div>
        </InfoMore>
      </StdFilterBar>

      {loadFail && (
        <NoticeBar tone="bad" style={{ marginBottom: 10 }}>{tr('อ่านข้อมูลไม่สำเร็จ —')} <b>{tr('ตัวเลขข้างล่างเชื่อไม่ได้')}</b> ({loadFail})</NoticeBar>
      )}


      {/* การ์ดตัวเลขเดิมซ้ำกับจำนวนบนปุ่มสถานะ จึงเหลือเฉพาะตัวที่ปุ่มไม่มี (UI §6.70) */}
      {counts.unknown > 0 && (
        <NoticeBar tone="warn" style={{ marginBottom: 10 }}>{tr('⚠️ ตัดสินไม่ได้')} <b>{counts.unknown}</b> {tr('รายการ')}</NoticeBar>
      )}

      {/* 🔴 โซ่ขาด = mat ที่อยู่ใน BOM แต่ไม่มีใบไหนตัดมันเลย — ต้องโชว์ ห้ามซ่อน (กฎความซื่อสัตย์ของจอ) */}
      {gaps.length > 0 && (
        <NoticeBar tone="bad" style={{ marginBottom: 10 }}>
          <b>{tr('โซ่ขาด')} {gaps.length} {tr('รายการ')}</b> — {tr("อยู่ใน BOM แต่")} {tr('ไม่มีใบผลิตไหนตัดมันไปใช้เลย')}{' '}
          <button type="button" className="pg-btn" onClick={() => setShowGaps(true)}>{tr('ดูรายการ')}</button>
        </NoticeBar>
      )}


      {hidden > 0 && (
        <div style={{ fontSize: 11.5, color: 'var(--muted)', margin: '6px 2px' }}>
          {tr("ซ่อนอยู่")} {hidden} {tr('รายการจากตัวกรอง (ทั้งหมด')} {list.length})
        </div>
      )}

      {loading ? (
        <div style={{ fontSize: 12, color: 'var(--muted)', padding: 12 }}>{tr('กำลังโหลด…')}</div>
      ) : shown.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--muted)', padding: 12 }}>
          {loadFail ? tr("อ่านข้อมูลไม่ได้ — ไม่ใช่ว่าไม่มีรายการ") : tr("ไม่มีรายการตามตัวกรองนี้")}
        </div>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 760 }}>
            <thead>
              <tr>
                {sth('part', tr('ชิ้นงาน'))}{sth('status', tr('สถานะ'))}{sth('orders', tr('ใบผลิตเอง'), 'right')}
                {sth('hand', tr('คงเหลือ'), 'right')}{sth('used', tr('ถูกอ้างในใบ'), 'right')}{sth('kids', tr('ลูก (แถว)'), 'right')}
                {!pick.on && <th style={th} />}
              </tr>
            </thead>
            <tbody>
              {shown.map(r => {
                const meta = PHANTOM_VERDICTS[r.verdict] || {};
                return (
                  <tr key={r.mat_no} {...pick.row(r, x => setOpenMat(x.mat_no))}>
                    <td className="tbl-grow" style={{ ...td, width: '45%' }}>
                      <MatLabel mat={r.mat_no} name={r.part_name} size={12} />
                      <span title={matLabel(r.mat_no)} style={{ color: matColor(r.mat_no), fontSize: 11 }}>
                        {' '}{matLabel(r.mat_no)}
                      </span>
                      {onOpenSheet && r.has_own_sheet && (
                        <button onClick={() => onOpenSheet(r.mat_no)}
                          title={`${tr("เปิดใบ BOM ของ")} ${r.mat_no}`}
                          style={{ marginLeft: 6, fontSize: 11, background: 'none', border: 'none',
                                   color: 'var(--accent)', cursor: 'pointer', padding: 0 }}>↗</button>
                      )}
                    </td>
                    <td style={{ ...td, whiteSpace: 'nowrap' }}>
                      <span className="st-badge" title={tr(meta.hint) || ''}
                        style={{ display: 'inline-block', fontSize: 11, fontWeight: 700, color: toneOf(r.verdict),
                                 border: `1px solid ${toneOf(r.verdict)}`, borderRadius: 'var(--r-pill)', padding: '1px 7px' }}>
                        {tr(meta.label) || r.verdict}
                      </span>
                    </td>
                    <td style={{ ...td, textAlign: 'right' }}>{r.own_orders == null ? '–' : fmtQty(r.own_orders)}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{fmtQty(r.on_hand)}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{fmtQty(r.used_in)}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{fmtQty(r.kid_rows)}</td>
                    {!pick.on && <td className="tbl-free" style={{ ...td, textAlign: 'right' }}>
                      <CheckPlus done={r.verdict !== 'seeded'} name={r.mat_no} onClick={() => setOpenMat(r.mat_no)} />
                    </td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {showGaps && (
        <Modal title={`${tr('โซ่ขาด')} ${gaps.length} ${tr('รายการ')}`} sub={tr("กฎ: ตัดลูกตรง · ลูกไปตัดหลาน ⇒ โซ่ต้องเดินถึงทุกชั้น")} width={560} closeOnBackdrop onClose={() => setShowGaps(false)}>
          <div style={{ display: 'grid', gap: 10, fontSize: 12.5 }}>
            {gaps.map(g => (
              <div key={g.mat_no} style={{ borderBottom: '1px solid var(--border)', paddingBottom: 8 }}>
                <MatLabel mat={g.mat_no} name={g.part_name} size={12} />
                <div style={{ color: 'var(--muted)' }}>{tr('ห้อยใต้')} {g.hangs_under || '–'} · {tr('ใบผลิตเอง')} {fmtQty(g.own_orders)} · {tr('คงเหลือ')} {fmtQty(g.on_hand)}</div>
                {g.reason && <div style={{ color: WARN }}>{g.reason}</div>}
              </div>
            ))}
          </div>
        </Modal>
      )}
      {opened && <PhantomDetail r={opened} canEdit={canEdit} busy={busy === opened.mat_no} onOpenSheet={onOpenSheet}
        onConfirm={confirmSeeded} onSet={setPhantom} onClose={() => setOpenMat('')} />}
    </div>
  );
}

/* ป๊อปอัปของแถวของลม (UI §6.73) — ยืนยัน / เปลี่ยนเป็นของจริง */
function PhantomDetail({ r, canEdit, busy, onOpenSheet, onConfirm, onSet, onClose }) {
  const meta = PHANTOM_VERDICTS[r.verdict] || {};
  const isPhantom = r.verdict === 'seeded' || r.verdict === 'confirmed';
  return (
    <Modal title={r.mat_no} sub={r.part_name} width={560} busy={busy} onClose={onClose}
      footer={canEdit && r.verdict !== 'op' ? <>
        <BusyButton bare className="pg-btn" onClick={() => onSet(r.mat_no, !isPhantom)} disabled={busy}>{isPhantom ? tr('ไม่ใช่ของลม') : tr('ติ๊กเป็นของลม')}</BusyButton>
        {r.verdict === 'seeded' && <BusyButton bare className="pg-btn primary" onClick={() => onConfirm(r.mat_no)} disabled={busy}>{tr("ยืนยัน")}</BusyButton>}
      </> : undefined}>
      <div style={{ display: 'grid', gap: 10, fontSize: 13 }}>
        <div><b style={{ color: toneOf(r.verdict) }}>{tr(meta.label) || r.verdict}</b> {tr(meta.hint) || ''}</div>
        <div>{tr('ใบผลิตเอง')} <b>{r.own_orders == null ? '–' : fmtQty(r.own_orders)}</b> · {tr('คงเหลือ')} <b>{fmtQty(r.on_hand)}</b> · {tr('ถูกอ้างในใบ')} <b>{fmtQty(r.used_in)}</b> · {tr('ลูก (แถว)')} <b>{fmtQty(r.kid_rows)}</b></div>
        {onOpenSheet && r.has_own_sheet && <div><button type="button" className="pg-btn" onClick={() => onOpenSheet(r.mat_no)}>{tr("เปิดใบ BOM ของ")} {r.mat_no} ↗</button></div>}
        {r.verdict === 'op' ? <div style={{ color: 'var(--muted)' }}>{tr('ขั้น OP เป็นของลมอัตโนมัติ')}</div>
          : !canEdit && <div style={{ color: 'var(--muted)' }}>{tr('ดูอย่างเดียว')}</div>}
      </div>
    </Modal>
  );
}
