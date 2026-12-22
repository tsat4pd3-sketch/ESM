#!/bin/bash
# ล้างข้อมูล TSAT4 บนฐาน INET (thai_summit_esm) ให้เป็นโปรแกรมเปล่า — เรียกโดย Job 11 (db-setup-job/11-blank-tsat4.yaml)
# ไฟล์อยู่ /sql (initContainer ดึง + เช็ค sha256 แล้ว) · 📄 10_blank_plant.sql · docs/modules/inet-migration.md §14
# ACTION: check = ซ้อม (ล้างในทรานแซกชัน ตรวจ แล้วคืนทั้งหมด) · wipe = ซ้อมก่อน แล้วล้างจริง (ย้อนไม่ได้)
# CONFIRM ต้องเป็น CLEAR_TSAT4_ON_INET ถึงจะ wipe ได้
set -euo pipefail
case "${PGHOST:-}" in ""|*supabase.co*|*supabase.com*) echo "STOP: PGHOST ว่าง/ชี้ Supabase เดิม"; exit 1;; esac
case "${ACTION:-}" in
  check) ;;
  wipe) [ "${CONFIRM:-}" = "CLEAR_TSAT4_ON_INET" ] || { echo "STOP: wipe ต้องใส่ CONFIRM=CLEAR_TSAT4_ON_INET"; exit 1; } ;;
  *) echo "STOP: ACTION ต้องเป็น check หรือ wipe"; exit 1 ;;
esac
export PGPORT="${PGPORT:-5002}" PGCONNECT_TIMEOUT=15 PGAPPNAME=esm-blank-tsat4
run() { echo "==== $1 @ thai_summit_esm ===="; psql -X -v ON_ERROR_STOP=1 -v confirm=CLEAR_TSAT4_ON_INET -v mode="$1" -d thai_summit_esm -f /sql/10_blank_plant.sql; }
run check
if [ "$ACTION" = "wipe" ]; then
  run apply
fi
echo "DONE ($ACTION)"
