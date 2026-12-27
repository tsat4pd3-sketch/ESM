#!/bin/bash
# รันชุดไฟล์ระบบกรุ๊ป (inet/migrations/group/) ที่ฐานรวม INET thai_summit_esm — ฐานเดียว (DR รวมเข้ามาแล้ว 22/12/2026)
# เรียกโดย Job 8 (inet/stack/openshift/db-setup-job/8-group-plant-scope.yaml) · ไฟล์ทั้งหมดอยู่ /sql (initContainer ดึง + เช็ค sha256 แล้ว)
# ACTION: apply (รันซ้ำได้) | rollback · SUPER_EMAIL = ลงชื่อ super user คนแรกท้าย apply (ว่าง = ข้าม · กรอกตอน Create ห้าม commit)
# 📄 docs/modules/group-platform.md §ฐานเดียว · inet/migrations/group/README.md
set -euo pipefail
case "${PGHOST:-}" in ""|*supabase.co*|*supabase.com*) echo "STOP: PGHOST ว่าง/ชี้ Supabase เดิม"; exit 1;; esac
export PGPORT="${PGPORT:-5002}" PGCONNECT_TIMEOUT=15 PGAPPNAME=esm-grp-plant-scope
DB=thai_summit_esm
run() { echo "──── $1"; psql -X -v ON_ERROR_STOP=1 -x -d "$DB" -f "/sql/$1"; }

[ "$(psql -X -At -d "$DB" -c "select to_regclass('archive.dr_merge_log') is not null")" = t ] \
  || { echo "STOP: ฐาน $DB ยังไม่ได้รวม DR (ไม่มี archive.dr_merge_log) — รัน Job 12 merge ก่อน"; exit 1; }

case "${ACTION:-}" in
  apply)
    run 20261223a_dr_close_anon_merged.sql      # ขั้น A (แทน Job 4)
    run 20261208a_grp_core_both.sql
    run 20261208b_grp_claims_main.sql
    run 20261208c_grp_plant_scope_both.sql
    run 20261209a_grp_definer_both.sql
    run 20261210a_grp_system_jobs_both.sql
    run 20261210b_grp_notify_main.sql
    run 20261210c_grp_plant_unique_both.sql
    run 20261210d_grp_service_plant_both.sql
    run 20261210e_grp_storage_plant_both.sql
    run 20261210f_grp_no_telegram_main.sql
    run 20261210g_grp_plant_pkey_both.sql
    run 20261211a_grp_org_tree_scope_main.sql
    run 20261212a_grp_site_admin_both.sql
    run 20261212b_grp_site_admin_main.sql
    run 20261213a_grp_site_perms_main.sql
    run 20261214a_grp_site_config_both.sql
    run 20261215a_grp_site_docs_main.sql
    run 20261216a_grp_site_modules_main.sql
    run 20261217a_grp_calendar_fallback_main.sql
    run 20261218a_grp_template_admin_both.sql
    run 20261219a_grp_site_doc_code_main.sql
    run 20261220a_grp_overview_main.sql
    run 20261221a_grp_org_upper_seed_main.sql
    run 20261222a_grp_cost_centers_seed_main.sql
    run 20261224a_grp_user_access_main.sql       # 4 แกน: Authorization รวมที่ grp.user_access
    run 20261224b_grp_user_import_docs_main.sql  # /doc-forms ของนำเข้าบัญชีผู้ใช้ CSV
    run 20261225a_grp_org_upper_manage_main.sql  # super user เห็น/จัดการผังชั้นบน (ต้องหลัง 11a + 12b)
    if [ -n "${SUPER_EMAIL:-}" ]; then
      echo "──── super user คนแรก"
      echo "select grp.super_seed(:'email', 'Job 8 วันเปิดนำร่อง') as profile_id; select count(*) as super_users_total from grp.super_users;" \
        | psql -X -v ON_ERROR_STOP=1 -v email="$SUPER_EMAIL" -d "$DB"
    fi ;;
  rollback)
    # 🔴 ถอด env hook ออกจาก esm-auth + GRP_* ออกจาก esm-functions "ก่อน" · 10f ไม่มีไฟล์ย้อนโดยตั้งใจ (token Telegram ไม่คืน)
    run 20261225_grp_org_upper_manage.rollback_main.sql
    run 20261224_grp_user_import_docs.rollback_main.sql
    run 20261224_grp_user_access.rollback_main.sql
    run 20261222_grp_cost_centers_seed.rollback_main.sql
    run 20261221_grp_org_upper_seed.rollback_main.sql
    run 20261220_grp_overview.rollback_main.sql
    run 20261219_grp_site_doc_code.rollback_main.sql
    run 20261218_grp_template_admin.rollback_both.sql
    run 20261217_grp_calendar_fallback.rollback_main.sql
    run 20261216_grp_site_modules.rollback_main.sql
    run 20261215_grp_site_docs.rollback_main.sql
    run 20261214_grp_site_config.rollback_both.sql
    run 20261213_grp_site_perms.rollback_main.sql
    run 20261212_grp_site_admin.rollback_both.sql
    run 20261211_grp_org_tree_scope.rollback_main.sql
    run 20261210_grp_storage_plant.rollback_both.sql
    run 20261210_grp_plant_pkey.rollback_both.sql
    run 20261210_grp_service_plant.rollback_both.sql
    run 20261210_grp_plant_unique.rollback_both.sql
    run 20261210_grp_notify.rollback_main.sql
    run 20261210_grp_system_jobs.rollback_both.sql
    run 20261209_grp_definer.rollback_both.sql
    run 20261208_grp_plant_scope.rollback_both.sql
    run 20261223_dr_close_anon_merged.rollback.sql ;;
  *) echo "STOP: ACTION ต้องเป็น apply หรือ rollback"; exit 1 ;;
esac
echo "DONE ($ACTION)"
