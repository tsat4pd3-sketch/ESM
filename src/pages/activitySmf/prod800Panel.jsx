/* ══ 📑 จุด OEE → หน้าตาม PowerPoint "Production - 800Ton - Menu" (06/12 · loop smf01) ══
   · <ProdSummaryPanel>  = Production-Summary "รายงานการบันทึกข้อมูลรายวัน" (กะ × พาร์ท · แถวรวม · ค้น SAP No · Export CSV)
   · <DieChangePanel>    = Dies Change Time Standard (กราฟ Actual เทียบ standard รายครั้ง + ตาราง)
   · <BreakdownPanel>    = BREAKDOWN (Edit-Downtime เดิม) — แท็บ 6 Big Loss + ปุ่มประเภท + Breakdown list + Export · ดูอย่างเดียว (บันทึกที่ Daily Report)
   · <SummaryOverallPanel> = Summary Overall "รายงานสรุปเวลาที่มีทั้งหมด" — แถบเวลา + ตารางสูญเสียนอกแผน/ในแผน (นาที·ครั้ง·MTTR) + เวลาในการทำงาน
   · ช่วงวันที่ผูก URL (`?from=&to=`) ใช้ร่วม 2 หน้า · สูตรอยู่ prod800.js / oee.js / pressSetup.js — ไม่มีสูตรในไฟล์นี้
   · ทะเบียนพาร์ท (dr_products) ยังไม่มีช่อง Model ⇒ ไม่มีคอลัมน์ Model (เขียนบอกบนจอ ห้ามเติมขีดหลอก) */
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Bar, CartesianGrid, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { tr } from '../../utils/i18n';
import { fmtDate } from '../../utils/dateFormat';
import { addDaysStr, getWorkDate } from '../../utils/workDate';
import { axisTick, tooltipProps } from '../../utils/chartAxis';
import { chartAnim } from '../../utils/motion';
import { csvText, downloadCsvDoc } from '../../utils/csvDoc';
import { loadDocForms } from '../../utils/docForms';
import useProd800 from './useProd800';
import { useSmfExport, useSmfQuery } from './smfTools';
import { dieChangeSummary, filterRows, LOSS_TABS, lossRowsInWindows, lossTabCounts, lossTables, stdNote, summaryTotals, timeFromRows, typeChips } from './prod800.js';
import { pctTone } from './stdOee.js';

const panel = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 'var(--r-lg)', boxShadow: 'var(--shadow-sm)', padding: 14 };
const head = { fontSize: 14, fontWeight: 800, color: 'var(--text)', marginBottom: 8 };
const inp = { width: 'auto', padding: '4px 8px', borderRadius: 'var(--ctl-r)', border: '1px solid var(--border)', background: 'var(--bg3)', color: 'var(--text)', fontSize: 12 };
const th = { position: 'sticky', top: 0, background: 'var(--accent-dim)', color: 'var(--text)', fontSize: 11, fontWeight: 800, padding: '6px 6px', borderBottom: '1px solid var(--border2)', textAlign: 'center', verticalAlign: 'bottom', lineHeight: 1.25 };
const td = { fontSize: 12, padding: '5px 6px', borderBottom: '1px solid var(--border)', whiteSpace: 'nowrap', textAlign: 'right' };
const tdL = { ...td, textAlign: 'left' };
const fmt = (v, d = 0) => (v == null || Number.isNaN(Number(v)) ? '–' : Number(v).toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }));
const hm = (ms) => { if (ms == null) return '–'; const x = new Date(ms); return `${String(x.getHours()).padStart(2, '0')}:${String(x.getMinutes()).padStart(2, '0')}`; };
const SHIFT = { day: 'เช้า', night: 'ดึก' };
const toneVar = (t) => (t === 'muted' ? 'var(--muted)' : t === 'text' ? 'var(--text)' : `var(--${t})`);

/** ช่วงวันที่ผูก URL — ใช้ร่วม Production-Summary / Dies Change */
function useRange() {
  const [sp, setSp] = useSearchParams();
  const today = getWorkDate();
  const to = sp.get('to') || today;
  const from = sp.get('from') || addDaysStr(to, -6);
  const set = (k, v) => { const n = new URLSearchParams(sp); if (v) n.set(k, v); else n.delete(k); setSp(n, { replace: true }); };
  return { from, to, today, setFrom: (v) => set('from', v), setTo: (v) => set('to', v) };
}

/** ช่วงวันที่ (ผูก URL) — 08/12 user ย้ายขึ้นหัวบอร์ดข้าง dropdown มุมมอง (siteBoard) แบบเดียวกับวัน/กะของ Line Monitor */
export function RangeControls() {
  const rg = useRange();
  return (
    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
      <span style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 700 }}>{tr('Start date')}</span>
      <input type="date" value={rg.from} max={rg.to} onChange={e => rg.setFrom(e.target.value)} aria-label={tr('วันเริ่ม')} style={inp} />
      <span style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 700 }}>{tr('End date')}</span>
      <input type="date" value={rg.to} max={rg.today} onChange={e => rg.setTo(e.target.value)} aria-label={tr('วันสิ้นสุด')} style={inp} />
    </div>
  );
}

/** แถบเสริมใต้หัว (สรุปสั้น/ลิงก์) — ไม่มีของ = ไม่วาด · วันที่อยู่หัวบอร์ดแล้ว */
function InfoBar({ children }) {
  if (!children) return null;
  return <div style={{ ...panel, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px' }}>{children}</div>;
}

function Status({ d }) {
  if (!d) return <div style={{ ...panel, color: 'var(--muted)', fontSize: 13 }}>{tr('กำลังโหลด…')}</div>;
  return (
    <>
      {d.error && <div style={{ ...panel, color: 'var(--red)', fontSize: 13 }}>⚠️ {tr(d.error)}</div>}
      {d.notes?.length > 0 && <div style={{ ...panel, color: 'var(--amber)', fontSize: 12 }}>⚠️ {d.notes.map(tr).join(' · ')}</div>}
    </>
  );
}

const Pct = ({ v, target }) => <span style={{ fontWeight: 700, color: toneVar(pctTone(v, target)) }}>{fmt(v, 1)}</span>;

/* ═══ Production-Summary ═══ */
export function ProdSummaryPanel({ site }) {
  const rg = useRange();
  const d = useProd800({ lineName: site.line_name, from: rg.from, to: rg.to });
  const q = useSmfQuery();   // 🔍 ปุ่มมาตรฐานบนหัวเพจ (08/12)
  const rows = useMemo(() => filterRows(d?.rows || [], q), [d, q]);
  const tot = useMemo(() => summaryTotals(rows), [rows]);

  const exportCsv = async () => {
    await loadDocForms().catch(() => null);
    const headers = ['ลำดับ', 'วันที่', 'กะ', 'SAP No', 'Part Name', 'Part No', 'Customer', 'C.T. (sec)', 'เวลาเริ่มผลิต', 'เวลาสิ้นสุดผลิต',
      'เวลาทั้งหมด (นาที)', 'เวลารับภาระงาน (นาที)', 'ชิ้นงานผลิตทั้งหมด', 'ชิ้นงานดี', 'ชิ้นงานเสีย', 'เวลาสูญเสียในแผน (นาที)', 'เวลาสูญเสียนอกแผน (นาที)', '%A', '%P', '%Q', '%OEE'];
    const body = rows.map((r, i) => [i + 1, r.workDate, SHIFT[r.shift] || r.shift, r.mats.join('/'), r.name || '', r.pNo || '', r.customer || '', r.ct ?? '',
      hm(r.start), hm(r.end), r.totalMin ?? '', r.loadMin, r.pcs, r.good, r.ng, r.plannedLossMin ?? '', r.unplannedLossMin, r.A ?? '', r.P ?? '', r.Q ?? '', r.oee ?? '']);
    body.push(['รวม', '', '', '', '', '', '', '', '', '', tot.totalMin, tot.loadMin, tot.pcs, tot.good, tot.ng, tot.plannedLossMin, tot.unplannedLossMin, tot.A ?? '', tot.P ?? '', tot.Q ?? '', tot.oee ?? '']);
    downloadCsvDoc('csv_smf_prod_summary', `production-summary_${site.line_name}_${d?.range?.from || rg.from}_${d?.range?.to || rg.to}.csv`, csvText(headers, body));
  };

  useSmfExport(exportCsv, { label: 'Export CSV', disabled: !rows.length });   // 📤 ปุ่มมาตรฐานบนหัวเพจ (08/12)

  if (!site.line_name) return <div style={{ ...panel, color: 'var(--amber)', fontSize: 13 }}>{tr('จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค')}</div>;
  const cols = ['ลำดับ', 'วันที่', 'กะ', 'SAP No.', 'Part Name', 'Part No', 'Customer', 'C.T. (sec)', 'เวลาเริ่มผลิต', 'เวลาสิ้นสุดผลิต', 'เวลาทั้งหมด', 'เวลารับภาระงาน',
    'จำนวนชิ้นงานผลิตทั้งหมด', 'จำนวนชิ้นงานดี', 'จำนวนชิ้นงานเสีย', 'เวลาที่สูญเสียในแผน', 'เวลาที่สูญเสียนอกแผน', '%A', '%P', '%Q', '%OEE'];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Status d={d} />
      {d && !d.error && (
        <div style={panel}>
          <div style={{ ...head, textAlign: 'center' }}>{tr('รายงานการบันทึกข้อมูลรายวัน')}</div>
          {!rows.length ? (
            <div style={{ color: 'var(--muted)', fontSize: 13, padding: 12 }}>
              {d.rows.length ? tr('ไม่พบพาร์ทตามคำค้น') : `${tr('ไม่มีกะที่ปิดแล้วของไลน์นี้ในช่วงที่เลือก')} (${d.sessionsN} ${tr('กะ')})`}
            </div>
          ) : (
            <div style={{ overflow: 'auto', maxHeight: 560 }}>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr>{cols.map(c => <th key={c} style={{ ...th, minWidth: c.length > 12 ? 70 : undefined, whiteSpace: c.length > 12 ? 'normal' : 'nowrap' }}>{tr(c)}</th>)}</tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.key}>
                      <td style={{ ...td, textAlign: 'center' }}>{i + 1}</td>
                      <td style={tdL}>{fmtDate(r.workDate)}</td>
                      <td style={tdL}>{tr(SHIFT[r.shift] || r.shift || '-')}</td>
                      <td style={tdL}>{r.mats.join(' / ')}</td>
                      <td style={{ ...tdL, whiteSpace: 'normal', minWidth: 160 }}>{r.name || '–'}</td>
                      <td style={tdL}>{r.pNo || '–'}</td>
                      <td style={tdL}>{r.customer || '–'}</td>
                      <td style={td}>{fmt(r.ct, 2)}</td>
                      <td style={{ ...td, textAlign: 'center' }}>{hm(r.start)}</td>
                      <td style={{ ...td, textAlign: 'center' }}>{hm(r.end)}</td>
                      <td style={td}>{fmt(r.totalMin)}</td>
                      <td style={td}>{fmt(r.loadMin)}</td>
                      <td style={td}>{fmt(r.pcs)}</td>
                      <td style={td}>{fmt(r.good)}</td>
                      <td style={{ ...td, color: r.ng > 0 ? 'var(--red)' : 'var(--text)' }}>{fmt(r.ng)}</td>
                      <td style={td}>{fmt(r.plannedLossMin)}</td>
                      <td style={td}>{fmt(r.unplannedLossMin)}</td>
                      <td style={td}><Pct v={r.A} /></td>
                      <td style={td}><Pct v={r.P} /></td>
                      <td style={td}><Pct v={r.Q} /></td>
                      <td style={td}>{r.overlap && <span title={tr('เดินพร้อมพาร์ทอื่น')} style={{ color: 'var(--amber)' }}>⧉ </span>}<Pct v={r.oee} /></td>
                    </tr>
                  ))}
                  <tr style={{ background: 'var(--bg3)' }}>
                    <td style={{ ...tdL, fontWeight: 800 }} colSpan={10}>{tr('รวม')} {rows.length} {tr('รายการ')}</td>
                    <td style={{ ...td, fontWeight: 800 }}>{fmt(tot.totalMin)}</td>
                    <td style={{ ...td, fontWeight: 800 }}>{fmt(tot.loadMin)}</td>
                    <td style={{ ...td, fontWeight: 800 }}>{fmt(tot.pcs)}</td>
                    <td style={{ ...td, fontWeight: 800 }}>{fmt(tot.good)}</td>
                    <td style={{ ...td, fontWeight: 800 }}>{fmt(tot.ng)}</td>
                    <td style={{ ...td, fontWeight: 800 }}>{fmt(tot.plannedLossMin)}</td>
                    <td style={{ ...td, fontWeight: 800 }}>{fmt(tot.unplannedLossMin)}</td>
                    <td style={td}><Pct v={tot.A} /></td>
                    <td style={td}><Pct v={tot.P} /></td>
                    <td style={td}><Pct v={tot.Q} /></td>
                    <td style={td}><Pct v={tot.oee} /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8, lineHeight: 1.6 }}>
            {tr('1 แถว = 1 กะ × 1 พาร์ท · เวลาเป็นนาที · %A/%P/%Q จากสูตรกลาง (ตัวเดียวกับ OEE Analytics) · แถวรวม = ตัวตั้งรวม ÷ ตัวหารรวม')}
            {' · '}{tr('เวลาสูญเสียในแผน = พักตามนโยบาย + หยุดในแผน · นอกแผน = หยุดนอกแผน')}
            {tot.overlap && <span style={{ color: 'var(--amber)' }}> · ⧉ {tr('มีพาร์ทเดินพร้อมกัน — นาทีหยุดถูกคิดให้ทุกพาร์ทที่คาบเวลา แถวรวมจึงบวกเป็นภาพรวมไลน์ไม่ได้')}</span>}
            {' · '}{tr('คิดจากข้อมูลกะ')}
            {d.ctLiveN > 0 && <span style={{ color: 'var(--amber)' }}> · {fmt(d.ctLiveN)} {tr('จาก')} {fmt(d.oeeSessN)} {tr('กะไม่มี CT ที่ตรึงตอนปิดกะ — ใช้ CT ในทะเบียนวันนี้')}</span>}
            {d.unknownQty > 0 && <span style={{ color: 'var(--amber)' }}> · {tr('ไม่รู้ CT')} {fmt(d.unknownQty)} {tr('ชิ้น — ไม่อยู่ในตาราง (ตั้ง CT ที่ทะเบียนพาร์ท)')}</span>}
            {' · '}{tr('ทะเบียนพาร์ทยังไม่มีช่อง Model — จึงไม่มีคอลัมน์ Model')}
          </div>
        </div>
      )}
    </div>
  );
}

/* ═══ Dies Change Time Standard ═══ */
export function DieChangePanel({ site }) {
  const rg = useRange();
  const d = useProd800({ lineName: site.line_name, from: rg.from, to: rg.to });
  const rows = useMemo(() => d?.dies || [], [d]);
  const sum = useMemo(() => dieChangeSummary(rows), [rows]);
  const data = rows.map(r => ({ name: String(r.item), actual: r.actual, standard: r.std }));

  if (!site.line_name) return <div style={{ ...panel, color: 'var(--amber)', fontSize: 13 }}>{tr('จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค')}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <InfoBar>
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>
          {sum.n} {tr('ครั้ง')} · {tr('เฉลี่ย')} {fmt(sum.avgActual, 1)} {tr('นาที/ครั้ง')}
          {sum.known > 0 && <> · <span style={{ color: sum.over ? 'var(--red)' : 'var(--green)', fontWeight: 700 }}>{tr('เกินมาตรฐาน')} {sum.over}/{sum.known}</span></>}
        </span>
      </InfoBar>
      <Status d={d} />
      {d && !d.error && (
        <>
          <div style={panel}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <span style={head}>Dies Change Time Standard</span>
              <span style={{ display: 'flex', gap: 14, fontSize: 12, color: 'var(--text2)' }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden style={{ width: 16, borderTop: '2px solid var(--blue)' }} />standard</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <span aria-hidden style={{ position: 'relative', width: 12, height: 12, borderRadius: 3, border: '1.5px solid var(--purple)', overflow: 'hidden' }}>
                    <span style={{ position: 'absolute', inset: 0, background: 'var(--purple)', opacity: 0.22 }} />
                  </span>Actual
                </span>
              </span>
            </div>
            {!rows.length ? (
              <div style={{ color: 'var(--muted)', fontSize: 13, padding: 12 }}>{tr('ไม่มีการเปลี่ยนแม่พิมพ์ (downtime ประเภท Set up) ในช่วงที่เลือก')}</div>
            ) : (
              <>
                <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>{tr('นาที / ครั้ง')}</div>
                <ResponsiveContainer width="100%" height={260}>
                  <ComposedChart data={data} margin={{ top: 22, right: 8, left: 0, bottom: 0 }}>
                    <CartesianGrid stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="name" tick={axisTick()} interval={0} tickLine={false} axisLine={{ stroke: 'var(--border2)' }} />
                    <YAxis width="auto" domain={[0, 'auto']} tick={axisTick()} tickLine={false} axisLine={false} />
                    <Tooltip {...tooltipProps()} cursor={{ fill: 'var(--accent-dim)' }} formatter={(v, k) => [v == null ? '–' : `${fmt(v, 1)} ${tr('นาที')}`, k]} labelFormatter={(l) => `${tr('ครั้งที่')} ${l}`} />
                    <Bar {...chartAnim()} dataKey="actual" name="Actual" fill="var(--purple)" fillOpacity={0.22} stroke="var(--purple)" strokeWidth={1.5} radius={[4, 4, 0, 0]} maxBarSize={46}>
                      <LabelList dataKey="actual" position="top" formatter={(v) => (v == null ? '' : fmt(v, 0))} style={{ fill: 'var(--text)', fontSize: 12 }} />
                    </Bar>
                    <Line {...chartAnim()} dataKey="standard" name="standard" stroke="var(--blue)" strokeWidth={2} dot={{ r: 3, fill: 'var(--blue)' }} connectNulls={false} />
                  </ComposedChart>
                </ResponsiveContainer>
              </>
            )}
          </div>

          {rows.length > 0 && (
            <div style={panel}>
              <div style={{ overflow: 'auto', maxHeight: 460 }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead><tr>{['Item', 'เวลา', 'ID (SAP No)', 'Part Name', 'Part No', 'Customer', 'เปลี่ยนจาก', 'เครื่อง', 'standard', 'Actual', 'หมายเหตุ'].map(c => <th key={c} style={th}>{tr(c)}</th>)}</tr></thead>
                  <tbody>
                    {rows.map(r => {
                      const over = r.std != null && r.actual != null && r.actual > r.std;
                      return (
                        <tr key={r.key}>
                          <td style={{ ...td, textAlign: 'center' }}>{r.item}</td>
                          <td style={tdL}>{r.at ? `${fmtDate(new Date(r.at))} ${hm(r.at)}` : '–'}</td>
                          <td style={tdL}>{r.toMat || <span style={{ color: 'var(--amber)' }}>{tr('ไม่ระบุพาร์ท')}</span>}</td>
                          <td style={{ ...tdL, whiteSpace: 'normal', minWidth: 160 }}>{r.name || '–'}</td>
                          <td style={tdL}>{r.pNo || '–'}</td>
                          <td style={tdL}>{r.customer || '–'}</td>
                          <td style={tdL}>{r.fromMat || '–'}</td>
                          <td style={tdL}>{r.machineNo || '–'}</td>
                          <td style={td}>{fmt(r.std, 1)}</td>
                          <td style={{ ...td, fontWeight: 700, color: over ? 'var(--red)' : 'var(--text)' }}>{fmt(r.actual, 1)}{r.open ? ` (${tr('ยังไม่จบ')})` : ''}</td>
                          <td style={{ ...tdL, color: 'var(--muted)', whiteSpace: 'normal', minWidth: 140 }}>{r.std == null || r.stdState === 'unknown_height' || r.stdState === 'no_height_rule' ? tr(stdNote(r.stdState) || '') : ''}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8, lineHeight: 1.6 }}>
                {tr('Actual = นาทีของใบ downtime ประเภท Set up (เปลี่ยนแม่พิมพ์) · standard = กฎเวลาเปลี่ยนรุ่นในทะเบียนแม่พิมพ์ (เวลาฐาน + ผลต่างความสูงแม่พิมพ์)')}
                {!d.rule && <span style={{ color: 'var(--amber)' }}> · {tr('ไลน์นี้ยังไม่มีกฎเวลาเปลี่ยนรุ่น — standard ว่างทุกแถว (ตั้งที่ ทะเบียนแม่พิมพ์ › กฎเวลาเปลี่ยนรุ่น)')}</span>}
                {sum.noMat > 0 && <span style={{ color: 'var(--amber)' }}> · {sum.noMat} {tr('ครั้งไม่ระบุพาร์ท')}</span>}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ═══ BREAKDOWN ═══ */
const chipBtn = (on) => ({ padding: '5px 12px', borderRadius: 'var(--r-sm, 6px)', fontSize: 12, fontWeight: 700, cursor: 'pointer',
  border: `1px solid ${on ? 'var(--accent)' : 'var(--border)'}`, background: on ? 'var(--accent-dim)' : 'var(--bg3)', color: on ? 'var(--accent)' : 'var(--text2)' });

export function BreakdownPanel({ site }) {
  const rg = useRange();
  const d = useProd800({ lineName: site.line_name, from: rg.from, to: rg.to });
  const [tab, setTab] = useState('all');
  const [type, setType] = useState(null);
  const all = useMemo(() => d?.breakdown || [], [d]);
  const counts = useMemo(() => lossTabCounts(all), [all]);
  const inTab = useMemo(() => (tab === 'all' ? all : all.filter(r => r.loss === tab)), [all, tab]);
  const chips = useMemo(() => typeChips(inTab), [inTab]);
  const rows = useMemo(() => (type ? inTab.filter(r => r.type === type) : inTab), [inTab, type]);
  const totalMin = rows.reduce((a, r) => a + (r.min || 0), 0);
  const pickTab = (k) => { setTab(k); setType(null); };

  const exportCsv = async () => {
    await loadDocForms().catch(() => null);
    const headers = ['นาที', 'เวลาเริ่ม', 'วันที่งาน', 'กะ', 'Part Name', 'Part No', 'SAP No', 'กลุ่ม (6 Big Loss)', 'ประเภท Downtime', 'ในแผน/นอกแผน', 'รายละเอียด', 'เครื่อง'];
    const body = rows.map(r => [r.min ?? '', r.at ? new Date(r.at).toISOString() : '', r.workDate || '', SHIFT[r.shift] || r.shift || '', r.name || '', r.pNo || '', r.mat || '',
      LOSS_TABS.find(t => t.key === r.loss)?.label || r.loss, r.type, r.planned ? 'ในแผน' : 'นอกแผน', r.detail || '', r.machineNo || '']);
    downloadCsvDoc('csv_smf_breakdown', `breakdown_${site.line_name}_${d?.range?.from || rg.from}_${d?.range?.to || rg.to}.csv`, csvText(headers, body));
  };

  useSmfExport(exportCsv, { label: 'Export CSV', disabled: !rows.length });   // 📤 ปุ่มมาตรฐานบนหัวเพจ (08/12)

  if (!site.line_name) return <div style={{ ...panel, color: 'var(--amber)', fontSize: 13 }}>{tr('จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค')}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <InfoBar>
        <Link className="pg-btn" to="/daily-report">＋ {tr('บันทึก Downtime (Daily Report)')}</Link>
      </InfoBar>
      <Status d={d} />
      {d && !d.error && (
        <>
          <div style={{ ...panel, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', borderBottom: '1px solid var(--border)', paddingBottom: 10 }}>
              <button type="button" style={chipBtn(tab === 'all')} onClick={() => pickTab('all')}>{tr('ทั้งหมด')} ({all.length})</button>
              {LOSS_TABS.map(t => (
                <button key={t.key} type="button" style={{ ...chipBtn(tab === t.key), opacity: counts[t.key] ? 1 : 0.55 }} onClick={() => pickTab(t.key)}>
                  {t.icon} {tr(t.label)} ({counts[t.key] || 0})
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              {chips.length === 0 && <span style={{ fontSize: 12, color: 'var(--muted)' }}>{tr('ไม่มี downtime ในกลุ่มนี้')}</span>}
              {chips.map(c => (
                <button key={c.type} type="button" onClick={() => setType(type === c.type ? null : c.type)}
                  style={{ ...chipBtn(type === c.type), background: type === c.type ? 'var(--blue)' : 'var(--blue-dim)', color: type === c.type ? 'var(--bg)' : 'var(--blue)', borderColor: 'var(--blue-line)' }}>
                  {c.type} · {c.n}
                </button>
              ))}
            </div>
          </div>

          <div style={panel}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8, flexWrap: 'wrap' }}>
              <span style={head}>Breakdown list</span>
              <span style={{ fontSize: 12, color: 'var(--text2)' }}>{rows.length} {tr('ใบ')} · {fmt(totalMin)} {tr('นาที')}</span>
            </div>
            {!rows.length ? <div style={{ color: 'var(--muted)', fontSize: 13, padding: 12 }}>{tr('ไม่มี downtime ในช่วง/กลุ่มที่เลือก')}</div> : (
              <div style={{ overflow: 'auto', maxHeight: 520 }}>
                <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                  <thead><tr>{['Min', 'Downtime Time', 'Part Name', 'Part No', 'Downtime', 'Detail', 'SAP', 'เครื่อง', 'ในแผน'].map(c => <th key={c} style={{ ...th, background: 'var(--red-dim)' }}>{tr(c)}</th>)}</tr></thead>
                  <tbody>
                    {rows.map(r => (
                      <tr key={r.key}>
                        <td style={{ ...td, fontWeight: 700 }}>{fmt(r.min, 1)}{r.open ? ` (${tr('ยังไม่จบ')})` : ''}</td>
                        <td style={tdL}>{r.at ? `${fmtDate(new Date(r.at))} ${hm(r.at)}` : `${r.workDate ? fmtDate(r.workDate) : '–'} · ${tr('ไม่มีเวลาเริ่ม')}`}</td>
                        <td style={{ ...tdL, whiteSpace: 'normal', minWidth: 150 }}>{r.name || '–'}</td>
                        <td style={tdL}>{r.pNo || '–'}</td>
                        <td style={tdL}>{r.type}</td>
                        <td style={{ ...tdL, whiteSpace: 'normal', minWidth: 180 }}>{r.detail || '–'}</td>
                        <td style={tdL}>{r.mat || '–'}</td>
                        <td style={tdL}>{r.machineNo || '–'}</td>
                        <td style={{ ...tdL, color: r.planned ? 'var(--amber)' : 'var(--text2)' }}>{tr(r.planned ? 'ในแผน' : 'นอกแผน')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 8, lineHeight: 1.6 }}>
              {tr('แท็บ = กลุ่ม 6 Big Loss จากทะเบียนประเภท downtime · ปุ่มฟ้า = ประเภท downtime · นาที = เวลาหยุดเต็มของใบ (รวมกะที่ยังเปิด)')}
              {' · '}{tr('จอนี้ดูอย่างเดียว — บันทึก/แก้ downtime ที่ Daily Report')}
              {counts.none > 0 && <span style={{ color: 'var(--amber)' }}> · {counts.none} {tr('ใบเป็นประเภทที่ยังไม่จัดกลุ่ม 6 Big Loss (ตั้งที่ Daily Report › ตั้งค่า)')}</span>}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ═══ Summary Overall ═══ */
function LossTable({ title, data }) {
  return (
    <div style={{ ...panel, padding: 0, overflow: 'hidden', flex: 1, minWidth: 320 }}>
      <table style={{ borderCollapse: 'collapse', width: '100%' }}>
        <thead><tr>{[title, 'เวลาสูญเสีย (Minute)', 'จำนวนครั้ง (Frequency)', 'เฉลี่ย (MTTR)'].map(c => <th key={c} style={th}>{tr(c)}</th>)}</tr></thead>
        <tbody>
          {data.rows.length === 0 && <tr><td colSpan={4} style={{ ...tdL, color: 'var(--muted)' }}>{tr('ไม่มี')}</td></tr>}
          {data.rows.map(r => (
            <tr key={r.name} style={r.vague ? { color: 'var(--muted)' } : undefined}>
              <td style={{ ...tdL, whiteSpace: 'normal' }}>{r.name}{r.vague ? ` · ${tr('ชี้เป้าไม่ได้')}` : ''}</td>
              <td style={td}>{fmt(r.min)}</td>
              <td style={td}>{fmt(r.n)}</td>
              <td style={td}>{fmt(r.mttr, 2)}</td>
            </tr>
          ))}
          {data.rows.length > 0 && (
            <tr style={{ background: 'var(--bg3)' }}>
              <td style={{ ...tdL, fontWeight: 800 }}>{tr('รวม')}</td>
              <td style={{ ...td, fontWeight: 800 }}>{fmt(data.total)}</td>
              <td style={{ ...td, fontWeight: 800 }}>{fmt(data.n)}</td>
              <td style={{ ...td, fontWeight: 800 }}>{data.n ? fmt(data.total / data.n, 2) : '–'}</td>
            </tr>
          )}
        </tbody>
      </table>
      {data.vaguePct > 0 && <div style={{ fontSize: 11, color: 'var(--amber)', padding: '6px 10px' }}>⚠️ {tr('อื่นๆ/ไม่ระบุ')} {data.vaguePct}% {tr('ของนาที — ชี้เป้าไม่ได้ (เลือกประเภทให้ตรงตอนบันทึก)')}</div>}
    </div>
  );
}

export function SummaryOverallPanel({ site }) {
  const rg = useRange();
  const d = useProd800({ lineName: site.line_name, from: rg.from, to: rg.to });
  const q = useSmfQuery();   // 🔍 ปุ่มมาตรฐานบนหัวเพจ (08/12)
  /* 09/12 ช่องค้นต้องกรอง "ทุกก้อน" ของหน้านี้ด้วยชุดเดียวกัน (user: ตัวกรองเดียวกัน ข้อมูลต้องตรงกัน)
     ค้นแล้ว = แถว Production-Summary ที่เจอ (filterRows ตัวเดียวกับหน้า Production-Summary)
       → แถบ/ตารางเวลา = ผลรวมช่วงเวลาของพาร์ทที่เจอ · ตารางสาเหตุ = ใบ downtime ที่คาบช่วงเวลาเดียวกัน
     ไม่ค้น = ทั้งไลน์ (กะที่คิด OEE ได้ชุดเดียวกันทั้ง 2 ก้อน — useProd800) */
  const qOn = !!String(q || '').trim();
  const hitRows = useMemo(() => (qOn ? filterRows(d?.rows || [], q) : null), [d, q, qOn]);
  const src = useMemo(() => (hitRows ? lossRowsInWindows(d?.breakdownOee || [], hitRows) : d?.breakdownOee || []), [d, hitRows]);
  const lt = useMemo(() => lossTables(src), [src]);
  const t = useMemo(() => (hitRows ? timeFromRows(hitRows) : d?.time), [d, hitRows]);
  const bar = t && t.availMin > 0 ? [
    { k: 'run', label: 'เวลาที่ทำงานจริง (Operation Time)', v: t.runMin, c: 'var(--green)' },
    { k: 'plan', label: 'เวลาสูญเสียในแผน (Plan Loss Time)', v: t.planLossMin, c: 'var(--amber)' },
    { k: 'loss', label: 'เวลาสูญเสียนอกแผน (Loss Time)', v: t.lossMin, c: 'var(--red)' },
  ] : [];
  const barSum = bar.reduce((a, b) => a + b.v, 0) || 1;

  if (!site.line_name) return <div style={{ ...panel, color: 'var(--amber)', fontSize: 13 }}>{tr('จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค')}</div>;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <Status d={d} />
      {d && !d.error && (
        <>
          <div style={panel}>
            <div style={{ ...head, textAlign: 'center' }}>{tr('รายงานสรุปเวลาที่มีทั้งหมด')}</div>
            {!bar.length ? <div style={{ color: 'var(--muted)', fontSize: 13, padding: 12 }}>{tr('ไม่มีกะที่ปิดแล้ว (มีใบผลิต) ของไลน์นี้ในช่วงที่เลือก')}</div> : (
              <>
                <div style={{ display: 'flex', height: 34, borderRadius: 'var(--r-sm, 6px)', overflow: 'hidden', border: '1px solid var(--border)' }}>
                  {bar.filter(b => b.v > 0).map(b => (
                    <div key={b.k} title={`${tr(b.label)} ${fmt(b.v)} ${tr('นาที')}`} style={{ width: `${(b.v / barSum) * 100}%`, background: b.c, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12, fontWeight: 800, color: 'var(--bg)', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                      {b.v / barSum >= 0.08 ? `${Math.round((b.v / barSum) * 100)}%` : ''}
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: 18, justifyContent: 'center', flexWrap: 'wrap', marginTop: 8, fontSize: 12, color: 'var(--text2)' }}>
                  {bar.map(b => <span key={b.k} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><span aria-hidden style={{ width: 10, height: 10, borderRadius: 2, background: b.c }} />{tr(b.label)}</span>)}
                </div>
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <LossTable title={tr("เวลาสูญเสียนอกแผน")} data={lt.unplanned} />
            <LossTable title={tr("เวลาสูญเสียในแผน")} data={lt.planned} />
          </div>

          {t && (
            <div style={{ ...panel, padding: 0, overflow: 'hidden', maxWidth: 680, alignSelf: 'center', width: '100%' }}>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <thead><tr><th style={th}>{tr('เวลาในการทำงาน')}</th><th style={th}>{tr('ใช้เวลาไป (Minute)')}</th></tr></thead>
                <tbody>
                  {[['เวลาทั้งหมด (Available Time)', t.availMin], ['เวลาสูญเสียในแผน (Plan Loss Time)', t.planLossMin], ['  · ในนั้นเป็นพักตามนโยบาย', t.breakMin],
                    ['เวลาสูญเสียนอกแผน (Loss Time)', t.lossMin], ['เวลาที่ทำงานจริง (Operation Time)', t.runMin]].map(([l, v]) => (
                    <tr key={l}><td style={{ ...tdL, paddingLeft: l.startsWith(' ') ? 24 : 6, color: l.startsWith(' ') ? 'var(--muted)' : 'var(--text)' }}>{tr(l.trim())}</td><td style={td}>{fmt(v)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div style={{ fontSize: 11, color: 'var(--muted)', lineHeight: 1.6 }}>
            {tr('ตารางสาเหตุ = นาทีเต็มของใบ downtime (เครื่องหยุดกี่นาที) · MTTR = นาที ÷ ครั้ง · ตารางเวลาในการทำงาน = ฐานเวลา OEE ของกะที่ปิดแล้ว')} ({t?.shifts || 0} {tr('กะ')})
            {' — '}{tr('หักช่วงพักไม่ซ้ำ จึงไม่เท่ากับผลรวมตารางสาเหตุ')}
            {d.dtSkipped?.n > 0 && ` · ${tr('ไม่นับ downtime ของกะที่ไม่มีใบผลิต')} ${d.dtSkipped.n} ${tr('ใบ')} (${fmt(d.dtSkipped.min)} ${tr('นาที')}) ${tr('— ดูครบที่ BREAKDOWN')}`}
            {qOn && ` · ${tr('ค้นพาร์ท: ทุกตารางนับเฉพาะช่วงเวลาที่พาร์ทที่ค้นเจอเดิน (downtime ทุกใบที่คาบช่วงนั้น)')}`}
            {qOn && t?.overlap && ` · ${tr('มีช่วงที่เดินพร้อมพาร์ทอื่น — นาทีช่วงคาบถูกนับให้ทุกพาร์ท')}`}
          </div>
        </>
      )}
    </div>
  );
}
