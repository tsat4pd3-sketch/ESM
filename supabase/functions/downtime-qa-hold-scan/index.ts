// ⏰ downtime-qa-hold-scan — แจ้ง QA ซ้ำเมื่อดาวไทม์ "รอ QA ปล่อย" ค้างนาน  (DR project · 2026-12-07 เฟส 4)
//
// คำตัดสิน user 07/12: **ทุก 30 นาที สูงสุด 3 ครั้ง** (ครบ 30 / 60 / 90 นาทีนับจาก started_at)
// cron DR `downtime-qa-hold-scan` ทุก 5 นาที (migration 20261207d_dt_qa_renotify_dr.sql)
// เกณฑ์ "รอปล่อย" ตรงกับ qaHoldState()='waiting' ใน src/utils/dtQaPolicy.js (เทสตรวจค่าคงที่ 2 ตัวข้างล่าง)
//   qa_policy_snap='hold' · ยังไม่ปล่อย · ยังเปิดค้าง (ended_at/duration_min ว่าง)
// ส่งผ่าน edge กลาง Main `send-event-notification` เรื่อง `downtime_qa_hold` (ผู้รับ = ทะเบียน · can_mute=false)
// กันยิงซ้ำ: claim แบบ compare-and-swap บน qa_renotify_count ก่อนส่ง (cron ซ้อนกันก็ได้ใบเดียว)
// ⚠️ ส่งล้ม = ไม่คืน count (ไม่ยิงถี่ใส่ระบบที่ล่ม) แต่คืน error ใน response ให้เห็นใน cron log
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const NOTIFY_URL = 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1/send-event-notification';
// Main anon key (สาธารณะ · ตัวเดียวกับ downtime-open-scan)
const NOTIFY_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV3aGRmcXdmd29maXZvanRzaXpuIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzY4ODA5NjYsImV4cCI6MjA5MjQ1Njk2Nn0.mGrLjRFmtNtpyAu3aBduKqixyb3AjQDCid06qpBzrxw';

const EVERY_MIN = 30;
const MAX_RENOTIFY = 3;

const fmtHM = (iso: string | null) => {
  if (!iso) return '';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso));
  return p === '24:00' ? '00:00' : p;
};

Deno.serve(async () => {
  try {
    const now = Date.now();
    const { data: rows, error } = await db.from('downtime_logs')
      .select('id, machine_no, mat_no, description, started_at, qa_renotify_count, qa_renotified_at, ' +
        'dr_downtime_types(name_th), production_sessions(line_name, shift, work_date)')
      .eq('qa_policy_snap', 'hold').is('qa_release_at', null)
      .is('ended_at', null).is('duration_min', null)
      .lt('qa_renotify_count', MAX_RENOTIFY)
      .lte('started_at', new Date(now - EVERY_MIN * 60000).toISOString())
      .limit(200);
    if (error) return new Response(JSON.stringify({ error: error.message }), { status: 500 });

    let sent = 0; const errs: string[] = [];
    for (const r of rows ?? []) {
      const n = Number(r.qa_renotify_count) || 0;
      const elapsed = Math.floor((now - new Date(r.started_at).getTime()) / 60000);
      if (elapsed < (n + 1) * EVERY_MIN) continue;                 // ยังไม่ครบรอบถัดไป
      // ห่างจากครั้งก่อนต้อง ≥ 30 นาทีด้วย (scan หลุดไปนานแล้วกลับมา ห้ามยิง 3 ครั้งติดกัน)
      if (r.qa_renotified_at && now - new Date(r.qa_renotified_at).getTime() < EVERY_MIN * 60000) continue;
      // claim (CAS) — ใครเปลี่ยน count ไปก่อน = ข้าม
      const { data: claimed, error: cErr } = await db.from('downtime_logs')
        .update({ qa_renotify_count: n + 1, qa_renotified_at: new Date(now).toISOString() })
        .eq('id', r.id).eq('qa_renotify_count', n).is('qa_release_at', null).select('id');
      if (cErr) { errs.push(cErr.message); continue; }
      if (!claimed?.length) continue;

      const s = (r as any).production_sessions || {};
      const t = (r as any).dr_downtime_types || {};
      const shiftLabel = s.shift === 'night' ? 'กะดึก' : 'กะเช้า';
      const res = await fetch(NOTIFY_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', apikey: NOTIFY_KEY, Authorization: `Bearer ${NOTIFY_KEY}` },
        body: JSON.stringify({
          event: 'downtime_qa_hold',
          title: `⏰ ยังรอ QA ปล่อย ${elapsed} นาที (เตือนครั้งที่ ${n + 1}/${MAX_RENOTIFY}) — ${s.line_name || '-'}`,
          line_name: s.line_name || null,
          type: 'error',
          ref_table: 'downtime_logs', ref_id: r.id, link: '/qa?tab=dtrelease',
          lines: [
            `🛑 ประเภท: ${t.name_th || '-'}`,
            `🏭 ไลน์: ${s.line_name || '-'} · ${shiftLabel} · 📅 ${s.work_date || ''}`,
            r.machine_no ? `⚙️ เครื่องจักร: ${r.machine_no}` : '',
            r.mat_no ? `🔩 ชิ้นงาน: ${r.mat_no}` : '',
            `🕐 เริ่มหยุด ${fmtHM(r.started_at)} · ค้างมาแล้ว ${elapsed} นาที`,
            r.description ? `📝 ${r.description}` : '',
            '🔒 ไลน์ยังหยุดรอ QA ปล่อย — กดปล่อยที่ Quality Control › ดาวไทม์รอ QA ปล่อย',
          ].filter(Boolean),
          vars: { line_name: s.line_name || '', type_name: t.name_th || '', elapsed_min: String(elapsed), round: String(n + 1) },
        }),
      }).catch((e) => ({ ok: false, statusText: String(e) } as Response));
      if (res.ok) sent++; else errs.push(`notify ${r.id}: ${res.status ?? ''} ${res.statusText ?? ''}`);
    }
    return new Response(JSON.stringify({ checked: rows?.length ?? 0, sent, errors: errs }), { headers: { 'Content-Type': 'application/json' } });
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500 });
  }
});
