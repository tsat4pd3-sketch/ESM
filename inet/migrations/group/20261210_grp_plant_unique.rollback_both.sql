-- ══ ย้อน 20261210c (ห้ามซ้ำภายในโรงงาน) — คืน unique ทั้งฐานตามเดิม + คืนเนื้อฟังก์ชันที่แก้ on conflict · ทั้ง 2 ฐาน INET · รันซ้ำได้ ══
-- 🔴 ถ้าโรงงาน 2 มีข้อมูลซ้ำกับโรงงานเดิมแล้ว (เช่นไลน์ชื่อเดียวกัน) index นั้นคืนไม่ได้ — ไฟล์นี้ข้ามตัวนั้น (ขึ้น warning) ไม่ทำทั้งก้อนล้ม
-- ⚠️ เว็บ INET ยังเติม plant_node_id ใน on_conflict อยู่ ⇒ หลัง rollback upsert ของตารางในรายการจะล้ม (42P10) จนกว่าจะ build เว็บที่ไม่ใช่ group
do $$
declare r record; n_ix int := 0; n_fn int := 0; v_skip text := '';
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.fn_backup') is not null then
    for r in select fn, def from grp.fn_backup where kind = 'conflict' and def is not null and to_regprocedure(fn) is not null loop
      execute r.def;
      n_fn := n_fn + 1;
    end loop;
    delete from grp.fn_backup where kind = 'conflict';
  end if;
  if to_regclass('grp.unique_backup') is null then
    raise notice 'ไม่เคยรัน 20261210c — ไม่มี index ต้องคืน';
    return;
  end if;
  for r in select b.*, (select co.conname from pg_constraint co join pg_class i on i.oid = co.conindid
                          where i.relname = b.index_name and i.relnamespace = 'public'::regnamespace and co.contype = 'u') as con_name
           from grp.unique_backup b
           where coalesce(b.con_def, '') not like 'PRIMARY KEY%' loop   -- pk ของ 20261210g = ไฟล์ย้อนของมันเอง (ค้างอยู่ = คืนไม่ได้ · ข้าม)
    begin
      if r.con_def is not null then
        if r.con_name is not null then
          execute format('alter table public.%I drop constraint %I', r.table_name, r.con_name);
        end if;
        execute format('alter table public.%I add constraint %I %s', r.table_name, r.index_name, r.con_def);
      else
        execute format('drop index if exists public.%I', r.index_name);
        execute r.index_def;
      end if;
      delete from grp.unique_backup where index_name = r.index_name;
      n_ix := n_ix + 1;
    exception when unique_violation then
      v_skip := v_skip || r.index_name || ' · ';
    end;
  end loop;
  raise notice 'คืน unique ทั้งฐาน % ตัว · คืนเนื้อฟังก์ชัน % ตัว', n_ix, n_fn;
  if v_skip <> '' then raise warning 'คืนไม่ได้ (ข้อมูลซ้ำข้ามโรงงานแล้ว · ยังเป็นรายโรงงาน): %', v_skip; end if;
end $$;
select count(*) as "unique ที่ยังเป็นรายโรงงาน (0 = คืนครบ)" from grp.unique_backup;
