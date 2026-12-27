#!/bin/sh
# ตรวจว่า S3 ของ INET ใช้ได้ (Secret esm-s3) — เขียน/อ่าน/ลบไฟล์ทดสอบ 1 ไฟล์ · ไม่พิมพ์รหัสออก log
# รันโดย inet/stack/openshift/storage-job/s3-check.yaml · ต้องจบด้วย S3 OK · docs/modules/inet-migration.md §15
for K in S3_ENDPOINT S3_ACCESS_KEY S3_SECRET_KEY S3_BUCKET; do
  eval "V=\$$K"
  C=$(printf %s "$V" | tr -d ' \r\n\t')
  if [ -z "$C" ]; then echo "MISSING key in Secret esm-s3: $K"; exit 1; fi
  if [ "$C" != "$V" ]; then echo "NOTE: $K has extra space or newline"; fi
  eval "$K=\$C"
  echo "$K ok (length ${#C})"
done
E="${S3_ENDPOINT%/}"
U="$E/$S3_BUCKET/esm/check.txt"
echo "target: $U"
echo "esm test" > /tmp/up.txt
call() { O=$1; shift; curl -sS -m 20 -o "$O" -w "%{http_code}" --aws-sigv4 "aws:amz:us-east-1:s3" --user "$S3_ACCESS_KEY:$S3_SECRET_KEY" "$@"; }
P=$(call /tmp/put.txt -T /tmp/up.txt "$U")
echo "put=$P"
if [ "$P" != 200 ]; then head -c 600 /tmp/put.txt 2>/dev/null; echo; echo "S3 NOT READY (upload)"; exit 1; fi
G=$(call /tmp/get.txt "$U")
N=$(curl -sS -m 20 -o /tmp/anon.txt -w "%{http_code}" "$U")
D=$(call /tmp/del.txt -X DELETE "$U")
echo "get=$G anonymous=$N delete=$D"
if ! cmp -s /tmp/up.txt /tmp/get.txt; then echo "S3 NOT READY (file differs)"; exit 1; fi
if [ "$N" = 200 ]; then echo "S3 NOT READY (bucket is public)"; exit 1; fi
echo "S3 OK"
