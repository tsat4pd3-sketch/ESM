#!/usr/bin/env bash
# ══ ตัวรันใน Job บน INET: ด่านเวลา → ทดสอบเชื่อมต่อ → dump (อ่านอย่างเดียว) → สรุปผล ══
# ใช้กับ inet/10_dump_source.sh ตัวเดิม (ConfigMap สร้างจากไฟล์ในรีโปด้วย gen.mjs — ไม่มีสำเนาสคริปต์ที่สอง)
# 🔴 ห้ามพิมพ์ connection string ลง log (มีรหัสผ่าน)
set -euo pipefail
cd "$(dirname "$0")"

# ── 1. ด่านเวลา: ห้าม dump ช่วงทำงาน (ฐานเดิมเครื่องเล็ก หน้างานจะช้า) ──
now=$(TZ=Asia/Bangkok date +%H%M); dow=$(TZ=Asia/Bangkok date +%u)
if [ "${FORCE_DAYTIME:-}" != "yes" ] && [ "$dow" -le 6 ] && [ "$now" -ge 0800 ] && [ "$now" -lt 1730 ]; then
  echo "❌ ตอนนี้ $(TZ=Asia/Bangkok date '+%H:%M') น. — อยู่ในเวลาทำงาน 08:00–17:30 · หยุด ไม่ได้แตะฐานเดิม"
  echo "   ให้ลบ Job นี้แล้ว Import YAML ใหม่หลัง 17:30"
  exit 1
fi

# ── 2. ต้องกรอก connection string ใน Secret แล้ว ──
for v in SRC_MAIN_URL SRC_DR_URL; do
  val="${!v:-}"
  case "$val" in ""|*ใส่ค่า*|*YOUR-PASSWORD*) echo "❌ ยังไม่ได้กรอก $v ใน Secret esm-dump-source (Workloads → Secrets)"; exit 1;; esac
  case "$val" in *:6543/*) echo "❌ $v ใช้พอร์ต 6543 (transaction pooler) — ต้องเป็น 5432 (Session pooler)"; exit 1;; esac
done

# ── 3. ทดสอบเชื่อมต่อ (อ่านอย่างเดียว) ──
export PGCONNECT_TIMEOUT=15
for v in SRC_MAIN_URL SRC_DR_URL; do
  tag=${v#SRC_}; tag=${tag%_URL}
  if out=$(PGOPTIONS='-c default_transaction_read_only=on' psql -X -At "${!v}" -c "select current_setting('server_version') || ' · ' || pg_size_pretty(pg_database_size(current_database()))" 2>&1); then
    echo "✅ ต่อฐาน $tag ได้ — PostgreSQL $out"
  else
    echo "❌ ต่อฐาน $tag ไม่ได้: $(echo "$out" | sed -E 's#postgres(ql)?://[^ ]*#<ซ่อน>#g' | head -3)"
    echo "   ถ้าเป็น timeout/refused = firewall ของโซนนี้ไม่เปิดออกพอร์ต 5432 → ใช้ทาง A (ให้ INET dump ในรั้ว)"
    echo "   ถ้าเป็น password authentication failed = รหัสใน Secret ผิด"
    exit 1
  fi
done

# ── 4. dump ──
export OUT="/work/$(TZ=Asia/Bangkok date +%Y%m%d-%H%M)"
echo "▶ เริ่ม dump → $OUT"
bash ./10_dump_source.sh

# ── 5. สรุปผล (ไว้แคปส่ง) ──
echo
echo "════ สรุป ════"
for t in main dr; do
  n=$(wc -l < "$OUT/${t}_counts.tsv"); rows=$(awk -F'\t' '$1 !~ /#/ {s+=$2} END{print s+0}' "$OUT/${t}_counts.tsv")
  echo "  $t: $n ตาราง · $rows แถว · ไฟล์ $(du -h "$OUT/$t.dump" | cut -f1)"
done
echo "  ผู้ใช้ login: $(awk -F'\t' '$1=="auth.users#cols"{print $2}' "$OUT/main_counts.tsv") คน"
echo "  ไฟล์ทั้งหมด: $(du -sh "$OUT" | cut -f1) ที่ $OUT (ดิสก์ esm-dump-work)"
echo "✅ เสร็จ — ฐานเดิมไม่ถูกเขียน · ข้อมูลทั้งโรงงานอยู่บนดิสก์นี้ ลบเมื่อย้ายเสร็จ"
