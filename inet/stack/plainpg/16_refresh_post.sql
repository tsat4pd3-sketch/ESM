-- ══ นำสำเนาใหม่กลับ: ขั้นหลัง restore (22/12/2026) · เรียกโดย 16_refresh_run.sh ในทรานแซกชันเดียวกัน ══
-- ① ใส่ trigger/policy นอก public/archive ที่จดไว้คืน ② (Main) กุญแจ push: คืนกุญแจของ INET + ลบ subscription ที่ติดมา
-- ต่อด้วยไฟล์ตั้งค่าเดิม (ตัด begin/commit ออก): 02_realtime · 03_storage · 06_cut_cloud_http · (Main) 20261210f ล้าง token Telegram
set search_path = pg_catalog;
do $$
declare r record; ok int := 0; skip int := 0;
begin
  -- ของที่ชี้ฟังก์ชัน/ตารางซึ่ง Supabase ลบไปแล้ว (dump ไม่มี) = ต้นทางเลิกใช้แล้ว ⇒ ไม่ใส่คืน + บอกชื่อใน log
  --   เคสจริง 22/12: trigger on_auth_user_created บน auth.users ของ thai_summit_2 ชี้ public.handle_new_user() ที่ DR ลบไปหลัง 03/12
  for r in select def from _rf_trg union all select def from _rf_pol loop
    begin
      execute r.def; ok := ok + 1;
    exception when undefined_function or undefined_table or undefined_object then
      skip := skip + 1;
      raise warning 'ไม่ใส่คืน (ต้นทางไม่มีของที่มันชี้แล้ว): % — %', r.def, sqlerrm;
    end;
  end loop;
  raise notice 'ใส่คืน trigger/policy % รายการ · ข้าม % รายการ (ต้นทางเลิกใช้)', ok, skip;
end $$;

do $$
declare n int;
begin
  if current_database() <> 'thai_summit_esm' then return; end if;
  -- endpoint มือถือคนจริงจาก Supabase (ของลับ) — ไม่เก็บ
  if to_regclass('public.push_subscriptions') is not null then
    delete from public.push_subscriptions;
    get diagnostics n = row_count;
    raise notice 'ลบ push_subscriptions ที่ติดมาจาก Supabase % แถว', n;
  end if;
  if to_regclass('public.notification_settings') is not null then
    if exists (select 1 from _rf_vapid) then
      update public.notification_settings set vapid_public_key = (select pub from _rf_vapid), vapid_private_key = (select priv from _rf_vapid);
      raise notice 'คืนกุญแจ push ของ INET แล้ว';
    else
      -- INET ไม่เคยหมุนกุญแจ ⇒ ห้ามค้างกุญแจลับของระบบจริง · ต้องรัน Job 9 ตั้งกุญแจใหม่
      update public.notification_settings set vapid_public_key = null, vapid_private_key = null;
      raise warning 'INET ไม่มีกุญแจ push ของตัวเอง — ล้างกุญแจที่ติดมาแล้ว · รัน Job 9 เพื่อตั้งกุญแจใหม่';
    end if;
  end if;
  if exists (select 1 from _rf_pushlog) then
    create table if not exists archive.grp_push_reset_log (
      at timestamptz not null default now(), old_pub_sha256 text, new_pub_sha256 text not null,
      subs_deleted int not null, forced boolean not null);
    insert into archive.grp_push_reset_log select * from _rf_pushlog;
  end if;
end $$;
reset search_path;
