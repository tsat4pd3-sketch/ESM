-- ══ ระบบกรุ๊ป ขั้น B++ — ไฟล์ใน storage แยกโรงงาน · ฐาน INET ทั้ง 2 ฐาน · 2026-12-10 ══
-- 🔴 ห้ามรันกับ Supabase · รันหลัง 20261208c · รันซ้ำได้ · ย้อน = 20261210_grp_storage_plant.rollback_both.sql
-- 📄 docs/modules/group-platform.md §ขั้น B++
--
-- ปัญหา: storage.objects ไม่มีคอลัมน์โรงงาน ⇒ คนโรงงาน 2 ลบ/ทับไฟล์ของโรงงานเดิมได้ (รู้ path ก็พอ) · bucket ส่วนตัว (pm-images) อ่านข้ามโรงงานได้
-- ทำ: ① ทะเบียน `grp.storage_object_plant` (id ของไฟล์ → โรงงาน) · trigger ก่อน INSERT ลงโรงงาน = `grp.default_plant()` ของคนอัปโหลด
--      (ต้อง "ก่อน" — storage-api ใช้ insert … returning ซึ่งเช็ค policy อ่านก่อน trigger หลังจะทำงาน)
--      ไฟล์เดิมก่อนไฟล์นี้ (ไม่มีในทะเบียน) = โรงงานเดิม · ลบไฟล์ = trigger หลัง DELETE ลบทะเบียนตาม
--     ② ด่าน "ต้องผ่านด้วย" (AS RESTRICTIVE) บน storage.objects — ซ้อนบน policy เดิม ไม่แตะของเดิมสักตัว:
--        อ่านผ่าน API = ไฟล์ของโรงงานที่เห็นได้ · แก้/ลบ = ไฟล์ของโรงงานที่แก้ได้ · อัปโหลดใหม่ = ไม่จำกัด (ลงโรงงานตัวเองเสมอ)
--   ⚠️ bucket แบบ public เปิดด้วยลิงก์ตรง (/object/public/…) ไม่ผ่าน RLS = เหมือนเดิม (ใครมีลิงก์ก็เปิดได้) — ไฟล์นี้กันแก้/ลบ/ลิสต์ ไม่ได้กันลิงก์
--   · service_role (edge) ข้าม RLS · ไม่มี storage.objects (ยังไม่เปิด container storage) = ข้ามทั้งไฟล์ + แจ้ง (รันซ้ำทีหลังได้)
do $$
begin
  if current_database() not in ('thai_summit_esm', 'thai_summit_2') then
    raise exception 'ไฟล์นี้สำหรับฐาน INET (thai_summit_esm / thai_summit_2) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regprocedure('grp.default_plant()') is null then raise exception 'ต้องรัน 20261208a ก่อน'; end if;
end $$;

do $do$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'ยังไม่มี storage.objects ในฐานนี้ — ข้าม (เปิด container storage แล้วรันไฟล์นี้ซ้ำ)';
    return;
  end if;

  execute $q$
    create table if not exists grp.storage_object_plant (
      object_id     uuid primary key,
      plant_node_id uuid not null,
      noted_at      timestamptz not null default now()
    )$q$;
  execute 'revoke all on grp.storage_object_plant from public, anon, authenticated';

  -- โรงงานของไฟล์ (ไม่มีในทะเบียน = ไฟล์เดิม = โรงงานเดิม) · DEFINER เพราะ policy เรียกด้วยสิทธิ์คนใช้
  execute $q$
    create or replace function grp.object_plant(p_id uuid) returns uuid
    -- volatile: ต้องเห็นแถวทะเบียนที่ trigger เพิ่งเขียนในคำสั่งเดียวกัน (storage-api ใช้ insert … returning)
    language sql volatile security definer set search_path = '' as $f$
      select coalesce((select s.plant_node_id from grp.storage_object_plant s where s.object_id = p_id), grp.legacy_plant())
    $f$$q$;
  execute 'revoke all on function grp.object_plant(uuid) from public';
  execute 'grant execute on function grp.object_plant(uuid) to anon, authenticated, service_role';

  execute $q$
    create or replace function grp.stamp_object_plant() returns trigger
    language plpgsql security definer set search_path = '' as $f$
    begin
      if tg_op = 'DELETE' then
        delete from grp.storage_object_plant where object_id = old.id;
        return null;
      end if;
      insert into grp.storage_object_plant (object_id, plant_node_id)
      values (new.id, coalesce(grp.default_plant(), grp.legacy_plant()))
      on conflict (object_id) do nothing;
      return new;
    end $f$$q$;
  execute 'revoke all on function grp.stamp_object_plant() from public';

  execute 'drop trigger if exists grp_stamp_object_plant on storage.objects';
  execute 'drop trigger if exists grp_unstamp_object_plant on storage.objects';
  execute 'create trigger grp_stamp_object_plant before insert on storage.objects for each row execute function grp.stamp_object_plant()';
  execute 'create trigger grp_unstamp_object_plant after delete on storage.objects for each row execute function grp.stamp_object_plant()';

  execute 'drop policy if exists grp_plant_read on storage.objects';
  execute 'drop policy if exists grp_plant_update on storage.objects';
  execute 'drop policy if exists grp_plant_delete on storage.objects';
  execute $q$create policy grp_plant_read on storage.objects as restrictive for select
    using (grp.is_system() or grp.object_plant(id) = any (grp.see()))$q$;
  execute $q$create policy grp_plant_update on storage.objects as restrictive for update
    using (grp.is_system() or grp.object_plant(id) = any (grp.write()))
    with check (grp.is_system() or grp.object_plant(id) = any (grp.write()))$q$;
  execute $q$create policy grp_plant_delete on storage.objects as restrictive for delete
    using (grp.is_system() or grp.object_plant(id) = any (grp.write()))$q$;
end $do$;

select (select count(*) from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'grp_plant_%') as "ด่านไฟล์ (ต้อง 3 · 0 = ยังไม่มี storage)",
       (select count(*) from pg_trigger where tgname in ('grp_stamp_object_plant', 'grp_unstamp_object_plant')) as "trigger (ต้อง 2)";
