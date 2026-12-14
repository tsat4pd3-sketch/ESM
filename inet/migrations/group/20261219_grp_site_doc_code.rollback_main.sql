-- ══ ย้อน 20261219a (รหัสเอกสารต่อไซต์) · ฐาน Main INET · รันซ้ำได้ ══
-- คืน RPC บันทึกข้อมูลไซต์เป็นของ 15a (เก็บใน grp.fn_backup kind 'site_doc_code') · ถอดด่านรูปแบบ/ห้ามซ้ำ
-- คอลัมน์ doc_code + ค่าที่ตั้งไว้ "คงไว้" (ไม่มีใครเขียนหลังย้อน · รัน 19a ซ้ำแล้วใช้ต่อ) · ค่าเดิมสำเนาไว้ archive.grp_site_doc_code
-- ⚠️ จอยังอ่าน doc_code ได้ถ้ามีค่า (RPC อ่านคืนทั้งแถว) — ย้อนโค้ดจอก่อนถ้าจะเลิกใช้จริง
-- 🔴 ลำดับ: ย้อนไฟล์นี้ก่อน 15 (15 ปฏิเสธเองถ้ายังติดตั้งอยู่)
do $$
declare d text;
begin
  if current_database() <> 'thai_summit_esm' then
    raise exception 'ไฟล์นี้สำหรับฐาน Main ของ INET (thai_summit_esm) เท่านั้น — ตอนนี้ต่ออยู่ที่ %', current_database();
  end if;
  if to_regclass('grp.fn_backup') is null then return; end if;
  select def into d from grp.fn_backup where fn = 'grp.rpc_site_profile_save(uuid,jsonb)' and kind = 'site_doc_code';
  if d is not null then
    if to_regclass('grp.site_profile') is not null then
      create schema if not exists archive;
      create table if not exists archive.grp_site_doc_code (node_id uuid, doc_code text, archived_at timestamptz default now());
      insert into archive.grp_site_doc_code (node_id, doc_code) select node_id, doc_code from grp.site_profile where doc_code is not null;
    end if;
    execute d;
    delete from grp.fn_backup where fn = 'grp.rpc_site_profile_save(uuid,jsonb)' and kind = 'site_doc_code';
  end if;
end $$;

drop index if exists grp.site_profile_doc_code_uq;
do $$ begin
  if to_regclass('grp.site_profile') is not null then
    alter table grp.site_profile drop constraint if exists site_profile_doc_code_fmt;
  end if;
end $$;

select
  (select count(*) from grp.fn_backup where kind = 'site_doc_code') as "ยังค้างเนื้อ 19a (ต้อง 0)",
  (select count(*) from pg_indexes where schemaname = 'grp' and indexname = 'site_profile_doc_code_uq') as "ด่านห้ามซ้ำที่เหลือ (ต้อง 0)",
  (select coalesce(position('doc_code' in pg_get_functiondef(to_regprocedure('grp.rpc_site_profile_save(uuid,jsonb)'))) = 0, true)) as "RPC บันทึกไม่มีช่อง doc_code แล้ว";
