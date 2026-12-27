#!/usr/bin/env bash
# ══ ซ้อม 12_merge_dr.sh ในเครื่องกับ PostgreSQL 17 จริง (ข้อมูลปลอม · ไม่ต่อฐานจริง) ══
# ใช้: PGHOST=127.0.0.1 PGPORT=<พอร์ต> PGUSER=postgres ./inet/test/run-merge-dr-test.sh   (Windows: STRIP_CR=1 · PATH มี psql/pg_dump 17)
# 🔴 ลบ-สร้างฐาน thai_summit_esm / thai_summit_2 ใหม่ ⇒ ยอมเฉพาะ 127.0.0.1
set -euo pipefail
[ "${PGHOST:-}" = 127.0.0.1 ] || { echo "ซ้อมได้เฉพาะ PGHOST=127.0.0.1"; exit 1; }
cd "$(dirname "$0")"; export PGCLIENTENCODING=UTF8
P=../stack/plainpg
q() { printf '%s\n' "$2" | psql -X -q -At -v ON_ERROR_STOP=1 -d "$1" -f - | tr -d '\r'; }
eq() { if [ "$1" = "$2" ]; then echo "  ✅ $3"; else echo "  ❌ $3 — ได้ '$1' ต้อง '$2'"; exit 1; fi; }
fails() { if "${@:2}" > out.log 2>&1; then echo "  ❌ $1 — ควรล้มแต่ผ่าน"; exit 1; else echo "  ✅ $1"; fi; }
fresh() {
  for d in thai_summit_esm thai_summit_2; do
    q postgres "drop database if exists $d" 2>/dev/null; q postgres "create database $d"
    psql -X -q -v ON_ERROR_STOP=1 -d $d -f 00_supabase_stub.sql >/dev/null
  done
  psql -X -q -v ON_ERROR_STOP=1 -d thai_summit_esm -f 01_src_main.sql >/dev/null
  psql -X -q -v ON_ERROR_STOP=1 -d thai_summit_2 -f 02_src_dr.sql >/dev/null
  for d in thai_summit_esm thai_summit_2; do psql -X -q -v ON_ERROR_STOP=1 -d $d -f 03_merge_extra.sql >/dev/null; done
}
m() { ACTION="$1" CONFIRM="${2:-}" bash $P/12_merge_dr.sh; }
trap 'rm -rf out.log $P/work' EXIT
fresh
A0=$(q thai_summit_esm "select count(*)||'/'||max(id) from public.audit_log"); D0=$(q thai_summit_2 "select count(*) from public.audit_log")

echo "── ด่าน"
fails "merge ไม่มี CONFIRM" m merge
fails "undo ไม่มี CONFIRM" m undo
PGHOST=x.supabase.co fails "host Supabase" m check
echo "── check"; m check
echo "── ซ้อม (ต้องไม่เหลืออะไร)"; m rehearse
eq "$(q thai_summit_esm "select count(*)||'/'||max(id) from public.audit_log")" "$A0" "ซ้อมแล้ว audit เท่าเดิม"
eq "$(q postgres "select count(*) from pg_roles where rolname='esm_merge_tmp'")" 0 "ไม่มี role ชั่วคราวค้าง"

echo "── ของชนที่ไม่รู้จัก = หยุด"
q thai_summit_esm "create table public.dr_products(i int)"
fails "ตารางชน" m rehearse; grep -q "ชน ยังไม่ได้ตัดสิน" out.log && echo "  ✅ บอกชื่อของชน"
q thai_summit_esm "drop table public.dr_products"
echo "── FK ชี้ผู้ใช้ที่ Main ไม่มี = ล้มทั้งก้อน"
q thai_summit_2 "insert into public.user_signatures values ('d6fcc522-dcef-47dd-8450-d551edf8469f','u')"
if [ "$(q thai_summit_esm "select count(*) from auth.users where id='d6fcc522-dcef-47dd-8450-d551edf8469f'")" = 0 ]; then
  fails "FK กำพร้า" m merge MERGE_DR_INTO_ESM
  eq "$(q thai_summit_esm "select to_regclass('public.machines') is null")" t "ล้มแล้วไม่เหลือครึ่งๆ"; fi
q thai_summit_2 "delete from public.user_signatures"

echo "── รวมจริง"; m merge MERGE_DR_INTO_ESM
eq "$(q thai_summit_esm "select count(*) from public.audit_log where id >= 1000000000")" "$D0" "audit DR ครบ"
eq "$(q thai_summit_esm "select count(*)||'/'||max(id) from public.audit_log where id < 1000000000")" "$A0" "audit Main เดิมไม่เปลี่ยน"
eq "$(q thai_summit_esm "select public.esm_benefits_rollup(current_date)||','||public.esm_benefits_rollup_dr(current_date)")" 1,2 "ฟังก์ชันชื่อซ้ำอยู่ครบ 2 ตัว"
eq "$(q thai_summit_esm "select count(*) from pg_trigger where tgfoid='public.fn_audit_dr()'::regprocedure")" 2 "trigger DR ชี้ fn_audit_dr"
eq "$(q thai_summit_esm "select has_table_privilege('anon','public.integration_sources','select')||','||has_column_privilege('authenticated','public.integration_sources','secret','select')||','||has_column_privilege('authenticated','public.integration_sources','code','select')||','||has_function_privilege('anon','public.only_service()','execute')")" "false,false,true,false" "สิทธิ์ไม่รั่วจากค่าตั้งต้นของ Main"
eq "$(q thai_summit_esm "select code from public.integration_sources where id=2")" "fn text: public.fn_audit()" "ข้อมูลที่มีชื่อฟังก์ชันไม่ถูกแก้"
eq "$(q thai_summit_esm "select count(*) from public.profiles where full_name='old'")" 0 "profiles ของ DR ไม่ปน"
B=$(q thai_summit_esm "select max(id) from public.audit_log where id < 1000000000")
q thai_summit_esm "update public.machines set updated_by_name='หลังรวม' where id=2"
eq "$(q thai_summit_esm "select (max(id) > $B)||','||(max(id) < 1000000000) from public.audit_log where actor='หลังรวม'")" true,true "audit ใหม่ต่อเลขของ Main"
fails "รวมซ้ำ" m merge MERGE_DR_INTO_ESM
echo "── มีของมาผูกแล้ว ถอด = ล้มทั้งก้อน"
q thai_summit_esm "create view public.dep as select id from public.machines"
fails "ถอดทั้งที่มีของผูก" m undo UNDO_DR_MERGE
eq "$(q thai_summit_esm "select count(*)>0 from public.machines")" t "ของยังอยู่ครบ"; q thai_summit_esm "drop view public.dep"
echo "── ถอดกลับ"; q thai_summit_esm "delete from public.audit_log where actor='หลังรวม'"
m undo UNDO_DR_MERGE
eq "$(q thai_summit_esm "select count(*)||'/'||max(id) from public.audit_log")" "$A0" "audit กลับเท่าเดิม"
eq "$(q thai_summit_esm "select (to_regclass('public.machines') is null)||','||(to_regprocedure('public.fn_audit_dr()') is null)||','||(to_regtype('public.part_kind') is null)||','||(to_regclass('archive.old_shots') is null)")" true,true,true,true "ของ DR ออกหมด"
echo "── ถอดแล้วรวมใหม่ได้"; m merge MERGE_DR_INTO_ESM > out.log 2>&1 && echo "  ✅ รวมรอบสอง"
eq "$(q thai_summit_2 "select count(*) from public.audit_log")" "$((D0))" "ฐาน DR ไม่ถูกแตะ"
echo "ผ่านทั้งหมด"