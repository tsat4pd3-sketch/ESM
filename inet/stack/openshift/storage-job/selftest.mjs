#!/usr/bin/env node
// ══ ทดสอบ copy-storage.mjs กับ storage จำลอง 2 ตัวในเครื่อง (ไม่ต่อของจริง) ══
// ใช้: node inet/stack/openshift/storage-job/selftest.mjs   → ต้องจบด้วย 🎉
import http from 'node:http';
import assert from 'node:assert/strict';
import { sourceClient, targetClient, copyProject, inWorkHours, encPath } from './copy-storage.mjs';

// storage จำลอง: Map<bucket, Map<name, {buf, mimetype}>>
function fakeStorage(prefixPath, buckets) {
  const store = new Map(Object.entries(buckets).map(([b, files]) => [b, new Map(Object.entries(files))]));
  const counter = { downloads: 0, uploads: 0, writesBlocked: 0 };
  const server = http.createServer(async (req, res) => {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://x');
    let p = url.pathname;
    if (!p.startsWith(prefixPath)) { res.writeHead(404); return res.end('no'); }
    p = p.slice(prefixPath.length);
    const send = (code, obj) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(obj)); };
    if (req.headers.authorization !== 'Bearer k') return send(401, { message: 'bad key' });
    if (req.method === 'GET' && p === '/bucket') return send(200, [...store.keys()].map((id) => ({ id, name: id })));
    let m;
    if (req.method === 'POST' && (m = p.match(/^\/object\/list\/([^/]+)$/))) {
      const files = store.get(decodeURIComponent(m[1]));
      if (!files) return send(404, { message: 'bucket' });
      const { prefix = '', limit, offset } = JSON.parse(body);
      const pre = prefix ? prefix + '/' : '';
      const seen = new Map();
      for (const [name, f] of files) {
        if (!name.startsWith(pre)) continue;
        const rest = name.slice(pre.length);
        const i = rest.indexOf('/');
        if (i >= 0) seen.set(rest.slice(0, i), { name: rest.slice(0, i), id: null, metadata: null });
        else seen.set(rest, { name: rest, id: 'x', metadata: { size: f.buf.length, mimetype: f.mimetype } });
      }
      const rows = [...seen.values()].sort((a, b) => (a.name < b.name ? -1 : 1));
      return send(200, rows.slice(offset, offset + limit));
    }
    if (req.method === 'GET' && (m = p.match(/^\/object\/authenticated\/([^/]+)\/(.+)$/))) {
      const f = store.get(decodeURIComponent(m[1]))?.get(m[2].split('/').map(decodeURIComponent).join('/'));
      if (!f) return send(404, { message: 'not found' });
      counter.downloads++;
      res.writeHead(200, { 'content-type': f.mimetype }); return res.end(f.buf);
    }
    if (req.method === 'POST' && (m = p.match(/^\/object\/([^/]+)\/(.+)$/))) {
      const files = store.get(decodeURIComponent(m[1]));
      const name = m[2].split('/').map(decodeURIComponent).join('/');
      if (files.has(name)) return send(400, { statusCode: '409', error: 'Duplicate', message: 'The resource already exists' });
      files.set(name, { buf: body, mimetype: req.headers['content-type'] });
      counter.uploads++;
      return send(200, { Key: name });
    }
    counter.writesBlocked++;
    return send(405, { message: 'unexpected' });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, store, counter, port: server.address().port })));
}

const f = (s, mime = 'image/jpeg') => ({ buf: Buffer.from(s), mimetype: mime });
const many = {};
for (let i = 0; i < 2345; i++) many[`mtn/2026/12/${String(i).padStart(5, '0')}.jpg`] = f(`img${i}`);

const src = await fakeStorage('/storage/v1', {
  'jig-images': { ...many, 'root.png': f('r', 'image/png'), 'ผัง/ไลน์ 060 #1 50%.jpg': f('thai'), 'a/b/c/deep.pdf': f('pdf', 'application/pdf') },
  'signatures': { 'u1/sig.png': f('sig'), 'u2/sig.png': f('sig-new') },
  'no-target': { 'x.jpg': f('x') },
});
const dst = await fakeStorage('', {
  'jig-images': { 'root.png': f('r', 'image/png') },          // มีแล้ว ขนาดตรง → ข้าม
  'signatures': { 'u2/sig.png': f('different-size') },        // ชื่อชน ขนาดต่าง → ไม่ทับ
});
const S = sourceClient(`http://127.0.0.1:${src.port}`, 'k');
const D = targetClient(`http://127.0.0.1:${dst.port}`, 'k');
const quiet = () => {};

// 1) ต้นทางอ่านอย่างเดียว
assert.equal(encPath('ผัง/a #1.jpg'), '%E0%B8%9C%E0%B8%B1%E0%B8%87/a%20%231.jpg');
await assert.rejects(() => S.list('../object/x', {}), /HTTP 404|อ่านอย่างเดียว/);

// 2) DRY_RUN ไม่ดาวน์โหลดเลย
let st = await copyProject('dr', S, D, { dry: true, log: quiet });
assert.equal(src.counter.downloads, 0);
assert.equal(st.buckets.find((b) => b.bucket === 'jig-images').src, 2348);

// 3) รอบจริง
st = await copyProject('dr', S, D, { log: quiet });
const jig = st.buckets.find((b) => b.bucket === 'jig-images');
assert.equal(jig.copied, 2347, 'ย้ายครบยกเว้นไฟล์ที่มีอยู่แล้ว');
assert.equal(jig.skipped, 1);
assert.equal(dst.store.get('jig-images').size, 2348);
assert.equal(dst.store.get('jig-images').get('ผัง/ไลน์ 060 #1 50%.jpg').buf.toString(), 'thai');
assert.equal(dst.store.get('jig-images').get('a/b/c/deep.pdf').mimetype, 'application/pdf');
assert.equal(dst.store.get('signatures').get('u2/sig.png').buf.toString(), 'different-size', 'ห้ามทับ');
assert.equal(st.conflict.length, 1);
assert.match(st.failed.join('\n'), /no-target: ปลายทางไม่มีถังนี้/);
assert.equal(src.counter.writesBlocked, 0, 'ต้นทางไม่โดนคำขออื่นนอกจากอ่าน');

// 4) รันซ้ำ = ไม่ดาวน์โหลดซ้ำ
const before = src.counter.downloads;
st = await copyProject('dr', S, D, { log: quiet });
assert.equal(src.counter.downloads, before, 'รอบสองต้องไม่ดาวน์โหลดเลย');
assert.equal(st.buckets.find((b) => b.bucket === 'jig-images').copied, 0);

// 5) ด่านเวลา (เวลาไทย = UTC+7)
assert.equal(inWorkHours(new Date('2026-12-04T03:00:00Z')), true);   // ศุกร์ 10:00
assert.equal(inWorkHours(new Date('2026-12-04T10:31:00Z')), false);  // ศุกร์ 17:31
assert.equal(inWorkHours(new Date('2026-12-06T03:00:00Z')), false);  // อาทิตย์ 10:00
assert.equal(inWorkHours(new Date('2026-12-05T03:00:00Z')), true);   // เสาร์ 10:00

src.server.close(); dst.server.close();
console.log('🎉 selftest ผ่านทุกข้อ');
