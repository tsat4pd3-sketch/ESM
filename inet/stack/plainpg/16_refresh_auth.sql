-- ══ นำสำเนาใหม่กลับ: บัญชีผู้ใช้ (ฐาน Main thai_summit_esm) · 22/12/2026 ══
-- เรียกโดย 16_refresh_run.sh หลังโหลดข้อมูล auth ของ Supabase เข้าตารางพัก _rf_au / _rf_ai (ทุกคอลัมน์เป็น text)
-- ทำไมไม่ restore ตรงๆ: GoTrue บน INET migrate โครง auth ไปแล้ว คอลัมน์อาจไม่ตรงกับ Supabase
-- ทำ: เพิ่มเฉพาะบัญชีที่ INET ยังไม่มี (สมัครหลัง 03/12) · คอลัมน์ = ส่วนที่ตรงกัน 2 ฝั่ง · บัญชีเดิมไม่แตะ (รหัสผ่านเดิม)
--     ไม่งั้น profiles ของคนใหม่ชี้ auth.users ที่ไม่มี = restore ล้มทั้งก้อน
do $$
declare
  t record;
  cols text; sel text; n int;
begin
  for t in select * from (values ('auth.users', '_rf_au', 'u.id = s.id::uuid', 'true'),
                                 ('auth.identities', '_rf_ai', 'u.id = s.id::uuid',
                                  'exists (select 1 from auth.users x where x.id = s.user_id::uuid)')) v(tgt, stg, same, ok)
  loop
    select string_agg(format('%I', a.attname), ', ' order by a.attnum),
           string_agg(format('s.%I::%s', a.attname, format_type(a.atttypid, a.atttypmod)), ', ' order by a.attnum)
      into cols, sel
      from pg_attribute a
     where a.attrelid = t.tgt::regclass and a.attnum > 0 and not a.attisdropped
       and a.attgenerated = '' and a.attidentity = ''
       and exists (select 1 from pg_attribute b where b.attrelid = t.stg::regclass and b.attname = a.attname and not b.attisdropped);
    if cols is null then raise exception '% กับข้อมูลจาก Supabase ไม่มีคอลัมน์ตรงกันเลย — หยุด', t.tgt; end if;
    execute format('insert into %s as u (%s) select %s from %I s where not exists (select 1 from %s u where %s) and %s on conflict do nothing',
                   t.tgt, cols, sel, t.stg, t.tgt, t.same, t.ok);
    get diagnostics n = row_count;
    raise notice '% : เพิ่มแถวที่ INET ยังไม่มี % แถว', t.tgt, n;
  end loop;
end $$;

-- GoTrue อ่านคอลัมน์ token เป็น string — NULL = login ไม่ได้ (บทเรียน 20/11 · 20_build_target.sh) · แตะเฉพาะช่องที่ว่าง
do $$
declare c text;
begin
  foreach c in array array['confirmation_token', 'recovery_token', 'email_change', 'email_change_token_new',
                           'email_change_token_current', 'phone_change', 'phone_change_token', 'reauthentication_token'] loop
    if exists (select 1 from pg_attribute where attrelid = 'auth.users'::regclass and attname = c and not attisdropped and attgenerated = '') then
      execute format('update auth.users set %I = %L where %I is null', c, '', c);
    end if;
  end loop;
end $$;

select (select count(*) from _rf_au) as "บัญชีใน Supabase",
       (select count(*) from _rf_au s where exists (select 1 from auth.users u where u.id = s.id::uuid)) as "มีใน INET แล้ว (ต้องเท่ากัน)";
do $$
begin
  if exists (select 1 from _rf_au s where not exists (select 1 from auth.users u where u.id = s.id::uuid)) then
    raise exception 'ยังมีบัญชีจาก Supabase ที่ใส่ไม่ได้ (อีเมลซ้ำกับบัญชีเก่าคนละ id?) — หยุด';
  end if;
end $$;
