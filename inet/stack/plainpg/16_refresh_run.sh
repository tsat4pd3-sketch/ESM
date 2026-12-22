#!/bin/bash
# ══ นำสำเนาใหม่จาก Supabase (dump-job · ดิสก์ esm-dump-work) กลับเข้าฐาน INET ทั้ง 2 ฐาน · 22/12/2026 ══
# เรียกโดย Job 16 (db-setup-job/16-refresh-from-dump.yaml) · สคริปต์อยู่ /sql (initContainer ดึง + เช็ค sha256) · dump อยู่ /work
# ACTION: check = ซ้อม (ทำครบทุกขั้นในทรานแซกชัน ตรวจ แล้วคืนทั้งหมด) · restore = ซ้อมก่อน แล้วทำจริง (CONFIRM=REFRESH_INET_FROM_DUMP)
# ต่อฐานละ 1 ทรานแซกชัน: ลบ public+archive → (Main) เติมบัญชีใหม่ → restore → นับแถวเทียบ dump → ใส่ trigger/policy คืน
#   → 02 realtime · 03 storage · 06 ตัด URL cloud · (Main) ล้าง token Telegram + คืนกุญแจ push ของ INET
# ล้มขั้นไหน = ฐานนั้นเหมือนเดิมทุกอย่าง · ฐาน Main ทำก่อน DR — DR ล้มหลัง Main ผ่าน = รัน Job ซ้ำได้ (Main ทำซ้ำได้ผลเดิม)
# หลังจบ: Job 12 (รวมฐาน) → Job 13 → build esm-web (group) → Job 8 (กรอก SUPER_EMAIL) → env hook → Restart rollout esm-rest
# 📄 docs/modules/inet-migration.md §17
set -euo pipefail
case "${PGHOST:-}" in ""|*supabase.co*|*supabase.com*) echo "STOP: PGHOST ว่าง/ชี้ Supabase เดิม"; exit 1;; esac
case "${ACTION:-}" in
  check) ;;
  restore) [ "${CONFIRM:-}" = "REFRESH_INET_FROM_DUMP" ] || { echo "STOP: restore ต้องใส่ CONFIRM=REFRESH_INET_FROM_DUMP"; exit 1; } ;;
  *) echo "STOP: ACTION ต้องเป็น check หรือ restore"; exit 1 ;;
esac
export PGPORT="${PGPORT:-5002}" PGCONNECT_TIMEOUT=15 PGAPPNAME=esm-refresh
S="${SQL_DIR:-/sql}"; WORK="${WORK_DIR:-/work}"   # เปลี่ยนได้เฉพาะตอนซ้อมในเครื่อง (inet/test/run-refresh-test.sh)
D="${DUMP_DIR:-}"
if [ -z "$D" ]; then D=$(ls -d "$WORK"/2*/ 2>/dev/null | sort | tail -1); D="${D%/}"; fi
[ -n "$D" ] || { echo "STOP: ไม่พบโฟลเดอร์ dump ใน $WORK — รัน Job esm-dump ก่อน"; exit 1; }
for f in main.dump dr.dump main_auth.dump main_counts.tsv dr_counts.tsv; do
  [ -s "$D/$f" ] || { echo "STOP: ไม่มี $D/$f — dump ไม่ครบ"; exit 1; }
done
echo "▶ ใช้ dump: $D"
W="$WORK/refresh"; rm -rf "$W"; mkdir -p "$W"

# บรรทัด GRANT/REVOKE/DEFAULT PRIVILEGES ที่อ้าง role ที่ INET ไม่มี (role ภายในของ Supabase) = ตัดทิ้ง + นับ
filter_acl() { # $1=ไฟล์ role ที่มี  $2=เข้า  $3=ออก
  awk -v RF="$1" '
    BEGIN { while ((getline r < RF) > 0) ok[r] = 1; ok["PUBLIC"] = 1 }
    function strip(s) { gsub(/^"|"$/, "", s); return s }
    function allok(list,   a, n, i) { n = split(list, a, /, /); for (i = 1; i <= n; i++) if (!(strip(a[i]) in ok)) { miss[strip(a[i])]++; return 0 } return 1 }
    /^ALTER DEFAULT PRIVILEGES FOR ROLE / { r = $6; if (!(strip(r) in ok)) { miss[strip(r)]++; drop++; next } }
    /^(GRANT|REVOKE|ALTER DEFAULT PRIVILEGES) .* (TO|FROM) .*;$/ {
      s = $0; sub(/ WITH GRANT OPTION;$/, ";", s); sub(/;$/, "", s)
      if (match(s, / (TO|FROM) [^ ]+(, [^ ]+)*$/)) { list = substr(s, RSTART + 1); sub(/^(TO|FROM) /, "", list); if (!allok(list)) { drop++; next } }
    }
    { print }
    END { for (m in miss) printf "   ตัดสิทธิ์ที่อ้าง role %s (INET ไม่มี) %d บรรทัด\n", m, miss[m] > "/dev/stderr"; printf "   ตัดรวม %d บรรทัด\n", drop + 0 > "/dev/stderr" }
  ' "$2" > "$3"
}

# แถวที่ dump นับไว้ → คำสั่งตรวจหลัง restore (ตารางใน public/archive ทุกตัว · ตัวที่มี # / auth = ตัวตรวจพิเศษ ข้าม)
expect_sql() { # $1=tsv
  echo "create temp table _rf_expect (t text, n bigint) on commit drop;"
  awk -F'\t' '$1 !~ /#/ && $1 !~ /^auth\./ && $1 != "" { gsub(/\047/, "\047\047", $1); printf "insert into _rf_expect values (\047%s\047, %s);\n", $1, $2 }' "$1"
  cat <<'SQL'
do $$
declare r record; n bigint; bad text[] := '{}';
begin
  for r in select * from _rf_expect loop
    if to_regclass(r.t) is null then bad := bad || (r.t || ' ไม่มี'); continue; end if;
    execute format('select count(*) from %s', to_regclass(r.t)) into n;
    if n <> r.n then bad := bad || format('%s ได้ %s ต้อง %s', r.t, n, r.n); end if;
  end loop;
  if cardinality(bad) > 0 then raise exception 'นับแถวไม่ตรงกับ dump % ตาราง: %', cardinality(bad), array_to_string(bad[1:20], ' · '); end if;
  raise notice '✅ นับแถวตรงกับ dump ครบ % ตาราง', (select count(*) from _rf_expect);
end $$;
SQL
}

# auth ของ Main: ตัดเฉพาะบล็อก COPY ของ users/identities → ตารางพักทุกคอลัมน์ text
auth_stage_sql() { # $1=main_auth.dump
  pg_restore -f "$W/auth_raw.sql" "$1"
  awk '
    /^COPY auth\.(users|identities) \(/ {
      t = ($2 == "auth.users") ? "_rf_au" : "_rf_ai"
      cols = $0; sub(/^COPY [^ ]+ \(/, "", cols); sub(/\) FROM stdin;$/, "", cols)
      n = split(cols, a, /, /); def = ""
      for (i = 1; i <= n; i++) def = def (i > 1 ? ", " : "") a[i] " text"
      printf "create temp table %s (%s) on commit drop;\n", t, def
      printf "COPY %s (%s) FROM stdin;\n", t, cols; inb = 1; seen[t] = 1; next
    }
    inb { print; if ($0 == "\\.") inb = 0; next }
    END { if (!("_rf_au" in seen)) print "do $$ begin raise exception \047ไม่พบข้อมูล auth.users ใน main_auth.dump\047; end $$;"
          if (!("_rf_ai" in seen)) print "create temp table _rf_ai (id text, user_id text) on commit drop;" }
  ' "$W/auth_raw.sql" > "$W/auth_stage.sql"
}

strip_tx() { sed -E '/^[[:space:]]*(begin|commit);[[:space:]]*$/Id' "$1"; }

one() { # $1=ฐาน  $2=main|dr  $3=check|apply
  local db="$1" tag="$2" mode="$3" f="$W/$1.sql"
  echo; echo "════ $db ← $tag.dump · $mode ════"
  psql -X -At -d "$db" -c "select rolname from pg_roles" > "$W/roles.txt"
  pg_restore -l "$D/$tag.dump" | grep -vE '; [0-9]+ [0-9]+ SCHEMA - (public|archive) ' > "$W/$tag.list"
  pg_restore -L "$W/$tag.list" --no-owner -f "$W/$tag.raw.sql" "$D/$tag.dump"
  filter_acl "$W/roles.txt" "$W/$tag.raw.sql" "$W/$tag.sql"
  {
    echo '\set ON_ERROR_STOP on'
    echo 'begin;'
    echo "\\i $S/16_refresh_pre.sql"
    if [ "$tag" = main ]; then echo "\\i $W/auth_stage.sql"; echo "\\i $S/16_refresh_auth.sql"; fi
    echo "\\i $W/$tag.sql"
    expect_sql "$D/${tag}_counts.tsv"
    echo "\\i $S/16_refresh_post.sql"
    if [ "$tag" = main ]; then
      strip_tx "$S/02_realtime_main.sql"; strip_tx "$S/03_storage_main.sql"
    else
      strip_tx "$S/02_realtime_dr.sql"; strip_tx "$S/03_storage_dr.sql"
    fi
    strip_tx "$S/06_cut_cloud_http.sql"
    [ "$tag" = main ] && strip_tx "$S/20261210f_grp_no_telegram_main.sql"
    if [ "$mode" = apply ]; then echo 'commit;'; echo "\\echo '✅ $db: บันทึกแล้ว'"; else echo 'rollback;'; echo "\\echo '🔎 $db: ซ้อมผ่าน — คืนทั้งหมดแล้ว'"; fi
  } > "$f"
  psql -X -q -v ON_ERROR_STOP=1 -d "$db" -f "$f"
}

auth_stage_sql "$D/main_auth.dump"
one thai_summit_esm main check
one thai_summit_2 dr check
if [ "$ACTION" = restore ]; then
  one thai_summit_esm main apply
  one thai_summit_2 dr apply
  echo; echo "ต่อไป: Job 12 (รวมฐาน ACTION=check → rehearse → merge) → Job 13 → build esm-web (group) → Job 8 (กรอก SUPER_EMAIL) → env hook → Restart rollout esm-rest"
fi
rm -rf "$W"
echo "DONE ($ACTION)"
