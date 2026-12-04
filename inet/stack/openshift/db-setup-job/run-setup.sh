#!/usr/bin/env bash
# ══ ตัวรัน SQL ตั้งค่าฐาน INET จากในโปรเจค (แทนให้ INET รันเอง · 04/12/2026) ══
# STEP=roles   → 01_roles.sql (ทั้ง 2 ฐาน) + 02_realtime_* + 90_verify     (ครั้งแรก)
# STEP=storage → 03_storage_main/dr.sql + 90_verify   (หลัง esm-storage / esm-dr-storage ขึ้นแล้ว)
# STEP=verify  → 90_verify.sql ทั้ง 2 ฐาน (อ่านอย่างเดียว · รันกี่ครั้งก็ได้)
# 🔴 ห้ามพิมพ์รหัสผ่านลง log — ไม่ใช้ psql -a/-e · ขั้น roles ใช้ VERBOSITY=terse (ไม่โชว์บรรทัด SQL ที่มีรหัส)
# 🔴 ปลายทางห้ามเป็น Supabase เดิม
set -euo pipefail
die() { echo "❌ $*"; exit 1; }

STEP="${STEP:-verify}"
MAIN_DB="${DB_NAME_MAIN:-thai_summit_esm}"
DR_DB="${DB_NAME_DR:-thai_summit_2}"

for v in PGHOST PGUSER PGPASSWORD; do
  val="${!v:-}"
  case "$val" in ""|*ใส่ค่า*) die "ยังไม่ได้กรอก $v ใน Secret esm-db-admin (Workloads → Secrets)";; esac
done
case "$PGHOST" in *supabase.co*|*supabase.com*|*ewhdfqwfwofivojtsizn*|*eyhclzkifitbhbljgoav*)
  die "PGHOST ชี้ Supabase เดิม — หยุด ไม่ทำอะไรทั้งสิ้น";; esac
export PGPORT="${PGPORT:-5432}" PGCONNECT_TIMEOUT=15 PGAPPNAME=esm-db-setup

# ── 1. ทดสอบเชื่อมต่อทั้ง 2 ฐาน ──
for db in "$MAIN_DB" "$DR_DB"; do
  if out=$(psql -X -At -d "$db" -c "select current_setting('server_version') || ' · user ' || current_user || ' · superuser=' || (select rolsuper from pg_roles where rolname = current_user) || ' · wal_level=' || current_setting('wal_level')" 2>&1); then
    echo "✅ ต่อฐาน $db ได้ — PostgreSQL $out"
  else
    echo "❌ ต่อฐาน $db ไม่ได้: $(echo "$out" | head -3)"
    echo "   timeout/refused = container ยังต่อถึง $PGHOST:$PGPORT ไม่ได้ (แจ้ง INET เปิด pg_hba/firewall)"
    echo "   password authentication failed = รหัสใน Secret esm-db-admin ผิด"
    exit 1
  fi
done

run() { # run <ฐาน> <ไฟล์> [ป้าย]
  echo; echo "════ ${3:-$2} @ $1 ════"
  psql -X -v ON_ERROR_STOP=1 -v VERBOSITY=terse -d "$1" -f "$2"
}
verify() {
  run "$MAIN_DB" /sql/90_verify.sql "90_verify (Main)"
  run "$DR_DB" /sql/90_verify.sql "90_verify (DR)"
}

case "$STEP" in
  roles)
    su=$(psql -X -At -d "$MAIN_DB" -c "select rolsuper from pg_roles where rolname = current_user")
    [ "$su" = "t" ] || die "$PGUSER ไม่ใช่ superuser — 01_roles.sql ต้องใช้ superuser (ตั้ง BYPASSRLS/ย้ายเจ้าของ schema auth)"
    pw="${POSTGRES_PASSWORD:-}"
    [[ "$pw" =~ ^[A-Za-z0-9_-]{24,}$ ]] || die "POSTGRES_PASSWORD ใน Secret esm-stack ไม่ถูกแบบ (ต้องมาจาก gen-keys.mjs · ยาว ≥ 24)"
    sed "s/'ใส่ POSTGRES_PASSWORD จาก .env'/'${pw}'/" /sql/01_roles.sql > /tmp/01_roles.sql
    grep -q "ใส่ POSTGRES_PASSWORD" /tmp/01_roles.sql && die "แทนรหัสใน 01_roles.sql ไม่สำเร็จ"
    run "$MAIN_DB" /tmp/01_roles.sql "01_roles"
    run "$DR_DB" /tmp/01_roles.sql "01_roles"
    rm -f /tmp/01_roles.sql
    run "$MAIN_DB" /sql/02_realtime_main.sql "02_realtime_main"
    run "$DR_DB" /sql/02_realtime_dr.sql "02_realtime_dr"
    verify ;;
  storage)
    run "$MAIN_DB" /sql/03_storage_main.sql "03_storage_main"
    run "$DR_DB" /sql/03_storage_dr.sql "03_storage_dr"
    verify ;;
  verify) verify ;;
  *) die "STEP ต้องเป็น roles / storage / verify (ได้ \"$STEP\")" ;;
esac
echo; echo "🎉 STEP=$STEP เสร็จ — ไล่ดูผล 90_verify ข้างบน: ต้องไม่มี ❌ ในหมวด \"ต้องมี\""
