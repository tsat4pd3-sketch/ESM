#!/bin/sh
# ดึงไฟล์ตามรายการ sha256 แล้วตรวจทุกไฟล์ — ใช้ใน initContainer (image curlimages/curl · busybox sh) · 23/12/2026
# ทำไมต้องมีไฟล์นี้: หน้า INET ปฏิเสธ YAML ที่มี command substitution / pipe / while-read / สคริปต์ยาว
#   ⇒ ตรรกะวนรายการย้ายมาไว้ที่นี่ · YAML แค่ดึง 2 ไฟล์ (ตัวนี้ + รายการ) + เช็ค sha ตรึงไว้ แล้วเรียก sh ไฟล์นี้
# ใช้: cd /sql && REF=<commit> sh fetch_verified.sh <ไฟล์รายการ>
#   รายการ = บรรทัด "<sha256>  <path ในรีโป>" · บรรทัดขึ้นต้น # = คอมเมนต์ · ไฟล์ลงชื่อ basename ใน cwd
# ไฟล์ไหน sha ไม่ตรง = exit ≠ 0 ⇒ pod หลักไม่เริ่ม (ยังไม่แตะฐาน)
set -eu
[ -n "${REF:-}" ] || { echo "STOP: REF ว่าง"; exit 1; }
[ -f "${1:-}" ] || { echo "STOP: ไม่พบไฟล์รายการ ${1:-}"; exit 1; }
B="https://raw.githubusercontent.com/tsat4pd3-sketch/ESM/$REF"
: > /tmp/sums.all
grep -v '^#' "$1" | while read -r h p; do
  [ -n "${p:-}" ] || continue
  f=$(basename "$p")
  curl -fsSL "$B/$p" -o "$f"
  echo "$h  $f" >> /tmp/sums.all
done
sha256sum -c /tmp/sums.all
echo "fetch OK: $(wc -l < /tmp/sums.all) ไฟล์"
