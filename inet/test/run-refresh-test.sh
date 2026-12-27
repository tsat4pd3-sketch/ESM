#!/usr/bin/env bash
# ══ ซ้อม 16_refresh_run.sh (นำสำเนาใหม่กลับเข้าฐาน INET) กับ PostgreSQL 18 จริงในเครื่อง · ข้อมูลปลอม ══
# ใช้: PGHOST=127.0.0.1 PGPORT=<พอร์ต> PGUSER=postgres ./inet/test/run-refresh-test.sh   (PATH มี psql/pg_dump/pg_restore 18 · Windows: STRIP_CR=1)
# จำลอง: src_main/src_dr = Supabase วันนี้ (มีตารางใหม่ · ผู้ใช้ใหม่ · กุญแจ push ของระบบจริง · token Telegram)
#        thai_summit_esm/thai_summit_2 = ฐาน INET (สำเนาเก่า + ของที่ INET ตั้งเอง: กุญแจ push · trigger บน auth · cron)
# 🔴 ลบ-สร้างฐานพวกนี้ใหม่ ⇒ ยอมเฉพาะ 127.0.0.1
set -euo pipefail
[ "${PGHOST:-}" = 127.0.0.1 ] || { echo "ซ้อมได้เฉพาะ PGHOST=127.0.0.1"; exit 1; }
cd "$(dirname "$0")"; export PGCLIENTENCODING=UTF8
P=../stack/plainpg
TMP=$(mktemp -d); trap 'rm -rf "$TMP"' EXIT
mp() { if command -v cygpath >/dev/null; then cygpath -m "$1"; else echo "$1"; fi; }
q() { printf '%s\n' "$2" | psql -X -q -At -v ON_ERROR_STOP=1 -d "$1" -f - | tr -d '\r'; }
eq() { if [ "$1" = "$2" ]; then echo "  ✅ $3"; else echo "  ❌ $3 — ได้ '$1' ต้อง '$2'"; exit 1; fi; }
fails() { if "${@:2}" > "$TMP/out.log" 2>&1; then echo "  ❌ $1 — ควรล้มแต่ผ่าน"; cat "$TMP/out.log"; exit 1; else echo "  ✅ $1"; fi; }

COMMON_MAIN="
create function public.has_perm(k text) returns boolean language sql stable as \$f\$ select true \$f\$;
create or replace function storage.foldername(name text) returns text[] language sql immutable as \$f\$ select string_to_array(name, '/') \$f\$;
create type public.user_role as enum ('admin','manager','operator');
alter table public.profiles alter column role type public.user_role using role::public.user_role;
create table public.notification_settings (id int primary key, vapid_public_key text, vapid_private_key text, bot_token text);
create table public.push_subscriptions (id serial primary key, endpoint text);
create table public.telegram_channels (id serial primary key, is_active boolean);
create function public.fn_notify_push() returns void language plpgsql as \$f\$ begin perform 'https://ewhdfqwfwofivojtsizn.supabase.co/functions/v1/send-push'; end \$f\$;
create function public.handle_new_user() returns trigger language plpgsql as \$f\$ begin return new; end \$f\$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();
"
COMMON_DR="
create function public.has_perm(k text) returns boolean language sql stable as \$f\$ select true \$f\$;
create or replace function storage.foldername(name text) returns text[] language sql immutable as \$f\$ select string_to_array(name, '/') \$f\$;
"
fresh() {
  for d in src_main src_dr thai_summit_esm thai_summit_2; do
    q postgres "drop database if exists $d with (force)" 2>/dev/null || true; q postgres "create database $d"
    psql -X -q -v ON_ERROR_STOP=1 -d $d -f 00_supabase_stub.sql >/dev/null
  done
  for d in src_main thai_summit_esm; do psql -X -q -v ON_ERROR_STOP=1 -d $d -f 01_src_main.sql >/dev/null; q $d "$COMMON_MAIN"; done
  for d in src_dr thai_summit_2; do psql -X -q -v ON_ERROR_STOP=1 -d $d -f 02_src_dr.sql >/dev/null; psql -X -q -v ON_ERROR_STOP=1 -d $d -f 03_merge_extra.sql >/dev/null; q $d "$COMMON_DR"; done
  # Supabase วันนี้: ของใหม่หลังวัน copy
  q src_main "create table public.wf_dashboards (id serial primary key, name text); insert into public.wf_dashboards (name) select 'd'||g from generate_series(1,5) g;
    insert into auth.users (id, email, encrypted_password) values ('11111111-1111-4111-8111-111111111111', 'new@x.test', 'NEWHASH');
    insert into auth.identities (provider_id, user_id, identity_data, provider) values ('11111111-1111-4111-8111-111111111111', '11111111-1111-4111-8111-111111111111', '{}', 'email');
    insert into public.profiles values ('11111111-1111-4111-8111-111111111111', 'คนใหม่', 'operator');
    update auth.users set encrypted_password = 'CHANGED-ON-CLOUD' where email = 'u2@x.test';
    insert into public.notification_settings values (1, 'CLOUDPUB', 'CLOUDPRIV', 'BOT-TOKEN');
    insert into public.push_subscriptions (endpoint) select 'https://push/'||g from generate_series(1,4) g;
    insert into public.telegram_channels (is_active) values (true), (true);
    do \$\$ begin if not exists (select 1 from pg_roles where rolname = 'cloud_only_role') then create role cloud_only_role nologin; end if; end \$\$;
    grant select on public.wf_dashboards to cloud_only_role;
    alter default privileges for role cloud_only_role in schema public grant select on tables to anon;"
  q src_dr "create table public.dr_new_table (id int); insert into public.dr_new_table values (1),(2),(3);"
  # ฐาน INET: ของที่ INET ตั้งเอง
  q thai_summit_esm "insert into public.notification_settings values (1, 'INETPUB', 'INETPRIV', null);
    create table archive.grp_push_reset_log (at timestamptz not null default now(), old_pub_sha256 text, new_pub_sha256 text not null, subs_deleted int not null, forced boolean not null);
    insert into archive.grp_push_reset_log (new_pub_sha256, subs_deleted, forced) values ('abc', 9, false);
    insert into cron.job (jobname, schedule, command) values ('esm-inet', '* * * * *', 'select public.fn_notify_push()');"
  # เคสจริง 22/12: DR บน INET (สำเนาเก่า) มี trigger บน auth.users ชี้ฟังก์ชันที่ Supabase DR ลบไปแล้ว
  q src_dr "drop function public.handle_new_user()"
  q thai_summit_2 "create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();"
}
dump() { # จำลองผลของ 10_dump_source.sh (ชื่อไฟล์/รูปแบบเดียวกัน)
  local D="$TMP/work/20261222-1800"; mkdir -p "$D"
  for t in main dr; do
    pg_dump -Fc --no-owner -n public -n archive -f "$(mp "$D/$t.dump")" -d src_$t
    q src_$t "select format('%s.%s', schemaname, tablename) from pg_tables where schemaname in ('public','archive') order by 1" | while read -r tb; do
      printf '%s\t%s\tmd5\n' "$tb" "$(q src_$t "select count(*) from $tb")"; done > "$D/${t}_counts.tsv"
  done
  printf 'audit_log#cols\t1\tx\nauth.users#cols\t1\tx\n' >> "$D/main_counts.tsv"
  pg_dump -Fc --data-only -t auth.users -t auth.identities -f "$(mp "$D/main_auth.dump")" -d src_main
  # role ที่มีแค่บน cloud: dump แล้วหายจากเครื่องปลายทาง
  q src_main "revoke select on public.wf_dashboards from cloud_only_role; alter default privileges for role cloud_only_role in schema public revoke select on tables from anon; drop role cloud_only_role;"
}
r() { ACTION="$1" CONFIRM="${2:-}" SQL_DIR="$(mp "$TMP/sql")" WORK_DIR="$(mp "$TMP/work")" bash "$TMP/sql/16_refresh_run.sh"; }

mkdir -p "$TMP/sql"; cp $P/16_refresh_*.s* $P/02_realtime_*.sql $P/03_storage_*.sql $P/06_cut_cloud_http.sql ../migrations/group/20261210f_grp_no_telegram_main.sql "$TMP/sql/"
for f in "$TMP"/sql/*; do sed -i 's/\r$//' "$f"; done
fresh; dump
P0=$(q thai_summit_esm "select encrypted_password from auth.users where email='u2@x.test'")

echo "── ด่าน"
fails "restore ไม่มี CONFIRM" r restore
PGHOST=x.supabase.co fails "host Supabase" r check
q thai_summit_esm "create schema grp"; fails "มีระบบกรุ๊ปแล้ว = หยุด" r check; grep -q "Job 8" "$TMP/out.log" && echo "  ✅ บอกให้ถอย Job 8"; q thai_summit_esm "drop schema grp"
q thai_summit_esm "create schema rpt; create view rpt.v as select id from public.employees"
fails "ลบแล้วพาของอื่นหาย = หยุด" r check; grep -q "rpt.v" "$TMP/out.log" && echo "  ✅ บอกชื่อของที่จะหาย"
q thai_summit_esm "drop schema rpt cascade"

echo "── ซ้อม (ต้องไม่เปลี่ยนอะไร)"; r check | tail -4
eq "$(q thai_summit_esm "select to_regclass('public.wf_dashboards') is null")" t "ซ้อมแล้วยังไม่มีตารางใหม่"
eq "$(q thai_summit_esm "select vapid_private_key from public.notification_settings")" INETPRIV "ซ้อมแล้วกุญแจเดิม"

echo "── ทำจริง"; r restore REFRESH_INET_FROM_DUMP > "$TMP/run.log" 2>&1 || { cat "$TMP/run.log"; exit 1; }; tail -3 "$TMP/run.log"
grep -q "cloud_only_role" "$TMP/run.log" && echo "  ✅ ตัดสิทธิ์ที่อ้าง role ที่ไม่มี (แจ้งใน log)"
eq "$(q thai_summit_esm "select count(*) from public.wf_dashboards")" 5 "ตารางใหม่ของ Main มาครบ"
eq "$(q thai_summit_2 "select count(*) from public.dr_new_table")" 3 "ตารางใหม่ของ DR มาครบ"
eq "$(q thai_summit_esm "select count(*) from public.profiles")" "$(q src_main "select count(*) from public.profiles")" "profiles = Supabase"
eq "$(q thai_summit_esm "select count(*) from auth.users where email='new@x.test'")" 1 "ผู้ใช้ใหม่เข้า auth"
eq "$(q thai_summit_esm "select count(*) from auth.identities where user_id='11111111-1111-4111-8111-111111111111'")" 1 "identity ของผู้ใช้ใหม่"
eq "$(q thai_summit_esm "select encrypted_password from auth.users where email='u2@x.test'")" "$P0" "บัญชีเดิมไม่ถูกแตะ"
eq "$(q thai_summit_esm "select vapid_public_key||'/'||vapid_private_key from public.notification_settings")" INETPUB/INETPRIV "กุญแจ push = ของ INET (กุญแจ cloud ไม่ค้าง)"
eq "$(q thai_summit_esm "select count(*) from public.push_subscriptions")" 0 "subscription ที่ติดมาถูกลบ"
eq "$(q thai_summit_esm "select count(*) from archive.grp_push_reset_log")" 1 "บันทึกหมุนกุญแจอยู่ (Job 9 ไม่หมุนซ้ำ)"
eq "$(q thai_summit_esm "select count(*) from public.notification_settings where bot_token is not null")/$(q thai_summit_esm "select count(*) from public.telegram_channels where is_active")" 0/0 "token Telegram ล้าง"
eq "$(q thai_summit_esm "select count(*) from pg_proc where prosrc ~* 'supabase\.co'")" 0 "ตัด URL cloud"
eq "$(q thai_summit_esm "select count(*) from pg_trigger where tgname='on_auth_user_created'")" 1 "trigger บน auth.users ใส่คืน"
eq "$(q thai_summit_2 "select count(*) from pg_trigger where tgname='on_auth_user_created'")" 0 "DR: trigger ที่ชี้ฟังก์ชันซึ่งต้นทางลบแล้ว = ข้าม ไม่ล้มทั้งก้อน"
eq "$(q thai_summit_esm "select count(*) > 10 from pg_policies where schemaname='storage'")" t "policy storage ของ Main ใส่คืน (03)"
eq "$(q thai_summit_esm "select count(*) from pg_publication_tables where pubname='supabase_realtime'") -gt 0" "$(q thai_summit_esm "select count(*) from pg_publication_tables where pubname='supabase_realtime'") -gt 0" "publication"
eq "$(q thai_summit_esm "select has_table_privilege('authenticated','public.employees','select')")" t "สิทธิ์ตารางมาจาก dump"
eq "$(q thai_summit_esm "select count(*) from cron.job where jobname='esm-inet'")" 1 "cron ของ INET ไม่ถูกแตะ"
eq "$(q thai_summit_esm "select count(*) from pg_extension where extname='pgcrypto'")" 1 "extension นอก public อยู่ครบ"

echo "── ทำซ้ำได้ผลเดิม"; r restore REFRESH_INET_FROM_DUMP > "$TMP/run.log" 2>&1 || { cat "$TMP/run.log"; exit 1; }
eq "$(q thai_summit_esm "select count(*) from public.wf_dashboards")" 5 "รอบ 2 ผ่าน"

echo "── ต่อด้วย Job 12 (รวมฐาน) ซ้อม"
( cd $P && STRIP_CR="${STRIP_CR:-0}" ACTION=rehearse timeout 300 bash ./12_merge_dr.sh > "$TMP/m.log" 2>&1 ) && echo "  ✅ รวมฐานซ้อมผ่านหลังนำสำเนาใหม่กลับ" || { tail -20 "$TMP/m.log"; echo "  ❌ รวมฐานซ้อมไม่ผ่าน"; exit 1; }
echo; echo "🎉 ซ้อมนำสำเนาใหม่กลับผ่านทุกข้อ"
