// เทส 09_push_reset_main.sql + vapid-keygen.mjs บนฐานจำลอง PGlite (14/12/2026)
// ใช้: copy ไฟล์นี้ไปโฟลเดอร์ที่มี @electric-sql/pglite แล้ว node test-push-reset.mjs <repo>/inet/stack/plainpg
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const dir = process.argv[2];
const sql = readFileSync(join(dir, '09_push_reset_main.sql'), 'utf8');
const { makeVapid } = await import(pathToFileURL(join(dir, 'vapid-keygen.mjs')).href);
const db = new PGlite();
const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) process.exitCode = 1; };
const load = (dbn) => sql.replaceAll('current_database()', `'${dbn}'`);
// psql จริงหยุดเลยเมื่อ error (ON_ERROR_STOP) · PGlite ค้าง transaction ⇒ rollback เอง
const fails = (p) => p.then(() => false, async () => { await db.exec('rollback'); return true; });

await db.exec(`create table public.notification_settings (id int primary key, vapid_public_key text, vapid_private_key text, vapid_subject text);
  insert into public.notification_settings values (1, 'OLDPUB', 'OLDPRIV', 'mailto:x');
  create table public.push_subscriptions (id serial, user_id uuid, endpoint text);
  insert into public.push_subscriptions (endpoint) values ('a'), ('b'), ('c');`);
const { pub: P, priv: K } = makeVapid();
ok(/^B[A-Za-z0-9_-]{86}$/.test(P) && /^[A-Za-z0-9_-]{43}$/.test(K) && makeVapid().pub !== P, 'keygen: รูปแบบตรงที่ SQL ตรวจ · สุ่มใหม่ทุกครั้ง');
const setk = (p, k, f = '') => db.exec(`set esm.vapid_pub = '${p}'; set esm.vapid_priv = '${k}'; set esm.vapid_force = '${f}';`);
const st = async () => (await db.query(`select vapid_public_key p, vapid_private_key k, (select count(*)::int from public.push_subscriptions) n from public.notification_settings`)).rows[0];

ok(await fails(db.exec(load('thai_summit_2'))), 'ฐาน DR = ปฏิเสธ');
await setk('Bshort', K);
ok(await fails(db.exec(load('thai_summit_esm'))) && (await st()).p === 'OLDPUB' && (await st()).n === 3, 'กุญแจสาธารณะรูปแบบผิด = ไม่แตะอะไร');
await setk(P, 'bad');
ok(await fails(db.exec(load('thai_summit_esm'))) && (await st()).n === 3, 'กุญแจลับรูปแบบผิด = ไม่แตะอะไร');
await setk(P, K);
const r = await db.exec(load('thai_summit_esm'));
let s = await st();
ok(s.p === P && s.k === K && s.n === 0, 'หมุนกุญแจ + ลบ subscription เดิม ' + JSON.stringify(r.at(-1).rows[0]));
const log = (await db.query(`select * from archive.grp_push_reset_log`)).rows;
ok(log.length === 1 && log[0].subs_deleted === 3 && !JSON.stringify(log).includes('OLDPRIV') && !JSON.stringify(log).includes(K), 'log 1 แถว · ไม่มีกุญแจลับ');
await db.exec(`insert into public.push_subscriptions (endpoint) values ('new')`);
const Q = makeVapid();
await setk(Q.pub, Q.priv);
await db.exec(load('thai_summit_esm'));
s = await st();
ok(s.p === P && s.n === 1, 'รันซ้ำ = ข้าม (คนที่สมัครกับกุญแจใหม่ยังอยู่)');
await setk(Q.pub, Q.priv, 'yes');
await db.exec(load('thai_summit_esm'));
s = await st();
ok(s.p === Q.pub && s.n === 0 && (await db.query(`select count(*)::int n from archive.grp_push_reset_log`)).rows[0].n === 2, 'VAPID_FORCE=yes = หมุนใหม่');
ok(await fails(db.exec(load('thai_summit_esm'))), 'กุญแจใหม่ซ้ำของเดิม = ปฏิเสธ');
await db.exec(`reset esm.vapid_pub; reset esm.vapid_priv; reset esm.vapid_force; delete from archive.grp_push_reset_log`);
ok(await fails(db.exec(load('thai_summit_esm'))), 'ไม่ส่งกุญแจมา = ปฏิเสธ');
console.log(process.exitCode ? '❌ มีข้อล้ม' : '🎉 ผ่านทุกข้อ');
