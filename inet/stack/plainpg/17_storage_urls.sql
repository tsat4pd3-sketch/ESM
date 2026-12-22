-- ══ เปลี่ยนลิงก์รูปในฐาน INET จาก Supabase → INET (Job 17 · 22/12/2026) ══
-- เรียกโดย 17_storage_urls_run.sh ภายในทรานแซกชันเดียว (check = rollback · apply = commit)
-- ทำไม: แอปเก็บผลของ getPublicUrl() เป็นลิงก์เต็มลงคอลัมน์ (image_url · *_sign · snapshot jsonb …)
--   ⇒ ย้ายไฟล์อย่างเดียว รูปยังชี้ https://<project>.supabase.co/storage/v1/… (วัด 22/12: Main ~2.5k แถว · DR ~20k ช่อง)
-- ทำอะไร: ทุกคอลัมน์ text / varchar / json / jsonb / text[] / varchar[] ของตารางจริงใน public
--   แทน "https://ewhdfqwfwofivojtsizn.supabase.co/storage/v1/" และ "https://eyhclzkifitbhbljgoav.supabase.co/storage/v1/"
--   ด้วย "<esm.pub>/storage/v1/" (esm.pub = PUBLIC_URL ของ INET · ตั้งโดย runner)
-- ไม่แตะ: schema archive (สำเนากันพลาด) · audit_log (ประวัติคงเดิม) · คอลัมน์ generated
-- 🔴 ปิด trigger ระหว่างแก้ (session_replication_role = replica) ⇒ ไม่เกิดแถว audit / updated_at ไม่ขยับ / ไม่ยิงแจ้งเตือน
-- 🔴 ตรวจท้าย: ลิงก์ 2 project นี้เหลือ 0 ไม่งั้น raise (ทั้งก้อนย้อน) · รันซ้ำได้ (รอบ 2 = แก้ 0 แถว)
set local search_path = pg_catalog;
set local lock_timeout = '60s';
do $$
declare
  pub text := current_setting('esm.pub', true);
  olds text[] := array['https://ewhdfqwfwofivojtsizn.supabase.co/storage/v1/', 'https://eyhclzkifitbhbljgoav.supabase.co/storage/v1/'];
  newp text;
  r record; n bigint; tot bigint := 0; cols int := 0; expr text; cond text; left_n bigint := 0;
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ใช้กับฐานรวม thai_summit_esm เท่านั้น (ตอนนี้ %)', current_database();
  end if;
  if to_regclass('archive.dr_merge_log') is null then
    raise exception 'ยังไม่ได้รวมฐาน (ไม่มี archive.dr_merge_log) — รัน Job 12 merge ก่อน';
  end if;
  if pub is null or pub !~ '^https://[a-z0-9.-]+$' or pub ~* 'supabase\.(co|com)' then
    raise exception 'PUBLIC_URL ไม่ถูกต้อง: "%" (ต้องเป็น https://<host> ของ INET ไม่มี / ท้าย)', coalesce(pub, '(ว่าง)');
  end if;
  newp := pub || '/storage/v1/';
  set local session_replication_role = replica;

  for r in
    select c.oid::regclass as tbl, a.attname as col, t.typname as typ
    from pg_class c
    join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    join pg_type t on t.oid = a.atttypid
    where c.relkind in ('r', 'p') and c.relname <> 'audit_log'
      and t.typname in ('text', 'varchar', 'json', 'jsonb', '_text', '_varchar')
    order by 1, 2
  loop
    cond := format('%I::text like %L', r.col, '%.supabase.co/storage/v1/%');
    expr := format('replace(replace(%I::text, %L, %L), %L, %L)', r.col, olds[1], newp, olds[2], newp);
    if r.typ not in ('text', 'varchar') then
      expr := format('(%s)::%s', expr, case r.typ when '_text' then 'text[]' when '_varchar' then 'varchar[]' else r.typ end);
    end if;
    execute format('update %s set %I = %s where %s and (%I::text like %L or %I::text like %L)',
      r.tbl, r.col, expr, cond, r.col, '%' || olds[1] || '%', r.col, '%' || olds[2] || '%');
    get diagnostics n = row_count;
    if n > 0 then
      cols := cols + 1; tot := tot + n;
      raise notice '  % . % : % แถว', r.tbl, r.col, n;
    end if;
  end loop;
  raise notice 'เปลี่ยนลิงก์ % แถว ใน % คอลัมน์ → %', tot, cols, newp;

  -- ตรวจท้าย: ลิงก์ของ 2 project ต้องหมด · ลิงก์ supabase อื่นๆ (ไม่ใช่ของเรา) = แจ้งเฉยๆ
  for r in
    select c.oid::regclass as tbl, a.attname as col
    from pg_class c
    join pg_namespace s on s.oid = c.relnamespace and s.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped and a.attgenerated = ''
    join pg_type t on t.oid = a.atttypid
    where c.relkind in ('r', 'p') and c.relname <> 'audit_log'
      and t.typname in ('text', 'varchar', 'json', 'jsonb', '_text', '_varchar')
  loop
    execute format('select count(*) from %s where %I::text like %L or %I::text like %L',
      r.tbl, r.col, '%' || olds[1] || '%', r.col, '%' || olds[2] || '%') into n;
    if n > 0 then left_n := left_n + n; raise warning 'ยังเหลือ % . % : %', r.tbl, r.col, n; end if;
  end loop;
  if left_n > 0 then
    raise exception 'ยังมีลิงก์ Supabase เหลือ % แถว — ย้อนทั้งก้อน', left_n;
  end if;
  raise notice 'ตรวจท้าย: ลิงก์ Supabase ของ 2 project เหลือ 0';
end $$;
