// เทส 15_storage_dr_merged.sql + rollback บนฐานจำลอง PGlite (23/12/2026)
// ใช้: copy ไฟล์นี้ไปโฟลเดอร์ที่มี @electric-sql/pglite แล้ว node test-storage-merged.mjs <repo>/inet/stack/plainpg
// จำลองฐานรวม: storage.buckets/objects + policy ของ Main/กรุ๊ป (ต้องไม่ถูกแตะ) · current_database() แทนด้วยชื่อฐาน
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2];
const SQL = readFileSync(join(dir, '15_storage_dr_merged.sql'), 'utf8');
const RB = readFileSync(join(dir, '15_storage_dr_merged.rollback.sql'), 'utf8');
const ok = (c, m) => { console.log((c ? '✅ ' : '❌ ') + m); if (!c) process.exitCode = 1; };
const load = (s, dbn = 'thai_summit_esm') => s.replace(/^\\set .*$/m, '').replaceAll('current_database()', `'${dbn}'`);
const N = (v) => typeof v === 'bigint' ? Number(v) : v;
const db = new PGlite();
const fails = (p) => p.then(() => false, async () => { await db.exec('rollback').catch(() => {}); return true; });
const pols = async () => (await db.query(`select policyname, cmd, permissive, roles::text r, qual, with_check from pg_policies where schemaname='storage' order by 1`)).rows;
const buckets = async () => (await db.query(`select id, public, file_size_limit from storage.buckets order by 1`)).rows;

await db.exec(`
  do $$ begin
    if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon; end if;
    if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated; end if;
  end $$;
  create schema extensions;
`);
ok(await fails(db.exec(load(SQL))), 'ยังไม่รวมฐาน = ปฏิเสธ');
await db.exec(`create schema archive; create table archive.dr_merge_log (kind text, ident text, info text);`);
ok(await fails(db.exec(load(SQL))), 'ยังไม่มี storage.objects = ปฏิเสธ');
await db.exec(`
  create schema storage;
  create table storage.buckets (id text primary key, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
  create table storage.objects (id serial primary key, bucket_id text, name text, plant uuid);
  alter table storage.objects enable row level security;
  insert into storage.buckets values ('pm-images','pm-images',false,5242880,null), ('avatars','avatars',true,2097152,null);
  create policy pm_images_authenticated_select on storage.objects for select to authenticated using (bucket_id = 'pm-images');
  create policy avatars_public_read on storage.objects for select to public using (bucket_id = 'avatars');
  create policy grp_plant_read on storage.objects as restrictive for select using (plant is null or plant = plant);
  create policy grp_plant_delete on storage.objects as restrictive for delete using (true);
`);
ok(await fails(db.exec(load(SQL, 'thai_summit_2'))), 'รันที่ thai_summit_2 = ปฏิเสธ');
const p0 = await pols(), b0 = await buckets();

const r = (await db.exec(load(SQL))).at(-1).rows[0];
ok(Object.values(r).map(N).join(',') === '6,20,4,0', 'ผล: bucket DR 6 · policy DR 20 · policy อื่น 4 · เปลี่ยน 0 ' + JSON.stringify(r, (k, v) => N(v)));
const p1 = await pols();
ok(p0.every(p => JSON.stringify(p1.find(q => q.policyname === p.policyname)) === JSON.stringify(p)), 'policy ของ Main + ด่านโรงงานกรุ๊ป (restrictive) ไม่ถูกแตะ');
ok(p1.length === 24, `policy รวม 24 (${p1.length})`);
const b1 = await buckets();
ok(b1.length === 8 && b0.every(b => JSON.stringify(b1.find(x => x.id === b.id)) === JSON.stringify(b)), 'bucket ของ Main คงเดิม + เพิ่ม 6');
ok(b1.find(b => b.id === 'demand-mail').public === false && N(b1.find(b => b.id === 'jig-images').file_size_limit) === 41943040, 'ค่า bucket ตรง 03_storage_dr.sql');
ok(p1.find(p => p.policyname === 'mtn_images_insert').r.includes('anon'), 'policy DR เปิดให้ anon ตามของเดิม (ด่านโรงงานกรุ๊ปซ้อนอยู่ข้างบน)');

await db.exec(load(SQL));
ok(JSON.stringify(await pols()) === JSON.stringify(p1) && JSON.stringify(await buckets()) === JSON.stringify(b1), 'รันซ้ำ = ผลเดิม');

// ทั้งไฟล์ต้องไม่มีการลบ policy แบบกวาด (03_storage_*.sql ทำแบบนั้น = ล้าง policy Main/กรุ๊ป)
ok(!/for\s+\w+\s+in\s+select\s+policyname/i.test(SQL), 'ไม่มีลูปลบ policy ทั้งตาราง');

// ── ย้อน ──
await db.exec(`insert into storage.objects (bucket_id, name) values ('mtn-images', 'a.jpg')`);
await db.exec(load(RB));
ok(JSON.stringify(await pols()) === JSON.stringify(p0), 'rollback: policy กลับเท่าก่อนรันเป๊ะ');
const b2 = await buckets();
ok(b2.length === 3 && b2.some(b => b.id === 'mtn-images'), 'rollback: bucket ที่มีไฟล์แล้ว (mtn-images) ไม่ลบ · ที่เหลือถอดออก');
await db.exec(`delete from storage.objects`);
await db.exec(load(RB));
ok(JSON.stringify(await buckets()) === JSON.stringify(b0), 'rollback ซ้ำหลังไฟล์หมด = bucket กลับเท่าเดิม');
ok(await fails(db.exec(load(RB, 'thai_summit_2'))), 'rollback ที่ thai_summit_2 = ปฏิเสธ');
