import { Fragment, useState, useEffect, useMemo, useCallback, useContext } from 'react';
import { usePageTools } from './Page';
import useRowPick from './RowPick';
import { supabaseDR } from '../supabaseClient';
import { UserContext } from '../App';
import { can } from '../utils/permissions';
import { toast } from '../components/Toast';
import { checkWriteRows } from '../utils/dbWrite';
import StdFilterBar from './StdFilterBar';
import InfoMore from './InfoMore';
import Modal from './Modal';
import { CheckPlus, CheckState } from './StdCheck';
import { RegSortTh } from './RegistryTable';
import { NO_SORT, sortRows, matchesSearch } from '../utils/tableSort';
import SearchInput from './SearchInput';
import Segmented from './Segmented';
import { matLabel } from '../utils/matPrefix';
import {
  auditBomDupes, applyDupReviews, dupProgress, auditBomSheetGroups,
  DUP_VERDICTS, DUP_DECISIONS, decisionLabel, isPairRatio, isHotPair,
} from '../utils/bomDupAudit';
import BomSheetGroups from './BomSheetGroups';
import { statusColor } from '../utils/statusTone';

import { tr } from '../utils/i18n';
import BusyButton from './BusyButton';
/* ═══ 🔁 คู่ที่ "ของชิ้นเดียวถูกนิยามไว้ 2 ใบ" — จอให้ PE ไล่เคลียร์ ════════════════════
   แท็บ 🔁 ใน /products (?tab=bomdup) · user 08/10: *"ทำจอสรุป 94 คู่ให้ PE ไล่เคลียร์เลย"*

   ทำอะไร: ลิสต์คู่ (ใบ × พาร์ท) ที่ลูกถูกกรอกทั้งในใบนั้นและในใบ BOM ของพาร์ทเอง
           พร้อมบอกว่าต่างกันตรงไหน · เรียงของร้อนขึ้นก่อน · กดไปเปิดใบได้ทั้ง 2 ใบ
   🔴 **ไม่ยุบ ไม่ลบ ไม่เลือกใบให้เอง** — PE/Planning ตัดสิน (ของบางตัวใช้ต่างกันตามรุ่น/ลูกค้าได้จริง)
   🔴 **การตัดสินทั้งหมดอยู่ใน `src/utils/bomDupAudit.js`** (pure · มีเทส) ห้ามคิดเองในหน้านี้

   ลิสต์คำนวณ**สด**จาก bom_items ทุกครั้ง — แก้ BOM แล้วคู่หายเอง ไม่ต้องมากดปิด
   ตาราง `bom_dup_reviews` เก็บแค่ "คนตัดสินว่าอะไร" + ลายนิ้วมือ ⇒ BOM เปลี่ยน = คู่กลับเข้าคิว

   สิทธิ์: อ่าน = ใครเข้า /products ได้ก็เห็น · กดตรวจแล้ว = `products:edit` (piggyback ไม่ seed คีย์ใหม่)
   ═══════════════════════════════════════════════════════════════════════════════════ */

/* 🔴 สีทุกจุดในจอนี้มาจากตารางสีกลาง `STATUS_COLOR` (`utils/statusTone.js`) — ห้ามตั้ง hex เอง
   (มีด่าน `status-palette-single-source` · เคยมีแดง 4 เฉดปนกันทั้งระบบ) */
const BAD = statusColor('bad'), WARN = statusColor('warn'), OK = statusColor('good');
const toneOf = (v) => statusColor(DUP_VERDICTS[v]?.tone || 'warn');
/* qty เป็นได้ทั้งจำนวนเต็ม (นัท) และทศนิยม (คอยล์ KG) — ห้ามปัดจนเลขจริงหาย */
const fmtQty = (n) => {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? String(v) : v.toLocaleString(undefined, { maximumFractionDigits: 4 });
};

const td = { padding: '7px 9px', fontSize: 11.5, color: 'var(--text)', borderTop: '1px solid var(--border)', verticalAlign: 'top' };
const chip = (c) => ({
  fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 999, whiteSpace: 'nowrap',
  color: c, border: `1px solid ${c}55`, background: 'var(--card)', backgroundImage: `linear-gradient(${c}14, ${c}14)`,
});
const btn = {
  fontSize: 11.5, fontWeight: 700, padding: '4px 10px', borderRadius: 7, cursor: 'pointer',
  background: 'var(--bg3)', color: 'var(--text)', border: '1px solid var(--border2)', fontFamily: 'var(--font-body)',
};

/** กล่องรายการ MAT — ยาวได้ ต้องตัดบรรทัดได้ ไม่ดันตารางล้นจอ */
function MatList({ mats, color }) {
  if (!mats?.length) return <span style={{ color: 'var(--muted)' }}>—</span>;
  return (
    <span>
      {mats.map(m => <Fragment key={m}><span style={{ ...chip(color), fontFamily: 'monospace', fontWeight: 700 }}>{m}</span>{' '}</Fragment>)}
    </span>
  );
}

export default function BomDupPanel({ onOpenSheet }) {
  const { role, fullName } = useContext(UserContext);
  const canReview = can('products', 'edit', role);

  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState('');      // 🔴 โหลดไม่ได้ต้องเขียนบนจอ ห้ามโชว์ "ไม่มีปัญหา"
  const [rows, setRows] = useState([]);            // bom_items (คอลัมน์ที่ใช้เท่านั้น — กฎ egress ข้อ 11)
  const [prods, setProds] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [busyKey, setBusyKey] = useState('');

  const [vFilter, setVFilter] = useState('open');  // open | hot | cleared | all
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState(NO_SORT);
  const [view, setView] = useState('pairs');       // pairs = ตรวจทีละคู่ · groups = อ่านอย่างเดียว
  const [noteFor, setNoteFor] = useState('');      // dupKey ที่เปิดป๊อปอัปตรวจ
  const [noteText, setNoteText] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setLoadErr('');
    /* 🔴 เลือกเฉพาะคอลัมน์ที่ใช้ (bom_items โตได้ · ตารางกว้าง = egress จริง)
       bom_items ปัจจุบัน ~760 แถว — ยังไม่ชนเพดาน 1000 แต่ต้องรู้ตัว ⇒ `.range()` เผื่อโต */
    const [bomRes, prodRes, revRes] = await Promise.all([
      supabaseDR.from('bom_items').select('product_id, mat_no, parent_mat')
        .eq('is_active', true).range(0, 9999),
      supabaseDR.from('dr_products').select('id, mat_no, name, is_operation')
        .eq('is_active', true).range(0, 9999),
      supabaseDR.from('bom_dup_reviews').select('sheet_mat, component_mat, fingerprint, verdict, decision, note, reviewed_by_name, reviewed_at')
        .range(0, 9999),
    ]);
    /* 🔴 supabase-js ไม่ throw ⇒ ต้องอ่าน error เอง · คิวรีหลักล้ม = บอกบนจอ ห้ามโชว์ลิสต์ว่างแล้วให้คนเข้าใจว่า "ไม่มีปัญหา"
       ผลตรวจล้มอย่างเดียว = ยังโชว์ลิสต์ได้ แต่ต้องเขียนว่าสถานะ "ตรวจแล้ว" อาจไม่ครบ */
    const fatal = bomRes.error || prodRes.error;
    if (fatal) { setLoadErr(fatal.message || 'โหลดข้อมูล BOM ไม่สำเร็จ'); setLoading(false); return; }
    setRows(bomRes.data || []);
    setProds(prodRes.data || []);
    if (revRes.error) { setReviews([]); setLoadErr(`${tr("อ่านผลตรวจไม่สำเร็จ")} (${revRes.error.message}) — ${tr("สถานะ \"ตรวจแล้ว\" อาจไม่ครบ")}`); }
    else setReviews(revRes.data || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    let alive = true;                                 // กฎเหล็ก DB ข้อ 4: await แล้ว set state ต้องมี guard
    (async () => { await load(); if (!alive) return; })();
    return () => { alive = false; };
  }, [load]);

  /* ── ตัวลิสต์: คำนวณสดจากข้อมูล แล้วผูกผลตรวจที่คนบันทึกไว้ ── */
  const { pairs, counts, prog, groups, gCounts } = useMemo(() => {
    const matOf = {}, opOf = {}, nameOf = {};
    for (const p of prods) { matOf[p.id] = p.mat_no; opOf[p.id] = !!p.is_operation; nameOf[p.id] = p.name || ''; }
    const opt = {
      isOpSheet: (id) => !!opOf[id],
      infoOfSheet: (id) => ({ mat: matOf[id], name: nameOf[id] }),
    };
    const r = auditBomDupes(rows, matOf, opt);
    /* 📋 มุมมองกลุ่ม — ข้อมูลชุดเดียวกัน ไม่โหลดซ้ำ (ตารางคู่เทียบได้แค่ 2 ใบ ดู BomSheetGroups) */
    const gr = auditBomSheetGroups(rows, matOf, opt);
    const withRev = applyDupReviews(r.pairs, reviews);
    return { pairs: withRev, counts: r.counts, prog: dupProgress(withRev),
      groups: gr.groups, gCounts: gr.counts };
  }, [rows, prods, reviews]);

  /* ค้นหาช่องเดียวเทียบทุกคอลัมน์ · เรียงที่หัวคอลัมน์ (UI §6.69) · ไม่เลือกเรียง = ของร้อนขึ้นก่อนเหมือนเดิม */
  const sth = (k, label, align) => <RegSortTh k={k} sort={sort} onSort={setSort} align={align}>{label}</RegSortTh>;

  const shown = useMemo(() => {
    const verdict = (p) => tr((DUP_VERDICTS[p.verdict] || DUP_VERDICTS.other).label);
    const decided = (p) => (p.cleared ? tr('ตรวจแล้ว') : tr('ยังไม่ตรวจ'));
    return sortRows(pairs.filter(p => {
      if (vFilter === 'open' && p.cleared) return false;
      /* 🔴 ใช้ `isHotPair` ตัวเดียวกับตัวนับหัวจอ — ห้ามเขียนเลข rank ซ้ำที่นี่
         (เคยเพี้ยนจริง: ตัวนับเป็น rank ≤ 4 แต่ตัวกรองยังเป็น rank > 3 = ชิปกับตารางไม่ตรงกัน) */
      if (vFilter === 'hot' && !isHotPair(p)) return false;
      if (vFilter === 'cleared' && !p.cleared) return false;
      return matchesSearch(search, [verdict(p), decided(p), p.sheetMat, p.sheetName, p.mat, p.matName, matLabel(p.mat),
        ...p.onlyHere, ...p.onlyOwn, ...(p.qtyDiff || []).map(d => d.mat)]);
    }), sort, {
      verdict, sheet: p => p.sheetMat, part: p => p.mat, same: p => p.same, diff: p => (p.qtyDiff || []).length,
      here: p => p.onlyHere.length, own: p => p.onlyOwn.length, decided,
    });
  }, [pairs, vFilter, search, sort]);

  const opened = noteFor ? pairs.find(p => p.dupKey === noteFor) : null;

  /* ── กด "ตรวจแล้ว" ─────────────────────────────────────────────────────────────── */
  const saveReview = async (p, decision, note) => {
    if (!canReview) return;
    setBusyKey(p.dupKey);
    /* 🔑 upsert ด้วยคีย์ unique คอลัมน์ล้วน (sheet_mat, component_mat) — ต้องตรงกับ constraint
       🔴 ต่อ `.select('sheet_mat')` แล้วนับแถวผ่าน checkWriteRows (RLS ปฏิเสธ = 0 แถว ไม่มี error) */
    const ok = checkWriteRows(await supabaseDR.from('bom_dup_reviews').upsert({
      sheet_mat: p.sheetMat.toUpperCase(),
      component_mat: p.mat,
      fingerprint: p.fingerprint,          // ลายนิ้วมือ ณ เวลาที่ตรวจ — BOM เปลี่ยน = คู่กลับเข้าคิว
      verdict: p.verdict,
      decision,
      note: (note || '').trim() || null,
      reviewed_by_name: fullName || null,
      reviewed_at: new Date().toISOString(),
      updated_by_name: fullName || null,
    }, { onConflict: 'sheet_mat,component_mat' }).select('sheet_mat'), tr("บันทึกผลตรวจคู่ BOM"));
    setBusyKey('');
    if (!ok) return;
    setNoteFor(''); setNoteText('');
    toast.success(`${tr("บันทึกแล้ว")} — ${decisionLabel(decision)}`);
    await load();
  };

  const clearReview = async (p) => {
    if (!canReview) return;
    setBusyKey(p.dupKey);
    const ok = checkWriteRows(await supabaseDR.from('bom_dup_reviews').delete()
      .eq('sheet_mat', p.sheetMat.toUpperCase()).eq('component_mat', p.mat)
      .select('sheet_mat'), tr("ยกเลิกผลตรวจคู่ BOM"));
    setBusyKey('');
    if (!ok) return;
    setNoteFor(''); setNoteText('');
    toast.info(tr("ยกเลิกผลตรวจแล้ว — คู่นี้กลับเข้าคิว"));
    await load();
  };

  const openNote = (p) => { setNoteFor(p.dupKey); setNoteText(p.review?.note || ''); };
  const pick = useRowPick(shown, p => p.dupKey);
  usePageTools(pick.check(p => p.cleared, openNote));

  if (loading) return <div style={{ padding: 16, fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลด…')}</div>;

  return (
    <>
      {/* 🔴 โหลดไม่ครบต้องเขียนบนจอ — "ลิสต์ว่าง" กับ "คิวรีล่ม" คนละเรื่อง */}
      {loadErr && (
        <div style={{ marginBottom: 12, padding: '9px 13px', borderRadius: 'var(--r-md)', fontSize: 12, fontWeight: 700,
          color: BAD, border: `1px solid ${BAD}55`, background: 'var(--card)',
          backgroundImage: `linear-gradient(${BAD}14, ${BAD}14)` }}>
          ⚠️ {loadErr}
        </div>
      )}

      <StdFilterBar crumbs={[{ label: 'BOM' }, { label: 'BOM ซ้ำ 2 ใบ' }]}>
        <SearchInput value={search} onChange={setSearch} fields={tr('ทุกคอลัมน์ในตาราง')} />
        {view === 'pairs' && <Segmented label={tr('สถานะ')} value={vFilter} onChange={setVFilter} options={[
          { value: 'open', label: `${tr("ยังไม่ตรวจ")} (${prog.open})` },
          { value: 'hot', label: `${tr("ของร้อน")} (${prog.openHot})` },
          { value: 'cleared', label: `${tr("ตรวจแล้ว")} (${prog.cleared})` },
          { value: 'all', label: `${tr("ทั้งหมด")} (${prog.total})` },
        ]} />}
        <Segmented label={tr('มุมมอง')} value={view} onChange={setView} options={[{ value: 'pairs', label: tr('เทียบทีละคู่') }, { value: 'groups', label: tr('เทียบทุกใบ') }]} />
        <InfoMore label={tr('จอนี้บอกอะไร / ป้ายแต่ละแบบหมายถึงอะไร')} id="bom_dup_help">
        <div style={{ fontWeight: 800, color: 'var(--text)', marginBottom: 2 }}>
          {tr("ของชิ้นเดียวถูกกรอกลูกไว้ 2 ที่ — ใบที่ใช้มัน และใบ BOM ของตัวมันเอง")}
        </div>
        {tr("ระบบใช้")} <b>{tr('ชุดของใบที่กำลังกางอยู่ชนะทั้งชุด')}</b> ({tr("ไม่ได้เอา 2 ชุดมารวมกัน) ⇒ ตัวที่มีแต่ในใบของพาร์ทเอง")} <b style={{ color: BAD }}>{tr('ไม่ถูกระเบิดเลย')}</b> ·
        <b> {tr('จอนี้ชี้ให้เห็นอย่างเดียว ไม่ยุบ/ไม่ลบ/ไม่เลือกใบให้เอง')}</b> —
        {tr("ของบางตัวใช้ต่างกันตามรุ่น/ลูกค้าได้จริง การตัดสินเป็นของ")} PE/Planning
          {Object.entries(DUP_VERDICTS).sort((a, b) => a[1].rank - b[1].rank).map(([k, m]) => (
            <div key={k} style={{ marginTop: 6 }}><span style={chip(statusColor(m.tone))}>{tr(m.label)}</span> {m.why}</div>
          ))}
        </InfoMore>
      </StdFilterBar>

      {/* ตัวเลขที่ปุ่มสถานะไม่มี — บรรทัดเดียว (UI §6.73: การ์ดสรุปไม่อยู่บนหัวตารางหน้าตรวจ) */}
      {view === 'pairs' && (
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
          <span style={chip(counts.missingMats ? BAD : OK)}>{tr('MAT ที่หายจากการระเบิด')} {counts.missingMats}</span>
          <span style={chip(counts.thirdSheet ? BAD : OK)}>{tr('มีใบที่ 3 ด้วย')} {counts.thirdSheet}</span>
          <span style={chip(prog.stale ? WARN : OK)}>{tr('ต้องตรวจซ้ำ')} {prog.stale}</span>
        </div>
      )}

      {/* 🔴 ว่างต้องเขียนว่าว่างเพราะอะไร ห้ามซ่อนแผงเงียบๆ */}
      {view === 'groups' ? null : !shown.length ? (
        <div style={{ padding: 20, textAlign: 'center', fontSize: 12.5, color: 'var(--muted)',
          border: '1px dashed var(--border2)', borderRadius: 'var(--r-md)' }}>
          {!prog.total ? tr("✅ ไม่มีคู่ที่นิยามไว้ 2 ใบเลย")
            : vFilter === 'open' ? tr("✅ ตรวจครบทุกคู่แล้ว (กด \"ทั้งหมด\" เพื่อดูย้อนหลัง)")
            : vFilter === 'hot' ? tr("✅ ของร้อนเคลียร์หมดแล้ว")
            : vFilter === 'cleared' ? tr("ยังไม่มีคู่ที่กดตรวจแล้ว")
            : tr("ไม่มีคู่ที่ตรงคำค้น")}
        </div>
      ) : (
        <div style={{ overflowX: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)' }}>
          <table className="tbl-line" style={{ width: '100%', borderCollapse: 'collapse', minWidth: 900 }}>
            <thead>
              <tr style={{ background: 'var(--bg3)' }}>
                {sth('sheet', tr('ใบ'))}{sth('part', tr('พาร์ทที่ถูกนิยาม 2 ที่'))}{sth('verdict', tr('ผลตรวจระบบ'))}{sth('same', tr('ตรงกัน'), 'right')}
                {sth('diff', tr('จำนวนไม่ตรง'), 'right')}{sth('here', tr('มีแต่ใบนี้'), 'right')}
                {sth('own', tr('มีแต่ใบนั้น'), 'right')}{sth('decided', tr('การตัดสิน'))}{!pick.on && <th style={td} />}
              </tr>
            </thead>
            <tbody>
              {shown.map(p => {
                const meta = DUP_VERDICTS[p.verdict] || DUP_VERDICTS.other;
                return (
                  <tr key={p.dupKey} {...pick.row(p, openNote)}>
                    <td className="tbl-grow" style={{ ...td, width: '22%' }}><b style={{ fontFamily: 'monospace' }}>{p.sheetMat}</b> {p.sheetName || ''}</td>
                    <td className="tbl-grow" style={{ ...td, width: '22%' }}><b style={{ fontFamily: 'monospace' }}>{p.mat}</b> {p.matName || ''}</td>
                    <td style={td}><span className="st-badge" style={chip(toneOf(p.verdict))}>{tr(meta.label)}</span></td>
                    <td style={{ ...td, textAlign: 'right' }}>{p.same}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{p.qtyDiff?.length || '—'}</td>
                    <td style={{ ...td, textAlign: 'right' }}>{p.onlyHere.length || '—'}</td>
                    <td style={{ ...td, textAlign: 'right', color: p.missingFromExplode.length ? BAD : undefined }}>{p.onlyOwn.length || '—'}</td>
                    <td style={td}>
                      <CheckState tone={p.cleared ? 'ok' : 'warn'}>{p.cleared ? tr('ตรวจแล้ว') : p.staleReview ? tr('ต้องตรวจซ้ำ') : tr('ยังไม่ตรวจ')}</CheckState>
                    </td>
                    {!pick.on && <td className="tbl-free" style={{ ...td, textAlign: 'right' }}>
                      <CheckPlus done={p.cleared} name={`${p.sheetMat} ${p.mat}`} onClick={() => openNote(p)} />
                    </td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 📋 ตารางกลุ่ม — ปิดหลุมของตารางคู่ (ไม่มีใบของตัวเอง / ใบที่ 3) · อ่านอย่างเดียว */}
      {view === 'groups' && <BomSheetGroups groups={groups} counts={gCounts} search={search} onOpenSheet={onOpenSheet} />}

      {opened && <DupDetail p={opened} canReview={canReview} busy={busyKey === opened.dupKey} note={noteText} setNote={setNoteText}
        onOpenSheet={onOpenSheet} onSave={saveReview} onClear={clearReview} onClose={() => { setNoteFor(''); setNoteText(''); }} />}
    </>
  );
}

/* ป๊อปอัปตรวจคู่ BOM (UI §6.73) — เห็นความต่างครบก่อน แล้วค่อยบันทึก/แก้/ลบผลตรวจ */
function DupDetail({ p, canReview, busy, note, setNote, onOpenSheet, onSave, onClear, onClose }) {
  const meta = DUP_VERDICTS[p.verdict] || DUP_VERDICTS.other;
  const row = (label, body) => <div><div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--muted)', marginBottom: 3 }}>{label}</div>{body}</div>;
  const sheet = (mat, name) => (
    <div>
      <button type="button" onClick={() => onOpenSheet?.(mat)} disabled={!onOpenSheet} data-tip={`${tr("เปิดใบ BOM ของ")} ${mat}`}
        style={{ ...btn, fontFamily: 'monospace', fontWeight: 800, padding: '2px 8px' }}>{mat} ↗</button> {name || '—'}
    </div>
  );
  return (
    <Modal title={tr('ตรวจคู่ BOM')} width={560} busy={busy} onClose={onClose}
      footer={canReview ? <>
        {p.review && <BusyButton bare type="button" className="pg-btn" disabled={busy} onClick={() => onClear(p)} data-tip={tr('ลบผลตรวจ — คู่นี้กลับเข้าคิว')}>{tr('ลบผลตรวจ')}</BusyButton>}
        {DUP_DECISIONS.map(d => (
          <BusyButton bare key={d.value} type="button" className="pg-btn" disabled={busy} data-tip={tr(d.hint)} onClick={() => onSave(p, d.value, note)}>{tr(d.label)}</BusyButton>
        ))}
      </> : undefined}>
      <div style={{ display: 'grid', gap: 12, fontSize: 12.5 }}>
        <div><span style={chip(toneOf(p.verdict))}>{tr(meta.label)}</span> <span style={{ color: 'var(--text2)' }}>{meta.why}</span></div>
        {row(tr('ใบ'), sheet(p.sheetMat, p.sheetName))}
        {row(tr('พาร์ทที่ถูกนิยาม 2 ที่'), sheet(p.mat, p.matName))}
        {/* 🔴 มีใบที่ 3 นิยามไว้ด้วย ⇒ "2 ใบนี้ตรงกัน" ไม่พอที่จะยุบ (เคสจริง 14/10: ยอดนัทเปลี่ยน 4→1) */}
        {p.hasThirdSheet && (
          <div style={{ color: BAD, fontWeight: 700 }}>⚠️ {tr("มีใบที่")} 3: {p.otherSheets.map(o => o.sheetMat || o.sheetId).join(', ')} — {tr('ดูมุมมอง "เทียบทุกใบ" ก่อนตัดสิน')}</div>
        )}
        {row(tr('ตรงกัน'), <>{p.same} ({p.kidsHere.length} / {p.kidsOwn.length})</>)}
        {/* 🔢 เขียนค่าทั้ง 2 ฝั่งเสมอ ห้ามบอกแค่ "ไม่ตรง" · ×2 พอดี = ชิ้น/shot */}
        {p.qtyDiff?.length > 0 && row(tr('จำนวนไม่ตรง (ใบนี้ ↔ ใบนั้น)'), <>
          {p.qtyDiff.map(d => (
            <div key={d.mat} style={{ fontFamily: 'monospace', color: isPairRatio(d.here, d.own) ? WARN : BAD }}>
              {d.mat} <b>{fmtQty(d.here)}</b> ↔ <b>{fmtQty(d.own)}</b>{isPairRatio(d.here, d.own) && ' ×2'}
            </div>
          ))}
          {p.verdict === 'pair_shot' && <div style={{ color: 'var(--muted)' }}>{tr("งานคู่ปั๊มทีเดียวได้ 2 ชิ้น — ใบหนึ่งน่าจะกรอกต่อ shot อีกใบต่อชิ้น")}</div>}
        </>)}
        {p.onlyHere.length > 0 && row(tr('ใบนี้มี แต่ใบนั้นไม่มี'), <MatList mats={p.onlyHere} color={WARN} />)}
        {p.onlyOwn.length > 0 && row(tr('ใบนั้นมี แต่ใบนี้ไม่มี (ไม่ถูกระเบิด)'), <>
          <MatList mats={p.onlyOwn} color={p.verdict === 'op' ? OK : BAD} />
          {p.verdict === 'op' && <div style={{ color: 'var(--muted)' }}>{tr("ใบขั้นงาน — ไม่นับว่าขาด")}</div>}
        </>)}
        {p.review && row(tr('ผลตรวจล่าสุด'), <>
          <b style={{ color: p.cleared ? OK : WARN }}>{decisionLabel(p.review.decision)}</b>{p.review.reviewed_by_name ? ` · ${p.review.reviewed_by_name}` : ''}
          {p.staleReview && <div style={{ color: WARN, fontWeight: 700 }}>⚠️ BOM {tr("เปลี่ยนหลังตรวจ — ต้องตรวจซ้ำ")}</div>}
        </>)}
        {canReview ? row(tr('หมายเหตุ (ไม่ใส่ก็ได้)'),
          <input value={note} onChange={e => setNote(e.target.value)} aria-label={tr('หมายเหตุ (ไม่ใส่ก็ได้)')}
            style={{ width: '100%', fontSize: 13, padding: '7px 9px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border2)', background: 'var(--bg)', color: 'var(--text)' }} />)
          : <div style={{ color: 'var(--muted)' }}>{tr('ต้องมีสิทธิ์ products:edit')}</div>}
      </div>
    </Modal>
  );
}
