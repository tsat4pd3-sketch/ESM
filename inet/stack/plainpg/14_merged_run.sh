#!/bin/bash
# Job 13 — เตรียมฐานรวม thai_summit_esm ให้รับงานฝั่ง DR (23/12/2026)
# เรียกโดย inet/stack/openshift/db-setup-job/13-merged-services.yaml · ไฟล์ทั้งหมดอยู่ /sql (initContainer ดึง + เช็ค sha256 แล้ว)
# ACTION: apply (รันซ้ำได้) | rollback · 📄 docs/modules/inet-migration.md §16
set -euo pipefail
case "${PGHOST:-}" in ""|*supabase.co*|*supabase.com*) echo "STOP: PGHOST ว่าง/ชี้ Supabase เดิม"; exit 1;; esac
export PGPORT="${PGPORT:-5002}" PGCONNECT_TIMEOUT=15 PGAPPNAME=esm-merged-services
run() { echo "──── $2 ($1)"; psql -X -v ON_ERROR_STOP=1 -d "$1" -f "/sql/$2"; }

case "${ACTION:-}" in
  apply)
    run thai_summit_esm 14_cron_merged_check.sql     # ด่าน: ฐานรวมแล้ว + ของที่ cron เรียกมีครบ (อ่านอย่างเดียว)
    run thai_summit_esm 15_storage_dr_merged.sql     # bucket DR 6 + policy 20 (ไม่แตะ policy Main/กรุ๊ป)
    run postgres        14_cron_merged.sql           # ย้าย cron ts2-* SQL เข้าฐานรวม
    ;;
  rollback)
    run postgres        14_cron_merged.rollback.sql
    run thai_summit_esm 15_storage_dr_merged.rollback.sql
    ;;
  *) echo "ACTION ต้องเป็น apply หรือ rollback"; exit 1 ;;
esac
echo "DONE ($ACTION)"
