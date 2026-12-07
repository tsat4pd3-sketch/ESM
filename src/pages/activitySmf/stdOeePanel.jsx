/* ══ 📈 จอ Std OEE ของจุดโปรเจค OEE — หน้าตาตามจอ "OEE 800Ton" ของระบบเดิม (06/12 · คำสั่ง user · loop smf01) ══
   ซ้ายบน OVERALL EQUIPMENT EFFECTIVENESS (วง %OEE · A/P/Q · SPH เป้า/จริง · Break Down นาที)
   ขวาบน Live machine status (รูปไลน์ + ไฟจุดเครื่อง Press/Robot — วาง/อัปรูปที่ Setting › Layout)
   ล่าง  PART DATA + 4 กราฟ (Production Planning · Production Time · Die Change · Production Speed) + Production time line กะเช้า/ดึก
   · ข้อมูล = รายงานผลิตจริง (useStdOee) · สูตร = oee.js (ไม่คิด OEE ในหน้านี้) · ไม่รู้ = "–" + เขียนเหตุผล (ห้ามโชว์ 0)
   · PLC (Node-RED → HTTP) มาทีหลังเติมที่ตัวโหลด — จอนี้ไม่ต้องเปลี่ยน */
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import Segmented from '../../components/Segmented';
import StdBarChart from '../../components/StdBarChart';
import { tr } from '../../utils/i18n';
import { fmtDate } from '../../utils/dateFormat';
import { getCurrentShift, getWorkDate } from '../../utils/workDate';
import useStdOee from './useStdOee';
import { TL_KINDS, dtKind, pctTone, timelineMinutes, tlKind } from './stdOee.js';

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

function Apq({ name, value, target }) {
  const tone = pctTone(value, target);
  const c = tone === 'muted' || tone === 'text' ? 'var(--text2)' : `var(--${tone})`;
  return (
    <div style={{ flex: 1, minWidth: 96, borderRadius: 'var(--r-md)', border: `2px solid ${c}`, background: 'var(--bg2)', padding: '8px 10px', textAlign: 'center' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{name}</div>
      <div style={{ fontSize: 26, fontWeight: 800, color: c, lineHeight: 1.15 }}>{fmt(value)}<span style={{ fontSize: 13 }}>{value != null ? '%' : ''}</span></div>
      <div style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('เป้า')} {fmt(target)}%</div>
    </div>
  );
}

function TimelineBar({ title, frame, segs, noTime }) {
  const span = frame.en - frame.st;
  const ticks = Array.from({ length: 13 }, (_, i) => frame.st + i * 3600000);
  return (
    <div style={{ display: 'grid', gridTemplateColumns: '64px 1fr', gap: 8, alignItems: 'center' }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{title}</div>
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

/** @param {{ site: object }} props  site = act03_site (line_name · line_image · smed_target_min · act_site) */
export default function StdOeePanel({ site }) {
  const [date, setDate] = useState(getWorkDate());
  const [pickShift, setPickShift] = useState(null);
  const d = useStdOee({ lineName: site.line_name, workDate: date, siteId: site.act_site });

  const autoShift = useMemo(() => {
    if (!d?.shifts) return getCurrentShift();
    if (d.shifts.night?.session?.status === 'open') return 'night';
    if (d.shifts.day?.session?.status === 'open') return 'day';
    if (date === getWorkDate()) return getCurrentShift();
    return d.shifts.night?.session ? 'night' : 'day';
  }, [d, date]);
  const shift = pickShift || autoShift;
  const cur = d?.shifts?.[shift] || null;
  const ms = useMemo(() => (d ? d.machineStatesOf(shift) : null), [d, shift]);

  if (!site.line_name) return <div style={{ ...panel, color: 'var(--amber)', fontSize: 13 }}>{tr('จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค')}</div>;

  const k = cur?.kpi || null;
  const tgt = d?.target;
  const parts = cur?.parts || [];
  const now = parts.find(p => p.live) || parts[0] || null;
  const tlMin = timelineMinutes(cur?.timeline || []);
  const lineSt = ms?.line?.state || 'idle';
  const stMeta = lineSt === 'stop' ? { ...STATE_META.stop, label: tlKind(ms.line.kind).en, th: tlKind(ms.line.kind).th } : STATE_META[lineSt];
  const stColor = lineSt === 'stop' ? tlKind(ms.line.kind).color : `var(--${stMeta.tone})`;

  const charts = [
    { title: 'PRODUCTION PLANNING', seriesLabel: tr('% ทำได้เทียบแผน'), unit: '%', digits: 0, color: 'var(--blue)', yTitle: tr('% ของแผน'),
      targets: [{ value: 100, label: '100%', legend: tr('ตามแผน') }],
      data: parts.map(p => ({ name: p.pNo || p.mat, value: p.pct, inner: `${fmt(p.produced, 0)}/${fmt(p.plan, 0)}` })) },
    { title: 'PRODUCTION TIME', seriesLabel: tr('นาที'), unit: '', digits: 0, color: 'var(--green)', yTitle: tr('นาทีในกะ'),
      data: ['work', 'break', 'die', 'breakdown', 'stop'].map(x => ({ name: tlKind(x).short, value: cur?.timeline?.length ? tlMin[x] : null })) },
    { title: 'DIE CHANGE', seriesLabel: tr('นาทีต่อครั้ง'), unit: '', digits: 0, color: 'var(--purple)', yTitle: tr('นาที'),
      targets: site.smed_target_min ? [{ value: Number(site.smed_target_min), label: `Target ${site.smed_target_min}`, legend: tr('เป้านาที/ครั้ง') }] : [],
      data: (cur?.dies || []).map(x => ({ name: x.at ? hm(new Date(x.at).getTime()) : '?', value: x.min })) },
    { title: 'PRODUCTION SPEED', seriesLabel: 'SPH', unit: '', digits: 0, color: 'var(--accent)', yTitle: tr('จังหวะ/ชม.'),
      data: parts.map(p => ({ name: p.pNo || p.mat, value: p.sph, inner: p.sphTarget ? `${tr('เป้า')} ${fmt(p.sphTarget, 0)}` : '' })) },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ ...panel, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px' }}>
        <input type="date" value={date} max={getWorkDate()} onChange={e => { setDate(e.target.value || getWorkDate()); setPickShift(null); }} aria-label={tr('วันงาน')}
          style={{ width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 }} />
        <Segmented label={tr('กะ')} value={shift} onChange={setPickShift} options={[{ value: 'day', label: tr('กะเช้า') }, { value: 'night', label: tr('กะดึก') }]} size="sm" />
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>{site.line_name} · {fmtDate(date)}</span>
        {cur?.session && <span style={{ fontSize: 12, color: cur.kpi?.live ? 'var(--green)' : 'var(--muted)', fontWeight: 700 }}>{cur.kpi?.live ? `● ${tr('สด')}` : tr('ปิดกะแล้ว')}</span>}
        <div style={{ flex: 1 }} />
        <span style={{ fontSize: 11, color: 'var(--muted)' }}>{tr('ข้อมูลจากรายงานผลิต · ต่อ PLC (Node-RED) ภายหลัง')}</span>
      </div>

      {!d && <div style={{ ...panel, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>}
      {d?.error && <div style={{ ...panel, color: 'var(--red)', fontSize: 13 }}>⚠️ {tr(d.error)}</div>}
      {d?.notes?.length > 0 && <div style={{ ...panel, color: 'var(--amber)', fontSize: 12 }}>⚠️ {d.notes.map(tr).join(' · ')}</div>}

      {d && !d.error && (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))', gap: 12, alignItems: 'stretch' }}>
            <div style={panel}>
              <div style={head}>OVERALL EQUIPMENT EFFECTIVENESS</div>
              {!cur?.session ? (
                <div style={{ color: 'var(--muted)', fontSize: 13, padding: 12 }}>{tr('ไม่มีกะของไลน์นี้ในวัน/กะที่เลือก')}</div>
              ) : (
                <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                  <Ring value={k?.oee} size={150} stroke={16} tone={pctTone(k?.oee, tgt?.oee)} label={`%OEE · ${tr('เป้า')} ${fmt(tgt?.oee)}%`} />
                  <div style={{ flex: 1, minWidth: 260, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <Apq name="Availability" value={k?.a} target={tgt?.a} />
                      <Apq name="Performance" value={k?.p} target={tgt?.p} />
                      <Apq name="Quality" value={k?.q} target={tgt?.q} />
                    </div>
                    <div style={{ display: 'flex', gap: 14, justifyContent: 'space-around', flexWrap: 'wrap' }}>
                      <Ring value={cur.sph?.target} max={Math.max(cur.sph?.target || 0, cur.sph?.actual || 0) || 1} size={84} stroke={9} unit="" digits={0} label="SPH Target" />
                      <Ring value={cur.sph?.actual} max={Math.max(cur.sph?.target || 0, cur.sph?.actual || 0) || 1} size={84} stroke={9} unit="" digits={0}
                        tone={cur.sph?.target ? (cur.sph.actual >= cur.sph.target ? 'green' : 'amber') : 'text'} label="SPH Actual" />
                      <Ring value={cur.breakdownMin} max={Math.max(60, cur.breakdownMin || 0)} size={84} stroke={9} unit="" digits={0}
                        tone={cur.breakdownMin > 0 ? 'red' : 'green'} label={`Break Down (${tr('นาที')})`} />
                    </div>
                  </div>
                </div>
              )}
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8 }}>
                {tgt?.isDefault ? tr('ยังไม่ตั้งเป้า OEE ของไลน์/กรุ๊ป — ใช้เป้ามาตรฐาน 90×90×99') : `${tr('เป้าจาก')} ${tgt?.from}`}
                {cur?.sph?.noCt?.length > 0 && ` · ${tr('SPH เป้าไม่รวมพาร์ทที่ไม่มี CT')}: ${cur.sph.noCt.join(', ')}`}
                {k?.q != null && k.q >= 100 && ` · ${tr('%Q 100 = ยังไม่มีของเสียบันทึกในกะนี้')}`}
              </div>
            </div>

            <div style={panel}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexWrap: 'wrap' }}>
                <span style={{ ...head, marginBottom: 0 }}>Live machine status</span>
                <span style={{ fontSize: 13, fontWeight: 800, padding: '3px 12px', borderRadius: 'var(--r-sm, 6px)', color: stColor, border: `2px solid ${stColor}`, background: 'var(--bg2)' }}>{stMeta.label}</span>
                <span style={{ fontSize: 12, color: 'var(--text2)' }}>{tr(stMeta.th)}</span>
                <div style={{ flex: 1 }} />
                <Link to="/daily-report" className="pg-btn" style={{ fontSize: 12 }}>{tr('บันทึกผลิต / NG / Downtime')} ↗</Link>
              </div>
              {site.line_image ? (
                <div style={{ position: 'relative', width: '100%', borderRadius: 'var(--r-md)', overflow: 'hidden', border: '1px solid var(--border)' }}>
                  <img src={site.line_image} alt={tr('รูปไลน์')} style={{ display: 'block', width: '100%', height: 'auto' }} />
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
                <div style={{ color: 'var(--amber)', fontSize: 12, padding: 10 }}>{tr('ยังไม่มีรูปไลน์ — อัปรูปและปักจุดเครื่องที่ Setting › Layout')}</div>
              )}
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
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8, fontSize: 11.5, color: 'var(--text2)' }}>
                {[['var(--green)', 'Running · ' + tr('เดินเครื่อง')], ['var(--red)', 'Breakdown · ' + tr('เครื่องเสีย')], ['var(--purple)', 'Die change · ' + tr('แม่พิมพ์')],
                  ['var(--blue)', 'Stop · ' + tr('หยุดอื่น')], ['var(--amber)', 'Plan stop · ' + tr('หยุดตามแผน')], ['var(--muted)', 'Not running · ' + tr('ไม่มีกะเปิด')]].map(([c, l]) => (
                  <span key={l} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 11, height: 11, borderRadius: '50%', background: c }} />{l}</span>
                ))}
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'minmax(260px, 1fr) repeat(auto-fit, minmax(260px, 1fr))', gap: 12, alignContent: 'start' }}>
            <div style={panel}>
              <div style={head}>PART DATA</div>
              {!now ? <div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีใบผลิตในกะนี้')}</div> : (
                <div style={{ display: 'grid', gap: 6, fontSize: 13 }}>
                  {[[tr('ชื่อพาร์ท'), now.name || '–'], ['Part No.', now.pNo || '–'], ['MAT', now.mat], [tr('ลูกค้า'), now.customer || '–'],
                    [tr('ยอดผลิต / แผน'), `${fmt(now.produced, 0)} / ${fmt(now.plan, 0)}`], ['SPH', `${fmt(now.sph, 0)}${now.sphTarget ? ` / ${tr('เป้า')} ${fmt(now.sphTarget, 0)}` : ''}`],
                    ['CT', now.ct ? `${now.ct} ${tr('วินาที')}` : tr('ไม่มีในทะเบียน')]].map(([a, b]) => (
                    <div key={a} style={{ display: 'flex', justifyContent: 'space-between', gap: 8, borderBottom: '1px dashed var(--border)', paddingBottom: 3 }}>
                      <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{a}</span><b style={{ textAlign: 'right', minWidth: 0, overflowWrap: 'anywhere' }}>{b}</b>
                    </div>
                  ))}
                  <div style={{ fontSize: 11, color: 'var(--muted)' }}>{now.live ? tr('พาร์ทที่กำลังผลิต') : tr('พาร์ทล่าสุดของกะ')} · {tr('ทั้งกะ')} {parts.length} {tr('พาร์ท')}</div>
                </div>
              )}
            </div>
            {charts.map(c => (
              <div key={c.title}>
                {c.data.length ? <StdBarChart {...c} height={220} /> : (
                  <div style={{ ...panel, height: '100%' }}><div style={head}>{c.title}</div><div style={{ color: 'var(--muted)', fontSize: 12 }}>{tr('ไม่มีข้อมูลในกะนี้')}</div></div>
                )}
              </div>
            ))}
          </div>

          <div style={panel}>
            <div style={head}>Production time line</div>
            <div style={{ display: 'grid', gap: 6 }}>
              <TimelineBar title={tr('กะเช้า')} frame={d.shifts.day.frame} segs={d.shifts.day.timeline} noTime={d.shifts.day.noTime} />
              <TimelineBar title={tr('กะดึก')} frame={d.shifts.night.frame} segs={d.shifts.night.timeline} noTime={d.shifts.night.noTime} />
            </div>
            <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 8, fontSize: 11.5, color: 'var(--text2)' }}>
              {TL_KINDS.map(x => (
                <span key={x.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <span style={{ width: 14, height: 11, borderRadius: 2, background: x.color, border: '1px solid var(--border)' }} />{x.en} · {tr(x.th)}
                </span>
              ))}
            </div>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{tr('MAINTENANCE / PRODUCTION PREPARE / NETWORK DISCONNECT จะแสดงเมื่อเชื่อม PLC ผ่าน Node-RED')}</div>
          </div>
        </>
      )}
    </div>
  );
}
