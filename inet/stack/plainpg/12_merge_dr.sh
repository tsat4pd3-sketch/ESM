#!/usr/bin/env bash
# ══ รวม thai_summit_2 (เดิม DR · Product DB) เข้า thai_summit_esm = ฐาน "esm" ก้อนเดียว · 21/12/2026 ══
# 📄 docs/modules/inet-migration.md §15 · รันเป็น Job: inet/stack/openshift/db-setup-job/12-merge-dr.yaml
# ACTION: check    = อ่านอย่างเดียว บอกของชน
#         rehearse = check + รวมจริงในทรานแซกชันเดียว ตรวจครบ แล้ว "คืนทั้งหมด"
#         merge    = เหมือน rehearse แต่บันทึกจริง (ต้องมี CONFIRM=MERGE_DR_INTO_ESM)
#         undo     = ถอดของที่รวมเข้าไปออก (ต้องมี CONFIRM=UNDO_DR_MERGE)
# 🔴 thai_summit_2 ถูกอ่านอย่างเดียวเสมอ — เป็นทางถอย · เจอของชนที่ไม่รู้จัก = หยุดก่อนแตะฐาน ไม่เดา
# 🔴 ต้องต่อพอร์ตตรง (5002) ไม่ใช่ PgBouncer (snapshot ข้าม session) · ผู้ใช้ต้องเป็น superuser
set -euo pipefail
cd "$(dirname "$0")"
ESM=thai_summit_esm; DR=thai_summit_2
ACTION="${ACTION:-check}"; CONFIRM="${CONFIRM:-}"
W=work; mkdir -p "$W"
export PGTZ=UTC PGDATESTYLE='ISO, MDY' PGCLIENTENCODING=UTF8 PGCONNECT_TIMEOUT=15 PGAPPNAME=esm-merge-dr
log() { echo "[$(date -u +%H:%M:%S)] $*"; }
stop() { echo "STOP: $*" >&2; exit 1; }
case "${PGHOST:-}" in ""|*supabase.co*|*supabase.com*) stop "PGHOST empty or Supabase";; esac
case "$ACTION" in
  check|rehearse) ;;
  merge) [ "$CONFIRM" = MERGE_DR_INTO_ESM ] || stop "merge needs CONFIRM=MERGE_DR_INTO_ESM" ;;
  undo)  [ "$CONFIRM" = UNDO_DR_MERGE ] || stop "undo needs CONFIRM=UNDO_DR_MERGE" ;;
  *) stop "ACTION must be check, rehearse, merge or undo" ;;
esac
nocr() { if [ "${STRIP_CR:-0}" = 1 ]; then tr -d '\r'; else cat; fi; }   # เฉพาะตอนซ้อมบน Windows
RO='-c default_transaction_read_only=on -c extra_float_digits=1 -c IntervalStyle=postgres -c bytea_output=hex -c statement_timeout=0 -c search_path='
# คำสั่งส่งทาง stdin (ไม่ใช่ -c) — ภาษาไทยใน argument เพี้ยนบน Windows ตอนซ้อม
ro() { # $1=ฐาน · -c "sql" | -f ไฟล์
  if [ "$2" = -c ]; then printf '%s\n' "$3"; else cat "$3"; fi | PGOPTIONS="$RO" psql -X -q -At -F $'\t' -v ON_ERROR_STOP=1 -d "$1" -f - | nocr; }

if [ "$ACTION" = undo ]; then psql -X -v ON_ERROR_STOP=1 -d "$ESM" -f 12c_merge_undo.sql; log "DONE (undo)"; exit 0; fi

# ── ของที่ตัดสินไว้แล้ว (docs §4) — นอกเหนือจากนี้ถ้าชน = หยุด ──
SKIP_TABLES="public.profiles public.notifications"           # ของ DR เป็นซาก · ตัวจริงอยู่ฝั่ง Main
MERGE_TABLE="public.audit_log"                               # รวมแถว (id DR +1e9)
SKIP_FUNCS="public.current_user_is_admin public.current_user_has_department public.handle_new_user"  # ใช้กับ profiles ของ DR เท่านั้น
RENAME_FUNCS="fn_audit esm_benefits_rollup"                  # ชื่อเดียวกันแต่เนื้อคนละอย่าง ⇒ ของ DR ต่อท้าย _dr

log "1. ตรวจฐานทั้งสอง"
[ "$(ro $ESM -c "select rolsuper from pg_roles where rolname = current_user")" = t ] || stop "ผู้ใช้ใน Secret ไม่ใช่ superuser"
[ "$(ro $ESM -c "select (to_regclass('public.profiles') is not null and to_regclass('public.audit_log') is not null and to_regclass('auth.users') is not null)")" = t ] || stop "$ESM ไม่ใช่ฐาน Main"
[ "$(ro $DR  -c "select (to_regclass('public.dr_products') is not null and to_regclass('public.audit_log') is not null)")" = t ] || stop "$DR ไม่ใช่ฐาน DR"
[ "$(ro $ESM -c "select to_regclass('archive.dr_merge_log') is null")" = t ] || stop "รวมไปแล้ว (มี archive.dr_merge_log) — จะทำใหม่ต้อง ACTION=undo ก่อน"
[ "$(ro $ESM -c "select pg_is_in_recovery()")" = f ] || stop "ต่อโดนเครื่องสำรอง (read only) — ต้องต่อเครื่องหลัก"
ro $ESM -c "select 'ขนาด '||datname||': '||pg_size_pretty(pg_database_size(datname)) from pg_database where datname in ('$ESM','$DR') order by 1"
ro $ESM -c "select 'ช่องล็อก: '||(current_setting('max_locks_per_transaction')::int * (current_setting('max_connections')::int + current_setting('max_prepared_transactions')::int))||' · server '||current_setting('server_version')"

# ── snapshot เดียวของ DR: นับ + ลายนิ้วมือ + dump เห็นข้อมูลชุดเดียวกัน ──
coproc HOLD { PGOPTIONS="$RO" psql -X -q -At -d "$DR"; }
trap '[ -n "${HOLD_PID:-}" ] && kill "$HOLD_PID" 2>/dev/null || true' EXIT
echo "begin isolation level repeatable read read only; select pg_export_snapshot();" >&"${HOLD[1]}"
read -r SNAP <&"${HOLD[0]}" || stop "เปิด snapshot ไม่ได้ (ต่อผ่าน PgBouncer อยู่หรือเปล่า — ต้องพอร์ต 5002)"
SNAP="${SNAP%$'\r'}"
IN_SNAP="begin isolation level repeatable read read only; set transaction snapshot '$SNAP';"

log "2. ลายนิ้วมือโครงสร้าง 2 ฐาน"
{ echo "copy ("; cat 12a_fingerprint.sql; echo ") to stdout;"; } > "$W/fp.sql"
{ echo "$IN_SNAP"; cat "$W/fp.sql"; } > "$W/fp_dr.sql"
ro $ESM -f "$W/fp.sql" > "$W/main_fp.tsv"
ro $DR -f "$W/fp_dr.sql" > "$W/dr_fp.tsv"
log "   Main $(wc -l < "$W/main_fp.tsv") · DR $(wc -l < "$W/dr_fp.tsv") รายการ"

log "3. ของที่ชื่อชนกัน"
# ชื่อ ⇒ การตัดสิน · ใช้ owner (ตารางเจ้าของ) ตัด index/sequence ของตารางที่ไม่ยกออกก่อน
{ for t in $SKIP_TABLES $MERGE_TABLE; do echo "$t"; done; } > "$W/skip_tables.txt"
awk -F'\t' -v OFS='\t' -v SF="$SKIP_FUNCS" -v RF="$RENAME_FUNCS" -v SKIPOUT="$W/skip_funcs.txt" '
  BEGIN { n=split(SF,a," "); for(i=1;i<=n;i++) sf[a[i]]=1; n=split(RF,b," "); for(i=1;i<=n;i++) rf["public." b[i]]=1; printf "" > SKIPOUT }
  FILENAME ~ /skip_tables/ { skip[$1]=1; next }
  function rk() { return ($1=="rel"||$1=="idx") ? "rel" : $1 }
  $1!="rel" && $1!="idx" && $1!="fn" && $1!="type" { next }
  FILENAME ~ /main_fp/ { m[rk() SUBSEP $2]=$4; next }
  { base=$2; sub(/\(.*/, "", base) }
  $1!="fn" && ($3 in skip) { if ($2==$3) print "  ไม่ยก/รวมแถว  " $2; next }
  $1=="fn" && (base in sf) { print "  ไม่ยก         " $2; print $2 > SKIPOUT; next }
  $1=="fn" && (base in rf) { print "  เปลี่ยนชื่อ     " $2 " → _dr"; next }
  (rk() SUBSEP $2) in m {
    x=$4; y=m[rk() SUBSEP $2]; sub(/^[^|]*\|/,"",x); sub(/^[^|]*\|/,"",y)
    if ($1=="fn" && x==y) { print "  เนื้อเหมือนกัน ใช้ของ Main  " $2; print $2 > SKIPOUT; next }
    print "  ❌ ชน ยังไม่ได้ตัดสิน  " $1 " " $2; bad++ }
  END { exit (bad>0) ? 3 : 0 }' "$W/skip_tables.txt" "$W/main_fp.tsv" "$W/dr_fp.tsv" > "$W/collide.txt" && CLASH=0 || CLASH=$?
cat "$W/collide.txt"
for f in $RENAME_FUNCS; do
  if cut -f1,2 "$W/main_fp.tsv" | grep -q "^fn"$'\t'"public\.${f}_dr("; then echo "  ❌ Main มี ${f}_dr อยู่แล้ว"; CLASH=3; fi
done

log "4. ข้อมูลประกอบ"
echo "  extension (DR มี · Main ไม่มี หรือคนละ schema):"
Q="select extname, nspname from pg_extension e join pg_namespace n on n.oid = e.extnamespace where extname not in ('plpgsql','pg_cron','pg_net','supabase_vault','pg_stat_statements','pg_graphql') order by 1"
ro $ESM -c "$Q" > "$W/ext_main.tsv"; ro $DR -c "$Q" > "$W/ext_dr.tsv"
: > "$W/ext_create.sql"
while IFS=$'\t' read -r e s; do
  ms=$(awk -F'\t' -v e="$e" '$1==e{print $2}' "$W/ext_main.tsv")
  if [ -z "$ms" ]; then echo "    + $e (จะติดตั้งใน $s)"; echo "create extension if not exists \"$e\" with schema \"$s\";" >> "$W/ext_create.sql"
  elif [ "$ms" != "$s" ]; then echo "    ⚠️ $e: DR อยู่ $s · Main อยู่ $ms"; fi
done < "$W/ext_dr.tsv"
echo "  schema ของ DR ที่ไม่ยก:"; ro $DR -c "select '    '||n.nspname||' ('||(select count(*) from pg_class c where c.relnamespace = n.oid and c.relkind in ('r','p'))||' ตาราง)' from pg_namespace n where nspname !~ '^pg_' and nspname not in ('public','archive','information_schema') order by 1"
echo "  FK ของ DR ที่ชี้ auth.users (แถวที่ชี้ผู้ใช้ที่ Main ไม่มี = รวมไม่ผ่าน):"
ro $DR -c "select format('select %L||count(%I)||'' แถว'' from %I.%I;', '    '||r.relname||'.'||a.attname||' = ', a.attname, n.nspname, r.relname) from pg_constraint c join pg_class r on r.oid = c.conrelid join pg_namespace n on n.oid = r.relnamespace join pg_attribute a on a.attrelid = r.oid and a.attnum = c.conkey[1] where c.contype = 'f' and c.confrelid = 'auth.users'::regclass and n.nspname in ('public','archive') and r.relname not in ('profiles','notifications')" > "$W/fk.sql"
ro $DR -f "$W/fk.sql"
echo "  ฟังก์ชัน DR ที่อ้าง profiles/notifications (หลังรวม = ของ Main):"
ro $DR -c "select '    '||p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.prosrc ~* '\m(profiles|notifications)\M' order by 1"
echo "  งานตั้งเวลาที่ยังวิ่งในฐาน $DR (ต้องย้ายหลังรวม):"
ro postgres -c "select '    '||coalesce(jobname, jobid::text)||' · '||schedule||' · active='||active from cron.job where database = '$DR' order by 1" 2>/dev/null || echo "    (อ่าน cron.job ในฐาน postgres ไม่ได้)"
[ "$CLASH" = 0 ] || stop "มีของชนที่ยังไม่ได้ตัดสิน (บรรทัด ❌) — ยังไม่ได้แตะฐาน"
if [ "$ACTION" = check ]; then log "DONE (check) — ไม่มีของชนที่ค้างตัดสิน"; exit 0; fi

# ── ค่าที่คาด (ตัดของที่ไม่ยก · เปลี่ยนชื่อฟังก์ชัน) ──
SEDR=""; for f in $RENAME_FUNCS; do SEDR="$SEDR;s/public\.$f\(/public.${f}_dr(/g"; done; SEDR="${SEDR#;}"
awk -F'\t' 'FNR==NR || FILENAME ~ /skip_funcs/ { skip[$0]=1; next } !($3 in skip)' "$W/skip_tables.txt" "$W/skip_funcs.txt" "$W/dr_fp.tsv" \
  | sed -E "$SEDR" > "$W/dr_expected.raw"
# ลายนิ้วมือของฟังก์ชันที่เปลี่ยนชื่อ คิดจากนิยามเดิม ⇒ คิดใหม่จากนิยามที่เปลี่ยนชื่อแล้ว
D="pg_get_functiondef(p.oid)"; N="n.nspname||'.'||p.proname||'('||pg_get_function_identity_arguments(p.oid)||')'"; M="false"
for f in $RENAME_FUNCS; do D="replace($D, 'public.$f(', 'public.${f}_dr(')"; N="replace($N, 'public.$f(', 'public.${f}_dr(')"; M="$M or pg_get_functiondef(p.oid) like '%public.$f(%'"; done
ro $DR -c "select 'fn', $N, pg_get_userbyid(p.proowner)||'|'||md5(regexp_replace($D, '\s+', ' ', 'g')) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname in ('public','archive') and p.prokind in ('f','p') and ($M)" > "$W/renamed.tsv"
awk -F'\t' -v OFS='\t' 'FILENAME ~ /renamed/ { v[$2]=$3; next } $1=="fn" && ($2 in v) { $4=v[$2] } { print }' "$W/renamed.tsv" "$W/dr_expected.raw" > "$W/dr_expected.tsv"

log "5. นับแถว + checksum ฝั่ง DR"
ro $DR -c "select format('select %L, count(*), md5(coalesce(string_agg(h, %L order by h), %L)) from (select md5(x::text) h from %I.%I x) s;', n.nspname||'.'||c.relname, '', '', n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind in ('r','p') and n.nspname in ('public','archive') and n.nspname||'.'||c.relname <> all (string_to_array('$SKIP_TABLES $MERGE_TABLE', ' ')) order by 1" > "$W/data.q"
{ echo "$IN_SNAP"; cat "$W/data.q"
  echo "select 'audit_log#cols', count(*), md5(coalesce(string_agg(h, '' order by h), '')) from (select md5(row(id, table_name, row_pk, action, actor, actor_uid, changed_fields, old_data, new_data, changed_at)::text) h from public.audit_log) s;"; } > "$W/data.sql"
ro $DR -f "$W/data.sql" > "$W/dr_data.tsv"
log "   $(wc -l < "$W/dr_data.tsv") ตาราง"

log "6. คัดลอก DR (snapshot เดียวกัน)"
EXC=(); for t in $SKIP_TABLES $MERGE_TABLE; do EXC+=(--exclude-table="$t"); done
PGOPTIONS="$RO" pg_dump -d "$DR" --snapshot="$SNAP" -Fc -n public -n archive "${EXC[@]}" -f "$W/dr.dump"
PGOPTIONS="$RO" pg_dump -d "$DR" --snapshot="$SNAP" -Fc --data-only -t public.audit_log -f "$W/audit.dump"
echo "commit;" >&"${HOLD[1]}"; exec {HOLD[1]}>&-; wait "$HOLD_PID" 2>/dev/null || true; HOLD_PID=""
ls -l "$W"/*.dump | awk '{print "   " $NF " " $5 " bytes"}'
# สารบัญ: ตัด schema (มีแล้ว) · สิทธิ์ตั้งต้นของตารางใหม่ (ใช้ของ Main) · ฟังก์ชันที่ไม่ยก
pg_restore -l "$W/dr.dump" | nocr > "$W/toc.full"
sed -E 's/\(.*//; s/^public\.//' "$W/skip_funcs.txt" | sort -u > "$W/skip_fn_names.txt"
awk 'FILENAME ~ /skip_fn_names/ { f[$1]=1; next }
  /^;/ { print; next }
  / SCHEMA - (public|archive) / || / (ACL|COMMENT) - SCHEMA / || / DEFAULT ACL / { next }
  { for (k in f) if (index($0, " FUNCTION public " k "(") || index($0, " ACL public FUNCTION " k "(") || index($0, " COMMENT public FUNCTION " k "(")) next; print }' "$W/skip_fn_names.txt" "$W/toc.full" > "$W/toc"
log "   สารบัญ $(grep -vc '^;' "$W/toc.full") → $(grep -vc '^;' "$W/toc") รายการ"

log "7. รวมเข้า $ESM (ทรานแซกชันเดียว · $ACTION)"
part() { pg_restore -L "$W/toc" --section="$1" -f - "$W/dr.dump" | nocr; }
rm -f "$W/psql.rc" "$W/psql.out"; END=rollback; [ "$ACTION" = merge ] && END=commit
{
  cat <<SQL
\set ON_ERROR_STOP on
\set VERBOSITY terse
set client_min_messages = notice;
begin;
set local lock_timeout = '20s'; set local statement_timeout = 0; set local idle_in_transaction_session_timeout = 0;
do \$\$ begin if current_database() <> '$ESM' then raise exception 'ต่อผิดฐาน: %', current_database(); end if; end \$\$;
-- สร้างของด้วย role ชั่วคราว ⇒ "สิทธิ์ตั้งต้นของตารางใหม่" ในฐาน Main ไม่แถมสิทธิ์ให้ตารางของ DR (เจ้าของจริงตั้งตามเดิมในไฟล์ dump)
create role esm_merge_tmp superuser;
set role esm_merge_tmp;
create temp table _dr_audit (like public.audit_log);
SQL
  cat "$W/ext_create.sql"
  part pre-data | sed -E "$SEDR"
  part data
  pg_restore -f - "$W/audit.dump" | nocr | sed -E 's/^COPY public\.audit_log \(/COPY pg_temp._dr_audit (/'
  part post-data | sed -E "$SEDR"
  echo "set client_min_messages = notice;"
  sed -e '/^-- @FINGERPRINT@/{r 12a_fingerprint.sql' -e 'd}' 12b_merge_finish.sql
  cat <<SQL
reset role;
reassign owned by esm_merge_tmp to current_user;
drop owned by esm_merge_tmp;
drop role esm_merge_tmp;
$END;
\echo END=$END
SQL
} > >(rc=0; psql -X -q -o /dev/null -d "$ESM" > "$W/psql.out" 2> >(tee "$W/psql.err" >&2) || rc=$?; echo "$rc" > "$W/psql.rc") || true
for _ in $(seq 1 7200); do [ -s "$W/psql.rc" ] && break; sleep 0.5; done
[ "$(cat "$W/psql.rc" 2>/dev/null)" = 0 ] && grep -q "END=$END" "$W/psql.out" || stop "รวมไม่ผ่าน — ฐาน $ESM ถูกคืนเป็นเหมือนเดิมทั้งหมด (ดูบรรทัด ERROR ข้างบน)"

log "8. ตรวจหลังจบ"
HAS=$(ro $ESM -c "select to_regclass('archive.dr_merge_log') is not null")
if [ "$ACTION" = merge ]; then
  [ "$HAS" = t ] || stop "บันทึกแล้วแต่ไม่พบทะเบียนการรวม"
  psql -X -q -d "$ESM" -c "analyze" && log "   analyze แล้ว"
else
  [ "$HAS" = f ] || stop "ซ้อมแล้วแต่ของยังค้างในฐาน"
  ro $ESM -f "$W/fp.sql" | awk -F'\t' '$1!="seq_value"' | LC_ALL=C sort > "$W/after.s"; awk -F'\t' '$1!="seq_value"' "$W/main_fp.tsv" | LC_ALL=C sort > "$W/before.s"
  cmp -s "$W/after.s" "$W/before.s" && log "   ฐาน $ESM เหมือนก่อนซ้อมทุกรายการ" || stop "โครงสร้าง $ESM ต่างจากก่อนซ้อม"
fi
log "DONE ($ACTION)"