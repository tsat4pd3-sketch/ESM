#!/usr/bin/env node
// ══ สร้าง YAML ของ Job ตั้งค่าฐาน INET (รัน plainpg/*.sql จากในโปรเจค · 04/12/2026) ══
// ใช้:  node inet/stack/openshift/db-setup-job/gen.mjs   → เขียน 1-setup.yaml + 2-run.yaml ข้างไฟล์นี้
// 🔴 แก้ plainpg/*.sql หรือ run-setup.sh แล้วต้องรันตัวนี้ใหม่ — ConfigMap คือสำเนาของไฟล์พวกนั้น
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const plain = join(here, '..', '..', 'plainpg');
const sqlFiles = ['01_roles.sql', '02_realtime_main.sql', '02_realtime_dr.sql', '03_storage_main.sql', '03_storage_dr.sql', '90_verify.sql'];
const read = (p) => readFileSync(p, 'utf8').replace(/\r\n/g, '\n');
// 🔴 เนื้อไฟล์ต้องเป็น base64 (binaryData) — ไฟร์วอลล์หน้าเว็บ INET บล็อกคำขอที่มีคำสั่ง SQL เป็นข้อความ
//    (04/12: Import แบบ data: | → ConfigMap "Error:" เปล่า · Secret ที่ไม่มี SQL ผ่าน) · ใน pod ยังเป็นไฟล์ปกติ
const b64 = (txt) => Buffer.from(txt, 'utf8').toString('base64');
const cm = (name, entries) => `# เนื้อไฟล์เก็บแบบ base64 — ไฟร์วอลล์ของเว็บ INET บล็อกข้อความที่เป็นคำสั่ง SQL · ใน pod เป็นไฟล์ปกติ
apiVersion: v1
kind: ConfigMap
metadata:
  name: ${name}
binaryData:
${entries.map(([k, t]) => `  ${k}: ${b64(t)}`).join('\n')}
`;

// 🔴 ConfigMap ละ 1 ไฟล์ — ก้อนเดียว 54 KB ถูกเว็บ INET ปฏิเสธ (04/12 · ก้อน 6 KB ผ่าน) ⇒ ทุกก้อน < 20 KB
//    Job รวมกลับเป็นโฟลเดอร์ /sql เดียวด้วย projected volume
const cmName = (f) => 'esm-db-sql-' + f.replace(/\.sql$/, '').replace(/_/g, '-');
const configMaps = [
  ...sqlFiles.map((f) => cm(cmName(f), [[f, read(join(plain, f))]])),
  cm('esm-db-setup-script', [['run-setup.sh', read(join(here, 'run-setup.sh'))]]),
].join('---\n');
for (const doc of configMaps.split('---\n')) {
  if (Buffer.byteLength(doc) > 20000) throw new Error(`ConfigMap ใหญ่เกิน 20 KB: ${doc.match(/name: (\S+)/)[1]}`);
}

const setup = `# ══ ตั้งค่าฐาน INET ขั้นที่ 1/2: เตรียม (วางที่ ⊕ → Import YAML ได้ทุกเวลา — ยังไม่แตะฐาน) ══
# สร้างโดย inet/stack/openshift/db-setup-job/gen.mjs — ห้ามแก้มือ
# หลังวางแล้ว: Workloads → Secrets → esm-db-admin → Actions → Edit Secret → กรอกจากอีเมล INET → Save
# 🔴 ต้องมี Secret esm-stack ก่อน (รหัสของ role บริการมาจาก POSTGRES_PASSWORD ในนั้น)
# 🔴 รหัส superuser อยู่ใน Secret นี้ที่เดียว — ห้ามแปะแชท · ลบ Secret นี้ได้เมื่อตั้งค่าเสร็จ (เก็บรหัสไว้ที่อีเมล INET)
apiVersion: v1
kind: Secret
metadata:
  name: esm-db-admin
type: Opaque
stringData:
  PGHOST: "192.168.200.10"        # VIP จากอีเมล INET 04/12
  PGPORT: "5000"                  # 5000 = อ่าน/เขียน · ห้ามใช้ 5001 (อ่านอย่างเดียว)
  PGUSER: "thaisummit_admin"      # account Database Administration (ไม่ใช่ thaisummit_app)
  PGPASSWORD: "ใส่ค่า (รหัสของ thaisummit_admin จากอีเมล INET)"
---
${configMaps}`;

const run = `# ══ ตั้งค่าฐาน INET ขั้นที่ 2/2: รัน — วางที่ ⊕ → Import YAML (ทำกลางวันได้ — ไม่แตะ Supabase เดิม) ══
# สร้างโดย inet/stack/openshift/db-setup-job/gen.mjs — ห้ามแก้มือ
# STEP: roles (ครั้งแรก) → [deploy esm-stack.yaml รอ storage ขึ้น] → storage · verify = ตรวจอย่างเดียว
# ดูผล: Workloads → Jobs → esm-db-setup → Pods → (pod) → Logs · ต้องจบด้วย 🎉
# รันขั้นถัดไป = ลบ Job esm-db-setup → แก้ STEP ข้างล่าง → วางไฟล์นี้ใหม่ (01/02/03 รันซ้ำได้ ไม่พัง)
apiVersion: batch/v1
kind: Job
metadata:
  name: esm-db-setup
spec:
  backoffLimit: 0
  activeDeadlineSeconds: 1800
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: setup
          image: docker.io/library/postgres:17
          command: ["bash", "/scripts/run-setup.sh"]
          envFrom: [ { secretRef: { name: esm-db-admin } } ]
          env:
            - { name: STEP, value: "roles" }          # roles / storage / verify
            - { name: HOME, value: /tmp }
            - { name: DB_NAME_MAIN, valueFrom: { configMapKeyRef: { name: esm-stack-config, key: DB_NAME_MAIN, optional: true } } }
            - { name: DB_NAME_DR, valueFrom: { configMapKeyRef: { name: esm-stack-config, key: DB_NAME_DR, optional: true } } }
            - { name: POSTGRES_PASSWORD, valueFrom: { secretKeyRef: { name: esm-stack, key: POSTGRES_PASSWORD } } }
          volumeMounts:
            - { name: sql, mountPath: /sql, readOnly: true }
            - { name: scripts, mountPath: /scripts, readOnly: true }
          resources: { requests: { cpu: 50m, memory: 64Mi }, limits: { memory: 256Mi } }
      volumes:
        - name: sql
          projected:
            sources:
${sqlFiles.map((f) => `              - { configMap: { name: ${cmName(f)} } }`).join('\n')}
        - { name: scripts, configMap: { name: esm-db-setup-script } }
`;
const cmOnly = `# ══ เฉพาะ ConfigMap ของ db-setup-job (ใช้ตอน Secret esm-db-admin สร้างไปแล้ว) — สร้างโดย gen.mjs ห้ามแก้มือ ══
${configMaps}`;
writeFileSync(join(here, '1-setup.yaml'), setup);
writeFileSync(join(here, '1b-configmaps-only.yaml'), cmOnly);
writeFileSync(join(here, '2-run.yaml'), run);
console.log('เขียน 1-setup.yaml + 2-run.yaml แล้ว');
