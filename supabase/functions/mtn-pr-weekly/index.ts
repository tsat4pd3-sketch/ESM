// 🛒 mtn-pr-weekly — สรุป "ใบ MO ที่ลูปจัดซื้อ (PR) ยังไม่จบ" รายสัปดาห์  (DR project · 2026-12-08)
//
// คำสั่ง user 08/12 (หลังเจอใบ O-MTN.2026/11-84 ที่กระดิ่งบอกให้อนุมัติแต่กดไม่ได้):
//   *"ตรวจใบอื่นด้วยว่ามีใบไหนติด loop pr แบบนี้อีก"* → วัดได้ 11 ใบ เก่าสุดค้าง 45 วัน
//   แล้ว user เลือกทางที่ 1 = **สรุปรายสัปดาห์ส่งหาหัวหน้าช่าง + จัดซื้อ**
//
// ทำไมต้องเป็น "สรุป" ไม่ใช่กระดิ่งรายใบ (วัดจริง 08/12):
//   กระดิ่งรายใบของ 11 ใบนี้ยิงไปแล้วทุกใบตั้งแต่ ต.ค. — **อ่าน 0 ทุกใบ ทุกเรื่อง**
//   ⇒ เพิ่มกระดิ่งรายใบอีกไม่ช่วย · สิ่งที่ยังไม่มีใครเห็นคือ **"ค้างมากี่วันแล้ว และกองอยู่ที่ใคร"**
//
// 🔴 เกณฑ์ "ลูป PR ยังไม่จบ" = เหตุบล็อก 2 แบบของ `moCloseGate()` (src/utils/moChase.js) เป๊ะ:
//     (ก) pr_open — มีใบขอซื้อที่ยังไม่รับของและยังไม่ยกเลิก
//     (ข) no_pr   — เส้นทางบังคับเปิด PR แต่ไม่มีใบที่ยังไม่ถูกยกเลิกเลย (ลูปที่ไม่เคยเริ่ม)
//   ⚠️ ค่าคงที่ 3 ชุดข้างล่างเป็น **สำเนาของกฎฝั่ง JS** (edge import จาก src/ ไม่ได้)
//      ⇒ ด่าน `mtn-pr-weekly-mirrors-js` (regressionGuards) เทียบ 3 ชุดนี้กับต้นฉบับทุกครั้งที่ build
//      แก้ฝั่งใดฝั่งหนึ่งแล้วไม่แก้อีกฝั่ง = build ไม่ผ่าน (กันกฎ 2 ชุด drift เงียบ)
//
// 🔴 ต่างจากด่านปิดใบตรงเดียว: **ที่นี่ไม่สนว่าใบถึงขั้นปิดหรือยัง** — ใบที่ยังซ่อมอยู่แต่ PR ค้าง
//    38 วันก็คือของที่ต้องไปตามเหมือนกัน (ด่านปิดใบสนเฉพาะตอนจะเซ็นปิด)
//
// ส่งผ่าน edge กลาง Main `send-event-notification` เรื่อง `mtn_pr_stuck_weekly`
//   ผู้รับตั้งที่ /notification-config (ห้าม hardcode) · ไม่มีใบค้าง = **ไม่ส่งอะไรเลย**
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const NOTIFY_URL = 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1/send-event-notification';
const NOTIFY_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV3aGRmcXdmd29maXZvanRzaXpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODA5NjYsImV4cCI6MjA5MjQ1Njk2Nn0.mGrLjRFmtNtpyAu3aBduKqixyb3AjQDCid06qpBzrxw';

/* ── สำเนากฎฝั่ง JS (มีด่านเทียบ) ─────────────────────────────────────────── */
const MO_DONE = ['closed', 'rejected', 'transferred', 'cancelled'];      // mtnStepPerm.MO_DONE_STATUSES
const PR_CLOSED = ['received', 'cancelled'];                             // moChase.openPrRows (ตัดออก)
const NEEDS_PR_PATHS = ['inhouse_pr', 'outsource', 'blocked'];           // mtnPurchase.REPAIR_PATHS[].needsPr

const DAY = 86400000;
const days = (iso: string | null, now: number) =>
  (iso ? Math.floor((now - new Date(iso).getTime()) / DAY) : null);

/* 4 ถัง = "ไปตามใคร" (เรียงตามคนที่ลงมือได้ก่อน) — ชื่อถังต้องบอกการกระทำ ไม่ใช่สถานะเฉยๆ */
const BUCKETS = [
  { key: 'no_pr',      icon: '⚠️', title: 'ยังไม่เปิดใบขอซื้อเลย',        who: 'ช่างเจ้าของใบ / แอดมินช่าง — เปิด PR หรือเปลี่ยนเส้นทางเป็น "ซ่อมเองได้"' },
  { key: 'wait_prno',  icon: '⏳', title: 'เปิดแล้ว แต่ยังไม่มีเลข PR',    who: 'แอดมินช่าง — คีย์เลข PR จาก SAP' },
  { key: 'wait_po',    icon: '🧾', title: 'มีเลข PR แล้ว แต่ยังไม่ได้สั่งซื้อ', who: 'จัดซื้อ — ออก PO' },
  { key: 'wait_goods', icon: '🚚', title: 'สั่งแล้ว รอของเข้า',            who: 'จัดซื้อ / ผู้ขาย — ตามของ' },
];

Deno.serve(async () => {
  try {
    const now = Date.now();
    const [moRes, prRes] = await Promise.all([
      db.from('mtn_orders')
        .select('id, mo_no, status, line_name, machine_no, repair_path, report_at, mtn_dept')
        .not('status', 'in', `(${MO_DONE.join(',')})`).limit(2000),
      db.from('mtn_purchase_requests')
        .select('order_id, pr_no, po_no, status, requested_at').not('order_id', 'is', null).limit(5000),
    ]);
    if (moRes.error) return new Response(JSON.stringify({ error: moRes.error.message }), { status: 500 });
    if (prRes.error) return new Response(JSON.stringify({ error: prRes.error.message }), { status: 500 });

    const prBy = new Map<string, any[]>();
    for (const p of prRes.data ?? []) {
      if (!prBy.has(p.order_id)) prBy.set(p.order_id, []);
      prBy.get(p.order_id)!.push(p);
    }

    const rows: any[] = [];
    for (const o of moRes.data ?? []) {
      const prs = prBy.get(o.id) ?? [];
      const open = prs.filter(p => !PR_CLOSED.includes(String(p.status)));
      const live = prs.filter(p => String(p.status) !== 'cancelled');
      let bucket: string | null = null;
      if (open.length) {
        /* มี PR ค้าง — แยกว่าค้างที่ "ขั้นไหนของลูป" ตามของที่กรอกจริง
           🔴 ขั้น ② จบที่ "เลข PO" ไม่ใช่เลข PR (กฎ prQueueStateOf · หน้างานยืนยัน 04/11) */
        const noNo = open.filter(p => !String(p.pr_no ?? '').trim()).length;
        const noPo = open.filter(p => String(p.pr_no ?? '').trim() && !String(p.po_no ?? '').trim()).length;
        bucket = noNo ? 'wait_prno' : (noPo ? 'wait_po' : 'wait_goods');
      } else if (NEEDS_PR_PATHS.includes(String(o.repair_path ?? '')) && !live.length) {
        bucket = 'no_pr';
      }
      if (!bucket) continue;
      /* ค้างกี่วัน = นับจากใบขอซื้อที่เก่าสุดถ้ามี · ไม่มีใบเลยก็นับจากวันแจ้งซ่อม */
      const since = open.length
        ? open.map(p => p.requested_at).filter(Boolean).sort()[0] ?? o.report_at
        : o.report_at;
      rows.push({
        bucket, mo_no: o.mo_no || '(ยังไม่ออกเลข)', line: o.line_name || '-',
        machine: o.machine_no || '', age: days(since, now),
        nos: [...new Set(open.map(p => String(p.pr_no ?? '').trim()).filter(Boolean))],
      });
    }

    if (!rows.length) {
      return new Response(JSON.stringify({ stuck: 0, sent: false }), { headers: { 'Content-Type': 'application/json' } });
    }

    /* 🔴 ไม่รู้ว่าค้างกี่วัน (ไม่มีวันที่ให้นับ) = ยังต้องเห็น ห้ามตกหาย ⇒ ไปท้ายลิสต์ */
    const byAge = (a: any, b: any) => (b.age ?? -1) - (a.age ?? -1);
    const lines: string[] = [];
    let oldest = 0;
    for (const b of BUCKETS) {
      const list = rows.filter(r => r.bucket === b.key).sort(byAge);
      if (!list.length) continue;
      const top = list[0].age ?? 0;
      if (top > oldest) oldest = top;
      lines.push(`${b.icon} ${b.title} — ${list.length} ใบ`);
      lines.push(`   👉 ${b.who}`);
      for (const r of list.slice(0, 5)) {
        const age = r.age == null ? 'ไม่รู้ว่าค้างกี่วัน' : `ค้าง ${r.age} วัน`;
        lines.push(`   • ${r.mo_no} · ${r.line}${r.machine ? ` · ${r.machine}` : ''} — ${age}${r.nos.length ? ` · PR ${r.nos.join(', ')}` : ''}`);
      }
      if (list.length > 5) lines.push(`   • …อีก ${list.length - 5} ใบ (ดูทั้งหมดที่หน้าใบขอซื้อ)`);
    }
    lines.push('📋 รายการเต็ม: ซ่อมบำรุง › ใบแจ้งซ่อม (MO) — ใบที่ติดลูป PR จะขึ้นป้าย "🛒 รอลูปจัดซื้อ (PR)"');

    const res = await fetch(NOTIFY_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: NOTIFY_KEY, Authorization: `Bearer ${NOTIFY_KEY}` },
      body: JSON.stringify({
        event: 'mtn_pr_stuck_weekly',
        title: `🛒 ใบ MO ที่ลูปจัดซื้อยังไม่จบ ${rows.length} ใบ — เก่าสุดค้าง ${oldest} วัน`,
        type: oldest >= 30 ? 'error' : 'info',
        link: '/mtn-repair?pr=waiting',
        lines,
        vars: { stuck: String(rows.length), oldest_days: String(oldest) },
      }),
    }).catch((e) => ({ ok: false, statusText: String(e) } as Response));

    return new Response(JSON.stringify({
      stuck: rows.length, oldest, sent: !!(res as Response).ok,
      error: (res as Response).ok ? null : `${(res as any).status ?? ''} ${(res as any).statusText ?? ''}`,
    }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500 });
  }
});
