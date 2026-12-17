-- ══ ย้อน 20261210g (pk รายโรงงาน) — คืน pk ทั้งฐานตามเดิม + คืนเนื้อฟังก์ชัน · ฐาน INET ทั้ง 2 ฐาน · รันซ้ำได้ ══
-- 🔴 ห้ามรันกับ Supabase · 🔴 รัน "ก่อน" 20261210_grp_plant_unique.rollback_both.sql (ตัวนั้นรู้จักแค่ unique — เจอ pk ในทะเบียน = ล้ม)
-- 🔴 โรงงาน 2 มีข้อมูลซ้ำกับโรงงานเดิมแล้ว (เช่นลูกค้ารหัสเดียวกัน) = pk ตัวนั้นคืนไม่ได้ → คงเป็นรายโรงงาน + ขึ้น warning
do $$
declare r record; n_pk int := 0; n_fn int := 0; v_skip text := '';
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.plant_pkey') is null then
    raise notice 'ไม่เคยรัน 20261210g — ไม่มีอะไรต้องคืน';
    return;
  end if;
  for r in select fn, def from grp.fn_backup where kind = 'conflict_pk' and def is not null and to_regprocedure(fn) is not null loop
    execute r.def;
    n_fn := n_fn + 1;
  end loop;
  delete from grp.fn_backup where kind = 'conflict_pk';
  for r in select b.* from grp.unique_backup b join grp.plant_pkey k on k.index_name = b.index_name
           where b.con_def like 'PRIMARY KEY%' loop
    begin
      execute format('alter table public.%I drop constraint if exists %I', r.table_name, r.index_name);
      execute format('alter table public.%I add constraint %I %s', r.table_name, r.index_name, r.con_def);
      delete from grp.unique_backup where index_name = r.index_name;
      n_pk := n_pk + 1;
    exception when unique_violation then
      v_skip := v_skip || r.index_name || ' · ';
    end;
  end loop;
  -- เหลือแต่ตัวที่คืนไม่ได้ (ยังเป็นรายโรงงาน) ให้อยู่ในทะเบียนต่อ ⇒ เว็บยังเติม on_conflict ถูก · ที่เหลือถอดออก
  delete from grp.plant_unique u using grp.plant_pkey k
   where u.index_name = k.index_name and not exists (select 1 from grp.unique_backup b where b.index_name = k.index_name);
  delete from grp.plant_pkey k where not exists (select 1 from grp.unique_backup b where b.index_name = k.index_name);
  raise notice 'คืน pk ทั้งฐาน % ตัว · คืนเนื้อฟังก์ชัน % ตัว', n_pk, n_fn;
  if v_skip <> '' then raise warning 'คืนไม่ได้ (ข้อมูลซ้ำข้ามโรงงานแล้ว · ยังเป็นรายโรงงาน): %', v_skip; end if;
end $$;

select (select count(*) from pg_constraint co
         where co.contype = 'p' and co.connamespace = 'public'::regnamespace and pg_get_constraintdef(co.oid) ~ '^PRIMARY KEY \(plant_node_id, ') as "pk ที่ยังเป็นรายโรงงาน (0 = คืนครบ)";
