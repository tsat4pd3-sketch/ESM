/* ══ 📑 จุด OEE → หน้าตาม PowerPoint "Production - 800Ton - Menu" (06/12 · loop smf01) ══
   · <ProdSummaryPanel>  = Production-Summary "รายงานการบันทึกข้อมูลรายวัน" (กะ × พาร์ท · แถวรวม · ค้น SAP No · Export CSV)
   · <DieChangePanel>    = Dies Change Time Standard (กราฟ Actual เทียบ standard รายครั้ง + ตาราง)
   · ช่วงวันที่ผูก URL (`?from=&to=`) ใช้ร่วม 2 หน้า · สูตรอยู่ prod800.js / oee.js / pressSetup.js — ไม่มีสูตรในไฟล์นี้
   · ทะเบียนพาร์ท (dr_products) ยังไม่มีช่อง Model ⇒ ไม่มีคอลัมน์ Model (เขียนบอกบนจอ ห้ามเติมขีดหลอก) */
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Bar, CartesianGrid, ComposedChart, LabelList, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import SearchInput from '../../components/SearchInput';
import { tr } from '../../utils/i18n';
import { fmtDate } from '../../utils/dateFormat';
import { addDaysStr, getWorkDate } from '../../utils/workDate';
import { axisTick, tooltipProps } from '../../utils/chartAxis';
import { chartAnim } from '../../utils/motion';
import { csvText, downloadCsvDoc } from '../../utils/csvDoc';
import { loadDocForms } from '../../utils/docForms';
import useProd800, { MAX_DAYS } from './useProd800';
import { dieChangeSummary, filterRows, stdNote, summaryTotals } from './prod800.js';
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

function RangeBar({ rg, children, lineName }) {
  return (
    <div style={{ ...panel, display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap', padding: '10px 14px' }}>
      <span style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 700 }}>{tr('Start date')}</span>
      <input type="date" value={rg.from} max={rg.to} onChange={e => rg.setFrom(e.target.value)} aria-label={tr('วันเริ่ม')} style={inp} />
      <span style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 700 }}>{tr('End date')}</span>
      <input type="date" value={rg.to} max={rg.today} onChange={e => rg.setTo(e.target.value)} aria-label={tr('วันสิ้นสุด')} style={inp} />
      <span style={{ fontSize: 12, color: 'var(--muted)' }}>{lineName} · {tr('สูงสุด')} {MAX_DAYS} {tr('วัน')}</span>
      <div style={{ flex: 1 }} />
      {children}
    </div>
  );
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
  const [q, setQ] = useState('');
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

  if (!site.line_name) return <div style={{ ...panel, color: 'var(--amber)', fontSize: 13 }}>{tr('จุดนี้ยังไม่ผูกไลน์ — ตั้งที่ Setting › จุดโปรเจค')}</div>;
  const cols = ['ลำดับ', 'วันที่', 'กะ', 'SAP No.', 'Part Name', 'Part No', 'Customer', 'C.T. (sec)', 'เวลาเริ่มผลิต', 'เวลาสิ้นสุดผลิต', 'เวลาทั้งหมด', 'เวลารับภาระงาน',
    'จำนวนชิ้นงานผลิตทั้งหมด', 'จำนวนชิ้นงานดี', 'จำนวนชิ้นงานเสีย', 'เวลาที่สูญเสียในแผน', 'เวลาที่สูญเสียนอกแผน', '%A', '%P', '%Q', '%OEE'];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      <RangeBar rg={rg} lineName={site.line_name}>
        <SearchInput value={q} onChange={setQ} placeholder={tr('ค้น SAP No / Part No / ชื่อ')} grow={false} />
        <button className="pg-btn" onClick={exportCsv} disabled={!rows.length}>⬇ {tr('Export CSV')}</button>
      </RangeBar>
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
      <RangeBar rg={rg} lineName={site.line_name}>
        <span style={{ fontSize: 12, color: 'var(--text2)' }}>
          {sum.n} {tr('ครั้ง')} · {tr('เฉลี่ย')} {fmt(sum.avgActual, 1)} {tr('นาที/ครั้ง')}
          {sum.known > 0 && <> · <span style={{ color: sum.over ? 'var(--red)' : 'var(--green)', fontWeight: 700 }}>{tr('เกินมาตรฐาน')} {sum.over}/{sum.known}</span></>}
        </span>
      </RangeBar>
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
