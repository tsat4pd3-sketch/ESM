/* ══ 📅 แผนภูมิแท่งเวลาแผนงานกิจกรรม `<PlanGantt>` (2026-11-28 · คำสั่ง user "สร้างแผนงาน · กิจกรรมอื่นต้องมีด้วย" — แบบเว็บ TSAT4 Activity) ══
   ซ้าย: ลำดับ · รายการ · ผู้รับผิดชอบ · % (จุดสีตามสถานะ) · ข้อหลักกดย่อ/ขยายข้อย่อยได้
   ขวา: 12 เดือน × 4 สัปดาห์ · แท่งบน (อ่อน) = แผน · แท่งล่าง (เข้ม) = ทำจริง ถึงวันเสร็จ/วันนี้ · ส่วนเลยวันจบ = แดง · เส้นแดง = วันนี้
   ป้ายข้างแท่ง = ช่วงวันที่ · สถานะเทียบแผน (สูตรกลาง `utils/planTasks.js` · ตำแหน่งแท่ง `utils/planGantt.js`)
   · ความสูงพอดีจอ (useFitHeight) · หัวตารางค้าง · ใช้ทุกกิจกรรม (5S · Smart Factory · กิจกรรมอื่น) — ห้ามวาด Gantt เองในหน้า
   · 08/12 ของกลาง "กราฟแผนงาน" ทั้งระบบ: `axis={{ start, end }}` = แกนช่วงวันข้ามปี (NPI Tooling) · ไม่ส่ง = ปี 48 สัปดาห์แบบเดิมเป๊ะ
     `statusOf(row)` → { tone, text } = โมดูลที่มีเจ้าของกฎไฟสีเอง (NPI `stepLight`/`toolingRollup`) **ห้ามแทนด้วย planStatus**
     `derive={false}` = ข้อหลักใช้ค่าของตัวเอง · `defaultClosed` = เริ่มแบบพับ · `legend`/`legendNote` · `tipRows(row)` = แถวเพิ่มใน PlanTip */
import useIsMobile from '../utils/useIsMobile';
import { useEffect, useMemo, useState } from 'react';
import useFitHeight from '../utils/useFitHeight';
import { tr } from '../utils/i18n';
import { fmtDate, monthsShort, yearDisplay } from '../utils/dateFormat';
import { taskTree } from '../utils/planTasks.js';
import { STATUS_LEGEND, axisCols, axisMonths, barsOf, todayCol } from '../utils/planGantt.js';
import PlanTip from './PlanTip';

/* 08/12 user เคาะ "สีแถบเป็นสีกลาง" — แท่งแผน/ทำจริง = สีกลางสีเดียว (เดิมสลับสีตามข้อหลัก ⇒ อ่านเป็นสถานะได้) · สีมีความหมายเหลือแค่ แดง = เลยกำหนด (UI §6.17) */
const BAR = 'text2';
const LEFT_W = 470;      // กว้างฝั่งรายการ (px)
const ROW_H = 40;
const HEAD_H = 52;
const toneVar = (t) => (t === 'muted' ? 'var(--border2)' : `var(--${t})`);

/* เส้นแบ่งเดือนในแถว — ปี = พื้นหลังซ้ำ 12 ช่องแบบเดิม · ช่วงวัน = เดือนกว้างไม่เท่ากัน ⇒ วาดเส้นที่ต้นเดือน */
const gridBg = (ranged) => (ranged ? {} : { backgroundImage: 'linear-gradient(to right, var(--core-grid) 1px, transparent 1px)', backgroundSize: `calc(100% / 12) 100%` });
function MonthLines({ list, pct }) {
  return list.map(m => <div key={`${m.y}-${m.m}`} aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: pct(m.from), width: 1, background: 'var(--core-grid)' }} />);
}
/** ปีบนแกน: [{ y, n (จำนวนวัน) }] */
const yearSegs = (list) => list.reduce((a, m) => {
  const last = a[a.length - 1], n = m.to - m.from + 1;
  if (last && last.y === m.y) last.n += n; else a.push({ y: m.y, n });
  return a;
}, []);

function Bars({ row, axis, today, color, statusText, noDateText }) {
  const b = barsOf(row, axis, today);
  if (!b.plan) {
    /* `noDateText` = โมดูลที่ต้องบอกว่า "ยังไม่มีวันแผน" (NPI) · ไม่ส่ง = ว่างแบบเดิม */
    return noDateText && !(row.start_date && row.end_date)
      ? <div style={{ position: 'absolute', left: 8, top: 0, bottom: 0, display: 'flex', alignItems: 'center', fontSize: 12, color: 'var(--muted)' }}>{noDateText}</div>
      : null;
  }
  const WEEKS = axisCols(axis);   // ชื่อเดิม = จำนวนช่องของแกน (ปี = 48)
  const pct = (c) => `${(c / WEEKS) * 100}%`;
  const room = Math.ceil(WEEKS / 4);   // ปี = 12 ช่องเท่าเดิม
  const label = `${fmtDate(row.start_date)} – ${fmtDate(row.end_date)}${statusText ? ` · ${tr(statusText)}` : ''}`;
  // 30/11 user "แกนกราฟเรียวไป ขยายให้อ้วนกว่านี้" ⇒ แท่ง 9-10px → 14px · แถวคง 40 (user "ช่องแถวเท่าเดิม ขยายแค่กราฟ")
  //   + ป้ายวางหลัง "ปลายที่ไกลสุด" ของแผน/ทำจริง (เดิมวางหลังแท่งทำจริงที่สั้นกว่า ⇒ ทับแท่งแผน)
  const far = Math.max(b.plan.to, b.actual?.to ?? -1, b.late?.to ?? -1);
  const near = Math.min(b.plan.from, b.actual?.from ?? WEEKS, b.late?.from ?? WEEKS);
  const roomR = WEEKS - 1 - far >= room, roomL = near >= room;
  const place = roomR ? { left: `calc(${pct(far + 1)} + 6px)` }
    : roomL ? { right: `calc(${pct(WEEKS - near)} + 6px)`, textAlign: 'right' }
    : null;   // ไม่มีที่ทั้ง 2 ข้าง (แผนเกือบทั้งปี) = เขียนป้ายในแท่งแผน · % มีที่คอลัมน์ซ้ายแล้ว
  return (
    <>
      {/* แผน (บน · อ่อน) */}
      <div style={{ position: 'absolute', top: 4, height: 14, left: pct(b.plan.from), width: pct(b.plan.to - b.plan.from + 1), borderRadius: 7,
        background: 'var(--card)', border: `1.5px solid ${toneVar(color)}`, opacity: 0.85 }}>
        <div style={{ position: 'absolute', inset: 0, background: toneVar(color), opacity: 0.22, borderRadius: 6 }} />
      </div>
      {/* ทำจริง (ล่าง · เข้ม) + ส่วนช้า (แดง) */}
      {b.actual && <div style={{ position: 'absolute', top: 21, height: 14, left: pct(b.actual.from), width: pct(b.actual.to - b.actual.from + 1), borderRadius: 7, background: toneVar(color) }} />}
      {b.late && <div style={{ position: 'absolute', top: 21, height: 14, left: pct(b.late.from), width: pct(b.late.to - b.late.from + 1), borderRadius: 7, background: 'var(--red)' }} />}
      {/* ป้าย: ช่วงวัน · สถานะ + % ใต้ป้าย */}
      {place ? (
        <div style={{ position: 'absolute', top: 3, fontSize: 11.5, lineHeight: '16px', color: 'var(--text2)', whiteSpace: 'nowrap', pointerEvents: 'none', zIndex: 2, ...place }}>
          {label}
          {(b.actual || b.late) && <div style={{ fontWeight: 700, color: 'var(--text)' }}>{Number(row.progress) || 0}%</div>}
        </div>
      ) : (
        <div style={{ position: 'absolute', top: 4, height: 14, left: `calc(${pct(b.plan.from)} + 10px)`, right: `calc(${pct(WEEKS - b.plan.to - 1)} + 10px)`,
          fontSize: 11.5, lineHeight: '14px', color: 'var(--text)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', pointerEvents: 'none', zIndex: 2 }}>
          {label}
        </div>
      )}
    </>
  );
}


/**
 * @param {{ rows: object[], year: number, today: string, ownerOf?: (r) => string, empty?: string, query?: string }} p
 */
/* `selected` / `onSelect(id)` / `onOpen(row)` (29/11 · คำสั่ง user "แผนงานต้องเพิ่ม แก้ไข ลบได้"): คลิกแถว = เลือก (ไฮไลต์) · ดับเบิลคลิก = แก้ไข
   ไม่ส่ง = ดูอย่างเดียว */
export default function PlanGantt({ rows, year, axis: axisProp, today, ownerOf = (r) => r.owner_name || r.owner_code || '-', empty, query = '', selected = null, onSelect, onOpen,
  statusOf, derive = true, defaultClosed = false, legend = STATUS_LEGEND, legendNote, tipRows, noDateText, onWeek, marks }) {
  const axis = axisProp ?? year;
  const ranged = axis != null && typeof axis === 'object';
  const WEEKS = axisCols(axis);
  const pct = (c) => `${(c / WEEKS) * 100}%`;
  const mList = axisMonths(axis);   // ≤ 24 เดือน · คิดสดทุกรอบถูกกว่าดูแล deps ของ object
  /* ช่องที่ถูกกดสลับจากค่าเริ่ม (defaultClosed = กดแล้วกาง · ปกติ = กดแล้วพับ) */
  const [flipped, setClosed] = useState(() => new Set());
  const closed = { has: (id) => (defaultClosed ? !flipped.has(id) : flipped.has(id)) };
  /* 📝 26/12 มือถือ: ฝั่งรายการ 470px กว้างกว่าจอ = เลื่อนไปไม่ถึงช่วงเวลา → หน้าที่คลิกช่วงเวลาได้ย่อฝั่งรายการ (ผู้รับผิดชอบดูในการ์ดลอย) */
  const slim = useIsMobile() && !!onWeek;
  const LEFT = slim ? 196 : LEFT_W;
  const leftCols = slim ? '34px 1fr 50px' : '56px 1fr 130px 54px';
  const [tip, setTip] = useState(null);   // 💬 ชี้แถว = การ์ดลอย (PlanTip) แทน title เบราว์เซอร์
  const [fitRef, fitH] = useFitHeight(0, 300);
  const months = monthsShort();
  const tree = useMemo(() => taskTree(rows, { derive }), [rows, derive]);
  const needle = query.trim().toLowerCase();
  const hit = (r) => !needle || `${r.title} ${ownerOf(r)} ${r.note || ''}`.toLowerCase().includes(needle);
  const flat = [];
  tree.forEach(({ row, kids }, gi) => {
    const kidsShown = kids.filter(hit);
    if (!hit(row) && !kidsShown.length) return;
    flat.push({ r: row, head: true, no: String(row.sort_no), gi, kids: kids.length });
    if (!closed.has(row.act_task)) (needle ? kidsShown : kids).forEach(k => flat.push({ r: k, head: false, no: `${row.sort_no}.${k.sort_no}`, gi }));
  });
  const tc = todayCol(today, axis);
  /* มือถือเห็นทีละ ~2–3 เดือน → เปิดมา/บันทึกแล้วกลับมา = เลื่อนไปที่ช่วงวันนี้ให้เลย */
  const hasRows = rows.length > 0;
  useEffect(() => {
    const el = fitRef.current;
    if (slim && el && tc != null) el.scrollLeft = (tc / WEEKS) * (el.scrollWidth - LEFT) - (el.clientWidth - LEFT) / 2;
  }, [slim, tc, hasRows, fitRef, WEEKS, LEFT]);
  const toggle = (id) => setClosed(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const cell = { borderTop: '1px solid var(--border)', height: ROW_H, display: 'flex', alignItems: 'center', fontSize: 13, padding: '0 8px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' };
  /* 29/11 หัวตาราง = ธีม Core เดียวกับ th ทุกตาราง (การ์ด + เขียวแบรนด์จาง --core-head · ตัวอักษรเข้ม) — user "ทำไมยังมีกลุ่มที่ยังไม่เหมือน" */
  const headCell = { position: 'sticky', top: 0, zIndex: 3, backgroundColor: 'var(--card)', backgroundImage: 'linear-gradient(var(--core-head), var(--core-head))', fontSize: 12, fontWeight: 700, color: 'var(--text)' };

  if (!rows.length) return <div style={{ fontSize: 13, color: 'var(--muted)', padding: 16 }}>{empty || tr('ยังไม่มีแผนงาน')}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div ref={fitRef} style={{ border: '1px solid var(--border)', borderRadius: 'var(--r-md)', background: 'var(--card)', overflow: 'auto', ...(fitH != null ? { height: fitH } : { maxHeight: '70vh' })   /* 29/11: เดิม −44 ซ้ำกับตำนานที่ useFitHeight หักให้แล้ว ⇒ ใต้ตำนานว่าง (user ลูกศรแดง) */ }}>
        {/* 29/11 (user "ไม่มีเส้นขอบตาราง" ใต้แถวสุดท้าย): กล่องใน = flex คอลัมน์สูงเต็มกรอบ · แถวเติมท้าย (flex:1) ลากเส้นแบ่งฝั่งรายการ +
            เส้นเดือน + เส้นวันนี้ ต่อลงไปถึงก้นกรอบ ⇒ ตารางดูครบแม้มีไม่กี่แถว */}
        <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100%', minWidth: LEFT + 820 }}>
        <div style={{ display: 'grid', gridTemplateColumns: `${LEFT}px minmax(820px, 1fr)`, minWidth: LEFT + 820 }}>
          {/* หัวฝั่งซ้าย */}
          <div style={{ ...headCell, left: 0, zIndex: 4, height: HEAD_H, display: 'grid', gridTemplateColumns: leftCols, alignItems: 'center', borderRight: '1px solid var(--core-head-line)', borderBottom: '1px solid var(--core-head-line)' }}>
            <span style={{ padding: '0 8px' }}>{tr('ลำดับ')}</span><span style={{ padding: '0 8px' }}>{tr('รายการ')}</span>{!slim && <span style={{ padding: '0 8px' }}>{tr('ผู้รับผิดชอบ')}</span>}<span style={{ padding: '0 8px', textAlign: 'right' }}>%</span>
          </div>
          {/* หัวฝั่งขวา: เดือน + สัปดาห์ */}
          <div style={{ ...headCell, height: HEAD_H, borderBottom: '1px solid var(--core-head-line)' }}>
            {ranged ? (
              /* แกนช่วงวัน: แถวบน = ปี · แถวล่าง = เดือน (กว้างตามจำนวนวันจริง) */
              <>
                <div style={{ display: 'grid', gridTemplateColumns: yearSegs(mList).map(g => `${g.n}fr`).join(' '), height: 26, alignItems: 'center', borderBottom: '1px solid var(--core-head-line)' }}>
                  {yearSegs(mList).map(g => <div key={g.y} style={{ textAlign: 'center', borderLeft: '1px solid var(--core-head-line)' }}>{yearDisplay(g.y)}</div>)}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: mList.map(m => `${m.to - m.from + 1}fr`).join(' '), height: 26, alignItems: 'center' }}>
                  {mList.map(m => <div key={`${m.y}-${m.m}`} style={{ textAlign: 'center', fontWeight: 500, color: 'var(--text2)', borderLeft: '1px solid var(--core-head-line)', overflow: 'hidden', whiteSpace: 'nowrap' }}>{months[m.m - 1]}</div>)}
                </div>
              </>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(12, 1fr)', height: 26, alignItems: 'center', borderBottom: '1px solid var(--core-head-line)' }}>
                  {months.map(m => <div key={m} style={{ textAlign: 'center', borderLeft: '1px solid var(--core-head-line)' }}>{m}</div>)}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: `repeat(${WEEKS}, 1fr)`, height: 26, alignItems: 'center' }}>
                  {Array.from({ length: WEEKS }, (_, i) => <div key={i} style={{ textAlign: 'center', fontWeight: 500, color: 'var(--text2)', borderLeft: i % 4 === 0 ? '1px solid var(--core-head-line)' : 'none' }}>{(i % 4) + 1}</div>)}
                </div>
              </>
            )}
          </div>
          {/* แถว */}
          {flat.map(({ r, head, no, kids }) => {
            const color = BAR;
            const st = barsOf(r, axis, today);
            const own = statusOf ? statusOf(r) : null;
            const tone = own ? own.tone : st.tone, stText = own ? own.text : st.status.text;
            return (
              <div key={r.act_task} style={{ display: 'contents', cursor: onSelect ? 'pointer' : undefined }}
                onClick={onSelect ? () => onSelect(selected === r.act_task ? null : r.act_task) : undefined}
                onDoubleClick={onOpen ? () => onOpen(r) : undefined}
                onMouseMove={(e) => setTip({ x: e.clientX, y: e.clientY, row: r, owner: ownerOf(r), no, tone, status: stText, color, rows: tipRows ? tipRows(r) : null })}
                onMouseLeave={() => setTip(null)}>
                <div style={{ position: 'sticky', left: 0, zIndex: 2, backgroundColor: 'var(--card)', backgroundImage: selected === r.act_task ? 'linear-gradient(var(--accent-dim), var(--accent-dim))' : undefined, display: 'grid', gridTemplateColumns: leftCols, borderRight: '1px solid var(--core-grid)',
                  boxShadow: selected === r.act_task ? 'inset 3px 0 0 var(--accent)' : undefined, cursor: onSelect ? 'pointer' : undefined }}>
                  <div style={cell}>{no}</div>
                  <div style={{ ...cell, fontWeight: head ? 700 : 400, paddingLeft: head ? 8 : 22 }}>
                    {head && kids > 0 && (
                      <button type="button" onClick={(e) => { e.stopPropagation(); toggle(r.act_task); }} aria-label={tr(closed.has(r.act_task) ? 'แสดงข้อย่อย' : 'ซ่อนข้อย่อย')}
                        style={{ border: 'none', background: 'none', cursor: 'pointer', color: 'var(--muted)', padding: '0 4px 0 0', fontSize: 11 }}>{closed.has(r.act_task) ? '▸' : '▾'}</button>
                    )}
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.title}</span>
                  </div>
                  {!slim && <div style={{ ...cell, color: 'var(--text2)' }}>{ownerOf(r)}</div>}
                  <div style={{ ...cell, justifyContent: 'flex-end', gap: 5, fontWeight: 700, color: tone === 'red' ? 'var(--red)' : 'var(--text)' }}>
                    <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: '50%', background: toneVar(tone), flexShrink: 0 }} />{Number(r.progress) || 0}
                  </div>
                </div>
                {/* 📝 26/12 `onWeek(row, ช่องสัปดาห์)` = คลิกช่วงเวลา (อัพเดทสถานะ) · `marks` = จุดของสัปดาห์ที่อัพเดทแล้ว · ไม่ส่ง = เหมือนเดิม */}
                <div data-plan-lane={r.act_task} onClick={onWeek ? (e) => { e.stopPropagation(); setTip(null); const b = e.currentTarget.getBoundingClientRect(); onWeek(r, Math.max(0, Math.min(WEEKS - 1, Math.floor(((e.clientX - b.left) / b.width) * WEEKS)))); } : undefined}
                  onDoubleClick={onWeek ? (e) => e.stopPropagation() : undefined}
                  style={{ position: 'relative', isolation: 'isolate', height: ROW_H, borderTop: '1px solid var(--border)', cursor: onSelect || onWeek ? 'pointer' : undefined,
                  ...(selected === r.act_task ? { backgroundColor: 'var(--accent-dim)' } : null),
                  ...gridBg(ranged) }}>
                  {ranged && <MonthLines list={mList} pct={pct} />}
                  {tc != null && <div aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: pct(tc + 0.5), width: 2, background: 'var(--red)', zIndex: 1, opacity: 0.85 }} />}
                  <Bars row={r} axis={axis} today={today} color={color} statusText={stText} noDateText={noDateText} />
                  {(marks?.get(r.act_task) || []).map(k => (
                    <span key={k.col} aria-label={`${tr('อัพเดท')} ${k.n} ${tr('ครั้ง')}`} style={{ position: 'absolute', top: 21, left: pct(k.col + 0.5), width: 14, height: 14, marginLeft: -7, borderRadius: '50%', zIndex: 2,
                      background: 'var(--blue)', border: '3px solid var(--card)', boxShadow: '0 0 0 1px var(--border2)', boxSizing: 'border-box', pointerEvents: 'none' }} />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
        <div aria-hidden="true" style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: `${LEFT}px minmax(820px, 1fr)` }}>
          <div style={{ position: 'sticky', left: 0, zIndex: 2, background: 'var(--card)', borderRight: '1px solid var(--core-grid)', borderTop: '1px solid var(--border)' }} />
          <div style={{ position: 'relative', borderTop: '1px solid var(--border)', ...gridBg(ranged) }}>
            {ranged && <MonthLines list={mList} pct={pct} />}
            {tc != null && <div style={{ position: 'absolute', top: 0, bottom: 0, left: pct(tc + 0.5), width: 2, background: 'var(--red)', zIndex: 1, opacity: 0.85 }} />}
          </div>
        </div>
        </div>
      </div>
      <PlanTip tip={tip} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 16px', fontSize: 12, color: 'var(--text2)', alignItems: 'center' }}>
        {legend.map(l => <span key={l.tone} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span style={{ width: 9, height: 9, borderRadius: '50%', background: toneVar(l.tone) }} />{tr(l.label)}</span>)}
        {marks && <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden="true" style={{ width: 14, height: 14, borderRadius: '50%', boxSizing: 'border-box', background: 'var(--blue)', border: '3px solid var(--card)', boxShadow: '0 0 0 1px var(--border2)' }} />{tr('มีการอัพเดท')}</span>}
        <span style={{ color: 'var(--muted)' }}>{legendNote || tr('แท่งบน (อ่อน) = แผน · แท่งล่าง (เข้ม) = ทำจริงถึงวันเสร็จ/วันนี้ · แดง = เลยกำหนด · เส้นแดง = วันนี้')}</span>
      </div>
    </div>
  );
}
