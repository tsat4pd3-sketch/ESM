/* ══ 📈 จอ Std OEE ของจุดโปรเจค OEE — หน้าตาตามจอ "OEE 800Ton" ของระบบเดิม (06/12 · คำสั่ง user · loop smf01) ══
   ซ้ายบน OVERALL EQUIPMENT EFFECTIVENESS (วง %OEE · A/P/Q · SPH เป้า/จริง · Break Down นาที)
   ขวาบน Live machine status (รูปไลน์ + ไฟจุดเครื่อง Press/Robot — วาง/อัปรูปที่ Setting › Layout)
   ล่าง  OEE รายพาร์ท + 4 กราฟเท่ากัน (Production Planning · Production Time · Die Change · Production Speed) + Production time line กะเช้า/ดึก
   07/12 user จัดหน้าใหม่: มุมมอง = dropdown · วัน/กะย้ายขึ้นหัว (`StdOeeControls` ใน siteBoard · ผูก URL ?d=&sh=)
     · กรอบ OEE = ทั้งวัน (ปั๊ม 1 วันผลิตหลายพาร์ท ต่างจาก Assy) `dayKpi`
     · รอบ 3 (user "ขอบเขตนั่นคือวัดผลงานรายการปัจจุบันที่ผลิตอยู่ ไม่ใช่งานอดีต และอนาคต"): แผงรายพาร์ท = เฉพาะพาร์ทที่กำลังผลิต
       (ตัดรายการพาร์ทกะที่ปิดแล้วออก) · ตัวเลขจาก `partRows` ชุดเดียวกับกราฟ — %A/%P รายพาร์ทคิดได้หลังปิดกะเท่านั้น จึงไม่โชว์ที่นี่
     · รูปไลน์ = สัดส่วนคงที่ `LINE_IMG_RATIO` (ครอปตอนอัปที่ Setting › Layout)
   · ข้อมูล = รายงานผลิตจริง (useStdOee) · สูตร = oee.js (ไม่คิด OEE ในหน้านี้) · ไม่รู้ = "–" + เขียนเหตุผล (ห้ามโชว์ 0)
   · PLC (Node-RED → HTTP) มาทีหลังเติมที่ตัวโหลด — จอนี้ไม่ต้องเปลี่ยน */
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import Segmented from '../../components/Segmented';
import StdBarChart from '../../components/StdBarChart';
import { tr } from '../../utils/i18n';
import { fmtDate } from '../../utils/dateFormat';
import { getCurrentShift, getWorkDate } from '../../utils/workDate';
import useIsMobile from '../../utils/useIsMobile';
import useStdOee from './useStdOee';
import useLineDays from './useLineDays';
import { LINE_IMG_RATIO, TL_KINDS, dayKpi, dtKind, mergeParts, pctTone, sphOf, timelineMinutes, tlKind } from './stdOee.js';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14 };
const head = { fontSize: 13, fontWeight: 800, letterSpacing: 0.4, color: 'var(--text)', marginBottom: 10 };
const fmt = (v, d = 1) => (v == null ? '–' : Number(v).toLocaleString(undefined, { maximumFractionDigits: d }));
const hm = (ms) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const STATE_META = {
  run:  { label: 'WORKING', th: 'กำลังผลิต', tone: 'green' },
  stop: { label: 'STOPPED', th: 'หยุด', tone: 'red' },
  idle: { label: 'NO PRODUCTION', th: 'ไม่มีกะเปิด', tone: 'muted' },
};
const dotColor = (p) => (p.state === 'run' ? 'var(--green)' : p.state === 'idle' ? 'var(--muted)' : tlKind(p.kind).color);

/** วงแหวนค่า (SVG) — pct 0–100 · ไม่มีค่า = วงเปล่า + "–" */
function Ring({ value, max = 100, size = 120, stroke = 12, tone = 'text', label, unit = '%', digits = 1 }) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r;
  const f = value == null ? 0 : Math.max(0, Math.min(1, Number(value) / max));
  const col = tone === 'text' ? 'var(--accent)' : `var(--${tone})`;
  return (
    <div style={{ display: 'grid', justifyItems: 'center', gap: 4 }}>
      <div style={{ position: 'relative', width: size, height: size }}>
        <svg width={size} height={size} aria-hidden>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: 'var(--bg3)' }} strokeWidth={stroke} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" style={{ stroke: col }} strokeWidth={stroke} strokeLinecap="round"
            strokeDasharray={`${c * f} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        </svg>
        <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', textAlign: 'center' }}>
          <div style={{ fontSize: Math.max(14, size / 5), fontWeight: 800, color: value == null ? 'var(--muted)' : 'var(--text)', lineHeight: 1 }}>
            {fmt(value, digits)}{value != null && unit ? <span style={{ fontSize: Math.max(11, size / 10) }}>{unit}</span> : null}
          </div>
        </div>
      </div>
      {label && <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)', textAlign: 'center' }}>{label}</div>}
    </div>
  );
}

/* รอบ 7 (08/12 · รูปต้นแบบ user — OEE 800Ton เดิม): A / P / Q = แถวเรียงแนวตั้ง "กล่องค่า + ป้ายชื่อ" · วงเล็ก = "วง + ป้ายชื่อ" */
const pill = { flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, padding: '4px 8px',
  border: '1px solid var(--border)', borderRadius: 'var(--r-sm, 6px)', background: 'var(--bg3)', fontSize: 12.5, fontWeight: 700, color: 'var(--text)' };
function ApqRow({ name, value, target }) {
  const tone = pctTone(value, target);
  const c = tone === 'muted' || tone === 'text' ? 'var(--text2)' : `var(--${tone})`;
  return (
    <div style={{ display: 'flex', alignItems: 'stretch', gap: 6 }}>
      <div style={{ width: 66, flexShrink: 0, textAlign: 'center', border: `2px solid ${c}`, borderRadius: 'var(--r-sm, 6px)', background: 'var(--bg2)', fontSize: 17, fontWeight: 800, color: c, lineHeight: '28px' }}>
        {fmt(value)}{value != null && <span style={{ fontSize: 11 }}>%</span>}
      </div>
      <div style={pill}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
        <span style={{ fontSize: 11, color: 'var(--muted)', fontWeight: 400, whiteSpace: 'nowrap' }}>{tr('เป้า')} {fmt(target)}%</span>
      </div>
    </div>
  );
}
function RingRow({ label, ...ring }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <Ring {...ring} />
      <div style={pill}><span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span></div>
    </div>
  );
}
/** ก้อนซ้ายของการ์ด OEE (ใช้ทั้งการ์ดรวมและการ์ดงานปัจจุบัน): วง OEE บน + A / P / Q เรียงแนวตั้ง */
function OeeStack({ oee, a, p, q, tgt, size }) {
  return (
    <div style={{ display: 'grid', gap: 6, alignContent: 'center', minWidth: 0 }}>
      <div style={{ justifySelf: 'center', marginBottom: 4 }}>
        <Ring value={oee} size={size} stroke={Math.max(9, Math.round(size / 9))} tone={pctTone(oee, tgt?.oee)} label={`%OEE · ${tr('เป้า')} ${fmt(tgt?.oee)}%`} />
      </div>
      <ApqRow name="Availability" value={a} target={tgt?.a} />
      <ApqRow name="Performance" value={p} target={tgt?.p} />
      <ApqRow name="Quality" value={q} target={tgt?.q} />
    </div>
  );
}

/** แถบเวลา 1 กะ เต็มความกว้าง (07/12 รอบ 2 user ตัดคอลัมน์ชื่อกะ — ขีดเวลาใต้แถบบอกกะเอง 08→20 / 20→08) */
function TimelineBar({ title, frame, segs, noTime }) {
  const span = frame.en - frame.st;
  const ticks = Array.from({ length: 13 }, (_, i) => frame.st + i * 3600000);
  return (
    <div role="group" aria-label={title}>
      <div>
        <div style={{ position: 'relative', height: 26, borderRadius: 'var(--r-sm, 6px)', background: 'var(--bg2)', border: '1px solid var(--border)', overflow: 'hidden' }}>
          {segs.map((s, i) => (
            <div key={i} title={`${hm(s.s)}–${hm(s.e)} · ${tlKind(s.kind).en} · ${tr(tlKind(s.kind).th)} · ${Math.round((s.e - s.s) / 60000)} ${tr('นาที')}`}
              style={{ position: 'absolute', top: 0, bottom: 0, left: `${((s.s - frame.st) / span) * 100}%`, width: `${((s.e - s.s) / span) * 100}%`, background: tlKind(s.kind).color }} />
          ))}
          {!segs.length && <div style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 11, color: 'var(--muted)' }}>{tr('ยังไม่ถึงกะนี้ / ไม่มีข้อมูล')}</div>}
        </div>
        <div style={{ position: 'relative', height: 16 }}>
          {ticks.map((t, i) => (
            <span key={t} style={{ position: 'absolute', left: `${(i / 12) * 100}%`, transform: i === 0 ? 'none' : i === 12 ? 'translateX(-100%)' : 'translateX(-50%)', fontSize: 11, color: 'var(--muted)' }}>{hm(t)}</span>
          ))}
        </div>
        {noTime > 0 && <div style={{ fontSize: 11, color: 'var(--amber)' }}>{tr('downtime ที่กรอกแค่นาที (ไม่มีเวลาเริ่ม) วางบนแถบไม่ได้')} {noTime} {tr('ใบ')}</div>}
      </div>
    </div>
  );
}

const SHIFTS = [{ value: 'all', label: 'ทั้งวัน' }, { value: 'day', label: 'กะเช้า' }, { value: 'night', label: 'กะดึก' }];
const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));

/** วัน/กะของจอ Line Monitor — ผูก URL (`?d=` `?sh=`) ให้หัวการ์ด (siteBoard) กับตัวจอใช้ค่าเดียวกัน */
function useStdOeeParams() {
  const [sp, setSp] = useSearchParams();
  const today = getWorkDate();
  const d = sp.get('d');
  const date = isDate(d) && d <= today ? d : today;
  const shift = SHIFTS.some(x => x.value === sp.get('sh')) ? sp.get('sh') : 'all';
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v == null || v === '') n.delete(k); else n.set(k, v); setSp(n, { replace: true }); };
  return { date, shift, today, setDate: (v) => set('d', isDate(v) && v !== today ? v : null), setShift: (v) => set('sh', v === 'all' ? null : v) };
}

/** 07/12 กรอบแดง: วัน + กะ ขึ้นไปอยู่หัวการ์ด ข้าง dropdown มุมมอง (ประหยัดพื้นที่) */
export function StdOeeControls() {
  const { date, shift, today, setDate, setShift } = useStdOeeParams();
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <input type="date" value={date} max={today} onChange={e => setDate(e.target.value)} aria-label={tr('วันงาน')}
        style={{ width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 }} />
      <Segmented label={tr('กะ')} value={shift} onChange={setShift} options={SHIFTS.map(x => ({ ...x, label: tr(x.label) }))} size="sm" />
    </div>
  );
}

/** ความกว้างจริงของกล่อง — ใช้สเกลการ์ด OEE ตามจอ (laptop 1366–1536 ไม่ให้วง/กล่อง A·P·Q เบียดกัน) */
function useBoxWidth() {
  const [el, setEl] = useState(null);   // callback ref — การ์ดขึ้นหลังโหลดเสร็จ (ref ปกติจะพลาดตอน mount)
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, w];
}

/** กราฟของการ์ด — ไม่มีข้อมูล = กล่องเปล่าเขียนบอก (ห้ามวาดแท่ง 0) */
/* รอบ 6 (user "ฐานกราฟจัดแถวตำแหน่งเดียวกันสิ"): หัวกราฟ 3 บรรทัดตายตัว (ชื่อ · legend · หน่วย) ⇒ ฐานแกน X ทั้ง 4 ตรงกัน */
const ChartBox = ({ c }) => (c.data.length ? <StdBarChart {...c} height={210} stackLegend /> : (
  <div style={{ ...panel, height: '100%' }}><div style={head}>{c.title}</div><div style={{ color: 'var(--muted)', fontSize: 12 }}>{tr('ไม่มีข้อมูล')}</div></div>
));

/** @param {{ site: object }} props  site = act03_site (line_name · line_image · smed_target_min · act_site) */
export default function StdOeePanel({ site }) {
  const { date, shift } = useStdOeeParams();
  const isMobile = useIsMobile();
  const d = useStdOee({ lineName: site.line_name, workDate: date, siteId: site.act_site });
  const ld = useLineDays(site.line_name, date, date);   // 07/12 ปฏิทินไลน์ — วันนี้ไลน์หยุดไหม
  const [imgRatio, setImgRatio] = useState(null);
  const [oeeRef, oeeW] = useBoxWidth();

  /* กะที่ไฟเครื่องอ้างถึง: กะที่เปิดอยู่ก่อน · ไม่มี = กะตอนนี้ (วันนี้) / กะสุดท้ายที่มี */
  const liveShift = useMemo(() => {
    if (!d?.shifts) return getCurrentShift();
    if (d.shifts.night?.session?.status === 'open') return 'night';
    if (d.shifts.day?.session?.status === 'open') return 'day';
    if (date === getWorkDate()) return getCurrentShift();
    return d.shifts.night?.session ? 'night' : 'day';
  }, [d, date]);
  const ms = useMemo(() => (d ? d.machineStatesOf(shift === 'all' ? liveShift : shift) : null), [d, shift, liveShift]);
  const picked = useMemo(() => (!d?.shifts ? [] : (shift === 'all' ? ['day', 'night'] : [shift]).map(x => d.shifts[x]).filter(x => x?.session)), [d, shift]);
  const view = useMemo(() => {
    if (!picked.length) return null;
    const parts = picked.length === 1 ? picked[0].parts : mergeParts(picked.map(x => x.parts));
    const kpi = picked.length === 1 ? picked[0].kpi : dayKpi(picked);
    const runMin = picked.reduce((t, x) => t + (Number(x.kpi?.runMin) || 0), 0);
    const tl = {};
    for (const x of picked) for (const [k, v] of Object.entries(timelineMinutes(x.timeline || []))) tl[k] = (tl[k] || 0) + v;
    return {
      parts, kpi, live: picked.some(x => x.kpi?.live), noLoad: kpi?.noLoad || 0,
      sph: picked.length === 1 ? picked[0].sph : sphOf(parts, runMin),
      breakdownMin: picked.reduce((t, x) => t + (Number(x.breakdownMin) || 0), 0),
      dies: picked.flatMap(x => x.dies || []), tl, hasTl: picked.some(x => x.timeline?.length),
    };
  }, [picked]);

  /* พาร์ทที่กำลังผลิต — อ่านจาก "กะที่เปิดอยู่" เท่านั้น (รอบ 4: ทั้งวัน = mergeParts บวกนาทีกะเช้าของ MAT เดียวกันเข้ามา ⇒ เวลาเดินเพี้ยน)
     · คู่ RH/LH (die เดียวกัน 1 จังหวะได้ 2 ชิ้น) = การ์ดเดียว · เครื่องขนานคนละพาร์ท = คนละการ์ด */
  const openShift = useMemo(() => ['night', 'day'].map(x => d?.shifts?.[x]).find(x => x?.session?.status === 'open') || null, [d]);
  const nowList = useMemo(() => {
    const open = openShift;
    const live = (open?.parts || []).filter(p => p.live);
    const used = new Set(), out = [];
    for (const r of live) {
      if (used.has(r.mat)) continue;
      used.add(r.mat);
      const mate = r.pair ? live.find(o => o.mat === r.pair && !used.has(o.mat)) : null;
      if (mate) used.add(mate.mat);
      out.push(mate ? [r, mate] : [r]);
    }
    return out;
  }, [openShift]);
  /* OEE เฉพาะงาน (รอบ 6) — byProduct ของกะที่เปิดอยู่ (useStdOee คิดแบบ "ถ้าปิดตอนนี้") · คู่ RH/LH ยุบเป็นสินค้าเดียวแล้วในสูตร */
  const jobOee = (g) => (openShift?.kpi?.byProduct || []).find(b => g.some(r => (b.matNos || []).includes(r.mat))) || null;

  if (!site.line_name) return <div style={{ ...panel, color: 'var(--amber)', fontSize: 13 }}>{tr('จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค')}</div>;

  const k = view?.kpi || null;
  const tgt = d?.target;
  const parts = view?.parts || [];
  const lineSt = ms?.line?.state || 'idle';
  const stMeta = lineSt === 'stop' ? { ...STATE_META.stop, label: tlKind(ms.line.kind).en, th: tlKind(ms.line.kind).th } : STATE_META[lineSt];
  const stColor = lineSt === 'stop' ? tlKind(ms.line.kind).color : `var(--${stMeta.tone})`;
  const scopeLabel = shift === 'all' ? tr('ทั้งวัน (กะเช้า + กะดึก)') : tr(SHIFTS.find(x => x.value === shift).label);
  const offRatio = site.line_image && imgRatio != null && Math.abs(imgRatio - LINE_IMG_RATIO) / LINE_IMG_RATIO > 0.03;

  const charts = [
    { title: 'PRODUCTION PLANNING', seriesLabel: tr('% ทำได้เทียบแผน'), unit: '%', digits: 0, color: 'var(--blue)', yTitle: tr('% ของแผน'),
      targets: [{ value: 100, label: '100%', legend: tr('ตามแผน') }],
      data: parts.map(p => ({ name: p.pNo || p.mat, value: p.pct, inner: `${fmt(p.produced, 0)}/${fmt(p.plan, 0)}` })) },
    { title: 'PRODUCTION TIME', seriesLabel: tr('นาที'), unit: '', digits: 0, color: 'var(--green)', yTitle: tr('นาที'),
      data: view?.hasTl ? ['work', 'break', 'die', 'breakdown', 'stop'].map(x => ({ name: tlKind(x).short, value: view.tl[x] ?? 0 })) : [] },
    { title: 'DIE CHANGE', seriesLabel: tr('นาทีต่อครั้ง'), unit: '', digits: 0, color: 'var(--purple)', yTitle: tr('นาที'),
      targets: site.smed_target_min ? [{ value: Number(site.smed_target_min), label: `Target ${site.smed_target_min}`, legend: tr('เป้านาที/ครั้ง') }] : [],
      data: (view?.dies || []).map(x => ({ name: x.at ? hm(new Date(x.at).getTime()) : '?', value: x.min })) },
    { title: 'PRODUCTION SPEED', seriesLabel: 'SPH', unit: '', digits: 0, color: 'var(--accent)', yTitle: tr('จังหวะ/ชม.'),
      data: parts.map(p => ({ name: p.pNo || p.mat, value: p.sph, inner: p.sphTarget ? `${tr('เป้า')} ${fmt(p.sphTarget, 0)}` : '' })) },
  ];
  // สเกลการ์ด OEE ตามความกว้างจริง (ฐาน 600px = จอ 1920) · แคบมาก (<380 · มือถือ) = วงใหญ่ขึ้นบน กล่อง A/P/Q ลงล่าง
  const sc = oeeW ? Math.max(0.72, Math.min(1.15, oeeW / 600)) : 1;
  const stack = oeeW > 0 && oeeW < 380;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {!d && <div style={{ ...panel, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>}
      {d?.error && <div style={{ ...panel, color: 'var(--red)', fontSize: 13 }}>⚠️ {tr(d.error)}</div>}
      {d?.notes?.length > 0 && <div style={{ ...panel, color: 'var(--amber)', fontSize: 12 }}>⚠️ {d.notes.map(tr).join(' · ')}</div>}

      {d && !d.error && (
        <>
          {/* 07/12 ผัง 2 คอลัมน์ล็อกแนวเดียวกัน: ซ้าย = OEE ทั้งวัน / รายการที่กำลังผลิต · ขวา = รูปไลน์ / 4 กราฟเท่ากัน
              รอบ 5 (รูป user): คอลัมน์ซ้ายแคบลง (การ์ด OEE ทรงสูง) ⇒ Live status + 4 กราฟได้พื้นที่เพิ่ม */}
          <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'minmax(340px, 1fr) minmax(0, 2.6fr)', gap: 12, alignItems: 'stretch' }}>
            <div style={{ ...panel, display: 'flex', flexDirection: 'column' }} ref={oeeRef}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                <span style={{ ...head, marginBottom: 0 }}>OVERALL EQUIPMENT EFFECTIVENESS</span>
                <span style={{ fontSize: 12, color: 'var(--text2)' }}>{scopeLabel} · {fmtDate(date)}</span>
                {view && <span style={{ fontSize: 12, color: view.live ? 'var(--green)' : 'var(--muted)', fontWeight: 700 }}>{view.live ? `● ${tr('สด')}` : tr('ปิดกะแล้ว')}</span>}
                {ld.off.has(date) && <span style={{ fontSize: 12, fontWeight: 700, padding: '1px 8px', borderRadius: 'var(--r-sm, 6px)', background: 'var(--amber-dim)', color: 'var(--amber)' }}>🗓️ {tr('วันหยุดของไลน์')}</span>}
              </div>
              {!view ? (
                <div style={{ color: 'var(--muted)', fontSize: 13, padding: 12 }}>{tr('ไม่มีกะของไลน์นี้ในวัน/กะที่เลือก')}</div>
              ) : (
                /* รอบ 7 (รูปต้นแบบ user): ซ้าย = วง OEE + A / P / Q แนวตั้ง · ขวา = วง SPH Target / SPH Actual / Break Down แนวตั้ง */
                <div style={{ flex: 1, display: 'grid', gridTemplateColumns: stack ? 'minmax(0, 1fr)' : 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: Math.round(16 * sc), alignItems: 'center' }}>
                  <OeeStack oee={k?.oee} a={k?.a} p={k?.p} q={k?.q} tgt={tgt} size={Math.round(130 * sc)} />
                  <div style={{ display: 'grid', gap: Math.round(12 * sc), alignContent: 'center' }}>
                    <RingRow value={view.sph?.target} max={Math.max(view.sph?.target || 0, view.sph?.actual || 0) || 1} size={Math.round(70 * sc)} stroke={8} unit="" digits={0} label="SPH Target" />
                    <RingRow value={view.sph?.actual} max={Math.max(view.sph?.target || 0, view.sph?.actual || 0) || 1} size={Math.round(70 * sc)} stroke={8} unit="" digits={0}
                      tone={view.sph?.target ? (view.sph.actual >= view.sph.target ? 'green' : 'amber') : 'text'} label="SPH Actual" />
                    <RingRow value={view.breakdownMin} max={Math.max(60, view.breakdownMin || 0)} size={Math.round(70 * sc)} stroke={8} unit="" digits={0}
                      tone={view.breakdownMin > 0 ? 'red' : 'green'} label={`Break Down (${tr('นาที')})`} />
                  </div>
                </div>
              )}
              {/* รอบ 3 user ตัดบรรทัดอธิบายใต้การ์ด — เหลือเฉพาะคำเตือนเมื่อข้อมูลไม่พอจริง (ห้ามเงียบ) */}
              {(tgt?.isDefault || view?.noLoad > 0 || view?.sph?.noCt?.length > 0) && (
                <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 8 }}>
                  {[tgt?.isDefault && tr('ยังไม่ตั้งเป้า OEE ของไลน์/กรุ๊ป — ใช้เป้ามาตรฐาน 90×90×99'),
                    view?.noLoad > 0 && `${tr('กะที่ไม่รู้เวลากะ ไม่เข้ายอดรวม')} ${view.noLoad} ${tr('กะ')}`,
                    view?.sph?.noCt?.length > 0 && `${tr('SPH เป้าไม่รวมพาร์ทที่ไม่มี CT')}: ${view.sph.noCt.join(', ')}`].filter(Boolean).join(' · ')}
                </div>
              )}
            </div>

            <div style={panel}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
                <span style={{ ...head, marginBottom: 0 }}>Live machine status</span>
                <span style={{ fontSize: 13, fontWeight: 800, padding: '3px 12px', borderRadius: 'var(--r-sm, 6px)', color: stColor, border: `2px solid ${stColor}`, background: 'var(--bg2)' }}>{stMeta.label}</span>
                <span style={{ fontSize: 12, color: 'var(--text2)' }}>{tr(stMeta.th)}</span>
                <div style={{ flex: 1 }} />
                {/* รอบ 5: legend ไฟเครื่องขึ้นมาแถวหัว (ใต้รูปเดิมกินที่) */}
                <div style={{ display: 'flex', gap: '4px 12px', flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text2)' }}>
                  {[['var(--green)', 'Running', 'เดินเครื่อง'], ['var(--red)', 'Breakdown', 'เครื่องเสีย'], ['var(--purple)', 'Die change', 'เปลี่ยนแม่พิมพ์'],
                    ['var(--blue)', 'Stop', 'หยุดอื่น'], ['var(--amber)', 'Plan stop', 'หยุดตามแผน'], ['var(--muted)', 'Not running', 'ไม่มีกะเปิด']].map(([c, l, th]) => (
                    <span key={l} title={tr(th)} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap' }}><span style={{ width: 11, height: 11, borderRadius: '50%', background: c }} />{l}</span>
                  ))}
                </div>
                <Link to="/daily-report" className="pg-btn" style={{ fontSize: 12 }}>{tr('บันทึกผลิต / NG / Downtime')} ↗</Link>
              </div>
              {site.line_image ? (
                <div style={{ position: 'relative', width: '100%', borderRadius: 'var(--r-md)', overflow: 'hidden', border: '1px solid var(--border)' }}>
                  <img src={site.line_image} alt={tr('รูปไลน์')} onLoad={e => setImgRatio(e.currentTarget.naturalHeight ? e.currentTarget.naturalWidth / e.currentTarget.naturalHeight : null)}
                    style={{ display: 'block', width: '100%', height: 'auto' }} />
                  {(ms?.points || []).map((p, i) => (
                    <span key={p.act_point || i} title={`${p.machine_no} · ${p.state === 'stop' ? `${tlKind(p.kind).en} (${tr(tlKind(p.kind).th)})` : tr(STATE_META[p.state].th)}`}
                      className={p.state === 'stop' && p.kind === 'breakdown' ? 'dt-alarm-blink' : undefined}
                      style={{ position: 'absolute', left: `${p.x}%`, top: `${p.y}%`, transform: 'translate(-50%, -50%)', display: 'grid', justifyItems: 'center' }}>
                      <span style={{ width: 18, height: 18, borderRadius: '50%', background: dotColor(p), border: '2px solid var(--card)', boxShadow: 'var(--shadow-float)' }} />
                      <span style={{ fontSize: 11, fontWeight: 700, padding: '0 4px', borderRadius: 4, background: 'var(--card)', color: 'var(--text)', whiteSpace: 'nowrap' }}>{p.label || p.machine_no}</span>
                    </span>
                  ))}
                </div>
              ) : (
                <div style={{ aspectRatio: `${LINE_IMG_RATIO} / 1`, display: 'grid', placeItems: 'center', textAlign: 'center', border: '1px dashed var(--border)', borderRadius: 'var(--r-md)', color: 'var(--amber)', fontSize: 12, padding: 10 }}>
                  {tr('ยังไม่มีรูปไลน์ — อัปรูปและปักจุดเครื่องที่ Setting › Layout')} ({tr('สัดส่วน')} {LINE_IMG_RATIO}:1)
                </div>
              )}
              {offRatio && <div style={{ fontSize: 11, color: 'var(--amber)', marginTop: 4 }}>{tr('รูปนี้สัดส่วนไม่ใช่')} {LINE_IMG_RATIO}:1 — {tr('อัปใหม่ที่ Setting › Layout (ระบบครอปให้) แล้วปักจุดเครื่องใหม่')}</div>}
              {!site.line_image && (ms?.points || []).length > 0 && (
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 6 }}>
                  {ms.points.map((p, i) => <span key={p.act_point || i} style={{ display: 'inline-flex', gap: 5, alignItems: 'center', fontSize: 12 }}><span style={{ width: 11, height: 11, borderRadius: '50%', background: dotColor(p) }} />{p.label || p.machine_no}</span>)}
                </div>
              )}
              {ms?.unmatched?.length > 0 && (
                <div style={{ fontSize: 12, color: 'var(--red)', marginTop: 6 }}>
                  {tr('หยุดอยู่ที่')}: {ms.unmatched.map(x => `${x.machine_no || tr('ไม่ระบุเครื่อง')} (${tlKind(dtKind(x)).en})`).join(' · ')}
                </div>
              )}
            </div>

            {/* รอบ 5: สูงเท่าแถวกราฟข้างๆ (contain:size = ไม่ดันความสูงแถว) · รายการเกินกรอบเลื่อนในกล่อง */}
            <div style={{ ...panel, display: 'flex', flexDirection: 'column', minHeight: 0, ...(isMobile ? {} : { contain: 'size', minHeight: 220 }) }}>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                <span style={{ ...head, marginBottom: 0 }}>{tr('รายการที่กำลังผลิต')}</span>
                {nowList.length > 0 && <span style={{ fontSize: 12, color: 'var(--green)', fontWeight: 700 }}>● {tr('ตอนนี้')}</span>}
              </div>
              {/* รอบ 3: วัดผลงานรายการปัจจุบันเท่านั้น — ไม่โชว์พาร์ทที่ผลิตจบไปแล้ว / แผนถัดไป */}
              {!nowList.length ? (
                <div style={{ padding: 14, borderRadius: 'var(--r-md)', background: 'var(--bg2)', color: 'var(--muted)', fontSize: 13 }}>
                  {tr('ตอนนี้ไม่มีพาร์ทที่กำลังผลิต')}{date !== getWorkDate() ? ` — ${tr('วันที่เลือกเป็นวันย้อนหลัง')}` : ''}
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 10, alignContent: 'start', flex: 1, minHeight: 0, overflowY: 'auto' }}>
                  {nowList.map(g => {
                    const n = g[0];
                    const sum = (k) => g.reduce((t, r) => t + (Number(r[k]) || 0), 0);
                    const plan = sum('plan'), produced = sum('produced');
                    const pct = plan > 0 ? Math.round((produced / plan) * 1000) / 10 : null;
                    const sph = g.some(r => r.sph != null) ? sum('sph') : null;   // คู่ = จังหวะแบ่งตามสัดส่วนแล้ว ⇒ รวมกลับ = จังหวะของ die
                    const left = plan > 0 ? Math.max(0, plan - produced) : null;
                    const jo = jobOee(g);
                    const info = [
                      [tr('ผลิตแล้ว'), `${fmt(produced, 0)}/${plan > 0 ? fmt(plan, 0) : '–'}`], [tr('คงเหลือ'), left == null ? '–' : fmt(left, 0)],
                      ['CT', n.ct ? `${n.ct} ${tr('วิ')}` : tr('ไม่มี')], [tr('เริ่ม'), n.openedMs ? hm(Math.min(...g.map(r => r.openedMs || Infinity))) : '–'],
                      [tr('เดิน'), n.runMin != null ? `${fmt(Math.max(...g.map(r => r.runMin || 0)), 0)} ${tr('นาที')}` : '–'],
                    ];
                    return (
                      <div key={n.mat} style={{ padding: 10, borderRadius: 'var(--r-md)', border: '1px solid var(--green-line)', background: 'var(--green-dim)', display: 'grid', gap: 8 }}>
                        <div style={{ minWidth: 0, display: 'grid', gap: 2 }}>
                          {g.length > 1 && <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text2)' }}>{tr('คู่ RH/LH · die เดียวกัน')}</span>}
                          {g.map(r => (
                            <div key={r.mat} style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: 12.5 }} title={`${r.pNo || r.mat} · ${r.name}`}>
                              <b style={{ fontSize: 14 }}>{r.pNo || r.mat}</b>{r.name && <span style={{ color: 'var(--text2)' }}> · {r.name}</span>}
                              {g.length > 1 && <span style={{ color: 'var(--text2)' }}> · {fmt(r.produced, 0)}/{fmt(r.plan, 0)}</span>}
                            </div>
                          ))}
                        </div>
                        {/* รอบ 7: รูปแบบเดียวกับการ์ด OEE (วง OEE + A / P / Q แนวตั้ง) · ขวา = ข้อมูลงาน (ยอด/แผน · SPH · รายละเอียด) */}
                        <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1.15fr) minmax(0, 1fr)', gap: 14, alignItems: 'center' }}>
                          <OeeStack oee={jo?.oee != null ? jo.oee * 100 : null} a={jo?.A != null ? jo.A * 100 : null} p={jo?.P != null ? jo.P * 100 : null}
                            q={jo?.Q != null ? jo.Q * 100 : null} tgt={tgt} size={96} />
                          <div style={{ display: 'grid', gap: 8, alignContent: 'center', minWidth: 0 }}>
                            <RingRow value={pct} size={58} stroke={7} digits={0} tone={pct >= 100 ? 'green' : 'blue'} label={tr('ยอด / แผน')} />
                            <RingRow value={sph} max={Math.max(n.sphTarget || 0, sph || 0) || 1} size={58} stroke={7} unit="" digits={0}
                              tone={n.sphTarget ? (sph >= n.sphTarget ? 'green' : 'amber') : 'text'} label={`SPH${n.sphTarget ? ` / ${tr('เป้า')} ${fmt(n.sphTarget, 0)}` : ''}`} />
                            <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '1px 8px', fontSize: 12, minWidth: 0 }}>
                              {info.map(([l, v]) => [<span key={`l${l}`} style={{ color: 'var(--text2)', whiteSpace: 'nowrap' }}>{l}</span>, <b key={`v${l}`} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{v}</b>])}
                            </div>
                          </div>
                        </div>
                        {openShift?.kpi?.byProduct === null && <div style={{ fontSize: 11, color: 'var(--amber)' }}>{tr('คิด OEE ของงานนี้ไม่ได้ — ดูหมายเหตุด้านบน')}</div>}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'minmax(0, 1fr)' : 'repeat(4, minmax(0, 1fr))', gap: 12, alignContent: 'start' }}>
              {charts.map(c => <ChartBox key={c.title} c={c} />)}
            </div>
          </div>

          <div style={panel}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap', marginBottom: 10 }}>
              <span style={{ ...head, marginBottom: 0 }}>Production time line</span>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text2)' }}>
                {TL_KINDS.map(x => (
                  <span key={x.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <span style={{ width: 14, height: 11, borderRadius: 2, background: x.color, border: '1px solid var(--border)' }} />{x.en} · {tr(x.th)}
                  </span>
                ))}
              </div>
            </div>
            <div style={{ display: 'grid', gap: 6 }}>
              <TimelineBar title={`${tr('กะเช้า')} 08–20`} frame={d.shifts.day.frame} segs={d.shifts.day.timeline} noTime={d.shifts.day.noTime} />
              <TimelineBar title={`${tr('กะดึก')} 20–08`} frame={d.shifts.night.frame} segs={d.shifts.night.timeline} noTime={d.shifts.night.noTime} />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
