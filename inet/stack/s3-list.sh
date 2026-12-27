#!/bin/sh
# ถามว่า key ชุดนี้เห็น bucket ชื่ออะไรบ้าง (Secret esm-s3) — พิมพ์แค่ชื่อ bucket · ไม่พิมพ์รหัส/เจ้าของ
# ใช้เมื่อ s3-check.sh ตอบ NoSuchBucket · docs/modules/inet-migration.md §15
for K in S3_ENDPOINT S3_ACCESS_KEY S3_SECRET_KEY S3_BUCKET; do
  eval "V=\$$K"
  C=$(printf %s "$V" | tr -d ' \r\n\t')
  if [ -z "$C" ]; then echo "MISSING key in Secret esm-s3: $K"; exit 1; fi
  eval "$K=\$C"
done
E="${S3_ENDPOINT%/}"
echo "endpoint: $E · bucket ใน Secret: $S3_BUCKET"
for R in us-east-1 default th; do
  H=$(curl -sS -m 20 -o /tmp/list.txt -w "%{http_code}" --aws-sigv4 "aws:amz:$R:s3" --user "$S3_ACCESS_KEY:$S3_SECRET_KEY" "$E/")
  echo "list (region $R) = $H"
  if [ "$H" = 200 ]; then
    N=$(tr '<' '\n' < /tmp/list.txt | sed -n 's/^Name>//p')
    if [ -z "$N" ]; then echo "  key ชุดนี้ไม่เห็น bucket เลย"; else echo "$N" | sed 's/^/  bucket: /'; fi
    if echo "$N" | grep -qx "$S3_BUCKET"; then echo "BUCKET FOUND"; else echo "BUCKET NOT IN LIST"; fi
    exit 0
  fi
  tr '<' '\n' < /tmp/list.txt | sed -n 's/^Code>//p' | sed 's/^/  code: /'
done
echo "LIST FAILED"
exit 1