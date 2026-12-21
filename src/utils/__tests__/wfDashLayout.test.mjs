/* 🧱 wfDashLayout — ผัง 12 ช่อง · หลายหน้า · ตัวกรองที่บันทึก · ธีม · มือถือ · สำเนา (แดชบอร์ดเฟส B · 2026-12-17) */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardSpan, cardH, chartHOf, withSpan, withH, resizeTo, normSettings, activePage, pageOfCard, cardsOfPage, addPage, renamePage, removePage, onPage,
  filterParamsOf, hasFilterParams, paramsPatch, sameParams, addBookmark, removeBookmark, setDefaults, paramsText, FILTER_KEYS,
  DASH_THEMES, themeVars, mobileOrdered, mobileCards, mobileMove, mobileToggleHidden, shareUsersOf, copyOf,
} from '../wfDashLayout.js';
import { DASH_CARDS, newCard, cardError, defKeysNeeded, isDecoCard, needsProd } from '../wfDash.js';

test('ผัง 12 ช่อง: การ์ดเก่า w 1–3 = 4/8/12 ช่อง (หน้าตาเท่าเดิม) · cw ใหม่ชนะ · ค่าพังไม่ทำผังพัง', () => {
  assert.equal(cardSpan({ w: 1 }), 4);
  assert.equal(cardSpan({ w: 2 }), 8);
  assert.equal(cardSpan({ w: 3 }), 12);
  assert.equal(cardSpan({}), 4);
  assert.equal(cardSpan({ w: 9 }), 12);
  assert.equal(cardSpan({ w: 2, cw: 5 }), 5);
  assert.equal(cardSpan({ w: 2, cw: 13 }), 8);
  assert.equal(cardSpan({ w: 2, cw: 'x' }), 8);
  const c = withSpan({ id: 'a', w: 1 }, 6);
  assert.deepEqual([c.cw, c.w], [6, 2]);
  assert.equal(withSpan({}, 1).cw, 2, 'แคบสุด 2 ช่อง');
  assert.equal(withSpan({}, 40).cw, 12);
});

test('ความสูง: ว่าง/0 = ตามเนื้อหา · ปัดทีละ 20 · ต่ำสุด 120 สูงสุด 1200 · กราฟสูงตามการ์ด', () => {
  assert.equal(cardH({}), null);
  assert.equal(cardH({ h: 0 }), null);
  assert.equal(cardH({ h: 333 }), 340);
  assert.equal(cardH({ h: 50 }), 120);
  assert.equal(cardH({ h: 5000 }), 1200);
  assert.equal(withH({ h: 300 }, 0).h, null);
  assert.equal(chartHOf(null), null);
  assert.equal(chartHOf(420), 270);
  assert.equal(chartHOf(140), 100, 'กราฟเตี้ยสุด 100');
});

test('ลากมุม: ระยะลาก → ช่องที่ใกล้สุด + สูงปัด 20', () => {
  /* 1 ช่อง 60px ช่องไฟ 12 ⇒ 4 ช่อง = 276px · ลากขวา 72 = +1 ช่อง */
  assert.deepEqual(resizeTo({ span: 4, h: 300, dx: 72, dy: 0, colW: 60, gap: 12 }), { cw: 5, h: 300 });
  assert.deepEqual(resizeTo({ span: 4, h: 300, dx: 30, dy: 31, colW: 60, gap: 12 }), { cw: 4, h: 340 });
  assert.deepEqual(resizeTo({ span: 4, h: 300, dx: -1000, dy: -1000, colW: 60, gap: 12 }), { cw: 2, h: 120 });
  assert.deepEqual(resizeTo({ span: 4, h: 300, dx: 5000, dy: 0, colW: 60, gap: 12 }), { cw: 12, h: 300 });
});

test('settings ของแถวเก่า/พัง = ค่าว่างใช้ได้ · ตัดหน้า/ชุดที่ไม่มี id · ธีมไม่รู้จัก = ค่าเดิม', () => {
  const e = normSettings(undefined);
  assert.deepEqual(e, { pages: [], bookmarks: [], defaults: null, theme: '', mobile: { order: [], hidden: [] } });
  assert.deepEqual(normSettings([]).pages, []);
  const s = normSettings({ pages: [{ id: 'a', name: ' หน้า A ' }, { id: 'a', name: 'ซ้ำ' }, { name: 'ไม่มี id' }, { id: 'b' }],
    bookmarks: [{ id: 'x', name: 'กะเช้า', params: { shift: 'day', evil: '1', from: 3 } }, { id: 'y', name: '  ' }],
    defaults: { scale: 'week', foo: 'bar' }, theme: 'neon', mobile: { order: ['c1', 'c1', 5], hidden: 'c2' } });
  assert.deepEqual(s.pages, [{ id: 'a', name: 'หน้า A' }, { id: 'b', name: 'หน้า' }]);
  assert.deepEqual(s.bookmarks, [{ id: 'x', name: 'กะเช้า', params: { shift: 'day' } }], 'เก็บเฉพาะคีย์ตัวกรองที่เป็นข้อความ');
  assert.deepEqual(s.defaults, { scale: 'week' });
  assert.equal(s.theme, '');
  assert.deepEqual(s.mobile, { order: ['c1'], hidden: [] });
});

test('หลายหน้า: ไม่มีหน้า = ทุกการ์ด · การ์ดไม่ระบุ/หน้าหาย = หน้าแรก · เพิ่ม/เปลี่ยนชื่อ/ลบหน้า', () => {
  const cards = [{ id: 'a' }, { id: 'b', page: 'p2' }, { id: 'c', page: 'gone' }];
  assert.equal(cardsOfPage(cards, [], 'p2').length, 3);
  const pages = [{ id: 'p1', name: 'ภาพรวม' }, { id: 'p2', name: 'ผลิต' }];
  assert.deepEqual(cardsOfPage(cards, pages, '').map(c => c.id), ['a', 'c']);
  assert.deepEqual(cardsOfPage(cards, pages, 'p2').map(c => c.id), ['b']);
  assert.deepEqual(cardsOfPage(cards, pages, 'nope').map(c => c.id), ['a', 'c'], 'หน้าใน URL ไม่พบ = หน้าแรก');
  assert.equal(activePage([], 'x'), '');
  assert.equal(pageOfCard({ page: 'p2' }, pages), 'p2');
  assert.equal(onPage({ id: 'n' }, pages, 'p2').page, 'p2');
  assert.equal(onPage({ id: 'n' }, [], 'p2').page, undefined);

  const first = addPage({ theme: 'blue' });
  const s1 = normSettings(first.settings);
  assert.equal(s1.pages.length, 2, 'เพิ่มหน้าครั้งแรก = หน้า 1 (การ์ดเดิม) + หน้าใหม่');
  assert.equal(s1.pages[1].id, first.id);
  assert.equal(first.settings.theme, 'blue', 'ค่าอื่นใน settings ไม่หาย');
  assert.equal(normSettings(addPage(first.settings).settings).pages.length, 3);
  assert.equal(normSettings(renamePage(first.settings, first.id, 'ผลิต')).pages[1].name, 'ผลิต');

  const r = removePage({ pages }, cards, 'p1');
  assert.equal(r.removed, 2);
  assert.deepEqual(r.cards.map(c => [c.id, c.page]), [['b', 'p2']]);
  assert.deepEqual(r.settings.pages, [{ id: 'p2', name: 'ผลิต' }]);
  const only = removePage({ pages: [pages[0]] }, cards, 'p1');
  assert.equal(only.removed, 0, 'ลบหน้าสุดท้ายไม่ได้');
  /* ลบหน้าที่ 2: การ์ดไม่ระบุหน้า (เคยอยู่หน้าแรก) ยังอยู่หน้าแรกเดิม */
  const r2 = removePage({ pages: [...pages, { id: 'p3', name: 'x' }] }, cards, 'p2');
  assert.deepEqual(r2.cards.map(c => [c.id, c.page]), [['a', 'p1'], ['c', 'p1']]);
});

test('ตัวกรอง: อ่านจาก URL · แพตช์แทนทั้งชุด · เทียบชุด · บันทึก/ลบชุด · ค่าตั้งต้น · ข้อความสรุป', () => {
  const sp = new URLSearchParams('tab=dash&dash=x&scale=week&from=2026-12-01&shift=day&foo=1');
  assert.deepEqual(filterParamsOf(sp), { scale: 'week', from: '2026-12-01', shift: 'day' });
  assert.equal(hasFilterParams(sp), true);
  assert.equal(hasFilterParams(new URLSearchParams('tab=dash&dash=x')), false);
  assert.equal(hasFilterParams(new URLSearchParams('dash=x&pg=p2'), ['pg']), false);   // ลิงก์ที่ระบุแค่หน้า ยังได้ค่าตั้งต้น
  const patch = paramsPatch({ shift: 'night' });
  assert.equal(Object.keys(patch).length, FILTER_KEYS.length);
  assert.equal(patch.shift, 'night');
  assert.equal(patch.from, null, 'ค่าที่ไม่อยู่ในชุด = ล้างออกจาก URL');
  assert.equal(sameParams({ a: '1', shift: 'day' }, { shift: 'day' }), true);
  assert.equal(sameParams({ shift: 'day' }, { shift: 'day', line: 'L1' }), false);
  const a = addBookmark({}, ' กะเช้า L1 ', { shift: 'day', line: 'L1' });
  assert.ok(a.id);
  assert.deepEqual(normSettings(a.settings).bookmarks.map(b => b.name), ['กะเช้า L1']);
  assert.equal(addBookmark({}, '  ', {}).id, null, 'ไม่มีชื่อ = ไม่บันทึก');
  assert.deepEqual(normSettings(removeBookmark(a.settings, a.id)).bookmarks, []);
  assert.deepEqual(setDefaults({ theme: 'blue' }, { scale: 'week' }), { theme: 'blue', defaults: { scale: 'week' } });
  assert.equal(setDefaults({}, {}).defaults, null);
  assert.equal(paramsText({}), 'ค่าปกติ (เดือนนี้ ทุกไลน์ ทุกกะ)');
  assert.equal(paramsText({ from: '2026-12-01', to: '2026-12-07', line: 'L1', shift: 'day', pg: 'p2' },
    { pages: [{ id: 'p2', name: 'ผลิต' }], shiftLabel: (k) => (k === 'day' ? 'กะเช้า' : k) }), '2026-12-01 – 2026-12-07 · L1 · กะเช้า · หน้า ผลิต');
});

test('ธีม: ค่าเดิม = ไม่เปลี่ยนตัวแปร · ธีมอื่นใช้ token ของระบบเท่านั้น (ห้ามสีดิบ)', () => {
  assert.deepEqual(themeVars(''), {});
  assert.deepEqual(themeVars('nope'), {});
  const v = themeVars('blue');
  assert.equal(v['--accent'], 'var(--blue)');
  assert.equal(v['--dash-s1'], 'var(--blue)');
  for (const t of DASH_THEMES) {
    for (const c of [...(t.accent || []), ...t.series]) assert.match(c, /^var\(--[a-z0-9-]+\)$/, `${t.key}: ${c}`);
  }
});

test('มือถือ: ไม่ตั้ง = ลำดับหน้าคอม · ลำดับที่ตั้ง + ใบใหม่ต่อท้าย · ซ่อนได้ · ย้ายในหน้าเดียวไม่กระทบหน้าอื่น', () => {
  const cards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  assert.deepEqual(mobileOrdered(cards, undefined).map(c => c.id), ['a', 'b', 'c', 'd']);
  const m = { order: ['c', 'a', 'x'], hidden: ['b'] };
  assert.deepEqual(mobileOrdered(cards, m).map(c => c.id), ['c', 'a', 'b', 'd']);
  assert.deepEqual(mobileCards(cards, m).map(c => c.id), ['c', 'a', 'd']);
  const mv = mobileMove(m, [{ id: 'a' }, { id: 'c' }], 0, 1);   // หน้านี้มีแค่ a,c (ลำดับมือถือ c,a) → a,c
  assert.deepEqual(mv.order, ['a', 'c', 'x']);
  assert.deepEqual(mobileMove(m, cards, 0, 9).order, m.order, 'ย้ายเกินขอบ = ไม่เปลี่ยน');
  assert.deepEqual(mobileToggleHidden(m, 'b').hidden, []);
  assert.deepEqual(mobileToggleHidden(m, 'd').hidden, ['b', 'd']);
});

test('แชร์รายคน + สำเนา: สำเนาไม่พาการแชร์ไป · การ์ด/settings เป็นของใหม่ (แก้สำเนาไม่กระทบตัวจริง)', () => {
  assert.deepEqual(shareUsersOf({ share_users: ['u1', 'u1', null, 'u2'] }), ['u1', 'u2']);
  assert.deepEqual(shareUsersOf({}), []);
  const d = { id: 'x', name: 'ภาพรวม', description: 'd', cards: [{ id: 'k1', type: 'text', text: 'hi' }], settings: { theme: 'blue' },
    share_roles: ['leader'], share_sections: ['PD3'], share_users: ['u1'], created_by: 'me' };
  const c = copyOf(d);
  assert.equal(c.name, 'ภาพรวม (สำเนา)');
  assert.deepEqual([c.share_roles, c.share_sections, c.share_users], [[], [], []]);
  assert.equal(c.id, undefined);
  assert.equal(c.created_by, undefined);
  c.cards[0].text = 'changed';
  c.settings.theme = 'mono';
  assert.equal(d.cards[0].text, 'hi');
  assert.equal(d.settings.theme, 'blue');
});

test('การ์ดข้อความ/รูป: ไม่มีข้อมูล = ไม่โหลดใบงาน/ข้อมูลผลิต · ไม่มี error · ค่าตั้งต้นครบ', () => {
  const t = newCard('text');
  const i = newCard('image');
  assert.deepEqual([t.text, t.size, t.align], ['', 'm', 'left']);
  assert.deepEqual([i.src, i.fit, i.caption], ['', 'contain', '']);
  assert.equal(isDecoCard(t), true);
  assert.equal(cardError(t), null);
  assert.equal(cardError(i), null);
  assert.deepEqual(defKeysNeeded([t, i]), [], 'แดชบอร์ดที่มีแต่ข้อความ/รูป = ไม่ดึงใบงาน');
  assert.equal(needsProd([t, i]), false);
  assert.ok(DASH_CARDS.filter(m => m.deco).length === 2);
});

test('ตัวจัดหน้าหลายหน้า: ย้าย/แทรกในหน้าเดียว ไม่ทำให้การ์ดหน้าอื่นขยับ', async () => {
  const { reorderWithin, insertInPage } = await import('../wfDashLayout.js');
  const all = [{ id: 'a', page: 'p1' }, { id: 'x', page: 'p2' }, { id: 'b', page: 'p1' }, { id: 'c', page: 'p1' }];
  const page = all.filter(c => c.page === 'p1');
  assert.deepEqual(reorderWithin(all, [page[2], page[0], page[1]]).map(c => c.id), ['c', 'x', 'a', 'b']);
  const n = { id: 'n', page: 'p1' };
  assert.deepEqual(insertInPage(all, page, 0, n).map(c => c.id), ['n', 'a', 'x', 'b', 'c']);
  assert.deepEqual(insertInPage(all, page, 1, n).map(c => c.id), ['a', 'x', 'n', 'b', 'c']);
  assert.deepEqual(insertInPage(all, page, 9, n).map(c => c.id), ['a', 'x', 'b', 'c', 'n']);
  assert.deepEqual(insertInPage(all, [], 0, n).map(c => c.id), ['a', 'x', 'b', 'c', 'n']);
  assert.deepEqual(insertInPage([{ id: 'a' }, { id: 'z' }], [{ id: 'a' }], 5, n).map(c => c.id), ['a', 'n', 'z']);
});
