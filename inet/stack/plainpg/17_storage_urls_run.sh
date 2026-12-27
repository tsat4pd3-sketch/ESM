#!/bin/bash
# เปลี่ยนลิงก์รูปในฐาน INET จาก Supabase → INET — เรียกโดย Job 17 (storage-job/17-storage-urls.yaml) · 22/12/2026
# ไฟล์อยู่ /sql (initContainer ดึง + เช็ค sha256) · ตรรกะอยู่ 17_storage_urls.sql · 📄 docs/modules/inet-migration.md §18
# ACTION: check = แก้ในทรานแซกชัน นับ แล้วคืนทั้งหมด · apply = ซ้อมก่อน แล้วทำจริง (ต้อง CONFIRM=REWRITE_STORAGE_URLS)
# PUBLIC_URL = ลิงก์ gateway หลักของ INET (ConfigMap esm-stack-config) · รันหลัง Job 12 merge · รันซ้ำได้
set -euo pipefail
case "${PGHOST:-}" in ""|*supabase.co*|*supabase.com*) echo "STOP: PGHOST ว่าง/ชี้ Supabase เดิม"; exit 1;; esac
case "${ACTION:-}" in
  check) ;;
  apply) [ "${CONFIRM:-}" = "REWRITE_STORAGE_URLS" ] || { echo "STOP: apply ต้องใส่ CONFIRM=REWRITE_STORAGE_URLS"; exit 1; } ;;
  *) echo "STOP: ACTION ต้องเป็น check หรือ apply"; exit 1 ;;
esac
PUB="${PUBLIC_URL:-}"; PUB="${PUB%/}"
case "$PUB" in https://*) ;; *) echo "STOP: PUBLIC_URL ต้องขึ้นต้น https:// (ได้ \"$PUB\")"; exit 1;; esac
export PGPORT="${PGPORT:-5002}" PGCONNECT_TIMEOUT=15 PGAPPNAME=esm-storage-urls
S="${SQL_DIR:-/sql}"
one() { # $1 = commit | rollback
  echo "==== ${ACTION} ($1) @ thai_summit_esm → $PUB ===="
  { echo "begin;"; echo "select set_config('esm.pub', :'pub', true) is not null as ok \\gset"; cat "$S/17_storage_urls.sql"; echo "$1;"; } \
    | psql -X -q -v ON_ERROR_STOP=1 -v pub="$PUB" -d thai_summit_esm -f -
}
one rollback
echo "🔎 ซ้อมผ่าน — คืนทั้งหมดแล้ว"
if [ "$ACTION" = "apply" ]; then
  one commit
  echo "✅ เปลี่ยนลิงก์แล้ว — Restart rollout esm-rest ไม่จำเป็น (ไม่เปลี่ยนโครงตาราง)"
fi
echo "DONE ($ACTION)"
