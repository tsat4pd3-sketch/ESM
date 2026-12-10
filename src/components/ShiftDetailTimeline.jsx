import { tr, dateLocale } from '../utils/i18n';
import { dtCategoryOf } from '../utils/oee';   // 📸 หมวด DT: ค่าที่ตรึงชนะทะเบียนสด (oee.js §snapshot)
import { downtimeSpan } from './DowntimeTimeline';

/**
 * ⏱ ไทม์ไลน์ "กะเดียว" — ใช้ในรายละเอียดกะ แท็บประวัติ /daily-report (2026-12-10 · คำขอ user
 *   "อยากให้ดูง่ายกว่านี้ ตัวเลขชัด ปัญหาชัด ไทม์ไลน์ชัด")
 *
 * 3 เลน บนแกนเวลาเดียวกัน (กรอบ = เวลาเริ่ม→ปิดกะ จาก `shiftFrameOf()`):
 *   ① ชิ้นงาน — ช่วงที่แต่ละ MAT วิ่งจริง (ช่วงเดียวกับที่ใช้คิด %P รายชิ้น · ส่งมาจากหน้าแม่ ห้ามคิดใหม่)
 *   ② หยุด    — Downtime: นอกแผน = แดง · ในแผน = เทา (กฎ Andon: หยุดตามแผนห้ามแดง)
 *   ③ ของเสีย — จุดตามเวลาที่บันทึก (NG = แดง · สงสัยอย่างเดียว = เหลือง)
 * พักตามนโยบาย = ลายทแยงพาดทุกเลน (ช่วงเดียวกับที่หักออกจากฐาน OEE — `breakIntervalsIn()`)
 *
 * 🔴 กฎความซื่อสัตย์ของจอ: Downtime ที่กรอกแค่จำนวนนาที (ไม่มีเวลาเริ่ม) วางบนแกนไม่ได้
 *    ⇒ ต้องเขียนบอกว่ามีกี่รายการ ห้ามหายเงียบ (บทเรียนเดียวกับ `DowntimeTimeline`)
 */
const HOUR_MS = 3600000;
const hhmm = (ms) => new Date(ms).toLocaleTimeString(dateLocale(), { hour: '2-digit', minute: '2-digit', hour12: false });
const HATCH = 'repeating-linear-gradient(135deg, var(--border2) 0 3px, transparent 3px 7px)';

export default function ShiftDetailTimeline({ frame, breaks = [], parts = [], downtimes = [], defects = [], onPickDowntime, onPickDefect, isMobile = false }) {
  if (!frame?.startMs) return null;
  const nowMs = Date.now();
  /* ช่วงหยุด/ของเสียที่ล้นกรอบกะ (เวลาปิดกะบันทึกผิด/ลงย้อนหลัง) — ขยายแกนให้เห็น ไม่ตัดทิ้งเงียบ */
  const stops = [];
  let untimed = 0, untimedMin = 0;
  for (const d of downtimes) {
    const sp = downtimeSpan(d, nowMs);
    if (!sp) { untimed += 1; untimedMin += Number(d.duration_min) || 0; continue; }
    stops.push({ d, ...sp, planned: dtCategoryOf(d) === 'planned' });
  }
  const marks = defects
    .map(d => ({ d, t: d.logged_at ? new Date(d.logged_at).getTime() : NaN }))
    .filter(m => Number.isFinite(m.t));
  /* 🔴 กรอบ = ช่วงกะเท่านั้น (กะที่ปิดแล้วมี endMs เสมอ) — แถวที่ไม่มีเวลาจบ (downtimeSpan ลากถึง "ตอนนี้")
     หรือลงเวลานอกกะ เคยดันแกนยาวเป็นเดือนจนแถบทั้งเส้นแดง ⇒ ตัดภาพที่ขอบกะ + เขียนบอกจำนวนที่ล้นกรอบ */
  const lo = frame.startMs;
  const hi = frame.endMs || Math.max(lo + HOUR_MS, ...stops.map(x => x.en), ...marks.map(m => m.t));
  let outside = 0;
  for (const x of stops) {
    if (x.en <= lo || x.st >= hi) { x.hide = true; outside += 1; continue; }
    if (x.st < lo || x.en > hi) outside += 1;
    x.st = Math.max(x.st, lo); x.en = Math.min(x.en, hi);
  }
  for (const m of marks) if (m.t < lo || m.t > hi) { m.hide = true; outside += 1; }
  if (!(hi > lo)) return null;
  const pct = (ms) => ((ms - lo) / (hi - lo)) * 100;
  const w = (a, b) => `${Math.max(0.35, pct(b) - pct(a))}%`;
  const ticks = [];
  const step = (hi - lo) / HOUR_MS > 13 ? 2 * HOUR_MS : HOUR_MS;
  for (let t = Math.ceil(lo / HOUR_MS) * HOUR_MS; t <= hi; t += step) ticks.push(t);
  const labelW = isMobile ? 64 : 84;

  const lane = (label, h, children) => (
    <div style={{ display: 'flex', alignItems: 'center', marginBottom: 4 }}>
      <div style={{ width: labelW, flexShrink: 0, fontSize: 11, fontWeight: 700, color: 'var(--muted)', paddingRight: 6 }}>{label}</div>
      <div style={{ position: 'relative', flex: 1, height: h, background: 'var(--bg2-surf)', border: '1px solid var(--border)', borderRadius: 'var(--r-xs)', overflow: 'hidden' }}>
        {ticks.map(t => <div key={t} style={{ position: 'absolute', left: `${pct(t)}%`, top: 0, bottom: 0, width: 1, background: 'var(--border)' }} />)}
        {breaks.map(([a, b], i) => (
          <div key={`b${i}`} title={`${tr('พักตามนโยบาย')} ${hhmm(a)}–${hhmm(b)}`}
            style={{ position: 'absolute', left: `${pct(a)}%`, width: w(a, b), top: 0, bottom: 0, background: HATCH }} />
        ))}
        {children}
      </div>
    </div>
  );

  return (
    <div>
      <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', alignItems: 'center', fontSize: 11, color: 'var(--muted)', marginBottom: 6 }}>
        <span><Swatch bg="var(--blue-dim)" border="var(--blue-line)" />{tr('ชิ้นงานที่วิ่ง')}</span>
        <span><Swatch bg="var(--red)" />{tr('หยุดนอกแผน')}</span>
        <span><Swatch bg="var(--muted)" />{tr('หยุดในแผน')}</span>
        <span><Swatch bg={HATCH} border="var(--border2)" />{tr('พักตามนโยบาย')}</span>
        <span><span style={{ display: 'inline-block', width: 8, height: 8, borderRadius: '50%', background: 'var(--red)', marginRight: 4 }} />{tr('ของเสีย')}</span>
        <span style={{ opacity: 0.85 }}>{tr('· กดที่แถบเพื่อไปที่รายการ')}</span>
      </div>
      <div style={{ overflowX: 'auto' }}>
        <div style={{ minWidth: isMobile ? 560 : 0 }}>
          {/* แกนเวลา */}
          <div style={{ display: 'flex', marginBottom: 2 }}>
            <div style={{ width: labelW, flexShrink: 0 }} />
            <div style={{ position: 'relative', flex: 1, height: 16 }}>
              {ticks.map(t => (
                <span key={t} style={{ position: 'absolute', left: `${pct(t)}%`, transform: 'translateX(-50%)', fontSize: 11, color: 'var(--muted)', whiteSpace: 'nowrap' }}>{hhmm(t)}</span>
              ))}
            </div>
          </div>
          {lane(tr('ชิ้นงาน'), 24, parts.filter(p => p.startMs && p.endMs > p.startMs).map(p => (
            <div key={p.key} title={`${p.label} · ${hhmm(p.startMs)}–${hhmm(p.endMs)}`}
              style={{ position: 'absolute', left: `${pct(p.startMs)}%`, width: w(p.startMs, p.endMs), top: 3, bottom: 3,
                background: 'var(--blue-dim)', border: '1px solid var(--blue-line)', borderRadius: 'var(--r-xs)',
                fontSize: 11, fontWeight: 700, color: 'var(--blue)', padding: '0 4px', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis', lineHeight: '16px' }}>
              {p.label}
            </div>
          )))}
          {lane(tr('หยุด'), 26, stops.filter(x => !x.hide).map((x, i) => (
            <div key={x.d.id ?? i} onClick={() => onPickDowntime?.(x.d)}
              title={`${x.planned ? tr('หยุดในแผน') : tr('หยุดนอกแผน')} · ${x.d.dr_downtime_types?.name_th || tr('ไม่ระบุประเภท')}${x.d.machine_no ? ` · ${x.d.machine_no}` : ''}\n${hhmm(x.st)}–${hhmm(x.en)} · ${Number(x.d.duration_min) || Math.round((x.en - x.st) / 60000)} ${tr('นาที')}${x.d.description ? `\n${x.d.description}` : ''}`}
              style={{ position: 'absolute', left: `${pct(x.st)}%`, width: w(x.st, x.en), top: x.planned ? 8 : 2, bottom: 2,
                background: x.planned ? 'var(--muted)' : 'var(--red)', opacity: x.planned ? 0.6 : 0.95, borderRadius: 2, cursor: 'pointer',
                boxShadow: 'inset -1px 0 0 var(--bg2), inset 1px 0 0 var(--bg2)' }} />
          )))}
          {lane(tr('ของเสีย'), 18, marks.filter(m => !m.hide).map((m, i) => {
            const ngOnly = !(Number(m.d.qty_ng) > 0) && Number(m.d.qty_suspect) > 0;
            return (
              <div key={m.d.id ?? i} onClick={() => onPickDefect?.(m.d)}
                title={`${hhmm(m.t)} · ${m.d.dr_defect_types?.name_th || tr('ของเสีย')} · NG ${m.d.qty_ng || 0}${m.d.qty_suspect ? ` · ${tr('สงสัย')} ${m.d.qty_suspect}` : ''}`}
                style={{ position: 'absolute', left: `${pct(m.t)}%`, top: '50%', width: 9, height: 9, marginLeft: -4.5, marginTop: -4.5,
                  borderRadius: '50%', background: ngOnly ? 'var(--amber)' : 'var(--red)', border: '1px solid var(--bg2)', cursor: 'pointer' }} />
            );
          }))}
        </div>
      </div>
      {outside > 0 && (
        <div style={{ marginTop: 4, fontSize: 11, color: 'var(--amber)' }}>
          ⚠ {outside} {tr('รายการมีเวลาเลยช่วงกะ (หรือไม่มีเวลาจบ) — แถบตัดที่ขอบกะ · ดูเวลาจริงในรายการด้านล่าง')}
        </div>
      )}
      {untimed > 0 && (
        <div style={{ marginTop: 4, fontSize: 11, color: 'var(--amber)' }}>
          ⏱ {tr('Downtime ที่กรอกแค่จำนวนนาที (ไม่มีเวลาเริ่ม) วางบนแถบไม่ได้')} {untimed} {tr('รายการ')} ({untimedMin} {tr('น.')}) — {tr('ยอดรวมด้านบนยังนับให้ครบ')}
        </div>
      )}
    </div>
  );
}

function Swatch({ bg, border }) {
  return <span style={{ display: 'inline-block', width: 12, height: 10, background: bg, border: border ? `1px solid ${border}` : 'none', borderRadius: 2, marginRight: 4, verticalAlign: -1 }} />;
}
