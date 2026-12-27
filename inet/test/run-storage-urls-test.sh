#!/bin/bash
# ซ้อม Job 17 (เปลี่ยนลิงก์รูป Supabase → INET) บน PostgreSQL ในเครื่อง · 22/12/2026
# ใช้: PGHOST=127.0.0.1 PGPORT=<พอร์ต> PGUSER=postgres ./inet/test/run-storage-urls-test.sh  (PATH มี psql)
set -euo pipefail
[ "${PGHOST:-}" = 127.0.0.1 ] || { echo "ซ้อมได้เฉพาะ PGHOST=127.0.0.1"; exit 1; }
cd "$(dirname "$0")"; export PGCLIENTENCODING=UTF8
P=../stack/plainpg
q() { psql -X -q -At -v ON_ERROR_STOP=1 -d "$1" -c "$2"; }
eq() { if [ "$1" = "$2" ]; then echo "  ✅ $3"; else echo "  ❌ $3 (ได้ '$1' คาด '$2')"; exit 1; fi; }
M=https://ewhdfqwfwofivojtsizn.supabase.co/storage/v1
D=https://eyhclzkifitbhbljgoav.supabase.co/storage/v1
N=https://esm-gateway-x.apps.example.test/storage/v1
q postgres "drop database if exists thai_summit_esm with (force)"; q postgres "create database thai_summit_esm"
q thai_summit_esm "
create schema archive;
create table archive.dr_merge_log (kind text, ident text);
create table archive.keep_me (u text); insert into archive.keep_me values ('$M/object/public/a/1.jpg');
create table public.employees (id int primary key, image_url text, note varchar(200), updated_at timestamptz default '2000-01-01');
insert into public.employees values (1, '$M/object/public/employee-photos/1.jpg', 'ไม่มีลิงก์'), (2, null, '$M/object/public/x/2.png'), (3, 'https://other.example/a.jpg', null);
create table public.mtn_orders (id int primary key, before_img text, snapshot jsonb, imgs text[], g text generated always as (before_img || '') stored);
insert into public.mtn_orders (id, before_img, snapshot, imgs) values
  (1, '$D/object/public/mtn-images/a.jpg', '{\"sign\":\"$D/object/public/mtn-images/s.png\",\"n\":1}', array['$D/object/public/mtn-images/b.jpg','keep']);
create table public.audit_log (id int, data jsonb); insert into public.audit_log values (1, '{\"u\":\"$M/object/public/a/1.jpg\"}');
create table public.other_proj (u text); insert into public.other_proj values ('https://zzzz.supabase.co/storage/v1/object/public/q.jpg');
create function public.boom() returns trigger language plpgsql as \$f\$ begin raise exception 'trigger ทำงาน (ไม่ควร)'; end \$f\$;
create trigger t_boom before update on public.employees for each row execute function public.boom();
create trigger t_boom before update on public.mtn_orders for each row execute function public.boom();"
r() { ACTION="$1" CONFIRM="${2:-}" PUBLIC_URL="${3:-https://esm-gateway-x.apps.example.test/}" SQL_DIR="$P" bash $P/17_storage_urls_run.sh; }

echo "── ด่าน"
ACTION=apply bash $P/17_storage_urls_run.sh >/dev/null 2>&1 && { echo "  ❌ apply ไม่มี CONFIRM ต้องหยุด"; exit 1; } || echo "  ✅ apply ไม่มี CONFIRM = หยุด"
r check "" "http://bad" >/dev/null 2>&1 && { echo "  ❌ PUBLIC_URL ไม่ใช่ https ต้องหยุด"; exit 1; } || echo "  ✅ PUBLIC_URL ผิด = หยุด"
r check "" "https://x.supabase.co" >/dev/null 2>&1 && { echo "  ❌ PUBLIC_URL ชี้ Supabase ต้องหยุด"; exit 1; } || echo "  ✅ PUBLIC_URL ชี้ Supabase = หยุด"

echo "── check (ไม่เปลี่ยนอะไร)"
r check > /tmp/u1.log 2>&1 || { cat /tmp/u1.log; exit 1; }
grep -q "เปลี่ยนลิงก์ 5 แถว" /tmp/u1.log && echo "  ✅ นับได้ 5 แถว" || { cat /tmp/u1.log; echo "  ❌ นับผิด"; exit 1; }
eq "$(q thai_summit_esm "select image_url from public.employees where id=1")" "$M/object/public/employee-photos/1.jpg" "check ไม่เขียนจริง"

echo "── apply"
r apply REWRITE_STORAGE_URLS > /tmp/u2.log 2>&1 || { cat /tmp/u2.log; exit 1; }
eq "$(q thai_summit_esm "select image_url from public.employees where id=1")" "$N/object/public/employee-photos/1.jpg" "text Main"
eq "$(q thai_summit_esm "select note from public.employees where id=2")" "$N/object/public/x/2.png" "varchar"
eq "$(q thai_summit_esm "select before_img from public.mtn_orders")" "$N/object/public/mtn-images/a.jpg" "text DR"
eq "$(q thai_summit_esm "select snapshot->>'sign' from public.mtn_orders")" "$N/object/public/mtn-images/s.png" "jsonb"
eq "$(q thai_summit_esm "select (snapshot->>'n')::int from public.mtn_orders")" 1 "jsonb ส่วนอื่นไม่เปลี่ยน"
eq "$(q thai_summit_esm "select imgs[1]||'|'||imgs[2] from public.mtn_orders")" "$N/object/public/mtn-images/b.jpg|keep" "text[]"
eq "$(q thai_summit_esm "select g from public.mtn_orders")" "$N/object/public/mtn-images/a.jpg" "generated ตามมาเอง"
eq "$(q thai_summit_esm "select image_url from public.employees where id=3")" "https://other.example/a.jpg" "ลิงก์อื่นไม่แตะ"
eq "$(q thai_summit_esm "select updated_at::date from public.employees where id=1")" 2000-01-01 "trigger ไม่ทำงาน"
eq "$(q thai_summit_esm "select u from archive.keep_me")" "$M/object/public/a/1.jpg" "archive ไม่แตะ"
eq "$(q thai_summit_esm "select data->>'u' from public.audit_log")" "$M/object/public/a/1.jpg" "audit_log ไม่แตะ"
eq "$(q thai_summit_esm "select u from public.other_proj")" "https://zzzz.supabase.co/storage/v1/object/public/q.jpg" "project อื่นไม่แตะ"
eq "$(q thai_summit_esm "select count(*) from pg_trigger where tgname='t_boom' and tgenabled='O'")" 2 "trigger ยังเปิดอยู่หลังจบ"

echo "── รันซ้ำ"
r apply REWRITE_STORAGE_URLS > /tmp/u3.log 2>&1 || { cat /tmp/u3.log; exit 1; }
grep -q "เปลี่ยนลิงก์ 0 แถว" /tmp/u3.log && echo "  ✅ รอบ 2 แก้ 0 แถว" || { cat /tmp/u3.log; exit 1; }

echo "── ฐานที่ยังไม่รวม = หยุด"
q thai_summit_esm "drop table archive.dr_merge_log"
r check > /tmp/u4.log 2>&1 && { echo "  ❌ ต้องหยุด"; exit 1; } || { grep -q "ยังไม่ได้รวมฐาน" /tmp/u4.log && echo "  ✅ หยุด + บอกเหตุ"; }
q postgres "drop database thai_summit_esm with (force)"
echo; echo "🎉 ซ้อมเปลี่ยนลิงก์ผ่านทุกข้อ"
