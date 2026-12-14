// ══ สร้างกุญแจ web push (VAPID) คู่ใหม่ — ใช้ใน Job 9 (inet/stack/openshift/db-setup-job/9-push-reset.yaml) · 14/12/2026 ══
// ไม่พึ่งแพ็กเกจ (node:crypto ล้วน) · เขียน <dir>/pub กับ <dir>/priv (base64url ไม่มี padding · รูปแบบเดียวกับ web-push)
//   pub  = 0x04‖X‖Y (P-256 แบบไม่บีบ 65 ไบต์ → 87 ตัว ขึ้นต้น B) · priv = d (32 ไบต์ → 43 ตัว)
// กุญแจลับไม่พิมพ์ออก log · โฟลเดอร์ปลายทางควรเป็น emptyDir medium: Memory (หายไปพร้อม pod)
// ใช้: node vapid-keygen.mjs /keys
import { generateKeyPairSync, createSign, createVerify, createPublicKey } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function makeVapid() {
  const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const jwk = privateKey.export({ format: 'jwk' });
  const b = (s) => Buffer.from(s, 'base64url');
  const [x, y, d] = [b(jwk.x), b(jwk.y), b(jwk.d)];
  if (x.length !== 32 || y.length !== 32 || d.length !== 32) throw new Error('ความยาวกุญแจผิด');
  const pub = Buffer.concat([Buffer.from([4]), x, y]).toString('base64url');
  const priv = d.toString('base64url');
  // ตรวจว่ากุญแจคู่กันจริง: เซ็นด้วยตัวลับ → ตรวจด้วยตัวสาธารณะที่ประกอบกลับจาก pub
  const pubKey = createPublicKey({ key: { kty: 'EC', crv: 'P-256', x: jwk.x, y: jwk.y }, format: 'jwk' });
  const sig = createSign('SHA256').update('esm-vapid').sign(privateKey);
  if (!createVerify('SHA256').update('esm-vapid').verify(pubKey, sig)) throw new Error('กุญแจไม่คู่กัน');
  return { pub, priv };
}

if (process.argv[1]?.endsWith('vapid-keygen.mjs')) {
  const dir = process.argv[2];
  if (!dir) { console.error('ใช้: node vapid-keygen.mjs <โฟลเดอร์>'); process.exit(1); }
  const { pub, priv } = makeVapid();
  writeFileSync(join(dir, 'pub'), pub);
  // ไม่ตั้ง 0600: OpenShift อาจให้ initContainer กับคอนเทนเนอร์ psql คนละ uid · โฟลเดอร์เป็น emptyDir ของ pod นี้เท่านั้นอยู่แล้ว
  writeFileSync(join(dir, 'priv'), priv);
  console.log(`✅ สร้างกุญแจ VAPID คู่ใหม่ · public ${pub.slice(0, 12)}… (กุญแจลับไม่แสดง)`);
}
