-- ══ หมุนกุญแจ web push (VAPID) ของฐานสำเนาบน INET + ล้าง subscription ที่ติดมาจาก Supabase (14/12/2026) ══
-- ปัญหา: ฐานสำเนามี `notification_settings.vapid_private_key` ตัวจริงของระบบเดิม + `push_subscriptions` (endpoint มือถือคนจริง)
--   ⇒ ใครถือฐาน INET = ส่ง push เด้งมือถือพนักงานในนามระบบเดิมได้ · และถ้าเปิด push บน INET ด้วยกุญแจเดิม = เด้งถึงคนจริง
-- ทำ: ① ลบ push_subscriptions ทั้งหมด (ต้นฉบับยังอยู่ที่ Supabase · endpoint/คีย์เป็นของลับ ⇒ ไม่สำเนาไป archive)
--     ② ใส่กุญแจคู่ใหม่ (สร้างใน pod ของ Job 9 · ส่งเข้ามาทาง PGOPTIONS ไม่ผ่าน argv/ไฟล์ใน git)
--     ③ บันทึกลายนิ้วมือ (sha256 ของ public key เก่า/ใหม่) ลง archive.grp_push_reset_log — ไม่เก็บกุญแจลับ
-- หลังรัน: คนที่เปิดแจ้งเตือนไว้ เบราว์เซอร์จะสมัครใหม่เองด้วยกุญแจใหม่ตอนเปิดแอป (src/utils/webpush.js เทียบกุญแจ)
--   · edge send-push จำกุญแจไว้ ≤10 นาที (VAPID_TTL_MS) — restart esm-functions ถ้าไม่อยากรอ
-- รันซ้ำ: หมุนครั้งเดียว · รันอีก = ข้าม (ไม่ทำ subscription ที่สมัครกับกุญแจใหม่หาย) · หมุนใหม่จริง = ตั้ง esm.vapid_force=yes
-- 🔴 Main INET (thai_summit_esm) เท่านั้น · ห้ามรันกับ Supabase · ไม่มีไฟล์ย้อน (กุญแจเดิมห้ามกลับมา — ตั้งใจ)
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('public.notification_settings') is null or to_regclass('public.push_subscriptions') is null then
    raise exception 'ไม่พบ notification_settings / push_subscriptions — ฐานนี้ไม่ใช่ Main ของ ESM';
  end if;
end $$;

begin;
create schema if not exists archive;
create table if not exists archive.grp_push_reset_log (
  at timestamptz not null default now(),
  old_pub_sha256 text,   -- ลายนิ้วมือกุญแจสาธารณะเดิม (null = ไม่มี) · ไม่เก็บกุญแจลับเด็ดขาด
  new_pub_sha256 text not null,
  subs_deleted int not null,
  forced boolean not null
);

do $$
declare
  pub text := nullif(current_setting('esm.vapid_pub', true), '');
  priv text := nullif(current_setting('esm.vapid_priv', true), '');
  force boolean := coalesce(current_setting('esm.vapid_force', true), '') = 'yes';
  old text; n int;
begin
  if exists (select 1 from archive.grp_push_reset_log) and not force then
    raise notice 'หมุนกุญแจไปแล้ว — ข้าม (subscription ที่สมัครกับกุญแจใหม่ยังอยู่) · หมุนใหม่ = ตั้ง VAPID_FORCE=yes ใน Job 9';
    return;
  end if;
  -- public = 0x04‖X‖Y (65 ไบต์) → base64url 87 ตัว ขึ้นต้น B · private = d (32 ไบต์) → 43 ตัว
  if pub is null or pub !~ '^B[A-Za-z0-9_-]{86}$' then
    raise exception 'กุญแจสาธารณะใหม่ไม่มี/รูปแบบผิด (ต้อง base64url 87 ตัว) — ตัวสร้างกุญแจใน Job 9 ล้ม?';
  end if;
  if priv is null or priv !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'กุญแจลับใหม่ไม่มี/รูปแบบผิด (ต้อง base64url 43 ตัว)';
  end if;
  select vapid_public_key into old from public.notification_settings where id = 1;
  if not found then raise exception 'ไม่มีแถว notification_settings id=1'; end if;
  if old = pub then raise exception 'กุญแจใหม่ซ้ำของเดิม — ไม่หมุน'; end if;

  delete from public.push_subscriptions;
  get diagnostics n = row_count;
  update public.notification_settings set vapid_public_key = pub, vapid_private_key = priv where id = 1;
  insert into archive.grp_push_reset_log (old_pub_sha256, new_pub_sha256, subs_deleted, forced)
  values (case when old is null then null else encode(sha256(convert_to(old, 'UTF8')), 'hex') end,
          encode(sha256(convert_to(pub, 'UTF8')), 'hex'), n, force);
  raise notice 'หมุนกุญแจแล้ว · ลบ subscription เดิม % แถว', n;
end $$;
commit;

-- ── ผล ── subs = subscription ที่เหลือ (หมุนครั้งแรกต้อง 0 · ต่อมา = คนที่สมัครใหม่) · กุญแจตอนนี้ ต้องตรง หมุนล่าสุด
select
  (select count(*) from public.push_subscriptions) as subs,
  (select left(encode(sha256(convert_to(vapid_public_key, 'UTF8')), 'hex'), 12) from public.notification_settings where id = 1) as "กุญแจตอนนี้",
  (select left(new_pub_sha256, 12) from archive.grp_push_reset_log order by at desc limit 1) as "หมุนล่าสุด",
  (select count(*) from archive.grp_push_reset_log) as "หมุนแล้ว (ครั้ง)";
