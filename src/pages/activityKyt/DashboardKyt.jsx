/* ══ 🛡️ KYT → Dashboard (06/12 · loop smf01) ══
   · summary = การ์ด 4 ใบ → กราฟ % ส่งรายเดือน (StdBarChart · เป้า 100%) → ตาราง ทีม × 12 เดือน → สรุปรายแผนก
     user 06/12: "ไม่ต้องตรวจ นับว่าส่งแล้ว" ⇒ ช่อง = ส่งแล้ว ✓ / ยังไม่ส่ง ✗ / ยังไม่ถึงเดือน · · ทีมปิด = จาง
     % = ส่ง ÷ ถึงกำหนด (เดือนที่ผ่านมา + เดือนนี้ · `kytMatrix`) · ไม่มีตัวหาร = "-" ห้ามโชว์ 0%
   · works   = ผลงาน KYT รายใบ (รูป · R1-R3 · ผู้เข้าร่วม) · วิดีโอโหลดเฉพาะตอนกดเล่น (egress · bucket ส่วนตัว signed URL) */
import { useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import StdBarChart from '../../components/StdBarChart';
import { AttachImage } from '../../components/ImageLightbox';
import { tr } from '../../utils/i18n';
import { fmtDate, monthsShort, yearDisplay } from '../../utils/dateFormat';
import { BUCKET } from './labels.js';
import { byDepartment, kytMatrix, unitLabel } from './kyt.js';
import { useSignedUrls } from './useKyt.js';

const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14, display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 };
const th = { position: 'sticky', top: 0, background: 'var(--bg3)', color: 'var(--text2)', fontWeight: 700, fontSize: 12, padding: '7px 8px', textAlign: 'center', whiteSpace: 'nowrap' };
const td = { padding: '5px 8px', fontSize: 13, color: 'var(--text)', borderTop: '1px solid var(--border)', textAlign: 'center', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' };
const tdl = { ...td, textAlign: 'left' };
const sel = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const pctTxt = (v) => (v == null ? '-' : `${v.toFixed(0)}%`);
const tone = (p) => (p == null ? 'var(--muted)' : p >= 100 ? 'var(--green)' : p >= 80 ? 'var(--amber)' : 'var(--red)');
const CELL = {
  done:    { t: '✓', c: 'var(--green)', bg: 'var(--green-dim)', tip: 'ส่งแล้ว' },
  missing: { t: '✗', c: 'var(--red)', bg: 'var(--red-dim)', tip: 'ยังไม่ส่ง' },
  future:  { t: '·', c: 'var(--muted)', bg: 'transparent', tip: 'ยังไม่ถึงเดือน' },
  off:     { t: '', c: 'var(--muted)', bg: 'transparent', tip: 'ทีมปิดแล้ว' },
};

function Tile({ title, value, sub, color }) {
  return (
    <div style={{ ...card, borderLeft: `5px solid ${color || 'var(--border2)'}`, gap: 4 }}>
      <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--text2)' }}>{title}</div>
      <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--text)', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{sub}</div>
    </div>
  );
}

function Summary({ data, year, now }) {
  const mS = monthsShort();
  const m = useMemo(() => kytMatrix({ groups: data.groups, kyts: data.kyts, year, now }), [data, year, now]);
  const depts = useMemo(() => byDepartment(m), [m]);
  const thisYear = now.getFullYear() === year;
  const curM = now.getMonth() + 1;
  const active = data.groups.filter(g => g.status !== 'Inactive').length;
  const monthNow = thisYear ? m.byMonth[curM - 1] : null;
  const chart = m.byMonth.map((b, i) => ({ name: mS[i], value: b.pct, inner: b.due ? `${b.done}/${b.due}` : undefined }));
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(220px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        <Tile title={tr('ทีม KYT ที่ใช้งาน')} value={active} sub={`${depts.filter(d => d.groups).length} ${tr('แผนก')} · ${data.members.length} ${tr('คน')}`} />
        <Tile title={`${tr('ส่งแล้วเดือนนี้')}${thisYear ? ` (${mS[curM - 1]})` : ''}`} value={monthNow ? `${monthNow.done} / ${active}` : '-'}
          sub={monthNow ? `${tr('ยังไม่ส่ง')} ${Math.max(0, active - monthNow.done)} ${tr('ทีม')}` : tr('ไม่ใช่ปีปัจจุบัน')} color={tone(monthNow?.pct ?? null)} />
        <Tile title={`${tr('ส่งตามกำหนด')} ${yearDisplay(year)}`} value={pctTxt(m.total.pct)} sub={`${m.total.done} / ${m.total.due} ${tr('ครั้งที่ถึงกำหนด')}`} color={tone(m.total.pct)} />
        <Tile title={tr('ผลงาน KYT ทั้งปี')} value={data.kyts.length} sub={`${tr('มีวิดีโอ')} ${data.kyts.filter(k => k.video_path).length} · ${tr('มีรูป')} ${data.kyts.filter(k => k.photo_path).length}`} />
      </div>
      <StdBarChart title={`${tr('การส่ง KYT รายเดือน')} ${yearDisplay(year)}`} data={chart} color="var(--accent)" seriesLabel={tr('% ทีมที่ส่ง')} unit="%" digits={0}
        yMax={100} yTicks={[0, 25, 50, 75, 100]} yTitle={tr('% ทีมที่ส่ง (แท่งละ 1 เดือน · กลางแท่ง = ส่ง/ถึงกำหนด)')} tooltipName={tr('ส่งแล้ว')}
        targets={[{ value: 100, label: 'Target 100%', legend: `${tr('เป้า')} 100% (${tr('ทุกทีม เดือนละ 1 ครั้ง')})` }]} />
      <div style={card}>
        <div style={{ fontSize: 14, fontWeight: 700 }}>{tr('การส่ง KYT รายทีม')} <span style={{ fontSize: 12, fontWeight: 400, color: 'var(--muted)' }}>✓ {tr('ส่งแล้ว')} · ✗ {tr('ยังไม่ส่ง')} · · {tr('ยังไม่ถึงเดือน')}</span></div>
        <div style={{ overflow: 'auto', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', maxHeight: '60vh' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr>
              <th style={{ ...th, textAlign: 'left' }}>{tr('แผนก')}</th><th style={{ ...th, textAlign: 'left' }}>{tr('ชื่อกลุ่ม')}</th>
              {mS.map(x => <th key={x} style={th}>{x}</th>)}<th style={th}>%</th>
            </tr></thead>
            <tbody>
              {m.rows.map(r => (
                <tr key={r.group.id} style={r.group.status === 'Inactive' ? { opacity: 0.5 } : undefined}>
                  <td style={tdl}>{unitLabel(r.group)}</td>
                  <td style={tdl}>{r.group.name}{r.group.status === 'Inactive' ? ` (${tr('ปิด')})` : ''}</td>
                  {r.cells.map((c, i) => (
                    <td key={i} style={td} title={`${mS[i]} · ${tr(CELL[c.state].tip)}${c.kyt ? ` · ${fmtDate(c.kyt.kyt_date)}` : ''}`}>
                      <span style={{ display: 'inline-block', minWidth: 22, borderRadius: 6, fontWeight: 700, color: CELL[c.state].c, background: CELL[c.state].bg }}>{CELL[c.state].t}</span>
                    </td>
                  ))}
                  <td style={{ ...td, fontWeight: 700, color: tone(r.due ? (r.done / r.due) * 100 : null) }}>{pctTxt(r.due ? (r.done / r.due) * 100 : null)}</td>
                </tr>
              ))}
              {!m.rows.length && <tr><td colSpan={15} style={{ ...tdl, color: 'var(--muted)' }}>{tr('ยังไม่มีทีม KYT ของปีนี้ — ตั้งทีมที่ Setting › ทีม KYT รายแผนก')}</td></tr>}
            </tbody>
          </table>
        </div>
      </div>
      {depts.length > 0 && (
        <div style={card}>
          <div style={{ fontSize: 14, fontWeight: 700 }}>{tr('สรุปรายแผนก')}</div>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ ...th, textAlign: 'left' }}>{tr('แผนก')}</th><th style={th}>{tr('ทีม')}</th><th style={th}>{tr('ส่งแล้ว')}</th><th style={th}>{tr('ถึงกำหนด')}</th><th style={th}>%</th></tr></thead>
            <tbody>
              {[...depts].sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1)).map(d => (
                <tr key={`${d.section}|${d.department}`}>
                  <td style={tdl}>{d.department ? `${d.section} › ${d.department}` : d.section}</td>
                  <td style={td}>{d.groups}</td><td style={td}>{d.done}</td><td style={td}>{d.due}</td>
                  <td style={{ ...td, fontWeight: 700, color: tone(d.pct) }}>{pctTxt(d.pct)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div style={{ fontSize: 12, color: 'var(--muted)' }}>
        {tr('% = ครั้งที่ส่ง ÷ ครั้งที่ถึงกำหนด (ทีมที่ใช้งาน × เดือนที่ผ่านมาถึงเดือนนี้) · เดือนอนาคตไม่นับ · ทีมที่ปิดไม่นับ แต่ผลงานเดิมยังแสดง')}
      </div>
    </>
  );
}

/** วิดีโอ: ขอ signed URL ตอนกดเล่นเท่านั้น (ไม่โหลดตอนเปิดหน้า) */
function VideoButton({ path, bytes }) {
  const [url, setUrl] = useState(null);
  const [err, setErr] = useState('');
  if (url) return <video src={url} controls autoPlay playsInline style={{ width: '100%', maxHeight: 320, borderRadius: 'var(--r-md)', background: 'var(--bg3)' }} />;
  return (
    <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center' }}>
      <button type="button" className="pg-btn" onClick={async () => {
        const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(path, 3600);
        if (error) setErr(error.message); else setUrl(data.signedUrl);
      }}>▶️ {tr('เล่นวิดีโอ')}{bytes ? ` (${(bytes / 1048576).toFixed(1)} MB)` : ''}</button>
      {err && <span style={{ fontSize: 12, color: 'var(--red)' }}>{tr('เปิดวิดีโอไม่ได้')}: {err}</span>}
    </span>
  );
}

function Works({ data, year, q }) {
  const mS = monthsShort();
  const [month, setMonth] = useState(0);
  const group = useMemo(() => new Map(data.groups.map(g => [g.id, g])), [data]);
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    return data.kyts.filter(k => !month || k.month === month)
      .filter(k => !n || `${unitLabel(group.get(k.group_id))} ${group.get(k.group_id)?.name || ''} ${k.r1_problem} ${k.r2_fix} ${k.r3_keyword}`.toLowerCase().includes(n))
      .sort((a, b) => b.month - a.month || String(b.kyt_date).localeCompare(String(a.kyt_date)));
  }, [data, month, q, group]);
  const urls = useSignedUrls(BUCKET, list.map(k => k.photo_path));
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <select style={sel} value={month} onChange={e => setMonth(Number(e.target.value))} aria-label={tr('เดือน')}>
          <option value={0}>{tr('ทุกเดือน')}</option>
          {mS.map((x, i) => <option key={x} value={i + 1}>{x}</option>)}
        </select>
        <span style={{ fontSize: 12, color: 'var(--muted)' }}>{list.length} {tr('ผลงาน')} · {yearDisplay(year)}</span>
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(340px, 100%), 1fr))', gap: 12, alignContent: 'start' }}>
        {list.map(k => {
          const g = group.get(k.group_id);
          return (
            <div key={k.id} style={card}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{g?.name || '-'}</span>
                <span style={{ fontSize: 12, color: 'var(--text2)' }}>{mS[k.month - 1]} · {fmtDate(k.kyt_date)}</span>
              </div>
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>{unitLabel(g)} · {tr('ผู้เข้าร่วม')} {(k.attendees || []).length} {tr('คน')}</div>
              {k.photo_path && (urls[k.photo_path]
                ? <AttachImage url={urls[k.photo_path]} maxHeight={180} title={`${g?.name || ''} · ${mS[k.month - 1]}`} />
                : <div style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('กำลังโหลดรูป…')}</div>)}
              <div style={{ fontSize: 13 }}><b>R1</b> {k.r1_problem}</div>
              <div style={{ fontSize: 13 }}><b>R2</b> {k.r2_fix}</div>
              <div style={{ fontSize: 13 }}><b>R3</b> <span style={{ color: 'var(--accent)', fontWeight: 700 }}>{k.r3_keyword}</span></div>
              <div style={{ fontSize: 12, color: 'var(--text2)' }}>{(k.attendees || []).map(a => a.name || a.code).join(' · ')}</div>
              {k.video_path && <VideoButton path={k.video_path} bytes={k.video_bytes} />}
            </div>
          );
        })}
      </div>
      {!list.length && <div style={{ ...card, color: 'var(--muted)', fontSize: 13 }}>{tr('ยังไม่มีผลงาน KYT ในช่วงนี้')}</div>}
    </>
  );
}

/** @param {{ sec: string, year: number, yearPick: any, data: any, q: string, now?: Date }} p */
export default function DashboardKyt({ sec, year, yearPick, data, q, now = new Date() }) {
  if (!data) return <div style={card}>{yearPick}<div style={{ color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div></div>;
  return (
    <>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        {yearPick}
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>{tr('KYT = ทีมละ 1 ครั้ง/เดือน · ส่ง = นับ (ไม่มีขั้นตรวจ)')}</span>
      </div>
      {data.err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{data.err}</div>}
      {sec === 'summary' && <Summary data={data} year={year} now={now} />}
      {sec === 'works' && <Works data={data} year={year} q={q} />}
    </>
  );
}
