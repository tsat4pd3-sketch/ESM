import { useMemo, useState } from 'react';
import { CORE_SHELL } from '../utils/coreShell';
import { CrumbTrail } from './StdFilterBar';
import { ExtraToolSlot } from './Page';
import ClearFiltersBtn from './ClearFiltersBtn';
import useIsMobile from '../utils/useIsMobile';
import MobileFilterFold, { splitFilterChildren } from './MobileFilterFold';
import useLang from '../utils/useLang';   // 🌐 ป้ายช่วง/ย้อนหลัง/แท่งละ แปลที่จุดวาด
import { unitDays } from '../utils/i18n';
import {
  TIME_SCALES, TIME_PERIODS, ALL_FROM, scaleOf, matchPeriod, shiftPeriod, periodLabel,
  rangeDays, scaleWarning, periodRange, nextBucket, stepBucket, capBucket,
  bucketIndex, autoBucket,
} from '../utils/timeRange';

import { tr } from '../utils/i18n';
/* ══ ⏱️ TimeRangeBar — แถบกรองช่วงเวลามาตรฐาน ใช้เหมือนกันทุกหน้า (2026-09-23 · คำสั่ง user) ══
 *
 * *"ระบบการกรองช่วงเวลา อยากไห้เป็นมาตรฐานเดียวกัน มีเหมือนกันทุกหน้า คือ เลือกสเกลที่จะดู
 *   รายวัน สัปดาห์ เดือน ปี และกรอบเวลา และ scope 30วันย้อนหลัง 60 90 120"*
 *
 * เรียงซ้าย→ขวาตามลำดับที่คนคิด: **ดูช่วงไหน → เลื่อนช่วง → วันเป๊ะๆ → ของเฉพาะหน้า → โหลด**
 *   [วัน|สัปดาห์|เดือน|ไตรมาส|ปี|ทั้งหมด] [◀ «ธ.ค. 69» ▶] [จาก]–[ถึง] {children} [🔄]
 *   🗓️ 09/12 (คำสั่ง user): ถอด "ย้อนหลัง 30/60/90/120" · เพิ่มไตรมาส + ทั้งหมด + ◀ ▶ · กดปุ่มที่เลือกอยู่ซ้ำ = ทั้งหมด
 *      · ทุกหน้าเริ่มที่ "เดือน" (`useTimeRange`) · ทั้งหมดเปิดทุกหน้า (user เลือก "ยอมช้า") — หน้าต้องแบ่งหน้าดึงเอง
 *   แถวล่าง: แท่งละ [− ละเอียดขึ้น] «1 วัน» [หยาบลง +]   + คำเตือน/เพดานของจอนี้
 *
 * ── 🪜 บันไดความละเอียด (23/09) ────────────────────────────────────────────────────
 * *"อยากดูแบบเจาะวันโชว์สเกลชั่วโมง ดูสัปดาห์หรือเดือนสเกลรายวัน ดูรายปีสเกลเดือน"*
 * ปุ่มช่วง = "ดูช่วงไหน" · ขนาดแท่งไล่ลงมาเอง 1 ขั้น (สูตรอยู่ `utils/timeRange.js` ห้ามคิดในหน้า)
 *   · **ออโต้เป็นค่าเริ่มต้น แต่กด ละเอียดขึ้น/หยาบลง ทับได้** แล้วออโต้จะไม่มาทับซ้ำ (`nextBucket`)
 *   · **จอต้องเขียนว่าตอนนี้แท่งละอะไร** ไม่งั้นคนอ่านกราฟผิดโดยไม่รู้ตัว
 *   · `finest` = เพดานความละเอียดของ *ข้อมูลหน้านั้น* — จอที่ข้อมูลไม่มีเวลา (OEE = work_date+กะ)
 *     ส่ง `finest="day"` ⇒ ปุ่ม "วันนี้" ถูกซ่อน เพราะจะได้แท่งเดียว = กราฟหลอก
 *
 * ── กติกาที่ฝังไว้ อย่าไปรื้อ ────────────────────────────────────────────────────────
 * 1. **ปุ่มช่วง/ปุ่มย้อนหลังไม่ใช่ "โหมด"** — กดแล้วเติมวันลงช่อง จากนั้นคนแก้วันต่อได้ทันที
 *    ไฮไลต์แค่ตอนที่ช่วงตรงเป๊ะ (`matchPreset`/`matchPeriod`) ⇒ พอแก้วันเอง ปุ่มก็เลิกไฮไลต์เอง
 *    **ห้ามทำเป็น state แยก** (จะเกิดคำถาม "ทำไมกดวันแล้วเด้งกลับ")
 * 2. **สเกลที่ไม่เข้ากับช่วง = เตือน ไม่บล็อก** (`scaleWarning`) — บางทีคนตั้งใจดูแท่งเดียว
 *    แต่ต้องเขียนบนจอ **ห้ามวาดกราฟแท่งเดียวเฉยๆ แล้วปล่อยให้เข้าใจว่านั่นคือแนวโน้ม**
 * 3. **ส่วนที่หน้านั้นไม่ได้ใช้ ให้ซ่อน** (`scales={null}`) —
 *    หน้าที่ไม่ได้แบ่งถังเวลา เอาปุ่มขนาดแท่งมาโชว์ = ปุ่มตาย ซึ่งแย่กว่าไม่มีปุ่ม
 * 4. ช่อง `<input type="date">` **ต้องกำหนด width เอง** — `index.css` ตั้ง `input{width:100%}`
 *    ทั้งแอป ไม่กำหนดแล้วมันกินเต็มแถวแล้วดันปุ่มแตกบรรทัด (กับดักที่เคยกัดหลายหน้า)
 * 5. จำนวนวันที่เลือกอยู่ **เขียนให้เห็นเสมอ** — คนอ่าน "25/06 ถึง 23/09" แล้วบอกไม่ได้ว่ากี่วัน
 * 6. **`onView` ไม่ส่ง = ปุ่มช่วง/ขนาดแท่งไม่โผล่** (ต้องเขียน URL ทีเดียวทั้ง from+to+scale
 *    ไม่งั้นได้ประวัติ 2 ชั้น = กด Back ครั้งเดียวไม่กลับ) — หน้าเก่ายังทำงานเหมือนเดิมทุกอย่าง
 */

/* 2026-09-24 UI-STANDARD §2: สูงเท่าช่องกรองอื่น (--ctl-h) · ตัว/มุมจาก token เดียวกัน
   เดิมช่องวันที่ของแถบนี้สูง 29px วางข้าง dropdown ของหน้า 33–35px = แถบเดียวสูงไม่เท่ากัน */
const btnBase = {
  height: 'var(--ctl-h)', padding: '0 11px', borderRadius: 'var(--ctl-r)', fontSize: 'var(--ctl-fs)', fontWeight: 700,
  cursor: 'pointer', whiteSpace: 'nowrap', lineHeight: 1,
};

export default function TimeRangeBar({
  scale, from, to, today,
  onScale, onFrom, onTo, onPreset, onView,
  scales = TIME_SCALES.map(s => s.key),
  finest = 'day', coarsest = 'year', allFrom = ALL_FROM,
  periods, onReload, loading = false, note, children, style,
  /* 🧹 ปุ่มล้างตัวกรอง — มากับแถบเองทุกหน้า (22/10 · คำสั่ง user) · กฎอยู่ utils/filterReset.js */
  clearKeep, onClear, noClear = false,
  /* 📅 `onOff` = หน้านี้มีโหมด "ทุกวันที่" (คิวงานที่ยังไม่ปิด · 29/12) · `off` = ตอนนี้ไม่ได้กรองวัน ⇒ ช่องวันว่าง ห้ามโชว์ช่วงที่ไม่ได้ใช้จริง */
  off = false, onOff,
}) {
  const days = rangeDays(from, to);
  const showBucket = scales?.length > 0 && !!onView;
  const curPeriod = useMemo(() => matchPeriod(from, to, today, { allFrom }), [from, to, today, allFrom]);
  const warn = useMemo(() => (scales?.length ? scaleWarning(scale, from, to) : null), [scales, scale, from, to]);

  /* ปุ่มช่วงที่ "แท่งของมันละเอียดกว่าเพดานของจอนี้" = กดแล้วได้แท่งเดียว ⇒ ซ่อน ไม่ใช่โชว์ปุ่มหลอก
     (เช่น OEE ข้อมูลละเอียดสุดคือรายวัน ⇒ "วันนี้" ที่ควรได้ 24 แท่งชั่วโมง จะเหลือแท่งเดียว) */
  const periodList = useMemo(() => TIME_PERIODS.filter(p => (periods
    ? periods.includes(p.key)
    : (!showBucket || p.bucket == null || bucketIndex(p.bucket) >= bucketIndex(finest)))), [periods, finest, showBucket]);
  /* ค่าในช่องเลือก — ช่วงที่ตรงกับตัวเลือกที่จอนี้ซ่อน (เช่น OEE ไม่มี "วัน") = "กำหนดเอง"
     ไม่งั้น <select> โชว์ตัวเลือกแรกเงียบๆ = จอบอกช่วงที่ไม่ได้ดูอยู่จริง */
  const selPeriod = off ? 'off' : periodList.some(p => p.key === curPeriod) ? curPeriod : '';

  /** เปลี่ยนช่วง → ขนาดแท่งตามบันได (ออโต้เฉพาะตอนที่ค่าเดิมยังเป็นค่าออโต้อยู่) */
  const applyRange = (nf, nt, period = null) => {
    if (!nf || !nt) return;
    if (!onView) { if (nf !== from) onFrom?.(nf); if (nt !== to) onTo?.(nt); return; }
    const patch = { from: nf, to: nt };
    if (showBucket) {
      patch.scale = nextBucket({
        curBucket: scale, prevFrom: from, prevTo: to, from: nf, to: nt, period, finest, coarsest,
      });
    }
    onView(patch);
  };
  const setBucket = (dir) => {
    const nb = stepBucket(scale, dir, { finest, coarsest });
    if (nb !== scale) (onView || onScale)?.(onView ? { scale: nb } : nb);
  };

  const capped = capBucket(autoBucket(from, to), finest, coarsest) !== autoBucket(from, to);
  const finestLabel = scaleOf(finest)?.short;

  /* 📱 มือถือ: พับทั้งแถบ (ช่วงเวลา + ตัวกรองของหน้า) เหลือแถบเดียว "🔎 ตัวกรอง · 15/09–14/10 (30 วัน)"
     ช่องค้นหา + ของหลัง spacer (จำนวน/ปุ่มหลัก) โชว์เสมอ · คำเตือนสเกลไม่พับ (กฎ: เตือนต้องเห็น)
     จอคอม: `rows` ได้ children ครบ แล้ว render เหมือนเดิมเป๊ะ (docs/MOBILE-UX-STANDARD.md §2 ข้อ 3) */
  const isMobile = useIsMobile();
  const [first, setFirst] = useState(false);
  const { tr } = useLang();
  /* children เป็นฟังก์ชันได้ = หน้าเลือกเองว่าช่องวันที่อยู่ตรงไหน (เช่น ในตัวกรองเพิ่มเติม) · จอคอมเท่านั้น มือถือพับทั้งแถบอยู่แล้ว (29/12) */
  const placed = typeof children === 'function';
  const split = isMobile ? splitFilterChildren(placed ? children(null) : children) : null;
  const dm = (d) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '—');
  const time = (<>
        {periodList.length > 0 && (
          <select value={selPeriod} aria-label={tr('ช่วงที่ดู')} data-period-select="1"
            onChange={e => { const k = e.target.value; if (k === 'off') { onOff?.(); return; } const r = k && periodRange(k, today, { allFrom }); if (r) applyRange(r.from, r.to, k); }}
            style={{ fontWeight: 700 }}>
            {(off || onOff) && <option value="off">{tr('ทุกวันที่')}</option>}
            {!selPeriod && <option value="">{tr('กำหนดเอง')}</option>}
            {periodList.map(p => <option key={p.key} value={p.key}>{tr(p.label)}</option>)}
          </select>
        )}

        {/* ◀ ▶ เลื่อนทีละ 1 ช่วงของชนิดที่เลือกอยู่ (เดือนก่อน/ไตรมาสก่อน …) — ถัดไปเลยวันนี้ = ปิด */}
        {!off && curPeriod && curPeriod !== 'all' && (() => {
          const prev = shiftPeriod(curPeriod, from, -1, today);
          const next = shiftPeriod(curPeriod, from, 1, today);
          const arrow = (r, label, aria) => (
            <button disabled={!r} aria-label={aria} title={aria}
              onClick={() => r && applyRange(r.from, r.to, curPeriod)}
              style={{ ...btnBase, padding: '0 9px', background: 'var(--bg3)', color: 'var(--text)',
                border: '1px solid var(--border2)', opacity: r ? 1 : 0.4, cursor: r ? 'pointer' : 'not-allowed' }}>{label}</button>
          );
          return (
            <div style={{ display: 'flex', gap: 4, alignItems: 'center' }} data-period-nav="1">
              {arrow(prev, '◀', tr('ช่วงก่อนหน้า'))}
              <span style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--accent)', minWidth: 64, textAlign: 'center' }}>
                {periodLabel(curPeriod, from, to)}
              </span>
              {arrow(next, '▶', tr('ช่วงถัดไป'))}
            </div>
          );
        })()}

        {/* flexWrap: วันที่ 2 ช่อง (150px) + ป้าย + "(30 วัน)" ≈ 388px > จอ handheld 360px ⇒ ตัวนับวันโดนตัดขอบ (15/10) */}
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <input type="date" value={off ? '' : from || ''} max={to || undefined}
            onChange={e => applyRange(e.target.value, to)} aria-label={tr('ตั้งแต่วันที่')} />
          <span className="filter-label">{tr('ถึง')}</span>
          <input type="date" value={off ? '' : to || ''} min={off ? undefined : from || undefined}
            onChange={e => applyRange(from, e.target.value)} aria-label={tr('ถึงวันที่')} />
          {days != null && !off && (
            <span className="filter-count">
              ({days.toLocaleString()} {unitDays(days)})
            </span>
          )}
        </div>
  </>);
  const rows = (kids) => (<>
      <div className="trb-row">
        {/* 11/12 (คำสั่ง user "ไม่ต้องการปุ่มเยอะๆ" · เทียบรูป ก/ข แล้วเลือก ข): ช่วงที่ดู = ช่องเลือกช่องเดียว
            ไม่ใช่ปุ่ม 6 ปุ่ม — ปุ่มกว้างจนหน้าที่ตัวกรองเยอะตกเป็น 2 แถว · ขนาดช่องมาจาก `.filter-bar select` (token)
            · ช่วงที่พิมพ์วันเอง (ไม่ตรงช่วงไหน) = ตัวเลือก "กำหนดเอง" ห้ามโชว์ช่วงที่ไม่ได้ดูอยู่จริง */}
        {(!placed || isMobile) && time}

        {kids}

        {onReload && (
          <button onClick={onReload} disabled={loading}
            style={{ ...btnBase, background: 'var(--bg3)', color: 'var(--text)', border: '1px solid var(--border2)', opacity: loading ? 0.6 : 1 }}>
            {loading ? `⏳ ${tr('กำลังโหลด…')}` : `🔄 ${tr('โหลด')}`}
          </button>
        )}
        {/* 10/12 (คำสั่ง user): note อยู่ท้ายแถวชิดขวา ไม่เปิดแถวใหม่เพื่อรองรับ ⓘ ตัวเดียว · ยาวค่อยตกบรรทัดเอง */}
        {note && <span style={{ marginLeft: 'auto', fontSize: 11.5, color: 'var(--muted)', lineHeight: 1.6 }}>{note}</span>}
      </div>

      {showBucket && (
        <div className="trb-row">
          <span className="filter-label">{tr('แท่งละ')}</span>
          <button onClick={() => setBucket(-1)} disabled={scale === finest}
            style={{ ...btnBase, height: 28, padding: '0 9px', background: 'var(--bg3)', color: 'var(--text)',
              border: '1px solid var(--border2)', opacity: scale === finest ? 0.4 : 1 }}
            title={tr('ละเอียดขึ้น 1 ขั้น')}>− {tr('ละเอียดขึ้น')}</button>
          <span style={{
            fontSize: 12.5, fontWeight: 700, color: 'var(--accent)', minWidth: 74, textAlign: 'center',
          }}>1 {tr(scaleOf(scale)?.short) || '—'}</span>
          <button onClick={() => setBucket(1)} disabled={scale === coarsest}
            style={{ ...btnBase, height: 28, padding: '0 9px', background: 'var(--bg3)', color: 'var(--text)',
              border: '1px solid var(--border2)', opacity: scale === coarsest ? 0.4 : 1 }}
            title={tr('หยาบลง 1 ขั้น')}>{tr('หยาบลง +')}</button>
          {/* กฎความซื่อสัตย์: ละเอียดกว่านี้ไม่ได้ ต้องบอกว่าทำไม ห้ามให้คนกดแล้วงงว่าปุ่มเสีย */}
          {capped && finest !== 'hour' && (
            <span style={{ fontSize: 11.5, color: 'var(--muted)' }}>
              · {tr("จอนี้ละเอียดสุดได้ราย")}{finestLabel} ({tr("ข้อมูลต้นทางไม่ได้เก็บเวลาที่ละเอียดกว่านี้")})
            </span>
          )}
        </div>
      )}

      {/* เตือนเท่านั้น — ไม่บล็อก ไม่แก้สเกลให้เอง (ข้อ 2 ด้านบน) */}
      {warn && !isMobile && (
        <div style={{ fontSize: 11.5, color: 'var(--amber)', lineHeight: 1.6 }}>⚠️ {warn}</div>
      )}
  </>);

  if (isMobile) {
    return (
      <div className="filter-bar trb" style={style}>
        <MobileFilterFold search={split.search} tail={split.tail}
          summary={off ? tr('ทุกวันที่') : `${dm(from)}–${dm(to)}${days != null ? ` (${days.toLocaleString()} ${tr("วัน")})` : ''}`}>
          {rows(split.fold)}
        </MobileFilterFold>
        {warn && <div style={{ fontSize: 11.5, color: 'var(--amber)', lineHeight: 1.6 }}>⚠️ {warn}</div>}
        {!noClear && <ClearFiltersBtn keep={clearKeep} onClear={onClear} />}
      </div>
    );
  }
  /* 🧭 แถวตัวกรองแรกของหน้า = ถือเส้นทางหน้า (UI §6.74 · แบบเดียวกับ FilterBar) */
  const trail = CORE_SHELL && !isMobile && first;
  return (
    <div className={`filter-bar trb${trail ? ' has-trail' : ''}`} style={style}>
      {trail && <CrumbTrail />}
      {rows(placed ? children(time) : children)}
      {!noClear && <ClearFiltersBtn keep={clearKeep} onClear={onClear} />}
      {!isMobile && <ExtraToolSlot onOwner={setFirst} />}
    </div>
  );
}

