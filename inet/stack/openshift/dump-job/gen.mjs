#!/usr/bin/env node
// ══ สร้าง YAML ของ Job dump จากสคริปต์ในรีโป (ทาง B — dump จากหน้า INET เอง · 30/11/2026) ══
// ใช้:  node inet/stack/openshift/dump-job/gen.mjs   → เขียน 1-setup.yaml + 2-run.yaml ข้างไฟล์นี้
// 🔴 แก้ lib.sh / 10_dump_source.sh / run-dump.sh แล้วต้องรันตัวนี้ใหม่ — ConfigMap คือสำเนาของไฟล์พวกนั้น
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const inet = join(here, '..', '..', '..');
const files = {
  'lib.sh': join(inet, 'lib.sh'),
  '10_dump_source.sh': join(inet, '10_dump_source.sh'),
  'run-dump.sh': join(here, 'run-dump.sh'),
};
const block = (txt) => txt.replace(/\s+$/, '').split('\n').map((l) => (l ? '    ' + l : '')).join('\n');

const setup = `# ══ ทาง B ขั้นที่ 1/2: เตรียม (วางที่ ⊕ → Import YAML ได้ทุกเวลา — ยังไม่แตะฐานเดิม) ══
# สร้างโดย inet/stack/openshift/dump-job/gen.mjs — ห้ามแก้มือ
# หลังวางแล้ว: Workloads → Secrets → esm-dump-source → Actions → Edit Secret → กรอก 2 ช่อง → Save
apiVersion: v1
kind: Secret
metadata:
  name: esm-dump-source
type: Opaque
stringData:
  # Supabase → ปุ่ม Connect → แท็บ Session pooler → พอร์ต 5432 · แทน [YOUR-PASSWORD] ด้วยรหัสจริง
  SRC_MAIN_URL: "ใส่ค่า (โปรเจค MAIN)"
  SRC_DR_URL: "ใส่ค่า (โปรเจค Product DB)"
---
# ดิสก์เก็บไฟล์ dump — 🔴 มีข้อมูลทั้งโรงงาน · ลบทิ้ง (Storage → PersistentVolumeClaims) เมื่อย้ายเสร็จ
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: esm-dump-work
spec:
  accessModes: [ReadWriteOnce]
  resources: { requests: { storage: 5Gi } }
---
apiVersion: v1
kind: ConfigMap
metadata:
  name: esm-dump-scripts
data:
${Object.entries(files).map(([k, p]) => `  ${k}: |\n${block(readFileSync(p, 'utf8'))}`).join('\n')}
`;

const run = `# ══ ทาง B ขั้นที่ 2/2: เริ่ม dump — วางที่ ⊕ → Import YAML **หลัง 17:30 เท่านั้น** (ก่อนนั้นจะหยุดเอง) ══
# สร้างโดย inet/stack/openshift/dump-job/gen.mjs — ห้ามแก้มือ
# ดูผล: Workloads → Jobs → esm-dump → Pods → (pod) → Logs · รันซ้ำ = ลบ Job esm-dump แล้ววางไฟล์นี้ใหม่
apiVersion: batch/v1
kind: Job
metadata:
  name: esm-dump
spec:
  backoffLimit: 0                 # ล้มแล้วไม่ลองซ้ำเอง — ไม่ยิงฐานจริงวนๆ
  activeDeadlineSeconds: 3600
  template:
    spec:
      restartPolicy: Never
      containers:
        - name: dump
          image: docker.io/library/postgres:17
          command: ["bash", "/scripts/run-dump.sh"]
          envFrom: [ { secretRef: { name: esm-dump-source } } ]
          env: [ { name: HOME, value: /tmp } ]
          volumeMounts:
            - { name: scripts, mountPath: /scripts, readOnly: true }
            - { name: work, mountPath: /work }
          resources: { requests: { cpu: 200m, memory: 256Mi }, limits: { memory: 1Gi } }
      volumes:
        - { name: scripts, configMap: { name: esm-dump-scripts } }
        - { name: work, persistentVolumeClaim: { claimName: esm-dump-work } }
`;
writeFileSync(join(here, '1-setup.yaml'), setup);
writeFileSync(join(here, '2-run.yaml'), run);
console.log('เขียน 1-setup.yaml + 2-run.yaml แล้ว');
