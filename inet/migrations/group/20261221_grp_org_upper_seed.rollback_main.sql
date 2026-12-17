-- ══ ย้อน 20261221a — คืนโหนดเดิมที่ถูกย้าย/ปิด แล้วลบโหนดชั้นบนที่ไฟล์นั้นสร้าง (id ชุด a0000000-0000-4000-8{1,2,3}00-…) · ฐาน Main INET ══
-- 🔴 ห้ามรันกับ Supabase · 4 โหนดเดิมสาย P4 (id …-8000-…) ไม่ลบ · TSAT-P4 กลับไปอยู่ใต้บริษัท TSAT · TSAT เปิดกลับ (ตาม grp.org_flatten_log)
-- ปฏิเสธทั้งก้อนถ้ามีแถวไหนชี้โหนดชุดนี้อยู่ (ลูกในผัง · บัญชี · ผู้ดูแลไซต์ · ภาพรวม · ค่าตั้ง ฯลฯ) — ต้องย้ายหรือลบแถวพวกนั้นก่อน
do $$
declare r record; v_n bigint; v_hits text := '';
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  -- Cost Center ของ E8 ผูกโรงงานด้วย plant_code (ไม่มี FK) ⇒ ต้องย้อน E8 ก่อน ไม่งั้นรหัสค้างโดยไม่มีโรงงาน
  if to_regclass('grp.cost_center_seed') is not null then
    raise exception 'ย้อนไม่ได้ — ยังมี Cost Center ของ 20261222a อยู่ ให้รัน 20261222_grp_cost_centers_seed.rollback_main.sql ก่อน';
  end if;
  -- คืนการย้าย/ปิดของ 20261221a ก่อน (ทั้งบล็อกนี้ล้ม = ย้อนกลับหมด ไม่ค้างครึ่งทาง)
  if to_regclass('grp.org_flatten_log') is not null then
    update public.org_nodes n set is_active = l.old_active
      from grp.org_flatten_log l where l.action = 'deactivate' and n.id = l.node_id;
    update public.org_nodes n set parent_id = l.old_parent
      from grp.org_flatten_log l where l.action = 'reparent' and n.id = l.node_id;
  end if;
  create temp table rb_ids on commit drop as
    select id from public.org_nodes
     where id::text ~ '^a0000000-0000-4000-8[123]00-[0-9]{12}$';
  -- ลูกในผังตรวจด้วย parent_id เสมอ (ไม่พึ่งว่าฐานมี FK ตัวนี้หรือไม่)
  select count(*) into v_n from public.org_nodes t
   where t.parent_id in (select id from rb_ids) and t.id not in (select id from rb_ids);
  if v_n > 0 then v_hits := v_hits || format(' public.org_nodes.parent_id=%s', v_n); end if;
  for r in
    select c.conrelid::regclass as tbl, a.attname as col
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'public.org_nodes'::regclass and array_length(c.conkey, 1) = 1
  loop
    if r.tbl = 'public.org_nodes'::regclass and r.col = 'parent_id' then continue; end if;  -- ตรวจข้างบนแล้ว
    if r.tbl = 'public.org_nodes'::regclass then
      execute format('select count(*) from %s t where t.%I in (select id from rb_ids) and t.id not in (select id from rb_ids)', r.tbl, r.col) into v_n;
    else
      execute format('select count(*) from %s t where t.%I in (select id from rb_ids)', r.tbl, r.col) into v_n;
    end if;
    if v_n > 0 then v_hits := v_hits || format(' %s.%s=%s', r.tbl, r.col, v_n); end if;
  end loop;
  if v_hits <> '' then
    raise exception 'ย้อนไม่ได้ — ยังมีแถวชี้โหนดชุดนี้:%', v_hits;
  end if;
  -- ลบจากล่างขึ้นบน (โรงงาน → บริษัท → SPG)
  delete from public.org_nodes where id in (select id from rb_ids) and kind = 'plant';
  delete from public.org_nodes where id in (select id from rb_ids) and kind = 'company';
  delete from public.org_nodes where id in (select id from rb_ids) and kind = 'spg';
  drop table if exists grp.org_flatten_log;
  raise notice 'ย้อนผังชั้นบนแล้ว';
end $$;
