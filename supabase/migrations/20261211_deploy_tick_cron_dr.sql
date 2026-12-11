-- 2026-12-11 · ฝั่ง DR ("Product DB" · eyhclzkifitbhbljgoav)
-- ตัวปลุก deploy ตรงช่วงพัก (คำสั่ง user 11/12 "แก้ cron deploy ที่ไม่รัน" → เลือกทาง A)
--
-- ปัญหา: cron `7 * * * *` ของ GitHub (scheduled-deploy.yml) รันจริงแค่วันละ 1–3 ครั้ง เวลาสุ่ม
--   ⇒ แทบไม่เคยตกในช่วงพัก ⇒ push ที่ถูก "พักไว้" ค้างไม่มีใครมาเก็บ (10/12 ค้างข้ามคืน)
-- ทางแก้: pg_cron ที่นี่ตื่นทุก 10 นาที · ถ้า "เพิ่งเข้าช่วงพัก (< 10 นาที) และเหลือ ≥ 20 นาที"
--   ⇒ ยิง GitHub `repository_dispatch` (event_type = deploy-tick) ครั้งเดียวต่อช่วงพัก
--   ⇒ workflow ผ่านด่านเดิมทั้งหมด (ไม่มีของใหม่ = ข้าม · เช็คหน้าต่างซ้ำ · debounce)
--
-- 🔴 เกณฑ์ ≥ 20 นาที (ไม่ใช่ 10 แบบใน workflow) — เผื่อเวลา GitHub เข้าคิว + Render build
--    พักเบรค 10 นาทีจึงไม่ปลุก (ตรงกับ deploy.md 27/11 "พักเบรค 10 นาทีไม่ผ่านเกณฑ์ — ถูกแล้ว")
-- 🔴 อ่านช่วงพักจากทะเบียน `break_policies` เดียวกับ workflow — ห้าม hardcode เวลา
-- 🔴 token อยู่ใน Vault ชื่อ `github_deploy_token` (user ใส่เองผ่าน SQL Editor) — ไม่อยู่ในไฟล์นี้
--    ไม่มี token = คืนข้อความ 'no_token' (เห็นใน cron.job_run_details) ไม่ยิงอะไร
-- 🔴 DR เปิด anon ⇒ ต้อง revoke execute จาก public/anon/authenticated
--    (ไม่งั้นใครก็เรียกผ่าน PostgREST ให้ยิง GitHub ได้)
--
-- ย้อนกลับ:
--   select cron.unschedule('deploy-tick');
--   drop function if exists public.deploy_tick();

create or replace function public.deploy_tick()
returns text
language plpgsql
security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_now  numeric := extract(epoch from (now() at time zone 'Asia/Bangkok')::time) / 60;
  v_name text;
  v_tok  text;
  v_req  bigint;
begin
  select b.name_th into v_name
  from public.break_policies b
  where coalesce(b.is_active, true)
    and coalesce(b.anchor, 'clock') = 'clock'
    and b.start_time is not null
    and v_now >= extract(epoch from b.start_time) / 60
    and v_now <  extract(epoch from b.start_time) / 60 + 10            -- ปลุกครั้งเดียว: tick แรกในช่วงพัก
    and extract(epoch from b.start_time) / 60 + coalesce(b.duration_min, 0) - v_now >= 20
  order by b.start_time
  limit 1;

  if v_name is null then
    return 'not_break';
  end if;

  select decrypted_secret into v_tok
  from vault.decrypted_secrets
  where name = 'github_deploy_token'
  limit 1;

  if v_tok is null or v_tok = '' then
    return 'no_token';
  end if;

  select net.http_post(
    url     := 'https://api.github.com/repos/tsat4pd3-sketch/ESM/dispatches',
    body    := jsonb_build_object('event_type', 'deploy-tick', 'client_payload', jsonb_build_object('break', v_name)),
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || v_tok,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'esm-deploy-tick',
      'Content-Type', 'application/json'
    ),
    timeout_milliseconds := 10000
  ) into v_req;

  return 'fired: ' || v_name || ' · req ' || v_req;
end;
$$;

revoke all on function public.deploy_tick() from public, anon, authenticated;

select cron.unschedule('deploy-tick') where exists (select 1 from cron.job where jobname = 'deploy-tick');
select cron.schedule('deploy-tick', '*/10 * * * *', $$select public.deploy_tick()$$);
