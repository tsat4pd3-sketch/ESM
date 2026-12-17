import { useState, useEffect, useMemo, useCallback } from 'react';
import { supabaseDR } from '../supabaseClient';
import { toast } from './Toast';
import { allocatePurchaseCount, buildReceiptRows, RECEIPT_LINE } from '../utils/stockReceipt';

import { tr } from '../utils/i18n';
import Icon from './Icon';
import BusyButton from './BusyButton';
/* ═══ 🛒 สั่งซื้อ/รับเข้า "รวมยอดทั้งพาร์ท" — คิวจัดซื้อ ═══════════════════════════
   ที่มา: `fn_explode_child_demand` ออกใบ **1 ใบต่อ 1 ล็อต** (เพดาน 50 ใบ/การปิดออเดอร์)
   ⇒ คิวจริง 2,211 ใบ = แค่ ~25 พาร์ท · ตัวอย่าง 30045438 = **384 ใบ** ของพาร์ทเดียว
   เลื่อนสถานะทีละใบ = ใช้งานจริงไม่ได้ (กด 384 ครั้ง)

   ⚠️⚠️ กฎเหล็ก 3 ข้อของตัวนี้ (ห้ามลัด):

   1) **ต้องดึงใบจริงมาก่อนเสมอ ห้ามเดา qty จาก min/max ของวิว**
      `50031601` มีตั้งแต่ 100 ถึง 1,000 ชิ้น/ใบ — เดาแล้วโพสต์สต็อกผิดทันที

   2) **ปลายทางต้องยึด `dest_line` ของ "ใบจริงที่อัปเดตสำเร็จ" ไม่ใช่ที่การ์ดโชว์**
      วิว group ด้วย (mat_no, status) แล้วเอา `min(dest_line)` มาโชว์ — วัดจริง 2026-09-02:
      **8 จาก 25 กลุ่มมีหลายปลายทาง** (50031601 → 5 ไลน์ · 30045438 → 3 ไลน์)
      ยึดไลน์บนการ์ดโพสต์ทีเดียว = ของเข้าไลน์เดียวทั้งที่ใบกระจายไป 3-5 ไลน์

   3) **โพสต์สต็อกจากยอดที่อัปเดต "สำเร็จจริง" เท่านั้น**
      update ใช้ compare-and-swap (`.eq('status', prev)`) — ใบที่คนอื่นเลื่อนไปแล้ว/ยกเลิกแล้ว
      จะไม่ถูกแตะ · ถ้าเอายอดที่ "ตั้งใจจะเลื่อน" ไปโพสต์ = สต็อกเกินจริง

   📦 ledger: รับเข้าหลายใบ → **1 แถว ลงที่คลัง** (384 ใบ = 384 แถว ทั้งที่ไม่มีคอลัมน์ผูกกลับใบเลย
      → แยกแถวไม่ได้เพิ่ม traceability · ใบเองมี received_by/received_at เป็นหลักฐานอยู่แล้ว)

   🔴 2026-10-01 — **ของที่รับเข้าลงที่คลัง (`RECEIPT_LINE`) ไม่ใช่ `dest_line` อีกต่อไป**
      `dest_line` = "ไลน์ไหนจะ*ใช้*" ไม่ใช่ "ของ*อยู่*ที่ไหน" — เอามาใช้เป็น line_name ทำให้ของทั้ง PO
      เด้งไปกองหน้าไลน์ทันที (วัดจริง: 10 แถว 1.34 ล้านชิ้น = 76% ของยอดค้างทั้งระบบ)
      กฎ + ตัวเลข + ตัวสร้างแถว → `src/utils/stockReceipt.js` (มีเทส) **ห้ามประกอบแถวเองที่นี่**

   📥 04/12 (คำสั่ง user "งานเข้ามาไม่เต็มจำนวน แต่แก้ยอดไม่ได้ — ทำเหมือนรอรับเข้า") — `count` = โหมด **ยอดไม่ตรง**
      กรอกยอดที่นับได้จริง + เหตุผล ⇒ ปัน FIFO (`allocatePurchaseCount`) · ใบเต็ม = รับเข้า · ใบที่ตัดผ่านกลาง = แก้ qty เป็นส่วนที่มา
      + **ใบใหม่ "รอของเข้า" = ส่วนที่ขาด** (ซัพพลายเออร์ส่งตาม · ไม่หายจากคิว) · ใบหลังจากนั้นไม่แตะ
      · ledger ล้ม = คืนทุกอย่าง (ใบเต็มคืนสถานะ · ใบแตกคืน qty · ใบส่วนขาด → `cancelled` เพราะ anon ไม่มีสิทธิ์ DELETE)
   ═══════════════════════════════════════════════════════════════════════════════ */

const IN_CHUNK = 120;                       // กฎโปรเจค: .in() แบ่งก้อนละ 120 กัน URL ยาวเกิน
const fmt = (n) => (Number(n) || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });

export default function PurchaseBulkModal({ group, next, nextLabel, fullName, workDate, onClose, onDone, count = false }) {
  const [slips, setSlips]   = useState(null);   // null = ยังโหลด
  const [err, setErr]       = useState('');
  const [take, setTake]     = useState('');     // จำนวนใบที่จะเลื่อน (ว่าง = ทั้งหมด)
  const [busy, setBusy]     = useState(false);
  const countMode = count && next === 'received';
  const [counted, setCounted] = useState('');     // ยอดที่นับได้จริง (โหมดยอดไม่ตรง)
  const [reason, setReason]   = useState('');

  const mat = group?.mat_no;
  const prev = group?.status;

  /* ดึงใบจริงทั้งกลุ่ม (mat_no + status = คีย์เดียวกับวิว) เรียงเก่าสุดก่อน
     — เก่าก่อนคือลำดับที่ควรได้ของก่อน และตรงกับ first_id ที่ปุ่มทีละใบใช้ */
  const load = useCallback(async () => {
    if (!mat || !prev) return;
    setErr(''); setSlips(null);
    const rows = [];
    let from = 0;
    for (;;) {
      const { data, error } = await supabaseDR.from('purchase_requests')
        .select('id, qty, dest_line, supplier, part_name, work_date, status, source_prod_no, ordered_by, ordered_at, ordered_by_uid')
        .eq('mat_no', mat).eq('status', prev)
        .order('created_at', { ascending: true }).order('id', { ascending: true })
        .range(from, from + 999);
      if (error) { setErr(error.message); setSlips([]); return; }
      rows.push(...(data || []));
      if (!data || data.length < 1000) break;
      from += 1000;
    }
    setSlips(rows);
  }, [mat, prev]);

  useEffect(() => { load(); }, [load]);

  const n = useMemo(() => {
    if (!slips) return 0;
    const want = take === '' ? slips.length : Math.floor(Number(take) || 0);
    return Math.max(0, Math.min(slips.length, want));
  }, [take, slips]);

  const picked = useMemo(() => (slips || []).slice(0, n), [slips, n]);

  /* แยกตามปลายทางจริง — ตัวเลขนี้คือสิ่งที่จะถูกโพสต์เข้าคลัง (ถ้าเป็นขั้นรับเข้า) */
  const byDest = useMemo(() => {
    const m = new Map();
    picked.forEach(s => {
      const k = s.dest_line || '';
      const cur = m.get(k) || { dest: k, slips: 0, qty: 0 };
      cur.slips += 1; cur.qty += Number(s.qty) || 0;
      m.set(k, cur);
    });
    return [...m.values()].sort((a, b) => b.qty - a.qty);
  }, [picked]);

  const pickedQty = useMemo(() => picked.reduce((s, r) => s + (Number(r.qty) || 0), 0), [picked]);
  const noDest    = byDest.find(d => !d.dest);
  /* โหมดยอดไม่ตรง: นับได้ต้อง 0 < x < ยอดใบที่เลือก (เท่ากัน = ใช้ปุ่มรับปกติ · เกิน = ลงที่ตรวจนับ/เฟิร์มยอด) */
  const cnt = Number(counted);
  const countErr = !countMode ? '' : counted === '' ? tr('กรอกยอดที่นับได้จริง')
    : !(cnt > 0) ? tr('ยอดที่นับได้ต้องมากกว่า 0 — ของยังไม่มา ไม่ต้องกดรับ')
      : cnt >= pickedQty ? tr('นับได้เท่ากับ/เกินยอดใบ — ใช้ปุ่มรับเข้าปกติ · ของเกินลงที่ ตรวจนับ/เฟิร์มยอด')
        : !reason.trim() ? tr('ใส่เหตุผลที่ยอดไม่ตรง') : '';
  const alloc = useMemo(() => (countMode && cnt > 0 && cnt < pickedQty ? allocatePurchaseCount(picked, cnt) : null), [countMode, cnt, pickedQty, picked]);

  /* คืนใบที่ claim ไปแล้วกลับสถานะเดิม (กฎข้อ 6) · คืน { reverted, backErr } — นับแถวจริง ไม่เชื่อ !error */
  const revertClaimed = async (ids) => {
    let reverted = 0;
    for (let i = 0; i < ids.length; i += IN_CHUNK) {
      const { data: back, error: eBack } = await supabaseDR.from('purchase_requests')
        .update({ status: prev, ...(next === 'ordered' ? { ordered_by: null, ordered_at: null } : {}),
          ...(next === 'received' ? { received_by: null, received_at: null } : {}) })
        .in('id', ids.slice(i, i + IN_CHUNK)).eq('status', next).select('id');
      if (eBack) return { reverted, backErr: eBack.message };
      reverted += back?.length || 0;
    }
    return { reverted, backErr: '' };
  };

  /* 📥 ยอดไม่ตรง — ลำดับ: ใบเต็ม (CAS) → ใบแตก (CAS + qty เดิม) → ใบส่วนขาด (insert รอของเข้า) → ledger · ล้มที่ไหน = คืนทั้งหมด */
  const runCount = async () => {
    const now = new Date().toISOString();
    const recv = { status: 'received', received_by: fullName || 'สโตร์', received_at: now };
    const done = []; let splitDone = null; let restId = null;
    const undo = async () => {
      const notes = [];
      const { reverted, backErr } = await revertClaimed(done.filter(r => r.id !== splitDone?.id).map(r => r.id));
      if (backErr || reverted !== done.length - (splitDone ? 1 : 0)) notes.push(`คืนใบเต็มได้ ${reverted} ใบ${backErr ? ` (${backErr})` : ''}`);
      if (splitDone) {
        const { data: b, error: e } = await supabaseDR.from('purchase_requests')
          .update({ qty: alloc.split.slip.qty, status: prev, received_by: null, received_at: null })
          .eq('id', splitDone.id).eq('status', 'received').select('id');
        if (e || !b?.length) notes.push(`คืนใบที่แตกไม่ได้${e ? ` (${e.message})` : ''}`);
      }
      if (restId) {
        const { data: b, error: e } = await supabaseDR.from('purchase_requests')
          .update({ status: 'cancelled' }).eq('id', restId).eq('status', prev).select('id');
        if (e || !b?.length) notes.push(`ยกเลิกใบส่วนขาดไม่ได้${e ? ` (${e.message})` : ''}`);
      }
      return notes.join(' · ');
    };
    try {
      const fullIds = alloc.full.map(s => s.id);
      for (let i = 0; i < fullIds.length; i += IN_CHUNK) {
        const { data, error } = await supabaseDR.from('purchase_requests')
          .update(recv).in('id', fullIds.slice(i, i + IN_CHUNK)).eq('status', prev)
          .select('id, qty, dest_line, part_name, work_date');
        if (error) throw new Error(error.message);
        done.push(...(data || []));
      }
      if (done.length < fullIds.length) throw new Error(tr('มีใบถูกคนอื่นเลื่อน/ยกเลิกไประหว่างนี้ — โหลดใหม่แล้วนับอีกครั้ง'));
      if (alloc.split) {
        const sp = alloc.split;
        const { data, error } = await supabaseDR.from('purchase_requests')
          .update({ ...recv, qty: sp.take }).eq('id', sp.slip.id).eq('status', prev).eq('qty', sp.slip.qty)
          .select('id, qty, dest_line, part_name, work_date');
        if (error) throw new Error(error.message);
        if (!data?.length) throw new Error(tr('มีใบถูกคนอื่นเลื่อน/ยกเลิกไประหว่างนี้ — โหลดใหม่แล้วนับอีกครั้ง'));
        splitDone = data[0]; done.push(data[0]);
        const o = sp.slip;
        const { data: ins, error: eIns } = await supabaseDR.from('purchase_requests').insert([{
          mat_no: mat, part_name: o.part_name ?? group.part_name ?? null, qty: sp.rest, dest_line: o.dest_line ?? null,
          supplier: o.supplier ?? null, source_prod_no: o.source_prod_no ?? null, work_date: o.work_date ?? null,
          status: prev, ordered_by: o.ordered_by ?? null, ordered_at: o.ordered_at ?? null, ordered_by_uid: o.ordered_by_uid ?? null,
        }]).select('id');
        if (eIns || !ins?.length) throw new Error(`${tr('ตั้งใบส่วนที่ขาดไม่ได้')}${eIns ? ` (${eIns.message})` : ''}`);
        restId = ins[0].id;
      }
      const rows = buildReceiptRows({ matNo: mat, partName: group.part_name, slips: done, supplier: group.supplier, workDate, by: fullName,
        diff: { expected: pickedQty, counted: cnt, reason } });
      const { error: eLedger } = await supabaseDR.from('line_stock_transactions').insert(rows);
      if (eLedger) throw new Error(eLedger.message);
      const short = pickedQty - cnt;
      toast.success(`✅ ${tr('รับเข้า')} ${RECEIPT_LINE} · ${mat} ${fmt(cnt)} ${tr('ชิ้น')} · ${tr('ขาด')} ${fmt(short)} ${tr('ชิ้น ยังรอของเข้า')}`);
      await onDone?.(); onClose?.();
    } catch (e) {
      const back = await undo();
      toast.error(`${tr('รับเข้าคลังไม่สำเร็จ')} — ${e.message || String(e)}${back ? ` · ⚠️ ${back} — ${tr('แจ้ง admin')}` : ` · ${tr('คืนสถานะเดิมแล้ว ลองใหม่ได้')}`}`);
      await load(); await onDone?.();
    }
  };

  const run = async () => {
    if (!picked.length || busy) return;
    if (countMode && (countErr || !alloc)) { toast.error(countErr || tr('ยอดไม่ถูกต้อง')); return; }
    setBusy(true);
    if (countMode) { try { await runCount(); } finally { setBusy(false); } return; }
    try {
      const patch = { status: next };
      const now = new Date().toISOString();
      if (next === 'ordered')  { patch.ordered_by  = fullName || 'จัดซื้อ'; patch.ordered_at  = now; }
      if (next === 'received') { patch.received_by = fullName || 'สโตร์';   patch.received_at = now; }

      /* compare-and-swap แบบเป็นก้อน — เลื่อนได้เฉพาะใบที่ยังอยู่สถานะเดิมที่เราเห็นตอนกด
         คืน id + qty + dest_line ของ "ใบที่ขยับจริง" มาใช้โพสต์สต็อก (ห้ามใช้ยอดที่ตั้งใจ) */
      const done = [];
      const ids = picked.map(s => s.id);
      for (let i = 0; i < ids.length; i += IN_CHUNK) {
        const part = ids.slice(i, i + IN_CHUNK);
        const { data, error } = await supabaseDR.from('purchase_requests')
          .update(patch).in('id', part).eq('status', prev)
          .select('id, qty, dest_line, part_name, work_date');
        if (error) {
          /* ก้อนก่อนหน้าถูก claim ไปแล้ว แต่ยังไม่มีแถวสต็อก ⇒ คืนก่อนโยน (ไม่งั้นค้าง "รับเข้าแล้ว" กดใหม่ไม่ได้) */
          const { reverted, backErr } = await revertClaimed(done.map(r => r.id));
          throw new Error(reverted === done.length
            ? `เลื่อนสถานะไม่สำเร็จ — ไม่มีใบไหนเปลี่ยน ลองกดใหม่อีกครั้ง (${error.message})`
            : `เลื่อนสถานะไม่สำเร็จ และคืนได้แค่ ${reverted} จาก ${done.length} ใบที่เลื่อนไปแล้ว — แจ้ง admin (${error.message}${backErr ? ` · ${backErr}` : ''})`);
        }
        done.push(...(data || []));
      }

      if (!done.length) {
        toast.error(tr("ไม่มีใบไหนถูกเลื่อน — อาจถูกคนอื่นเลื่อน/ยกเลิกไปแล้ว"));
        await onDone?.(); onClose?.(); return;
      }

      let posted = 0;
      if (next === 'received') {
        /* ของเข้าคลังก้อนเดียว = แถวเดียว · ไลน์ที่รอของถูกเขียนไว้ในหมายเหตุ (ดูหัวไฟล์ + stockReceipt.js)
           ⚠️ ใบที่ไม่ระบุปลายทางก็รับเข้าคลังได้ — "ไม่รู้ว่าใครจะใช้" ไม่ได้แปลว่า "ของไม่ได้มา" */
        posted = done.length;
        const rows = buildReceiptRows({
          matNo: mat, partName: group.part_name, slips: done,
          supplier: group.supplier, workDate, by: fullName,
        });
        const { error: eLedger } = rows.length
          ? await supabaseDR.from('line_stock_transactions').insert(rows)
          : { error: null };
        /* 🔴 06/10 — claim สถานะไปแล้ว (CAS ข้างบน) แต่ ledger ล้ม ⇒ **ต้องคืนใบที่ขยับทั้งหมด** (กฎข้อ 6)
           เดิมแค่ toast "ไปบันทึกเองที่ Line Stock" ⇒ ใบค้าง "รับเข้าแล้ว" ทั้งที่สต็อกไม่ขึ้น และกดใหม่ไม่ได้อีก
           (ปุ่มทีละใบ `advancePurchase` คืนสถานะอยู่แล้ว — ทางรวมยอดต้องเหมือนกัน) */
        if (eLedger) {
          const { reverted, backErr } = await revertClaimed(done.map(r => r.id));
          throw new Error(reverted === done.length
            ? `รับเข้าคลังไม่สำเร็จ — คืน ${done.length} ใบกลับเป็นสถานะเดิมแล้ว ลองกดใหม่อีกครั้ง (${eLedger.message})`
            : `รับเข้าคลังไม่สำเร็จ และคืนสถานะได้แค่ ${reverted} จาก ${done.length} ใบ — ที่เหลือค้าง "รับเข้าแล้ว" ทั้งที่สต็อกยังไม่เข้า แจ้ง admin ทันที (${eLedger.message}${backErr ? ` · ${backErr}` : ''})`);
        }
      }

      /* รายงานผลตามจริง — สำเร็จไม่ครบ ห้ามขึ้น toast เขียวเฉยๆ */
      const short = done.length < picked.length;
      if (short) {
        toast.error(`${tr("เลื่อนได้")} ${done.length} ${tr("จาก")} ${picked.length} ${tr("ใบ — ที่เหลือถูกคนอื่นเลื่อน/ยกเลิกไปแล้ว")}`);
      } else {
        toast.success(next === 'ordered'
          ? `${tr("บันทึกสั่งซื้อ")} ${mat} · ${done.length} ${tr("ใบ รวม")} ${fmt(done.reduce((s, r) => s + (Number(r.qty) || 0), 0))} ${tr("ชิ้น")}`
          : `✅ ${tr("รับเข้า")} ${RECEIPT_LINE} · ${mat} · ${posted} ${tr("ใบ รวม")} ${fmt(done.reduce((s, r) => s + (Number(r.qty) || 0), 0))} ${tr("ชิ้น — ไลน์เบิกจากคลังอีกที")}`);
      }
      await onDone?.();
      onClose?.();
    } catch (e) {
      toast.error(e.message || String(e));
      await load(); await onDone?.();   // ใบอาจถูกคืน/ขยับบางส่วน — โหลดใหม่ให้จอตรงความจริง
    } finally { setBusy(false); }
  };

  const box = { background: 'var(--card)', border: '1px solid var(--border2)', borderRadius: 10, padding: '10px 12px' };

  return (
    /* ⚠️ ไม่ปิดจากการคลิกพื้นหลัง — กรอกจำนวนค้างแล้วเผลอแตะข้างนอกไม่ควรหาย */
    <div style={{ position: 'fixed', inset: 0, background: 'var(--scrim)', WebkitBackdropFilter: 'var(--scrim-blur)', backdropFilter: 'var(--scrim-blur)', zIndex: 3000,
      display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}>
      <div style={{ background: 'var(--bg2-surf)', border: '1px solid var(--border2)', borderRadius: 'var(--r-lg)',
        width: 'min(560px, 100%)', maxHeight: '90vh', overflowY: 'auto', padding: 18 }}>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 15, fontWeight: 800, color: 'var(--text)' }}>{countMode ? `${tr('ยอดไม่ตรง — รับเข้าตามที่นับได้จริง')}` : <>{nextLabel} {tr('— รวมยอดทั้งพาร์ท')}</>}</span>
          <button onClick={onClose} disabled={busy}
            style={{ marginLeft: 'auto', fontSize: 12, padding: '4px 10px', borderRadius: 'var(--r-md)', cursor: busy ? 'not-allowed' : 'pointer',
              background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)', fontFamily: 'var(--font-body)' }}>✕</button>
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 12 }}>
          <b style={{ color: 'var(--text)' }}>{mat}</b> · {group.part_name || '—'}
          {group.supplier && <> · {group.supplier}</>}
        </div>

        {slips === null && <div style={{ padding: 20, textAlign: 'center', color: 'var(--muted)', fontSize: 12.5 }}>{tr('กำลังอ่านใบจริง…')}</div>}

        {err && (
          <div style={{ ...box, borderColor: 'rgba(239,68,68,0.4)', background: 'rgba(239,68,68,0.07)', color: 'var(--red)', fontSize: 12 }}>
            🔴 {tr("อ่านใบสั่งซื้อไม่สำเร็จ")} — {err}
          </div>
        )}

        {slips && !err && (slips.length === 0 ? (
          <div style={{ ...box, fontSize: 12.5, color: 'var(--muted)' }}>
            {tr("ไม่มีใบที่สถานะนี้แล้ว — อาจถูกเลื่อน/ยกเลิกไปก่อนหน้า")}
          </div>
        ) : (<>
          <div style={{ ...box, marginBottom: 10 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 12.5, color: 'var(--text2)' }}>{tr('เลื่อนกี่ใบ')}</span>
              <input type="number" min={1} max={slips.length} value={take}
                onChange={e => setTake(e.target.value)} placeholder={String(slips.length)} disabled={busy}
                style={{ width: 110, padding: '5px 9px', fontSize: 13, borderRadius: 'var(--ctl-r)',
                  background: 'var(--bg3-surf)', color: 'var(--text)', border: '1px solid var(--border2)' }} />
              <button onClick={() => setTake('')} disabled={busy}
                style={{ fontSize: 11.5, fontWeight: 700, padding: '5px 10px', borderRadius: 'var(--r-md)', cursor: 'pointer',
                  background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)', fontFamily: 'var(--font-body)' }}>
                {tr('ทั้งหมด (')}{fmt(slips.length)})
              </button>
            </div>
            {/* ⭐ ยอดจริงจากใบที่จะเลื่อน ไม่ใช่ค่าประมาณจาก min/max */}
            <div style={{ fontSize: 13, marginTop: 8, color: 'var(--text)' }}>
              {tr("จะเลื่อน")} <b style={{ color: 'var(--accent)' }}>{fmt(n)}</b> {tr('ใบ · รวม')}{' '}
              <b style={{ color: 'var(--accent)' }}>{fmt(pickedQty)}</b> {tr("ชิ้น")}
              <span style={{ color: 'var(--muted)', fontSize: 11.5 }}> {tr('(นับจากใบจริง เรียงเก่าสุดก่อน)')}</span>
            </div>
            {n < slips.length && (
              <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 2 }}>
                {tr("เหลือค้างในคิว")} {fmt(slips.length - n)} {tr('ใบ ·')} {fmt(slips.reduce((s, r) => s + (Number(r.qty) || 0), 0) - pickedQty)} {tr("ชิ้น")}
              </div>
            )}
          </div>

          {countMode && (
            <div style={{ ...box, marginBottom: 10, borderColor: 'var(--amber-line)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <span style={{ fontSize: 12.5, color: 'var(--text2)', fontWeight: 700 }}>{tr('นับได้จริง (ชิ้น)')}</span>
                <input type="number" min={1} value={counted} onChange={e => setCounted(e.target.value)} disabled={busy} autoFocus
                  placeholder={fmt(pickedQty)} aria-label={tr('นับได้จริง (ชิ้น)')}
                  style={{ width: 130, padding: '5px 9px', fontSize: 13, borderRadius: 'var(--ctl-r)', background: 'var(--bg3-surf)', color: 'var(--text)', border: '1px solid var(--border2)' }} />
                <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('จากใบ')} {fmt(pickedQty)} {tr('ชิ้น')}</span>
              </div>
              <input type="text" value={reason} onChange={e => setReason(e.target.value)} disabled={busy}
                placeholder={tr('เหตุผล เช่น ซัพพลายเออร์ส่งไม่ครบ / ของเสียจากขนส่ง')} aria-label={tr('เหตุผลที่ยอดไม่ตรง')}
                style={{ width: '100%', marginTop: 8, padding: '6px 9px', fontSize: 13, borderRadius: 'var(--ctl-r)', background: 'var(--bg3-surf)', color: 'var(--text)', border: '1px solid var(--border2)', boxSizing: 'border-box' }} />
              {alloc ? (
                <div style={{ fontSize: 12.5, marginTop: 8, color: 'var(--text)', lineHeight: 1.6 }}>
                  ✅ {tr('รับเข้าคลัง')} <b>{fmt(cnt)}</b> {tr('ชิ้น')} ({fmt(alloc.full.length)} {tr('ใบเต็ม')}{alloc.split ? ` + ${tr('แตก 1 ใบ')}` : ''})<br />
                  ⏳ {tr('ส่วนที่ขาด')} <b style={{ color: 'var(--amber)' }}>{fmt(pickedQty - cnt)}</b> {tr('ชิ้น ยังค้าง "รอของเข้า"')}
                  {alloc.split ? ` (${tr('ใบใหม่')} ${fmt(alloc.split.rest)} ${tr('ชิ้น')}${alloc.untouched.length ? ` + ${tr('ใบเดิม')} ${fmt(alloc.untouched.length)} ${tr('ใบ')}` : ''})` : ` (${tr('ใบเดิม')} ${fmt(alloc.untouched.length)} ${tr('ใบ')})`}
                </div>
              ) : countErr && counted !== '' && <div style={{ fontSize: 12, marginTop: 8, color: 'var(--amber)' }}>{countErr}</div>}
            </div>
          )}

          {/* ปลายทางจริง — กลุ่มนี้อาจกระจายหลายไลน์ทั้งที่การ์ดโชว์ไลน์เดียว */}
          <div style={{ ...box, marginBottom: 10 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', marginBottom: 6 }}>
              {tr("ปลายทางของใบที่จะเลื่อน")} ({byDest.length} {tr("แห่ง")})
              {next === 'received' && <span style={{ fontWeight: 400, color: 'var(--muted)' }}> {tr('— สต็อกจะถูกเติมแยกตามนี้')}</span>}
            </div>
            {byDest.map(d => (
              <div key={d.dest || '_none'} style={{ display: 'flex', gap: 8, fontSize: 12.5, padding: '3px 0',
                color: d.dest ? 'var(--text)' : '#f59e0b' }}>
                <span style={{ flex: 1 }}>{d.dest || tr('⚠ ไม่ได้ระบุปลายทาง')}</span>
                <span style={{ color: 'var(--muted)' }}>{fmt(d.slips)} {tr('ใบ')}</span>
                <span style={{ fontWeight: 700, minWidth: 80, textAlign: 'right' }}>{fmt(d.qty)} {tr('ชิ้น')}</span>
              </div>
            ))}
          </div>

          {noDest && next === 'received' && (
            <div style={{ ...box, borderColor: 'rgba(245,158,11,0.4)', background: 'rgba(245,158,11,0.07)',
              fontSize: 12, color: 'var(--text2)', marginBottom: 10 }}>
              ⚠️ <b style={{ color: 'var(--amber)' }}>{fmt(noDest.slips)} {tr('ใบ ไม่ได้ระบุปลายทางสโตร์')}</b> — {tr("ใบจะถูกเลื่อนเป็นรับเข้า แต่")} <b>{tr('สต็อกส่วนนั้น (')}{fmt(noDest.qty)} {tr("ชิ้น) จะไม่ถูกเติม")}</b> {tr("ต้องไปบันทึกรับเข้าเองที่")} <Icon glyph="📦" size="1em" /> Line Stock
            </div>
          )}

          <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
            <button onClick={onClose} disabled={busy}
              style={{ fontSize: 12.5, fontWeight: 700, padding: '8px 14px', borderRadius: 'var(--r-md)', cursor: busy ? 'not-allowed' : 'pointer',
                background: 'var(--bg3-surf)', color: 'var(--text2)', border: '1px solid var(--border2)', fontFamily: 'var(--font-body)' }}>{tr('ยกเลิก')}</button>
            <BusyButton bare onClick={run} busy={busy} busyLabel={tr("กำลังบันทึก…")} disabled={!n || (countMode && !!countErr)}
              style={{ fontSize: 12.5, fontWeight: 800, padding: '8px 16px', borderRadius: 'var(--r-md)',
                cursor: busy || !n || (countMode && countErr) ? 'not-allowed' : 'pointer', opacity: busy || !n || (countMode && countErr) ? 0.6 : 1,
                background: 'var(--accent)', color: 'var(--accent-ink)', border: '1px solid var(--accent)', fontFamily: 'var(--font-body)' }}>
              {countMode ? `${tr('รับเข้าตามที่นับ')} ${alloc ? fmt(cnt) : '—'} ${tr('ชิ้น')}` : `${nextLabel} ${fmt(n)} ${tr("ใบ")}`}
            </BusyButton>
          </div>
        </>))}
      </div>
    </div>
  );
}
