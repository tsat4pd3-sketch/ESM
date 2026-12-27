#!/bin/bash
# ซ้อม Job 18 (bucket/policy Main ให้ตรง Supabase · ฐานรวม) บน PostgreSQL ในเครื่อง · 23/12/2026
# ใช้: PGHOST=127.0.0.1 PGPORT=<พอร์ต> PGUSER=postgres ./inet/test/run-storage-main-test.sh  (PATH มี psql)
set -euo pipefail
[ "${PGHOST:-}" = 127.0.0.1 ] || { echo "ซ้อมได้เฉพาะ PGHOST=127.0.0.1"; exit 1; }
cd "$(dirname "$0")"; export PGCLIENTENCODING=UTF8
P=../stack/plainpg
q() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$1" -c "$2"; }
eq() { if [ "$1" = "$2" ]; then echo "  ✅ $3"; else echo "  ❌ $3 (ได้ '$1' คาด '$2')"; exit 1; fi; }
r() { ACTION="$1" CONFIRM="${2:-}" SQL_DIR="$P" bash $P/18_storage_main_run.sh; }
npol() { q thai_summit_esm "select count(*) from pg_policies where schemaname='storage' and tablename='objects' $1"; }
q postgres "drop database if exists thai_summit_esm with (force)"; q postgres "create database thai_summit_esm"
psql -X -q -v ON_ERROR_STOP=1 -d thai_summit_esm -f 00_supabase_stub.sql >/dev/null
q thai_summit_esm "
alter table storage.objects add column if not exists owner uuid;
create or replace function storage.foldername(name text) returns text[] language sql immutable as \$f\$ select string_to_array(name, '/') \$f\$;
create schema if not exists archive; create table archive.dr_merge_log (kind text, ident text);
create type public.user_role as enum ('admin','manager','supervisor','leader','operator');
create table public.profiles (id uuid primary key, role public.user_role);
create function public.has_perm(text) returns boolean language sql stable as \$f\$ select false \$f\$;
create function public.act02_is_member() returns boolean language sql stable as \$f\$ select false \$f\$;
create function public.act02_can_upload_action() returns boolean language sql stable as \$f\$ select false \$f\$;
insert into storage.buckets values ('employee-photos','employee-photos',false,1,null), ('mtn-images','mtn-images',true,5242880,null), ('old-bucket','old-bucket',true,null,null);
create policy old_gone on storage.objects for select to public using (bucket_id = 'old-bucket');
create policy \"Public Access\" on storage.objects for select to public using (true);
create policy mtn_images_read on storage.objects for select to anon, authenticated using (bucket_id = 'mtn-images');
create policy grp_plant_x on storage.objects as restrictive for all to authenticated using (true);"

echo "── ด่าน"
ACTION=apply SQL_DIR=$P bash $P/18_storage_main_run.sh >/dev/null 2>&1 && { echo "  ❌ apply ไม่มี CONFIRM ต้องหยุด"; exit 1; } || echo "  ✅ apply ไม่มี CONFIRM = หยุด"
PGHOST=x.supabase.co ACTION=check SQL_DIR=$P bash $P/18_storage_main_run.sh >/dev/null 2>&1 && { echo "  ❌ ชี้ Supabase ต้องหยุด"; exit 1; } || echo "  ✅ ชี้ Supabase = หยุด"
q thai_summit_esm "alter function public.act02_is_member() rename to act02_x"
r check >/tmp/s0.log 2>&1 && { echo "  ❌ ไม่มีฟังก์ชันที่ policy อ้าง ต้องหยุด"; exit 1; } || echo "  ✅ ไม่มีฟังก์ชันที่ policy อ้าง = หยุด"
q thai_summit_esm "alter function public.act02_x() rename to act02_is_member"

echo "── check (ไม่เปลี่ยนอะไร)"
r check >/tmp/s1.log 2>&1 || { cat /tmp/s1.log; exit 1; }
grep -q "policy Main 77 / 77" /tmp/s1.log && echo "  ✅ ซ้อมได้ 77 policy" || { cat /tmp/s1.log; exit 1; }
grep -q "ลบ policy เก่า (Supabase ไม่มีแล้ว): old_gone" /tmp/s1.log && echo "  ✅ เจอ policy เก่าที่ต้องลบ" || { cat /tmp/s1.log; exit 1; }
eq "$(npol "")" "4" "check ไม่เขียนจริง"

echo "── apply"
r apply SYNC_MAIN_STORAGE >/tmp/s2.log 2>&1 || { cat /tmp/s2.log; exit 1; }
grep -q "DONE (apply)" /tmp/s2.log && echo "  ✅ DONE (apply)" || { cat /tmp/s2.log; exit 1; }
eq "$(npol "")" "79" "policy รวม = Main 77 + DR 1 + กรุ๊ป 1"
eq "$(npol "and policyname='old_gone'")" "0" "policy เก่าถูกลบ"
eq "$(npol "and policyname='Public Access' and cmd='ALL'")" "1" "policy ชื่อซ้ำถูกแทนด้วยเนื้อ Supabase"
eq "$(npol "and policyname='grp_plant_x' and permissive='RESTRICTIVE'")" "1" "ด่านกรุ๊ปไม่ถูกแตะ"
eq "$(npol "and policyname='mtn_images_read'")" "1" "policy DR ไม่ถูกแตะ"
eq "$(q thai_summit_esm "select count(*) from storage.buckets")" "22" "bucket = Main 20 + DR 1 + เก่า 1 (ไม่ลบ bucket)"
eq "$(q thai_summit_esm "select public::text||file_size_limit from storage.buckets where id='employee-photos'")" "true5242880" "bucket เดิมปรับค่าตาม Supabase"
eq "$(q thai_summit_esm "select array_length(allowed_mime_types,1) from storage.buckets where id='act-kyt'")" "7" "bucket ใหม่ act-kyt ครบ"

echo "── รันซ้ำ"
r apply SYNC_MAIN_STORAGE >/tmp/s3.log 2>&1 || { cat /tmp/s3.log; exit 1; }
grep -q "ลบ policy เก่า 0 ตัว" /tmp/s3.log && echo "  ✅ รันซ้ำได้ ไม่มีอะไรต้องลบ" || { cat /tmp/s3.log; exit 1; }
eq "$(npol "")" "79" "รันซ้ำ policy เท่าเดิม"

echo "── ฐานผิด"
q postgres "drop database if exists t18_wrong"; q postgres "create database t18_wrong"
psql -X -q -At -d t18_wrong -f $P/18_storage_main_sync.sql >/dev/null 2>&1 && { echo "  ❌ ฐานผิดต้องหยุด"; exit 1; } || echo "  ✅ ฐานผิด = หยุด"
q postgres "drop database t18_wrong"
echo "🎉 ผ่านทั้งหมด"
