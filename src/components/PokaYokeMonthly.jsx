/* ── 📅 Poka-Yoke ตารางรายเดือน — แท็บย่อย `?sub=monthly` ของ /daily-checker?tab=pokayoke (2026-12-01) ──
   ต้นแบบมาตรฐาน Daily Checker (user เคาะ 01/12): ① ลงผลกะนี้ · **② ตารางรายเดือน** · ③ ตั้งค่า
   · แถว = อุปกรณ์ · คอลัมน์ = วัน · ช่อง = ✓/✗ หรือสถานะวัน (`CHECK_DAY_META` · ห้ามแต่งเอง · UI §6.29)
   · สูตรทั้งหมดอยู่ `lib/pokayokeMonthly.js` (pure · มีเทส) — **ห้ามตัดสินสถานะช่องเองในไฟล์นี้**
   · ตาราง = อ่านอย่างเดียว (ลงผลย้อนหลังไม่ได้แล้ว) · กดช่อง = ดูรายละเอียดผลนั้น
   · ✍️ การเซ็นรอบ (e-Workflow) ย้ายมาเลือกวันได้ที่นี่ — หน้าลงผลล็อกวันเป็นวันนี้ ⇒ รอบรายสัปดาห์ที่จบแล้ว
     ต้องมีทางเข้าไปเซ็น (เซ็นย้อนหลัง ≠ ลงผลย้อนหลัง) · กดหัวคอลัมน์วัน = เลือกวันของแผงเซ็น
   · Excel = ทะเบียน `/doc-forms` คีย์ `xlsx_pokayoke_monthly` (เลขฟอร์มอยู่ที่ชื่อไฟล์ · ห้ามแทรกแถวบนสุด) */
import { usePageTools } from './Page';
import { useEffect, useMemo, useState } from 'react';
import { supabase } from '../supabaseClient';
import { toast } from './Toast';
import FilterBar from './FilterBar';
import Segmented from './Segmented';
import LineSelect from './LineSelect';
import NoticeBar from './NoticeBar';
import WfRoundPanel from './WfRoundPanel';
import { fetchAllPages } from '../utils/fetchByIds';
import { loadRunDays } from '../utils/runDays';
import { CHECK_DAY, CHECK_DAY_META, CHECK_DAY_LEGEND, checkDaysNote } from '../utils/dailyCheckDay';
import { loadCompanyCalendar } from '../utils/companyCalendar';
import { isWorkingDayFrom } from '../utils/workingDay';
import { getWorkDate, getCurrentShift } from '../utils/workDate';
import { loadDocForms } from '../utils/docForms';
import { xlsxDocName } from '../utils/csvDoc';
import { buildPokayokeMonthly, pokayokeMonthlyAoa, daysOfMonth, PY_RESULT_META } from '../lib/pokayokeMonthly';
import { tr, dateLocale } from '../utils/i18n';
import Icon from './Icon';

const SHIFT_OPTIONS = [{ value: 'day', label: 'กะเช้า' }, { value: 'night', label: 'กะดึก' }];
const metaOf = (s) => CHECK_DAY_META[s];
const fmtWhen = (iso) => (iso ? new Date(iso).toLocaleString(dateLocale(), { timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
const cellBase = { border: '1px solid var(--border)', textAlign: 'center', fontSize: 11.5, minWidth: 26, padding: '3px 1px', whiteSpace: 'nowrap' };
// ชื่ออุปกรณ์ยาว = ตัดบรรทัดในคอลัมน์ตัวเอง (cellBase เป็น nowrap ⇒ เดิมล้นทับช่องวันที่ 1-3)
const stickyCol = { position: 'sticky', left: 0, background: 'var(--card)', zIndex: 1, textAlign: 'left', minWidth: 180, maxWidth: 240, width: 240, padding: '3px 8px', whiteSpace: 'normal', overflowWrap: 'anywhere' };

export default function PokaYokeMonthly({ visibleLines = [], selLine, onLine }) {
  const [month, setMonth] = useState(() => getWorkDate().slice(0, 7));
  const [shift, setShift] = useState(() => getCurrentShift());   // เปิดมาที่กะปัจจุบัน (ไม่ตายตัวที่กะเช้า)
  const [raw, setRaw] = useState(null);       // { key, devices, checks, runs, truncated }
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);
  const [cal, setCal] = useState(null);
  const [pick, setPick] = useState(null);     // ช่องที่กดดูรายละเอียด { device, cell }
  const [signDate, setSignDate] = useState(null);
  const [exporting, setExporting] = useState(false);

  useEffect(() => { loadDocForms().catch(() => {}); }, []);   // ชื่อไฟล์ Excel อ่านเลขฟอร์มแบบ sync — warm cache
  useEffect(() => {
    let alive = true;
    loadCompanyCalendar().then(m => { if (alive) setCal(m); }).catch(() => { if (alive) setCal(null); });
    return () => { alive = false; };
  }, []);

  // โหลดใหม่เมื่อเปลี่ยนไลน์/เดือน (กะ = คิดใหม่จากชุดเดิม) · คำตอบที่มาช้าของตัวเลือกเก่าถูกทิ้ง
  useEffect(() => {
    if (!selLine || !month) return undefined;   // ไม่มีไลน์ = ไม่โหลด (rep คิดจาก key ⇒ ชุดเก่าไม่ถูกโชว์)
    let alive = true;
    const days = daysOfMonth(month);
    const from = days[0], to = days[days.length - 1];
    const key = `${selLine}|${month}`;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-change มาตรฐาน · มี guard alive
    setLoading(true); setErr(''); setPick(null);
    (async () => {
      const dRes = await supabase.from('pokayoke_devices').select('id, code, name, station, is_active, sort, line_name, created_at')
        .eq('line_name', selLine).order('sort').order('id');
      if (dRes.error) throw new Error(dRes.error.message);
      const devs = dRes.data || [];
      const ids = devs.map(d => d.id);
      const cRes = ids.length
        ? await fetchAllPages(() => supabase.from('pokayoke_checks')
            .select('id, device_id, check_date, shift, result, note, checker_name, checker_code, created_at')
            .in('device_id', ids).gte('check_date', from).lte('check_date', to))
        : { rows: [], error: null, truncated: false };
      if (cRes.error) throw new Error(cRes.error);
      const runs = await loadRunDays({ lineNames: [selLine], from, to });
      return { key, devices: devs, checks: cRes.rows, runs, truncated: cRes.truncated };
    })().then(r => { if (alive) { setRaw(r); setLoading(false); } })
      .catch(e => { if (alive) { setErr(e?.message || String(e)); setRaw(null); setLoading(false); } });
    return () => { alive = false; };
  }, [selLine, month]);

  const rep = useMemo(() => {
    if (!raw || raw.key !== `${selLine}|${month}`) return null;
    const usedIds = new Set(raw.checks.filter(c => c.shift === shift).map(c => c.device_id));
    // อุปกรณ์ที่ปิดใช้งานแล้วยังโชว์ ถ้ามีผลในเดือนนี้ (ประวัติห้ามหายจากรายงาน)
    const devices = raw.devices.filter(d => d.is_active || usedIds.has(d.id));
    return buildPokayokeMonthly({
      month, shift, devices, checks: raw.checks, runs: raw.runs,
      isWorkingDay: cal ? (d => isWorkingDayFrom(cal, d)) : null,
    });
  }, [raw, selLine, month, shift, cal]);

  const holiday = (d) => (cal ? isWorkingDayFrom(cal, d) === false : false);
  const today = getWorkDate();
  const monthDays = rep?.days || daysOfMonth(month);
  const defaultSign = monthDays.includes(today) ? today : monthDays[monthDays.length - 1];
  const signOn = signDate && monthDays.includes(signDate) ? signDate : defaultSign;
  const signHasData = !!raw?.checks?.some(c => c.check_date === signOn && c.shift === shift);

  const exportXlsx = async () => {
    if (!rep) return;
    setExporting(true);
    try {
      const XLSX = await import('xlsx');
      const ws = XLSX.utils.aoa_to_sheet(pokayokeMonthlyAoa(rep, metaOf));
      ws['!cols'] = [{ wch: 10 }, { wch: 28 }, { wch: 14 }, ...rep.days.map(() => ({ wch: 4 })), ...Array(5).fill({ wch: 9 })];
      const notes = [
        ['รายงาน Poka-Yoke รายเดือน', `${selLine} · ${month} · ${shift === 'day' ? 'กะเช้า' : 'กะดึก'}`],
        ['สรุป', checkDaysNote(rep.sum) + (rep.sum.pct != null ? ` · ความครบ ${rep.sum.pct}%` : '') + ` · ไม่ผ่าน ${rep.failN} ครั้ง`],
        ['ความครบ (%)', 'อุปกรณ์-วันที่ตรวจแล้ว ÷ (ตรวจแล้ว + ขาด) — ไม่นับวันไม่ได้ผลิต/วันหยุด/ไม่รู้/กะที่ยังไม่จบ'],
        [],
        ['ผลในช่อง', 'ความหมาย'],
        ...Object.values(PY_RESULT_META).map(m => [m.mark, m.label]),
        [],
        ['สถานะวัน', 'ความหมาย'],
        ...CHECK_DAY_LEGEND.map(k => [CHECK_DAY_META[k].mark, CHECK_DAY_META[k].label]),
        ['(ว่าง)', 'วันหยุดโรงงาน / ยังไม่ถึงกะ'],
        ...(raw?.runs?.days == null ? [[], ['⚠', 'อ่านตารางเปิดกะไม่สำเร็จ — วันที่ไม่ได้ตรวจแสดงเป็น "?" ไม่ใช่ "ขาด"']] : []),
        ...(raw?.truncated ? [[], ['⚠', 'โหลดผลทดสอบไม่ครบ (เกินเพดาน) — ตัวเลขในไฟล์นี้อาจต่ำกว่าจริง']] : []),
      ];
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Poka-Yoke รายเดือน');
      XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(notes), 'คำอธิบาย');
      XLSX.writeFile(wb, xlsxDocName('xlsx_pokayoke_monthly', `PokaYoke_${selLine}_${month}_${shift}`));
    } catch (e) {
      toast.error(`${tr('ส่งออก Excel ไม่สำเร็จ')}: ${e?.message || e}`);
    } finally { setExporting(false); }
  };

  const hosted = usePageTools([{ key: 'export', label: 'ส่งออก Excel', disabled: !rep || exporting || !rep.rows.length, why: 'ยังไม่มีข้อมูลให้ส่งออก', onClick: () => exportXlsx() }]);

  return (
    <div>
      <FilterBar style={{ marginBottom: 12 }}>
        <span className="filter-label">{tr('ไลน์ / พื้นที่')}</span>
        <LineSelect lines={visibleLines} value={selLine} onChange={onLine} placeholder={null} />
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--muted)' }}>
          {tr('เดือน')} <input type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
        </label>
        <Segmented label={tr('กะ')} value={shift} onChange={setShift} options={SHIFT_OPTIONS.map(o => ({ ...o, label: tr(o.label) }))} />
        <span className="spacer" />
        {rep && <span className="filter-count">{rep.rows.length} {tr('อุปกรณ์')}</span>}
        {!hosted && <button type="button" onClick={exportXlsx} disabled={!rep || exporting || !rep.rows.length}
          style={{ background: 'var(--bg3-surf)', border: '1px solid var(--border)', color: 'var(--text2)', borderRadius: 'var(--r-md)', padding: '5px 12px', fontSize: 12, fontWeight: 700 }}>
          {exporting ? tr('⏳ กำลังส่งออก…') : <><Icon glyph="📥" size="1em" /> {'Excel'}</>}
        </button>}
      </FilterBar>

      {err && <NoticeBar tone="bad" style={{ marginBottom: 12 }}>{tr('โหลดตาราง Poka-Yoke ไม่สำเร็จ')}: {err} — {tr('ตารางไม่แสดง (ไม่ได้แปลว่าไม่มีใครตรวจ) · ลองรีเฟรช')}</NoticeBar>}
      {loading && !rep && <div style={{ color: 'var(--muted)', textAlign: 'center', padding: 40 }}>{tr('กำลังโหลด...')}</div>}

      {rep && (
        <div className="card" style={{ padding: 16, opacity: loading ? 0.6 : 1, marginBottom: 12 }}>
          <div style={{ fontSize: 13, color: 'var(--text2)', marginBottom: 8 }}>
            <span style={{ color: rep.sum.missed ? 'var(--red)' : 'var(--text2)' }}>{checkDaysNote(rep.sum)}</span>
            {rep.sum.pct != null && <> · {tr('ความครบ')} <b style={{ color: 'var(--text)' }}>{rep.sum.pct}%</b></>}
            {' · '}<span style={{ color: rep.failN ? 'var(--red)' : 'var(--muted)', fontWeight: rep.failN ? 800 : 500 }}>{tr('ไม่ผ่าน')} {rep.failN} {tr('ครั้ง')}</span>
            <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 3 }}>
              {tr('นับเป็น "อุปกรณ์-วัน" ของกะที่เลือก · ความครบ = ตรวจแล้ว ÷ (ตรวจแล้ว + ขาด) — ไม่นับวันไม่ได้ผลิต/วันหยุด/ไม่รู้ · กะที่กำลังเดินยังไม่ตัดสิน · ลงผลได้เฉพาะกะปัจจุบันที่แท็บ "ลงผลกะนี้"')}
            </div>
            {raw?.runs?.days == null && <div style={{ marginTop: 3, fontSize: 11.5, color: 'var(--amber)', fontWeight: 700 }}>❔ {tr('อ่านตารางเปิดกะไม่สำเร็จ — วันที่ยังไม่ได้ตรวจแสดงเป็น “?” ไม่ใช่ “ขาด” · ตัวเลขขาดตรวจอาจต่ำกว่าจริง')}</div>}
            {raw?.truncated && <div style={{ marginTop: 3, fontSize: 11.5, color: 'var(--amber)', fontWeight: 700 }}>⚠ {tr('โหลดผลทดสอบไม่ครบ (เกินเพดาน) — ตัวเลขอาจต่ำกว่าจริง')}</div>}
            {!cal && <div style={{ marginTop: 3, fontSize: 11, color: 'var(--muted)' }}>{tr('ยังโหลดปฏิทินบริษัทไม่ได้ — ยังไม่ระบายวันหยุด')}</div>}
          </div>

          {/* คำอธิบาย 2 ชุดแยกกัน (แบบเดียวกับ AM/LPA): ผลทดสอบ = ตัวอักษรลอย · สถานะวัน = chip มีกรอบ */}
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, fontSize: 11.5, color: 'var(--muted)', marginBottom: 8 }}>
            {Object.values(PY_RESULT_META).map(m => <span key={m.mark}><b style={{ color: m.color }}>{m.mark}</b> {tr(m.label)}</span>)}
            {CHECK_DAY_LEGEND.map(k => <span key={k}><Chip state={k} /> {tr(CHECK_DAY_META[k].label)}</span>)}
            <span><span style={{ display: 'inline-block', width: 12, height: 12, background: 'var(--green-dim)', border: '1px solid var(--border)', verticalAlign: 'middle' }} /> {tr('วันหยุดโรงงาน')}</span>
          </div>

          {!rep.rows.length ? (
            <div style={{ padding: 30, textAlign: 'center', color: 'var(--muted)' }}>{tr('ไลน์นี้ยังไม่มีอุปกรณ์ Poka-Yoke')}</div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ borderCollapse: 'collapse', fontSize: 11.5 }}>
                <thead>
                  <tr>
                    <th style={{ ...cellBase, ...stickyCol, fontWeight: 800 }}>{tr('อุปกรณ์')}</th>
                    {rep.days.map(d => (
                      <th key={d} onClick={() => setSignDate(d)} title={tr('กด = ดู/เซ็นรอบของวันนี้')}
                        style={{ ...cellBase, cursor: 'pointer', fontWeight: 700,
                                 background: holiday(d) ? 'var(--green-dim)' : undefined,
                                 outline: d === signOn ? '2px solid var(--accent)' : undefined, outlineOffset: -2 }}>
                        {Number(d.slice(8))}
                      </th>
                    ))}
                    <th style={{ ...cellBase, padding: '3px 6px' }}>{tr('ความครบ')}</th>
                  </tr>
                </thead>
                <tbody>
                  {rep.rows.map(r => (
                    <tr key={r.device.id}>
                      <td style={{ ...cellBase, ...stickyCol }}>
                        <div style={{ fontWeight: 700, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: r.device.is_active ? 'var(--text)' : 'var(--muted)' }}>
                          {r.device.code ? `${r.device.code} · ` : ''}{r.device.name}{!r.device.is_active ? ` (${tr('ปิดใช้งาน')})` : ''}
                        </div>
                        {r.device.station && <div style={{ fontSize: 11, color: 'var(--muted)' }}><Icon glyph="📍" size="1em" /> {r.device.station}</div>}
                      </td>
                      {r.cells.map(c => {
                        const m = metaOf(c.state);
                        const res = c.check ? PY_RESULT_META[c.check.result] : null;
                        const on = pick?.cell === c;
                        return (
                          <td key={c.date} onClick={() => c.check && setPick({ device: r.device, cell: c })}
                            style={{ ...cellBase, cursor: c.check ? 'pointer' : 'default',
                                     background: holiday(c.date) ? 'var(--green-dim)' : (m?.tint || undefined),
                                     outline: on ? '2px solid var(--accent)' : undefined, outlineOffset: -2 }}>
                            {res ? <b style={{ color: res.color }}>{res.mark}</b>
                              : c.state === CHECK_DAY.done ? '' : <Chip state={c.state} />}
                          </td>
                        );
                      })}
                      <td style={{ ...cellBase, padding: '3px 6px', fontWeight: 700, color: r.sum.missed ? 'var(--red)' : 'var(--text2)' }}>
                        {r.sum.pct != null ? `${r.sum.pct}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pick && (
            <div style={{ marginTop: 10, padding: '8px 12px', borderRadius: 'var(--r-md)', border: '1px solid var(--border)', background: 'var(--bg2-surf)', fontSize: 12.5 }}>
              <b>{pick.cell.date}</b> · {pick.device.code ? `${pick.device.code} · ` : ''}{pick.device.name} ·{' '}
              <b style={{ color: PY_RESULT_META[pick.cell.check.result]?.color }}>{tr(PY_RESULT_META[pick.cell.check.result]?.label || pick.cell.check.result)}</b>
              {' · '}{tr('ผู้ตรวจ')}: {pick.cell.check.checker_name || '—'}{pick.cell.check.checker_code ? ` (${pick.cell.check.checker_code})` : ''}
              {' · '}{fmtWhen(pick.cell.check.created_at)}
              {pick.cell.check.note ? <> · {tr('หมายเหตุ')}: {pick.cell.check.note}</> : null}
              <button type="button" onClick={() => setPick(null)} style={{ marginLeft: 8, background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer' }}>✕</button>
            </div>
          )}
        </div>
      )}

      {/* ✍️ การเซ็นรอบ — เลือกวันได้ (กดหัวคอลัมน์วัน) · เซ็นรอบที่จบแล้วได้ แม้หน้าลงผลจะล็อกเป็นวันนี้ */}
      {selLine && (
        <>
          <div style={{ fontSize: 12, color: 'var(--muted)', margin: '0 0 6px' }}>
            {tr('การเซ็นของวันที่')} <b style={{ color: 'var(--text)' }}>{signOn}</b> · {tr(shift === 'day' ? 'กะเช้า' : 'กะดึก')}
            {' — '}{tr('กดเลขวันที่หัวตารางเพื่อเปลี่ยน (รอบรายสัปดาห์ = สัปดาห์ที่วันนั้นอยู่)')}
          </div>
          <WfRoundPanel subject="pokayoke" line={selLine} date={signOn} shift={shift} hasData={signHasData} />
        </>
      )}
    </div>
  );
}

function Chip({ state }) {
  const m = CHECK_DAY_META[state];
  if (!m?.mark) return null;
  return <span style={{ display: 'inline-block', padding: '0 3px', borderRadius: 'var(--r-xs)', border: `1px solid ${m.color}`, color: m.color, fontWeight: 700, lineHeight: '14px', fontSize: 11 }}>{tr(m.mark)}</span>;
}
