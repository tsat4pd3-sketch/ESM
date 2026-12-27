#!/bin/bash
# bucket/policy ฝั่ง Main ให้ตรง Supabase ปัจจุบัน (ฐานรวม) — เรียกโดย Job 18 (db-setup-job/18-storage-main.yaml) · 23/12/2026
# ไฟล์อยู่ /sql (initContainer ดึง + เช็ค sha256) · ตรรกะอยู่ 18_storage_main_sync.sql · 📄 docs/modules/inet-migration.md §18
# ACTION: check = ทำในทรานแซกชัน ตรวจ แล้วคืนทั้งหมด · apply = ซ้อมก่อน แล้วทำจริง (ต้อง CONFIRM=SYNC_MAIN_STORAGE)
# รันหลัง Job 16 + Job 12 merge · ก่อนย้ายรูป (storage-job/4-copy-from-git.yaml) · รันซ้ำได้
set -euo pipefail
case "${PGHOST:-}" in ""|*supabase.co*|*supabase.com*) echo "STOP: PGHOST ว่าง/ชี้ Supabase เดิม"; exit 1;; esac
case "${ACTION:-}" in
  check) ;;
  apply) [ "${CONFIRM:-}" = "SYNC_MAIN_STORAGE" ] || { echo "STOP: apply ต้องใส่ CONFIRM=SYNC_MAIN_STORAGE"; exit 1; } ;;
  *) echo "STOP: ACTION ต้องเป็น check หรือ apply"; exit 1 ;;
esac
export PGPORT="${PGPORT:-5002}" PGCONNECT_TIMEOUT=15 PGAPPNAME=esm-storage-main
S="${SQL_DIR:-/sql}"
one() { # $1 = commit | rollback
  echo "==== ${ACTION} ($1) @ thai_summit_esm ===="
  { echo "begin;"; cat "$S/18_storage_main_sync.sql"; echo "$1;"; } | psql -X -q -v ON_ERROR_STOP=1 -d thai_summit_esm -f -
}
one rollback
echo "🔎 ซ้อมผ่าน — คืนทั้งหมดแล้ว"
if [ "$ACTION" = "apply" ]; then
  one commit
  echo "✅ บันทึกแล้ว — ต่อไป: ย้ายรูป (esm-storage-copy) รันซ้ำ"
fi
echo "DONE ($ACTION)"
