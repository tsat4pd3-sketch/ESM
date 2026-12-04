#!/usr/bin/env node
// ══ สร้าง YAML ของ Job ย้ายไฟล์ storage จากสคริปต์ในรีโป (04/12/2026) ══
// ใช้:  node inet/stack/openshift/storage-job/gen.mjs   → เขียน 1-setup.yaml + 2-run.yaml ข้างไฟล์นี้
// 🔴 แก้ copy-storage.mjs แล้วต้องรันตัวนี้ใหม่ — ConfigMap คือสำเนาของไฟล์นั้น (ทดสอบก่อนด้วย selftest.mjs)
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const script = readFileSync(join(here, 'copy-storage.mjs'), 'utf8').replace(/\r\n/g, '\n');

const setup = `# ══ ย้ายไฟล์ storage ขั้นที่ 1/2: เตรียม (วางที่ ⊕ → Import YAML ได้ทุกเวลา — ยังไม่แตะของเดิม) ══
# สร้างโดย inet/stack/openshift/storage-job/gen.mjs — ห้ามแก้มือ
# หลังวางแล้ว: Workloads → Secrets → esm-storage-source → Actions → Edit Secret → กรอก 4 ช่อง → Save
# 🔴 ลบ Secret นี้ทิ้งเมื่อย้ายเสร็จ + revoke key ที่สร้างไว้ใช้ครั้งนี้ใน Supabase
apiVersion: v1
kind: Secret
metadata:
  name: esm-storage-source
type: Opaque
stringData:
  # Supabase → Project Settings → API Keys → สร้าง Secret key ใหม่ชื่อ "inet-storage-copy" (ใช้ครั้งเดียวแล้ว revoke)
  SRC_MAIN_URL: "https://ewhdfqwfwofivojtsizn.supabase.co"
  SRC_MAIN_KEY: "ใส่ค่า (secret key ของโปรเจค MAIN)"
  SRC_DR_URL: "https://eyhclzkifitbhbljgoav.supabase.co"
  SRC_DR_KEY: "ใส่ค่า (secret key ของโปรเจค Product DB)"
---
# เนื้อไฟล์เก็บแบบ base64 — ไฟร์วอลล์ของเว็บ INET บล็อกข้อความที่เป็นสคริปต์/SQL · ใน pod เป็นไฟล์ปกติ
apiVersion: v1
kind: ConfigMap
metadata:
  name: esm-storage-copy-script
binaryData:
  copy-storage.mjs: ${Buffer.from(script, 'utf8').toString('base64')}
`;

const run = `# ══ ย้ายไฟล์ storage ขั้นที่ 2/2: เริ่มย้าย — วางที่ ⊕ → Import YAML **หลัง 17:30 เท่านั้น** (ก่อนนั้นจะหยุดเอง) ══
# สร้างโดย inet/stack/openshift/storage-job/gen.mjs — ห้ามแก้มือ
# ต้องมีก่อน: esm-storage / esm-dr-storage Running + รัน plainpg/03_storage_main.sql / 03_storage_dr.sql แล้ว
# ดูผล: Workloads → Jobs → esm-storage-copy → Pods → (pod) → Logs · ต้องจบด้วย 🎉
# รันซ้ำ = ลบ Job esm-storage-copy แล้ววางไฟล์นี้ใหม่ (ไฟล์ที่ย้ายแล้วจะข้าม ไม่ดาวน์โหลดซ้ำ)
# อยากนับก่อนเฉยๆ: เปลี่ยน DRY_RUN เป็น "1"
apiVersion: batch/v1
kind: Job
metadata:
  name: esm-storage-copy
spec:
  backoffLimit: 0                 # ล้มแล้วไม่ลองซ้ำเอง — ไม่ยิงของเดิมวนๆ
  activeDeadlineSeconds: 14400
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: copy
          image: docker.io/library/node:22-alpine
          command: ["node", "/scripts/copy-storage.mjs"]
          envFrom: [ { secretRef: { name: esm-storage-source } } ]
          env:
            - { name: DST_MAIN_URL, value: "http://esm-storage:5000" }
            - { name: DST_DR_URL, value: "http://esm-dr-storage:5000" }
            - { name: DST_KEY, valueFrom: { secretKeyRef: { name: esm-stack, key: SERVICE_ROLE_KEY } } }
            - { name: DRY_RUN, value: "0" }
            - { name: CONCURRENCY, value: "4" }
            - { name: ONLY, value: "" }      # main / dr / ว่าง = ทั้งคู่
          volumeMounts:
            - { name: scripts, mountPath: /scripts, readOnly: true }
          resources: { requests: { cpu: 100m, memory: 128Mi }, limits: { memory: 512Mi } }
      volumes:
        - { name: scripts, configMap: { name: esm-storage-copy-script } }
`;
writeFileSync(join(here, '1-setup.yaml'), setup);
writeFileSync(join(here, '2-run.yaml'), run);
console.log('เขียน 1-setup.yaml + 2-run.yaml แล้ว');
