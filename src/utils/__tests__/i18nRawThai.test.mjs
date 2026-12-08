/* ═══ 🛡️ i18n-raw-thai — ข้อความไทยดิบที่ผู้ใช้เห็นต้องผ่าน tr() (รอบ 14 · 2026-12-02 · คำสั่ง user "ปีหน้าต้อง rollout") ═══
   ทำไม: ด่านเดิม `i18n-chrome-literal` จับได้แค่ปุ่ม/หัวตาราง/option/placeholder บรรทัดเดียว ⇒ หน้าใหม่ที่ทีมเขียน
   ไทยดิบใน JSX/toast หลุดมาโหมด EN ทุกรอบ (รอบ 12 เจอ WiBuilder/กิจกรรม · รอบ 13 toast 1,748 จุด)
   ตรวจด้วย babel (ไม่ใช่ regex) ใน src/pages · src/components · src/App.jsx:
     ① JSXText ที่มีอักษรไทย                       → ต้อง {tr("…")}
     ② JSX attribute title/placeholder/aria-label/alt ที่เป็น string ไทย → ต้อง {tr("…")}
     ③ argument ของ toast.* / askConfirm / confirmSign / checkWrite(Rows) ที่เป็น string/template ไทย → ต้อง tr(...)
   ไม่นับ: คอมเมนต์ (parser ตัด) · ค่าที่ใช้เทียบ/ส่ง DB · object key · <option>/<pre>/<code> · ไฟล์ mockup/data
   วิธีแก้: ห่อ tr("…") (double quote) หรือ `${tr("ท่อน")}` ใน template · ของกลางอ่าน docs/modules/i18n.md §รอบ 13-14
   🔴 ห้ามเพิ่มไฟล์เข้า ALLOW เพื่อให้ผ่าน — ALLOW มีไว้สำหรับหน้า mockup/เดโมที่ตั้งใจเป็นข้อมูลเท่านั้น */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from '@babel/parser';
import traverseMod from '@babel/traverse';

const traverse = traverseMod.default || traverseMod;
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const TH = /[฀-๿]/;
const ALLOW = new Set([
  'src/pages/AnnouncementMockup.jsx', 'src/pages/OverseasTravelMockup.jsx', 'src/pages/StoreUsageMockup.jsx',   // หน้า mockup — เนื้อหาตัวอย่าง (ข้อมูล)
  'src/pages/NewModelBoard.jsx',                                               // บอร์ด New Model — อ่าน data/nmBoard737D.js (ข้อมูล)
]);
const WRAP = new Set(['tr', 'trI18n', 'allOf', 'allLabel', 'unitDays', 'unitSheets', 'personWithHonorific']);
const ATTRS = new Set(['title', 'placeholder', 'aria-label', 'alt']);
const TOAST = (c) => (c.type === 'MemberExpression' && c.object.type === 'Identifier' && c.object.name === 'toast')
  || (c.type === 'Identifier' && ['askConfirm', 'confirmSign', 'checkWrite', 'checkWriteRows'].includes(c.name));

function files() {
  const out = [];
  const walk = (d) => { for (const f of readdirSync(d)) { const p = join(d, f); const st = statSync(p);
    if (st.isDirectory()) { if (!/__tests__/.test(p)) walk(p); } else if (/\.jsx$/.test(f)) out.push(p); } };
  walk(join(ROOT, 'src/pages')); walk(join(ROOT, 'src/components')); out.push(join(ROOT, 'src/App.jsx'));
  return out;
}

test('🛡️ i18n-raw-thai — JSX text/title/placeholder และ toast/confirm ต้องผ่าน tr() (babel scan)', () => {
  const bad = [];
  for (const abs of files()) {
    const rel = abs.slice(ROOT.length + 1).replace(/\\/g, '/');
    if (ALLOW.has(rel)) continue;
    const src = readFileSync(abs, 'utf8'); if (!TH.test(src)) continue;
    let ast; try { ast = parse(src, { sourceType: 'module', plugins: ['jsx'] }); } catch (e) { bad.push(`${rel}: parse error ${e.message}`); continue; }
    const inWrap = (p) => { let q = p.parentPath; while (q) { if (q.isCallExpression()) { const c = q.node.callee; const nm = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' ? c.property.name : ''; if (WRAP.has(nm)) return true; } if (q.isJSXElement() || q.isProgram()) break; q = q.parentPath; } return false; };
    const tagOf = (p) => { let q = p; while (q && !q.isJSXElement()) q = q.parentPath; return q ? (q.node.openingElement.name.name || '') : ''; };
    const push = (p, what, text) => bad.push(`${rel}:${p.node.loc?.start.line} ${what}: ${text.replace(/\s+/g, ' ').trim().slice(0, 50)}`);
    traverse(ast, {
      JSXText(p) { const v = p.node.value; if (!TH.test(v)) return; if (['pre', 'code', 'option', 'textarea', 'style', 'script'].includes(tagOf(p))) return; push(p, 'JSX text', v); },
      JSXAttribute(p) { const n = p.node.name.name; if (!ATTRS.has(n)) return; const v = p.node.value; if (v && v.type === 'StringLiteral' && TH.test(v.value)) push(p, `attr ${n}`, v.value); },
      CallExpression(p) {
        if (!TOAST(p.node.callee)) return;
        for (const a of p.get('arguments')) {
          const check = (q) => { const n = q.node;
            if (n.type === 'StringLiteral' && TH.test(n.value) && !inWrap(q)) push(q, 'toast/confirm literal', n.value);
            if (n.type === 'TemplateLiteral' && !inWrap(q) && n.quasis.some(x => TH.test(x.value.cooked ?? x.value.raw))) push(q, 'toast/confirm template', n.quasis.map(x => x.value.raw).join('${}')); };
          check(a); a.traverse({ StringLiteral: check, TemplateLiteral: check });
        }
      },
    });
  }
  assert.deepEqual(bad, [], `\n\n❌ กฎ "i18n-raw-thai" ถูกละเมิด ${bad.length} จุด — ข้อความไทยดิบที่ผู้ใช้เห็นในโหมด EN\n` +
    `   แก้: ห่อ tr("…") / \${tr("ท่อน")} (📄 docs/modules/i18n.md §รอบ 14) · ห้ามเพิ่ม ALLOW เพื่อให้ผ่าน\n` +
    bad.slice(0, 40).map(x => '   · ' + x).join('\n') + (bad.length > 40 ? `\n   … อีก ${bad.length - 40} จุด` : ''));
});
