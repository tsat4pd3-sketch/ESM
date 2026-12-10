-- ══ ระบบกรุ๊ป ขั้น B++ — บน INET ไม่ใช้ Telegram · ฐาน Main INET (thai_summit_esm) · 2026-12-10 ══
-- 🔴 ห้ามรันกับ Supabase (ระบบเดิมยังส่ง Telegram อยู่) · รันซ้ำได้ · 📄 docs/modules/group-platform.md §ขั้น B++
-- user 10/12: "ตอนย้าย INET ไม่มีการแจ้ง Telegram"
-- ปัญหา: ฐานสำเนามี bot token จริง (notification_settings.bot_token) ⇒ edge บน INET อ่านจากฐานแล้วส่งเข้ากลุ่มจริงได้
--        ทั้งที่ไม่ได้ใส่ secret TELEGRAM_* เลย · และ token เป็นความลับของระบบจริงที่ไม่ควรอยู่บนเครื่องอื่น
-- ทำ: ① ล้าง bot_token (ทุกตัวส่งมีทาง "ไม่มี token = ข้าม Telegram" อยู่แล้ว · แจ้งเตือนในแอปเดินต่อ)
--     ② ปิดห้อง Telegram ทุกห้อง (is_active=false · เก็บแถวไว้ ไม่ลบ)
--     ③ ถอดสิทธิ์ set_bot_token(text) จาก anon/authenticated — ใส่ token กลับจากหน้า /notification-config ไม่ได้ (ปุ่มขึ้น error ตามจริง)
--     ชั้นที่ 2 อยู่ใน edge (บล็อกตัด api.telegram.org เมื่อ GRP_MODE=1) — ต่อให้มีคนใส่ token กลับ ก็ไม่ออกเน็ต
-- ไม่มีไฟล์ย้อน (ตั้งใจ): คืน token จริงให้ INET = สิ่งที่ไฟล์นี้กันอยู่ · ต้องการของเดิม = copy ฐานจาก Supabase ใหม่
do $$
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
end $$;

do $do$
begin
  if to_regclass('public.notification_settings') is not null then
    execute 'update public.notification_settings set bot_token = null where bot_token is not null';
  end if;
  if to_regclass('public.telegram_channels') is not null then
    execute 'update public.telegram_channels set is_active = false where is_active';
  end if;
  if to_regprocedure('public.set_bot_token(text)') is not null then
    execute 'revoke execute on function public.set_bot_token(text) from public, anon, authenticated';
  end if;
end $do$;

select (select count(*) from public.notification_settings where bot_token is not null) as "bot token ที่เหลือ (ต้อง 0)",
       (select count(*) from public.telegram_channels where is_active) as "ห้อง Telegram ที่เปิด (ต้อง 0)",
       coalesce((select has_function_privilege('authenticated', to_regprocedure('public.set_bot_token(text)'), 'execute')
                 where to_regprocedure('public.set_bot_token(text)') is not null), false) as "ผู้ใช้ตั้ง token ได้ (ต้อง false)";
