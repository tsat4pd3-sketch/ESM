/**
 * 🪟 preload สำหรับรันเทสบน Windows ให้ผล "ตรงกับ server (Linux)" — ไม่มีผลอะไรเลยบน Linux/Render
 *
 * ที่มา (04/12/2026): บน Windows ด่าน regressionGuards แดงปลอม ~70 ตัวทุกครั้ง ด้วย 2 เหตุ
 *   1) `new URL('..', import.meta.url).pathname` = "/C:/..." ⇒ fs อ่านเป็น "C:\C:\..." = ENOENT
 *   2) `path.relative()` คืน "src\pages\X.jsx" แต่ allow-list ของด่านเขียน "src/pages/X.jsx"
 *      ⇒ ไฟล์ที่ได้รับยกเว้นแล้วโดนนับเป็นผิดหมด
 *   ด่านจริงที่แดงเพราะโค้ดเราเลยจมอยู่ในกองแดงปลอม ⇒ merge ไปแล้ว main แดง
 *   ⇒ Render build ล้ม (npm run build รันเทส) ⇒ deploy ค้าง 64 คอมมิท 7 ชม.
 *
 * แก้ที่ตัวรัน (ไม่ไล่แก้เทสทีละไฟล์) — `scripts/run-tests.mjs` ใส่ `--import` ไฟล์นี้ให้เองเมื่อเป็น win32
 * 🔴 ห้ามใช้ไฟล์นี้กลบด่านที่แดงจริง — มันแค่ทำให้ path หน้าตาเหมือน Linux
 */
import fs from 'node:fs';
import path from 'node:path';
import { syncBuiltinESMExports } from 'node:module';

if (process.platform === 'win32') {
  // 1) "/C:/x" หรือ "C:\C:\x" → "C:\x"
  const fixDrive = (p) => {
    if (typeof p !== 'string') return p;
    return p.replace(/^([A-Za-z]):[\\/]+([A-Za-z]):[\\/]/, '$2:\\').replace(/^[\\/]([A-Za-z]):[\\/]/, '$1:\\');
  };
  for (const name of ['readFileSync', 'readdirSync', 'statSync', 'existsSync', 'lstatSync', 'writeFileSync',
    'mkdirSync', 'accessSync', 'realpathSync', 'opendirSync']) {
    const orig = fs[name];
    if (typeof orig !== 'function') continue;
    fs[name] = function (p, ...rest) { return orig.call(this, fixDrive(p), ...rest); };
  }
  // 2) path.relative / path.join คืนตัวคั่น "/" แบบเดียวกับ Linux (ตัวเทียบ allow-list ทุกด่าน ·
  //    fs ของ Windows รับ "/" ได้อยู่แล้ว)
  //    join = แบบ posix เป๊ะ (ROOT จาก URL.pathname = "/C:/…" ต้องคงรูปเดิม เพราะเทสทำ full.replace(ROOT, ''))
  const rel = path.relative;
  path.relative = (from, to) => rel(fixDrive(from), fixDrive(to)).replace(/\\/g, '/');
  path.join = (...parts) => path.posix.join(...parts.map(s => (typeof s === 'string' ? s.replace(/\\/g, '/') : s)));
  // 3) อ่านไฟล์ข้อความเป็น LF แบบที่ git เก็บ — เช็คเอาต์ CRLF ทำให้ regex ที่หา "ฟังก์ชัน … {\n" หาไม่เจอ
  const read = fs.readFileSync;
  fs.readFileSync = function (p, ...rest) {
    const out = read.call(this, p, ...rest);
    return typeof out === 'string' ? out.replace(/\r\n/g, '\n') : out;
  };
  syncBuiltinESMExports();
}
